import test from 'node:test';
import assert from 'node:assert/strict';
import {session,addPlayers,live,ids,waiting,fixtures,queueRotationRounds,rotationRoundCount,dropFixture,clearFixtures,done,priorityFixture,readyFixtures,assign,finish,saveFixture,startFixture,fillNextCourt,arrive} from '../dist/model.mjs';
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

test('when one court finishes, wait for a listed game even if five players are idle',()=>{
  for(const index of [0,1]){
    const s=setup(), match=live(s)[index], other=live(s)[1-index];
    saveFixture(s,other.teams);
    const before=structuredClone(fixtures(s));
    finish(s,match.id);
    assert.equal(waiting(s).length,5);
    assert.equal(priorityFixture(s),undefined);
    assert.deepEqual(fixtures(s),before);
    assert.throws(()=>fillNextCourt(s,match.court),/배정 가능한 대진/);
    assert.throws(()=>assign(s,match.court),/배정 가능한 대진/);
    assert.deepEqual(live(s),[other]);
    assert.deepEqual(fixtures(s),before);
    finish(s,other.id);
    fillNextCourt(s,match.court);
    assert.deepEqual(live(s)[0].teams,other.teams);
    assert.deepEqual(fixtures(s),[]);
  }
});

test('close finishes before either replacement starts keep both saved games intact',()=>{
  const s=setup();
  queueRotationRounds(s,1);
  const before=structuredClone(fixtures(s));
  for(const m of live(s))finish(s,m.id);
  assert.deepEqual(fixtures(s),before);
  assert.equal(fixtures(s).length,2);
  assert.equal(new Set(fixtures(s).flatMap(ids)).size,8);
  for(const m of fixtures(s))startFixture(s,m.id);
  assert.equal(waiting(s).length,1);
});

test('the longest-waiting player takes priority among ready games without changing teams',()=>{
  const s=setup(), [m]=live(s), sitter=waiting(s)[0];
  saveFixture(s,m.teams);
  const saved=fixtures(s)[0];
  const [a,b,c]=ids(m);
  const withSitter=[[a,sitter.id],[b,c]];
  saveFixture(s,withSitter);
  finish(s,m.id);
  assert.equal(fixtures(s).length,2);
  assert.ok(matchList(s).includes('대기순 우선'));
  const manual=structuredClone(s);
  startFixture(manual,saved.id,m.court);
  assert.deepEqual(live(manual).at(-1).teams,saved.teams);
  fillNextCourt(s,m.court);
  assert.deepEqual(live(s).at(-1).teams,withSitter);
  assert.deepEqual(fixtures(s),[saved]);
  s.mode='social';
  finish(s,live(s).at(-1).id);
  assert.deepEqual(fixtures(s),[saved]);
});

test('late arrivals join the waiting order but only play in explicitly added or edited games',()=>{
  const s=setup(), [first,second]=live(s), sitter=waiting(s)[0];
  addPlayers(s,['늦참','미도착'],'C',{expected:true});
  const [late,absent]=s.players.slice(-2);
  queueRotationRounds(s,3);
  const saved=structuredClone(fixtures(s));
  arrive(s,late);
  finish(s,second.id);
  assert.deepEqual(waiting(s).slice(0,2).map(p=>p.id),[sitter.id,late.id]);
  assert.deepEqual(fixtures(s),saved);
  const edited=[[sitter.id,late.id],ids(second).slice(0,2)];
  saveFixture(s,edited,saved[0].id);
  fillNextCourt(s,second.court);
  assert.deepEqual(live(s).at(-1).teams,edited);
  assert.deepEqual(live(s)[0],first);
  assert.deepEqual(fixtures(s),saved.slice(1));
  arrive(s,absent);
  const since=absent.since;
  arrive(s,absent);
  assert.equal(absent.since,since);
  assert.equal(waiting(s).at(-1).id,absent.id);
});

test('resting and departed players block their fixture even if replacements are available',()=>{
  const s=session('정모',1,'2026-12-30');s.mode='rotation';
  addPlayers(s,Array.from('ABCDEFGH'));
  queueRotationRounds(s,1);
  const saved=structuredClone(fixtures(s));
  s.players[1].rest=true;s.players[3].left=true;
  assert.equal(waiting(s).length,6);
  assert.throws(()=>fillNextCourt(s,s.courts[0].id),/배정 가능한 대진/);
  assert.deepEqual(fixtures(s),saved);
  assert.deepEqual(live(s),[]);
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
    for(const match of live(s))finish(s,match.id);
    assert.deepEqual(fixtures(s),[]);
    assert.equal(done(s).length,plan.length);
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
  const batch=structuredClone(fixtures(s));
  assert.equal(batch.length,6);
  assert.ok(ids(batch[0]).includes(sitter));
  assert.deepEqual(live(s),initial);
  assert.throws(()=>startFixture(s,batch[0].id));
  finish(s,initial[0].id);
  assert.deepEqual(fixtures(s),batch);
  startFixture(s,batch[0].id);
  assert.deepEqual(live(s).at(-1).teams,batch[0].teams);
  assert.deepEqual(fixtures(s),batch.slice(1));
  const saved=structuredClone(fixtures(s));
  queueRotationRounds(s,1);
  assert.deepEqual(fixtures(s).slice(0,saved.length),saved);
  assert.equal(fixtures(s).at(-1).round,5);
});

test('rotation stops at the requested game count even when courts finish out of order',()=>{
  for(const rounds of [1,3,5,9]){
    for(const order of [[0,1],[1,1,0],[0]]){
      let s=session('정모',2,'2026-12-30');
      s.mode='rotation';
      addPlayers(s,Array.from('ABCDEFGHI'));
      const total=queueRotationRounds(s,rounds);
      assert.equal(total,rounds*2);
      const original=structuredClone(fixtures(s));
      assert.equal(assign(s),2);
      for(let i=0;i<total;i++){
        const court=s.courts[order[i%order.length]];
        const m=live(s).find(m=>m.court===court.id) || live(s)[0];
        const before=structuredClone(fixtures(s));
        finish(s,m.id);
        assert.deepEqual(fixtures(s),before);
        for(const c of s.courts){
          if(live(s).some(g=>g.court===c.id))continue;
          const ready=readyFixtures(s);
          if(!ready.length)break;
          const next=priorityFixture(s);
          assert.ok(ready.includes(next));
          const remaining=fixtures(s).filter(g=>g.id!==next.id);
          fillNextCourt(s,c.id);
          assert.deepEqual(live(s).at(-1).teams,next.teams);
          assert.deepEqual(fixtures(s),remaining);
        }
        assert.equal(done(s).length+live(s).length+fixtures(s).length,total);
        s=JSON.parse(JSON.stringify(s));
      }
      const lineups=games=>games.map(m=>JSON.stringify(m.teams)).sort();
      assert.deepEqual(lineups(done(s)),lineups(original));
      assert.equal(done(s).length,total);
      assert.deepEqual(live(s),[]);
      assert.deepEqual(fixtures(s),[]);
      assert.throws(()=>fillNextCourt(s,s.courts[0].id),/먼저 대진/);
    }
  }
});

test('clearing or dropping queued games during play never refills them on finish',()=>{
  for(const all of [true,false]){
    const s=setup();
    queueRotationRounds(s,1);
    if(all)clearFixtures(s);
    else for(const m of fixtures(s))dropFixture(s,m.id);
    for(const m of live(s))finish(s,m.id);
    assert.deepEqual(fixtures(s),[]);
    assert.equal(done(s).length,2);
  }
});

test('manual, edited and previously saved teams are never overwritten or supplemented',()=>{
  const s=setup(), [first,second]=live(s);
  queueRotationRounds(s,1);
  const [edited]=fixtures(s);
  saveFixture(s,first.teams,edited.id);
  saveFixture(s,second.teams);
  const saved=structuredClone(fixtures(s));
  finish(s,first.id);
  assert.deepEqual(fixtures(s),saved);
  const next=priorityFixture(s);
  fillNextCourt(s,first.court);
  assert.deepEqual(live(s).at(-1).teams,next.teams);
  assert.deepEqual(fixtures(s),saved.filter(m=>m.id!==next.id));
});
