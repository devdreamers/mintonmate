import {modeOf, schedule} from './matching.mjs';
export const grades = ['미지정', '초심', 'D', 'C', 'B', 'A', 'S'];
export const gradeLabel = g => g==='미지정'?'급수 미지정':g==='초심'?'초심':g+'조';
const uid = () => crypto.randomUUID();
export const players = s => s.players.filter(p => !p.left);
export const eligiblePlayers = s => players(s).filter(p=>!p.rest && !p.expected);
export const live = s => s.matches.filter(m => m.status === 'live');
export const done = s => s.matches.filter(m => m.status === 'done');
export const recordPlayers = s => s.players.filter(p => !p.expected);
export const ids = m => m.teams.flat();
export function counts(s) {
  const map = new Map();
  for (const m of done(s)) for (const id of ids(m)) map.set(id, (map.get(id) || 0) + 1);
  return map;
}
export function waiting(s) {
  const busy = new Set(live(s).flatMap(ids));
  const totals = counts(s);
  const rotating=modeOf(s)==='rotation';
  return eligiblePlayers(s).filter(p => !busy.has(p.id)).sort((a,b) =>
    (rotating && a.since-b.since) || (totals.get(a.id) || 0) - (totals.get(b.id) || 0) || a.since-b.since);
}
export const freeCourts = s => s.courts.filter(c => !live(s).some(m => m.court === c.id));
// Keep waiting order monotonic across saved sessions and simultaneous arrivals.
export function waitStart(s) {
  s.tick=Math.max(s.tick+1,Date.now()*1000);
  return s.tick;
}
export function arrive(s,p) {
  if(!p || p.left || !p.expected)return;
  p.expected=false;
  p.since=waitStart(s);
}
export function addPlayers(s, names, grade = '미지정', {expected=false}={}) {
  const unique = new Set(players(s).map(p => p.name));
  const clean = names.map(n => n.trim()).filter(Boolean);
  if (!clean.length) throw Error('이름을 한 명 이상 입력해 주세요.');
  for (const n of clean) {
    if(n.length > 20) throw Error('이름은 20자까지 입력할 수 있어요.');
    if(unique.has(n)) throw Error(n + ' 님의 이름이 겹쳐요. 동명이인은 별칭을 붙여 주세요.');
    unique.add(n);
  }
  if(s.capacity && players(s).length+clean.length>s.capacity) throw Error('모임 정원은 '+s.capacity+'명이에요. 현재 '+players(s).length+'명이 등록되어 있어요.');
  for (const name of clean) s.players.push({id:uid(), name, grade, expected, since:expected?null:waitStart(s), rest:false, left:false});
}
export function session(name, courtCount, date, demo = false) {
  return {id:uid(), name, date, demo, tick:0, players:[], matches:[], courts:Array.from({length:courtCount},(_,i)=>({id:uid(),name:'코트 '+(i+1)}))};
}
export function propose(s, courtId) {
  const courts = freeCourts(s).filter(c => !courtId || c.id === courtId);
  const ready = waiting(s);
  const n = Math.min(courts.length, Math.floor(ready.length / 4));
  if (!n) throw Error(courts.length ? '대기 중인 참가자가 4명 필요해요.' : '지금 배정할 빈 코트가 없어요.');
  if(modeOf(s)==='rotation')return rotationPlan(s,n).map((m,i)=>({teams:m.teams,court:courts[i].id}));
  const totals = counts(s);
  const queue = ready.map(p => ({id:p.id, games:totals.get(p.id) || 0, level:grades.indexOf(p.grade) || 3}));
  return schedule(queue,n,s.matches,modeOf(s)).map((teams,i) => ({teams, court:courts[i].id}));
}
function validateTeams(s, teams) {
  const eligible = new Set(eligiblePlayers(s).map(p => p.id));
  if (teams.length !== 2 || teams.some(t => t.length !== 2) ||
      !teams.flat().every(id => eligible.delete(id))) throw Error('출전 가능한 서로 다른 네 명을 선택해 주세요.');

}
// Older sessions could store one explicitly edited fixture.
export const fixtures = s => s.fixtures ?? (s.nextTeams ? [{id:'legacy',teams:s.nextTeams}] : []);

export function saveFixture(s, teams, id) {
  validateTeams(s, teams);
  const list=fixtures(s).slice();
  const fixture={id:id || uid(), teams:teams.map(team=>team.slice())};
  if(id){
    const index=list.findIndex(m=>m.id===id);
    if(index<0) throw Error('이미 배정된 대진이에요.');
    list[index]={...list[index],teams:fixture.teams};
  }else list.push(fixture);
  s.fixtures=list;
  delete s.nextTeams;
}

export function dropFixture(s,id) {
  const list=fixtures(s);
  const index=list.findIndex(m=>m.id===id);
  if(index<0)throw Error('이미 목록에서 빠진 대진이에요.');
  s.fixtures=list.filter(m=>m.id!==id);
  delete s.nextTeams;
}

export function clearFixtures(s) {
  s.fixtures=[];
  delete s.nextTeams;
  delete s.lastRotationRound;
}

export const rotationEligible = s => s.courts.length>0 && eligiblePlayers(s).length>=4;

// A saved quartet can take this court if nobody outside it has waited longer
// than its newest member. Players released by one match have the same timestamp.
export function priorityFixture(s,pool=waiting(s)) {
  if(pool.length<4)return;
  const cutoff=pool[3].since;
  const allowed=new Set(pool.filter(p=>p.since<=cutoff).map(p=>p.id));
  const required=pool.filter(p=>p.since<cutoff).map(p=>p.id);
  return fixtures(s).find(m=>{
    const four=ids(m);
    return four.every(id=>allowed.has(id)) && required.every(id=>four.includes(id));
  });
}

function rotationPlan(s,slots=freeCourts(s).length) {
  const totals=counts(s), rests=new Map();
  for(const m of s.matches){
    if(m.status==='void')continue;
    // Earlier sessions recorded a single sitter instead of an array.
    const bench=Array.isArray(m.rotationBench)?m.rotationBench:[m.rotationBench];
    for(const id of bench)if(id)rests.set(id,(rests.get(id)||0)+1);
  }
  const rank=(a,b)=>a.since-b.since || (rests.get(b.id)||0)-(rests.get(a.id)||0) ||
    (totals.get(a.id)||0)-(totals.get(b.id)||0);
  let pool=waiting(s).sort(rank);
  const plan=[];
  while(plan.length<slots && pool.length>=4){
    let game=priorityFixture(s,pool);
    if(!game){
      const cutoff=pool[3];
      // The matcher must include everyone ahead of the cutoff. Among ties
      // at the cutoff it can optimize partners and opponents.
      const candidates=pool.filter(p=>rank(p,cutoff)<=0).map(p=>({
        id:p.id, games:rank(p,cutoff)<0?0:1, level:grades.indexOf(p.grade)||3
      }));
      game={teams:schedule(candidates,1,s.matches,'partner')[0]};
    }
    plan.push(game);
    const chosen=new Set(ids(game));
    pool=pool.filter(p=>!chosen.has(p.id));
  }
  return plan;
}

export const rotationRoundChoices=[1,3,5,9];

export function rotationRoundCount(s){
  if(rotationRoundChoices.includes(s.rotationRounds))return s.rotationRounds;
  return s.courts.length===2 && eligiblePlayers(s).length===9 ? 9 : 3;
}

function projectQueuedFixtures(s){
  const sim=structuredClone(s);
  const eligible=new Set(eligiblePlayers(sim).map(p=>p.id));
  sim.fixtures=fixtures(sim).filter(m=>ids(m).every(id=>eligible.has(id)));
  while(sim.fixtures.length){
    const court=freeCourts(sim)[0];
    const next=court && readyFixtures(sim)[0];
    if(next)startFixture(sim,next.id,court.id);
    else finish(sim,live(sim)[0].id);
  }
  return sim;
}

export function queueRotationRounds(s,roundCount=rotationRoundCount(s)){
  if(!rotationEligible(s))throw Error('코트와 출전 가능한 참가자 네 명이 필요해요.');
  if(!rotationRoundChoices.includes(roundCount))throw Error('생성할 회차를 선택해 주세요.');
  const sim=projectQueuedFixtures(s);
  const additions=[];
  const firstRound=(s.lastRotationRound||0)+1;
  for(let round=firstRound;round<firstRound+roundCount;round++){
    // Refill vacant courts first. If play is underway, project the oldest starts
    // finishing first. Hold this round's new players apart until all courts are filled.
    const carrying=live(sim);
    let game=0;
    for(let i=0;i<=carrying.length;i++){
      const plan=rotationPlan(sim);
      if(plan.length){
        const courts=freeCourts(sim);
        startPlan(sim,plan.map((m,i)=>({...m,court:courts[i].id})));
        for(const m of plan)additions.push({id:uid(),teams:m.teams,round,game:++game});
      }
      if(i<carrying.length){
        finish(sim,carrying[i].id);
      }
    }
    // A projected round has no observed finish order.
    finishMatches(sim,live(sim));
  }
  s.fixtures=[...fixtures(s),...additions];
  s.lastRotationRound=firstRound+roundCount-1;
  delete s.nextTeams;
  return additions.length;
}

export function finishAndQueue(s,id) {
  finish(s,id);
  if(modeOf(s)!=='rotation' || !rotationEligible(s))return 0;
  const additions=rotationPlan(s).filter(m=>!m.id).map(m=>({id:uid(),teams:m.teams}));
  if(additions.length){
    s.fixtures=[...additions,...fixtures(s)];
    delete s.nextTeams;
  }
  return additions.length;
}

export function autoFixture(s) {
  // Project live and already planned games into the scheduler's history only.
  const projected=structuredClone(s);
  for(const match of live(projected)) finish(projected,match.id);
  for(const m of fixtures(s)){
    projected.matches.push({teams:m.teams,status:'done'});
    const since=++projected.tick;
    for(const p of projected.players) if(ids(m).includes(p.id)) p.since=since;
  }
  projected.courts=[{id:'planned'}];
  return propose(projected)[0].teams;
}

export function readyFixtures(s) {
  const available=new Set(waiting(s).map(p=>p.id));
  return fixtures(s).filter(m=>ids(m).every(id=>available.has(id)));
}

export function startFixture(s,id,court=freeCourts(s)[0]?.id) {
  const list=fixtures(s), fixture=list.find(m=>m.id===id);
  if(!fixture) throw Error('이미 배정된 대진이에요.');
  startPlan(s,[{teams:fixture.teams,court}]);
  s.fixtures=list.filter(m=>m.id!==id);
  delete s.nextTeams;
}

export function fillNextCourt(s,court) {
  if(modeOf(s)!=='rotation')return startFixture(s,readyFixtures(s)[0]?.id,court);
  if(!fixtures(s).length)throw Error('먼저 대진을 만들어 주세요.');
  const [next]=rotationPlan(s,1);
  if(!next)throw Error('대기 중인 참가자가 4명 필요해요.');
  if(next.id)return startFixture(s,next.id,court);
  return startPlan(s,[{teams:next.teams,court}]);
}

export function startPlan(s, plan) {
  const available = new Set(waiting(s).map(p => p.id));
  const courts = new Map(freeCourts(s).map(c => [c.id,c]));
  const start = Date.now();
  const matches = plan.map(({court,teams}) => {
    const target = courts.get(court);
    if (!target || teams.length !== 2 || teams.some(t => t.length !== 2) ||
        !teams.flat().every(id => available.delete(id))) throw Error('대기 명단이 바뀌었어요. 대진을 다시 짜 주세요.');
    courts.delete(court);
    return {id:uid(), court, courtName:target.name, teams, status:'live', start};
  });
  s.matches.push(...matches);
  if(matches.length && modeOf(s)==='rotation' && rotationEligible(s)){
    const idle=waiting(s);
    if(idle.length && (!freeCourts(s).length || idle.length<4))matches.at(-1).rotationBench=idle.map(p=>p.id);
  }
  return matches.length;
}
export function assign(s,courtId) {
  return startPlan(s,propose(s,courtId));
}
export function editMatch(s, id, teams) {
  const m=live(s).find(m=>m.id===id);
  if(!m)throw Error('이미 종료된 경기예요.');
  const eligible=new Set([...ids(m),...waiting(s).map(p=>p.id)]);
  if(teams.length!==2 || teams.some(t=>t.length!==2) || !teams.flat().every(id=>eligible.delete(id)))
    throw Error('현재 출전 선수와 대기자 중 서로 다른 네 명을 선택해 주세요.');
  m.teams=teams.map(t=>t.slice());
}
export function finish(s,id) {
  const m=live(s).find(m=>m.id===id);
  if(!m) throw Error('이미 처리된 경기예요.');
  finishMatches(s,[m]);
}

function checkRecordOverlap(s,match,teams){
  const selected=new Set(teams.flat());
  const conflict=s.matches.some(m=>m!==match && m.start<match.end &&
    (m.status==='live' || (m.status==='done' && match.start<m.end)) &&
    ids(m).some(pid=>selected.has(pid)));
  if(conflict)throw Error('같은 시간에 다른 코트에서 경기한 참가자가 있어요.');
}

// Corrections affect the past result only. They never move anyone on or off a court.
export function correctResult(s,id,teams) {
  const match=done(s).find(m=>m.id===id);
  if(!match)throw Error('수정할 경기 기록을 찾을 수 없어요.');
  const roster=new Set(recordPlayers(s).map(p=>p.id));
  if(teams.length!==2 || teams.some(t=>t.length!==2) || !teams.flat().every(pid=>roster.delete(pid)))
    throw Error('서로 다른 참가자 네 명을 선택해 주세요.');
  checkRecordOverlap(s,match,teams);
  match.teams=teams.map(team=>team.slice());
}

export function setResultVoided(s,id,voided) {
  const match=s.matches.find(m=>m.id===id && m.status===(voided?'done':'void'));
  if(!match)throw Error('변경할 경기 기록을 찾을 수 없어요.');
  if(!voided)checkRecordOverlap(s,match,match.teams);
  match.status=voided?'void':'done';
}
function finishMatches(s,matches) {
  if(!matches.length)return;
  const end=Date.now(), since=waitStart(s);
  for(const m of matches){m.status='done';m.end=end}
  const returning=new Set(matches.flatMap(ids));
  for(const p of s.players)if(returning.has(p.id))p.since=since;
}
export function today() {
  return new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
}
export function example() {
  const s=session('수요 민턴 모임',2,today(),true);
  const names=['지우','민준','서연','도윤','하은','지호','유진','시우','다은','현우','수빈','준서'];
  names.forEach((n,i)=>addPlayers(s,[n],['C','D','B','C'][i%4]));
  assign(s);
  return s;
}
