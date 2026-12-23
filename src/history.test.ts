import { describe, expect, it } from "vitest";
import {
  clashWith, emptyHistory, forget, HISTORY_KEY, importHistory, loadHistory, mergeHistory, nextFor, normaliseHistory, remember, saveHistory, search,
  type PastInvoice,
} from "./history";
import { blankInvoice, defaultSaved, exportJson, importJson, makeSetupLink, todayISO } from "./storage";
import type { InvoiceData } from "./types";

const invoice = (o: Partial<InvoiceData> = {}): InvoiceData => ({ ...blankInvoice(13), date: "2026-12-20", ...o });
const past = (number: string, o: Partial<PastInvoice> = {}): PastInvoice => ({ number, savedAt: "2026-12-20T10:00:00.000Z", total: 80000, balance: 0, invoice: invoice(), ...o });
const on = (...items: PastInvoice[]) => ({ on: true, items });

describe("keeping past invoices", () => {
  it("is off until it's switched on: nothing about a patient is kept", () => {
    expect(loadHistory({ getItem: () => null })).toEqual({ on: false, items: [] });
    expect(remember(emptyHistory(), past("202613")).items).toEqual([]);
  });

  it("keeps one copy per number, the latest, newest date first", () => {
    let h = remember(on(), past("202613", { invoice: invoice({ date: "2026-12-01" }) }));
    h = remember(h, past("202614", { invoice: invoice({ date: "2026-12-05" }) }));
    h = remember(h, past("202613", { total: 90000, invoice: invoice({ date: "2026-12-01" }) }));
    expect(h.items.map((x) => [x.number, x.total])).toEqual([["202614", 80000], ["202613", 90000]]);
    expect(forget(h, "202614").items.map((x) => x.number)).toEqual(["202613"]);
  });

  it("notices a number that's already someone else's, but not the same invoice made again", () => {
    const h = on(past("202613", { invoice: invoice({ patientName: "Asha Rao" }) }));
    expect(clashWith(h, "202613", invoice({ patientName: "Ravi" }))?.invoice.patientName).toBe("Asha Rao");
    expect(clashWith(h, "202613", invoice({ patientName: " asha rao " }))).toBeUndefined();
    expect(clashWith(h, "202614", invoice({ patientName: "Ravi" }))).toBeUndefined();
  });

  it("survives a round trip, and says when the browser won't store it", () => {
    const store = new Map<string, string>();
    const h = on(past("202613", { invoice: invoice({ patientName: "Asha", items: [{ id: "a", date: "", description: "Session", sac: "9993", qty: 2, unit: "Session", rate: 800, discount: 0, gstRate: 0 }], payments: [{ id: "p", amount: 500, mode: "Cash" }] }) }));
    expect(saveHistory(h, { setItem: (k, v) => void store.set(k, v) })).toBe(true);
    expect([...store.keys()]).toEqual([HISTORY_KEY]);
    expect(loadHistory({ getItem: (k) => store.get(k) ?? null })).toEqual(h);
    expect(saveHistory(h, { setItem: () => { throw new Error("full"); } })).toBe(false);
  });

  it("drops damaged entries and repairs half-damaged ones without losing the rest", () => {
    expect(loadHistory({ getItem: () => "{oops" })).toEqual(emptyHistory());
    const h = normaliseHistory({ on: "yes", items: [null, 5, { number: "" }, { number: "1" }, { number: "2", total: "abc", invoice: { patientName: 7, items: [null, { qty: "3", rate: 100 }], payments: [{ amount: 5, mode: "Gold" }] } }] });
    expect(h.on).toBe(false);
    expect(h.items).toHaveLength(1);
    expect(h.items[0]).toMatchObject({ number: "2", total: 0, invoice: { patientName: "", items: [{ qty: 3, rate: 100, description: "" }], payments: [{ amount: 5, mode: "UPI" }] } });
  });
});

describe("finding and repeating", () => {
  const items = [past("202613", { invoice: invoice({ patientName: "Asha Rao", patientPhone: "98765 43210" }) }), past("202614", { invoice: invoice({ patientName: "Ravi", patientId: "P-7" }) })];
  it.each([["asha", 1], ["RAO asha", 1], ["9876543210", 1], ["98765 43210", 1], ["2026", 2], ["p-7", 1], ["asha ravi", 0], ["  ", 2]])("searching %j finds %i", (q, n) => {
    expect(search(items, q)).toHaveLength(n);
  });

  it("a new invoice for the same patient starts unpaid, today, with the next number", () => {
    const old = invoice({ patientName: "Asha", number: 13, notes: "x", dueDate: "2026-12-30", validity: "1 month", payments: [{ id: "p", amount: 800, mode: "UPI" }],
      items: [{ id: "a", date: "2026-12-01", description: "Session", sac: "", qty: 1, unit: "Session", rate: 800, discount: 0, gstRate: 0 }, { id: "b", date: "", description: "Visit", sac: "", qty: 1, unit: "Visit", rate: 1200, discount: 0, gstRate: 0 }] });
    const next = nextFor(old, 20);
    expect(next).toMatchObject({ patientName: "Asha", number: 20, date: todayISO(), dueDate: "", validity: "", notes: "", payments: [] });
    expect(next.items.map((i) => i.date)).toEqual([todayISO(), ""]);
    expect(old.payments).toHaveLength(1);
  });
});

describe("backup and setup link", () => {
  const h = on(past("202613", { invoice: invoice({ patientName: "Asha Rao" }) }));
  it("the backup file carries past invoices, and still loads as settings", () => {
    const file = exportJson(defaultSaved(), h);
    expect(importHistory(file)).toEqual(h);
    expect(importJson(file)?.clinic.name).toBe("House of Physio");
    expect(importHistory(exportJson(defaultSaved(), emptyHistory()))).toEqual(emptyHistory()); // like a file from before History
    expect(importHistory("not json")).toEqual(emptyHistory());
  });
  it("loading one adds to what's here; the invoice made later wins", () => {
    const mine = on(past("202613", { total: 1, savedAt: "2026-12-21" }), past("202615"));
    const file = { on: false, items: [past("202613", { total: 2, savedAt: "2026-12-20" }), past("202614", { total: 3 })] };
    const both = mergeHistory(mine, file);
    expect(Object.fromEntries(both.items.map((x) => [x.number, x.total]))).toEqual({ 202613: 1, 202614: 3, 202615: 80000 });
    expect(both.on).toBe(true);
  });
  it("the setup link never holds a patient's name", () => {
    const link = makeSetupLink({ ...defaultSaved(), history: h } as never, "https://x.in/");
    const payload = atob(link.split("#setup=")[1].replace(/-/g, "+").replace(/_/g, "/"));
    expect(payload).toContain("House of Physio");
    expect(payload).not.toContain("Asha");
  });
});
