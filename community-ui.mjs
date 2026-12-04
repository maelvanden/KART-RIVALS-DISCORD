export const escapeText=value=>String(value||'').replace(/[\\`*_~|<>\[\]]/g,'\\$&');
export const row=(...components)=>({type:1,components});
export const button=(custom_id,label,style=2)=>({type:2,custom_id,label,style});
export const suggestionStatuses={review:'💡 À étudier',planned:'📋 Prévu',doing:'🔨 En cours',done:'✅ Réalisé',rejected:'❌ Non retenu'};
export const lap=ms=>Math.floor(ms/60000)+':'+String(Math.floor(ms/1000)%60).padStart(2,'0')+'.'+String(ms%1000).padStart(3,'0');
export function parisParts(date){return Object.fromEntries(new Intl.DateTimeFormat('fr-CA',{timeZone:'Europe/Paris',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(date).filter(p=>p.type!=='literal').map(p=>[p.type,p.value]));}
export function parseParisDate(raw){
 if(!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(raw))throw Error('Date attendue : AAAA-MM-JJ HH:MM, heure de Paris.');
 const [year,month,day,hour,minute]=raw.match(/\d+/g).map(Number),base=Date.UTC(year,month-1,day,hour,minute);
 const candidates=[60,120].map(offset=>base-offset*60000).filter(ms=>{const p=parisParts(new Date(ms));return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}`===raw;});
 if(candidates.length!==1)throw Error('Date impossible ou ambiguë au changement d’heure. Choisis un autre horaire.');
 return new Date(candidates[0]).toISOString();
}
export function formValues(components){return Object.fromEntries((components||[]).flatMap(r=>r.components||[r.component]).filter(Boolean).map(c=>[c.custom_id,String(c.value||'').trim()]));}
export function parseCommunityForm(kind,components,now=Date.now()){
 const v=formValues(components);if(!v.title||v.title.length>100||!v.details||v.details.length>1500)throw Error('Titre (100 caractères max) et description (1 500 max) obligatoires.');
 if(kind==='suggestion')return {title:v.title,details:v.details};
 if(!v.track||v.track.length>100)throw Error('Indique le circuit ou le lieu (100 caractères max).');
 const starts=parseParisDate(v.date);if(Date.parse(starts)<=now||Date.parse(starts)>now+365*86400000)throw Error('Choisis une date future dans les douze prochains mois.');
 const capacity=Number(v.capacity||0);if(!Number.isInteger(capacity)||capacity<0||capacity>200)throw Error('Places : 0 à 200 (0 = sans limite).');
 return {title:v.title,details:v.details,track:v.track,starts,capacity};
}
export function communityModal(kind){
 const fields=[['title','Titre',1,100,true],['details',kind==='outing'?'Informations pratiques':'Décris ton idée',2,1500,true],...(kind==='outing'?[['track','Circuit ou lieu',1,100,true],['date','Date : AAAA-MM-JJ HH:MM (Paris)',1,16,true],['capacity','Nombre de places (0 = sans limite)',1,3,false]]:[])];
 return Response.json({type:9,data:{custom_id:'kr-community:submit:'+kind,title:kind==='outing'?'Proposer une sortie karting':'Proposer une idée',components:fields.map(([id,label,style,max_length,required])=>({type:18,label,component:{type:4,custom_id:id,style,max_length,required}}))}});
}
export function itemPayload(item,store){
 const d=item.data,counts=Object.fromEntries(store.votes(item.id).map(r=>[r.choice,r.total]));
 const base={allowed_mentions:{parse:[]},embeds:[{color:0xdfff00,author:{name:'KART RIVALS • '+(item.kind==='outing'?'SORTIE':item.kind==='suggestion'?'IDÉE':'DÉFI')},title:'#'+item.id+' · '+escapeText(d.title),description:escapeText(d.details||''),fields:[],footer:{text:'Proposé par un membre • Kart Rivals'}}],components:[]};
 const embed=base.embeds[0];
 if(item.kind==='outing'){
  const ended=Date.parse(d.starts)<=Date.now()||item.status==='cancelled';
  embed.fields=[{name:'📍 Circuit',value:escapeText(d.track)},{name:'📅 Départ',value:'<t:'+Math.floor(Date.parse(d.starts)/1000)+':F>'},{name:'Participants',value:(counts.yes||0)+(d.capacity?' / '+d.capacity:'')+' présents · '+(counts.maybe||0)+' peut-être · '+(counts.no||0)+' absents'},{name:'Statut',value:item.status==='cancelled'?'❌ Annulée':ended?'🏁 Inscriptions terminées':'✅ Inscriptions ouvertes'}];
  embed.description+='\n\nLes rappels sont publiés ici 24 h et 1 h avant. Un second clic retire ta réponse.';
  if(!ended)base.components=[row(button('kr-community:yes:'+item.id,'Présent',3),button('kr-community:maybe:'+item.id,'Peut-être'),button('kr-community:no:'+item.id,'Absent'),button('kr-community:people:'+item.id,'Participants'))];
 }else if(item.kind==='suggestion'){
  embed.fields=[{name:'Votes',value:'👍 '+(counts.up||0)+' · 👎 '+(counts.down||0)},{name:'Suivi staff',value:suggestionStatuses[item.status]||'À étudier'}];
  embed.description+='\n\nUn vote par membre. Reclique pour retirer ton vote.';
  base.components=[row(button('kr-community:up:'+item.id,'Pour 👍',3),button('kr-community:down:'+item.id,'Contre 👎'),button('kr-community:moderate:'+item.id,'Suivi staff'))];
 }else{
  embed.fields=[{name:'Circuit',value:escapeText(d.trackName)},{name:'Période de validation',value:'<t:'+Math.floor(Date.parse(d.starts)/1000)+':f> → <t:'+Math.floor(Date.parse(d.ends)/1000)+':f>'},...(d.target?[{name:'🎯 Objectif',value:lap(d.target)}]:[])];
  embed.description='Signe ton meilleur tour dans Kart Rivals ! Seuls les chronos publics validés pendant cette période comptent. Le classement couvre tous les pilotes publics de l’application.\n\n'+(d.leaderboard||[]).slice(0,10).map((r,i)=>'**'+r.position+'.** '+escapeText(r.username)+' · `'+lap(r.lap_ms)+'`').join('\n');
  if(!d.leaderboard?.length)embed.description+='Aucun chrono validé pour le moment.';
  if(item.status==='closed')embed.title='🏆 Défi terminé · '+escapeText(d.trackName);
  base.components=[row(button('kr-community:standings:'+item.id,'Actualiser le classement',1))];
 }
 if(item.thread)embed.fields.push({name:'Discussion',value:'<#'+item.thread+'>'});
 return base;
}
export function communityPanel(kind){return {allowed_mentions:{parse:[]},embeds:[{color:0xdfff00,title:kind==='outing'?'📅 Retrouvons-nous sur la piste':kind==='suggestion'?'💡 Fais évoluer Kart Rivals':'🏆 Le défi de la semaine',description:kind==='outing'?'Propose une sortie avec son circuit, sa date et ses places. Les membres répondent avec les boutons.':kind==='suggestion'?'Une idée pour l’application ou la communauté ? Propose-la, vote et suis la réponse du staff.':'Le staff lance un défi avec /defi lancer circuit. Consulte le défi actif avec /defi voir.'}],components:kind==='challenge'?[]:[row(button('kr-community:new:'+kind,kind==='outing'?'Proposer une sortie':'Proposer une idée',1),button('kr-community:list:'+kind+':0','Voir les propositions'))]};}
