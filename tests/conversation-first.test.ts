import {describe,expect,it,vi} from 'vitest';
import {parseNum} from '../src/sheet-text.js';
import {createDemo} from '../src/testing.js';
import type {ModelMessage} from '../src/types.js';

describe('parseNum Egyptian Arabic number words',()=>{
  it.each([
    ['خمسه مليون',5_000_000],
    ['خمسة مليون',5_000_000],
    ['ستة مليون ونص',6_500_000],
    ['تلاتة مليون',3_000_000],
    ['اربعة مليون وربع',4_250_000],
    ['سبعمية الف',700_000],
    ['مليون و200 الف',1_200_000],
    ['2 مليون و نص',2_500_000],
    ['مية الف',100_000],
    ['ميتين الف',200_000],
    ['تلتمية الف',300_000],
    ['ربعمية الف',400_000],
    ['خمسمية الف',500_000],
    ['ستمية الف',600_000],
    ['تمنمية الف',800_000],
    ['تسعمية الف',900_000],
    ['خمسة وعشرين الف',25_000],
    ['حداشر مليون',11_000_000],
    ['اتناشر مليون',12_000_000],
    ['عشرين مليون',20_000_000],
  ])('parses %s -> %d',(input,expected)=>{
    expect(parseNum(input)).toBe(expected);
  });
});

describe('conversation-first behavior',()=>{
  it('refines «خمسه مليون» keeping phases+sale, applies 4.5-5.5M, and never mixes rent',async()=>{
    const demo=await createDemo();
    try{
      await demo.manualEdit('M-01',{phase:'B10',type:'شقة',transaction:'sale',price:5_000_000});
      await demo.manualEdit('M-02',{phase:'B8',type:'شقة',transaction:'sale',price:4_800_000});
      await demo.manualEdit('M-03',{phase:'B11',type:'شقة',transaction:'sale',price:1_946_000});
      await demo.manualEdit('M-04',{phase:'B10',type:'شقة',transaction:'rent',price:14_000,rentPeriod:'month'});

      const first=await demo.say('100','عايز شقة للبيع في مدينتي B10 و B8 و B11');
      expect(first.some(t=>t.startsWith('الوحدة '))).toBe(true);

      const toolSpy=vi.spyOn(demo.tools,'call');
      const refined=await demo.say('100','لا انا عايزهم يبقو ب خمسه مليون');
      const searchCall=toolSpy.mock.calls.find(([,name])=>name==='search_properties');
      expect(searchCall?.[2]).toMatchObject({
        project:'Madinaty',
        transaction:'sale',
        minPrice:4_500_000,
        maxPrice:5_500_000,
      });
      const joined=refined.join('\n');
      expect(joined).toContain('حوالين 5 مليون (4.5–5.5)');
      expect(joined).not.toContain('للإيجار');
      expect(joined).not.toContain('1,946,000');
    }finally{await demo.close();}
  });

  it('asks one short question for bare «عايز شقة» without dumping cards',async()=>{
    const demo=await createDemo();
    try{
      const replies=await demo.say('100','عايز شقة');
      expect(replies).toHaveLength(1);
      expect(replies[0]).not.toContain('الوحدة ');
      expect(replies[0]).toMatch(/مشروع|ميزانية|؟/);
    }finally{await demo.close();}
  });

  it('answers opinion questions conversationally without tool calls',async()=>{
    const demo=await createDemo();
    try{
      const toolSpy=vi.spyOn(demo.tools,'call');
      const replies=await demo.say('100','رأيك إيه في السوق الفترة دي؟');
      expect(toolSpy).not.toHaveBeenCalled();
      expect(replies.length).toBeGreaterThan(0);
    }finally{await demo.close();}
  });

  it('searches immediately when clear criteria are given',async()=>{
    const demo=await createDemo();
    try{
      const replies=await demo.say('100','عايز شقة للبيع في مدينتي تحت 5 مليون');
      expect(replies.some(t=>t.startsWith('الوحدة '))).toBe(true);
    }finally{await demo.close();}
  });

  it('answers «هل دي اخر وحده ف مدينتي؟» and repeated «يحبيبي انا بسالك» without re-sending the card or clarify buttons',async()=>{
    const demo=await createDemo();
    try{
      await demo.manualEdit('M-19',{date:'17-11-2026',project:'Madinaty'});
      const first=await demo.say('100','اخر وحده ف مدينتي');
      expect(first.filter(t=>t.startsWith('الوحدة '))).toHaveLength(1);

      const beforeQ=demo.messages.length;
      const qReplies=await demo.say('100','هل دي اخر وحده ف مدينتي؟');
      expect(qReplies.some(t=>t.startsWith('الوحدة '))).toBe(false);
      expect(qReplies.join(' ')).toMatch(/M-19|أيوه/);
      expect(demo.messages.slice(beforeQ).some(m=>Boolean(m.buttons?.length))).toBe(false);

      // Even if understandingModel emits turnKind='unclear', repeated question is answered naturally without clarify buttons.
      demo.engine.understandingModel={
        complete:async()=>({role:'assistant',content:null,tool_calls:[{id:'u1',type:'function',function:{name:'understand',arguments:JSON.stringify({intents:[],turnKind:'unclear',language:'ar',tone:'neutral',confidence:0.3,clarify:'بتسأل عن إيه بالظبط؟',clarifyOptions:['أه','لا']})}}]}),
      };
      const beforeRepeat=demo.messages.length;
      const repeatReplies=await demo.say('100','يحبيبي انا بسالك');
      expect(repeatReplies.some(t=>t.startsWith('الوحدة '))).toBe(false);
      expect(repeatReplies.join(' ')).toMatch(/M-19|أيوه/);
      expect(demo.messages.slice(beforeRepeat).some(m=>Boolean(m.buttons?.length))).toBe(false);
    }finally{await demo.close();}
  });

  it('answers greetings warmly without calling any business tool',async()=>{
    const demo=await createDemo();
    try{
      const toolSpy=vi.spyOn(demo.tools,'call');
      const replies=await demo.say('100','أهلا ازيك');
      expect(toolSpy).not.toHaveBeenCalled();
      expect(replies.length).toBeGreaterThan(0);
      expect(replies.join(' ')).not.toContain('الوحدة ');
    }finally{await demo.close();}
  });

  it('answers real-estate concept questions conversationally without tool calls',async()=>{
    const demo=await createDemo();
    try{
      const toolSpy=vi.spyOn(demo.tools,'call');
      const replies=await demo.say('100','ايه الفرق بين التشطيب نص تشطيب والسوبر لوكس؟');
      expect(toolSpy).not.toHaveBeenCalled();
      expect(replies.length).toBeGreaterThan(0);
      expect(replies.join(' ')).not.toContain('الوحدة ');
    }finally{await demo.close();}
  });

  it('answers yes/no follow-up «هل دي اخر وحده؟» after cards without re-sending cards',async()=>{
    const demo=await createDemo();
    try{
      await demo.manualEdit('M-19',{date:'17-11-2026',project:'Madinaty'});
      const first=await demo.say('100','اخر وحده ف مدينتي');
      expect(first.filter(t=>t.startsWith('الوحدة '))).toHaveLength(1);

      const before=demo.messages.length;
      const replies=await demo.say('100','هل دي اخر وحده؟');
      expect(replies.some(t=>t.startsWith('الوحدة '))).toBe(false);
      expect(replies.join(' ')).toMatch(/M-19|أيوه/);
      expect(demo.messages.slice(before).some(m=>Boolean(m.buttons?.length))).toBe(false);
    }finally{await demo.close();}
  });
});
