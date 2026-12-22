import { describe, expect, it } from "vitest";
import {
  allocate,
  amountInWords,
  calculate,
  inr,
  isInterState,
  numberToIndianWords,
  rowResult,
  type CalcOptions,
} from "./money";
import type { InvoiceData, Item } from "./types";

const item = (o: Partial<Item> = {}): Item => ({
  id: Math.random().toString(36).slice(2),
  date: "",
  description: "Session",
  sac: "9993",
  qty: 1,
  unit: "Session",
  rate: 0,
  discount: 0,
  gstRate: 18,
  ...o,
});

const inv = (o: Partial<InvoiceData> = {}): InvoiceData => ({
  patientName: "",
  patientPhone: "",
  patientId: "",
  patientAddress: "",
  patientGstin: "",
  patientState: "",
  referredBy: "",
  number: 1,
  date: "2026-12-22",
  dueDate: "",
  validity: "",
  items: [],
  overallDiscount: 0,
  extraChargeLabel: "",
  extraCharge: 0,
  payments: [],
  customFields: [],
  notes: "",
  ...o,
});

const noGst: CalcOptions = { gstMode: false, clinicState: "Uttar Pradesh", roundOff: true };
const gst: CalcOptions = { gstMode: true, clinicState: "Uttar Pradesh", roundOff: true };

describe("inr", () => {
  it("uses Indian grouping", () => {
    expect(inr(0)).toBe("₹0.00");
    expect(inr(99)).toBe("₹0.99");
    expect(inr(100000)).toBe("₹1,000.00");
    expect(inr(12345650)).toBe("₹1,23,456.50");
    expect(inr(1234567890)).toBe("₹1,23,45,678.90");
    expect(inr(-250)).toBe("−₹2.50");
    expect(inr(460000, false)).toBe("4,600.00");
  });
});

describe("amount in words", () => {
  it("handles lakh and crore", () => {
    expect(numberToIndianWords(0)).toBe("Zero");
    expect(numberToIndianWords(4600)).toBe("Four Thousand Six Hundred");
    expect(numberToIndianWords(100000)).toBe("One Lakh");
    expect(numberToIndianWords(1234567)).toBe("Twelve Lakh Thirty Four Thousand Five Hundred Sixty Seven");
    expect(numberToIndianWords(10000000)).toBe("One Crore");
    expect(numberToIndianWords(1000000000)).toBe("One Hundred Crore");
    expect(numberToIndianWords(110)).toBe("One Hundred Ten");
    expect(numberToIndianWords(19)).toBe("Nineteen");
  });
  it("adds paise only when there are some", () => {
    expect(amountInWords(400000)).toBe("Rupees Four Thousand Only");
    expect(amountInWords(5050)).toBe("Rupees Fifty and Fifty Paise Only");
    expect(amountInWords(5)).toBe("Rupees Zero and Five Paise Only");
    expect(amountInWords(-10000)).toBe("Minus Rupees One Hundred Only");
  });
});

describe("allocate", () => {
  it("always adds up exactly", () => {
    const parts = allocate(100, [1, 1, 1]);
    expect(parts.reduce((a, b) => a + b)).toBe(100);
    expect(parts).toEqual([34, 33, 33]);
  });
  it("returns zeros for nothing to split", () => {
    expect(allocate(0, [5, 5])).toEqual([0, 0]);
    expect(allocate(10, [0, 0])).toEqual([0, 0]);
  });
});

describe("rows", () => {
  it("never discounts below zero and ignores bad input", () => {
    expect(rowResult(item({ qty: 2, rate: 700, discount: 5000 })).net).toBe(0);
    expect(rowResult(item({ qty: -3, rate: 700 })).gross).toBe(0);
    expect(rowResult(item({ qty: NaN, rate: 700 })).gross).toBe(0);
    expect(rowResult(item({ qty: 1.5, rate: 333.33 })).gross).toBe(50000); // 499.995 -> 500.00
  });
});

describe("calculate without GST", () => {
  it("matches the mockup example", () => {
    const t = calculate(
      inv({
        items: [item({ qty: 1, rate: 800 }), item({ qty: 5, rate: 700 }), item({ qty: 1, rate: 300 })],
        payments: [{ id: "a", amount: 2000, mode: "UPI" }],
      }),
      noGst,
    );
    expect(t.subtotal).toBe(460000);
    expect(t.cgst + t.sgst + t.igst).toBe(0);
    expect(t.taxLines).toEqual([]);
    expect(t.total).toBe(460000);
    expect(t.balance).toBe(260000);
  });

  it("applies overall discount and extra charge", () => {
    const t = calculate(
      inv({ items: [item({ qty: 10, rate: 600 })], overallDiscount: 500, extraCharge: 300 }),
      noGst,
    );
    expect(t.taxable).toBe(550000);
    expect(t.total).toBe(580000);
  });

  it("caps overall discount at the subtotal", () => {
    const t = calculate(inv({ items: [item({ rate: 100 })], overallDiscount: 999 }), noGst);
    expect(t.total).toBe(0);
  });

  it("rounds off to the rupee and shows the difference", () => {
    const t = calculate(inv({ items: [item({ rate: 99.6 })] }), noGst);
    expect(t.total).toBe(10000);
    expect(t.roundOff).toBe(40);
    const exact = calculate(inv({ items: [item({ rate: 99.6 })] }), { ...noGst, roundOff: false });
    expect(exact.total).toBe(9960);
    expect(exact.roundOff).toBe(0);
  });

  it("supports split and over payment", () => {
    const t = calculate(
      inv({
        items: [item({ rate: 6000 })],
        payments: [
          { id: "a", amount: 4000, mode: "Cash" },
          { id: "b", amount: 3000, mode: "UPI" },
        ],
      }),
      noGst,
    );
    expect(t.paid).toBe(700000);
    expect(t.balance).toBe(-100000);
  });

  it("ignores GST rates on items when GST is off", () => {
    const t = calculate(inv({ items: [item({ rate: 1000, gstRate: 18 })] }), noGst);
    expect(t.total).toBe(100000);
  });
});

describe("calculate with GST", () => {
  it("splits CGST and SGST inside the same state", () => {
    const t = calculate(inv({ patientState: "Uttar Pradesh", items: [item({ rate: 1000 })] }), gst);
    expect(t.interState).toBe(false);
    expect(t.cgst).toBe(9000);
    expect(t.sgst).toBe(9000);
    expect(t.igst).toBe(0);
    expect(t.total).toBe(118000);
  });

  it("treats an unknown patient state as same state", () => {
    const t = calculate(inv({ items: [item({ rate: 1000 })] }), gst);
    expect(t.interState).toBe(false);
  });

  it("uses IGST for another state, ignoring case and spaces", () => {
    expect(isInterState("Uttar Pradesh", " uttar pradesh ")).toBe(false);
    const t = calculate(inv({ patientState: "Delhi", items: [item({ rate: 1000 })] }), gst);
    expect(t.interState).toBe(true);
    expect(t.igst).toBe(18000);
    expect(t.cgst + t.sgst).toBe(0);
  });

  it("groups by rate and spreads the overall discount before tax", () => {
    const t = calculate(
      inv({
        items: [item({ rate: 1000, gstRate: 5 }), item({ rate: 1000, gstRate: 18 })],
        overallDiscount: 200,
      }),
      { ...gst, roundOff: false },
    );
    expect(t.taxLines.map((l) => [l.rate, l.base])).toEqual([
      [5, 90000],
      [18, 90000],
    ]);
    // 5%: 2250 each half 2250 -> cgst 2250+8100
    expect(t.cgst).toBe(2250 + 8100);
    expect(t.total).toBe(180000 + 2 * (2250 + 8100));
  });

  it("taxes the extra charge only at its own rate", () => {
    const t = calculate(
      inv({ items: [item({ rate: 1000, gstRate: 0 })], extraCharge: 100 }),
      { ...gst, extraChargeGstRate: 18 },
    );
    expect(t.extraChargeTax).toBe(1800);
    expect(t.total).toBe(100000 + 10000 + 1800);
  });

  it("drops zero-value rate groups", () => {
    const t = calculate(inv({ items: [item({ rate: 0, gstRate: 5 }), item({ rate: 100 })] }), gst);
    expect(t.taxLines.map((l) => l.rate)).toEqual([18]);
  });
});
