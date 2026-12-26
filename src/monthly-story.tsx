/*
 * Last month, told as a short story behind the logo.
 *
 * From the 1st to the 7th of each month the ₹ mark wears a ring, as a story does in a messaging
 * app; tapping it plays a few slides about the month that just ended: what it came to, where it
 * went, how the budget held, the big single items, and what is due next. Once watched, the ring
 * goes grey but the story can be replayed until the 7th. After that both are gone until the next
 * month -- a recap that hangs around all month stops being news.
 *
 * "Seen" is kept on this device only. It decides nothing but the colour of a ring, so it does not
 * need the server, and a phone and a laptop each getting to show it once is no harm.
 *
 * Every figure comes from the same endpoints the pages use (Overview for a month, the budget
 * plan, the transaction list, upcoming payments), so the story can never disagree with them.
 *
 * In the first week of January the story is December's, and it opens with the year: what came
 * in and went out across twelve months, the month that kept the most, where the year's money
 * went, what was invested and repaid, and how often it was all written down. Those figures come
 * from the server's year in review, which adds up the same monthly report Reports shows.
 */
import { useCallback, useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ArrowRight, X } from "./ui-icons";
import { SELF_TRANSFER_SUBCATEGORY_ID } from "../shared/finance.ts";
import { Api } from "./api";
import { formatINRWhole, formatMonth, formatShortDate, todayISO } from "./format";
import { RupeeMark } from "./money-art";
import type { BudgetPlan, Overview, Transaction, UpcomingPayments } from "./types";
import type { YearInReview } from "../shared/engagement.ts";

const SEEN_KEY = "ft.story.seen";
const SLIDE_MS = 6500;

/** The month a story is available for on `today`, or null outside the first seven days. */
export function storyMonthFor(today: string): string | null {
  if (Number(today.slice(8, 10)) > 7) return null;
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  const previous = month === 1 ? { year: year - 1, month: 12 } : { year, month: month - 1 };
  return `${previous.year}-${String(previous.month).padStart(2, "0")}`;
}

function readSeen() {
  try {
    return window.localStorage.getItem(SEEN_KEY);
  } catch {
    return null;
  }
}

export function useMonthlyStory() {
  const month = storyMonthFor(todayISO());
  const [seenMonth, setSeenMonth] = useState(readSeen);
  const [open, setOpen] = useState(false);
  const close = useCallback(() => {
    setOpen(false);
    if (!month) return;
    try {
      window.localStorage.setItem(SEEN_KEY, month);
    } catch {
      /* Private mode: the ring just stays bright. */
    }
    setSeenMonth(month);
  }, [month]);
  return { month, seen: month !== null && seenMonth === month, open, show: () => setOpen(true), close };
}

/**
 * The ₹ mark, ringed and tappable while a story is available; the plain mark otherwise, so it is
 * never a button that does nothing.
 */
export function StoryMark({ story, className = "" }: { story: ReturnType<typeof useMonthlyStory>; className?: string }) {
  if (!story.month) return <span className={`story-mark ${className}`.trim()}><RupeeMark /></span>;
  return (
    <button
      type="button"
      className={`story-mark has-story${story.seen ? " is-seen" : ""} ${className}`.trim()}
      onClick={story.show}
      aria-label={`${storyTitle(story.month)}${story.seen ? "" : ", new"}`}
    >
      <RupeeMark />
    </button>
  );
}

type StoryData = {
  overview: Overview;
  previous: Overview;
  plan: BudgetPlan | null;
  transactions: Transaction[];
  upcoming: UpcomingPayments | null;
  /** December's story only: the whole year, told first. */
  year: YearInReview | null;
};

/** "December 2026 in review", or "2026 in review" when December's story opens with the year. */
function storyTitle(month: string) {
  return month.endsWith("-12") ? `${month.slice(0, 4)} in review` : `${formatMonth(month)} in review`;
}

function shiftMonth(month: string, by: number) {
  const date = new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1 + by, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

function monthName(month: string) {
  return formatMonth(month).split(" ")[0];
}

function signed(paise: number) {
  return `${paise >= 0 ? "+" : "−"}${formatINRWhole(Math.abs(paise))}`;
}

function lastDay(month: string) {
  const days = new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0).getDate();
  return `${month}-${String(days).padStart(2, "0")}`;
}

/** Money in less money out by the end of each day, for the line under the first slide. */
function dailyNet(month: string, rows: Transaction[]) {
  const days = Number(lastDay(month).slice(8, 10));
  const byDay = new Array<number>(days).fill(0);
  for (const row of rows) {
    if (row.subcategoryId === SELF_TRANSFER_SUBCATEGORY_ID || row.kind === "transfer") continue;
    const day = Number(row.date.slice(8, 10)) - 1;
    if (day < 0 || day >= days) continue;
    byDay[day] += row.direction === "inflow" ? row.amountPaise : -row.amountPaise;
  }
  let running = 0;
  return byDay.map((value) => (running += value));
}

function NetLine({ points, positive }: { points: number[]; positive: boolean }) {
  const width = 320;
  const height = 120;
  const min = Math.min(0, ...points);
  const max = Math.max(0, ...points);
  const span = max - min || 1;
  const x = (index: number) => (index / Math.max(points.length - 1, 1)) * width;
  const y = (value: number) => height - 8 - ((value - min) / span) * (height - 16);
  const line = points.map((value, index) => `${x(index).toFixed(1)},${y(value).toFixed(1)}`).join(" ");
  return (
    <svg className={`story-line ${positive ? "is-in" : "is-out"}`} viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
      <line className="story-line-zero" x1="0" x2={width} y1={y(0)} y2={y(0)} />
      <polygon className="story-line-fill" points={`0,${y(0)} ${line} ${width},${y(0)}`} />
      <polyline className="story-line-stroke" pathLength={1} points={line} />
      <circle className="story-line-end" cx={x(points.length - 1)} cy={y(points[points.length - 1] ?? 0)} r="4.5" />
    </svg>
  );
}

type Slide = { key: string; label: string; body: ReactNode };

/** Twelve bars, one a month: what was kept above the line, what was overspent below it. */
function YearBars({ months, best }: { months: YearInReview["months"]; best: string | null }) {
  const width = 320;
  const height = 120;
  const max = Math.max(1, ...months.map((month) => Math.abs(month.netPaise)));
  const anyBelow = months.some((month) => month.netPaise < 0);
  const zero = anyBelow ? height / 2 : height - 18;
  const room = anyBelow ? height / 2 - 18 : height - 30;
  const slot = width / 12;
  return (
    <svg className="story-bars" viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
      <line className="story-line-zero" x1="0" x2={width} y1={zero} y2={zero} />
      {months.map((month, index) => {
        const size = Math.max((Math.abs(month.netPaise) / max) * room, month.netPaise === 0 ? 0 : 2);
        const up = month.netPaise >= 0;
        return (
          <g key={month.month}>
            <rect
              className={`story-bar${up ? " is-in" : " is-out"}${month.month === best ? " is-best" : ""}`}
              x={index * slot + slot * 0.18}
              width={slot * 0.64}
              y={up ? zero - size : zero}
              height={size}
              rx="2"
            />
            <text className="story-bar-label" x={index * slot + slot / 2} y={height - 3} textAnchor="middle">
              {formatMonth(month.month).slice(0, 1)}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

function buildYearSlides(review: YearInReview): Slide[] {
  if (review.inflowPaise === 0 && review.outflowPaise === 0) return [];
  const year = String(review.year);
  const slides: Slide[] = [];
  const kept = review.savingsRatePercent;
  slides.push({
    key: "year",
    label: `${year} in review`,
    body: (
      <>
        <p className={`story-figure ${review.netPaise >= 0 ? "amount-in" : "amount-out"}`}>{signed(review.netPaise)}</p>
        <h2 className="story-headline">
          {review.netPaise >= 0
            ? kept !== null
              ? <>Across {year} you kept <em className="amount-in">{kept}%</em> of what came in</>
              : `More came in than went out in ${year}`
            : <>In {year} <em className="amount-out">{formatINRWhole(-review.netPaise)}</em> more went out than came in</>}
        </h2>
        <p className="story-lead">
          Money in {formatINRWhole(review.inflowPaise)} · Money out {formatINRWhole(review.outflowPaise)}
        </p>
        {review.bestMonth && (
          <p className="story-meta">
            Best month {monthName(review.bestMonth.month)}, {signed(review.bestMonth.netPaise)}
            {review.toughestMonth && review.toughestMonth.month !== review.bestMonth.month
              ? ` · toughest ${monthName(review.toughestMonth.month)}, ${signed(review.toughestMonth.netPaise)}`
              : ""}
          </p>
        )}
        <YearBars months={review.months} best={review.bestMonth?.month ?? null} />
      </>
    )
  });

  if (review.topSubTypes.length) {
    slides.push({
      key: "year-where",
      label: `${year}: where it went`,
      body: (
        <>
          <h2 className="story-headline">
            <em>{formatINRWhole(review.spendingPaise)}</em> spent in {year}
          </h2>
          <p className="story-lead">The SubTypes that took the most of it.</p>
          <ul className="story-list">
            {review.topSubTypes.map((item) => (
              <li key={item.name}>
                <span>
                  <i className="story-dot" style={{ background: item.color }} aria-hidden="true" />
                  {item.name}
                </span>
                <strong>{formatINRWhole(item.amountPaise)}</strong>
                <small>{item.share}% of spending</small>
              </li>
            ))}
          </ul>
        </>
      )
    });
  }

  const worth = review.netWorth;
  const worthMoved = worth.startPaise !== null && worth.endPaise !== null ? worth.endPaise - worth.startPaise : null;
  if (review.investedPaise > 0 || review.loanPrincipalRepaidPaise > 0 || worthMoved !== null) {
    slides.push({
      key: "year-built",
      label: `${year}: what you built`,
      body: (
        <>
          <h2 className="story-headline">What {year} added up to</h2>
          <ul className="story-list">
            {review.investedPaise > 0 && (
              <li>
                <span>Put into investments</span>
                <strong className="amount-in">{formatINRWhole(review.investedPaise)}</strong>
                <small>SIPs, FDs, gold and the rest</small>
              </li>
            )}
            {review.loanPrincipalRepaidPaise > 0 && (
              <li>
                <span>Loans paid down</span>
                <strong className="amount-in">{formatINRWhole(review.loanPrincipalRepaidPaise)}</strong>
                <small>
                  of principal{review.loanInterestPaidPaise > 0 ? `, plus ${formatINRWhole(review.loanInterestPaidPaise)} interest` : ""}
                </small>
              </li>
            )}
            {worthMoved !== null && worth.endMonth && worth.startMonth && (
              <li>
                <span>Net worth</span>
                <strong className={worthMoved >= 0 ? "amount-in" : "amount-out"}>{signed(worthMoved)}</strong>
                <small>
                  {formatINRWhole(worth.startPaise ?? 0)} in {formatMonth(worth.startMonth)} to {formatINRWhole(worth.endPaise ?? 0)} in{" "}
                  {formatMonth(worth.endMonth)}
                </small>
              </li>
            )}
          </ul>
        </>
      )
    });
  }

  if (review.transactionCount > 0) {
    slides.push({
      key: "year-habit",
      label: `${year}: the record`,
      body: (
        <>
          <h2 className="story-headline">
            <em>{review.transactionCount.toLocaleString("en-IN")}</em> entries, on {review.daysRecorded} days of {year}
          </h2>
          <p className="story-lead">Every figure in this story is only as good as that record. Next, December on its own.</p>
          {review.biggest && (
            <div className="story-earned">
              <p className="story-meta">The biggest single payment</p>
              <p className="story-figure-small">{formatINRWhole(review.biggest.amountPaise)}</p>
              <p className="story-lead">
                {review.biggest.label}, {formatShortDate(review.biggest.date)}
              </p>
            </div>
          )}
        </>
      )
    });
  }
  return slides;
}

function buildSlides(month: string, data: StoryData): Slide[] {
  const name = monthName(month);
  const before = monthName(shiftMonth(month, -1));
  const { summary } = data.overview;
  const net = summary.totalInflowPaise - summary.totalOutflowPaise;
  const previousNet = data.previous.summary.totalInflowPaise - data.previous.summary.totalOutflowPaise;
  /* A month with nothing in it is no yardstick: "better by" an empty month says nothing. */
  const hasPrevious = data.previous.summary.totalInflowPaise > 0 || data.previous.summary.totalOutflowPaise > 0;
  const slides: Slide[] = [];

  if (summary.totalInflowPaise === 0 && summary.totalOutflowPaise === 0) {
    return [
      {
        key: "empty",
        label: `${name} in review`,
        body: (
          <>
            <h2 className="story-headline">Nothing was recorded in {name}</h2>
            <p className="story-lead">Add the month's transactions and next month's story will have something to say.</p>
          </>
        )
      }
    ];
  }

  const kept = summary.totalInflowPaise > 0 && net >= 0 ? Math.round((net / summary.totalInflowPaise) * 100) : null;
  slides.push({
    key: "net",
    label: `${name} in review`,
    body: (
      <>
        <p className={`story-figure ${net >= 0 ? "amount-in" : "amount-out"}`}>{signed(net)}</p>
        <h2 className="story-headline">
          {net >= 0
            ? kept !== null
              ? <>You kept <em className="amount-in">{kept}%</em> of what came in</>
              : "More came in than went out"
            : <>You spent <em className="amount-out">{formatINRWhole(-net)}</em> more than came in</>}
        </h2>
        <p className="story-lead">
          Money in {formatINRWhole(summary.totalInflowPaise)} · Money out {formatINRWhole(summary.totalOutflowPaise)}
        </p>
        {hasPrevious && (
          <p className="story-meta">
            {before}: {signed(previousNet)}
            {net !== previousNet && ` · ${net > previousNet ? "better" : "worse"} by ${formatINRWhole(Math.abs(net - previousNet))}`}
          </p>
        )}
        {data.transactions.length > 0 && data.transactions.length < 500 && (
          <NetLine points={dailyNet(month, data.transactions)} positive={net >= 0} />
        )}
      </>
    )
  });

  const top = [...data.overview.categoryReport].sort((a, b) => b.amountPaise - a.amountPaise).slice(0, 3);
  if (top.length) {
    const previousOf = (category: (typeof top)[number]) =>
      data.previous.categoryReport.find(
        (other) => (category.subcategoryId ?? category.typeId ?? category.name) === (other.subcategoryId ?? other.typeId ?? other.name)
      )?.amountPaise ?? 0;
    slides.push({
      key: "where",
      label: "Where it went",
      body: (
        <>
          <h2 className="story-headline">Your three biggest categories</h2>
          <p className="story-lead">{hasPrevious ? `Against ${before}. Less is shown in green.` : `Of everything spent in ${name}.`}</p>
          <ul className="story-list">
            {top.map((category) => {
              const change = category.amountPaise - previousOf(category);
              return (
                <li key={category.subcategoryId ?? category.typeId ?? category.name}>
                  <span>
                    <i className="story-dot" style={{ background: category.color }} aria-hidden="true" />
                    {category.name}
                  </span>
                  <strong>{formatINRWhole(category.amountPaise)}</strong>
                  {hasPrevious ? (
                    <small className={change > 0 ? "amount-out" : "amount-in"}>
                      {change === 0 ? `same as ${before}` : `${signed(change)} vs ${before}`}
                    </small>
                  ) : (
                    <small>{Math.round(category.share)}% of spending</small>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )
    });
  }

  if (data.plan && data.plan.lines.length) {
    const lines = data.plan.lines;
    const over = lines.filter((line) => line.actualPaise > line.amountPaise).sort((a, b) => (b.actualPaise - b.amountPaise) - (a.actualPaise - a.amountPaise));
    const within = lines.filter((line) => line.actualPaise <= line.amountPaise).sort((a, b) => b.remainingPaise - a.remainingPaise);
    const shown = [...over, ...within].slice(0, 4);
    slides.push({
      key: "budget",
      label: "Budget",
      body: (
        <>
          <h2 className="story-headline">
            Kept <em className={over.length ? "amount-out" : "amount-in"}>{within.length} of {lines.length}</em> budgets
          </h2>
          <p className="story-lead">
            {over.length ? `${over.length} went over in ${name}.` : `Every line stayed within its budget in ${name}.`}
          </p>
          <ul className="story-list">
            {shown.map((line) => {
              const gap = line.amountPaise - line.actualPaise;
              return (
                <li key={line.id}>
                  <span>{line.name}</span>
                  <strong>{formatINRWhole(line.actualPaise)}</strong>
                  <small className={gap < 0 ? "amount-out" : "amount-in"}>
                    {gap < 0 ? `${formatINRWhole(-gap)} over` : `${formatINRWhole(gap)} left`} of {formatINRWhole(line.amountPaise)}
                  </small>
                </li>
              );
            })}
          </ul>
        </>
      )
    });
  }

  const biggest = data.transactions
    .filter((row) => row.direction === "outflow" && row.kind === "expense")
    .sort((a, b) => b.amountPaise - a.amountPaise)
    .slice(0, 3);
  const earned = data.transactions.filter((row) => row.direction === "inflow" && row.investmentId);
  const earnedTotal = earned.reduce((sum, row) => sum + row.amountPaise, 0);
  if (biggest.length || earned.length) {
    slides.push({
      key: "big",
      label: "The big ones",
      body: (
        <>
          <h2 className="story-headline">The big ones</h2>
          {biggest.length > 0 && (
            <ul className="story-list">
              {biggest.map((row) => (
                <li key={row.id}>
                  <span>{row.merchant || row.subcategoryName || row.note || "Expense"}</span>
                  <strong>{formatINRWhole(row.amountPaise)}</strong>
                  <small>{formatShortDate(row.date)} · {row.subcategoryName ?? "Uncategorised"}</small>
                </li>
              ))}
            </ul>
          )}
          {earned.length > 0 && (
            <div className="story-earned">
              <p className="story-meta">Your investments paid you</p>
              <p className="story-figure-small amount-in">+{formatINRWhole(earnedTotal)}</p>
              <p className="story-lead">
                {[...new Set(earned.map((row) => row.investmentName).filter(Boolean))].slice(0, 3).join(", ")}
              </p>
            </div>
          )}
        </>
      )
    });
  }

  const due = (data.upcoming?.items ?? []).slice().sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  slides.push({
    key: "next",
    label: "Coming up",
    body: due.length ? (
      <>
        <h2 className="story-headline">
          <em>{formatINRWhole(data.upcoming?.totalPaise ?? 0)}</em> due in the next 30 days
        </h2>
        <p className="story-lead">Bills, EMIs, SIPs and AutoPay, soonest first.</p>
        <ul className="story-list">
          {due.slice(0, 4).map((item) => (
            <li key={`${item.kind}-${item.id}-${item.dueDate}`}>
              <span>{item.name}</span>
              <strong>{formatINRWhole(item.amountPaise)}</strong>
              <small>{formatShortDate(item.dueDate)}</small>
            </li>
          ))}
        </ul>
        {due.length > 4 && <p className="story-meta">and {due.length - 4} more</p>}
      </>
    ) : (
      <>
        <h2 className="story-headline">Nothing due in the next 30 days</h2>
        <p className="story-lead">No bills, EMIs, SIPs or AutoPay are waiting. That is the whole of {name}.</p>
      </>
    )
  });

  return slides;
}

export function MonthlyStory({ month, onClose }: { month: string; onClose: () => void }) {
  const [data, setData] = useState<StoryData | null>(null);
  const [failed, setFailed] = useState(false);
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);
  const press = useRef<{ x: number; at: number } | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([
      Api.overview(undefined, month),
      Api.overview(undefined, shiftMonth(month, -1)),
      Api.budgetPlan(month).catch(() => null),
      Api.transactions({ from: `${month}-01`, to: lastDay(month), limit: 500 }),
      Api.upcoming(30).catch(() => null),
      /* The year is an opening, not the story: without it December is told as any month is. */
      month.endsWith("-12") ? Api.yearInReview(Number(month.slice(0, 4))).catch(() => null) : Promise.resolve(null)
    ])
      .then(([overview, previous, plan, transactions, upcoming, year]) => {
        if (active) setData({ overview, previous, plan, transactions, upcoming, year });
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [month]);

  const slides = data ? [...(data.year ? buildYearSlides(data.year) : []), ...buildSlides(month, data)] : [];
  const count = slides.length;

  const next = useCallback(() => {
    if (index + 1 >= count) onClose();
    else setIndex(index + 1);
  }, [count, index, onClose]);
  const back = useCallback(() => setIndex((current) => Math.max(0, current - 1)), []);

  useEffect(() => {
    const previousFocus = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
      else if (event.key === "ArrowRight") next();
      else if (event.key === "ArrowLeft") back();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      previousFocus?.focus?.();
    };
  }, [back, next, onClose]);

  /* A press anywhere holds the slide, as in any story; a short tap moves on (right two thirds) or
     back (left third), and a sideways swipe does the same. */
  const onPointerDown = (event: ReactPointerEvent) => {
    if ((event.target as HTMLElement).closest("button")) return;
    press.current = { x: event.clientX, at: performance.now() };
    setPaused(true);
  };
  const onPointerUp = (event: ReactPointerEvent) => {
    const start = press.current;
    press.current = null;
    setPaused(false);
    if (!start) return;
    const dx = event.clientX - start.x;
    if (Math.abs(dx) > 40) return dx < 0 ? next() : back();
    if (performance.now() - start.at > 350) return;
    const box = (event.currentTarget as HTMLElement).getBoundingClientRect();
    if (event.clientX - box.left < box.width / 3) back();
    else next();
  };

  const slide = slides[index];
  const content = (
    <div className="story-backdrop" onClick={(event) => event.target === event.currentTarget && onClose()}>
      <section
        className={`story${paused ? " is-paused" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-label={storyTitle(month)}
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
        onPointerCancel={() => {
          press.current = null;
          setPaused(false);
        }}
      >
        <div className="story-progress" aria-hidden="true">
          {(count ? slides : [null]).map((_, position) => (
            <span key={position} className={position < index ? "is-done" : ""}>
              {position === index && count > 0 && (
                <i key={index} style={{ "--story-ms": `${SLIDE_MS}ms` } as CSSProperties} onAnimationEnd={next} />
              )}
            </span>
          ))}
        </div>
        <button ref={closeRef} type="button" className="story-close" onClick={onClose} aria-label="Close">
          <X size={20} />
        </button>

        {slide ? (
          <div className="story-slide" key={slide.key} aria-live="polite">
            <p className="story-chip">
              {slide.label}
              {slide.key === "net" && <> · 1–{Number(lastDay(month).slice(8, 10))} {monthName(month).slice(0, 3)}</>}
            </p>
            {slide.body}
          </div>
        ) : (
          <div className="story-slide">
            <p className="story-chip">{storyTitle(month)}</p>
            {failed ? (
              <h2 className="story-headline">The recap could not be loaded. Try again in a moment.</h2>
            ) : (
              <div className="story-loading" aria-label="Loading">
                <span className="skeleton" />
                <span className="skeleton" />
                <span className="skeleton" />
              </div>
            )}
          </div>
        )}

        <footer className="story-footer">
          <span>{count > 0 ? `${index + 1} of ${count}` : ""}</span>
          <button type="button" className="story-next" onClick={next} aria-label={index + 1 >= count ? "Done" : "Next"}>
            <ArrowRight size={20} />
          </button>
        </footer>
      </section>
    </div>
  );
  return createPortal(content, document.body);
}
