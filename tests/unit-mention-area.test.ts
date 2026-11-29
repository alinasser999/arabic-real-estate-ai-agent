import {describe,it,expect} from 'vitest';
import {canonicalUnitMentions} from '../src/intent-routing.js';

describe('canonicalUnitMentions',()=>{
  it('never turns an area unit like 115 m2 into a unit code',()=>{
    expect(canonicalUnitMentions('شقة 115 m2 في مدينتي',['M-02'])).toBe('شقة 115 m2 في مدينتي');
    expect(canonicalUnitMentions('مساحة 120m2',['M-02'])).toBe('مساحة 120m2');
    expect(canonicalUnitMentions('عدل اول صف اللي m 01',['M-01'])).toBe('عدل اول صف اللي M-01');
    expect(canonicalUnitMentions('Sm 1 خليها سولد',['SM-01'])).toBe('SM-01 خليها سولد');
  });
});
