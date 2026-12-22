// README images, from fictional data only: npm run screenshots
// The README only uses the light theme; add "dark" to the loop below for dark versions. The app is captured first,
// then the captures are laid out on a plain background, in window and phone frames.
import { devices, expect, test, type Browser } from "@playwright/test";
import { demoNames, renderDemoDocs } from "./demo-docs";
import { mockApi, type DemoFile } from "./mock-api";

test.skip(!process.env.SCREENSHOTS, "run with: npm run screenshots");

const WIDTH = 1920;
type Scheme = "light" | "dark";
const frame = {
  light: { back: "#dfe7e2", line: "#c3d0c9", phone: "#1b3129" },
  dark: { back: "#0b100e", line: "#26332d", phone: "#24453a" },
};

interface Shot {
  path: string;
  ready: string;
  phone?: boolean;
  /** Viewport size in CSS pixels. */
  size: [number, number];
  /** Opens the live scanner on a page of this document. */
  scan?: number;
}

const uri = (b: Buffer) => `data:image/png;base64,${b.toString("base64")}`;

async function capture(browser: Browser, files: Map<number, DemoFile>, scheme: Scheme, shot: Shot) {
  const { defaultBrowserType: _, ...iphone } = devices["iPhone 14"];
  const [width, height] = shot.size;
  const ctx = await browser.newContext({
    ...(shot.phone ? iphone : {}),
    viewport: { width, height },
    deviceScaleFactor: 2,
    colorScheme: scheme,
    locale: "en-GB",
    timezoneId: "Europe/Paris",
  });
  const page = await ctx.newPage();
  const api = await mockApi(page, { files, names: demoNames });
  api.tasks = []; // no failed import in the pictures
  // Without the offline copy, the sidebar does not show a download in progress.
  await page.addInitScript(() => localStorage.setItem("prefs", JSON.stringify({ offline: false })));
  if (shot.scan) await fakeCamera(page, uri(files.get(shot.scan)!.thumb));
  await page.goto(shot.path);
  await page.waitForLoadState("networkidle");
  if (shot.scan) {
    await page.getByRole("button", { name: "Import" }).click();
    await page.getByRole("button", { name: /Scan a document/ }).click();
  }
  await expect(page.locator(shot.ready).first()).toBeVisible();
  // The scanner takes the photo after 900 ms: capture it just before.
  if (shot.scan) await expect(page.getByText("Hold still…")).toBeVisible();
  else await page.waitForTimeout(800);
  const png = await page.screenshot();
  await ctx.close();
  return uri(png);
}

/** A sheet of paper lying on a wooden table, seen at a slight angle. */
async function fakeCamera(page: import("@playwright/test").Page, sheet: string) {
  await page.addInitScript((src) => {
    const c = Object.assign(document.createElement("canvas"), { width: 1500, height: 2000 });
    const x = c.getContext("2d")!;
    const img = new Image();
    img.src = src;
    const paint = () => {
      const wood = x.createLinearGradient(0, 0, 1500, 2000);
      wood.addColorStop(0, "#7d6046");
      wood.addColorStop(0.5, "#94765a");
      wood.addColorStop(1, "#6f543d");
      x.fillStyle = wood;
      x.fillRect(0, 0, 1500, 2000);
      x.save();
      x.translate(750, 960);
      x.rotate(-0.07);
      x.shadowColor = "rgb(0 0 0 / 0.45)";
      x.shadowBlur = 50;
      x.shadowOffsetY = 18;
      x.fillStyle = "#fff";
      x.fillRect(-470, -664, 940, 1328);
      x.shadowColor = "transparent";
      if (img.complete) x.drawImage(img, -470, -664, 940, 1328);
      x.restore();
    };
    setInterval(paint, 50);
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: { getUserMedia: async () => (paint(), c.captureStream(20)) },
    });
  }, sheet);
}

async function compose(browser: Browser, scheme: Scheme, name: string, height: number, body: string) {
  const page = await browser.newPage({ viewport: { width: WIDTH, height } });
  const f = frame[scheme];
  await page.setContent(`<!doctype html><style>
    body { margin: 0; height: ${height}px; background: ${f.back}; position: relative; overflow: hidden }
    img { position: absolute; display: block; box-sizing: border-box }
    .window { border: 1.5px solid ${f.line}; border-radius: 20px }
    .phone { border: 7px solid ${f.phone}; border-radius: 48px }
  </style>${body}`);
  await page.waitForFunction(() => [...document.images].every((i) => i.complete && i.naturalWidth));
  await page.screenshot({ path: `docs/images/${name}-${scheme}.png` });
  await page.close();
}

const img = (cls: string, src: string, left: number, top: number, width: number) =>
  `<img class="${cls}" src="${src}" style="left:${left}px;top:${top}px;width:${width}px">`;

const PHONE: [number, number] = [390, 844];
for (const scheme of ["light"] as const) {
  test(`overview ${scheme}`, async ({ browser }) => {
    const files = await renderDemoDocs(browser);
    const desktop = await capture(browser, files, scheme, { path: "/", ready: ".thumb img", size: [1320, 826] });
    const phone = await capture(browser, files, scheme, { path: "/documents/101", ready: ".pdf-page canvas", size: PHONE, phone: true });
    await compose(browser, scheme, "overview", 1140, img("window", desktop, 85, 85, 1500) + img("phone", phone, 1413, 144, 434));
  });

  test(`mobile ${scheme}`, async ({ browser }) => {
    const files = await renderDemoDocs(browser);
    const shots: Shot[] = [
      { path: "/", ready: ".thumb img", size: PHONE, phone: true },
      { path: "/", ready: ".live-quad", size: PHONE, phone: true, scan: 101 },
      { path: "/documents", ready: ".thumb img", size: PHONE, phone: true },
      { path: "/settings", ready: ".swatches", size: PHONE, phone: true },
    ];
    let body = "";
    for (const [i, s] of shots.entries()) body += img("phone", await capture(browser, files, scheme, s), 60 + i * 462, 72, 414);
    await compose(browser, scheme, "mobile", 1040, body);
  });

  test(`document ${scheme}`, async ({ browser }) => {
    const files = await renderDemoDocs(browser);
    const desktop = await capture(browser, files, scheme, { path: "/documents/101", ready: ".pdf-page canvas", size: [1320, 826] });
    await compose(browser, scheme, "document", 930, img("window", desktop, 135, 85, 1650));
  });
}
