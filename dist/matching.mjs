export const modes = {
  social: '새 얼굴 우선',
  partner: '새 파트너 우선',
  queue: '대기 순서 우선',
  rotation: '9명·2코트 순환 휴식'
};
export function modeOf(session) {
  return Object.hasOwn(modes, session.mode) ? session.mode : 'social';
}

const pairKey = (a,b) => a < b ? a+'|'+b : b+'|'+a;
const never = Object.freeze({partner:0, opponent:0, total:0});
export function encounterLog(matches) {
  const pairs = new Map();
  for (const match of matches) {
    if (match.status !== 'done') continue;
    for (const {a,b,role} of teamPairs(match.teams)) {
      const key = pairKey(a,b);
      const record = pairs.get(key) || {partner:0, opponent:0, total:0};
      record[role]++;
      record.total++;
      pairs.set(key,record);
    }
  }
  return (a,b) => pairs.get(pairKey(a,b)) || never;
}
export function teamPairs([[a,b],[c,d]]) {
  return [
    {a,b,role:'partner'}, {a:c,b:d,role:'partner'},
    {a,b:c,role:'opponent'}, {a,b:d,role:'opponent'},
    {a:b,b:c,role:'opponent'}, {a:b,b:d,role:'opponent'}
  ];
}

function compare(a,b) {
  for (let i=0;i<a.length;i++) if (a[i]!==b[i]) return a[i]-b[i];
  return 0;
}
function shuffle(list) {
  const result=list.slice();
  for(let i=result.length-1;i>0;i--){
    const j=Math.floor(Math.random()*(i+1));
    [result[i],result[j]]=[result[j],result[i]];
  }
  return result;
}

export function schedule(queue, courtCount, previousMatches, mode) {
  // A higher game count can never displace a lower one, even in social mode.
  const slots=courtCount*4;
  const cutoff=queue[slots-1].games;
  const pool=mode==='queue' ? queue.slice(0,slots) : queue.filter(p=>p.games<=cutoff);
  const record=encounterLog(previousMatches);
  const profile=new Map(queue.map((p,rank)=>[p.id,{...p,rank}]));
  const zero=[0,0,0,0,0,0,0,0];
  const add=(a,b)=>a.map((n,i)=>n+b[i]);
  function group(four) {
    const [a,b,c,d]=four;
    const layouts=[[[a,b],[c,d]],[[a,c],[b,d]],[[a,d],[b,c]]];
    // All six relationships count as meetings regardless of the side of the net.
    const contacts=teamPairs(layouts[0]).map(p=>record(p.a,p.b));
    const repeats=contacts.filter(r=>r.total>0).length;
    const frequency=contacts.reduce((sum,r)=>sum+r.total*r.total,0);
    const games=four.reduce((sum,id)=>sum+profile.get(id).games,0);
    const wait=four.reduce((sum,id)=>sum+profile.get(id).rank,0);
    let best;
    for(const teams of layouts){
      const partner=teams.map(([x,y])=>record(x,y).partner);
      const same=partner.filter(n=>n>0).length;
      const sameFrequency=partner.reduce((sum,n)=>sum+n*n,0);
      const opponents=teamPairs(teams).slice(2).reduce((sum,p)=>sum+record(p.a,p.b).opponent**2,0);
      const strength=teams.map(t=>t.reduce((sum,id)=>sum+profile.get(id).level,0));
      const balance=Math.abs(strength[0]-strength[1]);
      const priorities=mode==='partner' ? [same,sameFrequency,repeats,frequency] : [repeats,frequency,same,sameFrequency];
      const score=[games,...priorities,opponents,balance,wait];
      if (!best || compare(score,best.score)<0) best={teams,score};
    }
    return best;
  }

  if(pool.length<=12) {
    // Exact set packing. Skipping an available player is allowed when slots are limited.
    const ranked=pool.map(p=>p.id), memo=new Map(), groups=new Map();
    function solve(mask,count) {
      if(!count) return {score:zero, groups:[]};
      const key=mask*4+count;
      if(memo.has(key))return memo.get(key);
      const available=[];
      for(let i=0;i<ranked.length;i++) if(mask & (1<<i))available.push(i);
      const [first,...others]=available;
      const rest=mask^(1<<first);
      let best=available.length>4*count ? solve(rest,count) : null;
      for(let i=0;i<others.length-2;i++)for(let j=i+1;j<others.length-1;j++)for(let k=j+1;k<others.length;k++){
        const indices=[first,others[i],others[j],others[k]];
        const quartet=(1<<first)|(1<<others[i])|(1<<others[j])|(1<<others[k]);
        if(!groups.has(quartet)) groups.set(quartet,group(indices.map(n=>ranked[n])));
        const choice=groups.get(quartet), tail=solve(mask^quartet,count-1);
        const score=add(choice.score,tail.score);
        if(!best || compare(score,best.score)<0) best={score,groups:[choice.teams,...tail.groups]};
      }
      memo.set(key,best);
      return best;
    }
    return solve((1<<ranked.length)-1,courtCount).groups;
  }

  // Bound work at larger club sizes. Preserve the required lower-count tier in every draw.
  const required=pool.filter(p=>p.games<cutoff).map(p=>p.id);
  const tied=pool.filter(p=>p.games===cutoff).map(p=>p.id);
  const needed=slots-required.length;
  let best;
  for(let trial=0;trial<Math.min(160,48+courtCount*8);trial++){
    const selected=trial===0?tied.slice(0,needed):shuffle(tied).slice(0,needed);
    const candidates=shuffle([...required,...selected]);
    let score=zero;const groups=[];
    for(let i=0;i<slots;i+=4){
      const choice=group(candidates.slice(i,i+4));
      score=add(score,choice.score);groups.push(choice.teams);
    }
    if(!best || compare(score,best.score)<0)best={score,groups};
  }
  return best.groups;
}
