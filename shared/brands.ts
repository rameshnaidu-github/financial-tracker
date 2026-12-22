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
 *   - `url:<address>`: a PNG (or a JPEG, by its name) the brand publishes at that address, when its
 *     site icon is too small. For many Indian banks, insurers and utilities that is the icon of their
 *     official iPhone app, as Apple's App Store serves it, since their sites only carry a 16px one.
 *   - `drawn`: a simple mark drawn by hand in public/brands/, where no clean one is published.
 *
 * A logo with a `crop` is written as an SVG holding only that square of the picture, for a brand
 * whose published picture also carries its name or slogan.
 *
 * Left out for now, because they publish only a 16-32px icon or one that shows an app's own name
 * rather than theirs: Yes Bank, Union Bank, Bank of India, IDBI, Punjab & Sind, J&K Bank, Ujjivan,
 * Utkarsh, Fino, Nippon India, Franklin Templeton, Kotak Life, PNB MetLife, Tata AIA, Ajio, Meesho,
 * Snapdeal, Licious, Netmeds and a few more. They keep the plain icon until a clean one is found.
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
  kind: BrandKind;
};

/** The sector a brand belongs to, which is also the group the Logo picker files it under. */
export type BrandKind =
  | "bank"
  | "card"
  | "invest"
  | "insurance"
  | "bills"
  | "service"
  | "shop"
  | "food"
  | "travel"
  | "health";



/** Where a brand's logo file is served from. */
export function brandLogoUrl(brand: Brand) {
  return `/brands/${brand.key}.${brand.file}`;
}

const si = (key: string, name: string, match: RegExp, slug: string, kind: BrandKind): Brand => ({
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
  kind: BrandKind,
  file: "png" | "jpg" = "png"
): Brand => ({ key, name, match, source: `site:${domains}`, file, kind });
const icon = (
  key: string,
  name: string,
  match: RegExp,
  url: string,
  kind: BrandKind,
  crop?: Brand["crop"]
): Brand => ({ key, name, match, source: `url:${url}`, file: crop ? "svg" : /\.jpe?g$/.test(url) ? "jpg" : "png", kind, crop });

export const BRANDS: Brand[] = [
  // Named after a bank, a group or another app, but with a logo of their own: these come first, so
  // "HDFC Life" is HDFC Life and not HDFC Bank, and "Paytm Money" is not Paytm.
  site("hdfc-life", "HDFC Life", /\bhdfc life\b/, "hdfclife.com", "insurance"),
  site("hdfc-ergo", "HDFC ERGO", /\bhdfc ergo\b/, "hdfcergo.com", "insurance"),
  site("icici-lombard", "ICICI Lombard", /\bicici lombard\b/, "icicilombard.com", "insurance"),
  icon("icici-pru", "ICICI Prudential", /\bicici pru(dential)?\b/, "https://is1-ssl.mzstatic.com/image/thumb/Purple221/v4/13/96/de/1396dec7-b293-4384-ea39-32fb08793a4f/AppIcon-0-0-1x_U007epad-0-1-0-85-220.png/512x512bb.png", "insurance"),
  site("sbi-life", "SBI Life", /\bsbi life\b/, "sbilife.co.in", "insurance", "jpg"),
  icon("axis-max-life", "Axis Max Life", /\b(axis )?max life\b/, "https://is1-ssl.mzstatic.com/image/thumb/Purple211/v4/42/7c/8c/427c8c7c-a532-0364-f2ac-d45ac1724750/AppIcon-0-0-1x_U007emarketing-0-11-0-85-220.png/512x512bb.png", "insurance"),
  icon("tata-aig", "Tata AIG", /\btata aig\b/, "https://is1-ssl.mzstatic.com/image/thumb/Purple211/v4/c1/fa/04/c1fa0467-93bc-2658-35ca-b46b440d1839/AppIcon-0-0-1x_U007emarketing-0-8-0-sRGB-85-220.png/512x512bb.png", "insurance"),
  site("bajaj-allianz", "Bajaj General Insurance", /\bbajaj (allianz|general)\b/, "bajajallianz.com,bajajgeneral.com", "insurance"),
  site("airtel-payments-bank", "Airtel Payments Bank", /\bairtel payments? bank\b/, "airtelpaymentsbank.com", "bank"),
  icon("ippb", "India Post Payments Bank", /\bippb\b|\bindia post payments?\b/, "https://is1-ssl.mzstatic.com/image/thumb/Purple211/v4/b1/d4/85/b1d4853e-193e-5e40-c940-b7708b97d812/AppIcon-0-0-1x_U007emarketing-0-10-0-85-220.png/512x512bb.png", "bank"),
  icon("paytm-money", "Paytm Money", /\bpaytm money\b/, "https://www.paytmmoney.com/android-chrome-512x512.png", "invest"),
  site("jio-bp", "Jio-bp", /\bjio ?bp\b/, "jiobp.com", "bills"),
  si("google-pay", "Google Pay", /\bgoogle pay\b|\bgpay\b/, "googlepay", "card"),
  si("samsung", "Samsung", /\bsamsung\b/, "samsung", "shop"),
  site("air-india-express", "Air India Express", /\bair india express\b/, "airindiaexpress.com", "travel"),

  // Banks. SBI publishes its keyhole only inside larger pictures, so it is drawn: a circle with a keyhole.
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
  site("india-post", "India Post", /\bpost office\b|\bindia post\b/, "indiapost.gov.in", "bank"),
  // Public sector banks. Central Bank of India and South Indian Bank before the names they contain.
  site("central-bank", "Central Bank of India", /\bcentral bank\b/, "centralbankofindia.co.in", "bank"),
  icon("south-indian-bank", "South Indian Bank", /\bsouth indian bank\b/, "https://is1-ssl.mzstatic.com/image/thumb/Purple221/v4/4b/18/7a/4b187a58-7d63-85fe-a9ee-8031c87eeae2/AppIcon-0-0-1x_U007emarketing-0-8-0-85-220.png/512x512bb.png", "bank"),
  icon("indian-bank", "Indian Bank", /\bindian bank\b/, "https://is1-ssl.mzstatic.com/image/thumb/Purple221/v4/e3/34/ec/e334ec1a-f0e3-230c-d606-ea538a5b823d/AppIcon-0-0-1x_U007emarketing-0-11-0-85-220.png/512x512bb.png", "bank"),
  site("iob", "Indian Overseas Bank", /\bindian overseas\b|\biob\b/, "iob.in", "bank"),
  site("uco", "UCO Bank", /\buco\b/, "ucobank.com", "bank"),
  site("bank-of-maharashtra", "Bank of Maharashtra", /\bbank of maharashtra\b|\bmahabank\b/, "bankofmaharashtra.in", "bank"),
  // Private, small finance, payments and co-operative banks.
  icon("bandhan", "Bandhan Bank", /\bbandhan\b/, "https://is1-ssl.mzstatic.com/image/thumb/Purple221/v4/28/93/23/28932301-7603-90f3-711d-9cbe744e5e12/AppIcon-0-0-1x_U007epad-0-9-0-0-0-85-220.png/512x512bb.png", "bank"),
  site("karur-vysya", "Karur Vysya Bank", /\bkarur vysya\b|\bkvb\b/, "kvb.bank.in", "bank"),
  site("city-union", "City Union Bank", /\bcity union\b/, "cityunionbank.com", "bank", "jpg"),
  icon("karnataka-bank", "Karnataka Bank", /\bkarnataka bank\b|\bkbl\b/, "https://is1-ssl.mzstatic.com/image/thumb/Purple211/v4/7d/db/6d/7ddb6de9-4b6d-1dfc-0f61-98d3255a1754/AppIcon-0-0-1x_U007ephone-0-1-0-85-220.jpeg/512x512bb.png", "bank"),
  icon("tmb", "Tamilnad Mercantile Bank", /\btamilnad mercantile\b|\btmb\b/, "https://www.tmb.bank.in/themes/custom/tmb/images/favicon-192x192.png", "bank"),
  icon("dhanlaxmi", "Dhanlaxmi Bank", /\bdhanla(x|ksh)mi\b/, "https://is1-ssl.mzstatic.com/image/thumb/Purple211/v4/dd/2a/d3/dd2ad3eb-3e4e-1e6a-1027-3b1812f74e11/AppIcon-0-0-1x_U007emarketing-0-11-0-85-220.png/512x512bb.png", "bank"),
  icon("csb", "CSB Bank", /\bcsb\b|\bcatholic syrian\b/, "https://is1-ssl.mzstatic.com/image/thumb/Purple211/v4/0a/ec/d6/0aecd6b7-1e08-10f5-1329-8f7444a43f67/AppIcon-0-0-1x_U007emarketing-0-7-0-0-0-85-220.png/512x512bb.png", "bank"),
  icon("dcb", "DCB Bank", /\bdcb\b/, "https://is1-ssl.mzstatic.com/image/thumb/Purple221/v4/15/b9/3a/15b93a8a-f480-fb19-7848-b3f8a41cdb72/AppIcon-0-0-1x_U007emarketing-0-9-0-85-220.png/512x512bb.png", "bank"),
  site("equitas", "Equitas Small Finance Bank", /\bequitas\b/, "equitasbank.com", "bank"),
  icon("jana", "Jana Small Finance Bank", /\bjana (small finance )?bank\b/, "https://is1-ssl.mzstatic.com/image/thumb/Purple211/v4/50/74/b8/5074b88b-ed2f-f1db-0964-5f76eef2d2c6/AppIcon-0-0-1x_U007emarketing-0-11-0-85-220.png/512x512bb.png", "bank"),
  icon("suryoday", "Suryoday Small Finance Bank", /\bsuryoday (small finance bank|sfb|bank)\b/, "https://is1-ssl.mzstatic.com/image/thumb/Purple211/v4/5d/ef/45/5def45ec-cde0-f47d-2065-6b51ebbf73bf/AppIcon-0-0-1x_U007epad-0-11-0-85-220.png/512x512bb.png", "bank"),
  site("esaf", "ESAF Small Finance Bank", /\besaf\b/, "esafbank.com", "bank", "jpg"),
  icon("saraswat", "Saraswat Bank", /\bsaraswat (co op |cooperative )?bank\b/, "https://is1-ssl.mzstatic.com/image/thumb/Purple221/v4/b3/72/0d/b3720d5e-c50d-cc8b-f5af-6e22802f9edc/AppIcon-0-0-1x_U007emarketing-0-11-0-85-220.png/512x512bb.png", "bank"),
  site("cosmos", "Cosmos Bank", /\bcosmos (co op |cooperative )?bank\b/, "cosmosbank.com", "bank"),
  site("citi", "Citi", /\bciti ?bank\b|\bciti\b/, "citi.com", "bank"),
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
  site("zaggle", "Zaggle", /\bzaggle\b/, "zaggle.in", "card"),
  icon("bobcard", "BOBCARD", /\bbob ?card\b|\bbob financial\b/, "https://is1-ssl.mzstatic.com/image/thumb/Purple221/v4/23/92/14/239214e3-8a84-b120-baf1-b02fc8a4f7e3/AppIcon-0-0-1x_U007ephone-0-1-85-220.png/512x512bb.png", "card"),
  site("uni", "Uni", /\buni (card|pay)\b|\bunicards?\b/, "unicards.in", "card"),
  icon("scapia", "Scapia", /\bscapia\b/, "https://is1-ssl.mzstatic.com/image/thumb/Purple221/v4/e6/c6/55/e6c655be-7ead-7699-dba7-c0cabf56e4e0/AppIcon-0-0-1x_U007emarketing-0-7-0-85-220.png/512x512bb.png", "card"),
  site("kiwi", "Kiwi", /\bkiwi (card|credit|upi)\b|\bgokiwi\b/, "gokiwi.in", "card"),
  site("jupiter", "Jupiter", /\bjupiter (money|bank|card|account)\b|^jupiter$/, "jupiter.money", "card"),
  site("fi", "Fi", /\bfi money\b/, "fi.money", "card"),
  site("niyo", "Niyo", /\bniyo\b/, "goniyo.com", "card"),

  // Payment apps and wallets. Google Pay is at the top, before Google.
  si("phonepe", "PhonePe", /\bphone ?pe\b/, "phonepe", "card"),
  site("cred", "CRED", /\bcred\b/, "cred.club", "card"),
  icon("mobikwik", "MobiKwik", /\bmobikwik\b/, "https://is1-ssl.mzstatic.com/image/thumb/Purple211/v4/66/79/93/667993ff-a593-25fb-d2f5-3b161acc208f/AppIcon-0-0-1x_U007epad-0-1-0-sRGB-85-220.png/512x512bb.png", "card"),
  icon("bhim", "BHIM", /\bbhim (upi|app)\b|^bhim$/, "https://is1-ssl.mzstatic.com/image/thumb/Purple211/v4/57/e6/36/57e63685-c4ae-3df2-e9bf-23f489cbb1a1/AppIcon-0-0-1x_U007emarketing-0-11-0-85-220.png/512x512bb.png", "card"),
  site("freecharge", "Freecharge", /\bfreecharge\b/, "freecharge.in", "card"),
  si("paytm", "Paytm", /\bpaytm\b/, "paytm", "card"),

  // Investing: brokers, fund houses, pension and gold. Banks' own fund houses (SBI, HDFC, ICICI,
  // Axis, Kotak) wear the bank's logo above.
  si("zerodha", "Zerodha", /\bzerodha\b/, "zerodha", "invest"),
  icon("groww", "Groww", /\bgroww\b/, "https://groww.in/groww-logo-270.png", "invest"),
  site("upstox", "Upstox", /\bupstox\b/, "upstox.com", "invest"),
  site("angel-one", "Angel One", /\bangel (one|broking)\b/, "angelone.in", "invest"),
  site("dhan", "Dhan", /\bdhan (app|hq|trading)\b|^dhan$/, "dhan.co", "invest"),
  site("indmoney", "INDmoney", /\bind ?money\b/, "indmoney.com", "invest"),
  site("et-money", "ET Money", /\bet money\b/, "etmoney.com", "invest"),
  site("kuvera", "Kuvera", /\bkuvera\b/, "kuvera.in", "invest"),
  site("smallcase", "smallcase", /\bsmallcase\b/, "smallcase.com", "invest"),
  icon("mirae", "Mirae Asset", /\bmirae\b/, "https://www.miraeassetmf.co.in/apple-touch-icon.png", "invest"),
  site("ppfas", "PPFAS Mutual Fund", /\bppfas\b|\bparag parikh\b/, "amc.ppfas.com", "invest"),
  icon("uti", "UTI Mutual Fund", /\buti (mf|mutual fund|amc)\b|\buti [a-z ]*fund\b/, "https://is1-ssl.mzstatic.com/image/thumb/Purple221/v4/f4/d2/d7/f4d2d7a1-983d-4c03-3662-b2c8f7ac5ab1/AppIcon-0-0-1x_U007emarketing-0-8-0-85-220.png/512x512bb.png", "invest"),
  icon("aditya-birla", "Aditya Birla Capital", /\baditya birla\b|\babsl\b/, "https://www.adityabirlacapital.com/apple-touch-icon.png", "invest"),
  site("dsp", "DSP Mutual Fund", /\bdsp\b/, "dspim.com", "invest", "jpg"),
  site("motilal", "Motilal Oswal", /\bmotilal oswal\b/, "motilaloswal.com", "invest"),
  site("edelweiss", "Edelweiss", /\bedelweiss\b/, "edelweissmf.com", "invest"),
  icon("nps", "NPS", /\bnps\b|\bnational pension\b/, "https://is1-ssl.mzstatic.com/image/thumb/Purple211/v4/49/f8/99/49f899db-feb8-4afb-318e-bbd5e2eb62f3/AppIcon-0-0-1x_U007emarketing-0-8-0-85-220.png/512x512bb.png", "invest"),
  icon("safegold", "SafeGold", /\bsafe ?gold\b/, "https://is1-ssl.mzstatic.com/image/thumb/Purple221/v4/70/3a/28/703a2876-9a37-ce8a-887d-5dbd7261856e/AppIcon-0-0-1x_U007emarketing-0-6-0-85-220.png/512x512bb.png", "invest"),
  site("augmont", "Augmont", /\baugmont\b/, "augmont.com", "invest"),
  site("mmtc-pamp", "MMTC-PAMP", /\bmmtc\b/, "mmtcpamp.com", "invest", "jpg"),

  // Insurance. Those named after a bank are at the top.
  icon("lic", "LIC", /\blic\b|\blife insurance corporation\b/, "https://licindia.in/o/lic-theme/images/lic_logo.png", "insurance", [12, 0, 134]),
  icon("star-health", "Star Health", /\bstar health\b/, "https://is1-ssl.mzstatic.com/image/thumb/Purple211/v4/d1/27/3b/d1273b83-3bbb-7c61-5f8e-59f996f4b94c/AppIcon-0-0-1x_U007emarketing-0-8-0-85-220.png/512x512bb.png", "insurance"),
  site("niva-bupa", "Niva Bupa", /\bniva bupa\b|\bmax bupa\b|\bbupa\b/, "nivabupa.com", "insurance"),
  icon("care-health", "Care Health Insurance", /\bcare (health|insurance)\b|\breligare health\b/, "https://is1-ssl.mzstatic.com/image/thumb/Purple211/v4/74/68/38/74683892-aef9-5eba-32ec-eef7a36cf7c1/AppIcon-0-0-1x_U007emarketing-0-8-0-85-220.png/512x512bb.png", "insurance"),
  icon("manipalcigna", "ManipalCigna", /\bmanipal ?cigna\b/, "https://is1-ssl.mzstatic.com/image/thumb/Purple211/v4/c1/fa/24/c1fa241d-2d79-ea61-5f76-febebeceb67f/AppIcon-0-0-1x_U007emarketing-0-7-0-85-220.png/512x512bb.png", "insurance"),
  icon("digit", "Digit Insurance", /\bgo ?digit\b|\bdigit (general |life )?insurance\b/, "https://d2h44aw7l5xdvz.cloudfront.net/assets/homepage/fav-icons/apple-touch-icon.png", "insurance"),
  site("acko", "ACKO", /\backo\b/, "acko.com", "insurance"),
  site("new-india", "New India Assurance", /\bnew india assurance\b/, "newindia.co.in", "insurance", "jpg"),
  site("oriental", "Oriental Insurance", /\boriental insurance\b/, "orientalinsurance.org.in", "insurance"),

  // Video. JioHotstar and JioSaavn before Jio; YouTube Music before YouTube.
  si("netflix", "Netflix", /\bnetflix\b/, "netflix", "service"),
  site("jiohotstar", "JioHotstar", /\b(jio ?)?hotstar\b|\bjio ?cinema\b/, "hotstar.com", "service"),
  site("prime-video", "Prime Video", /\bprime video\b|\bamazon prime\b|^prime\b/, "primevideo.com", "service"),
  site("sonyliv", "Sony LIV", /\bsony ?liv\b/, "sonyliv.com", "service"),
  site("zee5", "ZEE5", /\bzee ?5\b/, "zee5.com", "service", "jpg"),
  si("crunchyroll", "Crunchyroll", /\bcrunchyroll\b/, "crunchyroll", "service"),
  si("mubi", "MUBI", /\bmubi\b/, "mubi", "service"),
  si("apple-tv", "Apple TV", /\bapple ?tv\b/, "appletv", "service"),
  site("aha", "aha", /\baha (video|ott)\b|^aha$/, "aha.video", "service"),
  icon("sun-nxt", "Sun NXT", /\bsun ?nxt\b/, "https://is1-ssl.mzstatic.com/image/thumb/Purple221/v4/ea/43/c1/ea43c1e5-c93d-0237-92b4-7488e8676355/AppIcon-0-0-1x_U007emarketing-0-11-0-sRGB-85-220.png/512x512bb.png", "service"),
  site("hoichoi", "hoichoi", /\bhoichoi\b/, "hoichoi.tv", "service", "jpg"),
  site("eros-now", "Eros Now", /\beros ?now\b/, "erosnow.com", "service", "jpg"),
  site("discovery-plus", "discovery+", /\bdiscovery ?plus\b|^discovery$/, "discoveryplus.com", "service"),
  icon("shemaroome", "ShemarooMe", /\bshemaroo/, "https://is1-ssl.mzstatic.com/image/thumb/Purple221/v4/6b/64/d6/6b64d699-ee79-83db-85e4-63995a1564da/NwShemarooLogo-0-0-1x_U007emarketing-0-8-0-85-220.png/512x512bb.png", "service"),
  site("lionsgate-play", "Lionsgate Play", /\blionsgate\b/, "lionsgateplay.com", "service"),
  si("youtube-music", "YouTube Music", /\byoutube music\b|\byt music\b/, "youtubemusic", "service"),
  si("youtube", "YouTube", /\byoutube\b/, "youtube", "service"),

  // Music and books.
  si("spotify", "Spotify", /\bspotify\b/, "spotify", "service"),
  site("jiosaavn", "JioSaavn", /\bjio ?saavn\b|\bsaavn\b/, "jiosaavn.com", "service"),
  site("gaana", "Gaana", /\bgaana\b/, "gaana.com", "service"),
  si("apple-music", "Apple Music", /\bapple music\b/, "applemusic", "service"),
  si("audible", "Audible", /\baudible\b/, "audible", "service"),
  site("wynk", "Wynk Music", /\bwynk\b/, "wynk.in", "service"),
  site("pocket-fm", "Pocket FM", /\bpocket ?fm\b/, "pocketfm.com", "service"),
  site("kuku-fm", "Kuku FM", /\bkuku ?fm\b/, "kukufm.com", "service"),
  site("et-prime", "ET Prime", /\bet prime\b|\beconomic times\b/, "economictimes.indiatimes.com", "service", "jpg"),
  site("toi", "The Times of India", /\btimes of india\b|\btoi plus\b/, "timesofindia.indiatimes.com", "service"),
  icon("the-hindu", "The Hindu", /\bthe hindu\b/, "https://is1-ssl.mzstatic.com/image/thumb/Purple211/v4/bb/db/5a/bbdb5a18-6858-e698-884d-89589cfd5a8c/AppIcon-0-0-1x_U007emarketing-0-8-0-85-220.png/512x512bb.png", "service"),
  site("hindustan-times", "Hindustan Times", /\bhindustan times\b/, "hindustantimes.com", "service"),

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
  site("vijay-sales", "Vijay Sales", /\bvijay sales\b/, "vijaysales.com", "shop", "jpg"),
  site("reliance-retail", "Reliance Retail", /\breliance (digital|trends|fresh|smart|retail|jewels)\b|\bsmart bazaar\b/, "relianceretail.com", "shop"),
  site("shoppers-stop", "Shoppers Stop", /\bshoppers ?stop\b/, "shoppersstop.com", "shop"),
  site("lifestyle", "Lifestyle", /\blifestyle stores?\b|^lifestyle$/, "lifestylestores.com", "shop"),
  icon("pantaloons", "Pantaloons", /\bpantaloons\b/, "https://imagescdn.pantaloons.com/img/app/brands/pantaloons/pwa/manifest-icon-512.png", "shop"),
  site("max-fashion", "Max Fashion", /\bmax (fashion|retail)\b/, "maxfashion.in", "shop"),
  site("bewakoof", "Bewakoof", /\bbewakoof\b/, "bewakoof.com", "shop"),
  site("tanishq", "Tanishq", /\btanishq\b/, "tanishq.co.in", "shop"),
  site("titan", "Titan", /\btitan\b/, "titan.co.in", "shop"),
  site("joyalukkas", "Joyalukkas", /\bjoyalukkas\b/, "joyalukkas.in", "shop"),
  site("bluestone", "BlueStone", /\bblue ?stone\b/, "bluestone.com", "shop"),
  site("nobroker", "NoBroker", /\bno ?broker\b/, "nobroker.in", "shop"),
  site("magicbricks", "Magicbricks", /\bmagic ?bricks\b/, "magicbricks.com", "shop"),
  site("99acres", "99acres", /\b99 ?acres\b/, "99acres.com", "shop"),
  site("housing", "Housing.com", /\bhousing com\b/, "housing.com", "shop"),
  site("porter", "Porter", /\bporter\b/, "porter.in", "shop"),
  site("delhivery", "Delhivery", /\bdelhivery\b/, "delhivery.com", "shop"),
  si("swiggy", "Swiggy", /\bswiggy\b|\binstamart\b/, "swiggy", "food"),
  si("zomato", "Zomato", /\bzomato\b/, "zomato", "food"),
  site("zepto", "Zepto", /\bzepto\b/, "zeptonow.com", "food", "jpg"),
  site("blinkit", "Blinkit", /\bblinkit\b|\bgrofers\b/, "blinkit.com", "food"),
  si("bigbasket", "BigBasket", /\bbig ?basket\b|\bbb ?now\b/, "bigbasket", "food"),
  site("jiomart", "JioMart", /\bjio ?mart\b/, "jiomart.com", "food"),
  site("dmart", "DMart", /\bd ?mart\b|\bavenue supermarts\b/, "dmart.in", "food", "jpg"),
  site("country-delight", "Country Delight", /\bcountry delight\b/, "countrydelight.in", "food"),
  si("dunzo", "Dunzo", /\bdunzo\b/, "dunzo", "food"),
  si("uber-eats", "Uber Eats", /\buber ?eats\b/, "ubereats", "food"),
  site("eatsure", "EatSure", /\beat ?sure\b/, "eatsure.com", "food"),
  site("dominos", "Domino's", /\bdominos\b|\bdomino s?\b/, "dominos.com", "food"),
  site("pizza-hut", "Pizza Hut", /\bpizza ?hut\b/, "pizzahut.co.in", "food"),
  si("mcdonalds", "McDonald's", /\bmc ?donald s?\b|\bmcdonalds\b/, "mcdonalds", "food"),
  si("kfc", "KFC", /\bkfc\b/, "kfc", "food"),
  si("burger-king", "Burger King", /\bburger king\b/, "burgerking", "food"),
  si("starbucks", "Starbucks", /\bstarbucks\b/, "starbucks", "food"),
  site("freshtohome", "FreshToHome", /\bfresh ?to ?home\b/, "freshtohome.com", "food"),
  icon("natures-basket", "Nature's Basket", /\bnature s basket\b|\bnatures basket\b/, "https://www.naturesbasket.co.in/manifest-logo-nb-large.png", "food"),
  site("ratnadeep", "Ratnadeep", /\bratnadeep\b/, "ratnadeepretail.com", "food", "jpg"),
  icon("subway", "Subway", /\bsubway\b/, "https://subway.in/logo512.png", "food"),
  site("haldirams", "Haldiram's", /\bhaldiram s?\b|\bhaldirams\b/, "haldirams.com", "food"),
  site("chai-point", "Chai Point", /\bchai point\b/, "chaipoint.com", "food"),
  site("third-wave", "Third Wave Coffee", /\bthird wave\b/, "thirdwavecoffee.in", "food"),
  site("ccd", "Café Coffee Day", /\bcaf[eé] coffee day\b|\bccd\b/, "cafecoffeeday.com", "food"),
  site("wow-momo", "Wow! Momo", /\bwow ?momo\b/, "wowmomo.com", "food", "jpg"),
  site("box8", "Box8", /\bbox ?8\b/, "box8.in", "food"),
  site("baskin-robbins", "Baskin Robbins", /\bbaskin\b/, "baskinrobbinsindia.com", "food"),

  // Phone, broadband and TV. Jio after JioHotstar, JioSaavn and JioMart above, and Jio-bp at the top.
  si("airtel", "Airtel", /\bairtel\b/, "airtel", "bills"),
  si("jio", "Jio", /\bjio\b|\bjio ?fiber\b/, "jio", "bills"),
  site("vi", "Vi", /\bvi\b|\bvodafone\b|\bvodafone idea\b/, "myvi.in", "bills"),
  icon("bsnl", "BSNL", /\bbsnl\b/, "https://is1-ssl.mzstatic.com/image/thumb/Purple211/v4/a5/61/f0/a561f019-5f03-bcfb-ff5e-e846fc9c1cec/AppIcon-0-0-1x_U007ephone-0-1-0-85-220.png/512x512bb.png", "bills"),
  site("act", "ACT Fibernet", /\bact fibernet\b|\bact\b/, "actcorp.in", "bills"),
  icon("hathway", "Hathway", /\bhathway\b/, "https://is1-ssl.mzstatic.com/image/thumb/Purple221/v4/15/29/34/1529348c-6643-5e00-12fd-08f5e1b30bb2/AppIcon-1x_U007emarketing-0-6-0-85-220-0.png/512x512bb.png", "bills"),
  icon("excitel", "Excitel", /\bexcitel\b/, "https://is1-ssl.mzstatic.com/image/thumb/Purple211/v4/5d/89/dd/5d89ddae-294e-866f-ba32-1580c53c5f83/AppIcon-0-1x_U007epad-0-0-0-1-0-0-85-220-0.png/512x512bb.png", "bills"),
  site("tata-play", "Tata Play", /\btata (play|sky)\b/, "watch.tataplay.com,tataplay.com", "bills"),
  site("dish-tv", "Dish TV", /\bdish ?tv\b/, "dishtv.in", "bills"),
  site("sun-direct", "Sun Direct", /\bsun direct\b/, "sundirect.in", "bills"),

  // Electricity, gas and fuel.
  site("bescom", "BESCOM", /\bbescom\b/, "bescom.karnataka.gov.in", "bills"),
  icon("tneb", "TANGEDCO", /\btneb\b|\btangedco\b|\btnpdcl\b/, "https://is1-ssl.mzstatic.com/image/thumb/Purple116/v4/78/3a/cb/783acbb5-582d-9272-396b-77a111121173/AppIcon-0-0-1x_U007emarketing-0-0-0-7-0-0-sRGB-0-0-0-GLES2_U002c0-512MB-85-220-0-0.png/512x512bb.png", "bills"),
  site("msedcl", "MSEDCL", /\bmsedcl\b|\bmahavitaran\b|\bmahadiscom\b/, "mahadiscom.in", "bills"),
  icon("adani-electricity", "Adani Electricity", /\badani electricity\b/, "https://is1-ssl.mzstatic.com/image/thumb/Purple221/v4/04/a1/d0/04a1d024-230c-9ad1-80c3-944b8d652bab/AppIcon-0-0-1x_U007emarketing-0-8-0-85-220.png/512x512bb.png", "bills"),
  site("bses", "BSES", /\bbses\b/, "bsesdelhi.com", "bills"),
  site("torrent-power", "Torrent Power", /\btorrent power\b/, "torrentpower.com", "bills"),
  icon("cesc", "CESC", /\bcesc\b/, "https://is1-ssl.mzstatic.com/image/thumb/Purple221/v4/f7/2e/48/f72e481d-68cf-0520-d6ec-00fedecb2fb7/AppIcon-0-0-1x_U007emarketing-0-11-0-85-220.png/512x512bb.png", "bills"),
  icon("kseb", "KSEB", /\bkseb\b|\bkerala state electricity\b/, "https://is1-ssl.mzstatic.com/image/thumb/Purple221/v4/6f/9c/d2/6f9cd221-751b-c22f-d43f-06c59455cc82/AppIcon-0-0-1x_U007emarketing-0-6-0-85-220.png/512x512bb.png", "bills"),
  site("igl", "Indraprastha Gas", /\bigl\b|\bindraprastha gas\b/, "iglonline.net", "bills"),
  icon("indian-oil", "IndianOil", /\bindian ?oil\b|\biocl?\b|\bindane\b/, "https://is1-ssl.mzstatic.com/image/thumb/Purple211/v4/83/28/de/8328de5f-c004-ede2-38bc-659cc5b06b1f/AppIcon-0-0-1x_U007emarketing-0-11-0-85-220.png/512x512bb.png", "bills"),
  icon("hpcl", "HPCL", /\bhpcl\b|\bhindustan petroleum\b|\bhp (pay|gas|petrol|petroleum)\b/, "https://is1-ssl.mzstatic.com/image/thumb/Purple211/v4/69/0b/39/690b39ab-47b0-4f0e-a8f9-9eb756b36569/AppIcon-0-0-1x_U007emarketing-0-11-0-sRGB-85-220.png/512x512bb.png", "bills"),
  icon("bpcl", "BPCL", /\bbpcl\b|\bbharat petroleum\b|\bbharat ?gas\b/, "https://is1-ssl.mzstatic.com/image/thumb/Purple211/v4/13/25/3b/13253bf8-2285-5ab6-68f1-2884b2ad4aa9/AppIcon-0-1x_U007ephone-0-1-0-sRGB-85-220-0.png/512x512bb.png", "bills"),
  si("shell", "Shell", /\bshell (petrol|fuel|station)\b|^shell$/, "shell", "bills"),
  site("nayara", "Nayara Energy", /\bnayara\b/, "nayaraenergy.com", "bills", "jpg"),
  site("fastag", "FASTag", /\bfastag\b|\bnetc\b/, "ihmcl.co.in", "bills", "jpg"),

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
  si("byjus", "BYJU'S", /\bbyju ?s?\b/, "byjus", "service"),
  si("unacademy", "Unacademy", /\bunacademy\b/, "unacademy", "service"),
  site("physics-wallah", "Physics Wallah", /\bphysics ?wall?ah\b/, "pw.live", "service"),
  site("upgrad", "upGrad", /\bupgrad\b/, "upgrad.com", "service"),
  site("vedantu", "Vedantu", /\bvedantu\b/, "vedantu.com", "service"),
  site("simplilearn", "Simplilearn", /\bsimplilearn\b/, "simplilearn.com", "service"),
  site("great-learning", "Great Learning", /\bgreat learning\b/, "mygreatlearning.com", "service"),

  // Games.
  si("playstation", "PlayStation", /\bplaystation\b|\bps ?plus\b|\bpsn\b/, "playstation", "service"),
  site("xbox", "Xbox", /\bxbox\b|\bgame ?pass\b/, "xbox.com", "service"),
  si("discord", "Discord", /\bdiscord\b/, "discord", "service"),

  // Travel, rides and movies. Air India Express is at the top, before Air India.
  icon("irctc", "IRCTC", /\birctc\b/, "https://www.irctc.co.in/nget/assets/images/ic_launcher_xxxxx.png", "travel"),
  site("makemytrip", "MakeMyTrip", /\bmake ?my ?trip\b|\bmmt\b/, "makemytrip.com", "travel"),
  site("goibibo", "Goibibo", /\bgoibibo\b/, "goibibo.com", "travel"),
  site("cleartrip", "Cleartrip", /\bcleartrip\b/, "cleartrip.com", "travel"),
  site("easemytrip", "EaseMyTrip", /\bease ?my ?trip\b/, "easemytrip.com", "travel"),
  site("ixigo", "ixigo", /\bixigo\b/, "ixigo.com", "travel"),
  icon("yatra", "Yatra", /\byatra com\b|^yatra$/, "https://www.yatra.com/apple-touch-icon.png", "travel"),
  icon("redbus", "redBus", /\bred ?bus\b/, "https://s1.rdbuz.com/mweb/images/logos/logo-round_300x300.png", "travel"),
  site("abhibus", "AbhiBus", /\babhibus\b/, "abhibus.com", "travel"),
  si("indigo", "IndiGo", /\bindigo\b/, "indigo", "travel"),
  si("air-india", "Air India", /\bair india\b/, "airindia", "travel"),
  si("akasa-air", "Akasa Air", /\bakasa\b/, "akasaair", "travel"),
  site("spicejet", "SpiceJet", /\bspice ?jet\b/, "spicejet.com", "travel"),
  si("oyo", "OYO", /\boyo\b/, "oyo", "travel"),
  si("airbnb", "Airbnb", /\bairbnb\b/, "airbnb", "travel"),
  si("booking", "Booking.com", /\bbooking com\b/, "bookingdotcom", "travel"),
  si("uber", "Uber", /\buber\b/, "uber", "travel"),
  icon("ola", "Ola", /\bola (cabs?|money|electric)\b|\bolacabs\b|^ola$/, "https://www.olacabs.com/static/frontend/Ola/Cabs/en_US/Magento_Theme/favicon_logo.png", "travel"),
  site("rapido", "Rapido", /\brapido\b/, "rapido.bike", "travel"),
  site("zoomcar", "Zoomcar", /\bzoomcar\b/, "zoomcar.com", "travel"),
  site("yulu", "Yulu", /\byulu\b/, "yulu.bike", "travel"),
  site("delhi-metro", "Delhi Metro", /\bdelhi metro\b|\bdmrc\b/, "delhimetrorail.com", "travel"),
  site("namma-metro", "Namma Metro", /\bnamma metro\b|\bbmrcl?\b/, "bmrc.co.in", "travel"),
  si("bookmyshow", "BookMyShow", /\bbook ?my ?show\b/, "bookmyshow", "travel"),
  site("pvr-inox", "PVR INOX", /\bpvr\b|\binox\b/, "pvrcinemas.com", "travel"),
  site("cinepolis", "Cinépolis", /\bcin[eé]polis\b/, "cinepolisindia.com", "travel"),

  // Health, pharmacy and fitness.
  site("apollo", "Apollo", /\bapollo (pharmacy|hospitals?|24 ?7|clinic|diagnostics)\b|^apollo$/, "apollo247.com", "health"),
  site("pharmeasy", "PharmEasy", /\bpharm ?easy\b/, "pharmeasy.in", "health", "jpg"),
  icon("tata-1mg", "Tata 1mg", /\b1 ?mg\b/, "https://assets.1mg.com/pwa-app/production/dweb/2.0.3/static/images/site-icons/apple-touch-icon-192x192.png", "health"),
  site("medplus", "MedPlus", /\bmed ?plus\b/, "medplusmart.com", "health"),
  site("truemeds", "Truemeds", /\btruemeds\b/, "truemeds.in", "health"),
  icon("practo", "Practo", /\bpracto\b/, "https://www.practo.com/apple-touch-icon.png", "health"),
  site("max-healthcare", "Max Healthcare", /\bmax (healthcare|hospital)s?\b/, "maxhealthcare.in", "health"),
  site("healthifyme", "HealthifyMe", /\bhealthify ?me\b/, "healthifyme.com", "health"),
  site("cult", "cult.fit", /\bcult\b/, "cult.fit", "health"),
  si("headspace", "Headspace", /\bheadspace\b/, "headspace", "health"),
  si("strava", "Strava", /\bstrava\b/, "strava", "health"),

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
