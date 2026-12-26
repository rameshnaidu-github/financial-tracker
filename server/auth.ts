import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const scrypt = promisify(scryptCallback) as (
  password: string,
  salt: Buffer,
  keylen: number,
  options: { N: number; r: number; p: number; maxmem: number }
) => Promise<Buffer>;

/**
 * scrypt's cost. 2^17 is the parameter Node's own documentation suggests for interactive logins;
 * it takes a few hundred milliseconds here, which is unnoticeable once per sign-in and expensive
 * enough to make guessing at a stolen hash impractical.
 */
const COST = 2 ** 17;
const BLOCK_SIZE = 8;
const PARALLELISM = 1;
const KEY_LENGTH = 64;
const SALT_LENGTH = 16;

/**
 * scrypt needs roughly 128 * N * r bytes, which at this cost is about 134MB -- well past Node's
 * 32MB default, and without raising it the call fails rather than running cheaply. The headroom
 * is what the algorithm asks for plus a margin, not a number picked to be large.
 */
const options = (cost: number) => ({
  N: cost,
  r: BLOCK_SIZE,
  p: PARALLELISM,
  maxmem: 256 * cost * BLOCK_SIZE
});

/** The shape stored in the database. Reading it back out tells an attacker nothing useful. */
const FORMAT = "scrypt";

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(SALT_LENGTH);
  const key = await scrypt(password, salt, KEY_LENGTH, options(COST));
  return [FORMAT, COST, salt.toString("base64"), key.toString("base64")].join("$");
}

/**
 * Compares in constant time, and returns false rather than throwing on a stored value that is
 * malformed or in a format this build no longer understands -- a sign-in should fail closed, not
 * crash in a way that distinguishes one account from another.
 */
export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = String(stored ?? "").split("$");
  if (parts.length !== 4 || parts[0] !== FORMAT) {
    return false;
  }
  const cost = Number(parts[1]);
  if (!Number.isInteger(cost) || cost < 2 ** 14) {
    return false;
  }
  let salt: Buffer;
  let expected: Buffer;
  try {
    salt = Buffer.from(parts[2], "base64");
    expected = Buffer.from(parts[3], "base64");
  } catch {
    return false;
  }
  if (salt.length !== SALT_LENGTH || expected.length !== KEY_LENGTH) {
    return false;
  }
  // The cost recorded with the hash, not today's: a password hashed under an older cost must
  // still verify, or raising the cost would lock everybody out.
  const actual = await scrypt(password, salt, KEY_LENGTH, options(cost));
  return timingSafeEqual(actual, expected);
}

/**
 * What a password has to be before it protects anything. Deliberately a length floor rather than a
 * character-class rule: those push people towards `Password1!` and are weaker in practice.
 */
export const MINIMUM_PASSWORD_LENGTH = 12;

export function passwordComplaint(password: string): string | null {
  if (typeof password !== "string" || password.length < MINIMUM_PASSWORD_LENGTH) {
    return `A password must be at least ${MINIMUM_PASSWORD_LENGTH} characters.`;
  }
  if (password.trim().length === 0) {
    return "A password cannot be only spaces.";
  }
  return null;
}

// ---------------------------------------------------------------------------
// Sessions
// ---------------------------------------------------------------------------

import { createHash, randomUUID } from "node:crypto";
import { beginRequestTransaction, db, forUser, seedPerson } from "./db.ts";

/** How long a browser stays signed in without signing in again. */
export const SESSION_DAYS = 30;
export const SESSION_COOKIE = "ft_session";

/**
 * The token goes to the browser; only its hash is stored. A copy of the sessions table is then
 * not a set of working sessions. SHA-256 with no salt is right here and would be wrong for a
 * password: the token is 256 bits of randomness, so there is nothing to guess at.
 */
const tokenHash = (token: string) => createHash("sha256").update(token).digest("hex");

export type Session = { token: string; expiresAt: string };

export async function startSession(userId: string): Promise<Session> {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000).toISOString();
  (await db.prepare("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)").run(
    tokenHash(token),
    userId,
    expiresAt
  ));
  return { token, expiresAt };
}

/**
 * The person this token belongs to, or undefined. An expired session is not a session: it is
 * removed rather than merely ignored, so a stale row cannot come back to life if a clock moves.
 */
export async function userForToken(
  token: string | undefined,
): Promise<{ id: string; email: string } | undefined> {
  if (!token) {
    return undefined;
  }
  const hash = tokenHash(token);
  const row = (await db
    .prepare(
      `SELECT u.id AS id, u.email AS email, s.expires_at AS expires_at
       FROM sessions s JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?`
    )
    .get(hash)) as { id: string; email: string; expires_at: string } | undefined;
  if (!row) {
    return undefined;
  }
  if (row.expires_at <= new Date().toISOString()) {
    (await db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(hash));
    return undefined;
  }
  (await db.prepare("UPDATE sessions SET last_seen_at = CURRENT_TIMESTAMP WHERE token_hash = ?").run(hash));
  return { id: row.id, email: row.email };
}

export async function endSession(token: string | undefined): Promise<void> {
  if (!token) {
    return;
  }
  (await db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(tokenHash(token)));
}

/**
 * Checks an email and password and starts a session, or returns nothing.
 *
 * It costs the same whether the account exists or not: without the second hash, how long this
 * takes would tell an attacker which email addresses have accounts here.
 */
/*
 * Ten failures in fifteen minutes locks that email until they age out.
 *
 * Counted in the database because the route's own limit is counted in memory, and on Vercel
 * every function instance keeps its own count and loses it on a cold start: ten tries became ten
 * per instance. Keyed by email, not IP, because behind Vercel's proxy the address Fastify sees is
 * not reliably the visitor's. The cost of keying by email is that someone who knows an address
 * can lock it for fifteen minutes; for an invite-only application that is the right trade.
 */
const FAILURE_LIMIT = 10;
const FAILURE_WINDOW_MS = 15 * 60 * 1000;

function signInKey(email: string) {
  return String(email ?? "").trim().toLowerCase();
}

export async function signIn(email: string, password: string): Promise<Session | undefined> {
  const key = signInKey(email);
  const since = new Date(Date.now() - FAILURE_WINDOW_MS).toISOString();
  const recent = (await db
    .prepare("SELECT COUNT(*) AS n FROM sign_in_failures WHERE email = ? AND failed_at > ?")
    .get(key, since)) as { n: number | string };
  // Checked before the hash, so a locked address costs nothing to keep knocking on.
  if (Number(recent.n) >= FAILURE_LIMIT) {
    throw Object.assign(new Error("Too many attempts for this email. Try again in 15 minutes."), {
      statusCode: 429
    });
  }

  const person = (await db
    .prepare("SELECT id, password_hash FROM users WHERE email = ?")
    .get(String(email ?? "").trim())) as { id: string; password_hash: string | null } | undefined;

  const ok = person?.password_hash
    ? await verifyPassword(String(password ?? ""), person.password_hash)
    : (await verifyPassword(String(password ?? ""), DECOY_HASH), false);
  if (!ok || !person) {
    // Rows past the window no longer count, so they go -- otherwise this table only ever grows.
    await db.prepare("DELETE FROM sign_in_failures WHERE failed_at <= ?").run(since);
    await db
      .prepare("INSERT INTO sign_in_failures (email, failed_at) VALUES (?, ?)")
      .run(key, new Date().toISOString());
    return undefined;
  }
  return startSession(person.id);
}

/**
 * A real hash of a password nobody has, so the no-such-account path does the same work as the
 * wrong-password path. Built once at start-up rather than per attempt.
 */
const DECOY_HASH = await hashPassword(randomBytes(32).toString("base64url"));

// ---------------------------------------------------------------------------
// Creating an account
// ---------------------------------------------------------------------------

/*
 * Anyone with the link may make an account. Two limits keep a script from filling the database:
 * the route allows five attempts an hour from one address, counted in memory, and this caps new
 * accounts across the whole site at twenty an hour. The cap is counted in the database, because
 * on Vercel each function instance keeps its own memory and a cold start forgets it.
 */
export const SIGN_UP_HOURLY_CAP = 20;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const refuse = (statusCode: number, message: string) => Object.assign(new Error(message), { statusCode });
const sqlTime = (ms: number) => new Date(ms).toISOString().replace("T", " ").slice(0, 19);

/**
 * Makes the account, gives it the defaults every account starts with and the name it gave, and
 * signs it in.
 *
 * Must be called inside a request scope that has nobody in it yet. Everything after the checks
 * runs in one transaction that has declared the new person, which is what lets the restricted
 * database role write their rows at all -- and what makes a failure halfway leave nothing behind.
 */
export async function signUp(input: { name?: unknown; email?: unknown; password?: unknown }): Promise<Session> {
  const name = String(input?.name ?? "").trim();
  const email = String(input?.email ?? "").trim().toLowerCase();
  const password = String(input?.password ?? "");

  if (!name) throw refuse(400, "Enter your name.");
  if (name.length > 80) throw refuse(400, "That name is longer than 80 characters.");
  if (email.length > 120 || !EMAIL_PATTERN.test(email)) throw refuse(400, "Enter a valid email address.");
  const complaint = passwordComplaint(password);
  if (complaint) throw refuse(400, complaint);

  // Bounded on both sides, so a row dated in the future cannot count against the hour.
  const now = Date.now();
  const recent = (await db
    .prepare("SELECT COUNT(*) AS n FROM users WHERE created_at > ? AND created_at <= ?")
    .get(sqlTime(now - 60 * 60 * 1000), sqlTime(now + 1000))) as { n: number | string };
  if (Number(recent.n) >= SIGN_UP_HOURLY_CAP) {
    throw refuse(429, "A lot of accounts were made in the last hour. Try again later.");
  }

  // Asked before the transaction below: once it has declared the new person, row-level security
  // shows that person only their own row, and every other account looks absent.
  if (await db.prepare("SELECT 1 AS taken FROM users WHERE email = ?").get(email)) {
    throw refuse(409, "That email already has an account. Sign in instead.");
  }

  // Hashed first: it takes a few hundred milliseconds, and the transaction should not be open for them.
  const passwordHash = await hashPassword(password);
  const id = randomUUID();
  forUser(id);
  await beginRequestTransaction();
  try {
    await db.prepare("INSERT INTO users (id, email, password_hash) VALUES (?, ?, ?)").run(id, email, passwordHash);
  } catch (error) {
    // Two sign-ups for one address at the same moment: the second loses here rather than above.
    if ((error as { code?: string }).code === "23505") throw refuse(409, "That email already has an account. Sign in instead.");
    throw error;
  }
  await seedPerson(id);
  const setProfile = db.prepare(
    `INSERT INTO user_settings (user_id, key, value) VALUES (?, ?, ?)
     ON CONFLICT(user_id, key) DO UPDATE SET value = excluded.value`
  );
  await setProfile.run(id, "profile_name", name);
  await setProfile.run(id, "profile_email", email);
  // The welcome tour waits for them; finishing or skipping it clears this.
  await setProfile.run(id, "tour_pending", "1");
  await setProfile.run(id, "checklist", "1");
  await setProfile.run(id, "page_hints", "1");
  return startSession(id);
}

// ---------------------------------------------------------------------------
// Forgotten passwords
// ---------------------------------------------------------------------------

/*
 * A reset link goes by email. The application sends through Resend's HTTP API when
 * RESEND_API_KEY and MAIL_FROM are set; without them there is no way to reach a person who
 * cannot sign in, and the sign-in page does not offer "Forgot password?" at all. For development,
 * FINANCE_MAIL_OUTBOX names a folder each message is written into instead -- never on Vercel,
 * where nobody could read it.
 */
export type MailMessage = { to: string; subject: string; text: string; html: string };

export const RESET_LINK_MINUTES = 30;
/** Emails a single address can be sent in an hour, so the form cannot be used to flood an inbox. */
export const RESET_EMAILS_PER_HOUR = 3;

function outboxDirectory(): string | undefined {
  if (process.env.VERCEL) return undefined;
  return process.env.FINANCE_MAIL_OUTBOX?.trim() || undefined;
}

function resendConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY?.trim() && process.env.MAIL_FROM?.trim());
}

/*
 * Where the link in the email points. Never taken from the request: a forged Host header would
 * otherwise have the email carry somebody's reset token to a site of the forger's choosing.
 */
export function publicAppUrl(): string | undefined {
  const configured = process.env.PUBLIC_APP_URL?.trim();
  if (configured) return configured.replace(/\/+$/, "");
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  if (vercel) return `https://${vercel}`;
  if (!process.env.VERCEL) return `http://localhost:${Number(process.env.PORT ?? 4000)}`;
  return undefined;
}

export function passwordResetAvailable(): boolean {
  return Boolean((resendConfigured() || outboxDirectory()) && publicAppUrl());
}

/** Replaceable so the tests can read what would have been sent. */
export const mailer = {
  async send(message: MailMessage): Promise<void> {
    const outbox = outboxDirectory();
    if (!resendConfigured() && outbox) {
      const { mkdir, writeFile } = await import("node:fs/promises");
      const path = await import("node:path");
      await mkdir(outbox, { recursive: true });
      await writeFile(path.join(outbox, `${Date.now()}-${randomUUID()}.json`), JSON.stringify(message, null, 2));
      return;
    }
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        authorization: `Bearer ${process.env.RESEND_API_KEY?.trim()}`,
        "content-type": "application/json"
      },
      body: JSON.stringify({
        from: process.env.MAIL_FROM?.trim(),
        to: [message.to],
        subject: message.subject,
        text: message.text,
        html: message.html
      })
    });
    if (!response.ok) throw new Error(`The email service answered ${response.status}.`);
  }
};

const isoNow = () => new Date().toISOString();

/**
 * Sends a reset link if the address has an account, and says nothing either way: whoever asks
 * learns the same thing whether or not the address is known. At most three links an hour reach
 * one address. A link already sent stays valid until it is used or runs out.
 */
export async function requestPasswordReset(input: { email?: unknown }): Promise<void> {
  if (!passwordResetAvailable()) {
    throw refuse(503, "Resetting a password by email is not set up on this site.");
  }
  const email = String(input?.email ?? "").trim().toLowerCase();
  if (email.length > 120 || !EMAIL_PATTERN.test(email)) throw refuse(400, "Enter a valid email address.");

  const person = (await db.prepare("SELECT id, email FROM users WHERE email = ?").get(email)) as
    | { id: string; email: string }
    | undefined;
  if (!person) return;

  const hourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const recent = (await db
    .prepare("SELECT COUNT(*) AS n FROM password_resets WHERE user_id = ? AND created_at > ?")
    .get(person.id, hourAgo)) as { n: number | string };
  if (Number(recent.n) >= RESET_EMAILS_PER_HOUR) return;

  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + RESET_LINK_MINUTES * 60 * 1000).toISOString();
  await db
    .prepare("INSERT INTO password_resets (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)")
    .run(tokenHash(token), person.id, isoNow(), expiresAt);

  const link = `${publicAppUrl()}/?reset=${encodeURIComponent(token)}`;
  try {
    await mailer.send({
      to: person.email,
      subject: "Reset your Financial Tracker password",
      text:
        `Somebody asked to reset the password for the Financial Tracker account under this address.\n\n` +
        `To choose a new one, open this link within ${RESET_LINK_MINUTES} minutes:\n${link}\n\n` +
        `If it was not you, ignore this email. Your password stays as it is.`,
      html:
        `<p>Somebody asked to reset the password for the Financial Tracker account under this address.</p>` +
        `<p><a href="${link}">Choose a new password</a>. The link works once, for ${RESET_LINK_MINUTES} minutes.</p>` +
        `<p>If it was not you, ignore this email. Your password stays as it is.</p>`
    });
  } catch (error) {
    // Logged, not shown: telling the asker the send failed would tell them the address is known.
    console.error("Could not send a password reset email:", (error as Error).message);
  }
}

/**
 * Spends a reset link: sets the new password, ends every session the person had (the old
 * password may be why they are here), clears the sign-in lockout on their address, and signs
 * this browser in. Each step is safe to stop after: the link is claimed first, so it cannot be
 * used twice even by two requests at once.
 */
export async function resetPassword(input: { token?: unknown; password?: unknown }): Promise<Session> {
  const token = String(input?.token ?? "");
  const password = String(input?.password ?? "");
  const complaint = passwordComplaint(password);
  if (complaint) throw refuse(400, complaint);

  const dead = refuse(400, "This reset link has expired or has already been used. Ask for a new one.");
  if (!token || token.length > 200) throw dead;
  const hash = tokenHash(token);
  const row = (await db
    .prepare("SELECT user_id, expires_at, used_at FROM password_resets WHERE token_hash = ?")
    .get(hash)) as { user_id: string; expires_at: string; used_at: string | null } | undefined;
  if (!row || row.used_at || row.expires_at <= isoNow()) throw dead;

  const passwordHash = await hashPassword(password);
  const claimed = await db
    .prepare("UPDATE password_resets SET used_at = ? WHERE token_hash = ? AND used_at IS NULL")
    .run(isoNow(), hash);
  if (Number(claimed.changes ?? 0) !== 1) throw dead;
  // Any other link still out for this person dies with this one.
  await db.prepare("UPDATE password_resets SET used_at = ? WHERE user_id = ? AND used_at IS NULL").run(isoNow(), row.user_id);

  await db.prepare("UPDATE users SET password_hash = ? WHERE id = ?").run(passwordHash, row.user_id);
  await db.prepare("DELETE FROM sessions WHERE user_id = ?").run(row.user_id);
  const person = (await db.prepare("SELECT email FROM users WHERE id = ?").get(row.user_id)) as { email: string } | undefined;
  if (person) await db.prepare("DELETE FROM sign_in_failures WHERE email = ?").run(String(person.email).toLowerCase());
  return startSession(row.user_id);
}

// ---------------------------------------------------------------------------
// Deleting your own account
// ---------------------------------------------------------------------------

/**
 * Removes the person and everything of theirs. Every table that holds a person's rows refers to
 * them with ON DELETE CASCADE, so the one delete takes the lot -- accounts, transactions, plans,
 * sessions, reset links -- in the request's transaction, all or nothing.
 *
 * Asks for the password even though they are signed in: a session left open is not enough to
 * erase somebody. The owner cannot do this here. Their account holds the installation's own
 * settings and the backups, and removing it would quietly make the next-oldest account the owner.
 */
export async function deleteOwnAccount(personId: string, input: { password?: unknown }, isOwner: boolean): Promise<void> {
  if (isOwner) {
    throw refuse(403, "This is the owner's account, which runs the site, so it cannot be deleted from here.");
  }
  const password = String(input?.password ?? "");
  const row = (await db.prepare("SELECT password_hash FROM users WHERE id = ?").get(personId)) as
    | { password_hash: string | null }
    | undefined;
  if (!row?.password_hash || !(await verifyPassword(password, row.password_hash))) {
    throw refuse(403, "That is not your password.");
  }
  await db.prepare("DELETE FROM users WHERE id = ?").run(personId);
}
