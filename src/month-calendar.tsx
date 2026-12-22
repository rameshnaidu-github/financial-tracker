/*
 * A month laid out as a grid, with an amount on each day that has one and a panel for the day
 * that is picked: the calendar on AutoPay, Loans, EMI and Transactions.
 *
 * It draws and nothing else. What falls on each day, and the panel's contents, are the page's.
 */
import { ChevronLeft, ChevronRight } from "./ui-icons";
import { useRef, type KeyboardEvent, type ReactNode } from "react";
import { formatINRWhole } from "./format";
import {
  compactRupees,
  dayISO,
  daysInMonth,
  leadingBlanks,
  monthTitle,
  relativeDay,
  shiftMonth,
  type CalendarItem,
  type CalendarStatus
} from "./calendar";

export type CalendarCell = {
  /** Money out on the day, or what is scheduled on it. */
  amountPaise?: number;
  /** Money in, shown as a second, green line. Transactions only. */
  inflowPaise?: number;
  status?: CalendarStatus | null;
  /** 1-4: how much was spent, against the rest of the month. Transactions only. */
  heat?: number;
};

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

const STATUS_WORD: Record<CalendarStatus, string> = { done: "done", due: "coming up", missing: "not recorded" };

export function MonthCalendar({
  month,
  today,
  onMonthChange,
  subtitle,
  totalPaise,
  cells,
  selectedDay,
  onSelectDay,
  legend,
  panel,
  framed = true
}: {
  month: string;
  today: string;
  onMonthChange: (month: string) => void;
  subtitle: string;
  totalPaise?: number;
  cells: Map<number, CalendarCell>;
  selectedDay: number;
  onSelectDay: (day: number) => void;
  legend: ReactNode;
  panel: ReactNode;
  /** A card of its own, or part of the card around it (Transactions). */
  framed?: boolean;
}) {
  const gridRef = useRef<HTMLDivElement>(null);
  const count = daysInMonth(month);
  const blanks = leadingBlanks(month);

  /* Arrow keys move the pick a day or a week at a time, the way a date picker does; the grid is a
     single stop in the tab order so a keyboard does not have to walk through 31 buttons. */
  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[event.key];
    let next: number | null = null;
    if (step) next = Math.min(count, Math.max(1, selectedDay + step));
    if (event.key === "Home") next = 1;
    if (event.key === "End") next = count;
    if (next === null) return;
    event.preventDefault();
    onSelectDay(next);
    requestAnimationFrame(() =>
      gridRef.current?.querySelector<HTMLButtonElement>(`[data-day="${next}"]`)?.focus()
    );
  }

  return (
    <section className={`month-calendar${framed ? " panel" : ""}`} aria-label={`${monthTitle(month)} calendar`}>
      <div className="month-calendar-head">
        <div>
          <h2 className="month-calendar-title">{monthTitle(month)}</h2>
          <p className="month-calendar-sub">{subtitle}</p>
        </div>
        <div className="month-calendar-nav">
          {totalPaise !== undefined && <span className="month-calendar-total">{formatINRWhole(totalPaise)}</span>}
          <button type="button" className="icon-button" aria-label="Previous month" onClick={() => onMonthChange(shiftMonth(month, -1))}>
            <ChevronLeft size={18} />
          </button>
          <button type="button" className="icon-button" aria-label="Next month" onClick={() => onMonthChange(shiftMonth(month, 1))}>
            <ChevronRight size={18} />
          </button>
        </div>
      </div>
      <div className="month-calendar-body">
        <div>
          <div className="month-calendar-week" aria-hidden="true">
            {WEEKDAYS.map((name) => (
              <span key={name}>{name.slice(0, 1)}</span>
            ))}
          </div>
          <div className="month-calendar-grid" ref={gridRef} onKeyDown={onKeyDown} role="group" aria-label="Days">
            {Array.from({ length: blanks }, (_, index) => (
              <span key={`blank-${index}`} className="month-calendar-cell blank" aria-hidden="true" />
            ))}
            {Array.from({ length: count }, (_, index) => {
              const day = index + 1;
              const date = dayISO(month, day);
              const cell = cells.get(day);
              const classes = ["month-calendar-cell"];
              if (date > today) classes.push("future");
              if (date === today) classes.push("today");
              if (cell?.status && cell.status !== "done") classes.push(cell.status);
              if (cell?.heat) classes.push(`heat-${cell.heat}`);
              const label = [
                new Date(`${date}T00:00:00`).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" }),
                cell?.amountPaise ? formatINRWhole(cell.amountPaise) : "",
                cell?.inflowPaise ? `${formatINRWhole(cell.inflowPaise)} in` : "",
                cell?.status ? STATUS_WORD[cell.status] : "",
                date === today ? "today" : ""
              ]
                .filter(Boolean)
                .join(", ");
              return (
                <button
                  key={day}
                  type="button"
                  data-day={day}
                  className={classes.join(" ")}
                  aria-label={label}
                  aria-pressed={day === selectedDay}
                  tabIndex={day === selectedDay ? 0 : -1}
                  onClick={() => onSelectDay(day)}
                >
                  <span className="month-calendar-day">{day}</span>
                  {cell?.status === "done" && <span className="month-calendar-tick" aria-hidden="true" />}
                  {(cell?.amountPaise || cell?.inflowPaise) ? (
                    <span className="month-calendar-amount">
                      {cell.amountPaise ? compactRupees(cell.amountPaise) : ""}
                      {cell.inflowPaise ? <small>+{compactRupees(cell.inflowPaise)}</small> : null}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
          <div className="month-calendar-legend">{legend}</div>
        </div>
        <aside className="month-calendar-panel" aria-live="polite">
          {panel}
        </aside>
      </div>
    </section>
  );
}

/** The heading of the day panel: "Thu, 24 Dec" and "In 2 days". */
export function CalendarDayHeading({ date, today }: { date: string; today: string }) {
  return (
    <>
      <h3 className="month-calendar-date">
        {new Date(`${date}T00:00:00`).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" })}
      </h3>
      <p className="month-calendar-when">{relativeDay(date, today)}</p>
    </>
  );
}

/** What falls on the picked day: name, a quiet line under it, the amount. */
export function CalendarDayItems({
  items,
  empty = "Nothing on this day"
}: {
  items: Array<Pick<CalendarItem, "id" | "name" | "detail" | "amountPaise"> & { status?: CalendarStatus; inflow?: boolean }>;
  empty?: string;
}) {
  if (!items.length) return <p className="month-calendar-empty">{empty}</p>;
  return (
    <ul className="month-calendar-items">
      {items.map((item) => (
        <li key={item.id}>
          <strong>{item.name}</strong>
          <span className={`month-calendar-item-amount${item.inflow ? " in" : ""}`}>
            {item.inflow ? "+" : ""}
            {formatINRWhole(item.amountPaise)}
          </span>
          <small className={item.status && item.status !== "done" ? item.status : undefined}>{item.detail}</small>
        </li>
      ))}
    </ul>
  );
}

/** The few totals under the day's list: Taken so far, Still to come and the like. */
export function CalendarSums({ rows }: { rows: Array<{ label: string; paise: number; tone?: "warning" }> }) {
  return (
    <dl className="month-calendar-sums">
      {rows.map((row) => (
        <div key={row.label} className={row.tone}>
          <dt>{row.label}</dt>
          <dd>{formatINRWhole(row.paise)}</dd>
        </div>
      ))}
    </dl>
  );
}

/** One swatch and its word, for the line under the grid. */
export function LegendKey({ tone, children }: { tone: "done" | "due" | "missing" | "today" | "in"; children: ReactNode }) {
  return (
    <span className="month-calendar-key">
      <i className={tone} aria-hidden="true" />
      {children}
    </span>
  );
}

/** The four steps of spending shade, least to most, for the Transactions legend. */
export function HeatKey({ children }: { children: ReactNode }) {
  return (
    <span className="month-calendar-key">
      {[1, 2, 3, 4].map((level) => (
        <i key={level} className={`heat-${level}`} aria-hidden="true" />
      ))}
      {children}
    </span>
  );
}
