export type PayMode = "UPI" | "Cash" | "Card" | "Bank transfer";
export const PAY_MODES: PayMode[] = ["UPI", "Cash", "Card", "Bank transfer"];

export type TemplateId = "classic" | "modern" | "minimal" | "receipt" | "compact";
export type FontId = "Inter" | "NotoSans" | "NotoSerif" | "Poppins";
export type PageSize = "A4" | "LETTER" | "A5";

export interface Item {
  id: string;
  date: string;
  description: string;
  sac: string;
  qty: number;
  unit: string;
  rate: number;
  /** Discount on this row, in rupees. */
  discount: number;
  /** GST rate in percent (GST mode only). */
  gstRate: number;
}

export interface Payment {
  id: string;
  amount: number;
  mode: PayMode;
}

export interface CustomField {
  id: string;
  label: string;
  value: string;
}

/** Typed per invoice. Never saved. */
export interface InvoiceData {
  patientName: string;
  patientPhone: string;
  patientId: string;
  patientAddress: string;
  patientGstin: string;
  patientState: string;
  referredBy: string;
  number: number;
  date: string; // yyyy-mm-dd
  dueDate: string; // yyyy-mm-dd or ""
  validity: string;
  items: Item[];
  overallDiscount: number;
  extraChargeLabel: string;
  extraCharge: number;
  payments: Payment[];
  customFields: CustomField[];
  notes: string;
}

export interface Preset {
  id: string;
  name: string;
  rate: number;
  unit: string;
}

/** Saved in this browser. */
export interface Clinic {
  name: string;
  address: string;
  phone: string;
  email: string;
  state: string;
  gstin: string;
  pan: string;
  practitioner: string;
  qualification: string;
  registration: string;
  tagline: string;
  accountName: string;
  accountNumber: string;
  ifsc: string;
  bankBranch: string;
  upiId: string;
  terms: string;
  logo: string; // data URL or ""
  signature: string; // data URL or ""
}

export type SectionId = "bank" | "qr" | "notes" | "terms" | "signature";
export type ColumnId = "date" | "sac" | "qty" | "rate" | "discount" | "gst";

export interface Labels {
  title: string; // "" = automatic
  copy: string;
  billTo: string;
  practitioner: string;
  service: string;
  footer: string;
}

export interface Design {
  template: TemplateId;
  accent: string;
  text: string;
  font: FontId;
  pageSize: PageSize;
  margin: number; // points
  logoSize: number; // points
  striped: boolean;
  pageNumbers: boolean;
  showStamp: boolean;
  /** Print a blank "Authorised signatory" line when no signature image is uploaded. */
  emptySignatureLine: boolean;
  roundOff: boolean;
  labels: Labels;
  sectionOrder: SectionId[];
  hiddenSections: SectionId[];
  hiddenColumns: ColumnId[];
}

export interface Settings {
  gstMode: boolean;
  prefix: string;
  nextNumber: number;
  autoNumber: boolean;
  dueDays: number;
  presets: Preset[];
}

export interface Saved {
  version: 1;
  clinic: Clinic;
  design: Design;
  settings: Settings;
}
