/**
 * Savings goals: "Emergency fund ₹3,00,000 by June", and how far along it is.
 *
 * A goal fills itself where it can. Linked to a bank account, its progress is that account's
 * balance; linked to an investment, the holding's current value. Linked to nothing, it is the
 * amount the person types in and updates themselves. Nothing is stored that the app could read
 * instead, so a goal can never disagree with the account or holding it follows.
 */
import { randomUUID } from "node:crypto";
import {
  createGoalSchema,
  updateGoalSchema,
  type CreateGoalInput,
  type GoalSource,
  type SavingsGoal,
  type UpdateGoalInput
} from "../shared/engagement.ts";
import { asRecords, currentUserId, db, transaction } from "./db.ts";
import { badRequest, listAccounts, listInvestments, notFound } from "./services.ts";

type GoalRow = {
  id: string;
  name: string;
  target_paise: number | string;
  target_date: string | null;
  account_id: string | null;
  investment_id: string | null;
  saved_paise: number | string;
  created_at: string;
};

const pad = (value: number) => String(value).padStart(2, "0");

function localIsoDate(date: Date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Whole months from today to the date, counting the month the date falls in. At least one. */
function monthsUntil(today: string, date: string) {
  const months = (Number(date.slice(0, 4)) - Number(today.slice(0, 4))) * 12 + (Number(date.slice(5, 7)) - Number(today.slice(5, 7)));
  return Math.max(1, months + (Number(date.slice(8, 10)) >= Number(today.slice(8, 10)) ? 1 : 0));
}

export async function listGoals(today = localIsoDate(new Date())): Promise<SavingsGoal[]> {
  const rows = asRecords<GoalRow>(
    await db
      .prepare(
        `SELECT id, name, target_paise, target_date, account_id, investment_id, saved_paise, created_at
         FROM savings_goals WHERE user_id = ? ORDER BY priority NULLS LAST, created_at, id`
      )
      .all(currentUserId())
  );
  if (!rows.length) return [];
  const [accounts, investments] = await Promise.all([
    rows.some((row) => row.account_id) ? listAccounts(true) : Promise.resolve([]),
    rows.some((row) => row.investment_id) ? listInvestments() : Promise.resolve([])
  ]);
  const goals = rows.map((row) => {
    const account = row.account_id ? accounts.find((item) => item.id === row.account_id) : undefined;
    const investment = row.investment_id ? investments.find((item) => item.id === row.investment_id) : undefined;
    const targetPaise = Number(row.target_paise);
    const savedPaise = Number(row.saved_paise);
    /* A link to something since deleted falls back to the typed amount rather than reading as
       zero: the goal is still the person's, and what they last typed is the best figure left. */
    const source: GoalSource = account ? "account" : investment ? "investment" : "manual";
    const progressPaise = Math.max(
      0,
      account ? account.balancePaise : investment ? investment.currentValuePaise : savedPaise
    );
    const reached = progressPaise >= targetPaise;
    const overdue = !reached && Boolean(row.target_date) && (row.target_date as string) < today;
    const monthlyNeededPaise =
      row.target_date && !reached && !overdue
        ? Math.ceil((targetPaise - progressPaise) / monthsUntil(today, row.target_date))
        : null;
    return {
      id: row.id,
      name: row.name,
      targetPaise,
      targetDate: row.target_date,
      accountId: account ? account.id : null,
      accountName: account ? account.name : null,
      investmentId: investment ? investment.id : null,
      investmentName: investment ? investment.name : null,
      savedPaise,
      source,
      progressPaise,
      percent: Math.min(100, Math.floor((progressPaise / targetPaise) * 100)),
      reached,
      monthlyNeededPaise,
      overdue,
      createdAt: row.created_at
    };
  });
  /* Only what is still being saved for holds a place, so a goal reached hands its number to the next. */
  return [
    ...goals.filter((goal) => !goal.reached).map((goal, index) => ({ ...goal, priority: index + 1 })),
    ...goals.filter((goal) => goal.reached).map((goal) => ({ ...goal, priority: null }))
  ];
}

/** Puts a goal at the place asked for and moves the ones it displaces down by one. */
async function placeGoal(id: string, priority: number) {
  const others = (await listGoals()).filter((goal) => goal.id !== id).map((goal) => goal.id);
  others.splice(priority - 1, 0, id);
  for (const [index, goalId] of others.entries()) {
    await db
      .prepare("UPDATE savings_goals SET priority = ? WHERE id = ? AND user_id = ?")
      .run(index + 1, goalId, currentUserId());
  }
}

/** A goal can follow a bank account or a food card, never a card: a card's balance is a debt. */
async function checkLinks(accountId: string | null | undefined, investmentId: string | null | undefined) {
  if (accountId) {
    const account = (await listAccounts(true)).find((item) => item.id === accountId);
    if (!account) throw notFound("That account does not exist.");
    if (account.type === "credit_card") throw badRequest("A goal can follow a bank account, not a credit card.");
  }
  if (investmentId) {
    const investment = (await listInvestments()).find((item) => item.id === investmentId);
    if (!investment) throw notFound("That investment does not exist.");
  }
}

async function goalById(id: string) {
  const goal = (await listGoals()).find((item) => item.id === id);
  if (!goal) throw notFound("That goal does not exist.");
  return goal;
}

export async function createGoal(input: CreateGoalInput): Promise<SavingsGoal> {
  const parsed = createGoalSchema.parse(input);
  await checkLinks(parsed.accountId, parsed.investmentId);
  const id = randomUUID();
  await transaction(async () => {
    await db
      .prepare(
        `INSERT INTO savings_goals (id, user_id, name, target_paise, target_date, account_id, investment_id, saved_paise)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        currentUserId(),
        parsed.name,
        parsed.targetPaise,
        parsed.targetDate ?? null,
        parsed.accountId ?? null,
        parsed.investmentId ?? null,
        parsed.savedPaise ?? 0
      );
    if (parsed.priority) await placeGoal(id, parsed.priority);
  });
  return goalById(id);
}

export async function updateGoal(id: string, input: UpdateGoalInput): Promise<SavingsGoal> {
  const parsed = updateGoalSchema.parse(input);
  const current = await goalById(id);
  /* Linking one thing unlinks the other: a goal follows one figure. */
  const accountId = parsed.accountId !== undefined ? parsed.accountId : parsed.investmentId ? null : current.accountId;
  const investmentId =
    parsed.investmentId !== undefined ? parsed.investmentId : parsed.accountId ? null : current.investmentId;
  await checkLinks(accountId, investmentId);
  await transaction(async () => {
    await db
      .prepare(
        `UPDATE savings_goals
         SET name = ?, target_paise = ?, target_date = ?, account_id = ?, investment_id = ?, saved_paise = ?,
             updated_at = to_char((now() AT TIME ZONE 'utc'), 'YYYY-MM-DD HH24:MI:SS')
         WHERE id = ? AND user_id = ?`
      )
      .run(
        parsed.name ?? current.name,
        parsed.targetPaise ?? current.targetPaise,
        parsed.targetDate !== undefined ? parsed.targetDate : current.targetDate,
        accountId ?? null,
        investmentId ?? null,
        parsed.savedPaise ?? current.savedPaise,
        id,
        currentUserId()
      );
    if (parsed.priority && parsed.priority !== current.priority) await placeGoal(id, parsed.priority);
  });
  return goalById(id);
}

export async function deleteGoal(id: string) {
  const result = await db.prepare("DELETE FROM savings_goals WHERE id = ? AND user_id = ?").run(id, currentUserId());
  if (!Number(result.changes ?? 0)) throw notFound("That goal does not exist.");
  return { deleted: true };
}
