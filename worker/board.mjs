const headers={'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'};
const error=(message,status)=>Response.json({error:message},{status,headers});

export function handle(request,env,asset){
  const path=new URL(request.url).pathname;
  if(path.startsWith('/checkin/') || path==='/checkin.html'){
    return new Response('사용이 종료된 링크입니다.',{status:410,headers:{...headers,'Content-Type':'text/plain; charset=utf-8'}});
  }
  if(/^\/api\/(join|attendance|turn|manifest)\//.test(path)){
    return error('사용이 종료된 링크입니다.',410);
  }
  if(request.method!=='GET' && request.method!=='HEAD')return error('허용되지 않은 요청이에요.',405);
  if(path==='/' || path==='/index.html'){
    const email=request.headers.get('oai-authenticated-user-email')?.toLowerCase();
    const ownerEmail=env.BOARD_OWNER_EMAIL || env.CUSTOMER_BOARD_OWNER_EMAIL;
    if(!email)return new Response(null,{status:302,headers:{...headers,Location:'/signin-with-chatgpt?return_to=%2F'}});
    if(email!==ownerEmail?.toLowerCase())return error('운영자만 사용할 수 있는 대진 보드예요.',403);
    return asset('index.html');
  }
  if(!/^\/[\w.-]+$/.test(path) || path.endsWith('.html'))return error('페이지를 찾을 수 없어요.',404);
  return asset(path.slice(1));
}
