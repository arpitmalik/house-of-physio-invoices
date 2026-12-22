import { useEffect, useRef, useState } from "react";
import * as pdfjs from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

/** Draws the real PDF onto canvases, so the preview looks the same on every browser and phone. */
export function Preview({ blob, busy, error }: { blob: Blob | null; busy: boolean; error: string }) {
  const box = useRef<HTMLDivElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const [pages, setPages] = useState(0);
  const [size, setSize] = useState({ w: 0, h: 0 });

  // Redraw when the preview area changes size (window resize, phone Edit/Preview switch).
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) =>
      setSize({ w: Math.round(e.contentRect.width / 20) * 20, h: Math.round(e.contentRect.height / 20) * 20 }),
    );
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (!blob || !host.current || size.w < 80 || size.h < 80) return;
    let cancelled = false;
    const el = host.current;
    (async () => {
      const data = new Uint8Array(await blob.arrayBuffer());
      const task = pdfjs.getDocument({ data });
      const doc = await task.promise;
      if (cancelled) return;
      const ratio = window.devicePixelRatio || 1;
      const canvases: HTMLCanvasElement[] = [];
      for (let n = 1; n <= doc.numPages; n++) {
        const page = await doc.getPage(n);
        const base = page.getViewport({ scale: 1 });
        // Fit the whole page inside the preview area (width and height), leaving a small margin.
        const fit = Math.min((size.w - 32) / base.width, (size.h - 32) / base.height);
        const vp = page.getViewport({ scale: Math.max(fit, 0.2) * ratio });
        const c = document.createElement("canvas");
        c.width = vp.width;
        c.height = vp.height;
        c.style.width = `${vp.width / ratio}px`;
        c.style.height = `${vp.height / ratio}px`;
        c.className = "pdf-page";
        await page.render({ canvas: c, canvasContext: c.getContext("2d")!, viewport: vp }).promise;
        if (cancelled) return;
        canvases.push(c);
      }
      // Swap all pages at once so the preview doesn't flicker while typing.
      el.replaceChildren(...canvases);
      setPages(doc.numPages);
      void task.destroy();
    })().catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [blob, size]);

  return (
    <div ref={box} className="preview" aria-label="Invoice preview" aria-busy={busy}>
      {error ? <p className="preview-error">{error}</p> : null}
      {pages === 0 && !error ? <p className="preview-loading">Preparing preview… (first visit takes a few seconds)</p> : null}
      <div ref={host} className="pages" />
      <div className="preview-meta">
        {busy ? "Updating…" : pages > 1 ? `${pages} pages` : ""}
      </div>
    </div>
  );
}
