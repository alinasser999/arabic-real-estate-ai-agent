import {describe,it,expect} from 'vitest';
import {createDemo} from '../src/testing.js';
import {retention} from '../src/maintenance.js';
import {xlsx} from '../src/media.js';
import {seed} from '../src/inventory.js';
import {fingerprint} from '../src/security.js';

describe('persistence and cleanup invariants',()=>{
 it('rechecks authorization immediately before the inventory write after asynchronous preparation',async()=>{
  const s=await createDemo();try{
   await s.tool('100','propose_property_update',{code:'M-01',changes:{price:123}});const p=await s.pending('100');const before=(await s.property('M-01')).price;
   const original=s.inventory.mutate.bind(s.inventory);s.inventory.mutate=async(...args)=>{await s.disable('100');return original(...args);};
   await expect(s.confirm('100',p!.id)).rejects.toThrow();expect((await s.property('M-01')).price).toBe(before);
  }finally{await s.close();}
 });
 it('does not resurrect a deleted fictional property when startup seeding runs again',async()=>{
  const s=await createDemo();try{const p=await s.property('M-01');await s.inventory.mutate(p.code,fingerprint(p),null,'delete-test');await seed(s.db);expect(await s.property('M-01')).toBeUndefined();}finally{await s.close();}
 });
 it('expires temporary exports even if the inventory cannot be read',async()=>{
  const s=await createDemo();try{
   const file=await s.media.put(xlsx([{code:'demo'}]),'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
   const now=s.store.now();s.store.now=()=>now+86400001;
   s.tools.inventory={...s.inventory,list:async()=>{throw new Error('Google unavailable');}} as any;
   await retention(s.engine).catch(()=>{});await expect(s.media.get(file)).rejects.toThrow();
  }finally{await s.close();}
 });
 it('allows independent employee model calls to overlap and preserves a user order',async()=>{
  const s=await createDemo();try{
   let active=0,max=0;const visits:string[]=[];
   s.engine.model={complete:async(messages)=>{active++;max=Math.max(max,active);const input=messages.at(-1)?.content??'';visits.push(input);await new Promise(r=>setTimeout(r,15));active--;return {role:'assistant',content:'ok'};}};
   await s.accept('one','100','first');await s.accept('two','101','other');await s.accept('three','100','second');await s.drain();
   expect(max).toBeGreaterThan(1);expect(visits.indexOf('first')).toBeLessThan(visits.indexOf('second'));
  }finally{await s.close();}
 });
});
