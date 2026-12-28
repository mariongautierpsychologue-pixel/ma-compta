const { contextBridge, ipcRenderer } = require('electron')
const appel = n => async (...a) => { const r = await ipcRenderer.invoke(n, ...a); if (r.erreur) throw Object.assign(new Error(r.erreur), { code: r.code }); return r.ok }
const o = {}
for (const n of ['config', 'sql', 'ouvrir', 'verrouiller', 'lire', 'ecrire', 'synchroniser', 'enregistrerExcel', 'copieExcel', 'reglerExcel', 'importer', 'restaurer', 'chercherMaj', 'installerMaj', 'infoMaj']) o[n] = appel(n)
// contextBridge ne garde que le message des erreurs : l'installation renvoie donc son résultat brut
o.installer = x => ipcRenderer.invoke('installer', x)
o.surDonnees = f => { ipcRenderer.on('donnees', () => f()) }
o.surEtat = f => { ipcRenderer.on('etat', (e, x) => f(x)) }
o.surMaj = f => { ipcRenderer.on('maj', (e, x) => f(x)) }
contextBridge.exposeInMainWorld('compta', o)
