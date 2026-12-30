// The password and key live only in the unlocked page. Each write replaces the
// complete browser-local board with a freshly encrypted snapshot.
export const vaultKey='minton-lightning.vault.v1';
export const legacyKey='minton-lightning.v1';
const encoder=new TextEncoder();
const random=n=>crypto.getRandomValues(new Uint8Array(n));
export function encode(bytes){
  let binary='';
  for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
  return btoa(binary);
}
export const decode=text=>Uint8Array.from(atob(text),c=>c.charCodeAt(0));

async function derive(password,salt){
  const material=await crypto.subtle.importKey('raw',encoder.encode(password),'PBKDF2',false,['deriveKey']);
  return crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',iterations:600000,salt:decode(salt)},
    material,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
async function encrypt(data,key,salt){
  const iv=random(12);
  const payload=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,encoder.encode(JSON.stringify(data)));
  return JSON.stringify({salt,iv:encode(iv),payload:encode(new Uint8Array(payload))});
}
function parseBoard(raw){
  const board=JSON.parse(raw);
  if(!Array.isArray(board?.sessions))throw Error('저장된 모임을 읽을 수 없어요. 기존 기록은 그대로 보관했어요.');
  return board;
}
async function decrypt(raw,key){
  const {iv,payload}=JSON.parse(raw);
  let plain;
  try{
    plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:decode(iv)},key,decode(payload));
  }catch{throw Error('비밀번호가 맞지 않거나 저장된 기록이 손상됐어요.')}
  return parseBoard(new TextDecoder().decode(plain));
}

function exclusive(fn){
  return globalThis.navigator?.locks?.request ? navigator.locks.request(vaultKey,fn) : fn();
}

export async function unlockBoard(storage,password,create,initial){
  let snapshot=storage.getItem(vaultKey);
  if(create!==(snapshot===null))throw Error('로그인 설정이 바뀌었어요. 페이지를 새로고침해 주세요.');
  if(!password.trim())throw Error('비밀번호를 입력해 주세요.');
  if(create && password.length<8)throw Error('비밀번호는 8자 이상으로 정해 주세요.');
  const salt=create?encode(random(16)):JSON.parse(snapshot).salt;
  const key=await derive(password,salt);
  let data;
  if(create){
    const legacy=storage.getItem(legacyKey);
    data=legacy===null ? initial() : parseBoard(legacy);
    const secured=await encrypt(data,key,salt);
    // Keep the existing copy until a verified replacement has been persisted.
    await decrypt(secured,key);
    await exclusive(()=>{
      if(storage.getItem(vaultKey)!==null || storage.getItem(legacyKey)!==legacy)
        throw Error('다른 탭에서 설정이 바뀌었어요. 새로고침해 주세요.');
      storage.setItem(vaultKey,secured);
      snapshot=secured;
      if(legacy!==null)storage.removeItem(legacyKey);
    });
  }else{
    data=await decrypt(snapshot,key);
  }
  return {
    data,
    async usesPassword(candidate){
      const alternative=await derive(candidate,salt);
      try{await decrypt(snapshot,alternative);return true}
      catch{return false}
    },
    async save(next){
      const expected=snapshot;
      const secured=await encrypt(next,key,salt);
      return exclusive(()=>{
        if(storage.getItem(vaultKey)!==expected)return false;
        storage.setItem(vaultKey,secured);
        snapshot=secured;
        this.data=next;
        return true;
      });
    },
    async refresh(){
      // An unlocked tab must never apply an older snapshot after a newer edit.
      return exclusive(async()=>{
        const latest=storage.getItem(vaultKey);
        if(latest===snapshot)return null;
        if(!latest || JSON.parse(latest).salt!==salt)throw Error('다시 로그인해 주세요.');
        const updated=await decrypt(latest,key);
        if(storage.getItem(vaultKey)!==latest)return this.data;
        snapshot=latest;
        this.data=updated;
        return updated;
      });
    }
  };
}
