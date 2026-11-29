import {it,expect} from 'vitest';
import {createDemo} from '../src/testing.js';

// A client-request label must not carry a phone number, even with separators.
it('rejects phone numbers in client-request labels regardless of separators',async()=>{
  const s=await createDemo();try{
    const criteria={project:'Madinaty',transaction:'sale',bedrooms:3};
    for(const label of ['عميل 010 1234 5678','عميل 010-1234-5678','عميل (010) 1234.5678','عميل ٠١٠ ١٢٣٤ ٥٦٧٨'])
      await expect(s.tool('101','save_client_request',{criteria,label})).rejects.toThrow();
  }finally{await s.close();}
});
