import {describe,it,expect} from 'vitest';
import {createDemo} from '../src/testing.js';
describe('pending preview cancel, supersede and no-diff',()=>{
 it('cancels a pending preview on a verbal «لا استنى» without calling the model',async()=>{
  const s=await createDemo();try{
   await s.say('100','هات تفاصيل M-01');const p=await s.tool('100','propose_property_update',{code:'M-01',changes:{view:'وايد جاردن'}});
   const before=s.modelInputs.length;
   const replies=(await s.say('100','لا استنى')).join(' ');
   expect(replies).toContain('تم إلغاء معاينة');expect(await s.pending('100')).toBeUndefined();
   expect(s.modelInputs.length).toBe(before);
   expect(await s.db.query("SELECT status FROM pending WHERE id=?",[p.pendingId])).toEqual([{status:'cancelled'}]);
   expect((await s.property('M-01')).view).not.toBe('وايد جاردن');
  }finally{await s.close();}
 });
 it('does not treat a long message that starts with «لا» as a cancel',async()=>{
  const s=await createDemo();try{
   await s.say('100','هات تفاصيل M-01');const p=await s.tool('100','propose_property_update',{code:'M-01',changes:{view:'وايد جاردن'}});
   const replies=(await s.say('100','لا مش عايز الشقة دي، ورّيني شقق في المعادي')).join(' ');
   expect(replies).not.toContain('تم إلغاء معاينة');expect((await s.pending('100'))?.id).toBe(p.pendingId);
  }finally{await s.close();}
 });
 it('supersedes a pending preview when a new edit is requested',async()=>{
  const s=await createDemo();try{
   await s.say('100','هات تفاصيل M-01');const first=await s.tool('100','propose_property_update',{code:'M-01',changes:{view:'وايد جاردن'}});
   const second=await s.tool('100','propose_property_update',{code:'M-01',changes:{price:3200000}});
   expect(second.pendingId).not.toBe(first.pendingId);
   expect((await s.pending('100'))?.id).toBe(second.pendingId);
   expect(await s.db.query("SELECT status FROM pending WHERE id=?",[first.pendingId])).toEqual([{status:'cancelled'}]);
  }finally{await s.close();}
 });
 it('gives no preview or pending operation when the requested value already matches',async()=>{
  const s=await createDemo();try{
   await expect(s.tool('100','propose_property_update',{code:'M-01',changes:{price:3100000}})).rejects.toThrow(/مفيش تعديل/);
   expect(await s.pending('100')).toBeUndefined();
  }finally{await s.close();}
 });
});
