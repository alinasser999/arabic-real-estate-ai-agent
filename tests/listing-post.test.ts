import {describe,it,expect} from 'vitest';
import {createDemo} from '../src/testing.js';

describe('ready-to-post listings',()=>{
 it('routes a clear request to the tool and does not rewrite the separately sent post',async()=>{
  const s=await createDemo();try{
   let calls=0;let system='';const toolCalls:{name:string;args:any}[]=[];
   const original=s.tools.call.bind(s.tools);
   s.tools.call=async(ctx,name,args)=>{toolCalls.push({name,args});return original(ctx,name,args);};
   const prev=s.engine.model;
   s.engine.model={complete:async(messages,tools,options)=>{calls++;system=messages[0]?.content??'';return prev.complete(messages,tools,options);}};
   const replies=await s.say('101','اعملي بوست للوحدة M-01');
   expect(toolCalls).toContainEqual({name:'generate_listing_post',args:{code:'M-01'}});expect(system).toContain('send the returned post text verbatim');expect(calls).toBe(1);
   expect(replies[0]).toContain('3,100,000 ج.م');expect(s.messages[1]?.media?.kind).toBe('photo');
  }finally{await s.close();}
 });

 it('builds safe Arabic and English posts for brokers and admins, then queues photos',async()=>{
  const s=await createDemo();try{
   await s.manualEdit('M-01',{ownerName:'مالك سري للاختبار',ownerPhone:'01123456789',privateNotes:'ملاحظة داخلية للاختبار',address:'مالك سري للاختبار في شارع الاختبار',finishing:'ملاحظة داخلية للاختبار'});
   const broker=await s.store.employee({channel:'mock',userId:'101'});
   const arabicContext=s.engine.context({id:'listing-ar',channel:'mock',userId:'101',chatId:'101',chatType:'private',text:'اعملي بوست للوحدة M-01'},broker);
   const arabic=await s.tools.call(arabicContext,'generate_listing_post',{code:'M-01'});
   expect(arabic).toMatchObject({language:'ar',platform:'whatsapp',photosQueued:1});
   expect(arabic.post).toContain('3,100,000 ج.م');expect(arabic.post).toContain('105 م²');expect(arabic.post).toContain('للتواصل كلمنا');
   await s.drain();expect(s.messages[0]?.text).toBe(arabic.post);expect(s.messages[1]?.media?.kind).toBe('photo');

   await s.manualEdit('M-01',{images:Array.from({length:12},(_,index)=>`photo-${index}`)});
   const admin=await s.store.employee({channel:'mock',userId:'100'});
   const englishContext=s.engine.context({id:'listing-en',channel:'mock',userId:'100',chatId:'100',chatType:'private',text:'post for M-01 in English on Facebook'},admin);
   const english=await s.tools.call(englishContext,'generate_listing_post',{code:'M-01'});
   expect(english).toMatchObject({language:'en',platform:'facebook',photosQueued:10});
   expect(english.post).toContain('3,100,000 ج.م (EGP)');expect(english.post).toContain('105 m²');expect(english.post).toContain('#مدينتي');
   for(const value of [arabic,english]){
    const serialized=JSON.stringify(value);expect(serialized).not.toContain('مالك سري للاختبار');expect(serialized).not.toContain('01123456789');expect(serialized).not.toContain('ملاحظة داخلية للاختبار');
   }
   await s.drain();const delivered=s.messages.slice(2);expect(delivered[0]?.text).toBe(english.post);expect(delivered.filter(message=>message.photoAlbum)).toHaveLength(1);expect(delivered[1]?.photoAlbum).toHaveLength(10);
   expect(JSON.stringify(s.messages)).not.toContain('مالك سري للاختبار');expect(JSON.stringify(s.messages)).not.toContain('01123456789');expect(JSON.stringify(s.messages)).not.toContain('ملاحظة داخلية للاختبار');
  }finally{await s.close();}
 });

 it('refuses sold and archived units before sending a post or photos',async()=>{
  const s=await createDemo();try{
   await s.manualEdit('M-01',{status:'sold'});
   const broker=await s.store.employee({channel:'mock',userId:'101'});
   const context=(id:string,code:string)=>s.engine.context({id,channel:'mock',userId:'101',chatId:'101',chatType:'private',text:`بوست للوحدة ${code}`},broker);
   await expect(s.tools.call(context('sold-post','M-01'),'generate_listing_post',{code:'M-01'})).rejects.toThrow('الوحدة مباعة');
   await expect(s.tools.call(context('archived-post','M-20'),'generate_listing_post',{code:'M-20'})).rejects.toThrow('الوحدة مؤرشفة');
   await s.drain();expect(s.messages).toEqual([]);
  }finally{await s.close();}
 });
});
