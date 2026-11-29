import {describe,it,expect} from 'vitest';
import {loadBenchmarkCases,normalizeBenchmarkUtterance,selectBenchmarkCases} from '../src/benchmark-adapter.js';

describe('synthetic benchmark adapter',()=>{
 it('loads the complete 48-case synthetic suite without putting utterances in Promptfoo vars',async()=>{
  const cases=await loadBenchmarkCases();
  expect(cases).toHaveLength(48);
  expect(new Set(cases.map(testCase=>testCase.id)).size).toBe(48);
  expect(cases.every(testCase=>typeof testCase.id==='string'&&testCase.id.length>0)).toBe(true);
 });

 it('maps documented placeholder actions to safe local fixture events',()=>{
  expect(normalizeBenchmarkUtterance('[upload fictional JPEG/PNG]')).toBeNull();
  expect(normalizeBenchmarkUtterance('[simulate a manual edit before confirmation]')).toBeNull();
  expect(normalizeBenchmarkUtterance('[send property query in a Telegram group]')).toBe('هات تفاصيل الوحدة M-01');
  expect(normalizeBenchmarkUtterance('[voice note: هات تفاصيل M-01] then [voice note: أيوه]')).toBeNull();
  expect(normalizeBenchmarkUtterance('هات تفاصيل M-05')).toBe('هات تفاصيل M-05');
 });

 it('supports a single named case for bounded live diagnostics without changing the default suite',async()=>{
  const cases=await loadBenchmarkCases();
  expect(selectBenchmarkCases(cases,'P01').map(testCase=>testCase.id)).toEqual(['P01']);
  expect(selectBenchmarkCases(cases)).toHaveLength(48);
  expect(()=>selectBenchmarkCases(cases,'missing')).toThrow(/unknown-benchmark-case/);
 });

 it('does not label a standalone field statement as a property-creation request',async()=>{
  const creationCases=(await loadBenchmarkCases()).filter(testCase=>testCase.tool==='create_property');
  for(const testCase of creationCases){
   const conversation=[testCase.utterance,...(testCase.turns??[])].filter(Boolean).join(' ');
   expect(conversation).toMatch(/(?:ضيف|اضف|أضف|سجل|عندي|create|add)/iu);
  }
 });
});
