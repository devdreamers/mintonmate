import {freeCourts, live, finish, waiting, propose, startPlan, players} from './model.mjs';
import {escapeHtml as e} from './encounters-ui.mjs';

const views = {overview:'지금 · 다음', forecast:'예상 3회차', all:'확정 기록'};
const forecasts = new WeakMap();
const nextPlans = new WeakMap();

export function upcomingRounds(session) {
  const simulation = structuredClone(session);
  const rounds = [];
  for (const match of live(simulation)) finish(simulation, match.id);
  for (let i = 0; i < 3; i++) {
    if (!simulation.courts.length || waiting(simulation).length < 4) break;
    const plan = propose(simulation);
    startPlan(simulation, plan);
    const matches = live(simulation);
    rounds.push({matches, waiting:waiting(simulation).map(p => p.id)});
    for (const match of matches) finish(simulation, match.id);
  }
  return rounds;
}

function forecastFor(s) {
  // Saving a change replaces the session object and invalidates its projected rounds.
  if(!forecasts.has(s))forecasts.set(s,upcomingRounds(s));
  return forecasts.get(s);
}

export function nextBoardPlan(s) {
  if(!nextPlans.has(s)){
    const court=freeCourts(s)[0];
    const ready=Boolean(court) && waiting(s).length>=4;
    let matches=[];
    if(ready)matches=propose(s,court.id);
    else if(!court && s.courts.length && waiting(s).length>=4){
      const pending={id:'next-available',name:'먼저 비는 코트'};
      const projected={...s,courts:[...s.courts,pending]};
      matches=propose(projected,pending.id).map(m=>({...m,courtName:pending.name}));
    }
    nextPlans.set(s,{ready,matches});
  }
  return nextPlans.get(s);
}

export function gameDisplay(s) {
  const names=new Map(s.players.map(p=>[p.id,e(p.name)]));
  const team=members=>members.map(id=>names.get(id)??'이름 미상').join(' · ');
  const matchRow=m=>`<li class="display-match"><b class="display-court">${e(m.courtName)}</b>
    <div class="display-teams"><span>${team(m.teams[0])}</span><i>VS</i><span>${team(m.teams[1])}</span></div></li>`;
  const current=live(s);
  const rounds=forecastFor(s);
  return `<div class="game-display">
    <section class="display-current" aria-labelledby="display-current-title">
      <h1 id="display-current-title">현재 경기 중</h1>
      ${current.length?`<ul>${current.map(matchRow).join('')}</ul>`:'<p class="display-empty">진행 중인 경기가 없어요.</p>'}
    </section>
    <section class="display-future" aria-labelledby="display-future-title">
      <h2 id="display-future-title">대진 예정 <small>예상 3회차</small></h2>
      <div class="display-rounds">${rounds.map(({matches},i)=>`<section class="display-round"><h3>${i+1}회차</h3><ul>${matches.map(matchRow).join('')}</ul></section>`).join('')}</div>
      ${rounds.length?'':'<p class="display-empty">예정된 대진이 없어요.</p>'}
    </section>
  </div>`;
}

function table(rows, forecast) {
  return `<table class="fixtures-table"><thead><tr>
    <th scope="col">${forecast?'코트':'경기 · 코트'}</th>
    <th scope="col">A팀</th><th scope="col">B팀</th>
    ${forecast?'':'<th scope="col">시간 · 상태</th>'}
    </tr></thead><tbody>${rows.join('')}</tbody></table>`;
}

function editFixture(m) {
  return `<button type="button" class="small-btn fixture-edit" data-action="revise" data-id="${e(m.id)}" aria-label="${e(m.courtName)} 대진 수정">대진 수정</button>`;
}

export function matchList(s, filter, selected, clock) {
  const people=new Map(s.players.map(p=>[p.id,e(p.name)]));
  const player=people.has(selected)?selected:'';
  const name=id=>people.get(id)??'이름 미상';
  const team=ids=>ids.map(name).join(' · ');
  const includesPlayer=m=>!player || m.teams.some(t=>t.includes(player));
  const buttons=Object.entries(views).map(([id,label])=>`<button type="button" data-action="list-view" data-id="${id}" aria-pressed="${(filter===id || (id==='all' && ['live','done'].includes(filter)))}">${label}</button>`);
  const archive=['all','live','done'].includes(filter);
  const historyFilter=archive?'<label>기록 <select id="fixture-status">'+Object.entries({all:'확정 전체',live:'경기 중',done:'완료'}).map(([id,label])=>`<option value="${id}" ${filter===id?'selected':''}>${label}</option>`).join('')+'</select></label>':'';
  const options=s.players.map(p=>`<option value="${e(p.id)}" ${p.id===player?'selected':''}>${name(p.id)}${p.left?' (귀가)':''}</option>`);
  const controls=`<div class="fixtures-controls"><div role="group" aria-label="대진 상태">${buttons.join('')}</div>
    ${historyFilter}<label>참가자 <select id="fixture-player"><option value="">전체 참가자</option>${options.join('')}</select></label></div>`;
  const teamCells=m=>`<td>${team(m.teams[0])}</td><td>${team(m.teams[1])}</td>`;
  let content;
  if(filter==='overview'){
    const card=m=>{
      const sides=m.teams.map((t,i)=>`<div class="lineup-side"><small>${i?'B팀':'A팀'}</small>${t.map(id=>`<strong class="${player===id?'my-name':''}">${name(id)}</strong>`).join('')}</div>`);
      const court=m.courtName??s.courts.find(c=>c.id===m.court)?.name;
      return `<article class="lineup-card"><h4>${e(court)}${m.status==='live'?editFixture(m):''}</h4><div class="lineup-pair">${sides[0]}<i>VS</i>${sides[1]}</div></article>`;
    };
    const block=(title,list,note,kind)=>{
      const visible=list.filter(includesPlayer);
      return `<section class="lineup-block ${kind}"><h3>${title}</h3>${visible.length?`<div class="lineup-grid">${visible.map(card).join('')}</div>`:`<p>${note}</p>`}</section>`;
    };
    const next=nextBoardPlan(s), current=live(s);
    const selectedPlayer=s.players.find(p=>p.id===player);
    const idle=selectedPlayer?.left?'귀가':selectedPlayer?.rest?'휴식 중':'대기';
    const currentNote=player?name(player)+' · '+idle:'진행 중인 경기가 없어요.';
    const nextNote=player?name(player)+' · '+(next.ready && current.some(includesPlayer)?'현재 경기 중':idle):'예상 대진이 없어요.';
    content=block('현재 경기',current,currentNote,'now')+block(next.ready?'다음 경기 · 배정 가능':'다음 회차 · 예상',next.matches,nextNote,'next');
  }else if(filter==='forecast'){
    const rounds=forecastFor(s);
    const eligible=players(s).some(p=>p.id===player && !p.rest);
    content='<p class="fixtures-note">현재 경기가 모두 끝난 뒤, 매 회차 모든 코트를 함께 배정하는 경우의 예상 대진이에요. 실제 종료 순서와 참석 인원에 따라 달라질 수 있어요.</p>';
    if(!rounds.length) content+='<div class="empty">예상 대진을 보려면 코트 1면과 뛸 수 있는 참가자 4명이 필요해요.</div>';
    else if(player && !eligible)content+='<div class="empty">휴식 또는 귀가 중인 참가자예요.</div>';
    else content+=rounds.map(({matches,waiting},i)=>{
      const rows=matches.filter(includesPlayer).map(m=>`<tr><th scope="row">${e(m.courtName)}</th>${teamCells(m)}</tr>`);
      const resting=waiting.filter(id=>!player || player===id);
      return `<section class="fixtures-round"><h2>예상 ${i+1}회차</h2>${rows.length?table(rows,true):''}
        ${resting.length?`<p class="fixtures-wait"><b>대기</b> ${resting.map(name).join(' · ')}</p>`:''}</section>`;
    }).join('');
  }else{
    const confirmed=s.matches.filter(m=>m.status==='live' || m.status==='done').sort((a,b)=>a.start-b.start);
    const rows=confirmed.map((m,i)=>{
      if((filter!=='all' && m.status!==filter) || !includesPlayer(m))return '';
      const active=m.status==='live';
      return `<tr><th scope="row"><small>${i+1}경기</small>${e(m.courtName)}</th>${teamCells(m)}
        <td><span class="fixtures-status ${active?'ongoing':''}">${active?'경기 중':'완료'}</span><small>${clock(m.start)}${active?' 시작':' – '+clock(m.end)}</small>${active?editFixture(m):''}</td></tr>`;
    }).filter(Boolean);
    const empty=confirmed.length?'선택한 조건에 해당하는 대진이 없어요.':'아직 확정된 대진이 없어요. 대진 보드에서 경기를 시작하면 여기에 표시돼요.';
    content=rows.length?table(rows,false):`<div class="empty">${empty}</div>`;
  }
  return `<section class="panel fixtures">${controls}${content}</section>`;
}
