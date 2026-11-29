import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {createRuntime} from '../src/runtime.js';
import {loadConfig} from '../src/config.js';
import {createServer} from '../src/server.js';
const root=await mkdtemp(join(tmpdir(),'leader-smoke-'));
const config=loadConfig({DATABASE_URL:`sqlite:${join(root,'demo.db')}`,MEDIA_DIR:join(root,'media'),CHANNEL:'mock'});
let rt=await createRuntime(config);
try{
 const server=createServer(rt.engine,config);await server.listen({host:'127.0.0.1',port:0});
 try{const address=server.server.address();assert(address&&typeof address==='object');const response=await fetch(`http://127.0.0.1:${address.port}/health`);assert.equal(response.status,200);assert.equal((await response.json() as any).whatsapp,'pending');}finally{await server.close();}
 await rt.store.addEmployee({id:'director-demo',name:'Fictional Director',role:'director',active:true,permissions:[]},'mock','100');
 const received:string[]=[];rt.providers.set('mock',{channel:'mock',send:async(_to,m)=>{received.push(m.text);}});
 await rt.store.accept({id:'smoke-read',channel:'mock',userId:'100',chatId:'100',chatType:'private',text:'هات تفاصيل M-01'});await rt.engine.drain();assert(received.some(x=>x.includes('M-01')));
 const e=await rt.store.employee({channel:'mock',userId:'100'});
 const ctx=rt.engine.context({id:'write',channel:'mock',userId:'100',chatId:'100',chatType:'private',text:'غير السعر'},e);
 const p=await rt.tools.call(ctx,'propose_property_update',{code:'M-01',changes:{price:5900000}});await rt.tools.confirm(ctx,p.pendingId);
 await rt.close();rt=await createRuntime(config);
 assert.equal((await rt.inventory.list()).find(x=>x.code==='M-01')!.price,5900000);
 assert.equal(await rt.store.accept({id:'smoke-read',channel:'mock',userId:'100',chatId:'100',chatType:'private',text:'duplicate'}),false);
 console.log('SMOKE PASS: actual local HTTP health, inventory read, confirmed write, persistent restart and event deduplication. No external delivery attempted.');
}finally{await rt.close();await rm(root,{recursive:true,force:true});}
