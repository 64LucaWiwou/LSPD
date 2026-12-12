// Supprime de Firebase Authentication les comptes supprimés sur l'intranet.
// Lancé toutes les 10 minutes par GitHub Actions (.github/workflows/auth-cleanup.yml).
//
// 1. File d'attente : quand un admin supprime un compte (ou réinitialise un mot de passe), le site dépose
//    une demande dans Firestore (authDeletions/<uid>). Le script supprime cet utilisateur de Firebase Auth.
// 2. Ménage : les utilisateurs @skyline.local qui ne sont plus reliés à aucun compte de l'intranet
//    (comptes supprimés avant cette fonction) sont supprimés aussi, avec des garde-fous :
//    jamais le propriétaire, jamais un utilisateur créé il y a moins d'une heure, et rien si la liste
//    des comptes est vide ou si le ménage toucherait plus de la moitié des utilisateurs.
//
// Secrets GitHub : FIREBASE_SERVICE_ACCOUNT (déjà en place), DISCORD_LOGS_WEBHOOK_URL ou DISCORD_WEBHOOK_URL (facultatif).

import admin from "firebase-admin";

const OWNER_UID = "x2MJPyuSo3Zvy1GBsHmm0EPMT3m2";
const DOMAIN = "@skyline.local";
function fail(msg) { console.error("Erreur : " + msg); process.exit(1); }

const saJson = process.env.FIREBASE_SERVICE_ACCOUNT;
if (!saJson) fail("le secret FIREBASE_SERVICE_ACCOUNT est vide.");
let serviceAccount;
try { serviceAccount = JSON.parse(saJson); } catch { fail("FIREBASE_SERVICE_ACCOUNT n'est pas un JSON valide."); }
const webhook = process.env.DISCORD_LOGS_WEBHOOK_URL || process.env.DISCORD_WEBHOOK_URL || "";

admin.initializeApp({ credential: admin.credential.cert(serviceAccount) });
const db = admin.firestore();
const auth = admin.auth();

// tous les uid encore utilisés par un compte de l'intranet
const accSnap = await db.collection("accounts").get();
const inUse = new Set(accSnap.docs.map(d => d.get("uid")).filter(Boolean));
inUse.add(OWNER_UID);

const done = [];
async function remove(uid, label) {
  if (!uid || uid === OWNER_UID || inUse.has(uid)) return false;
  try { await auth.deleteUser(uid); }
  catch (e) { if (e.code !== "auth/user-not-found") { console.error("Suppression impossible de " + uid + " : " + e.message); return false; } }
  done.push(label);
  return true;
}

// 1. file d'attente
const queue = await db.collection("authDeletions").get();
for (const d of queue.docs) {
  const x = d.data();
  if (inUse.has(d.id)) { await d.ref.delete(); continue; } // remis en service entre-temps : on ne touche à rien
  await remove(d.id, "@" + (x.login || "?") + " (" + (x.reason || "compte supprimé") + ")");
  await d.ref.delete();
}

// 2. ménage des utilisateurs orphelins
if (accSnap.size > 0) {
  const all = [];
  let page;
  do { page = await auth.listUsers(1000, page && page.pageToken); all.push(...page.users); } while (page.pageToken);
  const hourAgo = Date.now() - 3600e3;
  const orphans = all.filter(u => u.uid !== OWNER_UID && !inUse.has(u.uid) &&
    String(u.email || "").endsWith(DOMAIN) && new Date(u.metadata.creationTime).getTime() < hourAgo);
  if (orphans.length > 5 && orphans.length > all.length / 2) {
    console.error("Ménage annulé par sécurité : " + orphans.length + " utilisateurs sur " + all.length + " seraient supprimés.");
  } else {
    for (const u of orphans) await remove(u.uid, String(u.email).replace(DOMAIN, "").replace(/\.r[a-z0-9]+$/, "") + " (sans compte sur l'intranet)");
  }
}

console.log(done.length ? "Supprimés de Firebase Auth : " + done.join(", ") : "Rien à supprimer.");
if (done.length) {
  await db.collection("audit").add({ uid: "github-actions", by: "github-actions", byName: "Nettoyage automatique", action: "Comptes retirés de Firebase Authentication", target: done.join(", ").slice(0, 200), at: admin.firestore.FieldValue.serverTimestamp() });
  if (/^https:\/\/(discord|discordapp)\.com\/api\/webhooks\//.test(webhook)) {
    const clean = v => String(v).replace(/[\\*_`~|>#]/g, m => "\\" + m).replace(/@/g, "@​");
    await fetch(webhook, { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "LSPD — Centre de commandement", allowed_mentions: { parse: [] },
        embeds: [{ title: "Comptes retirés de Firebase", description: done.map(x => "• " + clean(x)).join("\n").slice(0, 4000), color: 0xe0b44a }] }) }).catch(() => {});
  }
}
