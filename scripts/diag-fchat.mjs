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
// compte d'un agent (sans données sensibles) et fiches qui bloqueraient toute modification
try {
  const login = "liamcarter";
  const acc = (await db.doc("accounts/" + login).get()).data();
  if (!acc) console.log("Compte " + login + " introuvable");
  else {
    const u = acc.uid ? (await db.doc("users/" + acc.uid).get()).data() : null;
    console.log("Compte " + login + " : perms = " + Object.keys(acc.perms || {}).filter(k => acc.perms[k] === true).join(", ") +
      " · désactivé = " + !!acc.disabled + " · lien uid -> identifiant = " + (u ? (u.login === login ? "OK" : "pointe vers " + u.login) : "ABSENT") + " · fiche = " + (acc.agentId || "aucune"));
  }
  const ags = await db.collection("agents").get();
  const bad = [];
  ags.docs.forEach(d => { const a = d.data(); const pb = [];
    if (a.joinedAt != null && !(typeof a.joinedAt === "string" && /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(a.joinedAt))) pb.push("date d'entrée invalide (" + JSON.stringify(a.joinedAt) + ")");
    if (typeof a.name !== "string" || !a.name || a.name.length > 60) pb.push("nom invalide");
    if (pb.length) bad.push(" - " + (a.name || d.id) + " [" + a.grade + "] : " + pb.join(", ")); });
  console.log("Fiches qui bloquent toute modification : " + (bad.length ? "\n" + bad.join("\n") : "aucune"));
} catch (e) { console.log("Diagnostic compte impossible : " + (e.code || e.message)); }

// comptes propriétaire / copropriétaires (sans données sensibles)
try {
  const accs = (await db.collection("accounts").get()).docs.map(d => ({ id: d.id, ...d.data() }));
  accs.filter(a => a.owner || a.coowner || a.uid === "x2MJPyuSo3Zvy1GBsHmm0EPMT3m2" || /luca/i.test(a.id)).forEach(a =>
    console.log("Compte " + a.id + " : owner=" + !!a.owner + " coowner=" + !!a.coowner + " uid propriétaire=" + (a.uid === "x2MJPyuSo3Zvy1GBsHmm0EPMT3m2") + " désactivé=" + !!a.disabled));
  const lg = (await db.doc("logins/lucawiwou64").get()).data();
  console.log("Identifiant lucawiwou64 : " + (lg ? "existe" : "absent"));
} catch (e) { console.log("Diag comptes impossible " + (e.code || e.message)); }
