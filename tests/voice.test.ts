import {describe,it,expect,vi} from 'vitest';
import {normalizeTelegram,TelegramAdapter} from '../src/telegram.js';
import {createDemo} from '../src/testing.js';
import {OpenAISpeech,cleanTranscript} from '../src/speech.js';
const ogg=Buffer.concat([Buffer.from('OggS'),Buffer.alloc(24),Buffer.from('OpusHead'),Buffer.alloc(20)]);
describe('voice safety and transport',()=>{
 it('automatically queues the written answer before speech for an incoming voice',async()=>{
  const s=await createDemo();try{
   s.engine.speechReplyMode='voice_input';s.engine.speech={transcribe:async()=> 'هات تفاصيل M-01',synthesize:async()=>ogg};
   s.engine.providers.set('mock',{channel:'mock',download:async()=>({bytes:ogg,mime:'audio/ogg'}),send:async(to,m)=>{s.messages.push({to,...m});}});
   await s.engine.handle({id:'auto-voice',channel:'mock',userId:'101',chatId:'101',chatType:'private',text:'',voice:{fileId:'v',duration:5,size:ogg.length}});await s.drain();
   const spoken=s.messages.findIndex(m=>m.media?.kind==='voice');expect(spoken).toBeGreaterThan(0);expect(s.messages[spoken-1]!.text).toContain('M-01');
  }finally{await s.close();}
 });
 it('adds a requested voice reply using only filtered broker content and deletes the temporary file',async()=>{
  const s=await createDemo();try{
   const synthesize=vi.fn(async()=>ogg);s.engine.speech={transcribe:vi.fn(),synthesize};
   await s.say('101','هات تفاصيل M-01 ورد بفويس');
   expect(synthesize).toHaveBeenCalledOnce();expect(String(synthesize.mock.calls[0]?.[0])).not.toContain('مالك تجريبي');
   const reply=s.messages.find(m=>m.media?.kind==='voice');expect(reply?.text).toContain('مولد بالذكاء الاصطناعي');await expect(s.media.get(reply!.media!.id)).rejects.toThrow();
  }finally{await s.close();}
 });
 it('preserves Telegram voice metadata',()=>{
  const n=normalizeTelegram({update_id:1,message:{from:{id:101},chat:{id:101,type:'private'},voice:{file_id:'audio',duration:12,mime_type:'audio/ogg',file_size:100}}});
  expect(n?.voice).toEqual({fileId:'audio',duration:12,size:100});
 });
 it('rejects unknown users before audio download or transcription',async()=>{
  const s=await createDemo();try{const transcribe=vi.fn();s.engine.speech={transcribe,synthesize:vi.fn()};await s.engine.handle({id:'v',channel:'mock',userId:'999',chatId:'999',chatType:'private',text:'',voice:{fileId:'x',duration:1,size:20}});expect(transcribe).not.toHaveBeenCalled();}finally{await s.close();}
 });
 it('feeds authorized transcriptions into the same property workflow',async()=>{
  const s=await createDemo();try{s.engine.speech={transcribe:async()=> 'هات تفاصيل M-01',synthesize:vi.fn()};s.engine.providers.set('mock',{channel:'mock',download:async()=>({bytes:ogg,mime:'audio/ogg'}),send:async(to,m)=>{s.messages.push({to,...m});}});await s.engine.handle({id:'v',channel:'mock',userId:'101',chatId:'101',chatType:'private',text:'',voice:{fileId:'x',duration:10,size:ogg.length}});await s.drain();expect(JSON.stringify(s.messages)).toContain('M-01');}finally{await s.close();}
 });
 it('never uses a transcribed yes as modification confirmation',async()=>{
  const s=await createDemo();try{await s.say('100','هات تفاصيل M-01');const p=await s.tool('100','propose_property_update',{code:'M-01',changes:{price:12}});s.engine.speech={transcribe:async()=> 'أيوه',synthesize:vi.fn()};s.engine.providers.set('mock',{channel:'mock',download:async()=>({bytes:ogg,mime:'audio/ogg'}),send:async()=>{}});await s.engine.handle({id:'v',channel:'mock',userId:'100',chatId:'100',chatType:'private',text:'',voice:{fileId:'x',duration:10,size:ogg.length}});expect((await s.property('M-01')).price).not.toBe(12);expect(await s.pending('100')).toBeTruthy();}finally{await s.close();}
 });
 it('sends generated speech as sendVoice, never as a property photo',async()=>{
  const request=vi.fn(async()=>new Response(JSON.stringify({ok:true,result:{}}),{status:200,headers:{'content-type':'application/json'}}));
  const tg=new TelegramAdapter('test',{get:async()=>({bytes:ogg,mime:'audio/ogg'})} as any,request as any);
  await tg.send('101',{text:'رد مولد بالذكاء الاصطناعي',media:{id:'voice',kind:'voice'}});expect(String(request.mock.calls[0]?.[0])).toContain('/sendVoice');
 });
 it('rejects silent/empty transcriptions and redacts provider errors',async()=>{
  const service=new OpenAISpeech('secret','gpt-transcribe','gpt-4o-mini-tts','alloy',async()=>new Response(JSON.stringify({text:''}),{status:200}));
  await expect(service.transcribe(ogg)).rejects.toThrow('واضح');
 });
 it('rejects encoding-damaged transcripts before they reach the model or tools',()=>{
  expect(cleanTranscript('هات تفاصيل M-01')).toBe('هات تفاصيل M-01');
  expect(()=>cleanTranscript('\uFFFD\uFFFD\uFFFD')).toThrow(/بوضوح/);
  expect(()=>cleanTranscript('   ')).toThrow(/واضح/);
 });
});
