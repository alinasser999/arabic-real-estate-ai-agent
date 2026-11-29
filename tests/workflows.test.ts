import {describe,it,expect,vi} from 'vitest';
import {createDemo} from '../src/testing.js';
import {xlsx} from '../src/media.js';
import {unzipSync,strFromU8} from 'fflate';

describe('full business workflows',()=>{
 it('requires an explicit standalone global-scope word, not the substring in تعاملك',async()=>{
  const s=await createDemo();try{
   const employee=await s.store.employee({channel:'mock',userId:'100'});
   const context=(text:string)=>s.engine.context({id:'memory-scope',channel:'mock',userId:'100',chatId:'100',chatType:'private',text},employee);
   await expect(s.tools.call(await context('غير طريقة تعاملك'),'update_personal_memory',{value:'ردود قصيرة',scope:'global'})).rejects.toThrow('حدد صراحةً');
   const global=await s.tools.call(await context('خلي ده تفضيل عام لكل الموظفين'),'update_personal_memory',{value:'ردود قصيرة',scope:'global'});
   expect((global as any).pendingId).toBeTruthy();
  }finally{await s.close();}
 });
 it('creates and updates a cash sale with private capture and permanent AI marker',async()=>{
   const s=await createDemo();try{
    await s.say('100','/owner');await s.say('100','اسم خاص');await s.say('100','01000000000');await s.db.query('UPDATE captures SET images=? WHERE employee_id=?',['["fixture-house"]','e0']);
    const draft=await s.tool('100','create_property',{project:'Madinaty',transaction:'sale',type:'apartment',address:'موقع تجريبي جديد',area:200,price:5000000,status:'available',paymentTerms:'نقدي'});
    await s.confirm('100',draft.pendingId);const p=await s.property('M-21');expect(p.ownerName).toBe('اسم خاص');expect(p.aiTouched).toBe(true);
    expect(JSON.stringify(await s.db.query('SELECT details FROM audit'))).not.toContain('اسم خاص');
   }finally{await s.close();}
 });
 it('archives without deleting photos and hides archived records from brokers',async()=>{
  const s=await createDemo();try{
   const p=await s.tool('101','archive_property',{code:'M-01'});await s.confirm('101',p.pendingId);
   expect((await s.property('M-01')).images).toEqual(['fixture-house']);
   await expect(s.tool('101','get_property_details',{code:'M-01'})).rejects.toThrow();
   expect(await s.tool('100','get_property_details',{code:'M-01'})).toHaveProperty('code','M-01');
  }finally{await s.close();}
 });
 it('does not allow arbitrary private-field writes or broker management operations',async()=>{
  const s=await createDemo();try{
   await expect(s.tool('101','propose_property_update',{code:'M-01',changes:{ownerPhone:'12345678901'}})).rejects.toThrow();
   await expect(s.tool('101','update_field_policy',{field:'images',required:false})).rejects.toThrow();
   await expect(s.tool('101','generate_inventory_report',{kind:'inventory',custom:'all owners'})).rejects.toThrow();
  }finally{await s.close();}
 });
 it('blocks spreadsheet exports for brokers and retains confirmed management exports',async()=>{
  const s=await createDemo();try{
   await expect(s.tool('101','request_authorized_export',{})).rejects.toThrow();
   expect(await s.pending('101')).toBeUndefined();
   const p=await s.tool('100','request_authorized_export',{});await s.confirm('100',p.pendingId);await s.drain();
   expect(s.messages.find(m=>m.media?.kind==='document')).toBeTruthy();
   const raw=xlsx([{name:'=HYPERLINK("bad")',price:2}]);const content=strFromU8(unzipSync(raw)['xl/worksheets/sheet1.xml']!);
   expect(content).toContain('inlineStr');expect(content).not.toContain('<f>');
  }finally{await s.close();}
 });
 it('turns a natural «send me the sheet» request into an export preview, not inventory cards',async()=>{
  const s=await createDemo();try{
   const before=s.modelInputs.length;
   const replies=await s.say('100','ممكن تبعتلي الشيت اللي انت شغال منو');
   const text=replies.join(' ');
   expect(text).toContain('معاينة إرسال');expect(text).not.toContain('الوحدة M-');
   expect(s.modelInputs.length).toBe(before);expect((await s.pending('100'))?.kind).toBe('export');
   const broker=(await s.say('101','ابعتلي الشيت')).join(' ');
   expect(broker).toMatch(/القائد.*النائب/);expect(await s.pending('101')).toBeUndefined();
  }finally{await s.close();}
 });
 it('keeps memory personal, confirms changes, and can revert to the previous version',async()=>{
  const s=await createDemo();try{
   const a=await s.tool('100','update_personal_memory',{value:'ردود مختصرة'});await s.confirm('100',a.pendingId);
   const b=await s.tool('100','update_personal_memory',{value:'استخدم العربية'});await s.confirm('100',b.pendingId);
   const undo=await s.tool('100','undo_personal_memory',{});await s.confirm('100',undo.pendingId);
   const rows=await s.db.query<{value:string}>('SELECT value FROM memory_versions ORDER BY created_at DESC LIMIT 1');expect(rows[0]!.value).toBe('ردود مختصرة');
  }finally{await s.close();}
 });
 it('does not offer external search when no approved search provider is configured',async()=>{
  const s=await createDemo();try{
   const internal=await s.tool('100','search_properties',{project:'الساحل الشمالي'});expect(internal.count).toBe(0);
   await expect(s.tool('100','request_external_search',{query:'شقق الساحل على Facebook وDubizzle'})).rejects.toThrow('البحث الخارجي غير مفعّل');
   expect(await s.pending('100')).toBeUndefined();
  }finally{await s.close();}
 });
 it('runs public external search only after confirmation and presents linked unverified results',async()=>{
  const s=await createDemo();try{
   const search=vi.fn(async()=>[{title:'عرض شقة على Dubizzle',url:'https://dubizzle.com.eg/property/example'}]);Object.assign(s.tools,{externalSearch:search});
   const internal=await s.tool('100','search_properties',{project:'الساحل الشمالي'});expect(internal.count).toBe(0);
   const proposal=await s.tool('100','request_external_search',{query:'شقق الساحل في Facebook وDubizzle'});expect(search).not.toHaveBeenCalled();
   await s.confirm('100',proposal.pendingId);await s.drain();expect(search).toHaveBeenCalledWith('شقق الساحل في Facebook وDubizzle');
   const answer=s.messages.map(m=>m.text).join('\n');expect(answer).toContain('غير مؤكدة');expect(answer).toContain('https://dubizzle.com.eg/property/example');expect(answer).not.toContain('"external"');
  }finally{await s.close();}
 });
 it('rejects contact data in an external query before creating a pending search',async()=>{
  const s=await createDemo();try{
   const search=vi.fn(async()=>[]);Object.assign(s.tools,{externalSearch:search});
   const internal=await s.tool('100','search_properties',{project:'الساحل الشمالي'});expect(internal.count).toBe(0);
   await expect(s.tool('100','request_external_search',{query:'شقة الساحل رقم المالك 01012345678'})).rejects.toThrow('مواصفات العقار العامة فقط');
   expect(search).not.toHaveBeenCalled();expect(await s.pending('100')).toBeUndefined();
  }finally{await s.close();}
 });
 it('uses an app-level monthly cap and does not call the provider after it is reached',async()=>{
  const s=await createDemo();try{
   const search=vi.fn(async()=>[{title:'شقة في Dubizzle',url:'https://dubizzle.com.eg/property/example'}]);
   Object.assign(s.tools,{externalSearch:search,monthlyExternalSearchLimit:1});
   await s.tool('100','search_properties',{project:'الساحل الشمالي'});
   const first=await s.tool('100','request_external_search',{query:'شقة في الساحل الشمالي'});await s.confirm('100',first.pendingId);
   await s.tool('100','search_properties',{project:'الساحل الشمالي'});
   const second=await s.tool('100','request_external_search',{query:'شقة في الساحل الشمالي'});
   await expect(s.confirm('100',second.pendingId)).rejects.toThrow('للحد الشهري الآمن');
   expect(search).toHaveBeenCalledTimes(1);
  }finally{await s.close();}
 });
});
