/**
 * Reports' Trends and Budget vs actual: several lines on one chart, for any year there is.
 *
 * One way of reading for both. The names under the chart are its key and its figures at once: they
 * hold the totals until a point along the chart is chosen, then what each line was there. Pressing
 * a name leaves only that line, drawn to its own scale, and pressing more adds them back. So the
 * figures never sit under a finger, and a small line beside a large one can still be read.
 */
import { ArrowRight, X } from "./ui-icons";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import {
  average,
  axisTicks,
  budgetUsed,
  cameTo,
  chartLines,
  eachBudget,
  EVERY_TYPE,
  IN_AND_OUT,
  overBudget,
  total,
  trendRows,
  WHOLE_BUDGET,
  type BudgetTrendLine,
  type BudgetTrendReport,
  type ChartLine,
  type TrendMode,
  type TrendPeriod,
  type TrendReport,
  type TrendWindow
} from "../shared/trends.ts";
import { Api } from "./api";
import { compactINR, formatINRWhole, formatMonth } from "./format";
import type { CategoryType } from "./types";

const UNIT: Record<TrendMode, string> = { week: "week", month: "month", year: "year" };

type DrawnLine = ChartLine & { color: string; dashed?: boolean };
type Point = { index: number; x: number; y: number };

/** The width the chart has, kept up to date, so its words are drawn at their real size on any screen. */
function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const watcher = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)));
    watcher.observe(element);
    return () => watcher.disconnect();
  }, []);
  return [ref, width] as const;
}

const pathOf = (points: Point[]) => points.map((point, index) => `${index ? "L" : "M"}${point.x},${point.y}`).join("");

/** A line with nothing recorded for a while is broken there, not drawn through nought. */
function unbroken(points: Array<Point | null>) {
  const runs: Point[][] = [[]];
  for (const point of points) {
    if (point) runs[runs.length - 1].push(point);
    else runs.push([]);
  }
  return runs.filter((run) => run.length > 0);
}

function LineChart({
  label,
  rest,
  periods,
  lines,
  overLine,
  mark,
  aside,
  tick = compactINR,
  figure = (line, index) => {
    const amount = index === null ? total(line.amounts) : line.amounts[index];
    return amount === null ? "None" : formatINRWhole(amount);
  },
  onOpen
}: {
  label: string;
  /** What the figures cover while no point is chosen. */
  rest: string;
  periods: TrendPeriod[];
  lines: DrawnLine[];
  /** Shades wherever the first of these lines is above the second. */
  overLine?: [string, string];
  /** A level to judge every line by, drawn across the chart and named at its side, where no line can run over the name. */
  mark?: { amount: number; name: string };
  /** One more figure beside the lines' own, worked out from them. */
  aside?: (index: number | null) => { name: string; value: string; over: boolean } | null;
  /** An amount in few letters, for the side of the chart and over a point. */
  tick?: (amount: number) => string;
  /** A line's figure at one point, or for the whole stretch. */
  figure?: (line: DrawnLine, index: number | null) => string;
  onOpen: (period: TrendPeriod, lineId: string | null) => void;
}) {
  const [ref, width] = useWidth();
  const clipId = useId();
  const [picked, setPicked] = useState<string[]>([]);
  const [hovered, setHovered] = useState<number | null>(null);
  const [chosen, setChosen] = useState<number | null>(null);
  const chosenBefore = useRef<number | null>(null);

  /* A point belongs to the stretch it was chosen in; the lines picked stay picked in the next. */
  const stretch = `${periods[0].start}:${periods.length}`;
  useEffect(() => setChosen(null), [stretch]);

  const some = picked.filter((id) => lines.some((line) => line.id === id));
  const shown = some.length ? lines.filter((line) => some.includes(line.id)) : lines;
  const pointed = hovered ?? chosen;
  const at = pointed !== null && pointed < periods.length ? pointed : null;
  const only = shown.length === 1 ? shown[0] : null;

  const narrow = width < 560;
  const height = narrow ? 236 : 320;
  const ticks = axisTicks([mark?.amount ?? 0, ...shown.flatMap((line) => line.amounts.filter((amount) => amount !== null))]);
  const [low, high] = [ticks[0], ticks[ticks.length - 1]];
  const pad = { top: 24, right: 8, bottom: 26, left: Math.max(mark?.name.length ?? 0, ...ticks.map((each) => tick(each).length)) * 7 + 12 };
  const step = Math.max(0, width - pad.left - pad.right) / periods.length;
  const x = (index: number) => pad.left + step * (index + 0.5);
  const y = (amount: number) => pad.top + ((high - amount) / (high - low)) * (height - pad.top - pad.bottom);
  /* Nothing recorded yet in a period still going on is no point at all: on the 1st, drawing nought for
     the new month sent every line off a cliff. */
  const pointsOf = (line: DrawnLine) =>
    line.amounts.map((amount, index) =>
      amount === null || (amount === 0 && periods[index].partial) ? null : { index, x: x(index), y: y(amount) }
    );
  const labelEvery = Math.max(1, Math.ceil(34 / Math.max(step, 1)));

  const indexUnder = (event: React.PointerEvent | React.MouseEvent) => {
    const left = event.clientX - event.currentTarget.getBoundingClientRect().left - pad.left;
    return Math.min(periods.length - 1, Math.max(0, Math.floor(left / step)));
  };

  const [over, under] = (overLine ?? []).map((id) => shown.find((line) => line.id === id));
  const gaps =
    over && under
      ? unbroken(pointsOf(over).map((point, index) => (under.amounts[index] === null ? null : point))).map((run) => ({
          over: run,
          under: run.map((point) => ({ ...point, y: y(under.amounts[point.index] ?? 0) }))
        }))
      : [];
  const best = only ? only.amounts.reduce<number>((found, amount, index) => ((amount ?? 0) > (only.amounts[found] ?? 0) ? index : found), 0) : -1;
  const extra = aside?.(at);
  /* A figure goes over its point, and under it in a dip, where the line is on its way up both sides. */
  const figureY = (amounts: Array<number | null>, point: Point) => {
    const here = amounts[point.index] ?? 0;
    const beside = [amounts[point.index - 1], amounts[point.index + 1]].filter((amount) => amount != null);
    const inDip = beside.length > 0 && beside.every((amount) => amount > here) && point.y + 24 < y(0);
    return inDip ? point.y + 22 : point.y - 12;
  };

  return (
    <div className="line-chart">
      <div className="line-chart-plot" ref={ref} style={{ height }}>
        {width > 0 && (
          <svg
            width={width}
            height={height}
            role="slider"
            tabIndex={0}
            aria-label={`${label}. Left and right arrows move along it.`}
            aria-valuemin={1}
            aria-valuemax={periods.length}
            aria-valuenow={(at ?? periods.length - 1) + 1}
            aria-valuetext={`${at === null ? rest : periods[at].title}: ${shown.map((line) => `${line.name} ${figure(line, at)}`).join(", ")}`}
            onPointerDown={() => {
              chosenBefore.current = chosen;
            }}
            onPointerMove={(event) => setHovered(indexUnder(event))}
            onPointerLeave={(event) => {
              // A finger that slid along the chart leaves the point it stopped at chosen; a mouse was only passing.
              if (event.pointerType !== "mouse" && hovered !== null) setChosen(hovered);
              setHovered(null);
            }}
            onClick={(event) => {
              const index = indexUnder(event);
              setChosen(chosenBefore.current === index ? null : index);
            }}
            onKeyDown={(event) => {
              const move = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
              if (event.key === "Escape") setChosen(null);
              if (!move) return;
              event.preventDefault();
              setChosen((now) => Math.min(periods.length - 1, Math.max(0, now === null ? periods.length - 1 : now + move)));
            }}
          >
            {ticks.map((each) => (
              <g key={each}>
                <line className={each === 0 ? "trend-axis" : "trend-gridline"} x1={pad.left} x2={width - pad.right} y1={y(each)} y2={y(each)} />
                {(!mark || Math.abs(y(each) - y(mark.amount)) > 14) && (
                  <text className="line-chart-word" x={pad.left - 10} y={y(each)} dy="0.32em" textAnchor="end">
                    {tick(each)}
                  </text>
                )}
              </g>
            ))}
            {periods.map(
              (period, index) =>
                // Counted back from the newest, so the last one always has its name.
                (periods.length - 1 - index) % labelEvery === 0 && (
                  <text
                    key={period.end}
                    className={`line-chart-word${index === at ? " is-at" : ""}`}
                    x={x(index)}
                    y={height - 6}
                    textAnchor="middle"
                  >
                    {period.label}
                  </text>
                )
            )}
            {at !== null && <line className="line-chart-at" x1={x(at)} x2={x(at)} y1={pad.top - 8} y2={height - pad.bottom} />}

            {mark && (
              <>
                <line className="line-chart-mark" x1={pad.left} x2={width - pad.right} y1={y(mark.amount)} y2={y(mark.amount)} />
                <text className="line-chart-word is-at" x={pad.left - 10} y={y(mark.amount)} dy="0.32em" textAnchor="end">
                  {mark.name}
                </text>
              </>
            )}

            {gaps.map((gap, index) => (
              <g key={index}>
                {/* Everything between the two lines, kept to the side above the lower one. */}
                <clipPath id={`${clipId}-${index}`}>
                  <path d={`${pathOf(gap.under)}V0H${gap.under[0].x}Z`} />
                </clipPath>
                <path
                  className="line-chart-over"
                  clipPath={`url(#${clipId}-${index})`}
                  d={`${pathOf(gap.over)}${pathOf([...gap.under].reverse()).replace("M", "L")}Z`}
                />
              </g>
            ))}

            {shown.map((line) => (
              <g key={`${line.id}:${stretch}`} style={{ color: line.color }}>
                {unbroken(pointsOf(line)).map((run) => {
                  // The stretch to a period still going on is dashed: it is not a fall, it is not finished.
                  const going = run.length > 1 && periods[run[run.length - 1].index].partial;
                  const done = going ? run.slice(0, -1) : run;
                  return (
                    <g key={run[0].index}>
                      {only && !line.dashed && run.length > 1 && (
                        <path className="line-chart-wash" d={`${pathOf(run)}V${y(0)}H${run[0].x}Z`} />
                      )}
                      {done.length > 1 &&
                        (line.dashed ? (
                          <path className="trend-line is-dashed" d={pathOf(done)} />
                        ) : (
                          <path className="trend-line" pathLength={1} d={pathOf(done)} />
                        ))}
                      {going && <path className="trend-line is-dashed" d={pathOf(run.slice(-2))} />}
                    </g>
                  );
                })}
                {!line.dashed &&
                  pointsOf(line).map(
                    (point) =>
                      point && (
                        <g key={point.index} className="chart-mark" style={{ "--i": point.index } as React.CSSProperties}>
                          <circle
                            className={over === line && (under?.amounts[point.index] ?? Infinity) < (line.amounts[point.index] ?? 0) ? "is-over" : undefined}
                            cx={point.x}
                            cy={point.y}
                            r={(narrow ? 3 : 4.5) + (point.index === at ? 1.5 : 0)}
                            strokeWidth={narrow ? 1 : 2}
                          />
                        </g>
                      )
                  )}
              </g>
            ))}
            {only &&
              pointsOf(only).map(
                (point) =>
                  point &&
                  only.amounts[point.index] !== 0 &&
                  (step >= 52 || point.index === (at ?? best)) && (
                    <text
                      key={point.index}
                      className="trend-value line-chart-value"
                      x={Math.min(width - pad.right - 18, Math.max(pad.left + 18, point.x))}
                      y={figureY(only.amounts, point)}
                      textAnchor="middle"
                    >
                      {tick(only.amounts[point.index] ?? 0)}
                    </text>
                  )
              )}
          </svg>
        )}
      </div>

      <div className="line-chart-at-head">
        <strong>{at === null ? rest : `${periods[at].title}${periods[at].partial ? ", so far" : ""}`}</strong>
        {chosen === null || !periods[chosen] ? (
          <span>Press the chart or a name</span>
        ) : (
          <span className="line-chart-at-actions">
            <button type="button" className="line-chart-open" onClick={() => onOpen(periods[chosen], only?.id ?? null)}>
              Transactions
              <ArrowRight size={14} />
            </button>
            <button type="button" className="icon-button" aria-label="Back to the totals" onClick={() => setChosen(null)}>
              <X size={16} />
            </button>
          </span>
        )}
      </div>
      <div className="line-key" role="group" aria-label="Lines shown">
        {lines.map((line) => {
          const isPicked = some.includes(line.id);
          return (
            <button
              key={line.id}
              type="button"
              className={some.length && !isPicked ? "is-off" : undefined}
              aria-pressed={isPicked}
              disabled={lines.length === 1}
              onClick={() => setPicked(isPicked ? some.filter((id) => id !== line.id) : [...some, line.id])}
            >
              <span className={`line-key-mark${line.dashed ? " is-dashed" : ""}`} style={{ color: line.color }} aria-hidden="true" />
              <span className="line-key-name">{line.name}</span>
              <strong>{figure(line, at)}</strong>
            </button>
          );
        })}
        {extra && (
          <div className={extra.over ? "is-over" : undefined}>
            <span className="line-key-name">{extra.name}</span>
            <strong>{extra.value}</strong>
          </div>
        )}
      </div>
    </div>
  );
}

/** Every figure behind a chart, one column for each period: what the chart shows, for reading off exactly. */
function PeriodTable({
  title,
  open,
  running,
  periods,
  rows
}: {
  title: string;
  open?: boolean;
  /** Each column already holds the ones before it, so there is no total or average to give. */
  running?: boolean;
  periods: TrendPeriod[];
  rows: Array<{ id: string; name: string; amounts: Array<number | null>; strong?: boolean }>;
}) {
  // The sign is said once, in the heading: on every figure it pushed the last months out of sight.
  const cell = (amount: number | null) => (amount === null ? "–" : formatINRWhole(amount).replace("₹", ""));
  return (
    <details className="period-table" open={open}>
      <summary>{title}, in ₹</summary>
      <div className="period-table-scroll" role="region" aria-label={title} tabIndex={0}>
        <table>
          <thead>
            <tr>
              <th scope="col">
                <span className="visually-hidden">Name</span>
              </th>
              {periods.map((period) => (
                <th key={period.end} scope="col" title={period.title}>
                  {period.label}
                </th>
              ))}
              {!running && (
                <>
                  <th scope="col">Total</th>
                  <th scope="col">Average</th>
                </>
              )}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} className={row.strong ? "is-strong" : undefined}>
                <th scope="row">{row.name}</th>
                {row.amounts.map((amount, index) => (
                  <td key={periods[index].end} className={!amount ? "is-nothing" : amount < 0 ? "is-over" : undefined}>
                    {cell(amount)}
                  </td>
                ))}
                {!running && (
                  <>
                    <td className={total(row.amounts) < 0 ? "is-total is-over" : "is-total"}>{cell(total(row.amounts))}</td>
                    <td className={(average(row.amounts, periods) ?? 0) < 0 ? "is-over" : undefined}>{cell(average(row.amounts, periods))}</td>
                  </>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

/** Which stretch to look at: kept by each panel for itself, and turned into what the server is asked. */
function usePeriodChoice() {
  const [mode, setMode] = useState<TrendMode>("month");
  const [year, setYear] = useState("");
  const [month, setMonth] = useState(() => new Date().toLocaleDateString("en-CA").slice(0, 7));
  const window: TrendWindow = mode === "week" ? { month } : mode === "month" && year ? { year: Number(year) } : {};
  return { mode, setMode, year, setYear, month, setMonth, window };
}

/** Loads on every change, and leaves the chart that was there in place, faded, until the next arrives. */
function useReport<T>(load: () => Promise<T>, on: unknown[]) {
  const [report, setReport] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    load()
      .then((next) => {
        if (active) setReport(next);
      })
      .catch((reason: unknown) => {
        if (active) setError(reason instanceof Error ? reason.message : "Could not load this chart.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
    // `load` is a new function each time; what it asks for is in `on`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, on);
  return { report, loading, error };
}

function PeriodControls({
  choice,
  years,
  children
}: {
  choice: ReturnType<typeof usePeriodChoice>;
  years: number[];
  children: React.ReactNode;
}) {
  const months = useMemo(() => {
    const now = new Date();
    const back = (now.getFullYear() - (years[years.length - 1] ?? now.getFullYear())) * 12 + now.getMonth();
    return Array.from({ length: back + 1 }, (_, index) =>
      new Date(now.getFullYear(), now.getMonth() - index, 1).toLocaleDateString("en-CA").slice(0, 7)
    );
  }, [years]);
  return (
    <div className="trend-controls">
      <label className="control-field toolbar-control">
        <span className="control-label">Compare</span>
        <select value={choice.mode} onChange={(event) => choice.setMode(event.target.value as TrendMode)}>
          <option value="week">Weeks</option>
          <option value="month">Months</option>
          <option value="year">Years</option>
        </select>
      </label>
      {choice.mode === "month" && (
        <label className="control-field toolbar-control">
          <span className="control-label">Year</span>
          <select value={choice.year} onChange={(event) => choice.setYear(event.target.value)}>
            <option value="">Last 12 months</option>
            {years.map((year) => (
              <option key={year} value={year}>
                {year}
              </option>
            ))}
          </select>
        </label>
      )}
      {choice.mode === "week" && (
        <label className="control-field toolbar-control">
          <span className="control-label">Month</span>
          <select value={choice.month} onChange={(event) => choice.setMonth(event.target.value)}>
            {months.map((month) => (
              <option key={month} value={month}>
                {formatMonth(month)}
              </option>
            ))}
          </select>
        </label>
      )}
      {children}
    </div>
  );
}

/** "2026", "June 2026", or "February 2026 to January 2027": the stretch on show, in words. */
function stretchName({ mode, periods, year }: TrendReport | BudgetTrendReport) {
  if (mode === "week") return formatMonth(periods[0].start.slice(0, 7));
  if (year) return String(year);
  const [first, last] = [periods[0].title, periods[periods.length - 1].title];
  return first === last ? first : `${first} to ${last}`;
}

function Loading({ label }: { label: string }) {
  return (
    <div className="skeleton-block" role="status" aria-busy="true">
      <span className="visually-hidden">{label}</span>
      <span className="skeleton-line" />
      <span className="skeleton-line" />
      <span className="skeleton-line" />
      <span className="skeleton-line" />
    </div>
  );
}

const colorOf = (slot: number | null) => (slot === null ? "var(--bar-quiet)" : `var(--line-${slot + 1})`);

type OpenTransactions = (filters: Record<string, string | undefined>) => void;
/** A built-in bucket such as "uncategorized" has no page of transactions to open. */
const openable = (id: string) => id !== "uncategorized" && !id.includes(":") && id !== "other";

export function TrendsReport({
  accountId,
  categoryTypes,
  refreshKey,
  onOpen
}: {
  accountId: string;
  categoryTypes: CategoryType[];
  refreshKey: number;
  onOpen: OpenTransactions;
}) {
  const choice = usePeriodChoice();
  const [show, setShow] = useState(EVERY_TYPE);
  const slots = useRef(new Map<string, number>());
  const { report, loading, error } = useReport<TrendReport>(
    () => Api.trendLines(choice.mode, choice.window, accountId || undefined),
    [choice.mode, choice.window.year, choice.window.month, accountId, refreshKey]
  );
  const rows = report ? trendRows(report, show) : [];
  const lines = chartLines(rows, slots.current).map((line) => ({ ...line, color: colorOf(line.slot) }));
  const showName = categoryTypes.find((type) => type.id === show)?.name;
  const unit = report ? UNIT[report.mode] : "month";

  return (
    <>
      <PeriodControls choice={choice} years={report?.years ?? []}>
        <label className="control-field toolbar-control">
          <span className="control-label">Show</span>
          <select value={show} onChange={(event) => setShow(event.target.value)}>
            <option value={EVERY_TYPE}>Every Type</option>
            <option value={IN_AND_OUT}>Inflow, outflow and saved</option>
            <optgroup label="SubTypes of one Type">
              {categoryTypes
                .filter((type) => type.subcategories.length > 0 && type.behavior !== "card_payment" && type.behavior !== "adjustment")
                .map((type) => (
                  <option key={type.id} value={type.id}>
                    {type.name}
                  </option>
                ))}
            </optgroup>
          </select>
        </label>
      </PeriodControls>

      {error ? (
        <div className="empty-state">{error}</div>
      ) : !report ? (
        <Loading label="Loading trends" />
      ) : rows.length === 0 ? (
        <div className="empty-state">
          {showName ? `No ${showName} recorded` : "Nothing recorded"} in {stretchName(report)}.
        </div>
      ) : (
        <div className="trend-body" aria-busy={loading}>
          <p className="trend-headline">{trendHeadline(report, show, showName, rows)}</p>
          <LineChart
            key={show}
            label={showName ? `${showName} by SubType` : show === IN_AND_OUT ? "Inflow, outflow and saved" : "Every Type"}
            rest={`Total, ${stretchName(report)}`}
            periods={report.periods}
            lines={lines}
            onOpen={(period, lineId) => {
              const stretch = { from: period.start, to: period.end };
              if (show === IN_AND_OUT || (show === EVERY_TYPE && !lineId)) onOpen(stretch);
              else if (show === EVERY_TYPE) onOpen({ ...stretch, typeId: lineId && openable(lineId) ? lineId : undefined });
              else onOpen({ ...stretch, typeId: show, subcategoryId: lineId && openable(lineId) ? lineId : undefined });
            }}
          />
          <PeriodTable
            title={`Every ${unit} in figures`}
            open
            periods={report.periods}
            rows={
              showName && rows.length > 1
                ? [...rows, { id: "all", name: `All ${showName}`, strong: true, amounts: report.periods.map((_, index) => total(rows.map((row) => row.amounts[index]))) }]
                : rows
            }
          />
        </div>
      )}
    </>
  );
}

/** The one thing to take from the chart, in a sentence over it. */
function trendHeadline(report: TrendReport, show: string, showName: string | undefined, rows: ReturnType<typeof trendRows>) {
  if (show === IN_AND_OUT) {
    const [inflow, outflow, saved] = rows.map((row) => total(row.amounts));
    if (inflow <= 0) return `${formatINRWhole(outflow)} went out and nothing came in.`;
    if (saved < 0) return `${formatINRWhole(-saved)} more went out than came in.`;
    return `Saved ${formatINRWhole(saved)} of the ${formatINRWhole(inflow)} that came in: ${Math.round((saved / inflow) * 100)}%.`;
  }
  const subject = show === EVERY_TYPE ? rows.find((row) => row.id === "type_expense") ?? rows[0] : null;
  const amounts = subject ? subject.amounts : report.periods.map((_, index) => total(rows.map((row) => row.amounts[index])));
  const highest = amounts.indexOf(Math.max(...amounts));
  const name = subject?.name ?? showName;
  const sum = `${name} came to ${formatINRWhole(total(amounts))}`;
  return report.periods.length === 1 ? `${sum}.` : `${sum}, the most in ${report.periods[highest].title} at ${formatINRWhole(amounts[highest])}.`;
}

export function BudgetReport({
  accountId,
  categoryTypes,
  refreshKey,
  onOpen,
  onPlan
}: {
  accountId: string;
  categoryTypes: CategoryType[];
  refreshKey: number;
  onOpen: OpenTransactions;
  onPlan: () => void;
}) {
  const choice = usePeriodChoice();
  const [budgetId, setBudgetId] = useState(EACH_BUDGET);
  const slots = useRef(new Map<string, number>());
  const { report, loading, error } = useReport<BudgetTrendReport>(
    () => Api.budgetLines(choice.mode, choice.window, accountId || undefined),
    [choice.mode, choice.window.year, choice.window.month, accountId, refreshKey]
  );
  const budgets = report?.budgets ?? [];
  /* One budget alone has nothing to be compared with, and a budget may not be there in another year. */
  const line = budgets.find((budget) => budget.id === budgetId) ?? (budgets.length > 1 ? null : budgets[0]);
  const mode = report?.mode ?? "month";
  const each = eachBudget(budgets, mode);
  const unit = report ? UNIT[report.mode] : "month";
  const wentOver = budgets
    .filter((budget) => budget.id !== "all")
    .map((budget) => ({ ...budget, over: overBudget(budget, mode) }))
    .filter((budget) => budget.over.paise > 0)
    .sort((a, b) => b.over.paise - a.over.paise);
  const openBudget = (period: TrendPeriod, budget: string | null) => {
    const [scope, id] = (budget ?? "").split(":");
    const typeId = scope === "type" ? id : categoryTypes.find((type) => type.subcategories.some((item) => item.id === id))?.id;
    onOpen({ from: period.start, to: period.end, typeId, subcategoryId: scope === "subcategory" ? id : undefined });
  };
  const leftOf = (budget: BudgetTrendLine) =>
    budget.budget.map((amount, index) => (amount === null ? null : amount - (budget.actual[index] ?? 0)));

  return (
    <>
      <PeriodControls choice={choice} years={report?.years ?? []}>
        {budgets.length > 1 && (
          <label className="control-field toolbar-control">
            <span className="control-label">Show</span>
            <select value={line?.id ?? EACH_BUDGET} onChange={(event) => setBudgetId(event.target.value)}>
              <option value={EACH_BUDGET}>Every budget, how much was used</option>
              <option value="all">All budgets together, in ₹</option>
              <optgroup label="One budget, in ₹">
                {budgets
                  .filter((budget) => budget.id !== "all")
                  .map((budget) => (
                    <option key={budget.id} value={budget.id}>
                      {budget.name}
                    </option>
                  ))}
              </optgroup>
            </select>
          </label>
        )}
      </PeriodControls>

      {error ? (
        <div className="empty-state">{error}</div>
      ) : !report ? (
        <Loading label="Loading budgets" />
      ) : budgets.length === 0 ? (
        <div className="stacked-empty-state">
          <div className="empty-state">No budgets were set for {stretchName(report)}.</div>
          <button type="button" className="secondary-action" onClick={onPlan}>
            Open Budget Planner
          </button>
        </div>
      ) : (
        <div className="trend-body" aria-busy={loading}>
          <p className="trend-headline">
            {line
              ? budgetHeadline(line, mode)
              : wentOver.length
                ? `${wentOver.length} of ${budgets.length - 1} budgets went over${mode === "week" ? "" : " at some point"}, ${wentOver[0].name} by the most: ${formatINRWhole(wentOver[0].over.paise)}.`
                : `All ${budgets.length - 1} budgets held.`}
          </p>
          {!line && (
            <LineChart
              label="How much of each budget was used"
              rest={`Used in all, ${stretchName(report)}`}
              periods={report.periods}
              lines={chartLines(
                each.map((budget) => ({ ...budget, amounts: report.periods.map((_, index) => budgetUsed(budget, mode, index)) })),
                slots.current
              ).map((drawn) => ({ ...drawn, color: colorOf(drawn.slot) }))}
              mark={{ amount: WHOLE_BUDGET, name: "Budget" }}
              tick={percent}
              figure={(drawn, index) => {
                const budget = each.find((item) => item.id === drawn.id);
                const used = budget ? budgetUsed(budget, mode, index) : null;
                return used === null ? "No budget" : percent(used);
              }}
              onOpen={openBudget}
            />
          )}
          {line && (
            <LineChart
              key={line.id}
              label={`${line.name}, budget and actual`}
              rest={`Total, ${stretchName(report)}`}
              periods={report.periods}
              lines={[
                { id: "actual", name: "Actual", amounts: line.actual, slot: 0, color: "var(--line-1)" },
                { id: "budget", name: "Budget", amounts: line.budget, slot: null, color: "var(--text-2)", dashed: true }
              ]}
              overLine={["actual", "budget"]}
              figure={(drawn, index) => {
                const amount = index === null ? cameTo(drawn.amounts, mode) : drawn.amounts[index];
                return amount === null ? "No budget" : formatINRWhole(amount);
              }}
              aside={(index) => {
                const left = index === null ? cameTo(leftOf(line), mode) : leftOf(line)[index];
                if (left === null) return null;
                return { name: left < 0 ? "Over budget" : "Left", value: formatINRWhole(Math.abs(left)), over: left < 0 };
              }}
              onOpen={(period) => openBudget(period, line.id)}
            />
          )}
          {(!line || line.id === "all") && wentOver.length > 0 && (
            <section className="went-over" aria-label="Budgets that went over">
              <h3>Went over the most</h3>
              <ul>
                {wentOver.slice(0, 5).map((budget) => (
                  <li key={budget.id}>
                    <button type="button" onClick={() => setBudgetId(budget.id)}>
                      <span>{budget.name}</span>
                      <small>
                        {mode === "week"
                          ? `${percent(budgetUsed(budget, mode) ?? 0)} used`
                          : `${budget.over.periods} of ${budget.over.of} ${unit}${budget.over.of === 1 ? "" : "s"}`}
                      </small>
                      <strong>{formatINRWhole(budget.over.paise)}</strong>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <PeriodTable
            title={line ? `Every ${unit} in figures` : `What was left of each budget, every ${unit}`}
            running={mode === "week"}
            periods={report.periods}
            rows={
              line
                ? [
                    { id: "budget", name: "Budget", amounts: line.budget },
                    { id: "actual", name: "Actual", amounts: line.actual },
                    { id: "left", name: "Left", strong: true, amounts: leftOf(line) }
                  ]
                : [
                    ...budgets.slice(1).map((budget) => ({ ...budget, amounts: leftOf(budget) })),
                    { id: "all", name: "All budgets", strong: true, amounts: leftOf(budgets[0]) }
                  ]
            }
          />
        </div>
      )}
    </>
  );
}

/** The view with a line for every budget. */
const EACH_BUDGET = "each";

const percent = (share: number) => `${Math.round(share / 100)}%`;

function budgetHeadline(line: BudgetTrendLine, mode: TrendMode) {
  const over = overBudget(line, mode);
  const unit = UNIT[mode];
  const name = line.id === "all" ? "Together, your budgets were" : `${line.name} was`;
  if (!over.periods) return over.of === 1 ? `${name} within budget.` : `${name} within budget in all ${over.of} ${unit}s that had one.`;
  return over.of === 1
    ? `${name} over budget by ${formatINRWhole(over.paise)}.`
    : `${name} over budget in ${over.periods} of ${over.of} ${unit}s, by ${formatINRWhole(over.paise)} in all.`;
}
