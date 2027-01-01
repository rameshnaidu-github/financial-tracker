/**
 * A bill one person paid and others owe part of: the sums behind Split with people.
 *
 * Kept apart from the form and the server because both need the same answers. The form shows each
 * share as it is typed, the server refuses one that does not add up, and Loans works out which
 * bills a repayment has covered.
 */

/** As many people as one bill can be split between, the one who paid included. */
export const MOST_PEOPLE_ON_A_BILL = 20;

/** The same person however the name was typed: case and stray spaces set aside. */
export function personKey(name: string) {
  return name.trim().replace(/\s+/g, " ").toLowerCase();
}

/**
 * What each person's share of a bill comes to.
 *
 * A figure somebody typed is kept, and everyone else shares what it leaves equally. Three people on
 * ₹1,000 leaves a paisa over: the first untyped share takes it, which is the person who paid when
 * they are one of the group, so nobody is asked for an odd paisa more than their friend.
 *
 * `leftPaise` is what the shares do not account for. It is only ever something other than nought
 * once every share was typed, or the typed ones already pass the bill.
 */
export function shareOut(totalPaise: number, typed: Array<number | null>): { amounts: number[]; leftPaise: number } {
  const given = typed.reduce<number>((sum, paise) => sum + (paise ?? 0), 0);
  const open = typed.filter((paise) => paise === null).length;
  const rest = Math.max(totalPaise - given, 0);
  const each = open ? Math.floor(rest / open) : 0;
  let odd = open ? rest - each * open : 0;
  const amounts = typed.map((paise) => {
    if (paise !== null) return paise;
    const share = each + odd;
    odd = 0;
    return share;
  });
  return { amounts, leftPaise: totalPaise - amounts.reduce((sum, paise) => sum + paise, 0) };
}

/** The owner's own part of a payment: all of it, less what people it was split with owe. */
export function ownSharePaise(payment: { amountPaise: number; sharedWith: Array<{ amountPaise: number }> }) {
  return payment.amountPaise - payment.sharedWith.reduce((sum, share) => sum + share.amountPaise, 0);
}

/** One line of what somebody owes: money lent outright, their share of a bill, or money they gave back. */
export type LentEntry = {
  kind: "lent" | "bill" | "repaid";
  /** The ledger entry behind it. Null for lending that was never written to the ledger. */
  transactionId: string | null;
  date: string;
  title: string | null;
  amountPaise: number;
  /** For a bill: what the whole of it came to, and how many it was split between. */
  billPaise: number | null;
  people: number | null;
  /** What is still to come back of this one. Nought on a repayment. */
  leftPaise: number;
};

/**
 * What is still owed on each line, newest first.
 *
 * Nobody says which dinner a repayment was for, so it comes off the oldest thing owed first, the
 * way a shop's running account is settled.
 */
export function settleOldestFirst(entries: Array<Omit<LentEntry, "leftPaise">>): LentEntry[] {
  let repaid = entries.reduce((sum, entry) => sum + (entry.kind === "repaid" ? entry.amountPaise : 0), 0);
  const byDate = [...entries].sort((a, b) => a.date.localeCompare(b.date));
  return byDate
    .map((entry) => {
      if (entry.kind === "repaid") return { ...entry, leftPaise: 0 };
      const covered = Math.min(repaid, entry.amountPaise);
      repaid -= covered;
      return { ...entry, leftPaise: entry.amountPaise - covered };
    })
    .reverse();
}
