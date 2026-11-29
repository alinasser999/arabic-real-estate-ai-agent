import {describe,it,expect} from 'vitest';
import {createDemo} from '../src/testing.js';
import {DemoInventory} from '../src/inventory.js';
import {unitPositionRefs} from '../src/ordinal-reference.js';
import type {Property} from '../src/types.js';

/** Demo units plus extra tabs whose sheet order differs from code order. */
class MultiInventory extends DemoInventory{
  async list(){
    const base=await super.list();const mk=(project:string,code:string):Property=>({...base[0]!,code,project,address:`${project} ${code}`});
    const nour=['N-05','N-02','N-09'].map(c=>mk('NouR',c));
    const celia=['C-01','C-02'].map(c=>mk('Celia',c));
    const tgamo=['T-01','T-02','T-03','T-04','T-05'].map(c=>mk('EL - Tgamo3',c));
    const rehab=Array.from({length:12},(_,n)=>mk('Elrehab',`R-${String(n+1).padStart(2,'0')}`));
    const south=Array.from({length:8},(_,n)=>mk('Southmeed',`S-${String(n+1).padStart(2,'0')}`));
    return [...base,...nour,...celia,...tgamo,...rehab,...south];
  }
}
async function setup(){
  const s=await createDemo();const inv=new MultiInventory(s.db);(s.tools as any).inventory=inv;
  const tools:{name:string;args:any}[]=[];const prev=s.engine.model;
  s.engine.model={complete:async(m,t,o)=>{const r=await prev.complete(m,t,o);const c=r.tool_calls?.[0];if(c)tools.push({name:c.function.name,args:JSON.parse(c.function.arguments)});return r;}};
  return {s,tools};
}
const codeOf=(text:string)=>unitPositionRefs(text).map(r=>[r.n,r.project]);

describe('ordinal parsing',()=>{
  it.each([
    ['عايز صورة أول وحدة في مدينتي',1,'madinaty'],['تاني واحدة في نور',2,'nour'],['تالت شقة في سيليا',3,'celia'],
    ['خامس وحدة في التجمع',5,'tagamo3'],['خامس وحدة في التجمع الخامس',5,'tagamo3'],['عاشر واحدة في الرحاب',10,'rehab'],
    ['الوحدة رقم 7 في ساوث ميد',7,'southmeed'],['الوحدة رقم ٧ في ساوث ميد',7,'southmeed'],['awel wa7da fi madinaty',1,'madinaty'],
    ['tany wa7da fi nour city',2,'nour'],['talet sha2a fi celia',3,'celia'],['3asher wa7da fi rehab',10,'rehab'],
    ['first unit in Celia',1,'celia'],['الوحدة رقم 50 في الشروق',50,'shorouk'],['التامنة وحدة في مدينتي',8,'madinaty'],['وحدة تاسعة في مدينتي',undefined,undefined],
  ])('%s',(text,n,project)=>{
    const r=codeOf(text as string);
    if(n===undefined)expect(r).toEqual([]);else expect(r).toEqual([[n,project]]);
  });
  it('ignores plural counts and phone numbers',()=>{
    expect(codeOf('أول وحدتين في مدينتي')).toEqual([]);expect(codeOf('رقم 01123456789')).toEqual([]);expect(codeOf('أول 5 صفوف في مدينتي')).toEqual([]);
  });
});

describe('positional unit references in chat',()=>{
  it('photos: first unit in Madinaty resolves to M-01 and reaches get_property_images',async()=>{
    const {s,tools}=await setup();try{
      const before=s.messages.length;await s.say('100','عايز صورة أول وحدة في مدينتي');
      expect(tools.at(-1)).toMatchObject({name:'get_property_images',args:{code:'M-01'}});expect(s.messages.length).toBeGreaterThan(before);
    }finally{await s.close();}
  });
  it('uses sheet row order, not code order, per project',async()=>{
    const {s,tools}=await setup();try{
      await s.say('100','تفاصيل تاني واحدة في نور');expect(tools.at(-1)).toMatchObject({name:'get_property_details',args:{code:'N-02'}});
      await s.say('100','تفاصيل أول وحدة في نور');expect(tools.at(-1)!.args.code).toBe('N-05');
      await s.say('100','تفاصيل تالت شقة في سيليا');expect(tools.at(-1)!.args.code).toBeDefined();
      await s.say('100','تفاصيل خامس وحدة في التجمع');expect(tools.at(-1)!.args.code).toBe('T-05');
      await s.say('100','تفاصيل عاشر واحدة في الرحاب');expect(tools.at(-1)!.args.code).toBe('R-10');
      await s.say('100','تفاصيل الوحدة رقم ٧ في ساوث ميد');expect(tools.at(-1)!.args.code).toBe('S-07');
      await s.say('100','details awel wa7da fi madinaty');expect(tools.at(-1)!.args.code).toBe('M-01');
      await s.say('100','show first unit in Celia');expect(tools.at(-1)!.args.code).toBe('C-01');
    }finally{await s.close();}
  });
  it('compare by positions',async()=>{
    const {s,tools}=await setup();try{
      await s.say('100','قارن أول وحدة في مدينتي مع تاني وحدة في مدينتي');
      expect(tools.at(-1)).toMatchObject({name:'compare_units',args:{codes:['M-01','M-02']}});
    }finally{await s.close();}
  });
  it('edit preview by position (nothing written before confirmation)',async()=>{
    const {s}=await setup();try{
      s.engine.model={complete:async(m,_t,o)=>{
        expect(o?.requiredTool).toBe('propose_property_update');
        const code=/\b(M-\d+)\b/.exec(m.at(-1)?.content??'')![1]!;
        return {role:'assistant',content:null,tool_calls:[{id:'x',type:'function',function:{name:'propose_property_update',arguments:JSON.stringify({code,changes:{price:4000000}})}}]};
      }};
      const before=(await s.property('M-01')).price;
      const reply=(await s.say('100','غير سعر أول وحدة في مدينتي إلى ٤ مليون')).join(' ');
      expect(reply).toContain('M-01');expect((await s.pending('100'))?.kind).toBeDefined();expect((await s.property('M-01')).price).toBe(before);
    }finally{await s.close();}
  });
  it('asks one short question when no project is known, then completes on the project reply',async()=>{
    const {s,tools}=await setup();try{
      const r=await s.say('100','عايز صورة أول وحدة');expect(r).toEqual(['في أنهي مشروع؟']);expect(tools).toHaveLength(0);
      await s.say('100','نور');expect(tools.at(-1)).toMatchObject({name:'get_property_images',args:{code:'N-05'}});
    }finally{await s.close();}
  });
  it('reuses a project named recently in the conversation',async()=>{
    const {s,tools}=await setup();try{
      await s.say('100','تفاصيل أول وحدة في سيليا');expect(tools.at(-1)!.args.code).toBe('C-01');
      const r=await s.say('100','وصور تاني وحدة');expect(r).not.toContain('في أنهي مشروع؟');expect(tools.at(-1)).toMatchObject({name:'get_property_images',args:{code:'C-02'}});
    }finally{await s.close();}
  });
  it('out of range says how many units the project has',async()=>{
    const {s,tools}=await setup();try{
      const r=(await s.say('100','تفاصيل خامس وحدة في سيليا')).join(' ');
      expect(r).toContain('سيليا فيه 2 وحدة');expect(tools).toHaveLength(0);
    }finally{await s.close();}
  });
  it('shorouk is explained, not guessed',async()=>{
    const {s,tools}=await setup();try{
      const r=(await s.say('100','تفاصيل أول وحدة في الشروق')).join(' ');
      expect(r).toContain('الشروق');expect(r).toContain('عناوين');expect(tools).toHaveLength(0);
    }finally{await s.close();}
  });
  it('keeps owner data hidden from brokers',async()=>{
    const {s}=await setup();try{
      const r=(await s.say('101','تفاصيل أول وحدة في مدينتي')).join(' ');
      expect(r).toContain('M-01');expect(r).not.toContain('اسم المالك');expect(r).not.toContain('تواصل المالك');
    }finally{await s.close();}
  });
});
