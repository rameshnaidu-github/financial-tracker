import { z } from "zod";
import { isBrandChoice } from "./brands.ts";
import { ICON_OPTIONS } from "./category-icons.ts";
import { MOST_PEOPLE_ON_A_BILL, personKey } from "./split-bill.ts";

export const CURRENCY = "INR";
export const CURRENCY_SYMBOL = "₹";
export const WEEK_START = "monday";
export const AUTOPAY_SUBCATEGORY_ID = "sub_autopay";
/**
 * Where an insurance premium is filed.
 *
 * Not a new SubType: "Insurance" has been in the seeded list since the beginning, with its own
 * shield and its own colour, and premiums entered by hand have been going there all along. The
 * ones this application takes by itself go to the same place, so a year's insurance is one line
 * on Reports whoever entered it.
 */
export const INSURANCE_SUBCATEGORY_ID = "sub_insurance";
export const MUTUAL_FUNDS_SUBCATEGORY_ID = "sub_invest_mutual_funds";
/** Where money a holding pays back is filed: interest earned, not a sale and not odd income. */
export const INTEREST_SUBCATEGORY_ID = "sub_income_interest";
/**
 * Where income that arrives by itself is filed -- a bond's interest, a post office payout.
 *
 * The owner asked for Other income rather than Interest: a payout is not always interest, and
 * one label for all of it beats a precise one that is wrong for half of them. It is also the
 * fallback when a more specific SubType has been deleted, so an automatic credit never arrives
 * with no category at all, waiting to be filed by hand.
 */
export const OTHER_INCOME_SUBCATEGORY_ID = "sub_other_income";
export const ADJUSTMENT_TYPE_ID = "type_adjustment";
/** Choosing this on a payment offers the EMIs that are running, the way AutoPay offers subscriptions. */
export const EMI_SUBCATEGORY_ID = "sub_loan_emi";
/**
 * The same thing under Expense, because the owner asked for it in both places.
 *
 * Which one you file a payment under decides which bucket it lands in on the reports -- Expense
 * or Loan -- and nothing else: both carry the EMI kind, both reduce the EMI they name. The
 * choice is the point of having it twice.
 */
export const EXPENSE_EMI_SUBCATEGORY_ID = "sub_expense_emi";
/** Every SubType that means "this is an instalment", wherever it hangs. */
export const EMI_SUBCATEGORY_IDS = new Set<string>([EMI_SUBCATEGORY_ID, EXPENSE_EMI_SUBCATEGORY_ID]);
/**
 * What a card bill settles on one of the card's EMIs.
 *
 * The month's instalment, and never more than the EMI still has to pay -- the last one is
 * smaller than the rest, and charging the full monthly figure to a 400-rupee remainder would
 * take the outstanding below nothing.
 *
 * One rule, in one place, because the form that offers the figure and the suite that checks it
 * must not each have their own idea of it.
 */
export function cardEmiSettlementPaise(emi: {
  monthlyEmiPaise: number;
  outstandingPaise: number;
}): number {
  return Math.max(Math.min(emi.monthlyEmiPaise, emi.outstandingPaise), 0);
}

export const ADJUSTMENT_SUBCATEGORY_ID = "sub_adjustment_balance";
export const INCOME_TYPE_ID = "type_income";
export const SELF_TRANSFER_SUBCATEGORY_ID = "sub_transfer_self";
/**
 * Money lent to someone, and money they give back.
 *
 * Both live under Loan, and neither is spending or income: the money is still the owner's while
 * someone else holds it. They carry the transfer kind rather than the EMI kind, so no EMI figure
 * sees them, and the reports leave them out the way they leave out a self transfer.
 */
export const LENT_SUBCATEGORY_ID = "sub_loan_lent";
export const LOAN_REPAID_SUBCATEGORY_ID = "sub_loan_repaid";
export const LENDING_SUBCATEGORY_IDS = new Set<string>([LENT_SUBCATEGORY_ID, LOAN_REPAID_SUBCATEGORY_ID]);

/** The kind and direction a lending SubType always has, or null for any other SubType. */
export function lendingMovement(subcategoryId: string | undefined | null) {
  if (subcategoryId === LENT_SUBCATEGORY_ID) return { kind: "transfer", direction: "outflow" } as const;
  if (subcategoryId === LOAN_REPAID_SUBCATEGORY_ID) return { kind: "transfer", direction: "inflow" } as const;
  return null;
}
export const AUTOPAY_DURATION_MONTH_OPTIONS = [1, 3, 6, 12, 24, 36] as const;

export const INVESTMENT_TYPES = [
  { id: "stocks", label: "Stocks", icon: "chart-bar", color: "#4f46e5" },
  { id: "mutual_funds", label: "Mutual Funds", icon: "chart-pie", color: "#0284c7" },
  { id: "gold", label: "Gold", icon: "gold", color: "#d97706" },
  { id: "land", label: "Land", icon: "map-pin", color: "#0f766e" },
  { id: "property", label: "Property", icon: "buildings", color: "#7c3aed" },
  { id: "pf", label: "PF", icon: "piggy-bank", color: "#059669" },
  { id: "fd", label: "Fixed Deposit", icon: "vault", color: "#0891b2" },
  { id: "bonds", label: "Bonds", icon: "certificate", color: "#6d5bd0" },
  { id: "post_office", label: "Post Office", icon: "mailbox", color: "#b45309" },
  { id: "other", label: "Other", icon: "dots", color: "#64748b" }
] as const;

/**
 * A holding that pays money back at a fixed interval, and how often it does so.
 *
 * Post office schemes are the reason this exists: the money invested stays put and the interest
 * arrives in a bank account on a set day. The interval is named rather than kept as a number of
 * months so that "every six months" reads the same in the database as it does on the screen.
 */
export const PAYOUT_FREQUENCIES = [
  { id: "monthly", label: "Monthly", months: 1 },
  { id: "quarterly", label: "Quarterly", months: 3 },
  { id: "half_yearly", label: "Every 6 months", months: 6 },
  { id: "yearly", label: "Yearly", months: 12 }
] as const;

export const PAYOUT_FREQUENCY_IDS = PAYOUT_FREQUENCIES.map((item) => item.id) as [string, ...string[]];

/**
 * The types whose holdings pay money back on a schedule; everything else keeps the plain
 * invested/current pair.
 *
 * A post office scheme, a non-cumulative fixed deposit and a coupon-paying bond all work the same
 * way: the money stays where it is and the interest arrives in a bank account on a set day. So
 * all three are described by a schedule rather than by a current value anyone has to maintain.
 */
export const PAYOUT_INVESTMENT_TYPES = ["post_office", "fd", "bonds"] as const;

export function isPayoutInvestmentType(type: string | undefined) {
  return PAYOUT_INVESTMENT_TYPES.includes(type as (typeof PAYOUT_INVESTMENT_TYPES)[number]);
}

/**
 * One list of investment kinds, shared by the Investment Type's SubTypes and the Investments page.
 *
 * Each built-in kind of holding has the SubType a payment into it is filed under. Any other SubType
 * under Investment -- Silver, say -- is a kind of its own: its holdings are stored as "other" and
 * carry that SubType, which names and groups them.
 */
export const INVESTMENT_SUBTYPE_BY_TYPE = {
  stocks: "sub_invest_stocks",
  mutual_funds: MUTUAL_FUNDS_SUBCATEGORY_ID,
  gold: "sub_invest_gold",
  land: "sub_invest_land",
  property: "sub_invest_property",
  pf: "sub_invest_pf",
  fd: "sub_invest_fd",
  bonds: "sub_invest_bonds",
  post_office: "sub_invest_post_office"
} as const;

/**
 * The built-in kind a SubType stands for, or undefined for a kind of its own.
 *
 * By id first, then by name: an owner who made "Fixed Deposit" before it was a default keeps
 * theirs, and it still means Fixed Deposit rather than a second kind with the same name.
 */
export function builtInInvestmentType(subcategory: { id: string; name: string }) {
  const byId = (Object.entries(INVESTMENT_SUBTYPE_BY_TYPE) as Array<[string, string]>).find(
    ([, id]) => id === subcategory.id
  );
  if (byId) return byId[0] as keyof typeof INVESTMENT_SUBTYPE_BY_TYPE;
  const name = subcategory.name.trim().toLocaleLowerCase();
  const byName = INVESTMENT_TYPES.find((type) => type.id !== "other" && type.label.toLocaleLowerCase() === name);
  return byName?.id as keyof typeof INVESTMENT_SUBTYPE_BY_TYPE | undefined;
}

/**
 * Whether a holding is of the kind a SubType stands for: the built-in type it maps to, or a
 * holding filed under that very SubType.
 */
export function holdingIsOfKind(
  holding: { type: string; subcategoryId?: string | null },
  subcategory: { id: string; name: string }
) {
  if (holding.subcategoryId && holding.subcategoryId === subcategory.id) return true;
  const type = builtInInvestmentType(subcategory);
  return type !== undefined && holding.type === type;
}

/** What such a type is called, for a message that has to name it. */
export function investmentTypeLabel(type: string | undefined) {
  return INVESTMENT_TYPES.find((item) => item.id === type)?.label ?? "This holding";
}

export function payoutMonths(frequency: string) {
  return PAYOUT_FREQUENCIES.find((item) => item.id === frequency)?.months ?? 0;
}

/**
 * How often a thing that pays itself comes out.
 *
 * Taken from the list above rather than written again, so "quarterly is three months" is stated
 * once in this application instead of twice and drifting. Half-yearly is left out because the
 * owner asked for three; it is one filter away if it is ever wanted, and the month step for it
 * already exists.
 */
export const PAYMENT_CADENCES = PAYOUT_FREQUENCIES.filter((item) => item.id !== "half_yearly");

export const PAYMENT_CADENCE_IDS = PAYMENT_CADENCES.map((item) => item.id) as [string, ...string[]];

/** Months between one payment and the next. Zero for a cadence this application does not know,
    which callers must treat as "do not schedule anything" rather than as "every month". */
export function cadenceMonths(cadence: string) {
  return PAYMENT_CADENCES.find((item) => item.id === cadence)?.months ?? 0;
}

/**
 * Whether a schedule that started on `startDate` debits in the month `month` ("YYYY-MM").
 *
 * The bell and the upcoming-payments list both worked out the next debit as "the start day, this
 * month or next", which is right only for a monthly schedule -- a yearly subscription was
 * announced as debiting in three days every single month. This is the month half of the
 * question, which is all either of them was missing; the day half they already had.
 */
export function debitsInMonth(startDate: string, month: string, cadence: string) {
  const step = cadenceMonths(cadence);
  if (step <= 0) return false;
  const [startYear, startMonth] = startDate.split("-").map(Number);
  const [year, monthIndex] = month.split("-").map(Number);
  const elapsed = (year - startYear) * 12 + (monthIndex - startMonth);
  return elapsed >= 0 && elapsed % step === 0;
}

/** An AutoPay's or a SIP's pause: from a day, up to and not including another, or until resumed. */
export type Pause = {
  pausedFrom: string | null;
  pausedUntil: string | null;
  /** The pauses before this one, all over. The days they skipped stay skipped. */
  earlierPauses?: Pause[];
};

/** Whether a payment due on `date` is skipped by a pause. */
export function pausedOn(date: string, { pausedFrom, pausedUntil, earlierPauses = [] }: Pause): boolean {
  if (pausedFrom && date >= pausedFrom && (!pausedUntil || date < pausedUntil)) return true;
  return earlierPauses.some((earlier) => pausedOn(date, earlier));
}

export function cadenceLabel(cadence: string) {
  return PAYMENT_CADENCES.find((item) => item.id === cadence)?.label ?? "Monthly";
}

/**
 * What a policy covers.
 *
 * Four kinds and no more, because the owner named four. "Other" is not a gap in the list, it is
 * the honest answer for a policy that is none of the three -- travel, home, pet -- and giving it
 * a name stops the list growing every time one of those turns up.
 */
export const INSURANCE_KINDS = [
  { id: "health", label: "Health", icon: "heart-pulse", color: "#10b981" },
  { id: "term", label: "Term", icon: "umbrella", color: "#4f46e5" },
  { id: "vehicle", label: "Vehicle", icon: "car", color: "#2563eb" },
  { id: "other", label: "Other", icon: "shield", color: "#0284c7" }
] as const;

export const INSURANCE_KIND_IDS = INSURANCE_KINDS.map((item) => item.id) as [string, ...string[]];

export function insuranceKindLabel(kind: string) {
  return INSURANCE_KINDS.find((item) => item.id === kind)?.label ?? "Other";
}

/**
 * How long before a policy lapses it starts saying so.
 *
 * Thirty days is the usual renewal window for health and motor cover here, and it is a setting
 * rather than a constant for the same reason the card-utilisation alert is one: the right
 * number depends on the person, not on the application.
 */
export const INSURANCE_REMINDER_DEFAULT_DAYS = 30;

export function insuranceReminderDaysFromSettings(settings: Record<string, string> | undefined) {
  const parsed = Number(settings?.insurance_reminder_days ?? INSURANCE_REMINDER_DEFAULT_DAYS);
  /* Anything the application did not write -- a hand-edited row, a blank, a word -- falls back
     rather than producing NaN days, which compares false against everything and would turn the
     reminder off without saying so. */
  return Number.isFinite(parsed) && parsed >= 1 && parsed <= 365 ? Math.round(parsed) : INSURANCE_REMINDER_DEFAULT_DAYS;
}

/**
 * Whole days from one calendar day to another.
 *
 * Counted in UTC from the date parts. Built from local `Date`s instead, the clocks going
 * forward inside the span would make it 29.96 days and `Math.round` would have to paper over
 * it; in UTC every day is 24 hours and the division is exact.
 */
export function daysBetweenIsoDates(from: string, to: string) {
  const [fromYear, fromMonth, fromDay] = from.split("-").map(Number);
  const [toYear, toMonth, toDay] = to.split("-").map(Number);
  return Math.round(
    (Date.UTC(toYear, toMonth - 1, toDay) - Date.UTC(fromYear, fromMonth - 1, fromDay)) / 86_400_000
  );
}

export type PolicyExpiry = {
  /** "fine" is out of the window, "soon" is inside it, "lapsed" is cover already ended. */
  state: "fine" | "soon" | "lapsed";
  /** Days until cover ends. Zero on the day it ends, negative once it has. */
  daysLeft: number;
};

/**
 * Where a policy stands against its end date.
 *
 * `endDate` is exclusive throughout this application -- cover ends on that day, no premium
 * falls on it, and the policy reads expired from it. So a policy whose end date is today has
 * lapsed; it does not have one day left. That is the boundary this is written for, and the one
 * a reminder gets wrong if it gets anything wrong.
 */
export function policyExpiry(endDate: string, today: string, windowDays: number): PolicyExpiry {
  const daysLeft = daysBetweenIsoDates(today, endDate);
  if (daysLeft <= 0) return { state: "lapsed", daysLeft };
  return { state: daysLeft <= windowDays ? "soon" : "fine", daysLeft };
}

/** What the card and the bell both say, so they cannot word it differently. */
export function policyExpiryLabel(expiry: PolicyExpiry) {
  if (expiry.state === "lapsed") {
    const over = Math.abs(expiry.daysLeft);
    if (over === 0) return "Cover ended today";
    return `Cover ended ${over} day${over === 1 ? "" : "s"} ago`;
  }
  if (expiry.daysLeft === 1) return "Last day of cover";
  return `${expiry.daysLeft} days of cover left`;
}

/** The logo a policy of this kind wears where its insurer has none of its own. */
export function insuranceKindLogo(kind: string): { icon: string; color: string } {
  return INSURANCE_KINDS.find((item) => item.id === kind) ?? INSURANCE_KINDS[3];
}

export const INVESTMENT_TYPE_IDS = INVESTMENT_TYPES.map((type) => type.id) as [string, ...string[]];

export const COLOR_OPTIONS = [
  "#16a34a",
  "#f97316",
  "#7c3aed",
  "#dc2626",
  "#2563eb",
  "#0f766e",
  "#db2777",
  "#10b981",
  "#0891b2",
  "#059669",
  "#4f46e5",
  "#d97706",
  "#ea580c",
  "#64748b",
  "#0284c7",
  "#be123c",
  "#a21caf",
  "#65a30d",
  "#ca8a04",
  "#92400e"
] as const;

// Behaviors that bring money in. Everything else is outflow — this single rule backs
// the Reports inflow/outflow split and the Overview outflow figure so they always agree.
export const INFLOW_BEHAVIORS = new Set<string>(["income", "refund"]);

export const TAXONOMY_BEHAVIORS = [
  "expense",
  "income",
  "loan",
  "investment",
  "transfer",
  "card_payment",
  "refund",
  /*
   * A correction, and nothing else. An adjustment is the ledger admitting it was wrong about a
   * balance: it is neither money spent nor money earned, so it has a behaviour of its own rather
   * than borrowing one. Filing it as income would inflate the month; as an expense it would
   * inflate spending; as a transfer it would count as outflow, because transfers are budgetable
   * here. With its own behaviour it moves the balance and leaves every figure about the month
   * exactly where it was.
   */
  "adjustment"
] as const;

/** Behaviours that describe money the month earned or paid out. An adjustment describes neither. */
export const NEUTRAL_BEHAVIORS = new Set<string>(["adjustment"]);

export const DEFAULT_CATEGORY_TYPES = [
  {
    id: "type_expense",
    name: "Expense",
    behavior: "expense",
    icon: "receipt",
    color: "#16a34a",
    subcategories: [
      { id: "sub_groceries", name: "Groceries", icon: "carrot", color: "#16a34a" },
      { id: "sub_dining_food", name: "Dining/Food", icon: "utensils", color: "#f97316" },
      { id: "sub_entertainment", name: "Entertainment", icon: "masks", color: "#7c3aed" },
      { id: "sub_movies", name: "Movies", icon: "film", color: "#dc2626" },
      { id: "sub_transport", name: "Transport", icon: "bus", color: "#2563eb" },
      { id: "sub_shopping", name: "Shopping", icon: "shopping-bag", color: "#db2777" },
      { id: "sub_health", name: "Health", icon: "heart-pulse", color: "#10b981" },
      { id: "sub_travel", name: "Travel", icon: "plane", color: "#0891b2" },
      { id: "sub_autopay", name: "AutoPay", icon: "calendar-clock", color: "#4f46e5" },
      { id: "sub_rent", name: "Rent", icon: "key", color: "#0f766e" },
      { id: "sub_bills_utilities", name: "Bills & Utilities", icon: "zap", color: "#d97706" },
      { id: "sub_insurance", name: "Insurance", icon: "shield", color: "#0284c7" },
      { id: "sub_education", name: "Education", icon: "graduation-cap", color: "#65a30d" },
      { id: "sub_personal_care", name: "Personal care", icon: "flower", color: "#a21caf" },
      /*
       * Paying an instalment, filed as an expense. The same SubType exists under Loan; this one
       * is for people who think of an EMI leaving their account as money spent rather than as a
       * loan being serviced. Choosing it offers the card EMIs still running.
       */
      { id: "sub_expense_emi", name: "EMI", icon: "emi", color: "#be123c" }
    ]
  },
  {
    id: "type_income",
    name: "Income",
    behavior: "income",
    icon: "arrow-down-circle",
    color: "#059669",
    subcategories: [
      { id: "sub_salary", name: "Salary", icon: "briefcase", color: "#059669" },
      { id: "sub_income_loan", name: "Loan", icon: "landmark", color: "#2563eb" },
      { id: "sub_income_mutual_funds", name: "Mutual Funds", icon: "chart-pie", color: "#0284c7" },
      { id: "sub_income_stocks", name: "Stocks", icon: "chart-bar", color: "#4f46e5" },
      { id: "sub_income_interest", name: "Interest", icon: "percent", color: "#ca8a04" },
      { id: "sub_other_income", name: "Other income", icon: "coins", color: "#0f766e" }
    ]
  },
  {
    id: "type_loan",
    name: "Loan",
    behavior: "loan",
    icon: "hand-coins",
    color: "#be123c",
    subcategories: [
      { id: "sub_personal_loan", name: "Personal", icon: "user", color: "#7c3aed" },
      { id: "sub_home_loan", name: "Home", icon: "home", color: "#92400e" },
      { id: "sub_vehicle_loan", name: "Vehicle", icon: "car", color: "#2563eb" },
      { id: "sub_gold_loan", name: "Gold", icon: "gold", color: "#d97706" },
      { id: "sub_other_loan", name: "Other", icon: "dots", color: "#64748b" },
      /*
       * The one the owner asked for, and the one that works like AutoPay: choosing it offers
       * every EMI that is still running -- a card's and a loan's alike -- and the payment is
       * linked to the one chosen. The five above are kinds of loan; this is the act of paying
       * one, which is why it is a SubType beside them rather than one more kind.
       */
      { id: "sub_loan_emi", name: "EMI", icon: "emi", color: "#be123c" },
      /* Money lent out, and money coming back. Not kinds of loan the owner has, and not EMIs. */
      { id: "sub_loan_lent", name: "Lent", icon: "lent", color: "#ea580c" },
      { id: "sub_loan_repaid", name: "Loan repaid", icon: "repaid", color: "#059669" }
    ]
  },
  {
    id: "type_investment",
    name: "Investment",
    behavior: "investment",
    icon: "chart-line",
    color: "#0284c7",
    subcategories: [
      { id: "sub_invest_mutual_funds", name: "Mutual Funds", icon: "chart-pie", color: "#0284c7" },
      { id: "sub_invest_stocks", name: "Stocks", icon: "chart-bar", color: "#4f46e5" },
      { id: "sub_invest_gold", name: "Gold", icon: "gold", color: "#d97706" },
      { id: "sub_invest_land", name: "Land", icon: "map-pin", color: "#0f766e" },
      /* The rest of the Investments page's kinds, so every kind of holding has a SubType that
         money paid into it can be filed under and linked from. */
      { id: "sub_invest_property", name: "Property", icon: "buildings", color: "#7c3aed" },
      { id: "sub_invest_pf", name: "PF", icon: "piggy-bank", color: "#059669" },
      { id: "sub_invest_fd", name: "Fixed Deposit", icon: "vault", color: "#0891b2" },
      { id: "sub_invest_bonds", name: "Bonds", icon: "certificate", color: "#2563eb" },
      { id: "sub_invest_post_office", name: "Post Office", icon: "mailbox", color: "#ea580c" }
    ]
  },
  {
    id: "type_transfer",
    name: "Transfer",
    behavior: "transfer",
    icon: "paper-plane",
    color: "#4f46e5",
    subcategories: [
      { id: "sub_transfer_parents", name: "Parents", icon: "users", color: "#4f46e5" },
      { id: "sub_transfer_friend", name: "Friend", icon: "handshake", color: "#7c3aed" },
      { id: "sub_transfer_self", name: "Self transfer", icon: "arrow-left-right", color: "#0891b2" }
    ]
  },
  {
    id: "type_card_payment",
    name: "Credit Card Payment",
    behavior: "card_payment",
    icon: "credit-card",
    color: "#ea580c",
    subcategories: []
  },
  {
    // Money given back for a purchase. Linked to the original purchase, a refund nets out of
    // that purchase's SubType instead of counting as income.
    id: "type_refund",
    name: "Refund",
    behavior: "refund",
    icon: "rotate-ccw",
    color: "#0891b2",
    subcategories: []
  },
  {
    id: "type_adjustment",
    name: "Adjustment",
    behavior: "adjustment",
    icon: "scales",
    color: "#64748b",
    subcategories: [
      { id: "sub_adjustment_balance", name: "Balance adjustment", icon: "scales", color: "#64748b" }
    ]
  },
] as const;

// Defaults added after the first release. A database created before the seeded-defaults ledger
// existed gets these once; every other default it lacks was deleted by the user and stays gone.
export const DEFAULTS_ADDED_AFTER_LEDGER = new Set<string>([
  "sub_rent",
  "sub_bills_utilities",
  "sub_insurance",
  "sub_education",
  "sub_personal_care",
  "type_refund",
  /* fixes-33: an existing database has never seen these, so they are inserted rather than
     treated as defaults their owner deleted. */
  "type_adjustment",
  "sub_adjustment_balance",
  "sub_loan_emi",
  "sub_expense_emi",
  "sub_loan_lent",
  "sub_loan_repaid",
  /* invest-links: the Investments page's other kinds, so each has a SubType to link from. */
  "sub_invest_property",
  "sub_invest_pf",
  "sub_invest_fd",
  "sub_invest_bonds",
  "sub_invest_post_office"
]);

/**
 * Standard reducing-balance EMI for a loan, rounded to the rupee like banks quote it:
 * P·r·(1+r)^n / ((1+r)^n − 1) with r the monthly rate; a zero-rate loan is P / n.
 */
export function calculateEmiPaise(principalPaise: number, annualInterestRateBps: number, tenureMonths: number) {
  if (!(principalPaise > 0) || !(tenureMonths > 0)) {
    return 0;
  }
  const monthlyRate = annualInterestRateBps / 10_000 / 12;
  const emi =
    monthlyRate === 0
      ? principalPaise / tenureMonths
      : (principalPaise * monthlyRate * (1 + monthlyRate) ** tenureMonths) / ((1 + monthlyRate) ** tenureMonths - 1);
  return Math.ceil(Math.round(emi) / 100) * 100;
}

/** One month's interest on a balance at an annual rate, in paise. */
export function monthlyInterestPaise(balancePaise: number, annualInterestRateBps: number) {
  return Math.round((balancePaise * annualInterestRateBps) / 10_000 / 12);
}

export const accountTypeSchema = z.enum(["bank", "credit_card", "food_card"]);
export const paymentMethodSchema = z.enum([
  "upi",
  "credit_card",
  "bank_transfer",
  "cash",
  "other"
]);
export const directionSchema = z.enum(["inflow", "outflow"]);
export const loanPaymentTypeSchema = z.enum(["emi", "prepayment"]);
export const transactionKindSchema = z.enum([
  "expense",
  "income",
  "refund",
  "transfer",
  "card_payment",
  "reversal",
  "investment",
  "emi",
  /* A correction to a balance. Its own kind, for the same reason its behaviour is its own. */
  "adjustment"
]);
export const taxonomyBehaviorSchema = z.enum(TAXONOMY_BEHAVIORS);
export const budgetScopeTypeSchema = z.enum(["type", "subcategory"]);

/**
 * What a check says when it has no words of its own. zod's are for whoever wrote the check
 * ("Too small: expected number to be >0"), and these reach the person filling in the form, after
 * the field's name. An amount travels as paise, so its limit is never quoted.
 */
z.config({
  customError: (issue) => {
    const empty = issue.input === undefined || issue.input === null || issue.input === "";
    const limit = Number(issue.code === "too_small" ? issue.minimum : issue.code === "too_big" ? issue.maximum : 0);
    if (issue.code === "too_small" && issue.origin === "string") return empty ? "Fill this in." : `Use at least ${limit} characters.`;
    if (issue.code === "too_big" && issue.origin === "string") return `Keep this to ${limit} characters or fewer.`;
    if (issue.code === "too_small") return limit ? `This cannot be below ${limit}.` : issue.inclusive ? "This cannot be below zero." : "Enter a figure above zero.";
    if (issue.code === "too_big") return limit > 1000 ? "That figure is too large." : `This cannot be above ${limit}.`;
    if (issue.code === "invalid_type") return empty ? "Fill this in." : "This is not filled in the right way.";
    if (issue.code === "invalid_value") return "Choose one from the list.";
    return undefined;
  }
});

const idSchema = z.string().min(1);
export const dateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, { error: "Enter a valid calendar date.", abort: true })
  .refine((value) => {
    const parsed = new Date(`${value}T00:00:00Z`);
    return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
  }, "Enter a valid calendar date.");
const monthSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Enter a valid month.");
const paiseSchema = z.number().int().min(0);
const positivePaiseSchema = z.number().int().positive();
/**
 * A field an edit form can switch off.
 *
 * On an update, a key that is absent means "nobody touched this" and a key whose value is empty
 * means "switch this off". Leaving the field merely optional made those two the same request,
 * which is why a fund moved back from SIP to lump sum kept its schedule: the form had nothing
 * left to send, so the server had nothing to act on. Empty is spelled null, or "" where a form
 * control can only give back a string.
 */
function clearable<T extends z.ZodTypeAny>(schema: T) {
  return z
    .union([schema, z.literal(""), z.null()])
    .optional()
    .transform((value) => (value === undefined ? undefined : value === "" || value === null ? null : value));
}

const optionalTextSchema = z
  .string()
  .trim()
  .max(160)
  .optional()
  .transform((value) => (value === "" ? undefined : value));
const optionalIdSchema = z
  .string()
  .trim()
  .optional()
  .transform((value) => (value === "" ? undefined : value))
  .refine((value) => value === undefined || value.length > 0, "Invalid id.");

/** A day of the month a payment falls on. 31 means "the last day" in a short month. */
export const dueDaySchema = z.number().int().min(1).max(31);

/**
 * Fields a person adds to a policy, account, loan, EMI, investment or trip themselves: a nominee,
 * a folio number, a PNR -- whatever their own paperwork has that the form does not ask for.
 *
 * Every value travels as a string, so one column holds them all. An amount is whole paise as
 * digits, like every other amount here; a date is the ISO day. A sensitive value is stored as
 * the rest are -- it is hidden on screen and left out of the export, not encrypted, which is why
 * the form says it is not the place for passwords.
 */
export const CUSTOM_FIELD_TYPES = ["text", "date", "amount", "number", "notes", "sensitive"] as const;
export type CustomFieldType = (typeof CUSTOM_FIELD_TYPES)[number];
/** How many fields one record can carry. Enough for any paperwork, few enough to read. */
export const CUSTOM_FIELD_LIMIT = 20;
/** How long the label of a field can be. */
export const CUSTOM_FIELD_LABEL_MAX = 40;

const customFieldValueRule: Record<CustomFieldType, { test: (value: string) => boolean; message: string }> = {
  text: { test: (value) => value.length <= 200, message: "Keep it under 200 characters." },
  sensitive: { test: (value) => value.length <= 200, message: "Keep it under 200 characters." },
  notes: { test: (value) => value.length <= 2000, message: "Keep notes under 2,000 characters." },
  date: { test: (value) => dateSchema.safeParse(value).success, message: "Enter a valid date." },
  amount: { test: (value) => /^\d{1,15}$/.test(value), message: "Enter an amount in rupees." },
  number: { test: (value) => /^-?\d{1,12}(\.\d{1,6})?$/.test(value), message: "Enter a number." }
};

export const customFieldSchema = z
  .object({
    id: z.string().trim().min(1).max(64),
    label: z.string().trim().min(1, "Give the field a name.").max(CUSTOM_FIELD_LABEL_MAX),
    type: z.enum(CUSTOM_FIELD_TYPES),
    value: z.string().trim().min(1, "A field needs a value."),
    /** A date the bell should point at as it comes near. Meaningless on anything but a date. */
    remind: z.boolean().optional()
  })
  .superRefine((field, ctx) => {
    const rule = customFieldValueRule[field.type];
    if (!rule.test(field.value)) ctx.addIssue({ code: "custom", path: ["value"], message: `${field.label}: ${rule.message}` });
  })
  .transform(({ remind, ...field }): CustomField => (field.type === "date" && remind ? { ...field, remind: true } : field));

export const customFieldsSchema = z
  .array(customFieldSchema)
  .max(CUSTOM_FIELD_LIMIT, `A record can carry at most ${CUSTOM_FIELD_LIMIT} fields of your own.`)
  .superRefine((fields, ctx) => {
    const seen = new Set<string>();
    for (const field of fields) {
      const key = field.label.toLowerCase();
      if (seen.has(key)) ctx.addIssue({ code: "custom", message: `Two fields are both called "${field.label}".` });
      seen.add(key);
    }
  });

export type CustomField = { id: string; label: string; type: CustomFieldType; value: string; remind?: boolean };

/**
 * The fields as stored, read back forgivingly: a value written by an older build that no longer
 * passes is dropped rather than failing the whole record it sits on.
 */
export function parseStoredCustomFields(raw: unknown): CustomField[] {
  let list: unknown = raw;
  if (typeof raw === "string") {
    try {
      list = JSON.parse(raw);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(list)) return [];
  return list.flatMap((item) => {
    const parsed = customFieldSchema.safeParse(item);
    return parsed.success ? [parsed.data] : [];
  });
}

/** The same fields with every sensitive value taken out, for anything that leaves the app. */
export function withoutSensitiveValues(fields: CustomField[]): CustomField[] {
  return fields.filter((field) => field.type !== "sensitive");
}

/**
 * The logo chosen for an account or an AutoPay: a brand's key, "none", or null to guess one from
 * the name. Left out, nothing changes.
 */
const logoSchema = z
  .string()
  .refine(isBrandChoice, "That logo is not one this app has.")
  .nullable()
  .optional();

export const createAccountSchema = z
  .object({
    name: z.string().trim().min(2).max(80),
    type: accountTypeSchema,
    startingBalancePaise: paiseSchema,
    creditLimitPaise: paiseSchema.optional(),
    paymentDueDay: dueDaySchema.nullish(),
    // Zero, and the default, means no alert for this account.
    minimumBalancePaise: paiseSchema.optional(),
    customFields: customFieldsSchema.optional(),
    logo: logoSchema
  })
  .superRefine((value, ctx) => {
    if (value.type === "credit_card" && value.minimumBalancePaise) {
      ctx.addIssue({
        code: "custom",
        path: ["minimumBalancePaise"],
        message: "A credit card has an outstanding rather than a balance, so a minimum does not apply."
      });
    }
    if (value.type === "credit_card" && value.creditLimitPaise === undefined) {
      ctx.addIssue({
        code: "custom",
        path: ["creditLimitPaise"],
        message: "Credit limit is required for credit cards."
      });
    }
    if (value.type !== "credit_card" && value.creditLimitPaise !== undefined) {
      ctx.addIssue({
        code: "custom",
        path: ["creditLimitPaise"],
        message: "Credit limit applies only to credit cards."
      });
    }
  });

export const updateAccountSchema = z
  .object({
    name: z.string().trim().min(2).max(80).optional(),
    // Correcting the opening balance is how a user reconciles with their bank statement.
    startingBalancePaise: paiseSchema.optional(),
    creditLimitPaise: paiseSchema.optional(),
    paymentDueDay: dueDaySchema.nullish(),
    minimumBalancePaise: paiseSchema.optional(),
    isArchived: z.boolean().optional(),
    customFields: customFieldsSchema.optional(),
    logo: logoSchema
  })
  .refine((value) => Object.keys(value).length > 0, "No account changes provided.");

export const createCategoryTypeSchema = z.object({
  name: z.string().trim().min(2).max(50),
  behavior: taxonomyBehaviorSchema,
  icon: z.enum(ICON_OPTIONS),
  color: z.enum(COLOR_OPTIONS)
});

export const createSubcategorySchema = z.object({
  typeId: idSchema,
  name: z.string().trim().min(2).max(50),
  icon: z.enum(ICON_OPTIONS),
  color: z.enum(COLOR_OPTIONS)
});

/** A new logo for a Type or SubType that already exists. Its name and its money stay as they are. */
export const categoryLogoSchema = z.object({
  icon: z.enum(ICON_OPTIONS),
  color: z.enum(COLOR_OPTIONS)
});

export const createLoanSchema = z
  .object({
    name: z.string().trim().min(2).max(90),
    subcategoryId: idSchema,
    principalAmountPaise: positivePaiseSchema,
    startingOutstandingPaise: paiseSchema,
    startMonth: monthSchema,
    annualInterestRateBps: z.number().int().min(0).max(100_000),
    tenureMonths: z.number().int().positive().max(600),
    monthlyEmiPaise: positivePaiseSchema,
    emiDueDay: dueDaySchema.nullish(),
    // The credit card this EMI sits on. Absent for an ordinary loan; the service refuses an id
    // that is not a credit card, which a schema cannot know on its own.
    accountId: idSchema.nullish(),
    customFields: customFieldsSchema.optional()
  })
  .superRefine((value, ctx) => {
    if (value.startingOutstandingPaise > value.principalAmountPaise) {
      ctx.addIssue({
        code: "custom",
        path: ["startingOutstandingPaise"],
        message: "Outstanding amount cannot be greater than principal amount."
      });
    }
  });

export const updateLoanSchema = z
  .object({
    name: z.string().trim().min(2).max(90).optional(),
    subcategoryId: idSchema.optional(),
    principalAmountPaise: positivePaiseSchema.optional(),
    startingOutstandingPaise: paiseSchema.optional(),
    startMonth: monthSchema.optional(),
    annualInterestRateBps: z.number().int().min(0).max(100_000).optional(),
    tenureMonths: z.number().int().positive().max(600).optional(),
    monthlyEmiPaise: positivePaiseSchema.optional(),
    emiDueDay: clearable(dueDaySchema),
    /** The card an EMI runs on. Taking it away turns the EMI back into an ordinary loan. */
    accountId: clearable(idSchema),
    isArchived: z.boolean().optional(),
    customFields: customFieldsSchema.optional()
  })
  .refine((value) => Object.keys(value).length > 0, "No loan changes provided.");

export const paymentCadenceSchema = z.enum(PAYMENT_CADENCE_IDS);

/**
 * Pausing an AutoPay or a SIP from today: `until` is the day it starts again, or null to wait until
 * it is resumed by hand. A null pause resumes it now.
 */
const pauseChangeSchema = z.object({ until: dateSchema.nullable() }).nullable().optional();

/**
 * An end date, where there used to be a count of months.
 *
 * The count was fine while everything was monthly: twelve months and twelve payments were the
 * same statement. With a quarterly or a yearly cadence they stop being the same, and "runs for
 * 36 months" has to be read twice to learn when it stops. A date says it once. Policies were
 * described with a start and an end from the beginning, so this is now one rule for both.
 *
 * `endDate` is exclusive: nothing is taken on it or after it, which is how the month count
 * behaved -- a twelve-month subscription starting in January took January to December and not
 * the following January.
 */
export const createAutopaySubscriptionSchema = z
  .object({
    name: z.string().trim().min(2).max(90),
    amountPaise: positivePaiseSchema,
    startDate: dateSchema,
    endDate: dateSchema,
    cadence: paymentCadenceSchema.default("monthly"),
    /** The bank it is taken from. Without one it is a reminder; with one it pays itself. */
    accountId: idSchema.optional(),
    logo: logoSchema
  })
  .refine((value) => value.endDate > value.startDate, {
    message: "The end date has to be after the start date.",
    path: ["endDate"]
  });

export const updateAutopaySubscriptionSchema = z
  .object({
    name: z.string().trim().min(2).max(90).optional(),
    amountPaise: positivePaiseSchema.optional(),
    startDate: dateSchema.optional(),
    endDate: dateSchema.optional(),
    cadence: paymentCadenceSchema.optional(),
    accountId: clearable(idSchema),
    isArchived: z.boolean().optional(),
    pause: pauseChangeSchema,
    logo: logoSchema
  })
  .refine((value) => Object.keys(value).length > 0, "No subscription changes provided.")
  /* Only when both are being set at once. One of them alone is checked against the stored
     other, which this schema cannot see; the service does that. */
  .refine((value) => !value.startDate || !value.endDate || value.endDate > value.startDate, {
    message: "The end date has to be after the start date.",
    path: ["endDate"]
  });

/**
 * A policy.
 *
 * The policy number is the one field here that is not a figure or a date, and it is not
 * validated beyond a length: insurers number policies in every format there is, and a rule
 * guessed from three examples would reject the fourth.
 */
export const createInsurancePolicySchema = z
  .object({
    kind: z.enum(INSURANCE_KIND_IDS),
    name: z.string().trim().min(2).max(90),
    policyNumber: z.string().trim().min(1).max(60),
    startDate: dateSchema,
    endDate: dateSchema,
    cadence: paymentCadenceSchema.default("yearly"),
    premiumPaise: positivePaiseSchema,
    /** As with an AutoPay: no account means it only reminds. */
    accountId: idSchema.optional(),
    customFields: customFieldsSchema.optional()
  })
  .refine((value) => value.endDate > value.startDate, {
    message: "The end date has to be after the start date.",
    path: ["endDate"]
  });

/** Money lent to someone. No interest and no schedule: they repay what they can, when they can. */
export const createLentLoanSchema = z.object({
  name: z.string().trim().min(2).max(90),
  amountPaise: positivePaiseSchema,
  lentOn: dateSchema,
  /** The account the money left. Ignored when the lending is already in the ledger. */
  accountId: idSchema,
  /** The money left long ago and was recorded then, so nothing is taken out again. */
  alreadyRecorded: z.boolean().optional()
});

export const updateLentLoanSchema = z
  .object({
    name: z.string().trim().min(2).max(90).optional(),
    amountPaise: positivePaiseSchema.optional(),
    lentOn: dateSchema.optional()
  })
  .refine((value) => Object.keys(value).length > 0, "No changes provided.");

export const updateInsurancePolicySchema = z
  .object({
    kind: z.enum(INSURANCE_KIND_IDS).optional(),
    name: z.string().trim().min(2).max(90).optional(),
    policyNumber: z.string().trim().min(1).max(60).optional(),
    startDate: dateSchema.optional(),
    endDate: dateSchema.optional(),
    cadence: paymentCadenceSchema.optional(),
    premiumPaise: positivePaiseSchema.optional(),
    accountId: clearable(idSchema),
    customFields: customFieldsSchema.optional()
  })
  .refine((value) => Object.keys(value).length > 0, "No policy changes provided.")
  .refine((value) => !value.startDate || !value.endDate || value.endDate > value.startDate, {
    message: "The end date has to be after the start date.",
    path: ["endDate"]
  });

export const createBudgetLineSchema = z.object({
  month: monthSchema,
  scopeType: budgetScopeTypeSchema,
  scopeId: idSchema,
  amountPaise: positivePaiseSchema
});

export const updateBudgetLineSchema = z
  .object({
    amountPaise: positivePaiseSchema.optional()
  })
  .refine((value) => Object.keys(value).length > 0, "No budget changes provided.");

export const investmentTypeSchema = z.enum(INVESTMENT_TYPE_IDS);
export const payoutFrequencySchema = z.enum(PAYOUT_FREQUENCY_IDS);

/** Holdings counted in units and valued at a price per unit: gold by the gram, stocks by the share. */
export const PRICED_INVESTMENT_TYPES = ["gold", "stocks"] as const;
export type PricedInvestmentType = (typeof PRICED_INVESTMENT_TYPES)[number];
export function isPricedInvestmentType(type: string | null | undefined): type is PricedInvestmentType {
  return (PRICED_INVESTMENT_TYPES as readonly string[]).includes(type ?? "");
}
export const GOLD_PURITIES = [
  { id: "24k", label: "24K" },
  { id: "22k", label: "22K" },
  { id: "18k", label: "18K" }
] as const;
export type GoldPurity = (typeof GOLD_PURITIES)[number]["id"];
export const goldPuritySchema = z.enum(["24k", "22k", "18k"]);
/** Grams or shares: positive, and no finer than a milligram. */
const quantitySchema = z
  .number()
  .positive()
  .max(1e9)
  .refine((value) => Math.abs(value * 1000 - Math.round(value * 1000)) < 1e-6, "Use at most three decimals.");

const investmentObjectSchema = z.object({
  customFields: customFieldsSchema.optional(),
  type: investmentTypeSchema,
  name: z.string().trim().min(1).max(90),
  investedPaise: paiseSchema,
  // A paying holding derives this from its credits, so the form never asks for it.
  currentValuePaise: paiseSchema.optional(),
  /** How many units: grams for gold, shares for stocks. */
  shares: z.number().nonnegative().optional(),
  /** Gold only: which of the household's gold prices values it. */
  purity: goldPuritySchema.optional(),
  /**
   * The price of one unit, as of today: a stock's own price per share, or for gold the household's
   * price per gram of this holding's purity, which every holding of that purity is valued at.
   */
  unitPricePaise: positivePaiseSchema.optional(),
  purchaseDate: dateSchema.optional(),
  note: optionalTextSchema,
  payoutFrequency: payoutFrequencySchema.optional(),
  payoutAmountPaise: positivePaiseSchema.optional(),
  payoutDay: z.number().int().min(1).max(31).optional(),
  payoutAccountId: idSchema.optional(),
  payoutEndDate: dateSchema.optional(),
  /** An income on a holding that is not a deposit: a day it pays, fixing the months it lands in. */
  payoutFrom: dateSchema.optional(),
  sipAmountPaise: positivePaiseSchema.optional(),
  sipDay: z.number().int().min(1).max(31).optional(),
  sipAccountId: idSchema.optional(),
  /** The Investment SubType naming a kind of its own (Silver); only with type "other". */
  subcategoryId: idSchema.optional()
});

/** The type whose holdings can be bought a little each month. */
export const SIP_INVESTMENT_TYPE = "mutual_funds";

/**
 * A fund bought by instalments needs every part of the schedule, and a holding that is not a fund
 * must not carry one. Half a schedule would take nothing, which is worse than taking nothing on
 * purpose: it would look set up.
 */
function checkSipFields(
  value: {
    type?: string;
    sipAmountPaise?: number | null;
    sipDay?: number | null;
    sipAccountId?: string | null;
  },
  ctx: z.RefinementCtx
) {
  const parts = [
    ["sipAmountPaise", value.sipAmountPaise, "how much goes in each month"],
    ["sipDay", value.sipDay, "the day it goes in"],
    ["sipAccountId", value.sipAccountId, "the bank it comes from"]
  ] as const;
  // Null is this field being switched off, which is the opposite of it being given.
  const given = parts.filter(([, item]) => item !== undefined && item !== null);

  if (value.type !== SIP_INVESTMENT_TYPE) {
    for (const [path] of given) {
      ctx.addIssue({ code: "custom", path: [path], message: "Only a mutual fund can be bought as a SIP." });
    }
    return;
  }
  if (!given.length) return;
  for (const [path, item, what] of parts) {
    if (item === undefined || item === null) {
      ctx.addIssue({ code: "custom", path: [path], message: `A SIP needs ${what}.` });
    }
  }
}

/**
 * A paying holding needs every part of its schedule or it cannot pay anything out, and a holding
 * that pays an income must not carry half a schedule it could never use.
 */
function checkPayoutFields(
  value: {
    type?: string;
    payoutFrequency?: string | null;
    payoutAmountPaise?: number | null;
    payoutDay?: number | null;
    payoutAccountId?: string | null;
    payoutEndDate?: string | null;
    purchaseDate?: string | null;
  },
  ctx: z.RefinementCtx,
  required: boolean
) {
  const parts = [
    ["payoutFrequency", value.payoutFrequency, "how often the money is credited"],
    ["payoutAmountPaise", value.payoutAmountPaise, "the amount credited"],
    ["payoutDay", value.payoutDay, "the day it is credited"],
    ["payoutAccountId", value.payoutAccountId, "the bank it is credited to"],
    ["payoutEndDate", value.payoutEndDate, "the day it stops paying"]
  ] as const;

  if (isPayoutInvestmentType(value.type)) {
    if (!required) return;
    for (const [path, given, what] of parts) {
      if (given === undefined || given === null || given === "") {
        ctx.addIssue({
          code: "custom",
          path: [path],
          message: `A ${investmentTypeLabel(value.type)} holding needs ${what}.`
        });
      }
    }
    return;
  }

  /* Any other holding may pay an income -- rent from a flat, a dividend -- but only if it is
     given one whole: a schedule missing its amount or its bank could never credit anything. The
     end date is the one part it may leave out, because rent does not stop on a known day. */
  const income = parts.slice(0, 4);
  if (!required || income.every(([, given]) => given === undefined || given === null)) return;
  for (const [path, given, what] of income) {
    if (given === undefined || given === null || given === "") {
      ctx.addIssue({ code: "custom", path: [path], message: `An income from this holding needs ${what}.` });
    }
  }
}

export const createInvestmentSchema = investmentObjectSchema.superRefine((value, ctx) => {
  checkPayoutFields(value, ctx, true);
  checkSipFields(value, ctx);
  // A scheme that stopped paying before the money went in has nothing it could ever credit.
  if (value.payoutEndDate && value.purchaseDate && value.payoutEndDate <= value.purchaseDate) {
    ctx.addIssue({
      code: "custom",
      path: ["payoutEndDate"],
      message: "A holding has to stop paying after the day the money went in, not before it."
    });
  }
  // Gold and stocks are worth their units at a price, which the server works out.
  if (!isPayoutInvestmentType(value.type) && !isPricedInvestmentType(value.type) && value.currentValuePaise === undefined) {
    ctx.addIssue({
      code: "custom",
      path: ["currentValuePaise"],
      message: "Enter what this holding is worth now."
    });
  }
  checkUnitFields(value, ctx, true);
});

/**
 * Gold is counted in grams and is 24K, 22K or 18K; a stock is counted in shares. A holding of any other
 * kind has neither a purity nor a price per unit. On an edit only what was sent is checked: the
 * merged holding is checked again by the server.
 */
function checkUnitFields(
  value: { type?: string; shares?: number | null; purity?: string | null; unitPricePaise?: number | null },
  ctx: z.RefinementCtx,
  creating: boolean
) {
  // "other" with a SubType may turn out to be gold once the server reads the SubType, so it is
  // left to the server, which checks the holding as it will be saved.
  if (value.type === undefined || value.type === "other") return;
  if (isPricedInvestmentType(value.type)) {
    const unit = value.type === "gold" ? "grams" : "shares";
    if ((creating || value.shares !== undefined) && !(typeof value.shares === "number" && value.shares > 0)) {
      ctx.addIssue({ code: "custom", path: ["shares"], message: `Enter how many ${unit} this holding has.` });
    } else if (typeof value.shares === "number" && !quantitySchema.safeParse(value.shares).success) {
      ctx.addIssue({ code: "custom", path: ["shares"], message: `Enter the ${unit} with at most three decimals.` });
    }
    if (value.type === "gold" && creating && !value.purity) {
      ctx.addIssue({ code: "custom", path: ["purity"], message: "Choose whether this gold is 24K, 22K or 18K." });
    }
    if (value.type === "stocks" && value.purity) {
      ctx.addIssue({ code: "custom", path: ["purity"], message: "Only gold has a purity." });
    }
    return;
  }
  if (value.purity) {
    ctx.addIssue({ code: "custom", path: ["purity"], message: "Only gold has a purity." });
  }
  if (value.unitPricePaise !== undefined && value.unitPricePaise !== null) {
    ctx.addIssue({ code: "custom", path: ["unitPricePaise"], message: "Only gold and stocks are valued at a price per unit." });
  }
}

/**
 * Everything the investment form can switch off: the small optional fields, the whole payout
 * schedule when a holding stops being one that pays, and the whole SIP schedule when a fund goes
 * back to being bought in one go.
 */
export const updateInvestmentSchema = investmentObjectSchema
  .partial()
  .extend({
    shares: clearable(z.number().nonnegative()),
    purchaseDate: clearable(dateSchema),
    note: clearable(z.string().trim().max(160)),
    payoutFrequency: clearable(payoutFrequencySchema),
    payoutAmountPaise: clearable(positivePaiseSchema),
    payoutDay: clearable(z.number().int().min(1).max(31)),
    payoutAccountId: clearable(idSchema),
    payoutEndDate: clearable(dateSchema),
    payoutFrom: clearable(dateSchema),
    sipAmountPaise: clearable(positivePaiseSchema),
    sipDay: clearable(z.number().int().min(1).max(31)),
    sipAccountId: clearable(idSchema),
    pause: pauseChangeSchema
  })
  .superRefine((value, ctx) => {
    checkSipFields(value, ctx);
    checkUnitFields(value, ctx, false);
  })
  .refine((value) => Object.keys(value).length > 0, "No investment changes provided.");

/**
 * New prices from the Investments page: any gold price per gram, and any stock's price per
 * share. Each one revalues every holding it applies to.
 */
export const updateInvestmentPricesSchema = z
  .object({
    gold: z
      .object({
        "24k": positivePaiseSchema.optional(),
        "22k": positivePaiseSchema.optional(),
        "18k": positivePaiseSchema.optional()
      })
      .optional(),
    stocks: z.array(z.object({ investmentId: idSchema, pricePaise: positivePaiseSchema })).max(500).optional()
  })
  .refine(
    (value) => Object.values(value.gold ?? {}).some(Boolean) || Boolean(value.stocks?.length),
    "No prices were given."
  );
export type UpdateInvestmentPricesInput = z.input<typeof updateInvestmentPricesSchema>;

export const createVacationSchema = z.object({
  name: z.string().trim().min(1).max(90),
  startDate: dateSchema.optional(),
  endDate: dateSchema.optional(),
  budgetPaise: positivePaiseSchema.optional(),
  note: optionalTextSchema,
  customFields: customFieldsSchema.optional()
});

export const updateVacationSchema = z
  .object({
    name: z.string().trim().min(1).max(90).optional(),
    startDate: z.union([dateSchema, z.literal("")]).optional(),
    endDate: z.union([dateSchema, z.literal("")]).optional(),
    budgetPaise: z.union([positivePaiseSchema, z.literal(0)]).optional(),
    note: optionalTextSchema,
    isArchived: z.boolean().optional(),
    customFields: customFieldsSchema.optional()
  })
  .refine((value) => Object.keys(value).length > 0, "No vacation changes provided.");

/**
 * How holdings are listed inside an investment type.
 *
 * A type can hold a great many: twenty-nine post office deposits in one list is a wall. Grouping
 * them under the year or the month they were invested turns that into a handful of short lists.
 */
export const HOLDING_GROUPINGS = [
  { id: "year", label: "By year invested" },
  { id: "month", label: "By month invested" },
  { id: "none", label: "One list, newest first" }
] as const;

export const HOLDING_GROUPING_IDS = HOLDING_GROUPINGS.map((item) => item.id) as [string, ...string[]];
export const DEFAULT_HOLDING_GROUPING = "year";

/** Pages that greet a new account, on its first visit, with one line on what the page is for. */
export const PAGE_HINT_PAGES = [
  "reports",
  "budgets",
  "goals",
  "subscriptions",
  "insurance",
  "vacations",
  "accounts",
  "loans",
  "investments",
  "cardEmis"
] as const;
export type PageHintPage = (typeof PAGE_HINT_PAGES)[number];

export const updateSettingsSchema = z
  .object({
    cardUtilizationAlertPercent: z.number().int().min(1).max(100).optional(),
    /** How many days before a policy lapses it starts warning. */
    insuranceReminderDays: z.number().int().min(1).max(365).optional(),
    holdingGrouping: z.enum(HOLDING_GROUPING_IDS).optional(),
    /** Simple mode: the application cut down to a handful of sections, on every screen. */
    simpleMode: z.boolean().optional(),
    /** The account Add transaction opens on. Null takes the choice away. */
    defaultAccountId: idSchema.nullable().optional(),
    /** Only ever cleared: the welcome tour is finished or skipped. Only sign-up sets it. */
    tourPending: z.literal(false).optional(),
    /** The getting-started checklist is put away for good. */
    checklistDismissed: z.literal(true).optional(),
    /** A page's first-visit hint has been read; it is not shown again. */
    pageHintSeen: z.enum(PAGE_HINT_PAGES).optional(),
    /** The month's summary by email on the 1st. On unless switched off. */
    emailMonthly: z.boolean().optional(),
    /** A reminder by email three days before each bill. On unless switched off. */
    emailBills: z.boolean().optional(),
  })
  // Both became optional so either can be saved without the other; without this, an empty object
  // would be accepted and quietly change nothing.
  .refine((value) => Object.keys(value).length > 0, "No settings changes provided.");

export const updateProfileSchema = z.object({
  name: z.string().trim().max(80).optional(),
  email: z
    .string()
    .trim()
    .max(120)
    .refine((value) => value === "" || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value), {
      message: "Enter a valid email address or leave it blank."
    })
    .optional(),
  age: z
    .string()
    .trim()
    .max(3)
    .refine((value) => value === "" || (/^\d+$/.test(value) && Number(value) >= 1 && Number(value) <= 120), {
      message: "Age must be between 1 and 120, or blank."
    })
    .optional(),
  /** Only with a new email: it is also the one this person signs in with. Never stored. */
  currentPassword: z.string().max(1024).optional()
});

export const transactionSplitSchema = z.object({
  subcategoryId: idSchema,
  amountPaise: positivePaiseSchema
});

/**
 * How much of a card payment went to one EMI running on that card. A card EMI is never paid on its
 * own -- the bank charges the installment to the card and it is settled with the bill -- so the
 * payment says which EMIs it covered and for how much, instead of each needing its own payment.
 */
export const cardEmiPaymentSchema = z.object({
  loanId: idSchema,
  amountPaise: positivePaiseSchema
});

/** Somebody else's part of a bill, by the name their running total in Loans goes under. */
export const billShareSchema = z.object({
  name: z
    .string()
    .trim()
    .transform((name) => name.replace(/\s+/g, " "))
    .pipe(z.string().min(2, "Write each name with at least two letters.").max(90)),
  amountPaise: positivePaiseSchema
});

const transactionObjectSchema = z.object({
    batchId: idSchema.optional(),
    date: dateSchema,
    accountId: idSchema,
    method: paymentMethodSchema,
    merchant: optionalTextSchema,
    note: optionalTextSchema,
    typeId: idSchema.optional(),
    subcategoryId: idSchema.optional(),
    amountPaise: positivePaiseSchema,
    direction: directionSchema,
    kind: transactionKindSchema,
    transferAccountId: idSchema.optional(),
    linkedTransactionId: idSchema.optional(),
    loanId: optionalIdSchema.optional(),
    loanPaymentType: loanPaymentTypeSchema.optional(),
    subscriptionId: optionalIdSchema.optional(),
    investmentId: optionalIdSchema.optional(),
    /** A holding to create and link in the same save, of the kind the SubType stands for. */
    newInvestment: z
      .object({ name: z.string().trim().min(1).max(90), purity: goldPuritySchema.optional() })
      .optional(),
    /** The grams or shares this payment bought, for a gold or stock holding. */
    investmentQuantity: quantitySchema.optional(),
    vacationId: optionalIdSchema.optional(),
    /** The lent loan a repayment comes off, or the one a lending was written for. */
    lentLoanId: optionalIdSchema.optional(),
    cardEmiPayments: z.array(cardEmiPaymentSchema).optional(),
    splits: z.array(transactionSplitSchema).optional(),
    /** What other people owe of this bill. Whatever it leaves is the owner's own share. */
    sharedWith: z.array(billShareSchema).max(MOST_PEOPLE_ON_A_BILL, `A bill can be split between ${MOST_PEOPLE_ON_A_BILL} people at most.`).optional()
  });

export const createTransactionSchema = transactionObjectSchema.superRefine((value, ctx) => {
    if (value.sharedWith?.length) {
      const refuse = (message: string) => ctx.addIssue({ code: "custom", path: ["sharedWith"], message });
      if (value.kind !== "expense") refuse("Only an expense can be split with people.");
      if (value.splits?.length) refuse("A payment already split between SubTypes can't be split with people too.");
      if (new Set(value.sharedWith.map((share) => personKey(share.name))).size !== value.sharedWith.length) {
        refuse("The same name is there twice. Give each person one share.");
      }
      if (value.sharedWith.reduce((sum, share) => sum + share.amountPaise, 0) > value.amountPaise) {
        refuse("The shares come to more than the bill.");
      }
    }

    if (value.splits?.length) {
      const splitTotal = value.splits.reduce((sum, split) => sum + split.amountPaise, 0);
      if (splitTotal !== value.amountPaise) {
        ctx.addIssue({
          code: "custom",
          path: ["splits"],
          message: "Split amounts must exactly match the transaction amount."
        });
      }
    }

    if (value.cardEmiPayments?.length) {
      if (value.kind !== "card_payment") {
        ctx.addIssue({
          code: "custom",
          path: ["cardEmiPayments"],
          message: "Only a credit-card payment can settle the EMIs on that card."
        });
      }
      const loanIds = new Set(value.cardEmiPayments.map((payment) => payment.loanId));
      if (loanIds.size !== value.cardEmiPayments.length) {
        ctx.addIssue({
          code: "custom",
          path: ["cardEmiPayments"],
          message: "One payment can cover an EMI only once."
        });
      }
      // The EMI part comes out of this payment, so it cannot be larger than the payment. The rest
      // is left to settle the card's own spending, and may legitimately be nothing at all.
      const emiTotal = value.cardEmiPayments.reduce((sum, payment) => sum + payment.amountPaise, 0);
      if (emiTotal > value.amountPaise) {
        ctx.addIssue({
          code: "custom",
          path: ["cardEmiPayments"],
          message: "The EMI part of a payment can't be more than the payment itself."
        });
      }
    }

    if (value.kind === "card_payment" && !value.transferAccountId) {
      ctx.addIssue({
        code: "custom",
        path: ["transferAccountId"],
        message: "Card payments must choose the credit card being paid."
      });
    }

    if (value.loanPaymentType && !value.loanId) {
      ctx.addIssue({
        code: "custom",
        path: ["loanId"],
        message: "Loan payment type requires a linked loan."
      });
    }

    if (value.loanId && value.kind !== "emi") {
      ctx.addIssue({
        code: "custom",
        path: ["loanId"],
        message: "Linked loans require Type = Loan."
      });
    }

    const lending = lendingMovement(value.subcategoryId);
    if (lending && (value.kind !== lending.kind || value.direction !== lending.direction)) {
      ctx.addIssue({
        code: "custom",
        path: ["direction"],
        message:
          value.subcategoryId === LENT_SUBCATEGORY_ID
            ? "Money lent leaves the account, so it is an outflow."
            : "A repayment comes into the account, so it is an inflow."
      });
    }

    if (value.lentLoanId && !lending) {
      ctx.addIssue({
        code: "custom",
        path: ["lentLoanId"],
        message: "Only Loan → Lent or Loan → Loan repaid can be linked to a lent loan."
      });
    }

    if (value.subscriptionId && value.subcategoryId !== AUTOPAY_SUBCATEGORY_ID) {
      ctx.addIssue({
        code: "custom",
        path: ["subscriptionId"],
        message: "Linked subscriptions require SubType = AutoPay."
      });
    }

    if (value.subcategoryId === SELF_TRANSFER_SUBCATEGORY_ID) {
      if (!value.transferAccountId) {
        ctx.addIssue({
          code: "custom",
          path: ["transferAccountId"],
          message: "Self transfers must choose the account the money moves to."
        });
      } else if (value.transferAccountId === value.accountId) {
        ctx.addIssue({
          code: "custom",
          path: ["transferAccountId"],
          message: "Self transfers must move money between two different accounts."
        });
      }
    }

    if ((value.investmentId || value.newInvestment) && !value.subcategoryId) {
      ctx.addIssue({
        code: "custom",
        path: ["investmentId"],
        message: "A holding is linked through an Investment SubType. Choose one."
      });
    }
    if (value.investmentQuantity !== undefined && !value.investmentId && !value.newInvestment) {
      ctx.addIssue({
        code: "custom",
        path: ["investmentQuantity"],
        message: "Grams or shares go with a holding. Choose one."
      });
    }
    if (value.investmentId && value.newInvestment) {
      ctx.addIssue({
        code: "custom",
        path: ["newInvestment"],
        message: "Link an existing holding or create a new one, not both."
      });
    }

    if (value.vacationId && value.kind !== "expense") {
      ctx.addIssue({
        code: "custom",
        path: ["vacationId"],
        message: "Only expenses can be tagged to a vacation."
      });
    }

    if (
      (value.kind === "expense" || value.kind === "investment" || value.kind === "emi") &&
      value.direction !== "outflow"
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["direction"],
        message: "Expenses, investments, and loans must be outflows."
      });
    }

    if ((value.kind === "income" || value.kind === "refund") && value.direction !== "inflow") {
      ctx.addIssue({
        code: "custom",
        path: ["direction"],
        message: "Income and refunds must be inflows."
      });
    }
});

const clearableIdSchema = z.union([idSchema, z.literal("")]).optional().transform((value) => value || undefined);

export const updateTransactionSchema = transactionObjectSchema.partial().extend({
  typeId: clearableIdSchema,
  subcategoryId: clearableIdSchema,
  transferAccountId: clearableIdSchema,
  linkedTransactionId: clearableIdSchema,
  loanId: clearableIdSchema,
  subscriptionId: clearableIdSchema,
  investmentId: clearableIdSchema,
  investmentQuantity: clearable(quantitySchema),
  vacationId: clearableIdSchema,
  lentLoanId: clearableIdSchema
}).refine(
  (value) => Object.keys(value).length > 0,
  "No transaction changes provided."
);

export const createBatchSchema = z.object({
  weekStart: dateSchema,
  weekEnd: dateSchema,
  status: z.enum(["draft", "saved"]).default("draft")
});

/**
 * The week the entry screen is asking about. These two arrive on the query string and go straight
 * into a prepared statement, so they are checked the way every other input is: a request missing
 * one, or carrying something that is not a date, is answered with a 400 that says which.
 */
export const currentBatchQuerySchema = z
  .object({
    weekStart: dateSchema,
    weekEnd: dateSchema
  })
  .refine((value) => value.weekStart <= value.weekEnd, {
    message: "The week must start on or before it ends.",
    path: ["weekEnd"]
  });

export type AccountType = z.infer<typeof accountTypeSchema>;
export type PaymentMethod = z.infer<typeof paymentMethodSchema>;
export type Direction = z.infer<typeof directionSchema>;
export type LoanPaymentType = z.infer<typeof loanPaymentTypeSchema>;
export type TransactionKind = z.infer<typeof transactionKindSchema>;
export type TaxonomyBehavior = z.infer<typeof taxonomyBehaviorSchema>;
export type BudgetScopeType = z.infer<typeof budgetScopeTypeSchema>;
export type CreateAccountInput = z.infer<typeof createAccountSchema>;
export type UpdateAccountInput = z.infer<typeof updateAccountSchema>;
export type CreateCategoryTypeInput = z.infer<typeof createCategoryTypeSchema>;
export type CategoryLogoInput = z.infer<typeof categoryLogoSchema>;
export type CreateSubcategoryInput = z.infer<typeof createSubcategorySchema>;
export type CreateLoanInput = z.infer<typeof createLoanSchema>;
export type UpdateLoanInput = z.infer<typeof updateLoanSchema>;
export type CreateAutopaySubscriptionInput = z.infer<typeof createAutopaySubscriptionSchema>;
export type UpdateAutopaySubscriptionInput = z.infer<typeof updateAutopaySubscriptionSchema>;
export type PaymentCadence = z.infer<typeof paymentCadenceSchema>;
export type InsuranceKind = (typeof INSURANCE_KINDS)[number]["id"];
export type CreateInsurancePolicyInput = z.infer<typeof createInsurancePolicySchema>;
export type CreateLentLoanInput = z.infer<typeof createLentLoanSchema>;
export type UpdateLentLoanInput = z.infer<typeof updateLentLoanSchema>;
export type UpdateInsurancePolicyInput = z.infer<typeof updateInsurancePolicySchema>;
export type CreateBudgetLineInput = z.infer<typeof createBudgetLineSchema>;
export type UpdateBudgetLineInput = z.infer<typeof updateBudgetLineSchema>;
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
export type UpdateSettingsInput = z.infer<typeof updateSettingsSchema>;
export type HoldingGrouping = (typeof HOLDING_GROUPINGS)[number]["id"];
export type InvestmentType = z.infer<typeof investmentTypeSchema>;
export type PayoutFrequency = z.infer<typeof payoutFrequencySchema>;
export type CreateInvestmentInput = z.infer<typeof createInvestmentSchema>;
export type UpdateInvestmentInput = z.infer<typeof updateInvestmentSchema>;
export type CreateVacationInput = z.infer<typeof createVacationSchema>;
export type UpdateVacationInput = z.infer<typeof updateVacationSchema>;
export type CreateTransactionInput = z.infer<typeof createTransactionSchema>;
export type CardEmiPaymentInput = z.infer<typeof cardEmiPaymentSchema>;
export type UpdateTransactionInput = z.infer<typeof updateTransactionSchema>;
export type CreateBatchInput = z.infer<typeof createBatchSchema>;
