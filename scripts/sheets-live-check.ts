// Live check of the real-layout Sheets inventory. Read-only unless --write.
// Env: GOOGLE_APPLICATION_CREDENTIALS, GOOGLE_INTEGRATION_EMAIL, DATABASE_URL (temp sqlite), GOOGLE_SHEET_MAP.
import {connect,SCHEMA} from '../src/db.js';
import {Store} from '../src/store.js';
import {GoogleClient} from '../src/google.js';
import {createGoogleInventory,RealSheetInventory} from '../src/google-real.js';
import {fingerprint} from '../src/security.js';
import type {Property} from '../src/types.js';

const write=process.argv.includes('--write');
const db=await connect(process.env.DATABASE_URL??'sqlite:var/sheets-check.db');await db.exec(SCHEMA);
const store=new Store(db);const client=new GoogleClient();
const inv=await createGoogleInventory(client,process.env.GOOGLE_SHEET_MAP??'config/sheet-map.json',store,process.env.GOOGLE_INTEGRATION_EMAIL!,write) as RealSheetInventory;
const pub=(p:Property)=>({code:p.code,project:p.project,status:p.status,type:p.type,address:p.address,area:p.area,price:p.price,bedrooms:p.bedrooms,bathrooms:p.bathrooms,view:p.view,aiTouched:p.aiTouched});

const rep=await inv.inspect();const all=await inv.list();
for(const t of rep.tabs)console.log(t.tab,'imported',t.imported,'skipped',JSON.stringify(t.skipped),'samples',all.filter(p=>p.project===t.project).slice(0,3).map(p=>p.code).join(','));
console.log('skippedTabs',JSON.stringify(rep.skippedTabs),'total',all.length);

if(write){
  const stamp=Date.now();
  const target=all.find(p=>p.project==='Madinaty'&&p.status==='available'&&!p.aiTouched)!;
  console.log('EDIT before',JSON.stringify(pub(target)));
  await inv.mutate(target.code,fingerprint(target),{...target,view:'اختبار البوت'},`check-edit-${stamp}`);
  const code=await inv.allocate('Madinaty');
  const fresh:Property={code,project:'Madinaty',transaction:'sale',type:'شقة',address:'وحدة اختبار البوت - احذفها',area:120,price:3000000,status:'available',bedrooms:2,bathrooms:1,ownerName:'',ownerPhone:'',images:[],aiTouched:false};
  console.log('NEW code',code);
  await inv.mutate(code,fingerprint(null),fresh,`check-new-${stamp}`);
  const after=await inv.list();
  for(const c of [target.code,code]){const p=after.find(x=>x.code===c);console.log('AFTER',JSON.stringify(p&&pub(p)));}
  const s=(inv as any).snap?.tabs.find((t:any)=>t.project==='Madinaty');
  if(s){const rows=[target.code,code].map(c=>s.rows.findIndex((r:any[])=>String(r[s.cols.code]).trim()===c)+1);
    console.log('sheetRows(1-based)',rows.join(','),'aiColIdx',s.aiIdx,'hasAi',s.hasAi,'aiMarks',rows.map((r:number)=>JSON.stringify(s.rows[r-1][s.aiIdx])).join(','),'header',JSON.stringify(s.rows[0][s.aiIdx]));}
}
await db.close();
