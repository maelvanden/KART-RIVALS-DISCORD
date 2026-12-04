import { createCanvas, loadImage, GlobalFonts } from '@napi-rs/canvas';
import { fileURLToPath } from 'node:url';
import { fetchAvatar } from './welcome-banner.mjs';
const asset = name => fileURLToPath(new URL('./assets/'+name,import.meta.url));
GlobalFonts.registerFromPath(asset('welcome-bold.ttf'),'KartRank');
const logo = loadImage(asset('kart-rivals-logo.png'));
const format = value => new Intl.NumberFormat('fr-FR').format(value);
export async function renderRankCard(user, stats, { avatarBuffer } = {}) {
  const canvas = createCanvas(1200,480), c = canvas.getContext('2d');
  const text = (value,x,y,size,color='#f5f7fa') => { c.font=size+'px KartRank'; c.fillStyle=color; c.fillText(value,x,y); };
  c.fillStyle='#101417'; c.fillRect(0,0,1200,480);
  c.strokeStyle='#202a2e';c.lineWidth=2;
  for(let x=650;x<1500;x+=65){c.beginPath();c.moveTo(x,0);c.lineTo(x-280,480);c.stroke();}
  c.fillStyle='#181f23';c.fillRect(0,0,315,480);
  c.fillStyle='#dfff00';c.fillRect(0,0,9,480);
  text('KART RIVALS  /  ACTIVITÉ DISCORD',354,58,21,'#dfff00');
  c.drawImage(await logo,1080,22,82,82);
  c.save();c.beginPath();c.arc(160,194,106,0,Math.PI*2);c.clip();
  c.fillStyle='#29343b';c.fillRect(50,84,220,220);
  try {
    const url = user.avatar ? 'https://cdn.discordapp.com/avatars/'+user.id+'/'+user.avatar+'.png?size=256' : 'https://cdn.discordapp.com/embed/avatars/'+Number((BigInt(user.id)>>22n)%6n)+'.png';
    const img=await loadImage(avatarBuffer ?? await fetchAvatar(url));
    const side=Math.min(img.width,img.height);c.drawImage(img,(img.width-side)/2,(img.height-side)/2,side,side,54,88,212,212);
  } catch { text('KR',102,218,58,'#dfff00'); }
  c.restore();c.beginPath();c.arc(160,194,114,0,Math.PI*2);c.strokeStyle='#dfff00';c.lineWidth=5;c.stroke();
  text('NIVEAU',102,357,24,'#a4b0b8');text(String(stats.level),112,422,64,'#dfff00');
  let name=String(user.displayName||user.global_name||user.username||'Pilote').replace(/[\p{Cc}\p{Cf}]/gu,'').slice(0,100);
  c.font='42px KartRank';while(c.measureText(name).width>690&&name.length>1)name=[...name].slice(0,-2).join('')+'…';
  text(name,354,129,42);
  text('POSITION',354,190,20,'#a4b0b8');text(stats.position ? '#'+stats.position : 'Non classé',354,238,38);
  text('XP TOTAL',730,190,20,'#a4b0b8');text(format(stats.xp)+' XP',730,238,38,'#dfff00');
  text('PROCHAIN NIVEAU  '+(stats.level+1),354,293,19,'#a4b0b8');
  text(format(stats.current)+' / '+format(stats.needed)+' XP',810,293,20);
  c.fillStyle='#303b40';c.beginPath();c.roundRect(354,316,788,25,12);c.fill();
  const width=Math.max(0,Math.min(788,788*stats.current/stats.needed));
  if(width){c.fillStyle='#dfff00';c.beginPath();c.roundRect(354,316,width,25,Math.min(12,width/2));c.fill();}
  text(format(stats.messages)+' messages récompensés',354,392,21,'#a4b0b8');
  text(format(stats.voice)+' min en vocal',805,392,21,'#a4b0b8');
  text('CHAQUE ÉCHANGE TE FAIT AVANCER SUR LA GRILLE.',354,449,16,'#dfff00');
  return canvas.encode('png');
}
