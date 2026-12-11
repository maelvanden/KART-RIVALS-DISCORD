import { taskStore } from './task-store.mjs';
import { communityStore } from './community-store.mjs';
const snowflake=/^\d{17,20}$/;
const categories={
 home:['🧭 Ton paddock Kart Rivals','Choisis une catégorie ci-dessous ou utilise un accès rapide.\nCette aide est visible uniquement par toi.'],
 account:['🔗 Mon compte','Lie ton compte pour consulter tes statistiques sans retaper ton pseudo.'],
 racing:['⏱️ Chronos et pilotes','Compare tes performances et trouve ton prochain objectif.'],
 tracks:['🗺️ Circuits','Trouve ta prochaine piste et consulte ses informations.'],
 community:['📅 Vie du serveur','Organise une sortie, propose une idée ou participe au défi.'],
 activity:['🏆 Niveau Discord','Discute et participe aux vocaux pour progresser sur le serveur.'],
 support:['🎫 Assistance','Contacte le staff dans un ticket privé.'],
 staff:['📋 Espace staff','Les outils de suivi réservés à l’équipe.'],
};
const fields={
 account:[['Lier mon compte','Dans l’application : **Modifier ma licence → Mon compte Discord**. Génère un code puis saisis `/lier code`. Le code est privé, valable 10 minutes et utilisable une seule fois.'],['Mon profil au quotidien','`/profil` et `/mesrecords` utilisent ton compte lié. Pour `/rival`, choisis seulement le circuit. Tu peux toujours sélectionner un autre pilote.'],['Dissocier','`/delier` retire la liaison.']],
 racing:[['Mes performances','`/profil [pilote]` · statistiques et meilleurs résultats.\n`/mesrecords [pilote] [page]` · records personnels.\n`/rival circuit [pilote]` · prochain chrono à battre.'],['Comparer les pilotes','`/records circuit` · top 10 du circuit.\n`/classement` · classement Elo.\n`/comparaison pilote1 pilote2 circuit` · duel de chronos.\n`/dernierschronos` · derniers tours validés.'],['Alertes personnelles','`/alerterecord activer circuit` · être averti si ta position recule.\n`/alerterecord liste` · tes suivis.\n`/alerterecord desactiver [circuit]` · arrêter un ou tous les suivis. Compte lié, profil public et messages privés ouverts nécessaires.']],
 tracks:[['Trouver une piste','`/circuits ville [page]` · rechercher par ville.\n`/circuit circuit` · fiche et record du circuit.'],['Bien sélectionner','Tape le nom du circuit ou sa ville puis sélectionne une proposition. Pour les listes, utilise `page:2`, puis 3…']],
 community:[['Sorties karting','`/sortie creer` · formulaire de sortie.\n`/sortie liste` · les propositions.\n`/sortie annuler numero` · annuler ta sortie.\nRéponds Présent, Peut-être ou Absent sur la carte. Rappels 24 h et 1 h avant.'],['Suggestions','`/suggestion` · proposer une idée. Vote avec les boutons et consulte le statut donné par le staff.'],['Défi de la semaine','`/defi voir` · consulter le classement. Les chronos publics validés pendant les 7 jours du défi comptent.']],
 activity:[['Ma carte de niveau','`/rank` · ton niveau, tes XP et ta position.\n`/rank membre` · la carte d’un autre membre.'],['Gagner des XP','Messages : **15 XP par minute maximum**.\nVocal : **5 XP par minute**, avec au moins deux personnes éligibles non muettes. Les plafonds et protections contre le spam restent appliqués.']],
 support:[['Ouvrir un ticket','Va dans le salon d’assistance et utilise le panneau : **chrono suspect**, **bug**, **contacter le staff** ou **partenariat**. Les échanges restent privés.'],['Fermer un ticket','Dans ton ticket, utilise `/fermer-ticket`. Son historique est conservé.']],
 staff:[['Suivi des tâches','`/taches tableau` · actualiser le tableau.\n`/tache creer` · nouvelle tâche.\n`/tache voir numero` · ouvrir une fiche.\n`/tache modifier numero` · modifier ses détails.\n`/tache historique numero` · voir les changements.\n`/tache assigner numero membre` · attribuer une tâche.'],['Communauté','`/defi lancer circuit [objectif]` · lancer un défi de 7 jours.\nBouton **Suivi staff** sur les suggestions · changer leur statut.\n`/bilan` · consulter le bilan dans suivi-staff. Rapport automatique le lundi à 9 h, heure de Paris.'],['Installation • administrateurs','`/taches installer staff` · tableau privé.\n`/tickets staff` · panneau d’assistance.\n`/communaute installer` · salons communautaires.']],
};
const row=(...components)=>({type:1,components});
const button=(id,label,style=2)=>({type:2,custom_id:'kr-help:'+id,label,style});
export function helpPayload(page='home',{staff=false,guild,channels={},board={},testChannel,ticketChannel}={}){
 if(!Object.hasOwn(categories,page)||(page==='staff'&&!staff))page='home';
 const [title,description]=categories[page];
 const items=page==='home'?[{name:'🏁 Prêt à rouler ?',value:'**Compte** · liaison et profil\n**Chronos** · records, pilotes et alertes\n**Circuits** · recherche et fiches\n**Communauté** · sorties, idées et défis\n**Niveau** · activité et XP\n**Assistance** · tickets privés'+(staff?'\n**Staff** · tâches et bilan':'')}]:fields[page].map(([name,value])=>({name,value}));
 if(['home','racing','tracks'].includes(page)&&snowflake.test(testChannel||''))items.push({name:'📍 Où lancer mes commandes ?',value:'Les commandes de statistiques et de circuits se lancent dans <#'+testChannel+'>.'});
 const nav=row({type:3,custom_id:'kr-help:category',placeholder:'Explorer une catégorie…',min_values:1,max_values:1,options:Object.entries(categories).filter(([key])=>key!=='staff'||staff).map(([value,[label]])=>({label,value,default:value===page}))});
 const shortcuts=row(button('run:profil','Mon profil',1),button('run:mesrecords','Mes records'),button('run:rank','Mon niveau'));
 const links=[];
 for(const [key,label] of (page==='staff'?[['staff','Tableau staff']]:page==='support'?[['tickets','Ouvrir l’assistance']]:page==='community'||page==='home'?[['outing','Sorties'],['suggestion','Suggestions'],['challenge','Défi']]:[])){
  const channel=key==='staff'?board.channel:key==='tickets'?ticketChannel:channels[key];
  if(snowflake.test(guild||'')&&snowflake.test(channel||''))links.push({type:2,style:5,label,url:'https://discord.com/channels/'+guild+'/'+channel});
 }
 return {embeds:[{color:0xdfff00,author:{name:'KART RIVALS • AIDE'},title,description,fields:items,footer:{text:'Ton guide du paddock • [option] = facultatif'}}],components:[nav,shortcuts,...(links.length?[row(...links)]:[]),...(page==='home'?[]:[row(button('home','↩ Accueil'))])],allowed_mentions:{parse:[]}};
}
export function createHelpRouter({env=process.env,context=guild=>({board:taskStore().board(guild)||{},channels:communityStore().setting(guild,'channels')||{}}),execute}={}){
 return function routeHelp(i){
  const command=i.type===2&&i.data?.name==='aide',custom=i.type===3&&typeof i.data?.custom_id==='string'&&i.data.custom_id.startsWith('kr-help:');
  if(!command&&!custom)return null;
  const deny=text=>Response.json({type:4,data:{content:text,flags:64,allowed_mentions:{parse:[]}}});
  const actor=i.member?.user?.id;
  if(i.application_id!==env.DISCORD_APPLICATION_ID||i.guild_id!==env.DISCORD_GUILD_ID||!snowflake.test(actor||'')||!i.token)return deny('Ouvre /aide depuis le serveur Kart Rivals.');
  if(custom&&(i.message?.author?.id!==env.DISCORD_APPLICATION_ID||(Number(i.message?.flags||0)&64)===0))return deny('Relance /aide pour ouvrir ton menu personnel.');
  let ctx;try{ctx=context(i.guild_id);}catch{return deny('Le guide est momentanément indisponible. Réessaie dans un instant.');}
  let admin=false;try{admin=(BigInt(i.member?.permissions||0)&8n)!==0n;}catch{}
  const staff=admin||Boolean(ctx.board?.role&&(i.member?.roles||[]).includes(ctx.board.role));
  const key=command?'home':i.data.custom_id.slice(8);
  if(key.startsWith('run:')){
   const name=key.slice(4);if(!['profil','mesrecords','rank'].includes(name))return deny('Accès inconnu. Relance /aide.');
   if(name!=='rank'&&i.channel_id!==env.DISCORD_TEST_CHANNEL_ID)return deny('Ouvre /aide dans <#'+env.DISCORD_TEST_CHANNEL_ID+'> pour consulter tes statistiques, ou utilise /'+name+' dans ce salon.');
   return execute?.(name,i)||deny('Utilise /'+name+' pour consulter ta carte.');
  }
  const page=key==='category'&&i.data.component_type===3&&i.data.values?.length===1?i.data.values[0]:key;
  if(!Object.hasOwn(categories,page)||(page==='staff'&&!staff))return deny('Cette catégorie est indisponible pour ton compte.');
  return Response.json({type:command?4:7,data:{...helpPayload(page,{...ctx,staff,guild:i.guild_id,testChannel:env.DISCORD_TEST_CHANNEL_ID,ticketChannel:env.DISCORD_TICKET_PANEL_CHANNEL_ID||'1571664348882018365'}),...(command?{flags:64}:{})}});
 };
}
