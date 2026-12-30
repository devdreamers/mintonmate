import {counts,done,ids,recordPlayers} from './model.mjs';
import {encounterLog} from './matching.mjs';
import {escapeHtml as e} from './encounters-ui.mjs';

const modes={total:'전체',partner:'파트너',opponent:'상대'};
const compareName=(a,b)=>a.name.localeCompare(b.name,'ko',{numeric:true});
const recordName=p=>p.name+(p.left?' (귀가)':'');
const heat=n=>'heat-'+Math.min(n,3);
const clock=new Intl.DateTimeFormat('ko-KR',{hour:'2-digit',minute:'2-digit',hourCycle:'h23',timeZone:'Asia/Seoul'});
const date=new Intl.DateTimeFormat('ko-KR',{month:'numeric',day:'numeric',timeZone:'Asia/Seoul'});

export function playerStats(s,order='few'){
  const roster=recordPlayers(s), games=counts(s), lookup=encounterLog(s.matches);
  const rows=roster.map(p=>{
    let met=0, partners=0, opponents=0;
    for(const other of roster){
      if(other.id===p.id)continue;
      const pair=lookup(p.id,other.id);
      if(pair.total)met++;
      if(pair.partner)partners++;
      if(pair.opponent)opponents++;
    }
    return {...p,games:games.get(p.id)||0,met,partners,opponents};
  });
  return rows.sort((a,b)=>{
    if(order==='name')return compareName(a,b);
    return (order==='many'?b.games-a.games:a.games-b.games)||compareName(a,b);
  });
}

export function playerTable(s,order){
  const rows=playerStats(s,order), possible=rows.length-1;
  if(!rows.length)return '<p class="empty">도착한 참가자가 여기에 표시돼요.</p>';
  return `<table class="record-totals" aria-label="참가자별 경기 수와 함께 뛴 인원">
    <thead><tr><th scope="col">이름</th><th scope="col" aria-label="경기 수">경기</th><th scope="col">만난 사람</th><th scope="col">파트너</th><th scope="col">상대</th></tr></thead>
    <tbody>${rows.map(p=>`<tr>
      <th scope="row"><button type="button" data-action="record-person" data-id="${e(p.id)}" aria-haspopup="dialog"><span>${e(p.name)}${p.left?'<small>귀가</small>':''}</span></button></th>
      <td><strong>${p.games}</strong></td>
      <td>${possible?`<span class="met-count">${p.met}<span> / ${possible}</span></span><progress value="${p.met}" max="${possible}" aria-label="만난 사람"></progress>`:'—'}</td>
      <td>${p.partners}명</td><td>${p.opponents}명</td>
    </tr>`).join('')}</tbody>
  </table>`;
}

export function matrixTable(s,mode='total'){
  const roster=recordPlayers(s).sort(compareName), lookup=encounterLog(s.matches);
  if(roster.length<2)return '<p class="empty">참가자가 두 명 이상이면 매트릭스가 표시돼요.</p>';
  if(!Object.hasOwn(modes,mode))mode='total';
  const heading=p=>`<span>${e(p.name)}${p.left?'<small>귀가</small>':''}</span>`;
  return `<table class="meeting-matrix" aria-label="${modes[mode]} 경기 횟수">
    <thead><tr><th scope="col">이름</th>${roster.map(p=>`<th scope="col">${heading(p)}</th>`).join('')}</tr></thead>
    <tbody>${roster.map(p=>`<tr><th scope="row">${heading(p)}</th>${roster.map(other=>{
      if(p.id===other.id)return '<td class="matrix-self">—</td>';
      const n=lookup(p.id,other.id)[mode];
      const label=e(`${recordName(p)} · ${recordName(other)}, ${modes[mode]} ${n}회`);
      return `<td><button type="button" class="${heat(n)}" data-action="record-pair" data-id="${e(p.id)}" data-other="${e(other.id)}" aria-label="${label}" title="${label}" aria-haspopup="dialog">${n}</button></td>`;
    }).join('')}</tr>`).join('')}</tbody>
  </table>`;
}

export function orderedGames(s,order='first',player=''){
  const matches=done(s).filter(m=>!player || ids(m).includes(player));
  return matches.sort((a,b)=>((a.start-b.start)||(a.end-b.end))*(order==='latest'?-1:1));
}

function interval(m,multipleDays){
  if(!Number.isFinite(m.start)||!Number.isFinite(m.end))return '시간 미기록';
  const mins=Math.floor((m.end-m.start)/60000);
  const duration=mins<1?'1분 미만':mins+'분';
  const startDate=date.format(m.start), endDate=date.format(m.end);
  const overnight=startDate!==endDate;
  return `${multipleDays||overnight?startDate+' ':''}${clock.format(m.start)} – ${overnight?endDate+' ':''}${clock.format(m.end)} <small>${duration}</small>`;
}

function gameRows(s,matches,action='edit-record'){
  const names=new Map(s.players.map(p=>[p.id,e(p.name)]));
  const days=new Set(matches.filter(m=>Number.isFinite(m.start)).map(m=>date.format(m.start)));
  const team=t=>t.map(id=>names.get(id)??'미등록').join(' · ');
  return `<ol class="result-list">${matches.map(m=>{
    const label=action==='restore-record'?'복원':'수정';
    return `<li>
      <div class="result-meta"><b>${e(m.courtName)}</b><span>${interval(m,days.size>1)}</span></div>
      <div class="result-teams"><span>${team(m.teams[0])}</span><em>VS</em><span>${team(m.teams[1])}</span></div>
      ${action?`<button type="button" class="small-btn" data-action="${action}" data-id="${e(m.id)}">${label}</button>`:''}
    </li>`;
  }).join('')}</ol>`;
}

export function pairDetail(s,a,b){
  const roster=recordPlayers(s), pa=roster.find(p=>p.id===a), pb=roster.find(p=>p.id===b);
  if(!pa||!pb||a===b)return '';
  const pair=encounterLog(s.matches)(a,b);
  const matches=orderedGames(s,'first',a).filter(m=>ids(m).includes(b));
  return `<div class="pair-record"><h3>${e(recordName(pa))} · ${e(recordName(pb))}</h3>
    <p>함께 <strong>${pair.total}회</strong> · 파트너 ${pair.partner}회 · 상대 ${pair.opponent}회</p>
    ${matches.length?gameRows(s,matches,''):'<p class="empty">아직 함께 뛴 경기가 없어요.</p>'}</div>`;
}

export function timeline(s,order,player){
  const matches=orderedGames(s,order,player);
  const removed=s.matches.filter(m=>m.status==='void' && (!player||ids(m).includes(player)));
  const empty=player?'이 참가자가 완료한 경기가 없어요.':'아직 완료된 경기가 없어요. 코트에서 경기를 종료하면 기록이 쌓여요.';
  const html=`${matches.length?gameRows(s,matches):`<p class="empty">${empty}</p>`}
    ${removed.length?`<details class="removed-results"><summary>취소한 기록 ${removed.length}경기</summary>${gameRows(s,removed,'restore-record')}</details>`:''}`;
  return {html,count:matches.length};
}

const option=(value,name,selected)=>`<option value="${e(value)}"${selected===value?' selected':''}>${e(name)}</option>`;
export function recordSections(s,view){
  const roster=recordPlayers(s).sort(compareName);
  const person=roster.some(p=>p.id===view.player)?view.player:'';
  const log=timeline(s,view.order,person);
  return `<div class="records">
    <section class="panel record-players">
      <div class="record-head">
        <h2>참가자별 경기 수 <small>${roster.length}명</small></h2>
        <select aria-label="참가자 정렬" id="record-sort">
          ${option('few','경기 적은 순',view.sort)}${option('many','경기 많은 순',view.sort)}${option('name','이름순',view.sort)}
        </select>
      </div>
      <p class="record-note">이름을 눌러 함께 뛴 사람을 확인하세요.</p>
      <div class="record-scroll" id="record-players" tabindex="0" role="region" aria-label="참가자 경기 통계">${playerTable(s,view.sort)}</div>
    </section>
    <section class="panel record-matrix">
      <div class="record-head">
        <h2>전체 매트릭스</h2>
        <div class="matrix-modes" role="group" aria-label="경기 구분">
          ${Object.entries(modes).map(([key,label])=>`<button type="button" data-action="matrix-mode" data-id="${key}" aria-pressed="${key===view.mode}">${label}</button>`).join('')}
        </div>
      </div>
      <div class="record-note heat-key">${['0회','1회','2회','3회 이상'].map((label,i)=>`<span class="${heat(i)}">${label}</span>`).join('')}<small>숫자를 누르면 두 사람의 기록이 열려요.</small></div>
      <div class="record-scroll" id="record-matrix" tabindex="0" role="region" aria-label="두 사람의 경기 횟수">${matrixTable(s,view.mode)}</div>
    </section>
    <section class="panel record-log">
      <div class="record-head">
        <h2>시간순 경기 내역 <small id="record-count">${log.count}경기</small></h2>
        <div class="log-options">
          <select aria-label="경기 내역 참가자" id="record-filter">${option('','전체 참가자',person)}${roster.map(p=>option(p.id,recordName(p),person)).join('')}</select>
          <select aria-label="경기 시간 정렬" id="record-order">${option('first','시작 시간순',view.order)}${option('latest','최신순',view.order)}</select>
        </div>
      </div>
      <div id="record-timeline">${log.html}</div>
    </section>
  </div>`;
}
