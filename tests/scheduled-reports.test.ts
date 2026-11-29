import {describe,it,expect} from 'vitest';
import {createDemo} from '../src/testing.js';
import {runDueReports} from '../src/scheduled-reports.js';

const at=(h:number,m:number,day=15)=>Date.UTC(2026,0,day,h-2,m); // Cairo is UTC+2 in January
describe('scheduled reports',()=>{
 it('creates (with confirmation), lists and cancels a schedule; admin only',async()=>{
  const s=await createDemo();try{
   await expect(s.tool('101','schedule_report',{time:'08:00',instructions:'تقرير التغييرات'})).rejects.toThrow('للإدارة');
   const p=await s.tool('100','schedule_report',{time:'08:00',instructions:'تقرير تغييرات المخزون النهاردة'});
   expect(await s.tool('100','list_report_schedules',{})).toEqual({schedules:[]});
   await s.confirm('100',p.pendingId);
   const {schedules}=await s.tool('100','list_report_schedules',{});expect(schedules).toHaveLength(1);expect(schedules[0].time).toBe('08:00');
   await expect(s.tool('101','cancel_report_schedule',{id:schedules[0].id})).rejects.toThrow();
   await s.tool('100','cancel_report_schedule',{id:schedules[0].id});
   expect((await s.tool('100','list_report_schedules',{})).schedules).toHaveLength(0);
   await expect(s.tool('100','schedule_report',{time:'25:00',instructions:'x y z'})).rejects.toThrow();
  }finally{await s.close();}
 });
 it('limits to 5 active schedules per employee',async()=>{
  const s=await createDemo();try{
   for(let i=0;i<5;i++){const p=await s.tool('100','schedule_report',{time:'08:0'+i,instructions:'تقرير '+i});await s.confirm('100',p.pendingId);}
   await expect(s.tool('100','schedule_report',{time:'09:00',instructions:'السادس'})).rejects.toThrow('٥');
  }finally{await s.close();}
 });
 it('fires once per day, not before the time',async()=>{
  const s=await createDemo();try{
   const seen:string[]=[];s.engine.model={complete:async(m)=>{seen.push(String(m[m.length-1]!.content));return {role:'assistant',content:'تقرير جاهز'};}};
   const p=await s.tool('100','schedule_report',{time:'08:00',instructions:'تقرير تغييرات المخزون النهاردة'});await s.confirm('100',p.pendingId);
   s.store.now=()=>at(7,59);await runDueReports(s.engine);await s.drain();expect(seen).toHaveLength(0);
   s.store.now=()=>at(8,0);await runDueReports(s.engine);await s.drain();expect(seen).toHaveLength(2);expect(seen[0]).toContain('تقرير مجدول (الساعة 08:00)');
   s.store.now=()=>at(8,5);await runDueReports(s.engine);await runDueReports(s.engine);await s.drain();expect(seen).toHaveLength(2);
   s.store.now=()=>at(9,0,16);await runDueReports(s.engine);await s.drain();expect(seen).toHaveLength(4);
   expect(s.messages.some(m=>m.to==='100'&&m.text.includes('تقرير جاهز'))).toBe(true);
  }finally{await s.close();}
 });
 it('skips schedules of a disabled or demoted employee',async()=>{
  const s=await createDemo();try{
   let calls=0;s.engine.model={complete:async()=>{calls++;return {role:'assistant',content:'x'};}};
   const p=await s.tool('100','schedule_report',{time:'08:00',instructions:'تقرير يومي'});await s.confirm('100',p.pendingId);
   await s.db.query("UPDATE employees SET role='broker' WHERE id='e0'");
   s.store.now=()=>at(9,0);await runDueReports(s.engine);await s.drain();expect(calls).toBe(0);
  }finally{await s.close();}
 });
 it('appends memory, caps at 4000 chars and undo restores the previous version',async()=>{
  const s=await createDemo();try{
   const save=async(v:string)=>{const a=await s.tool('100','update_personal_memory',{value:v});await s.confirm('100',a.pendingId);};
   const latest=async()=>(await s.db.query<{value:string}>("SELECT value FROM memory_versions WHERE employee_id='e0' ORDER BY created_at DESC LIMIT 1"))[0]!.value;
   await save('ردود مختصرة');await save('استخدم العربية');
   expect(await latest()).toBe('ردود مختصرة\n- استخدم العربية');
   const undo=await s.tool('100','undo_personal_memory',{});await s.confirm('100',undo.pendingId);expect(await latest()).toBe('ردود مختصرة');
   for(let i=0;i<10;i++)await save(`${i}`+'خ'.repeat(499));
   const v=await latest();expect(v.length).toBeLessThanOrEqual(4000);expect(v).not.toContain('ردود مختصرة');expect(v).toContain('9خ');
  }finally{await s.close();}
 });
});
