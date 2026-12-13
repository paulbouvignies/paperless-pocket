import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Copy, Link2, Share2, Trash2, X } from "lucide-react";
import { api } from "../api";
import { shareUrl } from "../config";
import { Spinner, useToast } from "./ui";
import { useOffline } from "./Offline";
import { t } from "../i18n";

interface ShareLink {
  id: number;
  created: string;
  expiration: string | null;
  slug: string;
  document: number;
  file_version: "archive" | "original";
}

const EXPIRATIONS = [1, 7, 30, 0]; // jours, 0 = jamais

const linkUrl = (l: ShareLink) => shareUrl(l.slug);

function expiresLabel(exp: string | null) {
  if (!exp) return t("No expiry");
  const days = Math.round((new Date(exp).getTime() - Date.now()) / 86_400_000);
  if (days <= 0) return t("Expires today");
  return t("Expires in {n} day|Expires in {n} days", { n: days });
}

export function ShareDialog({ docId, title, onClose }: { docId: number; title: string; onClose: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const offline = useOffline();
  const [days, setDays] = useState(7);
  const [version, setVersion] = useState<"archive" | "original">("archive");
  const [copied, setCopied] = useState<number | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const links = useQuery({
    queryKey: ["share_links", docId],
    queryFn: () => api<ShareLink[]>(`/api/documents/${docId}/share_links/`),
    enabled: !offline,
  });

  async function copy(l: ShareLink) {
    try {
      await navigator.clipboard.writeText(linkUrl(l));
      setCopied(l.id);
      setTimeout(() => setCopied(null), 1800);
    } catch {
      toast(t("Could not copy, select the link by hand"), "err");
    }
  }

  async function nativeShare(l: ShareLink) {
    try {
      await navigator.share({ title, url: linkUrl(l) });
    } catch {
      /* partage annulé */
    }
  }

  const create = useMutation({
    mutationFn: () =>
      api<ShareLink>("/api/share_links/", {
        method: "POST",
        body: JSON.stringify({
          document: docId,
          file_version: version,
          expiration: days ? new Date(Date.now() + days * 86_400_000).toISOString() : null,
        }),
      }),
    onSuccess: (l) => {
      qc.invalidateQueries({ queryKey: ["share_links", docId] });
      copy(l);
      toast(t("Link created and copied"), "ok");
    },
    onError: (e) => toast((e as Error).message, "err"),
  });

  const remove = useMutation({
    mutationFn: (id: number) => api(`/api/share_links/${id}/`, { method: "DELETE" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["share_links", docId] });
      toast(t("Link deleted: it no longer works"), "ok");
    },
    onError: (e) => toast((e as Error).message, "err"),
  });

  const canShare = typeof navigator.share === "function";

  return (
    <>
      <div className="backdrop" onClick={onClose} />
      <div className="dialog" role="dialog" aria-label={t("Share document")}>
        <div className="dialog-head">
          <div>
            <h2>{t("Share")}</h2>
            <div className="muted small ellipsis">{title}</div>
          </div>
          <button className="icon-btn" onClick={onClose} aria-label={t("Close")}>
            <X size={16} />
          </button>
        </div>

        {offline ? (
          <div className="empty empty-sm">{t("Offline: sharing is not available.")}</div>
        ) : (
          <>
            <div className="share-new">
              <div className="field">
                <span>{t("Expiry")}</span>
                <div className="seg seg-full">
                  {EXPIRATIONS.map((n) => (
                    <button key={n} className={days === n ? "on" : ""} onClick={() => setDays(n)}>
                      {n ? t("{n} day|{n} days", { n }) : t("Never")}
                    </button>
                  ))}
                </div>
              </div>
              <div className="field">
                <span>{t("Shared file")}</span>
                <div className="seg seg-full">
                  <button className={version === "archive" ? "on" : ""} onClick={() => setVersion("archive")}>
                    {t("Archived PDF")}
                  </button>
                  <button className={version === "original" ? "on" : ""} onClick={() => setVersion("original")}>
                    {t("Original")}
                  </button>
                </div>
              </div>
              <button className="btn btn-primary btn-block" disabled={create.isPending} onClick={() => create.mutate()}>
                {create.isPending ? <Spinner size={14} /> : <Link2 size={15} />} {t("Create link")}
              </button>
              <div className="muted small">
                {t("Anyone with the link can download the file, without an account.")}
              </div>
            </div>

            <div className="share-list">
              <h3>{t("Active links")}</h3>
              {links.isLoading ? (
                <div className="center-pad">
                  <Spinner />
                </div>
              ) : !links.data?.length ? (
                <div className="muted small">{t("No link for this document.")}</div>
              ) : (
                links.data.map((l) => (
                  <div key={l.id} className="share-item">
                    <div className="share-info">
                      <input className="share-url" readOnly value={linkUrl(l)} onFocus={(e) => e.target.select()} />
                      <div className="muted small">
                        {expiresLabel(l.expiration)} · {l.file_version === "archive" ? t("Archived PDF") : t("Original")}
                      </div>
                    </div>
                    <button className="icon-btn" onClick={() => copy(l)} aria-label={t("Copy link")} title={t("Copy")}>
                      {copied === l.id ? <Check size={15} className="ok" /> : <Copy size={15} />}
                    </button>
                    {canShare && (
                      <button className="icon-btn" onClick={() => nativeShare(l)} aria-label={t("Share")} title={t("Share…")}>
                        <Share2 size={15} />
                      </button>
                    )}
                    <button
                      className="icon-btn bulk-del"
                      disabled={remove.isPending}
                      onClick={() => confirm(t("Delete this link? People who have it will no longer be able to open the document.")) && remove.mutate(l.id)}
                      aria-label={t("Delete link")}
                      title={t("Delete")}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                ))
              )}
            </div>
          </>
        )}
      </div>
    </>
  );
}
