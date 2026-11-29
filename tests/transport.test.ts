import {describe,it,expect,vi} from 'vitest';
import {normalizeTelegram,validSecret,TelegramAdapter} from '../src/telegram.js';
import {createServer} from '../src/server.js';
import {loadConfig} from '../src/config.js';
import {createDemo} from '../src/testing.js';
import {retention} from '../src/maintenance.js';

describe('Telegram boundary',()=>{
 it('disables automatic previews so linked pages cannot bypass outbound contact filtering',async()=>{
  const calls:any[]=[];const tg=new TelegramAdapter('test',{} as any,async(_url,init)=>{calls.push(JSON.parse(String(init?.body)));return Response.json({ok:true,result:{}});});
  await tg.send('123',{text:'نتيجة خارجية https://dubizzle.com.eg/property/test'});
  expect(calls[0].link_preview_options).toEqual({is_disabled:true});expect(calls[0].protect_content).toBeUndefined();
 });
 it('lets ordinary replies be copied/shared but protects owner data in any digit form',async()=>{
  const calls:any[]=[];const tg=new TelegramAdapter('test',{} as any,async(_url,init)=>{calls.push(JSON.parse(String(init?.body)));return Response.json({ok:true,result:{}});});
  for(const text of ['شقة للبيع في مدينتي 120 م','اسم المالك: أحمد','الرقم 010 1234 5678','تواصل ٠١٠١٢٣٤٥٦٧٨'])await tg.send(String(calls.length),{text});
  expect(calls.map(c=>c.protect_content===true)).toEqual([false,true,true,true]);
 });
 it('drops groups, forged chat identities and bot senders',()=>{
   expect(normalizeTelegram({update_id:1,message:{from:{id:12},chat:{id:-1,type:'group'},text:'hi'}})).toBeNull();
   expect(normalizeTelegram({update_id:1,message:{from:{id:12},chat:{id:13,type:'private'},text:'hi'}})).toBeNull();
   expect(normalizeTelegram({update_id:1,message:{from:{id:12,is_bot:true},chat:{id:12,type:'private'}}})).toBeNull();
 });
 it('binds callbacks to their real sender, not embedded callback data',()=>{
   const n=normalizeTelegram({update_id:3,callback_query:{from:{id:12},data:'confirm:some-id',message:{chat:{id:12,type:'private'}}}});
   expect(n?.userId).toBe('12'); expect(n?.callback).toBe('confirm:some-id');
 });
 it('rejects absent or wrong webhook secrets',async()=>{
   expect(validSecret(undefined,'secret')).toBe(false);expect(validSecret('wrong','secret')).toBe(false);
   const s=await createDemo();const app=createServer(s.engine,loadConfig({CHANNEL:'telegram',TELEGRAM_BOT_TOKEN:'test',TELEGRAM_MODE:'webhook',TELEGRAM_WEBHOOK_SECRET:'a'.repeat(32),PUBLIC_BASE_URL:'https://example.invalid'}));
   try{
     expect((await app.inject({method:'POST',url:'/webhooks/telegram',payload:{update_id:1}})).statusCode).toBe(401);
     expect((await app.inject({method:'POST',url:'/webhooks/telegram',headers:{'x-telegram-bot-api-secret-token':'a'.repeat(32)},payload:{update_id:1,message:{from:{id:101},chat:{id:101,type:'private'},text:'hi'}}})).statusCode).toBe(200);
   }finally{await app.close();await s.close();}
 });
 it('does not expose bot token in thrown transport errors',async()=>{
   const token='123456:VERY_SECRET';const tg=new TelegramAdapter(token,{} as any,vi.fn().mockRejectedValue(new Error(`failed https://api.telegram.org/bot${token}/sendMessage`)));
   await expect(tg.api('sendMessage',{})).rejects.not.toThrow(token);
 });
 it('blocks real inventory with demo or free models',()=>{
   expect(()=>loadConfig({INVENTORY_PROVIDER:'google'})).toThrow();
   expect(()=>loadConfig({INVENTORY_PROVIDER:'google',MODEL_PROVIDER:'openrouter',OPENROUTER_API_KEY:'dummy',MODEL_REAL_DATA_APPROVED:'true',OPENROUTER_MODEL:'openrouter/free'})).toThrow();
 });
});

describe('security regression boundaries',()=>{
 it('invalidates queued private messages when role changes before delivery',async()=>{
   const s=await createDemo();try{
     await s.engine.handle({id:'private',channel:'mock',userId:'100',chatId:'100',chatType:'private',text:'هات تفاصيل M-01'});
     await s.db.query("UPDATE employees SET role='broker' WHERE id='e0'");
     await s.drain();expect(JSON.stringify(s.messages)).not.toContain('مالك تجريبي');
   }finally{await s.close();}
 });
 it('expires pending writes after exactly five minutes',async()=>{
   const s=await createDemo();try{
     await s.tool('100','propose_property_update',{code:'M-01',changes:{price:123}});const p=await s.pending('100');
     s.store.now=()=>p!.expires_at;
     await expect(s.confirm('100',p!.id)).rejects.toThrow();expect((await s.property('M-01')).price).not.toBe(123);
   }finally{await s.close();}
 });
 it('does not leak owner data through creation preview',async()=>{
   const s=await createDemo();try{
     await s.say('100','/owner');await s.say('100','مالك سري');await s.say('100','01000000000');
     await s.db.query('UPDATE captures SET images=? WHERE employee_id=?',[JSON.stringify(['fixture-house']),'e0']);
     const r=await s.tool('100','create_property',{project:'Madinaty',transaction:'sale',type:'apartment',address:'عنوان جديد',area:200,price:5000000,status:'available',paymentTerms:'نقدي'});
     expect(r.pendingId).toBeTruthy();expect(JSON.stringify(r)).not.toContain('مالك سري');expect(JSON.stringify(r)).not.toContain('01000000000');
   }finally{await s.close();}
 });
 it('does not expose old admin conversation history after downgrade',async()=>{
   const s=await createDemo();try{
     await s.say('100','هات تفاصيل M-01');s.modelInputs.length=0;
     await s.db.query("UPDATE employees SET role='broker' WHERE id='e0'");await s.say('100','هات تفاصيل M-02');
     expect(JSON.stringify(s.modelInputs)).not.toContain('مالك تجريبي');
   }finally{await s.close();}
 });
 it('retains audit longer than transcripts and purges expired drafts',async()=>{
   const s=await createDemo();try{
     await s.say('101','هات تفاصيل M-01');await s.tool('101','propose_property_update',{code:'M-01',changes:{status:'reserved'}});
     const now=s.store.now();s.store.now=()=>now+31*86400000;await retention(s.engine);
     expect(await s.db.query('SELECT * FROM sessions')).toHaveLength(0);expect(await s.db.query('SELECT * FROM inbox')).toHaveLength(0);
   }finally{await s.close();}
 });
});
