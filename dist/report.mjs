import {gameList, sessionReport, reportSummaryText, reportText} from './records.mjs';

const font=(size,weight)=>weight+' '+size+'px -apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Malgun Gothic", system-ui, sans-serif';

function wrapLines(words,separator,fits,keepNames=false){
  const lines=[];
  let line='';
  for(const word of words){
    const joined=line?line+separator+word:word;
    if(fits(joined)){line=joined;continue}
    if(line)lines.push(line);
    line=word;
    if(keepNames || fits(word))continue;
    line='';
    const chars=typeof Intl.Segmenter==='function'
      ? Array.from(new Intl.Segmenter('ko').segment(word),part=>part.segment) : [...word];
    for(const char of chars){
      if(line&&!fits(line+char)){lines.push(line);line=''}
      line+=char;
    }
  }
  if(line)lines.push(line);
  return lines;
}

function layoutGames(ctx,matches){
  return matches.map(m=>{
    ctx.font=font(17,750);
    const badge=Math.min(366,Math.max(78,Math.ceil(ctx.measureText(m.court).width)+22));
    ctx.font=font(18,700);
    const stacked=badge+ctx.measureText(m.time).width>272;
    const metaHeight=stacked?83:53;
    ctx.font=font(21,750);
    // Move both teams to full-width rows if either pair needs more room.
    const wide=m.teams.some(team=>ctx.measureText(team.join(' · ')).width>150);
    const sides=m.teams.map(team=>wrapLines(team,' · ',t=>ctx.measureText(t).width<=286,true));
    const sideHeights=sides.map(names=>46+(names.length-1)*30);
    const teamsHeight=wide?sideHeights[0]+8+sideHeights[1]:50;
    return {...m,badge,stacked,metaHeight,wide,sides,sideHeights,height:metaHeight+teamsHeight+26};
  });
}

// Save and share one PNG. Its summary is also used above the responsive preview log.
export function drawReport(canvas,r,art){
  const ctx=canvas.getContext('2d');
  const ink='#23223c', muted='#67677f', purple='#5641c7';
  ctx.font=font(26,800);
  const title=wrapLines(r.name.split(' '),' ',t=>ctx.measureText(t).width<=279);
  ctx.font=font(16,600);
  const rows=r.groups.map(g=>({
    ...g,lines:wrapLines(g.names,' · ',t=>ctx.measureText(t).width<=259,true)
  }));
  const header=126+(title.length-1)*34;
  const logTop=header+260+rows.reduce((n,g)=>n+26+g.lines.length*25,0);
  const games=layoutGames(ctx,r.matches);
  const height=logTop+68+games.reduce((n,g)=>n+g.height,0);
  // Keep the whole session in one image, within a mobile-friendly pixel budget.
  const width=432, scale=Math.min(2.5,8192/height,Math.sqrt(6000000/(width*height)));
  canvas.width=Math.ceil(width*scale);
  canvas.height=Math.ceil(height*scale);
  ctx.scale(canvas.width/width,canvas.height/height);
  ctx.textBaseline='middle';
  const text=(value,x,y,size,weight,color,align='left',max=width)=>{
    ctx.font=font(size,weight);
    ctx.fillStyle=color;
    ctx.textAlign=align;
    ctx.fillText(value,x,y,max);
  };
  const rect=(x,y,w,h,color,radius=0)=>{
    ctx.fillStyle=color;
    ctx.beginPath();
    ctx.roundRect(x,y,w,h,radius);
    ctx.fill();
  };
  rect(0,0,width,height,'#ffffff');
  const band=ctx.createLinearGradient(0,0,width,header);
  band.addColorStop(0,'#362794');
  band.addColorStop(1,'#6b58e0');
  rect(0,0,width,header,band);
  if(art){
    ctx.save();
    ctx.beginPath();
    ctx.rect(0,0,width,header);
    ctx.clip();
    ctx.drawImage(art,93,header/2-68,370,144);
    ctx.restore();
  }
  text('민턴번개',22,25,14,750,'#ffda74');
  text('·  '+r.title,87,25,14,650,'#f1edff');
  title.forEach((line,i)=>text(line,21,62+i*34,26,800,'#fff'));
  text([r.date,r.period].filter(Boolean).join('   '),22,header-24,15,550,'#f5f3ff','left',278);
  r.metrics.forEach(([label,value,unit],i)=>{
    const x=60+i*104;
    if(i)rect(x-52,header+24,1,48,'#e5e4ef');
    text(label,x,header+30,15,600,muted,'center');
    text(value+unit,x,header+61,22,800,ink,'center',92);
  });
  let y=header+94;
  rect(18,y,396,100,'#f2f0ff',14);
  text('함께 뛴 조합',34,y+25,17,750,ink);
  text(r.pairs+' / '+r.possible+'쌍',398,y+25,17,750,purple,'right',225);
  rect(34,y+46,364,8,'#dfdaf8',4);
  if(r.possible)rect(34,y+46,364*r.pairs/r.possible,8,purple,4);
  text(r.meeting,34,y+76,15,550,'#514c75','left',364);
  y+=132;
  text('참가자별 경기 수',22,y,18,750,ink);
  y+=20;
  for(const g of rows){
    rect(22,y,388,1,'#ebeaf2');
    const cy=y+26;
    rect(22,cy-15,64,30,'#f1effc',8);
    text(g.games+'경기',54,cy,15,750,purple,'center',57);
    text(g.names.length+'명',410,cy,14,600,muted,'right',42);
    // A long nickname gets its own line, fitted without splitting or masking it.
    g.lines.forEach((line,i)=>text(line,99,cy+i*25,16,600,ink,'left',259));
    y+=26+g.lines.length*25;
  }
  rect(0,logTop,width,height-logTop,'#eff1f7');
  text('시간순 경기 기록',22,logTop+30,21,800,ink);
  text(games.length+'경기',410,logTop+30,17,700,purple,'right');
  y=logTop+56;
  for(const g of games){
    rect(12,y,408,g.height-12,'#fff',16);
    rect(26,y+12,g.badge,31,'#31344d',8);
    text(g.court,26+g.badge/2,y+28,17,750,'#fff','center',g.badge-14);
    const timeY=y+(g.stacked?62:28);
    text(g.time,g.stacked?26:38+g.badge,timeY,18,700,ink,'left',g.stacked?284:272-g.badge);
    text(g.duration,405,timeY,16,600,'#555d70','right',80);
    const top=y+g.metaHeight;
    if(!g.wide)text('VS',216,top+25,15,800,'#656981','center');
    g.sides.forEach((names,i)=>{
      const fill=i?'#e1f6f1':'#efecff', color=i?'#08584c':'#3d2d91';
      if(g.wide){
        const row=top+(i?g.sideHeights[0]+8:0);
        rect(26,row,380,g.sideHeights[i],fill,10);
        text(i?'B팀':'A팀',41,row+23,16,750,color);
        names.forEach((name,j)=>text(name,92,row+23+j*30,21,750,color,'left',298));
      }else{
        const x=i?239:26;
        rect(x,top,167,50,fill,10);
        text(names[0],x+83.5,top+25,21,750,color,'center',150);
      }
    });
    y+=g.height;
  }
  return logTop/height;
}

async function makeImage(r){
  const art=new Image();
  art.src='shuttle-flight.png';
  try{await art.decode()}catch{ /* The card also works without the illustration. */ }
  const canvas=document.createElement('canvas');
  const logPosition=drawReport(canvas,r,art.naturalWidth?art:null);
  return new Promise((resolve,reject)=>canvas.toBlob(blob=>{
    if(blob)resolve({blob,logPosition});
    else reject(Error('이미지를 만들 수 없어요.'));
  },'image/png'));
}

export async function openReport(s,modal,icon){
  const r=sessionReport(s);
  if(!r){
    modal('모임 종료 리포트','<p class="modal-copy">아직 종료된 경기가 없어요. 코트에서 경기를 종료하면 리포트를 만들 수 있어요.</p><a class="btn primary wide" href="#board" data-action="close">대진 보드로 이동</a>');
    return;
  }
  const message=reportText(r), {playing}=r;
  modal('모임 종료 리포트',
    '<div class="report-body">'+
      '<div class="report-note"><span>'+(playing?'진행 중인 '+playing+'경기 제외':'등록한 이름으로 공유돼요.')+'</span>'+
        '<button type="button" id="report-jump" hidden>경기 기록 ↓</button></div>'+
      '<div class="report-preview" role="region" aria-label="리포트 미리보기" tabindex="0"><p>이미지를 만드는 중이에요.</p></div>'+
      '<div class="report-actions">'+
        '<button class="btn" type="button" id="report-copy">'+icon('copy',17)+'문구 복사</button>'+
        '<a class="btn primary" id="report-save" hidden>'+icon('download',17)+'이미지 저장</a>'+
        '<button type="button" class="btn primary" id="report-share" hidden>'+icon('share',17)+'공유</button>'+
      '</div>'+
      '<p role="status" class="report-feedback"></p>'+
    '</div>');
  const dialog=document.querySelector('#modal');
  const preview=dialog.querySelector('.report-preview');
  const status=dialog.querySelector('.report-feedback');
  const jump=dialog.querySelector('#report-jump');
  const save=dialog.querySelector('#report-save');
  const share=dialog.querySelector('#report-share');
  const showText=()=>{
    jump.hidden=true;
    const area=document.createElement('textarea');
    area.readOnly=true;
    area.value=message;
    area.setAttribute('aria-label','리포트 문구');
    preview.replaceChildren(area);
    return area;
  };
  dialog.querySelector('#report-copy').onclick=async()=>{
    try{
      await navigator.clipboard.writeText(message);
      status.textContent='리포트 문구를 복사했어요.';
    }catch{
      const area=showText();
      area.focus();
      area.select();
      status.textContent='선택된 문구를 직접 복사해 주세요.';
    }
  };
  try{
    const {blob,logPosition}=await makeImage(r);
    if(!preview.isConnected || !dialog.open)return;
    const url=URL.createObjectURL(blob);
    dialog.addEventListener('close',()=>URL.revokeObjectURL(url),{once:true});
    const img=new Image();
    img.alt=reportSummaryText(r);
    img.src=url;
    await img.decode();
    if(!preview.isConnected || !dialog.open)return;
    if(!preview.querySelector('textarea')){
      // Keep player names at reading size even when a long PNG would scale down.
      const intro=document.createElement('div');
      intro.className='report-intro';
      intro.style.aspectRatio=img.naturalWidth+' / '+(img.naturalHeight*logPosition);
      intro.append(img);
      const log=document.createElement('section');
      log.className='report-log';
      log.innerHTML='<h3>시간순 경기 기록 <span>'+r.matches.length+'경기</span></h3>'+gameList(r.matches);
      preview.replaceChildren(intro,log);
      const logOffset=()=>intro.offsetHeight;
      const nearLog=()=>preview.scrollTop>0 && preview.scrollTop>=Math.min(logOffset(),preview.scrollHeight-preview.clientHeight)-3;
      const updateJump=()=>{
        jump.hidden=!img.isConnected || preview.scrollHeight<=preview.clientHeight;
        jump.textContent=nearLog()?'요약 보기 ↑':'경기 기록 ↓';
      };
      jump.onclick=()=>{preview.scrollTop=nearLog()?0:logOffset()};
      preview.onscroll=updateJump;
      const observer=new ResizeObserver(updateJump);
      observer.observe(preview);
      observer.observe(intro);
      observer.observe(log);
      dialog.addEventListener('close',()=>observer.disconnect(),{once:true});
    }
    save.download=s.date+'_'+s.name.replace(/[\\/:*?"<>|\x00-\x1f]/g,'_')+'_'+r.title+'.png';
    save.href=url;
    save.hidden=false;
    if(!navigator.share || !navigator.canShare || typeof File==='undefined')return;
    const payload={files:[new File([blob],save.download,{type:'image/png'})]};
    if(!navigator.canShare(payload))return;
    save.classList.remove('primary');
    share.hidden=false;
    share.onclick=async()=>{
      try{await navigator.share(payload)}
      catch(err){if(err.name!=='AbortError')status.textContent='이미지를 저장한 뒤 공유해 주세요.'}
    };
  }catch{
    if(!save.hidden)return;
    showText();
    status.textContent='이미지를 만들지 못했어요. 문구를 복사해 주세요.';
  }
}
