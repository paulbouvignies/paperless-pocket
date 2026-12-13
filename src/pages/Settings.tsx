import { Check, LayoutGrid, List, Monitor, Moon, Pipette, RotateCcw, Sun } from "lucide-react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api, createObject, type Paged, type Tag } from "../api";
import { useOffline } from "../components/Offline";
import { useToast } from "../components/ui";
import { useTags } from "../hooks";
import { ACCENTS, accentShades } from "../accent";
import { browserLang, LANGS, t, type Key, type Lang } from "../i18n";
import { HOME_SECTIONS, resetPrefs, setPrefs, usePrefs, type HomeSection, type Theme } from "../prefs";

const THEMES: { value: Theme; label: Key; icon: typeof Sun }[] = [
  { value: "system", label: "System", icon: Monitor },
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
];

const SECTION_LABELS: Record<HomeSection, Key> = {
  figures: "Key figures",
  inbox: "Inbox",
  views: "Pinned views",
  recent: "Recently added",
  correspondents: "Top correspondents",
};

/** Stored in Paperless, unlike the other settings: Paperless itself adds this tag to every new document. */
function InboxSetting() {
  const tags = useTags();
  const offline = useOffline();
  const toast = useToast();
  const qc = useQueryClient();
  const inbox = tags.list.filter((x) => x.is_inbox_tag);
  const suggested = tags.list.find((x) => x.name.toLowerCase() === t("Inbox").toLowerCase());

  const run = useMutation({
    scope: { id: "inbox-tag" }, // one change at a time
    mutationFn: async (next: number | { create: string } | null) => {
      const flag = (id: number, is_inbox_tag: boolean) => api(`/api/tags/${id}/`, { method: "PATCH", body: JSON.stringify({ is_inbox_tag }) });
      // The new tag first: a failure must not leave the user without any inbox.
      let created: number | null = null;
      if (typeof next === "number") await flag(next, true);
      else if (next) created = await createObject("/api/tags/", { name: next.create, color: "#d98a1f", is_inbox_tag: true });
      // Read again: the list on screen may be out of date.
      const now = await api<Paged<Tag>>("/api/tags/?page_size=1000");
      const keep = typeof next === "number" ? next : created;
      for (const x of now.results) if (x.is_inbox_tag && x.id !== keep) await flag(x.id, false);
    },
    onError: (e) => toast((e as Error).message, "err"),
    // Waits for the new list: the next choice must know which tag to replace.
    onSettled: () => Promise.all([qc.invalidateQueries({ queryKey: ["tags"] }), qc.invalidateQueries({ queryKey: ["stats"] })]),
  });

  return (
    <section className="set-group">
      <h2>{t("Inbox")}</h2>
      <div className="rows">
        <div className="set-row">
          <div className="set-text">
            <span>{t("Tag added to new documents")}</span>
            <div className="muted small">
              {t("Scans, uploads and e-mails then appear in the inbox until you mark them as done. Saved in Paperless, for every device.")}
            </div>
          </div>
          <div className="set-control">
            {inbox.length === 0 && !offline && (
              <button className="btn btn-sm" disabled={run.isPending} onClick={() => run.mutate(suggested ? suggested.id : { create: t("Inbox") })}>
                {suggested ? t("Use “{name}”", { name: t("Inbox") }) : t("Create “{name}”", { name: t("Inbox") })}
              </button>
            )}
            <div className="field">
            <select
              aria-label={t("Tag added to new documents")}
              disabled={offline || run.isPending}
              value={inbox[0]?.id ?? ""}
              onChange={(e) => run.mutate(e.target.value ? Number(e.target.value) : null)}
            >
              <option value="">{t("None")}</option>
              {tags.list.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </select>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

export function Settings() {
  const prefs = usePrefs();
  const custom = !!prefs.accent && !ACCENTS.some((a) => a.value === prefs.accent);

  const toggleSection = (s: HomeSection) =>
    setPrefs({
      homeHidden: prefs.homeHidden.includes(s) ? prefs.homeHidden.filter((x) => x !== s) : [...prefs.homeHidden, s],
    });

  return (
    <div className="page page-narrow">
      <div className="page-head">
        <div>
          <h1>{t("Settings")}</h1>
          <p className="muted">{t("Saved on this device, applied immediately.")}</p>
        </div>
      </div>

      <section className="set-group">
        <h2>{t("Appearance")}</h2>
        <div className="rows">
          <div className="set-row">
            <div className="set-text">
              <span>{t("Language")}</span>
            </div>
            <div className="field">
              <select aria-label={t("Language")} value={prefs.lang} onChange={(e) => setPrefs({ lang: e.target.value })}>
                <option value="auto">{t("Automatic ({name})", { name: LANGS[browserLang()] })}</option>
                {(Object.keys(LANGS) as Lang[]).map((l) => (
                  <option key={l} value={l} lang={l}>
                    {LANGS[l]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="set-row">
            <div className="set-text">
              <span>{t("Theme")}</span>
            </div>
            <div className="seg" role="group" aria-label={t("Theme")}>
              {THEMES.map(({ value, label, icon: Icon }) => (
                <button
                  key={value}
                  className={prefs.theme === value ? "on" : ""}
                  aria-pressed={prefs.theme === value}
                  onClick={() => setPrefs({ theme: value })}
                  aria-label={t(label)}
                  title={t(label)}
                >
                  <Icon size={16} />
                </button>
              ))}
            </div>
          </div>

          <div className="set-row">
            <div className="set-text">
              <span>{t("Main color")}</span>
              <div className="muted small">{t("Shades are adjusted so that text stays readable in light and dark themes.")}</div>
            </div>
            <div className="swatches" role="group" aria-label={t("Main color")}>
              {ACCENTS.map((a) => {
                const on = prefs.accent === a.value;
                return (
                  <button
                    key={a.label}
                    className={`swatch ${on ? "swatch-on" : ""}`}
                    style={{ "--swatch": a.swatch } as React.CSSProperties}
                    aria-pressed={on}
                    aria-label={t(a.label)}
                    title={t(a.label)}
                    onClick={() => setPrefs({ accent: a.value })}
                  >
                    {on && <Check size={15} strokeWidth={3} />}
                  </button>
                );
              })}
              <label
                className={`swatch swatch-custom ${custom ? "swatch-on" : ""}`}
                style={custom ? ({ "--swatch": accentShades(prefs.accent!).light } as React.CSSProperties) : undefined}
                title={t("Custom color")}
              >
                <Pipette size={14} />
                <input
                  type="color"
                  aria-label={t("Custom color")}
                  value={prefs.accent ?? ACCENTS[0].swatch}
                  onChange={(e) => setPrefs({ accent: e.target.value })}
                />
              </label>
            </div>
          </div>

          <div className="set-row">
            <div className="set-text">
              <span>{t("App name")}</span>
              <div className="muted small">{t("Shown in the sidebar and the browser tab.")}</div>
            </div>
            <div className="field">
              <input
                aria-label={t("App name")}
                maxLength={40}
                placeholder={t("Documents")}
                value={prefs.appName}
                onChange={(e) => setPrefs({ appName: e.target.value })}
              />
            </div>
          </div>
        </div>
      </section>

      <section className="set-group">
        <h2>{t("Home page")}</h2>
        <div className="rows">
          {HOME_SECTIONS.map((s) => (
            <div key={s} className="set-row">
              <div className="set-text">
                <span>{t(SECTION_LABELS[s])}</span>
              </div>
              <label className="switch">
                <input
                  type="checkbox"
                  aria-label={t(SECTION_LABELS[s])}
                  checked={!prefs.homeHidden.includes(s)}
                  onChange={() => toggleSection(s)}
                />
                <span />
              </label>
            </div>
          ))}
        </div>
      </section>

      <InboxSetting />

      <section className="set-group">
        <h2>{t("Documents")}</h2>
        <div className="rows">
          <div className="set-row">
            <div className="set-text">
              <span>{t("Default layout")}</span>
            </div>
            <div className="seg" role="group" aria-label={t("Default layout")}>
              <button className={prefs.docsView === "grid" ? "on" : ""} aria-pressed={prefs.docsView === "grid"} onClick={() => setPrefs({ docsView: "grid" })} aria-label={t("Grid")} title={t("Grid")}>
                <LayoutGrid size={16} />
              </button>
              <button className={prefs.docsView === "list" ? "on" : ""} aria-pressed={prefs.docsView === "list"} onClick={() => setPrefs({ docsView: "list" })} aria-label={t("List")} title={t("List")}>
                <List size={16} />
              </button>
            </div>
          </div>
        </div>
      </section>

      <section className="set-group">
        <h2>{t("Offline copy")}</h2>
        <div className="rows">
          <div className="set-row set-row-fixed">
            <div className="set-text">
              <span>{t("Keep a copy on this device")}</span>
              <div className="muted small">
                {t("All your documents are downloaded so you can read them offline. Turn this off on a shared computer: the copy is deleted at once.")}
              </div>
            </div>
            <label className="switch">
              <input
                type="checkbox"
                aria-label={t("Keep a copy on this device")}
                checked={prefs.offline}
                onChange={(e) => setPrefs({ offline: e.target.checked })}
              />
              <span />
            </label>
          </div>
        </div>
      </section>

      <div className="set-foot">
        <button className="btn" onClick={() => confirm(t("Reset all settings on this page?")) && resetPrefs()}>
          <RotateCcw size={15} /> {t("Reset settings")}
        </button>
      </div>
    </div>
  );
}
