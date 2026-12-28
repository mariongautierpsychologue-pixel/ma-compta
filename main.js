const { app, BrowserWindow, ipcMain, dialog, Menu, shell, clipboard, session, net } = require('electron')
const path = require('node:path'), fs = require('node:fs'), { fileURLToPath } = require('node:url')
const { Coffre } = require('./coffre'), maj = require('./maj')
const VERSION = require('./package.json').version, DEPOT = require('./depot.json').depot, versions = path.join(app.getPath('userData'), 'versions')
const ADRESSE = (!app.isPackaged && process.env.COMPTA_MAJ) || (DEPOT && `https://raw.githubusercontent.com/${DEPOT}/main/maj`)
if (!app.requestSingleInstanceLock()) app.quit()
app.commandLine.appendSwitch('disable-component-update')
let fen, coffre, quitte = false, annonce = null
const page = n => path.join(__dirname, 'ui', n)
const dit = (c, x) => fen && !fen.isDestroyed() && fen.webContents.send(c, x)

function fenetre() {
  fen = new BrowserWindow({ width: 1180, height: 860, minWidth: 420, minHeight: 500, title: 'Ma compta', backgroundColor: '#fdeff3', webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, spellcheck: false, nodeIntegration: false } })
  fen.webContents.setWindowOpenHandler(({ url }) => { if (/^https:\/\/supabase\.com\//.test(url)) shell.openExternal(url); return { action: 'deny' } })
  fen.webContents.on('will-navigate', e => e.preventDefault())
  fen.on('focus', () => coffre.cles && coffre.synchroniser())
  fen.on('closed', () => { fen = null; envoyer().finally(() => coffre.verrouiller()) })
  fen.loadFile(page(coffre.cles ? 'index.html' : 'acces.html'))
}
const envoyer = () => coffre.cles && coffre.aEnvoyer ? Promise.race([coffre.synchroniser(), new Promise(r => setTimeout(r, 5000))]) : Promise.resolve()
async function verrouiller() { if (!coffre.cles) return; await envoyer(); coffre.verrouiller(); fen?.loadFile(page('acces.html')) }

const telecharge = (u, o) => net.fetch(u, o)
async function chercherMaj() { if (ADRESSE) { annonce = await maj.chercher(ADRESSE, VERSION, telecharge); if (annonce) dit('maj', annonce) } return annonce }
async function installerMaj() { if (!annonce) return; await maj.installer(ADRESSE, annonce, versions, telecharge); await envoyer(); app.relaunch(); app.quit() }
async function menuMaj() { // reste utilisable même si une page a un défaut
  try {
    const a = await chercherMaj()
    if (!a) return dialog.showMessageBox({ message: 'Ma compta est à jour', detail: 'Version ' + VERSION, buttons: ['OK'] })
    if ((await dialog.showMessageBox({ message: `La version ${a.version} est disponible`, detail: a.notes, buttons: ['Mettre à jour', 'Plus tard'], cancelId: 1 })).response === 0) await installerMaj()
  } catch (e) { dialog.showMessageBox({ type: 'warning', message: 'Mise à jour impossible', detail: e.message, buttons: ['OK'] }) }
}
const canaux = {
  chercherMaj, installerMaj, infoMaj: () => ({ version: VERSION, annonce, active: !!ADRESSE }),
  config: () => { const c = coffre.config; return c && { url: c.url, email: c.email } },
  sql: () => { clipboard.writeText(fs.readFileSync(path.join(__dirname, 'supabase.sql'), 'utf8')) },
  installer: async o => { const r = await coffre.installer(o); if (r.ok) fen.loadFile(page('index.html')); return r },
  ouvrir: async mdp => { await coffre.ouvrir(mdp); fen.loadFile(page('index.html')) },
  verrouiller,
  lire: () => coffre.cles ? { valeurs: coffre.valeurs(), etat: coffre.etat, excel: !!coffre.config.excel, copies: coffre.copies(), email: coffre.email } : null,
  ecrire: (k, v) => coffre.ecrireDoc(k, v),
  synchroniser: () => coffre.synchroniser(),
  enregistrerExcel: async (nom, data) => {
    const r = await dialog.showSaveDialog(fen, { defaultPath: path.join(app.getPath('documents'), path.basename(nom)), filters: [{ name: 'Excel', extensions: ['xlsx'] }] })
    if (r.canceled) return false
    fs.writeFileSync(r.filePath, Buffer.from(data)); return true
  },
  copieExcel: data => { if (!coffre.cles || !coffre.config.excel) return; const d = path.join(app.getPath('documents'), 'Ma compta'); fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, 'Ma compta.xlsx'), Buffer.from(data), { mode: 0o600 }) },
  reglerExcel: oui => coffre.regler({ excel: !!oui }),
  importer: async () => {
    const r = await dialog.showOpenDialog(fen, { title: 'Importer des données', properties: ['openFile'], filters: [{ name: 'Données Ma compta', extensions: ['json'] }] })
    if (r.canceled) return false
    let j; try { j = JSON.parse(fs.readFileSync(r.filePaths[0], 'utf8')) } catch {}
    if (j?.format !== 'ma-compta' || !j.documents || typeof j.documents !== 'object') throw Error('Ce fichier n’est pas un export de Ma compta.')
    if (Object.keys(coffre.valeurs()).length && !await sur('Remplacer les données actuelles par celles du fichier ?', 'Remplacer')) return false
    coffre.remplacer(j.documents); return true
  },
  restaurer: async nom => { if (!await sur('Revenir à la copie du ' + nom.slice(0, 10).split('-').reverse().join('/') + ' ?', 'Restaurer')) return false; coffre.restaurer(nom); return true }
}
const locale = u => { try { return path.dirname(fileURLToPath(u.split('#')[0])) === path.join(__dirname, 'ui') } catch { return false } }
async function sur(message, oui) { return (await dialog.showMessageBox(fen, { type: 'warning', message, detail: 'Les données actuelles seront remplacées, ici et dans Supabase.', buttons: [oui, 'Annuler'], defaultId: 1, cancelId: 1 })).response === 0 }
for (const [n, f] of Object.entries(canaux)) ipcMain.handle(n, async (e, ...a) => {
  if (e.sender !== fen?.webContents || !locale(e.senderFrame?.url)) return { erreur: 'Refusé.' }
  try { const ok = await f(...a); if (n === 'config' || n === 'lire') maj.confirmer(versions, VERSION); return { ok } } catch (x) { if (!x.code || x.code.length > 9) console.error(x.message); return { erreur: x.message, code: x.code } }
})

app.whenReady().then(() => {
  coffre = new Coffre(app.getPath('userData'), { fetch: (...a) => net.fetch(...a), surChangement: () => dit('donnees'), surEtat: e => dit('etat', e) })
  session.defaultSession.setSpellCheckerEnabled(false)
  session.defaultSession.setPermissionRequestHandler((w, p, r) => r(false))
  app.setAboutPanelOptions({ applicationName: 'Ma compta', applicationVersion: VERSION, version: '' })
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: 'Ma compta', submenu: [{ role: 'about', label: 'À propos de Ma compta' }, { label: 'Rechercher une mise à jour…', click: menuMaj }, { type: 'separator' }, { label: 'Verrouiller', accelerator: 'CmdOrCtrl+L', click: verrouiller }, { type: 'separator' }, { role: 'hide', label: 'Masquer' }, { role: 'quit', label: 'Quitter Ma compta' }] },
    { label: 'Édition', submenu: [{ role: 'undo', label: 'Annuler' }, { role: 'redo', label: 'Rétablir' }, { type: 'separator' }, { role: 'cut', label: 'Couper' }, { role: 'copy', label: 'Copier' }, { role: 'paste', label: 'Coller' }, { role: 'selectAll', label: 'Tout sélectionner' }] },
    { label: 'Présentation', submenu: [{ role: 'zoomIn', label: 'Agrandir' }, { role: 'zoomOut', label: 'Réduire' }, { role: 'resetZoom', label: 'Taille réelle' }, { role: 'togglefullscreen', label: 'Plein écran' }] },
    { role: 'windowMenu', label: 'Fenêtre' }
  ]))
  fenetre()
  const discret = () => chercherMaj().catch(() => {}); setTimeout(discret, 3000); setInterval(discret, 6 * 3600e3)
  setInterval(() => coffre.cles && coffre.synchroniser(), 60000)
  app.on('activate', () => fen || fenetre())
  app.on('second-instance', () => { if (!fen) return fenetre(); if (fen.isMinimized()) fen.restore(); fen.focus() })
})
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit() })
app.on('before-quit', e => { if (quitte || !coffre?.cles || !coffre.aEnvoyer) return; e.preventDefault(); envoyer().finally(() => { quitte = true; app.quit() }) })
