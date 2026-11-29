import {describe,it,expect} from 'vitest';
import {createDemo} from '../src/testing.js';
import type {Model,ModelMessage} from '../src/types.js';

describe('in-process evaluation harness',()=>{
 it('accepts an injected model and captures its tool calls and responses',async()=>{
  const seen:ModelMessage[][]=[];
  const model:Model={complete:async(messages)=>{
   seen.push(structuredClone(messages));
   return {role:'assistant',content:null,tool_calls:[{id:'search-1',type:'function',function:{name:'search_properties',arguments:JSON.stringify({project:'Madinaty',transaction:'sale',maxPrice:3500000})}}]};
  }};
  const s=await createDemo({model});
  try{
   const replies=await s.say('101','هات شقق للبيع تحت ٣٫٥ مليون');
   expect(seen.length).toBeGreaterThan(0);
   expect(s.modelInputs.length).toBe(seen.length);
   expect(s.modelOutputs.some(x=>x.tool_calls?.[0]?.function.name==='search_properties')).toBe(true);
   expect(replies.join('\n')).toContain('M-03');
  }finally{await s.close();}
 });

 it('reuses the injected model and conversation state across sequential messages',async()=>{
  const model:Model={complete:async(messages)=>{
   const input=messages.at(-1)?.content??'';
   const code=input.includes('تفاصيل الأولى')?'M-03':undefined;
   return code
    ?{role:'assistant',content:null,tool_calls:[{id:'detail-1',type:'function',function:{name:'get_property_details',arguments:JSON.stringify({code})}}]}
    :{role:'assistant',content:null,tool_calls:[{id:'search-1',type:'function',function:{name:'search_properties',arguments:JSON.stringify({maxPrice:3600000})}}]};
  }};
  const s=await createDemo({model});
  try{
   await s.say('101','هات شقق للبيع تحت ٣٫٦ مليون');
   const second=await s.say('101','تفاصيل الأولى');
   expect(second.length).toBeGreaterThan(0);
   expect(s.modelInputs.some(ms=>ms.some(m=>m.role==='tool'&&String(m.content).includes('"code":"M-05"')))).toBe(true);
   expect(s.modelOutputs.filter(x=>x.tool_calls?.length).length).toBeGreaterThanOrEqual(2);
  }finally{await s.close();}
 });

 it('runs a synthetic image update through the inbound message path',async()=>{
  const s=await createDemo();
  try{
   await s.receive({id:'photo-test',channel:'mock',userId:'101',chatId:'101',chatType:'private',text:'',photoId:'synthetic-photo'});
   const [capture]=await s.db.query<{images:string}>('SELECT images FROM captures WHERE employee_id=?',['e1']);
   expect(JSON.parse(capture!.images)).toHaveLength(1);
   expect(s.messages.map(message=>message.text).join(' ')).toContain('حفظ صورة الوحدة');
  }finally{await s.close();}
 });
});
