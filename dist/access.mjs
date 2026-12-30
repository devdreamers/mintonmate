import {unlockBoard, vaultKey, legacyKey} from './vault.mjs';
import {example} from './model.mjs';

const $=id=>document.getElementById(id);
const form=$('login'), password=$('password'), confirmation=$('confirmation');
const error=$('login-error'), submit=$('login-button');
const logoutKey='minton-lightning.logout';
const room=new URLSearchParams(location.search).get('view');
const viewing=room!==null;
let create, unlocked=false;

function showLogin(){
  if(!globalThis.crypto?.subtle){
    $('login-info').textContent='비밀번호를 사용하려면 HTTPS 주소로 열어 주세요.';
    return;
  }
  if(viewing){
    $('login-title').textContent='공유 모임 보기';
    $('login-info').textContent='운영자가 알려 준 공유 비밀번호를 입력해 주세요.';
    $('password-label').textContent='공유 비밀번호';
    password.placeholder='공유 비밀번호 입력';
    password.autocomplete='off';
    submit.textContent='모임 보기';
    $('login-help').textContent='대진과 경기 기록을 읽기 전용으로 볼 수 있어요.';
    form.hidden=false;
    return;
  }
  try{
    create=localStorage.getItem(vaultKey)===null;
    const existing=create && localStorage.getItem(legacyKey)!==null;
    $('login-title').textContent=create?'비밀번호 설정':'로그인';
    $('login-info').textContent=create?
      '이 브라우저에서 사용할 비밀번호를 정해 주세요.'+(existing?' 저장된 모임은 그대로 유지돼요.':''):
      '이 브라우저에 설정한 비밀번호를 입력해 주세요.';
    form.reset();
    password.autocomplete=create?'new-password':'current-password';
    password.placeholder=create?'8자 이상 입력':'비밀번호 입력';
    $('confirm-field').hidden=!create;
    confirmation.required=create;
    submit.textContent=create?'설정하고 시작하기':'로그인';
    $('login-help').textContent=create?'비밀번호를 잊으면 기록을 복구할 수 없어요.':'모임과 기록의 원본은 이 브라우저에 저장돼요.';
    form.hidden=false;
  }catch{
    $('login-info').textContent='브라우저 저장 공간을 사용할 수 없어요. 사이트 데이터 저장을 허용해 주세요.';
  }
}

$('show-password').onclick=()=>{
  const show=password.type==='password';
  password.type=confirmation.type=show?'text':'password';
  $('show-password').setAttribute('aria-pressed',String(show));
};
form.addEventListener('input',()=>{error.textContent=''});
form.addEventListener('submit',async ev=>{
  ev.preventDefault();
  if(submit.disabled)return;
  if(create && password.value!==confirmation.value){
    error.textContent='두 비밀번호가 일치하지 않아요.';
    confirmation.focus();
    return;
  }
  error.textContent='';
  submit.disabled=true;
  password.readOnly=confirmation.readOnly=true;
  try{
    const store=viewing?
      await (await import('./sharing.mjs')).openShare(room,password.value):
      await unlockBoard(localStorage,password.value,create,()=>{
      const initial=example();
      return {active:initial.id,sessions:[initial]};
    });
    form.reset();
    const {startBoard}=await import('./app.mjs');
    await startBoard(store);
    unlocked=true;
    document.body.classList.remove('locked');
    document.querySelector('header').hidden=false;
    $('app').focus({preventScroll:true});
  }catch(err){
    error.textContent=err.name==='QuotaExceededError'?'저장 공간이 부족해요. 기존 기록은 그대로 보관했어요.':
      err.name==='Error'?err.message:'기록을 열 수 없어요. 새로고침 후 다시 시도해 주세요.';
    password.readOnly=confirmation.readOnly=false;
    submit.disabled=false;
    if(!create)password.select();
  }
});

function lock(){
  document.body.hidden=true;
  location.reload();
}
$('logout').onclick=()=>{
  if(viewing){lock();return}
  try{localStorage.setItem(logoutKey,crypto.randomUUID())}finally{lock()}
};
window.addEventListener('storage',ev=>{
  if(viewing)return;
  if(unlocked && (ev.key===logoutKey || ev.key===null))lock();
  if(!unlocked && !submit.disabled && (ev.key===null || (ev.key===vaultKey && (ev.newValue===null)!==create)))showLogin();
});
window.addEventListener('pagehide',()=>{if(unlocked)document.body.hidden=true});
window.addEventListener('pageshow',ev=>{if(ev.persisted)lock()});
showLogin();
