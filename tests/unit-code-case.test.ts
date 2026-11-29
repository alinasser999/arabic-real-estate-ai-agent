import {it,expect} from 'vitest';
import {createDemo} from '../src/testing.js';

// Routing upper-cases unit codes (e.g. "CE-02"); sheet codes keep their own case ("Ce-02").
it('finds a unit regardless of code letter case',async()=>{
  const s=await createDemo();try{
    const lower=await s.tool('101','get_property_details',{code:'m-01'}) as {code:string};
    expect(lower.code).toBe('M-01');
  }finally{await s.close();}
});
