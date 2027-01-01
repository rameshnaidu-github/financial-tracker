/*
 * What the iPhone app should put on the lock screen, and on which day.
 *
 * The bell answers "what needs a look this week". A phone notification has to be booked ahead,
 * and the app only books when it is opened, so this answers a different question: for each bill
 * and date the bell watches, when is it next actually due? The app then books one reminder three
 * days before and one on the day.
 *
 * Kept apart from the components, like attention.ts, so the QA suite can check it under Node's
 * own type stripping, which refuses .tsx.
 */
import { debitsInMonth, pausedOn } from "../shared/finance.ts";
import type { RemindableRecord } from "./custom-fields.ts";
import type { Account, AutopaySubscription, InsurancePolicy, Loan } from "./types.ts";
import type { Page } from "./navigation.ts";

/**
 * One thing coming up. `what` names it without an amount: the words show on a locked phone,
 * where anyone holding it can read them.
 */
export type PhoneReminder = { id: string; what: string; dueDate: string; page: Page };

/** How far ahead to book. Far enough to cover a month without opening the app. */
export const PHONE_REMINDER_HORIZON_DAYS = 45;

function isoDate(year: number, monthIndex: number, day: number) {
  // Held to the month's last day: a bill on the 31st falls on the 30th in a 30-day month.
  const last = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, monthIndex, Math.min(day, last))).toISOString().slice(0, 10);
}

export function addDays(iso: string, days: number) {
  const date = new Date(`${iso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/**
 * The next date a monthly due day falls on, from today on, passing over any cycle already paid.
 * A payment counts for a cycle when it was made after the cycle before it fell due -- the same
 * rule the bell uses, so the two never disagree about whether a bill is settled.
 *
 * `months` limits which months are real due months (a quarterly debit, say); it defaults to all.
 */
function nextDueDate(
  dueDay: number,
  today: string,
  lastPaidOn: string | null | undefined,
  months: (monthKey: string) => boolean = () => true
): string | null {
  const year = Number(today.slice(0, 4));
  const monthIndex = Number(today.slice(5, 7)) - 1;
  let previous = isoDate(year, monthIndex - 1, dueDay);
  for (let step = 0; step <= 13; step += 1) {
    const due = isoDate(year, monthIndex + step, dueDay);
    const real = months(due.slice(0, 7));
    if (due >= today && real && !(lastPaidOn && lastPaidOn > previous)) return due;
    if (real) previous = due;
  }
  return null;
}

export function phoneReminders({
  accounts,
  loans,
  subscriptions,
  policies,
  remindable,
  today,
  horizonDays = PHONE_REMINDER_HORIZON_DAYS
}: {
  accounts: Account[];
  loans: Loan[];
  subscriptions: AutopaySubscription[];
  policies: InsurancePolicy[];
  remindable: RemindableRecord[];
  today: string;
  horizonDays?: number;
}): PhoneReminder[] {
  const until = addDays(today, horizonDays);
  const reminders: PhoneReminder[] = [];
  const add = (reminder: PhoneReminder) => {
    if (reminder.dueDate >= today && reminder.dueDate <= until) reminders.push(reminder);
  };

  for (const account of accounts) {
    if (account.isArchived || account.type !== "credit_card" || account.outstandingPaise <= 0) continue;
    if (!account.paymentDueDay) continue;
    const due = nextDueDate(account.paymentDueDay, today, account.lastPaymentOn);
    if (due) add({ id: `card-${account.id}`, what: `${account.name} bill`, dueDate: due, page: "accounts" });
  }

  for (const loan of loans) {
    if (loan.isArchived || loan.outstandingPaise <= 0 || !loan.emiDueDay) continue;
    const due = nextDueDate(loan.emiDueDay, today, loan.lastEmiPaidOn);
    if (due) add({ id: `emi-${loan.id}`, what: `${loan.name} instalment`, dueDate: due, page: "loans" });
  }

  for (const subscription of subscriptions) {
    if (subscription.isArchived || subscription.status !== "active") continue;
    const day = Number(subscription.startDate.slice(8, 10));
    const due = nextDueDate(
      day,
      today,
      subscription.lastPaidOn,
      (month) =>
        debitsInMonth(subscription.startDate, month, subscription.cadence) &&
        !pausedOn(`${month}-${subscription.startDate.slice(8, 10)}`, subscription)
    );
    if (due && (!subscription.endDate || due <= subscription.endDate)) {
      add({ id: `autopay-${subscription.id}`, what: `${subscription.name} autopay`, dueDate: due, page: "subscriptions" });
    }
  }

  for (const policy of policies) {
    if (!policy.endDate) continue;
    add({ id: `policy-${policy.id}`, what: `${policy.name} renewal`, dueDate: policy.endDate, page: "insurance" });
  }

  // A date someone added to a record and asked to be reminded of: a visa expiry, an FD maturing.
  for (const record of remindable) {
    for (const field of record.customFields) {
      if (field.type !== "date" || !field.remind) continue;
      add({ id: `field-${record.id}-${field.id}`, what: `${field.label}, ${record.name}`, dueDate: field.value, page: record.page });
    }
  }

  return reminders.sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.id.localeCompare(b.id));
}
