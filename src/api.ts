import type { CustomField, HoldingGrouping } from "../shared/finance.ts";
import type { MonthlyStatement } from "../shared/statement.ts";
import type { VoiceDraft } from "../shared/voice.ts";
import type { BudgetTrendReport, TrendMode, TrendReport, TrendWindow } from "../shared/trends.ts";
import type { CreateGoalInput, Nudges, SavingsGoal, UpdateGoalInput, YearInReview } from "../shared/engagement.ts";
import type {
  CardSpendHistory,
  Account,
  AutopaySubscription,
  BackupStatus,
  Batch,
  Bootstrap,
  BudgetLine,
  BudgetPlan,
  CategoryType,
  CreateTransactionPayload,
  InsurancePolicy,
  LentLoan,
  Investment,
  InvestmentType,
  GoldPrices,
  GoldPurity,
  PayoutFrequency,
  Vacation,
  Loan,
  MonthlyReport,
  ScheduledPayment,
  PaymentHistory,
  Subcategory,
  Overview,
  Transaction,
  UserProfile,
  WealthSummary,
  UpcomingPayments
} from "./types";

/** A holding. A Post Office one brings its payout schedule and derives its own current value. */
type InvestmentPayload = {
  type: InvestmentType;
  name: string;
  investedPaise: number;
  currentValuePaise?: number;
  /** Grams for gold, shares for stocks. */
  shares?: number;
  purity?: GoldPurity;
  /** Today's price of one unit: a stock's own, or the household's gram of this purity of gold. */
  unitPricePaise?: number;
  purchaseDate?: string;
  note?: string;
  payoutFrequency?: PayoutFrequency;
  payoutAmountPaise?: number;
  payoutDay?: number;
  payoutAccountId?: string;
  payoutEndDate?: string;
  sipAmountPaise?: number;
  sipDay?: number;
  sipAccountId?: string;
  /** The Investment SubType naming a kind of its own; only with type "other". Never null. */
  subcategoryId?: string;
  customFields?: CustomField[];
};

/**
 * The same fields, but each one may also be null -- which only an edit can mean. The server
 * reads a null as "switch this off" and an absent key as "nobody touched it". A new holding has
 * nothing to switch off, so creating one takes the stricter shape above.
 */
type InvestmentUpdate = Partial<{ [Field in keyof InvestmentPayload]: InvestmentPayload[Field] | null }> & {
  /** As an AutoPay's, for the fund's SIP. */
  pause?: PauseChange;
};

export type PauseChange = { until: string | null } | null;

/**
 * The same payload with every switched-off field dropped, for a create -- which has nothing to
 * switch off, and whose schema refuses a null. One object is built either way so the two paths
 * cannot drift apart.
 */
export function withoutCleared<Payload extends object>(payload: Payload) {
  return Object.fromEntries(Object.entries(payload).filter(([, value]) => value !== null)) as {
    [Field in keyof Payload]: Exclude<Payload[Field], null>;
  };
}

type ApiOptions = Omit<RequestInit, "body"> & {
  body?: unknown;
};

/** "amountPaise" -> "Amount", "transferAccountId" -> "Transfer account": the field as a form names it. */
function fieldLabel(path: string) {
  const last = path.split(".").filter((part) => !/^\d+$/.test(part)).pop() ?? "";
  const words = last.replace(/(Paise|Id|Bps)$/, "").replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : "";
}

/**
 * What the server said was wrong, in words. A refused field comes back as "Validation error" plus
 * the details of each field, and showing only the first half told nobody which field to fix.
 */
export function refusalMessage(payload: { error?: string; details?: Array<{ path?: string; message?: string }> }) {
  const details = Array.isArray(payload.details) ? payload.details.filter((item) => item?.message) : [];
  if (payload.error === "Validation error" && details.length) {
    return details
      .slice(0, 2)
      .map((item) => {
        const label = fieldLabel(String(item.path ?? ""));
        return label ? `${label}: ${item.message}` : String(item.message);
      })
      .join(" ");
  }
  return payload.error ?? "Request failed.";
}

/** Dispatched on window when the server says this browser is no longer signed in. */
export const SESSION_ENDED_EVENT = "ft:session-ended";

async function api<T>(path: string, options: ApiOptions = {}): Promise<T> {
  const headers =
    options.body === undefined
      ? options.headers
      : {
          "content-type": "application/json",
          ...(options.headers ?? {})
        };

  const response = await fetch(path, {
    ...options,
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body)
  });
  return answerOf<T>(path, response);
}

/** What came back, or the refusal as an error. Shared with the one upload that is not JSON. */
async function answerOf<T>(path: string, response: Response): Promise<T> {
  if (!response.ok) {
    const payload = await response.json().catch(() => ({}));
    const error = new Error(refusalMessage(payload));
    // The app has to tell "you are not signed in" apart from "that went wrong", so it can show
    // the sign-in screen rather than an error about a request nobody made.
    if (response.status === 401) {
      (error as Error & { notSignedIn?: boolean }).notSignedIn = true;
      // A session that ends while the app is open -- thirty days up, or a password changed on
      // another device -- would otherwise fail every save with "Not signed in." until a reload.
      // The app listens for this and goes to the sign-in. A refused sign-in is not a session ending.
      if (path !== "/api/auth/sign-in" && typeof window !== "undefined") {
        window.dispatchEvent(new Event(SESSION_ENDED_EVENT));
      }
    }
    throw error;
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return response.json() as Promise<T>;
}

export type SignedIn = { signedIn: boolean; email?: string; isOwner?: boolean };

function trendParams(mode: TrendMode, window: TrendWindow, accountId?: string) {
  const params = new URLSearchParams({ mode });
  if (window.year) params.set("year", String(window.year));
  if (window.month) params.set("month", window.month);
  if (accountId) params.set("accountId", accountId);
  return params;
}

export const Api = {
  me: () => api<SignedIn>("/api/auth/me"),
  signIn: (email: string, password: string) =>
    api<{ ok: true }>("/api/auth/sign-in", { method: "POST", body: { email, password } }),
  signUp: (name: string, email: string, password: string) =>
    api<{ ok: true }>("/api/auth/sign-up", { method: "POST", body: { name, email, password } }),
  signOut: () => api<{ ok: true }>("/api/auth/sign-out", { method: "POST" }),
  authOptions: () => api<{ passwordReset: boolean }>("/api/auth/options"),
  forgotPassword: (email: string) => api<{ ok: true }>("/api/auth/forgot", { method: "POST", body: { email } }),
  resetPassword: (token: string, password: string) =>
    api<{ ok: true }>("/api/auth/reset", { method: "POST", body: { token, password } }),
  deleteMyAccount: (password: string) =>
    api<{ ok: true }>("/api/auth/delete-account", { method: "POST", body: { password } }),
  onboarding: () =>
    api<{ transaction: boolean; budget: boolean; autopay: boolean; secondAccount: boolean }>("/api/onboarding"),
  changePassword: (currentPassword: string, newPassword: string) =>
    api<{ ok: true; sessionsEnded: number }>("/api/auth/password", {
      method: "POST",
      body: { currentPassword, newPassword },
    }),
  bootstrap: () => api<Bootstrap>("/api/bootstrap"),
  profile: () => api<UserProfile>("/api/profile"),
  updateProfile: (body: Partial<UserProfile> & { currentPassword?: string }) =>
    api<UserProfile>("/api/profile", { method: "PATCH", body }),
  merchants: () =>
    api<Array<{ name: string; count: number; typeId: string | null; subcategoryId: string | null }>>("/api/merchants"),
  updateSettings: (body: {
    cardUtilizationAlertPercent?: number;
    insuranceReminderDays?: number;
    holdingGrouping?: HoldingGrouping;
    simpleMode?: boolean;
    defaultAccountId?: string | null;
    tourPending?: false;
    checklistDismissed?: true;
    pageHintSeen?: string;
    emailMonthly?: boolean;
    emailBills?: boolean;
  }) =>
    api<Record<string, string>>("/api/settings", { method: "PATCH", body }),
  /** One month's report, every figure finished on the server; the transactions only when asked for. */
  statement: (month: string, appendix: boolean) =>
    api<MonthlyStatement>(`/api/reports/statement?${new URLSearchParams({ month, ...(appendix ? { appendix: "1" } : {}) })}`),
  /** A whole year, from the same monthly report the pages use. With no year, the one just ended. */
  yearInReview: (year?: number) =>
    api<YearInReview>(`/api/reports/year${year ? `?${new URLSearchParams({ year: String(year) })}` : ""}`),
  /** What the bell and Overview ring for beyond bills. */
  nudges: () => api<Nudges>("/api/nudges"),
  milestoneSeen: (key: string) => api<{ seen: string }>("/api/nudges/seen", { method: "POST", body: { key } }),
  dismissRepeating: (key: string) => api<{ dismissed: string }>("/api/nudges/dismiss", { method: "POST", body: { key } }),
  goals: () => api<SavingsGoal[]>("/api/goals"),
  createGoal: (body: CreateGoalInput) => api<SavingsGoal>("/api/goals", { method: "POST", body }),
  updateGoal: (id: string, body: UpdateGoalInput) => api<SavingsGoal>(`/api/goals/${id}`, { method: "PATCH", body }),
  deleteGoal: (id: string) => api<{ deleted: true }>(`/api/goals/${id}`, { method: "DELETE" }),
  wealth: (accountId?: string) =>
    api<WealthSummary>(`/api/wealth${accountId ? `?${new URLSearchParams({ accountId })}` : ""}`),
  upcoming: (windowDays = 7) =>
    api<UpcomingPayments>(`/api/upcoming?${new URLSearchParams({ windowDays: String(windowDays) })}`),
  overview: (accountId?: string, month?: string) => {
    const params = new URLSearchParams();
    if (accountId) params.set("accountId", accountId);
    if (month) params.set("month", month);
    return api<Overview>(`/api/overview?${params}`);
  },
  accounts: () => api<Account[]>("/api/accounts"),
  createAccount: (body: {
    name: string;
    type: "bank" | "credit_card" | "food_card";
    startingBalancePaise: number;
    creditLimitPaise?: number;
    paymentDueDay?: number | null;
    minimumBalancePaise?: number;
    customFields?: CustomField[];
    logo?: string | null;
  }) => api<Account>("/api/accounts", { method: "POST", body }),
  updateAccount: (
    id: string,
    body: {
      name?: string;
      startingBalancePaise?: number;
      creditLimitPaise?: number;
      paymentDueDay?: number | null;
      isArchived?: boolean;
      customFields?: CustomField[];
      logo?: string | null;
    }
  ) =>
    api<Account>(`/api/accounts/${id}`, { method: "PATCH", body }),
  deleteAccount: (id: string) =>
    api<{ ok: true; mode: "deleted" | "hidden" }>(`/api/accounts/${id}`, { method: "DELETE" }),
  categoryTypes: () => api<CategoryType[]>("/api/category-types"),
  createCategoryType: (body: { name: string; behavior: string; icon: string; color: string }) =>
    api<CategoryType>("/api/category-types", { method: "POST", body }),
  /* Six calendar months of what went onto one credit card. */
  cardSpendHistory: (id: string) => api<CardSpendHistory>(`/api/accounts/${id}/spend-history`),
  updateCategoryTypeLogo: (id: string, body: { icon: string; color: string }) =>
    api<CategoryType>(`/api/category-types/${id}`, { method: "PATCH", body }),
  deleteCategoryType: (id: string) => api<{ ok: true }>(`/api/category-types/${id}`, { method: "DELETE" }),
  createSubcategory: (body: { typeId: string; name: string; icon: string; color: string }) =>
    api<Subcategory>("/api/subcategories", { method: "POST", body }),
  updateSubcategoryLogo: (id: string, body: { icon: string; color: string }) =>
    api<Subcategory>(`/api/subcategories/${id}`, { method: "PATCH", body }),
  deleteSubcategory: (id: string) => api<{ ok: true }>(`/api/subcategories/${id}`, { method: "DELETE" }),
  loans: (includeArchived = true) =>
    api<Loan[]>(`/api/loans?${new URLSearchParams({ includeArchived: String(includeArchived) })}`),
  cardEmis: (includeArchived = true) =>
    api<Loan[]>(
      `/api/loans?${new URLSearchParams({ includeArchived: String(includeArchived), kind: "card-emi" })}`,
    ),
  createLoan: (body: {
    name: string;
    subcategoryId: string;
    principalAmountPaise: number;
    startingOutstandingPaise: number;
    startMonth: string;
    annualInterestRateBps: number;
    tenureMonths: number;
    monthlyEmiPaise: number;
    emiDueDay?: number | null;
    accountId?: string | null;
    customFields?: CustomField[];
  }) => api<Loan>("/api/loans", { method: "POST", body }),
  updateLoan: (id: string, body: Partial<{
    name: string;
    subcategoryId: string;
    principalAmountPaise: number;
    startingOutstandingPaise: number;
    startMonth: string;
    annualInterestRateBps: number;
    tenureMonths: number;
    monthlyEmiPaise: number;
    emiDueDay: number | null;
    /** The card an EMI runs on; null takes it off the card. */
    accountId: string | null;
    isArchived: boolean;
    customFields: CustomField[];
  }>) => api<Loan>(`/api/loans/${id}`, { method: "PATCH", body }),
  /* Deletes the loan or EMI. Its transactions stay; only the amortisation records go with it. */
  deleteLoan: (id: string) =>
    api<{ ok: true; mode: "deleted"; paymentsUnlinked: number }>(`/api/loans/${id}`, { method: "DELETE" }),
  subscriptions: (includeArchived = true) =>
    api<AutopaySubscription[]>(
      `/api/subscriptions?${new URLSearchParams({ includeArchived: String(includeArchived) })}`
    ),
  createSubscription: (body: {
    name: string;
    amountPaise: number;
    startDate: string;
    endDate: string;
    cadence: string;
    accountId?: string;
    logo?: string | null;
  }) => api<AutopaySubscription>("/api/subscriptions", { method: "POST", body }),
  updateSubscription: (
    id: string,
    body: Partial<{
      name: string;
      amountPaise: number;
      startDate: string;
      endDate: string;
      cadence: string;
      /** The bank it is taken from; null detaches it and it stops paying itself. */
      accountId: string | null;
      isArchived: boolean;
      logo: string | null;
      /** Pauses it from today until a day, or until resumed; null resumes it. */
      pause: PauseChange;
    }>
  ) => api<AutopaySubscription>(`/api/subscriptions/${id}`, { method: "PATCH", body }),
  deleteSubscription: (id: string) =>
    api<{ ok: true; mode: "archived" }>(`/api/subscriptions/${id}`, { method: "DELETE" }),
  insurancePolicies: () => api<InsurancePolicy[]>("/api/insurance"),
  createInsurancePolicy: (body: {
    kind: string;
    name: string;
    policyNumber: string;
    startDate: string;
    endDate: string;
    cadence: string;
    premiumPaise: number;
    accountId?: string;
    customFields?: CustomField[];
  }) => api<InsurancePolicy>("/api/insurance", { method: "POST", body }),
  updateInsurancePolicy: (
    id: string,
    body: Partial<{
      kind: string;
      name: string;
      policyNumber: string;
      startDate: string;
      endDate: string;
      cadence: string;
      premiumPaise: number;
      /** The account it is taken from; null detaches it and it stops paying itself. */
      accountId: string | null;
      customFields: CustomField[];
    }>
  ) => api<InsurancePolicy>(`/api/insurance/${id}`, { method: "PATCH", body }),
  deleteInsurancePolicy: (id: string) =>
    api<{ ok: true; mode: "deleted"; paymentsUnlinked: number }>(`/api/insurance/${id}`, { method: "DELETE" }),
  lentLoans: () => api<LentLoan[]>("/api/lent-loans"),
  createLentLoan: (body: { name: string; amountPaise: number; lentOn: string; accountId: string; alreadyRecorded?: boolean }) =>
    api<LentLoan>("/api/lent-loans", { method: "POST", body }),
  updateLentLoan: (id: string, body: Partial<{ name: string; amountPaise: number; lentOn: string }>) =>
    api<LentLoan>(`/api/lent-loans/${id}`, { method: "PATCH", body }),
  deleteLentLoan: (id: string) => api<{ ok: true }>(`/api/lent-loans/${id}`, { method: "DELETE" }),
  investments: () => api<Investment[]>("/api/investments"),
  createInvestment: (body: InvestmentPayload) =>
    api<Investment>("/api/investments", { method: "POST", body }),
  updateInvestment: (id: string, body: InvestmentUpdate) =>
    api<Investment>(`/api/investments/${id}`, { method: "PATCH", body }),
  deleteInvestment: (id: string) => api<{ ok: true }>(`/api/investments/${id}`, { method: "DELETE" }),
  /** New gold prices per gram and stock prices per share; each revalues what it applies to. */
  updateInvestmentPrices: (body: {
    gold?: Partial<Record<GoldPurity, number>>;
    stocks?: { investmentId: string; pricePaise: number }[];
  }) => api<{ goldPrices: GoldPrices; investments: Investment[] }>("/api/investment-prices", { method: "PUT", body }),
  vacations: () => api<Vacation[]>("/api/vacations"),
  createVacation: (body: {
    name: string;
    startDate?: string;
    endDate?: string;
    budgetPaise?: number;
    note?: string;
    customFields?: CustomField[];
  }) => api<Vacation>("/api/vacations", { method: "POST", body }),
  updateVacation: (
    id: string,
    body: Partial<{
      name: string;
      startDate: string;
      endDate: string;
      budgetPaise: number;
      note: string;
      isArchived: boolean;
      customFields: CustomField[];
    }>
  ) => api<Vacation>(`/api/vacations/${id}`, { method: "PATCH", body }),
  deleteVacation: (id: string) => api<{ ok: true }>(`/api/vacations/${id}`, { method: "DELETE" }),
  currentBatch: (weekStart: string, weekEnd: string) => {
    const params = new URLSearchParams({ weekStart, weekEnd });
    return api<Batch>(`/api/batches/current?${params}`);
  },
  saveBatch: (id: string) => api<Batch>(`/api/batches/${id}/save`, { method: "POST" }),
  transactions: (query: Record<string, string | number | undefined> = {}) => {
    const params = new URLSearchParams();
    Object.entries(query).forEach(([key, value]) => {
      if (value !== undefined && value !== "") params.set(key, String(value));
    });
    return api<Transaction[]>(`/api/transactions?${params}`);
  },
  transactionTotals: (query: Record<string, string | number | undefined> = {}) => {
    const params = new URLSearchParams();
    Object.entries(query).forEach(([key, value]) => {
      if (value !== undefined && value !== "") params.set(key, String(value));
    });
    return api<{ count: number; outflowPaise: number; inflowPaise: number }>(`/api/transactions/totals?${params}`);
  },
  /* Money out and Money in for each day in a range, under the ledger's filters. */
  transactionsByDay: (query: Record<string, string | number | undefined> = {}) => {
    const params = new URLSearchParams();
    Object.entries(query).forEach(([key, value]) => {
      if (value !== undefined && value !== "") params.set(key, String(value));
    });
    return api<Array<{ date: string; count: number; outflowPaise: number; inflowPaise: number }>>(
      `/api/transactions/daily?${params}`
    );
  },
  /* The EMIs and AutoPay debits recorded in a range, each with what it paid. */
  scheduledPayments: (from: string, to: string) =>
    api<ScheduledPayment[]>(`/api/scheduled-payments?${new URLSearchParams({ from, to })}`),
  /** A recording of a transaction, answered with the fields it fills in. Saves nothing. */
  readVoice: async (clip: Blob, signal: AbortSignal) => {
    const form = new FormData();
    form.set("file", clip, "transaction");
    const path = "/api/voice/transaction";
    return answerOf<VoiceDraft>(path, await fetch(path, { method: "POST", body: form, signal }));
  },
  createTransaction: (body: CreateTransactionPayload) =>
    api<{ transaction: Transaction; duplicateCandidates: Transaction[] }>("/api/transactions", {
      method: "POST",
      body
    }),
  /* An edit can clear what a payment bought (null), which a new one never has to. */
  updateTransaction: (
    id: string,
    body: Partial<Omit<CreateTransactionPayload, "investmentQuantity">> & { investmentQuantity?: number | null }
  ) =>
    api<{ transaction: Transaction; duplicateCandidates: Transaction[] }>(`/api/transactions/${id}`, {
      method: "PATCH",
      body
    }),
  deleteTransaction: (id: string) =>
    api<{ ok: true }>(`/api/transactions/${id}`, { method: "DELETE" }),
  deleteTransactions: (ids: string[]) =>
    api<{ deleted: number; kept: Array<{ id: string; reason: string }> }>("/api/transactions/bulk-delete", {
      method: "POST",
      body: { ids }
    }),
  monthlyReport: (accountId?: string, month?: string, from?: string, to?: string) => {
    const params = new URLSearchParams();
    if (accountId) params.set("accountId", accountId);
    if (month) params.set("month", month);
    if (from) params.set("from", from);
    if (to) params.set("to", to);
    return api<MonthlyReport>(`/api/reports/monthly?${params}`);
  },
  trendLines: (mode: TrendMode, window: TrendWindow, accountId?: string) =>
    api<TrendReport>(`/api/reports/trend-lines?${trendParams(mode, window, accountId)}`),
  budgetLines: (mode: TrendMode, window: TrendWindow, accountId?: string) =>
    api<BudgetTrendReport>(`/api/reports/budget-lines?${trendParams(mode, window, accountId)}`),
  paymentHistory: (source: "loan" | "autopay" | "mutual_fund", id: string, year: number) => {
    const params = new URLSearchParams({ source, id, year: String(year) });
    return api<PaymentHistory>(`/api/payment-history?${params}`);
  },
  budgetPlan: (month?: string) => {
    const params = new URLSearchParams();
    if (month) params.set("month", month);
    return api<BudgetPlan>(`/api/budgets?${params}`);
  },
  createBudgetLine: (body: { month: string; scopeType: "type" | "subcategory"; scopeId: string; amountPaise: number }) =>
    api<BudgetLine>("/api/budgets", { method: "POST", body }),
  copyPreviousBudget: (month: string) =>
    api<{ month: string; fromMonth: string; copiedCount: number; skippedCount: number }>("/api/budgets/copy-previous", {
      method: "POST",
      body: { month }
    }),
  updateBudgetLine: (id: string, body: { amountPaise: number }) =>
    api<BudgetLine>(`/api/budgets/${id}`, { method: "PATCH", body }),
  deleteBudgetLine: (id: string) => api<{ ok: true }>(`/api/budgets/${id}`, { method: "DELETE" }),
  backupStatus: () => api<BackupStatus>("/api/backup/status"),
  /** A plain URL, so the browser downloads it with its own cookie and its own progress bar. */
  exportAllUrl: () => "/api/export/all.json",
  importTemplateUrl: () => "/api/import/template.xlsx",
  importTransactions: async (file: File, batchId?: string) => {
    const params = new URLSearchParams();
    if (batchId) params.set("batchId", batchId);
    const form = new FormData();
    form.set("file", file);
    const response = await fetch(`/api/import/transactions?${params}`, {
      method: "POST",
      body: form
    });
    if (!response.ok) {
      const payload = await response.json().catch(() => ({}));
      throw new Error(payload.error ?? "Import failed.");
    }
    return response.json() as Promise<{
      insertedCount: number;
      errors: Array<{ row: number; message: string }>;
      createdAccounts?: string[];
      createdTypes?: string[];
      createdSubcategories?: string[];
      affectedAccounts?: Array<{ id: string; name: string }>;
      skippedDuplicateCount?: number;
      warnings?: string[];
    }>;
  }
};
