import { MOST_PEOPLE_ON_A_BILL, personKey } from "../shared/split-bill.ts";
import { formatINR, parseAmountToPaise } from "./format";
import {
  addPerson,
  fewestPeople,
  lastGroup,
  newSplit,
  peopleCount,
  readSplit,
  setPeopleCount,
  setWithMe,
  type SplitDraft,
  type SplitPerson
} from "./split-draft";
import type { LentLoan } from "./types";
import { Minus, Plus, X } from "./ui-icons";

/**
 * Split with people: one bill, and who owes what part of it.
 *
 * Everyone starts on an equal share, and typing one person's amount shares the rest out again, so
 * the common case is names only. What each person owes lands on their card in Loans when it is saved.
 */
export function SplitWithPeople({
  split,
  onChange,
  amount,
  lentLoans,
  transactionId
}: {
  /** Null when the bill is not split. */
  split: SplitDraft | null;
  onChange: (split: SplitDraft | null) => void;
  /** The bill, as typed in the form's Amount field. */
  amount: string;
  lentLoans: LentLoan[];
  /** The bill being edited, whose own shares are already counted in what people owe. */
  transactionId?: string;
}) {
  return (
    <>
      <label className="vacation-check wide">
        <input
          type="checkbox"
          checked={Boolean(split)}
          onChange={(event) => onChange(event.target.checked ? newSplit() : null)}
        />
        <span>Split with people?</span>
      </label>
      {split && (
        <SplitPanel split={split} onChange={onChange} amount={amount} lentLoans={lentLoans} transactionId={transactionId} />
      )}
    </>
  );
}

function SplitPanel({
  split,
  onChange,
  amount,
  lentLoans,
  transactionId
}: {
  split: SplitDraft;
  onChange: (split: SplitDraft) => void;
  amount: string;
  lentLoans: LentLoan[];
  transactionId?: string;
}) {
  const totalPaise = parseAmountToPaise(amount);
  const { minePaise, peoplePaise, leftPaise } = readSplit(split, totalPaise);
  const owedPaise = peoplePaise.reduce((sum, paise) => sum + paise, 0);
  const count = peopleCount(split);
  const named = new Set(split.people.map((person) => personKey(person.name)));
  const known = lentLoans.filter((loan) => !named.has(personKey(loan.name))).slice(0, 6);
  const group = lastGroup(lentLoans);
  const offersGroup = group.length > 1 && group.some((name) => !named.has(personKey(name)));
  const uneven = split.mine.trim() !== "" || split.people.some((person) => person.amount.trim());

  function setPerson(key: number, change: Partial<SplitPerson>) {
    onChange({ ...split, people: split.people.map((person) => (person.key === key ? { ...person, ...change } : person)) });
  }

  return (
    <div className="split-panel wide" role="group" aria-label="Split with people">
      <div className="split-head">
        <div className="split-count">
          <button
            type="button"
            className="icon-button"
            onClick={() => onChange(setPeopleCount(split, count - 1))}
            disabled={count <= fewestPeople(split)}
            aria-label="One person fewer"
          >
            <Minus size={16} />
          </button>
          <strong aria-live="polite">{count === 1 ? "1 person" : `${count} people`}</strong>
          <button
            type="button"
            className="icon-button"
            onClick={() => onChange(setPeopleCount(split, count + 1))}
            disabled={count >= MOST_PEOPLE_ON_A_BILL}
            aria-label="One person more"
          >
            <Plus size={16} />
          </button>
        </div>
        <label className="vacation-check">
          <input type="checkbox" checked={split.withMe} onChange={(event) => onChange(setWithMe(split, event.target.checked))} />
          <span>I'm one of them</span>
        </label>
      </div>

      {/* The bill as one strip, cut where the shares fall. The figures are in the rows below. */}
      {totalPaise > 0 && leftPaise >= 0 && (
        <div className="split-strip" aria-hidden="true">
          {split.withMe && <span className="is-mine" style={{ flexGrow: minePaise }} />}
          {split.people.map((person, index) => (
            <span key={person.key} style={{ flexGrow: peoplePaise[index] }} />
          ))}
          {leftPaise > 0 && <span className="is-left" style={{ flexGrow: leftPaise }} />}
        </div>
      )}

      <div className="split-rows">
        {split.withMe && (
          <div className="split-row">
            <span className="split-you">You</span>
            <input
              className="split-amount"
              value={split.mine}
              onChange={(event) => onChange({ ...split, mine: event.target.value })}
              placeholder={formatINR(minePaise)}
              inputMode="decimal"
              aria-label="Your share"
            />
          </div>
        )}
        {split.people.map((person, index) => {
          const loan = lentLoans.find((item) => personKey(item.name) === personKey(person.name));
          const owesAlready =
            loan && loan.owedPaise > 0 && !loan.entries.some((entry) => entry.transactionId === transactionId);
          const who = person.name.trim() || `Person ${index + 1}`;
          return (
            <div className="split-row" key={person.key}>
              <input
                value={person.name}
                onChange={(event) => setPerson(person.key, { name: event.target.value })}
                placeholder="Name"
                maxLength={90}
                autoCapitalize="words"
                autoComplete="off"
                aria-label={`Person ${index + 1}, name`}
              />
              <input
                className="split-amount"
                value={person.amount}
                onChange={(event) => setPerson(person.key, { amount: event.target.value })}
                placeholder={formatINR(peoplePaise[index])}
                inputMode="decimal"
                aria-label={`${who}, share`}
              />
              <button
                type="button"
                className="icon-button"
                onClick={() => onChange({ ...split, people: split.people.filter((item) => item.key !== person.key) })}
                disabled={count <= fewestPeople(split)}
                aria-label={`Take ${who} off`}
              >
                <X size={16} />
              </button>
              {owesAlready && <small>Added to the {formatINR(loan.owedPaise)} they owe you</small>}
            </div>
          );
        })}
      </div>

      {(known.length > 0 || offersGroup) && (
        <div className="split-known">
          {offersGroup && (
            <button
              type="button"
              className="split-chip is-group"
              onClick={() => onChange(group.reduce(addPerson, split))}
            >
              Same as last time
            </button>
          )}
          {known.map((loan) => (
            <button
              type="button"
              className="split-chip"
              key={loan.id}
              onClick={() => onChange(addPerson(split, loan.name))}
              aria-label={`Add ${loan.name}`}
            >
              {loan.name}
            </button>
          ))}
        </div>
      )}

      <div className="split-foot">
        <p aria-live="polite" className={leftPaise !== 0 ? "is-off" : undefined}>
          {totalPaise <= 0
            ? "Enter the amount, and it is shared out here."
            : leftPaise < 0
              ? `The shares come to ${formatINR(-leftPaise)} more than the bill.`
              : leftPaise > 0
                ? `${formatINR(leftPaise)} is not given to anyone yet.`
                : `${formatINR(owedPaise)} comes back to you. ${
                    minePaise > 0 ? `Only your ${formatINR(minePaise)} counts as spending.` : "None of it counts as your spending."
                  }`}
        </p>
        {uneven && (
          <button
            type="button"
            className="text-action"
            onClick={() =>
              onChange({ ...split, mine: "", people: split.people.map((person) => ({ ...person, amount: "" })) })
            }
          >
            Split equally
          </button>
        )}
      </div>
    </div>
  );
}
