import { pdf } from "@react-pdf/renderer";
import QRCode from "qrcode";
import { createElement } from "react";
import { calculate, type Totals } from "../money";
import { invoiceNumber } from "../storage";
import type { InvoiceData, Saved } from "../types";
import { registerFonts } from "./fonts";
import { InvoiceDocument } from "./InvoiceDocument";

export function totalsFor(saved: Saved, invoice: InvoiceData): Totals {
  return calculate(invoice, {
    gstMode: saved.settings.gstMode,
    clinicState: saved.clinic.state,
    roundOff: saved.design.roundOff,
    extraChargeGstRate: saved.settings.gstMode ? 18 : 0,
  });
}

export function upiLink(saved: Saved, invoice: InvoiceData, balancePaise: number): string {
  const p = new URLSearchParams();
  p.set("pa", saved.clinic.upiId.trim());
  p.set("pn", saved.clinic.accountName || saved.clinic.name);
  if (balancePaise > 0) p.set("am", (balancePaise / 100).toFixed(2));
  p.set("cu", "INR");
  p.set("tn", `Invoice ${invoiceNumber(saved.settings.prefix, invoice.number)}`);
  return `upi://pay?${p.toString()}`;
}

export async function makePdf(saved: Saved, invoice: InvoiceData): Promise<Blob> {
  registerFonts();
  const totals = totalsFor(saved, invoice);
  const qr = saved.clinic.upiId.trim()
    ? await QRCode.toDataURL(upiLink(saved, invoice, totals.balance), { margin: 1, width: 300 })
    : "";
  const doc = createElement(InvoiceDocument, { saved, invoice, totals, qr });
  // react-pdf's types expect a <Document> element; ours renders one.
  return pdf(doc as unknown as Parameters<typeof pdf>[0]).toBlob();
}

export function fileName(saved: Saved, invoice: InvoiceData) {
  const who = invoice.patientName.trim().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "");
  const no = invoiceNumber(saved.settings.prefix, invoice.number).replace(/[^\w-]+/g, "-");
  return `${saved.clinic.name.replace(/\s+/g, "-")}-${no}${who ? "-" + who : ""}.pdf`;
}
