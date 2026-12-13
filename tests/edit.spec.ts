import { expect, test, type Page } from "@playwright/test";
import { INBOX, mockApi, type MockState } from "./mock-api";

const params = (api: MockState) => api.writes.filter((w) => w.path === "/api/documents/bulk_edit/").map((w) => w.request.postDataJSON());
const undo = (page: Page) => page.getByRole("button", { name: "Annuler", exact: true }).click();

async function select(page: Page, titles: string[]) {
  await page.goto("/documents");
  for (const title of titles) {
    const card = page.locator(".card", { hasText: title });
    await card.getByRole("button", { name: "Sélectionner" }).click({ force: true });
  }
}

test("moving to the trash can be undone", async ({ page }) => {
  const api = await mockApi(page);
  await page.goto("/documents/105");
  await page.getByRole("button", { name: "Mettre à la corbeille" }).click();
  await undo(page);
  await expect(page.getByText("Action annulée")).toBeVisible();
  expect(api.docs.some((d) => d.id === 105)).toBe(true);
  expect(api.trash).toEqual([]);
});

test("marking as done can be undone", async ({ page }) => {
  const api = await mockApi(page);
  await page.goto("/documents/101");
  await page.getByRole("button", { name: /^Traité/ }).click();
  await expect.poll(() => api.docs.find((d) => d.id === 101)!.tags).toEqual([2]);
  await undo(page);
  await expect.poll(() => api.docs.find((d) => d.id === 101)!.tags.sort()).toEqual([INBOX, 2]);
});

test("undoing a bulk tag keeps it on documents that already had it", async ({ page }) => {
  const api = await mockApi(page);
  await select(page, ["Taxe foncière 2026", "Relevé de compte septembre"]);
  await page.locator(".bulk").getByRole("button", { name: "Ajouter un tag" }).click();
  await page.locator(".pop-item", { hasText: "Maison" }).click();
  await expect.poll(() => api.docs.find((d) => d.id === 103)!.tags).toEqual([2]);
  await undo(page);
  await expect.poll(() => api.docs.find((d) => d.id === 103)!.tags).toEqual([]);
  expect(api.docs.find((d) => d.id === 104)!.tags.sort()).toEqual([2, 3]); // had "Maison" before
});

test("merges documents in the chosen order", async ({ page }) => {
  const api = await mockApi(page);
  await select(page, ["Taxe foncière 2026", "Relevé de compte septembre"]);
  await page.locator(".bulk").getByRole("button", { name: "Fusionner" }).click();
  const dialog = page.getByRole("dialog", { name: "Fusionner les documents" });
  await dialog.getByRole("button", { name: "Descendre" }).first().click();
  await dialog.getByRole("button", { name: "Fusionner 2 documents" }).click();
  await expect(page.getByText("Fusion en cours")).toBeVisible();
  expect(params(api)).toEqual([
    { documents: [103, 104], method: "merge", parameters: { metadata_document_id: 103, delete_originals: false, archive_fallback: true } },
  ]);
});

test("edits pages: rotate, remove, split, always into new documents", async ({ page }) => {
  const api = await mockApi(page);
  await page.goto("/documents/104"); // 4 pages
  await page.getByRole("button", { name: "Modifier les pages" }).click();
  const editor = page.getByRole("dialog", { name: "Modifier les pages" });
  await expect(editor.locator(".scan-page")).toHaveCount(4);
  await expect(editor.getByRole("button", { name: "Appliquer" })).toBeDisabled();
  const at = (n: number) => editor.locator(".scan-page").nth(n - 1);
  await at(1).getByRole("button", { name: "Tourner la page" }).click();
  await at(2).getByRole("button", { name: "Supprimer la page" }).click();
  await at(2).getByRole("button", { name: "Couper après cette page" }).click();
  await at(4).getByRole("button", { name: "Avancer la page" }).click();
  await expect(editor.getByText("Crée 2 nouveaux documents")).toBeVisible();
  await editor.getByRole("button", { name: "Appliquer" }).click();
  await expect(page).toHaveURL(/\/documents$/);
  expect(params(api)[0]).toEqual({
    documents: [104],
    method: "edit_pdf",
    parameters: {
      operations: [{ page: 1, rotate: 90, doc: 0 }, { page: 4, rotate: 0, doc: 1 }, { page: 3, rotate: 0, doc: 1 }],
      update_document: false,
      delete_original: true,
      include_metadata: true,
    },
  });
});

test("the inbox tag is chosen or created in the settings", async ({ page }) => {
  const api = await mockApi(page);
  api.tags.splice(0, 1); // a Paperless without any inbox tag
  await page.goto("/settings");
  await page.getByRole("button", { name: "Créer « À traiter »" }).click();
  await expect.poll(() => api.tags.filter((t) => t.is_inbox_tag).map((t) => t.name)).toEqual(["À traiter"]);
  await page.getByLabel("Tag ajouté aux nouveaux documents").selectOption({ label: "Maison" });
  await expect.poll(() => api.tags.filter((t) => t.is_inbox_tag).map((t) => t.name)).toEqual(["Maison"]);
});

test.describe("offline changes", () => {
  async function editOffline(page: Page, title: string) {
    const api = await mockApi(page);
    await page.goto("/documents/103");
    await expect(page.locator(".title-input")).toHaveValue("Relevé de compte septembre");
    api.down = true;
    await page.locator(".title-input").fill(title);
    await page.getByRole("button", { name: "Enregistrer" }).click();
    await expect(page.getByText("Modifications en attente d'envoi")).toBeVisible();
    expect(api.docs.find((d) => d.id === 103)!.title).toBe("Relevé de compte septembre");
    return api;
  }

  test("are kept after a reload, then sent", async ({ page }) => {
    const api = await editOffline(page, "Titre hors ligne");
    api.docs.find((d) => d.id === 103)!.tags = [4]; // changed elsewhere: must survive
    api.down = false;
    await page.reload();
    await expect(page.getByText("1 modification hors ligne envoyée")).toBeVisible();
    await expect(page.locator(".title-input")).toHaveValue("Titre hors ligne");
    const doc = api.docs.find((d) => d.id === 103)!;
    expect([doc.title, doc.tags]).toEqual(["Titre hors ligne", [4]]);
    expect(await page.evaluate(() => localStorage.getItem("outbox"))).toBeNull();
  });

  for (const [button, expected] of [["Garder la mienne", "Le mien"], ["Garder celle de Paperless", "Le leur"]])
    test(`ask when both sides changed: ${button}`, async ({ page }) => {
      const api = await editOffline(page, "Le mien");
      api.docs.find((d) => d.id === 103)!.title = "Le leur";
      api.down = false;
      await page.reload();
      await expect(page.getByRole("dialog", { name: "Quelle version garder ?" })).toContainText("Le leur");
      expect(api.docs.find((d) => d.id === 103)!.title).toBe("Le leur"); // nothing overwritten without asking
      await page.getByRole("button", { name: button }).click();
      await expect(page.locator(".title-input")).toHaveValue(expected);
      await expect.poll(() => page.evaluate(() => localStorage.getItem("outbox"))).toBeNull();
      expect(api.docs.find((d) => d.id === 103)!.title).toBe(expected);
    });
});

test("shared files are sent only after confirmation", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "only Chromium supports share targets");
  const api = await mockApi(page);
  await page.goto("/");
  const share = () =>
    page.evaluate(async () => {
      const c = await caches.open("shared-files");
      await c.put("/shared-file/0", new Response(new Blob(["x"], { type: "application/pdf" }), { headers: { "X-File-Name": encodeURIComponent("reçu.pdf") } }));
    });
  const uploads = () => api.writes.filter((w) => w.path.endsWith("post_document/")).length;
  await share();
  await page.reload();
  const dialog = page.getByRole("dialog", { name: "Fichiers partagés" });
  await expect(dialog).toContainText("reçu.pdf");
  await dialog.getByRole("button", { name: "Annuler" }).click();
  await expect(dialog).toHaveCount(0);
  expect(uploads()).toBe(0);
  expect(await page.evaluate(() => caches.has("shared-files"))).toBe(false);
  await share();
  await page.reload();
  await dialog.getByRole("button", { name: "Importer" }).click();
  await expect.poll(uploads).toBe(1);
});

test.describe("service worker", () => {
  test.use({ serviceWorkers: "allow" });
  test("receives files shared by another app", async ({ page, browserName }) => {
    test.skip(browserName !== "chromium", "only Chromium supports share targets");
    await page.goto("/");
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
      if (!navigator.serviceWorker.controller) await new Promise((r) => navigator.serviceWorker.addEventListener("controllerchange", r, { once: true }));
      const form = Object.assign(document.createElement("form"), { method: "POST", action: "/share-target", enctype: "multipart/form-data" });
      const input = Object.assign(document.createElement("input"), { type: "file", name: "files" });
      const data = new DataTransfer();
      data.items.add(new File(["hello"], "été.txt", { type: "text/plain" }));
      input.files = data.files;
      form.append(input);
      document.body.append(form);
      form.submit();
    });
    await page.waitForURL((u) => u.pathname === "/");
    await expect
      .poll(() =>
        page
          .evaluate(async () => {
            const res = await (await caches.open("shared-files")).match("/shared-file/0");
            return res && [decodeURIComponent(res.headers.get("X-File-Name")!), await res.text()];
          })
          .catch(() => null),
      )
      .toEqual(["été.txt", "hello"]);
  });
});

test("scanner finds the page, straightens it, and lets the user adjust it", async ({ page, isMobile }) => {
  await mockApi(page);
  await page.goto("/");
  // A light, tilted page with a shadow, on a dark table.
  const b64 = await page.evaluate(() => {
    const c = Object.assign(document.createElement("canvas"), { width: 1200, height: 1600 });
    const x = c.getContext("2d")!;
    x.fillStyle = "#4a3a2c";
    x.fillRect(0, 0, 1200, 1600);
    const g = x.createLinearGradient(200, 0, 1000, 0);
    g.addColorStop(0, "#f4f2ee");
    g.addColorStop(1, "#b5b2ac");
    x.fillStyle = g;
    x.beginPath();
    x.moveTo(240, 200);
    x.lineTo(1000, 260);
    x.lineTo(1060, 1400);
    x.lineTo(160, 1340);
    x.fill();
    x.fillStyle = "#222";
    for (let i = 0; i < 12; i++) x.fillRect(330, 400 + i * 70, 500, 14);
    return c.toDataURL("image/jpeg", 0.9).split(",")[1];
  });
  if (isMobile) {
    await page.getByRole("button", { name: "Importer" }).click();
    await page.getByRole("button", { name: /Scanner un document/ }).click();
  } else await page.getByRole("button", { name: "Scanner un document" }).click();
  await page.locator(".scanner input[type=file][multiple]").setInputFiles([{ name: "1.jpg", mimeType: "image/jpeg", buffer: Buffer.from(b64, "base64") }]);

  const look = () =>
    page.locator(".scan-thumb img").evaluate(async (img: HTMLImageElement) => {
      await img.decode();
      const c = Object.assign(document.createElement("canvas"), { width: img.naturalWidth, height: img.naturalHeight });
      const x = c.getContext("2d")!;
      x.drawImage(img, 0, 0);
      const at = (u: number, v: number) => x.getImageData(u * c.width, v * c.height, 1, 1).data[0];
      return { w: c.width, h: c.height, corners: [at(0.03, 0.03), at(0.97, 0.03), at(0.97, 0.97), at(0.03, 0.97)] };
    });
  const cropped = await look();
  expect(cropped.w).toBeLessThan(1000);
  for (const v of cropped.corners) expect(v).toBeGreaterThan(235); // white paper everywhere, shadow removed

  await page.getByRole("button", { name: "Ajuster les coins" }).click();
  const corner = page.getByRole("button", { name: "Coin en haut à gauche" });
  await page.locator(".crop img").evaluate((i: HTMLImageElement) => i.decode());
  const before = (await corner.boundingBox())!;
  await corner.press("ArrowRight");
  expect((await corner.boundingBox())!.x).toBeGreaterThan(before.x);
  await page.getByRole("button", { name: "Photo entière" }).click();
  await page.getByRole("button", { name: "Appliquer" }).click();
  await expect.poll(async () => (await look()).w).toBe(1200);
});
