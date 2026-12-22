import type { InvoiceData, Item } from "./types";

/**
 * All money is worked out in paise (whole numbers) so totals never drift by a paisa.
 * Inputs are rupees as the user typed them.
 */
export const toPaise = (rupees: number): number =>
  Number.isFinite(rupees) ? Math.round(rupees * 100) : 0;

export interface RowResult {
  id: string;
  gross: number; // qty * rate
  discount: number; // row discount actually applied (never more than gross)
  net: number; // gross - discount
}

export interface TaxLine {
  rate: number; // percent
  base: number; // taxable value at this rate, paise
  cgst: number;
  sgst: number;
  igst: number;
}

export interface Totals {
  rows: RowResult[];
  subtotal: number;
  overallDiscount: number;
  taxable: number;
  taxLines: TaxLine[];
  cgst: number;
  sgst: number;
  igst: number;
  interState: boolean;
  extraCharge: number;
  extraChargeTax: number;
  beforeRound: number;
  roundOff: number;
  total: number;
  paid: number;
  balance: number; // negative = more received than billed
}

export interface CalcOptions {
  gstMode: boolean;
  clinicState: string;
  roundOff: boolean;
  /** GST rate for the extra charge, percent (GST mode only). */
  extraChargeGstRate?: number;
}

const clampMoney = (n: number) => (Number.isFinite(n) && n > 0 ? n : 0);

/** Same state (or patient state unknown) means CGST + SGST; a different state means IGST. */
export function isInterState(clinicState: string, patientState: string): boolean {
  const a = clinicState.trim().toLowerCase();
  const b = patientState.trim().toLowerCase();
  return a !== "" && b !== "" && a !== b;
}

/**
 * Splits `amount` across `weights` in proportion, in whole paise, so the parts add up
 * exactly to `amount` (largest remainder method).
 */
export function allocate(amount: number, weights: number[]): number[] {
  const sum = weights.reduce((t, w) => t + w, 0);
  if (amount <= 0 || sum <= 0) return weights.map(() => 0);
  const exact = weights.map((w) => (amount * w) / sum);
  const parts = exact.map(Math.floor);
  let left = amount - parts.reduce((t, p) => t + p, 0);
  const order = exact
    .map((e, i) => ({ i, frac: e - Math.floor(e) }))
    .sort((x, y) => y.frac - x.frac || x.i - y.i);
  for (let k = 0; left > 0 && k < order.length; k++, left--) parts[order[k].i] += 1;
  return parts;
}

export function rowResult(item: Item): RowResult {
  const qty = clampMoney(item.qty);
  const gross = Math.round(qty * toPaise(clampMoney(item.rate)));
  const discount = Math.min(gross, toPaise(clampMoney(item.discount)));
  return { id: item.id, gross, discount, net: gross - discount };
}

export function calculate(inv: InvoiceData, opt: CalcOptions): Totals {
  const rows = inv.items.map(rowResult);
  const subtotal = rows.reduce((t, r) => t + r.net, 0);
  const overallDiscount = Math.min(subtotal, toPaise(clampMoney(inv.overallDiscount)));
  const taxable = subtotal - overallDiscount;
  const interState = opt.gstMode && isInterState(opt.clinicState, inv.patientState);

  // Overall discount lowers each row's taxable value in proportion.
  const share = allocate(overallDiscount, rows.map((r) => r.net));
  const byRate = new Map<number, number>();
  rows.forEach((r, i) => {
    const rate = opt.gstMode ? clampMoney(inv.items[i].gstRate) : 0;
    byRate.set(rate, (byRate.get(rate) ?? 0) + r.net - share[i]);
  });

  const taxFor = (base: number, rate: number): Omit<TaxLine, "rate" | "base"> => {
    if (!opt.gstMode || rate === 0) return { cgst: 0, sgst: 0, igst: 0 };
    if (interState) return { cgst: 0, sgst: 0, igst: Math.round((base * rate) / 100) };
    const half = Math.round((base * rate) / 200);
    return { cgst: half, sgst: half, igst: 0 };
  };

  const taxLines: TaxLine[] = opt.gstMode
    ? [...byRate.entries()]
        .filter(([, base]) => base > 0)
        .sort(([a], [b]) => a - b)
        .map(([rate, base]) => ({ rate, base, ...taxFor(base, rate) }))
    : [];

  const extraCharge = toPaise(clampMoney(inv.extraCharge));
  const extraTax = taxFor(extraCharge, clampMoney(opt.extraChargeGstRate ?? 0));
  const extraChargeTax = extraTax.cgst + extraTax.sgst + extraTax.igst;

  const cgst = taxLines.reduce((t, l) => t + l.cgst, 0) + extraTax.cgst;
  const sgst = taxLines.reduce((t, l) => t + l.sgst, 0) + extraTax.sgst;
  const igst = taxLines.reduce((t, l) => t + l.igst, 0) + extraTax.igst;

  const beforeRound = taxable + cgst + sgst + igst + extraCharge;
  const total = opt.roundOff ? Math.round(beforeRound / 100) * 100 : beforeRound;
  const paid = inv.payments.reduce((t, p) => t + toPaise(clampMoney(p.amount)), 0);

  return {
    rows,
    subtotal,
    overallDiscount,
    taxable,
    taxLines,
    cgst,
    sgst,
    igst,
    interState,
    extraCharge,
    extraChargeTax,
    beforeRound,
    roundOff: total - beforeRound,
    total,
    paid,
    balance: total - paid,
  };
}

/** ₹1,23,456.50 (Indian grouping). Negative values get a leading minus. */
export function inr(paise: number, symbol = true): string {
  const neg = paise < 0;
  const abs = Math.abs(paise);
  const rupees = Math.floor(abs / 100);
  const p = String(abs % 100).padStart(2, "0");
  const s = String(rupees);
  const last3 = s.slice(-3);
  const rest = s.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",");
  const grouped = rest ? `${rest},${last3}` : last3;
  return `${neg ? "−" : ""}${symbol ? "₹" : ""}${grouped}.${p}`;
}

const ONES = [
  "", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten",
  "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen",
  "Eighteen", "Nineteen",
];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

function twoDigits(n: number): string {
  if (n < 20) return ONES[n];
  return TENS[Math.floor(n / 10)] + (n % 10 ? " " + ONES[n % 10] : "");
}

function threeDigits(n: number): string {
  const h = Math.floor(n / 100);
  const r = n % 100;
  return [h ? ONES[h] + " Hundred" : "", r ? twoDigits(r) : ""].filter(Boolean).join(" ");
}

/** Whole number in Indian words: lakh and crore. */
export function numberToIndianWords(n: number): string {
  n = Math.floor(Math.abs(n));
  if (n === 0) return "Zero";
  const parts: string[] = [];
  const crore = Math.floor(n / 1e7);
  if (crore) parts.push(numberToIndianWords(crore) + " Crore");
  const lakh = Math.floor(n / 1e5) % 100;
  if (lakh) parts.push(twoDigits(lakh) + " Lakh");
  const thousand = Math.floor(n / 1e3) % 100;
  if (thousand) parts.push(twoDigits(thousand) + " Thousand");
  const rest = n % 1000;
  if (rest) parts.push(threeDigits(rest));
  return parts.join(" ");
}

/** "Rupees Four Thousand Six Hundred and Fifty Paise Only" */
export function amountInWords(paise: number): string {
  const abs = Math.abs(paise);
  const rupees = Math.floor(abs / 100);
  const p = abs % 100;
  const minus = paise < 0 ? "Minus " : "";
  const r = `Rupees ${numberToIndianWords(rupees)}`;
  return `${minus}${r}${p ? ` and ${twoDigits(p)} Paise` : ""} Only`;
}
