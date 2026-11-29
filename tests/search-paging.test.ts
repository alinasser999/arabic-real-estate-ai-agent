import {describe,it,expect} from 'vitest';
import {createDemo} from '../src/testing.js';
import {searchReplyText} from '../src/property-presentation.js';

describe('search paging (2 cards per page)',()=>{
  it('default search with 10 matches sends 2 cards + continuation button, and pressing sends the next 2',async()=>{
    const s=await createDemo();
    try{
      // Demo seed has 15 available sale apartments in Madinaty; keep 10.
      await s.db.query("DELETE FROM demo_inventory WHERE code IN ('M-14','M-15','M-17','M-18','M-19')");
      await s.say('101','عايز شقق للبيع في مدينتي');
      const cards1=s.messages.filter(m=>m.text.startsWith('الوحدة '));
      expect(cards1).toHaveLength(2);
      const closing=s.messages.at(-1)!;
      expect(closing.text).toContain('دول أول وحدتين من 10 وحدات');
      const moreBtn=closing.buttons?.find(b=>b.data.startsWith('more:')&&b.data.endsWith(':yes'));
      expect(moreBtn).toBeDefined();

      const before=s.messages.length;
      await s.receive({id:'cb-more-1',channel:'mock',userId:'101',chatId:'101',chatType:'private',text:'',callback:moreBtn!.data});
      const nextBatch=s.messages.slice(before);
      const cards2=nextBatch.filter(m=>m.text.startsWith('الوحدة '));
      expect(cards2).toHaveLength(2);
      expect(cards2.map(m=>m.text.split('\n')[0])).not.toEqual(cards1.map(m=>m.text.split('\n')[0]));
      const nextClosing=nextBatch.at(-1)!;
      expect(nextClosing.text).toContain('باقي 6 وحدات');
      expect(nextClosing.buttons?.some(b=>b.data===moreBtn!.data)).toBe(true);
    }finally{await s.close();}
  });

  it('explicit count keeps its own limit',async()=>{
    const s=await createDemo();
    try{
      await s.tool('101','search_properties',{project:'Madinaty',transaction:'sale',limit:5});
      await s.drain();
      expect(s.messages.filter(m=>m.text.startsWith('الوحدة '))).toHaveLength(5);
    }finally{await s.close();}
  });

  it('formats truncated closing line naturally with countArabic',()=>{
    expect(searchReplyText({count:96,sentCount:2,truncated:true})).toBe('دول أول وحدتين من 96 وحدة 👌 تحب أكمّل الباقي؟');
    expect(searchReplyText({count:96,sentCount:2,truncated:true,appliedFilters:{type:'apartment'}})).toBe('دول أول شقتين من 96 شقة 👌 تحب أكمّل الباقي؟');
  });
});
