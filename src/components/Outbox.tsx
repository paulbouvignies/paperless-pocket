import { useEffect, useSyncExternalStore } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { auth } from "../api";
import { formatDate, useCorrespondents, useCustomFields, useTypes } from "../hooks";
import { t, type Key } from "../i18n";
import { flushOutbox, outbox, resolveConflict, type Fields } from "../offline/outbox";
import { runSync } from "../offline/sync";
import { clearShared } from "../shared";
import { refreshDocuments } from "../undo";
import { useOffline } from "./Offline";
import { useToast } from "./ui";

export const useOutbox = () => useSyncExternalStore(outbox.subscribe, outbox.get);

/** Signing out deletes everything kept on the device, unsent changes included. */
export async function signOut() {
  const n = outbox.get().length;
  if (n && !confirm(t("{n} change has not been sent yet. Sign out and lose it?|{n} changes have not been sent yet. Sign out and lose them?", { n }))) return;
  outbox.clear();
  await clearShared().catch(() => {});
  auth.set(null);
}

const LABELS: Record<keyof Fields, Key> = {
  title: "Title",
  created: "Date",
  correspondent: "Correspondent",
  document_type: "Type",
  tags: "Tags",
  custom_fields: "Custom fields",
};

/** Sends the waiting changes as soon as possible, and asks what to keep when both sides changed. */
export function Outbox() {
  const pending = useOutbox();
  const offline = useOffline();
  const toast = useToast();
  const qc = useQueryClient();
  const corr = useCorrespondents();
  const types = useTypes();
  const fields = useCustomFields();
  const waiting = pending.filter((p) => !p.conflicts).length;

  useEffect(() => {
    if (!waiting) return;
    const send = async () => {
      const { sent, refused } = await flushOutbox();
      if (sent) toast(t("{n} offline change sent|{n} offline changes sent", { n: sent }), "ok");
      for (const r of refused) toast(t("“{title}”: offline change refused. {message}", { title: r.title, message: r.message }), "err");
      if (sent || refused.length) {
        refreshDocuments(qc);
        runSync();
      }
    };
    send();
    window.addEventListener("online", send);
    const timer = setInterval(send, 30_000);
    return () => {
      window.removeEventListener("online", send);
      clearInterval(timer);
    };
  }, [waiting, offline, toast, qc]);

  const entry = pending.find((p) => p.conflicts);
  if (!entry) return null;
  const show = (name: keyof Fields, v: Partial<Fields>): string => {
    switch (name) {
      case "created":
        return formatDate(v.created!);
      case "correspondent":
        return v.correspondent ? (corr.byId.get(v.correspondent)?.name ?? `#${v.correspondent}`) : "—";
      case "document_type":
        return v.document_type ? (types.byId.get(v.document_type)?.name ?? `#${v.document_type}`) : "—";
      case "custom_fields":
        return v.custom_fields!.map((f) => `${fields.byId.get(f.field)?.name ?? f.field} : ${f.value ?? "—"}`).join(", ") || "—";
      default:
        return String(v[name] ?? "—");
    }
  };
  const choose = (mine: boolean) => {
    resolveConflict(entry, mine);
    if (!mine) runSync();
    refreshDocuments(qc);
  };
  return (
    <>
      <div className="backdrop" />
      <div className="dialog" role="dialog" aria-label={t("Which version do you want to keep?")}>
        <div>
          <h2>{t("Which version do you want to keep?")}</h2>
          <div className="muted small">
            {t("“{title}” was changed in Paperless while you were offline.", { title: entry.title })}
          </div>
        </div>
        {(Object.keys(entry.conflicts!) as (keyof Fields)[]).map((name) => (
          <div key={name} className="conflict">
            <strong>{t(LABELS[name])}</strong>
            <div>
              <span className="muted small">{t("Your change")}</span>
              {show(name, entry.changes)}
            </div>
            <div>
              <span className="muted small">{t("In Paperless")}</span>
              {show(name, entry.conflicts!)}
            </div>
          </div>
        ))}
        <div className="dialog-actions">
          <button className="btn" onClick={() => choose(false)}>
            {t("Keep the Paperless version")}
          </button>
          <button className="btn btn-primary" onClick={() => choose(true)}>
            {t("Keep my change")}
          </button>
        </div>
      </div>
    </>
  );
}
