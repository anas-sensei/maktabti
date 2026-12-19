import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const types={'.html':'text/html; charset=utf-8','.mjs':'application/javascript; charset=utf-8','.js':'application/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.wasm':'application/wasm','.png':'image/png','.webmanifest':'application/manifest+json'};
export function createPreview(){const root=new URL('../app/',import.meta.url);return createServer(async(req,res)=>{
 try{
  if(req.method!=='GET'&&req.method!=='HEAD'){res.writeHead(405).end();return;}
  const pathname=new URL(req.url,'http://127.0.0.1').pathname;const name=pathname==='/'?'index.html':pathname.slice(1);
  if(!/^[a-z\d-]+\.(?:html|css|mjs|js|wasm|png|webmanifest)$/.test(name)){res.writeHead(404).end();return;}
  const mime=types[path.extname(name)];if(!mime){res.writeHead(404).end();return;}
  const body=await readFile(new URL(name,root));
  res.writeHead(200,{'Content-Type':mime,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Content-Security-Policy':"frame-ancestors 'none'",'Permissions-Policy':'geolocation=(), microphone=(), payment=()'}).end(req.method==='HEAD'?undefined:body);
 }catch{res.writeHead(404).end();}
});}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const port=Number(process.env.PORT||8000);createPreview().listen(port,'127.0.0.1',()=>console.log(`مكتبتي preview: http://127.0.0.1:${port}/`));
}
