const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), os = require('node:os'), path = require('node:path'), m = require('../maj')
const base = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'maj-')), 'versions')
const serveur = (version, paquet, sha256) => async u => { const b = u.endsWith('version.json') ? Buffer.from(JSON.stringify({ version, sha256, notes: 'n' })) : paquet; return { ok: true, text: async () => b.toString(), arrayBuffer: async () => b } }
const vrai = version => { const r = fs.mkdtempSync(path.join(os.tmpdir(), 'src-')); fs.cpSync(path.join(__dirname, '..'), r, { recursive: true, filter: f => !/node_modules|dist|\.git|\/maj$/.test(f.slice(path.join(__dirname, '..').length)) }); const p = JSON.parse(fs.readFileSync(r + '/package.json')); fs.writeFileSync(r + '/package.json', JSON.stringify({ ...p, version })); return m.emballer(r) }
test('version', () => { assert(m.plusRecente('1.10.0', '1.9.9')); assert(!m.plusRecente('1.2.0', '1.2.0')); assert(!m.plusRecente('1.1.9', '1.2.0')) })
test('installe, essaie deux fois, puis abandonne ou confirme', async () => {
  const b = base(), p = vrai('9.0.0'), f = serveur('9.0.0', p.paquet, p.sha256), a = await m.chercher('x', '1.0.0', f)
  assert.equal(await m.chercher('x', '9.0.0', f), null); await m.installer('x', a, b, f)
  assert.equal(m.choisir(b, '1.0.0'), '9.0.0'); m.confirmer(b, '9.0.0'); assert.equal(m.choisir(b, '1.0.0'), '9.0.0'); assert.equal(m.choisir(b, '1.0.0'), '9.0.0'); assert.equal(m.choisir(b, '1.0.0'), null)
  await m.installer('x', a, b, f); assert.equal(m.choisir(b, '9.1.0'), null); assert.equal(m.choisir(b, '1.0.0'), '9.0.0')
})
test('paquet modifié ou chemin piégé refusé', async () => {
  const b = base(), p = vrai('9.0.0'); await assert.rejects(m.installer('x', { version: '9.0.0', sha256: '0'.repeat(64) }, b, serveur('9.0.0', p.paquet)), /modifié/)
  const j = JSON.parse(p.paquet); for (const n of ['ui/../../x.js', '../x', 'ui/..', '/etc/x', 'ui/.x']) { const q = Buffer.from(JSON.stringify({ ...j, fichiers: { ...j.fichiers, [n]: 'eA==' } })), h = require('node:crypto').createHash('sha256').update(q).digest('hex'); await assert.rejects(m.installer('x', { version: '9.0.0', sha256: h }, b, serveur('9.0.0', q)), /valide/) }
  assert.equal(m.choisir(b, '1.0.0'), null)
})
