import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync,rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { PermissionFlagsBits as P } from 'discord.js';
import { createTaskStore } from '../task-store.mjs';
import { createTaskRouter,privateTaskOverwrites,safeTaskChannel,parseTaskForm,taskPayload,boardPayload } from '../tasks.mjs';
const guild='1570441175746347010',bot='1571154215567491124',role='111111111111111111',channel='222222222222222222',actor='333333333333333333';
const env={DISCORD_GUILD_ID:guild,DISCORD_APPLICATION_ID:bot,DISCORD_BOT_TOKEN:'test'};
const values={title:'Améliorer le profil',description:'Détails du travail',priority:'haute',due:'2026-12-20'};
const input=(extra={})=>({id:'444444444444444444',type:2,application_id:bot,guild_id:guild,channel_id:channel,token:'token',member:{user:{id:actor},permissions:'0',roles:[role]},data:{name:'taches',options:[{name:'tableau',type:1}]},...extra});
function setup(){const s=createTaskStore(':memory:');s.install(guild,channel,role);return s;}
function mockAPI(overrides={}){
 const calls=[];let finish;const done=new Promise(r=>finish=r);
 const api={
  async get(path){calls.push(['GET',path]);if(overrides.get)return overrides.get(path);if(path.includes('/channels/'))return {id:channel,guild_id:guild,type:0,permission_overwrites:privateTaskOverwrites(guild,role,bot)};return [{id:role,managed:false,permissions:'0'}];},
  async post(path,options){calls.push(['POST',path,options]);if(overrides.post)return overrides.post(path,options);return {id:path.endsWith('/threads')?'666666666666666666':'555555555555555555'};},
  async patch(path,options){calls.push(['PATCH',path,options]);if(path.includes('/webhooks/'))finish(options.body);return {};},
 };
 return {api,calls,done};
}
test('task storage survives reopening, separates guilds and deduplicates creates/actions',()=>{
 const dir=mkdtempSync(join(tmpdir(),'kr-tasks-'));let s;
 try{
  const path=join(dir,'tasks.sqlite');s=createTaskStore(path);s.install(guild,channel,role);
  const t=s.create(guild,actor,values,'request');assert.equal(s.create(guild,actor,values,'request').id,t.id);
  assert.equal(s.get('other',t.id),undefined);assert.equal(s.list(guild,'todo').length,1);
  s.change(guild,t.id,actor,'claim',null,'claim');assert.throws(()=>s.change(guild,t.id,'another','claim',null,'claim2'),/responsable/);
  s.change(guild,t.id,actor,'status','done','status');s.change(guild,t.id,actor,'status','todo','status');assert.equal(s.get(guild,t.id).status,'done');
  assert.throws(()=>s.change(guild,t.id,actor,'status','invalid','bad'),/invalide/);assert.equal(s.get(guild,t.id).status,'done');
  s.close();s=createTaskStore(path);assert.equal(s.board(guild).role,role);assert.equal(s.get(guild,t.id).owner,actor);assert.equal(s.counts(guild)[0].total,1);
 }finally{s?.close();rmSync(dir,{recursive:true,force:true});}
});
test('form validates real dates and payloads escape formatting and suppress pings',()=>{
 const form=Object.entries(values).map(([custom_id,value])=>({type:18,component:{custom_id,value}}));assert.deepEqual(parseTaskForm(form),values);
 assert.throws(()=>parseTaskForm(form.map(r=>r.component.custom_id==='due'?{component:{custom_id:'due',value:'2026-02-31'}}:r)),/Échéance/);
 assert.throws(()=>parseTaskForm([]),/Titre/);
 const s=setup();try{
 for(let n=0;n<10;n++)s.create(guild,actor,{...values,title:'*'.repeat(100)},String(n));
 for(const body of [taskPayload({...s.get(guild,1),owner:actor},guild,channel),boardPayload(s,guild,channel)]){
 assert.deepEqual(body.allowed_mentions,{parse:[]});for(const e of body.embeds){assert.ok(e.title.length<=256);assert.ok(e.description.length<=4096);for(const f of e.fields||[])assert.ok(f.value.length<=1024);}
 }
 assert.match(taskPayload(s.get(guild,1),guild,channel).embeds[0].title,/\\\*/);
 }finally{s.close();}
});
test('private channel checks reject public or extra viewers',()=>{
 const board={channel,role};const c={id:channel,guild_id:guild,type:0,permission_overwrites:privateTaskOverwrites(guild,role,bot)};
 assert.equal(safeTaskChannel(c,board,guild,bot),true);
 assert.equal(safeTaskChannel({...c,permission_overwrites:[]},board,guild,bot),false);
 assert.equal(safeTaskChannel({...c,permission_overwrites:[...c.permission_overwrites,{id:actor,allow:String(P.ViewChannel)}]},board,guild,bot),false);
 assert.equal(safeTaskChannel({...c,guild_id:'other'},board,guild,bot),false);
});
test('router rejects nonstaff, other guilds/channels and nonadmin installation without writes',async()=>{
 const s=setup(),m=mockAPI();const route=createTaskRouter({env,store:s,rest:m.api});try{
 for(const i of [input({member:{user:{id:actor},roles:[]}}),input({guild_id:'other'}),input({channel_id:'other'}),input({data:{name:'taches',options:[{name:'installer',options:[{name:'staff',value:role}]}]}})]){
  assert.equal((await route(i).json()).type,4);
 }
 assert.equal(m.calls.length,0);assert.equal(route(input({data:{name:'profil'}})),null);
 const modal=await route(input({data:{name:'tache',options:[{name:'creer'}]}})).json();assert.equal(modal.type,9);assert.equal(modal.data.components.length,4);
 }finally{s.close();}
});
test('staff creates a task, thread and board via deferred private response',async()=>{
 const s=setup(),m=mockAPI(),route=createTaskRouter({env,store:s,rest:m.api});try{
 const response=route(input({type:5,data:{custom_id:'kr-task:submit',components:Object.entries(values).map(([custom_id,value])=>({type:18,component:{custom_id,value}}))}}));
 assert.deepEqual(await response.json(),{type:5,data:{flags:64}});
 const body=await m.done;assert.match(body.content,/Tâche #1 enregistrée/);assert.equal(s.get(guild,1).thread,'666666666666666666');
 for(const [method,path,opts] of m.calls)if(opts?.body?.embeds)assert.deepEqual(opts.body.allowed_mentions,{parse:[]});
 assert.ok(m.calls.some(([method,path])=>method==='POST'&&path.endsWith('/threads')));
 }finally{s.close();}
});
test('making the channel public stops staff operations before task data is sent',async()=>{
 const s=setup(),m=mockAPI({get:()=>({id:channel,guild_id:guild,type:0,permission_overwrites:[]})}),route=createTaskRouter({env,store:s,rest:m.api,log:{error(){}}});try{
 route(input());await m.done;
 assert.equal(m.calls.filter(([method])=>method==='POST').length,0);
 const response=m.calls.find(([method,path])=>method==='PATCH'&&path.includes('/webhooks/'))[2].body;assert.equal(response.embeds,undefined);
 }finally{s.close();}
});
test('buttons must belong to saved card; reassignment cannot target a nonstaff member',async()=>{
 for(const mode of ['button','assign']){
 const s=setup();const task=s.create(guild,actor,values,'new');s.published(guild,task.id,'555555555555555555');
 const m=mockAPI({get:path=>path.includes('/members/')?{roles:[],user:{bot:false}}:path.includes('/roles')?[{id:role,permissions:'0'}]:{id:channel,guild_id:guild,type:0,permission_overwrites:privateTaskOverwrites(guild,role,bot)}});
 const route=createTaskRouter({env,store:s,rest:m.api});try{
 route(mode==='button'?input({type:3,message:{id:'wrong'},data:{custom_id:'kr-task:done:'+task.id}}):input({data:{name:'tache',options:[{name:'assigner',options:[{name:'numero',value:task.id},{name:'membre',value:actor}]}]}}));
 const body=await m.done;assert.match(body.content,mode==='button'?/bouton/:/staff/);assert.equal(s.get(guild,task.id).status,'todo');assert.equal(s.get(guild,task.id).owner,null);
 }finally{s.close();}
 }
});
test('administrator installation creates only a new private channel and stores the role',async()=>{
 const s=createTaskStore(':memory:');const m=mockAPI({get:path=>path.endsWith('/roles')?[{id:role,managed:false}]:{id:channel,guild_id:guild,type:0,permission_overwrites:privateTaskOverwrites(guild,role,bot)},post:(path,opts)=>({id:path.endsWith('/channels')?channel:'555555555555555555'})});
 const route=createTaskRouter({env,store:s,rest:m.api});try{
 route(input({member:{user:{id:actor},permissions:String(P.Administrator),roles:[]},data:{name:'taches',options:[{name:'installer',options:[{name:'staff',value:role}]}]}}));
 assert.match((await m.done).content,/Tableau privé créé/);assert.equal(s.board(guild).role,role);
 const create=m.calls.find(([method,path])=>method==='POST'&&path.endsWith('/channels'));assert.deepEqual(create[2].body.permission_overwrites,privateTaskOverwrites(guild,role,bot));
 }finally{s.close();}
});
test('claim and status buttons persist changes and refresh the saved card',async()=>{
 const s=setup();const task=s.create(guild,actor,values,'new');const message='555555555555555555';s.published(guild,task.id,message,'666666666666666666');
 try{
 for(const action of ['claim','doing','review','done','todo']){
 const m=mockAPI(),route=createTaskRouter({env,store:s,rest:m.api});
 route(input({id:'44444444444444444'+(action==='claim'?1:['doing','review','done','todo'].indexOf(action)+2),type:3,message:{id:message},data:{custom_id:'kr-task:'+action+':'+task.id}}));
 await m.done;assert.equal(s.get(guild,task.id).owner,actor);assert.equal(s.get(guild,task.id).status,action==='claim'?'todo':action);
 assert.ok(m.calls.some(([method,path])=>method==='PATCH'&&path.endsWith('/messages/'+message)));
 }
 }finally{s.close();}
});
test('opening a task reads saved details without relying on a Discord message link',async()=>{
 const s=setup();const task=s.create(guild,actor,values,'open');s.published(guild,task.id,'555555555555555555','666666666666666666');
 const m=mockAPI(),route=createTaskRouter({env,store:s,rest:m.api});try{
 const result=route(input({type:3,data:{custom_id:'kr-task:open',values:[String(task.id)]}}));assert.equal((await result.json()).data.flags,64);
 const body=await m.done;assert.match(body.embeds[0].title,/#1/);assert.equal(body.embeds[0].description,values.description);
 assert.equal(body.components[0].components[0].custom_id,'kr-task:detail:claim:1');
 assert.equal(m.calls.filter(([method])=>method==='POST').length,0);
 }finally{s.close();}
});
test('list and board expose a working selection menu instead of jump links',async()=>{
 const s=setup();s.create(guild,actor,values,'list');const m=mockAPI(),route=createTaskRouter({env,store:s,rest:m.api});try{
 route(input({type:3,data:{custom_id:'kr-task:list:todo:0'}}));const body=await m.done;
 assert.doesNotMatch(body.embeds[0].description,/https:|\[Ouvrir\]/);
 assert.equal(body.components[0].components[0].custom_id,'kr-task:open');assert.equal(body.components[0].components[0].options[0].value,'1');
 const board=boardPayload(s,guild,channel);assert.ok(board.components.some(r=>r.components[0].custom_id==='kr-task:open'));
 }finally{s.close();}
});
test('detail actions require a private bot card and still update the original saved task',async()=>{
 for(const valid of [false,true]){
 const s=setup();const task=s.create(guild,actor,values,'detail');s.published(guild,task.id,'555555555555555555','666666666666666666');
 const m=mockAPI(),route=createTaskRouter({env,store:s,rest:m.api});try{
 route(input({type:3,message:{id:'777777777777777777',author:{id:valid?bot:actor},flags:64},data:{custom_id:'kr-task:detail:doing:1'}}));const body=await m.done;
 assert.equal(s.get(guild,task.id).status,valid?'doing':'todo');
 if(valid){assert.equal(body.embeds[0].fields[0].value,'🔨 En cours');assert.ok(m.calls.some(([method,path])=>method==='PATCH'&&path.endsWith('/messages/555555555555555555')));}else assert.match(body.content,/bouton/);
 }finally{s.close();}
 }
});
test('a deleted Discord task message is recreated without losing its task or owner',async()=>{
 const s=setup();const task=s.create(guild,actor,values,'deleted');s.published(guild,task.id,'555555555555555555','666666666666666666');s.change(guild,task.id,actor,'claim',null,'owner');
 const m=mockAPI();const originalPatch=m.api.patch;m.api.patch=async(path,opts)=>{if(path.endsWith('/messages/555555555555555555'))throw Object.assign(new Error('Unknown Message'),{code:10008});return originalPatch(path,opts);};
 m.api.post=async(path,opts)=>{m.calls.push(['POST',path,opts]);return {id:'888888888888888888'};};
 const route=createTaskRouter({env,store:s,rest:m.api});try{
 route(input({data:{name:'tache',options:[{name:'voir',options:[{name:'numero',value:task.id}]}]}}));const body=await m.done;
 assert.equal(s.get(guild,task.id).message,'888888888888888888');assert.equal(s.get(guild,task.id).owner,actor);assert.equal(s.get(guild,task.id).description,values.description);assert.match(body.embeds[0].title,/#1/);
 }finally{s.close();}
});
test('staff can edit task details and read its history without changing ownership or status',async()=>{
 const s=setup();const task=s.create(guild,actor,values,'editable');s.published(guild,task.id,'555555555555555555','666666666666666666');s.change(guild,task.id,actor,'claim',null,'owner');
 const m=mockAPI(),route=createTaskRouter({env,store:s,rest:m.api});try{
 const modal=await route(input({data:{name:'tache',options:[{name:'modifier',options:[{name:'numero',value:task.id}]}]}})).json();assert.equal(modal.type,9);assert.equal(modal.data.components[0].component.value,values.title);
 route(input({type:5,data:{custom_id:'kr-task:update:'+task.id,components:Object.entries({...values,title:'Titre modifié'}).map(([custom_id,value])=>({type:18,component:{custom_id,value}}))}}));await m.done;
 const saved=s.get(guild,task.id);assert.equal(saved.title,'Titre modifié');assert.equal(saved.owner,actor);assert.equal(saved.status,'todo');assert.ok(s.history(guild,task.id).some(e=>e.action==='edit:détails'));
 }finally{s.close();}
});
