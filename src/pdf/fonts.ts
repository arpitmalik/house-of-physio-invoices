import { Font } from "@react-pdf/renderer";
import type { FontId } from "../types";
import interR from "../fonts/Inter-400Regular.ttf";
import interB from "../fonts/Inter-700Bold.ttf";
import notoR from "../fonts/NotoSans-400Regular.ttf";
import notoB from "../fonts/NotoSans-700Bold.ttf";
import serifR from "../fonts/NotoSerif-400Regular.ttf";
import serifB from "../fonts/NotoSerif-700Bold.ttf";
import popR from "../fonts/Poppins-400Regular.ttf";
import popB from "../fonts/Poppins-700Bold.ttf";

// Every font here includes the ₹ sign; the built-in PDF fonts don't.
export const FONTS: { id: FontId; label: string }[] = [
  { id: "Inter", label: "Inter (clean)" },
  { id: "NotoSans", label: "Noto Sans (classic)" },
  { id: "NotoSerif", label: "Noto Serif (formal)" },
  { id: "Poppins", label: "Poppins (rounded)" },
];

let done = false;
export function registerFonts() {
  if (done) return;
  done = true;
  const reg = (family: FontId, regular: string, bold: string) =>
    Font.register({ family, fonts: [{ src: regular }, { src: bold, fontWeight: 700 }] });
  reg("Inter", interR, interB);
  reg("NotoSans", notoR, notoB);
  reg("NotoSerif", serifR, serifB);
  reg("Poppins", popR, popB);
  // Never split words with hyphens (names, addresses).
  Font.registerHyphenationCallback((word) => [word]);
}
