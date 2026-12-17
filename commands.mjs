const circuit = { name: 'circuit', description: 'Tape le nom du circuit ou sa ville', type: 3, required: true, autocomplete: true };
const pilot = (name) => ({ name, description: 'Recherche un pseudo Kart Rivals (pas un compte Discord)', type: 3, required: true, autocomplete: true });
const page = { name: 'page', description: 'Page de résultats (10 par page)', type: 4, min_value: 1, max_value: 10000 };
const ownPilot = { ...pilot('pilote'), required: false };
export const commands = [
  { name:'communaute',description:'Installer les fonctions communautaires Kart Rivals',default_member_permissions:'8',options:[{type:1,name:'installer',description:'Créer les salons sorties, suggestions et défi'}] },
  { name:'sortie',description:'Organiser une sortie karting entre membres',options:[
    {type:1,name:'creer',description:'Proposer une sortie avec son lieu et sa date'},
    {type:1,name:'liste',description:'Voir les dernières sorties'},
    {type:1,name:'annuler',description:'Annuler ta sortie (ou celle d’un membre pour le staff)',options:[{type:4,name:'numero',description:'Numéro de la sortie',required:true,min_value:1}]}] },
  { name:'suggestion',description:'Proposer une idée pour Kart Rivals et la soumettre aux votes',options:[] },
  { name:'defi',description:'Le défi karting de la semaine',options:[
    {type:1,name:'voir',description:'Afficher le classement du défi actuel'},
    {type:1,name:'lancer',description:'Staff : lancer un défi de sept jours',options:[{...circuit},{type:3,name:'objectif',description:'Chrono cible facultatif, par exemple 0:34.455',max_length:10}]}] },
  { name:'alerterecord',description:'Être averti en privé quand ta position recule sur un circuit',options:[
    {type:1,name:'activer',description:'Suivre un circuit avec ton compte lié',options:[{...circuit}]},
    {type:1,name:'desactiver',description:'Arrêter un suivi (tous si aucun circuit)',options:[{...circuit,required:false}]},
    {type:1,name:'liste',description:'Voir tes circuits suivis'}] },
  { name:'bilan',description:'Staff : aperçu du bilan hebdomadaire du serveur',options:[] },

  { name: 'taches', description: 'Tableau de suivi privé de l’équipe Kart Rivals', options: [
    { name: 'installer', description: 'Administrateur : créer le salon privé du staff', type: 1, options: [{name:'staff',description:'Rôle réservé au staff',type:8,required:true}] },
    { name: 'web', description: 'Ouvrir le Kanban privé sur kartrivals.fr', type: 1 },
    { name: 'tableau', description: 'Afficher et actualiser le tableau des tâches', type: 1 },
  ] },
  { name: 'tache', description: 'Créer et gérer les tâches du staff', options: [
    { name: 'creer', description: 'Créer une tâche avec un formulaire', type: 1 },
    { name:'modifier',description:'Modifier les détails d’une tâche',type:1,options:[{name:'numero',description:'Numéro de la tâche',type:4,required:true,min_value:1}] },
    { name:'historique',description:'Voir les dernières modifications d’une tâche',type:1,options:[{name:'numero',description:'Numéro de la tâche',type:4,required:true,min_value:1}] },
    { name: 'voir', description: 'Retrouver ou republier une tâche', type: 1, options: [{name:'numero',description:'Numéro de la tâche',type:4,required:true,min_value:1}] },
    { name: 'assigner', description: 'Attribuer une tâche à un membre du staff', type: 1, options: [{name:'numero',description:'Numéro de la tâche',type:4,required:true,min_value:1},{name:'membre',description:'Responsable dans le staff',type:6,required:true}] },
  ] },
  { name: 'rank', description: 'Ta carte de niveau et ta progression sur le Discord Kart Rivals', options: [{ name: 'membre', description: 'Voir le niveau d’un autre membre du serveur', type: 6, required: false }] },
  { name: 'lier', description: 'Lier ton compte avec le code généré dans Kart Rivals', options: [{ name: 'code', description: 'Code privé depuis Modifier ma licence → Mon compte Discord', type: 3, required: true, min_length: 32, max_length: 80 }] },
  { name: 'delier', description: 'Dissocier ton compte Discord de Kart Rivals', options: [] },
  { name: 'tickets', description: 'Publier le panneau dans le salon d’assistance Kart Rivals', default_member_permissions: '8', options: [
    { name: 'staff', description: 'Rôle réservé au staff qui pourra lire et traiter les tickets', type: 8, required: true },
  ] },
  { name: 'fermer-ticket', description: 'Fermer le ticket actuel en conservant son historique', options: [] },
  { name: 'records', description: 'Les dix meilleurs tours validés sur un circuit', options: [circuit] },
  { name: 'profil', description: 'Statistiques et records personnels d’un pilote Kart Rivals', options: [ownPilot] },
  { name: 'classement', description: 'Le top 10 Elo des pilotes publics Kart Rivals', options: [] },
  { name: 'circuit', description: 'Informations et record d’un circuit de karting', options: [circuit] },
  { name: 'comparaison', description: 'Compare les meilleurs chronos de deux pilotes sur un circuit', options: [pilot('pilote1'), pilot('pilote2'), circuit] },
  { name: 'mesrecords', description: 'Tous les records personnels d’un pilote, page par page', options: [ownPilot, page] },
  { name: 'rival', description: 'Le prochain chrono à battre sur un circuit', options: [circuit, ownPilot] },
  { name: 'dernierschronos', description: 'Les dix derniers chronos validés des pilotes publics', options: [] },
  { name: 'circuits', description: 'Trouve les circuits d’une ville', options: [{ name: 'ville', description: 'Nom de la ville à rechercher', type: 3, required: true, min_length: 2, max_length: 80 }, page] },
  { name: 'aide', description: 'Découvre toutes les commandes Kart Rivals', options: [] },
].map((command) => ({ ...command, type: 1 }));

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const seconds = (value) => {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : 0;
};
// Split long waits so Node timers never overflow for an unusually long limit.
async function waitForLimit(delay, wait) {
  let remaining = Math.ceil(delay * 1000) + 250;
  while (remaining > 0) {
    const chunk = Math.min(remaining, 60_000);
    await wait(chunk);
    remaining -= chunk;
  }
}

export async function registerCommands(env = process.env, send = fetch, wait = sleep) {
  const { DISCORD_APPLICATION_ID, DISCORD_GUILD_ID, DISCORD_BOT_TOKEN } = env;
  if (![DISCORD_APPLICATION_ID, DISCORD_GUILD_ID].every((id) => /^\d{17,20}$/.test(id ?? '')) || !DISCORD_BOT_TOKEN) {
    throw new Error('Renseigne DISCORD_APPLICATION_ID, DISCORD_GUILD_ID et DISCORD_BOT_TOKEN.');
  }
  const url = 'https://discord.com/api/v10/applications/' + DISCORD_APPLICATION_ID +
    '/guilds/' + DISCORD_GUILD_ID + '/commands';
  // Upsert these commands individually; preserve any other commands already installed.
  for (const command of commands) {
    for (let attempt = 0; ; attempt++) {
      const response = await send(url, {
        method: 'POST',
        headers: { Authorization: 'Bot ' + DISCORD_BOT_TOKEN, 'Content-Type': 'application/json' },
        body: JSON.stringify(command), signal: AbortSignal.timeout(10_000),
      });
      if (response.status === 429) {
        if (attempt >= 10) throw new Error('Enregistrement /' + command.name + ' : limite Discord persistante après 10 reprises.');
        const body = await response.json().catch(() => ({}));
        const delay = Math.max(seconds(body?.retry_after), seconds(response.headers.get('Retry-After')),
          seconds(response.headers.get('X-RateLimit-Reset-After'))) || 5;
        console.log('Limite Discord pour /' + command.name + ' : reprise automatique dans ' + delay + ' s.');
        await waitForLimit(delay, wait);
        continue;
      }
      if (!response.ok) throw new Error('Enregistrement /' + command.name + ' : Discord HTTP ' + response.status);
      console.log('Commande /' + command.name + ' enregistrée.');
      // Avoid sending the next command into a bucket Discord reports as exhausted.
      if (response.headers.get('X-RateLimit-Remaining') === '0') {
        const delay = seconds(response.headers.get('X-RateLimit-Reset-After'));
        if (delay) await waitForLimit(delay, wait);
      }
      break;
    }
  }
}
