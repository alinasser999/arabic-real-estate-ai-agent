import {latinDigits,transactionOf} from './sheet-text.js';
import type {Property} from './types.js';

export const qualityLabels={
  'duplicate-code':'أكواد مكررة',
  'no-code-header':'تبويبات بدون صف عناوين صالح',
  'missing-status':'صفوف متخطاة بسبب غياب الحالة',
  'unknown-status':'صفوف متخطاة بسبب حالة غير معروفة',
  'missing-code':'صفوف متخطاة بسبب غياب الكود',
  'ambiguous-price':'فواصل ملتبسة في السعر',
  'low-sale-price':'سعر بيع أقل من ١٠٠ ألف',
  'high-rent-price':'إيجار أعلى من مليون',
  'missing-price':'سعر غير مسجل',
  'missing-area':'مساحة غير مسجلة',
  'missing-phase':'مرحلة غير مسجلة',
  'area-outlier':'مساحة خارج نطاق ٣٠ إلى ١٥٠٠ متر',
  'invalid-pics-link':'رابط الصور لا يشير إلى مجلد Drive',
};
type Issue=keyof typeof qualityLabels;
type QualityTab={
  rows:unknown[][];
  cols:Record<string,number>;
  props:Map<number,Property>;
  skipped:Record<string,number>;
  skippedRows:Map<number,Issue>;
};
export type QualityReport=ReturnType<typeof dataQuality>;

export function dataQuality(snapshot:{tabs:QualityTab[];skippedTabs:unknown[]}){
  const issues=Object.fromEntries(Object.entries(qualityLabels).map(([issue,label])=>[issue,{issue,label,count:0,codes:[] as string[]}]));
  const add=(issue:Issue,count:number,code?:string)=>{
    const entry=issues[issue]!;
    entry.count+=count;
    if(code&&/^[\p{L}\d][\p{L}\d_-]{0,39}$/u.test(code)&&/\d/.test(latinDigits(code))&&!/\d{10}/.test(latinDigits(code))&&entry.codes.length<10
      &&!entry.codes.some(example=>example.toUpperCase()===code.toUpperCase()))entry.codes.push(code);
  };
  add('no-code-header',snapshot.skippedTabs.length);
  for(const tab of snapshot.tabs){
    for(const [issue,count] of Object.entries(tab.skipped))if(Object.hasOwn(issues,issue))add(issue as Issue,count);
    for(const [index,row] of tab.rows.entries()){
      if(!index)continue;
      const code=String(row[tab.cols.code!]??'').trim();
      const skipped=tab.skippedRows.get(index);
      if(skipped)add(skipped,0,code);
      if(!code)continue;
      const rawPrice=row[tab.cols.price!];
      if(typeof rawPrice==='string'&&/\d[.٫]\d{3}(?!\d)/u.test(latinDigits(rawPrice)))add('ambiguous-price',1,code);
      const pics=String(row[tab.cols.pics!]??'').trim();
      if(pics&&!/^https:\/\/drive\.google\.com\/(?:drive\/(?:u\/\d+\/)?)?folders\/[\w-]+(?:[?#].*)?$/i.test(pics))add('invalid-pics-link',1,code);
      const p=tab.props.get(index);
      if(!p)continue;
      if(p.price===undefined)add('missing-price',1,code);
      else if(transactionOf(p)==='sale'&&p.price<100_000)add('low-sale-price',1,code);
      else if(transactionOf(p)==='rent'&&p.price>1_000_000)add('high-rent-price',1,code);
      if(p.area===undefined)add('missing-area',1,code);
      else if(p.area<30||p.area>1500)add('area-outlier',1,code);
      if(!p.phase?.trim())add('missing-phase',1,code);
    }
  }
  const skippedRows=snapshot.tabs.reduce((total,tab)=>total+Object.values(tab.skipped).reduce((sum,count)=>sum+count,0),0);
  return {skippedRows,issues:Object.values(issues).filter(issue=>issue.count>0)};
}

export function qualityReportText(report:QualityReport){
  return ['تقرير جودة بيانات الشيت',`صفوف متخطاة: ${report.skippedRows}`,
    ...report.issues.map(issue=>`${issue.label}: ${issue.count}${issue.codes.length?' — '+issue.codes.join('، '):''}`),
    ...(!report.issues.length?['مفيش مشاكل مرصودة.']:[]),
  ].join('\n');
}
