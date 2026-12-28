{
const $ = s => document.querySelector(s); let creer = true
const mode = x => { creer = x; $('#neuf').setAttribute('aria-pressed', x); $('#deja').setAttribute('aria-pressed', !x); $('#aide').hidden = $('#lmdp2').hidden = $('#mdpaide').hidden = $('#mailaide').hidden = !x; $('#go').textContent = x ? 'Créer mon coffre' : 'Ouvrir mon coffre'; $('#mdp1').autocomplete = x ? 'new-password' : 'current-password' }
$('#neuf').onclick = () => mode(true); $('#deja').onclick = () => mode(false)
$('#sql').onclick = async () => { await compta.sql(); $('#sql').textContent = 'Script copié' }
compta.config().then(c => { if (c) { $('#ouvrir').hidden = false; $('#qui').textContent = c.email; $('#mdp').focus() } else $('#creer').hidden = false })
$('#ouvrir').onsubmit = async e => { e.preventDefault(); const b = $('#ouvrir .main'), er = $('#ouvrir .err'); er.textContent = ''; b.disabled = true
  try { await compta.ouvrir($('#mdp').value) } catch (x) { er.textContent = x.message; b.disabled = false; $('#mdp').select() } }
$('#creer').onsubmit = async e => { e.preventDefault(); const er = $('#creer .err'), i = $('#info'), b = $('#go'); er.textContent = ''; i.hidden = true
  if (creer && $('#mdp1').value !== $('#mdp2').value) { er.textContent = 'Les deux mots de passe sont différents.'; return }
  b.disabled = true; const r = await compta.installer({ url: $('#url').value, cle: $('#cle').value, email: $('#email').value, motDePasse: $('#mdp1').value, creer }); b.disabled = false
  if (r.erreur) er.textContent = r.erreur
  else if (r.ok.confirmer) { mode(false); i.textContent = 'Supabase vient de vous envoyer un mail. Cliquez sur son lien, même si la page qui s’ouvre affiche une erreur, puis revenez ici et cliquez sur « Ouvrir mon coffre ».'; i.hidden = false } }
}
