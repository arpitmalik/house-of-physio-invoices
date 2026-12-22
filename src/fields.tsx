import { useEffect, useId, useState, type ReactNode } from "react";

export function Field({ label, hint, children }: { label: string; hint?: string; children: (id: string) => ReactNode }) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children(id)}
      {hint ? <small className="hint">{hint}</small> : null}
    </div>
  );
}

export function Text({
  label, value, onChange, placeholder, hint, type = "text", inputMode,
}: {
  label: string; value: string; onChange: (v: string) => void; placeholder?: string; hint?: string;
  type?: string; inputMode?: "text" | "tel" | "email" | "numeric" | "decimal";
}) {
  return (
    <Field label={label} hint={hint}>
      {(id) => (
        <input id={id} type={type} inputMode={inputMode} value={value} placeholder={placeholder}
          onChange={(e) => onChange(e.target.value)} />
      )}
    </Field>
  );
}

/** Number box that can be cleared while typing (empty counts as 0) and accepts "0.5". */
export function Num({
  label, value, onChange, min = 0, step = "any", hint,
}: { label: string; value: number; onChange: (v: number) => void; min?: number; step?: string; hint?: string }) {
  const [text, setText] = useState(value ? String(value) : "");
  // Follow changes made elsewhere (e.g. the "Full" button), but not while the text already means this value.
  useEffect(() => {
    setText((t) => ((Number(t) || 0) === value ? t : value ? String(value) : ""));
  }, [value]);
  return (
    <Field label={label} hint={hint}>
      {(id) => (
        <input id={id} type="number" inputMode="decimal" min={min} step={step} value={text} placeholder="0"
          onChange={(e) => {
            setText(e.target.value);
            const n = Number(e.target.value);
            onChange(Number.isFinite(n) ? Math.max(min, n) : 0);
          }} />
      )}
    </Field>
  );
}

export function Area({
  label, value, onChange, rows = 3, placeholder,
}: { label: string; value: string; onChange: (v: string) => void; rows?: number; placeholder?: string }) {
  return (
    <Field label={label}>
      {(id) => (
        <textarea id={id} rows={rows} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
      )}
    </Field>
  );
}

export function Select<T extends string>({
  label, value, onChange, options,
}: { label: string; value: T; onChange: (v: T) => void; options: { value: T; label: string }[] }) {
  return (
    <Field label={label}>
      {(id) => (
        <select id={id} value={value} onChange={(e) => onChange(e.target.value as T)}>
          {options.map((o) => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </select>
      )}
    </Field>
  );
}

export function Check({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="check">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}</span>
    </label>
  );
}

export function Section({
  title, summary, open, onToggle, children,
}: { title: string; summary?: string; open: boolean; onToggle: () => void; children: ReactNode }) {
  return (
    <section className={`sec ${open ? "open" : ""}`}>
      <button type="button" className="sec-head" aria-expanded={open} onClick={onToggle}>
        <span className="sec-title">{title}</span>
        {!open && summary ? <span className="sec-sum">{summary}</span> : null}
        <span className="chev" aria-hidden>{open ? "−" : "+"}</span>
      </button>
      {open ? <div className="sec-body">{children}</div> : null}
    </section>
  );
}
