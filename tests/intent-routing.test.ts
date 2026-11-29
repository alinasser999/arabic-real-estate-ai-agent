import {describe,it,expect} from 'vitest';
import {combinedPropertyMediaRequest,requiredToolForClearRequest} from '../src/intent-routing.js';

describe('clear business intent routing',()=>{
 it('routes unit post requests in Arabic and English to the listing generator',()=>{
  expect(requiredToolForClearRequest('اعملي بوست للوحدة M-12')).toBe('generate_listing_post');
  expect(requiredToolForClearRequest('post for M-12 in English')).toBe('generate_listing_post');
  expect(requiredToolForClearRequest('بوست فيسبوك M-12')).toBe('generate_listing_post');
  expect(requiredToolForClearRequest('caption for unit M-12')).toBe('generate_listing_post');
  expect(requiredToolForClearRequest('بوست للوحدة M-12')).toBe('generate_listing_post');
 });

 it('routes exact property details, image, comparison and mutation requests to one bounded tool',()=>{
  expect(requiredToolForClearRequest('هات تفاصيل الوحدة M-05')).toBe('get_property_details');
  expect(requiredToolForClearRequest('ابعت تفاصيل M-05')).toBe('get_property_details');
  expect(requiredToolForClearRequest('ابعت صور M-05')).toBe('get_property_images');
  expect(requiredToolForClearRequest('هات تفاصيل وصور M-05')).toBeUndefined();
  expect(requiredToolForClearRequest('ابعت صور وتفاصيل الوحدة M-05')).toBeUndefined();
  expect(combinedPropertyMediaRequest('هات تفاصيل وصور M-05')).toBe('M-05');
  expect(combinedPropertyMediaRequest('هات تفاصيل وصور M-05 و M-06')).toBeUndefined();
  expect(requiredToolForClearRequest('هات تفاصيل M-05 من غير صور')).toBe('get_property_details');
  expect(requiredToolForClearRequest('هات تفاصيل M-05 ومش عايز تبعت صور')).toBe('get_property_details');
  expect(requiredToolForClearRequest('هات صور M-05 من غير تفاصيل')).toBe('get_property_images');
  expect(combinedPropertyMediaRequest('هات تفاصيل M-05 من غير صور')).toBeUndefined();
  expect(combinedPropertyMediaRequest('هات تفاصيل M-05 ومش عايز تبعت صور')).toBeUndefined();
  expect(requiredToolForClearRequest('قارن M-01 و M-02 من ناحية السعر')).toBe('compare_units');
  expect(requiredToolForClearRequest('قارن M-01 وM-02 من حيث السعر والمساحة')).toBe('compare_units');
  expect(requiredToolForClearRequest('غير سعر M-05 إلى ٣٫٤ مليون')).toBe('propose_property_update');
  expect(requiredToolForClearRequest('شيل الوحدة M-05 من المتاح')).toBe('archive_property');
  expect(requiredToolForClearRequest('حذف نهائي للوحدة M-05')).toBe('propose_permanent_delete');
 });

 it('routes inventory search, report and export requests without exposing arbitrary tools',()=>{
  expect(requiredToolForClearRequest('هات شقق متاحة في مدينتي تحت ٥ مليون')).toBe('search_properties');
  expect(requiredToolForClearRequest('دور على شقق في Dubizzle لو مش موجودة عندنا')).toBe('search_properties');
  for(const text of ['كام فيلا عندنا في نور','عندنا كام شقة','how many villas in Madinaty','إجمالي الوحدات في الرحاب'])expect(requiredToolForClearRequest(text,true)).toBe('inventory_stats');
  expect(requiredToolForClearRequest('تقرير تغييرات الأسعار الأسبوع ده')).toBe('generate_inventory_report');
  expect(requiredToolForClearRequest('صدر كل بيانات الشيت')).toBe('request_authorized_export');
 });

 it('routes an explicit owner request for one unit through authorized details',()=>{
  expect(requiredToolForClearRequest('عايز اسم ورقم مالك الوحدة M-05')).toBe('get_property_details');
 });

 it('routes every explicit unit field question to details for the mentioned code(s)',()=>{
  for(const code of ['M-913','M-851','M-1004','Ce-20','N-156'])expect(requiredToolForClearRequest(`عايز مساحة وسعر ${code}، وكمان تشطيبه ومرحلة الوحدة؟`)).toBe('get_property_details');
  expect(requiredToolForClearRequest('عايز مساحة وسعر M-913 وM-851، وكمان التشطيب والمرحلة؟')).toBe('get_property_details');
 });

 it('routes named-project numeric comparisons to the inventory query',()=>{
  expect(requiredToolForClearRequest('madinaty ولا noor فيها وحدات متاحة أكتر؟')).toBe('query_inventory');
  expect(requiredToolForClearRequest('Madinaty ولا Noor متوسط السعر فيها أقل؟')).toBe('query_inventory');
  expect(requiredToolForClearRequest('متوسط السعر في madinaty كام؟')).toBe('query_inventory');
  expect(requiredToolForClearRequest('إجمالي السعر في madinaty كام؟')).toBe('query_inventory');
 });

 it('does not classify an unanchored demonstrative unit question as an inventory count',()=>{
  expect(requiredToolForClearRequest('الوحدة دي كام؟')).toBeUndefined();
 });

 it('routes explicit personal response-style updates in Arabic and English',()=>{
  expect(requiredToolForClearRequest('غيّر طريقة تعاملك وخلي الردود أقصر')).toBe('update_personal_memory');
  expect(requiredToolForClearRequest('remember your style: concise replies')).toBe('update_personal_memory');
 });

 it('leaves ambiguous edits and ordinary conversation to clarification or the normal assistant path',()=>{
  expect(requiredToolForClearRequest('تم تعديل M-05 إلى ٣٫٤ مليون')).toBeUndefined();
  expect(requiredToolForClearRequest('غير الحالة في الصف ٥ إلى محجوز')).toBeUndefined();
  expect(requiredToolForClearRequest('شكرا يا مساعد')).toBeUndefined();
  expect(requiredToolForClearRequest('قارن M-01 مع وحدة أخرى')).toBeUndefined();
 });

 it('routes a detected creation request to the create workflow only',()=>{
  expect(requiredToolForClearRequest('عندي شقة ٢٠٠ متر في مدينتي',true)).toBe('create_property');
  expect(requiredToolForClearRequest('zawed villa in NouR with installments 7 years',true)).toBe('create_property');
  expect(requiredToolForClearRequest('ضيفلي شقة، مقدم ٥٠٠ ألف وقسط شهري ٢٥ ألف',true)).toBe('create_property');
  expect(requiredToolForClearRequest('هات شقق في مدينتي')).not.toBe('create_property');
 });
});
