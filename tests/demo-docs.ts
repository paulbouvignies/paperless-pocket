// Realistic-looking but entirely fictional documents for the README screenshots.
// Companies, people, addresses and amounts are invented. Chromium renders each one
// to a PDF and a thumbnail. Keys are the document ids of tests/mock-api.ts.
import type { Browser } from "@playwright/test";
import type { DemoFile, DemoNames } from "./mock-api";

const css = `
@page { size: A4; margin: 0 }
* { box-sizing: border-box }
body { margin: 0; font: 13px/1.5 Helvetica, Arial, sans-serif; color: #23262b; -webkit-print-color-adjust: exact }
.p { width: 794px; height: 1122px; padding: 56px 62px; position: relative; overflow: hidden; background: #fff; break-after: page }
.row { display: flex; justify-content: space-between; gap: 32px }
h1 { font-size: 23px; margin: 0 0 4px; line-height: 1.2 } h2 { font-size: 14px; margin: 26px 0 8px }
p { margin: 0 0 11px } small, .s { font-size: 10.5px; color: #666c75; line-height: 1.5 }
table { width: 100%; border-collapse: collapse } td, th { padding: 7px 8px; text-align: left; border-bottom: 1px solid #e3e5e8 }
th { font-size: 10.5px; text-transform: uppercase; letter-spacing: .04em; color: #666c75 } .r { text-align: right; white-space: nowrap }
.foot { position: absolute; left: 62px; right: 62px; bottom: 34px; border-top: 1px solid #dfe1e4; padding-top: 9px; font-size: 9px; color: #81868e; line-height: 1.5 }
.serif { font-family: Georgia, "Times New Roman", serif; font-size: 14px; line-height: 1.6 }
.sign { font-family: "Snell Roundhand", "Brush Script MT", cursive; font-size: 34px; color: #26386e; transform: rotate(-5deg); display: inline-block }
`;
const person = `Camille Morel<br>14 Tanner Street<br>Valbrook VB1 2TN`;
const tr = (cells: string[], right = 1) => `<tr>${cells.map((c, i) => `<td class="${i >= cells.length - right ? "r" : ""}">${c}</td>`).join("")}</tr>`;

/** Names shown by the app, in the order of tests/mock-api.ts. */
export const demoNames: DemoNames = {
  tags: ["To review", "Home", "Taxes", "Health", "Warranty"],
  correspondents: ["Valley Energy", "Horizon Mutual", "Linden Bank", "Valbrook Council", "Papyrus Books"],
  types: ["Invoice", "Contract", "Statement", "Letter"],
  titles: [
    "Electricity bill, October", "Home insurance certificate", "Bank statement, September", "Property tax 2026",
    "Medical expenses refund", "E-reader, proof of purchase", "Energy contract", "Library registration",
  ],
};

const sun = `<svg width="46" height="46" viewBox="0 0 46 46"><circle cx="23" cy="23" r="23" fill="#f3b61f"/><path d="M26 7 13 26h9l-3 13 14-20h-9z" fill="#fff"/></svg>`;
const usage = [212, 238, 221, 184, 152, 131, 118, 109, 126, 148, 176, 203];
const months = "NDJFMAMJJASO";
const bars = `<svg width="310" height="126">${usage
  .map((v, i) => `<rect x="${i * 26 + 2}" y="${106 - v * 0.4}" width="17" height="${v * 0.4}" rx="2" fill="${i === 11 ? "#f3b61f" : "#c9d8e8"}"/><text x="${i * 26 + 10}" y="121" font-size="9" text-anchor="middle" fill="#666c75">${months[i]}</text>`)
  .join("")}</svg>`;

const html: Record<number, string> = {
  101: `<div class="p"><div style="position:absolute;inset:0 0 auto 0;height:9px;background:#12406b"></div>
    <div class="row"><div class="row" style="gap:13px;align-items:center">${sun}<div><b style="font-size:20px;color:#12406b">Valley Energy</b><br><span class="s">Electricity supplier</span></div></div>
    <div class="s r">Customer service, Monday to Saturday<br><b style="font-size:14px;color:#12406b">555 0127</b><br>valley-energy.example</div></div>
    <div class="row" style="margin-top:34px"><div><h1 style="color:#12406b">Your electricity bill</h1>28 October 2026<br><span class="s">Invoice no. 2026-10-448172<br>Customer no. 7 204 118 · Meter 0941 22</span></div><div style="padding-top:34px;width:230px">${person}</div></div>
    <div class="row" style="margin-top:28px;background:#eef4fa;border-radius:10px;padding:20px 24px;align-items:center"><div><b>Amount due</b><br><span class="s">Direct debit on 12 November 2026 from your account<br>ending in 4471</span></div><div style="font-size:35px;font-weight:700;color:#12406b">€84.20</div></div>
    <div class="row" style="margin-top:8px"><div style="flex:1"><h2>Summary</h2><table>${tr(["Standing charge", "€13.08"])}${tr(["Usage, 203 kWh", "€43.97"])}${tr(["Levies", "€13.12"])}${tr(["VAT", "€14.03"])}${tr(["<b>Total</b>", "<b>€84.20</b>"])}</table></div>
    <div><h2>Your usage over 12 months, in kWh</h2>${bars}<div class="s">4% less than in October 2025</div></div></div>
    <h2>Meter readings</h2><table><tr><th>Period</th><th class="r">Previous</th><th class="r">Current</th><th class="r">Usage</th></tr>${tr(["Day rate, 27 Sep to 26 Oct", "18,402", "18,539", "137 kWh"], 3)}${tr(["Night rate, 27 Sep to 26 Oct", "9,866", "9,932", "66 kWh"], 3)}</table>
    <h2>Good to know</h2><p>Your next reading is planned around 26 November. If we cannot reach your meter, you can send us your reading from your online account until 24 November.</p>
    <div class="foot">Valley Energy Cooperative, 3 Mill Quay, Saint Aubrey SA4 1MQ. Late payments may incur charges. Page 1 of 2</div></div>
    <div class="p"><h1 style="color:#12406b">Your bill in detail</h1><span class="s">No. 2026-10-448172</span><h2>Standing charge and usage</h2><table><tr><th>Item</th><th class="r">Quantity</th><th class="r">Unit price</th><th class="r">Amount</th></tr>${tr(["Standing charge, 6 kVA", "1 month", "€13.08", "€13.08"], 3)}${tr(["Day rate", "137 kWh", "€0.2310", "€31.65"], 3)}${tr(["Night rate", "66 kWh", "€0.1867", "€12.32"], 3)}</table>
    <h2>How to read your bill</h2><p>The standing charge covers your connection to the network. Your usage is the difference between two meter readings.</p><div class="foot">Valley Energy Cooperative, 3 Mill Quay, Saint Aubrey SA4 1MQ. Page 2 of 2</div></div>`,

  102: `<div class="p serif"><div class="row" style="align-items:center;border-bottom:3px solid #2b7a78;padding-bottom:16px"><div style="font:700 25px Georgia;color:#2b7a78">Horizon <i>Mutual</i></div><div class="s r">Valbrook branch<br>8 Market Square, Valbrook VB1 1MS</div></div>
    <div class="row" style="margin-top:30px"><div class="s">Home policy no. H 33 890 214<br>Your contact: L. Garner</div><div style="width:230px">${person}</div></div>
    <p style="margin-top:30px" class="r">Valbrook, 21 October 2026</p><h1 style="text-align:center;border:1px solid #23262b;padding:13px;margin:22px 0 28px;font-size:20px">Certificate of home insurance</h1>
    <p>Horizon Mutual certifies that Camille Morel holds home policy no. H 33 890 214, in force for the property at 14 Tanner Street, Valbrook VB1 2TN.</p><p>The policy covers in particular:</p><ul><li>the occupant's liability;</li><li>damage caused by fire, explosion and water;</li><li>theft and vandalism;</li><li>severe weather.</li></ul><p>This certificate is valid from 1 November 2026 to 31 October 2027, provided that premiums are paid.</p><p>It is issued at the request of the policyholder.</p>
    <div class="r" style="margin-top:34px">For Horizon Mutual<br><span class="sign">L. Garner</span></div><div class="foot">Horizon Mutual, 8 Market Square, Valbrook VB1 1MS.</div></div>`,

  103: `<div class="p"><div class="row" style="align-items:center"><div style="font-size:19px;font-weight:700;letter-spacing:-.02em;color:#5a3d7a"><span style="display:inline-block;width:22px;height:22px;background:#5a3d7a;border-radius:50% 50% 50% 0;margin-right:9px;vertical-align:-4px"></span>Linden Bank</div><div class="s r">Branch 0214 Valbrook<br>Your adviser: T. Vasser</div></div>
    <div class="row" style="margin-top:28px"><div><h1>Account statement</h1>1 to 30 September 2026<br><span class="s">Current account •••• •••• 4471</span></div><div style="width:220px">${person}</div></div>
    <table style="margin-top:26px"><tr style="background:#5a3d7a"><th style="color:#fff">Date</th><th style="color:#fff">Transaction</th><th class="r" style="color:#fff">Out</th><th class="r" style="color:#fff">In</th></tr>${[
      ["1 Sep", "<b>Opening balance</b>", "", "<b>876.14</b>"], ["2 Sep", "Direct debit, Water Board", "31.40", ""], ["3 Sep", "Card, Lenor Bakery", "8.60", ""], ["4 Sep", "Transfer from Horizon Mutual", "", "46.30"], ["5 Sep", "Transfer, rent", "640.00", ""], ["8 Sep", "Card, Covered Market", "57.25", ""], ["11 Sep", "Card, Rex Cinema", "17.80", ""], ["12 Sep", "Direct debit, Valley Energy", "79.64", ""], ["15 Sep", "Card, Bridge Garage", "214.00", ""], ["18 Sep", "Card, Papyrus Books", "23.90", ""], ["21 Sep", "Cash withdrawal, Valbrook", "60.00", ""], ["24 Sep", "Direct debit, phone", "19.99", ""], ["28 Sep", "Transfer, salary", "", "1,915.00"], ["29 Sep", "Transfer, savings", "400.00", ""], ["30 Sep", "Card, Bridge Grocery", "42.31", ""],
    ].map((c) => tr(c, 2)).join("")}</table><div class="row" style="margin-top:20px;background:#f3eff7;padding:15px 18px;border-radius:6px;font-size:16px"><b>Balance on 30 September 2026</b><b>€1,242.55</b></div><div class="foot">Linden Bank. You have two months to dispute a transaction. Page 1 of 2</div></div>`,

  104: `<div class="p serif"><div style="text-align:center"><svg width="54" height="62" viewBox="0 0 54 62"><path d="M3 3h48v32c0 14-11 21-24 25C14 56 3 49 3 35z" fill="#234e8a"/><path d="M3 29h48" stroke="#fff" stroke-width="4"/><path d="M15 24V13h5v4h4v-4h6v4h4v-4h5v11z" fill="#e9c15b"/><path d="M12 40q7-5 15 0t15 0" stroke="#fff" stroke-width="3" fill="none"/></svg><div style="font-size:19px;letter-spacing:.07em;margin-top:5px">VALBROOK COUNCIL</div><span class="s">Local finance office</span></div>
    <div class="row" style="margin-top:26px"><div class="s">Notice reference: 26 99 120 0457<br>Plot: section B no. 218</div><div style="width:230px">${person}</div></div><h1 style="margin-top:26px;font-size:22px">Property tax 2026</h1><p>Notice issued on 18 September 2026</p>
    <div style="border:2px solid #234e8a;padding:16px 20px;margin:16px 0" class="row"><div>Amount to pay no later than<br><b>15 October 2026</b></div><div style="font-size:31px;font-weight:700;color:#234e8a">€912.00</div></div>
    <table style="font-size:12.5px"><tr><th>Breakdown</th><th class="r">Base</th><th class="r">Rate</th><th class="r">Tax</th></tr>${tr(["Town", "2,140", "31.20%", "€668"], 3)}${tr(["District", "2,140", "3.50%", "€75"], 3)}${tr(["Waste collection", "2,140", "7.90%", "€169"], 3)}${tr(["<b>Total</b>", "", "", "<b>€912</b>"], 3)}</table><p style="margin-top:22px">You can pay by direct debit, by bank transfer or at the town hall, from Tuesday to Saturday morning.</p><div class="foot">Valbrook Council, 1 Fountain Square, Valbrook VB1 1FS. Page 1 of 4</div></div>`,

  105: `<div class="p"><div class="row" style="align-items:center;border-bottom:3px solid #2b7a78;padding-bottom:16px"><div style="font:700 25px Georgia;color:#2b7a78">Horizon <i>Mutual</i></div><b style="color:#2b7a78">Health</b></div><div class="row" style="margin-top:28px"><div><h1>Refund statement</h1>4 September 2026<br><span class="s">Member no. 33 890 214</span></div><div style="width:220px">${person}</div></div>
    <p style="margin-top:28px">Hello,<br>We have transferred <b>€46.30</b> to your account ending in 4471.</p><table style="margin-top:18px"><tr style="background:#e4f1f0"><th>Care</th><th>Date</th><th class="r">Cost</th><th class="r">Refunded</th></tr>${tr(["Doctor's appointment", "24 Aug 2026", "€30.00", "€9.00"], 2)}${tr(["Pharmacy", "24 Aug 2026", "€18.70", "€12.30"], 2)}${tr(["Dental care", "27 Aug 2026", "€43.40", "€25.00"], 2)}${tr(["<b>Total</b>", "", "<b>€92.10</b>", "<b>€46.30</b>"], 2)}</table><h2>Any questions?</h2><p>Write to us from your member account. We reply within two working days.</p><div class="foot">Horizon Mutual, 8 Market Square, Valbrook VB1 1MS.</div></div>`,

  // Photographed till receipt
  106: `<div class="p" style="background:linear-gradient(115deg,#8d7358,#a98c6c 45%,#836a51);padding:0"><div style="position:absolute;left:150px;top:38px;width:490px;height:1060px;background:linear-gradient(95deg,#f1eee6,#fcfaf5 40%,#ece8de);box-shadow:0 14px 34px #0007;transform:rotate(-1.6deg);padding:38px 40px;font:19px/1.55 Menlo,'Courier New',monospace;color:#33312d"><div style="text-align:center"><b style="font-size:27px">PAPYRUS BOOKS</b><br>22 High Street<br>VALBROOK VB1 3HS<br><br>12 AUG 2026 &nbsp; 16:42<br>RECEIPT 004518 &nbsp; TILL 2</div><hr style="border:0;border-top:2px dashed #777;margin:20px 0">
    <div class="row"><span>E-READER 7" BLACK</span><span>119.00</span></div><div class="row"><span>E-READER CASE</span><span>10.90</span></div><hr style="border:0;border-top:2px dashed #777;margin:20px 0"><div class="row" style="font-size:27px;font-weight:700"><span>TOTAL EUR</span><span>129.90</span></div><div class="row"><span>CARD</span><span>129.90</span></div><div class="row"><span>INCL. VAT 20%</span><span>21.65</span></div><br><div style="text-align:center">2-YEAR WARRANTY<br>KEEP THIS RECEIPT<br><br><svg width="330" height="84">${Array.from({ length: 62 }, (_, i) => `<rect x="${i * 5.3}" width="${[1.5, 3, 2, 4][(i * 7 + (i >> 2)) % 4]}" height="84" fill="#33312d"/>`).join("")}</svg><br>THANK YOU</div></div></div>`,

  107: `<div class="p"><div class="row" style="align-items:center"><div class="row" style="gap:13px;align-items:center">${sun}<b style="font-size:20px;color:#12406b">Valley Energy</b></div><span class="s">Contract no. VE-7204118</span></div><h1 style="margin-top:34px;font-size:27px;color:#12406b">Electricity supply contract</h1><p>Specific terms, 2 June 2026</p><table style="margin:18px 0"><tr><th colspan="2">Customer and property</th></tr>${tr(["Customer", "Camille Morel"])}${tr(["Address", "14 Tanner Street, Valbrook VB1 2TN"])}${tr(["Power", "6 kVA"])}${tr(["Plan", "Day and night rates"])}${tr(["Start date", "15 June 2026"])}</table>
    <h2>1. Purpose</h2><p>This contract sets out how Valley Energy supplies electricity to the property named above, for household use.</p><h2>2. Term and cancellation</h2><p>The contract has no end date. The customer can end it at any time and free of charge, by letter or from their online account.</p><h2>3. Prices</h2><p>Prices are listed in the attached price sheet. Any change is announced at least one month in advance.</p><div class="row" style="margin-top:26px"><div>For Valley Energy<br><span class="sign">P. Aubrey</span></div><div>The customer<br><span class="sign">C. Morel</span></div></div><div class="foot">Valley Energy Cooperative, 3 Mill Quay, Saint Aubrey SA4 1MQ. Page 1 of 6</div></div>`,

  // Scanned form: grey paper, slight skew, handwriting and a stamp
  108: `<div class="p" style="background:#e7e5df;padding:0"><div class="serif" style="position:absolute;inset:14px 10px 10px 16px;background:#faf8f1;transform:rotate(.7deg);padding:46px 54px"><div class="row"><div>Valbrook Council<br><b style="font-size:20px">Public library</b></div><div class="s r">5 School Street<br>Valbrook VB1 2SS</div></div><h1 style="text-align:center;margin:38px 0 30px;font-size:25px">Registration form</h1>${[["Last name", "Morel"], ["First name", "Camille"], ["Address", "14 Tanner Street"], ["Town", "Valbrook"], ["Date", "14 May 2026"]].map(([k, v]) => `<div style="display:flex;align-items:end;margin-bottom:17px"><span style="width:110px">${k}</span><span style="flex:1;border-bottom:1px dotted #666;font:27px/1 'Bradley Hand','Segoe Print',cursive;color:#26386e;padding-left:12px">${v}</span></div>`).join("")}
    <p style="margin-top:30px">☒ Adult &nbsp;&nbsp; ☐ Under 18 &nbsp;&nbsp; ☐ Organisation</p><p>I agree to follow the library rules and to return borrowed items within four weeks.</p><div class="row" style="margin-top:40px"><div>Signature<br><span class="sign">C. Morel</span></div><div style="border:3px solid #a33a3acc;color:#a33a3acc;border-radius:8px;padding:11px 18px;transform:rotate(-9deg);font:700 15px/1.4 Helvetica;text-align:center;height:72px">LIBRARY<br>REGISTERED 14 MAY 2026</div></div></div></div>`,
};

export async function renderDemoDocs(browser: Browser): Promise<Map<number, DemoFile>> {
  const page = await browser.newPage({ viewport: { width: 794, height: 1122 } });
  const files = new Map<number, DemoFile>();
  for (const [id, body] of Object.entries(html)) {
    await page.setContent(`<!doctype html><html lang="en"><meta charset="utf-8"><style>${css}</style><body>${body}</body></html>`);
    files.set(Number(id), { thumb: await page.screenshot(), pdf: await page.pdf({ preferCSSPageSize: true, printBackground: true }) });
  }
  await page.close();
  return files;
}
