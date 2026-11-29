import {describe,it,expect} from 'vitest';
import {buildCompareUnitsSvg,compareUnitsSummary,type CompareUnit} from '../src/compare-units.js';
import {requiredToolForClearRequest} from '../src/intent-routing.js';
import {createDemo} from '../src/testing.js';

const unit=(code:string,price:number,area:number):CompareUnit=>({code,project:'Madinaty',type:'apartment',area,price,status:'available'});

describe('unit comparison',()=>{
 it('names the cheapest per square meter and the largest unit',()=>{
  const summary=compareUnitsSummary([unit('A-1',3000000,100),unit('C-3',2000000,80)]);
  expect(summary).toContain('الأرخص في سعر المتر: C-3 (25,000 جنيه للمتر)');expect(summary).toContain('الأكبر مساحة: A-1 (100 م²)');
 });

 it('builds an English table that highlights the lowest price per square meter',()=>{
  const svg=buildCompareUnitsSvg([unit('A-1',3000000,100),unit('B-2',2400000,120)]);
  expect(svg).toContain('Acme Realty - Unit comparison');expect(svg).toContain('Lowest price per m²');expect(svg).toContain('A-1');expect(svg).toContain('Price per m² (EGP)');
 });

 it('routes compare requests with unit codes to compare_units',()=>{
  for(const text of ['قارن M-01 و M-02','قارنلي بين M-01 و M-03','compare M-01 vs M-02','مقارنة بين M-01 و M-02'])expect(requiredToolForClearRequest(text)).toBe('compare_units');
 });

 it('sends a PNG comparison photo and a text summary',async()=>{
  const s=await createDemo();
  try{
   const result=await s.tool('101','compare_units',{codes:['m-01','M-02']});await s.engine.drainOutbox();
   expect(result).toMatchObject({queued:1,media:{kind:'photo'},codes:['M-01','M-02']});expect(result.caption).toContain('M-01 و M-02');
   const photo=s.messages.find(message=>message.media?.kind==='photo')!;const png=await s.media.get(photo.media!.id);
   expect(png.mime).toBe('image/png');expect(png.bytes.subarray(0,8)).toEqual(Buffer.from([137,80,78,71,13,10,26,10]));
   expect(s.messages.some(message=>message.text===result.summary)).toBe(true);
  }finally{await s.close();}
 });

 it('refuses unknown or unavailable codes by naming them',async()=>{
  const s=await createDemo();
  try{
   await expect(s.tool('101','compare_units',{codes:['M-01','ZZ-99']})).rejects.toThrow('ZZ-99');
   await expect(s.tool('101','compare_units',{codes:['M-01','M-20']})).rejects.toThrow('M-20');
   await expect(s.tool('101','compare_units',{codes:['M-01','m-01']})).rejects.toThrow('وحدتين');
  }finally{await s.close();}
 });

 it('keeps owner data out of the photo caption, summary and tool result',async()=>{
  const s=await createDemo();
  try{
   await s.manualEdit('M-01',{ownerName:'مالك سري للاختبار',ownerPhone:'01123456789',privateNotes:'ملاحظة داخلية للاختبار'});
   const result=await s.tool('100',"compare_units",{codes:['M-01','M-02']});await s.engine.drainOutbox();
   for(const value of [JSON.stringify(result),JSON.stringify(s.messages)]){
    expect(value).not.toContain('مالك سري للاختبار');expect(value).not.toContain('01123456789');expect(value).not.toContain('ملاحظة داخلية للاختبار');
   }
  }finally{await s.close();}
 });
});
