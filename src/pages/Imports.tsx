import { useMutation, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, CheckCircle2, FileUp, X } from "lucide-react";
import { Link } from "react-router-dom";
import { api, type Task } from "../api";
import { useOffline } from "../components/Offline";
import { Spinner, useToast } from "../components/ui";
import { useImports } from "../hooks";
import { dateFormat, t } from "../i18n";

const MAX_DONE = 100;

const when = (iso: string | null) =>
  iso ? dateFormat({ day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(iso)) : "";

/** Paperless repeats the file name in front of the reason. */
function reason(task: Task) {
  if (task.status === "FAILURE" && task.related_document) return t("Already in Paperless: this file was imported before.");
  const text = task.result?.trim() || t("Unknown error");
  const prefix = `${task.task_file_name}: `;
  return task.task_file_name && text.startsWith(prefix) ? text.slice(prefix.length) : text;
}

export function Imports() {
  const offline = useOffline();
  const toast = useToast();
  const qc = useQueryClient();
  const { active, failed, done, ...q } = useImports(true);
  const finished = [...failed, ...done];

  const dismiss = useMutation({
    mutationFn: (tasks: number[]) => api("/api/tasks/acknowledge/", { method: "POST", body: JSON.stringify({ tasks }) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["tasks"] }),
    onError: (e) => toast((e as Error).message, "err"),
  });

  const row = (task: Task, kind: "active" | "failed" | "done") => (
    <div key={task.id} className="imp-row">
      <span className={`imp-icon ${kind === "failed" ? "imp-err" : kind === "done" ? "imp-ok" : ""}`}>
        {kind === "active" ? <Spinner size={16} /> : kind === "failed" ? <AlertCircle size={18} /> : <CheckCircle2 size={18} />}
      </span>
      <div className="imp-info">
        <div className="imp-name">{task.task_file_name || t("Unnamed file")}</div>
        <div className="muted small">
          {kind === "active" ? (task.status === "PENDING" ? t("Waiting") : t("Processing…")) : when(task.date_done ?? task.date_created)}
          {kind === "failed" && ` · ${reason(task)}`}
        </div>
      </div>
      {task.related_document && kind !== "active" && (
        <Link to={`/documents/${task.related_document}`} className="link">
          {t("View document")}
        </Link>
      )}
      {kind !== "active" && (
        <button
          className="icon-btn"
          disabled={dismiss.isPending}
          onClick={() => dismiss.mutate([task.id])}
          aria-label={t("Remove from list")}
          title={t("Remove from list")}
        >
          <X size={15} />
        </button>
      )}
    </div>
  );

  return (
    <div className="page page-narrow">
      <div className="page-head">
        <div>
          <h1>{t("Imports")}</h1>
          <p className="muted">{t("Files sent from this app, by email or from the import folder.")}</p>
        </div>
        {finished.length > 0 && !offline && (
          <button className="btn" disabled={dismiss.isPending} onClick={() => dismiss.mutate(finished.map((x) => x.id))}>
            {t("Clear list")}
          </button>
        )}
      </div>

      {offline ? (
        <div className="empty">{t("Offline: import tracking is not available.")}</div>
      ) : q.isLoading ? (
        <div className="center-pad">
          <Spinner size={24} />
        </div>
      ) : q.isError ? (
        <div className="empty">{t("Error: {message}", { message: (q.error as Error).message })}</div>
      ) : active.length + finished.length === 0 ? (
        <div className="empty">
          <FileUp size={32} />
          <div>{t("No recent imports.")}</div>
        </div>
      ) : (
        <>
          {active.length > 0 && (
            <section className="set-group">
              <h2>{t("In progress")}</h2>
              <div className="rows">{active.map((x) => row(x, "active"))}</div>
            </section>
          )}
          {failed.length > 0 && (
            <section className="set-group">
              <h2>{t("Not imported")}</h2>
              <div className="rows">{failed.map((x) => row(x, "failed"))}</div>
            </section>
          )}
          {done.length > 0 && (
            <section className="set-group">
              <h2>{t("Imported")}</h2>
              <div className="rows">{done.slice(0, MAX_DONE).map((x) => row(x, "done"))}</div>
              {done.length > MAX_DONE && <p className="muted small">{t("Showing the latest {n} files.", { n: MAX_DONE })}</p>}
            </section>
          )}
        </>
      )}
    </div>
  );
}
