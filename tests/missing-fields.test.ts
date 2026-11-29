import {describe,it,expect,afterEach} from 'vitest';
import {RealSheetInventory,type SheetsClient} from '../src/google-real.js';
import {createDemo,type TestSystem} from '../src/testing.js';
import {propertyCard,NOT_IN_SHEET} from '../src/property-presentation.js';
import {matchesSearchFilters,searchPropertiesSchema} from '../src/tools.js';

const HEADERS=['code','code abk','التاريخ','الحالة','PICS LINK رابط الصور','اخر ابديت','الخدمة','المرحله','العنوان','نوع العقار','المساحة','مساحة الجاردن','عدد الغرف','عدد الحمامات','الاطلالة','تشطيب','الاجمالي','المطلوب','المتبقى','المدفوع','القسط الشهرى','القسط السنوى','مدة التقسيط','تاريخ الحجز','الاوفر','وديعه الصيانة','اسم المالك','رقم المالك','المصدر','TEAM','ملاحظات عامة'];
const L=(s:string)=>[...s].reduce((n,c)=>n*26+c.charCodeAt(0)-64,0)-1;
const row=(vals:Record<string,unknown>)=>{const r:unknown[]=[];for(const [k,v] of Object.entries(vals))r[L(k)]=v;return r;};

// Read-only fake: the bot only lists the inventory here.
function fakeClient(rows:unknown[][]):SheetsClient{
  return {request:async(url:string)=>{
    if(new URL(url).pathname.endsWith('/values:batchGet'))return {valueRanges:[{values:rows}]};
    return {sheets:[{properties:{sheetId:101,title:'Madinaty ',gridProperties:{rowCount:100,columnCount:31}}}]};
  }};
}

let sys:TestSystem|undefined;
afterEach(async()=>{await sys?.close();sys=undefined;});
async function listFrom(rows:unknown[][]){
  sys=await createDemo();
  const repo=new RealSheetInventory(fakeClient([HEADERS,...rows]),{spreadsheetId:'sid',cacheMs:0,now:()=>1},sys.store,'bot@example.test',false);
  return repo.list();
}

describe('missing fields and unavailable status',()=>{
  it('maps sheet status spelling variants to unavailable',async()=>{
    const all=await listFrom([
      row({A:'M-1',D:'Not Available',I:'عنوان 1',J:'شقة',K:100,Q:1000000}),
      row({A:'M-2',D:'NOTAvailable',I:'عنوان 2',J:'شقة',K:100,Q:1000000}),
      row({A:'M-3',D:'not available',I:'عنوان 3',J:'شقة',K:100,Q:1000000}),
      row({A:'M-4',D:'AVAILABLE',I:'عنوان 4',J:'شقة',K:100,Q:1000000}),
      row({A:'M-5',D:'hold',I:'عنوان 5',J:'شقة',K:100,Q:1000000}),
    ]);
    expect(all.map(p=>[p.code,p.status])).toEqual([['M-1','unavailable'],['M-2','unavailable'],['M-3','unavailable'],['M-4','available'],['M-5','reserved']]);
  });

  it('keeps a unit with a status but no price, leaving price undefined',async()=>{
    const all=await listFrom([row({A:'M-9',D:'AVAILABLE',I:'عنوان 9',J:'شقة',K:95})]);
    const p=all.find(x=>x.code==='M-9')!;
    expect(p).toBeDefined();
    expect(p.price).toBeUndefined();
    expect(p.area).toBe(95);
  });

  it('shows the not-in-sheet phrase on the card for a missing price',async()=>{
    const all=await listFrom([row({A:'M-9',D:'AVAILABLE',I:'عنوان 9',J:'شقة',K:95})]);
    expect(propertyCard(all[0]!)).toContain(`الإجمالي: ${NOT_IN_SHEET}`);
  });

  it('excludes a unit with missing price from a maxPrice filter but keeps priced units',async()=>{
    const all=await listFrom([
      row({A:'M-9',D:'AVAILABLE',I:'عنوان 9',J:'شقة',K:95}),
      row({A:'M-8',D:'AVAILABLE',I:'عنوان 8',J:'شقة',K:95,Q:1000000}),
    ]);
    const filters=searchPropertiesSchema.parse({maxPrice:5000000});
    expect(all.filter(p=>matchesSearchFilters(p,filters)).map(p=>p.code)).toEqual(['M-8']);
    expect(all.filter(p=>matchesSearchFilters(p,searchPropertiesSchema.parse({}))).map(p=>p.code)).toEqual(['M-9','M-8']);
  });
});
