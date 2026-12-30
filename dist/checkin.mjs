const token=location.pathname.split('/').pop();
const joinUrl='/api/join/'+token;
const turnUrl='/api/turn/'+token;
const storageKey='minton.checkin.'+token;
const $=selector=>document.querySelector(selector);
const form=$('#checkin-form'), feedback=$('#feedback'), dialog=$('#call');
const toggle=$('#push-toggle'), help=$('#push-help');
const ios=/iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (navigator.platform==='MacIntel' && navigator.maxTouchPoints>1);
const standalone=navigator.standalone || matchMedia('(display-mode: standalone)').matches;
const supportsPush='serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
$('link[rel="manifest"]').href='/api/manifest/'+token;
$('#ios-help').hidden=!ios || standalone;

function readLocal(key){
  try{return localStorage.getItem(key)}catch{return null}
}
function saveLocal(key,value){
  try{localStorage.setItem(key,value)}catch{ /* The current tab still receives calls. */ }
}

const device=readLocal(storageKey) || crypto.randomUUID();
let lastCall=readLocal(storageKey+'.called');
let watching=false, refreshing=false, changingPush=false;
let registration, applicationServerKey;

async function request(url,body){
  const response=await fetch(url,body?{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)
  }:{cache:'no-store'});
  const data=await response.json();
  if(!response.ok)throw Object.assign(new Error(data.error),{status:response.status});
  return data;
}

function showForm(){
  watching=false;
  $('#title').textContent='출석 체크';
  $('#my-turn').hidden=true;
  form.hidden=false;
  if(dialog.open)dialog.close();
}

function showTurn({name,turn}){
  form.hidden=true;
  $('#title').textContent=name+' 님, 출석했어요';
  $('#my-turn').hidden=false;
  $('.turn-status').classList.toggle('assigned',Boolean(turn));
  $('#court-status').textContent=turn?turn.court:'배정 대기 중';
  $('#court-hint').textContent=turn?'배정된 코트로 이동해 주세요.':'이 화면을 열어 두면 내 차례에 알림창이 떠요.';
  const hasPlayers=turn?.partner && turn.opponents?.length===2;
  for(const panel of ['#court-players','#call-players']){
    $(panel).hidden=!hasPlayers;
    $(panel+' .partner').textContent=hasPlayers?turn.partner:'';
    $(panel+' .opponents').textContent=hasPlayers?turn.opponents.join(' · '):'';
  }
  if(!turn){
    if(dialog.open)dialog.close();
    return;
  }
  $('#call-title').textContent=name+' 님, 지금 차례예요!';
  $('#call-court').textContent=turn.court;
  if(document.hidden || lastCall===turn.match || readLocal(storageKey+'.called')===turn.match)return;
  if(!dialog.open)dialog.showModal();
  lastCall=turn.match;
  saveLocal(storageKey+'.called',lastCall);
}

function showPushState(enabled){
  toggle.hidden=false;
  toggle.setAttribute('aria-pressed',String(enabled));
  toggle.classList.toggle('primary',!enabled);
  toggle.textContent=enabled?'휴대폰 알림 끄기':'휴대폰 알림 켜기';
  help.textContent=enabled?'코트가 배정되면 파트너와 상대 팀 이름도 함께 알려드려요.':
    '휴대폰 알림을 켜면 코트 번호와 파트너, 상대 팀 이름이 알림에 표시돼요.';
}

async function preparePush(){
  toggle.hidden=true;
  help.textContent='';
  if(!supportsPush || (ios && !standalone))return;
  if(Notification.permission==='denied'){
    help.textContent='휴대폰 알림이 차단돼 있어요. 브라우저 설정에서 알림을 허용해 주세요.';
    return;
  }
  try{
    const [data]=await Promise.all([
      request(turnUrl,{device,setup:true}),
      navigator.serviceWorker.register('/turn-worker.js',{scope:location.pathname})
    ]);
    registration=await navigator.serviceWorker.ready;
    const bytes=atob(data.publicKey.replaceAll('-','+').replaceAll('_','/'));
    applicationServerKey=Uint8Array.from(bytes,c=>c.charCodeAt(0));
    const subscription=await registration.pushManager.getSubscription();
    if(watching)showPushState(Boolean(subscription && data.subscribed));
  }catch{
    help.textContent='휴대폰 알림을 준비하지 못했어요. 이 화면에서 코트 배정을 확인해 주세요.';
  }
}

toggle.onclick=async()=>{
  if(changingPush)return;
  changingPush=true;
  toggle.disabled=true;
  const enable=toggle.getAttribute('aria-pressed')!=='true';
  try{
    if(enable && Notification.permission!=='granted' && await Notification.requestPermission()!=='granted'){
      help.textContent='알림 권한을 허용하면 휴대폰으로도 알림을 받을 수 있어요.';
      return;
    }
    let subscription=await registration.pushManager.getSubscription();
    if(enable && !subscription){
      subscription=await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey});
    }
    await request(turnUrl,{device,endpoint:enable?subscription.endpoint:null});
    showPushState(enable);
    if(!enable && subscription)await subscription.unsubscribe().catch(()=>{});
  }catch{
    help.textContent='알림 설정을 저장하지 못했어요. 네트워크와 알림 권한을 확인하고 다시 시도해 주세요.';
  }finally{
    toggle.disabled=false;
    changingPush=false;
  }
};

async function refresh(){
  if(!watching || refreshing || document.hidden)return;
  refreshing=true;
  try{
    const state=await request(turnUrl,{device});
    if(!watching)return;
    showTurn(state);
    feedback.textContent='';
    if(!changingPush && !state.subscribed && toggle.getAttribute('aria-pressed')==='true')showPushState(false);
  }catch(err){
    if(err.status===404)showForm();
    feedback.textContent=err.status===404?err.message:'배정 확인이 늦어지고 있어요. 다시 연결하는 중이에요.';
  }finally{refreshing=false}
}

function watch(){
  watching=true;
  refresh();
  preparePush();
}

form.onsubmit=async event=>{
  event.preventDefault();
  const button=form.querySelector('button');
  button.disabled=true;
  try{
    const body=Object.fromEntries(new FormData(form));
    await request(joinUrl,{...body,device});
    saveLocal(storageKey,device);
    feedback.textContent='';
    showTurn({name:body.name.trim(),turn:null});
    watch();
  }catch(err){feedback.textContent=err.message||'잠시 후 다시 시도해 주세요.'}
  finally{button.disabled=false}
};

$('#switch-name').onclick=()=>{
  if(changingPush)return;
  showForm();
  form.reset();
  feedback.textContent='새로 출석하면 이 기기의 알림 대상이 바뀌어요.';
};

try{
  const data=await request(joinUrl);
  $('#meeting').textContent=data.date+' · '+data.title;
  feedback.textContent='';
  if(readLocal(storageKey))watch();
  else showForm();
}catch(err){feedback.textContent=err.message||'모임 정보를 불러오지 못했어요.'}
window.setInterval(refresh,5000);
document.addEventListener('visibilitychange',refresh);
window.addEventListener('pageshow',refresh);
