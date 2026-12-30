// Each registration is scoped to a single invitation on this device.
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()));
self.addEventListener('push',event=>event.waitUntil(showCourt()));

async function showCourt(){
  const link=new URL(self.registration.scope);
  const token=link.pathname.split('/').pop();
  let title='민턴번개 · 코트 배정',body='출석 화면에서 지금 배정된 코트를 확인해 주세요.';
  try{
    const subscription=await self.registration.pushManager.getSubscription();
    const response=await fetch('/api/turn/'+token,{
      method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({subscription:subscription.endpoint}),
      signal:AbortSignal.timeout(5000)
    });
    if(response.ok){
      const {turn}=await response.json();
      if(turn){
        title='민턴번개 · '+turn.court+' 배정';
        body=turn.partner && turn.opponents?.length===2
          ? '내 파트너 '+turn.partner+'\n상대 팀 '+turn.opponents.join(' · ')
          : '지금 내 차례예요. 배정된 코트로 이동해 주세요.';
      }else{
        body='배정이 변경됐어요. 출석 화면에서 다시 확인해 주세요.';
      }
    }
  }catch{ /* Show the check-in shortcut if the status request is offline. */ }
  await self.registration.showNotification(title,{body,tag:token,icon:'/icon.svg',data:{url:link.href}});
}

self.addEventListener('notificationclick',event=>{
  event.notification.close();
  event.waitUntil(openMeeting(event.notification.data.url));
});

async function openMeeting(url){
  const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});
  const page=windows.find(client=>client.url===url);
  if(page)return page.focus();
  return self.clients.openWindow(url);
}
