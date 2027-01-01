import { LENDING_SUBCATEGORY_IDS, SELF_TRANSFER_SUBCATEGORY_ID, type HoldingGrouping } from "../shared/finance.ts";
import { ownSharePaise } from "../shared/split-bill.ts";
import type { PaymentMethod } from "./types.ts";

export function methodLabel(method: PaymentMethod) {
  if (method === "upi") return "UPI";
  if (method === "credit_card") return "Credit card";
  if (method === "bank_transfer") return "Bank transfer";
  if (method === "cash") return "Cash";
  return "Other";
}

export function formatINR(paise: number) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: paise % 100 === 0 ? 0 : 2
  }).format(paise / 100);
}

/** Headline figures: rounded to the nearest rupee, never showing paise. Rows keep formatINR. */
export function formatINRWhole(paise: number) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0
  }).format(Math.round(paise / 100));
}

const ONE_LAKH_PAISE = 1_00_000 * 100;
const ONE_CRORE_PAISE = 1_00_00_000 * 100;

/**
 * Headline tiles only: Indian short scale from a lakh upward, so a figure fits its tile at
 * every width instead of being cut off. Anything under a lakh stays an exact rupee figure.
 * This rounds to two decimals, so every caller must keep the precise amount reachable — the
 * tile puts it in `title` and in the visually-hidden label a screen reader announces.
 */
export function formatINRCompact(paise: number) {
  const absolute = Math.abs(paise);
  if (absolute < ONE_LAKH_PAISE) return formatINRWhole(paise);
  const sign = paise < 0 ? "-" : "";
  // Rounded before the unit is chosen, so 99.999 lakh reads as ₹1.00 Cr, never ₹100.00 L.
  const crore = absolute / ONE_CRORE_PAISE;
  if (Number(crore.toFixed(2)) >= 1) return `${sign}₹${crore.toFixed(2)} Cr`;
  return `${sign}₹${(absolute / ONE_LAKH_PAISE).toFixed(2)} L`;
}

/** A chart's label: ₹850, ₹2.5k, ₹1.9L, ₹1.2Cr, and the same below zero with a minus. */
export function compactINR(paise: number) {
  const rupees = Math.abs(paise) / 100;
  const sign = paise < 0 ? "-" : "";
  if (rupees >= 10000000) return `${sign}₹${(rupees / 10000000).toFixed(1).replace(/\.0$/, "")}Cr`;
  if (rupees >= 100000) return `${sign}₹${(rupees / 100000).toFixed(1).replace(/\.0$/, "")}L`;
  if (rupees >= 1000) return `${sign}₹${(rupees / 1000).toFixed(1).replace(/\.0$/, "")}k`;
  return `${sign}₹${Math.round(rupees)}`;
}

/** Digits with at most one decimal point: what an amount looks like once ₹, commas and spaces go. */
const PLAIN_AMOUNT = /^\d*\.?\d*$/;

export function parseAmountToPaise(value: string) {
  const normalized = value.replace(/[₹,\s]/g, "");
  if (!normalized) return 0;
  // Number() also reads "1e3", "0x10" and "Infinity", none of which anyone means as rupees.
  if (!PLAIN_AMOUNT.test(normalized)) return 0;
  const amount = Number(normalized);
  if (!Number.isFinite(amount) || amount < 0) return 0;
  return Math.round(amount * 100);
}

/**
 * An amount from a field that accepts zero, read at save time: refused if it cannot be read.
 *
 * parseAmountToPaise turns anything unreadable into 0, which is harmless where zero is refused
 * downstream and dangerous where it is not. A loan's opening outstanding typed as "4,54,548.5O" --
 * a capital O for a zero -- saved as 0 and the loan read "Paid off". So the fields that accept zero
 * read through this instead, and an unreadable figure stops the save with the field's own name
 * and the text that was typed. Empty is still zero: those fields are optional.
 *
 * parseAmountToPaise stays for live previews, which run while the user is mid-way through typing
 * and must not throw.
 */
export function strictAmountToPaise(value: string, field: string) {
  const normalized = value.replace(/[₹,\s]/g, "");
  if (!normalized) return 0;
  const amount = Number(normalized);
  if (!PLAIN_AMOUNT.test(normalized) || !Number.isFinite(amount) || amount < 0) {
    throw new Error(`${field}: "${value.trim()}" isn't an amount. Use digits only, like 4,54,548.50.`);
  }
  // A third decimal is a paisa fraction no account holds; rounding it away saved a figure
  // different from the one typed, so it is refused like any other unreadable amount.
  if (/\.\d{3,}$/.test(normalized)) {
    throw new Error(`${field}: "${value.trim()}" has more than two decimals. Use rupees and paise, like 4,54,548.50.`);
  }
  return Math.round(amount * 100);
}

/**
 * A typed correction, as paise and a direction. `null` when it is not a usable figure.
 *
 * Separate from parseAmountToPaise, which floors a negative at zero because every other amount
 * in the application is a size rather than a change. Here the sign is the point: "+500" and
 * "-500" are opposite corrections, and a bare "500" is read as adding, which is what typing a
 * plain number into a box labelled "adjust by" means.
 */
export function parseSignedAmount(value: string): { paise: number; direction: "inflow" | "outflow" } | null {
  const normalized = value.replace(/[₹,\s]/g, "");
  if (!normalized || normalized === "+" || normalized === "-") return null;
  const amount = Number(normalized);
  if (!Number.isFinite(amount) || amount === 0) return null;
  return { paise: Math.round(Math.abs(amount) * 100), direction: amount > 0 ? "inflow" : "outflow" };
}

export function signedAmount(paise: number, direction: "inflow" | "outflow") {
  return `${direction === "inflow" ? "+" : "-"}${formatINR(paise)}`;
}

/**
 * The range every date field accepts.
 *
 * A date input with no bounds will take a six-digit year -- 03-06-275760 was entered into one --
 * which is a valid Date to the browser and nonsense to everyone else. These are wide enough for
 * any loan, holding or statement anyone is recording here, and narrow enough to keep the year at
 * four digits.
 */
export const EARLIEST_DATE = "1950-01-01";
export const LATEST_DATE = "2099-12-31";

export function todayISO() {
  return localISODate(new Date());
}

/**
 * The same day a year or more later, for a form that has to suggest an end date.
 *
 * Clamped, the way the server's month arithmetic clamps: 29 February 2024 + 1 year is
 * 28 February 2025. This used to roll it to 1 March, so the form suggested a different day from
 * the one the server would compute for the same span.
 */
export function addYearsToISO(isoDate: string, years: number) {
  const [year, month, day] = isoDate.split("-").map(Number);
  const daysInTarget = new Date(year + years, month, 0).getDate();
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${year + years}-${pad(month)}-${pad(Math.min(day, daysInTarget))}`;
}

export function currentMonth() {
  const today = new Date();
  return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}`;
}

/**
 * A year and a month number, as the one string shape the server accepts.
 *
 * The server's schema is /^\d{4}-(0[1-9]|1[0-2])$/, so "2026-9" is rejected and "2026-09" is not.
 * A free-text month field let a person type the first and find out afterwards; composing the value
 * here instead means the short form cannot be expressed at all.
 */
export function monthValue(year: number, month: number) {
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}`;
}

/** The inverse, for setting two dropdowns from one stored value. */
export function splitMonth(value: string) {
  const match = /^(\d{4})-(\d{1,2})$/.exec(value);
  const today = new Date();
  if (!match) return { year: today.getFullYear(), month: today.getMonth() + 1 };
  const year = Number(match[1]);
  const month = Math.min(12, Math.max(1, Number(match[2])));
  return { year, month };
}

/** The twelve months, in order, labelled the way they are read. */
export const MONTH_CHOICES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
].map((label, index) => ({ value: index + 1, label }));

/**
 * The years worth offering.
 *
 * Five back for history that is still being entered, one forward for planning, and whatever year
 * is already selected even if it falls outside that -- a stored month must always be choosable, or
 * opening the page would silently move somebody's budget to another year.
 */
export function yearChoices(selected: number, today = new Date()) {
  const now = today.getFullYear();
  const years = new Set<number>();
  for (let y = now - 5; y <= now + 1; y += 1) years.add(y);
  years.add(selected);
  return [...years].sort((a, b) => b - a);
}

export function mondayWeekRange(date = new Date()) {
  const current = new Date(date);
  current.setHours(0, 0, 0, 0);
  const day = current.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  const start = new Date(current);
  start.setDate(current.getDate() + diff);
  const end = new Date(start);
  end.setDate(start.getDate() + 6);

  return {
    weekStart: localISODate(start),
    weekEnd: localISODate(end),
    label: `${formatShortDate(start)} - ${formatShortDate(end)}`
  };
}

function localISODate(date: Date) {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0")
  ].join("-");
}

/** A day of the month as it is spoken: 1st, 2nd, 3rd, 11th, 21st. */
export function ordinalDay(day: number) {
  const tens = day % 100;
  const suffix = tens >= 11 && tens <= 13 ? "th" : ["th", "st", "nd", "rd"][day % 10] ?? "th";
  return `${day}${suffix}`;
}

export function formatShortDate(dateLike: string | Date) {
  const date = typeof dateLike === "string" ? new Date(`${dateLike}T00:00:00`) : dateLike;
  return date.toLocaleDateString("en-IN", {
    month: "short",
    day: "numeric"
  });
}

export function formatMonth(month: string) {
  const [year, monthNumber] = month.split("-").map(Number);
  return new Date(year, monthNumber - 1, 1).toLocaleDateString("en-IN", {
    month: "long",
    year: "numeric"
  });
}

/**
 * A credit card's outstanding, cut into the part that is this cycle's own spending and the part
 * that is EMIs still running on the card.
 *
 * The two percentages are derived from one rounding rather than two, because a bar and the legend
 * printed under it read these same numbers: rounded separately they can differ by a percent, and
 * the words then contradict the picture directly above them.
 *
 * It returns `show: false` rather than a split wherever one would mislead -- a card with no EMIs
 * would only be repeating its own total back as "100% spending", and a card that owes nothing, or
 * is in credit overall, has no whole to take a percentage of.
 */
export function outstandingSplit(spendPaise: number, emiPaise: number) {
  const totalPaise = spendPaise + emiPaise;
  const show = emiPaise > 0 && totalPaise > 0;
  // A cycle paid ahead of itself leaves the spending part negative while the EMIs still stand.
  // Clamping keeps the bar a bar; the amounts beside it are printed unclamped.
  const spendPercent = show
    ? Math.min(Math.max(Math.round((spendPaise / totalPaise) * 100), 0), 100)
    : 0;
  return { show, totalPaise, spendPaise, emiPaise, spendPercent, emiPercent: 100 - spendPercent };
}

/**
 * What the spending half of that split says in words.
 *
 * A cycle can be paid ahead of itself -- you clear the card, then a refund or a reversal lands --
 * and the spending part of what is owed goes negative while the EMIs still stand. The percentage
 * is clamped to 0 so the bar stays a bar, and the amount was printed unclamped beside it, which
 * produced "Monthly spends 0% · -₹41,213" on the owner's own card: a minus sign next to a zero
 * percent, every figure of it correct, and it reads as something broken.
 *
 * So it is said rather than implied. A negative spending part is money the card owes back
 * against this cycle, which is being paid ahead, and the percentage is dropped because zero
 * percent of what is owed is not the fact worth printing.
 */
export function outstandingSpendLabel(split: { spendPercent: number; spendPaise: number }) {
  if (split.spendPaise < 0) return `Paid ahead · ${formatINRWhole(Math.abs(split.spendPaise))}`;
  return `Monthly spends ${split.spendPercent}% · ${formatINRWhole(split.spendPaise)}`;
}

/** A bank balance as its card prints it: below zero is not "available", it is overdrawn. */
export function balanceHeadline(balancePaise: number): { paise: number; word: "available" | "overdrawn" } {
  return balancePaise < 0
    ? { paise: Math.abs(balancePaise), word: "overdrawn" }
    : { paise: balancePaise, word: "available" };
}

/** What a card has room for: what is left under the limit, or how far past it the card is. */
export function cardRoomLabel(outstandingPaise: number, limitPaise: number, availablePaise: number) {
  return outstandingPaise > limitPaise
    ? `${formatINRWhole(outstandingPaise - limitPaise)} over`
    : `${formatINRWhole(availablePaise)} left`;
}

/** A balance against its limit, rounded and unclamped the way the card itself prints it. */
export function limitShareLabel(amountPaise: number, limitPaise: number) {
  return `${limitPaise > 0 ? Math.round((Math.max(amountPaise, 0) / limitPaise) * 100) : 0}%`;
}

/** What grouping needs of a holding: when it was invested, and when it was entered. */
export type HoldingLike = { purchaseDate: string | null; createdAt: string };

/**
 * Holdings cut into the periods they were invested in, newest period first and newest holding
 * first inside each.
 *
 * The date a holding was invested is the one that orders it; a holding with none falls back to
 * the day it was entered, which is the closest thing it has. "none" keeps one list, still ordered,
 * because the jumble it replaces was the complaint.
 */
export function groupHoldingsByPeriod<T extends HoldingLike>(items: T[], grouping: HoldingGrouping) {
  const sorted = [...items].sort((a, b) => holdingDate(b).localeCompare(holdingDate(a)));
  if (grouping === "none") {
    return [{ key: "all", label: "", items: sorted }];
  }
  const periods = new Map<string, T[]>();
  for (const item of sorted) {
    const date = holdingDate(item);
    const key = grouping === "year" ? date.slice(0, 4) : date.slice(0, 7);
    periods.set(key, [...(periods.get(key) ?? []), item]);
  }
  return [...periods.entries()].map(([key, group]) => ({
    key,
    label: grouping === "year" ? key : formatMonth(key),
    items: group
  }));
}

function holdingDate(item: HoldingLike) {
  return item.purchaseDate ?? item.createdAt.slice(0, 10);
}

export type LedgerDayItem = {
  date: string;
  amountPaise: number;
  direction: "inflow" | "outflow";
  subcategoryId?: string | null;
  kind: string;
  cardEmiPaise: number;
  sharedWith: Array<{ amountPaise: number }>;
};

export type LedgerDay<T> = {
  date: string;
  items: T[];
  /** What the day did to the money: inflows less outflows, so a spending day reads negative. */
  netPaise: number;
};

/** What one row adds to the figures over the list: `countedAmount` in server/services.ts, for rows already here. */
export function countedInLedger(underOneCategory: boolean) {
  return (row: LedgerDayItem) => {
    if (row.subcategoryId === SELF_TRANSFER_SUBCATEGORY_ID) return 0;
    if (!underOneCategory) {
      if (row.kind === "adjustment" || LENDING_SUBCATEGORY_IDS.has(row.subcategoryId ?? "")) return 0;
      if (row.kind === "card_payment") return row.cardEmiPaise;
    }
    return ownSharePaise(row);
  };
}

/**
 * Splits a ledger into one group per day, in the order the rows arrived rather than by sorting
 * them. A new group starts whenever the date changes, so the grouping can neither reorder the
 * list nor lose a row: joining the groups back together gives exactly the list it was handed.
 */
export function groupTransactionsByDay<T extends LedgerDayItem>(items: T[], counted: (item: T) => number): LedgerDay<T>[] {
  const days: LedgerDay<T>[] = [];
  for (const item of items) {
    let day = days[days.length - 1];
    if (!day || day.date !== item.date) {
      day = { date: item.date, items: [], netPaise: 0 };
      days.push(day);
    }
    day.items.push(item);
    day.netPaise += item.direction === "inflow" ? counted(item) : -counted(item);
  }
  return days;
}

/** Money in less money out by the end of each day of a month, for the line in its story. */
export function dailyNet(month: string, rows: LedgerDayItem[]) {
  const byDay = new Array<number>(new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0).getDate()).fill(0);
  const counted = countedInLedger(false);
  for (const row of rows) byDay[Number(row.date.slice(8, 10)) - 1] += row.direction === "inflow" ? counted(row) : -counted(row);
  let running = 0;
  return byDay.map((value) => (running += value));
}

/**
 * The heading over a day's transactions: weekday and date, carrying the year only when it is not
 * the year we are in, so a long scroll back never leaves you guessing which December it was.
 */
export function formatDayHeading(date: string, today = new Date()) {
  const parsed = new Date(`${date}T00:00:00`);
  return parsed.toLocaleDateString("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
    ...(parsed.getFullYear() === today.getFullYear() ? {} : { year: "numeric" })
  });
}


/**
 * Is this loan or card EMI finished with?
 *
 * Two things close a loan. It is paid off -- nothing is outstanding -- or the owner had already
 * filed it away under the Archive button that used to exist. The second is deliberate: archiving
 * was how "I am done with this" was said before there was anywhere to say it, so anything
 * archived belongs under Closed whatever its balance reads, rather than reappearing among the
 * loans that still want paying.
 *
 * The stored flag therefore survives the button that set it. Nothing new can set it.
 */
export function loanIsClosed(loan: { outstandingPaise: number; isArchived?: boolean }) {
  return Boolean(loan.isArchived) || loan.outstandingPaise <= 0;
}

/** Loans still wanting money, and loans finished with, in that order. */
export function splitLoansByStanding<T extends { outstandingPaise: number; isArchived?: boolean }>(loans: T[]) {
  return {
    active: loans.filter((loan) => !loanIsClosed(loan)),
    closed: loans.filter((loan) => loanIsClosed(loan))
  };
}


/** "2026-06" as "Jun 26", for an axis where the year matters but the room does not. */
export function formatMonthShort(month: string) {
  const [year, monthNumber] = month.split("-").map(Number);
  /* en-IN abbreviates September as "Sept", four letters where every other month gives three,
     which makes one column of an axis wider than the rest. Cut to three. */
  const name = new Date(year, monthNumber - 1, 1).toLocaleDateString("en-IN", { month: "short" }).slice(0, 3);
  return `${name} ${String(year).slice(-2)}`;
}

/**
 * Which formatter a counting figure animates with, so it ends on its own label.
 *
 * The figure that counts up and the hidden label beside it are two renderings of one amount. The
 * rule here used to be "a decimal point in the label means paise", which a compact lakh figure
 * like "Rs 18.50 L" breaks: it would count up to "Rs 18,50,000". So the formatter is the one whose
 * output for this amount is the label, and the full figure is the fallback when none is.
 */
export function countFormatterFor(label: string, paise: number): (value: number) => string {
  return [formatINRWhole, formatINRCompact, formatINR].find((format) => format(paise) === label) ?? formatINR;
}
