import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {connect,SCHEMA} from './db.js';
import {Store} from './store.js';
import {DemoInventory,seed} from './inventory.js';
import {LocalMedia,xlsx} from './media.js';
import {DemoModel} from './model.js';
import {Tools} from './tools.js';
import {Engine} from './engine.js';
import {RealSheetInventory} from './google-real.js';
import {TelegramAdapter} from './telegram.js';
import type {Inbound,Model,ModelMessage,Outbound} from './types.js';
import type {ExternalSearchProvider} from './external-search.js';
export async function createDemo(options:{model?:Model;externalSearch?:ExternalSearchProvider}={}){
  const root=await mkdtemp(join(tmpdir(),'leader-test-'));const db=await connect('sqlite::memory:');await db.exec(SCHEMA);await seed(db);
  const store=new Store(db);const inventory=new DemoInventory(db);const media=new LocalMedia(db,root);
  for(let i=0;i<8;i++)await store.addEmployee({id:`e${i}`,name:`Test ${i}`,role:i===0?'director':'broker',active:true,permissions:[]},'mock',String(100+i));
  const messages:({to:string}&Outbound)[]=[];const modelInputs:ModelMessage[][]=[];const modelOutputs:ModelMessage[]=[];const selectedModel=options.model??new DemoModel();
  const provider={channel:'mock' as const,send:async(to:string,m:Outbound)=>{messages.push({to,...m});},download:async(fileId:string)=>{if(fileId!=='synthetic-photo')throw new Error('unknown-synthetic-file');return media.get('fixture-house');}};
  const tools=new Tools(store,inventory,media,rows=>media.put(xlsx(rows),'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'),options.externalSearch);
  const engine=new Engine(store,tools,{modelName:selectedModel.constructor?.name,get lastSelected(){return (selectedModel as {lastSelected?:{name:string;model:string}}).lastSelected;},health:(selectedModel as Model).health?.bind(selectedModel),complete:async(m,t,o)=>{modelInputs.push(structuredClone(m));const result=await selectedModel.complete(m,t,o);modelOutputs.push(structuredClone(result));return result;}} as Model,new Map([['mock',provider]]));
  let seq=0;
  const input=(userId:string,text:string,chatType='private'):Inbound=>({id:String(++seq),channel:'mock',userId,chatId:userId,chatType,text});
  const context=async(u:string)=>engine.context(input(u,''),await store.employee({channel:'mock',userId:u}));
  const telegramRequests:{method:string;body:BodyInit|null|undefined}[]=[];
  const telegram=new TelegramAdapter('fixture-token',media,async(url,req)=>{
    telegramRequests.push({method:String(url).split('/').at(-1)!,body:req?.body});
    return Response.json({ok:true,result:{}});
  });
  const sheetInventory=(values:unknown[][])=>new RealSheetInventory({request:async url=>url.includes('values:batchGet')
    ?{valueRanges:[{values}]}:{sheets:[{properties:{title:'Madinaty',sheetId:1}}]}},
    {spreadsheetId:'fixture-sheet'},store,'fixture@example.test',false);
  return {sheetInventory,telegram,telegramRequests,db,store,engine,tools,inventory,media,messages,modelInputs,modelOutputs,
    say:async(u:string,t:string,chatType='private')=>{const n=messages.length;await store.accept(input(u,t,chatType));await engine.drain();return messages.slice(n).map(m=>m.text);},
    tool:async(u:string,n:string,a:unknown)=>tools.call(await context(u),n,a),
    confirm:async(u:string,id:string)=>tools.confirm(await context(u),id),
    pending:async(u:string)=>store.pending((await store.employee({channel:'mock',userId:u})).id),
    property:async(c:string)=>(await inventory.list()).find(p=>p.code===c)!,
    manualEdit:async(c:string,changes:unknown)=>{const p=(await inventory.list()).find(p=>p.code===c)!;await db.query('UPDATE demo_inventory SET body=? WHERE code=?',[JSON.stringify({...p,...changes as object}),c]);},
    disable:async(u:string)=>store.disable((await store.employee({channel:'mock',userId:u})).id),
    committedCount:async(id:string)=>(await db.query("SELECT id FROM audit WHERE operation_id=? AND outcome='committed'",[id])).length,
    accept:async(id:string,u:string,t:string)=>store.accept({...input(u,t),id}),
    receive:async(message:Inbound)=>{await store.accept(message);await engine.drain();},drain:()=>engine.drain(),
    close:async()=>{await db.close();await rm(root,{recursive:true,force:true});}
  };
}
export type TestSystem=Awaited<ReturnType<typeof createDemo>>;
