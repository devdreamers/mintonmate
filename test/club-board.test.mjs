import test from 'node:test';
import assert from 'node:assert/strict';
import {session,addPlayers,assign,live,waiting,finish,startPlan,editMatch,arrive,saveFixture,rotationEligible} from '../dist/model.mjs';
import {participantGrid,dateChoices} from '../dist/club-board.mjs';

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
test('editing a live match validates players on other courts',()=>{
 const s=session('모임',2,'2026-12-13');addPlayers(s,Array.from({length:12},(_,i)=>'이름'+i));
 assign(s);
 const [first, second]=live(s);
 const teams=structuredClone(first.teams);teams[0][0]=waiting(s)[0].id;
 editMatch(s,first.id,teams);
 const invalid=structuredClone(teams);invalid[0][0]=second.teams[0][0];
 assert.throws(()=>editMatch(s,first.id,invalid));assert.deepEqual(first.teams,teams);
});

test('an expected participant enters the draw and roster queue only on arrival',()=>{
  const s=session('정모',1,'2026-12-30');
  addPlayers(s,['가','나','다']);
  addPlayers(s,['라'],'D',{expected:true});
  const late=s.players.at(-1), four=s.players.map(p=>p.id);
  const teams=[four.slice(0,2),four.slice(2)];
  assert.equal(rotationEligible(s),false);
  assert.match(participantGrid(s,{state:'expected',grade:'all',sort:'wait'}),/도착 예정<\/span>/);
  assert.throws(()=>saveFixture(s,teams));
  arrive(s,late);
  assert.equal(rotationEligible(s),true);
  assert.equal(waiting(s).at(-1),late);
  saveFixture(s,teams);
});
