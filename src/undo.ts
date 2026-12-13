import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { api, bulkEdit, type BulkMethod, type Doc, type Paged } from "./api";
import { useToast } from "./components/ui";
import { t } from "./i18n";

/** Reloads everything that shows documents or counts them. */
export function refreshDocuments(qc: QueryClient) {
  for (const key of ["docs", "doc", "tags", "correspondents", "types", "stats", "trash"]) qc.invalidateQueries({ queryKey: [key] });
}

export const restoreFromTrash = (documents: number[]) =>
  api("/api/trash/", { method: "POST", body: JSON.stringify({ action: "restore", documents }) });

/** Success message with an "Undo" button. */
export function useUndoToast() {
  const toast = useToast();
  const qc = useQueryClient();
  return (text: string, undo: () => Promise<unknown>) =>
    toast(text, "ok", {
      label: t("Undo"),
      run: async () => {
        try {
          await undo();
          toast(t("Undone"), "ok");
        } catch (e) {
          toast(t("Could not undo: {message}", { message: (e as Error).message }), "err");
        }
        refreshDocuments(qc);
      },
    });
}

type Before = Pick<Doc, "id" | "tags" | "correspondent" | "document_type">;

/** State of the documents before a bulk change, needed to put it back. */
export async function readBefore(ids: number[]): Promise<Before[]> {
  const out: Before[] = [];
  for (let i = 0; i < ids.length; i += 100) {
    const batch = ids.slice(i, i + 100);
    const page = await api<Paged<Before>>(`/api/documents/?id__in=${batch.join(",")}&page_size=100&fields=id,tags,correspondent,document_type`);
    out.push(...page.results);
  }
  return out;
}

/** Puts back only what the change really modified. */
export async function undoBulk(before: Before[], op: BulkMethod) {
  const run = (ids: number[], undo: BulkMethod) => (ids.length ? bulkEdit(ids, undo) : undefined);
  const ids = (keep: (d: Before) => boolean) => before.filter(keep).map((d) => d.id);
  switch (op.method) {
    case "delete":
      return restoreFromTrash(before.map((d) => d.id));
    case "modify_tags":
      for (const tag of op.parameters.add_tags)
        await run(ids((d) => !d.tags.includes(tag)), { method: "modify_tags", parameters: { add_tags: [], remove_tags: [tag] } });
      for (const tag of op.parameters.remove_tags)
        await run(ids((d) => d.tags.includes(tag)), { method: "modify_tags", parameters: { add_tags: [tag], remove_tags: [] } });
      return;
    case "set_correspondent":
      for (const correspondent of new Set(before.map((d) => d.correspondent)))
        await run(ids((d) => d.correspondent === correspondent), { method: "set_correspondent", parameters: { correspondent } });
      return;
    case "set_document_type":
      for (const document_type of new Set(before.map((d) => d.document_type)))
        await run(ids((d) => d.document_type === document_type), { method: "set_document_type", parameters: { document_type } });
  }
}
