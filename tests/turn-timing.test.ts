import {describe,it,expect,vi} from 'vitest';
import {createDemo} from '../src/testing.js';
import {AllowlistedTelemetry} from '../src/observability.js';

describe('per-turn latency instrumentation',()=>{
  it('records total, model, tool, inventory, retrieval and first-emit timings without leaking content',async()=>{
    const s=await createDemo();
    const infoSpy=vi.spyOn(console,'info').mockImplementation(()=>{});
    const events:unknown[]=[];
    s.engine.telemetry=new AllowlistedTelemetry(event=>events.push(event),'test-only-salt');
    try{
      await s.say('101','عايز شقة في مدينتي');
      const timing=s.engine.lastTurnTiming;
      expect(timing).toBeDefined();
      expect(timing!.totalMs).toBeGreaterThan(0);
      expect(timing!.firstEmitMs).toBeGreaterThanOrEqual(0);
      expect(timing!.firstEmitMs!).toBeLessThanOrEqual(timing!.totalMs);
      expect(timing!.models.length).toBeGreaterThanOrEqual(1);
      expect(timing!.counts.modelCalls).toBe(timing!.models.length);
      expect(timing!.models[0]!.ms).toBeGreaterThanOrEqual(0);
      expect(timing!.tools.some(t=>t.name==='search_properties'&&t.ms>=0)).toBe(true);
      expect(timing!.counts.inventoryList).toBeGreaterThanOrEqual(1);
      expect(timing!.stages.inventoryList).toBeGreaterThanOrEqual(0);
      expect(timing!.stages.retrieveValues).toBeGreaterThanOrEqual(0);
      expect(timing!.stages.retrieveExamples).toBeGreaterThanOrEqual(0);

      const serialized=JSON.stringify(timing);
      expect(serialized).not.toMatch(/[\u0600-\u06FF]/u);
      expect(serialized).not.toMatch(/\b[A-Z]{1,5}-\d{1,8}\b/u);
      expect(serialized).not.toMatch(/(?<!\d)(?:\+?20)?0?1[0125]\d{8}(?!\d)/u);

      const logLine=infoSpy.mock.calls.map(call=>String(call[0])).find(line=>line.startsWith('turn-timing '));
      expect(logLine).toBe('turn-timing '+serialized);
      expect(events.some((e:any)=>e.stage==='turn_total'&&e.durationMs===timing!.totalMs)).toBe(true);
    }finally{
      infoSpy.mockRestore();
      await s.close();
    }
  });
});
