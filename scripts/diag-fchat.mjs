// Diagnostic en lecture seule : combien de messages reste-t-il dans chaque salon de formation ?
// N'affiche aucun contenu de message (les journaux GitHub Actions peuvent être visibles).
import admin from "firebase-admin";
admin.initializeApp({ credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)) });
const db = admin.firestore();
const forms = ((await db.doc("config/formations").get()).data() || {}).items || [];
const label = id => (forms.find(f => f && f.id === id) || {}).label || ({ marie: "Marie", henri: "Henri", bravo: "Bravo" })[id] || "(formation inconnue ou supprimée)";
const parents = await db.collection("fchat").listDocuments();
console.log("Formations configurées : " + forms.map(f => f.label + " [" + f.id + "]").join(", "));
for (const p of parents) {
  const s = await p.collection("msgs").get();
  const t = s.docs.map(d => Number(d.data().createdAt) || 0).sort((a, b) => a - b);
  const fmt = ms => ms ? new Date(ms).toLocaleString("fr-BE", { timeZone: "Europe/Brussels" }) : "-";
  console.log("Salon " + label(p.id) + " [" + p.id + "] : " + s.size + " message(s), du " + fmt(t[0]) + " au " + fmt(t[t.length - 1]));
}
const audit = await db.collection("audit").orderBy("at", "desc").limit(400).get();
const keep = audit.docs.map(d => d.data()).filter(a => /formation|Gestion partagée|Salon|Bulletin/i.test(a.action || ""));
console.log("Derniers événements liés aux formations (journal) :");
keep.slice(0, 25).forEach(a => console.log(" - " + (a.at && a.at.toDate ? a.at.toDate().toLocaleString("fr-BE", { timeZone: "Europe/Brussels" }) : "") + " · " + a.action + " · " + String(a.target || "").slice(0, 60)));
// règles Firestore actuellement publiées (lecture seule) : quelles parties récentes sont en place ?
try {
  const rs = await admin.securityRules().getFirestoreRuleset();
  const src = (rs.source || []).map(f => f.content).join("\n");
  console.log("Règles publiées le " + rs.createTime);
  [["Formateur (agents)", "can('formateur') && changed().hasOnly(['formations'])"], ["Fiches d'évaluation SWAT", "match /evals/"], ["Questionnaire SWAT", "function okQcm"], ["PPA armes lourdes", "match /ppal/"]]
    .forEach(([l, k]) => console.log(" - " + l + " : " + (src.includes(k) ? "OK" : "ABSENT")));
} catch (e) { console.log("Lecture des règles impossible : " + (e.code || e.message)); }
