// Loads the fictional replica workbook into the demo inventory table.
// Dry run by default. --apply replaces demo_inventory rows; it refuses on production, non-fictional
// inventory, or while a worker holds the database lock.
import {readFileSync} from 'node:fs';
import {mkdir,unlink} from 'node:fs/promises';
import {dirname,resolve} from 'node:path';
import '../src/config.js'; // side effect: loads .env; model keys are not needed for an import
import {connect,SCHEMA} from '../src/db.js';
import {acquireWorkerLock} from '../src/runtime.js';
import {importReplicaWorkbook} from '../src/sheet-import.js';

const file=process.argv[2];
if(!file||file.startsWith('--')){console.error('usage: npm run import:replica -- "<path to .xlsx>" [--apply]');process.exit(2);}
const apply=process.argv.includes('--apply');
const result=importReplicaWorkbook(readFileSync(file));
const statuses:Record<string,number>={};
for(const p of result.properties)statuses[p.status]=(statuses[p.status]??0)+1;
console.log(JSON.stringify({dryRun:!apply,properties:result.properties.length,statuses,tabs:result.tabs,skippedTabs:result.skippedTabs},null,2));
if(!apply)process.exit(0);

const databaseUrl=process.env.DATABASE_URL;
if(!databaseUrl){console.error('refused: DATABASE_URL is not set');process.exit(1);}
if((process.env.INVENTORY_PROVIDER??'fictional')!=='fictional'||process.env.NODE_ENV==='production'){console.error('refused: replica import only targets fictional demo inventory outside production');process.exit(1);}
// Same lock the worker takes: a live worker blocks the import; a dead worker's stale lock is reclaimed.
const lockPath=resolve(databaseUrl.slice(7)+'.worker-lock');
await mkdir(dirname(lockPath),{recursive:true});
let lock:Awaited<ReturnType<typeof acquireWorkerLock>>;
try{lock=await acquireWorkerLock(lockPath);}catch{console.error('refused: a worker holds the database lock; stop it first');process.exit(1);}
const db=await connect(databaseUrl);
try{
  await db.exec(SCHEMA);
  await db.transaction(async tx=>{
    await tx.query('DELETE FROM demo_inventory');
    for(const p of result.properties)await tx.query('INSERT INTO demo_inventory(code,body) VALUES(?,?)',[p.code,JSON.stringify(p)]);
  });
  console.log(`applied: ${result.properties.length} units`);
}finally{await db.close();await lock.close();await unlink(lockPath);}
