/**
 * The reasons to come back, worked out from the data the person already has.
 *
 *   - what the bell rings for beyond bills: a budget going over, a week gone quiet, a payment
 *     that keeps repeating and could be an AutoPay
 *   - good news worth marking once: a loan past halfway, net worth past a round figure, every
 *     budget held, a goal reached
 *   - the year in review
 *
 * Every figure is read through the functions the pages already use, so a nudge can never say
 * something the page it points to does not.
 *
 * What has been seen or waved away is kept per person in user_settings, so a milestone put away
 * on the phone does not come back on the laptop.
 */
import {
  LENDING_SUBCATEGORY_IDS,
  SELF_TRANSFER_SUBCATEGORY_ID
} from "../shared/finance.ts";
import {
  NET_WORTH_MARKS_RUPEES,
  sayRupees,
  type Milestone,
  type NudgeBudget,
  type Nudges,
  type RepeatingPayment,
  type YearInReview
} from "../shared/engagement.ts";
import { asRecords, currentUserId, db } from "./db.ts";
import { listGoals } from "./goals.ts";
import {
  badRequest,
  computeNetWorthNow,
  getBudgetPlan,
  getMonthlyReport,
  listAccounts,
  listAutopaySubscriptions,
  listLoans,
  ownShareSql
} from "./services.ts";
import { budgetName } from "./statement.ts";

const pad = (value: number) => String(value).padStart(2, "0");

export function localIsoDate(date: Date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function addMonths(month: string, count: number) {
  const [year, index] = month.split("-").map(Number);
  const date = new Date(year, index - 1 + count, 1);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}`;
}

function daysIn(month: string) {
  const [year, index] = month.split("-").map(Number);
  return new Date(year, index, 0).getDate();
}

function addDays(isoDate: string, days: number) {
  const [year, month, day] = isoDate.split("-").map(Number);
  return localIsoDate(new Date(year, month - 1, day + days));
}

function monthName(month: string) {
  const [year, index] = month.split("-").map(Number);
  return new Date(year, index - 1, 1).toLocaleDateString("en-IN", { month: "long" });
}

function rupees(paise: number) {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(
    Math.round(paise / 100)
  );
}

/* ---- Per-person flags ------------------------------------------------------------------------ */

export async function readPersonSetting(key: string): Promise<string | undefined> {
  const row = (await db
    .prepare("SELECT value FROM user_settings WHERE user_id = ? AND key = ?")
    .get(currentUserId(), key)) as { value: string } | undefined;
  return row?.value;
}

export async function writePersonSetting(key: string, value: string) {
  await db
    .prepare(
      `INSERT INTO user_settings (user_id, key, value) VALUES (?, ?, ?)
       ON CONFLICT(user_id, key) DO UPDATE SET value = excluded.value`
    )
    .run(currentUserId(), key, value);
}

async function readKeySet(key: string) {
  return new Set(String((await readPersonSetting(key)) ?? "").split(",").filter(Boolean));
}

/** Kept to the newest few hundred, so a list that only ever grows cannot grow without end. */
async function addToKeySet(key: string, values: string[]) {
  const set = await readKeySet(key);
  for (const value of values) {
    set.delete(value);
    set.add(value);
  }
  await writePersonSetting(key, [...set].slice(-300).join(","));
}

/* ---- The bell -------------------------------------------------------------------------------- */

/**
 * The day the person last recorded something themselves, in India.
 *
 * Read from when a row was written, not the date it carries: a week of spends entered on Sunday
 * is a person who is keeping up. What the app writes on its own -- an AutoPay taken, a premium
 * paid, a SIP instalment or a payout credited, a balance correction -- is not the person, and a
 * month of those would otherwise keep the nudge quiet for someone who has stopped recording.
 */
export async function lastRecordedOn(): Promise<string | null> {
  const row = (await db
    .prepare(
      `SELECT MAX(t.created_at) AS at FROM transactions t
       WHERE t.user_id = ? AND t.kind <> 'adjustment'
         AND NOT EXISTS (SELECT 1 FROM autopay_payments a WHERE a.user_id = t.user_id AND a.transaction_id = t.id)
         AND NOT EXISTS (SELECT 1 FROM insurance_payments i WHERE i.user_id = t.user_id AND i.transaction_id = t.id)
         AND NOT EXISTS (SELECT 1 FROM investment_payments p WHERE p.user_id = t.user_id AND p.transaction_id = t.id)`
    )
    .get(currentUserId())) as { at: string | null } | undefined;
  if (!row?.at) return null;
  /* Stored in UTC; the person's day is India's. */
  return localIsoDate(new Date(`${String(row.at).replace(" ", "T")}Z`));
}

/** Budget lines over, or on course to be over by the end of the month. */
async function budgetNudges(today: string): Promise<NudgeBudget[]> {
  const plan = await getBudgetPlan(today.slice(0, 7), today);
  return plan.lines
    .filter((line) => line.status === "over" || line.status === "critical")
    .sort((a, b) => (a.status === b.status ? b.actualPaise / b.amountPaise - a.actualPaise / a.amountPaise : a.status === "over" ? -1 : 1))
    .map((line) => ({
      id: line.id,
      name: budgetName(line),
      status: line.status as "over" | "critical",
      actualPaise: line.actualPaise,
      amountPaise: line.amountPaise,
      projectedPaise: line.projectedPaise
    }));
}

const merchantKey = (merchant: string) =>
  merchant
    .toLocaleLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/**
 * Payments that look like an AutoPay written down by hand.
 *
 * The same merchant, once a month and no more, in three months running or longer, the latest
 * within the last forty days; each of the last three within a tenth of their middle amount (or
 * ₹50, for small ones) and within five days of the same day of the month. A merchant paid twice
 * in a month is shopping, not a subscription, and is never offered.
 *
 * Left out: anything the app already takes on its own, anything already covered by an AutoPay of
 * a similar name, and anything the person has said is not one.
 */
export async function repeatingPayments(today: string): Promise<RepeatingPayment[]> {
  const from = `${addMonths(today.slice(0, 7), -6)}-01`;
  const rows = asRecords<{
    date: string;
    merchant: string;
    amount_paise: number | string;
    account_id: string;
    subcategory_id: string | null;
  }>(
    await db
      .prepare(
        `SELECT t.date, TRIM(t.merchant) AS merchant, t.amount_paise, t.account_id, t.subcategory_id
         FROM transactions t
         WHERE t.user_id = ? AND t.direction = 'outflow' AND t.kind = 'expense'
           AND t.date >= ? AND t.date <= ?
           AND t.merchant IS NOT NULL AND TRIM(t.merchant) <> ''
           AND NOT EXISTS (SELECT 1 FROM autopay_payments a WHERE a.user_id = t.user_id AND a.transaction_id = t.id)
           AND NOT EXISTS (SELECT 1 FROM insurance_payments i WHERE i.user_id = t.user_id AND i.transaction_id = t.id)
         ORDER BY t.date`
      )
      .all(currentUserId(), from, today)
  ).filter(
    (row) =>
      row.subcategory_id !== SELF_TRANSFER_SUBCATEGORY_ID && !(row.subcategory_id && LENDING_SUBCATEGORY_IDS.has(row.subcategory_id))
  );

  const groups = new Map<string, typeof rows>();
  for (const row of rows) {
    const key = merchantKey(row.merchant);
    if (!key) continue;
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }

  const [dismissed, subscriptions, accounts] = await Promise.all([
    readKeySet("repeating_dismissed"),
    listAutopaySubscriptions(true),
    listAccounts(true)
  ]);
  const covered = subscriptions.map((subscription) => merchantKey(subscription.name)).filter(Boolean);
  const recentEnough = addDays(today, -40);
  const found: RepeatingPayment[] = [];

  for (const [key, group] of groups) {
    if (dismissed.has(`m:${key}`)) continue;
    if (covered.some((name) => name.includes(key) || key.includes(name))) continue;
    const byMonth = new Map<string, typeof rows>();
    for (const row of group) byMonth.set(row.date.slice(0, 7), [...(byMonth.get(row.date.slice(0, 7)) ?? []), row]);
    const months = [...byMonth.keys()].sort();
    /* The run of consecutive months ending with the latest. */
    let run = 1;
    for (let at = months.length - 1; at > 0 && addMonths(months[at - 1], 1) === months[at]; at -= 1) run += 1;
    if (run < 3) continue;
    const runMonths = months.slice(-run);
    if (runMonths.some((month) => (byMonth.get(month) ?? []).length > 1)) continue;
    const last = runMonths.slice(-3).map((month) => (byMonth.get(month) as typeof rows)[0]);
    const latest = last[2];
    if (latest.date < recentEnough) continue;
    const amounts = last.map((row) => Number(row.amount_paise)).sort((a, b) => a - b);
    const middle = amounts[1];
    /* An AutoPay is one fixed amount, so only a payment whose amount barely moves is worth
       offering as one. A wider band let a monthly grocery run in at a few per cent up or down,
       and pushed a real ₹1,179 broadband bill out of the three that are shown. */
    if (amounts.some((amount) => Math.abs(amount - middle) > Math.max(middle * 0.03, 2_000))) continue;
    const days = last.map((row) => Number(row.date.slice(8, 10)));
    if (Math.max(...days) - Math.min(...days) > 5) continue;

    const day = Number(latest.date.slice(8, 10));
    const nextMonth = addMonths(latest.date.slice(0, 7), 1);
    let nextDate = `${nextMonth}-${pad(Math.min(day, daysIn(nextMonth)))}`;
    /* A month already late (the debit for this month has not been written yet): next is still
       one month on from the last, but never a date already gone by. */
    if (nextDate <= today) {
      const after = addMonths(today.slice(0, 7), Number(today.slice(8, 10)) >= day ? 1 : 0);
      nextDate = `${after}-${pad(Math.min(day, daysIn(after)))}`;
    }
    const account = accounts.find((item) => item.id === latest.account_id);
    found.push({
      key: `m:${key}`,
      merchant: latest.merchant,
      amountPaise: Number(latest.amount_paise),
      dayOfMonth: day,
      months: run,
      lastDate: latest.date,
      nextDate,
      /* An AutoPay is taken from a bank or charged to a card; a food card or wallet is not
         offered as its account, and the form asks instead. */
      accountId: account && (account.type === "bank" || account.type === "credit_card") && !account.isArchived ? account.id : null,
      accountName: account && (account.type === "bank" || account.type === "credit_card") && !account.isArchived ? account.name : null
    });
  }
  return found.sort((a, b) => b.amountPaise - a.amountPaise).slice(0, 3);
}

export async function dismissRepeating(key: unknown) {
  const value = String(key ?? "");
  if (!/^m:[a-z0-9 ]{1,90}$/.test(value)) throw badRequest("That is not a repeating payment.");
  await addToKeySet("repeating_dismissed", [value]);
  return { dismissed: value };
}

/* ---- Milestones ------------------------------------------------------------------------------ */

const KIND_ORDER: Milestone["kind"][] = ["goal", "loan-paid", "net-worth", "loan-three-quarters", "loan-half", "budget-held"];

async function allMilestones(today: string): Promise<Milestone[]> {
  const found: Milestone[] = [];

  const [goals, loans, netWorth] = await Promise.all([listGoals(today), listLoans(false, "loan"), computeNetWorthNow()]);

  for (const goal of goals) {
    if (!goal.reached) continue;
    found.push({
      key: `goal-${goal.id}`,
      kind: "goal",
      title: `You reached ${goal.name}`,
      detail: `${rupees(goal.progressPaise)} against a target of ${rupees(goal.targetPaise)}.`,
      page: "goals",
      covers: []
    });
  }

  for (const loan of loans) {
    if (loan.isArchived || loan.principalAmountPaise <= 0) continue;
    const repaid = (loan.principalAmountPaise - Math.max(loan.outstandingPaise, 0)) / loan.principalAmountPaise;
    const keys = { half: `loan-half-${loan.id}`, three: `loan-3q-${loan.id}`, paid: `loan-paid-${loan.id}` };
    const left =
      loan.monthsLeft && loan.monthsLeft > 0 ? ` ${loan.monthsLeft} EMI${loan.monthsLeft === 1 ? "" : "s"} to go.` : "";
    if (loan.outstandingPaise <= 0) {
      found.push({
        key: keys.paid,
        kind: "loan-paid",
        title: `${loan.name} is paid off`,
        detail: `All ${rupees(loan.principalAmountPaise)} of the principal is repaid. That EMI is yours to keep now.`,
        page: "loans",
        covers: [keys.half, keys.three]
      });
    } else if (repaid >= 0.75) {
      found.push({
        key: keys.three,
        kind: "loan-three-quarters",
        title: `${loan.name} is three quarters repaid`,
        detail: `${Math.floor(repaid * 100)}% of the principal is paid back.${left}`,
        page: "loans",
        covers: [keys.half]
      });
    } else if (repaid >= 0.5) {
      found.push({
        key: keys.half,
        kind: "loan-half",
        title: `${loan.name} is past halfway`,
        detail: `${Math.floor(repaid * 100)}% of the principal is paid back.${left}`,
        page: "loans",
        covers: []
      });
    }
  }

  const marks = NET_WORTH_MARKS_RUPEES.filter((mark) => netWorth.netWorthPaise >= mark * 100);
  if (marks.length) {
    const top = marks[marks.length - 1];
    found.push({
      key: `net-worth-${top}`,
      kind: "net-worth",
      title: `Your net worth crossed ${sayRupees(top)}`,
      detail: `Everything you own less everything you owe now comes to ${rupees(netWorth.netWorthPaise)}.`,
      page: "overview",
      covers: marks.slice(0, -1).map((mark) => `net-worth-${mark}`)
    });
  }

  /* In the first week of a month, last month's plan, if every line of it held. */
  if (Number(today.slice(8, 10)) <= 7) {
    const last = addMonths(today.slice(0, 7), -1);
    const plan = await getBudgetPlan(last, `${last}-${pad(daysIn(last))}`);
    if (plan.lines.length > 0 && plan.lines.every((line) => line.actualPaise <= line.amountPaise)) {
      const spare = plan.lines.reduce((sum, line) => sum + (line.amountPaise - line.actualPaise), 0);
      found.push({
        key: `budget-held-${last}`,
        kind: "budget-held",
        title: `Every budget held in ${monthName(last)}`,
        detail: `All ${plan.lines.length} line${plan.lines.length === 1 ? "" : "s"} stayed within plan, ${rupees(spare)} to spare.`,
        page: "budgets",
        covers: []
      });
    }
  }

  return found.sort((a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind));
}

export async function milestones(today: string): Promise<Milestone[]> {
  const [all, seen] = await Promise.all([allMilestones(today), readKeySet("milestones_seen")]);
  return all.filter((milestone) => !seen.has(milestone.key));
}

/** Puts a milestone away, with every smaller one it outranks. */
export async function markMilestoneSeen(key: unknown, today = localIsoDate(new Date())) {
  const value = String(key ?? "");
  if (!/^[a-z0-9-]{3,90}$/.test(value)) throw badRequest("That is not a milestone.");
  const milestone = (await allMilestones(today)).find((item) => item.key === value);
  await addToKeySet("milestones_seen", [...(milestone?.covers ?? []), value]);
  return { seen: value };
}

export async function getNudges(today = localIsoDate(new Date())): Promise<Nudges> {
  const [recorded, budget, repeating, good] = await Promise.all([
    lastRecordedOn(),
    budgetNudges(today),
    repeatingPayments(today),
    milestones(today)
  ]);
  return { lastRecordedOn: recorded, budget, repeating, milestones: good };
}

/* ---- The year in review ---------------------------------------------------------------------- */

export async function getYearInReview(requested: unknown, today = localIsoDate(new Date())): Promise<YearInReview> {
  const thisYear = Number(today.slice(0, 4));
  const year = requested === undefined || requested === "" ? thisYear - 1 : Number(requested);
  if (!Number.isInteger(year) || year < 2000 || year > thisYear) throw badRequest("Ask for a year that has started.");
  const complete = year < thisYear;
  const end = complete ? `${year}-12-31` : today;
  const lastMonth = Number(end.slice(5, 7));
  const person = currentUserId();

  const monthKeys = Array.from({ length: lastMonth }, (_, index) => `${year}-${pad(index + 1)}`);
  const [reports, whole, loanRow, countRow, biggestRow, snapshots] = await Promise.all([
    Promise.all(
      monthKeys.map((month) =>
        month === today.slice(0, 7) ? getMonthlyReport(undefined, month, `${month}-01`, today) : getMonthlyReport(undefined, month)
      )
    ),
    getMonthlyReport(undefined, `${year}-01`, `${year}-01-01`, end),
    db
      .prepare(
        `SELECT COALESCE(SUM(lp.principal_paise), 0) AS principal, COALESCE(SUM(lp.interest_paise), 0) AS interest
         FROM loan_payments lp
         JOIN transactions t ON t.id = lp.transaction_id AND t.user_id = lp.user_id
         WHERE lp.user_id = ? AND t.date >= ? AND t.date <= ?`
      )
      .get(person, `${year}-01-01`, end) as Promise<{ principal: number | string; interest: number | string } | undefined>,
    db
      .prepare(
        `SELECT COUNT(*) AS n, COUNT(DISTINCT date) AS days FROM transactions
         WHERE user_id = ? AND date >= ? AND date <= ? AND kind <> 'adjustment'`
      )
      .get(person, `${year}-01-01`, end) as Promise<{ n: number | string; days: number | string } | undefined>,
    db
      .prepare(
        `SELECT t.merchant, t.note, ${ownShareSql} AS amount_paise, t.date FROM transactions t
         WHERE t.user_id = ? AND t.date >= ? AND t.date <= ? AND t.kind = 'expense' AND t.direction = 'outflow'
           AND (t.subcategory_id IS NULL OR t.subcategory_id <> ?)
         ORDER BY 3 DESC, t.date LIMIT 1`
      )
      .get(person, `${year}-01-01`, end, SELF_TRANSFER_SUBCATEGORY_ID) as Promise<
      { merchant: string | null; note: string | null; amount_paise: number | string; date: string } | undefined
    >,
    db
      .prepare("SELECT month, net_worth_paise FROM net_worth_snapshots WHERE user_id = ? AND month >= ? AND month <= ? ORDER BY month")
      .all(person, `${year - 1}-12`, `${year}-12`) as Promise<Array<{ month: string; net_worth_paise: number | string }>>
  ]);

  const months = reports.map((report, index) => ({
    month: monthKeys[index],
    inflowPaise: report.totalInflowPaise,
    outflowPaise: report.totalOutflowPaise,
    netPaise: report.totalInflowPaise - report.totalOutflowPaise
  }));
  const inflowPaise = months.reduce((sum, month) => sum + month.inflowPaise, 0);
  const outflowPaise = months.reduce((sum, month) => sum + month.outflowPaise, 0);
  const active = months.filter((month) => month.inflowPaise > 0 || month.outflowPaise > 0);
  const byNet = [...active].sort((a, b) => b.netPaise - a.netPaise);

  const expenseSubTypes = whole.types
    .filter((type) => type.behavior === "expense")
    .flatMap((type) => type.subcategories)
    .filter((item) => item.amountPaise > 0);
  const spendingPaise = expenseSubTypes.reduce((sum, item) => sum + item.amountPaise, 0);
  const topSubTypes = [...expenseSubTypes]
    .sort((a, b) => b.amountPaise - a.amountPaise)
    .slice(0, 5)
    .map((item) => ({
      name: item.name,
      color: item.color,
      amountPaise: item.amountPaise,
      share: spendingPaise > 0 ? Math.round((item.amountPaise / spendingPaise) * 100) : 0
    }));
  const investedPaise = whole.types
    .filter((type) => type.behavior === "investment")
    .reduce((sum, type) => sum + Math.max(type.amountPaise, 0), 0);

  const startSnap = snapshots[0] ?? null;
  const endSnap = snapshots.length > 1 ? snapshots[snapshots.length - 1] : null;

  return {
    year,
    complete,
    inflowPaise,
    outflowPaise,
    netPaise: inflowPaise - outflowPaise,
    savingsRatePercent: inflowPaise > 0 ? Math.round(((inflowPaise - outflowPaise) / inflowPaise) * 100) : null,
    months,
    bestMonth: byNet.length ? { month: byNet[0].month, netPaise: byNet[0].netPaise } : null,
    toughestMonth: byNet.length > 1 ? { month: byNet[byNet.length - 1].month, netPaise: byNet[byNet.length - 1].netPaise } : null,
    topSubTypes,
    spendingPaise,
    investedPaise,
    loanPrincipalRepaidPaise: Number(loanRow?.principal ?? 0),
    loanInterestPaidPaise: Number(loanRow?.interest ?? 0),
    netWorth: {
      startPaise: startSnap ? Number(startSnap.net_worth_paise) : null,
      startMonth: startSnap ? startSnap.month : null,
      endPaise: endSnap ? Number(endSnap.net_worth_paise) : null,
      endMonth: endSnap ? endSnap.month : null
    },
    transactionCount: Number(countRow?.n ?? 0),
    daysRecorded: Number(countRow?.days ?? 0),
    biggest: biggestRow
      ? {
          label: biggestRow.merchant?.trim() || biggestRow.note?.trim() || "A payment",
          amountPaise: Number(biggestRow.amount_paise),
          date: biggestRow.date
        }
      : null
  };
}
