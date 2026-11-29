import {describe,it,expect} from 'vitest';
import {AllowlistedTelemetry} from '../src/observability.js';
import {createDemo} from '../src/testing.js';
import {loadConfig} from '../src/config.js';

describe('metadata-only telemetry boundary',()=>{
 it('keeps self-hosted tracing opt-in and rejects incomplete or production configuration',()=>{
  expect(loadConfig({}).LANGFUSE_ENABLED).toBe('false');
  const valid={LANGFUSE_ENABLED:'true',LANGFUSE_PUBLIC_KEY:'pk-test',LANGFUSE_SECRET_KEY:'sk-test',LANGFUSE_BASE_URL:'http://127.0.0.1:3000'};
  expect(loadConfig(valid).LANGFUSE_ENABLED).toBe('true');
  expect(()=>loadConfig({...valid,LANGFUSE_SECRET_KEY:''})).toThrow();
  expect(()=>loadConfig({...valid,NODE_ENV:'production'})).toThrow();
  expect(()=>loadConfig({...valid,LANGFUSE_BASE_URL:'https://cloud.example'})).toThrow();
 });

 it('hashes employee identifiers and drops transcripts, prompts, raw tool arguments and private fields',()=>{
  const events:unknown[]=[];const telemetry=new AllowlistedTelemetry(event=>events.push(event),'test-only-salt');
  const alias=telemetry.employeeAlias('employee-123');
  telemetry.record({employeeAlias:alias,channel:'mock',model:'DemoModel',stage:'model_completion',durationMs:12.5,toolName:'search_properties',resultCount:2,
   transcript:'private conversation',prompt:'private model prompt',toolArguments:{ownerPhone:'01000000000'},ownerName:'synthetic owner'});
  expect(alias).not.toContain('employee-123');expect(telemetry.employeeAlias('employee-123')).toBe(alias);
  expect(events).toEqual([{employeeAlias:alias,channel:'mock',model:'DemoModel',stage:'model_completion',durationMs:12.5,toolName:'search_properties',resultCount:2}]);
  expect(JSON.stringify(events)).not.toContain('01000000000');
 });

 it('rejects invalid metadata instead of forwarding arbitrary strings',()=>{
  const events:unknown[]=[];const telemetry=new AllowlistedTelemetry(event=>events.push(event),'test-only-salt');
  telemetry.record({employeeAlias:'not-a-hash',channel:'mock',model:'secret-provider-url',stage:'model_completion',durationMs:12,toolName:'search_properties'});
  expect(events).toEqual([]);
 });

 it('records an agent turn through the allowlist without sending property contacts or message text',async()=>{
  const events:unknown[]=[];const telemetry=new AllowlistedTelemetry(event=>events.push(event),'test-only-salt');const s=await createDemo();
  try{
   s.engine.telemetry=telemetry;
   await s.say('101','هات تفاصيل M-01');
   const privateProperty=await s.property('M-01');const traceJson=JSON.stringify(events);
   expect(events.length).toBeGreaterThan(0);expect(traceJson).not.toContain(privateProperty.ownerName);expect(traceJson).not.toContain(privateProperty.ownerPhone);expect(traceJson).not.toContain('هات تفاصيل M-01');
  }finally{await s.close();}
 });
});
