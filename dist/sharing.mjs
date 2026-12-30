import {fixtures} from './model.mjs';
import {encode,decode} from './vault.mjs';

const encoder=new TextEncoder();
const urlToken=bytes=>encode(bytes).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
const roomPattern=/^[A-Za-z0-9_-]{43}$/;
const random=n=>crypto.getRandomValues(new Uint8Array(n));

export function viewLink(room,origin=location.origin){
  return new URL('/?view='+room,origin).href;
}

// Share only the selected meeting. Never serialize a vault, administrative
// credentials, retired check-in fields, voided results or other meetings.
export function publicMeeting(s){
  const match=({id,teams,status,court,courtName,start,end})=>({id,teams,status,court,courtName,start,end});
  return {
    id:s.id,name:s.name,date:s.date,mode:s.mode,
    courts:s.courts.map(({id,name})=>({id,name})),
    players:s.players.map(({id,name,grade,expected,left,rest,since})=>({id,name,grade,expected,left,rest,since})),
    matches:s.matches.filter(m=>m.status==='live'||m.status==='done').map(match),
    fixtures:fixtures(s).map(({id,teams,round,game})=>({id,teams,round,game}))
  };
}

async function accessKeys(room,password){
  if(!roomPattern.test(room))throw Error('공유 링크를 다시 확인해 주세요.');
  if(!password.trim())throw Error('공유 비밀번호를 입력해 주세요.');
  const material=await crypto.subtle.importKey('raw',encoder.encode(password),'PBKDF2',false,['deriveBits']);
  const bits=await crypto.subtle.deriveBits({
    name:'PBKDF2',salt:encoder.encode('minton:share:v1:'+room),iterations:600000,hash:'SHA-256'
  },material,512);
  // Only the first half authenticates reads. The AES key stays on the client.
  return {reader:urlToken(new Uint8Array(bits,0,32)),key:encode(new Uint8Array(bits,32,32))};
}

async function cipherParams({key,room,revision},iv){
  const aes=await crypto.subtle.importKey('raw',decode(key),'AES-GCM',false,['encrypt','decrypt']);
  return [{name:'AES-GCM',iv,additionalData:encoder.encode(room+':'+revision)},aes];
}

async function seal(s,share){
  const iv=random(12);
  const payload=encoder.encode(JSON.stringify(publicMeeting(s)));
  const cipher=await crypto.subtle.encrypt(...await cipherParams(share,iv),payload);
  return encode(iv)+'.'+encode(new Uint8Array(cipher));
}

async function request(input){
  const abort=new AbortController();
  const timer=setTimeout(()=>abort.abort(),12000);
  try{
    const response=await fetch('/api/shared-board',{
      method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',credentials:'omit',
      referrerPolicy:'no-referrer',signal:abort.signal,body:JSON.stringify(input)
    });
    if(response.status===403){
      const error=Error('공유 비밀번호가 맞지 않거나 공유가 종료됐어요.');
      error.denied=true;
      throw error;
    }
    if(response.status===413)throw Error('모임 기록이 너무 커서 공유할 수 없어요.');
    if(!response.ok)throw Error('공유 서버에 연결하지 못했어요. 잠시 뒤 다시 시도해 주세요.');
    return await response.json();
  }catch(err){
    if(err.name==='Error')throw err;
    throw Error('네트워크 연결을 확인하고 다시 시도해 주세요.');
  }finally{clearTimeout(timer)}
}

export async function createShare(s,password){
  if(password.trim().length<8)throw Error('공유 비밀번호를 8자 이상 입력해 주세요.');
  const writer=urlToken(random(32));
  const room=urlToken(new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(writer))));
  const {key,reader}=await accessKeys(room,password);
  const share={room,writer,key,revision:1};
  const ack=await request({op:'create',room,token:writer,reader,revision:1,snapshot:await seal(s,share)});
  if(ack.revision!==1)throw Error('공유 링크를 만들지 못했어요.');
  return share;
}

export async function updateShare(s){
  const {room,writer,revision}=s.share;
  if(revision===1)return;
  const ack=await request({op:'update',room,token:writer,revision,snapshot:await seal(s,s.share)});
  if(!(ack.revision>=revision))throw Error('공유 내용이 반영되지 않았어요.');
}

export async function stopShare({room,writer}){
  const ack=await request({op:'stop',room,token:writer});
  if(!ack.stopped)throw Error('공유를 중지하지 못했어요.');
}

export async function openShare(room,password){
  const {reader,key}=await accessKeys(room,password);
  let revision=0;
  const store={
    readOnly:true,
    data:null,
    async refresh(){
      const result=await request({op:'read',room,token:reader,revision});
      if(result.revision===revision && revision>0)return null;
      if(!result.snapshot || !Number.isSafeInteger(result.revision) || result.revision<=revision)
        throw Error('공유 중인 모임을 확인할 수 없어요.');
      const [iv,payload]=result.snapshot.split('.');
      const params=await cipherParams({key,room,revision:result.revision},decode(iv));
      const data=await crypto.subtle.decrypt(...params,decode(payload));
      const session=publicMeeting(JSON.parse(new TextDecoder().decode(data)));
      revision=result.revision;
      store.data={active:session.id,sessions:[session]};
      return store.data;
    }
  };
  await store.refresh();
  return store;
}
