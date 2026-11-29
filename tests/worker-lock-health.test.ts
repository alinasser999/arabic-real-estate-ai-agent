import {afterEach,describe,it,expect} from 'vitest';
import {spawnSync} from 'node:child_process';
import {mkdtemp,rm,writeFile,readFile,utimes} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {acquireWorkerLock} from '../src/runtime.js';
import {pollHealth,pollStalled} from '../src/health.js';

afterEach(()=>{for(const key of Object.keys(pollHealth))delete (pollHealth as Record<string,unknown>)[key];});

describe('worker lock recovery',()=>{
 it('reclaims a lock left behind by a dead process',async()=>{
  const root=await mkdtemp(join(tmpdir(),'leader-lock-'));const path=join(root,'leader.db.worker-lock');
  try{
   const dead=spawnSync(process.execPath,['-e','0']).pid!;
   await writeFile(path,String(dead));
   const file=await acquireWorkerLock(path);await file.close();
   expect(await readFile(path,'utf8')).toBe(String(process.pid));
  }finally{await rm(root,{recursive:true,force:true});}
 });
 it('keeps a lock held by a live process',async()=>{
  const root=await mkdtemp(join(tmpdir(),'leader-lock-'));const path=join(root,'leader.db.worker-lock');
  try{
   await writeFile(path,String(process.pid));
   await expect(acquireWorkerLock(path)).rejects.toThrow('Worker lock exists');
   expect(await readFile(path,'utf8')).toBe(String(process.pid));
  }finally{await rm(root,{recursive:true,force:true});}
 });
 it('does not reclaim a fresh half-written lock, but reclaims an old one',async()=>{
  const root=await mkdtemp(join(tmpdir(),'leader-lock-'));const path=join(root,'leader.db.worker-lock');
  try{
   await writeFile(path,'');
   await expect(acquireWorkerLock(path)).rejects.toThrow('Worker lock exists');
   const old=new Date(Date.now()-60000);await utimes(path,old,old);
   const file=await acquireWorkerLock(path);await file.close();
  }finally{await rm(root,{recursive:true,force:true});}
 });
});

describe('poll heartbeat',()=>{
 it('is not stalled before polling starts',()=>{
  expect(pollStalled(1e12)).toBe(false);
 });
 it('reports stalled only after the threshold without a successful poll',()=>{
  pollHealth.startedAt=1000;
  expect(pollStalled(1000+119000)).toBe(false);
  expect(pollStalled(1000+121000)).toBe(true);
  pollHealth.lastOkAt=200000;
  expect(pollStalled(200000+60000)).toBe(false);
  expect(pollStalled(200000+121000)).toBe(true);
 });
});
