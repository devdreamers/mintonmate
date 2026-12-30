const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const grades=['미지정','초심','D','C','B','A','S'];
const headers={'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'};
const json=(body,status=200)=>Response.json(body,{status,headers});
const error=(message,status)=>json({error:message},status);

function validLineup(game,roster){
  if(game.partner===undefined && game.opponents===undefined)return true;
  if(!Array.isArray(game.opponents) || game.opponents.length!==2)return false;
  const names=[game.partner,...game.opponents];
  return new Set(names).size===3 && names.every(name=>roster.includes(name));
}

function validAssignments(body){
  if(body.assignments===undefined)return true;
  if(!Number.isSafeInteger(body.revision) || body.revision<0 || !body.assignments ||
    typeof body.assignments!=='object' || Array.isArray(body.assignments))return false;
  return Object.entries(body.assignments).every(([id,game])=>
    body.processed.includes(Number(id)) && uuid.test(game?.match) &&
    typeof game.court==='string' && game.court.length>0 && game.court.length<=20 &&
    Number.isSafeInteger(game.start) && validLineup(game,body.roster));
}

export async function handle(request,env,asset,ctx){
  const url=new URL(request.url), path=url.pathname;
  const email=request.headers.get('oai-authenticated-user-email')?.toLowerCase();
  const ownerEmail=env.BOARD_OWNER_EMAIL || env.CUSTOMER_BOARD_OWNER_EMAIL;
  const owner=Boolean(ownerEmail && email===ownerEmail.toLowerCase());
  const invite=path.match(/^\/(checkin|api\/join)\/([a-f0-9-]+)$/);
  const host=path.match(/^\/api\/attendance\/([a-f0-9-]+)$/);
  const turn=path.match(/^\/api\/turn\/([a-f0-9-]+)$/);
  const manifest=path.match(/^\/api\/manifest\/([a-f0-9-]+)$/);
  if(request.method==='POST' && (request.headers.get('origin')!==url.origin ||
     !request.headers.get('content-type')?.startsWith('application/json'))) return error('요청을 확인해 주세요.',403);
  if(manifest && uuid.test(manifest[1]) && request.method==='GET'){
    const link='/checkin/'+manifest[1];
    return json({id:link,start_url:link,scope:'/checkin/',name:'민턴번개 출석',short_name:'민턴번개',
      display:'standalone',theme_color:'#5945d8',background_color:'#ffffff',
      icons:[{src:'/icon.svg',type:'image/svg+xml',sizes:'any'}]});
  }
  if(turn && uuid.test(turn[1]) && request.method==='POST'){
    return personalTurn(request,env.DB,turn[1]);
  }
  if(host && uuid.test(host[1])){
    if(!owner) return error('운영자 로그인이 필요해요.',403);
    if(request.method!=='POST') return error('허용되지 않은 요청이에요.',405);
    const body=await request.json().catch(()=>null);
    if(!body || typeof body.title!=='string' || !/^\d{4}-\d{2}-\d{2}$/.test(body.date) ||
      !Number.isSafeInteger(body.capacity) || body.capacity<0 || !Array.isArray(body.roster) ||
      !body.roster.every(n=>typeof n==='string' && n.length<=20) ||
      !Array.isArray(body.processed) || !body.processed.every(Number.isSafeInteger) ||
      !validAssignments(body)) return error('모임 정보를 확인해 주세요.',400);
    const db=env.DB,id=host[1];
    const queries=[
      db.prepare(`INSERT INTO attendance_rooms VALUES(?,?,?,?,?,?,?)
      ON CONFLICT(session_id) DO UPDATE SET title=excluded.title,meeting_date=excluded.meeting_date,
      capacity=excluded.capacity,roster=excluded.roster,processed=excluded.processed RETURNING token`)
      .bind(id,crypto.randomUUID(),body.title.slice(0,100),body.date,body.capacity,JSON.stringify(body.roster),JSON.stringify(body.processed)),
      db.prepare('SELECT id,name,grade,checked_at FROM checkins WHERE room=? ORDER BY id').bind(id)
    ];
    if(body.assignments){
      // A refreshed board can add names to a match started on the older version.
      queries.push(db.prepare(`INSERT INTO court_turns(room,revision,assignments) VALUES(?,?,?)
        ON CONFLICT(room) DO UPDATE SET revision=excluded.revision,assignments=excluded.assignments
        WHERE excluded.revision>court_turns.revision OR (
          excluded.revision=court_turns.revision AND excluded.assignments<>court_turns.assignments
          AND EXISTS (
            SELECT 1 FROM json_each(court_turns.assignments) old
            JOIN json_each(excluded.assignments) fresh ON old.key=fresh.key
            WHERE json_extract(old.value,'$.match')=json_extract(fresh.value,'$.match')
              AND json_extract(old.value,'$.partner') IS NULL AND json_extract(fresh.value,'$.partner') IS NOT NULL
          )
        )`).bind(id,body.revision,JSON.stringify(body.assignments)));
    }
    const [room,visitors]=await db.batch(queries);
    if(body.assignments && Object.keys(body.assignments).length){
      const delivery=notifyCourts(db,id,body.revision,url.origin);
      if(ctx)ctx.waitUntil(delivery);
      else await delivery;
    }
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
    if(!name || name.length>20 || !grades.includes(body?.grade) ||
       (body.device!==undefined && !uuid.test(body.device)))return error('이름과 급수를 확인해 주세요.',400);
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
    if(body.device){
      await env.DB.prepare(`INSERT INTO turn_devices(room,device,checkin_id)
        SELECT room,?,id FROM checkins WHERE room=? AND name=?
        ON CONFLICT(room,device) DO UPDATE SET checkin_id=excluded.checkin_id,
          endpoint=NULL,sent_match=NULL,retry_after=0
        WHERE turn_devices.checkin_id<>excluded.checkin_id`)
        .bind(body.device,room.session_id,name).run();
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

// A phone can read its own court using its private device ID. The service
// worker can also identify its subscription when waking up without a page.
async function personalTurn(request,db,invite){
  const body=await request.json().catch(()=>null);
  const device=uuid.test(body?.device)?body.device:null;
  const subscription=pushOrigin(body?.subscription)?body.subscription:null;
  if(!device && !subscription)return error('출석 정보를 확인해 주세요.',400);
  const row=await db.prepare(`SELECT d.room,d.checkin_id,d.endpoint,c.name,t.assignments
    FROM attendance_rooms r JOIN turn_devices d ON r.session_id=d.room
    JOIN checkins c ON c.room=d.room AND c.id=d.checkin_id
    LEFT JOIN court_turns t ON t.room=d.room
    WHERE r.token=? AND (d.device=? OR d.endpoint=?)`).bind(invite,device,device?null:subscription).first();
  if(!row)return error('출석 정보를 다시 등록해 주세요.',404);
  const game=JSON.parse(row.assignments||'{}')[row.checkin_id];
  const turn=game?{match:game.match,court:game.court}:null;
  if(game?.partner && Array.isArray(game.opponents)){
    turn.partner=game.partner;
    turn.opponents=game.opponents;
  }
  if(!device)return json({turn});
  if(body.endpoint!==undefined){
    if(body.endpoint!==null && !pushOrigin(body.endpoint))return error('지원하지 않는 알림 서비스예요.',400);
    // Enabling alerts mid-game must not recall an already assigned player.
    await db.prepare(`UPDATE turn_devices SET endpoint=?,sent_match=?,retry_after=0
      WHERE room=? AND device=? AND checkin_id=?`)
      .bind(body.endpoint,turn?.match||null,row.room,device,row.checkin_id).run();
    row.endpoint=body.endpoint;
  }
  const result={name:row.name,turn,subscribed:Boolean(row.endpoint)};
  if(body.setup)result.publicKey=(await pushKeys(db)).public_key;
  return json(result);
}

// Accept only HTTPS Web Push services, never a general-purpose callback URL.
function pushOrigin(endpoint){
  if(typeof endpoint!=='string' || endpoint.length>2048)return;
  let url;
  try{url=new URL(endpoint)}catch{return}
  if(url.protocol!=='https:' || url.port || url.username || url.password || url.hash || url.pathname==='/')return;
  if(['fcm.googleapis.com','updates.push.services.mozilla.com','web.push.apple.com'].includes(url.hostname) ||
     url.hostname.endsWith('.push.apple.com') || url.hostname.endsWith('.notify.windows.com'))return url.origin;
}

const encoder=new TextEncoder();
const base64url=bytes=>btoa(String.fromCharCode(...new Uint8Array(bytes)))
  .replaceAll('+','-').replaceAll('/','_').replaceAll('=','');
const encodeJSON=value=>base64url(encoder.encode(JSON.stringify(value)));
const vapidAlgorithm={name:'ECDSA',namedCurve:'P-256'};

async function pushKeys(db){
  const read=()=>db.prepare('SELECT public_key,private_key FROM push_keys WHERE id=?').bind(1).first();
  const stored=await read();
  if(stored)return stored;
  const pair=await crypto.subtle.generateKey(vapidAlgorithm,true,['sign','verify']);
  const publicKey=base64url(await crypto.subtle.exportKey('raw',pair.publicKey));
  const privateKey=JSON.stringify(await crypto.subtle.exportKey('jwk',pair.privateKey));
  await db.prepare('INSERT OR IGNORE INTO push_keys(id,public_key,private_key) VALUES(1,?,?)')
    .bind(publicKey,privateKey).run();
  return read();
}

const authorizations=new Map();
async function pushAuthorization(keys,audience,origin){
  const now=Math.floor(Date.now()/1000);
  const cacheKey=keys.public_key+' '+audience;
  const cached=authorizations.get(cacheKey);
  if(cached && cached.exp>now+300)return cached.value;
  const privateKey=await crypto.subtle.importKey('jwk',JSON.parse(keys.private_key),vapidAlgorithm,false,['sign']);
  const exp=now+12*3600;
  const data=encodeJSON({typ:'JWT',alg:'ES256'})+'.'+encodeJSON({aud:audience,exp,sub:origin+'/'});
  const signature=await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},privateKey,encoder.encode(data));
  const value='vapid t='+data+'.'+base64url(signature)+', k='+keys.public_key;
  authorizations.set(cacheKey,{exp,value});
  return value;
}

async function notifyCourts(db,room,revision,origin){
  // Claim each new assignment once even when two admin tabs sync at once.
  const now=Date.now();
  const {results}=await db.prepare(`UPDATE turn_devices AS d
    SET sent_match=json_extract(t.assignments,'$."' || d.checkin_id || '".match')
    FROM court_turns AS t
    WHERE t.room=d.room AND t.room=? AND t.revision=? AND d.endpoint IS NOT NULL AND d.retry_after<=?
      AND json_extract(t.assignments,'$."' || d.checkin_id || '".start')>=?
      AND d.sent_match IS NOT json_extract(t.assignments,'$."' || d.checkin_id || '".match')
    RETURNING device,endpoint,sent_match`).bind(room,revision,now,now-120000).all();
  if(!results.length)return;
  const keys=await pushKeys(db);
  const tokens=new Map();
  await Promise.all(results.map(async ({device,endpoint,sent_match})=>{
    const audience=pushOrigin(endpoint);
    if(!audience)return;
    if(!tokens.has(audience))tokens.set(audience,pushAuthorization(keys,audience,origin));
    let expired=false;
    try{
      // No player or court data is sent to the push service.
      const response=await fetch(endpoint,{method:'POST',redirect:'error',signal:AbortSignal.timeout(8000),
        headers:{Authorization:await tokens.get(audience),TTL:'60',Urgency:'high'}});
      if(response.ok)return;
      expired=response.status===404 || response.status===410;
    }catch{ /* Retry transient failures on a later host sync. */ }
    await db.prepare(`UPDATE turn_devices SET endpoint=?,sent_match=NULL,retry_after=?
      WHERE room=? AND device=? AND endpoint=? AND sent_match=?`)
      .bind(expired?null:endpoint,now+20000,room,device,endpoint,sent_match).run();
  }));
}
