const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const grades=['미지정','초심','D','C','B','A','S'];
const headers={'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'};
const json=(body,status=200)=>Response.json(body,{status,headers});
const error=(message,status)=>json({error:message},status);

export async function handle(request,env,asset){
  const url=new URL(request.url), path=url.pathname;
  const email=request.headers.get('oai-authenticated-user-email')?.toLowerCase();
  const ownerEmail=env.BOARD_OWNER_EMAIL || env.CUSTOMER_BOARD_OWNER_EMAIL;
  const owner=Boolean(ownerEmail && email===ownerEmail.toLowerCase());
  const invite=path.match(/^\/(checkin|api\/join)\/([a-f0-9-]+)$/);
  const host=path.match(/^\/api\/attendance\/([a-f0-9-]+)$/);
  if(request.method==='POST' && (request.headers.get('origin')!==url.origin ||
     !request.headers.get('content-type')?.startsWith('application/json'))) return error('요청을 확인해 주세요.',403);
  if(host && uuid.test(host[1])){
    if(!owner) return error('운영자 로그인이 필요해요.',403);
    if(request.method!=='POST') return error('허용되지 않은 요청이에요.',405);
    const body=await request.json().catch(()=>null);
    if(!body || typeof body.title!=='string' || !/^\d{4}-\d{2}-\d{2}$/.test(body.date) ||
      !Number.isSafeInteger(body.capacity) || body.capacity<0 || !Array.isArray(body.roster) ||
      !body.roster.every(n=>typeof n==='string' && n.length<=20) ||
      !Array.isArray(body.processed) || !body.processed.every(Number.isSafeInteger)) return error('모임 정보를 확인해 주세요.',400);
    const db=env.DB,id=host[1];
    const [room,visitors]=await db.batch([
      db.prepare(`INSERT INTO attendance_rooms VALUES(?,?,?,?,?,?,?)
      ON CONFLICT(session_id) DO UPDATE SET title=excluded.title,meeting_date=excluded.meeting_date,
      capacity=excluded.capacity,roster=excluded.roster,processed=excluded.processed RETURNING token`)
      .bind(id,crypto.randomUUID(),body.title.slice(0,100),body.date,body.capacity,JSON.stringify(body.roster),JSON.stringify(body.processed)),
      db.prepare('SELECT id,name,grade,checked_at FROM checkins WHERE room=? ORDER BY id').bind(id)
    ]);
    return json({token:room.results[0].token,checkins:visitors.results});
  }
  if(invite && uuid.test(invite[2])){
    if(invite[1]==='checkin' && request.method==='GET')return asset('checkin.html');
    if(invite[1]!=='api/join')return error('잘못된 요청이에요.',405);
    const room=await env.DB.prepare('SELECT session_id,title,meeting_date FROM attendance_rooms WHERE token=?').bind(invite[2]).first();
    if(!room)return error('사용할 수 없는 출석 링크예요.',404);
    if(request.method==='GET')return json({title:room.title,date:room.meeting_date});
    if(request.method!=='POST')return error('허용되지 않은 요청이에요.',405);
    const body=await request.json().catch(()=>null);
    const name=typeof body?.name==='string'?body.name.trim().normalize('NFC'):'';
    if(!name || name.length>20 || !grades.includes(body?.grade))return error('이름과 급수를 확인해 주세요.',400);
    const result=await env.DB.prepare(`INSERT INTO checkins(room,name,grade,checked_at)
      SELECT session_id,?,?,? FROM attendance_rooms AS r WHERE session_id=? AND
      (capacity=0 OR ? IN (SELECT value FROM json_each(roster)) OR
       json_array_length(roster)+(SELECT count(*) FROM checkins AS c WHERE c.room=r.session_id
         AND c.id NOT IN (SELECT value FROM json_each(r.processed))
         AND c.name NOT IN (SELECT value FROM json_each(r.roster)))<capacity)
      ON CONFLICT(room,name) DO NOTHING`).bind(name,body.grade,Date.now(),room.session_id,name).run();
    if(!result.meta.changes){
      const existing=await env.DB.prepare('SELECT id FROM checkins WHERE room=? AND name=?').bind(room.session_id,name).first();
      if(!existing)return error('모임 정원이 찼어요. 운영자에게 문의해 주세요.',409);
    }
    return json({checked:true});
  }
  if(request.method!=='GET' && request.method!=='HEAD')return error('허용되지 않은 요청이에요.',405);
  if(path==='/' || path==='/index.html'){
    if(!email)return new Response(null,{status:302,headers:{...headers,Location:'/signin-with-chatgpt?return_to=%2F'}});
    if(!owner)return error('참가자는 운영자가 공유한 출석 링크로 들어와 주세요.',403);
    return asset('index.html');
  }
  if(!/^\/[\w.-]+$/.test(path) || path.endsWith('.html'))return error('페이지를 찾을 수 없어요.',404);
  return asset(path.slice(1));
}
