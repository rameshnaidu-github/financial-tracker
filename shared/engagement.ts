/*
 * What the server tells the shell about the things that bring a person back: what the bell should
 * ring for beyond bills, the good news worth marking once, savings goals, and the year in review.
 *
 * Shared by the server, which builds these, and the client, which draws them, so the two cannot
 * disagree about a field.
 */
import { z } from "zod";

/** A budget line the bell rings for: over its limit, or on course to be by the month's end. */
export type NudgeBudget = {
  id: string;
  name: string;
  status: "over" | "critical";
  actualPaise: number;
  amountPaise: number;
  projectedPaise: number;
};

/**
 * A payment that has gone out every month for a while, to the same merchant, for about the same
 * amount on about the same day -- which is what an AutoPay is, written down by hand each time.
 */
export type RepeatingPayment = {
  /** Stable for one merchant, so a dismissal sticks: "m:" and the merchant, lower case. */
  key: string;
  merchant: string;
  amountPaise: number;
  dayOfMonth: number;
  /** How many months running it has gone out. Three at the least. */
  months: number;
  lastDate: string;
  /** When it would next go out if it keeps to the pattern: the AutoPay's first debit. */
  nextDate: string;
  accountId: string | null;
  accountName: string | null;
};

export type MilestoneKind = "goal" | "loan-paid" | "net-worth" | "loan-three-quarters" | "loan-half" | "budget-held";

/** Good news, offered once. Seeing it puts away it and every smaller one it outranks. */
export type Milestone = {
  key: string;
  kind: MilestoneKind;
  title: string;
  detail: string;
  /** Where the thing it is about lives. */
  page: "goals" | "loans" | "overview" | "budgets";
  /** The keys put away with it: a loan past three quarters is also past half. */
  covers: string[];
};

export type Nudges = {
  /** The local date the person last recorded something themselves. Null with nothing recorded. */
  lastRecordedOn: string | null;
  budget: NudgeBudget[];
  repeating: RepeatingPayment[];
  milestones: Milestone[];
};

export type YearInReview = {
  year: number;
  /** False while the year is still running: its figures stop at today. */
  complete: boolean;
  inflowPaise: number;
  outflowPaise: number;
  netPaise: number;
  savingsRatePercent: number | null;
  months: Array<{ month: string; inflowPaise: number; outflowPaise: number; netPaise: number }>;
  bestMonth: { month: string; netPaise: number } | null;
  toughestMonth: { month: string; netPaise: number } | null;
  topSubTypes: Array<{ name: string; color: string; amountPaise: number; share: number }>;
  spendingPaise: number;
  investedPaise: number;
  loanPrincipalRepaidPaise: number;
  loanInterestPaidPaise: number;
  netWorth: { startPaise: number | null; startMonth: string | null; endPaise: number | null; endMonth: string | null };
  transactionCount: number;
  daysRecorded: number;
  biggest: { label: string; amountPaise: number; date: string } | null;
};

export type GoalSource = "account" | "investment" | "manual";

export type SavingsGoal = {
  id: string;
  name: string;
  /** 1 for the goal that matters most, then 2, 3 and so on. Null once it is reached: nothing is left to rank. */
  priority: number | null;
  targetPaise: number;
  targetDate: string | null;
  accountId: string | null;
  accountName: string | null;
  investmentId: string | null;
  investmentName: string | null;
  /** The amount typed in, for a goal with nothing linked. */
  savedPaise: number;
  source: GoalSource;
  /** What counts towards it now: the account's balance, the holding's value, or what was typed. */
  progressPaise: number;
  percent: number;
  reached: boolean;
  /** To land on the date: what is left, spread over the months to go. Null without a date. */
  monthlyNeededPaise: number | null;
  /** True when the date has gone by and the goal was not reached. */
  overdue: boolean;
  createdAt: string;
};

const goalId = z.string().trim().min(1).max(80);
const goalDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date like 2027-06-30.");
const goalPriority = z.number().int().min(1, "A priority starts at 1.").max(1000);
const goalPaise = z.number().int().positive().max(1_000_000_000_000);

export const createGoalSchema = z
  .object({
    name: z.string().trim().min(2, "Give the goal a name.").max(60),
    targetPaise: goalPaise,
    targetDate: goalDate.nullable().optional(),
    accountId: goalId.nullable().optional(),
    investmentId: goalId.nullable().optional(),
    savedPaise: z.number().int().min(0).max(1_000_000_000_000).optional(),
    priority: goalPriority.optional()
  })
  .refine((value) => !(value.accountId && value.investmentId), {
    message: "Link a goal to an account or an investment, not both.",
    path: ["investmentId"]
  });

export const updateGoalSchema = z
  .object({
    name: z.string().trim().min(2, "Give the goal a name.").max(60).optional(),
    targetPaise: goalPaise.optional(),
    targetDate: goalDate.nullable().optional(),
    accountId: goalId.nullable().optional(),
    investmentId: goalId.nullable().optional(),
    savedPaise: z.number().int().min(0).max(1_000_000_000_000).optional(),
    priority: goalPriority.optional()
  })
  .refine((value) => Object.keys(value).length > 0, "No goal changes provided.")
  .refine((value) => !(value.accountId && value.investmentId), {
    message: "Link a goal to an account or an investment, not both.",
    path: ["investmentId"]
  });

export type CreateGoalInput = z.infer<typeof createGoalSchema>;
export type UpdateGoalInput = z.infer<typeof updateGoalSchema>;

/** Round figures a net worth can cross, in rupees: ₹1 lakh up to ₹10 crore. */
export const NET_WORTH_MARKS_RUPEES = [
  1_00_000, 5_00_000, 10_00_000, 25_00_000, 50_00_000, 1_00_00_000, 2_00_00_000, 5_00_00_000, 10_00_00_000
];

/** ₹10 lakh, ₹1 crore: how a round figure is said in India. */
export function sayRupees(rupees: number): string {
  if (rupees >= 1_00_00_000) return `₹${rupees / 1_00_00_000} crore`;
  if (rupees >= 1_00_000) return `₹${rupees / 1_00_000} lakh`;
  return `₹${rupees.toLocaleString("en-IN")}`;
}
