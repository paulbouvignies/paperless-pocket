import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import { Link, NavLink, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Bookmark, Building2, Camera, ChevronRight, Menu, ScanLine, FileText, FileUp, FolderOpen, FolderTree, Home, Inbox, LogOut, Monitor, Moon, Search, Settings, Settings2, Sun, Tag, Trash2, Upload } from "lucide-react";
import { api, documentsUrl, uploadDocument, type Doc, type Paged, type SearchResult, type Task } from "../api";
import { formatDate, useCorrespondents, useDebounced, useImports, useSavedViews, useStats, useTags } from "../hooks";
import { Spinner, useToast } from "./ui";
import { Outbox, signOut } from "./Outbox";
import { SharedFiles } from "./SharedFiles";
import { OfflineBanner, OfflineCard } from "./Offline";
import { refreshDocuments } from "../undo";
import { t } from "../i18n";
import { appName } from "../appName";
import { Logo } from "./Logo";
import { setPrefs, usePrefs, type Theme } from "../prefs";

// Scanner multipage (et pdf-lib) chargé seulement à l'ouverture.
const Scanner = lazy(() => import("./Scanner").then((m) => ({ default: m.Scanner })));

/* ---------- Upload avec suivi de la tâche de consommation ---------- */

export function useUpload() {
  const toast = useToast();
  const qc = useQueryClient();
  return async (files: FileList | File[], title?: string) => {
    for (const file of Array.from(files)) {
      try {
        const taskId = await uploadDocument(file, title);
        toast(t("“{name}” sent, processing…", { name: file.name }), "info");
        pollTask(taskId, file.name);
        qc.invalidateQueries({ queryKey: ["tasks"] });
      } catch (e) {
        toast(t("Could not send “{name}”: {message}", { name: file.name, message: (e as Error).message }), "err");
      }
    }
  };
  function pollTask(taskId: string, name: string, tries = 0) {
    setTimeout(async () => {
      try {
        const [task] = await api<Task[]>(`/api/tasks/?task_id=${encodeURIComponent(taskId)}`);
        if (task?.status === "SUCCESS") {
          toast(t("“{name}” added", { name }), "ok");
          qc.invalidateQueries({ queryKey: ["docs"] });
          qc.invalidateQueries({ queryKey: ["stats"] });
          qc.invalidateQueries({ queryKey: ["tasks"] });
        } else if (task?.status === "FAILURE") {
          toast(t("“{name}”: {message}", { name, message: task.result ?? t("failed") }), "err");
          qc.invalidateQueries({ queryKey: ["tasks"] });
        } else if (tries < 60) pollTask(taskId, name, tries + 1);
      } catch {
        /* on abandonne le suivi silencieusement */
      }
    }, 2000);
  }
}

/* ---------- Recherche globale (suggestions en direct) ---------- */

type Hit = { key: string; to: string; label: string; sub?: string; icon: typeof FileText; color?: string };

function SearchBox() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const loc = useLocation();
  const [q, setQ] = useState(params.get("q") ?? "");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const ref = useRef<HTMLInputElement>(null);
  const box = useRef<HTMLFormElement>(null);
  const corr = useCorrespondents();
  const term = useDebounced(q.trim(), 200);

  useEffect(() => {
    if (loc.pathname === "/documents") setQ(params.get("q") ?? "");
  }, [params, loc.pathname]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "k") {
        e.preventDefault();
        ref.current?.focus();
        ref.current?.select();
      }
    };
    const onDown = (e: MouseEvent) => box.current && !box.current.contains(e.target as Node) && setOpen(false);
    window.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onDown);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onDown);
    };
  }, []);

  const res = useQuery({
    queryKey: ["global-search", term],
    queryFn: async () => {
      const [found, docs] = await Promise.all([
        api<SearchResult>(`/api/search/?query=${encodeURIComponent(term)}`),
        // This address compares whole words only: complete it with the beginnings of words.
        api<Paged<Doc>>(documentsUrl({ query: term }, 1, 5)).catch(() => null),
      ]);
      const seen = new Set(found.documents.map((d) => d.id));
      const more = (docs?.results ?? []).filter((d) => !seen.has(d.id));
      return { ...found, documents: [...found.documents, ...more].slice(0, 5) };
    },
    enabled: term.length >= 3,
    staleTime: 30_000,
  });

  const hits: Hit[] = [];
  if (res.data && term.length >= 3) {
    const r = res.data;
    r.documents.forEach((d) =>
      hits.push({
        key: `d${d.id}`, to: `/documents/${d.id}`, label: d.title, icon: FileText,
        sub: [d.correspondent ? corr.byId.get(d.correspondent)?.name : null, formatDate(d.created)].filter(Boolean).join(" · "),
      }),
    );
    r.saved_views.forEach((v) => hits.push({ key: `v${v.id}`, to: `/documents?sv=${v.id}`, label: v.name, sub: t("View"), icon: Bookmark }));
    r.tags.forEach((x) => hits.push({ key: `t${x.id}`, to: `/documents?tags=${x.id}`, label: x.name, sub: t("Tag"), icon: Tag, color: x.color }));
    r.correspondents.forEach((c) => hits.push({ key: `c${c.id}`, to: `/documents?correspondent=${c.id}`, label: c.name, sub: t("Correspondent"), icon: Building2 }));
    r.document_types.forEach((c) => hits.push({ key: `y${c.id}`, to: `/documents?type=${c.id}`, label: c.name, sub: t("Type"), icon: FolderOpen }));
    r.storage_paths.forEach((c) => hits.push({ key: `p${c.id}`, to: `/documents?path=${c.id}`, label: c.name, sub: t("Path"), icon: FolderTree }));
  }
  useEffect(() => setActive(-1), [term]);

  const go = (to: string) => {
    navigate(to);
    setOpen(false);
    ref.current?.blur();
  };
  const fullText = () => {
    const next = new URLSearchParams();
    if (q.trim()) next.set("q", q.trim());
    go(`/documents?${next}`);
  };
  const [before, after] = t("Search “{q}” in all content").split("{q}");
  const showPanel = open && q.trim().length > 0;

  return (
    <form
      ref={box}
      className="search"
      onSubmit={(e) => {
        e.preventDefault();
        if (active >= 0 && hits[active]) go(hits[active].to);
        else fullText();
      }}
    >
      <Search size={16} className="muted" />
      <input
        ref={ref}
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setActive((a) => Math.min(a + 1, hits.length - 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((a) => Math.max(a - 1, -1));
          } else if (e.key === "Escape") {
            setOpen(false);
            ref.current?.blur();
          }
        }}
        placeholder={t("Search documents, tags, correspondents…")}
      />
      <kbd>⌘K</kbd>
      {showPanel && (
        <div className="gs">
          <button type="submit" className={`gs-item gs-full ${active === -1 ? "gs-active" : ""}`} onMouseEnter={() => setActive(-1)}>
            <Search size={15} />
            <span className="ellipsis">
              {before}
              <strong>{q.trim()}</strong>
              {after}
            </span>
            <kbd>↵</kbd>
          </button>
          {term.length < 3 ? (
            <div className="gs-hint">{t("Type at least 3 characters to see suggestions.")}</div>
          ) : res.isFetching && !res.data ? (
            <div className="gs-hint">
              <Spinner size={14} />
            </div>
          ) : hits.length === 0 ? (
            <div className="gs-hint">{t("No suggestion. Press ↵ for a full-text search.")}</div>
          ) : (
            hits.map((h, i) => (
              <button
                type="button"
                key={h.key}
                className={`gs-item ${i === active ? "gs-active" : ""}`}
                onMouseEnter={() => setActive(i)}
                onClick={() => go(h.to)}
              >
                {h.color ? <span className="tag-dot" style={{ "--tag": h.color } as React.CSSProperties} /> : <h.icon size={15} className="muted" />}
                <span className="ellipsis">{h.label}</span>
                {h.sub && <span className="gs-sub">{h.sub}</span>}
              </button>
            ))
          )}
          <div className="gs-foot">
            <span><kbd>↑</kbd><kbd>↓</kbd> {t("navigate")}</span>
            <span><kbd>↵</kbd> {t("open")}</span>
            <span><kbd>esc</kbd> {t("close")}</span>
          </div>
        </div>
      )}
    </form>
  );
}

/* ---------- Tiroir repliable de la barre latérale (état mémorisé) ---------- */

function Drawer({ id, title, count, defaultOpen = false, children }: { id: string; title: string; count?: number; defaultOpen?: boolean; children: ReactNode }) {
  const key = `drawer-${id}`;
  const [open, setOpen] = useState(() => {
    try {
      const v = localStorage.getItem(key);
      return v === null ? defaultOpen : v === "1";
    } catch {
      return defaultOpen;
    }
  });
  const toggle = () => {
    setOpen(!open);
    try {
      localStorage.setItem(key, open ? "0" : "1");
    } catch {
      /* stockage indisponible */
    }
  };
  return (
    <div className={`drawer ${open ? "drawer-open" : ""}`}>
      <button className="drawer-head" onClick={toggle} aria-expanded={open}>
        <ChevronRight size={13} className="drawer-chevron" />
        <span>{title}</span>
        {count !== undefined && <span className="drawer-count">{count}</span>}
      </button>
      {open && <nav className="nav nav-sm">{children}</nav>}
    </div>
  );
}

/* ---------- Coque ---------- */

export function Layout({ children }: { children: ReactNode }) {
  const tags = useTags();
  const corr = useCorrespondents();
  const stats = useStats();
  const views = useSavedViews();
  const { theme } = usePrefs();
  const setTheme = (next: Theme) => setPrefs({ theme: next });
  const trashCount = useQuery({
    queryKey: ["trash", "count"],
    queryFn: () => api<{ count: number }>("/api/trash/?page_size=1"),
    staleTime: 60_000,
    retry: false,
  }).data?.count;
  const imports = useImports();
  const qc = useQueryClient();
  // An import that ends (upload, merge, page editing, e-mail) changes the lists.
  const activeImports = useRef(0);
  useEffect(() => {
    if (imports.active.length < activeImports.current) refreshDocuments(qc);
    activeImports.current = imports.active.length;
  }, [imports.active.length, qc]);
  const loc = useLocation();
  const upload = useUpload();
  const fileInput = useRef<HTMLInputElement>(null);
  const cameraInput = useRef<HTMLInputElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [scanning, setScanning] = useState(false);
  useEffect(() => {
    setMenuOpen(false);
    setSheetOpen(false);
  }, [loc.pathname, loc.search]);
  const [dragging, setDragging] = useState(false);
  const dragDepth = useRef(0);
  const inboxTag = tags.list.find((t) => t.is_inbox_tag);

  return (
    <div
      className="shell"
      onDragEnter={(e) => {
        if (!e.dataTransfer.types.includes("Files")) return;
        dragDepth.current++;
        setDragging(true);
      }}
      onDragLeave={() => {
        dragDepth.current = Math.max(0, dragDepth.current - 1);
        if (dragDepth.current === 0) setDragging(false);
      }}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        dragDepth.current = 0;
        setDragging(false);
        if (e.dataTransfer.files.length) upload(e.dataTransfer.files);
      }}
    >
      {menuOpen && <div className="backdrop" onClick={() => setMenuOpen(false)} />}
      <aside className={`sidebar ${menuOpen ? "open" : ""}`}>
        <Link to="/" className="brand">
          <Logo className="brand-mark" />
          <span className="ellipsis">{appName()}</span>
        </Link>

        <nav className="nav">
          <NavLink to="/" end>
            <Home size={16} /> {t("Home")}
          </NavLink>
          <NavLink to="/documents" end className={() => (loc.pathname === "/documents" && !loc.search ? "active" : "")}>
            <FileText size={16} /> {t("All documents")}
            <span className="nav-count">{stats.data?.documents_total ?? ""}</span>
          </NavLink>
          {inboxTag && (
            <Link to={`/documents?tags=${inboxTag.id}`} className={loc.pathname === "/documents" && loc.search === `?tags=${inboxTag.id}` ? "active" : ""}>
              <Inbox size={16} /> {t("Inbox")}
              {!!inboxTag.document_count && <span className="nav-badge">{inboxTag.document_count}</span>}
            </Link>
          )}
        </nav>

        <div className="side-scroll">
          {views.list.some((v) => v.show_in_sidebar) && (
            <Drawer id="views" title={t("Views")} count={views.list.filter((v) => v.show_in_sidebar).length} defaultOpen>
              {views.list
                .filter((v) => v.show_in_sidebar)
                .map((v) => (
                  <Link key={v.id} to={`/documents?sv=${v.id}`} className={loc.search === `?sv=${v.id}` ? "active" : ""}>
                    <Bookmark size={14} />
                    <span className="ellipsis">{v.name}</span>
                  </Link>
                ))}
            </Drawer>
          )}

          <Drawer id="correspondents" title={t("Correspondents")} count={corr.list.length}>
            {[...corr.list]
              .sort((a, b) => b.document_count - a.document_count)
              .map((c) => (
                <Link
                  key={c.id}
                  to={`/documents?correspondent=${c.id}`}
                  className={loc.search === `?correspondent=${c.id}` ? "active" : ""}
                >
                  <span className="avatar">{c.name.slice(0, 1)}</span>
                  <span className="ellipsis">{c.name}</span>
                  <span className="nav-count">{c.document_count}</span>
                </Link>
              ))}
          </Drawer>

          <Drawer id="tags" title={t("Tags")} count={tags.list.filter((t) => !t.is_inbox_tag).length}>
            {tags.list
              .filter((t) => !t.is_inbox_tag)
              .map((tag) => (
                <Link key={tag.id} to={`/documents?tags=${tag.id}`} className={loc.search === `?tags=${tag.id}` ? "active" : ""}>
                  <span className="tag-dot" style={{ "--tag": tag.color } as React.CSSProperties} />
                  <span className="ellipsis">{tag.name}</span>
                  <span className="nav-count">{tag.document_count}</span>
                </Link>
              ))}
          </Drawer>
        </div>

        <nav className="nav nav-sm side-links">
          <NavLink to="/manage">
            <Settings2 size={15} />
            <span className="ellipsis">{t("Manage")}</span>
          </NavLink>
          <NavLink to="/imports">
            <FileUp size={15} />
            <span className="ellipsis">{t("Imports")}</span>
            {imports.active.length > 0 ? (
              <span className="nav-count">
                <Spinner size={12} /> {imports.active.length}
              </span>
            ) : (
              imports.failed.length > 0 && <span className="nav-badge nav-badge-err">{imports.failed.length}</span>
            )}
          </NavLink>
          <NavLink to="/trash">
            <Trash2 size={15} />
            <span className="ellipsis">{t("Trash")}</span>
            {!!trashCount && <span className="nav-count">{trashCount}</span>}
          </NavLink>
          <NavLink to="/settings">
            <Settings size={15} />
            <span className="ellipsis">{t("Settings")}</span>
          </NavLink>
        </nav>
        <OfflineCard />
        <div className="side-foot">
          <div className="seg seg-sm" role="radiogroup" aria-label={t("Theme")}>
            {([
              ["system", Monitor, t("System")],
              ["light", Sun, t("Light")],
              ["dark", Moon, t("Dark")],
            ] as [Theme, typeof Sun, string][]).map(([id, Icon, label]) => (
              <button key={id} className={theme === id ? "on" : ""} onClick={() => setTheme(id)} aria-label={label} title={label}>
                <Icon size={14} />
              </button>
            ))}
          </div>
          <button className="icon-btn" onClick={signOut} aria-label={t("Sign out")} title={t("Sign out")}>
            <LogOut size={15} />
          </button>
        </div>
      </aside>

      <div className="main">
        <header className="topbar">
          <SearchBox />
          <button
            className="btn desktop-only btn-icon"
            onClick={() => setScanning(true)}
            title={t("Scan or combine images into one PDF")}
            aria-label={t("Scan a document")}
          >
            <ScanLine size={16} />
          </button>
          <button className="btn btn-primary desktop-only" onClick={() => fileInput.current?.click()}>
            <Upload size={16} /> <span className="hide-sm">{t("Import")}</span>
          </button>
          <input
            ref={fileInput}
            type="file"
            multiple
            hidden
            onChange={(e) => {
              if (e.target.files?.length) upload(e.target.files);
              e.target.value = "";
            }}
          />
          <input
            ref={cameraInput}
            type="file"
            accept="image/*"
            capture="environment"
            hidden
            onChange={(e) => {
              if (e.target.files?.length) upload(e.target.files);
              e.target.value = "";
            }}
          />
        </header>
        <OfflineBanner />
        <Outbox />
        <SharedFiles onUpload={upload} />
        <main className="content">{children}</main>
      </div>

      {/* Navigation mobile */}
      <nav className="tabbar">
        <NavLink to="/" end>
          <Home size={20} />
          <span>{t("Home")}</span>
        </NavLink>
        <NavLink to="/documents" end className={() => (loc.pathname.startsWith("/documents") && !(inboxTag && loc.search === `?tags=${inboxTag.id}`) ? "active" : "")}>
          <FileText size={20} />
          <span>{t("Documents")}</span>
        </NavLink>
        <button className="tab-add" onClick={() => setSheetOpen(true)} aria-label={t("Import")}>
          <Upload size={20} />
        </button>
        {inboxTag ? (
          <Link to={`/documents?tags=${inboxTag.id}`} className={loc.search === `?tags=${inboxTag.id}` ? "active" : ""}>
            <span className="tab-icon">
              <Inbox size={20} />
              {!!inboxTag.document_count && <span className="tab-badge">{inboxTag.document_count}</span>}
            </span>
            <span>{t("Inbox")}</span>
          </Link>
        ) : (
          <NavLink to="/manage">
            <Settings2 size={20} />
            <span>{t("Manage")}</span>
          </NavLink>
        )}
        <button className={menuOpen ? "active" : ""} onClick={() => setMenuOpen(true)}>
          <Menu size={20} />
          <span>{t("More")}</span>
        </button>
      </nav>

      {sheetOpen && (
        <>
          <div className="backdrop" onClick={() => setSheetOpen(false)} />
          <div className="sheet" role="dialog" aria-label={t("Import")}>
            <div className="sheet-grip" />
            <button
              className="sheet-item"
              onClick={() => {
                setSheetOpen(false);
                setScanning(true);
              }}
            >
              <ScanLine size={20} />
              <div>
                <div>{t("Scan a document")}</div>
                <div className="muted small">{t("Several pages as photos, sent as one PDF")}</div>
              </div>
            </button>
            <button
              className="sheet-item"
              onClick={() => {
                setSheetOpen(false);
                cameraInput.current?.click();
              }}
            >
              <Camera size={20} />
              <div>
                <div>{t("Take a photo")}</div>
                <div className="muted small">{t("A single photo, sent as is")}</div>
              </div>
            </button>
            <button
              className="sheet-item"
              onClick={() => {
                setSheetOpen(false);
                fileInput.current?.click();
              }}
            >
              <Upload size={20} />
              <div>
                <div>{t("Choose a file")}</div>
                <div className="muted small">{t("PDF, image, document…")}</div>
              </div>
            </button>
            <button className="btn btn-block" onClick={() => setSheetOpen(false)}>
              {t("Cancel")}
            </button>
          </div>
        </>
      )}

      {scanning && (
        <Suspense fallback={null}>
          <Scanner onClose={() => setScanning(false)} onUpload={(file, title) => upload([file], title)} />
        </Suspense>
      )}

      {dragging && (
        <div className="dropzone">
          <div className="dropzone-inner">
            <Upload size={32} />
            <div>{t("Drop your files to import them")}</div>
          </div>
        </div>
      )}
    </div>
  );
}
