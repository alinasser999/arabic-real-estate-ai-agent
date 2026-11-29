import {nk} from './sheet-text.js';

const STOP=new Set(['ايه','يعني','عن','في','من','الي','على','علي','هو','هي','ما','هل','ان','او','و','the','a','is','what','are','of','to','and','اشرح','اشرحلي','شرح','لي','بين','فرق','وايه','رمز','ده','دي','معني','ازاي','بس','فيه','انا']);
export function terms(text:string):string[]{
 const s=nk(text).replace(/down\s*payment/g,' مقدم ').replace(/installments?/g,' تقسيط ').replace(/cash/g,' نقدي ').replace(/rent(?:al)?/g,' ايجار ').replace(/commission/g,' عموله ');
 return s.split(/[^\p{L}\p{N}]+/u).map(w=>w.replace(/^(?:و|ف)?ال(?=\p{Script=Arabic}{3})/u,'')).filter(w=>w.length>1&&!STOP.has(w));
}

export function bm25(query:string,documents:readonly string[][]){
  const queryTerms=[...new Set(terms(query))];
  const average=documents.reduce((sum,doc)=>sum+doc.length,0)/documents.length||1;
  const weights=queryTerms.map(term=>{
    const count=documents.filter(doc=>doc.includes(term)).length;
    return {term,idf:Math.log(1+(documents.length-count+0.5)/(count+0.5))};
  });
  return documents.map((doc,index)=>{
    let score=0, matches=0;
    for(const {term,idf} of weights){
      const frequency=doc.filter(word=>word===term).length;
      if(!frequency)continue;
      matches++;
      score+=idf*frequency*2.2/(frequency+1.2*(0.25+0.75*doc.length/average));
    }
    return {index,score,matches};
  });
}
