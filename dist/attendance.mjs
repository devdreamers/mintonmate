import {addPlayers,arrive,players,live,ids} from './model.mjs';

export function courtAssignments(s){
  const checkins=new Map(s.players.map(p=>[p.id,p.checkinId]));
  const assignments={};
  for(const game of live(s)){
    for(const id of ids(game)){
      const checkin=checkins.get(id);
      if(Number.isSafeInteger(checkin)){
        assignments[checkin]={match:game.id,court:game.courtName,start:game.start};
      }
    }
  }
  return assignments;
}

export async function fetchAttendance(s){
  const response=await fetch('/api/attendance/'+s.id,{
    method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({title:s.name,date:s.date,capacity:s.capacity||0,
      revision:s.courtRevision||0,assignments:courtAssignments(s),
      roster:players(s).map(p=>p.name),processed:s.players.map(p=>p.checkinId).filter(Number.isSafeInteger)})
  });
  if(!response.ok)throw Error('출석 명단을 불러오지 못했어요. 운영자 계정과 연결 상태를 확인해 주세요.');
  return response.json();
}

export function applyAttendance(s,data){
  s.checkinToken=data.token;
  const seen=new Set(s.players.map(p=>p.checkinId));
  let pending=0;
  for(const entry of data.checkins){
    if(seen.has(entry.id))continue;
    let player=players(s).find(p=>p.name===entry.name && !p.checkinId);
    if(!player){
      if((s.capacity && players(s).length>=s.capacity) || players(s).some(p=>p.name===entry.name)){pending++;continue}
      addPlayers(s,[entry.name],entry.grade,{checkedAt:entry.checked_at});
      player=s.players.at(-1);
    }
    arrive(s,player,entry.checked_at);
    player.checkinId=entry.id;
    seen.add(entry.id);
  }
  s.checkinPending=pending;
}
