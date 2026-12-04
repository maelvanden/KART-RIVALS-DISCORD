import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync,rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createCommunityStore } from '../community-store.mjs';
import { createTaskStore } from '../task-store.mjs';
import { createRankStore } from '../rank-store.mjs';
import { createCommunityRouter,installCommunity } from '../community.mjs';
import { createCommunityScheduler,weekSlot,weeklyPayload } from '../community-scheduler.mjs';
import { parseParisDate,parseCommunityForm,itemPayload } from '../community-ui.mjs';
import { privateTaskOverwrites } from '../tasks.mjs';
const guild='1570441175746347010',bot='1571154215567491124',staff='111111111111111111',actor='222222222222222222',channel='333333333333333333',track='00000000-0000-0000-0000-000000000001';
const env={DISCORD_GUILD_ID:guild,DISCORD_APPLICATION_ID:bot,DISCORD_BOT_TOKEN:'test'};
const config={outing:channel,suggestion:channel,challenge:channel};
const now=Date.parse('2026-12-04T10:00:00Z');
const form=values=>Object.entries(values).map(([custom_id,value])=>({type:18,component:{custom_id,value}}));
function stores(){const store=createCommunityStore(':memory:'),tasks=createTaskStore(':memory:'),ranks=createRankStore(':memory:');tasks.install(guild,channel,staff);store.setting(guild,'channels',config);return {store,tasks,ranks,close(){store.close();tasks.close();ranks.close();}};}
function mock(){const calls=[];let resolve;const done=new Promise(r=>resolve=r);return {calls,done,api:{async get(path){calls.push(['GET',path]);return {id:channel,guild_id:guild,type:0,permission_overwrites:privateTaskOverwrites(guild,staff,bot)};},async post(path,opts){calls.push(['POST',path,opts]);return {id:'555555555555555555'};},async patch(path,opts){calls.push(['PATCH',path,opts]);if(path.includes('/webhooks/'))resolve(opts.body);return {};}}};}
const input=(extra={})=>({id:'444444444444444444',type:2,application_id:bot,guild_id:guild,channel_id:channel,token:'token',member:{user:{id:actor},roles:[],permissions:'0'},data:{name:'sortie',options:[{name:'creer'}]},...extra});
test('Paris dates handle DST and reject invalid, nonexistent or ambiguous times',()=>{
 assert.equal(parseParisDate('2026-12-20 14:30'),'2026-12-20T13:30:00.000Z');assert.equal(parseParisDate('2026-07-20 14:30'),'2026-07-20T12:30:00.000Z');
 for(const value of ['2026-02-31 12:00','2026-03-29 02:30','2026-10-25 02:30','demain'])assert.throws(()=>parseParisDate(value));
 const d=parseCommunityForm('outing',form({title:'Sortie',details:'Détails',track:'Inwall',date:'2026-12-20 14:30',capacity:'12'}),now);assert.equal(d.capacity,12);
 assert.throws(()=>parseCommunityForm('outing',form({title:'Sortie',details:'Détails',track:'Inwall',date:'2026-12-20 14:30',capacity:'-1'}),now));
});
test('votes toggle, remain unique and respect outing capacity; data survives reopen',()=>{
 const dir=mkdtempSync(join(tmpdir(),'kr-community-'));let s;try{
 const path=join(dir,'community.sqlite');s=createCommunityStore(path);const idea=s.create(guild,'suggestion',actor,{title:'Idée',details:'Détails'},'review','one',now);
 assert.equal(s.vote(guild,idea.id,actor,'up'),'up');s.vote(guild,idea.id,actor,'down');assert.deepEqual(s.votes(idea.id).map(r=>[r.choice,r.total]),[['down',1]]);s.vote(guild,idea.id,actor,'down');assert.equal(s.votes(idea.id).length,0);
 const outing=s.create(guild,'outing',actor,{title:'Sortie',details:'Infos',track:'Inwall',starts:'2030-01-01T10:00:00Z',capacity:1},'open','two',now);s.vote(guild,outing.id,actor,'yes');assert.throws(()=>s.vote(guild,outing.id,'other','yes'),/places/);s.vote(guild,outing.id,actor,'yes');assert.equal(s.vote(guild,outing.id,'other','yes'),'yes');
 assert.throws(()=>s.vote('other',outing.id,actor,'yes'),/fermée/);
 s.close();s=createCommunityStore(path);assert.equal(s.get(guild,outing.id).data.capacity,1);assert.equal(s.votes(outing.id)[0].total,1);
 }finally{s?.close();rmSync(dir,{recursive:true,force:true});}
});
test('creation replay is idempotent and new proposals are rate limited',()=>{
 const s=createCommunityStore(':memory:');try{const a=s.create(guild,'suggestion',actor,{title:'A'},'review','a',now);assert.equal(s.create(guild,'suggestion',actor,{title:'B'},'review','a',now).id,a.id);assert.throws(()=>s.create(guild,'suggestion',actor,{title:'B'},'review','b',now+1),/cinq minutes/);}finally{s.close();}
});
test('notification jobs are deduplicated and retain retry state',()=>{
 const s=createCommunityStore(':memory:');try{assert.equal(s.enqueue('a',guild,channel,{content:'x'},{expires:now+86400000}),1);assert.equal(s.enqueue('a',guild,channel,{content:'y'}),0);assert.equal(s.jobs(now).length,1);s.fail('a',now);assert.equal(s.jobs(now+1).length,0);assert.equal(s.jobs(now+300000).length,1);s.sent('a');assert.equal(s.jobs(now+300000).length,0);}finally{s.close();}
});
test('watch subscriptions limit five circuits and can all be disabled',()=>{
 const s=createCommunityStore(':memory:');try{for(let n=0;n<5;n++)s.watch(guild,actor,String(n),{profile_id:'p'});assert.throws(()=>s.watch(guild,actor,'six',{}),/Cinq/);s.watch(guild,actor,'1',{});assert.equal(s.watches(guild,actor).length,5);s.unwatch(guild,actor);assert.equal(s.watches(guild,actor).length,0);}finally{s.close();}
});
test('community routing rejects foreign guilds and nonstaff moderation',async()=>{
 const st=stores(),m=mock(),route=createCommunityRouter({...st,env,rest:m.api});try{
 assert.equal((await (await route(input({guild_id:'other'}))).json()).type,4);assert.equal(m.calls.length,0);
 const idea=st.store.create(guild,'suggestion',actor,{title:'Idée',details:'Détails'},'review','idea',now);idea.channel=channel;idea.message='555555555555555555';st.store.save(idea);
 await route(input({type:3,message:{id:idea.message},data:{custom_id:'kr-community:moderate:'+idea.id}}));assert.match((await m.done).content,/staff/);assert.equal(st.store.get(guild,idea.id).status,'review');
 }finally{st.close();}
});
test('members can create outings through a modal and save a proposal',async()=>{
 const st=stores(),m=mock(),route=createCommunityRouter({...st,env,rest:m.api});try{
 assert.equal((await (await route(input())).json()).type,9);
 const response=await route(input({type:5,data:{custom_id:'kr-community:submit:suggestion',components:form({title:'Une idée',details:'Description'})}}));assert.equal((await response.json()).data.flags,64);assert.match((await m.done).content,/publiée/);assert.equal(st.store.list(guild,'suggestion').length,1);
 }finally{st.close();}
});
test('alert activation requires a linked public record and working DMs',async()=>{
 const st=stores(),m=mock(),route=createCommunityRouter({...st,env,rest:m.api,query:async()=>({unavailable:true})});try{
 await route(input({data:{name:'alerterecord',options:[{name:'activer',options:[{name:'circuit',value:track}]}]}}));assert.match((await m.done).content,/Lie ton compte/);assert.equal(st.store.watches(guild).length,0);assert.equal(m.calls.filter(([method])=>method==='POST').length,0);
 }finally{st.close();}
});
test('community installation reuses recorded salons and suppresses mention parsing',async()=>{
 const st=stores(),m=mock();try{
 st.store.setting(guild,'channels',{});let n=0;m.api.post=async(path,opts)=>{m.calls.push(['POST',path,opts]);return {id:String(555555555555555550n+BigInt(n++))};};
 m.api.get=async()=>({guild_id:guild,type:0});
 const first=await installCommunity(m.api,st.store,guild,st.tasks.board(guild),bot);const count=m.calls.length;await installCommunity(m.api,st.store,guild,st.tasks.board(guild),bot);assert.equal(m.calls.length,count);assert.ok(first.outingPanel);
 for(const [method,path,opts] of m.calls)if(path.endsWith('/messages'))assert.deepEqual(opts.body.allowed_mentions,{parse:[]});
 }finally{st.close();}
});
test('weekly slot uses Paris Monday 09:00 including DST, not the host timezone',()=>{
 assert.equal(weekSlot(Date.parse('2026-12-07T07:59:00Z')),'2026-11-30');assert.equal(weekSlot(Date.parse('2026-12-07T08:00:00Z')),'2026-12-07');assert.equal(weekSlot(Date.parse('2026-07-06T07:00:00Z')),'2026-07-06');
});
test('scheduler queues a single due reminder and outing reminder across repeated ticks',async()=>{
 const st=stores(),m=mock();try{
 const time=Date.now();const task=st.tasks.create(guild,actor,{title:'Travail',description:'Détails',priority:'normale',due:'2026-01-01'},'task');
 const item=st.store.create(guild,'outing',actor,{title:'Sortie',details:'Infos',track:'Inwall',starts:new Date(time+1800000).toISOString(),capacity:10},'open','outing');item.channel=channel;st.store.save(item);
 const scheduler=createCommunityScheduler({...st,env,rest:m.api,clock:()=>time});await scheduler.tick();await scheduler.tick();
 const sent=m.calls.filter(([method,path])=>method==='POST'&&path.endsWith('/messages'));assert.equal(sent.length,2);assert.ok(sent.every(c=>c[2].body.enforce_nonce));
 st.tasks.change(guild,task.id,actor,'status','done','done');await scheduler.tick();assert.equal(m.calls.filter(([method,path])=>method==='POST'&&path.endsWith('/messages')).length,2);
 }finally{st.close();}
});
test('scheduler does not send staff reminders into a public channel',async()=>{
 const st=stores(),m=mock();m.api.get=async()=>({id:channel,guild_id:guild,type:0,permission_overwrites:[]});try{
 st.tasks.create(guild,actor,{title:'Privé',description:'Secret staff',priority:'normale',due:'2026-01-01'},'task');await createCommunityScheduler({...st,env,rest:m.api}).tick();assert.equal(m.calls.filter(([method])=>method==='POST').length,0);
 }finally{st.close();}
});
test('rank alerts notify on a worse position only and stop after unlinking',async()=>{
 const st=stores(),m=mock();let time=Date.now(),unlinked=false;try{
 const record={track_name:'Inwall',lap_ms:34455,position:1};st.store.watch(guild,actor,track,{profile_id:'p',record});
 const scheduler=createCommunityScheduler({...st,env,rest:m.api,clock:()=>time,query:async()=>unlinked?{unavailable:true}:{profile_id:'p',record:{...record,position:2}}});await scheduler.tick();
 const posts=m.calls.filter(([method,path])=>method==='POST'&&path.endsWith('/messages'));assert.equal(posts.length,1);assert.match(posts[0][2].body.content,/#1/);assert.match(posts[0][2].body.content,/#2/);
 time+=300001;await scheduler.tick();assert.equal(m.calls.filter(([method,path])=>method==='POST'&&path.endsWith('/messages')).length,1);
 unlinked=true;time+=300001;await scheduler.tick();assert.equal(st.store.watches(guild).length,0);
 }finally{st.close();}
});
test('a relinked profile resets the baseline without notifying about the previous account',async()=>{
 const st=stores(),m=mock();try{
 st.store.watch(guild,actor,track,{profile_id:'old',record:{track_name:'Inwall',lap_ms:34455,position:1}});
 await createCommunityScheduler({...st,env,rest:m.api,query:async()=>({profile_id:'new',record:{track_name:'Inwall',lap_ms:34455,position:50}})}).tick();assert.equal(m.calls.filter(([method])=>method==='POST').length,0);assert.equal(st.store.watches(guild)[0].baseline.profile_id,'new');
 }finally{st.close();}
});
test('closed challenge publishes its real period leaderboard once',async()=>{
 const st=stores(),m=mock();try{
 const time=Date.now(),item=st.store.create(guild,'challenge',actor,{title:'Défi',track,trackName:'Inwall',starts:new Date(time-7*86400000).toISOString(),ends:new Date(time-1000).toISOString()},'open','challenge');item.channel=channel;item.message='555555555555555555';st.store.save(item);
 const scheduler=createCommunityScheduler({...st,env,rest:m.api,clock:()=>time,query:async params=>{assert.equal(params.action,'defi');return {laps:[{position:1,username:'Maël',lap_ms:34455}]};}});await scheduler.tick();await scheduler.tick();assert.equal(st.store.get(guild,item.id).status,'closed');const finals=m.calls.filter(([method,path])=>method==='POST'&&path.endsWith('/messages'));assert.equal(finals.length,1);assert.match(finals[0][2].body.embeds[0].description,/Maël/);
 }finally{st.close();}
});
test('weekly report is queued once and measures rewarded activity since activation',async()=>{
 const st=stores(),m=mock();try{
 const before=Date.parse('2026-12-04T10:00:00Z'),time=Date.parse('2026-12-07T08:00:00Z');st.store.setting(guild,'weeklyBaseline',{at:before,totals:{messages:0,voice:0,xp:0,members:0}});st.ranks.award(guild,actor,'message',before);st.store.arrival(guild,actor,before+1000);
 const report=weeklyPayload(st.store,st.tasks,st.ranks,guild,time);assert.equal(report.embeds[0].fields[0].value,'1');assert.equal(report.embeds[0].fields[1].value,'1');
 const scheduler=createCommunityScheduler({...st,env,rest:m.api,clock:()=>time});await scheduler.tick();await scheduler.tick();assert.equal(m.calls.filter(([method,path])=>method==='POST'&&path.endsWith('/messages')).length,1);
 }finally{st.close();}
});
test('long proposal text stays inside Discord embed bounds and escapes mentions',()=>{
 const s=createCommunityStore(':memory:');try{const item=s.create(guild,'suggestion',actor,{title:'*'.repeat(100),details:'*'.repeat(1500)},'review','long');const body=itemPayload(item,s);assert.ok(body.embeds[0].title.length<=256);assert.ok(body.embeds[0].description.length<=4096);assert.deepEqual(body.allowed_mentions,{parse:[]});}finally{s.close();}
});
