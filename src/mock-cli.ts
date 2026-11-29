import {createInterface} from 'node:readline/promises';
import {randomUUID} from 'node:crypto';
import {loadConfig,loadEnvironment} from './config.js';
import {createRuntime} from './runtime.js';

const userId=process.argv[2]??'100';const rt=await createRuntime(loadConfig({...loadEnvironment(),CHANNEL:'mock'}));
const readline=createInterface({input:process.stdin,output:process.stdout});
console.log(`Mock user ${userId}. Use /owner for private owner capture, /cancel to cancel, exit to stop.`);
try{for(;;){const text=await readline.question('> ');if(text==='exit')break;await rt.store.accept({id:randomUUID(),channel:'mock',userId,chatId:userId,chatType:'private',text});await rt.engine.drain();}}finally{readline.close();await rt.close();}
