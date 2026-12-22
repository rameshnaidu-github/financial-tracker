// Makes the logo files in public/brands/ from the list in shared/brands.ts.
//
// Run it by hand after adding a brand there:  node scripts/fetch-brand-logos.mjs [key ...]
// It is not part of the build. The files it writes are committed, so the app never fetches a logo
// while it runs and nobody's bank or subscriptions are sent anywhere.
//
//   si:<slug>        Simple Icons (CC0), pinned below. Only the mark's outline is read from the
//                    file; the tile around it is written here, so nothing else in that SVG is kept.
//   site:<domains>   The brand's own site icon, asked of Google's and DuckDuckGo's public icon
//                    services with nothing but the brand's domain. The largest one wins.
//   url:<address>    A PNG the brand publishes itself. With a `crop`, written as an SVG that shows
//                    only that square of it.
//   drawn            Drawn by hand in public/brands/; left alone here.
import { execFileSync } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { BRANDS } from "../shared/brands.ts";

const SIMPLE_ICONS = "https://cdn.jsdelivr.net/npm/simple-icons@16.41.0";
/** Below this a logo is too blurry to draw at 28px on a 2x screen, so the app shows initials. */
const MIN_PIXELS = 32;
const out = path.resolve(import.meta.dirname, "../public/brands");
const only = new Set(process.argv.slice(2));
const MAX_PIXELS = 128;

async function get(url) {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(20_000),
    headers: { "user-agent": "Mozilla/5.0 (Macintosh) AppleWebKit/537.36 Chrome/126 Safari/537.36" }
  });
  if (!response.ok) throw new Error(`${response.status} for ${url}`);
  return response;
}

/** White on a dark colour, near-black on a light one, by relative luminance. */
function inkFor(hex) {
  const [r, g, b] = [0, 2, 4].map((at) => {
    const channel = parseInt(hex.slice(at, at + 2), 16) / 255;
    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.5 ? "#111111" : "#ffffff";
}

/** The image's format and width, or null if it is neither a PNG nor a JPEG. */
function measure(bytes) {
  if (bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return { file: "png", width: bytes.readUInt32BE(16) };
  }
  if (bytes[0] === 0xff && bytes[1] === 0xd8) {
    for (let at = 2; at + 9 < bytes.length; ) {
      if (bytes[at] !== 0xff) return null;
      const marker = bytes[at + 1];
      if (marker === 0xc0 || marker === 0xc2) return { file: "jpg", width: bytes.readUInt16BE(at + 7) };
      at += 2 + bytes.readUInt16BE(at + 2);
    }
  }
  return null;
}

async function candidate(url) {
  try {
    const bytes = Buffer.from(await (await get(url)).arrayBuffer());
    const image = measure(bytes);
    return image ? { ...image, bytes, url } : null;
  } catch {
    return null;
  }
}

function iconServices(domain) {
  return [`https://${domain}`, `https://www.${domain}`]
    .map(
      (site) =>
        "https://t2.gstatic.com/faviconV2?client=SOCIAL&type=FAVICON&fallback_opts=TYPE,SIZE,URL" +
        `&url=${encodeURIComponent(site)}&size=256`
    )
    .concat(`https://icons.duckduckgo.com/ip3/${domain}.ico`);
}

const index = await (await get(`${SIMPLE_ICONS}/data/simple-icons.json`)).json();
const hexBySlug = new Map(index.map((icon) => [icon.slug, icon.hex]));

await mkdir(out, { recursive: true });
const failed = [];
for (const brand of BRANDS) {
  if (only.size && !only.has(brand.key)) continue;
  const [kind, ...rest] = brand.source.split(":");
  const ref = rest.join(":");
  if (kind === "drawn") continue;
  try {
    if (kind === "si") {
      const hex = hexBySlug.get(ref);
      if (!hex) throw new Error(`no Simple Icons entry "${ref}"`);
      const svg = await (await get(`${SIMPLE_ICONS}/icons/${ref}.svg`)).text();
      const d = svg.match(/<path[^>]*\sd="([^"]+)"/)?.[1];
      // Path data is only commands, numbers and separators. Anything else is not written out.
      if (!d || !/^[MmLlHhVvCcSsQqTtAaZz0-9.,\s+eE-]+$/.test(d)) throw new Error("unexpected path data");
      // The mark is drawn on a 24-unit square; at 26 of 48 it keeps an even margin all round.
      const tile =
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48">` +
        `<rect width="48" height="48" fill="#${hex}"/>` +
        `<path transform="translate(11 11) scale(1.0833)" fill="${inkFor(hex)}" d="${d}"/>` +
        `</svg>\n`;
      await writeFile(path.join(out, `${brand.key}.svg`), tile);
      continue;
    }

    const urls = kind === "url" ? [ref] : ref.split(",").flatMap(iconServices);
    const found = (await Promise.all(urls.map(candidate))).filter(Boolean);
    const best = found
      .filter((image) => image.file === (brand.crop ? "png" : brand.file))
      .sort((a, b) => b.width - a.width)[0];
    if (!best) throw new Error("no image found");
    if (brand.crop) {
      const [x, y, size] = brand.crop;
      if (size < MIN_PIXELS) throw new Error(`crop is ${size}px`);
      const cropped =
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x} ${y} ${size} ${size}">` +
        `<rect x="${x}" y="${y}" width="${size}" height="${size}" fill="#ffffff"/>` +
        `<image width="${best.width}" height="${best.bytes.readUInt32BE(20)}" ` +
        `href="data:image/png;base64,${best.bytes.toString("base64")}"/></svg>\n`;
      await writeFile(path.join(out, `${brand.key}.svg`), cropped);
      console.log(`${brand.key}: ${size}px of a ${best.width}px picture`);
      continue;
    }
    if (best.width < MIN_PIXELS) throw new Error(`largest is ${best.width}px`);
    const file = path.join(out, `${brand.key}.${brand.file}`);
    await writeFile(file, best.bytes);
    // Nothing shows a logo past 32px, 96 pixels on the sharpest screen, and an app icon comes at 512:
    // keep 128. sips ships with macOS; elsewhere the file stays full size.
    if (best.width > MAX_PIXELS && process.platform === "darwin") {
      execFileSync("sips", ["-Z", String(MAX_PIXELS), file], { stdio: "ignore" });
    }
    console.log(`${brand.key}: ${best.width}px`);
  } catch (error) {
    failed.push(`${brand.key}: ${error.message}`);
  }
}
if (failed.length) {
  console.error(`Not written:\n  ${failed.join("\n  ")}`);
  process.exitCode = 1;
}
