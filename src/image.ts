/** Reads an uploaded image and shrinks it so it fits in browser storage and the PDF stays small. */
export async function readImage(file: File, maxSide = 600): Promise<string> {
  if (!file.type.startsWith("image/")) throw new Error("Please pick an image file (PNG, JPG, SVG or WebP).");
  if (file.size > 5 * 1024 * 1024) throw new Error("That image is over 5 MB. Please use a smaller one.");
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((ok, fail) => {
      const i = new Image();
      i.onload = () => ok(i);
      i.onerror = () => fail(new Error("Couldn't read that image."));
      i.src = url;
    });
    const w = img.naturalWidth || maxSide;
    const h = img.naturalHeight || maxSide;
    const scale = Math.min(1, maxSide / Math.max(w, h));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(w * scale));
    canvas.height = Math.max(1, Math.round(h * scale));
    canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
    // PNG keeps transparent backgrounds (logos, signatures).
    return canvas.toDataURL("image/png");
  } finally {
    URL.revokeObjectURL(url);
  }
}
