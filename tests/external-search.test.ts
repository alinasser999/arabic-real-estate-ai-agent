import {describe,it,expect,vi} from 'vitest';
import {createTavilySearch,ExternalSearchError} from '../src/external-search.js';

describe('Tavily external property search adapter',()=>{
 it('ranks listing portals before Facebook and caps at two',async()=>{
  const rows=[{title:'fb',url:'https://www.facebook.com/groups/1/posts/2'},...[1,2,3,4,5].map(i=>({title:'p'+i,url:'https://www.aqarmap.com.eg/listing/'+i}))];
  const r=await createTavilySearch('k',async()=>Response.json({results:rows}))('شقة');
  expect(r).toHaveLength(2);expect(r.every(x=>x.url.includes('aqarmap'))).toBe(true);
 });

 it('uses one bounded Egypt-focused agent search and filters/redacts results',async()=>{
  const calls:{url:string;init:RequestInit}[]=[];
  const fetcher:typeof fetch=async(input,init)=>{
   calls.push({url:String(input),init:init!});
   return Response.json({results:[
    {title:'شقة للبيع 01012345678',url:'https://www.dubizzle.com.eg/en/property/example?phone=01012345678',content:'المالك محمد ورقمه 01012345678 والبريد owner@example.com، شقة 150 متر في مدينتي.',published_date:'2026-11-10'},
    {title:'Facebook Marketplace apartment',url:'https://www.facebook.com/marketplace/item/123?ref=search',content:'Apartment for sale in Madinaty.'},
    {title:'Unapproved classified source',url:'https://example.com/property/1',content:'Private contact 01012345678'},
    {title:'Insecure result',url:'http://dubizzle.com.eg/property/2',content:'Apartment'},
    {title:'Facebook personal profile',url:'https://facebook.com/profile.php?id=123',content:'Apartment'},
   ]});
  };
  const search=createTavilySearch('test-key',fetcher);
  const results=await search('شقة للبيع في مدينتي 150 متر بحد أقصى 5 مليون');
  expect(calls).toHaveLength(1);
  expect(calls[0]!.url).toBe('https://api.tavily.com/search');
  expect(calls[0]!.init.method).toBe('POST');
  expect(new Headers(calls[0]!.init.headers).get('authorization')).toBe('Bearer test-key');
  const body=JSON.parse(String(calls[0]!.init.body));
  expect(body).toMatchObject({search_depth:'advanced',max_results:10,country:'egypt',language:'ar',include_raw_content:false,include_images:false,include_answer:false,include_domains_mode:'restrict'});
  expect(body.include_domains).toContain('dubizzle.com.eg');
  expect(results).toHaveLength(2);
  expect(results[0]!.url).toBe('https://www.dubizzle.com.eg/en/property/example');
  expect(results[0]!.snippet).not.toMatch(/01012345678|owner@example\.com|محمد/);
  expect(results[0]!.title).not.toContain('01012345678');
  expect(results[1]!.url).toBe('https://www.facebook.com/marketplace/item/123');
 });

 it('does not retry or leak provider errors after a rate limit response',async()=>{
  let calls=0;
  const search=createTavilySearch('test-key',async()=>{calls++;return new Response('{}',{status:429});});
  await expect(search('شقة في مدينتي')).rejects.toMatchObject<Partial<ExternalSearchError>>({code:'rate-limit'});
  expect(calls).toBe(1);
 });

 it('rejects malformed provider responses rather than inventing listings',async()=>{
  const search=createTavilySearch('test-key',async()=>Response.json({unexpected:[]}));
  await expect(search('شقة في مدينتي')).rejects.toMatchObject({code:'invalid-response'});
 });
});
