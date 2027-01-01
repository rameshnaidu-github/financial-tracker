import "./timezone.ts";
import { existsSync, unlinkSync } from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import ExcelJS from "exceljs";
import {
  budgetsTogether,
  type BudgetTrendLine,
  type BudgetTrendReport,
  type TrendLine,
  type TrendMode,
  type TrendPeriod,
  type TrendReport,
  type TrendWindow
} from "../shared/trends.ts";
import {
  AUTOPAY_SUBCATEGORY_ID,
  INSURANCE_SUBCATEGORY_ID,
  cadenceMonths,
  debitsInMonth,
  GOLD_PURITIES,
  pausedOn,
  type Pause,
  INCOME_TYPE_ID,
  INFLOW_BEHAVIORS,
  EMI_SUBCATEGORY_IDS,
  INTEREST_SUBCATEGORY_ID,
  NEUTRAL_BEHAVIORS,
  OTHER_INCOME_SUBCATEGORY_ID,
  MUTUAL_FUNDS_SUBCATEGORY_ID,
  builtInInvestmentType,
  holdingIsOfKind,
  isPayoutInvestmentType,
  isPricedInvestmentType,
  updateInvestmentPricesSchema,
  type GoldPurity,
  type UpdateInvestmentPricesInput,
  payoutMonths,
  monthlyInterestPaise,
  SELF_TRANSFER_SUBCATEGORY_ID,
  LENDING_SUBCATEGORY_IDS,
  LENT_SUBCATEGORY_ID,
  LOAN_REPAID_SUBCATEGORY_ID,
  createLentLoanSchema,
  updateLentLoanSchema,
  type CreateLentLoanInput,
  type UpdateLentLoanInput,
  createAccountSchema,
  createAutopaySubscriptionSchema,
  createInsurancePolicySchema,
  updateInsurancePolicySchema,
  createBudgetLineSchema,
  createBatchSchema,
  categoryLogoSchema,
  createCategoryTypeSchema,
  createInvestmentSchema,
  createLoanSchema,
  createSubcategorySchema,
  createTransactionSchema,
  dateSchema,
  createVacationSchema,
  updateAccountSchema,
  updateAutopaySubscriptionSchema,
  updateBudgetLineSchema,
  updateInvestmentSchema,
  updateLoanSchema,
  updateProfileSchema,
  updateSettingsSchema,
  updateTransactionSchema,
  updateVacationSchema,
  INVESTMENT_TYPES,
  type AccountType,
  type PayoutFrequency,
  type BudgetScopeType,
  type CreateAccountInput,
  type CreateAutopaySubscriptionInput,
  type CreateInsurancePolicyInput,
  type UpdateInsurancePolicyInput,
  type CreateBudgetLineInput,
  type CreateCategoryTypeInput,
  type CreateInvestmentInput,
  type CreateLoanInput,
  type CategoryLogoInput,
  type CreateSubcategoryInput,
  type CreateTransactionInput,
  type CreateVacationInput,
  type Direction,
  type InvestmentType,
  type LoanPaymentType,
  type TaxonomyBehavior,
  type TransactionKind,
  type UpdateAccountInput,
  type UpdateAutopaySubscriptionInput,
  type UpdateBudgetLineInput,
  type UpdateInvestmentInput,
  type UpdateLoanInput,
  type UpdateProfileInput,
  type UpdateSettingsInput,
  type UpdateTransactionInput,
  type UpdateVacationInput
} from "../shared/finance.ts";
import { parseStoredCustomFields, type CustomField } from "../shared/finance.ts";
import { logoForName } from "../shared/category-icons.ts";
import { personKey, settleOldestFirst, type LentEntry } from "../shared/split-bill.ts";
import { VOICE_SITE_DAY, asRecord, asRecords, currentUserId, db, isPerPersonSetting, setOwnerEmail, transaction } from "./db.ts";
import { ensureBackupDir, pruneBackupFiles } from "./backup-files.ts";
import { verifyPassword } from "./auth.ts";

export type AccountRow = {
  id: string;
  name: string;
  type: AccountType;
  starting_balance_paise: number;
  credit_limit_paise: number | null;
  payment_due_day: number | null;
  minimum_balance_paise: number;
  is_archived: number;
  created_at: string;
  updated_at: string;
  custom_fields: string;
  logo: string | null;
};

export type AccountSummary = {
  id: string;
  name: string;
  type: AccountType;
  startingBalancePaise: number;
  creditLimitPaise: number | null;
  balancePaise: number;
  /** The balance this account should not fall below. Zero means no alert. */
  minimumBalancePaise: number;
  outstandingPaise: number;
  /** For a credit card: the part of the outstanding that is ordinary spending on the card. */
  spendOutstandingPaise: number;
  /** For a credit card: the unpaid principal of the EMIs sitting on it. */
  emiOutstandingPaise: number;
  availableLimitPaise: number | null;
  paymentDueDay: number | null;
  /** For a credit card: the date of the latest bill payment into it. Null for anything else. */
  lastPaymentOn: string | null;
  isArchived: boolean;  /** Fields the person added themselves, in the order they added them. */
  customFields: CustomField[];
  /** A brand's key, "none" for no logo, or null to guess one from the name. */
  logo: string | null;
};

export type CategoryRow = {
  id: string;
  name: string;
  icon: string;
  color: string;
  is_system: number;
  is_locked: number;
  sort_order: number;
  created_at: string;
};

export type CategoryTypeRow = {
  id: string;
  name: string;
  behavior: TaxonomyBehavior;
  icon: string;
  color: string;
  is_system: number;
  is_locked: number;
  sort_order: number;
  created_at: string;
};

export type SubcategoryRow = {
  id: string;
  type_id: string;
  name: string;
  icon: string;
  color: string;
  is_system: number;
  is_locked: number;
  sort_order: number;
  created_at: string;
};

export type SubcategorySummary = {
  id: string;
  typeId: string;
  name: string;
  icon: string;
  color: string;
  isSystem: boolean;
  isLocked: boolean;
  sortOrder: number;
};

export type CategoryTypeSummary = {
  id: string;
  name: string;
  behavior: TaxonomyBehavior;
  icon: string;
  color: string;
  isSystem: boolean;
  isLocked: boolean;
  sortOrder: number;
  subcategories: SubcategorySummary[];
};

export type TransactionRow = {
  id: string;
  batch_id: string | null;
  date: string;
  account_id: string;
  method: string;
  merchant: string | null;
  note: string | null;
  type_id: string | null;
  subcategory_id: string | null;
  amount_paise: number;
  direction: Direction;
  kind: TransactionKind;
  status: "categorized" | "uncategorized" | "split";
  transfer_account_id: string | null;
  linked_transaction_id: string | null;
  created_at: string;
  updated_at: string;
};

export type TransactionSummary = {
  id: string;
  batchId: string | null;
  date: string;
  accountId: string;
  accountName: string;
  accountType: AccountType;
  method: string;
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
  refundedPaise: number;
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
  lentLoanId: string | null;
  lentLoanName: string | null;
  /** What other people owe of this bill, when it was split with them. */
  sharedWith: BillShare[];
  createdAt: string;
  updatedAt: string;
};

export type UserProfile = {
  name: string;
  email: string;
  age: string;
};

export type LoanRow = {
  id: string;
  name: string;
  account_id: string | null;
  subcategory_id: string;
  principal_amount_paise: number;
  starting_outstanding_paise: number;
  start_month: string;
  annual_interest_rate_bps: number;
  tenure_months: number;
  monthly_emi_paise: number;
  emi_due_day: number | null;
  is_archived: number;
  created_at: string;
  updated_at: string;
  custom_fields: string;
};

export type LoanPaymentRow = {
  id: string;
  loan_id: string;
  transaction_id: string;
  payment_type: LoanPaymentType;
  amount_paise: number;
  principal_paise: number;
  interest_paise: number;
  outstanding_before_paise: number;
  outstanding_after_paise: number;
  created_at: string;
  updated_at: string;
};

export type LoanSummary = {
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
  /** The date of the latest EMI recorded against it, which the bell uses to know it is paid. */
  lastEmiPaidOn: string | null;
  isArchived: boolean;
  createdAt: string;
  updatedAt: string;  /** Fields the person added themselves, in the order they added them. */
  customFields: CustomField[];
};

type BudgetLineRow = {
  id: string;
  month: string;
  scope_type: BudgetScopeType;
  scope_id: string;
  amount_paise: number;
  created_at: string;
  updated_at: string;
};

export type BudgetStatus = "safe" | "watch" | "critical" | "over";

export type BudgetScopeSummary = {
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

export type BudgetLineSummary = BudgetScopeSummary & {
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
  lines: BudgetLineSummary[];
  availableScopes: BudgetScopeSummary[];
  /**
   * Last month's plan, as an offer rather than as history: how many lines it had, what they came
   * to, and how much of it this month does not have yet. `missingCount` is what "same as last
   * month" would actually add, counted by the same overlap rule the copy itself obeys, so the
   * button's number and the result can't disagree.
   */
  previousPlan: {
    month: string;
    lineCount: number;
    amountPaise: number;
    missingCount: number;
    missingAmountPaise: number;
  };
};

type TransactionQuery = {
  accountId?: string;
  typeId?: string;
  subcategoryId?: string;
  status?: string;
  search?: string;
  from?: string;
  to?: string;
  limit?: number;
  offset?: number;
  /**
   * Show the instalment charges a card payment created, which the ledger folds away.
   *
   * Off everywhere the ledger is read, and the HTTP routes build their query field by field so
   * no request can switch it on. It exists for the suite, which has to be able to see that the
   * rows the ledger hides are still there and still doing the arithmetic.
   */
  includeCardEmiCharges?: boolean;
};

type SqlParam = string | number | null;
type BackupMode = "manual" | "auto" | "shutdown";
const BUDGETABLE_BEHAVIORS = new Set<TaxonomyBehavior>(["expense", "loan", "investment", "transfer"]);
const AUTO_BACKUP_INTERVAL_MS = 30 * 60 * 1000;
let autoBackupTimer: ReturnType<typeof setInterval> | undefined;

/**
 * The settings the app reads as one map, drawn from both halves of the D2 split: what belongs to
 * this person, and what belongs to the installation they are using.
 */
export async function getSettings() {
  const rows = asRecords<{ key: string; value: string }>(
    (await db
      .prepare(
        `SELECT key, value FROM app_settings WHERE key <> ?
         UNION ALL
         SELECT key, value FROM user_settings WHERE user_id = ?
         ORDER BY key`
      )
      .all(VOICE_SITE_DAY, currentUserId()))
  );

  return Object.fromEntries(rows.map((row) => [row.key, row.value]));
}

export async function getProfile(): Promise<UserProfile> {
  const settings = await getSettings();
  return {
    name:(await  settings).profile_name ?? "",
    email:(await  settings).profile_email ?? "",
    age:(await  settings).profile_age ?? ""
  };
}

/**
 * How far a new account has got with the getting-started checklist. Each step is read from what
 * the person has actually done, never from a box they ticked, so a step done some other way --
 * an AutoPay added from a transaction, a card added from Accounts -- counts all the same.
 */
export async function getOnboardingProgress() {
  const person = currentUserId();
  const exists = async (sql: string) => Boolean(await db.prepare(sql).get(person));
  const accounts = (await db
    .prepare("SELECT COUNT(*) AS n FROM accounts WHERE user_id = ? AND is_archived = 0")
    .get(person)) as { n: number | string };
  return {
    // A balance correction is the app's bookkeeping, not something the person recorded.
    transaction: await exists("SELECT 1 FROM transactions WHERE user_id = ? AND kind <> 'adjustment' LIMIT 1"),
    budget: await exists("SELECT 1 FROM budget_lines WHERE user_id = ? LIMIT 1"),
    autopay: await exists("SELECT 1 FROM autopay_subscriptions WHERE user_id = ? LIMIT 1"),
    secondAccount: Number(accounts.n) >= 2
  };
}

export async function updateAppSettings(input: UpdateSettingsInput) {
  const parsed = updateSettingsSchema.parse(input);
  // Only what was sent. Writing both every time would mean the settings screen had to know the
  // current value of the one it is not changing, and sending a stale copy back would undo an edit
  // made in another tab.
  if (parsed.cardUtilizationAlertPercent !== undefined) {
    await setSetting("card_utilization_alert_percent", String(parsed.cardUtilizationAlertPercent));
  }
  if (parsed.insuranceReminderDays !== undefined) {
    await setSetting("insurance_reminder_days", String(parsed.insuranceReminderDays));
  }
  if (parsed.holdingGrouping !== undefined) {
    await setSetting("holding_grouping", parsed.holdingGrouping);
  }
  // Stored as the string the settings table holds, read back as "1" and nothing else.
  if (parsed.simpleMode !== undefined) {
    await setSetting("simple_mode", parsed.simpleMode ? "1" : "0");
  }
  // Blank means none. Only an account the person could record against can be the default: one
  // that does not exist, or has been archived, would open the form on nothing.
  if (parsed.defaultAccountId !== undefined) {
    if (parsed.defaultAccountId !== null) await requireAccount(parsed.defaultAccountId);
    await setSetting("default_account_id", parsed.defaultAccountId ?? "");
  }
  if (parsed.tourPending === false) {
    await setSetting("tour_pending", "0");
  }
  if (parsed.checklistDismissed) {
    await setSetting("checklist", "0");
  }
  if (parsed.emailMonthly !== undefined) {
    await setSetting("email_monthly", parsed.emailMonthly ? "1" : "0");
  }
  if (parsed.emailBills !== undefined) {
    await setSetting("email_bills", parsed.emailBills ? "1" : "0");
  }
  if (parsed.pageHintSeen) {
    const seen = new Set(String((await getSettings()).page_hints_seen ?? "").split(",").filter(Boolean));
    seen.add(parsed.pageHintSeen);
    await setSetting("page_hints_seen", [...seen].sort().join(","));
  }
  return getSettings();
}

export async function updateProfile(input: UpdateProfileInput): Promise<UserProfile> {
  const parsed = updateProfileSchema.parse(input);
  const current = await getProfile();
  const next = {
    name: parsed.name ??(await  current).name,
    email: parsed.email ??(await  current).email,
    age: parsed.age ??(await  current).age
  };

  /*
   * The profile's email is also the one this person signs in with, so changing it is changing a
   * credential: it asks for the current password, as changing the password does. Without that, a
   * session left open on a shared machine could move the sign-in somewhere its owner does not
   * know, and a typo here locked its author out at their next sign-in.
   */
  const account = asRecord<{ email: string; password_hash: string | null } | undefined>(
    await db.prepare("SELECT email, password_hash FROM users WHERE id = ?").get(currentUserId())
  );
  const changesSignIn = Boolean(next.email) && next.email.toLowerCase() !== String(account?.email ?? "").toLowerCase();
  if (changesSignIn) {
    if (!parsed.currentPassword) {
      throw Object.assign(
        new Error("This is also the email you sign in with. Enter your current password to change it."),
        { statusCode: 403, field: "currentPassword" }
      );
    }
    if (!account?.password_hash || !(await verifyPassword(parsed.currentPassword, account.password_hash))) {
      throw Object.assign(new Error("That is not your current password."), { statusCode: 403, field: "currentPassword" });
    }
    const taken = await db
      .prepare("SELECT 1 AS taken FROM users WHERE email = ? AND id <> ?")
      .get(next.email, currentUserId());
    if (taken) throw emailTaken();
  }

  try {
    await transaction(async () => {
      await setSetting("profile_name", next.name);
      await setSetting("profile_email", next.email);
      await setSetting("profile_age", next.age);
      // The stored profile is what identifies the owner, so the two cannot drift apart.
      await setOwnerEmail(next.email);
    });
  } catch (error) {
    // Another person's row may be invisible here under row-level security, so the check above can
    // miss it; the unique index cannot. Either way the answer is the same plain sentence.
    if (error instanceof Error && /duplicate key value|unique constraint/i.test(error.message)) throw emailTaken();
    throw error;
  }

  return getProfile();
}

/**
 * Writes the fields a person added to a record, when the request carried them.
 *
 * Absent leaves them as they were -- an edit that only renames a loan does not have to know its
 * fields -- and an empty list clears them. The table name comes from this closed list, never from
 * a request, so it is safe to place in the statement.
 */
async function saveCustomFields(
  table: "accounts" | "insurance_policies" | "investments" | "loans" | "vacations",
  id: string,
  fields: CustomField[] | undefined
) {
  if (fields === undefined) return;
  await db
    .prepare(`UPDATE ${table} SET custom_fields = ? WHERE id = ? AND user_id = ?`)
    .run(JSON.stringify(fields), id, currentUserId());
}

/**
 * Loans, or the EMIs that sit on a credit card -- one table, told apart by whether a card is set.
 *
 * `kind` is not optional by accident. A caller that forgets it would get both kinds mixed into
 * one list, which is precisely the bug this split exists to prevent, so there is no default.
 */
export async function listLoans(includeArchived = false, kind: "loan" | "card-emi" = "loan"): Promise<LoanSummary[]> {
  const cardFilter = kind === "card-emi" ? " AND account_id IS NOT NULL" : " AND account_id IS NULL";
  const rows = asRecords<LoanRow>(
    (await db
      .prepare(
        `SELECT id, name, subcategory_id, principal_amount_paise, starting_outstanding_paise,
                start_month, annual_interest_rate_bps, tenure_months, monthly_emi_paise, emi_due_day,
                account_id, is_archived, created_at, updated_at, custom_fields
         FROM loans
         WHERE user_id = ?${includeArchived ? "" : " AND is_archived = 0"}${cardFilter}
         -- The name column is CITEXT, which Postgres applies to the ordering as well as to
         -- comparisons, so "hdfc" sorts beside "HDFC" without a COLLATE here.
         ORDER BY is_archived ASC, name ASC`
      )
      .all(currentUserId()))
  );

  return Promise.all(rows.map(mapLoan));
}

/**
 * An EMI that doesn't cover one month's interest never pays the loan down; catch it when the
 * loan is saved rather than when the first EMI is refused.
 */
function validateLoanTerms(loan: {
  startingOutstandingPaise: number;
  annualInterestRateBps: number;
  monthlyEmiPaise: number;
}) {
  const interest = monthlyInterestPaise(loan.startingOutstandingPaise, loan.annualInterestRateBps);
  if (loan.startingOutstandingPaise > 0 && loan.monthlyEmiPaise <= interest) {
    throw badRequest(
      `An EMI of ${rupees(loan.monthlyEmiPaise)} doesn't cover the ${rupees(interest)} monthly interest on ` +
        `${rupees(loan.startingOutstandingPaise)} at ${(loan.annualInterestRateBps / 100).toFixed(2)}%. ` +
        "Check the EMI and the interest rate."
    );
  }
}

function rupees(paise: number) {
  return `₹${(paise / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
}

/**
 * The card an EMI sits on, checked rather than trusted.
 *
 * The composite key already stops an id belonging to somebody else, but it cannot say that a bank
 * account is not a credit card -- and an EMI on a savings account would quietly distort that
 * account's balance.
 */
async function requireCreditCard(accountId: string) {
  const row = (await db
    .prepare("SELECT id, type FROM accounts WHERE id = ? AND user_id = ?")
    .get(accountId, currentUserId())) as { id: string; type: string } | undefined;
  if (!row) throw notFound("That card does not exist.");
  if (row.type !== "credit_card") throw badRequest("An EMI can only be linked to a credit card.");
  return row.id;
}

export async function createLoan(input: CreateLoanInput): Promise<LoanSummary> {
  const parsed = createLoanSchema.parse(input);
  validateLoanTerms(parsed);
  const subcategory = await requireLoanSubcategory(parsed.subcategoryId);
  const accountId = parsed.accountId ? await requireCreditCard(parsed.accountId) : null;
  const id = randomUUID();

  (await db.prepare(
    `INSERT INTO loans
      (id, name, subcategory_id, principal_amount_paise, starting_outstanding_paise,
       start_month, annual_interest_rate_bps, tenure_months, monthly_emi_paise, emi_due_day, account_id, user_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    parsed.name,(await subcategory).id,
    parsed.principalAmountPaise,
    parsed.startingOutstandingPaise,
    parsed.startMonth,
    parsed.annualInterestRateBps,
    parsed.tenureMonths,
    parsed.monthlyEmiPaise,
    parsed.emiDueDay ?? null,
    accountId,
    currentUserId()
  ));

  await saveCustomFields("loans", id, parsed.customFields);
  return requireLoanSummary(id);
}

export async function updateLoan(id: string, input: UpdateLoanInput): Promise<LoanSummary> {
  const existing = await requireLoanRow(id);
  const patch = updateLoanSchema.parse(input);
  const merged = {
    name: patch.name ??(await existing).name,
    subcategoryId: patch.subcategoryId ??(await existing).subcategory_id,
    principalAmountPaise: patch.principalAmountPaise ??(await existing).principal_amount_paise,
    startingOutstandingPaise: patch.startingOutstandingPaise ??(await existing).starting_outstanding_paise,
    startMonth: patch.startMonth ??(await existing).start_month,
    annualInterestRateBps: patch.annualInterestRateBps ??(await existing).annual_interest_rate_bps,
    tenureMonths: patch.tenureMonths ??(await existing).tenure_months,
    monthlyEmiPaise: patch.monthlyEmiPaise ??(await existing).monthly_emi_paise,
    emiDueDay: patched(patch, "emiDueDay",(await existing).emi_due_day),
    // The card an EMI runs on. It is what makes a loan an EMI, so taking it away moves the loan
    // back to the Loans page -- which is the point of being able to take it away.
    accountId: patched(patch, "accountId",(await existing).account_id),
    isArchived: patch.isArchived ?? Boolean((await existing).is_archived)
  };
  if (merged.accountId) {
    await requireCreditCard(merged.accountId);
  }

  const parsed = createLoanSchema.parse({
    name: merged.name,
    subcategoryId: merged.subcategoryId,
    principalAmountPaise: merged.principalAmountPaise,
    startingOutstandingPaise: merged.startingOutstandingPaise,
    startMonth: merged.startMonth,
    annualInterestRateBps: merged.annualInterestRateBps,
    tenureMonths: merged.tenureMonths,
    monthlyEmiPaise: merged.monthlyEmiPaise,
    emiDueDay: merged.emiDueDay
  });
  validateLoanTerms(parsed);
  await requireLoanSubcategory(parsed.subcategoryId);

  await transaction(async () => {
    (await db.prepare(
      `UPDATE loans
       SET name = ?, subcategory_id = ?, principal_amount_paise = ?, starting_outstanding_paise = ?,
           start_month = ?, annual_interest_rate_bps = ?, tenure_months = ?, monthly_emi_paise = ?,
           emi_due_day = ?, account_id = ?, is_archived = ?, updated_at = CURRENT_TIMESTAMP
       WHERE id = ? AND user_id = ?`
    ).run(
      parsed.name,
      parsed.subcategoryId,
      parsed.principalAmountPaise,
      parsed.startingOutstandingPaise,
      parsed.startMonth,
      parsed.annualInterestRateBps,
      parsed.tenureMonths,
      parsed.monthlyEmiPaise,
      merged.emiDueDay ?? null,
      merged.accountId ?? null,
      merged.isArchived ? 1 : 0,
      id,
      currentUserId()
    ));

    if (parsed.subcategoryId !==(await existing).subcategory_id) {
      (await db.prepare(
        `UPDATE transactions
         SET subcategory_id = ?, updated_at = CURRENT_TIMESTAMP
         WHERE user_id = ?
           AND id IN (SELECT transaction_id FROM loan_payments WHERE loan_id = ? AND user_id = ?)`
      ).run(parsed.subcategoryId, currentUserId(), id, currentUserId()));
    }

    await refreshLoanPayments(id);
    await saveCustomFields("loans", id, patch.customFields);
  });
  return requireLoanSummary(id);
}

/**
 * Delete a loan or a card EMI, and leave its money alone.
 *
 * This used to set `is_archived` and call itself archiving, which is how the only Archive button
 * in the application came to exist. The owner asked for one Delete instead, and for deleting a
 * thing never to delete the transactions attached to it.
 *
 * Both hold here without touching a constraint. `loan_payments` is the only table that references
 * `loans`, and it cascades, so removing the loan removes the per-payment amortisation records --
 * how each instalment divided into principal and interest, and what was outstanding either side
 * of it. Those describe a loan, and there is no longer a loan for them to describe.
 *
 * The transactions themselves are rows in their own right and are not touched. What was an EMI
 * stays in the ledger as what it always also was: money that left a named account on a date.
 */
export async function deleteLoan(id: string) {
  await requireLoanRow(id);
  const linked = asRecord<{ count: number }>(
    (await db
      .prepare("SELECT COUNT(*) AS count FROM loan_payments WHERE user_id = ? AND loan_id = ?")
      .get(currentUserId(), id))
  );
  (await db.prepare("DELETE FROM loans WHERE id = ? AND user_id = ?").run(id, currentUserId()));
  return { ok: true, mode: "deleted" as const, paymentsUnlinked: linked.count };
}

export type AutopaySubscriptionRow = {
  id: string;
  name: string;
  amount_paise: number;
  start_date: string;
  /* Kept in step with `end_date` but never read. See the migration note in schema.ts: the
     column stays so a rollback to the previous build finds the number it expects. */
  duration_months: number;
  end_date: string;
  cadence: string;
  account_id: string | null;
  debited_through: string | null;
  paused_from: string | null;
  paused_until: string | null;
  earlier_pauses: string | null;
  is_archived: number;
  created_at: string;
  updated_at: string;
  logo: string | null;
};

export type AutopaySubscriptionSummary = Pause & {
  id: string;
  name: string;
  amountPaise: number;
  startDate: string;
  /** Exclusive: nothing is taken on this day or after it. */
  endDate: string;
  cadence: string;
  paymentCount: number;
  status: "active" | "expired";
  /** The bank it is taken from. Without one it only reminds; with one it pays itself. */
  accountId: string | null;
  accountName: string | null;
  /** The date of the latest payment linked to it, taken automatically or recorded by hand. */
  lastPaidOn: string | null;
  isArchived: boolean;
  /** A brand's key, "none" for no logo, or null to guess one from the name. */
  logo: string | null;
};

export async function listAutopaySubscriptions(includeArchived = false): Promise<AutopaySubscriptionSummary[]> {
  const rows = asRecords<AutopaySubscriptionRow>(
    (await db
      .prepare(
        `SELECT id, name, amount_paise, start_date, duration_months, end_date, cadence, account_id, debited_through,
                paused_from, paused_until, earlier_pauses, is_archived, created_at, updated_at, logo
         FROM autopay_subscriptions
         WHERE user_id = ?${includeArchived ? "" : " AND is_archived = 0"}
         ORDER BY is_archived ASC, name ASC`
      )
      .all(currentUserId()))
  );

  return Promise.all(rows.map(mapAutopaySubscription));
}

export async function createAutopaySubscription(input: CreateAutopaySubscriptionInput): Promise<AutopaySubscriptionSummary> {
  const parsed = createAutopaySubscriptionSchema.parse(input);
  const id = randomUUID();

  if (parsed.accountId) {
    await requireDebitAccount(parsed.accountId);
  }
  (await db.prepare(
    `INSERT INTO autopay_subscriptions
      (id, name, amount_paise, start_date, duration_months, end_date, cadence, account_id,
       debited_through, logo, user_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id, parsed.name, parsed.amountPaise, parsed.startDate,
    monthsBetween(parsed.startDate, parsed.endDate),
    parsed.endDate, parsed.cadence,
    parsed.accountId ?? null,
    // Counted from the later of the subscription's start and today: attaching a bank to a
    // subscription that began two years ago must not drain the account with two years of
    // back-dated debits.
    parsed.accountId ? previousDay(laterOf(parsed.startDate, currentIsoDate())) : null,
    parsed.logo ?? null,
    currentUserId()
  ));
  if (parsed.accountId) {
    await catchUpAutopayDebits();
  }

  return requireAutopaySummary(id);
}

export async function updateAutopaySubscription(
  id: string,
  input: UpdateAutopaySubscriptionInput
): Promise<AutopaySubscriptionSummary> {
  const existing = await requireAutopayRow(id);
  const patch = updateAutopaySubscriptionSchema.parse(input);
  const merged = {
    name: patch.name ??(await existing).name,
    amountPaise: patch.amountPaise ??(await existing).amount_paise,
    startDate: patch.startDate ??(await existing).start_date,
    endDate: patch.endDate ??(await existing).end_date,
    cadence: patch.cadence ??(await existing).cadence,
    accountId: patched(patch, "accountId",(await existing).account_id),
    pause: changedPause(autopayPause(existing), patch.pause),
    isArchived: patch.isArchived ?? Boolean((await existing).is_archived),
    logo: patch.logo === undefined ? (await existing).logo : patch.logo
  };
  if (merged.accountId) {
    await requireDebitAccount(merged.accountId);
  }
  // A bank attached today starts paying today, not from the subscription's first month. A bank
  // taken away loses the marker with it, so attaching one again later does not backfill.
  const debitedThrough = !merged.accountId
    ? null
    :(await existing).account_id
      ?(await existing).debited_through
      : previousDay(laterOf(merged.startDate, currentIsoDate()));

  /* The whole merged row back through the create schema, so a patch setting only one of the
     two dates is still checked against the stored other -- which the update schema cannot do,
     because it never sees the stored one. */
  createAutopaySubscriptionSchema.parse({
    name: merged.name,
    amountPaise: merged.amountPaise,
    startDate: merged.startDate,
    endDate: merged.endDate,
    cadence: merged.cadence
  });

  (await db.prepare(
    `UPDATE autopay_subscriptions
     SET name = ?, amount_paise = ?, start_date = ?, duration_months = ?, end_date = ?,
         cadence = ?, account_id = ?, debited_through = ?, paused_from = ?, paused_until = ?, earlier_pauses = ?,
         is_archived = ?, logo = ?,
         updated_at = CURRENT_TIMESTAMP
     WHERE id = ? AND user_id = ?`
  ).run(
    merged.name,
    merged.amountPaise,
    merged.startDate,
    monthsBetween(merged.startDate, merged.endDate),
    merged.endDate,
    merged.cadence,
    merged.accountId ?? null,
    debitedThrough,
    merged.pause.pausedFrom,
    merged.pause.pausedUntil,
    storedPauses(merged.pause),
    merged.isArchived ? 1 : 0,
    merged.logo,
    id,
    currentUserId()
  ));
  if (merged.accountId && !merged.isArchived) {
    await catchUpAutopayDebits();
  }

  return requireAutopaySummary(id);
}

function laterOf(a: string, b: string) {
  return a > b ? a : b;
}

function previousDay(isoDate: string) {
  const [year, month, day] = isoDate.split("-").map(Number);
  const date = new Date(year, month - 1, day - 1);
  return localIsoDate(date);
}

/** A pause as the person just changed it, or as it was when they did not. */
function changedPause(current: Pause, change: { until: string | null } | null | undefined): Pause {
  if (change === undefined) return current;
  const today = currentIsoDate();
  const paused = pausedOn(today, current);
  // Resumed, it starts again today. The pause is kept rather than cleared: it is what says the days
  // before today were skipped, and without it they would all be taken at once.
  if (change === null) return paused ? { ...current, pausedUntil: today } : current;
  if (change.until !== null && change.until <= today) throw badRequest("Choose a day after today to start again.");
  if (paused) return { ...current, pausedUntil: change.until };
  const { earlierPauses = [], ...last } = current;
  // One resumed the day it began skipped nothing, so there is nothing of it to remember.
  const skipped = last.pausedFrom !== null && last.pausedFrom !== last.pausedUntil;
  return { pausedFrom: today, pausedUntil: change.until, earlierPauses: skipped ? [...earlierPauses, last] : earlierPauses };
}

function autopayPause(row: AutopaySubscriptionRow): Pause {
  return { pausedFrom: row.paused_from, pausedUntil: row.paused_until, earlierPauses: readPauses(row.earlier_pauses) };
}

function sipPause(row: InvestmentRow): Pause {
  return { pausedFrom: row.sip_paused_from, pausedUntil: row.sip_paused_until, earlierPauses: readPauses(row.sip_earlier_pauses) };
}

function readPauses(stored: string | null): Pause[] {
  return stored ? JSON.parse(stored) : [];
}

function storedPauses({ earlierPauses }: Pause) {
  return earlierPauses?.length ? JSON.stringify(earlierPauses) : null;
}

/** An AutoPay row, described to the shared engine in the terms it understands. */
function autopayPlan(row: AutopaySubscriptionRow): ScheduledDebit {
  return {
    id: row.id,
    name: row.name,
    amountPaise: row.amount_paise,
    startDate: row.start_date,
    endDate: row.end_date,
    cadence: row.cadence,
    accountId: row.account_id,
    debitedThrough: row.debited_through
  };
}

/**
 * The day a subscription has been taken up to, which is what the next run counts from.
 *
 * A subscription that has never been taken starts the day before its first payable date -- the
 * later of its own start and today. Today's payment is therefore taken today, while a bank
 * attached to a subscription that began last year starts from now and not from its first month.
 */
function autopayDebitedThrough(row: AutopaySubscriptionRow, today: string) {
  return row.debited_through ?? previousDay(laterOf(row.start_date, today));
}

/**
 * What a subscription owes and has not been taken for, up to today.
 *
 * A payment a pause skipped is never made up, which is what a fund house does too. One that was due
 * before the pause, and that the bank could not cover, is still owed.
 */
function autopayDueDates(row: AutopaySubscriptionRow, today: string) {
  return scheduledDueDates(autopayPlan(row), autopayDebitedThrough(row, today), today).filter((date) => !pausedOn(date, autopayPause(row)));
}

/** An AutoPay is taken from a real bank account; a card has an outstanding, not a balance. */
/**
 * The account an AutoPay can be taken from.
 *
 * A bank or a card. It used to be a bank alone, which is how the owner came to open the form and
 * find their cards missing from it -- a subscription charged to a card is the ordinary case, not
 * an exception. What a card cannot do is pay for itself, so a card's own bill is still settled
 * from somewhere else; that is a different flow and is unaffected here.
 */
async function requireDebitAccount(id: string) {
  const account = await requireAccount(id);
  if (account.type !== "bank" && account.type !== "credit_card") {
    throw badRequest("An AutoPay has to be taken from a bank account or a credit card.");
  }
  return account;
}

/**
 * Take every AutoPay that has fallen due, from the bank it is set to come out of.
 *
 * This is the only thing in the application that spends money by itself, so it is deliberately
 * timid. It pays only what the balance covers at the moment it runs, leaving a payment it cannot
 * afford entirely unwritten rather than overdrawing the account on paper. It never back-dates:
 * a subscription remembers how far it has been taken, set to the day its bank was attached, so
 * giving a bank to a two-year-old subscription pays this month and not twenty-four. And a month
 * already recorded by hand is left alone, so the two ways of entering it cannot double up.
 */
export async function catchUpAutopayDebits(today = currentIsoDate()) {
  const subscriptions = (await listAutopaySubscriptions(false)).filter(
    (subscription) => subscription.accountId && subscription.status === "active"
  );

  let paid = 0;
  const skipped: Array<{ id: string; dueDate: string; reason: "short" | "archived" }> = [];
  for (const subscription of subscriptions) {
    const row = await requireAutopayRow(subscription.id);
    const due = autopayDueDates(row, today);
    if (!due.length) continue;

    /* A bank that has been archived cannot be taken from, and saying nothing about it is how a
       subscription came to stop paying with nothing on any screen to say why. */
    // getAccountRow, not requireAccount: the latter hands back a promise of a promise here, and
    // reading a field off it gives undefined rather than the row.
    const fundingAccount = await getAccountRow(row.account_id as string);
    if (!fundingAccount || fundingAccount.is_archived) {
      skipped.push({ id: row.id, dueDate: due[0], reason: "archived" });
      continue;
    }

    const paidMonths = new Set(
      asRecords<{ month: string }>(
        (await db
          .prepare(
            `SELECT DISTINCT substr(t.date, 1, 7) AS month
             FROM autopay_payments ap JOIN transactions t ON t.id = ap.transaction_id AND t.user_id = ap.user_id
             WHERE ap.subscription_id = ? AND ap.user_id = ?`
          )
          .all(row.id, currentUserId()))
      ).map((item) => item.month)
    );

    let through = row.debited_through;
    for (const date of due) {
      if (paidMonths.has(date.slice(0, 7))) {
        through = date;
        continue;
      }
      /*
       * Is there room for it? Measured now, not as of the due date: the question this answers is
       * whether the money is there to take, and a balance that has since been spent cannot be
       * taken from.
       *
       * For a card the room is what is left of the limit rather than a balance, because a card
       * is borrowed against rather than drawn down. A card with no limit recorded has no ceiling
       * to check against, so the charge goes through -- the alternative is refusing to record a
       * payment the bank has already made, on the grounds that the app was not told the limit.
       */
      const from = await mapAccountWithBalance(await requireAccount(row.account_id as string));
      const room = roomToPay(from);
      if (room < row.amount_paise) {
        skipped.push({ id: row.id, dueDate: date, reason: "short" });
        break;
      }
      /*
       * Claim the date before paying it, in the same transaction.
       *
       * Two page loads at once -- a phone and a laptop, two tabs -- both read this date as due
       * before either wrote it down, and both paid it: measured, two 499 debits for one due date.
       * The claim only succeeds while the marker is still behind this date, so the second run's
       * claim matches nothing and it pays nothing. Under Postgres the second UPDATE waits on the
       * first's row lock and re-reads the marker once it commits; in-process the transactions
       * are queued, so it sees the moved marker outright.
       */
      const claimed = await transaction(async () => {
        const claim = await db
          .prepare(
            `UPDATE autopay_subscriptions SET debited_through = ?, updated_at = CURRENT_TIMESTAMP
             WHERE id = ? AND user_id = ? AND (debited_through IS NULL OR debited_through < ?)`
          )
          .run(date, row.id, currentUserId(), date);
        if (Number(claim.changes) === 0) return false;
        const transactionId = await insertValidatedTransaction(
          createTransactionSchema.parse({
            date,
            accountId: row.account_id,
            // A charge to a card is a card payment method; money leaving a bank is a transfer.
            method: from.type === "credit_card" ? "credit_card" : "bank_transfer",
            merchant: row.name,
            subcategoryId: AUTOPAY_SUBCATEGORY_ID,
            amountPaise: row.amount_paise,
            direction: "outflow",
            kind: "expense",
            subscriptionId: row.id
          })
        );
        if (!transactionId) throw badRequest("The AutoPay payment could not be recorded.");
        return true;
      });
      if (!claimed) break;
      through = date;
      paid += 1;
    }
    if (through && through !== row.debited_through) {
      // Forward only: a concurrent run may already have moved it past this.
      (await db
        .prepare(
          `UPDATE autopay_subscriptions SET debited_through = ?
           WHERE id = ? AND user_id = ? AND (debited_through IS NULL OR debited_through < ?)`
        )
        .run(through, row.id, currentUserId(), through));
    }
  }
  return { paid, skipped };
}

/**
 * Anything that pays itself on a schedule: a subscription, a policy.
 *
 * The two differ in what they are called and where the money is filed, and in nothing about
 * when it comes out. So the dates are worked out once, here, and both kinds are described to it
 * in the same five fields.
 */
export type ScheduledDebit = {
  id: string;
  name: string;
  amountPaise: number;
  startDate: string;
  /** Exclusive. Nothing falls on this day or after it. */
  endDate: string;
  cadence: string;
  accountId: string | null;
  debitedThrough: string | null;
};

/**
 * The days a schedule comes out on, after `afterDate` and up to `through`.
 *
 * The step is the cadence's months -- one, three or twelve -- counted from the start date, so a
 * quarterly schedule starting on the 7th of January falls on the 7th of April and not on the
 * first of the quarter. An unknown cadence yields nothing rather than falling back to monthly:
 * taking money every month because a stored value was not recognised is the worst of the
 * available mistakes.
 */
export function scheduledDueDates(plan: ScheduledDebit, afterDate: string, through: string) {
  const step = cadenceMonths(plan.cadence);
  if (step <= 0) return [];
  const dates: string[] = [];
  for (let index = 0; index <= 1200; index += 1) {
    const due = addMonthsToIsoDate(plan.startDate, index * step);
    if (due > through) break;
    if (due >= plan.endDate) break;
    if (due > afterDate) dates.push(due);
  }
  return dates;
}

/** Whole months from one date to the next, rounded up, for the legacy `duration_months`. */
function monthsBetween(startDate: string, endDate: string) {
  for (let months = 1; months <= 1200; months += 1) {
    if (addMonthsToIsoDate(startDate, months) >= endDate) return months;
  }
  return 1200;
}

/**
 * Deletes a subscription and leaves every payment it ever made.
 *
 * The owner asked for delete in place of archive, and the thing that makes that safe is what
 * does *not* go with it: the transactions are money that actually moved, and a subscription
 * being wrong about the future says nothing about the past. The link rows in autopay_payments
 * go, because they point at something that no longer exists -- the foreign key cascades them --
 * and the transactions they pointed at are untouched by that cascade, which is the whole reason
 * the link lives in a table of its own rather than in a column on the transaction.
 */
export async function deleteAutopaySubscription(id: string) {
  await requireAutopayRow(id);
  (await db.prepare("DELETE FROM autopay_subscriptions WHERE id = ? AND user_id = ?").run(id, currentUserId()));
  return { ok: true, mode: "deleted" as const };
}

/* ---------- Insurance ----------
 *
 * A policy pays itself exactly the way an AutoPay does, which is the owner's instruction and
 * also the right answer: there is one routine in this application that spends money without
 * being asked, and a second one written beside it would be a second place for the three guards
 * to be got wrong. So the schedule comes from `scheduledDueDates`, the room check and the
 * never-back-date rule are the same code, and what differs is the name on the transaction and
 * the SubType it is filed under.
 */

export type InsurancePolicyRow = {
  id: string;
  kind: string;
  name: string;
  policy_number: string;
  start_date: string;
  end_date: string;
  cadence: string;
  premium_paise: number;
  account_id: string | null;
  debited_through: string | null;
  created_at: string;
  updated_at: string;
  custom_fields: string;
};

export type InsurancePolicySummary = {
  id: string;
  kind: string;
  name: string;
  policyNumber: string;
  startDate: string;
  /** Exclusive: cover ends on this day, and no premium falls on it. */
  endDate: string;
  cadence: string;
  premiumPaise: number;
  paymentCount: number;
  status: "active" | "expired";
  accountId: string | null;
  accountName: string | null;  /** Fields the person added themselves, in the order they added them. */
  customFields: CustomField[];
};

const INSURANCE_COLUMNS = `id, kind, name, policy_number, start_date, end_date, cadence,
                           premium_paise, account_id, debited_through, created_at, updated_at, custom_fields`;

function insurancePlan(row: InsurancePolicyRow): ScheduledDebit {
  return {
    id: row.id,
    name: row.name,
    amountPaise: row.premium_paise,
    startDate: row.start_date,
    endDate: row.end_date,
    cadence: row.cadence,
    accountId: row.account_id,
    debitedThrough: row.debited_through
  };
}

async function mapInsurancePolicy(row: InsurancePolicyRow): Promise<InsurancePolicySummary> {
  const paymentCount = asRecord<{ count: number }>(
    (await db
      .prepare("SELECT COUNT(*) AS count FROM insurance_payments WHERE policy_id = ? AND user_id = ?")
      .get(row.id, currentUserId()))
  ).count;
  const account = row.account_id ? await getAccountRow(row.account_id) : undefined;
  return {
    id: row.id,
    kind: row.kind,
    name: row.name,
    policyNumber: row.policy_number,
    startDate: row.start_date,
    endDate: row.end_date,
    cadence: row.cadence,
    premiumPaise: row.premium_paise,
    paymentCount,
    /* Expired the day cover ends, not the day after: the end date is exclusive everywhere in
       this scope, and a policy that reads "active" on the morning it lapses is a lie you only
       find out about at a hospital desk. */
    status: currentIsoDate() >= row.end_date ? "expired" : "active",
    accountId: row.account_id,
    accountName: account?.name ?? null,
    customFields: parseStoredCustomFields(row.custom_fields)
  };
}

async function requireInsuranceRow(id: string) {
  const row = asRecord<InsurancePolicyRow | undefined>(
    (await db
      .prepare(`SELECT ${INSURANCE_COLUMNS} FROM insurance_policies WHERE id = ? AND user_id = ?`)
      .get(id, currentUserId()))
  );
  if (!row) throw notFound("That policy does not exist.");
  return row;
}

async function requireInsuranceSummary(id: string) {
  return mapInsurancePolicy(await requireInsuranceRow(id));
}

export async function listInsurancePolicies(): Promise<InsurancePolicySummary[]> {
  const rows = asRecords<InsurancePolicyRow>(
    (await db
      .prepare(
        `SELECT ${INSURANCE_COLUMNS} FROM insurance_policies WHERE user_id = ?
         ORDER BY end_date DESC, name ASC`
      )
      .all(currentUserId()))
  );
  return Promise.all(rows.map(mapInsurancePolicy));
}

export async function createInsurancePolicy(input: CreateInsurancePolicyInput): Promise<InsurancePolicySummary> {
  const parsed = createInsurancePolicySchema.parse(input);
  const id = randomUUID();
  if (parsed.accountId) await requireDebitAccount(parsed.accountId);

  (await db.prepare(
    `INSERT INTO insurance_policies
      (id, kind, name, policy_number, start_date, end_date, cadence, premium_paise, account_id,
       debited_through, user_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id, parsed.kind, parsed.name, parsed.policyNumber, parsed.startDate, parsed.endDate,
    parsed.cadence, parsed.premiumPaise, parsed.accountId ?? null,
    // The same rule AutoPay has: a policy taken out two years ago and only now given an account
    // starts paying from today, not from two years of back-dated premiums.
    parsed.accountId ? previousDay(laterOf(parsed.startDate, currentIsoDate())) : null,
    currentUserId()
  ));
  await saveCustomFields("insurance_policies", id, parsed.customFields);
  if (parsed.accountId) await catchUpInsuranceDebits();
  return requireInsuranceSummary(id);
}

export async function updateInsurancePolicy(
  id: string,
  input: UpdateInsurancePolicyInput
): Promise<InsurancePolicySummary> {
  const existing = await requireInsuranceRow(id);
  const patch = updateInsurancePolicySchema.parse(input);
  const merged = {
    kind: patch.kind ?? existing.kind,
    name: patch.name ?? existing.name,
    policyNumber: patch.policyNumber ?? existing.policy_number,
    startDate: patch.startDate ?? existing.start_date,
    endDate: patch.endDate ?? existing.end_date,
    cadence: patch.cadence ?? existing.cadence,
    premiumPaise: patch.premiumPaise ?? existing.premium_paise,
    accountId: patched(patch, "accountId", existing.account_id)
  };
  if (merged.accountId) await requireDebitAccount(merged.accountId);
  const debitedThrough = !merged.accountId
    ? null
    : existing.account_id
      ? existing.debited_through
      : previousDay(laterOf(merged.startDate, currentIsoDate()));

  /* The merged row back through the create schema, so a patch that moves only one of the two
     dates is still checked against the stored other. */
  createInsurancePolicySchema.parse({
    kind: merged.kind,
    name: merged.name,
    policyNumber: merged.policyNumber,
    startDate: merged.startDate,
    endDate: merged.endDate,
    cadence: merged.cadence,
    premiumPaise: merged.premiumPaise
  });

  (await db.prepare(
    `UPDATE insurance_policies
     SET kind = ?, name = ?, policy_number = ?, start_date = ?, end_date = ?, cadence = ?,
         premium_paise = ?, account_id = ?, debited_through = ?, updated_at = CURRENT_TIMESTAMP
     WHERE id = ? AND user_id = ?`
  ).run(
    merged.kind, merged.name, merged.policyNumber, merged.startDate, merged.endDate,
    merged.cadence, merged.premiumPaise, merged.accountId ?? null, debitedThrough,
    id, currentUserId()
  ));
  await saveCustomFields("insurance_policies", id, patch.customFields);
  if (merged.accountId) await catchUpInsuranceDebits();
  return requireInsuranceSummary(id);
}

/**
 * Deletes a policy and leaves every premium it ever paid.
 *
 * The same argument as deleting a subscription: the transactions are money that actually left
 * the account, and a policy being wrong about the future says nothing about the past. The link
 * rows in `insurance_payments` cascade away because they point at something that no longer
 * exists; the transactions they pointed at are untouched by that cascade, which is the whole
 * reason the link lives in a table of its own.
 */
export async function deleteInsurancePolicy(id: string) {
  await requireInsuranceRow(id);
  const linked = asRecord<{ count: number }>(
    (await db
      .prepare("SELECT COUNT(*) AS count FROM insurance_payments WHERE user_id = ? AND policy_id = ?")
      .get(currentUserId(), id))
  );
  (await db.prepare("DELETE FROM insurance_policies WHERE id = ? AND user_id = ?").run(id, currentUserId()));
  return { ok: true, mode: "deleted" as const, paymentsUnlinked: linked.count };
}

/**
 * Take every premium that has fallen due, from the account the policy is set to come out of.
 *
 * Deliberately timid, in the same three ways the AutoPay run is, and for the same reasons:
 * it pays only what the account covers at the moment it runs, it never back-dates, and it
 * leaves alone any period already recorded by hand. A premium is a larger single amount than a
 * subscription -- a yearly policy takes a year at once -- so "the balance did not cover it" is
 * a more ordinary outcome here, and it is reported as a visible skip rather than passed over.
 */
export async function catchUpInsuranceDebits(today = currentIsoDate()) {
  const rows = asRecords<InsurancePolicyRow>(
    (await db
      .prepare(`SELECT ${INSURANCE_COLUMNS} FROM insurance_policies WHERE user_id = ? AND account_id IS NOT NULL`)
      .all(currentUserId()))
  );

  let paid = 0;
  const skipped: Array<{ id: string; dueDate: string; reason: "short" | "archived" }> = [];
  for (const row of rows) {
    const plan = insurancePlan(row);
    const from = row.debited_through ?? previousDay(laterOf(row.start_date, today));
    const due = scheduledDueDates(plan, from, today);
    if (!due.length) continue;

    const fundingAccount = await getAccountRow(row.account_id as string);
    if (!fundingAccount || fundingAccount.is_archived) {
      skipped.push({ id: row.id, dueDate: due[0], reason: "archived" });
      continue;
    }

    /* Already-paid periods, keyed by month. One premium falls in any given month whatever the
       cadence, so the month is enough to tell "already entered by hand" from "due again". */
    const paidMonths = new Set(
      asRecords<{ month: string }>(
        (await db
          .prepare(
            `SELECT DISTINCT substr(t.date, 1, 7) AS month
             FROM insurance_payments ip JOIN transactions t ON t.id = ip.transaction_id AND t.user_id = ip.user_id
             WHERE ip.policy_id = ? AND ip.user_id = ?`
          )
          .all(row.id, currentUserId()))
      ).map((item) => item.month)
    );

    let through = row.debited_through;
    for (const date of due) {
      if (paidMonths.has(date.slice(0, 7))) {
        through = date;
        continue;
      }
      const account = await mapAccountWithBalance(await requireAccount(row.account_id as string));
      const room = roomToPay(account);
      if (room < row.premium_paise) {
        skipped.push({ id: row.id, dueDate: date, reason: "short" });
        break;
      }
      // Claimed before it is paid, for the reason given in catchUpAutopayDebits.
      const claimed = await transaction(async () => {
        const claim = await db
          .prepare(
            `UPDATE insurance_policies SET debited_through = ?, updated_at = CURRENT_TIMESTAMP
             WHERE id = ? AND user_id = ? AND (debited_through IS NULL OR debited_through < ?)`
          )
          .run(date, row.id, currentUserId(), date);
        if (Number(claim.changes) === 0) return false;
        const transactionId = await insertValidatedTransaction(
          createTransactionSchema.parse({
            date,
            accountId: row.account_id,
            method: account.type === "credit_card" ? "credit_card" : "bank_transfer",
            merchant: row.name,
            subcategoryId: INSURANCE_SUBCATEGORY_ID,
            amountPaise: row.premium_paise,
            direction: "outflow",
            kind: "expense"
          })
        );
        if (!transactionId) throw badRequest("The premium could not be recorded.");
        (await db
          .prepare("INSERT INTO insurance_payments (id, user_id, policy_id, transaction_id) VALUES (?, ?, ?, ?)")
          .run(randomUUID(), currentUserId(), row.id, transactionId));
        return true;
      });
      if (!claimed) break;
      through = date;
      paid += 1;
    }
    if (through && through !== row.debited_through) {
      (await db
        .prepare(
          `UPDATE insurance_policies SET debited_through = ?
           WHERE id = ? AND user_id = ? AND (debited_through IS NULL OR debited_through < ?)`
        )
        .run(through, row.id, currentUserId(), through));
    }
  }
  return { paid, skipped };
}

type InvestmentRow = {
  id: string;
  type: InvestmentType;
  name: string;
  invested_paise: number;
  current_value_paise: number;
  shares: number | null;
  purchase_date: string | null;
  note: string | null;
  created_at: string;
  updated_at: string;
  custom_fields: string;
  invested_as_of: string | null;
  value_as_of: string | null;
  payout_frequency: PayoutFrequency | null;
  payout_amount_paise: number | null;
  payout_day: number | null;
  payout_account_id: string | null;
  payout_through: string | null;
  payout_end_date: string | null;
  payout_from: string | null;
  sip_amount_paise: number | null;
  sip_day: number | null;
  sip_account_id: string | null;
  sip_through: string | null;
  sip_paused_from: string | null;
  sip_paused_until: string | null;
  sip_earlier_pauses: string | null;
  subcategory_id: string | null;
  quantity_as_of: string | null;
  purity: GoldPurity | null;
  unit_price_paise: number | null;
  price_as_of: string | null;
};

export type InvestmentSummary = {
  id: string;
  type: InvestmentType;
  /** The Investment SubType naming a kind of its own (Silver). Empty for a built-in kind. */
  subcategoryId: string | null;
  /** The kind's name: the built-in type's label, or the SubType's for a kind of its own. */
  typeLabel: string;
  icon: string;
  color: string;
  name: string;
  investedPaise: number;
  currentValuePaise: number;
  gainPaise: number;
  gainPercent: number;
  /** The figures as last typed in, before any SIPs logged since. */
  enteredInvestedPaise: number;
  enteredCurrentValuePaise: number;
  investedAsOf: string;
  valueAsOf: string;
  /** Linked SIPs dated after the entered Invested figure, already included in investedPaise. */
  sipsSinceCount: number;
  sipsSincePaise: number;
  /** The units as last typed in (grams for gold, shares for stocks), before payments since. */
  shares: number | null;
  /** Gold and stocks: the units held now, the typed figure plus what linked payments bought since. */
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
  sipPausedFrom: string | null;
  sipPausedUntil: string | null;
  nextSipDate: string | null;
  /** What it has credited so far, and when the next credit falls due. */
  payoutCreditedPaise: number;
  payoutCreditCount: number;
  nextPayoutDate: string | null;
  /**
   * What this holding adds to net worth, which is not always what it is worth.
   *
   * A paying holding's value includes credits that are already sitting in a bank account, and
   * net worth counts that bank. Counting the credits again here would add the same money twice,
   * so only the principal still with the scheme is counted.
   */
  netWorthValuePaise: number;
  createdAt: string;
  updatedAt: string;  /** Fields the person added themselves, in the order they added them. */
  customFields: CustomField[];
};

const INVESTMENT_COLUMNS =
  "id, type, name, invested_paise, current_value_paise, shares, purchase_date, note, created_at, updated_at, " +
  "invested_as_of, value_as_of, payout_frequency, payout_amount_paise, payout_day, payout_account_id, " +
  "payout_through, payout_end_date, payout_from, sip_amount_paise, sip_day, sip_account_id, sip_through, " +
  "sip_paused_from, sip_paused_until, sip_earlier_pauses, subcategory_id, " +
  "quantity_as_of, purity, unit_price_paise, price_as_of, custom_fields";

export async function listInvestments(): Promise<InvestmentSummary[]> {
  const rows = asRecords<InvestmentRow>(
    (await db
      .prepare(
        `SELECT ${INVESTMENT_COLUMNS}
         FROM investments
         WHERE user_id = ?
         ORDER BY created_at, id`
      )
      .all(currentUserId()))
  );
  const prices = await getGoldPrices();
  return Promise.all(rows.map((row) => mapInvestment(row, prices)));
}

export type GoldPrice = { pricePaise: number; asOf: string };
export type GoldPrices = Record<GoldPurity, GoldPrice | null>;

/** The household's price for a gram of 24K, 22K and 18K gold, as last set. Any may be unset. */
export async function getGoldPrices(): Promise<GoldPrices> {
  const rows = asRecords<{ key: string; value: string }>(
    await db
      .prepare("SELECT key, value FROM user_settings WHERE user_id = ? AND key IN ('gold_price_24k', 'gold_price_22k', 'gold_price_18k')")
      .all(currentUserId())
  );
  const read = (key: string): GoldPrice | null => {
    const raw = rows.find((row) => row.key === key)?.value;
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw) as Partial<GoldPrice>;
      return Number.isInteger(parsed.pricePaise) && (parsed.pricePaise as number) > 0 && typeof parsed.asOf === "string"
        ? { pricePaise: parsed.pricePaise as number, asOf: parsed.asOf }
        : null;
    } catch {
      return null;
    }
  };
  return { "24k": read("gold_price_24k"), "22k": read("gold_price_22k"), "18k": read("gold_price_18k") };
}

/** Sets a gold price as of today. The same price again leaves its day alone. */
async function setGoldPrice(purity: GoldPurity, pricePaise: number) {
  const current = (await getGoldPrices())[purity];
  if (current?.pricePaise === pricePaise) return;
  (await db.prepare(
    `INSERT INTO user_settings (user_id, key, value)
     VALUES (?, ?, ?)
     ON CONFLICT(user_id, key) DO UPDATE SET value = excluded.value`
  ).run(currentUserId(), `gold_price_${purity}`, JSON.stringify({ pricePaise, asOf: currentIsoDate() })));
}

/**
 * New prices from the Investments page. A gold price revalues every holding of its purity at
 * once, because they are all valued at it; a stock's price is that stock's alone.
 */
export async function updateInvestmentPrices(input: UpdateInvestmentPricesInput) {
  const parsed = updateInvestmentPricesSchema.parse(input);
  const today = currentIsoDate();
  await transaction(async () => {
    for (const { id: purity } of GOLD_PURITIES) {
      const price = parsed.gold?.[purity];
      if (price) await setGoldPrice(purity, price);
    }
    for (const item of parsed.stocks ?? []) {
      const row = await requireInvestmentRow(item.investmentId);
      if (row.type !== "stocks") {
        throw badRequest(`${row.name} is not a stock, so it has no price per share.`);
      }
      if (row.unit_price_paise === item.pricePaise) continue;
      (await db.prepare(
        `UPDATE investments SET unit_price_paise = ?, price_as_of = ?, updated_at = CURRENT_TIMESTAMP
         WHERE id = ? AND user_id = ?`
      ).run(item.pricePaise, today, row.id, currentUserId()));
    }
  });
  return { goldPrices: await getGoldPrices(), investments: await listInvestments() };
}

/**
 * A gold or stock holding has to say how many grams or shares it holds, gold has to be 24K, 22K
 * or 18K, and there has to be a price to value it at: the stock's own, or the household's for that
 * purity of gold. Checked on the holding as it will be saved, so an edit that only renames an old
 * holding still has to supply what it was never asked for.
 */
async function requireUnitsAndPrice(holding: {
  type: InvestmentType;
  shares: number | null;
  purity: GoldPurity | null;
  unitPricePaise: number | null;
}) {
  if (!isPricedInvestmentType(holding.type)) return;
  const unit = holding.type === "gold" ? "grams" : "shares";
  if (!(typeof holding.shares === "number" && holding.shares > 0)) {
    throw badRequest(`Enter how many ${unit} this holding has.`);
  }
  if (holding.type === "gold") {
    if (!holding.purity) throw badRequest("Choose whether this gold is 24K, 22K or 18K.");
    if (!(await getGoldPrices())[holding.purity]) {
      throw badRequest(`Enter today's price for a gram of ${holding.purity.toUpperCase()} gold.`);
    }
  } else if (!holding.unitPricePaise) {
    throw badRequest("Enter the price of one share.");
  }
}

/**
 * The kind a holding is filed under, from the type and SubType the form sent.
 *
 * A SubType standing for a built-in kind sets that type -- "Fixed Deposit" made by hand is still a
 * fixed deposit. Any other Investment SubType is a kind of its own, stored as "other" with the
 * SubType beside it.
 */
async function holdingKind(type: InvestmentType, subcategoryId: string | undefined) {
  if (!subcategoryId) return { type, subcategoryId: null as string | null };
  const subcategory = await requireInvestmentSubcategory(subcategoryId);
  const builtIn = builtInInvestmentType(subcategory);
  return builtIn ? { type: builtIn as InvestmentType, subcategoryId: null } : { type: "other" as InvestmentType, subcategoryId: subcategory.id };
}

/** A SubType under a Type that behaves as Investment: the only ones that name a kind of holding. */
async function requireInvestmentSubcategory(id: string) {
  const subcategory = await getSubcategoryRow(id);
  if (!subcategory) {
    throw badRequest("That kind of investment does not exist.");
  }
  const type = await getCategoryTypeRow(subcategory.type_id);
  if (type?.behavior !== "investment") {
    throw badRequest("A kind of investment has to be a SubType under Investment.");
  }
  return subcategory;
}

export async function createInvestment(input: CreateInvestmentInput): Promise<InvestmentSummary> {
  const parsed = createInvestmentSchema.parse(input);
  const kind = await holdingKind(parsed.type, parsed.subcategoryId);
  if (kind.type === "other" && !kind.subcategoryId) {
    throw badRequest("Choose what kind of investment this is, or add a new kind.");
  }
  parsed.type = kind.type;
  if (parsed.payoutAccountId) {
    await requirePayoutAccount(parsed.payoutAccountId);
  }
  /* A gold price typed in the form is the household's price for that purity from today. */
  if (parsed.type === "gold" && parsed.purity && parsed.unitPricePaise) {
    await setGoldPrice(parsed.purity, parsed.unitPricePaise);
  }
  const priced = isPricedInvestmentType(parsed.type);
  await requireUnitsAndPrice({
    type: parsed.type,
    shares: parsed.shares ?? null,
    purity: parsed.purity ?? null,
    unitPricePaise: parsed.unitPricePaise ?? null
  });
  const id = randomUUID();
  const startDate = parsed.purchaseDate ?? currentIsoDate();
  (await db.prepare(
    `INSERT INTO investments
       (id, type, name, invested_paise, current_value_paise, shares, purchase_date, note, invested_as_of,
        value_as_of, payout_frequency, payout_amount_paise, payout_day, payout_account_id, payout_through,
        payout_end_date, payout_from, sip_amount_paise, sip_day, sip_account_id, sip_through, subcategory_id,
        quantity_as_of, purity, unit_price_paise, price_as_of, user_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    parsed.type,
    parsed.name,
    parsed.investedPaise,
    // A paying holding's value is its principal plus what it has paid back, so the stored figure
    // is the principal and the rest is read from the credits themselves.
    isPayoutInvestmentType(parsed.type)
      ? parsed.investedPaise
      : (parsed.currentValuePaise ??
        // A gold or stock holding is worth its units at a price, worked out each time it is read.
        // What is stored is that figure today, for anything that reads the column itself.
        (priced ? await pricedValueToday(parsed.type, parsed.shares ?? 0, parsed.purity, parsed.unitPricePaise) : 0)),
    parsed.shares ?? null,
    parsed.purchaseDate ?? null,
    parsed.note ?? null,
    // The figures are as they stand before any instalment this fund takes. A SIP taken today is
    // money that left the bank after they were entered, so it has to count on top of them rather
    // than be assumed to be inside them.
    parsed.sipAmountPaise ? previousDay(currentIsoDate()) : currentIsoDate(),
    parsed.sipAmountPaise ? previousDay(currentIsoDate()) : currentIsoDate(),
    parsed.payoutFrequency ?? null,
    parsed.payoutAmountPaise ?? null,
    parsed.payoutDay ?? null,
    parsed.payoutAccountId ?? null,
    // Counted from today, not from the day the money went in. A scheme entered years after it
    // started would otherwise be credited for every month since, and those are records of money
    // nobody watched arrive: the app would be inventing a history rather than keeping one. Only
    // what falls due from here on is written. A holding whose first payment is still ahead counts
    // from its own start, which is later.
    parsed.payoutFrequency ? laterOf(startDate, currentIsoDate()) : null,
    parsed.payoutEndDate ?? null,
    parsed.payoutFrequency && !isPayoutInvestmentType(parsed.type) ? (parsed.payoutFrom ?? null) : null,
    parsed.sipAmountPaise ?? null,
    parsed.sipDay ?? null,
    parsed.sipAccountId ?? null,
    // From the day before the first instalment it may pay, so today's goes out today while a
    // fund entered years after its SIP began is not charged for every month since -- out of an
    // account that never saw that money leave.
    parsed.sipAmountPaise
      ? previousDay(laterOf(parsed.purchaseDate ?? currentIsoDate(), currentIsoDate()))
      : null,
    kind.subcategoryId,
    // The units are counted as of today, like the money: a payment dated after it adds on top.
    priced ? currentIsoDate() : null,
    parsed.type === "gold" ? parsed.purity ?? null : null,
    parsed.type === "stocks" ? parsed.unitPricePaise ?? null : null,
    parsed.type === "stocks" && parsed.unitPricePaise ? currentIsoDate() : null,
    currentUserId()
  ));
  if (parsed.payoutFrequency) {
    await catchUpPayoutCredits();
  }
  if (parsed.sipAmountPaise) {
    await requireDebitAccount(parsed.sipAccountId as string);
    await catchUpSipInstalments();
  }
  await saveCustomFields("investments", id, parsed.customFields);
  return requireInvestmentSummary(id);
}

/** A credit lands in a real bank account; a card has an outstanding and cannot receive one. */
async function requirePayoutAccount(id: string) {
  const account = await requireAccount(id);
  if (account.type !== "bank") {
    throw badRequest("Money credited by a holding has to land in a bank account.");
  }
  return account;
}

export async function updateInvestment(id: string, input: UpdateInvestmentInput): Promise<InvestmentSummary> {
  const existing = await requireInvestmentRow(id);
  const current = await mapInvestment(await existing);
  const patch = updateInvestmentSchema.parse(input);
  /* The form shows the units held now, payments since included, the way it shows the money. A
     changed figure is the new count as of today; the same figure keeps its day and its payments. */
  const sharesGiven = Object.prototype.hasOwnProperty.call(patch, "shares") && patch.shares !== undefined;
  const shownQuantity = current.quantity ?? current.shares;
  const quantityChanged = sharesGiven && patch.shares !== shownQuantity;
  // The edit form shows figures that already include SIPs logged since they were entered. A
  // changed figure becomes the new base as of today; an unchanged one keeps its base and SIPs.
  const investedChanged = patch.investedPaise !== undefined && patch.investedPaise !==(await  current).investedPaise;
  const valueChanged = patch.currentValuePaise !== undefined && patch.currentValuePaise !==(await  current).currentValuePaise;
  const today = currentIsoDate();
  /* A new SubType names the kind afresh. A built-in type on its own leaves any kind behind; "other"
     on its own keeps the kind the holding already had. */
  const kind = patch.subcategoryId
    ? await holdingKind(patch.type ?? existing.type, patch.subcategoryId)
    : {
        type: patch.type ?? existing.type,
        subcategoryId: (patch.type ?? existing.type) === "other" ? existing.subcategory_id : null
      };
  const merged = {
    type: kind.type,
    name: patch.name ??(await existing).name,
    investedPaise: investedChanged ? (patch.investedPaise as number) :(await existing).invested_paise,
    currentValuePaise: valueChanged ? (patch.currentValuePaise as number) :(await existing).current_value_paise,
    investedAsOf: investedChanged ? today :(await existing).invested_as_of,
    valueAsOf: valueChanged ? today :(await existing).value_as_of,
    shares: quantityChanged ? (patch.shares ?? null) : existing.shares,
    quantityAsOf: quantityChanged ? today : existing.quantity_as_of,
    purchaseDate: patched(patch, "purchaseDate",(await existing).purchase_date),
    note: patched(patch, "note",(await existing).note),
    payoutFrequency: patched(patch, "payoutFrequency",(await existing).payout_frequency),
    payoutAmountPaise: patched(patch, "payoutAmountPaise",(await existing).payout_amount_paise),
    payoutDay: patched(patch, "payoutDay",(await existing).payout_day),
    payoutAccountId: patched(patch, "payoutAccountId",(await existing).payout_account_id),
    payoutEndDate: patched(patch, "payoutEndDate",(await existing).payout_end_date),
    payoutFrom: patched(patch, "payoutFrom", existing.payout_from),
    sipAmountPaise: patched(patch, "sipAmountPaise",(await existing).sip_amount_paise),
    sipDay: patched(patch, "sipDay",(await existing).sip_day),
    sipAccountId: patched(patch, "sipAccountId",(await existing).sip_account_id)
  };
  if (patch.pause && !merged.sipAmountPaise) throw badRequest("This fund has no SIP to pause.");
  const pause = merged.sipAmountPaise ? changedPause(sipPause(existing), patch.pause) : { pausedFrom: null, pausedUntil: null };
  if (patch.payoutAccountId) {
    await requirePayoutAccount(patch.payoutAccountId);
  }
  if (merged.payoutFrequency && !(merged.payoutAmountPaise && merged.payoutDay && merged.payoutAccountId)) {
    throw badRequest("An income from this holding needs its amount, its day and the bank it is credited to.");
  }

  /* Purity and price belong to gold and to stocks; a holding moved to another kind drops them. */
  const purity = merged.type === "gold" ? (patch.purity ?? existing.purity) : null;
  const priceChanged =
    merged.type === "stocks" && patch.unitPricePaise != null && patch.unitPricePaise !== existing.unit_price_paise;
  const unitPricePaise = merged.type === "stocks" ? (priceChanged ? patch.unitPricePaise ?? null : existing.unit_price_paise) : null;
  const priceAsOf = merged.type === "stocks" ? (priceChanged ? today : existing.price_as_of) : null;
  if (merged.type === "gold" && purity && patch.unitPricePaise) {
    await setGoldPrice(purity, patch.unitPricePaise);
  }
  if (isPricedInvestmentType(merged.type)) {
    // An old holding that never had a count of units is asked for one, and counts from today.
    await requireUnitsAndPrice({ type: merged.type, shares: merged.shares, purity, unitPricePaise });
    if (!merged.quantityAsOf) merged.quantityAsOf = today;
  } else {
    merged.quantityAsOf = null;
  }
  (await db.prepare(
    `UPDATE investments
     SET type = ?, name = ?, invested_paise = ?, current_value_paise = ?, shares = ?, purchase_date = ?, note = ?,
         invested_as_of = ?, value_as_of = ?, payout_frequency = ?, payout_amount_paise = ?, payout_day = ?,
         payout_account_id = ?, payout_end_date = ?, payout_from = ?, sip_amount_paise = ?, sip_day = ?,
         sip_account_id = ?, sip_through = ?, sip_paused_from = ?, sip_paused_until = ?, sip_earlier_pauses = ?, subcategory_id = ?, quantity_as_of = ?, purity = ?,
         unit_price_paise = ?, price_as_of = ?, updated_at = CURRENT_TIMESTAMP
     WHERE id = ? AND user_id = ?`
  ).run(
    merged.type,
    merged.name,
    merged.investedPaise,
    merged.currentValuePaise,
    merged.shares,
    merged.purchaseDate,
    merged.note,
    merged.investedAsOf,
    merged.valueAsOf,
    merged.payoutFrequency,
    merged.payoutAmountPaise,
    merged.payoutDay,
    merged.payoutAccountId,
    merged.payoutEndDate,
    merged.payoutFrequency && !isPayoutInvestmentType(merged.type) ? merged.payoutFrom : null,
    merged.sipAmountPaise,
    merged.sipDay,
    merged.sipAccountId,
    // A schedule attached today starts today, not at the fund's first month -- and a schedule
    // taken away loses its marker, so attaching one again later does not backfill the gap.
    merged.sipAmountPaise
      ?(await existing).sip_through ??
        previousDay(laterOf(merged.purchaseDate ?? currentIsoDate(), currentIsoDate()))
      : null,
    pause.pausedFrom,
    pause.pausedUntil,
    storedPauses(pause),
    kind.subcategoryId,
    merged.quantityAsOf,
    purity,
    unitPricePaise,
    priceAsOf,
    id,
    currentUserId()
  ));
  if (merged.sipAmountPaise && merged.sipAccountId) {
    await catchUpSipInstalments();
  }
  /* Switched on today, it counts from today: a flat bought in 2015 is not credited ten years of
     rent nobody watched arrive. Switched off, it forgets how far it got, so switching it on again
     later starts afresh rather than filling the gap. Left on, the marker is not touched at all --
     a catch-up may have moved it since this edit read it, and writing back the older day would
     pay that credit twice. */
  const switchedOn = existing.payout_frequency === null && Boolean(merged.payoutFrequency);
  const switchedOff = existing.payout_frequency !== null && !merged.payoutFrequency;
  if (switchedOn || switchedOff) {
    await db
      .prepare("UPDATE investments SET payout_through = ? WHERE id = ? AND user_id = ?")
      .run(switchedOn ? laterOf(merged.purchaseDate ?? today, today) : null, id, currentUserId());
  }
  if (merged.payoutFrequency) {
    await catchUpPayoutCredits();
  }
  await saveCustomFields("investments", id, patch.customFields);
  return requireInvestmentSummary(id);
}

export async function deleteInvestment(id: string) {
  /*
   * Only the holding goes. The interest a paying holding credited into the bank really arrived
   * there, so it stays in Transactions and in the balance: a deposit is usually removed once it
   * has matured, and taking its past interest with it would leave the bank's history no longer
   * matching its statement. Each credit keeps the holding's name as its merchant, so it still
   * says where it came from; only the link to the holding (investment_payments) goes, by cascade.
   * A SIP payment was always the owner's own record and stays for the same reason.
   */
  const changed = Number(
    (await db.prepare("DELETE FROM investments WHERE id = ? AND user_id = ?").run(id, currentUserId())).changes
  );
  if (changed === 0) {
    throw notFound("Investment not found.");
  }
  return { ok: true };
}

async function requireInvestmentRow(id: string) {
  const row = asRecord<InvestmentRow | undefined>(
    (await db
      .prepare(
        `SELECT ${INVESTMENT_COLUMNS}
         FROM investments
         WHERE id = ? AND user_id = ?`
      )
      .get(id, currentUserId()))
  );
  if (!row) {
    throw notFound("Investment not found.");
  }
  return row;
}

async function requireInvestmentSummary(id: string) {
  return mapInvestment(await requireInvestmentRow(id));
}

/** Units at today's price, in paise: what a new gold or stock holding is worth as it is added. */
async function pricedValueToday(
  type: InvestmentType,
  units: number,
  purity: GoldPurity | undefined,
  unitPricePaise: number | undefined
) {
  const price = type === "gold" ? (purity ? (await getGoldPrices())[purity]?.pricePaise : undefined) : unitPricePaise;
  return price ? Math.round(units * price) : 0;
}

/** Units to a milligram, so sums of grams do not drift into 12.299999999. */
function roundUnits(value: number) {
  return Math.round(value * 1000) / 1000;
}

/** The grams or shares linked payments bought after `afterDate`. */
async function linkedQuantityAfter(investmentId: string, afterDate: string) {
  const row = asRecord<{ total: number | string | null }>(
    await db
      .prepare(
        `SELECT COALESCE(SUM(ip.quantity), 0) AS total
         FROM investment_payments ip JOIN transactions t ON t.id = ip.transaction_id AND t.user_id = ip.user_id
         WHERE ip.investment_id = ? AND ip.user_id = ? AND t.direction = 'outflow' AND t.date > ?`
      )
      .get(investmentId, currentUserId(), afterDate)
  );
  return Number(row?.total ?? 0);
}

async function linkedSipsAfter(investmentId: string, afterDate: string) {
  return asRecord<{ count: number; total: number }>(
    (await db
      .prepare(
        `SELECT COUNT(*) AS count, COALESCE(SUM(t.amount_paise), 0) AS total
         FROM investment_payments ip JOIN transactions t ON t.id = ip.transaction_id AND t.user_id = ip.user_id
         WHERE ip.investment_id = ? AND ip.user_id = ? AND t.direction = 'outflow' AND t.date > ?`
      )
      .get(investmentId, currentUserId(), afterDate))
  );
}

/**
 * Whether this holding is one that pays money back, and so derives its own value.
 *
 * The schedule has to be there, not just the type. Fixed deposits and bonds existed in this
 * application before they could pay out, and those holdings carry a current value their owner
 * typed in: reading them as paying holdings would quietly replace that figure with the principal
 * and wipe the gain along with it. A holding with no schedule keeps what it was given.
 */
function isPayoutInvestment(row: InvestmentRow) {
  return isPayoutInvestmentType(row.type) && row.payout_frequency !== null;
}

/**
 * Whether this holding is paid an income on a schedule: a post office scheme, a deposit or a bond
 * always, and any other holding the owner switched it on for -- a flat's rent, a stock's dividend.
 * Only the first three are worth their principal plus what they pay (isPayoutInvestment); for the
 * rest the income is money received and the holding is worth what it was worth.
 */
function paysIncome(row: InvestmentRow) {
  return row.payout_frequency !== null;
}

/** The day the money went in, which is where a payout schedule counts from. */
function payoutStartDate(row: InvestmentRow) {
  return row.purchase_date ?? localIsoDateFromSqliteTimestamp(row.created_at);
}

/**
 * The dates this holding credits money on, after `afterDate` and up to and including `through`.
 *
 * The schedule is anchored to the chosen day in the month the money went in, and the first credit
 * falls one whole period after that anchor -- a scheme does not pay interest for a month it has
 * not held the money. February gets the 28th where the 30th was asked for, and so does any other
 * short month, because the day is clamped to the month it lands in rather than rolling over.
 */
/**
 * Where a schedule's periods are counted from. A deposit starts in the month the money went in and
 * pays one period later. An income on anything else is given a day it pays, and that day is itself
 * a pay day, so its own period is the first.
 */
function payoutAnchor(row: InvestmentRow, day: number) {
  const fixed = row.payout_from && !isPayoutInvestmentType(row.type) ? row.payout_from : null;
  const month = (fixed ?? payoutStartDate(row)).slice(0, 7);
  return { anchor: addMonthsToIsoDate(`${month}-${String(day).padStart(2, "0")}`, 0), first: fixed ? 0 : 1 };
}

function payoutDueDates(row: InvestmentRow, afterDate: string, through: string) {
  const months = payoutMonths(row.payout_frequency ?? "");
  if (!months || !row.payout_day) {
    return [];
  }
  // The end date is the final day it pays, the way a deposit's last interest lands on the day it
  // matures. A credit falling on it is paid; nothing is credited after it.
  const last = row.payout_end_date && row.payout_end_date < through ? row.payout_end_date : through;
  const { anchor, first } = payoutAnchor(row, row.payout_day);
  const dates: string[] = [];
  // A bound rather than a while: a corrupt date could otherwise spin here forever. 1,200 periods
  // is a hundred years of monthly credits, which no scheme outlives.
  for (let period = first; period <= 1200; period += 1) {
    const due = addMonthsToIsoDate(anchor, period * months);
    if (due > last) break;
    if (due > afterDate) dates.push(due);
  }
  return dates;
}

/** The next credit still to come, for the holding to show. */
function nextPayoutDueDate(row: InvestmentRow) {
  const months = payoutMonths(row.payout_frequency ?? "");
  if (!months || !row.payout_day) {
    return null;
  }
  const { anchor, first } = payoutAnchor(row, row.payout_day);
  const today = currentIsoDate();
  for (let period = first; period <= 1200; period += 1) {
    const due = addMonthsToIsoDate(anchor, period * months);
    if (row.payout_end_date && due > row.payout_end_date) return null;
    if (due > today) return due;
  }
  return null;
}

const STOCKS_INCOME_SUBCATEGORY_ID = "sub_income_stocks";
const FUNDS_INCOME_SUBCATEGORY_ID = "sub_income_mutual_funds";

/** What this holding has actually paid back: its linked credits, which are inflows. */
async function payoutCreditsFor(row: InvestmentRow) {
  if (!isPayoutInvestmentType(row.type)) {
    /* Any other holding's income is the credits filed as income against it, counted even after
       the schedule is switched off: money that arrived stays received. A sale recorded against
       the holding is an inflow too, but it is not income, so it is not counted here. */
    return asRecord<{ count: number; total: number }>(
      (await db
        .prepare(
          `SELECT COUNT(*) AS count, COALESCE(SUM(t.amount_paise), 0) AS total
           FROM investment_payments ip JOIN transactions t ON t.id = ip.transaction_id AND t.user_id = ip.user_id
           WHERE ip.investment_id = ? AND ip.user_id = ? AND t.direction = 'inflow' AND t.kind = 'income'`
        )
        .get(row.id, currentUserId()))
    );
  }
  if (!isPayoutInvestment(row)) {
    return { count: 0, total: 0 };
  }
  return asRecord<{ count: number; total: number }>(
    (await db
      .prepare(
        `SELECT COUNT(*) AS count, COALESCE(SUM(t.amount_paise), 0) AS total
         FROM investment_payments ip JOIN transactions t ON t.id = ip.transaction_id AND t.user_id = ip.user_id
         WHERE ip.investment_id = ? AND ip.user_id = ? AND t.direction = 'inflow'`
      )
      .get(row.id, currentUserId()))
  );
}

/**
 * Write out every credit that has fallen due since this was last done.
 *
 * This is the one place in the application that records a transaction nobody asked it to, which
 * is the point: the money arrives in the bank whether or not anyone opens the app. Two things
 * keep that honest. Nothing is ever dated in the future, so the figures only ever describe money
 * that has really been paid. And the holding remembers how far it has been written out, rather
 * than looking for gaps -- so a credit the owner deletes stays deleted instead of reappearing the
 * next time the app is opened.
 */
export async function catchUpPayoutCredits(today = currentIsoDate()) {
  const rows = asRecords<InvestmentRow>(
    (await db
      .prepare(
        `SELECT ${INVESTMENT_COLUMNS} FROM investments
         WHERE user_id = ? AND payout_frequency IS NOT NULL
         ORDER BY created_at, id`
      )
      .all(currentUserId()))
  );

  let created = 0;
  for (const row of rows) {
    if (!row.payout_account_id || !row.payout_amount_paise) continue;
    const from = row.payout_through ?? payoutStartDate(row);
    const due = payoutDueDates(row, from, today);
    if (!due.length) continue;

    /*
     * Other income, which is what the owner asked for: a payout from a bond or a post office
     * scheme is income that arrives without anyone touching it, and it should arrive filed
     * rather than waiting to be categorised by hand.
     *
     * A shipped SubType can be deleted, so Interest is the fallback and no category at all is
     * the last resort -- the credit is worth recording either way.
     */
    /* A dividend from shares or a fund's payout goes to the income SubType of that name, which has
       been in the seeded list all along; anything else -- rent included, which has no income
       SubType of its own -- is Other income too. */
    const ownSubType =
      row.type === "stocks" ? STOCKS_INCOME_SUBCATEGORY_ID : row.type === "mutual_funds" ? FUNDS_INCOME_SUBCATEGORY_ID : null;
    const filedUnder =
      (ownSubType ? await getSubcategoryRow(ownSubType) : undefined) ??
      (await getSubcategoryRow(OTHER_INCOME_SUBCATEGORY_ID)) ??
      (await getSubcategoryRow(INTEREST_SUBCATEGORY_ID));
    await transaction(async () => {
      for (const date of due) {
        // Claimed before it is credited, for the reason given in catchUpAutopayDebits.
        const claim = await db
          .prepare(
            `UPDATE investments SET payout_through = ?, updated_at = CURRENT_TIMESTAMP
             WHERE id = ? AND user_id = ? AND (payout_through IS NULL OR payout_through < ?)`
          )
          .run(date, row.id, currentUserId(), date);
        if (Number(claim.changes) === 0) return;
        const transactionId = await insertValidatedTransaction(
          createTransactionSchema.parse({
            date,
            accountId: row.payout_account_id,
            method: "bank_transfer",
            merchant: row.name,
            typeId: INCOME_TYPE_ID,
            subcategoryId: filedUnder?.id,
            amountPaise: row.payout_amount_paise,
            direction: "inflow",
            kind: "income"
          })
        );
        (await db.prepare(
          `INSERT INTO investment_payments (id, investment_id, transaction_id, user_id) VALUES (?, ?, ?, ?)`
        ).run(randomUUID(), row.id, transactionId, currentUserId()));
        created += 1;
      }
    });
  }
  return { created };
}

/** The days a fund's instalment goes out on, after `afterDate` and up to `through`, less those a pause skipped. */
function sipDueDates(row: InvestmentRow, afterDate: string, through: string) {
  if (!row.sip_day || !row.sip_amount_paise) {
    return [];
  }
  const start = row.purchase_date ?? localIsoDateFromSqliteTimestamp(row.created_at);
  const anchor = addMonthsToIsoDate(`${start.slice(0, 7)}-${String(row.sip_day).padStart(2, "0")}`, 0);
  const dates: string[] = [];
  for (let month = 0; month <= 1200; month += 1) {
    const due = addMonthsToIsoDate(anchor, month);
    if (due > through) break;
    if (due > afterDate && !pausedOn(due, sipPause(row))) dates.push(due);
  }
  return dates;
}

/** The next instalment still to come, for the fund to show. A paused one has none until it starts again. */
function nextSipDueDate(row: InvestmentRow) {
  if (!row.sip_day || !row.sip_amount_paise) {
    return null;
  }
  const start = row.purchase_date ?? localIsoDateFromSqliteTimestamp(row.created_at);
  const anchor = addMonthsToIsoDate(`${start.slice(0, 7)}-${String(row.sip_day).padStart(2, "0")}`, 0);
  const today = currentIsoDate();
  for (let month = 0; month <= 1200; month += 1) {
    const due = addMonthsToIsoDate(anchor, month);
    if (due > today && !pausedOn(due, sipPause(row))) return due;
  }
  return null;
}

/** The oldest instalment a fund owes that its bank cannot cover, if there is one. */
async function heldBackSip(row: InvestmentRow, today: string) {
  if (!row.sip_amount_paise || !row.sip_account_id) return null;
  const due = sipDueDates(row, row.sip_through ?? today, today);
  if (!due.length) return null;
  const account = await getAccountRow(row.sip_account_id);
  if (!account) return null;
  const balance = (await mapAccountWithBalance(account)).balancePaise;
  if (balance >= row.sip_amount_paise) return null;
  return { dueDate: due[0], accountName: account.name };
}

/**
 * Put through every fund instalment that has fallen due, from the bank it comes out of.
 *
 * The same rules as an AutoPay, for the same reason: this spends money without being asked. It
 * takes only what the balance covers at the moment it runs, writes nothing it cannot afford,
 * never takes a month twice, and never back-dates -- a fund entered years after its SIP started
 * is charged from today, not from its first instalment. Each one is linked to the fund, so what
 * the fund has invested and what it is worth both rise by it, exactly as a SIP logged by hand.
 */
export async function catchUpSipInstalments(today = currentIsoDate()) {
  const rows = asRecords<InvestmentRow>(
    (await db
      .prepare(
        `SELECT ${INVESTMENT_COLUMNS} FROM investments
         WHERE user_id = ? AND sip_amount_paise IS NOT NULL AND sip_account_id IS NOT NULL
         ORDER BY created_at, id`
      )
      .all(currentUserId()))
  );

  let paid = 0;
  for (const row of rows) {
    const due = sipDueDates(row, row.sip_through ?? today, today);
    if (!due.length) continue;

    const paidMonths = new Set(
      asRecords<{ month: string }>(
        (await db
          .prepare(
            `SELECT DISTINCT substr(t.date, 1, 7) AS month
             FROM investment_payments ip JOIN transactions t ON t.id = ip.transaction_id AND t.user_id = ip.user_id
             WHERE ip.investment_id = ? AND ip.user_id = ? AND t.direction = 'outflow'`
          )
          .all(row.id, currentUserId()))
      ).map((item) => item.month)
    );

    let through = row.sip_through;
    for (const date of due) {
      if (paidMonths.has(date.slice(0, 7))) {
        through = date;
        continue;
      }
      const balance = (await mapAccountWithBalance(await requireAccount(row.sip_account_id as string))).balancePaise;
      if (balance < (row.sip_amount_paise as number)) {
        break;
      }
      // Claimed before it is paid, for the reason given in catchUpAutopayDebits. The marker used
      // to be written only after the whole loop, outside any transaction.
      const claimed = await transaction(async () => {
        const claim = await db
          .prepare(
            `UPDATE investments SET sip_through = ?, updated_at = CURRENT_TIMESTAMP
             WHERE id = ? AND user_id = ? AND (sip_through IS NULL OR sip_through < ?)`
          )
          .run(date, row.id, currentUserId(), date);
        if (Number(claim.changes) === 0) return false;
        await insertValidatedTransaction(
          createTransactionSchema.parse({
            date,
            accountId: row.sip_account_id,
            method: "bank_transfer",
            merchant: row.name,
            subcategoryId: MUTUAL_FUNDS_SUBCATEGORY_ID,
            amountPaise: row.sip_amount_paise,
            direction: "outflow",
            kind: "investment",
            investmentId: row.id
          })
        );
        return true;
      });
      if (!claimed) break;
      through = date;
      paid += 1;
    }
    if (through && through !== row.sip_through) {
      (await db
        .prepare(
          `UPDATE investments SET sip_through = ?, updated_at = CURRENT_TIMESTAMP
           WHERE id = ? AND user_id = ? AND (sip_through IS NULL OR sip_through < ?)`
        )
        .run(through, row.id, currentUserId(), through));
    }
  }
  return { paid };
}

/**
 * Invested and Current value as the user entered them, plus every linked SIP dated after the
 * day each figure was entered. A SIP on or before that day is assumed to be in the entered
 * figure already, so backfilling old SIPs never double-counts. (A SIP buys units worth what
 * was paid, so it lifts the current value by the same amount until the next value update.)
 */
async function mapInvestment(row: InvestmentRow, goldPrices?: GoldPrices): Promise<InvestmentSummary> {
  const builtIn = INVESTMENT_TYPES.find((type) => type.id === row.type) ?? INVESTMENT_TYPES[INVESTMENT_TYPES.length - 1];
  // A kind the owner named takes its name, icon and colour from its SubType, so a rename there
  // renames the group on the Investments page too.
  const kind = row.subcategory_id ? await getSubcategoryRow(row.subcategory_id) : undefined;
  const meta = kind ? { label: kind.name, icon: kind.icon, color: kind.color } : builtIn;
  const addedOn = localIsoDateFromSqliteTimestamp(row.created_at);
  const investedAsOf = row.invested_as_of ?? addedOn;
  const valueAsOf = row.value_as_of ?? addedOn;
  const sipsForInvested = await linkedSipsAfter(row.id, investedAsOf);
  const sipsForValue =await  await valueAsOf === investedAsOf ? sipsForInvested : await linkedSipsAfter(row.id, valueAsOf);
  const credits = await payoutCreditsFor(row);
  const payoutAccount = row.payout_account_id ? await getAccountRow(row.payout_account_id) : undefined;
  const sipAccount = row.sip_account_id ? await getAccountRow(row.sip_account_id) : undefined;
  const investedPaise = row.invested_paise +sipsForInvested.total;
  // A paying holding is worth the money still with the scheme plus everything it has paid back,
  // so its gain is the interest actually received rather than a figure anyone has to maintain.
  // The money is still with the scheme and the interest is in a bank account, so what this is
  // worth is what went into it. What it has paid out is reported as interest earned, which is
  // what the owner is actually looking for, and never as a gain in its value.
  /* Gold and stocks: the units held now and the price of one. Units are known only once typed in;
     an old holding with none keeps the value its owner typed, which is what it showed before. */
  const priced = isPricedInvestmentType(row.type);
  const quantity =
    priced && row.shares !== null
      ? roundUnits(row.shares + (await linkedQuantityAfter(row.id, row.quantity_as_of ?? investedAsOf)))
      : null;
  const goldPrice =
    row.type === "gold" && row.purity ? (goldPrices ?? (await getGoldPrices()))[row.purity] : null;
  const unitPricePaise = row.type === "gold" ? (goldPrice?.pricePaise ?? null) : row.type === "stocks" ? row.unit_price_paise : null;
  const priceAsOf = row.type === "gold" ? (goldPrice?.asOf ?? null) : row.type === "stocks" ? row.price_as_of : null;
  const valuedAtPrice = quantity !== null && unitPricePaise !== null;
  const currentValuePaise = isPayoutInvestment(row)
    ? investedPaise
    : valuedAtPrice
      ? Math.round((quantity as number) * (unitPricePaise as number))
      : row.current_value_paise +(await sipsForValue).total;
  const gainPaise = currentValuePaise - investedPaise;
  const gainPercent = investedPaise > 0 ? Math.round((gainPaise / investedPaise) * 100) : 0;
  return {
    id: row.id,
    type: row.type,
    subcategoryId: kind ? row.subcategory_id : null,
    typeLabel: meta.label,
    icon: meta.icon,
    color: meta.color,
    name: row.name,
    investedPaise,
    currentValuePaise,
    gainPaise,
    gainPercent,
    enteredInvestedPaise: row.invested_paise,
    enteredCurrentValuePaise: row.current_value_paise,
    investedAsOf,
    valueAsOf,
    sipsSinceCount:sipsForInvested.count,
    sipsSincePaise:sipsForInvested.total,
    shares: row.shares,
    quantity,
    quantityUnit: row.type === "gold" ? "g" : row.type === "stocks" ? "shares" : null,
    purity: row.type === "gold" ? row.purity : null,
    unitPricePaise,
    priceAsOf,
    valuedAtPrice,
    purchaseDate: row.purchase_date,
    note: row.note,
    payoutFrequency: row.payout_frequency,
    payoutAmountPaise: row.payout_amount_paise,
    payoutDay: row.payout_day,
    payoutAccountId: row.payout_account_id,
    payoutAccountName: payoutAccount?.name ?? null,
    payoutEndDate: row.payout_end_date,
    payoutFrom: row.payout_from,
    sipAmountPaise: row.sip_amount_paise,
    sipDay: row.sip_day,
    sipAccountId: row.sip_account_id,
    sipAccountName: sipAccount?.name ?? null,
    sipPausedFrom: row.sip_paused_from,
    sipPausedUntil: row.sip_paused_until,
    nextSipDate: row.sip_amount_paise ? nextSipDueDate(row) : null,
    payoutCreditedPaise: credits.total,
    payoutCreditCount: credits.count,
    nextPayoutDate: paysIncome(row) ? nextPayoutDueDate(row) : null,
    netWorthValuePaise: isPayoutInvestment(row) ? investedPaise : currentValuePaise,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    customFields: parseStoredCustomFields(row.custom_fields)
  };
}

type VacationRow = {
  id: string;
  name: string;
  start_date: string | null;
  end_date: string | null;
  budget_paise: number | null;
  note: string | null;
  is_archived: number;
  created_at: string;
  updated_at: string;
  custom_fields: string;
};

export type VacationSubtypeBreakdown = {
  subcategoryId: string;
  name: string;
  icon: string;
  color: string;
  amountPaise: number;
};

export type VacationSummary = {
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
  updatedAt: string;  /** Fields the person added themselves, in the order they added them. */
  customFields: CustomField[];
};

type VacationSpend = { total: number; count: number; breakdown: VacationSubtypeBreakdown[] };

async function vacationSpendByVacation(): Promise<Map<string, VacationSpend>> {
  const map = new Map<string, VacationSpend>();

  // Trip total and how many transactions are tagged (one row per tagged transaction).
  const totals = asRecords<{ vacation_id: string; total: number; cnt: number }>(
    (await db
      .prepare(
        // Less whatever came back. A refund tied to a purchase reduces that purchase
        // everywhere else; a trip used to be the one place that still counted the full amount.
        // And less what the others on the trip owe of a bill that was split with them.
        `SELECT ve.vacation_id AS vacation_id,
                SUM(${ownShareSql} - COALESCE((
                  SELECT SUM(r.amount_paise) FROM transactions r
                  WHERE r.linked_transaction_id = t.id
                    AND r.user_id = t.user_id
                    AND r.kind IN ('refund', 'reversal')
                ), 0)) AS total,
                COUNT(*) AS cnt
         FROM vacation_expenses ve
         JOIN transactions t ON t.id = ve.transaction_id AND t.user_id = ve.user_id
         WHERE ve.user_id = ?
         GROUP BY ve.vacation_id`
      )
      .all(currentUserId()))
  );
  for (const row of totals) {
    map.set(row.vacation_id, { total: row.total, count: row.cnt, breakdown: [] });
  }

  // Breakdown by SubType, split-aware: a split expense is attributed across its split
  // SubTypes and amounts, while a plain expense uses its own SubType. The sum of the
  // breakdown therefore equals the trip total.
  const rows = asRecords<{
    vacation_id: string;
    subcategory_id: string | null;
    name: string | null;
    icon: string | null;
    color: string | null;
    amount: number;
  }>(
    (await db
      .prepare(
        `SELECT ve.vacation_id AS vacation_id,
                COALESCE(ts.subcategory_id, t.subcategory_id) AS subcategory_id,
                sc.name AS name, sc.icon AS icon, sc.color AS color,
                SUM(COALESCE(ts.amount_paise, ${ownShareSql}) - COALESCE((
                  SELECT SUM(r.amount_paise) FROM transactions r
                  WHERE r.linked_transaction_id = t.id
                    AND r.user_id = t.user_id
                    AND r.kind IN ('refund', 'reversal')
                ), 0) * COALESCE(ts.amount_paise, t.amount_paise) / NULLIF(t.amount_paise, 0)) AS amount
         FROM vacation_expenses ve
         JOIN transactions t ON t.id = ve.transaction_id AND t.user_id = ve.user_id
         LEFT JOIN transaction_splits ts ON ts.transaction_id = t.id AND ts.user_id = t.user_id
         LEFT JOIN subcategories sc ON sc.id = COALESCE(ts.subcategory_id, t.subcategory_id)
                                   AND sc.user_id = t.user_id
         WHERE ve.user_id = ?
         GROUP BY ve.vacation_id, COALESCE(ts.subcategory_id, t.subcategory_id), sc.name, sc.icon, sc.color`
      )
      .all(currentUserId()))
  );
  for (const row of rows) {
    const entry = map.get(row.vacation_id) ?? { total: 0, count: 0, breakdown: [] };
    entry.breakdown.push({
      subcategoryId: row.subcategory_id ?? "uncategorized",
      name: row.name ?? "Uncategorized",
      icon: row.icon ?? "circle-question",
      color: row.color ?? "#64748b",
      amountPaise: row.amount
    });
    map.set(row.vacation_id, entry);
  }
  for (const entry of map.values()) {
    entry.breakdown.sort((a, b) => b.amountPaise - a.amountPaise);
  }
  return map;
}

function mapVacation(row: VacationRow, spend?: VacationSpend): VacationSummary {
  const total = spend?.total ?? 0;
  return {
    id: row.id,
    name: row.name,
    startDate: row.start_date,
    endDate: row.end_date,
    budgetPaise: row.budget_paise,
    note: row.note,
    isArchived: Boolean(row.is_archived),
    totalSpentPaise: total,
    transactionCount: spend?.count ?? 0,
    remainingPaise: row.budget_paise === null ? null : row.budget_paise - total,
    breakdown: spend?.breakdown ?? [],
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    customFields: parseStoredCustomFields(row.custom_fields)
  };
}

export async function listVacations(includeArchived = true): Promise<VacationSummary[]> {
  const rows = asRecords<VacationRow>(
    (await db
      .prepare(
        `SELECT id, name, start_date, end_date, budget_paise, note, is_archived, created_at, updated_at, custom_fields
         FROM vacations
         WHERE user_id = ?${includeArchived ? "" : " AND is_archived = 0"}
         ORDER BY created_at DESC, id`
      )
      .all(currentUserId()))
  );
  const spend = await vacationSpendByVacation();
  return rows.map((row) => mapVacation(row,spend.get(row.id)));
}

async function requireVacationRow(id: string) {
  const row = asRecord<VacationRow | undefined>(
    (await db
      .prepare(
        `SELECT id, name, start_date, end_date, budget_paise, note, is_archived, created_at, updated_at, custom_fields
         FROM vacations WHERE id = ? AND user_id = ?`
      )
      .get(id, currentUserId()))
  );
  if (!row) {
    throw notFound("Vacation not found.");
  }
  return row;
}

async function requireVacationSummary(id: string): Promise<VacationSummary> {
  return mapVacation(await requireVacationRow(id), (await vacationSpendByVacation()).get(id));
}

export async function createVacation(input: CreateVacationInput): Promise<VacationSummary> {
  const parsed = createVacationSchema.parse(input);
  if (parsed.startDate && parsed.endDate && parsed.startDate > parsed.endDate) {
    throw badRequest("Trip start date must be on or before the end date.");
  }
  const id = randomUUID();
  (await db.prepare(
    `INSERT INTO vacations (id, name, start_date, end_date, budget_paise, note, user_id)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    parsed.name,
    parsed.startDate ?? null,
    parsed.endDate ?? null,
    parsed.budgetPaise ?? null,
    parsed.note ?? null,
    currentUserId()
  ));
  await saveCustomFields("vacations", id, parsed.customFields);
  return requireVacationSummary(id);
}

export async function updateVacation(id: string, input: UpdateVacationInput): Promise<VacationSummary> {
  const existing = await requireVacationRow(id);
  const patch = updateVacationSchema.parse(input);
  const merged = {
    name: patch.name ??(await existing).name,
    startDate: Object.prototype.hasOwnProperty.call(patch, "startDate")
      ? patch.startDate || null
      :(await existing).start_date,
    endDate: Object.prototype.hasOwnProperty.call(patch, "endDate") ? patch.endDate || null :(await existing).end_date,
    budgetPaise: Object.prototype.hasOwnProperty.call(patch, "budgetPaise")
      ? patch.budgetPaise || null
      :(await existing).budget_paise,
    note: Object.prototype.hasOwnProperty.call(patch, "note") ? patch.note ?? null :(await existing).note,
    isArchived: patch.isArchived === undefined ?(await existing).is_archived : patch.isArchived ? 1 : 0
  };
  if (merged.startDate && merged.endDate && merged.startDate > merged.endDate) {
    throw badRequest("Trip start date must be on or before the end date.");
  }
  (await db.prepare(
    `UPDATE vacations
     SET name = ?, start_date = ?, end_date = ?, budget_paise = ?, note = ?, is_archived = ?,
         updated_at = CURRENT_TIMESTAMP
     WHERE id = ? AND user_id = ?`
  ).run(
    merged.name,
    merged.startDate,
    merged.endDate,
    merged.budgetPaise,
    merged.note,
    merged.isArchived,
    id,
    currentUserId()
  ));
  await saveCustomFields("vacations", id, patch.customFields);
  return requireVacationSummary(id);
}

export async function deleteVacation(id: string) {
  // Cascades only remove the expense links; the tagged transactions stay as normal expenses.
  const result = (await db.prepare("DELETE FROM vacations WHERE id = ? AND user_id = ?").run(id, currentUserId()));
  if (result.changes === 0) {
    throw notFound("Vacation not found.");
  }
  return { ok: true };
}

async function getVacationExpenseForTransaction(transactionId: string) {
  return asRecord<{ id: string; vacation_id: string; transaction_id: string } | undefined>(
    (await db
      .prepare(
        `SELECT id, vacation_id, transaction_id
         FROM vacation_expenses
         WHERE transaction_id = ? AND user_id = ?
         LIMIT 1`
      )
      .get(transactionId, currentUserId()))
  );
}

// ---------- Money lent out ----------

export type LentLoanSummary = {
  id: string;
  name: string;
  /** Everything they have had: what was lent outright and their shares of bills. */
  amountPaise: number;
  /** The part lent outright. Nought for somebody who only owes shares of bills. */
  directPaise: number;
  lentOn: string;
  repaidPaise: number;
  owedPaise: number;
  repaymentCount: number;
  lastRepaidOn: string | null;
  /** The ledger entry the app wrote when the loan was added; null when it was already recorded. */
  lendingTransactionId: string | null;
  createdAt: string;
  /** Where the total comes from, newest first: lending, shares of bills, and repayments. */
  entries: LentEntry[];
};

type LentLoanRow = {
  id: string;
  name: string;
  amount_paise: number;
  bills_paise: number | string;
  lent_on: string;
  created_at: string;
  repaid_paise: number;
  repayment_count: number;
  last_repaid_on: string | null;
  lending_transaction_id: string | null;
};

const lentLoanSelect = `
  SELECT ll.id, ll.name, ll.amount_paise, ll.lent_on, ll.created_at,
         (SELECT COALESCE(SUM(bs.amount_paise), 0) FROM bill_shares bs
           WHERE bs.lent_loan_id = ll.id AND bs.user_id = ll.user_id) AS bills_paise,
         COALESCE(SUM(CASE WHEN t.subcategory_id = '${LOAN_REPAID_SUBCATEGORY_ID}' THEN t.amount_paise ELSE 0 END), 0) AS repaid_paise,
         COUNT(CASE WHEN t.subcategory_id = '${LOAN_REPAID_SUBCATEGORY_ID}' THEN 1 END) AS repayment_count,
         MAX(CASE WHEN t.subcategory_id = '${LOAN_REPAID_SUBCATEGORY_ID}' THEN t.date END) AS last_repaid_on,
         MAX(CASE WHEN t.subcategory_id = '${LENT_SUBCATEGORY_ID}' THEN t.id END) AS lending_transaction_id
    FROM lent_loans ll
    LEFT JOIN lent_loan_transactions llt ON llt.lent_loan_id = ll.id AND llt.user_id = ll.user_id
    LEFT JOIN transactions t ON t.id = llt.transaction_id AND t.user_id = ll.user_id
   WHERE ll.user_id = ?`;

type LentLine = Omit<LentEntry, "leftPaise">;

function mapLentLoan(row: LentLoanRow, lines: LentLine[]): LentLoanSummary {
  const direct = Number(row.amount_paise);
  const amount = direct + Number(row.bills_paise);
  const repaid = Number(row.repaid_paise);
  const lent: LentLine[] = direct
    ? [{ kind: "lent", transactionId: row.lending_transaction_id, date: row.lent_on, title: null, amountPaise: direct, billPaise: null, people: null }]
    : [];
  return {
    id: row.id,
    name: row.name,
    amountPaise: amount,
    directPaise: direct,
    lentOn: row.lent_on,
    repaidPaise: repaid,
    owedPaise: Math.max(amount - repaid, 0),
    repaymentCount: Number(row.repayment_count),
    lastRepaidOn: row.last_repaid_on,
    lendingTransactionId: row.lending_transaction_id,
    createdAt: row.created_at,
    entries: settleOldestFirst([...lent, ...lines])
  };
}

/** Each lent loan's shares of bills and repayments, by loan. */
async function lentLines(): Promise<Map<string, LentLine[]>> {
  const rows = asRecords<{
    lent_loan_id: string; kind: "bill" | "repaid"; transaction_id: string; date: string; title: string | null;
    amount_paise: number | string; bill_paise: number | string | null; people: number | string | null;
  }>(
    (await db
      .prepare(
        `SELECT bs.lent_loan_id, 'bill' AS kind, t.id AS transaction_id, t.date,
                COALESCE(NULLIF(t.merchant, ''), NULLIF(t.note, ''), sc.name) AS title,
                bs.amount_paise, t.amount_paise AS bill_paise,
                (SELECT COUNT(*) + CASE WHEN SUM(o.amount_paise) < t.amount_paise THEN 1 ELSE 0 END
                   FROM bill_shares o WHERE o.transaction_id = t.id AND o.user_id = t.user_id) AS people,
                t.created_at
           FROM bill_shares bs
           JOIN transactions t ON t.id = bs.transaction_id AND t.user_id = bs.user_id
           LEFT JOIN subcategories sc ON sc.id = t.subcategory_id AND sc.user_id = t.user_id
          WHERE bs.user_id = ? AND bs.lent_loan_id IS NOT NULL
         UNION ALL
         SELECT llt.lent_loan_id, 'repaid', t.id, t.date, NULL, t.amount_paise, NULL, NULL, t.created_at
           FROM lent_loan_transactions llt
           JOIN transactions t ON t.id = llt.transaction_id AND t.user_id = llt.user_id
          WHERE llt.user_id = ? AND t.subcategory_id = ?
          ORDER BY date, created_at`
      )
      .all(currentUserId(), currentUserId(), LOAN_REPAID_SUBCATEGORY_ID))
  );
  const byLoan = new Map<string, LentLine[]>();
  for (const row of rows) {
    const lines = byLoan.get(row.lent_loan_id) ?? [];
    lines.push({
      kind: row.kind,
      transactionId: row.transaction_id,
      date: row.date,
      title: row.title,
      amountPaise: Number(row.amount_paise),
      billPaise: row.bill_paise === null ? null : Number(row.bill_paise),
      people: row.people === null ? null : Number(row.people)
    });
    byLoan.set(row.lent_loan_id, lines);
  }
  return byLoan;
}

/** Whoever still owes comes first, and among them whoever something happened with last. */
export async function listLentLoans(): Promise<LentLoanSummary[]> {
  const rows = asRecords<LentLoanRow>(
    (await db
      .prepare(`${lentLoanSelect} GROUP BY ll.user_id, ll.id, ll.name, ll.amount_paise, ll.lent_on, ll.created_at ORDER BY ll.lent_on DESC, ll.created_at DESC, ll.name`)
      .all(currentUserId()))
  );
  if (!rows.length) return [];
  const lines = await lentLines();
  const last = (loan: LentLoanSummary) => loan.entries[0]?.date ?? loan.lentOn;
  return rows
    .map((row) => mapLentLoan(row, lines.get(row.id) ?? []))
    .sort((a, b) => Number(b.owedPaise > 0) - Number(a.owedPaise > 0) || last(b).localeCompare(last(a)));
}

async function findLentLoan(id: string): Promise<LentLoanSummary | undefined> {
  return (await listLentLoans()).find((loan) => loan.id === id);
}

async function requireLentLoan(id: string): Promise<LentLoanSummary> {
  const loan = await findLentLoan(id);
  if (!loan) throw notFound("That lent loan no longer exists.");
  return loan;
}

function refuseFutureLending(date: string) {
  if (date > currentIsoDate()) throw badRequest("Money lent has a date it was lent on, and that cannot be in the future.");
}

export async function createLentLoan(input: CreateLentLoanInput): Promise<LentLoanSummary> {
  const parsed = createLentLoanSchema.parse(input);
  refuseFutureLending(parsed.lentOn);
  const id = randomUUID();
  await transaction(async () => {
    (await db.prepare(
      `INSERT INTO lent_loans (id, name, amount_paise, lent_on, user_id) VALUES (?, ?, ?, ?, ?)`
    ).run(id, parsed.name, parsed.amountPaise, parsed.lentOn, currentUserId()));
    if (!parsed.alreadyRecorded) {
      await insertValidatedTransaction(
        createTransactionSchema.parse({
          date: parsed.lentOn,
          accountId: parsed.accountId,
          method: "bank_transfer",
          merchant: parsed.name,
          typeId: "type_loan",
          subcategoryId: LENT_SUBCATEGORY_ID,
          amountPaise: parsed.amountPaise,
          direction: "outflow",
          kind: "transfer",
          lentLoanId: id
        })
      );
    }
  });
  return requireLentLoan(id);
}

export async function updateLentLoan(id: string, input: UpdateLentLoanInput): Promise<LentLoanSummary> {
  const existing = await requireLentLoan(id);
  const patch = updateLentLoanSchema.parse(input);
  const amountPaise = patch.amountPaise ?? existing.directPaise;
  const lentOn = patch.lentOn ?? existing.lentOn;
  refuseFutureLending(lentOn);
  if (amountPaise + existing.amountPaise - existing.directPaise < existing.repaidPaise) {
    throw badRequest(`More than that has already been repaid: ${rupees(existing.repaidPaise)}.`);
  }
  if (patch.name) await refuseNameOnSameBill(id, patch.name);
  await transaction(async () => {
    (await db.prepare(
      `UPDATE lent_loans SET name = ?, amount_paise = ?, lent_on = ?, updated_at = CURRENT_TIMESTAMP
       WHERE id = ? AND user_id = ?`
    ).run(patch.name ?? existing.name, amountPaise, lentOn, id, currentUserId()));
    if (patch.name) {
      (await db.prepare("UPDATE bill_shares SET name = ? WHERE lent_loan_id = ? AND user_id = ?").run(patch.name, id, currentUserId()));
    }
    // The ledger entry the app wrote says the same thing as the loan, so it changes with it.
    if (existing.lendingTransactionId) {
      (await db.prepare(
        `UPDATE transactions SET amount_paise = ?, date = ?, merchant = ?, updated_at = CURRENT_TIMESTAMP
         WHERE id = ? AND user_id = ?`
      ).run(amountPaise, lentOn, patch.name ?? existing.name, existing.lendingTransactionId, currentUserId()));
    }
  });
  return requireLentLoan(id);
}

/** A bill tells its people apart by name, so two of them under one name could never be saved again. */
async function refuseNameOnSameBill(loanId: string, name: string) {
  const others = asRecords<{ name: string }>(
    (await db
      .prepare(
        `SELECT other.name FROM bill_shares mine
         JOIN bill_shares other ON other.transaction_id = mine.transaction_id AND other.user_id = mine.user_id AND other.id <> mine.id
         WHERE mine.lent_loan_id = ? AND mine.user_id = ?`
      )
      .all(loanId, currentUserId()))
  );
  const taken = others.find((other) => personKey(other.name) === personKey(name));
  if (taken) throw badRequest(`They share a bill with ${taken.name}. Add something to the name to tell the two apart.`);
}

/** The loan goes; every ledger entry that moved money for it stays where it is. */
export async function deleteLentLoan(id: string) {
  await requireLentLoan(id);
  (await db.prepare("DELETE FROM lent_loans WHERE id = ? AND user_id = ?").run(id, currentUserId()));
  return { ok: true as const };
}

async function lentLoanIdForTransaction(transactionId: string): Promise<string | null> {
  const row = asRecord<{ lent_loan_id: string } | undefined>(
    (await db
      .prepare("SELECT lent_loan_id FROM lent_loan_transactions WHERE transaction_id = ? AND user_id = ? LIMIT 1")
      .get(transactionId, currentUserId()))
  );
  return row?.lent_loan_id ?? null;
}

async function syncLentLoanForTransaction(
  transactionId: string,
  input: CreateTransactionInput,
  options: { allowUnlinked?: boolean } = {}
) {
  if (!LENDING_SUBCATEGORY_IDS.has(input.subcategoryId ?? "")) return;
  const isRepayment = input.subcategoryId === LOAN_REPAID_SUBCATEGORY_ID;
  if (!input.lentLoanId) {
    if (isRepayment && !options.allowUnlinked) {
      throw badRequest("Choose the lent loan this repayment comes off.");
    }
    return;
  }
  const loan = await requireLentLoan(input.lentLoanId);
  if (isRepayment) {
    // This entry's own amount is not in the total yet: its link was just removed or never made.
    if (input.amountPaise > loan.owedPaise) {
      throw badRequest(
        loan.owedPaise === 0
          ? `${loan.name} has already paid back everything lent.`
          : `That is more than ${loan.name} still owes: ${rupees(loan.owedPaise)}.`
      );
    }
  } else {
    // The lending itself, edited in the ledger: the loan says what the ledger says.
    if (input.amountPaise + loan.amountPaise - loan.directPaise < loan.repaidPaise) {
      throw badRequest(`More than that has already been repaid: ${rupees(loan.repaidPaise)}.`);
    }
    (await db.prepare(
      `UPDATE lent_loans SET amount_paise = ?, lent_on = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND user_id = ?`
    ).run(input.amountPaise, input.date, loan.id, currentUserId()));
  }
  (await db.prepare(
    `INSERT INTO lent_loan_transactions (id, lent_loan_id, transaction_id, user_id) VALUES (?, ?, ?, ?)`
  ).run(randomUUID(), loan.id, transactionId, currentUserId()));
}

export type BillShare = { name: string; amountPaise: number };

/** The owner's own part of a payment: all of it, less what people it was split with owe. */
export const ownShareSql = `(t.amount_paise - COALESCE((SELECT SUM(own.amount_paise) FROM bill_shares own
  WHERE own.transaction_id = t.id AND own.user_id = t.user_id), 0))::bigint`;

type BillShareRow = { id: string; lent_loan_id: string | null; name: string; amount_paise: number };

async function billSharesOf(transactionId: string): Promise<BillShareRow[]> {
  return asRecords<BillShareRow>(
    (await db
      .prepare("SELECT id, lent_loan_id, name, amount_paise FROM bill_shares WHERE transaction_id = ? AND user_id = ? ORDER BY name")
      .all(transactionId, currentUserId()))
  );
}

/**
 * The lent loan somebody's share is added to: the one already under their name, or a new one.
 *
 * One running total a person, so a second dinner with Ravi lands where the first did. Where money
 * was lent to the same name more than once, shares stay with the one that already has some.
 */
async function lentLoanForPerson(name: string, date: string): Promise<string> {
  const known = asRecord<{ id: string } | undefined>(
    (await db
      .prepare(
        `SELECT ll.id FROM lent_loans ll WHERE ll.user_id = ? AND ll.name = ?
          ORDER BY EXISTS (SELECT 1 FROM bill_shares bs WHERE bs.lent_loan_id = ll.id AND bs.user_id = ll.user_id) DESC,
                   ll.lent_on DESC, ll.created_at DESC LIMIT 1`
      )
      .get(currentUserId(), name))
  );
  if (known) return known.id;
  const id = randomUUID();
  (await db
    .prepare("INSERT INTO lent_loans (id, name, amount_paise, lent_on, user_id) VALUES (?, ?, 0, ?, ?)")
    .run(id, name, date, currentUserId()));
  return id;
}

/** Brings what people owe of a bill, and their totals in Loans, in line with what was saved. */
async function syncBillShares(transactionId: string, input: CreateTransactionInput, existing: BillShareRow[] = []) {
  const wanted = input.sharedWith ?? [];
  if (wanted.length && !existing.length) {
    const refund = (await db
      .prepare("SELECT 1 FROM transactions WHERE linked_transaction_id = ? AND user_id = ? AND kind IN ('refund', 'reversal') LIMIT 1")
      .get(transactionId, currentUserId()));
    if (refund) throw badRequest("This purchase has a refund, so it can't be split with people.");
  }

  const kept = new Set<string>();
  for (const share of wanted) {
    const row = existing.find((item) => personKey(item.name) === personKey(share.name));
    if (row) {
      kept.add(row.id);
      // Somebody taken off Loans stays off while their share is as it was. Given a new one, they owe it.
      const changed = share.amountPaise !== Number(row.amount_paise);
      const loanId = row.lent_loan_id ?? (changed ? await lentLoanForPerson(row.name, input.date) : null);
      (await db
        .prepare("UPDATE bill_shares SET amount_paise = ?, lent_loan_id = ? WHERE id = ? AND user_id = ?")
        .run(share.amountPaise, loanId, row.id, currentUserId()));
    } else {
      const loanId = await lentLoanForPerson(share.name, input.date);
      (await db
        .prepare("INSERT INTO bill_shares (id, transaction_id, lent_loan_id, name, amount_paise, user_id) VALUES (?, ?, ?, ?, ?, ?)")
        .run(randomUUID(), transactionId, loanId, share.name, share.amountPaise, currentUserId()));
    }
  }
  for (const row of existing) {
    if (!kept.has(row.id)) (await db.prepare("DELETE FROM bill_shares WHERE id = ? AND user_id = ?").run(row.id, currentUserId()));
  }
  await settleAfterShares(existing.map((row) => row.lent_loan_id));
}

/**
 * After shares were lowered or taken away: nobody is left having repaid more than they were lent,
 * and somebody who owes nothing and never did is taken off Loans.
 */
async function settleAfterShares(loanIds: Array<string | null>) {
  const touched = new Set(loanIds);
  touched.delete(null);
  if (!touched.size) return;
  for (const loan of await listLentLoans()) {
    if (!touched.has(loan.id)) continue;
    if (loan.repaidPaise > loan.amountPaise) {
      throw badRequest(
        `${loan.name} has already paid back ${rupees(loan.repaidPaise)}, which is more than they would owe. Change or delete that repayment first.`
      );
    }
    if (loan.amountPaise === 0) {
      (await db.prepare("DELETE FROM lent_loans WHERE id = ? AND user_id = ?").run(loan.id, currentUserId()));
    }
  }
}

async function syncVacationExpenseForTransaction(transactionId: string, input: CreateTransactionInput) {
  if (!input.vacationId) {
    return;
  }
  if (input.kind !== "expense") {
    throw badRequest("Only expenses can be tagged to a vacation.");
  }
  const vacation = await requireVacationRow(input.vacationId);
  (await db.prepare(
    `INSERT INTO vacation_expenses (id, vacation_id, transaction_id, user_id)
     VALUES (?, ?, ?, ?)`
  ).run(randomUUID(),vacation.id, transactionId, currentUserId()));
}

/**
 * What the application can honestly say about backups now that the database is somewhere else.
 *
 * It used to copy the whole SQLite file every thirty minutes and report where it put it. A hosted
 * Postgres does not hand a client its own storage, so there is nothing to copy -- and a serverless
 * function has no long-lived process to run a timer in even if there were. The host takes the
 * backups. D7 made the whole-database copy the owner's alone; this is what honestly survives of it
 * once the database stopped being a file on the owner's laptop.
 */
export async function getBackupStatus() {
  return {
    /** Who keeps them. "host" means Supabase's own backups, which nothing here can speak for. */
    managedBy: db.hosted ? ("host" as const) : ("nobody" as const),
    /** What a person can always do for themselves, whoever keeps the database. */
    exportPath: "/api/export/all.json",
  };
}

export async function listCategoryTypes(): Promise<CategoryTypeSummary[]> {
  const typeRows = asRecords<CategoryTypeRow>(
    (await db
      .prepare(
        `SELECT id, name, behavior, icon, color, is_system, is_locked, sort_order, created_at
         FROM category_types
         WHERE user_id = ?
         ORDER BY sort_order, name`
      )
      .all(currentUserId()))
  );
  const subcategoryRows = asRecords<SubcategoryRow>(
    (await db
      .prepare(
        `SELECT id, type_id, name, icon, color, is_system, is_locked, sort_order, created_at
         FROM subcategories
         WHERE user_id = ?
         ORDER BY sort_order, name`
      )
      .all(currentUserId()))
  );
  const grouped = new Map<string, SubcategorySummary[]>();

  for (const row of subcategoryRows) {
    const items = grouped.get(row.type_id) ?? [];
    items.push(mapSubcategory(row));
    grouped.set(row.type_id, items);
  }

  return typeRows.map((row) => ({
    ...mapCategoryType(row),
    subcategories: grouped.get(row.id) ?? []
  }));
}

export async function createCategoryType(input: CreateCategoryTypeInput) {
  const parsed = createCategoryTypeSchema.parse(input);
  const duplicate = await getCategoryTypeByName(parsed.name);

  if (await duplicate) {
    throw badRequest("A Type with this name already exists.");
  }

  const maxSort = asRecord<{ max_sort: number | null }>(
    (await db.prepare("SELECT MAX(sort_order) AS max_sort FROM category_types WHERE user_id = ?").get(currentUserId()))
  );
  const id = randomUUID();

  (await db.prepare(
    `INSERT INTO category_types
      (id, name, behavior, icon, color, is_system, is_locked, sort_order, user_id)
     VALUES (?, ?, ?, ?, ?, 0, 0, ?, ?)`
  ).run(id, parsed.name, parsed.behavior, parsed.icon, parsed.color, (maxSort.max_sort ?? 0) + 1, currentUserId()));

  return getCategoryType(id);
}

export async function createSubcategory(input: CreateSubcategoryInput) {
  const parsed = createSubcategorySchema.parse(input);
  const type = await requireCategoryType(parsed.typeId);

  if ((await type).behavior === "card_payment") {
    throw badRequest("Credit Card Payment SubTypes come from active credit-card accounts.");
  }

  const duplicate = await getSubcategoryByName(parsed.typeId, parsed.name);
  if (await duplicate) {
    throw badRequest("A SubType with this name already exists under this Type.");
  }

  const maxSort = asRecord<{ max_sort: number | null }>(
    (await db
      .prepare("SELECT MAX(sort_order) AS max_sort FROM subcategories WHERE type_id = ? AND user_id = ?")
      .get(parsed.typeId, currentUserId()))
  );
  const id = randomUUID();

  (await db.prepare(
    `INSERT INTO subcategories
      (id, type_id, name, icon, color, is_system, is_locked, sort_order, user_id)
     VALUES (?, ?, ?, ?, ?, 0, 0, ?, ?)`
  ).run(id, parsed.typeId, parsed.name, parsed.icon, parsed.color, (maxSort.max_sort ?? 0) + 1, currentUserId()));

  return getSubcategory(id);
}

export async function updateCategoryTypeLogo(id: string, input: CategoryLogoInput) {
  const logo = categoryLogoSchema.parse(input);
  await db
    .prepare("UPDATE category_types SET icon = ?, color = ? WHERE id = ? AND user_id = ?")
    .run(logo.icon, logo.color, id, currentUserId());
  return getCategoryType(id);
}

export async function updateSubcategoryLogo(id: string, input: CategoryLogoInput) {
  const logo = categoryLogoSchema.parse(input);
  await db
    .prepare("UPDATE subcategories SET icon = ?, color = ? WHERE id = ? AND user_id = ?")
    .run(logo.icon, logo.color, id, currentUserId());
  return getSubcategory(id);
}

export async function deleteCategoryType(id: string) {
  const categoryType = await getCategoryTypeRow(id);
  if (!categoryType) {
    throw notFound("Type not found.");
  }
  if (categoryType.is_locked) {
    throw badRequest("This Type is locked and cannot be deleted.");
  }
  const loanUsage = asRecord<{ count: number }>(
    (await db.prepare(
      `SELECT COUNT(*) AS count
       FROM loans
       WHERE user_id = ?
         AND subcategory_id IN (SELECT id FROM subcategories WHERE type_id = ? AND user_id = ?)`
    ).get(currentUserId(), id, currentUserId()))
  );
  if (loanUsage.count > 0) {
    throw badRequest("This Type is used by a loan. Archive or reclassify the loan before deleting it.");
  }

  await transaction(async () => {
    (await db.prepare(
      `UPDATE transactions
       SET type_id = NULL,
           subcategory_id = NULL,
           status = CASE WHEN status = 'split' THEN status ELSE 'uncategorized' END,
           updated_at = CURRENT_TIMESTAMP
       WHERE type_id = ? AND user_id = ?`
    ).run(id, currentUserId()));

    (await db.prepare(
      `UPDATE transaction_splits
       SET subcategory_id = NULL
       WHERE user_id = ?
         AND subcategory_id IN (SELECT id FROM subcategories WHERE type_id = ? AND user_id = ?)`
    ).run(currentUserId(), id, currentUserId()));

    (await db.prepare(
      `DELETE FROM budget_lines
       WHERE user_id = ?
         AND (scope_type_id = ?
           OR scope_subcategory_id IN (SELECT id FROM subcategories WHERE type_id = ? AND user_id = ?))`
    ).run(currentUserId(), id, id, currentUserId()));

    (await db.prepare("DELETE FROM category_types WHERE id = ? AND user_id = ?").run(id, currentUserId()));
  });

  return { ok: true };
}

export async function deleteSubcategory(id: string) {
  const subcategory = await getSubcategoryRow(id);
  if (!subcategory) {
    throw notFound("SubType not found.");
  }
  if ((await subcategory).is_locked) {
    throw badRequest("This SubType is locked and cannot be deleted.");
  }
  const loanUsage = asRecord<{ count: number }>(
    (await db.prepare("SELECT COUNT(*) AS count FROM loans WHERE subcategory_id = ? AND user_id = ?").get(id, currentUserId()))
  );
  if (loanUsage.count > 0) {
    throw badRequest("This SubType is used by a loan. Archive or reclassify the loan before deleting it.");
  }
  const holdingUsage = asRecord<{ count: number }>(
    (await db.prepare("SELECT COUNT(*) AS count FROM investments WHERE subcategory_id = ? AND user_id = ?").get(id, currentUserId()))
  );
  if (holdingUsage.count > 0) {
    throw badRequest("This SubType is the kind of an investment. Move or remove that investment before deleting it.");
  }

  await transaction(async () => {
    (await db.prepare(
      `UPDATE transactions
       SET subcategory_id = NULL,
           status = CASE WHEN status = 'split' THEN status ELSE 'uncategorized' END,
           updated_at = CURRENT_TIMESTAMP
       WHERE subcategory_id = ? AND user_id = ?`
    ).run(id, currentUserId()));
    (await db
      .prepare("UPDATE transaction_splits SET subcategory_id = NULL WHERE subcategory_id = ? AND user_id = ?")
      .run(id, currentUserId()));
    (await db
      .prepare("DELETE FROM budget_lines WHERE scope_subcategory_id = ? AND user_id = ?")
      .run(id, currentUserId()));
    (await db.prepare("DELETE FROM subcategories WHERE id = ? AND user_id = ?").run(id, currentUserId()));
  });

  return { ok: true };
}

export async function listAccounts(includeArchived = true): Promise<AccountSummary[]> {
  const rows = asRecords<AccountRow>(
    (await db
      .prepare(
        `SELECT id, name, type, starting_balance_paise, credit_limit_paise, payment_due_day, minimum_balance_paise,
                is_archived, created_at, updated_at, custom_fields, logo
         FROM accounts
         WHERE user_id = ?${includeArchived ? "" : " AND is_archived = 0"}
         ORDER BY is_archived, type, name`
      )
      .all(currentUserId()))
  );

  // Fetched once for the whole listing rather than once per card, and passed in explicitly:
  // rows.map(mapAccountWithBalance) would hand the array index to the second parameter.
  const emiByCard = await cardEmiOutstandingByAccount();
  return Promise.all(rows.map((row) => mapAccountWithBalance(row, emiByCard)));
}

export async function createAccount(input: CreateAccountInput) {
  const parsed = createAccountSchema.parse(input);
  const activeDuplicate = await getActiveAccountByName(parsed.name);

  if (activeDuplicate) {
    throw badRequest("An active account or card with this name already exists.");
  }

  const id = randomUUID();

  (await db.prepare(
    `INSERT INTO accounts
      (id, name, type, starting_balance_paise, credit_limit_paise, payment_due_day,
       minimum_balance_paise, logo, user_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    parsed.name,
    parsed.type,
    parsed.startingBalancePaise,
    parsed.type === "credit_card" ? parsed.creditLimitPaise ?? 0 : null,
    parsed.type === "credit_card" ? parsed.paymentDueDay ?? null : null,
    // A card has an outstanding rather than a balance, so a minimum means nothing on one.
    parsed.type === "credit_card" ? 0 : parsed.minimumBalancePaise ?? 0,
    parsed.logo ?? null,
    currentUserId()
  ));

  await saveCustomFields("accounts", id, parsed.customFields);
  return getAccount(id);
}

export async function updateAccount(id: string, input: UpdateAccountInput) {
  const existing = await getAccountRow(id);
  if (!existing) {
    throw notFound("Account not found.");
  }

  const parsed = updateAccountSchema.parse(input);
  const name = parsed.name ??existing.name;
  const creditLimit =existing.type === "credit_card"
      ? parsed.creditLimitPaise ??existing.credit_limit_paise ?? 0
      : null;
  const isArchived =
    parsed.isArchived === undefined ?existing.is_archived : parsed.isArchived ? 1 : 0;
  const startingBalance = parsed.startingBalancePaise ??existing.starting_balance_paise;
  // `undefined` leaves the stored day alone; an explicit null clears the reminder.
  const paymentDueDay =existing.type === "credit_card"
      ? parsed.paymentDueDay === undefined
        ?existing.payment_due_day
        : parsed.paymentDueDay ?? null
      : null;

  const minimumBalance =existing.type === "credit_card"
      ? 0
      : parsed.minimumBalancePaise ??existing.minimum_balance_paise ?? 0;
  // `undefined` keeps the stored choice; null goes back to guessing from the name.
  const logo = parsed.logo === undefined ? existing.logo : parsed.logo;

  if (isArchived === 0) {
    const activeDuplicate = await getActiveAccountByName(name, id);
    if (activeDuplicate) {
      throw badRequest("An active account or card with this name already exists.");
    }
  }

  (await db.prepare(
    `UPDATE accounts
     SET name = ?, starting_balance_paise = ?, credit_limit_paise = ?, payment_due_day = ?,
         minimum_balance_paise = ?, is_archived = ?, logo = ?, updated_at = CURRENT_TIMESTAMP
     WHERE id = ? AND user_id = ?`
  ).run(name, startingBalance, creditLimit, paymentDueDay, minimumBalance, isArchived, logo, id, currentUserId()));

  await saveCustomFields("accounts", id, parsed.customFields);
  return getAccount(id);
}

export async function deleteAccount(id: string) {
  const account = await getAccountRow(id);
  if (!account) {
    throw notFound("Account not found.");
  }

  const usage = asRecord<{ count: number }>(
    (await db
      .prepare(
        `SELECT COUNT(*) AS count
         FROM transactions
         WHERE user_id = ? AND (account_id = ? OR transfer_account_id = ?)`
      )
      .get(currentUserId(), id, id))
  );

  if (usage.count === 0) {
    (await db.prepare("DELETE FROM accounts WHERE id = ? AND user_id = ?").run(id, currentUserId()));
    return { ok: true, mode: "deleted" };
  }

  (await db.prepare(
    `UPDATE accounts
     SET is_archived = 1, updated_at = CURRENT_TIMESTAMP
     WHERE id = ? AND user_id = ?`
  ).run(id, currentUserId()));

  return { ok: true, mode: "hidden" };
}

export async function getCurrentBatch(weekStart: string, weekEnd: string) {
  const existing = asRecord<{ id: string } | undefined>(
    (await db
      .prepare(
        `SELECT id FROM entry_batches
         WHERE week_start = ? AND week_end = ? AND status = 'draft' AND user_id = ?
         ORDER BY created_at DESC LIMIT 1`
      )
      .get(weekStart, weekEnd, currentUserId()))
  );

  if (existing) {
    return getBatch(existing.id);
  }

  const parsed = createBatchSchema.parse({ weekStart, weekEnd, status: "draft" });
  const id = randomUUID();
  (await db.prepare(
    `INSERT INTO entry_batches (id, week_start, week_end, status, user_id)
     VALUES (?, ?, ?, ?, ?)`
  ).run(id, parsed.weekStart, parsed.weekEnd, parsed.status, currentUserId()));

  return getBatch(id);
}

export async function saveBatch(id: string) {
  const result = (await db
    .prepare(
      `UPDATE entry_batches
       SET status = 'saved', saved_at = CURRENT_TIMESTAMP
       WHERE id = ? AND user_id = ?`
    )
    .run(id, currentUserId()));

  if (result.changes === 0) {
    throw notFound("Batch not found.");
  }

  return getBatch(id);
}

// Shared by the ledger list and its totals, so a search always sums exactly the rows it lists.
function buildTransactionFilters(query: TransactionQuery) {
  // The owner comes first and is not optional, so a ledger query with no filters at all is
  // still one person's ledger.
  const filters: string[] = ["t.user_id = ?"];
  const params: SqlParam[] = [currentUserId()];

  /*
   * One payment, one row.
   *
   * Paying a card bill of 30,000 that carried a 5,000 instalment charges that instalment to the
   * card: it is how the 5,000 moves off the EMI's balance and into settled spending, and it is
   * why the card's outstanding falls by the whole 30,000 rather than by 25,000. The charge is
   * bookkeeping the payment did, though, not a second payment the owner made, and listing it
   * beside its parent read as one -- the owner's words were "30k credit card payment and 5k emi
   * payment transactions are both added, which is confusing".
   *
   * So the ledger leaves it out. Nothing about the arithmetic changes: the row is still there,
   * still charged to the card, still coming off the EMI, and the payment it hangs from already
   * says how much of itself went to EMIs. Filtered here rather than in the page, so the list,
   * its totals and the exported file cannot disagree about which rows exist.
   *
   * Narrow on purpose. A loan's instalment paid from a bank is the same `emi` kind and is a
   * payment in its own right, so the test is the pair: an instalment that hangs from a card
   * payment.
   */
  if (!query.includeCardEmiCharges) {
    filters.push(
      `NOT (t.kind = 'emi' AND t.linked_transaction_id IS NOT NULL AND EXISTS (
         SELECT 1 FROM transactions p
         WHERE p.id = t.linked_transaction_id AND p.user_id = t.user_id AND p.kind = 'card_payment'
       ))`
    );
  }

  if (query.accountId) {
    filters.push("t.account_id = ?");
    params.push(query.accountId);
  }
  if (query.subcategoryId) {
    filters.push(
      `(t.subcategory_id = ? OR EXISTS (
        SELECT 1 FROM transaction_splits s
        WHERE s.transaction_id = t.id AND s.subcategory_id = ?
      ))`
    );
    params.push(query.subcategoryId, query.subcategoryId);
  }
  if (query.typeId) {
    filters.push(
      `(t.type_id = ? OR EXISTS (
        SELECT 1 FROM transaction_splits s
        JOIN subcategories ss ON ss.id = s.subcategory_id
        WHERE s.transaction_id = t.id AND ss.type_id = ?
      ))`
    );
    params.push(query.typeId, query.typeId);
  }
  if (query.status) {
    filters.push("t.status = ?");
    params.push(query.status);
  }
  if (query.from) {
    filters.push("t.date >= ?");
    params.push(query.from);
  }
  if (query.to) {
    filters.push("t.date <= ?");
    params.push(query.to);
  }
  if (query.search) {
    const term = query.search.trim();
    // "%" and "_" are wildcards to ILIKE, so a search for "50%" matched every row with a 50 in
    // it. Escaped with ILIKE's own escape character, they are only the characters typed.
    const like = `%${term.replace(/[\\%_]/g, "\\$&")}%`;
    // Match the shop/note, the SubType or Type name ("groceries"), including split lines…
    //
    // ILIKE, not LIKE. SQLite's LIKE ignores case for ASCII and Postgres's does not, so the move
    // between them quietly made this half case-sensitive: SubType names are CITEXT and kept
    // matching either way, while a merchant stopped matching unless the case was typed exactly.
    // Measured on the live data before this changed -- "%Zomato%" found 8 rows and "%zomato%"
    // found none.
    const clauses = [
      "t.merchant ILIKE ?",
      "t.note ILIKE ?",
      "EXISTS (SELECT 1 FROM subcategories sx WHERE sx.id = t.subcategory_id AND sx.name ILIKE ?)",
      "EXISTS (SELECT 1 FROM category_types tx WHERE tx.id = t.type_id AND tx.name ILIKE ?)",
      `EXISTS (
        SELECT 1 FROM transaction_splits sp
        JOIN subcategories spx ON spx.id = sp.subcategory_id
        WHERE sp.transaction_id = t.id AND spx.name ILIKE ?
      )`,
      "EXISTS (SELECT 1 FROM bill_shares bx WHERE bx.transaction_id = t.id AND bx.user_id = t.user_id AND bx.name ILIKE ?)"
    ];
    params.push(like, like, like, like, like, like);
    // …and an exact amount ("420", "₹1,250.50") so a figure on a statement can be found.
    const amountText = term.replace(/[₹,\s]/g, "");
    if (/^\d+(\.\d{1,2})?$/.test(amountText)) {
      clauses.push("t.amount_paise = ?");
      params.push(Math.round(Number(amountText) * 100));
    }
    filters.push(`(${clauses.join(" OR ")})`);
  }

  return { where: `WHERE ${filters.join(" AND ")}`, params };
}

export type TransactionTotals = {
  count: number;
  outflowPaise: number;
  inflowPaise: number;
};

/**
 * What one row adds to Money out or Money in, on the rule Reports follows.
 *
 * Paying a card bill is not spending: what was bought counted on the day it was bought, and
 * counting the bill as well counted it twice. Only the EMI instalments a bill settled are added,
 * because the ledger folds those rows into the bill (see buildTransactionFilters). Money lent and
 * repaid, balance corrections and other people's shares of a bill are left out too.
 *
 * Under one Type or SubType those rows are what was asked for, so there they count. A self transfer
 * never does. `countedInLedger` in src/format.ts is the same rule for rows the page already holds.
 */
function countedAmount(query: TransactionQuery) {
  if (query.typeId || query.subcategoryId) {
    return `CASE WHEN t.subcategory_id = '${SELF_TRANSFER_SUBCATEGORY_ID}' THEN 0 ELSE ${ownShareSql} END`;
  }
  const notCounted = [SELF_TRANSFER_SUBCATEGORY_ID, ...LENDING_SUBCATEGORY_IDS].map((id) => `'${id}'`).join(", ");
  return `CASE
    WHEN t.kind = 'adjustment' OR t.subcategory_id IN (${notCounted}) THEN 0
    WHEN t.kind = 'card_payment' THEN (SELECT COALESCE(SUM(e.amount_paise), 0) FROM transactions e
      WHERE e.linked_transaction_id = t.id AND e.kind = 'emi' AND e.user_id = t.user_id)
    ELSE ${ownShareSql} END`;
}

/**
 * The count, Money out and Money in for whatever the ledger is showing. Every row is in the count,
 * including those that are neither money in nor out.
 */
export async function summarizeTransactions(query: TransactionQuery = {}): Promise<TransactionTotals> {
  const { where, params } = buildTransactionFilters(query);
  const row = asRecord<{ count: number; outflow: number | null; inflow: number | null }>(
    (await db
      .prepare(
        `SELECT COUNT(*) AS count,
                SUM(CASE WHEN t.direction = 'outflow' THEN ${countedAmount(query)} ELSE 0 END) AS outflow,
                SUM(CASE WHEN t.direction = 'inflow' THEN ${countedAmount(query)} ELSE 0 END) AS inflow
         FROM transactions t
         ${where}`
      )
      .get(...params))
  );
  return { count: row.count, outflowPaise: row.outflow ?? 0, inflowPaise: row.inflow ?? 0 };
}

export type DailyTotals = TransactionTotals & { date: string };

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Money out and Money in for each day between two dates: what the Transactions calendar draws.
 *
 * The same filters and the same rule as the totals above, grouped by day, so the days of a month
 * always add up to the Money out and Money in tiles over it. Days with nothing are left out.
 */
export async function summarizeTransactionsByDay(query: TransactionQuery): Promise<DailyTotals[]> {
  if (!query.from || !query.to || !ISO_DAY.test(query.from) || !ISO_DAY.test(query.to)) {
    throw badRequest("A calendar needs a From and a To date.");
  }
  const { where, params } = buildTransactionFilters(query);
  const rows = asRecords<{ date: string; count: number; outflow: number | null; inflow: number | null }>(
    (await db
      .prepare(
        `SELECT t.date AS date, COUNT(*) AS count,
                SUM(CASE WHEN t.direction = 'outflow' THEN ${countedAmount(query)} ELSE 0 END) AS outflow,
                SUM(CASE WHEN t.direction = 'inflow' THEN ${countedAmount(query)} ELSE 0 END) AS inflow
         FROM transactions t
         ${where}
         GROUP BY t.date
         ORDER BY t.date`
      )
      .all(...params))
  );
  return rows.map((row) => ({
    date: String(row.date).slice(0, 10),
    count: Number(row.count),
    outflowPaise: Number(row.outflow ?? 0),
    inflowPaise: Number(row.inflow ?? 0)
  }));
}

export type ScheduledPayment = {
  date: string;
  loanId: string | null;
  subscriptionId: string | null;
  amountPaise: number;
};

/**
 * The EMIs and AutoPay debits recorded between two dates, each with the loan or subscription it
 * paid: how the AutoPay, Loans and EMI calendars tell a day that was paid from one that was missed.
 *
 * Only an EMI counts for a loan, not a prepayment: paying extra in a month is not that month's
 * instalment. A card EMI's instalment is charged when its card bill is paid, which is a loan
 * payment like any other, so it is here too.
 */
export async function listScheduledPayments(from: string, to: string): Promise<ScheduledPayment[]> {
  if (!ISO_DAY.test(from) || !ISO_DAY.test(to)) {
    throw badRequest("Payments need a From and a To date.");
  }
  const rows = asRecords<{ date: string; loan_id: string | null; subscription_id: string | null; amount_paise: number }>(
    (await db
      .prepare(
        `SELECT t.date, lp.loan_id, NULL AS subscription_id, t.amount_paise
         FROM loan_payments lp JOIN transactions t ON t.id = lp.transaction_id AND t.user_id = lp.user_id
         WHERE lp.user_id = ? AND lp.payment_type = 'emi' AND t.date >= ? AND t.date <= ?
         UNION ALL
         SELECT t.date, NULL AS loan_id, ap.subscription_id, t.amount_paise
         FROM autopay_payments ap JOIN transactions t ON t.id = ap.transaction_id AND t.user_id = ap.user_id
         WHERE ap.user_id = ? AND t.date >= ? AND t.date <= ?`
      )
      .all(currentUserId(), from, to, currentUserId(), from, to))
  );
  return rows
    .map((row) => ({
      date: String(row.date).slice(0, 10),
      loanId: row.loan_id ?? null,
      subscriptionId: row.subscription_id ?? null,
      amountPaise: Number(row.amount_paise)
    }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * Every merchant in this person's history, once each, most used first: what the merchant field
 * suggests from as it is typed into.
 *
 * Spellings that differ only in case are one merchant, shown the way it was written most often.
 * Balance and outstanding adjustments are left out: the app names those itself, and offering
 * "Balance adjustment" to someone typing "B" would only be in the way.
 */
/**
 * Every merchant in the history, most used first, with the Type and SubType it was last recorded
 * under -- so picking one in the entry form can bring its category back with it.
 */
export async function listMerchants(): Promise<
  Array<{ name: string; count: number; typeId: string | null; subcategoryId: string | null }>
> {
  const rows = asRecords<{ merchant: string; count: number }>(
    (await db
      .prepare(
        `SELECT TRIM(merchant) AS merchant, COUNT(*) AS count
         FROM transactions
         WHERE user_id = ? AND merchant IS NOT NULL AND TRIM(merchant) <> '' AND kind <> 'adjustment'
         GROUP BY TRIM(merchant)`
      )
      .all(currentUserId()))
  );
  /* The latest categorised row per merchant, case set aside. A split has no single SubType, so
     only a plain categorised row counts. */
  const latest = asRecords<{ merchant_key: string; type_id: string; subcategory_id: string }>(
    (await db
      .prepare(
        `SELECT DISTINCT ON (LOWER(TRIM(merchant))) LOWER(TRIM(merchant)) AS merchant_key, type_id, subcategory_id
         FROM transactions
         WHERE user_id = ? AND merchant IS NOT NULL AND TRIM(merchant) <> '' AND kind <> 'adjustment'
           AND status = 'categorized' AND type_id IS NOT NULL AND subcategory_id IS NOT NULL
         ORDER BY LOWER(TRIM(merchant)), date DESC, created_at DESC`
      )
      .all(currentUserId()))
  );
  const lastCategory = new Map(latest.map((row) => [row.merchant_key, row]));
  const merged = new Map<string, { name: string; count: number; best: number }>();
  for (const row of rows) {
    const count = Number(row.count);
    const key = row.merchant.toLocaleLowerCase();
    const entry = merged.get(key);
    if (!entry) merged.set(key, { name: row.merchant, count, best: count });
    else {
      entry.count += count;
      if (count > entry.best) Object.assign(entry, { name: row.merchant, best: count });
    }
  }
  return [...merged.entries()]
    .sort(([, a], [, b]) => b.count - a.count || a.name.localeCompare(b.name))
    .slice(0, 2000)
    .map(([key, { name, count }]) => {
      const category = lastCategory.get(key);
      return { name, count, typeId: category?.type_id ?? null, subcategoryId: category?.subcategory_id ?? null };
    });
}

export async function listTransactions(query: TransactionQuery = {}): Promise<TransactionSummary[]> {
  const { where, params } = buildTransactionFilters(query);
  const requestedLimit = Number.isFinite(query.limit) ? Math.trunc(query.limit as number) : 200;
  const requestedOffset = Number.isFinite(query.offset) ? Math.trunc(query.offset as number) : 0;
  const limit = Math.min(Math.max(requestedLimit, 1), 500);
  const offset = Math.min(Math.max(requestedOffset, 0), 100_000);

  const rows = asRecords<TransactionRow & JoinedFields>(
    (await db
      .prepare(
        `SELECT ${transactionSelectFields}
         FROM transactions t
         ${transactionJoins}
${where}
         -- t.id last so the order is decided by the row, not by where it happens to sit: two
         -- transactions entered on the same day in the same second would otherwise come back in
         -- whatever sequence storage gave, and that sequence changes whenever the table is
         -- rebuilt, vacuumed or restored.
         ORDER BY t.date DESC, t.created_at DESC, t.id DESC
         LIMIT ${limit} OFFSET ${offset}`
      )
      .all(...params))
  );

  return rows.map(mapTransaction);
}

export async function getTransaction(id: string) {
  const row = asRecord<(TransactionRow & JoinedFields) | undefined>(
    (await db
      .prepare(
        `SELECT ${transactionSelectFields}
         FROM transactions t
         ${transactionJoins}
WHERE t.id = ? AND t.user_id = ?`
      )
      .get(id, currentUserId()))
  );

  return row ? mapTransaction(row) : null;
}

export async function createTransaction(input: CreateTransactionInput) {
  const parsed = createTransactionSchema.parse(input);
  let id = "";
  await transaction(async () => {
    id = await insertValidatedTransaction(parsed);
  });

  return {
    transaction: await getTransaction(id),
    duplicateCandidates: await findDuplicateCandidates({
      id,
      accountId: parsed.accountId,
      date: parsed.date,
      amountPaise: parsed.amountPaise,
      direction: parsed.direction
    })
  };
}

async function insertValidatedTransaction(parsed: CreateTransactionInput) {
  const account = await requireAccount(parsed.accountId);
  const taxonomy = await resolveTransactionTaxonomy(parsed);

  await validateTransactionAgainstAccounts(parsed, account);
  await validateLinkedRefund(parsed);

  const id = randomUUID();
  const status = await transactionStatus(parsed, taxonomy);

  (await db.prepare(
      `INSERT INTO transactions
        (id, batch_id, date, account_id, method, merchant, note,
         type_id, subcategory_id, amount_paise, direction, kind, status,
         transfer_account_id, linked_transaction_id, user_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
      id,
      parsed.batchId ?? null,
      parsed.date,
      parsed.accountId,
      parsed.method,
      parsed.merchant ?? null,
      parsed.note ?? null,taxonomy.typeId,taxonomy.subcategoryId,
      parsed.amountPaise,
      parsed.direction,
      parsed.kind,
      status,
      parsed.transferAccountId ?? null,
      parsed.linkedTransactionId ?? null,
      currentUserId()
  ));

  if (parsed.splits?.length) {
    await insertSplits(id, parsed.splits);
  }

  if (parsed.linkedTransactionId && (parsed.kind === "refund" || parsed.kind === "reversal")) {
    (await db.prepare(
      `INSERT INTO transaction_links
        (id, source_transaction_id, target_transaction_id, link_type, amount_paise, user_id)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(randomUUID(), id, parsed.linkedTransactionId, parsed.kind, parsed.amountPaise, currentUserId()));
  }

  await syncLoanPaymentForTransaction(id, parsed);
  if (parsed.loanId) {
    await refreshLoanPayments(parsed.loanId);
  }

  await syncCardEmiCharges(id, parsed);

  await syncAutopayPaymentForTransaction(id, parsed);
  await syncInvestmentPaymentForTransaction(id, parsed, { creating: true, reprice: true });
  await syncVacationExpenseForTransaction(id, parsed);
  await syncLentLoanForTransaction(id, parsed);
  if (parsed.sharedWith?.length) await syncBillShares(id, parsed);

  return id;
}

async function transactionStatus(
  input: CreateTransactionInput,
  taxonomy: { typeId: string | null; subcategoryId: string | null }
): Promise<"split" | "categorized" | "uncategorized"> {
  if (input.splits?.length) {
    return "split";
  }
  // A refund tied to its purchase is fully described by that purchase.
  if ((input.kind === "refund" || input.kind === "reversal") && input.linkedTransactionId) {
    return "categorized";
  }
  if (!taxonomy.typeId) {
    return "uncategorized";
  }
  if (taxonomy.subcategoryId || input.kind === "card_payment") {
    return "categorized";
  }
  // A Type with no SubTypes (e.g. Refund) has nothing further to choose.
  const subCount = asRecord<{ count: number }>(
    (await db
      .prepare("SELECT COUNT(*) AS count FROM subcategories WHERE type_id = ? AND user_id = ?")
      .get(taxonomy.typeId, currentUserId()))
  ).count;
  return subCount === 0 ? "categorized" : "uncategorized";
}

/**
 * A refund linked to a purchase must point at a real outflow and, together with any other
 * refunds of that purchase, can't give back more than was paid.
 */
async function validateLinkedRefund(input: CreateTransactionInput, selfId?: string) {
  if (!input.linkedTransactionId || (input.kind !== "refund" && input.kind !== "reversal")) {
    return;
  }
  const original = await getTransactionRow(input.linkedTransactionId);
  if (!original ||original.id === selfId) {
    throw badRequest("The purchase this refund belongs to no longer exists.");
  }
  if (original.direction !== "outflow" ||original.kind === "transfer" ||original.kind === "card_payment"
  ) {
    throw badRequest("Only a purchase or payment can be refunded.");
  }
  if (original.status === "split") {
    // A refund can't tell which split line it belongs to, so it can't net out correctly.
    throw badRequest("A split transaction can't take a linked refund. Lower the split line that was refunded instead.");
  }
  if ((await billSharesOf(original.id)).length) {
    // Whose share came back is not something a refund can say, so the bill itself is corrected.
    throw badRequest("This bill is split with people. Edit it and lower the amount instead.");
  }
  const alreadyRefunded = asRecord<{ total: number }>(
    (await db
      .prepare(
        `SELECT COALESCE(SUM(amount_paise), 0) AS total
         FROM transactions
         WHERE linked_transaction_id = ? AND user_id = ? AND kind IN ('refund', 'reversal') AND id != ?`
      )
      .get(original.id, currentUserId(), selfId ?? ""))
  ).total;
  if (alreadyRefunded + input.amountPaise >original.amount_paise) {
    const left = Math.max(original.amount_paise - alreadyRefunded, 0);
    throw badRequest(
      left === 0
        ? "This purchase has already been fully refunded."
        : `Refunds can't add up to more than was paid. At most ₹${(left / 100).toLocaleString("en-IN")} is left to refund.`
    );
  }
}

export async function updateTransaction(id: string, input: UpdateTransactionInput) {
  const existing = await getTransactionRow(id);
  if (!existing) {
    throw notFound("Transaction not found.");
  }
  await refuseIfSettledByCardPayment(existing);
  const existingLoanPayment = await getLoanPaymentForTransaction(id);
  const existingAutopayPayment = await getAutopayPaymentForTransaction(id);
  const existingInvestmentPayment = await getInvestmentPaymentForTransaction(id);
  const existingVacationExpense = await getVacationExpenseForTransaction(id);
  const existingLentLoanId = await lentLoanIdForTransaction(id);
  const existingSplits = await getTransactionSplits(id);
  const existingShares = await billSharesOf(id);
  // Carried through the merge so that editing a payment's date or note leaves the installments it
  // settled exactly as they were, rather than silently dropping them.
  const existingCardEmiCharges = await cardEmiChargesForPayment(id);
  const patch = updateTransactionSchema.parse(input);
  if (Object.prototype.hasOwnProperty.call(patch, "loanId") && !patch.loanId) {
    patch.loanPaymentType = undefined;
  }

  const mergedInput: Record<string, unknown> = {
    batchId:existing.batch_id ?? undefined,
    date:existing.date,
    accountId:existing.account_id,
    method:existing.method,
    merchant:existing.merchant ?? undefined,
    note:existing.note ?? undefined,

    typeId:existing.type_id ?? undefined,
    subcategoryId:existing.subcategory_id ?? undefined,
    amountPaise:existing.amount_paise,
    direction:existing.direction,
    kind:existing.kind,
    transferAccountId:existing.transfer_account_id ?? undefined,
    linkedTransactionId:existing.linked_transaction_id ?? undefined,
    loanId: existingLoanPayment?.loan_id ?? undefined,
    loanPaymentType: existingLoanPayment?.payment_type ?? undefined,
    subscriptionId: existingAutopayPayment?.subscription_id ?? undefined,
    investmentId: existingInvestmentPayment?.investment_id ?? undefined,
    investmentQuantity: existingInvestmentPayment?.quantity ?? undefined,
    vacationId: existingVacationExpense?.vacation_id ?? undefined,
    lentLoanId: existingLentLoanId ?? undefined,
    cardEmiPayments: existingCardEmiCharges.length
      ? existingCardEmiCharges.map((charge) => ({ loanId: charge.loan_id, amountPaise: charge.amount_paise }))
      : undefined,
    splits:existingSplits.length ? existingSplits : undefined,
    sharedWith: existingShares.length
      ? existingShares.map((share) => ({ name: share.name, amountPaise: share.amount_paise }))
      : undefined
  };
  Object.assign(mergedInput, patch);
  // Null is the quantity cleared; the create schema spells that as absent.
  if (mergedInput.investmentQuantity === null) mergedInput.investmentQuantity = undefined;
  if (mergedInput.subcategoryId !== AUTOPAY_SUBCATEGORY_ID) {
    mergedInput.subscriptionId = undefined;
  }
  /* A payment moved out of Investment, or into a kind its holding is not, leaves the holding. */
  if (mergedInput.investmentId || mergedInput.newInvestment) {
    const subcategory = mergedInput.subcategoryId ? await getSubcategoryRow(String(mergedInput.subcategoryId)) : undefined;
    const type = subcategory ? await getCategoryTypeRow(subcategory.type_id) : undefined;
    const holding = mergedInput.investmentId
      ? asRecord<{ type: string; subcategory_id: string | null } | undefined>(
          await db
            .prepare("SELECT type, subcategory_id FROM investments WHERE id = ? AND user_id = ?")
            .get(mergedInput.investmentId, currentUserId())
        )
      : undefined;
    const fits =
      subcategory &&
      type?.behavior === "investment" &&
      (!holding || holdingIsOfKind({ type: holding.type, subcategoryId: holding.subcategory_id }, subcategory));
    if (!fits && !patch.investmentId && !patch.newInvestment) {
      mergedInput.investmentId = undefined;
      mergedInput.newInvestment = undefined;
    }
  }
  // Units go with a holding: a payment that leaves its holding leaves its grams or shares too.
  if (!mergedInput.investmentId && !mergedInput.newInvestment) {
    mergedInput.investmentQuantity = undefined;
  }
  if (mergedInput.kind !== "expense") {
    mergedInput.vacationId = undefined;
    mergedInput.sharedWith = undefined;
  }
  if (!LENDING_SUBCATEGORY_IDS.has(String(mergedInput.subcategoryId ?? ""))) {
    mergedInput.lentLoanId = undefined;
  }
  const merged = createTransactionSchema.parse(mergedInput);
  if (merged.kind !== "emi") {
    merged.loanId = undefined;
    merged.loanPaymentType = undefined;
  }
  if (merged.kind !== "card_payment") {
    merged.cardEmiPayments = undefined;
  }

  const account = await requireAccount(merged.accountId);
  const taxonomy = await resolveTransactionTaxonomy(merged);
  await validateTransactionAgainstAccounts(merged, account);
  await validateLinkedRefund(merged, id);

  const status = await transactionStatus(merged, taxonomy);

  await transaction(async () => {
    (await db.prepare(
      `UPDATE transactions
       SET batch_id = ?, date = ?, account_id = ?, method = ?, merchant = ?, note = ?,
           type_id = ?, subcategory_id = ?,
           amount_paise = ?, direction = ?, kind = ?, status = ?,
           transfer_account_id = ?, linked_transaction_id = ?, updated_at = CURRENT_TIMESTAMP
       WHERE id = ? AND user_id = ?`
    ).run(
      merged.batchId ?? null,
      merged.date,
      merged.accountId,
      merged.method,
      merged.merchant ?? null,
      merged.note ?? null,taxonomy.typeId,taxonomy.subcategoryId,
      merged.amountPaise,
      merged.direction,
      merged.kind,
      status,
      merged.transferAccountId ?? null,
      merged.linkedTransactionId ?? null,
      id,
      currentUserId()
    ));

    (await db.prepare("DELETE FROM transaction_splits WHERE transaction_id = ? AND user_id = ?").run(id, currentUserId()));
    if (merged.splits?.length) {
      await insertSplits(id, merged.splits);
    }

    (await db.prepare("DELETE FROM loan_payments WHERE transaction_id = ? AND user_id = ?").run(id, currentUserId()));
    await syncLoanPaymentForTransaction(id, merged);
    const nextLoanId = merged.loanId;
    const loanIdsToRefresh = new Set([existingLoanPayment?.loan_id, nextLoanId].filter(Boolean));
    for (const loanId of loanIdsToRefresh) {
      await refreshLoanPayments(loanId as string);
    }

    (await db.prepare("DELETE FROM autopay_payments WHERE transaction_id = ? AND user_id = ?").run(id, currentUserId()));
    await syncAutopayPaymentForTransaction(id, merged, existingAutopayPayment?.subscription_id);

    (await db.prepare("DELETE FROM investment_payments WHERE transaction_id = ? AND user_id = ?").run(id, currentUserId()));
    // Only a change to what was bought, for how much or when re-prices the stock: editing a note
    // on an old purchase must not undo a price set since.
    await syncInvestmentPaymentForTransaction(id, merged, {
      creating: false,
      reprice:
        merged.investmentId !== existingInvestmentPayment?.investment_id ||
        merged.amountPaise !== existing.amount_paise ||
        merged.date !== existing.date ||
        (merged.investmentQuantity ?? null) !== (existingInvestmentPayment?.quantity ?? null)
    });

    (await db.prepare("DELETE FROM vacation_expenses WHERE transaction_id = ? AND user_id = ?").run(id, currentUserId()));
    await syncVacationExpenseForTransaction(id, merged);

    (await db.prepare("DELETE FROM lent_loan_transactions WHERE transaction_id = ? AND user_id = ?").run(id, currentUserId()));
    /* A repayment left behind by a lent loan that was deleted can still have its date or note
       changed; it only has to name a loan once it becomes a repayment. */
    await syncLentLoanForTransaction(id, merged, {
      allowUnlinked: !existingLentLoanId && existing.subcategory_id === merged.subcategoryId
    });
    if (existingShares.length || merged.sharedWith?.length) await syncBillShares(id, merged, existingShares);

    await syncCardEmiCharges(id, merged, existing.transfer_account_id);
  });

  return {
    transaction: await getTransaction(id),
    duplicateCandidates: await findDuplicateCandidates({
      id,
      accountId: merged.accountId,
      date: merged.date,
      amountPaise: merged.amountPaise,
      direction: merged.direction
    })
  };
}

export async function deleteTransaction(id: string) {
  const existing = await getTransactionRow(id);
  if (existing) {
    await refuseIfSettledByCardPayment(existing);
  }
  const loanPayment = await getLoanPaymentForTransaction(id);
  // A payment takes the installments it settled with it, and they go first: the link between
  // them is a key on (transaction, owner), so letting the database blank it would blank the owner
  // along with it. Leaving them would be worse still -- each charge would stand on the card with
  // nothing paying it off.
  const settledCharges = await cardEmiChargesForPayment(id);
  const shares = await billSharesOf(id);
  let changed = 0;
  await transaction(async () => {
    for (const charge of settledCharges) {
      (await db.prepare("DELETE FROM transactions WHERE id = ? AND user_id = ?").run(charge.id, currentUserId()));
    }
    changed = Number(
      (await db.prepare("DELETE FROM transactions WHERE id = ? AND user_id = ?").run(id, currentUserId())).changes
    );
    await settleAfterShares(shares.map((share) => share.lent_loan_id));
  });
  if (changed === 0) {
    throw notFound("Transaction not found.");
  }
  const loansToRefresh = new Set(settledCharges.map((charge) => charge.loan_id));
  if (loanPayment) {
    loansToRefresh.add(loanPayment.loan_id);
  }
  for (const loanId of loansToRefresh) {
    await refreshLoanPayments(loanId);
  }
  return { ok: true };
}

/**
 * Delete a set of transactions in one go.
 *
 * Each goes through the single deletion, so everything that hangs off a transaction -- a card
 * payment's installments, a loan's schedule, a holding's figures -- is brought up to date exactly
 * as it would be one at a time. One that refuses is reported rather than taking the rest down
 * with it: a selection of thirty should not be lost because the twelfth is an installment that
 * belongs to a card payment.
 */
export async function deleteTransactions(ids: string[]) {
  const unique = [...new Set(ids)];
  if (!unique.length) {
    throw badRequest("Choose at least one transaction to delete.");
  }
  if (unique.length > 500) {
    throw badRequest("That is more than 500 transactions. Delete them in smaller batches.");
  }

  let deleted = 0;
  const kept: Array<{ id: string; reason: string }> = [];
  for (const id of unique) {
    try {
      // Each in its own transaction -- a savepoint, inside a request's -- so one that fails takes
      // back only its own work instead of leaving the rest to be silently rolled back at the end.
      await transaction(() => deleteTransaction(id));
      deleted += 1;
    } catch (error) {
      kept.push({ id, reason: error instanceof Error ? error.message : "Could not be deleted." });
    }
  }
  return { deleted, kept };
}

export async function getOverview(accountId?: string, month = currentMonth()) {
  const accounts = (await listAccounts()).filter((account) => !account.isArchived);
  const scopedAccounts = accountId
    ? accounts.filter((account) => account.id === accountId)
    : accounts;
  const monthly = await getMonthlyReport(accountId, month);

  // Compare like with like: part-way through the current month, measure last month only up to
  // the same day — otherwise 18 days would always look "down" against a full 31.
  const previousMonth = addMonths((await monthly).month, -1);
  const previousMonthDays = Number(monthEndDate(previousMonth).slice(8, 10));
  const isCurrentMonth =(await  monthly).month === currentMonth();
  const throughDay = isCurrentMonth
    ? Math.min(Number(currentIsoDate().slice(8, 10)), previousMonthDays)
    : previousMonthDays;
  const previous = await getMonthlyReport(
    accountId,
    previousMonth,
    `${previousMonth}-01`,
    `${previousMonth}-${String(throughDay).padStart(2, "0")}`
  );

  const uncategorized = asRecord<{ count: number }>(
    (await db
      .prepare(
        `SELECT COUNT(*) AS count
         FROM transactions
         WHERE user_id = ? AND status = 'uncategorized' ${accountId ? "AND account_id = ?" : ""}`
      )
      .get(...[currentUserId(), ...(accountId ? [accountId] : [])]))
  );

  // Money put into investments is saved, not spent: keep it out of the spending mix and
  // report it on its own. (Outflow still includes it, matching Reports.)
  const investmentTypeIds = new Set((await 
    monthly).types.filter((type) => type.behavior === "investment").map((type) => type.typeId)
  );
  const investedPaise =(await  monthly).types
    .filter((type) => investmentTypeIds.has(type.typeId))
    .reduce((sum, type) => sum + type.amountPaise, 0);
  const spendingCategories =(await  monthly).categories.filter(
    (category) => !category.typeId || !investmentTypeIds.has(category.typeId)
  );
  const spendingPaise = spendingCategories.reduce((sum, category) => sum + Math.max(category.amountPaise, 0), 0);

  /*
   * Spendable cash is the banks, and only the banks.
   *
   * A food card is money, but it is not money that can pay rent, a card bill or an EMI -- it
   * buys lunch at merchants that accept it. Folding it in here overstated the one figure this
   * page exists to be trusted on, with nothing on screen saying so, and the same number went on
   * to stand in for liquid cash and to divide the emergency runway. It is reported beside the
   * cash now rather than inside it, so the page states the restriction instead of hiding it.
   */
  const availableCashPaise = scopedAccounts
    .filter((account) => account.type === "bank")
    .reduce((sum, account) => sum + account.balancePaise, 0);
  const foodCardCashPaise = scopedAccounts
    .filter((account) => account.type === "food_card")
    .reduce((sum, account) => sum + account.balancePaise, 0);

  return {
    month,
    accounts: scopedAccounts,
    summary: {
      availableCashPaise,
      foodCardCashPaise,
      creditOutstandingPaise: scopedAccounts
        .filter((account) => account.type === "credit_card")
        .reduce((sum, account) => sum + account.outstandingPaise, 0),
      cardSpendingPaise: await cardSpendingForMonth((await monthly).month, accountId),
      totalSpendingPaise:(await  monthly).totalSpendingPaise,
      totalOutflowPaise:(await  monthly).totalOutflowPaise,
      totalInflowPaise:(await  monthly).totalInflowPaise,
      incomePaise:(await  monthly).incomePaise,
      spendingPaise,
      investedPaise,
      uncategorizedCount: uncategorized.count
    },
    comparison: {
      month: previousMonth,
      throughDay,
      partial: isCurrentMonth && throughDay < previousMonthDays,
      inflowPaise:previous.totalInflowPaise,
      outflowPaise:previous.totalOutflowPaise
    },
    /*
     * Every spending category, not the top few. `spendingPaise` above sums all of them, and the
     * overview's ring divides each slice by that total -- so publishing a truncated list drew a
     * ring that did not close, and the uncovered arc showed the track through as a grey wedge
     * with nothing in the legend to explain it. The client rolls the long tail into one named
     * remainder, which is a slice with a figure beside it rather than a hole.
     */
    categoryReport: spendingCategories.map((category) => ({
      ...category,
      share: spendingPaise > 0 ? Math.round((Math.max(category.amountPaise, 0) / spendingPaise) * 1000) / 10 : 0
    }))
  };
}


/**
 * What was spent on credit cards this month, EMIs excluded.
 *
 * An EMI installment is charged to the card like any other purchase, but it is a loan being
 * repaid rather than this month's spending, and it is the one thing the owner asked to keep out.
 * Refunds come off, because money handed back was not spent. A bill payment never appears here:
 * it leaves a bank, not the card, and the charges it settles were counted when they were made.
 */
async function cardSpendingForMonth(month: string, accountId?: string) {
  const params: SqlParam[] = [currentUserId(), `${month}-01`, monthEndDate(month)];
  if (accountId) params.push(accountId);
  return asRecord<{ total: number | null }>(
    (await db
      .prepare(
        `SELECT COALESCE(SUM(CASE WHEN t.direction = 'outflow' THEN t.amount_paise ELSE -t.amount_paise END), 0) AS total
         FROM transactions t
         JOIN accounts a ON a.id = t.account_id AND a.user_id = t.user_id
         WHERE t.user_id = ? AND t.date >= ? AND t.date <= ?
           AND a.type = 'credit_card'
           AND t.kind != 'emi'
           ${accountId ? "AND t.account_id = ?" : ""}`
      )
      .get(...params))
  ).total ?? 0;
}

export type WealthAllocationSegment = {
  key: string;
  label: string;
  color: string;
  valuePaise: number;
};

export type WealthSummary = {
  netWorth: {
    liquidPaise: number;
    /** A food card's balance: the household's money, but not money that can pay a bill. */
    restrictedPaise: number;
    investmentsPaise: number;
    liabilitiesPaise: number;
    netWorthPaise: number;
  };
  history: Array<{ month: string; netWorthPaise: number }>;
  allocation: WealthAllocationSegment[];
  cashflow: {
    incomePaise: number;
    expensePaise: number;
    savedPaise: number;
    savingsRatePercent: number | null;
  };
  runwayMonths: number | null;
};

export async function computeNetWorthNow() {
  /* Archived accounts stay out.
   *
   * The reverse was tried -- "archiving only hides", to match archived debt, which does keep
   * counting. Measured against the real database first, it would have added 3,61,873 to net
   * worth, and 3,50,000 of that sat in two entries with no transaction against them ever: an
   * opening balance typed in, never used, then archived to get rid of it. Archiving is being
   * used here to mean "this should not exist", so counting it would invent money.
   *
   * That leaves the inconsistency the review named -- an archived asset disappears while an
   * archived debt does not -- open on purpose, because closing it is a question about what
   * archiving should mean, and that is the owner's to answer, not this function's.
   */
  const accounts = (await listAccounts(true)).filter((account) => !account.isArchived);
  /* Liquid is the banks. A food card's balance is still the household's money and still counts
     toward what they are worth -- it is carried as `restrictedPaise` and added to the total
     below, so net worth does not move -- but it is not what "liquid" means, and it is not what
     an emergency can be paid out of. */
  const liquidPaise = accounts
    .filter((account) => account.type === "bank")
    .reduce((sum, account) => sum + account.balancePaise, 0);
  const restrictedPaise = accounts
    .filter((account) => account.type === "food_card")
    .reduce((sum, account) => sum + account.balancePaise, 0);
  // A card carrying a credit balance owes nothing; it is not a negative debt.
  const creditPaise = accounts
    .filter((account) => account.type === "credit_card")
    .reduce((sum, account) => sum + Math.max(account.outstandingPaise, 0), 0);
  // Not currentValuePaise: a paying holding's value includes credits already counted in the bank
  // balance below, and the same money must not be added twice.
  const investmentsPaise = (await listInvestments()).reduce((sum, item) => sum + item.netWorthValuePaise, 0);
  // Archiving hides a loan from the tracker; money still owed on it is still owed.
  const loanPaise = (await listLoans(true)).reduce((sum, loan) => sum + loan.outstandingPaise, 0);
  const liabilitiesPaise = creditPaise + loanPaise;
  return {
    liquidPaise,
    restrictedPaise,
    investmentsPaise,
    liabilitiesPaise,
    netWorthPaise: liquidPaise + restrictedPaise + investmentsPaise - liabilitiesPaise
  };
}

/**
 * @param accountId Narrows the figures that can honestly be narrowed.
 *
 * Cashflow and the runway are a month's movement, so one account has its own answer and the
 * Overview's own tiles already show it -- leaving them unscoped put "Outflow ₹74,705" in a tile
 * and "Outflow ₹2,34,747" in the panel below it, on one screen, for one filter. Net worth and
 * the allocation ring are a household's position: filtering those to a single bank would not
 * narrow a figure, it would answer a different question. They stay whole, and the page says so
 * in their headers rather than letting the reader assume the filter reached them.
 */
export async function getWealthSummary(accountId?: string): Promise<WealthSummary> {
  const month = currentMonth();
  const netWorth = await computeNetWorthNow();

  // Freeze this month's snapshot so a net-worth history builds over time.
  (await db.prepare(
    `INSERT INTO net_worth_snapshots
       (user_id, month, liquid_paise, investments_paise, liabilities_paise, net_worth_paise)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id, month) DO UPDATE SET
       liquid_paise = excluded.liquid_paise,
       investments_paise = excluded.investments_paise,
       liabilities_paise = excluded.liabilities_paise,
       net_worth_paise = excluded.net_worth_paise,
       captured_at = CURRENT_TIMESTAMP`
  ).run(
    currentUserId(),
    month,
    // Total cash, so the stored history stays comparable with the rows written before liquid
    // and restricted were told apart.
    netWorth.liquidPaise + netWorth.restrictedPaise,
    netWorth.investmentsPaise,
    netWorth.liabilitiesPaise,
    netWorth.netWorthPaise
  ));

  const history = asRecords<{ month: string; net_worth_paise: number }>(
    (await db
      .prepare("SELECT month, net_worth_paise FROM net_worth_snapshots WHERE user_id = ? ORDER BY month ASC")
      .all(currentUserId()))
  ).map((row) => ({ month: row.month, netWorthPaise: row.net_worth_paise }));

  // Asset allocation — where the wealth currently sits (positive holdings only).
  const investments = await listInvestments();
  // On the same basis as the investments figure above, not on what each holding is worth: a
  // paying holding's credits are already in the Cash slice, and counting them here as well would
  // make the slices add up to more than the wealth they are slicing.
  const byType = (types: string[]) =>
    investments.filter((item) => types.includes(item.type)).reduce((sum, item) => sum + item.netWorthValuePaise, 0);
  const allocation: WealthAllocationSegment[] = [
    {
      key: "cash",
      /*
       * Named for what it contains.
       *
       * This slice is every rupee of cash the household holds, which is the banks plus the food
       * cards -- correct for an allocation ring, and ₹2,200 larger than the "Available cash"
       * tile on the same page. Two numbers under one word was the terminology drift this very
       * change set out to remove, so the label carries the difference instead of hiding it.
       */
      label: netWorth.restrictedPaise > 0 ? "Cash & food cards" : "Cash",
      color: "#0284c7",
      valuePaise: netWorth.liquidPaise + netWorth.restrictedPaise
    },
    { key: "equity", label: "Equity (stocks + MF)", color: "#4f46e5", valuePaise: byType(["stocks", "mutual_funds"]) },
    { key: "gold", label: "Gold", color: "#d97706", valuePaise: byType(["gold"]) },
    { key: "realestate", label: "Real estate", color: "#0f766e", valuePaise: byType(["land", "property"]) },
    { key: "pf", label: "PF", color: "#059669", valuePaise: byType(["pf"]) },
    { key: "fd", label: "Fixed deposit", color: "#0891b2", valuePaise: byType(["fd"]) },
    { key: "bonds", label: "Bonds", color: "#6d5bd0", valuePaise: byType(["bonds"]) },
    { key: "post_office", label: "Post office", color: "#b45309", valuePaise: byType(["post_office"]) },
    { key: "other", label: "Other", color: "#64748b", valuePaise: byType(["other"]) }
  ].filter((segment) => segment.valuePaise > 0);

  // Cashflow this month, for whichever account the page is filtered to.
  const monthReport = await getMonthlyReport(accountId, month);
  const incomePaise =monthReport.totalInflowPaise;
  const expensePaise =monthReport.totalOutflowPaise;
  const savedPaise = incomePaise - expensePaise;
  const savingsRatePercent = calculateSavingsRatePercent(incomePaise, expensePaise);

  // Emergency-fund runway = liquid cash ÷ average monthly outflow over the trailing 3 months.
  // Promise.all, not `map` with an await inside: three months read at once rather than in a chain.
  const trailingExpenses = await Promise.all(
    [0, 1, 2].map(async (back) =>
      (await getMonthlyReport(accountId, addMonths(month, -back))).totalOutflowPaise
    )
  );
  const avgExpense = trailingExpenses.reduce((sum, value) => sum + value, 0) / trailingExpenses.length;
  /* Banks only, which is what liquidPaise now means. An emergency is rent, a card bill or a
     medical bill, and a food card pays none of them -- counting it here made the runway longer
     than the household actually has. */
  /*
   * Both halves of the ratio describe the same thing or neither does.
   *
   * The denominator above narrows with the filter, so the numerator has to as well: household
   * cash divided by one account's spending is not a number about anything. Filtered to a card,
   * there is no cash to run down and the runway is withheld rather than invented.
   */
  const runwayCashPaise = accountId
    ? (await listAccounts(true))
        .filter((account) => account.id === accountId && (account.type === "bank" || account.type === "food_card"))
        .reduce((sum, account) => sum + account.balancePaise, 0)
    : netWorth.liquidPaise;
  const runwayApplies = !accountId || runwayCashPaise > 0;
  const runwayMonths =
    avgExpense > 0 && runwayApplies ? Math.round((runwayCashPaise / avgExpense) * 10) / 10 : null;

  return {
    netWorth,
    history,
    allocation,
    cashflow: { incomePaise, expensePaise, savedPaise, savingsRatePercent },
    runwayMonths
  };
}

export type UpcomingPayment = {
  id: string;
  kind: "autopay" | "sip" | "loan" | "card";
  name: string;
  dueDate: string;
  daysAway: number;
  amountPaise: number;
  /**
   * Set when an AutoPay fell due and was not taken, naming the bank it would have come from.
   *
   * It stays listed rather than passing by silently: nothing was written, so without this the
   * month would simply look as though the subscription had never been due.
   */
  notCoveredBy?: string;
  /** Why it was not taken: the bank was short, or the bank has been archived. */
  heldBecause?: "short" | "archived";
};

export type UpcomingPayments = {
  windowDays: number;
  totalPaise: number;
  items: UpcomingPayment[];
};

function daysBetween(fromIso: string, toIso: string) {
  const [fy, fm, fd] = fromIso.split("-").map(Number);
  const [ty, tm, td] = toIso.split("-").map(Number);
  return Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / 86_400_000);
}

/** The next date on `billingDay` inside [today, today + windowDays] whose month isn't already paid. */
/**
 * The oldest payment this subscription owes that its bank cannot cover, if there is one.
 *
 * Read-only on purpose: this runs while a page is being drawn, and the money is taken elsewhere.
 * It asks the same question the debit does -- is the balance there now -- so the two agree.
 */
async function heldBackAutopay(
  subscription: AutopaySubscriptionSummary,
  paidMonths: Set<string>,
  today: string
) {
  if (!subscription.accountId) return null;
  const row = await requireAutopayRow(subscription.id);
  const due = autopayDueDates(row, today).filter((date) => !paidMonths.has(date.slice(0, 7)));
  if (!due.length) return null;
  const account = await getAccountRow(subscription.accountId);
  if (!account) return null;
  // An archived bank cannot be taken from however much is in it, so it is held for that reason
  // rather than for being short -- and it is held rather than passing by in silence.
  if (account.is_archived) {
    return { dueDate: due[0], accountName: account.name, reason: "archived" as const };
  }
  const balance = (await mapAccountWithBalance(account)).balancePaise;
  if (balance >= subscription.amountPaise) return null;
  return { dueDate: due[0], accountName: account.name, reason: "short" as const };
}

function nextMonthlyDueDate(
  billingDay: number,
  today: string,
  windowDays: number,
  paidMonths: Set<string>,
  isValid: (dueDate: string) => boolean
) {
  const [year, month] = today.split("-").map(Number);
  for (let offset = 0; offset <= 1; offset += 1) {
    const candidate = new Date(year, month - 1 + offset, 1);
    const daysInMonth = new Date(candidate.getFullYear(), candidate.getMonth() + 1, 0).getDate();
    candidate.setDate(Math.min(billingDay, daysInMonth));
    const dueDate = localIsoDate(candidate);
    const away = daysBetween(today, dueDate);
    if (away < 0 || away > windowDays) continue;
    if (paidMonths.has(dueDate.slice(0, 7)) || !isValid(dueDate)) continue;
    return { dueDate, daysAway: away };
  }
  return null;
}

/**
 * Payments expected to leave the user's accounts soon: AutoPay subscriptions (billed monthly on
 * their start-date day until they expire), loan EMIs (on the day of the most recent linked EMI, or
 * the entered EMI due day) and credit card bills (on the card's payment due day, for what is owed).
 * A month that already has a linked payment is treated as settled.
 */
export async function getUpcomingPayments(windowDays = 14, today = currentIsoDate()): Promise<UpcomingPayments> {
  const items: UpcomingPayment[] = [];

  for (const subscription of await listAutopaySubscriptions(false)) {
    if (subscription.status !== "active") continue;
    const paidMonths = new Set(
      asRecords<{ month: string }>(
        (await db
          .prepare(
            `SELECT DISTINCT substr(t.date, 1, 7) AS month
             FROM autopay_payments ap JOIN transactions t ON t.id = ap.transaction_id AND t.user_id = ap.user_id
             WHERE ap.subscription_id = ? AND ap.user_id = ?`
          )
          .all(subscription.id, currentUserId()))
      ).map((row) => row.month)
    );
    const due = nextMonthlyDueDate(
      Number(subscription.startDate.slice(8, 10)),
      today,
      windowDays,
      paidMonths,
      (dueDate) =>
        dueDate >= subscription.startDate &&
        dueDate < subscription.endDate &&
        !pausedOn(dueDate, subscription) &&
        // A quarterly or yearly subscription is on the start day only in its own months.
        debitsInMonth(subscription.startDate, dueDate.slice(0, 7), subscription.cadence)
    );
    // A subscription that pays itself may have fallen due and been held back for want of money.
    // That one is shown ahead of whatever comes next, and named: nothing was written, so this
    // listing is the only sign it is owed.
    const held = await heldBackAutopay(subscription, paidMonths, today);
    if (held) {
      items.push({
        id: subscription.id,
        kind: "autopay",
        name: subscription.name,
        amountPaise: subscription.amountPaise,
        dueDate: held.dueDate,
        daysAway: daysBetween(today, held.dueDate),
        notCoveredBy: held.accountName,
        heldBecause: held.reason
      });
    } else if (due) {
      /* A bank that has been archived will not cover the next one either, whether or not this
         month happens to be settled, so the listing says so rather than looking ordinary. */
      const funding = subscription.accountId ? await getAccountRow(subscription.accountId) : null;
      items.push({
        id: subscription.id,
        kind: "autopay",
        name: subscription.name,
        amountPaise: subscription.amountPaise,
        ...due,
        ...(funding?.is_archived ? { notCoveredBy: funding.name, heldBecause: "archived" as const } : {})
      });
    }
  }

  // A fund bought by instalments, listed when its next one is near and marked when its bank did
  // not cover the one already due.
  for (const fund of asRecords<InvestmentRow>(
    (await db
      .prepare(
        `SELECT ${INVESTMENT_COLUMNS} FROM investments
         WHERE user_id = ? AND sip_amount_paise IS NOT NULL AND sip_account_id IS NOT NULL
         ORDER BY created_at, id`
      )
      .all(currentUserId()))
  )) {
    const held = await heldBackSip(fund, today);
    if (held) {
      items.push({
        id: fund.id,
        kind: "sip",
        name: fund.name,
        amountPaise: fund.sip_amount_paise as number,
        dueDate: held.dueDate,
        daysAway: daysBetween(today, held.dueDate),
        notCoveredBy: held.accountName
      });
      continue;
    }
    const next = nextSipDueDate(fund);
    if (next) {
      const away = daysBetween(today, next);
      if (away >= 0 && away <= windowDays) {
        items.push({
          id: fund.id,
          kind: "sip",
          name: fund.name,
          amountPaise: fund.sip_amount_paise as number,
          dueDate: next,
          daysAway: away
        });
      }
    }
  }

  for (const loan of await listLoans(false)) {
    if (loan.outstandingPaise <= 0) continue;
    const emiDates = asRecords<{ date: string }>(
      (await db
        .prepare(
          `SELECT t.date AS date
           FROM loan_payments lp JOIN transactions t ON t.id = lp.transaction_id AND t.user_id = lp.user_id
           WHERE lp.loan_id = ? AND lp.user_id = ? AND lp.payment_type = 'emi'
           ORDER BY t.date DESC, t.id DESC`
        )
        .all(loan.id, currentUserId()))
    );
    // The day a real EMI landed beats the entered day; without either there is nothing to remind about.
    const dueDay = emiDates.length > 0 ? Number(emiDates[0].date.slice(8, 10)) : loan.emiDueDay;
    if (!dueDay) continue;
    const due = nextMonthlyDueDate(
      dueDay,
      today,
      windowDays,
      new Set(emiDates.map((row) => row.date.slice(0, 7))),
      () => true
    );
    if (due) {
      items.push({
        id: loan.id,
        kind: "loan",
        name: loan.name,
        amountPaise: Math.min(loan.monthlyEmiPaise, loan.outstandingPaise),
        ...due
      });
    }
  }

  for (const account of await listAccounts(false)) {
    if (account.type !== "credit_card" || !account.paymentDueDay) continue;
    // Nothing is owed, so nothing is due.
    if (account.outstandingPaise <= 0) continue;
    const paidMonths = new Set(
      asRecords<{ month: string }>(
        (await db
          .prepare(
            `SELECT DISTINCT substr(date, 1, 7) AS month
             FROM transactions
             WHERE kind = 'card_payment' AND transfer_account_id = ? AND user_id = ?`
          )
          .all(account.id, currentUserId()))
      ).map((row) => row.month)
    );
    const due = nextMonthlyDueDate(account.paymentDueDay, today, windowDays, paidMonths, () => true);
    if (due) {
      items.push({
        id: account.id,
        kind: "card",
        name: account.name,
        amountPaise: account.outstandingPaise,
        ...due
      });
    }
  }

  items.sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.name.localeCompare(b.name));
  return { windowDays, totalPaise: items.reduce((sum, item) => sum + item.amountPaise, 0), items };
}

export async function getBudgetPlan(month = currentMonth(), asOfDate = localIsoDate(new Date())): Promise<BudgetPlan> {
  const safeMonth = /^\d{4}-\d{2}$/.test(month) ? month : currentMonth();
  const start = `${safeMonth}-01`;
  const end = monthEndDate(safeMonth);
  const pace = budgetPace(safeMonth, asOfDate);
  const report = await getMonthlyReport(undefined, safeMonth);
  const actuals =await  await budgetActualMaps(report);
  const rows = await listBudgetRows(safeMonth);
  const history = rows.length > 0 ? await restOfMonthHistory(safeMonth, pace) : [];
  // What each category cost last month, so a plan can be set against what actually happened.
  const previousMonth = addMonths(safeMonth, -1);
  const previousActuals = await budgetActualMaps(
    await getMonthlyReport(undefined, previousMonth),
  );
  // And what each was budgeted last month, which is the figure "same as last month" copies.
  const previousRows = await listBudgetRows(previousMonth);
  const previousBudgets = new Map(
    previousRows.map((row) => [`${row.scope_type}:${row.scope_id}`, row.amount_paise])
  );
  const previousBudget = (scopeType: BudgetScopeType, scopeId: string) =>
    previousBudgets.get(`${scopeType}:${scopeId}`) ?? 0;
  // Promise.all: budgetLineFromRow asks the database, so the map yields promises. Spreading one
  // would put `then` into the object and lose every field.
  const lines = await Promise.all(
    rows.map(async (row) => ({
      ...(await budgetLineFromRow(row, actuals, pace, history)),
      previousActualPaise: scopeActual(previousActuals, row.scope_type, row.scope_id),
      previousBudgetPaise: previousBudget(row.scope_type, row.scope_id)
    }))
  );
  /* What "same as last month" would add, asked of the same rule the copy obeys rather than
     guessed from the line list -- a Type line last month can be blocked by a SubType line this
     month, which no set comparison would catch. */
  const blocks = await budgetOverlapRule(safeMonth);
  const missing = [];
  for (const row of previousRows) {
    if (!(await blocks(row.scope_type, row.scope_id))) {
      missing.push(row);
    }
  }
  const covered = new Set(lines.map((line) => `${line.scopeType}:${line.scopeId}`));
  const coveredTypeIds = new Set(lines.filter((line) =>line.scopeType === "type").map((line) =>line.typeId));
  const coveredSubcategoryIds = new Set(
    lines.filter((line) =>line.scopeType === "subcategory" &&line.subcategoryId).map((line) =>line.subcategoryId)
  );
  const unplannedActualPaise =report.types.reduce((sum, type) => {
    if (!BUDGETABLE_BEHAVIORS.has(type.behavior as TaxonomyBehavior) || coveredTypeIds.has(type.typeId)) {
      return sum;
    }
    return (
      sum +
      type.subcategories.reduce(
        (subSum, subcategory) =>
          coveredSubcategoryIds.has(subcategory.subcategoryId) ? subSum : subSum + subcategory.amountPaise,
        0
      )
    );
  }, 0);

  return {
    month: safeMonth,
    previousMonth,
    start,
    end,
    asOfDate: pace.asOfDate,
    dayOfMonth: pace.dayOfMonth,
    daysInMonth: pace.daysInMonth,
    elapsedPercent: pace.elapsedPercent,
    totals: {
      amountPaise: lines.reduce((sum, line) => sum +line.amountPaise, 0),
      actualPaise: lines.reduce((sum, line) => sum +line.actualPaise, 0),
      remainingPaise: lines.reduce((sum, line) => sum +line.remainingPaise, 0),
      projectedPaise: lines.reduce((sum, line) => sum +line.projectedPaise, 0),
      safeCount: lines.filter((line) =>line.status === "safe").length,
      watchCount: lines.filter((line) =>line.status === "watch").length,
      criticalCount: lines.filter((line) =>line.status === "critical").length,
      overCount: lines.filter((line) =>line.status === "over").length,
      unplannedActualPaise
    },
    lines,
    availableScopes: await Promise.all(
      (await listBudgetScopes(safeMonth))
        .filter((scope) => !covered.has(`${scope.scopeType}:${scope.scopeId}`))
        .map(async (scope) => ({
          ...scope,
          previousActualPaise: scopeActual(previousActuals, scope.scopeType, scope.scopeId),
          previousBudgetPaise: previousBudget(scope.scopeType, scope.scopeId)
        }))
    ),
    previousPlan: {
      month: previousMonth,
      lineCount: previousRows.length,
      amountPaise: previousRows.reduce((sum, row) => sum + row.amount_paise, 0),
      missingCount: missing.length,
      missingAmountPaise: missing.reduce((sum, row) => sum + row.amount_paise, 0)
    }
  };
}

export async function createBudgetLine(input: CreateBudgetLineInput): Promise<BudgetLineSummary> {
  const parsed = createBudgetLineSchema.parse(input);
  const scope = await resolveBudgetScope(parsed.scopeType, parsed.scopeId);
  await ensureNoBudgetOverlap(parsed.month, parsed.scopeType, parsed.scopeId);
  const id = randomUUID();

  try {
    (await db.prepare(
      `INSERT INTO budget_lines
         (id, month, scope_type, scope_type_id, scope_subcategory_id, amount_paise, user_id)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      parsed.month,
      parsed.scopeType,
      parsed.scopeType === "type" ?scope.scopeId : null,
      parsed.scopeType === "subcategory" ?scope.scopeId : null,
      parsed.amountPaise,
      currentUserId()
    ));
  } catch (error) {
    if (error instanceof Error && error.message.includes("UNIQUE")) {
      throw badRequest(`${scope.name} already has a budget for ${parsed.month}.`);
    }
    throw error;
  }

  return getBudgetLine(id);
}

/**
 * Starts a month from last month's plan: copies every previous-month line this month doesn't
 * already cover, at last month's amount.
 *
 * A line is skipped only for a reason this asks about first -- it overlaps something already set
 * this month, or its category is gone. Anything else that goes wrong is a fault, and it is raised
 * instead of being counted as a skip, because `skippedCount` is read by the page as "you already
 * have these" and a database error reported as that is a lie the reader cannot see through.
 */
export async function copyBudgetFromPreviousMonth(month: string) {
  const safeMonth = createBudgetLineSchema.shape.month.parse(month);
  const previousMonth = addMonths(safeMonth, -1);
  let copiedCount = 0;
  let skippedCount = 0;

  await transaction(async () => {
    /* This month's lines are read once. Inserting one of last month's cannot change the answer
       for another, because two lines that coexisted last month do not overlap each other -- the
       same rule stopped them being created. `taken` is the belt to that braces: a pair of rows
       that predates the rule still cannot be copied in twice. */
    const blocks = await budgetOverlapRule(safeMonth);
    const taken = new Set<string>();
    for (const row of await listBudgetRows(previousMonth)) {
      if (taken.has(`${row.scope_type}:${row.scope_id}`) || (await blocks(row.scope_type, row.scope_id))) {
        skippedCount += 1;
        continue;
      }
      taken.add(`${row.scope_type}:${row.scope_id}`);
      (await db.prepare(
        `INSERT INTO budget_lines
           (id, month, scope_type, scope_type_id, scope_subcategory_id, amount_paise, user_id)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      ).run(
        randomUUID(),
        safeMonth,
        row.scope_type,
        row.scope_type === "type" ? row.scope_id : null,
        row.scope_type === "subcategory" ? row.scope_id : null,
        row.amount_paise,
        currentUserId()
      ));
      copiedCount += 1;
    }
  });

  return { month: safeMonth, fromMonth: previousMonth, copiedCount, skippedCount };
}

export async function updateBudgetLine(id: string, input: UpdateBudgetLineInput): Promise<BudgetLineSummary> {
  const parsed = updateBudgetLineSchema.parse(input);
  const current = await requireBudgetLineRow(id);

  (await db.prepare(
    `UPDATE budget_lines
     SET amount_paise = ?,
         updated_at = CURRENT_TIMESTAMP
     WHERE id = ? AND user_id = ?`
  ).run(parsed.amountPaise ??(await  current).amount_paise, id, currentUserId()));

  return getBudgetLine(id);
}

export async function deleteBudgetLine(id: string) {
  const result = (await db.prepare("DELETE FROM budget_lines WHERE id = ? AND user_id = ?").run(id, currentUserId()));
  if (result.changes === 0) {
    throw notFound("Budget line not found.");
  }
  return { ok: true };
}

/** One point along a Reports chart: a week of one month, a month, or a year. */
function trendPeriod(label: string, title: string, start: string, end: string): TrendPeriod {
  return { label, title, start, end, partial: currentIsoDate() < end };
}

/**
 * The points a Reports chart runs along, and the years there are to choose from, newest first.
 *
 * Month on month is the twelve months up to this one unless a year is asked for, and a year that is
 * over has all twelve of its months. It used to be this January to today and nothing else, so on
 * New Year's Day the whole of the year before went out of reach.
 */
async function trendPeriods(mode: TrendMode, { year, month }: TrendWindow) {
  const thisMonth = currentMonth();
  const thisYear = Number(thisMonth.slice(0, 4));
  const firstRow = asRecord<{ first: string | null }>(
    (await db.prepare("SELECT MIN(date) AS first FROM transactions WHERE user_id = ?").get(currentUserId()))
  );
  const firstYear = firstRow?.first ? Number(firstRow.first.slice(0, 4)) : thisYear;
  // Ten years at most, so one payment dated 1926 by mistake does not draw a century.
  const startYear = Math.max(Math.min(firstYear, thisYear), thisYear - 9);
  const years = Array.from({ length: thisYear - startYear + 1 }, (_, index) => thisYear - index);

  if (mode === "year") {
    const periods = [...years].reverse().map((each) => trendPeriod(String(each), String(each), `${each}-01-01`, `${each}-12-31`));
    return { years, year: null, periods };
  }

  if (mode === "week") {
    // Within one month, in 7-day windows: every week of a year is too many points to read.
    const inMonth = /^\d{4}-\d{2}$/.test(month ?? "") ? (month as string) : thisMonth;
    const lastDay = Number(monthEndDate(inMonth).slice(8, 10));
    const name = new Date(Number(inMonth.slice(0, 4)), Number(inMonth.slice(5)) - 1, 1).toLocaleDateString("en-IN", { month: "long", year: "numeric" });
    const periods: TrendPeriod[] = [];
    for (let startDay = 1; startDay <= lastDay; startDay += 7) {
      const endDay = Math.min(startDay + 6, lastDay);
      periods.push(
        trendPeriod(
          `${startDay}-${endDay}`,
          `${startDay} to ${endDay} ${name}`,
          `${inMonth}-${String(startDay).padStart(2, "0")}`,
          `${inMonth}-${String(endDay).padStart(2, "0")}`
        )
      );
    }
    return { years, year: null, periods };
  }

  const shownYear = year && year <= thisYear ? year : null;
  const first = shownYear ? `${shownYear}-01` : addMonths(thisMonth, -11);
  const periods = Array.from({ length: 12 }, (_, index) => addMonths(first, index))
    .filter((each) => each <= thisMonth)
    .map((each) => {
      const date = new Date(Number(each.slice(0, 4)), Number(each.slice(5)) - 1, 1);
      return trendPeriod(
        date.toLocaleDateString("en-IN", { month: "short" }),
        date.toLocaleDateString("en-IN", { month: "long", year: "numeric" }),
        `${each}-01`,
        monthEndDate(each)
      );
    });
  return { years, year: shownYear, periods };
}

function rowsWithin(rows: ReportSourceRow[], { start, end }: { start: string; end: string }) {
  return rows.filter((row) => row.date >= start && row.date <= end);
}

/** What every Type and SubType came to in each period, read once and added up as the report does. */
export async function getTrendReport(
  accountId: string | undefined,
  mode: TrendMode,
  window: TrendWindow = {}
): Promise<TrendReport> {
  const { years, year, periods } = await trendPeriods(mode, window);
  const rows = await reportRows(periods[0].start, periods[periods.length - 1].end, accountId);
  const types = new Map<string, TrendLine & { behavior: string; subcategories: Map<string, TrendLine> }>();
  const lineIn = <T extends TrendLine>(lines: Map<string, T>, id: string, blank: () => T) => {
    const line = lines.get(id) ?? blank();
    lines.set(id, line);
    return line;
  };
  const nothing = () => periods.map(() => 0);

  periods.forEach((period, index) => {
    for (const type of addUpReport(rowsWithin(rows, period)).typeRows) {
      // A balance correction is neither spending nor income, so it is not a line beside them.
      if (NEUTRAL_BEHAVIORS.has(type.behavior)) continue;
      const line = lineIn(types, type.typeId, () => ({
        id: type.typeId,
        name: type.name,
        behavior: type.behavior,
        amounts: nothing(),
        subcategories: new Map()
      }));
      line.amounts[index] = type.amountPaise;
      for (const item of type.subcategories) {
        lineIn(line.subcategories, item.subcategoryId, () => ({ id: item.subcategoryId, name: item.name, amounts: nothing() }))
          .amounts[index] = item.amountPaise;
      }
    }
  });

  return {
    mode,
    years,
    year,
    periods,
    types: [...types.values()].map((type) => ({ ...type, subcategories: [...type.subcategories.values()] }))
  };
}

/**
 * Every budget against what was spent on it, period by period, with all of them together first.
 *
 * Budgets are kept by month. Within one, each week is what had been spent by its end against the
 * whole month's: a share of it for each week called rent far over in the week it was paid. A
 * year's is the months that had one, and is set against the spending of those same months: two
 * months of budget beside twelve months of spending would always read as far over.
 */
export async function getBudgetTrendReport(
  accountId: string | undefined,
  mode: TrendMode,
  window: TrendWindow = {}
): Promise<BudgetTrendReport> {
  const { years, year, periods: along } = await trendPeriods(mode, window);
  const start = along[0].start;
  const end = along[along.length - 1].end;
  const periods =
    mode !== "week"
      ? along
      : along.map((week) => {
          const day = new Date(Number(week.end.slice(0, 4)), Number(week.end.slice(5, 7)) - 1, Number(week.end.slice(8)));
          const until = (month: "short" | "long") => day.toLocaleDateString("en-IN", { day: "numeric", month });
          return { ...week, start, label: until("short"), title: `Up to ${until("long")} ${week.end.slice(0, 4)}` };
        });
  // A budget set ahead for a month still to come has nothing to be held against yet.
  const lastMonth = [end.slice(0, 7), currentMonth()].sort()[0];
  const budgetRows = asRecords<{ month: string; scope: string; name: string; amount_paise: number }>(
    (await db
      .prepare(
        `SELECT b.month, b.scope_type || ':' || COALESCE(b.scope_type_id, b.scope_subcategory_id) AS scope,
                COALESCE(t.name, s.name) AS name, b.amount_paise
         FROM budget_lines b
         LEFT JOIN category_types t ON t.id = b.scope_type_id AND t.user_id = b.user_id
         LEFT JOIN subcategories s ON s.id = b.scope_subcategory_id AND s.user_id = b.user_id
         WHERE b.user_id = ? AND b.month >= ? AND b.month <= ?`
      )
      .all(currentUserId(), start.slice(0, 7), lastMonth))
  );
  const rows = await reportRows(start, end, accountId);

  /* A longer period is made of its months so far, so that a year can leave out the ones that had no
     budget. A week still to come is made of nothing. */
  const pieces = periods.map((period, index) =>
    mode === "week"
      ? along[index].start <= currentIsoDate() ? [period] : []
      : Array.from({ length: mode === "year" ? 12 : 1 }, (_, index) => addMonths(period.start.slice(0, 7), index))
          .filter((each) => each <= lastMonth)
          .map((each) => ({ start: `${each}-01`, end: monthEndDate(each) }))
  );
  const spentIn = await Promise.all(
    pieces.map((each) => Promise.all(each.map((piece) => budgetActualMaps({ types: addUpReport(rowsWithin(rows, piece)).typeRows }))))
  );

  const scopes = new Map(budgetRows.map((row) => [row.scope, row.name]));
  const budgets = [...scopes].map(([id, name]): BudgetTrendLine => {
    const [scopeType, scopeId] = [id.slice(0, id.indexOf(":")), id.slice(id.indexOf(":") + 1)];
    const inMonth = new Map(budgetRows.filter((row) => row.scope === id).map((row) => [row.month, row.amount_paise]));
    const points = pieces.map((each, index) => {
      const spent = each.map((_, piece) => scopeActual(spentIn[index][piece], scopeType, scopeId));
      const planned = each.map((piece) => inMonth.get(piece.start.slice(0, 7)) ?? null);
      const sum = (amounts: number[]) => amounts.reduce((total, amount) => total + amount, 0);
      return planned.every((amount) => amount === null)
        ? { budget: null, actual: null }
        : {
            budget: sum(planned.map((amount) => amount ?? 0)),
            actual: sum(spent.filter((_, piece) => planned[piece] !== null))
          };
    });
    return { id, name, budget: points.map((point) => point.budget), actual: points.map((point) => point.actual) };
  });
  budgets.sort((a, b) => a.name.localeCompare(b.name));

  return {
    mode,
    years,
    year,
    periods,
    budgets: budgets.length > 1 ? [budgetsTogether(budgets, "all", "All budgets"), ...budgets] : budgets
  };
}

export type PaymentHistorySource = "loan" | "autopay" | "mutual_fund";

export type PaymentHistory = {
  source: string;
  id: string;
  year: number;
  months: boolean[];
};

const PAYMENT_HISTORY_SOURCES = new Set<PaymentHistorySource>(["loan", "autopay", "mutual_fund"]);

/**
 * What a credit card was used for, month by month, for the last six calendar months.
 *
 * The owner asked for a card's history and pointed at a screen headed "Past bills". Those are two
 * different figures here, and the one chosen is spending: what went **onto** the card in a month,
 * not what was paid **off** it. It is the reading that moves month to month and the one the
 * picture was showing.
 *
 * There is no statement cycle anywhere in this application, so a month is a calendar month. That
 * is a real limitation rather than a simplification, and the panel says so rather than letting a
 * reader assume their bank's cycle.
 *
 * What counts, decided from the data and not from the picture:
 *
 *   - Anything booked to the card and going out: purchases, charges, EMI instalments.
 *   - Less anything credited back to it, so a refund reduces the month it landed in.
 *   - Never a card payment. Its `account_id` is the bank it was paid from and the card is only
 *     its `transfer_account_id`, so the filter excludes it by construction; the kind is named
 *     as well, so a future payment written the other way round still cannot inflate a month.
 *   - Never a balance adjustment. This application already holds that an adjustment is neither
 *     spending nor income -- it corrects a figure rather than describing a month.
 *
 * The average is of **completed** months, so the part-finished current one cannot drag a line
 * that exists to be compared against. It starts at the first month the card was actually used:
 * months before that are not months you spent nothing on it, they are months it was not yours
 * yet, and averaging them in says the card is quieter than it is. A single month is not an
 * average and is returned as null.
 */
export type CardSpendMonth = { month: string; spentPaise: number };

export type CardSpendHistory = {
  accountId: string;
  months: CardSpendMonth[];
  averagePaise: number | null;
  averagedMonths: number;
};

export async function getCardSpendHistory(
  accountId: string,
  monthCount = 6,
  asOf = currentIsoDate()
): Promise<CardSpendHistory> {
  const account = await getAccountRow(accountId);
  if (!account) throw notFound("Account not found.");
  if (account.type !== "credit_card") {
    throw badRequest("Only a credit card has a spending history to show.");
  }

  const span = Math.min(Math.max(Math.trunc(monthCount) || 0, 1), 24);
  const currentMonth = asOf.slice(0, 7);
  const firstMonth = addMonths(currentMonth, -(span - 1));

  const rows = asRecords<{ month: string; spent: string | number }>(
    (await db
      .prepare(
        `SELECT substr(date, 1, 7) AS month,
                SUM(CASE WHEN direction = 'outflow' THEN amount_paise ELSE -amount_paise END) AS spent
         FROM transactions
         WHERE user_id = ?
           AND account_id = ?
           AND kind NOT IN ('adjustment', 'card_payment')
           AND substr(date, 1, 7) >= ?
           AND substr(date, 1, 7) <= ?
         GROUP BY substr(date, 1, 7)`
      )
      .all(currentUserId(), accountId, firstMonth, currentMonth))
  );

  const found = new Map(rows.map((row) => [row.month, Number(row.spent) || 0]));
  const months: CardSpendMonth[] = [];
  for (let index = 0; index < span; index += 1) {
    const month = addMonths(firstMonth, index);
    /* A month the card was not used is zero, not missing: the panel has to be able to draw it. */
    months.push({ month, spentPaise: Math.max(found.get(month) ?? 0, 0) });
  }

  const completed = months.slice(0, -1);
  const firstUsed = completed.findIndex((entry) => entry.spentPaise > 0);
  const averaged = firstUsed === -1 ? [] : completed.slice(firstUsed);
  const averagePaise =
    averaged.length >= 2
      ? Math.round(averaged.reduce((sum, entry) => sum + entry.spentPaise, 0) / averaged.length)
      : null;

  return { accountId, months, averagePaise, averagedMonths: averaged.length >= 2 ? averaged.length : 0 };
}

export async function getPaymentHistory(
  source: PaymentHistorySource,
  id: string,
  year: number
): Promise<PaymentHistory> {
  if (!PAYMENT_HISTORY_SOURCES.has(source)) {
    throw badRequest("Unknown payment history source.");
  }

  const safeYear = Math.min(Math.max(Math.trunc(Number(year) || 0), 2000), 2100);
  const yearText = String(safeYear);

  let rows: Array<{ month: string }>;
  if (source === "loan") {
    rows = asRecords<{ month: string }>(
      (await db
        .prepare(
          `SELECT DISTINCT substr(t.date, 6, 2) AS month
           FROM transactions t
           JOIN loan_payments lp ON lp.transaction_id = t.id AND lp.user_id = t.user_id
           WHERE lp.loan_id = ? AND t.user_id = ? AND substr(t.date, 1, 4) = ?`
        )
        .all(id, currentUserId(), yearText))
    );
  } else if (source === "autopay") {
    rows = asRecords<{ month: string }>(
      (await db
        .prepare(
          `SELECT DISTINCT substr(t.date, 6, 2) AS month
           FROM transactions t
           JOIN autopay_payments ap ON ap.transaction_id = t.id AND ap.user_id = t.user_id
           WHERE ap.subscription_id = ? AND t.user_id = ? AND substr(t.date, 1, 4) = ?`
        )
        .all(id, currentUserId(), yearText))
    );
  } else {
    // A month ticks only when a Mutual-Funds investment transaction is explicitly
    // linked to THIS holding (via the investment picker), mirroring AutoPay/loan linking.
    // Money going in, that is: a fund's IDCW payout is linked to it too, and is not an instalment.
    rows = asRecords<{ month: string }>(
      (await db
        .prepare(
          `SELECT DISTINCT substr(t.date, 6, 2) AS month
           FROM transactions t
           JOIN investment_payments iph ON iph.transaction_id = t.id AND iph.user_id = t.user_id
           WHERE iph.investment_id = ? AND t.user_id = ? AND substr(t.date, 1, 4) = ?
             AND t.direction = 'outflow'`
        )
        .all(id, currentUserId(), yearText))
    );
  }

  const months = Array.from({ length: 12 }, () => false);
  for (const row of rows) {
    const index = Number(row.month) - 1;
    if (index >= 0 && index < 12) {
      months[index] = true;
    }
  }

  return { source, id, year: safeYear, months };
}

/** Every transaction line between two dates, with the Type and SubType each belongs to. */
async function reportRows(start: string, end: string, accountId?: string) {
  const params: SqlParam[] = [currentUserId(), start, end];
  const accountFilter = accountId ? "AND (t.account_id = ? OR t.transfer_account_id = ?)" : "";
  if (accountId) {
    params.push(accountId, accountId);
  }

  return asRecords<ReportSourceRow>(
    (await db
      .prepare(
        `SELECT t.date, t.kind, t.direction, ${ownShareSql} AS amount_paise, t.transfer_account_id,
                tt.id AS type_id, tt.name AS type_name, tt.behavior AS type_behavior,
                tt.icon AS type_icon, tt.color AS type_color,
                ts.id AS subcategory_id, ts.name AS subcategory_name,
                ts.icon AS subcategory_icon, ts.color AS subcategory_color,
                ota.name AS transfer_account_name,
                ott.id AS original_type_id, ott.name AS original_type_name,
                ott.behavior AS original_type_behavior, ott.icon AS original_type_icon,
                ott.color AS original_type_color,
                ots.id AS original_subcategory_id, ots.name AS original_subcategory_name,
                ots.icon AS original_subcategory_icon, ots.color AS original_subcategory_color,
                st.id AS split_type_id, st.name AS split_type_name,
                st.behavior AS split_type_behavior, st.icon AS split_type_icon,
                st.color AS split_type_color,
                ss.id AS split_subcategory_id, ss.name AS split_subcategory_name,
                ss.icon AS split_subcategory_icon, ss.color AS split_subcategory_color,
                s.amount_paise AS split_amount_paise
         FROM transactions t
         LEFT JOIN category_types tt ON tt.id = t.type_id AND tt.user_id = t.user_id
         LEFT JOIN subcategories ts ON ts.id = t.subcategory_id AND ts.user_id = t.user_id
         LEFT JOIN accounts ota ON ota.id = t.transfer_account_id AND ota.user_id = t.user_id
         LEFT JOIN transactions original ON original.id = t.linked_transaction_id
                                        AND original.user_id = t.user_id
         LEFT JOIN category_types ott ON ott.id = original.type_id AND ott.user_id = t.user_id
         LEFT JOIN subcategories ots ON ots.id = original.subcategory_id AND ots.user_id = t.user_id
         LEFT JOIN transaction_splits s ON s.transaction_id = t.id AND s.user_id = t.user_id
         LEFT JOIN subcategories ss ON ss.id = s.subcategory_id AND ss.user_id = t.user_id
         LEFT JOIN category_types st ON st.id = ss.type_id AND st.user_id = t.user_id
         WHERE t.user_id = ? AND t.date >= ? AND t.date <= ?
           ${accountFilter}`
      )
      .all(...params))
  );
}

/** What a set of transaction lines comes to, by Type and SubType: the one rule every report is added up by. */
function addUpReport(rows: ReportSourceRow[]) {
  const typeTotals = new Map<string, ReportTypeAccumulator>();
  const subcategoryTotals = new Map<string, ReportSubcategoryAccumulator>();
  let totalSpending = 0;

  for (const row of rows) {
    const bucket = reportBucket(row);
    const sign = reportSign(row);
    const amount = row.split_amount_paise ?? row.amount_paise;
    const lineAmount = amount * sign;

    if (sign === 0 || lineAmount === 0) {
      continue;
    }

    // Self transfers only move money between the user's own accounts, and a credit-card
    // payment only settles a balance whose charges were already counted as spending when
    // they were made. Counting either would double-count, so both stay out of every
    // report figure.
    // Money lent out and paid back is the owner's money moving, not spending or income.
    if (
      bucket.subcategoryId === SELF_TRANSFER_SUBCATEGORY_ID ||
      LENDING_SUBCATEGORY_IDS.has(bucket.subcategoryId) ||
      bucket.behavior === "card_payment"
    ) {
      continue;
    }

    const typeCurrent =
      typeTotals.get(bucket.typeId) ??
      {
        typeId: bucket.typeId,
        name: bucket.typeName,
        behavior: bucket.behavior,
        icon: bucket.typeIcon,
        color: bucket.typeColor,
        amountPaise: 0,
        subcategories: new Map<string, ReportSubcategoryAccumulator>()
      };
    const subCurrent =
      typeCurrent.subcategories.get(bucket.subcategoryId) ??
      {
        subcategoryId: bucket.subcategoryId,
        behavior: bucket.behavior,
        name: bucket.subcategoryName,
        icon: bucket.subcategoryIcon,
        color: bucket.subcategoryColor,
        amountPaise: 0
      };

    typeCurrent.amountPaise += lineAmount;
    subCurrent.amountPaise += lineAmount;
    typeCurrent.subcategories.set(bucket.subcategoryId, subCurrent);
    typeTotals.set(bucket.typeId, typeCurrent);

    const flatSub =
      subcategoryTotals.get(bucket.subcategoryId) ??
      {
        subcategoryId: bucket.subcategoryId,
        typeId: bucket.typeId,
        behavior: bucket.behavior,
        name: bucket.subcategoryName,
        icon: bucket.subcategoryIcon,
        color: bucket.subcategoryColor,
        amountPaise: 0
      };
    flatSub.amountPaise += lineAmount;
    subcategoryTotals.set(bucket.subcategoryId, flatSub);

    if (
      bucket.behavior === "expense" ||
      bucket.behavior === "loan" ||
      bucket.behavior === "investment" ||
      bucket.behavior === "uncategorized"
    ) {
      totalSpending += lineAmount;
    }
  }

  const typeRows = Array.from(typeTotals.values())
    .map((type) => {
      const subcategories = Array.from(type.subcategories.values())
        .filter((item) => item.amountPaise > 0)
        .sort((a, b) => b.amountPaise - a.amountPaise);
      const typeAmount = subcategories.reduce((sum, item) => sum + item.amountPaise, 0);

      return {
        typeId: type.typeId,
        name: type.name,
        behavior: type.behavior,
        icon: type.icon,
        color: type.color,
        amountPaise: typeAmount,
        share: 0,
        subcategories: subcategories.map((item) => ({
          ...item,
          share: typeAmount > 0 ? Math.max(0, Math.round((item.amountPaise / typeAmount) * 100)) : 0
        }))
      };
    })
    .filter((type) => type.amountPaise > 0)
    .sort((a, b) => b.amountPaise - a.amountPaise);

  return { typeRows, subcategoryTotals, totalSpending };
}

export async function getMonthlyReport(
  accountId?: string,
  month = currentMonth(),
  from?: string,
  to?: string
) {
  const range = resolveReportRange(month, from, to);
  const { start, end } = range;
  const params: SqlParam[] = [currentUserId(), start, end];
  const accountFilter = accountId ? "AND (t.account_id = ? OR t.transfer_account_id = ?)" : "";
  if (accountId) {
    params.push(accountId, accountId);
  }

  const rows = await reportRows(start, end, accountId);

  const { typeRows, subcategoryTotals, totalSpending } = addUpReport(rows);

  const totals = asRecord<{
    income: number | null;
    loan: number | null;
    investment: number | null;
  }>(
    (await db
      .prepare(
        `SELECT
           SUM(CASE WHEN kind = 'income' AND direction = 'inflow' THEN amount_paise ELSE 0 END) AS income,
           SUM(CASE WHEN kind = 'emi' AND direction = 'outflow' THEN amount_paise ELSE 0 END) AS loan,
           SUM(CASE WHEN kind = 'investment' AND direction = 'outflow' THEN amount_paise ELSE 0 END) AS investment
         FROM transactions t
         WHERE t.user_id = ? AND t.date >= ? AND t.date <= ?
           ${accountFilter}`
      )
      .get(...params))
  );

  const positiveTotal = typeRows.reduce((sum, type) => sum + type.amountPaise, 0);
  const reportTypes = typeRows.map((type) => ({
    ...type,
    share: positiveTotal > 0 ? Math.max(0, Math.round((type.amountPaise / positiveTotal) * 100)) : 0
  }));

  const categoryRows = Array.from(subcategoryTotals.values())
    .filter(
      (row) =>
        row.amountPaise > 0 &&
        (row.behavior === "expense" ||
          row.behavior === "loan" ||
          row.behavior === "investment" ||
          row.behavior === "uncategorized")
    )
    .sort((a, b) => b.amountPaise - a.amountPaise);
  const categoryTotalPaise = categoryRows.reduce((sum, row) => sum + row.amountPaise, 0);
  /* A correction is neither side of the month: it is not money that left and not money that
     arrived, so it is out of both totals as well as out of the spending mix above. */
  const totalOutflowPaise = reportTypes.reduce(
    (sum, type) =>
      INFLOW_BEHAVIORS.has(type.behavior) || NEUTRAL_BEHAVIORS.has(type.behavior) ? sum : sum + type.amountPaise,
    0
  );
  // Inflow uses the same behaviour rule the Reports page applies (Income + Refund), so
  // the Overview and Reports figures always agree.
  const totalInflowPaise = reportTypes.reduce(
    (sum, type) => (INFLOW_BEHAVIORS.has(type.behavior) ? sum + type.amountPaise : sum),
    0
  );

  return {
    month: range.month,
    start,
    end,
    totalSpendingPaise: Math.max(0, totalSpending),
    totalOutflowPaise: Math.max(0, totalOutflowPaise),
    totalInflowPaise: Math.max(0, totalInflowPaise),
    incomePaise: totals.income ?? 0,
    emiPaise: totals.loan ?? 0,
    loanPaise: totals.loan ?? 0,
    investmentPaise: totals.investment ?? 0,
    categories: categoryRows.map((row) => ({
      subcategoryId: row.subcategoryId,
      typeId: row.typeId,
      name: row.name,
      icon: row.icon,
      color: row.color,
      amountPaise: row.amountPaise,
      share:
        categoryTotalPaise > 0 ? Math.max(0, Math.round((row.amountPaise / categoryTotalPaise) * 100)) : 0
    })),
    types: reportTypes
  };
}

type ReportSourceRow = {
    date: string;
    kind: TransactionKind;
    direction: Direction;
    amount_paise: number;
    transfer_account_id: string | null;
    type_id: string | null;
    type_name: string | null;
    type_behavior: TaxonomyBehavior | null;
    type_icon: string | null;
    type_color: string | null;
    subcategory_id: string | null;
    subcategory_name: string | null;
    subcategory_icon: string | null;
    subcategory_color: string | null;
    transfer_account_name: string | null;
    original_type_id: string | null;
    original_type_name: string | null;
    original_type_behavior: TaxonomyBehavior | null;
    original_type_icon: string | null;
    original_type_color: string | null;
    original_subcategory_id: string | null;
    original_subcategory_name: string | null;
    original_subcategory_icon: string | null;
    original_subcategory_color: string | null;
    split_type_id: string | null;
    split_type_name: string | null;
    split_type_behavior: TaxonomyBehavior | null;
    split_type_icon: string | null;
    split_type_color: string | null;
    split_subcategory_id: string | null;
    split_subcategory_name: string | null;
    split_subcategory_icon: string | null;
    split_subcategory_color: string | null;
    split_amount_paise: number | null;
};

type ReportBehavior = TaxonomyBehavior | "uncategorized";

type ReportSubcategoryAccumulator = {
  subcategoryId: string;
  typeId?: string;
  behavior: ReportBehavior;
  name: string;
  icon: string;
  color: string;
  amountPaise: number;
};

type ReportTypeAccumulator = {
  typeId: string;
  name: string;
  behavior: ReportBehavior;
  icon: string;
  color: string;
  amountPaise: number;
  subcategories: Map<string, ReportSubcategoryAccumulator>;
};

type ReportBucket = {
  typeId: string;
  typeName: string;
  behavior: ReportBehavior;
  typeIcon: string;
  typeColor: string;
  subcategoryId: string;
  subcategoryName: string;
  subcategoryIcon: string;
  subcategoryColor: string;
};

function reportBucket(row: ReportSourceRow): ReportBucket {
  if (row.split_subcategory_id && row.split_type_id) {
    return {
      typeId: row.split_type_id,
      typeName: row.split_type_name ?? "Uncategorized",
      behavior: row.split_type_behavior ?? "uncategorized",
      typeIcon: row.split_type_icon ?? "circle-question",
      typeColor: row.split_type_color ?? "#ea580c",
      subcategoryId: row.split_subcategory_id,
      subcategoryName: row.split_subcategory_name ?? "Unspecified",
      subcategoryIcon: row.split_subcategory_icon ?? row.split_type_icon ?? "circle-question",
      subcategoryColor: row.split_subcategory_color ?? row.split_type_color ?? "#ea580c"
    };
  }

  if ((row.kind === "refund" || row.kind === "reversal") && row.original_type_id) {
    return {
      typeId: row.original_type_id,
      typeName: row.original_type_name ?? "Uncategorized",
      behavior: row.original_type_behavior ?? "uncategorized",
      typeIcon: row.original_type_icon ?? "circle-question",
      typeColor: row.original_type_color ?? "#ea580c",
      subcategoryId: row.original_subcategory_id ?? `${row.original_type_id}:unspecified`,
      subcategoryName: row.original_subcategory_name ?? "Unspecified",
      subcategoryIcon: row.original_subcategory_icon ?? row.original_type_icon ?? "circle-question",
      subcategoryColor: row.original_subcategory_color ?? row.original_type_color ?? "#ea580c"
    };
  }

  if (row.type_behavior === "card_payment" && row.transfer_account_id) {
    return {
      typeId: row.type_id ?? "type_card_payment",
      typeName: row.type_name ?? "Credit Card Payment",
      behavior: "card_payment" as const,
      typeIcon: row.type_icon ?? "credit-card",
      typeColor: row.type_color ?? "#ea580c",
      subcategoryId: `card:${row.transfer_account_id}`,
      subcategoryName: row.transfer_account_name ?? "Credit card",
      subcategoryIcon: "credit-card",
      subcategoryColor: row.type_color ?? "#ea580c"
    };
  }

  if (row.type_id) {
    return {
      typeId: row.type_id,
      typeName: row.type_name ?? "Uncategorized",
      behavior: row.type_behavior ?? "uncategorized",
      typeIcon: row.type_icon ?? "circle-question",
      typeColor: row.type_color ?? "#ea580c",
      subcategoryId: row.subcategory_id ?? `${row.type_id}:unspecified`,
      subcategoryName: row.subcategory_name ?? "Unspecified",
      subcategoryIcon: row.subcategory_icon ?? row.type_icon ?? "circle-question",
      subcategoryColor: row.subcategory_color ?? row.type_color ?? "#ea580c"
    };
  }

  return {
    typeId: "uncategorized",
    typeName: "Uncategorized",
    behavior: "uncategorized" as const,
    typeIcon: "circle-question",
    typeColor: "#ea580c",
    subcategoryId: "uncategorized",
    subcategoryName: "Uncategorized",
    subcategoryIcon: "circle-question",
    subcategoryColor: "#ea580c"
  };
}

function reportSign(row: ReportSourceRow) {
  if ((row.kind === "refund" || row.kind === "reversal") && row.direction === "inflow") {
    return row.original_type_id ? -1 : 1;
  }
  if (row.direction === "outflow") {
    return 1;
  }
  if (row.kind === "income" && row.direction === "inflow") {
    return 1;
  }
  return 0;
}

async function listBudgetRows(month: string) {
  return asRecords<BudgetLineRow>(
    (await db
      .prepare(
        `SELECT id, month, scope_type,
                -- D8 split the one polymorphic column in two; everything above still reads a
                -- single scope_id, and exactly one of the two is ever set.
                COALESCE(scope_type_id, scope_subcategory_id) AS scope_id,
                amount_paise, created_at, updated_at
         FROM budget_lines
         WHERE month = ? AND user_id = ?
         ORDER BY created_at, id`
      )
      .all(month, currentUserId()))
  );
}

async function requireBudgetLineRow(id: string) {
  const row = asRecord<BudgetLineRow | undefined>(
    (await db
      .prepare(
        `SELECT id, month, scope_type,
                -- D8 split the one polymorphic column in two; everything above still reads a
                -- single scope_id, and exactly one of the two is ever set.
                COALESCE(scope_type_id, scope_subcategory_id) AS scope_id,
                amount_paise, created_at, updated_at
         FROM budget_lines
         WHERE id = ? AND user_id = ?`
      )
      .get(id, currentUserId()))
  );
  if (!row) {
    throw notFound("Budget line not found.");
  }
  return row;
}

async function getBudgetLine(id: string): Promise<BudgetLineSummary> {
  const row = await requireBudgetLineRow(id);
  const report = await getMonthlyReport(undefined, row.month);
  const pace = budgetPace(row.month, localIsoDate(new Date()));
  return budgetLineFromRow(
    row,
    await budgetActualMaps(report),
    pace,
    await restOfMonthHistory(row.month, pace),
  );
}

async function budgetActualMaps(report: Pick<Awaited<ReturnType<typeof getMonthlyReport>>, "types">) {
  const typeActuals = new Map<string, number>();
  const subcategoryActuals = new Map<string, number>();

  for (const type of report.types) {
    if (!BUDGETABLE_BEHAVIORS.has(type.behavior as TaxonomyBehavior)) {
      continue;
    }
    typeActuals.set(type.typeId, type.amountPaise);
    for (const subcategory of type.subcategories) {
      subcategoryActuals.set(subcategory.subcategoryId, subcategory.amountPaise);
    }
  }

  return { typeActuals, subcategoryActuals };
}

type BudgetActuals = Awaited<ReturnType<typeof budgetActualMaps>>;

function scopeActual(actuals: BudgetActuals, scopeType: string, scopeId: string) {
  return scopeType === "type"
    ? actuals.typeActuals.get(scopeId) ?? 0
    : actuals.subcategoryActuals.get(scopeId) ?? 0;
}

/**
 * For up to three recent months that have any activity, what was spent *after* today's day
 * of the month, per budget scope. Rent and bills land early in the month, so the typical
 * remainder is a far better guide to month-end than stretching today's total in a line.
 */
async function restOfMonthHistory(month: string, pace: Awaited<ReturnType<typeof budgetPace>>) {
  if (pace.dayOfMonth <= 0 || pace.dayOfMonth >= pace.daysInMonth) {
    return [];
  }
  const history: Array<{ full: BudgetActuals; toDate: BudgetActuals }> = [];
  for (let back = 1; back <= 6 && history.length < 3; back += 1) {
    const past = addMonths(month, -back);
    const start = `${past}-01`;
    const end = monthEndDate(past);
    const active = asRecord<{ count: number }>(
      (await db
        .prepare("SELECT COUNT(*) AS count FROM transactions WHERE date BETWEEN ? AND ? AND user_id = ?")
        .get(start, end, currentUserId()))
    ).count;
    if (active === 0) {
      continue;
    }
    const sameDay = `${past}-${String(Math.min(pace.dayOfMonth, Number(end.slice(8, 10)))).padStart(2, "0")}`;
    history.push({
      full: await budgetActualMaps(await getMonthlyReport(undefined, past)),
      toDate: await budgetActualMaps(await getMonthlyReport(undefined, past, start, sameDay))
    });
  }
  return history;
}

/**
 * Month-end estimate for one budget line. With recent history it adds the typical spend for
 * the rest of the month; without it, it extrapolates today's pace once enough of the month has
 * passed to mean anything. Always whole rupees, and never below what is already spent.
 */
// One earlier month is too thin to call "typical" (a first, partly tracked month, say).
const MIN_HISTORY_MONTHS_FOR_PROJECTION = 2;

export function projectionUsesHistory(elapsedPercent: number, restOfMonthPaise: number[]) {
  return (
    elapsedPercent >= MIN_PROJECTION_ELAPSED_PERCENT &&
    elapsedPercent < 100 &&
    restOfMonthPaise.length >= MIN_HISTORY_MONTHS_FOR_PROJECTION
  );
}

export function projectBudgetPaise(actualPaise: number, elapsedPercent: number, restOfMonthPaise: number[]) {
  let projected = actualPaise;
  if (elapsedPercent >= 100 || elapsedPercent < MIN_PROJECTION_ELAPSED_PERCENT) {
    // Finished month: the actual. Too early: one purchase says nothing about month-end yet.
    projected = actualPaise;
  } else if (projectionUsesHistory(elapsedPercent, restOfMonthPaise)) {
    const typicalRest = restOfMonthPaise.reduce((sum, value) => sum + Math.max(value, 0), 0) / restOfMonthPaise.length;
    projected = actualPaise + typicalRest;
  } else {
    projected = actualPaise / (elapsedPercent / 100);
  }
  return Math.max(actualPaise, Math.round(projected / 100) * 100);
}

async function budgetLineFromRow(
  row: BudgetLineRow,
  actuals: BudgetActuals,
  pace: Awaited<ReturnType<typeof budgetPace>>,
  history: Array<{ full: BudgetActuals; toDate: BudgetActuals }> = []
): Promise<BudgetLineSummary> {
  const scope = await resolveBudgetScope(row.scope_type, row.scope_id);
  const actualPaise =
    row.scope_type === "type"
      ? actuals.typeActuals.get(row.scope_id) ?? 0
      : actuals.subcategoryActuals.get(row.scope_id) ?? 0;
  const usedPercent = percent(actualPaise, row.amount_paise);
  // Only months in which this line was actually used say anything about how it usually runs.
  const restOfMonth = history
    .filter((month) => scopeActual(month.full, row.scope_type, row.scope_id) > 0)
    .map(
      (month) => scopeActual(month.full, row.scope_type, row.scope_id) - scopeActual(month.toDate, row.scope_type, row.scope_id)
    );
  const projectedPaise = projectBudgetPaise(actualPaise, pace.elapsedPercent, restOfMonth);
  const remainingPaise = row.amount_paise - actualPaise;
  const status = budgetStatus(
    row.amount_paise,
    actualPaise,
    usedPercent,
    projectedPaise,
    pace.elapsedPercent,
    projectionUsesHistory(pace.elapsedPercent, restOfMonth)
  );

  return {
    ...scope,
    id: row.id,
    month: row.month,
    amountPaise: row.amount_paise,
    actualPaise,
    remainingPaise,
    usedPercent,
    expectedPercent: pace.elapsedPercent,
    paceDeltaPercent: Math.round(usedPercent - pace.elapsedPercent),
    projectedPaise,
    status,
    statusLabel: budgetStatusLabel(status),
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

// Roughly the first week of a month: before this, spending pace is too noisy to project.
const MIN_PROJECTION_ELAPSED_PERCENT = 20;

/**
 * Share of inflow that was kept. With no inflow there is nothing to take a percentage of,
 * so this returns null — reporting 0% would read as "broke even" next to a negative
 * saved figure, which is the opposite of what happened.
 */
export function calculateSavingsRatePercent(inflowPaise: number, outflowPaise: number): number | null {
  if (inflowPaise <= 0) {
    return null;
  }
  return Math.round(((inflowPaise - outflowPaise) / inflowPaise) * 100);
}

function budgetStatus(
  amountPaise: number,
  actualPaise: number,
  usedPercent: number,
  projectedPaise: number,
  elapsedPercent: number,
  projectedFromHistory = false
): BudgetStatus {
  if (actualPaise > amountPaise) {
    return "over";
  }
  // With real history the projection already knows whether this line usually keeps growing
  // (groceries) or is done for the month (rent), so "Likely to exceed" follows it alone.
  if (projectedPaise > amountPaise || (!projectedFromHistory && usedPercent > 90)) {
    return "critical";
  }
  if (usedPercent >= 75 || usedPercent > elapsedPercent + 10) {
    return "watch";
  }
  return "safe";
}

function budgetStatusLabel(status: BudgetStatus) {
  switch (status) {
    case "over":
      return "Over budget";
    case "critical":
      return "Likely to exceed";
    case "watch":
      return "Watch";
    case "safe":
      return "On track";
  }
}

function budgetPace(month: string, asOfDate: string) {
  const start = `${month}-01`;
  const end = monthEndDate(month);
  const daysInMonth = Number(end.slice(8, 10));
  const safeAsOfDate = isIsoDate(asOfDate) ? asOfDate : localIsoDate(new Date());
  const dayOfMonth = safeAsOfDate < start ? 0 : safeAsOfDate > end ? daysInMonth : Number(safeAsOfDate.slice(8, 10));
  const elapsedPercent = daysInMonth > 0 ? Math.round((dayOfMonth / daysInMonth) * 100) : 0;

  return {
    asOfDate: safeAsOfDate,
    dayOfMonth,
    daysInMonth,
    elapsedPercent
  };
}

function percent(value: number, total: number) {
  return total > 0 ? Math.round((value / total) * 100) : 0;
}

async function listBudgetScopes(month: string): Promise<BudgetScopeSummary[]> {
  const existing = await listBudgetRows(month);
  const typeBudgetIds = new Set<string>();
  const subcategoryBudgetTypeIds = new Set<string>();
  const blockedSubcategoryIds = new Set<string>();

  for (const row of existing) {
    const scope = await resolveBudgetScope(row.scope_type, row.scope_id);
    if (scope.scopeType === "type") {
      typeBudgetIds.add(scope.typeId);
    } else if (scope.subcategoryId) {
      blockedSubcategoryIds.add(scope.subcategoryId);
      subcategoryBudgetTypeIds.add(scope.typeId);
    }
  }

  const scopes: BudgetScopeSummary[] = [];
  for (const type of await listCategoryTypes()) {
    if (!BUDGETABLE_BEHAVIORS.has(type.behavior)) {
      continue;
    }
    if (!typeBudgetIds.has(type.id) && !subcategoryBudgetTypeIds.has(type.id)) {
      scopes.push({
        previousActualPaise: 0,
        previousBudgetPaise: 0,
        scopeType: "type",
        scopeId: type.id,
        typeId: type.id,
        subcategoryId: null,
        name: type.name,
        typeName: type.name,
        behavior: type.behavior,
        icon: type.icon,
        color: type.color
      });
    }
    if (!typeBudgetIds.has(type.id)) {
      for (const subcategory of type.subcategories) {
        if (
          blockedSubcategoryIds.has(subcategory.id) ||
          subcategory.id === SELF_TRANSFER_SUBCATEGORY_ID ||
          LENDING_SUBCATEGORY_IDS.has(subcategory.id)
        ) {
          continue;
        }
        scopes.push({
          previousActualPaise: 0,
          previousBudgetPaise: 0,
          scopeType: "subcategory",
          scopeId: subcategory.id,
          typeId: type.id,
          subcategoryId: subcategory.id,
          name: `${type.name} / ${subcategory.name}`,
          typeName: type.name,
          behavior: type.behavior,
          icon: subcategory.icon,
          color: subcategory.color
        });
      }
    }
  }

  return scopes;
}

async function resolveBudgetScope(scopeType: BudgetScopeType, scopeId: string): Promise<BudgetScopeSummary> {
  if (scopeType === "type") {
    const type = await requireCategoryType(scopeId);
    if (!BUDGETABLE_BEHAVIORS.has((await type).behavior)) {
      throw badRequest("Selected Type is not available for budgeting.");
    }
    return {
      // The planner fills these in; a scope on its own has no month to compare against.
      previousActualPaise: 0,
      previousBudgetPaise: 0,
      scopeType,
      scopeId:(await type).id,
      typeId:(await type).id,
      subcategoryId: null,
      name:(await type).name,
      typeName:(await type).name,
      behavior:(await type).behavior,
      icon:(await type).icon,
      color:(await type).color
    };
  }

  const subcategory = await getSubcategoryRow(scopeId);
  if (!subcategory) {
    throw badRequest("Selected SubType does not exist.");
  }
  const type = await requireCategoryType(subcategory.type_id);
  if (!BUDGETABLE_BEHAVIORS.has((await type).behavior)) {
    throw badRequest("Selected SubType is not available for budgeting.");
  }
  return {
    previousActualPaise: 0,
    previousBudgetPaise: 0,
    scopeType,
    scopeId:(await subcategory).id,
    typeId:(await type).id,
    subcategoryId:(await subcategory).id,
    name: `${(await type).name} / ${(await subcategory).name}`,
    typeName:(await type).name,
    behavior:(await type).behavior,
    icon:(await subcategory).icon,
    color:(await subcategory).color
  };
}

/**
 * The overlap rule for one month, with that month's own lines read and resolved once.
 *
 * One rule, asked two ways. `ensureNoBudgetOverlap` throws the answer when someone is adding a
 * line; the planner asks the same question without throwing, of every one of last month's lines,
 * to count how many "same as last month" would actually add. Reading it in both places is the
 * point: a button that promises seven lines and copies five is worse than no button.
 *
 * Built as a closure rather than as one function per question because the planner asks it n
 * times, and asking it n times used to re-read and re-resolve this month's m lines each time --
 * n x m round trips on every load of a page that already asks plenty of the database.
 */
async function budgetOverlapRule(month: string, exceptId?: string) {
  const existing: BudgetScopeSummary[] = [];
  for (const row of (await listBudgetRows(month)).filter((row) => row.id !== exceptId)) {
    try {
      existing.push(await resolveBudgetScope(row.scope_type, row.scope_id));
    } catch {
      // A line left behind by a deleted category cannot overlap anything.
    }
  }

  return async function reasonFor(scopeType: BudgetScopeType, scopeId: string): Promise<string | null> {
    let next: BudgetScopeSummary;
    try {
      next = await resolveBudgetScope(scopeType, scopeId);
    } catch {
      // Deleted since, or no longer a Type that can be budgeted. Either way there is nothing to
      // put the line on. resolveBudgetScope says which; this only needs to know that it failed.
      return "That category can no longer be budgeted.";
    }
    for (const scope of existing) {
      if (scope.scopeType === next.scopeType && scope.scopeId === next.scopeId) {
        return `${next.name} already has a budget for ${month}.`;
      }
      if (scope.typeId === next.typeId && (scope.scopeType === "type" || next.scopeType === "type")) {
        return "Budget scopes overlap. Choose either the Type or its SubTypes for this month.";
      }
    }
    return null;
  };
}

async function ensureNoBudgetOverlap(
  month: string,
  scopeType: BudgetScopeType,
  scopeId: string,
  exceptId?: string
) {
  const reason = await (await budgetOverlapRule(month, exceptId))(scopeType, scopeId);
  if (reason) {
    throw badRequest(reason);
  }
}

export async function exportTransactionsCsv(query: Omit<TransactionQuery, "limit" | "offset"> = {}) {
  const rows: TransactionSummary[] = [];
  for (let offset = 0; ; offset += 500) {
    // Same filters as the ledger, so the file holds exactly the rows the user is looking at.
    const page = await listTransactions({ ...query, limit: 500, offset });
    rows.push(...page);
    if (page.length < 500) break;
  }
  const headers = [
    "date",
    "account",
    "type",
    "subtype",
    "method",
    "direction",
    "kind",
    "amount_inr",
    "merchant",
    "note",
    "status"
  ];
  const body = rows.map((row) =>
    [
      row.date,
      row.accountName,
      row.typeName ?? "",
      row.subcategoryName ?? (row.kind === "card_payment" ? cardPaymentSubTypeName(row) : ""),
      row.method,
      row.direction,
      row.kind,
      (row.amountPaise / 100).toFixed(2),
      row.merchant ?? "",
      row.note ?? "",
      row.status
    ]
      .map(csvCell)
      .join(",")
  );

  return [headers.join(","), ...body].join("\n");
}

export async function buildImportTemplate() {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Financial Tracker";
  workbook.created = new Date();

  const instructions = workbook.addWorksheet("Instructions");
  instructions.columns = [
    { header: "Topic", key: "topic", width: 26 },
    { header: "Guidance", key: "guidance", width: 92 }
  ];
  instructions.getRow(1).font = { bold: true };
  instructions.addRow({
    topic: "How to use",
    guidance:
      "Fill rows in the Transactions sheet. Existing users can pick from dropdowns; new users can type a new Account, Type, or SubType."
  });
  instructions.addRow({
    topic: "New accounts",
    guidance:
      "When you type a new Account, choose its Account Type. Credit-card accounts are created with a zero limit so you can update the limit later."
  });
  instructions.addRow({
    topic: "New Types",
    guidance:
      "When you type a new Type, choose Type Behavior so the app knows whether it is Expense, Income, Loan, Investment, Transfer, or Refund."
  });
  instructions.addRow({
    topic: "SubTypes",
    guidance:
      "Pick an existing SubType from the dropdown or type a new SubType. New SubTypes are created under the row's Type."
  });
  instructions.addRow({
    topic: "Credit Card Payment",
    guidance:
      "For Credit Card Payment rows, Account should be the paying bank account and SubType should be the target credit-card name."
  });
  instructions.addRow({
    topic: "Sample row",
    guidance: "The sample row is valid for import, but delete it if you only want to import your own rows."
  });

  const transactionSheet = workbook.addWorksheet("Transactions");
  transactionSheet.columns = [
    { header: "Date", key: "date", width: 14 },
    { header: "Account", key: "account", width: 24 },
    { header: "Account Type", key: "accountType", width: 18 },
    { header: "Type", key: "type", width: 22 },
    { header: "Type Behavior", key: "typeBehavior", width: 18 },
    { header: "SubType", key: "subtype", width: 24 },
    { header: "Method", key: "method", width: 18 },
    { header: "Amount", key: "amount", width: 14 },
    { header: "Note", key: "note", width: 32 }
  ];
  transactionSheet.getRow(1).font = { bold: true };
  const sampleAccount = (await listAccounts()).find((account) => !account.isArchived);
  transactionSheet.addRow({
    date: currentIsoDate(),
    account: sampleAccount?.name ?? "My Bank Account",
    accountType: sampleAccount ? importAccountTypeLabel(sampleAccount.type) : "Bank account",
    type: "Expense",
    typeBehavior: "Expense",
    subtype: "Groceries",
    method: "UPI",
    amount: "100.00",
    note: "Sample row - delete before import"
  });

  const lookups = workbook.addWorksheet("Lookups");
  lookups.columns = [
    { header: "Accounts", key: "accounts", width: 28 },
    { header: "Types", key: "types", width: 24 },
    { header: "SubTypes", key: "subtypes", width: 28 },
    { header: "Type for SubType", key: "typeForSubtype", width: 24 },
    { header: "Account Types", key: "accountTypes", width: 18 },
    { header: "Type Behaviors", key: "typeBehaviors", width: 18 },
    { header: "Methods", key: "methods", width: 18 }
  ];
  lookups.getRow(1).font = { bold: true };

  const taxonomy = await listCategoryTypes();
  const accounts = (await listAccounts()).filter((account) => !account.isArchived);
  const cardAccounts = accounts.filter((account) => account.type === "credit_card");
  const accountTypes = ["Bank account", "Credit card", "Food card"];
  const typeBehaviors = ["Expense", "Income", "Loan", "Investment", "Transfer", "Refund"];
  const methods = ["UPI", "Credit card", "Bank transfer", "Cash", "Other"];
  const typeNames =taxonomy.map((type) => type.name);
  const subtypeRows =taxonomy.flatMap((type) => {
    if (type.behavior === "card_payment") {
      return cardAccounts.map((card) => ({
        subtypes: card.name,
        typeForSubtype: type.name
      }));
    }

    return type.subcategories.map((subcategory) => ({
      subtypes: subcategory.name,
      typeForSubtype: type.name
    }));
  });

  const maxRows = Math.max(
    accounts.length,
    typeNames.length,
    subtypeRows.length,
    accountTypes.length,
    typeBehaviors.length,
    methods.length
  );
  for (let index = 0; index < maxRows; index += 1) {
    lookups.addRow({
      accounts: accounts[index]?.name ?? "",
      types: typeNames[index] ?? "",
      ...(subtypeRows[index] ?? {}),
      accountTypes: accountTypes[index] ?? "",
      typeBehaviors: typeBehaviors[index] ?? "",
      methods: methods[index] ?? ""
    });
  }

  for (let rowNumber = 2; rowNumber <= 250; rowNumber += 1) {
    transactionSheet.getCell(`A${rowNumber}`).numFmt = "@";
    transactionSheet.getCell(`B${rowNumber}`).dataValidation = {
      type: "list",
      allowBlank: false,
      showInputMessage: true,
      promptTitle: "Account",
      prompt: "Pick an existing account or type a new account name.",
      showErrorMessage: false,
      formulae: [`Lookups!$A$2:$A$${Math.max(accounts.length + 1, 2)}`]
    };
    transactionSheet.getCell(`C${rowNumber}`).dataValidation = {
      type: "list",
      allowBlank: false,
      formulae: [`Lookups!$E$2:$E$${accountTypes.length + 1}`]
    };
    transactionSheet.getCell(`D${rowNumber}`).dataValidation = {
      type: "list",
      allowBlank: false,
      showInputMessage: true,
      promptTitle: "Type",
      prompt: "Pick an existing Type or type a new one. Choose Type Behavior when Type is new.",
      showErrorMessage: false,
      formulae: [`Lookups!$B$2:$B$${typeNames.length + 1}`]
    };
    transactionSheet.getCell(`F${rowNumber}`).dataValidation = {
      type: "list",
      allowBlank: false,
      showInputMessage: true,
      promptTitle: "SubType",
      prompt: "Pick an existing SubType or type a new SubType for this row's Type.",
      showErrorMessage: false,
      formulae: [`Lookups!$C$2:$C$${Math.max(subtypeRows.length + 1, 2)}`]
    };
    transactionSheet.getCell(`E${rowNumber}`).dataValidation = {
      type: "list",
      allowBlank: true,
      formulae: [`Lookups!$F$2:$F$${typeBehaviors.length + 1}`]
    };
    transactionSheet.getCell(`G${rowNumber}`).dataValidation = {
      type: "list",
      allowBlank: false,
      formulae: [`Lookups!$G$2:$G$${methods.length + 1}`]
    };
  }

  lookups.state = "hidden";
  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer);
}

/** The most rows one import writes: about ten statements each, inside a thirty-second request. */
const IMPORT_ROW_LIMIT = 1_000;

export async function importTransactionsWorkbook(buffer: Buffer, batchId?: string) {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer as unknown as ArrayBuffer);
  const sheet = workbook.getWorksheet("Transactions") ?? workbook.worksheets[0];

  if (!sheet) {
    throw badRequest("Workbook does not contain a Transactions sheet.");
  }

  const header = sheet.getRow(1).values as Array<string | undefined>;
  const actualHeaders = header.slice(1).map((value) => normalizeHeader(String(value ?? "")));
  const expectedHeaders = [
    "date",
    "account",
    "accounttype",
    "type",
    "typebehavior",
    "subtype",
    "method",
    "amount",
    "note"
  ];

  if (expectedHeaders.some((value, index) => actualHeaders[index] !== value)) {
    throw badRequest(
      "Template headers must be Date, Account, Account Type, Type, Type Behavior, SubType, Method, Amount, Note."
    );
  }

  const errors: Array<{ row: number; message: string }> = [];
  const validRows: CreateTransactionInput[] = [];
  const importKeys = new Set<string>();
  const affectedAccounts = new Map<string, string>();
  let skippedDuplicateCount = 0;

  /*
   * Only rows that hold something, and no more than a request can write in time.
   *
   * Walking 2..rowCount visited every row up to the last one ever touched, so one stray cell a
   * million rows down was a million iterations. And every row costs about ten statements in
   * turn, so a file past this size ran out the function's thirty seconds part-way and nothing
   * was saved, with no word as to why. Counted before anything is parsed or written.
   */
  const dataRows: ExcelJS.Row[] = [];
  sheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
    if (rowNumber > 1) dataRows.push(row);
  });
  if (dataRows.length > IMPORT_ROW_LIMIT) {
    throw badRequest(
      `That sheet has ${dataRows.length.toLocaleString("en-IN")} rows; one import takes up to ${IMPORT_ROW_LIMIT.toLocaleString("en-IN")}. Split it into smaller files.`
    );
  }
  const context = await buildImportContext();
  const parsedRows: Array<{ rowNumber: number; payload: CreateTransactionInput }> = [];

  for (const row of dataRows) {
    const rowNumber = row.number;
    const values = {
      date: cellText(row.getCell(1).value),
      account: cellText(row.getCell(2).value),
      accountType: cellText(row.getCell(3).value),
      type: cellText(row.getCell(4).value),
      typeBehavior: cellText(row.getCell(5).value),
      subtype: cellText(row.getCell(6).value),
      method: cellText(row.getCell(7).value),
      amount: cellText(row.getCell(8).value),
      note: cellText(row.getCell(9).value)
    };

    if (!Object.values(values).some((value) => value.trim() !== "")) {
      continue;
    }

    const parsed = await parseImportRow(values, context, batchId);
    if ("error" in parsed) {
      errors.push({ row: rowNumber, message: parsed.error });
    } else {
      parsedRows.push({ rowNumber, payload: parsed.payload });
    }
  }

  // Every row checked against what is already recorded in one read, not one read per row.
  const existingKeys = await existingTransactionKeys(parsedRows.map((item) => item.payload));
  for (const { payload } of parsedRows) {
    affectedAccounts.set(payload.accountId, importAccountNameById(context, payload.accountId));
    const duplicateKey = exactImportDuplicateKey(payload);
    if (importKeys.has(duplicateKey) || existingKeys.has(duplicateKey)) {
      skippedDuplicateCount += 1;
      continue;
    }
    importKeys.add(duplicateKey);
    validRows.push(payload);
  }

  if (errors.length > 0) {
    return {
      insertedCount: 0,
      errors,
      createdAccounts: [],
      createdTypes: [],
      createdSubcategories: [],
      affectedAccounts: [],
      skippedDuplicateCount: 0,
      warnings: []
    };
  }

  await transaction(async () => {
    await insertImportPlans(context);
    for (const row of validRows) {
      await insertValidatedTransaction(createTransactionSchema.parse(row));
    }
  });

  return {
    insertedCount: validRows.length,
    errors,
    createdAccounts:context.createdAccounts,
    createdTypes:context.createdTypes,
    createdSubcategories:context.createdSubcategories,
    affectedAccounts: Array.from(affectedAccounts, ([id, name]) => ({ id, name })),
    skippedDuplicateCount,
    warnings:context.warnings
  };
}

async function getBatch(id: string) {
  const row = asRecord<
    | {
        id: string;
        week_start: string;
        week_end: string;
        status: "draft" | "saved";
        created_at: string;
        saved_at: string | null;
      }
    | undefined
  >(
    (await db
      .prepare(
        `SELECT id, week_start, week_end, status, created_at, saved_at
         FROM entry_batches
         WHERE id = ? AND user_id = ?`
      )
      .get(id, currentUserId()))
  );

  if (!row) {
    throw notFound("Batch not found.");
  }

  return {
    id: row.id,
    weekStart: row.week_start,
    weekEnd: row.week_end,
    status: row.status,
    createdAt: row.created_at,
    savedAt: row.saved_at
  };
}

async function requireLoanRow(id: string) {
  const row = asRecord<LoanRow | undefined>(
    (await db
      .prepare(
        `SELECT id, name, subcategory_id, principal_amount_paise, starting_outstanding_paise,
                start_month, annual_interest_rate_bps, tenure_months, monthly_emi_paise, emi_due_day,
                account_id, is_archived, created_at, updated_at, custom_fields
         FROM loans
         WHERE id = ? AND user_id = ?`
      )
      .get(id, currentUserId()))
  );

  if (!row) {
    throw notFound("Loan not found.");
  }
  return row;
}

async function requireLoanSummary(id: string) {
  return mapLoan(await requireLoanRow(id));
}

async function requireActiveLoan(id: string) {
  const loan = await requireLoanRow(id);
  if ((await loan).is_archived) {
    throw badRequest("Archived loans cannot receive new payments.");
  }
  return loan;
}

async function requireLoanSubcategory(id: string) {
  const subcategory = await getSubcategoryRow(id);
  if (!subcategory) {
    throw badRequest("Selected loan type does not exist.");
  }
  const type = await getCategoryTypeRow(subcategory.type_id);
  if (type?.behavior !== "loan") {
    throw badRequest("Loan must use a SubType under Type = Loan.");
  }
  if (LENDING_SUBCATEGORY_IDS.has(subcategory.id)) {
    throw badRequest("Lent and Loan repaid are money moving, not a kind of loan. Add money you lent under Lent on the Loans page.");
  }
  return subcategory;
}

/**
 * What a patch says about one field.
 *
 * A key the patch does not carry means nobody touched it, so the stored value stands. A key it
 * does carry wins -- including when it is null, which is a form saying "switched off". Reading
 * these two cases as one (`patch.x ?? stored`) is what made a cleared field come back.
 */
function patched<Stored>(patch: object, key: string, stored: Stored): Stored | null {
  if (!Object.prototype.hasOwnProperty.call(patch, key)) {
    return stored;
  }
  const given = (patch as Record<string, unknown>)[key];
  return (given === undefined || given === null ? null : given) as Stored | null;
}

async function mapLoan(row: LoanRow): Promise<LoanSummary> {
  const subcategory = await getSubcategoryRow(row.subcategory_id);
  // The card's name, so a list of EMIs can say which card each is on without fetching accounts
  // again. Scoped to the person, like every other read here.
  const card = row.account_id
    ? ((await db
        .prepare("SELECT name FROM accounts WHERE id = ? AND user_id = ?")
        .get(row.account_id, currentUserId())) as { name: string } | undefined)
    : undefined;
  const cardName = card?.name ?? null;
  const paymentTotals = asRecord<{
    principal_paise: number;
    interest_paise: number;
    emi_count: number;
  }>(
    (await db
      .prepare(
        `SELECT COALESCE(SUM(principal_paise), 0) AS principal_paise,
                COALESCE(SUM(interest_paise), 0) AS interest_paise,
                COALESCE(SUM(CASE WHEN payment_type = 'emi' THEN 1 ELSE 0 END), 0) AS emi_count
         FROM loan_payments
         WHERE loan_id = ? AND user_id = ?`
      )
      .get(row.id, currentUserId()))
  );
  const openingPrincipalPaidPaise = Math.max(
    row.principal_amount_paise - row.starting_outstanding_paise,
    0
  );
  // What was paid before this app saw the loan is not a question of when the record happened to
  // be created -- it is what the entered outstanding says. Walking the loan's own schedule from
  // the full principal down to that balance gives both the instalments behind it and the
  // interest they carried. The old reading counted from the month the record was made, which
  // charged a brand-new loan a month of interest it had never paid, and lost most of the history
  // of a loan whose first recorded EMI sat close to its start month.
  const history = scheduleUntilPrincipalRepaid(
    row.principal_amount_paise,
    row.annual_interest_rate_bps,
    row.monthly_emi_paise,
    openingPrincipalPaidPaise,
    row.tenure_months
  );
  const historicalInstallments = history.installments;
  const estimatedHistoricalInterestPaidPaise = history.interestPaise;
  const trackedPrincipalPaidPaise = paymentTotals?.principal_paise ?? 0;
  const trackedInterestPaidPaise = paymentTotals?.interest_paise ?? 0;
  const trackedEmiCount = paymentTotals?.emi_count ?? 0;
  const outstandingPaise = Math.max(row.starting_outstanding_paise - trackedPrincipalPaidPaise, 0);
  const principalPaidPaise = openingPrincipalPaidPaise + trackedPrincipalPaidPaise;
  const interestPaidPaise = estimatedHistoricalInterestPaidPaise + trackedInterestPaidPaise;
  const contractualMonthsLeft = Math.max(
    row.tenure_months - historicalInstallments - trackedEmiCount,
    0
  );
  const amortizedMonthsLeft = calculateRemainingPayments(
    outstandingPaise,
    row.annual_interest_rate_bps,
    row.monthly_emi_paise
  );
  // The balance decides how many EMIs remain; the contract count is only a fallback when the EMI
  // can't be amortised. (Taking the smaller of the two said "Closing now" on loans still owed.)
  const monthsLeft = outstandingPaise <= 0 ? 0 : amortizedMonthsLeft ?? contractualMonthsLeft;
  const monthsElapsed = historicalInstallments + trackedEmiCount;
  // The remaining EMIs start this month unless this month's EMI is already recorded.
  const paidThisMonth = asRecord<{ count: number }>(
    (await db
      .prepare(
        `SELECT COUNT(*) AS count
         FROM loan_payments lp JOIN transactions t ON t.id = lp.transaction_id AND t.user_id = lp.user_id
         WHERE lp.loan_id = ? AND lp.user_id = ? AND lp.payment_type = 'emi' AND substr(t.date, 1, 7) = ?`
      )
      .get(row.id, currentUserId(), currentMonth()))
  ).count > 0;
  /* The first EMI still to come: this month, or next if this month's is already recorded -- or,
     for a loan that has not started yet, its own first month. Counting from today alone put the
     closure of a loan starting in 2029 in 2028, before its first payment. */
  const nextEmiMonth = addMonths(currentMonth(), paidThisMonth ? 1 : 0);
  const firstRemainingMonth = row.start_month > nextEmiMonth ? row.start_month : nextEmiMonth;
  const closureMonth = monthsLeft > 0 ? addMonths(firstRemainingMonth, monthsLeft - 1) : null;
  const lastEmi = asRecord<{ last: string | null }>(
    (await db
      .prepare(
        `SELECT MAX(t.date) AS last
         FROM loan_payments lp JOIN transactions t ON t.id = lp.transaction_id AND t.user_id = lp.user_id
         WHERE lp.loan_id = ? AND lp.user_id = ? AND lp.payment_type = 'emi'`
      )
      .get(row.id, currentUserId()))
  );

  return {
    id: row.id,
    name: row.name,
    subcategoryId: row.subcategory_id,
    subcategoryName: subcategory?.name ?? "Loan",
    subcategoryIcon: subcategory?.icon ?? "calendar-clock",
    subcategoryColor: subcategory?.color ?? "#be123c",
    accountId: row.account_id ?? null,
    accountName: cardName,
    principalAmountPaise: row.principal_amount_paise,
    startingOutstandingPaise: row.starting_outstanding_paise,
    outstandingPaise,
    openingPrincipalPaidPaise,
    trackedPrincipalPaidPaise,
    principalPaidPaise,
    trackedInterestPaidPaise,
    interestPaidPaise,
    estimatedHistoricalInterestPaidPaise,
    estimatedInterestPaidPaise: interestPaidPaise,
    startMonth: row.start_month,
    annualInterestRateBps: row.annual_interest_rate_bps,
    tenureMonths: row.tenure_months,
    monthlyEmiPaise: row.monthly_emi_paise,
    emiDueDay: row.emi_due_day ?? null,
    monthsElapsed,
    monthsLeft,
    closureMonth,
    lastEmiPaidOn: lastEmi.last ?? null,
    isArchived: Boolean(row.is_archived),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    customFields: parseStoredCustomFields(row.custom_fields)
  };
}

/** Interest the amortisation schedule charges over the first `installments` EMIs of a loan. */
/**
 * Walks a reducing-balance schedule from the full principal and stops at the instalment whose
 * repaid principal comes closest to `principalRepaidPaise` -- the amount the entered outstanding
 * says has already come off. Reports how many instalments that is and the interest they carried.
 *
 * A loan entered with nothing yet repaid returns zero of both, which is the whole point: it has
 * paid no interest either. An EMI too small to cover its own interest never reduces the balance,
 * so the walk stops rather than looping to the tenure.
 */
function scheduleUntilPrincipalRepaid(
  principalPaise: number,
  annualInterestRateBps: number,
  monthlyEmiPaise: number,
  principalRepaidPaise: number,
  tenureMonths: number
) {
  if (principalRepaidPaise <= 0 || monthlyEmiPaise <= 0 || principalPaise <= 0) {
    return { installments: 0, interestPaise: 0 };
  }
  const monthlyRate = annualInterestRateBps / 10_000 / 12;
  let balance = principalPaise;
  let repaid = 0;
  let interestPaise = 0;
  let best = { installments: 0, interestPaise: 0, distance: principalRepaidPaise };
  for (let installment = 1; installment <= tenureMonths && balance > 0; installment += 1) {
    const interest = Math.round(balance * monthlyRate);
    const principalPart = Math.min(Math.max(monthlyEmiPaise - interest, 0), balance);
    if (principalPart === 0) {
      break;
    }
    balance -= principalPart;
    repaid += principalPart;
    interestPaise += interest;
    const distance = Math.abs(repaid - principalRepaidPaise);
    if (distance <= best.distance) {
      best = { installments: installment, interestPaise, distance };
    }
    if (repaid >= principalRepaidPaise) {
      break;
    }
  }
  return { installments: best.installments, interestPaise: best.interestPaise };
}

function calculateRemainingPayments(
  outstandingPaise: number,
  annualInterestRateBps: number,
  monthlyEmiPaise: number
) {
  if (outstandingPaise <= 0) {
    return 0;
  }
  if (monthlyEmiPaise <= 0) {
    return null;
  }

  const monthlyRate = annualInterestRateBps / 10_000 / 12;
  if (monthlyRate === 0) {
    return Math.ceil(outstandingPaise / monthlyEmiPaise);
  }
  if (monthlyEmiPaise <= outstandingPaise * monthlyRate) {
    return null;
  }

  const paymentCount =
    -Math.log(1 - (outstandingPaise * monthlyRate) / monthlyEmiPaise) /
    Math.log(1 + monthlyRate);
  return Number.isFinite(paymentCount) ? Math.max(Math.ceil(paymentCount), 0) : null;
}

function calculateLoanPaymentSplitFromOutstanding(
  outstandingBeforePaise: number,
  annualInterestRateBps: number,
  amountPaise: number,
  paymentType: LoanPaymentType,
  monthlyEmiPaise: number
) {
  if (outstandingBeforePaise <= 0) {
    throw badRequest("This loan is already fully paid.");
  }

  if (paymentType === "prepayment") {
    if (amountPaise > outstandingBeforePaise) {
      throw badRequest("Prepayment cannot be greater than the current loan outstanding.");
    }
    const principalPaise = Math.min(amountPaise, outstandingBeforePaise);
    return {
      principalPaise,
      interestPaise: 0,
      outstandingBeforePaise,
      outstandingAfterPaise: Math.max(outstandingBeforePaise - principalPaise, 0)
    };
  }

  const estimatedMonthlyInterest = Math.min(
    Math.round((outstandingBeforePaise * annualInterestRateBps) / 10_000 / 12),
    amountPaise
  );
  const payoffPaise = outstandingBeforePaise + estimatedMonthlyInterest;
  if (amountPaise > payoffPaise) {
    // A regular EMI can always be the last one: banks work interest out daily, so the tracked
    // payoff drifts a little from theirs. It closes the loan; the difference counts as interest.
    if (amountPaise <= monthlyEmiPaise) {
      return {
        principalPaise: outstandingBeforePaise,
        interestPaise: amountPaise - outstandingBeforePaise,
        outstandingBeforePaise,
        outstandingAfterPaise: 0
      };
    }
    throw badRequest(
      `The payoff on this loan is about ${rupees(payoffPaise)} (${rupees(outstandingBeforePaise)} outstanding + ` +
        `${rupees(estimatedMonthlyInterest)} interest). Record that amount, or add the extra as a separate payment.`
    );
  }
  const principalCandidate = amountPaise - estimatedMonthlyInterest;
  if (principalCandidate <= 0) {
    throw badRequest("EMI is lower than the estimated monthly interest. Increase the amount or record it manually later.");
  }
  const principalPaise = Math.min(principalCandidate, outstandingBeforePaise);
  const interestPaise = Math.max(amountPaise - principalPaise, 0);

  return {
    principalPaise,
    interestPaise,
    outstandingBeforePaise,
    outstandingAfterPaise: Math.max(outstandingBeforePaise - principalPaise, 0)
  };
}

async function refreshLoanPayments(loanId: string) {
  const loan = await requireLoanRow(loanId);
  const payments = asRecords<LoanPaymentRow>(
    (await db
      .prepare(
        `SELECT lp.id, lp.loan_id, lp.transaction_id, lp.payment_type, lp.amount_paise, lp.principal_paise,
                lp.interest_paise, lp.outstanding_before_paise, lp.outstanding_after_paise,
                lp.created_at, lp.updated_at
         FROM loan_payments lp
         JOIN transactions t ON t.id = lp.transaction_id AND t.user_id = lp.user_id
         WHERE lp.loan_id = ? AND lp.user_id = ?
         ORDER BY t.date ASC, t.created_at ASC, lp.id ASC`
      )
      .all(loanId, currentUserId()))
  );

  let outstandingPaise =(await  loan).starting_outstanding_paise;
  for (const payment of payments) {
    const split = calculateLoanPaymentSplitFromOutstanding(
      outstandingPaise,(await 
      loan).annual_interest_rate_bps,
      payment.amount_paise,
      payment.payment_type,(await 
      loan).monthly_emi_paise
    );
    (await db.prepare(
      `UPDATE loan_payments
       SET principal_paise = ?, interest_paise = ?, outstanding_before_paise = ?,
           outstanding_after_paise = ?, updated_at = CURRENT_TIMESTAMP
       WHERE id = ? AND user_id = ?`
    ).run(
      split.principalPaise,
      split.interestPaise,
      split.outstandingBeforePaise,
      split.outstandingAfterPaise,
      payment.id,
      currentUserId()
    ));
    outstandingPaise = split.outstandingAfterPaise;
  }
}

async function getLoanPaymentForTransaction(transactionId: string) {
  return asRecord<LoanPaymentRow | undefined>(
    (await db
      .prepare(
        `SELECT id, loan_id, transaction_id, payment_type, amount_paise, principal_paise,
                interest_paise, outstanding_before_paise, outstanding_after_paise, created_at, updated_at
         FROM loan_payments
         WHERE transaction_id = ? AND user_id = ?
         LIMIT 1`
      )
      .get(transactionId, currentUserId()))
  );
}

async function mapAutopaySubscription(row: AutopaySubscriptionRow): Promise<AutopaySubscriptionSummary> {
  const payments = asRecord<{ count: number; last: string | null }>(
    (await db
      .prepare(
        `SELECT COUNT(*) AS count, MAX(t.date) AS last
         FROM autopay_payments ap JOIN transactions t ON t.id = ap.transaction_id AND t.user_id = ap.user_id
         WHERE ap.subscription_id = ? AND ap.user_id = ?`
      )
      .get(row.id, currentUserId()))
  );
  const paymentCount = Number(payments.count);
  const status: "active" | "expired" = currentIsoDate() >= row.end_date ? "expired" : "active";
  const account = row.account_id ? await getAccountRow(row.account_id) : undefined;

  return {
    id: row.id,
    name: row.name,
    amountPaise: row.amount_paise,
    startDate: row.start_date,
    endDate: row.end_date,
    cadence: row.cadence,
    paymentCount,
    status,
    accountId: row.account_id,
    accountName: account?.name ?? null,
    lastPaidOn: payments.last ?? null,
    ...autopayPause(row),
    isArchived: Boolean(row.is_archived),
    logo: row.logo
  };
}

async function requireAutopayRow(id: string) {
  const row = asRecord<AutopaySubscriptionRow | undefined>(
    (await db
      .prepare(
        `SELECT id, name, amount_paise, start_date, duration_months, end_date, cadence, account_id, debited_through,
                paused_from, paused_until, earlier_pauses, is_archived, created_at, updated_at, logo
         FROM autopay_subscriptions
         WHERE id = ? AND user_id = ?`
      )
      .get(id, currentUserId()))
  );

  if (!row) {
    throw notFound("Subscription not found.");
  }
  return row;
}

async function requireAutopaySummary(id: string) {
  return mapAutopaySubscription(await requireAutopayRow(id));
}

async function requireActiveAutopay(id: string) {
  const subscription = await requireAutopayRow(id);
  if ((await subscription).is_archived) {
    throw badRequest("Archived subscriptions cannot receive new payments.");
  }
  return subscription;
}

async function getAutopayPaymentForTransaction(transactionId: string) {
  return asRecord<{ id: string; subscription_id: string; transaction_id: string } | undefined>(
    (await db
      .prepare(
        `SELECT id, subscription_id, transaction_id
         FROM autopay_payments
         WHERE transaction_id = ? AND user_id = ?
         LIMIT 1`
      )
      .get(transactionId, currentUserId()))
  );
}

async function syncAutopayPaymentForTransaction(
  transactionId: string,
  input: CreateTransactionInput,
  existingSubscriptionId?: string
) {
  if (!input.subscriptionId) {
    return;
  }
  if (input.subcategoryId !== AUTOPAY_SUBCATEGORY_ID) {
    throw badRequest("Only AutoPay transactions can be linked to a subscription.");
  }

  const subscription =
    input.subscriptionId === existingSubscriptionId
      ? await requireAutopayRow(input.subscriptionId)
      : await requireActiveAutopay(input.subscriptionId);
  (await db.prepare(
    `INSERT INTO autopay_payments (id, subscription_id, transaction_id, user_id)
     VALUES (?, ?, ?, ?)`
  ).run(randomUUID(),(await  subscription).id, transactionId, currentUserId()));
}

async function getInvestmentPaymentForTransaction(transactionId: string) {
  return asRecord<{ id: string; investment_id: string; transaction_id: string; quantity: number | null } | undefined>(
    (await db
      .prepare(
        `SELECT id, investment_id, transaction_id, quantity
         FROM investment_payments
         WHERE transaction_id = ? AND user_id = ?
         LIMIT 1`
      )
      .get(transactionId, currentUserId()))
  );
}

/**
 * Links a payment to the holding it went into, so the Investments page counts it.
 *
 * The holding has to be of the kind the payment is filed under: a Stocks payment cannot go into a
 * fund. A new holding named in the same save is made here, of that kind, with nothing typed in yet:
 * its figures as of the day before the payment are nil, so the payment itself is what it holds
 * until its owner types figures from a statement.
 */
async function syncInvestmentPaymentForTransaction(
  transactionId: string,
  input: CreateTransactionInput,
  { creating, reprice }: { creating: boolean; reprice: boolean }
) {
  if (!input.investmentId && !input.newInvestment) {
    return;
  }
  const subcategory = await requireInvestmentSubcategory(input.subcategoryId ?? "");
  if (input.direction !== "outflow") {
    throw badRequest("Only money going into a holding can be linked to it.");
  }

  let investment: InvestmentRow;
  if (input.newInvestment) {
    const builtIn = builtInInvestmentType(subcategory);
    const type = (builtIn ?? "other") as InvestmentType;
    const priced = isPricedInvestmentType(type);
    if (priced && !input.investmentQuantity) {
      throw badRequest(type === "gold" ? "Enter how many grams this bought." : "Enter how many shares this bought.");
    }
    if (type === "gold" && !input.newInvestment.purity) {
      throw badRequest("Choose whether this gold is 24K, 22K or 18K.");
    }
    const id = randomUUID();
    const asOf = previousDay(input.date);
    /* Nothing typed in yet: none held as of the day before, so this payment's money and its units
       are what the holding holds. */
    (await db.prepare(
      `INSERT INTO investments
         (id, type, name, invested_paise, current_value_paise, shares, purchase_date, invested_as_of, value_as_of,
          subcategory_id, quantity_as_of, purity, user_id)
       VALUES (?, ?, ?, 0, 0, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      type,
      input.newInvestment.name,
      priced ? 0 : null,
      input.date,
      asOf,
      asOf,
      builtIn ? null : subcategory.id,
      priced ? asOf : null,
      type === "gold" ? input.newInvestment.purity : null,
      currentUserId()
    ));
    investment = await requireInvestmentRow(id);
  } else {
    investment = await requireInvestmentRow(input.investmentId as string);
    if (!holdingIsOfKind({ type: investment.type, subcategoryId: investment.subcategory_id }, subcategory)) {
      throw badRequest(`${investment.name} is not ${subcategory.name}. Choose a holding of that kind.`);
    }
  }
  const priced = isPricedInvestmentType(investment.type);
  // A new payment into gold or a stock says what it bought; an old one edited for its date or
  // note may not have been asked, and is left as it was.
  if (priced && creating && !input.investmentQuantity) {
    throw badRequest(investment.type === "gold" ? "Enter how many grams this bought." : "Enter how many shares this bought.");
  }
  const quantity = priced ? (input.investmentQuantity ?? null) : null;
  (await db.prepare(
    `INSERT INTO investment_payments (id, investment_id, transaction_id, quantity, user_id)
     VALUES (?, ?, ?, ?, ?)`
  ).run(randomUUID(),investment.id, transactionId, quantity, currentUserId()));

  /* What one share cost in this purchase is that stock's price on its day, and the newest price
     is the one it is valued at. Gold is never priced this way: a jeweller's bill carries making
     charges and tax, so what was paid per gram is not what a gram is worth. */
  if (investment.type === "stocks" && quantity && reprice) {
    const paid = Math.round(input.amountPaise / quantity);
    if (paid > 0 && (!investment.price_as_of || input.date >= investment.price_as_of)) {
      (await db.prepare(
        `UPDATE investments SET unit_price_paise = ?, price_as_of = ?, updated_at = CURRENT_TIMESTAMP
         WHERE id = ? AND user_id = ?`
      ).run(paid, input.date, investment.id, currentUserId()));
    }
  }
}

async function syncLoanPaymentForTransaction(transactionId: string, input: CreateTransactionInput) {
  if (!input.loanId) {
    return;
  }
  if (input.kind !== "emi") {
    throw badRequest("Only Loan transactions can be linked to a loan.");
  }

  const loan = await requireActiveLoan(input.loanId);
  /*
   * Which loans a payment may be linked to.
   *
   * Under one of the loan kinds -- Home, Vehicle, Gold -- the loan has to be filed under that
   * same kind, so a payment marked "Home" cannot be attached to a vehicle loan.
   *
   * The EMI SubType is the exception, and it is the whole point of it: it is the dedicated
   * SubType for paying an instalment, and it offers every EMI still running, exactly as the
   * AutoPay SubType offers every active subscription. Without this the picker fixes-33 added
   * listed EMIs the server then refused -- it offered them because they were running, and this
   * rejected them because they were filed under their own kind rather than under EMI.
   */
  if (!EMI_SUBCATEGORY_IDS.has(input.subcategoryId ?? "") && (await loan).subcategory_id !== input.subcategoryId) {
    throw badRequest("Linked loan must match the selected Loan SubType.");
  }

  const paymentType = input.loanPaymentType ?? "emi";
  const placeholderPrincipalPaise = Math.min(input.amountPaise,(await  loan).starting_outstanding_paise);
  const placeholderOutstandingAfterPaise = Math.max((await loan).starting_outstanding_paise - placeholderPrincipalPaise, 0);
  (await db.prepare(
    `INSERT INTO loan_payments
      (id, loan_id, transaction_id, payment_type, amount_paise, principal_paise, interest_paise,
       outstanding_before_paise, outstanding_after_paise, user_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    randomUUID(),(await 
    loan).id,
    transactionId,
    paymentType,
    input.amountPaise,
    placeholderPrincipalPaise,
    0,(await 
    loan).starting_outstanding_paise,
    placeholderOutstandingAfterPaise,
    currentUserId()
  ));
}

/**
 * The installment charges a card payment carries, oldest first.
 *
 * A card EMI is never paid on its own: the bank charges the month's installment to the card and
 * it is settled with the bill. So an installment is recorded as what it is -- a charge on the
 * card, under the loan's own SubType -- tied to the payment that settled it. That keeps three
 * things true at once: the card's outstanding is right (the charge goes on, the payment takes it
 * off), the EMI's balance comes down by the principal in it, and the month's Loan total still
 * counts the installment, which it could not if the amount were folded into the payment -- a
 * payment is left out of every report on purpose, its charges having been counted when made.
 */
async function cardEmiChargesForPayment(paymentId: string) {
  return asRecords<{ id: string; loan_id: string; amount_paise: number; date: string; account_id: string }>(
    (await db
      .prepare(
        `SELECT t.id, lp.loan_id, t.amount_paise, t.date, t.account_id
         FROM transactions t
         JOIN loan_payments lp ON lp.transaction_id = t.id AND lp.user_id = t.user_id
         WHERE t.linked_transaction_id = ? AND t.user_id = ? AND t.kind = 'emi'
         ORDER BY t.created_at ASC, t.id ASC`
      )
      .all(paymentId, currentUserId()))
  );
}

/** The EMI an allocation names, if it really is an unpaid EMI running on the card being paid. */
async function requireCardEmiOnCard(loanId: string, cardId: string) {
  const loan = await requireActiveLoan(loanId);
  if (loan.account_id !== cardId) {
    throw badRequest(
      loan.account_id
        ? `${loan.name} runs on a different card, so this payment cannot settle it.`
        : `${loan.name} is an ordinary loan, not an EMI on this card.`
    );
  }
  const paid = asRecord<{ principal_paise: number }>(
    (await db
      .prepare(
        `SELECT COALESCE(SUM(principal_paise), 0) AS principal_paise
         FROM loan_payments WHERE loan_id = ? AND user_id = ?`
      )
      .get(loan.id, currentUserId()))
  ).principal_paise;
  if (loan.starting_outstanding_paise - paid <= 0) {
    throw badRequest(`${loan.name} is already paid off.`);
  }
  return loan;
}

/**
 * Bring a card payment's installment charges in line with what it says it covered.
 *
 * Rebuilding is the simplest way to be sure the charges and the payment agree, but it is skipped
 * when nothing about them would change: editing a payment's note should not quietly re-date the
 * installments under it, and re-inserting them would shuffle the order the amortisation reads.
 */
async function syncCardEmiCharges(
  paymentId: string,
  parsed: CreateTransactionInput,
  previousCardId?: string | null
) {
  const existing = await cardEmiChargesForPayment(paymentId);
  const wanted = parsed.kind === "card_payment" ? parsed.cardEmiPayments ?? [] : [];

  if (existing.length && previousCardId && parsed.transferAccountId !== previousCardId) {
    throw badRequest(
      "This payment settled EMI installments on the card it was paying. Delete it and record a " +
        "new payment to move it to another card."
    );
  }

  const unchanged =
    existing.length === wanted.length &&
    existing.every(
      (charge, index) =>
        charge.loan_id === wanted[index].loanId &&
        charge.amount_paise === wanted[index].amountPaise &&
        charge.date === parsed.date &&
        charge.account_id === parsed.transferAccountId
    );
  if (unchanged) {
    return;
  }

  const loansToRefresh = new Set(existing.map((charge) => charge.loan_id));
  for (const charge of existing) {
    (await db.prepare("DELETE FROM transactions WHERE id = ? AND user_id = ?").run(charge.id, currentUserId()));
  }

  for (const allocation of wanted) {
    const emi = await requireCardEmiOnCard(allocation.loanId, parsed.transferAccountId ?? "");
    await insertValidatedTransaction(
      createTransactionSchema.parse({
        batchId: parsed.batchId,
        date: parsed.date,
        // Charged to the card, exactly as the bank charges it there, and paid off by the payment
        // this charge hangs from.
        accountId: parsed.transferAccountId,
        method: "credit_card",
        // The EMI's own name. The row already says Loan and the SubType beside it, so adding
        // "EMI" here only reads back as "Phone on EMI EMI".
        merchant: emi.name,
        subcategoryId: emi.subcategory_id,
        amountPaise: allocation.amountPaise,
        direction: "outflow",
        kind: "emi",
        linkedTransactionId: paymentId,
        loanId: emi.id,
        loanPaymentType: "emi"
      })
    );
    loansToRefresh.add(emi.id);
  }

  for (const loanId of loansToRefresh) {
    await refreshLoanPayments(loanId);
  }
}

/**
 * An installment settled by a card payment is not an event of its own -- it exists because that
 * payment covered it. Editing or deleting it alone would leave the payment claiming to have
 * settled something that is no longer there, and the card's outstanding wrong by that much.
 */
async function refuseIfSettledByCardPayment(row: TransactionRow) {
  if (row.kind !== "emi" || !row.linked_transaction_id) {
    return;
  }
  const parent = await getTransactionRow(row.linked_transaction_id);
  if (parent?.kind === "card_payment") {
    throw badRequest(
      "This installment was settled by a credit-card payment. Change that payment instead."
    );
  }
}

async function getAccount(id: string) {
  const account = await getAccountRow(id);
  if (!account) {
    throw notFound("Account not found.");
  }
  return mapAccountWithBalance(account);
}

async function getAccountRow(id: string) {
  return asRecord<AccountRow | undefined>(
    (await db
      .prepare(
        `SELECT id, name, type, starting_balance_paise, credit_limit_paise, payment_due_day, minimum_balance_paise,
                is_archived, created_at, updated_at, custom_fields, logo
         FROM accounts
         WHERE id = ? AND user_id = ?`
      )
      .get(id, currentUserId()))
  );
}

async function getActiveAccountByName(name: string, exceptId?: string) {
  return asRecord<{ id: string } | undefined>(
    (await db
      .prepare(
        `SELECT id
         FROM accounts
         WHERE name = ?
           AND user_id = ?
           AND is_archived = 0
           -- The cast is for Postgres: a parameter that appears only in an IS NULL test has no
           -- type it can be inferred from, and the statement is rejected before it runs.
           AND (?::text IS NULL OR id != ?)
         LIMIT 1`
      )
      .get(name, currentUserId(), exceptId ?? null, exceptId ?? null))
  );
}

async function getCategoryType(id: string) {
  const row = await getCategoryTypeRow(id);
  if (!row) {
    throw notFound("Type not found.");
  }

  return {
    ...mapCategoryType(await row),
    subcategories: await listSubcategoriesForType(id)
  };
}

async function getCategoryTypeRow(id: string) {
  return asRecord<CategoryTypeRow | undefined>(
    (await db
      .prepare(
        `SELECT id, name, behavior, icon, color, is_system, is_locked, sort_order, created_at
         FROM category_types
         WHERE id = ? AND user_id = ?`
      )
      .get(id, currentUserId()))
  );
}

async function getCategoryTypeByName(name: string) {
  return asRecord<CategoryTypeRow | undefined>(
    (await db
      .prepare(
        `SELECT id, name, behavior, icon, color, is_system, is_locked, sort_order, created_at
         FROM category_types
         WHERE name = ? AND user_id = ?
         LIMIT 1`
      )
      .get(name, currentUserId()))
  );
}

async function requireCategoryType(id: string) {
  const type = await getCategoryTypeRow(id);
  if (!type) {
    throw badRequest("Selected Type does not exist.");
  }
  return type;
}

async function getSubcategory(id: string) {
  const row = await getSubcategoryRow(id);
  if (!row) {
    throw notFound("SubType not found.");
  }
  return mapSubcategory(await row);
}

async function getSubcategoryRow(id: string) {
  return asRecord<SubcategoryRow | undefined>(
    (await db
      .prepare(
        `SELECT id, type_id, name, icon, color, is_system, is_locked, sort_order, created_at
         FROM subcategories
         WHERE id = ? AND user_id = ?`
      )
      .get(id, currentUserId()))
  );
}

async function getSubcategoryByName(typeId: string, name: string) {
  return asRecord<SubcategoryRow | undefined>(
    (await db
      .prepare(
        `SELECT id, type_id, name, icon, color, is_system, is_locked, sort_order, created_at
         FROM subcategories
         WHERE type_id = ?
           AND name = ?
           AND user_id = ?
         LIMIT 1`
      )
      .get(typeId, name, currentUserId()))
  );
}

async function listSubcategoriesForType(typeId: string) {
  return asRecords<SubcategoryRow>(
    (await db
      .prepare(
        `SELECT id, type_id, name, icon, color, is_system, is_locked, sort_order, created_at
         FROM subcategories
         WHERE type_id = ? AND user_id = ?
         ORDER BY sort_order, name`
      )
      .all(typeId, currentUserId()))
  ).map(mapSubcategory);
}

async function getTransactionRow(id: string) {
  return asRecord<TransactionRow | undefined>(
    (await db.prepare("SELECT * FROM transactions WHERE id = ? AND user_id = ?").get(id, currentUserId()))
  );
}

async function requireAccount(id: string) {
  const account = await getAccountRow(id);
  if (!account) {
    throw badRequest("Selected account does not exist.");
  }
  if (account.is_archived) {
    throw badRequest("Selected account is archived.");
  }
  return account;
}

async function resolveTransactionTaxonomy(input: CreateTransactionInput) {
  let typeId = input.typeId;
  const subcategoryId = input.subcategoryId;
  let type: CategoryTypeRow | undefined;
  let subcategory: SubcategoryRow | undefined;

  if (subcategoryId) {
    subcategory = await getSubcategoryRow(subcategoryId);
    if (!subcategory) {
      throw badRequest("Selected SubType does not exist.");
    }
    typeId = typeId ?? subcategory.type_id;
  }

  if (typeId) {
    type = await requireCategoryType(typeId);
  }

  if (subcategory && typeId && subcategory.type_id !== typeId) {
    throw badRequest("Selected SubType does not belong to the selected Type.");
  }

  if (type) {
    const expectedKinds = behaviorToKinds(type.behavior);
    if (!expectedKinds.includes(input.kind)) {
      throw badRequest(`Selected Type does not match the transaction behavior.`);
    }
    /* The EMI kind under an expense Type is for instalments, and an instalment is what an EMI
       SubType says it is. Without this, widening the Type above would let anything filed under
       Expense arrive as an EMI payment. */
    if (type.behavior === "expense" && input.kind === "emi" && !EMI_SUBCATEGORY_IDS.has(subcategory?.id ?? "")) {
      throw badRequest("Only an EMI SubType can record an instalment under Expense.");
    }
    if (type.behavior === "loan" && input.kind === "transfer" && !LENDING_SUBCATEGORY_IDS.has(subcategory?.id ?? "")) {
      throw badRequest("Under Loan, only Lent and Loan repaid move money without being an EMI.");
    }
  }

  return {
    typeId: type?.id ?? null,
    subcategoryId: subcategory?.id ?? null
  };
}

async function validateTransactionAgainstAccounts(input: CreateTransactionInput, account: AccountRow) {
  if (input.method === "credit_card" && account.type !== "credit_card") {
    throw badRequest("Credit-card transactions must use a credit-card account.");
  }

  if (account.type === "credit_card" && input.method !== "credit_card") {
    throw badRequest("Credit-card account transactions must use the Credit card method.");
  }

  /* A ledger records what happened. A date in the future used to be accepted and counted
     straight into the balance while the month figures left it out, so the balance and the
     spending that should explain it disagreed -- and a mistyped year moved the balance with
     nothing on screen to say why. */
  if (input.date > currentIsoDate()) {
    throw badRequest("A transaction cannot be dated in the future. Record it on the day it happens.");
  }

  /* Only two kinds of transaction can deliver money to another account: a self transfer and a
     card payment. Any other subtype carrying a destination used to be accepted, take the money
     out of the source, and deliver it nowhere. */
  if (
    input.transferAccountId &&
    input.kind !== "card_payment" &&
    input.subcategoryId !== SELF_TRANSFER_SUBCATEGORY_ID
  ) {
    throw badRequest(
      "Only a self transfer or a credit-card payment can move money to another account. Choose SubType = Self transfer, or leave the account blank."
    );
  }

  if (LENDING_SUBCATEGORY_IDS.has(input.subcategoryId ?? "") && account.type !== "bank") {
    throw badRequest("Money lent or repaid has to move through a bank account.");
  }

  if (input.kind === "card_payment") {
    if (account.type !== "bank") {
      throw badRequest("Card payments must be paid from a bank account.");
    }
    if (input.direction !== "outflow") {
      throw badRequest("Card payments must be bank outflows.");
    }
    const target = await requireAccount(input.transferAccountId ?? "");
    if ((await target).type !== "credit_card") {
      throw badRequest("Card payments must target a credit-card account.");
    }
  }

  if (input.subcategoryId === SELF_TRANSFER_SUBCATEGORY_ID) {
    if (account.type !== "bank") {
      throw badRequest("Self transfers must move money out of a bank account.");
    }
    if (input.direction !== "outflow") {
      throw badRequest("Self transfers must be recorded as an outflow from the source account.");
    }
    const target = await requireAccount(input.transferAccountId ?? "");
    if ((await target).type !== "bank") {
      throw badRequest("Self transfers must move money into a bank account.");
    }
    if ((await target).is_archived) {
      throw badRequest("Self transfers cannot move money into an archived account.");
    }
  }
}

async function insertSplits(
  transactionId: string,
  splits: NonNullable<CreateTransactionInput["splits"]>
) {
  const insert = db.prepare(
    `INSERT INTO transaction_splits (id, transaction_id, subcategory_id, amount_paise, user_id)
     VALUES (?, ?, ?, ?, ?)`
  );
  const owner = currentUserId();

  for (const split of splits) {
    const subcategory = await getSubcategoryRow(split.subcategoryId);
    if (!subcategory) {
      throw badRequest("Selected split SubType does not exist.");
    }
    await insert.run(randomUUID(), transactionId,(await subcategory).id, split.amountPaise, owner);
  }
}

async function getTransactionSplits(transactionId: string): Promise<{ subcategoryId: string; amountPaise: number; }[]> {
  const rows = asRecords<{ subcategory_id: string | null; amount_paise: number }>(
    (await db.prepare(
      `SELECT subcategory_id, amount_paise
       FROM transaction_splits
       WHERE transaction_id = ? AND user_id = ?
       ORDER BY 1 ASC`
    ).all(transactionId, currentUserId()))
  );

  return rows.map((row) => ({
    subcategoryId: row.subcategory_id ?? "",
    amountPaise: row.amount_paise
  }));
}

function behaviorToKinds(behavior: TaxonomyBehavior): TransactionKind[] {
  switch (behavior) {
    case "expense":
      /*
       * An expense is ordinarily just an expense. "emi" is admitted beside it so that an
       * instalment can be filed under Expense as well as under Loan, which the owner asked for
       * -- a payment going out of the account reads as money spent to them, whatever the loan
       * is doing underneath.
       *
       * This widens what the Type will accept, not what any particular transaction is: the kind
       * is set by the SubType chosen, and a payment can only be linked to an EMI when it is
       * filed under an EMI SubType. The check below enforces that, so an ordinary Groceries
       * expense cannot quietly arrive carrying the EMI kind.
       */
      return ["expense", "emi"];
    case "income":
      return ["income"];
    case "loan":
      /* Transfer for the two lending SubTypes only, which the check where this is used enforces. */
      return ["emi", "transfer"];
    case "investment":
      return ["investment"];
    case "transfer":
      return ["transfer"];
    case "card_payment":
      return ["card_payment"];
    case "refund":
      return ["refund", "reversal"];
    case "adjustment":
      return ["adjustment"];
  }
}

function behaviorToKind(behavior: TaxonomyBehavior): TransactionKind {
  return behaviorToKinds(behavior)[0];
}

function directionForBehavior(behavior: TaxonomyBehavior): Direction {
  return behavior === "income" || behavior === "refund" ? "inflow" : "outflow";
}

async function parseImportRow(
  row: {
    date: string;
    account: string;
    accountType: string;
    type: string;
    typeBehavior: string;
    subtype: string;
    method: string;
    amount: string;
    note: string;
  },
  context: ImportContext,
  batchId?: string
): Promise<{ payload: CreateTransactionInput } | { error: string }> {
  const date = row.date.trim();
  if (!dateSchema.safeParse(date).success) {
    return { error: "Date must be a real calendar date, written YYYY-MM-DD." };
  }

  const accountResult = await ensureImportAccount(context, row.account, row.accountType);
  if ("error" in accountResult) return accountResult;
  const account = accountResult.account;

  const typeResult = await ensureImportType(context, row.type, row.typeBehavior);
  if ("error" in typeResult) return typeResult;
  const type = typeResult.type;

  const method = await parseImportMethod(row.method);
  if (!method) {
    return { error: "Method must be UPI, Credit card, Bank transfer, Cash, or Other." };
  }

  if (account.type === "credit_card" && method !== "credit_card") {
    return { error: "Credit-card account rows must use Method = Credit card." };
  }

  if (method === "credit_card" && account.type !== "credit_card") {
    return { error: "Method = Credit card requires a credit-card account." };
  }

  const amountPaise = parseImportAmount(row.amount);
  if (amountPaise <= 0) {
    return { error: "Amount must be greater than zero." };
  }

  const payload: CreateTransactionInput = {
    batchId,
    date,
    accountId: account.id,
    method,
    merchant: undefined,
    note: row.note || undefined,
    typeId: type.id,
    amountPaise,
    direction: directionForBehavior(type.behavior),
    kind: behaviorToKind(type.behavior)
  };

  if (type.behavior === "card_payment") {
    if (account.type !== "bank") {
      return { error: "Credit Card Payment rows must use a bank account as Account." };
    }
    const targetResult = await ensureImportAccount(
      context,
      row.subtype,
      "Credit card",
      "Credit Card Payment SubType"
    );
    if ("error" in targetResult) return targetResult;
    const targetCard = targetResult.account;
    if (targetCard.type !== "credit_card") {
      return { error: `SubType must be a credit-card name for Credit Card Payment.` };
    }
    payload.transferAccountId = targetCard.id;
    return { payload };
  }

  const subcategoryResult = await ensureImportSubcategory(context, type, row.subtype);
  if ("error" in subcategoryResult) return subcategoryResult;

  payload.subcategoryId = subcategoryResult.subcategory.id;
  return { payload };
}

function exactImportDuplicateKey(input: CreateTransactionInput) {
  return [
    input.date,
    input.accountId,
    input.method,
    input.amountPaise,
    input.direction,
    input.kind,
    input.typeId ?? "",
    input.subcategoryId ?? "",
    input.transferAccountId ?? "",
    input.merchant ?? "",
    input.note ?? ""
  ].join("\u001f");
}

/**
 * The duplicate keys of what is already recorded over the dates an import covers, read once. The
 * key is the same one the file's own rows are compared by, so "already there" means exactly the
 * same fields, as the one-row-at-a-time query it replaces did.
 */
async function existingTransactionKeys(inputs: CreateTransactionInput[]): Promise<Set<string>> {
  if (!inputs.length) return new Set();
  const dates = inputs.map((input) => input.date).sort();
  const rows = asRecords<{
    date: string; account_id: string; method: string; amount_paise: number; direction: string; kind: string;
    type_id: string | null; subcategory_id: string | null; transfer_account_id: string | null;
    merchant: string | null; note: string | null;
  }>(
    await db
      .prepare(
        `SELECT date, account_id, method, amount_paise, direction, kind, type_id, subcategory_id,
                transfer_account_id, merchant, note
         FROM transactions
         WHERE user_id = ? AND date >= ? AND date <= ?`
      )
      .all(currentUserId(), dates[0], dates[dates.length - 1])
  );
  return new Set(
    rows.map((row) =>
      exactImportDuplicateKey({
        date: row.date,
        accountId: row.account_id,
        method: row.method,
        amountPaise: Number(row.amount_paise),
        direction: row.direction,
        kind: row.kind,
        typeId: row.type_id ?? undefined,
        subcategoryId: row.subcategory_id ?? undefined,
        transferAccountId: row.transfer_account_id ?? undefined,
        merchant: row.merchant ?? undefined,
        note: row.note ?? undefined
      } as CreateTransactionInput)
    )
  );
}

function importAccountNameById(context: ImportContext, id: string) {
  for (const account of context.accountsByName.values()) {
    if (account.id === id) return account.name;
  }
  return "Unknown account";
}

type ImportContext = {
  accountsByName: Map<string, AccountRow>;
  typesByName: Map<string, CategoryTypeRow>;
  subcategoriesByTypeAndName: Map<string, SubcategoryRow>;
  plannedAccounts: AccountRow[];
  plannedTypes: CategoryTypeRow[];
  plannedSubcategories: SubcategoryRow[];
  createdAccounts: string[];
  createdTypes: string[];
  createdSubcategories: string[];
  warnings: string[];
};

async function buildImportContext(): Promise<ImportContext> {
  const accounts = asRecords<AccountRow>(
    (await db
      .prepare(
        `SELECT id, name, type, starting_balance_paise, credit_limit_paise, payment_due_day, minimum_balance_paise,
                is_archived, created_at, updated_at, custom_fields, logo
         FROM accounts
         WHERE is_archived = 0 AND user_id = ?`
      )
      .all(currentUserId()))
  );
  const types = asRecords<CategoryTypeRow>(
    (await db
      .prepare(
        `SELECT id, name, behavior, icon, color, is_system, is_locked, sort_order, created_at
         FROM category_types
         WHERE user_id = ?`
      )
      .all(currentUserId()))
  );
  const subcategories = asRecords<SubcategoryRow>(
    (await db
      .prepare(
        `SELECT id, type_id, name, icon, color, is_system, is_locked, sort_order, created_at
         FROM subcategories
         WHERE user_id = ?`
      )
      .all(currentUserId()))
  );

  return {
    accountsByName: new Map(accounts.map((account) => [importKey(account.name), account])),
    typesByName: new Map(types.map((type) => [importKey(type.name), type])),
    subcategoriesByTypeAndName: new Map(
      subcategories.map((subcategory) => [importSubcategoryKey(subcategory.type_id, subcategory.name), subcategory])
    ),
    plannedAccounts: [],
    plannedTypes: [],
    plannedSubcategories: [],
    createdAccounts: [],
    createdTypes: [],
    createdSubcategories: [],
    warnings: []
  };
}

async function ensureImportAccount(
  context: ImportContext,
  rawName: string,
  rawType: string,
  sourceLabel = "Account"
): Promise<{ account: AccountRow } | { error: string }> {
  const name = rawName.trim();
  if (!name) {
    return { error: `${sourceLabel} is required.` };
  }

  const type = await parseImportAccountType(rawType);
  if (!type) {
    return { error: `${sourceLabel} Type must be Bank account, Credit card, or Food card.` };
  }

  const key = importKey(name);
  const existing = context.accountsByName.get(key);
  if (existing) {
    if (existing.type !== type) {
      return {
        error: `${sourceLabel} "${name}" already exists as ${importAccountTypeLabel(existing.type)}, but this row says ${importAccountTypeLabel(type)}.`
      };
    }
    return { account: existing };
  }

  const now = new Date().toISOString();
  const account: AccountRow = {
    id: randomUUID(),
    name,
    type,
    starting_balance_paise: 0,
    minimum_balance_paise: 0,
    credit_limit_paise: type === "credit_card" ? 0 : null,
    payment_due_day: null,
    is_archived: 0,
    created_at: now,
    updated_at: now,
    custom_fields: "[]",
    logo: null
  };
  context.accountsByName.set(key, account);
  context.plannedAccounts.push(account);
  context.createdAccounts.push(`${account.name} (${importAccountTypeLabel(account.type)})`);

  if (account.type === "credit_card") {
    context.warnings.push(`Created credit card "${account.name}" with credit limit ₹0. Update the limit in Accounts.`);
  }

  return { account };
}

async function ensureImportType(
  context: ImportContext,
  rawName: string,
  rawBehavior: string
): Promise<{ type: CategoryTypeRow } | { error: string }> {
  const name = rawName.trim();
  if (!name) {
    return { error: "Type is required." };
  }

  const existing = context.typesByName.get(importKey(name));
  const parsedBehavior = rawBehavior.trim() ? parseImportBehavior(rawBehavior) : null;
  if (rawBehavior.trim() && !parsedBehavior) {
    return { error: "Type Behavior must be Expense, Income, Loan, Investment, Transfer, Refund, or Credit Card Payment." };
  }

  if (existing) {
    if (parsedBehavior && parsedBehavior !== existing.behavior) {
      return {
        error: `Type "${name}" already exists with behavior ${importBehaviorLabel(existing.behavior)}, but this row says ${importBehaviorLabel(parsedBehavior)}.`
      };
    }
    return { type: existing };
  }

  if (!parsedBehavior) {
    return { error: `New Type "${name}" needs a Type Behavior.` };
  }
  if (parsedBehavior === "card_payment") {
    return { error: `Use the default "Credit Card Payment" Type instead of creating another card-payment Type.` };
  }

  const style = logoForName(name) ?? defaultImportStyleForBehavior(parsedBehavior);
  const now = new Date().toISOString();
  const type: CategoryTypeRow = {
    id: randomUUID(),
    name,
    behavior: parsedBehavior,
    icon: style.icon,
    color: style.color,
    is_system: 0,
    is_locked: 0,
    sort_order: await nextImportTypeSort(context),
    created_at: now
  };

  context.typesByName.set(importKey(name), type);
  context.plannedTypes.push(type);
  context.createdTypes.push(`${type.name} (${importBehaviorLabel(type.behavior)})`);
  return { type };
}

async function ensureImportSubcategory(
  context: ImportContext,
  type: CategoryTypeRow,
  rawName: string
): Promise<{ subcategory: SubcategoryRow } | { error: string }> {
  const name = rawName.trim();
  if (!name) {
    return { error: "SubType is required." };
  }

  const key = importSubcategoryKey(type.id, name);
  const existing = context.subcategoriesByTypeAndName.get(key);
  if (existing) {
    return { subcategory: existing };
  }

  const now = new Date().toISOString();
  const style = logoForName(name) ?? type;
  const subcategory: SubcategoryRow = {
    id: randomUUID(),
    type_id: type.id,
    name,
    icon: style.icon,
    color: style.color,
    is_system: 0,
    is_locked: 0,
    sort_order: await nextImportSubcategorySort(context, type.id),
    created_at: now
  };

  context.subcategoriesByTypeAndName.set(key, subcategory);
  context.plannedSubcategories.push(subcategory);
  context.createdSubcategories.push(`${type.name} > ${subcategory.name}`);
  return { subcategory };
}

async function insertImportPlans(context: ImportContext) {
  const insertAccount = db.prepare(
    `INSERT INTO accounts
      (id, name, type, starting_balance_paise, credit_limit_paise, is_archived, created_at, updated_at, user_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const insertType = db.prepare(
    `INSERT INTO category_types
      (id, name, behavior, icon, color, is_system, is_locked, sort_order, created_at, user_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const insertSubcategory = db.prepare(
    `INSERT INTO subcategories
      (id, type_id, name, icon, color, is_system, is_locked, sort_order, created_at, user_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const owner = currentUserId();

  for (const account of context.plannedAccounts) {
    await insertAccount.run(
      account.id,
      account.name,
      account.type,
      account.starting_balance_paise,
      account.credit_limit_paise,
      account.is_archived,
      account.created_at,
      account.updated_at,
      owner
    );
  }

  for (const type of context.plannedTypes) {
    await insertType.run(
      type.id,
      type.name,
      type.behavior,
      type.icon,
      type.color,
      type.is_system,
      type.is_locked,
      type.sort_order,
      type.created_at,
      owner
    );
  }

  for (const subcategory of context.plannedSubcategories) {
    await insertSubcategory.run(
      subcategory.id,
      subcategory.type_id,
      subcategory.name,
      subcategory.icon,
      subcategory.color,
      subcategory.is_system,
      subcategory.is_locked,
      subcategory.sort_order,
      subcategory.created_at,
      owner
    );
  }
}

function parseImportMethod(value: string): CreateTransactionInput["method"] | null {
  const normalized = value.trim().toLowerCase().replace(/[_-]+/g, " ");
  if (normalized === "upi") return "upi";
  if (normalized === "credit card") return "credit_card";
  if (normalized === "bank transfer") return "bank_transfer";
  if (normalized === "cash") return "cash";
  if (normalized === "other") return "other";
  return null;
}

function parseImportAccountType(value: string): AccountType | null {
  const normalized = value.trim().toLowerCase().replace(/[_-]+/g, " ");
  if (normalized === "bank" || normalized === "bank account") return "bank";
  if (normalized === "credit card" || normalized === "card") return "credit_card";
  if (normalized === "food card" || normalized === "foodcard" || normalized === "wallet") return "food_card";
  return null;
}

function parseImportBehavior(value: string): TaxonomyBehavior | null {
  const normalized = value.trim().toLowerCase().replace(/[_-]+/g, " ");
  if (normalized === "expense") return "expense";
  if (normalized === "income") return "income";
  if (normalized === "loan" || normalized === "emi") return "loan";
  if (normalized === "investment") return "investment";
  if (normalized === "transfer") return "transfer";
  if (normalized === "refund" || normalized === "reversal") return "refund";
  if (normalized === "credit card payment" || normalized === "card payment") return "card_payment";
  return null;
}

function importAccountTypeLabel(type: AccountType) {
  if (type === "credit_card") return "Credit card";
  if (type === "food_card") return "Food card";
  return "Bank account";
}

function importBehaviorLabel(behavior: TaxonomyBehavior) {
  if (behavior === "card_payment") return "Credit Card Payment";
  return behavior.charAt(0).toUpperCase() + behavior.slice(1);
}

function defaultImportStyleForBehavior(behavior: TaxonomyBehavior) {
  switch (behavior) {
    case "income":
      return { icon: "arrow-down-circle", color: "#059669" };
    case "loan":
      return { icon: "hand-coins", color: "#be123c" };
    case "investment":
      return { icon: "chart-line", color: "#0284c7" };
    case "transfer":
      return { icon: "paper-plane", color: "#4f46e5" };
    case "refund":
      return { icon: "rotate-ccw", color: "#d97706" };
    case "card_payment":
      return { icon: "credit-card", color: "#ea580c" };
    case "expense":
    default:
      return { icon: "receipt", color: "#16a34a" };
  }
}

async function nextImportTypeSort(context: ImportContext) {
  const maxSort = asRecord<{ max_sort: number | null }>(
    (await db.prepare("SELECT MAX(sort_order) AS max_sort FROM category_types WHERE user_id = ?").get(currentUserId()))
  );
  return (maxSort.max_sort ?? 0) + context.plannedTypes.length + 1;
}

async function nextImportSubcategorySort(context: ImportContext, typeId: string) {
  const maxSort = asRecord<{ max_sort: number | null }>(
    (await db
      .prepare("SELECT MAX(sort_order) AS max_sort FROM subcategories WHERE type_id = ? AND user_id = ?")
      .get(typeId, currentUserId()))
  );
  const plannedMax = context.plannedSubcategories
    .filter((subcategory) => subcategory.type_id === typeId)
    .reduce((max, subcategory) => Math.max(max, subcategory.sort_order), 0);
  return Math.max(maxSort.max_sort ?? 0, plannedMax) + 1;
}

function importKey(value: string) {
  return value.trim().toLowerCase();
}

function importSubcategoryKey(typeId: string, name: string) {
  return `${typeId}:${importKey(name)}`;
}

function parseImportAmount(value: string) {
  const cleaned = value.replace(/[₹,\s]/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) {
    return 0;
  }
  const [rupees, paise = ""] = cleaned.split(".");
  return Number(rupees) * 100 + Number(paise.padEnd(2, "0"));
}

function normalizeHeader(value: string) {
  return value.trim().toLowerCase().replace(/\s+/g, "");
}

function cellText(value: ExcelJS.CellValue) {
  if (value === null || value === undefined) return "";
  if (value instanceof Date) return localIsoDate(value);
  if (typeof value === "object") {
    if ("text" in value && typeof value.text === "string") return value.text;
    if ("result" in value) return cellText(value.result as ExcelJS.CellValue);
    if ("richText" in value && Array.isArray(value.richText)) {
      return value.richText.map((part) => part.text).join("");
    }
  }
  return String(value).trim();
}

function currentIsoDate() {
  return localIsoDate(new Date());
}

function cardPaymentSubTypeName(transaction: TransactionSummary) {
  return transaction.transferAccountName ?? "";
}

async function findDuplicateCandidates(input: {
  id: string;
  accountId: string;
  date: string;
  amountPaise: number;
  direction: Direction;
}) {
  const rows = asRecords<TransactionRow & JoinedFields>(
    (await db
      .prepare(
        `SELECT ${transactionSelectFields}
         FROM transactions t
         ${transactionJoins}
         WHERE t.user_id = ?
           AND t.id != ?
           AND t.account_id = ?
           AND t.amount_paise = ?
           AND t.direction = ?
           AND ABS(t.date::date - ?::date) <= 2
         ORDER BY t.date DESC, t.id DESC
         LIMIT 5`
      )
      .all(currentUserId(), input.id, input.accountId, input.amountPaise, input.direction, input.date))
  );

  return rows.map(mapTransaction);
}

/**
 * The unpaid principal of each card's EMIs, keyed by card.
 *
 * Read through listLoans so there is exactly one definition of what an EMI still owes -- the EMI
 * page and the card's outstanding cannot disagree, because they are the same number.
 */
async function cardEmiOutstandingByAccount(): Promise<Map<string, number>> {
  const totals = new Map<string, number>();
  // Archived too. Archiving hides an EMI from the tracker; the card still owes what it owes,
  // and leaving it out here quietly raised net worth by the balance of anything archived.
  for (const emi of await listLoans(true, "card-emi")) {
    if (!emi.accountId) continue;
    totals.set(emi.accountId, (totals.get(emi.accountId) ?? 0) + emi.outstandingPaise);
  }
  return totals;
}

/**
 * How much a payment the app takes by itself may be: the balance on a bank, what is left of the
 * limit on a card. A card with no limit recorded has no ceiling to check against, so the charge
 * goes through -- the alternative is refusing to record a payment the bank has already made, on
 * the grounds that the app was not told the limit. "No limit" is stored as 0, not null: a card
 * saved with the box left empty gets 0, so 0 has to mean none here, as it does everywhere else.
 */
function roomToPay(account: AccountSummary): number {
  if (account.type !== "credit_card") return account.balancePaise;
  const limit = account.creditLimitPaise ?? 0;
  if (limit <= 0) return Number.MAX_SAFE_INTEGER;
  return account.availableLimitPaise ?? Math.max(limit - account.outstandingPaise, 0);
}

async function mapAccountWithBalance(account: AccountRow, emiByCard?: Map<string, number>): Promise<AccountSummary> {
  if (account.type === "credit_card") {
    const cardActivity = asRecord<{ total: number | null }>(
      (await db
        .prepare(
          `SELECT SUM(
             CASE
               WHEN account_id = ? AND direction = 'outflow' THEN amount_paise
               WHEN account_id = ? AND direction = 'inflow' THEN -amount_paise
               WHEN kind = 'card_payment' AND transfer_account_id = ? THEN -amount_paise
               ELSE 0
             END
           ) AS total
           FROM transactions
           WHERE user_id = ? AND (account_id = ? OR transfer_account_id = ?)`
        )
        .get(account.id, account.id, account.id, currentUserId(), account.id, account.id))
    );
    const spendOutstanding = account.starting_balance_paise + (cardActivity.total ?? 0);
    // An EMI carries its own balance and is added on top: the purchase behind it is deliberately
    // not entered as a card transaction, so there is nothing here to double count.
    const emiOutstanding = (emiByCard ?? (await cardEmiOutstandingByAccount())).get(account.id) ?? 0;
    const outstanding = spendOutstanding + emiOutstanding;
    const creditLimit = account.credit_limit_paise ?? 0;
    const lastPayment = asRecord<{ last: string | null }>(
      (await db
        .prepare(
          `SELECT MAX(date) AS last FROM transactions
           WHERE user_id = ? AND kind = 'card_payment' AND transfer_account_id = ?`
        )
        .get(currentUserId(), account.id))
    );

    return {
      id: account.id,
      name: account.name,
      type: account.type,
      startingBalancePaise: account.starting_balance_paise,
      creditLimitPaise: creditLimit,
      balancePaise: 0,
      outstandingPaise: outstanding,
      spendOutstandingPaise: spendOutstanding,
      emiOutstandingPaise: emiOutstanding,
      // A card has an outstanding rather than a balance; the minimum does not apply.
      minimumBalancePaise: 0,
      // Never more than the card's own limit: paying a card more than it owes, or a credit
      // landing on it, used to read as spending power the bank has not given.
      availableLimitPaise: Math.min(Math.max(creditLimit - outstanding, 0), creditLimit),
      paymentDueDay: account.payment_due_day ?? null,
      lastPaymentOn: lastPayment.last ?? null,
      isArchived: Boolean(account.is_archived),
      customFields: parseStoredCustomFields(account.custom_fields),
      logo: account.logo
    };
  }

  const bankActivity = asRecord<{ total: number | null }>(
    (await db
      .prepare(
        `SELECT SUM(
           CASE
             WHEN account_id = ? AND direction = 'inflow' THEN amount_paise
             WHEN account_id = ? THEN -amount_paise
             ELSE amount_paise
           END
         ) AS total
         FROM transactions
         WHERE user_id = ?
           AND (account_id = ?
                OR (subcategory_id = ? AND transfer_account_id = ?))`
      )
      .get(account.id, account.id, currentUserId(), account.id, SELF_TRANSFER_SUBCATEGORY_ID, account.id))
  );
  const balance = account.starting_balance_paise + (bankActivity.total ?? 0);

  return {
    id: account.id,
    name: account.name,
    type: account.type,
    startingBalancePaise: account.starting_balance_paise,
    creditLimitPaise: null,
    balancePaise: balance,
    outstandingPaise: 0,
    // Not a card: there is no spend-versus-EMI split to make.
    spendOutstandingPaise: 0,
    emiOutstandingPaise: 0,
    minimumBalancePaise: account.minimum_balance_paise ?? 0,
    availableLimitPaise: null,
    paymentDueDay: account.payment_due_day ?? null,
    lastPaymentOn: null,
    isArchived: Boolean(account.is_archived),
    customFields: parseStoredCustomFields(account.custom_fields),
    logo: account.logo
  };
}

function mapCategoryType(row: CategoryTypeRow): Omit<CategoryTypeSummary, "subcategories"> {
  return {
    id: row.id,
    name: row.name,
    behavior: row.behavior,
    icon: row.icon,
    color: row.color,
    isSystem: Boolean(row.is_system),
    isLocked: Boolean(row.is_locked),
    sortOrder: row.sort_order
  };
}

function mapSubcategory(row: SubcategoryRow): SubcategorySummary {
  return {
    id: row.id,
    typeId: row.type_id,
    name: row.name,
    icon: row.icon,
    color: row.color,
    isSystem: Boolean(row.is_system),
    isLocked: Boolean(row.is_locked),
    sortOrder: row.sort_order
  };
}

type JoinedFields = {
  refunded_paise: number;
  card_emi_paise: number;
  account_name: string;
  account_type: AccountType;
  category_name: string | null;
  category_icon: string | null;
  category_color: string | null;
  type_name: string | null;
  type_behavior: TaxonomyBehavior | null;
  type_icon: string | null;
  type_color: string | null;
  subcategory_name: string | null;
  subcategory_icon: string | null;
  subcategory_color: string | null;
  transfer_account_name: string | null;
  loan_id: string | null;
  loan_name: string | null;
  loan_payment_type: LoanPaymentType | null;
  loan_principal_paise: number | null;
  loan_interest_paise: number | null;
  subscription_id: string | null;
  subscription_name: string | null;
  investment_id: string | null;
  investment_name: string | null;
  investment_quantity: number | null;
  vacation_id: string | null;
  vacation_name: string | null;
  lent_loan_id: string | null;
  lent_loan_name: string | null;
  shared_with: BillShare[];
};

/**
 * Everything a transaction row is shown with. Every join carries the owner as well as the key,
 * so a join cannot reach across to another person's account, Type or trip even if the row it
 * starts from were somehow theirs. The caller still has to scope `t` itself.
 */
const transactionJoins = `JOIN accounts a ON a.id = t.account_id AND a.user_id = t.user_id
         LEFT JOIN category_types ct ON ct.id = t.type_id AND ct.user_id = t.user_id
         LEFT JOIN subcategories sc ON sc.id = t.subcategory_id AND sc.user_id = t.user_id
         LEFT JOIN accounts ta ON ta.id = t.transfer_account_id AND ta.user_id = t.user_id
         LEFT JOIN loan_payments lp ON lp.transaction_id = t.id AND lp.user_id = t.user_id
         LEFT JOIN loans l ON l.id = lp.loan_id AND l.user_id = t.user_id
         LEFT JOIN autopay_payments ap ON ap.transaction_id = t.id AND ap.user_id = t.user_id
         LEFT JOIN autopay_subscriptions s ON s.id = ap.subscription_id AND s.user_id = t.user_id
         LEFT JOIN investment_payments ip ON ip.transaction_id = t.id AND ip.user_id = t.user_id
         LEFT JOIN investments iv ON iv.id = ip.investment_id AND iv.user_id = t.user_id
         LEFT JOIN vacation_expenses vx ON vx.transaction_id = t.id AND vx.user_id = t.user_id
         LEFT JOIN vacations vc ON vc.id = vx.vacation_id AND vc.user_id = t.user_id
         LEFT JOIN lent_loan_transactions llt ON llt.transaction_id = t.id AND llt.user_id = t.user_id
         LEFT JOIN lent_loans ll ON ll.id = llt.lent_loan_id AND ll.user_id = t.user_id`;

const transactionSelectFields = `
  t.id,
  t.batch_id,
  t.date,
  t.account_id,
  t.method,
  t.merchant,
  t.note,
  t.type_id,
  t.subcategory_id,
  t.amount_paise,
  t.direction,
  t.kind,
  t.status,
  t.transfer_account_id,
  t.linked_transaction_id,
  (SELECT COALESCE(SUM(r.amount_paise), 0) FROM transactions r
   WHERE r.linked_transaction_id = t.id AND r.kind IN ('refund', 'reversal')) AS refunded_paise,
  (SELECT COALESCE(SUM(e.amount_paise), 0) FROM transactions e
   WHERE e.linked_transaction_id = t.id AND e.kind = 'emi' AND e.user_id = t.user_id) AS card_emi_paise,
  t.created_at,
  t.updated_at,
  a.name AS account_name,
  a.type AS account_type,
  ct.name AS type_name,
  ct.behavior AS type_behavior,
  ct.icon AS type_icon,
  ct.color AS type_color,
  sc.name AS subcategory_name,
  sc.icon AS subcategory_icon,
  sc.color AS subcategory_color,
  ta.name AS transfer_account_name,
  lp.loan_id AS loan_id,
  l.name AS loan_name,
  lp.payment_type AS loan_payment_type,
  lp.principal_paise AS loan_principal_paise,
  lp.interest_paise AS loan_interest_paise,
  ap.subscription_id AS subscription_id,
  s.name AS subscription_name,
  ip.investment_id AS investment_id,
  iv.name AS investment_name,
  ip.quantity AS investment_quantity,
  vx.vacation_id AS vacation_id,
  vc.name AS vacation_name,
  llt.lent_loan_id AS lent_loan_id,
  ll.name AS lent_loan_name,
  (SELECT COALESCE(json_agg(json_build_object('name', bs.name, 'amountPaise', bs.amount_paise) ORDER BY bs.name), '[]'::json)
   FROM bill_shares bs WHERE bs.transaction_id = t.id AND bs.user_id = t.user_id) AS shared_with
`;

function mapTransaction(row: TransactionRow & JoinedFields): TransactionSummary {
  return {
    id: row.id,
    batchId: row.batch_id,
    date: row.date,
    accountId: row.account_id,
    accountName: row.account_name,
    accountType: row.account_type,
    method: row.method,
    merchant: row.merchant,
    note: row.note,
    categoryName: row.subcategory_name,
    categoryIcon: row.subcategory_icon,
    categoryColor: row.subcategory_color,
    typeId: row.type_id,
    typeName: row.type_name,
    typeIcon: row.type_icon,
    typeColor: row.type_color,
    typeBehavior: row.type_behavior,
    subcategoryId: row.subcategory_id,
    subcategoryName: row.subcategory_name,
    subcategoryIcon: row.subcategory_icon,
    subcategoryColor: row.subcategory_color,
    amountPaise: row.amount_paise,
    direction: row.direction,
    kind: row.kind,
    status: row.status,
    transferAccountId: row.transfer_account_id,
    transferAccountName: row.transfer_account_name,
    linkedTransactionId: row.linked_transaction_id,
    refundedPaise: row.refunded_paise ?? 0,
    cardEmiPaise: row.card_emi_paise ?? 0,
    loanId: row.loan_id,
    loanName: row.loan_name,
    loanPaymentType: row.loan_payment_type,
    loanPrincipalPaise: row.loan_principal_paise,
    loanInterestPaise: row.loan_interest_paise,
    subscriptionId: row.subscription_id,
    subscriptionName: row.subscription_name,
    investmentId: row.investment_id,
    investmentName: row.investment_name,
    investmentQuantity: row.investment_quantity === null ? null : Number(row.investment_quantity),
    vacationId: row.vacation_id,
    vacationName: row.vacation_name,
    lentLoanId: row.lent_loan_id,
    lentLoanName: row.lent_loan_name,
    sharedWith: row.shared_with,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

function resolveReportRange(month: string, from?: string, to?: string) {
  const safeMonth = /^\d{4}-\d{2}$/.test(month) ? month : currentMonth();
  const start = from && isIsoDate(from) ? from : `${safeMonth}-01`;
  const end = to && isIsoDate(to) ? to : monthEndDate(safeMonth);

  if (start > end) {
    throw badRequest("From date must be before or equal to To date.");
  }

  return { month: safeMonth, start, end };
}

function isIsoDate(value: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value);
}

function currentMonth() {
  const today = new Date();
  return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}`;
}

function localIsoDateFromSqliteTimestamp(timestamp: string) {
  const parsed = new Date(`${timestamp.replace(" ", "T")}Z`);
  return Number.isNaN(parsed.getTime()) ? currentIsoDate() : localIsoDate(parsed);
}

function addMonths(month: string, count: number) {
  const [year, monthIndex] = month.split("-").map(Number);
  const date = new Date(year, monthIndex - 1 + count, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

function monthEndDate(month: string) {
  const [year, monthIndex] = month.split("-").map(Number);
  return localIsoDate(new Date(year, monthIndex, 0));
}

export function addMonthsToIsoDate(isoDate: string, count: number) {
  const [year, monthIndex, day] = isoDate.split("-").map(Number);
  const target = new Date(year, monthIndex - 1 + count, 1);
  const daysInTargetMonth = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  const clampedDay = Math.min(day, daysInTargetMonth);
  return localIsoDate(new Date(target.getFullYear(), target.getMonth(), clampedDay));
}

function localIsoDate(date: Date) {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0")
  ].join("-");
}

function csvCell(value: string) {
  // Neutralize spreadsheet formula injection: a cell that a spreadsheet would
  // read as a formula (leading = + - @, or a leading control character) is
  // prefixed with a single quote so Excel/Sheets treat it as plain text.
  const guarded = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return `"${guarded.replace(/"/g, '""')}"`;
}

async function setSetting(key: string, value: string) {
  if (isPerPersonSetting(key)) {
    (await db.prepare(
      `INSERT INTO user_settings (user_id, key, value)
       VALUES (?, ?, ?)
       ON CONFLICT(user_id, key) DO UPDATE SET value = excluded.value`
    ).run(currentUserId(), key, value));
    return;
  }

  (await db.prepare(
    `INSERT INTO app_settings (key, value)
     VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`
  ).run(key, value));
}

async function setOptionalSetting(key: string, value: string | null) {
  if (value === null) {
    if (isPerPersonSetting(key)) {
      (await db.prepare("DELETE FROM user_settings WHERE user_id = ? AND key = ?").run(currentUserId(), key));
    } else {
      (await db.prepare("DELETE FROM app_settings WHERE key = ?").run(key));
    }
    return;
  }

  await setSetting(key, value);
}


function emailTaken() {
  return Object.assign(new Error("That email already belongs to another account."), { statusCode: 409 });
}

export function badRequest(message: string) {
  const error = new Error(message);
  Object.assign(error, { statusCode: 400 });
  return error;
}

export function notFound(message: string) {
  const error = new Error(message);
  Object.assign(error, { statusCode: 404 });
  return error;
}
