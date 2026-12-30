import {rotationRoundChoices, rotationRoundCount} from './model.mjs';
import {encounterLog, modes, modeOf, teamPairs} from './matching.mjs';

export const escapeHtml = text => String(text ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const modeNotes = {
  rotation:'여러 회차를 미리 짜고, 빈 코트에는 가장 오래 기다린 사람부터 배정해요.',
  social:'같은 코트에서 처음 만나는 조합을 가장 많이 만들어요.',
  partner:'서로 파트너였던 횟수를 먼저 비교해 새 팀을 만들어요.',
  queue:'경기 수가 같으면 오래 기다린 사람부터 뽑아 팀을 짜요.'
};
export function modePicker(s) {
  const mode=modeOf(s);
  const options=Object.entries(modes).map(([id,name])=>`<option value="${id}" ${id===mode?'selected':''}>${name}</option>`).join('');
  const rounds=mode==='rotation'?`<label for="rotation-rounds">미리 짤 회차</label><select id="rotation-rounds">${rotationRoundChoices.map(n=>`<option value="${n}" ${rotationRoundCount(s)===n?'selected':''}>${n}회차</option>`).join('')}</select>`:'';
  return `<div class="mode-picker"><label for="match-mode">대진 옵션</label><select id="match-mode">${options}</select><p>${modeNotes[mode]}${mode==='rotation'?'':' 경기 수가 적은 사람이 우선이에요.'}</p>${rounds}</div>`;
}

export function manualHistory(s,teams){
  const pairs=teamPairs(teams).filter(({a,b})=>a && b && a!==b);
  if(!pairs.length)return '';
  const names=new Map(s.players.map(p=>[p.id,escapeHtml(p.name)]));
  const lookup=encounterLog(s.matches);
  const rows=pairs.map(({a,b,role})=>{
    const {total,partner,opponent}=lookup(a,b);
    const separator=role==='partner'?'·':'vs';
    return `<tr>
      <th scope="row">${names.get(a)} <span>${separator}</span> ${names.get(b)}</th>
      <td><strong>${total}회</strong></td><td>${partner}회</td><td>${opponent}회</td>
    </tr>`;
  });
  return `<table class="pairs-table manual-pairs">
    <caption>이전 만남 기록 <span>이번 모임에서 끝난 경기 기준</span></caption>
    <thead><tr><th scope="col">선수 조합</th><th scope="col">합계</th><th scope="col">파트너</th><th scope="col">상대</th></tr></thead>
    <tbody>${rows.join('')}</tbody>
  </table>`;
}

// Slots 0 and 1 are the top row (A), 2 and 3 the bottom row (B).
export function encounterDiagram(s,teams) {
  const ids=teams.flat();
  const names=ids.map(id=>escapeHtml(s.players.find(p=>p.id===id)?.name));
  const lookup=encounterLog(s.matches);
  const pairs=teamPairs([[0,1],[2,3]]).map(({a,b,role})=>({
    a,b,role,key:`${a}-${b}`,...lookup(ids[a],ids[b])
  }));
  const first=pairs.filter(pair=>!pair.total).length;
  const count=({a,b,key,total,partner,opponent})=>`
    <button type="button" class="pair-count" data-action="inspect-pair" data-id="${key}" aria-pressed="false"
      aria-label="${names[a]} · ${names[b]}, 함께 ${total}회, 파트너 ${partner}회, 상대 ${opponent}회">
      <span>${total}회</span>
    </button>`;
  const player=(i,team)=>`<div class="pair-player" data-slot="${i}"><small>${team}팀</small><strong>${names[i]}</strong></div>`;
  const teamRow=(team)=> {
    const pair=pairs.find(p=>p.role==='partner' && p.a===(team==='A'?0:2));
    return `<div class="pair-side side-${team}">
      ${player(pair.a,team)}
      <div class="pair-link" data-edge="${pair.key}">${count(pair)}</div>
      ${player(pair.b,team)}
    </div>`;
  };
  const across=pairs.filter(p=>p.role==='opponent');
  return `<section class="pair-review" aria-label="두 사람씩 함께 뛴 경기 수">
    <p>이번 모임에서 함께 뛴 횟수예요. <span>종료된 경기 기준</span></p>
    <div class="pair-map">
      ${teamRow('A')}
      <div class="pair-cross">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          ${across.map(({a,b,key})=>`<line data-edge="${key}" x1="${a*100}" y1="0" x2="${(b-2)*100}" y2="100" vector-effect="non-scaling-stroke"/>`).join('')}
        </svg>
        ${across.map(count).join('')}
      </div>
      ${teamRow('B')}
    </div>
    <div class="pair-info" aria-live="polite" aria-atomic="true">
      <div data-info=""><strong>처음 만나는 조합 ${first} / 6</strong><p>횟수를 누르면 두 사람의 기록이 보여요.</p></div>
      ${pairs.map(({a,b,key,total,partner,opponent})=>`<div data-info="${key}" hidden>
        <strong>${names[a]} · ${names[b]} <b>총 ${total}회</b></strong>
        <p>파트너 ${partner}회 · 상대 ${opponent}회</p>
      </div>`).join('')}
    </div>
  </section>`;
}

export function matchReport(s, plan) {
  const names=new Map(s.players.map(p=>[p.id,escapeHtml(p.name)]));
  const lookup=encounterLog(s.matches);
  return plan.map(({court,teams})=>{
    const meetings=teamPairs(teams).map(pair=>({...pair, prior:lookup(pair.a,pair.b)}));
    const first=meetings.filter(pair=>pair.prior.total===0).length;
    const team=t=>t.map(id=>names.get(id)).join(' · ');
    return `<section class="proposal-court"><h3>${escapeHtml(s.courts.find(c=>c.id===court)?.name||'예정 경기')}</h3>
    <div class="recap">${team(teams[0])} <em>VS</em> ${team(teams[1])}</div>
    <details><summary>처음 만나는 조합 <b>${first} / 6</b> <span>기록 보기</span></summary>
    <table class="pairs-table"><thead><tr><th>이번 조합</th><th>이전 파트너</th><th>이전 상대</th></tr></thead>
    <tbody>${meetings.map(({a,b,role,prior})=>`<tr><th scope="row"><small>${role==='partner'?'파트너':'상대'}</small>${names.get(a)} · ${names.get(b)}</th><td>${prior.partner}회</td><td>${prior.opponent}회</td></tr>`).join('')}</tbody></table></details></section>`;
  }).join('');
}
export function contactOverview(s, requestedId) {
  if (!s.players.length) return '';
  const base=s.players.find(p=>p.id===requestedId)||s.players.find(p=>!p.left)||s.players[0];
  const others=s.players.filter(p=>p.id!==base.id);
  const lookup=encounterLog(s.matches);
  const rows=others.map(p=>({p,record:lookup(base.id,p.id)})).sort((a,b)=>a.record.total-b.record.total);
  const seen=rows.filter(row=>row.record.total>0).length;
  const opts=s.players.map(p=>`<option value="${escapeHtml(p.id)}" ${p.id===base.id?'selected':''}>${escapeHtml(p.name)}${p.left?' (귀가)':''}</option>`).join('');
  return `<div class="contact-head"><div><h2>참가자별 만남 기록</h2><p>${escapeHtml(base.name)} 님이 이번 모임에서 만난 사람 <strong>${seen} / ${others.length}명</strong></p></div><select aria-label="만남 기록을 볼 참가자" id="contact-person">${opts}</select></div>
  ${rows.length?`<details class="contact-list" open><summary>이름별 기록</summary><table class="pairs-table"><thead><tr><th>이름</th><th>같은 코트</th><th>파트너</th><th>상대</th></tr></thead><tbody>${rows.map(({p,record})=>`<tr><th scope="row">${escapeHtml(p.name)}${p.left?' (귀가)':''}</th><td>${record.total?record.total+'회':'아직 못 만남'}</td><td>${record.partner}회</td><td>${record.opponent}회</td></tr>`).join('')}</tbody></table></details>`:'<p class="help">두 번째 참가자부터 만남 기록을 볼 수 있어요.</p>'}`;
}
