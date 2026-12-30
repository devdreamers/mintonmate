import {grades,players,live,ids,counts,waiting,gradeLabel} from './model.mjs';
import {escapeHtml as e} from './encounters-ui.mjs';

const states={all:'전체',wait:'대기',playing:'경기 중',rest:'휴식',expected:'도착 예정'};
const orders={wait:'대기 순서',name:'이름순',games:'게임 수 적은 순'};
function options(values,current){
  return Object.entries(values).map(([value,label])=>`<option value="${e(value)}" ${current===value?'selected':''}>${e(label)}</option>`).join('');
}

export function deletePlayerButton(p) {
  return `<button type="button" class="remove-member" data-action="delete-player-check" data-id="${e(p.id)}" aria-label="${e(p.name)} 참가자 삭제" title="참가자 삭제" aria-haspopup="dialog">×</button>`;
}

export function participantGrid(s, filters) {
  const games=counts(s);
  const positions=new Map(waiting(s).map((p,i)=>[p.id,i+1]));
  const courts=new Map(live(s).flatMap(m=>ids(m).map(id=>[id,m.courtName])));
  const all=players(s);
  const state=p=>p.expected?'expected':courts.has(p.id)?'playing':p.rest?'rest':'wait';
  const visible=all.filter(p=>(filters.state==='all' || state(p)===filters.state) && (filters.grade==='all' || filters.grade===p.grade));
  const byName=(a,b)=>a.name.localeCompare(b.name,'ko');
  const byQueue=(a,b)=>(positions.get(a.id)??Infinity)-(positions.get(b.id)??Infinity) || byName(a,b);
  if(filters.sort==='name')visible.sort(byName);
  else if(filters.sort==='games')visible.sort((a,b)=>(games.get(a.id)||0)-(games.get(b.id)||0) || byQueue(a,b));
  else visible.sort(byQueue);
  const chips=Object.entries(states).map(([id,label])=>`<button type="button" data-action="roster-filter" data-id="${id}" aria-pressed="${filters.state===id}">${label}</button>`).join('');
  const gradeOptions={all:'전체 급수',...Object.fromEntries(grades.map(g=>[g,gradeLabel(g)]))};
  const cards=visible.map(p=>{
    const status=state(p);
    const detail=status==='expected'?'도착 예정':status==='playing'?courts.get(p.id)+' 경기 중':status==='rest'?'휴식 중':'대기 '+positions.get(p.id)+'번';
    const grade=p.grade==='미지정'?'':`<span class="member-grade">${e(gradeLabel(p.grade))}</span>`;
    return `<div class="member-card"><button type="button" class="member-tile ${status}" data-action="player" data-id="${e(p.id)}">
      <span class="member-title"><strong>${e(p.name)}</strong>${grade}</span>
      <span class="member-state">${e(detail)}</span><small>${games.get(p.id)||0}게임</small></button>${deletePlayerButton(p)}</div>`;
  }).join('');
  return `<div class="member-filters"><div role="group" aria-label="참가 상태">${chips}</div>
    <label><span class="sr">급수 필터</span><select id="board-grade">${options(gradeOptions,filters.grade)}</select></label>
    <label><span class="sr">참가자 정렬</span><select id="board-sort">${options(orders,filters.sort)}</select></label></div>
    ${cards?`<div class="member-grid">${cards}</div>`:`<div class="empty">${all.length?'선택한 조건에 맞는 참가자가 없어요.':'참가자를 등록해 첫 대진을 준비하세요.'}</div>`}`;
}

export function dateChoices(start) {
  const date=new Date(start+'T00:00:00Z');
  const weekday=new Intl.DateTimeFormat('ko-KR',{weekday:'short',timeZone:'UTC'});
  const buttons=[];
  for(let i=0;i<7;i++){
    const value=date.toISOString().slice(0,10);
    buttons.push(`<button type="button" data-action="pick-date" data-id="${value}" aria-label="${value}" aria-pressed="${i===0}"><small>${i===0?'오늘':weekday.format(date)}</small><b>${date.getUTCDate()}</b></button>`);
    date.setUTCDate(date.getUTCDate()+1);
  }
  return `<div class="date-choices" role="group" aria-label="운동 날짜 빠른 선택">${buttons.join('')}</div>`;
}
