// Lecture seule : exporte les suggestions/bugs dans un fichier (téléchargé puis supprimé par l'administrateur du dépôt).
// Rien n'est écrit dans les journaux publics.
import admin from "firebase-admin";
import { writeFileSync } from "node:fs";
admin.initializeApp({ credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)) });
const s = await admin.firestore().collection("feedback").get();
const rows = s.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
  .map(x => ({ id: x.id, type: x.type, status: x.status, votes: Object.keys(x.votes || {}).length, by: x.byName, at: new Date(x.createdAt || 0).toISOString(), text: x.text, reply: x.reply || null }));
writeFileSync("feedback.json", JSON.stringify(rows, null, 2));
console.log(rows.length + " suggestion(s) exportée(s)");
