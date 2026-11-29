import {describe,it,expect} from 'vitest';
import {zipSync,strToU8} from 'fflate';
import {importReplicaWorkbook} from '../src/sheet-import.js';
import {project} from '../src/security.js';
import type {Employee} from '../src/types.js';

const esc=(s:string)=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
function sheetXml(rows:Record<string,string>[]){
  const body=rows.map((row,ri)=>{
    const cells=Object.entries(row).map(([col,value])=>`<c r="${col}${ri+1}" t="inlineStr"><is><t>${esc(value)}</t></is></c>`).join('');
    return `<row r="${ri+1}">${cells}</row>`;
  }).join('');
  return `<worksheet><sheetData>${body}</sheetData></worksheet>`;
}
function workbook(tabs:{name:string;rows:Record<string,string>[]}[]){
  const files:Record<string,Uint8Array>={};
  files['xl/workbook.xml']=strToU8(`<workbook><sheets>${tabs.map((t,i)=>`<sheet name="${esc(t.name)}" sheetId="${i+1}" r:id="rId${i+1}"/>`).join('')}</sheets></workbook>`);
  files['xl/_rels/workbook.xml.rels']=strToU8(`<Relationships>${tabs.map((_,i)=>`<Relationship Id="rId${i+1}" Type="worksheet" Target="worksheets/sheet${i+1}.xml"/>`).join('')}</Relationships>`);
  tabs.forEach((t,i)=>{files[`xl/worksheets/sheet${i+1}.xml`]=strToU8(sheetXml(t.rows));});
  return zipSync(files);
}
const header={A:'code',B:'code abk',D:'الحالة',G:'الخدمة',H:'المرحلة',I:'العنوان',J:'نوع العقار',K:'المساحة',M:'عدد الغرف',N:'عدد الحمامات',O:'الاطلالة',P:'تشطيب',Q:'الاجمالي',W:'مدة التقسيط',AA:'اسم المالك',AB:'رقم المالك',AC:'المصدر',AD:'TEAM',AE:'ملاحظات عامة'};
const unit={A:'M-01',D:'AVAILABLE',G:'بيع-قسط',H:'B1',I:'شارع تجريبي 1',J:'شقة',K:'120',M:'3',N:'2',O:'وايد جاردن',P:'سوبر لوكس',Q:'3.500.000',W:'5 سنوات',AA:'مالك وهمي',AB:'01000000000',AC:'دوبزل',AD:'فريق مدينتي',AE:'ملاحظة داخلية'};
const broker:Employee={id:'b1',name:'وسيط',role:'broker',active:true,permissions:[]};
const director:Employee={id:'d1',name:'مدير',role:'director',active:true,permissions:[]};

describe('replica workbook import',()=>{
 it('maps a unit into canonical fields and labelled sheet columns',()=>{
  const r=importReplicaWorkbook(workbook([{name:'Madinaty ',rows:[header,unit]}]));
  const p=r.properties[0]!;
  expect(p.code).toBe('M-01');expect(p.project).toBe('Madinaty');expect(p.transaction).toBe('sale');
  expect(p.status).toBe('available');expect(p.price).toBe(3500000);expect(p.area).toBe(120);
  expect(p.bedrooms).toBe(3);expect(p.bathrooms).toBe(2);expect(p.paymentTerms).toBe('بيع-قسط - 5 سنوات');
  expect(p.sheet?.['المرحلة']).toBe('B1');
  expect(r.tabs[0]).toMatchObject({project:'Madinaty',imported:1});
 });
 it('keeps owner and internal columns in private fields only',()=>{
  const p=importReplicaWorkbook(workbook([{name:'Madinaty',rows:[header,unit]}])).properties[0]!;
  expect(p.ownerName).toBe('مالك وهمي');expect(p.ownerPhone).toBe('01000000000');
  expect(p.privateNotes).toContain('المصدر: دوبزل');expect(p.privateNotes).toContain('ملاحظة داخلية');
  const sheetText=JSON.stringify(p.sheet);
  expect(sheetText).not.toContain('مالك وهمي');expect(sheetText).not.toContain('01000000000');expect(sheetText).not.toContain('دوبزل');
 });
 it('hides owner and internal fields from brokers but not from directors',()=>{
  const p=importReplicaWorkbook(workbook([{name:'Madinaty',rows:[header,unit]}])).properties[0]!;
  const forBroker=JSON.stringify(project(p,broker));
  expect(forBroker).not.toContain('مالك وهمي');expect(forBroker).not.toContain('01000000000');
  expect(forBroker).not.toContain('دوبزل');expect(forBroker).not.toContain('ملاحظة داخلية');
  expect(forBroker).toContain('B1');
  expect(JSON.stringify(project(p,director))).toContain('مالك وهمي');
 });
 it('maps HOLD to reserved and reports skipped rows by reason',()=>{
  const hold={...unit,A:'M-02',D:'HOLD'};const unknown={...unit,A:'M-03',D:'WHATEVER'};const noPrice={...unit,A:'M-04',Q:''};
  const r=importReplicaWorkbook(workbook([{name:'Madinaty',rows:[header,hold,unknown,noPrice,{}]}]));
  expect(r.properties.map(p=>[p.code,p.status])).toEqual([['M-02','reserved']]);
  expect(r.tabs[0]!.skipped).toEqual({'unknown-status':1,'missing-price':1});
 });
 it('skips tabs without a code header and says why',()=>{
  const r=importReplicaWorkbook(workbook([{name:'el shorouk',rows:[{A:'-',D:'1411'}]},{name:'Madinaty',rows:[header,unit]}]));
  expect(r.skippedTabs).toEqual([{tab:'el shorouk',reason:'no-code-header'}]);
  expect(r.properties).toHaveLength(1);
 });
 it('refuses duplicate codes across tabs',()=>{
  expect(()=>importReplicaWorkbook(workbook([{name:'Madinaty',rows:[header,unit]},{name:'NouR',rows:[header,unit]}]))).toThrow('duplicate-codes:1');
 });
});

import {parseMoney as parseSheetMoney} from '../src/sheet-import.js';
import {it as itMoney,expect as expectMoney} from 'vitest';
// Live sheet prices are typed with mixed separators; a 3-digit trailing group is thousands, never a fraction.
itMoney('parses mixed-separator sheet prices as whole pounds',()=>{
  for(const [raw,n] of [['6,507.070',6507070],['8574.780',8574780],['2.200.000',2200000],['36.870',36870],['5,750,000',5750000],['3.5',3.5],['17000',17000]] as const)expectMoney(parseSheetMoney(raw)).toBe(n);
});
