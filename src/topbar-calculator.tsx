import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { calculate, calculatorProblem, plainAmount } from "./calculator.ts";
import { formatINR } from "./format.ts";
import { useExitRef } from "./motion.ts";
import { Backspace, Calculator, Check, Copy } from "./ui-icons";

/** The keypad, row by row: what each key shows, what it types, and what a screen reader hears. */
const KEYS: Array<Array<{ show: string; type: string; label?: string; kind?: "op" | "clear" | "equals" }>> = [
  [
    { show: "C", type: "", label: "Clear", kind: "clear" },
    { show: "(", type: "(", label: "Open bracket", kind: "op" },
    { show: ")", type: ")", label: "Close bracket", kind: "op" },
    { show: "÷", type: "÷", label: "Divide", kind: "op" }
  ],
  [
    { show: "7", type: "7" },
    { show: "8", type: "8" },
    { show: "9", type: "9" },
    { show: "×", type: "×", label: "Multiply", kind: "op" }
  ],
  [
    { show: "4", type: "4" },
    { show: "5", type: "5" },
    { show: "6", type: "6" },
    { show: "−", type: "−", label: "Minus", kind: "op" }
  ],
  [
    { show: "1", type: "1" },
    { show: "2", type: "2" },
    { show: "3", type: "3" },
    { show: "+", type: "+", label: "Plus", kind: "op" }
  ],
  [
    { show: "0", type: "0" },
    { show: ".", type: ".", label: "Point" },
    { show: "%", type: "%", label: "Per cent", kind: "op" },
    { show: "=", type: "", label: "Equals", kind: "equals" }
  ]
];

/** The panel's width, as the stylesheet sets it; placing it needs the number. */
const PANEL_WIDTH = 296;

const KEYBOARD_SYMBOLS: Record<string, string> = { "*": "×", x: "×", X: "×", "/": "÷", "-": "−" };

/** Typed operators shown as the keypad shows them, so the sum reads one way whichever was used. */
function tidy(text: string) {
  return text.replace(/[*xX/-]/g, (c) => KEYBOARD_SYMBOLS[c]);
}

/**
 * The calculator in the top bar, beside the bell and the theme switch.
 *
 * Plain arithmetic for the sums that come up while entering or checking money -- a split bill,
 * a rent plus maintenance, ten per cent of something -- answered in rupees as it is typed, and
 * copied as the plain number an amount field takes. The sum is kept while the page is open, so
 * closing the panel to look something up and coming back finds it where it was; nothing is saved.
 *
 * Like the bell's list it is portalled onto the body and anchored to its button (a page section
 * carries a transform and would otherwise paint over it), and it closes on Escape or a click
 * outside it. It is a small tool, not a dialog: it traps nothing.
 */
export function TopbarCalculator() {
  const [open, setOpen] = useState(false);
  const [sum, setSum] = useState("");
  // After =, the answer stands in the box; a digit starts a new sum, an operator carries it on.
  const [answered, setAnswered] = useState(false);
  const [copied, setCopied] = useState(false);
  const [refused, setRefused] = useState(false);
  const [at, setAt] = useState<{ top: number; left: number } | null>(null);
  const wrap = useRef<HTMLDivElement | null>(null);
  const panel = useRef<HTMLDivElement | null>(null);
  const panelRef = useExitRef(panel);
  const field = useRef<HTMLInputElement | null>(null);
  const caret = useRef<number | null>(null);
  const panelId = useId();
  // On a touch screen the keypad is the keyboard: the phone's own would cover it.
  const [touch] = useState(() => typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse)").matches);

  const result = calculate(sum);
  // Dividing by zero or overflowing is wrong whatever comes next, so it says so at once; a sum
  // that is merely unfinished only complains when = is pressed.
  const definite = !result.ok && (result.reason === "divide-by-zero" || result.reason === "too-large");
  const problem = refused || definite ? calculatorProblem(result) : "";

  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const button = wrap.current?.querySelector("button");
      if (!button) return;
      const rect = button.getBoundingClientRect();
      // Right edge under the button's right edge, but never past either side of the screen: on a
      // phone the button sits near the left, where a right-anchored panel would run off it.
      const width = Math.min(PANEL_WIDTH, window.innerWidth - 32);
      const left = Math.min(Math.max(16, rect.right - width), window.innerWidth - width - 16);
      setAt({ top: Math.round(rect.bottom + 8), left: Math.round(left) });
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (wrap.current?.contains(target) || panel.current?.contains(target)) return;
      setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      wrap.current?.querySelector("button")?.focus();
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  useEffect(() => {
    if (open && at && !touch) field.current?.focus();
  }, [open, at, touch]);

  // Turning * into × keeps the box's length, so the caret can go back exactly where it was.
  useLayoutEffect(() => {
    if (caret.current !== null && field.current) {
      field.current.setSelectionRange(caret.current, caret.current);
      caret.current = null;
    }
  }, [sum]);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 1600);
    return () => window.clearTimeout(timer);
  }, [copied]);

  const edit = (next: string) => {
    setSum(next);
    setAnswered(false);
    setRefused(false);
    setCopied(false);
  };

  const press = (key: (typeof KEYS)[number][number]) => {
    if (key.kind === "clear") {
      edit("");
    } else if (key.kind === "equals") {
      equals();
      return;
    } else {
      const startsNew = answered && key.kind !== "op";
      // + − × ÷ go in with a space either side, the way they read when typed.
      const spaced = "+\u2212\u00d7\u00f7".includes(key.type) ? ` ${key.type} ` : key.type;
      edit(startsNew ? key.type : spaced.startsWith(" ") ? `${sum.trimEnd()}${spaced}` : sum + spaced);
    }
    if (!touch) field.current?.focus();
  };

  const backspace = () => {
    // A spaced operator goes in one press, not a space at a time.
    edit(answered ? "" : sum.trimEnd().slice(0, -1));
    if (!touch) field.current?.focus();
  };

  const equals = () => {
    if (!result.ok) {
      setRefused(result.reason !== "empty");
      return;
    }
    setSum(plainAmount(result.value));
    setAnswered(true);
    setRefused(false);
  };

  const copy = async () => {
    if (!result.ok) return;
    try {
      await navigator.clipboard.writeText(plainAmount(result.value));
      setCopied(true);
    } catch {
      // A browser that refuses the clipboard leaves the figure on screen to copy by hand.
      setCopied(false);
    }
  };

  const answer = result.ok ? formatINR(Math.round(result.value * 100)) : "";

  return (
    <div className="calculator-wrap" ref={wrap}>
      <button
        type="button"
        className="icon-button topbar-calculator"
        aria-label={open ? "Close the calculator" : "Calculator"}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((value) => !value)}
      >
        <Calculator size={17} />
      </button>
      {open &&
        at &&
        createPortal(
          <div
            className="calculator-panel"
            id={panelId}
            role="group"
            aria-label="Calculator"
            ref={panelRef}
            style={{ top: at.top, left: at.left }}
          >
            <div className="calculator-display">
              <div className="calculator-sum">
                <input
                  ref={field}
                  className="calculator-input"
                  aria-label="Sum"
                  value={sum}
                  placeholder="0"
                  inputMode={touch ? "none" : "decimal"}
                  autoComplete="off"
                  spellCheck={false}
                  onChange={(event) => {
                    caret.current = event.target.selectionStart;
                    edit(tidy(event.target.value));
                  }}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || (event.key === "=" && !event.shiftKey)) {
                      event.preventDefault();
                      equals();
                    }
                  }}
                />
                <button
                  type="button"
                  className="calculator-backspace"
                  aria-label="Delete the last character"
                  onClick={backspace}
                  disabled={!sum}
                >
                  <Backspace size={18} />
                </button>
              </div>
              <p className={`calculator-answer${problem ? " is-problem" : ""}`} aria-live="polite">
                {problem || answer}
              </p>
            </div>
            <div className="calculator-keys">
              {KEYS.flat().map((key) => (
                <button
                  type="button"
                  key={key.show}
                  className={`calculator-key${key.kind ? ` is-${key.kind}` : ""}`}
                  aria-label={key.label}
                  onClick={() => press(key)}
                >
                  {key.show}
                </button>
              ))}
            </div>
            <button type="button" className="secondary-action calculator-copy" onClick={copy} disabled={!result.ok}>
              {copied ? <Check size={17} /> : <Copy size={17} />}
              {copied ? "Copied" : result.ok ? `Copy ${answer}` : "Copy"}
            </button>
          </div>,
          document.body
        )}
    </div>
  );
}
