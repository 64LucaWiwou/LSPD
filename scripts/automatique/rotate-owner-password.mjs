// Change automatiquement le mot de passe du compte propriétaire et l'envoie sur Discord.
// Lancé une fois par jour (vers 5 h) par GitHub Actions (.github/workflows/rotate-owner-password.yml).
//
// Secrets GitHub nécessaires (Settings > Secrets and variables > Actions) :
//   FIREBASE_SERVICE_ACCOUNT : contenu complet du fichier JSON de la clé de compte de service Firebase
//   DISCORD_WEBHOOK_URL      : URL du webhook du salon Discord privé
//
// Ordre volontaire : le nouveau mot de passe est d'abord envoyé sur Discord, puis appliqué.
// Si Discord ne répond pas, rien n'est changé : tu ne peux jamais te retrouver bloqué dehors.

import { randomInt } from "node:crypto";
import admin from "firebase-admin";

const OWNER_UID = "x2MJPyuSo3Zvy1GBsHmm0EPMT3m2";
const SITE_URL = "https://64lucawiwou.github.io/LSPD/";

function fail(msg) { console.error("Erreur : " + msg); process.exit(1); }

const saJson = process.env.FIREBASE_SERVICE_ACCOUNT;
const webhook = process.env.DISCORD_WEBHOOK_URL;
if (!saJson) fail("le secret FIREBASE_SERVICE_ACCOUNT est vide.");
if (!webhook || !/^https:\/\/(discord|discordapp)\.com\/api\/webhooks\//.test(webhook)) fail("le secret DISCORD_WEBHOOK_URL est vide ou n'est pas un webhook Discord.");

let serviceAccount;
try { serviceAccount = JSON.parse(saJson); } catch { fail("FIREBASE_SERVICE_ACCOUNT n'est pas un JSON valide (colle le contenu complet du fichier)."); }

// Mot de passe de 20 caractères, sans caractères ambigus, avec au moins un chiffre et un symbole.
function newPassword() {
  const letters = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ";
  const digits = "23456789";
  // pas de « * », « _ », « ~ », « | » ni « ` » : Discord les prend pour de la mise en forme et les fait disparaître
  const symbols = "!@#%&+=?";
  const all = letters + digits + symbols;
  const chars = [digits[randomInt(digits.length)], symbols[randomInt(symbols.length)]];
  while (chars.length < 20) chars.push(all[randomInt(all.length)]);
  for (let i = chars.length - 1; i > 0; i--) { const j = randomInt(i + 1); [chars[i], chars[j]] = [chars[j], chars[i]]; }
  return chars.join("");
}

async function discord(payload) {
  for (let attempt = 1; attempt <= 3; attempt++) {
    const r = await fetch(webhook + "?wait=true", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
    if (r.ok) return true;
    if (r.status === 429) { const s = Number(r.headers.get("retry-after")) || 2; await new Promise(res => setTimeout(res, s * 1000)); continue; }
    console.error("Discord a répondu " + r.status);
    await new Promise(res => setTimeout(res, 2000 * attempt));
  }
  return false;
}

admin.initializeApp({ credential: admin.credential.cert(serviceAccount) });
const user = await admin.auth().getUser(OWNER_UID).catch(e => fail("compte propriétaire introuvable (" + e.code + ")."));
const pw = newPassword();
// GitHub masque cette valeur si elle apparaissait par erreur dans les journaux de l'action.
console.log("::add-mask::" + pw);

const now = new Date();
const heure = now.toLocaleString("fr-BE", { timeZone: "Europe/Brussels", dateStyle: "short", timeStyle: "short" });

// 1) Envoi d'abord : si Discord ne répond pas, on ne change rien.
// Le mot de passe part seul dans un premier message, les détails dans un second : sur téléphone, appui long sur le message > « Copier le texte ».
// dans un bloc de code : Discord affiche et copie le mot de passe tel quel
const sent = await discord({ username: "LSPD — Centre de commandement", content: "`" + pw + "`" });
if (sent) await discord({
  username: "LSPD — Centre de commandement",
  embeds: [{
    title: "🔐 Nouveau mot de passe propriétaire",
    description: "Valable à partir de maintenant (" + heure + ") jusqu'au prochain changement automatique, demain vers 5 h du matin.",
    color: 0xe0b44a,
    fields: [
      { name: "Compte", value: "`" + (user.email || OWNER_UID) + "`" },
      { name: "Mot de passe", value: "C'est le message juste au-dessus, envoyé seul. Sur téléphone : appui long dessus, puis « Copier le texte »." },
      { name: "Site", value: SITE_URL },
    ],
    footer: { text: "Changement automatique chaque jour vers 5 h · ne partage jamais ce salon" },
  }],
});
if (!sent) fail("impossible d'envoyer le message sur Discord : le mot de passe n'a PAS été changé.");

// 2) Puis application du nouveau mot de passe.
try {
  await admin.auth().updateUser(OWNER_UID, { password: pw });
} catch (e) {
  await discord({ username: "LSPD — Centre de commandement", content: "⚠️ Le changement automatique a échoué (" + (e.code || "erreur") + "). **Ignore le message ci-dessus : ton mot de passe précédent reste valable.**" });
  fail("mise à jour du mot de passe refusée par Firebase (" + (e.code || e.message) + ").");
}

// 3) Trace dans le journal de sécurité du site (sans le mot de passe).
try {
  await admin.firestore().collection("audit").add({
    action: "Mot de passe propriétaire changé automatiquement",
    target: "@propriétaire",
    by: "github-actions",
    byName: "Rotation automatique",
    uid: "github-actions",
    at: admin.firestore.FieldValue.serverTimestamp(),
  });
} catch (e) { console.error("Journal de sécurité non mis à jour : " + (e.code || e.message)); }

console.log("Mot de passe propriétaire changé et envoyé sur Discord (" + heure + ").");
