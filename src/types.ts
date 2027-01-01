import type { CustomField } from "../shared/finance.ts";
import type { LentEntry } from "../shared/split-bill.ts";
export type AccountType = "bank" | "credit_card" | "food_card";
export type Direction = "inflow" | "outflow";
export type LoanPaymentType = "emi" | "prepayment";
export type TransactionKind =
  | "expense"
  | "income"
  | "refund"
  | "transfer"
  | "card_payment"
  | "reversal"
  | "investment"
  | "emi"
  /** A correction to a balance: neither spending nor income. */
  | "adjustment";
export type PaymentMethod = "upi" | "credit_card" | "bank_transfer" | "cash" | "other";
export type TaxonomyBehavior =
  | "expense"
  | "income"
  | "loan"
  | "investment"
  | "transfer"
  | "card_payment"
  | "refund"
  /** A correction to a balance: counted in no total about the month. */
  | "adjustment";
export type BudgetScopeType = "type" | "subcategory";

export type Account = {
  id: string;
  name: string;
  type: AccountType;
  startingBalancePaise: number;
  creditLimitPaise: number | null;
  balancePaise: number;
  outstandingPaise: number;
  minimumBalancePaise: number;
  spendOutstandingPaise: number;
  emiOutstandingPaise: number;
  availableLimitPaise: number | null;
  paymentDueDay: number | null;
  /** For a credit card: the date of the latest bill payment into it. */
  lastPaymentOn: string | null;
  isArchived: boolean;
  /** Fields the person added themselves, in the order they added them. */
  customFields: CustomField[];
  /** A brand's key from shared/brands.ts, "none" for no logo, or null to guess one from the name. */
  logo: string | null;
};

export type Category = {
  id: string;
  name: string;
  icon: string;
  color: string;
  isSystem: boolean;
  isLocked: boolean;
  sortOrder: number;
};

export type Subcategory = {
  id: string;
  typeId: string;
  name: string;
  icon: string;
  color: string;
  isSystem: boolean;
  isLocked: boolean;
  sortOrder: number;
};

export type CategoryType = {
  id: string;
  name: string;
  behavior: TaxonomyBehavior;
  icon: string;
  color: string;
  isSystem: boolean;
  isLocked: boolean;
  sortOrder: number;
  subcategories: Subcategory[];
};

export type Transaction = {
  id: string;
  batchId: string | null;
  date: string;
  accountId: string;
  accountName: string;
  accountType: AccountType;
  method: PaymentMethod;
  merchant: string | null;
  note: string | null;
  categoryName: string | null;
  categoryIcon: string | null;
  categoryColor: string | null;
  typeId: string | null;
  typeName: string | null;
  typeIcon: string | null;
  typeColor: string | null;
  typeBehavior: TaxonomyBehavior | null;
  subcategoryId: string | null;
  subcategoryName: string | null;
  subcategoryIcon: string | null;
  subcategoryColor: string | null;
  amountPaise: number;
  direction: Direction;
  kind: TransactionKind;
  status: "categorized" | "uncategorized" | "split";
  transferAccountId: string | null;
  transferAccountName: string | null;
  linkedTransactionId: string | null;
  /** How much of this purchase has already come back as linked refunds. */
  refundedPaise: number;
  /** For a card payment: how much of it settled EMI installments running on that card. */
  cardEmiPaise: number;
  loanId: string | null;
  loanName: string | null;
  loanPaymentType: LoanPaymentType | null;
  loanPrincipalPaise: number | null;
  loanInterestPaise: number | null;
  subscriptionId: string | null;
  subscriptionName: string | null;
  investmentId: string | null;
  investmentName: string | null;
  /** The grams or shares this payment bought, for a gold or stock holding. */
  investmentQuantity: number | null;
  vacationId: string | null;
  vacationName: string | null;
  /** The lent loan this lending or repayment belongs to. */
  lentLoanId: string | null;
  lentLoanName: string | null;
  /** What other people owe of this bill, when it was split with them. The amount stays the whole bill. */
  sharedWith: BillShare[];
  createdAt: string;
  updatedAt: string;
};

export type VacationSubtypeBreakdown = {
  subcategoryId: string;
  name: string;
  icon: string;
  color: string;
  amountPaise: number;
};

export type Vacation = {
  id: string;
  name: string;
  startDate: string | null;
  endDate: string | null;
  budgetPaise: number | null;
  note: string | null;
  isArchived: boolean;
  totalSpentPaise: number;
  transactionCount: number;
  remainingPaise: number | null;
  breakdown: VacationSubtypeBreakdown[];
  createdAt: string;
  updatedAt: string;
  /** Fields the person added themselves, in the order they added them. */
  customFields: CustomField[];
};

export type AutopaySubscription = {
  id: string;
  name: string;
  amountPaise: number;
  startDate: string;
  /** Exclusive: nothing is taken on this day or after it. */
  endDate: string;
  /** "monthly", "quarterly" or "yearly" -- how often the amount comes out. */
  cadence: string;
  paymentCount: number;
  status: "active" | "expired";
  /** The bank it is taken from. Without one it only reminds; with one it pays itself. */
  accountId: string | null;
  accountName: string | null;
  /** The date of the latest payment linked to it. */
  lastPaidOn: string | null;
  isArchived: boolean;
  /** Skips every debit from pausedFrom up to, and not including, pausedUntil; null waits for a resume. */
  pausedFrom: string | null;
  pausedUntil: string | null;
  /** As Account.logo. */
  logo: string | null;
};

export type Loan = {
  id: string;
  name: string;
  subcategoryId: string;
  subcategoryName: string;
  subcategoryIcon: string;
  subcategoryColor: string;
  accountId: string | null;
  accountName: string | null;
  principalAmountPaise: number;
  startingOutstandingPaise: number;
  outstandingPaise: number;
  openingPrincipalPaidPaise: number;
  trackedPrincipalPaidPaise: number;
  principalPaidPaise: number;
  trackedInterestPaidPaise: number;
  interestPaidPaise: number;
  estimatedHistoricalInterestPaidPaise: number;
  estimatedInterestPaidPaise: number;
  startMonth: string;
  annualInterestRateBps: number;
  tenureMonths: number;
  monthlyEmiPaise: number;
  emiDueDay: number | null;
  monthsElapsed: number;
  monthsLeft: number | null;
  closureMonth: string | null;
  /** The date of the latest EMI recorded against it. */
  lastEmiPaidOn: string | null;
  isArchived: boolean;
  createdAt: string;
  updatedAt: string;
  /** Fields the person added themselves, in the order they added them. */
  customFields: CustomField[];
};

export type Bootstrap = {
  settings: Record<string, string>;
  profile: UserProfile;
  accounts: Account[];
  categoryTypes: CategoryType[];
  loans: Loan[];
  cardEmis: Loan[];
  subscriptions: AutopaySubscription[];
  insurancePolicies: InsurancePolicy[];
  lentLoans: LentLoan[];
  investments: Investment[];
  /** The household's price for a gram of 24K, 22K and 18K gold. */
  goldPrices: GoldPrices;
  vacations: Vacation[];
  /** Whether this site can hear a transaction said aloud. Without it no microphone is shown. */
  voiceAvailable: boolean;
};

/** One other person's part of a bill. */
export type BillShare = { name: string; amountPaise: number };

/** Money lent to someone: what was lent, what has come back, and what is still owed. */
export type LentLoan = {
  id: string;
  name: string;
  /** Everything they have had: lent outright, and their shares of bills. */
  amountPaise: number;
  /** The part lent outright. Nought for somebody who only owes shares of bills. */
  directPaise: number;
  lentOn: string;
  repaidPaise: number;
  owedPaise: number;
  repaymentCount: number;
  lastRepaidOn: string | null;
  /** The ledger entry the app wrote for the lending; null when it was already recorded. */
  lendingTransactionId: string | null;
  createdAt: string;
  /** Where the total comes from, newest first. */
  entries: LentEntry[];
};

/**
 * A policy, and the premium it takes.
 *
 * Shaped like an AutoPay on purpose -- the money leaves the same way and the same engine takes
 * it. What a policy adds is the kind of cover, the insurer's number for it, and a date cover
 * actually stops on rather than a schedule that happens to run out.
 */
export type InsurancePolicy = {
  id: string;
  /** "health", "term", "vehicle" or "other". */
  kind: string;
  name: string;
  policyNumber: string;
  startDate: string;
  /** Exclusive: cover ends on this day and no premium falls on it. */
  endDate: string;
  cadence: string;
  premiumPaise: number;
  paymentCount: number;
  status: "active" | "expired";
  /** The account it is taken from. Without one it only reminds. */
  accountId: string | null;
  accountName: string | null;
  /** Fields the person added themselves, in the order they added them. */
  customFields: CustomField[];
};

export type UserProfile = {
  name: string;
  email: string;
  age: string;
};

export type BackupStatus = {
  /** "host" means the database's host keeps them; "nobody" means nothing is keeping any. */
  managedBy: "host" | "nobody";
  /** What a person can always do for themselves, whoever keeps the database. */
  exportPath: string;
};

export type Batch = {
  id: string;
  weekStart: string;
  weekEnd: string;
  status: "draft" | "saved";
  createdAt: string;
  savedAt: string | null;
};

export type Overview = {
  month: string;
  accounts: Account[];
  summary: {
    availableCashPaise: number;
    /** A food card's balance: money, but not money that can pay a bill. Shown beside the cash. */
    foodCardCashPaise: number;
    creditOutstandingPaise: number;
    /** What was spent on credit cards this month, EMI installments excluded. */
    cardSpendingPaise: number;
    totalSpendingPaise: number;
    totalOutflowPaise: number;
    totalInflowPaise: number;
    incomePaise: number;
    /** Spending mix total: everything spent this month except money put into investments. */
    spendingPaise: number;
    investedPaise: number;
    uncategorizedCount: number;
  };
  comparison: {
    month: string;
    throughDay: number;
    partial: boolean;
    inflowPaise: number;
    outflowPaise: number;
  };
  categoryReport: ReportCategory[];
};

export type UpcomingPayment = {
  id: string;
  kind: "autopay" | "sip" | "loan" | "card";
  name: string;
  dueDate: string;
  daysAway: number;
  amountPaise: number;
  /** Set when an AutoPay fell due and its bank did not cover it, naming that bank. */
  notCoveredBy?: string;
  /** Why it was not taken: the bank was short, or the bank has been archived. */
  heldBecause?: "short" | "archived";
};

export type UpcomingPayments = {
  windowDays: number;
  totalPaise: number;
  items: UpcomingPayment[];
};

export type ReportCategory = {
  subcategoryId?: string;
  typeId?: string;
  name: string;
  icon: string;
  color: string;
  amountPaise: number;
  share: number;
};

export type ReportType = {
  typeId: string;
  name: string;
  behavior: TaxonomyBehavior | "uncategorized";
  icon: string;
  color: string;
  amountPaise: number;
  share: number;
  subcategories: Array<{
    subcategoryId: string;
    name: string;
    icon: string;
    color: string;
    amountPaise: number;
    share: number;
  }>;
};

export type MonthlyReport = {
  month: string;
  start: string;
  end: string;
  totalSpendingPaise: number;
  totalOutflowPaise: number;
  totalInflowPaise: number;
  incomePaise: number;
  emiPaise: number;
  loanPaise: number;
  investmentPaise: number;
  categories: ReportCategory[];
  types: ReportType[];
};

export type WealthSummary = {
  netWorth: {
    liquidPaise: number;
    restrictedPaise: number;
    investmentsPaise: number;
    liabilitiesPaise: number;
    netWorthPaise: number;
  };
  history: Array<{ month: string; netWorthPaise: number }>;
  allocation: Array<{ key: string; label: string; color: string; valuePaise: number }>;
  cashflow: {
    incomePaise: number;
    expensePaise: number;
    savedPaise: number;
    savingsRatePercent: number | null;
  };
  runwayMonths: number | null;
};

export type GoldPurity = "24k" | "22k" | "18k";
export type GoldPrice = { pricePaise: number; asOf: string };
export type GoldPrices = Record<GoldPurity, GoldPrice | null>;

export type InvestmentType = "stocks" | "mutual_funds" | "gold" | "land" | "property" | "pf" | "fd" | "bonds" | "post_office" | "other";
export type PayoutFrequency = "monthly" | "quarterly" | "half_yearly" | "yearly";

export type Investment = {
  id: string;
  type: InvestmentType;
  /** The Investment SubType naming a kind of its own (Silver). Empty for a built-in kind. */
  subcategoryId: string | null;
  typeLabel: string;
  icon: string;
  color: string;
  name: string;
  investedPaise: number;
  currentValuePaise: number;
  gainPaise: number;
  gainPercent: number;
  /** The figures as last typed in; investedPaise/currentValuePaise add linked SIPs since then. */
  enteredInvestedPaise: number;
  enteredCurrentValuePaise: number;
  investedAsOf: string;
  valueAsOf: string;
  sipsSinceCount: number;
  sipsSincePaise: number;
  /** The units as last typed in (grams for gold, shares for stocks), before payments since. */
  shares: number | null;
  /** Gold and stocks: the units held now, payments since included. Null until it is typed in. */
  quantity: number | null;
  quantityUnit: "g" | "shares" | null;
  /** Gold only: 24K, 22K or 18K, which decides the price it is valued at. */
  purity: GoldPurity | null;
  /** The price of one unit it is valued at, and the day that price was set. */
  unitPricePaise: number | null;
  priceAsOf: string | null;
  /** True when the current value is units x price; false when it is a typed figure. */
  valuedAtPrice: boolean;
  purchaseDate: string | null;
  note: string | null;
  /** A holding that pays money back: how often, how much, on which day, and into which bank. */
  payoutFrequency: PayoutFrequency | null;
  payoutAmountPaise: number | null;
  payoutDay: number | null;
  payoutAccountId: string | null;
  payoutAccountName: string | null;
  /** The final day this pays interest. A credit falling on it is paid; none after it. */
  payoutEndDate: string | null;
  /** An income on a holding that is not a deposit: a day it pays, fixing the months it lands in. */
  payoutFrom: string | null;
  /** A fund bought by instalments: how much each month, on which day, and from which bank. */
  sipAmountPaise: number | null;
  sipDay: number | null;
  sipAccountId: string | null;
  sipAccountName: string | null;
  /** As AutopaySubscription's pause, for the SIP. */
  sipPausedFrom: string | null;
  sipPausedUntil: string | null;
  nextSipDate: string | null;
  payoutCreditedPaise: number;
  payoutCreditCount: number;
  nextPayoutDate: string | null;
  /** What it adds to net worth: its principal, for a holding whose credits are already banked. */
  netWorthValuePaise: number;
  createdAt: string;
  updatedAt: string;
  /** Fields the person added themselves, in the order they added them. */
  customFields: CustomField[];
};

export type PaymentHistory = { source: string; id: string; year: number; months: boolean[] };

/** One calendar month of what went onto a credit card. */
export type CardSpendMonth = { month: string; spentPaise: number };

/**
 * Six months of a card's spending, oldest first, with the average of the completed months it was
 * actually used in. `averagePaise` is null when there is no average worth drawing -- one month is
 * not an average of anything.
 */
export type CardSpendHistory = {
  accountId: string;
  months: CardSpendMonth[];
  averagePaise: number | null;
  averagedMonths: number;
};

export type BudgetStatus = "safe" | "watch" | "critical" | "over";

export type BudgetScope = {
  /** What this category actually cost in the month before the one being planned. */
  previousActualPaise: number;
  /** What it was budgeted in that month, or 0 if it had no budget line. */
  previousBudgetPaise: number;
  scopeType: BudgetScopeType;
  scopeId: string;
  typeId: string;
  subcategoryId: string | null;
  name: string;
  typeName: string;
  behavior: TaxonomyBehavior;
  icon: string;
  color: string;
};

export type BudgetLine = BudgetScope & {
  id: string;
  month: string;
  amountPaise: number;
  actualPaise: number;
  remainingPaise: number;
  usedPercent: number;
  expectedPercent: number;
  paceDeltaPercent: number;
  projectedPaise: number;
  status: BudgetStatus;
  statusLabel: string;
  createdAt: string;
  updatedAt: string;
};

export type BudgetPlan = {
  month: string;
  previousMonth: string;
  start: string;
  end: string;
  asOfDate: string;
  dayOfMonth: number;
  daysInMonth: number;
  elapsedPercent: number;
  totals: {
    amountPaise: number;
    actualPaise: number;
    remainingPaise: number;
    projectedPaise: number;
    safeCount: number;
    watchCount: number;
    criticalCount: number;
    overCount: number;
    unplannedActualPaise: number;
  };
  lines: BudgetLine[];
  availableScopes: BudgetScope[];
  /** Last month's plan, offered for this one. `missingCount` is what copying would add. */
  previousPlan: {
    month: string;
    lineCount: number;
    amountPaise: number;
    missingCount: number;
    missingAmountPaise: number;
  };
};

export type CreateTransactionPayload = {
  batchId?: string;
  date: string;
  accountId: string;
  method: PaymentMethod;
  merchant?: string;
  note?: string;
  typeId?: string;
  subcategoryId?: string;
  amountPaise: number;
  direction: Direction;
  kind: TransactionKind;
  transferAccountId?: string;
  linkedTransactionId?: string;
  loanId?: string;
  loanPaymentType?: LoanPaymentType;
  subscriptionId?: string;
  investmentId?: string;
  /** A holding to create and link in the same save, of the kind the SubType stands for. */
  newInvestment?: { name: string; purity?: GoldPurity };
  /** The grams or shares this payment bought, for a gold or stock holding. */
  investmentQuantity?: number;
  vacationId?: string;
  lentLoanId?: string;
  /** What other people owe of this bill. */
  sharedWith?: BillShare[];
  /** For a card payment: the EMIs on that card this payment settled, and for how much each. */
  cardEmiPayments?: Array<{
    loanId: string;
    amountPaise: number;
  }>;
  splits?: Array<{
    amountPaise: number;
  }>;
};

/** An EMI or AutoPay debit that was recorded, and the loan or subscription it paid. */
export type ScheduledPayment = {
  date: string;
  loanId: string | null;
  subscriptionId: string | null;
  amountPaise: number;
};
