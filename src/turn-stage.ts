import {AsyncLocalStorage} from 'node:async_hooks';

/** Per-turn stage timer shared by engine.ts and tools.ts (kept separate to avoid an engine<->tools import cycle). */
// The engine stores its full turnTimer here; tools only need add().
export const turnStorage=new AsyncLocalStorage<{add(stage:string,ms:number):void}&Record<string,any>>();
export function recordTurnStage(stage:string,ms:number){turnStorage.getStore()?.add(stage,ms);}
