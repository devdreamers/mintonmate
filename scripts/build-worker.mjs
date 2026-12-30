import {readdir,readFile,writeFile,mkdir} from 'node:fs/promises';
const types={html:'text/html',css:'text/css',mjs:'text/javascript',js:'text/javascript',svg:'image/svg+xml',png:'image/png'};
const assets={};
for(const entry of await readdir('dist',{withFileTypes:true})){
  const type=types[entry.name.split('.').at(-1)];
  if(entry.isFile() && type) assets[entry.name]=[type,(await readFile('dist/'+entry.name)).toString('base64')];
}
const api=await readFile('worker/attendance.mjs','utf8');
await mkdir('dist/server',{recursive:true});
await writeFile('dist/server/index.js',api+'\nconst assets='+JSON.stringify(assets)+`;
function asset(name){
  if(!Object.hasOwn(assets,name)) return error('페이지를 찾을 수 없어요.',404);
  const [type,data]=assets[name];
  return new Response(Uint8Array.from(atob(data),c=>c.charCodeAt(0)),{headers:{...headers,'Content-Type':type+'; charset=utf-8'}});
}
export default {fetch(request,env,ctx){return handle(request,env,asset,ctx)}};
`);
