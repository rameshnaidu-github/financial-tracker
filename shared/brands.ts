/**
 * The banks, cards and services the app has a logo for.
 *
 * Each logo is a file in public/brands/, shipped with the app: nothing is fetched from anyone
 * while it runs, so a person's bank and subscriptions never leave it. scripts/fetch-brand-logos.mjs
 * makes the files from `source`:
 *
 *   - `si:<slug>`: the mark from Simple Icons (CC0), drawn in white, or near-black on a light
 *     colour, on a square of the brand's own colour. Only the outline is taken from the file.
 *   - `site:<domain>[,<domain>...]`: the brand's own site icon, the largest PNG found for any of
 *     the domains. Some brands only publish a large one on a sister site (SBI Card for SBI).
 *   - `url:<address>`: a PNG the brand publishes at that address, when its site icon is too small.
 *   - `drawn`: a simple mark drawn by hand in public/brands/, where no clean one is published.
 *
 * A logo with a `crop` is written as an SVG holding only that square of the picture, for a brand
 * whose published picture also carries its name or slogan.
 *
 * Every mark here is its owner's trademark, used only to say which bank or service a record is.
 *
 * Order matters. A name is matched against `match` top to bottom and the first brand that matches
 * wins, so the narrower names come first: JioHotstar before Jio, YouTube Music before YouTube,
 * Google One and Google Play before Google, Uber Eats before Uber, JioMart before Jio, and the shops
 * after Prime Video, so "Amazon Prime" is the video service and "Amazon" the shop.
 */
export type Brand = {
  key: string;
  name: string;
  /** Tested against the name lower-cased, with anything that is not a letter or digit a space. */
  match: RegExp;
  source: string;
  /** For a logo that sits in a wider picture: the square of it to keep, in that picture's pixels. */
  crop?: [x: number, y: number, size: number];
  /** The file in public/brands/: a made tile is an SVG, a site icon a PNG (one brand's is a JPEG). */
  file: "svg" | "png" | "jpg";
  kind: "bank" | "card" | "service" | "shop";
};

/** Where a brand's logo file is served from. */
export function brandLogoUrl(brand: Brand) {
  return `/brands/${brand.key}.${brand.file}`;
}

const si = (key: string, name: string, match: RegExp, slug: string, kind: Brand["kind"]): Brand => ({
  key,
  name,
  match,
  source: `si:${slug}`,
  file: "svg",
  kind
});
const site = (
  key: string,
  name: string,
  match: RegExp,
  domains: string,
  kind: Brand["kind"],
  file: "png" | "jpg" = "png"
): Brand => ({ key, name, match, source: `site:${domains}`, file, kind });
const icon = (
  key: string,
  name: string,
  match: RegExp,
  url: string,
  kind: Brand["kind"],
  crop?: Brand["crop"]
): Brand => ({ key, name, match, source: `url:${url}`, file: crop ? "svg" : "png", kind, crop });

export const BRANDS: Brand[] = [
  // Banks. A bank whose own icon is only a 16px favicon (Yes Bank, Union Bank, IDBI, Bank of India,
  // Indian Bank, South Indian Bank) is left out: it keeps the plain bank icon rather than a blur.
  // SBI publishes its keyhole only inside larger pictures, so it is drawn: a circle with a keyhole.
  { key: "sbi", name: "State Bank of India", match: /\bsbi\b|\bstate bank\b/, source: "drawn", file: "svg", kind: "bank" },
  si("hdfc", "HDFC Bank", /\bhdfc\b/, "hdfcbank", "bank"),
  si("icici", "ICICI Bank", /\bicici\b/, "icicibank", "bank"),
  si("axis", "Axis Bank", /\baxis\b/, "axisbank", "bank"),
  site("kotak", "Kotak Mahindra Bank", /\bkotak\b/, "kotaksecurities.com,kotakmf.com", "bank"),
  site("indusind", "IndusInd Bank", /\bindusind\b/, "indusind.bank.in,indusind.com", "bank"),
  site("idfc-first", "IDFC FIRST Bank", /\bidfc\b/, "idfcfirstbank.com", "bank"),
  icon("bank-of-baroda", "Bank of Baroda", /\bbank of baroda\b/, "https://bankofbaroda.bank.in/a2hs/BOB-Identifier-192x192.png", "bank"),
  icon("pnb", "Punjab National Bank", /\bpnb\b|\bpunjab national\b/, "https://pnb.bank.in/images/pnb-logo.png", "bank", [18, 100, 190]),
  site("canara", "Canara Bank", /\bcanara\b/, "canarabank.com", "bank"),
  site("federal-bank", "Federal Bank", /\bfederal bank\b/, "federalbank.co.in", "bank"),
  site("rbl", "RBL Bank", /\brbl\b/, "rblbank.com", "bank"),
  site("au-bank", "AU Small Finance Bank", /\bau (small finance )?bank\b/, "au.bank.in,aubank.in", "bank"),
  site("india-post", "India Post", /\bpost office\b|\bindia post\b|\bippb\b/, "indiapost.gov.in", "bank"),
  si("hsbc", "HSBC", /\bhsbc\b/, "hsbc", "bank"),
  site("standard-chartered", "Standard Chartered", /\bstandard chartered\b|\bstanchart\b/, "sc.com", "bank"),
  site("dbs", "DBS Bank", /\bdbs\b|\bdigibank\b/, "dbs.com", "bank"),
  si("barclays", "Barclays", /\bbarclays\b/, "barclays", "bank"),

  // Cards and card issuers that are not banks.
  si("amex", "American Express", /\bamex\b|\bamerican express\b/, "americanexpress", "card"),
  site("onecard", "OneCard", /\bone ?card\b/, "getonecard.app", "card"),
  site("slice", "slice", /\bslice\b/, "sliceit.com", "card"),
  site("bajaj-finserv", "Bajaj Finserv", /\bbajaj\b/, "bajajfinservmarkets.in,bajajfinserv.in", "card"),
  site("pluxee", "Pluxee", /\bpluxee\b|\bsodexo\b/, "pluxee.in", "card"),

  // Video. JioHotstar and JioSaavn before Jio; YouTube Music before YouTube.
  si("netflix", "Netflix", /\bnetflix\b/, "netflix", "service"),
  site("jiohotstar", "JioHotstar", /\b(jio ?)?hotstar\b|\bjio ?cinema\b/, "hotstar.com", "service"),
  site("prime-video", "Prime Video", /\bprime video\b|\bamazon prime\b|^prime\b/, "primevideo.com", "service"),
  site("sonyliv", "Sony LIV", /\bsony ?liv\b/, "sonyliv.com", "service"),
  site("zee5", "ZEE5", /\bzee ?5\b/, "zee5.com", "service", "jpg"),
  si("crunchyroll", "Crunchyroll", /\bcrunchyroll\b/, "crunchyroll", "service"),
  si("mubi", "MUBI", /\bmubi\b/, "mubi", "service"),
  si("apple-tv", "Apple TV", /\bapple ?tv\b/, "appletv", "service"),
  si("youtube-music", "YouTube Music", /\byoutube music\b|\byt music\b/, "youtubemusic", "service"),
  si("youtube", "YouTube", /\byoutube\b/, "youtube", "service"),

  // Music and books.
  si("spotify", "Spotify", /\bspotify\b/, "spotify", "service"),
  site("jiosaavn", "JioSaavn", /\bjio ?saavn\b|\bsaavn\b/, "jiosaavn.com", "service"),
  site("gaana", "Gaana", /\bgaana\b/, "gaana.com", "service"),
  si("apple-music", "Apple Music", /\bapple music\b/, "applemusic", "service"),
  si("audible", "Audible", /\baudible\b/, "audible", "service"),

  // Shopping, groceries and food delivery: what a transaction's merchant usually is. After Prime
  // Video above, before Jio below.
  site("amazon", "Amazon", /\bamazon\b|\bkindle\b/, "amazon.in", "shop"),
  site("flipkart", "Flipkart", /\bflipkart\b/, "flipkart.com", "shop"),
  site("myntra", "Myntra", /\bmyntra\b/, "myntra.com", "shop", "jpg"),
  site("nykaa", "Nykaa", /\bnykaa\b/, "nykaa.com", "shop"),
  site("tata-cliq", "Tata CLiQ", /\btata ?cliq\b/, "tatacliq.com", "shop"),
  site("purplle", "Purplle", /\bpurplle\b/, "purplle.com", "shop", "jpg"),
  site("firstcry", "FirstCry", /\bfirst ?cry\b/, "firstcry.com", "shop"),
  site("lenskart", "Lenskart", /\blenskart\b/, "lenskart.com", "shop"),
  site("croma", "Croma", /\bcroma\b/, "croma.com", "shop", "jpg"),
  site("decathlon", "Decathlon", /\bdecathlon\b/, "decathlon.in", "shop"),
  si("ikea", "IKEA", /\bikea\b/, "ikea", "shop"),
  site("pepperfry", "Pepperfry", /\bpepperfry\b/, "pepperfry.com", "shop", "jpg"),
  site("urban-company", "Urban Company", /\burban ?company\b|\burban ?clap\b/, "urbancompany.com", "shop", "jpg"),
  si("swiggy", "Swiggy", /\bswiggy\b|\binstamart\b/, "swiggy", "shop"),
  si("zomato", "Zomato", /\bzomato\b/, "zomato", "shop"),
  site("zepto", "Zepto", /\bzepto\b/, "zeptonow.com", "shop", "jpg"),
  site("blinkit", "Blinkit", /\bblinkit\b|\bgrofers\b/, "blinkit.com", "shop"),
  si("bigbasket", "BigBasket", /\bbig ?basket\b|\bbb ?now\b/, "bigbasket", "shop"),
  site("jiomart", "JioMart", /\bjio ?mart\b/, "jiomart.com", "shop"),
  site("dmart", "DMart", /\bd ?mart\b|\bavenue supermarts\b/, "dmart.in", "shop", "jpg"),
  site("country-delight", "Country Delight", /\bcountry delight\b/, "countrydelight.in", "shop"),
  si("dunzo", "Dunzo", /\bdunzo\b/, "dunzo", "shop"),
  si("uber-eats", "Uber Eats", /\buber ?eats\b/, "ubereats", "shop"),
  site("eatsure", "EatSure", /\beat ?sure\b/, "eatsure.com", "shop"),
  site("dominos", "Domino's", /\bdominos\b|\bdomino s?\b/, "dominos.com", "shop"),
  site("pizza-hut", "Pizza Hut", /\bpizza ?hut\b/, "pizzahut.co.in", "shop"),
  si("mcdonalds", "McDonald's", /\bmc ?donald s?\b|\bmcdonalds\b/, "mcdonalds", "shop"),
  si("kfc", "KFC", /\bkfc\b/, "kfc", "shop"),
  si("burger-king", "Burger King", /\bburger king\b/, "burgerking", "shop"),
  si("starbucks", "Starbucks", /\bstarbucks\b/, "starbucks", "shop"),

  // Phone, broadband and TV. Jio after JioHotstar and JioSaavn above.
  si("airtel", "Airtel", /\bairtel\b/, "airtel", "service"),
  si("jio", "Jio", /\bjio\b|\bjio ?fiber\b/, "jio", "service"),
  site("vi", "Vi", /\bvi\b|\bvodafone\b|\bvodafone idea\b/, "myvi.in", "service"),
  site("act", "ACT Fibernet", /\bact fibernet\b|\bact\b/, "actcorp.in", "service"),
  site("tata-play", "Tata Play", /\btata (play|sky)\b/, "watch.tataplay.com,tataplay.com", "service"),

  // Apple and Google, after their narrower services above.
  si("icloud", "iCloud", /\bicloud\b/, "icloud", "service"),
  si("apple", "Apple", /\bapple\b/, "apple", "service"),
  site("google-one", "Google One", /\bgoogle one\b/, "one.google.com", "service"),
  si("google-play", "Google Play", /\bgoogle play\b/, "googleplay", "service"),
  si("google", "Google", /\bgoogle\b|\bgmail\b/, "google", "service"),

  // Software and AI.
  site("microsoft", "Microsoft", /\bmicrosoft\b|\boffice 365\b|\bm365\b|\bonedrive\b/, "microsoft.com", "service"),
  site("adobe", "Adobe", /\badobe\b|\bphotoshop\b|\blightroom\b|\bcreative cloud\b/, "adobe.com", "service"),
  site("chatgpt", "ChatGPT", /\bchatgpt\b|\bopenai\b/, "chatgpt.com", "service"),
  si("claude", "Claude", /\bclaude\b|\banthropic\b/, "claude", "service"),
  si("perplexity", "Perplexity", /\bperplexity\b/, "perplexity", "service"),
  si("cursor", "Cursor", /\bcursor\b/, "cursor", "service"),
  si("github", "GitHub", /\bgithub\b|\bcopilot\b/, "github", "service"),
  si("notion", "Notion", /\bnotion\b/, "notion", "service"),
  si("figma", "Figma", /\bfigma\b/, "figma", "service"),
  site("canva", "Canva", /\bcanva\b/, "canva.com", "service"),
  si("dropbox", "Dropbox", /\bdropbox\b/, "dropbox", "service"),
  si("1password", "1Password", /\b1 ?password\b/, "1password", "service"),
  si("bitwarden", "Bitwarden", /\bbitwarden\b/, "bitwarden", "service"),
  si("expressvpn", "ExpressVPN", /\bexpress ?vpn\b/, "expressvpn", "service"),
  si("proton", "Proton", /\bproton\b/, "proton", "service"),
  si("zoom", "Zoom", /\bzoom\b/, "zoom", "service"),
  site("linkedin", "LinkedIn", /\blinkedin\b/, "linkedin.com", "service"),
  si("grammarly", "Grammarly", /\bgrammarly\b/, "grammarly", "service"),

  // Learning.
  si("duolingo", "Duolingo", /\bduolingo\b/, "duolingo", "service"),
  si("coursera", "Coursera", /\bcoursera\b/, "coursera", "service"),
  si("udemy", "Udemy", /\budemy\b/, "udemy", "service"),

  // Games.
  si("playstation", "PlayStation", /\bplaystation\b|\bps ?plus\b|\bpsn\b/, "playstation", "service"),
  site("xbox", "Xbox", /\bxbox\b|\bgame ?pass\b/, "xbox.com", "service"),
  si("discord", "Discord", /\bdiscord\b/, "discord", "service"),

  // Rides and fitness.
  si("uber", "Uber", /\buber\b/, "uber", "service"),
  site("cult", "cult.fit", /\bcult\b/, "cult.fit", "service"),
  si("headspace", "Headspace", /\bheadspace\b/, "headspace", "service"),
  si("strava", "Strava", /\bstrava\b/, "strava", "service"),

  // Money.
  si("paytm", "Paytm", /\bpaytm\b/, "paytm", "service"),
  si("zerodha", "Zerodha", /\bzerodha\b/, "zerodha", "service"),
  icon("lic", "LIC", /\blic\b|\blife insurance corporation\b/, "https://licindia.in/o/lic-theme/images/lic_logo.png", "service", [12, 0, 134])
];

const BY_KEY = new Map(BRANDS.map((brand) => [brand.key, brand]));

/** A stored choice: a brand's key, NO_BRAND for "no logo", or null to guess from the name. */
export const NO_BRAND = "none";

export function brandByKey(key: string | null | undefined): Brand | null {
  return key ? BY_KEY.get(key) ?? null : null;
}

export function isBrandChoice(value: string) {
  return value === NO_BRAND || BY_KEY.has(value);
}

/** The brand a name most likely means, or null. "HDFC Millennia" is HDFC; "Salary" is nothing. */
export function guessBrand(name: string | null | undefined): Brand | null {
  if (!name) return null;
  const text = name.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  return BRANDS.find((brand) => brand.match.test(text)) ?? null;
}

/**
 * The brand to show: the one chosen, none if "no logo" was chosen, else a guess from the name.
 */
export function resolveBrand(choice: string | null | undefined, name: string | null | undefined): Brand | null {
  if (choice === NO_BRAND) return null;
  return brandByKey(choice) ?? guessBrand(name);
}
