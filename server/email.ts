/**
 * The two emails that reach somebody who is not looking at the app.
 *
 *   - Last month, on the 1st: what came in and went out, what stood out, how the budgets held,
 *     with a link to the story and the full report. Sent on any of the first three days, once,
 *     so a day the job did not run is caught up rather than lost.
 *   - A bill due within three days: card payments, EMIs, AutoPay and SIPs, one email a day at
 *     most, each bill once.
 *
 * Both are on unless the person switches them off in Profile. Each email says where to do that.
 * Run once a day by the cron in vercel.json, through /api/cron/daily, and only when the site can
 * send email at all (the same RESEND_API_KEY and MAIL_FROM the password reset uses).
 *
 * The content is put together inside the person's own transaction, so row-level security sees
 * whose figures they are; it is sent after that transaction ends, and only a send that worked is
 * recorded as sent. A send that fails is tried again the next day.
 */
import { mailer, passwordResetAvailable, publicAppUrl } from "./auth.ts";
import { asRecords, db, runAsUserAsync } from "./db.ts";
import { localIsoDate, readPersonSetting, writePersonSetting } from "./engagement.ts";
import { getUpcomingPayments } from "./services.ts";
import { addMonths, getMonthlyStatement } from "./statement.ts";

type Outgoing = { to: string; subject: string; text: string; html: string; record: () => Promise<void> };

export type DailyEmailResult = { available: boolean; people: number; sent: number; failed: number };

const escapeHtml = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function rupees(paise: number) {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(
    Math.round(paise / 100)
  );
}

function monthName(month: string) {
  const [year, index] = month.split("-").map(Number);
  return new Date(year, index - 1, 1).toLocaleDateString("en-IN", { month: "long", year: "numeric" });
}

function shortDate(iso: string) {
  const [year, month, day] = iso.split("-").map(Number);
  return new Date(year, month - 1, day).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });
}

/** The site's own colours and type, kept to what an email client draws: a table and inline styles. */
function frame(title: string, body: string, footer: string) {
  return (
    `<!doctype html><html><body style="margin:0;background:#f7f7f3;font-family:-apple-system,Segoe UI,Roboto,sans-serif;color:#191b19">` +
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f7f7f3;padding:24px 12px">` +
    `<tr><td align="center"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid #e6e5df;border-radius:14px">` +
    `<tr><td style="padding:24px 28px 8px"><p style="margin:0;font-size:13px;color:#5d605b">Financial Tracker</p>` +
    `<h1 style="margin:6px 0 0;font-size:22px;font-weight:600;line-height:1.3">${title}</h1></td></tr>` +
    `<tr><td style="padding:8px 28px 24px;font-size:15px;line-height:1.55">${body}</td></tr></table>` +
    `<p style="max-width:560px;margin:14px auto 0;font-size:12px;color:#7a7d77;line-height:1.5">${footer}</p></td></tr></table></body></html>`
  );
}

function button(href: string, label: string) {
  return `<a href="${escapeHtml(href)}" style="display:inline-block;margin:6px 8px 0 0;padding:10px 16px;border-radius:9px;background:#0a6c7b;color:#ffffff;text-decoration:none;font-weight:600;font-size:14px">${escapeHtml(label)}</a>`;
}

async function monthlySummary(email: string, today: string, site: string): Promise<Outgoing | null> {
  if (Number(today.slice(8, 10)) > 3) return null;
  if ((await readPersonSetting("email_monthly")) === "0") return null;
  const month = addMonths(today.slice(0, 7), -1);
  if ((await readPersonSetting("email_sent_monthly")) === month) return null;

  const statement = await getMonthlyStatement(month, { today });
  const { glance } = statement;
  /* A month with nothing in it has nothing to say. It is still marked, so it is not asked again. */
  if (glance.inflowPaise === 0 && glance.outflowPaise === 0) {
    await writePersonSetting("email_sent_monthly", month);
    return null;
  }
  const name = monthName(month);
  const saved = glance.savedPaise;
  const subject =
    saved >= 0 ? `${name.split(" ")[0]}: ${rupees(saved)} kept` : `${name.split(" ")[0]}: ${rupees(-saved)} more out than in`;
  const budgets = statement.spending.budgets;
  const held = budgets.filter((line) => line.spentPaise <= line.plannedPaise).length;
  const standouts = statement.standouts.slice(0, 3);
  const settings = `${site}/profile`;

  const lines = [
    `Money in ${rupees(glance.inflowPaise)} · Money out ${rupees(glance.outflowPaise)}`,
    glance.savingsRatePercent !== null && saved >= 0 ? `You kept ${glance.savingsRatePercent}% of what came in.` : "",
    budgets.length ? `Budgets: ${held} of ${budgets.length} held.` : ""
  ].filter(Boolean);

  const text =
    `${name} in review\n\n${lines.join("\n")}\n\n` +
    (standouts.length ? `What stood out\n${standouts.map((item) => `- ${item.lead} ${item.detail}`).join("\n")}\n\n` : "") +
    `Open your month's story: ${site}/overview\nDownload the full report: ${settings}\n\n` +
    `You get this on the 1st of each month. Turn it off in Profile: ${settings}`;

  const html = frame(
    saved >= 0 ? `${escapeHtml(name)}: you kept ${escapeHtml(rupees(saved))}` : `${escapeHtml(name)}: ${escapeHtml(rupees(-saved))} more went out than came in`,
    lines.map((line) => `<p style="margin:0 0 6px">${escapeHtml(line)}</p>`).join("") +
      (standouts.length
        ? `<p style="margin:16px 0 6px;font-weight:600">What stood out</p><ul style="margin:0;padding-left:18px">` +
          standouts.map((item) => `<li style="margin:0 0 6px"><strong>${escapeHtml(item.lead)}</strong> ${escapeHtml(item.detail)}</li>`).join("") +
          `</ul>`
        : "") +
      `<p style="margin:18px 0 0">${button(`${site}/overview`, "Open the story")}${button(settings, "Full report")}</p>`,
    `You get this on the 1st of each month. <a href="${escapeHtml(settings)}" style="color:#0a6c7b">Turn it off in Profile</a>.`
  );

  return { to: email, subject, text, html, record: () => writePersonSetting("email_sent_monthly", month) };
}

async function billReminders(email: string, today: string, site: string): Promise<Outgoing | null> {
  if ((await readPersonSetting("email_bills")) === "0") return null;
  let sent: string[] = [];
  try {
    sent = JSON.parse((await readPersonSetting("email_sent_bills")) ?? "[]");
    if (!Array.isArray(sent)) sent = [];
  } catch {
    sent = [];
  }
  const upcoming = await getUpcomingPayments(3, today);
  const keyOf = (item: (typeof upcoming.items)[number]) => `${item.kind}:${item.id}:${item.dueDate}`;
  const due = upcoming.items
    .filter((item) => item.daysAway >= 0 && item.daysAway <= 3 && item.amountPaise > 0)
    .filter((item) => !sent.includes(keyOf(item)))
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  if (!due.length) return null;

  const total = due.reduce((sum, item) => sum + item.amountPaise, 0);
  const when = (days: number) => (days === 0 ? "today" : days === 1 ? "tomorrow" : `in ${days} days`);
  const subject =
    due.length === 1 ? `${due[0].name}: ${rupees(due[0].amountPaise)} due ${when(due[0].daysAway)}` : `${due.length} payments due in the next 3 days`;
  const settings = `${site}/profile`;
  const text =
    `Coming up\n\n${due.map((item) => `- ${item.name}: ${rupees(item.amountPaise)}, ${shortDate(item.dueDate)} (${when(item.daysAway)})`).join("\n")}\n\n` +
    `Together ${rupees(total)}.\n\nSee them in the app: ${site}/overview\n\nTurn bill emails off in Profile: ${settings}`;
  const html = frame(
    escapeHtml(subject),
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse">` +
      due
        .map(
          (item) =>
            `<tr><td style="padding:8px 0;border-bottom:1px solid #eeede8">${escapeHtml(item.name)}<br><span style="font-size:13px;color:#5d605b">${escapeHtml(shortDate(item.dueDate))} · ${when(item.daysAway)}</span></td>` +
            `<td align="right" style="padding:8px 0;border-bottom:1px solid #eeede8;font-weight:600;white-space:nowrap">${escapeHtml(rupees(item.amountPaise))}</td></tr>`
        )
        .join("") +
      `</table><p style="margin:12px 0 0">Together ${escapeHtml(rupees(total))}.</p>` +
      `<p style="margin:18px 0 0">${button(`${site}/overview`, "Open the app")}</p>`,
    `A reminder three days before each bill. <a href="${escapeHtml(settings)}" style="color:#0a6c7b">Turn bill emails off in Profile</a>.`
  );
  const record = async () => {
    const keep = sent.filter((key) => key.slice(-10) >= today);
    await writePersonSetting("email_sent_bills", JSON.stringify([...keep, ...due.map(keyOf)].slice(-200)));
  };
  return { to: email, subject, text, html, record };
}

/** Whether the site can send email at all. The same switch as the password reset. */
export function emailAvailable() {
  return passwordResetAvailable();
}

export async function runDailyEmails(today = localIsoDate(new Date())): Promise<DailyEmailResult> {
  const site = publicAppUrl();
  if (!emailAvailable() || !site) return { available: false, people: 0, sent: 0, failed: 0 };
  const people = asRecords<{ id: string; email: string }>(
    await db.prepare("SELECT id, email FROM users ORDER BY created_at, id").all()
  ).filter((person) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(person.email)) && !String(person.email).endsWith("@localhost"));

  let sent = 0;
  let failed = 0;
  for (const person of people) {
    const email = String(person.email);
    let outgoing: Outgoing[] = [];
    try {
      outgoing = await runAsUserAsync(person.id, () =>
        db.transaction(async () =>
          [await monthlySummary(email, today, site), await billReminders(email, today, site)].filter(
            (item): item is Outgoing => item !== null
          )
        )
      );
    } catch (error) {
      failed += 1;
      console.error("Could not prepare the daily emails for one person:", (error as Error).message);
      continue;
    }
    for (const message of outgoing) {
      try {
        await mailer.send({ to: message.to, subject: message.subject, text: message.text, html: message.html });
        await runAsUserAsync(person.id, () => db.transaction(message.record));
        sent += 1;
      } catch (error) {
        failed += 1;
        console.error("Could not send a daily email:", (error as Error).message);
      }
    }
  }
  return { available: true, people: people.length, sent, failed };
}
