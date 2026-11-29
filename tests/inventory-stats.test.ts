import {describe,it,expect} from 'vitest';
import {inventoryStats,inventoryStatsSchema} from '../src/inventory-stats.js';
import type {Property} from '../src/types.js';

const unit=(o:Partial<Property>):Property=>({code:'X-1',project:'Madinaty',transaction:'sale',type:'apartment',address:'a',area:100,price:1000000,status:'available',ownerName:'مالك وهمي',ownerPhone:'01000000000',images:[],aiTouched:false,...o});

describe('inventory stats',()=>{
 const units=[
  unit({code:'A',price:1000000,area:100,sheet:{'المرحلة':'B1'}}),
  unit({code:'B',price:3000000,area:200,sheet:{'المرحلة':'B1'}}),
  unit({code:'C',status:'sold',price:9000000,area:300,sheet:{'المرحلة':'B2'}}),
  unit({code:'D',status:'archived',price:5,area:5}),
  unit({code:'E',project:'Celia',price:2000000,area:150}),
 ];
 it('excludes archived units by default and counts everything else',()=>{
  const r=inventoryStats(units,inventoryStatsSchema.parse({}));
  expect(r.total).toBe(4);
 });
 it('groups by stage with count, average, min and max',()=>{
  const r=inventoryStats(units,inventoryStatsSchema.parse({project:'Madinaty',groupBy:'stage'}));
  expect(r.groups.find(g=>g.key==='B1')).toMatchObject({count:2,avgPrice:2000000,avgArea:150,minPrice:1000000,maxPrice:3000000});
  expect(r.groups.find(g=>g.key==='B2')).toMatchObject({count:1,totalPrice:9000000});
 });
 it('uses only units with a recorded positive value and reports each denominator',()=>{
  const r=inventoryStats([unit({code:'p1',price:100,area:80}),unit({code:'p2',price:0,area:0}),unit({code:'p3',price:undefined,area:undefined})],inventoryStatsSchema.parse({}));
  expect(r.groups[0]).toMatchObject({count:3,priceCount:1,areaCount:1,totalPrice:100,avgPrice:100,avgArea:80,minPrice:100,maxPrice:100});
 });
 it('filters by status and returns only labels and numbers',()=>{
  const r=inventoryStats(units,inventoryStatsSchema.parse({status:'sold',groupBy:'project'}));
  expect(r.total).toBe(1);
  const text=JSON.stringify(r);
  expect(text).not.toContain('مالك وهمي');expect(text).not.toContain('01000000000');
 });
 it('rejects fields that are not part of the stats query',()=>{
  expect(()=>inventoryStatsSchema.parse({ownerName:'x'})).toThrow();
 });
});
