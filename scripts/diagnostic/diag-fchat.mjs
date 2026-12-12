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

// suggestions « en cours » (texte) et données utiles aux outils d'administration (lecture seule)
try {
  const fb = (await db.collection("feedback").where("status", "==", "progress").get()).docs.map(d => d.data());
  fb.forEach(f => console.log("SUGGESTION EN COURS [" + f.type + "] de " + f.byName + " : " + String(f.text).replace(/\n/g, " / ")));
  const accs = (await db.collection("accounts").get()).docs.map(d => ({ id: d.id, ...d.data() }));
  const ags = Object.fromEntries((await db.collection("agents").get()).docs.map(d => [d.id, d.data()]));
  const sunday = Date.UTC(2026, 11, 6, 0, 0) - 3600000;
  console.log("Comptes avec createdAt : " + accs.filter(a => a.createdAt).length + " / " + accs.length);
  accs.filter(a => a.agentId && ags[a.agentId] && !ags[a.agentId].joinedAt).forEach(a => console.log("SANS DATE | " + JSON.stringify(ags[a.agentId].name) + " | compte créé " + (a.createdAt ? new Date(a.createdAt).toISOString() : "inconnu") + (a.createdAt >= sunday ? " (après dimanche)" : "")));
  const ppas = (await db.collection("ppa").get()).docs.map(d => d.data());
  const fid = ((await db.doc("config/formations").get()).data().items || []).filter(f => /ppa/i.test(f.label) || /armes? lourde/i.test(f.label)).map(f => f.id + "=" + f.label);
  console.log("Formations PPA/AL : " + fid.join(", "));
  const okAg = new Set(ppas.filter(p => p.result === "ok").map(p => p.agentId || p.alsoAgent).filter(Boolean));
  Object.entries(ags).forEach(([id, a]) => { const f = a.formations || {}; const k = f.xmxccv8yh || f.ppa; if (k && !okAg.has(id)) console.log("PPA SANS HISTORIQUE : " + a.name + " (" + k.status + ")"); if (f.xmxbve7e3) console.log("ARMES LOURDES : " + a.name + " (" + f.xmxbve7e3.status + ")"); });
} catch (e) { console.log("Diag outils impossible " + (e.code || e.message)); }
// supervision de Liam Carter (lecture seule)
try {
  const ags = Object.fromEntries((await db.collection("agents").get()).docs.map(d => [d.id, d.data()]));
  const acc = (await db.doc("accounts/liamcarter").get()).data() || {};
  const me = acc.agentId, nm = id => (ags[id] || {}).name || id;
  console.log("LIAM compte : fiche " + nm(me) + " (" + ((ags[me] || {}).grade) + ") · perms " + Object.keys(acc.perms || {}).filter(k => acc.perms[k]).join(",") + " · désactivé " + !!acc.disabled + " · corps " + (acc.corps || "lspd"));
  Object.entries(ags).forEach(([id, a]) => {
    const chain = []; let s = a.supervisor; for (let i = 0; i < 4 && s; i++) { chain.push(nm(s)); s = (ags[s] || {}).supervisor; }
    const tr = Object.entries(a.formations || {}).filter(([, f]) => f && f.trainer === me).map(([k]) => k);
    if (chain.includes(nm(me)) || tr.length || a.supervisor === me) console.log("LIAM lié : " + a.name + " (" + a.grade + ") · chaîne " + chain.join(" > ") + (tr.length ? " · formateur de " + tr.join(",") : ""));
  });
  console.log("LIAM : supérieur direct " + nm((ags[me] || {}).supervisor));
} catch (e) { console.log("Diag Liam impossible " + (e.code || e.message)); }
// comptes propriétaires et administrateurs (lecture seule)
try {
  const accs = (await db.collection("accounts").get()).docs.map(d => ({ id: d.id, ...d.data() }));
  const users = Object.fromEntries((await db.collection("users").get()).docs.map(d => [d.id, d.data().login]));
  for (const a of accs.filter(a => a.owner || a.coowner || (a.perms || {}).admin || a.uid === "x2MJPyuSo3Zvy1GBsHmm0EPMT3m2"))
    console.log("ADMIN " + a.id + " · proprio " + !!a.owner + " · copro " + !!a.coowner + " · principal " + (a.uid === "x2MJPyuSo3Zvy1GBsHmm0EPMT3m2") + " · lien users " + (users[a.uid] === a.id ? "ok" : "CASSÉ (" + users[a.uid] + ")") + " · corps " + (a.corps || "-") + " · désactivé " + !!a.disabled + " · lastSeen " + (a.lastSeen ? new Date(a.lastSeen).toISOString() : "-"));
  const cfgB = await db.doc("config/bcso").get(); console.log("BCSO config " + JSON.stringify(cfgB.exists ? cfgB.data() : null));
  const lk = await db.collection("bcso_links").get(); console.log("BCSO liens " + lk.size);
  const recent = (await db.collection("audit").orderBy("at", "desc").limit(15).get()).docs.map(d => d.data());
  recent.forEach(x => console.log("AUDIT " + (x.at && x.at.toDate ? x.at.toDate().toISOString() : "") + " · " + x.action + " · " + x.target + " · " + (x.by || x.uid || "")));
} catch (e) { console.log("Diag admins impossible " + (e.code || e.message)); }
