// Chiffrement, copie locale et synchronisation. Aucun code Electron ici, pour pouvoir le tester seul.
const crypto = require('node:crypto'), fs = require('node:fs'), path = require('node:path')
const COLLECTIONS = ['receipts', 'expenses', 'months', 'quarters', 'settings']
const err = (code, message) => Object.assign(new Error(message), { code })

// --- Clés : un seul mot de passe, deux clés indépendantes. Supabase ne reçoit que la clé de connexion.
async function deriver(email, motDePasse, N = 2 ** 17) {
  const sel = crypto.createHash('sha256').update('ma-compta/v1/' + email.trim().toLowerCase()).digest()
  const maitre = await new Promise((ok, ko) => crypto.scrypt(motDePasse.normalize('NFKC'), sel, 32, { N, r: 8, p: 1, maxmem: 256 * 1024 * 1024 }, (e, k) => e ? ko(e) : ok(k)))
  const sous = info => Buffer.from(crypto.hkdfSync('sha256', maitre, Buffer.alloc(0), 'ma-compta/v1/' + info, 32))
  return { donnees: sous('donnees'), connexion: sous('connexion').toString('base64url') }
}
function chiffrer(cle, objet) {
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', cle, iv)
  c.setAAD(Buffer.from('ma-compta/v1'))
  const corps = Buffer.concat([c.update(JSON.stringify(objet), 'utf8'), c.final()])
  return 'v1.' + Buffer.concat([iv, c.getAuthTag(), corps]).toString('base64')
}
function dechiffrer(cle, texte) {
  try {
    if (!String(texte).startsWith('v1.')) throw 0
    const b = Buffer.from(texte.slice(3), 'base64'), d = crypto.createDecipheriv('aes-256-gcm', cle, b.subarray(0, 12), { authTagLength: 16 })
    d.setAAD(Buffer.from('ma-compta/v1')); d.setAuthTag(b.subarray(12, 28))
    return JSON.parse(Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8'))
  } catch { throw err('CLE', 'Déchiffrement impossible.') }
}

// --- Documents : { "receipts/abc": { v: valeur ou null si supprimé, t: date de modification } }
const trie = x => JSON.stringify(x, (k, v) => v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a < b ? -1 : 1)) : v)
const memeDocs = (a, b) => trie(a) === trie(b)
function fusionner(a, b) {
  const r = { ...a }
  for (const [k, x] of Object.entries(b)) {
    const y = r[k]
    if (!y || x.t > y.t || (x.t === y.t && trie(x) > trie(y))) r[k] = x
  }
  return r
}
function cheminValide(p) { const [c, id, ...z] = String(p).split('/'); return COLLECTIONS.includes(c) && /^[\w.-]{1,100}$/.test(id || '') && !z.length }

function verifierProjet(url, cle) {
  let u; try { u = new URL(String(url).trim()) } catch { throw err('URL', 'L’adresse du projet n’est pas valide. Exemple : https://abcd.supabase.co') }
  const local = ['127.0.0.1', 'localhost'].includes(u.hostname)
  if (u.protocol !== 'https:' && !local) throw err('URL', 'L’adresse du projet doit commencer par https://')
  if (u.hostname === 'supabase.com' || u.hostname.endsWith('.supabase.com')) throw err('URL', 'C’est l’adresse du site Supabase. Il faut celle du projet, qui se termine par .supabase.co')
  cle = String(cle).trim()
  let role = ''; try { role = JSON.parse(Buffer.from(cle.split('.')[1], 'base64url')).role } catch {}
  if (cle.startsWith('sb_secret_') || role === 'service_role') throw err('SECRETE', 'C’est la clé secrète. Utilisez la clé publique (« publishable » ou « anon »).')
  if (!cle.startsWith('sb_publishable_') && role !== 'anon') throw err('CLEPUB', 'La clé publique n’est pas reconnue. Elle commence par sb_publishable_ ou par eyJ.')
  return { url: u.origin, cle }
}

function ecrire(f, texte) { // écriture atomique : jamais de fichier à moitié écrit
  fs.mkdirSync(path.dirname(f), { recursive: true })
  const t = f + '.tmp', d = fs.openSync(t, 'w', 0o600)
  try { fs.writeFileSync(d, texte); fs.fsyncSync(d) } finally { fs.closeSync(d) }
  fs.renameSync(t, f)
}
const lireJson = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')) } catch (e) { if (e.code === 'ENOENT') return null; throw e } }

class Coffre {
  constructor(dossier, { fetch: f = globalThis.fetch, N, surChangement = () => {}, surEtat = () => {} } = {}) {
    Object.assign(this, { dossier, fetch: f, N, surChangement, surEtat, docs: {}, rev: 0, cles: null, session: null, aEnvoyer: false, file: Promise.resolve() })
    this.fCoffre = path.join(dossier, 'coffre.json'); this.fConfig = path.join(dossier, 'config.json'); this.dCopies = path.join(dossier, 'copies')
    this.etat = { type: 'attente', message: '', date: null }
  }
  get config() { return lireJson(this.fConfig) }
  regler(x) { ecrire(this.fConfig, JSON.stringify({ ...this.config, ...x })) }
  dire(type, message = '') { this.etat = { type, message, date: type === 'ok' ? Date.now() : this.etat.date }; this.surEtat(this.etat) }

  async appel(chemin, { methode = 'GET', corps, jeton, entetes = {} } = {}) {
    let r
    try {
      r = await this.fetch(this.projet.url + chemin, {
        method: methode, signal: AbortSignal.timeout(20000), body: corps && JSON.stringify(corps),
        headers: { apikey: this.projet.cle, 'content-type': 'application/json', ...(jeton ? { authorization: 'Bearer ' + jeton } : {}), ...entetes }
      })
    } catch { throw err('RESEAU', 'Supabase ne répond pas. Vérifiez internet. Si le projet est en pause, relancez-le sur supabase.com.') }
    const t = await r.text(); let j = null; try { j = t ? JSON.parse(t) : null } catch {}
    if (r.ok) return j
    if (r.status >= 500) throw err('RESEAU', 'Supabase ne répond pas. Si le projet est en pause, relancez-le sur supabase.com.')
    throw Object.assign(err('HTTP', j?.msg || j?.message || j?.error_description || 'Erreur ' + r.status), { status: r.status, detail: j?.error_code || j?.code || j?.error || '' })
  }
  garder(s) { this.session = { acces: s.access_token, refresh: s.refresh_token, fin: Date.now() + (s.expires_in - 60) * 1000, uid: s.user?.id || this.session?.uid } }
  async connecter() {
    try { this.garder(await this.appel('/auth/v1/token?grant_type=password', { methode: 'POST', corps: { email: this.email, password: this.cles.connexion } })) }
    catch (e) {
      if (e.detail === 'email_not_confirmed') throw err('MAIL', 'Ouvrez d’abord le mail de confirmation envoyé par Supabase, puis réessayez.')
      if (e.detail === 'invalid_credentials' || e.detail === 'invalid_grant') throw err('MDP', 'Email ou mot de passe incorrect.')
      if (e.status === 401) throw err('CLEPUB', 'Supabase refuse la clé publique. Vérifiez l’adresse et la clé du projet.')
      throw e
    }
  }
  async jeton() {
    if (this.session && Date.now() < this.session.fin) return this.session.acces
    if (this.session?.refresh) try {
      this.garder(await this.appel('/auth/v1/token?grant_type=refresh_token', { methode: 'POST', corps: { refresh_token: this.session.refresh } })); return this.session.acces
    } catch (e) { if (e.code === 'RESEAU') throw e }
    await this.connecter(); return this.session.acces
  }

  // Première utilisation (creer = true) ou coffre existant sur un nouveau Mac.
  async installer({ url, cle, email, motDePasse, creer }) {
    this.projet = verifierProjet(url, cle); this.email = String(email).trim().toLowerCase()
    if (!/^\S+@\S+\.\S+$/.test(this.email)) throw err('EMAIL', 'L’adresse email n’est pas valide.')
    if (creer && motDePasse.length < 12) throw err('MDP', 'Choisissez un mot de passe d’au moins 12 caractères.')
    this.cles = await deriver(this.email, motDePasse, this.N); this.session = null; this.docs = {}; this.rev = 0
    try {
      if (creer) {
        let s
        try { s = await this.appel('/auth/v1/signup', { methode: 'POST', corps: { email: this.email, password: this.cles.connexion } }) }
        catch (e) {
          if (['user_already_exists', 'email_exists'].includes(e.detail)) throw err('EXISTE', 'Ce compte existe déjà. Choisissez « J’ai déjà un coffre ».')
          if (e.detail === 'signup_disabled') throw err('FERME', 'Les inscriptions sont fermées dans ce projet Supabase. Rouvrez-les le temps de créer le compte.')
          if (e.status === 401) throw err('CLEPUB', 'Supabase refuse la clé publique. Vérifiez l’adresse et la clé du projet.')
          throw e
        }
        if (!s?.access_token) return { confirmer: true }
        this.garder(s)
      } else await this.connecter()
      const distant = await this.lireDistant()
      if (distant) { this.docs = dechiffrer(this.cles.donnees, distant.payload); this.rev = distant.rev }
      this.enregistrerLocal(!distant)
      this.regler({ ...this.projet, email: this.email })
      await this.synchroniser()
      return { ok: true }
    } catch (e) { this.cles = null; throw e }
  }
  async ouvrir(motDePasse) {
    const c = this.config; this.projet = { url: c.url, cle: c.cle }; this.email = c.email
    const cles = await deriver(c.email, motDePasse, this.N), local = lireJson(this.fCoffre)
    if (!local) { return this.installer({ ...c, motDePasse, creer: false }) }
    try { this.docs = dechiffrer(cles.donnees, local.payload) } catch { throw err('MDP', 'Mot de passe incorrect.') }
    this.cles = cles; this.rev = local.rev; this.aEnvoyer = local.aEnvoyer; this.session = null
    this.dire('attente'); this.synchroniser()
    return { ok: true }
  }
  verrouiller() { this.cles = this.session = null; this.docs = {}; this.aEnvoyer = false }

  enregistrerLocal(aEnvoyer) {
    const payload = chiffrer(this.cles.donnees, this.docs)
    ecrire(this.fCoffre, JSON.stringify({ rev: this.rev, aEnvoyer, payload })); this.aEnvoyer = aEnvoyer
    const j = new Date(), jour = [j.getFullYear(), j.getMonth() + 1, j.getDate()].map(x => String(x).padStart(2, '0')).join('-')
    try { // une copie chiffrée par jour, 60 jours gardés
      ecrire(path.join(this.dCopies, jour + '.compta'), payload)
      for (const f of this.copies().slice(60)) fs.unlinkSync(path.join(this.dCopies, f))
    } catch (e) { console.error('copie', e.code) }
  }
  copies() { try { return fs.readdirSync(this.dCopies).filter(f => /^\d{4}-\d\d-\d\d\.compta$/.test(f)).sort().reverse() } catch { return [] } }
  restaurer(nom) {
    if (!this.copies().includes(nom)) throw err('COPIE', 'Copie introuvable.')
    this.remplacer(Object.fromEntries(Object.entries(dechiffrer(this.cles.donnees, fs.readFileSync(path.join(this.dCopies, nom), 'utf8'))).filter(([, x]) => x.v !== null).map(([k, x]) => [k, x.v])))
  }
  remplacer(vals) { // remplace tout, en gardant la trace des suppressions
    for (const k in vals) if (!cheminValide(k) || !vals[k] || typeof vals[k] !== 'object') throw err('FORMAT', 'Ce fichier n’est pas un export de Ma compta.')
    const n = { ...this.docs }
    for (const k of new Set([...Object.keys(n), ...Object.keys(vals)])) n[k] = { v: vals[k] ?? null, t: this.heure(k) }
    this.docs = n; this.enregistrerLocal(true); this.surChangement(); this.synchroniser()
  }
  heure(k) { return Math.max(Date.now(), (this.docs[k]?.t || 0) + 1) }
  valeurs() { return Object.fromEntries(Object.entries(this.docs).filter(([, x]) => x.v !== null).map(([k, x]) => [k, x.v])) }
  ecrireDoc(k, v) {
    if (!this.cles) throw err('FERME', 'Le coffre est verrouillé.')
    if (!cheminValide(k)) throw err('CHEMIN', 'Chemin refusé.')
    const avant = this.docs; this.docs = { ...avant, [k]: { v, t: this.heure(k) } }
    try { this.enregistrerLocal(true) } catch (e) { this.docs = avant; throw e }
    this.synchroniser()
  }

  async lireDistant() {
    const l = await this.appel('/rest/v1/coffre?select=rev,payload&user_id=eq.' + this.session.uid, { jeton: await this.jeton() }); return l?.[0] || null
  }
  synchroniser() { return this.file = this.file.then(() => this.cles && this._sync()).catch(e => {
      if (!this.cles) return
      const table = e.detail === 'PGRST205' || e.detail === '42P01'
      this.dire(e.code === 'RESEAU' ? 'horsligne' : 'erreur', e.code === 'CLE' ? 'La version en ligne est chiffrée avec un autre mot de passe. Rien n’a été remplacé.' : table ? 'La table « coffre » n’existe pas dans Supabase. Exécutez le script SQL.' : e.message)
    }) }
  async _sync() {
    const cles = this.cles
    this.dire('envoi')
    for (let i = 0; i < 5; i++) {
      await this.jeton()
      const d = await this.lireDistant()
      if (this.cles !== cles) return
      const enLigne = d ? (d.rev === this.rev && !this.aEnvoyer ? this.docs : dechiffrer(cles.donnees, d.payload)) : null
      const fusion = enLigne ? fusionner(this.docs, enLigne) : this.docs, change = !memeDocs(fusion, this.docs)
      this.docs = fusion
      if (enLigne && memeDocs(fusion, enLigne)) {
        if (change || this.rev !== d.rev || this.aEnvoyer) { this.rev = d.rev; this.enregistrerLocal(false) }
        if (change) this.surChangement()
        return this.dire('ok')
      }
      if (change) { this.enregistrerLocal(true); this.surChangement() }
      const envoye = this.docs, rev = (d?.rev || 0) + 1, corps = { rev, payload: chiffrer(cles.donnees, envoye), updated_at: new Date().toISOString() }, jeton = await this.jeton(), entetes = { prefer: 'return=representation' }
      let r
      try {
        r = d ? await this.appel(`/rest/v1/coffre?select=rev&user_id=eq.${this.session.uid}&rev=eq.${d.rev}`, { methode: 'PATCH', corps, jeton, entetes })
          : await this.appel('/rest/v1/coffre?select=rev', { methode: 'POST', corps, jeton, entetes })
      } catch (e) { if (e.status !== 409) throw e }
      if (this.cles !== cles) return
      if (r?.length) { this.rev = rev; const encore = this.docs !== envoye; this.enregistrerLocal(encore); if (!encore) return this.dire('ok') }
      // sinon un autre Mac a écrit entre-temps, ou une saisie est arrivée : on recommence
    }
    this.dire('horsligne', 'Synchronisation en attente.')
  }
}
module.exports = { Coffre, deriver, chiffrer, dechiffrer, fusionner, verifierProjet, cheminValide }
