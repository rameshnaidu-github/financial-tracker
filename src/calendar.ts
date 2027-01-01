/*
 * What the month calendars on AutoPay, Loans, EMI and Transactions put on each day.
 *
 * Kept apart from the components, like attention.ts, so the QA suite can check it under Node's
 * own type stripping, which refuses .tsx.
 */
import { debitsInMonth, pausedOn } from "../shared/finance.ts";
import type { AutopaySubscription, Loan, ScheduledPayment } from "./types.ts";

/**
 * Where a day's money stands.
 *
 * done: it went out (or, for a card EMI, went onto the card's bill). due: today or later.
 * missing: the day has passed and nothing was recorded for it.
 */
export type CalendarStatus = "done" | "due" | "missing";

export type CalendarItem = {
  id: string;
  name: string;
  /** One quiet line under the name: where it comes from, or why it is flagged. */
  detail: string;
  amountPaise: number;
  status: CalendarStatus;
};

/** Day of the month (1-31) to what falls on it. */
export type CalendarDays = Map<number, CalendarItem[]>;

const pad = (value: number) => String(value).padStart(2, "0");

export function daysInMonth(month: string) {
  const [year, monthNumber] = month.split("-").map(Number);
  return new Date(year, monthNumber, 0).getDate();
}

export function dayISO(month: string, day: number) {
  return `${month}-${pad(day)}`;
}

/** How many blank cells come before the 1st, in a week that starts on Monday. */
export function leadingBlanks(month: string) {
  const [year, monthNumber] = month.split("-").map(Number);
  return (new Date(year, monthNumber - 1, 1).getDay() + 6) % 7;
}

export function shiftMonth(month: string, delta: number) {
  const [year, monthNumber] = month.split("-").map(Number);
  const date = new Date(year, monthNumber - 1 + delta, 1);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}`;
}

export function monthTitle(month: string) {
  const [year, monthNumber] = month.split("-").map(Number);
  return new Date(year, monthNumber - 1, 1).toLocaleDateString("en-IN", { month: "long", year: "numeric" });
}

export function monthRange(month: string) {
  return { from: dayISO(month, 1), to: dayISO(month, daysInMonth(month)) };
}

/**
 * An amount short enough for a calendar cell: ₹649, ₹2.5k, ₹28k, ₹1.4L.
 *
 * Whole rupees under a thousand, one decimal of a thousand below ten thousand, whole thousands
 * up to a lakh, and lakhs past that, in the Indian way. Ten thousand and up drop the decimal
 * because "₹13.5k" does not fit a phone's cell and the exact figure is a tap away.
 */
export function compactRupees(paise: number) {
  const rupees = Math.abs(paise) / 100;
  const trim = (value: number) => String(value).replace(/\.0$/, "");
  if (rupees >= 100000) return `₹${trim(Math.round(rupees / 10000) / 10)}L`;
  if (rupees >= 10000) return `₹${Math.round(rupees / 1000)}k`;
  if (rupees >= 1000) return `₹${trim(Math.round(rupees / 100) / 10)}k`;
  return `₹${Math.round(rupees)}`;
}

/** A day's net in a cell: +₹3 when more came in than went out, -₹3 the other way, ₹0 when even. */
export function signedCompactRupees(paise: number) {
  if (paise === 0) return compactRupees(0);
  return `${paise > 0 ? "+" : "-"}${compactRupees(paise)}`;
}

/** The day a monthly date lands on in a given month: the 31st is the 30th in a 30-day month. */
function clampDay(day: number, month: string) {
  return Math.min(Math.max(day, 1), daysInMonth(month));
}

function add(days: CalendarDays, day: number, item: CalendarItem) {
  const list = days.get(day);
  if (list) list.push(item);
  else days.set(day, [item]);
}

/** What was really paid: the price may have changed since, and a day already paid keeps its own. */
const sumPaid = (payments: ScheduledPayment[]) => payments.reduce((sum, payment) => sum + payment.amountPaise, 0);

/**
 * When each AutoPay comes out in a month, and whether it did.
 *
 * The dates are the server's: counted from the start date by the cadence, on the start's day of
 * the month (clamped), and never on or after the end date. A past date counts as taken only if a
 * payment was recorded for it -- AutoPay never back-dates, so a subscription given a bank
 * mid-month shows its earlier date as not taken rather than pretending it was.
 */
export function autopayCalendar(
  subscriptions: AutopaySubscription[],
  month: string,
  today: string,
  payments: ScheduledPayment[]
): CalendarDays {
  const days: CalendarDays = new Map();
  for (const subscription of subscriptions) {
    if (subscription.isArchived || !debitsInMonth(subscription.startDate, month, subscription.cadence)) continue;
    const day = clampDay(Number(subscription.startDate.slice(8, 10)), month);
    const date = dayISO(month, day);
    if (date < subscription.startDate || (subscription.endDate && date >= subscription.endDate)) continue;
    const recorded = payments.filter((payment) => payment.subscriptionId === subscription.id && payment.date.startsWith(month));
    const paid = recorded.length > 0;
    // Skipped by a pause: neither taken nor missed, so the day has nothing to say.
    if (!paid && pausedOn(date, subscription)) continue;
    const from = subscription.accountName;
    const status: CalendarStatus = paid ? "done" : date < today ? "missing" : "due";
    const detail =
      status === "done"
        ? from ? `Taken from ${from}` : "Recorded"
        : status === "missing"
          ? from ? `Not taken from ${from}` : "Not recorded"
          : from ? `From ${from}` : "Reminder only, no bank attached";
    const amountPaise = paid ? sumPaid(recorded) : subscription.amountPaise;
    add(days, day, { id: subscription.id, name: subscription.name, detail, amountPaise, status });
  }
  return days;
}

/** The first and last month a loan has an instalment in, from its start and tenure. */
function loanMonths(loan: Loan) {
  const first = loan.startMonth.slice(0, 7);
  const last = loan.tenureMonths > 0 ? shiftMonth(first, loan.tenureMonths - 1) : null;
  return { first, last };
}

/**
 * When each loan's or card EMI's instalment falls in a month, and whether it was paid.
 *
 * A loan is paid for the month when an EMI payment for it is recorded in that month; a past due
 * day without one is flagged, because a loan instalment is something the owner records. A card
 * EMI is different: its instalment goes onto the card's bill by itself and is paid with the bill,
 * so a past day is simply billed.
 */
export function loanCalendar(
  loans: Loan[],
  month: string,
  today: string,
  payments: ScheduledPayment[],
  kind: "loan" | "card-emi"
): CalendarDays {
  const days: CalendarDays = new Map();
  for (const loan of loans) {
    if (loan.isArchived || !loan.emiDueDay || loan.monthlyEmiPaise <= 0) continue;
    const { first, last } = loanMonths(loan);
    if (month < first || (last && month > last)) continue;
    const day = clampDay(loan.emiDueDay, month);
    const date = dayISO(month, day);
    const recorded = payments.filter((payment) => payment.loanId === loan.id && payment.date.startsWith(month));
    const paid = recorded.length > 0;
    /* A loan already paid off asks for nothing more: it shows only on the days it was paid,
       rather than flagging months it was never going to need. */
    if (!paid && loan.outstandingPaise <= 0) continue;
    let status: CalendarStatus;
    let detail: string;
    if (kind === "card-emi") {
      const card = loan.accountName ?? "card";
      status = paid || date < today ? "done" : "due";
      detail = status === "done" ? `On the ${card} bill` : `Goes on the ${card} bill`;
    } else {
      status = paid ? "done" : date < today ? "missing" : "due";
      detail =
        status === "done"
          ? "Paid"
          : status === "missing"
            ? "Not recorded yet"
            : loan.monthsLeft !== null
              ? `${loan.monthsLeft} EMI${loan.monthsLeft === 1 ? "" : "s"} left`
              : "Due";
    }
    // A card EMI is paid inside its card's bill, and that payment's amount is the whole bill's.
    const amountPaise = paid && kind === "loan" ? sumPaid(recorded) : loan.monthlyEmiPaise;
    add(days, day, { id: loan.id, name: loan.name, detail, amountPaise, status });
  }
  return days;
}

/** The status a day's cell wears: anything missing outranks anything due, which outranks done. */
export function dayStatus(items: CalendarItem[]): CalendarStatus | null {
  if (!items.length) return null;
  if (items.some((item) => item.status === "missing")) return "missing";
  if (items.some((item) => item.status === "due")) return "due";
  return "done";
}

/**
 * The day a calendar opens on: in the current month, the next day with something still to come
 * (today if nothing is), so the panel beside it answers "what's next"; in any other month, the
 * first day with anything on it.
 */
export function initialDay(month: string, today: string, days: Map<number, { status?: CalendarStatus | null }[]>) {
  const sorted = [...days.keys()].sort((a, b) => a - b);
  if (today.startsWith(month)) {
    const todayDay = Number(today.slice(8, 10));
    const next = sorted.find((day) => day >= todayDay && days.get(day)?.some((item) => item.status === "due"));
    return next ?? todayDay;
  }
  return sorted[0] ?? 1;
}

/** "In 2 days", "Today", "Yesterday", "17 days ago", from one ISO day to another. */
export function relativeDay(date: string, today: string) {
  const [y1, m1, d1] = date.split("-").map(Number);
  const [y2, m2, d2] = today.split("-").map(Number);
  const diff = Math.round((Date.UTC(y1, m1 - 1, d1) - Date.UTC(y2, m2 - 1, d2)) / 86400000);
  if (diff === 0) return "Today";
  if (diff === 1) return "Tomorrow";
  if (diff === -1) return "Yesterday";
  return diff > 0 ? `In ${diff} days` : `${-diff} days ago`;
}
