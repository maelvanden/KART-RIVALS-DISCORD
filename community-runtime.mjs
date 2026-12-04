import { createCommunityRouter } from './community.mjs';
import { createCommunityScheduler,weeklyPayload } from './community-scheduler.mjs';
import { taskStore } from './task-store.mjs';
import { rankStore } from './rank-store.mjs';
export const routeCommunity=createCommunityRouter({weekly:(store,guild)=>weeklyPayload(store,taskStore(),rankStore(),guild)});
export const communityScheduler=createCommunityScheduler();
