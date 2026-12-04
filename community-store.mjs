import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname,join } from 'node:path';
import { defaultRankPath } from './rank-store.mjs';
export const communityPath=()=>process.env.COMMUNITY_DB_PATH||join(dirname(defaultRankPath()),'community.sqlite');
export function createCommunityStore(path=communityPath()){
 if(path!==':memory:')mkdirSync(dirname(path),{recursive:true});
 const db=new DatabaseSync(path);db.exec(`PRAGMA journal_mode=WAL;PRAGMA busy_timeout=5000;
 CREATE TABLE IF NOT EXISTS community_settings(guild TEXT,key TEXT,value TEXT NOT NULL,PRIMARY KEY(guild,key));
 CREATE TABLE IF NOT EXISTS community_items(id INTEGER PRIMARY KEY AUTOINCREMENT,guild TEXT NOT NULL,kind TEXT NOT NULL,creator TEXT NOT NULL,data TEXT NOT NULL,status TEXT NOT NULL,channel TEXT,message TEXT,thread TEXT,created INTEGER NOT NULL,request TEXT UNIQUE NOT NULL);
 CREATE INDEX IF NOT EXISTS community_kind ON community_items(guild,kind,id);
 CREATE TABLE IF NOT EXISTS community_votes(item INTEGER,user TEXT,choice TEXT NOT NULL,PRIMARY KEY(item,user));
 CREATE TABLE IF NOT EXISTS community_watch(guild TEXT,user TEXT,track TEXT,baseline TEXT NOT NULL,enabled INTEGER NOT NULL DEFAULT 1,checked INTEGER NOT NULL DEFAULT 0,PRIMARY KEY(guild,user,track));
 CREATE TABLE IF NOT EXISTS community_jobs(key TEXT PRIMARY KEY,guild TEXT NOT NULL,target TEXT NOT NULL,dm INTEGER NOT NULL DEFAULT 0,body TEXT NOT NULL,state TEXT NOT NULL DEFAULT 'pending',attempts INTEGER NOT NULL DEFAULT 0,next INTEGER NOT NULL DEFAULT 0,expires INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS community_arrivals(guild TEXT,user TEXT,joined INTEGER,PRIMARY KEY(guild,user,joined));`);
 const decode=r=>r?{...r,data:JSON.parse(r.data)}:null;
 const get=(guild,id)=>decode(db.prepare('SELECT * FROM community_items WHERE guild=? AND id=?').get(guild,id));
 return {
  setting(guild,key,value){if(value!==undefined)db.prepare('INSERT INTO community_settings VALUES(?,?,?) ON CONFLICT(guild,key) DO UPDATE SET value=excluded.value').run(guild,key,JSON.stringify(value));const r=db.prepare('SELECT value FROM community_settings WHERE guild=? AND key=?').get(guild,key);return r?JSON.parse(r.value):null;},
  create(guild,kind,creator,data,status,request,now=Date.now()){
   const old=db.prepare('SELECT * FROM community_items WHERE guild=? AND request=?').get(guild,request);if(old)return decode(old);
   const recent=db.prepare('SELECT created FROM community_items WHERE guild=? AND kind=? AND creator=? ORDER BY id DESC LIMIT 1').get(guild,kind,creator);
   if(recent&&now-recent.created<300000)throw Error('Attends cinq minutes avant de publier une nouvelle proposition.');
   const r=db.prepare('INSERT INTO community_items(guild,kind,creator,data,status,created,request) VALUES(?,?,?,?,?,?,?)').run(guild,kind,creator,JSON.stringify(data),status,now,request);return get(guild,r.lastInsertRowid);
  },get,
  list(guild,kind,offset=0){return db.prepare('SELECT * FROM community_items WHERE guild=? AND kind=? ORDER BY id DESC LIMIT 10 OFFSET ?').all(guild,kind,offset).map(decode);},
  active(guild,kind){return db.prepare("SELECT * FROM community_items WHERE guild=? AND kind=? AND status NOT IN ('cancelled','closed') ORDER BY id LIMIT 200").all(guild,kind).map(decode);},
  save(item){db.prepare('UPDATE community_items SET data=?,status=?,channel=?,message=?,thread=? WHERE guild=? AND id=?').run(JSON.stringify(item.data),item.status,item.channel||null,item.message||null,item.thread||null,item.guild,item.id);},
  votes(id){return db.prepare('SELECT choice,COUNT(*) AS total FROM community_votes WHERE item=? GROUP BY choice').all(id);},
  voters(id){return db.prepare('SELECT user,choice FROM community_votes WHERE item=? ORDER BY user LIMIT 50').all(id);},
  vote(guild,id,user,choice){
   db.exec('BEGIN IMMEDIATE');try{
    const item=get(guild,id);if(!item||['cancelled','closed'].includes(item.status))throw Error('Cette proposition est fermée.');
    const allowed=item.kind==='outing'?['yes','maybe','no']:item.kind==='suggestion'?['up','down']:[];
    if(!allowed.includes(choice))throw Error('Choix invalide.');
    const old=db.prepare('SELECT choice FROM community_votes WHERE item=? AND user=?').get(id,user);
    if(item.kind==='outing'&&Date.parse(item.data.starts)<=Date.now())throw Error('Les inscriptions sont terminées.');
    if(item.kind==='outing'&&choice==='yes'&&old?.choice!=='yes'&&item.data.capacity>0){const count=db.prepare("SELECT COUNT(*) AS n FROM community_votes WHERE item=? AND choice='yes'").get(id).n;if(count>=item.data.capacity)throw Error('Toutes les places sont prises. Choisis Peut-être.');}
    if(old?.choice===choice)db.prepare('DELETE FROM community_votes WHERE item=? AND user=?').run(id,user);
    else db.prepare('INSERT INTO community_votes VALUES(?,?,?) ON CONFLICT(item,user) DO UPDATE SET choice=excluded.choice').run(id,user,choice);
    db.exec('COMMIT');return old?.choice===choice?'removed':choice;
   }catch(e){db.exec('ROLLBACK');throw e;}
  },
  watch(guild,user,track,baseline){const current=db.prepare('SELECT COUNT(*) AS n FROM community_watch WHERE guild=? AND user=? AND enabled=1').get(guild,user).n;const existing=db.prepare('SELECT * FROM community_watch WHERE guild=? AND user=? AND track=?').get(guild,user,track);if(current>=5&&!existing?.enabled)throw Error('Cinq circuits suivis maximum.');db.prepare('INSERT INTO community_watch(guild,user,track,baseline) VALUES(?,?,?,?) ON CONFLICT(guild,user,track) DO UPDATE SET baseline=excluded.baseline,enabled=1').run(guild,user,track,JSON.stringify(baseline));},
  unwatch(guild,user,track){return db.prepare('UPDATE community_watch SET enabled=0 WHERE guild=? AND user=?'+(track?' AND track=?':'')).run(...[guild,user,...(track?[track]:[])]).changes;},
  watches(guild,user){return db.prepare('SELECT * FROM community_watch WHERE guild=? AND enabled=1'+(user?' AND user=?':'')+' ORDER BY checked,user,track LIMIT 1000').all(...[guild,...(user?[user]:[])]).map(r=>({...r,baseline:JSON.parse(r.baseline)}));},
  checked(watch,baseline,now){db.prepare('UPDATE community_watch SET baseline=?,checked=? WHERE guild=? AND user=? AND track=?').run(JSON.stringify(baseline),now,watch.guild,watch.user,watch.track);},
  enqueue(key,guild,target,body,{dm=false,expires=Date.now()+86400000}={}){return db.prepare('INSERT OR IGNORE INTO community_jobs(key,guild,target,body,dm,expires) VALUES(?,?,?,?,?,?)').run(key,guild,target,JSON.stringify(body),dm?1:0,expires).changes;},
  jobs(now){return db.prepare("SELECT * FROM community_jobs WHERE state='pending' AND next<=? AND expires>? ORDER BY rowid LIMIT 20").all(now,now).map(r=>({...r,body:JSON.parse(r.body)}));},
  sent(key){db.prepare("UPDATE community_jobs SET state='sent' WHERE key=?").run(key);},
  fail(key,now,permanent=false){db.prepare("UPDATE community_jobs SET attempts=attempts+1,next=?,state=CASE WHEN ? OR attempts>=4 THEN 'failed' ELSE 'pending' END WHERE key=?").run(now+300000,permanent?1:0,key);},
  arrival(guild,user,joined){db.prepare('INSERT OR IGNORE INTO community_arrivals VALUES(?,?,?)').run(guild,user,joined);},
  arrivals(guild,since){return db.prepare('SELECT COUNT(*) AS n FROM community_arrivals WHERE guild=? AND joined>=?').get(guild,since).n;},
  countSince(guild,kind,since){return db.prepare('SELECT COUNT(*) AS n FROM community_items WHERE guild=? AND kind=? AND created>=?').get(guild,kind,since).n;},
  close(){db.close();}
 };
}
let instance;export const communityStore=()=>instance??=createCommunityStore();
