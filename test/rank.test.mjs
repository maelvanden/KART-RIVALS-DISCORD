import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { EventEmitter } from 'node:events';
import { Events } from 'discord.js';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { createRankStore, progress, threshold } from '../rank-store.mjs';
import { eligibleVoice, attachRankActivity } from '../rank-activity.mjs';
import { routeRank } from '../rank-command.mjs';
import { renderRankCard } from '../rank-card.mjs';
const guild='1570441175746347010', user='111111111111111111';
test('XP is durable, cooled down, capped daily and isolated per guild; tied XP share rank',()=>{
 const dir=mkdtempSync(join(tmpdir(),'kr-rank-'));let store;
 try {
  const path=join(dir,'rank.sqlite');store=createRankStore(path);
  const t=Date.UTC(2026,11,4,0,1);
  assert.equal(store.award(guild,user,'message',t),15);
  assert.equal(store.award(guild,user,'message',t+59999),0);
  assert.equal(store.award(guild,user,'message',t+60000),15);
  for(let i=2;i<100;i++)store.award(guild,user,'message',t+i*60000);
  for(let i=0;i<200;i++)store.award(guild,user,'voice',t+i*60000);
  const row=store.get(guild,user);assert.equal(row.xp,1500);assert.equal(row.messages,60);assert.equal(row.voice,120);
  assert.equal(store.get('other',user).xp,0);assert.equal(store.get(guild,'new').position,null);
  store.award(guild,'second','message',t);store.award(guild,'third','message',t);
  assert.equal(store.get(guild,'second').position,2);assert.equal(store.get(guild,'third').position,2);
  store.close();store=createRankStore(path);assert.equal(store.get(guild,user).xp,1500);
  assert.equal(store.award(guild,user,'message',t+86400000),15);
 } finally {store?.close();rmSync(dir,{recursive:true,force:true});}
 for(let level=0;level<100;level++) {
  assert.equal(progress(threshold(level)).level,level);
  assert.equal(progress(threshold(level+1)-1).level,level);
 }
});
const state=(id,extra={})=>({id,channelId:'vc',member:{user:{bot:false}},guild:{id:guild},...extra});
test('voice requires two eligible humans for a full minute and never backfills downtime',()=>{
 let now=100000;const awards=[];const client=new EventEmitter();let ready=true;
 const states=new Map([[user,state(user)]]);const g={id:guild,afkChannelId:'afk',voiceStates:{cache:states}};
 for(const s of states.values())s.guild=g;
 client.isReady=()=>ready;client.guilds={cache:new Map([[guild,g]])};
 const activity=attachRankActivity(client,{guildId:guild,store:{award:(...args)=>awards.push(args)},clock:()=>now});
 try {
  activity.tick();now+=120000;activity.tick();assert.equal(awards.length,0);
  states.set('second',state('second',{guild:g}));activity.tick();now+=59999;activity.tick();assert.equal(awards.length,0);
  now++;activity.tick();assert.equal(awards.length,2);
  states.get(user).selfMute=true;client.emit(Events.VoiceStateUpdate,null,states.get(user));now+=60000;activity.tick();assert.equal(awards.length,2);
  states.get(user).selfMute=false;activity.tick();ready=false;activity.tick();now+=600000;ready=true;activity.tick();assert.equal(awards.length,2);
  now+=60000;activity.tick();assert.equal(awards.length,4);
 }finally{activity.stop();}
 for(const field of ['selfMute','serverMute','selfDeaf','serverDeaf','suppress'])assert.equal(eligibleVoice(state(user,{[field]:true}),'afk'),false);
 assert.equal(eligibleVoice(state(user,{channelId:'afk'}),'afk'),false);
 assert.equal(eligibleVoice(state(user,{member:{user:{bot:true}}}),'afk'),false);
});
test('text filters bots, webhooks, tickets, excluded categories and other servers',()=>{
 const client=new EventEmitter();client.guilds={cache:new Map()};client.isReady=()=>true;
 const calls=[];const activity=attachRankActivity(client,{guildId:guild,env:{RANK_IGNORED_CHANNEL_IDS:'ignored'},store:{award:(...args)=>calls.push(args)}});
 try{
 const message={guildId:guild,channelId:'text',author:{id:user,bot:false},channel:{name:'general'}};
 for(const patch of [{guildId:'other'},{author:{bot:true}},{webhookId:'hook'},{system:true},{channelId:'ignored'},{channel:{name:'ticket-bug'}},{channel:{parentId:'ignored'}}]) client.emit(Events.MessageCreate,{...message,...patch});
 client.emit(Events.MessageCreate,message);assert.equal(calls.length,1);
 }finally{activity.stop();}
});
test('/rank binds to guild and signed user, defers and uploads a real image attachment',async()=>{
 const interaction={type:2,application_id:'333333333333333333',guild_id:guild,token:'token',member:{user:{id:user,username:'Maël'}},data:{name:'rank'}};
 const env={DISCORD_GUILD_ID:guild,DISCORD_APPLICATION_ID:interaction.application_id};
 let resolve;const uploaded=new Promise(r=>resolve=r);
 const response=routeRank(interaction,{env,store:()=>({get:(g,id)=>{assert.equal(g,guild);assert.equal(id,user);return {xp:15,level:0,position:1};}}),render:async()=>Buffer.from('png'),send:async(url,init)=>{resolve({url,init});return Response.json({});}});
 assert.equal((await response.json()).type,5);
 const {init}=await uploaded;assert.ok(init.body instanceof FormData);assert.equal(init.body.get('files[0]').type,'image/png');
 assert.deepEqual(JSON.parse(init.body.get('payload_json')).allowed_mentions,{parse:[]});
 assert.equal((await routeRank({...interaction,guild_id:'other'},{env}).json()).type,4);
 assert.equal(routeRank({...interaction,data:{name:'profil'}},{env}),null);
});
test('rank PNG includes avatar, neon brand, handles long names and renders all progress states',async()=>{
 const avatar=createCanvas(256,256);const c=avatar.getContext('2d');c.fillStyle='#ff0000';c.fillRect(0,0,256,256);
 for(const xp of [0,149,150,1500]) {
  const png=await renderRankCard({id:user,username:'Maël très long '.repeat(20)},{xp,...progress(xp),messages:12,voice:30,position:xp?2:null},{avatarBuffer:await avatar.encode('png')});
  const img=await loadImage(png);assert.equal(img.width,1200);assert.equal(img.height,480);
  const out=createCanvas(1200,480),ctx=out.getContext('2d');ctx.drawImage(img,0,0);assert.deepEqual([...ctx.getImageData(160,194,1,1).data],[255,0,0,255]);
 }
});
