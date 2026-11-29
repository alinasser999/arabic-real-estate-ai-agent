import {describe,it,expect,vi} from 'vitest';
import {createDemo} from '../src/testing.js';
import {TelegramAdapter} from '../src/telegram.js';

describe('telegram typing indicator',()=>{
 it('sends sendChatAction typing for the authorized private chat',async()=>{
  const calls:{url:string;body:Record<string,unknown>}[]=[];
  const transport:typeof fetch=async(url,init)=>{
   calls.push({url:String(url),body:JSON.parse(String(init?.body))});
   return Response.json({ok:true,result:true});
  };
  const tg=new TelegramAdapter('synthetic-token',{} as any,transport);
  await tg.sendTyping('101');
  expect(calls).toHaveLength(1);expect(calls[0]!.url).toContain('/sendChatAction');
  expect(calls[0]!.body).toEqual({chat_id:'101',action:'typing'});
 });
 it('shows typing while an authorized employee turn is processed',async()=>{
  const s=await createDemo();try{
   const typing=vi.fn(async()=>{});
   const provider=s.engine.providers.get('mock')!;
   s.engine.providers.set('mock',{...provider,sendTyping:typing});
   const replies=await s.say('100','هات تفاصيل M-01');
   expect(typing).toHaveBeenCalled();expect(typing.mock.calls[0]?.[0]).toBe('100');
   expect(replies.join(' ')).toContain('M-01');
  }finally{await s.close();}
 });
 it('does not lose the reply when the typing call fails',async()=>{
  const s=await createDemo();try{
   const typing=vi.fn(async()=>{throw new Error('network');});
   const provider=s.engine.providers.get('mock')!;
   s.engine.providers.set('mock',{...provider,sendTyping:typing});
   const replies=await s.say('100','هات تفاصيل M-01');
   expect(typing).toHaveBeenCalled();expect(replies.join(' ')).toContain('M-01');
  }finally{await s.close();}
 });
 it('registers the typing action before the model turn starts',async()=>{
  const s=await createDemo();try{
   let typingFinished=false;const typing=vi.fn(async()=>{await new Promise(r=>setTimeout(r,30));typingFinished=true;});
   const provider=s.engine.providers.get('mock')!;
   s.engine.providers.set('mock',{...provider,sendTyping:typing});
   const original=s.engine.model;let modelSawTyping=false;
   s.engine.model={complete:async(messages,tools,options)=>{modelSawTyping=typingFinished;return original.complete(messages,tools,options);}};
   await s.say('100','هات تفاصيل M-01');
   expect(typing).toHaveBeenCalled();expect(modelSawTyping).toBe(true);
  }finally{await s.close();}
 });
});
