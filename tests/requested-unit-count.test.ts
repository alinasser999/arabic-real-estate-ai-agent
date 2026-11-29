import {expect,test} from 'vitest';
import {requestedUnitCount,SEARCH_PAGE_SIZE} from '../src/tools.js';

test('default page is 2 and an explicit unit count overrides it without misreading rooms, areas or prices',()=>{
  expect(SEARCH_PAGE_SIZE).toBe(2);
  expect(requestedUnitCount('ابعتلي 5 شقق للبيع')).toBe(5);
  expect(requestedUnitCount('هات تلات وحدات في B12')).toBe(3);
  expect(requestedUnitCount('عايز 10 units in Madinaty')).toBe(10);
  for(const text of ['عايز شقة 3 غرف','شقق 150 متر','عايز شقق في مدينتي','شقة ب 5 مليون','ابعتلي 50 شقة'])expect(requestedUnitCount(text)).toBeUndefined();
});
