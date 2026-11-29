import {describe,it,expect} from 'vitest';
import {HybridMedia} from '../src/media.js';
import type {MediaStore} from '../src/types.js';

const store=(tag:string,id:string)=>{const calls:string[]=[];const s:MediaStore={put:async()=>{calls.push('put');return id;},get:async()=>{calls.push('get');return {bytes:Buffer.from(tag),mime:'x'};},remove:async()=>{calls.push('remove');}};return {s,calls};};

describe('HybridMedia',()=>{
  it('stores generated files locally and routes reads by id shape',async()=>{
    const local=store('local','11111111-2222-3333-4444-555555555555'),drive=store('drive','1AbCdEfGhIjKlMnOpQr');
    const m=new HybridMedia(local.s,drive.s);
    const id=await m.put(Buffer.from('xlsx'),'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    expect(local.calls).toEqual(['put']);expect(drive.calls).toEqual([]);
    expect(String((await m.get(id)).bytes)).toBe('local');
    expect(String((await m.get('1AbCdEfGhIjKlMnOpQr')).bytes)).toBe('drive');
    await m.remove(id);await m.remove('1AbCdEfGhIjKlMnOpQr');
    expect(local.calls).toEqual(['put','get','remove']);expect(drive.calls).toEqual(['get','remove']);
  });
});
