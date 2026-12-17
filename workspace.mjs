const statuses=['todo','doing','review','done'];
const valid=(ok,msg='Personnalisation invalide.')=>{if(!ok)throw Object.assign(new Error(msg),{http:422});};
const label=(s,n)=>{valid(typeof s==='string'&&s.trim()&&s.length<=n);return s.trim();};
const color=s=>{valid(typeof s==='string'&&/^#[a-f0-9]{6}$/i.test(s));return s;};
export function defaults(){
  return {version:0,title:'Tableau de l’équipe',theme:'paddock',cards:{},order:[],
    lists:statuses.map((id,i)=>({id,status:id,name:['À faire','En cours','À vérifier','Terminé'][i],color:['#a9b2c2','#62bdff','#ff995e','#deff00'][i]}))};
}
export function configure(w,input){
  valid(['paddock','lagune','sunset','violet'].includes(input.theme));
  valid(Array.isArray(input.lists)&&input.lists.length<=14);
  const ids=new Set();
  const lists=input.lists.map(({id,status,name,color:c})=>{
    valid(typeof id==='string'&&!ids.has(id)&&statuses.includes(status));
    valid(statuses.includes(id)?id===status:/^web-[a-f0-9]{32}$/.test(id));
    ids.add(id);return {id,status,name:label(name,35),color:color(c)};
  });
  valid(statuses.every(id=>ids.has(id)));
  for(const card of Object.values(w.cards))if(!lists.some(l=>l.id===card.lane&&l.status===card.status))delete card.lane;
  Object.assign(w,{title:label(input.title,55),theme:input.theme,lists});
}
export function details(input){
  valid(Array.isArray(input.tags)&&input.tags.length<=8&&Array.isArray(input.steps)&&input.steps.length<=30);
  return {cover:input.cover?color(input.cover):'',
    tags:input.tags.map(t=>({name:label(t.name,25),color:color(t.color)})),
    steps:input.steps.map(t=>({name:label(t.name,120),done:t.done===true}))};
}
export function place(w,task,lane,before,tasks){
  const card=w.cards[task.id]??={};
  if(card.lane===lane.id&&before===undefined)return;
  card.lane=lane.id;card.status=lane.status;
  const ids=new Set(tasks.map(t=>t.id));
  const order=w.order.filter(id=>ids.delete(id)).concat([...ids]).filter(id=>id!==task.id);
  const pos=order.indexOf(before);
  order.splice(pos<0?order.length:pos,0,task.id);w.order=order;
}
export function decorate(w,tasks){
  const rank=new Map(w.order.map((id,i)=>[id,i]));
  for(const t of tasks){
    const c=w.cards[t.id]||{};
    Object.assign(t,{tags:c.tags||[],steps:c.steps||[],cover:c.cover||'',lane:c.status===t.status&&c.lane||t.status});
  }
  return tasks.sort((a,b)=>(rank.get(a.id)??Infinity)-(rank.get(b.id)??Infinity));
}
