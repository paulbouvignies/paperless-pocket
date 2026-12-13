import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, FileText, RotateCcw, Trash2 } from "lucide-react";
import { api, type Doc, type Paged } from "../api";
import { formatDate, useCorrespondents, useTypes } from "../hooks";
import { Spinner, useToast } from "../components/ui";
import { useOffline } from "../components/Offline";
import { t } from "../i18n";

type TrashedDoc = Doc & { deleted_at: string };

// Délai par défaut de Paperless (PAPERLESS_EMPTY_TRASH_DELAY), non exposé par l'API.
const DELAY_DAYS = 30;

function daysLeft(deletedAt: string) {
  const end = new Date(deletedAt).getTime() + DELAY_DAYS * 86_400_000;
  return Math.max(0, Math.ceil((end - Date.now()) / 86_400_000));
}

export function Trash() {
  const qc = useQueryClient();
  const toast = useToast();
  const offline = useOffline();
  const corr = useCorrespondents();
  const types = useTypes();
  const [selected, setSelected] = useState<Set<number>>(new Set());

  const trash = useQuery({
    queryKey: ["trash"],
    queryFn: () => api<Paged<TrashedDoc>>("/api/trash/?page_size=1000"),
    enabled: !offline,
  });
  const docs = trash.data?.results ?? [];

  const act = useMutation({
    mutationFn: (v: { action: "restore" | "empty"; documents?: number[] }) =>
      api("/api/trash/", { method: "POST", body: JSON.stringify(v) }),
    onSuccess: (_, v) => {
      const n = v.documents?.length ?? docs.length;
      toast(
        v.action === "restore"
          ? t("{n} document restored|{n} documents restored", { n })
          : t("{n} document permanently deleted|{n} documents permanently deleted", { n }),
        "ok",
      );
      setSelected(new Set());
      for (const key of ["trash", "docs", "stats", "tags", "correspondents", "types"])
        qc.invalidateQueries({ queryKey: [key] });
    },
    onError: (e) => toast((e as Error).message, "err"),
  });

  const ids = [...selected];
  const restore = (documents: number[]) => act.mutate({ action: "restore", documents });
  const destroy = (documents: number[]) => {
    const n = documents.length;
    if (confirm(t("Permanently delete {n} document? The file will be erased and cannot be recovered.|Permanently delete {n} documents? The files will be erased and cannot be recovered.", { n })))
      act.mutate({ action: "empty", documents });
  };
  const toggle = (id: number) => {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelected(next);
  };
  const allSelected = docs.length > 0 && selected.size === docs.length;

  return (
    <div className="page page-narrow">
      <div className="page-head">
        <div>
          <h1>{t("Trash")}</h1>
          <p className="muted">
            {t("Documents are permanently deleted {n} day after being moved to the trash.|Documents are permanently deleted {n} days after being moved to the trash.", { n: DELAY_DAYS })}
          </p>
        </div>
        {docs.length > 0 && (
          <button
            className="btn btn-danger"
            disabled={act.isPending}
            onClick={() =>
              confirm(t("Empty the trash? {n} document will be permanently erased.|Empty the trash? {n} documents will be permanently erased.", { n: docs.length })) &&
              act.mutate({ action: "empty" })
            }
          >
            <Trash2 size={16} /> <span className="hide-sm">{t("Empty trash")}</span>
          </button>
        )}
      </div>

      {offline ? (
        <div className="empty">{t("Offline: the trash is not available.")}</div>
      ) : trash.isLoading ? (
        <div className="center-pad">
          <Spinner size={24} />
        </div>
      ) : trash.isError ? (
        <div className="empty">{t("Error: {message}", { message: (trash.error as Error).message })}</div>
      ) : docs.length === 0 ? (
        <div className="empty">
          <Trash2 size={32} />
          <div>{t("The trash is empty.")}</div>
        </div>
      ) : (
        <>
          <div className="trash-toolbar">
            <button
              className={`check ${allSelected ? "check-on" : ""}`}
              onClick={() => setSelected(allSelected ? new Set() : new Set(docs.map((d) => d.id)))}
              aria-label={allSelected ? t("Deselect all") : t("Select all")}
            >
              {allSelected && <Check size={11} strokeWidth={3} />}
            </button>
            <span className="muted small">
              {selected.size ? t("{n} selected|{n} selected", { n: selected.size }) : t("{n} document|{n} documents", { n: docs.length })}
            </span>
            <div className="spacer" />
            {selected.size > 0 && (
              <>
                <button className="btn btn-sm" disabled={act.isPending} onClick={() => restore(ids)}>
                  <RotateCcw size={14} /> {t("Restore")}
                </button>
                <button className="btn btn-sm btn-danger" disabled={act.isPending} onClick={() => destroy(ids)}>
                  <Trash2 size={14} /> <span className="hide-sm">{t("Delete permanently")}</span>
                </button>
              </>
            )}
          </div>
          <div className="rows">
            {docs.map((d) => {
              const left = daysLeft(d.deleted_at);
              const meta = [
                d.correspondent ? corr.byId.get(d.correspondent)?.name : null,
                d.document_type ? types.byId.get(d.document_type)?.name : null,
                formatDate(d.created),
              ].filter(Boolean);
              return (
                <div key={d.id} className={`trash-row ${selected.has(d.id) ? "row-selected" : ""}`}>
                  <button
                    className={`check ${selected.has(d.id) ? "check-on" : ""}`}
                    onClick={() => toggle(d.id)}
                    aria-label={selected.has(d.id) ? t("Deselect") : t("Select")}
                  >
                    {selected.has(d.id) && <Check size={11} strokeWidth={3} />}
                  </button>
                  <FileText size={18} className="muted trash-icon" />
                  <div className="trash-info">
                    <div className="trash-title">{d.title}</div>
                    <div className="muted small">
                      {meta.join(" · ")}
                      {meta.length ? " · " : ""}
                      {t("Deleted on {date}", { date: formatDate(d.deleted_at) })}
                    </div>
                  </div>
                  <span className={`trash-left ${left <= 3 ? "trash-soon" : ""}`}>
                    {left === 0 ? t("Today") : t("{n} d", { n: left })}
                  </span>
                  <button className="icon-btn" title={t("Restore")} aria-label={t("Restore")} disabled={act.isPending} onClick={() => restore([d.id])}>
                    <RotateCcw size={15} />
                  </button>
                  <button
                    className="icon-btn bulk-del"
                    title={t("Delete permanently")}
                    aria-label={t("Delete permanently")}
                    disabled={act.isPending}
                    onClick={() => destroy([d.id])}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
