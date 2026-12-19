import {readFile,writeFile,readdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
const dir=new URL('../app/',import.meta.url);
const assets=(await readdir(dir)).filter(n=>/\.(html|mjs|css|wasm|png|webmanifest)$/.test(n)).sort();
const entries=await Promise.all(assets.map(async p=>[p,'sha256-'+createHash('sha256').update(await readFile(new URL(p,dir))).digest('base64')]));
const release=createHash('sha256').update(JSON.stringify(entries)).digest('hex').slice(0,20);
const template=await readFile(new URL('./worker.template.js',import.meta.url),'utf8');
await writeFile(new URL('sw.js',dir),`const RELEASE=${JSON.stringify(release)};\nconst ASSETS=${JSON.stringify(entries,null,2)};\n${template}`);console.log(release,assets.length);
