import {describe,it,expect} from 'vitest';
import {normalizePropertyValues} from '../src/tools.js';
import {pendingPreviewText} from '../src/engine.js';
import {parseNum} from '../src/sheet-text.js';

describe('add unit normalization and preview',()=>{
 it('normalizes canonical project, digits, installment years, date and phone',()=>{
  expect(normalizePropertyValues({project:'noor',price:'6.5m',area:'١٦٥',bedrooms:'٣',paid:'1.2m',installmentDuration:'7',reservedOn:'٥/١٠/٢٠٢٦',ownerPhone:'010 0000 0001'})).toMatchObject({project:'NouR',price:6500000,area:165,bedrooms:3,paid:1200000,installmentDuration:'7 سنوات',reservedOn:'5/10/2026',ownerPhone:'01000000001'});
 });
 it('parses common spoken Egyptian money amounts',()=>{
  expect(parseNum('تلت مليون ونص')).toBe(3500000);
  expect(parseNum('تلت مليون')).toBe(3000000);
  expect(parseNum('تلات مليون ونص')).toBe(3500000);
  expect(parseNum('ثلاث مليون ونص')).toBe(3500000);
  expect(parseNum('مليونين ونص')).toBe(2500000);
  expect(parseNum('مليون وربع')).toBe(1250000);
  expect(parseNum('ربع مليون')).toBe(250000);
  expect(parseNum('مليونين وربع')).toBe(2250000);
  expect(parseNum('نص مليون')).toBe(500000);
  expect(parseNum('ميت الف')).toBe(100000);
  expect(parseNum('خمسة وعشرين الف')).toBe(25000);
  expect(parseNum('٢٥ الف')).toBe(25000);
 });
 it('lists each supported written column using the sheet label',()=>{
  const text=pendingPreviewText('create_property',{preview:{code:'M-9',next:{area:165,garden:20,paid:1000000,monthlyInstallment:25000,yearlyInstallment:120000,installmentDuration:'7 سنوات',reservedOn:'5/10/2026',overage:300000,source:'Omar',team:'Nesour',notes:'note'}}});
  for(const label of ['المساحة','مساحة الجاردن','المدفوع','القسط الشهري','القسط السنوي','مدة التقسيط','تاريخ الحجز','الأوفر','المصدر','الفريق','ملاحظات'])expect(text).toContain(label);
 });
});
