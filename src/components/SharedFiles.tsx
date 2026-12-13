import { useEffect, useState } from "react";
import { FileText, Upload } from "lucide-react";
import { clearShared, readShared } from "../shared";
import { t } from "../i18n";
import { useOffline } from "./Offline";
import { Spinner } from "./ui";

/** Asks before sending: any website could post files to the share address. */
export function SharedFiles({ onUpload }: { onUpload: (files: File[]) => Promise<void> }) {
  const offline = useOffline();
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    readShared().then(setFiles, () => {});
  }, []);
  if (!files.length) return null;
  const close = async () => {
    await clearShared().catch(() => {});
    setFiles([]);
  };
  const send = async () => {
    setBusy(true);
    await onUpload(files); // reports its own errors
    await close();
    setBusy(false);
  };
  return (
    <>
      <div className="backdrop" />
      <div className="dialog" role="dialog" aria-label={t("Shared files")}>
        <div>
          <h2>{t("Import these files?")}</h2>
          <div className="muted small">{t("They were shared from another app.")}</div>
        </div>
        <ul className="shared-list">
          {files.map((f, i) => (
            <li key={i}>
              <FileText size={16} /> <span className="ellipsis">{f.name}</span>
            </li>
          ))}
        </ul>
        <div className="dialog-actions">
          <button className="btn" disabled={busy} onClick={close}>
            {t("Cancel")}
          </button>
          <button className="btn btn-primary" disabled={busy || offline} onClick={send}>
            {busy ? <Spinner size={15} /> : <Upload size={15} />} {offline ? t("Offline") : t("Import")}
          </button>
        </div>
      </div>
    </>
  );
}
