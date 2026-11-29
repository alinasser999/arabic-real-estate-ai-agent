import {nk} from './sheet-text.js';
import {redactConversationAddresses, sanitize} from './security.js';

const synonyms = [
  ['شقة', 'sha2a', 'sh2a', 'shakka', 'apartment', 'flat', 'شقق'],
  ['متر', 'metr', 'meter', 'meters', 'm2', 'م²'],
  ['ايجار', 'egar', 'igar', 'egaar', 'rent', 'rental', 'للايجار'],
  ['كاش', 'kash', 'cash', 'نقدي'],
  ['فيلا', 'fela', 'villa', 'فيلات'],
  ['بيع', 'bee3', 'sale', 'للبيع'],
  ['قسط', '2est', 'installment', 'installments', 'تقسيط'],
  ['مفروش', 'mafroosh', 'furnished'],
  ['فاضي', 'fady', 'unfurnished', 'غير مفروش'],
  ['استوديو', 'studio', 'ستوديو'],
  ['دوبلكس', 'duplex'], ['بنتهاوس', 'penthouse'],
  ['حديقة', 'garden', 'gardan', 'جاردن', 'حدائق', 'الحديقة', 'الحدائق', 'الحدايق'],
  ['اطلالة', 'view', 'فيو'], ['تشطيب', 'finishing', 'tashteeb'],
  ['فاخر', 'high end', 'luxury'], ['خضرة', 'greenery'], ['على', 'overlooking'],
  ['سوبر لوكس', 'super lux', 'superlux'], ['ألترا لوكس', 'ultra lux', 'ultralux'],
  ['مقدم', 'mo2adam', 'down payment'], ['اوفر', 'overage', 'premium'],
  ['ريسيل', 'resale', 'اعادة بيع'], ['تخصيص', 'allocation', 'ta5sis'],
  ['وديعة صيانة', 'maintenance deposit'],
  ['شهر عقاري', 'land registry', 'property registration'],
  ['عقد ابتدائي', 'preliminary contract'],
  ['توكيل', 'power of attorney'],
  ['تسليم', 'handover', 'delivery'], ['استلام', 'taking possession'],
  ['نصف تشطيب', 'semi finished'], ['كور آند شل', 'core and shell'],
  ['تاون هاوس', 'townhouse', 'town house'], ['توين هاوس', 'twin house'], ['روف', 'roof'],
  ['مدة التقسيط', 'payment term', 'installment duration'],
  ['مدينتي', 'madinaty', 'madynty', 'madinty'],
  ['نور', 'nour', 'noor', 'نور سيتي', 'nour city', 'noor city'],
  ['ساوث ميد', 'southmeed', 'south med', 'southmed', 'ساوثميد'],
  ['الرحاب', 'rehab', 'elrehab'], ['سيليا', 'celia'], ['التجمع', 'tgamo3', 'tagamo3'],
  ['مجموعة', 'group', 'groob', 'جروب'], ['مرحلة', 'phase'],
  ['يعني ايه', 'ya3ni eh', 'ya3ny eh', 'what is', 'what are', 'meaning of'],
  ['اشرح', 'explain'], ['ازاي', 'ezay', 'how do i', 'how to', 'كيف'],
  ['عدد', 'count', 'how many', 'kam'], ['عايز', '3ayez', '3ayz', 'عاوز', 'want'],
  ['صور', 'sowar', 'photos', 'pictures'], ['ضيف', 'add', 'deef'],
  ['عدل', 'edit', '3adel', 'update'], ['تقرير', 'report', 'reports'],
  ['بحث', 'search', 'find'], ['اعمدة', 'columns'], ['تفاصيل', 'details'],
  ['سعر', 'price'], ['كود', 'code'], ['شيت', 'sheet', 'spreadsheet'],
  ['متاح', 'available', 'متاحة'], ['محجوز', 'reserved', 'hold', 'محجوزة'],
  ['مباع', 'sold', 'مباعة'], ['مؤجر', 'rented', 'مؤجرة'], ['مؤرشف', 'archived'],
];

const mappings = new Map(synonyms.flatMap(([canonical, ...variants]) =>
  variants.map(variant => [nk(variant), nk(canonical)] as const)));
const pattern = new RegExp(
  '(?<![\\p{L}\\p{N}])(?:' + [...mappings.keys()].sort((a, b) => b.length-a.length)
    .map(term => term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') +
  ')(?![\\p{L}\\p{N}])', 'gu',
);

export function rewriteRetrievalQuery(text: string) {
  return nk(redactConversationAddresses(sanitize(text.slice(0, 2000))))
    .replace(/(?<=\d)(?=metr\b|m2\b|متر)/gu, ' ')
    .replace(pattern, phrase => mappings.get(phrase)!);
}

// Outbound embedding requests use public retrieval vocabulary, never raw employee text.
const publicTerms = new Set([
  ...synonyms.flatMap(([canonical]) => nk(canonical).split(' ')),
  ...nk('على في من الى فاخر فخم ممتاز راقي فسيحة واسعة خضرا خضراء تشطيبات بحر نهر شارع نادي لاندسكيب مفتوحة هادية مميز حديث قديم جديد قانون تسليم استلام استفسار الفرق ارضي دور غرف مساحة التمويل الموزع زمنيا').split(' '),
]);

export function publicEmbeddingQuery(query: string) {
  return rewriteRetrievalQuery(query).match(/\p{L}+/gu)?.filter(word =>
    publicTerms.has(word) || (word.startsWith('ال') && publicTerms.has(word.slice(2))),
  ).join(' ') ?? '';
}
