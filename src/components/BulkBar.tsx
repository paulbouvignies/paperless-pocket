import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Building2, Combine, FolderOpen, Tag as TagIcon, Trash2, X } from "lucide-react";
import { bulkEdit, type BulkMethod } from "../api";
import { useCorrespondents, useTags, useTypes } from "../hooks";
import { MultiSelect, Spinner, useToast } from "./ui";
import { MergeDialog } from "./MergeDialog";
import { readBefore, refreshDocuments, undoBulk, useUndoToast } from "../undo";
import { t } from "../i18n";

export function BulkBar({ selected, onClear }: { selected: Set<number>; onClear: () => void }) {
  const tags = useTags();
  const corr = useCorrespondents();
  const types = useTypes();
  const qc = useQueryClient();
  const toast = useToast();
  const undoToast = useUndoToast();
  const [busy, setBusy] = useState(false);
  const [merging, setMerging] = useState(false);
  const n = selected.size;

  async function bulk(op: BulkMethod, label: string) {
    setBusy(true);
    try {
      const before = await readBefore([...selected]);
      await bulkEdit([...selected], op);
      undoToast(`${label} (${t("{n} document|{n} documents", { n })})`, () => undoBulk(before, op));
      if (op.method === "delete") onClear();
      // Le traitement est asynchrone côté Paperless : on rafraîchit un peu après.
      setTimeout(() => refreshDocuments(qc), 800);
    } catch (e) {
      toast((e as Error).message, "err");
    } finally {
      setBusy(false);
    }
  }

  const tagOptions = tags.list.map((t) => ({ id: t.id, name: t.name, color: t.color }));
  return (
    <>
    {merging && (
      <MergeDialog
        ids={[...selected]}
        onClose={() => setMerging(false)}
        onDone={() => {
          setMerging(false);
          onClear();
        }}
      />
    )}
    <div className="bulk">
      <span className="bulk-count">
        {busy && <Spinner size={14} />} {t("{n} selected|{n} selected", { n })}
      </span>
      <MultiSelect
        up
        single
        label={t("Add a tag")}
        icon={<TagIcon size={14} />}
        options={tagOptions}
        value={[]}
        onChange={([id]) =>
          id && bulk({ method: "modify_tags", parameters: { add_tags: [id], remove_tags: [] } }, t("Tag “{name}” added", { name: tags.byId.get(id)?.name ?? "" }))
        }
      />
      <MultiSelect
        up
        single
        label={t("Remove a tag")}
        icon={<TagIcon size={14} />}
        options={tagOptions}
        value={[]}
        onChange={([id]) =>
          id && bulk({ method: "modify_tags", parameters: { add_tags: [], remove_tags: [id] } }, t("Tag “{name}” removed", { name: tags.byId.get(id)?.name ?? "" }))
        }
      />
      <MultiSelect
        up
        single
        label={t("Correspondent")}
        icon={<Building2 size={14} />}
        options={corr.list.map((c) => ({ id: c.id, name: c.name }))}
        value={[]}
        onChange={([id]) =>
          id && bulk({ method: "set_correspondent", parameters: { correspondent: id } }, t("Correspondent “{name}” applied", { name: corr.byId.get(id)?.name ?? "" }))
        }
      />
      <MultiSelect
        up
        single
        align="right"
        label={t("Type")}
        icon={<FolderOpen size={14} />}
        options={types.list.map((c) => ({ id: c.id, name: c.name }))}
        value={[]}
        onChange={([id]) =>
          id && bulk({ method: "set_document_type", parameters: { document_type: id } }, t("Type “{name}” applied", { name: types.byId.get(id)?.name ?? "" }))
        }
      />
      {n > 1 && (
        <button className="icon-btn" aria-label={t("Merge")} title={t("Merge")} onClick={() => setMerging(true)}>
          <Combine size={15} />
        </button>
      )}
      <button
        className="icon-btn bulk-del"
        aria-label={t("Move to trash")}
        title={t("Move to trash")}
        onClick={() => bulk({ method: "delete", parameters: {} }, t("Moved to trash"))}
      >
        <Trash2 size={15} />
      </button>
      <button className="icon-btn" aria-label={t("Clear selection")} onClick={onClear}>
        <X size={15} />
      </button>
    </div>
    </>
  );
}
