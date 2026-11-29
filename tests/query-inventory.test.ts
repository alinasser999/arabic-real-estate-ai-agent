import {describe,it,expect,beforeAll,afterAll} from 'vitest';
import {createDemo,type TestSystem} from '../src/testing.js';
import {parseNum,projectName,serviceOf,transactionOf} from '../src/sheet-text.js';
import {matchesSearchFilters,searchPropertiesSchema} from '../src/tools.js';
import type {Property} from '../src/types.js';

const unit=(code:string,project:string,o:Partial<Property>&{service?:string}={}):Property=>{
  const {service,...rest}=o;const d=rest.installmentDuration;
  return {code,project,transaction:'sale',type:'شقة',address:'عمارة 12 مدخل ب شارع الجولف',status:'available',ownerName:'محمد علي',ownerPhone:'01012345678',privateNotes:'المصدر: عمر ايهاب؛الفريق: A',images:[],aiTouched:false,
    ...(service?{paymentTerms:[service,d].filter(Boolean).join(' - ')}:{}),...rest} as Property;
};
const units=[
  unit('M-01','Madinaty',{area:120,price:5000000,bedrooms:3,finishing:'لوكس',phase:'B1',service:'بيع قسط',installmentDuration:'7 سنين'}),
  unit('M-02','Madinaty',{area:90,bedrooms:3,status:'unavailable',service:'ايجار مفروش',finishing:'لوكس'}),
  unit('M-03','Madinaty',{area:200,price:8000000,bedrooms:2,finishing:'سوبر لوكس',service:'بيع كاش',garden:50}),
  unit('M-04','Madinaty',{area:150,price:12000000,bedrooms:4,status:'sold',finishing:'لوكس',service:'بيغ قسط'}),
  unit('M-05','Madinaty',{area:100,price:15000,bedrooms:2,service:'إيجار قانون'}),
  unit('N-01','NouR',{area:130,price:4500000,bedrooms:3,service:'بيع كاش',finishing:'نصف تشطيب'}),
  unit('N-02','NouR',{area:110,price:6500000,bedrooms:3,status:'reserved',service:'ايجار فانون'}),
];
let sys:TestSystem;
const q=(args:unknown,u='100')=>sys.tool(u,'query_inventory',args);
const codes=(r:any)=>r.rows.map((x:any)=>x.code);
beforeAll(async()=>{sys=await createDemo();await sys.db.query('DELETE FROM demo_inventory');for(const p of units)await sys.db.query('INSERT INTO demo_inventory(code,body) VALUES(?,?)',[p.code,JSON.stringify(p)]);});
afterAll(async()=>{await sys.close();});

describe('helpers',()=>{
  it('parses colloquial numbers',()=>{
    expect([parseNum('٥ مليون'),parseNum('5م'),parseNum('2.5 مليون'),parseNum('500 الف'),parseNum('5,000,000'),parseNum('1.2k')]).toEqual([5e6,5e6,2.5e6,5e5,5e6,1200]);
    expect(parseNum('120 م',true)).toBe(120);
  });
  it('resolves project aliases',()=>{
    expect(['مدينتى','madinty','نور سيتي','noor','south med','rehab','سيلا','tagamo3','التجمع الخامس'].map(projectName)).toEqual(['Madinaty','Madinaty','NouR','NouR','Southmeed','Elrehab','Celia','EL - Tgamo3','EL - Tgamo3']);
  });
  it('derives rent/sale from the service text and fixes misspellings',()=>{
    expect(transactionOf(units[1]!)).toBe('rent');expect(transactionOf(units[6]!)).toBe('rent');expect(transactionOf(units[3]!)).toBe('sale');
    expect(serviceOf(units[0]!)).toBe('بيع قسط');
  });
  it('search_properties filters rent by service text and accepts aliases',()=>{
    const f=searchPropertiesSchema.parse({transaction:'rent',project:'مدينتي'});
    expect(units.filter(p=>p.status==='available'&&matchesSearchFilters(p,f)).map(p=>p.code)).toEqual(['M-05']);
  });
});

describe('query_inventory',()=>{
  it('intersects several filters',async()=>{
    const r=await q({project:'مدينتي',filters:[{field:'bedrooms',op:'eq',value:3},{field:'status',op:'eq',value:'متاح'}]});
    expect(r.total).toBe(1);expect(codes(r)).toEqual(['M-01']);
  });
  it('handles between / gt with colloquial numbers',async()=>{
    expect(codes(await q({filters:[{field:'price',op:'between',value:['٤ مليون','٦ مليون']}]}))).toEqual(['M-01','N-01']);
    expect(codes(await q({filters:[{field:'price',op:'gt',value:'5م'}]}))).toEqual(['M-03','M-04','N-02']);
  });
  it('missing / present',async()=>{
    expect(codes(await q({filters:[{field:'السعر',op:'missing'}]}))).toEqual(['M-02']);
    expect((await q({project:'نور',filters:[{field:'finishing',op:'present'}]})).total).toBe(1);
  });
  it('rent via الخدمة with misspellings',async()=>{
    expect(codes(await q({filters:[{field:'service',op:'contains',value:'ايجار'}]}))).toEqual(['M-02','M-05','N-02']);
    expect(codes(await q({filters:[{field:'الخدمة',op:'eq',value:'ايجار قانون'}]}))).toEqual(['M-05','N-02']);
    expect(codes(await q({filters:[{field:'service',op:'contains',value:'بيع قسط'}]}))).toEqual(['M-01','M-04']);
    expect(codes(await q({filters:[{field:'transaction',op:'eq',value:'rent'}]}))).toHaveLength(3);
  });
  it('groups finishing with counts and sums',async()=>{
    const r=await q({project:'madinaty',groupBy:'finishing',metrics:[{op:'sum',field:'price'},{op:'avg',field:'area'}]});
    const lux=r.groups.find((g:any)=>g.key==='لوكس');
    expect(lux).toMatchObject({count:3,prices:[{transaction:'sale',sum_price:17000000,sum_price_count:2},{transaction:'rent',sum_price_count:0}]});expect(r.groups.find((g:any)=>g.key==='مش موجود في الشيت').count).toBe(1);
  });
  it('returns aggregate totals without groupBy and counts only values present',async()=>{
    const r=await q({project:'Madinaty',metrics:[{op:'sum',field:'price'},{op:'avg',field:'area'},{op:'min',field:'price'},{op:'max',field:'price'}]});
    const all=r.groups.find((g:any)=>g.key==='الكل');expect(r.base).toEqual({sale:3,rent:2,total:5});
    expect(all).toMatchObject({avg_area:132,avg_area_count:5,prices:[{transaction:'sale',sum_price:25000000,sum_price_count:3,min_price:5000000,max_price:12000000},{transaction:'rent',priceUnit:'جنيه شهريًا',sum_price:15000,sum_price_count:1,min_price:15000,max_price:15000}]});
  });
  it('lists distinct services',async()=>{
    const r=await q({distinct:'service'});
    expect(r.distinct.map((d:any)=>d.value).sort()).toEqual(['ايجار فانون','ايجار مفروش','بيغ قسط','بيع قسط','بيع كاش','إيجار قانون'].sort());
  });
  it('sorts and limits (top 3 priciest in Madinaty), missing last',async()=>{
    const r=await q({project:'مدينتي',sort:{field:'price',direction:'desc'},limit:3});
    expect(codes(r)).toEqual(['M-04','M-03','M-01']);expect(r.total).toBe(5);
    expect(codes(await q({project:'madinaty',sort:{field:'price',direction:'asc'},limit:5})).at(-1)).toBe('M-02');
  });
  it('project alias for NouR',async()=>{expect((await q({project:'نور'})).total).toBe(2);});
  it('defaults to every status but archived, explicit status narrows',async()=>{
    const all=await q({});expect(all.total).toBe(7);expect(all.rows.some((x:any)=>x.status==='unavailable')).toBe(true);
    expect(codes(await q({filters:[{field:'status',op:'eq',value:'مش متاح'}]}))).toEqual(['M-02']);
  });
  it('reads a sheet row',async()=>{
    const r=await q({project:'مدينتي',row:3});expect(r.found).toBe(true);expect(r.unit.code).toBe('M-03');expect(r.unit.price).toBe(8000000);
    expect((await q({project:'مدينتي',row:99})).found).toBe(false);
  });
  it('says not-in-sheet for a missing value',async()=>{
    const r=await q({filters:[{field:'code',op:'eq',value:'m02'}],select:['price']});expect(r.rows[0].price).toBe('مش موجود في الشيت');
  });
});

describe('address is private',()=>{
  const addr='عمارة 12 مدخل ب شارع الجولف';
  it('director sees it in query_inventory and details',async()=>{
    expect((await q({select:['address'],limit:1})).rows[0].address).toBe(addr);
    expect(JSON.stringify(await sys.tool('100','get_property_details',{code:'M-01'}))).toContain(addr);
  });
  it('brokers cannot query or receive it',async()=>{
    await expect(q({filters:[{field:'العنوان',op:'contains',value:'الجولف'}]},'101')).rejects.toThrow('البيانات دي للقائد ونائب القائد بس.');
    await expect(q({select:['address']},'101')).rejects.toThrow();
    expect(JSON.stringify(await sys.tool('101','get_property_details',{code:'M-01'}))).not.toContain('الجولف');
    expect(JSON.stringify(await q({project:'مدينتي',row:1},'101'))).not.toContain('الجولف');
  });
  it('broker cards, search results and listing posts omit it; director card keeps it',async()=>{
    const n=sys.messages.length;
    await sys.tool('101','search_properties',{project:'Madinaty'});await sys.tool('101','generate_listing_post',{code:'M-01'});await sys.drain();
    const broker=sys.messages.slice(n).map(m=>m.text).join(' ');expect(broker.length).toBeGreaterThan(50);expect(broker).not.toContain('الجولف');
    const m=sys.messages.length;await sys.tool('100','search_properties',{project:'Madinaty'});await sys.drain();await sys.drain();
    expect(sys.messages.slice(m).map(x=>x.text).join(' ')).toContain('الجولف');
  });
});

describe('privacy',()=>{
  it('director may filter and select private fields',async()=>{
    expect(codes(await q({filters:[{field:'source',op:'contains',value:'عمر'}],limit:2}))).toEqual(['M-01','M-02']);
    expect((await q({select:['ownerPhone'],limit:1})).rows[0].ownerPhone).toBe('01012345678');
  });
  it('brokers are blocked on admin-only fields in any position',async()=>{
    const msg='البيانات دي للقائد ونائب القائد بس.';
    for(const args of [{filters:[{field:'ownerName',op:'present'}]},{filters:[{field:'source',op:'contains',value:'عمر'}]},{select:['team']},{sort:{field:'notes'}},{groupBy:'المصدر'},{distinct:'ownerPhone'}])
      await expect(q(args,'101')).rejects.toThrow(msg);
  });
  it('brokers never receive private fields',async()=>{
    for(const r of [await q({},'101'),await q({project:'مدينتي',row:1},'101')]){
      const s=JSON.stringify(r);expect(s).not.toMatch(/ownerName|ownerPhone|01012345678|محمد علي|عمر ايهاب|privateNotes/);
    }
  });
});

describe('routing regressions',async()=>{
  const {requiredToolForClearRequest}=await import('../src/intent-routing.js');
  const {phaseMention}=await import('../src/phase.js');
  it('superlatives route to sorted search_properties while service-type questions go to query_inventory',()=>{
    expect(requiredToolForClearRequest('أغلى وحدة متاحة في الرحاب')).toBe('search_properties');
    expect(requiredToolForClearRequest('إيه أنواع الخدمات الموجودة في الشيت؟')).toBe('query_inventory');
  });
  it('«مصدر M-01» is a details lookup, never an export',()=>{
    expect(requiredToolForClearRequest('مين مصدر M-01')).toBe('get_property_details');
    expect(requiredToolForClearRequest('صدّر الشيت')).toBe('request_authorized_export');
  });
  it('a project alias is never a phase',()=>{
    expect(phaseMention('أغلى وحدة في الرحاب',['رحاب','B1'])).toBeUndefined();
    expect(phaseMention('وحدات b1',['رحاب','B1'])).toBe('b1');
  });
  it('request_authorized_export needs an explicit export word',async()=>{
    const ctx=(text:string)=>sys.context?.(text);void ctx;
    await expect(sys.tools.call({channel:'mock',userId:'100',chatId:'100',employee:await sys.store.employee({channel:'mock',userId:'100'}),inputText:'مين مصدر M-01',emit:async()=>{}} as any,'request_authorized_export',{})).rejects.toThrow('التصدير');
  });
});
