/*
 * The welcome tour: six stops, each one a part of the screen lit up with a few words beside it.
 *
 * Shown once to a new sign-up, the first time they reach the app, and again to anyone who asks for
 * it from the FAQ. It points at what is already there rather than at a picture of it, so it finds
 * its targets by `data-tour` names on the real controls, and on each stop it uses whichever copy
 * of the control is on screen: the sidebar's on a laptop, the bottom bar's or the header's on a
 * phone. A stop with nothing on screen to point at -- a section simple mode has hidden -- is left
 * out rather than shown pointing at nothing.
 *
 * It is a dialog: it holds focus, Escape ends it, the arrow keys move through it, and nothing
 * behind it can be pressed while it is up. Portalled onto the body, because page content keeps a
 * transform that would otherwise make a fixed overlay inside it land somewhere else entirely.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { prefersReducedMotion } from "./motion";
import type { Page } from "./navigation";

type TourStop = {
  id: string;
  title: string;
  body: string;
  /** `data-tour` names to point at, best first. The first one on screen is used. */
  targets: string[];
  /** Where the stop can be found if none of its targets is on screen yet. */
  page?: Page;
};

const STOPS: TourStop[] = [
  {
    id: "record",
    title: "Record a spend",
    body: "The one thing to learn first. Add money in or out the moment it happens, and every total in the app follows from it.",
    targets: ["record-bar", "record-page"],
    page: "transactions"
  },
  {
    id: "overview",
    title: "Your month at a glance",
    body: "Overview shows the cash you have this month, what has gone out and come in, and what needs you.",
    targets: ["nav-overview"],
    page: "overview"
  },
  {
    id: "transactions",
    title: "Every rupee in and out",
    body: "Transactions keeps them all, grouped by day. Search them, filter them, or switch the list to a calendar.",
    targets: ["nav-transactions"]
  },
  {
    id: "plan",
    title: "Money that is coming up",
    body: "Budget Planner, AutoPay, Insurance and Vacations: what you plan to spend, and what leaves on its own.",
    targets: ["group-Plan", "more"]
  },
  {
    id: "own",
    title: "What you have and what you owe",
    body: "Accounts, Loans, Investments and EMI, each with its balance kept up to date by what you record.",
    targets: ["group-Own-owe", "more"]
  },
  {
    id: "profile",
    title: "Your settings and help",
    body: "Your profile holds your settings. The FAQ answers how the numbers are worked out, and can show you this tour again.",
    targets: ["profile"]
  }
];

/** Room left around the lit-up control, so the outline does not sit on its edge. */
const RING = 6;
const CARD_WIDTH = 320;
const GAP = 14;
const EDGE = 12;

type Rect = { top: number; left: number; width: number; height: number };

function shown(element: Element): boolean {
  const rect = element.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0) return false;
  const style = getComputedStyle(element);
  return style.visibility !== "hidden" && style.display !== "none";
}

function findTarget(stop: TourStop): HTMLElement | null {
  for (const name of stop.targets) {
    for (const element of document.querySelectorAll<HTMLElement>(`[data-tour="${name}"]`)) {
      if (shown(element)) return element;
    }
  }
  return null;
}

/**
 * Beside a control in the left-hand sidebar, where the page to its right is free; above or below
 * anything else, where a card beside it would sit out over the page detached from it. Always
 * wholly on screen.
 */
function placeCard(target: Rect, card: { width: number; height: number }) {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const midY = target.top + target.height / 2;
  const midX = target.left + target.width / 2;
  const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), Math.max(min, max));

  const inSidebar = target.left + target.width < vw / 3;
  if (inSidebar && target.left + target.width + GAP + card.width + EDGE <= vw) {
    const top = clamp(midY - card.height / 2, EDGE, vh - card.height - EDGE);
    return { side: "right" as const, top, left: target.left + target.width + GAP, arrow: midY - top };
  }
  const left = clamp(midX - card.width / 2, EDGE, vw - card.width - EDGE);
  if (target.top - GAP - card.height >= EDGE) {
    return { side: "above" as const, top: target.top - GAP - card.height, left, arrow: midX - left };
  }
  const top = clamp(target.top + target.height + GAP, EDGE, vh - card.height - EDGE);
  return { side: "below" as const, top, left, arrow: midX - left };
}

export function WelcomeTour({
  onNavigate,
  onClose
}: {
  /** Goes to a page, for a stop whose control lives on one. */
  onNavigate: (page: Page) => void;
  /** The tour is over, whether finished or skipped. */
  onClose: () => void;
}) {
  // Decided once, at the start: the stops this screen can show. Record is always kept, because
  // where its control is not on screen it opens the page that has it.
  const stops = useMemo(() => STOPS.filter((stop) => stop.page || findTarget(stop)), []);
  const [index, setIndex] = useState(0);
  const [target, setTarget] = useState<Rect | null>(null);
  // Which control the stop found: on a phone the Plan and Own & owe sections have no button of
  // their own, and the stop then points at the one that opens them and says so.
  const [targetName, setTargetName] = useState("");
  const [cardSize, setCardSize] = useState({ width: CARD_WIDTH, height: 200 });
  const cardRef = useRef<HTMLDivElement | null>(null);
  const nextRef = useRef<HTMLButtonElement | null>(null);
  const returnFocus = useRef<Element | null>(null);
  const stop = stops[index];
  const last = index === stops.length - 1;

  useEffect(() => {
    returnFocus.current = document.activeElement;
    return () => {
      if (returnFocus.current instanceof HTMLElement) returnFocus.current.focus({ preventScroll: true });
    };
  }, []);

  /*
   * Finding this stop's control. A stop that needs a page goes there first; the page renders a
   * moment later, so the control is looked for on each frame for up to a second before the stop
   * gives up and the tour moves past it.
   */
  useEffect(() => {
    if (!stop) return;
    let frame = 0;
    let cancelled = false;
    const started = performance.now();
    if (!findTarget(stop) && stop.page) onNavigate(stop.page);
    const look = () => {
      if (cancelled) return;
      const element = findTarget(stop);
      if (element) {
        element.scrollIntoView({ block: "nearest", inline: "nearest" });
        setTargetName(element.dataset.tour ?? "");
        const rect = element.getBoundingClientRect();
        setTarget({ top: rect.top, left: rect.left, width: rect.width, height: rect.height });
        return;
      }
      if (performance.now() - started > 1000) {
        setIndex((current) => (current < stops.length - 1 ? current + 1 : current));
        if (last) onClose();
        return;
      }
      frame = requestAnimationFrame(look);
    };
    // The ring stays where it was until the next control is found, then glides there: blanking it
    // between stops would flash the whole page undimmed for a frame.
    frame = requestAnimationFrame(look);
    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
    };
    // onNavigate and onClose are fresh on every render of the app; the stop is what matters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stop]);

  // Kept on its control when the window changes size or something scrolls.
  useEffect(() => {
    if (!stop) return;
    const remeasure = () => {
      const element = findTarget(stop);
      if (!element) return;
      const rect = element.getBoundingClientRect();
      setTarget({ top: rect.top, left: rect.left, width: rect.width, height: rect.height });
    };
    window.addEventListener("resize", remeasure);
    window.addEventListener("scroll", remeasure, true);
    return () => {
      window.removeEventListener("resize", remeasure);
      window.removeEventListener("scroll", remeasure, true);
    };
  }, [stop]);

  useLayoutEffect(() => {
    const card = cardRef.current;
    if (!card) return;
    const rect = card.getBoundingClientRect();
    if (Math.abs(rect.height - cardSize.height) > 1 || Math.abs(rect.width - cardSize.width) > 1) {
      setCardSize({ width: rect.width, height: rect.height });
    }
  });

  // Focus goes to Next on every stop, so Enter carries on and a screen reader reads the new card.
  useEffect(() => {
    if (target) nextRef.current?.focus({ preventScroll: true });
  }, [index, target]);

  const next = useCallback(() => {
    if (last) onClose();
    else setIndex((current) => current + 1);
  }, [last, onClose]);
  const back = useCallback(() => setIndex((current) => Math.max(0, current - 1)), []);

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === "Escape") {
      event.preventDefault();
      onClose();
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      next();
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      back();
    } else if (event.key === "Tab") {
      // Round and round the card's own buttons: nothing behind it can be reached while it is up.
      const buttons = [...(cardRef.current?.querySelectorAll<HTMLButtonElement>("button") ?? [])];
      if (buttons.length === 0) return;
      const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
      const to = event.shiftKey ? (at <= 0 ? buttons.length - 1 : at - 1) : at === buttons.length - 1 ? 0 : at + 1;
      event.preventDefault();
      buttons[to].focus();
    }
  };

  if (!stop || typeof document === "undefined") return null;

  const ring = target && {
    top: target.top - RING,
    left: target.left - RING,
    width: target.width + RING * 2,
    height: target.height + RING * 2
  };
  const place = ring ? placeCard(ring, cardSize) : null;
  const still = prefersReducedMotion();
  const titleId = `tour-title-${stop.id}`;

  return createPortal(
    <div className={`tour ${still ? "tour-still" : ""}`} onKeyDown={onKeyDown}>
      {/* Takes every press meant for the page behind; the tour is ended from its own buttons. */}
      <div className="tour-blocker" aria-hidden="true" />
      {ring && (
        <div
          className="tour-ring"
          aria-hidden="true"
          style={{ top: ring.top, left: ring.left, width: ring.width, height: ring.height }}
        />
      )}
      <div
        ref={cardRef}
        className={`tour-card ${place ? `tour-card-${place.side}` : "tour-card-waiting"}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={`${titleId}-body`}
        style={place ? { top: place.top, left: place.left } : undefined}
      >
        {place && (
          <span
            className="tour-arrow"
            aria-hidden="true"
            style={place.side === "right" ? { top: place.arrow } : { left: place.arrow }}
          />
        )}
        <p className="tour-count">
          {index + 1} of {stops.length}
        </p>
        <h2 id={titleId}>{stop.title}</h2>
        <p id={`${titleId}-body`} className="tour-body">
          {stop.body}
          {targetName === "more" && " On this screen they sit behind this button."}
        </p>
        <div className="tour-actions">
          <button type="button" className="tour-skip" onClick={onClose}>
            {last ? "Close" : "Skip tour"}
          </button>
          <span className="tour-steps">
            {index > 0 && (
              <button type="button" className="secondary-action" onClick={back}>
                Back
              </button>
            )}
            <button ref={nextRef} type="button" className="primary-action" onClick={next}>
              {last ? "Done" : "Next"}
            </button>
          </span>
        </div>
      </div>
    </div>,
    document.body
  );
}
