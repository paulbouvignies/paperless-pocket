import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { Inbox, Plus, Search, Trash2 } from "lucide-react";
import { api, type Tag } from "../api";
import { useCorrespondents, useTags, useTypes } from "../hooks";
import { useToast } from "../components/ui";
import { t } from "../i18n";

const KINDS = {
  tags: { label: "Tags", path: "/api/tags/", key: "tags", filter: "tags" },
  correspondents: { label: "Correspondents", path: "/api/correspondents/", key: "correspondents", filter: "correspondent" },
  types: { label: "Types", path: "/api/document_types/", key: "types", filter: "type" },
} as const;
type Kind = keyof typeof KINDS;

type Item = { id: number; name: string; document_count: number; color?: string; is_inbox_tag?: boolean };

const PALETTE = ["#24453a", "#5b5bd6", "#0ea5e9", "#10b981", "#84cc16", "#f59e0b", "#f97316", "#ef4444", "#ec4899", "#a855f7", "#64748b"];

export function Manage() {
  const [params, setParams] = useSearchParams();
  const kind = (params.get("k") as Kind) in KINDS ? (params.get("k") as Kind) : "tags";
  const cfg = KINDS[kind];
  const tags = useTags();
  const corr = useCorrespondents();
  const types = useTypes();
  const items: Item[] = kind === "tags" ? tags.list : kind === "correspondents" ? corr.list : types.list;
  const qc = useQueryClient();
  const toast = useToast();
  const [q, setQ] = useState("");
  const [newName, setNewName] = useState("");

  const refresh = () => {
    qc.invalidateQueries({ queryKey: [cfg.key] });
    qc.invalidateQueries({ queryKey: ["stats"] });
  };
  const run = async (fn: () => Promise<unknown>, ok: string) => {
    try {
      await fn();
      toast(ok, "ok");
      refresh();
    } catch (e) {
      toast((e as Error).message, "err");
    }
  };

  const create = () => {
    const name = newName.trim();
    if (!name) return;
    const body: Record<string, unknown> = { name };
    if (kind === "tags") body.color = PALETTE[items.length % PALETTE.length];
    run(() => api(cfg.path, { method: "POST", body: JSON.stringify(body) }), t("“{name}” created", { name }));
    setNewName("");
  };
  const patch = (it: Item, body: Partial<Tag>, msg: string) =>
    run(() => api(`${cfg.path}${it.id}/`, { method: "PATCH", body: JSON.stringify(body) }), msg);

  const shown = items.filter((i) => i.name.toLowerCase().includes(q.toLowerCase()));

  return (
    <div className="page page-narrow">
      <div className="page-head">
        <div>
          <h1>{t("Manage")}</h1>
          <p className="muted">{t("Tags, correspondents and document types.")}</p>
        </div>
      </div>

      <div className="filters">
        <div className="seg">
          {(Object.keys(KINDS) as Kind[]).map((k) => (
            <button key={k} className={k === kind ? "on" : ""} onClick={() => setParams({ k })}>
              {t(KINDS[k].label)}
            </button>
          ))}
        </div>
        <div className="spacer" />
        <div className="search search-sm">
          <Search size={14} className="muted" />
          <input placeholder={t("Filter…")} value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      </div>

      <div className="rows">
        <form
          className="mrow mrow-new"
          onSubmit={(e) => {
            e.preventDefault();
            create();
          }}
        >
          <Plus size={16} className="muted" />
          <input
            className="inline-input"
            placeholder={kind === "tags" ? t("New tag…") : kind === "types" ? t("New type…") : t("New correspondent…")}
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
          />
          {newName.trim() && <button className="btn btn-primary btn-sm">{t("Create")}</button>}
        </form>
        {shown.map((it) => (
          <div key={it.id} className="mrow">
            {kind === "tags" ? (
              <label className="color-swatch" style={{ background: it.color }} title={t("Color")}>
                <input
                  type="color"
                  defaultValue={it.color}
                  onBlur={(e) => e.target.value !== it.color && patch(it, { color: e.target.value }, t("Color updated"))}
                />
              </label>
            ) : (
              <span className="avatar">{it.name.slice(0, 1)}</span>
            )}
            <input
              className="inline-input"
              defaultValue={it.name}
              key={it.name}
              onBlur={(e) => {
                const v = e.target.value.trim();
                if (v && v !== it.name) patch(it, { name: v }, t("Renamed to “{name}”", { name: v }));
                else e.target.value = it.name;
              }}
              onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
            />
            {it.is_inbox_tag && (
              <span className="pill" title={t("Inbox tag")}>
                <Inbox size={12} /> {t("Inbox")}
              </span>
            )}
            <Link to={`/documents?${cfg.filter}=${it.id}`} className="link mrow-count">
              {t("{n} document|{n} documents", { n: it.document_count })}
            </Link>
            <button
              className="icon-btn"
              aria-label={t("Delete {name}", { name: it.name })}
              onClick={() =>
                confirm(
                  t("Delete “{name}”?", { name: it.name }) +
                    (it.document_count ? ` ${t("It will be removed from {n} document.|It will be removed from {n} documents.", { n: it.document_count })}` : ""),
                ) && run(() => api(`${cfg.path}${it.id}/`, { method: "DELETE" }), t("“{name}” deleted", { name: it.name }))
              }
            >
              <Trash2 size={14} />
            </button>
          </div>
        ))}
        {shown.length === 0 && <div className="pop-empty">{t("Nothing to show.")}</div>}
      </div>
    </div>
  );
}
