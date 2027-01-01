/*
 * The calendars each page shows: AutoPay's debits, Loans' and EMIs' instalments, and the money
 * that moved each day on Transactions. Each works out its month and hands MonthCalendar the cells.
 */
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Api } from "./api";
import {
  autopayCalendar,
  dayISO,
  dayStatus,
  initialDay,
  loanCalendar,
  monthRange,
  type CalendarDays
} from "./calendar";
import { currentMonth, formatINRWhole, todayISO } from "./format";
import {
  CalendarDayHeading,
  CalendarDayItems,
  CalendarSums,
  LegendKey,
  MonthCalendar,
  type CalendarCell
} from "./month-calendar";
import type { AutopaySubscription, Loan, ScheduledPayment, Transaction } from "./types";
import { AccountTypeTile, autopayTile, LoanMark, SubscriptionMark, TransactionMark } from "./brand-logo";
import { CategoryLogo } from "./icons";

/** The EMIs and debits recorded in a month, fetched again whenever `version` changes. */
function useScheduledPayments(month: string, version: unknown) {
  const [payments, setPayments] = useState<ScheduledPayment[]>([]);
  useEffect(() => {
    let cancelled = false;
    const { from, to } = monthRange(month);
    Api.scheduledPayments(from, to)
      .then((rows) => {
        if (!cancelled) setPayments(rows);
      })
      .catch(() => {
        /* Without payments every past day reads as not recorded, which is wrong but harmless; an
           empty list is the honest fallback rather than a calendar that refuses to draw. */
        if (!cancelled) setPayments([]);
      });
    return () => {
      cancelled = true;
    };
  }, [month, version]);
  return payments;
}

/** The day picked in a month: the opening day until the reader picks one, reset on a new month. */
function usePickedDay(month: string, today: string, days: CalendarDays) {
  const [picked, setPicked] = useState<{ month: string; day: number } | null>(null);
  const day = picked?.month === month ? picked.day : initialDay(month, today, days);
  return [day, (next: number) => setPicked({ month, day: next })] as const;
}

function scheduleCells(days: CalendarDays) {
  const cells = new Map<number, CalendarCell>();
  for (const [day, items] of days) {
    cells.set(day, { amountPaise: items.reduce((sum, item) => sum + item.amountPaise, 0), status: dayStatus(items) });
  }
  return cells;
}

function sumWhere(days: CalendarDays, status: "done" | "due" | "missing") {
  return [...days.values()].flat().filter((item) => item.status === status).reduce((sum, item) => sum + item.amountPaise, 0);
}

function countLabel(count: number, one: string, many: string) {
  return count === 0 ? `No ${many} this month` : `${count} ${count === 1 ? one : many} this month`;
}

export function AutopayCalendar({ subscriptions }: { subscriptions: AutopaySubscription[] }) {
  const today = todayISO();
  const [month, setMonth] = useState(currentMonth);
  const payments = useScheduledPayments(month, subscriptions);
  const days = useMemo(() => autopayCalendar(subscriptions, month, today, payments), [subscriptions, month, today, payments]);
  const [day, setDay] = usePickedDay(month, today, days);
  const all = [...days.values()].flat();
  const missing = sumWhere(days, "missing");

  return (
    <MonthCalendar
      month={month}
      today={today}
      onMonthChange={setMonth}
      subtitle={countLabel(all.length, "debit", "debits")}
      totalPaise={all.reduce((sum, item) => sum + item.amountPaise, 0)}
      cells={scheduleCells(days)}
      selectedDay={day}
      onSelectDay={setDay}
      legend={
        <>
          <LegendKey tone="done">Taken</LegendKey>
          <LegendKey tone="due">Coming up</LegendKey>
          {missing > 0 && <LegendKey tone="missing">Not taken</LegendKey>}
          <LegendKey tone="today">Today</LegendKey>
        </>
      }
      panel={
        <>
          <CalendarDayHeading date={dayISO(month, day)} today={today} />
          <CalendarDayItems
            items={(days.get(day) ?? []).map((item) => ({
              ...item,
              mark: <SubscriptionMark subscriptionId={item.id} name={item.name} fallback={autopayTile()} />
            }))}
            empty="Nothing goes out on this day"
          />
          <CalendarSums
            rows={[
              { label: "Taken so far", paise: sumWhere(days, "done") },
              ...(missing > 0 ? [{ label: "Not taken", paise: missing, tone: "warning" as const }] : []),
              { label: "Still to come", paise: sumWhere(days, "due") }
            ]}
          />
        </>
      }
    />
  );
}

export function LoanCalendar({
  loans,
  kind,
  onRecord
}: {
  loans: Loan[];
  kind: "loan" | "card-emi";
  /** Opens the form that records a missed instalment. Loans only: a card EMI is paid with its bill. */
  onRecord?: (loan: Loan, date: string) => void;
}) {
  const today = todayISO();
  const [month, setMonth] = useState(currentMonth);
  const payments = useScheduledPayments(month, loans);
  const days = useMemo(() => loanCalendar(loans, month, today, payments, kind), [loans, month, today, payments, kind]);
  const [day, setDay] = usePickedDay(month, today, days);
  const items = days.get(day) ?? [];
  const all = [...days.values()].flat();
  const isEmi = kind === "card-emi";
  const missingItem = items.find((item) => item.status === "missing");
  const missingLoan = missingItem && loans.find((loan) => loan.id === missingItem.id);

  return (
    <MonthCalendar
      month={month}
      today={today}
      onMonthChange={setMonth}
      subtitle={isEmi ? countLabel(all.length, "EMI on your cards", "EMIs on your cards") : countLabel(all.length, "EMI", "EMIs")}
      totalPaise={all.reduce((sum, item) => sum + item.amountPaise, 0)}
      cells={scheduleCells(days)}
      selectedDay={day}
      onSelectDay={setDay}
      legend={
        <>
          <LegendKey tone="done">{isEmi ? "Billed" : "Paid"}</LegendKey>
          <LegendKey tone="due">Coming up</LegendKey>
          {!isEmi && <LegendKey tone="missing">Not recorded</LegendKey>}
          <LegendKey tone="today">Today</LegendKey>
        </>
      }
      panel={
        <>
          <CalendarDayHeading date={dayISO(month, day)} today={today} />
          <CalendarDayItems
            items={items.map((item) => {
              const loan = loans.find((candidate) => candidate.id === item.id);
              return { ...item, mark: loan ? <LoanMark loan={loan} fallback={<CategoryLogo icon={loan.subcategoryIcon} color={loan.subcategoryColor} size={28} />} /> : null };
            })}
            empty="No EMI on this day"
          />
          {missingLoan && onRecord && (
            <button type="button" className="secondary-action" onClick={() => onRecord(missingLoan, dayISO(month, day))}>
              Record payment
            </button>
          )}
          <CalendarSums
            rows={
              isEmi
                ? [
                    { label: "Billed so far", paise: sumWhere(days, "done") },
                    { label: "Still to come", paise: sumWhere(days, "due") }
                  ]
                : [
                    { label: "Paid", paise: sumWhere(days, "done") },
                    { label: "Not recorded", paise: sumWhere(days, "missing"), tone: "warning" },
                    { label: "Still to come", paise: sumWhere(days, "due") }
                  ]
            }
          />
        </>
      }
    />
  );
}

export type LedgerFilters = {
  accountId?: string;
  search?: string;
  typeId?: string;
  subcategoryId?: string;
  status?: string;
};

/**
 * Transactions by day. The month comes from the calendar, not the From and To fields; the other
 * filters still apply, so picking an account shows that account's month.
 */
export function TransactionsCalendar({
  month,
  onMonthChange,
  filters,
  refreshKey,
  onShowInList,
  hiddenIds,
  rowActions
}: {
  month: string;
  onMonthChange: (month: string) => void;
  filters: LedgerFilters;
  refreshKey: number;
  /** Switches to the list, narrowed to the picked day. */
  onShowInList: (date: string) => void;
  /** Deleted but still inside the undo window: gone from the day at once, as from the list. */
  hiddenIds: string[];
  /** The ledger's own Edit and Refund menu for a transaction, so the calendar opens the same forms. */
  rowActions: (transaction: Transaction) => ReactNode;
}) {
  const today = todayISO();
  const [daily, setDaily] = useState<Array<{ date: string; count: number; outflowPaise: number; inflowPaise: number }>>([]);
  const [rows, setRows] = useState<Transaction[] | null>(null);
  const filterKey = JSON.stringify(filters);

  useEffect(() => {
    let cancelled = false;
    Api.transactionsByDay({ ...filters, ...monthRange(month) })
      .then((result) => {
        if (!cancelled) setDaily(result);
      })
      .catch(() => {
        if (!cancelled) setDaily([]);
      });
    return () => {
      cancelled = true;
    };
    // filterKey stands for filters: the object is rebuilt each render, its contents are what count.
  }, [month, filterKey, refreshKey]);

  const days = useMemo(() => {
    const map = new Map<number, Array<{ status: null }>>();
    for (const entry of daily) map.set(Number(entry.date.slice(8, 10)), [{ status: null }]);
    return map;
  }, [daily]);
  const [picked, setPicked] = useState<{ month: string; day: number } | null>(null);
  const day = picked?.month === month ? picked.day : today.startsWith(month) ? Number(today.slice(8, 10)) : initialDay(month, today, days);
  const date = dayISO(month, day);

  useEffect(() => {
    let cancelled = false;
    setRows(null);
    Api.transactions({ ...filters, from: date, to: date, limit: 100 })
      .then((result) => {
        if (!cancelled) setRows(result);
      })
      .catch(() => {
        if (!cancelled) setRows([]);
      });
    return () => {
      cancelled = true;
    };
  }, [date, filterKey, refreshKey]);

  /* One figure a day: what it came to, in less out. Self transfers are neither, so a day of only
     those reads ₹0 rather than vanishing. */
  const cells = new Map<number, CalendarCell>();
  for (const entry of daily) {
    cells.set(Number(entry.date.slice(8, 10)), { netPaise: entry.inflowPaise - entry.outflowPaise });
  }
  const dayTotals = daily.find((entry) => entry.date === date);

  return (
    <MonthCalendar
      framed={false}
      month={month}
      today={today}
      onMonthChange={onMonthChange}
      subtitle="What each day came to: money in less money out. Pick a day to see it."
      cells={cells}
      selectedDay={day}
      onSelectDay={(next) => setPicked({ month, day: next })}
      legend={
        <>
          <LegendKey tone="gain">More in than out</LegendKey>
          <LegendKey tone="loss">More out than in</LegendKey>
          <LegendKey tone="today">Today</LegendKey>
        </>
      }
      panel={
        <>
          <CalendarDayHeading date={date} today={today} />
          {rows === null ? (
            <p className="month-calendar-empty">Loading…</p>
          ) : (
            <CalendarDayItems
              empty="Nothing recorded on this day"
              items={rows
                .filter((row) => !hiddenIds.includes(row.id))
                .map((row) => ({
                  id: row.id,
                  name: row.merchant || row.subcategoryName || row.typeName || "Transaction",
                  detail: [
                    row.subcategoryName ?? row.typeName,
                    row.accountName,
                    row.refundedPaise > 0
                      ? row.refundedPaise >= row.amountPaise
                        ? "Fully refunded"
                        : `${formatINRWhole(row.refundedPaise)} refunded`
                      : null
                  ]
                    .filter(Boolean)
                    .join(" · "),
                  amountPaise: row.amountPaise,
                  inflow: row.direction === "inflow",
                  actions: rowActions(row),
                  mark: <TransactionMark transaction={row} fallback={<AccountTypeTile type={row.accountType} />} />
                }))}
            />
          )}
          <CalendarSums
            rows={[
              { label: "Money in", paise: dayTotals?.inflowPaise ?? 0 },
              { label: "Money out", paise: dayTotals?.outflowPaise ?? 0 },
              { label: "Net this day", paise: (dayTotals?.inflowPaise ?? 0) - (dayTotals?.outflowPaise ?? 0), signed: true }
            ]}
          />
          {(dayTotals?.count ?? 0) > 0 && (
            <button type="button" className="secondary-action" onClick={() => onShowInList(date)}>
              Show in the list
            </button>
          )}
        </>
      }
    />
  );
}
