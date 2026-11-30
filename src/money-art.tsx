/*
 * The drawn parts of the interface: the engraving an Indian banknote is made of.
 *
 * Everything here is computed, not an image, so it takes the theme's ink, stays sharp at any
 * size, and loads nothing.
 */
import { useMemo } from "react";

/**
 * Chart colours, named for the notes they come from. The order is the order slices are given
 * them in, largest first: the 500's stone carries the biggest share because it is the quietest,
 * and the small slices get the hues that stay legible when they are thin.
 */
export const NOTE_COLORS = [
  "var(--note-500)",
  "var(--note-200)",
  "var(--note-50)",
  "var(--note-5)",
  "var(--note-100)",
  "var(--note-10)",
  "var(--note-2000)",
  "var(--note-20)"
] as const;

export function noteColor(index: number): string {
  return NOTE_COLORS[index % NOTE_COLORS.length];
}

/** The faces a credit card can be printed in, one per note, given out in the order cards are listed. */
export const CARD_FACES = ["2000", "50", "500", "100", "200", "20", "10", "5"] as const;

const C = 240;

/**
 * The month's seal: a guilloche with one petal for every day of the month.
 *
 * Days that have gone are inked and days still to come are blank plate, so it reads as a clock
 * hand would. The broken line is the note's security thread, and it stands at today.
 */
export function MonthSeal({ days, today }: { days: number; today: number }) {
  const rings = useMemo(() => {
    const out: Array<{ inked: string; blank: string; opacity: number }> = [];
    const steps = days * 40;
    for (let ring = 0; ring < 15; ring += 1) {
      const base = 96 + ring * 8.2;
      const swing = 15 + ring * 0.8;
      const phase = ring * (Math.PI / 15);
      let inked = "";
      let blank = "";
      for (let step = 0; step <= steps; step += 1) {
        const turn = (step / steps) * 2 * Math.PI;
        const r = base + swing * Math.cos(days * turn + phase);
        const point = `${(C + r * Math.sin(turn)).toFixed(1)} ${(C - r * Math.cos(turn)).toFixed(1)}`;
        const at = (step / steps) * days;
        if (at <= today) inked += `${inked ? "L" : "M"}${point}`;
        if (at >= today) blank += `${blank ? "L" : "M"}${point}`;
      }
      out.push({ inked, blank, opacity: 0.36 - 0.008 * ring });
    }
    return out;
  }, [days, today]);

  const angle = (Math.min(today, days) / days) * 2 * Math.PI;
  const at = (r: number) => `${(C + r * Math.sin(angle)).toFixed(1)} ${(C - r * Math.cos(angle)).toFixed(1)}`;

  return (
    <svg className="month-seal" viewBox="0 0 480 480" fill="none" aria-hidden="true">
      {rings.map((ring, index) => (
        <g key={index}>
          <path d={ring.inked} strokeOpacity={ring.opacity} />
          <path d={ring.blank} strokeOpacity={0.075} />
        </g>
      ))}
      <path className="month-seal-thread" d={`M${at(70)}L${at(236)}`} />
    </svg>
  );
}

/** The wave engraving on a payment card, different for each so two cards never share a face. */
export function CardEngraving({ seed }: { seed: number }) {
  const lines = useMemo(() => {
    const out: string[] = [];
    for (let k = 0; k < 26; k += 1) {
      let d = "";
      for (let x = 0; x <= 340; x += 4) {
        const y = 110 + (k - 13) * 9 + Math.sin(x / (26 + seed * 5) + k * 0.22 + seed) * 26 * Math.cos(x / 120 + seed);
        d += `${x ? "L" : "M"}${x} ${y.toFixed(1)}`;
      }
      out.push(d);
    }
    return out;
  }, [seed]);
  return (
    <svg className="pay-card-engraving" viewBox="0 0 340 214" preserveAspectRatio="xMidYMid slice" fill="none" aria-hidden="true">
      {lines.map((d, index) => (
        <path key={index} d={d} />
      ))}
    </svg>
  );
}

/** The product's mark: the rupee sign, cut out of a solid tile. */
export function RupeeMark() {
  return (
    <svg className="brand-mark" viewBox="0 0 28 28" aria-hidden="true">
      <rect width="28" height="28" rx="7" fill="currentColor" />
      <path d="M8.5 8h11M8.5 12h11M8.5 8c8 0 8 8 0 8l7.500 6" fill="none" stroke="var(--deep)" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
