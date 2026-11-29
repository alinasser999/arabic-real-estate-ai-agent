import {describe,expect,it} from 'vitest';
import {groundingFacts,unsupportedNumbers} from '../src/grounding.js';
import {createDemo} from '../src/testing.js';

describe('reply grounding',()=>{
  it('recognizes separators, Arabic digits, magnitudes, and numbers from the current request',()=>{
    const facts=groundingFacts([{price:3_500_000,paid:300_000,area:105.5,count:12}], 'حد أقصى ٤ مليون');
    expect(unsupportedNumbers('٣٫٥ مليون، المدفوع ٣٠٠ ألف، المساحة ۱۰۵٫۵، وعددهم 12. الحد 4,000,000.',facts)).toBe(0);
    expect(unsupportedNumbers('السعر 3.500.000 والمدفوع 300٬000.',facts)).toBe(0);
    expect(unsupportedNumbers('السعر 3 مليون و500 ألف.',facts)).toBe(0);
    expect(unsupportedNumbers('السعر 3.6 مليون، وعمولة 2٪.',facts)).toBe(2);
  });

  it('exempts dates and unit codes without authorizing their numeric fragments',()=>{
    const facts=groundingFacts([{code:'M-041',lastUpdate:'2026-11-19'}],'الوحدة N-043');
    expect(unsupportedNumbers('M-041، N-043، 2026-11-19 و١٩ نوفمبر ٢٠٢٦.',facts)).toBe(0);
    expect(unsupportedNumbers('السعر 41 والمساحة 43.',facts)).toBe(2);
  });

  it('allows approximate counts and rounding in stated averages only',()=>{
    const facts=groundingFacts([{count:12,avgPrice:3_546_200,avgArea:145.324,price:899_000,bedrooms:3}],'');
    expect(unsupportedNumbers('حوالي ١٣ وحدة. متوسط السعر ٣٫٥٥ مليون، ومتوسط المساحة ١٤٥٫٣٢ متر.',facts)).toBe(0);
    expect(unsupportedNumbers('عدد الوحدات حوالي ١٣. السعر ٣٬٥٥٠٬٠٠٠ في المتوسط.',facts)).toBe(0);
    expect(unsupportedNumbers('13 وحدة. حوالي 899001 جنيه. السعر ٣٫٥٥ مليون. حوالي 4 غرف.',facts)).toBe(4);
  });

  it('keeps owner fields and raw sheet notes out of broker tool replies',async()=>{
    const demo=await createDemo();
    try{
      const unit=(await demo.inventory.list())[0]!;
      await demo.manualEdit(unit.code,{notes:unit.ownerName,privateNotes:unit.ownerPhone});
      const reply=await demo.tool('101','get_property_details',{code:unit.code});
      for(const key of ['ownerName','ownerPhone','address','notes','privateNotes'])expect(reply).not.toHaveProperty(key);
      expect(JSON.stringify(reply)).not.toContain(unit.ownerName);
    }finally{await demo.close();}
  });

  it.each([true,false])('retries once without tools and falls back if needed (valid retry: %s)',async(valid)=>{
    let attempts=0,count=0;
    const demo=await createDemo({model:{complete:async(messages,tools)=>{
      if(messages.at(-1)?.role==='user')return {role:'assistant',content:null,tool_calls:[{
        id:'stats',type:'function',function:{name:'inventory_stats',arguments:'{}'},
      }]};
      if(++attempts===1)return {role:'assistant',content:'عندنا 9876 وحدة.'};
      expect(tools).toEqual([]);
      expect(messages.at(-1)?.content).toContain('الأرقام المسموح بها');
      return {role:'assistant',content:valid?`عندنا ${count} وحدة.`:'عندنا 9877 وحدة.'};
    }}});
    try{
      count=(await demo.inventory.list()).filter(p=>p.status!=='archived').length;
      const [reply]=await demo.say('100','كام وحدة في المخزون؟');
      expect(reply).toContain(valid?`عندنا ${count} وحدة`:`العدد ${count}`);
      expect(attempts).toBe(2);
      const audit=await demo.db.query<{details:string}>("SELECT details FROM audit WHERE kind='grounding-violation' ORDER BY created_at");
      expect(audit.map(row=>JSON.parse(row.details))).toEqual([
        {attempt:1,count:1},...(!valid?[{attempt:2,count:1}]:[]),
      ]);
    }finally{await demo.close();}
  });
});
