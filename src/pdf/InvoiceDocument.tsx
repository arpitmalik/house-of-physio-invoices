import { Document, Image, Page, StyleSheet, Text, View } from "@react-pdf/renderer";
import type { Style } from "@react-pdf/types";
import { amountInWords, inr, type Totals } from "../money";
import { invoiceNumber } from "../storage";
import type { ColumnId, Design, InvoiceData, Saved, SectionId, TemplateId } from "../types";

export interface DocProps {
  saved: Saved;
  invoice: InvoiceData;
  totals: Totals;
  qr: string; // data URL or ""
}

interface Look {
  base: number; // font size
  band: boolean; // coloured header band
  boxed: boolean; // bordered table
  headFill: "accent" | "grey" | "none";
  upperTitle: boolean;
  mono: boolean; // black and white
}

const LOOKS: Record<TemplateId, Look> = {
  classic: { base: 9.5, band: false, boxed: true, headFill: "grey", upperTitle: true, mono: false },
  modern: { base: 9.5, band: true, boxed: false, headFill: "accent", upperTitle: false, mono: false },
  minimal: { base: 9, band: false, boxed: false, headFill: "none", upperTitle: true, mono: true },
  receipt: { base: 8.5, band: false, boxed: false, headFill: "accent", upperTitle: false, mono: false },
  compact: { base: 8, band: false, boxed: false, headFill: "accent", upperTitle: false, mono: false },
};

export const formatDate = (iso: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  const [y, m, d] = iso.split("-").map(Number);
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return `${d} ${months[m - 1]} ${y}`;
};

export function autoTitle(gstMode: boolean, template: TemplateId) {
  if (gstMode) return "Tax Invoice";
  return template === "receipt" ? "Receipt" : "Bill of Supply";
}

const qtyText = (qty: number, unit: string) => {
  const n = Number.isInteger(qty) ? String(qty) : String(Math.round(qty * 100) / 100);
  const u = unit.trim();
  if (!u) return n;
  // "Session" -> "Sessions" when more than one, if the unit is a plain word.
  const plural = qty !== 1 && /^[A-Za-z]+$/.test(u) && !/s$/i.test(u) ? u + "s" : u;
  return `${n} ${plural}`;
};

export function InvoiceDocument({ saved, invoice, totals, qr }: DocProps) {
  const { clinic, design, settings } = saved;
  const look = LOOKS[design.template];
  const accent = look.mono ? "#111111" : design.accent;
  const s = makeStyles(design, look, accent);
  const gst = settings.gstMode;
  const title = design.labels.title.trim() || autoTitle(gst, design.template);
  const size = design.template === "receipt" ? "A5" : design.pageSize;
  const hiddenCols = new Set<ColumnId>(design.hiddenColumns);
  const showCol = (c: ColumnId) => {
    if ((c === "sac" || c === "gst") && !gst) return false;
    return !hiddenCols.has(c);
  };
  const hidden = new Set<SectionId>(design.hiddenSections);
  // Nothing left to pay: no "scan to pay" QR and no bank details (keeps the account number off paid bills).
  const nothingDue = totals.total > 0 && totals.balance <= 0;
  if (nothingDue) {
    hidden.add("qr");
    hidden.add("bank");
  }
  const paid = totals.paid;
  const stamp =
    design.showStamp && paid > 0 && totals.total > 0
      ? totals.balance <= 0
        ? `PAID · ${[...new Set(invoice.payments.filter((p) => p.amount > 0).map((p) => p.mode))].join(" + ")}`
        : "PART PAID"
      : "";

  const cols: { id: ColumnId | "service" | "amount"; label: string; flex: number; right?: boolean }[] = [
    { id: "date", label: "Date", flex: 1.3 },
    { id: "service", label: design.labels.service || "Service", flex: 4 },
    { id: "sac", label: "SAC", flex: 1 },
    { id: "qty", label: "Qty", flex: 1.5, right: true },
    { id: "rate", label: "Rate (₹)", flex: 1.5, right: true },
    { id: "discount", label: "Disc. (₹)", flex: 1.3, right: true },
    { id: "gst", label: "GST", flex: 0.9, right: true },
    { id: "amount", label: "Amount (₹)", flex: 1.7, right: true },
  ];
  const shown = cols.filter((c) => c.id === "service" || c.id === "amount" || showCol(c.id as ColumnId));

  const cell = (id: string, idx: number) => {
    const it = invoice.items[idx];
    const r = totals.rows[idx];
    switch (id) {
      case "date":
        return it.date;
      case "service":
        return it.description;
      case "sac":
        return it.sac;
      case "qty":
        return qtyText(it.qty, it.unit);
      case "rate":
        return inr(Math.round(it.rate * 100), false);
      case "discount":
        return r.discount ? inr(r.discount, false) : "–";
      case "gst":
        return `${it.gstRate}%`;
      case "amount":
        return inr(r.net, false);
    }
    return "";
  };

  const sections: Record<SectionId, React.ReactNode> = {
    bank:
      clinic.accountNumber || clinic.ifsc ? (
        <View style={s.block} wrap={false}>
          <Text style={s.lbl}>Bank details</Text>
          {clinic.accountName ? <KV s={s} k="Name" v={clinic.accountName} /> : null}
          {clinic.accountNumber ? <KV s={s} k="Account no." v={clinic.accountNumber} /> : null}
          {clinic.ifsc ? <KV s={s} k="IFSC" v={clinic.ifsc} /> : null}
          {clinic.bankBranch ? <KV s={s} k="Bank" v={clinic.bankBranch} /> : null}
        </View>
      ) : null,
    qr:
      clinic.upiId && qr ? (
        <View style={[s.block, { flexDirection: "row", gap: 10, alignItems: "center" }]} wrap={false}>
          <Image src={qr} style={{ width: 72, height: 72 }} />
          <View>
            <Text style={s.lbl}>Pay by UPI</Text>
            <Text>{clinic.upiId}</Text>
            <Text style={s.muted}>PhonePe · GPay · Paytm · any UPI app</Text>
            {totals.balance > 0 ? <Text style={s.muted}>Scan to pay {inr(totals.balance)}</Text> : null}
          </View>
        </View>
      ) : null,
    notes: invoice.notes.trim() ? (
      <View style={s.block} wrap={false}>
        <Text style={s.lbl}>Notes</Text>
        <Text>{invoice.notes}</Text>
      </View>
    ) : null,
    terms: clinic.terms.trim() ? (
      <View style={s.block} wrap={false}>
        <Text style={s.lbl}>Terms &amp; conditions</Text>
        <Text style={s.small}>{clinic.terms}</Text>
      </View>
    ) : null,
    // Optional: only with an uploaded signature, or when an empty signing line is turned on.
    signature: clinic.signature || design.emptySignatureLine ? (
      <View style={[s.block, { alignItems: "flex-end" }]} wrap={false}>
        {clinic.signature ? (
          <Image src={clinic.signature} style={{ height: 40, maxWidth: 160, objectFit: "contain" }} />
        ) : (
          <View style={{ height: 40 }} />
        )}
        <Text style={s.signLine}>Authorised signatory for {clinic.name}</Text>
      </View>
    ) : null,
  };

  return (
    <Document title={`${title} ${invoiceNumber(settings.prefix, invoice.number)}`} author={clinic.name}>
      <Page size={size} style={s.page}>
        {/* header */}
        <View style={s.header}>
          <View style={{ flexDirection: "row", gap: 10, flex: 1 }}>
            {clinic.logo ? (
              <Image src={clinic.logo} style={{ width: design.logoSize, height: design.logoSize, objectFit: "contain" }} />
            ) : null}
            <View style={{ flex: 1 }}>
              <Text style={s.clinicName}>{clinic.name}</Text>
              {clinic.address ? <Text style={s.headMuted}>{clinic.address}</Text> : null}
              {clinic.phone || clinic.email ? (
                <Text style={s.headMuted}>{[clinic.phone, clinic.email].filter(Boolean).join(" · ")}</Text>
              ) : null}
              {gst && clinic.gstin ? <Text style={s.headMuted}>GSTIN {clinic.gstin}</Text> : null}
              {gst && clinic.pan ? <Text style={s.headMuted}>PAN {clinic.pan}</Text> : null}
            </View>
          </View>
          <View style={{ alignItems: "flex-end", maxWidth: "45%" }}>
            {clinic.tagline ? <Text style={[s.headMuted, { marginBottom: 4 }]}>{clinic.tagline}</Text> : null}
            <Text style={s.title}>{look.upperTitle ? title.toUpperCase() : title}</Text>
            {design.labels.copy ? <Text style={s.copy}>{design.labels.copy.toUpperCase()}</Text> : null}
            <Text style={s.headMuted}>No. {invoiceNumber(settings.prefix, invoice.number)}</Text>
            <Text style={s.headMuted}>Date {formatDate(invoice.date)}</Text>
            {invoice.dueDate ? <Text style={s.headMuted}>Due {formatDate(invoice.dueDate)}</Text> : null}
          </View>
        </View>

        {/* parties */}
        <View style={s.parties}>
          <View style={{ flex: 1 }}>
            <Text style={s.lbl}>{design.labels.billTo || "Patient"}</Text>
            <Text style={s.bold}>{invoice.patientName || " "}</Text>
            {invoice.patientPhone ? <Text>{invoice.patientPhone}</Text> : null}
            {invoice.patientId ? <Text style={s.muted}>ID {invoice.patientId}</Text> : null}
            {invoice.patientAddress ? <Text style={s.muted}>{invoice.patientAddress}</Text> : null}
            {gst && invoice.patientGstin ? <Text style={s.muted}>GSTIN {invoice.patientGstin}</Text> : null}
            {gst ? (
              <Text style={s.muted}>Place of supply: {invoice.patientState || clinic.state}</Text>
            ) : null}
            {invoice.referredBy ? <Text style={s.muted}>Referred by {invoice.referredBy}</Text> : null}
          </View>
          {clinic.practitioner ? (
            <View style={{ flex: 1, alignItems: "flex-end" }}>
              <Text style={s.lbl}>{design.labels.practitioner || "Physiotherapist"}</Text>
              <Text style={s.bold}>{clinic.practitioner}</Text>
              {clinic.qualification ? <Text>{clinic.qualification}</Text> : null}
              {clinic.registration ? <Text style={s.muted}>{clinic.registration}</Text> : null}
            </View>
          ) : null}
        </View>

        {invoice.customFields.some((f) => f.label || f.value) ? (
          <View style={s.custom}>
            {invoice.customFields
              .filter((f) => f.label || f.value)
              .map((f) => (
                <Text key={f.id} style={{ marginRight: 16 }}>
                  <Text style={s.bold}>{f.label}: </Text>
                  {f.value}
                </Text>
              ))}
          </View>
        ) : null}

        {/* table */}
        <View style={s.table}>
          <View style={s.thRow} fixed>
            {shown.map((c) => (
              <Text key={c.id} style={[s.th, { flex: c.flex, textAlign: c.right ? "right" : "left" }]}>
                {c.label}
              </Text>
            ))}
          </View>
          {invoice.items.length === 0 ? (
            <View style={s.tr}>
              <Text style={[s.td, s.muted, { flex: 1 }]}>Add sessions on the left</Text>
            </View>
          ) : (
            invoice.items.map((it, i) => (
              <View key={it.id} style={[s.tr, design.striped && i % 2 ? s.stripe : {}]} wrap={false}>
                {shown.map((c) => (
                  <Text key={c.id} style={[s.td, { flex: c.flex, textAlign: c.right ? "right" : "left" }]}>
                    {cell(c.id, i)}
                  </Text>
                ))}
              </View>
            ))
          )}
        </View>

        {/* totals */}
        <View style={s.totalsWrap} wrap={false}>
          <View style={{ flex: 1, paddingRight: 16 }}>
            {stamp ? <Text style={[s.stamp, totals.balance > 0 ? s.stampPart : {}]}>{stamp}</Text> : null}
            <Text style={s.words}>{amountInWords(totals.total)}</Text>
            {invoice.validity ? <Text style={[s.bold, { marginTop: 4 }]}>{invoice.validity}</Text> : null}
          </View>
          <View style={s.totals}>
            <Row s={s} k="Subtotal" v={inr(totals.subtotal)} />
            {totals.overallDiscount ? <Row s={s} k="Discount" v={`− ${inr(totals.overallDiscount)}`} /> : null}
            {gst && totals.overallDiscount ? <Row s={s} k="Taxable value" v={inr(totals.taxable)} /> : null}
            {totals.taxLines.map((l) =>
              totals.interState ? (
                <Row key={l.rate} s={s} k={`IGST @${l.rate}%`} v={inr(l.igst)} />
              ) : (
                <View key={l.rate}>
                  <Row s={s} k={`CGST @${l.rate / 2}%`} v={inr(l.cgst)} />
                  <Row s={s} k={`SGST @${l.rate / 2}%`} v={inr(l.sgst)} />
                </View>
              ),
            )}
            {totals.extraCharge ? (
              <Row s={s} k={invoice.extraChargeLabel || "Extra charge"} v={inr(totals.extraCharge)} />
            ) : null}
            {totals.extraChargeTax ? <Row s={s} k="GST on extra charge" v={inr(totals.extraChargeTax)} /> : null}
            {totals.roundOff ? <Row s={s} k="Round off" v={inr(totals.roundOff)} /> : null}
            <View style={s.grand}>
              <Text>Total</Text>
              <Text>{inr(totals.total)}</Text>
            </View>
            {invoice.payments
              .filter((p) => p.amount > 0)
              .map((p) => (
                <Row key={p.id} s={s} k={`Paid (${p.mode})`} v={`− ${inr(Math.round(p.amount * 100))}`} />
              ))}
            {paid > 0 ? (
              <View style={s.due}>
                <Text>{totals.balance < 0 ? "Excess received" : "Balance due"}</Text>
                <Text>{inr(Math.abs(totals.balance))}</Text>
              </View>
            ) : null}
          </View>
        </View>

        {/* bottom sections in the chosen order */}
        <View style={{ marginTop: 14 }}>
          {design.sectionOrder.filter((id) => !hidden.has(id)).map((id) => (
            <View key={id}>{sections[id]}</View>
          ))}
        </View>

        <View style={s.footer} fixed>
          <Text>{design.labels.footer}</Text>
          {design.pageNumbers ? (
            <Text render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}`} />
          ) : null}
        </View>
      </Page>
    </Document>
  );
}

type S = ReturnType<typeof makeStyles>;

function KV({ s, k, v }: { s: S; k: string; v: string }) {
  return (
    <View style={{ flexDirection: "row" }}>
      <Text style={[s.muted, { width: 70 }]}>{k}</Text>
      <Text style={{ flex: 1 }}>{v}</Text>
    </View>
  );
}

function Row({ s, k, v }: { s: S; k: string; v: string }) {
  return (
    <View style={s.tRow}>
      <Text>{k}</Text>
      <Text>{v}</Text>
    </View>
  );
}

function makeStyles(d: Design, look: Look, accent: string) {
  const m = d.template === "compact" ? Math.min(d.margin, 24) : d.template === "receipt" ? Math.min(d.margin, 24) : d.margin;
  const text = d.text;
  const band: Style = look.band
    ? { backgroundColor: accent, color: "#ffffff", marginTop: -m, marginHorizontal: -m, paddingHorizontal: m, paddingTop: m, paddingBottom: 16 }
    : { borderBottomWidth: look.mono ? 0.75 : 2, borderBottomColor: accent, paddingBottom: 12 };
  const headText = look.band ? "#ffffff" : text;
  const headMutedColor = look.band ? "rgba(255,255,255,0.85)" : "#6b7280";
  const thBg = look.headFill === "accent" ? accent : look.headFill === "grey" ? "#eeeeee" : undefined;
  const thColor = look.headFill === "accent" ? "#ffffff" : text;
  const border = look.boxed ? { borderWidth: 0.75, borderColor: "#444444" } : {};

  return StyleSheet.create({
    page: { padding: m, paddingBottom: m + 18, fontFamily: d.font, fontSize: look.base, color: text, lineHeight: 1.35 },
    header: { flexDirection: "row", justifyContent: "space-between", gap: 16, ...band },
    clinicName: { fontSize: look.base + 6, fontWeight: 700, color: headText, lineHeight: 1.2, marginBottom: 3 },
    headMuted: { color: headMutedColor, fontSize: look.base - 0.5 },
    title: { fontSize: look.upperTitle ? look.base + 7 : look.base + 9, fontWeight: 700, color: look.band ? "#ffffff" : accent, letterSpacing: look.upperTitle ? 1 : 0, lineHeight: 1.15, marginBottom: 2 },
    copy: { fontSize: look.base - 2.5, letterSpacing: 1, color: headMutedColor, marginBottom: 3 },
    parties: { flexDirection: "row", justifyContent: "space-between", gap: 16, marginTop: 14, marginBottom: 10 },
    lbl: { fontSize: look.base - 2, letterSpacing: 1, color: "#6b7280", textTransform: "uppercase", marginBottom: 2 },
    bold: { fontWeight: 700 },
    muted: { color: "#6b7280" },
    small: { fontSize: look.base - 1, color: "#374151" },
    custom: { flexDirection: "row", flexWrap: "wrap", marginBottom: 8 },
    table: { marginTop: 4, ...(look.boxed ? { borderTopWidth: 0.75, borderLeftWidth: 0.75, borderColor: "#444444" } : {}) },
    thRow: { flexDirection: "row", backgroundColor: thBg, ...(look.headFill === "none" ? { borderBottomWidth: 0.75, borderBottomColor: "#111111" } : {}) },
    th: { padding: 5, fontWeight: 700, color: thColor, fontSize: look.base - 1, ...(look.boxed ? { borderRightWidth: 0.75, borderBottomWidth: 0.75, borderColor: "#444444" } : {}) },
    tr: { flexDirection: "row", ...(look.boxed ? {} : { borderBottomWidth: 0.5, borderBottomColor: "#e5e7eb" }) },
    td: { padding: 5, ...(look.boxed ? { borderRightWidth: 0.75, borderBottomWidth: 0.75, borderColor: "#444444" } : {}) },
    stripe: { backgroundColor: "#f6f7f9" },
    totalsWrap: { flexDirection: "row", marginTop: 10 },
    totals: { width: 210, ...border },
    tRow: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 2, paddingHorizontal: 6 },
    grand: { flexDirection: "row", justifyContent: "space-between", fontWeight: 700, fontSize: look.base + 2.5, borderTopWidth: 1.5, borderTopColor: accent, marginTop: 3, paddingTop: 5, paddingBottom: 3, paddingHorizontal: 6 },
    due: { flexDirection: "row", justifyContent: "space-between", fontWeight: 700, color: accent, paddingVertical: 3, paddingHorizontal: 6 },
    words: { fontStyle: "normal", color: "#374151" },
    stamp: { alignSelf: "flex-start", borderWidth: 2, borderColor: "#1a8f4c", color: "#1a8f4c", fontWeight: 700, fontSize: look.base + 4, paddingVertical: 3, paddingHorizontal: 10, borderRadius: 4, transform: "rotate(-8deg)", marginBottom: 10, marginTop: 4 },
    stampPart: { borderColor: "#c27c0e", color: "#c27c0e" },
    block: { marginBottom: 10 },
    signLine: { borderTopWidth: 0.75, borderTopColor: "#333333", paddingTop: 3, marginTop: 4, minWidth: 160, textAlign: "center" },
    footer: { position: "absolute", bottom: Math.max(14, m / 2), left: m, right: m, flexDirection: "row", justifyContent: "space-between", fontSize: look.base - 1.5, color: "#9ca3af" },
  });
}
