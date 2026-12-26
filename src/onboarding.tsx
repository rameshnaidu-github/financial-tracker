/*
 * What a new account is given beyond the tour: a short getting-started checklist at the top of
 * Overview, and one line on each page the first time it is opened. Both are for accounts made
 * through sign-up only (the server sets their flags then), and both go away for good once read.
 *
 * The checklist's steps are read from what the person has actually done, not ticked by hand, so a
 * step done from somewhere else still counts and nothing can be ticked without being done.
 */
import { useEffect, useState } from "react";
import { Api } from "./api";
import type { Page } from "./navigation";
import { Check, Info, X } from "./ui-icons";
import type { PageHintPage } from "../shared/finance";

type Progress = Awaited<ReturnType<typeof Api.onboarding>>;

type Step = {
  key: keyof Progress;
  title: string;
  detail: string;
  action: string;
  /** Where the action goes; Record has its own way in. */
  page: Page | "record";
};

const STEPS: Step[] = [
  {
    key: "transaction",
    title: "Record your first transaction",
    detail: "A spend, a salary, a transfer. Every total in the app comes from what you record.",
    action: "Record",
    page: "record"
  },
  {
    key: "budget",
    title: "Set a monthly budget",
    detail: "Give a category a limit, and the app says early when you are heading over it.",
    action: "Set a budget",
    page: "budgets"
  },
  {
    key: "autopay",
    title: "Add an AutoPay",
    detail: "Rent, an EMI, a subscription: money that leaves on its own, shown before it goes.",
    action: "Add an AutoPay",
    page: "subscriptions"
  },
  {
    key: "secondAccount",
    title: "Add a credit card or another account",
    detail: "With every account in, available cash and card dues are the whole picture.",
    action: "Add an account",
    page: "accounts"
  }
];

export function GettingStarted({
  refreshKey,
  onGo,
  onRecord,
  onDismiss
}: {
  /** Changes whenever something was saved, so a step done elsewhere ticks without a reload. */
  refreshKey: number;
  onGo: (page: Page) => void;
  onRecord: () => void;
  onDismiss: () => void;
}) {
  const [progress, setProgress] = useState<Progress | null>(null);

  useEffect(() => {
    let live = true;
    Api.onboarding()
      .then((value) => live && setProgress(value))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [refreshKey]);

  // Nothing until it is known: a card that loads with every step unticked and then ticks three of
  // them is a card that told the person something untrue for half a second.
  if (!progress) return null;
  const done = STEPS.filter((step) => progress[step.key]).length;
  const finished = done === STEPS.length;

  return (
    <section className="getting-started" aria-labelledby="getting-started-title">
      <header className="getting-started-head">
        <div>
          <h2 id="getting-started-title">{finished ? "You are set up" : "Get started"}</h2>
          <p>
            {finished
              ? "Everything the app needs to keep your month in view. The rest is in the menu whenever you want it."
              : "Four things that make the numbers here yours."}
          </p>
        </div>
        <span className="getting-started-count" aria-label={`${done} of ${STEPS.length} done`}>
          {done} of {STEPS.length}
        </span>
      </header>
      <div
        className="getting-started-bar"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={STEPS.length}
        aria-valuenow={done}
        aria-label="Getting started"
      >
        <span style={{ width: `${(done / STEPS.length) * 100}%` }} />
      </div>
      <ol className="getting-started-steps">
        {STEPS.map((step) => {
          const complete = progress[step.key];
          return (
            <li key={step.key} className={complete ? "done" : undefined}>
              <span className="getting-started-mark" aria-hidden="true">
                {complete ? <Check size={14} /> : null}
              </span>
              <div className="getting-started-copy">
                <strong>
                  {step.title}
                  {complete && <span className="visually-hidden"> (done)</span>}
                </strong>
                {!complete && <span>{step.detail}</span>}
              </div>
              {!complete && (
                <button
                  type="button"
                  className="secondary-action"
                  onClick={() => (step.page === "record" ? onRecord() : onGo(step.page))}
                >
                  {step.action}
                </button>
              )}
            </li>
          );
        })}
      </ol>
      <footer className="getting-started-foot">
        <button type="button" className="getting-started-dismiss" onClick={onDismiss}>
          {finished ? "Close" : "Don’t show this again"}
        </button>
      </footer>
    </section>
  );
}

/** One line, the first time a page is opened, on what the page is for and where to start. */
export const PAGE_HINTS: Record<PageHintPage, string> = {
  reports: "Reports turns what you have recorded into months and categories. Pick a period at the top to compare.",
  budgets: "Give each category a monthly limit. The planner tracks your spending against it and warns you before you go over.",
  goals: "Name what you are saving for and by when. Link a bank account or an investment and the goal fills itself.",
  subscriptions: "Add anything that leaves on its own, like rent, SIPs or Netflix. Each shows up on the day it is due.",
  insurance: "Keep each policy with its premium and renewal date, and get a reminder before it lapses.",
  vacations: "Make a trip, then record its spends against it to see what it really cost.",
  accounts: "Every bank account, credit card and food card, with its balance. Add the rest of yours here.",
  loans: "Add a loan with its EMI, and the app counts down what is left as you record each payment.",
  investments: "FDs, mutual funds, gold and more, with what you put in and what they are worth today.",
  cardEmis: "Purchases turned into EMIs on a credit card, with how many instalments are left on each."
};

export function PageHint({ page, onDismiss }: { page: PageHintPage; onDismiss: () => void }) {
  return (
    <aside className="page-hint" aria-label="About this page">
      <Info size={18} className="page-hint-icon" />
      <p>{PAGE_HINTS[page]}</p>
      <button type="button" className="icon-button page-hint-close" onClick={onDismiss} aria-label="Got it, hide this">
        <X size={16} />
      </button>
    </aside>
  );
}
