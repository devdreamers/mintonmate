import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {handle} from '../worker/board.mjs';
import {unlockBoard} from '../dist/vault.mjs';
import {createShare,viewLink,openShare,stopShare,updateShare,publicMeeting} from '../dist/sharing.mjs';
import {example,saveFixture,live,finish,deletePlayer,fixtures,addPlayers} from '../dist/model.mjs';
import {matchList} from '../dist/match-list.mjs';
import {recordSections} from '../dist/records.mjs';

// Run the deployed worker's SQL against an isolated SQLite database.
function host(t){
  const sql=new DatabaseSync(':memory:');
  sql.exec(readFileSync(new URL('../drizzle/0003_shared_boards.sql',import.meta.url),'utf8'));
  t.after(()=>sql.close());
  const DB={prepare(text){
    const statement=sql.prepare(text);
    return {bind:(...values)=>({
      first:async()=>statement.get(...values),
      run:async()=>({meta:statement.run(...values)})
    })};
  }};
  const requests=[];
  const request=(body)=>handle(new Request('https://club.test/api/shared-board',{
    method:'POST',headers:{'content-type':'application/json'},body
  }),{DB});
  t.mock.method(globalThis,'fetch',async (url,options)=>{
    assert.equal(url,'/api/shared-board');
    assert.equal(options.credentials,'omit');
    requests.push(JSON.parse(options.body));
    return request(options.body);
  });
  return {requests,post:obj=>request(JSON.stringify(obj)),rows:()=>sql.prepare('SELECT * FROM shared_boards').all()};
}

test('a shared URL serves only a password prompt and requires a separate password to read exactly one meeting',async t=>{
  const {rows,requests,post}=host(t);
  const s=example(), password=crypto.randomUUID();
  s.checkinToken='retired';
  s.players[0].checkinId='private';
  s.matches.push({...live(s)[1],id:'not-public',status:'void'});
  saveFixture(s,live(s)[0].teams);
  s.share=await createShare(s,password);
  const link=viewLink(s.share.room,'https://club.test');
  assert.equal(new URL(link).searchParams.size,1);
  assert.equal(new URL(link).searchParams.get('view'),s.share.room);
  assert.equal(handle(new Request('https://club.test/'),{},()=>new Response()).status,302);
  assert.equal(await handle(new Request(link),{},name=>new Response(name)).text(),'index.html');
  const locked=await post({room:s.share.room,op:'read',revision:0});
  assert.equal(locked.status,400);
  await assert.rejects(openShare(s.share.room,crypto.randomUUID()),{denied:true});
  const visitor=await openShare(s.share.room,password);
  assert.equal(visitor.readOnly,true);
  assert.equal(visitor.save,undefined);
  assert.equal(visitor.data.sessions.length,1);
  assert.deepEqual(visitor.data.sessions[0],publicMeeting(s));
  assert.equal(await visitor.refresh(),null);
  assert.doesNotMatch(JSON.stringify(visitor.data),/retired|private|not-public|writer|share|reader/);
  assert.equal(rows().length,1);
  for(const sensitive of [password,s.share.key,s.share.writer,s.players[0].name,s.name]){
    assert.ok(!link.includes(sensitive));
    assert.ok(!JSON.stringify(rows()).includes(sensitive));
  }
  for(const text of [password,s.share.key,s.name])assert.ok(!JSON.stringify(requests).includes(text));
  const read=requests.at(-1),write=requests[0];
  for(const op of ['create','update','stop']){
    const denied=await post({...write,op,token:read.token,revision:2});
    assert.equal(denied.status,403);
  }
  assert.equal(rows()[0].revision,1);
  assert.equal(rows()[0].snapshot,write.snapshot);
});

test('two viewers follow edits, finishes and removals, delayed updates cannot undo a revocation',async t=>{
  const {requests,rows,post}=host(t);
  const s=example(),password=crypto.randomUUID();
  s.share=await createShare(s,password);
  const first=await openShare(s.share.room,password);
  const second=await openShare(s.share.room,password);
  const game=live(s)[0];
  saveFixture(s,game.teams);
  finish(s,game.id);
  s.share.revision++;
  await updateShare(s);
  const delayed=requests.at(-1);
  for(const tab of [first,second]){
    const next=await tab.refresh();
    assert.equal(live(next.sessions[0]).length,1);
    assert.equal(fixtures(next.sessions[0]).length,1);
    assert.equal(next.sessions[0].matches.filter(m=>m.status==='done').length,1);
  }
  deletePlayer(s,game.teams[0][0]);
  s.share.revision++;
  await updateShare(s);
  assert.equal((await post(delayed)).status,200);
  assert.equal(rows()[0].revision,3);
  const updated=(await first.refresh()).sessions[0];
  assert.equal(updated.players.length,11);
  assert.equal(updated.fixtures.length,0);
  assert.equal(updated.matches.length,1);
  await stopShare(s.share);
  assert.equal(rows().length,0);
  for(const tab of [first,second])await assert.rejects(tab.refresh(),{denied:true});
  assert.equal((await post(delayed)).status,403);
  await assert.rejects(openShare(s.share.room,password),{denied:true});
  const replacement=await createShare(s,password);
  assert.notEqual(replacement.room,s.share.room);
  assert.equal(rows().length,1);
});

test('owner sign-in and encrypted registration persist across logins, with distinct shared passwords',async t=>{
  host(t);
  const cache=new Map(),storage={getItem:k=>cache.get(k)??null,setItem:(k,v)=>cache.set(k,v)};
  const owner=crypto.randomUUID(), password=crypto.randomUUID();
  const s=example();
  const vault=await unlockBoard(storage,owner,true,()=>({active:s.id,sessions:[s]}));
  assert.equal(await vault.usesPassword(password),false);
  assert.equal(await vault.usesPassword(owner),true);
  await assert.rejects(createShare(s,'short'),/8자/);
  s.share=await createShare(s,password);
  await vault.save(vault.data);
  const reopened=await unlockBoard(storage,owner,false);
  const meeting=reopened.data.sessions[0];
  addPlayers(meeting,['늦참']);
  meeting.share.revision++;
  await updateShare(meeting);
  const viewer=await openShare(s.share.room,password);
  assert.equal(viewer.data.sessions[0].players.at(-1).name,'늦참');
  assert.doesNotMatch(JSON.stringify(viewer.data),/writer/);
  const html=matchList(meeting,'',true)+recordSections(meeting,{order:'first',sort:'few'},()=>'',true);
  assert.doesNotMatch(html,/대진 수정|기록 취소|경기 시작|전체 지우기|data-action="edit/);
});

test('guest app cannot mutate the owner board and polls changes with its own read-only store',async t=>{
  const win=new Map(),doc=new Map(),els=new Map();
  const element=id=>{
    if(!els.has(id))els.set(id,{innerHTML:'',addEventListener(){},close(){this.open=false}});
    return els.get(id);
  };
  globalThis.location={hash:'#board',reload(){throw Error('unexpected reload')}};
  globalThis.window={matchMedia:()=>({matches:false,addEventListener(){}}),addEventListener:(name,fn)=>win.set(name,fn)};
  globalThis.document={querySelector:element,body:{classList:{toggle(){}}},addEventListener:(name,fn)=>doc.set(name,fn)};
  let poll;
  t.mock.method(globalThis,'setInterval',(fn,ms)=>{assert.equal(ms,5000);poll=fn});
  const s=example();
  saveFixture(s,live(s)[0].teams);
  const meeting=()=>({active:s.id,sessions:[publicMeeting(s)]});
  const {startBoard}=await import('../dist/app.mjs');
  await startBoard({readOnly:true,data:meeting(),refresh:async()=>meeting()});
  const app=element('#app');
  assert.equal(element('#session-btn').hidden,true);
  assert.equal(element('#share-btn').hidden,true);
  assert.match(app.innerHTML,/대진 리스트/);
  assert.match(app.innerHTML,/경기 중/);
  assert.doesNotMatch(app.innerHTML,/전체 지우기|경기 종료|경기 시작|대진 수정|대진 짜기|코트 관리/);
  doc.get('click')({target:{closest:()=>({dataset:{action:'delete-session',id:s.id}})}});
  assert.match(app.innerHTML,/코트 현황/);
  finish(s,live(s)[0].id);
  addPlayers(s,['신규입장']);
  await poll();
  location.hash='#people';win.get('hashchange')();
  assert.match(app.innerHTML,/신규입장/);
  assert.doesNotMatch(app.innerHTML,/삭제|참가자 추가|관리/);
  location.hash='#history';win.get('hashchange')();
  assert.match(app.innerHTML,/시간순 경기 내역/);
  assert.doesNotMatch(app.innerHTML,/기록 취소|수정|복원/);
});

test('owner form blocks reuse of login password and automatically publishes edits and revokes on deletion',async t=>{
  const {rows}=host(t);
  const doc=new Map(),els=new Map();
  const element=id=>{
    if(!els.has(id))els.set(id,{
      innerHTML:'',classList:{add(){},remove(){}},addEventListener(){},
      showModal(){this.open=true},close(){this.open=false}
    });
    return els.get(id);
  };
  globalThis.location={origin:'https://club.test',hash:'#board'};
  globalThis.window={matchMedia:()=>({matches:false,addEventListener(){}}),addEventListener(){}};
  globalThis.document={querySelector:element,body:{classList:{toggle(){}}},addEventListener:(name,fn)=>doc.set(name,fn)};
  const {startBoard}=await import('../dist/app.mjs?owner');
  const s=example(), owner=crypto.randomUUID(), password=crypto.randomUUID();
  const saved=new Map(),storage={getItem:k=>saved.get(k)??null,setItem:(k,v)=>saved.set(k,v)};
  const store=await unlockBoard(storage,owner,true,()=>({active:s.id,sessions:[s]}));
  await startBoard(store);
  element('#share-btn').onclick();
  const form={dataset:{form:'share'},querySelector:()=>element('submit'),isConnected:true};
  const submit=secret=>{
    form.values=[['secret',secret],['repeat',secret]];
    return doc.get('submit')({target:form,preventDefault(){}});
  };
  const Form=globalThis.FormData;
  t.after(()=>{globalThis.FormData=Form});
  globalThis.FormData=class{constructor(target){return target.values}};
  await submit(owner);
  assert.match(element('#form-error').textContent,/다른 비밀번호/);
  assert.equal(rows().length,0);
  await submit(password);
  assert.equal(rows().length,1);
  const {room}=store.data.sessions[0].share;
  assert.ok(element('#modal-inner').innerHTML.includes(viewLink(room)));
  const viewer=await openShare(room,password);
  const click=(action,id)=>doc.get('click')({target:{closest:()=>({dataset:{action,id}})}});
  const until=async fn=>{
    for(let n=0;n<100 && !fn();n++)await new Promise(resolve=>setTimeout(resolve,10));
    assert.ok(fn());
  };
  t.mock.method(globalThis,'setTimeout',(original=> (fn,ms,...rest)=>{
    const timer=original(fn,ms,...rest);
    return ms===3300?timer.unref():timer;
  })(setTimeout));
  click('end',live(s)[0].id);
  await until(()=>rows()[0]?.revision===2);
  assert.equal(live((await viewer.refresh()).sessions[0]).length,1);
  click('delete-session',s.id);
  await until(()=>!store.data.sessions.length);
  assert.equal(rows().length,0);
  await assert.rejects(viewer.refresh(),{denied:true});
});
