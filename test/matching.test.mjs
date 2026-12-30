import test from 'node:test';
import assert from 'node:assert/strict';
import {session, addPlayers, propose, startPlan, assign, finish, counts, live, waiting, ids, saveFixture} from '../dist/model.mjs';
import {encounterLog, modeOf, teamPairs} from '../dist/matching.mjs';
import {matchReport, manualHistory, encounterDiagram, contactOverview} from '../dist/encounters-ui.mjs';

function setup(n,courts,mode) {
  const s=session('친목',courts,'2026-12-13');
  addPlayers(s,Array.from({length:n},(_,i)=>'선수'+(i+1)));
  if(mode) s.mode=mode;
  return s;
}
function coverage(s) {
  const lookup=encounterLog(s.matches);
  return s.players.map(a=>s.players.filter(b=>lookup(a.id,b.id).total>0).length);
}
function round(s) {
  assign(s);
  const active=live(s);
  assert.equal(new Set(active.flatMap(ids)).size,active.length*4);
  for(const m of active)finish(s,m.id);
  const games=counts(s), totals=s.players.map(p=>games.get(p.id)||0);
  assert.ok(Math.max(...totals)-Math.min(...totals)<=1);
}

test('12 players on three courts maximize new encounters in round two',()=>{
  const s=setup(12,3);
  assert.equal(modeOf(s),'social');
  round(s);
  const log=encounterLog(s.matches), next=propose(s);
  // A new quartet must take two people from at least one of the three previous courts.
  for(const m of next)assert.equal(teamPairs(m.teams).filter(({a,b})=>!log(a,b).total).length,5);
  for(let i=1;i<6;i++)round(s);
  assert.ok(coverage(s).every(n=>n===11));
});
test('1 and 2 courts mix the roster even when fewer than 12 can play',()=>{
  for(const [courts,rounds] of [[1,15],[2,8]]){
    const s=setup(12,courts);
    for(let i=0;i<rounds;i++)round(s);
    assert.deepEqual(coverage(s),Array(12).fill(11));
  }
});
test('same court counts both sides exactly once, and only completed matches',()=>{
  const teams=[['a','b'],['c','d']], other=[['c','a'],['d','b']];
  const lookup=encounterLog([{status:'done',teams},{status:'done',teams:other},{status:'live',teams},{status:'cancelled',teams}]);
  assert.deepEqual(lookup('b','a'),{partner:1,opponent:1,total:2});
  assert.deepEqual(lookup('d','a'),{partner:0,opponent:2,total:2});
  assert.equal(lookup('a','new').total,0);
});
test('manual preview shows only selected pairs and their completed games before saving',()=>{
  const s=setup(5,1), [a,b,c,d,e]=s.players.map(p=>p.id);
  s.players[0].name='<지우>';
  const teams=[[a,b],[c,d]];
  s.matches=[{status:'done',teams},{status:'done',teams:[[a,c],[b,d]]},{status:'live',teams}];
  saveFixture(s,teams);
  const before=JSON.stringify(s);
  const rows=selection=>Array.from(manualHistory(s,selection).matchAll(/<tr>\s*<th scope="row">[\s\S]*?<\/tr>/g),
    ([row])=>row.replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim());
  assert.equal(manualHistory(s,[['',''],['',a]]),'');
  assert.deepEqual(rows([[b,''],['',a]]),['선수2 vs &lt;지우&gt; 2회 1회 1회']);
  assert.equal(rows([[a,b],[c,'']]).length,3);
  assert.equal(rows(teams).length,6);
  assert.ok(rows(teams).includes('&lt;지우&gt; · 선수2 2회 1회 1회'));
  assert.ok(rows(teams).includes('&lt;지우&gt; vs 선수4 2회 0회 2회'));
  const changed=rows([[a,b],[c,e]]);
  assert.ok(changed.includes('선수3 · 선수5 0회 0회 0회'));
  assert.ok(changed.every(row=>!row.includes('선수4')));
  assert.equal(JSON.stringify(s),before);
});
test('registration diagram maps each line to the correct two players and counts only completed games',()=>{
  const s=setup(6,2), [a,b,c,d,e,f]=s.players.map(p=>p.id);
  const teams=[[a,b],[c,d]];
  s.players[0].name='<지우>';
  assert.match(encounterDiagram(s,teams),/처음 만나는 조합 6 \/ 6/);
  s.matches=[
    {status:'done',teams:[[a,b],[c,e]]},
    {status:'done',teams:[[c,b],[a,f]]},
    {status:'done',teams:[[c,d],[e,f]]},
    {status:'live',teams},{status:'cancelled',teams}
  ];
  saveFixture(s,teams);
  const before=JSON.stringify(s);
  const diagram=encounterDiagram(s,teams);
  assert.equal(JSON.stringify(s),before);
  assert.doesNotMatch(diagram,/<지우>/);
  assert.match(diagram,/처음 만나는 조합 2 \/ 6/);
  const edges=Array.from(diagram.matchAll(/data-edge="([^"]+)"/g),m=>m[1]).sort();
  assert.deepEqual(edges,['0-1','0-2','0-3','1-2','1-3','2-3']);
  const labels=Object.fromEntries(Array.from(diagram.matchAll(/data-id="([^"]+)"[^>]*aria-label="([^"]+)"/g),m=>[m[1],m[2]]));
  assert.deepEqual(labels,{
    '0-1':'&lt;지우&gt; · 선수2, 함께 2회, 파트너 1회, 상대 1회',
    '0-2':'&lt;지우&gt; · 선수3, 함께 2회, 파트너 0회, 상대 2회',
    '0-3':'&lt;지우&gt; · 선수4, 함께 0회, 파트너 0회, 상대 0회',
    '1-2':'선수2 · 선수3, 함께 2회, 파트너 1회, 상대 1회',
    '1-3':'선수2 · 선수4, 함께 0회, 파트너 0회, 상대 0회',
    '2-3':'선수3 · 선수4, 함께 1회, 파트너 1회, 상대 0회'
  });
  assert.match(encounterDiagram(s,[[a,d],[c,b]]),/data-id="0-3"[^>]*함께 2회, 파트너 1회, 상대 1회/);
});
test('queue mode respects wait order, partner mode rotates all partners',()=>{
  const s=setup(12,1,'queue');
  assert.deepEqual(propose(s)[0].teams.flat().sort(),waiting(s).slice(0,4).map(p=>p.id).sort());
  const p=setup(4,1,'partner');
  for(let i=0;i<3;i++) round(p);
  const log=encounterLog(p.matches);
  for(const a of p.players)for(const b of p.players)if(a.id!==b.id)assert.equal(log(a.id,b.id).partner,1);
});
test('a single court can refill independently; preview is read-only and stale plans are atomic',()=>{
  const s=setup(12,2);
  const saved=JSON.stringify(s), plan=propose(s);
  assert.equal(saved,JSON.stringify(s));
  const broken=[plan[0],{...plan[1],teams:plan[0].teams}];
  assert.throws(()=>startPlan(s,broken));
  assert.equal(saved,JSON.stringify(s));
  startPlan(s,plan);
  assert.deepEqual(live(s).map(m=>m.teams),plan.map(m=>m.teams));
  const [a,b]=live(s);finish(s,a.id);
  const q=waiting(s);q[0].rest=true;q[1].left=true;
  const [next]=propose(s,a.court);
  assert.equal(next.court,a.court);
  const forbidden=[q[0].id,q[1].id,...ids(b)];
  assert.ok(next.teams.flat().every(id=>!forbidden.includes(id)));
  assert.throws(()=>startPlan(s,plan));
  assert.equal(live(s).length,1);
});
test('larger club scheduling keeps game-count priority even with tied players sampled',()=>{
  for(const mode of ['social','partner','queue']){
    const s=setup(28,4,mode);
    for(let i=0;i<7;i++)round(s);
  }
});
test('preview and individual history display past roles, unseen people, and safe names',()=>{
  const s=setup(4,1);
  s.players[0].name='<지우>';
  const next=propose(s);
  assert.match(matchReport(s,next),/6 \/ 6/);
  assert.match(contactOverview(s,s.players[0].id),/0 \/ 3명/);
  startPlan(s,next);finish(s,live(s)[0].id);
  assert.match(matchReport(s,propose(s)),/0 \/ 6/);
  const overview=contactOverview(s,s.players[0].id);
  assert.match(overview,/3 \/ 3명/);
  assert.match(overview,/&lt;지우&gt;/);
});
