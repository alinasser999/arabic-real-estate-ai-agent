import {describe,it,expect} from 'vitest';
import {createDemo} from '../src/testing.js';
import {runRequestMatches} from '../src/client-requests.js';
import {requiredToolForClearRequest} from '../src/intent-routing.js';

const apartment={project:'Madinaty',type:'apartment'};
const alerts=(s:Awaited<ReturnType<typeof createDemo>>)=>s.messages.filter(m=>m.text.startsWith('🔔'));

describe('client request matching',()=>{
  it('routes Egyptian Arabic and English client reminders to the save tool',()=>{
    expect(requiredToolForClearRequest('عندي عميل عايز شقة 3 غرف في مدينتي تحت 6 مليون، فكرني لو نزلت حاجة')).toBe('save_client_request');
    expect(requiredToolForClearRequest('نبهني لو نزلت شقة 3 غرف في مدينتي تحت 6 مليون')).toBe('save_client_request');
    expect(requiredToolForClearRequest('client wants a 3 bedroom apartment in Madinaty under 6 million; alert me')).toBe('save_client_request');
    expect(requiredToolForClearRequest('client wants a 3 bedroom apartment in Madinaty')).toBe('save_client_request');
  });

  it('saves the request, sends up to two current matches and records every match',async()=>{
    const s=await createDemo();try{
      const result=await s.tool('101','save_client_request',{criteria:{...apartment,bedrooms:1},label:'عميل شقة غرفة واحدة'});
      expect(result.count).toBe(6);expect(result.sentCount).toBe(2);
      const saved=await s.db.query<{id:string}>('SELECT id FROM client_requests WHERE employee_id=?',[ 'e1' ]);
      expect(saved).toHaveLength(1);expect(result.id).toBe(saved[0]!.id);
      expect(await s.db.query('SELECT code FROM request_matches WHERE request_id=?',[result.id])).toHaveLength(6);
      expect(await s.db.query("SELECT id FROM audit WHERE operation_id=? AND outcome='committed'",[result.id])).toHaveLength(1);
      await s.drain();
      expect(s.messages.filter(m=>m.text.startsWith('الوحدة '))).toHaveLength(2);
      await runRequestMatches(s.engine);await s.drain();expect(alerts(s)).toHaveLength(0);
    }finally{await s.close();}
  });

  it('alerts once when a new unit matches and does not duplicate it next run',async()=>{
    const s=await createDemo();try{
      await s.tool('101','save_client_request',{criteria:{...apartment,transaction:'sale',bedrooms:4},label:'أسرة تحتاج أربع غرف'});
      await s.drain();
      const base=await s.property('M-04');
      const added={...base,code:'M-21',transaction:'sale' as const,bedrooms:4,ownerName:'Confidential Owner',ownerPhone:'01234567890',privateNotes:'private owner note'};
      await s.db.query('INSERT INTO demo_inventory(code,body) VALUES(?,?)',[added.code,JSON.stringify(added)]);
      await runRequestMatches(s.engine);await s.drain();
      expect(alerts(s)).toHaveLength(1);
      expect(alerts(s)[0]!.text).toContain('M-21');
      expect(alerts(s)[0]!.text).not.toContain('Confidential Owner');
      expect(alerts(s)[0]!.text).not.toContain(added.ownerPhone);
      expect(alerts(s)[0]!.text).not.toContain('private owner note');
      await runRequestMatches(s.engine);await s.drain();expect(alerts(s)).toHaveLength(1);
    }finally{await s.close();}
  });

  it('alerts when an existing unit drops into the saved price range',async()=>{
    const s=await createDemo();try{
      await s.tool('101','save_client_request',{criteria:{...apartment,transaction:'sale',maxPrice:3050000},label:'شقة بسقف ثلاثة ملايين'});
      await s.drain();expect(alerts(s)).toHaveLength(0);
      await s.manualEdit('M-01',{price:3000000});
      await runRequestMatches(s.engine);await s.drain();
      expect(alerts(s)).toHaveLength(1);expect(alerts(s)[0]!.text).toContain('M-01');
    }finally{await s.close();}
  });

  it('keeps admin match cards and alerts free of owner data and free-text labels',async()=>{
    const s=await createDemo();try{
      await s.manualEdit('M-01',{ownerName:'Confidential Owner Name',ownerPhone:'01234567890',privateNotes:'Confidential owner notes',address:'Confidential Owner Name; Confidential owner notes'});
      const saved=await s.tool('100','save_client_request',{criteria:{...apartment,transaction:'sale'},label:'Owner Alias Not In Inventory'});
      const added={...(await s.property('M-04')),code:'M-21',transaction:'sale' as const,bedrooms:4,ownerName:'Other Confidential Owner',ownerPhone:'01112223334',privateNotes:'Other confidential notes'};
      await s.db.query('INSERT INTO demo_inventory(code,body) VALUES(?,?)',[added.code,JSON.stringify(added)]);
      await runRequestMatches(s.engine);await s.drain();
      const sent=JSON.stringify(s.messages);
      expect(sent).not.toContain('Confidential Owner Name');expect(sent).not.toContain('01234567890');expect(sent).not.toContain('Confidential owner notes');
      expect(sent).not.toContain('Other Confidential Owner');expect(sent).not.toContain('01112223334');expect(sent).not.toContain('Other confidential notes');expect(sent).not.toContain('Owner Alias Not In Inventory');
      expect(saved.id).toBeTruthy();expect(alerts(s)).toHaveLength(1);
    }finally{await s.close();}
  });

  it('prevents another broker from cancelling a request and rejects phone-like labels',async()=>{
    const s=await createDemo();try{
      await expect(s.tool('101','save_client_request',{criteria:apartment,label:'عميل 01012345678'})).rejects.toThrow('بيانات تواصل');
      const saved=await s.tool('101','save_client_request',{criteria:{...apartment,bedrooms:4},label:'عميل أربع غرف'});
      await expect(s.tool('102','cancel_client_request',{id:saved.id})).rejects.toThrow('تابع لحسابك');
      await s.tool('101','cancel_client_request',{id:saved.id});
      expect((await s.tool('101','list_client_requests',{})).requests).toHaveLength(0);
    }finally{await s.close();}
  });

  it('does not alert for an expired request',async()=>{
    const s=await createDemo();try{
      await s.tool('101','save_client_request',{criteria:{...apartment,transaction:'sale',bedrooms:4},label:'عميل أربع غرف'});
      const base=await s.property('M-04');
      const added={...base,code:'M-21',transaction:'sale' as const,bedrooms:4};
      await s.db.query('INSERT INTO demo_inventory(code,body) VALUES(?,?)',[added.code,JSON.stringify(added)]);
      const now=s.store.now();s.store.now=()=>now+61*86400000;
      await runRequestMatches(s.engine);await s.drain();expect(alerts(s)).toHaveLength(0);
    }finally{await s.close();}
  });
});
