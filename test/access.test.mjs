import test from 'node:test';
import assert from 'node:assert/strict';
import {legacyKey,vaultKey} from '../dist/vault.mjs';
import {session,addPlayers} from '../dist/model.mjs';

test('the login screen gates deep links, validates confirmation and opens only after decryption',async()=>{
  const saved=new Map(), els=new Map(), events=new Map(), win=new Map();
  function element(id){
    if(!els.has(id))els.set(id,{
      innerHTML:'',textContent:'',hidden:true,value:'',focus(){},select(){},
      reset(){element('password').value='';element('confirmation').value=''},
      addEventListener(type,fn){events.set(id+':'+type,fn)}
    });
    return els.get(id);
  }
  let reloads=0;
  globalThis.document={getElementById:element,querySelector:q=>element(q.replace(/^#/,'')),
    body:{classList:{remove(){},toggle(){}}},addEventListener(){}};
  globalThis.window={addEventListener:(type,fn)=>win.set(type,fn),matchMedia:()=>({matches:false,addEventListener(){}})};
  globalThis.location={hash:'#history',reload(){reloads++}};
  globalThis.localStorage={getItem:k=>saved.get(k)??null,setItem:(k,v)=>saved.set(k,v),removeItem:k=>saved.delete(k)};
  const s=session('오래된 모임',1,'2026-12-30');
  addPlayers(s,['나래','지수']);
  saved.set(legacyKey,JSON.stringify({active:s.id,sessions:[s]}));
  const submit=()=>events.get('login:submit')({preventDefault(){}});
  const sample=crypto.randomUUID();
  await import('../dist/access.mjs?create');
  assert.equal(element('login').hidden,false);
  assert.equal(element('confirm-field').hidden,false);
  assert.equal(element('app').innerHTML,'');
  element('password').value=sample;
  element('confirmation').value='mismatch';
  await submit();
  assert.match(element('login-error').textContent,/일치하지/);
  assert.equal(saved.has(vaultKey),false);
  element('confirmation').value=sample;
  await submit();
  assert.equal(element('header').hidden,false);
  assert.match(element('app').innerHTML,/오래된 모임/);
  assert.match(element('app').innerHTML,/나래/);
  assert.equal(element('password').value,'');
  assert.equal(saved.has(legacyKey),false);
  element('logout').onclick();
  assert.equal(reloads,1);
  assert.equal(document.body.hidden,true);
  els.clear();
  await import('../dist/access.mjs?return');
  assert.equal(element('login-title').textContent,'로그인');
  assert.equal(element('confirm-field').hidden,true);
  element('password').value=crypto.randomUUID();
  await submit();
  assert.match(element('login-error').textContent,/비밀번호/);
  assert.equal(element('app').innerHTML,'');
  assert.equal(element('header').hidden,true);
  element('password').value=sample;
  await submit();
  assert.match(element('app').innerHTML,/오래된 모임/);
  assert.equal(element('header').hidden,false);
});
