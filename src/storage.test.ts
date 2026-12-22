import { describe, expect, it } from "vitest";
import {
  applySetup,
  defaultSaved,
  importJson,
  isUpiId,
  load,
  makeSetupLink,
  normalise,
  readSetupHash,
  save,
  STORAGE_KEY,
} from "./storage";

const memory = () => {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
  };
};

describe("load / save", () => {
  it("round-trips", () => {
    const st = memory();
    const d = defaultSaved();
    d.clinic.address = "Greater Noida";
    expect(save(d, st)).toBe(true);
    expect(load(st).clinic.address).toBe("Greater Noida");
  });

  it("falls back to defaults on broken data", () => {
    const st = memory();
    st.setItem(STORAGE_KEY, "{not json");
    const d = load(st);
    // Preset ids are random per call, so compare everything but them.
    expect(d.clinic).toEqual(defaultSaved().clinic);
    expect(d.design).toEqual(defaultSaved().design);
    expect(d.settings.presets.map((p) => p.name)).toEqual(defaultSaved().settings.presets.map((p) => p.name));
  });

  it("keeps working when storage throws (private mode / full)", () => {
    const broken = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("quota");
      },
    };
    expect(load(broken).clinic.name).toBe("House of Physio");
    expect(save(defaultSaved(), broken)).toBe(false);
  });

  it("works with no storage at all", () => {
    expect(load(undefined).version).toBe(1);
  });
});

describe("normalise", () => {
  it("drops unknown keys and wrong types, keeps good ones", () => {
    const s = normalise({ clinic: { name: "X", phone: 12345, hacker: "y" }, design: { margin: "big" } });
    expect(s.clinic.name).toBe("X");
    expect(s.clinic.phone).toBe("");
    expect("hacker" in s.clinic).toBe(false);
    expect(s.design.margin).toBe(36);
  });

  it("repairs section order and number", () => {
    const s = normalise({ design: { sectionOrder: ["terms", "bogus"] }, settings: { nextNumber: -4 } });
    expect(s.design.sectionOrder[0]).toBe("terms");
    expect(s.design.sectionOrder).toHaveLength(5);
    expect(s.design.sectionOrder).not.toContain("bogus");
    expect(s.settings.nextNumber).toBe(1);
  });
});

describe("setup link", () => {
  it("round-trips through the hash, including non-English text, without images", () => {
    const d = defaultSaved();
    d.clinic.address = "गुलशन इकेबाना, Noida ₹";
    d.clinic.logo = "data:image/png;base64,AAAA";
    const link = makeSetupLink(d, "https://x.github.io/app/#old");
    expect(link.startsWith("https://x.github.io/app/#setup=")).toBe(true);
    const back = readSetupHash(new URL(link).hash)!;
    expect(back.clinic.address).toBe(d.clinic.address);
    expect(back.clinic.logo).toBe("");
  });

  it("returns null for missing or broken links", () => {
    expect(readSetupHash("")).toBeNull();
    expect(readSetupHash("#setup=%%%")).toBeNull();
    expect(readSetupHash("#setup=bm90LWpzb24")).toBeNull();
  });

  it("keeps this browser's logo when the link has none", () => {
    const cur = defaultSaved();
    cur.clinic.logo = "data:logo";
    const inc = defaultSaved();
    inc.clinic.address = "New";
    const out = applySetup(cur, inc);
    expect(out.clinic.logo).toBe("data:logo");
    expect(out.clinic.address).toBe("New");
  });
});

describe("import", () => {
  it("accepts an exported file and refuses other JSON", () => {
    const d = defaultSaved();
    d.settings.prefix = "HOP-";
    expect(importJson(JSON.stringify(d))?.settings.prefix).toBe("HOP-");
    expect(importJson('{"foo":1}')).toBeNull();
    expect(importJson("[]")).toBeNull();
    expect(importJson("nope")).toBeNull();
  });
});

describe("presets from older saves", () => {
  it("fills in a missing unit", () => {
    const s = normalise({ settings: { presets: [{ id: "a", name: "Package · 10 sessions", rate: 7000 }, { id: "b", name: "Session", rate: 800 }] } });
    expect(s.settings.presets.map((p) => p.unit)).toEqual(["Package", "Session"]);
  });
});

describe("UPI ID check", () => {
  it("accepts real-looking IDs and refuses typos", () => {
    for (const ok of ["name@okhdfcbank", "98xxxxxx21@ybl", "first.last-1@paytm", " name@upi "]) expect(isUpiId(ok)).toBe(true);
    for (const bad of ["", "name", "name@", "@ybl", "na me@ybl", "name@@ybl", "n@ybl", "name@1bank"]) expect(isUpiId(bad)).toBe(false);
  });
});
