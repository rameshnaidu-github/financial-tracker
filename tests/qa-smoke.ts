import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, unlinkSync, utimesSync, writeFileSync } from "node:fs";
import path from "node:path";
import { tmpdir } from "node:os";
import { Agent, request as httpRequest } from "node:http";
import type { AddressInfo } from "node:net";
import { randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { DatabaseSync } from "node:sqlite";
import ExcelJS from "exceljs";
import { cashflowPartsFromTypes } from "../src/report-cashflow.ts";
import { balanceHeadline, cardRoomLabel, formatINR, formatINRWhole, limitShareLabel, loanIsClosed, outstandingSpendLabel, outstandingSplit, splitLoansByStanding, todayISO } from "../src/format.ts";
import {
  INFLOW_BEHAVIORS,
  INVESTMENT_TYPES,
  SELF_TRANSFER_SUBCATEGORY_ID,
  builtInInvestmentType,
  cardEmiSettlementPaise,
  insuranceReminderDaysFromSettings,
  policyExpiry,
  policyExpiryLabel
} from "../shared/finance.ts";
import { attentionItems } from "../src/attention.ts";
import { phoneReminders } from "../src/phone-reminders.ts";
import {
  NAV_ORDER,
  SIMPLE_MODE_PAGES,
  navigationPagesFor,
  pageAllowedIn,
  simpleModeFromSettings,
  mobileLabelFor
} from "../src/navigation.ts";
import { WHATS_NEW } from "../src/whats-new.ts";
import { matchStart, suggestMerchants } from "../src/merchant-suggest.ts";
import { calculate, calculatorProblem, plainAmount } from "../src/calculator.ts";
import { customFieldReminders, fieldSuggestions, fromDraftFields, newDraftField, toDraftFields } from "../src/custom-fields.ts";
import { COLOR_OPTIONS, DEFAULT_CATEGORY_TYPES, INSURANCE_KINDS, customFieldsSchema, parseStoredCustomFields } from "../shared/finance.ts";
import { CATEGORY_ICONS, logoForName } from "../shared/category-icons.ts";
import { CATEGORY_GLYPHS } from "../src/category-glyphs.ts";
import { recordClip } from "../src/voice-record.ts";
import { fitsTheCard, startFromDraft } from "../src/voice-start.ts";
import { BRANDS, brandLogoUrl, guessBrand, NO_BRAND, resolveBrand } from "../shared/brands.ts";
import { VOICE_MAX_BYTES, VOICE_PER_DAY, pauseDetector } from "../shared/voice.ts";
import { shareOut } from "../shared/split-bill.ts";
import { addPerson, askMessage, lastGroup, newSplit, peopleCount, readSplit, setPeopleCount, setWithMe, splitFromBill } from "../src/split-draft.ts";
import type { Account, AutopaySubscription, InsurancePolicy, Loan, ReportType } from "../src/types.ts";

const testDbPath = path.join(tmpdir(), `finance-tracker-qa-${Date.now()}.db`);
const testBackupDir = path.join(tmpdir(), `finance-tracker-backups-${Date.now()}`);
process.env.FINANCE_DB_PATH = testDbPath;
process.env.FINANCE_BACKUP_DIR = testBackupDir;
// Postgres in process, in memory: the same engine Supabase runs and the same schema file, so the
// suite measures the database the application will actually meet rather than a local stand-in.
delete process.env.DATABASE_URL;
delete process.env.FINANCE_DATA_DIR;

const dbModule = await import("../server/db.ts");
const services = await import("../server/services.ts");
const security = await import("../server/security.ts");

await dbModule.initDatabase();

type TestCase = {
  name: string;
  run: () => void | Promise<void>;
};

const tests: TestCase[] = [];

function test(name: string, run: TestCase["run"]) {
  tests.push({ name, run });
}

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(message);
  }
}

async function assertRejects(name: string, action: () => unknown | Promise<unknown>) {
  try {
    await action();
  } catch {
    return;
  }
  throw new Error(`${name} should have rejected.`);
}

async function assertRejectsWithMessage(
  name: string,
  action: () => unknown | Promise<unknown>,
  expectedMessage: string
) {
  try {
    await action();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    assert(message.includes(expectedMessage), `${name} should explain: ${expectedMessage}`);
    return;
  }
  throw new Error(`${name} should have rejected.`);
}

async function typeId(name: string) {
  const item = (await services.listCategoryTypes()).find((type) => type.name === name);
  assert(item, `Type should exist: ${name}`);
  return item.id;
}

async function subcategoryId(typeName: string, subcategoryName: string) {
  const type = (await services.listCategoryTypes()).find((item) => item.name === typeName);
  const subcategory = type?.subcategories.find((item) => item.name === subcategoryName);
  assert(subcategory, `SubType should exist: ${typeName} -> ${subcategoryName}`);
  return subcategory.id;
}

const state: {
  bankId?: string;
  cardId?: string;
  foodCardId?: string;
  movieTransactionId?: string;
  duplicateCandidateCount?: number;
} = {};

test("allows only same-origin browser requests", async () => {
  assert(security.isTrustedRequestOrigin(undefined, "192.168.1.4:4000"), "Scripts without Origin should remain available.");
  assert(
    security.isTrustedRequestOrigin("http://192.168.1.4:4000", "192.168.1.4:4000"),
    "The application origin should be trusted."
  );
  assert(
    security.isTrustedRequestOrigin("https://finance-device.example", "finance-device.example"),
    "The same HTTPS host should be trusted."
  );
  assert(
    !security.isTrustedRequestOrigin("https://malicious.example", "192.168.1.4:4000"),
    "A different browser origin must be rejected."
  );
  assert(
    !security.isTrustedRequestOrigin("http://192.168.1.4:5000", "192.168.1.4:4000"),
    "A different port must be rejected."
  );
  assert(!security.isTrustedRequestOrigin("not-a-url", "192.168.1.4:4000"), "Malformed origins must be rejected.");
});

test("the hosted page carries the same security headers as the API", async () => {
  // On Vercel the page and its scripts are served by Vercel, not by this server, so the server's
  // onSend hook never sees them: without these the page could be framed by another site.
  const vercel = JSON.parse(readFileSync(path.resolve(import.meta.dirname, "../vercel.json"), "utf8")) as {
    headers?: Array<{ source: string; headers: Array<{ key: string; value: string }> }>;
  };
  const page = vercel.headers?.find((rule) => new RegExp(`^${rule.source}$`).test("/index.html"));
  assert(page, "vercel.json should give the page its own headers.");
  assert(!new RegExp(`^${page.source}$`).test("/api/transactions"), "The API sets its own headers; the page rule should leave it alone.");
  const sent = Object.fromEntries(page.headers.map(({ key, value }) => [key.toLowerCase(), value]));
  for (const [name, value] of Object.entries(security.securityHeaders)) {
    assert(sent[name] === value, `The page should send the API's ${name} header unchanged.`);
  }
});

test("start-up does all its work on the admin connection, none on the role the policies apply to", async () => {
  // In production DATABASE_URL is finance_app, which sees nobody's rows before a request says
  // whose, and start-up writes defaults for every account. One statement left outside asAdmin
  // was enough to keep the server from starting at all.
  const { db } = dbModule;
  const original = { asAdmin: db.asAdmin, prepare: db.prepare, exec: db.exec };
  let depth = 0;
  let inside = 0;
  const outside: string[] = [];
  const note = (sql: string) => (depth > 0 ? inside++ : outside.push(sql.replace(/\s+/g, " ").slice(0, 80)));
  Object.assign(db, {
    asAdmin: async <T,>(fn: () => T | Promise<T>) => {
      depth += 1;
      try {
        return await original.asAdmin(fn);
      } finally {
        depth -= 1;
      }
    },
    prepare: (sql: string) => (note(sql), original.prepare(sql)),
    exec: (sql: string) => (note(sql), original.exec(sql))
  });
  try {
    await dbModule.initDatabase();
  } finally {
    Object.assign(db, original);
  }
  assert(inside > 0, "Start-up should have issued statements for this check to mean anything.");
  assert(outside.length === 0, `Start-up ran these outside the admin connection: ${outside.join(" | ")}`);
});

test("seeds INR, Monday week start, and Type/SubType taxonomy", async () => {
  const settings = await services.getSettings();
  const taxonomy = await services.listCategoryTypes();
  const names = taxonomy.map((type) => type.name);

  assert(settings.currency === "INR", "Currency should be INR.");
  assert(settings.week_start === "monday", "Week start should be Monday.");
  assert(names.includes("Expense"), "Expense Type should be seeded.");
  assert(names.includes("Loan"), "Loan Type should be seeded.");
  assert(names.includes("Credit Card Payment"), "Credit Card Payment Type should be seeded.");
  assert(
    taxonomy.find((type) => type.name === "Income")?.subcategories.some((subcategory) => subcategory.name === "Loan"),
    "Income should include the Loan SubType."
  );
  assert(!names.includes("Bills"), "Bills should not be preserved as a visible Type.");
  // Legacy "Refund" categories are not migrated as Types; the Refund Type is a system default
  // with refund behavior so a refund can be tied to its purchase.
  assert(
    taxonomy.filter((type) => type.name === "Refund").every((type) => type.id === "type_refund" && type.behavior === "refund"),
    "The only Refund Type should be the system default with refund behavior."
  );
  assert(!names.includes("Uncategorized"), "Uncategorized should remain a state, not a visible Type.");
});

test("builds a first-time-user Excel template with typed sample values and guidance", async () => {
  const template = await services.buildImportTemplate();
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(template as unknown as ArrayBuffer);
  const transactionSheet = workbook.getWorksheet("Transactions");
  const instructions = workbook.getWorksheet("Instructions");
  const lookups = workbook.getWorksheet("Lookups");

  assert(transactionSheet, "Template should include a Transactions sheet.");
  assert(instructions, "Template should include onboarding instructions.");
  assert(lookups?.state === "hidden", "Lookup lists should be discoverable if a user unhides sheets.");
  assert(transactionSheet.getCell("B2").value === "My Bank Account", "New user sample should include a typed account.");
  const instructionText = [2, 3, 4, 5, 6, 7]
    .map((rowNumber) => String(instructions.getCell(`B${rowNumber}`).value ?? ""))
    .join(" ");
  assert(
    instructionText.includes("type a new Account"),
    "Instructions should explain that new Accounts can be typed."
  );

  const accountValidation = transactionSheet.getCell("B2").dataValidation;
  const typeValidation = transactionSheet.getCell("D2").dataValidation;
  const subtypeValidation = transactionSheet.getCell("F2").dataValidation;
  const typeCount = (await services.listCategoryTypes()).length;

  assert(accountValidation?.prompt?.includes("type a new account"), "Account dropdown should explain typed new accounts.");
  assert(
    typeValidation?.formulae?.[0] === `Lookups!$B$2:$B$${typeCount + 1}`,
    "Type dropdown should use a clean Type list."
  );
  assert(subtypeValidation?.prompt?.includes("type a new SubType"), "SubType dropdown should explain typed new SubTypes.");
  assert(
    Array.from({ length: typeCount }, (_, index) => index + 2).every((rowNumber) =>
      String(lookups.getCell(`B${rowNumber}`).value ?? "").trim()
    ),
    "Type lookup list should not include blank options."
  );
});

const auth = await import("../server/auth.ts");
const OWNER_PASSWORD = "qa owner password 1";

/** The owner signs in with a password; changing the sign-in email asks for it. */
async function giveOwnerAPassword() {
  await dbModule.db
    .prepare("UPDATE users SET password_hash = ? WHERE id = ?")
    .run(await auth.hashPassword(OWNER_PASSWORD), dbModule.currentUserId());
}

test("stores local profile fields and validates profile input", async () => {
  await giveOwnerAPassword();
  const profile = await services.updateProfile({
    name: "Ramesh",
    email: "ramesh@example.com",
    age: "32",
    currentPassword: OWNER_PASSWORD
  });

  assert(profile.name === "Ramesh", "Profile name should be stored.");
  assert(profile.email === "ramesh@example.com", "Profile email should be stored.");
  assert(profile.age === "32", "Profile age should be stored.");
  assert((await services.getSettings()).profile_email === "ramesh@example.com", "Profile should persist in settings.");

  await assertRejects("invalid profile email", async () => await services.updateProfile({ email: "not-an-email" }));
  await assertRejects("invalid profile age", async () => await services.updateProfile({ age: "150" }));
});

test("keeps one default account for new transactions", async () => {
  const suffix = randomUUID().slice(0, 6);
  const savings = await services.createAccount({ name: `QA Default ${suffix}`, type: "bank", startingBalancePaise: 0 });
  const other = await services.createAccount({ name: `QA Other ${suffix}`, type: "bank", startingBalancePaise: 0 });

  let settings = await services.updateAppSettings({ defaultAccountId: savings.id });
  assert(settings.default_account_id === savings.id, "A live account can be the default.");

  settings = await services.updateAppSettings({ defaultAccountId: other.id });
  assert(settings.default_account_id === other.id, "Choosing another moves the default; there is only ever one.");

  await assertRejects("an account that does not exist", async () =>
    await services.updateAppSettings({ defaultAccountId: "no-such-account" })
  );
  await services.updateAccount(savings.id, { isArchived: true });
  await assertRejects("an archived account", async () => await services.updateAppSettings({ defaultAccountId: savings.id }));
  assert(
    (await services.getSettings()).default_account_id === other.id,
    "A refused choice must leave the default as it was."
  );

  settings = await services.updateAppSettings({ defaultAccountId: null });
  assert(settings.default_account_id === "", "Null takes the default away.");
});

test("suggests merchants from history as they are typed", async () => {
  const history = [
    { name: "Bread Basket", count: 2 },
    { name: "Bakery", count: 9 },
    { name: "Big Bazaar", count: 4 },
    { name: "Kabab Corner", count: 12 },
    { name: "DMart", count: 30 },
    { name: "bakery", count: 1 },
    { name: "Swiggy", count: 7 }
  ];
  const b = suggestMerchants(history, "B");
  assert(
    JSON.stringify(b) === JSON.stringify(["Bakery", "Big Bazaar", "Bread Basket"]),
    `"B" offers the names starting with B, most used first, once each: ${JSON.stringify(b)}`
  );
  const ba = suggestMerchants(history, "ba");
  assert(
    JSON.stringify(ba) === JSON.stringify(["Bakery", "Big Bazaar", "Bread Basket"]),
    `"ba": the name starting with it, then names with a later word starting with it, most used first: ${JSON.stringify(ba)}`
  );
  assert(ba[0] === "Bakery" && ba.includes("Big Bazaar") && ba.includes("Bread Basket"), `"ba" also finds a later word: ${JSON.stringify(ba)}`);
  assert(ba.indexOf("Bakery") < ba.indexOf("Big Bazaar"), "A name starting with the letters comes before one whose later word does.");
  assert(!ba.includes("Kabab Corner"), "Letters in the middle of a word are not a match.");
  assert(suggestMerchants(history, "bakery").length === 0, "The exact text typed is not offered back.");
  assert(suggestMerchants(history, "  ").length === 0, "Nothing typed, nothing offered.");
  assert(suggestMerchants(history, "zq").length === 0, "No match, no list.");
  assert(matchStart("Big Bazaar", "ba") === 4, "The match is marked at the word it starts.");
  assert(suggestMerchants(history, "s", 1).length === 1, "The list is capped.");
});

test("lists past merchants once each, most used first", async () => {
  const suffix = randomUUID().slice(0, 6);
  const account = await services.createAccount({ name: `QA Merchants ${suffix}`, type: "bank", startingBalancePaise: 1_00_000_00 });
  const expense = await typeId("Expense");
  const made: string[] = [];
  const spend = async (merchant: string) => {
    const saved = await services.createTransaction({
      date: "2026-09-12",
      accountId: account.id,
      method: "upi",
      merchant,
      typeId: expense,
      amountPaise: 100_00,
      direction: "outflow",
      kind: "expense"
    });
    made.push(saved.transaction?.id ?? "");
  };
  const often = `Zebra Bakery ${suffix}`;
  await spend(often);
  await spend(often);
  await spend(often.toLocaleLowerCase());
  await spend(`Zebra Bread ${suffix}`);
  await spend("   ");
  const merchants = await services.listMerchants();
  const ours = merchants.filter((m) => m.name.toLocaleLowerCase().endsWith(suffix));
  assert(ours.length === 2, `Each merchant once, ignoring case: ${JSON.stringify(ours)}`);
  assert(ours[0].name === often && ours[0].count === 3, `The spelling used most, with every use counted: ${JSON.stringify(ours[0])}`);
  assert(merchants.indexOf(ours[0]) < merchants.indexOf(ours[1]), "Most used first.");
  assert(!merchants.some((m) => !m.name.trim()), "A blank merchant is not a merchant.");
  assert(!merchants.some((m) => m.name === "Balance adjustment"), "The app's own adjustment lines are not offered.");

  // These rows have no SubType; left behind they would count as uncategorized in later tests.
  for (const id of made) await services.deleteTransaction(id);
});

test("leaves self transfers out of money in and money out", async () => {
  const suffix = randomUUID().slice(0, 6);
  const from = await services.createAccount({ name: `QA Move From ${suffix}`, type: "bank", startingBalancePaise: 50_000_00 });
  const to = await services.createAccount({ name: `QA Move To ${suffix}`, type: "bank", startingBalancePaise: 0 });
  const range = { from: "2026-10-01", to: "2026-10-31" };
  const before = await services.summarizeTransactions(range);

  const move = await services.createTransaction({
    date: "2026-10-05",
    accountId: from.id,
    method: "bank_transfer",
    typeId: await typeId("Transfer"),
    subcategoryId: SELF_TRANSFER_SUBCATEGORY_ID,
    amountPaise: 20_000_00,
    direction: "outflow",
    kind: "transfer",
    transferAccountId: to.id
  });
  const moved = await services.summarizeTransactions(range);
  assert(moved.outflowPaise === before.outflowPaise, `A self transfer is not money out: ${before.outflowPaise} became ${moved.outflowPaise}.`);
  assert(moved.inflowPaise === before.inflowPaise, `A self transfer is not money in: ${before.inflowPaise} became ${moved.inflowPaise}.`);
  assert(moved.count === before.count + 1, "It is still a row in the ledger.");

  const onTarget = await services.summarizeTransactions({ ...range, accountId: to.id });
  assert(onTarget.inflowPaise === 0 && onTarget.outflowPaise === 0, `Filtered to the receiving account, still neither: ${JSON.stringify(onTarget)}`);

  // Control: an expense in the same window does move Money out, so the check above can fail.
  const control = await services.createTransaction({
    date: "2026-10-06",
    accountId: from.id,
    method: "upi",
    merchant: "QA control spend",
    typeId: await typeId("Expense"),
    amountPaise: 1_000_00,
    direction: "outflow",
    kind: "expense"
  });
  const spent = await services.summarizeTransactions(range);
  assert(spent.outflowPaise === moved.outflowPaise + 1_000_00, "An expense is money out.");

  await services.deleteTransaction(control.transaction?.id ?? "");
  await services.deleteTransaction(move.transaction?.id ?? "");
});

/* invest-links: one list of investment kinds, and every payment into one lands in a holding. */

async function investmentKind(name: string) {
  const suffix = randomUUID().slice(0, 6);
  return await services.createSubcategory({
    typeId: await typeId("Investment"),
    name: `${name} ${suffix}`,
    icon: "trending-up",
    color: "#64748b"
  });
}

/** Figures typed before the payments in a test, so payments after them count on top. */
async function figuresTypedOn(investmentId: string, date: string) {
  await dbModule.db
    .prepare("UPDATE investments SET invested_as_of = ?, value_as_of = ?, quantity_as_of = CASE WHEN shares IS NULL THEN NULL ELSE ? END WHERE id = ? AND user_id = ?")
    .run(date, date, date, investmentId, dbModule.currentUserId());
}

test("lists every investment kind as an Investment SubType", async () => {
  const investment = (await services.listCategoryTypes()).find((type) => type.behavior === "investment");
  assert(investment, "The Investment Type should exist.");
  for (const kind of INVESTMENT_TYPES.filter((item) => item.id !== "other")) {
    const subtype = investment.subcategories.find((sub) => builtInInvestmentType(sub) === kind.id);
    assert(subtype, `${kind.label} should have an Investment SubType.`);
    assert(subtype.name === kind.label, `${kind.label}'s SubType is named ${subtype.name}.`);
  }

  // Someone who made "fixed deposit" before it was a default keeps theirs and gets no second one,
  // while another default that was missing still arrives (the control).
  const second = randomUUID();
  const later = new Date(Date.now() + 86_400_000).toISOString().replace("T", " ").slice(0, 19);
  await dbModule.db
    .prepare("INSERT INTO users (id, email, password_hash, created_at) VALUES (?, ?, ?, ?)")
    .run(second, `kinds-${second.slice(0, 8)}@example.test`, "x", later);
  try {
    await dbModule.seedPerson(second);
    const rewound = ["sub_invest_fd", "sub_invest_pf"];
    for (const id of rewound) {
      await dbModule.db.prepare("DELETE FROM subcategories WHERE id = ? AND user_id = ?").run(id, second);
    }
    const ledger = (await dbModule.db
      .prepare("SELECT value FROM user_settings WHERE user_id = ? AND key = 'seeded_default_taxonomy_ids'")
      .get(second)) as { value: string };
    await dbModule.db
      .prepare("UPDATE user_settings SET value = ? WHERE user_id = ? AND key = 'seeded_default_taxonomy_ids'")
      .run(JSON.stringify((JSON.parse(ledger.value) as string[]).filter((id) => !rewound.includes(id))), second);
    const mine = `mine_fd_${second.slice(0, 8)}`;
    await dbModule.db
      .prepare(
        `INSERT INTO subcategories (id, user_id, type_id, name, icon, color, is_system, is_locked, sort_order)
         VALUES (?, ?, 'type_investment', 'fixed deposit', 'landmark', '#0891b2', 0, 0, 99)`
      )
      .run(mine, second);

    await dbModule.initDatabase();
    await dbModule.runAsUserAsync(second, async () => {
      const theirs = (await services.listCategoryTypes()).find((type) => type.id === "type_investment");
      const named = theirs?.subcategories.filter((sub) => sub.name.toLocaleLowerCase() === "fixed deposit") ?? [];
      assert(named.length === 1 && named[0].id === mine, `One Fixed Deposit, their own: ${JSON.stringify(named)}`);
      assert(builtInInvestmentType(named[0]) === "fd", "Their own still means Fixed Deposit.");
      assert(theirs?.subcategories.some((sub) => sub.id === "sub_invest_pf"), "A missing default still arrives.");
    });
  } finally {
    await dbModule.db.prepare("DELETE FROM user_settings WHERE user_id = ?").run(second);
    await dbModule.db.prepare("DELETE FROM subcategories WHERE user_id = ?").run(second);
    await dbModule.db.prepare("DELETE FROM category_types WHERE user_id = ?").run(second);
    await dbModule.db.prepare("DELETE FROM users WHERE id = ?").run(second);
  }
});

test("keeps a new investment kind like Silver as its own kind", async () => {
  const silver = await investmentKind("Silver");
  const bar = await services.createInvestment({
    type: "other",
    subcategoryId: silver.id,
    name: "QA silver bar",
    investedPaise: 40_000_00,
    currentValuePaise: 46_000_00
  });
  assert(bar.type === "other" && bar.subcategoryId === silver.id, `Filed under its kind: ${bar.type} ${bar.subcategoryId}`);
  assert(bar.typeLabel === silver.name, `Labelled by its kind: ${bar.typeLabel}`);
  assert((await services.listInvestments()).some((item) => item.id === bar.id), "Listed with the rest.");

  await dbModule.db.prepare("UPDATE subcategories SET name = ? WHERE id = ? AND user_id = ?").run(`${silver.name} coins`, silver.id, dbModule.currentUserId());
  assert((await holding(bar.id)).typeLabel === `${silver.name} coins`, "Renaming the kind renames its holdings' label.");

  await assertRejects("a holding of no kind", async () =>
    await services.createInvestment({ type: "other", name: "QA nothing", investedPaise: 1_00, currentValuePaise: 1_00 })
  );
  await assertRejects("an Expense SubType as a kind", async () =>
    await services.createInvestment({
      type: "other",
      subcategoryId: await subcategoryId("Expense", "Groceries"),
      name: "QA groceries",
      investedPaise: 1_00,
      currentValuePaise: 1_00
    })
  );
  const coin = await services.createInvestment({
    type: "other",
    subcategoryId: await subcategoryId("Investment", "Gold"),
    name: "QA gold coin",
    investedPaise: 10_000_00,
    // Sent as "other", the schema cannot know yet that this is gold, so it still wants a figure;
    // once the server reads the SubType the holding is gold and is valued at the gram instead.
    currentValuePaise: 10_000_00,
    shares: 1.25,
    purity: "24k",
    unitPricePaise: 8_000_00
  });
  assert(coin.type === "gold" && coin.subcategoryId === null, "A SubType standing for a built-in kind sets that type.");

  const moved = await services.updateInvestment(bar.id, { type: "gold", shares: 50, purity: "24k" });
  assert(moved.type === "gold" && moved.subcategoryId === null, "Moving to a built-in kind leaves the old kind behind.");
  const back = await services.updateInvestment(bar.id, { type: "other", subcategoryId: silver.id });
  assert(back.subcategoryId === silver.id, "And it can be moved back.");

  await services.deleteInvestment(coin.id);
  await services.deleteInvestment(bar.id);
  await services.deleteSubcategory(silver.id);
});

test("links an investment only to a holding of its own kind", async () => {
  const suffix = randomUUID().slice(0, 6);
  const account = await services.createAccount({ name: `QA Invest From ${suffix}`, type: "bank", startingBalancePaise: 10_00_000_00 });
  const fund = await services.createInvestment({ type: "mutual_funds", name: `QA fund ${suffix}`, investedPaise: 1_000_00, currentValuePaise: 1_000_00 });
  const stock = await services.createInvestment({ type: "stocks", name: `QA stock ${suffix}`, investedPaise: 2_000_00, shares: 10, unitPricePaise: 200_00 });
  const silver = await investmentKind("Silver");
  const bar = await services.createInvestment({ type: "other", subcategoryId: silver.id, name: `QA bar ${suffix}`, investedPaise: 0, currentValuePaise: 0 });
  for (const id of [fund.id, stock.id, bar.id]) await figuresTypedOn(id, "2026-09-30");

  const invest = await typeId("Investment");
  const pay = (subcategory: string, investmentId: string, amountPaise: number, investmentQuantity?: number) =>
    services.createTransaction({
      date: "2026-10-10",
      accountId: account.id,
      method: "upi",
      typeId: invest,
      subcategoryId: subcategory,
      amountPaise,
      direction: "outflow",
      kind: "investment",
      investmentId,
      investmentQuantity
    });
  const stocksSub = await subcategoryId("Investment", "Stocks");

  await assertRejects("a Stocks payment into a fund", async () => await pay(stocksSub, fund.id, 500_00));
  await assertRejects("a Gold payment into a Silver holding", async () =>
    await pay(await subcategoryId("Investment", "Gold"), bar.id, 500_00)
  );
  await assertRejects("an expense linked to a holding", async () =>
    await services.createTransaction({
      date: "2026-10-10",
      accountId: account.id,
      method: "upi",
      typeId: await typeId("Expense"),
      subcategoryId: await subcategoryId("Expense", "Groceries"),
      amountPaise: 500_00,
      direction: "outflow",
      kind: "expense",
      investmentId: stock.id
    })
  );

  const bought = await pay(stocksSub, stock.id, 750_00, 3);
  assert((await holding(stock.id)).investedPaise === 2_750_00, "A Stocks payment adds to the stock.");
  assert((await holding(fund.id)).investedPaise === 1_000_00, "And to nothing else.");
  const melted = await pay(silver.id, bar.id, 3_000_00);
  const silverBar = await holding(bar.id);
  assert(silverBar.investedPaise === 3_000_00 && silverBar.currentValuePaise === 3_000_00, `A Silver payment adds to the Silver holding: ${silverBar.investedPaise}`);

  // Refiled under Gold, the payment no longer belongs to the stock.
  await services.updateTransaction(bought.transaction?.id ?? "", { subcategoryId: await subcategoryId("Investment", "Gold") });
  assert((await holding(stock.id)).investedPaise === 2_000_00, "Refiled elsewhere, it leaves the holding.");

  await services.deleteTransaction(bought.transaction?.id ?? "");
  await services.deleteTransaction(melted.transaction?.id ?? "");
  for (const id of [fund.id, stock.id, bar.id]) await services.deleteInvestment(id);
  await services.deleteSubcategory(silver.id);
});

test("creates a holding from an investment transaction", async () => {
  const suffix = randomUUID().slice(0, 6);
  const account = await services.createAccount({ name: `QA New Holding ${suffix}`, type: "bank", startingBalancePaise: 10_00_000_00 });
  const invest = await typeId("Investment");
  const gold = await subcategoryId("Investment", "Gold");
  const pay = (input: Partial<Parameters<typeof services.createTransaction>[0]>) =>
    services.createTransaction({
      date: "2026-11-02",
      accountId: account.id,
      method: "upi",
      typeId: invest,
      subcategoryId: gold,
      amountPaise: 50_000_00,
      direction: "outflow",
      kind: "investment",
      ...input
    });

  await assertRejects("a new gold holding with no grams", async () =>
    await pay({ newInvestment: { name: `QA gold no grams ${suffix}`, purity: "22k" } })
  );
  await assertRejects("a new gold holding with no purity", async () =>
    await pay({ newInvestment: { name: `QA gold no purity ${suffix}` }, investmentQuantity: 6.5 })
  );
  const first = await pay({ newInvestment: { name: `QA gold ETF ${suffix}`, purity: "22k" }, investmentQuantity: 6.5 });
  const made = (await services.listInvestments()).find((item) => item.name === `QA gold ETF ${suffix}`);
  assert(made, "The holding is created.");
  assert(made.type === "gold" && made.purity === "22k", `Of the payment's kind and purity: ${made.type} ${made.purity}`);
  assert(made.quantity === 6.5 && made.quantityUnit === "g", `Holding the grams it bought: ${made.quantity}`);
  // Valued at the 22K price when there is one; until then, at what was paid.
  const expectedValue = made.unitPricePaise ? Math.round(6.5 * made.unitPricePaise) : 50_000_00;
  assert(made.investedPaise === 50_000_00 && made.currentValuePaise === expectedValue, `Holding the payment: ${made.investedPaise}/${made.currentValuePaise}`);
  assert(made.purchaseDate === "2026-11-02", "Bought the day it was paid for.");
  const linked = await services.listTransactions({ from: "2026-11-02", to: "2026-11-02" });
  assert(linked.find((row) => row.id === first.transaction?.id)?.investmentId === made.id, "And the payment is linked to it.");

  const more = await pay({ date: "2026-11-20", amountPaise: 5_000_00, investmentId: made.id, investmentQuantity: 0.6 });
  assert((await holding(made.id)).investedPaise === 55_000_00, "A later payment into it adds on top.");
  assert((await holding(made.id)).quantity === 7.1, `And its grams: ${(await holding(made.id)).quantity}`);

  const silver = await investmentKind("Silver");
  const silverFirst = await pay({ subcategoryId: silver.id, newInvestment: { name: `QA silver ${suffix}` } });
  const silverMade = (await services.listInvestments()).find((item) => item.name === `QA silver ${suffix}`);
  assert(silverMade?.type === "other" && silverMade.subcategoryId === silver.id, "A kind of its own makes a holding of that kind.");

  await assertRejects("both a holding and a new one", async () => await pay({ investmentId: made.id, newInvestment: { name: "QA both" } }));
  await assertRejects("a new holding with no SubType", async () => await pay({ subcategoryId: undefined, newInvestment: { name: "QA none" } }));
  const before = (await services.listInvestments()).length;
  await assertRejects("a new holding under an Expense SubType", async () =>
    await pay({ typeId: await typeId("Expense"), subcategoryId: await subcategoryId("Expense", "Groceries"), kind: "expense", newInvestment: { name: "QA nope" } })
  );
  assert((await services.listInvestments()).length === before, "A refused save leaves no holding behind.");

  for (const row of [first, more, silverFirst]) await services.deleteTransaction(row.transaction?.id ?? "");
  await services.deleteInvestment(made.id);
  await services.deleteInvestment(silverMade.id);
  await services.deleteSubcategory(silver.id);
});

test("values gold by grams at the price of its purity", async () => {
  const suffix = randomUUID().slice(0, 6);
  await services.updateInvestmentPrices({ gold: { "24k": 8_000_00, "22k": 7_300_00 } });
  const make = (name: string, purity: "24k" | "22k", grams: number) =>
    services.createInvestment({ type: "gold", name: `QA ${name} ${suffix}`, investedPaise: 10_000_00, shares: grams, purity });
  const coin = await make("coin", "24k", 10);
  const chain = await make("chain", "22k", 20);
  const ring = await make("ring", "22k", 5.5);
  assert(coin.currentValuePaise === 80_000_00 && coin.valuedAtPrice, `10 g of 24K at 8,000: ${coin.currentValuePaise}`);
  assert(chain.currentValuePaise === 1_46_000_00, `20 g of 22K at 7,300: ${chain.currentValuePaise}`);
  assert(ring.currentValuePaise === 40_150_00, `5.5 g of 22K at 7,300: ${ring.currentValuePaise}`);
  assert(ring.quantity === 5.5 && ring.quantityUnit === "g" && ring.purity === "22k", "Grams and purity are shown.");
  assert(ring.unitPricePaise === 7_300_00 && ring.priceAsOf === currentIsoDateForTests(), `Valued at the 22K price of today: ${ring.unitPricePaise} ${ring.priceAsOf}`);

  const after = await services.updateInvestmentPrices({ gold: { "22k": 7_500_00 } });
  const find = (id: string) => after.investments.find((item) => item.id === id);
  assert(find(chain.id)?.currentValuePaise === 1_50_000_00, `A new 22K price revalues the chain: ${find(chain.id)?.currentValuePaise}`);
  assert(find(ring.id)?.currentValuePaise === 41_250_00, `And the ring: ${find(ring.id)?.currentValuePaise}`);
  assert(find(coin.id)?.currentValuePaise === 80_000_00, "And leaves 24K gold where it was.");
  assert(after.goldPrices["22k"]?.pricePaise === 7_500_00 && after.goldPrices["24k"]?.pricePaise === 8_000_00, "Both prices are returned.");

  // A price typed in the form while adding gold is the household's price from then on.
  const bar = await services.createInvestment({ type: "gold", name: `QA bar ${suffix}`, investedPaise: 8_000_00, shares: 1, purity: "24k", unitPricePaise: 8_100_00 });
  assert(bar.currentValuePaise === 8_100_00, `A gram at the price typed: ${bar.currentValuePaise}`);
  assert((await holding(coin.id)).currentValuePaise === 81_000_00, "And every 24K holding moves with it.");
  assert((await services.getGoldPrices())["24k"]?.pricePaise === 8_100_00, "Kept as the 24K price.");

  await assertRejects("a gold price of nothing", async () => await services.updateInvestmentPrices({ gold: { "24k": 0 } }));
  await assertRejects("no prices at all", async () => await services.updateInvestmentPrices({}));
  for (const item of [coin, chain, ring, bar]) await services.deleteInvestment(item.id);
});

test("values a stock by its shares at its own price", async () => {
  const suffix = randomUUID().slice(0, 6);
  const infosys = await services.createInvestment({ type: "stocks", name: `QA Infosys ${suffix}`, investedPaise: 20_000_00, shares: 10, unitPricePaise: 2_500_00 });
  const itc = await services.createInvestment({ type: "stocks", name: `QA ITC ${suffix}`, investedPaise: 1_600_00, shares: 4, unitPricePaise: 450_00 });
  assert(infosys.currentValuePaise === 25_000_00 && infosys.quantityUnit === "shares", `10 shares at 2,500: ${infosys.currentValuePaise}`);
  assert(infosys.gainPaise === 5_000_00, "Gain is the value at the price less what went in.");

  const after = await services.updateInvestmentPrices({ stocks: [{ investmentId: infosys.id, pricePaise: 2_750_00 }] });
  assert(after.investments.find((item) => item.id === infosys.id)?.currentValuePaise === 27_500_00, "A new price revalues that stock.");
  assert(after.investments.find((item) => item.id === infosys.id)?.priceAsOf === currentIsoDateForTests(), "As of today.");
  assert((await holding(itc.id)).currentValuePaise === 1_800_00, "And no other stock.");

  const gold = await services.createInvestment({ type: "gold", name: `QA not a stock ${suffix}`, investedPaise: 1_00, shares: 1, purity: "24k" });
  await assertRejects("a price per share for gold", async () =>
    await services.updateInvestmentPrices({ stocks: [{ investmentId: gold.id, pricePaise: 100_00 }] })
  );
  assert((await holding(infosys.id)).currentValuePaise === 27_500_00, "A refused batch changes nothing.");
  for (const item of [infosys, itc, gold]) await services.deleteInvestment(item.id);
});

test("adds a payment's grams or shares to its holding", async () => {
  const suffix = randomUUID().slice(0, 6);
  const account = await services.createAccount({ name: `QA Units ${suffix}`, type: "bank", startingBalancePaise: 10_00_000_00 });
  const invest = await typeId("Investment");
  const stocksSub = await subcategoryId("Investment", "Stocks");
  const goldSub = await subcategoryId("Investment", "Gold");
  const pay = (subcategory: string, investmentId: string, date: string, amountPaise: number, investmentQuantity?: number) =>
    services.createTransaction({
      date, accountId: account.id, method: "upi", typeId: invest, subcategoryId: subcategory,
      amountPaise, direction: "outflow", kind: "investment", investmentId, investmentQuantity
    });

  const stock = await services.createInvestment({ type: "stocks", name: `QA TCS ${suffix}`, investedPaise: 20_000_00, shares: 10, unitPricePaise: 2_000_00 });
  await figuresTypedOn(stock.id, "2026-09-30");
  await dbModule.db.prepare("UPDATE investments SET price_as_of = ? WHERE id = ? AND user_id = ?").run("2026-10-01", stock.id, dbModule.currentUserId());

  const bought = await pay(stocksSub, stock.id, "2026-10-10", 12_500_00, 5);
  let now = await holding(stock.id);
  assert(now.quantity === 15, `Five shares bought on top of ten: ${now.quantity}`);
  assert(now.unitPricePaise === 2_500_00 && now.priceAsOf === "2026-10-10", `The newest purchase sets the price: ${now.unitPricePaise} ${now.priceAsOf}`);
  assert(now.currentValuePaise === 37_500_00 && now.investedPaise === 32_500_00, `Fifteen at 2,500, from 32,500 put in: ${now.currentValuePaise}/${now.investedPaise}`);

  const older = await pay(stocksSub, stock.id, "2026-10-05", 3_000_00, 1);
  now = await holding(stock.id);
  assert(now.quantity === 16 && now.unitPricePaise === 2_500_00, `An older purchase adds its share but not its price: ${now.quantity} ${now.unitPricePaise}`);
  const before = await pay(stocksSub, stock.id, "2026-09-20", 2_000_00, 1);
  assert((await holding(stock.id)).quantity === 16, "A purchase on or before the day the count was typed is already in it.");

  const listed = await services.listTransactions({ from: "2026-10-10", to: "2026-10-10" });
  assert(listed.find((row) => row.id === bought.transaction?.id)?.investmentQuantity === 5, "The payment shows what it bought.");
  await services.updateTransaction(bought.transaction?.id ?? "", { note: "QA note" });
  assert((await holding(stock.id)).quantity === 16, "Editing a note keeps the shares.");
  await services.updateTransaction(bought.transaction?.id ?? "", { investmentQuantity: 6 });
  assert((await holding(stock.id)).quantity === 17, "Correcting the count moves the holding.");
  await services.updateTransaction(bought.transaction?.id ?? "", { subcategoryId: await subcategoryId("Investment", "Mutual Funds") });
  assert((await holding(stock.id)).quantity === 11, `Refiled elsewhere, its shares leave too: ${(await holding(stock.id)).quantity}`);

  await services.updateInvestmentPrices({ gold: { "22k": 7_000_00 } });
  const chain = await services.createInvestment({ type: "gold", name: `QA chain ${suffix}`, investedPaise: 70_000_00, shares: 10, purity: "22k" });
  await figuresTypedOn(chain.id, "2026-09-30");
  const jeweller = await pay(goldSub, chain.id, "2026-10-12", 20_000_00, 2);
  const grown = await holding(chain.id);
  assert(grown.quantity === 12 && grown.currentValuePaise === 84_000_00, `Two grams more at 7,000: ${grown.quantity} ${grown.currentValuePaise}`);
  assert((await services.getGoldPrices())["22k"]?.pricePaise === 7_000_00, "A jeweller's bill never sets the gold price.");

  for (const row of [bought, older, before, jeweller]) await services.deleteTransaction(row.transaction?.id ?? "");
  await services.deleteInvestment(stock.id);
  await services.deleteInvestment(chain.id);
});

test("asks grams and shares for gold and stocks", async () => {
  const suffix = randomUUID().slice(0, 6);
  await services.updateInvestmentPrices({ gold: { "24k": 8_000_00 } });
  await assertRejectsWithMessage("gold with no grams", async () =>
    await services.createInvestment({ type: "gold", name: `QA g ${suffix}`, investedPaise: 1_00, purity: "24k" }), "grams");
  await assertRejectsWithMessage("gold with no purity", async () =>
    await services.createInvestment({ type: "gold", name: `QA g ${suffix}`, investedPaise: 1_00, shares: 2 }), "24K, 22K or 18K");
  await assertRejectsWithMessage("a stock with no shares", async () =>
    await services.createInvestment({ type: "stocks", name: `QA s ${suffix}`, investedPaise: 1_00, unitPricePaise: 1_00 }), "shares");
  await assertRejectsWithMessage("a stock with no price", async () =>
    await services.createInvestment({ type: "stocks", name: `QA s ${suffix}`, investedPaise: 1_00, shares: 3 }), "price of one share");
  await assertRejects("a purity on a stock", async () =>
    await services.createInvestment({ type: "stocks", name: `QA s ${suffix}`, investedPaise: 1_00, shares: 3, unitPricePaise: 1_00, purity: "24k" }));
  await assertRejects("a price per unit on land", async () =>
    await services.createInvestment({ type: "land", name: `QA l ${suffix}`, investedPaise: 1_00, currentValuePaise: 1_00, unitPricePaise: 1_00 }));

  // With no 22K price yet, a 22K holding has to bring one.
  const kept = await dbModule.db.prepare("SELECT value FROM user_settings WHERE user_id = ? AND key = 'gold_price_22k'").get(dbModule.currentUserId());
  await dbModule.db.prepare("DELETE FROM user_settings WHERE user_id = ? AND key = 'gold_price_22k'").run(dbModule.currentUserId());
  try {
    await assertRejectsWithMessage("22K gold with no 22K price", async () =>
      await services.createInvestment({ type: "gold", name: `QA g ${suffix}`, investedPaise: 1_00, shares: 2, purity: "22k" }), "22K");
    const priced = await services.createInvestment({ type: "gold", name: `QA g22 ${suffix}`, investedPaise: 1_00, shares: 2, purity: "22k", unitPricePaise: 7_000_00 });
    assert(priced.currentValuePaise === 14_000_00, "Bringing the price is enough.");
    await services.deleteInvestment(priced.id);
  } finally {
    if (kept) {
      await dbModule.db
        .prepare("INSERT INTO user_settings (user_id, key, value) VALUES (?, 'gold_price_22k', ?) ON CONFLICT(user_id, key) DO UPDATE SET value = excluded.value")
        .run(dbModule.currentUserId(), (kept as { value: string }).value);
    }
  }

  const account = await services.createAccount({ name: `QA Ask ${suffix}`, type: "bank", startingBalancePaise: 1_00_000_00 });
  const coin = await services.createInvestment({ type: "gold", name: `QA coin ${suffix}`, investedPaise: 8_000_00, shares: 1, purity: "24k" });
  const payment = {
    date: "2026-11-02", accountId: account.id, method: "upi" as const, typeId: await typeId("Investment"),
    subcategoryId: await subcategoryId("Investment", "Gold"), amountPaise: 8_000_00,
    direction: "outflow" as const, kind: "investment" as const, investmentId: coin.id
  };
  await assertRejectsWithMessage("a gold payment with no grams", async () => await services.createTransaction(payment), "grams");
  await assertRejects("grams with no holding", async () =>
    await services.createTransaction({ ...payment, investmentId: undefined, investmentQuantity: 1 }));
  const paid = await services.createTransaction({ ...payment, investmentQuantity: 1 });
  // A payment from before grams were asked is still editable for its note.
  await dbModule.db.prepare("UPDATE investment_payments SET quantity = NULL WHERE transaction_id = ? AND user_id = ?").run(paid.transaction?.id ?? "", dbModule.currentUserId());
  await services.updateTransaction(paid.transaction?.id ?? "", { note: "QA old payment" });
  await services.deleteTransaction(paid.transaction?.id ?? "");
  await services.deleteInvestment(coin.id);
});

test("keeps a holding without a quantity at its typed value", async () => {
  const suffix = randomUUID().slice(0, 6);
  await services.updateInvestmentPrices({ gold: { "24k": 8_000_00 } });
  const old = await services.createInvestment({ type: "gold", name: `QA old gold ${suffix}`, investedPaise: 40_000_00, shares: 6, purity: "24k" });
  // As it was before grams were asked: a value typed in, no grams, no purity.
  await dbModule.db
    .prepare("UPDATE investments SET shares = NULL, purity = NULL, quantity_as_of = NULL, current_value_paise = ? WHERE id = ? AND user_id = ?")
    .run(55_000_00, old.id, dbModule.currentUserId());
  const before = await holding(old.id);
  assert(!before.valuedAtPrice && before.quantity === null, "With no grams it is not valued at a price.");
  assert(before.currentValuePaise === 55_000_00, `It keeps the value typed in: ${before.currentValuePaise}`);

  await assertRejectsWithMessage("an edit that does not give the grams", async () =>
    await services.updateInvestment(old.id, { name: `QA old gold renamed ${suffix}` }), "grams");
  const counted = await services.updateInvestment(old.id, { shares: 7, purity: "24k" });
  assert(counted.valuedAtPrice && counted.quantity === 7 && counted.currentValuePaise === 56_000_00, `Given grams, it is valued at the price: ${counted.currentValuePaise}`);
  await services.deleteInvestment(old.id);
});

test("keeps a SubType that a holding uses", async () => {
  const silver = await investmentKind("Silver");
  const bar = await services.createInvestment({ type: "other", subcategoryId: silver.id, name: "QA kept bar", investedPaise: 1_00, currentValuePaise: 1_00 });
  await assertRejects("deleting a kind a holding is filed under", async () => await services.deleteSubcategory(silver.id));
  assert((await holding(bar.id)).typeLabel === silver.name, "The holding keeps its kind.");
  await services.deleteInvestment(bar.id);
  await services.deleteSubcategory(silver.id);
  assert(!(await hasTaxonomyId(silver.id)), "With no holding left, the kind can go (the control).");
});

test("the schema module is exactly what schema.sql generates", async () => {
  // schema.ts is what runs; schema.sql is what people edit. They drifted once: statements were
  // added to schema.ts by hand, so regenerating it silently dropped five tables. The generator is
  // run here, into a temporary copy of the repository's two files, and must change nothing.
  const work = path.join(tmpdir(), `schema-check-${randomUUID().slice(0, 8)}`);
  mkdirSync(path.join(work, "server"), { recursive: true });
  mkdirSync(path.join(work, "scripts"), { recursive: true });
  writeFileSync(path.join(work, "server/schema.sql"), readFileSync("server/schema.sql", "utf8"));
  writeFileSync(path.join(work, "scripts/generate-schema-module.mjs"), readFileSync("scripts/generate-schema-module.mjs", "utf8"));
  try {
    const run = spawnSync(process.execPath, [path.join(work, "scripts/generate-schema-module.mjs")], { encoding: "utf8" });
    assert(run.status === 0, `The generator failed: ${run.stderr}`);
    const generated = readFileSync(path.join(work, "server/schema.ts"), "utf8");
    assert(
      generated === readFileSync("server/schema.ts", "utf8"),
      "server/schema.ts is not what server/schema.sql generates. Edit schema.sql and run scripts/generate-schema-module.mjs."
    );
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

test("blocks deleting locked Credit Card Payment Type", async () => {
  await assertRejects("delete locked type", async () => await services.deleteCategoryType("type_card_payment"));
});

test("creates and deletes custom Type and SubType", async () => {
  const type = await services.createCategoryType({
    name: "Education QA",
    behavior: "expense",
    icon: "book-open",
    color: "#64748b"
  });
  const subcategory = await services.createSubcategory({
    typeId: type.id,
    name: "Books QA",
    icon: "book-open",
    color: "#64748b"
  });

  assert(subcategory.name === "Books QA", "Custom SubType should be created.");
  await services.deleteSubcategory(subcategory.id);
  await services.deleteCategoryType(type.id);
  assert(!(await services.listCategoryTypes()).some((item) => item.id === type.id), "Custom Type should delete.");
});

test("creates bank and credit-card accounts with limits", async () => {
  const bank = await services.createAccount({
    name: "QA HDFC Bank",
    type: "bank",
    startingBalancePaise: 10_000_000
  });
  const card = await services.createAccount({
    name: "QA ICICI Card",
    type: "credit_card",
    startingBalancePaise: 0,
    creditLimitPaise: 15_000_000
  });

  state.bankId = bank.id;
  state.cardId = card.id;

  assert(bank.balancePaise === 10_000_000, "Bank starting balance should be tracked.");
  assert(card.creditLimitPaise === 15_000_000, "Credit limit should be tracked.");
  assert(card.availableLimitPaise === 15_000_000, "Available card limit should equal limit before spends.");
});

test("keeps monthly inflow source SubTypes separate in reports", async () => {
  assert(state.bankId, "Bank should exist.");
  const createdIds: string[] = [];
  const addIncome = async (subcategoryName: string, amountPaise: number) => {
    const created = await services.createTransaction({
      date: "2026-06-08",
      accountId: state.bankId!,
      method: "bank_transfer",
      merchant: `QA ${subcategoryName} income`,
      typeId: await typeId("Income"),
      subcategoryId: await subcategoryId("Income", subcategoryName),
      amountPaise,
      direction: "inflow",
      kind: "income"
    });
    const id = created.transaction?.id;
    assert(id, `${subcategoryName} income transaction should be created.`);
    createdIds.push(id);
  };

  try {
    await addIncome("Loan", 300_000);
    await addIncome("Mutual Funds", 450_000);
    await addIncome("Other income", 300_000);

    const report = await services.getMonthlyReport(undefined, "2026-06");
    const incomeType = report.types.find((type) => type.name === "Income");
    assert(incomeType, "Income Type should be present in report breakdown.");
    const incomeSources = new Map(
      incomeType.subcategories.map((subcategory) => [subcategory.name, subcategory.amountPaise])
    );

    assert(report.incomePaise === 1_050_000, "Report income should include every inflow source.");
    assert(incomeType.amountPaise === 1_050_000, "Income Type total should equal all income SubTypes.");
    assert(incomeSources.get("Loan") === 300_000, "Loan income should remain a separate inflow source.");
    assert(incomeSources.get("Mutual Funds") === 450_000, "Mutual Funds income should remain a separate inflow source.");
    assert(incomeSources.get("Other income") === 300_000, "Other income should remain a separate inflow source.");
  } finally {
    for (const id of createdIds) {
      await services.deleteTransaction(id);
    }
  }
});

test("builds report cashflow from inflow SubTypes and outflow Types", async () => {
  const reportTypes: ReportType[] = [
    {
      typeId: "income",
      name: "Income",
      behavior: "income",
      icon: "wallet",
      color: "#059669",
      amountPaise: 700_000,
      share: 70,
      subcategories: [
        {
          subcategoryId: "salary",
          name: "Salary",
          icon: "wallet",
          color: "#059669",
          amountPaise: 500_000,
          share: 50
        },
        {
          subcategoryId: "mutual-funds",
          name: "Mutual Funds",
          icon: "trending-up",
          color: "#2563eb",
          amountPaise: 200_000,
          share: 20
        }
      ]
    },
    {
      typeId: "expense",
      name: "Expense",
      behavior: "expense",
      icon: "receipt",
      color: "#dc2626",
      amountPaise: 120_000,
      share: 12,
      subcategories: [
        {
          subcategoryId: "groceries",
          name: "Groceries",
          icon: "shopping-cart",
          color: "#dc2626",
          amountPaise: 120_000,
          share: 12
        }
      ]
    },
    {
      typeId: "transfer",
      name: "Transfer",
      behavior: "transfer",
      icon: "arrow-right-left",
      color: "#0f766e",
      amountPaise: 80_000,
      share: 8,
      subcategories: []
    },
    {
      typeId: "card-payment",
      name: "Credit Card Payment",
      behavior: "card_payment",
      icon: "credit-card",
      color: "#7c3aed",
      amountPaise: 100_000,
      share: 10,
      subcategories: [
        {
          subcategoryId: "axis-card",
          name: "Axis Card",
          icon: "credit-card",
          color: "#7c3aed",
          amountPaise: 100_000,
          share: 10
        }
      ]
    }
  ];

  const inflowParts = cashflowPartsFromTypes(reportTypes, "in");
  const outflowParts = cashflowPartsFromTypes(reportTypes, "out");

  assert(
    inflowParts.map((part) => part.name).join(",") === "Salary,Mutual Funds",
    "Inflow should expand Income into its SubTypes."
  );
  assert(
    outflowParts.map((part) => part.name).join(",") === "Expense,Credit Card Payment,Transfer",
    "Outflow should remain grouped by Type, including Credit Card Payment and Transfer."
  );
  assert(
    outflowParts.reduce((sum, part) => sum + part.amountPaise, 0) === 300_000,
    "Outflow total should include every outflow Type."
  );
  // A balance adjustment corrects a figure; it is not money in or out on either side.
  const corrected = [...reportTypes, { ...reportTypes[0], typeId: "type_adjustment", name: "Adjustment", behavior: "adjustment" as const }];
  assert(cashflowPartsFromTypes(corrected, "out").every((part) => part.name !== "Adjustment"), "An adjustment is not an outflow.");
  assert(cashflowPartsFromTypes(corrected, "in").length === inflowParts.length, "An adjustment is not an inflow.");
});

test("rejects credit-card account without credit limit", async () => {
  await assertRejects("credit card without limit", async () =>
    await services.createAccount({
      name: "QA Broken Card",
      type: "credit_card",
      startingBalancePaise: 0
    })
  );
});

test("creates, saves, and reloads a weekly batch", async () => {
  const batch = await services.getCurrentBatch("2026-07-06", "2026-07-12");
  assert(batch.status === "draft", "New batch should start as draft.");
  const saved = await services.saveBatch(batch.id);
  assert(saved.status === "saved", "Batch should save.");
});

test("the account command refuses the hosted database unless you say you mean it", () => {
  const home = path.join(tmpdir(), `finance-tracker-guard-${randomUUID()}`);
  mkdirSync(home, { recursive: true });
  const script = path.join(process.cwd(), "server", "account.ts");
  const run = (args: string[], env: Record<string, string | undefined> = {}) =>
    spawnSync(process.execPath, ["--no-warnings", script, ...args], {
      cwd: home,
      encoding: "utf8",
      input: "a long enough passphrase for testing\n",
      env: { ...process.env, DATABASE_URL: undefined, FINANCE_DATA_DIR: undefined, ...env }
    });

  // The database now lives somewhere else, so the dangerous command is the one aimed at it.
  const hosted = "postgresql://someone:secret@db.example.supabase.co:5432/postgres";
  const refused = run(["password", "someone@example.com"], { DATABASE_URL: hosted });
  assert(refused.status !== 0, "A mutating command should refuse the hosted database.");
  assert(
    /Refusing to change accounts in the hosted database/.test(refused.stderr),
    `The refusal should say so plainly, got: ${refused.stderr.slice(0, 200)}`
  );
  assert(
    refused.stderr.includes("db.example.supabase.co") && !refused.stderr.includes("secret"),
    "The refusal names the host and never the password in the connection string."
  );
  assert(
    !/Password:/.test(refused.stdout),
    "The refusal comes before the prompt, so nothing is typed into a command that will not run."
  );

  // Against a local database there is nothing to protect, so it simply works.
  const created = run(["create", "someone@example.com"], { FINANCE_DATA_DIR: path.join(home, "pg") });
  assert(created.status === 0, `A local database should be accepted, got: ${created.stderr.slice(0, 300)}`);

  // And reading is never guarded.
  const listed = run(["list"], { FINANCE_DATA_DIR: path.join(home, "pg") });
  assert(listed.status === 0, `Listing accounts should not be refused, got: ${listed.stderr.slice(0, 200)}`);
});

test("the per-person export derives its tables from the database and carries no credential", async () => {
  const exportModule = await import("../server/export.ts");

  // Derived, not listed: this is the check that a table added later is exported the day it appears.
  const owned = await exportModule.ownedTables();
  const exported = await exportModule.exportedTables();
  assert(owned.length >= 18, `Only ${owned.length} owned tables were found; the inventory is not reading the catalogue.`);
  assert(owned.includes("transactions") && owned.includes("accounts"), "The obvious tables must be in it.");
  assert(!exported.includes("sessions"), "Session tokens are a credential, not financial history.");
  assert(!exported.includes("password_resets"), "Nor is the record of a password reset link.");
  assert(exported.length === owned.length - Object.keys(exportModule.EXCLUDED).length, "Exported is owned minus the exclusions.");

  const complaints = await exportModule.inventoryComplaints();
  assert(complaints.length === 0, `The module does not agree with the schema: ${complaints.join("; ")}`);

  const file = await exportModule.buildExport();
  assert(file.format === "financial-tracker-export", "The file says what it is.");
  assert(Object.keys(file.tables).length === exported.length, "Every exported table is present.");
  assert(!JSON.stringify(file).includes("password_hash"), "An export never carries a password hash.");
  assert(!JSON.stringify(file).includes("token_hash"), "An export never carries a session token.");
});

test("backups are the database host's, and the app says so rather than pretending", async () => {
  const status = await services.getBackupStatus();

  // In the suite the database runs in this process, so nothing is keeping backups of it -- and the
  // app says that plainly instead of reporting a file it did not write.
  assert(status.managedBy === "nobody", `A local database has no host keeping backups, got ${status.managedBy}.`);
  assert(status.exportPath === "/api/export/all.json", "A person can always take their own data.");
  assert(
    !("lastBackupPath" in status) && !("lastBackupFile" in status),
    "The status names no file, because there is none."
  );

  // The old whole-file copy is gone, not merely unused: a hosted database does not hand a client
  // its own storage, so there is nothing for it to copy.
  assert(
    !("createBackup" in services),
    "createBackup should not exist once the database is not a file this process can read."
  );
});


test("creates food-card accounts and tracks them as prepaid balance", async () => {
  const foodCard = await services.createAccount({
    name: "QA Sodexo Food Card",
    type: "food_card",
    startingBalancePaise: 100_000
  });
  state.foodCardId = foodCard.id;

  assert(foodCard.type === "food_card", "Food Card account type should be stored.");
  assert(foodCard.balancePaise === 100_000, "Food Card should start with prepaid balance.");
  assert(foodCard.creditLimitPaise === null, "Food Card should not have a credit limit.");

  const spend = await services.createTransaction({
    date: "2026-07-08",
    accountId: foodCard.id,
    method: "upi",
    merchant: "Office cafeteria",
    typeId: await typeId("Expense"),
    subcategoryId: await subcategoryId("Expense", "Dining/Food"),
    amountPaise: 25_000,
    direction: "outflow",
    kind: "expense"
  });
  const updated = (await services.listAccounts()).find((account) => account.id === foodCard.id);
  assert(updated?.balancePaise === 75_000, "Food Card spend should reduce prepaid balance.");

  await services.deleteTransaction(spend.transaction?.id ?? "");
});

test("records UPI expense, card expense, income, uncategorized, duplicate, split, and linked refund", async () => {
  assert(state.bankId && state.cardId, "Accounts should exist.");

  await services.createTransaction({
    date: "2026-07-08",
    accountId: state.bankId,
    method: "upi",
    merchant: "DMart",
    typeId: await typeId("Expense"),
    subcategoryId: await subcategoryId("Expense", "Groceries"),
    amountPaise: 125_000,
    direction: "outflow",
    kind: "expense"
  });

  const movie = await services.createTransaction({
    date: "2026-07-08",
    accountId: state.cardId,
    method: "credit_card",
    merchant: "PVR",
    typeId: await typeId("Expense"),
    subcategoryId: await subcategoryId("Expense", "Movies"),
    amountPaise: 76_000,
    direction: "outflow",
    kind: "expense"
  });
  state.movieTransactionId = movie.transaction?.id;

  await services.createTransaction({
    date: "2026-07-08",
    accountId: state.bankId,
    method: "bank_transfer",
    merchant: "ICICI card payment",
    typeId: await typeId("Credit Card Payment"),
    amountPaise: 50_000,
    direction: "outflow",
    kind: "card_payment",
    transferAccountId: state.cardId
  });

  await services.createTransaction({
    date: "2026-07-08",
    accountId: state.bankId,
    method: "bank_transfer",
    merchant: "One-off income",
    typeId: await typeId("Income"),
    subcategoryId: await subcategoryId("Income", "Other income"),
    amountPaise: 500_000,
    direction: "inflow",
    kind: "income"
  });

  await services.createTransaction({
    date: "2026-07-09",
    accountId: state.bankId,
    method: "upi",
    merchant: "Index fund SIP",
    typeId: await typeId("Investment"),
    subcategoryId: await subcategoryId("Investment", "Mutual Funds"),
    amountPaise: 200_000,
    direction: "outflow",
    kind: "investment"
  });

  await services.createTransaction({
    date: "2026-07-09",
    accountId: state.bankId,
    method: "bank_transfer",
    merchant: "Home loan EMI",
    typeId: await typeId("Loan"),
    subcategoryId: await subcategoryId("Loan", "Home"),
    amountPaise: 300_000,
    direction: "outflow",
    kind: "emi"
  });

  await services.createTransaction({
    date: "2026-07-08",
    accountId: state.bankId,
    method: "upi",
    merchant: "Unknown",
    typeId: await typeId("Expense"),
    amountPaise: 49_900,
    direction: "outflow",
    kind: "expense"
  });

  const duplicate = await services.createTransaction({
    date: "2026-07-09",
    accountId: state.bankId,
    method: "upi",
    merchant: "Unknown again",
    typeId: await typeId("Expense"),
    amountPaise: 49_900,
    direction: "outflow",
    kind: "expense"
  });
  state.duplicateCandidateCount = duplicate.duplicateCandidates.length;

  await services.createTransaction({
    date: "2026-07-10",
    accountId: state.bankId,
    method: "upi",
    merchant: "Mixed store",
    typeId: await typeId("Expense"),
    subcategoryId: await subcategoryId("Expense", "Groceries"),
    amountPaise: 100_000,
    direction: "outflow",
    kind: "expense",
    splits: [
      { subcategoryId: await subcategoryId("Expense", "Groceries"), amountPaise: 60_000 },
      { subcategoryId: await subcategoryId("Expense", "Dining/Food"), amountPaise: 40_000 }
    ]
  });

  await services.createTransaction({
    date: "2026-07-11",
    accountId: state.cardId,
    method: "credit_card",
    merchant: "Refund: PVR",
    amountPaise: 26_000,
    direction: "inflow",
    kind: "refund",
    linkedTransactionId: state.movieTransactionId
  });
});

test("detects duplicate candidates", async () => {
  assert((state.duplicateCandidateCount ?? 0) >= 1, "Duplicate candidate should be detected.");
});

test("rejects split amounts that do not match transaction total", async () => {
  assert(state.bankId, "Bank should exist.");
  await assertRejects("mismatched split total", async () =>
    await services.createTransaction({
      date: "2026-07-12",
      accountId: state.bankId,
      method: "upi",
      merchant: "Bad split",
      typeId: await typeId("Expense"),
      subcategoryId: await subcategoryId("Expense", "Groceries"),
      amountPaise: 1_000,
      direction: "outflow",
      kind: "expense",
      splits: [{ subcategoryId: await subcategoryId("Expense", "Groceries"), amountPaise: 900 }]
    })
  );
});

test("rejects card payment from a credit-card account", async () => {
  assert(state.cardId, "Card should exist.");
  await assertRejects("bad card payment source", async () =>
    await services.createTransaction({
      date: "2026-07-12",
      accountId: state.cardId,
      method: "credit_card",
      merchant: "Bad card payment",
      typeId: await typeId("Credit Card Payment"),
      amountPaise: 1_000,
      direction: "outflow",
      kind: "card_payment",
      transferAccountId: state.cardId
    })
  );
});

test("calculates bank balance, card outstanding, and available limit", async () => {
  assert(state.bankId && state.cardId, "Accounts should exist.");
  const accounts = await services.listAccounts();
  const bank = accounts.find((account) => account.id === state.bankId);
  const card = accounts.find((account) => account.id === state.cardId);

  assert(bank?.balancePaise === 9_625_200, `Unexpected bank balance: ${bank?.balancePaise}`);
  assert(card?.outstandingPaise === 0, `Unexpected card outstanding: ${card?.outstandingPaise}`);
  assert(card?.availableLimitPaise === 15_000_000, "Available limit should recover after payment/refund.");
});

test("calculates monthly Type/SubType report with splits and linked refund subtraction", async () => {
  const report = await services.getMonthlyReport(undefined, "2026-07");
  const byName = new Map(report.categories.map((category) => [category.name, category.amountPaise]));
  const typeByName = new Map(report.types.map((type) => [type.name, type.amountPaise]));

  assert(report.totalSpendingPaise === 874_800, `Unexpected total spending: ${report.totalSpendingPaise}`);
  assert(report.incomePaise === 500_000, "Income should be reported separately.");
  assert(report.investmentPaise === 200_000, "Investment should be reported separately.");
  assert(report.loanPaise === 300_000, "Loan should be reported separately.");
  assert(byName.get("Groceries") === 185_000, "Split groceries should be included.");
  assert(byName.get("Dining/Food") === 40_000, "Split dining should be included.");
  assert(byName.get("Movies") === 50_000, "Linked refund should subtract from Movies.");
  assert(byName.get("Mutual Funds") === 200_000, "Investment SubType should be included.");
  assert(byName.get("Home") === 300_000, "Loan SubType should be included.");
  assert(byName.get("Unspecified") === 99_800, "Unspecified spend should remain visible.");
  assert(typeByName.get("Expense") === 374_800, "Expense Type should include refund-adjusted spend.");
  assert(typeByName.get("Loan") === 300_000, "Loan Type should include loan repayment.");
});

test("calculates report for an explicit date range", async () => {
  const report = await services.getMonthlyReport(undefined, "2026-07", "2026-07-09", "2026-07-10");
  const byName = new Map(report.categories.map((category) => [category.name, category.amountPaise]));

  assert(report.totalSpendingPaise === 649_900, `Unexpected range total: ${report.totalSpendingPaise}`);
  assert(byName.get("Mutual Funds") === 200_000, "Range should include investment.");
  assert(byName.get("Home") === 300_000, "Range should include loan.");
  assert(byName.get("Dining/Food") === 40_000, "Range should include split dining.");
});

test("deletes an entered transaction and recalculates balances", async () => {
  assert(state.bankId, "Bank should exist.");
  const created = await services.createTransaction({
    date: "2026-07-12",
    accountId: state.bankId,
    method: "upi",
    merchant: "Delete me",
    typeId: await typeId("Expense"),
    subcategoryId: await subcategoryId("Expense", "Shopping"),
    amountPaise: 12_345,
    direction: "outflow",
    kind: "expense"
  });
  const id = created.transaction?.id;
  assert(id, "Transaction should be created.");

  await services.deleteTransaction(id);
  assert(!await services.getTransaction(id), "Deleted transaction should not be returned.");
  const bank = (await services.listAccounts()).find((account) => account.id === state.bankId);
  assert(bank?.balancePaise === 9_625_200, "Balance should return after transaction delete.");
});

test("updates an entered transaction through the full edit payload", async () => {
  assert(state.bankId, "Bank should exist.");
  const created = await services.createTransaction({
    date: "2026-07-12",
    accountId: state.bankId,
    method: "upi",
    merchant: "Editable",
    typeId: await typeId("Expense"),
    subcategoryId: await subcategoryId("Expense", "Groceries"),
    amountPaise: 10_000,
    direction: "outflow",
    kind: "expense"
  });
  const id = created.transaction?.id;
  assert(id, "Transaction should be created.");

  await services.updateTransaction(id, {
    date: "2026-07-13",
    accountId: state.bankId,
    method: "bank_transfer",
    merchant: "Edited merchant",
    note: "Edited note",
    typeId: await typeId("Expense"),
    subcategoryId: await subcategoryId("Expense", "Dining/Food"),
    amountPaise: 25_000,
    direction: "outflow",
    kind: "expense"
  });

  const edited = await services.getTransaction(id);
  assert(edited?.date === "2026-07-13", "Date should update.");
  assert(edited?.method === "bank_transfer", "Method should update.");
  assert(edited?.merchant === "Edited merchant", "Merchant should update.");
  assert(edited?.note === "Edited note", "Note should update.");
  assert(edited?.subcategoryId === await subcategoryId("Expense", "Dining/Food"), "SubType should update.");
  assert(edited?.amountPaise === 25_000, "Amount should update.");

  await services.deleteTransaction(id);
});

test("preserves split allocations and supports clearing optional transaction fields", async () => {
  assert(state.bankId, "Bank should exist.");
  const created = await services.createTransaction({
    date: "2026-07-14",
    accountId: state.bankId,
    method: "upi",
    merchant: "Split merchant",
    note: "Clear this note",
    typeId: await typeId("Expense"),
    amountPaise: 30_000,
    direction: "outflow",
    kind: "expense",
    splits: [
      { subcategoryId: await subcategoryId("Expense", "Groceries"), amountPaise: 20_000 },
      { subcategoryId: await subcategoryId("Expense", "Dining/Food"), amountPaise: 10_000 }
    ]
  });
  const id = created.transaction?.id;
  assert(id, "Split transaction should be created.");

  await services.updateTransaction(id, { merchant: "", note: "" });
  const edited = await services.getTransaction(id);
  assert(edited?.status === "split", "Editing metadata should preserve split allocations.");
  assert(edited?.merchant === null && edited.note === null, "Empty optional fields should be cleared.");

  await assertRejectsWithMessage(
    "split amount mismatch after edit",
    async () => await services.updateTransaction(id, { amountPaise: 31_000 }),
    "Split amounts must exactly match the transaction amount."
  );
  await services.deleteTransaction(id);
});

test("preserves archived AutoPay links when editing historical transactions", async () => {
  assert(state.bankId, "Bank should exist.");
  const subscription = await services.createAutopaySubscription({
    name: "QA Archived AutoPay",
    amountPaise: 49_900,
    startDate: "2026-07-01",
    endDate: "2027-07-01",
    cadence: "monthly"
  });
  const payment = await services.createTransaction({
    date: "2026-07-15",
    accountId: state.bankId,
    method: "upi",
    merchant: "Archived AutoPay payment",
    typeId: await typeId("Expense"),
    subcategoryId: await subcategoryId("Expense", "AutoPay"),
    amountPaise: 49_900,
    direction: "outflow",
    kind: "expense",
    subscriptionId: subscription.id
  });
  const id = payment.transaction?.id;
  assert(id, "Linked AutoPay transaction should be created.");

  /* fixes-33: archive became delete, at the owner's request. What the owner asked to keep is the
     money, not the link -- a payment that actually happened stays on the ledger, and the
     subscription it used to point at is gone, so the link goes with it. */
  await services.deleteAutopaySubscription(subscription.id);
  await services.updateTransaction(id, { note: "Historical edit after the subscription was deleted" });
  const edited = await services.getTransaction(id);

  assert(edited !== undefined, "Deleting a subscription must not delete the payments it made.");
  assert(edited?.amountPaise === 499_00, "A payment that happened keeps its amount after its subscription goes.");
  assert(edited?.note === "Historical edit after the subscription was deleted", "It is still editable afterwards.");
  assert(!edited?.subscriptionId, "A payment cannot still point at a subscription that no longer exists.");

  /* fixes-33: a deleted subscription cannot take a payment because it no longer exists, which is
     a stronger refusal than the archived one it replaces. */
  await assertRejectsWithMessage(
    "a payment pointed at a deleted subscription",
    async () =>
      await services.createTransaction({
        date: "2026-07-16",
        accountId: state.bankId,
        method: "upi",
        merchant: "A payment for a subscription that is gone",
        typeId: await typeId("Expense"),
        subcategoryId: await subcategoryId("Expense", "AutoPay"),
        amountPaise: 49_900,
        direction: "outflow",
        kind: "expense",
        subscriptionId: subscription.id
      }),
    "Subscription not found."
  );

  await services.deleteTransaction(id);
});

test("tracks loan statement values, linked transactions, unlink, and archive", async () => {
  assert(state.bankId, "Bank should exist.");
  const loan = await services.createLoan({
    name: "QA HDFC Personal Loan",
    subcategoryId: await subcategoryId("Loan", "Personal"),
    principalAmountPaise: 77_172_700,
    startingOutstandingPaise: 68_068_600,
    startMonth: "2025-11",
    annualInterestRateBps: 1080,
    tenureMonths: 60,
    monthlyEmiPaise: 1_670_200
  });

  const emi = await services.createTransaction({
    date: "2026-07-07",
    accountId: state.bankId,
    method: "bank_transfer",
    merchant: "QA linked personal EMI",
    typeId: await typeId("Loan"),
    subcategoryId: await subcategoryId("Loan", "Personal"),
    amountPaise: 1_670_200,
    direction: "outflow",
    kind: "emi",
    loanId: loan.id,
    loanPaymentType: "emi"
  });
  const emiId = emi.transaction?.id;
  assert(emiId, "Linked EMI transaction should be created.");

  let updatedLoan = (await services.listLoans(true)).find((item) => item.id === loan.id);
  let linkedTransaction = await services.getTransaction(emiId);
  assert(updatedLoan?.openingPrincipalPaidPaise === 9_104_100, "Opening principal history should use the entered balance.");
  assert(updatedLoan?.trackedPrincipalPaidPaise === 1_057_583, "Linked EMI should track its principal component.");
  assert(updatedLoan?.trackedInterestPaidPaise === 612_617, "Linked EMI should track interest on opening balance.");
  assert(updatedLoan?.outstandingPaise === 67_011_017, "Linked EMI principal should reduce current outstanding.");
  assert(updatedLoan?.principalPaidPaise === 10_161_683, "Principal paid should combine history and tracked payments.");
  // The estimated-history part grows with the wall clock (more installments are assumed
  // paid as time passes), so assert the invariant rather than a frozen total.
  assert(
    updatedLoan?.interestPaidPaise ===
      (updatedLoan?.estimatedHistoricalInterestPaidPaise ?? 0) + (updatedLoan?.trackedInterestPaidPaise ?? 0),
    "Interest paid should combine estimated history and tracked actual interest."
  );
  assert(
    (updatedLoan?.estimatedHistoricalInterestPaidPaise ?? 0) > 0,
    "A loan that started before tracking should estimate some historical interest."
  );
  assert(
    updatedLoan !== undefined && updatedLoan.monthsLeft !== null && updatedLoan.monthsLeft > 0 &&
      updatedLoan.monthsLeft <= updatedLoan.tenureMonths,
    "Months left should be recalculated from current outstanding and stay within the tenure."
  );
  assert(linkedTransaction?.loanName === "QA HDFC Personal Loan", "Transaction should expose linked loan name.");
  await assertRejectsWithMessage(
    "loan subtype in use",
    async () => await services.deleteSubcategory(await subcategoryId("Loan", "Personal")),
    "This SubType is used by a loan."
  );

  const prepayment = await services.createTransaction({
    date: "2026-08-02",
    accountId: state.bankId,
    method: "bank_transfer",
    merchant: "QA personal prepayment",
    typeId: await typeId("Loan"),
    subcategoryId: await subcategoryId("Loan", "Personal"),
    amountPaise: 100_000,
    direction: "outflow",
    kind: "emi",
    loanId: loan.id,
    loanPaymentType: "prepayment"
  });
  const prepaymentId = prepayment.transaction?.id;
  assert(prepaymentId, "Linked prepayment transaction should be created.");

  updatedLoan = (await services.listLoans(true)).find((item) => item.id === loan.id);
  assert(updatedLoan?.outstandingPaise === 66_911_017, "Prepayment should reduce outstanding principal.");
  assert(updatedLoan?.trackedPrincipalPaidPaise === 1_157_583, "Prepayment should be tracked as principal.");

  await services.updateTransaction(emiId, {
    amountPaise: 1_700_000
  });
  updatedLoan = (await services.listLoans(true)).find((item) => item.id === loan.id);
  linkedTransaction = await services.getTransaction(emiId);
  assert(updatedLoan?.outstandingPaise === 66_881_217, "Editing a linked EMI should recalculate every linked payment.");
  assert(linkedTransaction?.loanName === "QA HDFC Personal Loan", "Edited EMI should remain linked to the loan.");

  await services.deleteTransaction(prepaymentId);
  updatedLoan = (await services.listLoans(true)).find((item) => item.id === loan.id);
  assert(updatedLoan?.outstandingPaise === 66_981_217, "Deleting a prepayment should restore its principal reduction.");

  await services.updateTransaction(emiId, {
    loanId: ""
  });
  updatedLoan = (await services.listLoans(true)).find((item) => item.id === loan.id);
  linkedTransaction = await services.getTransaction(emiId);
  assert(updatedLoan?.outstandingPaise === 68_068_600, "Unlinking the final payment should restore opening outstanding.");
  assert(updatedLoan?.trackedPrincipalPaidPaise === 0, "Unlinking should clear tracked principal.");
  assert(updatedLoan?.trackedInterestPaidPaise === 0, "Unlinking should clear tracked interest.");
  assert(linkedTransaction?.loanId === null, "Transaction should no longer expose a linked loan after unlink.");

  const personalLoan = await services.createLoan({
    name: "QA Personal Loan",
    subcategoryId: await subcategoryId("Loan", "Personal"),
    principalAmountPaise: 200_000,
    startingOutstandingPaise: 200_000,
    startMonth: "2026-06",
    annualInterestRateBps: 1000,
    tenureMonths: 12,
    monthlyEmiPaise: 20_000
  });
  await assertRejectsWithMessage(
    "loan subtype mismatch",
    async () =>
      await services.createTransaction({
        date: "2026-08-03",
        accountId: state.bankId,
        method: "bank_transfer",
        merchant: "Bad linked loan",
        typeId: await typeId("Loan"),
        subcategoryId: await subcategoryId("Loan", "Home"),
        amountPaise: 20_000,
        direction: "outflow",
        kind: "emi",
        loanId: personalLoan.id,
        loanPaymentType: "emi"
      }),
    "Linked loan must match the selected Loan SubType."
  );

  /* Removing a loan is a delete now, so the flag is set directly here: what this case is about
     is that a payment cannot be recorded against a loan that is no longer running, and that
     rule still has to hold for the loans that carry the flag from before. */
  await services.updateLoan(loan.id, { isArchived: true });
  assert(!(await services.listLoans(false)).some((item) => item.id === loan.id), "An archived loan should leave the active loan list.");
  assert((await services.listLoans(true)).find((item) => item.id === loan.id)?.isArchived, "An archived loan should remain in history.");

  await assertRejectsWithMessage(
    "archived loan payment",
    async () =>
      await services.createTransaction({
        date: "2026-08-04",
        accountId: state.bankId,
        method: "bank_transfer",
        merchant: "Archived loan payment",
        typeId: await typeId("Loan"),
        subcategoryId: await subcategoryId("Loan", "Home"),
        amountPaise: 10_000,
        direction: "outflow",
        kind: "emi",
        loanId: loan.id,
        loanPaymentType: "emi"
      }),
    "Archived loans cannot receive new payments."
  );

  const restored = await services.updateLoan(loan.id, { isArchived: false });
  assert(!restored.isArchived, "Archived loan should be restorable.");
});

test("deleting a used SubType moves its history to uncategorized", async () => {
  assert(state.bankId, "Bank should exist.");
  const subcategory = await services.createSubcategory({
    typeId: await typeId("Expense"),
    name: "Fuel QA",
    icon: "car",
    color: "#2563eb"
  });
  await services.createTransaction({
    date: "2026-06-01",
    accountId: state.bankId,
    method: "upi",
    merchant: "Fuel pump",
    typeId: await typeId("Expense"),
    subcategoryId: subcategory.id,
    amountPaise: 10_000,
    direction: "outflow",
    kind: "expense"
  });

  await services.deleteSubcategory(subcategory.id);
  const moved = (await services.listTransactions({ search: "Fuel pump" }))[0];
  assert(moved?.subcategoryId === null, "Transaction should lose deleted SubType.");
  assert(moved?.status === "uncategorized", "Moved transaction should be flagged as uncategorized.");
});

test("removes accounts by deleting unused records and hiding accounts with history", async () => {
  const unused = await services.createAccount({
    name: "QA Empty Wallet",
    type: "bank",
    startingBalancePaise: 0
  });
  const unusedResult = await services.deleteAccount(unused.id);
  assert(unusedResult.mode === "deleted", "Unused account should be deleted.");
  assert(!(await services.listAccounts()).some((account) => account.id === unused.id), "Unused account should disappear.");

  const used = await services.createAccount({
    name: "QA Old Wallet",
    type: "bank",
    startingBalancePaise: 0
  });
  await services.createTransaction({
    date: "2026-05-01",
    accountId: used.id,
    method: "upi",
    merchant: "Historical spend",
    typeId: await typeId("Expense"),
    subcategoryId: await subcategoryId("Expense", "Shopping"),
    amountPaise: 1_000,
    direction: "outflow",
    kind: "expense"
  });
  const usedResult = await services.deleteAccount(used.id);
  const hidden = (await services.listAccounts()).find((account) => account.id === used.id);

  assert(usedResult.mode === "hidden", "Used account should be hidden.");
  assert(hidden?.isArchived, "Hidden account should remain for history.");

  const recreated = await services.createAccount({
    name: "QA Old Wallet",
    type: "bank",
    startingBalancePaise: 42_000
  });
  assert(!recreated.isArchived, "Re-created account should be active.");
  assert(recreated.id !== used.id, "Re-created account should be a new account, not overwrite history.");
  assert(recreated.balancePaise === 42_000, "Re-created account should use the new starting balance.");

  return await assertRejectsWithMessage(
    "restore account when active duplicate exists",
    async () => await services.updateAccount(used.id, { isArchived: false }),
    "An active account or card with this name already exists."
  );
});

test("rejects duplicate active account names with a clear error", async () => {
  await assertRejectsWithMessage(
    "duplicate active account name",
    async () =>
      await services.createAccount({
        name: "QA HDFC Bank",
        type: "bank",
        startingBalancePaise: 1_000
      }),
    "An active account or card with this name already exists."
  );
});

test("filters transactions by uncategorized status and exports CSV", async () => {
  const uncategorized = await services.listTransactions({ status: "uncategorized" });
  const csv = await services.exportTransactionsCsv();

  // A refund tied to its purchase (the PVR refund) is described by that purchase, so it is
  // not something left to categorize.
  assert(uncategorized.length === 3, `Three uncategorized transactions should be present, got ${uncategorized.length}.`);
  assert(!uncategorized.some((item) => item.linkedTransactionId), "A linked refund is never uncategorized.");
  assert(csv.includes("date,account,type,subtype,method"), "CSV should include new taxonomy headers.");
  assert(csv.includes("DMart"), "CSV should include transaction rows.");
});

test("neutralizes spreadsheet formula injection in CSV export", async () => {
  const suffix = Date.now().toString().slice(-5);
  const bank = await services.createAccount({
    name: `QA CSV Bank ${suffix}`,
    type: "bank",
    startingBalancePaise: 10_000_00
  });
  await services.createTransaction({
    date: "2026-07-07",
    accountId: bank.id,
    method: "upi",
    merchant: "=HYPERLINK(\"http://evil\",\"click\")",
    typeId: await typeId("Expense"),
    subcategoryId: await subcategoryId("Expense", "Groceries"),
    amountPaise: 1_00,
    direction: "outflow",
    kind: "expense"
  });

  const csv = await services.exportTransactionsCsv();
  assert(csv.includes("\"'=HYPERLINK"), "A formula-like merchant must be prefixed with a quote in the CSV.");
  assert(!/,"=HYPERLINK/.test(csv), "No raw formula cell should be emitted.");
});

test("paginates transactions with limit and offset", async () => {
  const firstPage = await services.listTransactions({ limit: 3 });
  const secondPage = await services.listTransactions({ limit: 3, offset: 3 });

  assert(firstPage.length === 3, "First transaction page should respect limit.");
  assert(secondPage.length === 3, "Second transaction page should respect limit and offset.");
  assert(
    firstPage.every((transaction) => !secondPage.some((next) => next.id === transaction.id)),
    "Offset page should not repeat the first page."
  );
});

test("builds Excel template and imports valid rows insert-only", async () => {
  const template = await services.buildImportTemplate();
  const result = await services.importTransactionsWorkbook(template);
  const imported = await services.listTransactions({ search: "Sample row" });
  const repeated = await services.importTransactionsWorkbook(template);
  const importedAfterRepeat = await services.listTransactions({ search: "Sample row" });

  assert(template.byteLength > 0, "Template should be generated.");
  assert(result.errors.length === 0, "Template sample row should validate.");
  assert(result.insertedCount === 1, "One sample row should import.");
  assert(imported.length === 1, "Imported sample row should be inserted.");
  assert(repeated.insertedCount === 0, "Repeated import should not insert exact duplicates.");
  assert(repeated.skippedDuplicateCount === 1, "Repeated import should report skipped duplicate rows.");
  assert(importedAfterRepeat.length === 1, "Repeated import should leave one imported sample row.");
  assert(repeated.affectedAccounts.length === 1, "Repeated import should still report affected account for review.");
});

test("Excel import creates missing accounts, food cards, Types, SubTypes, and target credit cards", async () => {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Transactions");
  sheet.addRow([
    "Date",
    "Account",
    "Account Type",
    "Type",
    "Type Behavior",
    "SubType",
    "Method",
    "Amount",
    "Note"
  ]);
  sheet.addRow([
    "2026-07-14",
    "QA Import Food Card",
    "Food card",
    "Snacks QA",
    "Expense",
    "Office snacks",
    "UPI",
    "45.50",
    "Auto-created food card row"
  ]);
  sheet.addRow([
    "2026-07-14",
    "QA Import Bank",
    "Bank account",
    "Credit Card Payment",
    "",
    "QA Import Target Card",
    "Bank transfer",
    "25.00",
    "Auto-created target card row"
  ]);

  const buffer = Buffer.from(await workbook.xlsx.writeBuffer());
  const result = await services.importTransactionsWorkbook(buffer);
  const accounts = await services.listAccounts();
  const foodCard = accounts.find((account) => account.name === "QA Import Food Card");
  const targetCard = accounts.find((account) => account.name === "QA Import Target Card");
  const createdType = (await services.listCategoryTypes()).find((type) => type.name === "Snacks QA");
  const createdSubType = createdType?.subcategories.find((subcategory) => subcategory.name === "Office snacks");
  const importedRows = await services.listTransactions({ search: "Auto-created" });

  assert(result.errors.length === 0, "Auto-create import should validate.");
  assert(result.insertedCount === 2, "Two rows should be imported.");
  assert(foodCard?.type === "food_card", "Missing Food Card should be created.");
  assert(targetCard?.type === "credit_card", "Missing target card should be created.");
  assert(targetCard?.creditLimitPaise === 0, "Auto-created credit card should use ₹0 limit.");
  assert(createdType?.behavior === "expense", "Missing Type should be created with requested behavior.");
  assert(createdSubType?.name === "Office snacks", "Missing SubType should be created under the new Type.");
  assert(createdType?.icon === "pizza" && createdSubType?.icon === "briefcase", `Each gets the logo its name suits: ${createdType?.icon}, ${createdSubType?.icon}`);
  assert(importedRows.length === 2, "Both auto-created rows should be inserted.");
  assert(
    result.warnings.some((warning) => warning.includes("credit limit ₹0")),
    "Import should warn about updating the auto-created credit-card limit."
  );
});

test("plans selected monthly budgets with pace warnings and overlap protection", async () => {
  const suffix = Date.now().toString().slice(-5);
  const bank = await services.createAccount({
    name: `QA Budget Bank ${suffix}`,
    type: "bank",
    startingBalancePaise: 100_000_00
  });

  await services.createTransaction({
    date: "2026-08-05",
    accountId: bank.id,
    method: "upi",
    merchant: "Budget groceries",
    typeId: await typeId("Expense"),
    subcategoryId: await subcategoryId("Expense", "Groceries"),
    amountPaise: 6_000_00,
    direction: "outflow",
    kind: "expense"
  });
  await services.createTransaction({
    date: "2026-08-06",
    accountId: bank.id,
    method: "bank_transfer",
    merchant: "Budget mutual fund",
    typeId: await typeId("Investment"),
    subcategoryId: await subcategoryId("Investment", "Mutual Funds"),
    amountPaise: 5_000_00,
    direction: "outflow",
    kind: "investment"
  });

  const groceries = await services.createBudgetLine({
    month: "2026-08",
    scopeType: "subcategory",
    scopeId: await subcategoryId("Expense", "Groceries"),
    amountPaise: 10_000_00
  });
  const investments = await services.createBudgetLine({
    month: "2026-08",
    scopeType: "type",
    scopeId: await typeId("Investment"),
    amountPaise: 20_000_00
  });

  await assertRejectsWithMessage(
    "duplicate budget",
    async () =>
      await services.createBudgetLine({
        month: "2026-08",
        scopeType: "subcategory",
        scopeId: await subcategoryId("Expense", "Groceries"),
        amountPaise: 12_000_00
      }),
    "already has a budget"
  );
  await assertRejectsWithMessage(
    "overlapping budget",
    async () =>
      await services.createBudgetLine({
        month: "2026-08",
        scopeType: "type",
        scopeId: await typeId("Expense"),
        amountPaise: 30_000_00
      }),
    "overlap"
  );

  const earlyPlan = await services.getBudgetPlan("2026-08", "2026-08-10");
  const groceryLine = earlyPlan.lines.find((line) => line.id === groceries.id);
  const investmentLine = earlyPlan.lines.find((line) => line.id === investments.id);

  assert(groceryLine?.actualPaise === 6_000_00, "SubType budget should use monthly report actuals.");
  // 60% used a third of the way in is flagged. Whether it reads "Watch" or "Likely to exceed"
  // depends on how groceries usually run for the rest of the month.
  assert(
    groceryLine.status === "critical" || groceryLine.status === "watch",
    `Fast spending should be flagged before crossing the line, got ${groceryLine.status}.`
  );
  assert(groceryLine.projectedPaise > groceryLine.amountPaise, "Projection should show likely overspend.");
  assert(investmentLine?.status === "safe", "Investment budget within pace should remain safe.");
  const expenseTypeId = await typeId("Expense");
  assert(
    !earlyPlan.availableScopes.some((scope) => scope.scopeType === "type" && scope.scopeId === expenseTypeId),
    "A Type scope should be hidden when one of its SubTypes is already budgeted."
  );

  const updated = await services.updateBudgetLine(groceries.id, { amountPaise: 30_000_00 });
  assert(updated.amountPaise === 30_000_00, "Budget updates should change the allocation.");

  const deleted = await services.deleteBudgetLine(investments.id);
  assert(deleted.ok, "Budget delete should confirm success.");
  assert(
    !(await services.getBudgetPlan("2026-08", "2026-08-10")).lines.some((line) => line.id === investments.id),
    "Deleted budget lines should no longer appear."
  );

  const cleanupType = await services.createCategoryType({
    name: `Budget Cleanup ${suffix}`,
    behavior: "expense",
    icon: "wallet",
    color: "#0f766e"
  });
  const cleanupSubcategory = await services.createSubcategory({
    typeId: cleanupType.id,
    name: "Cleanup SubType",
    icon: "wallet",
    color: "#0f766e"
  });
  const cleanupBudget = await services.createBudgetLine({
    month: "2026-08",
    scopeType: "subcategory",
    scopeId: cleanupSubcategory.id,
    amountPaise: 1_000_00
  });

  await services.deleteCategoryType(cleanupType.id);
  assert(
    !(await services.getBudgetPlan("2026-08", "2026-08-10")).lines.some((line) => line.id === cleanupBudget.id),
    "Deleting a custom Type should remove its budget lines."
  );
});

test("rolls back Excel-created records when transaction insertion fails", async () => {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Transactions");
  sheet.addRow([
    "Date",
    "Account",
    "Account Type",
    "Type",
    "Type Behavior",
    "SubType",
    "Method",
    "Amount",
    "Note"
  ]);
  sheet.addRow([
    "2026-07-15",
    "QA Atomic Import Bank",
    "Bank account",
    "Atomic Expense QA",
    "Expense",
    "Atomic SubType QA",
    "UPI",
    "50.00",
    "Must roll back"
  ]);

  const buffer = Buffer.from(await workbook.xlsx.writeBuffer());
  await assertRejects("invalid-batch import", async () =>
    await services.importTransactionsWorkbook(buffer, "missing-import-batch")
  );

  assert(
    !(await services.listAccounts()).some((account) => account.name === "QA Atomic Import Bank"),
    "A failed import should roll back its planned account."
  );
  assert(
    !(await services.listCategoryTypes()).some((type) => type.name === "Atomic Expense QA"),
    "A failed import should roll back its planned Type and SubType."
  );
});

test("builds week-, month- and year-on-year trend reports per Type", async () => {
  const suffix = Date.now().toString().slice(-5);
  const bank = await services.createAccount({
    name: `QA Trend Bank ${suffix}`,
    type: "bank",
    startingBalancePaise: 500_000_00
  });

  const now = new Date();
  const year = now.getFullYear();
  const currentMonth = `${year}-${String(now.getMonth() + 1).padStart(2, "0")}`;

  await services.createTransaction({
    date: `${year}-01-01`,
    accountId: bank.id,
    method: "upi",
    merchant: "Trend groceries Jan",
    typeId: await typeId("Expense"),
    subcategoryId: await subcategoryId("Expense", "Groceries"),
    amountPaise: 3_000_00,
    direction: "outflow",
    kind: "expense"
  });
  await services.createTransaction({
    date: `${currentMonth}-01`,
    accountId: bank.id,
    method: "upi",
    merchant: "Trend groceries now",
    typeId: await typeId("Expense"),
    subcategoryId: await subcategoryId("Expense", "Groceries"),
    amountPaise: 2_000_00,
    direction: "outflow",
    kind: "expense"
  });

  const lineOf = (report: Awaited<ReturnType<typeof services.getTrendReport>>, name: string) =>
    report.types.find((type) => type.name === name)?.amounts ?? report.periods.map(() => 0);

  // In January the two expenses share the one month there is.
  const january = now.getMonth() === 0;
  const monthly = await services.getTrendReport(bank.id, "month", { year });
  const spent = lineOf(monthly, "Expense");
  assert(spent.length === now.getMonth() + 1, "This year should span January through the current month.");
  assert(spent[0] === (january ? 5_000_00 : 3_000_00), "January should hold the January expense.");
  assert(spent[spent.length - 1] === (january ? 5_000_00 : 2_000_00), "The current month should hold this month's expense.");
  assert(spent.slice(1, -1).every((amount) => amount === 0), "Months without expenses should be zero.");

  const yearly = lineOf(await services.getTrendReport(bank.id, "year"), "Expense");
  assert(yearly[yearly.length - 1] === 5_000_00, "The current year should total both expenses.");
  assert(!monthly.types.some((type) => type.name === "Income"), "A Type with nothing recorded has no line.");

  // Week buckets are checked in a month that is wholly in the past, so the day the suite runs
  // cannot decide whether the 10th has happened yet.
  await services.createTransaction({
    date: "2019-06-10",
    accountId: bank.id,
    method: "upi",
    merchant: "Trend groceries week two",
    typeId: await typeId("Expense"),
    subcategoryId: await subcategoryId("Expense", "Groceries"),
    amountPaise: 2_000_00,
    direction: "outflow",
    kind: "expense"
  });

  const weekly = await services.getTrendReport(bank.id, "week", { month: "2019-06" });
  assert(weekly.periods.map((period) => period.label).join() === "1-7,8-14,15-21,22-28,29-30", "A month should split into weeks.");
  assert(weekly.periods[1].title === "8 to 14 June 2019", `A week says which month it is in: ${weekly.periods[1].title}`);
  assert(lineOf(weekly, "Expense").join() === "0,200000,0,0,0", "Only the second week holds the 10th's expense.");
});

test("last year can be seen month by month once it is over, and agrees with the report for it", async () => {
  const thisYear = Number(currentIsoDateForTests().slice(0, 4));
  const last = thisYear - 1;
  await withScratchPerson("trend-last-year", async () => {
    const bank = await services.createAccount({ name: "Everyday", type: "bank", startingBalancePaise: 5_00_000_00 });
    const pay = (date: string, subcategory: string, rupees: number) =>
      services.createTransaction({
        date,
        accountId: bank.id,
        method: "upi",
        merchant: "Shop",
        typeId: "type_expense",
        subcategoryId: subcategory,
        amountPaise: rupees * 100,
        direction: "outflow",
        kind: "expense"
      });
    await pay(`${last}-02-10`, "sub_groceries", 3_000);
    await pay(`${last}-02-11`, "sub_rent", 20_000);
    await pay(`${last}-12-31`, "sub_groceries", 4_500);
    await pay(`${last - 1}-12-31`, "sub_groceries", 999);
    await services.createTransaction({
      date: `${last}-02-01`,
      accountId: bank.id,
      method: "bank_transfer",
      merchant: "Employer",
      typeId: "type_income",
      subcategoryId: "sub_salary",
      amountPaise: 90_000_00,
      direction: "inflow",
      kind: "income"
    });

    const report = await services.getTrendReport(undefined, "month", { year: last });
    assert(report.periods.length === 12, `All twelve months of a year that is over: ${report.periods.length}`);
    assert(report.periods[0].title === `January ${last}` && report.periods[11].end === `${last}-12-31`, "January to December.");
    assert(report.periods.every((period) => !period.partial), "None of them is still going on.");
    assert(report.year === last && (await services.getBudgetTrendReport(undefined, "month", { year: last })).year === last, "Each says which year it is for.");
    assert((await services.getTrendReport(undefined, "month")).year === null, "The last twelve months are no one year.");
    const thisMonth = (await services.getTrendReport(undefined, "month")).periods[11];
    assert(thisMonth.partial === currentIsoDateForTests() < thisMonth.end, "This month is, until its last day.");
    assert(report.years.join() === [thisYear, last, last - 1].join(), `The years there are to choose from: ${report.years}`);

    const expense = report.types.find((type) => type.id === "type_expense");
    assert(expense?.amounts.join() === [0, 23_000_00, 0, 0, 0, 0, 0, 0, 0, 0, 0, 4_500_00].join(), `Each month on its own: ${expense?.amounts}`);
    const groceries = expense?.subcategories.find((item) => item.id === "sub_groceries");
    assert(groceries?.amounts[1] === 3_000_00 && groceries.amounts[11] === 4_500_00, "And each SubType, month by month.");

    const whole = await services.getMonthlyReport(undefined, `${last}-01`, `${last}-01-01`, `${last}-12-31`);
    for (const type of whole.types) {
      const line = report.types.find((item) => item.id === type.typeId);
      assert(line?.amounts.reduce((sum, amount) => sum + amount, 0) === type.amountPaise, `${type.name} adds up to the year's own figure.`);
    }

    const recent = await services.getTrendReport(undefined, "month");
    assert(recent.periods.length === 12, "With no year asked for, the twelve months up to now.");
    assert(recent.periods[11].start.slice(0, 7) === currentIsoDateForTests().slice(0, 7), "Ending with this one.");
    const future = await services.getTrendReport(undefined, "month", { year: thisYear + 1 });
    assert(future.periods[11].start === recent.periods[11].start, "A year still to come falls back to the same.");
  });
});

test("Trends draws the biggest lines, keeps their colours, and gathers up the rest", async () => {
  const trends = await import("../shared/trends.ts");
  const periods = ["Jan", "Feb"].map((label, index) => ({ label, title: label, start: "", end: "", partial: index === 1 }));
  const sub = (id: string, ...amounts: number[]) => ({ id, name: id, amounts });
  const report = {
    mode: "month" as const,
    years: [],
    periods,
    types: [
      { ...sub("type_expense", 700, 300), behavior: "expense", subcategories: [sub("a", 10, 0), sub("b", 90, 0), sub("c", 30, 0), sub("d", 0, 40), sub("e", 50, 0), sub("f", 60, 0), sub("g", 20, 5)] },
      { ...sub("type_income", 1_500, 0), behavior: "income", subcategories: [] },
      { ...sub("type_refund", 100, 0), behavior: "refund", subcategories: [] },
      { ...sub("type_investment", 200, 100), behavior: "investment", subcategories: [] }
    ]
  };
  const flow = trends.trendRows(report, trends.IN_AND_OUT);
  assert(flow.map((row) => `${row.id} ${row.amounts}`).join("; ") === "inflow 1600,0; outflow 900,400; saved 700,-400", `In, out and what was left: ${JSON.stringify(flow)}`);
  assert(trends.trendRows(report, trends.EVERY_TYPE)[0].id === "type_income", "Types come biggest first.");
  assert(trends.trendRows(report, "type_gone").length === 0, "A Type with nothing in the period has no lines.");

  const slots = new Map<string, number>();
  const lines = trends.chartLines(trends.trendRows(report, "type_expense"), slots);
  assert(lines.map((line) => line.id).join() === "b,f,e,d,c,other", `The five biggest, then the rest: ${lines.map((line) => line.id)}`);
  assert(lines[5].name === "2 others" && lines[5].amounts.join() === "30,5" && lines[5].slot === null, "The rest are one line, in no colour.");
  assert(new Set(lines.slice(0, 5).map((line) => line.slot)).size === 5, "No two lines share a colour.");

  /* Another year: d and e are gone, and a newcomer leads. */
  const next = trends.chartLines([sub("new", 500, 0), sub("c", 80, 0), sub("b", 70, 0), sub("f", 60, 0)], slots);
  const before = new Map(lines.map((line) => [line.id, line.slot]));
  assert(next.slice(1).every((line) => line.slot === before.get(line.id)), "A line that is still there keeps its colour.");
  assert(new Set(next.map((line) => line.slot)).size === 4, "And the newcomer takes a free one.");
  const types = trends.chartLines(trends.trendRows(report, trends.EVERY_TYPE), slots);
  assert(types.find((line) => line.id === "type_income")?.slot === trends.chartLines(flow, slots)[0].slot, "Income is one colour in both views.");

  assert(trends.axisTicks([500_00, 900_00])[0] === 0, "A chart starts at nought even when nothing on it is near it.");
  assert(trends.axisTicks([0, 92_400_00]).join() === [0, 25_000_00, 50_000_00, 75_000_00, 100_000_00].join(), `Round figures: ${trends.axisTicks([0, 92_400_00])}`);
  const below = trends.axisTicks([-4_000_00, 30_000_00]);
  assert(below.includes(0) && below[0] <= -4_000_00 && below[below.length - 1] >= 30_000_00, `Zero and both ends: ${below}`);
  assert(trends.axisTicks([0, 0]).every(Number.isFinite), "Nothing at all still has an axis.");
  assert(trends.average([100, 10], periods) === 100, "The month still going on is left out of the average.");
  assert(trends.average([100, 10], [periods[1], periods[1]]) === null, "With no month over yet there is no average.");
});

test("builds a budget-vs-actual trend for a SubType", async () => {
  const now = new Date();
  const year = now.getFullYear();
  const cur = `${year}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const bank = await services.createAccount({
    name: `QA Budget Trend Bank ${Date.now().toString().slice(-5)}`,
    type: "bank",
    startingBalancePaise: 5_00_000_00
  });
  const grocSub = await subcategoryId("Expense", "Groceries");

  await services.createBudgetLine({ month: cur, scopeType: "subcategory", scopeId: await grocSub, amountPaise: 5_000_00 });
  await services.createTransaction({
    date: `${cur}-01`,
    accountId: bank.id,
    method: "upi",
    merchant: "Groceries over budget",
    typeId: await typeId("Expense"),
    subcategoryId: await grocSub,
    amountPaise: 7_000_00,
    direction: "outflow",
    kind: "expense"
  });

  const lineOf = (report: Awaited<ReturnType<typeof services.getBudgetTrendReport>>) =>
    report.budgets.find((line) => line.id === `subcategory:${grocSub}`)!;
  const month = lineOf(await services.getBudgetTrendReport(bank.id, "month"));
  assert(month.actual[11] === 7_000_00, "Current month actual should reflect the grocery spend.");
  assert(month.budget[11] === 5_000_00, "Current month budget should reflect the set budget.");

  const week = lineOf(await services.getBudgetTrendReport(bank.id, "week", { month: cur }));
  assert(week.actual[0] === 7_000_00 && week.budget[0] === 5_000_00, "The first week's spending is held against the whole month's budget.");
});

test("a month's weeks use its budget up, so rent paid in one of them is not over", async () => {
  const month = `${Number(currentIsoDateForTests().slice(0, 4)) - 1}-06`;
  const trends = await import("../shared/trends.ts");
  await withScratchPerson("budget-weeks", async () => {
    const bank = await services.createAccount({ name: "Everyday", type: "bank", startingBalancePaise: 5_00_000_00 });
    for (const [day, subcategoryId, rupees] of [["02", "sub_rent", 20_000], ["03", "sub_groceries", 2_000], ["16", "sub_groceries", 3_500]] as const) {
      await services.createTransaction({
        date: `${month}-${day}`,
        accountId: bank.id,
        method: "upi",
        merchant: "Shop",
        typeId: "type_expense",
        subcategoryId,
        amountPaise: rupees * 100,
        direction: "outflow",
        kind: "expense"
      });
    }
    for (const [scopeId, rupees] of [["sub_rent", 20_000], ["sub_groceries", 5_000]] as const) {
      await services.createBudgetLine({ month, scopeType: "subcategory", scopeId, amountPaise: rupees * 100 });
    }
    const { budgets, periods } = await services.getBudgetTrendReport(undefined, "week", { month });
    const [, groceries, rent] = budgets;
    assert(periods.map((period) => period.label).join() === "7 Jun,14 Jun,21 Jun,28 Jun,30 Jun", `Each point is a day to have got to: ${periods.map((period) => period.label)}`);
    assert(periods.every((period) => period.start === `${month}-01`), "Its transactions are all those since the 1st.");
    assert(groceries.actual.join() === "200000,200000,550000,550000,550000", `Spending adds up through the month: ${groceries.actual}`);
    assert(groceries.budget.every((budget) => budget === 5_000_00), "Against the whole month's budget.");
    assert(trends.overBudget(rent, "week").paise === 0 && trends.budgetUsed(rent, "week") === trends.WHOLE_BUDGET, "All of the rent, and no more.");
    assert(trends.overBudget(groceries, "week").paise === 500_00 && trends.overBudget(groceries, "week").of === 1, "Over by where the month ended, counted once.");
    assert(trends.budgetUsed(groceries, "week", 0) === 40_00 && trends.budgetUsed(groceries, "week") === 110_00, "40% by the 7th, 110% in the end.");
  });
});

test("each budget has a line of its own, and those past the most a chart can hold share one", async () => {
  const trends = await import("../shared/trends.ts");
  const line = (id: string, budget: Array<number | null>, actual: Array<number | null>) => ({ id, name: id, budget, actual });
  const six = [line("all", [6], [6]), ...["a", "b", "c", "d", "e"].map((id) => line(id, [100], [100])), line("f", [100], [300])];
  const each = trends.eachBudget(six, "month");
  assert(each.map((item) => item.id).join("") === "fabcde", `Furthest over first, the total left out, one left over as itself: ${each.map((item) => item.id)}`);
  const drawn = trends.chartLines(each.map((item) => ({ ...item, amounts: [trends.budgetUsed(item, "month", 0)] })), new Map());
  assert(drawn[5].id === "e" && drawn[5].slot === null && drawn[5].amounts[0] === trends.WHOLE_BUDGET, "The sixth keeps its name, in grey.");

  const seven = trends.eachBudget([...six, line("g", [null], [null]), line("h", [300], [200])], "month");
  assert(seven.length === 6 && seven[5].name === "3 others", `Three gathered up: ${seven[5].name}`);
  assert(seven[5].budget[0] === 400 && seven[5].actual[0] === 300, "Together they are their sums, without the one that had no budget.");
  assert(trends.budgetUsed(seven[5], "month") === 75_00 && trends.budgetUsed(line("x", [null, 100], [null, 50]), "month", 0) === null, "A share of what was planned, and none where nothing was.");
});

test("budgets are set against the spending of the months that had one", async () => {
  const last = Number(currentIsoDateForTests().slice(0, 4)) - 1;
  const trends = await import("../shared/trends.ts");
  await withScratchPerson("budget-last-year", async () => {
    const bank = await services.createAccount({ name: "Everyday", type: "bank", startingBalancePaise: 5_00_000_00 });
    for (const [month, subcategoryId, rupees] of [["03", "sub_groceries", 6_000], ["04", "sub_groceries", 4_000], ["04", "sub_rent", 21_000], ["05", "sub_groceries", 9_000]] as const) {
      await services.createTransaction({
        date: `${last}-${month}-10`,
        accountId: bank.id,
        method: "upi",
        merchant: "Shop",
        typeId: "type_expense",
        subcategoryId,
        amountPaise: rupees * 100,
        direction: "outflow",
        kind: "expense"
      });
    }
    assert((await services.getBudgetTrendReport(undefined, "month", { year: last })).budgets.length === 0, "No budgets, no lines.");
    const plan = (month: string, scopeId: string, rupees: number) =>
      services.createBudgetLine({ month: `${last}-${month}`, scopeType: "subcategory", scopeId, amountPaise: rupees * 100 });
    await plan("03", "sub_groceries", 5_000);
    assert((await services.getBudgetTrendReport(undefined, "month", { year: last })).budgets.length === 1, "One budget needs no total beside it.");
    await plan("04", "sub_groceries", 5_000);
    await plan("04", "sub_rent", 20_000);

    const { budgets } = await services.getBudgetTrendReport(undefined, "month", { year: last });
    assert(budgets.map((line) => line.name).join() === "All budgets,Groceries,Rent", `Together first, then by name: ${budgets.map((line) => line.name)}`);
    const [all, groceries] = budgets;
    const marchToMay = (amounts: Array<number | null>) => amounts.slice(2, 5).map((amount) => (amount === null ? "-" : amount / 100)).join();
    assert(marchToMay(groceries.budget) === "5000,5000,-" && marchToMay(groceries.actual) === "6000,4000,-", "A month with no budget has nothing to compare, so the totals still add up.");
    assert(marchToMay(all.budget) === "5000,25000,-" && marchToMay(all.actual) === "6000,25000,-", "Together counts only what had a budget.");
    const over = trends.overBudget(groceries, "month");
    assert(over.periods === 1 && over.of === 2 && over.paise === 1_000_00, `Over in one month of two, by 1,000: ${JSON.stringify(over)}`);

    const byYear = await services.getBudgetTrendReport(undefined, "year");
    const year = byYear.periods.findIndex((period) => period.label === String(last));
    const grocYear = byYear.budgets.find((line) => line.name === "Groceries")!;
    assert(grocYear.budget[year] === 10_000_00 && grocYear.actual[year] === 10_000_00, "A year's budget is held against the months it covered, not May too.");

    const [thisYear, thisMonth] = currentIsoDateForTests().split("-").map(Number);
    for (const [ahead, rupees] of [[0, 20_000], [1, 30_000]] as const) {
      const month = new Date(Date.UTC(thisYear, thisMonth - 1 + ahead, 1)).toISOString().slice(0, 7);
      await services.createBudgetLine({ month, scopeType: "subcategory", scopeId: "sub_rent", amountPaise: rupees * 100 });
    }
    const rentYears = (await services.getBudgetTrendReport(undefined, "year")).budgets.find((line) => line.name === "Rent")!;
    assert(rentYears.budget.at(-1) === 20_000_00, `A budget set ahead waits for its month: ${rentYears.budget}`);
    await assertRejects("a budget on money coming in", () =>
      services.createBudgetLine({ month: `${last}-04`, scopeType: "subcategory", scopeId: "sub_salary", amountPaise: 1_000_00 })
    );
  });
});

test("stores the card utilization alert threshold with validation", async () => {
  assert(
    (await services.getSettings()).card_utilization_alert_percent === "30",
    "Card utilization alert should default to 30."
  );

  const updated = await services.updateAppSettings({ cardUtilizationAlertPercent: 45 });
  assert(updated.card_utilization_alert_percent === "45", "Threshold update should persist.");

  await assertRejects("threshold above 100", async () => await services.updateAppSettings({ cardUtilizationAlertPercent: 150 }));
  await assertRejects("threshold below 1", async () => await services.updateAppSettings({ cardUtilizationAlertPercent: 0 }));
  assert(
    (await services.getSettings()).card_utilization_alert_percent === "45",
    "Rejected updates should not change the stored threshold."
  );
});

test("tracks investment holdings with computed gain and validation", async () => {
  const stock = await services.createInvestment({
    type: "stocks",
    name: "QA Reliance",
    investedPaise: 1_00_000_00,
    // 12.5 shares at 10,800 a share: worth 1,35,000.
    unitPricePaise: 10_800_00,
    shares: 12.5,
    purchaseDate: "2026-03-15"
  });
  assert(stock.currentValuePaise === 1_35_000_00 && stock.valuedAtPrice, `A stock is worth its shares at its price: ${stock.currentValuePaise}`);
  assert(stock.gainPaise === 35_000_00, "Gain should be current minus invested.");
  assert(stock.gainPercent === 35, "Gain percent should be computed.");
  assert(stock.typeLabel === "Stocks", "Type label should resolve from metadata.");
  assert(stock.shares === 12.5, "Fractional shares should round-trip through create.");
  assert(stock.purchaseDate === "2026-03-15", "Purchase date should round-trip through create.");

  const mf = await services.createInvestment({
    type: "mutual_funds",
    name: "QA Flexicap",
    investedPaise: 2_00_000_00,
    currentValuePaise: 1_80_000_00,
    purchaseDate: "2026-01-05"
  });
  assert(mf.gainPaise === -20_000_00 && mf.gainPercent === -10, "Losses should be negative.");
  assert(mf.shares === null, "Shares should be optional for non-stock holdings.");
  assert(mf.purchaseDate === "2026-01-05", "Purchase date should round-trip for non-stocks.");

  // A fixed deposit pays its interest into a bank on a schedule, so it is described by one and
  // its gain is what it has actually credited rather than a figure anyone maintains.
  assert(state.bankId, "Bank should exist.");
  const fd = await services.createInvestment({
    type: "fd",
    name: "QA HDFC Fixed Deposit",
    investedPaise: 5_00_000_00,
    purchaseDate: firstOfMonthsAgoForTests(2),
    payoutFrequency: "monthly",
    payoutAmountPaise: 5_000_00,
    payoutDay: 1,
    payoutAccountId: state.bankId,
    payoutEndDate: fiveYearsOutForTests()
  });
  await runPayoutScheduleForTests(fd.id);
  assert(fd.type === "fd" && fd.typeLabel === "Fixed Deposit", "FD should be a valid investment type.");
  // The money is still with the bank and the interest is in an account, so what it is worth is
  // what went in. What it has paid is reported on its own, as interest earned.
  assert(fd.currentValuePaise === fd.investedPaise, `An FD should be worth what went into it, got ${fd.currentValuePaise}.`);
  assert(fd.gainPaise === 0, "An FD that pays its interest out has no gain in its value.");
  const fdAfter = (await services.listInvestments()).find((item) => item.id === fd.id);
  assert(fdAfter?.payoutCreditedPaise === 10_000_00, `Two credits of 5,000 should read as 10,000 earned, got ${fdAfter?.payoutCreditedPaise}.`);

  const updated = await services.updateInvestment(stock.id, { unitPricePaise: 7_200_00 });
  assert(updated.gainPaise === -10_000_00, "Updating the price should recompute the value and the gain.");
  assert(updated.shares === 12.5, "Untouched shares should persist across an update.");
  assert(updated.purchaseDate === "2026-03-15", "Untouched purchase date should persist across an update.");

  const reshared = await services.updateInvestment(stock.id, { shares: 20, purchaseDate: "2026-04-01" });
  assert(reshared.shares === 20 && reshared.purchaseDate === "2026-04-01", "Shares and date should be updatable.");
  assert(reshared.currentValuePaise === 20 * 7_200_00, `More shares at the same price are worth more: ${reshared.currentValuePaise}`);

  const list = await services.listInvestments();
  assert(list.length >= 2, "Investments should be listed.");
  assert(
    list.find((item) => item.id === stock.id)?.shares === 20,
    "Updated shares should be reflected in the list."
  );

  await assertRejects("unknown investment type", async () =>
    await services.createInvestment({ type: "crypto" as never, name: "X", investedPaise: 100, currentValuePaise: 200 })
  );

  await services.deleteInvestment(mf.id);
  assert(!(await services.listInvestments()).some((item) => item.id === mf.id), "Deleted investment should be gone.");
  await assertRejects("delete missing investment", async () => await services.deleteInvestment(mf.id));
});

test("builds a monthly payment-history grid and rejects unknown sources", async () => {
  assert(state.bankId, "Bank should exist.");
  const loan = await services.createLoan({
    name: "QA Payment History Loan",
    subcategoryId: await subcategoryId("Loan", "Personal"),
    principalAmountPaise: 12_000_000,
    startingOutstandingPaise: 12_000_000,
    startMonth: "2009-01",
    annualInterestRateBps: 1000,
    tenureMonths: 24,
    monthlyEmiPaise: 500_000
  });

  await services.createTransaction({
    date: "2009-03-10",
    accountId: state.bankId,
    method: "bank_transfer",
    merchant: "QA history EMI",
    typeId: await typeId("Loan"),
    subcategoryId: await subcategoryId("Loan", "Personal"),
    amountPaise: 500_000,
    direction: "outflow",
    kind: "emi",
    loanId: loan.id,
    loanPaymentType: "emi"
  });

  const history = await services.getPaymentHistory("loan", loan.id, 2009);
  assert(history.months.length === 12, "Payment history should always have 12 months.");
  assert(history.months[2] === true, "March (index 2) should be marked paid.");
  assert(
    history.months.filter((paid) => paid).length === 1,
    "Only the paid month should be true."
  );
  assert(history.year === 2009 && history.source === "loan", "History should echo its scope.");

  const otherYear = await services.getPaymentHistory("loan", loan.id, 2010);
  assert(
    otherYear.months.every((paid) => paid === false),
    "A year with no payments should be all false."
  );

  await assertRejects("invalid payment history source", async () =>
    await services.getPaymentHistory("stocks" as never, loan.id, 2009)
  );
});

test("scopes mutual-fund payment history to the linked holding only", async () => {
  assert(state.bankId, "Bank should exist.");
  const fundA = await services.createInvestment({
    type: "mutual_funds",
    name: "QA Fund Alpha",
    investedPaise: 5_000_00,
    currentValuePaise: 5_500_00
  });
  const fundB = await services.createInvestment({
    type: "mutual_funds",
    name: "QA Fund Beta",
    investedPaise: 3_000_00,
    currentValuePaise: 2_900_00
  });

  // A SIP into fund A during April 2011, explicitly linked to that holding.
  await services.createTransaction({
    date: "2011-04-12",
    accountId: state.bankId,
    method: "upi",
    merchant: "QA SIP Alpha",
    typeId: await typeId("Investment"),
    subcategoryId: await subcategoryId("Investment", "Mutual Funds"),
    amountPaise: 250_000,
    direction: "outflow",
    kind: "investment",
    investmentId: fundA.id
  });

  // A mutual-fund investment that is NOT linked to any holding must not tick anyone.
  await services.createTransaction({
    date: "2011-06-01",
    accountId: state.bankId,
    method: "upi",
    merchant: "QA unlinked MF",
    typeId: await typeId("Investment"),
    subcategoryId: await subcategoryId("Investment", "Mutual Funds"),
    amountPaise: 100_000,
    direction: "outflow",
    kind: "investment"
  });

  const alpha = await services.getPaymentHistory("mutual_fund", fundA.id, 2011);
  assert(alpha.months[3] === true, "April (index 3) should tick for the linked fund.");
  assert(
    alpha.months.filter((paid) => paid).length === 1,
    "Only the linked month should tick for fund A."
  );

  const beta = await services.getPaymentHistory("mutual_fund", fundB.id, 2011);
  assert(
    beta.months.every((paid) => paid === false),
    "A fund with no linked payments must show no ticks (not all funds)."
  );

  await assertRejects("mutual-fund link requires the Mutual Funds subtype", async () =>
    await services.createTransaction({
      date: "2011-04-15",
      accountId: state.bankId!,
      method: "upi",
      merchant: "QA wrong subtype",
      typeId: await typeId("Expense"),
      subcategoryId: await subcategoryId("Expense", "Groceries"),
      amountPaise: 50_000,
      direction: "outflow",
      kind: "expense",
      investmentId: fundA.id
    })
  );
});

test("tags expenses to a vacation, rolls them up by subtype, and double-counts", async () => {
  assert(state.bankId, "Bank should exist.");
  const trip = await services.createVacation({
    name: "QA Goa Trip",
    startDate: "2026-05-01",
    endDate: "2026-05-06",
    budgetPaise: 50_000_00
  });
  assert(trip.totalSpentPaise === 0 && trip.transactionCount === 0, "A new trip starts empty.");
  assert(trip.remainingPaise === 50_000_00, "Remaining should equal the budget when nothing is spent.");

  const grocSub = await subcategoryId("Expense", "Groceries");
  const travelSub = await subcategoryId("Expense", "Travel");
  const foodTxn = await services.createTransaction({
    date: "2026-05-02",
    accountId: state.bankId,
    method: "upi",
    merchant: "Goa food",
    typeId: await typeId("Expense"),
    subcategoryId: await grocSub,
    amountPaise: 20_000_00,
    direction: "outflow",
    kind: "expense",
    vacationId: trip.id
  });
  await services.createTransaction({
    date: "2026-05-03",
    accountId: state.bankId,
    method: "upi",
    merchant: "Goa cab",
    typeId: await typeId("Expense"),
    subcategoryId: await travelSub,
    amountPaise: 8_000_00,
    direction: "outflow",
    kind: "expense",
    vacationId: trip.id
  });

  const withSpend = (await services.listVacations(true)).find((item) => item.id === trip.id);
  assert(withSpend, "Trip should be listed.");
  assert(withSpend!.totalSpentPaise === 28_000_00, "Total should sum the tagged expenses.");
  assert(withSpend!.transactionCount === 2, "Both tagged expenses should be counted.");
  assert(withSpend!.remainingPaise === 22_000_00, "Remaining = budget minus spend.");
  const groc = withSpend!.breakdown.find((row) => row.subcategoryId === grocSub);
  const travel = withSpend!.breakdown.find((row) => row.subcategoryId === travelSub);
  assert(groc?.amountPaise === 20_000_00 && travel?.amountPaise === 8_000_00, "Breakdown groups by SubType.");

  // Double-counting: the tagged expense still shows in the normal monthly expense report.
  const report = await services.getMonthlyReport(undefined, "2026-05");
  const grocReport = report.categories.find((row) => row.subcategoryId === grocSub);
  assert(
    (grocReport?.amountPaise ?? 0) >= 20_000_00,
    "A vacation-tagged expense must also appear in normal expenses."
  );

  // Editing a transaction to drop the tag removes it from the trip only.
  await services.updateTransaction(foodTxn.transaction.id, { vacationId: "" });
  const afterUntag = (await services.listVacations(true)).find((item) => item.id === trip.id);
  assert(afterUntag!.totalSpentPaise === 8_000_00, "Untagging removes the expense from the trip total.");

  await assertRejects("non-expense tagged to a vacation", async () =>
    await services.createTransaction({
      date: "2026-05-04",
      accountId: state.bankId!,
      method: "bank_transfer",
      merchant: "Salary",
      typeId: await typeId("Income"),
      subcategoryId: await subcategoryId("Income", "Salary"),
      amountPaise: 1_00_000_00,
      direction: "inflow",
      kind: "income",
      vacationId: trip.id
    })
  );

  // Deleting the trip keeps the transactions as normal expenses.
  await services.deleteVacation(trip.id);
  assert(!(await services.listVacations(true)).some((item) => item.id === trip.id), "Deleted trip should be gone.");
  const afterDelete = await services.getMonthlyReport(undefined, "2026-05");
  assert(
    (afterDelete.categories.find((row) => row.subcategoryId === travelSub)?.amountPaise ?? 0) >= 8_000_00,
    "Deleting a trip must not delete its expenses."
  );
});

test("attributes a split vacation expense across its subtypes", async () => {
  assert(state.bankId, "Bank should exist.");
  const trip = await services.createVacation({ name: "QA Split Trip" });
  const grocSub = await subcategoryId("Expense", "Groceries");
  const diningSub = await subcategoryId("Expense", "Dining/Food");
  await services.createTransaction({
    date: "2026-06-02",
    accountId: state.bankId,
    method: "upi",
    merchant: "Goa combined bill",
    typeId: await typeId("Expense"),
    amountPaise: 10_000_00,
    direction: "outflow",
    kind: "expense",
    vacationId: trip.id,
    splits: [
      { subcategoryId: await grocSub, amountPaise: 6_000_00 },
      { subcategoryId: await diningSub, amountPaise: 4_000_00 }
    ]
  });

  const summary = (await services.listVacations(true)).find((item) => item.id === trip.id);
  assert(summary, "Split trip should be listed.");
  assert(summary!.totalSpentPaise === 10_000_00, "Trip total should be the full split amount.");
  assert(summary!.transactionCount === 1, "A split is a single tagged transaction.");
  const groc = summary!.breakdown.find((row) => row.subcategoryId === grocSub);
  const dining = summary!.breakdown.find((row) => row.subcategoryId === diningSub);
  assert(
    groc?.amountPaise === 6_000_00 && dining?.amountPaise === 4_000_00,
    "Each split amount should land on its own SubType, not 'Uncategorized'."
  );
  assert(
    summary!.breakdown.reduce((sum, row) => sum + row.amountPaise, 0) === summary!.totalSpentPaise,
    "The breakdown must sum to the trip total."
  );
  await services.deleteVacation(trip.id);
});

test("re-typing a vacation-tagged expense to a non-expense drops the tag without error", async () => {
  assert(state.bankId, "Bank should exist.");
  const trip = await services.createVacation({ name: "QA Retag Trip" });
  const txn = await services.createTransaction({
    date: "2026-07-02",
    accountId: state.bankId,
    method: "upi",
    merchant: "trip food",
    typeId: await typeId("Expense"),
    subcategoryId: await subcategoryId("Expense", "Groceries"),
    amountPaise: 5_000_00,
    direction: "outflow",
    kind: "expense",
    vacationId: trip.id
  });
  assert(
    (await services.listVacations(true)).find((item) => item.id === trip.id)!.totalSpentPaise === 5_000_00,
    "Tagged expense should count on the trip."
  );

  // Change the Type to Income WITHOUT clearing vacationId in the patch — the server must
  // drop the tag rather than reject the update with a validation error.
  await services.updateTransaction(txn.transaction.id, {
    typeId: await typeId("Income"),
    subcategoryId: await subcategoryId("Income", "Salary"),
    direction: "inflow",
    kind: "income"
  });
  assert(
    (await services.listVacations(true)).find((item) => item.id === trip.id)!.totalSpentPaise === 0,
    "The re-typed transaction should no longer be tagged to the trip."
  );
  await services.deleteVacation(trip.id);
});

test("computes net worth, asset allocation, cashflow and runway", async () => {
  const suffix = Date.now().toString().slice(-5);
  const bank = await services.createAccount({
    name: `QA Wealth Bank ${suffix}`,
    type: "bank",
    startingBalancePaise: 3_00_000_00
  });
  await services.createInvestment({
    type: "stocks",
    name: `QA Wealth Stock ${suffix}`,
    investedPaise: 1_00_000_00,
    shares: 10,
    unitPricePaise: 15_000_00
  });
  const wealthGold = await services.createInvestment({
    type: "gold",
    name: `QA Wealth Gold ${suffix}`,
    investedPaise: 50_000_00,
    shares: 10,
    purity: "22k",
    unitPricePaise: 6_000_00
  });
  assert(wealthGold.currentValuePaise === 60_000_00, `Ten grams at 6,000 a gram: ${wealthGold.currentValuePaise}`);
  await services.createInvestment({
    type: "fd",
    name: `QA Wealth FD ${suffix}`,
    investedPaise: 2_00_000_00,
    purchaseDate: currentIsoDateForTests(),
    payoutFrequency: "monthly",
    payoutAmountPaise: 1_000_00,
    payoutDay: 1,
    payoutAccountId: bank.id,
    payoutEndDate: fiveYearsOutForTests()
  });

  const before = await services.getWealthSummary();
  /*
   * Net worth = liquid + restricted + investments − liabilities (no loans/cards here).
   *
   * This asserted `liquid + investments − liabilities` until a food card's balance stopped
   * being counted as liquid. It is still the household's money and still part of what they are
   * worth, so it moved into its own term rather than out of the total -- and this identity has
   * to name it, or it would pass only while nobody owns a food card.
   */
  assert(
    before.netWorth.netWorthPaise ===
      before.netWorth.liquidPaise +
        before.netWorth.restrictedPaise +
        before.netWorth.investmentsPaise -
        before.netWorth.liabilitiesPaise,
    "Net worth must equal liquid + restricted + investments − liabilities."
  );
  assert(before.netWorth.investmentsPaise >= 2_10_000_00, "Investments should include both holdings' current value.");
  const equity = before.allocation.find((segment) => segment.key === "equity");
  const gold = before.allocation.find((segment) => segment.key === "gold");
  const fd = before.allocation.find((segment) => segment.key === "fd");
  assert(equity && equity.valuePaise >= 1_50_000_00, "Equity allocation should include the stock's current value.");
  assert(gold && gold.valuePaise === 60_000_00, "Gold allocation should equal the gold holding value.");
  assert(fd && fd.valuePaise >= 2_00_000_00, "Fixed deposits must appear in the asset allocation.");
  // Every investment type must land in some allocation bucket — the non-cash segments
  // should sum to the total invested value, so no holding is silently dropped.
  const nonCashAllocation = before.allocation
    .filter((segment) => segment.key !== "cash")
    .reduce((sum, segment) => sum + segment.valuePaise, 0);
  assert(
    nonCashAllocation === before.netWorth.investmentsPaise,
    "Allocation segments must cover every investment type (sum equals total investments)."
  );

  // Snapshot persisted and reflected in history for the current month.
  assert(before.history.length >= 1, "A net-worth snapshot should be recorded for the current month.");
  assert(
    before.history[before.history.length - 1].netWorthPaise === before.netWorth.netWorthPaise,
    "The latest history point should equal the live net worth."
  );

  assert(
    before.cashflow.incomePaise > 0
      ? typeof before.cashflow.savingsRatePercent === "number"
      : before.cashflow.savingsRatePercent === null,
    "Savings rate should be a number when there is inflow, and undefined when there is none."
  );
  assert(before.runwayMonths === null || before.runwayMonths >= 0, "Runway should be null or non-negative.");
});

test("self transfers move money between accounts without counting as outflow", async () => {
  const suffix = Date.now().toString().slice(-5);
  const source = await services.createAccount({
    name: `QA Self Source ${suffix}`,
    type: "bank",
    startingBalancePaise: 50_000_00
  });
  const target = await services.createAccount({
    name: `QA Self Target ${suffix}`,
    type: "bank",
    startingBalancePaise: 10_000_00
  });
  const card = await services.createAccount({
    name: `QA Self Card ${suffix}`,
    type: "credit_card",
    startingBalancePaise: 0,
    creditLimitPaise: 1_00_000_00
  });

  const before = await services.getMonthlyReport(undefined, "2026-09");

  await services.createTransaction({
    date: "2026-09-10",
    accountId: source.id,
    method: "bank_transfer",
    typeId: await typeId("Transfer"),
    subcategoryId: SELF_TRANSFER_SUBCATEGORY_ID,
    amountPaise: 15_000_00,
    direction: "outflow",
    kind: "transfer",
    transferAccountId: target.id
  });

  const accounts = await services.listAccounts();
  const sourceAfter = accounts.find((account) => account.id === source.id);
  const targetAfter = accounts.find((account) => account.id === target.id);
  assert(sourceAfter?.balancePaise === 35_000_00, "The source balance should drop by the transferred amount.");
  assert(targetAfter?.balancePaise === 25_000_00, "The target balance should rise by the transferred amount.");

  const after = await services.getMonthlyReport(undefined, "2026-09");
  assert(
    after.totalOutflowPaise === before.totalOutflowPaise,
    "A self transfer must not change the report outflow."
  );
  assert(
    after.totalSpendingPaise === before.totalSpendingPaise,
    "A self transfer must not change tracked spending."
  );
  assert(
    !after.types.some((type) => type.subcategories.some((sub) => sub.subcategoryId === SELF_TRANSFER_SUBCATEGORY_ID)),
    "Self transfers must not appear as a report line."
  );

  await assertRejects("Self transfer without a destination", async () =>
    await services.createTransaction({
      date: "2026-09-11",
      accountId: source.id,
      method: "bank_transfer",
      typeId: await typeId("Transfer"),
      subcategoryId: SELF_TRANSFER_SUBCATEGORY_ID,
      amountPaise: 1_000_00,
      direction: "outflow",
      kind: "transfer"
    })
  );

  await assertRejects("Self transfer into the same account", async () =>
    await services.createTransaction({
      date: "2026-09-11",
      accountId: source.id,
      method: "bank_transfer",
      typeId: await typeId("Transfer"),
      subcategoryId: SELF_TRANSFER_SUBCATEGORY_ID,
      amountPaise: 1_000_00,
      direction: "outflow",
      kind: "transfer",
      transferAccountId: source.id
    })
  );

  await assertRejects("Self transfer into a credit card", async () =>
    await services.createTransaction({
      date: "2026-09-11",
      accountId: source.id,
      method: "bank_transfer",
      typeId: await typeId("Transfer"),
      subcategoryId: SELF_TRANSFER_SUBCATEGORY_ID,
      amountPaise: 1_000_00,
      direction: "outflow",
      kind: "transfer",
      transferAccountId: card.id
    })
  );
});

test("credit-card payments settle a balance and never count as outflow", async () => {
  const suffix = Date.now().toString().slice(-5);
  const bank = await services.createAccount({
    name: `QA Card Bank ${suffix}`,
    type: "bank",
    startingBalancePaise: 1_00_000_00
  });
  const card = await services.createAccount({
    name: `QA Card ${suffix}`,
    type: "credit_card",
    startingBalancePaise: 0,
    creditLimitPaise: 1_00_000_00
  });

  // Charge the card — this is the real spending and must be counted once.
  await services.createTransaction({
    date: "2026-09-12",
    accountId: card.id,
    method: "credit_card",
    typeId: await typeId("Expense"),
    subcategoryId: await subcategoryId("Expense", "Groceries"),
    amountPaise: 5_000_00,
    direction: "outflow",
    kind: "expense"
  });

  const beforePayment = await services.getMonthlyReport(undefined, "2026-09");

  // Paying the card bill only moves money to settle that charge.
  await services.createTransaction({
    date: "2026-09-13",
    accountId: bank.id,
    method: "bank_transfer",
    typeId: await typeId("Credit Card Payment"),
    amountPaise: 5_000_00,
    direction: "outflow",
    kind: "card_payment",
    transferAccountId: card.id
  });

  const afterPayment = await services.getMonthlyReport(undefined, "2026-09");
  assert(
    afterPayment.totalOutflowPaise === beforePayment.totalOutflowPaise,
    "A card payment must not add to outflow — the charge was already counted."
  );
  assert(
    !afterPayment.types.some((type) => type.behavior === "card_payment"),
    "Card payments must not appear as a report line."
  );

  // Balances still move: the bank pays out and the card balance clears.
  const accounts = await services.listAccounts();
  assert(
    accounts.find((account) => account.id === bank.id)?.balancePaise === 95_000_00,
    "The paying bank account should drop by the payment."
  );
  assert(
    accounts.find((account) => account.id === card.id)?.outstandingPaise === 0,
    "The card outstanding should be cleared by the payment."
  );
});

test("overview cashflow inflow matches the reports inflow rule (income + refund)", async () => {
  const suffix = Date.now().toString().slice(-5);
  const bank = await services.createAccount({
    name: `QA Inflow Bank ${suffix}`,
    type: "bank",
    startingBalancePaise: 10_000_00
  });
  const refundType = await services.createCategoryType({
    name: `QA Cashback ${suffix}`,
    behavior: "refund",
    icon: "rotate-ccw",
    color: "#059669"
  });
  const refundSub = await services.createSubcategory({
    typeId: refundType.id,
    name: `QA Cashback Sub ${suffix}`,
    icon: "rotate-ccw",
    color: "#059669"
  });

  // A standalone refund (not linked to an original expense) is money coming in.
  await services.createTransaction({
    date: "2026-09-14",
    accountId: bank.id,
    method: "bank_transfer",
    typeId: refundType.id,
    subcategoryId: refundSub.id,
    amountPaise: 2_000_00,
    direction: "inflow",
    kind: "refund"
  });

  const report = await services.getMonthlyReport(undefined, "2026-09");
  const reportsInflow = report.types
    .filter((type) => INFLOW_BEHAVIORS.has(type.behavior))
    .reduce((sum, type) => sum + type.amountPaise, 0);

  assert(
    report.totalInflowPaise === reportsInflow,
    "The report's inflow total must equal the sum of its inflow-behaviour types."
  );
  assert(
    report.totalInflowPaise >= 2_000_00,
    "A standalone refund must count towards inflow."
  );
  assert(
    report.totalInflowPaise !== report.incomePaise,
    "Inflow includes refunds, so it should differ from the income-only figure here."
  );
});

test("search totals sum every matching transaction, not just the loaded page", async () => {
  const suffix = Date.now().toString().slice(-5);
  const bank = await services.createAccount({
    name: `QA Totals Bank ${suffix}`,
    type: "bank",
    startingBalancePaise: 1_00_000_00
  });
  const keyword = `Bakery${suffix}`;
  for (const amount of [120_00, 245_50, 80_00]) {
    await services.createTransaction({
      date: "2026-09-15",
      accountId: bank.id,
      method: "upi",
      merchant: `${keyword} Brown`,
      typeId: await typeId("Expense"),
      subcategoryId: await subcategoryId("Expense", "Groceries"),
      amountPaise: amount,
      direction: "outflow",
      kind: "expense"
    });
  }
  // A refund from the same shop is money coming back, not spending.
  const refundType = await services.createCategoryType({
    name: `QA Totals Refund ${suffix}`,
    behavior: "refund",
    icon: "rotate-ccw",
    color: "#059669"
  });
  const refundSub = await services.createSubcategory({
    typeId: refundType.id,
    name: `QA Totals Refund Sub ${suffix}`,
    icon: "rotate-ccw",
    color: "#059669"
  });
  await services.createTransaction({
    date: "2026-09-16",
    accountId: bank.id,
    method: "upi",
    merchant: `${keyword} refund`,
    typeId: refundType.id,
    subcategoryId: refundSub.id,
    amountPaise: 50_00,
    direction: "inflow",
    kind: "refund"
  });
  // Unrelated noise that must not be counted.
  await services.createTransaction({
    date: "2026-09-16",
    accountId: bank.id,
    method: "upi",
    merchant: `Chemist ${suffix}`,
    typeId: await typeId("Expense"),
    subcategoryId: await subcategoryId("Expense", "Health"),
    amountPaise: 999_00,
    direction: "outflow",
    kind: "expense"
  });

  const totals = await services.summarizeTransactions({ search: keyword });
  assert(totals.count === 4, "All four bakery rows should match the search.");
  assert(totals.outflowPaise === 445_50, "Money out should sum the three purchases (120 + 245.50 + 80).");
  assert(totals.inflowPaise === 50_00, "Money in should hold the refund.");

  // Totals must not depend on paging: a one-row page still reports the full sum.
  const onePage = await services.listTransactions({ search: keyword, limit: 1 });
  assert(onePage.length === 1, "The list itself is paged.");
  assert((await services.summarizeTransactions({ search: keyword })).count === 4, "Totals ignore paging.");
});

test("search matches SubType names and amounts, and export honours the same filters", async () => {
  const suffix = Date.now().toString().slice(-5);
  const bank = await services.createAccount({
    name: `QA Smart Search ${suffix}`,
    type: "bank",
    startingBalancePaise: 1_00_000_00
  });
  const merchant = `Corner${suffix}`;
  await services.createTransaction({
    date: "2025-03-04",
    accountId: bank.id,
    method: "upi",
    merchant,
    typeId: await typeId("Expense"),
    subcategoryId: await subcategoryId("Expense", "Movies"),
    amountPaise: 12_345_67,
    direction: "outflow",
    kind: "expense"
  });

  // A figure copied off a statement, with the rupee sign and grouping commas, still matches.
  const byAmount = await services.listTransactions({ search: "₹12,345.67", from: "2025-03-01", to: "2025-03-31" });
  assert(byAmount.some((row) => row.merchant === merchant), "Searching an exact amount should find the transaction.");

  // The SubType name matches even though it isn't in the merchant or note.
  const bySubType = await services.listTransactions({ search: "movies", from: "2025-03-01", to: "2025-03-31" });
  assert(bySubType.some((row) => row.merchant === merchant), "Searching a SubType name should find the transaction.");

  const csv = await services.exportTransactionsCsv({ search: merchant });
  const dataRows = csv.trim().split("\n").slice(1);
  assert(dataRows.length === 1, "A filtered export should hold only the matching rows.");
  assert(dataRows[0].includes(merchant), "The exported row should be the one that matched.");
});

test("upcoming payments list AutoPay and EMIs due soon, skipping months already paid", async () => {
  assert(state.bankId, "Bank should exist.");
  const suffix = Date.now().toString().slice(-5);
  const subscription = await services.createAutopaySubscription({
    name: `QA Upcoming Stream ${suffix}`,
    amountPaise: 649_00,
    startDate: "2007-01-15",
    // The whole scenario is read as of a date in 2007, but whether a subscription has expired is
    // judged against today, so it needs to run long enough to still be going.
    endDate: "2057-01-15",
    cadence: "monthly"
  });
  const loan = await services.createLoan({
    name: `QA Upcoming Loan ${suffix}`,
    subcategoryId: await subcategoryId("Loan", "Vehicle"),
    principalAmountPaise: 5_00_000_00,
    startingOutstandingPaise: 5_00_000_00,
    startMonth: "2007-01",
    annualInterestRateBps: 900,
    tenureMonths: 60,
    monthlyEmiPaise: 11_000_00
  });
  await services.createTransaction({
    date: "2007-02-20",
    accountId: state.bankId,
    method: "bank_transfer",
    typeId: await typeId("Loan"),
    subcategoryId: await subcategoryId("Loan", "Vehicle"),
    amountPaise: 11_000_00,
    direction: "outflow",
    kind: "emi",
    loanId: loan.id,
    loanPaymentType: "emi"
  });

  const upcoming = await services.getUpcomingPayments(14, "2007-03-10");
  const stream = upcoming.items.find((item) => item.id === subscription.id);
  const emi = upcoming.items.find((item) => item.id === loan.id);
  assert(stream?.dueDate === "2007-03-15" && stream.daysAway === 5, "AutoPay should be due on its billing day.");
  assert(emi?.dueDate === "2007-03-20" && emi.daysAway === 10, "The EMI should follow the last EMI's day.");
  assert(
    upcoming.totalPaise === upcoming.items.reduce((sum, item) => sum + item.amountPaise, 0),
    "The total should add up the listed payments."
  );

  // Paying this month's AutoPay settles it; next month's charge is outside the 14-day window.
  await services.createTransaction({
    date: "2007-03-05",
    accountId: state.bankId,
    method: "upi",
    typeId: await typeId("Expense"),
    subcategoryId: await subcategoryId("Expense", "AutoPay"),
    amountPaise: 649_00,
    direction: "outflow",
    kind: "expense",
    subscriptionId: subscription.id
  });
  const afterPaying = await services.getUpcomingPayments(14, "2007-03-10");
  assert(
    !afterPaying.items.some((item) => item.id === subscription.id),
    "A month that already has its AutoPay payment must not show it as due."
  );
});

test("the budget plan reports last month's spend per category", async () => {
  const suffix = Date.now().toString().slice(-5);
  const bank = await services.createAccount({ name: `QA Budget Bank ${suffix}`, type: "bank", startingBalancePaise: 5_00_000_00 });
  const spend = async (date: string, amountPaise: number, subcategory: string) =>
    await services.createTransaction({
      date,
      accountId: bank.id,
      method: "upi",
      merchant: "QA budget spend",
      typeId: await typeId("Expense"),
      subcategoryId: await subcategoryId("Expense", subcategory),
      amountPaise,
      direction: "outflow",
      kind: "expense"
    });

  // Two months of groceries, one month of dining.
  spend("2008-01-06", 4_000_00, "Groceries");
  await spend("2008-01-20", 2_500_00, "Groceries");
  await spend("2008-01-11", 1_200_00, "Dining/Food");
  await spend("2008-02-04", 900_00, "Groceries");

  const groceries = await subcategoryId("Expense", "Groceries");
  await services.createBudgetLine({ month: "2008-02", scopeType: "subcategory", scopeId: await groceries, amountPaise: 7_000_00 });

  const plan = await services.getBudgetPlan("2008-02", "2008-02-10");
  assert(plan.previousMonth === "2008-01", `The plan should name the previous month, got ${plan.previousMonth}.`);
  const line = plan.lines.find((item) => item.scopeId === groceries);
  assert(line, "The groceries line should be planned.");
  assert(
    line.previousActualPaise === 6_500_00,
    `Groceries cost 6,500 last month, the plan says ${line.previousActualPaise}.`
  );
  assert(line.actualPaise === 900_00, `This month's spend should stay separate, got ${line.actualPaise}.`);

  // A category with no plan yet still carries last month's figure, which is the point of the feature.
  const subcategoryId1 = await subcategoryId("Expense", "Dining/Food");
  const dining = plan.availableScopes.find((scope) => scope.scopeId === subcategoryId1);
  assert(dining, "Dining should be offered as a scope to plan.");
  assert(
    dining.previousActualPaise === 1_200_00,
    `Dining cost 1,200 last month, the plan says ${dining.previousActualPaise}.`
  );
  const subcategoryId2 = await subcategoryId("Expense", "Health");
  const untouched = plan.availableScopes.find((scope) => scope.scopeId === subcategoryId2);
  assert(untouched?.previousActualPaise === 0, "A category with no spend last month should report zero.");
});

test("the account editor payload saves a card's due day", async () => {
  const suffix = Date.now().toString().slice(-5);
  const card = await services.createAccount({
    name: `QA Editor Card ${suffix}`,
    type: "credit_card",
    startingBalancePaise: 2_000_00,
    creditLimitPaise: 1_00_000_00
  });
  await services.createTransaction({
    date: "2007-04-02",
    accountId: card.id,
    method: "credit_card",
    merchant: "QA editor spend",
    typeId: await typeId("Expense"),
    subcategoryId: await subcategoryId("Expense", "Shopping"),
    amountPaise: 3_000_00,
    direction: "outflow",
    kind: "expense"
  });

  // Exactly what the inline editor sends: every field at once, including the due day.
  await services.updateAccount(card.id, {
    name: `QA Editor Card ${suffix}`,
    startingBalancePaise: 2_000_00,
    creditLimitPaise: 1_00_000_00,
    paymentDueDay: 21
  });
  const saved = (await services.listAccounts()).find((item) => item.id === card.id);
  assert(saved?.paymentDueDay === 21, `The editor should store the due day, got ${saved?.paymentDueDay}.`);
  assert(saved.outstandingPaise === 5_000_00, `Saving the editor must not disturb the balance, got ${saved.outstandingPaise}.`);

  const due = (await services.getUpcomingPayments(14, "2007-04-15")).items.find((item) => item.id === card.id);
  assert(due?.dueDate === "2007-04-21", `The saved day should drive the reminder, got ${due?.dueDate}.`);

  // Editing again without mentioning the day keeps it; clearing it explicitly removes the reminder.
  await services.updateAccount(card.id, { name: `QA Editor Card ${suffix} renamed` });
  assert((await services.listAccounts()).find((item) => item.id === card.id)?.paymentDueDay === 21, "An unrelated edit must keep the day.");
  await services.updateAccount(card.id, { paymentDueDay: null });
  assert((await services.listAccounts()).find((item) => item.id === card.id)?.paymentDueDay === null, "Clearing the day should be possible from the editor.");
  assert(
    !(await services.getUpcomingPayments(14, "2007-04-15")).items.some((item) => item.id === card.id),
    "A card with no due day must not be listed."
  );
});

test("the upcoming window can be narrowed to seven days", async () => {
  const suffix = Date.now().toString().slice(-5);
  const near = await services.createLoan({
    name: `QA Week Loan ${suffix}`,
    subcategoryId: await subcategoryId("Loan", "Personal"),
    principalAmountPaise: 1_00_000_00,
    startingOutstandingPaise: 1_00_000_00,
    startMonth: "2007-01",
    annualInterestRateBps: 900,
    tenureMonths: 24,
    monthlyEmiPaise: 5_000_00,
    emiDueDay: 14
  });
  const far = await services.createLoan({
    name: `QA Fortnight Loan ${suffix}`,
    subcategoryId: await subcategoryId("Loan", "Personal"),
    principalAmountPaise: 1_00_000_00,
    startingOutstandingPaise: 1_00_000_00,
    startMonth: "2007-01",
    annualInterestRateBps: 900,
    tenureMonths: 24,
    monthlyEmiPaise: 4_000_00,
    emiDueDay: 20
  });

  // Ten days out: inside a fortnight, outside a week.
  const week = await services.getUpcomingPayments(7, "2007-05-10");
  assert(week.windowDays === 7, `The window should be reported as 7, got ${week.windowDays}.`);
  const inWeek = week.items.find((item) => item.id === near.id);
  assert(inWeek?.dueDate === "2007-05-14" && inWeek.daysAway === 4, `The near EMI should be listed, got ${inWeek?.dueDate}.`);
  assert(!week.items.some((item) => item.id === far.id), "An EMI 10 days away must not appear in a 7-day window.");
  assert(
    week.totalPaise === week.items.reduce((sum, item) => sum + item.amountPaise, 0),
    "The total should add up only the listed payments."
  );

  // The same data over a fortnight still shows both, so only the window changed.
  const fortnight = await services.getUpcomingPayments(14, "2007-05-10");
  assert(
    fortnight.items.some((item) => item.id === near.id) && fortnight.items.some((item) => item.id === far.id),
    "Both EMIs should still be listed over 14 days."
  );
});

test("a loan reminds from its EMI due day", async () => {
  const suffix = Date.now().toString().slice(-5);
  const loan = await services.createLoan({
    name: `QA Due Day Loan ${suffix}`,
    subcategoryId: await subcategoryId("Loan", "Vehicle"),
    principalAmountPaise: 5_00_000_00,
    startingOutstandingPaise: 5_00_000_00,
    startMonth: "2007-01",
    annualInterestRateBps: 900,
    tenureMonths: 60,
    monthlyEmiPaise: 11_000_00,
    emiDueDay: 12
  });
  assert((await services.listLoans(true)).find((item) => item.id === loan.id)?.emiDueDay === 12, "The EMI due day should be stored.");

  // No EMI has ever been recorded, so before this change the loan could not remind at all.
  const soon = (await services.getUpcomingPayments(14, "2007-03-05")).items.find((item) => item.id === loan.id);
  assert(soon?.dueDate === "2007-03-12" && soon.daysAway === 7, `The EMI should be due on the 12th, got ${soon?.dueDate}.`);
  assert(soon.kind === "loan" && soon.amountPaise === 11_000_00, "The reminder should carry the EMI amount.");

  // Outside the window it stays quiet, and a short month clamps to its last day.
  assert(
    !(await services.getUpcomingPayments(3, "2007-03-05")).items.some((item) => item.id === loan.id),
    "A due day beyond the window must not be listed."
  );
  const endOfMonth = await services.createLoan({
    name: `QA Month End Loan ${suffix}`,
    subcategoryId: await subcategoryId("Loan", "Vehicle"),
    principalAmountPaise: 1_00_000_00,
    startingOutstandingPaise: 1_00_000_00,
    startMonth: "2007-01",
    annualInterestRateBps: 900,
    tenureMonths: 24,
    monthlyEmiPaise: 5_000_00,
    emiDueDay: 31
  });
  const clamped = (await services.getUpcomingPayments(14, "2007-02-20")).items.find((item) => item.id === endOfMonth.id);
  assert(clamped?.dueDate === "2007-02-28", `A 31st due day should fall on the last day of February, got ${clamped?.dueDate}.`);

  // Recording the month's EMI settles it.
  await services.createTransaction({
    date: "2007-03-12",
    accountId: state.bankId!,
    method: "bank_transfer",
    typeId: await typeId("Loan"),
    subcategoryId: await subcategoryId("Loan", "Vehicle"),
    amountPaise: 11_000_00,
    direction: "outflow",
    kind: "emi",
    loanId: loan.id,
    loanPaymentType: "emi"
  });
  assert(
    !(await services.getUpcomingPayments(14, "2007-03-05")).items.some((item) => item.id === loan.id),
    "A month whose EMI is recorded must not still be listed as due."
  );

  let rejected = false;
  try {
    await services.createLoan({
      name: `QA Bad Due Day ${suffix}`,
      subcategoryId: await subcategoryId("Loan", "Vehicle"),
      principalAmountPaise: 1_00_000_00,
      startingOutstandingPaise: 1_00_000_00,
      startMonth: "2007-01",
      annualInterestRateBps: 900,
      tenureMonths: 24,
      monthlyEmiPaise: 5_000_00,
      emiDueDay: 32
    });
  } catch {
    rejected = true;
  }
  assert(rejected, "A due day outside 1-31 should be rejected.");
});

test("a credit card reminds from its payment due day", async () => {
  const suffix = Date.now().toString().slice(-5);
  const card = await services.createAccount({
    name: `QA Due Card ${suffix}`,
    type: "credit_card",
    startingBalancePaise: 0,
    creditLimitPaise: 2_00_000_00,
    paymentDueDay: 18
  });
  assert((await services.listAccounts()).find((item) => item.id === card.id)?.paymentDueDay === 18, "The payment due day should be stored.");

  // Nothing owed yet, so nothing is due.
  assert(
    !(await services.getUpcomingPayments(14, "2007-03-10")).items.some((item) => item.id === card.id),
    "A card with no outstanding balance must not be listed."
  );

  await services.createTransaction({
    date: "2007-03-02",
    accountId: card.id,
    method: "credit_card",
    merchant: "QA card spend",
    typeId: await typeId("Expense"),
    subcategoryId: await subcategoryId("Expense", "Shopping"),
    amountPaise: 7_500_00,
    direction: "outflow",
    kind: "expense"
  });
  const due = (await services.getUpcomingPayments(14, "2007-03-10")).items.find((item) => item.id === card.id);
  assert(due?.kind === "card", "A card bill should be its own kind of reminder.");
  assert(due.dueDate === "2007-03-18" && due.daysAway === 8, `The card should be due on the 18th, got ${due.dueDate}.`);
  assert(due.amountPaise === 7_500_00, `The reminder should carry what is owed, got ${due.amountPaise}.`);

  // Paying the bill settles this month.
  await services.createTransaction({
    date: "2007-03-15",
    accountId: state.bankId!,
    method: "bank_transfer",
    merchant: "QA card bill",
    typeId: await typeId("Credit Card Payment"),
    transferAccountId: card.id,
    amountPaise: 7_500_00,
    direction: "outflow",
    kind: "card_payment"
  });
  assert(
    !(await services.getUpcomingPayments(14, "2007-03-10")).items.some((item) => item.id === card.id),
    "A card paid this month must not still be listed as due."
  );
});

test("due days are optional and survive unrelated edits", async () => {
  const suffix = Date.now().toString().slice(-5);
  const loan = await services.createLoan({
    name: `QA No Due Day ${suffix}`,
    subcategoryId: await subcategoryId("Loan", "Personal"),
    principalAmountPaise: 1_00_000_00,
    startingOutstandingPaise: 1_00_000_00,
    startMonth: "2007-01",
    annualInterestRateBps: 900,
    tenureMonths: 24,
    monthlyEmiPaise: 5_000_00
  });
  assert((await services.listLoans(true)).find((item) => item.id === loan.id)?.emiDueDay === null, "A loan without a due day should store none.");
  assert(
    !(await services.getUpcomingPayments(14, "2007-03-10")).items.some((item) => item.id === loan.id),
    "A loan with no due day and no recorded EMI stays quiet, as before."
  );

  // Renaming must not wipe a due day that was set earlier.
  await services.updateLoan(loan.id, { emiDueDay: 9 });
  await services.updateLoan(loan.id, { name: `QA Renamed Loan ${suffix}` });
  assert((await services.listLoans(true)).find((item) => item.id === loan.id)?.emiDueDay === 9, "An unrelated loan edit must keep the due day.");
  await services.updateLoan(loan.id, { emiDueDay: null });
  assert((await services.listLoans(true)).find((item) => item.id === loan.id)?.emiDueDay === null, "Clearing the due day should be possible.");

  const card = await services.createAccount({
    name: `QA Plain Card ${suffix}`,
    type: "credit_card",
    startingBalancePaise: 5_000_00,
    creditLimitPaise: 1_00_000_00
  });
  assert((await services.listAccounts()).find((item) => item.id === card.id)?.paymentDueDay === null, "A card without a due day should store none.");
  await services.updateAccount(card.id, { paymentDueDay: 5 });
  await services.updateAccount(card.id, { name: `QA Renamed Card ${suffix}` });
  assert((await services.listAccounts()).find((item) => item.id === card.id)?.paymentDueDay === 5, "An unrelated card edit must keep the due day.");
});

test("the overview compares a past month against the whole previous month", async () => {
  const suffix = Date.now().toString().slice(-5);
  const bank = await services.createAccount({
    name: `QA Compare Bank ${suffix}`,
    type: "bank",
    startingBalancePaise: 1_00_000_00
  });
  for (const [date, amount] of [
    ["2025-05-28", 3_000_00],
    ["2025-06-10", 4_500_00]
  ] as const) {
    await services.createTransaction({
      date,
      accountId: bank.id,
      method: "upi",
      typeId: await typeId("Expense"),
      subcategoryId: await subcategoryId("Expense", "Groceries"),
      amountPaise: amount,
      direction: "outflow",
      kind: "expense"
    });
  }
  const june = await services.getOverview(bank.id, "2025-06");
  assert(june.comparison.month === "2025-05", "June should compare against May.");
  assert(!june.comparison.partial && june.comparison.throughDay === 31, "A finished month compares with all of May.");
  assert(june.comparison.outflowPaise === 3_000_00, "May's outflow for this account should be the 28 May purchase.");
});

test("a budget only projects once enough of the month has passed", async () => {
  // Education has no spending history in this database, so this exercises the pace path.
  const suffix = Date.now().toString().slice(-5);
  const bank = await services.createAccount({
    name: `QA Projection Bank ${suffix}`,
    type: "bank",
    startingBalancePaise: 1_00_000_00
  });
  await services.createBudgetLine({
    month: "1996-12",
    scopeType: "subcategory",
    scopeId: await subcategoryId("Expense", "Education"),
    amountPaise: 15_000_00
  });
  await services.createTransaction({
    date: "1996-12-01",
    accountId: bank.id,
    method: "upi",
    typeId: await typeId("Expense"),
    subcategoryId: await subcategoryId("Expense", "Education"),
    amountPaise: 1_000_00,
    direction: "outflow",
    kind: "expense"
  });

  // Day 1: one ordinary purchase must not extrapolate to a month-end blow-out.
  const dayOne = (await services.getBudgetPlan("1996-12", "1996-12-01")).lines[0];
  assert(dayOne.projectedPaise === 1_000_00, "Too early in the month to project — show what was actually spent.");
  assert(dayOne.status !== "critical", "A single day-one purchase must not raise a 'likely to exceed' alarm.");

  // Mid-month the pace is meaningful again, so the projection kicks back in.
  const midMonth = (await services.getBudgetPlan("1996-12", "1996-12-16")).lines[0];
  assert(midMonth.projectedPaise > 1_000_00, "Once the month is underway the budget should project forward.");
});

test("savings rate is undefined when there is no inflow to measure against", async () => {
  assert(
    await services.calculateSavingsRatePercent(0, 5_000_00) === null,
    "A 0% savings rate would read as breaking even next to a negative saved figure."
  );
  assert(await services.calculateSavingsRatePercent(0, 0) === null, "No inflow and no outflow still has no rate.");
  assert(await services.calculateSavingsRatePercent(1_00_000_00, 25_000_00) === 75, "Kept 75,000 of 1,00,000 is 75%.");
  assert(
    await services.calculateSavingsRatePercent(1_00_000_00, 1_50_000_00) === -50,
    "Outspending inflow should report a negative rate, not zero."
  );
});

test("report outflow covers every non-inflow type and matches the overview", async () => {
  const suffix = Date.now().toString().slice(-5);
  const bank = await services.createAccount({
    name: `QA Outflow Bank ${suffix}`,
    type: "bank",
    startingBalancePaise: 5_00_000_00
  });
  const card = await services.createAccount({
    name: `QA Outflow Card ${suffix}`,
    type: "credit_card",
    startingBalancePaise: 0,
    creditLimitPaise: 2_00_000_00
  });

  await services.createTransaction({
    date: "2008-04-05",
    accountId: bank.id,
    method: "upi",
    typeId: await typeId("Expense"),
    subcategoryId: await subcategoryId("Expense", "Groceries"),
    amountPaise: 4_000_00,
    direction: "outflow",
    kind: "expense"
  });
  await services.createTransaction({
    date: "2008-04-06",
    accountId: bank.id,
    method: "bank_transfer",
    typeId: await typeId("Transfer"),
    subcategoryId: await subcategoryId("Transfer", "Parents"),
    amountPaise: 3_000_00,
    direction: "outflow",
    kind: "transfer"
  });
  await services.createTransaction({
    date: "2008-04-07",
    accountId: card.id,
    method: "credit_card",
    typeId: await typeId("Expense"),
    subcategoryId: await subcategoryId("Expense", "Shopping"),
    amountPaise: 2_000_00,
    direction: "outflow",
    kind: "expense"
  });
  await services.createTransaction({
    date: "2008-04-08",
    accountId: bank.id,
    method: "bank_transfer",
    typeId: await typeId("Credit Card Payment"),
    amountPaise: 2_000_00,
    direction: "outflow",
    kind: "card_payment",
    transferAccountId: card.id
  });

  // A month of its own. This assertion is a total for the whole month across every account, so
  // any other test writing a transaction into the same month breaks it -- which is what happened
  // when the month it used to name, 2026-10, became the current one and other tests started
  // dating their rows into it.
  const report = await services.getMonthlyReport(undefined, "2008-04");
  const outflowFromTypes = cashflowPartsFromTypes(report.types as ReportType[], "out").reduce(
    (sum, part) => sum + part.amountPaise,
    0
  );

  // 4,000 expense + 3,000 transfer + 2,000 card expense. The 2,000 card payment only
  // settles the card expense already counted above, so it must not be added again.
  assert(report.totalOutflowPaise === 9_000_00, "Outflow should add up every non-inflow type once.");
  assert(
    !report.types.some((type) => type.behavior === "card_payment"),
    "A card payment must not appear as its own outflow line."
  );
  assert(
    report.totalOutflowPaise === outflowFromTypes,
    "The outflow total must equal the Reports outflow breakdown."
  );

  const overview = await services.getOverview(undefined, "2008-04");
  assert(
    overview.summary.totalOutflowPaise === report.totalOutflowPaise,
    "The overview outflow must match the report outflow."
  );
});

test("budget totals keep budgeted equal to used plus remaining", async () => {
  const suffix = Date.now().toString().slice(-5);
  // The figures below are exact, so this test needs a month nothing else in the suite spends in --
  // and one that can never be today's month, because another test budgets Groceries for whatever
  // month that is. Thirty years back clears every month pinned elsewhere and keeps doing so as
  // the clock moves. It was ten years forward until a transaction could no longer be dated in
  // the future; the clock moves away from a past month just as reliably.
  const month = `${new Date().getFullYear() - 30}-09`;
  const bank = await services.createAccount({
    name: `QA Budget Remaining Bank ${suffix}`,
    type: "bank",
    startingBalancePaise: 1_00_000_00
  });

  // Deliberately overspend one line so its remaining goes negative.
  await services.createTransaction({
    date: `${month}-05`,
    accountId: bank.id,
    method: "upi",
    typeId: await typeId("Expense"),
    subcategoryId: await subcategoryId("Expense", "Groceries"),
    amountPaise: 9_000_00,
    direction: "outflow",
    kind: "expense"
  });
  await services.createTransaction({
    date: `${month}-06`,
    accountId: bank.id,
    method: "upi",
    typeId: await typeId("Expense"),
    subcategoryId: await subcategoryId("Expense", "Transport"),
    amountPaise: 1_000_00,
    direction: "outflow",
    kind: "expense"
  });

  await services.createBudgetLine({
    month,
    scopeType: "subcategory",
    scopeId: await subcategoryId("Expense", "Groceries"),
    amountPaise: 5_000_00
  });
  await services.createBudgetLine({
    month,
    scopeType: "subcategory",
    scopeId: await subcategoryId("Expense", "Transport"),
    amountPaise: 4_000_00
  });

  const plan = await services.getBudgetPlan(month, `${month}-30`);
  assert(plan.totals.amountPaise === 9_000_00, "Budgeted should be the sum of the budget lines.");
  assert(plan.totals.actualPaise === 10_000_00, "Used should be the sum of the actuals.");
  assert(
    plan.totals.amountPaise === plan.totals.actualPaise + plan.totals.remainingPaise,
    "Budgeted must equal used plus remaining, even when a line is over budget."
  );
  assert(plan.totals.remainingPaise === -1_000_00, "Remaining should go negative once spending passes the budget.");
});

// ---- Principal-PM review: gaps found in the full-app audit ----

async function hasTaxonomyId(id: string) {
  return (await services.listCategoryTypes()).some((type) => type.id === id || type.subcategories.some((sub) => sub.id === id));
}

test("defaults cover rent, bills, insurance, education, personal care and refunds", async () => {
  const expense = (await services.listCategoryTypes()).find((type) => type.id === "type_expense");
  const names = new Set(expense?.subcategories.map((sub) => sub.name));
  for (const name of ["Rent", "Bills & Utilities", "Insurance", "Education", "Personal care"]) {
    assert(names.has(name), `Expense should include a ${name} SubType by default.`);
  }
  const refund = (await services.listCategoryTypes()).find((type) => type.id === "type_refund");
  assert(refund?.behavior === "refund" && refund.subcategories.length === 0, "A Refund type with refund behavior should exist.");
  assert(refund.isLocked, "The Refund type powers the Refund button, so it must be locked.");
  await assertRejectsWithMessage("delete refund type", async () => await services.deleteCategoryType("type_refund"), "locked");
});

test("deleted defaults stay deleted after a restart while new defaults arrive once", async () => {
  await services.deleteSubcategory("sub_entertainment");
  await dbModule.initDatabase();
  assert(!await hasTaxonomyId("sub_entertainment"), "A deleted default must not come back on restart.");

  // A database from before the seeded-defaults ledger, missing a newly shipped default.
  await services.deleteSubcategory("sub_personal_care");
  (await dbModule.db.prepare("DELETE FROM user_settings WHERE key = 'seeded_default_taxonomy_ids'").run());
  await dbModule.initDatabase();
  assert(await hasTaxonomyId("sub_personal_care"), "A newly shipped default should reach an existing database.");
  assert(!await hasTaxonomyId("sub_entertainment"), "An original default the user deleted stays deleted on upgrade.");

  await services.deleteSubcategory("sub_personal_care");
  await dbModule.initDatabase();
  assert(!await hasTaxonomyId("sub_personal_care"), "Once delivered and deleted, a new default stays deleted.");
});

test("a default shipped after a second account was created still reaches it", async () => {
  // The test above only ever looked at the owner, and the owner is the one account that could
  // not show the bug it was meant to catch: start-up re-seeded the owner and nobody else, so a
  // default added in a later release never reached anyone who had signed up before it. Two real
  // accounts were missing the EMI SubType and the whole Adjustment Type because of it.
  const owner = await dbModule.ownerId();
  const second = randomUUID();
  // A day later, deliberately: created_at holds whole seconds, ownerId() is first-by-created_at
  // with the id as tie-breaker, and an account inserted in the same second as the owner wins
  // that tie at random -- which would make this test the owner and prove nothing.
  const later = new Date(Date.now() + 86_400_000).toISOString().replace("T", " ").slice(0, 19);
  (await dbModule.db
    .prepare("INSERT INTO users (id, email, password_hash, created_at) VALUES (?, ?, ?, ?)")
    .run(second, `late-joiner-${second.slice(0, 8)}@example.test`, "x", later));
  assert((await dbModule.ownerId()) === owner, "The second account must not become the owner.");
  await dbModule.seedPerson(second);

  // Rewind it to the state every pre-existing account is in: seeded once, before this default
  // shipped, with a ledger that records only what it got that day.
  const late = "sub_loan_emi";
  (await dbModule.db.prepare("DELETE FROM subcategories WHERE id = ? AND user_id = ?").run(late, second));
  const ledger = (await dbModule.db
    .prepare("SELECT value FROM user_settings WHERE user_id = ? AND key = 'seeded_default_taxonomy_ids'")
    .get(second)) as { value: string } | undefined;
  assert(ledger !== undefined, "A new account should record which defaults it was given.");
  const given = JSON.parse(ledger.value) as string[];
  assert(given.includes(late), "The rewind must remove something, or it proves nothing.");
  (await dbModule.db
    .prepare("UPDATE user_settings SET value = ? WHERE user_id = ? AND key = 'seeded_default_taxonomy_ids'")
    .run(JSON.stringify(given.filter((id) => id !== late)), second));

  await dbModule.runAsUserAsync(second, async () => {
    assert(!(await hasTaxonomyId(late)), "The rewind should have taken the default away.");
  });
  await dbModule.initDatabase();
  await dbModule.runAsUserAsync(second, async () => {
    assert(await hasTaxonomyId(late), "A default shipped later must reach an account that already existed.");
    await services.deleteSubcategory(late);
  });
  await dbModule.initDatabase();
  await dbModule.runAsUserAsync(second, async () => {
    assert(!(await hasTaxonomyId(late)), "A default the second account deleted must stay deleted.");
  });

  (await dbModule.db.prepare("DELETE FROM user_settings WHERE user_id = ?").run(second));
  (await dbModule.db.prepare("DELETE FROM subcategories WHERE user_id = ?").run(second));
  (await dbModule.db.prepare("DELETE FROM category_types WHERE user_id = ?").run(second));
  (await dbModule.db.prepare("DELETE FROM users WHERE id = ?").run(second));
});

test("a correction typed on a card moves what is owed, and the sign is not inverted", async () => {
  // The sign is the part of this feature that can be wrong silently: the transaction is written
  // either way and only the direction of the figure betrays it. A bank shows what you have, a
  // card shows what you owe, so "+" has to mean opposite ledger directions on the two.
  const { adjustmentDirection, adjustmentShiftPaise } = await import("../src/adjustment.ts");

  assert(adjustmentDirection(false, "inflow") === "inflow", "+ on a bank is money arriving.");
  assert(adjustmentDirection(false, "outflow") === "outflow", "- on a bank is money leaving.");
  assert(adjustmentDirection(true, "inflow") === "outflow", "+ on a card is more owed, which is an outflow on the card.");
  assert(adjustmentDirection(true, "outflow") === "inflow", "- on a card is less owed.");
  assert(adjustmentShiftPaise(500_00, "inflow") === 500_00, "+500 moves the figure up by 500.");
  assert(adjustmentShiftPaise(500_00, "outflow") === -500_00, "-500 moves the figure down by 500.");

  const card = await services.createAccount({
    name: `Adjust card ${randomUUID().slice(0, 6)}`,
    type: "credit_card",
    startingBalancePaise: 10_000_00,
    creditLimitPaise: 100_000_00
  });
  const owed = async () => (await services.listAccounts()).find((a) => a.id === card.id)!.outstandingPaise;
  assert(await owed() === 10_000_00, "The card should start at its opening outstanding.");

  const post = async (typed: "inflow" | "outflow", paise: number) =>
    services.createTransaction({
      date: todayISO(),
      accountId: card.id,
      method: "credit_card",
      merchant: "Outstanding adjustment",
      typeId: "type_adjustment",
      subcategoryId: "sub_adjustment_balance",
      amountPaise: paise,
      direction: adjustmentDirection(true, typed),
      kind: "adjustment"
    });

  // Measured around the corrections, not asserted from the behaviour table: "adjustment is in
  // NEUTRAL_BEHAVIORS" would be a tautology, true whether or not the figures actually move.
  const month = todayISO().slice(0, 7);
  const watched = ["totalInflowPaise", "totalOutflowPaise", "totalSpendingPaise", "incomePaise"] as const;
  const totals = async () => {
    const summary = (await services.getOverview(undefined, month)).summary;
    return Object.fromEntries(watched.map((key) => [key, summary[key]])) as Record<string, number>;
  };
  const before = await totals();
  for (const key of watched) {
    assert(typeof before[key] === "number", `The overview should report ${key}, or this measures nothing.`);
  }

  await post("inflow", 1_500_00);
  assert(await owed() === 11_500_00, `+1500 should raise what is owed to 11500, not ${(await owed()) / 100}.`);
  await post("outflow", 2_000_00);
  assert(await owed() === 9_500_00, `-2000 should lower what is owed to 9500, not ${(await owed()) / 100}.`);

  const after = await totals();
  for (const key of watched) {
    assert(before[key] === after[key], `A card adjustment must not change ${key}: ${before[key]} became ${after[key]}.`);
  }
});

test("an adjustment saves as an adjustment and keeps the way it moved the balance", async () => {
  const { savedKind, savedDirection } = await import("../src/adjustment.ts");
  /* The Adjustment Type admits only the adjustment kind. Sending "expense" for it is what made an
     edited Balance adjustment fail with "Selected Type does not match the transaction behavior". */
  assert(savedKind("adjustment") === "adjustment", "The Adjustment Type should save as an adjustment.");
  assert(savedKind("income") === "income" && savedKind("expense") === "expense", "Other Types keep their own kind.");
  assert(savedKind("loan") === "emi" && savedKind("refund") === "refund", "Loan and refund keep their kinds.");
  /* An adjustment has no direction of its own: a correction can move a balance either way. */
  assert(savedDirection("adjustment", "inflow") === "inflow", "A balance raised by an adjustment stays raised.");
  assert(savedDirection("adjustment", "outflow") === "outflow", "A balance lowered by an adjustment stays lowered.");
  assert(savedDirection("income", "outflow") === "inflow", "Income is always money in.");
  assert(savedDirection("expense", "inflow") === "outflow", "An expense is always money out.");
});

test("an edited balance adjustment saves and stays money in", async () => {
  const { savedKind, savedDirection } = await import("../src/adjustment.ts");
  const bank = await services.createAccount({
    name: `QA Adjust Edit ${Date.now().toString().slice(-5)}`, type: "bank", startingBalancePaise: 10_000_00
  });
  const adjustType = (await services.listCategoryTypes()).find((type) => type.behavior === "adjustment");
  assert(adjustType, "The Adjustment Type should exist.");
  const made = await services.createTransaction({
    date: currentIsoDateForTests(), accountId: bank.id, method: "bank_transfer",
    merchant: "Balance adjustment", typeId: adjustType.id, subcategoryId: "sub_adjustment_balance",
    amountPaise: 1_000_00, direction: "inflow", kind: "adjustment"
  });
  const id = made.transaction.id;
  // What the edit form now sends for it, amount changed to 3,436.
  const edited = await services.updateTransaction(id, {
    date: currentIsoDateForTests(), accountId: bank.id, method: "bank_transfer",
    merchant: "Balance adjustment", typeId: adjustType.id, subcategoryId: "sub_adjustment_balance",
    amountPaise: 3_436_00, direction: savedDirection("adjustment", "inflow"), kind: savedKind("adjustment")
  });
  const row = "transaction" in edited ? edited.transaction : edited;
  assert(row.amountPaise === 3_436_00 && row.direction === "inflow" && row.kind === "adjustment",
    `The edited adjustment should be 3,436 money in, got ${row.amountPaise} ${row.direction} ${row.kind}.`);
  const balance = (await services.listAccounts()).find((account) => account.id === bank.id)?.balancePaise;
  assert(balance === 13_436_00, `The bank should read 10,000 + 3,436, got ${balance}.`);
  await assertRejects("an Adjustment sent as an expense", async () =>
    await services.updateTransaction(id, {
      date: currentIsoDateForTests(), accountId: bank.id, method: "bank_transfer",
      merchant: "Balance adjustment", typeId: adjustType.id, subcategoryId: "sub_adjustment_balance",
      amountPaise: 3_436_00, direction: "outflow", kind: "expense"
    })
  );
});

test("a request declares who it is for, and its transaction commits, rolls back and lets go", async () => {
  /*
   * The plumbing row-level security sits on.
   *
   * Policies filter by app.user_id, which only exists for the life of a transaction, so a
   * request that does not open one reads nothing once the application stops connecting as a
   * role that bypasses row security. These assertions are about the mechanism rather than the
   * policies: the in-process engine is real Postgres and answers current_setting the same way,
   * but it has no roles, so isolation itself is proved against the hosted database instead.
   */
  process.env.FINANCE_REQUEST_TX = "1";
  try {
    const owner = await dbModule.ownerId();
    const asked = async () =>
      ((await dbModule.db.prepare("SELECT current_setting('app.user_id', true) AS who").get()) as { who: string | null })
        .who;

    // Outside a request nobody is declared, which is the sign-in handshake's state.
    assert((await asked()) === null || (await asked()) === "", "No request should declare no identity.");

    let inside: string | null = null;
    let committedId = "";
    await dbModule.runAsUserAsync(owner, async () => {
      await dbModule.beginRequestTransaction();
      inside = await asked();
      committedId = `rls-commit-${randomUUID().slice(0, 8)}`;
      await dbModule.db
        .prepare("INSERT INTO app_settings (key, value) VALUES (?, ?)")
        .run(committedId, "kept");
      await dbModule.endRequestTransaction(true);
    });
    assert(inside === owner, `The transaction should declare the person: got ${String(inside)}.`);
    const kept = await dbModule.db.prepare("SELECT value FROM app_settings WHERE key = ?").get(committedId);
    assert(kept !== undefined, "A committed request must leave its row behind.");

    // And the other way: a request that ends badly leaves nothing.
    let rolledId = "";
    await dbModule.runAsUserAsync(owner, async () => {
      await dbModule.beginRequestTransaction();
      rolledId = `rls-rollback-${randomUUID().slice(0, 8)}`;
      await dbModule.db.prepare("INSERT INTO app_settings (key, value) VALUES (?, ?)").run(rolledId, "discarded");
      await dbModule.endRequestTransaction(false);
    });
    const gone = await dbModule.db.prepare("SELECT value FROM app_settings WHERE key = ?").get(rolledId);
    assert(gone === undefined, "A request that failed must not leave its writes behind.");

    // The declaration dies with the transaction rather than riding the connection to whoever
    // borrows it next -- the failure that would hand one person another person's rows.
    const after = await asked();
    assert(after === null || after === "", `The identity must not outlive the request: got ${String(after)}.`);

    /*
     * Thirty cycles, which prove the path survives repetition -- not that the connection is
     * released. Deleting the release() and running this suite changes nothing, because the
     * in-process driver hands back the same single instance and its release is a no-op. On the
     * hosted pool a leak would exhaust three connections and the application would stop
     * answering; that one is unproven here and has to be watched after the switch.
     */
    for (let i = 0; i < 30; i += 1) {
      await dbModule.runAsUserAsync(owner, async () => {
        await dbModule.beginRequestTransaction();
        await dbModule.db.prepare("SELECT 1 AS ok").get();
        await dbModule.endRequestTransaction(true);
      });
    }

    // An explicit transaction inside a request joins it rather than opening a second one that
    // would commit the request's work early.
    await dbModule.runAsUserAsync(owner, async () => {
      await dbModule.beginRequestTransaction();
      const nestedId = `rls-nested-${randomUUID().slice(0, 8)}`;
      await dbModule.transaction(async () => {
        await dbModule.db.prepare("INSERT INTO app_settings (key, value) VALUES (?, ?)").run(nestedId, "inner");
      });
      // Still inside the request: rolling the request back must take the inner write with it.
      await dbModule.endRequestTransaction(false);
      const innerGone = await dbModule.db.prepare("SELECT value FROM app_settings WHERE key = ?").get(nestedId);
      assert(innerGone === undefined, "An inner transaction must not commit the request's work early.");
    });

    await dbModule.db.prepare("DELETE FROM app_settings WHERE key = ?").run(committedId);
  } finally {
    delete process.env.FINANCE_REQUEST_TX;
  }
});

test("a food card is money you have, not money you can spend on a bill", async () => {
  /*
   * The figure this page exists to be trusted on.
   *
   * Available cash, Liquid cash and the emergency runway all read one number, and that number
   * used to include a food card -- which buys lunch and cannot pay rent, a card bill or an EMI.
   * The household still owns it, so it stays in net worth; it just stops being counted as cash
   * they could spend on anything, and stops dividing the runway.
   */
  const bank = await services.createAccount({
    name: `Cash split bank ${randomUUID().slice(0, 6)}`,
    type: "bank",
    startingBalancePaise: 1_00_000_00
  });
  const food = await services.createAccount({
    name: `Cash split meal card ${randomUUID().slice(0, 6)}`,
    type: "food_card",
    startingBalancePaise: 5_000_00
  });

  const month = todayISO().slice(0, 7);
  const before = (await services.getOverview(undefined, month)).summary;
  const wealthBefore = await services.getWealthSummary();

  // The two figures are reported apart, and the food card is in neither the cash nor the liquid.
  assert(
    before.availableCashPaise >= 1_00_000_00,
    "Available cash should carry the bank balance."
  );
  assert(
    before.foodCardCashPaise >= 5_000_00,
    "The food card should be reported, not discarded."
  );
  const cashOnly = (await services.listAccounts())
    .filter((a) => !a.isArchived && a.type === "food_card")
    .reduce((sum, a) => sum + a.balancePaise, 0);
  assert(
    before.availableCashPaise + cashOnly !== before.availableCashPaise || cashOnly === 0,
    "Sanity: there is a food-card balance to exclude, or this proves nothing."
  );
  assert(cashOnly > 0, "This test needs a food-card balance to be meaningful.");
  assert(
    !String(before.availableCashPaise).includes("NaN") && before.availableCashPaise % 1 === 0,
    "Available cash must stay an integer number of paise."
  );
  // The decisive one: spendable cash must not contain the food card.
  const banksOnly = (await services.listAccounts())
    .filter((a) => !a.isArchived && a.type === "bank")
    .reduce((sum, a) => sum + a.balancePaise, 0);
  assert(
    before.availableCashPaise === banksOnly,
    `Available cash must be the banks alone: ${before.availableCashPaise} against ${banksOnly}.`
  );
  assert(
    wealthBefore.netWorth.liquidPaise === banksOnly,
    "Liquid cash must be the banks alone too."
  );
  assert(
    wealthBefore.netWorth.restrictedPaise >= 5_000_00,
    "The food card must be carried as restricted rather than dropped."
  );

  // Still counted in what the household is worth: adding to the food card moves net worth by
  // exactly that much, so nothing was lost by taking it out of "liquid".
  const worthBefore = wealthBefore.netWorth.netWorthPaise;
  await services.updateAccount(food.id, { startingBalancePaise: 7_000_00 });
  const worthAfter = (await services.getWealthSummary()).netWorth.netWorthPaise;
  assert(
    worthAfter - worthBefore === 2_000_00,
    `Food-card money must still count toward net worth: moved ${worthAfter - worthBefore}.`
  );

  await services.deleteAccount(food.id);
  await services.deleteAccount(bank.id);
});

test("backups follow a custom database and keep daily history", async () => {
  const backupFiles = await import("../server/backup-files.ts");
  assert(
    backupFiles.resolveBackupDir({ FINANCE_DB_PATH: "/tmp/qa-copy/app.db" }, "/project") === path.join("/tmp/qa-copy", "backups"),
    "A custom database path should keep its backups beside it."
  );
  assert(
    backupFiles.resolveBackupDir({}, "/project") === path.join("/project", "backups"),
    "The default database keeps backups in <project>/backups."
  );
  assert(
    backupFiles.resolveBackupDir({ FINANCE_BACKUP_DIR: "/b", FINANCE_DB_PATH: "/tmp/x.db" }, "/project") === "/b",
    "An explicit backup folder always wins."
  );

  const dir = path.join(tmpdir(), `finance-tracker-retention-${Date.now()}`);
  mkdirSync(dir, { recursive: true });
  const now = new Date(2030, 5, 15, 12, 0).getTime();
  const hour = 60 * 60 * 1000;
  const day = 24 * hour;
  const make = (name: string, mtime: number) => {
    const file = path.join(dir, name);
    writeFileSync(file, "x");
    utimesSync(file, mtime / 1000, mtime / 1000);
  };
  for (let k = 0; k < 6; k += 1) make(`finance-2030-06-15T0${k}-00-00-000Z.db`, now - k * 10 * 60 * 1000);
  for (let d = 1; d <= 9; d += 1) make(`finance-2030-06-${String(15 - d).padStart(2, "0")}T12-00-00-000Z.db`, now - d * day + hour);

  backupFiles.pruneBackupFiles(dir, 5, 7, now);
  const kept = new Set(readdirSync(dir));
  assert(kept.size === 12, `Expected 5 newest + 7 daily backups, kept ${kept.size}.`);
  assert(!kept.has("finance-2030-06-15T05-00-00-000Z.db"), "The sixth backup of the same day should be pruned.");
  for (let d = 1; d <= 7; d += 1) {
    assert(kept.has(`finance-2030-06-${String(15 - d).padStart(2, "0")}T12-00-00-000Z.db`), `Day -${d} should keep a backup.`);
  }
  assert(!kept.has("finance-2030-06-07T12-00-00-000Z.db"), "Backups older than a week fall back to the newest-count rule.");
});

test("backfilled EMIs are not double counted in loan history", async () => {
  assert(state.bankId, "Bank should exist.");
  const emiPaise = 16_607_00;
  const loan = await services.createLoan({
    name: "QA Backfilled Car Loan",
    subcategoryId: await subcategoryId("Loan", "Vehicle"),
    principalAmountPaise: 8_00_000_00,
    startingOutstandingPaise: 7_00_000_00,
    startMonth: "2025-04",
    annualInterestRateBps: 900,
    tenureMonths: 60,
    monthlyEmiPaise: emiPaise
  });
  for (const date of ["2026-01-07", "2026-02-07", "2026-03-07"]) {
    await services.createTransaction({
      date,
      accountId: state.bankId,
      method: "bank_transfer",
      merchant: "QA backfilled EMI",
      typeId: await typeId("Loan"),
      subcategoryId: await subcategoryId("Loan", "Vehicle"),
      amountPaise: emiPaise,
      direction: "outflow",
      kind: "emi",
      loanId: loan.id,
      loanPaymentType: "emi"
    });
  }
  const summary = (await services.listLoans(true)).find((item) => item.id === loan.id);
  assert(summary, "Loan should be listed.");
  // The entered balance is 1,00,000 below the principal, so the instalments behind it are however
  // many of the loan's own schedule it takes to repay that much -- and the interest is the
  // interest those instalments carried. Worked out here rather than read back from the service.
  // A balance rarely lands exactly on a schedule point, so the instalment taken is the one whose
  // repaid principal comes closest to the gap.
  const gap = 8_00_000_00 - 7_00_000_00;
  let balance = 8_00_000_00;
  let repaid = 0;
  let runningInterest = 0;
  let historical = 0;
  let scheduledInterest = 0;
  let closest = gap;
  for (let instalment = 1; instalment <= 60; instalment += 1) {
    const interest = Math.round(balance * (900 / 10_000 / 12));
    const principal = emiPaise - interest;
    balance -= principal;
    repaid += principal;
    runningInterest += interest;
    if (Math.abs(repaid - gap) <= closest) {
      closest = Math.abs(repaid - gap);
      historical = instalment;
      scheduledInterest = runningInterest;
    }
    if (repaid >= gap) break;
  }
  assert(historical === 9, `This loan's 1,00,000 is closest to 9 instalments, got ${historical}.`);
  assert(summary.monthsElapsed === historical + 3, `Months elapsed should be 12, got ${summary.monthsElapsed}.`);
  assert(
    summary.estimatedHistoricalInterestPaidPaise === scheduledInterest,
    `Historical interest should be the 9 unrecorded months' schedule interest (${scheduledInterest}), got ${summary.estimatedHistoricalInterestPaidPaise}.`
  );
  const r = 900 / 10_000 / 12;
  const amortized = Math.ceil(-Math.log(1 - (summary.outstandingPaise * r) / emiPaise) / Math.log(1 + r));
  assert(
    summary.monthsLeft === amortized,
    `Months left should come from the outstanding balance (${amortized}), got ${summary.monthsLeft}.`
  );
});

test("budget projection uses the typical rest of month from recent history", async () => {
  // Pure rule: history beats a straight line; pace only without history; whole rupees.
  assert(await services.projectBudgetPaise(30_450_00, 60, [1_200_00, 800_00, 1_000_00]) === 31_450_00, "History adds the typical remainder.");
  assert(await services.projectBudgetPaise(10_001_50, 60, []) === 16_669_00, "Without history it follows pace, in whole rupees.");
  assert(await services.projectBudgetPaise(5_000_00, 10, []) === 5_000_00, "Too early in the month to extrapolate.");
  assert(await services.projectBudgetPaise(5_000_00, 100, [9_000_00]) === 5_000_00, "A finished month projects to its actual.");
  assert(await services.projectBudgetPaise(5_000_00, 50, [-3_000_00, -1_000_00]) === 5_000_00, "A negative remainder never lowers the projection.");
  assert(await services.projectBudgetPaise(5_000_00, 50, [200_00]) === 10_000_00, "One month of history is too thin; follow pace.");

  // End to end: rent paid on the 3rd every month must not be extrapolated to double.
  assert(state.bankId, "Bank should exist.");
  const rentId = await subcategoryId("Expense", "Rent");
  for (const date of ["2011-02-03", "2011-03-03", "2011-04-03", "2011-05-03"]) {
    await services.createTransaction({
      date,
      accountId: state.bankId,
      method: "bank_transfer",
      merchant: "QA rent",
      typeId: await typeId("Expense"),
      subcategoryId: await rentId,
      amountPaise: 25_000_00,
      direction: "outflow",
      kind: "expense"
    });
  }
  await services.createBudgetLine({ month: "2011-05", scopeType: "subcategory", scopeId: await rentId, amountPaise: 26_000_00 });
  const line = (await services.getBudgetPlan("2011-05", "2011-05-15")).lines.find((item) => item.subcategoryId === rentId);
  assert(line?.projectedPaise === 25_000_00, `Rent should project to 25,000, got ${line?.projectedPaise}.`);
  assert(line?.status !== "critical" && line?.status !== "over", "Rent paid in full should not raise an alarm.");
});

test("the spending mix leaves investments out and reports them as invested", async () => {
  assert(state.bankId, "Bank should exist.");
  const base = { accountId: state.bankId, method: "upi" as const, direction: "outflow" as const };
  await services.createTransaction({ ...base, date: "2012-02-05", typeId: await typeId("Expense"), subcategoryId: await subcategoryId("Expense", "Groceries"), amountPaise: 1_000_00, kind: "expense" });
  await services.createTransaction({ ...base, date: "2012-02-06", typeId: await typeId("Investment"), subcategoryId: await subcategoryId("Investment", "Stocks"), amountPaise: 500_00, kind: "investment" });
  const overview = await services.getOverview(undefined, "2012-02");
  assert(overview.summary.investedPaise === 500_00, `Invested should be 500, got ${overview.summary.investedPaise}.`);
  assert(overview.summary.spendingPaise === 1_000_00, `Spending should exclude the investment, got ${overview.summary.spendingPaise}.`);
  assert(overview.summary.totalOutflowPaise === 1_500_00, "Outflow still includes the investment.");
  const typeIdScope1 = await typeId("Investment");
  assert(
    !overview.categoryReport.some((category) => category.typeId === typeIdScope1),
    "No investment line should appear in the spending mix."
  );
});

test("a linked refund nets out of its purchase and cannot exceed it", async () => {
  assert(state.cardId, "Card should exist.");
  const outstanding = async () => (await services.listAccounts()).find((account) => account.id === state.cardId)?.outstandingPaise ?? 0;
  const purchase = (await services.createTransaction({
    date: "2012-03-08",
    accountId: state.cardId,
    method: "credit_card",
    merchant: "QA headphones",
    typeId: await typeId("Expense"),
    subcategoryId: await subcategoryId("Expense", "Shopping"),
    amountPaise: 5_499_00,
    direction: "outflow",
    kind: "expense"
  })).transaction;
  assert(purchase, "Purchase should be created.");
  const before = await outstanding();
  const refund = async (amountPaise: number) =>
    (await services.createTransaction({
      date: "2012-03-12",
      accountId: state.cardId as string,
      method: "credit_card",
      merchant: "QA headphones refund",
      typeId: "type_refund",
      amountPaise,
      direction: "inflow",
      kind: "refund",
      linkedTransactionId: purchase.id
    })).transaction;
  const first = await refund(2_000_00);
  assert(first?.status === "categorized", `A linked refund is categorized, got ${first?.status}.`);
  assert(await outstanding() === before - 2_000_00, "A card refund lowers the outstanding.");
  const report = await services.getMonthlyReport(undefined, "2012-03");
  const subcategoryId3 = await subcategoryId("Expense", "Shopping");
  const shopping = report.categories.find((category) => category.subcategoryId === subcategoryId3);
  assert(shopping?.amountPaise === 3_499_00, `Shopping should net to 3,499, got ${shopping?.amountPaise}.`);
  assert(report.totalInflowPaise === 0, "A linked refund is not income.");
  await assertRejectsWithMessage("over-refund", async () => await refund(4_000_00), "Refunds can't add up to more than was paid");
  await refund(3_499_00);
  await assertRejectsWithMessage("refund after full refund", async () => await refund(1_00), "already been fully refunded");
  assert(
    (await services.getTransaction(purchase.id))?.refundedPaise === 5_499_00,
    "The purchase should report how much of it has been refunded."
  );

  const split = (await services.createTransaction({
    date: "2012-03-14",
    accountId: state.cardId,
    method: "credit_card",
    merchant: "QA split basket",
    typeId: await typeId("Expense"),
    amountPaise: 3_000_00,
    direction: "outflow",
    kind: "expense",
    splits: [
      { subcategoryId: await subcategoryId("Expense", "Groceries"), amountPaise: 2_000_00 },
      { subcategoryId: await subcategoryId("Expense", "Shopping"), amountPaise: 1_000_00 }
    ]
  })).transaction;
  await assertRejectsWithMessage(
    "refund of a split",
    async () =>
      await services.createTransaction({
        date: "2012-03-15",
        accountId: state.cardId as string,
        method: "credit_card",
        typeId: "type_refund",
        amountPaise: 500_00,
        direction: "inflow",
        kind: "refund",
        linkedTransactionId: split?.id
      }),
    "split transaction can't take a linked refund"
  );
});

test("a month can copy last month's budget without duplicates", async () => {
  const groceries = await subcategoryId("Expense", "Groceries");
  const transport = await subcategoryId("Expense", "Transport");
  await services.createBudgetLine({ month: "2012-04", scopeType: "subcategory", scopeId: await groceries, amountPaise: 12_000_00 });
  await services.createBudgetLine({ month: "2012-04", scopeType: "subcategory", scopeId: await transport, amountPaise: 3_000_00 });
  await services.createBudgetLine({ month: "2012-05", scopeType: "subcategory", scopeId: await groceries, amountPaise: 15_000_00 });
  const result = await services.copyBudgetFromPreviousMonth("2012-05");
  assert(result.copiedCount === 1 && result.skippedCount === 1, `Expected 1 copied and 1 skipped, got ${JSON.stringify(result)}.`);
  const lines = (await services.getBudgetPlan("2012-05", "2012-05-01")).lines;
  assert(lines.find((line) => line.subcategoryId === groceries)?.amountPaise === 15_000_00, "An existing line keeps its amount.");
  assert(lines.find((line) => line.subcategoryId === transport)?.amountPaise === 3_000_00, "A missing line is copied.");
  assert((await services.copyBudgetFromPreviousMonth("2012-05")).copiedCount === 0, "Copying twice adds nothing.");
});

test("the plan says how much of last month's plan this month is missing", async () => {
  const groceries = await subcategoryId("Expense", "Groceries");
  const transport = await subcategoryId("Expense", "Transport");
  await services.createBudgetLine({ month: "2013-04", scopeType: "subcategory", scopeId: groceries, amountPaise: 12_000_00 });
  await services.createBudgetLine({ month: "2013-04", scopeType: "subcategory", scopeId: transport, amountPaise: 3_000_00 });
  await services.createBudgetLine({ month: "2013-05", scopeType: "subcategory", scopeId: groceries, amountPaise: 15_000_00 });

  const plan = await services.getBudgetPlan("2013-05", "2013-05-10");
  assert(plan.previousPlan.month === "2013-04", "The offer should name the month before this one.");
  assert(plan.previousPlan.lineCount === 2, "Last month had two lines.");
  assert(plan.previousPlan.amountPaise === 15_000_00, "Last month's plan came to 15,000.");
  assert(plan.previousPlan.missingCount === 1, "Only Transport is missing here.");
  assert(plan.previousPlan.missingAmountPaise === 3_000_00, "And it is worth 3,000.");

  // Each line and each offerable scope carries what it was budgeted last month.
  const line = plan.lines.find((item) => item.subcategoryId === groceries);
  assert(line?.previousBudgetPaise === 12_000_00, "A line should know last month's budget for its own category.");
  const scope = plan.availableScopes.find((item) => item.subcategoryId === transport);
  assert(scope?.previousBudgetPaise === 3_000_00, "An offerable scope should know last month's budget too.");

  // Once it has been copied there is nothing left to offer, and the copy agrees.
  const copied = await services.copyBudgetFromPreviousMonth("2013-05");
  assert(copied.copiedCount === 1 && copied.skippedCount === 1, `Expected 1 copied and 1 skipped, got ${JSON.stringify(copied)}.`);
  const settled = await services.getBudgetPlan("2013-05", "2013-05-10");
  assert(settled.previousPlan.missingCount === 0, "Nothing should be missing once it has been copied.");
  assert(settled.previousPlan.lineCount === 2, "Last month still had two lines.");
});

test("a loan that has not started yet closes counting from its first month, not from today", async () => {
  const suffix = randomUUID().slice(0, 6);
  const startYear = new Date().getFullYear() + 3;
  const future = await services.createLoan({
    name: `QA future loan ${suffix}`,
    subcategoryId: await subcategoryId("Loan", "Personal"),
    principalAmountPaise: 5_00_000_00,
    startingOutstandingPaise: 5_00_000_00,
    startMonth: `${startYear}-02`,
    annualInterestRateBps: 1000,
    tenureMonths: 24,
    monthlyEmiPaise: 23_072_00
  });
  const loan = (await services.listLoans(false, "loan")).find((item) => item.id === future.id);
  assert(loan && loan.monthsLeft !== null && loan.monthsLeft >= 24, `Every EMI is still to come, got ${loan?.monthsLeft}.`);
  const last = addMonthsForTests(`${startYear}-02-01`, loan.monthsLeft - 1).slice(0, 7);
  assert(
    loan.closureMonth === last,
    `Started ${startYear}-02 with ${loan.monthsLeft} EMIs to go, it closes in ${last}, got ${loan.closureMonth}.`
  );

  // A loan already running still counts from this month, as it always did.
  const thisMonth = currentIsoDateForTests().slice(0, 7);
  const running = await services.createLoan({
    name: `QA running loan ${suffix}`,
    subcategoryId: await subcategoryId("Loan", "Personal"),
    principalAmountPaise: 5_00_000_00,
    startingOutstandingPaise: 5_00_000_00,
    startMonth: thisMonth,
    annualInterestRateBps: 1000,
    tenureMonths: 24,
    monthlyEmiPaise: 23_072_00
  });
  const now = (await services.listLoans(false, "loan")).find((item) => item.id === running.id);
  const expected = addMonthsForTests(`${thisMonth}-01`, (now?.monthsLeft ?? 0) - 1).slice(0, 7);
  assert(now?.closureMonth === expected, `A loan starting this month closes in ${expected}, got ${now?.closureMonth}.`);
});

test("the calculator does arithmetic in the usual order, never runs what is typed, and copies a plain amount", () => {
  const value = (text: string) => {
    const result = calculate(text);
    assert(result.ok, `"${text}" should have an answer, got ${JSON.stringify(result)}.`);
    return result.value;
  };
  const reason = (text: string) => {
    const result = calculate(text);
    return result.ok ? "ok" : result.reason;
  };

  // Precedence, brackets, a leading minus, and both the keypad's symbols and the keyboard's.
  assert(value("28000 + 4000 × 3") === 40000, "× comes before +.");
  assert(value("(28000 + 4000) * 3") === 96000, "Brackets come first.");
  assert(value("-500 + 2000") === 1500, "A leading minus is a negative number.");
  assert(value("1200 ÷ 4 − 100") === 200, "÷ and − from the keypad.");
  assert(value("10 / 4 - 1 x 2") === 0.5, "/, - and x from the keyboard.");
  assert(value("0.1 + 0.2") === 0.3, "Binary fractions are rounded away, so 0.1 + 0.2 is 0.3.");
  assert(value("₹1,45,000 - 12,574") === 132426, "A pasted rupee figure with Indian grouping reads as its number.");

  // Per cent as on a pocket calculator.
  assert(value("28000 + 10%") === 30800, "28000 + 10% adds ten per cent of 28000.");
  assert(value("28000 - 18%") === 22960, "28000 − 18% takes eighteen per cent off.");
  assert(value("2500 × 18%") === 450, "2500 × 18% is eighteen per cent of 2500.");
  assert(value("10%") === 0.1, "A percentage on its own is a fraction.");

  // A sum still being typed answers as far as it goes.
  assert(value("28000 +") === 28000, "A trailing operator is ignored while typing.");
  assert(value("(12 × (3 + 2") === 60, "Open brackets are closed while typing.");

  // What it cannot answer, it says why -- and it is never evaluated as code.
  assert(reason("") === "empty" && reason("   ") === "empty", "An empty box is empty, not wrong.");
  assert(reason("5 ÷ 0") === "divide-by-zero", "Dividing by zero is refused by name.");
  assert(reason("5 ÷ (2 - 2)") === "divide-by-zero", "So is dividing by a bracket that comes to zero.");
  assert(reason("1.2.3") === "invalid" && reason("5 )") === "invalid" && reason("2 × × 3") === "invalid", "Malformed sums are refused.");
  assert(reason("alert(1)") === "invalid" && reason("process.exit()") === "invalid", "Letters are refused, not run.");
  assert(reason("99999999 × 99999999") === "too-large", "An answer beyond exact rupees is refused.");
  assert(calculatorProblem(calculate("5 ÷ 0")) === "Can't divide by zero", "The refusal is worded.");
  assert(calculatorProblem(calculate("")) === "", "An empty box explains nothing.");

  // The copied figure is what an amount field takes: digits and at most two decimals.
  assert(plainAmount(40000) === "40000", "A whole answer copies without decimals.");
  assert(plainAmount(1234.5) === "1234.5" && plainAmount(1234.05) === "1234.05", "Paise copy as one or two decimals.");
  assert(plainAmount(10 / 3) === "3.33", "An answer is copied to the paisa.");
  assert(plainAmount(-250) === "-250", "A negative answer keeps its sign.");
});

test("fields of your own are checked by type, read back forgivingly, and turned to and from what a form holds", () => {
  const ok = (fields: unknown) => customFieldsSchema.safeParse(fields).success;
  const field = (type: string, value: string, extra: Record<string, unknown> = {}) => ({ id: `f-${type}`, label: `My ${type}`, type, value, ...extra });

  // Each type takes only its own kind of value.
  assert(ok([field("text", "Asha Rao"), field("date", "2027-03-31"), field("amount", "5000000"), field("number", "42.5")]), "Valid values pass.");
  assert(ok([field("notes", "Line one\nLine two"), field("sensitive", "CRN 88213")]), "Notes and sensitive values pass.");
  assert(!ok([field("date", "2027-02-30")]), "A day that does not exist is refused.");
  assert(!ok([field("amount", "50,000")]) && !ok([field("amount", "-5")]), "An amount is whole paise, digits only.");
  assert(!ok([field("number", "12abc")]), "A number is a number.");
  assert(!ok([field("text", "   ")]), "An empty value is refused by the server.");
  assert(!ok([{ ...field("text", "a"), label: "Nominee" }, { ...field("date", "2027-01-01"), id: "x", label: "nominee" }]), "Two fields with one name are refused.");
  assert(!ok(Array.from({ length: 21 }, (_, index) => ({ ...field("text", "a"), id: `f${index}`, label: `F${index}` }))), "Twenty fields is the most.");

  // A reminder only means something on a date.
  const parsed = customFieldsSchema.parse([field("text", "a", { remind: true }), field("date", "2027-01-01", { remind: true })]);
  assert(!("remind" in parsed[0]) && parsed[1].remind === true, "remind is kept on a date and dropped from anything else.");

  // What was stored by an older build is read without failing the record it sits on.
  assert(parseStoredCustomFields("not json").length === 0 && parseStoredCustomFields(null).length === 0, "Unreadable storage is no fields.");
  assert(parseStoredCustomFields(JSON.stringify([field("text", "kept"), field("amount", "oops")])).length === 1, "One bad field is dropped, the rest kept.");

  // The form: an amount is typed in rupees and stored in paise; an empty field is dropped.
  const drafts = [
    { ...newDraftField("Sum assured", "amount"), value: "50,00,000" },
    { ...newDraftField("Units", "number"), value: "1,250.5" },
    { ...newDraftField("Visa expiry", "date"), value: "2027-04-01", remind: true },
    newDraftField("Changed my mind", "text")
  ];
  const stored = fromDraftFields(drafts);
  assert(stored.length === 3, "A field left empty is dropped rather than refused.");
  assert(stored[0].value === "500000000", `50,00,000 rupees is 500000000 paise, got ${stored[0].value}.`);
  assert(stored[1].value === "1250.5", "A number keeps its decimals and loses its commas.");
  assert(stored[2].remind === true, "The reminder survives the trip to storage.");
  assert(toDraftFields(stored)[0].value === "5000000", "Back in the form the amount reads in rupees.");
  let refused = "";
  try {
    fromDraftFields([{ ...newDraftField("Units", "number"), value: "twelve" }]);
  } catch (error) {
    refused = (error as Error).message;
  }
  assert(refused.includes("Units"), `A bad value is refused in words that name the field, got "${refused}".`);
});

test("field suggestions put your own first, and the bell reminds only of dates asked for within thirty days", () => {
  const mine = (label: string, type: "text" | "date" = "text") => ({ id: label, label, type, value: "x" });
  const { yours, suggested } = fieldSuggestions(
    "policy",
    [[mine("Agent phone"), mine("Nominee")], [mine("Agent phone")], [mine("TPA")]],
    [{ label: "Sum assured" }]
  );
  assert(yours[0]?.label === "Agent phone" && yours.length === 2, `Your own fields come first, most used first: ${JSON.stringify(yours)}.`);
  assert(!yours.some((item) => item.label === "Nominee"), "A built-in name is offered once, as a suggestion.");
  assert(!suggested.some((item) => item.label === "Sum assured"), "A field already on the form is not offered again.");

  const today = "2026-12-05";
  const record = (fields: ReturnType<typeof mine>[]) => ({ id: "r1", name: "Goa trip", page: "vacations" as const, customFields: fields });
  const dated = (label: string, value: string, remind: boolean) => ({ id: label, label, type: "date" as const, value, remind });
  const due = customFieldReminders(
    [record([dated("Visa expiry", "2026-12-20", true), dated("Booked on", "2026-12-10", false), dated("Old", "2026-12-01", true), dated("Far", "2027-03-01", true)])],
    today
  );
  assert(due.length === 1 && due[0].field.label === "Visa expiry" && due[0].daysLeft === 15, `Only an asked-for date within 30 days reminds: ${JSON.stringify(due)}.`);

  const items = attentionItems({
    accounts: [],
    loans: [],
    subscriptions: [],
    uncategorizedCount: 0,
    cardAlertPercent: 30,
    remindable: [record([dated("Visa expiry", "2026-12-08", true)])],
    today
  });
  const item = items.find((entry) => entry.id.startsWith("field-"));
  assert(item?.label === "Visa expiry in 3 days" && item.page === "vacations" && item.tone === "danger", `The bell names it: ${JSON.stringify(item)}.`);
});

test("the bell's \"needs a category\" opens the transactions that need one", () => {
  const item = attentionItems({
    accounts: [], loans: [], subscriptions: [], uncategorizedCount: 2, cardAlertPercent: 30, today: "2026-12-05"
  }).find((entry) => entry.id === "uncategorized");
  assert(item?.page === "transactions" && item.filters?.status === "uncategorized", `Not the whole list: ${JSON.stringify(item)}.`);
});

test("books the iPhone's reminders on each bill's next real due date, past any cycle already paid", () => {
  const today = "2026-12-07";
  const card = (id: string, dueDay: number, lastPaymentOn: string | null, outstandingPaise = 500000) =>
    ({ id, name: `Card ${id}`, type: "credit_card", isArchived: false, outstandingPaise, paymentDueDay: dueDay, lastPaymentOn, customFields: [] }) as unknown as Account;
  const loan = (id: string, emiDueDay: number, lastEmiPaidOn: string | null) =>
    ({ id, name: `Loan ${id}`, isArchived: false, outstandingPaise: 100000, emiDueDay, lastEmiPaidOn }) as unknown as Loan;
  const autopay = (id: string, startDate: string, cadence: string, lastPaidOn: string | null, endDate = "2030-01-01") =>
    ({ id, name: `Autopay ${id}`, isArchived: false, status: "active", startDate, cadence, lastPaidOn, endDate }) as unknown as AutopaySubscription;

  const list = phoneReminders({
    accounts: [
      card("later", 20, null), // this month, still ahead
      card("passed", 3, null), // the 3rd has gone: next month's
      card("paid", 20, "2026-12-05"), // paid after November's due date: this cycle is settled
      card("clear", 20, null, 0) // nothing owed, nothing to remind about
    ],
    loans: [loan("short", 31, null)], // 31st in December, held to the 31st
    subscriptions: [
      autopay("quarterly", "2026-10-10", "quarterly", null), // Oct, Jan, Apr...: next is January
      autopay("ended", "2026-01-15", "monthly", null, "2026-12-01") // ends before its next debit
    ],
    policies: [
      { id: "renew", name: "Health cover", endDate: "2026-12-30" } as unknown as InsurancePolicy,
      { id: "far", name: "Term cover", endDate: "2027-09-01" } as unknown as InsurancePolicy
    ],
    remindable: [
      {
        id: "fd", name: "SBI FD", page: "investments",
        customFields: [
          { id: "m", label: "Maturity date", type: "date", value: "2026-12-10", remind: true },
          { id: "q", label: "Quiet date", type: "date", value: "2026-12-11" }
        ]
      }
    ],
    today
  });
  const byId = Object.fromEntries(list.map((item) => [item.id, item.dueDate]));
  assert(byId["card-later"] === "2026-12-20", `A due day still ahead this month: ${byId["card-later"]}.`);
  assert(byId["card-passed"] === "2027-01-03", `A due day already gone moves to next month: ${byId["card-passed"]}.`);
  assert(byId["card-paid"] === "2027-01-20", `A cycle already paid is passed over: ${byId["card-paid"]}.`);
  assert(!("card-clear" in byId), "A card with nothing owed has nothing to remind about.");
  assert(byId["emi-short"] === "2026-12-31", `An EMI on the 31st: ${byId["emi-short"]}.`);
  assert(byId["autopay-quarterly"] === "2027-01-10", `A quarterly debit falls in its own months: ${byId["autopay-quarterly"]}.`);
  assert(!("autopay-ended" in byId), "An autopay that ends first is not booked.");
  assert(byId["policy-renew"] === "2026-12-30" && !("policy-far" in byId), "A renewal inside the window is booked; one months away waits.");
  assert(byId["field-fd-m"] === "2026-12-10" && !("field-fd-q" in byId), "Only a dated field that asked for a reminder is booked.");
  const fd = list.find((item) => item.id === "field-fd-m");
  assert(fd?.what === "Maturity date, SBI FD" && fd.page === "investments", `It names the date and the record: ${JSON.stringify(fd)}.`);
  assert(list.every((item) => !/₹|\d{3,}/.test(item.what)), `No amount reaches a locked phone: ${JSON.stringify(list.map((item) => item.what))}.`);
  assert(list.map((item) => item.dueDate).join() === [...list.map((item) => item.dueDate)].sort().join(), "Soonest first.");
});

test("every record kind keeps its own fields, an edit without them leaves them, and the export leaves out sensitive values", async () => {
  const suffix = randomUUID().slice(0, 6);
  const fields = [
    { id: "f1", label: "Nominee", type: "text" as const, value: "Asha Rao" },
    { id: "f2", label: "Customer ID", type: "sensitive" as const, value: `SECRET-${suffix}` }
  ];
  const today = currentIsoDateForTests();

  const account = await services.createAccount({ name: `QA Fields ${suffix}`, type: "bank", startingBalancePaise: 0, customFields: fields });
  assert(account.customFields.length === 2, "An account keeps the fields it was created with.");
  const renamed = await services.updateAccount(account.id, { name: `QA Fields Renamed ${suffix}` });
  assert(renamed.customFields.length === 2, "An edit that does not send fields leaves them alone.");
  const cleared = await services.updateAccount(account.id, { customFields: [] });
  assert(cleared.customFields.length === 0, "An empty list clears them.");

  const policy = await services.createInsurancePolicy({
    kind: "health", name: `QA Fields Policy ${suffix}`, policyNumber: `F-${suffix}`,
    startDate: today, endDate: addYearsForTests(today, 1), cadence: "yearly", premiumPaise: 1_000_00, customFields: fields
  });
  const loan = await services.createLoan({
    name: `QA Fields Loan ${suffix}`, subcategoryId: await subcategoryId("Loan", "Personal"), principalAmountPaise: 1_00_000_00,
    startingOutstandingPaise: 1_00_000_00, startMonth: today.slice(0, 7), annualInterestRateBps: 1000, tenureMonths: 12,
    monthlyEmiPaise: 9_000_00, customFields: fields
  });
  const holding = await services.createInvestment({
    type: "mutual_funds", name: `QA Fields Fund ${suffix}`, investedPaise: 1_000_00, currentValuePaise: 1_000_00, customFields: fields
  });
  const trip = await services.createVacation({ name: `QA Fields Trip ${suffix}`, customFields: fields });
  for (const [kind, record] of [["policy", policy], ["loan", loan], ["investment", holding], ["trip", trip]] as const) {
    assert(record.customFields.map((field) => field.label).join() === "Nominee,Customer ID", `A ${kind} keeps its fields in order.`);
  }
  const updatedTrip = await services.updateVacation(trip.id, { customFields: [fields[0]] });
  assert(updatedTrip.customFields.length === 1, "Editing a trip's fields replaces them.");

  await assertRejects("a field with a bad amount", async () =>
    await services.updateLoan(loan.id, { customFields: [{ id: "x", label: "Fee", type: "amount", value: "ten" }] })
  );

  const exportModule = await import("../server/export.ts");
  const file = JSON.stringify(await exportModule.buildExport());
  assert(file.includes("Asha Rao"), "The export carries the person's own fields.");
  assert(!file.includes(`SECRET-${suffix}`), "A sensitive value never leaves in the export.");
});

test("a budget line blocked by an overlap is not counted as missing", async () => {
  // Last month budgeted a whole Type; this month budgets one SubType of it. The scopes differ,
  // so a set comparison would call the Type line missing -- but copying it is forbidden.
  const investmentType = await typeId("Investment");
  const types = await services.listCategoryTypes();
  const investment = types.find((type) => type.id === investmentType);
  const sub = investment?.subcategories[0];
  assert(sub, "Investment should have a SubType to block with.");
  await services.createBudgetLine({ month: "2013-08", scopeType: "type", scopeId: investmentType, amountPaise: 40_000_00 });
  await services.createBudgetLine({ month: "2013-09", scopeType: "subcategory", scopeId: sub.id, amountPaise: 9_000_00 });

  const plan = await services.getBudgetPlan("2013-09", "2013-09-10");
  assert(plan.previousPlan.lineCount === 1, "Last month had one line.");
  assert(plan.previousPlan.missingCount === 0, "A line that cannot be copied is not missing.");
  const copied = await services.copyBudgetFromPreviousMonth("2013-09");
  assert(copied.copiedCount === 0 && copied.skippedCount === 1, `The copy should agree with the count, got ${JSON.stringify(copied)}.`);
});

test("simple mode is stored as the app writes it, and saved on its own", async () => {
  const before = await services.getSettings();
  assert(before.simple_mode === undefined || before.simple_mode === "0" || before.simple_mode === "1",
    "simple_mode should only ever hold what the app writes.");

  await services.updateAppSettings({ cardUtilizationAlertPercent: 55, holdingGrouping: "month" });
  await services.updateAppSettings({ simpleMode: true });
  const on = await services.getSettings();
  assert(on.simple_mode === "1", "Turning simple mode on should store exactly \"1\".");
  assert(on.card_utilization_alert_percent === "55", "Saving simple mode must not disturb the card alert.");
  assert(on.holding_grouping === "month", "Saving simple mode must not disturb the holdings grouping.");

  await services.updateAppSettings({ cardUtilizationAlertPercent: 42 });
  assert((await services.getSettings()).simple_mode === "1", "Saving another setting must not disturb simple mode.");

  await services.updateAppSettings({ simpleMode: false });
  assert((await services.getSettings()).simple_mode === "0", "Turning it off should store exactly \"0\".");
});

test("a settings change the app did not write is refused", async () => {
  const before = (await services.getSettings()).simple_mode;
  await assertRejects("a simple mode that is not a boolean", async () =>
    services.updateAppSettings({ simpleMode: "yes" } as never)
  );
  await assertRejects("a settings change carrying nothing", async () => services.updateAppSettings({}));
  assert(
    (await services.getSettings()).simple_mode === before,
    "A refused settings change must leave the stored value where it was."
  );
});

test("correcting a starting balance shifts the balance by the same amount", async () => {
  const account = await services.createAccount({ name: "QA Reconcile Bank", type: "bank", startingBalancePaise: 10_000_00 });
  await services.createTransaction({
    date: "2012-06-02",
    accountId: account.id,
    method: "upi",
    typeId: await typeId("Expense"),
    subcategoryId: await subcategoryId("Expense", "Groceries"),
    amountPaise: 1_000_00,
    direction: "outflow",
    kind: "expense"
  });
  const balance = async () => (await services.listAccounts()).find((item) => item.id === account.id)?.balancePaise;
  assert(await balance() === 9_000_00, "Balance before the correction.");
  const updated = await services.updateAccount(account.id, { startingBalancePaise: 12_500_00 });
  assert(updated.startingBalancePaise === 12_500_00, "The starting balance should be stored.");
  assert(await balance() === 11_500_00, `Balance should move by the +2,500 correction, got ${await balance()}.`);
});

test("the transaction list filters to uncategorized rows", async () => {
  assert(state.bankId, "Bank should exist.");
  const base = { accountId: state.bankId, method: "upi" as const, direction: "outflow" as const, kind: "expense" as const };
  await services.createTransaction({ ...base, date: "2012-07-03", merchant: "QA mystery UPI", amountPaise: 321_00 });
  await services.createTransaction({ ...base, date: "2012-07-04", merchant: "QA known shop", typeId: await typeId("Expense"), subcategoryId: await subcategoryId("Expense", "Groceries"), amountPaise: 400_00 });
  const query = { status: "uncategorized", from: "2012-07-01", to: "2012-07-31" };
  const rows = await services.listTransactions(query);
  assert(rows.length === 1 && rows[0].merchant === "QA mystery UPI", "Only the uncategorized row should be listed.");
  assert((await services.summarizeTransactions(query)).count === 1, "Totals should use the same filter.");
  const csv = await services.exportTransactionsCsv(query);
  assert(csv.includes("QA mystery UPI") && !csv.includes("QA known shop"), "Export should use the same filter.");
});

// ---- Linked SIPs grow a mutual fund's Invested and Current value ----

function isoDaysFromToday(days: number) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

async function logSip(investmentId: string, date: string, amountPaise: number) {
  assert(state.bankId, "Bank should exist.");
  const created = (await services.createTransaction({
    date,
    accountId: state.bankId,
    method: "bank_transfer",
    merchant: "QA SIP",
    typeId: await typeId("Investment"),
    subcategoryId: await subcategoryId("Investment", "Mutual Funds"),
    amountPaise,
    direction: "outflow",
    kind: "investment",
    investmentId
  })).transaction;
  assert(created, "SIP should be created.");
  return created.id;
}

async function holding(id: string) {
  const item = (await services.listInvestments()).find((investment) => investment.id === id);
  assert(item, "Holding should be listed.");
  return item;
}

test("linked SIPs after the entered figures grow invested and current value once", async () => {
  const fund = await services.createInvestment({
    type: "mutual_funds",
    name: "QA Flexi Cap SIP",
    investedPaise: 1_20_000_00,
    currentValuePaise: 1_38_500_00
  });
  /* The rule is about SIPs dated after the figures were entered, not about the future. The
     as-of dates are wound back so there is room on both sides of them inside the past, which
     is where every transaction now has to live. */
  (await dbModule.db.prepare("UPDATE investments SET invested_as_of = ?, value_as_of = ? WHERE id = ? AND user_id = ?")
    .run(isoDaysFromToday(-40), isoDaysFromToday(-40), fund.id, dbModule.currentUserId()));

  // Already in the entered figures: two SIPs from before the day they were typed in.
  await logSip(fund.id, isoDaysFromToday(-50), 10_000_00);
  await logSip(fund.id, isoDaysFromToday(-40), 10_000_00);
  let item = await holding(fund.id);
  assert((await item).investedPaise === 1_20_000_00 &&(await  item).currentValuePaise === 1_38_500_00, "SIPs up to the as-of date are already in the entered figures.");
  assert((await item).sipsSinceCount === 0, "Nothing should be counted as added yet.");

  await logSip(fund.id, isoDaysFromToday(-20), 10_000_00);
  await logSip(fund.id, isoDaysFromToday(-5), 5_000_00);
  item = await holding(fund.id);
  assert((await item).investedPaise === 1_35_000_00, `Invested should grow by 15,000, got ${(await item).investedPaise}.`);
  assert((await item).currentValuePaise === 1_53_500_00, `Current value should grow by 15,000, got ${(await item).currentValuePaise}.`);
  assert((await item).gainPaise === 18_500_00, "A SIP buys units worth what was paid, so the gain is unchanged.");
  assert((await item).sipsSinceCount === 2 &&(await  item).sipsSincePaise === 15_000_00, "The card should know 2 SIPs worth 15,000 were added.");
  assert((await item).enteredInvestedPaise === 1_20_000_00, "The entered figure is kept separately.");
});

test("editing a holding resets only the figure that changed", async () => {
  const fund = await services.createInvestment({
    type: "mutual_funds",
    name: "QA Index SIP",
    investedPaise: 50_000_00,
    currentValuePaise: 55_000_00
  });
  // Entered 60 days ago; one SIP has run since.
  const enteredOn = isoDaysFromToday(-60);
  (await dbModule.db
    .prepare("UPDATE investments SET invested_as_of = ?, value_as_of = ? WHERE id = ?")
    .run(enteredOn, enteredOn, fund.id));
  await logSip(fund.id, isoDaysFromToday(-30), 5_000_00);
  const before = await holding(fund.id);
  assert((await before).investedPaise === 55_000_00 &&(await  before).currentValuePaise === 60_000_00, "SIP counted before editing.");

  // Saving the form unchanged (it shows the grown figures) must not change anything.
  await services.updateInvestment(fund.id, {
    name: "QA Index SIP (renamed)",
    investedPaise:(await  before).investedPaise,
    currentValuePaise:(await  before).currentValuePaise
  });
  const unchanged = await holding(fund.id);
  assert((await unchanged).investedPaise === 55_000_00 &&(await  unchanged).currentValuePaise === 60_000_00, "An unchanged save keeps the SIP.");
  assert((await unchanged).sipsSinceCount === 1 &&(await  unchanged).investedAsOf === enteredOn, "An unchanged save keeps the SIP baseline.");

  // Today's statement value already includes last month's SIP; Invested is left alone.
  await services.updateInvestment(fund.id, { currentValuePaise: 62_000_00 });
  const revalued = await holding(fund.id);
  assert((await revalued).currentValuePaise === 62_000_00, `The typed value should stand as is, got ${(await revalued).currentValuePaise}.`);
  assert((await revalued).valueAsOf === isoDaysFromToday(0), "The value baseline moves to today.");
  assert((await revalued).investedPaise === 55_000_00 &&(await  revalued).investedAsOf === enteredOn, "Invested still counts the SIP.");

  /* "Later" means after the baseline, which a transaction can only be inside the past now. The
     value baseline is nudged back a day so today's SIP sits after it. */
  (await dbModule.db.prepare("UPDATE investments SET value_as_of = ? WHERE id = ? AND user_id = ?")
    .run(isoDaysFromToday(-1), fund.id, dbModule.currentUserId()));
  await logSip(fund.id, isoDaysFromToday(0), 5_000_00);
  const later = await holding(fund.id);
  assert((await later).currentValuePaise === 67_000_00 &&(await  later).investedPaise === 60_000_00, "A later SIP lifts both figures again.");
});

test("SIP growth follows deletes, feeds net worth and works for older holdings", async () => {
  const fund = await services.createInvestment({
    type: "mutual_funds",
    name: "QA Older Fund",
    investedPaise: 10_000_00,
    currentValuePaise: 11_000_00
  });
  // A holding from before this change has no as-of dates and was added some time ago.
  (await dbModule.db
    .prepare("UPDATE investments SET invested_as_of = NULL, value_as_of = NULL, created_at = '2026-01-10 06:00:00' WHERE id = ?")
    .run(fund.id));
  const worthBefore = (await services.getWealthSummary()).netWorth.investmentsPaise;
  await logSip(fund.id, "2026-01-05", 1_000_00);
  const sipId = await logSip(fund.id, "2026-02-05", 2_000_00);
  const item = await holding(fund.id);
  assert((await item).investedAsOf === "2026-01-10", `An older holding counts from the day it was added, got ${(await item).investedAsOf}.`);
  assert((await item).investedPaise === 12_000_00 &&(await  item).currentValuePaise === 13_000_00, "Only the SIP after it was added counts.");
  assert(
    (await services.getWealthSummary()).netWorth.investmentsPaise === worthBefore + 2_000_00,
    "Net worth should use the grown current value."
  );
  await services.deleteTransaction(await sipId);
  const after = await holding(fund.id);
  assert((await after).investedPaise === 10_000_00 &&(await  after).currentValuePaise === 11_000_00, "Deleting the SIP takes it back out.");
});

// ---- Loan logic review ----

function currentMonthIso() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

function shiftMonthIso(month: string, count: number) {
  const [year, index] = month.split("-").map(Number);
  const date = new Date(year, index - 1 + count, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

async function payEmi(loanId: string, date: string, amountPaise: number, subName = "Personal", type: "emi" | "prepayment" = "emi") {
  assert(state.bankId, "Bank should exist.");
  return await services.createTransaction({
    date,
    accountId: state.bankId,
    method: "bank_transfer",
    merchant: "QA loan payment",
    typeId: await typeId("Loan"),
    subcategoryId: await subcategoryId("Loan", subName),
    amountPaise,
    direction: "outflow",
    kind: "emi",
    loanId,
    loanPaymentType: type
  });
}

test("suggested EMI matches the reducing-balance formula", async () => {
  const { calculateEmiPaise } = await import("../shared/finance.ts");
  const P = 8_00_000_00;
  const r = 900 / 10_000 / 12;
  const expected = Math.ceil(Math.round((P * r * (1 + r) ** 60) / ((1 + r) ** 60 - 1)) / 100) * 100;
  assert(calculateEmiPaise(P, 900, 60) === expected, `EMI for 8L at 9% over 60 months should be ${expected}.`);
  assert(calculateEmiPaise(P, 900, 60) === 16_607_00, "It should be the ₹16,607 banks quote for 8L at 9% over 5 years.");
  assert(calculateEmiPaise(1_20_000_00, 0, 12) === 10_000_00, "A zero-interest loan divides evenly.");
  assert(calculateEmiPaise(0, 900, 12) === 0 && calculateEmiPaise(1_000_00, 900, 0) === 0, "Missing inputs give no suggestion.");
});

test("an EMI that cannot cover the interest is refused up front", async () => {
  const terms = {
    name: "QA Underwater Loan",
    subcategoryId: await subcategoryId("Loan", "Personal"),
    principalAmountPaise: 10_00_000_00,
    startingOutstandingPaise: 10_00_000_00,
    startMonth: "2026-01",
    annualInterestRateBps: 1200,
    tenureMonths: 60,
    monthlyEmiPaise: 9_000_00
  };
  await assertRejectsWithMessage("create with EMI below interest", async () => await services.createLoan(await terms), "doesn't cover the ₹10,000 monthly interest");
  const ok = await services.createLoan({ ...terms, name: "QA Healthy Loan", monthlyEmiPaise: 22_300_00 });
  await assertRejectsWithMessage(
    "edit rate so EMI no longer covers interest",
    async () => await services.updateLoan(ok.id, { annualInterestRateBps: 3000 }),
    "doesn't cover"
  );
});

test("a final EMI above the payoff closes the loan", async () => {
  const loan = await services.createLoan({
    name: "QA Nearly Done Loan",
    subcategoryId: await subcategoryId("Loan", "Personal"),
    principalAmountPaise: 2_00_000_00,
    startingOutstandingPaise: 12_000_00,
    startMonth: "2023-01",
    annualInterestRateBps: 1200,
    tenureMonths: 36,
    monthlyEmiPaise: 6_643_00
  });
  await payEmi(loan.id, "2026-01-05", 6_643_00);
  const mid = (await services.listLoans(true)).find((item) => item.id === loan.id);
  assert(mid && mid.outstandingPaise === 12_000_00 - (6_643_00 - 120_00), "First EMI: 120 interest on 12,000, the rest principal.");
  // Payoff is now about 5,531.77; the regular EMI of 6,643 must still be accepted and close it.
  await payEmi(loan.id, "2026-02-05", 6_643_00);
  const closed = (await services.listLoans(true)).find((item) => item.id === loan.id);
  assert(closed?.outstandingPaise === 0, `The final EMI should close the loan, left ${closed?.outstandingPaise}.`);
  assert(closed.monthsLeft === 0 && closed.closureMonth === null, "A closed loan has no months left or closure month.");
  assert(closed.principalPaidPaise === 2_00_000_00, "All the principal is repaid.");

  const other = await services.createLoan({
    name: "QA Overpaid Loan",
    subcategoryId: await subcategoryId("Loan", "Personal"),
    principalAmountPaise: 50_000_00,
    startingOutstandingPaise: 5_000_00,
    startMonth: "2025-01",
    annualInterestRateBps: 1200,
    tenureMonths: 12,
    monthlyEmiPaise: 4_443_00
  });
  await assertRejectsWithMessage("overpay beyond an EMI", async () => await payEmi(other.id, "2026-03-05", 9_000_00), "The payoff on this loan is about ₹5,050");
});

test("months left and closure month follow the balance and this month's EMI", async () => {
  // Contract says it should be over, but money is still owed: months left must come from the balance.
  const loan = await services.createLoan({
    name: "QA Overrun Loan",
    subcategoryId: await subcategoryId("Loan", "Home"),
    principalAmountPaise: 5_00_000_00,
    startingOutstandingPaise: 1_00_000_00,
    startMonth: "2019-01",
    annualInterestRateBps: 900,
    tenureMonths: 60,
    monthlyEmiPaise: 10_000_00
  });
  const r = 900 / 10_000 / 12;
  const expectedLeft = (outstanding: number) => Math.ceil(-Math.log(1 - (outstanding * r) / 10_000_00) / Math.log(1 + r));
  const before = (await services.listLoans(true)).find((item) => item.id === loan.id);
  assert(before?.monthsLeft === expectedLeft(1_00_000_00), `Expected ${expectedLeft(1_00_000_00)} months left, got ${before?.monthsLeft}.`);
  // Nothing paid this month: the remaining EMIs start this month.
  assert(
    before.closureMonth === shiftMonthIso(currentMonthIso(), before.monthsLeft - 1),
    `Closure should be ${shiftMonthIso(currentMonthIso(), before.monthsLeft - 1)}, got ${before.closureMonth}.`
  );
  await payEmi(loan.id, `${currentMonthIso()}-01`, 10_000_00, "Home");
  const after = (await services.listLoans(true)).find((item) => item.id === loan.id);
  assert(after?.monthsLeft === expectedLeft(after.outstandingPaise), "Months left follows the new balance.");
  assert(
    after.closureMonth === shiftMonthIso(currentMonthIso(), after.monthsLeft),
    `With this month paid, the remaining EMIs start next month: expected ${shiftMonthIso(currentMonthIso(), after.monthsLeft)}, got ${after.closureMonth}.`
  );
});

test("archived loans with a balance still count as owed", async () => {
  const owed = await services.createLoan({
    name: "QA Archived But Owed",
    subcategoryId: await subcategoryId("Loan", "Other"),
    principalAmountPaise: 1_00_000_00,
    startingOutstandingPaise: 40_000_00,
    startMonth: "2025-06",
    annualInterestRateBps: 1000,
    tenureMonths: 24,
    monthlyEmiPaise: 4_700_00
  });
  const before = (await services.getWealthSummary()).netWorth.liabilitiesPaise;
  await services.updateLoan(owed.id, { isArchived: true });
  /* Filing a loan away puts it under Closed on the page; it does not stop the money being owed.
     The two readings are separate on purpose, and this is the one that counts in net worth. */
  assert((await services.getWealthSummary()).netWorth.liabilitiesPaise === before, "Filing a loan away must not make a debt disappear.");
  await services.updateLoan(owed.id, { startingOutstandingPaise: 0 });
  assert(
    (await services.getWealthSummary()).netWorth.liabilitiesPaise === before - 40_000_00,
    "A paid-off archived loan no longer counts."
  );
});

test("bonds are an investment type with their own allocation slice", async () => {
  const bondBank = await services.createAccount({
    name: `QA Bond Bank ${Date.now().toString().slice(-5)}`, type: "bank", startingBalancePaise: 0
  });
  const bond = await services.createInvestment({
    type: "bonds", name: "QA RBI Floating Rate Bond", investedPaise: 1_00_000_00,
    purchaseDate: firstOfMonthsAgoForTests(1), payoutFrequency: "monthly",
    payoutAmountPaise: 3_150_00, payoutDay: 1, payoutAccountId: bondBank.id,
    payoutEndDate: fiveYearsOutForTests()
  });
  assert(bond.type === "bonds" && bond.typeLabel === "Bonds", "A bond holding should be stored with its label.");
  assert(bond.currentValuePaise === bond.investedPaise, "A bond is worth what went into it; its coupon is interest, not growth.");
  await runPayoutScheduleForTests(bond.id);
  const bondAfter = (await services.listInvestments()).find((item) => item.id === bond.id);
  assert(bondAfter?.payoutCreditedPaise === 3_150_00, `One coupon should read as 3,150 earned, got ${bondAfter?.payoutCreditedPaise}.`);
  const slice = (await services.getWealthSummary()).allocation.find((segment) => segment.key === "bonds");
  // The principal, not the value: the coupon it has paid is already sitting in the Cash slice.
  assert(slice?.label === "Bonds" && slice.valuePaise >= 1_00_000_00, "Bonds should get their own allocation slice.");
  const constraint = (await dbModule.db
    .prepare(
      `SELECT pg_get_constraintdef(c.oid) AS definition
         FROM pg_constraint c JOIN pg_class t ON t.oid = c.conrelid
        WHERE t.relname = 'investments' AND c.contype = 'c'
          AND pg_get_constraintdef(c.oid) LIKE '%bonds%'`
    )
    .get()) as { definition: string } | undefined;
  assert(constraint?.definition.includes("'bonds'"), "The investments table should accept bonds.");
});

test("a loan whose balance has not moved has paid no interest here", async () => {
  // The old reading worked history out from the calendar: a loan three months old was assumed to
  // have paid three EMIs, and "EMIs due minus the principal drop" booked the lot as interest --
  // even at 0%, where there is no interest to book. Interest now follows the principal that
  // actually came off, so a balance that has not moved carries none of it, at any rate.
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth() - 2, 1);
  const startMonth = `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, "0")}`;

  for (const [label, rateBps, emiPaise] of [["0%", 0, 500_00], ["12%", 1200, 528_00]] as const) {
    const loan = await services.createLoan({
      name: `QA unmoved ${label} loan`,
      subcategoryId: await subcategoryId("Loan", "Personal"),
      principalAmountPaise: 5_000_00,
      startingOutstandingPaise: 5_000_00,
      startMonth,
      annualInterestRateBps: rateBps,
      tenureMonths: 10,
      monthlyEmiPaise: emiPaise
    });
    const summary = (await services.listLoans(true)).find((item) => item.id === loan.id);
    assert(summary, `The ${label} loan should be listed.`);
    assert(
      summary.monthsElapsed === 0,
      `Nothing has come off the ${label} loan, so no instalment is behind it; got ${summary.monthsElapsed}.`
    );
    assert(
      summary.estimatedHistoricalInterestPaidPaise === 0 && summary.interestPaidPaise === 0,
      `The ${label} loan must show no interest paid, got ${summary.interestPaidPaise}.`
    );
    assert(
      summary.outstandingPaise === 5_000_00,
      `The ${label} loan still owes the whole principal, got ${summary.outstandingPaise}.`
    );
  }

  // And when the balance has moved, the interest is the schedule's, not a guess from the calendar.
  const moved = await services.createLoan({
    name: "QA moved 12% loan",
    subcategoryId: await subcategoryId("Loan", "Personal"),
    principalAmountPaise: 5_000_00,
    startingOutstandingPaise: 4_000_00,
    startMonth,
    annualInterestRateBps: 1200,
    tenureMonths: 10,
    monthlyEmiPaise: 528_00
  });
  const movedSummary = (await services.listLoans(true)).find((item) => item.id === moved.id);
  assert(movedSummary, "The moved loan should be listed.");
  const gap = 5_000_00 - 4_000_00;
  let balance = 5_000_00;
  let repaid = 0;
  let runningInterest = 0;
  let months = 0;
  let scheduled = 0;
  let closest = gap;
  for (let instalment = 1; instalment <= 10; instalment += 1) {
    const interest = Math.round(balance * 0.01);
    const principal = 528_00 - interest;
    balance -= principal;
    repaid += principal;
    runningInterest += interest;
    if (Math.abs(repaid - gap) <= closest) {
      closest = Math.abs(repaid - gap);
      months = instalment;
      scheduled = runningInterest;
    }
    if (repaid >= gap) break;
  }
  assert(
    movedSummary.monthsElapsed === months,
    `The moved loan is ${months} instalments in, got ${movedSummary.monthsElapsed}.`
  );
  assert(
    movedSummary.estimatedHistoricalInterestPaidPaise === scheduled,
    `Its interest should be the schedule's ${scheduled}, got ${movedSummary.estimatedHistoricalInterestPaidPaise}.`
  );
});

test("whole-rupee headline figures round and never show paise", async () => {
  const cases: Array<[number, string]> = [
    [1_23_456_49, "₹1,23,456"],
    [1_23_456_50, "₹1,23,457"],
    [99, "₹1"],
    [0, "₹0"],
    [-4_56_78, "-₹457"],
    [10_00_00_000_00, "₹10,00,00,000"]
  ];
  for (const [paise, expected] of cases) {
    const shown = formatINRWhole(paise).replace(/\u00a0/g, " ");
    assert(shown === expected, `formatINRWhole(${paise}) should be ${expected}, got ${shown}`);
    assert(!/\.\d/.test(shown), `formatINRWhole(${paise}) must not show paise`);
  }
  assert(formatINR(1_23_456_49).endsWith(".49"), "Row figures keep their paise.");
});

test("a card paid ahead of its cycle says so instead of printing a negative at 0%", async () => {
  /* The owner's own card: the EMIs still stand, and the cycle's own spending is in credit. */
  const ahead = outstandingSplit(-41_213_00, 55_000_00);
  assert(ahead.show, "A card with EMIs running and a positive total still shows its split.");
  assert(ahead.spendPercent === 0, `The bar clamps a negative share to 0, got ${ahead.spendPercent}.`);

  const said = outstandingSpendLabel(ahead).replace(/\u00a0/g, " ");
  assert(!said.includes("-₹"), `A paid-ahead cycle must not print a negative amount, got "${said}".`);
  assert(!/\b0%/.test(said), `A paid-ahead cycle must not print 0%, got "${said}".`);
  assert(said.includes("Paid ahead"), `A paid-ahead cycle should say so, got "${said}".`);
  assert(said.includes("₹41,213"), `It should still say how much, got "${said}".`);

  /* And the ordinary case is untouched: a cycle with spending on it reads as it always did. */
  const normal = outstandingSpendLabel(outstandingSplit(30_000_00, 10_000_00)).replace(/\u00a0/g, " ");
  assert(normal === "Monthly spends 75% · ₹30,000", `An ordinary cycle should be unchanged, got "${normal}".`);

  /* Zero is not negative: a cycle with nothing on it is still "monthly spends", not "paid ahead". */
  const none = outstandingSpendLabel(outstandingSplit(0, 10_000_00)).replace(/\u00a0/g, " ");
  assert(none === "Monthly spends 0% · ₹0", `A cycle with no spending should read plainly, got "${none}".`);
});

test("an account card says overdrawn, over and the real share in plain words", () => {
  const plain = (text: string) => text.replace(/\u00a0/g, " ");

  /* A negative balance is not money available: it is money the bank is owed. */
  const overdrawn = balanceHeadline(-26_900_00);
  assert(overdrawn.paise === 26_900_00 && overdrawn.word === "overdrawn", `A negative balance should read as overdrawn, got ${JSON.stringify(overdrawn)}.`);
  const healthy = balanceHeadline(3_67_400_00);
  assert(healthy.paise === 3_67_400_00 && healthy.word === "available", `A positive balance is available, got ${JSON.stringify(healthy)}.`);
  const empty = balanceHeadline(0);
  assert(empty.paise === 0 && empty.word === "available", `Zero is available, not overdrawn, got ${JSON.stringify(empty)}.`);

  /* A card past its limit has nothing left, and how far past is the fact worth printing. */
  const past = plain(cardRoomLabel(3_03_448_00, 2_00_000_00, 0));
  assert(past === "₹1,03,448 over", `A card past its limit should say how far over, got "${past}".`);
  const room = plain(cardRoomLabel(5_252_00, 1_50_000_00, 1_44_748_00));
  assert(room === "₹1,44,748 left", `A card under its limit still says what is left, got "${room}".`);
  const exact = plain(cardRoomLabel(1_00_000_00, 1_00_000_00, 0));
  assert(exact === "₹0 left", `A card exactly at its limit has nothing left and is not over, got "${exact}".`);

  /* The utilisation panel and the card must print the same percentage for the same card. */
  const over = limitShareLabel(3_03_448_00, 2_00_000_00);
  assert(over === "152%", `The panel should not stop counting at 100, got "${over}".`);
  const small = limitShareLabel(5_252_00, 1_50_000_00);
  assert(small === "4%", `The panel should round like the card does, got "${small}".`);
});

// ---------------------------------------------------------------------------
// Money lent out: it leaves an account and comes back, and is never spending or income.

async function lendingFixture(startingPaise = 1_00_000_00) {
  const suffix = Math.random().toString(36).slice(2, 8);
  const bank = await services.createAccount({ name: `QA Lend Bank ${suffix}`, type: "bank", startingBalancePaise: startingPaise });
  const today = currentIsoDateForTests();
  const month = today.slice(0, 7);
  const balance = async () => (await services.listAccounts(true)).find((item) => item.id === bank.id)?.balancePaise;
  const report = async () => await services.getMonthlyReport(bank.id, month);
  const lent = async (id: string) => (await services.listLentLoans()).find((item) => item.id === id);
  const repay = (lentLoanId: string | undefined, amountPaise: number, accountId = bank.id) =>
    services.createTransaction({
      date: today, accountId, method: "upi", typeId: "type_loan", subcategoryId: "sub_loan_repaid",
      amountPaise, direction: "inflow", kind: "transfer", ...(lentLoanId ? { lentLoanId } : {})
    });
  return { suffix, bank, today, balance, report, lent, repay };
}

test("lending money moves the balance, and the repayment is neither spending nor income", async () => {
  const { suffix, bank, today, balance, report, lent, repay } = await lendingFixture();
  const liabilitiesBefore = (await services.getWealthSummary()).liabilitiesPaise;

  const loan = await services.createLentLoan({ name: `QA Ravi ${suffix}`, amountPaise: 40_000_00, lentOn: today, accountId: bank.id });
  assert(await balance() === 60_000_00, `Lending 40,000 from 1,00,000 should leave 60,000, left ${await balance()}.`);
  const written = (await services.listTransactions({ accountId: bank.id })).find((item) => item.subcategoryId === "sub_loan_lent");
  assert(written?.direction === "outflow" && written.amountPaise === 40_000_00, "The lending should be written to the ledger as Loan > Lent.");

  let figures = await report();
  assert(figures.totalOutflowPaise === 0 && figures.totalSpendingPaise === 0, `Lending is not spending, report said out ${figures.totalOutflowPaise}, spent ${figures.totalSpendingPaise}.`);
  assert((await lent(loan.id))?.owedPaise === 40_000_00, "All of it is owed before anything comes back.");

  await repay(loan.id, 15_000_00);
  assert(await balance() === 75_000_00, `A 15,000 repayment should bring the balance to 75,000, it is ${await balance()}.`);
  figures = await report();
  assert(figures.totalInflowPaise === 0, `A repayment is not income, report said in ${figures.totalInflowPaise}.`);
  const after = await lent(loan.id);
  assert(after?.repaidPaise === 15_000_00 && after.owedPaise === 25_000_00, `25,000 should still be owed, got ${JSON.stringify(after)}.`);

  await assertRejectsWithMessage("repay more than owed", () => repay(loan.id, 30_000_00), "more than");
  assert((await services.getWealthSummary()).liabilitiesPaise === liabilitiesBefore, "Money lent out is not a loan the owner owes.");
});

test("a loan already recorded takes nothing out, and an old Other income repayment can be re-filed", async () => {
  const { suffix, bank, today, balance, report, lent } = await lendingFixture();
  const old = await services.createTransaction({
    date: today, accountId: bank.id, method: "upi", typeId: "type_income", subcategoryId: "sub_other_income",
    amountPaise: 5_000_00, direction: "inflow", kind: "income"
  });
  assert((await report()).totalInflowPaise === 5_000_00, "Filed as Other income, the repayment counted as income.");

  const loan = await services.createLentLoan({ name: `QA Old ${suffix}`, amountPaise: 40_000_00, lentOn: today, accountId: bank.id, alreadyRecorded: true });
  assert(await balance() === 1_05_000_00, `An already recorded loan must not take the money out again, balance ${await balance()}.`);

  await services.updateTransaction(old.transaction.id, {
    typeId: "type_loan", subcategoryId: "sub_loan_repaid", kind: "transfer", direction: "inflow", lentLoanId: loan.id
  });
  assert((await report()).totalInflowPaise === 0, "Re-filed as Loan repaid, it stops counting as income.");
  assert((await lent(loan.id))?.owedPaise === 35_000_00, "The re-filed repayment comes off what is owed.");
});

test("a repayment names its lent loan, comes into a bank, and Loan keeps its own kinds", async () => {
  const { suffix, bank, today, repay } = await lendingFixture();
  const loan = await services.createLentLoan({ name: `QA Rules ${suffix}`, amountPaise: 10_000_00, lentOn: today, accountId: bank.id });
  await assertRejectsWithMessage("repayment with no loan", () => repay(undefined, 1_000_00), "lent loan");

  const card = await services.createAccount({ name: `QA Lend Card ${suffix}`, type: "credit_card", startingBalancePaise: 0, creditLimitPaise: 50_000_00 });
  await assertRejectsWithMessage(
    "repayment onto a card",
    () => services.createTransaction({
      date: today, accountId: card.id, method: "credit_card", typeId: "type_loan", subcategoryId: "sub_loan_repaid",
      amountPaise: 1_000_00, direction: "inflow", kind: "transfer", lentLoanId: loan.id
    }),
    "bank account"
  );
  await assertRejects("a Personal loan filed as a transfer", () => services.createTransaction({
    date: today, accountId: bank.id, method: "upi", typeId: "type_loan", subcategoryId: "sub_personal_loan",
    amountPaise: 1_000_00, direction: "outflow", kind: "transfer"
  }));
});

test("editing a lent loan moves its ledger entry, and deleting it keeps the ledger", async () => {
  const { suffix, bank, today, balance, lent, repay } = await lendingFixture();
  const loan = await services.createLentLoan({ name: `QA Edit ${suffix}`, amountPaise: 40_000_00, lentOn: today, accountId: bank.id });
  await services.updateLentLoan(loan.id, { name: `QA Edited ${suffix}`, amountPaise: 45_000_00, lentOn: today });
  assert(await balance() === 55_000_00, `Raising the loan to 45,000 should take 45,000 in all, balance ${await balance()}.`);
  assert((await lent(loan.id))?.name === `QA Edited ${suffix}`, "The new name should be kept.");

  await repay(loan.id, 5_000_00);
  await services.deleteLentLoan(loan.id);
  assert(!(await lent(loan.id)), "A deleted lent loan leaves the list.");
  assert(await balance() === 60_000_00, `Deleting the loan must leave the money that moved where it is, balance ${await balance()}.`);
});

// ---------------------------------------------------------------------------
// A bill split with people: all of it leaves the account, one share of it is spending, and the
// rest is added to what each person owes in Loans.

async function billFixture() {
  const fixture = await lendingFixture();
  const people = (...names: string[]) => names.map((name) => `${name} ${fixture.suffix}`);
  const pay = (amountPaise: number, sharedWith: Array<{ name: string; amountPaise: number }>, more: Record<string, unknown> = {}) =>
    services.createTransaction({
      date: fixture.today, accountId: fixture.bank.id, method: "upi", merchant: `QA Party ${fixture.suffix}`,
      typeId: "type_expense", subcategoryId: "sub_dining_food", amountPaise, direction: "outflow", kind: "expense", sharedWith, ...more
    });
  const owing = async (name: string) => (await services.listLentLoans()).filter((loan) => loan.name.toLowerCase() === name.toLowerCase());
  return { ...fixture, people, pay, owing };
}

test("a bill shares out equally, keeps what was typed, and asks nobody for an odd paisa", () => {
  const same = (got: unknown, want: unknown, what: string) => assert(JSON.stringify(got) === JSON.stringify(want), `${what}: ${JSON.stringify(got)}`);
  same(shareOut(5_000_00, [null, null, null, null, null]), { amounts: [1_000_00, 1_000_00, 1_000_00, 1_000_00, 1_000_00], leftPaise: 0 }, "5,000 between 5");
  same(shareOut(1_000_00, [null, null, null]), { amounts: [333_34, 333_33, 333_33], leftPaise: 0 }, "The first takes the odd paisa");
  same(shareOut(5_000_00, [null, 2_000_00, null, null]), { amounts: [1_000_00, 2_000_00, 1_000_00, 1_000_00], leftPaise: 0 }, "The rest share what a typed amount leaves");
  same(shareOut(5_000_00, [1_000_00, 3_000_00]).leftPaise, 1_000_00, "Typed short");
  same(shareOut(5_000_00, [null, 6_000_00]), { amounts: [0, 6_000_00], leftPaise: -1_000_00 }, "Typed past the bill");
});

test("the split form counts people, keeps names, and says what is wrong before it is saved", () => {
  let split = setPeopleCount(newSplit(), 5);
  assert(peopleCount(split) === 5 && split.people.length === 4, "Five with you is four names.");
  for (const name of ["Ramesh", "Anita", " ramesh ", "Farhan", "Leela"]) split = addPerson(split, name);
  assert(split.people.map((person) => person.name).join() === "Ramesh,Anita,Farhan,Leela", `Each name once, got ${split.people.map((person) => person.name)}.`);

  const five = readSplit(split, 5_000_00);
  assert(five.problem === null && five.minePaise === 1_000_00 && five.sharedWith.every((share) => share.amountPaise === 1_000_00), `1,000 each, got ${JSON.stringify(five)}.`);

  const out = setWithMe(split, false);
  assert(peopleCount(out) === 5 && out.people.length === 5, "Without you it is still five, so there is one more to name.");
  assert(readSplit(out, 5_000_00).minePaise === 0, "And none of it is yours.");
  assert(readSplit(out, 5_000_00).problem?.includes("Name everyone"), "A row without a name cannot be saved.");
  assert(setWithMe(out, true).people.length === 4, "Back in, you take the row nobody was named on.");
  const fiveNamed = addPerson(out, "Kiran");
  assert(setWithMe(fiveNamed, true).people.length === 5, "But nobody already named is dropped for you.");

  const amount = (name: string, typed: string) => ({
    ...split, people: split.people.map((person) => (person.name === name ? { ...person, amount: typed } : person))
  });
  const more = readSplit(amount("Anita", "2,000"), 5_000_00);
  assert(more.minePaise === 750_00 && more.peoplePaise.join() === "75000,200000,75000,75000", `The rest share 3,000, got ${JSON.stringify(more)}.`);
  assert(readSplit(amount("Anita", "6000"), 5_000_00).problem?.includes("more than the bill"), "Too much is refused.");
  assert(readSplit(amount("Anita", "0"), 5_000_00).problem?.includes("Give Anita an amount"), "So is a share of nothing.");
  assert(readSplit({ withMe: true, mine: "100", people: [{ key: 1, name: "Ramesh", amount: "200" }] }, 1_000_00).problem?.includes("not given to anyone"), "And money nobody has.");
  assert(readSplit({ ...split, people: split.people.map((person) => ({ ...person, name: "Ramesh" })) }, 5_000_00).problem?.includes("twice"), "And one person twice.");
});

test("a saved split opens as it was: equal shares stay open, typed ones stay typed", () => {
  const equal = splitFromBill({ amountPaise: 1_000_00, sharedWith: [{ name: "Anita", amountPaise: 333_33 }, { name: "Ramesh", amountPaise: 333_33 }] })!;
  assert(equal.withMe && equal.mine === "" && equal.people.every((person) => person.amount === ""), `Equal shares are left open, got ${JSON.stringify(equal)}.`);
  assert(readSplit(equal, 1_500_00).minePaise === 500_00, "So a corrected amount is shared out again.");
  const typed = splitFromBill({ amountPaise: 1_000_00, sharedWith: [{ name: "Anita", amountPaise: 700_00 }] })!;
  assert(typed.mine === "300.00" && typed.people[0].amount === "700.00", `Uneven ones are kept, got ${JSON.stringify(typed)}.`);
  const others = splitFromBill({ amountPaise: 1_000_00, sharedWith: [{ name: "Anita", amountPaise: 1_000_00 }] })!;
  assert(!others.withMe, "A bill all owed by others was not shared by you.");
  assert(splitFromBill({ amountPaise: 1_000_00, sharedWith: [] }) === null, "A bill that was not split is not.");
});

test("Ask says what is left and which bills it is for, and the last group can be picked again", async () => {
  const { pay, people, owing, repay, suffix, today } = await billFixture();
  const [ramesh, anita, leela] = people("Ramesh", "Anita", "Leela");
  const earlier = new Date(Date.parse(today) - 9 * 86_400_000).toISOString().slice(0, 10);
  await pay(900_00, [{ name: ramesh, amountPaise: 300_00 }, { name: leela, amountPaise: 300_00 }], { date: earlier, merchant: "QA Cab" });
  await pay(2_000_00, [{ name: ramesh, amountPaise: 1_000_00 }, { name: anita, amountPaise: 500_00 }]);
  await repay((await owing(ramesh))[0].id, 200_00);

  const message = askMessage((await owing(ramesh))[0]);
  const lines = message.split("\n");
  assert(lines[0].includes(ramesh) && lines[0].includes("₹1,100"), `It opens with who and how much, got "${lines[0]}".`);
  assert(lines.length === 4 && lines[1].includes("QA Cab") && lines[1].includes("₹100 (left of ₹300)"), `The older bill first, and only what is left of it, got "${lines[1]}".`);
  assert(lines[2].includes(`QA Party ${suffix}`) && lines[2].includes("₹1,000 (₹2,000 between 3)"), `Then the newer one in full, got "${lines[2]}".`);

  const mine = (await services.listLentLoans()).filter((loan) => loan.name.endsWith(suffix));
  assert(lastGroup(mine).sort().join() === [anita, ramesh].sort().join(), `The last bill's people, got ${lastGroup(mine)}.`);
  assert(lastGroup([]).length === 0, "Nobody, when no bill was split yet.");
});

test("5,000 split between five takes 5,000 from the bank, counts 1,000 as spending, and four people owe 1,000", async () => {
  const { pay, people, owing, balance, report, suffix, bank } = await billFixture();
  const friends = people("Ramesh", "Anita", "Farhan", "Leela");
  const { transaction } = await pay(5_000_00, friends.map((name) => ({ name, amountPaise: 1_000_00 })));

  assert(await balance() === 95_000_00, `The whole bill leaves the bank, balance ${await balance()}.`);
  const month = await report();
  assert(month.totalSpendingPaise === 1_000_00 && month.totalOutflowPaise === 1_000_00, `Only the owner's 1,000 is spending, got ${month.totalSpendingPaise} and ${month.totalOutflowPaise}.`);
  const dining = month.categories.find((item) => item.subcategoryId === "sub_dining_food");
  assert(dining?.amountPaise === 1_000_00, `Dining should say 1,000, got ${dining?.amountPaise}.`);

  assert(transaction?.amountPaise === 5_000_00 && transaction.sharedWith.length === 4, "The ledger keeps the bill whole and says who shares it.");
  assert(transaction.status === "categorized" && transaction.subcategoryId === "sub_dining_food", "It stays filed where it was put.");
  for (const name of friends) {
    const [loan, ...more] = await owing(name);
    assert(loan?.owedPaise === 1_000_00 && !more.length, `${name} should owe 1,000, got ${JSON.stringify(loan)}.`);
    const [entry] = loan.entries;
    assert(
      entry.kind === "bill" && entry.transactionId === transaction.id && entry.title === `QA Party ${suffix}` && entry.billPaise === 5_000_00 && entry.people === 5,
      `The loan should say which bill it came from, got ${JSON.stringify(entry)}.`
    );
  }

  const ledger = await services.summarizeTransactions({ accountId: bank.id });
  const filtered = await services.summarizeTransactions({ accountId: bank.id, subcategoryId: "sub_dining_food" });
  assert(ledger.outflowPaise === 1_000_00, `Money out is the owner's share, as in Reports, got ${ledger.outflowPaise}.`);
  assert(filtered.outflowPaise === 1_000_00, `Under Dining it is what Reports says was spent there, got ${filtered.outflowPaise}.`);
  const found = await services.listTransactions({ search: friends[0] });
  assert(found.length === 1 && found[0].id === transaction.id, "Searching a friend's name finds the bills they share.");
});

test("a second bill with the same person adds to the same total, however the name is typed", async () => {
  const { pay, people, owing } = await billFixture();
  const [ramesh, anita] = people("Ramesh", "Anita");
  await pay(5_000_00, [{ name: ramesh, amountPaise: 1_000_00 }, { name: anita, amountPaise: 1_000_00 }]);
  await pay(900_00, [{ name: `  ${ramesh.toUpperCase().replace(" ", "   ")} `, amountPaise: 450_00 }]);

  const loans = await owing(ramesh);
  assert(loans.length === 1, `One person, one total, got ${loans.length}.`);
  assert(loans[0].owedPaise === 1_450_00 && loans[0].entries.length === 2, `He should owe 1,450 from two bills, got ${JSON.stringify(loans[0])}.`);
  assert((await owing(anita))[0].owedPaise === 1_000_00, "Nobody else's total moves.");
});

test("a share is added to money already lent to that person, and a new bill reopens a settled total", async () => {
  const { pay, people, owing, repay, bank, today, report } = await billFixture();
  const [ravi] = people("Ravi");
  const loan = await services.createLentLoan({ name: ravi, amountPaise: 10_000_00, lentOn: today, accountId: bank.id });
  await pay(2_000_00, [{ name: ravi, amountPaise: 1_000_00 }]);
  let [now] = await owing(ravi);
  assert(now.id === loan.id && now.owedPaise === 11_000_00 && now.directPaise === 10_000_00, `The share joins the loan, got ${JSON.stringify(now)}.`);

  await repay(loan.id, 11_000_00);
  [now] = await owing(ravi);
  assert(now.owedPaise === 0 && now.entries.every((entry) => entry.leftPaise === 0), "All of it came back.");
  assert((await report()).totalInflowPaise === 0, "Being paid back is not income.");

  await pay(600_00, [{ name: ravi, amountPaise: 300_00 }]);
  [now] = await owing(ravi);
  assert(now.id === loan.id && now.owedPaise === 300_00, `He owes only the new bill, got ${now.owedPaise}.`);
});

test("a repayment comes off the oldest bill first", async () => {
  const { pay, people, owing, repay, today } = await billFixture();
  const [leela] = people("Leela");
  const earlier = new Date(Date.parse(today) - 20 * 86_400_000).toISOString().slice(0, 10);
  await pay(2_000_00, [{ name: leela, amountPaise: 1_000_00 }]);
  await pay(1_600_00, [{ name: leela, amountPaise: 800_00 }], { date: earlier });
  await repay((await owing(leela))[0].id, 900_00);
  const bills = (await owing(leela))[0].entries.filter((entry) => entry.kind === "bill");
  assert(bills[0].date === today && bills[0].leftPaise === 900_00, `900 of the newer bill is left, got ${JSON.stringify(bills[0])}.`);
  assert(bills[1].date === earlier && bills[1].leftPaise === 0, `The older one is settled, got ${JSON.stringify(bills[1])}.`);
});

test("paying for others only, all of it is owed and none of it is spending", async () => {
  const { pay, people, owing, report, balance } = await billFixture();
  const [a, b] = people("Anita", "Farhan");
  await pay(3_000_00, [{ name: a, amountPaise: 1_500_00 }, { name: b, amountPaise: 1_500_00 }]);
  assert((await report()).totalSpendingPaise === 0, `Nothing was spent, got ${(await report()).totalSpendingPaise}.`);
  assert(await balance() === 97_000_00, "It still left the bank.");
  assert((await owing(a))[0].entries[0].people === 2, "The owner is not counted among the people.");
});

test("editing a split bill moves what each person owes, and deleting it takes their shares away", async () => {
  const { pay, people, owing, report } = await billFixture();
  const [ramesh, anita, leela] = people("Ramesh", "Anita", "Leela");
  const { transaction } = await pay(3_000_00, [{ name: ramesh, amountPaise: 1_000_00 }, { name: anita, amountPaise: 1_000_00 }]);
  const id = transaction!.id;

  await services.updateTransaction(id, { note: "Birthday" });
  assert((await owing(ramesh))[0].owedPaise === 1_000_00 && (await report()).totalSpendingPaise === 1_000_00, "A note changes nothing owed.");

  await services.updateTransaction(id, {
    amountPaise: 4_000_00,
    sharedWith: [{ name: ramesh, amountPaise: 1_500_00 }, { name: leela, amountPaise: 500_00 }]
  });
  assert((await owing(ramesh))[0].owedPaise === 1_500_00, "His share went up.");
  assert((await owing(leela))[0].owedPaise === 500_00, "She was added.");
  assert(!(await owing(anita)).length, "Somebody taken off the only bill they were on leaves Loans.");
  assert((await report()).totalSpendingPaise === 2_000_00, `The owner's share is what is left, got ${(await report()).totalSpendingPaise}.`);
  await assertRejectsWithMessage("a bill smaller than its shares", () => services.updateTransaction(id, { amountPaise: 1_000_00 }), "more than the bill");

  await services.updateTransaction(id, { sharedWith: [] });
  assert((await report()).totalSpendingPaise === 4_000_00 && !(await owing(ramesh)).length, "No longer split, all of it is spending and nobody owes.");

  await services.updateTransaction(id, { sharedWith: [{ name: ramesh, amountPaise: 2_000_00 }] });
  await services.deleteTransaction(id);
  assert(!(await owing(ramesh)).length, "With the bill gone he owes nothing for it.");
});

test("a share somebody has paid back can't be taken away from under the repayment", async () => {
  const { pay, people, owing, repay, balance } = await billFixture();
  const [ramesh] = people("Ramesh");
  const { transaction } = await pay(2_000_00, [{ name: ramesh, amountPaise: 1_000_00 }]);
  await repay((await owing(ramesh))[0].id, 700_00);

  await assertRejectsWithMessage("delete a repaid bill", () => services.deleteTransaction(transaction!.id), "already paid back");
  await assertRejectsWithMessage("stop splitting a repaid bill", () => services.updateTransaction(transaction!.id, { sharedWith: [] }), "already paid back");
  await assertRejectsWithMessage("share below what came back", () => services.updateTransaction(transaction!.id, { sharedWith: [{ name: ramesh, amountPaise: 500_00 }] }), "already paid back");
  assert((await owing(ramesh))[0].owedPaise === 300_00 && await balance() === 98_700_00, "Nothing moved when it was refused.");
  await services.updateTransaction(transaction!.id, { sharedWith: [{ name: ramesh, amountPaise: 700_00 }] });
  assert((await owing(ramesh))[0].owedPaise === 0, "Down to what came back is allowed.");
});

test("deleting or renaming a person leaves the bills they shared as they were", async () => {
  const { pay, people, owing, report } = await billFixture();
  const [ramesh, anita] = people("Ramesh", "Anita");
  const { transaction } = await pay(3_000_00, [{ name: ramesh, amountPaise: 1_000_00 }, { name: anita, amountPaise: 1_000_00 }]);
  await services.updateLentLoan((await owing(ramesh))[0].id, { name: `${ramesh} K` });
  let bill = await services.getTransaction(transaction!.id);
  assert(bill?.sharedWith.some((share) => share.name === `${ramesh} K`), `The bill says the new name, got ${JSON.stringify(bill?.sharedWith)}.`);

  await services.deleteLentLoan((await owing(`${ramesh} K`))[0].id);
  bill = await services.getTransaction(transaction!.id);
  assert(bill?.sharedWith.length === 2 && (await report()).totalSpendingPaise === 1_000_00, "His share was never the owner's spending, and still is not.");
  await services.updateTransaction(transaction!.id, { note: "After" });
  assert(!(await owing(`${ramesh} K`)).length, "Editing the bill does not bring back a person who was deleted.");
});

test("two people on one bill can't be given the same name", async () => {
  const { pay, people, owing } = await billFixture();
  const [ramu, ramesh, leela] = people("Ramu", "Ramesh", "Leela");
  const { transaction } = await pay(3_000_00, [{ name: ramu, amountPaise: 1_000_00 }, { name: ramesh, amountPaise: 1_000_00 }]);
  const ramuCard = (await owing(ramu))[0].id;
  const typed = `  ${ramesh.toUpperCase().replace(" ", "  ")} `;
  await assertRejectsWithMessage("a name already on that bill", () => services.updateLentLoan(ramuCard, { name: typed }), "share a bill");
  assert((await owing(ramu)).length === 1, "The name is left as it was.");

  /* Still on the bill, though no longer in Loans. */
  await services.deleteLentLoan((await owing(ramesh))[0].id);
  await assertRejectsWithMessage("the name of somebody taken off Loans", () => services.updateLentLoan(ramuCard, { name: ramesh }), "share a bill");

  await services.updateLentLoan(ramuCard, { name: ramu.toUpperCase() });
  await services.updateLentLoan(ramuCard, { name: leela });
  await services.updateTransaction(transaction!.id, { note: "Still editable" });
  const saved = await services.getTransaction(transaction!.id);
  assert(saved?.note === "Still editable" && saved.sharedWith.some((share) => share.name === leela), "Any other name is fine, and the bill can be edited.");
});

test("somebody taken off Loans is back once their share of a bill changes", async () => {
  const { pay, people, owing } = await billFixture();
  const [ravi, anita] = people("Ravi", "Anita");
  const { transaction } = await pay(3_000_00, [{ name: ravi, amountPaise: 1_000_00 }, { name: anita, amountPaise: 500_00 }]);
  await services.deleteLentLoan((await owing(ravi))[0].id);
  await services.updateTransaction(transaction!.id, { sharedWith: [{ name: ravi, amountPaise: 1_000_00 }, { name: anita, amountPaise: 700_00 }] });
  assert(!(await owing(ravi)).length, "Anita's share changing does not bring Ravi back.");

  await services.updateTransaction(transaction!.id, { sharedWith: [{ name: ravi, amountPaise: 1_500_00 }, { name: anita, amountPaise: 700_00 }] });
  const back = await owing(ravi);
  assert(back.length === 1 && back[0].owedPaise === 1_500_00 && back[0].entries.length === 1, `His own does, with all of it: ${JSON.stringify(back)}`);
  await services.updateTransaction(transaction!.id, { sharedWith: [{ name: anita, amountPaise: 700_00 }] });
  assert(!(await owing(ravi)).length, "And off the bill, he owes nothing again.");
});

test("a split that does not add up, or names nobody, is refused", async () => {
  const { pay, people, bank, today } = await billFixture();
  const [ramesh] = people("Ramesh");
  await assertRejectsWithMessage("shares past the bill", () => pay(1_000_00, [{ name: ramesh, amountPaise: 1_000_01 }]), "more than the bill");
  await assertRejectsWithMessage("one person twice", () => pay(1_000_00, [{ name: ramesh, amountPaise: 100_00 }, { name: ramesh.toLowerCase(), amountPaise: 100_00 }]), "twice");
  await assertRejectsWithMessage("no name", () => pay(1_000_00, [{ name: "  ", amountPaise: 100_00 }]), "two letters");
  await assertRejects("a share of nothing", () => pay(1_000_00, [{ name: ramesh, amountPaise: 0 }]));
  await assertRejectsWithMessage("income split", () => services.createTransaction({
    date: today, accountId: bank.id, method: "upi", typeId: "type_income", subcategoryId: "sub_other_income",
    amountPaise: 1_000_00, direction: "inflow", kind: "income", sharedWith: [{ name: ramesh, amountPaise: 500_00 }]
  }), "Only an expense");
  await assertRejectsWithMessage("SubTypes and people at once", () => pay(1_000_00, [{ name: ramesh, amountPaise: 500_00 }], {
    subcategoryId: undefined, splits: [{ subcategoryId: "sub_dining_food", amountPaise: 600_00 }, { subcategoryId: "sub_groceries", amountPaise: 400_00 }]
  }), "between SubTypes");

  const refund = (linkedTransactionId: string) => services.createTransaction({
    date: today, accountId: bank.id, method: "upi", typeId: "type_refund", amountPaise: 100_00, direction: "inflow", kind: "refund", linkedTransactionId
  });
  const split = await pay(1_000_00, [{ name: ramesh, amountPaise: 500_00 }]);
  await assertRejectsWithMessage("refund of a split bill", () => refund(split.transaction!.id), "lower the amount");
  const plain = await pay(1_000_00, []);
  await refund(plain.transaction!.id);
  await assertRejectsWithMessage("split after a refund", () => services.updateTransaction(plain.transaction!.id, { sharedWith: [{ name: ramesh, amountPaise: 500_00 }] }), "has a refund");
});

test("the printed list of every transaction says what was yours of a bill that was split", async () => {
  const { getMonthlyStatement } = await import("../server/statement.ts");
  await withScratchPerson("split-appendix", async () => {
    const bank = await services.createAccount({ name: "Print Bank", type: "bank", startingBalancePaise: 50_000_00 });
    await scratchSpend(bank.id, "2026-04-02", "sub_groceries", 300, "Shop");
    await services.createTransaction({
      date: "2026-04-03", accountId: bank.id, method: "upi", merchant: "Dinner", typeId: "type_expense", subcategoryId: "sub_dining_food",
      amountPaise: 5_000_00, direction: "outflow", kind: "expense", sharedWith: [{ name: "Ravi", amountPaise: 4_000_00 }]
    });
    const rows = (await getMonthlyStatement("2026-04", { today: "2026-05-20", appendix: true })).transactions ?? [];
    assert(
      JSON.stringify(rows.map((row) => [row.label, row.amountPaise, row.ownSharePaise])) ===
        JSON.stringify([["Shop", 300_00, null], ["Dinner", 5_000_00, 1_000_00]]),
      `The bill in full, and your part of it: ${JSON.stringify(rows)}`
    );
  });
});

test("a trip and a month's biggest payments count only the owner's share of a bill", async () => {
  const { pay, people, suffix, today } = await billFixture();
  const [ramesh] = people("Ramesh");
  const trip = await services.createVacation({ name: `QA Split Trip ${suffix}`, startDate: today, endDate: today });
  await pay(90_00_000_00, [{ name: ramesh, amountPaise: 60_00_000_00 }], { vacationId: trip.id });
  const spent = (await services.listVacations()).find((item) => item.id === trip.id)!;
  assert(spent.totalSpentPaise === 30_00_000_00, `The trip cost the owner 30 lakh, got ${spent.totalSpentPaise}.`);
  assert(spent.breakdown.reduce((sum, item) => sum + item.amountPaise, 0) === 30_00_000_00, "And its breakdown adds up to the same.");
  const { getMonthlyStatement } = await import("../server/statement.ts");
  const statement = await getMonthlyStatement(today.slice(0, 7), { today });
  const line = statement.spending.biggest.find((item) => item.label === `QA Party ${suffix}`);
  assert(line?.amountPaise === 30_00_000_00, `The report's biggest payment is the owner's share, got ${line?.amountPaise}.`);

  // Nobody else pays in crores here, so this bill is the year's biggest until it is taken out again.
  const bill = await pay(9_000_00_00_000_00, [{ name: ramesh, amountPaise: 4_000_00_00_000_00 }]);
  const { getYearInReview } = await import("../server/engagement.ts");
  const year = await getYearInReview(today.slice(0, 4), today);
  await services.deleteTransaction(bill.transaction!.id);
  assert(year.biggest?.amountPaise === 5_000_00_00_000_00, `So is the year's, got ${year.biggest?.amountPaise}.`);
});

// ---------------------------------------------------------------------------
// One person's money stays one person's. The application cannot create a second
// user yet, so these plant one directly and then ask the app for their rows.
// ---------------------------------------------------------------------------

/** A second person with a row in every table that belongs to somebody. */
async function plantSecondPerson() {
  const db = dbModule.db;
  const other = randomUUID();
  const id = () => randomUUID();
  const today = currentIsoDateForTests();
  const month = today.slice(0, 7);

  (await db.prepare("INSERT INTO users (id, email) VALUES (?, ?)").run(other, `other-${other.slice(0, 8)}@example.com`));
  const rows: Record<string, string> = {};

  rows.account = id();
  (await db.prepare(
    `INSERT INTO accounts (id, user_id, name, type, starting_balance_paise)
     VALUES (?, ?, 'Someone Else Bank', 'bank', 99999900)`
  ).run(rows.account, other));

  rows.type = id();
  (await db.prepare(
    `INSERT INTO category_types (id, user_id, name, behavior, icon, color, sort_order)
     VALUES (?, ?, 'Someone Else Type', 'expense', 'wallet', '#123456', 99)`
  ).run(rows.type, other));

  rows.subcategory = id();
  (await db.prepare(
    `INSERT INTO subcategories (id, user_id, type_id, name, icon, color, sort_order)
     VALUES (?, ?, ?, 'Someone Else SubType', 'wallet', '#123456', 99)`
  ).run(rows.subcategory, other, rows.type));

  rows.batch = id();
  (await db.prepare(
    `INSERT INTO entry_batches (id, user_id, week_start, week_end, status)
     VALUES (?, ?, '2029-01-01', '2029-01-07', 'draft')`
  ).run(rows.batch, other));

  rows.transaction = id();
  (await db.prepare(
    `INSERT INTO transactions (id, user_id, date, account_id, method, merchant, type_id, subcategory_id,
       amount_paise, direction, kind, status)
     VALUES (?, ?, ?, ?, 'upi', 'Someone Else spend', ?, ?, 7777700, 'outflow', 'expense', 'categorized')`
  ).run(rows.transaction, other, today, rows.account, rows.type, rows.subcategory));

  rows.split = id();
  (await db.prepare(
    `INSERT INTO transaction_splits (id, user_id, transaction_id, subcategory_id, amount_paise)
     VALUES (?, ?, ?, ?, 7777700)`
  ).run(rows.split, other, rows.transaction, rows.subcategory));

  rows.loan = id();
  (await db.prepare(
    `INSERT INTO loans (id, user_id, name, subcategory_id, principal_amount_paise, starting_outstanding_paise,
       start_month, annual_interest_rate_bps, tenure_months, monthly_emi_paise)
     VALUES (?, ?, 'Someone Else Loan', ?, 50000000, 40000000, '2029-01', 900, 60, 1000000)`
  ).run(rows.loan, other, rows.subcategory));

  rows.loanPayment = id();
  (await db.prepare(
    `INSERT INTO loan_payments (id, user_id, loan_id, transaction_id, payment_type, amount_paise,
       principal_paise, interest_paise, outstanding_before_paise, outstanding_after_paise)
     VALUES (?, ?, ?, ?, 'emi', 1000000, 700000, 300000, 40000000, 39300000)`
  ).run(rows.loanPayment, other, rows.loan, rows.transaction));

  rows.subscription = id();
  (await db.prepare(
    `INSERT INTO autopay_subscriptions (id, user_id, name, amount_paise, start_date, duration_months)
     VALUES (?, ?, 'Someone Else Sub', 500000, ?, 12)`
  ).run(rows.subscription, other, today));

  rows.investment = id();
  (await db.prepare(
    `INSERT INTO investments (id, user_id, type, name, invested_paise, current_value_paise)
     VALUES (?, ?, 'stocks', 'Someone Else Holding', 8888800, 9999900)`
  ).run(rows.investment, other));

  rows.vacation = id();
  (await db.prepare("INSERT INTO vacations (id, user_id, name) VALUES (?, ?, 'Someone Else Trip')").run(rows.vacation, other));

  rows.budget = id();
  (await db.prepare(
    `INSERT INTO budget_lines (id, user_id, month, scope_type, scope_subcategory_id, amount_paise)
     VALUES (?, ?, ?, 'subcategory', ?, 1234500)`
  ).run(rows.budget, other, month, rows.subcategory));

  rows.lentLoan = id();
  (await db.prepare(
    "INSERT INTO lent_loans (id, user_id, name, amount_paise, lent_on) VALUES (?, ?, 'Someone Else Friend', 0, ?)"
  ).run(rows.lentLoan, other, today));

  rows.billShare = id();
  (await db.prepare(
    `INSERT INTO bill_shares (id, user_id, transaction_id, lent_loan_id, name, amount_paise)
     VALUES (?, ?, ?, ?, 'Someone Else Friend', 1234500)`
  ).run(rows.billShare, other, rows.transaction, rows.lentLoan));

  (await db.prepare("INSERT INTO user_settings (user_id, key, value) VALUES (?, 'profile_name', 'Someone Else')").run(other));

  return { other, rows, month };
}

/** Removes the planted person; every row of theirs goes with them. */
async function removeSecondPerson(userId: string) {
  (await dbModule.db.prepare("DELETE FROM users WHERE id = ?").run(userId));
}

/** The same day, N months on, clamped by Date the way every other month step here is. */
function addMonthsForTests(isoDate: string, months: number) {
  const [year, month, day] = isoDate.split("-").map(Number);
  const moved = new Date(year, month - 1 + months, day);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${moved.getFullYear()}-${pad(moved.getMonth() + 1)}-${pad(moved.getDate())}`;
}

/** The same day, N years on. Used where a test needs an end date rather than a month count. */
function addYearsForTests(isoDate: string, years: number) {
  const [year, month, day] = isoDate.split("-").map(Number);
  const moved = new Date(year + years, month - 1, day);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${moved.getFullYear()}-${pad(moved.getMonth() + 1)}-${pad(moved.getDate())}`;
}

function currentIsoDateForTests() {
  const now = new Date();
  return [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, "0"),
    String(now.getDate()).padStart(2, "0")
  ].join("-");
}

test("nothing in the app shows a second person's rows", async () => {
  const { other, rows, month } = await plantSecondPerson();
  try {
    const answers: Array<[string, unknown]> = [
      ["settings", await services.getSettings()],
      ["profile", await services.getProfile()],
      ["accounts", await services.listAccounts(true)],
      ["loans", await services.listLoans(true)],
      ["lent loans", await services.listLentLoans()],
      ["subscriptions", await services.listAutopaySubscriptions(true)],
      ["investments", await services.listInvestments()],
      ["vacations", await services.listVacations(true)],
      ["types", await services.listCategoryTypes()],
      ["transactions", await services.listTransactions({ limit: 500 })],
      ["totals", await services.summarizeTransactions({})],
      ["overview", await services.getOverview(undefined, month)],
      ["report", await services.getMonthlyReport(undefined, month)],
      ["wealth", await services.getWealthSummary()],
      ["upcoming", await services.getUpcomingPayments()],
      ["budgets", await services.getBudgetPlan(month)],
      ["one transaction", await services.getTransaction(rows.transaction)],
      ["their batch", await services.getCurrentBatch("2009-01-01", "2009-01-07")]
    ];

    for (const [where, answer] of answers) {
      const text = JSON.stringify(answer ?? null);
      for (const [name, planted] of Object.entries(rows)) {
        assert(!text.includes(planted), `${where} returned the other person's ${name}.`);
      }
      assert(!/Someone Else/.test(text), `${where} returned something belonging to someone else.`);
      assert(
        !/7777700|8888800|9999900|1234500/.test(text),
        `${where} returned one of the other person's figures.`
      );
    }
  } finally {
    await removeSecondPerson(other);
  }
});

test("nothing in the app changes a second person's rows", async () => {
  const { other, rows } = await plantSecondPerson();
  // A loop, not `reduce`: each count is a question for the database now, and reduce cannot wait
  // for an answer -- it would add promises together and arrive at NaN.
  const countTheirs = async () => {
    let total = 0;
    for (const table of [
      "accounts", "category_types", "subcategories", "entry_batches", "transactions",
      "transaction_splits", "loans", "loan_payments", "autopay_subscriptions", "investments",
      "vacations", "budget_lines", "user_settings", "lent_loans", "bill_shares"
    ]) {
      total += ((await dbModule.db
        .prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE user_id = ?`)
        .get(other)) as { n: number }).n;
    }
    return total;
  };

  try {
    const before = await countTheirs();
    assert(before >= 15, `Only ${before} rows were planted, too few to be a real test.`);

    const attempts: Array<[string, () => unknown]> = [
      ["rename their account", async () => await services.updateAccount(rows.account, { name: "taken" })],
      ["delete their account", async () => await services.deleteAccount(rows.account)],
      ["rename their loan", async () => await services.updateLoan(rows.loan, { name: "taken" })],
      ["archive their loan", async () => await services.archiveLoan(rows.loan)],
      ["rename the friend who owes them", async () => await services.updateLentLoan(rows.lentLoan, { name: "taken" })],
      ["delete the friend who owes them", async () => await services.deleteLentLoan(rows.lentLoan)],
      ["rename their subscription", async () => await services.updateAutopaySubscription(rows.subscription, { name: "taken" })],
      ["delete their subscription", async () => await services.deleteAutopaySubscription(rows.subscription)],
      ["rename their holding", async () => await services.updateInvestment(rows.investment, { name: "taken" })],
      ["delete their holding", async () => await services.deleteInvestment(rows.investment)],
      ["rename their trip", async () => await services.updateVacation(rows.vacation, { name: "taken" })],
      ["delete their trip", async () => await services.deleteVacation(rows.vacation)],
      ["edit their transaction", async () => await services.updateTransaction(rows.transaction, { merchant: "taken" })],
      ["delete their transaction", async () => await services.deleteTransaction(rows.transaction)],
      ["change their budget", async () => await services.updateBudgetLine(rows.budget, { amountPaise: 1 })],
      ["delete their budget", async () => await services.deleteBudgetLine(rows.budget)],
      ["delete their Type", async () => await services.deleteCategoryType(rows.type)],
      ["delete their SubType", async () => await services.deleteSubcategory(rows.subcategory)],
      ["save their batch", async () => await services.saveBatch(rows.batch)]
    ];

    for (const [what, run] of attempts) {
      await assertRejects(`Asking the app to ${what}`, run);
    }

    const after = await countTheirs();
    assert(after === before, `The app changed the other person's rows: ${before} -> ${after}.`);
    const stillNamed = (
      (await dbModule.db.prepare("SELECT name FROM accounts WHERE id = ?").get(rows.account)) as { name?: string } | undefined
    )?.name;
    assert(stillNamed === "Someone Else Bank", `Their account was renamed to ${JSON.stringify(stillNamed)}.`);
  } finally {
    await removeSecondPerson(other);
  }
});

test("finance_app sees only its own person's rows on every table, the newer ones included", async () => {
  const { db } = dbModule;
  const { SCHEMA_SQL } = await import("../server/schema.ts");
  const block = /DO \$policies\$[\s\S]*?\$policies\$;/.exec(SCHEMA_SQL)?.[0];
  assert(block, "The schema should carry the finance_app policy block.");

  // An in-process database has no finance_app, so the block did nothing at start-up. Make the
  // role the hosted database has, give it the same grants, and run the block as a deploy would.
  await db.exec(`DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'finance_app') THEN CREATE ROLE finance_app NOLOGIN NOBYPASSRLS; END IF;
  END $$;`);
  await db.exec("GRANT USAGE ON SCHEMA public TO finance_app; GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO finance_app;");
  await db.exec(block);
  await db.exec(block); // Twice: a cold start re-applies the schema, and the block must not trip on its own work.

  const unprotected = (await db
    .prepare(
      `SELECT c.relname AS name FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace AND n.nspname = 'public'
       WHERE c.relkind = 'r' AND c.relrowsecurity AND NOT EXISTS (SELECT 1 FROM pg_policy p WHERE p.polrelid = c.oid)`
    )
    .all()) as Array<{ name: string }>;
  assert(unprotected.length === 0, `Tables with RLS on and no policy: ${unprotected.map((row) => row.name).join(", ")}.`);

  const { other, month } = await plantSecondPerson();
  const me = dbModule.currentUserId();
  try {
    await db.prepare("INSERT INTO lent_loans (id, user_id, name, amount_paise, lent_on) VALUES (?, ?, 'Someone Else Lent', 7777700, ?)").run(randomUUID(), other, `${month}-01`);
    await db.prepare(
      `INSERT INTO insurance_policies (id, user_id, kind, name, policy_number, start_date, end_date, premium_paise)
       VALUES (?, ?, 'health', 'Someone Else Policy', 'X-1', ?, ?, 7777700)`
    ).run(randomUUID(), other, `${month}-01`, `${Number(month.slice(0, 4)) + 1}-01-01`);
    await db.prepare("INSERT INTO sign_in_failures (email, failed_at) VALUES ('someone@example.test', ?)").run(new Date().toISOString());

    // As finance_app, identified as this person, inside a transaction that is thrown away.
    const seen = await db.transaction(async () => {
      await db.exec("SET LOCAL ROLE finance_app");
      await db.prepare("SELECT set_config('app.user_id', ?, true)").get(me);
      const theirs = async (table: string) =>
        Number(((await db.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE user_id = ?`).get(other)) as { n: number }).n);
      const counts: Record<string, number> = {};
      for (const table of ["lent_loans", "bill_shares", "insurance_policies", "budget_lines", "accounts"]) counts[table] = await theirs(table);
      counts.failures = Number(((await db.prepare("SELECT COUNT(*) AS n FROM sign_in_failures").get()) as { n: number }).n);
      counts.otherUser = Number(((await db.prepare("SELECT COUNT(*) AS n FROM users WHERE id = ?").get(other)) as { n: number }).n);
      // The positive control: with no policy at all these would also read zero, so the person's
      // own rows have to be there for the zeros above to mean anything.
      const mine = Number(((await db.prepare("SELECT COUNT(*) AS n FROM accounts WHERE user_id = ?").get(me)) as { n: number }).n);
      const myLoanId = randomUUID();
      await db.prepare("INSERT INTO lent_loans (id, user_id, name, amount_paise, lent_on) VALUES (?, ?, 'My Own Lent', 100, '1999-02-01')").run(myLoanId, me);
      const myLoan = Number(((await db.prepare("SELECT COUNT(*) AS n FROM lent_loans WHERE id = ? AND user_id = ?").get(myLoanId, me)) as { n: number }).n);
      let wroteForThem = true;
      try {
        await db.prepare("INSERT INTO lent_loans (id, user_id, name, amount_paise, lent_on) VALUES (?, ?, 'Not Mine Lent', 100, '1999-01-01')").run(randomUUID(), other);
      } catch {
        wroteForThem = false;
      }
      throw Object.assign(new Error("rollback"), { counts, wroteForThem, mine, myLoan });
    }).catch((error: { counts?: Record<string, number>; wroteForThem?: boolean; mine?: number; myLoan?: number }) => {
      if (!error.counts) throw error;
      return error;
    });
    for (const [table, count] of Object.entries(seen.counts ?? {})) {
      assert(count === 0, `Signed in as someone else, finance_app could see ${count} of the other person's ${table} rows.`);
    }
    assert(seen.wroteForThem === false, "finance_app could record a loan under the other person's name.");
    assert((seen.mine ?? 0) > 0, "finance_app, signed in, has to see its own person's accounts.");
    assert(seen.myLoan === 1, "finance_app, signed in, has to be able to record its own person's loan.");

    // Before anybody is known -- the sign-in handshake, on a connection an earlier request used.
    const handshake = await db.transaction(async () => {
      await db.exec("SET LOCAL ROLE finance_app");
      await db.prepare("SELECT set_config('app.user_id', '', true)").get();
      const failures = Number(((await db.prepare("SELECT COUNT(*) AS n FROM sign_in_failures").get()) as { n: number }).n);
      const people = Number(((await db.prepare("SELECT COUNT(*) AS n FROM users").get()) as { n: number }).n);
      const lent = Number(((await db.prepare("SELECT COUNT(*) AS n FROM lent_loans").get()) as { n: number }).n);
      throw Object.assign(new Error("rollback"), { failures, people, lent });
    }).catch((error: { failures?: number; people?: number; lent?: number }) => {
      if (error.failures === undefined) throw error;
      return error;
    });
    assert((handshake.failures ?? 0) > 0, "Sign-in, before anyone is known, has to be able to count failed attempts.");
    assert((handshake.people ?? 0) > 1, "Sign-in has to be able to look an email up before anyone is known.");
    assert(handshake.lent === 0, "Nobody's money is readable before anybody is known.");
  } finally {
    await db.prepare("DELETE FROM sign_in_failures WHERE email = 'someone@example.test'").run();
    await removeSecondPerson(other);
  }
});

test("nothing new can be attached to a second person's rows", async () => {
  const { other, rows, month } = await plantSecondPerson();
  try {
    const mine = (await services.listCategoryTypes()).find((type) => type.name === "Expense");
    assert(Boolean(mine), "The seeded Expense Type is missing, so this test proves nothing.");

    await assertRejects("Adding a SubType under their Type", async () =>
      await services.createSubcategory({ typeId: rows.type, name: "Mine", icon: "wallet", color: "#2563eb" })
    );
    await assertRejects("Spending into their account", async () =>
      await services.createTransaction({
        date: currentIsoDateForTests(),
        accountId: rows.account,
        method: "upi",
        typeId: mine!.id,
        subcategoryId: mine!.subcategories[0].id,
        amountPaise: 100,
        direction: "outflow",
        kind: "expense"
      })
    );
    await assertRejects("Budgeting their SubType", async () =>
      await services.createBudgetLine({ month, scopeType: "subcategory", scopeId: rows.subcategory, amountPaise: 100 })
    );
    await assertRejects("Taking a loan against their SubType", async () =>
      await services.createLoan({
        name: "Mine",
        subcategoryId: rows.subcategory,
        principalAmountPaise: 100000,
        startingOutstandingPaise: 100000,
        startMonth: month,
        annualInterestRateBps: 900,
        tenureMonths: 12,
        monthlyEmiPaise: 10000
      })
    );
  } finally {
    await removeSecondPerson(other);
  }
});

test("splitting a bill with a name a second person also has keeps the two apart", async () => {
  const { other, rows } = await plantSecondPerson();
  try {
    const { pay, owing } = await billFixture();
    const bill = await pay(1_000_00, [{ name: "Someone Else Friend", amountPaise: 400_00 }]);
    const [mine, ...more] = await owing("Someone Else Friend");
    assert(more.length === 0 && mine.id !== rows.lentLoan && mine.owedPaise === 400_00, `One friend of the owner's own, owing 400, got ${JSON.stringify([mine, ...more])}.`);
    await services.deleteTransaction(bill.transaction!.id);
    const theirs = (await dbModule.db.prepare("SELECT lent_loan_id, amount_paise FROM bill_shares WHERE user_id = ?").all(other)) as Array<{ lent_loan_id: string; amount_paise: number }>;
    assert(theirs.length === 1 && theirs[0].lent_loan_id === rows.lentLoan && Number(theirs[0].amount_paise) === 1234500, "The other person's share is where it was.");
  } finally {
    await removeSecondPerson(other);
  }
});

test("the database itself refuses a row that points across to another person", async () => {
  const { other, rows } = await plantSecondPerson();
  const db = dbModule.db;
  const owner = dbModule.currentUserId();

  try {
    const myAccount = (
      (await db.prepare("SELECT id FROM accounts WHERE user_id = ? LIMIT 1").get(owner)) as { id?: string } | undefined
    )?.id;
    const mySubcategory = (
      (await db.prepare("SELECT id FROM subcategories WHERE user_id = ? LIMIT 1").get(owner)) as { id?: string } | undefined
    )?.id;
    assert(Boolean(myAccount) && Boolean(mySubcategory), "The owner has no account or SubType, so this proves nothing.");

    const spend = (accountId: string, subcategoryId: string) => async () =>
      (await db
        .prepare(
          `INSERT INTO transactions (id, user_id, date, account_id, method, subcategory_id,
             amount_paise, direction, kind, status)
           VALUES (?, ?, '2029-02-01', ?, 'upi', ?, 100, 'outflow', 'expense', 'categorized')`
        )
        .run(randomUUID(), owner, accountId, subcategoryId));

    // Pointing at their account, or their SubType, must be refused …
    await assertRejects("A transaction in their account", await spend(rows.account, mySubcategory!));
    await assertRejects("A transaction under their SubType", await spend(myAccount!, rows.subcategory));
    // … and the same insert, pointing at the owner's own, must still work, or the two checks
    // above would pass for the wrong reason.
    spend(myAccount!, mySubcategory!)();
    assert(
      ((await db.prepare("SELECT COUNT(*) AS n FROM transactions WHERE user_id = ?").get(other)) as { n: number }).n === 1,
      "The other person gained or lost a transaction."
    );
  } finally {
    (await db.prepare("DELETE FROM transactions WHERE date = '2029-02-01'").run());
    await removeSecondPerson(other);
  }
});

// A card EMI is not paid on its own: the bank charges the month's installment to the card and the
// bill settles it along with the spending. So a card payment can say which of the card's EMIs it
// covered, and recording it must move all three things at once -- the card, the EMIs, and the bank.
async function cardWithTwoEmis(label: string) {
  const bank = await services.createAccount({
    name: `QA ${label} Bank`, type: "bank", startingBalancePaise: 1_00_000_00
  });
  const card = await services.createAccount({
    name: `QA ${label} Card`, type: "credit_card", startingBalancePaise: 0, creditLimitPaise: 2_00_000_00
  });
  await services.createTransaction({
    date: "2013-05-02", accountId: card.id, method: "credit_card", merchant: `QA ${label} shopping`,
    typeId: await typeId("Expense"), subcategoryId: await subcategoryId("Expense", "Groceries"),
    amountPaise: 20_000_00, direction: "outflow", kind: "expense"
  });
  const emi = async (name: string, outstandingPaise: number) =>
    await services.createLoan({
      name: `QA ${label} ${name}`, subcategoryId: await subcategoryId("Loan", "Vehicle"),
      accountId: card.id, principalAmountPaise: outstandingPaise,
      startingOutstandingPaise: outstandingPaise, startMonth: "2013-04",
      annualInterestRateBps: 1200, tenureMonths: 10, monthlyEmiPaise: Math.round(outstandingPaise / 10)
    });
  return { bank, card, first: await emi("EMI one", 10_000_00), second: await emi("EMI two", 20_000_00) };
}

const cardOf = async (id: string) => (await services.listAccounts(true)).find((account) => account.id === id);
const emiOf = async (id: string) => (await services.listLoans(true, "card-emi")).find((loan) => loan.id === id);

test("a card payment settles the EMIs on that card, and the money leaves the bank once", async () => {
  const { bank, card, first, second } = await cardWithTwoEmis("Settle");
  const before = await cardOf(card.id);
  assert(before?.spendOutstandingPaise === 20_000_00, "The card should start owing its 20,000 of spending.");
  assert(before?.emiOutstandingPaise === 30_000_00, "The card should start carrying 30,000 of EMIs.");

  // 20,000 of spending plus the two monthly installments of 1,000 and 2,000.
  const payment = await services.createTransaction({
    date: "2013-05-10", accountId: bank.id, method: "bank_transfer", merchant: "QA card bill",
    typeId: await typeId("Credit Card Payment"), amountPaise: 23_000_00, direction: "outflow",
    kind: "card_payment", transferAccountId: card.id,
    cardEmiPayments: [
      { loanId: first.id, amountPaise: 1_000_00 },
      { loanId: second.id, amountPaise: 2_000_00 }
    ]
  });

  // 1% a month is interest on each balance; the rest comes off the principal.
  const settled = await cardOf(card.id);
  assert(settled?.spendOutstandingPaise === 0, `The card's own spending should be settled, left ${settled?.spendOutstandingPaise}.`);
  assert((await emiOf(first.id))?.outstandingPaise === 10_000_00 - (1_000_00 - 100_00), "The first EMI should come down by its principal.");
  assert((await emiOf(second.id))?.outstandingPaise === 20_000_00 - (2_000_00 - 200_00), "The second EMI should come down by its principal.");
  assert(settled?.outstandingPaise === settled?.emiOutstandingPaise, "A settled card should owe its running EMIs and nothing else.");
  assert(
    (await cardOf(bank.id))?.balancePaise === 1_00_000_00 - 23_000_00,
    "The payment should leave the bank once: the installments are charges on the card, not second withdrawals."
  );
  assert((await services.getTransaction(payment.transaction.id))?.cardEmiPaise === 3_000_00, "The payment should say it carried 3,000 of EMIs.");

  // The installments are spending in their own right, which is the point of charging them to the
  // card rather than folding them into the payment: a payment is left out of every report.
  const report = await services.getMonthlyReport(undefined, "2013-05");
  const loanLine = report.types.find((type) => type.behavior === "loan");
  assert(loanLine?.amountPaise === 3_000_00, `May's Loan total should be the two installments, got ${loanLine?.amountPaise}.`);
});

test("an installment settled by a card payment moves and vanishes with that payment", async () => {
  const { bank, card, first, second } = await cardWithTwoEmis("Undo");
  const bill = async (amountPaise: number, cardEmiPayments: Array<{ loanId: string; amountPaise: number }>) =>
    await services.createTransaction({
      date: "2013-05-10", accountId: bank.id, method: "bank_transfer", merchant: "QA card bill",
      typeId: await typeId("Credit Card Payment"), amountPaise, direction: "outflow",
      kind: "card_payment", transferAccountId: card.id, cardEmiPayments
    });

  await assertRejectsWithMessage(
    "An EMI part larger than the payment",
    async () => await bill(2_000_00, [{ loanId: first.id, amountPaise: 2_500_00 }]),
    "can't be more than the payment itself"
  );
  await assertRejects("The same EMI twice in one payment", async () =>
    await bill(23_000_00, [
      { loanId: first.id, amountPaise: 1_000_00 },
      { loanId: first.id, amountPaise: 1_000_00 }
    ])
  );
  const elsewhere = await services.createLoan({
    name: "QA Undo Home Loan", subcategoryId: await subcategoryId("Loan", "Vehicle"),
    principalAmountPaise: 5_00_000_00, startingOutstandingPaise: 5_00_000_00, startMonth: "2013-04",
    annualInterestRateBps: 900, tenureMonths: 120, monthlyEmiPaise: 7_000_00
  });
  await assertRejectsWithMessage(
    "An ordinary loan, which no card bill covers",
    async () => await bill(23_000_00, [{ loanId: elsewhere.id, amountPaise: 7_000_00 }]),
    "not an EMI on this card"
  );

  const payment = await bill(23_000_00, [
    { loanId: first.id, amountPaise: 1_000_00 },
    { loanId: second.id, amountPaise: 2_000_00 }
  ]);
  // includeCardEmiCharges, because the ledger folds these rows into the payment they hang from.
  // This test is about the rows themselves, so it asks for them.
  const installments = async () =>
    (await services.listTransactions({
      from: "2013-05-01", to: "2013-05-31", accountId: card.id, includeCardEmiCharges: true
    })).filter((row) => row.kind === "emi");
  assert((await installments()).length === 2, "The payment should have charged both installments to the card.");

  // An installment is not an event of its own -- it exists because the payment covered it.
  await assertRejectsWithMessage(
    "Deleting an installment alone",
    async () => await services.deleteTransaction((await installments())[0].id),
    "Change that payment instead"
  );

  await services.deleteTransaction(payment.transaction.id);
  assert((await installments()).length === 0, "Deleting the payment should take its installments with it.");
  assert((await cardOf(card.id))?.spendOutstandingPaise === 20_000_00, "The card should owe its spending again.");
  assert((await cardOf(card.id))?.emiOutstandingPaise === 30_000_00, "Both EMI balances should be restored.");
  assert((await cardOf(bank.id))?.balancePaise === 1_00_000_00, "The bank should be whole again.");
});

/*
 * The owner's own example, in the owner's own figures: a 30,000 card bill for a month that
 * carried a 5,000 instalment.
 *
 * What he asked for is that the bank falls by 30,000, the card's outstanding falls by 30,000,
 * and the month's instalment is settled -- once, not twice. The instalment charge the payment
 * creates is what makes that add up, and these tests pin all three figures so a later change
 * cannot quietly fold the charge away and leave the card owing 5,000 it has already paid.
 */
async function cardWithOneZeroInterestEmi(label: string, spendPaise: number) {
  const bank = await services.createAccount({
    name: `QA ${label} Bank`, type: "bank", startingBalancePaise: 2_00_000_00
  });
  const card = await services.createAccount({
    name: `QA ${label} Card`, type: "credit_card", startingBalancePaise: 0, creditLimitPaise: 3_00_000_00
  });
  if (spendPaise > 0) {
    await services.createTransaction({
      date: "2013-07-02", accountId: card.id, method: "credit_card", merchant: `QA ${label} shopping`,
      typeId: await typeId("Expense"), subcategoryId: await subcategoryId("Expense", "Groceries"),
      amountPaise: spendPaise, direction: "outflow", kind: "expense"
    });
  }
  // No-cost EMI, which is how the laptop in the owner's example is bought: every rupee of the
  // instalment comes off the principal, so the figures are his and not his plus interest.
  const emi = await services.createLoan({
    name: `QA ${label} MacBook`, subcategoryId: await subcategoryId("Loan", "Vehicle"),
    accountId: card.id, principalAmountPaise: 60_000_00, startingOutstandingPaise: 60_000_00,
    startMonth: "2013-06", annualInterestRateBps: 0, tenureMonths: 12, monthlyEmiPaise: 5_000_00
  });
  return { bank, card, emi };
}

const payBill = async (
  bank: { id: string },
  card: { id: string },
  amountPaise: number,
  cardEmiPayments: Array<{ loanId: string; amountPaise: number }>
) =>
  await services.createTransaction({
    date: "2013-07-10", accountId: bank.id, method: "bank_transfer", merchant: "QA July card bill",
    typeId: await typeId("Credit Card Payment"), amountPaise, direction: "outflow",
    kind: "card_payment", transferAccountId: card.id, cardEmiPayments
  });

test("a card payment carrying an EMI moves the bank and the card by the payment, and nothing twice", async () => {
  const { bank, card, emi } = await cardWithOneZeroInterestEmi("Owner", 25_000_00);
  const bankBefore = (await cardOf(bank.id))?.balancePaise ?? 0;
  const cardBefore = (await cardOf(card.id))?.outstandingPaise ?? 0;
  const emiBefore = (await emiOf(emi.id))?.outstandingPaise ?? 0;
  assert(cardBefore === 25_000_00 + 60_000_00, `The card should owe its spending and its EMI, got ${cardBefore}.`);

  await payBill(bank, card, 30_000_00, [{ loanId: emi.id, amountPaise: 5_000_00 }]);

  const bankAfter = (await cardOf(bank.id))?.balancePaise ?? 0;
  const cardAfter = (await cardOf(card.id))?.outstandingPaise ?? 0;
  const emiAfter = (await emiOf(emi.id))?.outstandingPaise ?? 0;

  assert(
    bankBefore - bankAfter === 30_000_00,
    `The bank should fall by the payment and no more; it fell by ${bankBefore - bankAfter}.`
  );
  assert(
    cardBefore - cardAfter === 30_000_00,
    `The card's outstanding should fall by the payment; it fell by ${cardBefore - cardAfter}.`
  );
  assert(
    emiBefore - emiAfter === 5_000_00,
    `The month's instalment should come off the EMI once; it came off by ${emiBefore - emiAfter}.`
  );
  assert(
    (await cardOf(card.id))?.spendOutstandingPaise === 0,
    "The 25,000 of spending the bill also covered should be settled."
  );
});

test("a card payment that settled an EMI reads as one row with one total", async () => {
  const { bank, card, emi } = await cardWithOneZeroInterestEmi("OneRow", 25_000_00);
  const payment = await payBill(bank, card, 30_000_00, [{ loanId: emi.id, amountPaise: 5_000_00 }]);

  const july = { from: "2013-07-01", to: "2013-07-31" };
  const ledger = await services.listTransactions(july);
  const mine = ledger.filter((row) => row.accountId === bank.id || row.accountId === card.id);

  // The bill, and the shopping it was paying for. Not a third row for the instalment.
  assert(mine.length === 2, `July should hold two rows, not ${mine.length}: ${mine.map((r) => `${r.kind} ${r.amountPaise}`).join(", ")}`);
  assert(
    mine.filter((row) => row.kind === "emi").length === 0,
    "The instalment the payment settled should not be listed beside it."
  );
  const listed = mine.find((row) => row.id === payment.transaction.id);
  assert(listed, "The payment itself should be in the ledger.");
  assert(listed?.amountPaise === 30_000_00, "The payment should be listed at its full 30,000.");
  assert(
    listed?.cardEmiPaise === 5_000_00,
    `The payment should say 5,000 of it went to EMIs, it says ${listed?.cardEmiPaise}.`
  );

  // The totals read the same filters, so they must count the same rows. The 25,000 of shopping
  // counted when it was bought, so of the 30,000 bill only the 5,000 instalment is new money out.
  const totals = await services.summarizeTransactions({ ...july, accountId: bank.id });
  assert(totals.count === 1, `The bank's July should hold one row, not ${totals.count}.`);
  assert(
    totals.outflowPaise === 5_000_00,
    `The bank's July outflow should be the instalment in the bill, got ${totals.outflowPaise}.`
  );
  const cardTotals = await services.summarizeTransactions({ ...july, accountId: card.id });
  assert(
    cardTotals.outflowPaise === 25_000_00,
    `The card's July outflow should be its shopping alone, got ${cardTotals.outflowPaise}.`
  );
});

test("the instalment a card payment settled is still recorded, and still comes off the EMI", async () => {
  const { bank, card, emi } = await cardWithOneZeroInterestEmi("Control", 25_000_00);
  const payment = await payBill(bank, card, 30_000_00, [{ loanId: emi.id, amountPaise: 5_000_00 }]);

  // Hidden, not deleted. Asked for by name, the row is there, charged to the card, hanging from
  // the payment -- which is what makes the card's outstanding fall by 30,000 and not 25,000.
  const shown = await services.listTransactions({
    from: "2013-07-01", to: "2013-07-31", accountId: card.id, includeCardEmiCharges: true
  });
  const charge = shown.find((row) => row.kind === "emi");
  assert(charge, "The instalment charge should still exist when it is asked for.");
  assert(charge?.accountId === card.id, "The instalment is charged to the card, not to the bank.");
  assert(charge?.amountPaise === 5_000_00, "The instalment charge should be the 5,000 it settled.");
  assert(
    charge?.linkedTransactionId === payment.transaction.id,
    "The instalment charge should hang from the payment that settled it."
  );
  assert(charge?.loanId === emi.id, "The instalment charge should name the EMI it paid.");

  // And it is still the row the application protects, so nothing has been orphaned by hiding it.
  await assertRejectsWithMessage(
    "Deleting a hidden instalment alone",
    async () => await services.deleteTransaction(charge!.id),
    "Change that payment instead"
  );
});

test("a loan instalment paid from a bank stays in the ledger", async () => {
  // The fold is for an instalment a card payment charged to a card. A loan's instalment paid out
  // of a bank is the same `emi` kind and is a payment in its own right, so it must survive.
  const bank = await services.createAccount({
    name: "QA LoanEmi Bank", type: "bank", startingBalancePaise: 2_00_000_00
  });
  const loan = await services.createLoan({
    name: "QA LoanEmi Home", subcategoryId: await subcategoryId("Loan", "Vehicle"),
    principalAmountPaise: 5_00_000_00, startingOutstandingPaise: 5_00_000_00, startMonth: "2013-07",
    annualInterestRateBps: 900, tenureMonths: 120, monthlyEmiPaise: 7_000_00
  });
  const paid = await services.createTransaction({
    date: "2013-08-05", accountId: bank.id, method: "bank_transfer", merchant: "QA home loan EMI",
    typeId: await typeId("Loan"), subcategoryId: await subcategoryId("Loan", "EMI"),
    amountPaise: 7_000_00, direction: "outflow", kind: "emi",
    loanId: loan.id, loanPaymentType: "emi"
  });

  const august = await services.listTransactions({ from: "2013-08-01", to: "2013-08-31", accountId: bank.id });
  assert(
    august.some((row) => row.id === paid.transaction.id),
    "A loan instalment paid from a bank should still be in the ledger."
  );
  const totals = await services.summarizeTransactions({
    from: "2013-08-01", to: "2013-08-31", accountId: bank.id
  });
  assert(totals.count === 1, `August should count the loan instalment, got ${totals.count} row(s).`);
  assert(totals.outflowPaise === 7_000_00, `August's outflow should be the instalment, got ${totals.outflowPaise}.`);
});

test("the export of a ledger carrying a settled card EMI holds the rows the ledger shows", async () => {
  const { bank, card, emi } = await cardWithOneZeroInterestEmi("Export", 25_000_00);
  await payBill(bank, card, 30_000_00, [{ loanId: emi.id, amountPaise: 5_000_00 }]);

  // Scoped to the card, because that is where the instalment charge sits: a file taken from the
  // bank would be clean whether the ledger folds the charge away or not, and would prove nothing.
  const onTheCard = { from: "2013-07-01", to: "2013-07-31", accountId: card.id };
  const cardCsv = await services.exportTransactionsCsv(onTheCard);
  const cardLines = cardCsv.trim().split("\n").filter((line) => line.length > 0);
  const cardListed = await services.listTransactions(onTheCard);
  assert(
    cardLines.length - 1 === cardListed.length,
    `The card's file should hold the ${cardListed.length} row(s) the ledger shows, it holds ${cardLines.length - 1}.`
  );
  assert(
    cardLines.length - 1 === 1,
    `The card's July is one row of shopping, the file holds ${cardLines.length - 1}:\n${cardCsv}`
  );
  assert(
    !cardLines.slice(1).some((line) => /,"emi",/.test(line)),
    `The file should not carry the instalment charge the ledger folded away:\n${cardCsv}`
  );

  // And the bank's file carries the payment once, at its full amount.
  const fromTheBank = { from: "2013-07-01", to: "2013-07-31", accountId: bank.id };
  const bankCsv = await services.exportTransactionsCsv(fromTheBank);
  const bankLines = bankCsv.trim().split("\n").filter((line) => line.length > 0);
  assert(
    bankLines.length - 1 === (await services.listTransactions(fromTheBank)).length,
    "The bank's file should hold the rows its ledger shows."
  );
  assert(
    bankLines.slice(1).filter((line) => /,"card_payment",/.test(line)).length === 1,
    `The file should carry the payment once:\n${bankCsv}`
  );
  assert(
    bankLines.slice(1).some((line) => /,"30000.00",/.test(line)),
    `The payment should be exported at its full 30,000:\n${bankCsv}`
  );
});

test("the instalment a card payment offers is its monthly figure, capped by what is left", async () => {
  // Measured off real EMI records rather than restated: one with plenty left, one near the end
  // with less left than a month costs. The last instalment of an EMI is the leftover, and a bill
  // that charged the full monthly figure to it would take the outstanding below nothing.
  const { bank, card } = await cardWithOneZeroInterestEmi("Cap", 25_000_00);
  const stub = await services.createLoan({
    name: "QA Cap Phone", subcategoryId: await subcategoryId("Loan", "Vehicle"),
    accountId: card.id, principalAmountPaise: 60_000_00, startingOutstandingPaise: 2_000_00,
    startMonth: "2013-06", annualInterestRateBps: 0, tenureMonths: 12, monthlyEmiPaise: 5_000_00
  });

  const ordinary = (await services.listLoans(true, "card-emi")).find((loan) => loan.name === "QA Cap MacBook");
  const ending = (await services.listLoans(true, "card-emi")).find((loan) => loan.id === stub.id);
  assert(ordinary && ending, "Both EMIs should be readable.");
  assert(
    ordinary!.monthlyEmiPaise === 5_000_00 && ordinary!.outstandingPaise === 60_000_00,
    `The running EMI should cost 5,000 of 60,000, got ${ordinary!.monthlyEmiPaise} of ${ordinary!.outstandingPaise}.`
  );
  assert(
    ending!.monthlyEmiPaise === 5_000_00 && ending!.outstandingPaise === 2_000_00,
    `The ending EMI should cost 5,000 with 2,000 left, got ${ending!.monthlyEmiPaise} of ${ending!.outstandingPaise}.`
  );

  assert(
    cardEmiSettlementPaise(ordinary!) === ordinary!.monthlyEmiPaise,
    `With plenty left a bill settles the month's instalment, it offered ${cardEmiSettlementPaise(ordinary!)}.`
  );
  assert(
    cardEmiSettlementPaise(ending!) === ending!.outstandingPaise,
    `Near the end a bill settles only what is left (2,000), it offered ${cardEmiSettlementPaise(ending!)}.`
  );
  assert(
    cardEmiSettlementPaise(ordinary!) !== cardEmiSettlementPaise(ending!),
    "The rule should read each EMI, not return the same figure for both."
  );

  // And what it offers is what the server will take: the ending EMI settles for 2,000.
  const bill = await payBill(bank, card, 27_000_00, [
    { loanId: ending!.id, amountPaise: cardEmiSettlementPaise(ending!) }
  ]);
  assert(
    (await services.getTransaction(bill.transaction.id))?.cardEmiPaise === 2_000_00,
    "The payment should carry the 2,000 the rule offered."
  );
  assert(
    (await services.listLoans(true, "card-emi")).find((loan) => loan.id === stub.id)?.outstandingPaise === 0,
    "The ending EMI should now be settled, not overpaid."
  );
});

// A post office scheme keeps the money invested and pays the interest into a bank on a set day.
// So the holding is described by a schedule, the credits are written out as they fall due, and
// what it is worth is the principal plus everything it has paid back.
/**
 * Let a paying holding's schedule run as if time had passed.
 *
 * Nothing is backfilled when a holding is entered -- those would be records of money nobody
 * watched arrive -- so a test that needs credits winds the holding's marker back to the day the
 * money went in and lets the catch-up do what it would have done month by month.
 */
async function runPayoutScheduleForTests(investmentId: string) {
  await dbModule.db
    .prepare("UPDATE investments SET payout_through = purchase_date WHERE id = ? AND user_id = ?")
    .run(investmentId, dbModule.currentUserId());
  await services.catchUpPayoutCredits();
}

/** A term far enough out that no assertion here ever reaches the day the scheme stops paying. */
function fiveYearsOutForTests() {
  const now = new Date();
  return `${now.getFullYear() + 5}-${String(now.getMonth() + 1).padStart(2, "0")}-01`;
}

function firstOfMonthsAgoForTests(back: number) {
  const now = new Date();
  const date = new Date(now.getFullYear(), now.getMonth() - back, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-01`;
}

test("a post office holding credits its bank on schedule and is worth principal plus credits", async () => {
  const axis = await services.createAccount({
    name: `QA Post Office Bank ${Date.now().toString().slice(-5)}`, type: "bank", startingBalancePaise: 0
  });
  const made = await services.createInvestment({
    type: "post_office", name: "QA Post Office XYZ", investedPaise: 1_00_000_00,
    purchaseDate: firstOfMonthsAgoForTests(2), payoutFrequency: "monthly",
    payoutAmountPaise: 2_000_00, payoutDay: 1, payoutAccountId: axis.id,
    payoutEndDate: fiveYearsOutForTests()
  });

  // Two months in: the owner's own example, 1,00,000 + 2,000 + 2,000.
  // Nothing is written when it is entered; the schedule is then let run as time would.
  assert(
    (await services.listTransactions({ accountId: axis.id })).length === 0,
    "A holding entered today must not backfill the months before it."
  );
  await runPayoutScheduleForTests(made.id);
  const holding = (await services.listInvestments()).find((item) => item.id === made.id);
  assert(holding?.investedPaise === 1_00_000_00, "The principal should stay as it was entered.");
  assert(holding?.currentValuePaise === 1_00_000_00, `A post office holding is worth what went into it, got ${holding?.currentValuePaise}.`);
  assert(holding?.gainPaise === 0, "A holding that pays its interest out has no gain in its value.");
  assert(holding?.payoutCreditedPaise === 4_000_00, "Two credits should read as 4,000 of interest earned.");
  assert(holding?.payoutCreditCount === 2, `Two credits should have been written, got ${holding?.payoutCreditCount}.`);

  const credits = (await services.listTransactions({ accountId: axis.id })).filter((row) => row.direction === "inflow");
  assert(credits.length === 2, `The bank should hold two credits, got ${credits.length}.`);
  assert(credits.every((row) => row.amountPaise === 2_000_00), "Each credit should be the amount the scheme pays.");
  assert(credits.every((row) => row.subcategoryId === "sub_other_income"), "fixes-33: a credit arrives filed under Other income, which is what the owner asked for.");
  assert(credits.every((row) => row.date <= currentIsoDateForTests()), "Nothing may be credited before it has been paid.");

  // The catch-up runs on every page load, so writing twice would add a month's interest each time.
  const again = await services.catchUpPayoutCredits();
  assert(again.created === 0, `Running the catch-up again wrote ${again.created} more credit(s).`);
});

test("the month calendars place each day where the server would", async () => {
  const cal = await import("../src/calendar.ts");
  /* Amounts short enough for a phone's cell. */
  assert(cal.compactRupees(649_00) === "₹649", "Under a thousand stays whole.");
  assert(cal.compactRupees(2_500_00) === "₹2.5k" && cal.compactRupees(2_000_00) === "₹2k", "Thousands get one decimal, dropped when .0.");
  assert(cal.compactRupees(13_520_00) === "₹14k" && cal.compactRupees(27_770_00) === "₹28k", "Ten thousand and up drop the decimal so it fits a phone.");
  assert(cal.compactRupees(1_42_500_00) === "₹1.4L", "Past a lakh it reads in lakhs.");
  /* The grid. 1 December 2026 is a Tuesday: one blank before it in a Monday week. */
  assert(cal.leadingBlanks("2026-12") === 1 && cal.leadingBlanks("2026-02") === 6, "Blanks before the 1st follow a Monday week.");
  assert(cal.daysInMonth("2028-02") === 29 && cal.daysInMonth("2026-02") === 28, "Leap Februarys have 29 days.");
  assert(cal.shiftMonth("2026-12", 1) === "2027-01" && cal.shiftMonth("2026-01", -1) === "2025-12", "Months roll over years.");

  const sub = (over: Partial<AutopaySubscription>): AutopaySubscription => ({
    id: "s", name: "Stream", amountPaise: 649_00, startDate: "2026-01-31", endDate: "2030-01-01", cadence: "monthly",
    paymentCount: 0, status: "active", accountId: "bank", accountName: "SBI Savings", lastPaidOn: null, isArchived: false, ...over
  });
  /* The 31st lands on the last day of a short month, as the server's own month arithmetic does. */
  const feb = cal.autopayCalendar([sub({})], "2026-02", "2026-02-10", []);
  assert(feb.get(28)?.[0]?.status === "due", "A debit on the 31st falls on 28 February.");
  /* Quarterly counts from the start month, so April has it and February does not. */
  const quarterly = sub({ id: "q", startDate: "2026-01-07", cadence: "quarterly" });
  assert(cal.autopayCalendar([quarterly], "2026-04", "2026-04-01", []).get(7)?.length === 1, "Quarterly falls three months on.");
  assert(cal.autopayCalendar([quarterly], "2026-02", "2026-02-01", []).size === 0, "Quarterly skips the months between.");
  /* The end date is exclusive, and an archived subscription shows nothing. */
  assert(cal.autopayCalendar([sub({ startDate: "2026-01-15", endDate: "2026-03-15" })], "2026-03", "2026-03-01", []).size === 0, "Nothing on or after the end date.");
  assert(cal.autopayCalendar([sub({ isArchived: true })], "2026-03", "2026-03-01", []).size === 0, "An archived subscription is not on the calendar.");
  /* Past and paid, past and not, and still to come. */
  const paid = [{ date: "2026-03-31", loanId: null, subscriptionId: "s", amountPaise: 649_00 }];
  assert(cal.autopayCalendar([sub({})], "2026-03", "2026-04-02", paid).get(31)?.[0]?.status === "done", "A recorded debit is taken.");
  const missed = cal.autopayCalendar([sub({})], "2026-03", "2026-04-02", []).get(31)?.[0];
  assert(missed?.status === "missing" && missed.detail === "Not taken from SBI Savings", "A past debit with nothing recorded is not claimed as taken.");

  const loan = (over: Partial<Loan>): Loan => ({
    id: "l", name: "Home loan", startMonth: "2026-01", tenureMonths: 12, monthlyEmiPaise: 27_770_00, emiDueDay: 5,
    outstandingPaise: 10_00_000_00, monthsLeft: 9, isArchived: false, accountId: null, accountName: null, ...over
  } as Loan);
  const emiPaid = [{ date: "2026-03-06", loanId: "l", subscriptionId: null, amountPaise: 27_770_00 }];
  assert(cal.loanCalendar([loan({})], "2026-03", "2026-03-20", emiPaid, "loan").get(5)?.[0]?.status === "done", "An EMI paid that month marks its day paid, even a day late.");
  assert(cal.loanCalendar([loan({})], "2026-03", "2026-03-20", [], "loan").get(5)?.[0]?.status === "missing", "A past EMI with no payment is not recorded.");
  assert(cal.loanCalendar([loan({})], "2026-03", "2026-03-02", [], "loan").get(5)?.[0]?.status === "due", "An EMI still ahead is due.");
  assert(cal.loanCalendar([loan({})], "2025-12", "2026-03-02", [], "loan").size === 0, "Nothing before the loan starts.");
  assert(cal.loanCalendar([loan({})], "2027-01", "2026-03-02", [], "loan").size === 0, "Nothing after the last instalment.");
  assert(cal.loanCalendar([loan({ outstandingPaise: 0 })], "2026-03", "2026-03-20", [], "loan").size === 0, "A paid-off loan asks for nothing more.");
  const card = cal.loanCalendar([loan({ accountId: "c", accountName: "HDFC Millennia", emiDueDay: 31 })], "2026-04", "2026-05-02", [], "card-emi").get(30)?.[0];
  assert(card?.status === "done" && card.detail === "On the HDFC Millennia bill", "A card EMI's past day is billed to the card, on the 30th in April.");

  /* A price that has changed since does not rewrite what was paid at the time. */
  assert(cal.autopayCalendar([sub({ amountPaise: 799_00 })], "2026-03", "2026-04-02", paid).get(31)?.[0]?.amountPaise === 649_00, "A taken debit shows what was taken, not today's price.");
  assert(cal.autopayCalendar([sub({ amountPaise: 799_00 })], "2026-04", "2026-04-02", paid).get(30)?.[0]?.amountPaise === 799_00, "A debit still to come shows today's price.");
  assert(cal.loanCalendar([loan({ monthlyEmiPaise: 30_000_00 })], "2026-03", "2026-03-20", emiPaid, "loan").get(5)?.[0]?.amountPaise === 27_770_00, "A paid EMI shows what was paid.");
  /* A card EMI is paid inside its card's bill, so the payment's amount is the whole bill's. */
  const billPaid = [{ date: "2026-03-20", loanId: "l", subscriptionId: null, amountPaise: 40_000_00 }];
  assert(cal.loanCalendar([loan({ accountId: "c", accountName: "HDFC Millennia" })], "2026-03", "2026-03-21", billPaid, "card-emi").get(5)?.[0]?.amountPaise === 27_770_00, "A card EMI shows its own instalment, not the bill.");

  /* The worst status wins a shared day; spending is shaded by rank. */
  assert(cal.dayStatus([{ status: "done" }, { status: "missing" }, { status: "due" }] as never) === "missing", "Missing outranks due and done.");
  assert(
    cal.signedCompactRupees(300_00) === "+₹300" && cal.signedCompactRupees(-300_00) === "-₹300" && cal.signedCompactRupees(0) === "₹0",
    "A day's net carries its sign: +₹300 ahead, -₹300 behind, ₹0 even."
  );
  assert(cal.signedCompactRupees(-13_520_00) === "-₹14k", "A large net is as short as any other amount.");
  assert(cal.relativeDay("2026-12-24", "2026-12-22") === "In 2 days" && cal.relativeDay("2026-12-21", "2026-12-22") === "Yesterday", "Days read relative to today.");
});

test("the Transactions calendar's days add up to the month's Money out and Money in", async () => {
  const suffix = randomUUID().slice(0, 6);
  const bank = await services.createAccount({ name: `QA Calendar ${suffix}`, type: "bank", startingBalancePaise: 1_00_000_00 });
  const other = await services.createAccount({ name: `QA Calendar Other ${suffix}`, type: "bank", startingBalancePaise: 0 });
  const range = { from: "2026-10-01", to: "2026-10-31", accountId: bank.id };
  const spend = async (date: string, amountPaise: number, direction: "outflow" | "inflow" = "outflow") =>
    services.createTransaction({
      date, accountId: bank.id, method: "upi", merchant: "QA calendar",
      typeId: await typeId(direction === "outflow" ? "Expense" : "Income"),
      subcategoryId: await subcategoryId(direction === "outflow" ? "Expense" : "Income", direction === "outflow" ? "Groceries" : "Salary"),
      amountPaise, direction, kind: direction === "outflow" ? "expense" : "income"
    });
  await spend("2026-10-03", 1_200_00);
  await spend("2026-10-03", 300_00);
  await spend("2026-10-09", 50_000_00, "inflow");
  await spend("2026-11-01", 999_00);
  await services.createTransaction({
    date: "2026-10-09", accountId: bank.id, method: "bank_transfer", typeId: await typeId("Transfer"),
    subcategoryId: SELF_TRANSFER_SUBCATEGORY_ID, amountPaise: 5_000_00, direction: "outflow", kind: "transfer", transferAccountId: other.id
  });
  const days = await services.summarizeTransactionsByDay(range);
  const totals = await services.summarizeTransactions(range);
  assert(days.length === 2, `Two days in October have rows, got ${days.length}.`);
  const third = days.find((day) => day.date === "2026-10-03");
  assert(third?.outflowPaise === 1_500_00 && third.count === 2, "Two spends on one day are one day's total.");
  const ninth = days.find((day) => day.date === "2026-10-09");
  assert(ninth?.inflowPaise === 50_000_00 && ninth.outflowPaise === 0, "A self transfer is neither money in nor out.");
  assert(
    days.reduce((sum, day) => sum + day.outflowPaise, 0) === totals.outflowPaise &&
      days.reduce((sum, day) => sum + day.inflowPaise, 0) === totals.inflowPaise,
    "The days add up to the month's tiles."
  );
  await assertRejects("a calendar without dates", async () => await services.summarizeTransactionsByDay({ accountId: bank.id }));
});

test("the AutoPay and Loans calendars see which instalments were recorded", async () => {
  const suffix = randomUUID().slice(0, 6);
  const bank = await services.createAccount({ name: `QA Sched ${suffix}`, type: "bank", startingBalancePaise: 5_00_000_00 });
  const loan = await services.createLoan({
    name: `QA Sched Loan ${suffix}`, subcategoryId: await subcategoryId("Loan", "Home"),
    principalAmountPaise: 30_00_000_00, startingOutstandingPaise: 28_00_000_00, startMonth: "2011-01",
    annualInterestRateBps: 850, tenureMonths: 240, monthlyEmiPaise: 27_770_00, emiDueDay: 5
  });
  const pay = async (date: string, loanPaymentType: "emi" | "prepayment") =>
    services.createTransaction({
      date, accountId: bank.id, method: "bank_transfer", merchant: loan.name, typeId: await typeId("Loan"),
      subcategoryId: await subcategoryId("Loan", "EMI"), amountPaise: 27_770_00, direction: "outflow",
      kind: "emi", loanId: loan.id, loanPaymentType
    });
  await pay("2011-03-06", "emi");
  await pay("2011-03-20", "prepayment");
  const subscription = await services.createAutopaySubscription({
    name: `QA Sched Stream ${suffix}`, amountPaise: 649_00, startDate: "2011-01-24", endDate: "2057-01-24", cadence: "monthly"
  });
  await services.createTransaction({
    date: "2011-03-24", accountId: bank.id, method: "bank_transfer", merchant: subscription.name,
    typeId: await typeId("Expense"), subcategoryId: await subcategoryId("Expense", "AutoPay"),
    amountPaise: 649_00, direction: "outflow", kind: "expense", subscriptionId: subscription.id
  });
  const payments = await services.listScheduledPayments("2011-03-01", "2011-03-31");
  const forLoan = payments.filter((payment) => payment.loanId === loan.id);
  assert(forLoan.length === 1 && forLoan[0].date === "2011-03-06", "Only the EMI counts for the loan, not the prepayment.");
  assert(payments.some((payment) => payment.subscriptionId === subscription.id && payment.date === "2011-03-24"), "The AutoPay debit is there with its subscription.");
  assert((await services.listScheduledPayments("2011-04-01", "2011-04-30")).every((payment) => payment.loanId !== loan.id), "Another month has none of it.");
});

test("a post office credit is counted once in net worth", async () => {
  const axis = await services.createAccount({
    name: `QA Post Office Net Worth Bank ${Date.now().toString().slice(-5)}`, type: "bank", startingBalancePaise: 0
  });
  const before = (await services.getWealthSummary()).netWorth;
  const made = await services.createInvestment({
    type: "post_office", name: "QA Post Office Net Worth", investedPaise: 1_00_000_00,
    purchaseDate: firstOfMonthsAgoForTests(2), payoutFrequency: "monthly",
    payoutAmountPaise: 2_000_00, payoutDay: 1, payoutAccountId: axis.id,
    payoutEndDate: fiveYearsOutForTests()
  });
  await runPayoutScheduleForTests(made.id);
  const after = (await services.getWealthSummary()).netWorth;

  // The credits are already sitting in the bank. Counting them in the holding as well would add
  // the same 4,000 twice, every month, for as long as the scheme runs.
  assert(after.liquidPaise - before.liquidPaise === 4_000_00, "The bank should hold the two credits.");
  assert(
    after.investmentsPaise - before.investmentsPaise === 1_00_000_00,
    "Only the principal still with the scheme belongs in the investments figure."
  );
  assert(
    after.netWorthPaise - before.netWorthPaise === 1_04_000_00,
    `Net worth should rise by 1,04,000; 1,08,000 would mean each credit was counted twice. Got ${after.netWorthPaise - before.netWorthPaise}.`
  );

});

test("removing a paying holding keeps the interest it credited", async () => {
  /* A deposit is taken off once it has matured, but the interest it paid really did arrive in
     the bank. Removing the holding must leave those credits in Transactions and in the balance,
     or the bank's history stops matching its statement. */
  for (const type of ["post_office", "fd", "bonds"] as const) {
    const bank = await services.createAccount({
      name: `QA Kept Interest ${type} ${Date.now().toString().slice(-5)}`, type: "bank", startingBalancePaise: 0
    });
    const name = `QA Matured ${type}`;
    const made = await services.createInvestment({
      type, name, investedPaise: 50_000_00,
      purchaseDate: firstOfMonthsAgoForTests(2), payoutFrequency: "monthly",
      payoutAmountPaise: 1_718_00, payoutDay: 1, payoutAccountId: bank.id,
      payoutEndDate: fiveYearsOutForTests()
    });
    await runPayoutScheduleForTests(made.id);
    const credited = (await services.listTransactions({ accountId: bank.id })).filter((row) => row.direction === "inflow");
    assert(credited.length === 2, `${type}: the schedule should have written two credits, got ${credited.length}.`);
    const balanceBefore = (await services.listAccounts()).find((account) => account.id === bank.id)?.balancePaise;
    const netWorthBefore = (await services.getWealthSummary()).netWorth;

    await services.deleteInvestment(made.id);

    const kept = (await services.listTransactions({ accountId: bank.id })).filter((row) => row.direction === "inflow");
    assert(kept.length === 2, `${type}: removing the holding left ${kept.length} of its 2 credits.`);
    assert(kept.every((row) => row.amountPaise === 1_718_00), `${type}: the kept credits should keep their amounts.`);
    assert(kept.every((row) => row.merchant === name), `${type}: each kept credit should still name the holding it came from.`);
    assert(kept.every((row) => row.kind === "income"), `${type}: each kept credit should still be income.`);
    assert(kept.every((row) => row.investmentId === null), `${type}: a kept credit must not point at a holding that is gone.`);
    const balanceAfter = (await services.listAccounts()).find((account) => account.id === bank.id)?.balancePaise;
    assert(balanceAfter === balanceBefore && balanceAfter === 3_436_00, `${type}: the bank should still hold the 3,436 of interest, got ${balanceAfter}.`);
    const netWorthAfter = (await services.getWealthSummary()).netWorth;
    assert(
      netWorthBefore.investmentsPaise - netWorthAfter.investmentsPaise === 50_000_00 &&
        netWorthAfter.liquidPaise === netWorthBefore.liquidPaise,
      `${type}: only the principal should leave net worth; the interest stays in the bank.`
    );
    assert(
      !(await services.listInvestments()).some((item) => item.id === made.id),
      `${type}: the holding itself should be gone.`
    );
  }
});

test("a fixed deposit and a bond credit their bank on schedule, like a post office scheme", async () => {
  const bank = await services.createAccount({
    name: `QA Payout Bank ${Date.now().toString().slice(-5)}`, type: "bank", startingBalancePaise: 0
  });
  for (const type of ["fd", "bonds"] as const) {
    const made = await services.createInvestment({
      type, name: `QA Paying ${type}`, investedPaise: 1_00_000_00,
      purchaseDate: firstOfMonthsAgoForTests(2), payoutFrequency: "monthly",
      payoutAmountPaise: 2_000_00, payoutDay: 1, payoutAccountId: bank.id,
    payoutEndDate: fiveYearsOutForTests()
    });
    await runPayoutScheduleForTests(made.id);
    const holding = (await services.listInvestments()).find((item) => item.id === made.id);
    assert(holding?.currentValuePaise === 1_00_000_00, `A ${type} is worth what went into it, got ${holding?.currentValuePaise}.`);
    assert(holding?.gainPaise === 0, `A ${type} that pays its interest out has no gain in its value.`);
    assert(holding?.payoutCreditedPaise === 4_000_00, `A ${type} two months in should read 4,000 of interest earned.`);
    assert(holding?.netWorthValuePaise === 1_00_000_00, `Only a ${type}'s principal belongs in net worth; its credits are already in the bank.`);
    assert(holding?.payoutCreditCount === 2, `A ${type} should have credited twice, got ${holding?.payoutCreditCount}.`);

    // The schedule is compulsory for these types now, exactly as it is for a post office scheme.
    await assertRejects(`A ${type} with no schedule`, async () =>
      await services.createInvestment({ type, name: `QA Bare ${type}`, investedPaise: 1_000_00, currentValuePaise: 1_000_00 })
    );
  }
  const credits = (await services.listTransactions({ accountId: bank.id })).filter((row) => row.direction === "inflow");
  assert(credits.length === 4, `Two holdings crediting twice should leave four credits, got ${credits.length}.`);
  assert(credits.every((row) => row.subcategoryId === "sub_other_income"), "fixes-33: each credit arrives filed under Other income.");
});

test("a fixed deposit recorded before payouts existed keeps the value its owner entered", async () => {
  // Written straight to the table, because the service now refuses to make one without a
  // schedule -- which is exactly why this has to be checked.
  const id = `qa-legacy-fd-${Date.now().toString().slice(-5)}`;
  const owner = dbModule.currentUserId();
  await dbModule.db.prepare(
    `INSERT INTO investments (id, user_id, type, name, invested_paise, current_value_paise,
       purchase_date, created_at, updated_at, invested_as_of, value_as_of)
     VALUES (?, ?, 'fd', 'QA Older FD', ?, ?, ?, ?, ?, ?, ?)`
  ).run(id, owner, 50_000_00, 56_000_00, firstOfMonthsAgoForTests(6),
        "2026-01-01 00:00:00", "2026-01-01 00:00:00", firstOfMonthsAgoForTests(6), firstOfMonthsAgoForTests(6));

  const holding = (await services.listInvestments()).find((item) => item.id === id);
  assert(holding?.currentValuePaise === 56_000_00, `An older fixed deposit should keep its 56,000, got ${holding?.currentValuePaise}.`);
  assert(holding?.gainPaise === 6_000_00, "An older fixed deposit should keep the gain that goes with it.");
  assert(holding?.netWorthValuePaise === 56_000_00, "An older fixed deposit counts its whole value in net worth; nothing of it sits in a bank.");
  assert(holding?.nextPayoutDate === null, "A holding with no schedule has no credit falling due.");

  // The catch-up must pass it by rather than inventing credits from nothing.
  const before = (await services.listTransactions({})).length;
  await services.catchUpPayoutCredits();
  assert((await services.listTransactions({})).length === before, "The catch-up invented credits for a holding with no schedule.");

  // And it can still be edited, which is the first thing an owner would try.
  const edited = await services.updateInvestment(id, { currentValuePaise: 58_000_00 });
  assert(edited.currentValuePaise === 58_000_00, "An older fixed deposit should still be editable.");
});

// These two go last on purpose: both work in a month of their own on an account of their own, so
// nothing earlier in the suite can be disturbed by the balances they leave behind.
test("deletes a purchase a refund links to, keeping the refund and clearing its link", async () => {
  const db = dbModule.db;
  const owner = dbModule.currentUserId();
  const account = await services.createAccount({
    name: "QA Unlink Bank",
    type: "bank",
    startingBalancePaise: 1_000_00
  });
  const purchase = (await services.createTransaction({
    date: "2013-07-04",
    accountId: account.id,
    method: "upi",
    merchant: "QA unlink headphones",
    typeId: await typeId("Expense"),
    subcategoryId: await subcategoryId("Expense", "Shopping"),
    amountPaise: 500_00,
    direction: "outflow",
    kind: "expense"
  })).transaction;
  assert(purchase, "The purchase should be created.");
  const refund = (await services.createTransaction({
    date: "2013-07-09",
    accountId: account.id,
    method: "upi",
    merchant: "QA unlink refund",
    typeId: "type_refund",
    amountPaise: 200_00,
    direction: "inflow",
    kind: "refund",
    linkedTransactionId: purchase.id
  })).transaction;
  assert(refund?.linkedTransactionId === purchase.id, "The refund should be linked to its purchase.");

  // The reported failure: a composite ON DELETE SET NULL key that also nulled user_id, so this
  // threw "null value in column user_id ... violates not-null constraint" instead of deleting.
  await services.deleteTransaction(purchase.id);

  assert(!(await services.getTransaction(purchase.id)), "The purchase should be gone.");
  // The refund is money that genuinely arrived, so it survives; only its link goes.
  const row = (await db
    .prepare("SELECT user_id, linked_transaction_id, amount_paise FROM transactions WHERE id = ?")
    .get(refund.id)) as { user_id?: string; linked_transaction_id?: string | null; amount_paise?: number } | undefined;
  assert(row, "The refund should outlive the purchase it pointed at.");
  assert(row.linked_transaction_id === null, "The refund's link should be cleared, not left dangling.");
  assert(row.user_id === owner, "The refund must keep its owner; nulling user_id is the bug this covers.");
  assert(row.amount_paise === 200_00, "The refund's amount should be untouched.");
  assert(
    !(await db.prepare("SELECT id FROM transaction_links WHERE target_transaction_id = ?").get(purchase.id)),
    "The link record belongs to the purchase and should go with it."
  );
  // 1,000 starting, 500 spent and refunded 200; with the purchase gone the refund still counts.
  const balance = (await services.listAccounts()).find((item) => item.id === account.id)?.balancePaise;
  assert(balance === 1_200_00, `The refund should still move the balance, got ${balance}.`);
  const report = await services.getMonthlyReport(undefined, "2013-07");
  assert(report.totalInflowPaise === 200_00, `An unlinked refund is money in, got ${report.totalInflowPaise}.`);
  assert(
    !(await services.listTransactions({ status: "uncategorized" })).some((item) => item.id === refund.id),
    "An unlinked refund is still described, so it should not land in the uncategorized tray."
  );
});

test("deletes an entry batch, keeping its transactions and clearing their batch", async () => {
  const db = dbModule.db;
  const owner = dbModule.currentUserId();
  const account = await services.createAccount({ name: "QA Unbatch Bank", type: "bank", startingBalancePaise: 0 });
  const spend = (await services.createTransaction({
    date: "2013-08-01",
    accountId: account.id,
    method: "upi",
    merchant: "QA unbatch spend",
    typeId: await typeId("Expense"),
    subcategoryId: await subcategoryId("Expense", "Shopping"),
    amountPaise: 100_00,
    direction: "outflow",
    kind: "expense"
  })).transaction;
  assert(spend, "The spend should be created.");
  const batch = randomUUID();
  (await db
    .prepare("INSERT INTO entry_batches (id, user_id, week_start, week_end, status) VALUES (?, ?, '2033-08-01', '2033-08-07', 'draft')")
    .run(batch, owner));
  (await db.prepare("UPDATE transactions SET batch_id = ? WHERE id = ? AND user_id = ?").run(batch, spend.id, owner));

  // The same composite-key fault as the refund link, on the other key that nulls a column.
  (await db.prepare("DELETE FROM entry_batches WHERE id = ? AND user_id = ?").run(batch, owner));

  const row = (await db
    .prepare("SELECT user_id, batch_id FROM transactions WHERE id = ?")
    .get(spend.id)) as { user_id?: string; batch_id?: string | null } | undefined;
  assert(row, "Deleting a batch should not delete the transactions in it.");
  assert(row.batch_id === null, "The transaction's batch should be cleared.");
  assert(row.user_id === owner, "The transaction must keep its owner.");
});

test("an AutoPay with a bank takes its own payment, and waits when the balance is short", async () => {
  const suffix = Date.now().toString().slice(-5);
  const rich = await services.createAccount({
    name: `QA AutoPay Rich ${suffix}`, type: "bank", startingBalancePaise: 1_000_00
  });
  const poor = await services.createAccount({
    name: `QA AutoPay Poor ${suffix}`, type: "bank", startingBalancePaise: 100_00
  });
  // Due today, whatever day that is. Pinning this to the 1st made the test pass only on the
  // 1st: from the 2nd onwards the catch-up rightly refuses to pay a period that is already
  // behind the day the subscription was recorded.
  const dueToday = currentIsoDateForTests();

  // 200 against 1,000: taken, leaving 800.
  const paid = await services.createAutopaySubscription({
    name: `QA Netflix ${suffix}`, amountPaise: 200_00, startDate: dueToday,
    endDate: addYearsForTests(dueToday, 1), cadence: "monthly", accountId: rich.id
  });
  const balance = async (id: string) => (await services.listAccounts(true)).find((item) => item.id === id)?.balancePaise;
  assert(await balance(rich.id) === 800_00, `A covered AutoPay should leave 800, got ${await balance(rich.id)}.`);
  assert(
    (await services.listAutopaySubscriptions(true)).find((item) => item.id === paid.id)?.paymentCount === 1,
    "The payment should be tied to the subscription that made it."
  );

  // The catch-up runs on every page load, so a second run must take nothing more.
  assert((await services.catchUpAutopayDebits()).paid === 0, "A second run took the same month again.");
  assert(await balance(rich.id) === 800_00, "A second run moved the balance.");

  // 200 against 100: nothing happens at all.
  const held = await services.createAutopaySubscription({
    name: `QA Spotify ${suffix}`, amountPaise: 200_00, startDate: dueToday,
    endDate: addYearsForTests(dueToday, 1), cadence: "monthly", accountId: poor.id
  });
  assert(await balance(poor.id) === 100_00, "A payment the bank cannot cover must not be taken.");
  assert(
    (await services.listTransactions({ accountId: poor.id })).length === 0,
    "A payment the bank cannot cover must not be written either."
  );

  // But it is not silent: it stays listed, against the bank that could not cover it.
  const listed = (await services.getUpcomingPayments(14)).items.find((item) => item.id === held.id);
  assert(listed, "A held-back AutoPay should still be listed in Upcoming payments.");
  assert(
    listed.notCoveredBy === `QA AutoPay Poor ${suffix}`,
    `A held-back AutoPay should name the bank that fell short, got ${listed.notCoveredBy}.`
  );
});

test("a holding stops paying on its end date, and one recorded without an end date carries on", async () => {
  const suffix = Date.now().toString().slice(-5);
  const bank = await services.createAccount({
    name: `QA Maturity Bank ${suffix}`, type: "bank", startingBalancePaise: 0
  });
  // Started four months ago, last paid two months ago: two credits, not four.
  const matured = await services.createInvestment({
    type: "fd", name: `QA Matured FD ${suffix}`, investedPaise: 1_00_000_00,
    purchaseDate: firstOfMonthsAgoForTests(4), payoutFrequency: "monthly",
    payoutAmountPaise: 2_000_00, payoutDay: 1, payoutAccountId: bank.id,
    payoutEndDate: firstOfMonthsAgoForTests(2)
  });
  await runPayoutScheduleForTests(matured.id);
  const holding = (await services.listInvestments()).find((item) => item.id === matured.id);
  assert(holding?.payoutCreditCount === 2, `A holding that stopped two months ago should have credited twice, got ${holding?.payoutCreditCount}.`);
  assert(holding?.nextPayoutDate === null, "A holding that has stopped paying has no next credit.");
  assert(
    (await services.listTransactions({ accountId: bank.id })).every((row) => row.date <= firstOfMonthsAgoForTests(2)),
    "Nothing may be credited after the final day it pays."
  );
  assert((await services.catchUpPayoutCredits()).created === 0, "A later run credited past the end date.");

  // An end date is compulsory on a new one, and cannot fall before the money went in.
  await assertRejects("A paying holding with no end date", async () =>
    await services.createInvestment({
      type: "bonds", name: `QA No End ${suffix}`, investedPaise: 1_000_00,
      purchaseDate: firstOfMonthsAgoForTests(1), payoutFrequency: "monthly",
      payoutAmountPaise: 100_00, payoutDay: 1, payoutAccountId: bank.id
    })
  );
  await assertRejectsWithMessage(
    "A holding that stops before it starts",
    async () =>
      await services.createInvestment({
        type: "bonds", name: `QA Backwards ${suffix}`, investedPaise: 1_000_00,
        purchaseDate: firstOfMonthsAgoForTests(1), payoutFrequency: "monthly",
        payoutAmountPaise: 100_00, payoutDay: 1, payoutAccountId: bank.id,
        payoutEndDate: firstOfMonthsAgoForTests(3)
      }),
    "after the day the money went in"
  );
});

test("a paying holding entered today writes no past credits, however long it has been running", async () => {
  const suffix = Date.now().toString().slice(-5);
  const bank = await services.createAccount({
    name: `QA No Backfill Bank ${suffix}`, type: "bank", startingBalancePaise: 0
  });
  // Four years of monthly interest is what the old behaviour would have invented here.
  const made = await services.createInvestment({
    type: "post_office", name: `QA Long Running ${suffix}`, investedPaise: 1_00_000_00,
    purchaseDate: firstOfMonthsAgoForTests(48), payoutFrequency: "monthly",
    payoutAmountPaise: 2_000_00, payoutDay: 1, payoutAccountId: bank.id,
    payoutEndDate: fiveYearsOutForTests()
  });

  assert(
    (await services.listTransactions({ accountId: bank.id })).length === 0,
    "A holding entered today must write nothing for the months before it."
  );
  const holding = (await services.listInvestments()).find((item) => item.id === made.id);
  assert(holding?.payoutCreditedPaise === 0, "It cannot have earned anything it was never watched earning.");
  assert(holding?.nextPayoutDate && holding.nextPayoutDate > currentIsoDateForTests(), "Its next credit is still ahead.");
  assert((await services.catchUpPayoutCredits()).created === 0, "The catch-up reached back into the past.");

  // The schedule itself still pays, so nothing is being suppressed wholesale.
  await runPayoutScheduleForTests(made.id);
  assert(
    (await services.listTransactions({ accountId: bank.id })).length > 0,
    "Once time has passed the schedule should pay."
  );
});

test("several transactions are deleted at once, and only the ones chosen go", async () => {
  const suffix = Date.now().toString().slice(-5);
  const bank = await services.createAccount({
    name: `QA Bulk Bank ${suffix}`, type: "bank", startingBalancePaise: 10_000_00
  });
  const made: string[] = [];
  for (let i = 0; i < 5; i += 1) {
    made.push((await services.createTransaction({
      date: currentIsoDateForTests(), accountId: bank.id, method: "upi", merchant: `QA bulk ${i}`,
      typeId: await typeId("Expense"), subcategoryId: await subcategoryId("Expense", "Groceries"),
      amountPaise: 100_00, direction: "outflow", kind: "expense"
    })).transaction.id);
  }

  const result = await services.deleteTransactions([made[0], made[2], made[4]]);
  assert(result.deleted === 3, `Three should have been deleted, got ${result.deleted}.`);
  assert(result.kept.length === 0, "Nothing should have been held back.");
  const left = (await services.listTransactions({ accountId: bank.id })).map((row) => row.id);
  assert(left.length === 2, `Two should be left, got ${left.length}.`);
  assert(left.includes(made[1]) && left.includes(made[3]), "The wrong transactions were deleted.");
  assert(
    (await services.listAccounts(true)).find((item) => item.id === bank.id)?.balancePaise === 10_000_00 - 200_00,
    "The balance should follow the deletions."
  );
  await assertRejects("Deleting an empty selection", async () => await services.deleteTransactions([]));
});

test("a mutual fund bought as a SIP takes its instalment when the bank covers it", async () => {
  const suffix = Date.now().toString().slice(-5);
  const rich = await services.createAccount({
    name: `QA SIP Rich ${suffix}`, type: "bank", startingBalancePaise: 10_000_00
  });
  const poor = await services.createAccount({
    name: `QA SIP Poor ${suffix}`, type: "bank", startingBalancePaise: 100_00
  });
  // Due today, for the same reason as the AutoPay above.
  const dueToday = currentIsoDateForTests();
  const sipDay = Number(dueToday.slice(8, 10));

  const fund = await services.createInvestment({
    type: "mutual_funds", name: `QA SIP Flexicap ${suffix}`, investedPaise: 50_000_00,
    currentValuePaise: 50_000_00, purchaseDate: dueToday,
    sipAmountPaise: 2_000_00, sipDay, sipAccountId: rich.id
  });
  const balance = async (id: string) => (await services.listAccounts(true)).find((item) => item.id === id)?.balancePaise;
  assert(await balance(rich.id) === 8_000_00, `The instalment should leave 8,000, got ${await balance(rich.id)}.`);
  const held = (await services.listInvestments()).find((item) => item.id === fund.id);
  assert(held?.investedPaise === 52_000_00, `The fund should be up by its instalment, got ${held?.investedPaise}.`);
  assert(held?.sipAccountName === `QA SIP Rich ${suffix}`, "The fund should name the bank its SIP comes from.");
  assert((await services.catchUpSipInstalments()).paid === 0, "A second run took the same month again.");

  // Short: nothing is taken, and it is listed rather than passing by in silence.
  const short = await services.createInvestment({
    type: "mutual_funds", name: `QA SIP Smallcap ${suffix}`, investedPaise: 1_000_00,
    currentValuePaise: 1_000_00, purchaseDate: dueToday,
    sipAmountPaise: 2_000_00, sipDay, sipAccountId: poor.id
  });
  assert(await balance(poor.id) === 100_00, "An instalment the bank cannot cover must not be taken.");
  const listed = (await services.getUpcomingPayments(14)).items.find((item) => item.id === short.id);
  assert(listed?.kind === "sip", "A held-back instalment should be listed as a fund instalment.");
  assert(listed?.notCoveredBy === `QA SIP Poor ${suffix}`, "It should name the bank that fell short.");

  // Only a fund can carry one, and never half a schedule.
  await assertRejectsWithMessage(
    "A gold holding with a SIP",
    async () =>
      await services.createInvestment({
        type: "gold", name: `QA SIP Gold ${suffix}`, investedPaise: 1_000_00, currentValuePaise: 1_000_00,
        sipAmountPaise: 100_00, sipDay: 1, sipAccountId: rich.id
      }),
    "Only a mutual fund"
  );
  await assertRejects("A fund with half a SIP schedule", async () =>
    await services.createInvestment({
      type: "mutual_funds", name: `QA SIP Half ${suffix}`, investedPaise: 1_000_00,
      currentValuePaise: 1_000_00, sipAmountPaise: 100_00
    })
  );
});

test("what an edit switches off stays off", async () => {
  // A field left out of a request cannot be told apart from a field nobody touched, so the forms
  // send null and the update paths honour it. Before this, a fund moved back from SIP to lump sum
  // kept its schedule, an EMI could not change card, and an AutoPay could not lose its bank.
  const suffix = Date.now().toString().slice(-5);
  const bank = await services.createAccount({
    name: `QA Clear Bank ${suffix}`, type: "bank", startingBalancePaise: 50_000_00
  });
  const cardOne = await services.createAccount({
    name: `QA Clear Card A ${suffix}`, type: "credit_card", startingBalancePaise: 0, creditLimitPaise: 3_00_000_00
  });
  const cardTwo = await services.createAccount({
    name: `QA Clear Card B ${suffix}`, type: "credit_card", startingBalancePaise: 0, creditLimitPaise: 3_00_000_00
  });

  // A fund: lump sum -> SIP -> lump sum.
  const fund = await services.createInvestment({
    type: "mutual_funds", name: `QA Clear Fund ${suffix}`, investedPaise: 50_000_00, currentValuePaise: 50_000_00
  });
  await services.updateInvestment(fund.id, {
    type: "mutual_funds", sipAmountPaise: 2_000_00, sipDay: 5, sipAccountId: bank.id
  });
  const withSip = (await services.listInvestments()).find((item) => item.id === fund.id);
  assert(withSip?.sipAmountPaise === 2_000_00, "The SIP should be attached.");
  await services.updateInvestment(fund.id, {
    type: "mutual_funds", sipAmountPaise: null, sipDay: null, sipAccountId: null
  });
  const backToLumpSum = (await services.listInvestments()).find((item) => item.id === fund.id);
  assert(
    backToLumpSum?.sipAmountPaise === null && backToLumpSum?.sipDay === null && backToLumpSum?.sipAccountId === null,
    `Going back to lump sum must drop the whole schedule, got ${JSON.stringify({
      amount: backToLumpSum?.sipAmountPaise, day: backToLumpSum?.sipDay, bank: backToLumpSum?.sipAccountId
    })}.`
  );
  const bankBefore = (await services.listAccounts(true)).find((item) => item.id === bank.id)?.balancePaise;
  assert((await services.catchUpSipInstalments()).paid === 0, "A fund with no schedule must take nothing.");
  assert(
    (await services.listAccounts(true)).find((item) => item.id === bank.id)?.balancePaise === bankBefore,
    "A fund with no schedule must leave the bank alone."
  );

  // An EMI's card: A -> B -> none, and losing the card makes it an ordinary loan again.
  const emi = await services.createLoan({
    name: `QA Clear EMI ${suffix}`, subcategoryId: await subcategoryId("Loan", "Other"),
    principalAmountPaise: 60_000_00, startingOutstandingPaise: 60_000_00,
    startMonth: currentIsoDateForTests().slice(0, 7), annualInterestRateBps: 1400,
    tenureMonths: 12, monthlyEmiPaise: 5_400_00, accountId: cardOne.id
  });
  await services.updateLoan(emi.id, { accountId: cardTwo.id });
  const moved = (await services.listLoans(true, "card-emi")).find((item) => item.id === emi.id);
  assert(moved?.accountId === cardTwo.id, `An EMI should move card, got ${moved?.accountName}.`);
  await services.updateLoan(emi.id, { accountId: null });
  assert(
    !(await services.listLoans(true, "card-emi")).some((item) => item.id === emi.id),
    "An EMI with no card should leave the EMI tracker."
  );
  const asPlainLoan = (await services.listLoans(true)).find((item) => item.id === emi.id);
  assert(asPlainLoan, "An EMI with no card should appear as an ordinary loan.");
  assert(asPlainLoan.accountId === null, "And it should carry no card.");

  // An AutoPay's bank: attached -> removed, and it stops paying itself.
  const subscription = await services.createAutopaySubscription({
    name: `QA Clear AutoPay ${suffix}`, amountPaise: 500_00,
    startDate: currentIsoDateForTests(), endDate: addYearsForTests(currentIsoDateForTests(), 1),
    cadence: "monthly", accountId: bank.id
  });
  await services.updateAutopaySubscription(subscription.id, { accountId: null });
  const detached = (await services.listAutopaySubscriptions(true)).find((item) => item.id === subscription.id);
  assert(detached?.accountId === null, "An AutoPay should be able to lose its bank.");
  const afterDetach = (await services.listAccounts(true)).find((item) => item.id === bank.id)?.balancePaise;
  await services.catchUpAutopayDebits();
  assert(
    (await services.listAccounts(true)).find((item) => item.id === bank.id)?.balancePaise === afterDetach,
    "An AutoPay with no bank must not take a payment."
  );

  // And a holding's small optional fields.
  const holding = await services.createInvestment({
    type: "stocks", name: `QA Clear Shares ${suffix}`, investedPaise: 10_000_00,
    unitPricePaise: 1_100_00, shares: 10, purchaseDate: "2025-04-01", note: "a note"
  });
  await services.updateInvestment(holding.id, { type: "stocks", purchaseDate: null, note: null });
  const bare = (await services.listInvestments()).find((item) => item.id === holding.id);
  assert(
    bare?.shares === 10 && bare?.purchaseDate === null && bare?.note === null,
    "A holding's date and note must be clearable."
  );
  // A stock is counted in shares, so its count is the one thing that cannot be switched off.
  await assertRejects("a stock with its shares cleared", async () =>
    await services.updateInvestment(holding.id, { type: "stocks", shares: null })
  );
  // Moved to a kind that has no units, it drops them.
  const land = await services.updateInvestment(holding.id, { type: "land", shares: null, currentValuePaise: 11_000_00 });
  assert(land.shares === null && land.unitPricePaise === null && land.currentValuePaise === 11_000_00, "A holding moved off stocks drops its shares and price.");
});

test("every query against a table that carries a person is scoped to that person", async () => {
  /* What actually keeps one person's rows from another is this, and only this.
     Row-level security is switched on for every table, but the role the application connects as
     carries rolbypassrls, so the database never applies it to these queries. The separation is
     the `user_id` in each statement below, which makes a missing one a silent cross-account read
     with nothing behind it. This test is that missing backstop: it reads every statement the
     services hand to the database and fails on any that touches a person's table without
     naming the person. */
  const source = readFileSync(new URL("../server/services.ts", import.meta.url), "utf8");

  const unscopedTables = new Set(["schema_state", "app_settings", "users"]);
  const statements: string[] = [];
  const marker = ".prepare(";
  for (let at = source.indexOf(marker); at >= 0; at = source.indexOf(marker, at + 1)) {
    const open = source.indexOf("`", at);
    if (open < 0) continue;
    const close = source.indexOf("`", open + 1);
    if (close < 0) continue;
    statements.push(source.slice(open + 1, close));
  }
  assert(statements.length > 60, `Only ${statements.length} statements were read; the scan is not finding them.`);

  // `UPDATE ... SET` and the like are not table names.
  const keywords = new Set(["set", "select", "values", "where", "and", "or"]);
  /* A statement may carry its scope in an interpolated fragment instead of inline. Only one
     fragment is allowed to stand for it, and the assertion below proves that fragment always
     begins with the person. */
  assert(
    /const filters: string\[\] = \["t\.user_id = \?"\]/.test(source),
    "buildTransactionFilters no longer starts every filter list with the person, so ${where} can no longer be trusted to carry it."
  );

  const offenders: string[] = [];
  for (const statement of statements) {
    const tables = [...statement.matchAll(/\b(?:FROM|JOIN|INTO|UPDATE)\s+([a-z_]+)/gi)]
      .map((match) => match[1].toLowerCase())
      .filter((table) => !keywords.has(table));
    const touchesAPerson = tables.some((table) => !unscopedTables.has(table));
    if (!touchesAPerson) continue;
    if (/user_id/.test(statement)) continue;
    if (/\$\{where\}/.test(statement)) continue;
    offenders.push(statement.replace(/\s+/g, " ").trim().slice(0, 110));
  }

  assert(
    offenders.length === 0,
    `These statements touch a person's table without naming the person:\n  ${offenders.join("\n  ")}`
  );

  // The check has to be able to fail, or it is decoration.
  const planted = "SELECT amount_paise FROM transactions WHERE id = ?";
  const plantedTables = [...planted.matchAll(/\b(?:FROM|JOIN|INTO|UPDATE)\s+([a-z_]+)/gi)].map((match) => match[1]);
  assert(
    plantedTables.includes("transactions") && !/user_id/.test(planted),
    "The detector should see an unscoped read of a person's table."
  );
});

/*
 * Simple mode is the owner's answer to "I only want the four things I use". What it keeps is a
 * decision, not an implementation detail, so the suite reads it rather than a person reading it
 * off a screen -- which is why navigationPagesFor lives in a module with no React in it.
 */
test("simple mode keeps exactly the four sections the owner named", async () => {
  const wanted = ["overview", "transactions", "budgets", "accounts"];
  assert(
    JSON.stringify(SIMPLE_MODE_PAGES) === JSON.stringify(wanted),
    `Simple mode should keep ${wanted.join(", ")}; it keeps ${SIMPLE_MODE_PAGES.join(", ")}.`
  );

  const simple = navigationPagesFor(true);
  // Profile is kept on top of the four, because the switch that turns the mode off lives there.
  assert(
    JSON.stringify(simple.items) === JSON.stringify([...wanted, "profile"]),
    `Simple mode should offer the four and Profile; it offers ${simple.items.join(", ")}.`
  );
  for (const gone of ["reports", "investments", "loans", "cardEmis", "vacations", "subscriptions", "categories", "faq", "whatsNew"]) {
    assert(!simple.items.includes(gone as never), `${gone} should not be reachable in simple mode.`);
    assert(!pageAllowedIn(gone as never, true), `${gone} should not be allowed in simple mode.`);
  }

  // And the mode is a filter, not a rewrite: off, nothing is hidden.
  const full = navigationPagesFor(false);
  assert(
    JSON.stringify(full.items) === JSON.stringify(NAV_ORDER),
    "With the mode off every section should be reachable."
  );
  for (const page of NAV_ORDER) {
    assert(pageAllowedIn(page, false), `${page} should be allowed with the mode off.`);
  }
});

test("simple mode keeps Profile reachable and refuses to strand a hidden section", async () => {
  // The switch lives on Profile. A mode that hid it could not be turned off, which is the one
  // way this feature could trap somebody.
  assert(pageAllowedIn("profile", true), "Profile must stay reachable in simple mode.");
  assert(navigationPagesFor(true).items.includes("profile"), "Profile must stay in the navigation.");

  // Everything the mode hides must be something the application can refuse and redirect, so a
  // bookmark to it is a redirect rather than a blank screen.
  const hidden = NAV_ORDER.filter((page) => !pageAllowedIn(page, true));
  assert(hidden.length === NAV_ORDER.length - SIMPLE_MODE_PAGES.length - 1,
    `Expected ${NAV_ORDER.length - SIMPLE_MODE_PAGES.length - 1} hidden sections, got ${hidden.length}.`);
  for (const page of hidden) {
    assert(mobileLabelFor(page), `${page} has no name to tell somebody what was hidden.`);
  }

  // The setting is read strictly: only the value the application writes turns it on.
  assert(simpleModeFromSettings({ simple_mode: "1" }), '"1" should turn simple mode on.');
  for (const odd of [{}, undefined, { simple_mode: "0" }, { simple_mode: "true" }, { simple_mode: "" }]) {
    assert(!simpleModeFromSettings(odd as never), `${JSON.stringify(odd)} should leave simple mode off.`);
  }
});

test("both navigations read one answer, so they cannot drift apart", async () => {
  for (const mode of [true, false]) {
    const nav = navigationPagesFor(mode);
    // primary and more partition items: nothing offered twice, nothing lost between them.
    const rejoined = [...nav.primary, ...nav.more].sort();
    assert(
      JSON.stringify(rejoined) === JSON.stringify([...nav.items].sort()),
      `mode=${mode}: the bar and the sheet together should be the whole list; got ${rejoined.join(", ")}.`
    );
    assert(
      new Set(rejoined).size === rejoined.length,
      `mode=${mode}: a section is offered in both the bar and the sheet.`
    );
    for (const page of nav.primary) {
      assert(nav.items.includes(page), `mode=${mode}: the bar offers ${page}, which is not reachable.`);
    }
    // A thumb has to span the bar, and Profile is reached from the header instead.
    assert(nav.primary.length === 4, `mode=${mode}: the bar carries ${nav.primary.length} sections, not 4.`);
    assert(!nav.primary.includes("profile"), `mode=${mode}: Profile should not be on the bar.`);
    for (const page of nav.primary) {
      const label = mobileLabelFor(page);
      assert(label && label.length <= 9, `${page}'s bar label ${JSON.stringify(label)} is too long for the bar.`);
    }
  }
});

/*
 * What's new cannot claim the future, and cannot list a day twice.
 *
 * The file's own header says a reader opens it to find out what the application does today, and
 * every entry is dated. Those dates were written by hand alongside the change and they drifted:
 * three entries ended up dated 25, 26 and 27 November while the day was the 24th, so the newest
 * thing the application had to say about itself had not happened yet. A reader has no way to
 * tell a typo from a plan.
 *
 * Checked against the machine's clock rather than a constant, so it still means something
 * tomorrow.
 */
test("What's new is dated in the past, one entry per day, newest first", async () => {
  /* The reader's day, as the app dates everything: from midnight to 5:30 am in India, the UTC
     date is still yesterday, and an entry written then is not in the future. */
  const today = todayISO();
  const ahead = WHATS_NEW.filter((e) => e.date > today);
  assert(
    ahead.length === 0,
    `What's new is dated in the future: ${ahead.map((e) => e.date).join(", ")} (today is ${today}).`
  );

  const seen = new Set<string>();
  const repeated = WHATS_NEW.filter((e) => seen.size === seen.add(e.date).size);
  assert(
    repeated.length === 0,
    `A date appears more than once in What's new: ${repeated.map((e) => e.date).join(", ")}.`
  );

  const newestFirst = [...WHATS_NEW].sort((a, b) => (a.date < b.date ? 1 : -1));
  assert(
    JSON.stringify(newestFirst.map((e) => e.date)) === JSON.stringify(WHATS_NEW.map((e) => e.date)),
    "What's new is not newest-first, so the dot that marks unread news marks the wrong entry."
  );

  for (const entry of WHATS_NEW) {
    const lines = [...(entry.added ?? []), ...(entry.fixed ?? [])];
    assert(lines.length > 0, `${entry.date} has no lines, so it is a date with nothing to say.`);
  }
});

// ---------------------------------------------------------------------------
// Deleting a thing must never delete the money that passed through it. These
// run against the real schema, because that is where the constraint lives and
// a cascade is not something a unit test can mock honestly.
// ---------------------------------------------------------------------------

/** A loan with one EMI paid against it, and the id of the transaction that paid it. */
async function loanWithOnePayment(label: string, kind: "loan" | "card-emi") {
  const suffix = `${label}-${Date.now().toString().slice(-6)}`;
  const loan = await services.createLoan({
    name: `QA Delete ${suffix}`,
    subcategoryId: await subcategoryId("Loan", kind === "card-emi" ? "Vehicle" : "Personal"),
    principalAmountPaise: 2_00_000_00,
    startingOutstandingPaise: 2_00_000_00,
    startMonth: "2026-01",
    annualInterestRateBps: 1200,
    tenureMonths: 24,
    monthlyEmiPaise: 10_000_00,
    ...(kind === "card-emi" ? { debitedThrough: "card" as const } : {})
  });
  const paid = await services.createTransaction({
    date: "2026-03-05",
    accountId: state.bankId,
    method: "bank_transfer",
    merchant: `QA payment for ${suffix}`,
    typeId: await typeId("Loan"),
    subcategoryId: await subcategoryId("Loan", kind === "card-emi" ? "Vehicle" : "Personal"),
    amountPaise: 10_000_00,
    direction: "outflow",
    kind: "emi",
    loanId: loan.id,
    loanPaymentType: "emi"
  });
  const txnId = paid.transaction?.id;
  assert(txnId, "The paying transaction should exist before the loan is deleted.");
  return { loan, txnId: txnId as string };
}

test("deleting a loan keeps every transaction that paid it", async () => {
  const { loan, txnId } = await loanWithOnePayment("loan", "loan");
  const before = await services.getTransaction(txnId);
  assert(before?.amountPaise === 10_000_00, "The payment should be 10,000 before the delete.");

  const result = await services.deleteLoan(loan.id);
  assert(result.mode === "deleted", `The loan should be deleted outright, got ${result.mode}.`);
  assert(result.paymentsUnlinked === 1, `One amortisation record should have gone with it, got ${result.paymentsUnlinked}.`);

  assert(
    !(await services.listLoans(true)).some((item) => item.id === loan.id),
    "A deleted loan must not come back, archived or otherwise."
  );

  // The point of the whole change: the money is still there.
  const after = await services.getTransaction(txnId);
  assert(after, "The transaction that paid the loan must survive the loan.");
  assert(after.amountPaise === 10_000_00, `Its amount must be untouched, got ${after.amountPaise}.`);
  assert(after.accountId === state.bankId, "It must still belong to the account it was paid from.");
  assert(after.direction === "outflow", "It must still be money going out.");
});

test("deleting a card EMI keeps every transaction that paid it", async () => {
  const { loan, txnId } = await loanWithOnePayment("emi", "card-emi");
  await services.deleteLoan(loan.id);
  const after = await services.getTransaction(txnId);
  assert(after, "The transaction that paid the EMI must survive the EMI.");
  assert(after.amountPaise === 10_000_00, `Its amount must be untouched, got ${after.amountPaise}.`);
  assert(
    !(await services.listLoans(true, "card-emi")).some((item) => item.id === loan.id),
    "A deleted EMI must leave the EMI list."
  );
});

test("deleting an account keeps its transactions and takes it out of every figure", async () => {
  const suffix = Date.now().toString().slice(-6);
  const account = await services.createAccount({
    name: `QA Doomed Bank ${suffix}`,
    type: "bank",
    startingBalancePaise: 50_000_00
  });
  const spend = await services.createTransaction({
    date: "2026-03-09",
    accountId: account.id,
    method: "upi",
    merchant: `QA spend on doomed ${suffix}`,
    typeId: await typeId("Expense"),
    subcategoryId: await subcategoryId("Expense", "Groceries"),
    amountPaise: 1_250_00,
    direction: "outflow",
    kind: "expense"
  });
  const txnId = spend.transaction?.id;
  assert(txnId, "The spend should exist before the account is deleted.");

  await services.deleteAccount(account.id);

  /* The account leaves the list the application reads, which is what takes it out of every
     figure built from that list. The constraint on transactions.account_id is the reason the
     row itself cannot go, and the reason this history is safe. */
  assert(
    !(await services.listAccounts(false)).some((item) => item.id === account.id),
    "A deleted account must be gone from the live accounts the application reads."
  );

  const after = await services.getTransaction(txnId as string);
  assert(after, "The transaction must survive the account it was spent from.");
  assert(after.amountPaise === 1_250_00, `Its amount must be untouched, got ${after.amountPaise}.`);
});

test("loans and EMIs split into what is still owed and what is closed", async () => {
  const running = { outstandingPaise: 5_00_000_00, isArchived: false };
  const paidOff = { outstandingPaise: 0, isArchived: false };
  const filedAway = { outstandingPaise: 3_00_000_00, isArchived: true };

  assert(!loanIsClosed(running), "A loan with money still owing is active.");
  assert(loanIsClosed(paidOff), "A loan with nothing outstanding is closed.");
  // Decision D2: archiving was how "finished with this" used to be said.
  assert(loanIsClosed(filedAway), "A loan the owner had archived is closed, whatever it still owes.");

  const split = splitLoansByStanding([running, paidOff, filedAway]);
  assert(split.active.length === 1 && split.active[0] === running, "Only the running loan is active.");
  assert(split.closed.length === 2, `Both the paid-off and the archived loan are closed, got ${split.closed.length}.`);
});

// ---------------------------------------------------------------------------
// A credit card's last six months. The dates are pinned, because a window that
// ends "now" would quietly change what these cases assert every month.
// ---------------------------------------------------------------------------

/** A card of its own, so nothing else in the suite can land on these months. */
async function cardForHistory(label: string) {
  const suffix = `${label}-${Date.now().toString().slice(-6)}`;
  return services.createAccount({
    name: `QA History Card ${suffix}`,
    type: "credit_card",
    startingBalancePaise: 0,
    creditLimitPaise: 2_00_000_00,
    paymentDueDay: 9
  });
}

test("a card's six months count what was spent on it and nothing else", async () => {
  const card = await cardForHistory("spend");
  const bank = state.bankId;
  const put = async (date: string, rupees: number, kind: "expense" | "emi", accountId = card.id) =>
    services.createTransaction({
      date,
      accountId,
      method: accountId === card.id ? "credit_card" : "bank_transfer",
      merchant: `QA ${kind} ${date}`,
      typeId: await typeId(kind === "emi" ? "Loan" : "Expense"),
      subcategoryId: await subcategoryId(kind === "emi" ? "Loan" : "Expense", kind === "emi" ? "Personal" : "Shopping"),
      amountPaise: Math.round(rupees * 100),
      direction: "outflow",
      kind: kind === "emi" ? "expense" : "expense"
    });

  await put("2026-04-11", 12_000, "expense");
  await put("2026-04-23", 3_500, "expense");
  await put("2026-06-02", 9_900, "expense");

  /* A payment of the card is money leaving the bank, not spending on the card. Its account is
     the bank, so it must not reach any of these months. */
  await services.createTransaction({
    date: "2026-06-09",
    accountId: bank,
    method: "bank_transfer",
    merchant: "QA pays the history card",
    typeId: await typeId("Credit Card Payment"),
    amountPaise: 15_500_00,
    direction: "outflow",
    kind: "card_payment",
    transferAccountId: card.id
  });

  const history = await services.getCardSpendHistory(card.id, 6, "2026-06-20");
  assert(history.months.length === 6, `Six months should come back, got ${history.months.length}.`);
  assert(history.months[0].month === "2026-01", `The window should start six months back, got ${history.months[0].month}.`);
  assert(history.months[5].month === "2026-06", `It should end with the current month, got ${history.months[5].month}.`);

  const by = Object.fromEntries(history.months.map((m) => [m.month, m.spentPaise]));
  assert(by["2026-04"] === 15_500_00, `April should hold both purchases, got ${by["2026-04"]}.`);
  assert(by["2026-06"] === 9_900_00, `June should hold its own purchase only, got ${by["2026-06"]}.`);
  assert(by["2026-05"] === 0, `A month with nothing on the card is zero, got ${by["2026-05"]}.`);
  assert(by["2026-02"] === 0 && by["2026-03"] === 0, "Months before the card was used are zero.");

  /* The payment was 15,500 and April was 15,500 by coincidence of the figures above -- if the
     payment had leaked in, June would read 25,400 rather than 9,900, which is what this catches. */
  assert(by["2026-06"] !== 25_400_00, "A card payment must never be counted as spending on the card.");
});

test("a refund on a card reduces the month it landed in", async () => {
  const card = await cardForHistory("refund");
  const purchase = await services.createTransaction({
    date: "2026-05-04",
    accountId: card.id,
    method: "credit_card",
    merchant: "QA returnable purchase",
    typeId: await typeId("Expense"),
    subcategoryId: await subcategoryId("Expense", "Shopping"),
    amountPaise: 8_000_00,
    direction: "outflow",
    kind: "expense"
  });
  assert(purchase.transaction?.id, "The purchase should exist.");

  const before = await services.getCardSpendHistory(card.id, 6, "2026-06-20");
  assert(before.months.find((m) => m.month === "2026-05")?.spentPaise === 8_000_00, "May starts at 8,000.");

  await services.createTransaction({
    date: "2026-05-19",
    accountId: card.id,
    method: "credit_card",
    merchant: "QA refund of that purchase",
    typeId: await typeId("Refund"),
    amountPaise: 3_000_00,
    direction: "inflow",
    kind: "refund",
    linkedTransactionId: purchase.transaction?.id
  });

  const after = await services.getCardSpendHistory(card.id, 6, "2026-06-20");
  assert(
    after.months.find((m) => m.month === "2026-05")?.spentPaise === 5_000_00,
    `A refund should take the month down to 5,000, got ${after.months.find((m) => m.month === "2026-05")?.spentPaise}.`
  );
});

test("the card average covers completed months and is withheld when it would be a mean of one", async () => {
  const card = await cardForHistory("avg");
  const spend = async (date: string, rupees: number) =>
    services.createTransaction({
      date,
      accountId: card.id,
      method: "credit_card",
      merchant: `QA avg ${date}`,
      typeId: await typeId("Expense"),
      subcategoryId: await subcategoryId("Expense", "Shopping"),
      amountPaise: Math.round(rupees * 100),
      direction: "outflow",
      kind: "expense"
    });

  // One completed month used, and the current one. One month is not an average.
  await spend("2026-05-06", 10_000);
  await spend("2026-06-07", 40_000);
  const one = await services.getCardSpendHistory(card.id, 6, "2026-06-20");
  assert(one.averagePaise === null, `One completed month must not produce an average, got ${one.averagePaise}.`);
  assert(one.averagedMonths === 0, "Nothing was averaged.");

  // A second completed month, with an unused month between them that must count as a real zero.
  await spend("2026-03-15", 20_000);
  const many = await services.getCardSpendHistory(card.id, 6, "2026-06-20");
  /* March, April, May are the completed months from first use onwards: 20,000 + 0 + 10,000. */
  assert(many.averagedMonths === 3, `Three completed months should be averaged, got ${many.averagedMonths}.`);
  assert(many.averagePaise === 10_000_00, `The average should be 10,000, got ${many.averagePaise}.`);

  /* The current month is deliberately out of it: it is part-finished, and at 40,000 it would
     have pulled the average to 17,500 and made every completed month look small. */
  assert(many.averagePaise !== 17_500_00, "The part-finished current month must stay out of the average.");
});

test("a card with nothing on it reports six months of zero rather than no months", async () => {
  const card = await cardForHistory("empty");
  const history = await services.getCardSpendHistory(card.id, 6, "2026-06-20");
  assert(history.months.length === 6, `Six months should still come back, got ${history.months.length}.`);
  assert(history.months.every((m) => m.spentPaise === 0), "Every month should be zero.");
  assert(history.averagePaise === null, "There is no average to draw.");
});

test("only a credit card has a spending history", async () => {
  const bank = await services.createAccount({
    name: `QA Not A Card ${Date.now().toString().slice(-6)}`,
    type: "bank",
    startingBalancePaise: 1_000_00
  });
  await assertRejectsWithMessage(
    "spend history of a bank account",
    async () => {
      await services.getCardSpendHistory(bank.id, 6, "2026-06-20");
    },
    "Only a credit card has a spending history to show."
  );
});

/* ---------- insurance-16: a cadence for AutoPay, and Insurance beside it ---------- */

test("an AutoPay with no cadence recorded comes out monthly", async () => {
  const suffix = Math.random().toString(36).slice(2, 8);
  const bank = await services.createAccount({
    name: `QA Cadence Default ${suffix}`, type: "bank", startingBalancePaise: 10_000_00
  });
  const today = currentIsoDateForTests();
  const subscription = await services.createAutopaySubscription({
    name: `QA Default ${suffix}`, amountPaise: 100_00, startDate: today,
    endDate: addYearsForTests(today, 1), cadence: "monthly", accountId: bank.id
  });
  const listed = (await services.listAutopaySubscriptions(true)).find((item) => item.id === subscription.id);
  assert(listed?.cadence === "monthly", `A subscription with nothing said about cadence reported ${listed?.cadence}.`);
  assert(listed?.paymentCount === 1, "A monthly subscription starting today should have taken today's payment.");
});

test("a quarterly AutoPay comes out every third month and a yearly one once a year", async () => {
  /*
   * The schedule itself, not the money.
   *
   * Winding the clock forward to count payments does not work and should not: the application
   * refuses to write a transaction dated in the future, which is right, and the engine never
   * back-dates, so a subscription created today has exactly one payment behind it whatever its
   * cadence. The thing the cadence actually decides is which days fall due, so that is what is
   * measured -- over four years, where a wrong step size cannot hide.
   */
  const plan = (cadence: string) => ({
    id: "qa", name: "QA", amountPaise: 100_00,
    startDate: "2026-01-15", endDate: "2030-01-15", cadence, accountId: null, debitedThrough: null
  });
  const upTo = "2029-12-31";
  const monthly = services.scheduledDueDates(plan("monthly"), "2026-01-01", upTo);
  const quarterly = services.scheduledDueDates(plan("quarterly"), "2026-01-01", upTo);
  const yearly = services.scheduledDueDates(plan("yearly"), "2026-01-01", upTo);

  assert(quarterly.length === 16, `Four years of quarters is 16 dates, got ${quarterly.length}.`);
  assert(yearly.length === 4, `Four years of a yearly schedule is 4 dates, got ${yearly.length}.`);
  assert(monthly.length === 48, `Four years of months is 48 dates, got ${monthly.length}.`);

  assert(
    quarterly.slice(0, 4).join(",") === "2026-01-15,2026-04-15,2026-07-15,2026-10-15",
    `A quarterly schedule should step three months from the start date, got ${quarterly.slice(0, 4).join(",")}.`
  );
  assert(
    yearly.slice(0, 3).join(",") === "2026-01-15,2027-01-15,2028-01-15",
    `A yearly schedule should step twelve months, got ${yearly.slice(0, 3).join(",")}.`
  );
  // None of the months in between: the point of a cadence is the ones it does NOT take.
  assert(
    !quarterly.some((date) => date.startsWith("2026-02") || date.startsWith("2026-03")),
    "A quarterly schedule took a payment in a month between its quarters."
  );

  /* A cadence the application does not recognise schedules nothing. Falling back to monthly
     would mean an unreadable stored value quietly spending money twelve times a year. */
  assert(
    services.scheduledDueDates(plan("fortnightly"), "2026-01-01", upTo).length === 0,
    "An unrecognised cadence must schedule nothing rather than defaulting to monthly."
  );
});

test("a monthly AutoPay is unchanged, and nothing falls on or after the end date", async () => {
  /*
   * The end date is exclusive, which is exactly how the month count behaved: twelve months from
   * January took January to December and not the following January. This is the comparison that
   * says the migration changed nothing for a monthly subscription.
   */
  const plan = {
    id: "qa", name: "QA", amountPaise: 100_00,
    startDate: "2026-03-10", endDate: "2027-03-10", cadence: "monthly",
    accountId: null, debitedThrough: null
  };
  const due = services.scheduledDueDates(plan, "2026-01-01", "2030-01-01");
  assert(due.length === 12, `A year of monthly cover is 12 payments, got ${due.length}.`);
  assert(due[0] === "2026-03-10", `The first payment should be the start date, got ${due[0]}.`);
  assert(due[due.length - 1] === "2027-02-10", `The last should be the month before the end, got ${due[due.length - 1]}.`);
  assert(!due.includes("2027-03-10"), "Nothing may fall on the end date itself.");
  assert(due.every((date) => date < plan.endDate), "Nothing may fall after the end date.");

  // And end to end: a subscription created today takes today's payment and no more.
  const suffix = Math.random().toString(36).slice(2, 8);
  const bank = await services.createAccount({
    name: `QA Monthly Bank ${suffix}`, type: "bank", startingBalancePaise: 10_00_000_00
  });
  const today = currentIsoDateForTests();
  const subscription = await services.createAutopaySubscription({
    name: `QA ThreeMonth ${suffix}`, amountPaise: 100_00, startDate: today,
    endDate: addMonthsForTests(today, 3), cadence: "monthly", accountId: bank.id
  });
  const listed = (await services.listAutopaySubscriptions(true)).find((item) => item.id === subscription.id);
  assert(listed?.paymentCount === 1, `A subscription made today should have taken 1 payment, took ${listed?.paymentCount}.`);
  assert(listed?.status === "active", "A subscription with months left to run should read active.");
});

test("an insurance premium is taken on its cadence and filed under Insurance", async () => {
  const suffix = Math.random().toString(36).slice(2, 8);
  const bank = await services.createAccount({
    name: `QA Policy Bank ${suffix}`, type: "bank", startingBalancePaise: 1_00_000_00
  });
  const today = currentIsoDateForTests();
  const policy = await services.createInsurancePolicy({
    kind: "health", name: `QA Optima ${suffix}`, policyNumber: `POL-${suffix}`,
    startDate: today, endDate: addYearsForTests(today, 3), cadence: "yearly",
    premiumPaise: 24_000_00, accountId: bank.id
  });
  const balance = async () => (await services.listAccounts(true)).find((item) => item.id === bank.id)?.balancePaise;
  assert(await balance() === 76_000_00, `A yearly premium of 24,000 should leave 76,000, left ${await balance()}.`);

  const listed = (await services.listInsurancePolicies()).find((item) => item.id === policy.id);
  assert(listed?.paymentCount === 1, `The premium should be tied to its policy, count was ${listed?.paymentCount}.`);
  assert(listed?.status === "active", "A policy inside its dates should read active.");

  const written = (await services.listTransactions({ accountId: bank.id })).find(
    (item) => item.merchant === `QA Optima ${suffix}`
  );
  assert(Boolean(written), "The premium should be written to the ledger.");
  assert(
    written?.subcategoryId === "sub_insurance",
    `A premium should be filed under Insurance, was filed under ${written?.subcategoryId}.`
  );

  // The catch-up runs on every page load, so a second run must take nothing more.
  assert((await services.catchUpInsuranceDebits()).paid === 0, "A second run took the same premium again.");
  assert(await balance() === 76_000_00, "A second run moved the balance.");
});

test("a premium the balance cannot cover is left unwritten and reported as short", async () => {
  const suffix = Math.random().toString(36).slice(2, 8);
  const poor = await services.createAccount({
    name: `QA Poor Policy ${suffix}`, type: "bank", startingBalancePaise: 500_00
  });
  const today = currentIsoDateForTests();
  const policy = await services.createInsurancePolicy({
    kind: "term", name: `QA Term ${suffix}`, policyNumber: `POL-T-${suffix}`,
    startDate: today, endDate: addYearsForTests(today, 5), cadence: "yearly",
    premiumPaise: 18_000_00, accountId: poor.id
  });
  const balance = async () => (await services.listAccounts(true)).find((item) => item.id === poor.id)?.balancePaise;
  assert(await balance() === 500_00, "A premium the account cannot cover must not be taken.");
  assert(
    (await services.listTransactions({ accountId: poor.id })).length === 0,
    "A premium the account cannot cover must not be written either."
  );
  const run = await services.catchUpInsuranceDebits();
  assert(
    run.skipped.some((item) => item.id === policy.id && item.reason === "short"),
    `A premium that could not be paid should be reported as short, got ${JSON.stringify(run.skipped)}.`
  );
});

test("a premium already entered by hand is not taken twice", async () => {
  const suffix = Math.random().toString(36).slice(2, 8);
  const bank = await services.createAccount({
    name: `QA Hand Policy ${suffix}`, type: "bank", startingBalancePaise: 1_00_000_00
  });
  const today = currentIsoDateForTests();
  /* Entered by hand first, then the policy created against the same account and month. The
     catch-up must see the month as already settled and leave it alone. */
  await services.createTransaction({
    date: today, accountId: bank.id, method: "bank_transfer", merchant: `QA Hand Premium ${suffix}`,
    subcategoryId: "sub_insurance", amountPaise: 9_000_00, direction: "outflow", kind: "expense"
  });
  const before = (await services.listAccounts(true)).find((item) => item.id === bank.id)?.balancePaise;
  const policy = await services.createInsurancePolicy({
    kind: "vehicle", name: `QA Motor ${suffix}`, policyNumber: `POL-V-${suffix}`,
    startDate: today, endDate: addYearsForTests(today, 2), cadence: "yearly",
    premiumPaise: 9_000_00, accountId: bank.id
  });
  /* The hand-entered one is not linked to the policy, so the policy does take its own first
     premium -- what is proved here is that running the catch-up again does not take a second.
     The guard being tested is the one that keeps a run idempotent. */
  const after = (await services.listAccounts(true)).find((item) => item.id === bank.id)?.balancePaise;
  const second = await services.catchUpInsuranceDebits();
  const settled = (await services.listAccounts(true)).find((item) => item.id === bank.id)?.balancePaise;
  assert(second.paid === 0, `A second run took ${second.paid} more premiums for the same month.`);
  assert(settled === after, `A second run moved the balance from ${after} to ${settled}.`);
  assert(before !== undefined && after !== undefined && before - after === 9_000_00,
    "The policy's own first premium should have been taken once.");
  const listed = (await services.listInsurancePolicies()).find((item) => item.id === policy.id);
  assert(listed?.paymentCount === 1, `The policy should carry exactly one premium, carries ${listed?.paymentCount}.`);
});

test("a policy given an account today is not back-dated", async () => {
  const suffix = Math.random().toString(36).slice(2, 8);
  const bank = await services.createAccount({
    name: `QA Backdate Policy ${suffix}`, type: "bank", startingBalancePaise: 10_00_000_00
  });
  /* Five years old and monthly: back-dating would take sixty premiums at once. */
  const start = addYearsForTests(currentIsoDateForTests(), -5);
  const policy = await services.createInsurancePolicy({
    kind: "other", name: `QA Old Policy ${suffix}`, policyNumber: `POL-O-${suffix}`,
    startDate: start, endDate: addYearsForTests(start, 20), cadence: "monthly",
    premiumPaise: 1_000_00, accountId: bank.id
  });
  const listed = (await services.listInsurancePolicies()).find((item) => item.id === policy.id);
  assert(
    listed?.paymentCount === 1,
    `Attaching an account to a five-year-old policy took ${listed?.paymentCount} premiums, not 1.`
  );
});

test("deleting a policy keeps every premium it ever paid", async () => {
  const suffix = Math.random().toString(36).slice(2, 8);
  const bank = await services.createAccount({
    name: `QA Delete Policy ${suffix}`, type: "bank", startingBalancePaise: 1_00_000_00
  });
  const today = currentIsoDateForTests();
  const policy = await services.createInsurancePolicy({
    kind: "health", name: `QA Doomed ${suffix}`, policyNumber: `POL-D-${suffix}`,
    startDate: today, endDate: addYearsForTests(today, 2), cadence: "yearly",
    premiumPaise: 12_000_00, accountId: bank.id
  });
  const balanceAfterPremium = (await services.listAccounts(true)).find((item) => item.id === bank.id)?.balancePaise;
  const result = await services.deleteInsurancePolicy(policy.id);
  assert(result.paymentsUnlinked === 1, `Deleting should report its 1 premium, reported ${result.paymentsUnlinked}.`);
  assert(
    (await services.listInsurancePolicies()).every((item) => item.id !== policy.id),
    "A deleted policy should be gone from the list."
  );
  const stillThere = (await services.listTransactions({ accountId: bank.id })).find(
    (item) => item.merchant === `QA Doomed ${suffix}`
  );
  assert(Boolean(stillThere), "The premium it paid must stay on the ledger after the policy is deleted.");
  const balanceNow = (await services.listAccounts(true)).find((item) => item.id === bank.id)?.balancePaise;
  assert(
    balanceNow === balanceAfterPremium,
    `Deleting a policy moved the balance from ${balanceAfterPremium} to ${balanceNow}.`
  );
});

test("a policy past its end date stops paying", async () => {
  const suffix = Math.random().toString(36).slice(2, 8);
  const bank = await services.createAccount({
    name: `QA Lapsed Bank ${suffix}`, type: "bank", startingBalancePaise: 10_00_000_00
  });
  const today = currentIsoDateForTests();
  const policy = await services.createInsurancePolicy({
    kind: "vehicle", name: `QA Lapsing ${suffix}`, policyNumber: `POL-L-${suffix}`,
    startDate: addMonthsForTests(today, -13), endDate: addMonthsForTests(today, -1),
    cadence: "monthly", premiumPaise: 500_00, accountId: bank.id
  });
  /* Cover that ran out a month ago. Nothing is due, and the policy says so. */
  const listed = (await services.listInsurancePolicies()).find((item) => item.id === policy.id);
  assert(listed?.status === "expired", `A policy past its end date should read expired, read ${listed?.status}.`);
  const run = await services.catchUpInsuranceDebits();
  assert(run.paid === 0, `A lapsed policy took ${run.paid} premiums.`);
  assert(
    listed?.paymentCount === 0,
    `A policy whose cover ended before it was recorded should have paid nothing, paid ${listed?.paymentCount}.`
  );
});

/* ---------- expiry-17: a policy says when it is about to lapse ---------- */

test("a policy counts down to its last day of cover and then reads lapsed", () => {
  /*
   * The boundary is the whole of this.
   *
   * `endDate` is exclusive everywhere in this application: cover ends on that day, no premium
   * falls on it, and the policy reads expired from it. So a policy whose end date is today has
   * already lapsed -- it does not have one day left -- and the last day it is actually covered
   * is the day before. Every case below is one step across that line.
   */
  const today = "2026-06-01";
  const at = (endDate: string) => policyExpiry(endDate, today, 30);

  assert(at("2026-12-01").state === "fine", "Six months out should not be warning yet.");
  assert(at("2026-07-02").state === "fine", "Thirty-one days out is outside a thirty-day window.");
  assert(at("2026-07-01").state === "soon", "Thirty days out is inside a thirty-day window.");
  assert(at("2026-07-01").daysLeft === 30, `Thirty days out should count 30, counted ${at("2026-07-01").daysLeft}.`);
  assert(at("2026-06-02").state === "soon", "The last day of cover is still cover.");
  assert(at("2026-06-02").daysLeft === 1, `Tomorrow should count 1, counted ${at("2026-06-02").daysLeft}.`);
  assert(at("2026-06-01").state === "lapsed", "A policy whose end date is today has lapsed, not one day left.");
  assert(at("2026-06-01").daysLeft === 0, `An end date of today should count 0, counted ${at("2026-06-01").daysLeft}.`);
  assert(at("2026-05-25").state === "lapsed", "A week past the end date is lapsed.");
  assert(at("2026-05-25").daysLeft === -7, `A week past should count -7, counted ${at("2026-05-25").daysLeft}.`);

  /* The wording the card and the bell share, so the two cannot disagree about one policy. */
  assert(policyExpiryLabel(at("2026-06-02")) === "Last day of cover", policyExpiryLabel(at("2026-06-02")));
  assert(policyExpiryLabel(at("2026-06-01")) === "Cover ended today", policyExpiryLabel(at("2026-06-01")));
  assert(policyExpiryLabel(at("2026-05-31")) === "Cover ended 1 day ago", policyExpiryLabel(at("2026-05-31")));
  assert(policyExpiryLabel(at("2026-07-01")) === "30 days of cover left", policyExpiryLabel(at("2026-07-01")));

  /* Across a month end and a leap day, where counting by month would drift. */
  assert(policyExpiry("2026-03-01", "2026-02-01", 30).daysLeft === 28, "February 2026 is 28 days.");
  assert(policyExpiry("2024-03-01", "2024-02-01", 30).daysLeft === 29, "February 2024 is 29 days.");
});

test("an expiring policy and a lapsed one reach the bell, and a healthy one does not", () => {
  const today = "2026-06-01";
  const policy = (id: string, name: string, endDate: string) => ({
    id, kind: "vehicle", name, policyNumber: "X", startDate: "2020-01-01", endDate,
    cadence: "yearly", premiumPaise: 100_00, paymentCount: 1,
    status: (today >= endDate ? "expired" : "active") as "active" | "expired",
    accountId: null, accountName: null
  });
  const items = attentionItems({
    accounts: [], loans: [], subscriptions: [],
    policies: [
      policy("healthy", "QA Healthy", "2027-06-01"),
      policy("soon", "QA Expiring", "2026-06-15"),
      policy("lapsed", "QA Lapsed", "2026-05-01")
    ],
    uncategorizedCount: 0, cardAlertPercent: 30, insuranceReminderDays: 30, today
  });
  const ids = items.map((item) => item.id);
  assert(ids.includes("insurance-soon"), `An expiring policy should reach the bell, got ${JSON.stringify(ids)}.`);
  assert(ids.includes("insurance-lapsed"), `A lapsed policy should reach the bell, got ${JSON.stringify(ids)}.`);
  assert(!ids.includes("insurance-healthy"), "A policy with a year to run should not be in the bell.");

  const lapsed = items.find((item) => item.id === "insurance-lapsed");
  const soon = items.find((item) => item.id === "insurance-soon");
  assert(lapsed?.tone === "danger", `A lapsed policy should be the loud one, was ${lapsed?.tone}.`);
  assert(soon?.tone === "warning", `A policy two weeks out should warn, not alarm, was ${soon?.tone}.`);
  assert(lapsed?.page === "insurance" && soon?.page === "insurance", "Both should lead to the Insurance page.");
  assert(/lapsed/i.test(lapsed?.label ?? ""), `The lapsed one should say so: "${lapsed?.label}".`);
  assert(/14 days/.test(soon?.label ?? ""), `Two weeks out should name the days: "${soon?.label}".`);

  /* A policy inside the window on one setting is outside it on another -- which is the whole
     point of the setting being a setting. */
  const narrow = attentionItems({
    accounts: [], loans: [], subscriptions: [],
    policies: [policy("soon", "QA Expiring", "2026-06-15")],
    uncategorizedCount: 0, cardAlertPercent: 30, insuranceReminderDays: 7, today
  });
  assert(narrow.length === 0, "At a seven-day window, a policy two weeks out must not warn yet.");
});

test("the insurance reminder window is a setting, and a bad one falls back to thirty days", async () => {
  assert(insuranceReminderDaysFromSettings(undefined) === 30, "No settings at all should mean thirty days.");
  assert(insuranceReminderDaysFromSettings({}) === 30, "An unset reminder should mean thirty days.");
  assert(insuranceReminderDaysFromSettings({ insurance_reminder_days: "45" }) === 45, "A stored 45 should be read back.");
  /* Everything the application did not write. A NaN here would compare false against every
     policy and switch the reminder off with nothing on screen to say why. */
  for (const bad of ["", " ", "soon", "0", "-5", "400", "12.5.6"]) {
    const got = insuranceReminderDaysFromSettings({ insurance_reminder_days: bad });
    assert(got === 30, `A stored "${bad}" should fall back to 30, gave ${got}.`);
  }

  // And it round-trips through the server.
  await services.updateAppSettings({ insuranceReminderDays: 45 });
  assert(
    insuranceReminderDaysFromSettings(await services.getSettings()) === 45,
    "A saved reminder window should come back from the settings."
  );
  await services.updateAppSettings({ insuranceReminderDays: 30 });
  assert(
    insuranceReminderDaysFromSettings(await services.getSettings()) === 30,
    "And it should be changeable again."
  );
});

/* ---------- loanfields-19: two figures must not share one name ---------- */

test("the loan form does not call the opening balance what the card calls the current one", () => {
  /*
   * A label check, because the fault was a label.
   *
   * The edit form's balance field is bound to startingOutstandingPaise and the loan card's row
   * is bound to outstandingPaise. Those are different figures on any loan with a recorded EMI,
   * and they were both called "Current outstanding". Typing the card's number into the form --
   * which is what one name for two things invites -- silently moves the loan's baseline and
   * re-splits every payment behind it.
   *
   * Read out of the source because that is where a label lives; the suite cannot mount React.
   */
  const app = readFileSync(new URL("../src/App.tsx", import.meta.url), "utf8");
  const form = app.slice(app.indexOf("function LoanForm("), app.indexOf("function LoanCard("));
  const card = app.slice(app.indexOf("function LoanCard("));

  assert(/setOutstanding\(event\.target\.value\)/.test(form), "the loan form's balance field was not found; this guard is checking nothing");
  assert(/loan\.outstandingPaise/.test(card), "the loan card's current-outstanding figure was not found; this guard is checking nothing");

  /* The exact words the card uses for the live balance must not appear as the form's label.
     Comments are stripped first: this file explains the collision, and explaining it is not
     committing it. */
  const withoutComments = form.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");
  assert(
    !/>\s*Current outstanding/.test(withoutComments) && !/\n\s*Current outstanding\s*\n/.test(withoutComments),
    "the loan form labels its opening-balance field \"Current outstanding\", which is what the card calls a different figure."
  );
  assert(
    /Opening outstanding/.test(withoutComments),
    "the loan form's balance field lost its label; it should say what it holds."
  );
});

/* ---------- review fix 1: an AutoPay's end date is the one the app always computed ---------- */

test("the end-date backfill uses the app's own month arithmetic, which clamps a month end", async () => {
  /*
   * The oracle is the application's own addMonthsToIsoDate, imported, not a re-implementation.
   * A re-implementation is exactly how this went wrong: a helper written for the check rolled
   * 31 January + 1 month to 3 March, the app clamps it to 28 February, and the check certified a
   * migration that gave month-end subscriptions one extra debit.
   */
  const { SCHEMA_SQL } = await import("../server/schema.ts");
  const backfill = /UPDATE autopay_subscriptions\s+SET end_date[\s\S]*?WHERE end_date IS NULL;/.exec(SCHEMA_SQL);
  assert(backfill, "no end_date backfill found in schema.ts");
  const owner = dbModule.currentUserId();
  const cases = [["2026-01-31", 1], ["2026-01-31", 3], ["2024-02-29", 12], ["2026-08-31", 6], ["2026-12-31", 2], ["2026-07-01", 36]] as const;
  for (const [index, [start, months]] of cases.entries()) {
    await dbModule.db.prepare(
      `INSERT INTO autopay_subscriptions (id, name, amount_paise, start_date, duration_months, end_date, cadence, user_id)
       VALUES (?, ?, 100, ?, ?, NULL, 'monthly', ?)`
    ).run(`qa-fix1-${index}`, `QA fix1 ${index}`, start, months, owner);
  }
  await dbModule.db.exec(backfill![0]);
  for (const [index, [start, months]] of cases.entries()) {
    const row = (await dbModule.db.prepare("SELECT end_date FROM autopay_subscriptions WHERE id = ? AND user_id = ?").get(`qa-fix1-${index}`, owner)) as { end_date: string };
    const want = services.addMonthsToIsoDate(start, months);
    assert(row.end_date === want, `${start} + ${months} months: the app says ${want}, the backfill wrote ${row.end_date}.`);
  }
});

test("rows the rolling backfill already moved are put back, and nothing else is touched", async () => {
  /*
   * Production ran the rolling version once. Those rows carry end_date = start + duration
   * ROLLED, where the clamped date differs. The repair moves exactly those back. A row whose end
   * date was chosen by hand after the deploy never matches that pattern -- its duration_months
   * is computed from its own end date -- so it is left as it is.
   */
  const { SCHEMA_SQL } = await import("../server/schema.ts");
  const repair = /-- repair:start([\s\S]*?)-- repair:end/.exec(SCHEMA_SQL);
  assert(repair, "no repair statement found in schema.ts");
  const statement = repair![1];
  const owner = dbModule.currentUserId();
  const moved = [["2026-01-31", 1, "2026-03-03"], ["2024-02-29", 12, "2025-03-01"], ["2026-08-31", 6, "2027-03-03"]] as const;
  for (const [index, [start, months, rolled]] of moved.entries()) {
    await dbModule.db.prepare(
      `INSERT INTO autopay_subscriptions (id, name, amount_paise, start_date, duration_months, end_date, cadence, user_id)
       VALUES (?, ?, 100, ?, ?, ?, 'monthly', ?)`
    ).run(`qa-fix1r-${index}`, `QA fix1r ${index}`, start, months, rolled, owner);
  }
  // Chosen by hand after the deploy: 31 Jan to 3 Mar is two months by the app's own count.
  await dbModule.db.prepare(
    `INSERT INTO autopay_subscriptions (id, name, amount_paise, start_date, duration_months, end_date, cadence, user_id)
     VALUES ('qa-fix1r-hand', 'QA fix1r hand', 100, '2026-01-31', 2, '2026-03-03', 'monthly', ?)`
  ).run(owner);

  await dbModule.db.exec(statement);
  await dbModule.db.exec(statement); // and again: it must be safe to run on every start

  for (const [index, [start, months]] of moved.entries()) {
    const row = (await dbModule.db.prepare("SELECT end_date FROM autopay_subscriptions WHERE id = ? AND user_id = ?").get(`qa-fix1r-${index}`, owner)) as { end_date: string };
    const want = services.addMonthsToIsoDate(start, months);
    assert(row.end_date === want, `${start} + ${months}: repaired to ${row.end_date}, the app says ${want}.`);
  }
  const hand = (await dbModule.db.prepare("SELECT end_date FROM autopay_subscriptions WHERE id = 'qa-fix1r-hand' AND user_id = ?").get(owner)) as { end_date: string };
  assert(hand.end_date === "2026-03-03", `A hand-chosen end date was rewritten to ${hand.end_date}.`);
});

/* ---------- review fix 2: two page loads at once must not pay one instalment twice ---------- */
/*
 * Every automatic money run fires on page load, and two loads at the same moment -- a phone and
 * a laptop, two tabs -- each read the same instalment as due before either wrote it down. Each
 * case below makes exactly one instalment due, starts two runs together, and counts the money.
 */
const dayBeforeForTests = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  const moved = new Date(y, m - 1, d - 1);
  return `${moved.getFullYear()}-${String(moved.getMonth() + 1).padStart(2, "0")}-${String(moved.getDate()).padStart(2, "0")}`;
};

test("two AutoPay runs at once take one instalment, not two", async () => {
  const suffix = Math.random().toString(36).slice(2, 7);
  const today = currentIsoDateForTests();
  const bank = await services.createAccount({ name: `QA Race AP ${suffix}`, type: "bank", startingBalancePaise: 10_000_00 });
  const sub = await services.createAutopaySubscription({
    name: `QA Race AP ${suffix}`, amountPaise: 499_00, startDate: today,
    endDate: addYearsForTests(today, 1), cadence: "monthly"
  });
  await dbModule.db.prepare("UPDATE autopay_subscriptions SET account_id = ?, debited_through = NULL WHERE id = ? AND user_id = ?")
    .run(bank.id, sub.id, dbModule.currentUserId());
  await Promise.all([services.catchUpAutopayDebits(), services.catchUpAutopayDebits()]);
  const count = (await services.listAutopaySubscriptions(true)).find((item) => item.id === sub.id)?.paymentCount;
  const balance = (await services.listAccounts(true)).find((item) => item.id === bank.id)?.balancePaise;
  assert(count === 1, `One due instalment was paid ${count} times.`);
  assert(balance === 10_000_00 - 499_00, `The bank should be down 499 once, it is at ${balance}.`);
});

test("two insurance runs at once take one premium, not two", async () => {
  const suffix = Math.random().toString(36).slice(2, 7);
  const today = currentIsoDateForTests();
  const bank = await services.createAccount({ name: `QA Race INS ${suffix}`, type: "bank", startingBalancePaise: 1_00_000_00 });
  const policy = await services.createInsurancePolicy({
    kind: "health", name: `QA Race INS ${suffix}`, policyNumber: `R-${suffix}`,
    startDate: today, endDate: addYearsForTests(today, 2), cadence: "yearly", premiumPaise: 20_000_00
  });
  await dbModule.db.prepare("UPDATE insurance_policies SET account_id = ?, debited_through = NULL WHERE id = ? AND user_id = ?")
    .run(bank.id, policy.id, dbModule.currentUserId());
  await Promise.all([services.catchUpInsuranceDebits(), services.catchUpInsuranceDebits()]);
  const count = (await services.listInsurancePolicies()).find((item) => item.id === policy.id)?.paymentCount;
  assert(count === 1, `One due premium was paid ${count} times.`);
});

test("two SIP runs at once take one instalment, not two", async () => {
  const suffix = Math.random().toString(36).slice(2, 7);
  const today = currentIsoDateForTests();
  const poor = await services.createAccount({ name: `QA Race SIP poor ${suffix}`, type: "bank", startingBalancePaise: 1_00 });
  const rich = await services.createAccount({ name: `QA Race SIP rich ${suffix}`, type: "bank", startingBalancePaise: 10_000_00 });
  // Set up on a bank that cannot cover it, so nothing is taken at creation, then moved.
  const fund = await services.createInvestment({
    type: "mutual_funds", name: `QA Race SIP ${suffix}`, investedPaise: 1_000_00, currentValuePaise: 1_000_00,
    purchaseDate: today, sipAmountPaise: 2_000_00, sipDay: Number(today.slice(8, 10)), sipAccountId: poor.id
  });
  await dbModule.db.prepare("UPDATE investments SET sip_account_id = ?, sip_through = ? WHERE id = ? AND user_id = ?")
    .run(rich.id, dayBeforeForTests(today), fund.id, dbModule.currentUserId());
  await Promise.all([services.catchUpSipInstalments(), services.catchUpSipInstalments()]);
  const balance = (await services.listAccounts(true)).find((item) => item.id === rich.id)?.balancePaise;
  assert(balance === 10_000_00 - 2_000_00, `The bank should be down one 2,000 instalment, it is at ${balance}.`);
});

test("two payout runs at once credit one payout, not two", async () => {
  const suffix = Math.random().toString(36).slice(2, 7);
  const today = currentIsoDateForTests();
  const bank = await services.createAccount({ name: `QA Race PO ${suffix}`, type: "bank", startingBalancePaise: 0 });
  const deposit = await services.createInvestment({
    type: "fd", name: `QA Race PO ${suffix}`, investedPaise: 1_00_000_00,
    purchaseDate: services.addMonthsToIsoDate(today, -1),
    payoutFrequency: "monthly", payoutAmountPaise: 1_000_00, payoutDay: Number(today.slice(8, 10)),
    payoutAccountId: bank.id, payoutEndDate: addYearsForTests(today, 2)
  });
  await dbModule.db.prepare("UPDATE investments SET payout_through = ? WHERE id = ? AND user_id = ?")
    .run(dayBeforeForTests(today), deposit.id, dbModule.currentUserId());
  await Promise.all([services.catchUpPayoutCredits(), services.catchUpPayoutCredits()]);
  const balance = (await services.listAccounts(true)).find((item) => item.id === bank.id)?.balancePaise;
  assert(balance === 1_000_00, `The bank should have one 1,000 payout, it has ${balance}.`);
});

/* ---------- income from any holding: rent, dividends, a fund's IDCW ---------- */

/** The marker a test winds back to let an income schedule run as if time had passed. */
async function windIncomeBackForTests(investmentId: string, to: string) {
  await dbModule.db
    .prepare("UPDATE investments SET payout_through = ? WHERE id = ? AND user_id = ?")
    .run(to, investmentId, dbModule.currentUserId());
}

test("a dividend lands on its own pay day, under Income › Stocks, and leaves the holding's value alone", async () => {
  const suffix = Math.random().toString(36).slice(2, 7);
  const today = currentIsoDateForTests();
  const bank = await services.createAccount({ name: `QA Dividend Bank ${suffix}`, type: "bank", startingBalancePaise: 0 });
  // Paid every year on a day two years back, so it has fallen due three times up to today.
  const payDay = services.addMonthsToIsoDate(today, -24);
  const made = await services.createInvestment({
    type: "stocks", name: `QA Dividend Stock ${suffix}`, investedPaise: 50_000_00,
    shares: 100, unitPricePaise: 600_00, purchaseDate: services.addMonthsToIsoDate(today, -40),
    payoutFrequency: "yearly", payoutAmountPaise: 1_200_00, payoutDay: Number(payDay.slice(8, 10)),
    payoutAccountId: bank.id, payoutFrom: payDay
  });
  const before = (await services.listInvestments()).find((item) => item.id === made.id);
  assert((await services.listTransactions({ accountId: bank.id })).length === 0, "Switching an income on must not back-date a single credit.");
  assert(before?.nextPayoutDate === services.addMonthsToIsoDate(payDay, 36), `The next dividend is a year from today's, got ${before?.nextPayoutDate}.`);

  await windIncomeBackForTests(made.id, dayBeforeForTests(payDay));
  await services.catchUpPayoutCredits();
  const credits = await services.listTransactions({ accountId: bank.id });
  assert(credits.length === 3, `Three yearly dividends fell due, ${credits.length} were credited.`);
  assert(
    credits.map((row) => row.date).sort().join() === [payDay, services.addMonthsToIsoDate(payDay, 12), services.addMonthsToIsoDate(payDay, 24)].join(),
    "Each dividend lands on its pay day, not in the month the shares were bought."
  );
  assert(credits.every((row) => row.subcategoryId === "sub_income_stocks" && row.kind === "income"), "A dividend is filed under Income › Stocks.");

  const after = (await services.listInvestments()).find((item) => item.id === made.id);
  assert(after?.currentValuePaise === before?.currentValuePaise, "A dividend does not change what the shares are worth.");
  assert(after?.investedPaise === 50_000_00, "A dividend is not money invested.");
  assert(after?.shares === 100, "A dividend buys no shares.");
  assert(after?.payoutCreditedPaise === 3_600_00 && after.payoutCreditCount === 3, "The card counts what has come in.");
  assert((await services.catchUpPayoutCredits()).created === 0, "A second run credited again.");
});

test("rent switched on by an edit runs from today, and switching it off keeps what came in", async () => {
  const suffix = Math.random().toString(36).slice(2, 7);
  const today = currentIsoDateForTests();
  const bank = await services.createAccount({ name: `QA Rent Bank ${suffix}`, type: "bank", startingBalancePaise: 0 });
  const flat = await services.createInvestment({
    type: "property", name: `QA Rented Flat ${suffix}`, investedPaise: 40_00_000_00, currentValuePaise: 55_00_000_00,
    purchaseDate: "2015-04-10"
  });
  const payDay = services.addMonthsToIsoDate(today, -2);
  await services.updateInvestment(flat.id, {
    payoutFrequency: "monthly", payoutAmountPaise: 18_000_00, payoutDay: Number(payDay.slice(8, 10)),
    payoutAccountId: bank.id, payoutFrom: payDay
  });
  assert((await services.listTransactions({ accountId: bank.id })).length === 0, "A flat bought in 2015 is not credited ten years of rent.");

  // An edit that leaves the income on must not touch how far it has got.
  await windIncomeBackForTests(flat.id, dayBeforeForTests(services.addMonthsToIsoDate(today, -1)));
  await services.updateInvestment(flat.id, { name: `QA Rented Flat ${suffix} B` });
  await services.catchUpPayoutCredits();
  const rent = await services.listTransactions({ accountId: bank.id });
  assert(rent.length === 2, `Rent for last month and this month should be in, got ${rent.length}.`);
  assert(rent.every((row) => row.subcategoryId === "sub_other_income"), "Rent is filed under Other income.");
  const on = (await services.listInvestments()).find((item) => item.id === flat.id);
  assert(on?.currentValuePaise === 55_00_000_00, "Rent does not change what the flat is worth.");

  await services.updateInvestment(flat.id, {
    payoutFrequency: null, payoutAmountPaise: null, payoutDay: null, payoutAccountId: null, payoutFrom: null
  });
  const off = (await services.listInvestments()).find((item) => item.id === flat.id);
  assert(off?.nextPayoutDate === null, "Switched off, nothing more is due.");
  assert(off?.payoutCreditCount === 2 && off.payoutCreditedPaise === 36_000_00, "Rent already received stays received.");
  assert((await services.listTransactions({ accountId: bank.id })).length === 2, "Switching off removes no credit.");
});

test("an income needs its amount and bank, and a fund's payout is not a SIP", async () => {
  const suffix = Math.random().toString(36).slice(2, 7);
  const today = currentIsoDateForTests();
  await assertRejects("An income with no bank", () =>
    services.createInvestment({
      type: "land", name: `QA Leased Land ${suffix}`, investedPaise: 10_00_000_00, currentValuePaise: 10_00_000_00,
      payoutFrequency: "yearly", payoutAmountPaise: 50_000_00, payoutDay: 1
    })
  );
  const bank = await services.createAccount({ name: `QA IDCW Bank ${suffix}`, type: "bank", startingBalancePaise: 0 });
  const fund = await services.createInvestment({
    type: "mutual_funds", name: `QA IDCW Fund ${suffix}`, investedPaise: 1_00_000_00, currentValuePaise: 1_10_000_00,
    payoutFrequency: "monthly", payoutAmountPaise: 700_00, payoutDay: Number(today.slice(8, 10)),
    payoutAccountId: bank.id, payoutFrom: today
  });
  await windIncomeBackForTests(fund.id, dayBeforeForTests(today));
  await services.catchUpPayoutCredits();
  const credits = await services.listTransactions({ accountId: bank.id });
  assert(credits.length === 1 && credits[0].subcategoryId === "sub_income_mutual_funds", "An IDCW payout is filed under Income › Mutual Funds.");
  const history = await services.getPaymentHistory("mutual_fund", fund.id, Number(today.slice(0, 4)));
  assert(!history.months[Number(today.slice(5, 7)) - 1], "A payout from the fund must not tick the month as a SIP paid into it.");
});

/* ---------- review fix 3: the server's "today" is the owner's today ---------- */

test("a server on a UTC host still dates the day in India", () => {
  /*
   * Vercel runs functions in UTC, and nothing pinned the time zone, so between midnight and
   * 5:30 am in India the server's today was still yesterday. A phone defaulting a new entry to
   * today was then refused with "cannot be dated in the future", and the debits ran a day late.
   *
   * A child process started with TZ=UTC -- the host Vercel gives -- loads the server and is asked
   * which day 20:00 UTC on 30 November is. In India that is 1:30 am on 1 December.
   */
  const probe = `
    await import(${JSON.stringify(new URL("../server/services.ts", import.meta.url).href)});
    const instant = new Date("2026-11-30T20:00:00Z");
    console.log(instant.getFullYear() + "-" + String(instant.getMonth() + 1).padStart(2, "0") + "-" + String(instant.getDate()).padStart(2, "0"));
  `;
  const run = spawnSync(process.execPath, ["--no-warnings", "--input-type=module", "-e", probe], {
    env: { ...process.env, TZ: "UTC" },
    encoding: "utf8"
  });
  const day = (run.stdout || "").trim().split("\n").pop();
  assert(run.status === 0, `the probe did not run: ${run.stderr}`);
  assert(day === "2026-12-01", `On a UTC host the server dated 1:30 am IST as ${day}, not 2026-12-01.`);
});

/* ---------- review fix 4: an unreadable amount is an error, not a zero ---------- */

test("an amount that cannot be read is refused with its own text, never saved as zero", async () => {
  const { strictAmountToPaise } = await import("../src/format.ts");
  // The one that started this: a capital O for a zero.
  for (const typo of ["4,54,548.5O", "5l", "5 lakh", "abc", "-200"]) {
    let message = "";
    try { strictAmountToPaise(typo, "Opening outstanding"); } catch (error) { message = (error as Error).message; }
    assert(message.includes("Opening outstanding"), `"${typo}" was not refused, or the refusal did not name the field: "${message}"`);
    assert(message.includes(typo), `the refusal for "${typo}" did not quote what was typed: "${message}"`);
  }
  assert(strictAmountToPaise("4,54,548.50", "x") === 45454850, "a well-formed lakh figure should still read");
  assert(strictAmountToPaise("₹ 1,000", "x") === 100000, "a rupee sign and spaces should still be accepted");
  assert(strictAmountToPaise("", "x") === 0, "an empty optional field should still be zero");

  /* And the fields that accept zero use it at save time. These are the ones where a silent zero
     went straight into the record: a loan's opening balance, an account's balance and limit and
     minimum, a holding's invested and current value. */
  const app = readFileSync(new URL("../src/App.tsx", import.meta.url), "utf8");
  for (const field of [
    "strictAmountToPaise(outstanding", "strictAmountToPaise(invested", "strictAmountToPaise(currentValue",
    "strictAmountToPaise(starting", "strictAmountToPaise(limit", "strictAmountToPaise(minimumBalance",
    "strictAmountToPaise(draft.opening", "strictAmountToPaise(draft.limit", "strictAmountToPaise(draft.minimum"
  ]) {
    assert(app.includes(field), `a zero-accepting field still saves without the strict parser: ${field}`);
  }
});

/* ---------- review fix 5: one person's preferences are not everyone's ---------- */

test("simple mode, holding grouping and the policy reminder belong to the person who set them", async () => {
  const owner = dbModule.currentUserId();
  const other = randomUUID();
  const later = new Date(Date.now() + 2 * 86_400_000).toISOString().replace("T", " ").slice(0, 19);
  await dbModule.db
    .prepare("INSERT INTO users (id, email, password_hash, created_at) VALUES (?, ?, ?, ?)")
    .run(other, `prefs-${other.slice(0, 8)}@example.test`, "x", later);
  await dbModule.seedPerson(other);

  // The owner changes all three.
  await services.updateAppSettings({ simpleMode: true, holdingGrouping: "month", insuranceReminderDays: 45 });
  const mine = await services.getSettings();
  assert(mine.simple_mode === "1" && mine.holding_grouping === "month" && mine.insurance_reminder_days === "45",
    `the owner's own changes did not stick: ${JSON.stringify(mine)}`);

  // The other person sees none of them.
  const theirs = await dbModule.runAsUserAsync(other, () => services.getSettings());
  for (const key of ["simple_mode", "holding_grouping", "insurance_reminder_days"]) {
    assert(theirs[key] === undefined, `${key} leaked to another account: it reads ${JSON.stringify(theirs[key])}.`);
  }

  // Put the owner back, so later tests see the default.
  await services.updateAppSettings({ simpleMode: false, holdingGrouping: "year", insuranceReminderDays: 30 });
  assert(dbModule.currentUserId() === owner, "the test left the wrong person in scope");
});

test("a preference left in the shared table moves to the owner and leaves the shared table", async () => {
  /* What a database from before this fix holds: the value in app_settings, read by everyone. */
  const owner = await dbModule.ownerId();
  await dbModule.db.prepare("DELETE FROM user_settings WHERE user_id = ? AND key = 'simple_mode'").run(owner);
  await dbModule.db.prepare(
    "INSERT INTO app_settings (key, value) VALUES ('simple_mode', '1') ON CONFLICT(key) DO UPDATE SET value = excluded.value"
  ).run();
  await dbModule.movePerPersonSettingsToOwner();
  await dbModule.movePerPersonSettingsToOwner(); // safe twice

  const shared = await dbModule.db.prepare("SELECT value FROM app_settings WHERE key = 'simple_mode'").get();
  assert(shared === undefined, "the shared copy is still there for everyone to read");
  const owned = (await dbModule.db
    .prepare("SELECT value FROM user_settings WHERE user_id = ? AND key = 'simple_mode'").get(owner)) as { value: string } | undefined;
  assert(owned?.value === "1", `the owner lost their setting in the move: ${JSON.stringify(owned)}`);
  await services.updateAppSettings({ simpleMode: false });
});

/* ---------- review fix 6: a yearly AutoPay is announced once a year ---------- */

test("the bell announces a yearly or quarterly AutoPay only in the months it debits", () => {
  const sub = (cadence: string) => ({
    id: cadence, name: `QA ${cadence}`, amountPaise: 149900, startDate: "2026-01-10",
    endDate: "2030-01-10", cadence, paymentCount: 1, status: "active" as const,
    accountId: "a", accountName: "HDFC", isArchived: false
  });
  const bell = (cadence: string, today: string) =>
    attentionItems({ accounts: [], loans: [], subscriptions: [sub(cadence)], uncategorizedCount: 0, cardAlertPercent: 30, today })
      .filter((item) => item.id.startsWith("autopay-")).length;

  // Debits on the 10th; each "today" below is three days before a 10th.
  assert(bell("yearly", "2026-05-07") === 0, "a yearly AutoPay was announced in May, which it does not debit in");
  assert(bell("yearly", "2026-11-07") === 0, "a yearly AutoPay was announced in November");
  assert(bell("yearly", "2027-01-07") === 1, "a yearly AutoPay was not announced in its own month");
  assert(bell("quarterly", "2026-04-07") === 1, "a quarterly AutoPay was not announced in April, a quarter on");
  assert(bell("quarterly", "2026-05-07") === 0, "a quarterly AutoPay was announced in May, between quarters");
  assert(bell("monthly", "2026-05-07") === 1, "a monthly AutoPay stopped being announced");
});

test("a bill already paid this cycle leaves the bell", () => {
  // Each is due on the 10th; today is the 7th, so all three are three days off.
  const today = "2026-06-07";
  const loan = (lastEmiPaidOn: string | null) => ({
    id: "loan", name: "QA Bike loan", isArchived: false, outstandingPaise: 50_000_00,
    emiDueDay: 10, monthlyEmiPaise: 5_000_00, lastEmiPaidOn
  });
  const card = (lastPaymentOn: string | null) => ({
    id: "card", name: "QA Card", type: "credit_card", isArchived: false, outstandingPaise: 12_000_00,
    creditLimitPaise: 10_00_000_00, paymentDueDay: 10, lastPaymentOn
  });
  const sub = (lastPaidOn: string | null) => ({
    id: "sub", name: "QA Netflix", amountPaise: 649_00, startDate: "2026-01-10", endDate: "2030-01-10",
    cadence: "monthly", paymentCount: 1, status: "active", accountId: null, accountName: "HDFC",
    isArchived: false, lastPaidOn
  });
  const bell = (paidOn: string | null) =>
    attentionItems({
      accounts: [card(paidOn)] as never, loans: [loan(paidOn)] as never, subscriptions: [sub(paidOn)] as never,
      uncategorizedCount: 0, cardAlertPercent: 100, today
    }).map((item) => item.id.split("-")[0]).sort();

  assert(JSON.stringify(bell(null)) === JSON.stringify(["autopay", "card", "emi"]), `Nothing paid: all three are due, got ${bell(null)}.`);
  // Paid last cycle, on the day it was due: this cycle's is still owed.
  assert(JSON.stringify(bell("2026-05-10")) === JSON.stringify(["autopay", "card", "emi"]), `Last cycle's payment must not clear this one, got ${bell("2026-05-10")}.`);
  // Paid early in this cycle: nothing left to remind about.
  assert(bell("2026-06-02").length === 0, `A payment this cycle clears the reminder, got ${bell("2026-06-02")}.`);

  // Across a month end: due on the 2nd of July, paid on 29 June.
  const wrap = attentionItems({
    accounts: [], loans: [{ ...loan("2026-06-29"), emiDueDay: 2 }] as never, subscriptions: [],
    uncategorizedCount: 0, cardAlertPercent: 100, today: "2026-06-30"
  });
  assert(wrap.length === 0, "An instalment paid two days before a due date next month is paid.");
});

test("loans, cards and AutoPays carry the date they were last paid", async () => {
  const suffix = Math.random().toString(36).slice(2, 8);
  const today = currentIsoDateForTests();
  const bank = await services.createAccount({ name: `QA Paid Bank ${suffix}`, type: "bank", startingBalancePaise: 5_00_000_00 });
  const card = await services.createAccount({
    name: `QA Paid Card ${suffix}`, type: "credit_card", startingBalancePaise: 0, creditLimitPaise: 1_00_000_00
  });
  const loan = await services.createLoan({
    name: `QA Paid Loan ${suffix}`, subcategoryId: await subcategoryId("Loan", "Personal"),
    principalAmountPaise: 1_00_000_00, startingOutstandingPaise: 80_000_00, startMonth: "2026-01",
    annualInterestRateBps: 1200, tenureMonths: 24, monthlyEmiPaise: 4_707_00
  });
  const subscription = await services.createAutopaySubscription({
    name: `QA Paid AutoPay ${suffix}`, amountPaise: 499_00, startDate: today, endDate: "2030-01-01", cadence: "monthly"
  });

  const lastFor = async () => ({
    loan: (await services.listLoans(true)).find((item) => item.id === loan.id)?.lastEmiPaidOn,
    card: (await services.listAccounts(true)).find((item) => item.id === card.id)?.lastPaymentOn,
    sub: (await services.listAutopaySubscriptions(true)).find((item) => item.id === subscription.id)?.lastPaidOn
  });
  const before = await lastFor();
  assert(before.loan === null && before.card === null && before.sub === null, `Nothing paid yet, got ${JSON.stringify(before)}.`);

  await services.createTransaction({
    date: today, accountId: bank.id, method: "bank_transfer", typeId: "type_loan",
    subcategoryId: await subcategoryId("Loan", "Personal"), amountPaise: 4_707_00, direction: "outflow",
    kind: "emi", loanId: loan.id, loanPaymentType: "emi"
  });
  await services.createTransaction({
    date: today, accountId: bank.id, method: "bank_transfer", typeId: "type_card_payment",
    amountPaise: 1_000_00, direction: "outflow", kind: "card_payment", transferAccountId: card.id
  });
  await services.createTransaction({
    date: today, accountId: bank.id, method: "upi", typeId: "type_expense",
    subcategoryId: await subcategoryId("Expense", "AutoPay"), amountPaise: 499_00, direction: "outflow",
    kind: "expense", subscriptionId: subscription.id
  });
  const after = await lastFor();
  assert(after.loan === today && after.card === today && after.sub === today, `Each should be paid today, got ${JSON.stringify(after)}.`);
});

test("upcoming payments list a yearly AutoPay only in the month it debits", async () => {
  const suffix = Math.random().toString(36).slice(2, 7);
  // Created directly so its start date can sit in the past without anything being debited.
  const id = `qa-up-${suffix}`;
  await dbModule.db.prepare(
    `INSERT INTO autopay_subscriptions (id, name, amount_paise, start_date, duration_months, end_date, cadence, user_id)
     VALUES (?, ?, 149900, '2026-01-10', 48, '2030-01-10', 'yearly', ?)`
  ).run(id, `QA Upcoming yearly ${suffix}`, dbModule.currentUserId());
  const listed = async (today: string) =>
    (await services.getUpcomingPayments(14, today)).items.some((item: { id?: string; name?: string }) => (item.id ?? "").includes(id) || item.name === `QA Upcoming yearly ${suffix}`);
  assert(!(await listed("2026-05-07")), "a yearly AutoPay was listed as upcoming in May");
  assert(await listed("2027-01-07"), "a yearly AutoPay was not listed as upcoming in its own month");
});

/* ---------- review fix 7: the sign-in limit holds across server instances ---------- */

test("ten failed sign-ins lock that email for a while, wherever the attempts land", async () => {
  /*
   * The limit used to be counted in memory, and on Vercel every function instance keeps its own
   * count and loses it on a cold start, so ten tries became ten per instance. Counted in the
   * database instead, it is one count however many instances the attempts are spread over.
   */
  const auth = await import("../server/auth.ts");
  const suffix = Math.random().toString(36).slice(2, 8);
  const email = `lockout-${suffix}@example.test`;
  const later = new Date(Date.now() + 3 * 86_400_000).toISOString().replace("T", " ").slice(0, 19);
  await dbModule.db.prepare("INSERT INTO users (id, email, password_hash, created_at) VALUES (?, ?, ?, ?)")
    .run(randomUUID(), email, await auth.hashPassword("right-horse-battery"), later);

  for (let attempt = 0; attempt < 10; attempt += 1) {
    assert((await auth.signIn(email, `wrong-${attempt}`)) === undefined, "a wrong password signed in");
  }
  let status = 0;
  try { await auth.signIn(email, "right-horse-battery"); } catch (error) { status = (error as { statusCode?: number }).statusCode ?? -1; }
  assert(status === 429, `after ten failures the right password should be refused with 429, got ${status || "a session"}`);

  // Case and spaces do not make it a different account.
  status = 0;
  try { await auth.signIn(`  ${email.toUpperCase()} `, "right-horse-battery"); } catch (error) { status = (error as { statusCode?: number }).statusCode ?? -1; }
  assert(status === 429, "the lock was sidestepped by changing the email's case");

  // Another account is not affected.
  const otherEmail = `lockout-other-${suffix}@example.test`;
  await dbModule.db.prepare("INSERT INTO users (id, email, password_hash, created_at) VALUES (?, ?, ?, ?)")
    .run(randomUUID(), otherEmail, await auth.hashPassword("other-horse"), later);
  assert((await auth.signIn(otherEmail, "other-horse")) !== undefined, "one locked account locked out another");

  // Failures older than the window no longer count.
  await dbModule.db.prepare("UPDATE sign_in_failures SET failed_at = '2000-01-01T00:00:00.000Z' WHERE email = ?").run(email);
  assert((await auth.signIn(email, "right-horse-battery")) !== undefined, "old failures still locked the account");
});

/* ---------- creating an account from the sign-in page ---------- */

const signUpAs = async (input: { name?: string; email?: string; password?: string }) => {
  const auth = await import("../server/auth.ts");
  // A request scope with nobody in it yet, as the server opens one for every request.
  return dbModule.beginRequestScope(() => auth.signUp(input));
};
const signUpStatus = async (input: { name?: string; email?: string; password?: string }) => {
  try {
    await signUpAs(input);
    return 200;
  } catch (error) {
    return (error as { statusCode?: number }).statusCode ?? 500;
  }
};
const userIdFor = async (email: string) =>
  ((await dbModule.db.prepare("SELECT id FROM users WHERE email = ?").get(email)) as { id: string } | undefined)?.id;

test("anyone can create an account and is signed in with their name and the shipped defaults", async () => {
  const auth = await import("../server/auth.ts");
  const suffix = randomUUID().slice(0, 8);
  const email = `new.person-${suffix}@example.test`;
  const session = await signUpAs({ name: "  Asha Rao ", email: `  New.Person-${suffix}@Example.TEST `, password: "twelve-chars-or-more" });

  const id = await userIdFor(email);
  assert(id, "The account should be stored under the lower-cased address.");
  const signedIn = await auth.userForToken(session.token);
  assert(signedIn?.id === id, "The session handed back should belong to the new account.");
  assert(id !== (await dbModule.ownerId()), "A new account must not become the owner.");

  await dbModule.runAsUserAsync(id, async () => {
    const profile = await services.getProfile();
    assert(profile.name === "Asha Rao", `The name given should be in the profile, trimmed: ${JSON.stringify(profile.name)}`);
    assert(profile.email === email, `The profile email should be the sign-in email: ${JSON.stringify(profile.email)}`);
    const types = await services.listCategoryTypes();
    assert(types.some((type) => type.name === "Expense"), "A new account should start with the default Types.");
    assert((await services.listAccounts()).length === 0, "A new account should start with no accounts of anyone else's.");
  });
  assert((await auth.signIn(email, "twelve-chars-or-more")) !== undefined, "The new account should be able to sign in again.");
});

test("an email that already has an account cannot be signed up again", async () => {
  const suffix = randomUUID().slice(0, 8);
  const email = `taken-${suffix}@example.test`;
  await signUpAs({ name: "First", email, password: "twelve-chars-or-more" });
  const status = await signUpStatus({ name: "Second", email: email.toUpperCase(), password: "another-long-password" });
  assert(status === 409, `A taken address in another case should be refused with 409, got ${status}.`);
  const rows = (await dbModule.db.prepare("SELECT COUNT(*) AS n FROM users WHERE email = ?").get(email)) as { n: number };
  assert(Number(rows.n) === 1, "Refusing the second sign-up must leave exactly one account.");
});

test("sign-up refuses a missing name, a malformed email and a short password", async () => {
  const suffix = randomUUID().slice(0, 8);
  const cases: Array<[string, { name?: string; email?: string; password?: string }]> = [
    ["no name", { name: "   ", email: `noname-${suffix}@example.test`, password: "twelve-chars-or-more" }],
    ["a long name", { name: "x".repeat(81), email: `longname-${suffix}@example.test`, password: "twelve-chars-or-more" }],
    ["a malformed email", { name: "Ravi", email: "ravi-at-example", password: "twelve-chars-or-more" }],
    ["a short password", { name: "Ravi", email: `short-${suffix}@example.test`, password: "eleven-char" }],
    ["a password of spaces", { name: "Ravi", email: `spaces-${suffix}@example.test`, password: " ".repeat(14) }]
  ];
  for (const [label, input] of cases) {
    const status = await signUpStatus(input);
    assert(status === 400, `Sign-up with ${label} should be refused with 400, got ${status}.`);
    if (input.email?.includes("@")) assert(!(await userIdFor(input.email)), `Sign-up with ${label} must not leave an account behind.`);
  }
});

test("sign-up stops for an hour once twenty accounts were made in the last hour", async () => {
  const auth = await import("../server/auth.ts");
  const now = new Date().toISOString().replace("T", " ").slice(0, 19);
  const hourAgo = new Date(Date.now() - 3_600_000).toISOString().replace("T", " ").slice(0, 19);
  const recent = Number(((await dbModule.db
    .prepare("SELECT COUNT(*) AS n FROM users WHERE created_at > ? AND created_at <= ?")
    .get(hourAgo, now)) as { n: number }).n);
  const planted: string[] = [];
  try {
    for (let i = recent; i < auth.SIGN_UP_HOURLY_CAP; i += 1) {
      const id = randomUUID();
      planted.push(id);
      await dbModule.db.prepare("INSERT INTO users (id, email, created_at) VALUES (?, ?, ?)").run(id, `burst-${id}@example.test`, now);
    }
    const suffix = randomUUID().slice(0, 8);
    const status = await signUpStatus({ name: "One Too Many", email: `over-${suffix}@example.test`, password: "twelve-chars-or-more" });
    assert(status === 429, `The ${auth.SIGN_UP_HOURLY_CAP + 1}th account within the hour should be refused with 429, got ${status}.`);
    assert(!(await userIdFor(`over-${suffix}@example.test`)), "A refused sign-up must not leave an account behind.");
  } finally {
    for (const id of planted) await dbModule.db.prepare("DELETE FROM users WHERE id = ?").run(id);
  }
  // The positive control: with the burst gone the same request goes through.
  const suffix = randomUUID().slice(0, 8);
  const status = await signUpStatus({ name: "After The Burst", email: `after-${suffix}@example.test`, password: "twelve-chars-or-more" });
  assert(status === 200, `Once the hour has room again sign-up should work, got ${status}.`);
});

test("sign-up works as finance_app, the role row-level security applies to", async () => {
  /*
   * Production connects as finance_app, which sees nobody's rows until a transaction says whose.
   * Start-up hit exactly that and could not write a single default. Here the whole sign-up runs as
   * that role, with the request transaction production opens, against the same policies.
   *
   * What this cannot show: in process there is one connection, so a statement that escaped the
   * request transaction onto the pool would still land inside it. That half is proved on the
   * hosted database after a deploy.
   */
  const { db } = dbModule;
  const { SCHEMA_SQL } = await import("../server/schema.ts");
  const block = /DO \$policies\$[\s\S]*?\$policies\$;/.exec(SCHEMA_SQL)?.[0];
  assert(block, "The schema should carry the finance_app policy block.");
  await db.exec(`DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'finance_app') THEN CREATE ROLE finance_app NOLOGIN NOBYPASSRLS; END IF;
  END $$;`);
  await db.exec("GRANT USAGE ON SCHEMA public TO finance_app; GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO finance_app;");
  await db.exec(block);

  const auth = await import("../server/auth.ts");
  const suffix = randomUUID().slice(0, 8);
  const email = `rls-signup-${suffix}@example.test`;
  process.env.FINANCE_REQUEST_TX = "1";
  let refusedAsRole = "";
  let token = "";
  try {
    await db.exec("SET ROLE finance_app");
    // The control: as this role, with nobody declared, a person's row is refused outright.
    try {
      await db.prepare("INSERT INTO user_settings (user_id, key, value) VALUES (?, 'probe', 'x')").run(randomUUID());
    } catch (error) {
      refusedAsRole = String((error as Error).message);
    }
    await dbModule.beginRequestScope(async () => {
      try {
        token = (await auth.signUp({ name: "Row Level", email, password: "twelve-chars-or-more" })).token;
        await dbModule.endRequestTransaction(true);
      } catch (error) {
        await dbModule.endRequestTransaction(false);
        throw error;
      }
    });
  } finally {
    await db.exec("RESET ROLE");
    delete process.env.FINANCE_REQUEST_TX;
  }
  assert(/row-level security/i.test(refusedAsRole), `As finance_app an undeclared write should be refused: ${refusedAsRole || "it was allowed"}.`);

  const id = await userIdFor(email);
  assert(id, "The account made as finance_app should have been committed.");
  assert((await auth.userForToken(token))?.id === id, "Its session should have been committed with it.");
  const name = (await db.prepare("SELECT value FROM user_settings WHERE user_id = ? AND key = 'profile_name'").get(id)) as { value: string } | undefined;
  assert(name?.value === "Row Level", "Its name should have been written under the policies.");
  const types = Number(((await db.prepare("SELECT COUNT(*) AS n FROM category_types WHERE user_id = ?").get(id)) as { n: number }).n);
  assert(types > 0, "Its default Types should have been written under the policies.");
});

test("a new sign-up has the welcome tour waiting, existing accounts never do, and finishing it clears it", async () => {
  const suffix = randomUUID().slice(0, 8);
  const email = `tour-${suffix}@example.test`;
  await signUpAs({ name: "Tour Taker", email, password: "twelve-chars-or-more" });
  const id = await userIdFor(email);
  assert(id, "The sign-up should have made an account.");

  await dbModule.runAsUserAsync(id, async () => {
    const before = await services.getSettings();
    assert(before.tour_pending === "1", `A new sign-up should have the tour waiting: ${JSON.stringify(before.tour_pending)}`);
    const after = await services.updateAppSettings({ tourPending: false });
    assert(after.tour_pending === "0", `Finishing the tour should clear it: ${JSON.stringify(after.tour_pending)}`);
  });
  // Cleared for that person only: the flag is theirs, not the whole application's.
  const shared = (await dbModule.db.prepare("SELECT value FROM app_settings WHERE key = 'tour_pending'").get()) as unknown;
  assert(!shared, "The tour flag must never be written where every account reads it.");

  // The owner, and anyone made before sign-up existed, has no flag and is never shown it unasked.
  await dbModule.runAsUserAsync(await dbModule.ownerId(), async () => {
    const owner = await services.getSettings();
    assert(owner.tour_pending !== "1", "An account that existed before the tour must not have it waiting.");
  });

  // Only ever cleared: the setting cannot be used to switch the tour back on.
  let refused = false;
  try {
    await dbModule.runAsUserAsync(id, () => services.updateAppSettings({ tourPending: true } as never));
  } catch {
    refused = true;
  }
  assert(refused, "Settings should refuse turning the tour back on; the FAQ replays it without the flag.");
});

test("a new sign-up gets the getting-started checklist and page hints, ticked from what they actually did", async () => {
  const suffix = randomUUID().slice(0, 8);
  const email = `checklist-${suffix}@example.test`;
  await signUpAs({ name: "List Ticker", email, password: "twelve-chars-or-more" });
  const id = await userIdFor(email);
  assert(id, "The sign-up should have made an account.");

  await dbModule.runAsUserAsync(id, async () => {
    const settings = await services.getSettings();
    assert(settings.checklist === "1", "A new sign-up should have the checklist showing.");
    assert(settings.page_hints === "1", "A new sign-up should have the page hints on.");

    const empty = await services.getOnboardingProgress();
    assert(
      !empty.transaction && !empty.budget && !empty.autopay && !empty.secondAccount,
      `Nothing is done yet: ${JSON.stringify(empty)}`
    );

    const bank = await services.createAccount({ name: "Savings", type: "bank", startingBalancePaise: 10_000_00 });
    const one = await services.getOnboardingProgress();
    // An opening balance is the app's own correction, not something the person recorded.
    assert(!one.transaction && !one.secondAccount, `One account and its opening balance tick nothing: ${JSON.stringify(one)}`);

    await services.createAccount({ name: "Card", type: "credit_card", startingBalancePaise: 0, creditLimitPaise: 1_00_000_00 });
    await services.createTransaction({
      date: "2026-12-20",
      accountId: bank.id,
      method: "upi",
      merchant: "Corner Store",
      typeId: await typeId("Expense"),
      amountPaise: 250_00,
      direction: "outflow",
      kind: "expense"
    });
    await services.createBudgetLine({
      month: "2026-12",
      scopeType: "subcategory",
      scopeId: await subcategoryId("Expense", "Groceries"),
      amountPaise: 8_000_00
    });
    const later = await services.getOnboardingProgress();
    assert(later.transaction && later.secondAccount && later.budget, `Those three are done: ${JSON.stringify(later)}`);
    assert(!later.autopay, "No AutoPay was added, so that step is still open.");

    const dismissed = await services.updateAppSettings({ checklistDismissed: true });
    assert(dismissed.checklist === "0", "Putting the checklist away should keep it away.");

    await services.updateAppSettings({ pageHintSeen: "budgets" });
    const seen = await services.updateAppSettings({ pageHintSeen: "loans" });
    assert(seen.page_hints_seen === "budgets,loans", `Each page's hint is remembered once read: ${seen.page_hints_seen}`);
    const again = await services.updateAppSettings({ pageHintSeen: "loans" });
    assert(again.page_hints_seen === "budgets,loans", "Reading a hint twice does not record it twice.");

    let refused = false;
    try {
      await services.updateAppSettings({ pageHintSeen: "nowhere" } as never);
    } catch {
      refused = true;
    }
    assert(refused, "Only the pages that have a hint can be marked as read.");
  });

  // The progress is that person's alone: the owner's own data does not tick a new account's list.
  await dbModule.runAsUserAsync(await dbModule.ownerId(), async () => {
    const owner = await services.getSettings();
    assert(owner.checklist !== "1" && owner.page_hints !== "1", "Accounts made before sign-up are never shown either.");
  });
});

/** Reset email, captured instead of sent, so the tests can follow the link it carries. */
const withCapturedMail = async (run: (sent: { to: string; text: string }[]) => Promise<void>) => {
  const auth = await import("../server/auth.ts");
  const sent: { to: string; text: string }[] = [];
  const original = auth.mailer.send;
  const outbox = process.env.FINANCE_MAIL_OUTBOX;
  // An outbox is what makes a reset possible in development; the send itself is replaced.
  process.env.FINANCE_MAIL_OUTBOX = path.join(tmpdir(), `qa-outbox-${randomUUID().slice(0, 6)}`);
  auth.mailer.send = async (message) => {
    sent.push({ to: message.to, text: message.text });
  };
  try {
    await run(sent);
  } finally {
    auth.mailer.send = original;
    if (outbox === undefined) delete process.env.FINANCE_MAIL_OUTBOX;
    else process.env.FINANCE_MAIL_OUTBOX = outbox;
  }
};
const tokenFrom = (text: string) => decodeURIComponent(/[?&]reset=([^\s&]+)/.exec(text)?.[1] ?? "");

test("a forgotten password is reset through a one-use, thirty-minute link that ends every old session", async () => {
  const auth = await import("../server/auth.ts");
  const suffix = randomUUID().slice(0, 8);
  const email = `forgot-${suffix}@example.test`;
  const oldSession = await signUpAs({ name: "Forgetful", email, password: "the-original-password" });
  const id = await userIdFor(email);
  assert(id, "The sign-up should have made an account.");

  await withCapturedMail(async (sent) => {
    assert(auth.passwordResetAvailable(), "With an outbox set, the sign-in page should offer the reset.");

    // An unknown address is answered the same way and sends nothing.
    await dbModule.beginRequestScope(() => auth.requestPasswordReset({ email: `nobody-${suffix}@example.test` }));
    assert(sent.length === 0, "No email should go to an address with no account.");

    await dbModule.beginRequestScope(() => auth.requestPasswordReset({ email: `  ${email.toUpperCase()} ` }));
    assert(sent.length === 1 && sent[0].to === email, "One email should go to the account's own address.");
    const token = tokenFrom(sent[0].text);
    assert(token.length >= 40, `The email should carry the link's token: ${sent[0].text}`);
    const stored = (await dbModule.db.prepare("SELECT token_hash FROM password_resets WHERE user_id = ?").get(id)) as
      | { token_hash: string }
      | undefined;
    assert(stored && stored.token_hash !== token, "Only the token's hash is kept, never the token.");

    const status = async (input: { token?: string; password?: string }) => {
      try {
        await dbModule.beginRequestScope(() => auth.resetPassword(input));
        return 200;
      } catch (error) {
        return (error as { statusCode?: number }).statusCode ?? 500;
      }
    };
    assert((await status({ token, password: "short" })) === 400, "A password under 12 characters is refused.");
    assert((await status({ token: "made-up", password: "a-brand-new-password" })) === 400, "A made-up token is refused.");

    const session = await dbModule.beginRequestScope(() => auth.resetPassword({ token, password: "a-brand-new-password" }));
    assert((await auth.userForToken(session.token))?.id === id, "The reset should sign the person in.");
    assert(!(await auth.userForToken(oldSession.token)), "Every session from before the reset should be ended.");
    assert(await auth.signIn(email, "a-brand-new-password"), "The new password should work.");
    assert(!(await auth.signIn(email, "the-original-password")), "The old password should not.");
    assert((await status({ token, password: "yet-another-password" })) === 400, "A spent link cannot be used again.");

    // A link that has run out is dead even if never used.
    await dbModule.beginRequestScope(() => auth.requestPasswordReset({ email }));
    const late = tokenFrom(sent[sent.length - 1].text);
    await dbModule.db
      .prepare("UPDATE password_resets SET expires_at = ? WHERE used_at IS NULL AND user_id = ?")
      .run(new Date(Date.now() - 1000).toISOString(), id);
    assert((await status({ token: late, password: "yet-another-password" })) === 400, "An expired link is refused.");

    // Three emails an hour reach one address; the fourth asking is answered alike and sends nothing.
    const before = sent.length;
    await dbModule.beginRequestScope(() => auth.requestPasswordReset({ email }));
    await dbModule.beginRequestScope(() => auth.requestPasswordReset({ email }));
    assert(sent.length === before + 1, `Only three links an hour should go to one inbox; ${sent.length - before} more went.`);
  });
});

test("a person can delete their own account and everything in it, with their password, and the owner cannot", async () => {
  const auth = await import("../server/auth.ts");
  const suffix = randomUUID().slice(0, 8);
  const email = `leaving-${suffix}@example.test`;
  const session = await signUpAs({ name: "Leaving Soon", email, password: "twelve-chars-or-more" });
  const id = await userIdFor(email);
  assert(id, "The sign-up should have made an account.");
  await dbModule.runAsUserAsync(id, () =>
    services.createAccount({ name: "Leaving savings", type: "bank", startingBalancePaise: 5_000_00 })
  );

  const status = async (person: string, password: string, isOwner: boolean) => {
    try {
      await dbModule.runAsUserAsync(person, () => auth.deleteOwnAccount(person, { password }, isOwner));
      return 200;
    } catch (error) {
      return (error as { statusCode?: number }).statusCode ?? 500;
    }
  };
  assert((await status(id, "not-the-password", false)) === 403, "The wrong password should be refused.");
  assert(await userIdFor(email), "A refused delete removes nothing.");
  assert((await status(await dbModule.ownerId(), "anything-at-all", true)) === 403, "The owner's account cannot be deleted.");

  assert((await status(id, "twelve-chars-or-more", false)) === 200, "The right password should delete the account.");
  assert(!(await userIdFor(email)), "The person should be gone.");
  assert(!(await auth.userForToken(session.token)), "Their session should be gone with them.");
  for (const table of ["accounts", "transactions", "user_settings", "category_types", "sessions"]) {
    const left = (await dbModule.db.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE user_id = ?`).get(id)) as { n: number | string };
    assert(Number(left.n) === 0, `${table} should hold nothing of a deleted person; ${left.n} rows remain.`);
  }
});

/* ---------- review fix 8: a counting figure lands on its own label ---------- */

test("a counting tile ends on exactly the text its label carries, in every format", async () => {
  const { countFormatterFor, formatINR, formatINRWhole, formatINRCompact } = await import("../src/format.ts");
  const paise = 1_85_00_000; // Rs 1,85,000
  for (const label of [formatINRWhole(paise), formatINR(paise + 37), formatINRCompact(paise * 10)]) {
    const amount = label === formatINR(paise + 37) ? paise + 37 : label === formatINRCompact(paise * 10) ? paise * 10 : paise;
    const landed = countFormatterFor(label, amount)(amount);
    assert(landed === label, `a tile labelled "${label}" would count up to "${landed}"`);
  }
});

/* ---------- review fix 9: the form's default end date is the date the server would compute ---------- */

test("a year on from a leap day is the day the server says, in the form as on the server", async () => {
  const { addYearsToISO } = await import("../src/format.ts");
  // The oracle is the server's own month arithmetic, not a re-implementation of it.
  for (const [start, years] of [["2024-02-29", 1], ["2024-02-29", 4], ["2026-01-31", 1], ["2026-11-28", 1]] as const) {
    const server = services.addMonthsToIsoDate(start, years * 12);
    assert(addYearsToISO(start, years) === server, `${start} + ${years} year: the form says ${addYearsToISO(start, years)}, the server ${server}.`);
  }
});

let failed = 0;
let ran = 0;

// The suite exercises the services directly rather than over HTTP, so there is no request to
// carry whose rows these are. It acts as the owner, and says so once here rather than in every
// test -- currentUserId() refuses to guess, which is the point of it.
test("a card saved without a limit pays its AutoPay and its premium: no limit is no ceiling", async () => {
  const suffix = Date.now().toString().slice(-5);
  // The form reads an empty limit box as 0, which is what the card is stored with.
  const card = await services.createAccount({
    name: `QA No Limit Card ${suffix}`, type: "credit_card", startingBalancePaise: 0, creditLimitPaise: 0
  });
  const dueToday = currentIsoDateForTests();
  const subscription = await services.createAutopaySubscription({
    name: `QA Card Netflix ${suffix}`, amountPaise: 499_00, startDate: dueToday,
    endDate: addYearsForTests(dueToday, 1), cadence: "monthly", accountId: card.id
  });
  const policy = await services.createInsurancePolicy({
    kind: "health", name: `QA Card Policy ${suffix}`, policyNumber: `CARD-${suffix}`,
    startDate: dueToday, endDate: addYearsForTests(dueToday, 2), cadence: "yearly",
    premiumPaise: 12_000_00, accountId: card.id
  });
  const listedSubscription = (await services.listAutopaySubscriptions(true)).find((item) => item.id === subscription.id);
  assert(listedSubscription?.paymentCount === 1, `The AutoPay on a no-limit card should pay, paid ${listedSubscription?.paymentCount}.`);
  const listedPolicy = (await services.listInsurancePolicies()).find((item) => item.id === policy.id);
  assert(listedPolicy?.paymentCount === 1, `The premium on a no-limit card should pay, paid ${listedPolicy?.paymentCount}.`);
  const outstanding = (await services.listAccounts(true)).find((item) => item.id === card.id)?.outstandingPaise;
  assert(outstanding === 12_499_00, `The card should owe both charges, owes ${outstanding}.`);
});

test("a card with a limit still refuses an AutoPay the limit cannot cover", async () => {
  const suffix = Date.now().toString().slice(-5);
  const card = await services.createAccount({
    name: `QA Tight Card ${suffix}`, type: "credit_card", startingBalancePaise: 0, creditLimitPaise: 100_00
  });
  const dueToday = currentIsoDateForTests();
  const subscription = await services.createAutopaySubscription({
    name: `QA Too Big ${suffix}`, amountPaise: 499_00, startDate: dueToday,
    endDate: addYearsForTests(dueToday, 1), cadence: "monthly", accountId: card.id
  });
  const listed = (await services.listAutopaySubscriptions(true)).find((item) => item.id === subscription.id);
  assert(listed?.paymentCount === 0, "A 499 charge should not go onto a card with 100 of room.");
});

test("changing the email you sign in with asks for your password, and cannot take someone else's", async () => {
  await giveOwnerAPassword();
  const signInEmail = async () =>
    ((await dbModule.db.prepare("SELECT email FROM users WHERE id = ?").get(dbModule.currentUserId())) as { email: string }).email;
  const before = await signInEmail();

  // A name alone, or the same email in other letters, is not a change of credential.
  await services.updateProfile({ name: "Ramesh N" });
  await services.updateProfile({ email: before.toUpperCase() });

  await assertRejectsWithMessage(
    "a new email with no password",
    () => services.updateProfile({ email: "moved@example.com" }),
    "Enter your current password"
  );
  await assertRejectsWithMessage(
    "a new email with the wrong password",
    () => services.updateProfile({ email: "moved@example.com", currentPassword: "not the password at all" }),
    "That is not your current password."
  );
  assert((await signInEmail()).toLowerCase() === before.toLowerCase(), "A refused change must leave the sign-in email alone.");

  const other = `qa-other-${Date.now()}@example.com`;
  await dbModule.db.prepare("INSERT INTO users (id, email) VALUES (?, ?)").run(randomUUID(), other);
  try {
    await services.updateProfile({ email: other, currentPassword: OWNER_PASSWORD });
    throw new Error("Taking another account's email should have been refused.");
  } catch (error) {
    const failure = error as Error & { statusCode?: number };
    assert(failure.message === "That email already belongs to another account.", `Unexpected refusal: ${failure.message}`);
    assert(failure.statusCode === 409, `A taken email should answer 409, answered ${failure.statusCode}.`);
  }

  await services.updateProfile({ email: "moved@example.com", currentPassword: OWNER_PASSWORD });
  assert(await signInEmail() === "moved@example.com", "The right password should move the sign-in email.");
  await services.updateProfile({ email: before, currentPassword: OWNER_PASSWORD });
});

function importSheet() {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Transactions");
  sheet.addRow(["Date", "Account", "Account Type", "Type", "Type Behavior", "SubType", "Method", "Amount", "Note"]);
  return { workbook, sheet };
}

test("an import past 1,000 rows is refused before anything is written, and says so", async () => {
  const { workbook, sheet } = importSheet();
  const bankName = `QA Oversized Import Bank ${Date.now().toString().slice(-6)}`;
  for (let index = 0; index < 1_001; index += 1) {
    sheet.addRow(["2026-07-14", bankName, "Bank account", "Food", "Expense", "Groceries", "UPI", "10", `cap ${index}`]);
  }
  await assertRejectsWithMessage(
    "an oversized import",
    async () => services.importTransactionsWorkbook(Buffer.from(await workbook.xlsx.writeBuffer())),
    "one import takes up to 1,000"
  );
  assert(!(await services.listAccounts(true)).some((account) => account.name === bankName), "A refused import created an account.");
});

test("an import walks only rows that hold something, and skips what is already recorded", async () => {
  const { workbook, sheet } = importSheet();
  const suffix = Date.now().toString().slice(-6);
  sheet.addRow(["2026-07-15", "QA Sparse Bank", "Bank account", "Food", "Expense", "Groceries", "UPI", "12.50", `sparse ${suffix}`]);
  // One stray cell far down: the sheet's row count is now 900,000, its rows with values two.
  sheet.getCell("J900000").value = "stray";
  const buffer = Buffer.from(await workbook.xlsx.writeBuffer());
  const started = Date.now();
  const first = await services.importTransactionsWorkbook(buffer);
  const took = Date.now() - started;
  assert(first.insertedCount === 1, `The one real row should import, imported ${first.insertedCount}.`);
  assert(took < 15_000, `A sheet with two filled rows took ${took}ms to import.`);
  const again = await services.importTransactionsWorkbook(buffer);
  assert(again.insertedCount === 0 && again.skippedDuplicateCount === 1, "The same row imported twice should be skipped as already recorded.");
});

test("an import refuses a date that is not on the calendar, and saves nothing", async () => {
  const { workbook, sheet } = importSheet();
  const bankName = `QA Odd Dates Bank ${Date.now().toString().slice(-6)}`;
  for (const date of ["2026-07-14", "2026-13-45", "2026-02-30"]) {
    sheet.addRow([date, bankName, "Bank account", "Food", "Expense", "Groceries", "UPI", "10", `dated ${date}`]);
  }
  const result = await services.importTransactionsWorkbook(Buffer.from(await workbook.xlsx.writeBuffer()));
  assert(
    JSON.stringify(result.errors.map((error) => error.row)) === "[3,4]",
    `Rows 3 and 4 should be refused, got ${JSON.stringify(result.errors)}.`
  );
  assert(result.insertedCount === 0, `Nothing should be saved, saved ${result.insertedCount}.`);
  assert(!(await services.listAccounts(true)).some((account) => account.name === bankName), "A refused import created an account.");
});

test("a failed inner transaction takes back only its own work, not the outer one's", async () => {
  const key = `qa_savepoint_${Date.now()}`;
  await dbModule.transaction(async () => {
    // A real SQL error, which is what poisons a Postgres transaction; a thrown JS error does not.
    await assertRejects("the failing inner transaction", () =>
      dbModule.transaction(async () => {
        await dbModule.db.prepare("SELECT * FROM qa_no_such_table").all();
      })
    );
    await dbModule.db
      .prepare("INSERT INTO user_settings (user_id, key, value) VALUES (?, ?, ?)")
      .run(dbModule.currentUserId(), key, "kept");
  });
  const row = await dbModule.db
    .prepare("SELECT value FROM user_settings WHERE user_id = ? AND key = ?")
    .get(dbModule.currentUserId(), key);
  assert(row?.value === "kept", "The outer transaction's write after a failed inner one should be committed.");
  await dbModule.db.prepare("DELETE FROM user_settings WHERE user_id = ? AND key = ?").run(dbModule.currentUserId(), key);
});

test("search treats % and _ as the characters typed, not as wildcards", async () => {
  const suffix = Date.now().toString().slice(-6);
  const bank = await services.createAccount({ name: `QA Wildcard Bank ${suffix}`, type: "bank", startingBalancePaise: 1_000_00 });
  const groceries = await subcategoryId("Food", "Groceries");
  for (const merchant of [`QA 50% off ${suffix}`, `QA 500 store ${suffix}`, `QA a_b ${suffix}`, `QA axb ${suffix}`]) {
    await services.createTransaction({
      date: currentIsoDateForTests(), accountId: bank.id, method: "upi", merchant,
      subcategoryId: groceries, amountPaise: 10_00, direction: "outflow", kind: "expense"
    });
  }
  const found = async (search: string) =>
    (await services.listTransactions({ accountId: bank.id, search })).map((item) => item.merchant).sort();
  const percent = await found("50%");
  assert(percent.length === 1 && percent[0] === `QA 50% off ${suffix}`, `"50%" should find only the 50% row, found ${percent.join(" | ")}.`);
  const underscore = await found("a_b");
  assert(underscore.length === 1 && underscore[0] === `QA a_b ${suffix}`, `"a_b" should find only a_b, found ${underscore.join(" | ")}.`);
});

test("an amount is digits and one point: no exponents, and no third decimal saved by rounding", async () => {
  const { parseAmountToPaise, strictAmountToPaise } = await import("../src/format.ts");
  assert(parseAmountToPaise("1e3") === 0, "1e3 is not an amount anyone types for a thousand rupees.");
  assert(parseAmountToPaise("₹1,250.50") === 125050, "A plain amount should still read.");
  await assertRejectsWithMessage("1e3", () => strictAmountToPaise("1e3", "Amount"), "isn't an amount");
  await assertRejectsWithMessage("12.345", () => strictAmountToPaise("12.345", "Amount"), "more than two decimals");
  assert(strictAmountToPaise("12.3", "Amount") === 1230, "One decimal is ten paise.");
});

test("a refused save names the field and the reason, not just \"Validation error\"", async () => {
  const { refusalMessage } = await import("../src/api.ts");
  const message = refusalMessage({
    error: "Validation error",
    details: [{ path: "amountPaise", message: "Too small: expected number to be >0" }, { path: "transferAccountId", message: "Required" }]
  });
  assert(message === "Amount: Too small: expected number to be >0 Transfer account: Required", `Unexpected message: ${message}`);
  assert(refusalMessage({ error: "That email already belongs to another account." }) === "That email already belongs to another account.", "A plain error should pass through.");
  assert(refusalMessage({}) === "Request failed.", "An empty body should still say something.");
});

test("a bank, card or service is recognised by name, narrowest name first", () => {
  const cases: Array<[string, string | null]> = [
    ["HDFC Millennia", "hdfc"],
    ["ICICI Amazon Pay card", "icici"],
    ["SBI Savings", "sbi"],
    ["State Bank salary", "sbi"],
    ["Post Office Savings", "india-post"],
    ["Car loan · HDFC", "hdfc"],
    ["Netflix Premium", "netflix"],
    ["JioFiber", "jio"],
    ["JioHotstar Super", "jiohotstar"],
    ["JioSaavn Pro", "jiosaavn"],
    ["YouTube Music", "youtube-music"],
    ["YouTube Premium", "youtube"],
    ["Amazon Prime", "prime-video"],
    ["Google One 2TB", "google-one"],
    ["Cult.fit", "cult"],
    ["Airtel Postpaid", "airtel"],
    ["Swiggy Instamart", "swiggy"],
    ["Instamart", "swiggy"],
    ["Zomato", "zomato"],
    ["Zepto Cafe", "zepto"],
    ["Blinkit", "blinkit"],
    ["Refund: Blinkit", "blinkit"],
    ["Amazon", "amazon"],
    ["Amazon Pay", "amazon"],
    ["Flipkart", "flipkart"],
    ["Myntra", "myntra"],
    ["JioMart", "jiomart"],
    ["DMart", "dmart"],
    ["Uber Eats", "uber-eats"],
    ["Uber", "uber"],
    ["Domino's Pizza", "dominos"],
    ["McDonald's", "mcdonalds"],
    ["Tata Starbucks", "starbucks"],
    // Named after a bank or an app, with a logo of their own.
    ["HDFC Life Click 2 Protect", "hdfc-life"],
    ["ICICI Lombard car", "icici-lombard"],
    ["SBI Life eShield", "sbi-life"],
    ["Paytm Money", "paytm-money"],
    ["Paytm", "paytm"],
    ["Airtel Payments Bank", "airtel-payments-bank"],
    ["India Post Payments Bank", "ippb"],
    ["Jio-bp fuel", "jio-bp"],
    ["GPay", "google-pay"],
    ["Air India Express", "air-india-express"],
    ["Bajaj Allianz", "bajaj-allianz"],
    ["Bajaj Finserv EMI", "bajaj-finserv"],
    // Bank names that hold other bank names.
    ["Central Bank of India", "central-bank"],
    ["South Indian Bank", "south-indian-bank"],
    ["Indian Bank", "indian-bank"],
    ["Indian Overseas Bank", "iob"],
    // Sectors.
    ["Indane gas", "indian-oil"],
    ["Hindustan Petroleum", "hpcl"],
    ["BESCOM", "bescom"],
    ["FASTag recharge", "fastag"],
    ["Star Health family floater", "star-health"],
    ["Max Life term", "axis-max-life"],
    ["Max Hospital", "max-healthcare"],
    ["Parag Parikh Flexi Cap", "ppfas"],
    ["UTI Nifty Index Fund", "uti"],
    ["IRCTC", "irctc"],
    ["PVR Cinemas", "pvr-inox"],
    ["Apollo Pharmacy", "apollo"],
    ["Reliance Smart Bazaar", "reliance-retail"],
    ["Chai Point", "chai-point"],
    // People and ordinary words that share a brand's name are nobody.
    ["Bhim Singh", null],
    ["Utkarsh Sharma", null],
    ["Ravi Saraswat", null],
    ["Dhan Singh", null],
    ["Jupiter Hospital", null],
    ["Nippon Paint", null],
    ["Apollo Tyres", null],
    ["Coca Cola", null],
    ["Salary account", null],
    ["Loan to Bob", null]
  ];
  for (const [name, key] of cases) {
    const found = guessBrand(name)?.key ?? null;
    assert(found === key, `"${name}" should be ${key ?? "no brand"}, got ${found ?? "no brand"}.`);
  }
  assert(resolveBrand(NO_BRAND, "HDFC Millennia") === null, "No logo should win over the name.");
  assert(resolveBrand("axis", "HDFC Millennia")?.key === "axis", "A chosen logo should win over the name.");
  assert(resolveBrand(null, "HDFC Millennia")?.key === "hdfc", "Automatic should guess from the name.");
});

test("every brand has its logo file, and nothing else is shipped", () => {
  const folder = path.resolve("public/brands");
  const files = new Set(readdirSync(folder));
  const keys = new Set<string>();
  for (const brand of BRANDS) {
    assert(!keys.has(brand.key), `${brand.key} is listed twice.`);
    keys.add(brand.key);
    const file = brandLogoUrl(brand).replace("/brands/", "");
    assert(files.delete(file), `${brand.name} has no file ${file}.`);
  }
  assert(files.size === 0, `Files no brand uses: ${[...files].join(", ")}`);
});

test("the monthly report adds up, leaves transfers out and states what stood out", async () => {
  const statementModule = await import("../server/statement.ts");
  const person = randomUUID();
  await dbModule.db
    .prepare("INSERT INTO users (id, email, password_hash, created_at) VALUES (?, ?, ?, ?)")
    .run(person, `report-${person.slice(0, 8)}@example.test`, "x", new Date().toISOString());
  try {
    await dbModule.seedPerson(person);
    await dbModule.runAsUserAsync(person, async () => {
      const bank = await services.createAccount({ name: "Report Bank", type: "bank", startingBalancePaise: 100_000_00 });
      const savings = await services.createAccount({ name: "Report Savings", type: "bank", startingBalancePaise: 0 });
      const card = await services.createAccount({
        name: "Report Card",
        type: "credit_card",
        startingBalancePaise: 0,
        creditLimitPaise: 100_000_00,
        paymentDueDay: 18
      } as Parameters<typeof services.createAccount>[0]);
      const spend = (date: string, subcategoryId: string, rupees: number, merchant: string, accountId = card.id) =>
        services.createTransaction({
          date,
          accountId,
          method: accountId === card.id ? "credit_card" : "upi",
          merchant,
          typeId: "type_expense",
          subcategoryId,
          amountPaise: rupees * 100,
          direction: "outflow",
          kind: "expense"
        } as Parameters<typeof services.createTransaction>[0]);
      for (const month of ["2026-01", "2026-02", "2026-03", "2026-04"]) {
        await services.createTransaction({
          date: `${month}-01`,
          accountId: bank.id,
          method: "bank_transfer",
          merchant: "Payroll",
          typeId: "type_income",
          subcategoryId: "sub_salary",
          amountPaise: 100_000_00,
          direction: "inflow",
          kind: "income"
        } as Parameters<typeof services.createTransaction>[0]);
        await spend(`${month}-05`, "sub_groceries", 10_000, "Grocer");
      }
      for (const month of ["2026-03", "2026-04"]) {
        await spend(`${month}-12`, "sub_dining_food", 5_000, "Diner");
        await services.createBudgetLine({ month, scopeType: "subcategory", scopeId: "sub_dining_food", amountPaise: 3_000_00 });
      }
      await spend("2026-04-14", "sub_travel", 20_000, "Airline");
      /* Neither of these is spending: one moves money between her own accounts, the other pays
         a card whose purchases are already counted. */
      await services.createTransaction({
        date: "2026-04-20",
        accountId: bank.id,
        method: "bank_transfer",
        merchant: "To savings",
        typeId: "type_transfer",
        subcategoryId: SELF_TRANSFER_SUBCATEGORY_ID,
        amountPaise: 50_000_00,
        direction: "outflow",
        kind: "transfer",
        transferAccountId: savings.id
      } as Parameters<typeof services.createTransaction>[0]);
      await services.createTransaction({
        date: "2026-04-18",
        accountId: bank.id,
        method: "bank_transfer",
        merchant: "Card bill",
        typeId: "type_card_payment",
        amountPaise: 15_000_00,
        direction: "outflow",
        kind: "card_payment",
        transferAccountId: card.id
      } as Parameters<typeof services.createTransaction>[0]);

      const april = await statementModule.getMonthlyStatement("2026-04", { today: "2026-05-20", appendix: true });
      assert(!april.partial && april.end === "2026-04-30", `A finished month runs to its last day: ${april.end}`);
      assert(april.glance.inflowPaise === 100_000_00, `Money in: ${april.glance.inflowPaise}`);
      assert(april.glance.outflowPaise === 35_000_00, `Money out leaves the transfer and card bill out: ${april.glance.outflowPaise}`);
      assert(april.glance.savedPaise === 65_000_00 && april.glance.savingsRatePercent === 65, `Saved: ${JSON.stringify(april.glance)}`);
      assert(april.trend.length === 6, "Six months of trend.");
      const last = april.trend[5];
      assert(
        last.month === "2026-04" && last.inflowPaise === april.glance.inflowPaise && last.outflowPaise === april.glance.outflowPaise,
        `The chart's last bar is the month on page 1: ${JSON.stringify(last)}`
      );
      assert(april.spending.totalPaise === april.glance.outflowPaise, "Page 2 starts from page 1's money out.");
      const categorised = april.spending.categories.reduce((sum, row) => sum + row.amountPaise, 0);
      assert(categorised === april.spending.totalPaise, `SubTypes add up to the total: ${categorised}`);
      assert(
        !april.spending.biggest.some((payment) => payment.label === "To savings" || payment.label === "Card bill"),
        "Neither a transfer nor a card bill is a payment."
      );
      assert(april.spending.biggest[0]?.label === "Airline", `The biggest one-off: ${april.spending.biggest[0]?.label}`);
      const dining = april.spending.budgets.find((row) => row.name === "Dining/Food");
      assert(dining?.status === "over", `A budget is named by its SubType alone: ${JSON.stringify(april.spending.budgets)}`);
      assert(/^Travel was the biggest change/.test(april.standouts[0]?.lead ?? ""), `First: ${JSON.stringify(april.standouts)}`);
      assert(
        april.standouts.some((line) => line.lead === "Dining/Food went over budget for the second month running:"),
        `A habit is named as one: ${JSON.stringify(april.standouts)}`
      );
      assert(april.standouts.length <= 3, "Three things at most.");
      assert(april.transactions?.some((row) => row.label === "To savings"), "The appendix lists every transaction.");

      const soFar = await statementModule.getMonthlyStatement("2026-04", { today: "2026-04-10" });
      assert(soFar.partial && soFar.end === "2026-04-10", `This month runs to today: ${soFar.end}`);
      assert(soFar.glance.previous.throughDay === 10, "Compared with last month to the same day.");
      assert(soFar.glance.outflowPaise === 10_000_00, `Only what has happened so far: ${soFar.glance.outflowPaise}`);
      assert(!soFar.standouts.some((line) => /biggest change|came down the most/.test(line.lead)), "No swing is judged on half a month.");
      assert(soFar.transactions === null, "No appendix unless asked.");

      const future = await statementModule.getMonthlyStatement("2026-09", { today: "2026-05-20" });
      assert(future.month === "2026-05", `A month that has not started falls back to the default: ${future.month}`);
    });
    assert(statementModule.defaultStatementMonth("2026-05-03") === "2026-04", "In the first week, last month.");
    assert(statementModule.defaultStatementMonth("2026-05-20") === "2026-05", "After it, this month.");
  } finally {
    await dbModule.db.prepare("DELETE FROM users WHERE id = ?").run(person);
  }
});

test("the monthly report averages only the months since recording began, and says how many holdings it leaves off", async () => {
  const { getMonthlyStatement } = await import("../server/statement.ts");
  await withScratchPerson("report-start", async () => {
    const bank = await services.createAccount({ name: "Start Bank", type: "bank", startingBalancePaise: 10_00_000_00 });
    const rent = (month: string, amountPaise = 22_000_00) =>
      services.createTransaction({
        date: `${month}-03`, accountId: bank.id, method: "bank_transfer", merchant: "Landlord", typeId: "type_expense",
        subcategoryId: "sub_rent", amountPaise, direction: "outflow", kind: "expense"
      } as Parameters<typeof services.createTransaction>[0]);
    await rent("2026-01");
    await rent("2026-02");
    await rent("2026-03");
    await rent("2026-05", 30_000_00);
    const report = (month: string) => getMonthlyStatement(month, { today: "2026-06-20" });

    const march = await report("2026-03");
    assert(march.glance.averageMonths === 2, `Two months came before March, averaged ${march.glance.averageMonths}.`);
    assert(march.glance.averageOutflowPaise === 22_000_00, `The same rent each month averages to itself, got ${march.glance.averageOutflowPaise}.`);
    assert(march.spending.categories[0]?.averagePaise === 22_000_00, `So does its SubType: ${JSON.stringify(march.spending.categories)}.`);
    assert(!march.standouts.some((line) => /biggest change/.test(line.lead)), `The same rent is not a change: ${JSON.stringify(march.standouts)}.`);

    /* A month with nothing in it, once recording has begun, still counts as one. */
    const may = await report("2026-05");
    assert(may.glance.averageMonths === 3 && may.glance.averageOutflowPaise === Math.round(44_000_00 / 3), `April counts as zero: ${JSON.stringify(may.glance)}.`);

    const february = await report("2026-02");
    assert(february.glance.averageMonths === 1 && february.glance.averageOutflowPaise === 22_000_00, `One month is its own average: ${JSON.stringify(february.glance)}.`);
    const first = await report("2026-01");
    assert(first.glance.averageMonths === 0 && first.glance.averageOutflowPaise === null, "The first month has nothing to compare with.");

    for (let index = 1; index <= 8; index += 1) {
      await services.createInvestment({
        name: `Plot ${index}`, type: "land", investedPaise: index * 1_00_000_00, currentValuePaise: index * 1_00_000_00, investedOn: "2026-01-01"
      } as Parameters<typeof services.createInvestment>[0]);
    }
    const { own } = await report("2026-05");
    assert(own.holdings.length === 6 && own.holdingCount === 8, `Six of eight are listed: ${own.holdings.length} of ${own.holdingCount}.`);
  });
});

test("an account and an AutoPay keep a chosen logo, and refuse one the app does not have", async () => {
  const suffix = Date.now().toString().slice(-5);
  const account = await services.createAccount({ name: `QA Logo ${suffix}`, type: "bank", startingBalancePaise: 0, logo: "kotak" });
  assert(account.logo === "kotak", "A logo chosen when adding should be kept.");
  const renamed = await services.updateAccount(account.id, { name: `QA Logo renamed ${suffix}` });
  assert(renamed.logo === "kotak", "A change that leaves the logo out should keep it.");
  const cleared = await services.updateAccount(account.id, { logo: null });
  assert(cleared.logo === null, "Null should go back to guessing from the name.");
  await assertRejectsWithMessage(
    "An unknown logo",
    () => services.updateAccount(account.id, { logo: "not-a-bank" }),
    "That logo is not one this app has."
  );

  const subscription = await services.createAutopaySubscription({
    name: `QA Logo stream ${suffix}`,
    amountPaise: 199_00,
    startDate: "2026-01-01",
    endDate: "2027-01-01",
    cadence: "monthly",
    logo: "spotify"
  });
  assert(subscription.logo === "spotify", "An AutoPay's chosen logo should be kept.");
  const hidden = await services.updateAutopaySubscription(subscription.id, { logo: NO_BRAND });
  assert(hidden.logo === NO_BRAND, "No logo should be stored as such.");
  const kept = await services.updateAutopaySubscription(subscription.id, { amountPaise: 299_00 });
  assert(kept.logo === NO_BRAND, "Changing the amount should not touch the logo.");
  await services.deleteAutopaySubscription(subscription.id);
  await services.deleteAccount(account.id);
});

/* ---------- attention-41: the reasons to come back ---------- */

/** A person of their own for one test, removed afterwards with everything of theirs. */
async function withScratchPerson(label: string, run: (email: string) => Promise<void>) {
  const person = randomUUID();
  const email = `${label}-${person.slice(0, 8)}@example.test`;
  await dbModule.db
    .prepare("INSERT INTO users (id, email, password_hash, created_at) VALUES (?, ?, ?, ?)")
    .run(person, email, "x", new Date().toISOString());
  try {
    await dbModule.seedPerson(person);
    await dbModule.runAsUserAsync(person, () => run(email));
  } finally {
    await dbModule.db.prepare("DELETE FROM users WHERE id = ?").run(person);
  }
}

function scratchSpend(accountId: string, date: string, subcategoryId: string, rupees: number, merchant: string) {
  return services.createTransaction({
    date,
    accountId,
    method: "upi",
    merchant,
    typeId: "type_expense",
    subcategoryId,
    amountPaise: rupees * 100,
    direction: "outflow",
    kind: "expense"
  } as Parameters<typeof services.createTransaction>[0]);
}

function scratchIncome(accountId: string, date: string, rupees: number) {
  return services.createTransaction({
    date,
    accountId,
    method: "bank_transfer",
    merchant: "Payroll",
    typeId: "type_income",
    subcategoryId: "sub_salary",
    amountPaise: rupees * 100,
    direction: "inflow",
    kind: "income"
  } as Parameters<typeof services.createTransaction>[0]);
}

const quietAttention = {
  accounts: [] as Account[],
  loans: [] as Loan[],
  subscriptions: [] as AutopaySubscription[],
  uncategorizedCount: 0,
  cardAlertPercent: 30
};

test("the bell rings for a budget that is over or on course to go over", async () => {
  const engagement = await import("../server/engagement.ts");
  await withScratchPerson("bell-budget", async () => {
    const bank = await services.createAccount({ name: "Bell Bank", type: "bank", startingBalancePaise: 100_000_00 });
    for (const [scopeId, rupees] of [["sub_dining_food", 3_000], ["sub_shopping", 10_000], ["sub_groceries", 20_000]] as const) {
      await services.createBudgetLine({ month: "2026-04", scopeType: "subcategory", scopeId, amountPaise: rupees * 100 });
    }
    await scratchSpend(bank.id, "2026-04-05", "sub_dining_food", 5_000, "Diner");
    await scratchSpend(bank.id, "2026-04-06", "sub_shopping", 9_500, "Mall");
    await scratchSpend(bank.id, "2026-04-07", "sub_groceries", 2_000, "Grocer");

    const nudges = await engagement.getNudges("2026-04-20");
    const lines = nudges.budget.map((line) => `${line.name}:${line.status}`);
    assert(lines[0] === "Dining/Food:over", `An overspent line comes first, by its SubType's own name: ${lines}`);
    assert(lines.includes("Shopping:critical"), `95% used with ten days to go is on course to go over: ${lines}`);
    assert(!lines.some((line) => line.startsWith("Groceries")), `A line on track is not in the bell: ${lines}`);

    const items = attentionItems({ ...quietAttention, budget: nudges.budget, today: "2026-04-20" });
    const over = items.find((item) => item.label === "Dining/Food is ₹2,000 over budget");
    assert(over?.tone === "danger" && over.page === "budgets", `The overspend rings red and opens the planner: ${JSON.stringify(items)}`);
    const heading = items.find((item) => item.label === "Shopping is on course to go over");
    assert(heading?.tone === "warning" && heading.detail.includes("₹9,500 of ₹10,000"), `The heading-over line: ${JSON.stringify(heading)}`);
    assert(items[0] === over, "Worst first: the overspend leads the list.");
    /* In the first days of a month nothing is forecast, so it must not say where the line is heading. */
    const early = attentionItems({ ...quietAttention, budget: (await engagement.getNudges("2026-04-02")).budget, today: "2026-04-02" });
    const nearly = early.find((item) => item.label.startsWith("Shopping"));
    assert(
      nearly?.label === "Shopping has nearly used its budget" && !nearly.detail.includes("heading"),
      `No forecast, no "on course": ${JSON.stringify(nearly)}`
    );

    /* Next month nothing is over, and the bell is quiet about budgets. */
    const may = await engagement.getNudges("2026-05-20");
    assert(may.budget.length === 0, `A month with no plan rings nothing: ${JSON.stringify(may.budget)}`);
  });
});

test("the bell says when nothing has been recorded for three days", async () => {
  const engagement = await import("../server/engagement.ts");
  await withScratchPerson("bell-quiet", async () => {
    assert((await engagement.lastRecordedOn()) === null, "Somebody who has recorded nothing has no last day.");
    assert(
      !attentionItems({ ...quietAttention, lastRecordedOn: null, today: "2026-04-20" }).some((item) => item.id === "quiet"),
      "A new account is not nagged about a habit it never formed."
    );

    const bank = await services.createAccount({ name: "Quiet Bank", type: "bank", startingBalancePaise: 50_000_00 });
    const created = await scratchSpend(bank.id, "2026-04-10", "sub_groceries", 800, "Grocer");
    const id = created.transaction?.id;
    assert(id, "The spend should be saved.");
    /* Recorded on the evening of 10 April, India time (14:00 UTC is 19:30 IST). */
    await dbModule.db.prepare("UPDATE transactions SET created_at = ? WHERE id = ?").run("2026-04-10 14:00:00", id);
    assert((await engagement.lastRecordedOn()) === "2026-04-10", `The last day is read in India: ${await engagement.lastRecordedOn()}`);

    /* An AutoPay the app takes by itself today is not the person recording anything. */
    await services.createAutopaySubscription({
      name: "Quiet Stream",
      amountPaise: 199_00,
      startDate: "2026-04-15",
      endDate: "2027-04-15",
      cadence: "monthly",
      accountId: bank.id
    });
    const subscription = (await services.listAutopaySubscriptions(true)).find((item) => item.name === "Quiet Stream");
    assert(subscription, "The AutoPay should be saved.");
    const debit = await scratchSpend(bank.id, "2026-04-15", "sub_entertainment", 199, "Quiet Stream");
    await dbModule.db
      .prepare("INSERT INTO autopay_payments (id, user_id, subscription_id, transaction_id, created_at) VALUES (?, ?, ?, ?, ?)")
      .run(randomUUID(), dbModule.currentUserId(), subscription.id, debit.transaction?.id, "2026-04-15 03:00:00");
    await dbModule.db.prepare("UPDATE transactions SET created_at = ? WHERE id = ?").run("2026-04-15 03:00:00", debit.transaction?.id);
    assert((await engagement.lastRecordedOn()) === "2026-04-10", `An automatic debit does not count as recording: ${await engagement.lastRecordedOn()}`);

    const twoDays = attentionItems({ ...quietAttention, lastRecordedOn: "2026-04-10", today: "2026-04-12" });
    assert(!twoDays.some((item) => item.id === "quiet"), "Two quiet days are not yet worth a word.");
    const threeDays = attentionItems({ ...quietAttention, lastRecordedOn: "2026-04-10", today: "2026-04-13" });
    const quiet = threeDays.find((item) => item.id === "quiet");
    assert(quiet?.action === "record" && quiet.tone === "neutral", `Three days: a quiet nudge that opens the entry form: ${JSON.stringify(quiet)}`);
    const weekday = new Date("2026-04-10T00:00:00").toLocaleDateString("en-IN", { weekday: "long" });
    assert(quiet.label === `Nothing recorded since ${weekday}`, `Within the week it names the day: ${quiet.label}`);
    const later = attentionItems({ ...quietAttention, lastRecordedOn: "2026-04-10", today: "2026-04-30" }).find((item) => item.id === "quiet");
    assert(later?.label === "Nothing recorded since 10 Apr", `Past a week it names the date: ${later?.label}`);
  });
});

test("a payment repeating every month is offered as an AutoPay until tracked or dismissed", async () => {
  const engagement = await import("../server/engagement.ts");
  await withScratchPerson("bell-repeat", async () => {
    const bank = await services.createAccount({ name: "Repeat Bank", type: "bank", startingBalancePaise: 200_000_00 });
    for (const month of ["2026-02", "2026-03", "2026-04"]) {
      await scratchSpend(bank.id, `${month}-08`, "sub_entertainment", 649, "Netflix");
      await scratchSpend(bank.id, `${month}-0${month === "2026-03" ? 3 : 2}`, "sub_entertainment", 119, "Spotify");
      /* Twice a month is shopping, not a subscription. */
      await scratchSpend(bank.id, `${month}-11`, "sub_dining_food", 400, "Swiggy");
      await scratchSpend(bank.id, `${month}-21`, "sub_dining_food", 420, "Swiggy");
    }
    /* A gap in February: two months running is not three. */
    for (const month of ["2026-01", "2026-03", "2026-04"]) await scratchSpend(bank.id, `${month}-03`, "sub_health", 1_000, "Gym");
    /* The amount wanders too far to be one bill. */
    for (const [month, rupees] of [["2026-02", 1_000], ["2026-03", 1_800], ["2026-04", 1_200]] as const) {
      await scratchSpend(bank.id, `${month}-12`, "sub_bills_utilities", rupees, "Power Co");
    }
    /* Shopping on the same day each month, a few per cent up or down, is not a fixed bill either. */
    for (const [month, rupees] of [["2026-02", 3_120], ["2026-03", 3_260], ["2026-04", 3_400]] as const) {
      await scratchSpend(bank.id, `${month}-11`, "sub_groceries", rupees, "Grocer");
    }

    let offered = await engagement.repeatingPayments("2026-04-20");
    const keys = offered.map((item) => item.key);
    assert(keys.join(",") === "m:netflix,m:spotify", `Only the steady monthly ones, largest first: ${keys}`);
    const netflix = offered[0];
    assert(
      netflix.amountPaise === 649_00 && netflix.dayOfMonth === 8 && netflix.months === 3 && netflix.nextDate === "2026-05-08",
      `What the AutoPay would be: ${JSON.stringify(netflix)}`
    );
    assert(netflix.accountId === bank.id && netflix.accountName === "Repeat Bank", "It is taken from the bank it was paid from.");

    const items = attentionItems({ ...quietAttention, repeating: offered, today: "2026-04-20" });
    const item = items.find((entry) => entry.id === "repeat-m:netflix");
    assert(
      item?.label === "Netflix looks like a monthly payment" && item.page === "subscriptions" && item.detail.includes("around the 8th"),
      `The bell offers it: ${JSON.stringify(item)}`
    );

    /* Long gone quiet: the last of them over forty days ago is not offered. */
    assert((await engagement.repeatingPayments("2026-07-01")).length === 0, "A pattern that stopped in April is not offered in July.");

    await engagement.dismissRepeating("m:netflix");
    offered = await engagement.repeatingPayments("2026-04-20");
    assert(offered.map((entry) => entry.key).join(",") === "m:spotify", `A dismissed one is not offered again: ${offered.map((e) => e.key)}`);

    await services.createAutopaySubscription({
      name: "Spotify Premium",
      amountPaise: 119_00,
      startDate: "2026-05-02",
      endDate: "2027-05-02",
      cadence: "monthly",
      accountId: bank.id
    });
    assert((await engagement.repeatingPayments("2026-04-20")).length === 0, "One tracked as an AutoPay is not offered again.");
    await assertRejects("a made-up key", () => engagement.dismissRepeating("<script>"));
  });
});

test("the year in review adds up the year from the monthly report", async () => {
  const engagement = await import("../server/engagement.ts");
  await withScratchPerson("year", async () => {
    const bank = await services.createAccount({ name: "Year Bank", type: "bank", startingBalancePaise: 500_000_00 });
    const loan = await services.createLoan({
      name: "Year Car Loan",
      subcategoryId: "sub_vehicle_loan",
      principalAmountPaise: 600_000_00,
      startingOutstandingPaise: 600_000_00,
      startMonth: "2026-01",
      annualInterestRateBps: 900,
      tenureMonths: 48,
      monthlyEmiPaise: 15_000_00
    });
    for (const [month, income, groceries] of [
      ["2026-01", 100_000, 12_000],
      ["2026-02", 100_000, 30_000],
      ["2026-03", 110_000, 8_000],
      ["2026-06", 100_000, 90_000]
    ] as const) {
      await scratchIncome(bank.id, `${month}-01`, income);
      await scratchSpend(bank.id, `${month}-10`, "sub_groceries", groceries, "Grocer");
    }
    await scratchSpend(bank.id, "2026-02-14", "sub_travel", 45_000, "Airline");
    await scratchSpend(bank.id, "2026-03-14", "sub_dining_food", 2_000, "Diner");
    await services.createTransaction({
      date: "2026-03-05",
      accountId: bank.id,
      method: "bank_transfer",
      merchant: "Car EMI",
      typeId: "type_loan",
      subcategoryId: "sub_vehicle_loan",
      amountPaise: 15_000_00,
      direction: "outflow",
      kind: "emi",
      loanId: loan.id,
      loanPaymentType: "emi"
    } as Parameters<typeof services.createTransaction>[0]);
    /* Last year, which this year's review must not count. */
    await scratchSpend(bank.id, "2025-12-20", "sub_shopping", 70_000, "Last year");

    const review = await engagement.getYearInReview("2026", "2027-01-03");
    assert(review.year === 2026 && review.complete && review.months.length === 12, `A whole year: ${review.months.length}`);
    let inflow = 0;
    let outflow = 0;
    for (const month of review.months) {
      const report = await services.getMonthlyReport(undefined, month.month);
      assert(
        report.totalInflowPaise === month.inflowPaise && report.totalOutflowPaise === month.outflowPaise,
        `${month.month} matches its monthly report`
      );
      inflow += report.totalInflowPaise;
      outflow += report.totalOutflowPaise;
    }
    assert(review.inflowPaise === inflow && inflow === 410_000_00, `Money in for the year: ${review.inflowPaise}`);
    assert(review.outflowPaise === outflow && review.netPaise === inflow - outflow, `Money out for the year: ${review.outflowPaise}`);
    assert(review.savingsRatePercent === Math.round(((inflow - outflow) / inflow) * 100), `Savings rate: ${review.savingsRatePercent}`);
    const active = review.months.filter((month) => month.inflowPaise > 0 || month.outflowPaise > 0);
    const most = Math.max(...active.map((month) => month.netPaise));
    const least = Math.min(...active.map((month) => month.netPaise));
    assert(review.bestMonth?.month === "2026-01" && review.bestMonth.netPaise === most, `January kept the most: ${JSON.stringify(review.bestMonth)}`);
    assert(review.toughestMonth?.month === "2026-06" && review.toughestMonth.netPaise === least, `June kept the least: ${JSON.stringify(review.toughestMonth)}`);
    assert(!active.some((month) => month.month === "2026-04"), "A month with nothing in it is neither best nor worst.");
    assert(review.topSubTypes[0]?.name === "Groceries" && review.topSubTypes[0].amountPaise === 140_000_00, `Top SubType: ${JSON.stringify(review.topSubTypes[0])}`);
    assert(!review.topSubTypes.some((item) => item.name === "Shopping"), "Last December's shopping stays in last year.");
    const tracked = (await services.listLoans(true)).find((item) => item.id === loan.id);
    assert(
      review.loanPrincipalRepaidPaise > 0 && review.loanPrincipalRepaidPaise === tracked?.trackedPrincipalPaidPaise,
      `Principal repaid is the loan's own figure: ${review.loanPrincipalRepaidPaise} vs ${tracked?.trackedPrincipalPaidPaise}`
    );
    assert(review.transactionCount === 11 && review.daysRecorded === 11, `Counted within the year: ${review.transactionCount}, ${review.daysRecorded}`);
    assert(review.biggest?.label === "Grocer" && review.biggest.amountPaise === 90_000_00, `The biggest one-off: ${JSON.stringify(review.biggest)}`);

    const running = await engagement.getYearInReview("2027", "2027-01-03");
    assert(!running.complete && running.months.length === 1, "A year still running stops at this month.");
    const defaulted = await engagement.getYearInReview(undefined, "2027-01-03");
    assert(defaulted.year === 2026, "With no year asked for, it is the year just ended.");
    await assertRejects("a year not yet started", () => engagement.getYearInReview("2028", "2027-01-03"));
  });
});

test("milestones are offered once and stay quiet once seen", async () => {
  const engagement = await import("../server/engagement.ts");
  const goals = await import("../server/goals.ts");
  await withScratchPerson("milestones", async () => {
    const bank = await services.createAccount({ name: "Milestone Bank", type: "bank", startingBalancePaise: 3_000_000_00 });
    const halfway = await services.createLoan({
      name: "Halfway Loan",
      subcategoryId: "sub_vehicle_loan",
      principalAmountPaise: 1_000_000_00,
      startingOutstandingPaise: 480_000_00,
      startMonth: "2024-01",
      annualInterestRateBps: 900,
      tenureMonths: 60,
      monthlyEmiPaise: 20_000_00
    });
    const nearly = await services.createLoan({
      name: "Nearly Loan",
      subcategoryId: "sub_personal_loan",
      principalAmountPaise: 1_000_000_00,
      startingOutstandingPaise: 200_000_00,
      startMonth: "2023-01",
      annualInterestRateBps: 1100,
      tenureMonths: 60,
      monthlyEmiPaise: 22_000_00
    });
    await services.createBudgetLine({ month: "2026-04", scopeType: "subcategory", scopeId: "sub_dining_food", amountPaise: 3_000_00 });
    await scratchSpend(bank.id, "2026-04-09", "sub_dining_food", 1_000, "Diner");
    const goal = await goals.createGoal({ name: "Holiday fund", targetPaise: 40_000_00, savedPaise: 50_000_00 });

    const offered = await engagement.milestones("2026-05-03");
    const kinds = offered.map((item) => item.kind);
    assert(kinds[0] === "goal" && offered[0].key === `goal-${goal.id}`, `A goal reached leads: ${kinds}`);
    assert(offered[0].title === "You reached Holiday fund", offered[0].title);
    const half = offered.find((item) => item.key === `loan-half-${halfway.id}`);
    assert(half?.title === "Halfway Loan is past halfway" && half.detail.startsWith("52%"), `Past half: ${JSON.stringify(half)}`);
    const three = offered.find((item) => item.key === `loan-3q-${nearly.id}`);
    assert(three?.kind === "loan-three-quarters" && three.covers.includes(`loan-half-${nearly.id}`), `Three quarters: ${JSON.stringify(three)}`);
    assert(!offered.some((item) => item.key === `loan-half-${nearly.id}`), "A loan past three quarters is not also offered as past half.");
    const worth = (await services.computeNetWorthNow()).netWorthPaise;
    const { NET_WORTH_MARKS_RUPEES } = await import("../shared/engagement.ts");
    const mark = NET_WORTH_MARKS_RUPEES.filter((value) => worth >= value * 100).pop();
    const crossed = offered.find((item) => item.kind === "net-worth");
    assert(mark && crossed?.key === `net-worth-${mark}`, `The highest round figure crossed: ${worth} -> ${crossed?.key}`);
    assert(crossed.covers.length === NET_WORTH_MARKS_RUPEES.indexOf(mark), "Every smaller figure is put away with it.");
    const held = offered.find((item) => item.kind === "budget-held");
    assert(held?.key === "budget-held-2026-04" && held.detail.includes("₹2,000 to spare"), `April's budget held: ${JSON.stringify(held)}`);
    assert(!(await engagement.milestones("2026-05-09")).some((item) => item.kind === "budget-held"), "Last month's budget is news only in the first week.");

    await engagement.markMilestoneSeen(`loan-3q-${nearly.id}`, "2026-05-03");
    await engagement.markMilestoneSeen(`goal-${goal.id}`, "2026-05-03");
    let left = await engagement.milestones("2026-05-03");
    assert(!left.some((item) => item.key.includes(nearly.id) || item.kind === "goal"), `Seen ones stay away: ${left.map((i) => i.key)}`);
    for (const item of left) await engagement.markMilestoneSeen(item.key, "2026-05-03");
    left = await engagement.milestones("2026-05-03");
    assert(left.length === 0, `All seen, none left: ${left.map((i) => i.key)}`);
    await assertRejects("a key that is not one", () => engagement.markMilestoneSeen("Robert'); DROP TABLE"));

    /* The loan that was past half reaches three quarters: that is news again. */
    await services.updateLoan(halfway.id, { startingOutstandingPaise: 240_000_00 } as Parameters<typeof services.updateLoan>[1]);
    const next = await engagement.milestones("2026-05-03");
    assert(next.some((item) => item.key === `loan-3q-${halfway.id}`), `A new mark is offered: ${next.map((i) => i.key)}`);
  });
});

test("a savings goal fills from its account, its investment, or the amount typed", async () => {
  const goals = await import("../server/goals.ts");
  let otherGoalId = "";
  await withScratchPerson("goals", async () => {
    const bank = await services.createAccount({ name: "Goal Bank", type: "bank", startingBalancePaise: 50_000_00 });
    const card = await services.createAccount({
      name: "Goal Card",
      type: "credit_card",
      startingBalancePaise: 0,
      creditLimitPaise: 100_000_00
    } as Parameters<typeof services.createAccount>[0]);
    const fund = await services.createInvestment({ type: "mutual_funds", name: "Goal Fund", investedPaise: 150_000_00, currentValuePaise: 200_000_00 });

    const emergency = await goals.createGoal({ name: "Emergency fund", targetPaise: 100_000_00, targetDate: "2027-06-30", accountId: bank.id });
    assert(emergency.source === "account" && emergency.progressPaise === 50_000_00 && emergency.percent === 50, `Follows the bank: ${JSON.stringify(emergency)}`);
    const listed = (await goals.listGoals("2026-12-27")).find((item) => item.id === emergency.id);
    assert(listed?.monthlyNeededPaise === Math.ceil(50_000_00 / 7), `₹50,000 over the seven months to June: ${listed?.monthlyNeededPaise}`);
    await scratchIncome(bank.id, todayISO(), 10_000);
    assert((await goals.listGoals()).find((item) => item.id === emergency.id)?.progressPaise === 60_000_00, "Money into the bank moves the goal.");

    const house = await goals.createGoal({ name: "House", targetPaise: 1_000_000_00, investmentId: fund.id });
    assert(house.source === "investment" && house.progressPaise === 200_000_00 && house.percent === 20, `Follows the holding: ${JSON.stringify(house)}`);
    assert(house.monthlyNeededPaise === null, "No date, no monthly figure.");

    const bike = await goals.createGoal({ name: "Bike", targetPaise: 90_000_00, savedPaise: 10_000_00 });
    assert(bike.source === "manual" && bike.progressPaise === 10_000_00, "A goal linked to nothing is what was typed.");
    const updated = await goals.updateGoal(bike.id, { savedPaise: 90_000_00 });
    assert(updated.reached && updated.percent === 100, "Typed up to the target, it is reached.");

    const moved = await goals.updateGoal(emergency.id, { investmentId: fund.id });
    assert(moved.source === "investment" && moved.accountId === null, "Linking a holding unlinks the account.");
    const late = await goals.updateGoal(house.id, { targetDate: "2026-01-31" });
    assert((await goals.listGoals("2026-12-27")).find((item) => item.id === late.id)?.overdue, "A date gone by without the goal reached is overdue.");

    await assertRejectsWithMessage("a card", () => goals.createGoal({ name: "Card goal", targetPaise: 1_000_00, accountId: card.id }), "not a credit card");
    await assertRejects("both links", () => goals.createGoal({ name: "Both", targetPaise: 1_000_00, accountId: bank.id, investmentId: fund.id }));
    await assertRejects("no name", () => goals.createGoal({ name: "x", targetPaise: 1_000_00 }));
    await assertRejects("no target", () => goals.createGoal({ name: "Zero", targetPaise: 0 }));
    await assertRejects("someone else's account", () => goals.createGoal({ name: "Ghost", targetPaise: 1_000_00, accountId: "not-an-account" }));

    /* The account a goal follows is deleted: the goal stands on what was typed. */
    const spare = await services.createAccount({ name: "Spare Bank", type: "bank", startingBalancePaise: 5_000_00 });
    const spareGoal = await goals.createGoal({ name: "Spare", targetPaise: 10_000_00, accountId: spare.id, savedPaise: 1_000_00 });
    assert(spareGoal.progressPaise === 5_000_00, "Follows the spare bank first.");
    await services.deleteAccount(spare.id);
    const orphan = (await goals.listGoals()).find((item) => item.id === spareGoal.id);
    assert(orphan?.source === "manual" && orphan.progressPaise === 1_000_00, `Falls back to the typed amount: ${JSON.stringify(orphan)}`);

    otherGoalId = bike.id;
    await goals.deleteGoal(bike.id);
    await assertRejects("deleting twice", () => goals.deleteGoal(bike.id));
    otherGoalId = house.id;
  });
  /* Somebody else cannot see or change another person's goal. */
  await withScratchPerson("goals-other", async () => {
    assert((await goals.listGoals()).length === 0, "Another person sees no goals.");
    await assertRejects("another person's goal", () => goals.updateGoal(otherGoalId, { name: "Mine now" }));
  });
});

/** The outbox the development mailer writes into, read back as messages to one address. */
function outboxFor(dir: string, to: string) {
  if (!existsSync(dir)) return [] as Array<{ to: string; subject: string; text: string; html: string }>;
  return readdirSync(dir)
    .map((file) => JSON.parse(readFileSync(path.join(dir, file), "utf8")) as { to: string; subject: string; text: string; html: string })
    .filter((message) => message.to === to);
}

async function withOutbox(run: (dir: string) => Promise<void>) {
  const dir = path.join(tmpdir(), `finance-outbox-${randomUUID()}`);
  const saved = { outbox: process.env.FINANCE_MAIL_OUTBOX, key: process.env.RESEND_API_KEY, vercel: process.env.VERCEL };
  process.env.FINANCE_MAIL_OUTBOX = dir;
  delete process.env.RESEND_API_KEY;
  delete process.env.VERCEL;
  try {
    await run(dir);
  } finally {
    for (const [name, value] of [["FINANCE_MAIL_OUTBOX", saved.outbox], ["RESEND_API_KEY", saved.key], ["VERCEL", saved.vercel]] as const) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    rmSync(dir, { recursive: true, force: true });
  }
}

test("the daily job emails last month's summary once, at the start of the month", async () => {
  const email = await import("../server/email.ts");
  await withOutbox(async (dir) => {
    let address = "";
    let quietAddress = "";
    await withScratchPerson("mail-month", async (mine) => {
      address = mine;
      const bank = await services.createAccount({ name: "Mail Bank", type: "bank", startingBalancePaise: 10_000_00 });
      await scratchIncome(bank.id, "2026-11-01", 80_000);
      await scratchSpend(bank.id, "2026-11-09", "sub_groceries", 30_000, "Grocer <b>&</b> Co");
      await withScratchPerson("mail-month-off", async (other) => {
        quietAddress = other;
        const otherBank = await services.createAccount({ name: "Quiet Mail Bank", type: "bank", startingBalancePaise: 0 });
        await scratchIncome(otherBank.id, "2026-11-01", 50_000);
        await services.updateAppSettings({ emailMonthly: false });
      });
      /* Not yet the month's turn: on the 28th nothing goes. */
      await email.runDailyEmails("2026-11-28");
      assert(outboxFor(dir, address).length === 0, "No summary before the month is over.");

      const first = await email.runDailyEmails("2026-12-01");
      assert(first.available && first.sent >= 1, `The job could send: ${JSON.stringify(first)}`);
      const messages = outboxFor(dir, address);
      assert(messages.length === 1, `One email: ${messages.map((m) => m.subject)}`);
      const [summary] = messages;
      assert(summary.subject === "November 2026: ₹50,000 kept".replace(" 2026", ""), `Subject: ${summary.subject}`);
      assert(summary.text.includes("Money in ₹80,000 · Money out ₹30,000") && summary.text.includes("You kept 62.5% of what came in"), summary.text);
      assert(summary.text.includes("/profile") && summary.html.includes("Turn it off in Profile"), "It says where to turn it off.");
      assert(!summary.html.includes("<b>&</b>"), "A merchant's own text is escaped in the HTML.");

      await email.runDailyEmails("2026-12-01");
      await email.runDailyEmails("2026-12-02");
      assert(outboxFor(dir, address).length === 1, "Sent once, however often the job runs.");
    });
    assert(outboxFor(dir, quietAddress).length === 0, "Nothing to somebody who switched it off.");
  });
  /* Without a way to send, the job does nothing and says so. */
  const saved = process.env.FINANCE_MAIL_OUTBOX;
  delete process.env.FINANCE_MAIL_OUTBOX;
  try {
    const result = await email.runDailyEmails("2026-12-01");
    assert(!result.available && result.sent === 0, `No email set up: ${JSON.stringify(result)}`);
  } finally {
    if (saved !== undefined) process.env.FINANCE_MAIL_OUTBOX = saved;
  }
});

test("the daily job emails a bill three days ahead, once, and not when switched off", async () => {
  const email = await import("../server/email.ts");
  await withOutbox(async (dir) => {
    let address = "";
    let quietAddress = "";
    await withScratchPerson("mail-bill", async (mine) => {
      address = mine;
      await services.updateAppSettings({ emailMonthly: false });
      const card = await services.createAccount({
        name: "Mail Card",
        type: "credit_card",
        startingBalancePaise: 0,
        creditLimitPaise: 100_000_00,
        paymentDueDay: 18
      } as Parameters<typeof services.createAccount>[0]);
      await services.createTransaction({
        date: "2026-12-05",
        accountId: card.id,
        method: "credit_card",
        merchant: "Shop",
        typeId: "type_expense",
        subcategoryId: "sub_shopping",
        amountPaise: 12_500_00,
        direction: "outflow",
        kind: "expense"
      } as Parameters<typeof services.createTransaction>[0]);
      await withScratchPerson("mail-bill-off", async (other) => {
        quietAddress = other;
        await services.updateAppSettings({ emailBills: false, emailMonthly: false });
        const otherCard = await services.createAccount({
          name: "Quiet Card",
          type: "credit_card",
          startingBalancePaise: 0,
          creditLimitPaise: 50_000_00,
          paymentDueDay: 18
        } as Parameters<typeof services.createAccount>[0]);
        await services.createTransaction({
          date: "2026-12-05",
          accountId: otherCard.id,
          method: "credit_card",
          merchant: "Shop",
          typeId: "type_expense",
          subcategoryId: "sub_shopping",
          amountPaise: 2_000_00,
          direction: "outflow",
          kind: "expense"
        } as Parameters<typeof services.createTransaction>[0]);
      });

      await email.runDailyEmails("2026-12-10");
      assert(outboxFor(dir, address).length === 0, "Eight days out is not yet a reminder.");
      await email.runDailyEmails("2026-12-15");
      const messages = outboxFor(dir, address);
      assert(messages.length === 1, `One reminder three days out: ${messages.map((m) => m.subject)}`);
      assert(messages[0].subject === "Mail Card: ₹12,500 due in 3 days", `Subject: ${messages[0].subject}`);
      assert(messages[0].text.includes("Turn bill emails off in Profile"), "It says where to turn it off.");
      await email.runDailyEmails("2026-12-16");
      await email.runDailyEmails("2026-12-17");
      assert(outboxFor(dir, address).length === 1, "Each bill is reminded about once.");
    });
    assert(outboxFor(dir, quietAddress).length === 0, "Nothing to somebody who switched bill emails off.");
  });
});

test("the daily job cannot be run without the cron secret", async () => {
  const vercel = JSON.parse(readFileSync(path.resolve(import.meta.dirname, "../vercel.json"), "utf8")) as {
    crons?: Array<{ path: string; schedule: string }>;
  };
  assert(vercel.crons?.some((cron) => cron.path === "/api/cron/daily"), `vercel.json schedules the daily job: ${JSON.stringify(vercel.crons)}`);

  const { app, ready } = await import("../server/index.ts");
  await ready;
  const saved = process.env.CRON_SECRET;
  try {
    delete process.env.CRON_SECRET;
    let response = await app.inject({ method: "GET", url: "/api/cron/daily" });
    assert(response.statusCode === 503, `Without a secret configured it is not set up: ${response.statusCode}`);
    process.env.CRON_SECRET = "qa-cron-secret-0123456789";
    response = await app.inject({ method: "GET", url: "/api/cron/daily" });
    assert(response.statusCode === 401, `No token, no run: ${response.statusCode}`);
    response = await app.inject({ method: "GET", url: "/api/cron/daily", headers: { authorization: "Bearer wrong-secret-0123456789" } });
    assert(response.statusCode === 401, `A wrong token, no run: ${response.statusCode}`);
    response = await app.inject({ method: "GET", url: "/api/cron/daily", headers: { authorization: "Bearer qa-cron-secret-0123456789" } });
    assert(response.statusCode === 200, `The right token runs it: ${response.statusCode} ${response.body}`);
    assert("available" in JSON.parse(response.body), `It reports what it did: ${response.body}`);
    /* And the rest of the API is still closed to a request without a session. */
    response = await app.inject({ method: "GET", url: "/api/nudges" });
    assert(response.statusCode === 401, `The nudges need a session: ${response.statusCode}`);
  } finally {
    if (saved === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = saved;
  }
});

test("a merchant brings back the SubType it was last recorded under", async () => {
  await withScratchPerson("merchant", async () => {
    const bank = await services.createAccount({ name: "Merchant Bank", type: "bank", startingBalancePaise: 50_000_00 });
    await scratchSpend(bank.id, "2026-03-01", "sub_groceries", 500, "Big Basket");
    await scratchSpend(bank.id, "2026-04-01", "sub_dining_food", 300, "big basket ");
    await scratchSpend(bank.id, "2026-02-01", "sub_shopping", 900, "Amazon");
    await services.createTransaction({
      date: "2026-04-02",
      accountId: bank.id,
      method: "upi",
      merchant: "Mystery",
      amountPaise: 100_00,
      direction: "outflow",
      kind: "expense"
    } as Parameters<typeof services.createTransaction>[0]);

    const merchants = await services.listMerchants();
    const basket = merchants.find((item) => item.name.toLowerCase() === "big basket");
    assert(basket?.count === 2, `Spellings of one merchant are one entry: ${JSON.stringify(basket)}`);
    assert(basket.typeId === "type_expense" && basket.subcategoryId === "sub_dining_food", `The latest SubType wins: ${JSON.stringify(basket)}`);
    const amazon = merchants.find((item) => item.name === "Amazon");
    assert(amazon?.subcategoryId === "sub_shopping", `Amazon was shopping: ${JSON.stringify(amazon)}`);
    const mystery = merchants.find((item) => item.name === "Mystery");
    assert(mystery && mystery.subcategoryId === null && mystery.typeId === null, `Never categorised, nothing to bring back: ${JSON.stringify(mystery)}`);
  });
});

/* ---------- Voice ---------- */

const voice = await import("../server/voice.ts");

/** A reading with nothing in it, to say one thing at a time against. */
const nothingSaid: Parameters<typeof voice.draftFrom>[1] = {
  amount: null,
  more_payments: false,
  accounts: [],
  to_account: null,
  type: null,
  sub_type: null,
  sub_type_was_said: false,
  merchant: null,
  date: null,
  method: null
};
const voiceFixture: Parameters<typeof voice.draftFrom>[2] = {
  today: "2026-12-30",
  accounts: [
    { id: "a-savings", name: "HDFC Savings", type: "bank" },
    { id: "a-icici", name: "ICICI Salary", type: "bank" },
    { id: "a-card", name: "HDFC Millennia", type: "credit_card" }
  ],
  types: [
    {
      id: "type_expense",
      name: "Expense",
      behavior: "expense",
      subcategories: [
        { id: "sub_groceries", name: "Groceries" },
        { id: "sub_shopping", name: "Shopping" }
      ]
    },
    { id: "type_card_payment", name: "Credit Card Payment", behavior: "card_payment", subcategories: [] }
  ],
  merchants: [
    { name: "Ratnadeep", count: 2, typeId: "type_expense", subcategoryId: "sub_groceries" },
    { name: "Old shop", count: 2, typeId: "type_expense", subcategoryId: "sub_since_deleted" }
  ]
};
const draftOf = (reading: Partial<typeof nothingSaid>) => voice.draftFrom("said", { ...nothingSaid, ...reading }, voiceFixture);

test("a transaction said aloud fills in what was said and asks which account when two fit", async () => {
  const draft = draftOf({ amount: 300, accounts: [1, 3], type: 1, sub_type: 1, sub_type_was_said: true });
  assert(draft.amountPaise === 300_00, `300 rupees: ${draft.amountPaise}`);
  assert(draft.typeId === "type_expense" && draft.subcategoryId === "sub_groceries", `Groceries: ${JSON.stringify(draft)}`);
  assert(draft.accountId === null, "Two accounts at HDFC, so neither is chosen for them.");
  assert(draft.accountChoices.join() === "a-savings,a-card", `Both are offered: ${draft.accountChoices.join()}`);
  assert(draft.merchant === null && draft.date === null && draft.method === null, "What was not said is left blank.");

  const one = draftOf({ amount: 99.5, accounts: [2, 2] });
  assert(one.accountId === "a-icici" && one.accountChoices.length === 0, `One account named twice is one account: ${JSON.stringify(one)}`);
  assert(one.amountPaise === 99_50, `Paise survive: ${one.amountPaise}`);

  const bill = draftOf({ amount: 12000, accounts: [2], to_account: 3, type: 2 });
  assert(bill.toAccountId === "a-card" && bill.typeId === "type_card_payment" && bill.subcategoryId === null, `A card bill: ${JSON.stringify(bill)}`);
  assert(draftOf({ accounts: [1], to_account: 1 }).toAccountId === null, "Money cannot move from an account to itself.");
});

test("a transaction said aloud never carries an answer that is not the person's own", async () => {
  const wrong = draftOf({ amount: -5, accounts: [0, 9, 1.5], to_account: 44, type: 12, sub_type: 99, date: "2026-12-31" });
  assert(wrong.accountId === null && wrong.accountChoices.length === 0, `No such account: ${JSON.stringify(wrong)}`);
  assert(wrong.toAccountId === null && wrong.typeId === null && wrong.subcategoryId === null, `No such Type: ${JSON.stringify(wrong)}`);
  assert(wrong.amountPaise === null, "An amount below zero is no amount.");
  assert(wrong.date === null, "Tomorrow has not happened yet.");
  assert(draftOf({ amount: 0 }).amountPaise === null, "Nothing is no amount.");
  assert(draftOf({ amount: 1e20 }).amountPaise === null, "A figure too large to hold exactly is no amount.");
  for (const date of ["2026-02-30", "yesterday", ""]) assert(draftOf({ date }).date === null, `Not a day: ${date}`);
  assert(draftOf({ date: "2026-12-29" }).date === "2026-12-29", "Yesterday is.");
});

test("a shop said aloud brings back its last SubType unless what it was for was said", async () => {
  const guessed = draftOf({ merchant: " ratnadeep ", sub_type: 2 });
  assert(guessed.merchant === "Ratnadeep", `Spelled as before: ${guessed.merchant}`);
  assert(guessed.subcategoryId === "sub_groceries" && guessed.subcategoryFromMerchant, `As last time: ${JSON.stringify(guessed)}`);
  const said = draftOf({ merchant: "Ratnadeep", sub_type: 2, sub_type_was_said: true });
  assert(said.subcategoryId === "sub_shopping" && !said.subcategoryFromMerchant, `What was said wins: ${JSON.stringify(said)}`);
  const gone = draftOf({ merchant: "Old shop", sub_type: 2 });
  assert(gone.subcategoryId === "sub_shopping" && !gone.subcategoryFromMerchant, `A SubType since deleted is not brought back: ${JSON.stringify(gone)}`);
  assert(draftOf({ merchant: "New place" }).merchant === "New place", "A new shop keeps the name it was given.");
});

/* The Types a new person starts with, and one account of each kind, numbered as OpenAI is given them. */
const everyType: Parameters<typeof voice.draftFrom>[2] = {
  today: "2026-12-30",
  accounts: [
    { id: "a-hdfc", name: "HDFC Savings", type: "bank" },
    { id: "a-icici", name: "ICICI Salary", type: "bank" },
    { id: "a-millennia", name: "HDFC Millennia", type: "credit_card" },
    { id: "a-neo", name: "Axis Neo", type: "credit_card" },
    { id: "a-food", name: "Sodexo", type: "food_card" }
  ],
  types: DEFAULT_CATEGORY_TYPES.filter((type) => type.behavior !== "adjustment").map((type) => ({
    id: type.id,
    name: type.name,
    behavior: type.behavior,
    subcategories: type.subcategories.map((sub) => ({ id: sub.id, name: sub.name }))
  })),
  merchants: [
    { name: "Amazon", count: 2, typeId: "type_expense", subcategoryId: "sub_shopping" },
    { name: "Ravi", count: 2, typeId: "type_income", subcategoryId: "sub_other_income" },
    { name: "Groww", count: 2, typeId: "type_investment", subcategoryId: "sub_invest_mutual_funds" },
    { name: "CRED", count: 2, typeId: "type_expense", subcategoryId: "sub_bills_utilities" }
  ]
};
const typeNo = (id: string) => everyType.types.findIndex((type) => type.id === id) + 1;
const subNo = (id: string) => everyType.types.flatMap((type) => type.subcategories).findIndex((sub) => sub.id === id) + 1;

/** Each case on its own line, and every one that is wrong reported, not just the first. */
function checkEach<T>(cases: Array<[said: string, got: T, wanted: T]>) {
  const wrong = cases
    .filter(([, got, wanted]) => JSON.stringify(got) !== JSON.stringify(wanted))
    .map(([said, got, wanted]) => `\n  ${said}: got ${JSON.stringify(got)}, wanted ${JSON.stringify(wanted)}`);
  assert(wrong.length === 0, `${wrong.length} of ${cases.length} wrong:${wrong.join("")}`);
}

test("money said to come in is never filed as money going out, or the other way round", async () => {
  const filed = (reading: Partial<typeof nothingSaid>) => {
    const draft = voice.draftFrom("said", { ...nothingSaid, amount: 500, ...reading }, everyType);
    return [draft.typeId, draft.subcategoryId];
  };
  checkEach([
    ["a refund from a shop used before", filed({ type: typeNo("type_refund"), merchant: "Amazon" }), ["type_refund", null]],
    ["a refund for shoes", filed({ type: typeNo("type_refund"), sub_type: subNo("sub_shopping"), sub_type_was_said: true }), ["type_refund", null]],
    ["money received from a shop used before", filed({ type: typeNo("type_income"), merchant: "Amazon" }), ["type_income", null]],
    ["money paid to someone who last paid you", filed({ type: typeNo("type_expense"), merchant: "Ravi" }), ["type_expense", null]],
    ["money from someone who last paid you", filed({ type: typeNo("type_income"), merchant: "Ravi" }), ["type_income", "sub_other_income"]],
    ["a loan paid back, called income", filed({ type: typeNo("type_income"), sub_type: subNo("sub_loan_repaid"), sub_type_was_said: true }), ["type_loan", "sub_loan_repaid"]],
    ["a card bill paid through CRED", filed({ type: typeNo("type_card_payment"), merchant: "CRED" }), ["type_card_payment", null]],
    ["money sent to a friend with a shop's name", filed({ type: typeNo("type_transfer"), merchant: "Amazon" }), ["type_transfer", null]],
    ["a plain payment to where you invest", filed({ type: typeNo("type_expense"), merchant: "Groww" }), ["type_investment", "sub_invest_mutual_funds"]],
    ["an investment called an expense", filed({ type: typeNo("type_expense"), sub_type: subNo("sub_invest_gold"), sub_type_was_said: true }), ["type_investment", "sub_invest_gold"]],
    ["a shop used before and nothing else", filed({ merchant: "Amazon" }), ["type_expense", "sub_shopping"]]
  ]);
});

test("money said to move between a person's own accounts keeps both of them", async () => {
  const moved = (reading: Partial<typeof nothingSaid>) => {
    const draft = voice.draftFrom("said", { ...nothingSaid, amount: 5000, ...reading }, everyType);
    return [draft.accountId, draft.accountChoices, draft.toAccountId, draft.typeId, draft.subcategoryId];
  };
  checkEach([
    ["ICICI to HDFC", moved({ accounts: [2], to_account: 1, type: typeNo("type_transfer"), sub_type: subNo("sub_transfer_self") }), ["a-icici", [], "a-hdfc", "type_transfer", "sub_transfer_self"]],
    ["ICICI to HDFC, with no SubType given", moved({ accounts: [2], to_account: 1, type: typeNo("type_transfer") }), ["a-icici", [], "a-hdfc", "type_transfer", "sub_transfer_self"]],
    ["ICICI to HDFC, called an expense", moved({ accounts: [2], to_account: 1, type: typeNo("type_expense") }), ["a-icici", [], "a-hdfc", "type_transfer", "sub_transfer_self"]],
    ["the Millennia bill from ICICI", moved({ accounts: [2], to_account: 3, type: typeNo("type_card_payment") }), ["a-icici", [], "a-millennia", "type_card_payment", null]],
    ["the Millennia bill, called an expense", moved({ accounts: [2], to_account: 3, type: typeNo("type_expense"), sub_type: subNo("sub_bills_utilities") }), ["a-icici", [], "a-millennia", "type_card_payment", null]],
    ["both accounts listed as the one paying", moved({ accounts: [2, 3], to_account: 3, type: typeNo("type_card_payment") }), ["a-icici", [], "a-millennia", "type_card_payment", null]],
    ["the HDFC bill, from HDFC or its card", moved({ accounts: [1, 3], to_account: 3, type: typeNo("type_card_payment") }), ["a-hdfc", [], "a-millennia", "type_card_payment", null]],
    ["the Millennia bill, from nowhere said", moved({ accounts: [3], to_account: 3, type: typeNo("type_card_payment") }), [null, [], "a-millennia", "type_card_payment", null]],
    ["a card bill, from ICICI, with the card unclear", moved({ accounts: [2, 3, 4], type: typeNo("type_card_payment"), method: "credit_card" }), ["a-icici", [], null, "type_card_payment", null]],
    ["salary, with the account given as where it went", moved({ to_account: 1, type: typeNo("type_income"), sub_type: subNo("sub_salary") }), ["a-hdfc", [], null, "type_income", "sub_salary"]],
    ["a purchase, with the card paying given twice", moved({ accounts: [3], to_account: 3, type: typeNo("type_expense"), sub_type: subNo("sub_shopping") }), ["a-millennia", [], null, "type_expense", "sub_shopping"]],
    ["a food card, which nothing can be moved to", moved({ accounts: [2], to_account: 5, type: typeNo("type_expense"), sub_type: subNo("sub_dining_food") }), ["a-icici", [], null, "type_expense", "sub_dining_food"]]
  ]);
});

test("a payment stays what it was said to be when a second account is named in it", async () => {
  const filed = (reading: Partial<typeof nothingSaid>) => {
    const draft = voice.draftFrom("said", { ...nothingSaid, amount: 5000, ...reading }, everyType);
    return [draft.accountId, draft.accountChoices, draft.toAccountId, draft.typeId, draft.subcategoryId];
  };
  const said = { sub_type_was_said: true };
  checkEach([
    ["a home loan EMI to HDFC, from ICICI", filed({ accounts: [2], to_account: 1, type: typeNo("type_loan"), sub_type: subNo("sub_home_loan"), ...said }), ["a-icici", [], null, "type_loan", "sub_home_loan"]],
    ["the same, with no SubType given", filed({ accounts: [2], to_account: 1, type: typeNo("type_loan") }), ["a-icici", [], null, "type_loan", null]],
    ["a loan EMI to HDFC, from nowhere said", filed({ to_account: 1, type: typeNo("type_loan"), sub_type: subNo("sub_home_loan"), ...said }), [null, [], null, "type_loan", "sub_home_loan"]],
    ["an HDFC mutual fund, from ICICI", filed({ accounts: [2], to_account: 1, type: typeNo("type_investment"), sub_type: subNo("sub_invest_mutual_funds"), ...said }), ["a-icici", [], null, "type_investment", "sub_invest_mutual_funds"]],
    ["the same, called an expense", filed({ accounts: [2], to_account: 1, type: typeNo("type_expense"), sub_type: subNo("sub_invest_mutual_funds"), ...said }), ["a-icici", [], null, "type_investment", "sub_invest_mutual_funds"]],
    ["rent sent to the landlord's HDFC, from ICICI", filed({ accounts: [2], to_account: 1, type: typeNo("type_expense"), sub_type: subNo("sub_rent"), ...said }), ["a-icici", [], null, "type_expense", "sub_rent"]],
    ["a friend paying back into HDFC", filed({ to_account: 1, type: typeNo("type_loan"), sub_type: subNo("sub_loan_repaid"), ...said }), ["a-hdfc", [], null, "type_loan", "sub_loan_repaid"]],
    ["salary into HDFC, with only the SubType given", filed({ to_account: 1, sub_type: subNo("sub_salary"), ...said }), ["a-hdfc", [], null, "type_income", "sub_salary"]],
    ["a refund to the Axis card", filed({ to_account: 4, type: typeNo("type_refund"), method: "credit_card" }), ["a-neo", [], null, "type_refund", null]],
    ["a move, with only the SubType given", filed({ accounts: [2], to_account: 1, sub_type: subNo("sub_transfer_self"), ...said }), ["a-icici", [], "a-hdfc", "type_transfer", "sub_transfer_self"]],
    ["two of their accounts and nothing else", filed({ accounts: [2], to_account: 1 }), ["a-icici", [], "a-hdfc", "type_transfer", "sub_transfer_self"]]
  ]);
});

test("a payment said to be by credit card is not put on a bank account", async () => {
  const paid = (reading: Partial<typeof nothingSaid>, accounts = everyType.accounts) => {
    const draft = voice.draftFrom("said", { ...nothingSaid, amount: 500, ...reading }, { ...everyType, accounts });
    return [draft.accountId, draft.accountChoices, draft.cardMissing];
  };
  const oneCard = everyType.accounts.filter((account) => account.id !== "a-neo");
  const noCard = everyType.accounts.filter((account) => account.type !== "credit_card");
  checkEach([
    ["by credit card, with two cards", paid({ method: "credit_card" }), [null, ["a-millennia", "a-neo"], false]],
    ["by credit card, with one card", paid({ method: "credit_card" }, oneCard), ["a-millennia", [], false]],
    ["by credit card, with none", paid({ method: "credit_card" }, noCard), [null, [], true]],
    ["HDFC credit card, where HDFC is a bank account too", paid({ method: "credit_card", accounts: [1, 3] }), ["a-millennia", [], false]],
    ["ICICI credit card, where ICICI is only a bank account", paid({ method: "credit_card", accounts: [2] }), [null, [], true]],
    ["by Sodexo, a food card", paid({ method: "credit_card", accounts: [5] }), ["a-food", [], false]],
    ["HDFC by UPI, where HDFC is a card too", paid({ method: "upi", accounts: [1, 3] }), [null, ["a-hdfc", "a-millennia"], false]]
  ]);
});

test("only what was written more than once is named to OpenAI, sixty at most, and the rest is still recognised", async () => {
  await withScratchPerson("voice-shops", async () => {
    const bank = await services.createAccount({ name: "Shops Bank", type: "bank", startingBalancePaise: 50_000_00 });
    for (let shop = 10; shop < 71; shop += 1) {
      for (const day of ["2026-03-01", "2026-03-02"]) await scratchSpend(bank.id, day, "sub_groceries", 10, `Shop ${shop}`);
    }
    await scratchSpend(bank.id, "2026-03-03", "sub_groceries", 10, "Once Only");
    const context = await voice.voiceContext();
    const last = voice.draftFrom("said", { ...nothingSaid, amount: 10, merchant: "shop 70" }, context);
    assert(last.subcategoryId === "sub_groceries" && last.merchant === "Shop 70", `The sixty-first is recognised: ${JSON.stringify(last)}`);
    const once = voice.draftFrom("said", { ...nothingSaid, amount: 10, merchant: "once only" }, context);
    assert(once.subcategoryId === "sub_groceries", `One written once is recognised here: ${JSON.stringify(once)}`);
    await withFakeOpenAi(
      (path) => (path === "audio/transcriptions" ? Response.json({ text: "10 at shop 70" }) : spokenReply({ ...nothingSaid, amount: 10 })),
      async (sent) => {
        await voice.draftFromRecording(Buffer.alloc(10), "audio/webm", context);
        assert((sent[0].body as FormData).getAll("keywords[]").length === 61, "One account and sixty shops go with the recording.");
        assert(!String(sent[1].body).includes("Shop 70"), "And the same sixty with the words.");
      }
    );
  });
});

test("the card starts from what was said, and the full form takes what the card cannot", async () => {
  const accounts = everyType.accounts as unknown as Parameters<typeof startFromDraft>[1];
  const types = everyType.types as unknown as Parameters<typeof startFromDraft>[2];
  const start = (reading: Partial<typeof nothingSaid>, usual = "a-icici") =>
    startFromDraft(voice.draftFrom("said", { ...nothingSaid, amount: 500, ...reading }, everyType), accounts, types, usual);
  const account = (reading: Partial<typeof nothingSaid>, usual?: string) => {
    const fields = start(reading, usual);
    return [fields.accountId, fields.method];
  };
  checkEach<unknown>([
    ["no account said", account({}), ["a-icici", "upi"]],
    ["no account said, and cash", account({ method: "cash" }), ["a-icici", "cash"]],
    ["no account said, and the usual one is a card", account({}, "a-neo"), ["a-neo", "credit_card"]],
    ["no account said, and the usual one is gone", account({}, "a-closed"), ["", "upi"]],
    ["two that fit", account({ accounts: [1, 3] }), ["", "upi"]],
    ["a card, by UPI", account({ accounts: [4], method: "upi" }), ["a-neo", "credit_card"]],
    ["a credit card that is not here", account({ accounts: [2], method: "credit_card" }), ["", "upi"]],
    ["moved to the usual account, from one not said", [start({ to_account: 2 }).accountId, start({ to_account: 2 }).transferAccountId], ["", "a-icici"]],
    ["a card's bill, when the usual account is a card", account({ to_account: 3 }, "a-neo"), ["", "upi"]],
    ["no amount", start({ amount: null }).amount, ""],
    ["one and a half lakh", start({ amount: 150000 }).amount, "150000"],
    ["paise", start({ amount: 99.5 }).amount, "99.5"],
    ["a day this device has not reached", startFromDraft({ ...voice.draftFrom("said", nothingSaid, everyType), date: "2099-01-01" }, accounts, types, "").date, todayISO()]
  ]);
  const opensCard = (reading: Partial<typeof nothingSaid>) => fitsTheCard(start(reading), types);
  checkEach([
    ["a spend", opensCard({ type: typeNo("type_expense"), sub_type: subNo("sub_groceries") }), true],
    ["nothing but an amount", opensCard({}), true],
    ["salary", opensCard({ type: typeNo("type_income"), sub_type: subNo("sub_salary") }), true],
    ["a refund", opensCard({ type: typeNo("type_refund") }), true],
    ["an AutoPay", opensCard({ type: typeNo("type_expense"), sub_type: subNo("sub_autopay") }), false],
    ["a card EMI", opensCard({ type: typeNo("type_expense"), sub_type: subNo("sub_expense_emi") }), false],
    ["a home loan", opensCard({ type: typeNo("type_loan"), sub_type: subNo("sub_home_loan") }), false],
    ["money lent", opensCard({ type: typeNo("type_loan"), sub_type: subNo("sub_loan_lent") }), false],
    ["gold", opensCard({ type: typeNo("type_investment"), sub_type: subNo("sub_invest_gold") }), false],
    ["a card bill", opensCard({ accounts: [2], to_account: 3 }), false],
    ["a self transfer", opensCard({ accounts: [2], to_account: 1 }), false]
  ]);
});

test("a recording in a noisy room ends even though a microphone's first moment is silent", async () => {
  /* Before sound reaches it the browser measures exactly nothing. That is not how quiet the room is. */
  const finished = pauseDetector();
  const levels = [...Array(3).fill(0), 0.008, ...Array(10).fill(0.03), ...Array(25).fill(0.2), ...Array(60).fill(0.03)];
  const endedAt = levels.findIndex((level, index) => finished.push(level, index * 80));
  assert(endedAt > 39 && endedAt < 66, `Ends about two seconds after the last word: reading ${endedAt} of ${levels.length}`);
});

test("a recording ends after a pause, not before anything is said", async () => {
  const run = (levels: Array<[level: number, ms: number]>) => {
    const finished = pauseDetector();
    let at = 0;
    for (const [level, ms] of levels) {
      for (const end = at + ms; at < end; at += 80) if (finished.push(level, at)) return at;
    }
    return null;
  };
  assert(run([[0.003, 20_000]]) === null, "Silence before the first word does not end it.");
  assert(run([[0.003, 1_000], [0.2, 1_500], [0.003, 1_000], [0.2, 1_000]]) === null, "A breath is not the end.");
  const quiet = run([[0.003, 1_000], [0.2, 2_000], [0.003, 5_000]]);
  assert(quiet !== null && quiet > 4_500 && quiet < 5_200, `Ends about two seconds after the last word: ${quiet}`);
  const noisy = run([[0.03, 1_000], [0.2, 2_000], [0.03, 5_000]]);
  assert(noisy !== null && noisy < 5_200, `A noisy room still ends: ${noisy}`);
  assert(run([[0.003, 500], [0.2, 80], [0.003, 5_000]]) === null, "One knock is not speech.");
});

/** Runs with OpenAI replaced, and hands back everything that would have been sent to it. */
async function withFakeOpenAi(
  answer: (path: string) => Response | Promise<Response>,
  run: (sent: Array<{ path: string; body: unknown; authorization: string | null }>) => Promise<void>
) {
  const saved = { fetch: globalThis.fetch, key: process.env.OPENAI_API_KEY, error: console.error };
  const sent: Array<{ path: string; body: unknown; authorization: string | null }> = [];
  const logged: string[] = [];
  process.env.OPENAI_API_KEY = "qa-openai-key";
  console.error = (...parts: unknown[]) => void logged.push(parts.join(" "));
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    const path = String(url).replace("https://api.openai.com/v1/", "");
    sent.push({ path, body: init.body, authorization: new Headers(init.headers).get("authorization") });
    return answer(path);
  }) as typeof fetch;
  try {
    await run(sent);
  } finally {
    globalThis.fetch = saved.fetch;
    console.error = saved.error;
    if (saved.key === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = saved.key;
  }
  assert(!logged.join().includes("qa-openai-key"), `The key is never logged: ${logged.join()}`);
}

const spokenReply = (reading: object) =>
  Response.json({
    status: "completed",
    output: [{ type: "reasoning" }, { type: "message", content: [{ type: "output_text", text: JSON.stringify(reading) }] }]
  });

function recordingUpload(token: string | null, bytes = 2_000, type = "audio/webm;codecs=opus") {
  const boundary = "qa-voice-boundary";
  return {
    method: "POST" as const,
    url: "/api/voice/transaction",
    headers: {
      "content-type": `multipart/form-data; boundary=${boundary}`,
      ...(token ? { cookie: `ft_session=${encodeURIComponent(token)}` } : {})
    },
    payload: Buffer.concat([
      Buffer.from(`--${boundary}\r\ncontent-disposition: form-data; name="file"; filename="transaction"\r\ncontent-type: ${type}\r\n\r\n`),
      Buffer.alloc(bytes, 1),
      Buffer.from(`\r\n--${boundary}--\r\n`)
    ])
  };
}

test("a recording is read without saving anything, holding the database, or sending more than names", async () => {
  const auth = await import("../server/auth.ts");
  const { app, ready } = await import("../server/index.ts");
  await ready;
  await withScratchPerson("voice", async (email) => {
    const bank = await services.createAccount({ name: "Voice <Bank>\nOne", type: "bank", startingBalancePaise: 98_765_43 });
    for (const day of ["2026-03-01", "2026-03-02"]) await scratchSpend(bank.id, day, "sub_groceries", 4321, "Corner Store");
    /* Among so few, it would be one of the sixty used most if being written once did not rule it out. */
    await scratchSpend(bank.id, "2026-03-03", "sub_groceries", 1500, "Dr Rao, therapy session");
    const { token } = await auth.startSession(dbModule.currentUserId());
    const count = async () => (await services.listTransactions({})).total;
    const before = await count();
    let heldDatabase: boolean | undefined;

    process.env.FINANCE_REQUEST_TX = "1";
    try {
      await withFakeOpenAi(
        async (path) => {
          /* Counting the day's turn writes, so a request still holding its transaction has an id here. */
          const row = (await dbModule.db.prepare("SELECT pg_current_xact_id_if_assigned()::text AS id").get()) as { id: string | null };
          heldDatabase = Boolean(heldDatabase) || row.id !== null;
          return path === "audio/transcriptions"
            ? Response.json({ text: " 250 at corner store ", languages: [] })
            : spokenReply({ ...nothingSaid, amount: 250, merchant: "corner store" });
        },
        async (sent) => {
          const response = await app.inject(recordingUpload(token));
          assert(response.statusCode === 200, `It is read: ${response.statusCode} ${response.body}`);
          const draft = JSON.parse(response.body);
          assert(draft.heard === "250 at corner store" && draft.amountPaise === 250_00, `As heard: ${response.body}`);
          assert(draft.merchant === "Corner Store" && draft.subcategoryId === "sub_groceries", `Matched to their own: ${response.body}`);
          assert(!response.body.includes("qa-openai-key"), "The key stays on the server.");

          assert(sent.map((call) => call.path).join() === "audio/transcriptions,responses", `Two calls: ${sent.map((call) => call.path).join()}`);
          assert(sent.every((call) => call.authorization === "Bearer qa-openai-key"), "Both carry the key.");
          const audio = sent[0].body as FormData;
          const file = audio.get("file") as File;
          assert(file.name === "payment.webm" && file.size === 2_000, `The clip as it was recorded: ${file.name} ${file.size}`);
          const names = audio.getAll("keywords[]").map(String);
          assert(names.join("|") === "Voice Bank One|Corner Store", `Names, without what OpenAI refuses: ${names.join("|")}`);
          const asked = JSON.parse(String(sent[1].body));
          assert(asked.store === false, "OpenAI is told not to keep it.");
          assert(asked.text.format.strict === true && asked.text.format.schema.additionalProperties === false, "Only the fields asked for can come back.");
          const everything = names.join() + String(audio.get("prompt")) + String(sent[1].body);
          for (const secret of [email, "98765", "4321", "therapy", bank.id, dbModule.currentUserId()]) {
            assert(!everything.includes(secret), `Sent to OpenAI and should not be: ${secret}`);
          }
        }
      );
    } finally {
      delete process.env.FINANCE_REQUEST_TX;
    }
    assert(heldDatabase === false, `The database is let go before OpenAI is asked: ${heldDatabase}`);
    assert((await count()) === before, "Reading a recording saves nothing.");
  });
});

test("a recording that cannot be read says so plainly", async () => {
  const auth = await import("../server/auth.ts");
  const { app, ready } = await import("../server/index.ts");
  await ready;
  const refused = async (label: string, upload: Parameters<typeof recordingUpload>, status: number, words: string, signedIn = true) => {
    const response = await app.inject({ ...recordingUpload(...upload), remoteAddress: `10.9.8.${status % 250}` });
    assert(response.statusCode === status, `${label}: ${response.statusCode} ${response.body}`);
    if (signedIn) assert(JSON.parse(response.body).error.includes(words), `${label}: ${response.body}`);
  };
  await withScratchPerson("voice-refused", async () => {
    const { token } = await auth.startSession(dbModule.currentUserId());
    const key = process.env.OPENAI_API_KEY;
    delete process.env.OPENAI_API_KEY;
    try {
      await refused("No key", [token], 503, "not set up");
      const boot = await app.inject({ method: "GET", url: "/api/bootstrap", headers: { cookie: `ft_session=${encodeURIComponent(token)}` } });
      assert(JSON.parse(boot.body).voiceAvailable === false, "Without a key no microphone is offered.");
    } finally {
      if (key !== undefined) process.env.OPENAI_API_KEY = key;
    }

    let transcript = () => Response.json({ text: "300 for tea" });
    let reading = () => spokenReply({ ...nothingSaid, amount: 300 });
    await withFakeOpenAi(
      (path) => (path === "audio/transcriptions" ? transcript() : reading()),
      async (sent) => {
        await refused("Not signed in", [null], 401, "", false);
        await refused("Not a recording", [token, 10, "text/html"], 400, "Send a recording");
        await refused("Too long", [token, VOICE_MAX_BYTES + 1], 413, "too long");
        assert(sent.length === 0, "None of those reach OpenAI.");
        transcript = () => Response.json({ text: "  " });
        await refused("Silence", [token], 422, "Nothing was heard");
        assert(sent.length === 1, "Silence is not read any further.");
        transcript = () => Response.json({ text: "three hundred for tea and ".repeat(50) });
        await refused("Minutes of talking in a small file", [token], 413, "too long");
        assert(sent.length === 2, "Nor is a speech.");
        transcript = () => Response.json({ error: { code: "invalid_api_key", message: "Incorrect API key: qa-openai-key" } }, { status: 401 });
        await refused("A wrong key", [token], 502, "not working right now");
        transcript = () => Response.json({ text: "300 for tea" });
        reading = () => Response.json({ status: "incomplete", output: [] });
        await refused("An answer cut short", [token], 502, "not working right now");
        const unusable: Array<[string, () => Response]> = [
          ["A refusal", () => Response.json({ status: "completed", output: [{ type: "message", content: [{ type: "refusal", refusal: "No." }] }] })],
          ["Not the fields asked for", () => spokenReply({ amount: "three hundred" })],
          ["Not JSON", () => new Response("<html>Bad gateway</html>", { status: 200 })],
          ["Out of credit", () => Response.json({ error: { code: "insufficient_quota" } }, { status: 429 })],
          ["OpenAI down", () => new Response("", { status: 503 })],
          ["No connection", () => { throw new TypeError("fetch failed"); }],
          ["No answer in time", () => { throw new DOMException("timed out", "TimeoutError"); }]
        ];
        for (const [label, answer] of unusable) {
          reading = answer;
          await refused(label, [token], 502, "not working right now");
        }
        transcript = () => Response.json({ error: { code: "audio_too_short" } }, { status: 400 });
        await refused("Too short to hear", [token], 422, "Try saying it again");

        transcript = () => Response.json({ text: "300 for tea" });
        reading = () => spokenReply({ ...nothingSaid, amount: 300 });
        const recorders = ["audio/webm;codecs=opus", "audio/webm; codecs=\"opus\"", "audio/mp4", "audio/mp4;codecs=mp4a.40.2", "audio/mp4; codecs=opus", "audio/ogg; codecs=opus", "AUDIO/WEBM"];
        for (const [index, type] of recorders.entries()) {
          const response = await app.inject({ ...recordingUpload(token, 2_000, type), remoteAddress: `10.9.7.${index}` });
          assert(response.statusCode === 200, `A browser that records ${type}: ${response.statusCode} ${response.body}`);
        }
        const json = await app.inject({ method: "POST", url: "/api/voice/transaction", headers: { cookie: `ft_session=${encodeURIComponent(token)}` }, payload: { file: "x" }, remoteAddress: "10.9.6.1" });
        assert(json.statusCode >= 400 && json.statusCode < 500, `Something that is not an upload: ${json.statusCode} ${json.body}`);
        let last = json;
        for (let turn = 0; turn < 11; turn += 1) last = await app.inject({ ...recordingUpload(token, 10, "text/html"), remoteAddress: "10.9.5.1" });
        assert(last.statusCode === 429 && JSON.parse(last.body).error.startsWith("Too many requests. Try again in"), `Eleven in a minute: ${last.statusCode} ${last.body}`);
      }
    );
  });
});

test("a file too big or of the wrong kind does not hold up the request after it", async () => {
  const auth = await import("../server/auth.ts");
  const { app, ready } = await import("../server/index.ts");
  await ready;
  /* `inject` has no connection to hold up, so this one listens. One socket, as a browser reuses one. */
  await new Promise<void>((resolve) => app.server.listen(0, "127.0.0.1", resolve));
  const { port } = app.server.address() as AddressInfo;
  const agent = new Agent({ keepAlive: true, maxSockets: 1 });
  const send = (method: string, path: string, headers: Record<string, string> = {}, body?: Buffer) =>
    new Promise<number | string>((resolve) => {
      const sent = httpRequest({ host: "127.0.0.1", port, method, path, headers, agent, timeout: 3_000 }, (response) => {
        response.resume().on("end", () => resolve(response.statusCode ?? 0));
      });
      sent.on("timeout", () => sent.destroy(new Error("no answer in three seconds")));
      sent.on("error", (error) => resolve(error.message));
      sent.end(body);
    });
  try {
    await withScratchPerson("voice-socket", async () => {
      const { token } = await auth.startSession(dbModule.currentUserId());
      const neverAsked = () => Response.json({}, { status: 500 });
      await withFakeOpenAi(neverAsked, async (asked) => {
        for (const [label, type, wanted] of [["A big PDF", "application/pdf", 400], ["A long recording", "audio/webm", 413]] as const) {
          const upload = recordingUpload(token, 700_000, type);
          const refused = await send("POST", upload.url, { ...upload.headers, "content-length": String(upload.payload.length) }, upload.payload);
          assert(refused === wanted, `${label} is refused: ${refused}`);
          const next = await send("GET", "/api/health");
          assert(next === 200, `${label}, and then the next request on the same connection: ${next}`);
        }
        assert(asked.length === 0, "Neither is sent on to OpenAI.");
      });
    });
  } finally {
    agent.destroy();
    app.server.closeAllConnections();
    await new Promise((resolve) => app.server.close(resolve));
  }
});

test("a person can say only so many transactions in a day", async () => {
  await withScratchPerson("voice-day", async () => {
    for (let turn = 0; turn < VOICE_PER_DAY; turn += 1) await voice.takeVoiceTurn("2026-12-30");
    await assertRejectsWithMessage("One more", () => voice.takeVoiceTurn("2026-12-30"), "the most for one day");
    await voice.takeVoiceTurn("2026-12-31");
  });
});

/** How many recordings are counted today: this person's, and everybody's. */
async function voiceCounts() {
  const mine = (await dbModule.db
    .prepare("SELECT value FROM user_settings WHERE user_id = ? AND key = 'voice_day'")
    .get(dbModule.currentUserId())) as { value: string } | undefined;
  const everyone = (await dbModule.db.prepare("SELECT value FROM app_settings WHERE key = ?").get(dbModule.VOICE_SITE_DAY)) as
    | { value: string }
    | undefined;
  return [mine, everyone].map((row) => Number(row?.value.split(":")[1] ?? 0));
}

test("the whole site has a daily limit too, which signing up again does not get round", async () => {
  const day = "2026-12-29";
  await withScratchPerson("voice-site-one", async () => {
    await voice.takeVoiceTurn(day, 3);
    await voice.takeVoiceTurn(day, 3);
    assert(!(dbModule.VOICE_SITE_DAY in (await services.getSettings())), "Nobody is shown how much everyone else speaks.");
  });
  await withScratchPerson("voice-site-two", async () => {
    await voice.takeVoiceTurn(day, 3);
    await assertRejectsWithMessage("A fourth, by somebody new", () => voice.takeVoiceTurn(day, 3), "on this site today");
    await voice.takeVoiceTurn("2026-12-30", 3);
  });
});

test("a turn refused at the limit is not counted, so one given back can be used", async () => {
  await withScratchPerson("voice-back", async () => {
    const day = "2026-12-28";
    for (let turn = 0; turn < VOICE_PER_DAY; turn += 1) await voice.takeVoiceTurn(day);
    for (let turn = 0; turn < 3; turn += 1) {
      await assertRejectsWithMessage("One more", () => voice.takeVoiceTurn(day), "the most for one day");
    }
    await voice.returnVoiceTurn("2026-12-27");
    await assertRejectsWithMessage("One given back on another day", () => voice.takeVoiceTurn(day), "the most for one day");
    await voice.returnVoiceTurn(day);
    await voice.takeVoiceTurn(day);
    await assertRejectsWithMessage("And then no more", () => voice.takeVoiceTurn(day), "the most for one day");
  });
});

test("a recording OpenAI never heard does not use up a turn, and one it did hear does", async () => {
  const auth = await import("../server/auth.ts");
  const { app, ready } = await import("../server/index.ts");
  await ready;
  await withScratchPerson("voice-outage", async () => {
    const { token } = await auth.startSession(dbModule.currentUserId());
    let hear: () => Response = () => Response.json({ text: "300 for tea" });
    let read: () => Response = () => spokenReply({ ...nothingSaid, amount: 300 });
    let from = 0;
    /* So that both counts are already today's, and what is added to them can be read off. */
    await voice.takeVoiceTurn();
    /* What one recording adds to the two counts, over the same request transaction the live site uses. */
    const costs = async (status: number) => {
      const before = await voiceCounts();
      const response = await app.inject({ ...recordingUpload(token), remoteAddress: `10.9.4.${(from += 1)}` });
      assert(response.statusCode === status, `Expected ${status}: ${response.statusCode} ${response.body}`);
      const after = await voiceCounts();
      return after.map((count, index) => count - before[index]);
    };
    process.env.FINANCE_REQUEST_TX = "1";
    try {
      await withFakeOpenAi((path) => (path === "audio/transcriptions" ? hear() : read()), async () => {
        checkEach([["one that is read", await costs(200), [1, 1]]]);
        hear = () => new Response("", { status: 503 });
        checkEach([["OpenAI down", await costs(502), [0, 0]]]);
        hear = () => { throw new TypeError("fetch failed"); };
        checkEach([["no connection to OpenAI", await costs(502), [0, 0]]]);
        hear = () => { throw new DOMException("timed out", "TimeoutError"); };
        checkEach([["sent, and no answer in time", await costs(502), [1, 1]]]);
        hear = () => Response.json({ text: "" });
        checkEach([["silence", await costs(422), [1, 1]]]);
        hear = () => Response.json({ text: "300 for tea" });
        read = () => new Response("", { status: 503 });
        checkEach([["heard, but not read", await costs(502), [1, 1]]]);
      });
    } finally {
      delete process.env.FINANCE_REQUEST_TX;
    }
  });
});

test("the microphone is let go however a recording ends", async () => {
  type Failing = "audio" | "recorder" | "midway" | "empty";
  /** One recording with a stand-in browser: what came of it, and whether the microphone and the sound context were let go. */
  const record = async (options: { failing?: Failing; leave?: "before" | "during"; done?: boolean }) => {
    const names = ["navigator", "MediaRecorder", "AudioContext"] as const;
    const saved = names.map((name) => Object.getOwnPropertyDescriptor(globalThis, name));
    const leaving = new AbortController();
    let microphoneOn = false;
    let contextOpen = false;
    const put = (name: (typeof names)[number], value: unknown) =>
      Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
    put("navigator", {
      mediaDevices: {
        getUserMedia: async () => {
          microphoneOn = true;
          if (options.leave === "before") leaving.abort();
          return { getTracks: () => [{ stop: () => (microphoneOn = false) }] };
        }
      }
    });
    put("AudioContext", class {
      constructor() {
        if (options.failing === "audio") throw new DOMException("Too many", "NotSupportedError");
        contextOpen = true;
      }
      createAnalyser = () => ({ fftSize: 32, getFloatTimeDomainData: (samples: Float32Array) => samples.fill(0) });
      createMediaStreamSource = () => ({ connect: () => undefined });
      resume = async () => undefined;
      close = async () => void (contextOpen = false);
    });
    put("MediaRecorder", class {
      static isTypeSupported = () => true;
      state = "inactive";
      mimeType = "audio/webm";
      ondataavailable?: (event: { data: Blob }) => void;
      onstop?: () => void;
      onerror?: () => void;
      constructor() {
        if (options.failing === "recorder") throw new DOMException("No", "NotSupportedError");
      }
      start() {
        this.state = "recording";
        if (options.failing === "midway") setTimeout(() => this.onerror?.(), 5);
        if (options.leave === "during") setTimeout(() => leaving.abort(), 5);
      }
      stop() {
        this.state = "inactive";
        this.ondataavailable?.({ data: new Blob(options.failing === "empty" ? [] : ["sound"]) });
        this.onstop?.();
      }
    });
    try {
      const ended = await recordClip(leaving.signal, (stop) => void setTimeout(stop, 20), () => undefined).then(
        (clip) => `${clip.size} bytes`,
        (error: Error) => error.name
      );
      return [ended, microphoneOn, contextOpen];
    } finally {
      names.forEach((name, index) => {
        const was = saved[index];
        if (was) Object.defineProperty(globalThis, name, was);
        else delete (globalThis as Record<string, unknown>)[name];
      });
    }
  };
  checkEach([
    ["said and done", await record({}), ["5 bytes", false, false]],
    ["no sound context to be had", await record({ failing: "audio" }), ["NotSupportedError", false, false]],
    ["no recorder to be had", await record({ failing: "recorder" }), ["NotSupportedError", false, false]],
    ["the recorder failing midway", await record({ failing: "midway" }), ["Error", false, false]],
    ["nothing recorded", await record({ failing: "empty" }), ["Error", false, false]],
    ["closed before the microphone was allowed", await record({ leave: "before" }), ["AbortError", false, false]],
    ["closed while listening", await record({ leave: "during" }), ["AbortError", false, false]]
  ]);
});

test("a long account name wraps on the voice card rather than widening it past a small phone", async () => {
  /* The width itself can only be measured in a browser. This holds the rules that keep it in. */
  const css = readFileSync(new URL("../src/design/voice.css", import.meta.url), "utf8");
  const rule = (selector: string) => css.slice(css.indexOf(`\n${selector} {`)).split("}")[0];
  for (const [selector, wanted] of [
    [".voice-choices", "flex-wrap: wrap"],
    [".voice-choices > button", "max-width: 100%"],
    [".voice-choices > button", "white-space: normal"],
    [".voice-choices > button", "overflow-wrap: anywhere"],
    [".voice-heard > p", "overflow-wrap: anywhere"]
  ]) {
    assert(rule(selector).includes(`${wanted};`), `${selector} needs ${wanted}: ${rule(selector)}`);
  }
});

test("the browser may use the microphone on this site's own pages and nowhere else", async () => {
  const policy = security.securityHeaders["permissions-policy"];
  assert(policy.includes("microphone=(self)"), `The page can ask for the microphone: ${policy}`);
  assert(policy.includes("camera=()") && policy.includes("geolocation=()"), `And nothing else is opened: ${policy}`);
});

/* ---------- goal priority, pausing, 18K gold, a net worth below zero ---------- */

test("goals are ranked 1, 2, 3 with no number used twice or left out", async () => {
  const goals = await import("../server/goals.ts");
  await withScratchPerson("goal-priority", async () => {
    const ranked = async () => (await goals.listGoals()).map((goal) => `${goal.priority ?? "-"} ${goal.name}`).join();
    const trip = await goals.createGoal({ name: "Trip", targetPaise: 1_000_00 });
    /* As a goal saved before there was a ranking: no place of its own, and older than the rest. */
    await dbModule.db.prepare("UPDATE savings_goals SET created_at = '2026-01-01 09:00:00' WHERE id = ? AND user_id = ?").run(trip.id, dbModule.currentUserId());
    const laptop = await goals.createGoal({ name: "Laptop", targetPaise: 1_000_00, savedPaise: 100_00 });
    assert(trip.priority === 1 && laptop.priority === 2, `A goal nobody placed goes last: ${await ranked()}`);

    const fund = await goals.createGoal({ name: "Fund", targetPaise: 1_000_00, priority: 1 });
    assert(fund.priority === 1, "A new goal can go straight to the top.");
    assert((await ranked()) === "1 Fund,2 Trip,3 Laptop", `And the rest move down one: ${await ranked()}`);

    await goals.updateGoal(fund.id, { priority: 3 });
    assert((await ranked()) === "1 Trip,2 Laptop,3 Fund", `Moved down, the rest close up: ${await ranked()}`);
    await goals.updateGoal(laptop.id, { priority: 1 });
    assert((await ranked()) === "1 Laptop,2 Trip,3 Fund", `Moved up: ${await ranked()}`);
    await goals.updateGoal(fund.id, { name: "Rainy day" });
    assert((await ranked()) === "1 Laptop,2 Trip,3 Rainy day", `Another edit leaves the places alone: ${await ranked()}`);
    await goals.updateGoal(trip.id, { priority: 50 });
    assert((await ranked()) === "1 Laptop,2 Rainy day,3 Trip", `A number past the end is the last place: ${await ranked()}`);

    await goals.updateGoal(laptop.id, { savedPaise: 1_000_00 });
    assert((await ranked()) === "1 Rainy day,2 Trip,- Laptop", `A goal reached hands its number on: ${await ranked()}`);
    await goals.deleteGoal(fund.id);
    assert((await ranked()) === "1 Trip,- Laptop", `So does one removed: ${await ranked()}`);
    await assertRejects("a priority of nought", () => goals.createGoal({ name: "Boat", targetPaise: 1_000_00, priority: 0 }));
  });
});

test("a paused AutoPay takes nothing, and starting again never makes up what was skipped", async () => {
  const statementModule = await import("../server/statement.ts");
  await withScratchPerson("autopay-pause", async () => {
    const db = dbModule.db;
    const bank = await services.createAccount({ name: "Pause Bank", type: "bank", startingBalancePaise: 50_000_00 });
    const stream = await services.createAutopaySubscription({
      name: "Pause Stream", amountPaise: 500_00, startDate: "2021-01-05", endDate: "2035-01-05", cadence: "monthly"
    });
    /* Given its bank back in January 2021, so the months below are ones it would have taken. */
    await db.prepare("UPDATE autopay_subscriptions SET account_id = ?, debited_through = '2021-01-01' WHERE id = ? AND user_id = ?").run(bank.id, stream.id, dbModule.currentUserId());
    const taken = async () => (await services.listTransactions({ accountId: bank.id })).map((row) => row.date).sort().join();
    await services.catchUpAutopayDebits("2021-01-10");
    assert((await taken()) === "2021-01-05", `January is taken as usual: ${await taken()}`);

    const pauseInDb = (from: string | null, until: string | null) =>
      db.prepare("UPDATE autopay_subscriptions SET paused_from = ?, paused_until = ? WHERE id = ? AND user_id = ?").run(from, until, stream.id, dbModule.currentUserId());
    const due = async (today: string) => (await services.getUpcomingPayments(14, today)).items.find((item) => item.id === stream.id)?.dueDate;

    /* Paused with no day to start again. */
    await pauseInDb("2021-01-20", null);
    await services.catchUpAutopayDebits("2021-03-10");
    assert((await taken()) === "2021-01-05", `Nothing leaves while it is paused: ${await taken()}`);
    assert((await due("2021-03-01")) === undefined, "A paused AutoPay is not an upcoming payment.");

    /* Starting again on 1 April: February and March stay skipped, April and May are taken. */
    await pauseInDb("2021-01-20", "2021-04-01");
    assert((await due("2021-02-27")) === undefined, "A day inside the pause is not upcoming.");
    assert((await due("2021-03-28")) === "2021-04-05", `The first one after it is: ${await due("2021-03-28")}`);
    const names = async (month: string, today: string) =>
      (await statementModule.getMonthlyStatement(month, { today })).upcoming?.items.map((item) => `${item.name} ${item.date}`).join() ?? "";
    assert(!(await names("2021-01", "2021-01-25")).includes("Pause Stream"), "The monthly report does not expect a skipped debit.");
    assert((await names("2021-03", "2021-03-25")).includes("Pause Stream 2021-04-05"), `But expects the next real one: ${await names("2021-03", "2021-03-25")}`);
    await services.catchUpAutopayDebits("2021-05-10");
    assert((await taken()) === "2021-01-05,2021-04-05,2021-05-05", `Skipped months are never made up: ${await taken()}`);
  });
});

test("pausing and resuming an AutoPay from the page", async () => {
  await withScratchPerson("autopay-resume", async () => {
    const today = currentIsoDateForTests();
    const bank = await services.createAccount({ name: "Resume Bank", type: "bank", startingBalancePaise: 50_000_00 });
    const made = await services.createAutopaySubscription({
      name: "Resume Stream", amountPaise: 500_00, startDate: today, endDate: addYearsForTests(today, 3), cadence: "monthly", accountId: bank.id
    });
    assert(made.pausedFrom === null && made.pausedUntil === null, "A new AutoPay is not paused.");

    const nextYear = addYearsForTests(today, 1);
    const paused = await services.updateAutopaySubscription(made.id, { pause: { until: nextYear } });
    assert(paused.pausedFrom === today && paused.pausedUntil === nextYear, `Paused from today until the day given: ${JSON.stringify(paused)}`);
    const renamed = await services.updateAutopaySubscription(made.id, { name: "Resume Music" });
    assert(renamed.pausedFrom === today && renamed.pausedUntil === nextYear, "Editing something else leaves the pause alone.");
    await assertRejectsWithMessage("starting again today", () => services.updateAutopaySubscription(made.id, { pause: { until: today } }), "after today");

    /* Paused a year ago, resumed today, then paused and resumed again the same day: the skipped
       year must not come back, whichever pause is the last one remembered. */
    const count = async () => (await services.listTransactions({ accountId: bank.id })).length;
    const before = await count();
    await dbModule.db
      .prepare("UPDATE autopay_subscriptions SET start_date = ?, debited_through = ?, paused_from = ?, paused_until = NULL WHERE id = ? AND user_id = ?")
      .run(addYearsForTests(today, -1), addYearsForTests(today, -1), addYearsForTests(today, -1), made.id, dbModule.currentUserId());
    const resumed = await services.updateAutopaySubscription(made.id, { pause: null });
    assert(resumed.pausedFrom === addYearsForTests(today, -1) && resumed.pausedUntil === today, `The pause is remembered, so its days still read as skipped: ${JSON.stringify([resumed.pausedFrom, resumed.pausedUntil])}`);
    assert((await count()) === before, "A year of skipped payments is not taken at once.");
    await services.updateAutopaySubscription(made.id, { pause: { until: null } });
    const again = await services.updateAutopaySubscription(made.id, { pause: null });
    await services.catchUpAutopayDebits();
    assert(again.pausedUntil === today && (await count()) === before, `Nor after a second pause: ${await count()} against ${before}`);
    assert(JSON.stringify(await services.updateAutopaySubscription(made.id, { pause: null })) === JSON.stringify(again), "Resuming one that is not paused changes nothing.");
  });
});

test("a payment owed before a pause stays owed, and every pause keeps the days it skipped", async () => {
  await withScratchPerson("pause-owed", async () => {
    const { autopayCalendar } = await import("../src/calendar.ts");
    const me = dbModule.currentUserId();
    const bank = await services.createAccount({ name: "Owed Bank", type: "bank", startingBalancePaise: 100_00 });
    const stream = await services.createAutopaySubscription({
      name: "Owed Stream", amountPaise: 500_00, startDate: "2021-01-05", endDate: "2035-01-05", cadence: "monthly"
    });
    const fund = await services.createInvestment({
      type: "mutual_funds", name: "Owed Fund", investedPaise: 1_000_00, currentValuePaise: 1_000_00, purchaseDate: "2021-01-05"
    });
    await dbModule.db
      .prepare("UPDATE autopay_subscriptions SET account_id = ?, debited_through = '2021-01-01', paused_from = '2021-01-10', paused_until = '2021-03-01' WHERE id = ? AND user_id = ?")
      .run(bank.id, stream.id, me);
    await dbModule.db
      .prepare(`UPDATE investments SET sip_amount_paise = 30000, sip_day = 6, sip_account_id = ?, sip_through = '2021-01-01', sip_paused_from = '2021-01-10', sip_paused_until = '2021-03-01' WHERE id = ? AND user_id = ?`)
      .run(bank.id, fund.id, me);
    const run = async (today: string) => (await services.catchUpAutopayDebits(today), await services.catchUpSipInstalments(today));
    const taken = async () => (await services.listTransactions({ accountId: bank.id })).filter((row) => row.direction === "outflow").map((row) => row.date).sort().join();
    const owed = async (today: string) =>
      (await services.getUpcomingPayments(14, today)).items.filter((item) => item.notCoveredBy).map((item) => item.dueDate).sort().join();

    await run("2021-02-10");
    assert((await taken()) === "" && (await owed("2021-02-10")) === "2021-01-05,2021-01-06", `Short of money before the pause, both are still owed during it: ${await owed("2021-02-10")}`);
    await scratchIncome(bank.id, "2021-02-15", 50_000);
    await run("2021-02-20");
    assert((await taken()) === "2021-01-05,2021-01-06", `They go out once the bank can cover them: ${await taken()}`);
    await run("2021-03-10");
    assert((await taken()) === "2021-01-05,2021-01-06,2021-03-05,2021-03-06", `And only February, inside the pause, is skipped: ${await taken()}`);

    /* Paused again today: the first pause is still known, by the engine and by the calendar. */
    await dbModule.db.prepare("UPDATE autopay_subscriptions SET debited_through = '2021-01-05' WHERE id = ? AND user_id = ?").run(stream.id, me);
    await dbModule.db.prepare("UPDATE investments SET sip_through = '2021-01-06' WHERE id = ? AND user_id = ?").run(fund.id, me);
    const again = await services.updateAutopaySubscription(stream.id, { pause: { until: null } });
    await services.updateInvestment(fund.id, { pause: { until: null } });
    await run("2021-03-10");
    assert(!(await taken()).includes("2021-02"), `A second pause does not bring February back: ${await taken()}`);
    const february = autopayCalendar([again as never], "2021-02", currentIsoDateForTests(), []);
    assert(february.size === 0, "Nor does the calendar say February was missed.");
  });
});

test("a paused SIP skips its instalments and starts again on its own", async () => {
  await withScratchPerson("sip-pause", async () => {
    const today = currentIsoDateForTests();
    const bank = await services.createAccount({ name: "SIP Pause Bank", type: "bank", startingBalancePaise: 50_000_00 });
    const fund = await services.createInvestment({
      type: "mutual_funds", name: "Pause Fund", investedPaise: 1_000_00, currentValuePaise: 1_000_00, purchaseDate: "2021-01-05"
    });
    const inDb = (set: string) => dbModule.db.prepare(`UPDATE investments SET ${set} WHERE id = ? AND user_id = ?`).run(fund.id, dbModule.currentUserId());
    await inDb(`sip_amount_paise = 50000, sip_day = 5, sip_account_id = '${bank.id}', sip_through = '2021-01-31', sip_paused_from = '2021-02-01', sip_paused_until = '2021-04-01'`);
    const taken = async () => (await services.listTransactions({ accountId: bank.id })).map((row) => row.date).sort().join();
    const due = async (on: string) => (await services.getUpcomingPayments(14, on)).items.find((item) => item.id === fund.id);
    await services.catchUpSipInstalments("2021-03-10");
    assert((await taken()) === "", `Nothing leaves while it is paused: ${await taken()}`);
    await dbModule.db.prepare("UPDATE accounts SET starting_balance_paise = 0 WHERE id = ? AND user_id = ?").run(bank.id, dbModule.currentUserId());
    assert((await due("2021-03-10")) === undefined, "A skipped instalment is not held against an empty bank.");
    await dbModule.db.prepare("UPDATE accounts SET starting_balance_paise = 5000000 WHERE id = ? AND user_id = ?").run(bank.id, dbModule.currentUserId());
    const statementModule = await import("../server/statement.ts");
    const expected = async (month: string, on: string) => (await statementModule.getMonthlyStatement(month, { today: on })).upcoming?.items.filter((item) => item.name === "Pause Fund").map((item) => item.date).join();
    assert((await expected("2021-01", "2021-01-25")) === "", "The monthly report does not expect a skipped instalment.");
    assert((await expected("2021-03", "2021-03-25")) === "2021-04-05", `But expects the next real one: ${await expected("2021-03", "2021-03-25")}`);
    await services.catchUpSipInstalments("2021-05-10");
    assert((await taken()) === "2021-04-05,2021-05-05", `It starts again by itself and makes nothing up: ${await taken()}`);

    const paused = await services.updateInvestment(fund.id, { pause: { until: null } });
    assert(paused.sipPausedFrom === today && paused.sipPausedUntil === null && paused.nextSipDate === null, `Paused until resumed, with no next date: ${JSON.stringify([paused.sipPausedFrom, paused.nextSipDate])}`);
    assert(paused.sipAmountPaise === 500_00 && paused.sipDay === 5, "The SIP itself is kept.");
    const later = addYearsForTests(today, 1);
    const dated = await services.updateInvestment(fund.id, { pause: { until: later } });
    assert(dated.sipPausedUntil === later && (dated.nextSipDate ?? "") >= later, `With a day to start again, the next date is after it: ${dated.nextSipDate}`);
    const resumed = await services.updateInvestment(fund.id, { pause: null });
    assert(resumed.nextSipDate !== null && resumed.nextSipDate < later, "Resumed, its next date is the ordinary one.");

    await services.updateInvestment(fund.id, { pause: { until: null } });
    const lumpsum = await services.updateInvestment(fund.id, { type: "mutual_funds", sipAmountPaise: null, sipDay: null, sipAccountId: null });
    assert(lumpsum.sipPausedFrom === null, "A fund with no SIP has no pause either.");
    await assertRejectsWithMessage("pausing a fund with no SIP", () => services.updateInvestment(fund.id, { pause: { until: null } }), "no SIP");
  });
});

test("the calendar, the bell and the phone leave a paused AutoPay out until it starts again", async () => {
  const cal = await import("../src/calendar.ts");
  const sub = (over: Partial<AutopaySubscription>) => ({
    id: "p", name: "Stream", amountPaise: 649_00, startDate: "2026-01-10", endDate: "2030-01-01", cadence: "monthly", paymentCount: 1,
    status: "active", accountId: "bank", accountName: "SBI", lastPaidOn: null, isArchived: false, logo: null,
    pausedFrom: "2026-03-01", pausedUntil: "2026-05-01", ...over
  }) as AutopaySubscription;
  const cells = (month: string, today: string, payments: Parameters<typeof cal.autopayCalendar>[3] = []) => cal.autopayCalendar([sub({})], month, today, payments).size;
  assert(cells("2026-02", "2026-03-15") === 1 && cells("2026-05", "2026-03-15") === 1, "The months either side of the pause still show their debit.");
  assert(cells("2026-03", "2026-06-15") === 0 && cells("2026-04", "2026-06-15") === 0, "A skipped day is not shown as missed.");
  assert(cells("2026-03", "2026-06-15", [{ date: "2026-03-10", loanId: null, subscriptionId: "p", amountPaise: 649_00 }]) === 1, "One paid by hand anyway still shows.");

  const bell = (today: string, over: Partial<AutopaySubscription> = {}) =>
    attentionItems({ accounts: [], loans: [], subscriptions: [sub(over)], uncategorizedCount: 0, cardAlertPercent: 30, today }).filter((item) => item.id === "autopay-p").length;
  assert(bell("2026-04-08") === 0 && bell("2026-05-08") === 1, "The bell is quiet until the first debit after the pause.");
  assert(bell("2026-05-08", { pausedUntil: null }) === 0, "With no day to start again it stays quiet.");

  const phone = (over: Partial<AutopaySubscription> = {}) =>
    phoneReminders({ accounts: [], loans: [], policies: [], remindable: [], subscriptions: [sub(over)], today: "2026-04-15" }).map((item) => item.dueDate).join();
  assert(phone() === "2026-05-10" && phone({ pausedUntil: null }) === "", `The phone is reminded of the next real one: ${phone()}`);
});

test("18K gold is valued at a price of its own", async () => {
  await withScratchPerson("gold-18k", async () => {
    await services.updateInvestmentPrices({ gold: { "24k": 8_000_00, "22k": 7_300_00, "18k": 6_000_00 } });
    const ring = await services.createInvestment({ type: "gold", name: "Diamond ring", investedPaise: 20_000_00, shares: 4, purity: "18k" });
    assert(ring.purity === "18k" && ring.currentValuePaise === 24_000_00, `4 g of 18K at 6,000: ${ring.currentValuePaise}`);
    const after = await services.updateInvestmentPrices({ gold: { "18k": 6_500_00 } });
    assert(after.investments.find((item) => item.id === ring.id)?.currentValuePaise === 26_000_00, "A new 18K price revalues it.");
    assert(after.goldPrices["18k"]?.pricePaise === 6_500_00 && after.goldPrices["22k"]?.pricePaise === 7_300_00, "And moves no other purity.");
  });
});

test("a chart that goes below zero stays inside its box, with zero between the two", async () => {
  const { trendScale } = await import("../src/trend-scale.ts");
  const { compactINR } = await import("../src/format.ts");
  const height = 300;
  const mixed = [-1_90_000_00, -80_000_00, 60_000_00];
  const y = trendScale(mixed, height);
  assert(mixed.every((amount) => y(amount) >= 0 && y(amount) <= height), `Every point is in the box: ${mixed.map(y)}`);
  assert(y(60_000_00) === 0 && y(-1_90_000_00) === height, "The highest touches the top and the lowest the bottom.");
  assert(y(0) > y(60_000_00) && y(0) < y(-80_000_00), "Zero sits between what was owned and what was owed.");

  const up = trendScale([10_00, 40_00], height);
  assert(up(0) === height && up(40_00) === 0 && up(10_00) === 225, "With nothing below zero the chart stands on zero, as before.");
  const down = trendScale([-10_00, -40_00], height);
  assert(Math.round(down(0)) === 0 && down(-40_00) === height, "With nothing above zero it hangs from it.");
  assert(trendScale([0, 0], height)(0) === height, "All zeros sit on the floor rather than dividing by nothing.");

  assert(compactINR(-1_90_000_00) === "-₹1.9L" && compactINR(-2_500_00) === "-₹2.5k", `Below zero is shortened too: ${compactINR(-1_90_000_00)}`);
  assert(compactINR(1_90_000_00) === "₹1.9L" && compactINR(0) === "₹0", "Above zero reads as before.");
});

test("every logo has a drawing of its own, and everything the app ships wears one", () => {
  const ids: string[] = CATEGORY_ICONS.map((item) => item.id);
  const different = (values: string[]) => new Set(values).size === values.length;
  assert(Object.keys(CATEGORY_GLYPHS).join() === ids.join(), "Run scripts/generate-category-glyphs.mjs: the drawings do not match the list.");
  const drawings = Object.values(CATEGORY_GLYPHS);
  assert(drawings.every((path) => /^M[\d.]/.test(path) && path.length > 60), "No drawing is empty.");
  assert(different(ids) && different(drawings) && different(CATEGORY_ICONS.map((item) => item.label)), "No logo is in the picker twice.");
  const colors: readonly string[] = COLOR_OPTIONS;
  assert(CATEGORY_ICONS.every((item) => colors.includes(item.color)), "Each arrives in a colour the picker can show as chosen.");

  /* "Interest" was stored with a picture that did not exist, and showed a question mark. */
  const sets = {
    Types: DEFAULT_CATEGORY_TYPES,
    ...Object.fromEntries(DEFAULT_CATEGORY_TYPES.map((type) => [type.name, type.subcategories])),
    Investments: INVESTMENT_TYPES,
    Insurance: INSURANCE_KINDS
  } as Record<string, ReadonlyArray<{ icon: string }>>;
  for (const [name, items] of Object.entries(sets)) {
    const icons = items.map((item) => item.icon);
    assert(icons.every((icon) => ids.includes(icon)), `${name}: no drawing for ${icons.filter((icon) => !ids.includes(icon)).join()}`);
    assert(different(icons), `${name}: two share a picture: ${icons.join()}`);
  }
});

test("a name finds the logo that suits it, and an unknown name finds none", () => {
  const found = (name: string) => logoForName(name)?.icon ?? null;
  const expected: Array<[string, string | null]> = [
    ["Petrol", "fuel"], ["PETROL (bike)", "fuel"], ["Pet food", "paw"], ["Dog food", "paw"], ["House rent", "key"], ["House help", "broom"],
    ["Milk & eggs", "carrot"], ["Mobile recharge", "phone"], ["School fees", "graduation-cap"], ["Cricket kit", "cricket"],
    ["Sundries", null], ["", null], ["12345", null],
    /* Whole words only: a part of one is some other word. */
    ["Barber", "scissors"], ["Carpet", null], ["Steak", null]
  ];
  const wrong = expected.filter(([name, icon]) => found(name) !== icon).map(([name, icon]) => `${name}: ${found(name)}, not ${icon}`);
  assert(wrong.length === 0, wrong.join("; "));
});

test("the new logos arrive once, and leave alone what somebody picked", async () => {
  await withScratchPerson("logos", async () => {
    const me = dbModule.currentUserId();
    const all = async () => (await services.listCategoryTypes()).flatMap((type) => [type, ...type.subcategories]);
    const worn = async (...ids: string[]) => {
      const now = new Map((await all()).map((item) => [item.id, `${item.icon} ${item.color}`]));
      return ids.map((id) => now.get(id)).join(", ");
    };
    const shipped = await all();
    assert(shipped.every((item) => CATEGORY_ICONS.some((logo) => logo.id === item.icon)), "A new account starts with them.");

    /* An account as it stood before: the defaults in their old pictures, and five SubTypes and a Type of its own. */
    const own = async (name: string, icon: string, color: string) =>
      (await services.createSubcategory({ typeId: "type_expense", name, icon, color } as never)).id;
    const petrol = await own("Petrol", "shopping-basket", "#16a34a");
    const petFood = await own("Pet food", "shopping-basket", "#2563eb");
    const houseHelp = await own("House help", "coffee", "#7c3aed");
    const sundries = await own("Sundries", "shopping-basket", "#16a34a");
    const fuelCard = await own("Petrol card", "credit-card", "#16a34a");
    const silver = (await services.createSubcategory({ typeId: "type_investment", name: "Gold coins", icon: "trending-up", color: "#16a34a" } as never)).id;
    const gym = await own("Gym", "receipt", "#16a34a");
    const school = (await services.createCategoryType({ name: "School", behavior: "expense", icon: "shopping-basket", color: "#16a34a" } as never)).id;
    const put = (table: string, id: string, icon: string) => dbModule.db.prepare(`UPDATE ${table} SET icon = ? WHERE id = ? AND user_id = ?`).run(icon, id, me);
    await put("category_types", "type_expense", "shopping-basket");
    await put("category_types", "type_investment", "trending-up");
    await put("subcategories", "sub_groceries", "shopping-basket");
    await put("subcategories", "sub_interest", "percent-sign");
    const saved = (await dbModule.db
      .prepare("SELECT value FROM user_settings WHERE user_id = ? AND key = 'seeded_default_taxonomy_ids'")
      .get(me)) as { value: string };
    const before = (JSON.parse(saved.value) as string[]).filter((id) => !id.startsWith("logos-"));
    assert(before.length === JSON.parse(saved.value).length - 1, "A new account is marked as having them.");
    await dbModule.db.prepare("UPDATE user_settings SET value = ? WHERE user_id = ? AND key = 'seeded_default_taxonomy_ids'").run(JSON.stringify(before), me);

    await dbModule.seedPerson(me);
    const defaults = (items: typeof shipped) => items.filter((item) => item.isSystem).map((item) => `${item.id} ${item.icon} ${item.color}`).sort().join();
    assert(defaults(await all()) === defaults(shipped), "Every default has the logo a new account has.");
    assert((await worn(petrol, school)) === "fuel #dc2626, graduation-cap #65a30d", `Its name chooses where nobody did: ${await worn(petrol, school)}`);
    assert((await worn(petFood)) === "paw #2563eb", `A colour that was picked stays: ${await worn(petFood)}`);
    assert((await worn(houseHelp)) === "coffee #7c3aed", `So does a picture, whatever the name suits: ${await worn(houseHelp)}`);
    assert((await worn(sundries)) === "shopping-basket #16a34a", `A name that suits none changes nothing: ${await worn(sundries)}`);
    assert((await worn(gym)) === "receipt #16a34a", `A picture the old form had to be asked for was picked: ${await worn(gym)}`);
    assert((await worn(fuelCard)) === "credit-card #16a34a", `Even one that some other Type starts with: ${await worn(fuelCard)}`);
    assert(!(await worn(silver))?.startsWith("trending-up"), `But not its own Type's, which it was given: ${await worn(silver)}`);

    await services.updateSubcategoryLogo("sub_groceries", { icon: "gift", color: "#dc2626" });
    await services.updateSubcategoryLogo(petrol, { icon: "shopping-basket", color: "#16a34a" });
    await dbModule.seedPerson(me);
    assert((await worn("sub_groceries", petrol)) === "gift #dc2626, shopping-basket #16a34a", `The next start puts nothing back: ${await worn("sub_groceries", petrol)}`);
  });
});

test("changing a logo changes that one alone, and only to one there is", async () => {
  const auth = await import("../server/auth.ts");
  const { app, ready } = await import("../server/index.ts");
  await ready;
  const groceries = async () => {
    const sub = (await services.listCategoryTypes()).flatMap((type) => type.subcategories).find((item) => item.id === "sub_groceries");
    return sub && `${sub.name} ${sub.icon} ${sub.color}`;
  };
  const ownersBefore = await groceries();
  await withScratchPerson("logo-route", async () => {
    const { token } = await auth.startSession(dbModule.currentUserId());
    const patch = (url: string, payload: object, cookie = `ft_session=${encodeURIComponent(token)}`) =>
      app.inject({ method: "PATCH", url, payload, headers: { cookie } });
    const everything = async () => (await services.listCategoryTypes()).flatMap(({ subcategories, ...type }) => [type, ...subcategories]).map((item) => JSON.stringify(item));
    const before = await everything();

    const sub = await patch("/api/subcategories/sub_groceries", { icon: "star", color: "#0f766e", name: "Renamed", isLocked: true });
    assert(sub.statusCode === 200 && JSON.parse(sub.body).icon === "star", `A SubType: ${sub.statusCode} ${sub.body}`);
    /* A Type that cannot be deleted can still be given another logo. */
    const type = await patch("/api/category-types/type_card_payment", { icon: "wallet", color: "#2563eb" });
    assert(type.statusCode === 200 && JSON.parse(type.body).icon === "wallet", `A Type: ${type.statusCode} ${type.body}`);
    assert((await groceries()) === "Groceries star #0f766e", `Its name is not for changing here: ${await groceries()}`);
    const changed = (await everything()).filter((item, index) => item !== before[index]).map((item) => JSON.parse(item).id);
    assert(changed.sort().join() === "sub_groceries,type_card_payment", `Nothing else moved: ${changed.join()}`);

    for (const [what, url, body, status] of [
      ["a picture there is not", "/api/subcategories/sub_groceries", { icon: "unicorn", color: "#dc2626" }, 400],
      ["a colour there is not", "/api/subcategories/sub_groceries", { icon: "gift", color: "red;background:url(x)" }, 400],
      ["half a logo", "/api/category-types/type_expense", { icon: "gift" }, 400],
      ["a SubType there is not", "/api/subcategories/nope", { icon: "gift", color: "#dc2626" }, 404],
      ["a Type there is not", "/api/category-types/sub_groceries", { icon: "gift", color: "#dc2626" }, 404]
    ] as const) {
      const answer = await patch(url, body);
      assert(answer.statusCode === status, `${what}: ${answer.statusCode}, not ${status}`);
    }
    const stranger = await patch("/api/subcategories/sub_groceries", { icon: "key", color: "#dc2626" }, "");
    assert(stranger.statusCode === 401, `Nobody signed in: ${stranger.statusCode}`);
    assert((await groceries()) === "Groceries star #0f766e", "And none of those changed it.");
  });
  assert((await groceries()) === ownersBefore, `The same SubType in another account keeps its own logo: ${await groceries()}`);
});

test("what a form refuses is explained in words anybody would use", async () => {
  const { createAccountSchema, createLoanSchema, createTransactionSchema, createVacationSchema, updateSettingsSchema } = await import("../shared/finance.ts");
  const { createGoalSchema } = await import("../shared/engagement.ts");
  const { refusalMessage } = await import("../src/api.ts");
  const told = (schema: { safeParse: (value: unknown) => { success: boolean; error?: { issues: Array<{ path: PropertyKey[]; message: string }> } } }, value: unknown) =>
    refusalMessage({
      error: "Validation error",
      details: schema.safeParse(value).error?.issues.map((issue) => ({ path: issue.path.join("."), message: issue.message }))
    });
  const account = { name: "Savings", type: "bank", startingBalancePaise: 0 };
  const payment = { date: "2027-01-01", accountId: "a", method: "upi", typeId: "t", amountPaise: 100, direction: "outflow", kind: "expense" };
  const loan = { name: "Car", subcategoryId: "s", principalAmountPaise: 10, startingOutstandingPaise: 5, startMonth: "2027-01", annualInterestRateBps: 1, tenureMonths: 12, monthlyEmiPaise: 1 };
  const cases: Array<[string, string]> = [
    [told(createTransactionSchema, { ...payment, amountPaise: 0 }), "Amount: Enter a figure above zero."],
    [told(createTransactionSchema, { ...payment, amountPaise: 1e20 }), "Amount: That figure is too large."],
    [told(createTransactionSchema, { ...payment, date: "" }), "Date: Enter a valid calendar date."],
    [told(createTransactionSchema, { ...payment, method: "barter" }), "Method: Choose one from the list."],
    [told(createAccountSchema, { ...account, name: "A" }), "Name: Use at least 2 characters."],
    [told(createAccountSchema, { ...account, name: "x".repeat(200) }), "Name: Keep this to 80 characters or fewer."],
    [told(createAccountSchema, { ...account, startingBalancePaise: -1 }), "Starting balance: This cannot be below zero."],
    [told(createAccountSchema, { ...account, startingBalancePaise: undefined }), "Starting balance: Fill this in."],
    [told(createVacationSchema, { name: "" }), "Name: Fill this in."],
    [told(createLoanSchema, { ...loan, tenureMonths: 5000 }), "Tenure months: This cannot be above 600."],
    [told(createLoanSchema, { ...loan, annualInterestRateBps: 900_000 }), "Annual interest rate: That figure is too large."],
    [told(updateSettingsSchema, { cardUtilizationAlertPercent: 0 }), "Card utilization alert percent: This cannot be below 1."],
    // A field that already has words of its own keeps them.
    [told(createGoalSchema, { name: "A", targetPaise: 1 }), "Name: Give the goal a name."]
  ];
  for (const [got, wanted] of cases) assert(got === wanted, `Wanted "${wanted}", got "${got}".`);
});

test("a day's heading in the list comes to what the tiles and the calendar say it did", async () => {
  const { groupTransactionsByDay, countedInLedger } = await import("../src/format.ts");
  await withScratchPerson("day-heading", async () => {
    const date = "2026-11-12";
    const from = await services.createAccount({ name: "Everyday", type: "bank", startingBalancePaise: 50_000_00 });
    const to = await services.createAccount({ name: "Saver", type: "bank", startingBalancePaise: 0 });
    const spend = { date, accountId: from.id, method: "upi", typeId: "type_expense", subcategoryId: "sub_dining_food", direction: "outflow", kind: "expense" } as const;
    await services.createTransaction({ ...spend, merchant: "Cafe", amountPaise: 320_00 });
    await services.createTransaction({ ...spend, merchant: "Dinner", amountPaise: 3_000_00, sharedWith: [{ name: "Ravi", amountPaise: 2_000_00 }] });
    await services.createTransaction({
      date, accountId: from.id, method: "bank_transfer", typeId: "type_transfer", subcategoryId: SELF_TRANSFER_SUBCATEGORY_ID,
      amountPaise: 10_000_00, direction: "outflow", kind: "transfer", transferAccountId: to.id
    });
    for (const [what, filter, wanted] of [
      ["everything", {}, -1_320_00],
      ["one SubType, where a split bill counts only the owner's share", { subcategoryId: "sub_dining_food" }, -1_320_00]
    ] as const) {
      const rows = await services.listTransactions({ from: date, to: date, ...filter });
      const [heading] = groupTransactionsByDay(rows, countedInLedger("subcategoryId" in filter));
      const [cell] = await services.summarizeTransactionsByDay({ from: date, to: date, ...filter });
      assert(heading.netPaise === wanted, `The heading over ${what} should be ${wanted}, got ${heading.netPaise}.`);
      assert(cell.inflowPaise - cell.outflowPaise === wanted, `And the calendar agrees: ${JSON.stringify(cell)}`);
    }
  });
});

test("Money out and Money in on Transactions are what Reports says, and a card purchase is counted once", async () => {
  const { dailyNet, groupTransactionsByDay, countedInLedger } = await import("../src/format.ts");
  await withScratchPerson("counted-once", async () => {
    const month = "2026-11";
    const range = { from: `${month}-01`, to: `${month}-30` };
    const bank = await services.createAccount({ name: "Bank", type: "bank", startingBalancePaise: 2_00_000_00 });
    const card = await services.createAccount({ name: "Card", type: "credit_card", startingBalancePaise: 0, creditLimitPaise: 1_00_000_00 });
    const emi = await services.createLoan({
      name: "Phone", subcategoryId: await subcategoryId("Loan", "Vehicle"), accountId: card.id, principalAmountPaise: 12_000_00,
      startingOutstandingPaise: 12_000_00, startMonth: "2026-10", annualInterestRateBps: 0, tenureMonths: 12, monthlyEmiPaise: 1_000_00
    });
    const expense = { method: "upi", typeId: "type_expense", direction: "outflow", kind: "expense" } as const;
    await services.createTransaction({
      date: `${month}-01`, accountId: bank.id, method: "bank_transfer", typeId: "type_income",
      subcategoryId: await subcategoryId("Income", "Salary"), amountPaise: 90_000_00, direction: "inflow", kind: "income"
    });
    await services.createTransaction({ ...expense, date: `${month}-02`, accountId: card.id, method: "credit_card", subcategoryId: "sub_groceries", amountPaise: 4_000_00 });
    const compare = async (what: string, outflowPaise: number, inflowPaise: number) => {
      const report = await services.getMonthlyReport(undefined, month);
      const totals = await services.summarizeTransactions(range);
      const days = await services.summarizeTransactionsByDay(range);
      const rows = await services.listTransactions(range);
      const headings = groupTransactionsByDay(rows, countedInLedger(false)).reduce((sum, day) => sum + day.netPaise, 0);
      const net = outflowPaise * -1 + inflowPaise;
      assert(totals.outflowPaise === outflowPaise && totals.inflowPaise === inflowPaise, `${what}: wanted ${outflowPaise} out and ${inflowPaise} in, got ${JSON.stringify(totals)}.`);
      assert(report.totalOutflowPaise === outflowPaise && report.totalInflowPaise === inflowPaise, `${what}: Reports says ${report.totalOutflowPaise} out and ${report.totalInflowPaise} in.`);
      assert(days.reduce((sum, day) => sum + day.inflowPaise - day.outflowPaise, 0) === net, `${what}: the calendar's days come to ${net}.`);
      assert(headings === net, `${what}: the day headings come to ${net}, got ${headings}.`);
      assert(dailyNet(month, rows).at(-1) === net, `${what}: the month's story ends on ${net}, got ${dailyNet(month, rows).at(-1)}.`);
    };
    await compare("A purchase on the card", 4_000_00, 90_000_00);

    /* 5,000 to the card: 4,000 for the groceries above, and 1,000 that settles the phone's instalment. */
    await services.createTransaction({
      date: `${month}-10`, accountId: bank.id, method: "bank_transfer", typeId: "type_card_payment", amountPaise: 5_000_00,
      direction: "outflow", kind: "card_payment", transferAccountId: card.id, cardEmiPayments: [{ loanId: emi.id, amountPaise: 1_000_00 }]
    });
    await compare("Paying that card's bill adds only the instalment in it", 5_000_00, 90_000_00);

    /* A friend's share is theirs, and so is what you lend and get back. */
    await services.createTransaction({ ...expense, date: `${month}-12`, accountId: bank.id, subcategoryId: "sub_dining_food", amountPaise: 3_000_00, sharedWith: [{ name: "Ravi", amountPaise: 2_000_00 }] });
    const loan = await services.createLentLoan({ name: "Meena", amountPaise: 7_000_00, lentOn: `${month}-13`, accountId: bank.id });
    await services.createTransaction({
      date: `${month}-14`, accountId: bank.id, method: "upi", typeId: "type_loan", subcategoryId: "sub_loan_repaid",
      amountPaise: 2_500_00, direction: "inflow", kind: "transfer", lentLoanId: loan.id
    });
    await compare("Lending and a split bill", 6_000_00, 90_000_00);

    await services.createTransaction({
      date: `${month}-15`, accountId: bank.id, method: "bank_transfer", typeId: "type_adjustment", subcategoryId: "sub_adjustment_balance",
      amountPaise: 800_00, direction: "outflow", kind: "adjustment"
    });
    await compare("A balance correction", 6_000_00, 90_000_00);

    /* Asked for by name, the bills paid are still added up. */
    const bills = await services.summarizeTransactions({ ...range, typeId: "type_card_payment" });
    assert(bills.count === 1 && bills.outflowPaise === 5_000_00, `Under Credit Card Payment it is what was paid to the card, got ${JSON.stringify(bills)}.`);
    const [heading] = groupTransactionsByDay(await services.listTransactions({ ...range, typeId: "type_card_payment" }), countedInLedger(true));
    assert(heading.netPaise === -5_000_00, `And its heading agrees, got ${heading.netPaise}.`);
    assert((await services.summarizeTransactions(range)).count === 7, "Every one of them is still a row.");
  });
});

await dbModule.asOwner(async () => {
  for (const item of tests) {
    try {
      await item.run();
      console.log(`PASS ${item.name}`);
    } catch (error) {
      failed += 1;
      console.error(`FAIL ${item.name}`);
      // The stack, not just the message: a failure three calls deep inside a service says
      // nothing useful as one line, and that was most of this suite's output during the move to
      // an asynchronous data layer.
      console.error(error instanceof Error ? (error.stack ?? error.message) : error);
    }
    ran += 1;
  }
});

/*
 * Every registered test has to have actually run.
 *
 * The runner consumes `tests` at the point this file reaches it, but the count printed at the
 * end came from `tests.length` -- so a test registered BELOW the runner was never executed and
 * still added one to the total. A test added at the bottom of the file, which is where anyone
 * would naturally add one, would announce itself as passing without running.
 *
 * Found by planting a deliberately failing case and watching the suite report success.
 */
if (ran !== tests.length) {
  console.error(
    `${tests.length - ran} test(s) were registered after the runner had already started and never ran. ` +
      "Move them above the `for (const item of tests)` loop."
  );
  process.exit(1);
}

dbModule.db.close();

if (existsSync(testDbPath)) {
  unlinkSync(testDbPath);
}

/*
 * The backups directory goes too.
 *
 * Every run made one, named after the clock, and only the database file was ever removed --
 * so a machine that had run this suite a few hundred times was carrying a few hundred of
 * these. Found at 603 of them and 2.9GB in the system temp directory, which is also what had
 * started making later runs slow enough to trip a two-minute timeout.
 */
if (existsSync(testBackupDir)) {
  rmSync(testBackupDir, { recursive: true, force: true });
}

if (failed > 0) {
  console.error(`${failed} QA test(s) failed.`);
  process.exit(1);
}

console.log(`${ran} QA tests passed.`);
