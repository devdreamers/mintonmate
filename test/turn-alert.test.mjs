import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const token=crypto.randomUUID();
const link='/checkin/'+token;
const phone=crypto.randomUUID();

test('returning phone shows the court once per game and closes a cancelled call',async t=>{
  const elements=new Map(),events=new Map();
  const element=key=>{
    if(!elements.has(key))elements.set(key,{classList:{toggle(){}},hidden:true});
    return elements.get(key);
  };
  const dialog=element('#call');
  let alerts=0;
  dialog.showModal=()=>{dialog.open=true;alerts++};
  dialog.close=()=>{dialog.open=false};
  const storage=new Map([['minton.checkin.'+token,phone]]);
  const localStorage={getItem:key=>storage.get(key),setItem:(key,value)=>storage.set(key,value)};
  const document={querySelector:element,hidden:false,addEventListener:(key,handler)=>events.set(key,handler)};
  const window={setInterval:handler=>events.set('poll',handler),addEventListener:(key,handler)=>events.set(key,handler)};
  let turn=null;
  const fetch=async (url,options)=>{
    if(url==='/api/join/'+token)return Response.json({title:'정모',date:'2026-12-30'});
    assert.equal(url,'/api/turn/'+token);
    assert.deepEqual(JSON.parse(options.body),{device:phone});
    return Response.json({name:'은미',turn});
  };
  for(const [key,value] of Object.entries({document,window,location:{pathname:link},localStorage,matchMedia:()=>({matches:false}),fetch})){
    const descriptor=Object.getOwnPropertyDescriptor(globalThis,key);
    Object.defineProperty(globalThis,key,{configurable:true,value});
    t.after(()=>descriptor?Object.defineProperty(globalThis,key,descriptor):delete globalThis[key]);
  }
  await import('../dist/checkin.mjs');
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(element('#court-status').textContent,'배정 대기 중');
  turn={match:crypto.randomUUID(),court:'코트 2',partner:'서연',opponents:['지우','민준']};
  await events.get('poll')();
  assert.equal(alerts,1);
  assert.match(element('#call-title').textContent,/은미/);
  assert.equal(element('#call-court').textContent,'코트 2');
  for(const panel of ['#court-players','#call-players']){
    assert.equal(element(panel).hidden,false);
    assert.equal(element(panel+' .partner').textContent,'서연');
    assert.equal(element(panel+' .opponents').textContent,'지우 · 민준');
  }
  dialog.close();
  turn.partner='서연2';
  await events.get('poll')();
  assert.equal(element('#court-players .partner').textContent,'서연2');
  assert.equal(dialog.open,false);
  await import('../dist/checkin.mjs?reload');
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(alerts,1);
  document.hidden=true;
  turn={match:crypto.randomUUID(),court:'코트 1'};
  await events.get('poll')();
  assert.equal(alerts,1);
  document.hidden=false;
  await events.get('visibilitychange')();
  assert.equal(alerts,2);
  assert.equal(element('#call-court').textContent,'코트 1');
  assert.equal(element('#call-players').hidden,true);
  assert.equal(element('#call-players .partner').textContent,'');
  turn=null;
  await events.get('poll')();
  assert.equal(dialog.open,false);
  assert.equal(element('#court-status').textContent,'배정 대기 중');
  assert.equal(element('#court-players').hidden,true);
});

test('a push wakes the service worker and opens the matching check-in page',async()=>{
  const events=new Map(),notifications=[];
  const url='https://minton.example'+link;
  const endpoint='https://web.push.apple.com/12345';
  let opened;
  const self={
    registration:{scope:url,pushManager:{getSubscription:async()=>({endpoint})},
      showNotification:(title,options)=>notifications.push({title,...options})},
    clients:{matchAll:async()=>[],openWindow:target=>{opened=target}},
    addEventListener:(key,handler)=>events.set(key,handler)
  };
  const fetch=async (path,options)=>{
    assert.equal(path,'/api/turn/'+token);
    assert.deepEqual(JSON.parse(options.body),{subscription:endpoint});
    return Response.json({turn:{match:crypto.randomUUID(),court:'코트 2',partner:'서연',opponents:['지우','민준']}});
  };
  runInNewContext(readFileSync(new URL('../dist/turn-worker.js',import.meta.url),'utf8'),{self,URL,fetch,AbortSignal});
  let work;
  const waitUntil=promise=>{work=promise};
  events.get('push')({waitUntil});
  await work;
  assert.equal(notifications.length,1);
  assert.match(notifications[0].title,/코트 2/);
  assert.equal(notifications[0].body,'내 파트너 서연\n상대 팀 지우 · 민준');
  events.get('notificationclick')({notification:{...notifications[0],close(){}},waitUntil});
  await work;
  assert.equal(opened,url);
});

test('first-time mobile check-in opts in from a button and can disable pushes',async t=>{
  const elements=new Map(),storage=new Map(),requests=[];
  const element=key=>{
    if(!elements.has(key))elements.set(key,{
      classList:{toggle(){}},hidden:true,querySelector:element,
      setAttribute(name,value){this[name]=value},getAttribute(name){return this[name]}
    });
    return elements.get(key);
  };
  const document={querySelector:element,hidden:false,addEventListener(){}};
  const window={setInterval(){},addEventListener(){},PushManager:{},Notification:{}};
  const localStorage={getItem:key=>storage.get(key),setItem:(key,value)=>storage.set(key,value)};
  const Notification={permission:'default',requestPermission:async()=>{Notification.permission='granted';return 'granted'}};
  let subscribed=false;
  const subscription={endpoint:'https://web.push.apple.com/hello',unsubscribe:async()=>{subscribed=false}};
  const pushManager={
    getSubscription:async()=>subscribed?subscription:null,
    subscribe:async options=>{
      assert.equal(Notification.permission,'granted');
      assert.equal(options.userVisibleOnly,true);
      subscribed=true;
      return subscription;
    }
  };
  const navigator={userAgent:'iPhone',standalone:true,serviceWorker:{
    register:async (path,options)=>{
      assert.equal(path,'/turn-worker.js');
      assert.equal(options.scope,link);
    },ready:Promise.resolve({pushManager})
  }};
  const fetch=async (url,opts)=>{
    if(!opts.body)return Response.json({title:'정모',date:'2026-12-30'});
    const body=JSON.parse(opts.body);
    requests.push({url,body});
    return Response.json({name:'은미',turn:null,publicKey:body.setup?'AQID':undefined,subscribed});
  };
  class FormData extends Map{
    constructor(){super([['name','은미'],['grade','C']])}
  }
  const globals={document,window,navigator,location:{pathname:link},localStorage,Notification,FormData,fetch};
  for(const [key,value] of Object.entries(globals)){
    const descriptor=Object.getOwnPropertyDescriptor(globalThis,key);
    Object.defineProperty(globalThis,key,{configurable:true,value});
    t.after(()=>descriptor?Object.defineProperty(globalThis,key,descriptor):delete globalThis[key]);
  }
  await import('../dist/checkin.mjs?first');
  const form=element('#checkin-form'),toggle=element('#push-toggle');
  assert.equal(form.hidden,false);
  await form.onsubmit({preventDefault(){}});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(form.hidden,true);
  assert.equal(toggle.hidden,false);
  assert.equal(Notification.permission,'default');
  assert.equal(requests[0].body.name,'은미');
  assert.equal(requests[0].body.device,storage.get('minton.checkin.'+token));
  await toggle.onclick();
  assert.equal(requests.at(-1).body.endpoint,subscription.endpoint);
  assert.equal(toggle.textContent,'휴대폰 알림 끄기');
  await toggle.onclick();
  assert.equal(requests.at(-1).body.endpoint,null);
  assert.equal(subscribed,false);
});
