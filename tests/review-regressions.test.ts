import {describe,it,expect} from 'vitest';
import {createDemo} from '../src/testing.js';
import {TelegramAdapter} from '../src/telegram.js';
import {createRuntime} from '../src/runtime.js';
import {loadConfig} from '../src/config.js';
import {mkdtemp,rm,access} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';

describe('independent review regressions',()=>{
 it('rejects an authorization change during model completion before queueing the response',async()=>{
   const s=await createDemo();try{
    s.engine.model={complete:async()=>{await s.db.query("UPDATE employees SET role='broker' WHERE id='e0'");return {role:'assistant',content:'مالك تجريبي 1 رقم 01000000000'};}};
    await s.say('100','هات التفاصيل');expect(JSON.stringify(s.messages)).not.toContain('مالك تجريبي');
   }finally{await s.close();}
 });
 it('removes known owner values and contact numbers embedded in public text before the broker model',async()=>{
  const s=await createDemo();try{
   await s.manualEdit('M-01',{address:'مدينتي مالك تجريبي 1 رقم 01000000000'});await s.say('101','هات تفاصيل M-01');
   expect(JSON.stringify(s.modelInputs)).not.toContain('مالك تجريبي');expect(JSON.stringify(s.modelInputs)).not.toContain('01000000000');
   expect(JSON.stringify(s.messages)).not.toContain('01000000000');
  }finally{await s.close();}
 });
 it('quarantines an ambiguous Telegram delivery rather than resending it',async()=>{
  const s=await createDemo();try{
   s.engine.providers.set('mock',{channel:'mock',send:async()=>{const tg=new TelegramAdapter('test',s.media,async()=>{throw new Error('timeout after delivery');});await tg.api('sendMessage',{});}});
   await s.say('101','هات تفاصيل M-01');const rows=await s.db.query<{status:string}>('SELECT status FROM outbox');expect(rows[0]!.status).toBe('uncertain');
  }finally{await s.close();}
 });
 it('releases the local worker lock if integration startup fails',async()=>{
  const root=await mkdtemp(join(tmpdir(),'leader-fail-'));const path=join(root,'test.db');
  try{
   const c=loadConfig({DATABASE_URL:`sqlite:${path}`,INVENTORY_PROVIDER:'google',MODEL_PROVIDER:'openrouter',OPENROUTER_API_KEY:'dummy',OPENROUTER_MODEL:'paid-model',MODEL_REAL_DATA_APPROVED:'true',GOOGLE_DRIVE_FOLDER_ID:'folder',GOOGLE_INTEGRATION_EMAIL:'x@example.test',AUDIT_INGEST_SECRET:'secret',GOOGLE_SHEET_MAP:join(root,'missing.json')});
   await expect(createRuntime(c)).rejects.toThrow();await expect(access(`${path}.worker-lock`)).rejects.toThrow();
  }finally{await rm(root,{recursive:true,force:true});}
 });
 it('does not reveal archived property snapshots through broker change reports',async()=>{
  const s=await createDemo();try{
   const p=await s.tool('101','archive_property',{code:'M-01'});await s.confirm('101',p.pendingId);
   const report=await s.tool('101','generate_inventory_report',{kind:'changes'});expect(JSON.stringify(report)).not.toContain('عنوان تجريبي 1');
  }finally{await s.close();}
 });
});
