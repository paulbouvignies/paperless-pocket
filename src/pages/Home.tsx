import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Building2, FileText, Inbox, Tag } from "lucide-react";
import { api, documentsUrl, viewParams, type Doc, type Paged, type SavedView } from "../api";
import { useCorrespondents, useSavedViews, useStats, useTags } from "../hooks";
import { DocCard } from "../components/DocCard";
import { Spinner } from "../components/ui";
import { dateFormat, t } from "../i18n";
import { usePrefs, type HomeSection } from "../prefs";

function greeting() {
  const h = new Date().getHours();
  return h < 6 ? t("Good night") : h < 18 ? t("Hello") : t("Good evening");
}

function Shelf({ title, link, docs, loading }: { title: string; link: string; docs?: Doc[]; loading: boolean }) {
  return (
    <section className="shelf">
      <div className="shelf-head">
        <h2>{title}</h2>
        <Link to={link} className="link">
          {t("See all")} <ArrowRight size={14} />
        </Link>
      </div>
      {loading ? (
        <div className="center-pad">
          <Spinner />
        </div>
      ) : docs?.length ? (
        <div className="grid">
          {docs.map((d) => (
            <DocCard key={d.id} doc={d} />
          ))}
        </div>
      ) : (
        <div className="empty empty-sm">{t("Nothing here yet.")}</div>
      )}
    </section>
  );
}

function ViewShelf({ view }: { view: SavedView }) {
  const q = useQuery({
    queryKey: ["docs", "view", view.id, view.filter_rules],
    queryFn: () => api<Paged<Doc>>(documentsUrl(viewParams(view), 1, 6)),
  });
  return <Shelf title={view.name} link={`/documents?sv=${view.id}`} docs={q.data?.results} loading={q.isLoading} />;
}

export function Home() {
  const views = useSavedViews();
  const stats = useStats();
  const tags = useTags();
  const corr = useCorrespondents();
  const inboxTag = tags.list.find((t) => t.is_inbox_tag);

  const recent = useQuery({
    queryKey: ["docs", "recent"],
    queryFn: () => api<Paged<Doc>>(documentsUrl({ ordering: "-added" }, 1, 6)),
  });
  const inbox = useQuery({
    queryKey: ["docs", "inbox", inboxTag?.id],
    queryFn: () => api<Paged<Doc>>(documentsUrl({ tags__id__all: String(inboxTag!.id), ordering: "-added" }, 1, 6)),
    enabled: !!inboxTag,
  });

  const { homeHidden } = usePrefs();
  const show = (section: HomeSection) => !homeHidden.includes(section);

  const s = stats.data;
  const tiles = [
    { label: t("Documents"), value: s?.documents_total, icon: FileText, to: "/documents" },
    { label: t("Inbox"), value: s?.documents_inbox ?? 0, icon: Inbox, to: inboxTag ? `/documents?tags=${inboxTag.id}` : "/documents" },
    { label: t("Correspondents"), value: s?.correspondent_count, icon: Building2, to: "/documents" },
    { label: t("Tags"), value: s?.tag_count, icon: Tag, to: "/documents" },
  ];

  const topCorr = [...corr.list].sort((a, b) => b.document_count - a.document_count).slice(0, 8);

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>{greeting()}</h1>
          <p className="muted">
            {dateFormat({ weekday: "long", day: "numeric", month: "long" }).format(new Date())}
          </p>
        </div>
      </div>

      {show("figures") && <div className="tiles">
        {tiles.map((t) => (
          <Link key={t.label} to={t.to} className="tile">
            <t.icon size={18} className="tile-icon" />
            <div className="tile-value">{t.value ?? "—"}</div>
            <div className="tile-label">{t.label}</div>
          </Link>
        ))}
      </div>}

      {show("inbox") && inboxTag && !!inbox.data?.count && (
        <Shelf title={t("Inbox")} link={`/documents?tags=${inboxTag.id}`} docs={inbox.data?.results} loading={inbox.isLoading} />
      )}
      {show("views") && views.list
        .filter((v) => v.show_on_dashboard)
        .map((v) => (
          <ViewShelf key={v.id} view={v} />
        ))}
      {show("recent") && <Shelf title={t("Recently added")} link="/documents?sort=-added" docs={recent.data?.results} loading={recent.isLoading} />}

      {show("correspondents") && <section className="shelf">
        <div className="shelf-head">
          <h2>{t("Top correspondents")}</h2>
        </div>
        <div className="corr-grid">
          {topCorr.map((c) => (
            <Link key={c.id} to={`/documents?correspondent=${c.id}`} className="corr">
              <span className="avatar avatar-lg">{c.name.slice(0, 1)}</span>
              <div>
                <div className="corr-name">{c.name}</div>
                <div className="muted small">
                  {t("{n} document|{n} documents", { n: c.document_count })}
                </div>
              </div>
            </Link>
          ))}
        </div>
      </section>}
    </div>
  );
}
