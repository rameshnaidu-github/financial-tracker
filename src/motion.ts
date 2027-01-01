import { useCallback, useEffect, useLayoutEffect, useRef, type RefObject } from "react";

/** True when the person has asked their system for less motion. Every animation here checks it. */
export function prefersReducedMotion() {
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
}

const easeOutExpo = (t: number) => (t >= 1 ? 1 : 1 - 2 ** (-10 * t));

/** What `countTo` writes to and reads the clock from, so the animation can be driven in a test. */
export type CountHost = {
  requestAnimationFrame: (callback: (now: number) => void) => number;
  cancelAnimationFrame: (handle: number) => void;
  setTimeout: (callback: () => void, ms: number) => number;
  clearTimeout: (handle: number) => void;
  now: () => number;
  reducedMotion: () => boolean;
};

const browserHost: CountHost = {
  requestAnimationFrame: (callback) => requestAnimationFrame(callback),
  cancelAnimationFrame: (handle) => cancelAnimationFrame(handle),
  setTimeout: (callback, ms) => window.setTimeout(callback, ms),
  clearTimeout: (handle) => window.clearTimeout(handle),
  now: () => performance.now(),
  reducedMotion: prefersReducedMotion
};

/**
 * Counts `element` from `from` to `to`, and returns the function that stops it.
 *
 * Separate from the hook on purpose: the hook is React's half -- a ref, an effect, a cleanup --
 * and this is the animation. Driven with a `host`, the whole thing can be played out against a
 * fake clock, which is how the gate measures where it stops rather than waiting to see.
 */
export function countTo(
  element: { textContent: string | null },
  from: number,
  to: number,
  format: (value: number) => string,
  durationMs = 750,
  host: CountHost = browserHost
): () => void {
  const show = (next: number) => {
    element.textContent = format(next);
  };
  if (host.reducedMotion() || from === to) {
    show(to);
    return () => {};
  }

  let frame = 0;
  let settled = false;
  const start = host.now();
  const tick = (now: number) => {
    const progress = Math.min((now - start) / durationMs, 1);
    // In-between frames move in whole rupees (no flickering paise); the last frame is exact.
    const current = from + (to - from) * easeOutExpo(progress);
    show(progress < 1 ? Math.round(current / 100) * 100 : to);
    if (progress < 1) {
      frame = host.requestAnimationFrame(tick);
    } else {
      settled = true;
    }
  };
  show(from);
  frame = host.requestAnimationFrame(tick);

  /*
   * A page that is not being painted gets no animation frames, and a browser does not always
   * admit this: visibilityState can read "visible" while requestAnimationFrame is suspended,
   * which leaves the figure frozen on its first frame -- a balance of three lakh showing as
   * zero. The timer is the floor under that: a little past the animation's own length, whatever
   * the frames did or did not do, the figure shows its real value.
   */
  const floor = host.setTimeout(() => {
    if (!settled) {
      host.cancelAnimationFrame(frame);
      show(to);
    }
  }, durationMs + 300);

  return () => {
    host.clearTimeout(floor);
    host.cancelAnimationFrame(frame);
    show(to);
  };
}

/**
 * Counts the number shown in `ref` from its previous value to `value` (from 0 on first paint),
 * so a changed figure is noticed. It writes text straight to the element on each frame; React
 * never re-renders per frame, and the element must have no React-managed children.
 */
export function useCountUp(
  /* HTMLElement or SVGElement: the figure in the middle of a ring is an SVG <text>. */
  ref: RefObject<HTMLElement | SVGElement | null>,
  value: number,
  format: (value: number) => string,
  durationMs = 750
) {
  const previous = useRef<number | null>(null);
  const formatRef = useRef(format);
  formatRef.current = format;

  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const from = previous.current ?? 0;
    previous.current = value;
    return countTo(element, from, value, (next) => formatRef.current(next), durationMs);
  }, [ref, value, durationMs]);
}

/**
 * Panels that start below the fold stay parked until they scroll into view, then rise into place,
 * so a long page reads top to bottom. Re-arms when `key` changes (a new page). Nothing is hidden
 * under reduced motion or without IntersectionObserver.
 */
export function useScrollReveal(containerRef: RefObject<HTMLElement | null>, key: unknown) {
  useEffect(() => {
    const root = containerRef.current;
    if (!root || prefersReducedMotion() || typeof IntersectionObserver === "undefined") return;

    let observer: IntersectionObserver | null = null;
    // Let the page's own entrance and first data render settle before measuring positions.
    const timer = window.setTimeout(() => {
      const fold = window.innerHeight;
      const targets = [...root.querySelectorAll<HTMLElement>(".panel")].filter(
        (element) => element.getBoundingClientRect().top > fold
      );
      if (targets.length === 0) return;
      observer = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (!entry.isIntersecting) continue;
            const element = entry.target as HTMLElement;
            element.classList.remove("reveal-pending");
            element.classList.add("revealed");
            observer?.unobserve(element);
          }
        },
        { rootMargin: "0px 0px -6% 0px", threshold: 0.06 }
      );
      for (const element of targets) {
        element.classList.add("reveal-pending");
        observer.observe(element);
      }
    }, 420);

    return () => {
      window.clearTimeout(timer);
      observer?.disconnect();
      root.querySelectorAll(".reveal-pending").forEach((element) => element.classList.remove("reveal-pending"));
    };
  }, [containerRef, key]);
}

/**
 * A ref that lets an overlay fade out after React has already removed it.
 *
 * Nothing in this app keeps an overlay mounted while it closes: the parent simply stops rendering
 * it, from dozens of places. So a close was a cut -- the dialog, the sheet, the menu or the toast
 * was there, and then it was not. Rather than thread a "closing" state through every one of those
 * places, the overlay leaves a copy of itself behind as it goes, and the stylesheet plays the copy
 * out (the `[data-ghost]` rules in base.css) and the copy removes itself.
 *
 * The copy is a picture, not a second dialog: inert, hidden from assistive technology, with no
 * ids and no roles, so nothing can find it, focus it, or announce it -- a screen reader does not
 * hear the toast twice. Typed values and scroll positions are carried over, so a form does not
 * empty or jump back to the top in the moment it fades.
 *
 * Only for overlays fixed to the viewport. The copy is appended to the body, so anything placed
 * relative to an ancestor would leave from the wrong place.
 *
 * Pass it as the element's `ref`. React 19 calls the function it returns when the element goes.
 */
export function leaveOnUnmount(element: HTMLElement | null) {
  if (!element) return;
  return () => {
    // A hidden page paints nothing, and the copy would wait out its whole floor for no one.
    if (typeof document === "undefined" || document.hidden) return;
    const { ghost, scrolled } = copyForExit(element);
    /*
     * StrictMode, and any re-render that hands the same node a new ref, detaches and reattaches
     * the ref without the element ever leaving the page. By the end of the commit, a node that is
     * really gone is out of the document; one that is not, stays, and gets no copy.
     */
    queueMicrotask(() => {
      if (element.isConnected) return;
      document.body.append(ghost);
      // One dialog closing as the next opens (save, then the next one): the page is already under
      // a scrim, so the new scrim starts dark rather than fading up from nothing, and the copy's
      // own scrim is cleared by base.css. Otherwise the page flashed bright for a frame.
      if (ghost.classList.contains("modal-backdrop")) {
        for (const live of document.querySelectorAll("body > .modal-backdrop:not([data-ghost])")) {
          for (const animation of live.getAnimations()) animation.finish();
        }
      }
      for (const [node, top, left] of scrolled) {
        node.scrollTop = top;
        node.scrollLeft = left;
      }
      const remove = () => ghost.remove();
      ghost.addEventListener("animationend", (event) => {
        if (event.target === ghost) remove();
      });
      // A floor: a copy whose animation never runs must not sit over the page.
      window.setTimeout(remove, 400);
    });
  };
}

function copyForExit(element: HTMLElement) {
  const ghost = element.cloneNode(true) as HTMLElement;
  const sources = [element, ...element.querySelectorAll<HTMLElement>("*")];
  const copies = [ghost, ...ghost.querySelectorAll<HTMLElement>("*")];
  const scrolled: [HTMLElement, number, number][] = [];
  sources.forEach((source, index) => {
    const copy = copies[index];
    if (!copy) return;
    for (const name of ["id", "role", "aria-live", "aria-modal", "aria-labelledby", "aria-describedby", "data-grown"]) {
      copy.removeAttribute(name);
    }
    // cloneNode copies attributes, not what has been typed or ticked since.
    if (source instanceof HTMLInputElement && copy instanceof HTMLInputElement) {
      // A browser throws when a script names a file for a file box, and the throw would take the page down.
      if (source.type !== "file") copy.value = source.value;
      copy.checked = source.checked;
    } else if (
      (source instanceof HTMLTextAreaElement && copy instanceof HTMLTextAreaElement) ||
      (source instanceof HTMLSelectElement && copy instanceof HTMLSelectElement)
    ) {
      copy.value = source.value;
    }
    // Scroll can only be set once the copy is in the document.
    if (source.scrollTop || source.scrollLeft) scrolled.push([copy, source.scrollTop, source.scrollLeft]);
  });
  ghost.dataset.ghost = "";
  ghost.setAttribute("aria-hidden", "true");
  ghost.inert = true;
  return { ghost, scrolled };
}

/**
 * `leaveOnUnmount` for an element that also needs its own ref, as a menu does to measure itself.
 * The callback is stable, so a re-render does not detach and copy the element each time.
 */
export function useExitRef<T extends HTMLElement>(ref: { current: T | null }) {
  return useCallback(
    (node: T | null) => {
      ref.current = node;
      const leave = leaveOnUnmount(node);
      return () => {
        ref.current = null;
        leave?.();
      };
    },
    [ref]
  );
}

/*
 * A page arriving, as opposed to a page being drawn again.
 *
 * The cascade in base.css -- sections rising in order, rows settling top to bottom -- runs only
 * while the root carries data-arriving. Without that gate it ran on every mount, so a list that
 * was redrawn with the same rows blanked for a frame and arrived all over again, which says
 * something changed when nothing had. "page" means a view transition is already moving the page,
 * so the content inside only fades in order rather than moving a second and third time; "load"
 * is the first appearance, where the content's own rise is the only movement.
 *
 * The mark stays for a short window, long enough for a page's first data to land and arrive with
 * it, then lifts once nothing arriving is still moving: taking it away mid-animation would snap
 * a row to its end state.
 */
const ARRIVALS = new Set(["rise", "settle", "fade"]);
let arrivalTimer = 0;

export function markArrival(kind: "page" | "load" = "load") {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.dataset.arriving = kind;
  window.clearTimeout(arrivalTimer);
  const lift = () => {
    const moving = document
      .getAnimations()
      .some((animation) => animation.playState === "running" && ARRIVALS.has((animation as CSSAnimation).animationName));
    if (moving) {
      arrivalTimer = window.setTimeout(lift, 120);
      return;
    }
    delete root.dataset.arriving;
  };
  arrivalTimer = window.setTimeout(lift, 900);
}
