import {afterEach,describe,it,expect} from 'vitest';
import {createDemo} from '../src/testing.js';
import {createServer} from '../src/server.js';
import {loadConfig} from '../src/config.js';
import {bridgeHeaders} from '../src/nanobot-bridge.js';

describe('Nanobot internal bridge routes',()=>{
  let demo:Awaited<ReturnType<typeof createDemo>>|undefined;
  let server:ReturnType<typeof createServer>|undefined;
  const secret='node-to-nanobot-test-secret-0123456789';
  const config=()=>loadConfig({CHANNEL:'telegram',TELEGRAM_BOT_TOKEN:'test-token',MODEL_PROVIDER:'nvidia_groq',NVIDIA_NIM_API_KEY:'nvidia-test',GROQ_API_KEY:'groq-test',OPENROUTER_API_KEY:'openrouter-test',MODEL_FREE_TIER_CONFIRMED:'true',NANOBOT_AGENT_ENABLED:'true',NANOBOT_BRIDGE_SECRET:secret,DATABASE_URL:'sqlite:work/nanobot-pilot/var/leader-test.db',MEDIA_DIR:'work/nanobot-pilot/var/media'});
  afterEach(async()=>{await server?.close();server=undefined;await demo?.close();demo=undefined;});

  it('rejects callbacks that are not signed by the local Nanobot process',async()=>{
    demo=await createDemo();demo.engine.setNanobotAgent({run:async()=>({content:'',toolsUsed:[]}),configure:async()=>({ready:true})} as any);server=createServer(demo.engine,config());
    const response=await server.inject({method:'POST',url:'/internal/nanobot/tools',payload:{turnId:'00000000-0000-4000-8000-000000000001',action:'search_properties',arguments:{}}});
    expect(response.statusCode).toBe(401);
  });

  it('rejects a signed callback for a turn that is no longer active',async()=>{
    demo=await createDemo();demo.engine.setNanobotAgent({run:async()=>({content:'',toolsUsed:[]}),configure:async()=>({ready:true})} as any);server=createServer(demo.engine,config());
    const payload={turnId:'00000000-0000-4000-8000-000000000001',action:'search_properties',arguments:{}};
    const response=await server.inject({method:'POST',url:'/internal/nanobot/tools',headers:bridgeHeaders(secret,'POST','/internal/nanobot/tools',payload),payload});
    expect(response.statusCode,response.body).toBe(200);
    expect(JSON.parse(response.body).error).toBe('جلسة Nanobot غير نشطة.');
    expect(response.headers['x-leader-signature']).toBeTruthy();
  });
});
