import test from 'node:test';
import assert from 'node:assert/strict';
import {session,addPlayers,assign,live,finish,autoFixture,saveFixture,fixtures,readyFixtures,startFixture,dropFixture,clearFixtures,queueRotationRounds} from '../dist/model.mjs';
import {matchList} from '../dist/match-list.mjs';

function setup(){
  const s=session('모임',3,'2026-12-14');
  addPlayers(s,Array.from({length:12},(_,i)=>'선수'+i));
  return s;
}

test('clear also removes legacy games and starts the next rotation list at round one',()=>{
  const s=setup();
  s.nextTeams=autoFixture(s);
  clearFixtures(s);
  assert.equal(s.nextTeams,undefined);
  s.mode='rotation';
  queueRotationRounds(s,3);
  assert.equal(fixtures(s).length,9);
  clearFixtures(s);
  assert.deepEqual(fixtures(s),[]);
  queueRotationRounds(s,1);
  assert.deepEqual(fixtures(s).map(m=>m.round),[1,1,1]);
});
test('automatic creation rotates all twelve while saving only explicitly added games',()=>{
  const s=setup();
  const games=Array.from({length:3},()=>{
    const teams=autoFixture(s); saveFixture(s,teams);return teams;
  });
  assert.equal(new Set(games.flat(2)).size,12);
  assert.equal(live(s).length,0);
  assert.equal((matchList(s).match(/data-action="revise"/g)||[]).length,3);
  assert.deepEqual(fixtures(JSON.parse(JSON.stringify(s))).map(m=>m.teams),games);
});
test('full courts allow planning, editing a single saved game and starting one eligible game',()=>{
  const s=setup();assign(s);
  const [a,b,c]=live(s);
  s.nextTeams=c.teams;
  saveFixture(s,a.teams);
  const [first,second]=fixtures(s);
  saveFixture(s,b.teams,first.id);
  assert.deepEqual(fixtures(s)[1],second);
  assert.throws(()=>startFixture(s,first.id));
  finish(s,a.id);
  assert.deepEqual(readyFixtures(s),[second]);
  startFixture(s,second.id);
  assert.deepEqual(fixtures(s).map(m=>m.teams),[b.teams]);
  assert.deepEqual(live(s).at(-1).teams,a.teams);
  assert.throws(()=>startFixture(s,second.id));
  assert.equal((matchList(s).match(/data-action="start-fixture"/g)||[]).length,1);
});

test('drop removes only the selected upcoming fixture and handles older saved sessions',()=>{
  const s=setup();assign(s);
  const [a,b]=live(s), current=structuredClone(s.matches);
  s.nextTeams=a.teams;
  dropFixture(s,'legacy');assert.deepEqual(fixtures(s),[]);
  for(const m of [a,b,a])saveFixture(s,m.teams);
  const [first,middle,last]=fixtures(s);
  assert.match(matchList(s),new RegExp('data-action="drop-fixture" data-id="'+middle.id+'"'));
  dropFixture(s,middle.id);
  assert.throws(()=>dropFixture(s,a.id));
  assert.deepEqual(s.matches,current);
  assert.deepEqual(fixtures(JSON.parse(JSON.stringify(s))),[first,last]);
});
