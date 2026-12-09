// Rejoue dans l'émulateur Firestore (jamais en production) les écritures d'un formateur sur les fiches Rookie,
// avec les vraies règles du dépôt et une copie des documents utiles. La base réelle est seulement lue.
import fs from "node:fs";
import admin from "firebase-admin";
import { initializeTestEnvironment, assertSucceeds } from "@firebase/rules-unit-testing";
const login = process.env.LOGIN || "liamcarter";
const FILE = "/tmp/rules-data.json";
if (process.argv[2] === "export") {
  admin.initializeApp({ credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)) });
  const prod = admin.firestore();
  const acc = (await prod.doc("accounts/" + login).get()).data();
  if (!acc) { console.log("Compte introuvable"); process.exit(0); }
  const userDoc = (await prod.doc("users/" + acc.uid).get()).data();
  const agents = (await prod.collection("agents").get()).docs.map(d => ({ id: d.id, data: d.data() }));
  const formations = ((await prod.doc("config/formations").get()).data() || {}).items || [];
  fs.writeFileSync(FILE, JSON.stringify({ acc, userDoc, agents, formations }));
  console.log("Copie prête : " + agents.length + " fiches");
  process.exit(0);
}
const { acc, userDoc, agents, formations } = JSON.parse(fs.readFileSync(FILE, "utf8"));
const env = await initializeTestEnvironment({ projectId: "demo-lspd", firestore: { rules: fs.readFileSync("firestore.rules", "utf8"), host: "127.0.0.1", port: 8080 } });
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
const base = fs.readFileSync("firestore.rules", "utf8");
const START = "      allow update: if (!changed().hasAny(['name'])", END = "      allow delete: if can('edit');\n    }";
const i0 = base.indexOf(START), i1 = base.indexOf(END, i0);
const myA = agents.find(a => a.id === acc.agentId);
console.log("Grade du compte testé : " + (myA ? myA.data.grade : "pas de fiche"));
const P = v => "      allow update: if " + v + ";\n";
const variants = [
  ["gi('rookie') == 0", P("gi('rookie') == 0")],
  ["myGradeIdx() >= 0", P("myGradeIdx() >= 0")],
  ["myGradeIdx() > 1", P("myGradeIdx() > 1")],
  ["id != myAgent()", P("id != myAgent()")],
  ["gi(req.grade) == 1", P("gi(request.resource.data.get('grade', '')) == 1")],
  ["promotes(id)", P("promotes(id)")],
  ["originale", null],
  ["can('edit') seul", "      allow update: if can('edit');\n"],
  ["active() seul", "      allow update: if active();\n"],
  ["perms.edit lu directement", "      allow update: if myAccount().get('perms', {}).get('edit', false) == true;\n"],
  ["edit && changed", "      allow update: if can('edit') && !changed().hasAny(['grade', 'lastPromotion', 'formations']);\n"],
  ["sans promotes", base.slice(i0, i1).replace("promotes(id) ||", "")],
  ["okDate seul", "      allow update: if okDate(request.resource.data);\n"],
];
const r0 = rookies[0], ref0 = db.doc("agents/" + r0.id);
for (const [label, rule] of variants) {
  const txt = rule == null ? base : base.slice(0, i0) + rule + base.slice(i1);
  const put = await fetch("http://127.0.0.1:8080/emulator/v1/projects/demo-lspd:securityRules", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ rules: { files: [{ name: "firestore.rules", content: txt }] } }) });
  if (!put.ok) { console.log("Variante " + label + " : chargement refusé " + put.status + " " + (await put.text()).slice(0, 200)); continue; }
  console.log("Variante « " + label + " » : discord " + await tryW("d", () => ref0.set({ discord: "t" + Date.now() }, { merge: true })) + " · promotion " + await tryW("p", () => ref0.set({ grade: "officier1", status: "x", lastPromotion: "2026-12-09" }, { merge: true })));
  await env.withSecurityRulesDisabled(async ctx => { await ctx.firestore().doc("agents/" + r0.id).set(r0.data); });
}
await fetch("http://127.0.0.1:8080/emulator/v1/projects/demo-lspd:securityRules", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ rules: { files: [{ name: "firestore.rules", content: base }] } }) });
console.log("Champs de la fiche testée : " + Object.keys(r0.data).join(", "));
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
await env.cleanup();
