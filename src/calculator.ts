/**
 * The top bar calculator's arithmetic, kept apart from the component so the QA suite can check it
 * without a browser.
 *
 * A small recursive-descent parser, not `eval`: what is typed into the box is never run as code.
 * It reads + − × ÷ (and the keyboard's - * / x), brackets, a leading minus and %, and it is
 * forgiving the way a pocket calculator is: a sum still being typed ("28000 +", "(12 × 3")
 * answers as far as it goes, so the answer can follow the typing.
 *
 * % works as it does on a pocket calculator, because that is what someone checking a bill
 * expects: 28000 + 10% adds ten per cent of 28000, 28000 × 10% is ten per cent of it, and 10% on
 * its own is 0.1.
 */

export type CalculatorResult =
  | { ok: true; value: number }
  | { ok: false; reason: "empty" | "invalid" | "divide-by-zero" | "too-large" };

/** Beyond this the rupee figure stops being exact in a double, and nobody's sum is this big. */
const LIMIT = 1e13;

type Token = { kind: "number"; value: number } | { kind: "op"; value: "+" | "-" | "*" | "/" | "%" | "(" | ")" };

const OPERATOR: Record<string, "+" | "-" | "*" | "/"> = {
  "+": "+",
  "-": "-",
  "−": "-",
  "*": "*",
  "×": "*",
  x: "*",
  X: "*",
  "/": "/",
  "÷": "/"
};

class Refused extends Error {
  readonly reason: "invalid" | "divide-by-zero";
  constructor(reason: "invalid" | "divide-by-zero") {
    super(reason);
    this.reason = reason;
  }
}

function tokenize(text: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < text.length) {
    const c = text[i];
    // Spaces, the rupee sign and grouping commas are how a pasted figure looks ("₹1,45,000").
    if (c === " " || c === "₹" || c === ",") {
      i += 1;
      continue;
    }
    if ((c >= "0" && c <= "9") || c === ".") {
      let j = i;
      let points = 0;
      while (j < text.length && ((text[j] >= "0" && text[j] <= "9") || text[j] === "." || text[j] === ",")) {
        if (text[j] === ".") points += 1;
        j += 1;
      }
      const digits = text.slice(i, j).replace(/,/g, "");
      if (points > 1 || digits === ".") throw new Refused("invalid");
      tokens.push({ kind: "number", value: Number(digits) });
      i = j;
      continue;
    }
    if (OPERATOR[c]) {
      tokens.push({ kind: "op", value: OPERATOR[c] });
      i += 1;
      continue;
    }
    if (c === "%" || c === "(" || c === ")") {
      tokens.push({ kind: "op", value: c });
      i += 1;
      continue;
    }
    throw new Refused("invalid");
  }
  return tokens;
}

/**
 * A sum still being typed, finished just enough to answer: a trailing operator or an empty
 * bracket is dropped, and brackets left open are closed.
 */
function finish(tokens: Token[]): Token[] {
  const out = [...tokens];
  const dangling = (token: Token | undefined) =>
    token?.kind === "op" && (token.value === "+" || token.value === "-" || token.value === "*" || token.value === "/" || token.value === "(");
  while (dangling(out[out.length - 1])) out.pop();
  let open = 0;
  for (const token of out) {
    if (token.kind !== "op") continue;
    if (token.value === "(") open += 1;
    if (token.value === ")") open -= 1;
  }
  for (; open > 0; open -= 1) out.push({ kind: "op", value: ")" });
  return out;
}

/** A value, and whether it was written as a percentage (so the operator before it can scale it). */
type Operand = { value: number; percent: boolean };

function parse(tokens: Token[]): number {
  let at = 0;
  const peek = () => tokens[at];
  const isOp = (value: string) => {
    const token = peek();
    return token?.kind === "op" && token.value === value;
  };

  const primary = (): Operand => {
    const token = peek();
    if (!token) throw new Refused("invalid");
    if (token.kind === "number") {
      at += 1;
      return { value: token.value, percent: false };
    }
    if (token.value === "(") {
      at += 1;
      const inner = expression();
      if (!isOp(")")) throw new Refused("invalid");
      at += 1;
      return { value: inner, percent: false };
    }
    throw new Refused("invalid");
  };

  const postfix = (): Operand => {
    const operand = primary();
    if (isOp("%")) {
      at += 1;
      return { value: operand.value, percent: true };
    }
    return operand;
  };

  const unary = (): Operand => {
    if (isOp("-")) {
      at += 1;
      const operand = unary();
      return { value: -operand.value, percent: operand.percent };
    }
    if (isOp("+")) {
      at += 1;
      return unary();
    }
    return postfix();
  };

  // A percentage standing on its own, or on the left of an operator, is a plain fraction.
  const plain = (operand: Operand) => (operand.percent ? operand.value / 100 : operand.value);

  const term = (): Operand => {
    let left = unary();
    while (isOp("*") || isOp("/")) {
      const op = (peek() as Token & { kind: "op" }).value;
      at += 1;
      const right = unary();
      const by = plain(right);
      if (op === "/" && by === 0) throw new Refused("divide-by-zero");
      left = { value: op === "*" ? plain(left) * by : plain(left) / by, percent: false };
    }
    return left;
  };

  const expression = (): number => {
    let total = plain(term());
    while (isOp("+") || isOp("-")) {
      const op = (peek() as Token & { kind: "op" }).value;
      at += 1;
      const right = term();
      // 28000 + 10% is 28000 plus ten per cent of 28000, as on a pocket calculator.
      const amount = right.percent ? (total * right.value) / 100 : right.value;
      total = op === "+" ? total + amount : total - amount;
    }
    return total;
  };

  const value = expression();
  if (at !== tokens.length) throw new Refused("invalid");
  return value;
}

/** Works out a typed sum. Never throws: a sum it cannot answer says why. */
export function calculate(text: string): CalculatorResult {
  if (!text.trim()) return { ok: false, reason: "empty" };
  try {
    const tokens = finish(tokenize(text));
    if (!tokens.length) return { ok: false, reason: "empty" };
    const raw = parse(tokens);
    if (!Number.isFinite(raw) || Math.abs(raw) >= LIMIT) return { ok: false, reason: "too-large" };
    // 0.1 + 0.2 is 0.3 here: binary fractions are rounded away well below a paisa.
    const value = Math.round(raw * 1e6) / 1e6;
    return { ok: true, value: Object.is(value, -0) ? 0 : value };
  } catch (error) {
    if (error instanceof Refused) return { ok: false, reason: error.reason };
    throw error;
  }
}

/** The answer as an amount field takes it: digits and at most two decimals, no grouping or sign. */
export function plainAmount(value: number) {
  const paise = Math.round(value * 100);
  const sign = paise < 0 ? "-" : "";
  const abs = Math.abs(paise);
  const rupees = Math.floor(abs / 100);
  const rest = abs % 100;
  if (rest === 0) return `${sign}${rupees}`;
  return `${sign}${rupees}.${String(rest).padStart(2, "0").replace(/0$/, "")}`;
}

/** Why a sum has no answer, in words. Nothing for an empty box: there is nothing to explain. */
export function calculatorProblem(result: CalculatorResult) {
  if (result.ok || result.reason === "empty") return "";
  if (result.reason === "divide-by-zero") return "Can't divide by zero";
  if (result.reason === "too-large") return "Too large to work out";
  return "Check the sum";
}
