# LSPD — Centre de commandement

Intranet du Los Santos Police Department (et du BCSO) pour le serveur GTA RP : registre des agents, formations, examens, dispatch, messagerie et administration.

Site : https://64lucawiwou.github.io/LSPD/

## Organisation du dépôt

```
index.html               page principale du site
mobile.html              aperçu « version téléphone »
offline.html             page affichée sans connexion
manifest.webmanifest     installation comme application (téléphone et ordinateur)
sw.js                    service worker : notifications et page hors connexion

css/site.css             styles du site
js/app.js                code du site (Firebase, toutes les pages)

assets/img/              logos (LSPD, BCSO)
assets/icons/            icônes de l'application et des notifications

firebase/firestore.rules règles de sécurité Firestore, à publier dans la console Firebase

scripts/automatique/     tâches lancées toutes seules par GitHub Actions
  auth-cleanup.mjs         retire de Firebase les comptes supprimés
  discord-backup.mjs       sauvegarde quotidienne sur Discord
  discord-logs.mjs         journal des actions sur Discord
  push-notifs.mjs          notifications sur les téléphones
  rotate-owner-password.mjs  nouveau mot de passe propriétaire chaque jour
scripts/diagnostic/      vérifications en lecture seule
  diag-fchat.mjs           état des salons et des données
  rules-test.mjs           rejoue les règles dans l'émulateur sur une copie des données
scripts/maintenance/     outils ponctuels lancés à la main
  fix-name.mjs + fix-name.json  remplace un nom dans la base

.github/workflows/       une tâche GitHub Actions par script
```

Dans l'onglet **Actions** de GitHub, les tâches sont classées par leur nom :
- **Automatique ·** tourne seule selon son horaire ;
- **Diagnostic ·** se lance à la main, ne modifie jamais la base ;
- **Maintenance ·** se lance à la main, pour une correction ponctuelle.

## Mettre à jour

1. Les fichiers du site sont servis par GitHub Pages dès qu'ils sont sur `main`.
2. Après chaque changement de `css/site.css` ou `js/app.js`, le numéro `?v=` est changé dans `index.html` pour que les navigateurs prennent la nouvelle version.
3. Quand `firebase/firestore.rules` change : copier tout le fichier dans Firebase › Firestore Database › Règles, puis « Publier ».

## Secrets

Les clés (compte de service Firebase, webhooks Discord) sont rangées dans les secrets GitHub du dépôt, jamais dans les fichiers.
