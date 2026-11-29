import {describe,it,expect} from 'vitest';
import {createDemo} from '../src/testing.js';
// The model once copied a prompt example code (M-120) instead of the unit the user asked about (M-111).
describe('explicit unit code guard',()=>{
 it('get_property_details uses the code the user wrote, not a different model-supplied code',async()=>{
  const s=await createDemo();try{
   const employee=await s.store.employee({channel:'mock',userId:'100'});
   const ctx=s.engine.context({id:'code-guard',channel:'mock',userId:'100',chatId:'100',chatType:'private',text:'هو اسم المالك بتاع M-02؟'},employee);
   const result=await s.tools.call(ctx,'get_property_details',{code:'M-01'});
   expect(result.code).toBe('M-02');
  }finally{await s.close();}
 });
 it('keeps the model code when the user named no code',async()=>{
  const s=await createDemo();try{
   const employee=await s.store.employee({channel:'mock',userId:'100'});
   const ctx=s.engine.context({id:'code-guard-2',channel:'mock',userId:'100',chatId:'100',chatType:'private',text:'والتانية مساحتها كام؟'},employee);
   const result=await s.tools.call(ctx,'get_property_details',{code:'M-03'});
   expect(result.code).toBe('M-03');
  }finally{await s.close();}
 });
});
import {unitCodeMentions} from '../src/intent-routing.js';
// English/Franco words before a number were read as unit codes («under 4 million» → UNDER-4), routing searches to unit details.
it('does not read English or Franco words before a number as unit codes',()=>{
 for(const s of ['Find a 2-bedroom apartment in Southmeed under 4 million.','Actually make that 3 bedrooms.','tab 3 rooms'])expect(unitCodeMentions(s)).toEqual([]);
 expect(unitCodeMentions('الأوفر بتاعة m 947؟')).toEqual(['M-947']);
 expect(unitCodeMentions('sm 2')).toEqual(['SM-2']);
 expect(unitCodeMentions('AMX-1237')).toEqual(['AMX-1237']);
});
it('project name EL - Tgamo3 is not a unit code',()=>{
 expect(unitCodeMentions('كام وحدة في EL - Tgamo3 سعرها أقل من 5 مليون؟')).toEqual([]);
 expect(unitCodeMentions('هات تفاصيل AMX-944 و Ce-3')).toEqual(['AMX-944','CE-3']);
});
