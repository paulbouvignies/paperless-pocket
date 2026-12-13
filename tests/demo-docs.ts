// Realistic-looking but entirely fictional documents for the README screenshots.
// Companies, people, addresses and amounts are invented. Chromium renders each one
// to a PDF and a thumbnail. Keys are the document ids of tests/mock-api.ts.
import type { Browser } from "@playwright/test";
import type { DemoFile } from "./mock-api";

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
const person = `Camille Morel<br>14 rue des Tanneurs<br>99120 Valbrune`;
const tr = (cells: string[], right = 1) => `<tr>${cells.map((c, i) => `<td class="${i >= cells.length - right ? "r" : ""}">${c}</td>`).join("")}</tr>`;

const sun = `<svg width="46" height="46" viewBox="0 0 46 46"><circle cx="23" cy="23" r="23" fill="#f3b61f"/><path d="M26 7 13 26h9l-3 13 14-20h-9z" fill="#fff"/></svg>`;
const usage = [212, 238, 221, 184, 152, 131, 118, 109, 126, 148, 176, 203];
const months = "NDJFMAMJJASO";
const bars = `<svg width="310" height="126">${usage
  .map((v, i) => `<rect x="${i * 26 + 2}" y="${106 - v * 0.4}" width="17" height="${v * 0.4}" rx="2" fill="${i === 11 ? "#f3b61f" : "#c9d8e8"}"/><text x="${i * 26 + 10}" y="121" font-size="9" text-anchor="middle" fill="#666c75">${months[i]}</text>`)
  .join("")}</svg>`;

const html: Record<number, string> = {
  101: `<div class="p"><div style="position:absolute;inset:0 0 auto 0;height:9px;background:#12406b"></div>
    <div class="row"><div class="row" style="gap:13px;align-items:center">${sun}<div><b style="font-size:20px;color:#12406b">Énergie du Val</b><br><span class="s">Fournisseur d'électricité</span></div></div>
    <div class="s r">Service clients, du lundi au samedi<br><b style="font-size:14px;color:#12406b">01 99 00 27 40</b><br>energie-du-val.example</div></div>
    <div class="row" style="margin-top:34px"><div><h1 style="color:#12406b">Votre facture d'électricité</h1>du 28 octobre 2026<br><span class="s">N° de facture 2026-10-448172<br>N° de client 7 204 118 · Compteur 0941 22</span></div><div style="padding-top:34px;width:230px">${person}</div></div>
    <div class="row" style="margin-top:28px;background:#eef4fa;border-radius:10px;padding:20px 24px;align-items:center"><div><b>Montant à payer</b><br><span class="s">Prélèvement le 12 novembre 2026 sur votre compte<br>se terminant par 4471</span></div><div style="font-size:35px;font-weight:700;color:#12406b">84,20 €</div></div>
    <div class="row" style="margin-top:8px"><div style="flex:1"><h2>Le détail en bref</h2><table>${tr(["Abonnement", "13,08 €"])}${tr(["Consommation, 203 kWh", "43,97 €"])}${tr(["Taxes et contributions", "13,12 €"])}${tr(["TVA", "14,03 €"])}${tr(["<b>Total TTC</b>", "<b>84,20 €</b>"])}</table></div>
    <div><h2>Votre consommation sur 12 mois, en kWh</h2>${bars}<div class="s">4 % de moins qu'en octobre 2025</div></div></div>
    <h2>Relevé de votre compteur</h2><table><tr><th>Période</th><th class="r">Ancien index</th><th class="r">Nouvel index</th><th class="r">Consommation</th></tr>${tr(["Heures pleines, du 27/09 au 26/10", "18 402", "18 539", "137 kWh"], 3)}${tr(["Heures creuses, du 27/09 au 26/10", "9 866", "9 932", "66 kWh"], 3)}</table>
    <h2>Bon à savoir</h2><p>Votre prochain relevé est prévu vers le 26 novembre. Si votre compteur n'est pas accessible, vous pouvez transmettre votre index depuis votre espace client jusqu'au 24 novembre.</p>
    <div class="foot">Énergie du Val, société coopérative, 3 quai du Moulin, 99100 Saint-Aubrac. En cas de retard de paiement, des pénalités peuvent s'appliquer. Page 1 sur 2</div></div>
    <div class="p"><h1 style="color:#12406b">Détail de votre facture</h1><span class="s">N° 2026-10-448172</span><h2>Abonnement et consommation</h2><table><tr><th>Désignation</th><th class="r">Quantité</th><th class="r">Prix unitaire HT</th><th class="r">Montant HT</th></tr>${tr(["Abonnement 6 kVA", "1 mois", "13,08 €", "13,08 €"], 3)}${tr(["Heures pleines", "137 kWh", "0,2310 €", "31,65 €"], 3)}${tr(["Heures creuses", "66 kWh", "0,1867 €", "12,32 €"], 3)}</table>
    <h2>Comment lire votre facture</h2><p>L'abonnement couvre la mise à disposition de la puissance souscrite. La consommation correspond à la différence entre deux relevés de votre compteur.</p><div class="foot">Énergie du Val, 3 quai du Moulin, 99100 Saint-Aubrac. Page 2 sur 2</div></div>`,

  102: `<div class="p serif"><div class="row" style="align-items:center;border-bottom:3px solid #2b7a78;padding-bottom:16px"><div style="font:700 25px Georgia;color:#2b7a78">Mutuelle <i>Horizon</i></div><div class="s r">Agence de Valbrune<br>8 place du Marché, 99120 Valbrune</div></div>
    <div class="row" style="margin-top:30px"><div class="s">Contrat habitation n° H 33 890 214<br>Dossier suivi par L. Garnier</div><div style="width:230px">${person}</div></div>
    <p style="margin-top:30px" class="r">Valbrune, le 21 octobre 2026</p><h1 style="text-align:center;border:1px solid #23262b;padding:13px;margin:22px 0 28px;font-size:20px">Attestation d'assurance habitation</h1>
    <p>Nous soussignés, Mutuelle Horizon, attestons que Camille Morel est titulaire du contrat habitation n° H 33 890 214, en vigueur pour le logement situé au 14 rue des Tanneurs, 99120 Valbrune.</p><p>Ce contrat garantit notamment&nbsp;:</p><ul><li>la responsabilité civile de l'occupant&nbsp;;</li><li>les dommages causés par l'incendie, l'explosion et le dégât des eaux&nbsp;;</li><li>le vol et le vandalisme&nbsp;;</li><li>les événements climatiques.</li></ul><p>La présente attestation est valable du 1<sup>er</sup> novembre 2026 au 31 octobre 2027, sous réserve du paiement des cotisations.</p><p>Elle est délivrée pour servir et valoir ce que de droit.</p>
    <div class="r" style="margin-top:34px">Pour la Mutuelle Horizon<br><span class="sign">L. Garnier</span></div><div class="foot">Mutuelle Horizon, 8 place du Marché, 99120 Valbrune.</div></div>`,

  103: `<div class="p"><div class="row" style="align-items:center"><div style="font-size:19px;font-weight:700;letter-spacing:-.02em;color:#5a3d7a"><span style="display:inline-block;width:22px;height:22px;background:#5a3d7a;border-radius:50% 50% 50% 0;margin-right:9px;vertical-align:-4px"></span>Banque des Tilleuls</div><div class="s r">Agence 0214 Valbrune<br>Votre conseiller&nbsp;: T. Vasseur</div></div>
    <div class="row" style="margin-top:28px"><div><h1>Relevé de compte</h1>du 1<sup>er</sup> au 30 septembre 2026<br><span class="s">Compte courant n° •••• •••• 4471</span></div><div style="width:220px">${person}</div></div>
    <table style="margin-top:26px"><tr style="background:#5a3d7a"><th style="color:#fff">Date</th><th style="color:#fff">Opération</th><th class="r" style="color:#fff">Débit</th><th class="r" style="color:#fff">Crédit</th></tr>${[
      ["01/09", "<b>Solde précédent</b>", "", "<b>876,14</b>"], ["02/09", "Prélèvement Régie des eaux", "31,40", ""], ["03/09", "Carte Boulangerie Lenoir", "8,60", ""], ["04/09", "Virement reçu Mutuelle Horizon", "", "46,30"], ["05/09", "Virement loyer", "640,00", ""], ["08/09", "Carte Marché des Halles", "57,25", ""], ["11/09", "Carte Cinéma Le Rex", "17,80", ""], ["12/09", "Prélèvement Énergie du Val", "79,64", ""], ["15/09", "Carte Garage Pons", "214,00", ""], ["18/09", "Carte Librairie Papyrus", "23,90", ""], ["21/09", "Retrait distributeur Valbrune", "60,00", ""], ["24/09", "Prélèvement téléphone", "19,99", ""], ["28/09", "Virement reçu salaire", "", "1 915,00"], ["29/09", "Virement épargne", "400,00", ""], ["30/09", "Carte Épicerie du Pont", "42,31", ""],
    ].map((c) => tr(c, 2)).join("")}</table><div class="row" style="margin-top:20px;background:#f3eff7;padding:15px 18px;border-radius:6px;font-size:16px"><b>Solde au 30 septembre 2026</b><b>+ 1 242,55 €</b></div><div class="foot">Banque des Tilleuls. Vous disposez de deux mois pour contester une opération. Page 1 sur 2</div></div>`,

  104: `<div class="p serif"><div style="text-align:center"><svg width="54" height="62" viewBox="0 0 54 62"><path d="M3 3h48v32c0 14-11 21-24 25C14 56 3 49 3 35z" fill="#234e8a"/><path d="M3 29h48" stroke="#fff" stroke-width="4"/><path d="M15 24V13h5v4h4v-4h6v4h4v-4h5v11z" fill="#e9c15b"/><path d="M12 40q7-5 15 0t15 0" stroke="#fff" stroke-width="3" fill="none"/></svg><div style="font-size:19px;letter-spacing:.07em;margin-top:5px">MAIRIE DE VALBRUNE</div><span class="s">Service des finances locales</span></div>
    <div class="row" style="margin-top:26px"><div class="s">Référence de l'avis&nbsp;: 26 99 120 0457<br>Parcelle&nbsp;: section B n° 218</div><div style="width:230px">${person}</div></div><h1 style="margin-top:26px;font-size:22px">Taxe foncière 2026</h1><p>Avis établi le 18 septembre 2026</p>
    <div style="border:2px solid #234e8a;padding:16px 20px;margin:16px 0" class="row"><div>Somme à payer au plus tard le<br><b>15 octobre 2026</b></div><div style="font-size:31px;font-weight:700;color:#234e8a">912,00 €</div></div>
    <table style="font-size:12.5px"><tr><th>Répartition</th><th class="r">Base</th><th class="r">Taux</th><th class="r">Cotisation</th></tr>${tr(["Commune", "2 140", "31,20 %", "668 €"], 3)}${tr(["Intercommunalité", "2 140", "3,50 %", "75 €"], 3)}${tr(["Ordures ménagères", "2 140", "7,90 %", "169 €"], 3)}${tr(["<b>Total</b>", "", "", "<b>912 €</b>"], 3)}</table><p style="margin-top:22px">Vous pouvez régler cette somme par prélèvement, par virement ou au guichet de la mairie, du mardi au samedi matin.</p><div class="foot">Mairie de Valbrune, 1 place de la Fontaine, 99120 Valbrune. Page 1 sur 4</div></div>`,

  105: `<div class="p"><div class="row" style="align-items:center;border-bottom:3px solid #2b7a78;padding-bottom:16px"><div style="font:700 25px Georgia;color:#2b7a78">Mutuelle <i>Horizon</i></div><b style="color:#2b7a78">Santé</b></div><div class="row" style="margin-top:28px"><div><h1>Décompte de remboursement</h1>4 septembre 2026<br><span class="s">N° d'adhérent 33 890 214</span></div><div style="width:220px">${person}</div></div>
    <p style="margin-top:28px">Bonjour,<br>Nous avons effectué un virement de <b>46,30 €</b> sur votre compte se terminant par 4471.</p><table style="margin-top:18px"><tr style="background:#e4f1f0"><th>Soins</th><th>Date</th><th class="r">Dépense</th><th class="r">Remboursé</th></tr>${tr(["Consultation généraliste", "24/08/2026", "30,00 €", "9,00 €"], 2)}${tr(["Pharmacie", "24/08/2026", "18,70 €", "12,30 €"], 2)}${tr(["Soins dentaires", "27/08/2026", "43,40 €", "25,00 €"], 2)}${tr(["<b>Total</b>", "", "<b>92,10 €</b>", "<b>46,30 €</b>"], 2)}</table><h2>Une question ?</h2><p>Écrivez-nous depuis votre espace adhérent, nous répondons sous deux jours ouvrés.</p><div class="foot">Mutuelle Horizon, 8 place du Marché, 99120 Valbrune.</div></div>`,

  // Photographed till receipt
  106: `<div class="p" style="background:linear-gradient(115deg,#8d7358,#a98c6c 45%,#836a51);padding:0"><div style="position:absolute;left:150px;top:38px;width:490px;height:1060px;background:linear-gradient(95deg,#f1eee6,#fcfaf5 40%,#ece8de);box-shadow:0 14px 34px #0007;transform:rotate(-1.6deg);padding:38px 40px;font:19px/1.55 Menlo,'Courier New',monospace;color:#33312d"><div style="text-align:center"><b style="font-size:27px">LIBRAIRIE PAPYRUS</b><br>22 rue Haute<br>99120 VALBRUNE<br><br>12/08/2026 &nbsp; 16:42<br>TICKET 004518 &nbsp; CAISSE 2</div><hr style="border:0;border-top:2px dashed #777;margin:20px 0">
    <div class="row"><span>LISEUSE 7" NOIRE</span><span>119,00</span></div><div class="row"><span>ETUI LISEUSE</span><span>10,90</span></div><hr style="border:0;border-top:2px dashed #777;margin:20px 0"><div class="row" style="font-size:27px;font-weight:700"><span>TOTAL EUR</span><span>129,90</span></div><div class="row"><span>CARTE BANCAIRE</span><span>129,90</span></div><div class="row"><span>DONT TVA 20 %</span><span>21,65</span></div><br><div style="text-align:center">GARANTIE 2 ANS<br>TICKET A CONSERVER<br><br><svg width="330" height="84">${Array.from({ length: 62 }, (_, i) => `<rect x="${i * 5.3}" width="${[1.5, 3, 2, 4][(i * 7 + (i >> 2)) % 4]}" height="84" fill="#33312d"/>`).join("")}</svg><br>MERCI DE VOTRE VISITE</div></div></div>`,

  107: `<div class="p"><div class="row" style="align-items:center"><div class="row" style="gap:13px;align-items:center">${sun}<b style="font-size:20px;color:#12406b">Énergie du Val</b></div><span class="s">Contrat n° EV-7204118</span></div><h1 style="margin-top:34px;font-size:27px;color:#12406b">Contrat de fourniture d'électricité</h1><p>Conditions particulières, 2 juin 2026</p><table style="margin:18px 0"><tr><th colspan="2">Titulaire et logement</th></tr>${tr(["Titulaire", "Camille Morel"])}${tr(["Adresse", "14 rue des Tanneurs, 99120 Valbrune"])}${tr(["Puissance souscrite", "6 kVA"])}${tr(["Option", "Heures pleines, heures creuses"])}${tr(["Date d'effet", "15 juin 2026"])}</table>
    <h2>Article 1. Objet</h2><p>Le présent contrat définit les conditions dans lesquelles Énergie du Val fournit de l'électricité au logement désigné ci-dessus, pour un usage domestique.</p><h2>Article 2. Durée et résiliation</h2><p>Le contrat est conclu pour une durée indéterminée. Le titulaire peut y mettre fin à tout moment et sans frais, par courrier ou depuis son espace client.</p><h2>Article 3. Prix</h2><p>Les prix applicables figurent dans la grille tarifaire jointe. Toute évolution est annoncée au moins un mois à l'avance.</p><div class="row" style="margin-top:26px"><div>Pour Énergie du Val<br><span class="sign">P. Aubry</span></div><div>Le titulaire<br><span class="sign">C. Morel</span></div></div><div class="foot">Énergie du Val, 3 quai du Moulin, 99100 Saint-Aubrac. Page 1 sur 6</div></div>`,

  // Scanned form: grey paper, slight skew, handwriting and a stamp
  108: `<div class="p" style="background:#e7e5df;padding:0"><div class="serif" style="position:absolute;inset:14px 10px 10px 16px;background:#faf8f1;transform:rotate(.7deg);padding:46px 54px"><div class="row"><div>Mairie de Valbrune<br><b style="font-size:20px">Bibliothèque municipale</b></div><div class="s r">5 rue de l'École<br>99120 Valbrune</div></div><h1 style="text-align:center;margin:38px 0 30px;font-size:25px">Fiche d'inscription</h1>${[["Nom", "Morel"], ["Prénom", "Camille"], ["Adresse", "14 rue des Tanneurs"], ["Commune", "Valbrune"], ["Date", "14 mai 2026"]].map(([k, v]) => `<div style="display:flex;align-items:end;margin-bottom:17px"><span style="width:110px">${k}</span><span style="flex:1;border-bottom:1px dotted #666;font:27px/1 'Bradley Hand','Segoe Print',cursive;color:#26386e;padding-left:12px">${v}</span></div>`).join("")}
    <p style="margin-top:30px">☒ Adulte &nbsp;&nbsp; ☐ Moins de 18 ans &nbsp;&nbsp; ☐ Collectivité</p><p>Je m'engage à respecter le règlement de la bibliothèque et à rendre les documents empruntés dans un délai de quatre semaines.</p><div class="row" style="margin-top:40px"><div>Signature<br><span class="sign">C. Morel</span></div><div style="border:3px solid #a33a3acc;color:#a33a3acc;border-radius:8px;padding:11px 18px;transform:rotate(-9deg);font:700 15px/1.4 Helvetica;text-align:center;height:72px">BIBLIOTHÈQUE<br>INSCRIT LE 14 MAI 2026</div></div></div></div>`,
};

export async function renderDemoDocs(browser: Browser): Promise<Map<number, DemoFile>> {
  const page = await browser.newPage({ viewport: { width: 794, height: 1122 } });
  const files = new Map<number, DemoFile>();
  for (const [id, body] of Object.entries(html)) {
    await page.setContent(`<!doctype html><html lang="fr"><meta charset="utf-8"><style>${css}</style><body>${body}</body></html>`);
    files.set(Number(id), { thumb: await page.screenshot(), pdf: await page.pdf({ preferCSSPageSize: true, printBackground: true }) });
  }
  await page.close();
  return files;
}
