import test from 'node:test';
import assert from 'node:assert/strict';
import {session, addPlayers, arrive, correctResult, setResultVoided, counts} from '../dist/model.mjs';
import {contactOverview} from '../dist/encounters-ui.mjs';
import {playerStats, playerTable, matrixTable, pairDetail, orderedGames, timeline, recordSections} from '../dist/records.mjs';

function sample(){
  const s=session('복식 모임',2,'2026-12-30');
  addPlayers(s,['은미','민준','서연','도윤','지원','지우']);
  addPlayers(s,['미도착'],'C',{expected:true});
  const [a,b,c,d,e,f]=s.players.map(p=>p.id);
  const t=Date.parse('2026-12-30T19:00:00+09:00');
  const game=(id,teams,start,end,status='done')=>({
    id,teams,start:t+60000*start,end:t+60000*end,courtName:'코트 '+id,status
  });
  s.matches=[
    game('2',[[a,c],[b,e]],20,35),
    game('1',[[a,b],[c,d]],0,17),
    game('3',[[a,b],[c,d]],40,52,'live'),
    game('4',[[a,b],[c,d]],54,70,'cancelled')
  ];
  s.fixtures=[{id:'future',teams:[[b,c],[e,f]]}];
  s.players[3].left=true;
  s.players[4].rest=true;
  return {s,a,b,c,d,e,f,late:s.players[6].id,t};
}
const view={sort:'few',mode:'total',player:'',order:'first'};

test('a player met in both roles counts once; absent players enter after arrival and departed players retain their stats',()=>{
  const {s,a,d,f,late}=sample();
  const before=structuredClone(s);
  const rows=playerStats(s), me=rows.find(p=>p.id===a);
  assert.deepEqual([me.games,me.met,me.partners,me.opponents],[2,4,2,4]);
  assert.equal(rows.length,6);
  assert.equal(rows[0].id,f);
  assert.equal(rows.find(p=>p.id===d).games,1);
  assert.equal(rows.reduce((n,p)=>n+p.games,0),8);
  assert.equal(playerStats(s,'many')[0].games,2);
  assert.equal(playerStats(s,'name')[0].name,'도윤');
  assert.match(contactOverview(s,a),/4 \/ 5명/);
  assert.doesNotMatch(recordSections(s,view),/미도착/);
  assert.deepEqual(s,before);
  arrive(s,s.players.find(p=>p.id===late));
  assert.equal(playerStats(s).find(p=>p.id===late).games,0);
  assert.match(contactOverview(s,a),/4 \/ 6명/);
});

test('matrix is symmetric, with separate partner and opponent counts and a blank diagonal',()=>{
  const {s,a,b,f}=sample();
  for(const [mode,label,n] of [['total','전체',2],['partner','파트너',1],['opponent','상대',1]]){
    const html=matrixTable(s,mode);
    assert.equal((html.match(/class="matrix-self"/g)||[]).length,6);
    assert.equal((html.match(/data-action="record-pair"/g)||[]).length,30);
    assert.ok(html.includes(`은미 · 민준, ${label} ${n}회`));
    assert.ok(html.includes(`민준 · 은미, ${label} ${n}회`));
    assert.ok(html.includes(`은미 · 지우, ${label} 0회`));
  }
  assert.match(pairDetail(s,a,b),/파트너 1회 · 상대 1회/);
  assert.match(pairDetail(s,a,f),/아직 함께 뛴/);
  assert.equal(pairDetail(s,a,a),'');
});

test('history is ordered by actual start, filters by player, and shows Korean time, duration and historical court name',()=>{
  const {s,d}=sample();
  assert.deepEqual(orderedGames(s).map(m=>m.id),['1','2']);
  assert.deepEqual(orderedGames(s,'latest').map(m=>m.id),['2','1']);
  const log=timeline(s,'first',d);
  assert.equal(log.count,1);
  assert.match(log.html,/코트 1.*19:00 – 19:17.*17분/);
  assert.match(log.html,/은미 · 민준.*VS.*서연 · 도윤/);
  assert.doesNotMatch(log.html,/코트 2/);
  s.matches[0].start=Date.parse('2026-12-30T23:53:00+09:00');
  s.matches[0].end=s.matches[0].start+15*60000;
  assert.match(timeline(s,'first').html,/23:53.*00:08.*15분/);
});

test('editing, voiding and restoring a past result update all views without touching active games or queued fixtures',()=>{
  const {s,a,b,c,d,f,late}=sample();
  const live=structuredClone(s.matches[2]), queue=structuredClone(s.fixtures);
  assert.throws(()=>correctResult(s,'3',[[a,b],[c,d]]));
  assert.throws(()=>correctResult(s,'1',[[a,b],[c,late]]));
  assert.throws(()=>correctResult(s,'1',[[a,b],[c,b]]));
  correctResult(s,'1',[[a,f],[c,d]]);
  assert.equal(counts(s).get(f),1);
  assert.match(matrixTable(s),/은미 · 지우, 전체 1회/);
  assert.match(timeline(s,'first',f).html,/은미 · 지우/);
  setResultVoided(s,'1',true);
  assert.equal(timeline(s,'first',f).count,0);
  assert.match(timeline(s,'first',f).html,/취소한 기록 1경기/);
  assert.match(matrixTable(s),/은미 · 지우, 전체 0회/);
  assert.equal(playerStats(s).find(p=>p.id===f).games,0);
  assert.throws(()=>setResultVoided(s,'3',true));
  assert.throws(()=>setResultVoided(s,'1',true));
  setResultVoided(s,'1',false);
  assert.equal(timeline(s,'first',f).count,1);
  assert.deepEqual(s.matches[2],live);
  assert.deepEqual(s.fixtures,queue);
});

test('overlapping games cannot share a player through correction or restoration',()=>{
  const {s,a,b,c,d,t}=sample();
  setResultVoided(s,'1',true);
  s.matches[0].start=t+60000;
  assert.throws(()=>setResultVoided(s,'1',false),/같은 시간/);
  assert.equal(s.matches[1].status,'void');
  s.matches[2].start=t+120000;
  assert.throws(()=>correctResult(s,'2',[[a,c],[b,d]]),/같은 시간/);
});

test('zero players, zero games and arbitrary names do not break the report',()=>{
  const s=session('신규',1,'2026-12-30');
  assert.match(recordSections(s,view),/아직 완료된 경기가 없어요/);
  addPlayers(s,['<은미>']);
  assert.doesNotMatch(playerTable(s),/NaN|Infinity|<은미>/);
  const {s:active}=sample();
  active.players[0].name='<선수>';
  active.matches[0].courtName='"<체육관>"';
  const page=recordSections(active,view);
  assert.doesNotMatch(page,/<선수>|<체육관>/);
  assert.match(page,/&lt;선수&gt;/);
  assert.match(page,/&lt;체육관&gt;/);
});
