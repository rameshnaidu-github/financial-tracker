/**
 * The words around the month plan's figures. Kept apart from the component so the QA suite can
 * read them without a browser: each says where a figure came from, which is the whole reason a
 * reader can trust a number they did not type.
 */
import { formatINRWhole, formatMonth } from "./format.ts";
import type { MonthPlan, MonthPlanCommitment } from "./types.ts";

const COMMITMENT_WORDS: Record<MonthPlanCommitment["kind"], [string, string]> = {
  emi: ["EMI", "EMIs"],
  autopay: ["AutoPay", "AutoPays"],
  premium: ["premium", "premiums"]
};

/** "2 EMIs, 1 AutoPay, 1 premium", in that order, naming only what is there. */
export function committedSummary(items: MonthPlanCommitment[]) {
  if (!items.length) return "Nothing falls due";
  return (["emi", "autopay", "premium"] as const)
    .map((kind) => {
      const count = items.filter((item) => item.kind === kind).length;
      return count ? `${count} ${COMMITMENT_WORDS[kind][count === 1 ? 0 : 1]}` : "";
    })
    .filter(Boolean)
    .join(", ");
}

/** Where the salary figure came from. */
export function incomeNote(plan: MonthPlan) {
  if (plan.saved.expectedIncomePaise !== null) return `Set for ${formatMonth(plan.month)}`;
  const from = plan.suggestion.incomeFrom;
  if (from.kind === "plan") return `Carried from ${formatMonth(from.month)}`;
  return plan.suggestion.incomePaise > 0
    ? `What came in during ${formatMonth(from.month)}`
    : `Nothing came in during ${formatMonth(from.month)}. Set it with Edit plan`;
}

/** What the savings step is made of: the target as a share of the salary, and the SIPs inside it. */
export function savingsNote(plan: MonthPlan) {
  const target = plan.saved.savingsTargetPaise ?? plan.suggestion.savingsTargetPaise;
  const parts: string[] = [];
  if (target !== null && plan.income.plannedPaise > 0) {
    parts.push(`${Math.round((plan.savings.plannedPaise / plan.income.plannedPaise) * 100)}% of salary`);
  }
  if (plan.savings.sipPlannedPaise > 0) parts.push(`SIPs ${formatINRWhole(plan.savings.sipPlannedPaise)}`);
  if (target === null) parts.unshift(plan.savings.sipPlannedPaise > 0 ? "SIPs only, no target" : "No target set");
  else if (plan.saved.savingsTargetPaise === null && plan.suggestion.savingsTargetFrom) {
    parts.push(`carried from ${formatMonth(plan.suggestion.savingsTargetFrom)}`);
  }
  return parts.join(" · ");
}

/** The budgeted step's note: how many lines, or where to add the first one. */
export function budgetedNote(plan: MonthPlan) {
  const count = plan.budgeted.lineCount;
  return count ? `${count} budget line${count === 1 ? "" : "s"} below` : "No budgets yet. Add them below";
}

/** The last line's note: whether the plan fits the salary, and once the month is moving, what is still free. */
export function freeNote(plan: MonthPlan) {
  if (plan.free.plannedPaise < 0) return `The plan is over the salary by ${formatINRWhole(-plan.free.plannedPaise)}`;
  if (plan.timing !== "current") return "Not budgeted, not saved";
  const left = plan.free.plannedPaise - plan.free.actualPaise;
  return left >= 0
    ? `${formatINRWhole(left)} of it still free`
    : `Spent ${formatINRWhole(-left)} more than planned`;
}

/** The heading of the second column, which is a different question in each kind of month. */
export function actualHeading(timing: MonthPlan["timing"]) {
  return timing === "past" ? "Actual" : "So far";
}
