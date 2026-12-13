// README images, from fictional data only: npm run screenshots
import { devices, expect, test } from "@playwright/test";
import { renderDemoDocs } from "./demo-docs";
import { mockApi } from "./mock-api";

test.skip(!process.env.SCREENSHOTS, "run with: npm run screenshots");

const shots = [
  { name: "home-light", path: "/", scheme: "light" },
  { name: "documents-dark", path: "/documents", scheme: "dark" },
  { name: "document-light", path: "/documents/101", scheme: "light" },
  { name: "settings-light", path: "/settings", scheme: "light" },
] as const;

for (const s of shots)
  test(s.name, async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 1360, height: 850 }, deviceScaleFactor: 1.5, colorScheme: s.scheme, locale: "fr-FR" });
    const page = await ctx.newPage();
    await mockApi(page, { files: await renderDemoDocs(browser) });
    await page.goto(s.path);
    await page.waitForLoadState("networkidle");
    const ready = { "/documents/101": ".pdf-page canvas", "/settings": ".swatches" }[s.path as string] ?? ".thumb img";
    await expect(page.locator(ready).first()).toBeVisible();
    await page.waitForTimeout(500);
    await page.screenshot({ path: `docs/${s.name}.png` });
    await ctx.close();
  });

for (const s of [{ name: "mobile-home", path: "/" }, { name: "mobile-document", path: "/documents/101" }])
  test(s.name, async ({ browser }) => {
    const { defaultBrowserType: _, ...phone } = devices["iPhone 14"];
    const ctx = await browser.newContext({ ...phone, deviceScaleFactor: 2, locale: "fr-FR" });
    const page = await ctx.newPage();
    await mockApi(page, { files: await renderDemoDocs(browser) });
    await page.goto(s.path);
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(800);
    await page.screenshot({ path: `docs/${s.name}.png` });
    await ctx.close();
  });
