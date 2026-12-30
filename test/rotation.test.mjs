import test from 'node:test';
import assert from 'node:assert/strict';
import {session,addPlayers,live,ids,waiting,fixtures,queueRotationRounds,rotationRoundCount,dropFixture,finishAndQueue,saveFixture,startFixture,fillNextCourt,arrive} from '../dist/model.mjs';
import {applyAttendance} from '../dist/attendance.mjs';
import {matchList} from '../dist/match-list.mjs';

function setup(){
  const s=session('정모',2,'2026-12-30');
  s.mode='rotation';
  addPlayers(s,Array.from('ABCDEFGHI'));
  assert.equal(queueRotationRounds(s,1),2);
  assert.equal(new Set(fixtures(s).flatMap(ids)).size,8);
  for(const m of fixtures(s))startFixture(s,m.id);
  assert.equal(waiting(s).length,1);
  return s;
}

test('whichever court finishes first, the sitter enters and only that court changes',()=>{
  for(const index of [0,1]){
    const s=setup(), turns=new Set([waiting(s)[0].id]);
    for(let turn=0;turn<12;turn++){
      const courts=live(s), match=courts.find(m=>m.court===s.courts[index].id);
      const other=structuredClone(courts.find(m=>m!==match));
      const sitter=waiting(s)[0].id;
      assert.equal(finishAndQueue(s,match.id),1);
      const [next]=fixtures(s);
      assert.ok(ids(next).includes(sitter));
      assert.equal(ids(next).filter(id=>ids(match).includes(id)).length,3);
      startFixture(s,next.id);
      assert.equal(live(s).at(-1).court,match.court);
      assert.deepEqual(live(s)[0],other);
      turns.add(waiting(s)[0].id);
      if(turn===3)assert.equal(turns.size,5);
    }
  }
});

test('close finishes before either replacement starts produce two disjoint games',()=>{
  const s=setup();
  for(const m of live(s))finishAndQueue(s,m.id);
  assert.equal(fixtures(s).length,2);
  assert.equal(new Set(fixtures(s).flatMap(ids)).size,8);
  for(const m of fixtures(s))startFixture(s,m.id);
  assert.equal(waiting(s).length,1);
});

test('a ready saved game cannot skip the sitter, but remains available for manual start',()=>{
  const s=setup(), [m]=live(s), sitter=waiting(s)[0];
  saveFixture(s,m.teams);
  const saved=fixtures(s)[0];
  assert.equal(finishAndQueue(s,m.id),1);
  assert.ok(matchList(s).includes('대기순 우선'));
  const manual=structuredClone(s);
  startFixture(manual,saved.id,m.court);
  assert.deepEqual(live(manual).at(-1).teams,saved.teams);
  fillNextCourt(s,m.court);
  assert.ok(ids(live(s).at(-1)).includes(sitter.id));
  assert.deepEqual(fixtures(s),[saved]);
  s.mode='social';
  assert.equal(finishAndQueue(s,live(s).at(-1).id),0);
});

test('delayed mobile check-in joins by arrival time between a sitter and returning players',()=>{
  const s=setup(), [first,second]=live(s), sitter=waiting(s)[0];
  s.matches.push({status:'done',teams:[[sitter.id,ids(first)[0]],ids(second).slice(0,2)]});
  addPlayers(s,['늦참','미도착'],'C',{expected:true});
  const [late,absent]=s.players.slice(-2);
  assert.ok(!waiting(s).includes(late));
  const checkedAt=Math.floor(Date.now())+10;
  // The host ends the second court while the check-in is still in transit.
  s.tick=checkedAt*1000+500;
  queueRotationRounds(s,3);
  assert.ok(fixtures(s).every(m=>!ids(m).includes(late.id)));
  finishAndQueue(s,second.id);
  const checkins=[{id:1,name:late.name,grade:'C',checked_at:checkedAt}];
  applyAttendance(s,{checkins,token:'link'});
  applyAttendance(s,{checkins,token:'link'});
  assert.deepEqual(waiting(s).slice(0,2).map(p=>p.id),[sitter.id,late.id]);
  const saved=structuredClone(fixtures(s));
  fillNextCourt(s,second.court);
  const next=ids(live(s).at(-1));
  assert.ok(next.includes(late.id) && next.includes(sitter.id));
  assert.ok(!next.includes(absent.id));
  assert.deepEqual(live(s)[0],first);
  assert.deepEqual(fixtures(s),saved);
  arrive(s,absent);
  const since=absent.since;
  arrive(s,absent);
  assert.equal(absent.since,since);
  assert.equal(waiting(s).at(-1).id,absent.id);
});

test('rotation follows waiting time ahead of game count and replans at dispatch',()=>{
  const s=session('정모',1,'2026-12-30');s.mode='rotation';
  addPlayers(s,Array.from('ABCDEFGH'));
  const playerIds=s.players.map(p=>p.id);
  const old=[playerIds.slice(0,2),playerIds.slice(2,4)];
  s.matches.push({status:'done',teams:old});
  saveFixture(s,[playerIds.slice(4,6),playerIds.slice(6)]);
  s.players[1].rest=true;s.players[3].left=true;
  const four=[0,2,4,5].map(i=>playerIds[i]).sort();
  fillNextCourt(s,s.courts[0].id);
  assert.deepEqual(ids(live(s)[0]).sort(),four);
  assert.equal(fixtures(s).length,1);
});

test('rotation uses the available roster and courts, including full games with no sitter',()=>{
  for(const [n,courts] of [[4,1],[5,3],[8,2],[10,2],[12,2],[17,2],[19,4]]){
    const s=session('정모',courts,'2026-12-30');
    s.mode='rotation';
    addPlayers(s,Array.from({length:n},(_,i)=>String(i)));
    queueRotationRounds(s,1);
    const plan=fixtures(s);
    const selected=new Set(plan.flatMap(ids)),bench=s.players.map(p=>p.id).filter(id=>!selected.has(id));
    assert.equal(plan.length,Math.min(Math.floor(n/4),courts));
    assert.equal(new Set([...bench,...plan.flatMap(ids)]).size,n);
    assert.equal(bench.length,n-4*plan.length);
    for(const m of fixtures(s))startFixture(s,m.id);
    finishAndQueue(s,live(s)[0].id);
    const next=ids(fixtures(s)[0]);
    assert.equal(next.filter(id=>bench.includes(id)).length,Math.min(4,bench.length));
  }
});

test('a nine-round list rotates every player out once and persists individual edits',()=>{
  const s=session('정모',2,'2026-12-30');s.mode='rotation';
  addPlayers(s,Array.from('ABCDEFGHI'));
  assert.equal(rotationRoundCount(s),9);
  assert.equal(queueRotationRounds(s),18);
  const played=new Map(s.players.map(p=>[p.id,0]));
  for(let i=1;i<=9;i++){
    const round=fixtures(s).filter(m=>m.round===i);
    assert.deepEqual(round.map(m=>m.game),[1,2]);
    const scheduled=round.flatMap(ids);
    assert.equal(new Set(scheduled).size,8);
    for(const id of scheduled)played.set(id,played.get(id)+1);
  }
  assert.ok([...played.values()].every(n=>n===8));
  const first=fixtures(s)[0];
  saveFixture(s,[first.teams[1],first.teams[0]],first.id);
  assert.equal(fixtures(s)[0].round,1);
  dropFixture(s,fixtures(s)[1].id);
  const before=structuredClone(fixtures(s));
  queueRotationRounds(s,3);
  assert.deepEqual(fixtures(s).slice(0,before.length),before);
  assert.equal(fixtures(s).at(-1).round,12);
  assert.deepEqual(fixtures(JSON.parse(JSON.stringify(s))),fixtures(s));
  assert.equal(live(s).length,0);
});

test('batch plans honor ongoing games, real court readiness and previously queued teams',()=>{
  const s=setup(), initial=structuredClone(live(s)), sitter=waiting(s)[0].id;
  queueRotationRounds(s,3);
  const batch=fixtures(s);
  assert.equal(batch.length,6);
  assert.ok(ids(batch[0]).includes(sitter));
  assert.deepEqual(live(s),initial);
  assert.throws(()=>startFixture(s,batch[0].id));
  assert.equal(finishAndQueue(s,initial[0].id),0);
  startFixture(s,batch[0].id);
  assert.deepEqual(live(s).at(-1).teams,batch[0].teams);
  assert.deepEqual(fixtures(s),batch.slice(1));
  const saved=structuredClone(fixtures(s));
  queueRotationRounds(s,1);
  assert.deepEqual(fixtures(s).slice(0,saved.length),saved);
  assert.equal(fixtures(s).at(-1).round,5);
});
