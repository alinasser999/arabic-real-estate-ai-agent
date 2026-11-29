import {describe,it,expect} from 'vitest';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {SheetsInventory,type GoogleClient} from '../src/google.js';
import {createDemo} from '../src/testing.js';
import {fingerprint} from '../src/security.js';
describe('Google boundary without credentials',()=>{
 it('writes a batch in one Sheets request and preserves all rows when a later row is stale',async()=>{
  const s=await createDemo();const dir=await mkdtemp(join(tmpdir(),'leader-batch-'));
  try{
   const map=JSON.parse(await readFile('config/sheet-map.example.json','utf8'));const file=join(dir,'map.json');await writeFile(file,JSON.stringify(map));
   const headers=Object.values(map.tabs[0].columns).sort((a:any,b:any)=>a.index-b.index).map((c:any)=>c.header);
   const rows:any[][]=[headers,...['M-01','M-02'].map(code=>[code,'بيع','apartment','address '+code,150,5000000,'متاح','owner','00000000000','[]','','نقدي',''])];let updateBatches=0;let cellCount=0;
   const fake={request:async(url:string,_method?:string,body?:any)=>{
    if(url.includes('/values/'))return {values:rows};
    if(body.requests?.[0]?.addProtectedRange)return {replies:[{addProtectedRange:{protectedRange:{protectedRangeId:77}}}]};
    if(body.requests?.[0]?.updateCells){updateBatches++;cellCount=body.requests.length;for(const r of body.requests){const u=r.updateCells;const v=u.rows[0].values[0].userEnteredValue;if(u.fields.includes('userEnteredValue'))rows[u.range.startRowIndex]![u.range.startColumnIndex]=v?.numberValue??v?.stringValue??'';}}
    return {};
   }} as unknown as GoogleClient;
   const repo=await SheetsInventory.create(fake,file,s.store,'integration@example.test',true);const before=await repo.list();
   const changes=before.map(p=>({code:p.code,expected:fingerprint(p),next:{...p,price:4000000,aiTouched:true}}));
   rows[2]![map.tabs[0].columns.price.index]=4500000;
   await expect(repo.mutateMany(changes,'stale')).rejects.toThrow(/تغير/);expect(updateBatches).toBe(0);expect(rows[1]![map.tabs[0].columns.price.index]).toBe(5000000);
   rows[2]![map.tabs[0].columns.price.index]=5000000;
   await repo.mutateMany(changes,'batch');expect(updateBatches).toBe(1);expect(cellCount).toBe(6);
   expect((await repo.list()).map(p=>p.price)).toEqual([4000000,4000000]);
   expect(await s.db.query("SELECT key FROM settings WHERE key LIKE 'lock:%'")).toHaveLength(0);
  }finally{await s.close();await rm(dir,{recursive:true,force:true});}
 });
 it('resolves data rows in sheet order without skipping empty rows',async()=>{
  const s=await createDemo();const dir=await mkdtemp(join(tmpdir(),'leader-row-'));
  try{
   const map=JSON.parse(await readFile('config/sheet-map.example.json','utf8'));const file=join(dir,'map.json');await writeFile(file,JSON.stringify(map));
   const headers=Object.values(map.tabs[0].columns).sort((a:any,b:any)=>a.index-b.index).map((c:any)=>c.header);
   const fake={request:async()=>({values:[headers,[],['M-01','بيع','apartment','address',150,5000000,'متاح','owner','00000000000','[]','','نقدي','']]})} as unknown as GoogleClient;
   const repo=await SheetsInventory.create(fake,file,s.store,'integration@example.test',false);
   expect(await repo.rowAt(1,map.tabs[0].project)).toBeNull();expect((await repo.rowAt(2,map.tabs[0].project))?.code).toBe('M-01');
   expect(await repo.rowAt(3,map.tabs[0].project)).toBeNull();
  }finally{await s.close();await rm(dir,{recursive:true,force:true});}
 });
 it('refuses drifted headers and writes before operator lock preflight',async()=>{
  const s=await createDemo();const dir=await mkdtemp(join(tmpdir(),'leader-map-'));
  try{const map=JSON.parse(await readFile('config/sheet-map.example.json','utf8'));const file=join(dir,'map.json');await writeFile(file,JSON.stringify(map));
   const fake={request:async()=>({values:[['wrong header']]})} as unknown as GoogleClient;
   const repo=await SheetsInventory.create(fake,file,s.store,'integration@example.test',false);
   await expect(repo.list()).rejects.toThrow('بنية');await expect(repo.mutate('M-01','hash',null,'op')).rejects.toThrow('مقفلة');
  }finally{await s.close();await rm(dir,{recursive:true,force:true});}
 });
 it('removes only its temporary protection even when a write fails',async()=>{
  const s=await createDemo();const dir=await mkdtemp(join(tmpdir(),'leader-map-'));
  try{const map=JSON.parse(await readFile('config/sheet-map.example.json','utf8'));const file=join(dir,'map.json');await writeFile(file,JSON.stringify(map));
   const headers=Object.values(map.tabs[0].columns).map((c:any)=>c.header);const requests:any[]=[];
   const fake={request:async(url:string,method?:string,body?:any)=>{
    if(url.includes('/values/'))return {values:[headers,['M-01','بيع','apartment','address',150,5000000,'متاح','owner','00000000000','[]','','نقدي','']]};
    requests.push(body);if(body.requests?.[0]?.addProtectedRange)return {replies:[{addProtectedRange:{protectedRange:{protectedRangeId:44}}}]};
    if(body.requests?.[0]?.updateCells)throw new Error('simulated transport failure');return {};
   }} as unknown as GoogleClient;
   const repo=await SheetsInventory.create(fake,file,s.store,'integration@example.test',true);const p=(await repo.list())[0]!;
   await expect(repo.mutate(p.code,fingerprint(p),{...p,price:6e6,aiTouched:true},'op')).rejects.toThrow();
   expect(requests.at(-1)).toEqual({requests:[{deleteProtectedRange:{protectedRangeId:44}}]});
  }finally{await s.close();await rm(dir,{recursive:true,force:true});}
 });
 it('marks bot-changed cells purple with a note, the row code cell with a row note, and sends nothing for unchanged cells',async()=>{
  const s=await createDemo();const dir=await mkdtemp(join(tmpdir(),'leader-mark-'));
  try{
   const map=JSON.parse(await readFile('config/sheet-map.example.json','utf8'));const file=join(dir,'map.json');await writeFile(file,JSON.stringify(map));
   const headers=Object.values(map.tabs[0].columns).sort((a:any,b:any)=>a.index-b.index).map((c:any)=>c.header);
   const rows:any[][]=[headers,['M-01','بيع','apartment','address',150,5000000,'متاح','owner','00000000000','[]','','نقدي','']];const sent:any[]=[];
   const fake={request:async(url:string,_method?:string,body?:any)=>{
    if(url.includes('/values/'))return {values:rows};
    if(body.requests?.[0]?.addProtectedRange)return {replies:[{addProtectedRange:{protectedRange:{protectedRangeId:77}}}]};
    for(const r of body.requests??[]){const u=r.updateCells;if(!u)continue;sent.push(u);if(u.fields.includes('userEnteredValue')){const v=u.rows[0].values[0].userEnteredValue;rows[u.range.startRowIndex]![u.range.startColumnIndex]=v?.numberValue??v?.stringValue??'';}}
    return {};
   }} as unknown as GoogleClient;
   const repo=await SheetsInventory.create(fake,file,s.store,'integration@example.test',true);const p=(await repo.list())[0]!;
   await repo.mutate(p.code,fingerprint(p),{...p,price:4000000,aiTouched:true},'mark',undefined,{actor:'أحمد',at:Date.UTC(2026,10,18,12,5)});
   const {columns}=map.tabs[0];const bg={red:0.702,green:0.616,blue:0.859};
   expect(sent.map(u=>u.range.startColumnIndex).sort((a,b)=>a-b)).toEqual([columns.code.index,columns.price.index,columns.aiTouched.index].sort((a,b)=>a-b));
   const price=sent.find(u=>u.range.startColumnIndex===columns.price.index);
   expect(price.fields).toBe('userEnteredValue,userEnteredFormat.backgroundColor,userEnteredFormat.textFormat.bold,note');
   expect(price.rows[0].values[0]).toEqual({userEnteredValue:{numberValue:4000000},userEnteredFormat:{backgroundColor:bg,textFormat:{bold:true}},note:'🤖 عدّلها مساعد Acme Realty (AI)\nبواسطة: أحمد\nالقيمة القديمة: 5000000\n18/11/2026 14:05'});
   const code=sent.find(u=>u.range.startColumnIndex===columns.code.index);
   expect(code.fields).toBe('userEnteredFormat.backgroundColor,userEnteredFormat.textFormat.bold,note');
   expect(code.rows[0].values[0]).toEqual({userEnteredFormat:{backgroundColor:bg,textFormat:{bold:true}},note:'🤖 الصف ده اتعدّل بالـ AI — آخر تعديل 18/11/2026 14:05 بواسطة أحمد'});
  }finally{await s.close();await rm(dir,{recursive:true,force:true});}
 });
});
