import {describe,it,expect} from 'vitest';
import {createDemo} from '../src/testing.js';
import {phaseMatches,phaseMention} from '../src/phase.js';
import {requiredToolForClearRequest} from '../src/intent-routing.js';
import type {ModelMessage} from '../src/types.js';

const call=(name:string,args:unknown)=>({role:'assistant',content:null,tool_calls:[{id:'c1',type:'function' as const,function:{name,arguments:JSON.stringify(args)}}]}) as ModelMessage;
const done=(content:string)=>({role:'assistant',content}) as ModelMessage;
const cards=(texts:string[])=>texts.filter(t=>t.startsWith('الوحدة M-'));
const hasKamelButton=(messages:{buttons?:{label:string}[]}[])=>messages.some(m=>m.buttons?.some(b=>b.label==='أيوه، كمّل'));

describe('phase matcher',()=>{
 it('matches b1 token-exactly, never B10/B11/B12/B14',()=>{
  expect(phaseMatches('B1','b1')).toBe(true);
  expect(phaseMatches('B10','b1')).toBe(false);
  expect(phaseMatches('B11','b1')).toBe(false);
  expect(phaseMatches('B12','b1')).toBe(false);
  expect(phaseMatches('B14','b1')).toBe(false);
  expect(phaseMatches('منطقة العمارات B1','b1')).toBe(true);
 });
 it('normalises code spellings',()=>{
  expect(phaseMatches('B1','B-1')).toBe(true);
  expect(phaseMatches('B1','بي 1')).toBe(true);
  expect(phaseMatches('B1','بى1')).toBe(true);
  expect(phaseMatches('VG1','vg 1')).toBe(true);
  expect(phaseMatches('منطقة الفيلات (VG1)','vg1')).toBe(true);
  expect(phaseMatches('منطقة الفيلات (VG1)','vg10')).toBe(false);
 });
 it('maps aliases and ordinals to sheet values',()=>{
  expect(phaseMatches('بريفادو (Privado)','بريفادو')).toBe(true);
  expect(phaseMatches('بريفادو (Privado)','برفادو')).toBe(true);
  expect(phaseMatches('بريفادو (Privado)','privado')).toBe(true);
  expect(phaseMatches('المرحلة الأولى - Lagoon','الاولي')).toBe(true);
  expect(phaseMatches('المرحلة الأولى - Lagoon','المرحلة الأولى')).toBe(true);
  expect(phaseMatches('المرحلة الأولى - Lagoon','مرحلة 1')).toBe(true);
  expect(phaseMatches('المرحلة الأولى - Lagoon','phase 1')).toBe(true);
  expect(phaseMatches('المرحلة الثانية - Marina','الثانية')).toBe(true);
  expect(phaseMatches('المرحلة الثانية - Marina','الأولى')).toBe(false);
 });
 it('matches groups, lagoon, beachfront, marina, sunset, cabins and townhouse',()=>{
  expect(phaseMatches('المرحلة الأولى - المجموعة 4|7|11','المجموعة 4')).toBe(true);
  expect(phaseMatches('المرحلة الأولى - المجموعة 4|7|11','جروب 4')).toBe(true);
  expect(phaseMatches('المرحلة الأولى - المجموعة 4|7|11','group 4')).toBe(true);
  expect(phaseMatches('المرحلة الثانية - المجموعة 14','المجموعة 4')).toBe(false);
  expect(phaseMatches('المرحلة الأولى - Lagoon','لاجون')).toBe(true);
  expect(phaseMatches('كابينات اللاجون','lagoon')).toBe(true);
  expect(phaseMatches('المرحلة الأولى - Beachfront','بيتش فرونت')).toBe(true);
  expect(phaseMatches('المرحلة الثانية - Marina','مارينا')).toBe(true);
  expect(phaseMatches('منطقة الفيلات - Sunset Coast','صن ست')).toBe(true);
  expect(phaseMatches('كابينات اللاجون','كابينة')).toBe(true);
  expect(phaseMatches('منطقة التاون هاوس','تاون هاوس')).toBe(true);
 });
 it('finds phase mentions in employee text but not generic words',()=>{
  const phases=['B1','B10','B14','منطقة الفيلات (VG1)','بريفادو (Privado)','المرحلة الأولى - المجموعة 4|7|11','كابينات اللاجون','منطقة العمارات B1'];
  expect(phaseMention('هاتلي كل الوحدات اللي ف b1',phases)).toBe('b1');
  expect(phaseMention('عايز فال b1',phases)).toBe('b1');
  expect(phaseMention('في ال B1 عندك إيه',phases)).toBe('b1');
  expect(phaseMention('عايز وحدة في بريفادو',phases)).toBe('privado');
  expect(phaseMention('المرحلة الأولى كام وحدة',phases)).toBe('مرحله اولي');
  expect(phaseMention('عايز فيلا 3 غرف',phases)).toBeUndefined();
  expect(phaseMention('أول وحدة',phases)).toBeUndefined();
 });
});

describe('phase routing',()=>{
 it('routes a named phase to search_properties and not to a unit tool',()=>{
  expect(requiredToolForClearRequest('هاتلي كل الوحدات اللي ف b1',false,true)).toBe('search_properties');
  expect(requiredToolForClearRequest('عايز فال b1',false,true)).toBe('search_properties');
  expect(requiredToolForClearRequest('عايز في ال B1',false,true)).toBe('search_properties');
  expect(requiredToolForClearRequest('تفاصيل B1',false,true)).toBe('search_properties');
  expect(requiredToolForClearRequest('عايز فال b1')).toBeUndefined();
 });
});

describe('phase and paged search in the engine',()=>{
 it('paging: 15 matches show two cards at a time and a final message',async()=>{
  const s=await createDemo({model:{complete:async(messages)=>messages.some(m=>m.role==='tool')?done('تمام'):call('search_properties',{project:'Madinaty',transaction:'sale'})}});
  try{
   const first=await s.say('101','عايز شقق للبيع في مدينتي');
   expect(cards(first)).toHaveLength(2);
   expect(first.filter(t=>!t.startsWith('الوحدة '))).toHaveLength(1);
   expect(first.join('\n')).toContain('دول أول وحدتين من 15 وحدة');
   expect(hasKamelButton(s.messages)).toBe(true);
   for(let page=0;page<6;page++)expect(cards(await s.say('101',page%2===0?'اه':'أيوه'))).toHaveLength(2);

   const last=await s.say('101','أيوه');
   expect(cards(last)).toHaveLength(1);expect(last.join('\n')).toContain('دي كانت آخر دفعة من الوحدات المطابقة.');

   expect(await s.db.query("SELECT key FROM settings WHERE key LIKE 'search-page:%'")).toHaveLength(0);
  }finally{await s.close();}
 });
 it('default search with 10 matches shows 2 cards + continuation button, and pressing it sends the next 2',async()=>{
  const s=await createDemo({model:{complete:async(messages)=>messages.some(m=>m.role==='tool')?done('تمام'):call('search_properties',{project:'Madinaty',transaction:'sale',maxPrice:6000000})}});
  try{
   const rows=await s.inventory.list();
   let kept=0;
   for(const p of rows){
    if(p.project==='Madinaty'&&p.transaction==='sale'&&p.status==='available'){
     if(kept<10){await s.manualEdit(p.code,{price:5000000});kept++;}
     else await s.manualEdit(p.code,{price:9000000});
    }
   }
   const first=await s.say('101','عايز شقق للبيع في مدينتي لحد 6 مليون');
   expect(cards(first)).toHaveLength(2);
   expect(first.join('\n')).toContain('دول أول وحدتين من 10 وحدات');
   const btn=s.messages.at(-1)?.buttons?.find(b=>b.label==='أيوه، كمّل')?.data;
   expect(btn).toBeTruthy();
   const before=s.messages.length;
   await s.receive({id:'page-next-2',channel:'mock',userId:'101',chatId:'101',chatType:'private',text:'',callback:btn});
   const next=s.messages.slice(before).map(m=>m.text);
   expect(cards(next)).toHaveLength(2);
  }finally{await s.close();}
 });
 it('كفاية clears the waiting paged search',async()=>{
  const s=await createDemo({model:{complete:async(messages)=>messages.some(m=>m.role==='tool')?done('تمام'):call('search_properties',{project:'Madinaty',transaction:'sale'})}});
  try{
   await s.say('101','عايز شقق للبيع في مدينتي');
   expect(await s.say('101','كفاية')).toEqual([]);
   expect(await s.db.query("SELECT key FROM settings WHERE key LIKE 'search-page:%'")).toHaveLength(0);
  }finally{await s.close();}
 });
 it('two or fewer matches send the cards with no question and show the phase',async()=>{
  const s=await createDemo({model:{complete:async(messages,_t,options)=>{if(messages.some(m=>m.role==='tool'))return done('تمام');return call('search_properties',{});}}});
  try{
   await s.manualEdit('M-01',{phase:'B1'});await s.manualEdit('M-05',{phase:'B1'});await s.manualEdit('M-06',{phase:'B10'});
   const texts=await s.say('101','عايز فال b1');
   expect(cards(texts)).toHaveLength(2);expect(texts.join('\n')).toContain('المرحلة: B1');
   expect(texts.join('\n')).not.toContain('بعتلك أول');
   expect(hasKamelButton(s.messages)).toBe(false);
  }finally{await s.close();}
 });
 it('routes a phase request to search_properties and returns the matching units',async()=>{
  const s=await createDemo();
  const called:string[]=[];const original=s.tools.call.bind(s.tools);
  s.tools.call=async(ctx,name,args)=>{called.push(name);return original(ctx,name,args);};
  try{
   await s.manualEdit('M-01',{phase:'B1'});await s.manualEdit('M-05',{phase:'B1'});
   const texts=await s.say('101','هاتلي كل الوحدات اللي ف b1');
   expect(called[0]).toBe('search_properties');
   expect(texts.join('\n')).toContain('M-01');
   expect(texts.join('\n')).toContain('M-05');
  }finally{await s.close();}
 });
 it('nearest match: the relaxed budget is offered before sending cards',async()=>{
  const s=await createDemo({model:{complete:async(messages)=>messages.some(m=>m.role==='tool')?done('تمام'):call('search_properties',{project:'Madinaty',transaction:'sale',maxPrice:3000000})}});
  try{
   const texts=await s.say('101','عايز شقق للبيع في مدينتي');
   expect(texts.join(' ')).toContain('3,450,000');
   expect(cards(texts)).toHaveLength(0);
   const callback=s.messages.at(-1)?.buttons?.[0]?.data;
   await s.receive({id:'nearby-ok',channel:'mock',userId:'101',chatId:'101',chatType:'private',text:'',callback});
   expect(cards(s.messages.map(x=>x.text))).toHaveLength(2);
   const nextBtn=s.messages.at(-1)?.buttons?.find(b=>b.label==='أيوه، كمّل')?.data;
   expect(nextBtn).toBeTruthy();
   await s.receive({id:'nearby-more',channel:'mock',userId:'101',chatId:'101',chatType:'private',text:'',callback:nextBtn});
   expect(cards(s.messages.map(x=>x.text))).toHaveLength(3);
   expect(hasKamelButton([s.messages.at(-1)!])).toBe(false);
  }finally{await s.close();}
 });
 it('a phase with no units even after relaxing gets the phase explanation, never an external offer',async()=>{
  const s=await createDemo({externalSearch:async()=>[{title:'x',url:'https://example.com/x'}],model:{complete:async(messages)=>messages.some(m=>m.role==='tool')?done('تمام'):call('search_properties',{project:'Celia'})}});
  try{
   await s.manualEdit('M-03',{phase:'B7'});
   const texts=await s.say('101','عايز فال B7 في سيليا');
   expect(texts.join('\n')).toContain('ملقيتش وحدات متاحة في المرحلة b7');
   expect(s.messages.some(m=>m.buttons?.length)).toBe(false);
  }finally{await s.close();}
 });
 it('ordinal التانية after paging resolves against the full ordered result list',async()=>{
  const refs:string[]=[];
  const s=await createDemo({model:{complete:async(messages)=>{
   if(messages.some(m=>m.role==='tool'))return done('تمام');
   const last=messages.filter(m=>m.role==='user').at(-1)?.content??'';
   const ref=last.match(/Referenced property code: (\S+)/);
   if(ref){refs.push(ref[1]!);return call('get_property_details',{code:ref[1]});}
   return call('search_properties',{project:'Madinaty',transaction:'sale'});
  }}});
  try{
   await s.say('101','عايز شقق للبيع في مدينتي');
   await s.say('101','التانية');
   expect(refs).toEqual(['M-02']);
  }finally{await s.close();}
 });
});
