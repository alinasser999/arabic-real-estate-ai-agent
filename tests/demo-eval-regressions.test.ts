import {describe,it,expect} from 'vitest';
import {createDemo} from '../src/testing.js';
import {grade,materializeCase,resolveUnit,type Case} from '../scripts/demo-eval.js';

describe('demo eval grader regressions',()=>{
 it('recognizes common Egyptian Arabic no-match wording',async()=>{
  const s=await createDemo();try{
   const units=await s.inventory.list();
   const c:Case={id:'no-match-check',role:'broker',text:'search',category:'search',critical:false,writes:'none',expect:{truth:{kind:'exists',filter:{project:'no-such-project'}},noChinese:true}};
   for(const phrase of ['ملقيتش وحدات','مالقيتش وحدات','مفيش وحدات','لا توجد وحدات','ما لقيتش وحدات'])expect(grade(c,[phrase],['search_properties'],units).pass).toBe(true);
  }finally{await s.close();}
 });

 it('materializes post-test unit codes using code order and updates the grader reference',async()=>{
  const s=await createDemo();try{
   const units=await s.inventory.list();
   const c:Case={id:'listing-code',role:'broker',text:'بوست للوحدة {{unitCode}}',category:'listing',critical:true,writes:'none',expect:{tool:'generate_listing_post',unitRef:{project:'Madinaty',status:'available',position:1,orderByCode:true},noChinese:true}};
   const expected=resolveUnit(c.expect.unitRef!,units)!;const actual=materializeCase(c,units);
   expect(actual.text).toContain(expected.code);expect(actual.expect.unitRef).toEqual({code:expected.code});
  }finally{await s.close();}
 });
});
