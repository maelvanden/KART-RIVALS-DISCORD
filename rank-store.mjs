import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { homedir } from 'node:os';

// Outside the source checkout so replacing the app files does not replace the scores.
export const defaultRankPath = () => process.env.RANK_DB_PATH || join(homedir(), '.kart-rivals', 'rank.sqlite');
export const threshold = (level) => 50 * level * level + 100 * level;
export function progress(xp) {
  const level = Math.floor(Math.sqrt(1 + Math.max(0, xp) / 50) - 1);
  return { level, current: xp - threshold(level), needed: threshold(level + 1) - threshold(level) };
}
export function createRankStore(path = defaultRankPath()) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS ranks (
      guild TEXT NOT NULL, user TEXT NOT NULL, xp INTEGER NOT NULL DEFAULT 0,
      messages INTEGER NOT NULL DEFAULT 0, voice INTEGER NOT NULL DEFAULT 0,
      last_message INTEGER NOT NULL DEFAULT 0, last_voice INTEGER NOT NULL DEFAULT 0,
      day TEXT NOT NULL DEFAULT '', message_xp INTEGER NOT NULL DEFAULT 0, voice_xp INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY(guild,user));
    CREATE INDEX IF NOT EXISTS ranks_position ON ranks(guild,xp DESC);`);
  const ensure = db.prepare('INSERT OR IGNORE INTO ranks(guild,user) VALUES (?,?)');
  const get = db.prepare('SELECT * FROM ranks WHERE guild=? AND user=?');
  const position = db.prepare('SELECT COUNT(*)+1 AS position FROM ranks WHERE guild=? AND xp>?');
  const update = db.prepare(`UPDATE ranks SET xp=xp+?, messages=messages+?, voice=voice+?,
    last_message=?,last_voice=?,day=?,message_xp=?,voice_xp=? WHERE guild=? AND user=?`);
  return {
    award(guild, user, source, now = Date.now()) {
      if (!['message','voice'].includes(source)) throw new Error('Invalid XP source');
      db.exec('BEGIN IMMEDIATE');
      try {
        ensure.run(guild,user);
        const row = get.get(guild,user), day = new Date(now).toISOString().slice(0,10);
        const messageXP = row.day === day ? row.message_xp : 0;
        const voiceXP = row.day === day ? row.voice_xp : 0;
        const message = source === 'message';
        const last = message ? row.last_message : row.last_voice;
        const points = message ? 15 : 5;
        const used = message ? messageXP : voiceXP;
        // Independent source caps: 900 text XP and 600 voice XP per UTC day.
        if ((last && now-last < 60_000) || used+points > (message ? 900 : 600)) {
          db.exec('COMMIT'); return 0;
        }
        update.run(points, message ? 1 : 0, message ? 0 : 1,
          message ? now : row.last_message, message ? row.last_voice : now, day,
          messageXP+(message ? points : 0), voiceXP+(message ? 0 : points), guild,user);
        db.exec('COMMIT'); return points;
      } catch(error) { db.exec('ROLLBACK'); throw error; }
    },
    get(guild,user) {
      const row = get.get(guild,user) || { xp:0,messages:0,voice:0 };
      return { ...row, ...progress(row.xp), position: row.xp ? position.get(guild,row.xp).position : null };
    },
    totals(guild) { return db.prepare('SELECT COUNT(*) AS members,COALESCE(SUM(messages),0) AS messages,COALESCE(SUM(voice),0) AS voice,COALESCE(SUM(xp),0) AS xp FROM ranks WHERE guild=?').get(guild); },
    close() { db.close(); },
  };
}
let singleton;
export const rankStore = () => singleton ??= createRankStore();
