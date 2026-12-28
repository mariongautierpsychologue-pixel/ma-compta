// Prépare une mise à jour dans maj/ : augmenter "version" dans package.json, puis node publier.js "Ce qui change"
const fs = require('node:fs'), { emballer } = require('./maj'), notes = process.argv[2]
if (!notes) { console.error('Indiquez ce qui change.'); process.exit(1) }
const p = emballer(__dirname); fs.mkdirSync('maj', { recursive: true })
if (fs.existsSync(`maj/paquet-${p.version}.json`) && !process.argv.includes('--refaire')) { console.error('Version déjà préparée : augmentez le numéro.'); process.exit(1) }
for (const f of fs.readdirSync('maj')) if (f.startsWith('paquet-')) fs.unlinkSync('maj/' + f)
fs.writeFileSync(`maj/paquet-${p.version}.json`, p.paquet); fs.writeFileSync('maj/version.json', JSON.stringify({ version: p.version, sha256: p.sha256, notes }, null, 1) + '\n'); console.log(p.version, p.paquet.length)
