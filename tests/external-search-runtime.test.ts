import {afterEach,describe,it,expect} from 'vitest';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createRuntime} from '../src/runtime.js';
import {loadConfig} from '../src/config.js';

const roots:string[]=[];
afterEach(async()=>{for(const root of roots.splice(0))await rm(root,{recursive:true,force:true});});

describe('external-search startup gate',()=>{
 it('activates the adapter only when a key and explicit source approval are both present',async()=>{
  const root=await mkdtemp(join(tmpdir(),'leader-search-runtime-'));roots.push(root);
  const config=loadConfig({DATABASE_URL:`sqlite:${join(root,'test.db')}`,MEDIA_DIR:join(root,'media'),CHANNEL:'mock',MODEL_PROVIDER:'demo',TAVILY_API_KEY:'synthetic-test-key',EXTERNAL_SEARCH_SOURCES_APPROVED:'true'});
  const runtime=await createRuntime(config);
  try{expect(runtime.tools.hasExternalSearchProvider).toBe(true);}finally{await runtime.close();}
 });

 it('keeps external search unavailable when source approval is off, even if a key exists',async()=>{
  const root=await mkdtemp(join(tmpdir(),'leader-search-runtime-'));roots.push(root);
  const config=loadConfig({DATABASE_URL:`sqlite:${join(root,'test.db')}`,MEDIA_DIR:join(root,'media'),CHANNEL:'mock',MODEL_PROVIDER:'demo',TAVILY_API_KEY:'synthetic-test-key',EXTERNAL_SEARCH_SOURCES_APPROVED:'false'});
  const runtime=await createRuntime(config);
  try{expect(runtime.tools.hasExternalSearchProvider).toBe(false);}finally{await runtime.close();}
 });
});
