import {afterEach,describe,it,expect,vi} from 'vitest';
import {createDemo} from '../src/testing.js';
import type {NanobotBridgeClient} from '../src/nanobot-bridge.js';
import {FreeFallbackModel} from '../src/free-model.js';

describe('Nanobot candidate ingress',()=>{
  let demo:Awaited<ReturnType<typeof createDemo>>|undefined;
  afterEach(async()=>{await demo?.close();demo=undefined;});

  it('keeps broker owner contact input out of the bridge',async()=>{
    demo=await createDemo();
    await demo.store.addEmployee({id:'telegram-broker',name:'Broker',role:'broker',active:true,permissions:[]},'telegram','10001');
    const run=vi.fn(async()=>({content:'تمام، كمل باقي بيانات الوحدة وارفع صورها.',toolsUsed:[]}));
    demo.engine.setNanobotAgent({run,configure:vi.fn()} as unknown as NanobotBridgeClient);

    await demo.engine.handle({id:'tg-1',channel:'telegram',userId:'10001',chatId:'10001',chatType:'private',text:'عندي شقة 200 متر سعرها 5 مليون في مدينتي. المالك محمد ورقمه 01012345678'});

    expect(run).not.toHaveBeenCalled();
    expect(await demo.db.query('SELECT employee_id FROM captures WHERE employee_id=?',['telegram-broker'])).toHaveLength(0);
    expect(JSON.stringify(await demo.db.query('SELECT content FROM transcripts'))).not.toContain('01012345678');
  });

  it('returns broker property details without protected owner fields to Nanobot',async()=>{
    demo=await createDemo();
    await demo.store.addEmployee({id:'telegram-broker',name:'Broker',role:'broker',active:true,permissions:[]},'telegram','10001');
    let details:unknown;
    const run=vi.fn(async(request:any)=>{
      details=await demo!.engine.executeNanobotTool({turnId:request.turnId,action:'get_property_details',arguments:{code:'M-01'}});
      return {content:'تمام.',toolsUsed:['get_property_details']};
    });
    demo.engine.setNanobotAgent({run,configure:vi.fn()} as unknown as NanobotBridgeClient);

    await demo.engine.handle({id:'tg-private-1',channel:'telegram',userId:'10001',chatId:'10001',chatType:'private',text:'هات تفاصيل الوحدة M-01'});

    expect(JSON.stringify(details)).not.toContain('ownerName');
    expect(JSON.stringify(details)).not.toContain('ownerPhone');
    expect(JSON.stringify(details)).not.toContain('مالك تجريبي 1');
  });

  it('keeps the selected fallback provider across Nanobot tool iterations',async()=>{
    const toolCall=Response.json({choices:[{finish_reason:'tool_calls',message:{role:'assistant',content:null,tool_calls:[{id:'call-1',type:'function',function:{name:'leader_search_properties',arguments:'{}'}}]}}]});
    const transport=vi.fn<typeof fetch>().mockResolvedValueOnce(new Response('',{status:429})).mockResolvedValueOnce(toolCall).mockResolvedValueOnce(Response.json({choices:[{finish_reason:'stop',message:{role:'assistant',content:'تمام'}}]}));
    demo=await createDemo({model:new FreeFallbackModel('g','q',{transport})});
    await demo.store.addEmployee({id:'telegram-broker',name:'Broker',role:'broker',active:true,permissions:[]},'telegram','10001');
    const run=vi.fn(async(request:any)=>{
      const first=await demo!.engine.completeNanobotTurn({turnId:request.turnId,messages:request.messages,...(request.requiredTool?{requiredTool:`leader_${request.requiredTool}`}:{})});
      const messages=[...request.messages,first,{role:'tool' as const,tool_call_id:first.tool_calls![0]!.id,content:'{"count":0}'}];
      const second=await demo!.engine.completeNanobotTurn({turnId:request.turnId,messages});
      return {content:second.content??'',toolsUsed:[]};
    });
    demo.engine.setNanobotAgent({run,configure:vi.fn()} as unknown as NanobotBridgeClient);

    await demo.engine.handle({id:'tg-2',channel:'telegram',userId:'10001',chatId:'10001',chatType:'private',text:'عايز شقة'});

    expect(run).toHaveBeenCalledOnce();
    const outbox=await demo.db.query<{body:string}>('SELECT body FROM outbox ORDER BY created_at DESC LIMIT 1');
    expect(transport.mock.calls.length,JSON.stringify(outbox.map(row=>JSON.parse(row.body)))).toBe(3);
    expect(transport.mock.calls.map(call=>new URL(String(call[0])).hostname)).toEqual(['integrate.api.nvidia.com','api.groq.com','api.groq.com']);
  });
});
