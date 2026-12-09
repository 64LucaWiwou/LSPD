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
for (const r of rookies.slice(0, 1)) {
  const ref = db.doc("agents/" + r.id);
  console.log("Sondes sur " + r.data.name + " :");
  for (const [l, d] of [["discord", { discord: "test" }], ["acquired", { acquired: { test: true } }], ["status", { status: "x" }], ["supervisor", { supervisor: null }]])
    console.log("   " + l + " : " + await tryW(l, () => ref.set(d, { merge: true })));
  // détail de l'évaluation des règles (couverture de l'émulateur) pour le bloc des fiches agents
  try {
    const cov = await (await fetch("http://127.0.0.1:8080/emulator/v1/projects/demo-lspd:ruleCoverage")).json();
    const lines = (cov.report || []).filter(x => x.sourcePosition && x.sourcePosition.line >= 120 && x.sourcePosition.line <= 145);
    lines.forEach(x => console.log("   L" + x.sourcePosition.line + ":" + x.sourcePosition.column + " " + JSON.stringify((x.values || []).map(v => [v.value, v.count]))));
  } catch (e) { console.log("couverture indisponible " + e.message); }
}
for (const r of rookies) {
  const ref = db.doc("agents/" + r.id);
  const res = [];
  const f0 = Object.keys(r.data.formations || {})[0] || "marie";
  res.push("module " + f0 + " : " + await tryW("m", () => ref.set({ formations: { [f0]: { acquired: { test: true } } } }, { merge: true })));
  res.push("statut validé " + f0 + " : " + await tryW("s", () => ref.set({ formations: { [f0]: { status: "valide", validatedBy: "x", validatedAt: "2026-12-09" } } }, { merge: true })));
  res.push("critère de grade : " + await tryW("c", () => ref.set({ acquired: { test: true } }, { merge: true })));
  console.log(" - " + (r.data.name || r.id) + " : " + res.join(" · "));
}
await env.cleanup();
