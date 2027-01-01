/*
 * What the bell at the top of every page is pointing at.
 *
 * Lifted out of App.tsx unchanged. It is a pure function of the data the shell already holds --
 * no state, no rendering -- and it decides whether a reminder fires at all, which makes it
 * exactly the kind of thing that should be testable. It could not be: the QA suite runs under
 * Node's own type stripping, which handles .ts and refuses .tsx, so nothing in a component file
 * can be imported by a test. Its own module, and the suite can reach it.
 */
import {
  INSURANCE_REMINDER_DEFAULT_DAYS,
  debitsInMonth,
  pausedOn,
  insuranceKindLabel,
  policyExpiry,
  policyExpiryLabel
} from "../shared/finance.ts";
import { customFieldReminders, type RemindableRecord } from "./custom-fields.ts";
import { formatINRWhole, ordinalDay } from "./format.ts";
import type { Page } from "./navigation.ts";
import type { Account, AutopaySubscription, InsurancePolicy, Loan } from "./types.ts";
import type { NudgeBudget, RepeatingPayment } from "../shared/engagement.ts";

/** How much of its limit a card is using, as a whole percent. A card with no limit uses none. */
export function cardUsagePercent(account: Account): number {
  const limit = account.creditLimitPaise ?? 0;
  if (limit <= 0) {
    return 0;
  }
  return Math.round((Math.max(account.outstandingPaise, 0) / limit) * 100);
}

function addDays(isoDate: string, days: number) {
  const date = new Date(`${isoDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** The same day a month earlier, held to that month's last day: 31 March gives 28 February. */
function previousDueDate(isoDate: string) {
  const [year, month, day] = isoDate.split("-").map(Number);
  const lastDay = new Date(Date.UTC(year, month - 1, 0)).getUTCDate();
  const previous = new Date(Date.UTC(year, month - 2, Math.min(day, lastDay)));
  return previous.toISOString().slice(0, 10);
}

/** One thing asking to be looked at, and where looking at it happens. */
export type AttentionItem = {
  id: string;
  label: string;
  detail: string;
  page: Page;
  /** What the page opens showing only, where the whole page would leave it to be hunted for. */
  filters?: Record<string, string>;
  tone: "warning" | "danger" | "neutral";
  /** Pressed, it opens the entry form rather than a page. */
  action?: "record";
};

/** Whole days from one date to a later one. */
function daysFrom(fromIso: string, toIso: string) {
  const [fy, fm, fd] = fromIso.split("-").map(Number);
  const [ty, tm, td] = toIso.split("-").map(Number);
  return Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / 86_400_000);
}

/** "Monday" within the week, "12 Dec" before that. */
function sinceLabel(isoDate: string, today: string) {
  const date = new Date(`${isoDate}T00:00:00`);
  return daysFrom(isoDate, today) < 7
    ? date.toLocaleDateString("en-IN", { weekday: "long" })
    : date.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

/** Three days with nothing recorded is when the month's figures start to drift from the truth. */
export const QUIET_DAYS = 3;

/**
 * What actually needs attention, in the order it deserves it.
 *
 * The reference's shell has a bell on it. A bell that is always lit, or lit by nothing, is
 * decoration -- so this is a rule rather than a list: each item is a condition that is either
 * true of the data or absent entirely. Nothing needing attention produces nothing, and the
 * control says so rather than showing an empty tray.
 *
 * Each condition is one the owner can act on today:
 *   - transactions with no category, which quietly fall out of every report and budget
 *   - a bill due in the next week: a card's payment, a loan's instalment, a subscription's debit
 *   - a card past the utilisation the owner themselves set as the line
 *   - a budget line over its limit, or on course to be by the month's end
 *   - three days with nothing recorded, while there is a history to keep up
 *   - a payment that has gone out every month and could be an AutoPay
 *
 * `today` is passed rather than read, so the same data gives the same answer on any day a test
 * cares to ask about.
 */
export function attentionItems({
  accounts,
  loans,
  subscriptions,
  policies = [],
  uncategorizedCount,
  cardAlertPercent,
  insuranceReminderDays = INSURANCE_REMINDER_DEFAULT_DAYS,
  remindable = [],
  budget = [],
  lastRecordedOn = null,
  repeating = [],
  today
}: {
  accounts: Account[];
  loans: Loan[];
  subscriptions: AutopaySubscription[];
  policies?: InsurancePolicy[];
  uncategorizedCount: number;
  cardAlertPercent: number;
  insuranceReminderDays?: number;
  /** Records whose own dated fields can ask for a reminder: policies, accounts, loans, trips. */
  remindable?: RemindableRecord[];
  /** Budget lines over, or on course to go over, as the server worked them out. */
  budget?: NudgeBudget[];
  /** The day the person last recorded something themselves. Null when nothing ever was. */
  lastRecordedOn?: string | null;
  /** Payments that keep repeating and could be AutoPay. */
  repeating?: RepeatingPayment[];
  today: string;
}): AttentionItem[] {
  const items: AttentionItem[] = [];
  const day = Number(today.slice(8, 10));
  const daysInMonth = new Date(Number(today.slice(0, 4)), Number(today.slice(5, 7)), 0).getDate();
  /* "Within the next week" has to wrap: on the 28th, a bill on the 2nd is four days off, not
     twenty-six days behind. A day already past this month is not due again until next month. */
  const daysAway = (dueDay: number) => (dueDay >= day ? dueDay - day : dueDay + daysInMonth - day);
  const soon = (dueDay: number | null) => dueDay !== null && dueDay >= 1 && daysAway(dueDay) <= 7;
  /*
   * Already paid for this cycle: a payment recorded after the previous due date. A bill paid
   * early, or a debit already taken today, has nothing left to remind about.
   */
  const paidThisCycle = (dueDay: number, lastPaidOn: string | null | undefined) =>
    Boolean(lastPaidOn) && (lastPaidOn as string) > previousDueDate(addDays(today, daysAway(dueDay)));
  const live = accounts.filter((account) => !account.isArchived);

  if (uncategorizedCount > 0) {
    items.push({
      id: "uncategorized",
      label: `${uncategorizedCount} transaction${uncategorizedCount === 1 ? "" : "s"} need${
        uncategorizedCount === 1 ? "s" : ""
      } a category`,
      detail: "Until they have one they are missing from reports and budgets.",
      page: "transactions",
      filters: { status: "uncategorized" },
      tone: "warning"
    });
  }

  for (const account of live) {
    if (account.type !== "credit_card" || account.outstandingPaise <= 0) continue;
    if (!soon(account.paymentDueDay)) continue;
    if (paidThisCycle(account.paymentDueDay as number, account.lastPaymentOn)) continue;
    const away = daysAway(account.paymentDueDay as number);
    items.push({
      id: `card-due-${account.id}`,
      label: `${account.name} bill due ${away === 0 ? "today" : away === 1 ? "tomorrow" : `in ${away} days`}`,
      detail: `${formatINRWhole(account.outstandingPaise)} outstanding.`,
      page: "accounts",
      tone: away <= 1 ? "danger" : "warning"
    });
  }

  for (const loan of loans) {
    if (loan.isArchived || loan.outstandingPaise <= 0 || !soon(loan.emiDueDay)) continue;
    if (paidThisCycle(loan.emiDueDay as number, loan.lastEmiPaidOn)) continue;
    const away = daysAway(loan.emiDueDay as number);
    items.push({
      id: `emi-due-${loan.id}`,
      label: `${loan.name} instalment due ${away === 0 ? "today" : away === 1 ? "tomorrow" : `in ${away} days`}`,
      detail: `${formatINRWhole(loan.monthlyEmiPaise)} a month.`,
      page: "loans",
      tone: away <= 1 ? "danger" : "warning"
    });
  }

  /*
   * A policy about to lapse, and one that already has.
   *
   * Unlike everything else in this list, which asks "is the due day within a week", a policy
   * is measured against a real date and a window the owner sets -- a renewal needs weeks of
   * notice, not days, and a bill does not. And unlike everything else, it does not stop
   * mattering once the date has passed: a lapsed policy is the loudest thing here, and stays
   * loud until its end date is moved or it is deleted.
   */
  for (const policy of policies) {
    const expiry = policyExpiry(policy.endDate, today, insuranceReminderDays);
    if (expiry.state === "fine") continue;
    items.push({
      id: `insurance-${policy.id}`,
      label:
        expiry.state === "lapsed"
          ? `${policy.name} has lapsed`
          : `${policy.name} expires ${expiry.daysLeft === 1 ? "tomorrow" : `in ${expiry.daysLeft} days`}`,
      detail:
        expiry.state === "lapsed"
          ? `${policyExpiryLabel(expiry)}. Renew it, or change the end date if you already have.`
          : `${insuranceKindLabel(policy.kind)} cover · ${policyExpiryLabel(expiry)}.`,
      page: "insurance",
      tone: expiry.state === "lapsed" || expiry.daysLeft <= 7 ? "danger" : "warning"
    });
  }

  for (const subscription of subscriptions) {
    if (subscription.isArchived || subscription.status !== "active") continue;
    const debitDay = Number(subscription.startDate.slice(8, 10));
    if (!soon(debitDay)) continue;
    const away = daysAway(debitDay);
    // The day is right for every cadence; the month is only right for monthly. A day already
    // past this month falls next month, which is the same wrap daysAway makes.
    const [year, monthIndex] = today.split("-").map(Number);
    const dueMonth = new Date(year, monthIndex - 1 + (debitDay >= day ? 0 : 1), 1);
    const dueMonthKey = `${dueMonth.getFullYear()}-${String(dueMonth.getMonth() + 1).padStart(2, "0")}`;
    if (!debitsInMonth(subscription.startDate, dueMonthKey, subscription.cadence)) continue;
    if (pausedOn(`${dueMonthKey}-${subscription.startDate.slice(8, 10)}`, subscription)) continue;
    if (paidThisCycle(debitDay, subscription.lastPaidOn)) continue;
    items.push({
      id: `autopay-${subscription.id}`,
      label: `${subscription.name} debits ${away === 0 ? "today" : away === 1 ? "tomorrow" : `in ${away} days`}`,
      detail: `${formatINRWhole(subscription.amountPaise)}${
        subscription.accountName ? ` from ${subscription.accountName}` : ", with no account to take it from"
      }.`,
      page: "subscriptions",
      tone: subscription.accountName ? "neutral" : "warning"
    });
  }

  for (const account of live) {
    if (account.type !== "credit_card") continue;
    const used = cardUsagePercent(account);
    if (used < cardAlertPercent) continue;
    items.push({
      id: `card-usage-${account.id}`,
      label: `${account.name} is ${used}% used`,
      detail: `Your alert is set at ${cardAlertPercent}%.`,
      page: "accounts",
      tone: used >= 90 ? "danger" : "warning"
    });
  }

  for (const line of budget) {
    const over = line.actualPaise - line.amountPaise;
    items.push(
      line.status === "over"
        ? {
            id: `budget-${line.id}`,
            label: `${line.name} is ${formatINRWhole(over)} over budget`,
            detail: `${formatINRWhole(line.actualPaise)} spent of ${formatINRWhole(line.amountPaise)} this month.`,
            page: "budgets",
            tone: "danger"
          }
        : line.projectedPaise <= line.amountPaise
          ? {
              id: `budget-${line.id}`,
              label: `${line.name} has nearly used its budget`,
              detail: `${formatINRWhole(line.actualPaise)} of ${formatINRWhole(line.amountPaise)} spent this month.`,
              page: "budgets",
              tone: "warning"
            }
          : {
              id: `budget-${line.id}`,
              label: `${line.name} is on course to go over`,
              detail: `${formatINRWhole(line.actualPaise)} of ${formatINRWhole(line.amountPaise)} spent, heading for ${formatINRWhole(
                line.projectedPaise
              )}.`,
              page: "budgets",
              tone: "warning"
            }
    );
  }

  /* Only for somebody who has been recording: a new account has the getting-started list for
     that, and a nudge about a habit never formed is nagging. */
  if (lastRecordedOn && daysFrom(lastRecordedOn, today) >= QUIET_DAYS) {
    items.push({
      id: "quiet",
      label: `Nothing recorded since ${sinceLabel(lastRecordedOn, today)}`,
      detail: "Anything to add? Every total in the app is only as good as what is in it.",
      page: "transactions",
      tone: "neutral",
      action: "record"
    });
  }

  for (const payment of repeating) {
    items.push({
      id: `repeat-${payment.key}`,
      label: `${payment.merchant} looks like a monthly payment`,
      detail: `${formatINRWhole(payment.amountPaise)} around the ${ordinalDay(payment.dayOfMonth)}, ${payment.months} months running. Track it as an AutoPay?`,
      page: "subscriptions",
      tone: "neutral"
    });
  }

  /* A date the person added to a record and asked to be reminded of -- a visa expiry, a card's
     expiry, an FD maturing. Only a week out does it turn red, as a bill does. */
  for (const { record, field, daysLeft } of customFieldReminders(remindable, today)) {
    items.push({
      id: `field-${record.id}-${field.id}`,
      label: `${field.label} ${daysLeft === 0 ? "is today" : daysLeft === 1 ? "is tomorrow" : `in ${daysLeft} days`}`,
      detail: `${record.name} · ${new Date(`${field.value}T00:00:00`).toLocaleDateString("en-IN", {
        day: "numeric",
        month: "short",
        year: "numeric"
      })}.`,
      page: record.page,
      tone: daysLeft <= 7 ? "danger" : "warning"
    });
  }

  // Worst first, so the control's own count and its first line agree about what matters.
  const weight = { danger: 0, warning: 1, neutral: 2 } as const;
  return items.sort((a, b) => weight[a.tone] - weight[b.tone]);
}
