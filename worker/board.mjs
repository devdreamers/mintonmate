const headers={'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'};
const error=(message,status)=>Response.json({error:message},{status,headers});

export function handle(request,env,asset){
  const url=new URL(request.url), path=url.pathname;
  if(path==='/api/shared-board'){
    return sharedBoard(request,env.DB).catch(()=>error('공유 서버에 연결하지 못했어요.',503));
  }
  if(path.startsWith('/checkin/') || path==='/checkin.html'){
    return new Response('사용이 종료된 링크입니다.',{status:410,headers:{...headers,'Content-Type':'text/plain; charset=utf-8'}});
  }
  if(/^\/api\/(join|attendance|turn|manifest)\//.test(path)){
    return error('사용이 종료된 링크입니다.',410);
  }
  if(request.method!=='GET' && request.method!=='HEAD')return error('허용되지 않은 요청이에요.',405);
  if(path==='/' || path==='/index.html'){
    if(url.searchParams.has('view'))return asset('index.html');
    const email=request.headers.get('oai-authenticated-user-email')?.toLowerCase();
    const ownerEmail=env.BOARD_OWNER_EMAIL || env.CUSTOMER_BOARD_OWNER_EMAIL;
    if(!email)return new Response(null,{status:302,headers:{...headers,Location:'/signin-with-chatgpt?return_to=%2F'}});
    if(email!==ownerEmail?.toLowerCase())return error('운영자만 사용할 수 있는 대진 보드예요.',403);
    return asset('index.html');
  }
  if(!/^\/[\w.-]+$/.test(path) || path.endsWith('.html'))return error('페이지를 찾을 수 없어요.',404);
  return asset(path.slice(1));
}

// A room is addressed by the digest of a random write capability. Viewers
// authenticate with an independent password-derived token. No listing route.
const tokenPattern=/^[A-Za-z0-9_-]{43}$/;
const maxSnapshot=524288;
const reply=data=>Response.json(data,{headers});
async function digest(token){
  const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token));
  return btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll('+','-').replaceAll('/','_').slice(0,43);
}

async function sharedBoard(request,db){
  if(request.method!=='POST')return error('허용되지 않은 요청이에요.',405);
  if(request.headers.get('content-type')?.split(';')[0]!=='application/json')return error('잘못된 요청이에요.',415);
  if(Number(request.headers.get('content-length'))>maxSnapshot+1024)return error('공유 용량을 초과했어요.',413);
  const input=await request.json().catch(()=>null);
  const {op,room,token,reader,revision,snapshot}=input || {};
  const valid=value=>typeof value==='string' && tokenPattern.test(value);
  const invalid=()=>error('공유 요청을 확인해 주세요.',400);
  const denied=()=>error('공유 비밀번호가 맞지 않거나 공유가 종료됐어요.',403);
  if(!valid(room) || !valid(token))return invalid();
  const hash=await digest(token);
  if(op==='read'){
    if(!Number.isSafeInteger(revision) || revision<0)return invalid();
    const row=await db.prepare(
      'SELECT revision,updated_at,CASE WHEN revision > ? THEN snapshot END AS snapshot FROM shared_boards WHERE room=? AND reader_hash=?'
    ).bind(revision,room,hash).first();
    return row?reply(row):denied();
  }
  if(hash!==room)return denied();
  if(op==='stop'){
    await db.prepare('DELETE FROM shared_boards WHERE room=?').bind(room).run();
    return reply({stopped:true});
  }
  if(typeof snapshot!=='string')return invalid();
  if(snapshot.length>maxSnapshot)return error('공유 용량을 초과했어요.',413);
  if(!/^[A-Za-z0-9+/]{16}\.[A-Za-z0-9+/]{22,}={0,2}$/.test(snapshot))return invalid();
  if(op==='create'){
    if(!valid(reader) || reader===token || revision!==1)return invalid();
    const created=await db.prepare(
      'INSERT OR IGNORE INTO shared_boards (room, reader_hash, revision, snapshot, updated_at) SELECT ?,?,?,?,? WHERE (SELECT COUNT(*) FROM shared_boards)<1000'
    ).bind(room,await digest(reader),1,snapshot,Date.now()).run();
    if(!created.meta.changes)return error('공유 링크를 만들지 못했어요.',409);
    return reply({revision:1});
  }
  if(op!=='update' || !Number.isSafeInteger(revision) || revision<2)return invalid();
  // A delayed request can neither overwrite a newer draw nor revive a stopped link.
  const result=await db.prepare(
    'UPDATE shared_boards SET revision=?,snapshot=?,updated_at=? WHERE room=? AND revision<?'
  ).bind(revision,snapshot,Date.now(),room,revision).run();
  if(result.meta.changes)return reply({revision});
  const existing=await db.prepare('SELECT revision FROM shared_boards WHERE room=?').bind(room).first();
  return existing?reply(existing):denied();
}
