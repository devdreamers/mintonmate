import test from 'node:test';
import assert from 'node:assert/strict';
import {session,addPlayers,live,ids,waiting,fixtures,automaticPlan,finishAndQueue,saveFixture,startFixture} from '../dist/model.mjs';

function setup(){
  const s=session('정모',2,'2026-12-30');
  s.mode='rotation';
  addPlayers(s,Array.from('ABCDEFGHI'));
  const initial=automaticPlan(s);
  assert.equal(initial.plan.length,2);
  assert.equal(new Set(initial.plan.flatMap(ids)).size,8);
  for(const m of initial.plan)saveFixture(s,m.teams);
  for(const m of fixtures(s))startFixture(s,m.id);
  assert.deepEqual(initial.bench,[waiting(s)[0].id]);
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
      assert.ok(automaticPlan(s).projected);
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

test('honors existing saved games, roster changes and other draw modes',()=>{
  const s=setup();
  const [m]=live(s);
  saveFixture(s,m.teams);
  assert.equal(finishAndQueue(s,m.id),0);
  assert.equal(fixtures(s).length,1);
  waiting(s)[0].rest=true;
  assert.ok(automaticPlan(s).projected);
  assert.ok(finishAndQueue(s,live(s)[0].id)>0);
  s.mode='social';
  assert.equal(automaticPlan(s).plan.length,1);
});

test('rotation uses the available roster and courts, including full games with no sitter',()=>{
  for(const [n,courts] of [[4,1],[5,3],[8,2],[10,2],[12,2],[17,2],[19,4]]){
    const s=session('정모',courts,'2026-12-30');
    s.mode='rotation';
    addPlayers(s,Array.from({length:n},(_,i)=>String(i)));
    const {plan,bench}=automaticPlan(s);
    assert.equal(plan.length,Math.min(Math.floor(n/4),courts));
    assert.equal(new Set([...bench,...plan.flatMap(ids)]).size,n);
    assert.equal(bench.length,n-4*plan.length);
    for(const m of plan)saveFixture(s,m.teams);
    for(const m of fixtures(s))startFixture(s,m.id);
    finishAndQueue(s,live(s)[0].id);
    const next=ids(fixtures(s)[0]);
    assert.equal(next.filter(id=>bench.includes(id)).length,Math.min(4,bench.length));
  }
});

test('advance previews include the sitter, account for queued games, and keep live courts unchanged',()=>{
  const s=setup(), initial=structuredClone(s), sitter=waiting(s)[0].id;
  const {plan,projected}=automaticPlan(s);
  assert.equal(projected,true);
  assert.ok(ids(plan[0]).includes(sitter));
  assert.deepEqual(s,initial);
  saveFixture(s,plan[0].teams);
  assert.throws(()=>startFixture(s,fixtures(s)[0].id));
  const second=automaticPlan(s);
  assert.ok(second.projected);
  assert.ok(ids(second.plan[0]).some(id=>!ids(plan[0]).includes(id)));
  saveFixture(s,second.plan[0].teams);
  const [firstQueued]=fixtures(s);
  assert.equal(finishAndQueue(s,live(s)[0].id),0);
  startFixture(s,firstQueued.id);
  assert.deepEqual(live(s).at(-1).teams,firstQueued.teams);
  assert.deepEqual(fixtures(s)[0].teams,second.plan[0].teams);
});
