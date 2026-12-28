// Démarre la version la plus récente : celle livrée avec l'application, ou une mise à jour téléchargée.
const { app, dialog } = require('electron'), path = require('node:path')
if (process.env.COMPTA_DOSSIER && !app.isPackaged) app.setPath('userData', process.env.COMPTA_DOSSIER)
const { choisir, condamner } = require('./maj')
const base = path.join(app.getPath('userData'), 'versions'), v = choisir(base, require('./package.json').version)
if (!v) require('./main')
else try { require(path.join(base, v, 'main.js')) } catch (e) { // version défectueuse : on revient à celle livrée
  console.error('mise à jour', v, e.message); condamner(base); app.relaunch(); app.exit(0)
}
