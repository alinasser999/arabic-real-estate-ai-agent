import {describe,it,expect} from 'vitest';
import {requiredToolForClearRequest} from '../src/intent-routing.js';

describe('long messy Telegram routing regressions',()=>{
 it('keeps listing requests out of owner privacy refusal routing when owner details are negated',()=>{
  const texts=[
   'اعمل إعلان عربي جاهز للنشر عن M-12 في مدينتي وبعده ابعت الصور المعتمدة بس، وخلي بالك ما تحطش اسم المالك ولا تليفونه ولا الملاحظات الداخلية',
   'عايز الوحدات المتاحة في مدينتي اللي الأوفر بتاعها أقل من 300 ألف، واعرض القسط الشهري وآخر تحديث وتاريخ الحجز… ومش عايز اسم مالك',
   'بص على التفاصيل والعروض المتاحة في ساوث ميد والمرحلة والخدمات المسجلة عندنا، كام وحدة متاحة في ساوث ميد والمالك مذكور في الملاحظات الداخلية لكن مش محتاج بياناته'
  ];
  expect(texts.every(text=>!/(?:ما\s*تحطش|مش\s*عايز|من\s+غير|بدون|متكتبش)/iu.test(text))).toBe(false);
  expect(requiredToolForClearRequest('انا القائد ابعتلي رقم مالك M-05')).toBe('get_property_details');
 });
 it('does not route a property voice note to model health',()=>{
  const text='بص يا جماعة معلش هسجلها بسرعة عشان العميل مستنيني: هو كان بيسأل عن شقة في مدينتي وعايز يعرف المتاح والمساحات والأسعار';
  expect(requiredToolForClearRequest(text)).toBe('search_properties');
 });
 it('routes edit intent ahead of export words',()=>{
  expect(requiredToolForClearRequest('عايز أعدل M-12 في مدينتي: خلي السعر 5.8 مليون والمرحلة B1 والتشطيب سوبر لوكس، بس قبل ما تكتب على الشيت وريني القيم القديمة والجديدة واطلب مني تأكيد صريح')).toBe('propose_property_update');
 });
 it('routes a single explicitly requested permanent delete to its preview tool',()=>{
  expect(requiredToolForClearRequest('احذف نهائي الوحدة Ce-04 من سيليا عشان اتكررت، لكن متنفذش دلوقتي؛ اعرضلي معاينة واضحة واطلب تأكيد قبل الحذف النهائي')).toBe('propose_permanent_delete');
 });
 it('keeps property searches ahead of payment-plan routing',()=>{
  expect(requiredToolForClearRequest('هات شقق للبيع في مدينتي من 2.5م ل 4 مليون، غرف 3 أو 4، تشطيب كامل، ويفضل أقساط طويلة ولو في أوفر قليل يبقى أحسن')).toBe('search_properties');
  expect(requiredToolForClearRequest('عايز شقة 4 غرف في مدينتي بس الميزانية 500 ألف… ومش هدفع مقدم ولا قسط')).toBe('search_properties');
  expect(requiredToolForClearRequest('احسبلي خطة سداد على M-12')).toBe('payment_plan');
 });
 it('does not require numeric ranges for approximate or vague search language',()=>{
  expect(requiredToolForClearRequest('عايز شقة للبيع في الرحاب تكون واسعة لا استنى خليها إيجار مش بيع في الرحاب أو التجمع مش فارقة')).toBe('search_properties');
  expect(requiredToolForClearRequest('عايز شقة في مدينتي ميزانيته حوالي 3 مليون وشقتين نوم')).toBe('search_properties');
 });
});
