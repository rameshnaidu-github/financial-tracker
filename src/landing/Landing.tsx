/*
 * What somebody who is signed out sees: a quiet film of a home in the morning, with the sign-in
 * form right on it, and what the app keeps for anyone who scrolls on.
 *
 * Signing in comes first. Most people who reach this page already have an account and only want
 * the form, so it is on the first screen, not at the end of a tour.
 *
 * The film is a short loop with no sound. With reduced motion asked for, or the browser asking to
 * save data, there is no film: the same scene stands still as a picture.
 *
 * The figures below are a sample household's and say so. Nobody's real money is shown before the
 * password.
 */
import { useEffect, useRef, useState } from "react";
import "../design/landing.css";
import { RupeeMark } from "../money-art";
import { prefersReducedMotion } from "../motion";
import { AUTH_COPY, SignInForm, type AuthMode } from "../sign-in-form";

type Row = { name: string; value: string; detail?: string };
type Chapter = { id: string; title: string; body: string; rows: Row[] };

const CHAPTERS: Chapter[] = [
  {
    id: "accounts",
    title: "Accounts and cards",
    body: "Every bank account, credit card and food card, with what each holds today and what each card owes.",
    rows: [
      { name: "HDFC savings", value: "₹1,84,320" },
      { name: "SBI salary", value: "₹62,410" },
      { name: "ICICI Amazon Pay card", detail: "Due 12 Dec", value: "₹18,960" },
      { name: "Pluxee food card", value: "₹3,150" }
    ]
  },
  {
    id: "spending",
    title: "Where the month went",
    body: "Every spend has a SubType, so the month splits itself, and a budget says Watch before it is crossed.",
    rows: [
      { name: "Rent", value: "₹28,000" },
      { name: "Groceries", detail: "Watch", value: "₹14,820" },
      { name: "Eating out", value: "₹6,240" },
      { name: "Fuel", value: "₹4,910" }
    ]
  },
  {
    id: "loans",
    title: "Loans and EMIs",
    body: "What is left on each loan, how many months to go and the month it closes. Card EMIs sit inside the card bill.",
    rows: [
      { name: "Home loan", detail: "142 months left", value: "₹38,12,400" },
      { name: "Car loan", detail: "19 months left", value: "₹2,96,800" },
      { name: "Phone, on the card", detail: "EMI 4 of 6", value: "₹8,400" }
    ]
  },
  {
    id: "investments",
    title: "What it is worth now",
    body: "Mutual funds, stocks, gold, PF, deposits, and kinds of your own like silver. Every payment into one lands on its holding.",
    rows: [
      { name: "Mutual funds", detail: "+12.3%", value: "₹7,18,560" },
      { name: "PF", detail: "+8.1%", value: "₹4,82,300" },
      { name: "Gold", detail: "+21.8%", value: "₹1,46,200" },
      { name: "Silver", detail: "+6.1%", value: "₹38,900" }
    ]
  },
  {
    id: "trips",
    title: "Trips, kept together",
    body: "Mark a spend as part of a trip and it adds up under the trip, while still counting in its month.",
    rows: [
      { name: "Goa, 4 days", detail: "Budget ₹45,000", value: "₹38,420" },
      { name: "Hampi weekend", value: "₹11,860" },
      { name: "Coorg", detail: "Budget ₹25,000", value: "₹22,300" }
    ]
  }
];

/** Whether the film should play: not with reduced motion, and not when the browser saves data. */
function filmAllowed() {
  if (typeof window === "undefined" || prefersReducedMotion()) return false;
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  return !connection?.saveData;
}

export default function Landing({ onSignedIn, sessionEnded = false }: { onSignedIn: () => void; sessionEnded?: boolean }) {
  const email = useRef<HTMLInputElement>(null);
  const [film] = useState(filmAllowed);
  const [playing, setPlaying] = useState(false);
  const [authMode, setAuthMode] = useState<AuthMode>("sign-in");

  /* Sent here because a session ran out mid-use: the form is already on screen, so only the
     cursor needs putting in it. */
  useEffect(() => {
    if (sessionEnded) email.current?.focus({ preventScroll: true });
  }, [sessionEnded]);

  return (
    <div className="landing">
      <section className="landing-hero">
        <div className="landing-film" aria-hidden="true">
          <img className="landing-poster" src="/film/home.webp" alt="" decoding="async" fetchPriority="high" />
          {film && (
            <video
              className={`landing-video${playing ? " is-playing" : ""}`}
              src="/film/home-loop.mp4"
              poster="/film/home.webp"
              autoPlay
              muted
              loop
              playsInline
              preload="auto"
              onPlaying={() => setPlaying(true)}
            />
          )}
        </div>

        <header className="landing-bar">
          <span className="landing-brand">
            <RupeeMark />
            Financial Tracker
          </span>
        </header>

        <div className="landing-front">
          <div className="landing-words">
            <h1>Every rupee the household has, owes and spends</h1>
            <p>
              Accounts and cards, the month’s spending, loans and EMIs, investments and trips, in one place. Each
              person’s money is theirs alone.
            </p>
          </div>

          <div className="landing-form" id="sign-in">
            <h2>{AUTH_COPY[authMode].heading}</h2>
            <p role={sessionEnded ? "status" : undefined}>
              {sessionEnded && authMode === "sign-in"
                ? "Your session ended, so nothing after that point was saved. Sign in to carry on."
                : AUTH_COPY[authMode].lead}
            </p>
            <SignInForm ref={email} onSignedIn={onSignedIn} mode={authMode} onModeChange={setAuthMode} />
          </div>
        </div>

        <a className="landing-cue" href="#what-it-keeps">
          What it keeps
        </a>
      </section>

      <main className="landing-keeps" id="what-it-keeps">
        {CHAPTERS.map((chapter) => (
          <section key={chapter.id} className="landing-chapter">
            <div className="landing-copy">
              <h2>{chapter.title}</h2>
              <p>{chapter.body}</p>
            </div>
            <dl className="landing-ledger">
              {chapter.rows.map((row) => (
                <div key={row.name} className="landing-row">
                  <dt>
                    {row.name}
                    {row.detail && <span>{row.detail}</span>}
                  </dt>
                  <dd>{row.value}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
        <p className="landing-sample">A sample household. Your own figures stay behind the sign-in.</p>
      </main>
    </div>
  );
}
