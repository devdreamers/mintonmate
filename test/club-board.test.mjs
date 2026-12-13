import test from 'node:test';
import assert from 'node:assert/strict';
import {session,addPlayers,assign,live,waiting,finish,startPlan,editMatch} from '../dist/model.mjs';
import {participantGrid,dateChoices} from '../dist/club-board.mjs';
import {nextBoardPlan} from '../dist/match-list.mjs';

test('roster cards filter actual grades and status, including queue order and games',()=>{
  const s=session('정모',1,'2026-12-13');
  addPlayers(s,['A','B','C','D'],'C');addPlayers(s,['E','F','G','H'],'D');
  assign(s);
  const card=(state,grade='all')=>participantGrid(s,{state,grade,sort:'wait'});
  assert.equal((card('playing').match(/class="member-tile playing"/g)||[]).length,4);
  const [first,second]=waiting(s);
  first.rest=true;
  assert.ok(card('wait').includes('대기 1번'));
  assert.ok(card('wait').includes('data-id="'+second.id+'"'));
  assert.equal((card('rest',first.grade).match(/class="member-tile rest"/g)||[]).length,1);
  finish(s,live(s)[0].id);
  assert.equal((card('wait').match(/>1게임</g)||[]).length,4);
});
test('attendance limit applies atomically to groups and releases space after departure',()=>{
  const s=session('정모',2,'2026-12-13');s.capacity=4;
  addPlayers(s,['a','b','c']);assert.throws(()=>addPlayers(s,['d','e']),/정원/);
  assert.equal(s.players.length,3);addPlayers(s,['d']);
  s.players[0].rest=true;assert.throws(()=>addPlayers(s,['e']),/정원/);
  s.players[0].left=true;addPlayers(s,['e']);assert.equal(s.players.length,5);
});
test('quick dates span seven calendar days across a year boundary',()=>{
  const w=dateChoices('2026-12-30');assert.match(w,/2027-01-05/);assert.doesNotMatch(w,/2027-01-06/);assert.equal((w.match(/data-action="pick-date"/g)||[]).length,7);
});
test('the available next-match panel uses the same proposal for confirmation',()=>{
 const s=session('정모',2,'2026-12-13');addPlayers(s,Array.from({length:16},(_,i)=>'이름'+i));
 const suggestion=nextBoardPlan(s);assert.equal(suggestion.ready,true);assert.equal(suggestion.matches.length,1);
 assert.equal(nextBoardPlan(s),suggestion);
 startPlan(s,suggestion.matches);
 assert.deepEqual(live(s).map(m=>m.teams),suggestion.matches.map(m=>m.teams));
 const snapshot=structuredClone(s), future=nextBoardPlan(snapshot);
 assert.equal(future.ready,true);assert.equal(future.matches.length,1);
 startPlan(snapshot,future.matches);
 const [first,second]=live(snapshot), other=JSON.stringify(second),start=first.start;
 const teams=structuredClone(first.teams);teams[0][0]=waiting(snapshot)[0].id;
 editMatch(snapshot,first.id,teams);assert.equal(first.start,start);assert.deepEqual(first.teams,teams);
 const invalid=structuredClone(teams);invalid[0][0]=second.teams[0][0];
 assert.throws(()=>editMatch(snapshot,first.id,invalid));assert.deepEqual(first.teams,teams);
 finish(snapshot,first.id);
 const next=nextBoardPlan(structuredClone(snapshot));assert.equal(next.matches[0].court,first.court);
 assert.equal(JSON.stringify(second),other);
});
