import { MOST_PEOPLE_ON_A_BILL, ownSharePaise, personKey, shareOut, type LentEntry } from "../shared/split-bill.ts";
import { formatINR, formatShortDate, parseAmountToPaise } from "./format.ts";
import type { LentLoan, Transaction } from "./types.ts";

/**
 * Split with people, as it is being filled in. Kept out of the component so the sums and the
 * wording can be tested without a browser.
 */
export type SplitPerson = { key: number; name: string; amount: string };

/** A blank amount means an equal share of whatever the typed ones leave. */
export type SplitDraft = { withMe: boolean; mine: string; people: SplitPerson[] };

function blankPerson(people: SplitPerson[]): SplitPerson {
  return { key: Math.max(0, ...people.map((person) => person.key)) + 1, name: "", amount: "" };
}

/** The row to take away first: the last one nobody has written in. */
function lastUnused(people: SplitPerson[]) {
  return people.map((person) => !person.name.trim() && !person.amount.trim()).lastIndexOf(true);
}

export function newSplit(): SplitDraft {
  return { withMe: true, mine: "", people: [blankPerson([])] };
}

export function peopleCount(split: SplitDraft) {
  return split.people.length + (split.withMe ? 1 : 0);
}

/** The fewest a bill can be split between: the owner and somebody, or just somebody. */
export function fewestPeople(split: SplitDraft) {
  return split.withMe ? 2 : 1;
}

export function setPeopleCount(split: SplitDraft, count: number): SplitDraft {
  const total = Math.min(Math.max(count, fewestPeople(split)), MOST_PEOPLE_ON_A_BILL);
  const wanted = total - (split.withMe ? 1 : 0);
  const people = [...split.people];
  while (people.length < wanted) people.push(blankPerson(people));
  while (people.length > wanted) {
    const unused = lastUnused(people);
    people.splice(unused >= 0 ? unused : people.length - 1, 1);
  }
  return { ...split, people };
}

/** In or out of the group. Five people stay five, as long as that costs nobody already named. */
export function setWithMe(split: SplitDraft, withMe: boolean): SplitDraft {
  const people = [...split.people];
  if (!withMe) {
    people.push(blankPerson(people));
  } else if (people.length > 1 && lastUnused(people) >= 0) {
    people.splice(lastUnused(people), 1);
  }
  return setPeopleCount({ withMe, mine: "", people }, people.length + (withMe ? 1 : 0));
}

/** Puts a name in the first empty row, or in a row of its own when there is none. */
export function addPerson(split: SplitDraft, name: string): SplitDraft {
  if (split.people.some((person) => personKey(person.name) === personKey(name))) return split;
  const empty = split.people.find((person) => !person.name.trim());
  if (empty) {
    return { ...split, people: split.people.map((person) => (person === empty ? { ...person, name } : person)) };
  }
  if (peopleCount(split) >= MOST_PEOPLE_ON_A_BILL) return split;
  return { ...split, people: [...split.people, { ...blankPerson(split.people), name }] };
}

export type SplitReading = {
  minePaise: number;
  /** One for each row, in the order they are shown. */
  peoplePaise: number[];
  /** What the shares miss the bill by: above nought is unaccounted for, below is too much. */
  leftPaise: number;
  sharedWith: Array<{ name: string; amountPaise: number }>;
  /** Why this cannot be saved as it stands. */
  problem: string | null;
};

export function readSplit(split: SplitDraft, totalPaise: number): SplitReading {
  const typed = (text: string) => (text.trim() ? parseAmountToPaise(text) : null);
  const { amounts, leftPaise } = shareOut(totalPaise, [
    ...(split.withMe ? [typed(split.mine)] : []),
    ...split.people.map((person) => typed(person.amount))
  ]);
  const minePaise = split.withMe ? amounts[0] : 0;
  const peoplePaise = split.withMe ? amounts.slice(1) : amounts;
  const sharedWith = split.people.map((person, index) => ({
    name: person.name.trim().replace(/\s+/g, " "),
    amountPaise: peoplePaise[index]
  }));

  const keys = sharedWith.map((share) => personKey(share.name));
  const twice = sharedWith.find((_, index) => keys.indexOf(keys[index]) !== index);
  const nothing = sharedWith.find((share) => share.amountPaise <= 0);
  const problem =
    totalPaise <= 0
      ? "Enter the amount of the bill."
      : sharedWith.some((share) => share.name.length < 2)
        ? "Name everyone you split it with, or make it fewer people."
        : twice
          ? `${twice.name} is there twice. Give each person one share.`
          : leftPaise < 0
            ? `The shares come to ${formatINR(-leftPaise)} more than the bill.`
            : leftPaise > 0
              ? `${formatINR(leftPaise)} of the bill is not given to anyone yet.`
              : nothing
                ? `Give ${nothing.name} an amount, or take them off.`
                : null;
  return { minePaise, peoplePaise, leftPaise, sharedWith, problem };
}

/** A saved bill opened again. Equal shares stay open, so a corrected amount shares out afresh. */
export function splitFromBill(bill: Pick<Transaction, "amountPaise" | "sharedWith">): SplitDraft | null {
  if (!bill.sharedWith.length) return null;
  const minePaise = ownSharePaise(bill);
  const withMe = minePaise > 0;
  const saved = [...(withMe ? [minePaise] : []), ...bill.sharedWith.map((share) => share.amountPaise)];
  const equal = shareOut(bill.amountPaise, saved.map(() => null)).amounts.every((paise, index) => paise === saved[index]);
  const shown = (paise: number) => (equal ? "" : (paise / 100).toFixed(2));
  return {
    withMe,
    mine: withMe ? shown(minePaise) : "",
    people: bill.sharedWith.map((share, index) => ({ key: index + 1, name: share.name, amount: shown(share.amountPaise) }))
  };
}

/** Everyone on the last bill that was split, so the same table of friends is one tap next time. */
export function lastGroup(loans: LentLoan[]): string[] {
  const bills = loans.flatMap((loan) =>
    loan.entries.filter((entry) => entry.kind === "bill").map((entry) => ({ name: loan.name, entry }))
  );
  const newest = bills.reduce<LentEntry | null>((last, { entry }) => (!last || entry.date > last.date ? entry : last), null);
  return newest ? bills.filter(({ entry }) => entry.transactionId === newest.transactionId).map(({ name }) => name) : [];
}

/** The message Ask sends: what is owed, and which bills it came from. */
export function askMessage(loan: Pick<LentLoan, "name" | "owedPaise" | "entries">): string {
  const open = loan.entries.filter((entry) => entry.leftPaise > 0).reverse();
  const lines = open.map((entry) => {
    const what = entry.kind === "bill" ? (entry.title ?? "Bill") : "Money lent";
    const part =
      entry.leftPaise < entry.amountPaise
        ? ` (left of ${formatINR(entry.amountPaise)})`
        : entry.billPaise && entry.people
          ? ` (${formatINR(entry.billPaise)} between ${entry.people})`
          : "";
    return `- ${what}, ${formatShortDate(entry.date)}: ${formatINR(entry.leftPaise)}${part}`;
  });
  return [`Hi ${loan.name}, a reminder of ${formatINR(loan.owedPaise)} between us:`, ...lines, "You can send it whenever it suits you. Thank you!"].join("\n");
}
