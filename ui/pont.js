// Donne à l'application la même interface de données que la version en ligne, branchée sur le coffre du Mac.
{
const abonnes = {}; let vals = {}
window.mac = { etat: { type: 'attente' }, excel: false, copies: [], email: '' }
const emettre = c => { const p = c + '/'; abonnes[c]?.({ docs: Object.keys(vals).filter(k => k.startsWith(p)).sort().map(k => ({ id: k.slice(p.length), data: () => vals[k] })), metadata: { fromCache: false } }) }
async function relire() { const r = await compta.lire(); if (!r) return; vals = r.valeurs; Object.assign(window.mac, { excel: r.excel, copies: r.copies, email: r.email, etat: r.etat }); Object.keys(abonnes).forEach(emettre); window.surMac?.(true) }
const pret = relire()
const ecrire = async (k, v) => { await compta.ecrire(k, v); if (v === null) delete vals[k]; else vals[k] = v; emettre(k.split('/')[0]); window.surMac?.(true) }
const doc = k => ({ id: k.split('/')[1], set: v => ecrire(k, v), delete: () => ecrire(k, null) })
const db = { doc, collection: c => ({ doc: id => doc(c + '/' + (id || crypto.randomUUID())), onSnapshot: f => { abonnes[c] = f; pret.then(() => emettre(c)) } }) }
const downloads = { save: async ({ filename, data }) => { if (!await compta.enregistrerExcel(filename, new Uint8Array(data))) throw { code: 'declined' } } }
window.claude = { use: async n => ({ db, downloads })[n] || null }
compta.surDonnees(relire)
compta.surEtat(e => { window.mac.etat = e; window.surMac?.(false) })
}
