import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { defaultRankPath } from './rank-store.mjs';
export const taskPath = () => process.env.TASK_DB_PATH || join(dirname(defaultRankPath()), 'tasks.sqlite');
export function createTaskStore(path = taskPath()) {
  if(path!==':memory:') mkdirSync(dirname(path),{recursive:true});
  const db=new DatabaseSync(path);
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS web_boards(guild TEXT PRIMARY KEY, body TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS task_boards(guild TEXT PRIMARY KEY,channel TEXT NOT NULL,role TEXT NOT NULL,panel TEXT);
    CREATE TABLE IF NOT EXISTS tasks(id INTEGER PRIMARY KEY AUTOINCREMENT,guild TEXT NOT NULL,title TEXT NOT NULL,description TEXT NOT NULL,priority TEXT NOT NULL,due TEXT,status TEXT NOT NULL DEFAULT 'todo',owner TEXT,creator TEXT NOT NULL,message TEXT,thread TEXT,created TEXT NOT NULL,updated TEXT NOT NULL,request TEXT UNIQUE NOT NULL);
    CREATE INDEX IF NOT EXISTS task_guild ON tasks(guild,status,id);
    CREATE TABLE IF NOT EXISTS task_events(id INTEGER PRIMARY KEY,guild TEXT NOT NULL,task INTEGER NOT NULL,actor TEXT NOT NULL,action TEXT NOT NULL,at TEXT NOT NULL,request TEXT UNIQUE NOT NULL);`);
  const get=(guild,id)=>db.prepare('SELECT * FROM tasks WHERE guild=? AND id=?').get(guild,id);
  return {
    workspace(guild){return JSON.parse(db.prepare('SELECT body FROM web_boards WHERE guild=?').get(guild)?.body||'null');},
    saveWorkspace(guild,w){w.version++;db.prepare('INSERT OR REPLACE INTO web_boards VALUES(?,?)').run(guild,JSON.stringify(w));},
    atomic(fn){
      db.exec('BEGIN IMMEDIATE');
      try{const result=fn();db.exec('COMMIT');return result;}catch(e){db.exec('ROLLBACK');throw e;}
    },
    board:guild=>db.prepare('SELECT * FROM task_boards WHERE guild=?').get(guild),
    install(guild,channel,role){db.prepare('INSERT INTO task_boards(guild,channel,role) VALUES(?,?,?)').run(guild,channel,role);},
    panel(guild,id){db.prepare('UPDATE task_boards SET panel=? WHERE guild=?').run(id,guild);},
    get,
    all(guild){return db.prepare("SELECT * FROM tasks WHERE guild=? ORDER BY id DESC").all(guild);},
    list(guild,status,offset=0){return db.prepare('SELECT * FROM tasks WHERE guild=? AND status=? ORDER BY id DESC LIMIT 10 OFFSET ?').all(guild,status,offset);},
    counts(guild){return db.prepare('SELECT status,COUNT(*) AS total FROM tasks WHERE guild=? GROUP BY status').all(guild);},
    create(guild,actor,values,request){
      const existing=db.prepare('SELECT * FROM tasks WHERE request=? AND guild=?').get(request,guild);if(existing)return existing;
      const now=new Date().toISOString();
      const result=db.prepare('INSERT INTO tasks(guild,title,description,priority,due,creator,created,updated,request) VALUES(?,?,?,?,?,?,?,?,?)').run(guild,values.title,values.description,values.priority,values.due||null,actor,now,now,request);
      return get(guild,result.lastInsertRowid);
    },
    published(guild,id,message,thread=null){db.prepare('UPDATE tasks SET message=?,thread=COALESCE(?,thread) WHERE guild=? AND id=?').run(message,thread,guild,id);},
    change(guild,id,actor,action,value,request){
      db.exec('SAVEPOINT task_change');
      try{
        let task=get(guild,id);if(!task)throw new Error('Tâche introuvable.');
        if(!db.prepare('SELECT 1 FROM task_events WHERE request=?').get(request)){
          if(action==='claim' && task.owner && task.owner!==actor)throw new Error('Cette tâche a déjà un responsable. Utilise /tache assigner pour réattribuer.');
          const now=new Date().toISOString();
          if(action==='status'){
            if(!['todo','doing','review','done'].includes(value))throw new Error('Statut invalide.');
            db.prepare('UPDATE tasks SET status=?,updated=? WHERE guild=? AND id=?').run(value,now,guild,id);
          } else if(action==='edit'){
            db.prepare('UPDATE tasks SET title=?,description=?,priority=?,due=?,updated=? WHERE guild=? AND id=?').run(value.title,value.description,value.priority,value.due||null,now,guild,id);
          } else if(['claim','owner'].includes(action)) db.prepare('UPDATE tasks SET owner=?,updated=? WHERE guild=? AND id=?').run(action==='claim'?actor:value,now,guild,id);
          else throw new Error('Action invalide.');
          db.prepare('INSERT INTO task_events(guild,task,actor,action,at,request) VALUES(?,?,?,?,?,?)').run(guild,id,actor,action+':'+(action==='edit'?'détails':(value||'')),now,request);
        }
        db.exec('RELEASE task_change');return get(guild,id);
      }catch(e){db.exec('ROLLBACK TO task_change; RELEASE task_change');throw e;}
    },
    history(guild,id){return db.prepare('SELECT actor,action,at FROM task_events WHERE guild=? AND task=? ORDER BY id DESC LIMIT 15').all(guild,id);},
    dueTasks(guild,date){return db.prepare("SELECT * FROM tasks WHERE guild=? AND status!='done' AND due IS NOT NULL AND due<=? ORDER BY due,id LIMIT 100").all(guild,date);},
    weekly(guild,since){return {created:db.prepare('SELECT COUNT(*) AS n FROM tasks WHERE guild=? AND created>=?').get(guild,since).n,completed:db.prepare("SELECT COUNT(DISTINCT task) AS n FROM task_events WHERE guild=? AND action='status:done' AND at>=?").get(guild,since).n};},
    close(){db.close();},
  };
}
let instance;
export const taskStore=()=>instance??=createTaskStore();
