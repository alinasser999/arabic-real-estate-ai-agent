import {describe,it,expect} from 'vitest';
import {sanitize} from '../src/security.js';
// Masking «اسم المالك …» questions hid the unit code, so the model guessed another unit (M-111 → M-120).
describe('sanitize owner-name masking',()=>{
 it('keeps questions about the owner name intact',()=>{
  expect(sanitize('هو اسم المالك بتاع M-111؟')).toBe('هو اسم المالك بتاع M-111؟');
  expect(sanitize('ايه اسم المالك؟')).toBe('ايه اسم المالك؟');
 });
 it('still masks a supplied owner name',()=>{
  expect(sanitize('اسم المالك: أحمد محمود')).toContain('[اسم المالك محجوب]');
  expect(sanitize('اسم المالك هو أحمد')).toContain('[اسم المالك محجوب]');
  expect(sanitize('owner name: Ali')).toContain('[اسم المالك محجوب]');
  expect(sanitize('اسم المالك احمد على')).toContain('[اسم المالك محجوب]');
 });
});
