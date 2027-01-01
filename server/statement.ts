/**
 * The monthly report, assembled.
 *
 * Every figure is read through a function a page already uses -- the monthly report, the budget
 * plan, Wealth, Loans, Accounts, Investments, Insurance, AutoPay -- so the report and the page it
 * summarises cannot disagree. What is new here is only the arithmetic between them (averages,
 * ratios, what changed) and the sentences under "What stood out", which are written by rules from
 * those same figures rather than by anything that could get a number wrong.
 */
import {
  INFLOW_BEHAVIORS,
  LENDING_SUBCATEGORY_IDS,
  NEUTRAL_BEHAVIORS,
  SELF_TRANSFER_SUBCATEGORY_ID,
  cadenceLabel,
  debitsInMonth,
  pausedOn,
  insuranceKindLabel
} from "../shared/finance.ts";
import { averageName } from "../shared/statement.ts";
import type {
  MonthlyStatement,
  StatementBudgetRow,
  StatementCategoryRow,
  StatementDue,
  StatementLoan,
  StatementPayment,
  StatementStandout,
  StatementTransaction,
  StatementTypeRow
} from "../shared/statement.ts";
import { ownSharePaise } from "../shared/split-bill.ts";
import { asRecords, currentUserId, db } from "./db.ts";
import {
  getBudgetPlan,
  getMonthlyReport,
  getProfile,
  getWealthSummary,
  listAccounts,
  listAutopaySubscriptions,
  listInsurancePolicies,
  listInvestments,
  listLoans,
  listTransactions,
  type TransactionSummary
} from "./services.ts";

type MonthReport = Awaited<ReturnType<typeof getMonthlyReport>>;

const pad = (value: number) => String(value).padStart(2, "0");

function localIsoDate(date: Date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** A SubType's budget line is named "Expense / Groceries"; the report already says which Type. */
export function budgetName(line: { name: string; typeName: string }) {
  return line.name.startsWith(`${line.typeName} / `) ? line.name.slice(line.typeName.length + 3) : line.name;
}

export function addMonths(month: string, count: number) {
  const [year, index] = month.split("-").map(Number);
  const date = new Date(year, index - 1 + count, 1);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}`;
}

function daysIn(month: string) {
  const [year, index] = month.split("-").map(Number);
  return new Date(year, index, 0).getDate();
}

function monthName(month: string) {
  const [year, index] = month.split("-").map(Number);
  return new Date(year, index - 1, 1).toLocaleDateString("en-IN", { month: "long" });
}

/** ₹8,400 -- whole rupees, Indian grouping. The report's sentences never show paise. */
function rupees(paise: number) {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(
    Math.round(paise / 100)
  );
}

const ORDINAL = ["", "", "second", "third", "fourth", "fifth", "sixth"];

/** The month a report opens on when none is asked for: last month in its first week, else this one. */
export function defaultStatementMonth(today = localIsoDate(new Date())) {
  const month = today.slice(0, 7);
  return Number(today.slice(8, 10)) <= 7 ? addMonths(month, -1) : month;
}

/** Money that left, by Type, on the same rule as the month's money-out total. */
function outflowTypes(report: MonthReport) {
  return report.types.filter((type) => !INFLOW_BEHAVIORS.has(type.behavior) && !NEUTRAL_BEHAVIORS.has(type.behavior));
}

/** Transactions that are spending somebody would recognise as a payment: not moving their own money about. */
function isRealPayment(transaction: TransactionSummary) {
  if (transaction.direction !== "outflow") return false;
  if (transaction.subcategoryId === SELF_TRANSFER_SUBCATEGORY_ID) return false;
  if (transaction.subcategoryId && LENDING_SUBCATEGORY_IDS.has(transaction.subcategoryId)) return false;
  if (transaction.typeBehavior === "card_payment" || transaction.typeBehavior === "adjustment") return false;
  return true;
}

function paymentLabel(transaction: TransactionSummary) {
  return (
    transaction.merchant?.trim() ||
    transaction.loanName ||
    transaction.subscriptionName ||
    transaction.investmentName ||
    transaction.note?.trim() ||
    transaction.subcategoryName ||
    transaction.typeName ||
    "Payment"
  );
}

async function allTransactions(from: string, to: string) {
  const rows: TransactionSummary[] = [];
  for (let offset = 0; ; offset += 500) {
    const page = await listTransactions({ from, to, limit: 500, offset });
    rows.push(...page);
    if (page.length < 500) return rows;
  }
}

function dueDay(month: string, day: number) {
  return `${month}-${pad(Math.min(Math.max(day, 1), daysIn(month)))}`;
}

export async function getMonthlyStatement(
  requestedMonth: string | undefined,
  options: { appendix?: boolean; today?: string } = {}
): Promise<MonthlyStatement> {
  const today = options.today ?? localIsoDate(new Date());
  const thisMonth = today.slice(0, 7);
  const month =
    requestedMonth && /^\d{4}-(0[1-9]|1[0-2])$/.test(requestedMonth) && requestedMonth <= thisMonth
      ? requestedMonth
      : defaultStatementMonth(today);
  const partial = month === thisMonth;
  const start = `${month}-01`;
  const end = partial ? today : `${month}-${pad(daysIn(month))}`;
  const previousMonth = addMonths(month, -1);

  /* Each month read once, however many sections want it. */
  const reports = new Map<string, Promise<MonthReport>>();
  const reportFor = (m: string) => {
    /* The month still running stops at today: a payment already entered for next week has not
       happened yet. */
    if (!reports.has(m)) reports.set(m, m === month && partial ? getMonthlyReport(undefined, m, start, end) : getMonthlyReport(undefined, m));
    return reports.get(m)!;
  };
  const trendMonths = [-5, -4, -3, -2, -1, 0].map((offset) => addMonths(month, offset));
  const throughDay = partial ? Math.min(Number(today.slice(8, 10)), daysIn(previousMonth)) : null;

  const [
    trendReports,
    comparable,
    plan,
    wealth,
    profile,
    accounts,
    loans,
    cardEmis,
    investments,
    policies,
    subscriptions,
    monthTransactions
  ] = await Promise.all([
    Promise.all(trendMonths.map(reportFor)),
    throughDay === null
      ? reportFor(previousMonth)
      : getMonthlyReport(undefined, previousMonth, `${previousMonth}-01`, `${previousMonth}-${pad(throughDay)}`),
    getBudgetPlan(month, end),
    getWealthSummary(),
    getProfile(),
    listAccounts(false),
    listLoans(true, "loan"),
    listLoans(true, "card-emi"),
    listInvestments(),
    listInsurancePolicies(),
    listAutopaySubscriptions(false),
    allTransactions(start, end)
  ]);
  const current = trendReports[5];
  const hasRecords = (report: (typeof trendReports)[number]) => report.totalOutflowPaise > 0 || report.totalInflowPaise > 0;
  /* Up to three months before this one, zeros included, but none from before recording began:
     someone in their third month has two to average, and dividing those by three would call the
     same rent every month a rise. */
  const began = trendReports.findIndex(hasRecords);
  const before = trendReports.slice(Math.max(2, began), 5);
  const prior = before.some(hasRecords) ? before : [];
  const averageOver = (amount: (report: (typeof trendReports)[number]) => number) =>
    prior.length > 0 ? Math.round(prior.reduce((sum, report) => sum + amount(report), 0) / prior.length) : null;

  /* ---- At a glance ---- */
  const inflowPaise = current.totalInflowPaise;
  const outflowPaise = current.totalOutflowPaise;
  const savedPaise = inflowPaise - outflowPaise;
  const savingsRate = (saved: number, inflow: number) => (inflow > 0 ? Math.round((saved / inflow) * 1000) / 10 : null);
  const savingsRatePercent = savingsRate(savedPaise, inflowPaise);
  const averageOutflowPaise = averageOver((report) => report.totalOutflowPaise);

  const recorded = new Map(wealth.history.map((row) => [row.month, row.netWorthPaise]));
  const monthFigure = partial ? wealth.netWorth.netWorthPaise : recorded.get(month);
  const netWorth = {
    paise: monthFigure ?? wealth.netWorth.netWorthPaise,
    changePaise:
      monthFigure !== undefined && recorded.has(previousMonth) ? monthFigure - recorded.get(previousMonth)! : null,
    asOf: (partial || monthFigure === undefined ? "today" : "month-end") as "today" | "month-end"
  };

  /* ---- Where it went ---- */
  const averageOf = (typeId: string) =>
    averageOver((report) => outflowTypes(report).find((type) => type.typeId === typeId)?.amountPaise ?? 0);
  const types: StatementTypeRow[] = outflowTypes(current).map((type) => ({
    typeId: type.typeId,
    name: type.name,
    color: type.color,
    amountPaise: type.amountPaise,
    share: outflowPaise > 0 ? Math.round((type.amountPaise / outflowPaise) * 1000) / 10 : 0,
    averagePaise: averageOf(type.typeId),
    subcategories: type.subcategories.slice(0, 3).map((item) => ({ name: item.name, amountPaise: item.amountPaise }))
  }));

  const typeNames = new Map(current.types.map((type) => [type.typeId, type.name]));
  const categoryAverage = (subcategoryId: string) =>
    averageOver((report) => report.categories.find((item) => item.subcategoryId === subcategoryId)?.amountPaise ?? 0);
  const categories: StatementCategoryRow[] = current.categories.map((item) => ({
    subcategoryId: item.subcategoryId,
    name: item.name,
    typeName: (item.typeId && typeNames.get(item.typeId)) || "",
    color: item.color,
    amountPaise: item.amountPaise,
    share: outflowPaise > 0 ? Math.round((item.amountPaise / outflowPaise) * 1000) / 10 : 0,
    averagePaise: categoryAverage(item.subcategoryId)
  }));

  const budgets: StatementBudgetRow[] = plan.lines
    .filter((line) => line.amountPaise > 0)
    .map((line) => ({
      name: budgetName(line),
      typeName: line.typeName,
      plannedPaise: line.amountPaise,
      spentPaise: line.actualPaise,
      status: (line.actualPaise > line.amountPaise
        ? "over"
        : line.actualPaise >= line.amountPaise * 0.9
          ? "near"
          : "under") as StatementBudgetRow["status"]
    }))
    .sort((a, b) => {
      const rank = { over: 0, near: 1, under: 2 };
      return rank[a.status] - rank[b.status] || b.spentPaise - b.plannedPaise - (a.spentPaise - a.plannedPaise);
    });

  /* One-off payments: EMIs, investing and AutoPay are commitments, listed on page 3 instead. */
  const payments = monthTransactions.filter(
    (transaction) =>
      isRealPayment(transaction) &&
      transaction.kind !== "emi" &&
      transaction.kind !== "investment" &&
      !transaction.subscriptionId &&
      !transaction.loanId
  );
  /* A bill split with people is as big as the part of it that was theirs to pay. */
  const biggest: StatementPayment[] = payments
    .filter((transaction) => ownSharePaise(transaction) > 0)
    .sort((a, b) => ownSharePaise(b) - ownSharePaise(a))
    .slice(0, 5)
    .map((transaction) => ({
      date: transaction.date,
      label: paymentLabel(transaction),
      typeName: transaction.subcategoryName ?? transaction.typeName ?? "Uncategorised",
      subcategoryId: transaction.subcategoryId,
      accountName: transaction.accountName,
      amountPaise: ownSharePaise(transaction)
    }));

  /* ---- Owe ---- */
  const principalRepaid = new Map(
    asRecords<{ loan_id: string; principal: number; amount: number }>(
      await db
        .prepare(
          `SELECT lp.loan_id, SUM(lp.principal_paise) AS principal, SUM(lp.amount_paise) AS amount
           FROM loan_payments lp JOIN transactions t ON t.id = lp.transaction_id AND t.user_id = lp.user_id
           WHERE lp.user_id = ? AND t.date >= ? AND t.date <= ?
           GROUP BY lp.loan_id`
        )
        .all(currentUserId(), start, end)
    ).map((row) => [row.loan_id, row])
  );
  const toLoan = (loan: (typeof loans)[number], kind: StatementLoan["kind"]): StatementLoan => {
    const principal = Math.max(loan.principalAmountPaise, loan.outstandingPaise, 1);
    return {
      name: loan.name,
      kind,
      outstandingPaise: loan.outstandingPaise,
      principalPaise: loan.principalAmountPaise,
      progressPercent: Math.min(100, Math.max(0, Math.round(((principal - loan.outstandingPaise) / principal) * 100))),
      paidThisMonthPaise: principalRepaid.get(loan.id)?.amount ?? 0,
      monthlyEmiPaise: loan.monthlyEmiPaise,
      monthsLeft: loan.monthsLeft,
      closureMonth: loan.closureMonth
    };
  };
  const loanRows = [
    ...loans.map((loan) => ({ loan, kind: "loan" as const })),
    ...cardEmis.map((loan) => ({ loan, kind: "card-emi" as const }))
  ].filter(({ loan }) => !loan.isArchived && (loan.outstandingPaise > 0 || principalRepaid.has(loan.id)));
  const ownedLoans = loanRows.map(({ loan, kind }) => toLoan(loan, kind)).sort((a, b) => b.outstandingPaise - a.outstandingPaise);
  const cards = accounts
    .filter((account) => account.type === "credit_card")
    .map((account) => ({
      name: account.name,
      outstandingPaise: account.outstandingPaise,
      limitPaise: account.creditLimitPaise,
      utilisationPercent:
        account.creditLimitPaise && account.creditLimitPaise > 0
          ? Math.round((account.outstandingPaise / account.creditLimitPaise) * 100)
          : null
    }))
    .sort((a, b) => b.outstandingPaise - a.outstandingPaise);
  /* A card's EMIs are inside its outstanding, so the total counts the cards and the loans only. */
  const oweTotal =
    ownedLoans.filter((loan) => loan.kind === "loan").reduce((sum, loan) => sum + loan.outstandingPaise, 0) +
    cards.reduce((sum, card) => sum + Math.max(card.outstandingPaise, 0), 0);

  /* ---- Own ---- */
  const banks = accounts.filter((account) => account.type === "bank");
  const holdings = investments
    .filter((item) => item.netWorthValuePaise > 0)
    .sort((a, b) => b.netWorthValuePaise - a.netWorthValuePaise);
  const activePolicies = policies.filter((policy) => policy.status === "active");

  /* ---- Health ---- */
  const emiPercent = current.incomePaise > 0 ? Math.round((current.emiPaise / current.incomePaise) * 1000) / 10 : null;
  const cushionMonths = wealth.runwayMonths;
  const liquidPaise = wealth.netWorth.liquidPaise;
  const cushionShortfallPaise =
    cushionMonths !== null && cushionMonths > 0 ? Math.max(0, Math.round(3 * (liquidPaise / cushionMonths) - liquidPaise)) : null;

  /* ---- Coming up ---- */
  const nextMonth = addMonths(month, 1);
  let upcoming: MonthlyStatement["upcoming"] = null;
  if (nextMonth >= thisMonth) {
    const items: StatementDue[] = [];
    for (const subscription of subscriptions) {
      const date = dueDay(nextMonth, Number(subscription.startDate.slice(8, 10)));
      if (
        subscription.status === "active" &&
        date >= subscription.startDate &&
        date < subscription.endDate &&
        !pausedOn(date, subscription) &&
        debitsInMonth(subscription.startDate, nextMonth, subscription.cadence)
      ) {
        items.push({ date, name: subscription.name, kind: "autopay", amountPaise: subscription.amountPaise });
      }
    }
    for (const { loan, kind } of loanRows) {
      if (loan.outstandingPaise <= 0 || loan.monthlyEmiPaise <= 0) continue;
      if (loan.closureMonth && loan.closureMonth < nextMonth) continue;
      items.push({
        date: loan.emiDueDay ? dueDay(nextMonth, loan.emiDueDay) : null,
        name: loan.name,
        kind: kind === "loan" ? "emi" : "card-emi",
        amountPaise: Math.min(loan.monthlyEmiPaise, loan.outstandingPaise)
      });
    }
    for (const policy of activePolicies) {
      const date = dueDay(nextMonth, Number(policy.startDate.slice(8, 10)));
      if (date < policy.endDate && debitsInMonth(policy.startDate, nextMonth, policy.cadence)) {
        items.push({ date, name: policy.name, kind: "insurance", amountPaise: policy.premiumPaise });
      }
    }
    for (const holding of investments) {
      if (holding.sipAmountPaise && holding.sipDay) {
        const date = dueDay(nextMonth, holding.sipDay);
        if (pausedOn(date, { pausedFrom: holding.sipPausedFrom, pausedUntil: holding.sipPausedUntil })) continue;
        items.push({ date, name: holding.name, kind: "sip", amountPaise: holding.sipAmountPaise });
      }
    }
    for (const account of accounts) {
      if (account.type === "credit_card" && account.spendOutstandingPaise > 0) {
        items.push({
          date: account.paymentDueDay ? dueDay(nextMonth, account.paymentDueDay) : null,
          name: account.name,
          kind: "card-bill",
          amountPaise: account.spendOutstandingPaise
        });
      }
    }
    items.sort((a, b) => (a.date ?? "9999").localeCompare(b.date ?? "9999") || b.amountPaise - a.amountPaise);
    upcoming = { month: nextMonth, totalPaise: items.reduce((sum, item) => sum + item.amountPaise, 0), items };
  }

  /* ---- What stood out ---- */
  const standouts = await writeStandouts({
    month,
    partial,
    categories,
    averageMonths: prior.length,
    budgets,
    plan,
    loans: loanRows.map(({ loan }) => ({ loan, repaid: principalRepaid.get(loan.id)?.principal ?? 0 })),
    cards,
    biggest,
    outflowPaise,
    savingsRatePercent,
    previousRate: savingsRate(comparable.totalInflowPaise - comparable.totalOutflowPaise, comparable.totalInflowPaise),
    uncategorisedCount: monthTransactions.filter((transaction) => transaction.status === "uncategorized").length
  });

  const transactions: StatementTransaction[] | null = options.appendix
    ? [...monthTransactions]
        .sort((a, b) => a.date.localeCompare(b.date))
        .map((transaction) => ({
          date: transaction.date,
          label: paymentLabel(transaction),
          typeName: transaction.subcategoryName ?? transaction.typeName ?? "Uncategorised",
          accountName: transaction.accountName,
          direction: transaction.direction,
          amountPaise: transaction.amountPaise,
          ownSharePaise: transaction.sharedWith.length ? ownSharePaise(transaction) : null
        }))
    : null;

  return {
    month,
    start,
    end,
    partial,
    preparedOn: today,
    name: profile.name,
    glance: {
      inflowPaise,
      outflowPaise,
      savedPaise,
      savingsRatePercent,
      previous: {
        month: previousMonth,
        inflowPaise: comparable.totalInflowPaise,
        outflowPaise: comparable.totalOutflowPaise,
        throughDay
      },
      averageOutflowPaise,
      averageMonths: prior.length,
      netWorth
    },
    standouts,
    trend: trendReports.map((report, index) => ({
      month: trendMonths[index],
      inflowPaise: report.totalInflowPaise,
      outflowPaise: report.totalOutflowPaise
    })),
    health: { savingsRatePercent, emiPercent, cushionMonths, cushionShortfallPaise },
    spending: {
      totalPaise: outflowPaise,
      types,
      categories,
      budgets,
      budgetPlannedPaise: budgets.reduce((sum, row) => sum + row.plannedPaise, 0),
      budgetSpentPaise: budgets.reduce((sum, row) => sum + row.spentPaise, 0),
      biggest
    },
    owe: { totalPaise: oweTotal, loans: ownedLoans, cards: cards.filter((card) => card.outstandingPaise > 0 || card.limitPaise) },
    own: {
      cashPaise: banks.reduce((sum, account) => sum + account.balancePaise, 0),
      foodCardPaise: accounts
        .filter((account) => account.type === "food_card")
        .reduce((sum, account) => sum + account.balancePaise, 0),
      investedPaise: holdings.reduce((sum, item) => sum + item.investedPaise, 0),
      investmentsPaise: holdings.reduce((sum, item) => sum + item.netWorthValuePaise, 0),
      holdingCount: holdings.length,
      holdings: holdings.slice(0, 6).map((item) => ({
        name: item.name,
        typeLabel: item.typeLabel,
        valuePaise: item.netWorthValuePaise,
        gainPercent: item.gainPercent
      })),
      insurance: activePolicies.map((policy) => ({
        name: policy.name,
        kind: insuranceKindLabel(policy.kind),
        premiumPaise: policy.premiumPaise,
        cadence: cadenceLabel(policy.cadence),
        endDate: policy.endDate
      }))
    },
    upcoming,
    transactions
  };
}

/**
 * Up to three sentences about the month, chosen by rule in order of how much each one matters.
 *
 * Each rule reads figures the report already shows, so a sentence can be checked against the
 * page it sits on. A rule that has nothing to say is skipped; a quiet month gets fewer lines.
 */
async function writeStandouts(input: {
  month: string;
  partial: boolean;
  categories: StatementCategoryRow[];
  averageMonths: number;
  budgets: StatementBudgetRow[];
  plan: Awaited<ReturnType<typeof getBudgetPlan>>;
  loans: Array<{ loan: Awaited<ReturnType<typeof listLoans>>[number]; repaid: number }>;
  cards: Array<{ name: string; utilisationPercent: number | null }>;
  biggest: StatementPayment[];
  outflowPaise: number;
  savingsRatePercent: number | null;
  previousRate: number | null;
  uncategorisedCount: number;
}): Promise<StatementStandout[]> {
  const lines: StatementStandout[] = [];
  const previousName = monthName(addMonths(input.month, -1));
  const sofar = input.partial ? " so far" : "";

  /* 1. The SubType that moved most against its own average. Not judged part-way through a month,
        where every Type is "below average" only because the month is not over. */
  if (!input.partial) {
    const swings = input.categories
      .filter((type) => type.averagePaise !== null)
      .map((type) => ({ type, change: type.amountPaise - (type.averagePaise ?? 0) }))
      .filter(({ type, change }) => Math.abs(change) >= Math.max(200_000, (type.averagePaise ?? 0) * 0.25))
      .sort((a, b) => Math.abs(b.change) - Math.abs(a.change));
    const top = swings[0];
    if (top) {
      const { type, change } = top;
      const lead = change > 0 ? `${type.name} was the biggest change.` : `${type.name} came down the most.`;
      lines.push({
        lead,
        detail:
          (type.averagePaise ?? 0) === 0
            ? `${rupees(type.amountPaise)} this month, against nothing in the ${input.averageMonths === 1 ? "month" : `${input.averageMonths} months`} before.`
            : `${rupees(type.amountPaise)} this month, ${rupees(Math.abs(change))} ${change > 0 ? "above" : "below"} ${averageName(input.averageMonths)} (${rupees(type.averagePaise ?? 0)}).`
      });
    }
  }

  /* 2. The budget that went furthest over, and whether it is a habit. */
  const over = input.budgets.filter((row) => row.status === "over");
  if (over.length > 0) {
    const worst = [...over].sort((a, b) => b.spentPaise - b.plannedPaise - (a.spentPaise - a.plannedPaise))[0];
    let running = 1;
    for (const back of [1, 2]) {
      const earlier = await getBudgetPlan(addMonths(input.month, -back));
      const line = earlier.lines.find((item) => budgetName(item) === worst.name && item.typeName === worst.typeName);
      if (!line || line.amountPaise <= 0 || line.actualPaise <= line.amountPaise) break;
      running += 1;
    }
    const others = over.length - 1;
    lines.push({
      lead: `${worst.name} went over budget${running > 1 ? ` for the ${ORDINAL[running]} month running` : ""}:`,
      detail:
        `${rupees(worst.spentPaise)} against ${rupees(worst.plannedPaise)} planned.` +
        (others > 0 ? ` ${others === 1 ? "One other budget" : `${others} other budgets`} also went over.` : "")
    });
  } else if (input.budgets.length > 0 && !input.partial) {
    const spent = input.budgets.reduce((sum, row) => sum + row.spentPaise, 0);
    const planned = input.budgets.reduce((sum, row) => sum + row.plannedPaise, 0);
    lines.push({
      lead: "Every budget held.",
      detail: `${rupees(spent)} spent of ${rupees(planned)} planned across ${input.budgets.length} ${input.budgets.length === 1 ? "budget" : "budgets"}.`
    });
  }

  /* 3. A loan milestone: paid off, past a half or three-quarters this month, or nearly done. */
  for (const { loan, repaid } of input.loans) {
    const principal = Math.max(loan.principalAmountPaise, 1);
    const after = (principal - loan.outstandingPaise) / principal;
    const before = (principal - loan.outstandingPaise - repaid) / principal;
    if (loan.outstandingPaise <= 0 && repaid > 0) {
      lines.push({ lead: `${loan.name} is paid off.`, detail: "That EMI is gone from next month." });
      break;
    }
    const crossed = [0.75, 0.5].find((mark) => before < mark && after >= mark);
    if (crossed) {
      lines.push({
        lead: `${loan.name} is past ${crossed === 0.5 ? "halfway" : "three-quarters"}.`,
        detail: `${rupees(loan.outstandingPaise)} is left${loan.monthsLeft ? `, with ${loan.monthsLeft} EMIs to go` : ""}.`
      });
      break;
    }
    if (loan.monthsLeft !== null && loan.monthsLeft > 0 && loan.monthsLeft <= 3 && loan.outstandingPaise > 0) {
      lines.push({
        lead: `${loan.name} is nearly done.`,
        detail: `${loan.monthsLeft === 1 ? "One EMI is" : `${loan.monthsLeft} EMIs are`} left, ${rupees(loan.outstandingPaise)} in all.`
      });
      break;
    }
  }

  /* 4. Saving, against the month before. */
  if (input.savingsRatePercent !== null && input.previousRate !== null) {
    const change = input.savingsRatePercent - input.previousRate;
    if (Math.abs(change) >= 5) {
      lines.push({
        lead: change > 0 ? "You kept more of what came in." : "You kept less of what came in.",
        detail: `${Math.round(input.savingsRatePercent)}% saved${sofar}, ${change > 0 ? "up" : "down"} from ${Math.round(input.previousRate)}% in ${previousName}${input.partial ? " by the same day" : ""}.`
      });
    }
  }

  /* 5. A card carrying a heavy balance against its limit. */
  const heavy = input.cards
    .filter((card) => card.utilisationPercent !== null && card.utilisationPercent > 30)
    .sort((a, b) => (b.utilisationPercent ?? 0) - (a.utilisationPercent ?? 0))[0];
  if (heavy) {
    lines.push({
      lead: `${heavy.name} is at ${heavy.utilisationPercent}% of its limit.`,
      detail: "Keeping it under 30% is easier on your credit score."
    });
  }

  /* 6. One payment that was a large part of the month. */
  /* Only when it is unusual for its SubType: rent is a large part of every month, and saying so
     every month is not news. */
  const largest = input.biggest[0];
  const usual = largest ? input.categories.find((item) => item.subcategoryId === largest.subcategoryId)?.averagePaise : null;
  if (
    largest &&
    input.outflowPaise > 0 &&
    largest.amountPaise >= input.outflowPaise * 0.15 &&
    (usual === null || usual === undefined || usual < largest.amountPaise * 0.5)
  ) {
    const share = Math.round((largest.amountPaise / input.outflowPaise) * 100);
    lines.push({
      lead: `One payment was ${share}% of the month.`,
      detail: `${rupees(largest.amountPaise)} to ${largest.label} on ${Number(largest.date.slice(8, 10))} ${monthName(input.month)}.`
    });
  }

  /* 7. Transactions with no Type, which every figure above leaves under Uncategorised. */
  if (input.uncategorisedCount > 0) {
    lines.push({
      lead: `${input.uncategorisedCount} ${input.uncategorisedCount === 1 ? "transaction has" : "transactions have"} no Type yet,`,
      detail: "so they sit under Uncategorised. Giving them one sharpens every figure here."
    });
  }

  return lines.slice(0, 3);
}
