import {describe,it,expect} from 'vitest';
import {createDemo} from '../src/testing.js';
import {runDueReports} from '../src/scheduled-reports.js';

const at=(h:number,m:number,day=15)=>Date.UTC(2026,0,day,h-2,m); // Cairo is UTC+2 in January
describe('scheduled report chart',()=>{
 it('a due schedule enqueues the report and the chart request once; a second run the same day adds nothing',async()=>{
  const s=await createDemo();try{
   const seen:string[]=[];s.engine.model={complete:async(m)=>{seen.push(String(m[m.length-1]!.content));return {role:'assistant',content:'تقرير جاهز'};}};
   const p=await s.tool('100','schedule_report',{time:'08:00',instructions:'تقرير تغييرات المخزون النهاردة'});await s.confirm('100',p.pendingId);
   s.store.now=()=>at(8,0);await runDueReports(s.engine);await s.drain();
   const report=seen.filter(t=>t.includes('تقرير مجدول (الساعة 08:00)'));
   const chart=seen.filter(t=>t.includes('اعمل شارت للمتاح والمحجوز والمباع حسب المشروع'));
   expect(report).toHaveLength(1);
   expect(chart).toHaveLength(1);
   s.store.now=()=>at(8,5);await runDueReports(s.engine);await s.drain();
   expect(seen.filter(t=>t.includes('تقرير مجدول'))).toHaveLength(1);
   expect(seen.filter(t=>t.includes('اعمل شارت'))).toHaveLength(1);
  }finally{await s.close();}
 });
});
