/**
 * The monthly report: one month, told in three pages.
 *
 * Built on the server from the same functions the pages use (the monthly report, the budget plan,
 * Wealth, Loans, Accounts, Investments, Insurance), so a figure here can never disagree with the
 * page it came from. Every amount is paise; every date is YYYY-MM-DD; every month is YYYY-MM.
 */

/** What a figure is set against, in words: three months' average, or fewer for someone who began since. */
export function averageName(months: number) {
  return months === 1 ? "the month before" : `your ${months}-month average`;
}

export type StatementStandout = {
  /** The sentence's opening, set in bold: what happened. */
  lead: string;
  /** The rest of it: the figures that say so. */
  detail: string;
};

export type StatementTypeRow = {
  typeId: string;
  name: string;
  color: string;
  amountPaise: number;
  /** Share of the month's money out, 0-100. */
  share: number;
  /** Averaged over the same months as `glance.averageMonths`, zeros included. Null without any. */
  averagePaise: number | null;
  /** Its biggest SubTypes, at most three. */
  subcategories: Array<{ name: string; amountPaise: number }>;
};

/** One SubType: where the detail of a month lives, since a Type is as broad as "Expense". */
export type StatementCategoryRow = {
  subcategoryId: string;
  name: string;
  typeName: string;
  color: string;
  amountPaise: number;
  /** Share of the month's money out, 0-100. */
  share: number;
  averagePaise: number | null;
};

export type StatementBudgetRow = {
  name: string;
  typeName: string;
  plannedPaise: number;
  spentPaise: number;
  /** over: spent more than planned; near: 90% or more of it; under: the rest. */
  status: "over" | "near" | "under";
};

export type StatementPayment = {
  date: string;
  label: string;
  typeName: string;
  subcategoryId: string | null;
  accountName: string;
  amountPaise: number;
};

export type StatementLoan = {
  name: string;
  kind: "loan" | "card-emi";
  outstandingPaise: number;
  principalPaise: number;
  /** Principal repaid so far, as a share of the principal, 0-100. */
  progressPercent: number;
  paidThisMonthPaise: number;
  monthlyEmiPaise: number;
  monthsLeft: number | null;
  closureMonth: string | null;
};

export type StatementCard = {
  name: string;
  outstandingPaise: number;
  limitPaise: number | null;
  utilisationPercent: number | null;
};

export type StatementDue = {
  /** The day it falls due, or null when only the month is known. */
  date: string | null;
  name: string;
  kind: "autopay" | "emi" | "card-emi" | "insurance" | "sip" | "card-bill";
  amountPaise: number;
};

export type StatementTransaction = {
  date: string;
  label: string;
  typeName: string;
  accountName: string;
  direction: "inflow" | "outflow";
  amountPaise: number;
  /** What of it was the reader's own, when the bill was split with people. */
  ownSharePaise: number | null;
};

export type MonthlyStatement = {
  month: string;
  start: string;
  /** The last day counted: the month's end, or today for the month still running. */
  end: string;
  /** True for the month still running: its figures are "so far". */
  partial: boolean;
  preparedOn: string;
  name: string;

  glance: {
    inflowPaise: number;
    outflowPaise: number;
    savedPaise: number;
    savingsRatePercent: number | null;
    /** The month before, cut to the same number of days when this month is still running. */
    previous: { month: string; inflowPaise: number; outflowPaise: number; throughDay: number | null };
    /** Money out averaged over `averageMonths`. Null without an earlier month. */
    averageOutflowPaise: number | null;
    /** How many months before this one the averages cover: three, or fewer for someone who began since. */
    averageMonths: number;
    netWorth: {
      paise: number;
      /** Against the month before's recorded figure. Null when there is none to compare with. */
      changePaise: number | null;
      /** "today" for the running month or when no figure was recorded for the month itself. */
      asOf: "month-end" | "today";
    };
  };

  standouts: StatementStandout[];

  /** Six months ending with this one, oldest first. */
  trend: Array<{ month: string; inflowPaise: number; outflowPaise: number }>;

  health: {
    savingsRatePercent: number | null;
    /** EMIs paid this month against income received this month. Null without income. */
    emiPercent: number | null;
    /** Bank balances today, in months of average money out. Null without spending to divide by. */
    cushionMonths: number | null;
    /** What would bring the cushion to three months. Zero when it is there already. */
    cushionShortfallPaise: number | null;
  };

  spending: {
    totalPaise: number;
    /** Money out by Type: the broad split (spending, EMIs, investing, transfers). */
    types: StatementTypeRow[];
    /** Money out by SubType, largest first. */
    categories: StatementCategoryRow[];
    budgets: StatementBudgetRow[];
    budgetPlannedPaise: number;
    budgetSpentPaise: number;
    biggest: StatementPayment[];
  };

  owe: {
    totalPaise: number;
    loans: StatementLoan[];
    cards: StatementCard[];
  };

  own: {
    cashPaise: number;
    foodCardPaise: number;
    investedPaise: number;
    investmentsPaise: number;
    /** The six worth most; `holdingCount` says how many there are in all. */
    holdings: Array<{ name: string; typeLabel: string; valuePaise: number; gainPercent: number }>;
    holdingCount: number;
    insurance: Array<{ name: string; kind: string; premiumPaise: number; cadence: string; endDate: string }>;
  };

  /** What falls due in the month after, when that month has not already gone by. */
  upcoming: { month: string; totalPaise: number; items: StatementDue[] } | null;

  /** Every transaction in the month, only when the appendix was asked for. */
  transactions: StatementTransaction[] | null;
};
