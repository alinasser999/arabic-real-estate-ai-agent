import {describe,it,expect} from 'vitest';
import {createDemo} from '../src/testing.js';
import {AdminAuth} from '../src/admin-auth.js';
import {AdminWorkflows,validateWorkflowPlan} from '../src/admin-workflows.js';
import type {Model,ModelMessage,Role} from '../src/types.js';

const readPlan={name:'بحث مدينتي',description:'ابحث في وحدات مدينتي حسب الميزانية',aliases:['بحث مدينتي'],audience:['broker'] as Role[],inputs:[{name:'budget',label:'الحد الأقصى للسعر',type:'number' as const,required:true}],steps:[{tool:'search_properties',args:{project:'Madinaty',maxPrice:'$input.budget'}}]};
class PlanModel implements Model{
  constructor(public plan:any){}
  async complete(_messages:ModelMessage[],_tools:unknown[]){return {role:'assistant' as const,content:null,tool_calls:[{id:'draft',type:'function' as const,function:{name:'build_workflow_plan',arguments:JSON.stringify(this.plan)}}]};}
}
async function setup(plan:any=readPlan){const s=await createDemo();const auth=new AdminAuth(s.store);await auth.createAccount('e0','leader@example.com','Password-12345678');const admin=await s.store.employee({channel:'dashboard',userId:'e0'});const workflows=new AdminWorkflows(s.store,new PlanModel(plan),s.tools);s.tools.workflowRuntime=workflows;return {s,admin,workflows,close:()=>s.close()};}

describe('AI assisted custom workflows',()=>{
  it('blocks brokers from changing prices in direct tool calls, regardless of confirmation',async()=>{
    const {s,close}=await setup();try{
      await expect(s.tool('101','propose_property_update',{code:'M-01',changes:{price:2800000}})).rejects.toThrow('للإدارة (القائد والنائب) فقط');
      expect((await s.property('M-01')).price).toBe(3100000);
    }finally{await close();}
  });

  it('keeps director-only role and confidential-contact grants out of deputy control',async()=>{
    const {s,close}=await setup();try{
      await s.db.query("UPDATE employees SET role='deputy' WHERE id='e6'");
      await expect(s.tool('106','propose_employee_permissions',{employeeId:'e1',permissions:['contacts.read']})).rejects.toThrow('القائد فقط');
      await expect(s.tool('106','propose_employee_role',{employeeId:'e1',role:'deputy'})).rejects.toThrow('القائد فقط');
      await expect(s.tool('106','propose_employee_disable',{employeeId:'e0'})).rejects.toThrow('القائد فقط');
    }finally{await close();}
  });

  it('drafts from the configured model, mock-tests fictional properties, then publishes only after explicit approval',async()=>{
    const {s,admin,workflows,close}=await setup();try{
      const draft=await workflows.draft('اعمل أمر يبحث في مدينتي حسب الميزانية',admin);
      expect(draft.status).toBe('draft');expect(draft.plan).toMatchObject({name:'بحث مدينتي'});
      expect(await s.db.query('SELECT status FROM admin_workflows WHERE id=?',[draft.id])).toMatchObject([{status:'draft'}]);
      const result=await workflows.test(draft.id,admin);expect(result.passed).toBe(true);
      expect(await s.db.query('SELECT id FROM audit WHERE kind=?',['workflow-test'])).toHaveLength(1);
      await expect(workflows.publish(draft.id,admin,false)).rejects.toThrow();
      const published=await workflows.publish(draft.id,admin,true);expect(published.version).toBe(1);
      expect((await workflows.list(admin)).workflows[0]?.status).toBe('published');
      const rolledBack=await workflows.rollback(draft.id,1,admin,true);expect(rolledBack.version).toBe(2);
      expect((await workflows.list(admin)).workflows[0]?.versions).toHaveLength(2);
    }finally{await close();}
  });

  it('rechecks management authorization inside the publication transaction',async()=>{
    const {s,admin,workflows,close}=await setup();try{
      const draft=await workflows.draft('اعمل أمر يبحث في مدينتي حسب الميزانية',admin);await workflows.test(draft.id,admin);
      const original=s.db.transaction.bind(s.db);
      s.db.transaction=async work=>{await s.store.disable('e0');return original(work);};
      await expect(workflows.publish(draft.id,admin,true)).rejects.toThrow('غير مفعل');
      expect(await s.db.query('SELECT status FROM admin_workflows WHERE id=?',[draft.id])).toMatchObject([{status:'draft'}]);
      expect(await s.db.query('SELECT workflow_id FROM admin_workflow_versions WHERE workflow_id=?',[draft.id])).toHaveLength(0);
    }finally{await close();}
  });

  it('rechecks management authorization inside the rollback transaction',async()=>{
    const {s,admin,workflows,close}=await setup();try{
      const draft=await workflows.draft('اعمل أمر يبحث في مدينتي حسب الميزانية',admin);await workflows.test(draft.id,admin);await workflows.publish(draft.id,admin,true);
      const original=s.db.transaction.bind(s.db);
      s.db.transaction=async work=>{await s.store.disable('e0');return original(work);};
      await expect(workflows.rollback(draft.id,1,admin,true)).rejects.toThrow('غير مفعل');
      expect(await s.db.query('SELECT status,version FROM admin_workflows WHERE id=?',[draft.id])).toMatchObject([{status:'published',version:1}]);
      expect(await s.db.query('SELECT workflow_id,version FROM admin_workflow_versions WHERE workflow_id=?',[draft.id])).toHaveLength(1);
    }finally{await close();}
  });

  it('rejects arbitrary, administrative, export, external, private-data, and multi-write steps',()=>{
    const badPlans=[
      {...readPlan,steps:[{tool:'run_sql',args:{query:'DELETE FROM employees'}}]},
      {...readPlan,steps:[{tool:'request_authorized_export',args:{}}]},
      {...readPlan,steps:[{tool:'request_external_search',args:{query:'مدينتي'}}]},
      {...readPlan,steps:[{tool:'get_property_details',args:{code:'M-01',ownerPhone:'$input.phone'}}]},
      {...readPlan,inputs:[{name:'ownerPhone',label:'رقم المالك',type:'string',required:true}]},
      {...readPlan,name:'مالك العميل',description:'استخدم رقم العميل في الأمر',aliases:[]},
      {...readPlan,description:'ابحث عن الوحدة ثم اتصل على 01012345678',aliases:[]},
      {...readPlan,steps:[{tool:'search_properties',args:{project:'رقم المالك 01012345678'}}]},
      {...readPlan,steps:[{tool:'propose_property_update',args:{code:'M-01',changes:{price:2}}},{tool:'archive_property',args:{code:'M-01'}}]},
      {...readPlan,steps:[{tool:'propose_property_update',args:{code:'M-01',changes:{price:'$input.code'}}}]},
    ];
    for(const plan of badPlans)expect(()=>validateWorkflowPlan(plan)).toThrow();
  });

  it('publishes role-filtered workflow tools and routes property changes through existing preview confirmation',async()=>{
    const plan={name:'تغيير السعر',description:'اعرض معاينة لتغيير سعر وحدة محددة',aliases:['تغيير السعر'],audience:['director'] as Role[],inputs:[{name:'unit_code',label:'كود الوحدة',type:'code' as const,required:true},{name:'new_price',label:'السعر الجديد',type:'number' as const,required:true}],steps:[{tool:'propose_property_update',args:{code:'$input.unit_code',changes:{price:'$input.new_price'}}}]};
    const {s,admin,workflows,close}=await setup(plan);try{
      const draft=await workflows.draft('عدّل السعر مع معاينة وتأكيد',admin);await workflows.test(draft.id,admin);await workflows.publish(draft.id,admin,true);
      const broker=await s.store.employee({channel:'mock',userId:'101'});expect(await workflows.definitions(broker)).toHaveLength(0);
      const manager=await s.store.employee({channel:'mock',userId:'100'});const defs=await workflows.definitions(manager);expect(defs).toHaveLength(1);
      const inbound={id:'test-workflow',channel:'mock' as const,userId:'100',chatId:'100',chatType:'private',text:'تغيير السعر'};
      const ctx=s.engine.context(inbound,manager);const result=await workflows.execute(ctx,defs[0]!.function.name,{unit_code:'M-01',new_price:3450000});
      expect(result.requiresConfirmation).toBe(true);expect((await s.property('M-01')).price).not.toBe(3450000);
      await s.engine.tools.confirm(ctx,result.pendingId);expect((await s.property('M-01')).price).toBe(3450000);
      expect((await s.engine.tools.confirm(ctx,result.pendingId)).alreadyCompleted).toBe(true);
      await workflows.revoke(draft.id,admin,true);
      await expect(workflows.execute(ctx,defs[0]!.function.name,{unit_code:'M-01',new_price:3550000})).rejects.toThrow('غير منشور');
    }finally{await close();}
  });

  it('runs a published workflow from the Telegram conversation tool loop',async()=>{
    const {s,admin,workflows,close}=await setup();try{
      const draft=await workflows.draft('اعمل بحثا عن وحدات مدينتي حسب الميزانية',admin);await workflows.test(draft.id,admin);await workflows.publish(draft.id,admin,true);
      let sawWorkflow=false,calls=0;
      s.engine.model={complete:async(_messages,available)=>{calls++;const tool=(available as any[]).find(t=>t.function.name.startsWith('custom_workflow_'));sawWorkflow||=!!tool;if(calls>1)return {role:'assistant',content:'لقيت وحدتين مناسبتين.'};return {role:'assistant',content:null,tool_calls:[{id:'invoke',type:'function',function:{name:tool.function.name,arguments:JSON.stringify({budget:4000000})}}]};}};
      const replies=await s.say('101','اعمل بحث مدينتي بحد أقصى ٤ مليون');
      expect(sawWorkflow).toBe(true);expect(replies.some(x=>x.includes('وحدة'))).toBe(true);expect(replies.filter(x=>x.startsWith('الوحدة ')).length).toBeGreaterThan(1);expect(replies.some(x=>x.includes('الإجمالي:'))).toBe(true);
    }finally{await close();}
  });

  it('rejects a workflow write preview after the property changes and never overwrites the newer value',async()=>{
    const plan={name:'تغيير سعر الوحدة',description:'اعرض معاينة لسعر وحدة محددة',aliases:['تغيير السعر'],audience:['director'] as Role[],inputs:[{name:'unit_code',label:'كود الوحدة',type:'code' as const,required:true},{name:'new_price',label:'السعر الجديد',type:'number' as const,required:true}],steps:[{tool:'propose_property_update',args:{code:'$input.unit_code',changes:{price:'$input.new_price'}}}]};
    const {s,admin,workflows,close}=await setup(plan);try{
      const draft=await workflows.draft('غيّر السعر بعد المعاينة',admin);await workflows.test(draft.id,admin);await workflows.publish(draft.id,admin,true);
      const manager=await s.store.employee({channel:'mock',userId:'100'});const def=(await workflows.definitions(manager))[0]!;
      const ctx=s.engine.context({id:'stale',channel:'mock',userId:'100',chatId:'100',chatType:'private',text:'غيّر السعر'},manager);
      const result=await workflows.execute(ctx,def.function.name,{unit_code:'M-01',new_price:3550000});await s.manualEdit('M-01',{price:3200000});
      await expect(s.engine.tools.confirm(ctx,(result as any).pendingId)).rejects.toThrow('تغيرت');
      expect((await s.property('M-01')).price).toBe(3200000);
    }finally{await close();}
  });

  it('strips owner and private contact fields from workflow tool results, including for management',async()=>{
    const plan={name:'تفاصيل وحدة',description:'اعرض تفاصيل وحدة بالكود',aliases:['تفاصيل وحدة'],audience:['director'] as Role[],inputs:[],steps:[{tool:'get_property_details',args:{code:'M-01'}}]};
    const {s,admin,workflows,close}=await setup(plan);try{
      const draft=await workflows.draft('اعرض تفاصيل وحدة بالكود',admin);await workflows.test(draft.id,admin);await workflows.publish(draft.id,admin,true);
      const manager=await s.store.employee({channel:'mock',userId:'100'});const def=(await workflows.definitions(manager))[0]!;const ctx=s.engine.context({id:'privacy',channel:'mock',userId:'100',chatId:'100',chatType:'private',text:'تفاصيل وحدة'},manager);
      const result=await workflows.execute(ctx,def.function.name,{});expect(JSON.stringify(result)).not.toMatch(/ownerName|ownerPhone|مالك تجريبي|0000000000/);
    }finally{await close();}
  });

  it('will not publish a workflow whose mock inventory search has no matching fixture',async()=>{
    const invalid={...readPlan,steps:[{tool:'search_properties',args:{project:'No such fictional project'}}]};
    const {admin,workflows,close}=await setup(invalid);try{
      const draft=await workflows.draft('اعرض تفاصيل الوحدة',admin);const result=await workflows.test(draft.id,admin);expect(result.passed).toBe(false);
      await expect(workflows.publish(draft.id,admin,true)).rejects.toThrow('اجتياز الاختبار');
    }finally{await close();}
  });
});
