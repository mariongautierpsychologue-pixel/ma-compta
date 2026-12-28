// Mises à jour : petit paquet de code téléchargé depuis le dépôt GitHub, vérifié, puis lancé au redémarrage.
const crypto = require('node:crypto'), fs = require('node:fs'), path = require('node:path')
const FICHIERS = ['package.json', 'depot.json', 'main.js', 'maj.js', 'coffre.js', 'preload.js', 'supabase.sql']
const VERSION = /^\d+\.\d+\.\d+$/
const plusRecente = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i]; return false }
const nomValide = n => FICHIERS.includes(n) || (/^ui\/([\w-]+\/)?[\w-][\w.-]*$/.test(n) && !n.includes('..'))
const sha = b => crypto.createHash('sha256').update(b).digest('hex')
const lire = b => { try { return JSON.parse(fs.readFileSync(path.join(b, 'etat.json'), 'utf8')) } catch { return {} } }
const noter = (b, e) => { fs.mkdirSync(b, { recursive: true }); const f = path.join(b, 'etat.json'); fs.writeFileSync(f + '.tmp', JSON.stringify(e)); fs.renameSync(f + '.tmp', f) }

function choisir(base, livree) { // deux démarrages ratés de suite : la version est abandonnée
  const e = lire(base)
  if (!VERSION.test(e.active || '') || !plusRecente(e.active, livree) || (e.essais || 0) >= 2 || !fs.existsSync(path.join(base, e.active, 'main.js'))) return null
  try { noter(base, { ...e, essais: (e.essais || 0) + 1 }) } catch { return null }
  return e.active
}
const condamner = base => noter(base, { ...lire(base), essais: 9 })
const confirmer = (base, version) => { const e = lire(base); if (e.active === version && e.essais) noter(base, { ...e, essais: 0 }) }

async function chercher(adresse, version, f) {
  const r = await f(adresse + '/version.json', { cache: 'no-store', signal: AbortSignal.timeout(15000) })
  if (!r.ok) throw Error('Impossible de vérifier les mises à jour pour le moment.')
  const j = JSON.parse(await r.text())
  if (!VERSION.test(j.version) || !/^[0-9a-f]{64}$/.test(j.sha256)) throw Error('L’annonce de mise à jour est illisible.')
  return plusRecente(j.version, version) ? { version: j.version, sha256: j.sha256, notes: String(j.notes || '').slice(0, 500) } : null
}
async function installer(adresse, annonce, base, f) {
  const r = await f(`${adresse}/paquet-${annonce.version}.json`, { signal: AbortSignal.timeout(60000) })
  if (!r.ok) throw Error('Le téléchargement a échoué. Réessayez plus tard.')
  const b = Buffer.from(await r.arrayBuffer())
  if (b.length > 20e6 || sha(b) !== annonce.sha256) throw Error('Le fichier reçu est incomplet ou modifié. Rien n’a été installé.')
  const p = JSON.parse(b.toString('utf8')), noms = Object.keys(p.fichiers)
  if (p.version !== annonce.version || !noms.every(nomValide) || !FICHIERS.every(n => noms.includes(n))) throw Error('Cette mise à jour n’est pas valide. Rien n’a été installé.')
  const tmp = path.join(base, 'tmp'), fin = path.join(base, p.version)
  fs.rmSync(tmp, { recursive: true, force: true })
  for (const n of noms) { const c = path.join(tmp, n); fs.mkdirSync(path.dirname(c), { recursive: true }); fs.writeFileSync(c, Buffer.from(p.fichiers[n], 'base64')) }
  fs.rmSync(fin, { recursive: true, force: true }); fs.renameSync(tmp, fin)
  const avant = lire(base).active; noter(base, { active: p.version, essais: 0 })
  for (const d of fs.readdirSync(base)) if (VERSION.test(d) && d !== p.version && d !== avant) fs.rmSync(path.join(base, d), { recursive: true, force: true })
}
function emballer(racine) { // utilisé par publier.js
  const ui = d => fs.readdirSync(path.join(racine, d), { withFileTypes: true }).flatMap(x => x.isDirectory() ? ui(d + '/' + x.name) : [d + '/' + x.name])
  const version = JSON.parse(fs.readFileSync(path.join(racine, 'package.json'), 'utf8')).version, fichiers = {}
  for (const n of [...FICHIERS, ...ui('ui')]) { if (!nomValide(n)) throw Error('Nom refusé : ' + n); fichiers[n] = fs.readFileSync(path.join(racine, n)).toString('base64') }
  const paquet = Buffer.from(JSON.stringify({ version, fichiers })); return { version, paquet, sha256: sha(paquet) }
}
module.exports = { choisir, condamner, confirmer, chercher, installer, emballer, plusRecente }
