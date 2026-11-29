import {describe,it,expect} from 'vitest';
import {paymentPlan,paymentPlanSchema,paymentPlanText} from '../src/payment-plan.js';
import {requiredToolForClearRequest} from '../src/intent-routing.js';
import {createDemo} from '../src/testing.js';

describe('payment plan',()=>{
 it('computes down payment, rounded installments and totals for quarterly and monthly plans',()=>{
  const quarterly=paymentPlan(3100000,{downPaymentPercent:10,years:7,frequency:'quarterly'});
  expect(quarterly).toMatchObject({down:310000,remaining:2790000,count:28,installment:99600,total:3098800});
  const monthly=paymentPlan(3100000,{downPaymentPercent:10,years:7,frequency:'monthly'});
  expect(monthly).toMatchObject({count:84,installment:33200});
  expect(quarterly.installment%100).toBe(0);expect(quarterly.maintenance).toBeUndefined();
  expect(paymentPlan(2000000,{downPaymentPercent:20,years:5,frequency:'monthly',maintenancePercent:2}).maintenance).toBe(40000);
 });

 it('validates defaults and bounds of the input schema',()=>{
  expect(paymentPlanSchema.parse({price:1000000})).toMatchObject({downPaymentPercent:10,years:7,frequency:'quarterly'});
  expect(paymentPlanSchema.safeParse({price:1000000,years:16}).success).toBe(false);
  expect(paymentPlanSchema.safeParse({price:1000000,downPaymentPercent:91}).success).toBe(false);
  expect(paymentPlanSchema.safeParse({price:1000000,maintenancePercent:16}).success).toBe(false);
 });

 it('sends a plain Arabic plan for a unit code with safe unit fields only',async()=>{
  const s=await createDemo();
  try{
   await s.manualEdit('M-01',{ownerName:'مالك سري للاختبار',ownerPhone:'01123456789',privateNotes:'ملاحظة داخلية للاختبار'});
   const result=await s.tool('100','payment_plan',{code:'m-01'});
   expect(result.text).toContain('الوحدة M-01');expect(result.text).toContain('مدينتي');expect(result.text).toContain('شقة');
   expect(result.text).toContain('3,100,000 جنيه');expect(result.text).toContain('310,000 جنيه');expect(result.text).toContain('2,790,000 جنيه');
   expect(result.text).toContain('28 قسط كل 3 شهور');expect(result.text).toContain('99,600 جنيه');expect(result.text).toContain('3,098,800 جنيه');
   expect(result.text).toContain('ده حساب تقريبي');expect(result.text).not.toMatch(/[*#_`]/);
   expect(result).toMatchObject({count:28,installment:99600,total:3098800});
   expect(JSON.stringify(result)).not.toContain('مالك سري للاختبار');expect(JSON.stringify(result)).not.toContain('01123456789');expect(JSON.stringify(result)).not.toContain('ملاحظة داخلية للاختبار');
   await s.engine.drainOutbox();expect(s.messages.some(m=>m.text===result.text)).toBe(true);
   expect(JSON.stringify(s.messages)).not.toContain('مالك سري للاختبار');expect(JSON.stringify(s.messages)).not.toContain('01123456789');
  }finally{await s.close();}
 });

 it('computes from a typed price with monthly installments and one-time maintenance',async()=>{
  const s=await createDemo();
  try{
   const result=await s.tool('101','payment_plan',{price:2000000,downPaymentPercent:20,years:5,frequency:'monthly',maintenancePercent:2});
   expect(result.text).not.toContain('الوحدة');expect(result.text).toContain('400,000 جنيه');expect(result.text).toContain('26,700 جنيه');expect(result.text).toContain('60 قسط شهري على 5 سنين');
   expect(result.text).toContain('مصاريف الصيانة (2%): 40,000 جنيه');expect(result).toMatchObject({count:60,installment:26700,total:2002000});
  }finally{await s.close();}
 });

 it('refuses a request with neither a unit code nor a price',async()=>{
  const s=await createDemo();
  try{
   await expect(s.tool('101','payment_plan',{downPaymentPercent:10})).rejects.toThrow('كود الوحدة أو سعرها');
   await expect(s.tool('101','payment_plan',{code:'ZZ-99'})).rejects.toThrow('كود الوحدة غير موجود');
  }finally{await s.close();}
 });

 it('routes installment requests to payment_plan',()=>{
  for(const text of ['قسطلي M-01 على 7 سنين','عايز خطة سداد لشقة بـ 2 مليون','نظام تقسيط للوحدة M-03','payment plan for 3000000 over 5 years','اقساط 3 مليون على 5 سنين'])expect(requiredToolForClearRequest(text)).toBe('payment_plan');
 });
});
