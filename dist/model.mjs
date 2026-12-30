import {modeOf, schedule} from './matching.mjs';
export const grades = ['미지정', '초심', 'D', 'C', 'B', 'A', 'S'];
export const gradeLabel = g => g==='미지정'?'급수 미지정':g==='초심'?'초심':g+'조';
const uid = () => crypto.randomUUID();
export const players = s => s.players.filter(p => !p.left);
export const live = s => s.matches.filter(m => m.status === 'live');
export const done = s => s.matches.filter(m => m.status === 'done');
export const ids = m => m.teams.flat();
export function counts(s) {
  const map = new Map();
  for (const m of done(s)) for (const id of ids(m)) map.set(id, (map.get(id) || 0) + 1);
  return map;
}
export function waiting(s) {
  const busy = new Set(live(s).flatMap(ids));
  const totals = counts(s);
  return players(s).filter(p => !p.rest && !busy.has(p.id)).sort((a,b) =>
    (totals.get(a.id) || 0) - (totals.get(b.id) || 0) || a.since - b.since);
}
export const freeCourts = s => s.courts.filter(c => !live(s).some(m => m.court === c.id));
export function addPlayers(s, names, grade = '미지정') {
  const unique = new Set(players(s).map(p => p.name));
  const clean = names.map(n => n.trim()).filter(Boolean);
  if (!clean.length) throw Error('이름을 한 명 이상 입력해 주세요.');
  for (const n of clean) {
    if(n.length > 20) throw Error('이름은 20자까지 입력할 수 있어요.');
    if(unique.has(n)) throw Error(n + ' 님의 이름이 겹쳐요. 동명이인은 별칭을 붙여 주세요.');
    unique.add(n);
  }
  if(s.capacity && players(s).length+clean.length>s.capacity) throw Error('모임 정원은 '+s.capacity+'명이에요. 현재 '+players(s).length+'명이 등록되어 있어요.');
  for (const name of clean) s.players.push({id:uid(), name, grade, since:++s.tick, rest:false, left:false});
}
export function session(name, courtCount, date, demo = false) {
  return {id:uid(), name, date, demo, tick:0, players:[], matches:[], courts:Array.from({length:courtCount},(_,i)=>({id:uid(),name:'코트 '+(i+1)}))};
}
export function propose(s, courtId) {
  const courts = freeCourts(s).filter(c => !courtId || c.id === courtId);
  const ready = waiting(s);
  const n = Math.min(courts.length, Math.floor(ready.length / 4));
  if (!n) throw Error(courts.length ? '대기 중인 참가자가 4명 필요해요.' : '지금 배정할 빈 코트가 없어요.');
  const totals = counts(s);
  const queue = ready.map(p => ({id:p.id, games:totals.get(p.id) || 0, level:grades.indexOf(p.grade) || 3}));
  return schedule(queue,n,s.matches,modeOf(s)).map((teams,i) => ({teams, court:courts[i].id}));
}
function validateTeams(s, teams) {
  const eligible = new Set(players(s).filter(p => !p.rest).map(p => p.id));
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
    list[index]=fixture;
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

export const rotationEligible = s => s.courts.length>0 && players(s).filter(p=>!p.rest).length>=4;

function rotationPlan(s, returned=[]) {
  if(!rotationEligible(s)) throw Error('복식 대진을 만들려면 코트와 출전 가능한 참가자 네 명이 필요해요.');
  const pool=new Map(waiting(s).map(p=>[p.id,p]));
  let slots=freeCourts(s).length;
  // Reserve saved, playable fixtures first, just as the board fills a free court.
  for(const m of fixtures(s)){
    if(!slots) break;
    if(ids(m).every(id=>pool.has(id))){
      for(const id of ids(m))pool.delete(id);
      slots--;
    }
  }
  slots=Math.min(slots,Math.floor(pool.size/4));
  if(!slots)return {plan:[],bench:[]};
  const totals=counts(s);
  const lastRest=new Map(), rests=new Map();
  s.matches.forEach((m,i)=>{
    // Earlier sessions stored a single resting player's ID.
    const sitters=Array.isArray(m.rotationBench)?m.rotationBench:m.rotationBench?[m.rotationBench]:[];
    for(const id of sitters){
      lastRest.set(id,i);
      rests.set(id,(rests.get(id)||0)+1);
    }
  });
  const justPlayed=new Set(returned);
  const ranked=[...pool.keys()].sort((a,b)=>
    Number(justPlayed.has(b))-Number(justPlayed.has(a)) ||
    (rests.get(a)||0)-(rests.get(b)||0) ||
    (totals.get(b)||0)-(totals.get(a)||0) ||
    (lastRest.get(a)??-1)-(lastRest.get(b)??-1) ||
    pool.get(b).since-pool.get(a).since);
  const bench=ranked.slice(0,pool.size-slots*4);
  for(const id of bench)pool.delete(id);
  const queue=[...pool.values()].map(p=>({id:p.id,games:totals.get(p.id)||0,level:grades.indexOf(p.grade)||3}));
  const plan=schedule(queue,slots,s.matches,'partner').map(teams=>({teams}));
  return {plan,bench};
}

export function automaticPlan(s) {
  if(modeOf(s)!=='rotation')return {plan:[{teams:autoFixture(s)}],bench:[]};
  const current=rotationPlan(s);
  if(current.plan.length)return current;

  // Model queued starts and court releases on a copy; actual starts still use live availability.
  const projected=structuredClone(s);
  const eligible=new Set(players(projected).filter(p=>!p.rest).map(p=>p.id));
  projected.fixtures=fixtures(projected).filter(m=>ids(m).every(id=>eligible.has(id)));
  let returned=[];
  while(true){
    const court=freeCourts(projected)[0];
    const next=court && readyFixtures(projected)[0];
    if(next){
      startFixture(projected,next.id,court.id);
      continue;
    }
    if(!fixtures(projected).length){
      const future=rotationPlan(projected,returned);
      if(future.plan.length)return {...future,projected:true};
    }
    // Before a result is known, assume the earliest started game releases its players first.
    const oldest=live(projected)[0];
    if(!oldest)throw Error('다음 대진을 만들 수 있는 참가자가 부족해요.');
    returned=ids(oldest);
    finish(projected,oldest.id);
  }
}

export function finishAndQueue(s,id) {
  const match=live(s).find(m=>m.id===id);
  finish(s,id);
  if(modeOf(s)!=='rotation' || !rotationEligible(s))return 0;
  const {plan}=rotationPlan(s,ids(match));
  for(const m of plan)saveFixture(s,m.teams);
  return plan.length;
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
  m.status='done'; m.end=Date.now();
  const since=++s.tick;
  for(const p of s.players) if(ids(m).includes(p.id)) p.since=since;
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
