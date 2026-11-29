import 'dotenv/config';
import {readFile,stat} from 'node:fs/promises';
import {extname} from 'node:path';
import {z} from 'zod';
import {connect,SCHEMA} from './db.js';
import {Store} from './store.js';
import {KnowledgePipeline,configuredEmbedder} from './knowledge.js';
import {loadConfig,loadEnvironment} from './config.js';
import {isAdmin,type Employee} from './types.js';

async function main(){
 const [action,path,...args]=process.argv.slice(2);const actorIndex=args.indexOf('--actor');const actor=args[actorIndex+1];
 if(!actor||actorIndex<0||!['ingest','revoke','list'].includes(action??''))throw new Error('usage');
 const c=loadConfig({...loadEnvironment(),CHANNEL:'mock'});const db=await connect(c.DATABASE_URL);
 try{
  if(!c.DATABASE_URL.startsWith('postgres'))await db.exec(SCHEMA);
  const store=new Store(db);const [row]=await db.query<{id:string;name:string;role:Employee['role'];active:number;permissions:string}>('SELECT * FROM employees WHERE id=?',[actor]);
  if(!row?.active||!isAdmin({...row,active:true,permissions:[]}))throw new Error('management-actor-required');
  const employee={...row,active:true,permissions:JSON.parse(row.permissions)};
  const kb=new KnowledgePipeline(store,configuredEmbedder(c),c.INVENTORY_PROVIDER==='fictional',c.RAG_REAL_DATA_APPROVED==='true');
  if(action==='list'){console.table(await kb.list(employee));return;}
  if(!args.includes('--approved-outside-channel'))throw new Error('approval-required');
  if(action==='revoke'){await kb.revoke(employee,path!);console.log('Source revoked.');return;}
  if(extname(path??'').toLowerCase()!=='.json'||(await stat(path!)).size>1024*1024)throw new Error('Use a JSON manifest up to 1MB');
  const value=JSON.parse(await readFile(path!,'utf8'));const docs=Array.isArray(value)?value:[value];
  if(docs.length>50)throw new Error('Limit 50 documents per run');
  for(const document of docs){const result=await kb.publish(employee,document);console.log(JSON.stringify(result));}
 }finally{await db.close();}
}
main().catch(()=>{console.error('Knowledge command failed. Usage: npm run kb -- ingest MANIFEST.json --actor EMPLOYEE_ID --approved-outside-channel | revoke DOCUMENT_ID --actor EMPLOYEE_ID --approved-outside-channel | list sources --actor EMPLOYEE_ID. No source contents or secrets are logged.');process.exitCode=1;});
