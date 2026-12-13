import { Link } from "react-router-dom";
import { Check, MessageSquare } from "lucide-react";
import type { Doc } from "../api";
import { formatDate, useCorrespondents, useTags, useTypes } from "../hooks";
import { TagPill, Thumb } from "./ui";
import { t } from "../i18n";

// Le texte OCR est échappé ; seules les balises de surlignage de Paperless deviennent des <mark>.
function safeHighlights(h: string) {
  const esc = h.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return esc.replace(/&lt;span class="match"&gt;/g, "<mark>").replace(/&lt;\/span&gt;/g, "</mark>");
}

interface Selectable {
  selected?: boolean;
  selecting?: boolean;
  onSelect?: (shift: boolean) => void;
}

function SelectBox({ selected, onSelect }: Selectable) {
  if (!onSelect) return null;
  return (
    <button
      className={`select-box ${selected ? "select-on" : ""}`}
      aria-label={selected ? t("Deselect") : t("Select")}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onSelect(e.shiftKey);
      }}
    >
      {selected && <Check size={12} strokeWidth={3} />}
    </button>
  );
}

function clickHandler({ selecting, onSelect }: Selectable) {
  return (e: React.MouseEvent) => {
    if (selecting && onSelect) {
      e.preventDefault();
      onSelect(e.shiftKey);
    }
  };
}

export function DocCard({ doc, ...sel }: { doc: Doc } & Selectable) {
  const tags = useTags();
  const corr = useCorrespondents();
  const types = useTypes();
  const c = doc.correspondent ? corr.byId.get(doc.correspondent)?.name : null;
  const t = doc.document_type ? types.byId.get(doc.document_type)?.name : null;
  return (
    <Link
      to={`/documents/${doc.id}`}
      className={`card ${sel.selected ? "card-selected" : ""} ${sel.selecting ? "selecting" : ""}`}
      onClick={clickHandler(sel)}
    >
      <SelectBox {...sel} />
      <Thumb id={doc.id} />
      <div className="card-body">
        <div className="card-meta">
          {t && <span>{t}</span>}
          <span>{formatDate(doc.created)}</span>
        </div>
        <div className="card-title">{doc.title}</div>
        {c && <div className="card-sub">{c}</div>}
        {doc.__search_hit__?.highlights && (
          <div className="card-hl" dangerouslySetInnerHTML={{ __html: safeHighlights(doc.__search_hit__.highlights) }} />
        )}
        <div className="card-tags">
          {doc.tags.slice(0, 3).map((id) => {
            const tag = tags.byId.get(id);
            return tag ? <TagPill key={id} tag={tag} /> : null;
          })}
          {doc.tags.length > 3 && <span className="muted small">+{doc.tags.length - 3}</span>}
          {doc.notes.length > 0 && (
            <span className="card-notes">
              <MessageSquare size={12} />
              {doc.notes.length}
            </span>
          )}
        </div>
      </div>
    </Link>
  );
}

export function DocRow({ doc, ...sel }: { doc: Doc } & Selectable) {
  const tags = useTags();
  const corr = useCorrespondents();
  const types = useTypes();
  return (
    <Link
      to={`/documents/${doc.id}`}
      className={`row ${sel.selected ? "row-selected" : ""} ${sel.selecting ? "selecting" : ""}`}
      onClick={clickHandler(sel)}
    >
      <div className="row-thumb">
        <SelectBox {...sel} />
        <Thumb id={doc.id} className="thumb-sm" />
      </div>
      <div className="row-title">
        <div className="card-title">{doc.title}</div>
        <div className="row-tags">
          {doc.tags.map((id) => {
            const tag = tags.byId.get(id);
            return tag ? <TagPill key={id} tag={tag} /> : null;
          })}
        </div>
      </div>
      <div className="row-cell">{doc.correspondent ? corr.byId.get(doc.correspondent)?.name : "—"}</div>
      <div className="row-cell">{doc.document_type ? types.byId.get(doc.document_type)?.name : "—"}</div>
      <div className="row-cell row-date">{formatDate(doc.created)}</div>
    </Link>
  );
}
