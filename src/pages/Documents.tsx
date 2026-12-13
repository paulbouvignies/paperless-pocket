import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useSearchParams } from "react-router-dom";
import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowDownUp, Bookmark, BookmarkPlus, Building2, Calendar, CheckSquare, ChevronDown, FolderOpen,
  FolderTree, LayoutGrid, List, Search, Sparkles, Tag as TagIcon, X,
} from "lucide-react";
import { api, documentsUrl, viewParams, type Doc, type Paged, type SavedView } from "../api";
import { useCorrespondents, useSavedViews, useStoragePaths, useTags, useTypes } from "../hooks";
import {
  activeCount, datePresets, FILTER_KEYS, readFilters, TEXT_MODES, toApiParams, toRules, type TextMode,
} from "../filters";
import { DocCard, DocRow } from "../components/DocCard";
import { rememberList } from "../nav";
import { BulkBar } from "../components/BulkBar";
import { MultiSelect, Spinner, usePopover, useToast } from "../components/ui";
import { dateFormat, t, type Key } from "../i18n";
import { setPrefs, usePrefs } from "../prefs";

const SORTS: { value: string; label: Key }[] = [
  { value: "-created", label: "Newest first" },
  { value: "created", label: "Oldest first" },
  { value: "-added", label: "Recently added" },
  { value: "added", label: "First added" },
  { value: "title", label: "Title A → Z" },
  { value: "-title", label: "Title Z → A" },
  { value: "correspondent__name", label: "Correspondent" },
  { value: "-page_count", label: "Most pages" },
  { value: "-num_notes", label: "Most notes" },
];

const REL_MODES: { value: string; label: Key }[] = [
  { value: "in", label: "Include" },
  { value: "none", label: "Exclude" },
];
const TAG_MODES: { value: string; label: Key }[] = [
  { value: "all", label: "All" },
  { value: "any", label: "At least one" },
  { value: "none", label: "Exclude" },
];

/* ---------- Champ de recherche avec mode ---------- */

function SearchField({ value, mode, onChange }: { value: string; mode: TextMode; onChange: (q: string, m: TextMode) => void }) {
  const [text, setText] = useState(value);
  const pop = usePopover();
  useEffect(() => setText(value), [value]);
  useEffect(() => {
    if (text === value) return;
    const t = setTimeout(() => onChange(text, mode), 350);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);
  const current = TEXT_MODES.find((m) => m.value === mode)!;
  return (
    <div className="qfield">
      <div className="pop" ref={pop.ref}>
        <button className="qmode" onClick={() => pop.setOpen(!pop.open)}>
          {t(current.label)} <ChevronDown size={13} />
        </button>
        {pop.open && (
          <div className="pop-panel pop-wide">
            <div className="pop-list">
              {TEXT_MODES.map((m) => (
                <button
                  key={m.value}
                  className={`pop-item pop-item-2 ${m.value === mode ? "pop-active" : ""}`}
                  onClick={() => {
                    onChange(text, m.value);
                    pop.setOpen(false);
                  }}
                >
                  <span>{t(m.label)}</span>
                  <span className="muted small">{t(m.hint)}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
      <Search size={15} className="muted" />
      <input
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && onChange(text, mode)}
        placeholder={mode === "query" ? t('e.g. electricity invoice 2025, "rental contract", -draft') : t("Search…")}
      />
      {text && (
        <button className="icon-btn icon-btn-xs" aria-label={t("Clear search")} onClick={() => onChange("", mode)}>
          <X size={13} />
        </button>
      )}
    </div>
  );
}

/* ---------- Filtre de dates ---------- */

function DateFilter({
  cfrom, cto, afrom, ato, onChange,
}: {
  cfrom: string; cto: string; afrom: string; ato: string;
  onChange: (p: Record<string, string>) => void;
}) {
  const pop = usePopover();
  const [tab, setTab] = useState<"c" | "a">(afrom || ato ? "a" : "c");
  const from = tab === "c" ? cfrom : afrom;
  const to = tab === "c" ? cto : ato;
  const set = (f: string, u: string) => onChange(tab === "c" ? { cfrom: f, cto: u } : { afrom: f, ato: u });
  const active = cfrom || cto || afrom || ato;
  const fmt = (d: string) => dateFormat({ day: "numeric", month: "short", year: "2-digit" }).format(new Date(`${d}T00:00:00`));
  const label = (from: string, to: string) =>
    from && to ? `${fmt(from)} → ${fmt(to)}` : from ? t("since {date}", { date: fmt(from) }) : to ? t("until {date}", { date: fmt(to) }) : "";
  const summary = [cfrom || cto ? label(cfrom, cto) : "", afrom || ato ? t("added {range}", { range: label(afrom, ato) }) : ""].filter(Boolean).join(" · ");
  return (
    <div className="pop" ref={pop.ref}>
      <button className={`chip ${active ? "chip-on" : ""}`} onClick={() => pop.setOpen(!pop.open)}>
        <Calendar size={14} /> <span>{summary || t("Date")}</span>
        {active ? (
          <X size={14} className="chip-clear" onClick={(e) => { e.stopPropagation(); onChange({ cfrom: "", cto: "", afrom: "", ato: "" }); }} />
        ) : (
          <ChevronDown size={14} className="muted" />
        )}
      </button>
      {pop.open && (
        <div className="pop-panel pop-wide">
          <div className="pop-modes">
            <button className={tab === "c" ? "on" : ""} onClick={() => setTab("c")}>{t("Document date")}</button>
            <button className={tab === "a" ? "on" : ""} onClick={() => setTab("a")}>{t("Date added")}</button>
          </div>
          <div className="date-range">
            <label className="field">
              <span>{t("From")}</span>
              <input type="date" value={from} onChange={(e) => set(e.target.value, to)} />
            </label>
            <label className="field">
              <span>{t("To")}</span>
              <input type="date" value={to} onChange={(e) => set(from, e.target.value)} />
            </label>
          </div>
          <div className="pop-list">
            {datePresets().map((p) => (
              <button key={p.label} className={`pop-item ${p.from === from && p.to === to ? "pop-active" : ""}`} onClick={() => set(p.from, p.to)}>
                {p.label}
              </button>
            ))}
            {(from || to) && (
              <button className="pop-item muted" onClick={() => set("", "")}>
                {t("Clear")}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------- Enregistrer comme vue ---------- */

function SaveView({ params, sort, saved }: { params: Record<string, string>; sort: string; saved?: SavedView }) {
  const pop = usePopover();
  const qc = useQueryClient();
  const toast = useToast();
  const [name, setName] = useState("");
  const [sidebar, setSidebar] = useState(true);
  const [dashboard, setDashboard] = useState(false);
  const body = () => {
    const s = sort || params.ordering || "-created";
    return {
      filter_rules: toRules(params),
      sort_field: s.replace(/^-/, ""),
      sort_reverse: s.startsWith("-"),
    };
  };
  async function save(update: boolean) {
    try {
      if (update && saved) {
        await api(`/api/saved_views/${saved.id}/`, { method: "PATCH", body: JSON.stringify(body()) });
        toast(t("View “{name}” updated", { name: saved.name }), "ok");
      } else {
        await api("/api/saved_views/", {
          method: "POST",
          body: JSON.stringify({ name: name.trim(), show_in_sidebar: sidebar, show_on_dashboard: dashboard, ...body() }),
        });
        toast(t("View “{name}” created", { name: name.trim() }), "ok");
        setName("");
      }
      qc.invalidateQueries({ queryKey: ["saved_views"] });
      pop.setOpen(false);
    } catch (e) {
      toast((e as Error).message, "err");
    }
  }
  return (
    <div className="pop" ref={pop.ref}>
      <button className="chip chip-ghost" onClick={() => pop.setOpen(!pop.open)}>
        <BookmarkPlus size={14} /> <span className="hide-sm">{t("Save")}</span>
      </button>
      {pop.open && (
        <form
          className="pop-panel pop-right pop-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (name.trim()) save(false);
          }}
        >
          {saved && (
            <>
              <button type="button" className="btn btn-block" onClick={() => save(true)}>
                {t("Update “{name}”", { name: saved.name })}
              </button>
              <div className="sep">{t("or new view")}</div>
            </>
          )}
          <label className="field">
            <span>{t("View name")}</span>
            <input autoFocus={!saved} value={name} onChange={(e) => setName(e.target.value)} placeholder={t("e.g. Invoices 2025")} />
          </label>
          <label className="check-row">
            <input type="checkbox" checked={sidebar} onChange={(e) => setSidebar(e.target.checked)} /> {t("In the sidebar")}
          </label>
          <label className="check-row">
            <input type="checkbox" checked={dashboard} onChange={(e) => setDashboard(e.target.checked)} /> {t("On the home page")}
          </label>
          <button className="btn btn-primary btn-block" disabled={!name.trim()}>
            {t("Create view")}
          </button>
        </form>
      )}
    </div>
  );
}

/* ---------- Page ---------- */

export function Documents() {
  const [params, setParams] = useSearchParams();
  const tags = useTags();
  const corr = useCorrespondents();
  const types = useTypes();
  const paths = useStoragePaths();
  const views = useSavedViews();
  const prefs = usePrefs();
  const view = params.get("view") ?? prefs.docsView;
  const saved = params.get("sv") ? views.byId.get(Number(params.get("sv"))) : undefined;
  const waitingView = !!params.get("sv") && !saved;

  const f = readFilters(params);
  const apiParams = useMemo(
    () => ({ ...(saved ? viewParams(saved) : {}), ...toApiParams(f) }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [params.toString(), saved],
  );

  const setMany = (values: Record<string, string | number[] | null>) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(values)) {
      const v = Array.isArray(value) ? value.join(",") : value;
      if (v) next.set(key, v);
      else next.delete(key);
    }
    setParams(next, { replace: true });
  };
  const set = (key: string, value: string | number[] | null) => setMany({ [key]: value });

  const q = useInfiniteQuery({
    queryKey: ["docs", apiParams],
    queryFn: ({ pageParam }) => api<Paged<Doc>>(documentsUrl(apiParams, pageParam)),
    initialPageParam: 1,
    getNextPageParam: (last, all) => (last.next ? all.length + 1 : undefined),
    enabled: !waitingView,
  });
  const docs = useMemo(() => q.data?.pages.flatMap((p) => p.results) ?? [], [q.data]);
  const count = q.data?.pages[0]?.count;
  const loc = useLocation();
  useEffect(() => {
    if (docs.length) rememberList(docs.map((d) => d.id), loc.pathname + loc.search);
  }, [docs, loc.pathname, loc.search]);

  const moreDoc = useQuery({
    queryKey: ["doc", f.more],
    queryFn: () => api<Doc>(`/api/documents/${f.more}/`),
    enabled: !!f.more,
  });

  const sentinel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = sentinel.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([e]) => e.isIntersecting && q.hasNextPage && !q.isFetchingNextPage && q.fetchNextPage(),
      { rootMargin: "600px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [q]);

  /* Sélection */
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const lastIndex = useRef<number | null>(null);
  const filterKey = JSON.stringify(apiParams);
  useEffect(() => setSelected(new Set()), [filterKey]);
  const select = (index: number, shift: boolean) => {
    const next = new Set(selected);
    const id = docs[index].id;
    if (shift && lastIndex.current !== null) {
      const [a, b] = [Math.min(lastIndex.current, index), Math.max(lastIndex.current, index)];
      docs.slice(a, b + 1).forEach((d) => next.add(d.id));
    } else if (next.has(id)) next.delete(id);
    else next.add(id);
    lastIndex.current = index;
    setSelected(next);
  };

  const sortPop = usePopover();
  const relevance = !!apiParams.query || !!apiParams.more_like_id;
  const currentSort = f.sort || apiParams.ordering || "-created";
  const nActive = activeCount(f);

  const title = f.more
    ? t("Similar to “{title}”", { title: moreDoc.data?.title ?? "…" })
    : saved
      ? saved.name
      : f.q && f.qm === "query"
        ? t("“{text}”", { text: f.q })
        : nActive === 1 && f.tags.length === 1 && f.tm === "all"
          ? tags.byId.get(f.tags[0])?.name ?? t("Documents")
          : nActive === 1 && f.correspondent.length === 1 && f.cm === "in"
            ? corr.byId.get(f.correspondent[0])?.name ?? t("Documents")
            : t("Documents");

  const setView = (v: "grid" | "list") => {
    setPrefs({ docsView: v });
    set("view", v);
  };

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>{title}</h1>
          <p className="muted">
            {count === undefined ? t("Loading…") : t("{n} document|{n} documents", { n: count })}
            {relevance && count ? ` · ${t("sorted by relevance")}` : ""}
          </p>
        </div>
        <div className="head-actions">
          <button
            className="btn btn-ghost"
            onClick={() => setSelected(selected.size === docs.length ? new Set() : new Set(docs.map((d) => d.id)))}
          >
            <CheckSquare size={16} />
            <span className="hide-sm">
              {selected.size && selected.size === docs.length ? t("Deselect all") : t("Select all")}
            </span>
          </button>
          <div className="seg">
            <button className={view === "grid" ? "on" : ""} onClick={() => setView("grid")} aria-label={t("Grid")}>
              <LayoutGrid size={16} />
            </button>
            <button className={view === "list" ? "on" : ""} onClick={() => setView("list")} aria-label={t("List")}>
              <List size={16} />
            </button>
          </div>
        </div>
      </div>

      <SearchField value={f.q} mode={f.qm} onChange={(text, m) => setMany({ q: text, qm: m === "query" ? null : m })} />

      <div className="filters">
        {saved && (
          <span className="chip chip-on">
            <Bookmark size={14} /> {saved.name}
            <X size={14} className="chip-clear" onClick={() => set("sv", null)} />
          </span>
        )}
        {f.more && (
          <span className="chip chip-on">
            <Sparkles size={14} /> {t("Similar")}
            <X size={14} className="chip-clear" onClick={() => set("more", null)} />
          </span>
        )}
        <MultiSelect
          label={t("Tags")}
          icon={<TagIcon size={14} />}
          noneLabel={t("No tag")}
          modes={TAG_MODES}
          mode={f.tm}
          onMode={(m) => set("tm", m === "all" ? null : m)}
          chipPrefix={f.tm === "none" ? t("Except") : f.tm === "any" ? t("Any of") : undefined}
          options={tags.list.map((t) => ({ id: t.id, name: t.name, color: t.color, count: t.document_count }))}
          value={f.tags}
          onChange={(v) => set("tags", v)}
        />
        <MultiSelect
          label={t("Correspondent")}
          icon={<Building2 size={14} />}
          noneLabel={t("No correspondent")}
          modes={REL_MODES}
          mode={f.cm}
          onMode={(m) => set("cm", m === "in" ? null : m)}
          chipPrefix={f.cm === "none" ? t("Except") : undefined}
          options={corr.list.map((c) => ({ id: c.id, name: c.name, count: c.document_count }))}
          value={f.correspondent}
          onChange={(v) => set("correspondent", v)}
        />
        <MultiSelect
          label={t("Type")}
          icon={<FolderOpen size={14} />}
          noneLabel={t("No type")}
          modes={REL_MODES}
          mode={f.ym}
          onMode={(m) => set("ym", m === "in" ? null : m)}
          chipPrefix={f.ym === "none" ? t("Except") : undefined}
          options={types.list.map((c) => ({ id: c.id, name: c.name, count: c.document_count }))}
          value={f.type}
          onChange={(v) => set("type", v)}
        />
        {paths.list.length > 0 && (
          <MultiSelect
            label={t("Path")}
            icon={<FolderTree size={14} />}
            noneLabel={t("No path")}
            modes={REL_MODES}
            mode={f.pm}
            onMode={(m) => set("pm", m === "in" ? null : m)}
            chipPrefix={f.pm === "none" ? t("Except") : undefined}
            options={paths.list.map((c) => ({ id: c.id, name: c.name, count: c.document_count }))}
            value={f.path}
            onChange={(v) => set("path", v)}
          />
        )}
        <DateFilter cfrom={f.cfrom} cto={f.cto} afrom={f.afrom} ato={f.ato} onChange={setMany} />
        {(nActive > 0 || saved) && (
          <button
            className="chip chip-ghost"
            onClick={() => setMany(Object.fromEntries([...FILTER_KEYS, "sv"].map((k) => [k, null])))}
          >
            <X size={14} /> {t("Clear")}
          </button>
        )}
        <div className="spacer" />
        {(nActive > 0 || saved) && <SaveView params={apiParams} sort={f.sort} saved={saved} />}
        {!relevance && (
          <div className="pop" ref={sortPop.ref}>
            <button className="chip chip-ghost" onClick={() => sortPop.setOpen(!sortPop.open)}>
              <ArrowDownUp size={14} />
              {t(SORTS.find((s) => s.value === currentSort)?.label ?? "Sort")}
            </button>
            {sortPop.open && (
              <div className="pop-panel pop-right">
                <div className="pop-list">
                  {SORTS.map((s) => (
                    <button
                      key={s.value}
                      className={`pop-item ${s.value === currentSort ? "pop-active" : ""}`}
                      onClick={() => {
                        set("sort", s.value === "-created" && !saved ? null : s.value);
                        sortPop.setOpen(false);
                      }}
                    >
                      {t(s.label)}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {q.isLoading || waitingView ? (
        <div className="center-pad">
          <Spinner size={24} />
        </div>
      ) : q.isError ? (
        <div className="empty">{t("Error: {message}", { message: (q.error as Error).message })}</div>
      ) : docs.length === 0 ? (
        <div className="empty">
          <FolderOpen size={32} />
          <div>{t("No matching document.")}</div>
          {f.q && f.qm !== "query" && (
            <button className="btn btn-sm" onClick={() => set("qm", null)}>
              {t("Try full text")}
            </button>
          )}
        </div>
      ) : view === "list" ? (
        <div className="rows">
          <div className="row row-head">
            <span />
            <span>{t("Title")}</span>
            <span>{t("Correspondent")}</span>
            <span>{t("Type")}</span>
            <span className="row-date">{t("Date")}</span>
          </div>
          {docs.map((d, i) => (
            <DocRow key={d.id} doc={d} selected={selected.has(d.id)} selecting={selected.size > 0} onSelect={(sh) => select(i, sh)} />
          ))}
        </div>
      ) : (
        <div className="grid">
          {docs.map((d, i) => (
            <DocCard key={d.id} doc={d} selected={selected.has(d.id)} selecting={selected.size > 0} onSelect={(sh) => select(i, sh)} />
          ))}
        </div>
      )}
      <div ref={sentinel} className="center-pad">
        {q.isFetchingNextPage && <Spinner />}
      </div>

      {selected.size > 0 && <BulkBar selected={selected} onClear={() => setSelected(new Set())} />}
    </div>
  );
}
