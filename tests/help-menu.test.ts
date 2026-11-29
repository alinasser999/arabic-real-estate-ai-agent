import {describe,it,expect,vi} from 'vitest';
import {capabilitiesMessage,isHelpRequest,quickButtonReply,quickButtons} from '../src/help-menu.js';
import {requiredToolForClearRequest} from '../src/intent-routing.js';
import {TelegramAdapter} from '../src/telegram.js';
import {createDemo} from '../src/testing.js';
import type {MediaStore} from '../src/types.js';

describe('capabilities menu',()=>{
  it.each(['قولي ايه اللي بتعرف تعملو','بتعرف تعمل إيه؟','تقدر تعمل ايه','إيه اللي بتعرف تعمله','قولى بتعمل ايه','ساعدني في إيه','ماذا تستطيع أن تفعل؟',' HELP? ','/help','/start','/help@Acme_bot','مساعده','الآوامر','❓ بتعرف تعمل ايه'])('matches %s',text=>{
    expect(isHelpRequest(text)).toBe(true);
  });
  it.each(['تقدر تضيف وحدة؟','بتعرف تعمل ايه في التقارير','مساعدة في إضافة وحدة','help me add a unit','/start extra','هات تفاصيل SM-02'])('leaves %s to normal routing',text=>{
    expect(isHelpRequest(text)).toBe(false);
  });
  it('keeps owner data and management abilities out of the broker and HR menus',()=>{
    for(const role of ['broker','hr'] as const){
      const message=capabilitiesMessage(role);
      expect(message).toContain('امسح آخر ٣ صفوف');
      expect(message).not.toMatch(/مالك|ملاحظات خاصة|أدوات القائد|تغيير(?:ات)? السعر|أصدّر|أجدول|تفضيلات الرد|الحقول المطلوبة|أعتمد الصور|الانضمام|المحادثات|صلاحيات الموظفين|مصادر المعرفة|مزودات الذكاء الاصطناعي/u);
    }
    expect(capabilitiesMessage('director')).toContain('بيانات المالك');
    expect(capabilitiesMessage('deputy')).toContain('بيانات المالك');
    expect(capabilitiesMessage('deputy')).not.toContain('تعديل صلاحيات الموظفين');
  });
  it('gives every button a help reply, a guide or a recognized tool route',()=>{
    for(const role of ['director','deputy','hr','broker'] as const){
      const rows=quickButtons(role);
      expect(rows).toHaveLength(4);
      for(const row of rows){
        expect(row).toHaveLength(2);
        for(const label of row)expect(isHelpRequest(label)||quickButtonReply(label)||requiredToolForClearRequest(label)).toBeTruthy();
      }
    }
  });
  it('returns help and button guidance without calling the model',async()=>{
    const s=await createDemo();
    try{
      expect(await s.say('101','/start')).toEqual([capabilitiesMessage('broker')]);
      expect(s.messages.at(-1)?.keyboard).toBeUndefined();
      expect(await s.say('100','❓ بتعرف تعمل ايه')).toEqual([capabilitiesMessage('director')]);
      expect(await s.say('101','🏷️ تفاصيل وحدة بالكود')).toEqual([expect.stringContaining('SM-02')]);
      const send=vi.fn();
      s.engine.providers.set('telegram',{channel:'telegram',send});
      await s.store.addEmployee({id:'tg-help',name:'Test',role:'broker',active:true,permissions:[]},'telegram','200');
      await s.receive({id:'help',channel:'telegram',userId:'200',chatId:'200',chatType:'private',text:'/help'});
      expect(send).toHaveBeenCalledExactlyOnceWith('200',{text:capabilitiesMessage('broker'),keyboard:quickButtons('broker')});
      expect(s.modelInputs).toHaveLength(0);
    }finally{await s.close();}
  });
  it('does not expose owner fields to brokers with a stale contact grant',async()=>{
    const s=await createDemo();
    try{
      await s.db.query('UPDATE employees SET permissions=? WHERE id=?',[JSON.stringify(['contacts.read']),'e1']);
      const details=await s.tool('101','get_property_details',{code:'M-01'});
      expect(details).toMatchObject({code:'M-01'});
      for(const field of ['ownerName','ownerPhone','privateNotes','ownerAccess'])expect(details).not.toHaveProperty(field);
    }finally{await s.close();}
  });
});

describe('Telegram help keyboard',()=>{
  const keyboard=quickButtons('broker');
  const send=async(buttons?:{label:string;data:string}[])=>{
    const transport=vi.fn<typeof fetch>().mockResolvedValue(Response.json({ok:true,result:{}}));
    const tg=new TelegramAdapter('test',{} as MediaStore,transport);
    await tg.send('101',{text:'رسالة تجريبية',keyboard,buttons});
    return JSON.parse(String(transport.mock.calls[0]?.[1]?.body)).reply_markup;
  };
  it('serializes the persistent reply keyboard',async()=>{
    expect(await send()).toEqual({keyboard:keyboard.map(row=>row.map(text=>({text}))),resize_keyboard:true,is_persistent:true,input_field_placeholder:'اكتب طلبك أو اختار من الزراير'});
  });
  it('prefers inline confirm and cancel buttons',async()=>{
    expect(await send([{label:'تأكيد',data:'confirm:test'},{label:'إلغاء',data:'cancel:test'}])).toEqual({inline_keyboard:[[{text:'تأكيد',callback_data:'confirm:test'},{text:'إلغاء',callback_data:'cancel:test'}]]});
  });
});
