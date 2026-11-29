import {describe,it,expect,vi} from 'vitest';
import {BridgeReplayGuard,bridgeHeaders,NanobotBridgeClient} from '../src/nanobot-bridge.js';

describe('Nanobot bridge authentication',()=>{
  it('accepts an authenticated request once and rejects its replay',()=>{
    const secret='a'.repeat(40);const now=1_800_000_000_000;const body={turnId:'turn-1',action:'search_properties'};
    const headers=bridgeHeaders(secret,'POST','/internal/nanobot/tools',body,now);
    const guard=new BridgeReplayGuard();
    expect(guard.verify(secret,'POST','/internal/nanobot/tools',headers,body,now)).toBe(true);
    expect(guard.verify(secret,'POST','/internal/nanobot/tools',headers,body,now)).toBe(false);
  });

  it('rejects stale or body-tampered requests without consuming a fresh nonce',()=>{
    const secret='b'.repeat(40);const now=1_800_000_000_000;const body={turnId:'turn-1'};
    const headers=bridgeHeaders(secret,'POST','/internal/nanobot/run',body,now);
    const guard=new BridgeReplayGuard();
    expect(guard.verify(secret,'POST','/internal/nanobot/run',headers,{...body,turnId:'other'},now)).toBe(false);
    expect(guard.verify(secret,'POST','/internal/nanobot/run',headers,body,now-31_000)).toBe(false);
    expect(guard.verify(secret,'POST','/internal/nanobot/run',headers,body,now)).toBe(true);
  });

  it('fails startup when the authenticated sidecar rejects its tool configuration',async()=>{
    const secret='c'.repeat(40);const body={error:'invalid-tool-registry'};
    const headers=bridgeHeaders(secret,'RESPONSE','/configure',body);
    const transport=vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify(body),{headers}));
    const client=new NanobotBridgeClient('http://127.0.0.1:8765',secret,transport);
    await expect(client.configure([{type:'function',function:{name:'search_properties'}}])).rejects.toThrow('nanobot-bridge-configuration-rejected');
  });
});
