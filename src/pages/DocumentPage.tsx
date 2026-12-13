import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Check, ChevronLeft, ChevronRight, CloudOff, Download, ExternalLink, FileText, Inbox, Lightbulb, Plus, Scissors, Send, Share2, Sparkles, Trash2, X } from "lucide-react";
import { api, ApiError, apiBlob, connectivity, createObject, type CustomField, type Doc, type Note, type Suggestions } from "../api";
import { listContext } from "../nav";
import { useOffline } from "../components/Offline";
import { useOutbox } from "../components/Outbox";
import { queueChange } from "../offline/outbox";
import { usePrefs } from "../prefs";
import { ShareDialog } from "../components/ShareDialog";
import { PAPERLESS_ADMIN_URL } from "../config";

// pdf.js est lourd : chargé seulement à l'ouverture d'un document.
const DocViewer = lazy(() => import("../components/PdfViewer").then((m) => ({ default: m.DocViewer })));
const PdfEditor = lazy(() => import("../components/PdfEditor").then((m) => ({ default: m.PdfEditor })));
import { formatDate, useBlob, useCorrespondents, useCustomFields, useTags, useTypes } from "../hooks";
import { MultiSelect, Spinner, TagPill, useToast } from "../components/ui";
import { restoreFromTrash, useUndoToast } from "../undo";
import { t } from "../i18n";

interface Form {
  title: string;
  created: string;
  correspondent: number | null;
  document_type: number | null;
  tags: number[];
  custom_fields: { field: number; value: unknown }[];
}

const toForm = (d: Doc): Form => ({
  custom_fields: d.custom_fields ?? [],
  title: d.title,
  created: d.created.slice(0, 10),
  correspondent: d.correspondent,
  document_type: d.document_type,
  tags: d.tags,
});

function FieldInput({ def, value, onChange }: { def: CustomField; value: unknown; onChange: (v: unknown) => void }) {
  const str = value === null || value === undefined ? "" : String(value);
  switch (def.data_type) {
    case "boolean":
      return (
        <label className="switch">
          <input type="checkbox" checked={!!value} onChange={(e) => onChange(e.target.checked)} />
          <span />
        </label>
      );
    case "date":
      return <input type="date" value={str} onChange={(e) => onChange(e.target.value || null)} />;
    case "integer":
      return <input type="number" step="1" value={str} onChange={(e) => onChange(e.target.value === "" ? null : parseInt(e.target.value, 10))} />;
    case "float":
      return <input type="number" step="any" value={str} onChange={(e) => onChange(e.target.value === "" ? null : parseFloat(e.target.value))} />;
    case "monetary":
      return <input value={str} placeholder={`${def.extra_data.default_currency ?? "EUR"}0.00`} onChange={(e) => onChange(e.target.value || null)} />;
    case "url":
      return <input type="url" value={str} placeholder="https://" onChange={(e) => onChange(e.target.value || null)} />;
    case "longtext":
      return <textarea rows={3} value={str} onChange={(e) => onChange(e.target.value || null)} />;
    case "select": {
      const opts = (def.extra_data.select_options ?? []).map((o, i) =>
        typeof o === "string" ? { id: String(i), label: o } : o,
      );
      return (
        <select value={str} onChange={(e) => onChange(e.target.value === "" ? null : typeof def.extra_data.select_options?.[0] === "string" ? Number(e.target.value) : e.target.value)}>
          <option value="">—</option>
          {opts.map((o) => (
            <option key={o.id} value={o.id}>
              {o.label}
            </option>
          ))}
        </select>
      );
    }
    case "documentlink": {
      const ids = Array.isArray(value) ? (value as number[]) : [];
      return (
        <div className="doc-links">
          {ids.length === 0 && <span className="muted small">{t("No link")}</span>}
          {ids.map((id) => (
            <Link key={id} to={`/documents/${id}`} className="pill">
              #{id}
            </Link>
          ))}
        </div>
      );
    }
    default:
      return <input value={str} onChange={(e) => onChange(e.target.value || null)} />;
  }
}

const PALETTE = ["#24453a", "#5b5bd6", "#0ea5e9", "#10b981", "#84cc16", "#f59e0b", "#f97316", "#ef4444", "#ec4899", "#a855f7"];

function Suggest({ items, onPick }: { items: { key: string; label: string; color?: string; pick: () => void }[]; onPick?: () => void }) {
  if (!items.length) return null;
  return (
    <div className="suggest">
      <Lightbulb size={12} />
      {items.map((it) => (
        <button
          key={it.key}
          type="button"
          className="suggest-chip"
          onClick={() => {
            it.pick();
            onPick?.();
          }}
          title={t("Apply suggestion")}
        >
          {it.color && <span className="tag-dot" style={{ "--tag": it.color } as React.CSSProperties} />}
          {it.label}
        </button>
      ))}
    </div>
  );
}

export function DocumentPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const toast = useToast();
  const undoToast = useUndoToast();
  const [editing, setEditing] = useState(false);
  const tags = useTags();
  const corr = useCorrespondents();
  const types = useTypes();
  const fields = useCustomFields();
  const [tab, setTab] = useState<"preview" | "text">("preview");

  const doc = useQuery({ queryKey: ["doc", id], queryFn: () => api<Doc>(`/api/documents/${id}/`) });
  const sugg = useQuery({
    queryKey: ["suggestions", id],
    queryFn: () => api<Suggestions>(`/api/documents/${id}/suggestions/`),
    enabled: !!doc.data,
    staleTime: 5 * 60_000,
    retry: false,
  });
  const ctx = listContext(Number(id));
  const offline = useOffline();
  const canQueue = usePrefs().offline;
  const unsent = useOutbox().some((p) => p.id === Number(id));
  const [sharing, setSharing] = useState(false);
  const previewQ = useBlob(doc.data ? `/api/documents/${id}/preview/` : null);

  const [note, setNote] = useState("");
  const [form, setForm] = useState<Form | null>(null);
  useEffect(() => {
    if (doc.data) setForm(toForm(doc.data));
  }, [doc.data]);
  const dirty = !!form && !!doc.data && JSON.stringify(form) !== JSON.stringify(toForm(doc.data));

  const dirtyRef = useRef(false);
  dirtyRef.current = dirty;
  const goTo = (target: number | null) => {
    if (!target) return;
    if (dirtyRef.current && !confirm(t("Unsaved changes. Continue anyway?"))) return;
    navigate(`/documents/${target}`, { replace: true });
  };
  const back = () => navigate(ctx?.from ?? "/documents");
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement) return;
      if (e.key === "Escape") back();
      else if (e.key === "ArrowLeft" || e.key === "k") goTo(ctx?.prev ?? null);
      else if (e.key === "ArrowRight" || e.key === "j") goTo(ctx?.next ?? null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  useEffect(() => setNote(""), [id]);

  const save = useMutation({
    mutationFn: async (v: { f: Form; before: Form; then?: "next" }): Promise<{ d: Doc; queued: boolean }> => {
      if (!connectivity.get())
        try {
          return { d: await api<Doc>(`/api/documents/${id}/`, { method: "PATCH", body: JSON.stringify(v.f) }), queued: false };
        } catch (e) {
          // The server became unreachable: keep the change instead of losing it.
          if (!canQueue || !(e instanceof ApiError) || e.status !== 0) throw e;
        }
      await queueChange(doc.data!, v.f);
      return { d: { ...doc.data!, ...v.f }, queued: true };
    },
    onSuccess: ({ d, queued }, v) => {
      qc.setQueryData(["doc", id], d);
      qc.invalidateQueries({ queryKey: ["docs"] });
      qc.invalidateQueries({ queryKey: ["tags"] });
      qc.invalidateQueries({ queryKey: ["stats"] });
      if (v.then === "next") {
        const docId = d.id;
        if (queued) toast(t("Saved on this device, sent when you are back online"), "ok");
        else undoToast(t("Marked as done"), () => api(`/api/documents/${docId}/`, { method: "PATCH", body: JSON.stringify(v.before) }));
        dirtyRef.current = false;
        if (ctx?.next) navigate(`/documents/${ctx.next}`, { replace: true });
        else back();
      } else toast(queued ? t("Saved on this device, sent when you are back online") : t("Changes saved"), "ok");
    },
    onError: (e) => toast((e as Error).message, "err"),
  });

  const del = useMutation({
    mutationFn: () => api(`/api/documents/${id}/`, { method: "DELETE" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["docs"] });
      qc.invalidateQueries({ queryKey: ["stats"] });
      qc.invalidateQueries({ queryKey: ["trash"] });
      undoToast(t("Document moved to trash"), () => restoreFromTrash([Number(id)]));
      navigate("/documents");
    },
    onError: (e) => toast((e as Error).message, "err"),
  });

  const notes = useMutation({
    mutationFn: (init: RequestInit & { path?: string }) =>
      api<Note[]>(`/api/documents/${id}/notes/${init.path ?? ""}`, init),
    onSuccess: (list) => {
      qc.setQueryData<Doc>(["doc", id], (d) => (d ? { ...d, notes: list } : d));
      setNote("");
    },
    onError: (e) => toast((e as Error).message, "err"),
  });

  async function download() {
    const d = doc.data!;
    const url = URL.createObjectURL(await apiBlob(`/api/documents/${id}/download/`));
    const a = document.createElement("a");
    a.href = url;
    a.download = d.original_file_name || `${d.title}.pdf`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  if (doc.isLoading || !form) {
    return (
      <div className="center-pad">
        {doc.isError ? <div className="empty">{(doc.error as Error).message}</div> : <Spinner size={24} />}
      </div>
    );
  }
  const d = doc.data!;
  const patch = (p: Partial<Form>) => setForm({ ...form, ...p });
  const inboxIds = tags.list.filter((t) => t.is_inbox_tag).map((t) => t.id);
  const inInbox = form.tags.some((t) => inboxIds.includes(t));
  const s = sugg.data;
  const create = (path: string, key: string, extra: Record<string, unknown> = {}) => async (name: string) => {
    try {
      const newId = await createObject(path, { name, ...extra });
      await qc.invalidateQueries({ queryKey: [key] });
      toast(t("“{name}” created", { name }), "ok");
      return newId;
    } catch (e) {
      toast((e as Error).message, "err");
    }
  };
  const suggTags = (s?.tags ?? []).filter((t) => !form.tags.includes(t) && !inboxIds.includes(t) && tags.byId.has(t));

  return (
    <div className="detail">
      <div className="detail-view">
        <div className="detail-bar">
          <div className="detail-nav">
            <button className="btn btn-ghost" onClick={back}>
              <ArrowLeft size={16} /> <span className="hide-sm">{t("Back")}</span>
            </button>
            {ctx && ctx.total > 1 && (
              <div className="pager">
                <button className="icon-btn" disabled={!ctx.prev} onClick={() => goTo(ctx.prev)} aria-label={t("Previous")} title={t("Previous (←)")}>
                  <ChevronLeft size={16} />
                </button>
                <span className="pager-pos">
                  {ctx.index + 1} / {ctx.total}
                </span>
                <button className="icon-btn" disabled={!ctx.next} onClick={() => goTo(ctx.next)} aria-label={t("Next")} title={t("Next (→)")}>
                  <ChevronRight size={16} />
                </button>
              </div>
            )}
          </div>
          <div className="seg">
            <button className={tab === "preview" ? "on" : ""} onClick={() => setTab("preview")}>
              {t("Preview")}
            </button>
            <button className={tab === "text" ? "on" : ""} onClick={() => setTab("text")}>
              {t("Text")}
            </button>
          </div>
        </div>
        {tab === "preview" ? (
          previewQ.data ? (
            <Suspense
              fallback={
                <div className="preview center-pad">
                  <Spinner size={24} />
                </div>
              }
            >
              <DocViewer blob={previewQ.data} title={d.title} onDownload={download} />
            </Suspense>
          ) : previewQ.isError ? (
            <div className="preview center-pad preview-error">
              <FileText size={28} />
              <div>{(previewQ.error as Error).message}</div>
              <button className="btn btn-sm" onClick={() => setTab("text")}>
                {t("View text")}
              </button>
            </div>
          ) : (
            <div className="preview center-pad">
              <Spinner size={24} />
            </div>
          )
        ) : (
          <pre className="ocr">{d.content || t("No text extracted.")}</pre>
        )}
      </div>

      {sharing && <ShareDialog docId={d.id} title={d.title} onClose={() => setSharing(false)} />}
      {editing && (
        <Suspense fallback={null}>
          <PdfEditor doc={d} onClose={() => setEditing(false)} onDone={() => navigate("/documents")} />
        </Suspense>
      )}
      <aside className="detail-side">
        {inInbox && (
          <div className="triage">
            <div className="triage-text">
              <Inbox size={15} /> {t("Inbox")}
            </div>
            <button
              className="btn btn-primary btn-sm"
              disabled={save.isPending || (offline && !canQueue)}
              onClick={() => save.mutate({ f: { ...form, tags: form.tags.filter((t) => !inboxIds.includes(t)) }, before: toForm(d), then: "next" })}
              title={t("Removes the inbox tag, saves and moves to the next document")}
            >
              {save.isPending ? <Spinner size={14} /> : <Check size={14} />} {ctx?.next ? t("Done, next") : t("Done")}
            </button>
          </div>
        )}
        <textarea
          className="title-input"
          value={form.title}
          rows={1}
          onChange={(e) => patch({ title: e.target.value })}
        />
        <div className="muted small">
          {t("Added on {date}", { date: formatDate(d.added) })}
          {d.page_count ? ` · ${t("{n} page|{n} pages", { n: d.page_count })}` : ""}
          {d.archive_serial_number ? ` · ${t("ASN")} ${d.archive_serial_number}` : ""}
        </div>

        {unsent && (
          <div className="unsent small">
            <CloudOff size={14} /> {t("Changes waiting to be sent")}
          </div>
        )}

        <div className="fields">
          <label className="field">
            <span>{t("Date")}</span>
            <input type="date" value={form.created} onChange={(e) => patch({ created: e.target.value })} />
          </label>
          <Suggest
            items={(s?.dates ?? [])
              .filter((dt) => dt !== form.created)
              .slice(0, 3)
              .map((dt) => ({ key: dt, label: formatDate(dt), pick: () => patch({ created: dt }) }))}
          />
          <div className="field">
            <span>{t("Correspondent")}</span>
            <MultiSelect
              field
              single
              label={t("Correspondent")}
              options={corr.list.map((c) => ({ id: c.id, name: c.name, count: c.document_count }))}
              value={form.correspondent ? [form.correspondent] : []}
              onChange={([v]) => patch({ correspondent: v ?? null })}
              onCreate={create("/api/correspondents/", "correspondents")}
            />
            <Suggest
              items={(s?.correspondents ?? [])
                .filter((c) => c !== form.correspondent && corr.byId.has(c))
                .map((c) => ({ key: `c${c}`, label: corr.byId.get(c)!.name, pick: () => patch({ correspondent: c }) }))}
            />
          </div>
          <div className="field">
            <span>{t("Type")}</span>
            <MultiSelect
              field
              single
              label={t("Type")}
              options={types.list.map((c) => ({ id: c.id, name: c.name, count: c.document_count }))}
              value={form.document_type ? [form.document_type] : []}
              onChange={([v]) => patch({ document_type: v ?? null })}
              onCreate={create("/api/document_types/", "types")}
            />
            <Suggest
              items={(s?.document_types ?? [])
                .filter((c) => c !== form.document_type && types.byId.has(c))
                .map((c) => ({ key: `y${c}`, label: types.byId.get(c)!.name, pick: () => patch({ document_type: c }) }))}
            />
          </div>
          <div className="field">
            <span>{t("Tags")}</span>
            <div className="tag-edit">
              {form.tags.map((tid) => {
                const t = tags.byId.get(tid);
                return t ? (
                  <TagPill key={tid} tag={t} onRemove={() => patch({ tags: form.tags.filter((x) => x !== tid) })} />
                ) : null;
              })}
              <MultiSelect
                label={t("Add")}
                align="right"
                options={tags.list.map((t) => ({ id: t.id, name: t.name, color: t.color }))}
                value={form.tags}
                onChange={(v) => patch({ tags: v })}
                onCreate={create("/api/tags/", "tags", { color: PALETTE[tags.list.length % PALETTE.length] })}
              />
            </div>
            <Suggest
              items={suggTags.map((t) => {
                const tag = tags.byId.get(t)!;
                return { key: `t${t}`, label: tag.name, color: tag.color, pick: () => patch({ tags: [...form.tags, t] }) };
              })}
            />
            {suggTags.length > 1 && (
              <button type="button" className="link small suggest-all" onClick={() => patch({ tags: [...form.tags, ...suggTags] })}>
                {t("Add all suggestions")}
              </button>
            )}
          </div>
          {form.custom_fields.map((cf) => {
            const def = fields.byId.get(cf.field);
            if (!def) return null;
            return (
              <div key={cf.field} className="field">
                <span className="field-head">
                  {def.name}
                  <button
                    className="icon-btn icon-btn-xs"
                    aria-label={t("Remove {name}", { name: def.name })}
                    onClick={() => patch({ custom_fields: form.custom_fields.filter((x) => x.field !== cf.field) })}
                  >
                    <X size={12} />
                  </button>
                </span>
                <FieldInput
                  def={def}
                  value={cf.value}
                  onChange={(v) =>
                    patch({ custom_fields: form.custom_fields.map((x) => (x.field === cf.field ? { ...x, value: v } : x)) })
                  }
                />
              </div>
            );
          })}
          {fields.list.some((f) => !form.custom_fields.find((x) => x.field === f.id)) && (
            <MultiSelect
              single
              label={t("Add a field")}
              icon={<Plus size={14} />}
              options={fields.list
                .filter((f) => !form.custom_fields.find((x) => x.field === f.id))
                .map((f) => ({ id: f.id, name: f.name }))}
              value={[]}
              onChange={([id]) =>
                id && patch({ custom_fields: [...form.custom_fields, { field: id, value: fields.byId.get(id)?.data_type === "boolean" ? false : null }] })
              }
            />
          )}
        </div>

        {dirty && (
          <div className="save-bar">
            <button className="btn btn-ghost" onClick={() => setForm(toForm(d))}>
              <X size={16} /> {t("Cancel")}
            </button>
            <button className="btn btn-primary" disabled={save.isPending || (offline && !canQueue)} title={offline && !canQueue ? t("Offline: read-only") : undefined} onClick={() => save.mutate({ f: form, before: toForm(d) })}>
              {save.isPending ? <Spinner size={14} /> : null} {t("Save")}
            </button>
          </div>
        )}

        <div className="actions">
          <button className="btn btn-main" onClick={download}>
            <Download size={16} /> {t("Download")}
          </button>
          <button className="btn btn-icon" onClick={() => setSharing(true)} title={t("Share")} aria-label={t("Share")}>
            <Share2 size={16} />
          </button>
          <Link className="btn btn-icon" to={`/documents?more=${d.id}`} title={t("Similar documents")} aria-label={t("Similar documents")}>
            <Sparkles size={16} />
          </Link>
          {d.mime_type === "application/pdf" && (
            <button
              className="btn btn-icon"
              disabled={offline}
              onClick={() => (!dirty || confirm(t("Unsaved changes. Continue anyway?"))) && setEditing(true)}
              title={t("Edit pages")}
              aria-label={t("Edit pages")}
            >
              <Scissors size={16} />
            </button>
          )}
          {PAPERLESS_ADMIN_URL && (
          <a
            className="btn btn-icon"
            href={`${PAPERLESS_ADMIN_URL}/documents/${d.id}/details`}
            target="_blank"
            rel="noreferrer"
            title={t("Open in Paperless")}
            aria-label={t("Open in Paperless")}
          >
            <ExternalLink size={16} />
          </a>)}
          <button
            className="btn btn-icon btn-danger"
            title={t("Move to trash")}
            aria-label={t("Move to trash")}
            disabled={del.isPending}
            onClick={() => del.mutate()}
          >
            <Trash2 size={16} />
          </button>
        </div>

        <div className="notes">
          <h3>{t("Notes")}</h3>
          {d.notes.length === 0 && <div className="muted small">{t("No notes.")}</div>}
          {d.notes.map((n) => (
            <div key={n.id} className="note">
              <div className="note-text">{n.note}</div>
              <div className="note-meta">
                {formatDate(n.created)}
                <button
                  className="icon-btn"
                  aria-label={t("Delete note")}
                  onClick={() => notes.mutate({ method: "DELETE", path: `?id=${n.id}` })}
                >
                  <Trash2 size={12} />
                </button>
              </div>
            </div>
          ))}
          <form
            className="note-form"
            onSubmit={(e) => {
              e.preventDefault();
              if (note.trim()) notes.mutate({ method: "POST", body: JSON.stringify({ note: note.trim() }) });
            }}
          >
            <input value={note} onChange={(e) => setNote(e.target.value)} placeholder={t("Add a note…")} />
            <button className="icon-btn" disabled={!note.trim() || notes.isPending} aria-label={t("Send")}>
              <Send size={14} />
            </button>
          </form>
        </div>

        <div className="muted small file-name">
          <FileText size={12} /> {d.original_file_name}
        </div>
      </aside>
    </div>
  );
}
