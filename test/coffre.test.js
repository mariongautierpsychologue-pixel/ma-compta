const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), os = require('node:os'), path = require('node:path')
const { Coffre, deriver, chiffrer, dechiffrer, verifierProjet } = require('../coffre'), faux = require('./faux-supabase')
const dir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'compta-')), N = 1024, cle = 'sb_publishable_test', email = 'a@b.fr', motDePasse = 'une phrase assez longue'
const neuf = (d = dir()) => new Coffre(d, { N })
test('chiffrement', async () => {
  const k = await deriver(email, motDePasse, N), t = chiffrer(k.donnees, { a: 'secret' })
  assert.deepEqual(dechiffrer(k.donnees, t), { a: 'secret' }); assert.notEqual(t, chiffrer(k.donnees, { a: 'secret' }))
  const x = Buffer.from(t.slice(3), 'base64'); x[x.length - 1] ^= 1
  assert.throws(() => dechiffrer(k.donnees, 'v1.' + x.toString('base64')), { code: 'CLE' })
  assert.throws(() => dechiffrer(Buffer.from(k.connexion, 'base64url'), t), { code: 'CLE' })
})
test('clé secrète et mauvaise adresse refusées', () => {
  assert.throws(() => verifierProjet('https://a.supabase.co', 'sb_secret_x'), { code: 'SECRETE' })
  assert.throws(() => verifierProjet('https://a.supabase.co', 'a.' + Buffer.from('{"role":"service_role"}').toString('base64url') + '.c'), { code: 'SECRETE' })
  assert.throws(() => verifierProjet('http://a.supabase.co', cle), { code: 'URL' }); assert.throws(() => verifierProjet('https://supabase.com/dashboard', cle), { code: 'URL' })
})
test('rien de lisible ne sort du Mac', async () => {
  const s = await faux(), d = dir(), c = neuf(d); await c.installer({ url: s.url, cle, email, motDePasse, creer: true })
  c.ecrireDoc('expenses/x', { label: 'Fournitures', amount: 4200, m: '2026-12' }); await c.file
  const local = fs.readdirSync(d, { recursive: true }).filter(f => fs.statSync(path.join(d, f)).isFile()).map(f => fs.readFileSync(path.join(d, f), 'utf8')).join()
  for (const t of [s.vus.join(), local]) { assert(!t.includes('Fournitures')); assert(!t.includes(motDePasse)) }
  assert(!local.includes(s.comptes[email])); assert.equal(c.etat.type, 'ok'); s.fermer()
})
test('deux Mac, saisies hors ligne, suppression, conflit', async () => {
  const s = await faux(), a = neuf(), b = neuf()
  await a.installer({ url: s.url, cle, email, motDePasse, creer: true }); a.ecrireDoc('receipts/1', { n: 1 }); await a.file
  await b.installer({ url: s.url, cle, email, motDePasse, creer: false }); assert.deepEqual(b.valeurs(), { 'receipts/1': { n: 1 } })
  s.panne = true; a.ecrireDoc('receipts/2', { n: 2 }); b.ecrireDoc('receipts/3', { n: 3 }); b.ecrireDoc('receipts/1', null); await a.file; await b.file
  assert.equal(a.etat.type, 'horsligne'); s.panne = false
  await Promise.all([a.synchroniser(), b.synchroniser()]); await a.synchroniser(); await b.synchroniser()
  assert.deepEqual(a.valeurs(), { 'receipts/2': { n: 2 }, 'receipts/3': { n: 3 } }); assert.deepEqual(b.valeurs(), a.valeurs()); assert.equal(b.etat.type, 'ok'); s.fermer()
})
test('réouverture, mauvais mot de passe, hors ligne puis envoi', async () => {
  const s = await faux(), d = dir(), a = neuf(d); await a.installer({ url: s.url, cle, email, motDePasse, creer: true }); a.ecrireDoc('months/2026-12', { pay: 1 }); await a.file
  const b = neuf(d); await assert.rejects(b.ouvrir('autre'), { code: 'MDP' }); s.panne = true; await b.ouvrir(motDePasse); b.ecrireDoc('months/2026-12', { pay: 2 }); await b.file; assert.equal(b.etat.type, 'horsligne')
  s.panne = false; const c = neuf(d); await c.ouvrir(motDePasse); await c.file; assert.equal(c.etat.type, 'ok')
  const e = neuf(); await e.installer({ url: s.url, cle, email, motDePasse, creer: false }); assert.deepEqual(e.valeurs(), { 'months/2026-12': { pay: 2 } })
  await assert.rejects(neuf().installer({ url: s.url, cle, email, motDePasse: 'faux mot de passe', creer: false }), { code: 'MDP' }); s.fermer()
})
test('coffre en ligne illisible : jamais remplacé', async () => {
  const s = await faux(), a = neuf(); await a.installer({ url: s.url, cle, email, motDePasse, creer: true }); const l = s.coffre['u-' + email]; l.payload = 'v1.AAAA'; l.rev = 9
  a.ecrireDoc('receipts/1', { n: 1 }); await a.file; assert.equal(a.etat.type, 'erreur'); assert.equal(s.coffre['u-' + email].payload, 'v1.AAAA'); assert.deepEqual(a.valeurs(), { 'receipts/1': { n: 1 } }); s.fermer()
})
test('confirmation par mail, restauration, fichier étranger', async () => {
  const s = await faux({ confirmer: true }), a = neuf(), o = { url: s.url, cle, email, motDePasse }
  assert.deepEqual(await a.installer({ ...o, creer: true }), { confirmer: true }); await assert.rejects(a.installer({ ...o, creer: false }), { code: 'MAIL' })
  s.confirmes.add(email); await a.installer({ ...o, creer: false }); a.ecrireDoc('receipts/1', { n: 1 }); await a.file
  const [jour] = a.copies(); fs.copyFileSync(path.join(a.dCopies, jour), path.join(a.dCopies, '2020-01-01.compta')); a.ecrireDoc('receipts/1', null); a.ecrireDoc('receipts/2', { n: 2 })
  a.restaurer('2020-01-01.compta'); await a.file; assert.deepEqual(a.valeurs(), { 'receipts/1': { n: 1 } })
  assert.throws(() => a.remplacer({ 'autre/1': {} }), { code: 'FORMAT' }); assert.deepEqual(a.valeurs(), { 'receipts/1': { n: 1 } }); s.fermer()
})
