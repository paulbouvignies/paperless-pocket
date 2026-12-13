import { useSyncExternalStore } from "react";
import { CloudOff, HardDriveDownload, RefreshCw, Trash2 } from "lucide-react";
import { connectivity } from "../api";
import { outbox } from "../offline/outbox";
import { runSync, syncStore, wipeOffline } from "../offline/sync";
import { usePopover } from "./ui";
import { usePrefs } from "../prefs";
import { dateFormat, locale, t } from "../i18n";

export const useOffline = () => useSyncExternalStore(connectivity.subscribe, connectivity.get);
export const useSync = () => useSyncExternalStore(syncStore.subscribe, syncStore.get);

export function ago(iso: string | null) {
  if (!iso) return t("never");
  const s = (new Date(iso).getTime() - Date.now()) / 1000;
  if (s > -60) return t("just now");
  const rel = new Intl.RelativeTimeFormat(locale(), { numeric: "auto" });
  if (s > -3600) return rel.format(Math.round(s / 60), "minute");
  if (s > -86400) return rel.format(Math.round(s / 3600), "hour");
  return rel.format(Math.round(s / 86400), "day");
}
const mb = (b: number) =>
  t("{n} MB", { n: (b / 1024 / 1024).toLocaleString(locale(), { maximumFractionDigits: b > 100 * 1024 * 1024 ? 0 : 1 }) });

/** Bandeau affiché quand le serveur est injoignable. */
export function OfflineBanner() {
  const offline = useOffline();
  const sync = useSync();
  const { offline: copy } = usePrefs();
  const pending = useSyncExternalStore(outbox.subscribe, outbox.get).length;
  if (!offline) return null;
  return (
    <div className="offline-banner">
      <CloudOff size={15} />
      <span>
        {copy ? t("Offline") : t("Offline · read-only")}
        {sync.lastSync ? ` · ${t("copy from {date}", { date: dateFormat({ dateStyle: "short", timeStyle: "short" }).format(new Date(sync.lastSync)) })}` : ` · ${t("no local copy")}`}
        {pending > 0 && ` · ${t("{n} change to send|{n} changes to send", { n: pending })}`}
      </span>
    </div>
  );
}

/** État de la copie hors ligne, en bas de la barre latérale. */
export function OfflineCard() {
  const sync = useSync();
  const offline = useOffline();
  const pop = usePopover();
  const enabled = usePrefs().offline;
  if (!enabled) return null; // désactivée dans les paramètres
  const pct = sync.total ? Math.round((sync.done / sync.total) * 100) : 0;
  return (
    <div className="pop" ref={pop.ref}>
      <button className="offline-card" onClick={() => pop.setOpen(!pop.open)}>
        {offline ? <CloudOff size={15} /> : <HardDriveDownload size={15} />}
        <span className="ellipsis">
          {sync.running
            ? `${sync.phase}${sync.total ? ` · ${pct} %` : "…"}`
            : offline
              ? t("Offline")
              : sync.failed
                ? t("Offline copy incomplete")
                : sync.lastSync
                ? t("Offline copy ready · {when}", { when: ago(sync.lastSync) })
                : t("Offline copy…")}
        </span>
        {sync.running && <span className="offline-progress" style={{ width: `${pct}%` }} />}
      </button>
      {pop.open && (
        <div className="pop-panel pop-up pop-form">
          <h3>{t("Offline copy")}</h3>
          <div className="small muted">
            {t("All documents (text, thumbnails, PDFs) are kept on this device so you can read them without a network. Changes to titles, dates and tags are sent when you are back online.")}
          </div>
          <dl className="kv">
            <dt>{t("Documents")}</dt>
            <dd>{sync.docCount || "—"}</dd>
            <dt>{t("Space used")}</dt>
            <dd>{sync.bytes ? mb(sync.bytes) : "—"}</dd>
            <dt>{t("Last sync")}</dt>
            <dd>{ago(sync.lastSync)}</dd>
          </dl>
          {sync.failed > 0 && !sync.running && (
            <div className="error small">
              {t("{n} file could not be saved on this device.|{n} files could not be saved on this device.", { n: sync.failed })}
            </div>
          )}
          {sync.error && <div className="error small">{t("Error: {message}", { message: sync.error })}</div>}
          <button className="btn btn-block" disabled={sync.running || offline} onClick={() => runSync()}>
            <RefreshCw size={15} className={sync.running ? "spin" : ""} /> {sync.running ? `${sync.phase}…` : t("Sync now")}
          </button>
          <button
            className="btn btn-block btn-danger"
            disabled={sync.running}
            onClick={() => confirm(t("Delete the offline copy from this device? It will be downloaded again at the next sync.")) && wipeOffline()}
          >
            <Trash2 size={15} /> {t("Delete from this device")}
          </button>
        </div>
      )}
    </div>
  );
}
