// Money is handled as whole cents so 0.1 + 0.2 style errors cannot happen.
export function toCents(value) {
  const s = String(value).trim();
  if (!/^\d+(\.\d{1,2})?$/.test(s)) throw new Error(`Invalid money value: ${value}`);
  const [whole, frac = ""] = s.split(".");
  return Number(whole) * 100 + Number(frac.padEnd(2, "0"));
}
export const fromCents = (c) => c / 100;
