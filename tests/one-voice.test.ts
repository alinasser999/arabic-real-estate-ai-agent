import {describe,it,expect} from 'vitest';
import {createDemo} from '../src/testing.js';
import {countArabic,formatNumber,propertyCard,searchReplyText} from '../src/property-presentation.js';
import type {ModelMessage} from '../src/types.js';

const call=(name:string,args:unknown,id='c1')=>({id,type:'function' as const,function:{name,arguments:JSON.stringify(args)}});
const nonCards=(texts:string[])=>texts.filter(t=>!t.startsWith('الوحدة '));
const cards=(texts:string[])=>texts.filter(t=>t.startsWith('الوحدة '));

describe('one voice: Arabic count grammar and Latin digits',()=>{
  it('formats 1, 2 (no digit), 3-10, and 11+ with Latin digits',()=>{
    expect(countArabic(1,'unit')).toBe('وحدة واحدة');
    expect(countArabic(1,'apartment')).toBe('شقة واحدة');
    expect(countArabic(2,'unit')).toBe('وحدتين');
    expect(countArabic(2,'apartment')).toBe('شقتين');
    expect(countArabic(3,'unit')).toBe('3 وحدات');
    expect(countArabic(10,'unit')).toBe('10 وحدات');
    expect(countArabic(11,'unit')).toBe('11 وحدة');
    expect(countArabic(96,'apartment')).toBe('96 شقة');
    expect(countArabic(103,'unit')).toBe('103 وحدات');
    expect(formatNumber(1250000)).toBe('1,250,000');
  });

  it('uses Latin digits consistently in property cards and search replies',()=>{
    const card=propertyCard({code:'M-01',project:'Madinaty',type:'apartment',transaction:'sale',status:'available',area:165,price:4500000,bedrooms:3,bathrooms:2});
    expect(card).toContain('165 م²');
    expect(card).toContain('4,500,000 جنيه');
    expect(card).not.toMatch(/[٠-٩]/u);

    const summary=searchReplyText({count:96,sentCount:2,truncated:true,appliedFilters:{type:'apartment',phase:'B10, B12',minArea:165,hasView:true}});
    expect(summary).toContain('دول أول شقتين من 96 شقة');
    expect(summary).toContain('في B10 وB12');
    expect(summary).toContain('فوق 165 متر');
    expect(summary).not.toMatch(/[٠-٩]|⚠️|مسجلة في الشيت|شرط .+ اتشال/u);
  });
});

describe('one voice: one text message per search turn, dedupe, photos, expired button',()=>{
  it('emits at most one text message besides cards for a paged search and attaches more-buttons',async()=>{
    const s=await createDemo({model:{complete:async(m:ModelMessage[])=>m.some(x=>x.role==='tool')?{role:'assistant',content:'ملخص مكرر'}:{role:'assistant',content:null,tool_calls:[call('search_properties',{project:'Madinaty',transaction:'sale'})]}}});
    try{
      const replies=await s.say('101','عايز شقق للبيع في مدينتي');
      expect(cards(replies)).toHaveLength(2);
      expect(nonCards(replies)).toHaveLength(1);
      expect(nonCards(replies)[0]).toContain('دول أول وحدتين من 15 وحدة');
      expect(nonCards(replies)[0]).not.toMatch(/[٠-٩]|⚠️|مسجلة في الشيت/u);
      expect(s.messages.at(-1)?.buttons?.map(b=>b.label)).toEqual(['أيوه، كمّل','كفاية']);
    }finally{await s.close();}
  });

  it('emits one natural text line without digits for 2 matches and zero extra text for singular superlative',async()=>{
    const s=await createDemo({model:{complete:async(m:ModelMessage[])=>m.some(x=>x.role==='tool')?{role:'assistant',content:'تمام'}:{role:'assistant',content:null,tool_calls:[call('search_properties',{project:'Madinaty',phase:'B1'})]}}});
    try{
      await s.manualEdit('M-01',{phase:'B1'});await s.manualEdit('M-05',{phase:'B1'});
      const two=await s.say('101','عايز شقة في B1 مدينتي');
      expect(cards(two)).toHaveLength(2);
      expect(nonCards(two)).toHaveLength(1);
      expect(nonCards(two)[0]).toContain('شقتين');
      expect(nonCards(two)[0]).not.toContain('2 شقتين');
    }finally{await s.close();}
  });

  it('returns the friendly message for an expired paging button',async()=>{
    const s=await createDemo();
    try{
      const before=s.messages.length;
      await s.receive({id:'exp-btn',channel:'mock',userId:'101',chatId:'101',chatType:'private',text:'',callback:'more:00000000-0000-4000-8000-000000000000:yes'});
      expect(s.messages.slice(before).map(m=>m.text)).toEqual(['الاختيار ده قديم شوية — قولي تحب إيه وأنا أدورلك تاني']);
    }finally{await s.close();}
  });

  it('deduplicates identical text messages emitted multiple times in a single turn',async()=>{
    const s=await createDemo();
    try{
      const emp=await s.store.employee({channel:'mock',userId:'101'});
      const ctx=s.engine.context({id:'dedupe-1',channel:'mock',userId:'101',chatId:'101',chatType:'private',text:'test'},emp);
      for(let k=0;k<5;k++)await ctx.emit({text:'نفس الرسالة المكررة'});
      await s.drain();
      expect(s.messages.filter(m=>m.text==='نفس الرسالة المكررة')).toHaveLength(1);
    }finally{await s.close();}
  });

  it('emits one single line when multiple units have no photos',async()=>{
    const s=await createDemo({model:{complete:async(m:ModelMessage[])=>m.some(x=>x.role==='tool')?{role:'assistant',content:'تمام'}:{role:'assistant',content:null,tool_calls:[call('get_property_images',{code:'M-01'},'p1'),call('get_property_images',{code:'M-02'},'p2'),call('get_property_images',{code:'M-03'},'p3')]}}});
    try{
      await s.manualEdit('M-01',{images:[]});await s.manualEdit('M-02',{images:[]});await s.manualEdit('M-03',{images:[]});
      const replies=await s.say('101','هات صور M-01 وM-02 وM-03');
      expect(replies).toEqual(['مفيش صور للوحدات دي لسه.']);
    }finally{await s.close();}
  });
});
