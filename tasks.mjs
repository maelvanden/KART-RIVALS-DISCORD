import { REST, Routes, PermissionFlagsBits as P } from 'discord.js';
import { createKanban } from './kanban.mjs';
import { taskStore } from './task-store.mjs';
const snowflake=/^\d{17,20}$/;
const statuses={todo:'📋 À faire',doing:'🔨 En cours',review:'👀 À vérifier',done:'✅ Terminé'};
const priorities={basse:'🟢 Basse',normale:'🟡 Normale',haute:'🔴 Haute'};
const row=(...components)=>({type:1,components});
const button=(custom_id,label,style=2)=>({type:2,custom_id,label,style});
const clean=value=>String(value).replace(/[\\`*_~|<>\[\]]/g,'\\$&');
const reply=content=>Response.json({type:4,data:{content,flags:64,allowed_mentions:{parse:[]}}});
const admin=i=>{try{return (BigInt(i.member?.permissions||'0')&P.Administrator)!==0n;}catch{return false;}};
export function privateTaskOverwrites(guild,role,bot){
  const visible=P.ViewChannel|P.SendMessages|P.ReadMessageHistory|P.AttachFiles|P.EmbedLinks|P.SendMessagesInThreads;
  return [{id:guild,type:0,deny:String(P.ViewChannel),allow:'0'},
    {id:role,type:0,deny:'0',allow:String(visible)},
    {id:bot,type:1,deny:'0',allow:String(visible|P.ManageChannels|P.CreatePublicThreads|P.ManageThreads)}];
}
export function safeTaskChannel(channel,board,guild,bot){
  if(channel.id!==board.channel || channel.guild_id!==guild || channel.type!==0)return false;
  const ow=channel.permission_overwrites||[];
  return ow.some(o=>o.id===guild&&(BigInt(o.deny||0)&P.ViewChannel)!==0n)&&
    !ow.some(o=>o.id!==board.role&&o.id!==bot&&(BigInt(o.allow||0)&P.ViewChannel)!==0n);
}
export function taskPayload(task,guild,channel){
  return {allowed_mentions:{parse:[]},embeds:[{color:task.status==='done'?0x40c98c:0xdfff00,
    author:{name:'KART RIVALS • STAFF'},title:'#'+task.id+' · '+clean(task.title),description:clean(task.description),
    fields:[{name:'Statut',value:statuses[task.status],inline:true},{name:'Priorité',value:priorities[task.priority],inline:true},
      {name:'Responsable',value:task.owner?'<@'+task.owner+'>':'À attribuer',inline:true},
      {name:'Échéance',value:task.due||'Sans échéance',inline:true},
      ...(task.thread?[{name:'Discussion',value:'<#'+task.thread+'>',inline:true}]:[])],
    footer:{text:'Tâche #'+task.id+' • Équipe Kart Rivals'},timestamp:task.updated}],
    components:[row(button('kr-task:claim:'+task.id,'🙋 Prendre la tâche'),button('kr-task:todo:'+task.id,'À faire'),button('kr-task:doing:'+task.id,'En cours',1),button('kr-task:review:'+task.id,'À vérifier'),button('kr-task:done:'+task.id,'Terminer',3)),row(button('kr-task:edit:'+task.id,'Modifier'),button('kr-task:history:'+task.id,'Historique'))]};
}
export function taskDetailPayload(task,guild,channel){
  const body=taskPayload(task,guild,channel);
  for(const row of body.components)for(const component of row.components)component.custom_id=component.custom_id.replace('kr-task:','kr-task:detail:');
  return body;
}
const openMenu=tasks=>row({type:3,custom_id:'kr-task:open',placeholder:'Ouvrir une tâche…',min_values:1,max_values:1,
  options:tasks.map(t=>({label:('#'+t.id+' · '+t.title).slice(0,100),value:String(t.id)}))});
export function boardPayload(store,guild,channel){
  const counts=Object.fromEntries(store.counts(guild).map(r=>[r.status,r.total]));
  const recent=Object.keys(statuses).flatMap(status=>store.list(guild,status).slice(0,5));
  return {allowed_mentions:{parse:[]},embeds:[{color:0xdfff00,author:{name:'KART RIVALS • STAFF'},title:'🏁 Le tableau de l’équipe',
    description:'Un espace privé pour organiser les prochaines évolutions.\nCrée une tâche, prends-la en charge puis fais avancer son statut.',
    fields:Object.entries(statuses).map(([status,name])=>({name:name+' · '+(counts[status]||0),value:store.list(guild,status).slice(0,5).map(t=>
      '**#'+t.id+'** '+clean(t.title.slice(0,35))).join('\n')||'Aucune tâche'})),
    footer:{text:'5 dernières tâches par colonne • Utilise les boutons pour parcourir la liste'}}],
    components:[row(button('kr-task:create','＋ Créer une tâche',1),button('kr-task:refresh','Actualiser'),button('kr-task:web','Kanban web')),
      row(...Object.entries(statuses).map(([s,name])=>button('kr-task:list:'+s+':0',name))),...(recent.length?[openMenu(recent)]:[])]};
}
export function parseTaskForm(components){
  const values=Object.fromEntries((components||[]).flatMap(r=>r.components||[r.component]).filter(Boolean).map(c=>[c.custom_id,c.value?.trim()||'']));
  if(!values.title||values.title.length>100||!values.description||values.description.length>2000)throw new Error('Titre (100 caractères max) et description (2 000 max) obligatoires.');
  const priority=(values.priority||'normale').toLowerCase();if(!Object.hasOwn(priorities,priority))throw new Error('Priorité : basse, normale ou haute.');
  const due=values.due||null;
  if(due&&(!/^\d{4}-\d{2}-\d{2}$/.test(due)||!Number.isFinite(Date.parse(due))||new Date(due).toISOString().slice(0,10)!==due))throw new Error('Échéance au format AAAA-MM-JJ, par exemple 2026-12-20.');
  return {title:values.title,description:values.description,priority,due};
}
const modal=(task)=>Response.json({type:9,data:{custom_id:task?'kr-task:update:'+task.id:'kr-task:submit',title:task?'Modifier la tâche #'+task.id:'Nouvelle tâche Kart Rivals',components:[
  {type:18,label:'Titre',component:{type:4,custom_id:'title',style:1,required:true,max_length:100,...(task?{value:task.title}:{})}},
  {type:18,label:'Description',component:{type:4,custom_id:'description',style:2,required:true,max_length:2000,...(task?{value:task.description}:{})}},
  {type:18,label:'Priorité : basse, normale ou haute',component:{type:4,custom_id:'priority',style:1,required:false,max_length:10,placeholder:'normale',...(task?{value:task.priority}:{})}},
  {type:18,label:'Échéance (facultatif)',component:{type:4,custom_id:'due',style:1,required:false,max_length:10,placeholder:'AAAA-MM-JJ',...(task?.due?{value:task.due}:{})}},
]}});
export function createTaskRouter({env=process.env,store=taskStore,rest,log=console}={}){
  let api=rest;const locks=new Set();
  const getApi=()=>api??=new REST({version:'10',timeout:10_000}).setToken(env.DISCORD_BOT_TOKEN);
  const getStore=()=>typeof store==='function'?store():store;
  const authorized=(i,board)=>admin(i)||(i.member?.roles||[]).includes(board.role);
  async function checkChannel(api,i,board){
    const channel=await api.get(Routes.channel(board.channel));
    if(!safeTaskChannel(channel,board,i.guild_id,env.DISCORD_APPLICATION_ID))throw new Error('Le salon doit rester privé : rétablis ses permissions avant de continuer.');
  }
  async function refresh(api,s,guild,board){
    const payload=boardPayload(s,guild,board.channel);
    if(board.panel){try{await api.patch(Routes.channelMessage(board.channel,board.panel),{body:payload});return;}catch(e){if(e.code!==10008)throw e;}}
    const message=await api.post(Routes.channelMessages(board.channel),{body:payload});s.panel(guild,message.id);
  }
  async function publish(api,s,i,board,task){
    if(task.message){
      try{await api.patch(Routes.channelMessage(board.channel,task.message),{body:taskPayload(task,i.guild_id,board.channel)});}
      catch(error){if(error.code!==10008)throw error;task={...task,message:null};}
    }
    if(!task.message){
      const message=await api.post(Routes.channelMessages(board.channel),{body:{...taskPayload(task,i.guild_id,board.channel),nonce:'task-'+task.id,enforce_nonce:true}});
      s.published(i.guild_id,task.id,message.id);task=s.get(i.guild_id,task.id);
    }
    let warning='';
    if(!task.thread){
      try{
        const thread=await api.post(Routes.threads(board.channel,task.message),{body:{name:('#'+task.id+' '+task.title).slice(0,100),auto_archive_duration:1440}});
        s.published(i.guild_id,task.id,task.message,thread.id);task=s.get(i.guild_id,task.id);
        await api.patch(Routes.channelMessage(board.channel,task.message),{body:taskPayload(task,i.guild_id,board.channel)});
      }catch{warning=' Le fil n’a pas pu être créé : vérifie la permission Créer des fils publics.';}
    }
    await refresh(api,s,i.guild_id,board);
    return 'Tâche #'+task.id+' enregistrée : https://discord.com/channels/'+i.guild_id+'/'+board.channel+'/'+task.message+warning;
  }
  const defer=(i,action)=>{
    setTimeout(()=>{void(async()=>{
      let body;
      const key=i.guild_id;
      if(locks.has(key))body={content:'Une mise à jour est déjà en cours. Réessaie dans un instant.'};
      else{
        locks.add(key);
        try{const result=await action(getApi(),getStore());body=typeof result==='string'?{content:result}:result;}
        catch(e){log.error('Suivi staff : opération impossible.',Number.isInteger(e?.code)?e.code:'configuration');body={content:e?.staffMessage||'Opération impossible. Vérifie les permissions du bot et le salon privé, puis réessaie. Les tâches enregistrées restent conservées.'};}
        finally{locks.delete(key);}
      }
      try{await getApi().patch(Routes.webhookMessage(i.application_id,i.token,'@original'),{auth:false,body:{...body,allowed_mentions:{parse:[]}}});}catch{log.error('Suivi staff : réponse privée indisponible.');}
    })();},0);
    return Response.json({type:5,data:{flags:64}});
  };
  const kanban=createKanban({env,getApi,getStore,checkChannel,publish,locks,parseTaskForm});
  function route(i){
    const custom=i.data?.custom_id||'';
    const command=i.type===2&&['tache','taches'].includes(i.data?.name);
    if(!command&&!custom.startsWith('kr-task:'))return null;
    if(i.guild_id!==env.DISCORD_GUILD_ID||i.application_id!==env.DISCORD_APPLICATION_ID||!snowflake.test(i.member?.user?.id||'')||!snowflake.test(i.id||'')||!i.token||!env.DISCORD_BOT_TOKEN)return reply('Le suivi des tâches est réservé au staff Kart Rivals.');
    const sub=i.data.options?.[0],name=sub?.name;
    const options=sub?.options||[];
    if(command&&i.data.name==='taches'&&name==='installer'){
      if(!admin(i))return reply('Installation réservée aux administrateurs.');
      const role=options.find(o=>o.name==='staff')?.value;
      if(!snowflake.test(role||'')||role===i.guild_id)return reply('Choisis un rôle staff, pas @everyone.');
      return defer(i,async(api,s)=>{
        const existing=s.board(i.guild_id);if(existing)return 'Le tableau est déjà installé dans <#'+existing.channel+'>. Utilise /taches tableau.';
        const roles=await api.get(Routes.guildRoles(i.guild_id));
        if(!roles.some(r=>r.id===role&&!r.managed))return 'Choisis un rôle staff existant, non géré par un bot.';
        const channel=await api.post(Routes.guildChannels(i.guild_id),{body:{name:'suivi-staff',type:0,topic:'Organisation privée de l’équipe Kart Rivals',permission_overwrites:privateTaskOverwrites(i.guild_id,role,env.DISCORD_APPLICATION_ID)}});
        s.install(i.guild_id,channel.id,role);const board=s.board(i.guild_id);
        await checkChannel(api,i,board);await refresh(api,s,i.guild_id,board);
        return 'Tableau privé créé dans <#'+channel.id+'>. Accès : rôle staff choisi et administrateurs.';
      });
    }
    let board;
    try{board=getStore().board(i.guild_id);}catch{return reply('Stockage des tâches indisponible. Contacte un administrateur.');}
    if(!board)return reply('Un administrateur doit d’abord lancer /taches installer staff:@rôle.');
    if(!authorized(i,board))return reply('Cette fonctionnalité est réservée au rôle staff et aux administrateurs.');
    if(i.channel_id!==board.channel)return reply('Utilise le suivi dans son salon privé <#'+board.channel+'>.');
    if((i.type===3&&custom==='kr-task:create')||(command&&i.data.name==='tache'&&name==='creer'))return modal();
    const edit=/^kr-task:(?:detail:)?edit:(\d+)$/.exec(custom);
    if((i.type===3&&edit)||(command&&name==='modifier')){
      const number=edit?Number(edit[1]):options.find(o=>o.name==='numero')?.value;
      if(!Number.isSafeInteger(number))return reply('Numéro invalide.');
      const task=getStore().get(i.guild_id,number);if(!task)return reply('Tâche introuvable.');
      return modal(task);
    }
    return defer(i,async(api,s)=>{
      await checkChannel(api,i,board);
      if((command&&i.data.name==='taches'&&name==='web')||(i.type===3&&custom==='kr-task:web'))return kanban.issue(i.member.user.id);
      const history=/^kr-task:(?:detail:)?history:(\d+)$/.exec(custom);
      if((i.type===3&&history)||(command&&name==='historique')){
        const number=history?Number(history[1]):options.find(o=>o.name==='numero')?.value;
        if(!Number.isSafeInteger(number))return 'Numéro invalide.';
        const task=s.get(i.guild_id,number);if(!task)return 'Tâche introuvable.';
        const events=s.history(i.guild_id,number);
        return {embeds:[{color:0xdfff00,title:'Historique · tâche #'+number,description:'Créée le '+new Date(task.created).toLocaleDateString('fr-FR')+' par <@'+task.creator+'>.\n\n'+(events.map(e=>'<t:'+Math.floor(Date.parse(e.at)/1000)+':f> · <@'+e.actor+'> · '+clean(e.action)).join('\n')||'Aucune modification enregistrée.')}],components:[]};
      }
      const update=/^kr-task:update:(\d+)$/.exec(custom);
      if(i.type===5&&update){
        let values;try{values=parseTaskForm(i.data.components);}catch(e){return e.message;}
        const task=s.change(i.guild_id,Number(update[1]),i.member.user.id,'edit',values,i.id);
        await publish(api,s,i,board,task);return taskDetailPayload(s.get(i.guild_id,task.id),i.guild_id,board.channel);
      }
      if(i.type===5&&custom==='kr-task:submit'){
        let values;try{values=parseTaskForm(i.data.components);}catch(e){return e.message;}
        const task=s.create(i.guild_id,i.member.user.id,values,i.id);return publish(api,s,i,board,task);
      }
      if((command&&i.data.name==='taches'&&name==='tableau')||(i.type===3&&custom==='kr-task:refresh')){
        await refresh(api,s,i.guild_id,board);return 'Tableau actualisé dans <#'+board.channel+'>.';
      }
      const list=/^kr-task:list:(todo|doing|review|done):(\d{1,6})$/.exec(custom);
      if(i.type===3&&list){
        const page=Number(list[2]),tasks=s.list(i.guild_id,list[1],page*10);
        return {embeds:[{color:0xdfff00,title:statuses[list[1]]+' · page '+(page+1),description:tasks.map(t=>'**#'+t.id+'** '+clean(t.title)).join('\n\n')||'Aucune tâche sur cette page.'}],components:[...(tasks.length?[openMenu(tasks)]:[]),row(...(page?[button('kr-task:list:'+list[1]+':'+(page-1),'Précédent')]:[]),...(tasks.length===10?[button('kr-task:list:'+list[1]+':'+(page+1),'Suivant')]:[]),button('kr-task:create','Créer',1))]};
      }
      if(i.type===3&&custom==='kr-task:open'){
        const selected=i.data.values;
        if(!Array.isArray(selected)||selected.length!==1||!/^\d+$/.test(selected[0]))return 'Choisis une tâche dans le menu.';
        const number=Number(selected[0]);
        if(!Number.isSafeInteger(number))return 'Numéro de tâche invalide.';
        const task=s.get(i.guild_id,number);if(!task)return 'Tâche introuvable.';
        return taskDetailPayload(task,i.guild_id,board.channel);
      }
      const detailed=custom.startsWith('kr-task:detail:');
      const action=/^kr-task:(claim|todo|doing|review|done):(\d+)$/.exec(detailed?custom.replace('kr-task:detail:','kr-task:'):custom);
      const number=action?Number(action[2]):options.find(o=>o.name==='numero')?.value;
      if(!Number.isSafeInteger(number)||number<1)return 'Numéro de tâche invalide.';
      let task=s.get(i.guild_id,number);if(!task)return 'Tâche introuvable.';
      if(action&&i.type===3){
        const privateBotCard=detailed&&i.message?.author?.id===env.DISCORD_APPLICATION_ID&&(Number(i.message?.flags||0)&64)!==0;
        if(detailed?!privateBotCard:i.message?.id!==task.message)return 'Ce bouton n’appartient pas à la tâche enregistrée.';
        try{task=s.change(i.guild_id,number,i.member.user.id,action[1]==='claim'?'claim':'status',action[1]==='claim'?null:action[1],i.id);}catch(e){return e.message;}
      }else if(command&&name==='assigner'){
        const member=options.find(o=>o.name==='membre')?.value;
        if(!snowflake.test(member||''))return 'Choisis un membre du staff.';
        const target=await api.get(Routes.guildMember(i.guild_id,member));
        const roles=await api.get(Routes.guildRoles(i.guild_id));
        const isAdmin=roles.some(r=>target.roles.includes(r.id)&&(BigInt(r.permissions)&P.Administrator)!==0n);
        if(target.user.bot||(!target.roles.includes(board.role)&&!isAdmin))return 'Le responsable doit appartenir au staff.';
        task=s.change(i.guild_id,number,i.member.user.id,'owner',member,i.id);
      }else if(!(command&&name==='voir'))return 'Action inconnue.';
      await publish(api,s,i,board,task);
      return taskDetailPayload(s.get(i.guild_id,number),i.guild_id,board.channel);
    });
  }
  return Object.assign(route,{handleWeb:kanban.handle});
}
export const routeTask=createTaskRouter();
