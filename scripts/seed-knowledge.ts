import {readdir,readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {loadConfig} from '../src/config.js';
import {connect,SCHEMA} from '../src/db.js';
import {configuredEmbedder,KnowledgePipeline} from '../src/knowledge.js';
import {Store} from '../src/store.js';
import type {Employee} from '../src/types.js';

const directory=new URL('../knowledge/',import.meta.url);
export async function seedKnowledge(kb:KnowledgePipeline,actor:Employee,demo:boolean){
  const files=(await readdir(directory)).filter(file=>/^[a-z0-9-]+\.md$/.test(file)).sort();
  const results=[];
  for(const file of files){
    const [heading,...lines]=(await readFile(new URL(file,directory),'utf8')).trim().split(/\r?\n/);
    if(!heading?.startsWith('# '))throw new Error('Knowledge document needs a title: '+file);
    results.push(await kb.publish(actor,{
      id:file.slice(0,-3),title:heading.slice(2),text:lines.join('\n').trim(),
      kind:'domain',audience:'all',source:'file:knowledge/'+file,demo,
    },{replaceSeedRevisions:true}));
  }
  return results;
}

async function main(){
  const args=process.argv.slice(2);
  const actorIndex=args.indexOf('--actor');
  const actorId=actorIndex<0?undefined:args[actorIndex+1];
  if(!actorId||!args.includes('--approved-outside-channel')||!process.env.DATABASE_URL){
    throw new Error('Explicit database, actor and approval required');
  }
  const config=loadConfig({...process.env,CHANNEL:'mock'});
  const db=await connect(config.DATABASE_URL);
  try{
    if(!config.DATABASE_URL.startsWith('postgres'))await db.exec(SCHEMA);
    const [row]=await db.query<Omit<Employee,'active'|'permissions'>&{active:number;permissions:string}>(
      'SELECT id,name,active,role,permissions FROM employees WHERE id=?',[actorId],
    );
    if(!row?.active)throw new Error('Active management actor required');
    const actor:Employee={...row,active:true,permissions:JSON.parse(row.permissions)};
    const demo=config.INVENTORY_PROVIDER==='fictional';
    const kb=new KnowledgePipeline(new Store(db),configuredEmbedder(config),demo,config.RAG_REAL_DATA_APPROVED==='true');
    for(const result of await seedKnowledge(kb,actor,demo))console.log(JSON.stringify(result));
  }finally{await db.close();}
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  main().catch(()=>{
    console.error('Knowledge seeding failed. Set DATABASE_URL and use npx tsx scripts/seed-knowledge.ts --actor EMPLOYEE_ID --approved-outside-channel.');
    process.exitCode=1;
  });
}
