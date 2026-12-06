// Envoie sur Discord toutes les nouvelles lignes du journal de l'intranet (collection Firestore « audit »).
// Lancé toutes les 5 minutes par GitHub Actions (.github/workflows/discord-logs.yml).
//
// Secrets GitHub (Settings > Secrets and variables > Actions) :
//   FIREBASE_SERVICE_ACCOUNT  : déjà en place (même clé que la rotation du mot de passe)
//   DISCORD_LOGS_WEBHOOK_URL  : webhook du salon Discord des logs
//                               (si absent, les logs partent dans le salon de DISCORD_WEBHOOK_URL)
//
// Le dernier événement envoyé est mémorisé dans Firestore (meta/discord-logs) : rien n'est envoyé deux fois,
// et si Discord ne répond pas, les événements partiront au passage suivant.

import admin from "firebase-admin";

function fail(msg) { console.error("Erreur : " + msg); process.exit(1); }

const saJson = process.env.FIREBASE_SERVICE_ACCOUNT;
const webhook = process.env.DISCORD_LOGS_WEBHOOK_URL || process.env.DISCORD_WEBHOOK_URL;
if (!saJson) fail("le secret FIREBASE_SERVICE_ACCOUNT est vide.");
if (!webhook || !/^https:\/\/(discord|discordapp)\.com\/api\/webhooks\//.test(webhook)) fail("aucun webhook Discord valide (DISCORD_LOGS_WEBHOOK_URL).");
let serviceAccount;
try { serviceAccount = JSON.parse(saJson); } catch { fail("FIREBASE_SERVICE_ACCOUNT n'est pas un JSON valide."); }

admin.initializeApp({ credential: admin.credential.cert(serviceAccount) });
const db = admin.firestore();
const stateRef = db.doc("meta/discord-logs");

async function discord(payload) {
  for (let attempt = 1; attempt <= 4; attempt++) {
    const r = await fetch(webhook + "?wait=true", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
    if (r.ok) return true;
    if (r.status === 429) { const s = Number(r.headers.get("retry-after")) || 2; await new Promise(res => setTimeout(res, s * 1000)); continue; }
    console.error("Discord a répondu " + r.status);
    await new Promise(res => setTimeout(res, 2000 * attempt));
  }
  return false;
}

// texte venant du site : pas de mise en forme Discord ni de mentions (@everyone…)
const clean = v => String(v ?? "").replace(/[\\*_`~|>#]/g, m => "\\" + m).replace(/@/g, "@​").replace(/\s+/g, " ").trim();
const heure = ts => ts.toDate().toLocaleString("fr-BE", { timeZone: "Europe/Brussels", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
function icone(action) {
  const a = action.toLowerCase();
  if (a.includes("connexion")) return "🔑";
  if (a.includes("blâme")) return "⚠️";
  if (a.includes("supprim") || a.includes("retiré") || a.includes("retrait")) return "🗑️";
  if (a.includes("mot de passe")) return "🔐";
  if (a.includes("compte") || a.includes("accordé") || a.includes("copropriétaire")) return "👤";
  if (a.includes("grade")) return "⬆️";
  if (a.includes("ppa") || a.includes("arme")) return "🎯";
  if (a.includes("formation") || a.includes("module")) return "🎓";
  if (a.includes("remarque")) return "📝";
  if (a.includes("question")) return "❓";
  return "•";
}

// première exécution : on démarre maintenant, sans renvoyer tout l'historique
const st = await stateRef.get();
if (!st.exists) {
  await stateRef.set({ lastAt: admin.firestore.Timestamp.now(), lastIds: [] });
  await discord({ username: "Logs Intranet LSPD", content: "✅ Les logs de l'intranet arrivent maintenant dans ce salon (toutes les 5 minutes environ).", allowed_mentions: { parse: [] } });
  console.log("Première exécution : point de départ enregistré.");
  process.exit(0);
}
const { lastAt, lastIds = [] } = st.data();

const snap = await db.collection("audit").where("at", ">=", lastAt).orderBy("at").limit(400).get();
// la rotation horaire du mot de passe a déjà son propre message : on ne la répète pas ici
const items = snap.docs.filter(d => !lastIds.includes(d.id)).map(d => ({ id: d.id, ...d.data() }))
  .filter(x => x.at && typeof x.at.toDate === "function");
if (!items.length) { console.log("Rien de nouveau."); process.exit(0); }

const lineOf = x => icone(String(x.action || "")) + " `" + heure(x.at) + "` **" + clean(x.byName || x.by || "?") + "** · " + clean(x.action) + (x.target ? " : " + clean(x.target) : "");

// regroupe les lignes en messages de moins de 3 800 caractères
const chunks = [];let cur = [];let len = 0;
for (const x of items) {
  const show = x.uid !== "github-actions";
  const line = show ? lineOf(x).slice(0, 500) : null;
  if (line && len + line.length + 1 > 3800 && cur.length) { chunks.push(cur); cur = []; len = 0; }
  cur.push({ x, line }); if (line) len += line.length + 1;
}
if (cur.length) chunks.push(cur);

let sent = 0, stAt = lastAt, stIds = lastIds;
for (const c of chunks) {
  const lines = c.filter(e => e.line).map(e => e.line);
  if (lines.length) {
    const ok = await discord({
      username: "Logs Intranet LSPD",
      allowed_mentions: { parse: [] },
      embeds: [{ title: "📋 Journal de l'intranet", description: lines.join("\n"), color: 0xe0b44a,
        footer: { text: lines.length + (lines.length > 1 ? " événements" : " événement") } }],
    });
    if (!ok) { console.error("Envoi interrompu : la suite partira au prochain passage."); break; }
    sent += lines.length;
  }
  // mémorise le dernier événement traité (et ceux qui ont exactement la même heure)
  const last = c[c.length - 1].x.at;
  const sameIds = c.filter(e => e.x.at.isEqual(last)).map(e => e.x.id);
  stIds = [...new Set([...(last.isEqual(stAt) ? stIds : []), ...sameIds])].slice(-200);stAt = last;
  await stateRef.set({ lastAt: stAt, lastIds: stIds });
}
console.log(sent + " événement(s) envoyé(s) sur Discord.");
