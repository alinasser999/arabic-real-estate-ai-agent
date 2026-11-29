import {describe,it,expect,vi} from 'vitest';
import {readFile} from 'node:fs/promises';
import {createDemo} from '../src/testing.js';
import {SheetsInventory,type GoogleClient} from '../src/google.js';
import {FreeFallbackModel} from '../src/free-model.js';
describe('confirmed batch row edits',()=>{
 it('turns one natural first-five-row request into one preview and one confirmation without asking for codes',async()=>{
  const s=await createDemo();try{
   s.engine.model={complete:async(messages,_tools,options)=>{
    expect(options?.requiredTool).toBe('propose_property_batch_update');
    const text=messages.at(-1)?.content??'';const match=text.match(/Referenced property codes: (\[[^\n]+\])/);
    expect(match).toBeTruthy();const codes=JSON.parse(match![1]!);
    return {role:'assistant',content:null,tool_calls:[{id:'first-five',type:'function',function:{name:'propose_property_batch_update',arguments:JSON.stringify({codes,changes:{price:4000000}})}}]};
   }};
   const replies=(await s.say('100','عدّل سعر أول خمس صفوف في مدينتي إلى ٤ مليون')).join(' ');
   expect(replies).toContain('معاينة تعديل 5 وحدات');expect(replies).toContain('M-01');expect(replies).toContain('M-05');
   expect(replies).not.toMatch(/ابعت.*كود|محتاج.*كود/);expect(s.messages.filter(m=>m.buttons)).toHaveLength(1);
   const pending=await s.pending('100');expect(pending?.kind).toBe('batch-update');
   for(let i=1;i<=5;i++)expect((await s.property(`M-${String(i).padStart(2,'0')}`)).price).not.toBe(4000000);
   await s.say('100','تأكيد');
   for(let i=1;i<=5;i++)expect((await s.property(`M-${String(i).padStart(2,'0')}`)).price).toBe(4000000);
   expect(await s.committedCount(pending!.id)).toBe(1);
  }finally{await s.close();}
 });

 it('continues an already-selected five-row edit when the reply is only the new value',async()=>{
  const s=await createDemo();try{
   let modelCalls=0;
   s.engine.model={complete:async(messages,_tools,options)=>{
    modelCalls++;
    expect(options?.requiredTool).toBe('propose_property_batch_update');
    const text=messages.at(-1)?.content??'';const match=text.match(/Referenced property codes: (\[[^\n]+\])/);
    expect(match).toBeTruthy();const codes=JSON.parse(match![1]!);
    return {role:'assistant',content:null,tool_calls:[{id:'value-only-batch',type:'function',function:{name:'propose_property_batch_update',arguments:JSON.stringify({codes,changes:{price:4000000}})}}]};
   }};
   const selection=(await s.say('100','عدّل أول خمس صفوف في مدينتي')).join(' ');
   expect(selection).toContain('عايز تغيّر إيه');expect(await s.pending('100')).toBeUndefined();
   const question=(await s.say('100','غيّر سعرهم')).join(' ');
   expect(question).toContain('عايز تغيّر إيه');expect(modelCalls).toBe(0);expect(await s.pending('100')).toBeUndefined();
   const preview=(await s.say('100','٤ مليون')).join(' ');
   expect(preview).toContain('معاينة تعديل 5 وحدات');expect(preview).toContain('M-01');expect(preview).toContain('M-05');
   expect(preview).not.toContain('أداة الإضافة المطلوبة غير متاحة');
   expect(modelCalls).toBe(1);expect(s.messages.filter(m=>m.buttons)).toHaveLength(1);
   expect((await s.pending('100'))?.kind).toBe('batch-update');
   await s.say('100','تأكيد');
   for(let i=1;i<=5;i++)expect((await s.property(`M-0${i}`)).price).toBe(4000000);
   expect((await s.property('M-06')).price).not.toBe(4000000);
  }finally{await s.close();}
 });
 it('does not apply a value-only reply to an unrelated search request after a selection prompt',async()=>{
  const s=await createDemo();try{
   await s.say('100','عدّل أول خمس صفوف في مدينتي');
   const replies=(await s.say('100','عايز شقة 4 مليون')).join(' ');
   expect(replies).not.toContain('معاينة تعديل');expect(await s.pending('100')).toBeUndefined();
  }finally{await s.close();}
 });
 it('offers archive versus permanent deletion for the first five rows without demanding codes',async()=>{
  const s=await createDemo();try{
   const replies=(await s.say('100','عايز امسح اول خمسه')).join(' ');
   expect(replies).toContain('أرشفة');
   expect(replies).toContain('حذف نهائي');
   expect(replies).not.toMatch(/كود|code/);
   expect(await s.pending('100')).toBeUndefined();
   expect((await s.property('M-01')).status).toBe('available');
   expect((await s.say('100','حذف نهائي')).join(' ')).toContain('الحذف النهائي الجماعي مش متاح');
   expect(await s.pending('100')).toBeUndefined();
   expect((await s.say('100','أرشفة')).join(' ')).toContain('معاينة أرشفة 5 وحدات');
   expect(await s.pending('100')).toBeDefined();
   expect((await s.property('M-01')).status).toBe('available');
  }finally{await s.close();}
 });
 it('answers a post-commit «عدلتهم؟» from the audit instead of claiming a pending preview',async()=>{
  const s=await createDemo();try{
   const p=await s.tool('100','propose_property_batch_update',{codes:['M-01','M-02','M-03','M-04','M-05'],changes:{price:4000000}});
   await s.confirm('100',p.pendingId);
   const before=s.modelInputs.length;
   const replies=(await s.say('100','عدلتهم؟')).join(' ');
   expect(replies).toMatch(/اتنفذ/);expect(replies).toContain('M-05');expect(replies).not.toMatch(/محتاج تأكيدك|لم يتم تنفيذ/);
   expect(s.modelInputs.length).toBe(before);
  }finally{await s.close();}
 });
 it('answers a status question about an active preview without pretending it was applied',async()=>{
  const s=await createDemo();try{
   await s.say('100','هات تفاصيل M-01');
   const p=await s.tool('100','propose_property_batch_update',{codes:['M-01','M-02'],changes:{price:4000000}});
   const before=s.modelInputs.length;
   const replies=(await s.say('100','تم تعديل الصفوف؟')).join(' ');
   expect(replies).toMatch(/معلق/);expect(replies).toMatch(/تأكيدك/);expect(replies).not.toMatch(/اتنفذ واتحقق/);
   expect(s.modelInputs.length).toBe(before);expect((await s.pending('100'))?.id).toBe(p.pendingId);
   expect((await s.property('M-01')).price).toBe(3100000);
  }finally{await s.close();}
 });
 it('maps the first five sheet data rows through Google Sheets before one confirmed write',async()=>{
  const s=await createDemo();try{
   const map=JSON.parse(await readFile('config/sheet-map.example.json','utf8'));
   const tab=map.tabs[0];
   const headers=Object.values(tab.columns).sort((a:any,b:any)=>a.index-b.index).map((column:any)=>column.header);
   const sale=Object.entries(tab.values.transaction).find(([,value])=>value==='sale')![0];
   const available=Object.entries(tab.values.status).find(([,value])=>value==='available')![0];
   const rows:any[][]=[headers,...Array.from({length:5},(_,i)=>{
    const values:Record<string,unknown>={code:`M-0${i+1}`,transaction:sale,type:'apartment',address:`عنوان ${i+1}`,area:120+i,price:5000000,status:available,ownerName:`مالك ${i+1}`,ownerPhone:'00000000000',images:'[]',aiTouched:'',paymentTerms:'نقدي',rentPeriod:''};
    const row:any[]=[];for(const [field,column] of Object.entries(tab.columns))row[(column as any).index]=values[field]??'';return row;
   })];
   let writeBatches=0;
   const fake={request:async(_url:string,_method?:string,body?:any)=>{
    if(_url.includes('/values/'))return {values:rows};
    if(body?.requests?.[0]?.addProtectedRange)return {replies:[{addProtectedRange:{protectedRange:{protectedRangeId:77}}}]};
    if(body?.requests?.[0]?.updateCells){writeBatches++;for(const request of body.requests){const update=request.updateCells;const value=update.rows[0].values[0].userEnteredValue;if(update.fields.includes('userEnteredValue'))rows[update.range.startRowIndex]![update.range.startColumnIndex]=value?.numberValue??value?.stringValue??'';}}
    return {};
   }} as unknown as GoogleClient;
   s.tools.inventory=await SheetsInventory.create(fake,'config/sheet-map.example.json',s.store,'integration@example.test',true);
   s.engine.model={complete:async(messages,_tools,options)=>{
    expect(options?.requiredTool).toBe('propose_property_batch_update');
    const text=messages.at(-1)?.content??'';const match=text.match(/Referenced property codes: (\[[^\n]+\])/);
    expect(match).toBeTruthy();const codes=JSON.parse(match![1]!);
    return {role:'assistant',content:null,tool_calls:[{id:'google-first-five',type:'function',function:{name:'propose_property_batch_update',arguments:JSON.stringify({codes,changes:{price:4000000}})}}]};
   }};
   const before=rows.slice(1).map(row=>row[tab.columns.price.index]);
   const preview=(await s.say('100','عدّل سعر أول خمس صفوف في مدينتي إلى ٤ مليون')).join(' ');
   expect(preview).toContain('معاينة تعديل 5 وحدات');expect(preview).toContain('M-01');expect(preview).toContain('M-05');
   expect(preview).not.toMatch(/ابعت.*كود|محتاج.*كود/);expect(s.messages.filter(message=>message.buttons)).toHaveLength(1);
   expect(writeBatches).toBe(0);expect(rows.slice(1).map(row=>row[tab.columns.price.index])).toEqual(before);
   await s.say('100','تأكيد');
   expect(writeBatches).toBe(1);expect(rows.slice(1).map(row=>row[tab.columns.price.index])).toEqual(Array(5).fill(4000000));
  }finally{await s.close();}
 });

 it('resolves first five rows without codes and asks only for missing changes across messages',async()=>{
  const s=await createDemo();try{
   s.engine.model={complete:async(messages,_tools,options)=>{
    expect(options?.requiredTool).toBe('propose_property_batch_update');
    expect((_tools as any[]).some(t=>t.function.name==='propose_property_batch_update')).toBe(true);
    const text=messages.at(-1)?.content??'';const match=text.match(/Referenced property codes: (\[[^\n]+\])/);
    expect(match).toBeTruthy();const codes=JSON.parse(match![1]!);
    return {role:'assistant',content:null,tool_calls:[{id:'batch',type:'function',function:{name:'propose_property_batch_update',arguments:JSON.stringify({codes,changes:{price:4000000}})}}]};
   }};
   const first=(await s.say('100','عايز اعدل اول خمس صفوف')).join(' ');
   expect(first).not.toMatch(/ابعت.*كود|محتاج.*كود/);expect(first).toMatch(/تغيّر|تغير/);expect(await s.pending('100')).toBeUndefined();
   const replies=(await s.say('100','خلي سعرهم ٤ مليون')).join(' ');
   expect(replies).toContain('M-01');expect(replies).toContain('M-05');expect(replies).not.toContain('M-06');
   expect((await s.pending('100'))?.kind).toBe('batch-update');expect(s.messages.filter(m=>m.buttons)).toHaveLength(1);
   await s.say('100','تأكيد');for(let i=1;i<=5;i++)expect((await s.property(`M-0${i}`)).price).toBe(4000000);
  }finally{await s.close();}
 });
 it('keeps a multi-turn first-five edit on the required batch tool through NVIDIA-to-Groq fallback',async()=>{
  const transport=vi.fn<typeof fetch>().mockImplementation(async(url,init)=>{
   if(String(url).includes('integrate.api.nvidia.com'))return new Response('',{status:429});
   const body=JSON.parse(String(init?.body));
   expect(body.tool_choice).toEqual({type:'function',function:{name:'propose_property_batch_update'}});
   expect(body.tools.some((tool:any)=>tool.function.name==='propose_property_batch_update')).toBe(true);
   const text=body.messages.at(-1)?.content??'';const match=text.match(/Referenced property codes: (\[[^\n]+\])/);
   expect(match).toBeTruthy();const codes=JSON.parse(match![1]!);
   return Response.json({choices:[{finish_reason:'tool_calls',message:{role:'assistant',content:null,tool_calls:[{id:'fallback-batch',type:'function',function:{name:'propose_property_batch_update',arguments:JSON.stringify({codes,changes:{price:4000000}})}}]}}]});
  });
  const s=await createDemo();try{
   s.engine.model=new FreeFallbackModel('nvidia-test','groq-test',{transport});
   const selection=(await s.say('100','عايز اعدل اول خمس صفوف في مدينتي')).join(' ');
   expect(selection).toContain('عايز تغيّر إيه');
   const preview=(await s.say('100','خلي سعرهم ٤ مليون')).join(' ');
   expect(preview).toContain('معاينة تعديل 5 وحدات');expect(preview).toContain('M-01');expect(preview).toContain('M-05');
   expect(preview).not.toContain('أداة الإضافة المطلوبة غير متاحة');
   expect(transport).toHaveBeenCalledTimes(2);
   for(let i=1;i<=5;i++)expect((await s.property(`M-0${i}`)).price).not.toBe(4000000);
   const pending=await s.pending('100');expect(pending?.kind).toBe('batch-update');
   await s.say('100','تأكيد');
   for(let i=1;i<=5;i++)expect((await s.property(`M-0${i}`)).price).toBe(4000000);
  }finally{await s.close();}
 });
 it('previews five rows, writes nothing until one confirmation, commits each row only once',async()=>{
  const s=await createDemo();try{
   const p=await s.tool('100','propose_property_batch_update',{codes:['M-01','M-02','M-03','M-04','M-05'],changes:{price:4000000}});
   expect(p.preview.entries).toHaveLength(5);expect(JSON.stringify(p.preview)).not.toContain('ownerPhone');
   expect((await s.property('M-01')).price).toBe(3100000);
   await s.confirm('100',p.pendingId);
   for(const code of ['M-01','M-02','M-03','M-04','M-05'])expect((await s.property(code)).price).toBe(4000000);
   expect(await s.confirm('100',p.pendingId)).toMatchObject({alreadyCompleted:true});
   expect(await s.committedCount(p.pendingId)).toBe(1);
   expect(await s.db.query('SELECT code FROM changes WHERE id LIKE ?',[`${p.pendingId}:%`])).toHaveLength(5);
  }finally{await s.close();}
 });
 it('refuses the whole batch before writing when any row changed',async()=>{
  const s=await createDemo();try{
   const p=await s.tool('100','propose_property_batch_update',{codes:['M-01','M-02'],changes:{price:4000000}});
   await s.manualEdit('M-02',{price:3900000});
   await expect(s.confirm('100',p.pendingId)).rejects.toThrow(/تغير/);
   expect((await s.property('M-01')).price).toBe(3100000);expect((await s.property('M-02')).price).toBe(3900000);
  }finally{await s.close();}
 });
 it('checks batch price permission before preview and revocation before confirmation',async()=>{
  const s=await createDemo();try{
   await expect(s.tool('101','propose_property_batch_update',{codes:['M-01'],changes:{price:4000000}})).rejects.toThrow();
   const p=await s.tool('100','propose_property_batch_update',{codes:['M-01'],changes:{price:4000000}});
   await s.disable('100');await expect(s.confirm('100',p.pendingId)).rejects.toThrow();expect((await s.property('M-01')).price).toBe(3100000);
  }finally{await s.close();}
 });
});
