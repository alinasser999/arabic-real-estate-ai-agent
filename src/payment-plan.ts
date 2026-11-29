import {z} from 'zod';
import {egp,projectNames,types,NOT_IN_SHEET} from './property-presentation.js';

export const paymentPlanSchema=z.object({code:z.string().regex(/^[A-Za-z0-9_-]{1,40}$/).optional(),price:z.number().positive().max(1e12).optional(),downPaymentPercent:z.number().min(0).max(90).default(10),years:z.number().int().min(1).max(15).default(7),frequency:z.enum(['monthly','quarterly']).default('quarterly'),maintenancePercent:z.number().min(0).max(15).optional()}).strict();
export type PaymentPlanInput=z.infer<typeof paymentPlanSchema>;
export type PaymentPlan=ReturnType<typeof paymentPlan>;

// Installments are rounded to the nearest 100 EGP; the total is the down payment plus the rounded installments.
export function paymentPlan(price:number,input:Pick<PaymentPlanInput,'downPaymentPercent'|'years'|'frequency'|'maintenancePercent'>){
  const count=input.years*(input.frequency==='monthly'?12:4);
  const down=Math.round(price*input.downPaymentPercent/100),remaining=price-down;
  const installment=Math.max(100,Math.round(remaining/count/100)*100);
  return {price,down,remaining,count,installment,total:down+installment*count,maintenance:input.maintenancePercent===undefined?undefined:Math.round(price*input.maintenancePercent/100)};
}

export function paymentPlanText(plan:PaymentPlan,input:PaymentPlanInput,unit?:{code:string;project:string;type:string;area?:number}){
  const years=input.years===1?'سنة':input.years===2?'سنتين':`${input.years} سنين`;
  const lines=[];
  if(unit)lines.push(`الوحدة ${unit.code} — ${types[unit.type.toLowerCase()]??unit.type} — ${projectNames[unit.project.toLowerCase()]??unit.project} — ${unit.area===undefined?NOT_IN_SHEET:`${egp(unit.area)} م²`}`);
  lines.push(`السعر: ${egp(plan.price)} جنيه`,`المقدم (${input.downPaymentPercent}%): ${egp(plan.down)} جنيه`,`المتبقي: ${egp(plan.remaining)} جنيه`,`عدد الأقساط: ${plan.count} ${input.frequency==='monthly'?'قسط شهري':'قسط كل 3 شهور'} على ${years}`,`قيمة القسط: ${egp(plan.installment)} جنيه`,`إجمالي السداد: ${egp(plan.total)} جنيه`);
  if(plan.maintenance!==undefined)lines.push(`مصاريف الصيانة (${input.maintenancePercent}%): ${egp(plan.maintenance)} جنيه، بتتدفع مرة واحدة ومش جزء من الأقساط`);
  lines.push('ده حساب تقريبي للتوضيح، مش عرض رسمي من المطور؛ الأرقام النهائية بتتحدد حسب العقد.');
  return lines.join('\n');
}
