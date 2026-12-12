// Corrige un nom mal écrit partout dans la base (PPA, examinateurs, fiches, remarques, blâmes, armes…).
// Le nom à corriger se règle dans scripts/maintenance/fix-name.json ; la correction se lance toute seule
// quand ce fichier change sur GitHub (.github/workflows/fix-name.yml).
// Le journal de sécurité n'est pas réécrit : on y ajoute seulement une ligne qui trace la correction.

import { readFileSync } from "node:fs";
import admin from "firebase-admin";

function fail(msg) { console.error("Erreur : " + msg); process.exit(1); }
const cfg = JSON.parse(readFileSync("scripts/maintenance/fix-name.json", "utf8"));
const OLD = String(cfg.ancien || "").trim(), NEW = String(cfg.nouveau || "").trim();
if (OLD.length < 3 || !NEW || OLD === NEW) fail("scripts/maintenance/fix-name.json : « ancien » et « nouveau » doivent être remplis et différents.");
let sa; try { sa = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT || ""); } catch { fail("secret FIREBASE_SERVICE_ACCOUNT absent ou invalide."); }

admin.initializeApp({ credential: admin.credential.cert(sa) });
const db = admin.firestore();

// remplace dans les textes uniquement (pas dans les dates ni les identifiants techniques)
const isPlain = v => v && typeof v === "object" && (Array.isArray(v) || Object.getPrototypeOf(v) === Object.prototype);
function fix(v) {
  if (typeof v === "string") return v.includes(OLD) ? v.split(OLD).join(NEW) : v;
  if (Array.isArray(v)) return v.map(fix);
  if (isPlain(v)) { const o = {}; for (const [k, x] of Object.entries(v)) o[k] = fix(x); return o; }
  return v;
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const COLLECTIONS = ["ppa", "agents", "civils", "entries", "blames", "notifications", "accounts", "config"];
let docs = 0; const detail = [];
for (const col of COLLECTIONS) {
  const snap = await db.collection(col).get();
  let n = 0;
  for (const d of snap.docs) {
    const data = d.data(), patch = {};
    for (const [k, v] of Object.entries(data)) { const f = fix(v); if (!same(f, v)) patch[k] = f; }
    if (Object.keys(patch).length) { await d.ref.update(patch); n++; }
  }
  if (n) detail.push(col + " : " + n);
  docs += n;
}

// armes d'un civil rangées sous l'ancien nom : on les déplace sous le nouveau
const civKey = n => "c-" + String(n).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 80);
const oldRef = db.doc("civils/" + civKey(OLD)), newRef = db.doc("civils/" + civKey(NEW));
const o = await oldRef.get();
if (o.exists) {
  const nw = await newRef.get();
  const weapons = [...((nw.exists && nw.data().weapons) || []), ...(o.data().weapons || [])];
  await newRef.set({ ...(nw.exists ? nw.data() : {}), name: NEW, weapons });
  await oldRef.delete();
  detail.push("armes du civil déplacées");
}

const summary = "« " + OLD + " » remplacé par « " + NEW + " » dans " + docs + " document(s)" + (detail.length ? " (" + detail.join(", ") + ")" : "");
console.log(summary);
await db.collection("audit").add({ action: "Correction de nom dans la base", target: summary.slice(0, 200), by: "github-actions", byName: "Correction automatique", uid: "github-actions", at: admin.firestore.FieldValue.serverTimestamp() });

const hook = process.env.DISCORD_LOGS_WEBHOOK_URL || process.env.DISCORD_WEBHOOK_URL;
if (hook && /^https:\/\/(discord|discordapp)\.com\/api\/webhooks\//.test(hook)) {
  await fetch(hook, { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username: "LSPD — Centre de commandement", allowed_mentions: { parse: [] }, content: "✏️ Correction terminée : " + summary + "." }) }).catch(() => {});
}
