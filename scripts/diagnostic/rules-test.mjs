// Rejoue dans l'émulateur Firestore (jamais en production) les écritures d'un formateur sur les fiches Rookie,
// avec les vraies règles du dépôt et une copie des documents utiles. La base réelle est seulement lue.
import fs from "node:fs";
import admin from "firebase-admin";
import { initializeTestEnvironment, assertSucceeds } from "@firebase/rules-unit-testing";
let login = process.env.LOGIN || "liamcarter";
const FILE = "/tmp/rules-data.json";
if (process.argv[2] === "export") {
  admin.initializeApp({ credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)) });
  const prod = admin.firestore();
  { const u0 = await admin.auth().getUser("x2MJPyuSo3Zvy1GBsHmm0EPMT3m2");
    const l0 = (await prod.doc("logins/lucawiwou64").get()).data();
    const a0 = (await prod.doc("accounts/lucawiwou64").get()).data() || {};
    const mask = e => e ? e.replace(/^(.).*(@.*)$/, "$1***$2") : e;
    console.log("PROPRIO : adresse Auth " + mask(u0.email) + " · logins/lucawiwou64 -> " + (l0 ? mask(l0.email) + (l0.email === u0.email ? " (identique)" : " (DIFFÉRENTE)") : "absent") +
      " · compte lucawiwou64 : uid " + String(a0.uid || "").slice(0, 6) + " ident " + (a0.ident || "-") + " owner " + !!a0.owner + " désactivé " + !!a0.disabled +
      " · mot de passe changé le " + u0.tokensValidAfterTime + " · dernière connexion " + u0.metadata.lastSignInTime + " · Auth désactivé " + u0.disabled);
    const all = (await prod.collection("logins").get()).docs.filter(d => d.data().email === u0.email).map(d => d.id);
    console.log("IDENTIFIANTS menant au compte propriétaire : " + all.join(", "));
    const au = (await prod.collection("audit").orderBy("at", "desc").limit(300).get()).docs.map(d => d.data()).filter(x => /Identifiant|Mot de passe|propriétaire|Compte supprimé/i.test(x.action || ""));
    console.log("JOURNAL identifiants/mots de passe : " + au.slice(0, 25).map(x => x.at.toDate().toISOString().slice(5, 16) + " " + x.by + " « " + x.action + " » " + String(x.target || "").slice(0, 50)).join(" | ")); }
  { try { const rs = await admin.securityRules().getFirestoreRuleset(); const txt = rs.source[0].content;
      console.log("RÈGLES PUBLIÉES le " + rs.createTime + " · verrou de session propriétaire : " + (txt.includes("auth_time > 1797283200") ? "OUI" : "NON")); } catch (e) { console.log("règles illisibles " + e.message); }
    const u = await admin.auth().getUser("x2MJPyuSo3Zvy1GBsHmm0EPMT3m2");
    console.log("PROPRIO AUTH : dernière connexion " + u.metadata.lastSignInTime + " · dernière activité " + u.metadata.lastRefreshTime + " · sessions valides après " + u.tokensValidAfterTime + " · désactivé " + u.disabled);
    const au2 = (await prod.collection("audit").orderBy("at", "desc").limit(60).get()).docs.map(d => d.data()).filter(x => /Connexion|Mot de passe/i.test(x.action || ""));
    console.log("CONNEXIONS récentes : " + au2.slice(0, 15).map(x => x.at.toDate().toISOString().slice(5, 16) + " " + x.by + " " + String(x.uid).slice(0, 6) + " " + x.action).join(" | ")); }
  { const cols = ["accounts", "users", "agents", "logins", "civils", "ppa", "entries", "blames", "messages", "feedback", "audit", "authDeletions", "pwview", "config"];
    const out = []; for (const c of cols) out.push(c + " " + (await prod.collection(c).count().get()).data().count);
    console.log("COMPTAGE : " + out.join(" · "));
    console.log("COMPTES restants : " + (await prod.collection("accounts").get()).docs.map(d => d.id + " uid " + String(d.data().uid || "").slice(0, 6) + " agent " + (d.data().agentId || "-") + " [" + Object.keys(d.data().perms || {}).filter(k => d.data().perms[k]).join("+") + (d.data().owner ? " owner" : "") + (d.data().coowner ? " coowner" : "") + "]").join(", "));
    const au = (await prod.collection("audit").orderBy("at", "desc").limit(250).get()).docs.map(d => d.data());
    console.log("JOURNAL depuis 20:30 UTC : " + au.filter(x => x.at && x.at.toMillis() > Date.UTC(2026, 11, 14, 22, 0)).reverse().map(x => (x.at && x.at.toDate ? x.at.toDate().toISOString().slice(5, 16).replace("T", " ") : "?") + " " + x.by + " " + String(x.uid || "").slice(0, 6) + " « " + x.action + " » " + String(x.target || "").slice(0, 50)).join("\n"));
    const sv = (await prod.collection("audit").get()).docs.map(d => d.data()).filter(x => /sauvegarde/i.test(x.action || ""));
    console.log("JOURNAL sauvegardes : " + sv.map(x => (x.at && x.at.toDate ? x.at.toDate().toISOString().slice(0, 16) : "?") + " " + x.by + " « " + x.action + " » " + String(x.target || "").slice(0, 80)).join(" | "));
    const ad = (await prod.collection("authDeletions").get()).docs.map(d => d.data());
    console.log("authDeletions : " + ad.length + " · " + ad.slice(0, 10).map(x => x.login + "/" + x.reason + "/" + x.by).join(", ")); }
  let acc = (await prod.doc("accounts/" + login).get()).data();
  if (!acc) { console.log("Compte " + login + " introuvable : test avec un autre compte");
    const all0 = (await prod.collection("accounts").get()).docs.map(d => ({ id: d.id, ...d.data() }));
    const alt = all0.find(x => x.agentId && x.uid && !x.disabled && !x.owner && !x.coowner && (x.perms || {}).ancien !== true);
    console.log("Comptes : " + all0.length + " · liamcarter présent : " + all0.some(x => x.id === "liamcarter") + " · comptes « liam » : " + all0.filter(x => /liam/i.test(x.id + (x.name || ""))).map(x => x.id).join(", "));
    if (!alt) { console.log("Aucun autre compte : test arrêté"); process.exit(0); }
    acc = alt; login = alt.id; }
  const userDoc = (await prod.doc("users/" + acc.uid).get()).data();
  const agents = (await prod.collection("agents").get()).docs.map(d => ({ id: d.id, data: d.data() }));
  const formations = ((await prod.doc("config/formations").get()).data() || {}).items || [];
  const allAcc = (await prod.collection("accounts").get()).docs.map(d => ({ id: d.id, data: d.data() }));
  const allUsers = (await prod.collection("users").get()).docs.map(d => ({ id: d.id, data: d.data() }));
  fs.writeFileSync(FILE, JSON.stringify({ login, acc, userDoc, agents, formations, allAcc, allUsers }));
  // règles actuellement publiées (lecture seule) : on les compare avec celles du dépôt
  try { const rs = await admin.securityRules().getFirestoreRuleset(); const txt = rs.source[0].content;
    fs.writeFileSync("/tmp/deployed.rules", txt);
    { const A = txt.split("\n"), B = fs.readFileSync("firebase/firestore.rules", "utf8").split("\n"); let n = 0;
      for (let i = 0; i < Math.max(A.length, B.length) && n < 12; i++) if ((A[i] || "").trim() !== (B[i] || "").trim()) { n++; console.log("ÉCART ligne " + (i + 1) + " | publié : " + (A[i] || "").trim().slice(0, 150) + " | dépôt : " + (B[i] || "").trim().slice(0, 150)); }
      console.log("Lignes publiées " + A.length + " · dépôt " + B.length); }
    console.log("Règles publiées : " + (txt === fs.readFileSync("firebase/firestore.rules", "utf8") ? "identiques au dépôt" : "DIFFÉRENTES du dépôt") + " · agentUpdate " + (txt.includes("agentUpdate") ? "présent" : "absent") + " · publiées le " + rs.createTime);
  } catch (e) { console.log("Règles publiées illisibles : " + (e.code || e.message)); }
  console.log("Comptes Ancien LSPD : " + (allAcc.filter(x => (x.data.perms || {}).ancien).map(x => x.id + (x.data.disabled ? " (désactivé)" : "") + " · rôles " + Object.keys(x.data.perms || {}).filter(k => x.data.perms[k]).join("+")).join(", ") || "aucun"));
  { const au = (await prod.collection("audit").get()).docs.map(d => d.data());
    const t = x => x.at && x.at.toDate ? x.at.toDate().toISOString().slice(0, 16).replace("T", " ") : "?";
    console.log("JOURNAL sauvegardes : " + (au.filter(x => /sauvegarde/i.test(x.action || "")).sort((a, b) => (a.at?.seconds || 0) - (b.at?.seconds || 0)).map(x => t(x) + " " + x.by + " « " + x.action + " » " + (x.target || "")).join(" | ") || "aucune"));
    console.log("JOURNAL alexandreatar17 (10 derniers) : " + (au.filter(x => x.by === "alexandreatar17").sort((a, b) => (b.at?.seconds || 0) - (a.at?.seconds || 0)).slice(0, 10).map(x => t(x) + " « " + x.action + " » " + (x.target || "")).join(" | ") || "rien")); }
  console.log("Copie prête : " + agents.length + " fiches");
  process.exit(0);
}
const { login: L0, acc, userDoc, agents, formations, allAcc = [], allUsers = [] } = JSON.parse(fs.readFileSync(FILE, "utf8"));
if (L0) login = L0;
const env = await initializeTestEnvironment({ projectId: "demo-lspd", firestore: { rules: fs.readFileSync("firebase/firestore.rules", "utf8"), host: "127.0.0.1", port: 8080 } });
await env.withSecurityRulesDisabled(async ctx => {
  const db = ctx.firestore();
  await db.doc("accounts/" + login).set(acc);
  await db.doc("users/" + acc.uid).set(userDoc || {});
  for (const a of agents) await db.doc("agents/" + a.id).set(a.data);
});
const db = env.authenticatedContext(acc.uid).firestore();
const ids = ["marie", "henri", "bravo", ...formations.map(f => f.id)];
const rookies = agents.filter(a => a.data.grade === "rookie");
console.log("Compte " + login + " · " + rookies.length + " rookies testés · formations : " + ids.join(", "));
const tryW = async (label, fn) => { try { await fn(); return "OK"; } catch (e) { return "REFUSÉ (" + (e.code || e.message).toString().slice(0, 80) + ")"; } };
// variantes de la règle de mise à jour des fiches, chargées dans l'émulateur une par une
const base = fs.readFileSync("firebase/firestore.rules", "utf8");
const START = "      allow update: if (!changed().hasAny(['name'])", END = "      allow delete: if can('edit');\n    }";
const i0 = base.indexOf(START), i1 = base.indexOf(END, i0);
const myA = agents.find(a => a.id === acc.agentId);
console.log("Grade du compte testé : " + (myA ? myA.data.grade : "pas de fiche"));
const P = v => "      allow update: if " + v + ";\n";
const variants = [];
const r0 = rookies[0], ref0 = db.doc("agents/" + r0.id);
for (const [label, rule] of variants) {
  const txt = rule == null ? base : base.slice(0, i0) + rule + base.slice(i1);
  const put = await fetch("http://127.0.0.1:8080/emulator/v1/projects/demo-lspd:securityRules", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ rules: { files: [{ name: "firebase/firestore.rules", content: txt }] } }) });
  if (!put.ok) { console.log("Variante " + label + " : chargement refusé " + put.status + " " + (await put.text()).slice(0, 200)); continue; }
  console.log("Variante « " + label + " » : discord " + await tryW("d", () => ref0.set({ discord: "t" + Date.now() }, { merge: true })) + " · promotion " + await tryW("p", () => ref0.set({ grade: "officier1", status: "x", lastPromotion: "2026-12-09" }, { merge: true })));
  await env.withSecurityRulesDisabled(async ctx => { await ctx.firestore().doc("agents/" + r0.id).set(r0.data); });
}
await fetch("http://127.0.0.1:8080/emulator/v1/projects/demo-lspd:securityRules", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ rules: { files: [{ name: "firebase/firestore.rules", content: base }] } }) });
console.log("État-major (création) : " + await tryW("e", () => db.collection("emreq").add({ kind: "demande", subject: "Test", text: "Test", about: null, by: login, byName: "Test", agentId: acc.agentId || null, createdAt: Date.now(), updatedAt: Date.now(), status: "open", replies: [] })));
console.log("BCSO depuis un compte LSPD (doit être refusé) : " + await tryW("b", () => db.collection("bcso_agents").add({ name: "x" })));
await env.withSecurityRulesDisabled(async ctx => { const d = ctx.firestore();
  await d.doc("accounts/bcsotest").set({ name: "BCSO test", uid: "uid-bcso-test", corps: "bcso", perms: {} });
  await d.doc("users/uid-bcso-test").set({ login: "bcsotest" }); await d.doc("config/bcso").set({ on: true }); });
const bdb = env.authenticatedContext("uid-bcso-test").firestore();
console.log("Compte BCSO : message BCSO " + await tryW("b1", () => bdb.collection("bcso_messages").add({ text: "x" })) +
  " · fiche BCSO sans droit (doit être refusé) " + await tryW("b2", () => bdb.collection("bcso_agents").add({ name: "x" })) +
  " · lecture des fiches LSPD (doit être refusé) " + await tryW("b3", () => bdb.doc("agents/" + rookies[0].id).get()));
{ const mine = await tryW("n1", async () => { const r = await db.collection("pnotes").add({ title: "Ma note", body: "x", by: login, byName: "x", createdAt: Date.now() }); globalThis.__pn = r.id; });
  const other = await tryW("n2", () => db.collection("pnotes").add({ title: "x", by: "quelquun", byName: "x", createdAt: Date.now() }));
  await env.withSecurityRulesDisabled(async ctx => { await ctx.firestore().doc("pnotes/autre").set({ title: "x", by: "quelquun", createdAt: 1 }); });
  console.log("Notes privées : créer la sienne " + mine + " · au nom d'un autre (refusé attendu) " + other +
    " · lire la sienne " + await tryW("n3", () => db.doc("pnotes/" + globalThis.__pn).get()) + " · lire celle d'un autre sans admin (refusé attendu) " + await tryW("n4", () => db.doc("pnotes/autre").get())); }
console.log("Cours (compte testé) : " + await tryW("fc", () => db.doc("fcours/ppa").set({ text: "", hidden: true, updatedAt: Date.now(), updatedBy: "Test" })));
console.log("Champs de la fiche testée : " + Object.keys(r0.data).join(", "));
// agents supervisés (jusqu'à 3 niveaux) par le compte testé
const byId = Object.fromEntries(agents.map(a => [a.id, a.data]));
const chainHas = id => { let s = (byId[id] || {}).supervisor; for (let i = 0; i < 3 && s; i++) { if (s === acc.agentId) return true; s = (byId[s] || {}).supervisor; } return false; };
const supd = agents.filter(a => a.id !== acc.agentId && chainHas(a.id));
console.log("Agents supervisés : " + supd.map(a => a.data.name + " (" + a.data.grade + ")").join(", "));
for (const r of supd) {
  const ref = db.doc("agents/" + r.id);
  console.log(" > " + r.data.name + " · critère de grade : " + await tryW("c", () => ref.set({ acquired: { test: true } }, { merge: true })) +
    " · statut : " + await tryW("s", () => ref.set({ status: "valide" }, { merge: true })) + " · matricule : " + await tryW("m", () => ref.set({ matricule: r.data.matricule || "123" }, { merge: true })));
}
for (const r of rookies) {
  const ref = db.doc("agents/" + r.id);
  const res = [];
  const f0 = Object.keys(r.data.formations || {})[0] || "marie";
  res.push("module " + f0 + " : " + await tryW("m", () => ref.set({ formations: { [f0]: { acquired: { test: true } } } }, { merge: true })));
  res.push("statut validé " + f0 + " : " + await tryW("s", () => ref.set({ formations: { [f0]: { status: "valide", validatedBy: "x", validatedAt: "2026-12-09" } } }, { merge: true })));
  res.push("critère de grade : " + await tryW("c", () => ref.set({ acquired: { test: true } }, { merge: true })));
  res.push("promotion officier1 : " + await tryW("p", () => ref.set({ grade: "officier1", status: "x", lastPromotion: "2026-12-09" }, { merge: true })));
  console.log(" - " + (r.data.name || r.id) + " : " + res.join(" · "));
}
// tous les superviseurs : chacun coche un critère de grade de chaque agent qu'il supervise (jusqu'à 3 niveaux)
await env.withSecurityRulesDisabled(async ctx => { const d = ctx.firestore();
  for (const x of allAcc) await d.doc("accounts/" + x.id).set(x.data);
  for (const u of allUsers) await d.doc("users/" + u.id).set(u.data);
  for (const a of agents) await d.doc("agents/" + a.id).set(a.data); });
let nOk = 0, nKo = 0;
for (const x of allAcc) {
  const me = x.data.agentId; if (!me || x.data.disabled || !x.data.uid) continue;
  const under = agents.filter(a => { if (a.id === me) return false; let s = (byId[a.id] || {}).supervisor; for (let i = 0; i < 3 && s; i++) { if (s === me) return true; s = (byId[s] || {}).supervisor; } return false; });
  if (!under.length) continue;
  const sdb = env.authenticatedContext(x.data.uid).firestore();
  for (const a of under) {
    const r1 = await tryW("c", () => sdb.doc("agents/" + a.id).set({ acquired: { test: true } }, { merge: true }));
    const r2 = await tryW("c2", () => sdb.doc("agents/" + a.id).set({ acquired: { test: false } }, { merge: true }));
    if (r1 === "OK" && r2 === "OK") nOk++; else { nKo++; console.log("SUPERVISION REFUSÉE : " + (byId[me] || {}).name + " -> " + a.data.name + " · " + r1 + " / " + r2); }
  }
}
{ // propriétaire principal : attribuer une fiche et réinitialiser un mot de passe
  const tgts = allAcc.filter(x => !x.data.owner && !x.data.coowner && !(x.data.perms || {}).admin && x.data.agentId && x.data.uid); let ti = 0;
  for (const own of [allAcc.find(x => x.data.uid === "x2MJPyuSo3Zvy1GBsHmm0EPMT3m2"), ...allAcc.filter(x => x.data.coowner), allAcc.find(x => (x.data.perms || {}).admin && !x.data.coowner && !x.data.owner)]) {
  const tgt = tgts[ti++];
  console.log("PROPRIO compte " + (own ? own.id : "introuvable") + " · cible " + (tgt ? tgt.id : "-"));
  if (own && tgt) {
    const odb = env.authenticatedContext(own.data.uid).firestore();
    const other = agents.find(a => a.id !== tgt.data.agentId);
    console.log("PROPRIO fiche : " + await tryW("o1", () => odb.doc("accounts/" + tgt.id).update({ agentId: other.id })) +
      " · retour : " + await tryW("o2", () => odb.doc("accounts/" + tgt.id).update({ agentId: tgt.data.agentId })) +
      " · nouveau mot de passe (uid) : " + await tryW("o3", () => odb.doc("accounts/" + tgt.id).update({ uid: "uid-neuf-" + ti, mustChange: true })) +
      " · lien users : " + await tryW("o4", () => odb.doc("users/uid-neuf-" + ti).set({ login: tgt.id })) +
      " · ancien lien supprimé : " + await tryW("o5", () => odb.doc("users/" + tgt.data.uid).delete()) +
      " · pwview : " + await tryW("o6", () => odb.doc("pwview/" + tgt.id).set({ pw: "x", at: Date.now() })) +
      " · logins : " + await tryW("o7", () => odb.doc("logins/" + tgt.id).set({ email: tgt.id + "@x.local" })));
  }
  }
}
{ // rôle « Armes des civils »
  await env.withSecurityRulesDisabled(async ctx => { const d = ctx.firestore();
    await d.doc("accounts/armestest").set({ name: "Armes test", uid: "uid-armes-test", perms: { armes: true } });
    await d.doc("users/uid-armes-test").set({ login: "armestest" });
    await d.doc("civils/c-avec-tel").set({ name: "Avec Tel", weapons: [], phone: "555", dna: "X" }); });
  const adb = env.authenticatedContext("uid-armes-test").firestore();
  const w = [{ id: "w1", serial: "SN1", model: "Glock 17", date: "2026-12-11", by: "Armes test" }];
  console.log("ARMES civil nouveau " + await tryW("a1", () => adb.doc("civils/c-test-armes").set({ name: "Test Armes", weapons: w })) +
    " · civil existant (tél. gardé) " + await tryW("a2", () => adb.doc("civils/c-avec-tel").set({ name: "Avec Tel", weapons: w, phone: "555", dna: "X" })) +
    " · changer le tél. (refusé attendu) " + await tryW("a3", () => adb.doc("civils/c-avec-tel").set({ name: "Avec Tel", weapons: w, phone: "999", dna: "X" })) +
    " · fiche d'un agent (refusé attendu) " + await tryW("a4", () => adb.doc("civils/agent-" + agents[0].id).set({ name: "x", weapons: w })));
}
{ // compte « Ancien LSPD » : tout lire, rien écrire
  const ag0 = agents.find(a => !allAcc.some(x => x.data.agentId === a.id)) || agents[0];
  await env.withSecurityRulesDisabled(async ctx => { const d = ctx.firestore();
    await d.doc("accounts/ancientest").set({ name: "Ancien test", uid: "uid-ancien-test", perms: { ancien: true }, agentId: ag0.id });
    await d.doc("users/uid-ancien-test").set({ login: "ancientest" });
    await d.doc("pnotes/pn-autre").set({ title: "x", by: "quelquun", createdAt: 1 });
    await d.doc("emreq/em-autre").set({ subject: "x", text: "x", by: "quelquun", status: "open", replies: [], createdAt: 1 }); });
  const xdb = env.authenticatedContext("uid-ancien-test").firestore();
  console.log("ANCIEN lecture : agents " + await tryW("r1", () => xdb.doc("agents/" + ag0.id).get()) + " · notes privées " + await tryW("r2", () => xdb.doc("pnotes/pn-autre").get()) +
    " · état-major " + await tryW("r3", () => xdb.doc("emreq/em-autre").get()) + " · comptes " + await tryW("r4", () => xdb.doc("accounts/ancientest").get()));
  console.log("ANCIEN écriture (refus attendus) : sa fiche " + await tryW("w1", () => xdb.doc("agents/" + ag0.id).set({ phone: "1" }, { merge: true })) +
    " · ses armes " + await tryW("w2", () => xdb.doc("civils/agent-" + ag0.id).set({ name: "x", weapons: [] })) +
    " · suggestion " + await tryW("w3", () => xdb.collection("feedback").add({ type: "bug", text: "x", by: "ancientest", byName: "x", createdAt: 1, status: "new", votes: {} })) +
    " · note " + await tryW("w4", () => xdb.collection("pnotes").add({ title: "x", by: "ancientest", createdAt: 1 })) +
    " · lastSeen " + await tryW("w5", () => xdb.doc("accounts/ancientest").update({ lastSeen: 5 })));
}
{ // agent ordinaire : les écritures et lectures de tous les jours
  await env.withSecurityRulesDisabled(async ctx => { const d = ctx.firestore();
    for (const x of allAcc) await d.doc("accounts/" + x.id).set(x.data);
    for (const u of allUsers) await d.doc("users/" + u.id).set(u.data); });
  const plain = allAcc.find(x => !x.data.owner && !x.data.coowner && !(x.data.perms || {}).admin && !(x.data.perms || {}).ancien && x.data.agentId && x.data.uid && !x.data.disabled);
  if (plain) {
    const me = plain.data.agentId, lg = plain.id, pdb = env.authenticatedContext(plain.data.uid).firestore();
    const other = agents.find(a => a.id !== me);
    const R = [];
    R.push("lastSeen " + await tryW("p1", () => pdb.doc("accounts/" + lg).update({ lastSeen: Date.now() })));
    R.push("message " + await tryW("p2", () => pdb.collection("messages").add({ from: me, fromName: "x", to: other.id, text: "x", createdAt: Date.now(), read: false })));
    R.push("lire ses messages " + await tryW("p3", () => pdb.collection("messages").where("from", "==", me).get()));
    R.push("service " + await tryW("p4", () => pdb.doc("duty/" + me).set({ on: true, unit: null, off: false, at: Date.now(), by: "x" })));
    R.push("fin de service " + await tryW("p5", () => pdb.doc("duty/" + me).delete()));
    R.push("note privée " + await tryW("p6", () => pdb.collection("pnotes").add({ title: "x", body: "x", by: lg, byName: "x", createdAt: Date.now() })));
    R.push("lire ses notes " + await tryW("p7", () => pdb.collection("pnotes").where("by", "==", lg).get()));
    R.push("suggestion " + await tryW("p8", () => pdb.collection("feedback").add({ type: "bug", text: "x", by: lg, byName: "x", createdAt: Date.now(), status: "new", votes: {} })));
    R.push("opération " + await tryW("p9", () => pdb.collection("ops").add({ title: "x", body: "x", by: lg, byName: "x", createdAt: Date.now() })));
    R.push("ses armes " + await tryW("p10", () => pdb.doc("civils/agent-" + me).set({ name: "x", weapons: [] })));
    R.push("téléphone " + await tryW("p11", () => pdb.doc("agents/" + me).set({ phone: "555" }, { merge: true })));
    R.push("état-major " + await tryW("p12", () => pdb.collection("emreq").where("by", "==", lg).get()));
    R.push("notifications " + await tryW("p13", () => pdb.collection("notifications").where("agentId", "==", me).get()));
    R.push("push " + await tryW("p14", () => pdb.doc("pushTokens/tok-test").set({ agentId: me, uid: plain.data.uid, createdAt: Date.now(), device: "x" })));
    R.push("push retiré " + await tryW("p15", () => pdb.doc("pushTokens/tok-test").delete()));
    for (const c of ["accounts", "agents", "criteria", "civils", "ppa", "blames", "config", "fcours", "duty", "ops", "feedback", "requests", "entries", "ppal"]) R.push(c + " " + await tryW("l", () => pdb.collection(c).get()));
    console.log("AGENT ORDINAIRE " + lg + " : " + R.join(" · "));
  }
  // compte Ancien LSPD : les mêmes listes que l'administration
  const xdb2 = env.authenticatedContext("uid-ancien-test").firestore(); const L = [];
  for (const c of ["accounts", "agents", "criteria", "civils", "ppa", "blames", "config", "fcours", "duty", "ops", "feedback", "requests", "entries", "ppal", "pnotes", "evals", "contracts", "emreq", "sessions-ppa", "sessions-ppal", "sessions-rookie", "notifications"]) L.push(c + " " + await tryW("l", () => xdb2.collection(c).get()));
  console.log("ANCIEN listes : " + L.join(" · "));
}
console.log("SUPERVISION : " + nOk + " cases autorisées, " + nKo + " refusées");
await env.cleanup();
