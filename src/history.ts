import type { InvoiceData } from "./types";
import { blankInvoice, normaliseInvoice } from "./storage";

// Past invoices, kept in this browser only, and only once the clinic switches it on: they hold patients' names.
export const HISTORY_KEY = "hop-invoice:history:v1";

export interface PastInvoice {
  /** As printed, e.g. "202613". One entry per number: making an invoice again replaces it. */
  number: string;
  savedAt: string; // ISO time
  /** In paise, as they were when the invoice was made. */
  total: number;
  balance: number;
  invoice: InvoiceData;
}
export interface History {
  on: boolean;
  items: PastInvoice[];
}
export const emptyHistory = (): History => ({ on: false, items: [] });

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const byNewest = (a: PastInvoice, b: PastInvoice) => b.invoice.date.localeCompare(a.invoice.date) || b.savedAt.localeCompare(a.savedAt);

/** Keeps the entries that make sense, so one damaged entry never costs the rest. */
export function normaliseHistory(incoming: unknown): History {
  if (!isObj(incoming)) return emptyHistory();
  const items = (Array.isArray(incoming.items) ? incoming.items : []).flatMap((x: unknown): PastInvoice[] => {
    if (!isObj(x) || typeof x.number !== "string" || !x.number || !isObj(x.invoice)) return [];
    return [{
      number: x.number,
      savedAt: typeof x.savedAt === "string" ? x.savedAt : "",
      total: Number(x.total) || 0,
      balance: Number(x.balance) || 0,
      invoice: normaliseInvoice(x.invoice),
    }];
  });
  return { on: incoming.on === true, items: items.sort(byNewest) };
}

export function loadHistory(storage: Pick<Storage, "getItem"> | undefined = globalThis.localStorage): History {
  try {
    return normaliseHistory(JSON.parse(storage?.getItem(HISTORY_KEY) ?? "null"));
  } catch {
    return emptyHistory();
  }
}

/** False when the browser won't store it (blocked or full). */
export function saveHistory(history: History, storage: Pick<Storage, "setItem"> | undefined = globalThis.localStorage): boolean {
  try {
    storage?.setItem(HISTORY_KEY, JSON.stringify(history));
    return true;
  } catch {
    return false;
  }
}

export const remember = (history: History, entry: PastInvoice): History =>
  history.on ? { ...history, items: [entry, ...history.items.filter((x) => x.number !== entry.number)].sort(byNewest) } : history;

/** The saved invoice that already has this number, when it was for someone else. */
export const clashWith = (history: History, number: string, invoice: InvoiceData): PastInvoice | undefined =>
  history.items.find((x) => x.number === number && x.invoice.patientName.trim().toLocaleLowerCase() !== invoice.patientName.trim().toLocaleLowerCase());

export const forget = (history: History, number: string): History => ({ ...history, items: history.items.filter((x) => x.number !== number) });

/** Adds the invoices of a backup file. Where both have a number, the one made later wins. */
export function mergeHistory(current: History, incoming: History): History {
  const all = new Map(current.items.map((x) => [x.number, x]));
  for (const x of incoming.items) {
    const mine = all.get(x.number);
    if (!mine || x.savedAt > mine.savedAt) all.set(x.number, x);
  }
  return { on: current.on || incoming.on, items: [...all.values()].sort(byNewest) };
}

/** The past invoices in a backup file; none for a file made before History, or with it off. */
export function importHistory(text: string): History {
  try {
    const parsed: unknown = JSON.parse(text);
    return isObj(parsed) ? normaliseHistory(parsed.history) : emptyHistory();
  } catch {
    return emptyHistory();
  }
}

/** By name, phone, patient ID or invoice number; every word has to match something. */
export function search(items: PastInvoice[], query: string): PastInvoice[] {
  const words = query.toLocaleLowerCase().split(/\s+/).filter(Boolean);
  return items.filter(({ number, invoice: i }) => {
    const text = `${number} ${i.patientName} ${i.patientPhone.replace(/\s/g, "")} ${i.patientPhone} ${i.patientId}`.toLocaleLowerCase();
    return words.every((w) => text.includes(w));
  });
}

/** A new invoice for the same patient: their details and sessions, with a new number, today's date and nothing paid. */
export function nextFor(past: InvoiceData, number: number): InvoiceData {
  const fresh = blankInvoice(number);
  return {
    ...past, number, date: fresh.date, dueDate: "", validity: "", payments: [], notes: "",
    items: past.items.map((item) => ({ ...item, date: item.date ? fresh.date : "" })),
  };
}
