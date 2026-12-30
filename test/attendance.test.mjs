import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {handle} from '../worker/attendance.mjs';
import {applyAttendance,courtAssignments} from '../dist/attendance.mjs';
import {session,addPlayers,assign,live,finish,saveFixture,startFixture} from '../dist/model.mjs';

function setup(){
  const sql=new DatabaseSync(':memory:');
  for(const file of ['0000_attendance.sql','0001_checkin_time.sql','0002_court_notifications.sql'])
    sql.exec(readFileSync(new URL('../drizzle/'+file,import.meta.url),'utf8'));
  const DB={prepare(query){
    const stmt=sql.prepare(query);
    return {bind(...args){return {all:()=>({results:stmt.all(...args)}),first:()=>stmt.get(...args),
      run:()=>({meta:stmt.run(...args)})}}};
  },batch:stmts=>stmts.map(stmt=>stmt.all())};
  const origin='https://minton.example', email='host@example.test';
  const req=(path,body,host=false)=>handle(new Request(origin+path,{method:body?'POST':'GET',
    headers:{Origin:origin,'Content-Type':'application/json',...(host?{'oai-authenticated-user-email':email}:{})},
    body:body && JSON.stringify(body)}),{DB,BOARD_OWNER_EMAIL:email},name=>new Response(name));
  return {sql,req};
}

test('two participant devices check in anonymously and only the host imports the roster',async()=>{
  const {sql,req}=setup();
  const s=session('친목 모임',2,'2026-12-14');s.capacity=2;
  addPlayers(s,['은미'],'C',{expected:true});
  const admin='/api/attendance/'+s.id;
  const snapshot={title:s.name,date:s.date,capacity:2,roster:['은미'],processed:[]};
  assert.equal((await req(admin,snapshot)).status,403);
  const room=await (await req(admin,snapshot,true)).json();
  const join='/api/join/'+room.token;
  assert.equal((await req('/checkin/'+room.token)).status,200);
  assert.deepEqual(await (await req(join)).json(),{title:s.name,date:s.date});
  for(const name of ['준서','은미','준서'])assert.equal((await req(join,{name,grade:'C'})).status,200);
  assert.equal((await req(join,{name:'추가',grade:'D'})).status,409);
  const data=await (await req(admin,snapshot,true)).json();
  applyAttendance(s,data);applyAttendance(s,data);
  assert.deepEqual(s.players.map(p=>p.name),['은미','준서']);
  assert.ok(s.players.every(p=>p.checkinId && !p.expected));
  for(const entry of data.checkins){
    assert.ok(entry.checked_at>0);
    assert.equal(s.players.find(p=>p.name===entry.name).since,entry.checked_at*1000);
  }
  assert.equal((await req('/')).status,302);
  sql.close();
});

test('only confirmed court assignments reach the right device, once per match',async t=>{
  const {sql,req}=setup();
  t.after(()=>sql.close());
  const sent=[];
  t.mock.method(globalThis,'fetch',async (url,options)=>{
    sent.push({url,options});
    return new Response(null,{status:201});
  });
  const s=session('정모',1,'2026-12-30');
  const admin='/api/attendance/'+s.id;
  const snapshot=revision=>({title:s.name,date:s.date,capacity:0,roster:s.players.map(p=>p.name),
    processed:s.players.map(p=>p.checkinId),revision,assignments:courtAssignments(s)});
  const {token}=await (await req(admin,snapshot(0),true)).json();
  const link='/api/join/'+token, turn='/api/turn/'+token;
  const phones=Array.from({length:5},()=>crypto.randomUUID());
  for(const [i,device] of phones.entries()){
    assert.equal((await req(link,{device,name:'선수'+i,grade:'B'})).status,200);
  }
  applyAttendance(s,await (await req(admin,snapshot(0),true)).json());
  const [device]=phones;
  const boot=await (await req(turn,{device,setup:true})).json();
  assert.equal(boot.name,'선수0');
  assert.equal(boot.turn,null);
  assert.equal(Buffer.from(boot.publicKey,'base64url').length,65);
  assert.equal((await req(turn,{device:crypto.randomUUID()})).status,404);
  assert.equal((await req(turn,{device,endpoint:'https://example.com/' })).status,400);
  assert.equal((await req(turn,{device,endpoint:'https://fcm.googleapis.com.example.com/abc'})).status,400);
  const endpoints=phones.map(id=>'https://fcm.googleapis.com/fcm/send/'+id);
  for(const [i,id] of phones.entries()){
    assert.equal((await req(turn,{device:id,endpoint:endpoints[i]})).status,200);
  }
  const planned=s.players.map(p=>p.id);
  saveFixture(s,[planned.slice(0,2),planned.slice(2,4)]);
  await req(admin,snapshot(1),true);
  assert.equal(sent.length,0);
  assign(s);
  const active=snapshot(2);
  assert.equal((await req(admin,active)).status,403);
  await Promise.all([req(admin,active,true),req(admin,active,true)]);
  const [game]=live(s);
  assert.equal(sent.length,4);
  for(const [i,id] of phones.entries()){
    const player=s.players[i];
    const team=game.teams.find(pair=>pair.includes(player.id));
    const playerName=id=>s.players.find(p=>p.id===id).name;
    const expected=team?{
      match:game.id,court:game.courtName,
      partner:playerName(team.find(member=>member!==player.id)),
      opponents:game.teams.find(pair=>pair!==team).map(playerName)
    }:null;
    const data=await (await req(turn,{device:id})).json();
    assert.deepEqual(data.turn,expected);
    assert.deepEqual(await (await req(turn,{subscription:endpoints[i]})).json(),{turn:data.turn});
    assert.equal(sent.filter(x=>x.url===endpoints[i]).length,team?1:0);
  }
  assert.match(sent[0].options.headers.Authorization,/^vapid t=.+, k=/);
  assert.equal(sent[0].options.body,undefined);
  finish(s,game.id);
  await req(admin,snapshot(3),true);
  await req(admin,active,true);
  assert.equal((await (await req(turn,{device})).json()).turn,null);
  assert.equal(sent.length,4);
  for(const id of phones)await req(turn,{device:id,endpoint:null});
  assign(s);
  await req(admin,snapshot(4),true);
  assert.equal(sent.length,4);
  assert.equal((await req(turn,{subscription:endpoints[0]})).status,404);
  const manifest=await (await req('/api/manifest/'+token)).json();
  assert.equal(manifest.start_url,'/checkin/'+token);
});

test('an edited lineup includes manually added players and upgrades an ongoing court without a second call',async t=>{
  const {sql,req}=setup();
  t.after(()=>sql.close());
  const s=session('친목 모임',1,'2026-12-30');
  const admin='/api/attendance/'+s.id, device=crypto.randomUUID();
  const snapshot={title:s.name,date:s.date,capacity:0,roster:[],processed:[]};
  const {token}=await (await req(admin,snapshot,true)).json();
  await req('/api/join/'+token,{device,name:'은미',grade:'C'});
  applyAttendance(s,await (await req(admin,snapshot,true)).json());
  addPlayers(s,['지우','서연','민준']);
  const [me,a,b,c]=s.players.map(p=>p.id);
  saveFixture(s,[[me,a],[b,c]]);
  const fixture=s.fixtures[0];
  saveFixture(s,[[a,c],[b,me]],fixture.id);
  startFixture(s,fixture.id);
  const [game]=live(s);
  const checkin=s.players[0].checkinId;
  const basic={match:game.id,court:game.courtName,start:game.start};
  const old={...snapshot,roster:s.players.map(p=>p.name),processed:[checkin],revision:2,assignments:{[checkin]:basic}};
  const readTurn=async()=> (await (await req('/api/turn/'+token,{device})).json()).turn;
  await req(admin,old,true);
  assert.deepEqual(await readTurn(),{match:game.id,court:game.courtName});
  const current={...old,assignments:courtAssignments(s)};
  assert.equal((await req(admin,current,true)).status,200);
  await req(admin,old,true);
  assert.deepEqual(await readTurn(),{match:game.id,court:game.courtName,partner:'서연',opponents:['지우','민준']});
  current.assignments[checkin].opponents=['지우'];
  assert.equal((await req(admin,current,true)).status,400);
});
