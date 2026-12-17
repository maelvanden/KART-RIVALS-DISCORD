import {defaults,configure,details,place,decorate} from './workspace.mjs';
import { randomBytes } from 'node:crypto';
import { Routes, PermissionFlagsBits as P } from 'discord.js';
const origin='https://kartrivals.fr';
const token=()=>randomBytes(32).toString('hex');
const fail=(status,message)=>{throw Object.assign(new Error(message),{http:status});};
const expired='Accès expiré. Demande un nouveau lien dans suivi-staff avec /taches web.';
export function createKanban({env,getApi,getStore,checkChannel,publish,locks,parseTaskForm}){
  const tickets=new Map(),sessions=new Map(),names=new Map();
  function prune(){
    for(const map of [tickets,sessions,names]) for(const [k,v] of map) if(v.end<=Date.now())map.delete(k);
  }
  function issue(actor){
    prune();
    for(const [k,v] of tickets)if(v.actor===actor)tickets.delete(k);
    const code=token();
    tickets.set(code,{actor,end:Date.now()+120000});
    return {content:'Lien personnel à usage unique, valable 2 minutes. Ne le partage pas.',components:[{type:1,components:[{type:2,style:5,label:'Ouvrir mon Kanban',url:origin+'/kanban#'+code}]}]};
  }
  async function execute(key,input){
    prune();
    if(input.action==='login'){
      const ticket=tickets.get(key);
      if(!ticket)fail(401,expired);
      tickets.delete(key);
      const session=token();
      sessions.set(session,{actor:ticket.actor,end:Date.now()+4*3600000});
      return {session};
    }
    const session=sessions.get(key);
    if(!session)fail(401,expired);
    if(input.action==='logout'){sessions.delete(key);return {};}
    const guild=env.DISCORD_GUILD_ID,api=getApi(),s=getStore(),board=s.board(guild),actor=session.actor;
    if(!board)fail(403,'Tableau indisponible.');
    if(session.busy)fail(429,'Opération en cours. Réessaie dans un instant.');
    session.busy=true;
    try{
      const member=await api.get(Routes.guildMember(guild,actor)).catch(e=>{if(e.code===10007)fail(403,expired);throw e;});
      if(!member.roles.includes(board.role)){
        const roles=await api.get(Routes.guildRoles(guild));
        if(!roles.some(r=>member.roles.includes(r.id)&&(BigInt(r.permissions)&P.Administrator)!==0n)
          && (await api.get(Routes.guild(guild))).owner_id!==actor)fail(403,expired);
      }
      await checkChannel(api,{guild_id:guild},board);
      const remember=m=>names.set(m.user.id,{label:m.nick||m.user.global_name||m.user.username,end:Date.now()+300000});
      remember(member);
      const w=s.workspace(guild)||defaults();
      if(input.action==='list'){
        const tasks=s.all(guild).map(({id,title,description,status,priority,due,owner,updated,message,thread})=>
          ({id,title,description,status,priority,due,owner,updated,message,thread}));
        const owners=[...new Set(tasks.map(t=>t.owner).filter(Boolean))];
        for(const id of owners.filter(id=>!names.has(id)).slice(0,8)){
          try{remember(await api.get(Routes.guildMember(guild,id)));}catch{names.set(id,{label:'Membre · '+id.slice(-4),end:Date.now()+120000});}
        }
        return {guild,channel:board.channel,actor,name:names.get(actor)?.label,tasks:decorate(w,tasks),
          version:w.version,lists:w.lists,theme:w.theme,title:w.title,
          owners:Object.fromEntries(owners.map(id=>[id,names.get(id)?.label||'Membre · '+id.slice(-4)]))};
      }
      if(!['create','edit','status','claim','configure'].includes(input.action)||!/^web-[a-f0-9]{32}$/.test(String(input.request)))fail(400,'Demande invalide.');
      if(locks.has(guild))fail(409,'Une modification est en cours. Actualise le tableau.');
      locks.add(guild);
      try{
        if(input.version!==undefined&&input.version!==w.version)fail(409,'Le tableau a changé. Ferme et actualise avant de réessayer.');
        if(input.action==='configure'){
          if(input.version===undefined)fail(400,'Version manquante.');
          configure(w,input);s.saveWorkspace(guild,w);return {ok:true};
        }
        let task,value;
        const lane=w.lists.find(l=>l.id===input.lane);
        if(input.lane!==undefined&&!lane)fail(409,'Liste introuvable.');
        const extra=input.tags!==undefined?details(input):null;
        if(input.action!=='create'){
          if(!Number.isSafeInteger(input.id)||!(task=s.get(guild,input.id)))fail(404,'Tâche introuvable.');
          if(task.updated!==input.updated)fail(409,'Cette tâche a changé sur Discord. Actualise le tableau avant de réessayer.');
        }
        if(['create','edit'].includes(input.action)){
          try{value=parseTaskForm(['title','description','priority','due'].map(custom_id=>({component:{custom_id,value:input[custom_id]}})));}
          catch{fail(422,'Vérifie le titre, la description, la priorité et la date.');}
        }else if(input.action==='status'){
          if(!['todo','doing','review','done'].includes(input.status))fail(422,'Colonne inconnue.');
          value=input.status;
        }else if(task.owner&&task.owner!==actor)fail(409,'Cette tâche est déjà attribuée.');
        const request=actor+':'+input.request;
        if(lane&&input.action==='status'&&lane.status!==value)fail(422,'Statut incompatible.');
        const previous=task&&decorate(w,[task])[0].lane;
        const sync=input.action!=='status'||task.status!==value;
        s.atomic(()=>{
          if(sync)task=input.action==='create'?s.create(guild,actor,value,request):s.change(guild,task.id,actor,input.action,value,request);
          if(lane&&lane.status!==task.status)task=s.change(guild,task.id,actor,'status',lane.status,request+':move');
          if(extra)Object.assign(w.cards[task.id]??={},extra);
          if(lane&&(previous!==lane.id||input.before!==undefined))place(w,task,lane,input.before,s.all(guild));
          if(extra||lane)s.saveWorkspace(guild,w);
        });
        if(!sync)return {ok:true};
        try{await publish(api,s,{guild_id:guild},board,task);}
        catch{return {warning:'Tâche enregistrée. Affichage Discord à actualiser avec /tache voir.'};}
        return {ok:true};
      }finally{locks.delete(guild);}
    }finally{session.busy=false;}
  }
  async function handle(req,res){
    res.setHeader('Cache-Control','no-store');
    res.setHeader('Content-Type','application/json; charset=utf-8');
    const send=(status,body)=>res.writeHead(status).end(JSON.stringify(body));
    if(req.headers.origin!==origin)return send(403,{});
    res.setHeader('Access-Control-Allow-Origin',origin);
    res.setHeader('Access-Control-Allow-Headers','Authorization, Content-Type');
    res.setHeader('Access-Control-Allow-Methods','POST, OPTIONS');
    if(req.method==='OPTIONS')return res.writeHead(204).end();
    if(req.method!=='POST'||!req.headers['content-type']?.startsWith('application/json'))return send(405,{});
    const key=/^Bearer ([a-f0-9]{64})$/.exec(req.headers.authorization||'')?.[1];
    if(!key)return send(401,{error:expired});
    let size=0;const chunks=[];
    for await(const part of req){size+=part.length;if(size>40000)return send(413,{});chunks.push(part);}
    let input;try{input=JSON.parse(Buffer.concat(chunks).toString());}catch{return send(400,{});}
    if(!input||typeof input!=='object')return send(400,{});
    try{return send(200,await execute(key,input));}
    catch(e){return send(e.http||503,{error:e.http?e.message:'Discord indisponible ou salon non privé. Réessaie dans un instant.'});}
  }
  return {issue,execute,handle};
}
