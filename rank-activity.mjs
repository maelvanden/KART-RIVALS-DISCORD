import { Events } from 'discord.js';
import { rankStore } from './rank-store.mjs';

export function eligibleVoice(state, afkId, ignored = new Set()) {
  return Boolean(state.channelId && state.channelId !== afkId && !ignored.has(state.channelId) && !ignored.has(state.channel?.parentId) &&
    state.member && !state.member.user.bot && !state.selfMute && !state.serverMute &&
    !state.selfDeaf && !state.serverDeaf && !state.suppress);
}
export function attachRankActivity(client, { guildId, store = rankStore(), env = process.env, log = console, clock = Date.now } = {}) {
  const ignored = new Set((env.RANK_IGNORED_CHANNEL_IDS || '').split(',').map(s=>s.trim()).filter(Boolean));
  const eligibleSince = new Map();
  const refresh = (guild) => {
    if (!guild || guild.id !== guildId || !client.isReady()) { eligibleSince.clear(); return; }
    const states = [...guild.voiceStates.cache.values()];
    const active = states.filter(s => eligibleVoice(s,guild.afkChannelId,ignored));
    const counts = new Map();
    for (const s of active) counts.set(s.channelId,(counts.get(s.channelId)||0)+1);
    const current = new Map(active.filter(s=>counts.get(s.channelId)>=2).map(s=>[s.id,s.channelId]));
    for (const [id,entry] of eligibleSince) if (current.get(id)!==entry.channel) eligibleSince.delete(id);
    for (const [id,channel] of current) if (!eligibleSince.has(id)) eligibleSince.set(id,{ channel, since:clock() });
  };
  const message = (m) => {
    if (m.guildId !== guildId || m.author.bot || m.webhookId || m.system || ignored.has(m.channelId) || ignored.has(m.channel?.parentId) || /^(?:ferme-)?ticket-/.test(m.channel?.name || '')) return;
    try { store.award(guildId,m.author.id,'message',clock()); }
    catch { log.error('Impossible de sauvegarder les XP de message.'); }
  };
  const voice = (_,state) => { if(state.guild.id === guildId) refresh(state.guild); };
  const tick = () => {
    refresh(client.guilds.cache.get(guildId));
    const now = clock();
    for (const [id,entry] of eligibleSince) {
      if(now-entry.since < 60_000) continue;
      try { store.award(guildId,id,'voice',now); }
      catch { log.error('Impossible de sauvegarder les XP vocaux.'); }
      entry.since = now; // Never backfill downtime or replay missed minutes.
    }
  };
  client.on(Events.MessageCreate,message);
  client.on(Events.VoiceStateUpdate,voice);
  const reset = () => eligibleSince.clear();
  client.on(Events.ShardDisconnect,reset);
  client.on(Events.ShardReconnecting,reset);
  const timer = setInterval(tick,15_000); timer.unref();
  return { tick, refresh, stop() { clearInterval(timer); client.off(Events.MessageCreate,message); client.off(Events.VoiceStateUpdate,voice); client.off(Events.ShardDisconnect,reset); client.off(Events.ShardReconnecting,reset); } };
}
