import { PAY_MODES, type Clinic, type Design, type InvoiceData, type Saved, type SectionId, type Settings } from "./types";

export const STORAGE_KEY = "hop-invoice:v1";

export const uid = () => Math.random().toString(36).slice(2, 10);

export const DEFAULT_TERMS = [
  "1. Payment is non refundable and non transferable.",
  "2. Patients must complete all sessions within the prescribed validity period.",
  "3. Missed sessions without prior notice will be considered as utilised.",
  "4. Payment of this bill implies acceptance of all terms and conditions.",
].join("\n");

// Bank, UPI, phone and address are left empty on purpose: this code is public,
// so those are typed into the app and saved only in the browser.
export const defaultClinic = (): Clinic => ({
  name: "House of Physio",
  address: "",
  phone: "",
  email: "",
  state: "Uttar Pradesh",
  gstin: "",
  pan: "",
  practitioner: "",
  qualification: "",
  registration: "",
  tagline: "Movement heals. Awareness guides recovery.",
  accountName: "",
  accountNumber: "",
  ifsc: "",
  bankBranch: "",
  upiId: "",
  terms: DEFAULT_TERMS,
  logo: "",
  signature: "",
});

export const ALL_SECTIONS: SectionId[] = ["bank", "qr", "notes", "terms", "signature"];

export const defaultDesign = (): Design => ({
  template: "modern",
  accent: "#1f6f8b",
  text: "#1f2937",
  font: "Inter",
  pageSize: "A4",
  margin: 36,
  logoSize: 52,
  striped: false,
  pageNumbers: false,
  showStamp: true,
  emptySignatureLine: false,
  roundOff: true,
  labels: {
    title: "",
    copy: "Original for recipient",
    billTo: "Patient",
    practitioner: "Physiotherapist",
    service: "Service",
    footer: "Thank you · Get well soon!",
  },
  sectionOrder: [...ALL_SECTIONS],
  hiddenSections: [],
  hiddenColumns: ["discount"],
});

export const defaultSettings = (): Settings => ({
  gstMode: false,
  prefix: "2026",
  nextNumber: 13,
  autoNumber: true,
  dueDays: 15,
  presets: [
    { id: uid(), name: "Initial assessment", rate: 800, unit: "Session" },
    { id: uid(), name: "Treatment session", rate: 800, unit: "Session" },
    { id: uid(), name: "Ortho rehabilitation", rate: 800, unit: "Session" },
    { id: uid(), name: "Home visit", rate: 1200, unit: "Visit" },
    { id: uid(), name: "Package · 10 sessions", rate: 7000, unit: "Package" },
  ],
});

export const defaultSaved = (): Saved => ({
  version: 1,
  clinic: defaultClinic(),
  design: defaultDesign(),
  settings: defaultSettings(),
});

export const todayISO = (d = new Date()) => {
  const z = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
  return z.toISOString().slice(0, 10);
};

export const blankInvoice = (number: number): InvoiceData => ({
  patientName: "",
  patientPhone: "",
  patientId: "",
  patientAddress: "",
  patientGstin: "",
  patientState: "",
  referredBy: "",
  number,
  date: todayISO(),
  dueDate: "",
  validity: "",
  items: [],
  overallDiscount: 0,
  extraChargeLabel: "Travel charge",
  extraCharge: 0,
  payments: [],
  customFields: [],
  notes: "",
});

const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/** Copies only known keys with the same type as the default, so bad or old data can't break the app. */
function mergeKnown<T>(base: T, incoming: unknown): T {
  if (!isObj(base) || !isObj(incoming)) return base;
  const out: Record<string, unknown> = { ...base };
  for (const [k, def] of Object.entries(base)) {
    const v = incoming[k];
    if (v === undefined) continue;
    if (Array.isArray(def)) out[k] = Array.isArray(v) ? v : def;
    else if (isObj(def)) out[k] = mergeKnown(def, v);
    else if (typeof v === typeof def) out[k] = v;
  }
  return out as T;
}

export function normalise(incoming: unknown): Saved {
  const s = mergeKnown(defaultSaved(), incoming);
  const valid = new Set<string>(ALL_SECTIONS);
  const order = s.design.sectionOrder.filter((x) => valid.has(x));
  for (const x of ALL_SECTIONS) if (!order.includes(x)) order.push(x);
  s.design.sectionOrder = order;
  s.design.hiddenSections = s.design.hiddenSections.filter((x) => valid.has(x));
  s.settings.presets = s.settings.presets
    .filter((p) => isObj(p) && typeof p.name === "string")
    .map((p) => ({
      id: typeof p.id === "string" ? p.id : uid(),
      name: p.name as string,
      rate: Number(p.rate) || 0,
      unit: typeof p.unit === "string" ? p.unit : /package/i.test(String(p.name)) ? "Package" : "Session",
    }));
  if (!Number.isFinite(s.settings.nextNumber) || s.settings.nextNumber < 1) s.settings.nextNumber = 1;
  return s;
}

/** An invoice read back from storage or a file: every field is there and has the right type. */
export function normaliseInvoice(incoming: unknown): InvoiceData {
  const out = mergeKnown(blankInvoice(1), incoming);
  const num = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);
  const str = (v: unknown) => (typeof v === "string" ? v : "");
  const rows = (list: unknown[]) => list.filter(isObj);
  out.items = rows(out.items).map((x) => ({
    id: str(x.id) || uid(), date: str(x.date), description: str(x.description), sac: str(x.sac), qty: num(x.qty),
    unit: str(x.unit), rate: num(x.rate), discount: num(x.discount), gstRate: num(x.gstRate),
  }));
  out.payments = rows(out.payments).map((x) => ({
    id: str(x.id) || uid(), amount: num(x.amount), mode: PAY_MODES.find((m) => m === x.mode) ?? "UPI",
  }));
  out.customFields = rows(out.customFields).map((x) => ({ id: str(x.id) || uid(), label: str(x.label), value: str(x.value) }));
  return out;
}

/** Storage can be blocked (private mode) or full: the app keeps working, it just doesn't save. */
export function load(storage: Pick<Storage, "getItem"> | undefined = globalThis.localStorage): Saved {
  try {
    const raw = storage?.getItem(STORAGE_KEY);
    return raw ? normalise(JSON.parse(raw)) : defaultSaved();
  } catch {
    return defaultSaved();
  }
}

export function save(
  data: Saved,
  storage: Pick<Storage, "setItem"> | undefined = globalThis.localStorage,
): boolean {
  try {
    storage?.setItem(STORAGE_KEY, JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
}

// ---------- setup link ----------

const toB64Url = (text: string) => {
  const bytes = new TextEncoder().encode(text);
  let bin = "";
  bytes.forEach((b) => (bin += String.fromCharCode(b)));
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

const fromB64Url = (s: string) => {
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4);
  const bin = atob(b64);
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
};

/**
 * Packs clinic details, design and settings into the part of the link after `#`,
 * which browsers never send to the server. Logo and signature are left out to keep
 * the link short.
 */
export function makeSetupLink(data: Saved, baseUrl: string): string {
  // Named one by one: nothing else that might be handed in (past invoices) can end up in a link.
  const slim: Saved = { version: data.version, clinic: { ...data.clinic, logo: "", signature: "" }, design: data.design, settings: data.settings };
  return `${baseUrl.split("#")[0]}#setup=${toB64Url(JSON.stringify(slim))}`;
}

export function readSetupHash(hash: string): Saved | null {
  const m = hash.match(/[#&]setup=([A-Za-z0-9_-]+)/);
  if (!m) return null;
  try {
    return normalise(JSON.parse(fromB64Url(m[1])));
  } catch {
    return null;
  }
}

/** When loading a setup link, keep the logo and signature this browser already has. */
export function applySetup(current: Saved, incoming: Saved): Saved {
  return {
    ...incoming,
    clinic: {
      ...incoming.clinic,
      logo: incoming.clinic.logo || current.clinic.logo,
      signature: incoming.clinic.signature || current.clinic.signature,
    },
  };
}

// ---------- export / import ----------

/** The backup file: the settings, plus past invoices when there are any. */
export const exportJson = (data: Saved, history?: { items: unknown[] }) =>
  JSON.stringify(history?.items.length ? { ...data, history } : data, null, 2);

export function importJson(text: string): Saved | null {
  try {
    const parsed: unknown = JSON.parse(text);
    if (!isObj(parsed) || !("clinic" in parsed || "design" in parsed)) return null;
    return normalise(parsed);
  } catch {
    return null;
  }
}

export const invoiceNumber = (prefix: string, n: number) => `${prefix}${n}`;

/** name@bank, the shape every UPI app accepts. */
export const isUpiId = (v: string) => /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z][a-zA-Z0-9.-]{1,64}$/.test(v.trim());
