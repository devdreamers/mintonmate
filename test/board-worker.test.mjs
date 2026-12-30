import test from 'node:test';
import assert from 'node:assert/strict';
import {handle} from '../worker/board.mjs';

const owner='owner@example.test';
function open(path,email,method='GET'){
  const request=new Request('https://minton.example'+path,{
    method,headers:email?{'oai-authenticated-user-email':email}:{}
  });
  return handle(request,{BOARD_OWNER_EMAIL:owner},name=>new Response(name));
}

test('the board still requires the owner and retired links cannot serve a check-in page',async()=>{
  assert.equal(open('/').status,302);
  assert.equal(open('/index.html','guest@example.test').status,403);
  assert.equal(await open('/',owner).text(),'index.html');
  const token=crypto.randomUUID();
  for(const path of ['/checkin/'+token,'/checkin.html','/api/manifest/'+token,'/api/join/'+token]){
    assert.equal(open(path).status,410);
  }
  for(const route of ['join','turn','attendance']){
    assert.equal(open('/api/'+route+'/'+token,owner,'POST').status,410);
  }
});
