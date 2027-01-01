/* What Reports draws in Trends and Budget vs actual, and the sums done on it. */
import { INFLOW_BEHAVIORS } from "./finance.ts";

/** Week on week within a month, month on month, or year on year. */
export type TrendMode = "week" | "month" | "year";

/** One point along a Reports chart. Partial until it is over, so a week still to come is too. */
export type TrendPeriod = { label: string; title: string; start: string; end: string; partial: boolean };

/** One amount for each period. */
export type TrendLine = { id: string; name: string; amounts: number[] };

export type TrendReport = {
  mode: TrendMode;
  /** The years there is something to show for, newest first. */
  years: number[];
  /** The one these are the months of, when a year was asked for. */
  year: number | null;
  periods: TrendPeriod[];
  types: Array<TrendLine & { behavior: string; subcategories: TrendLine[] }>;
};

/**
 * A budget and what was spent on it, both null where there was no budget.
 *
 * By month and by year each period stands alone. By week they run up through one month, so the last
 * is what the month came to, and adding them together would count the 1st five times.
 */
export type BudgetTrendLine = { id: string; name: string; budget: Array<number | null>; actual: Array<number | null> };

export type BudgetTrendReport = {
  mode: TrendMode;
  years: number[];
  year: number | null;
  periods: TrendPeriod[];
  budgets: BudgetTrendLine[];
};

/** Which stretch to draw: the year asked for, month by month, or the month asked for, week by week. */
export type TrendWindow = { year?: number; month?: string };

/** A line as it is drawn: an amount for each period, null where there is none, and its colour's place in the palette. */
export type ChartLine = { id: string; name: string; amounts: Array<number | null>; slot: number | null };

/** As many lines as can be told apart at a glance; past this they are a tangle, so the rest share one grey line. */
export const MOST_LINES = 5;

/** What the Trends chart can show besides the inside of one Type. */
export const EVERY_TYPE = "types";
export const IN_AND_OUT = "flow";

export function total(amounts: Array<number | null>) {
  return amounts.reduce<number>((sum, amount) => sum + (amount ?? 0), 0);
}

/** Everything there is to show, biggest first: the Types, one Type's SubTypes, or what came in, went out and was left. */
export function trendRows(report: TrendReport, show: string): TrendLine[] {
  const biggestFirst = (lines: TrendLine[]) => [...lines].sort((a, b) => total(b.amounts) - total(a.amounts));
  if (show === EVERY_TYPE) return biggestFirst(report.types);
  if (show !== IN_AND_OUT) return biggestFirst(report.types.find((type) => type.id === show)?.subcategories ?? []);
  if (!report.types.length) return [];
  const sumOf = (comesIn: boolean) =>
    report.periods.map((_, index) =>
      total(report.types.filter((type) => INFLOW_BEHAVIORS.has(type.behavior) === comesIn).map((type) => type.amounts[index]))
    );
  const inflow = sumOf(true);
  const outflow = sumOf(false);
  return [
    { id: "inflow", name: "Inflow", amounts: inflow },
    { id: "outflow", name: "Outflow", amounts: outflow },
    { id: "saved", name: "Saved", amounts: inflow.map((amount, index) => amount - outflow[index]) }
  ];
}

/** The palette places the built-in lines keep, so income is the same colour in every view. */
const USUAL_SLOT: Record<string, number> = {
  saved: 0,
  outflow: 1,
  inflow: 3,
  type_transfer: 0,
  type_expense: 1,
  type_investment: 2,
  type_income: 3,
  type_loan: 4
};

/**
 * The lines to draw out of everything there is: the biggest, and one more for all the others.
 *
 * A line keeps the colour it was first given (`slots` is that memory, and is added to here), so
 * going from one year to another never repaints Groceries.
 */
export function chartLines(rows: Array<Omit<ChartLine, "slot">>, slots: Map<string, number>): ChartLine[] {
  const shown = rows.length > MOST_LINES ? rows.slice(0, MOST_LINES) : rows;
  const rest = rows.slice(shown.length);
  const used = new Set<number>();
  const claim = (row: { id: string }, slot: number | undefined) => {
    if (slot === undefined || used.has(slot)) return;
    used.add(slot);
    slots.set(row.id, slot);
    placed.add(row.id);
  };
  const placed = new Set<string>();
  for (const row of shown) claim(row, slots.get(row.id));
  for (const row of shown) if (!placed.has(row.id)) claim(row, USUAL_SLOT[row.id]);
  for (const row of shown) {
    if (!placed.has(row.id)) claim(row, [0, 1, 2, 3, 4].find((slot) => !used.has(slot)));
  }
  const lines: ChartLine[] = shown.map((row) => ({ ...row, slot: slots.get(row.id) ?? null }));
  // One left over is drawn as itself, in the grey the others share.
  if (rest.length === 1) lines.push({ ...rest[0], slot: null });
  else if (rest.length) {
    lines.push({
      id: "other",
      name: `${rest.length} others`,
      amounts: rows[0].amounts.map((_, index) => total(rest.map((row) => row.amounts[index]))),
      slot: null
    });
  }
  return lines;
}

/** Round figures for the side of a chart, in paise, from the lowest it must reach to the highest. Zero is always one. */
export function axisTicks(amounts: number[]): number[] {
  const top = Math.max(0, ...amounts);
  const bottom = Math.min(0, ...amounts);
  const rough = Math.max((top - bottom) / 4, 100);
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = ([1, 2, 2.5, 3, 4, 5].find((each) => each * power >= rough) ?? 10) * power;
  const first = Math.floor(bottom / step);
  const count = Math.max(1, Math.ceil(top / step) - first);
  return Array.from({ length: count + 1 }, (_, index) => (first + index) * step);
}

/** What a budget's amounts came to over the whole stretch. */
export function cameTo(amounts: Array<number | null>, mode: TrendMode) {
  return mode === "week" ? (amounts.filter((amount) => amount !== null).at(-1) ?? 0) : total(amounts);
}

/** How often a budget was gone over, out of the periods that had one, and by how much altogether. */
export function overBudget(line: BudgetTrendLine, mode: TrendMode) {
  const each =
    mode === "week"
      ? [cameTo(line.actual, mode) - cameTo(line.budget, mode)]
      : line.budget.flatMap((budget, index) => (budget === null ? [] : [(line.actual[index] ?? 0) - budget]));
  const overs = each.map((over) => Math.max(0, over));
  return { periods: overs.filter((over) => over > 0).length, of: overs.length, paise: total(overs) };
}

/** Several budgets as one: only those set at the time, and nothing for a period without any. */
export function budgetsTogether(budgets: BudgetTrendLine[], id: string, name: string): BudgetTrendLine {
  const sum = (pick: "budget" | "actual") =>
    (budgets[0]?.budget ?? []).map((_, index) => {
      const set = budgets.filter((line) => line.budget[index] !== null);
      return set.length ? total(set.map((line) => line[pick][index])) : null;
    });
  return { id, name, budget: sum("budget"), actual: sum("actual") };
}

/** All of a budget, where a share of it is counted in hundredths of a percent. */
export const WHOLE_BUDGET = 100_00;

/** How much of a budget was used: in one period, or over all that had it. Null where there was none. */
export function budgetUsed({ budget, actual }: BudgetTrendLine, mode: TrendMode, at: number | null = null) {
  const [planned, spent] = [budget, actual].map((amounts) => (at === null ? cameTo(amounts, mode) : amounts[at]) ?? 0);
  return planned ? Math.round((spent / planned) * WHOLE_BUDGET) : null;
}

/** Each budget on its own, the one furthest over first, with any past the most a chart can hold put together. */
export function eachBudget(budgets: BudgetTrendLine[], mode: TrendMode): BudgetTrendLine[] {
  const each = budgets
    .filter((line) => line.id !== "all")
    .sort((a, b) => overBudget(b, mode).paise - overBudget(a, mode).paise);
  const rest = each.slice(MOST_LINES);
  return rest.length > 1 ? [...each.slice(0, MOST_LINES), budgetsTogether(rest, "other", `${rest.length} others`)] : each;
}

/** A usual period: the average of those that are over, since one still going on would drag it down. */
export function average(amounts: Array<number | null>, periods: TrendPeriod[]) {
  const whole = amounts.filter((amount, index): amount is number => amount !== null && !periods[index].partial);
  return whole.length ? Math.round(total(whole) / whole.length) : null;
}
