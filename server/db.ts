import { AsyncLocalStorage } from "node:async_hooks";
import { createHash, randomUUID } from "node:crypto";
import { SCHEMA_SQL } from "./schema.ts";
import {
  DEFAULT_CATEGORY_TYPES,
  DEFAULTS_ADDED_AFTER_LEDGER,
  SELF_TRANSFER_SUBCATEGORY_ID,
  WEEK_START,
  CURRENCY,
} from "../shared/finance.ts";
import { logoForName } from "../shared/category-icons.ts";

/**
 * Where the database is.
 *
 * `DATABASE_URL` is a hosted Postgres -- Supabase in production, and whatever a developer points
 * it at otherwise. Without it the application runs Postgres in process, which is the same engine
 * rather than a different one that behaves like it on a good day. One schema file serves both.
 */
const connectionString = process.env.DATABASE_URL?.trim();
export const isHostedDatabase = Boolean(connectionString);

/**
 * A second credential, used only to change the schema.
 *
 * Optional. Set it when DATABASE_URL names a role that row-level security applies to, because
 * such a role is deliberately not allowed to alter the tables whose policies protect it. Unset,
 * schema work goes through the ordinary connection, which is correct when that connection is
 * already an owner.
 */
const adminConnectionString = process.env.DATABASE_ADMIN_URL?.trim();

/** Where an in-process database keeps its files. Unset means memory, which is what tests want. */
const localDataDir = process.env.FINANCE_DATA_DIR?.trim();

export type Row = Record<string, unknown>;

export type Statement = {
  all: (...params: unknown[]) => Promise<Row[]>;
  get: (...params: unknown[]) => Promise<Row | undefined>;
  run: (...params: unknown[]) => Promise<{ changes: number | bigint }>;
};

export type Adapter = {
  readonly dialect: "postgres";
  /** Whether the database is across a network, which decides what it can be asked to do. */
  readonly hosted: boolean;
  prepare: (sql: string) => Statement;
  exec: (sql: string) => Promise<void>;
  /**
   * Runs `fn` with every statement on a connection that is allowed to change the schema.
   *
   * The role the application serves requests as cannot create or alter a table, on purpose: it
   * is the role row-level security applies to, and a role that can rewrite the tables can
   * rewrite the policies on them. Schema work therefore needs a different credential, named by
   * DATABASE_ADMIN_URL. Without one this is a pass-through, which is what a single-credential
   * installation and every in-process database want.
   */
  asAdmin: <T>(fn: () => T | Promise<T>) => Promise<T>;
  /**
   * Runs `fn` with every statement inside one transaction.
   *
   * The adapter owns this rather than the caller sending BEGIN and COMMIT, because a pooled
   * connection hands out a different socket per statement: a BEGIN sent on one and a COMMIT on
   * another are two unrelated events, and the work in between commits itself.
   */
  transaction: <T>(fn: () => T | Promise<T>) => Promise<T>;
  close: () => Promise<void>;
};

type Driver = {
  query: (sql: string, params: unknown[]) => Promise<{ rows: Row[]; rowCount: number }>;
  exec: (sql: string) => Promise<void>;
  reserve: () => Promise<{
    query: (sql: string, params: unknown[]) => Promise<{ rows: Row[]; rowCount: number }>;
    release: () => void;
  }>;
  close: () => Promise<void>;
};

/**
 * The hosted driver: a pooled `pg` client.
 *
 * A transaction reserves one connection for its whole life, because the statements in a
 * transaction have to reach the same backend to be in it at all.
 */
async function postgresDriver(url: string): Promise<Driver> {
  const { default: pg } = await import("pg");
  // Paise are BIGINT, and SUM over BIGINT is NUMERIC. Both arrive as strings by default, which
  // turns every amount into text and every total into concatenation -- measured: a net-worth
  // snapshot arrived as "010000000-110000050000000-...". They are integer paise and fit in a
  // double long before they fit in a rupee.
  pg.types.setTypeParser(20, (value: string) => Number(value));
  pg.types.setTypeParser(1700, (value: string) => Number(value));
  const pool = new pg.Pool({
    connectionString: url,
    // Serverless means many short-lived instances, each of which would otherwise hold connections
    // a hosted Postgres counts against one small limit.
    max: Number(process.env.DATABASE_POOL_MAX ?? 3),
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 15_000,
  });
  return {
    query: async (sql, params) => {
      const result = await pool.query(sql, params as never[]);
      return { rows: result.rows as Row[], rowCount: result.rowCount ?? 0 };
    },
    exec: async (sql) => {
      await pool.query(sql);
    },
    reserve: async () => {
      const client = await pool.connect();
      return {
        query: async (sql, params) => {
          const result = await client.query(sql, params as never[]);
          return { rows: result.rows as Row[], rowCount: result.rowCount ?? 0 };
        },
        release: () => client.release(),
      };
    },
    close: () => pool.end(),
  };
}

// A bundler resolves `await import("literal")` at build time, so naming the package here put the
// whole WebAssembly engine -- a devDependency, several megabytes of it -- inside the production
// function that never runs this branch. Going through a variable keeps it a runtime import.
const PGLITE_PACKAGE = "@electric-sql/pglite";

/** The in-process driver: Postgres compiled to WebAssembly, with the citext the schema needs. */
async function pgliteDriver(): Promise<Driver> {
  const { PGlite } = (await import(PGLITE_PACKAGE)) as typeof import("@electric-sql/pglite");
  const { citext } = (await import(`${PGLITE_PACKAGE}/contrib/citext`)) as typeof import(
    "@electric-sql/pglite/contrib/citext"
  );
  // One options object, not (dataDir, options): the two-argument form drops the extensions when
  // the directory is undefined, and the schema's citext columns then fail to create.
  const instance = await new PGlite({
    ...(localDataDir ? { dataDir: localDataDir } : {}),
    extensions: { citext },
  });
  // The same two types, for the same reason: NUMERIC and BIGINT are money here, not text.
  const parsers = { 20: Number, 1700: Number };
  const query = async (sql: string, params: unknown[]) => {
    const result = await instance.query(sql, params as never[], { parsers });
    return { rows: (result.rows ?? []) as Row[], rowCount: result.affectedRows ?? 0 };
  };
  // One process, one database: a reservation is the same instance, so a transaction's statements
  // are already on the only connection there is.
  return {
    query,
    exec: (sql) => instance.exec(sql).then(() => undefined),
    reserve: async () => ({ query, release: () => undefined }),
    close: () => instance.close(),
  };
}

// Refusing beats starting. A serverless instance has no disk to keep a database on, so the
// in-process engine would be a new empty database on every invocation: the application would show
// no accounts, accept a transaction, and lose it. DATABASE_URL was set for Production only, which
// is exactly how a Preview deployment would have behaved this way.
if (!connectionString && process.env.VERCEL) {
  throw new Error(
    "DATABASE_URL is not set, and this is a hosted runtime with no disk to keep a database on. " +
      "The in-process engine would start empty on every request and discard anything written to " +
      "it. Set DATABASE_URL for this environment -- Production, Preview and Development each need " +
      "their own -- and redeploy.",
  );
}

const driver: Driver = connectionString
  ? await postgresDriver(connectionString)
  : await pgliteDriver();

/**
 * Tells the database who this transaction is for.
 *
 * Row-level security has no other way to know. The value is read back by every policy as
 * `current_setting('app.user_id', true)`, and it is set LOCAL so it dies with the transaction --
 * which matters because these connections are pooled and the next request to borrow this one
 * must not inherit the last one's identity.
 *
 * Sent as a parameter rather than interpolated. A user id is a uuid the application generated,
 * so there is nothing to escape today, but a SET built by string concatenation is the shape of
 * the problem regardless of today's data.
 *
 * No person in scope means none is declared, and the policies then match nothing. That is the
 * correct answer for the sign-in handshake, which runs before anybody is known and reaches only
 * the two tables whose policies allow it.
 */
async function declareIdentity(client: ReservedConnection): Promise<void> {
  const person = requestUser.getStore()?.id;
  if (!person) return;
  await client.query("SELECT set_config('app.user_id', $1, true)", [person]);
}

/** The admin connection, built on demand and closed again: it is used once, at boot. */
async function adminDriver(): Promise<Driver> {
  if (!adminConnectionString) throw new Error("No DATABASE_ADMIN_URL to connect with.");
  return postgresDriver(adminConnectionString);
}

/** Connections a BEGIN has been sent on and not yet ended: the only ones a savepoint can go on. */
const inTransaction = new WeakSet<ReservedConnection>();

function postgresAdapter(): Adapter {
  // While a transaction is open every statement goes through its reserved connection. Anything
  // still using the pool would run outside the transaction and commit on its own.
  let reserved: ReservedConnection | undefined;
  /* The request's own connection first, then one reserved by an explicit transaction, then the
     pool. Under row-level security the first of those is the only one that knows who is asking,
     so a statement that fell through to the pool by accident would see nothing rather than see
     too much -- which is the right way round for this to fail. */
  const connection = () => requestUser.getStore()?.conn ?? reserved;
  const run = async (sql: string, params: unknown[]) => {
    try {
      const open = connection();
      return await (open ? open.query(sql, params) : driver.query(sql, params));
    } catch (error) {
      // The driver reports the parameter number and nothing about the statement, which is of no
      // use at all when 126 of them are in play. Naming it is how every dialect difference in this
      // move was found; it stays for the next one.
      const detail = error instanceof Error ? error.message : String(error);
      throw new Error(`${detail}\n  statement: ${sql.replace(/\s+/g, " ").slice(0, 400)}\n  params: ${JSON.stringify(params).slice(0, 200)}`);
    }
  };
  // One reserved connection at a time, so two transactions never interleave on it.
  let queue: Promise<unknown> = Promise.resolve();
  // Names for savepoints; unique within a process, which is all a name has to be.
  let savepoints = 0;

  return {
    dialect: "postgres",
    hosted: isHostedDatabase,
    prepare: (sql) => {
      const text = translate(sql);
      return {
        all: async (...params) => (await run(text, params)).rows,
        get: async (...params) => (await run(text, params)).rows[0] ?? undefined,
        run: async (...params) => ({ changes: (await run(text, params)).rowCount }),
      };
    },
    exec: async (sql) => {
      const open = connection();
      if (open) {
        for (const statement of splitStatements(sql)) await open.query(statement, []);
        return;
      }
      await driver.exec(sql);
    },
    asAdmin: async (fn) => {
      /* Parks an admin connection where every statement in `fn` will find it, the same slot a
         transaction uses, then puts the ordinary one back. Nothing nests: schema work happens
         once at boot, before any request exists. */
      if (!adminConnectionString || connection()) return fn();
      const admin = await adminDriver();
      const client = await admin.reserve();
      const previous = reserved;
      reserved = client;
      try {
        return await fn();
      } finally {
        reserved = previous;
        client.release();
        await admin.close();
      }
    },
    transaction: async (fn) => {
      /*
       * Inside a transaction already, an inner one is a savepoint: it joins the outer one rather
       * than committing it early, and if it fails it takes back only its own work. Without that,
       * one failed statement in Postgres poisons the whole outer transaction -- everything after
       * it is refused, and the COMMIT at the end quietly becomes a ROLLBACK. Bulk delete hit
       * exactly that: one row's error, then "deleted 30" for a request that deleted nothing.
       *
       * A parked connection that is not yet in a transaction -- the admin one, during start-up --
       * gets a real one. It used to run the body bare, which made start-up's "transaction-scoped"
       * advisory lock last exactly one statement: every instance booting after a schema change
       * applied the schema at once, and they failed on each other's half-made objects.
       */
      const open = connection();
      if (open && !inTransaction.has(open)) {
        await open.query("BEGIN", []);
        inTransaction.add(open);
        try {
          const result = await fn();
          await open.query("COMMIT", []);
          return result;
        } catch (error) {
          try {
            await open.query("ROLLBACK", []);
          } catch {
            /* the error the body threw is the one worth reporting */
          }
          throw error;
        } finally {
          inTransaction.delete(open);
        }
      }
      if (open) {
        const name = `sp_${(savepoints += 1)}`;
        await open.query(`SAVEPOINT ${name}`, []);
        try {
          const result = await fn();
          await open.query(`RELEASE SAVEPOINT ${name}`, []);
          return result;
        } catch (error) {
          try {
            await open.query(`ROLLBACK TO SAVEPOINT ${name}`, []);
            await open.query(`RELEASE SAVEPOINT ${name}`, []);
          } catch {
            /* the error the body threw is the one worth reporting */
          }
          throw error;
        }
      }
      const mine = queue.then(async () => {
        const client = await driver.reserve();
        reserved = client;
        try {
          await client.query("BEGIN", []);
          inTransaction.add(client);
          await declareIdentity(client);
          const result = await fn();
          await client.query("COMMIT", []);
          return result;
        } catch (error) {
          try {
            await client.query("ROLLBACK", []);
          } catch {
            /* the error the body threw is the one worth reporting */
          }
          throw error;
        } finally {
          inTransaction.delete(client);
          reserved = undefined;
          client.release();
        }
      });
      // The queue carries the turn, not the result, so one failure does not stop the next.
      queue = mine.catch(() => undefined);
      return mine;
    },
    close: () => driver.close(),
  };
}

/**
 * Splits a SQL script into its statements, aware of strings and comments -- a `;` inside either is
 * not the end of anything, and the schema has both.
 */
function splitStatements(sql: string): string[] {
  const statements: string[] = [];
  let current = "";
  for (let i = 0; i < sql.length; i += 1) {
    const c = sql[i];
    if (c === "'" || c === '"') {
      const quote = c;
      current += c;
      i += 1;
      while (i < sql.length) {
        current += sql[i];
        if (sql[i] === quote) break;
        i += 1;
      }
      continue;
    }
    // A dollar-quoted body ($$ ... $$ or $tag$ ... $tag$) is one string to the splitter: the
    // policy block at the end of the schema is a DO block full of semicolons.
    const tag = c === "$" ? /^\$(?:[A-Za-z_][A-Za-z0-9_]*)?\$/.exec(sql.slice(i, i + 64))?.[0] : undefined;
    if (tag) {
      const close = sql.indexOf(tag, i + tag.length);
      const end = close === -1 ? sql.length : close + tag.length;
      current += sql.slice(i, end);
      i = end - 1;
      continue;
    }
    if (c === "-" && sql[i + 1] === "-") {
      while (i < sql.length && sql[i] !== "\n") { current += sql[i]; i += 1; }
      current += "\n";
      continue;
    }
    if (c === ";") {
      if (current.trim()) statements.push(current.trim());
      current = "";
      continue;
    }
    current += c;
  }
  if (current.trim()) statements.push(current.trim());
  return statements;
}

/**
 * The one place a statement is adjusted for the engine underneath.
 *
 * Five forms, counted from the application rather than guessed at: SQLite's `?` placeholders, its
 * `INSERT OR IGNORE`, and nothing else. Everything the application writes is already standard SQL,
 * which is what portable-5 measured when it proved all 126 statements parse as Postgres.
 */
function translate(sql: string): string {
  let out = sql.replace(/\bINSERT\s+OR\s+IGNORE\s+INTO\b/gi, "INSERT INTO");
  const needsOnConflict = out !== sql;

  // `?` becomes $1, $2 … but only outside string literals, where a question mark is just text.
  let index = 0;
  let positional = "";
  for (let i = 0; i < out.length; i += 1) {
    const c = out[i];
    if (c === "'") {
      positional += c;
      i += 1;
      while (i < out.length) { positional += out[i]; if (out[i] === "'") break; i += 1; }
      continue;
    }
    positional += c === "?" ? `$${(index += 1)}` : c;
  }
  out = positional;

  if (needsOnConflict && !/ON\s+CONFLICT/i.test(out)) {
    out = `${out.replace(/;\s*$/, "")} ON CONFLICT DO NOTHING`;
  }
  return out;
}

export const db: Adapter = postgresAdapter();



/**
 * Brings the database up to the shape the application needs, and seeds what it must contain.
 *
 * No migration chain. The twenty steps `server/db.ts` used to run existed to carry a SQLite file
 * written by an older release forward; a hosted Postgres starts empty, so it gets the finished
 * schema in one piece. Every statement is IF NOT EXISTS, so running this on every cold start costs
 * a round trip and changes nothing.
 */
const SCHEMA_FINGERPRINT = createHash("sha256").update(SCHEMA_SQL).digest("hex").slice(0, 32);

/**
 * One constant, shared by every instance of this application and by nothing else.
 *
 * Advisory locks are a single global space keyed by number, so the value only has to be unlikely
 * to collide with another application's choice in the same database.
 */
const SCHEMA_LOCK_ID = 8273401556120934;

/**
 * Takes the REST endpoint's roles off these tables, on a hosted database that has them.
 *
 * Row level security already denies them every row, but it does not cover TRUNCATE: that is a
 * table privilege rather than a rule about rows, so a role holding it could still empty a table
 * that RLS says it cannot read. The grants are the platform's default, not something this
 * application asked for, and nothing here uses them -- it talks to Postgres directly.
 *
 * Written here rather than in schema.sql because the roles exist only on the hosted database, and
 * a REVOKE naming a role that does not exist is an error, not a no-op.
 */
async function revokeRestApiRoles(): Promise<void> {
  for (const role of ["anon", "authenticated"]) {
    const present = (await db
      .prepare("SELECT 1 AS yes FROM pg_roles WHERE rolname = ?")
      .get(role)) as { yes: number } | undefined;
    if (!present) continue;
    // The role name is from this fixed list, never from input.
    await db.exec(`REVOKE ALL ON ALL TABLES IN SCHEMA public FROM ${role}`);
  }
}

/** Whether the database already has this exact version of the schema. */
async function schemaIsCurrent(): Promise<boolean> {
  const table = (await db
    .prepare("SELECT to_regclass('public.schema_state') AS present")
    .get()) as { present: string | null } | undefined;
  if (!table?.present) return false;
  const row = (await db
    .prepare("SELECT fingerprint FROM schema_state WHERE id = 1")
    .get()) as { fingerprint: string } | undefined;
  return row?.fingerprint === SCHEMA_FINGERPRINT;
}

/**
 * Brings the database up to the shape the application needs, and seeds what it must contain.
 *
 * Applied once, not on every cold start. Every statement in the schema is IF NOT EXISTS, which
 * made re-running it look free; it is not. The foreign keys are DROP CONSTRAINT / ADD CONSTRAINT
 * pairs, each taking an ACCESS EXCLUSIVE lock on two tables, and a serverless platform boots many
 * instances at once. Forty-one such pairs taken in overlapping order deadlock: measured against
 * production, seven of twenty-four concurrent cold starts failed with SQLSTATE 40P01, which is
 * what the owner saw as "The application could not start" after ten minutes of the site working.
 *
 * So the usual path is one cheap query that finds the schema current and returns. When it is not,
 * a transaction-scoped advisory lock lets exactly one instance apply it while the others wait and
 * then find it done. Transaction-scoped rather than session-scoped because a transaction pooler
 * gives each statement its own backend: a session lock taken on one would be released on none.
 *
 * No migration chain. A hosted Postgres starts empty, so it gets the finished schema in one piece.
 */
/**
 * Gives one account the taxonomy and settings every account starts with.
 *
 * Seeding used to happen once, for the owner, inside initDatabase. It could not have worked for
 * anyone else: the defaults ship fixed ids, `id` was unique across the whole database, and the
 * insert was INSERT OR IGNORE -- so a second account silently received nothing and then had
 * nothing its own transactions could legally point at. The key is per person now, so this is
 * callable for anyone, and it is called wherever an account is made.
 */
export async function seedPerson(userId: string): Promise<void> {
  const seed = async () => {
    await seedTaxonomy();
    await seedSettings();
  };
  // Already that person -- a sign-up, inside its own request transaction -- stay in this scope:
  // a fresh one has no connection, so the inserts would go out on the pool, where finance_app has
  // not been told whose rows they are and row-level security refuses every one.
  if (requestUser.getStore()?.id === userId) return seed();
  await runAsUserAsync(userId, seed);
}

/**
 * Widens the two CHECK constraints that list allowed values, for a database that already exists.
 *
 * Every statement in schema.sql is IF NOT EXISTS, which is what lets it run on every cold start
 * and change nothing. The cost is that a table already there keeps the constraints it was made
 * with: adding a behaviour or a transaction kind to the schema reaches a new database and no
 * existing one, and the first row carrying the new value is rejected by a rule written before
 * the value existed.
 *
 * So these two are dropped and re-added from the schema's own text, which is both idempotent and
 * self-updating: the lists below are read out of SCHEMA_SQL rather than repeated here, so they
 * cannot drift from it. It runs inside the same transaction and lock as the schema itself.
 */
async function widenValueConstraints() {
  const constraints: Array<{ table: string; column: string; name: string }> = [
    { table: "category_types", column: "behavior", name: "category_types_behavior_check" },
    { table: "transactions", column: "kind", name: "transactions_kind_check" }
  ];
  for (const { table, column, name } of constraints) {
    const declared = new RegExp(`${column} TEXT NOT NULL CHECK \\(${column} IN \\(([^)]*)\\)\\)`).exec(SCHEMA_SQL);
    if (!declared) continue;
    const values = declared[1];
    await db.prepare(`ALTER TABLE ${table} DROP CONSTRAINT IF EXISTS ${name}`).run();
    await db.prepare(`ALTER TABLE ${table} ADD CONSTRAINT ${name} CHECK (${column} IN (${values}))`).run();
  }
}

export async function initDatabase() {
  /* All of start-up runs on the admin credential when there is one, not only the schema.

     The role that serves requests is the role the policies apply to: it may not alter the tables
     those policies sit on, and it sees one person's rows only once a request has said whose. The
     seeding below writes defaults for every account before any request exists, so as that role it
     was refused on the first insert, and the server never started -- which is what switching the
     hosted DATABASE_URL to finance_app did. */
  await db.asAdmin(startUp);
}

async function startUp() {
  if (!(await schemaIsCurrent())) {
    await db.asAdmin(async () => {
    await db.transaction(async () => {
      await db.prepare(`SELECT pg_advisory_xact_lock(${SCHEMA_LOCK_ID})`).get();
      // Another instance may have finished while this one waited for the lock.
      if (await schemaIsCurrent()) return;

      await db.exec(SCHEMA_SQL);
      await widenValueConstraints();
      if (isHostedDatabase) await revokeRestApiRoles();
      await db
        .prepare(
          `INSERT INTO schema_state (id, fingerprint, applied_at) VALUES (1, ?, ?)
           ON CONFLICT (id) DO UPDATE SET fingerprint = EXCLUDED.fingerprint, applied_at = EXCLUDED.applied_at`,
        )
        .run(SCHEMA_FINGERPRINT, new Date().toISOString().replace("T", " ").slice(0, 19));
    });
    });
  }

  // Seeding is not schema, and must not hide behind the schema's version. A newly shipped default
  // lives in the application rather than in schema.sql, so the fingerprint does not change when
  // one arrives -- guarding these behind it would mean a new default never reaching an existing
  // database. They are inserts that do nothing on conflict, taking row locks rather than the
  // ACCESS EXCLUSIVE locks that deadlocked, so running them on every start is safe.
  await ensureOwner();
  await movePerPersonSettingsToOwner();

  // Every account, not just the owner's.
  //
  // This used to be `asOwner(...)`, and it meant a default shipped in a later release reached
  // exactly one person. Everyone else is seeded once, by `seedPerson` at signup, and nothing ran
  // for them again -- so their ledger froze on the day they joined and the EMI SubType, the
  // Adjustment Type and every later default simply never existed for them. The owner was the one
  // account that could not show the bug, which is why it survived a test that only ever looked
  // at the owner.
  //
  // Safe to run for everybody on every start: `seedPerson` consults each person's own ledger, so
  // a default somebody deliberately deleted stays deleted, and the inserts underneath it do
  // nothing on conflict. It is a handful of row-locked statements per account.
  const people = (await db.prepare("SELECT id FROM users ORDER BY created_at, id").all()) as Array<{ id: string }>;
  for (const person of people) {
    await seedPerson(person.id);
  }
}


/** Settings that used to be shared and are now per person. See movePerPersonSettingsToOwner. */
const MOVED_TO_PER_PERSON = ["simple_mode", "holding_grouping", "insurance_reminder_days"] as const;

/** The whole site's count of voice transactions today. Everybody's, so no one person is shown it. */
export const VOICE_SITE_DAY = "voice_site_day";

const PER_PERSON_SETTINGS = new Set<string>([
  "profile_name",
  "profile_email",
  "profile_age",
  "card_utilization_alert_percent",
  "first_screen",
  "week_start",
  "currency",
  // A person's taxonomy is their own (D1), so the ledger of which defaults they have already
  // been given is theirs too.
  "seeded_default_taxonomy_ids",
  // Which account Add transaction opens on. An account is one person's, so this is too.
  "default_account_id",
  // The price of a gram of 24K, 22K and 18K gold, as this person last set it. Their gold, their price.
  "gold_price_24k",
  "gold_price_22k",
  "gold_price_18k",
  // "1" while a new sign-up has the welcome tour still to see. Only sign-up writes it, so accounts
  // that existed before the tour never have it and are never shown it unasked.
  "tour_pending",
  // The getting-started checklist ("1" while it shows) and the first-visit page hints ("1" while
  // they show, and the pages whose hint has been read). Set at sign-up only, like the tour.
  "checklist",
  "page_hints",
  "page_hints_seen",
  // The two emails, each "0" once switched off, and what each last sent so nothing goes twice.
  "email_monthly",
  "email_bills",
  "email_sent_monthly",
  "email_sent_bills",
  // How many transactions this person has said aloud today, as "2026-12-30:4".
  "voice_day",
  // Good news already shown, and repeating payments waved away as not being an AutoPay.
  "milestones_seen",
  "repeating_dismissed",
  // Preferences, which were missing from this list and so were written to app_settings, where
  // every account reads them: one person turning simple mode on turned it on for everybody.
  ...MOVED_TO_PER_PERSON,
]);

/**
 * There is exactly one person until sign-up exists, and on an existing database that person is
 * whoever the stored profile describes. Their id is generated once and then never changes, so
 * every row attributed to them stays attributed across restarts.
 */

/** Until a profile names them, the owner is anonymous rather than absent. */
const PLACEHOLDER_OWNER_EMAIL = "owner@localhost";

async function ensureOwner() {
  // `user_settings` only: the single `settings` table belonged to a release before Stage 2, and a
  // database that starts on Postgres has never had one.
  const profileEmail = async () => {
    const stored = (await db
      .prepare("SELECT value FROM user_settings WHERE key = 'profile_email' LIMIT 1")
      .get()) as { value: string } | undefined;
    return (stored?.value ?? "").trim();
  };

  const existing = (await db
    .prepare("SELECT id, email FROM users ORDER BY created_at, id LIMIT 1")
    .get()) as { id: string; email: string } | undefined;
  if (existing) {
    // A database created before its owner filled in a profile holds the placeholder below. Once
    // the profile names them, the owner becomes that person rather than staying anonymous.
    const email = await profileEmail();
    if (existing.email === PLACEHOLDER_OWNER_EMAIL && email) {
      (await db.prepare("UPDATE users SET email = ? WHERE id = ?").run(
        email,
        existing.id,
      ));
    }
    return existing.id;
  }

  const id = randomUUID();
  (await db.prepare("INSERT INTO users (id, email) VALUES (?, ?)").run(
    id,
    (await profileEmail()) || PLACEHOLDER_OWNER_EMAIL,
  ));
  return id;
}

/**
 * The person every query is for. Stage 3 made this the single source the whole of services.ts

 * reads -- 119 calls, most of them deep inside functions that have no idea a request exists -- so
 * that this one function could later be made to ask the request. This is that change.
 *
 * It reads an AsyncLocalStorage established once per request, rather than taking a parameter: the
 * alternative was threading the person through 182 functions.
 *
 * **Outside any request it throws.** The tempting version falls back to "the only user", and that
 * default is a hole: any path that forgets to establish a session would read the owner's money
 * instead of failing. The two callers that legitimately have no request -- the migrations at
 * start-up and the account command -- say so by calling `asOwner`, which is a named act somebody
 * can grep for rather than a silence.
 */
type ReservedConnection = Awaited<ReturnType<Driver["reserve"]>>;

/**
 * What one request carries: who it is for, and the connection its statements are running on.
 *
 * The connection lives here rather than in a module variable because row-level security needs
 * every statement of a request to reach the same backend -- that is the only place the identity
 * it filters by has been declared. A module variable would be shared by whatever requests happen
 * to overlap, which is the one way this could go wrong without looking wrong.
 */
const requestUser = new AsyncLocalStorage<{ id?: string; conn?: ReservedConnection }>();

export function currentUserId(): string {
  const person = requestUser.getStore();
  if (!person?.id) {
    throw new Error(
      "No user in scope. Every request must run inside forUser(); start-up and the account command use asOwner().",
    );
  }
  return person.id;
}

/**
 * Opens an empty scope for one request and keeps it open for everything the request goes on to do.
 *
 * The scope is opened with `run`, not `enterWith`, and the callback it is given is the rest of the
 * request. `enterWith` was the earlier answer to "the handler comes after the hook returns", but it
 * only changes the *current* async resource: Fastify resumes a request from a context captured
 * before the hook ran, so the person set that way was gone by the time the handler asked for it --
 * every signed-in request answered 500 with "No user in scope".
 *
 * What survives from that reasoning is the shape: the store is a mutable holder, entered empty
 * before anyone is known, so `forUser` can fill it in later without needing to own the stack.
 */
export function beginRequestScope<T>(fn: () => T): T {
  return requestUser.run({}, fn);
}

/**
 * Makes everything in this request run as the given person.
 *
 * Inside a scope this fills in the holder, so the identity reaches the handler and everything it
 * awaits. Outside one -- a caller that owns its own stack and never opened a scope -- it falls
 * back to entering the current context, which is correct there because there is nothing to resume.
 */
export function forUser(userId: string): void {
  const store = requestUser.getStore();
  if (store) {
    store.id = userId;
    return;
  }
  requestUser.enterWith({ id: userId });
}

/**
 * Opens the transaction a signed-in request runs inside, and declares who it is for.
 *
 * Row-level security filters by a setting that only exists for the life of a transaction, so
 * without one the database cannot tell these three people apart and the policies match nothing.
 * Every statement after this reaches the same backend, through the connection parked in the
 * request's scope.
 *
 * In-process Postgres has no pooling to defeat and no role that is subject to policies, so this
 * does nothing there: a reservation per request would serialise the test suite for no benefit.
 *
 * Failing to open one is not fatal. The request proceeds on the pool, where -- once the
 * application connects as a role that does not bypass row security -- it will read nothing and
 * the person sees an empty page rather than somebody else's money. Loud in the log, harmless in
 * the data.
 */
export async function beginRequestTransaction(): Promise<void> {
  /* In process, a reservation is the same single connection, so two overlapping requests would
     interleave their BEGIN and COMMIT on it. Hosted, each reservation is its own backend. The
     switch lets the suite exercise this path against the in-process engine, which is real
     Postgres and so proves everything except the pooling. */
  if (!isHostedDatabase && process.env.FINANCE_REQUEST_TX !== "1") return;
  const store = requestUser.getStore();
  if (!store?.id || store.conn) return;
  try {
    const client = await driver.reserve();
    try {
      await client.query("BEGIN", []);
      inTransaction.add(client);
      await client.query("SELECT set_config('app.user_id', $1, true)", [store.id]);
      store.conn = client;
    } catch (error) {
      client.release();
      throw error;
    }
  } catch (error) {
    console.error("Could not open a request transaction; this request will see no rows.", error);
  }
}

/**
 * Closes it, and puts the connection back.
 *
 * Called from a response hook, so it runs whether the handler returned, threw, or the client
 * hung up. A connection that is not released is the one failure here that compounds: the pool
 * is three wide, and three leaked connections is an application that has stopped answering. So
 * the release is in a finally and happens even if the COMMIT itself fails.
 */
export async function endRequestTransaction(commit: boolean): Promise<void> {
  const store = requestUser.getStore();
  const client = store?.conn;
  if (!client) return;
  store.conn = undefined;
  inTransaction.delete(client);
  try {
    await client.query(commit ? "COMMIT" : "ROLLBACK", []);
  } catch (error) {
    console.error(`Could not ${commit ? "commit" : "roll back"} a request transaction.`, error);
  } finally {
    client.release();
  }
}

/** The callback form, for a caller that owns its own stack. */
export function runAsUser<T>(userId: string, fn: () => T): T {
  return requestUser.run({ id: userId }, fn);
}

/** The same, for work that has to be awaited inside the scope rather than after it. */
export function runAsUserAsync<T>(userId: string, fn: () => Promise<T>): Promise<T> {
  return requestUser.run({ id: userId }, fn);
}

/**
 * For the two places with no request: the migrations that run at start-up, and the account
 * command. Both legitimately act as the single owner of an installation that has one.
 */
export async function asOwner<T>(fn: () => T | Promise<T>): Promise<T> {
  return requestUser.run({ id: await ownerId() }, fn);
}

/** Whether a person is in scope, for the few places that have to ask rather than assume. */
export function hasCurrentUser(): boolean {
  // A scope is opened before anyone is known, so the holder existing is not the same as a person
  // being in it.
  return requestUser.getStore()?.id !== undefined;
}

/**
 * The owner of this installation: the first account by `created_at`.
 *
 * One definition, read from here by everything that needs it. `asOwner` picks the same row by the
 * same order, so "the owner" cannot come to mean two different people depending on which function
 * was asked -- which is exactly how the second account would quietly gain the first one's rights.
 */
export async function ownerId(): Promise<string> {
  const row = (await db
    .prepare("SELECT id FROM users ORDER BY created_at, id LIMIT 1")
    .get()) as { id: string } | undefined;
  if (!row) {
    throw new Error(
      "No user exists: initDatabase must run before any row is written.",
    );
  }
  return row.id;
}

/** Whether the person in scope owns this installation. Throws outside a request, like the rest. */
export async function currentUserIsOwner(): Promise<boolean> {
  return currentUserId() === (await ownerId());
}

/** Keeps the owner's identity in step with the profile they edit. */
export async function setOwnerEmail(email: string) {
  const trimmed = email.trim();
  if (!trimmed) {
    return;
  }
  (await db.prepare("UPDATE users SET email = ? WHERE id = ?").run(
    trimmed,
    currentUserId(),
  ));
}


const SEEDED_DEFAULTS_SETTING = "seeded_default_taxonomy_ids";

/** In the same ledger as the defaults: this person's Types and SubTypes have had their new logos. */
const LOGOS_GIVEN = "logos-2027-01";

/** What the form for a new Type or SubType started with before logos, so what one nobody had picked for still has. */
const UNPICKED_ICON = "shopping-basket";
const UNPICKED_COLOR = "#16a34a";

/**
 * Gives the Types and SubTypes somebody already has the logos a new account starts with.
 *
 * Once per person, which is what the ledger is for: from now on a logo can be changed, and the
 * next start must not change it back. Until now one could not, so every default here still wears
 * what it shipped with. One the person made keeps whatever they picked; only where it was left
 * with its Type's picture, or the form's first one, does its name choose.
 */
async function giveLogos(owner: string) {
  type Row = { id: string; type_id?: string; name: string; icon: string; color: string; is_system: number };
  const types = (await db
    .prepare("SELECT id, name, icon, color, is_system FROM category_types WHERE user_id = ?")
    .all(owner)) as Row[];
  const subcategories = (await db
    .prepare("SELECT id, type_id, name, icon, color, is_system FROM subcategories WHERE user_id = ?")
    .all(owner)) as Row[];

  const shipped = new Map<string, { icon: string; color: string }>(
    DEFAULT_CATEGORY_TYPES.flatMap((type) => [type, ...type.subcategories]).map((item) => [item.id, item])
  );
  const parents = new Map(types.map((type) => [type.id, type]));
  const logoFor = (row: Row) => {
    if (row.is_system) return shipped.get(row.id);
    const parent = row.type_id ? parents.get(row.type_id) : undefined;
    const suits = row.icon === UNPICKED_ICON || row.icon === parent?.icon ? logoForName(row.name) : null;
    return suits && { icon: suits.icon, color: [UNPICKED_COLOR, parent?.color].includes(row.color) ? suits.color : row.color };
  };

  // SubTypes first: their Types' old pictures say which were never picked, should this stop half way.
  for (const [table, rows] of [["subcategories", subcategories], ["category_types", types]] as const) {
    const changes = rows.flatMap((row) => {
      const logo = logoFor(row);
      return logo && (logo.icon !== row.icon || logo.color !== row.color) ? [[row.id, logo.icon, logo.color]] : [];
    });
    if (changes.length === 0) continue;
    await db
      .prepare(
        `UPDATE ${table} SET icon = given.icon, color = given.color
         FROM (VALUES ${changes.map(() => "(?, ?, ?)").join(", ")}) AS given (id, icon, color)
         WHERE ${table}.id = given.id AND ${table}.user_id = ?`
      )
      .run(...changes.flat(), owner);
  }
}

/**
 * Inserts each shipped default Type/SubType exactly once per person. The ids already delivered
 * are recorded against that person, so a default they delete stays deleted after a restart, while
 * a default added in a later release still reaches existing databases.
 */
async function seedTaxonomy() {
  const owner = currentUserId();
  const insertType = db.prepare(`
    INSERT OR IGNORE INTO category_types
      (id, user_id, name, behavior, icon, color, is_system, is_locked, sort_order)
    VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)
  `);
  const insertSubcategory = db.prepare(`
    INSERT OR IGNORE INTO subcategories
      (id, user_id, type_id, name, icon, color, is_system, is_locked, sort_order)
    VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)
  `);
  const typeExists = db.prepare(
    "SELECT 1 FROM category_types WHERE id = ? AND user_id = ?",
  );
  const sameNameExists = db.prepare(
    "SELECT 1 FROM subcategories WHERE user_id = ? AND type_id = ? AND LOWER(name) = LOWER(?)",
  );

  const recorded = await getSetting(SEEDED_DEFAULTS_SETTING);
  let seeded: Set<string>;
  if (recorded !== undefined) {
    seeded = new Set(JSON.parse(recorded) as string[]);
  } else {
    const hasTaxonomy =
      (
        (await db
          .prepare(
            "SELECT COUNT(*) AS count FROM category_types WHERE user_id = ?",
          )
          .get(owner)) as { count: number }
      ).count > 0;
    // Before this ledger existed every original default was inserted on each boot, so an
    // original default missing from an existing database is one the user deleted.
    seeded = new Set(
      hasTaxonomy
        ? DEFAULT_CATEGORY_TYPES.flatMap((type) => [
            type.id,
            ...type.subcategories.map((sub) => sub.id),
          ]).filter((id) => !DEFAULTS_ADDED_AFTER_LEDGER.has(id))
        : [],
    );
  }

  if (!seeded.has(LOGOS_GIVEN)) {
    await giveLogos(owner);
    seeded.add(LOGOS_GIVEN);
  }

  // for…of, not forEach: forEach discards the promise each callback returns, so every insert below
  // was fired and forgotten -- seeding raced itself, the settings row was written before the rows
  // it describes existed, and the transaction holding them could not commit because its own
  // statements were still in flight.
  let typeIndex = -1;
  for (const type of DEFAULT_CATEGORY_TYPES) {
    typeIndex += 1;
    if (!seeded.has(type.id)) {
      await insertType.run(
        type.id,
        owner,
        type.name,
        type.behavior,
        type.icon,
        type.color,
        // Card payments and refunds are wired into the app's logic, so their Types can't be deleted.
        type.id === "type_card_payment" || type.id === "type_refund" ? 1 : 0,
        typeIndex + 1,
      );
      seeded.add(type.id);
    }

    let subIndex = -1;
    for (const subcategory of type.subcategories) {
      subIndex += 1;
      if (seeded.has(subcategory.id)) {
        continue;
      }
      // A default SubType can only be added under a parent Type the user still has.
      if (!(await typeExists.get(type.id, owner))) {
        continue;
      }
      // Someone who already made one by that name keeps theirs, and gets no second one beside it.
      if (await sameNameExists.get(owner, type.id, subcategory.name)) {
        seeded.add(subcategory.id);
        continue;
      }
      await insertSubcategory.run(
        subcategory.id,
        owner,
        type.id,
        subcategory.name,
        subcategory.icon,
        subcategory.color,
        subcategory.id === SELF_TRANSFER_SUBCATEGORY_ID ? 1 : 0,
        subIndex + 1,
      );
      seeded.add(subcategory.id);
    }
  }

  await setSetting(SEEDED_DEFAULTS_SETTING, JSON.stringify([...seeded].sort()));
}


async function getSetting(key: string) {
  const row = (
    PER_PERSON_SETTINGS.has(key)
      ? (await db
          .prepare(
            "SELECT value FROM user_settings WHERE user_id = ? AND key = ?",
          )
          .get(currentUserId(), key))
      : (await db.prepare("SELECT value FROM app_settings WHERE key = ?").get(key))
  ) as { value: string } | undefined;
  return row?.value;
}

async function setSetting(key: string, value: string) {
  if (PER_PERSON_SETTINGS.has(key)) {
    (await db.prepare(
      `INSERT INTO user_settings (user_id, key, value)
       VALUES (?, ?, ?)
       ON CONFLICT(user_id, key) DO UPDATE SET value = excluded.value`,
    ).run(currentUserId(), key, value));
    return;
  }
  (await db.prepare(
    `INSERT INTO app_settings (key, value)
     VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
  ).run(key, value));
}

/**
 * Moves preferences out of the shared table, to the owner.
 *
 * Until these keys were per person, setting one wrote app_settings, and getSettings reads that
 * table for everyone. Left there, the old value would go on leaking -- and worse, getSettings
 * merges the two tables with "the later row wins" over an ORDER BY that does not order ties, so
 * a key present in both would resolve to whichever Postgres returned last.
 *
 * Who set a shared value is not recorded, so it goes to the owner: before there was a second
 * account it can only have been them, and the owner is who this codebase already resolves
 * "nobody in particular" to. Safe on every start -- once moved there is nothing left to move.
 */
export async function movePerPersonSettingsToOwner() {
  const owner = await ownerId();
  const keys = [...MOVED_TO_PER_PERSON];
  const marks = keys.map(() => "?").join(", ");
  await db
    .prepare(
      `INSERT INTO user_settings (user_id, key, value)
       SELECT ?, key, value FROM app_settings WHERE key IN (${marks})
       ON CONFLICT(user_id, key) DO NOTHING`,
    )
    .run(owner, ...keys);
  await db.prepare(`DELETE FROM app_settings WHERE key IN (${marks})`).run(...keys);
}

/** The split in D2, as one list the server can ask about rather than two tables to remember. */

export function isPerPersonSetting(key: string) {
  return PER_PERSON_SETTINGS.has(key);
}


async function seedSettings() {
  const owner = currentUserId();
  const insert = db.prepare(`
    INSERT OR IGNORE INTO user_settings (user_id, key, value)
    VALUES (?, ?, ?)
  `);
  const seed = async (key: string, value: string) => insert.run(owner, key, value);

  await seed("currency", CURRENCY);
  await seed("week_start", WEEK_START);
  await seed("first_screen", "overview");
  await seed("card_utilization_alert_percent", "30");
  await seed("profile_name", "");
  await seed("profile_email", "");
  await seed("profile_age", "");
}

/**
 * Runs `fn` between BEGIN and COMMIT, rolling back if it throws.
 *
 * Awaits each step now that statements cross a wire. The await on `fn()` is the one that matters:
 * without it the COMMIT would be sent while the body's own statements were still in flight, and
 * the rollback on failure would arrive after the thing it was meant to undo had already committed.
 */

/** Runs `fn` between BEGIN and COMMIT, rolling back if it throws. */
export async function transaction<T>(fn: () => T | Promise<T>): Promise<T> {
  return db.transaction(fn);
}

export function asRecord<T>(row: unknown): T {
  return row as T;
}

export function asRecords<T>(rows: unknown[]): T[] {
  return rows as T[];
}

