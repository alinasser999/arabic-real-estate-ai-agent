import {evaluateRetrieval} from '../evals/rag-cases.js';
import {loadConfig} from '../src/config.js';
import {connect} from '../src/db.js';
import {retrieveExamples} from '../src/example-bank.js';
import {GoogleClient} from '../src/google.js';
import {createGoogleInventory} from '../src/google-real.js';
import {DemoInventory} from '../src/inventory.js';
import {configuredEmbedder,KnowledgePipeline} from '../src/knowledge.js';
import {Store} from '../src/store.js';
import type {Employee} from '../src/types.js';
import {ValueIndex} from '../src/value-index.js';

async function main(){
  const args=process.argv.slice(2);
  const actorFlag=args.indexOf('--actor');
  const actorId=actorFlag<0?undefined:args[actorFlag+1];
  if(!actorId||!process.env.DATABASE_URL)throw new Error('missing-live-index');
  const config=loadConfig({...process.env,CHANNEL:'mock'});
  const db=await connect(config.DATABASE_URL,{readOnly:true});
  try{
    const [row]=await db.query<{id:string;name:string;active:number;role:Employee['role'];permissions:string}>(
      'SELECT id,name,active,role,permissions FROM employees WHERE id=?',[actorId],
    );
    if(!row?.active)throw new Error('inactive-evaluation-actor');
    const employee:Employee={...row,active:true,permissions:JSON.parse(row.permissions)};
    const store=new Store(db);
    const demo=config.INVENTORY_PROVIDER==='fictional';
    const kb=new KnowledgePipeline(store,configuredEmbedder(config),demo,config.RAG_REAL_DATA_APPROVED==='true',{cacheWrites:false});
    const inventory=config.INVENTORY_PROVIDER==='google'
      ?await createGoogleInventory(new GoogleClient(),config.GOOGLE_SHEET_MAP,store,config.GOOGLE_INTEGRATION_EMAIL!,false,config.GOOGLE_DRIVE_FOLDER_ID)
      :new DemoInventory(db);
    const values=new ValueIndex(await inventory.list(),kb.embedder);
    const metrics=await evaluateRetrieval({
      values:query=>values.retrieveValues(query,employee.role),
      examples:query=>retrieveExamples(query,kb.embedder,db),
      knowledge:query=>kb.search(employee,query),
    });
    console.log(JSON.stringify(metrics));
  }finally{await db.close();}
}

main().catch(()=>{
  console.error('RAG evaluation failed. Run with the server environment and --actor EMPLOYEE_ID.');
  process.exitCode=1;
});
