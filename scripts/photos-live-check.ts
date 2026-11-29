// Read-only live check of Drive-folder photos. Prints counts/mimes/sizes only (never ids, urls or bytes).
// Env: GOOGLE_APPLICATION_CREDENTIALS, GOOGLE_INTEGRATION_EMAIL, GOOGLE_SHEET_MAP, DATABASE_URL (temp sqlite).
import {connect,SCHEMA} from '../src/db.js';
import {Store} from '../src/store.js';
import {GoogleClient,DriveMedia} from '../src/google.js';
import {createGoogleInventory,RealSheetInventory} from '../src/google-real.js';

const db=await connect(process.env.DATABASE_URL??'sqlite:var/photos-check.db');await db.exec(SCHEMA);
const client=new GoogleClient();
const inv=await createGoogleInventory(client,process.env.GOOGLE_SHEET_MAP??'config/sheet-map.json',new Store(db),process.env.GOOGLE_INTEGRATION_EMAIL??'',false) as RealSheetInventory;
const media=new DriveMedia(client,'unused-root-folder',undefined,id=>inv.isUnitFolder(id));
const all=await inv.list();
// Units with a PICS folder: read internals only to pick candidates.
const snap=(inv as any).snap.tabs as {project:string;folders:Map<string,string>}[];
const withPics=(proj?:string)=>all.filter(p=>snap.some(t=>t.project===p.project&&t.folders.has(p.code))&&(!proj||p.project===proj));
const pick=[withPics('Madinaty').find(p=>p.code==='M-01')??withPics('Madinaty')[0],...withPics().filter(p=>p.project!=='Madinaty'),...withPics('Madinaty')].filter(Boolean);
const chosen=[...new Map(pick.map(p=>[p!.code,p!])).values()].slice(0,3);
console.log('units with PICS link:',withPics().length,'of',all.length);
let downloaded=false;
for(const p of chosen){
  const ids=await inv.imagesFor(p.code);
  const mimes:Record<string,number>={};
  for(const id of ids){try{const m=await (media as any).meta(id);mimes[m.mimeType]=(mimes[m.mimeType]??0)+1;}catch{mimes.unreadable=(mimes.unreadable??0)+1;}}
  console.log(p.code,p.project,'images',ids.length,JSON.stringify(mimes));
  if(ids.length&&!downloaded){downloaded=true;const f=await media.get(ids[0]!);console.log('  download ok bytes',f.bytes.length,'mime',f.mime);}
}
await db.close();
