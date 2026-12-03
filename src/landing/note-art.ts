/*
 * The landing page's note, engraved: both faces, drawn on canvases that become its textures.
 *
 * It is the app's own note and nobody else's. There is no bank, no portrait and no
 * denomination on it, only the parts a banknote is made of (underprint, border, a seal, a
 * windowed thread, a watermark, microprint, a serial number), each standing for one section of
 * the app and inked in that section's note colour.
 *
 * Everything is drawn in one logical space of 2350 x 1000, the note's own proportions, and
 * scaled to whatever resolution the device can afford. The regions' positions are exported, so
 * the scene can aim the camera at the same places the drawing put them.
 */

export const NOTE_W = 2350;
export const NOTE_H = 1000;

/** Where each section lives on the note, in drawing units. The back is drawn as you read it. */
export const REGIONS = {
  seal: { x: 520, y: 520 },
  ladder: { x: 1130, y: 560 },
  thread: { x: 1410, y: 500 },
  window: { x: 1930, y: 470 },
  vignette: { x: 520, y: 520 },
  /** The clear panel on the back that the sign-in form sits on. */
  panel: { left: 1010, top: 120, right: 2230, bottom: 880 }
} as const;

export type Palette = {
  dark: boolean;
  paper: string;
  clear: string;
  ink: string;
  stone: string;
  thread: string;
  accounts: string;
  spending: string;
  loans: string;
  investments: string;
  trips: string;
  font: string;
};

/** The app's tokens, read from the page so the note is always in the theme the app is in. */
export function readPalette(): Palette {
  const css = getComputedStyle(document.documentElement);
  const v = (name: string) => css.getPropertyValue(name).trim();
  const dark = document.documentElement.dataset.theme === "dark";
  return {
    dark,
    paper: dark ? v("--raised") : v("--page"),
    clear: dark ? "#2b2d2b" : "#fdfdfa",
    ink: v("--ink"),
    stone: v("--note-500"),
    thread: v("--thread"),
    accounts: v("--thread"),
    spending: v("--note-200"),
    loans: v("--note-2000"),
    investments: v("--note-5"),
    trips: v("--note-50"),
    font: '"Anek Latin Variable", "Anek Latin", system-ui, sans-serif'
  };
}

type Ctx = CanvasRenderingContext2D;

function canvasFor(width: number) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = Math.round((width * NOTE_H) / NOTE_W);
  const ctx = canvas.getContext("2d")!;
  ctx.scale(canvas.width / NOTE_W, canvas.height / NOTE_H);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  return { canvas, ctx };
}

function alpha(color: string, a: number) {
  return `color-mix(in srgb, ${color} ${Math.round(a * 100)}%, transparent)`;
}

/** Variable-font weight and width, set the long way: the shorthand alone drops them. */
function setFont(ctx: Ctx, p: Palette, size: number, weight = 500, stretch: CanvasFontStretch = "normal") {
  ctx.font = `${weight} ${size}px ${p.font}`;
  ctx.fontStretch = stretch;
  ctx.fontKerning = "normal";
}

/** The fine wave lines printed under everything, as on the plate of a payment card. */
function underprint(ctx: Ctx, p: Palette, seed: number) {
  ctx.lineWidth = 1.1;
  for (let k = 0; k < 92; k += 1) {
    ctx.strokeStyle = alpha(k % 3 === 0 ? p.trips : p.stone, p.dark ? 0.2 : 0.17);
    ctx.beginPath();
    for (let x = 0; x <= NOTE_W; x += 6) {
      const y =
        (k / 91) * NOTE_H +
        Math.sin(x / (118 + seed * 9) + k * 0.19 + seed) * 22 * Math.cos(x / 410 + seed * 0.7) +
        Math.sin(x / 37 + k) * 2.2;
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
}

/** The border: two hairlines with a guilloche chain between them, all the way round. */
function border(ctx: Ctx, p: Palette) {
  const outer = 34;
  const inner = 76;
  ctx.strokeStyle = alpha(p.ink, p.dark ? 0.5 : 0.62);
  ctx.lineWidth = 1.6;
  ctx.strokeRect(outer, outer, NOTE_W - outer * 2, NOTE_H - outer * 2);
  ctx.lineWidth = 1.1;
  ctx.strokeRect(inner, inner, NOTE_W - inner * 2, NOTE_H - inner * 2);

  const mid = (outer + inner) / 2;
  const amp = (inner - outer) / 2 - 5;
  const perimeter = 2 * (NOTE_W - mid * 2) + 2 * (NOTE_H - mid * 2);
  const point = (d: number, offset: number): [number, number] => {
    const w = NOTE_W - mid * 2;
    const h = NOTE_H - mid * 2;
    if (d < w) return [mid + d, mid + offset];
    if (d < w + h) return [NOTE_W - mid - offset, mid + d - w];
    if (d < 2 * w + h) return [NOTE_W - mid - (d - w - h), NOTE_H - mid - offset];
    return [mid + offset, NOTE_H - mid - (d - 2 * w - h)];
  };
  for (let strand = 0; strand < 4; strand += 1) {
    ctx.strokeStyle = alpha(strand < 2 ? p.stone : p.ink, p.dark ? 0.55 : 0.5);
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let d = 0; d <= perimeter; d += 2) {
      const offset = amp * Math.sin((d / perimeter) * Math.PI * 2 * 160 + (strand * Math.PI) / 2) * (strand % 2 ? 0.55 : 1);
      const [x, y] = point(d, offset);
      if (d === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
}

/** Investments: the seal, a lathe rosette. Its rupee is cut in `lettering`. */
function seal(ctx: Ctx, p: Palette) {
  const { x: cx, y: cy } = REGIONS.seal;
  const petals = 24;
  for (let ring = 0; ring < 22; ring += 1) {
    const base = 118 + ring * 10.5;
    const swing = 16 + ring * 0.9;
    const phase = ring * (Math.PI / 22);
    const inner = ring < 13;
    ctx.strokeStyle = alpha(inner ? p.investments : p.stone, (inner ? 0.9 : 0.62) - ring * 0.012);
    ctx.lineWidth = inner ? 1.4 : 1.1;
    ctx.beginPath();
    const steps = petals * 48;
    for (let step = 0; step <= steps; step += 1) {
      const turn = (step / steps) * Math.PI * 2;
      const r = base + swing * Math.cos(petals * turn + phase);
      const x = cx + r * Math.sin(turn);
      const y = cy - r * Math.cos(turn);
      if (step === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
}

/** Loans: the EMI ladder, a balance stepping down month by month, cut in hatched columns. */
function ladder(ctx: Ctx, p: Palette) {
  const left = 905;
  const baseline = 760;
  const months = 36;
  const width = 450;
  const pitch = width / months;
  for (let m = 0; m < months; m += 1) {
    const left_owed = 1 - m / months;
    const height = 40 + 300 * Math.pow(left_owed, 1.25);
    const x = left + m * pitch;
    ctx.strokeStyle = alpha(p.loans, 0.85);
    ctx.lineWidth = 1.1;
    // Hatched, not filled: an engraver has lines, not ink fills.
    for (let hx = x + 2; hx < x + pitch - 3; hx += 3.2) {
      ctx.beginPath();
      ctx.moveTo(hx, baseline);
      ctx.lineTo(hx, baseline - height);
      ctx.stroke();
    }
  }
  ctx.strokeStyle = alpha(p.ink, 0.6);
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(left - 10, baseline + 6);
  ctx.lineTo(left + width + 10, baseline + 6);
  ctx.stroke();
  // Microprint under the ladder: the schedule itself, too small to read without leaning in.
  ctx.fillStyle = alpha(p.loans, 0.9);
  setFont(ctx, p, 11, 500);
  let line = "";
  for (let m = 1; m <= 36; m += 1) line += `EMI ${String(m).padStart(2, "0")}/36  `;
  ctx.save();
  ctx.beginPath();
  ctx.rect(left - 10, baseline + 12, width + 20, 40);
  ctx.clip();
  ctx.fillText(line, left - 10, baseline + 26);
  ctx.fillText(line.split("  ").reverse().join("  "), left - 10, baseline + 42);
  ctx.restore();
}

/** Accounts: the windowed thread, with the kinds of account printed in its windows. */
function thread(ctx: Ctx, p: Palette) {
  const x = REGIONS.thread.x;
  const half = 13;
  // Under the paper, seen faintly between the windows.
  ctx.fillStyle = alpha(p.thread, 0.22);
  ctx.fillRect(x - half + 4, 40, half * 2 - 8, NOTE_H - 80);
  const words = ["SAVINGS", "SALARY", "CARD", "FOOD CARD", "SAVINGS", "SALARY", "CARD"];
  setFont(ctx, p, 15, 600, "expanded");
  let y = 60;
  let i = 0;
  while (y < NOTE_H - 120) {
    const length = 104;
    ctx.fillStyle = p.thread;
    ctx.fillRect(x - half, y, half * 2, length);
    ctx.save();
    ctx.translate(x + 5, y + length / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillStyle = p.dark ? "#0f100f" : "#f7f7f3";
    ctx.textAlign = "center";
    ctx.fillText(words[i % words.length], 0, 0);
    ctx.restore();
    y += length + 34;
    i += 1;
  }
}

/** Spending: the watermark window, clear paper with the month's petals showing through. */
function watermark(ctx: Ctx, p: Palette) {
  const { x: cx, y: cy } = REGIONS.window;
  const rx = 250;
  const ry = 330;
  // Clear paper, unprinted: the underprint stops at the window's edge.
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
  ctx.fillStyle = p.clear;
  ctx.fill();
  ctx.restore();

  // One petal per kind of spend, as long as its share of the month.
  const shares = [0.46, 0.24, 0.1, 0.08, 0.06, 0.04, 0.02];
  let start = -Math.PI / 2;
  shares.forEach((share, index) => {
    const sweep = share * Math.PI * 2;
    const length = 120 + 140 * Math.sqrt(share / shares[0]);
    const middle = start + sweep / 2;
    ctx.strokeStyle = alpha(p.spending, index === 0 ? 0.62 : 0.5);
    ctx.lineWidth = 1.1;
    // Each petal is a fan of fine lines, the way a watermark's shading is.
    const lines = Math.max(6, Math.round(sweep * 26));
    for (let l = 0; l <= lines; l += 1) {
      const a = start + (sweep * l) / lines;
      const bow = Math.sin((l / lines) * Math.PI);
      const r = 26 + (length - 26) * (0.35 + 0.65 * bow);
      ctx.beginPath();
      ctx.moveTo(cx + 26 * Math.cos(middle), cy + 26 * Math.sin(middle));
      ctx.quadraticCurveTo(
        cx + r * 0.62 * Math.cos(middle),
        cy + r * 0.62 * Math.sin(middle),
        cx + r * Math.cos(a),
        cy + r * Math.sin(a)
      );
      ctx.stroke();
    }
    start += sweep;
  });
  ctx.strokeStyle = alpha(p.stone, 0.45);
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx - 6, ry - 6, 0, 0, Math.PI * 2);
  ctx.setLineDash([2, 6]);
  ctx.stroke();
  ctx.setLineDash([]);
}

/** A serial number whose digits grow, as a note's do. */
function serial(ctx: Ctx, p: Palette, text: string, x: number, y: number, from: number) {
  ctx.fillStyle = alpha(p.loans, 0.92);
  let at = x;
  [...text].forEach((ch, index) => {
    const size = from + index * 2.2;
    setFont(ctx, p, size, 600);
    ctx.fillText(ch, at, y);
    at += ctx.measureText(ch).width + 2;
  });
}

function lettering(ctx: Ctx, p: Palette) {
  ctx.fillStyle = p.ink;
  // Kept clear of the thread: nothing on the note is printed through it.
  setFont(ctx, p, 50, 500, "expanded");
  ctx.textBaseline = "alphabetic";
  ctx.fillText("Financial Tracker", 902, 212);
  ctx.fillStyle = alpha(p.ink, 0.62);
  setFont(ctx, p, 19, 500, "expanded");
  ctx.fillText("ONE HOUSEHOLD  ·  EVERY RUPEE", 905, 254);
  // The rupee at the seal's heart, hatched inside its outline: an engraver has lines, not fills.
  const tile = document.createElement("canvas");
  tile.width = 6;
  tile.height = 6;
  const t = tile.getContext("2d")!;
  t.strokeStyle = p.investments;
  t.lineWidth = 1.2;
  t.beginPath();
  t.moveTo(0, 6);
  t.lineTo(6, 0);
  t.stroke();
  ctx.save();
  setFont(ctx, p, 150, 500);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = ctx.createPattern(tile, "repeat") ?? p.investments;
  ctx.fillText("₹", REGIONS.seal.x, REGIONS.seal.y + 6);
  ctx.strokeStyle = p.investments;
  ctx.lineWidth = 1.6;
  ctx.strokeText("₹", REGIONS.seal.x, REGIONS.seal.y + 6);
  ctx.restore();
}

/** A line of microprint along the inside of the border. */
function microline(ctx: Ctx, p: Palette, y: number) {
  ctx.fillStyle = alpha(p.ink, 0.5);
  setFont(ctx, p, 10, 600, "expanded");
  ctx.save();
  ctx.beginPath();
  ctx.rect(90, y - 12, NOTE_W - 180, 16);
  ctx.clip();
  ctx.fillText("FINANCIAL TRACKER  ".repeat(60), 90, y);
  ctx.restore();
}

/** Trips, on the back: a landscape cut in line, and the route through it. */
function vignette(ctx: Ctx, p: Palette) {
  const left = 110;
  const right = 900;
  const top = 150;
  const bottom = 860;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(left, top, right - left, bottom - top, 380);
  ctx.clip();

  // The sun, in rings.
  ctx.strokeStyle = alpha(p.spending, 0.7);
  ctx.lineWidth = 1.1;
  for (let r = 14; r < 110; r += 9) {
    ctx.beginPath();
    ctx.arc(640, 330, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Ridges, far to near, each shaded with tighter hatching than the one behind it.
  const ridges = [
    { base: 470, amp: 60, freq: 0.006, gap: 9, a: 0.45 },
    { base: 560, amp: 70, freq: 0.0085, gap: 6.5, a: 0.6 },
    { base: 660, amp: 55, freq: 0.011, gap: 4.6, a: 0.78 },
    { base: 760, amp: 40, freq: 0.014, gap: 3.4, a: 0.92 }
  ];
  ridges.forEach((ridge, index) => {
    const crest = (x: number) =>
      ridge.base - ridge.amp * (0.6 + 0.4 * Math.sin(x * ridge.freq + index * 1.7)) * Math.cos((x - 500) * 0.0021 + index);
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(left, bottom);
    for (let x = left; x <= right; x += 4) ctx.lineTo(x, crest(x));
    ctx.lineTo(right, bottom);
    ctx.closePath();
    ctx.fillStyle = p.paper;
    ctx.fill();
    ctx.clip();
    ctx.strokeStyle = alpha(p.trips, ridge.a);
    ctx.lineWidth = 1;
    for (let y = ridge.base - ridge.amp - 10; y < bottom; y += ridge.gap) {
      ctx.beginPath();
      ctx.moveTo(left, y);
      ctx.lineTo(right, y + 4);
      ctx.stroke();
    }
    ctx.restore();
    ctx.strokeStyle = alpha(p.ink, 0.6);
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    for (let x = left; x <= right; x += 4) {
      if (x === left) ctx.moveTo(x, crest(x));
      else ctx.lineTo(x, crest(x));
    }
    ctx.stroke();
  });

  // The route: dashed, between three stops.
  const stops: Array<[number, number, string]> = [
    [250, 720, "GOA"],
    [470, 590, "HAMPI"],
    [760, 640, "COORG"]
  ];
  ctx.strokeStyle = p.ink;
  ctx.lineWidth = 2.2;
  ctx.setLineDash([10, 9]);
  ctx.beginPath();
  ctx.moveTo(stops[0][0], stops[0][1]);
  ctx.bezierCurveTo(330, 560, 400, 700, stops[1][0], stops[1][1]);
  ctx.bezierCurveTo(560, 500, 660, 760, stops[2][0], stops[2][1]);
  ctx.stroke();
  ctx.setLineDash([]);
  stops.forEach(([x, y, name]) => {
    ctx.fillStyle = p.paper;
    ctx.strokeStyle = p.ink;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = p.ink;
    ctx.beginPath();
    ctx.arc(x, y, 4, 0, Math.PI * 2);
    ctx.fill();
    setFont(ctx, p, 17, 600, "expanded");
    ctx.fillText(name, x + 18, y - 14);
  });
  ctx.restore();

  ctx.strokeStyle = alpha(p.ink, 0.55);
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.roundRect(left, top, right - left, bottom - top, 380);
  ctx.stroke();
}

/** The back's clear panel, framed, where the sign-in form is set. */
function panel(ctx: Ctx, p: Palette) {
  const { left, top, right, bottom } = REGIONS.panel;
  ctx.fillStyle = p.clear;
  ctx.fillRect(left, top, right - left, bottom - top);
  ctx.strokeStyle = alpha(p.ink, 0.55);
  ctx.lineWidth = 1.4;
  ctx.strokeRect(left, top, right - left, bottom - top);
  ctx.strokeStyle = alpha(p.ink, 0.25);
  ctx.lineWidth = 1;
  ctx.strokeRect(left + 10, top + 10, right - left - 20, bottom - top - 20);
  // Corner rosettes.
  [
    [left, top],
    [right, top],
    [left, bottom],
    [right, bottom]
  ].forEach(([x, y]) => {
    ctx.strokeStyle = alpha(p.stone, 0.8);
    for (let ring = 0; ring < 5; ring += 1) {
      ctx.beginPath();
      for (let s = 0; s <= 200; s += 1) {
        const t = (s / 200) * Math.PI * 2;
        const r = 14 + ring * 4 + 4 * Math.cos(8 * t + ring);
        if (s === 0) ctx.moveTo(x + r * Math.sin(t), y - r * Math.cos(t));
        else ctx.lineTo(x + r * Math.sin(t), y - r * Math.cos(t));
      }
      ctx.fillStyle = p.paper;
      if (ring === 4) ctx.fill();
      ctx.stroke();
    }
  });
}

/** The cut edge of the paper, so the note keeps its outline against a page of nearly its colour. */
function edge(ctx: Ctx, p: Palette) {
  ctx.strokeStyle = alpha(p.stone, p.dark ? 0.7 : 0.55);
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, NOTE_W - 4, NOTE_H - 4);
}

export function drawFront(p: Palette, width: number) {
  const { canvas, ctx } = canvasFor(width);
  ctx.fillStyle = p.paper;
  ctx.fillRect(0, 0, NOTE_W, NOTE_H);
  edge(ctx, p);
  underprint(ctx, p, 1);
  watermark(ctx, p);
  border(ctx, p);
  seal(ctx, p);
  lettering(ctx, p);
  ladder(ctx, p);
  thread(ctx, p);
  serial(ctx, p, "4FT 260412", 118, 150, 22);
  serial(ctx, p, "4FT 260412", 1690, 946, 18);
  microline(ctx, p, 98);
  return canvas;
}

export function drawBack(p: Palette, width: number) {
  const { canvas, ctx } = canvasFor(width);
  ctx.fillStyle = p.paper;
  ctx.fillRect(0, 0, NOTE_W, NOTE_H);
  edge(ctx, p);
  underprint(ctx, p, 4);
  border(ctx, p);
  // The thread from behind: buried in the paper, a line rather than windows.
  ctx.fillStyle = alpha(p.thread, 0.28);
  ctx.fillRect(NOTE_W - REGIONS.thread.x - 9, 40, 18, NOTE_H - 80);
  vignette(ctx, p);
  panel(ctx, p);
  microline(ctx, p, 908);
  ctx.fillStyle = alpha(p.ink, 0.7);
  setFont(ctx, p, 20, 500, "expanded");
  ctx.textAlign = "right";
  ctx.fillText("Financial Tracker", REGIONS.panel.right, 940);
  return canvas;
}
