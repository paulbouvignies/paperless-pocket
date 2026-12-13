import { expect, test, type Page } from "@playwright/test";
import { PDFDocument } from "pdf-lib";
import { INBOX, mockApi } from "./mock-api";

const noSidewaysScroll = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);

test("login: wrong password shows an error, right password opens the app", async ({ page }) => {
  await mockApi(page, { loggedIn: false });
  await page.goto("/");
  await page.getByLabel("Identifiant").fill("demo");
  await page.getByLabel("Mot de passe", { exact: true }).fill("wrong");
  await page.getByRole("button", { name: "Se connecter" }).click();
  await expect(page.getByRole("alert")).toContainText("Identifiant ou mot de passe incorrect");
  await page.getByLabel("Mot de passe", { exact: true }).fill("demo");
  await page.getByRole("button", { name: "Se connecter" }).click();
  await expect(page.getByRole("heading", { name: "Ajoutés récemment" })).toBeVisible();
});

test("login: two-factor account asks for a code", async ({ page }) => {
  const api = await mockApi(page, { loggedIn: false });
  await page.goto("/");
  const signIn = async () => {
    await page.getByLabel("Identifiant").fill("secure");
    await page.getByLabel("Mot de passe", { exact: true }).fill("demo");
    await page.getByRole("button", { name: "Se connecter" }).click();
  };
  await signIn();
  const code = page.getByLabel("Code de vérification");
  await expect(code).toBeFocused();
  await expect(page.getByRole("alert")).toHaveCount(0);

  await code.fill("000000"); // sent as soon as it is complete
  await expect(page.getByRole("alert")).toContainText("Code incorrect ou déjà utilisé");
  await expect(code).toHaveValue("");
  await expect(code).toBeFocused();

  // A network failure keeps the code step.
  await page.route("**/api/token/", (r) => r.abort(), { times: 1 });
  await code.fill("123456");
  await expect(page.getByRole("alert")).toContainText("Serveur");
  await expect(code).toBeVisible();

  await page.getByRole("button", { name: "Utiliser un autre compte" }).click();
  await expect(page.getByLabel("Identifiant")).toHaveValue("");
  await signIn();
  await code.fill("123 456"); // some apps copy the code with a space
  await expect(page.getByRole("heading", { name: "Ajoutés récemment" })).toBeVisible();
  expect(api.writes.filter((w) => w.path === "/api/token/")).toHaveLength(4);
});

test("every API call made by the main pages is expected", async ({ page }) => {
  const api = await mockApi(page);
  for (const path of ["/", "/documents", "/documents/101", "/manage", "/trash", "/imports"]) {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    await noSidewaysScroll(page);
  }
  expect(api.unknown).toEqual([]);
});

test("filters documents by tag", async ({ page }) => {
  await mockApi(page);
  await page.goto("/documents?tags=3");
  await expect(page.getByText("Taxe foncière 2026")).toBeVisible();
  await expect(page.getByText("Remboursement de soins")).toHaveCount(0);
});

test("viewer shows every page at a stable width", async ({ page }) => {
  await mockApi(page);
  await page.goto("/documents/102");
  await expect(page.getByText("Page 1 / 3")).toBeVisible();
  await expect(page.locator(".pdf-page")).toHaveCount(3);
  const width = () => page.locator(".pdf-page").first().evaluate((e) => e.clientWidth);
  const before = await width();
  await page.getByRole("button", { name: "Zoomer", exact: true }).click();
  await expect.poll(width).toBeGreaterThan(before);
  const zoomed = await width();
  // Regression: the viewer used to measure its own zoomed content and grow forever.
  await page.waitForTimeout(800);
  expect(await width()).toBe(zoomed);
  await noSidewaysScroll(page);
});

test("editing the title sends a PATCH", async ({ page }) => {
  const api = await mockApi(page);
  await page.goto("/documents/103");
  await page.locator(".title-input").fill("Nouveau titre");
  await page.getByRole("button", { name: "Enregistrer" }).click();
  await expect(page.getByText("Modifications enregistrées")).toBeVisible();
  expect(api.docs.find((d) => d.id === 103)!.title).toBe("Nouveau titre");
});

test("marking as done removes the inbox tag only", async ({ page }) => {
  const api = await mockApi(page);
  await page.goto("/documents/101");
  await page.getByRole("button", { name: /^Traité/ }).click();
  await expect(page.getByText("Marqué comme traité")).toBeVisible();
  const { tags } = api.docs.find((d) => d.id === 101)!;
  expect(tags).not.toContain(INBOX);
  expect(tags).toContain(2);
});

test("deletes to the trash, then restores", async ({ page }) => {
  const api = await mockApi(page);
  await page.goto("/documents/105");
  await page.getByRole("button", { name: "Mettre à la corbeille" }).click();
  await expect(page.getByText("Document déplacé dans la corbeille")).toBeVisible();
  await page.goto("/trash");
  await expect(page.getByText("Remboursement de soins")).toBeVisible();
  await page.getByRole("button", { name: "Restaurer", exact: true }).click();
  await expect(page.getByText("La corbeille est vide.")).toBeVisible();
  expect(api.docs.some((d) => d.id === 105)).toBe(true);
});

test("scanner sends several images as one multi-page PDF", async ({ page, isMobile }) => {
  const api = await mockApi(page);
  await page.goto("/");
  // A real JPEG, drawn by the browser.
  const b64 = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 600;
    c.height = 800;
    const x = c.getContext("2d")!;
    x.fillStyle = "#ddd";
    x.fillRect(0, 0, 600, 800);
    x.fillStyle = "#222";
    x.fillRect(80, 80, 300, 30);
    return c.toDataURL("image/jpeg").split(",")[1];
  });
  const img = (name: string) => ({ name, mimeType: "image/jpeg", buffer: Buffer.from(b64, "base64") });
  if (isMobile) {
    await page.getByRole("button", { name: "Importer" }).click();
    await page.getByRole("button", { name: /Scanner un document/ }).click();
  } else await page.getByRole("button", { name: "Scanner un document" }).click();

  await page.locator(".scanner input[type=file][multiple]").setInputFiles([img("1.jpg"), img("2.jpg"), img("3.jpg")]);
  await expect(page.locator(".scan-page")).toHaveCount(3);
  // WebKit does not expose multipart bodies to Playwright: read the form data in the page.
  await page.evaluate(() => {
    const original = window.fetch;
    window.fetch = async (input, init) => {
      if (init?.body instanceof FormData) {
        const f = init.body.get("document") as File;
        (window as never as Record<string, unknown>).sent = Array.from(new Uint8Array(await f.arrayBuffer()));
      }
      return original(input, init);
    };
  });
  await page.getByRole("button", { name: "Envoyer (3 pages)" }).click();
  await expect(page.locator(".scanner")).toHaveCount(0);
  const uploads = api.writes.filter((w) => w.path === "/api/documents/post_document/");
  expect(uploads).toHaveLength(1);
  const bytes = await page.evaluate(() => (window as never as Record<string, number[]>).sent);
  expect((await PDFDocument.load(new Uint8Array(bytes))).getPageCount()).toBe(3);
});

test("documents stay readable when the server is unreachable", async ({ playwright, browserName, contextOptions }, info) => {
  // WebKit refuses to store files in IndexedDB in private contexts, Playwright's default.
  const { defaultBrowserType: _, ...use } = info.project.use;
  const ctx = await playwright[browserName].launchPersistentContext(info.outputPath("profile"), { ...contextOptions, ...use });
  const page = ctx.pages()[0];
  const api = await mockApi(page);
  await page.goto("/");
  // The first sync starts 3 seconds after launch.
  await expect(page.locator(".offline-card")).toContainText("Hors ligne prêt", { timeout: 20_000 });
  api.down = true;
  await page.goto("/documents/104");
  await expect(page.getByText(/Hors ligne · copie du/)).toBeVisible();
  await expect(page.locator(".title-input")).toHaveValue("Taxe foncière 2026");
  await expect(page.locator(".pdf-page")).toHaveCount(4);
  await ctx.close();
});

test("imports: duplicates and errors are explained, finished files can be cleared", async ({ page }) => {
  const api = await mockApi(page);
  await page.goto("/imports");
  await expect(page.getByText("Déjà dans Paperless")).toBeVisible();
  await expect(page.getByText("Unsupported mime type application/octet-stream")).toBeVisible();
  await page.getByRole("button", { name: "Retirer de la liste" }).first().click();
  await expect(page.locator(".imp-row")).toHaveCount(2);
  await page.getByRole("button", { name: "Vider la liste" }).click();
  await expect(page.getByText("Aucun import récent.")).toBeVisible();
  expect(api.tasks).toEqual([]);
});

test("imports: a file being processed moves to the imported list", async ({ page }) => {
  const api = await mockApi(page);
  api.tasks = [{ ...api.tasks[2], status: "STARTED", result: null, related_document: null, date_done: null }];
  await page.goto("/imports");
  await expect(page.getByText("Traitement…")).toBeVisible();
  Object.assign(api.tasks[0], { status: "SUCCESS", related_document: "102" });
  await expect(page.getByRole("heading", { name: "Importés" })).toBeVisible({ timeout: 8000 });
  await page.getByRole("link", { name: "Voir le document" }).click();
  await expect(page.locator(".title-input")).toHaveValue("Attestation d'assurance habitation");
});

/** Number of documents stored on the device. */
const storedDocs = (page: Page) =>
  page.evaluate(async () => {
    if (!(await indexedDB.databases()).some((d) => d.name === "documents-offline")) return 0;
    const db = await new Promise<IDBDatabase>((r) => {
      const q = indexedDB.open("documents-offline");
      q.onsuccess = () => r(q.result);
    });
    if (!db.objectStoreNames.contains("docs")) return 0;
    const n = await new Promise<number>((r) => {
      const q = db.transaction("docs").objectStore("docs").count();
      q.onsuccess = () => r(q.result);
    });
    db.close();
    return n;
  });

test("turning the offline copy off deletes it, turning it on downloads again", async ({ page }) => {
  await mockApi(page);
  await page.goto("/settings");
  await expect.poll(() => storedDocs(page), { timeout: 15_000 }).toBe(8);
  const toggle = page.locator(".set-row", { hasText: "Garder une copie" }).locator(".switch");
  await toggle.click();
  await expect.poll(() => storedDocs(page)).toBe(0);
  await expect(page.locator(".offline-card")).toHaveCount(0);
  await page.waitForTimeout(4000); // longer than the delay before the first sync
  expect(await storedDocs(page)).toBe(0);
  await toggle.click();
  await expect.poll(() => storedDocs(page), { timeout: 15_000 }).toBe(8);
});

test("a shared computer can refuse the offline copy when signing in", async ({ page }) => {
  await mockApi(page, { loggedIn: false });
  await page.goto("/");
  await page.getByLabel("Garder mes documents").uncheck();
  await page.getByLabel("Identifiant").fill("demo");
  await page.getByLabel("Mot de passe", { exact: true }).fill("demo");
  await page.getByRole("button", { name: "Se connecter" }).click();
  await expect(page.getByRole("heading", { name: "Ajoutés récemment" })).toBeVisible();
  await page.waitForTimeout(4000);
  expect(await storedDocs(page)).toBe(0);
});

test("expired share link shows a public page", async ({ page }) => {
  await mockApi(page, { loggedIn: false });
  await page.goto("/accounts/login/?sharelink_expired=1");
  await expect(page.getByRole("heading", { name: "Ce lien a expiré" })).toBeVisible();
});

test("no request leaves for a third-party host", async ({ page, baseURL }) => {
  const hosts = new Set<string>();
  page.on("request", (r) => r.url().startsWith("http") && hosts.add(new URL(r.url()).host));
  await mockApi(page);
  await page.goto("/documents/101");
  await expect(page.locator(".pdf-page")).toHaveCount(2);
  expect([...hosts]).toEqual([new URL(baseURL!).host]);
});

test("search finds words from their beginning, also after an apostrophe", async ({ page }) => {
  const api = await mockApi(page);
  for (const q of ["contrat d'éner", "Contrat éner"]) {
    await page.goto(`/documents?q=${encodeURIComponent(q)}`);
    await expect(page.locator(".card")).toHaveCount(1);
    await expect(page.locator(".card")).toContainText("Contrat d'énergie");
  }
  // Suggestions under the search box.
  await page.goto("/");
  await page.locator(".search input").fill("contrat éner");
  await expect(page.locator(".gs-item", { hasText: "Contrat d'énergie" })).toBeVisible();
  // Advanced syntax is sent untouched.
  const sent = page.waitForRequest((r) => r.url().includes("/api/documents/?query="));
  await page.goto(`/documents?q=${encodeURIComponent("title:contrat -draft")}`);
  expect(new URL((await sent).url()).searchParams.get("query")).toBe("title:contrat -draft");
  expect(api.unknown).toEqual([]);
});
