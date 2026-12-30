import {counts,done,ids,live,recordPlayers,today} from './model.mjs';
import {encounterLog} from './matching.mjs';
import {escapeHtml as e} from './encounters-ui.mjs';

const compareName=(a,b)=>a.name.localeCompare(b.name,'ko',{numeric:true});
const recordName=p=>p.name+(p.left?' (귀가)':'');
const clock=new Intl.DateTimeFormat('ko-KR',{hour:'2-digit',minute:'2-digit',hourCycle:'h23',timeZone:'Asia/Seoul'});
const date=new Intl.DateTimeFormat('ko-KR',{month:'numeric',day:'numeric',timeZone:'Asia/Seoul'});

export function sessionSummary(s,gameCounts=counts(s)){
  const totals=recordPlayers(s).map(p=>gameCounts.get(p.id) || 0);
  const participants=totals.length;
  const min=participants?Math.min(...totals):0;
  const max=participants?Math.max(...totals):0;
  const average=participants?totals.reduce((sum,n)=>sum+n,0)/participants:0;
  return {games:done(s).length,participants,average:Math.round(average*10)/10,min,max,gap:max-min};
}

function summaryMetrics({games,participants,average,gap}){
  return [
    ['총 경기',games,'경기','done','blue'],
    ['참가자',participants,'명','users','purple'],
    ['인당 평균',average,'경기','chart','green'],
    ['최대 편차',gap,'경기','sliders','orange']
  ];
}

function summaryPanel(summary,isToday,icon){
  const {min,max}=summary;
  return `<section class="panel record-summary">
    <div class="record-head">
      <h2>${isToday?'오늘의 경기 요약':'모임 경기 요약'}</h2>
      <span>최소 ${min}경기 · 최대 ${max}경기</span>
    </div>
    <dl>${summaryMetrics(summary).map(([label,value,unit,mark,color])=>`
      <div>
        <dt><span class="stat-ic ${color}">${icon(mark,21)}</span>${label}</dt>
        <dd>${value}<small>${unit}</small></dd>
      </div>`).join('')}
    </dl>
  </section>`;
}

export function playerStats(s,order='few',games=counts(s)){
  const roster=recordPlayers(s), lookup=encounterLog(s.matches);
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

// Group by games played, so the shared card never depends on the log's filters.
export function sessionReport(s){
  const matches=orderedGames(s);
  if(!matches.length)return null;
  const games=counts(s);
  const summary=sessionSummary(s,games);
  const {participants}=summary;
  const groups=new Map();
  let contacts=0;
  for(const p of playerStats(s,'few',games)){
    contacts+=p.met;
    if(!groups.has(p.games))groups.set(p.games,[]);
    groups.get(p.games).push(p.name);
  }
  // Each pair appears in both players' totals, even if they swapped roles.
  const pairs=contacts/2, possible=participants*(participants-1)/2;
  const meanContacts=participants?Math.round(contacts*10/participants)/10:0;
  let period='';
  if(matches.every(m=>Number.isFinite(m.start)&&Number.isFinite(m.end)&&m.end>=m.start)){
    const first=Math.min(...matches.map(m=>m.start));
    const last=Math.max(...matches.map(m=>m.end));
    const nextDay=date.format(first)!==date.format(last);
    period=clock.format(first)+' – '+(nextDay?date.format(last)+' ':'')+clock.format(last);
  }
  const day=new Intl.DateTimeFormat('ko-KR',{year:'numeric',month:'long',day:'numeric',weekday:'short',timeZone:'Asia/Seoul'});
  const formatted=day.formatToParts(new Date(s.date+'T12:00:00+09:00'))
    .map(p=>p.type==='weekday'?'('+p.value+')':p.value).join('');
  const playing=live(s).length;
  return {
    name:s.name, date:formatted, period, playing,
    title:playing?'중간 리포트':'모임 종료 리포트',
    metrics:summaryMetrics(summary),
    pairs, possible, meeting:'한 사람당 평균 '+meanContacts+'명과 함께 뛰었어요.',
    groups:[...groups].map(([games,names])=>({games,names})),
    matches:gameDetails(s,matches)
  };
}

export function reportSummaryText(r){
  return [
    '🏸 '+r.name+' · '+r.title,
    [r.date,r.period].filter(Boolean).join('  '),
    '',
    ...[r.metrics.slice(0,2),r.metrics.slice(2)].map(row=>row.map(([label,n,unit])=>label+' '+n+unit).join(' · ')),
    '',
    '함께 뛴 조합 '+r.pairs+' / '+r.possible+'쌍',
    r.meeting,
    '',
    '참가자별 경기 수',
    ...r.groups.map(g=>g.games+'경기 ('+g.names.length+'명)  '+g.names.join(' · '))
  ].join('\n');
}

export function reportText(r){
  return [
    reportSummaryText(r),
    '',
    '시간순 경기 기록 · '+r.matches.length+'경기',
    ...r.matches.map(m=>[m.startLabel,m.court,m.teams.map(t=>t.join('·')).join(' vs ')].join('  '))
  ].join('\n');
}

// Keep the whole preview in the same type scale, independent of the PNG's width.
export function reportPreview(r){
  return `<div class="report-sheet">
    <div class="report-intro">
      <div class="report-banner">
        <div>민턴번개 · ${e(r.title)}</div>
        <strong>${e(r.name)}</strong>
        <div>${e([r.date,r.period].filter(Boolean).join('  '))}</div>
      </div>
      <dl class="report-metrics">${r.metrics.map(([label,value,unit])=>
        `<div><dt>${e(label)}</dt><dd>${e(value)}${e(unit)}</dd></div>`).join('')}</dl>
      <section class="report-pairs">
        <h3>함께 뛴 조합 <span>${r.pairs} / ${r.possible}쌍</span></h3>
        <progress aria-label="함께 뛴 조합" value="${r.pairs}" max="${r.possible||1}"></progress>
        <div>${e(r.meeting)}</div>
      </section>
      <section class="report-roster">
        <h3>참가자별 경기 수</h3>
        <ul>${r.groups.map(g=>`<li>
          <span>${g.games}경기</span>
          <span>${g.names.map(e).join(' · ')}</span>
          <span>${g.names.length}명</span>
        </li>`).join('')}</ul>
      </section>
    </div>
    <section class="report-log">
      <h3>시간순 경기 기록 <span>${r.matches.length}경기</span></h3>
      ${gameList(r.matches)}
    </section>
  </div>`;
}

export function playerTable(s,order,games){
  const rows=playerStats(s,order,games), possible=rows.length-1;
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

export function orderedGames(s,order='first',player=''){
  const matches=done(s).filter(m=>!player || ids(m).includes(player));
  return matches.sort((a,b)=>{
    if(!Number.isFinite(a.start)||!Number.isFinite(b.start))return Number.isFinite(b.start)-Number.isFinite(a.start);
    return ((a.start-b.start)||(a.end-b.end))*(order==='latest'?-1:1);
  });
}

function interval(m,multipleDays){
  if(!Number.isFinite(m.start)||!Number.isFinite(m.end)||m.end<m.start)return {startLabel:'시간 미기록',time:'시간 미기록',duration:''};
  const mins=Math.floor((m.end-m.start)/60000);
  const duration=mins<1?'1분 미만':mins+'분';
  const startDate=date.format(m.start), endDate=date.format(m.end);
  const overnight=startDate!==endDate;
  const startLabel=(multipleDays||overnight?startDate+' ':'')+clock.format(m.start);
  const time=`${startLabel} – ${overnight?endDate+' ':''}${clock.format(m.end)}`;
  return {startLabel,time,duration};
}

// Resolve historical court labels and team names once for the log, PNG and text.
function gameDetails(s,matches){
  const names=new Map(s.players.map(p=>[p.id,p.name]));
  const days=new Set(matches.filter(m=>Number.isFinite(m.start)).map(m=>date.format(m.start)));
  return matches.map(m=>({
    id:m.id,
    court:m.courtName || s.courts?.find(c=>c.id===m.court)?.name || '코트 미기록',
    ...interval(m,days.size>1),
    teams:m.teams.map(team=>team.map(id=>names.get(id)??'미등록'))
  }));
}

// The report is read-only. Only the history page supplies an edit or restore action.
export function gameList(matches,action){
  const team=names=>`<span class="result-side">${names.map(e).join('·<wbr>')}</span>`;
  const label=action==='restore-record'?'복원':'수정';
  return `<ol class="result-list">${matches.map(m=>`<li>
    <span class="result-meta" title="${e(m.time)}${m.duration?' ('+e(m.duration)+')':''}"><span>${e(m.startLabel)}</span><span>${e(m.court)}</span></span>
    <span class="result-body">
      <span class="result-teams">${team(m.teams[0])}<span class="result-vs">vs</span>${team(m.teams[1])}</span>
      ${action?`<button type="button" data-action="${action}" data-id="${e(m.id)}">${label}</button>`:''}
    </span>
  </li>`).join('')}</ol>`;
}

export function timeline(s,order,player,readOnly=false){
  const matches=orderedGames(s,order,player);
  const removed=readOnly?[]:s.matches.filter(m=>m.status==='void' && (!player||ids(m).includes(player)));
  const empty=player?'이 참가자가 완료한 경기가 없어요.':'아직 완료된 경기가 없어요. 코트에서 경기를 종료하면 기록이 쌓여요.';
  const html=`${matches.length?gameList(gameDetails(s,matches),readOnly?null:'edit-record'):`<p class="empty">${empty}</p>`}
    ${removed.length?`<details class="removed-results"><summary>취소한 기록 ${removed.length}경기</summary>${gameList(gameDetails(s,removed),'restore-record')}</details>`:''}`;
  return {html,count:matches.length};
}

const option=(value,name,selected)=>`<option value="${e(value)}"${selected===value?' selected':''}>${e(name)}</option>`;
export function recordSections(s,view,icon=()=>'',readOnly=false){
  const games=counts(s);
  const roster=recordPlayers(s).sort(compareName);
  const person=roster.some(p=>p.id===view.player)?view.player:'';
  const log=timeline(s,view.order,person,readOnly);
  return `<div class="records">
    ${summaryPanel(sessionSummary(s,games),s.date===today(),icon)}
    <section class="panel record-players">
      <div class="record-head">
        <h2>참가자별 경기 기록</h2>
        <select aria-label="참가자 정렬" id="record-sort">
          ${option('few','경기 적은 순',view.sort)}${option('many','경기 많은 순',view.sort)}${option('name','이름순',view.sort)}
        </select>
      </div>
      <p class="record-note">이름을 눌러 함께 뛴 사람을 확인하세요.</p>
      <div class="record-scroll" id="record-players" tabindex="0" role="region" aria-label="참가자 경기 통계">${playerTable(s,view.sort,games)}</div>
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
