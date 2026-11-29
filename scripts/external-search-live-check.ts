// Live check of the external search provider (max 2 Tavily calls). Never prints the API key.
import 'dotenv/config';
import {createTavilySearch} from '../src/external-search.js';

const key=process.env.TAVILY_API_KEY;if(!key){console.log('TAVILY_API_KEY missing');process.exit(1);}
const search=createTavilySearch(key);
const queries=process.argv.slice(2).length?process.argv.slice(2):['شقة للبيع في مدينتي madinaty 3 غرف سعر بحد أقصى 6000000 جنيه','فيلا للبيع في التجمع الخامس Fifth Settlement'];
const ceiling=[6e6,undefined];
for(const [i,q] of queries.entries()){
  console.log('\nQUERY:',q);
  try{
    const rows=await search(q);
    for(const r of rows){
      const m=`${r.title} ${r.snippet??''}`.match(/(\d[\d,.]*)\s*(مليون|ج\.?م|جنيه|EGP)/i);
      const n=m?Number(m[1]!.replace(/,/g,''))*(/مليون/.test(m[2]!)?1e6:1):undefined;
      console.log(`- ${new URL(r.url).hostname} | ${r.title.slice(0,70)} | price:${n??'none'}${n&&ceiling[i]?(n<=ceiling[i]!?' under':' OVER'):''}`);
    }
    if(!rows.length)console.log('(no results)');
  }catch(e){console.log('error',(e as Error).message);}
}
