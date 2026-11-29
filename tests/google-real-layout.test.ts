import {describe,it,expect,afterEach} from 'vitest';
import {RealSheetInventory,type SheetsClient} from '../src/google-real.js';
import {createDemo,type TestSystem} from '../src/testing.js';
import {fingerprint} from '../src/security.js';
import type {Property} from '../src/types.js';

const HEADERS=['code','code abk','التاريخ','الحالة','PICS LINK رابط الصور','اخر ابديت','الخدمة','المرحله','العنوان','نوع العقار','المساحة','مساحة الجاردن','عدد الغرف','عدد الحمامات','الاطلالة','تشطيب','الاجمالي','المطلوب','المتبقى','المدفوع','القسط الشهرى','القسط السنوى','مدة التقسيط','تاريخ الحجز','الاوفر','وديعه الصيانة','اسم المالك','رقم المالك','المصدر','TEAM','ملاحظات عامة'];
const L=(s:string)=>[...s].reduce((n,c)=>n*26+c.charCodeAt(0)-64,0)-1;
const mk=(vals:Record<string,unknown>,shift=0)=>{const r:unknown[]=[];for(const [k,v] of Object.entries(vals))r[L(k)+(L(k)>=3?shift:0)]=v;return r;};

interface Tab{sheetId:number;rows:unknown[][];gridRows:number;gridCols:number}
function fake(tabs:Record<string,Tab>){
  const log={batchGets:0,updates:[] as {sheetId:number;row:number;col:number;v:any}[],updateBatches:0,raw:[] as any[]};
  const byId=(id:number)=>Object.values(tabs).find(t=>t.sheetId===id)!;
  const client:SheetsClient={request:async(url:string,_m?:string,body?:any)=>{
    const u=new URL(url);
    if(u.pathname.endsWith('/values:batchGet')){log.batchGets++;return {valueRanges:u.searchParams.getAll('ranges').map(r=>{const title=/^'(.*)'!/.exec(r)![1]!.replace(/''/g,"'");const rows=tabs[title]!.rows.map(x=>[...x]);while(rows.length&&rows.at(-1)!.every(c=>c===undefined||c===''))rows.pop();return {values:rows};})};}
    if(!body){return {sheets:Object.entries(tabs).map(([title,t])=>({properties:{sheetId:t.sheetId,title,gridProperties:{rowCount:t.gridRows,columnCount:t.gridCols}}}))};}
    const requests:any[]=body.requests;let hadUpdate=false;let reply:any={};
    for(const r of requests){
      if(r.addProtectedRange)reply={replies:[{addProtectedRange:{protectedRange:{protectedRangeId:9}}}]};
      else if(r.appendDimension){const t=byId(r.appendDimension.sheetId);if(r.appendDimension.dimension==='ROWS')t.gridRows+=r.appendDimension.length;else t.gridCols+=r.appendDimension.length;}
      else if(r.updateCells){hadUpdate=true;const u=r.updateCells;log.raw.push(u);const t=byId(u.range.sheetId);const e=u.rows[0].values[0].userEnteredValue;const v=e?(e.numberValue??e.stringValue):undefined;
        while(t.rows.length<=u.range.startRowIndex)t.rows.push([]);if(u.fields.includes('userEnteredValue'))t.rows[u.range.startRowIndex]![u.range.startColumnIndex]=v;
        log.updates.push({sheetId:u.range.sheetId,row:u.range.startRowIndex,col:u.range.startColumnIndex,v});}
      else if(r.deleteDimension){const d=r.deleteDimension.range;byId(d.sheetId).rows.splice(d.startIndex,1);}
    }
    if(hadUpdate)log.updateBatches++;return reply;
  }};
  return {client,log};
}
const base=()=>({
  'Madinaty ':{sheetId:101,gridRows:100,gridCols:31,rows:[[...HEADERS],
    mk({A:'M-1',D:'AVAILABLE',E:'https://drive.google.com/drive/folders/x',G:'بيع-قسط',H:'الاولى',I:'عنوان 1',J:'شقة',K:150,M:3,N:2,O:'حديقة',P:'سوبر لوكس',Q:'3.500.000',W:'5 سنين',AA:'علي صالح',AB:'01012345678',AC:'فيسبوك',AD:'فريق أ',AE:'ملاحظة'}),
    mk({A:'M-2',D:'HOLD',G:'بيع-كاش',I:'عنوان 2',J:'فيلا',K:300,Q:2000000}),
    mk({A:'M-3'}),
    mk({A:'M-4',D:'SOLD',K:90,J:'شقة'}),
  ]} as Tab,
  // Extra column inserted at D: every later column shifts right by one.
  NouR:{sheetId:102,gridRows:50,gridCols:32,rows:[
    [...HEADERS.slice(0,3),'ملاحظة اضافية',...HEADERS.slice(3)].map((h,i)=>i===0?' CODE':h),
    mk({A:'N-1',D:'x',E:'AVAILABLE',J:'شقة',K:120,Q:1500000,I:'نور 1'},0).map((v,i)=>v),
  ]} as Tab,
  'el shorouk':{sheetId:103,gridRows:10,gridCols:5,rows:[['S-1','AVAILABLE',100],['S-2','SOLD',200]]} as Tab,
});
// NouR row built with explicit shift (status moves from D to E).
const fixNouR=(tabs:ReturnType<typeof base>)=>{tabs.NouR.rows[1]=mk({A:'N-1',D:'x',I:'نور 1'},0);const r=tabs.NouR.rows[1]!;r[4]='AVAILABLE';r[10]='شقة';r[11]=120;r[17]=1500000;return tabs;};

let sys:TestSystem|undefined;
afterEach(async()=>{await sys?.close();sys=undefined;});
async function setup(opts:{writes?:boolean;cacheMs?:number;tabs?:ReturnType<typeof base>}={}){
  sys=await createDemo();const tabs=opts.tabs??fixNouR(base());const f=fake(tabs);let t=1_000_000;
  const repo=new RealSheetInventory(f.client,{spreadsheetId:'sid',cacheMs:opts.cacheMs??0,now:()=>t},sys.store,'bot@example.test',opts.writes??true);
  return {repo,tabs,...f,advance:(ms:number)=>{t+=ms;}};
}
const q=(tab:Tab,code:string)=>tab.rows.find(r=>r[0]===code)!;

describe('real sheet layout',()=>{
  it('maps the main fields and keeps private data out of property.sheet',async()=>{
    const {repo}=await setup();const all=await repo.list();const p=all.find(x=>x.code==='M-1')!;
    expect(p).toMatchObject({project:'Madinaty',transaction:'sale',type:'شقة',address:'عنوان 1',area:150,price:3500000,status:'available',bedrooms:3,bathrooms:2,finishing:'سوبر لوكس',view:'حديقة',paymentTerms:'بيع-قسط - 5 سنين',ownerName:'علي صالح',ownerPhone:'01012345678',images:[],aiTouched:false});
    expect(p.privateNotes).toBe('المصدر: فيسبوك؛الفريق: فريق أ؛ملاحظات: ملاحظة');
    expect(p.sheet).toMatchObject({'المرحلة':'الاولى','الإجمالي':'3.500.000'});
    const blob=JSON.stringify(p.sheet);for(const s of ['علي صالح','01012345678','فيسبوك','فريق أ','drive.google.com'])expect(blob).not.toContain(s);
  });
  it('maps HOLD to reserved, skips template rows and the header-less tab with reasons', async()=>{
    const {repo}=await setup();const all=await repo.list();
    expect(all.find(x=>x.code==='M-2')!.status).toBe('reserved');
    expect(all.map(x=>x.code).sort()).toEqual(['M-1','M-2','M-4','N-1']);
    const rep=await repo.inspect();
    expect(rep.tabs.find(t=>t.tab==='Madinaty')).toMatchObject({imported:3,skipped:{'missing-status':1}});
    expect(rep.skippedTabs).toEqual([{tab:'el shorouk',reason:'no-code-header'}]);
  });
  it('finds a shifted column by header text', async()=>{
    const {repo}=await setup();const n=(await repo.list()).find(x=>x.code==='N-1')!;
    expect(n).toMatchObject({status:'available',area:120,price:1500000,project:'NouR',type:'شقة'});
  });
  it('fails loudly when a required header is missing',async()=>{
    const tabs=fixNouR(base());tabs['Madinaty '].rows[0]![L('K')]='xx';
    const {repo}=await setup({tabs});
    await expect(repo.list()).rejects.toThrow(/Madinaty.*المساحة/);
  });
  it('reads live after the TTL and caches inside it',async()=>{
    const {repo,tabs,log,advance}=await setup({cacheMs:30000});
    expect((await repo.list()).find(x=>x.code==='M-1')!.price).toBe(3500000);
    q(tabs['Madinaty '],'M-1')[L('Q')]=4000000;advance(1000);
    expect((await repo.list()).find(x=>x.code==='M-1')!.price).toBe(3500000);expect(log.batchGets).toBe(1);
    advance(31000);expect((await repo.list()).find(x=>x.code==='M-1')!.price).toBe(4000000);
  });
  it('refuses writes while the gate is closed',async()=>{
    const {repo}=await setup({writes:false});const p=(await repo.list())[0]!;
    await expect(repo.mutate(p.code,fingerprint(p),{...p,price:1},'op')).rejects.toThrow('مقفلة');
  });
  it('adds the AI header once, marks created and updated rows, writes sheet formats, drops cache',async()=>{
    const {repo,tabs,log}=await setup({cacheMs:30000});const mad=tabs['Madinaty '];
    const p=(await repo.list()).find(x=>x.code==='M-1')!;
    expect(mad.rows[0]!.includes('AI')).toBe(false);
    await repo.mutate('M-1',fingerprint(p),{...p,status:'sold',price:4200000,aiTouched:true},'op1');
    expect(mad.rows[0]![31]).toBe('AI');expect(mad.gridCols).toBe(32);
    const row=q(mad,'M-1');expect(row[L('D')]).toBe('SOLD');expect(row[L('Q')]).toBe(4200000);expect(row[31]).toBe('✓');
    // only changed cells + AI header + AI mark; owner/private columns untouched
    expect(log.updates.map(u=>u.col).sort((a,b)=>a-b)).toEqual([0,L('D'),L('Q'),31,31]);
    expect(row[L('AA')]).toBe('علي صالح');
    // own write invalidated the cache (no time advance)
    const after=(await repo.list()).find(x=>x.code==='M-1')!;expect(after).toMatchObject({status:'sold',price:4200000,aiTouched:true});
    // second write on the same tab does not re-add the header
    const before=log.updates.length;
    await repo.mutate('M-2',fingerprint((await repo.list()).find(x=>x.code==='M-2')),{...(await repo.list()).find(x=>x.code==='M-2')!,status:'available'},'op2');
    expect(mad.rows[0]!.filter(h=>h==='AI')).toHaveLength(1);
    expect(log.updates.slice(before).map(u=>u.col).sort()).toEqual([0,L('D'),31].sort());
    expect(await sys!.db.query("SELECT key FROM settings WHERE key LIKE 'lock:%'")).toHaveLength(0);
  });
  it('creates into a template row and appends a new row, never writing private columns it did not get',async()=>{
    const {repo,tabs}=await setup();const mad=tabs['Madinaty '];
    expect(await repo.allocate('Madinaty')).toBe('M-3');
    const base:Property={code:'M-3',project:'Madinaty',transaction:'sale',type:'شقة',address:'جديد',area:110,price:2500000,status:'available',ownerName:'',ownerPhone:'',source:'مصدر تجريبي',team:'فريق تجريبي',notes:'ملاحظة تجريبية',images:[],aiTouched:true};
    await repo.mutate('M-3',fingerprint(null),base,'c1');
    const r3=q(mad,'M-3');expect(r3).toMatchObject({[L('D')]:'AVAILABLE',[L('Q')]:2500000,[31]:'✓'});expect(r3[L('AA')]).toBeUndefined();
    await repo.mutate('M-NEW',fingerprint(null),{...base,code:'M-NEW',address:'ملحق'},'c2');
    const rn=q(mad,'M-NEW');expect(rn[L('I')]).toBe('ملحق');expect(rn[31]).toBe('✓');expect(rn[L('AB')]).toBeUndefined();
    expect(mad.rows.indexOf(rn)).toBe(5);
    expect((await repo.list()).find(x=>x.code==='M-NEW')!.aiTouched).toBe(true);
  });
  it('writes garden, installment duration and reserved date to columns L, W and X and reads them back',async()=>{
    const {repo,tabs}=await setup();const mad=tabs['Madinaty '];
    const unit:Property={code:'M-GDN',project:'Madinaty',transaction:'sale',type:'شقة',address:'جاردن',area:110,price:2500000,status:'available',garden:120,installmentDuration:'5 سنين',reservedOn:'2026-09-15',ownerName:'',ownerPhone:'',source:'src-fixture',team:'team-fixture',notes:'notes-fixture',images:[],aiTouched:true};
    await repo.mutate('M-GDN',fingerprint(null),unit,'g1');
    const row=q(mad,'M-GDN');expect(row[L('L')]).toBe(120);expect(row[L('W')]).toBe('5 سنين');expect(row[L('X')]).toBe('2026-09-15');
    expect((await repo.list()).find(x=>x.code==='M-GDN')).toMatchObject({garden:120,installmentDuration:'5 سنين',reservedOn:'2026-09-15',paymentTerms:'5 سنين'});
  });

  it('refuses an update when the row changed since the preview',async()=>{
    const {repo,tabs,log}=await setup();const p=(await repo.list()).find(x=>x.code==='M-1')!;
    q(tabs['Madinaty '],'M-1')[L('Q')]=9999999;
    await expect(repo.mutate('M-1',fingerprint(p),{...p,price:1},'op')).rejects.toThrow('تغيرت');
    expect(log.updateBatches).toBe(0);
  });
  it('marks bot-edited cells purple with notes, the row code cell with a row note, and creates rows marked without per-cell notes',async()=>{
    const {repo,tabs,log}=await setup();const mad=tabs['Madinaty '];const bg={red:0.702,green:0.616,blue:0.859};
    const p=(await repo.list()).find(x=>x.code==='M-1')!;
    await repo.mutate('M-1',fingerprint(p),{...p,status:'sold',price:4200000,aiTouched:true},'op1',undefined,{actor:'أحمد',at:Date.UTC(2026,10,18,12,5)});
    const price=log.raw.find(u=>u.range.startColumnIndex===L('Q')&&u.range.startRowIndex===1)!;
    expect(price.fields).toBe('userEnteredValue,userEnteredFormat.backgroundColor,userEnteredFormat.textFormat.bold,note');
    expect(price.rows[0].values[0]).toEqual({userEnteredValue:{numberValue:4200000},userEnteredFormat:{backgroundColor:bg,textFormat:{bold:true}},note:'🤖 عدّلها مساعد Acme Realty (AI)\nبواسطة: أحمد\nالقيمة القديمة: 3500000\n18/11/2026 14:05'});
    expect(log.raw.find(u=>u.range.startColumnIndex===L('D'))!.rows[0].values[0].note).toContain('القيمة القديمة: available');
    const code=log.raw.find(u=>u.range.startColumnIndex===0)!;
    expect(code.fields).toBe('userEnteredFormat.backgroundColor,userEnteredFormat.textFormat.bold,note');
    expect(code.rows[0].values[0]).toEqual({userEnteredFormat:{backgroundColor:bg,textFormat:{bold:true}},note:'🤖 الصف ده اتعدّل بالـ AI — آخر تعديل 18/11/2026 14:05 بواسطة أحمد'});
    // private owner columns and the template's other cells are never sent
    expect(log.raw.map(u=>u.range.startColumnIndex).sort((a,b)=>a-b)).toEqual([0,L('D'),L('Q'),31,31]);
    // new unit in the template row: cells get background only, the code cell gets the "added" note
    expect(await repo.allocate('Madinaty')).toBe('M-3');
    const base:Property={code:'M-3',project:'Madinaty',transaction:'sale',type:'شقة',address:'جديد',area:110,price:2500000,status:'available',ownerName:'',ownerPhone:'',source:'src-fixture',team:'team-fixture',notes:'notes-fixture',images:[],aiTouched:true};
    const before=log.raw.length;
    await repo.mutate('M-3',fingerprint(null),base,'c1',undefined,{actor:'أحمد',at:Date.UTC(2026,10,18,12,5)});
    const created=log.raw.slice(before);
    const addr=created.find(u=>u.range.startRowIndex===3&&u.range.startColumnIndex===L('I'))!;
    expect(addr.fields).toBe('userEnteredValue,userEnteredFormat.backgroundColor,userEnteredFormat.textFormat.bold');expect(addr.rows[0].values[0].note).toBeUndefined();
    expect(created.find(u=>u.fields==='userEnteredFormat.backgroundColor,userEnteredFormat.textFormat.bold,note'&&u.range.startRowIndex===3)!.rows[0].values[0].note).toBe('🆕 🤖 الوحدة دي اتضافت بالـ AI — 18/11/2026 14:05 بواسطة أحمد');
    expect(mad.rows[3]![L('I')]).toBe('جديد');
    expect(created.find(u=>u.range.startRowIndex===3&&u.range.startColumnIndex===L('AC'))!.rows[0].values[0].userEnteredValue).toEqual({stringValue:'src-fixture'});
    expect(created.find(u=>u.range.startRowIndex===3&&u.range.startColumnIndex===L('AD'))!.rows[0].values[0].userEnteredValue).toEqual({stringValue:'team-fixture'});
    expect(created.find(u=>u.range.startRowIndex===3&&u.range.startColumnIndex===L('AE'))!.rows[0].values[0].userEnteredValue).toEqual({stringValue:'notes-fixture'});
    // «التاريخ» gets today's Cairo date as a sheet date serial (18/11/2026 = 46344)
    expect(created.find(u=>u.range.startRowIndex===3&&u.range.startColumnIndex===L('C'))!.rows[0].values[0].userEnteredValue).toEqual({numberValue:46344});
  });
});
