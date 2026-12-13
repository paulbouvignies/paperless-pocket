import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Check, ChevronDown, FileText, Plus, Search, X } from "lucide-react";
import type { Tag } from "../api";
import { useBlobUrl } from "../hooks";
import { t, type Key } from "../i18n";

/* ---------- Tag ---------- */

export function TagPill({ tag, onRemove }: { tag: Tag; onRemove?: () => void }) {
  return (
    <span className="tag" style={{ "--tag": tag.color } as React.CSSProperties}>
      <span className="tag-dot" />
      {tag.name}
      {onRemove && (
        <button className="tag-x" onClick={onRemove} aria-label={t("Remove {name}", { name: tag.name })}>
          <X size={12} />
        </button>
      )}
    </span>
  );
}

/* ---------- Miniature ---------- */

export function Thumb({ id, className = "" }: { id: number; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => e.isIntersecting && setVisible(true), {
      rootMargin: "300px",
    });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  const url = useBlobUrl(visible ? `/api/documents/${id}/thumb/` : null);
  return (
    <div ref={ref} className={`thumb ${className}`}>
      {url ? <img src={url} alt="" loading="lazy" /> : <FileText className="thumb-ph" size={28} />}
    </div>
  );
}

/* ---------- Popover / sélection multiple ---------- */

export function usePopover() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);
  return { open, setOpen, ref };
}

interface Option {
  id: number;
  name: string;
  color?: string;
  count?: number;
}

export function MultiSelect({
  label,
  icon,
  options,
  value,
  onChange,
  single = false,
  align = "left",
  up = false,
  modes,
  mode,
  onMode,
  chipPrefix,
  noneLabel,
  onCreate,
  field = false,
  placeholder = "—",
}: {
  label: string;
  icon?: ReactNode;
  options: Option[];
  value: number[];
  onChange: (v: number[]) => void;
  single?: boolean;
  align?: "left" | "right";
  up?: boolean;
  modes?: { value: string; label: Key }[];
  mode?: string;
  onMode?: (m: string) => void;
  chipPrefix?: string;
  noneLabel?: string;
  /** Propose « Créer … » quand le texte filtré ne correspond à aucune option. */
  onCreate?: (name: string) => Promise<number | void>;
  /** Apparence de champ de formulaire (pleine largeur) au lieu d'une pastille. */
  field?: boolean;
  placeholder?: string;
}) {
  const { open, setOpen, ref } = usePopover();
  const [creating, setCreating] = useState(false);
  const [q, setQ] = useState("");
  const all = noneLabel ? [{ id: 0, name: noneLabel }, ...options] : options;
  const filtered = all.filter((o) => o.name.toLowerCase().includes(q.toLowerCase()));
  const selected = all.filter((o) => value.includes(o.id));
  const toggle = (id: number) => {
    if (noneLabel && id === 0) onChange(value.includes(0) ? [] : [0]);
    else if (noneLabel && !single) {
      const v = value.filter((x) => x !== 0);
      onChange(v.includes(id) ? v.filter((x) => x !== id) : [...v, id]);
    } else if (single) {
      onChange(value[0] === id ? [] : [id]);
      setOpen(false);
    } else onChange(value.includes(id) ? value.filter((v) => v !== id) : [...value, id]);
  };
  const name = q.trim();
  const canCreate = !!onCreate && !!name && !all.some((o) => o.name.toLowerCase() === name.toLowerCase());
  const create = async () => {
    if (!onCreate || creating) return;
    setCreating(true);
    try {
      const id = await onCreate(name);
      setQ("");
      if (typeof id === "number") {
        if (single) {
          onChange([id]);
          setOpen(false);
        } else onChange([...value, id]);
      }
    } finally {
      setCreating(false);
    }
  };
  function panel() {
    return (
        <div className={`pop-panel ${align === "right" ? "pop-right" : ""} ${up ? "pop-up" : ""}`}>
          {modes && (
            <div className="pop-modes">
              {modes.map((m) => (
                <button type="button" key={m.value} className={m.value === mode ? "on" : ""} onClick={() => onMode?.(m.value)}>
                  {t(m.label)}
                </button>
              ))}
            </div>
          )}
          <div className="pop-search">
            <Search size={14} />
            <input
              autoFocus
              placeholder={onCreate ? t("Filter or create…") : t("Filter…")}
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  if (canCreate && filtered.length === 0) create();
                  else if (filtered.length === 1) toggle(filtered[0].id);
                }
              }}
            />
          </div>
          <div className="pop-list">
            {filtered.length === 0 && !canCreate && <div className="pop-empty">{t("No result")}</div>}
            {canCreate && (
              <button type="button" className="pop-item pop-create" onClick={create} disabled={creating}>
                {creating ? <Spinner size={14} /> : <Plus size={14} />}
                <span className="pop-name">{t("Create “{name}”", { name })}</span>
              </button>
            )}
            {filtered.map((o) => (
              <button type="button" key={o.id} className={`pop-item ${noneLabel && o.id === 0 ? "pop-none" : ""}`} onClick={() => toggle(o.id)}>
                <span className={`check ${value.includes(o.id) ? "check-on" : ""}`}>
                  {value.includes(o.id) && <Check size={11} strokeWidth={3} />}
                </span>
                {o.color && <span className="tag-dot" style={{ "--tag": o.color } as React.CSSProperties} />}
                <span className="pop-name">{o.name}</span>
                {o.count !== undefined && <span className="pop-count">{o.count}</span>}
              </button>
            ))}
          </div>
        </div>);
  }
  if (field) {
    return (
      <div className="pop" ref={ref}>
        <button type="button" className={`select-field ${value.length ? "" : "select-empty"}`} onClick={() => setOpen(!open)}>
          {selected[0]?.color && <span className="tag-dot" style={{ "--tag": selected[0].color } as React.CSSProperties} />}
          <span className="ellipsis">{selected.length ? selected.map((o) => o.name).join(", ") : placeholder}</span>
          {value.length ? (
            <X size={14} className="chip-clear" onClick={(e) => { e.stopPropagation(); onChange([]); }} />
          ) : (
            <ChevronDown size={14} className="muted" />
          )}
        </button>
        {open && panel()}
      </div>
    );
  }
  return (
    <div className="pop" ref={ref}>
      <button className={`chip ${value.length ? "chip-on" : ""}`} onClick={() => setOpen(!open)}>
        {icon}
        <span>
          {selected.length > 0 && chipPrefix && !value.includes(0) ? `${chipPrefix} ` : ""}
          {selected.length === 0
            ? label
            : selected.length === 1
              ? selected[0].name
              : `${label} · ${selected.length}`}
        </span>
        {value.length ? (
          <X
            size={14}
            className="chip-clear"
            onClick={(e) => {
              e.stopPropagation();
              onChange([]);
            }}
          />
        ) : (
          <ChevronDown size={14} className="muted" />
        )}
      </button>
      {open && panel()}
    </div>
  );
}

/* ---------- Toasts ---------- */

type ToastAction = { label: string; run: () => void };
type Toast = { id: number; text: string; kind: "ok" | "err" | "info"; action?: ToastAction };
const ToastCtx = createContext<(text: string, kind?: Toast["kind"], action?: ToastAction) => void>(() => {});
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const push = useCallback((text: string, kind: Toast["kind"] = "info", action?: ToastAction) => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, text, kind, action }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), action ? 9000 : 4500);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="toasts" role="status">
        {toasts.map((t) => (
          <div key={t.id} className={`toast toast-${t.kind}`}>
            {t.text}
            {t.action && (
              <button
                className="toast-action"
                onClick={() => {
                  setToasts((list) => list.filter((x) => x.id !== t.id));
                  t.action!.run();
                }}
              >
                {t.action.label}
              </button>
            )}
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

export function Spinner({ size = 18 }: { size?: number }) {
  return <span className="spinner" style={{ width: size, height: size }} />;
}
