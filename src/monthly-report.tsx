/*
 * The monthly report, as paper.
 *
 * One month on three A4 pages -- how it went, where the money went, what is owed and owned and
 * what comes next -- with every transaction as an appendix when asked for. The figures arrive
 * finished from /api/reports/statement; this file only lays them out, so the PDF can never
 * disagree with the app.
 *
 * It renders into document.body, outside the app, and only for print: the stylesheet hides the
 * rest of the page while it is there. Page content carries a transform, and anything that has to
 * escape it is portalled to the body (see the overlays rule in the design notes).
 */
import { useEffect } from "react";
import { createPortal } from "react-dom";
import { averageName, type MonthlyStatement, type StatementDue } from "../shared/statement.ts";
import { formatINRWhole } from "./format";

/** The month the picker opens on: last month during the first week, else this one. Matches the server. */
export function defaultReportMonth(today: string) {
  const month = today.slice(0, 7);
  return Number(today.slice(8, 10)) <= 7 ? shiftMonth(month, -1) : month;
}

/** This month and the eleven before it, newest first. */
export function reportMonthOptions(today: string) {
  const month = today.slice(0, 7);
  return Array.from({ length: 12 }, (_, index) => shiftMonth(month, -index));
}

export function shiftMonth(month: string, count: number) {
  const [year, index] = month.split("-").map(Number);
  const date = new Date(year, index - 1 + count, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

export function monthLabel(month: string, style: "long" | "short" = "long") {
  const [year, index] = month.split("-").map(Number);
  return new Date(year, index - 1, 1).toLocaleDateString("en-IN", { month: style, year: "numeric" });
}

function monthOnly(month: string) {
  const [year, index] = month.split("-").map(Number);
  return new Date(year, index - 1, 1).toLocaleDateString("en-IN", { month: "long" });
}

function dayLabel(date: string, withMonth = true) {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(year, month - 1, day).toLocaleDateString("en-IN", withMonth ? { day: "numeric", month: "short" } : { day: "numeric" });
}

function longDate(date: string) {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(year, month - 1, day).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" });
}

const money = formatINRWhole;

function percent(value: number | null) {
  return value === null ? "–" : `${Math.round(value)}%`;
}

/** "₹3,100 above" / "₹800 below" an average, or nothing when there is nothing to compare with. */
function againstAverage(amount: number, average: number | null) {
  if (average === null) return null;
  if (average === 0) return { text: "New this month", tone: "up" as const };
  const change = amount - average;
  if (Math.abs(change) < Math.max(10_000, average * 0.05)) return { text: "About usual", tone: "flat" as const };
  return { text: `${money(Math.abs(change))} ${change > 0 ? "above" : "below"}`, tone: change > 0 ? ("up" as const) : ("down" as const) };
}

const DUE_KIND: Record<StatementDue["kind"], string> = {
  autopay: "AutoPay",
  emi: "Loan EMI",
  "card-emi": "Card EMI",
  insurance: "Insurance premium",
  sip: "SIP",
  "card-bill": "Card bill"
};

function Runner({ statement }: { statement: MonthlyStatement }) {
  return (
    <div className="st-runner">
      <span>
        <b>Financial Tracker</b> · Monthly report · {monthLabel(statement.month)}
      </span>
      <span>
        {statement.name ? `${statement.name} · ` : ""}prepared {longDate(statement.preparedOn)}
      </span>
    </div>
  );
}

function Footer({ statement, page, pages }: { statement: MonthlyStatement; page: number; pages: number }) {
  return (
    <footer className="st-footer">
      <span>
        {statement.partial
          ? `${monthOnly(statement.month)} is still running: figures are up to ${longDate(statement.end)}.`
          : `Figures from your Financial Tracker records on ${longDate(statement.preparedOn)}.`}
      </span>
      <span>
        Page {page} of {pages}
        {statement.transactions && page === pages ? " · transactions follow" : ""}
      </span>
    </footer>
  );
}

/** Six months of money in and out, drawn from zero so the bars compare honestly. */
function TrendChart({ trend }: { trend: MonthlyStatement["trend"] }) {
  const peak = Math.max(1, ...trend.flatMap((row) => [row.inflowPaise, row.outflowPaise]));
  /* A round top for the scale: the nearest of 1, 2 or 5 times a power of ten above the peak. */
  const magnitude = 10 ** Math.floor(Math.log10(peak));
  const top = [1, 2, 2.5, 5, 10].map((step) => step * magnitude).find((value) => value >= peak) ?? peak;
  const height = 142;
  const base = 150;
  const y = (value: number) => base - (value / top) * height;
  const short = (paise: number) => {
    const rupees = paise / 100;
    if (rupees >= 100_000) return `${Number((rupees / 100_000).toFixed(1))}L`;
    if (rupees >= 1_000) return `${Number((rupees / 1_000).toFixed(0))}K`;
    return `${rupees}`;
  };
  return (
    <svg viewBox="0 0 300 166" className="st-trend" role="img" aria-label="Money in and out, month by month">
      {[top, top / 2].map((value) => (
        <g key={value}>
          <line x1="30" x2="300" y1={y(value)} y2={y(value)} className="st-grid" />
          <text x="25" y={y(value) + 2.5} textAnchor="end" className="st-axis">
            {short(value)}
          </text>
        </g>
      ))}
      <text x="25" y={base + 2.5} textAnchor="end" className="st-axis">
        0
      </text>
      {trend.map((row, index) => {
        const x = 40 + index * 44.5;
        const last = index === trend.length - 1;
        return (
          <g key={row.month}>
            <rect x={x} y={y(row.inflowPaise)} width="15" height={base - y(row.inflowPaise)} className={last ? "st-bar-in-now" : "st-bar-in"} rx="1.5" />
            <rect x={x + 16} y={y(row.outflowPaise)} width="15" height={base - y(row.outflowPaise)} className={last ? "st-bar-out-now" : "st-bar-out"} rx="1.5" />
            <text x={x + 15.5} y="161" textAnchor="middle" className={last ? "st-axis st-axis-now" : "st-axis"}>
              {monthLabel(row.month, "short").split(" ")[0]}
            </text>
          </g>
        );
      })}
      <line x1="30" x2="300" y1={base} y2={base} className="st-baseline" />
    </svg>
  );
}

type GaugeProps = {
  name: string;
  value: number | null;
  unit: string;
  display: string;
  /** Where the scale ends. */
  max: number;
  /** The good zone, as [from, to] on the same scale. */
  zone: [number, number];
  target: string;
  verdict: { text: string; tone: "good" | "watch" | "none" };
};

function Gauge({ name, value, unit, display, max, zone, target, verdict }: GaugeProps) {
  const at = (amount: number) => `${Math.min(100, Math.max(0, (amount / max) * 100))}%`;
  return (
    <div className="st-check">
      <div className="st-check-head">
        <span>{name}</span>
        <span className={`st-verdict st-verdict-${verdict.tone}`}>{verdict.text}</span>
      </div>
      <div className="st-check-num">
        {display} <small>{unit}</small>
      </div>
      <div className="st-gauge" aria-hidden="true">
        <div className="st-gauge-zone" style={{ left: at(zone[0]), width: `calc(${at(zone[1])} - ${at(zone[0])})` }} />
        {value !== null && <div className={`st-gauge-dot st-gauge-dot-${verdict.tone}`} style={{ left: at(value) }} />}
      </div>
      <div className="st-check-target">{target}</div>
    </div>
  );
}

function PageOne({ statement, pages }: { statement: MonthlyStatement; pages: number }) {
  const { glance, health } = statement;
  const previousName = monthOnly(glance.previous.month);
  const inflowChange = glance.inflowPaise - glance.previous.inflowPaise;
  const outflowAgainst =
    glance.averageOutflowPaise && !statement.partial
      ? Math.round(((glance.outflowPaise - glance.averageOutflowPaise) / glance.averageOutflowPaise) * 100)
      : null;
  const savedHistory = statement.trend.slice(0, -1).filter((row) => row.inflowPaise > 0 || row.outflowPaise > 0);
  const averageSaved =
    savedHistory.length > 0
      ? Math.round(savedHistory.reduce((sum, row) => sum + row.inflowPaise - row.outflowPaise, 0) / savedHistory.length)
      : null;
  const monthsSaved = savedHistory.filter((row) => row.inflowPaise > row.outflowPaise).length;

  const savings = health.savingsRatePercent;
  const emi = health.emiPercent;
  const cushion = health.cushionMonths;

  return (
    <section className="st-page">
      <Runner statement={statement} />
      <div className="st-thread" aria-hidden="true" />
      <header className="st-title">
        <div>
          <div className="st-eyebrow">{statement.partial ? "Your month so far" : "Your month at a glance"}</div>
          <h1>{monthLabel(statement.month)}</h1>
        </div>
        <div className="st-period">
          {dayLabel(statement.start, false)} – {dayLabel(statement.end)}
          <br />
          {glance.previous.throughDay
            ? `Compared with ${previousName} to the same day`
            : `Compared with ${monthLabel(glance.previous.month)}`}
        </div>
      </header>

      <div className="st-figures">
        <div className="st-figure">
          <div className="st-label">Money in</div>
          <div className="st-value">{money(glance.inflowPaise)}</div>
          <div className="st-delta">
            {inflowChange === 0 ? (
              `Same as ${previousName}`
            ) : (
              <>
                <span className={inflowChange > 0 ? "st-good" : "st-bad"}>
                  {money(Math.abs(inflowChange))} {inflowChange > 0 ? "more" : "less"}
                </span>{" "}
                than {previousName}
                {glance.previous.throughDay ? " by the same day" : ""}
              </>
            )}
          </div>
        </div>
        <div className="st-figure">
          <div className="st-label">Money out</div>
          <div className="st-value">{money(glance.outflowPaise)}</div>
          <div className="st-delta">
            {outflowAgainst === null ? (
              `${money(glance.previous.outflowPaise)} in ${previousName}${glance.previous.throughDay ? " by the same day" : ""}`
            ) : Math.abs(outflowAgainst) < 3 ? (
              `In line with ${averageName(glance.averageMonths)}`
            ) : (
              <>
                <span className={outflowAgainst > 0 ? "st-bad" : "st-good"}>
                  {Math.abs(outflowAgainst)}% {outflowAgainst > 0 ? "above" : "below"}
                </span>{" "}
                {averageName(glance.averageMonths)}
              </>
            )}
          </div>
        </div>
        <div className="st-figure">
          <div className="st-label">{glance.savedPaise < 0 ? "Overspent" : "Saved"}</div>
          <div className="st-value">{money(Math.abs(glance.savedPaise))}</div>
          <div className="st-delta">
            {savings === null ? "No money came in" : glance.savedPaise < 0 ? "More went out than came in" : `${Math.round(savings)}% of what came in`}
          </div>
        </div>
        <div className="st-figure">
          <div className="st-label">Net worth{glance.netWorth.asOf === "today" ? " today" : ""}</div>
          <div className="st-value">{money(glance.netWorth.paise)}</div>
          <div className="st-delta">
            {glance.netWorth.changePaise === null ? (
              "Change shows once a month has been recorded"
            ) : (
              <>
                <span className={glance.netWorth.changePaise >= 0 ? "st-good" : "st-bad"}>
                  {glance.netWorth.changePaise >= 0 ? "Up" : "Down"} {money(Math.abs(glance.netWorth.changePaise))}
                </span>{" "}
                since {previousName}
              </>
            )}
          </div>
        </div>
      </div>

      <div className="st-split st-spread">
        <div>
          <h2>What stood out</h2>
          {statement.standouts.length > 0 ? (
            <ol className="st-stood">
              {statement.standouts.map((line) => (
                <li key={line.lead}>
                  <span>
                    <strong>{line.lead}</strong> {line.detail}
                  </span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="st-quiet">A steady month: nothing moved far from usual.</p>
          )}
        </div>
        <div>
          <h2>Six months of money in and out</h2>
          <div className="st-legend">
            <span><i className="st-key-in" />In</span>
            <span><i className="st-key-out" />Out</span>
            <span><i className="st-key-now" />{monthOnly(statement.month)}</span>
          </div>
          <TrendChart trend={statement.trend} />
          {averageSaved !== null && (
            <p className="st-note">
              {monthsSaved === savedHistory.length
                ? `You saved money in each of the ${savedHistory.length} months before. `
                : `You saved money in ${monthsSaved} of the ${savedHistory.length} months before. `}
              {averageSaved > 0 ? `Your average was ${money(averageSaved)} a month.` : ""}
            </p>
          )}
        </div>
      </div>

      <div className="st-section st-spread">
        <h2>Health check</h2>
        <div className="st-health">
          <Gauge
            name="Savings rate"
            value={savings}
            display={percent(savings)}
            unit="of income saved"
            max={50}
            zone={[20, 50]}
            target="Aim for 20% or more"
            verdict={savings === null ? { text: "No income", tone: "none" } : savings >= 20 ? { text: "On track", tone: "good" } : { text: "Below target", tone: "watch" }}
          />
          <Gauge
            name="EMIs"
            value={emi}
            display={percent(emi)}
            unit="of income"
            max={60}
            zone={[0, 40]}
            target="Keep under 40%; 35% is safer"
            verdict={emi === null ? { text: "No income", tone: "none" } : emi <= 40 ? { text: "On track", tone: "good" } : { text: "Above 40%", tone: "watch" }}
          />
          <Gauge
            name="Emergency cushion"
            value={cushion}
            display={cushion === null ? "–" : `${cushion}`}
            unit="months of spending"
            max={8}
            zone={[3, 6]}
            target="Aim for 3 to 6 months in your banks"
            verdict={cushion === null ? { text: "Not enough data", tone: "none" } : cushion >= 3 ? { text: "On track", tone: "good" } : { text: "Below target", tone: "watch" }}
          />
        </div>
        <p className="st-note st-health-note">
          {health.cushionShortfallPaise
            ? `${money(health.cushionShortfallPaise)} more in your bank accounts would bring the cushion to 3 months. `
            : ""}
          The cushion uses today's bank balances. These are rules of thumb used by Indian planners, not pass marks.
        </p>
      </div>

      <div className="st-contents">
        <div>
          <b>Page 2 · Where the money went</b>Spending by SubType against your average, budgets and the biggest one-off payments.
        </div>
        <div>
          <b>Page 3 · Owe, own and what's next</b>
          Loans, cards, savings, investments and insurance{statement.upcoming ? `, then what falls due in ${monthOnly(statement.upcoming.month)}` : ""}.
        </div>
        <div>
          <b>Appendix · Transactions</b>
          {statement.transactions ? `All ${statement.transactions.length} transactions, after page 3.` : "Left out. Tick Include every transaction to add it."}
        </div>
      </div>
      <Footer statement={statement} page={1} pages={pages} />
    </section>
  );
}

const CATEGORY_ROWS = 10;
const BUDGET_ROWS = 8;

function PageTwo({ statement, pages }: { statement: MonthlyStatement; pages: number }) {
  const { spending } = statement;
  const shown = spending.categories.slice(0, CATEGORY_ROWS);
  const rest = spending.categories.slice(CATEGORY_ROWS);
  const restPaise = rest.reduce((sum, row) => sum + row.amountPaise, 0);
  const widest = Math.max(1, ...shown.map((row) => row.amountPaise));
  const budgets = spending.budgets.slice(0, BUDGET_ROWS);
  const overCount = spending.budgets.filter((row) => row.status === "over").length;

  return (
    <section className="st-page">
      <Runner statement={statement} />
      <div className="st-thread" aria-hidden="true" />
      <header className="st-page-head">
        <h1>Where the money went</h1>
        <p>
          {money(spending.totalPaise)} left your accounts in {monthOnly(statement.month)}
          {statement.partial ? " so far" : ""}. Moving money between your own accounts and paying card bills are left out,
          because the spending behind them is already counted.
        </p>
      </header>

      {spending.types.length > 0 && (
        <div className="st-mix">
          <div className="st-mix-bar" aria-hidden="true">
            {spending.types.map((type, index) => (
              <span key={type.typeId} className={`st-mix-${Math.min(index, 4)}`} style={{ width: `${type.share}%` }} />
            ))}
          </div>
          <div className="st-mix-legend">
            {spending.types.map((type, index) => (
              <span key={type.typeId}>
                <i className={`st-mix-${Math.min(index, 4)}`} />
                {type.name} <b>{money(type.amountPaise)}</b> <em>{percent(type.share)}</em>
              </span>
            ))}
          </div>
        </div>
      )}

      <div className="st-section">
        <h2>By SubType</h2>
        {shown.length > 0 ? (
          <table className="st-table st-cats">
            <thead>
              <tr>
                <th>SubType</th>
                <th className="st-bar-col" aria-hidden="true" />
                <th className="st-num">Amount</th>
                <th className="st-num">Share</th>
                <th className="st-num">Against {averageName(statement.glance.averageMonths || 3)}</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((row) => {
                const against = againstAverage(row.amountPaise, row.averagePaise);
                return (
                  <tr key={row.subcategoryId}>
                    <td>
                      {row.name}
                      {row.typeName && row.typeName !== "Expense" && row.typeName !== row.name ? (
                        <span className="st-muted"> · {row.typeName}</span>
                      ) : null}
                    </td>
                    <td className="st-bar-col">
                      <span className="st-hbar" style={{ width: `${(row.amountPaise / widest) * 100}%` }} />
                    </td>
                    <td className="st-num">{money(row.amountPaise)}</td>
                    <td className="st-num st-muted">{percent(row.share)}</td>
                    <td className={`st-num st-against-${against?.tone ?? "flat"}`}>{against?.text ?? "–"}</td>
                  </tr>
                );
              })}
              {rest.length > 0 && (
                <tr className="st-rest">
                  <td>
                    {rest.length} more {rest.length === 1 ? "SubType" : "SubTypes"}
                  </td>
                  <td className="st-bar-col" />
                  <td className="st-num">{money(restPaise)}</td>
                  <td className="st-num st-muted">{percent((restPaise / Math.max(1, spending.totalPaise)) * 100)}</td>
                  <td />
                </tr>
              )}
            </tbody>
          </table>
        ) : (
          <p className="st-quiet">Nothing was spent this month.</p>
        )}
      </div>

      <div className="st-split st-split-even">
        <div className="st-section">
          <h2>Against budget</h2>
          {budgets.length > 0 ? (
            <>
              <p className="st-sub">
                {money(spending.budgetSpentPaise)} spent of {money(spending.budgetPlannedPaise)} planned
                {overCount > 0 ? ` · ${overCount} over` : " · all within budget"}
              </p>
              <ul className="st-budgets">
                {budgets.map((row) => {
                  const ratio = row.plannedPaise > 0 ? row.spentPaise / row.plannedPaise : 0;
                  const scale = Math.max(1, ratio);
                  const difference = row.spentPaise - row.plannedPaise;
                  return (
                    <li key={`${row.typeName}-${row.name}`}>
                      <div className="st-budget-line">
                        <span>{row.name}</span>
                        <span className={`st-budget-${row.status}`}>
                          {difference > 0 ? `${money(difference)} over` : `${money(-difference)} left`}
                        </span>
                      </div>
                      <div className="st-budget-bar" aria-hidden="true">
                        <span className={`st-budget-fill st-budget-fill-${row.status}`} style={{ width: `${(Math.min(ratio, scale) / scale) * 100}%` }} />
                        <span className="st-budget-plan" style={{ left: `${(1 / scale) * 100}%` }} />
                      </div>
                      <div className="st-budget-figures">
                        {money(row.spentPaise)} of {money(row.plannedPaise)}
                      </div>
                    </li>
                  );
                })}
              </ul>
              {spending.budgets.length > BUDGET_ROWS && (
                <p className="st-note">{spending.budgets.length - BUDGET_ROWS} more budgets are on the Budgets page.</p>
              )}
            </>
          ) : (
            <p className="st-quiet">No budget was set for {monthOnly(statement.month)}. A budget on Budgets makes this section compare plan with spend.</p>
          )}
        </div>
        <div className="st-section">
          <h2>Biggest one-off payments</h2>
          {spending.biggest.length > 0 ? (
            <table className="st-table st-payments">
              <tbody>
                {spending.biggest.map((payment, index) => (
                  <tr key={`${payment.date}-${payment.label}-${index}`}>
                    <td className="st-date">{dayLabel(payment.date)}</td>
                    <td>
                      {payment.label}
                      <div className="st-muted">
                        {payment.typeName} · {payment.accountName}
                      </div>
                    </td>
                    <td className="st-num">{money(payment.amountPaise)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="st-quiet">No one-off payments this month.</p>
          )}
          <p className="st-note">EMIs, SIPs and AutoPay are on page 3, with what is owed and what is coming.</p>
        </div>
      </div>
      <Footer statement={statement} page={2} pages={pages} />
    </section>
  );
}

/** Own minus owe, as a sum and as one bar: how much of what you hold is yours outright. */
function NetWorthStrip({ own, owe }: { own: number; owe: number }) {
  const scale = Math.max(own, owe, 1);
  return (
    <div className="st-networth">
      <div className="st-networth-sum">
        <div>
          <div className="st-label">Own</div>
          <div className="st-networth-num">{money(own)}</div>
        </div>
        <span className="st-networth-op" aria-hidden="true">−</span>
        <div>
          <div className="st-label">Owe</div>
          <div className="st-networth-num">{money(owe)}</div>
        </div>
        <span className="st-networth-op" aria-hidden="true">=</span>
        <div>
          <div className="st-label">Net worth</div>
          <div className="st-networth-num st-networth-total">{money(own - owe)}</div>
        </div>
      </div>
      <div className="st-networth-bars" aria-hidden="true">
        <span className="st-networth-own" style={{ width: `${(own / scale) * 100}%` }} />
        <span className="st-networth-owe" style={{ width: `${(owe / scale) * 100}%` }} />
      </div>
      <p className="st-note">
        {own > 0 && owe > 0
          ? `What you owe is ${Math.round((owe / own) * 100)}% of what you own.`
          : owe === 0
            ? "Nothing owed: everything you hold is yours outright."
            : "What you owe is more than what you hold."}
      </p>
    </div>
  );
}

function PageThree({ statement, pages }: { statement: MonthlyStatement; pages: number }) {
  const { owe, own, upcoming } = statement;
  const gain = own.investmentsPaise - own.investedPaise;
  const ownTotal = own.cashPaise + own.foodCardPaise + own.investmentsPaise;
  const dueShown = upcoming?.items.slice(0, 12) ?? [];
  const dueHidden = (upcoming?.items.length ?? 0) - dueShown.length;
  return (
    <section className="st-page">
      <Runner statement={statement} />
      <div className="st-thread" aria-hidden="true" />
      <header className="st-page-head">
        <h1>What you owe, what you own, what's next</h1>
        <p>Balances as they stand today, {longDate(statement.preparedOn)}.</p>
      </header>

      <NetWorthStrip own={ownTotal} owe={owe.totalPaise} />

      <div className="st-split st-split-even st-page3-cols">
        <div className="st-section">
          <div className="st-col-head">
            <h2>Owe</h2>
            <span className="st-col-total">{money(owe.totalPaise)}</span>
          </div>
          {owe.loans.length === 0 && owe.cards.length === 0 && <p className="st-quiet">No loans or card balances.</p>}
          {owe.loans.map((loan) => (
            <div className="st-loan" key={`${loan.kind}-${loan.name}`}>
              <div className="st-loan-line">
                <span>
                  {loan.name}
                  <span className="st-muted"> · {loan.kind === "loan" ? "Loan" : "Card EMI"}</span>
                </span>
                <b>{money(loan.outstandingPaise)}</b>
              </div>
              <div className="st-progress" aria-hidden="true">
                <span style={{ width: `${loan.progressPercent}%` }} />
              </div>
              <div className="st-loan-meta">
                {loan.outstandingPaise <= 0
                  ? "Paid off"
                  : `${loan.progressPercent}% repaid · ${money(loan.monthlyEmiPaise)} a month${loan.monthsLeft ? ` · ${loan.monthsLeft} EMIs left` : ""}${loan.closureMonth ? ` · ends ${monthLabel(loan.closureMonth, "short")}` : ""}`}
                {loan.paidThisMonthPaise > 0 ? ` · ${money(loan.paidThisMonthPaise)} paid in ${monthOnly(statement.month)}` : ""}
              </div>
            </div>
          ))}
          {owe.cards.map((card) => (
            <div className="st-loan" key={card.name}>
              <div className="st-loan-line">
                <span>
                  {card.name}
                  <span className="st-muted"> · Credit card</span>
                </span>
                <b>{money(card.outstandingPaise)}</b>
              </div>
              {card.utilisationPercent !== null && (
                <>
                  <div className={`st-progress st-progress-card${card.utilisationPercent > 30 ? " st-progress-warn" : ""}`} aria-hidden="true">
                    <span style={{ width: `${Math.min(100, card.utilisationPercent)}%` }} />
                  </div>
                  <div className="st-loan-meta">
                    {card.utilisationPercent}% of the {money(card.limitPaise ?? 0)} limit{card.utilisationPercent > 30 ? " · under 30% is easier on your credit score" : ""}
                  </div>
                </>
              )}
            </div>
          ))}
          {owe.loans.some((loan) => loan.kind === "card-emi") && (
            <p className="st-note">A card's EMIs are part of its outstanding, so the total counts them once.</p>
          )}
        </div>

        <div className="st-section">
          <div className="st-col-head">
            <h2>Own</h2>
            <span className="st-col-total">{money(ownTotal)}</span>
          </div>
          <dl className="st-own">
            <div>
              <dt>Cash in banks</dt>
              <dd>{money(own.cashPaise)}</dd>
            </div>
            {own.foodCardPaise > 0 && (
              <div>
                <dt>Food cards</dt>
                <dd>{money(own.foodCardPaise)}</dd>
              </div>
            )}
            <div>
              <dt>
                Investments
                {own.investedPaise > 0 && (
                  <span className="st-muted">
                    {" "}
                    · {money(own.investedPaise)} put in,{" "}
                    <span className={gain >= 0 ? "st-good" : "st-bad"}>
                      {gain >= 0 ? "+" : "−"}
                      {money(Math.abs(gain))}
                    </span>
                  </span>
                )}
              </dt>
              <dd>{money(own.investmentsPaise)}</dd>
            </div>
          </dl>
          {own.holdings.length > 0 && (
            <table className="st-table st-holdings">
              <tbody>
                {own.holdings.map((holding) => (
                  <tr key={holding.name}>
                    <td>
                      {holding.name}
                      <span className="st-muted"> · {holding.typeLabel}</span>
                    </td>
                    <td className={`st-num ${holding.gainPercent >= 0 ? "st-good" : "st-bad"}`}>
                      {holding.gainPercent === 0 ? "" : `${holding.gainPercent > 0 ? "+" : ""}${holding.gainPercent.toFixed(1)}%`}
                    </td>
                    <td className="st-num">{money(holding.valuePaise)}</td>
                  </tr>
                ))}
                {own.holdingCount > own.holdings.length && (
                  <tr>
                    <td colSpan={2} className="st-muted">
                      {own.holdingCount - own.holdings.length} more on the Investments page
                    </td>
                    <td className="st-num">
                      {money(own.investmentsPaise - own.holdings.reduce((sum, holding) => sum + holding.valuePaise, 0))}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          )}
          <h3>Insurance</h3>
          {own.insurance.length > 0 ? (
            <table className="st-table st-holdings">
              <tbody>
                {own.insurance.map((policy) => (
                  <tr key={policy.name}>
                    <td>
                      {policy.name}
                      <span className="st-muted"> · {policy.kind}</span>
                    </td>
                    <td className="st-num st-muted">{policy.cadence}</td>
                    <td className="st-num">{money(policy.premiumPaise)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="st-quiet">No active policies recorded.</p>
          )}
        </div>
      </div>

      {upcoming && (
        <div className="st-section st-upcoming">
          <div className="st-col-head">
            <h2>Due in {monthLabel(upcoming.month)}</h2>
            <span className="st-col-total">{money(upcoming.totalPaise)} committed</span>
          </div>
          {dueShown.length > 0 ? (
            <ol className="st-due">
              {dueShown.map((item, index) => (
                <li key={`${item.kind}-${item.name}-${index}`}>
                  <span className="st-due-date">{item.date ? dayLabel(item.date) : "In the month"}</span>
                  <span className="st-due-name">
                    {item.name}
                    <span className="st-muted"> · {DUE_KIND[item.kind]}</span>
                  </span>
                  <span className="st-num">{money(item.amountPaise)}</span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="st-quiet">Nothing scheduled.</p>
          )}
          <p className="st-note">
            {dueHidden > 0 ? `${dueHidden} more on the Overview's upcoming list. ` : ""}
            A card bill shows the card's spending outstanding today; what you owe on the day may differ.
          </p>
        </div>
      )}
      <Footer statement={statement} page={3} pages={pages} />
    </section>
  );
}

function Appendix({ statement }: { statement: MonthlyStatement }) {
  const rows = statement.transactions ?? [];
  const inflow = rows.filter((row) => row.direction === "inflow").reduce((sum, row) => sum + row.amountPaise, 0);
  const outflow = rows.filter((row) => row.direction === "outflow").reduce((sum, row) => sum + row.amountPaise, 0);
  return (
    <section className="st-appendix">
      <Runner statement={statement} />
      <div className="st-thread" aria-hidden="true" />
      <header className="st-page-head">
        <h1>Appendix · Every transaction</h1>
        <p>
          {rows.length} transactions in {monthOnly(statement.month)}: {money(inflow)} in and {money(outflow)} out,{" "}
          {rows.some((row) => row.ownSharePaise !== null)
            ? "transfers, card payments and other people's shares of a bill"
            : "transfers and card payments"}{" "}
          included, so these totals are larger than page 1's.
        </p>
      </header>
      <table className="st-table st-ledger">
        <thead>
          <tr>
            <th>Date</th>
            <th>Description</th>
            <th>SubType</th>
            <th>Account</th>
            <th className="st-num">Amount</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={index}>
              <td className="st-date">{dayLabel(row.date)}</td>
              <td>
                {row.label}
                {row.ownSharePaise !== null && <span className="st-muted"> (your share {money(row.ownSharePaise)})</span>}
              </td>
              <td className="st-muted">{row.typeName}</td>
              <td className="st-muted">{row.accountName}</td>
              <td className={`st-num${row.direction === "inflow" ? " st-good" : ""}`}>
                {row.direction === "inflow" ? "+" : ""}
                {money(row.amountPaise)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

/**
 * Mounts the report, opens the print dialog once it is on the page, and calls onDone when the
 * dialog closes, whether the reader saved or cancelled.
 */
export function MonthlyReportPrint({ statement, onDone }: { statement: MonthlyStatement; onDone: () => void }) {
  useEffect(() => {
    let cancelled = false;
    const done = () => onDone();
    window.addEventListener("afterprint", done);
    /* Two frames: the first lays the report out, the second has painted it, so the dialog's
       preview is the report and not the page underneath. Fonts are the app's own, already loaded. */
    const frame = requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        if (!cancelled) window.print();
      })
    );
    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
      window.removeEventListener("afterprint", done);
    };
  }, [onDone]);

  const pages = 3;
  return createPortal(
    <div className="statement-print" aria-hidden="true">
      <PageOne statement={statement} pages={pages} />
      <PageTwo statement={statement} pages={pages} />
      <PageThree statement={statement} pages={pages} />
      {statement.transactions && <Appendix statement={statement} />}
    </div>,
    document.body
  );
}
