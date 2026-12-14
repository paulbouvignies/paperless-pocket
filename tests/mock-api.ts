// In-memory Paperless-ngx API with fictional documents, for tests and screenshots.
import type { Page, Request } from "@playwright/test";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

export const TOKEN = "demo-token";
export const INBOX = 1;

const tags = [
  { id: 1, name: "À traiter", color: "#d98a1f", text_color: "#ffffff", is_inbox_tag: true },
  { id: 2, name: "Maison", color: "#3a6b59", text_color: "#ffffff", is_inbox_tag: false },
  { id: 3, name: "Impôts", color: "#b4483c", text_color: "#ffffff", is_inbox_tag: false },
  { id: 4, name: "Santé", color: "#3d6ea5", text_color: "#ffffff", is_inbox_tag: false },
  { id: 5, name: "Garantie", color: "#7a6a9c", text_color: "#ffffff", is_inbox_tag: false },
];
const correspondents = ["Énergie du Val", "Mutuelle Horizon", "Banque des Tilleuls", "Mairie de Valbrune", "Librairie Papyrus"];
const types = ["Facture", "Contrat", "Relevé", "Courrier"];

// title, correspondent, type, tags, date, pages, amount
const rows: [string, number, number, number[], string, number, string][] = [
  ["Facture d'électricité octobre", 1, 1, [1, 2], "2026-10-28", 2, "84,20 €"],
  ["Attestation d'assurance habitation", 2, 2, [1, 2], "2026-10-21", 3, "—"],
  ["Relevé de compte septembre", 3, 3, [], "2026-09-30", 2, "1 242,55 €"],
  ["Taxe foncière 2026", 4, 4, [2, 3], "2026-09-18", 4, "912,00 €"],
  ["Remboursement de soins", 2, 3, [4], "2026-09-04", 1, "46,30 €"],
  ["Liseuse, preuve d'achat", 5, 1, [5], "2026-08-12", 1, "129,90 €"],
  ["Contrat d'énergie", 1, 2, [2], "2026-06-02", 6, "—"],
  ["Inscription à la bibliothèque", 4, 4, [], "2026-05-14", 1, "—"],
];

export function makeDocs() {
  return rows.map(([title, correspondent, document_type, docTags, created, page_count, amount], i) => ({
    id: 101 + i,
    title,
    correspondent,
    document_type,
    tags: [...docTags],
    created,
    added: `${created}T09:30:00+02:00`,
    modified: `${created}T09:30:00+02:00`,
    content: `${correspondents[correspondent - 1]}\n${title}\nMontant : ${amount}\nDocument fictif de démonstration.`,
    notes: [] as unknown[],
    page_count,
    original_file_name: `document-${101 + i}.pdf`,
    archive_serial_number: null,
    mime_type: "application/pdf",
    custom_fields: [],
    amount,
  }));
}
export type MockDoc = ReturnType<typeof makeDocs>[number];

function thumb(d: MockDoc) {
  const lines = Array.from({ length: 9 }, (_, i) => `<rect x="30" y="${150 + i * 22}" width="${[230, 190, 240, 160, 220, 200, 235, 120, 180][i]}" height="7" rx="3" fill="#d9d6cf"/>`).join("");
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="424" font-family="Helvetica,Arial,sans-serif"><rect width="300" height="424" fill="#fff"/><rect x="30" y="30" width="34" height="34" rx="8" fill="${["#24453a", "#3d6ea5", "#7a6a9c", "#b4483c", "#d98a1f"][d.correspondent - 1]}"/><text x="74" y="52" font-size="13" font-weight="700" fill="#222">${esc(correspondents[d.correspondent - 1])}</text><text x="30" y="112" font-size="14" font-weight="700" fill="#222">${esc(d.title)}</text>${lines}<text x="30" y="385" font-size="15" font-weight="700" fill="#222">${d.amount === "—" ? "" : `Total ${d.amount}`}</text></svg>`;
}

async function pdf(d: MockDoc) {
  const out = await PDFDocument.create();
  const font = await out.embedFont(StandardFonts.Helvetica);
  const bold = await out.embedFont(StandardFonts.HelveticaBold);
  for (let n = 1; n <= d.page_count; n++) {
    const p = out.addPage([595, 842]);
    p.drawRectangle({ x: 60, y: 740, width: 46, height: 46, color: rgb(0.14, 0.27, 0.23) });
    p.drawText(correspondents[d.correspondent - 1], { x: 122, y: 757, size: 18, font: bold });
    p.drawText(d.title, { x: 60, y: 680, size: 22, font: bold });
    p.drawText(`Page ${n} / ${d.page_count}`, { x: 60, y: 650, size: 12, font });
    for (let i = 0; i < 14; i++)
      p.drawRectangle({ x: 60, y: 600 - i * 26, width: 300 + ((i * 67) % 170), height: 8, color: rgb(0.86, 0.85, 0.82) });
    if (d.amount !== "—") p.drawText(`Total : ${d.amount}`, { x: 60, y: 170, size: 16, font: bold });
    p.drawText("Document fictif de démonstration", { x: 60, y: 60, size: 10, font, color: rgb(0.5, 0.5, 0.5) });
  }
  return Buffer.from(await out.save());
}

export interface MockTask {
  id: number;
  task_id: string;
  status: string;
  result: string | null;
  related_document: string | null;
  task_file_name: string;
  date_created: string;
  date_done: string | null;
}

// Result texts are the ones Paperless-ngx 2.20 returns.
const makeTasks = (): MockTask[] => [
  { id: 3, task_id: "task-3", status: "FAILURE", result: "facture.pdf: Not consuming facture.pdf: It is a duplicate of Facture d'électricité octobre (#101).", related_document: "101", task_file_name: "facture.pdf", date_created: "2026-10-29T09:00:00+01:00", date_done: "2026-10-29T09:00:04+01:00" },
  { id: 2, task_id: "task-2", status: "FAILURE", result: "notes.xyz: Unsupported mime type application/octet-stream", related_document: null, task_file_name: "notes.xyz", date_created: "2026-10-28T18:00:00+01:00", date_done: "2026-10-28T18:00:02+01:00" },
  { id: 1, task_id: "task-1", status: "SUCCESS", result: "Success. New document id 102 created", related_document: "102", task_file_name: "attestation.pdf", date_created: "2026-10-21T09:30:00+02:00", date_done: "2026-10-21T09:30:12+02:00" },
];

export interface MockState {
  docs: MockDoc[];
  trash: MockDoc[];
  tags: typeof tags;
  /** Non-GET requests received, in order. */
  writes: { method: string; path: string; request: Request }[];
  /** Paths the app called that the mock does not know. */
  unknown: string[];
  tasks: MockTask[];
  /** Set to true to answer 502, like a proxy whose Paperless is stopped. */
  down: boolean;
}

export interface DemoFile {
  pdf: Buffer;
  thumb: Buffer;
}

/** Replaces the French names below, in the same order. */
export interface DemoNames {
  tags: string[];
  correspondents: string[];
  types: string[];
  titles: string[];
}

interface MockOptions {
  loggedIn?: boolean;
  /** Better-looking files and English names, used for the screenshots (see demo-docs.ts). */
  files?: Map<number, DemoFile>;
  names?: DemoNames;
}

export async function mockApi(page: Page, { loggedIn = true, files, names }: MockOptions = {}): Promise<MockState> {
  const docs = makeDocs().map((d, i) => (names ? { ...d, title: names.titles[i] } : d));
  const state: MockState = { docs, trash: [], tags: tags.map((t, i) => ({ ...t, name: names?.tags[i] ?? t.name })), writes: [], unknown: [], tasks: makeTasks(), down: false };
  if (loggedIn) await page.addInitScript((t) => localStorage.setItem("paperless-token", t), TOKEN);

  await page.route(/^https?:\/\/[^/]+\/api\//, async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname;
    const q = url.searchParams;
    const method = req.method();
    const json = (body: unknown, status = 200) => route.fulfill({ status, json: body });
    const list = (results: unknown[]) => json({ count: results.length, next: null, results });
    const count = (key: "correspondent" | "document_type", id: number) => state.docs.filter((d) => d[key] === id).length;
    if (state.down) return route.fulfill({ status: 502, body: "" });
    if (method !== "GET") state.writes.push({ method, path, request: req });

    if (path === "/api/token/") {
      const { username, password, code } = req.postDataJSON();
      // Same messages as Paperless-ngx 2.20. The account "secure" uses two-factor authentication.
      if (username === "secure" && password === "demo" && code !== "123456")
        return json({ non_field_errors: [code ? "Invalid MFA code" : "MFA code is required"] }, 400);
      return password === "demo" ? json({ token: TOKEN }) : json({ non_field_errors: ["Unable to log in."] }, 400);
    }
    if (req.headers().authorization !== `Token ${TOKEN}`) return json({ detail: "Invalid token." }, 401);

    const tagId = path.match(/^\/api\/tags\/(\d+)\/$/);
    if (tagId && method === "PATCH") {
      const tag = state.tags.find((t) => t.id === Number(tagId[1]))!;
      return json(Object.assign(tag, req.postDataJSON()));
    }
    if (path === "/api/tags/" && method === "POST") {
      const tag = { id: 50 + state.tags.length, text_color: "#ffffff", is_inbox_tag: false, ...req.postDataJSON() };
      state.tags.push(tag);
      return json(tag, 201);
    }
    if (path === "/api/tags/") return list(state.tags.map((t) => ({ ...t, document_count: state.docs.filter((d) => d.tags.includes(t.id)).length })));
    if (path === "/api/correspondents/") return list((names?.correspondents ?? correspondents).map((name, i) => ({ id: i + 1, name, document_count: count("correspondent", i + 1) })));
    if (path === "/api/document_types/") return list((names?.types ?? types).map((name, i) => ({ id: i + 1, name, document_count: count("document_type", i + 1) })));
    if (["/api/storage_paths/", "/api/custom_fields/", "/api/saved_views/"].includes(path)) return list([]);
    if (path === "/api/statistics/")
      return json({
        documents_total: state.docs.length,
        documents_inbox: state.docs.filter((d) => d.tags.includes(INBOX)).length,
        inbox_tag: INBOX,
        inbox_tags: [INBOX],
        character_count: 1000,
        tag_count: tags.length,
        correspondent_count: correspondents.length,
        document_type_count: types.length,
      });
    if (path === "/api/search/")
      return json({
        total: 1, saved_views: [], tags: [], correspondents: [], document_types: [], storage_paths: [], custom_fields: [],
        documents: state.docs.filter((d) => d.title.toLowerCase().includes((q.get("query") ?? "").toLowerCase())),
      });
    if (path === "/api/tasks/acknowledge/") {
      const { tasks } = req.postDataJSON() as { tasks: number[] };
      state.tasks = state.tasks.filter((t) => !tasks.includes(t.id));
      return json({ result: tasks.length });
    }
    if (path === "/api/tasks/") {
      const id = q.get("task_id");
      return json(id ? state.tasks.filter((t) => t.task_id === id) : state.tasks);
    }
    if (path === "/api/trash/") {
      if (method === "GET") return list(state.trash.map((d) => ({ ...d, deleted_at: new Date().toISOString() })));
      const body = req.postDataJSON() as { action: string; documents?: number[] };
      const hit = (d: MockDoc) => !body.documents || body.documents.includes(d.id);
      if (body.action === "restore") state.docs.push(...state.trash.filter(hit));
      state.trash = state.trash.filter((d) => !hit(d));
      return json({ result: "OK" });
    }
    if (path === "/api/documents/bulk_edit/") {
      const { documents, method: op, parameters: p } = req.postDataJSON();
      for (const d of state.docs.filter((x) => documents.includes(x.id))) {
        if (op === "modify_tags") d.tags = [...new Set([...d.tags, ...p.add_tags])].filter((t) => !p.remove_tags.includes(t));
        if (op === "set_correspondent") d.correspondent = p.correspondent;
        if (op === "set_document_type") d.document_type = p.document_type;
        if (op === "delete") state.trash.push(d);
      }
      if (op === "delete") state.docs = state.docs.filter((d) => !documents.includes(d.id));
      return json({ result: "OK" });
    }
    if (path === "/api/documents/post_document/") return json("task-1");
    if (path === "/api/documents/") {
      let out = [...state.docs];
      const inIds = (key: string) => q.get(key)?.split(",").map(Number);
      // Like Paperless: whole words only, unless the query asks for "word*".
      const query = q.get("query");
      if (query) {
        const terms = query.toLowerCase().replace(/\((\S+) or \1\*\)/g, "$1*").split(/\s+/);
        out = out.filter((d) => {
          const words = d.content.toLowerCase().split(/[^\p{L}\p{N}]+/u);
          return terms.every((t) => words.some((w) => (t.endsWith("*") ? w.startsWith(t.slice(0, -1)) : w === t)));
        });
      }
      const text = (q.get("title_content") ?? "").toLowerCase();
      if (text) out = out.filter((d) => d.content.toLowerCase().includes(text));
      const all = inIds("tags__id__all");
      if (all) out = out.filter((d) => all.every((t) => d.tags.includes(t)));
      const corr = inIds("correspondent__id__in");
      if (corr) out = out.filter((d) => corr.includes(d.correspondent));
      const only = inIds("id__in");
      if (only) out = out.filter((d) => only.includes(d.id));
      return list(out);
    }
    const m = path.match(/^\/api\/documents\/(\d+)\/(?:(\w+)\/)?$/);
    const doc = m && state.docs.find((d) => d.id === Number(m[1]));
    if (m && !doc) return json({ detail: "Not found." }, 404);
    if (doc) {
      const part = m![2];
      const file = files?.get(doc.id);
      if (file && part === "thumb") return route.fulfill({ contentType: "image/png", body: file.thumb });
      if (file && (part === "preview" || part === "download")) return route.fulfill({ contentType: "application/pdf", body: file.pdf });
      if (part === "thumb") return route.fulfill({ contentType: "image/svg+xml", body: thumb(doc) });
      if (part === "preview" || part === "download") return route.fulfill({ contentType: "application/pdf", body: await pdf(doc) });
      if (part === "suggestions") return json({ correspondents: [], tags: [], document_types: [], storage_paths: [], dates: [] });
      if (part === "notes" || part === "share_links") return json([]);
      if (!part && method === "PATCH") Object.assign(doc, req.postDataJSON());
      if (!part && method === "DELETE") {
        state.docs = state.docs.filter((d) => d !== doc);
        state.trash.push(doc);
        return route.fulfill({ status: 204 });
      }
      if (!part) return json(doc);
    }
    state.unknown.push(`${method} ${path}`);
    return json({ detail: "Not mocked" }, 404);
  });
  return state;
}
