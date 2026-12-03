/*
 * Disti, on the Investments page.
 *
 * A lemon is drawn once round the whole screen, clockwise, starting from the top right, and is
 * then thrown away: a dustbin rises at the bottom right as the circle closes, the lemon drops in,
 * the lid shuts and the bin sinks. Unhurried, and with nothing drawn behind it: the owner asked
 * for a bigger, slower lemon and no line.
 *
 * Then the disti is certified. A seal like the one printed on a banknote is stamped in the middle
 * of the screen, its guilloché rings drawing themselves in one clockwise turn, the way the lemon
 * went, and the security thread underlines the verdict. It fades on its own, and any tap or
 * Escape sends it away sooner; the tap still reaches the page.
 *
 * It is decoration and behaves like it: it never takes a tap, it sits under every dialog, it does
 * not run in the printed report, and it does not run at all for anyone who has asked their device
 * for less motion. The verdict is also read out once to a screen reader. Every frame is written
 * straight to the elements, so React does not re-render while it plays.
 */
import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { prefersReducedMotion } from "./motion";

/* The timeline, in milliseconds from the moment the page opens. */
const APPEAR = 520;
const CIRCLE_END = APPEAR + 5600;
const BIN_RISE = CIRCLE_END - 1000;
const LID_OPEN = CIRCLE_END - 360;
const DROP_END = CIRCLE_END + 900;
const SINK_END = DROP_END + 340;
const LID_SHUT = SINK_END + 60;
const BIN_LEAVE = SINK_END + 360;
const BIN_DONE = BIN_LEAVE + 600;
/* The seal: struck as the lid shuts, held long enough to read twice, then lifted. */
const STAMP_IN = LID_SHUT + 140;
const STAMP_STRIKE = STAMP_IN + 200;
const STAMP_LAND = STAMP_IN + 360;
const STAMP_HOLD = 3500;
const STAMP_FADE = 520;
const RING_DRAW = 900;
const RING_STAGGER = 28;

const VERDICT = "Your investments are nazar-free!!";

const clamp = (value: number) => Math.min(Math.max(value, 0), 1);
const span = (t: number, from: number, to: number) => clamp((t - from) / (to - from));
const easeInOut = (p: number) => -(Math.cos(Math.PI * p) - 1) / 2;
const easeOut = (p: number) => 1 - (1 - p) ** 3;
const easeIn = (p: number) => p * p * p;
/* A short overshoot for the lemon settling into the top right, like something set down. */
const settle = (p: number) => 1 + 2.2 * (p - 1) ** 3 + 1.2 * (p - 1) ** 2;

type Geometry = {
  width: number;
  height: number;
  lemon: number;
  path: string;
  start: { x: number; y: number };
  bin: { left: number; top: number; width: number; height: number };
  seal: { left: number; top: number; size: number };
};

/** The circle, the bin and the lemon's size, worked out from the screen as it is now. */
function measure(): Geometry {
  const width = window.innerWidth;
  const height = window.innerHeight;
  const phone = width <= 720;
  /* On a phone the bar along the bottom is part of the screen the lemon must stay above. */
  const bar = document.querySelector(".mobile-nav");
  const floor = bar && getComputedStyle(bar).display !== "none" ? bar.getBoundingClientRect().top : height;
  const lemon = phone ? 64 : 84;
  const margin = phone ? 14 : 30;
  const x0 = margin + lemon / 2;
  const x1 = width - margin - lemon / 2;
  const y0 = margin + lemon / 2;
  const y1 = floor - margin - lemon / 2;
  const r = Math.min(150, (x1 - x0) / 4, (y1 - y0) / 4);
  const k = r * Math.SQRT1_2;
  const start = { x: x1 - r + k, y: y0 + r - k };
  /* Clockwise on the screen: down the right side, along the bottom, up the left, across the top
     and back round the corner it began at. */
  const path = [
    `M${start.x} ${start.y}`,
    `A${r} ${r} 0 0 1 ${x1} ${y0 + r}`,
    `L${x1} ${y1 - r}`,
    `A${r} ${r} 0 0 1 ${x1 - r} ${y1}`,
    `L${x0 + r} ${y1}`,
    `A${r} ${r} 0 0 1 ${x0} ${y1 - r}`,
    `L${x0} ${y0 + r}`,
    `A${r} ${r} 0 0 1 ${x0 + r} ${y0}`,
    `L${x1 - r} ${y0}`,
    `A${r} ${r} 0 0 1 ${start.x} ${start.y}`
  ].join(" ");
  const binWidth = phone ? 76 : 92;
  const binHeight = phone ? 87 : 106;
  /* The seal sits in the middle of the part of the screen the page uses, above any tab bar. */
  const sealSize = Math.round(Math.min(phone ? 304 : 400, width - 48, floor * 0.62));
  return {
    width,
    height,
    lemon,
    path,
    start,
    bin: { left: width - margin - binWidth, top: floor - margin - binHeight, width: binWidth, height: binHeight },
    seal: { left: (width - sealSize) / 2, top: (floor - sealSize) / 2, size: sealSize }
  };
}

export function Disti() {
  const [geometry, setGeometry] = useState<Geometry | null>(null);
  const lemon = useRef<HTMLDivElement>(null);
  const bin = useRef<HTMLDivElement>(null);
  const binFront = useRef<HTMLDivElement>(null);
  const lid = useRef<SVGGElement>(null);
  const course = useRef<SVGPathElement>(null);
  const scrim = useRef<HTMLDivElement>(null);
  const stamp = useRef<HTMLDivElement>(null);
  const face = useRef<HTMLDivElement>(null);
  const thread = useRef<HTMLSpanElement>(null);
  const said = useRef<HTMLParagraphElement>(null);
  const ids = useId().replace(/:/g, "");

  useEffect(() => {
    if (prefersReducedMotion() || document.hidden) return;
    setGeometry(measure());
  }, []);

  useEffect(() => {
    if (!geometry || !course.current) return;
    const path = course.current;
    const length = path.getTotalLength();
    const mouth = { x: geometry.bin.left + geometry.bin.width / 2, y: geometry.bin.top + geometry.bin.height * 0.18 };
    const inside = { x: mouth.x, y: geometry.bin.top + geometry.bin.height * 0.55 };
    const rings = stamp.current ? [...stamp.current.querySelectorAll<SVGPathElement>(".disti-seal-ring")] : [];
    let frame = 0;
    let begun = 0;
    let t = 0;
    /* When the seal starts to lift: after its hold, or at the first tap or Escape once it is down. */
    let lift = STAMP_LAND + STAMP_HOLD;
    let announced = false;
    const dismiss = () => {
      if (t > STAMP_STRIKE) lift = Math.min(lift, t);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") dismiss();
    };
    /* Listened to, never caught: the tap that closes the seal still lands on the page. */
    window.addEventListener("pointerdown", dismiss, { capture: true, passive: true });
    window.addEventListener("keydown", onKey);

    const draw = (now: number) => {
      if (!begun) begun = now;
      t = now - begun;
      const l = lemon.current;
      const b = bin.current;
      if (!l || !b) return;

      let x = geometry.start.x;
      let y = geometry.start.y;
      let scale = 1;
      let spin = 0;
      let opacity = 1;
      if (t < APPEAR) {
        const p = span(t, 0, APPEAR);
        y -= (1 - settle(p)) * 24;
        scale = 0.7 + 0.3 * settle(p);
        opacity = easeOut(p);
      } else if (t < CIRCLE_END) {
        const p = easeInOut(span(t, APPEAR, CIRCLE_END));
        const at = path.getPointAtLength(p * length);
        x = at.x;
        y = at.y;
        spin = p * 540;
      } else if (t < DROP_END) {
        const p = span(t, CIRCLE_END, DROP_END);
        /* Tossed up a little, then down into the bin the way a thrown thing falls. The toss is
           upward, never outward: a bigger lemon swung sideways left the edge of a phone. */
        x = geometry.start.x + (mouth.x - geometry.start.x) * easeOut(p);
        y = geometry.start.y + (mouth.y - geometry.start.y) * easeIn(p) - Math.sin(Math.PI * p) * (1 - p) * 40;
        spin = 540 + p * 160;
      } else {
        const p = easeIn(span(t, DROP_END, SINK_END));
        x = mouth.x;
        y = mouth.y + (inside.y - mouth.y) * p;
        scale = 1 - 0.25 * p;
        spin = 700;
      }
      l.style.transform = `translate(${x - geometry.lemon / 2}px, ${y - geometry.lemon / 2}px) rotate(${spin}deg) scale(${scale})`;
      l.style.opacity = t < SINK_END ? String(opacity) : "0";


      const rise = easeOut(span(t, BIN_RISE, BIN_RISE + 480));
      const leave = easeIn(span(t, BIN_LEAVE, BIN_DONE));
      const bump = t > LID_SHUT && t < LID_SHUT + 180 ? Math.sin(Math.PI * span(t, LID_SHUT, LID_SHUT + 180)) * 0.04 : 0;
      /* The back and the front of the bin are two layers with the lemon between them, so they
         move as one. */
      for (const layer of [b, binFront.current]) {
        if (!layer) continue;
        layer.style.transform = `translateY(${(1 - rise) * 28 + leave * 28}px) scale(${1 + bump}, ${1 - bump})`;
        layer.style.opacity = String(rise * (1 - leave));
      }
      const open = t < LID_SHUT ? easeOut(span(t, LID_OPEN, LID_OPEN + 280)) : 1 - easeOut(span(t, LID_SHUT, LID_SHUT + 200));
      /* Hinged on its right, so lifting it turns it clockwise on the screen. */
      if (lid.current) lid.current.style.transform = `rotate(${68 * open}deg)`;

      const s = stamp.current;
      if (s && t >= STAMP_IN - 80) {
        /* Struck: it comes down fast, presses a touch past flat, and settles, a little askew. */
        const scale =
          t < STAMP_STRIKE ? 1.16 - 0.175 * easeIn(span(t, STAMP_IN, STAMP_STRIKE)) : 0.985 + 0.015 * easeOut(span(t, STAMP_STRIKE, STAMP_LAND));
        const tilt = -7 + 3 * easeOut(span(t, STAMP_IN, STAMP_LAND));
        const away = easeInOut(span(t, lift, lift + STAMP_FADE));
        s.style.opacity = String(easeOut(span(t, STAMP_IN, STAMP_IN + 140)) * (1 - away));
        s.style.transform = `translateY(${away * 10}px) rotate(${tilt}deg) scale(${scale * (1 - 0.02 * away)})`;
        if (scrim.current) scrim.current.style.opacity = String(easeOut(span(t, STAMP_IN - 80, STAMP_IN + 260)) * (1 - away));
        rings.forEach((ring, index) => {
          const from = STAMP_IN + 160 + index * RING_STAGGER;
          ring.style.strokeDashoffset = String(1 - easeInOut(span(t, from, from + RING_DRAW)));
        });
        const words = easeOut(span(t, STAMP_IN + 260, STAMP_IN + 640));
        if (face.current) {
          face.current.style.opacity = String(words);
          face.current.style.transform = `translateY(${(1 - words) * 6}px)`;
        }
        if (thread.current) thread.current.style.transform = `scaleX(${easeInOut(span(t, STAMP_IN + 620, STAMP_IN + 1000))})`;
        if (!announced && said.current) {
          said.current.textContent = `Disti done. ${VERDICT}`;
          announced = true;
        }
      }

      if (t < Math.max(BIN_DONE, lift + STAMP_FADE)) frame = requestAnimationFrame(draw);
      else setGeometry(null);
    };
    frame = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("pointerdown", dismiss, { capture: true });
      window.removeEventListener("keydown", onKey);
    };
  }, [geometry]);

  if (!geometry) return null;
  const { bin: box, seal } = geometry;
  const today = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short" }).format(new Date());

  return createPortal(
    <>
      <div className="disti" aria-hidden="true">
        {/* The course the lemon follows. Measured, never drawn. */}
        <svg className="disti-course" width={geometry.width} height={geometry.height}>
          <path ref={course} d={geometry.path} />
        </svg>

        <div ref={bin} className="disti-bin" style={{ left: box.left, top: box.top, width: box.width, height: box.height }}>
          <Bin ids={ids} lid={lid} />
        </div>

        <div ref={lemon} className="disti-lemon" style={{ width: geometry.lemon, height: geometry.lemon }}>
          <Lemon ids={ids} />
        </div>

        {/* The front of the bin, drawn over the lemon so that the lemon goes in rather than past. */}
        <div ref={binFront} className="disti-bin disti-bin-front" style={{ left: box.left, top: box.top, width: box.width, height: box.height }}>
          <BinFront ids={ids} />
        </div>

        <div ref={scrim} className="disti-scrim" />
        <div
          ref={stamp}
          className="disti-stamp"
          style={{ left: seal.left, top: seal.top, width: seal.size, height: seal.size, ["--seal" as string]: `${seal.size}px` }}
        >
          <Seal ids={ids} />
          <div ref={face} className="disti-stamp-face">
            <span className="disti-stamp-kicker">Disti done · {today}</span>
            <span className="disti-stamp-title">
              Your investments{" "}
              <br />
              are{" "}
              <span className="disti-stamp-mark">
                nazar-free!!
                <span ref={thread} className="disti-stamp-thread" />
              </span>
            </span>
          </div>
        </div>
      </div>
      <p ref={said} className="visually-hidden" role="status" />
    </>,
    document.body
  );
}

/* The rosette: ten copies of one wave, their phases spread evenly round a full cycle, so that
   they cross into the lace band printed round the seal of a banknote. A slower second wave swells
   and narrows the band eight times round. */
const SEAL_RINGS = (() => {
  const petals = 18;
  const steps = petals * 28;
  return Array.from({ length: 10 }, (_, ring) => {
    const phase = (ring / 10) * 2 * Math.PI;
    let d = "";
    for (let step = 0; step <= steps; step += 1) {
      const turn = (step / steps) * 2 * Math.PI;
      const r = 167 + (15 + 4 * Math.cos(8 * turn)) * Math.cos(petals * turn + phase);
      d += `${step ? "L" : "M"}${(200 + r * Math.sin(turn)).toFixed(1)} ${(200 - r * Math.cos(turn)).toFixed(1)}`;
    }
    return d;
  });
})();

/** The seal: the guilloché band, two engraved rules, and a ring of microprint round the face. */
function Seal({ ids }: { ids: string }) {
  const micro = 131;
  return (
    <svg viewBox="0 0 400 400" className="disti-seal">
      <defs>
        <path id={`${ids}-micro`} d={`M200 ${200 - micro}a${micro} ${micro} 0 1 1 -.01 0`} />
      </defs>
      <g className="disti-seal-band">
        {SEAL_RINGS.map((d, index) => (
          <path key={index} className="disti-seal-ring" d={d} pathLength={1} strokeDasharray="1 1" strokeDashoffset={1} />
        ))}
      </g>
      <circle className="disti-seal-rule" cx="200" cy="200" r="194" />
      <circle className="disti-seal-rule" cx="200" cy="200" r="141" />
      <text className="disti-seal-micro">
        <textPath href={`#${ids}-micro`} textLength={2 * Math.PI * micro - 6} lengthAdjust="spacing">
          {"nazar-free · disti done · ".repeat(6)}
        </textPath>
      </text>
      <circle className="disti-seal-face" cx="200" cy="200" r="123" />
    </svg>
  );
}

/** A pale lemon, studio lit: dimpled peel, a soft highlight, a darker belly and one leaf. */
function Lemon({ ids }: { ids: string }) {
  /* One outline that narrows to a point at each end, the shape that makes it a lemon. */
  const body =
    "M3.5 32.6C5.8 31.2 8.4 30.2 10.4 27.6 13.6 18.2 22.2 12.4 32.4 12.4S51.3 18.2 54.5 27.2C56.8 29.6 59.6 30.8 61.6 32.2 59.6 33.8 56.8 35 54.6 37.6 51.4 46.4 42.8 52.4 32.4 52.4S13.5 46.4 10.4 37.8C8.4 35.2 5.8 34 3.5 32.6Z";
  return (
    <svg viewBox="0 0 64 64" className="disti-lemon-art">
      <defs>
        <radialGradient id={`${ids}-peel`} cx="38%" cy="32%" r="72%">
          <stop offset="0" stopColor="#fffbd2" />
          <stop offset="0.34" stopColor="#f6e889" />
          <stop offset="0.74" stopColor="#e3c950" />
          <stop offset="1" stopColor="#b8952a" />
        </radialGradient>
        <radialGradient id={`${ids}-belly`} cx="70%" cy="82%" r="60%">
          <stop offset="0" stopColor="#7a5e12" stopOpacity="0.38" />
          <stop offset="1" stopColor="#7a5e12" stopOpacity="0" />
        </radialGradient>
        <filter id={`${ids}-pores`} x="0" y="0" width="100%" height="100%">
          <feTurbulence type="fractalNoise" baseFrequency="1.6" numOctaves="2" seed="4" result="noise" />
          <feColorMatrix in="noise" type="matrix" values="0 0 0 0 0.45  0 0 0 0 0.36  0 0 0 0 0.05  0 0 0 -2.2 1.25" />
        </filter>
        <filter id={`${ids}-soft`}>
          <feGaussianBlur stdDeviation="2.2" />
        </filter>
        <clipPath id={`${ids}-shape`}>
          <path d={body} />
        </clipPath>
        <linearGradient id={`${ids}-leaf`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#7fa14a" />
          <stop offset="1" stopColor="#3f6a2c" />
        </linearGradient>
      </defs>
      <path d={body} fill={`url(#${ids}-peel)`} />
      <g clipPath={`url(#${ids}-shape)`}>
        <rect x="0" y="0" width="64" height="64" filter={`url(#${ids}-pores)`} opacity="0.34" />
        <path d={body} fill={`url(#${ids}-belly)`} />
        <ellipse cx="25" cy="22" rx="11" ry="5.2" fill="#fffef0" opacity="0.72" filter={`url(#${ids}-soft)`} transform="rotate(-18 25 22)" />
      </g>
      {/* The stem end: a small button, and one leaf leaving it. */}
      <circle cx="61" cy="32.2" r="1.5" fill="#8a7a2a" />
      <path d="M60.6 31.2c1.4-8.4 7.2-12.2 2.8-17.4-5.8 2.4-8 9.4-4.6 17.4Z" fill={`url(#${ids}-leaf)`} />
      <path d="M59.8 30.4c.4-5.4 1.6-10.2 3.4-15.8" fill="none" stroke="#c9dca3" strokeWidth="0.6" strokeLinecap="round" opacity="0.7" />
    </svg>
  );
}

/** The back of the bin: its dark opening, which the lemon falls into, and the lid on its hinge. */
function Bin({ ids, lid }: { ids: string; lid: React.RefObject<SVGGElement | null> }) {
  return (
    <svg viewBox="0 0 68 78" className="disti-bin-art" preserveAspectRatio="none">
      <defs>
        <linearGradient id={`${ids}-lid`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--disti-steel-light)" />
          <stop offset="1" stopColor="var(--disti-steel)" />
        </linearGradient>
      </defs>
      <ellipse cx="34" cy="15" rx="28" ry="5.2" fill="var(--disti-mouth)" />
      <g ref={lid} className="disti-lid">
        <path d="M3.8 14.6C3.8 7.4 17.6 3.6 34 3.6S64.2 7.4 64.2 14.6c0 1.2-1 1.9-2.2 1.9H6c-1.2 0-2.2-.7-2.2-1.9Z" fill={`url(#${ids}-lid)`} />
        <path d="M6 13.2c4-4.6 15.4-7 28-7" fill="none" stroke="var(--disti-rim)" strokeWidth="1.1" strokeLinecap="round" opacity="0.8" />
        <rect x="26" y="0.4" width="16" height="3.8" rx="1.9" fill="var(--disti-steel-dark)" />
      </g>
    </svg>
  );
}

/** The front of the bin, drawn over the lemon: a tapered steel body with engraved ribs. */
function BinFront({ ids }: { ids: string }) {
  return (
    <svg viewBox="0 0 68 78" className="disti-bin-art" preserveAspectRatio="none">
      <defs>
        <linearGradient id={`${ids}-steel`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="var(--disti-steel)" />
          <stop offset="0.38" stopColor="var(--disti-steel-light)" />
          <stop offset="0.62" stopColor="var(--disti-steel)" />
          <stop offset="1" stopColor="var(--disti-steel-dark)" />
        </linearGradient>
      </defs>
      <path d="M6 15c0 2.9 12.5 5.2 28 5.2S62 17.9 62 15l-4.4 55.6c-.3 3.6-3.3 6.4-7 6.4H17.4c-3.7 0-6.7-2.8-7-6.4Z" fill={`url(#${ids}-steel)`} />
      {[14, 20, 26, 32, 38, 44, 50, 56].map((x) => (
        <path key={x} d={`M${x} 25L${34 + (x - 34) * 0.84} 69`} stroke="var(--disti-rib)" strokeWidth="1.1" strokeLinecap="round" />
      ))}
      <path d="M21 22.5l2.4 49" stroke="#fff" strokeOpacity="0.16" strokeWidth="5" strokeLinecap="round" />
      <path d="M10.6 66h46.8l-.3 4.6c-.3 3.6-3.3 6.4-7 6.4H17.4c-3.7 0-6.7-2.8-7-6.4Z" fill="var(--disti-steel-dark)" opacity="0.75" />
      <path d="M6 15c0 2.9 12.5 5.2 28 5.2S62 17.9 62 15" fill="none" stroke="var(--disti-rim)" strokeWidth="1.4" />
    </svg>
  );
}
