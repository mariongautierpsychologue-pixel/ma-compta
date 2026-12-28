// Imite les seules routes de Supabase utilisées par l'application.
const http = require('node:http')
module.exports = ({ confirmer = false } = {}) => new Promise(ok => {
  const s = { comptes: {}, coffre: {}, vus: [], panne: false, confirmes: new Set() }
  const srv = http.createServer((q, r) => { let b = ''; q.on('data', x => b += x).on('end', () => {
    const u = new URL(q.url, 'http://x'), j = b && JSON.parse(b); s.vus.push(b); const rep = (c, o) => { r.writeHead(c, { 'content-type': 'application/json' }); r.end(JSON.stringify(o)) }
    if (s.panne) return rep(540, {})
    const ses = e => ({ access_token: 'jeton-' + e, refresh_token: 'r-' + e, expires_in: 3600, user: { id: 'u-' + e } })
    if (u.pathname === '/auth/v1/signup') { if (s.comptes[j.email]) return rep(422, { error_code: 'user_already_exists' }); s.comptes[j.email] = j.password; return confirmer ? rep(200, { id: 'x' }) : rep(200, ses(j.email)) }
    if (u.pathname === '/auth/v1/token') { if (j.refresh_token) return rep(200, ses(j.refresh_token.slice(2))); if (s.comptes[j.email] !== j.password) return rep(400, { error_code: 'invalid_credentials' }); if (confirmer && !s.confirmes.has(j.email)) return rep(400, { error_code: 'email_not_confirmed' }); return rep(200, ses(j.email)) }
    const e = (q.headers.authorization || '').replace('Bearer jeton-', 'u-'), l = s.coffre[e]
    if (!e) return rep(401, {})
    if (q.method === 'GET') return rep(200, l ? [l] : [])
    if (q.method === 'POST') { if (l) return rep(409, { code: '23505' }); s.coffre[e] = j; return rep(201, [{ rev: j.rev }]) }
    if (q.method === 'PATCH') { if (!l || 'eq.' + l.rev !== u.searchParams.get('rev')) return rep(200, []); s.coffre[e] = j; return rep(200, [{ rev: j.rev }]) }
  }) }).listen(0, '127.0.0.1', () => ok(Object.assign(s, { url: 'http://127.0.0.1:' + srv.address().port, fermer: () => srv.close() })))
})
