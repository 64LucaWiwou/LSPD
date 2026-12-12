// Envoie les notifications du site sur les téléphones (et ordinateurs) inscrits, via Firebase Cloud Messaging.
// Lancé toutes les 5 minutes par GitHub Actions (.github/workflows/push-notifs.yml).
//
// Secret GitHub : FIREBASE_SERVICE_ACCOUNT (déjà en place).
// Les appareils s'inscrivent depuis le site (Mon profil › Activer les notifications) : collection « pushTokens ».
// La dernière notification traitée est mémorisée dans Firestore (meta/push-notifs) : rien n'est envoyé deux fois.
// Une notification déjà lue sur le site au moment du passage n'est pas envoyée.

import admin from "firebase-admin";

function fail(msg) { console.error("Erreur : " + msg); process.exit(1); }
const saJson = process.env.FIREBASE_SERVICE_ACCOUNT;
if (!saJson) fail("le secret FIREBASE_SERVICE_ACCOUNT est vide.");
let serviceAccount;
try { serviceAccount = JSON.parse(saJson); } catch { fail("FIREBASE_SERVICE_ACCOUNT n'est pas un JSON valide."); }
admin.initializeApp({ credential: admin.credential.cert(serviceAccount) });
const db = admin.firestore(), fcm = admin.messaging();
const SITE = "https://64lucawiwou.github.io/LSPD/";
const stateRef = db.doc("meta/push-notifs");

const st = await stateRef.get();
if (!st.exists) { await stateRef.set({ lastAt: Date.now() }); console.log("Première exécution : départ maintenant."); process.exit(0); }
const lastAt = Number(st.data().lastAt) || Date.now();

// on garde 2 minutes de marge pour ne rien rater, les doublons sont écartés grâce aux ids déjà envoyés
const snap = await db.collection("notifications").where("createdAt", ">", lastAt - 120000).orderBy("createdAt").limit(400).get();
const sentIds = new Set(st.data().sentIds || []);
const todo = snap.docs.filter(d => !sentIds.has(d.id));
let newest = lastAt;
snap.docs.forEach(d => { newest = Math.max(newest, Number(d.data().createdAt) || 0); });

const tokensByAgent = {};
async function tokensOf(agentId) {
  if (!tokensByAgent[agentId]) tokensByAgent[agentId] = (await db.collection("pushTokens").where("agentId", "==", agentId).get()).docs.map(d => d.id);
  return tokensByAgent[agentId];
}

let sent = 0, removed = 0;
for (const d of todo) {
  const n = d.data();
  if (n.read === true || !n.agentId || typeof n.text !== "string") continue;
  const tokens = await tokensOf(n.agentId);
  if (!tokens.length) continue;
  const link = typeof n.link === "string" && /^[A-Za-z0-9_-]{1,60}$/.test(n.link) ? SITE + "#" + n.link : SITE;
  const res = await fcm.sendEachForMulticast({
    tokens,
    webpush: {
      notification: { title: "LSPD — Centre de commandement", body: n.text.slice(0, 240), icon: SITE + "assets/icons/icon-192.png", badge: SITE + "assets/icons/badge-96.png" },
      data: { link, tag: "n-" + d.id },
      fcmOptions: { link },
      headers: { Urgency: "high", TTL: "86400" },
    },
  });
  sent += res.successCount;
  // appareils désinscrits ou jetons expirés : on les retire
  await Promise.all(res.responses.map(async (r, i) => {
    const code = r.error && r.error.code;
    if (code === "messaging/registration-token-not-registered" || code === "messaging/invalid-registration-token" || code === "messaging/invalid-argument") {
      await db.doc("pushTokens/" + tokens[i]).delete().catch(() => {}); removed++;
      tokensByAgent[n.agentId] = tokensByAgent[n.agentId].filter(t => t !== tokens[i]);
    } else if (r.error) console.error("Envoi refusé :", code || r.error.message);
  }));
}

const recent = snap.docs.filter(d => (Number(d.data().createdAt) || 0) > newest - 120000).map(d => d.id).slice(-300);
await stateRef.set({ lastAt: newest, sentIds: recent });
const nTok = (await db.collection("pushTokens").count().get()).data().count;
console.log(nTok + " appareil(s) inscrit(s) · " + todo.length + " notification(s) à traiter · " + sent + " envoi(s) · " + removed + " appareil(s) retiré(s)");
