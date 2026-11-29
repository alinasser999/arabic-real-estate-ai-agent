import {describe,expect,it,vi} from 'vitest';
import {createDemo} from '../src/testing.js';
import {redactOwnerData} from '../src/security.js';
import type {ModelCallOptions} from '../src/types.js';

describe('T10 latency optimizations',()=>{
  it('does not rebuild ValueIndex or value/example embeddings on a second search in the same engine',async()=>{
    const embedSpy=vi.fn(async (texts:string[])=>texts.map(()=>[1,0,0]));
    const s=await createDemo();
    s.tools.knowledge={embedder:{embed:embedSpy}} as any;
    try{
      await s.say('101','عايز شقة في مدينتي');
      const firstCalls=embedSpy.mock.calls.length;
      const firstEmbeddedCount=embedSpy.mock.calls.reduce((sum,call)=>sum+call[0].length,0);
      expect(firstCalls).toBeGreaterThanOrEqual(2);
      expect(firstEmbeddedCount).toBeGreaterThan(10);
      expect(s.engine.lastTurnTiming?.stages['search.filter']).toBeGreaterThanOrEqual(0);
      expect(s.engine.lastTurnTiming?.stages['search.format']).toBeGreaterThanOrEqual(0);
      expect(s.engine.lastTurnTiming?.stages['search.emit']).toBeGreaterThanOrEqual(0);
      expect(s.engine.lastTurnTiming?.stages['search.memory']).toBeGreaterThanOrEqual(0);

      embedSpy.mockClear();
      await s.say('101','عايز فيلا في الرحاب');
      expect(embedSpy.mock.calls.length).toBe(2);
      expect(embedSpy.mock.calls.every(call=>call[0].length===1)).toBe(true);
    }finally{await s.close();}
  });

  it('passes effort low for post-tool summarization on a stats turn',async()=>{
    const calls:{options?:ModelCallOptions}[]=[];
    let step=0;
    const s=await createDemo({model:{complete:async (_messages,_tools,options)=>{
      calls.push({options});
      if(step++===0)return {role:'assistant',content:null,tool_calls:[{id:'s1',type:'function',function:{name:'inventory_stats',arguments:'{"project":"Madinaty","type":"شقة"}'}}]};
      return {role:'assistant',content:'متوسط السعر في مدينتي مناسب.'};
    }}});
    try{
      await s.say('100','احسب إحصائيات وأسعار الشقق في مدينتي بالتفصيل');
      expect(calls.length).toBe(2);
      expect(calls[1]!.options?.effort).toBe('low');
    }finally{await s.close();}
  });

  it('skips the post-tool model call when query_inventory returns a single simple count',async()=>{
    let calls=0;
    const s=await createDemo({model:{complete:async ()=>{
      calls++;
      return {role:'assistant',content:null,tool_calls:[{id:'q1',type:'function',function:{name:'query_inventory',arguments:'{"project":"Madinaty","metrics":[{"op":"count"}]}'}}]};
    }}});
    try{
      const [reply]=await s.say('100','كام شقة في مدينتي؟');
      expect(calls).toBe(1);
      expect(reply).toContain('العدد');
    }finally{await s.close();}
  });

  it('keeps redactOwnerData behavior intact with fast pre-filtering',async()=>{
    const s=await createDemo();
    try{
      const catalog=await s.inventory.list();
      const target=catalog[0]!;
      expect(redactOwnerData('Madinaty',catalog)).toBe('Madinaty');
      expect(redactOwnerData(`المالك ${target.ownerName} رقمه ${target.ownerPhone}`,catalog)).not.toContain(target.ownerName);
      expect(redactOwnerData(`المالك ${target.ownerName} رقمه ${target.ownerPhone}`,catalog)).not.toContain(target.ownerPhone);
    }finally{await s.close();}
  });
});
