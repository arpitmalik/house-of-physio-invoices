import { useEffect, useRef, useState } from "react";
import * as pdfjs from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

/** Draws the real PDF onto canvases, so the preview looks the same on every browser and phone. */
export function Preview({ blob, busy, error }: { blob: Blob | null; busy: boolean; error: string }) {
  const host = useRef<HTMLDivElement>(null);
  const [pages, setPages] = useState(0);
  const [width, setWidth] = useState(0);

  // Redraw when the preview changes size (window resize, phone Edit/Preview switch).
  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.round(e.contentRect.width / 40) * 40));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (!blob || !host.current || width < 80) return;
    let cancelled = false;
    const el = host.current;
    (async () => {
      const data = new Uint8Array(await blob.arrayBuffer());
      const task = pdfjs.getDocument({ data });
      const doc = await task.promise;
      if (cancelled) return;
      const target = Math.min(el.clientWidth - 32, 900);
      const ratio = window.devicePixelRatio || 1;
      const canvases: HTMLCanvasElement[] = [];
      for (let n = 1; n <= doc.numPages; n++) {
        const page = await doc.getPage(n);
        const base = page.getViewport({ scale: 1 });
        const vp = page.getViewport({ scale: (target / base.width) * ratio });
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
  }, [blob, width]);

  return (
    <div className="preview" aria-label="Invoice preview" aria-busy={busy}>
      {error ? <p className="preview-error">{error}</p> : null}
      {pages === 0 && !error ? <p className="preview-loading">Preparing preview… (first visit takes a few seconds)</p> : null}
      <div ref={host} className="pages" />
      <div className="preview-meta">
        {busy ? "Updating…" : pages > 1 ? `${pages} pages` : ""}
      </div>
    </div>
  );
}
