import {fixtures,freeCourts,live,priorityFixture,readyFixtures} from './model.mjs';
import {escapeHtml as e} from './encounters-ui.mjs';

function teamLabel(s,team){
  return team.map(id=>e(s.players.find(p=>p.id===id)?.name ?? '이름 미상')).join(' · ');
}

function fixtureLabel(m,i){
  return m.round?`${m.round}회차 · ${m.game}경기`:'대기 '+(i+1);
}

export function gameDisplay(s){
  const section=(label,kind,matches,empty)=>`<section class="display-${kind}"><h2>${label}</h2>
    ${matches.length?`<ul>${matches.map((m,i)=>`<li class="display-match"><b class="display-court">${e(m.courtName??fixtureLabel(m,i))}</b>
      <div class="display-teams"><span>${teamLabel(s,m.teams[0])}</span><i>VS</i><span>${teamLabel(s,m.teams[1])}</span></div></li>`).join('')}</ul>`:`<p class="display-empty">${empty}</p>`}</section>`;
  return `<div class="game-display">${section('현재 경기 중','current',live(s),'진행 중인 경기가 없어요.')}${section('대진 예정','future',fixtures(s),'예정된 대진이 없어요.')}</div>`;
}

export function matchList(s,selected='',readOnly=false){
  const list=fixtures(s);
  if(!list.length && readOnly)return '<div class="panel empty">예정된 대진이 없어요.</div>';
  if(!list.length) return '<div class="panel empty">아직 만든 대진이 없어요. 위에서 자동 또는 수동으로 첫 대진을 만들어 주세요.</div>';
  const ready=new Set(readyFixtures(s).map(m=>m.id));
  const court=freeCourts(s)[0];
  const priority=court && s.mode==='rotation' ? priorityFixture(s)?.id : null;
  const player=s.players.find(p=>p.id===selected);
  const controls=`<div class="fixtures-controls">
    <label>참가자 <select id="fixture-player"><option value="">전체 참가자</option>${s.players.map(p=>`<option value="${e(p.id)}" ${p===player?'selected':''}>${e(p.name)}</option>`).join('')}</select></label>
    ${readOnly?'':'<button type="button" class="small-btn clear-fixtures" data-action="clear-fixtures" aria-haspopup="dialog">전체 지우기</button>'}
  </div>`;
  const rows=list.map((m,i)=>{
    if(player && !m.teams.flat().includes(player.id)) return '';
    const available=ready.has(m.id);
    const sides=m.teams.map((team,j)=>`<div class="lineup-side"><small>${j?'B팀':'A팀'}</small><strong>${teamLabel(s,team)}</strong></div>`);
    return `<article class="lineup-card" id="fixture-${e(m.id)}"><h4><span>${e(fixtureLabel(m,i))}</span>${readOnly?'':`<span class="fixture-tools"><button class="small-btn" data-action="revise" data-id="${e(m.id)}">대진 수정</button>
      <button type="button" class="small-btn fixture-drop" data-action="drop-fixture" data-id="${e(m.id)}" title="예정 대진 취소" aria-label="${e(fixtureLabel(m,i))} 취소">×</button></span>`} </h4>
      <div class="lineup-pair">${sides[0]}<i>VS</i>${sides[1]}</div>
      <div class="fixture-actions"><span class="fixture-state ${available && court?'ready':''}">${m.id===priority?'대기순 우선':available?(court?'배정 가능':'코트 대기'):'선수 대기'}</span>
      ${readOnly?'':`<button class="small-btn" data-action="start-fixture"  data-id="${e(m.id)}" ${available && court?'':'disabled'}>경기 시작</button>`}</div></article>`;
  }).join('');
  return `<section class="panel fixtures">${controls}<div class="lineup-grid">${rows||'<p>이 참가자의 예정 경기가 없어요.</p>'}</div></section>`;
}
