import {describe,it,expect} from 'vitest';
import {explicitCreatePhase,explicitSaleService,isPropertyCreationRequest,mergeCreatePhase} from '../src/engine.js';
import {normalizePropertyValues} from '../src/tools.js';
import {createDemo} from '../src/testing.js';

describe('add unit regressions',()=>{
 it('extracts explicit B phases without treating hyphenated unit codes as phases',()=>{
  for(const text of ['B3','المرحلة B4','فيز B6','phase B11'])expect(explicitCreatePhase(text)).toMatch(/^B\d+$/);
  for(const text of ['M-12','N-05','SM-02','R-03','Ce-04','T-02'])expect(explicitCreatePhase(text)).toBeUndefined();
  expect(mergeCreatePhase({project:'Madinaty'},'الوحدة فيز B6')).toMatchObject({phase:'B6'});
  expect(mergeCreatePhase({phase:'B2'},'المرحلة B6').phase).toBe('B2');
 });
 it('routes unit additions for penthouses, chalets and duplexes to creation',()=>{
  for(const text of ['سجل بنتهاوس للبيع','ضيف شاليه للبيع','ضيف دوبلكس للبيع'])expect(isPropertyCreationRequest(text)).toBe(true);
 });
 it('maps only clear type synonyms and preserves distinct unit types and descriptors',()=>{
  const catalog=[{type:'فيلا'} as any,{type:'دوبلكس'} as any,{type:'بنتهاوس'} as any,{type:'شقة'} as any];
  expect(normalizePropertyValues({type:'villa'},catalog).type).toBe('فيلا');
  expect(normalizePropertyValues({type:'duplex'},catalog).type).toBe('دوبلكس');
  expect(normalizePropertyValues({type:'penthouse'},catalog).type).toBe('بنتهاوس');
  expect(normalizePropertyValues({type:'ستوديو'},catalog).type).toBe('ستوديو');
  expect(normalizePropertyValues({type:'studio'},[{type:'استوديو'} as any]).type).toBe('استوديو');
  expect(normalizePropertyValues({type:'شقة بحديقة'},catalog).type).toBe('شقة بحديقة');
  expect(normalizePropertyValues({view:'حديقة',finishing:'لوكس'},[{view:'حديقة',finishing:'لوكس'} as any])).toMatchObject({view:'حديقة',finishing:'لوكس'});
 });
 it('captures explicit service with the latest correction and supplies payment terms',()=>{
  expect(explicitSaleService('الخدمة بيع قسط')).toBe('بيع قسط');
  expect(explicitSaleService('كاش؟ لا بيع قسط')).toBe('بيع قسط');
  expect(explicitSaleService('بيع قسط؟ لا قصدي كاش')).toBe('بيع كاش');
 });
 it('canonicalizes project aliases and normalizes owner phone values',()=>{
  expect(normalizePropertyValues({project:'مدينتي',ownerPhone:'010 1234 5678'})).toMatchObject({project:'Madinaty',ownerPhone:'01012345678'});
  expect(normalizePropertyValues({project:'نور سيتي'}).project).toBe('NouR');
  expect(normalizePropertyValues({project:'التجمع الخامس'}).project).toBe('EL - Tgamo3');
  for(const [alias,name] of [['مدينتي','Madinaty'],['نور سيتي','NouR'],['ساوث ميد','Southmeed'],['الرحاب','Elrehab'],['سيليا','Celia'],['التجمع الخامس','EL - Tgamo3']])expect(normalizePropertyValues({project:alias}).project).toBe(name);
 });
 it('carries director-only locally captured owner details into the draft',async()=>{
  const sys=await createDemo();
  try{
   await sys.say('100','ضيف شقة في سيليا، المالك محمد ورقمه 01012345678');
   await sys.receive({id:'owner-photo',channel:'mock',userId:'100',chatId:'100',chatType:'private',text:'',photoId:'synthetic-photo'});
   await sys.tool('100','create_property',{project:'Madinaty',transaction:'sale',type:'شقة',address:'اختبار',area:100,price:1000000,status:'available',paymentTerms:'كاش'});
   const pending=await sys.pending('100');
   const payload=JSON.parse(pending!.payload);
   expect(payload.next).toMatchObject({ownerName:'محمد',ownerPhone:'01012345678'});
  }finally{await sys.close();}
 });
});
