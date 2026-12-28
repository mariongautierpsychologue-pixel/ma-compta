# Ma compta

Application Mac (Electron). Les données sont chiffrées sur le Mac (scrypt + AES-256-GCM), puis synchronisées dans une ligne de la table `coffre` de Supabase.

- `npm install`, puis `npm start` : lancer l'application
- `npm test` : chiffrement et synchronisation ; `node test/ecran.js` : parcours complet (demande Playwright)
- `node fabriquer.js` : fabriquer l'application dans `dist/`
- `supabase.sql` : script à exécuter une fois dans Supabase

Aucune donnée ni clé ne doit être ajoutée à ce dépôt.

## Publier une mise à jour

Augmenter `version` dans `package.json`, lancer les tests, puis `node publier.js "Ce qui change"` et envoyer le dossier `maj/` sur la branche `main`. L'application installée la propose au démarrage suivant. Un changement d'Electron ou de `amorce.js` demande une réinstallation à la main.
