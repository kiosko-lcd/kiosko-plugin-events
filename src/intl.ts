/**
 * Intl's formatters, made once for each language and style: making one is
 * slow and keeps memory of its own, and the widgets write dates and prices
 * on every paint.
 */
const dates = new Map<string, Intl.DateTimeFormat>();
const numbers = new Map<string, Intl.NumberFormat>();

function kept<T>(map: Map<string, T>, key: string, make: () => T): T {
  let f = map.get(key);
  if (!f) {
    if (map.size > 200) map.clear();
    map.set(key, (f = make()));
  }
  return f;
}

/** `new Intl.DateTimeFormat(locale, o)`, made once. */
export const dateFormat = (locale: string, o: Intl.DateTimeFormatOptions) => kept(dates, `${locale}|${JSON.stringify(o)}`, () => new Intl.DateTimeFormat(locale, o));

/** `new Intl.NumberFormat(locale, o)`, made once. */
export const numberFormat = (locale: string, o: Intl.NumberFormatOptions) => kept(numbers, `${locale}|${JSON.stringify(o)}`, () => new Intl.NumberFormat(locale, o));
