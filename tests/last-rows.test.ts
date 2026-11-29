import {describe,it,expect} from 'vitest';
import {firstRowCount,lastRowCount} from '../src/row-reference.js';

describe('first/last row counts',()=>{
  it('reads «آخر N» separately from «أول N»',()=>{
    expect(lastRowCount('امسح آخر خمس صفوف في وحدات مدينتي')).toBe(5);
    expect(lastRowCount('شوف، إنت آخر خمس وحدات فين؟ وامسحهم')).toBe(5);
    expect(lastRowCount('عايز امسح اخر خمسه')).toBe(5);
    expect(lastRowCount('عايز امسح اول خمسه')).toBeUndefined();
    expect(firstRowCount('عايز امسح اول خمسه')).toBe(5);
    expect(firstRowCount('امسح آخر خمس صفوف')).toBeUndefined();
    expect(firstRowCount('امسح اول 3 وحدات')).toBe(3);
  });
});
