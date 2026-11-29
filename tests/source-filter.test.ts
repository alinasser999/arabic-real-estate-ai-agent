import {describe,it,expect,afterEach} from 'vitest';
import {createDemo,type TestSystem} from '../src/testing.js';
import {matchesSearchFilters,searchPropertiesSchema} from '../src/tools.js';
import {inventoryStats,inventoryStatsSchema} from '../src/inventory-stats.js';
import type {Property} from '../src/types.js';

let sys:TestSystem|undefined;
afterEach(async()=>{await sys?.close();sys=undefined;});

const unit=(code:string,privateNotes:string|undefined,status='available',extra:Record<string,unknown>={})=>({code,project:'Madinaty',transaction:'sale',type:'شقة',status,price:1000000,area:100,privateNotes,...extra}) as unknown as Property;

describe('source and team filters',()=>{
  it('matches the normalized source inside privateNotes',()=>{
    const p=unit('M-1','المصدر: عمر إيهاب؛الفريق: A');
    expect(matchesSearchFilters(p,searchPropertiesSchema.parse({source:'عمر ايهاب'}))).toBe(true);
    expect(matchesSearchFilters(p,searchPropertiesSchema.parse({team:'a'}))).toBe(true);
  });

  it('excludes a non-matching source and a unit with no privateNotes',()=>{
    const other=unit('M-2','المصدر: سارة');
    const none=unit('M-3',undefined);
    const f=searchPropertiesSchema.parse({source:'عمر ايهاب'});
    expect(matchesSearchFilters(other,f)).toBe(false);
    expect(matchesSearchFilters(none,f)).toBe(false);
    expect(matchesSearchFilters(none,searchPropertiesSchema.parse({team:'A'}))).toBe(false);
  });

  it('covers every status except archived when a source filter is used',()=>{
    const f=searchPropertiesSchema.parse({source:'عمر'});
    expect(matchesSearchFilters(unit('M-4','المصدر: عمر','sold'),f)).toBe(true);
    expect(matchesSearchFilters(unit('M-5','المصدر: عمر','archived'),f)).toBe(false);
  });

  it('refuses source/team search for brokers',async()=>{
    sys=await createDemo();
    await expect(sys.tool('101','search_properties',{project:'Madinaty',source:'عمر'})).rejects.toThrow('البحث بالمصدر أو الفريق متاح للقائد ونائب القائد بس.');
  });
});

describe('inventory_stats by source and team',()=>{
  const units=[
    unit('M-10','المصدر: عمر إيهاب؛الفريق: A'),
    unit('M-11','المصدر: عمر إيهاب؛الفريق: B'),
    unit('M-12','المصدر: سارة؛الفريق: A'),
    unit('M-13',undefined),
    unit('M-14','ملاحظات: بدون مصدر'),
  ];

  it('groups by source with an unregistered bucket',()=>{
    const r=inventoryStats(units,inventoryStatsSchema.parse({groupBy:'source'}));
    expect(r.total).toBe(5);
    expect(Object.fromEntries(r.groups.map(g=>[g.key,g.count]))).toEqual({'عمر إيهاب':2,'سارة':1,'غير مسجل':2});
  });

  it('groups by team and filters by source',()=>{
    const byTeam=inventoryStats(units,inventoryStatsSchema.parse({groupBy:'team'}));
    expect(Object.fromEntries(byTeam.groups.map(g=>[g.key,g.count]))).toEqual({'A':2,'B':1,'غير مسجل':2});
    expect(inventoryStats(units,inventoryStatsSchema.parse({source:'عمر ايهاب'})).total).toBe(2);
  });

  it('refuses source/team grouping for brokers',async()=>{
    sys=await createDemo();
    await expect(sys.tool('101','inventory_stats',{groupBy:'source'})).rejects.toThrow('البحث بالمصدر أو الفريق متاح للقائد ونائب القائد بس.');
  });
});
