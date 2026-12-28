{
const $=s=>document.querySelector(s), esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt()+';')
const nf=new Intl.NumberFormat('fr-FR',{style:'currency',currency:'EUR'}), eur=c=>nf.format((c||0)/100)
const num=c=>eur(c).replace(/\s*€/,'')
const p2=n=>String(n).padStart(2,'0')
const today=()=>{const d=new Date();return d.getFullYear()+'-'+p2(d.getMonth()+1)+'-'+p2(d.getDate())}
const next=(m,k=1)=>{const [y,mm]=m.split('-').map(Number),i=y*12+mm-1+k;return Math.floor(i/12)+'-'+p2(i%12+1)}
const mName=m=>{const [y,k]=m.split('-');return new Date(+y,k-1,1).toLocaleDateString('fr-FR',{month:'long',year:'numeric'})}
const cap=s=>s[0].toUpperCase()+s.slice(1)
const dFr=d=>d?d.slice(8)+'/'+d.slice(5,7):'–'
const quarter=m=>m.slice(0,4)+'-T'+Math.ceil(+m.slice(5)/3)
const qName=q=>({1:'1er',2:'2e',3:'3e',4:'4e'})[q[6]]+' trimestre '+q.slice(0,4)
const due=q=>['30 avril ','31 juillet ','31 octobre ','31 janvier '][q[6]-1]+(+q.slice(0,4)+(q[6]=='4'?1:0))
const dueIso=q=>(+q.slice(0,4)+(q[6]=='4'?1:0))+['-04-30','-07-31','-10-31','-01-31'][q[6]-1]
const MODES={tap:'Tap to pay',especes:'Espèces',cheque:'Chèque',virement:'Virement',inconnu:'À préciser'}
const S={receipts:{},expenses:{},months:{},quarters:{},settings:{}}
const conf=()=>S.settings.main||{start:today().slice(0,7),opening:0,rates:[],fixed:[]}
const list=o=>Object.entries(o).map(([id,v])=>({id,...v}))

// Tous les montants sont en centimes entiers.
function calc(until){
  const c=conf(),R=list(S.receipts),X=list(S.expenses),out=[]
  const all=[...R,...X].map(x=>x.m).concat(Object.keys(S.months))
  const end=[until,...all].reduce((a,b)=>a>b?a:b,c.start)
  for(let m=c.start;m<=end;m=next(m)){
    const rec=R.filter(r=>r.m===m).sort((a,b)=>a.date<b.date?-1:a.date>b.date?1:0), exp=X.filter(x=>x.m===m)
    const fixed=(c.fixed||[]).filter(f=>f.from<=m&&(!f.to||m<=f.to)), M=S.months[m]||{}
    const sum=(a,k)=>a.reduce((s,x)=>s+(x[k]||0),0)
    const rate=(c.rates||[]).filter(r=>r.from<=m).sort((a,b)=>a.from<b.from?-1:1).at(-1)?.rate||0
    const gross=sum(rec,'gross'),net=sum(rec,'net'),spent=sum(exp,'amount')+sum(fixed,'amount')
    const est=Math.round(gross*Math.round(rate*100)/10000), tax=M.tax??est
    const auto=sum(rec.filter(r=>r.mode==='especes'||r.mode==='cheque'),'net'),cash=M.cash??auto,pay=M.pay||0
    out.push({m,rec,exp,fixed,M,rate,gross,net,spent,est,tax,auto,cash,pay,profit:net-spent-tax,transfer:pay-cash})
  }
  const Q={};for(const r of out)(Q[quarter(r.m)]??={tax:0,gross:0,months:[]}),Q[quarter(r.m)].tax+=r.tax,Q[quarter(r.m)].gross+=r.gross,Q[quarter(r.m)].months.push(r)
  let bal=c.opening||0,held=0
  for(const r of out){
    r.open=r.M.open??bal
    r.adj=0;held+=r.tax
    for(const [q,v] of Object.entries(Q)){const P=S.quarters[q];if(P&&P.date.slice(0,7)===r.m){r.adj+=v.tax-P.paid;held-=v.tax}}
    r.close=bal=r.open+r.profit-r.pay+r.adj;r.held=held;r.bank=r.close+held
  }
  return {rows:out,Q}
}

let ready=false,db=null,dl=null,month=today().slice(0,7),view='mois'
const row=(l,v,cl='')=>`<tr class="${cl}"><td>${l}</td><td class="n">${v}</td></tr>`
const btn=(k,key,t,cl='')=>`<button type="button" class="${cl}" data-do="${k}" data-key="${esc(key)}" id="b-${k}-${esc(key)}">${t}</button>`

function vMonth(){
  if(!S.settings.main)return '<section class="pan"><h2>Votre coffre est prêt</h2><p style="margin-top:12px">Importez le fichier « mes-donnees-compta.json » pour retrouver vos mois précédents, ou commencez avec une compta vide.</p><div class="act"><button id="imp" class="main">Importer mes données</button><button id="vide">Commencer à vide</button></div></section>'
  const c=conf(),now=today().slice(0,7);let {rows,Q}=calc(month>now?month:now)
  if(month<c.start)month=c.start
  const last=next([rows.at(-1).m,now].sort().at(-1))
  const r=rows.find(x=>x.m===month),q=quarter(month),opts=[]
  for(let m=c.start;m<=(last>month?last:month);m=next(m))opts.push(`<option value="${m}"${m===month?' selected':''}>${cap(mName(m))}</option>`)
  const unk=r.rec.filter(x=>x.mode==='inconnu').length,P=S.quarters[q]
  return `<div class="pick"><button id="prev" aria-label="Mois précédent"${month<=c.start?' disabled':''}>‹</button><select id="sel" aria-label="Mois affiché">${opts.join('')}</select><button id="nxt" aria-label="Mois suivant">›</button></div>
<div class="top"><section class="pan"><table class="led"><tbody>
${row('Solde en début de mois <small>'+btn('open',month,r.M.open!=null?'Solde saisi, modifier':'Corriger','txt')+'</small>',eur(r.open))}
${row('Recettes reçues<small>Total à déclarer : '+eur(r.gross)+'</small>','+ '+eur(r.net))}
${row('Dépenses','− '+eur(r.spent))}
${row('URSSAF et impôt libératoire<small>'+(r.M.tax!=null?'Montant réel saisi':String(r.rate).replace('.',',')+' % de '+eur(r.gross))+'. '+btn('tax',month,'Modifier','txt')+'</small>','− '+eur(r.tax))}
${row('Net du mois',eur(r.profit),'sum')}
${row('Ma paie<small>'+btn('pay',month,'Modifier','txt')+'</small>','− '+eur(r.pay))}
${row('dont espèces et chèques déjà gardés<small>'+(r.M.cash!=null?'Montant saisi. ':'')+btn('cash',month,'Modifier','txt')+'</small>',eur(r.cash),'sub')}
${r.adj?row('Régularisation URSSAF<small>Écart entre le montant mis de côté et le prélèvement</small>',(r.adj>0?'+ ':'− ')+eur(Math.abs(r.adj))):''}
${row('Solde en fin de mois',eur(r.close),'end')}
</tbody></table></section>
<div class="side"><section class="pan hot"><p>À mettre de côté ce mois-ci</p><div class="big">${eur(r.tax)}</div><p>${cap(qName(q))} : <b>${eur(Q[q].tax)}</b> au total${P?', prélevé le '+dFr(P.date):', à régler avant le '+due(q)}.</p></section>
<section class="pan"><p>À me virer sur mon compte perso</p><div class="big">${eur(r.transfer)}</div><p class="mut">${r.transfer<0?'Les espèces et chèques gardés dépassent la paie prévue.':'Paie de '+eur(r.pay)+', moins '+eur(r.cash)+' déjà gardés.'}</p>
<p class="mut">Avec l’argent mis de côté pour l’URSSAF, le compte devrait afficher ${eur(r.bank)} en fin de mois.</p></section></div></div>
<div class="two"><section class="pan"><div class="hd"><h2>Recettes</h2>${btn('rec','','Ajouter une recette','main')}</div>
${unk?`<p class="note">Mode de paiement à préciser sur ${unk} ligne${unk>1?'s':''}. Les espèces et les chèques indiqués ici sont déduits de votre virement.</p>`:''}
${r.rec.length?`<table class="rec"><thead><tr><th>Date</th><th class="n">Déclaré (€)</th><th class="n">Reçu (€)</th><th style="padding-left:10px">Paiement</th></tr></thead><tbody>${r.rec.map(x=>`<tr><td>${btn('rec',x.id,dFr(x.date),'txt')}${note(x)}</td><td class="n">${num(x.gross)}</td><td class="n">${num(x.net)}</td><td style="padding:9px 0 9px 10px"><select id="mode-${esc(x.id)}" data-mode="${esc(x.id)}" aria-label="Paiement du ${dFr(x.date)}">${Object.entries(MODES).map(([k,v])=>`<option value="${k}"${k===x.mode?' selected':''}>${v}</option>`).join('')}</select></td></tr>`).join('')}</tbody></table><p class="mut" style="margin-top:10px">Touchez une date pour modifier ou supprimer la ligne.</p>`:'<p class="mut">Aucune recette ce mois-ci.</p>'}</section>
<section class="pan"><div class="hd"><h2>Dépenses</h2>${btn('exp','','Ajouter','main')}</div><table><tbody>
${r.fixed.map(f=>row(esc(f.label)+' <span class="mut">(fixe)</span>',eur(f.amount))).join('')}${r.exp.map(x=>row(btn('exp',x.id,esc(x.label),'txt')+note(x),eur(x.amount))).join('')}</tbody></table></section></div>`
}

function vYear(){
  const now=today().slice(0,7),y=month.slice(0,4),{rows,Q}=calc(now),R=rows.filter(r=>r.m.startsWith(y)),t=k=>R.reduce((s,r)=>s+r[k],0),mx=Math.max(1,...R.map(r=>r.gross))
  const ys=[];for(let i=+conf().start.slice(0,4);i<=Math.max(+now.slice(0,4)+1,+y);i++)ys.push(i)
  return `<div class="pick"><select id="yr" aria-label="Année affichée">${ys.map(i=>`<option${i==y?' selected':''}>${i}</option>`).join('')}</select></div>
${R.length?`<section class="pan"><h2 style="margin-bottom:14px">${eur(t('gross'))} à déclarer, dont ${eur(t('tax'))} pour l’URSSAF et l’impôt</h2>
<div class="scroll"><table><thead><tr><th>Mois</th><th style="width:24%">Part URSSAF en rose</th><th class="n">Déclaré</th><th class="n">Reçu</th><th class="n">Dépenses</th><th class="n">URSSAF + impôt</th><th class="n">Net</th><th class="n">Paie</th><th class="n">Solde</th></tr></thead><tbody>
${R.map(r=>`<tr><td>${btn('go',r.m,cap(mName(r.m).split(' ')[0]),'txt')}</td><td style="min-width:110px"><div class="bar" style="width:${r.gross/mx*100}%"><i style="width:${r.gross?Math.min(100,r.tax/r.gross*100):0}%"></i></div></td>${['gross','net','spent','tax','profit','pay','close'].map(k=>`<td class="n">${eur(r[k])}</td>`).join('')}</tr>`).join('')}
<tr style="font-weight:700"><td>Total</td><td></td>${['gross','net','spent','tax','profit','pay'].map(k=>`<td class="n">${eur(t(k))}</td>`).join('')}<td></td></tr></tbody></table></div></section>
<div class="q">${Object.entries(Q).filter(([q])=>q.startsWith(y)).map(([q,v])=>{const P=S.quarters[q],late=!P&&dueIso(q)<today();return `<section class="pan"><h2>${cap(qName(q))}</h2><div class="big">${eur(P?P.paid:v.tax)}</div><p>${P?'Prélevé le '+dFr(P.date)+'. Provision : '+eur(v.tax)+'.':(late?'Échéance habituelle passée ('+due(q)+'). À confirmer.':'À régler avant le '+due(q)+'.')}</p><p class="mut">Total à déclarer : ${eur(v.gross)}<br>${v.months.map(r=>cap(mName(r.m).split(' ')[0])+' : '+eur(r.tax)).join('<br>')}</p>${btn('quarter',q,P?'Modifier le prélèvement':'Noter le prélèvement')}</section>`}).join('')}</div>`:'<p class="pan">Aucune donnée pour cette année.</p>'}`
}

function vSet(){const c=conf()
  return `<div class="set"><section class="pan"><div class="hd"><h2>Dépenses fixes</h2>${btn('fixed','','Ajouter','main')}</div><p class="mut">Ajoutées chaque mois, entre le mois de début et le mois de fin.</p><table><tbody>${(c.fixed||[]).map(f=>row(btn('fixed',f.id,esc(f.label),'txt')+`<br><small class="mut">Depuis ${mName(f.from)}${f.to?', jusqu’à '+mName(f.to):''}</small>`,eur(f.amount))).join('')}</tbody></table></section>
<section class="pan"><div class="hd"><h2>Taux URSSAF et impôt</h2>${btn('rate','','Nouveau taux','main')}</div><p class="mut">Un nouveau taux s’applique à partir du mois choisi, sans changer les mois d’avant.</p><table><tbody>${(c.rates||[]).map(r=>row(btn('rate',r.from,'Depuis '+mName(r.from),'txt'),String(r.rate).replace('.',',')+' %')).join('')}</tbody></table></section>
<section class="pan"><h2>Copie de sauvegarde</h2><p style="margin-top:12px">Un fichier Excel avec toutes les recettes, les dépenses et le résumé de chaque mois.</p><button id="xls" class="main"${dl?'':' disabled'}>Télécharger en Excel</button>${dl?'':'<p class="mut">Le téléchargement n’est pas disponible dans cette vue.</p>'}</section>
<section class="pan"><h2>Données et sécurité</h2><p style="margin-top:12px">${esc(etatTexte())}</p><p class="mut">Compte : ${esc(mac.email)}. Tout est chiffré sur ce Mac avant l’envoi.</p>
<label class="ch" for="excel"><input type="checkbox" id="excel"${mac.excel?' checked':''}><span>Garder une copie Excel à jour dans Documents, dossier « Ma compta »<small class="mut" style="display:block">Ce fichier est lisible sans mot de passe. Il vous permet de retrouver vos chiffres si vous oubliez le vôtre.</small></span></label>
<div class="act"><button id="synchro">Synchroniser</button><button id="imp">Importer des données</button><button id="verrou">Verrouiller</button></div></section>
<section class="pan"><h2>Version de l’application</h2><p style="margin-top:12px">Version ${esc(info.version)}${info.annonce?`. La version ${esc(info.annonce.version)} est disponible.`:''}</p><button id="${info.annonce?'majok':'majch'}"${info.active?'':' disabled'}>${info.annonce?'Mettre à jour':'Rechercher une mise à jour'}</button></section>
<section class="pan"><h2>Revenir en arrière</h2><p style="margin-top:12px" class="mut">Une copie chiffrée est gardée pour chaque jour d’utilisation. Les 60 dernières sont conservées.</p>${mac.copies.length?`<div class="act"><select id="copie" aria-label="Copie à restaurer" style="width:auto">${mac.copies.map(c=>`<option value="${esc(c)}">${esc(c.slice(0,10).split('-').reverse().join('/'))}</option>`).join('')}</select><button id="rest">Restaurer cette copie</button></div>`:''}</section></div>`}

function render(){
  if(!ready)return
  const f=document.activeElement?.id,v={mois:vMonth,annee:vYear,reglages:vSet}[view]
  $('#app').innerHTML=v()
  if(f&&!$('#dlg').open)document.getElementById(f)?.focus({preventScroll:true})
  document.querySelectorAll('nav a').forEach(a=>a.hash==='#'+view?a.setAttribute('aria-current','page'):a.removeAttribute('aria-current'))
}
function route(){const h=location.hash.slice(1);view=['mois','annee','reglages'].includes(h)?h:'mois';render()}
addEventListener('hashchange',route)

const strip=o=>JSON.parse(JSON.stringify(o))
const put=(p,d)=>db.doc(p).set(strip(d))
let tt
function toast(msg,undo){clearTimeout(tt);const t=$('#toast');t.textContent=msg;if(undo){const b=document.createElement('button');b.className='txt';b.textContent='Annuler';b.onclick=()=>{t.hidden=true;undo().catch(fail)};t.append(b)}t.hidden=false;tt=setTimeout(()=>t.hidden=true,8000)}
const fail=e=>{toast('Non enregistré. Vérifiez la connexion puis réessayez.');console.error(e)}
const money=(s,opt)=>{s=String(s).replace(/[\s€\u202f\u00a0]/g,'').replace(',','.');if(!s&&opt)return null;if(!/^-?\d+(\.\d{1,2})?$/.test(s))throw Error('Montant non reconnu. Exemple : 69,15');return Math.round(s*100)}
const str=c=>c==null?'':(c/100).toFixed(2).replace('.',',').replace(',00','')
const pos=(s,o)=>{const v=money(s,o);if(v!=null&&v<0)throw Error('Le montant doit être positif.');return v}
const need=(v,t)=>{if(!v)throw Error(t);return v}

function guessFee(g){ // commission la plus fréquente parmi les derniers paiements du même montant
  const L=list(S.receipts).filter(r=>r.mode==='tap'&&r.gross===g&&r.net<g).sort((a,b)=>a.date<b.date?1:-1).slice(0,10),n={}
  L.forEach(r=>n[g-r.net]=(n[g-r.net]||0)+1)
  const b=Object.entries(n).sort((a,b)=>b[1]-a[1])[0];return b?+b[0]:Math.round(g*.01)}

const COM=(x,c)=>['note','Commentaire (facultatif)','note',x?.note||'','Chiffré comme le reste, et jamais copié dans Excel. Des initiales ou un numéro de facture suffisent.',[...new Set(list(S[c]).map(r=>r.note).filter(Boolean))].sort()]
const note=x=>x.note?`<small class="com">${esc(x.note)}</small>`:''
const D={
 rec(id){const x=S.receipts[id],m=month;let d=today();if(d.slice(0,7)!==m)d=list(S.receipts).filter(r=>r.date.slice(0,7)===m).map(r=>r.date).sort().at(-1)||m+'-01'
  const cnt={};list(S.receipts).forEach(r=>cnt[r.gross]=(cnt[r.gross]||0)+1)
  return{title:x?'Modifier la recette':'Ajouter une recette',chips:Object.entries(cnt).sort((a,b)=>b[1]-a[1]).slice(0,5).map(e=>+e[0]).sort((a,b)=>a-b),
  f:[['date','Date','date',x?.date||d],['gross','Montant à déclarer','money',str(x?.gross)],['mode','Paiement','mode',x?.mode||'tap'],['net','Montant reçu','money',str(x?.net),'En tap to pay, la commission est estimée d’après vos paiements précédents. Corrigez si besoin.'],COM(x,'receipts')],
  save(v){const gross=pos(v.gross),net=pos(v.net);if(net>gross)throw Error('Le montant reçu dépasse le montant à déclarer.');need(v.date,'Indiquez la date.');const nm=x&&v.date===x.date?x.m:v.date.slice(0,7);if(nm<conf().start)throw Error('Cette date est avant le début de votre suivi.');const p='receipts/'+(id||db.collection('receipts').doc().id);return put(p,{date:v.date,m:nm,gross,net,mode:v.mode,note:v.note.trim()||undefined}).then(()=>{month=nm})},
  del:x&&['receipts/'+id,x]}},
 exp(id){const x=S.expenses[id];return{title:x?'Modifier la dépense':'Ajouter une dépense',f:[['label','Dépense','text',x?.label||''],['amount','Montant','money',str(x?.amount)],['m','Mois','month',x?.m||month],COM(x,'expenses')],
  save(v){need(v.label.trim(),'Donnez un nom à la dépense.');need(v.m,'Indiquez le mois.');if(v.m<conf().start)throw Error('Ce mois est avant le début de votre suivi.');return put('expenses/'+(id||db.collection('expenses').doc().id),{label:v.label.trim(),amount:pos(v.amount),m:v.m,note:v.note.trim()||undefined})},del:x&&['expenses/'+id,x]}},
 fixed(id){const c=conf(),x=(c.fixed||[]).find(f=>f.id===id);return{title:x?'Modifier la dépense fixe':'Ajouter une dépense fixe',f:[['label','Dépense','text',x?.label||''],['amount','Montant par mois','money',str(x?.amount),x?'Ce montant change aussi les mois passés. Pour une hausse, indiquez un mois de fin ici, puis ajoutez une nouvelle ligne.':''],['from','Premier mois','month',x?.from||month],['to','Dernier mois (facultatif)','month',x?.to||'']],
  save(v){need(v.label.trim(),'Donnez un nom à la dépense.');need(v.from,'Indiquez le premier mois.');if(v.to&&v.to<v.from)throw Error('Le dernier mois est avant le premier.');const n={id:x?.id||'f'+Date.now(),label:v.label.trim(),amount:pos(v.amount),from:v.from,to:v.to||null},c=conf();return put('settings/main',{...c,fixed:x?c.fixed.map(f=>f.id===id?n:f):[...(c.fixed||[]),n]})}}},
 rate(from){const x=(conf().rates||[]).find(r=>r.from===from);return{title:x?'Modifier le taux':'Nouveau taux',f:[['from','À partir de','month',x?.from||month],['rate','Taux en %','money',x?String(x.rate).replace('.',','):'']],
  save(v){need(v.from,'Indiquez le mois.');const r=pos(v.rate)/100;if(r>100)throw Error('Le taux doit être inférieur à 100 %.');const c=conf();return put('settings/main',{...c,rates:[...(c.rates||[]).filter(y=>y.from!==from&&y.from!==v.from),{from:v.from,rate:r}].sort((a,b)=>a.from<b.from?-1:1)})}}},
 open(m){return one(m,'open','Solde en début de mois','Solde du compte pro','Sans l’argent mis de côté pour l’URSSAF. Laissez vide pour reprendre le solde du mois précédent.',true)},
 tax(m){return one(m,'tax','URSSAF et impôt libératoire','Montant réel','Laissez vide pour utiliser le calcul automatique ('+eur(calc(m).rows.find(r=>r.m===m).est)+').')},
 pay(m){return one(m,'pay','Ma paie du mois','Paie totale','Espèces et chèques gardés compris.')},
 cash(m){return one(m,'cash','Espèces et chèques gardés','Montant gardé','Laissez vide pour utiliser la somme des lignes en espèces et en chèque ('+eur(calc(m).rows.find(r=>r.m===m).auto)+').')},
 quarter(q){const x=S.quarters[q],v=calc(today().slice(0,7)).Q[q];return{title:'Prélèvement, '+qName(q),f:[['paid','Montant prélevé','money',str(x?.paid??v.tax)],['date','Date du prélèvement','date',x?.date||(dueIso(q)<today()?dueIso(q):today())]],
  save(v){need(v.date,'Indiquez la date.');return put('quarters/'+q,{paid:pos(v.paid),date:v.date})},del:x&&['quarters/'+q,x]}}
}
function one(m,k,title,label,help,neg){return{title,f:[[k,label,'money',str(S.months[m]?.[k]),help]],save(v){const o={...S.months[m]},a=neg?money(v[k],true):pos(v[k],true);if(a==null)delete o[k];else o[k]=a;return put('months/'+m,o)}}}

let cur=null,netTouched=false
const vals=()=>Object.fromEntries([...$('#df').querySelectorAll('[name]')].map(e=>[e.name,e.value]))
function openDlg(kind,key,saved){
  if(!ready)return
  const d=D[kind](key);cur={kind,key,d};netTouched=kind==='rec'&&!!key
  const inp=([n,l,t,v,h,o])=>`<label for="f-${n}">${l}${t==='mode'?`<select id="f-${n}" name="${n}">${Object.entries(MODES).map(([k,x])=>`<option value="${k}"${k===v?' selected':''}>${x}</option>`).join('')}</select>`:`<input id="f-${n}" name="${n}" value="${esc(v)}" autocomplete="off" ${t==='money'?'inputmode="decimal"':t==='note'?'maxlength="200" list="notes"':`type="${t}"`}${t==='month'?' placeholder="2027-01" pattern="\\d{4}-\\d{2}"':''}>${o?`<datalist id="notes">${o.map(y=>`<option value="${esc(y)}">`).join('')}</datalist>`:''}`}${h?`<small>${esc(h)}</small>`:''}</label>`
  $('#df').innerHTML=`<h2 id="dt">${esc(d.title)}</h2>${d.chips?.length?`<div class="chips">${d.chips.map(c=>`<button type="button" data-chip="${c}">${str(c)} €</button>`).join('')}</div>`:''}${d.f.map(inp).join('')}<p class="err" role="alert"></p><div class="act"><button class="main">Enregistrer</button><button type="button" id="no">Fermer</button>${d.del?'<button type="button" id="del" class="txt">Supprimer</button>':''}</div>`
  if(saved)for(const k in saved.v){const e=$('#f-'+k);if(e)e.value=saved.v[k]}
  if(saved)netTouched=saved.t
  if(!$('#dlg').open)$('#dlg').showModal()
}
function fillNet(){if(cur?.kind!=='rec'||netTouched)return;try{const g=pos($('#f-gross').value);$('#f-net').value=str($('#f-mode').value==='tap'?g-guessFee(g):g)}catch{$('#f-net').value=''}}
$('#df').addEventListener('input',e=>{if(e.target.name==='net')netTouched=true;else if(e.target.name==='gross'||e.target.name==='mode'){if(e.target.name==='mode'||!cur.key)netTouched=false;fillNet()}})
$('#df').addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return
  if(b.dataset.chip){$('#f-gross').value=str(+b.dataset.chip);netTouched=false;fillNet()}
  if(b.id==='no')$('#dlg').close()
  if(b.id==='del'){const [p,x]=cur.d.del;b.disabled=true;db.doc(p).delete().then(()=>{$('#dlg').close();toast('Supprimé.',()=>put(p,x))},()=>{b.disabled=false;$('#df .err').textContent='Non supprimé. Vérifiez la connexion puis réessayez.'})}})
$('#df').addEventListener('submit',async e=>{e.preventDefault();const b=$('#df .main'),er=$('#df .err');er.textContent='';let p
  try{const v=vals();for(const k of['m','from','to'])if(v[k]&&!/^\d{4}-(0[1-9]|1[0-2])$/.test(v[k]))throw Error('Écrivez le mois sous la forme 2027-01.');p=cur.d.save(v)}catch(x){er.textContent=x.message;return}
  b.disabled=true
  try{await p;$('#dlg').close();render();toast('Enregistré.')}catch(x){console.error(x);er.textContent='Non enregistré. Vérifiez la connexion puis réessayez.'}b.disabled=false})
$('#dlg').addEventListener('close',()=>{const c=cur;cur=null;if(c)document.getElementById('b-'+c.kind+'-'+c.key)?.focus({preventScroll:true})})

$('#app').addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return
  if(b.id==='prev'){month=next(month,-1);render()}else if(b.id==='nxt'){month=next(month);render()}
  else if(b.id==='xls')xls(b)
  else if(b.id==='synchro')compta.synchroniser()
  else if(b.id==='majch')compta.chercherMaj().then(a=>{if(!a)toast('Vous avez la dernière version.')},e=>toast(e.message))
  else if(b.id==='majok')mettreAJour(b)
  else if(b.id==='imp')compta.importer().then(x=>x&&toast('Données importées.'),e=>toast(e.message))
  else if(b.id==='vide')put('settings/main',{start:today().slice(0,7),opening:0,rates:[],fixed:[]}).then(()=>toast('Indiquez votre taux URSSAF dans Réglages.')).catch(fail)
  else if(b.id==='verrou')compta.verrouiller()
  else if(b.id==='rest')compta.restaurer($('#copie').value).then(x=>x&&toast('Copie restaurée.'),e=>toast(e.message))
  else if(b.dataset.do==='go'){month=b.dataset.key;location.hash='#mois'}
  else if(b.dataset.do)openDlg(b.dataset.do,b.dataset.key)})
$('#app').addEventListener('change',e=>{const t=e.target
  if(t.id==='sel'){month=t.value;render()}
  if(t.id==='excel'){compta.reglerExcel(t.checked).then(()=>{mac.excel=t.checked;if(t.checked)copie();toast(t.checked?'Copie Excel activée.':'Copie Excel arrêtée. Le fichier déjà créé reste dans Documents.')})}
  if(t.id==='yr'){month=t.value+month.slice(4);render()}
  if(t.dataset.mode){const id=t.dataset.mode;put('receipts/'+id,{...S.receipts[id],mode:t.value}).catch(x=>{fail(x);render()})}})

function classeur(){
  const {rows}=calc(today().slice(0,7)),w=XLSX.utils.book_new(),e=c=>c/100,add=(n,a)=>{const s=XLSX.utils.aoa_to_sheet(a);s['!cols']=a[0].map(()=>({wch:18}));XLSX.utils.book_append_sheet(w,s,n)}
  add('Mois',[['Mois','Solde début','À déclarer','Reçu','Dépenses','URSSAF + impôt','Net','Paie','Espèces et chèques','Virement perso','Régularisation','Solde fin'],...rows.map(r=>[r.m,...[r.open,r.gross,r.net,r.spent,r.tax,r.profit,r.pay,r.cash,r.transfer,r.adj,r.close].map(e)])])
  add('Recettes',[['Mois','Date','À déclarer','Reçu','Paiement'],...rows.flatMap(r=>r.rec.map(x=>[r.m,x.date,e(x.gross),e(x.net),MODES[x.mode]]))])
  add('Dépenses',[['Mois','Dépense','Montant'],...rows.flatMap(r=>[...r.fixed,...r.exp].map(x=>[r.m,x.label,e(x.amount)]))])
  return XLSX.write(w,{type:'array',bookType:'xlsx'})}
async function xls(b){b.disabled=true;try{
  await dl.save({filename:'compta-'+today()+'.xlsx',data:classeur()});toast('Fichier enregistré.')
 }catch(x){if(x?.code!=='declined')toast('Le fichier n’a pas pu être créé. Réessayez.')}b.disabled=false}

const etatTexte=()=>{const e=mac.etat,h=e.date?new Date(e.date).toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit'}):'';return{ok:'Synchronisé à '+h,envoi:'Synchronisation…',attente:'Enregistré sur ce Mac',horsligne:'Enregistré sur ce Mac. '+(e.message||''),erreur:'Synchronisation arrêtée. '+(e.message||'')}[e.type]}
let xt
window.surMac=donnees=>{const b=$('#sync'),t=etatTexte();b.textContent=mac.etat.type==='horsligne'?'Hors ligne, enregistré sur ce Mac':mac.etat.type==='erreur'?'Synchronisation à vérifier':t;b.title=t;b.className=mac.etat.type==='erreur'?'ko':''
  if(view==='reglages')render()
  if(donnees&&mac.excel){clearTimeout(xt);xt=setTimeout(copie,1500)}}
const copie=()=>{if(ready&&S.settings.main)compta.copieExcel(new Uint8Array(classeur())).catch(()=>toast('La copie Excel n’a pas pu être enregistrée dans Documents.'))}
window.surMac(false)
const info={version:'',annonce:null,active:false}
const montrerMaj=()=>{const a=info.annonce;$('#maj').hidden=!a;if(a)$('#majtxt').textContent='Version '+a.version+' disponible. '+a.notes;if(view==='reglages')render()}
const mettreAJour=b=>{if($('#dlg').open)return;b.disabled=true;b.textContent='Installation…';compta.installerMaj().catch(e=>{toast(e.message);b.disabled=false;b.textContent='Mettre à jour'})}
$('#majbtn').addEventListener('click',e=>mettreAJour(e.target))
compta.surMaj(a=>{info.annonce=a;montrerMaj()})
compta.infoMaj().then(i=>{Object.assign(info,i);montrerMaj()})
$('#sync').addEventListener('click',()=>{location.hash='#reglages'})

async function boot(){

  const slow=t=>{const s=$('#stale');s.textContent=t;s.hidden=!t}
  const timer=setTimeout(()=>slow(Object.keys(S.settings).length?'Ces données ne sont peut-être pas à jour. Connexion en cours…':'Vos données ne répondent pas encore. Nouvel essai en cours…'),10000)
  window.claude?.use('downloads').then(d=>{dl=d;render()}).catch(()=>{})
  db=window.claude?await window.claude.use('db').catch(()=>null):null
  if(!db){clearTimeout(timer);$('#app').innerHTML='<p class="pan">Vos données ne sont pas accessibles. Fermez puis rouvrez l’application.</p>';return}
  const seen=new Set(),keys=Object.keys(S)
  for(const k of keys)db.collection(k).onSnapshot(s=>{
    S[k]=Object.fromEntries(s.docs.map(d=>[d.id,d.data()]))
    if(!s.metadata.fromCache)seen.add(k)
    if(seen.size===keys.length&&!ready){ready=true;clearTimeout(timer);slow('')
      const h=resume;if(h?.month>=conf().start)month=h.month;render();if(h?.dlg)openDlg(h.dlg.kind,h.dlg.key,h.dlg)}
    else render()
  },e=>{clearTimeout(timer);ready=false;console.error(e);slow('La connexion à vos données est perdue. Rouvrez la page pour continuer.')})
}
let resume=null
const hot=window.claude?.hot
hot?.snapshot?.(()=>({month,dlg:cur&&{kind:cur.kind,key:cur.key,v:vals(),t:netTouched}}))
const start=d=>{resume=d;route();boot()}
hot?.ready?hot.ready(start):start(hot?.data??{})
}
