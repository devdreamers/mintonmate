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
  assert.equal(waiting(s)[0].id,initial.bench);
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
      assert.equal(automaticPlan(s).plan.length,0);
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
  assert.throws(()=>automaticPlan(s),/9명/);
  assert.equal(finishAndQueue(s,live(s)[0].id),0);
  s.mode='social';
  assert.equal(automaticPlan(s).plan.length,1);
});
