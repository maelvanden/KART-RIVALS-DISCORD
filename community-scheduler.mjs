import { createHash } from 'node:crypto';
import { REST,Routes } from 'discord.js';
import { communityStore } from './community-store.mjs';
import { taskStore } from './task-store.mjs';
import { rankStore } from './rank-store.mjs';
import { safeTaskChannel } from './tasks.mjs';
import { appData,publishCommunityItem } from './community.mjs';
import { parisParts,itemPayload,escapeText,lap,parseParisDate } from './community-ui.mjs';
export function weekSlot(now){
 const p=parisParts(new Date(now)),date=new Date(Date.UTC(+p.year,+p.month-1,+p.day)),weekday=(date.getUTCDay()+6)%7;
 date.setUTCDate(date.getUTCDate()-weekday-(weekday===0&&+p.hour<9?7:0));return date.toISOString().slice(0,10);
}
export function weeklyPayload(store,tasks,ranks,guild,now=Date.now()){
 const baseline=store.setting(guild,'weeklyBaseline')||{at:now,totals:ranks.totals(guild)},current=ranks.totals(guild),task=tasks.weekly(guild,new Date(baseline.at).toISOString());
 return {allowed_mentions:{parse:[]},embeds:[{color:0xdfff00,title:'📊 Le bilan Kart Rivals',description:'Depuis le <t:'+Math.floor(baseline.at/1000)+':f> :',fields:[
  {name:'👋 Nouveaux membres',value:String(store.arrivals(guild,baseline.at)),inline:true},
  {name:'💬 Messages récompensés',value:String(Math.max(0,current.messages-baseline.totals.messages)),inline:true},
  {name:'🎙️ Minutes vocales récompensées',value:String(Math.max(0,current.voice-baseline.totals.voice)),inline:true},
  {name:'📋 Tâches créées',value:String(task.created),inline:true},{name:'✅ Tâches passées à Terminé',value:String(task.completed),inline:true},
  {name:'💡 Suggestions',value:String(store.countSince(guild,'suggestion',baseline.at)),inline:true}],footer:{text:'Activité mesurée depuis l’activation • Les messages non récompensés ne sont pas comptés.'},timestamp:new Date(now).toISOString()}]};
}
export function createCommunityScheduler({env=process.env,store=communityStore,tasks=taskStore,ranks=rankStore,rest,query=appData,clock=Date.now,log=console}={}){
 let api=rest,running=false;
 const s=()=>typeof store==='function'?store():store,t=()=>typeof tasks==='function'?tasks():tasks,r=()=>typeof ranks==='function'?ranks():ranks;
 const a=()=>api??=new REST({version:'10',timeout:10000}).setToken(env.DISCORD_BOT_TOKEN);
 const ask=(params,opts={})=>query(params,{env,...opts});
 async function tick(){
  if(running||!env.DISCORD_BOT_TOKEN||!env.DISCORD_GUILD_ID)return;running=true;
  try{
   const store=s(),guild=env.DISCORD_GUILD_ID,now=clock(),board=t().board(guild),channels=store.setting(guild,'channels');
   if(!board||!channels)return;
   if(!store.setting(guild,'weeklyBaseline'))store.setting(guild,'weeklyBaseline',{at:now,totals:r().totals(guild)});
   for(const item of store.active(guild,'outing')){
    const starts=Date.parse(item.data.starts);if(starts<=now){item.status='closed';store.save(item);await publishCommunityItem(a(),store,item);continue;}
    for(const hours of [24,1]){
     if(now>=starts-hours*3600000&&now<starts-(hours===24?3600000:0))store.enqueue('outing:'+item.id+':'+hours,guild,item.channel,{content:'⏰ La sortie **'+escapeText(item.data.title)+'** commence <t:'+Math.floor(starts/1000)+':R>. Retrouve les informations et confirme ta présence sur sa carte.',allowed_mentions:{parse:[]}},{expires:starts});
    }
   }
   const today=parisParts(new Date(now));
   for(const task of t().dueTasks(guild,`${today.year}-${today.month}-${today.day}`)){
    const due=parseParisDate(task.due+' 09:00');if(now<Date.parse(due))continue;
    store.enqueue('task-due:'+task.id+':'+task.due,guild,board.channel,{content:'📋 Échéance atteinte : **#'+task.id+' · '+escapeText(task.title)+'**'+(task.owner?' — responsable <@'+task.owner+'>':' — sans responsable')+'. Ouvre la tâche dans le tableau pour mettre son statut à jour.',allowed_mentions:{parse:[]}},{expires:now+7*86400000});
   }
   const slot=weekSlot(now),baseline=store.setting(guild,'weeklyBaseline');
   const slotTime=Date.parse(parseParisDate(slot+' 09:00'));
   if(baseline.at<slotTime&&store.enqueue('weekly:'+guild+':'+slot,guild,board.channel,weeklyPayload(store,t(),r(),guild,now),{expires:now+7*86400000}))store.setting(guild,'weeklyBaseline',{at:now,totals:r().totals(guild)});
   if((store.setting(guild,'challengeCheck')||0)<=now-300000){
    for(const item of store.active(guild,'challenge')){
     try{
      const data=await ask({action:'defi',track:item.data.track,start:item.data.starts,end:item.data.ends});item.data.leaderboard=data.laps||[];
      if(Date.parse(item.data.ends)<=now){item.status='closed';store.enqueue('challenge-final:'+item.id,guild,item.channel,itemPayload(item,store),{expires:now+7*86400000});}
      store.save(item);await publishCommunityItem(a(),store,item);
     }catch{log.warn('Défi : données temporairement indisponibles.');}
    }
    store.setting(guild,'challengeCheck',now);
   }
   for(const watch of store.watches(guild).filter(w=>w.checked<=now-300000).slice(0,20)){
    try{
     const next=await ask({action:'watch',discord_id:watch.user,track:watch.track},{post:true});
     if(next.unavailable){store.unwatch(guild,watch.user,watch.track);continue;}
     const before=watch.baseline,old=before.record,record=next.record,version=(before._version||0)+1;
     if(before.profile_id===next.profile_id&&old&&record&&old.lap_ms===record.lap_ms&&record.position>old.position){
      store.enqueue('watch:'+guild+':'+watch.user+':'+watch.track+':'+version,guild,watch.user,{content:'🏁 Ton chrono de **'+lap(record.lap_ms)+'** sur **'+escapeText(record.track_name)+'** est passé de la place **#'+old.position+'** à **#'+record.position+'**. Consulte /mesrecords ou /rival pour préparer ta revanche !\n/alerterecord desactiver pour arrêter.',allowed_mentions:{parse:[]}},{dm:true,expires:now+86400000});
     }
     store.checked(watch,{...next,_version:version},now);
    }catch{store.checked(watch,watch.baseline,now);log.warn('Alerte record : données temporairement indisponibles.');}
   }
   for(const job of store.jobs(now)){
    try{
     if(job.target===board.channel){
      const c=await a().get(Routes.channel(board.channel));if(!safeTaskChannel(c,board,guild,env.DISCORD_APPLICATION_ID)){store.fail(job.key,now);continue;}
      if(job.key.startsWith('task-due:')){const task=t().get(guild,Number(job.key.split(':')[1]));if(!task||task.status==='done'||!job.key.endsWith(':'+task.due)){store.sent(job.key);continue;}}
     }
     if(job.key.startsWith('outing:')){const item=store.get(guild,Number(job.key.split(':')[1]));if(!item||item.status!=='open'){store.sent(job.key);continue;}}
     let target=job.target;
     if(job.dm){
      const track=job.key.split(':')[3],watch=store.watches(guild,job.target).find(w=>w.track===track);if(!watch){store.sent(job.key);continue;}
      const current=await ask({action:'watch',discord_id:watch.user,track:watch.track},{post:true});if(current.unavailable||current.profile_id!==watch.baseline.profile_id){store.sent(job.key);continue;}
      target=(await a().post(Routes.userChannels(),{body:{recipient_id:job.target}})).id;
     }
     const nonce=createHash('sha256').update(job.key).digest('hex').slice(0,24);
     await a().post(Routes.channelMessages(target),{body:{...job.body,nonce,enforce_nonce:true,allowed_mentions:{parse:[]}}});store.sent(job.key);
    }catch(error){store.fail(job.key,now,[50007,10003,10013].includes(error.code));log.warn('Notification communautaire en attente ou non distribuable.');}
   }
  }catch{log.error('Suivi communautaire temporairement indisponible.');}finally{running=false;}
 }
 return {tick,start(){const initial=setTimeout(()=>void tick(),5000),timer=setInterval(()=>void tick(),60000);initial.unref();timer.unref();return ()=>{clearTimeout(initial);clearInterval(timer);};}};
}
