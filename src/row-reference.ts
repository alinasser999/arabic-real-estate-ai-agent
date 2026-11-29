const ordinals:Record<string,number>={اول:1,الاول:1,الاولى:1,الاولاني:1,تاني:2,التاني:2,الثاني:2,الثانية:2,التانية:2,تالت:3,التالت:3,الثالث:3,الثالثة:3,رابع:4,الرابع:4,خامس:5,الخامس:5,سادس:6,السادس:6,سابع:7,السابع:7,ثامن:8,الثامن:8,تاسع:9,التاسع:9,عاشر:10,العاشر:10};
export function firstRowCount(text:string,anchor='اول|first'):number|undefined{
 const normalized=text.replace(/[أإآ]/g,'ا').replace(/[٠-٩]/g,d=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
 if(new RegExp(String.raw`(?:^|\s)(?:${anchor})\s+(?:صفّين|صفين|سطرين|وحدتين|عقارين|two\s+rows?)(?=\s|$|[،,.!؟?])`,'iu').test(normalized))return 2;
 const match=normalized.match(new RegExp(String.raw`(?:${anchor})\s+(\d+|خمس[ةه]?|اربع[ةه]?|ثلاث[ةه]?|تلات[ةه]?|عشر[ةه]?|اتنين|اثنين)(?:\s*(?:صفوف|صف|وحدات|وحده|وحدة|rows?|units?)|(?=\s*(?:$|[،,.!؟?]|في|من|على|علي|هنا|يا)))`,'iu'));
 if(!match)return;const words:Record<string,number>={خمس:5,خمسة:5,خمسه:5,اربع:4,اربعة:4,اربعه:4,ثلاث:3,ثلاثة:3,ثلاثه:3,تلات:3,تلاتة:3,تلاته:3,عشر:10,عشرة:10,عشره:10,اتنين:2,اثنين:2};
 return words[match[1]!]??Number(match[1]);
}
const lastUnitNoun='(?:شقه|وحده|واحده|عقار|فيلا|ستوديو|صف|سطر|unit|apartment|villa|row)';
const singularLast=new RegExp(String.raw`(?:^|\s)(?:(?:اخر|الاخير[ه]?|احدث|اجدد|last|latest|newest)\s+${lastUnitNoun}|(?:ال)?${lastUnitNoun}\s+(?:الاخير[ه]?|الاحدث|الاجدد))(?=\s|$|[،,.!؟?])`,'iu');
const shownBackRef=/(?:اللي|الي|انت)\s+(?:بعت|عرضت|فاتت|فوق)|بعتها(?:لي)?|بعتتها|من\s+(?:النتيج|النتائج|الكروت|فوق)/iu;
/** «آخر خمس صفوف» / «آخر وحدة» / «last 5 rows»: same grammar as firstRowCount, counted from the end of the tab. */
export const lastRowCount=(text:string)=>{
 const n=firstRowCount(text,'اخر|الاخر|last');
 if(n!==undefined)return n;
 const normalized=text.replace(/[أإآ]/g,'ا').replace(/ى/g,'ي').replace(/ة/g,'ه');
 return !shownBackRef.test(normalized)&&singularLast.test(normalized)?1:undefined;
};
/** Data rows count from one after the header, including blank slots. */
export function rowPosition(text:string):number|undefined{
 const value=text.replace(/[أإآ]/g,'ا').replace(/[٠-٩]/g,d=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
 const ordinal=Object.keys(ordinals).sort((a,b)=>b.length-a.length).join('|');
 const match=new RegExp(`(?:^|\\s)(?:الصف|صف|row)\\s*(?:رقم\\s*)?(\\d+|${ordinal})(?=\\s|$)|(?:^|\\s)(${ordinal})\\s+صف(?=\\s|$)|^(?:عدل|غير|عدّل|غيّر)\\s+(${ordinal})(?=\\s|$)`,'iu').exec(value);
 if(!match)return;const token=match[1]??match[2]??match[3]!;const n=ordinals[token]??Number(token);
 return Number.isSafeInteger(n)&&n>0?n:undefined;
}
