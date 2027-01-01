import "./timezone.ts";
import multipart from "@fastify/multipart";
import rateLimit from "@fastify/rate-limit";
import fastifyStatic from "@fastify/static";
import Fastify from "fastify";
import type { FastifyRequest } from "fastify";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ZodError } from "zod";
import { currentBatchQuerySchema } from "../shared/finance.ts";
import {
  beginRequestScope,
  beginRequestTransaction,
  currentUserIsOwner,
  db,
  endRequestTransaction,
  forUser,
  initDatabase,
} from "./db.ts";
import { buildExport, exportFilename } from "./export.ts";
import { isTrustedRequestOrigin, securityHeaders } from "./security.ts";
import { getMonthlyStatement } from "./statement.ts";
import { dismissRepeating, getNudges, getYearInReview, markMilestoneSeen } from "./engagement.ts";
import { createGoal, deleteGoal, listGoals, updateGoal } from "./goals.ts";
import { runDailyEmails } from "./email.ts";
import { audioType, draftFromRecording, neverHeard, returnVoiceTurn, takeVoiceTurn, voiceAvailable, voiceContext } from "./voice.ts";
import { VOICE_MAX_BYTES } from "../shared/voice.ts";
import { timingSafeEqual } from "node:crypto";
import {
  SESSION_COOKIE,
  SESSION_DAYS,
  endSession,
  hashPassword,
  passwordComplaint,
  signIn,
  signUp,
  startSession,
  deleteOwnAccount,
  passwordResetAvailable,
  requestPasswordReset,
  resetPassword,
  userForToken,
  verifyPassword,
} from "./auth.ts";
import {
  createAccount,
  createAutopaySubscription,
  copyBudgetFromPreviousMonth,
  createBudgetLine,
  createCategoryType,
  createInvestment,
  createLoan,
  createSubcategory,
  createTransaction,
  createVacation,
  deleteAutopaySubscription,
  deleteLoan,
  getCardSpendHistory,
  deleteAccount,
  deleteBudgetLine,
  deleteCategoryType,
  deleteInvestment,
  deleteSubcategory,
  deleteTransaction,
  deleteTransactions,
  deleteVacation,
  buildImportTemplate,
  exportTransactionsCsv,
  getBackupStatus,
  getBudgetPlan,
  getCurrentBatch,
  getMonthlyReport,
  getOverview,
  getPaymentHistory,
  getTrendReport,
  getBudgetTrendReport,
  getWealthSummary,
  getUpcomingPayments,
  getProfile,
  getSettings,
  importTransactionsWorkbook,
  listAccounts,
  listAutopaySubscriptions,
  listCategoryTypes,
  catchUpAutopayDebits,
  catchUpInsuranceDebits,
  createInsurancePolicy,
  deleteInsurancePolicy,
  createLentLoan,
  updateLentLoan,
  deleteLentLoan,
  listLentLoans,
  listInsurancePolicies,
  updateInsurancePolicy,
  catchUpPayoutCredits,
  catchUpSipInstalments,
  listInvestments,
  getGoldPrices,
  updateInvestmentPrices,
  listLoans,
  listTransactions,
  listMerchants,
  summarizeTransactions,
  summarizeTransactionsByDay,
  listScheduledPayments,
  listVacations,
  saveBatch,
  updateAccount,
  updateAppSettings,
  getOnboardingProgress,
  updateAutopaySubscription,
  updateBudgetLine,
  updateInvestment,
  updateCategoryTypeLogo,
  updateLoan,
  updateProfile,
  updateSubcategoryLogo,
  updateTransaction,
  updateVacation
} from "./services.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const distDir = path.resolve(__dirname, "../dist");
/*
 * Behind Vercel every request arrives from Vercel's own proxy, so without this the address each
 * rate limit counts by was the proxy's: one visitor guessing at sign-in spent the ten attempts of
 * everybody on that instance. Vercel sets X-Forwarded-For itself rather than passing a visitor's
 * along, and trusting only the immediate peer reads the entry that peer wrote -- the right-most --
 * so a visitor cannot choose their own address by sending the header. (A hop count of 1 was
 * measured to keep the proxy's address under this Fastify, and `true` takes the left-most entry,
 * which a visitor can write; hence the function.) Off everywhere else: locally nothing is in front
 * of the server, and trusting the header there would let any caller pick its address.
 */
const app = Fastify({
  logger: true,
  trustProxy: process.env.VERCEL ? (_address: string, hop: number) => hop === 0 : false
});

/*
 * The schema and the seeding, which every request has to wait for: without them the server would
 * answer against a database that does not have its tables yet.
 *
 * A promise kept here and retried, not a top-level `await`. A module whose top-level await throws
 * is remembered as failed: importing it again hands back the same error without running anything.
 * The serverless handler did re-import after a failed start, believing that retried it -- it did
 * not, so one instance that lost a start-up race kept answering every request with that one error,
 * minutes after the database was fine, until the platform happened to retire it.
 */
let databaseStarting: Promise<void> | undefined;
export function databaseReady(): Promise<void> {
  databaseStarting ??= initDatabase().catch((error: unknown) => {
    databaseStarting = undefined; // the next request tries again
    throw error;
  });
  return databaseStarting;
}

/**
 * The only paths that answer without a session. Everything else is refused by default, so a route
 * added later is closed until somebody deliberately opens it -- the opposite way round from a list
 * of things to protect, which is one forgotten line away from an exposed route.
 */
const OPEN_PATHS = new Set([
  "/api/health",
  "/api/auth/sign-in",
  "/api/auth/sign-up",
  "/api/auth/sign-out",
  "/api/auth/me",
  // A forgotten password is, by definition, asked about by somebody who cannot sign in.
  "/api/auth/options",
  "/api/auth/forgot",
  "/api/auth/reset",
  // The daily job is called by the host's scheduler, which has no session. It checks the cron
  // secret itself and refuses everything else.
  "/api/cron/daily"
]);

/**
 * Prefixes only the owner of this installation may reach.
 *
 * `/api/backup` copies the whole database file, every account's rows together, so it is not a
 * per-person action and cannot be made into one: there is one file. It belongs to whoever runs the
 * host. A prefix rather than exact paths, so `/api/backup/anything` added later is covered by
 * this line instead of needing to remember it.
 */
const OWNER_PREFIXES = ["/api/backup"];

const isOwnerOnlyPath = (url: string) =>
  OWNER_PREFIXES.some((prefix) => url === prefix || url.startsWith(`${prefix}/`));

const SESSION_MAX_AGE = SESSION_DAYS * 24 * 60 * 60;

/** Reads our cookie out of the header without pulling in a parser for one value. */
function sessionToken(cookieHeader: string | undefined): string | undefined {
  for (const part of String(cookieHeader ?? "").split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name === SESSION_COOKIE) {
      // A malformed escape is not a session; without the catch it was a 500 instead of a 401.
      try {
        return decodeURIComponent(rest.join("="));
      } catch {
        return undefined;
      }
    }
  }
  return undefined;
}

/**
 * httpOnly so script cannot read it, SameSite=Lax so another site cannot ride it, Secure whenever
 * the request arrived over HTTPS -- which is how it will be served, and which cannot simply be
 * hard-coded or sign-in would stop working over plain http on this machine.
 */
function sessionCookie(request: FastifyRequest, token: string, maxAge: number) {
  const https = request.protocol === "https" || request.headers["x-forwarded-proto"] === "https";
  return [
    `${SESSION_COOKIE}=${encodeURIComponent(token)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${maxAge}`,
    https ? "Secure" : ""
  ]
    .filter(Boolean)
    .join("; ");
}

// The first hook, so every later hook and the handler itself run inside one scope.
//
// done() is called inside run(), which is what keeps the scope open for the rest of the request:
// Fastify continues its chain from that call. The scope starts empty and the auth hook below fills
// in the person once it knows one.
app.addHook("onRequest", (_request, _reply, done) => {
  beginRequestScope(() => done());
});

app.addHook("onRequest", async (request, reply) => {
  if (!isTrustedRequestOrigin(request.headers.origin, request.headers.host)) {
    return reply.status(403).send({ error: "Cross-origin requests are not allowed." });
  }

  const url = request.url.split("?")[0];
  if (!url.startsWith("/api/")) {
    return undefined;
  }

  const person = await userForToken(sessionToken(request.headers.cookie));
  if (person) {
    // enterWith, not run: the person has to stay in scope for the handler and everything it
    // awaits, and a callback that returns cannot do that. Checked against 40 overlapping
    // requests for five different people, each awaiting several times, with no bleed between
    // them.
    forUser(person.id);
    /* From here the request runs inside one transaction on one connection, which has been told
       who it is for. That is what lets row-level security answer "whose row is this" -- the
       application's own WHERE clauses are no longer the only thing keeping three people's money
       apart. Closed in the hooks below, whatever happens in between. */
    await beginRequestTransaction();
    (request as FastifyRequest & { person?: { id: string; email: string } }).person = person;
    if (isOwnerOnlyPath(url) && !(await currentUserIsOwner())) {
      return reply.status(403).send({ error: "Only the owner of this installation can do that." });
    }
    return undefined;
  }

  if (OPEN_PATHS.has(url)) {
    return undefined;
  }
  return reply.status(401).send({ error: "Not signed in." });
});

app.addHook("onSend", async (_request, reply) => {
  for (const [name, value] of Object.entries(securityHeaders)) {
    reply.header(name, value);
  }
});

// A single user drives this app, so a generous ceiling is invisible in normal use
// while still capping how fast any one client can hammer the server.
await app.register(rateLimit, {
  global: true,
  max: 600,
  timeWindow: "1 minute",
  // The plugin throws whatever this returns, so it must carry the status code the
  // shared error handler reads — otherwise a throttled request reports as a 500.
  errorResponseBuilder: (_request, context) =>
    Object.assign(new Error(`Too many requests. Try again in ${context.after}.`), {
      statusCode: context.statusCode
    })
});

// Backups, spreadsheet building/parsing and CSV export all touch the file system or
// walk the whole ledger, so they get a far tighter budget than ordinary API reads.
const expensiveRouteLimit = {
  config: {
    rateLimit: {
      max: 10,
      timeWindow: "1 minute"
    }
  }
};

await app.register(multipart, {
  limits: {
    fileSize: 2 * 1024 * 1024,
    files: 1
  }
});

app.setErrorHandler((error, request, reply) => {
  request.log.error(error);

  if (error instanceof ZodError) {
    return reply.status(400).send({
      error: "Validation error",
      details: error.issues.map((issue) => ({
        path: issue.path.join("."),
        message: issue.message
      }))
    });
  }

  const handledError = error as Error & { statusCode?: number };
  const statusCode = typeof handledError.statusCode === "number" ? handledError.statusCode : 500;
  return reply.status(statusCode).send({
    error: statusCode === 500 ? "Internal server error" : handledError.message
  });
});

app.get("/api/health", async () => ({ ok: true }));

// --- signing in -------------------------------------------------------------
// Anyone with the link can make an account from the sign-in page. The owner can still make one
// from a terminal with `node server/account.ts create <email>`.

const signInLimit = {
  config: {
    // Sign-in is the one route worth guessing at, and each attempt costs a scrypt hash.
    rateLimit: { max: 10, timeWindow: "5 minutes" }
  }
};

/*
 * Closing the request's transaction.
 *
 * onResponse rather than onSend, so the work is finished and the bytes are gone before the
 * COMMIT; and a pair with onError, because a handler that threw must not have its partial
 * writes committed. Fastify runs onResponse for an errored request too, so the second call
 * finds nothing left to do and returns.
 */
app.addHook("onError", async (_request, _reply, error) => {
  void error;
  await endRequestTransaction(false);
});

app.addHook("onResponse", async (_request, reply) => {
  /*
   * A 5xx means the handler gave up partway; anything it wrote should go back with it.
   *
   * This commits after the response has gone, which means a COMMIT that fails cannot change
   * what the caller was told -- they would see a 200 for a write that did not land, and only
   * the log would know. The alternative, committing in onSend, can turn that into a 500, and
   * would also commit before a streamed payload has finished reading. Exports take the
   * streaming path, so the risk was moved to the rarer failure rather than removed: a COMMIT
   * on an open connection fails when the connection has dropped, which the next request
   * discovers anyway.
   */
  await endRequestTransaction(reply.statusCode < 500);
});

app.post("/api/auth/sign-in", signInLimit, async (request, reply) => {
  const body = request.body as { email?: string; password?: string } | undefined;
  const session = await signIn(String(body?.email ?? ""), String(body?.password ?? ""));
  if (!session) {
    // The same answer whether the account exists or not, and signIn does the same work either
    // way, so neither the wording nor the timing says which email addresses have accounts.
    return reply.status(401).send({ error: "That email and password do not match." });
  }
  return reply
    .header("set-cookie", sessionCookie(request, session.token, SESSION_MAX_AGE))
    .send({ ok: true });
});

/*
 * Five attempts an hour from one address, counted in memory per instance. signUp also caps new
 * accounts across the whole site, in the database, which is the limit that survives cold starts.
 */
const signUpLimit = {
  config: {
    rateLimit: { max: 5, timeWindow: "1 hour" }
  }
};

app.post("/api/auth/sign-up", signUpLimit, async (request, reply) => {
  // A signed-in request already runs as its person, and the new account would be made inside
  // that person's transaction. Sign out first; this is not a way to add a second login.
  if ((request as FastifyRequest & { person?: unknown }).person) {
    return reply.status(409).send({ error: "You are already signed in. Sign out first to create another account." });
  }
  const session = await signUp((request.body ?? {}) as Record<string, unknown>);
  return reply
    .header("set-cookie", sessionCookie(request, session.token, SESSION_MAX_AGE))
    .send({ ok: true });
});

app.post("/api/auth/password", signInLimit, async (request, reply) => {
  // Not an owner-only route: everybody changes their own, and nobody changes anybody else's.
  // The person is whoever the session says, never whoever the body says.
  const person = (request as FastifyRequest & { person?: { id: string; email: string } }).person;
  if (!person) return reply.status(401).send({ error: "Not signed in." });

  const body = request.body as { currentPassword?: string; newPassword?: string } | undefined;
  const current = String(body?.currentPassword ?? "");
  const next = String(body?.newPassword ?? "");

  const complaint = passwordComplaint(next);
  if (complaint) return reply.status(400).send({ error: complaint });
  if (next === current) return reply.status(400).send({ error: "That is the password you already have." });

  // The current one is required even though they are signed in: a session left open on a shared
  // machine should not be enough to lock its owner out.
  const row = (await db.prepare("SELECT password_hash FROM users WHERE id = ?").get(person.id)) as
    | { password_hash: string | null }
    | undefined;
  if (!row?.password_hash || !(await verifyPassword(current, row.password_hash))) {
    // 403, not 401: the person is signed in, and the app reads a 401 as the session having ended.
    return reply.status(403).send({ error: "That is not your current password." });
  }

  await db.prepare("UPDATE users SET password_hash = ? WHERE id = ?").run(await hashPassword(next), person.id);

  // Every session of theirs ends, including this one, and this browser is given a new one. A
  // password is changed because the old one should stop working, and a session issued under it
  // would otherwise outlive it by up to thirty days -- which matters most in exactly the case
  // this route exists for: a temporary password somebody else chose and may still have.
  const ended = await db.prepare("DELETE FROM sessions WHERE user_id = ?").run(person.id);
  const session = await startSession(person.id);

  return reply
    .header("set-cookie", sessionCookie(request, session.token, SESSION_MAX_AGE))
    .send({ ok: true, sessionsEnded: ended.changes ?? 0 });
});

/** What the sign-in page can offer: "Forgot password?" only where a reset email can be sent. */
app.get("/api/auth/options", async () => ({ passwordReset: passwordResetAvailable() }));

/*
 * Both refuse a signed-in request. A signed-in request runs as its person, and reset links are
 * reachable only before anybody is identified; the reset page signs out first.
 */
const signedInRefusal = { error: "You are signed in. Sign out first, then use the link again." };

// Five an hour from one address; requestPasswordReset also stops at three emails an hour to one inbox.
app.post("/api/auth/forgot", signUpLimit, async (request, reply) => {
  if ((request as FastifyRequest & { person?: unknown }).person) return reply.status(409).send(signedInRefusal);
  await requestPasswordReset((request.body ?? {}) as Record<string, unknown>);
  return { ok: true };
});

app.post("/api/auth/reset", signInLimit, async (request, reply) => {
  if ((request as FastifyRequest & { person?: unknown }).person) return reply.status(409).send(signedInRefusal);
  const session = await resetPassword((request.body ?? {}) as Record<string, unknown>);
  return reply.header("set-cookie", sessionCookie(request, session.token, SESSION_MAX_AGE)).send({ ok: true });
});

app.post("/api/auth/delete-account", signInLimit, async (request, reply) => {
  const person = (request as FastifyRequest & { person?: { id: string; email: string } }).person;
  if (!person) return reply.status(401).send({ error: "Not signed in." });
  await deleteOwnAccount(person.id, (request.body ?? {}) as Record<string, unknown>, await currentUserIsOwner());
  // The session went with the account (its row cascaded); this clears the cookie that named it.
  return reply.header("set-cookie", sessionCookie(request, "", 0)).send({ ok: true });
});

app.post("/api/auth/sign-out", async (request, reply) => {
  // Awaited: the session has to be gone before the reply says so, and a failure belongs to this
  // request -- left floating, it surfaced as an unhandled rejection, which stops the local server.
  await endSession(sessionToken(request.headers.cookie));
  return reply.header("set-cookie", sessionCookie(request, "", 0)).send({ ok: true });
});

app.get("/api/auth/me", async (request) => {
  const person = (request as FastifyRequest & { person?: { id: string; email: string } }).person;
  // isOwner so the page can leave out what it would only be refused anyway. The refusal in the
  // onRequest hook is what actually protects the backup; this is politeness, not the guard.
  return person ? { signedIn: true, email: person.email, isOwner: await currentUserIsOwner() } : { signedIn: false };
});

// Money that has moved by itself since the app was last opened is written first -- interest a
// holding has paid in, AutoPay taken out -- so everything below describes what has really
// happened rather than what was due.
app.get("/api/bootstrap", async () => (
  await catchUpPayoutCredits(), await catchUpAutopayDebits(), await catchUpInsuranceDebits(),
  await catchUpSipInstalments(), {
  settings: await getSettings(),
  profile: await getProfile(),
  accounts: (await listAccounts()).filter((account) => !account.isArchived),
  categoryTypes: await listCategoryTypes(),
  loans: await listLoans(true),
  cardEmis: await listLoans(true, "card-emi"),
  subscriptions: await listAutopaySubscriptions(true),
  insurancePolicies: await listInsurancePolicies(),
  lentLoans: await listLentLoans(),
  investments: await listInvestments(),
  goldPrices: await getGoldPrices(),
  vacations: await listVacations(true),
  /* Whether the microphone is offered at all: without a key there is nothing to hear with. */
  voiceAvailable: voiceAvailable()
}));

app.get("/api/profile", async () => getProfile());

/*
 * A new sign-in email is checked against the current password, which makes this route a place to
 * guess at it too. So a save that carries a password gets the sign-in route's budget; one that
 * only renames or changes the age does not, and is not counted. preHandler, not the default
 * onRequest: the body has to be parsed before it can be read.
 */
app.patch(
  "/api/profile",
  {
    config: {
      rateLimit: {
        ...signInLimit.config.rateLimit,
        hook: "preHandler",
        allowList: (request) => !(request.body as { currentPassword?: unknown } | undefined)?.currentPassword
      }
    }
  },
  async (request) => updateProfile(request.body as never)
);

app.patch("/api/settings", async (request) => updateAppSettings(request.body as never));
app.get("/api/onboarding", async () => getOnboardingProgress());

app.post("/api/transactions/bulk-delete", async (request, reply) => {
  const body = request.body as { ids?: unknown };
  const ids = Array.isArray(body?.ids) ? body.ids.filter((id): id is string => typeof id === "string") : [];
  return reply.send(await deleteTransactions(ids));
});

app.get("/api/overview", async (request) => {
  const query = request.query as { accountId?: string; month?: string };
  return getOverview(blankToUndefined(query.accountId), query.month);
});

app.get("/api/accounts", async () => (await listAccounts()).filter((account) => !account.isArchived));

app.post("/api/accounts", async (request, reply) => {
  const account = await createAccount(request.body as never);
  return reply.status(201).send(account);
});

/* Six calendar months of what went onto one card. Credit cards only; see the reader. */
app.get("/api/accounts/:id/spend-history", async (request) => {
  const params = request.params as { id: string };
  const query = request.query as { months?: string };
  return getCardSpendHistory(params.id, query.months ? Number(query.months) : undefined);
});

app.patch("/api/accounts/:id", async (request) => {
  const params = request.params as { id: string };
  return updateAccount(params.id, request.body as never);
});

app.delete("/api/accounts/:id", async (request) => {
  const params = request.params as { id: string };
  return deleteAccount(params.id);
});

app.get("/api/category-types", async () => listCategoryTypes());

app.post("/api/category-types", async (request, reply) => {
  const categoryType = await createCategoryType(request.body as never);
  return reply.status(201).send(categoryType);
});

app.patch("/api/category-types/:id", async (request) => {
  const params = request.params as { id: string };
  return updateCategoryTypeLogo(params.id, request.body as never);
});

app.delete("/api/category-types/:id", async (request) => {
  const params = request.params as { id: string };
  return deleteCategoryType(params.id);
});

app.post("/api/subcategories", async (request, reply) => {
  const subcategory = await createSubcategory(request.body as never);
  return reply.status(201).send(subcategory);
});

app.patch("/api/subcategories/:id", async (request) => {
  const params = request.params as { id: string };
  return updateSubcategoryLogo(params.id, request.body as never);
});

app.delete("/api/subcategories/:id", async (request) => {
  const params = request.params as { id: string };
  return deleteSubcategory(params.id);
});

app.get("/api/loans", async (request) => {
  const query = request.query as { includeArchived?: string; kind?: string };
  // Anything other than the one word is an ordinary loan, so a stray query string cannot mix the
  // two lists together.
  return listLoans(query.includeArchived === "true", query.kind === "card-emi" ? "card-emi" : "loan");
});

app.post("/api/loans", async (request, reply) => {
  const loan = await createLoan(request.body as never);
  return reply.status(201).send(loan);
});

app.patch("/api/loans/:id", async (request) => {
  const params = request.params as { id: string };
  return updateLoan(params.id, request.body as never);
});

app.delete("/api/loans/:id", async (request) => {
  const params = request.params as { id: string };
  return deleteLoan(params.id);
});

app.get("/api/subscriptions", async (request) => {
  const query = request.query as { includeArchived?: string };
  return listAutopaySubscriptions(query.includeArchived === "true");
});

app.post("/api/subscriptions", async (request, reply) => {
  const subscription = await createAutopaySubscription(request.body as never);
  return reply.status(201).send(subscription);
});

app.patch("/api/subscriptions/:id", async (request) => {
  const params = request.params as { id: string };
  return updateAutopaySubscription(params.id, request.body as never);
});

app.delete("/api/subscriptions/:id", async (request) => {
  const params = request.params as { id: string };
  return deleteAutopaySubscription(params.id);
});

app.get("/api/insurance", async () => listInsurancePolicies());

app.post("/api/insurance", async (request, reply) => {
  const policy = await createInsurancePolicy(request.body as never);
  return reply.status(201).send(policy);
});

app.patch("/api/insurance/:id", async (request) => {
  const params = request.params as { id: string };
  return updateInsurancePolicy(params.id, request.body as never);
});

app.delete("/api/insurance/:id", async (request) => {
  const params = request.params as { id: string };
  return deleteInsurancePolicy(params.id);
});

app.get("/api/lent-loans", async () => listLentLoans());

app.post("/api/lent-loans", async (request, reply) => {
  const loan = await createLentLoan(request.body as never);
  return reply.status(201).send(loan);
});

app.patch("/api/lent-loans/:id", async (request) => {
  const params = request.params as { id: string };
  return updateLentLoan(params.id, request.body as never);
});

app.delete("/api/lent-loans/:id", async (request) => {
  const params = request.params as { id: string };
  return deleteLentLoan(params.id);
});

app.get("/api/batches/current", async (request) => {
  const { weekStart, weekEnd } = currentBatchQuerySchema.parse(request.query);
  return getCurrentBatch(weekStart, weekEnd);
});

app.post("/api/batches/:id/save", async (request) => {
  const params = request.params as { id: string };
  return saveBatch(params.id);
});

app.get("/api/transactions/totals", async (request) => {
  const query = request.query as Record<string, string | undefined>;
  return summarizeTransactions({
    accountId: blankToUndefined(query.accountId),
    typeId: blankToUndefined(query.typeId),
    subcategoryId: blankToUndefined(query.subcategoryId),
    status: blankToUndefined(query.status),
    search: blankToUndefined(query.search),
    from: blankToUndefined(query.from),
    to: blankToUndefined(query.to)
  });
});

// The Transactions calendar: Money out and Money in per day, under the same filters as the list.
app.get("/api/transactions/daily", async (request) => {
  const query = request.query as Record<string, string | undefined>;
  return summarizeTransactionsByDay({
    accountId: blankToUndefined(query.accountId),
    typeId: blankToUndefined(query.typeId),
    subcategoryId: blankToUndefined(query.subcategoryId),
    status: blankToUndefined(query.status),
    search: blankToUndefined(query.search),
    from: blankToUndefined(query.from),
    to: blankToUndefined(query.to)
  });
});

// The AutoPay, Loans and EMI calendars: which instalments and debits were recorded, and when.
app.get("/api/scheduled-payments", async (request) => {
  const query = request.query as { from?: string; to?: string };
  return listScheduledPayments(query.from ?? "", query.to ?? "");
});

app.get("/api/merchants", async () => listMerchants());

app.get("/api/transactions", async (request) => {
  const query = request.query as {
    accountId?: string;
    typeId?: string;
    subcategoryId?: string;
    status?: string;
    search?: string;
    from?: string;
    to?: string;
    limit?: string;
    offset?: string;
  };
  return listTransactions({
    accountId: blankToUndefined(query.accountId),
    typeId: blankToUndefined(query.typeId),
    subcategoryId: blankToUndefined(query.subcategoryId),
    status: blankToUndefined(query.status),
    search: blankToUndefined(query.search),
    from: blankToUndefined(query.from),
    to: blankToUndefined(query.to),
    limit: query.limit ? Number(query.limit) : undefined,
    offset: query.offset ? Number(query.offset) : undefined
  });
});

app.post("/api/transactions", async (request, reply) => {
  const result = await createTransaction(request.body as never);
  return reply.status(201).send(result);
});

/*
 * A payment said aloud, answered with the fields it fills in. It saves nothing: the card it fills
 * is read by the person, and their Save goes through the route above like any other.
 */
app.post("/api/voice/transaction", expensiveRouteLimit, async (request, reply) => {
  if (!voiceAvailable()) {
    return reply.status(503).send({ error: "Voice is not set up on this site. It needs OPENAI_API_KEY." });
  }
  const file = await request.file({ limits: { fileSize: VOICE_MAX_BYTES } });
  const type = audioType(file?.mimetype);
  /* Read before it is judged. A file answered while half of it is still arriving leaves the
     browser's connection stuck, and whatever it asks for next waits over a minute. */
  const audio = await file?.toBuffer().catch(() => null);
  if (!type) {
    return reply.status(400).send({ error: "Send a recording." });
  }
  if (!audio) {
    return reply.status(413).send({ error: "That recording is too long. Say one payment at a time." });
  }
  await takeVoiceTurn();
  const context = await voiceContext();
  /* Listening takes seconds and the pool is three connections wide, so this request gives its own
     back first, with the count committed. Nothing may touch the database while OpenAI is asked. */
  await endRequestTransaction(true);
  try {
    return await draftFromRecording(audio, type, context);
  } catch (error) {
    if (neverHeard(error)) {
      await beginRequestTransaction();
      await returnVoiceTurn();
      await endRequestTransaction(true);
    }
    throw error;
  }
});

app.patch("/api/transactions/:id", async (request) => {
  const params = request.params as { id: string };
  return updateTransaction(params.id, request.body as never);
});

app.delete("/api/transactions/:id", async (request) => {
  const params = request.params as { id: string };
  return deleteTransaction(params.id);
});

app.get("/api/reports/monthly", async (request) => {
  const query = request.query as { accountId?: string; month?: string; from?: string; to?: string };
  return getMonthlyReport(
    blankToUndefined(query.accountId),
    query.month,
    blankToUndefined(query.from),
    blankToUndefined(query.to)
  );
});

/* The monthly report: one month, in three pages. The transactions appendix only when asked for. */
app.get("/api/reports/statement", async (request) => {
  const query = request.query as { month?: string; appendix?: string };
  return getMonthlyStatement(blankToUndefined(query.month), { appendix: query.appendix === "1" });
});

/* The year in review: a whole year, from the same monthly report the pages use. */
app.get("/api/reports/year", async (request) => {
  const query = request.query as { year?: string };
  return getYearInReview(blankToUndefined(query.year));
});

/* What the bell and Overview ring for beyond bills: budgets, a quiet week, repeating payments,
   good news. One request, read on the same key the shell refreshes on. */
app.get("/api/nudges", async () => getNudges());

app.post("/api/nudges/seen", async (request) => markMilestoneSeen((request.body as { key?: unknown } | undefined)?.key));

app.post("/api/nudges/dismiss", async (request) => dismissRepeating((request.body as { key?: unknown } | undefined)?.key));

app.get("/api/goals", async () => listGoals());

app.post("/api/goals", async (request, reply) => {
  const goal = await createGoal(request.body as never);
  return reply.status(201).send(goal);
});

app.patch("/api/goals/:id", async (request) => {
  const params = request.params as { id: string };
  return updateGoal(params.id, request.body as never);
});

app.delete("/api/goals/:id", async (request) => {
  const params = request.params as { id: string };
  return deleteGoal(params.id);
});

/*
 * The daily job: the month's summary on the 1st and bill reminders, by email.
 *
 * Called once a day by the scheduler in vercel.json, which sends the CRON_SECRET set on the
 * project as a bearer token. Without that secret configured the job cannot run at all, so the URL
 * is never an open door for someone to make the site send mail.
 */
app.get("/api/cron/daily", async (request, reply) => {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return reply.status(503).send({ error: "The daily job is not set up on this site." });
  const given = Buffer.from(String(request.headers.authorization ?? ""));
  const expected = Buffer.from(`Bearer ${secret}`);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    return reply.status(401).send({ error: "Not allowed." });
  }
  return runDailyEmails();
});

app.get("/api/wealth", async (request) => {
  const accountId = (request.query as { accountId?: string } | undefined)?.accountId?.trim();
  return getWealthSummary(accountId || undefined);
});

app.get("/api/upcoming", async (request) => {
  // The Overview asks for a week; anything else falls back to the fortnight this used to serve.
  const asked = Number((request.query as { windowDays?: string }).windowDays);
  const windowDays = Number.isInteger(asked) && asked >= 1 && asked <= 60 ? asked : 14;
  return getUpcomingPayments(windowDays);
});

/* Not the addresses these had when each answered for one Type: a page left open across an update asks
   the old one, and is told there is nothing there rather than handed an answer it cannot draw. */
function trendQuery(request: FastifyRequest) {
  const query = request.query as { accountId?: string; mode?: string; month?: string; year?: string };
  const mode = query.mode === "year" ? "year" : query.mode === "week" ? "week" : "month";
  const window = { month: blankToUndefined(query.month), year: Number(query.year) || undefined };
  return [blankToUndefined(query.accountId), mode, window] as const;
}

app.get("/api/reports/trend-lines", async (request) => getTrendReport(...trendQuery(request)));

app.get("/api/reports/budget-lines", async (request) => getBudgetTrendReport(...trendQuery(request)));

app.get("/api/payment-history", async (request) => {
  const query = request.query as { source?: string; id?: string; year?: string };
  return getPaymentHistory(
    (blankToUndefined(query.source) ?? "") as never,
    blankToUndefined(query.id) ?? "",
    query.year ? Number(query.year) : new Date().getFullYear()
  );
});

app.get("/api/budgets", async (request) => {
  const query = request.query as { month?: string };
  return getBudgetPlan(query.month);
});

app.post("/api/budgets", async (request, reply) => {
  const line = await createBudgetLine(request.body as never);
  return reply.status(201).send(line);
});

app.post("/api/budgets/copy-previous", async (request) => {
  const body = (request.body ?? {}) as { month?: string };
  return copyBudgetFromPreviousMonth(body.month ?? "");
});

app.patch("/api/budgets/:id", async (request) => {
  const params = request.params as { id: string };
  return updateBudgetLine(params.id, request.body as never);
});

app.delete("/api/budgets/:id", async (request) => {
  const params = request.params as { id: string };
  return deleteBudgetLine(params.id);
});

app.get("/api/investments", async () => listInvestments());

app.post("/api/investments", async (request, reply) => {
  const investment = await createInvestment(request.body as never);
  return reply.status(201).send(investment);
});

app.patch("/api/investments/:id", async (request) => {
  const params = request.params as { id: string };
  return updateInvestment(params.id, request.body as never);
});

app.put("/api/investment-prices", async (request) => updateInvestmentPrices(request.body as never));

app.delete("/api/investments/:id", async (request) => {
  const params = request.params as { id: string };
  return deleteInvestment(params.id);
});

app.get("/api/vacations", async () => listVacations(true));

app.post("/api/vacations", async (request, reply) => {
  const vacation = await createVacation(request.body as never);
  return reply.status(201).send(vacation);
});

app.patch("/api/vacations/:id", async (request) => {
  const params = request.params as { id: string };
  return updateVacation(params.id, request.body as never);
});

app.delete("/api/vacations/:id", async (request) => {
  const params = request.params as { id: string };
  return deleteVacation(params.id);
});

app.get("/api/backup/status", async () => getBackupStatus());


app.get("/api/import/template.xlsx", expensiveRouteLimit, async (_request, reply) => {
  const buffer = await buildImportTemplate();
  return reply
    .header("content-type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
    .header("content-disposition", "attachment; filename=\"financial-tracker-import-template.xlsx\"")
    .send(buffer);
});

app.post("/api/import/transactions", expensiveRouteLimit, async (request, reply) => {
  const query = request.query as { batchId?: string };
  const file = await request.file();
  if (!file) {
    return reply.status(400).send({ error: "Upload an Excel .xlsx file." });
  }
  const buffer = await file.toBuffer();
  return importTransactionsWorkbook(buffer, blankToUndefined(query.batchId));
});

app.get("/api/export/all.json", expensiveRouteLimit, async (_request, reply) => {
  // Whoever is signed in gets their own data and nobody else's: `buildExport` filters by the
  // person in scope, the same way every other query in the application does.
  const body = await buildExport();
  return reply
    .header("content-type", "application/json; charset=utf-8")
    .header("content-disposition", `attachment; filename="${exportFilename()}"`)
    .send(JSON.stringify(body, null, 2));
});

app.get("/api/export/transactions.csv", expensiveRouteLimit, async (request, reply) => {
  const query = request.query as Record<string, string | undefined>;
  return reply
    .header("content-type", "text/csv; charset=utf-8")
    .header("content-disposition", "attachment; filename=\"transactions.csv\"")
    .send(
      await exportTransactionsCsv({
        accountId: blankToUndefined(query.accountId),
        typeId: blankToUndefined(query.typeId),
        subcategoryId: blankToUndefined(query.subcategoryId),
        status: blankToUndefined(query.status),
        search: blankToUndefined(query.search),
        from: blankToUndefined(query.from),
        to: blankToUndefined(query.to)
      })
    );
});

if (existsSync(distDir)) {
  await app.register(fastifyStatic, {
    root: distDir,
    cacheControl: false,
    setHeaders(reply, filePath) {
      // Content-hashed assets are immutable and safe to cache forever.
      // index.html must never be cached, so a full reload always loads the
      // newest build (and the fresh asset hashes it references).
      if (filePath.endsWith(`${path.sep}index.html`) || filePath.endsWith("/index.html")) {
        reply.header("cache-control", "no-store");
      } else if (filePath.includes(`${path.sep}assets${path.sep}`)) {
        reply.header("cache-control", "public, max-age=31536000, immutable");
      } else {
        reply.header("cache-control", "no-cache");
      }
    }
  });

  // The single-page app owns every path the server does not, so an unknown page URL gets the app
  // and the router sorts it out. An unknown /api path is a different thing entirely: it is a call
  // that was never going to work, and answering it with the page means the caller gets 200 and a
  // mouthful of HTML where it expected JSON, then fails later with a parse error that says nothing
  // about the real mistake.
}

app.setNotFoundHandler((request, reply) => {
  if (request.url.startsWith("/api/")) {
    return reply.status(404).send({ error: "Not found", method: request.method, path: request.url });
  }
  // Where the built frontend is on disk -- running locally -- the single-page app owns every path
  // the server does not. On Vercel it is never reached: the CDN serves the pages and this function
  // only ever sees /api.
  if (existsSync(distDir)) {
    return reply.header("cache-control", "no-store").sendFile("index.html");
  }
  return reply.status(404).send({ error: "Not found" });
});

/**
 * The application, ready to be handed a request.
 *
 * Exported so a serverless function can import it: there, nothing listens on a port -- the platform
 * hands the process one request at a time and expects an answer. Listening belongs to running this
 * file directly, which is what local development does.
 */
export { app };
export const ready = app.ready();

/** True when this file was started, rather than imported by something that was. */
const startedDirectly =
  Boolean(process.argv[1]) && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

const port = Number(process.env.PORT ?? 4000);
const host = process.env.HOST ?? "127.0.0.1";
let shuttingDown = false;

async function shutdown(signal: string) {
  if (shuttingDown) {
    process.exit(1);
  }

  shuttingDown = true;
  app.log.info({ signal }, "Shutting down finance tracker");

  // No backup on the way out. There is nothing here to copy -- the database is somewhere else and
  // its host keeps the backups -- and a shutdown is the worst moment to start a long operation.
  try {
    await app.close();
    await db.close();
    process.exit(0);
  } catch (error) {
    app.log.error(error, "Shutdown failed");
    process.exit(1);
  }
}

if (startedDirectly) {
process.once("SIGINT", () => {
  void shutdown("SIGINT");
});

process.once("SIGTERM", () => {
  void shutdown("SIGTERM");
});

// Last-resort safety net: on an otherwise-fatal error, try to capture a backup
// before exiting so a crash never costs the user data.
process.once("uncaughtException", (error) => {
  app.log.error(error, "Uncaught exception");
  void shutdown("uncaughtException");
});

process.once("unhandledRejection", (reason) => {
  app.log.error(reason, "Unhandled promise rejection");
  void shutdown("unhandledRejection");
});

await databaseReady();
await app.listen({ port, host });
}

function blankToUndefined(value: string | undefined) {
  return value && value.trim() !== "" ? value : undefined;
}
