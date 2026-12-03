/*
 * Merchant suggestions, as the owner types.
 *
 * Typing "B" should offer Bakery and Bread: the merchants already in the history that start
 * with what has been typed. After those come merchants with a later word that starts with it,
 * so "ba" also finds "Big Bazaar" -- further down, because a name that starts with the letters
 * is far more likely to be the one meant. Within each group the merchant used most comes first.
 *
 * Case is ignored throughout, and a merchant that is exactly what has already been typed is not
 * offered back: there would be nothing to complete.
 */
export type MerchantCount = { name: string; count: number };

const SEPARATOR = /[\s\-/&.,()]/;

/**
 * Where in a name the typed text matches: at the start, or at the start of a later word. -1 when
 * it matches neither, which is also when the merchant is not suggested at all.
 */
export function matchStart(name: string, query: string): number {
  const key = name.toLocaleLowerCase();
  const typed = query.trim().toLocaleLowerCase();
  if (!typed) return -1;
  for (let at = 0; at <= key.length - typed.length; at += 1) {
    if ((at === 0 || SEPARATOR.test(key[at - 1])) && key.startsWith(typed, at)) return at;
  }
  return -1;
}

export function suggestMerchants(merchants: MerchantCount[], query: string, limit = 6): string[] {
  const typed = query.trim().toLocaleLowerCase();
  if (!typed) return [];
  const starts: MerchantCount[] = [];
  const words: MerchantCount[] = [];
  const seen = new Set<string>();
  for (const merchant of merchants) {
    const name = merchant.name.trim();
    const key = name.toLocaleLowerCase();
    if (!name || key === typed || seen.has(key)) continue;
    seen.add(key);
    const at = matchStart(name, typed);
    if (at === 0) starts.push(merchant);
    else if (at > 0) words.push(merchant);
  }
  const byUse = (a: MerchantCount, b: MerchantCount) => b.count - a.count || a.name.localeCompare(b.name);
  return [...starts.sort(byUse), ...words.sort(byUse)].slice(0, limit).map((merchant) => merchant.name.trim());
}
