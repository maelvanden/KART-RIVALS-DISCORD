import { rankStore } from './rank-store.mjs';
import { renderRankCard } from './rank-card.mjs';
const snowflake = /^\d{17,20}$/;
const cooldowns = new Map();
export function routeRank(interaction, { env=process.env, store=rankStore, render=renderRankCard, send=fetch, clock=Date.now, log=console }={}) {
  if(interaction.type!==2 || interaction.data?.name!=='rank') return null;
  const caller=interaction.member?.user;
  const reply=content=>Response.json({type:4,data:{content,flags:64,allowed_mentions:{parse:[]}}});
  if(interaction.guild_id!==env.DISCORD_GUILD_ID || interaction.application_id!==env.DISCORD_APPLICATION_ID || !snowflake.test(caller?.id||'') || !interaction.token) return reply('Utilise /rank dans le serveur Kart Rivals.');
  const now=clock();
  for(const [id,time] of cooldowns) if(now-time>=10_000) cooldowns.delete(id);
  if(cooldowns.has(caller.id)) return reply('Attends quelques secondes avant de demander une nouvelle carte.');
  if(cooldowns.size>=10000) return reply('Le stand est occupé, réessaie dans un instant.');
  cooldowns.set(caller.id,now);
  const id=interaction.data.options?.find(o=>o.name==='membre')?.value || caller.id;
  const user=id===caller.id ? {...caller,displayName:interaction.member.nick||caller.global_name||caller.username} : interaction.data.resolved?.users?.[id];
  if(!snowflake.test(id)||!user||user.bot) return reply('Choisis un membre du serveur, hors bots.');
  void (async()=>{
    const url='https://discord.com/api/v10/webhooks/'+interaction.application_id+'/'+encodeURIComponent(interaction.token)+'/messages/@original';
    try {
      const stats=store().get(interaction.guild_id,id);
      const image=await render(user,stats);
      const form=new FormData();
      form.set('payload_json',JSON.stringify({content:'',embeds:[],allowed_mentions:{parse:[]},attachments:[{id:0,filename:'rank-kart-rivals.png',description:'Niveau '+stats.level+', '+stats.xp+' XP, '+(stats.position?'position '+stats.position:'pas encore classé')+'.'}]}));
      form.set('files[0]',new Blob([image],{type:'image/png'}),'rank-kart-rivals.png');
      const result=await send(url,{method:'PATCH',body:form,signal:AbortSignal.timeout(10_000)});
      if(!result.ok) throw new Error('Rank upload failed');
    } catch {
      log.error('Carte /rank indisponible.');
      try { await send(url,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({content:'Le stand des niveaux est momentanément indisponible. Réessaie dans un instant.',allowed_mentions:{parse:[]}}),signal:AbortSignal.timeout(5000)}); } catch { /* No tokens or user data in logs. */ }
    }
  })();
  return Response.json({type:5,data:{}});
}
