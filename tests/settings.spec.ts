import { expect, test, type Page } from "@playwright/test";
import { ACCENTS, accentShades, contrast } from "../src/accent";
import { fr } from "../src/i18n/fr";
import { mockApi } from "./mock-api";

const PAGES = ["/", "/documents", "/documents/101", "/manage", "/trash", "/imports", "/settings"];

/** Every text, label, hint and placeholder on the page. */
const texts = (page: Page) =>
  page.evaluate(() => {
    const out: string[] = [];
    const walk = document.createTreeWalker(document.getElementById("root")!, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) out.push(walk.currentNode.textContent!.trim());
    for (const el of document.querySelectorAll("#root *"))
      for (const a of ["aria-label", "title", "placeholder"]) if (el.hasAttribute(a)) out.push(el.getAttribute(a)!);
    return out;
  });

test.describe("English browser", () => {
  test.use({ locale: "en-GB" });
  test("the interface is in English, with no French text left", async ({ page }) => {
    await mockApi(page);
    // "À traiter" is also the name of a tag in the mocked data.
    const french = new Set(Object.entries(fr).filter(([en, f]) => en !== f && f !== "À traiter").map(([, f]) => f));
    for (const path of PAGES) {
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      expect((await texts(page)).filter((x) => french.has(x)), path).toEqual([]);
    }
    await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
  });
});

test.describe("unsupported browser language", () => {
  test.use({ locale: "pt-BR" });
  test("falls back to English", async ({ page }) => {
    await mockApi(page, { loggedIn: false });
    await page.goto("/");
    await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
  });
});

test("the language changes at once and is remembered", async ({ page }) => {
  const api = await mockApi(page);
  await page.goto("/settings");
  await page.getByLabel("Langue").selectOption("de");
  await expect(page.getByRole("heading", { name: "Einstellungen" })).toBeVisible();
  await page.goto("/documents/101");
  await expect(page.getByText("Hinzugefügt am 28. Okt. 2026")).toBeVisible();
  expect(api.unknown).toEqual([]);
});

for (const lang of ["en", "de", "es"])
  test(`no page overflows sideways in ${lang}`, async ({ page }) => {
    await mockApi(page);
    await page.addInitScript((l) => localStorage.setItem("prefs", JSON.stringify({ lang: l })), lang);
    for (const path of PAGES) {
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      const extra = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(extra, path).toBeLessThanOrEqual(0);
    }
    // The sidebar is narrow and clips what does not fit.
    const cut = await page.locator(".sidebar").evaluate((bar) => {
      const right = bar.getBoundingClientRect().right;
      return [...bar.querySelectorAll("button, a")].filter((e) => e.getBoundingClientRect().right > right).map((e) => e.textContent);
    });
    expect(cut).toEqual([]);
  });

test("main colour, app name and home sections are applied and remembered", async ({ page }) => {
  await mockApi(page);
  page.on("dialog", (d) => d.accept());
  const accent = () => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--accent").trim());
  await page.goto("/settings");
  const green = await accent();
  await page.getByRole("button", { name: "Prune" }).click();
  expect(await accent()).toBe(accentShades("#6d4383").light);
  await page.getByLabel("Nom de l'application").fill("Papiers");
  await page.getByText("Chiffres clés").locator("xpath=ancestor::*[contains(@class,'set-row')]").locator(".switch").click();
  await page.goto("/");
  await expect(page).toHaveTitle("Papiers");
  await expect(page.getByRole("heading", { name: "Ajoutés récemment" })).toBeVisible();
  await expect(page.locator(".tiles")).toHaveCount(0);
  expect(await accent()).toBe(accentShades("#6d4383").light);

  await page.goto("/settings");
  await page.getByRole("button", { name: "Réinitialiser les paramètres" }).click();
  expect(await accent()).toBe(green);
  await expect(page).toHaveTitle("Documents");
});

test("theme and layout chosen before the settings page existed are kept", async ({ page }) => {
  await mockApi(page);
  await page.addInitScript(() => {
    localStorage.setItem("theme", "dark");
    localStorage.setItem("docs-view", "list");
  });
  await page.goto("/documents");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.locator(".row-head")).toBeVisible();
});

test("any main colour stays readable", () => {
  const samples = ["#ffff00", "#ffffff", "#000000", "#ff0000", "#00ff00", "#0000ff", "#ffc0cb", "#808080", "#123456"];
  for (const hex of [...samples, ...ACCENTS.flatMap((a) => a.value ?? [])]) {
    const s = accentShades(hex);
    expect(contrast(s.light, "#ffffff"), `${hex} light`).toBeGreaterThanOrEqual(4.45);
    expect(contrast(s.dark, s.darkText), `${hex} dark, button text`).toBeGreaterThanOrEqual(4.3);
    expect(contrast(s.dark, "#18181b"), `${hex} dark, on the page`).toBeGreaterThanOrEqual(3.5);
  }
});

test("the logo and the tab icon follow the main color, signed in or not", async ({ page }) => {
  await mockApi(page, { loggedIn: false });
  await page.addInitScript(() => localStorage.getItem("prefs") ?? localStorage.setItem("prefs", JSON.stringify({ accent: "#2a5a9c" })));
  await page.goto("/");
  const blue = /^data:image\/svg\+xml,.*%232a5a9c/;
  await expect(page.locator("form img")).toHaveAttribute("src", blue);
  await expect(page.locator("#favicon-svg")).toHaveAttribute("href", blue);
  await expect(page.locator("#favicon-png")).toHaveAttribute("href", /^data:image\/png/);
  // The image really loads (the security headers must allow it).
  expect(await page.locator("form img").evaluate((i: HTMLImageElement) => i.decode().then(() => i.naturalWidth))).toBeGreaterThan(0);

  await page.evaluate(() => localStorage.setItem("paperless-token", "demo-token"));
  await page.evaluate(() => localStorage.setItem("prefs", "{}"));
  await page.goto("/settings");
  await expect(page.locator("#favicon-svg")).toHaveAttribute("href", "/icon.svg");
  await expect(page.locator("#favicon-png")).toHaveAttribute("href", "/favicon-32.png");
});
