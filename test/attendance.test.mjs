import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {handle} from '../worker/attendance.mjs';
import {applyAttendance} from '../dist/attendance.mjs';
import {session,addPlayers} from '../dist/model.mjs';

test('two participant devices check in anonymously and only the host imports the roster',async()=>{
  const sql=new DatabaseSync(':memory:');
  sql.exec(readFileSync(new URL('../drizzle/0000_attendance.sql',import.meta.url),'utf8'));
  const DB={prepare(query){
    const stmt=sql.prepare(query);
    return {bind(...args){return {all:()=>({results:stmt.all(...args)}),first:()=>stmt.get(...args),
      run:()=>({meta:stmt.run(...args)})}}};
  },batch:stmts=>stmts.map(stmt=>stmt.all())};
  const origin='https://minton.example', email='host@example.test';
  const req=(path,body,host=false)=>handle(new Request(origin+path,{method:body?'POST':'GET',
    headers:{Origin:origin,'Content-Type':'application/json',...(host?{'oai-authenticated-user-email':email}:{})},
    body:body && JSON.stringify(body)}),{DB,BOARD_OWNER_EMAIL:email},name=>new Response(name));
  const s=session('친목 모임',2,'2026-12-14');s.capacity=2;
  addPlayers(s,['은미']);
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
  assert.ok(s.players.every(p=>p.checkinId));
  assert.equal((await req('/')).status,302);
  sql.close();
});
