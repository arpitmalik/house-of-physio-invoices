import { describe, expect, it } from "vitest";
import { upiLink } from "./pdf/render";
import { blankInvoice, defaultSaved } from "./storage";

describe("UPI link", () => {
  it("uses the standard format with the amount due", () => {
    const s = defaultSaved();
    s.clinic.upiId = "test.clinic@okhdfcbank";
    expect(upiLink(s, blankInvoice(13), 80050)).toBe(
      "upi://pay?pa=test.clinic@okhdfcbank&pn=House%20of%20Physio&am=800.50&cu=INR&tn=Invoice%20202613",
    );
  });
  it("leaves the amount out when nothing is due and prefers the account holder name", () => {
    const s = defaultSaved();
    s.clinic.upiId = "a@ybl";
    s.clinic.accountName = "A & B";
    expect(upiLink(s, blankInvoice(1), 0)).toBe("upi://pay?pa=a@ybl&pn=A%20%26%20B&cu=INR&tn=Invoice%2020261");
  });
});
