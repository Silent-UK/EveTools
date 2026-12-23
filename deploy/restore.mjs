import {createDecipheriv} from 'node:crypto';
import {readFileSync,createReadStream,createWriteStream,openSync,readSync,fstatSync,unlinkSync} from 'node:fs';
import {pipeline} from 'node:stream/promises';
const [file,keyPath,dest]=process.argv.slice(2);
if(!dest)throw Error('Specify archive, key and a new output path');
const key=readFileSync(keyPath),fd=openSync(file,'r'),size=fstatSync(fd).size;
const iv=Buffer.alloc(12),tag=Buffer.alloc(16);
if(size<=28||readSync(fd,iv,0,12,0)!==12||readSync(fd,tag,0,16,size-16)!==16)throw Error('Incomplete archive');
const dec=createDecipheriv('aes-256-gcm',key,iv);
dec.setAuthTag(tag);
const out=openSync(dest,'wx',0o600);
try{
 await pipeline(createReadStream(file,{fd,start:12,end:size-17}),dec,createWriteStream(dest,{fd:out}));
}catch(error){unlinkSync(dest);throw error;}
