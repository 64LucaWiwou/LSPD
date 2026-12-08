// Diagnostic en lecture seule : pourquoi un superviseur ne peut-il pas modifier ses agents ?
// N'affiche que des liens (oui/non, nombres, grades), jamais de mot de passe.
import admin from "firebase-admin";
admin.initializeApp({ credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)) });
const db = admin.firestore();
const norm = s => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const who = norm(process.env.WHO || "valcerano");
const agents = (await db.collection("agents").get()).docs.map(d => ({ id: d.id, ...d.data() }));
const accounts = (await db.collection("accounts").get()).docs.map(d => ({ id: d.id, ...d.data() }));
const users = new Map((await db.collection("users").get()).docs.map(d => [d.id, d.data()]));
const ag = agents.filter(a => norm(a.name).includes(who));
const ac = accounts.filter(a => norm(a.name).includes(who) || norm(a.id).includes(who) || ag.some(g => g.id === a.agentId));
console.log("Fiches agent trouvées : " + ag.length + " → " + ag.map(a => a.id + " (" + a.grade + ")").join(", "));
for (const a of ac) {
  const u = a.uid ? users.get(a.uid) : null;
  console.log("Compte " + a.id + " : relié à la fiche " + (a.agentId || "AUCUNE") + (ag.some(g => g.id === a.agentId) ? " ✓" : " ✗") +
    " · désactivé : " + !!a.disabled + " · lien uid→compte : " + (u ? (u.login === a.id ? "ok" : "MAUVAIS (" + u.login + ")") : "ABSENT") +
    " · permissions : " + Object.keys(a.perms || {}).filter(k => a.perms[k]).join(",") || "aucune");
}
for (const g of ag) {
  const below = agents.filter(x => { let s = x.supervisor, i = 0; while (s && i < 3) { if (s === g.id) return true; const up = agents.find(y => y.id === s); s = up && up.supervisor; i++ } return false; });
  console.log("Sous " + g.id + " dans l'organigramme (3 niveaux) : " + below.length + " agent(s) → " + below.map(x => x.grade + (x.supervisor === g.id ? " (direct)" : " (indirect)")).join(", "));
  const sideBy = agents.filter(x => x.id !== g.id && x.supervisor && x.supervisor === g.supervisor && x.grade === "rookie").length;
  console.log("Rookies au même niveau que lui (pas sous lui) : " + sideBy);
}
const crit = (await db.doc("criteria/rookie").get()).data();
console.log("Critères Rookie définis : " + ((crit && crit.items) || []).length);
// champs qui font refuser TOUTE modification d'une fiche par les règles Firebase
const badDate = agents.filter(a => a.joinedAt != null && !(typeof a.joinedAt === "string" && /^\d{4}-\d{2}-\d{2}$/.test(a.joinedAt)));
console.log("Fiches avec une date d'entrée invalide : " + badDate.length + (badDate.length ? " → " + badDate.map(a => a.id + " (" + a.grade + ", " + typeof a.joinedAt + ": " + JSON.stringify(a.joinedAt).slice(0, 30) + ")").join(" | ") : ""));
const badMat = agents.filter(a => a.matricule != null && !(typeof a.matricule === "string" && a.matricule.length <= 20));
console.log("Fiches avec un matricule invalide : " + badMat.length + (badMat.length ? " → " + badMat.map(a => a.id + " (" + typeof a.matricule + ")").join(" | ") : ""));
const supRookies = agents.filter(x => x.supervisor && ag.some(g => g.id === x.supervisor));
console.log("Rookies de " + who + " : " + supRookies.map(x => x.id + " joinedAt=" + JSON.stringify(x.joinedAt) + " matricule=" + JSON.stringify(x.matricule)).join(" | "));
