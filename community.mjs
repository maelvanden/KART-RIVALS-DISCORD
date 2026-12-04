import { REST,Routes,PermissionFlagsBits as P } from 'discord.js';
import { communityStore } from './community-store.mjs';
import { taskStore } from './task-store.mjs';
import { safeTaskChannel } from './tasks.mjs';
import { communityModal,parseCommunityForm,itemPayload,communityPanel,escapeText,row,button,suggestionStatuses,lap } from './community-ui.mjs';
const id=/^\d{17,20}$/,uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const ephemeral=content=>Response.json({type:4,data:{content,flags:64,allowed_mentions:{parse:[]}}});
export const isAdmin=i=>{try{return (BigInt(i.member?.permissions||0)&P.Administrator)!==0n;}catch{return false;}};
export const isStaff=(i,board)=>Boolean(board&&(isAdmin(i)||(i.member?.roles||[]).includes(board.role)));
export async function appData(params,{env=process.env,send=fetch,post=false,timeout=8000}={}){
 if(!env.KART_RIVALS_API_URL||!env.KART_RIVALS_BOT_KEY)throw Error('Connexion à Kart Rivals indisponible.');
 const url=new URL(env.KART_RIVALS_API_URL);if(!post)url.search=new URLSearchParams(params).toString();
 const result=await send(url,{method:post?'POST':'GET',headers:{Authorization:'Bearer '+env.KART_RIVALS_BOT_KEY,...(post?{'Content-Type':'application/json'}:{})},...(post?{body:JSON.stringify(params)}:{}),redirect:'error',signal:AbortSignal.timeout(timeout)});
 if(!result.ok)throw Error('Les données Kart Rivals sont momentanément indisponibles.');return result.json();
}
export async function installCommunity(api,store,guild,board,bot){
 if(!board)throw Error('Installe d’abord le tableau staff.');
 const channels=store.setting(guild,'channels')||{};
 for(const [kind,name] of Object.entries({outing:'sorties-karting',suggestion:'suggestions',challenge:'defi-semaine'})){
  if(!channels[kind]){
   const view=P.ViewChannel|P.ReadMessageHistory|P.UseApplicationCommands|P.SendMessagesInThreads;
   const c=await api.post(Routes.guildChannels(guild),{body:{name,type:0,topic:'Kart Rivals · '+name,permission_overwrites:[{id:guild,type:0,allow:String(view),deny:String(P.SendMessages)},{id:board.role,type:0,allow:String(view|P.SendMessages),deny:'0'},{id:bot,type:1,allow:String(view|P.SendMessages|P.EmbedLinks|P.CreatePublicThreads|P.ManageThreads),deny:'0'}]}});
   channels[kind]=c.id;store.setting(guild,'channels',channels);
  }
  const c=await api.get(Routes.channel(channels[kind]));if(c.guild_id!==guild||c.type!==0)throw Error('Salon communautaire incorrect.');
  if(!channels[kind+'Panel']){const m=await api.post(Routes.channelMessages(c.id),{body:communityPanel(kind)});channels[kind+'Panel']=m.id;store.setting(guild,'channels',channels);}
 }
 return channels;
}
export async function publishCommunityItem(api,store,item,{thread=true}={}){
 if(item.message){try{await api.patch(Routes.channelMessage(item.channel,item.message),{body:itemPayload(item,store)});return item;}catch(e){if(e.code!==10008)throw e;item.message=null;}}
 const m=await api.post(Routes.channelMessages(item.channel),{body:{...itemPayload(item,store),nonce:'community-'+item.id,enforce_nonce:true}});item.message=m.id;store.save(item);
 if(thread&&item.kind!=='challenge'&&!item.thread){try{const t=await api.post(Routes.threads(item.channel,m.id),{body:{name:('#'+item.id+' '+item.data.title).slice(0,100),auto_archive_duration:1440}});item.thread=t.id;store.save(item);await api.patch(Routes.channelMessage(item.channel,m.id),{body:itemPayload(item,store)});}catch{/* Card remains usable if threads are unavailable. */}}
 return item;
}
export function createCommunityRouter({env=process.env,store=communityStore,tasks=taskStore,rest,query=appData,weekly,log=console}={}){
 let api=rest;const locks=new Set(),searches=new Map();
 const a=()=>api??=new REST({version:'10',timeout:10000}).setToken(env.DISCORD_BOT_TOKEN);
 const s=()=>typeof store==='function'?store():store,t=()=>typeof tasks==='function'?tasks():tasks;
 const ask=(params,opts={})=>query(params,{env,...opts});
 const defer=(i,action)=>{setTimeout(()=>{void(async()=>{
  const key=i.guild_id;let result;if(locks.has(key))result='Une mise à jour est en cours. Réessaie dans un instant.';
  else{locks.add(key);try{result=await action(a(),s());}catch(e){log.error('Communauté : opération impossible.',Number.isInteger(e?.code)?e.code:'configuration');result=e?.safeMessage||'Opération impossible. Vérifie les permissions ou réessaie dans un instant.';}finally{locks.delete(key);}}
  const body=typeof result==='string'?{content:result}:result;
  try{await a().patch(Routes.webhookMessage(i.application_id,i.token,'@original'),{auth:false,body:{...body,allowed_mentions:{parse:[]}}});}catch{log.error('Communauté : réponse indisponible.');}
 })();},0);return Response.json({type:5,data:{flags:64}});};
 return async function route(i){
  const command=['communaute','sortie','suggestion','defi','alerterecord','bilan'].includes(i.data?.name),custom=i.data?.custom_id||'';
  if(!command&&!custom.startsWith('kr-community:'))return null;
  if(i.guild_id!==env.DISCORD_GUILD_ID||i.application_id!==env.DISCORD_APPLICATION_ID||!id.test(i.member?.user?.id||'')||!id.test(i.id||'')||!i.token||!env.DISCORD_BOT_TOKEN)return ephemeral('Utilise les fonctions communautaires dans le serveur Kart Rivals.');
  const actor=i.member.user.id,sub=i.data.options?.[0],name=sub?.name,options=sub?.options||[],option=key=>options.find(o=>o.name===key)?.value;
  const board=t().board(i.guild_id),staff=isStaff(i,board),channels=s().setting(i.guild_id,'channels');
  if(i.type===4){
   const focused=options.find(o=>o.focused);
   if(!focused||focused.name!=='circuit'||!['defi','alerterecord'].includes(i.data.name)||(i.data.name==='defi'&&!staff))return Response.json({type:8,data:{choices:[]}});
   try{
    const term=String(focused.value).slice(0,80).replace(/[^\p{L}\p{M}\p{N} -]/gu,'').trim();
    let cached=searches.get(term);if(!cached||cached.expires<Date.now()){cached={rows:await ask({search:term},{timeout:1600}),expires:Date.now()+60000};if(searches.size>=100)searches.clear();searches.set(term,cached);}
    return Response.json({type:8,data:{choices:cached.rows.slice(0,25).map(r=>({name:[r.name,r.city].filter(Boolean).join(' · ').slice(0,100),value:r.id}))}});
   }catch{return Response.json({type:8,data:{choices:[]}});}
  }
  if(i.type===2&&i.data.name==='communaute'){
   if(!isAdmin(i))return ephemeral('Installation réservée aux administrateurs.');
   return defer(i,async(api,store)=>{await installCommunity(api,store,i.guild_id,board,env.DISCORD_APPLICATION_ID);return 'Les salons sorties-karting, suggestions et defi-semaine sont prêts.';});
  }
  if(!channels)return ephemeral('Un administrateur doit d’abord lancer /communaute installer.');
  const kind=i.data.name==='sortie'?'outing':i.data.name==='suggestion'?'suggestion':custom.split(':')[2];
  if((i.type===2&&i.data.name==='suggestion')||(i.type===2&&i.data.name==='sortie'&&name==='creer')||(i.type===3&&/^kr-community:new:(outing|suggestion)$/.test(custom))){
   if(i.channel_id!==channels[kind])return ephemeral('Utilise cette commande dans <#'+channels[kind]+'>.');
   return communityModal(kind);
  }
  if(i.type===2&&i.data.name==='alerterecord')return defer(i,async(api,store)=>{
   const track=option('circuit');if(track&&!uuid.test(track))return 'Sélectionne un circuit dans les suggestions.';
   if(name==='desactiver'){store.unwatch(i.guild_id,actor,track);return track?'Alerte désactivée pour ce circuit.':'Toutes tes alertes de records sont désactivées.';}
   if(name==='liste'){const watches=store.watches(i.guild_id,actor);return watches.length?'Circuits suivis :\n'+watches.map(w=>'• '+escapeText(w.baseline.record?.track_name||w.track)).join('\n'):'Tu ne suis aucun circuit. Utilise /alerterecord activer.';}
   if(name!=='activer'||!track)return 'Choisis un circuit pour activer une alerte.';
   const existing=store.watches(i.guild_id,actor);if(existing.length>=5&&!existing.some(w=>w.track===track))return 'Cinq circuits suivis maximum.';
   const result=await ask({action:'watch',discord_id:actor,track},{post:true});
   if(result.unavailable||!result.record)return 'Lie ton compte avec /lier et rends ton profil public. Un chrono validé est nécessaire sur ce circuit.';
   try{const dm=await api.post(Routes.userChannels(),{body:{recipient_id:actor}});await api.post(Routes.channelMessages(dm.id),{body:{content:'🔔 Alerte activée pour **'+escapeText(result.record.track_name)+'**. Je te préviendrai si ton chrono reste identique et que ta position recule. Vérification toutes les cinq minutes environ. /alerterecord desactiver pour arrêter.',allowed_mentions:{parse:[]}}});}catch{return 'Je ne peux pas t’envoyer de message privé. Autorise les MP de ce serveur puis réessaie.';}
   try{store.watch(i.guild_id,actor,track,result);}catch(e){return e.message;}return 'Alerte activée. La confirmation t’a été envoyée en privé.';
  });
  if(i.type===2&&i.data.name==='bilan'){
   if(!staff||i.channel_id!==board.channel)return ephemeral('Commande réservée au salon de suivi du staff.');
   return defer(i,async(api,store)=>{const channel=await api.get(Routes.channel(board.channel));if(!safeTaskChannel(channel,board,i.guild_id,env.DISCORD_APPLICATION_ID))return 'Le salon staff doit rester privé.';return weekly?weekly(store,i.guild_id):'Le bilan est en cours de préparation.';});
  }
  if(i.type===2&&i.data.name==='defi')return defer(i,async(api,store)=>{
   if(name==='lancer'){
    if(!staff)return 'Seul le staff peut lancer un défi.';
    if(i.channel_id!==channels.challenge)return 'Lance le défi dans <#'+channels.challenge+'>.';
    if(store.active(i.guild_id,'challenge').some(x=>Date.parse(x.data.ends)>Date.now()))return 'Un défi est déjà en cours. Attends sa fin avant de lancer le suivant.';
    const track=option('circuit');if(!uuid.test(track||''))return 'Sélectionne un circuit dans les suggestions.';
    const data=await ask({action:'circuit',track});if(!data.track)return 'Circuit introuvable.';
    let target=null;const raw=option('objectif');if(raw){const match=/^(\d{1,2}):([0-5]\d)\.(\d{3})$/.exec(raw);if(!match)return 'Objectif au format 0:34.455.';target=Number(match[1])*60000+Number(match[2])*1000+Number(match[3]);if(target<=0)return 'L’objectif doit être positif.';}
    const starts=new Date().toISOString(),ends=new Date(Date.now()+7*86400000).toISOString();
    // Verify the time-window endpoint before announcing a challenge.
    const ranking=await ask({action:'defi',track,start:starts,end:ends});
    let item;try{item=store.create(i.guild_id,'challenge',actor,{title:'Défi · '+data.track.name,track,trackName:data.track.name,starts,ends,target,leaderboard:ranking.laps||[]},'open',i.id);}catch(e){return e.message;}
    item.channel=channels.challenge;store.save(item);await publishCommunityItem(api,store,item);return 'Défi lancé pour sept jours dans <#'+channels.challenge+'>.';
   }
   const item=store.list(i.guild_id,'challenge')[0];if(!item)return 'Le staff n’a pas encore lancé de défi.';
   const data=await ask({action:'defi',track:item.data.track,start:item.data.starts,end:item.data.ends});item.data.leaderboard=data.laps||[];store.save(item);return itemPayload(item,store);
  });
  return defer(i,async(api,store)=>{
   const submit=/^kr-community:submit:(outing|suggestion)$/.exec(custom);
   if(i.type===5&&submit){
    const kind=submit[1];if(i.channel_id!==channels[kind])return 'Ouvre le formulaire depuis le salon prévu.';
    let data;try{data=parseCommunityForm(kind,i.data.components);}catch(e){return e.message;}
    let item;try{item=store.create(i.guild_id,kind,actor,data,kind==='outing'?'open':'review',i.id);}catch(e){return e.message;}
    item.channel=channels[kind];store.save(item);await publishCommunityItem(api,store,item);return 'Proposition #'+item.id+' publiée dans <#'+item.channel+'>.';
   }
   const list=/^kr-community:list:(outing|suggestion):(\d{1,4})$/.exec(custom);
   if((i.type===3&&list)||(i.type===2&&i.data.name==='sortie'&&name==='liste')){
    const kind=list?list[1]:'outing',page=list?Number(list[2]):0,items=store.list(i.guild_id,kind,page*10);
    return {embeds:[{color:0xdfff00,title:(kind==='outing'?'Sorties karting':'Suggestions')+' · page '+(page+1),description:items.map(x=>'**#'+x.id+'** '+escapeText(x.data.title)+'\n'+(x.message?'[Voir la proposition](https://discord.com/channels/'+i.guild_id+'/'+x.channel+'/'+x.message+')':'Publication en attente')).join('\n\n')||'Aucune proposition.'}],components:[row(...(page?[button('kr-community:list:'+kind+':'+(page-1),'Précédent')]:[]),...(items.length===10?[button('kr-community:list:'+kind+':'+(page+1),'Suivant')]:[]),button('kr-community:new:'+kind,'Créer',1))]};
   }
   const action=/^kr-community:(yes|maybe|no|people|up|down|moderate|setstatus|standings):(\d+)$/.exec(custom);
   const number=action?Number(action[2]):option('numero');if(!Number.isSafeInteger(number)||number<1)return 'Proposition introuvable.';
   let item=store.get(i.guild_id,number);if(!item||i.channel_id!==item.channel)return 'Utilise les boutons dans le salon de la proposition.';
   if(i.type===2&&i.data.name==='sortie'&&name==='annuler'){
    if(item.kind!=='outing'||(actor!==item.creator&&!staff))return 'Seul l’organisateur ou le staff peut annuler la sortie.';item.status='cancelled';store.save(item);await publishCommunityItem(api,store,item);return 'Sortie annulée. Les inscriptions sont fermées.';
   }
   const privateBotCard=i.message?.author?.id===env.DISCORD_APPLICATION_ID&&(Number(i.message?.flags||0)&64)!==0;
   if(!action||(i.message?.id!==item.message&&!privateBotCard))return 'Ce bouton n’appartient pas à la proposition enregistrée.';
   const op=action[1];
   if(['yes','maybe','no','up','down'].includes(op)){
    try{const result=store.vote(i.guild_id,item.id,actor,op);await publishCommunityItem(api,store,item);return result==='removed'?'Ta réponse a été retirée.':'Ta réponse est enregistrée.';}catch(e){return e.message;}
   }
   if(op==='people'&&item.kind==='outing')return {embeds:[{color:0xdfff00,title:'Participants · sortie #'+item.id,description:store.voters(item.id).map(v=>({yes:'✅',maybe:'🤔',no:'❌'}[v.choice])+' <@'+v.user+'>').join('\n')||'Aucune réponse.',footer:{text:'50 premières réponses maximum'}}]};
   if(['moderate','setstatus'].includes(op)){
    if(!staff||item.kind!=='suggestion')return 'Le suivi des suggestions est réservé au staff.';
    if(op==='moderate')return {content:'Choisis le nouveau statut.',components:[row({type:3,custom_id:'kr-community:setstatus:'+item.id,placeholder:'Statut de la suggestion',options:Object.entries(suggestionStatuses).map(([value,label])=>({value,label}))})]};
    const status=i.data.values?.[0];if(!Object.hasOwn(suggestionStatuses,status||''))return 'Statut invalide.';item.status=status;store.save(item);await publishCommunityItem(api,store,item);return 'Statut mis à jour.';
   }
   if(op==='standings'&&item.kind==='challenge'){
    const data=await ask({action:'defi',track:item.data.track,start:item.data.starts,end:item.data.ends});item.data.leaderboard=data.laps||[];store.save(item);await publishCommunityItem(api,store,item);return itemPayload(item,store);
   }
   return 'Action indisponible.';
  });
 };
}
