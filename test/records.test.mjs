import test from 'node:test';
import assert from 'node:assert/strict';
import {session, addPlayers, arrive, correctResult, setResultVoided, counts, today} from '../dist/model.mjs';
import {contactOverview} from '../dist/encounters-ui.mjs';
import {playerStats, playerTable, sessionSummary, orderedGames, timeline, recordSections, sessionReport, reportText, reportPreview, gameList} from '../dist/records.mjs';
import {drawReport} from '../dist/report.mjs';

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

test('the shared report includes original names and unique meetings from finished games only',()=>{
  const {s}=sample();
  s.players[1].name='김민준 (게스트)🏸';
  const before=structuredClone(s);
  const r=sessionReport(s), text=reportText(r);
  assert.equal(r.title,'중간 리포트');
  assert.equal(r.period,'19:00 – 19:35');
  assert.deepEqual([r.pairs,r.possible],[9,15]);
  assert.match(text,/한 사람당 평균 3명/);
  assert.match(text,/총 경기 2경기 · 참가자 6명/);
  assert.match(text,/인당 평균 1.3경기 · 최대 편차 2경기/);
  assert.match(text,/0경기 \(1명\)  지우/);
  assert.match(text,/1경기 \(2명\)  도윤 · 지원/);
  assert.ok(text.includes('김민준 (게스트)🏸'));
  assert.doesNotMatch(text,/미도착/);
  assert.deepEqual(s,before);
});

test('the report lists each court and matchup on one line in start order and retains full times',()=>{
  const {s}=sample();
  s.matches[1].courtName='구산중 1코트';
  s.players[0].name='은미 (게스트) 🏸';
  const r=sessionReport(s);
  assert.deepEqual(r.matches.map(m=>m.id),['1','2']);
  assert.deepEqual(r.matches[0],{
    id:'1',court:'구산중 1코트',startLabel:'19:00',time:'19:00 – 19:17',duration:'17분',
    teams:[['은미 (게스트) 🏸','민준'],['서연','도윤']]
  });
  assert.deepEqual(reportText(r).split('시간순 경기 기록')[1].split('\n'),[
    ' · 2경기',
    '19:00  구산중 1코트  은미 (게스트) 🏸·민준 vs 서연·도윤',
    '19:20  코트 2  은미 (게스트) 🏸·서연 vs 민준·지원'
  ]);
});

test('report and history show identical compact matchups with actions only in history',()=>{
  const {s}=sample();
  s.players[2].name='<손님> 🏸';
  s.matches[0].courtName='강당 & 특별 코트';
  const preview=gameList(sessionReport(s).matches);
  const rows=html=>[...html.matchAll(/<li>(.*?)<\/li>/gs)].map(m=>m[1]
    .replace(/<button.*?<\/button>/g,'').replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim());
  assert.deepEqual(rows(preview),rows(timeline(s).html));
  assert.equal(rows(preview).length,2);
  assert.equal(rows(preview)[0],'19:00 코트 1 은미· 민준 vs &lt;손님&gt; 🏸· 도윤');
  assert.doesNotMatch(preview,/A팀|B팀|result-names/);
  assert.equal(preview.match(/class="result-side"/g).length,4);
  assert.equal(preview.match(/&lt;손님&gt; 🏸/g).length,2);
  assert.match(preview,/강당 &amp; 특별 코트/);
  assert.doesNotMatch(preview,/<button|<손님>|data-action/);
  setResultVoided(s,'1',true);
  const {html}=timeline(s);
  assert.match(html,/data-action="edit-record" data-id="2"/);
  assert.match(html,/data-action="restore-record" data-id="1"/);
  assert.doesNotMatch(gameList(sessionReport(s).matches),/코트 1/);
});

test('court finishes can cross, and undated records come last with no invented times',()=>{
  const {s,t}=sample();
  s.matches[1].end=t+45*60000;
  const missing={...s.matches[0],id:'old',start:undefined,end:undefined};
  s.matches.unshift(missing);
  let r=sessionReport(s);
  assert.deepEqual(r.matches.map(m=>m.id),['1','2','old']);
  assert.equal(r.matches[0].duration,'45분');
  assert.equal(r.matches[2].time,'시간 미기록');
  assert.doesNotMatch(reportText(r),/undefined|NaN|시간 미기록 \(\)/);
  s.matches[1].start=Date.parse('2026-12-30T23:59:40+09:00');
  s.matches[1].end=s.matches[1].start+30000;
  r=sessionReport(s);
  assert.match(r.matches[1].time,/23:59 – .+00:00/);
  assert.equal(r.matches[1].duration,'1분 미만');
});

test('correction, cancellation and restoration refresh the final report and preserve queued games',()=>{
  const {s,a,c,d,f}=sample();
  s.matches=s.matches.filter(m=>m.status!=='live');
  const queue=structuredClone(s.fixtures);
  correctResult(s,'1',[[a,f],[c,d]]);
  const r=sessionReport(s);
  assert.equal(r.title,'모임 종료 리포트');
  assert.deepEqual(r.matches[0].teams,[['은미','지우'],['서연','도윤']]);
  assert.equal(r.pairs,11);
  assert.ok(r.groups.find(g=>g.games===1).names.includes('지우'));
  setResultVoided(s,'1',true);
  assert.equal(sessionReport(s).pairs,6);
  assert.deepEqual(sessionReport(s).matches.map(m=>m.id),['2']);
  assert.equal(sessionReport(s).period,'19:20 – 19:35');
  setResultVoided(s,'2',true);
  assert.equal(sessionReport(s),null);
  setResultVoided(s,'1',false);
  setResultVoided(s,'2',false);
  assert.deepEqual(sessionReport(s),r);
  assert.deepEqual(s.fixtures,queue);
});

test('report uses the last court finish, including midnight, and omits incomplete time ranges',()=>{
  const {s}=sample();
  s.matches[1].end=Date.parse('2026-12-31T00:16:00+09:00');
  assert.match(sessionReport(s).period,/19:00 – .+00:16/);
  delete s.matches[0].start;
  assert.equal(sessionReport(s).period,'');
  assert.equal(sessionReport(session('빈 모임',2,today())),null);
});

test('the preview renders both sections as live text, including escaped names and court labels',()=>{
  const {s}=sample();
  s.name='<모임>';
  s.players[0].name='은미 & <게스트>';
  s.matches[0].courtName='<강당>';
  const html=reportPreview(sessionReport(s));
  assert.match(html,/&lt;모임&gt;/);
  assert.match(html,/&lt;강당&gt;/);
  assert.match(html,/<h3>참가자별 경기 수<\/h3>.*은미 &amp; &lt;게스트&gt;.*<h3>시간순 경기 기록 .*은미 &amp; &lt;게스트&gt;/s);
  assert.doesNotMatch(html,/<img|<button|<게스트>|<모임>|<강당>/);
});

test('a large PNG includes every name in full and grows vertically to fit the roster',()=>{
  const {s}=sample();
  s.name='수요일친목배드민턴번개모임'.repeat(2);
  addPlayers(s,['우리모임제일긴이름을그대로공유할래요','<게스트>',...Array.from({length:36},(_,i)=>'참가자'+(100+i))]);
  const drawn=[];
  const ctx={
    measureText:text=>({width:[...text].reduce((n,c)=>n+(/[가-힣]/.test(c)?16:8),0)}),
    fillText(value,x,y,size){drawn.push({value,x,y,size,font:this.font})},
    scale(x,y){this.scaleY=y},
    createLinearGradient:()=>({addColorStop(){}}),
    beginPath(){},roundRect(){},fill(){}
  };
  const canvas={getContext:()=>ctx};
  drawReport(canvas,sessionReport(s));
  assert.equal(canvas.width,1080);
  const lines=drawn.filter(d=>d.x===99);
  assert.ok(lines.length>10);
  for(const p of s.players.filter(p=>!p.expected)){
    assert.ok(lines.some(d=>d.value.includes(p.name)),p.name);
  }
  assert.ok(lines.every(d=>d.size<=259 && (d.y+12)*ctx.scaleY<canvas.height));
  assert.ok(!lines.some(d=>d.value.includes('미도착')));
  assert.deepEqual(drawn.filter(d=>d.value.startsWith('코트 ')).map(d=>d.value),['코트 1','코트 2']);
  const first=drawn.find(d=>d.value==='19:00');
  const headings=drawn.filter(d=>['함께 뛴 조합','참가자별 경기 수','시간순 경기 기록'].includes(d.value));
  assert.equal(headings.length,3);
  assert.ok(headings.every(d=>d.font===headings[0].font));
  assert.ok(lines.every(d=>d.font===first.font));
  assert.ok(drawn.filter(d=>d.y>=first.y).every(d=>d.font===first.font));
  assert.ok(drawn.filter(d=>d.y>=first.y).every(d=>d.font.startsWith('400 ')));
  assert.deepEqual(drawn.filter(d=>d.y===first.y).sort((a,b)=>a.x-b.x).map(d=>d.value),
    ['19:00','코트 1','은미·민준','vs','서연·도윤']);
  assert.equal(drawn.find(d=>d.value==='19:20').y-first.y,42);
  assert.equal(drawn.filter(d=>d.value==='vs').length,2);
  s.matches=Array.from({length:48},(_,i)=>({...s.matches[0],id:String(i),courtName:'아주 긴 이름을 가진 체육관 코트 '+i}));
  s.players[0].name='이름이아주긴참가자도모두표시해야해요';
  drawn.length=0;
  const position=drawReport(canvas,sessionReport(s));
  assert.ok(position>0 && position<1);
  assert.ok(canvas.height<=8192);
  const log=drawn.slice(drawn.findIndex(d=>d.value==='시간순 경기 기록'));
  assert.equal(log.filter(d=>d.value==='vs').length,48);
  assert.equal(log.filter(d=>d.value.startsWith('아주 긴 이름')).length,48);
  const teamX=log.find(d=>d.value==='서연').x;
  const firstTeam=log.filter(d=>d.x===teamX).map(d=>d.value).join('');
  assert.equal(firstTeam,(s.players[0].name+'서연').repeat(48));
  assert.ok(drawn.every(d=>d.size>0 && (d.y+10)*ctx.scaleY<canvas.height));
});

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

test('only three sections are shown and filtering the log keeps the summary at session scope',()=>{
  const {s,d}=sample();
  s.date=today();
  const page=recordSections(s,{...view,player:d});
  assert.deepEqual([...page.matchAll(/<h2>([^<]+)/g)].map(m=>m[1].trim()),
    ['오늘의 경기 요약','참가자별 경기 기록','시간순 경기 내역']);
  assert.doesNotMatch(page,/매트릭스|matrix-mode|record-pair/);
  assert.match(page,/총 경기<\/dt>\s*<dd>2<small>경기/);
  assert.match(page,/record-count">1경기/);
  s.date='2001-12-13';
  assert.match(recordSections(s,view),/모임 경기 요약/);
});

test('summary uses arrived players, including those with zero games and those gone home',()=>{
  const {s,late}=sample();
  assert.deepEqual(sessionSummary(s),{games:2,participants:6,average:1.3,min:0,max:2,gap:2});
  arrive(s,s.players.find(p=>p.id===late));
  assert.deepEqual(sessionSummary(s),{games:2,participants:7,average:1.1,min:0,max:2,gap:2});
  assert.deepEqual(sessionSummary(session('빈 모임',1,today())),{games:0,participants:0,average:0,min:0,max:0,gap:0});
});

test('18 doubles games with 9 players, one with 7 and one with 9, average 8 with a two-game gap',()=>{
  const s=session('친목',2,today());
  addPlayers(s,Array.from({length:9},(_,i)=>'선수'+i));
  for(let i=0;i<18;i++){
    const [a,b,c,d]=[0,1,2,3].map(j=>s.players[(i+j)%9].id);
    s.matches.push({id:String(i),teams:[[a,b],[c,d]],status:'done'});
  }
  assert.equal(sessionSummary(s).gap,0);
  s.matches[0].teams[0][0]=s.players[4].id;
  assert.deepEqual(sessionSummary(s),{games:18,participants:9,average:8,min:7,max:9,gap:2});
});

test('history is ordered by actual start, filters by player, and shows Korean time, duration and historical court name',()=>{
  const {s,d}=sample();
  assert.deepEqual(orderedGames(s).map(m=>m.id),['1','2']);
  assert.deepEqual(orderedGames(s,'latest').map(m=>m.id),['2','1']);
  const log=timeline(s,'first',d);
  assert.equal(log.count,1);
  assert.match(log.html,/19:00 – 19:17.*17분.*19:00.*코트 1/);
  assert.match(log.html,/은미.*민준.*vs.*서연.*도윤/s);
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
  assert.equal(playerStats(s).find(p=>p.id===f).met,3);
  assert.match(timeline(s,'first',f).html,/은미.*지우.*vs/s);
  setResultVoided(s,'1',true);
  assert.equal(timeline(s,'first',f).count,0);
  assert.match(timeline(s,'first',f).html,/취소한 기록 1경기/);
  assert.deepEqual(sessionSummary(s),{games:1,participants:6,average:0.7,min:0,max:1,gap:1});
  assert.equal(playerStats(s).find(p=>p.id===f).games,0);
  assert.throws(()=>setResultVoided(s,'3',true));
  assert.throws(()=>setResultVoided(s,'1',true));
  setResultVoided(s,'1',false);
  assert.deepEqual(sessionSummary(s),{games:2,participants:6,average:1.3,min:1,max:2,gap:1});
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
