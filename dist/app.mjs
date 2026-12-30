import {participantGrid, dateChoices, deletePlayerButton} from './club-board.mjs';
import {vaultKey} from './vault.mjs';
import {createShare,updateShare,stopShare,viewLink} from './sharing.mjs';
import {matchList, gameDisplay} from './match-list.mjs';
import {modes} from './matching.mjs';
import {modePicker, matchReport, encounterDiagram, contactOverview, escapeHtml as e} from './encounters-ui.mjs';
import {recordSections, playerTable, timeline} from './records.mjs';
import {openReport} from './report.mjs';
import {
  grades, gradeLabel, players, recordPlayers, correctResult, setResultVoided, eligiblePlayers,
  arrive, waitStart, live, done, ids, counts, waiting, freeCourts, addPlayers, session, fixtures,
  autoFixture, queueRotationRounds, rotationRoundCount, rotationRoundChoices, rotationEligible,
  saveFixture, dropFixture, clearFixtures, readyFixtures, fillNextCourt, startFixture, finish, today,
  deleteSession, deletePlayer, deletionDetails
} from './model.mjs';
const $ = q => document.querySelector(q);
const paths={
 download:'<path d="M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5"/>',
 copy:'<rect x="8" y="8" width="12" height="13" rx="2"/><path d="M15 5V3H4v13h1"/>',
 share:'<path d="M12 15V3m-5 5 5-5 5 5M7 11H4v10h16V11h-3"/>',
 expand:'<path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5"/>',
 list:'<path d="M9 6h12M9 12h12M9 18h12"/><circle cx="4" cy="6" r="1"/><circle cx="4" cy="12" r="1"/><circle cx="4" cy="18" r="1"/>',
 grid:'<rect x="3" y="3" width="7" height="7" rx="1.6"/><rect x="14" y="3" width="7" height="7" rx="1.6"/><rect x="3" y="14" width="7" height="7" rx="1.6"/><rect x="14" y="14" width="7" height="7" rx="1.6"/>',
 users:'<circle cx="9" cy="8" r="3"/><path d="M3 20v-2a6 6 0 0 1 12 0v2M16 5a3 3 0 0 1 0 6m2 3a5 5 0 0 1 3 4v2"/>',
 book:'<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 9h6m-6 4h6m-6 4h3"/>',
 plus:'<path d="M12 5v14M5 12h14"/>', court:'<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M12 5v14M2 9h20M2 15h20"/>',
 chart:'<path d="M4 20V9m6 11V4m6 16v-7m5 7H2"/>',clock:'<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>',
 done:'<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>', calendar:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18"/>',
 mix:'<path d="M3 6h3c5 0 7 12 12 12h3m-4-4 4 4-4 4M3 18h3c2 0 3-2 4-4m4-5c2-3 3-3 7-3m-4-4 4 4-4 4"/>',
 sliders:'<path d="M3 7h6m4 0h8M3 17h11m4 0h3"/><circle cx="11" cy="7" r="2"/><circle cx="16" cy="17" r="2"/>',
 bolt:'<path d="m13 2-9 12h7l-1 8 10-13h-8z"/>',close:'<path d="m6 6 12 12M6 18 18 6"/>',
 edit:'<path d="m4 16 11-11 4 4L8 20H4zM13 7l4 4"/>',chev:'<path d="m9 5 7 7-7 7"/>',
 flag:'<path d="M5 21V4c5-4 9 4 15 0v10c-6 4-10-4-15 0"/>',layers:'<path d="m3 8 9-5 9 5-9 5zM3 13l9 5 9-5M3 17l9 5 9-5"/>',
 more:'<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
 search:'<circle cx="10" cy="10" r="6"/><path d="m15 15 5 5"/>',info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v6m0-10v1"/>'
};
function icon(n,size=18){return `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round">${paths[n] || ''}</svg>`}
const tabs={board:['grid','대진 보드'],people:['users','참가자'],history:['book','경기 기록']};
let vault, db, saving=false, viewing=false;
let tab='board', search='', timer;
let pendingPlan=null;
let recordView={};
const boardFilters={state:'all',grade:'all',sort:'wait'};
let fixturePlayer='';
const fullscreenMode=window.matchMedia('(display-mode: fullscreen)');
let presenting=fullscreenMode.matches;
let boardScroll=0;
const current=()=>db.sessions.find(s=>s.id===db.active) || db.sessions[0];
const person=(s,id)=>s.players.find(p=>p.id===id);
const dateLabel=d=>new Intl.DateTimeFormat('ko-KR',{month:'long',day:'numeric',weekday:'short',timeZone:'Asia/Seoul'}).format(new Date(d+'T12:00:00+09:00'));
const clock=t=>new Intl.DateTimeFormat('ko-KR',{hour:'2-digit',minute:'2-digit',hourCycle:'h23',timeZone:'Asia/Seoul'}).format(t);
const action=(a,label,cls='btn',ic='',id='')=>`<button type="button" class="${cls}" data-action="${a}" data-id="${e(id)}">${ic?icon(ic,16):''}${label}</button>`;
function notify(t){$('#toast').textContent=t;$('#toast').classList.add('show');clearTimeout(timer);timer=setTimeout(()=>$('#toast').classList.remove('show'),3300)}
function move(t){location.hash=t;if(tab===t)render();}
function render(){
  tab=Object.hasOwn(tabs,location.hash.slice(1))?location.hash.slice(1):'board';
  const s=current();
  shareIndicator();
  if(!s)presenting=false;
  document.body.classList.toggle('presenting',presenting);
  if(!s){
    $('#nav').innerHTML='';
    $('#session-btn').innerHTML=icon('plus',16)+'새 모임 시작';
    $('#app').innerHTML=`<section class="panel no-meetings">${icon('calendar',36)}<h1>등록된 모임이 없어요</h1>${action('new','새 모임 시작','btn primary','plus')}</section>`;
    return;
  }
  if(presenting){
    $('#app').innerHTML=gameDisplay(s)+action('exit-display','<span class="sr">전체화면 닫기</span>','display-exit','close');
    return;
  }
  $('#nav').innerHTML=Object.entries(tabs).map(([k,[i,n]])=>`<a href="#${k}" ${tab===k?'aria-current="page"':''}>${icon(i,17)}${n}</a>`).join('');
  $('#session-btn').innerHTML=icon('layers',16)+'모임 전환';
  const pages={board,people:roster,history};
  const content=pages[tab](s);
  $('#app').innerHTML=content+`<footer><span>${icon('bolt',14)} 민턴번개</span><span>${viewing?'읽기 전용 · 5초마다 새로고침':'이 브라우저에 자동 저장'}</span></footer>`;
}
function applyDatabase(next){
  if(db.active!==next.active){
    search='';fixturePlayer='';recordView={};
    Object.assign(boardFilters,{state:'all',grade:'all',sort:'wait'});
  }
  db=next;
  const s=current();
  if(!s?.players.some(p=>p.id===fixturePlayer))fixturePlayer='';
  if(!s?.players.some(p=>p.id===recordView.player))recordView.player='';
  pendingPlan=null;
  if($('#modal').open)$('#modal').close();
  render();
}
async function change(fn,message,after){
  if(viewing)return;
  if(saving){notify('저장 중이에요. 잠시 뒤 다시 시도해 주세요.');return}
  saving=true;
  let created;
  try{
    const base=db, next=structuredClone(base), s=next.sessions.find(x=>x.id===next.active);
    let result=fn(s,next);
    if(result instanceof Promise)result=await result;
    const previous=base.sessions.find(x=>x.id===s?.id);
    if(s?.share && !previous.share)created=s.share;
    // A stopped link must be gone before dropping the only local write key.
    for(const old of base.sessions){
      if(old.share && !next.sessions.some(x=>x.share?.room===old.share.room)){
        await stopShare(old.share);
        failedShares.delete(old.share.room);
      }
    }
    const publish=s?.share && !created && next.sessions.includes(s) &&
      JSON.stringify(previous)!==JSON.stringify(s);
    if(publish)s.share.revision++;
    if(base!==db || !await vault.save(next)){
      await refreshExternal();
      notify('다른 탭의 변경을 반영했어요. 다시 시도해 주세요.');
      return;
    }
    created=null;
    applyDatabase(next);
    if(publish)syncSharedMeeting(s);
    if(message)notify(typeof message==='function'?message(result):message);
    if(after)after();
  }catch(err){
    const x=$('#form-error');
    const text=err.name==='QuotaExceededError'?'저장 공간이 부족해요. 변경 사항은 저장되지 않았어요.':err.message;
    if($('#modal').open && x)x.textContent=text;else notify(text);
  }finally{
    if(created)await stopShare(created).catch(()=>{});
    saving=false;
  }
}
async function refreshExternal(){
  try{
    const updated=await vault.refresh();
    if(updated)applyDatabase(updated);
  }catch{location.reload()}
}
window.addEventListener('storage',ev=>{if(!viewing && (ev.key===vaultKey||ev.key===null))refreshExternal()});
function scrollToFixtures(){
  if(!presenting && location.hash==='#matches') requestAnimationFrame(()=>$('#matches')?.scrollIntoView());
}
window.addEventListener('hashchange',()=>{render();scrollToFixtures()});

function setDisplay(active){
  if(presenting===active)return;
  if(active){
    boardScroll=window.scrollY;
    if($('#modal').open)$('#modal').close();
  }
  presenting=active;
  render();
  if(active){
    window.scrollTo(0,0);
    $('#app').focus({preventScroll:true});
  }else{
    window.scrollTo(0,boardScroll);
    (document.querySelector('[data-action="enter-display"]') || $('#app')).focus({preventScroll:true});
  }
}
async function openDisplay(){
  setDisplay(true);
  // Some mobile browsers only support the board-only page layout.
  if(!document.fullscreenElement && document.documentElement.requestFullscreen){
    try { await document.documentElement.requestFullscreen(); } catch { /* Keep the board visible. */ }
  }
}
function closeDisplay(){
  setDisplay(false);
  if(document.fullscreenElement)document.exitFullscreen().catch(()=>{});
}
document.addEventListener('fullscreenchange',()=>setDisplay(Boolean(document.fullscreenElement) || fullscreenMode.matches));
fullscreenMode.addEventListener('change',()=>setDisplay(Boolean(document.fullscreenElement) || fullscreenMode.matches));
document.addEventListener('keydown',ev=>{
  if(ev.key==='Escape' && presenting){ev.preventDefault();closeDisplay()}
});
function hero(s){
return `<section class="hero"><div class="hero-copy"><div class="hero-overline"><span class="mini-shuttle">${icon('bolt',14)}</span> 친목 복식 <i></i> ${viewing?'공유 모임':s.demo?'예시 모임':'내 모임'}</div><h1>${e(s.name)}</h1><div class="hero-date">${icon('calendar',16)}${dateLabel(s.date)}<span>·</span> 자유 복식</div></div><img class="hero-art" src="shuttle-flight.png" alt=""></section>`}
function stats(s){
  const entries=[['users','참가자',players(s).length,'명','purple'],['court','사용 중인 코트',live(s).length,' / '+s.courts.length+'면','green'],['clock','대기 인원',waiting(s).length,'명','orange'],['done','완료 경기',done(s).length,'경기','blue']];
  return `<div class="stats">${entries.map(([ic,name,val,unit,color])=>`<div class="stat"><div class="stat-ic ${color}">${icon(ic,22)}</div><div><div class="stat-label">${name}</div><strong>${val}</strong><small>${unit}</small></div></div>`).join('')}</div>`
}
function board(s){
 const availablePlayers=eligiblePlayers(s).length;
 const canCreate=availablePlayers>=4;
 const rotating=s.mode==='rotation', eligible=rotationEligible(s);
 const idle=waiting(s);
 const showBench=rotating && live(s).length && idle.length && (!freeCourts(s).length || idle.length<4);
 const rotationNote=showBench?'이번 대기 · '+idle.map(p=>e(p.name)).join(' · '):
   `출전 가능 ${availablePlayers}명 · 등록 코트 ${s.courts.length}면`+
   (!s.courts.length?' · 코트를 등록해 주세요.':!canCreate?` · 복식까지 ${4-availablePlayers}명 더 필요해요.`:'');
 return `<div class="session-strip">${hero(s)}${stats(s)}</div>
 <section class="court-section court-deck"><div class="section-head"><h2>코트 현황 <small>${s.courts.length}</small></h2>
 <div class="board-actions"><a href="#matches" class="text-button">${icon('list',16)} 대진 리스트</a>${viewing?'':action('courts','코트 관리','text-button','sliders')}${action('enter-display','전체화면','small-btn','expand')}</div></div>
 <div class="courts">${s.courts.map((c,i)=>courtCard(s,c,i)).join('')||(viewing?'<div class="empty">등록된 코트가 없어요.</div>':`<div class="empty">등록된 코트가 없어요.${action('courts','코트 등록','btn','plus')}</div>`)}</div></section>
 ${viewing?'':`<div class="club-columns"><section class="panel club-members"><div class="panel-head"><h2>참가자 현황 <small>${players(s).length}${s.capacity?' / '+s.capacity:''}</small></h2>${action('add','참가자 추가','text-button add-link','plus')}</div>
 <div id="board-members">${participantGrid(s,boardFilters)}</div></section>
 <aside class="panel next-matches"><div class="panel-head"><h2>대진 짜기</h2></div>
 ${modePicker(s)}${rotating?`<p class="help rotation-note">${rotationNote}</p>`:''}<button class="btn primary wide" data-action="assign" ${canCreate && (!rotating || eligible)?'':'disabled'}>${rotating?rotationRoundCount(s)+'회차 대진 만들기':'자동 대진 짜기'}</button><button class="btn wide manual-button" data-action="manual" ${canCreate?'':'disabled'}>수동 대진 짜기</button></aside></div>`}
 ${boardMatchList(s)}`;
}
function courtCard(s,c,index){
 const m=live(s).find(x=>x.court===c.id);
 const team=(members,idx)=>`<div class="team"><div class="team-tag">TEAM ${idx?'B':'A'}</div>${members.map(id=>{const p=person(s,id);return `<span class="court-player"><b>${e(p.name)}</b><small>${p.grade==='미지정'?'–':e(p.grade)}</small></span>`}).join('')}</div>`;
 const rotating=s.mode==='rotation';
 const canFill=!m && readyFixtures(s).length>0;
 const availability=rotating && !canFill?(fixtures(s).length?'선수 대기 중':'예정 대진 없음'):'복식 2 대 2';
 const tint=index%2?'teal':'indigo';
 return `<article class="court-card ${tint}"><div class="card-top"><h3><span class="court-color"></span>${e(c.name)}</h3><span class="status ${m?'active':''}">${m?'경기 중':'배정 대기'}</span></div><div class="playing-area ${m?'':'vacant'}"><div class="court-lines"><i></i><i></i></div>${m?team(m.teams[0],0)+'<span class="versus">VS</span>'+team(m.teams[1],1):'<div class="vacant-label">'+icon('court',27)+'<b>빈 코트</b></div>'}</div><div class="court-actions">${viewing?
   (m?`<span>${icon('clock',14)} ${clock(m.start)} 시작</span>`:'<span>배정 대기</span>'):m?`<span>${icon('clock',14)} ${clock(m.start)} 시작</span><div>${action('finish','경기 종료','small-btn','',m.id)}${action('match-menu','<span class="sr">경기 옵션</span>','icon-btn','more',m.id)}</div>`:`<span>${availability}</span><button class="small-btn" data-action="fill-court" data-id="${e(c.id)}" ${canFill?'':'disabled'}>${rotating?'대기순 배정':'이 코트 배정'}</button>`}</div></article>`
}

function subHead(s,title,button){return `<div class="subhead"><div><p>${e(s.name)} · ${s.demo?'예시 모임':dateLabel(s.date)}</p><h1>${title}</h1></div>${button||''}</div>`}
function boardMatchList(s){
 return `<section id="matches" class="board-fixtures"><div class="section-head"><h2>대진 리스트 <small>${fixtures(s).length}</small></h2>
 ${action('enter-display','전체화면','small-btn','expand')}</div>
 <div id="fixture-list">${matchList(s,fixturePlayer,viewing)}</div></section>`;
}
function refreshFixtures(){
 $('#fixture-list').innerHTML=matchList(current(),fixturePlayer,viewing);
}
function roster(s){
 return subHead(s,'참가자',viewing?'':action('add','참가자 추가','btn primary','plus'))+`<div class="panel roster"><div class="list-top"><h2>참가 명단 <small>${players(s).length}</small></h2><label class="search">${icon('search',16)}<input id="search" type="search" value="${e(search)}" placeholder="이름 검색" aria-label="참가자 이름 검색"></label></div><div id="people-rows">${peopleRows(s)}</div></div>`
}
function peopleRows(s){
 const total=counts(s), all=s.players.filter(p=>p.name.toLowerCase().includes(search.toLowerCase()));
 if(!all.length)return '<div class="empty">'+(search?'검색한 이름이 없어요.':viewing?'등록된 참가자가 없어요.':'참가자를 추가해 첫 대진을 준비하세요.')+'</div>';
 const row=p=>{
   const m=live(s).find(m=>ids(m).includes(p.id));
   const status=p.left?'귀가':m?e(m.courtName)+' 경기 중':p.expected?'도착 예정':p.rest?'휴식 중':'대기 중';
   return `<div class="person-row"><span class="avatar">${e(p.name.slice(-2))}</span>
     <div class="person-name"><b>${e(p.name)}</b><small>${e(gradeLabel(p.grade))} · ${total.get(p.id)||0}게임</small></div>
     <span class="pill ${m?'inplay':p.rest || p.expected || p.left?'rest':'wait'}">${status}</span>
     ${viewing || p.left?'':action('player','관리','small-btn','',p.id)}${viewing?'':deletePlayerButton(p)}</div>`;
 };
 const left=all.filter(p=>p.left);
 return all.filter(p=>!p.left).map(row).join('')+(left.length?`<details class="departed" ${search?'open':''}><summary>귀가한 참가자 ${left.length}명</summary>${left.map(row).join('')}</details>`:'');
}
function history(s){
 if(recordView.session!==s.id)recordView={session:s.id,sort:'few',order:'first',player:''};
 return subHead(s,'경기 기록',viewing?'':'<div class="report-entry"><span class="record-scope">종료 경기 기준</span>'+action('report','모임 종료 리포트','btn primary','flag')+'</div>')+recordSections(s,recordView,icon,viewing);
}
function refreshTimeline(s){
 recordView.player=$('#record-filter').value;
 recordView.order=$('#record-order').value;
 const log=timeline(s,recordView.order,recordView.player,viewing);
 $('#record-timeline').innerHTML=log.html;
 $('#record-count').textContent=log.count+'경기';
}

function modal(title,body){
 $('#modal-inner').innerHTML=`<div class="modal-head"><h2 id="modal-title" tabindex="-1">${title}</h2><button type="button" class="icon-btn" data-action="close" aria-label="닫기">${icon('close',20)}</button></div>${body}<p role="alert" id="form-error"></p>`;
 if(!$('#modal').open)$('#modal').showModal();
 else {
  $('#modal').scrollTop=0;
  $('#modal-title').focus({preventScroll:true});
 }
}
const label=(name,ctrl)=>`<label class="field"><span>${name}</span>${ctrl}</label>`;
const opts=g=>grades.map(v=>`<option ${v===g?'selected':''} value="${v}">${gradeLabel(v)}</option>`).join('');
const submit=t=>`<button class="btn primary wide" type="submit">${t}</button>`;
const arrivalField=()=>label('참가 상태','<select name="arrival"><option value="present">도착 · 바로 대기</option><option value="expected">도착 예정 · 도착 처리 후 대기</option></select>');
function newMeeting(){
 const start=today();
 const modeChoices=Object.entries(modes).map(([value,title])=>`<option value="${value}">${title}</option>`).join('');
 modal('새 모임 시작',`<form data-form="new">
 ${label('모임 이름','<input name="name" required maxlength="32" placeholder="예: 수요 민턴 모임" autofocus>')}
 <div class="field"><span>운동 날짜</span>${dateChoices(start)}<input type="date" name="date" id="meeting-date" aria-label="운동 날짜" value="${start}" required></div>
 <div class="field-pair">${label('코트 수','<input name="courts" type="number" min="1" max="32" value="2" required>')}
 ${label('정원 (선택)','<input name="capacity" type="number" step="1" min="4" placeholder="제한 없음">')}</div>
 ${label('친목 대진 방식',`<select name="mode">${modeChoices}</select>`)}
 ${label('참가자 이름 (선택)','<textarea name="names" rows="3" placeholder="이름을 쉼표나 줄바꿈으로 구분해 주세요."></textarea>')}
 ${arrivalField()}${submit('모임 시작')}</form>`);
}
function syncDateChoices(value){
 for(const b of document.querySelectorAll('[data-action="pick-date"]'))b.setAttribute('aria-pressed',String(b.dataset.id===value));
}
function sessions(){
 const s=current();
 modal('모임 전환',`<div class="manage-list">${db.sessions.map(x=>`<div class="meeting-row">
   <button class="switch-row" data-action="switch" data-id="${e(x.id)}"><span><b>${e(x.name)}</b><small>${x.demo?'예시 모임 · ':''}${dateLabel(x.date)}</small></span>${x.id===s.id?icon('done'):icon('chev',16)}</button>
   <button type="button" class="small-btn delete-meeting" data-action="delete-session-check" data-id="${e(x.id)}" aria-label="${e(x.name)} 모임 삭제">삭제</button>
 </div>`).join('')}</div>${action('new','새 모임 시작','btn primary wide','plus')}`);
}

const failedShares=new Set();
let guestOffline=false;
function shareIndicator(){
 const s=current(), button=$('#share-btn');
 $('#session-btn').hidden=viewing;
 button.hidden=!s || viewing;
 if(viewing){
   $('#view-status').hidden=false;
   $('#view-status').textContent=guestOffline?'연결 확인 중':'읽기 전용';
 }else if(s){
   const failed=failedShares.has(s.share?.room);
   button.className='head-action'+(failed?' sync-error':s.share?' shared':'');
   button.innerHTML=icon('share',16)+'<span>'+(failed?'전송 지연':s.share?'공유 중':'공유')+'</span>';
 }
}

async function syncSharedMeeting(s){
 const {room,revision}=s.share;
 try{
   await updateShare(s);
   if(!db.sessions.some(x=>x.share?.room===room && x.share.revision===revision))return;
   if(failedShares.delete(room))notify('공유 화면을 업데이트했어요.');
 }catch{
   if(!db.sessions.some(x=>x.share?.room===room && x.share.revision===revision))return;
   if(!failedShares.has(room))notify('이 기기에만 저장됐어요. 공유 화면에 다시 전송할게요.');
   failedShares.add(room);
   setTimeout(()=>{
     const latest=db.sessions.find(x=>x.share?.room===room);
     if(latest && latest.share.revision===revision && failedShares.has(room))syncSharedMeeting(latest);
   },15000);
 }
 shareIndicator();
}

function watchSharedMeeting(){
 let checking=false;
 const poll=async()=>{
   if(checking || document.hidden)return;
   checking=true;
   try{
     const next=await vault.refresh();
     guestOffline=false;
     if(next){
       const active=document.activeElement;
       const focused=active?.id, caret=focused==='search'?active.selectionStart:null;
       const scroll=$('#record-players')?.scrollTop;
       applyDatabase(next);
       if(scroll && $('#record-players'))$('#record-players').scrollTop=scroll;
       if(focused){
         const control=document.getElementById(focused);
         control?.focus({preventScroll:true});
         if(caret!==null)control?.setSelectionRange(caret,caret);
       }
     }
   }catch(error){
     if(error.denied){document.body.hidden=true;location.reload();return}
     if(!guestOffline)notify('연결이 끊겨 마지막으로 받은 내용을 표시해요.');
     guestOffline=true;
   }finally{checking=false}
   shareIndicator();
 };
 setInterval(poll,5000);
 document.addEventListener('visibilitychange',poll);
 window.addEventListener('online',poll);
}

function sharingDialog(){
 const s=current();
 const intro=`<div class="share-summary"><strong>${e(s.name)}</strong><span>${dateLabel(s.date)} · 참가자 ${players(s).length}명</span></div>`;
 if(!s.share){
   modal('모임 공유',intro+`<p class="modal-copy">링크와 공유 비밀번호가 있는 사람은 이 모임의 코트, 예정 대진, 참가자 이름과 경기 기록을 볼 수 있어요. 수정과 삭제는 운영자만 할 수 있어요.</p>
    <form data-form="share" method="post">
     ${label('공유 비밀번호','<input name="secret" type="password" autocomplete="new-password" placeholder="로그인 비밀번호와 다르게 8자 이상" required minlength="8" maxlength="128">')}
     ${label('공유 비밀번호 확인','<input name="repeat" type="password" autocomplete="new-password" placeholder="한 번 더 입력" required maxlength="128">')}
     ${submit('공유 링크 만들기')}
    </form>`);
   return;
 }
 const failed=failedShares.has(s.share.room);
 modal('모임 공유',intro+`<p class="modal-copy">${failed?'변경 사항 전송이 지연되고 있어요. 연결되면 자동으로 다시 전송해요.':'참가자에게 아래 링크와 공유 비밀번호를 따로 알려 주세요. 대진을 바꾸면 참가자 화면에도 자동으로 반영돼요.'}</p>
   ${label('읽기 전용 링크',`<input id="share-url" value="${e(viewLink(s.share.room))}" readonly>`)}
   ${action('copy-share','링크 복사','btn primary wide','copy')}
   <p class="help share-hint" role="status" id="share-feedback">비밀번호를 바꾸려면 공유를 중지한 뒤 새 링크를 만드세요.</p>
   ${action('stop-share-check','공유 중지','text-button danger')}
   <p class="help share-hint">이 브라우저에서만 공유를 관리할 수 있어요. 사이트 데이터를 지우기 전에 공유를 중지해 주세요.</p>`);
 $('#share-url').onclick=ev=>ev.target.select();
}

async function copyShare(){
 const field=$('#share-url'), message=$('#share-feedback');
 try{
   await navigator.clipboard.writeText(field.value);
   message.textContent='링크를 복사했어요. 비밀번호는 포함되지 않아요.';
 }catch{
   field.focus();field.select();
   message.textContent='선택된 링크를 복사해 주세요.';
 }
}

function confirmDeletion(id,meeting){
 const s=meeting?db.sessions.find(x=>x.id===id):current();
 const target=meeting?s:person(s,id);
 if(!target)return;
 const {queued,playing,completed,voided}=deletionDetails(s,meeting?undefined:id);
 const summary=[
   meeting && '참가자 '+s.players.length+'명',queued && '예정 '+queued+'경기',
   playing && '진행 중 '+playing+'경기',completed && '완료 '+completed+'경기',voided && '기록 취소 '+voided+'경기'
 ].filter(Boolean).join(' · ');
 const note=meeting?'이 모임의 참가자와 대진, 경기 기록을 모두 삭제해요.':
   completed || voided?'이 참가자가 포함된 경기를 모두 삭제해요. 함께 뛴 사람들의 해당 경기 기록도 사라져요.':
   playing?'이 참가자의 진행 중인 경기를 취소하고, 관련 대진과 참가 등록을 삭제해요.':
   queued?'이 참가자와 이 사람이 포함된 예정 대진을 삭제해요.':
   '참가 명단과 경기 기록에서 삭제해요.';
 modal(meeting?'모임을 삭제할까요?':'참가자를 삭제할까요?',`
   <div class="deletion-summary"><strong>${e(target.name)}</strong>${meeting?'<span>'+dateLabel(s.date)+'</span>':''}
   ${summary?'<span>'+summary+'</span>':''}</div>
   <p class="modal-copy">${note} ${meeting && s.share?'공유 링크도 중지돼요. ':''}삭제 후에는 복구할 수 없어요.</p>
   ${!meeting && !target.left?action('player','이름만 수정하기','text-button rename-link','edit',id):''}
   <div class="modal-actions clear-actions">${action(meeting?'sessions':'close','취소')}${action(meeting?'delete-session':'delete-player',meeting?'모임 삭제':'참가자 삭제','btn clear-confirm','',id)}</div>`);
}

function manualDialog(draft, mode='new'){
 const record=mode==='record', editing=mode!=='new';
 const s=current(), queue=record?recordPlayers(s):eligiblePlayers(s);
 const busy=new Set(live(s).flatMap(ids));
 if(queue.length<4){notify('출전 가능한 참가자 네 명이 필요해요.');return}
 const slots=['A팀 첫 번째','A팀 두 번째','B팀 첫 번째','B팀 두 번째'];
 const selected=draft?.teams.flat() ?? [];
 const choices=queue.map(p=>{
   if(record){
     const text=e(p.name+(p.left?' (귀가)':''));
     return {id:p.id,text,description:text};
   }
   const playing=busy.has(p.id);
   const grade=p.grade && p.grade!=='미지정' ? ' · '+gradeLabel(p.grade) : '';
   const name=e(p.name+grade);
   return {id:p.id,text:`${playing?'🔴':'🟢'} ${name}`,description:`${name}, ${playing?'게임 중':'대기 중'}`};
 });
 const fields=slots.map((title,i)=>{
   const options=choices.map(({id,text,description})=>`<option value="${e(id)}" aria-label="${description}"${selected[i]===id?' selected':''}>${text}</option>`).join('');
   return label(title,`<select name="slot${i}" required><option value="">참가자 선택</option>${options}</select>`);
 });
 const title=record?'경기 기록 수정':editing?'대진 수정':'수동 대진 짜기';
 modal(title,`${record?`<p class="record-edit-note">${e(draft.courtName)} · ${clock(draft.start)} – ${clock(draft.end)}</p>`:''}
 <form data-form="manual" data-mode="${mode}" data-id="${e(editing?draft.id:'')}">
 ${fields.join('')}
 ${submit(editing?'변경 저장':'대진 리스트에 추가')}</form>
 ${record?action('void-check','기록 취소','text-button danger record-void','',draft.id):''}`);
 syncManualSlots();
}
function syncManualSlots(){
 const slots=Array.from(document.querySelectorAll('[data-form="manual"] select[name^="slot"]'));
 const taken=new Set(slots.map(el=>el.value).filter(Boolean));
 for(const slot of slots)for(const option of slot.options)option.disabled=Boolean(option.value && option.value!==slot.value && taken.has(option.value));
}
function reviewFixture(teams){
 pendingPlan={base:db,teams};
 modal('대진 등록 확인',encounterDiagram(current(),teams)+`
   <div class="modal-actions review-actions">
     ${action('adjust-plan','다시 선택')}
     ${action('confirm-plan','이대로 등록','btn primary')}
   </div>`);
}
function inspectPair(button){
 const diagram=button.closest('.pair-review');
 const key=button.getAttribute('aria-pressed')==='true'?'':button.dataset.id;
 const slots=key.split('-');
 for(const el of diagram.querySelectorAll('.pair-count'))el.setAttribute('aria-pressed',String(el.dataset.id===key));
 for(const el of diagram.querySelectorAll('[data-edge]'))el.classList.toggle('selected',el.dataset.edge===key);
 for(const el of diagram.querySelectorAll('[data-slot]'))el.classList.toggle('selected',slots.includes(el.dataset.slot));
 for(const el of diagram.querySelectorAll('[data-info]'))el.hidden=el.dataset.info!==key;
}
function courtsDialog(){
 const s=current();
 modal('코트 관리',`<div class="manage-list">${s.courts.map(c=>{const busy=live(s).some(m=>m.court===c.id);return `<div class="manage-row"><div><b>${e(c.name)}</b><small>${busy?'경기 중':'배정 대기'}</small></div>${busy?'':action('edit-court','편집','small-btn','edit',c.id)}</div>`}).join('')||'<p>새 코트를 등록해 주세요.</p>'}</div><form data-form="court-add">${label('새 코트 이름','<input name="name" maxlength="20" required placeholder="예: 체육관 3코트">')}${submit('코트 추가')}</form>`);
}
function playerDialog(id){
 const s=current(),p=person(s,id),busy=live(s).some(m=>ids(m).includes(id));
 if(!p || p.left)return;
 modal('참가자 관리',`<form data-form="edit-player" data-id="${e(id)}">${label('이름',`<input name="name" required maxlength="20" value="${e(p.name)}">`)}${label('급수',`<select name="grade">${opts(p.grade)}</select>`)}${submit('변경 저장')}</form>${busy?'<p class="help">경기 종료 후 휴식하거나 귀가 처리할 수 있어요.</p>':`<div class="modal-actions">${p.expected?action('arrive','도착 처리','btn primary','done',id):action('rest',p.rest?'대기 복귀':'잠시 휴식','btn','clock',id)}${action('leave-check','귀가 처리','btn','',id)}</div>`}`)
}
document.addEventListener('click',ev=>{
 const b=ev.target.closest('[data-action]');if(!b || b.disabled)return;
 const a=b.dataset.action,id=b.dataset.id,s=current();
 if(viewing && !['enter-display','exit-display','record-person','close'].includes(a))return;
 switch(a){
 case 'copy-share':copyShare();break;
 case 'share':sharingDialog();break;
 case 'stop-share-check':
  modal('공유를 중지할까요?',`<p class="modal-copy">이 링크로는 더 이상 모임을 볼 수 없어요. 이 기기의 모임과 기록은 그대로 남아요.</p>
    <div class="modal-actions clear-actions">${action('share','취소')}${action('stop-share','공유 중지','btn clear-confirm')}</div>`);
  break;
 case 'stop-share':change(s=>{delete s.share},'공유를 중지했어요.');break;
 case 'report':openReport(s,modal,icon);break;
 case 'record-person':
  modal('참가자별 만남 기록',`<div id="contacts" class="record-contact">${contactOverview(s,id)}</div>`);
  break;
 case 'edit-record':{
  const match=done(s).find(m=>m.id===id);
  if(match)manualDialog(match,'record');
  break;
 }
 case 'void-check':{
  const match=done(s).find(m=>m.id===id);
  if(match)modal('경기 기록을 취소할까요?',`<p class="modal-copy"><b>${e(match.courtName)} · ${clock(match.start)} – ${clock(match.end)}</b><br>
   이 경기를 통계에서 제외해요. 진행 중인 경기와 예정 대진은 그대로 두고, 취소한 기록에서 복원할 수 있어요.</p>
   <div class="modal-actions clear-actions">${action('edit-record','돌아가기','btn','',id)}${action('void-record','기록 취소','btn clear-confirm','',id)}</div>`);
  break;
 }
 case 'void-record':change(s=>setResultVoided(s,id,true),'경기 기록을 취소했어요.');break;
 case 'restore-record':change(s=>setResultVoided(s,id,false),'경기 기록을 복원했어요.');break;
 case 'roster-filter':
  boardFilters.state=id;
  $('#board-members').innerHTML=participantGrid(s,boardFilters);
  $('#board-members [aria-pressed="true"]').focus();break;
 case 'pick-date':
  $('#meeting-date').value=id;syncDateChoices(id);break;
 case 'enter-display':openDisplay();break;
 case 'exit-display':closeDisplay();break;
 case 'close':$('#modal').close();break;
 case 'new':newMeeting();break;
 case 'sessions':sessions();break;
 case 'delete-session-check':confirmDeletion(id,true);break;
 case 'delete-player-check':confirmDeletion(id,false);break;
 case 'delete-session':
   change((_,next)=>deleteSession(next,id),'모임을 삭제했어요.');
   break;
 case 'delete-player':
   change(s=>deletePlayer(s,id),'참가자를 삭제했어요.');
   break;
 case 'switch':change((s,db)=>{db.active=id},'모임을 전환했어요.',()=>move('board'));break;
 case 'add':modal('참가자 추가',`<form data-form="add">${label('이름 또는 닉네임','<textarea name="names" rows="3" required autofocus placeholder="예: 지우, 민준, 서연, 도윤"></textarea>')}<p class="help">여러 명은 쉼표나 줄바꿈으로 구분해 주세요.</p>${label('급수',`<select name="grade">${opts('미지정')}</select>`)}${arrivalField()}${submit('참가자 등록')}</form>`);break;
 case 'courts':courtsDialog();break;
 case 'edit-court':{
  const c=s.courts.find(c=>c.id===id);if(!c)return;
  modal('코트 편집',`<form data-form="edit-court" data-id="${e(id)}">${label('코트 이름',`<input required name="name" maxlength="20" value="${e(c.name)}">`)}${submit('변경 저장')}</form>${action('remove-court','이 코트 삭제','text-button danger','',id)}`);break;
 }
 case 'remove-court':change(s=>{if(!freeCourts(s).some(c=>c.id===id))throw Error('경기 중인 코트예요.');s.courts=s.courts.filter(c=>c.id!==id)},'빈 코트를 삭제했어요.');break;
 case 'drop-fixture':change(s=>dropFixture(s,id),'예정 대진을 취소했어요.');break;
 case 'clear-fixtures':{
  const count=fixtures(s).length;
  if(!count)break;
  modal('예정 대진을 모두 지울까요?',`<p class="modal-copy">이 모임의 예정 대진 <b>${count}경기</b>를 모두 지워요. ${fixturePlayer?'필터로 숨긴 대진도 포함돼요. ':''}진행 중인 경기와 완료 기록은 유지돼요.</p>
    <div class="modal-actions clear-actions">${action('close','취소')}${action('confirm-clear-fixtures','전체 지우기','btn clear-confirm')}</div>`);
  break;
 }
 case 'confirm-clear-fixtures':
  fixturePlayer='';
  change(clearFixtures,'예정 대진을 모두 지웠어요.');
  break;
 case 'revise':{
  const fixture=fixtures(s).find(m=>m.id===id);
  if(fixture)manualDialog(fixture,'edit');
  break;
 }
 case 'manual':manualDialog();break;
 case 'assign':{
  try{
    if(s.mode==='rotation'){
      fixturePlayer='';
      const previousCount=fixtures(s).length;
      change(target=>queueRotationRounds(target),count=>{
        const firstNew=fixtures(current())[previousCount];
        requestAnimationFrame(()=>{
          const destination=previousCount && firstNew?document.getElementById('fixture-'+firstNew.id):$('#matches');
          destination?.scrollIntoView({block:'start'});
        });
        return count+'경기를 대진 리스트에 추가했어요.';
      });
      break;
    }
    const teams=autoFixture(s);
    pendingPlan={base:db,teams};
    modal('자동 대진 미리보기',matchReport(s,[{teams}])+action('review-plan','대진 리스트에 추가','btn primary wide','plus'));
  }catch(err){notify(err.message)}
  break;
 }
 case 'inspect-pair':inspectPair(b);break;
 case 'review-plan':
 case 'adjust-plan':
 case 'confirm-plan':{
  if(!pendingPlan || pendingPlan.base!==db){notify('명단이 바뀌었어요. 대진을 다시 짜 주세요.');break}
  if(a==='review-plan'){reviewFixture(pendingPlan.teams);break}
  if(a==='adjust-plan'){manualDialog(pendingPlan);break}
  fixturePlayer='';
  change(s=>saveFixture(s,pendingPlan.teams),'아래 대진 리스트에 추가했어요.');
  break;
 }
 case 'fill-court':change(s=>fillNextCourt(s,id),'빈 코트에 배정했어요.');break;
 case 'start-fixture':change(s=>startFixture(s,id),'빈 코트에서 경기를 시작했어요.');break;
 case 'finish':{
  const m=live(s).find(m=>m.id===id);if(!m)return;
  modal('경기를 종료할까요?',`<p class="modal-copy"><b>${e(m.courtName)}</b> 경기를 기록하고 네 명을 대기 명단으로 돌려보내요.</p><div class="recap">${m.teams.map(t=>t.map(i=>e(person(s,i).name)).join(' · ')).join(' <em>VS</em> ')}</div>${action('end','경기 종료','btn primary wide','done',id)}`);break;
 }
 case 'end':change(s=>finish(s,id),()=>{
   const remaining=fixtures(current()).length;
   return remaining?'경기를 기록했어요. 예정 대진 '+remaining+'경기 남았어요.':'경기를 기록했어요. 남은 예정 대진이 없어요.';
 });break;
 case 'match-menu':modal('대진 배정 취소',`<p class="modal-copy">시작하지 않은 대진을 취소하면 네 명이 원래 대기 순서로 돌아가요. 경기 수에는 포함되지 않아요.</p>${action('cancel-match','배정 취소','btn wide','',id)}`);break;
 case 'cancel-match':change(s=>{s.matches=s.matches.filter(m=>!(m.id===id && m.status==='live'))},'배정을 취소했어요.');break;
 case 'player':playerDialog(id);break;
 case 'arrive':change(s=>arrive(s,person(s,id)),'도착했어요. 대기 순서에 넣었어요.');break;
 case 'rest':change(s=>{const p=person(s,id);if(live(s).some(m=>ids(m).includes(id)))throw Error('경기 중인 참가자예요.');p.rest=!p.rest;if(!p.rest)p.since=waitStart(s);return p.rest},v=>v?'휴식 중으로 변경했어요.':'대기 명단에 복귀했어요.');break;
 case 'leave-check':modal('귀가 처리',`<p class="modal-copy">${e(person(s,id).name)} 님을 오늘 참가 명단에서 제외해요. 완료한 경기 기록은 보관해요.</p>${action('leave','귀가 처리','btn primary wide','',id)}`);break;
 case 'leave':change(s=>{if(live(s).some(m=>ids(m).includes(id)))throw Error('경기 중인 참가자예요.');person(s,id).left=true},'귀가 처리했어요.');break;
 }
});
$('#session-btn').onclick=()=>{if(!viewing)current()?sessions():newMeeting()};
$('#share-btn').onclick=()=>{if(!viewing && current())sharingDialog()};
const split=txt=>String(txt||'').split(/[,\n，]/);
document.addEventListener('submit',ev=>{
 const f=ev.target;if(!f.dataset.form)return;ev.preventDefault();if(viewing)return;
 const v=Object.fromEntries(new FormData(f));const name=(v.name||'').trim(), id=f.dataset.id;
 switch(f.dataset.form){
 case 'share':{
  if(v.secret!==v.repeat){$('#form-error').textContent='두 비밀번호가 일치하지 않아요.';break}
  const button=f.querySelector('button[type="submit"]');
  button.disabled=true;
  button.textContent='공유 링크 만드는 중…';
  return change(async s=>{
    if(s.share)throw Error('이미 공유 중인 모임이에요.');
    if(await vault.usesPassword(v.secret))throw Error('로그인 비밀번호와 다른 비밀번호를 입력해 주세요.');
    if(!f.isConnected || !$('#modal').open)throw Error('공유를 취소했어요.');
    s.share=await createShare(s,v.secret);
    if(!f.isConnected || !$('#modal').open){
      await stopShare(s.share);
      throw Error('공유를 취소했어요.');
    }
  },null,sharingDialog).finally(()=>{
    button.disabled=false;
    button.textContent='공유 링크 만들기';
  });
 }
 case 'manual': {
  const teams=[[v.slot0,v.slot1],[v.slot2,v.slot3]];
  if(f.dataset.mode==='record'){change(s=>correctResult(s,id,teams),'경기 기록을 수정했어요.');break}
  if(!id){reviewFixture(teams);break}
  fixturePlayer='';
  change(s=>saveFixture(s,teams,id),'대진을 수정했어요.');
  break;
 }
 case 'new':
 change((s,db)=>{if(!name)throw Error('모임 이름을 입력해 주세요.');
 const n=Number(v.courts);if(!Number.isInteger(n)||n<1||n>32)throw Error('코트 수는 1~32면으로 입력해 주세요.');
 const x=session(name,n,v.date);
 if(v.capacity){const cap=Number(v.capacity);if(!Number.isSafeInteger(cap)||cap<4)throw Error('정원은 4명 이상의 정수로 입력해 주세요.');x.capacity=cap}
 if(Object.hasOwn(modes,v.mode))x.mode=v.mode;
 if(v.names.trim())addPlayers(x,split(v.names),'미지정',{expected:v.arrival==='expected'});db.sessions.push(x);db.active=x.id},'새 모임을 시작했어요.',()=>move('board'));break;
 case 'add':change(s=>addPlayers(s,split(v.names),v.grade,{expected:v.arrival==='expected'}),'참가자를 등록했어요.');break;
 case 'edit-player':change(s=>{if(!name)throw Error('이름을 입력해 주세요.');if(players(s).some(p=>p.id!==id && p.name===name))throw Error('이미 등록된 이름이에요.');const p=person(s,id);p.name=name;p.grade=v.grade},'참가자 정보를 저장했어요.');break;
 case 'edit-court':
 case 'court-add':change(s=>{if(!name)throw Error('코트 이름을 입력해 주세요.');if(s.courts.some(c=>c.id!==id && c.name===name))throw Error('이미 등록된 코트 이름이에요.');if(id){if(!freeCourts(s).some(c=>c.id===id))throw Error('경기 중인 코트예요.');s.courts.find(c=>c.id===id).name=name}else s.courts.push({id:crypto.randomUUID(),name})},'코트를 저장했어요.');break;
 }
});
document.addEventListener('change',ev=>{
 if(ev.target.form?.dataset.form==='manual')syncManualSlots();
 if(ev.target.id==='meeting-date')syncDateChoices(ev.target.value);
 if(ev.target.id==='board-grade' || ev.target.id==='board-sort'){
   const field=ev.target.id;
   boardFilters[field==='board-grade'?'grade':'sort']=ev.target.value;
   $('#board-members').innerHTML=participantGrid(current(),boardFilters);
   document.getElementById(field).focus();
 }
 if(ev.target.id==='fixture-player'){
   fixturePlayer=ev.target.value;refreshFixtures();$('#fixture-player').focus();
 }
 if(ev.target.id==='rotation-rounds'){
   const rounds=Number(ev.target.value);
   if(rotationRoundChoices.includes(rounds))change(s=>{s.rotationRounds=rounds});
 }
 if(ev.target.id==='match-mode'){
   const mode=ev.target.value;
   if(Object.hasOwn(modes,mode))change(s=>{s.mode=mode},'대진 옵션을 저장했어요.');
 }
 if(ev.target.id==='record-sort'){
   recordView.sort=ev.target.value;
   $('#record-players').innerHTML=playerTable(current(),recordView.sort);
   $('#record-players').scrollTop=0;
 }
 if(ev.target.id==='record-filter'||ev.target.id==='record-order')refreshTimeline(current());
 if(ev.target.id==='contact-person'){
   $('#contacts').innerHTML=contactOverview(current(),ev.target.value);
   $('#contact-person').focus();
 }
});
$('#modal').addEventListener('close',()=>{
  if(!$('#modal').open){pendingPlan=null;$('#modal-inner').innerHTML=''}
});
document.addEventListener('input',ev=>{if(ev.target.id==='search'){search=ev.target.value;$('#people-rows').innerHTML=peopleRows(current())}});
$('#modal').addEventListener('click',ev=>{if(ev.target!==$('#modal'))return;const rect=$('#modal').getBoundingClientRect();if(ev.clientX<rect.left||ev.clientX>rect.right||ev.clientY<rect.top||ev.clientY>rect.bottom)$('#modal').close()});
export function startBoard(store){
  vault=store;
  db=store.data;
  viewing=Boolean(store.readOnly);
  render();
  scrollToFixtures();
  if(viewing){watchSharedMeeting();return}
  for(const s of db.sessions)if(s.share?.revision>1)syncSharedMeeting(s);
  return refreshExternal();
}
