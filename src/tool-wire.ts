// Provider compatibility only. Backend Zod validation remains authoritative.
export function nullableOptionalSchema(schema:any):any{
 if(!schema||typeof schema!=='object')return schema;
 const result={...schema};
 if(schema.properties){
  result.properties={};const required=new Set(schema.required??[]);
  for(const [name,value] of Object.entries(schema.properties)){
   const child=nullableOptionalSchema(value);
   result.properties[name]=required.has(name)?child:{anyOf:[child,{type:'null'}]};
  }
 }
 if(schema.items)result.items=nullableOptionalSchema(schema.items);
 for(const key of ['anyOf','oneOf','allOf'])if(Array.isArray(schema[key]))result[key]=schema[key].map(nullableOptionalSchema);
 return result;
}
export function omitOptionalNulls(value:any,schema:any):any{
 if(!schema||!value||typeof value!=='object')return value;
 if(Array.isArray(value))return value.map(item=>omitOptionalNulls(item,schema.items));
 const required=new Set(schema.required??[]);const result:Record<string,unknown>={};
 for(const [key,item] of Object.entries(value)){
  const child=schema.properties?.[key];if(item===null&&child&&!required.has(key))continue;
  result[key]=omitOptionalNulls(item,child);
 }
 return result;
}
