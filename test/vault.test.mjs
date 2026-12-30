import test from 'node:test';
import assert from 'node:assert/strict';
import {unlockBoard,vaultKey,legacyKey} from '../dist/vault.mjs';
import {session,addPlayers,deletePlayer,deleteSession} from '../dist/model.mjs';

function local(){
  const map=new Map();
  return {
    getItem:k=>map.get(k)??null,
    setItem:(k,v)=>map.set(k,v),
    removeItem:k=>map.delete(k)
  };
}
const pass=crypto.randomUUID();
function initial(){
  const s=session('비공개모임',2,'2026-12-30');
  addPlayers(s,['삭제할사람','남는사람']);
  return {active:s.id,sessions:[s]};
}

test('first sign-in protects existing boards and preserves the deleted state across logins',async()=>{
  const storage=local(),original=initial();
  storage.setItem(legacyKey,JSON.stringify(original));
  await assert.rejects(unlockBoard(storage,'too',true,initial),/8자/);
  assert.equal(storage.getItem(legacyKey),JSON.stringify(original));
  const store=await unlockBoard(storage,pass,true,()=>assert.fail());
  assert.deepEqual(store.data,original);
  assert.equal(storage.getItem(legacyKey),null);
  const secured=storage.getItem(vaultKey);
  for(const value of [pass,'비공개모임','남는사람'])assert.ok(!secured.includes(value));
  await assert.rejects(unlockBoard(storage,'wrong-value',false),/비밀번호/);
  await assert.rejects(unlockBoard(storage,'another-value',true,initial),/다시|새로고침/);
  assert.equal(storage.getItem(vaultKey),secured);
  const next=structuredClone(store.data),s=next.sessions[0];
  deletePlayer(s,s.players[0].id);
  await store.save(next);
  assert.notEqual(JSON.parse(secured).iv,JSON.parse(storage.getItem(vaultKey)).iv);
  const again=await unlockBoard(storage,pass,false);
  assert.deepEqual(again.data,next);
  deleteSession(next,next.active);
  await again.save(next);
  assert.deepEqual((await unlockBoard(storage,pass,false)).data,{active:null,sessions:[]});
});

test('an outdated tab cannot restore deleted registrations',async()=>{
  const storage=local();
  const a=await unlockBoard(storage,pass,true,initial);
  const b=await unlockBoard(storage,pass,false);
  const next=structuredClone(a.data);
  deleteSession(next,next.active);
  assert.equal(await a.save(next),true);
  assert.equal(await b.save(b.data),false);
  assert.deepEqual(await b.refresh(),next);
  assert.deepEqual(b.data,next);
});

test('failed migration and invalid stored data never replace existing records',async()=>{
  const storage=local();
  const original=JSON.stringify(initial());
  storage.setItem(legacyKey,original);
  const fail={...storage,setItem(){throw Error('quota')}};
  await assert.rejects(unlockBoard(fail,pass,true,initial),/quota/);
  assert.equal(storage.getItem(legacyKey),original);
  assert.equal(storage.getItem(vaultKey),null);
  storage.setItem(legacyKey,'{}');
  await assert.rejects(unlockBoard(storage,pass,true,initial),/모임을 읽을 수 없어요/);
  assert.equal(storage.getItem(legacyKey),'{}');
});
