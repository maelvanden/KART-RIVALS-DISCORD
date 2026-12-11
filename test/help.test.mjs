import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHelpRouter,helpPayload} from '../help.mjs';
import {commands} from '../commands.mjs';
const env={DISCORD_APPLICATION_ID:'111111111111111111',DISCORD_GUILD_ID:'222222222222222222',DISCORD_TEST_CHANNEL_ID:'333333333333333333'};
const staffRole='444444444444444444';
const base={type:2,application_id:env.DISCORD_APPLICATION_ID,guild_id:env.DISCORD_GUILD_ID,channel_id:env.DISCORD_TEST_CHANNEL_ID,token:'interaction-token',member:{user:{id:'555555555555555555'},roles:[]},data:{name:'aide'}};
const context=()=>({board:{role:staffRole,channel:'666666666666666666'},channels:{outing:'777777777777777777'}});
const component=(custom,extra={})=>({...base,type:3,message:{author:{id:env.DISCORD_APPLICATION_ID},flags:64},data:{custom_id:'kr-help:'+custom,...extra}});
const json=response=>response.json();
test('help is ephemeral, navigates in place and has safe direct links',async()=>{
 const route=createHelpRouter({env,context});
 const first=await json(route(base));assert.equal(first.type,4);assert.equal(first.data.flags,64);
 assert.equal(first.data.components[0].components[0].options.some(o=>o.value==='staff'),false);
 assert.deepEqual(first.data.allowed_mentions,{parse:[]});
 const page=await json(route(component('category',{component_type:3,values:['community']})));
 assert.equal(page.type,7);assert.match(page.data.embeds[0].title,/Vie du serveur/);
 assert.equal(page.data.components[2].components[0].url,'https://discord.com/channels/'+base.guild_id+'/777777777777777777');
 assert.equal((await json(route(component('home')))).type,7);
});
test('staff category is guarded each click, unrelated and forged interactions are rejected',async()=>{
 const route=createHelpRouter({env,context});
 assert.equal(route({...base,data:{name:'profil'}}),null);
 for(const interaction of [component('category',{component_type:3,values:['staff']}),component('wat'),{...base,guild_id:'888888888888888888'}, {...component('home'),message:{author:{id:'999999999999999999'},flags:64}},{...component('home'),message:{author:{id:env.DISCORD_APPLICATION_ID},flags:0}}])assert.equal((await json(route(interaction))).type,4);
 const staff={...base,member:{...base.member,roles:[staffRole]}};
 const menu=await json(route(staff));assert.ok(menu.data.components[0].components[0].options.some(o=>o.value==='staff'));
 assert.equal((await json(route({...component('category',{component_type:3,values:['staff']}),member:staff.member}))).type,7);
});
test('quick actions dispatch only safe read commands in their allowed channel',async()=>{
 const calls=[];const route=createHelpRouter({env,context,execute:(name,i)=>{calls.push([name,i.member.user.id]);return Response.json({type:5,data:{flags:64}});}});
 for(const name of ['profil','mesrecords','rank'])assert.equal((await json(route(component('run:'+name)))).type,5);
 assert.equal(calls.length,3);
 assert.equal((await json(route({...component('run:profil'),channel_id:'999999999999999999'}))).type,4);
 assert.equal((await json(route(component('run:delier')))).type,4);
 assert.equal(calls.length,3);
});
test('all registered commands are documented with bounded Discord payloads',()=>{
 const pages=['home','account','racing','tracks','community','activity','support','staff'].map(page=>helpPayload(page,{staff:true,...context(),guild:base.guild_id}));
 const text=JSON.stringify(pages);for(const command of commands.filter(c=>c.name!=='aide'))assert.ok(text.includes('/'+command.name),command.name);
 for(const payload of pages){assert.ok(payload.components.length<=5);for(const row of payload.components)assert.ok(row.components.length<=5);for(const embed of payload.embeds){assert.ok(embed.title.length<=256);assert.ok(embed.description.length<=4096);for(const f of embed.fields)assert.ok(f.value.length<=1024);}}
});
