// Sauvegarde automatique de l'intranet, envoyée chaque jour en fichier dans le salon Discord « sauvegarde ».
// Lancé une fois par 24 h par GitHub Actions (.github/workflows/discord-backup.yml).
//
// Secrets GitHub (Settings > Secrets and variables > Actions) :
//   FIREBASE_SERVICE_ACCOUNT    : déjà en place
//   DISCORD_BACKUP_WEBHOOK_URL  : webhook du salon Discord « sauvegarde » (salon privé conseillé)
//
// Le fichier a exactement le format de « Télécharger la sauvegarde » du site :
// il s'importe tel quel dans Administration > Sauvegarde > Importer une sauvegarde.
// Les mots de passe (provisoires ou non) n'y sont jamais.

import admin from "firebase-admin";
import { gzipSync } from "node:zlib";

function fail(msg) { console.error("Erreur : " + msg); process.exit(1); }

const saJson = process.env.FIREBASE_SERVICE_ACCOUNT;
const webhook = process.env.DISCORD_BACKUP_WEBHOOK_URL;
if (!saJson) fail("le secret FIREBASE_SERVICE_ACCOUNT est vide.");
if (!webhook || !/^https:\/\/(discord|discordapp)\.com\/api\/webhooks\//.test(webhook))
  fail("le secret DISCORD_BACKUP_WEBHOOK_URL est absent ou n'est pas un webhook Discord.");
let serviceAccount;
try { serviceAccount = JSON.parse(saJson); } catch { fail("FIREBASE_SERVICE_ACCOUNT n'est pas un JSON valide."); }

admin.initializeApp({ credential: admin.credential.cert(serviceAccount) });
const db = admin.firestore();

const list = async c => (await db.collection(c).get()).docs.map(d => ({ id: d.id, ...d.data() }));
const map = async c => { const o = {}; (await db.collection(c).get()).docs.forEach(d => { o[d.id] = d.data(); }); return o; };

const [agents, entries, blames, criteria, ppa, civils, requests, contracts, feedback, ops, evals, ppal, emreq, ppaflags, bcsoAgents, accountsRaw, configSnap] = await Promise.all([
  list("agents"), list("entries"), list("blames"), map("criteria"), list("ppa"), map("civils"),
  list("requests"), list("contracts"), list("feedback"), list("ops"), list("evals"), list("ppal"), list("emreq"), list("ppaflags"), list("bcso_agents"), list("accounts"), db.collection("config").get(),
]);

const config = { formations: [], "exam-ppa": [], "exam-rookie": [], defcon: [], "formation-req": [], equipment: [], defconState: { current: null, until: null } };
configSnap.docs.forEach(d => {
  const x = d.data() || {};
  if (Array.isArray(x.items)) config[d.id] = x.items;
  if (d.id === "defcon") config.defconState = { current: [1, 2, 3, 4, 5].includes(x.current) ? x.current : null, until: typeof x.until === "number" ? x.until : null };
});

// bulletins des formations (formations de base + formations créées)
const bulletinItems = {};
for (const f of ["marie", "henri", "bravo", ...config.formations.map(x => x && x.id).filter(Boolean)]) {
  const l = (await db.collection("bulletins/" + f + "/items").get()).docs.map(d => ({ id: d.id, ...d.data() }));
  if (l.length) bulletinItems[f] = l;
}
const nBul = Object.values(bulletinItems).reduce((t, l) => t + l.length, 0);

const accounts = accountsRaw.map(a => ({ id: a.id, name: a.name, agentId: a.agentId || null, perms: a.perms || {}, disabled: !!a.disabled,
  coowner: !!a.coowner, owner: !!a.owner, mustChange: !!a.mustChange, createdAt: a.createdAt || null }));

const now = new Date();
const data = { site: "LSPD — Centre de commandement", version: 1, exportedAt: now.toISOString(), exportedBy: "Sauvegarde automatique",
  agents, entries, blames, criteria, ppa, civils, requests, config, accounts, contracts, feedback, bulletinItems, ops, evals, ppal, emreq, ppaflags, bcsoAgents };

// dates Firestore -> texte ISO, comme la sauvegarde du site
const json = JSON.stringify(data, (k, v) => v && typeof v.toMillis === "function" ? new Date(v.toMillis()).toISOString() : v, 2);

const p = n => String(n).padStart(2, "0");
const bx = new Date(now.toLocaleString("en-US", { timeZone: "Europe/Brussels" }));
const stamp = bx.getFullYear() + "-" + p(bx.getMonth() + 1) + "-" + p(bx.getDate()) + "_" + p(bx.getHours()) + "h" + p(bx.getMinutes());

// Discord refuse les fichiers de plus de 10 Mo sur un serveur sans boost : on compresse si besoin
let name = "sauvegarde-lspd-" + stamp + ".json", body = Buffer.from(json, "utf8"), zipped = false;
if (body.length > 9.5 * 1024 * 1024) { body = gzipSync(body, { level: 9 }); name += ".gz"; zipped = true; }
if (body.length > 9.5 * 1024 * 1024) fail("la sauvegarde fait " + (body.length / 1048576).toFixed(1) + " Mo même compressée : trop gros pour Discord.");

const kb = n => n < 1048576 ? Math.max(1, Math.round(n / 1024)) + " Ko" : (n / 1048576).toFixed(1) + " Mo";
const content = "💾 **Sauvegarde automatique** du " + bx.toLocaleDateString("fr-BE") + " à " + p(bx.getHours()) + "h" + p(bx.getMinutes()) + "\n" +
  agents.length + " agents · " + entries.length + " remarques · " + blames.length + " blâmes · " + ppa.length + " PPA · " +
  Object.keys(civils).length + " fiches civiles · " + contracts.length + " contrats · " + feedback.length + " suggestions\n" +
  config.formations.length + " formations créées · " + (config["exam-ppa"].length + config["exam-rookie"].length) + " questions ajoutées · " +
  config.equipment.length + " lignes d'équipement · " + nBul + " bulletins · " + ops.length + " notes d'opération · " + evals.length + " évaluations · " + ppal.length + " PPA armes lourdes · " + Object.keys(criteria).length + " listes de modules (" + kb(body.length) + ")\n" +
  (zipped ? "Fichier compressé : décompresse-le (7-Zip, WinRAR…) avant de l'importer.\n" : "") +
  "Pour restaurer : Administration › Sauvegarde › Importer une sauvegarde.";

for (let attempt = 1; attempt <= 4; attempt++) {
  const form = new FormData();
  form.append("payload_json", JSON.stringify({ username: "Sauvegarde LSPD", content, allowed_mentions: { parse: [] }, attachments: [{ id: 0, filename: name }] }));
  form.append("files[0]", new Blob([body], { type: zipped ? "application/gzip" : "application/json" }), name);
  const r = await fetch(webhook + "?wait=true", { method: "POST", body: form });
  if (r.ok) { console.log("Sauvegarde envoyée : " + name + " (" + kb(body.length) + ")"); process.exit(0); }
  if (r.status === 429) { const s = Number(r.headers.get("retry-after")) || 3; await new Promise(res => setTimeout(res, s * 1000)); continue; }
  console.error("Discord a répondu " + r.status + " (essai " + attempt + "/4)");
  if (r.status === 401 || r.status === 404) fail("webhook invalide ou supprimé : recrée-le et remets-le dans DISCORD_BACKUP_WEBHOOK_URL.");
  await new Promise(res => setTimeout(res, 3000 * attempt));
}
fail("Discord n'a pas accepté la sauvegarde après 4 essais.");
