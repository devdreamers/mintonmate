import test from 'node:test';
import assert from 'node:assert/strict';
import {session,addPlayers,assign,live,finish,saveNextTeams,startPlan} from '../dist/model.mjs';
import {matchList,upcomingRounds,nextBoardPlan} from '../dist/match-list.mjs';

const clock=()=> '19:00';
function setup() {
  const s=session('정모',2,'2026-12-13');
  addPlayers(s,Array.from({length:12},(_,i)=>'참가자'+String(i+1).padStart(2,'0')));
  return s;
}

test('confirmed list follows start order and filters by match status and participant',()=>{
  const s=setup();assign(s);
  const [first,second]=live(s);
  first.start=2;second.start=1;
  finish(s,first.id);
  const player=first.teams[0][0];
  const all=matchList(s,'all','',clock);
  assert.match(all,/1경기<\/small>코트 1/);
  assert.doesNotMatch(all,/코트 2|data-action="revise"/);
  assert.match(matchList(s,'done',player,clock),/1경기<\/small>코트 1/);
});
test('three projected rounds respect participation and waiting without changing session data',()=>{
  const s=setup();assign(s);const pending=new Set(live(s).flatMap(m=>m.teams.flat()));
  const idle=s.players.filter(p=>!pending.has(p.id));
  idle[0].rest=true;idle[1].left=true;
  const original=JSON.stringify(s);
  const rounds=upcomingRounds(s);
  assert.equal(rounds.length,3);
  for(const {matches,waiting} of rounds){
    const scheduled=matches.flatMap(m=>m.teams.flat());
    assert.equal(matches.length,2);
    assert.equal(new Set(scheduled).size,8);
    assert.equal(waiting.length,2);
    assert.equal(new Set([...scheduled,...waiting]).size,10);
    assert.ok([idle[0],idle[1]].every(p=>![...scheduled,...waiting].includes(p.id)));
  }
  const view=matchList(s,'forecast','',clock);
  assert.match(view,/예상 3회차<\/h2>/);
  assert.match(view,/대기<\/b>/);
  assert.equal(JSON.stringify(s),original);
});
test('full courts, insufficient players and empty lists render without errors',()=>{
  const s=session('빈 모임',3,'2026-12-13');
  assert.match(matchList(s,'all','',clock),/아직 완료된 경기가 없어요/);
  assert.deepEqual(upcomingRounds(s),[]);
  addPlayers(s,Array.from({length:12},(_,i)=>String(i+1)));
  assign(s);
  for(const r of upcomingRounds(s)){assert.equal(r.matches.length,3);assert.equal(r.waiting.length,0)}
  s.courts=[];assert.deepEqual(upcomingRounds(s),[]);
});

test('edit next fixture while all twelve play, then assign it to the first available court',()=>{
  const s=setup();
  s.courts.push({id:'third',name:'코트 3'});
  assign(s);
  const original=structuredClone(live(s));
  const view=matchList(s,'overview','',clock);
  assert.equal((view.match(/data-action="revise"/g)||[]).length,1);
  assert.doesNotMatch(view,/현재 경기<|class="lineup-block now"/);
  const [a,b,c,d]=original[2].teams.flat();
  const teams=[[a,c],[b,d]];
  saveNextTeams(s,teams);
  const restored=JSON.parse(JSON.stringify(s));
  assert.deepEqual(live(restored),original);
  assert.deepEqual(upcomingRounds(restored)[0].matches[0].teams,teams);
  assert.equal(nextBoardPlan(restored).ready,false);
  finish(restored,original[0].id);
  assert.equal(nextBoardPlan(structuredClone(restored)).ready,false);
  finish(restored,original[2].id);
  const next=nextBoardPlan(structuredClone(restored));
  assert.equal(next.ready,true);
  assert.deepEqual(next.matches[0].teams,teams);
  assert.equal(next.matches[0].court,original[0].court);
  startPlan(restored,next.matches);
  assert.equal(restored.nextTeams,undefined);
  assert.deepEqual(live(restored)[0],original[1]);
});
