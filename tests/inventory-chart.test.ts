import {describe,it,expect} from 'vitest';
import {buildInventoryChartSvg,inventoryChartBars,renderInventoryChartSvg} from '../src/inventory-chart.js';
import {requiredToolForClearRequest} from '../src/intent-routing.js';
import {retention} from '../src/maintenance.js';
import {createDemo} from '../src/testing.js';

describe('inventory chart',()=>{
 it('builds proportional stacked bars with English labels',()=>{
  const svg=buildInventoryChartSvg([{label:'Madinaty',available:2,reserved:0,sold:0},{label:'Celia',available:4,reserved:0,sold:0}],'2026-11-18');
  const heights=[...svg.matchAll(/<rect class="bar-available"[^>]*height="([0-9.]+)"/g)].map(match=>Number(match[1]));
  expect(heights).toHaveLength(2);expect(heights[1]).toBe(heights[0]! * 2);expect(svg).toContain('Acme Realty - Inventory 2026-11-18');expect(svg).toContain('Available');expect([...svg].every(char=>char.codePointAt(0)!<128)).toBe(true);
 });

 it('routes chart requests directly to the chart tool',()=>{
  for(const text of ['عايز رسم للمخزون','ابعتلي شارت المتاح','make an inventory chart','show a graph','رسم بياني للمشروعات'])expect(requiredToolForClearRequest(text)).toBe('inventory_chart');
 });

 it('sends a PNG photo to admins with all requested counts',async()=>{
  const s=await createDemo();
  try{
   const result=await s.tool('100','inventory_chart',{});await s.engine.drainOutbox();
   expect(result).toMatchObject({queued:1,media:{kind:'photo'}});expect(result.totals).toHaveProperty('available');expect(result.totals).toHaveProperty('reserved');expect(result.totals).toHaveProperty('sold');
   const photo=s.messages.find(message=>message.media?.kind==='photo')!;expect(photo.text).toContain('Total:');
   const png=await s.media.get(photo.media!.id);expect(png.mime).toBe('image/png');expect(png.bytes.subarray(0,8)).toEqual(Buffer.from([137,80,78,71,13,10,26,10]));
  }finally{await s.close();}
 });

 it('limits broker charts and captions to available counts and retains queued media',async()=>{
  const s=await createDemo();
  try{
   const result=await s.tool('101','inventory_chart',{groupBy:'type'});const [queued]=await s.db.query<{body:string}>('SELECT body FROM outbox WHERE status=\'queued\' ORDER BY created_at DESC LIMIT 1');
   const mediaId=JSON.parse(queued!.body).media.id as string;const available=(await s.inventory.list()).filter(p=>p.status==='available').length;
   expect(result.totals).toEqual({available});expect(result.caption).toBe(`Available: ${available}`);expect(result.caption).not.toMatch(/Reserved|Sold|Total/);
   await s.db.query('UPDATE media SET created_at=? WHERE id=?',[Date.now()-2*86400000,mediaId]);await s.db.query('UPDATE outbox SET created_at=? WHERE id=(SELECT id FROM outbox WHERE status=\'queued\' ORDER BY created_at DESC LIMIT 1)',[Date.now()-60*60*1000]);
   await retention(s.engine);expect((await s.media.get(mediaId)).mime).toBe('image/png');
  }finally{await s.close();}
 });

 it('maps Arabic property types to fixed English chart labels',async()=>{
  const s=await createDemo();
  try{
   const units=await s.inventory.list();const rows=inventoryChartBars(units.map(p=>({...p,type:'شقة'})),'type',['available']);
   expect(rows).toEqual([{label:'Apartment',available:units.filter(p=>p.status==='available').length,reserved:0,sold:0}]);
  }finally{await s.close();}
 });

 it('renders a PNG from the pure SVG chart builder',()=>{
  const png=renderInventoryChartSvg(buildInventoryChartSvg([{label:'Madinaty',available:3,reserved:1,sold:2}],'2026-11-18'));
  expect(png.subarray(0,8)).toEqual(Buffer.from([137,80,78,71,13,10,26,10]));
 });
});
