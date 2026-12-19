import {readFile,writeFile} from 'node:fs/promises';
import wabt from 'wabt';
const w=await wabt();const wat=new URL('../app/search.wat',import.meta.url);const m=w.parseWat('search.wat',await readFile(wat,'utf8'));m.validate();await writeFile(new URL('../app/search.wasm',import.meta.url),m.toBinary({canonicalize_lebs:true}).buffer);
