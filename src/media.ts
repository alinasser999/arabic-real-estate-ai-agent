import {randomUUID} from 'node:crypto';
import {mkdir,readFile,writeFile,unlink} from 'node:fs/promises';
import {join} from 'node:path';
import {zipSync,strToU8} from 'fflate';
import type {Database} from './db.js';
import {UserError,type MediaStore} from './types.js';

export const imageMime=(b:Buffer)=>b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))?'image/png':b[0]===255&&b[1]===216&&b[2]===255?'image/jpeg':null;
export class LocalMedia implements MediaStore {
  constructor(private db:Database,private root:string){}
  async put(bytes:Buffer,mime:string){
    if(bytes.length>10*1024*1024)throw new UserError('الملف أكبر من الحد المسموح.');
    const id=randomUUID();await mkdir(this.root,{recursive:true});await writeFile(join(this.root,id),bytes,{mode:0o600});
    await this.db.query('INSERT INTO media(id,mime,created_at) VALUES(?,?,?)',[id,mime,Date.now()]);return id;
  }
  async get(id:string){
    if(id==='fixture-house')return {bytes:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j/aUAAAAASUVORK5CYII=','base64'),mime:'image/png'};
    if(!/^[0-9a-f-]{36}$/.test(id))throw new UserError('مرجع الملف غير صالح.');
    const [r]=await this.db.query<{mime:string}>('SELECT mime FROM media WHERE id=?',[id]);if(!r)throw new UserError('الملف غير متاح.');return {bytes:await readFile(join(this.root,id)),mime:r.mime};
  }
  async remove(id:string){if(id==='fixture-house')return;if(!/^[0-9a-f-]{36}$/.test(id))throw new UserError('مرجع غير صالح.');await unlink(join(this.root,id)).catch((e:NodeJS.ErrnoException)=>{if(e.code!=='ENOENT')throw e;});await this.db.query('DELETE FROM media WHERE id=?',[id]);}
}
// Bot-generated files (charts, comparisons, Excel exports, voice) live on local disk: a Google service
// account has no Drive storage quota, so uploading them to Drive fails. Drive stays the source for unit photos.
const LOCAL_ID=/^[0-9a-f-]{36}$/;
export class HybridMedia implements MediaStore {
  constructor(private local:MediaStore,private drive:MediaStore){}
  put(bytes:Buffer,mime:string){return this.local.put(bytes,mime);}
  get(id:string){return LOCAL_ID.test(id)?this.local.get(id):this.drive.get(id);}
  remove(id:string){return LOCAL_ID.test(id)?this.local.remove(id):this.drive.remove(id);}
}
const xml=(s:unknown)=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]!));
export function xlsx(rows:Record<string,unknown>[]):Buffer{
  const keys=[...new Set(rows.flatMap(r=>Object.keys(r)))].filter(k=>k!=='images');
  const data=[keys,...rows.map(r=>keys.map(k=>r[k]??''))];
  const cells=data.map((row,i)=>`<row r="${i+1}">${row.map(v=>typeof v==='number'?`<c><v>${v}</v></c>`:`<c t="inlineStr"><is><t>${xml(v)}</t></is></c>`).join('')}</row>`).join('');
  return Buffer.from(zipSync(Object.fromEntries(Object.entries({
    '[Content_Types].xml':'<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
    '_rels/.rels':'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
    'xl/workbook.xml':'<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Inventory" sheetId="1" r:id="rId1"/></sheets></workbook>',
    'xl/_rels/workbook.xml.rels':'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
    'xl/worksheets/sheet1.xml':`<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${cells}</sheetData></worksheet>`
  }).map(([k,v])=>[k,strToU8(v)]))));
}
