import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, Combine, X } from "lucide-react";
import { api, bulkEdit, type Doc, type Paged } from "../api";
import { formatDate } from "../hooks";
import { t } from "../i18n";
import { Spinner, useToast } from "./ui";

// Paperless skips files it cannot merge without reporting it, so they are refused here.
const mergeable = (d: Doc) => d.mime_type === "application/pdf" || !!d.archived_file_name;

export function MergeDialog({ ids, onClose, onDone }: { ids: number[]; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const qc = useQueryClient();
  const [order, setOrder] = useState(ids);
  const [trash, setTrash] = useState(false);
  const [busy, setBusy] = useState(false);
  const docs = useQuery({
    queryKey: ["merge", ids],
    queryFn: () => api<Paged<Doc>>(`/api/documents/?id__in=${ids.join(",")}&page_size=${ids.length}&truncate_content=true`),
  });
  const byId = new Map((docs.data?.results ?? []).map((d) => [d.id, d]));
  const refused = (docs.data?.results ?? []).filter((d) => !mergeable(d));

  const move = (i: number, d: -1 | 1) => {
    const next = [...order];
    [next[i], next[i + d]] = [next[i + d], next[i]];
    setOrder(next);
  };

  async function merge() {
    setBusy(true);
    try {
      await bulkEdit(order, {
        method: "merge",
        parameters: { metadata_document_id: order[0], delete_originals: trash, archive_fallback: true },
      });
      toast(t("Merging… Follow it on the Imports page."), "info");
      qc.invalidateQueries({ queryKey: ["tasks"] });
      onDone();
    } catch (e) {
      toast((e as Error).message, "err");
      setBusy(false);
    }
  }

  return (
    <>
      <div className="backdrop" onClick={onClose} />
      <div className="dialog" role="dialog" aria-label={t("Merge documents")}>
        <div className="dialog-head">
          <div>
            <h2>{t("Merge documents")}</h2>
            <div className="muted small">{t("The new document takes the title, tags and date of the first one.")}</div>
          </div>
          <button className="icon-btn" onClick={onClose} aria-label={t("Close")}>
            <X size={16} />
          </button>
        </div>
        {docs.isLoading ? (
          <div className="center-pad">
            <Spinner size={22} />
          </div>
        ) : docs.isError ? (
          <div className="error small">{(docs.error as Error).message}</div>
        ) : (
          <ol className="merge-list">
            {order.map((id, i) => {
              const d = byId.get(id);
              return (
                <li key={id}>
                  <span className="merge-num">{i + 1}</span>
                  <div className="merge-text">
                    <div className="ellipsis">{d?.title ?? `#${id}`}</div>
                    {d && (
                      <div className="muted small">
                        {formatDate(d.created)}
                        {d.page_count ? ` · ${t("{n} page|{n} pages", { n: d.page_count })}` : ""}
                      </div>
                    )}
                  </div>
                  <button className="icon-btn" disabled={i === 0} onClick={() => move(i, -1)} aria-label={t("Move up")}>
                    <ArrowUp size={15} />
                  </button>
                  <button className="icon-btn" disabled={i === order.length - 1} onClick={() => move(i, 1)} aria-label={t("Move down")}>
                    <ArrowDown size={15} />
                  </button>
                </li>
              );
            })}
          </ol>
        )}
        {refused.length > 0 && (
          <div className="error small">{t("Cannot be merged, no PDF version: {names}", { names: refused.map((d) => d.title).join(", ") })}</div>
        )}
        <label className="check-row">
          <input type="checkbox" checked={trash} onChange={(e) => setTrash(e.target.checked)} /> {t("Then move the originals to the trash")}
        </label>
        <button className="btn btn-primary btn-block" disabled={busy || byId.size < ids.length || refused.length > 0} onClick={merge}>
          {busy ? <Spinner size={15} /> : <Combine size={15} />} {t("Merge {n} documents", { n: ids.length })}
        </button>
      </div>
    </>
  );
}
