import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Area, Check, Num, Section, Select, Text } from "./fields";
import {
  clashWith, emptyHistory, forget, importHistory, loadHistory, mergeHistory, nextFor, remember, saveHistory, search,
  type History, type PastInvoice,
} from "./history";
import { readImage } from "./image";
import { inr } from "./money";
import { autoTitle } from "./pdf/InvoiceDocument";
import { FONTS } from "./pdf/fonts";
import QRCode from "qrcode";
import { fileName, makePdf, totalsFor, upiLink } from "./pdf/render";
import { Preview } from "./Preview";
import {
  applySetup, blankInvoice, isUpiId, defaultDesign, exportJson, importJson, invoiceNumber, load,
  makeSetupLink, readSetupHash, save, todayISO, uid,
} from "./storage";
import { STATES } from "./states";
import {
  PAY_MODES, type ColumnId, type Design, type InvoiceData, type Item, type PageSize,
  type PayMode, type Saved, type SectionId, type TemplateId,
} from "./types";

const TEMPLATES: { value: TemplateId; label: string }[] = [
  { value: "modern", label: "Modern" },
  { value: "classic", label: "Classic" },
  { value: "minimal", label: "Minimal" },
  { value: "receipt", label: "Receipt (A5)" },
  { value: "compact", label: "Compact" },
];
const SWATCHES = ["#1f6f8b", "#1f7a74", "#2e5aac", "#7a3fa0", "#b8572a", "#222222"];
const GST_RATES = [0, 5, 18, 40];
const SECTION_NAMES: Record<SectionId, string> = {
  bank: "Bank details", qr: "UPI QR code", notes: "Notes", terms: "Terms & conditions", signature: "Signature",
};
const COLUMN_NAMES: Record<ColumnId, string> = {
  date: "Date", sac: "SAC (GST mode)", qty: "Qty", rate: "Rate", discount: "Row discount", gst: "GST % (GST mode)",
};

const newItem = (o: Partial<Item> = {}): Item => ({
  id: uid(), date: "", description: "", sac: "9993", qty: 1, unit: "Session", rate: 0, discount: 0, gstRate: 18, ...o,
});

const addDays = (iso: string, days: number) => {
  const d = new Date(iso + "T00:00:00");
  if (Number.isNaN(d.getTime())) return "";
  d.setDate(d.getDate() + days);
  return todayISO(d);
};

type Panel = "patient" | "sessions" | "payment" | "invoice";
type EditorTab = "invoice" | "history" | "clinic" | "design" | "backup";
const EDITOR_TABS: { id: EditorTab; label: string }[] = [
  { id: "invoice", label: "Invoice" },
  { id: "history", label: "History" },
  { id: "clinic", label: "Clinic" },
  { id: "design", label: "Design" },
  { id: "backup", label: "Backup" },
];

export default function App() {
  const [saved, setSaved] = useState<Saved>(() => load());
  const [invoice, setInvoice] = useState<InvoiceData>(() => blankInvoice(load().settings.nextNumber));
  const [open, setOpen] = useState<Set<Panel>>(() => {
    return new Set<Panel>(["patient", "sessions"]);
  });
  const [blob, setBlob] = useState<Blob | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [storageOk, setStorageOk] = useState(true);
  const [mobileView, setMobileView] = useState<"edit" | "preview">("edit");
  const [tab, setTab] = useState<EditorTab>("invoice");
  const [setupLink, setSetupLink] = useState("");
  const importRef = useRef<HTMLInputElement>(null);
  const [history, setHistory] = useState<History>(() => loadHistory());
  const [historyOk, setHistoryOk] = useState(true);

  const totals = useMemo(() => totalsFor(saved, invoice), [saved, invoice]);
  const number = invoiceNumber(saved.settings.prefix, invoice.number);

  // ----- saving -----
  useEffect(() => setStorageOk(save(saved)), [saved]);
  useEffect(() => setHistoryOk(saveHistory(history)), [history]);

  // ----- setup link in the address bar -----
  useEffect(() => {
    const incoming = readSetupHash(window.location.hash);
    if (!incoming) return;
    window.history.replaceState(null, "", window.location.pathname + window.location.search);
    if (window.confirm("Load the clinic details and design from this link? This replaces what's saved in this browser.")) {
      setSaved((cur) => applySetup(cur, incoming));
      setInvoice((inv) => ({ ...inv, number: incoming.settings.nextNumber }));
      flash("Clinic details loaded from the link.");
    }
  }, []);

  // ----- live PDF -----
  useEffect(() => {
    let stale = false;
    setBusy(true);
    const t = setTimeout(async () => {
      try {
        const b = await makePdf(saved, invoice);
        if (!stale) {
          setBlob(b);
          setError("");
        }
      } catch (e) {
        if (!stale) setError("Couldn't draw the preview. " + (e instanceof Error ? e.message : ""));
      } finally {
        if (!stale) setBusy(false);
      }
    }, 300);
    return () => {
      stale = true;
      clearTimeout(t);
    };
  }, [saved, invoice]);

  const flash = useCallback((msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice((n) => (n === msg ? "" : n)), 3500);
  }, []);

  // ----- updaters -----
  const inv = <K extends keyof InvoiceData>(k: K, v: InvoiceData[K]) => setInvoice((x) => ({ ...x, [k]: v }));
  /** Update a list from its latest value, so quick repeated taps never lose a change. */
  const list = <K extends "items" | "payments" | "customFields">(k: K, fn: (cur: InvoiceData[K]) => InvoiceData[K]) =>
    setInvoice((x) => ({ ...x, [k]: fn(x[k]) }));
  const presetList = (fn: (cur: Saved["settings"]["presets"]) => Saved["settings"]["presets"]) =>
    setSaved((s) => ({ ...s, settings: { ...s.settings, presets: fn(s.settings.presets) } }));
  const clinic = <K extends keyof Saved["clinic"]>(k: K, v: Saved["clinic"][K]) =>
    setSaved((s) => ({ ...s, clinic: { ...s.clinic, [k]: v } }));
  const design = <K extends keyof Design>(k: K, v: Design[K]) => setSaved((s) => ({ ...s, design: { ...s.design, [k]: v } }));
  const label = <K extends keyof Design["labels"]>(k: K, v: string) =>
    setSaved((s) => ({ ...s, design: { ...s.design, labels: { ...s.design.labels, [k]: v } } }));
  const setting = <K extends keyof Saved["settings"]>(k: K, v: Saved["settings"][K]) =>
    setSaved((s) => ({ ...s, settings: { ...s.settings, [k]: v } }));
  const item = (id: string, patch: Partial<Item>) =>
    setInvoice((x) => ({ ...x, items: x.items.map((i) => (i.id === id ? { ...i, ...patch } : i)) }));
  const moveItem = (id: string, dir: -1 | 1) =>
    setInvoice((x) => {
      const i = x.items.findIndex((it) => it.id === id);
      const j = i + dir;
      if (i < 0 || j < 0 || j >= x.items.length) return x;
      const items = [...x.items];
      [items[i], items[j]] = [items[j], items[i]];
      return { ...x, items };
    });
  const toggle = (p: Panel) =>
    setOpen((s) => {
      const n = new Set(s);
      if (n.has(p)) n.delete(p);
      else n.add(p);
      return n;
    });

  // ----- actions -----
  const freshBlob = async () => (busy || !blob ? makePdf(saved, invoice) : blob);

  const afterExport = () => {
    setHistory((h) => remember(h, {
      number, savedAt: new Date().toISOString(), total: totals.total, balance: totals.balance, invoice,
    }));
    if (saved.settings.autoNumber && invoice.number >= saved.settings.nextNumber) {
      setting("nextNumber", invoice.number + 1);
    }
  };

  /** Two patients must not end up with the same invoice number, or the first one's copy would be lost. */
  const numberIsFree = () => {
    const other = clashWith(history, number, invoice);
    return !other || window.confirm(
      `${number} was already used for ${other.invoice.patientName || "another patient"}. Use it again? The saved copy will be replaced.`,
    );
  };

  const download = async () => {
    if (numberIsFree()) await downloadFile();
  };

  const downloadFile = async () => {
    try {
      const b = await freshBlob();
      const url = URL.createObjectURL(b);
      const a = document.createElement("a");
      a.href = url;
      a.download = fileName(saved, invoice);
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      afterExport();
      flash(`Downloaded ${number}.`);
    } catch {
      flash("Couldn't make the PDF. Please try again.");
    }
  };

  const share = async () => {
    if (!numberIsFree()) return;
    try {
      const b = await freshBlob();
      const file = new File([b], fileName(saved, invoice), { type: "application/pdf" });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: `${saved.clinic.name} ${number}` });
        afterExport();
      } else {
        await downloadFile();
        flash("Sharing isn't available here, so the PDF was downloaded instead.");
      }
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return; // closed the share sheet
      flash("Couldn't share the PDF.");
    }
  };

  const print = async () => {
    if (!numberIsFree()) return;
    const b = await freshBlob();
    const url = URL.createObjectURL(b);
    const w = window.open(url, "_blank");
    if (!w) {
      flash("Pop-up blocked. Use Download, then print the file.");
      URL.revokeObjectURL(url);
    } else {
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      afterExport();
    }
  };

  /** Asks before what's on screen is replaced, unless it's empty or already kept in History exactly as it is. */
  const mayReplace = (question: string) => {
    const filled = invoice.patientName || invoice.items.length;
    const kept = history.items.some((x) => x.number === number && JSON.stringify(x.invoice) === JSON.stringify(invoice));
    return !filled || kept || window.confirm(question);
  };

  const openPast = (next: InvoiceData, message: string) => {
    if (!mayReplace("Open this invoice? The patient and sessions on screen will be replaced.")) return;
    setInvoice(next);
    setTab("invoice");
    setMobileView("edit");
    flash(message);
  };

  const newInvoice = () => {
    if (!mayReplace("Start a new invoice? The patient and sessions on screen will be cleared.")) return;
    setInvoice(blankInvoice(saved.settings.nextNumber));
    setMobileView("edit");
  };

  const uploadImage = async (key: "logo" | "signature", file: File | undefined) => {
    if (!file) return;
    try {
      clinic(key, await readImage(file, key === "logo" ? 600 : 500));
    } catch (e) {
      flash(e instanceof Error ? e.message : "Couldn't use that image.");
    }
  };

  const doExport = () => {
    const url = URL.createObjectURL(new Blob([exportJson(saved, history)], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `house-of-physio-settings-${todayISO()}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  };

  const doImport = async (file: File | undefined) => {
    if (!file) return;
    const text = await file.text();
    const data = importJson(text);
    if (!data) return flash("That file isn't a settings file from this app.");
    if (!window.confirm("Replace the clinic details and design in this browser with this file?")) return;
    setSaved(data);
    setInvoice((x) => ({ ...x, number: data.settings.nextNumber }));
    setHistory((h) => mergeHistory(h, importHistory(text)));
    flash("Settings imported.");
  };

  const copySetupLink = async () => {
    const link = makeSetupLink(saved, window.location.href);
    setSetupLink(link);
    try {
      await navigator.clipboard.writeText(link);
      flash("Setup link copied. Keep it private: it contains your bank and UPI details.");
    } catch {
      flash("Copy the link from the box below.");
    }
  };

  const { settings, clinic: c, design: d } = saved;
  const gst = settings.gstMode;
  const titleNow = d.labels.title.trim() || autoTitle(gst, d.template);
  const fullyPaidTotal = totals.total / 100;

  return (
    <div className={`app view-${mobileView}`}>
      <header className="topbar">
        <div className="brand">
          <strong>{c.name || "Invoices"}</strong>
          <span className="badge" title={history.on ? "Past invoices are kept in this browser only" : "Patient details are never saved or sent anywhere"}>Nothing leaves your device</span>
        </div>
        <div className="actions">
          <button type="button" onClick={newInvoice}>New invoice</button>
          <button type="button" className="hide-sm" onClick={print}>Print</button>
          <button type="button" onClick={share}>Share</button>
          <button type="button" className="primary" onClick={download}>Download PDF</button>
        </div>
      </header>

      {!storageOk ? (
        <div className="banner">This browser isn't saving (private mode or storage full). Your clinic details will be lost when you close it.</div>
      ) : null}
      {notice ? <div className="toast" role="status">{notice}</div> : null}

      <div className="mobile-tabs" role="tablist">
        <button role="tab" aria-selected={mobileView === "edit"} onClick={() => setMobileView("edit")}>Edit</button>
        <button role="tab" aria-selected={mobileView === "preview"} onClick={() => setMobileView("preview")}>Preview</button>
      </div>

      <main className="split">
        <aside className="editor">
          <div className="editor-tabs" role="tablist" aria-label="Editor sections">
            {EDITOR_TABS.map((t) => (
              <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}>
                {t.label}
              </button>
            ))}
          </div>

          {tab === "invoice" ? (
          <>
          {!c.address && !c.phone ? (
            <button type="button" className="setup-hint" onClick={() => setTab("clinic")}>
              First time? Add the clinic's address, phone, bank and UPI details once in the <b>Clinic</b> tab →
            </button>
          ) : null}
          <Section title="Patient" summary={invoice.patientName} open={open.has("patient")} onToggle={() => toggle("patient")}>
            <Text label="Name" value={invoice.patientName} onChange={(v) => inv("patientName", v)} />
            <div className="row2">
              <Text label="Phone" inputMode="tel" value={invoice.patientPhone} onChange={(v) => inv("patientPhone", v)} />
              <Text label="Patient ID" value={invoice.patientId} onChange={(v) => inv("patientId", v)} />
            </div>
            <Text label="Address (optional)" value={invoice.patientAddress} onChange={(v) => inv("patientAddress", v)} />
            <Text label="Referred by (optional)" value={invoice.referredBy} onChange={(v) => inv("referredBy", v)} />
            {gst ? (
              <div className="row2">
                <Text label="Patient GSTIN (optional)" value={invoice.patientGstin} onChange={(v) => inv("patientGstin", v.toUpperCase())} />
                <Select label="Patient's state" value={invoice.patientState}
                  onChange={(v) => inv("patientState", v)}
                  options={[{ value: "", label: `Same as clinic (${c.state})` }, ...STATES.map((s) => ({ value: s, label: s }))]} />
              </div>
            ) : null}
          </Section>

          <Section title="Sessions" summary={`${invoice.items.length} row${invoice.items.length === 1 ? "" : "s"} · ${inr(totals.total)}`}
            open={open.has("sessions")} onToggle={() => toggle("sessions")}>
            <div className="chips">
              {settings.presets.map((p) => (
                <button key={p.id} type="button" className="chip"
                  onClick={() => list("items", (cur) => [...cur, newItem({ description: p.name, rate: p.rate, unit: p.unit || "Session" })])}>
                  + {p.name} · ₹{p.rate}
                </button>
              ))}
              <button type="button" className="chip ghost" onClick={() => list("items", (cur) => [...cur, newItem()])}>+ Empty row</button>
            </div>
            {invoice.items.length === 0 ? <p className="empty">Tap a service above to add it.</p> : null}
            {invoice.items.map((it, idx) => (
              <div key={it.id} className="item">
                <div className="item-head">
                  <span>Row {idx + 1}</span>
                  <span className="item-tools">
                    <button type="button" className="btn-move" aria-label="Move up" disabled={idx === 0} onClick={() => moveItem(it.id, -1)}>↑</button>
                    <button type="button" className="btn-move" aria-label="Move down" disabled={idx === invoice.items.length - 1} onClick={() => moveItem(it.id, 1)}>↓</button>
                    <button type="button" className="btn-remove" aria-label="Remove row" title="Remove row" onClick={() => list("items", (cur) => cur.filter((x) => x.id !== it.id))}>✕</button>
                  </span>
                </div>
                <Text label="Service" value={it.description} onChange={(v) => item(it.id, { description: v })} />
                <div className="row3">
                  <Text label="Date(s)" placeholder="16-20 Dec" value={it.date} onChange={(v) => item(it.id, { date: v })} />
                  <Num label="Qty" value={it.qty} onChange={(v) => item(it.id, { qty: v })} />
                  <Text label="Unit" value={it.unit} onChange={(v) => item(it.id, { unit: v })} />
                </div>
                <div className="row3">
                  <Num label="Rate ₹" value={it.rate} onChange={(v) => item(it.id, { rate: v })} />
                  <Num label="Discount ₹" value={it.discount} onChange={(v) => item(it.id, { discount: v })} />
                  <div className="field"><label>Amount</label><output>{inr(totals.rows[idx]?.net ?? 0)}</output></div>
                </div>
                {gst ? (
                  <div className="row3">
                    <Text label="SAC" value={it.sac} onChange={(v) => item(it.id, { sac: v })} />
                    <Select label="GST %" value={String(GST_RATES.includes(it.gstRate) ? it.gstRate : "custom")}
                      onChange={(v) => item(it.id, { gstRate: v === "custom" ? it.gstRate : Number(v) })}
                      options={[...GST_RATES.map((r) => ({ value: String(r), label: `${r}%` })), { value: "custom", label: "Other…" }]} />
                    <Num label="Rate %" value={it.gstRate} onChange={(v) => item(it.id, { gstRate: v })} />
                  </div>
                ) : null}
              </div>
            ))}
            <div className="row2">
              <Num label="Overall discount ₹" value={invoice.overallDiscount} onChange={(v) => inv("overallDiscount", v)} />
              <Text label="Package validity" placeholder="Valid till 21 Jan 2027" value={invoice.validity} onChange={(v) => inv("validity", v)} />
            </div>
            <div className="row2">
              <Text label="Extra charge name" value={invoice.extraChargeLabel} onChange={(v) => inv("extraChargeLabel", v)} />
              <Num label="Extra charge ₹" value={invoice.extraCharge} onChange={(v) => inv("extraCharge", v)}
                hint={gst ? "GST at 18% is added on this" : undefined} />
            </div>
          </Section>

          <Section title="Payment" summary={totals.paid ? `Paid ${inr(totals.paid)}` : "Not paid"} open={open.has("payment")} onToggle={() => toggle("payment")}>
            <div className="chips">
              <button type="button" className="chip" onClick={() => inv("payments", [{ id: uid(), amount: fullyPaidTotal, mode: invoice.payments[0]?.mode ?? "UPI" }])}>
                Fully paid ({inr(totals.total)})
              </button>
              <button type="button" className="chip ghost" onClick={() => inv("payments", [])}>Not paid</button>
            </div>
            {invoice.payments.map((p) => (
              <div key={p.id} className="row3 pay">
                <Num label="Amount ₹" value={p.amount}
                  onChange={(v) => list("payments", (cur) => cur.map((x) => (x.id === p.id ? { ...x, amount: v } : x)))} />
                <Select<PayMode> label="Paid by" value={p.mode} options={PAY_MODES.map((m) => ({ value: m, label: m }))}
                  onChange={(v) => list("payments", (cur) => cur.map((x) => (x.id === p.id ? { ...x, mode: v } : x)))} />
                <button type="button" className="btn-remove text" onClick={() => list("payments", (cur) => cur.filter((x) => x.id !== p.id))}>Remove</button>
              </div>
            ))}
            <button type="button" className="btn-add" onClick={() => list("payments", (cur) => [...cur, { id: uid(), amount: 0, mode: "Cash" }])}>
              + {invoice.payments.length ? "Split payment (add another)" : "Add a payment"}
            </button>
            <p className="sum">
              Total {inr(totals.total)} · Paid {inr(totals.paid)} ·{" "}
              <b>{totals.balance < 0 ? `Excess received ${inr(-totals.balance)}` : `Balance ${inr(totals.balance)}`}</b>
            </p>
            <div className="row2">
              <Text label="Due date" type="date" value={invoice.dueDate} onChange={(v) => inv("dueDate", v)} />
              <div className="field">
                <label>&nbsp;</label>
                <div className="inline-btns">
                  <button type="button" className="chip" onClick={() => inv("dueDate", addDays(invoice.date, settings.dueDays))}>
                    + {settings.dueDays} days
                  </button>
                  {invoice.dueDate ? (
                    <button type="button" className="btn-remove text" onClick={() => inv("dueDate", "")}>Remove due date</button>
                  ) : null}
                </div>
              </div>
            </div>
          </Section>

          <Section title="Invoice" summary={`${titleNow} · No. ${number}`} open={open.has("invoice")} onToggle={() => toggle("invoice")}>
            <div className="row2">
              <Text label="Number prefix (saved)" value={settings.prefix} onChange={(v) => setting("prefix", v)} />
              <Num label="Number" min={1} step="1" value={invoice.number} onChange={(v) => inv("number", Math.max(1, Math.floor(v)))} />
            </div>
            <Check label="Go to the next number after each download or share" checked={settings.autoNumber} onChange={(v) => setting("autoNumber", v)} />
            <Text label="Date" type="date" value={invoice.date} onChange={(v) => inv("date", v)} />
            <Check label="GST tax invoice (off = Bill of Supply for GST-exempt services)" checked={gst} onChange={(v) => setting("gstMode", v)} />
            {gst ? <p className="hint">Check GST wording and rates with your CA.</p> : null}
            <h4>Custom fields</h4>
            {invoice.customFields.map((f) => (
              <div key={f.id} className="row3 pay">
                <Text label="Label" value={f.label} onChange={(v) => list("customFields", (cur) => cur.map((x) => (x.id === f.id ? { ...x, label: v } : x)))} />
                <Text label="Value" value={f.value} onChange={(v) => list("customFields", (cur) => cur.map((x) => (x.id === f.id ? { ...x, value: v } : x)))} />
                <button type="button" className="btn-remove text" onClick={() => list("customFields", (cur) => cur.filter((x) => x.id !== f.id))}>Remove</button>
              </div>
            ))}
            <button type="button" className="btn-add" onClick={() => list("customFields", (cur) => [...cur, { id: uid(), label: "", value: "" }])}>+ Add field (e.g. Next visit)</button>
            <Area label="Notes (this invoice only)" value={invoice.notes} onChange={(v) => inv("notes", v)} />
          </Section>

          </>
          ) : null}

          {tab === "clinic" ? (
          <div className="tab-body">
            <SavedNote ok={storageOk} />
            <Text label="Clinic name" value={c.name} onChange={(v) => clinic("name", v)} />
            <Area label="Address" rows={2} value={c.address} onChange={(v) => clinic("address", v)} />
            <div className="row2">
              <Text label="Phone" inputMode="tel" value={c.phone} onChange={(v) => clinic("phone", v)} />
              <Text label="Email" type="email" value={c.email} onChange={(v) => clinic("email", v)} />
            </div>
            <Select label="State" value={c.state} onChange={(v) => clinic("state", v)} options={STATES.map((s) => ({ value: s, label: s }))} />
            <Text label="Tagline" value={c.tagline} onChange={(v) => clinic("tagline", v)} />
            <div className="row2">
              <Text label="Physiotherapist name" value={c.practitioner} onChange={(v) => clinic("practitioner", v)} />
              <Text label="Qualification" placeholder="BPT, MPT (Ortho)" value={c.qualification} onChange={(v) => clinic("qualification", v)} />
            </div>
            <Text label="Registration" placeholder="Reg. No. …, State Council" value={c.registration} onChange={(v) => clinic("registration", v)} />
            <div className="row2">
              <Text label="GSTIN (GST mode)" value={c.gstin} onChange={(v) => clinic("gstin", v.toUpperCase())} />
              <Text label="PAN (GST mode)" value={c.pan} onChange={(v) => clinic("pan", v.toUpperCase())} />
            </div>
            <div className="row2 images">
              <ImagePick label="Logo" value={c.logo} onPick={(f) => uploadImage("logo", f)} onClear={() => clinic("logo", "")} />
              <ImagePick label="Signature (optional)" value={c.signature} onPick={(f) => uploadImage("signature", f)} onClear={() => clinic("signature", "")} />
            </div>
            <h4>Payment details</h4>
            <Text label="UPI ID (adds a QR code)" placeholder="name@okhdfcbank" value={c.upiId} onChange={(v) => clinic("upiId", v.trim())} />
            <UpiQr saved={saved} invoice={invoice} balance={totals.balance} />
            <Text label="Account holder name" value={c.accountName} onChange={(v) => clinic("accountName", v)} />
            <div className="row2">
              <Text label="Account number" inputMode="numeric" value={c.accountNumber} onChange={(v) => clinic("accountNumber", v)} />
              <Text label="IFSC" value={c.ifsc} onChange={(v) => clinic("ifsc", v.toUpperCase())} />
            </div>
            <Text label="Bank & branch" value={c.bankBranch} onChange={(v) => clinic("bankBranch", v)} />
            <Area label="Terms & conditions" rows={5} value={c.terms} onChange={(v) => clinic("terms", v)} />
            <h4>Service price list</h4>
            {settings.presets.map((p) => (
              <div key={p.id} className="row4 pay">
                <Text label="Service" value={p.name} onChange={(v) => presetList((cur) => cur.map((x) => (x.id === p.id ? { ...x, name: v } : x)))} />
                <Num label="Price ₹" value={p.rate} onChange={(v) => presetList((cur) => cur.map((x) => (x.id === p.id ? { ...x, rate: v } : x)))} />
                <Text label="Unit" value={p.unit} onChange={(v) => presetList((cur) => cur.map((x) => (x.id === p.id ? { ...x, unit: v } : x)))} />
                <button type="button" className="btn-remove text" onClick={() => presetList((cur) => cur.filter((x) => x.id !== p.id))}>Remove</button>
              </div>
            ))}
            <button type="button" className="btn-add" onClick={() => presetList((cur) => [...cur, { id: uid(), name: "New service", rate: 0, unit: "Session" }])}>+ Add service</button>
            <Num label="Due date shortcut (days)" step="1" value={settings.dueDays} onChange={(v) => setting("dueDays", Math.floor(v))} />
          </div>
          ) : null}

          {tab === "design" ? (
          <div className="tab-body">
            <SavedNote ok={storageOk} />
            <Select<TemplateId> label="Template" value={d.template} onChange={(v) => design("template", v)} options={TEMPLATES} />
            <div className="field">
              <label>Accent colour</label>
              <div className="swatches">
                {SWATCHES.map((col) => (
                  <button key={col} type="button" aria-label={`Accent ${col}`} aria-pressed={d.accent === col}
                    style={{ background: col }} onClick={() => design("accent", col)} />
                ))}
                <input type="color" aria-label="Pick any colour" value={d.accent} onChange={(e) => design("accent", e.target.value)} />
              </div>
            </div>
            <div className="row2">
              <Select label="Font" value={d.font} onChange={(v) => design("font", v)} options={FONTS.map((f) => ({ value: f.id, label: f.label }))} />
              <div className="field"><label>Text colour</label><input type="color" value={d.text} onChange={(e) => design("text", e.target.value)} /></div>
            </div>
            <div className="row2">
              <Select<PageSize> label="Page size" value={d.pageSize} onChange={(v) => design("pageSize", v)}
                options={[{ value: "A4", label: "A4" }, { value: "LETTER", label: "Letter" }, { value: "A5", label: "A5 (half page)" }]} />
              <div className="field">
                <label>Margins: {d.margin}pt</label>
                <input type="range" min={18} max={60} value={d.margin} onChange={(e) => design("margin", Number(e.target.value))} />
              </div>
            </div>
            <div className="field">
              <label>Logo size: {d.logoSize}pt</label>
              <input type="range" min={28} max={110} value={d.logoSize} onChange={(e) => design("logoSize", Number(e.target.value))} />
            </div>
            <h4>Labels</h4>
            <Text label="Title" placeholder={`Automatic: ${autoTitle(gst, d.template)}`} value={d.labels.title} onChange={(v) => label("title", v)} />
            <Select label="Copy label" value={d.labels.copy} onChange={(v) => label("copy", v)}
              options={[{ value: "Original for recipient", label: "Original for recipient" }, { value: "Duplicate", label: "Duplicate" }, { value: "", label: "None" }]} />
            <div className="row2">
              <Text label="Patient heading" value={d.labels.billTo} onChange={(v) => label("billTo", v)} />
              <Text label="Practitioner heading" value={d.labels.practitioner} onChange={(v) => label("practitioner", v)} />
            </div>
            <div className="row2">
              <Text label="Service column" value={d.labels.service} onChange={(v) => label("service", v)} />
              <Text label="Footer" value={d.labels.footer} onChange={(v) => label("footer", v)} />
            </div>
            <h4>Bottom sections (order and show)</h4>
            {d.sectionOrder.map((id, i) => (
              <div key={id} className="order-row">
                <Check label={SECTION_NAMES[id]} checked={!d.hiddenSections.includes(id)}
                  onChange={(on) => design("hiddenSections", on ? d.hiddenSections.filter((x) => x !== id) : [...d.hiddenSections, id])} />
                <span className="item-tools">
                  <button type="button" className="btn-move" aria-label={`Move ${SECTION_NAMES[id]} up`} disabled={i === 0}
                    onClick={() => { const o = [...d.sectionOrder]; [o[i - 1], o[i]] = [o[i], o[i - 1]]; design("sectionOrder", o); }}>↑</button>
                  <button type="button" className="btn-move" aria-label={`Move ${SECTION_NAMES[id]} down`} disabled={i === d.sectionOrder.length - 1}
                    onClick={() => { const o = [...d.sectionOrder]; [o[i + 1], o[i]] = [o[i], o[i + 1]]; design("sectionOrder", o); }}>↓</button>
                </span>
              </div>
            ))}
            <h4>Table columns</h4>
            <div className="checks">
              {(Object.keys(COLUMN_NAMES) as ColumnId[]).map((col) => (
                <Check key={col} label={COLUMN_NAMES[col]} checked={!d.hiddenColumns.includes(col)}
                  onChange={(on) => design("hiddenColumns", on ? d.hiddenColumns.filter((x) => x !== col) : [...d.hiddenColumns, col])} />
              ))}
            </div>
            <h4>Extras</h4>
            <div className="checks">
              <Check label="Paid / Part paid stamp" checked={d.showStamp} onChange={(v) => design("showStamp", v)} />
              <Check label="Empty signature line (when no signature uploaded)" checked={d.emptySignatureLine} onChange={(v) => design("emptySignatureLine", v)} />
              <Check label="Round off to the rupee" checked={d.roundOff} onChange={(v) => design("roundOff", v)} />
              <Check label="Striped rows" checked={d.striped} onChange={(v) => design("striped", v)} />
              <Check label="Page numbers" checked={d.pageNumbers} onChange={(v) => design("pageNumbers", v)} />
            </div>
            <button type="button" className="btn-remove text reset" onClick={() => {
              if (window.confirm("Reset the design to the default? Clinic details stay.")) setSaved((s) => ({ ...s, design: defaultDesign() }));
            }}>Reset design</button>
          </div>
          ) : null}

          {tab === "history" ? (
            <HistoryTab history={history} ok={historyOk} onChange={setHistory}
              onOpen={(p) => openPast(p.invoice, `Opened ${p.number}.`)}
              onRepeat={(p) => openPast(nextFor(p.invoice, saved.settings.nextNumber), "New invoice for the same patient. Check the sessions and dates.")} />
          ) : null}

          {tab === "backup" ? (
          <div className="tab-body">
            <p className="hint">
              Your clinic details and design are saved automatically in this browser. Two things can still wipe them:
              clearing the browser's history/site data, or opening the app at a different address. Download a backup
              file now and then (and after big changes) and keep it on your computer or Google Drive.
              To use the app on your phone or another computer, open the setup link there, or load the backup file.
              Logo and signature aren't in the link, but they are in the backup file.
              {history.items.length ? " Past invoices are in the backup file too, with patients' names, so keep it somewhere private." : ""}
            </p>
            <button type="button" className="chip" onClick={copySetupLink}>Copy setup link</button>
            {setupLink ? (
              <>
                <p className="warn">Keep this link private. It contains your bank and UPI details.</p>
                <textarea readOnly rows={3} value={setupLink} onFocus={(e) => e.currentTarget.select()} />
              </>
            ) : null}
            <div className="chips">
              <button type="button" className="chip" onClick={doExport}>Download backup file</button>
              <button type="button" className="chip" onClick={() => importRef.current?.click()}>Load backup file</button>
              <input ref={importRef} type="file" accept="application/json,.json" hidden
                onChange={(e) => { void doImport(e.target.files?.[0]); e.target.value = ""; }} />
            </div>
          </div>
          ) : null}
        </aside>

        <Preview blob={blob} busy={busy} error={error} />
      </main>

      <footer className="bottombar">
        <div>
          <small>{titleNow} · {number}</small>
          <strong>{inr(totals.total)}</strong>
          {totals.paid > 0 && totals.balance > 0 ? <small> · Due {inr(totals.balance)}</small> : null}
        </div>
        <div className="actions">
          <button type="button" onClick={share}>Share</button>
          <button type="button" className="primary" onClick={download}>Download</button>
        </div>
      </footer>
    </div>
  );
}

/** Past invoices: off until the clinic switches it on, because they hold patients' details. */
function HistoryTab({ history, ok, onChange, onOpen, onRepeat }: {
  history: History;
  ok: boolean;
  onChange: (fn: (h: History) => History) => void;
  onOpen: (p: PastInvoice) => void;
  onRepeat: (p: PastInvoice) => void;
}) {
  const [query, setQuery] = useState("");
  const found = search(history.items, query);
  const due = history.items.reduce((sum, x) => sum + Math.max(0, x.balance), 0);
  const setOn = (on: boolean) => {
    if (!on && history.items.length) {
      const n = history.items.length;
      if (!window.confirm(`Stop keeping invoices and delete the ${n === 1 ? "one" : n} saved here? This can't be undone.`)) return;
      return onChange(() => emptyHistory());
    }
    onChange((h) => ({ ...h, on }));
  };
  return (
    <div className="tab-body">
      <Check label="Keep a copy of each invoice in this browser" checked={history.on} onChange={setOn} />
      <p className="hint">
        Saved when you download, share or print. Copies include the patient's name and phone, stay on this device, and
        aren't in the setup link. Anyone who can open this browser can see them, so use it only on the clinic's own device.
      </p>
      {!ok ? <p className="warn">Not saving: this browser's storage is blocked or full. Use Backup → Download backup file.</p> : null}
      {history.on && !history.items.length ? <p className="empty">Nothing here yet. The next invoice you download, share or print appears here.</p> : null}
      {history.items.length ? (
        <>
          <Text label="Search by name, phone or invoice number" value={query} onChange={setQuery} />
          <p className="sum">
            {history.items.length} {history.items.length === 1 ? "invoice" : "invoices"}{due > 0 ? ` · ${inr(due)} still due` : ""}
          </p>
          {!found.length ? <p className="empty">No invoice matches "{query.trim()}".</p> : null}
          <ul className="past">
            {found.map((p) => (
              <li key={p.number}>
                <div className="past-top">
                  <b>{p.invoice.patientName || "No name"}</b>
                  <b>{inr(p.total)}</b>
                </div>
                <div className="past-sub">
                  <span>{p.number} · {p.invoice.date.split("-").reverse().join("/")}</span>
                  <span className={p.balance > 0 ? "due" : "paid"}>{p.balance > 0 ? `${inr(p.balance)} due` : "Paid"}</span>
                </div>
                <div className="chips">
                  <button type="button" className="chip" onClick={() => onOpen(p)} aria-label={`Open invoice ${p.number}`}>Open</button>
                  <button type="button" className="chip" onClick={() => onRepeat(p)} aria-label={`New invoice like ${p.number}`}>New for this patient</button>
                  <button type="button" className="btn-remove text" aria-label={`Delete invoice ${p.number}`} onClick={() => {
                    if (window.confirm(`Delete ${p.number} from this browser? This can't be undone.`)) onChange((h) => forget(h, p.number));
                  }}>Delete</button>
                </div>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </div>
  );
}

/** Live preview of the UPI QR that prints on the invoice, so it can be tested with a phone right away. */
function UpiQr({ saved, invoice, balance }: { saved: Saved; invoice: InvoiceData; balance: number }) {
  const id = saved.clinic.upiId.trim();
  const valid = isUpiId(id);
  const [src, setSrc] = useState("");
  // A test QR without an amount, so scanning it never asks to pay a specific sum.
  const link = valid ? upiLink(saved, invoice, 0) : "";
  useEffect(() => {
    let live = true;
    if (!link) return setSrc("");
    QRCode.toDataURL(link, { margin: 1, width: 240 }).then((u) => live && setSrc(u)).catch(() => live && setSrc(""));
    return () => {
      live = false;
    };
  }, [link]);
  if (!id) return null;
  if (!valid) return <p className="warn">That doesn't look like a UPI ID. It should look like name@bank (e.g. name@okhdfcbank).</p>;
  return (
    <div className="upi-preview">
      {src ? <img src={src} alt={`UPI QR code for ${id}`} /> : null}
      <div>
        <b>QR code ready</b>
        <p className="hint">
          Scan it with your phone's UPI app to check it opens the right name. On invoices it prints with the amount due
          {balance > 0 ? ` (now ${inr(balance)})` : ""}, and it's left off once a bill is fully paid.
        </p>
      </div>
    </div>
  );
}

function SavedNote({ ok }: { ok: boolean }) {
  return ok ? (
    <p className="saved-note">✓ Saved automatically in this browser as you type. Next time you open the app it's all here, no import needed.</p>
  ) : (
    <p className="warn">Not saving: this browser is blocking storage (private window?). Use Backup → Download backup file.</p>
  );
}

function ImagePick({ label, value, onPick, onClear }: { label: string; value: string; onPick: (f: File | undefined) => void; onClear: () => void }) {
  return (
    <div className="field">
      <label>{label}</label>
      <div className="imgpick">
        {value ? <img src={value} alt={`${label} preview`} /> : <span className="imgph">None</span>}
        <label className="chip">
          {value ? "Change" : "Upload"}
          <input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" hidden
            onChange={(e) => { onPick(e.target.files?.[0]); e.target.value = ""; }} />
        </label>
        {value ? <button type="button" className="btn-remove text" onClick={onClear}>Remove</button> : null}
      </div>
    </div>
  );
}
