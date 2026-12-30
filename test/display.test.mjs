import test from 'node:test';
import assert from 'node:assert/strict';
import {session,addPlayers,assign,finish,live,waiting,saveFixture} from '../dist/model.mjs';
import {example} from '../dist/model.mjs';
import {vaultKey as key} from '../dist/vault.mjs';
import {gameDisplay,matchList} from '../dist/match-list.mjs';

test('display only contains current games and explicitly saved fixtures',()=>{
  const s=session('모임',2,'2026-12-13');
  addPlayers(s,Array.from({length:12},(_,i)=>'참가자'+i));
  assign(s);
  assert.match(gameDisplay(s),/예정된 대진이 없어요/);
  saveFixture(s,live(s)[0].teams);
  const html=gameDisplay(s), [active,future]=html.split('class="display-future"');
  assert.equal((active.match(/class="display-match"/g)||[]).length,2);
  assert.equal((future.match(/class="display-match"/g)||[]).length,1);
  assert.doesNotMatch(html,/예상|data-action/);
});

test('home and legacy link embed the list; display mode enters, updates and exits',async()=>{
  const elements=new Map(), docEvents=new Map(), winEvents=new Map(), mediaEvents=new Map();
  const bodyClasses=new Set(), data=new Map();
  function element(selector){
    if(!elements.has(selector)) elements.set(selector,{innerHTML:'',focus(){},scrollIntoView(){},addEventListener(){}});
    return elements.get(selector);
  }
  const media={matches:false,addEventListener:(event,fn)=>mediaEvents.set(event,fn)};
  const doc={
    querySelector:element,addEventListener:(event,fn)=>docEvents.set(event,fn),
    body:{classList:{toggle:(key,active)=>active?bodyClasses.add(key):bodyClasses.delete(key)}},
    documentElement:{},fullscreenElement:null
  };
  globalThis.document=doc;
  globalThis.window={matchMedia:()=>media,addEventListener:(event,fn)=>winEvents.set(event,fn),scrollTo(){},scrollY:0};
  globalThis.location={hash:'#board'};
  globalThis.requestAnimationFrame=fn=>fn();
  globalThis.localStorage={getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)};
  const {startBoard}=await import('../dist/app.mjs');
  const sample=example();
  const initial={active:sample.id,sessions:[sample]};
  const store={
    data:initial,save(value){data.set(key,JSON.stringify(value));return true},
    refresh(){return JSON.parse(data.get(key))}
  };
  store.save(initial);
  await startBoard(store);
  const app=element('#app'), nav=element('#nav');
  assert.doesNotMatch(nav.innerHTML,/#matches/);
  assert.match(app.innerHTML,/id="fixture-list"/);
  assert.match(app.innerHTML,/참가자 추가/);
  assert.doesNotMatch(app.innerHTML,/출석|attendance|checkin/);
  location.hash='#matches';winEvents.get('hashchange')();
  assert.match(app.innerHTML,/코트 현황/);
  const click=(action,id)=>docEvents.get('click')({target:{closest:()=>({dataset:{action,id}})}});
  // Mobile fallback without a native fullscreen API.
  click('enter-display');
  assert.ok(bodyClasses.has('presenting'));
  assert.match(app.innerHTML,/현재 경기 중/);
  assert.doesNotMatch(app.innerHTML,/id="fixture-list"|대기 명단|코트 관리|대진 옵션/);
  const db=JSON.parse(data.get(key));
  const meeting=db.sessions[0];
  meeting.checkinToken='old-room';
  meeting.players[0].checkinId=5;
  for(const m of live(meeting))finish(meeting,m.id);
  data.set(key,JSON.stringify(db));await winEvents.get('storage')({key});
  assert.match(app.innerHTML,/진행 중인 경기가 없어요/);
  docEvents.get('keydown')({key:'Escape',preventDefault(){}});
  assert.ok(!bodyClasses.has('presenting'));
  assert.match(app.innerHTML,/id="fixture-list"/);
  assert.doesNotMatch(app.innerHTML,/출석|attendance|checkin/);
  // Browser-controlled fullscreen changes, independently of the page button.
  media.matches=true;mediaEvents.get('change')();
  assert.match(app.innerHTML,/class="game-display"/);
  media.matches=false;mediaEvents.get('change')();
  assert.match(app.innerHTML,/id="fixture-list"/);
  let requests=0,exits=0;
  doc.documentElement.requestFullscreen=async()=>{requests++;doc.fullscreenElement=doc.documentElement;docEvents.get('fullscreenchange')()};
  doc.exitFullscreen=async()=>{exits++;doc.fullscreenElement=null;docEvents.get('fullscreenchange')()};
  click('enter-display');click('exit-display');
  assert.deepEqual([requests,exits],[1,1]);
  assert.match(app.innerHTML,/id="fixture-list"/);

  const modal=element('#modal');
  modal.showModal=()=>{modal.open=true};
  modal.close=()=>{modal.open=false};
  element('#toast').classList={add(){},remove(){}};
  assign(meeting);
  for(const m of live(meeting))saveFixture(meeting,m.teams);
  const [ungraded,graded]=waiting(meeting);
  ungraded.grade='미지정';
  graded.grade='C';
  const playing=meeting.players.find(p=>p.id===live(meeting)[0].teams[0][0]);
  playing.grade='미지정';
  const other=session('다른 모임',1,'2026-12-14');
  addPlayers(other,['A','B','C','D']);
  other.nextTeams=[other.players.slice(0,2).map(p=>p.id),other.players.slice(2).map(p=>p.id)];
  db.sessions.push(other);
  data.set(key,JSON.stringify(db));await winEvents.get('storage')({key});

  // Keep encounter counts in the registration diagram, off the court and player controls.
  assert.doesNotMatch(app.innerHTML,/이전 만남 기록/);
  const inner=element('#modal-inner');
  const slots=meeting.players.slice(0,4).map(({id})=>({
    value:id, options:meeting.players.map(p=>({value:p.id}))
  }));
  doc.querySelectorAll=()=>slots;
  click('assign');
  click('review-plan');
  assert.equal((inner.innerHTML.match(/data-action="inspect-pair"/g)||[]).length,6);
  click('adjust-plan');
  assert.equal((inner.innerHTML.match(/<select name="slot/g)||[]).length,4);
  assert.match(inner.innerHTML,/대진 리스트에 추가/);
  assert.doesNotMatch(inner.innerHTML,/이전 만남 기록|<table|manual-history/);
  assert.doesNotMatch(inner.innerHTML,/급수 미지정/);
  assert.ok(inner.innerHTML.includes(`>🟢 ${ungraded.name}</option>`));
  assert.ok(inner.innerHTML.includes(`>🟢 ${graded.name} · C조</option>`));
  assert.ok(inner.innerHTML.includes(`>🔴 ${playing.name}</option>`));
  assert.ok(inner.innerHTML.includes(`aria-label="${playing.name}, 게임 중"`));
  assert.equal(slots[0].options[0].disabled,false);
  assert.equal(slots[0].options[1].disabled,true);
  click('close');
  assert.deepEqual(JSON.parse(data.get(key)),db);

  // Confirming bulk removal must clear the whole queue even with a player filter.
  const selected=live(meeting)[0].teams[0][0];
  docEvents.get('change')({target:{id:'fixture-player',value:selected}});
  assert.match(element('#fixture-list').innerHTML,/data-action="clear-fixtures"/);
  click('clear-fixtures');
  assert.match(element('#modal-inner').innerHTML,/2경기.*필터로 숨긴 대진/);
  click('close');
  assert.deepEqual(JSON.parse(data.get(key)),db);
  click('clear-fixtures');await click('confirm-clear-fixtures');
  assert.equal(modal.open,false);
  assert.deepEqual(JSON.parse(data.get(key)).sessions,[{...meeting,fixtures:[]},other]);
  assert.doesNotMatch(app.innerHTML,/data-action="clear-fixtures"/);
  assert.match(app.innerHTML,/아직 만든 대진이 없어요/);
  click('delete-player-check',playing.id);
  assert.match(inner.innerHTML,/진행 중 1경기/);
  click('close');
  assert.equal(JSON.parse(data.get(key)).sessions[0].players.length,12);
  await click('delete-player',playing.id);
  assert.ok(!data.get(key).includes(playing.id));
  assert.ok(!app.innerHTML.includes(playing.name));
  click('sessions');
  assert.match(inner.innerHTML,/모임 삭제/);
  click('delete-session-check',meeting.id);
  assert.match(inner.innerHTML,/복구할 수 없어요/);
  click('sessions');
  assert.equal(JSON.parse(data.get(key)).sessions.length,2);
  await click('delete-session',meeting.id);
  assert.match(app.innerHTML,/다른 모임/);
  await click('delete-session',other.id);
  assert.match(app.innerHTML,/등록된 모임이 없어요/);
  assert.equal(nav.innerHTML,'');
  assert.deepEqual(JSON.parse(data.get(key)),{active:null,sessions:[]});
});
