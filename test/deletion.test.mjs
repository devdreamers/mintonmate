import test from 'node:test';
import assert from 'node:assert/strict';
import {addPlayers,session,deleteSession,deletePlayer,deletionDetails,fixtures,waiting,saveFixture,counts} from '../dist/model.mjs';
import {sessionReport,sessionSummary,recordSections,reportText,reportPreview} from '../dist/records.mjs';
import {matchList,gameDisplay} from '../dist/match-list.mjs';
import {participantGrid} from '../dist/club-board.mjs';

test('deleting only the targeted meeting and returning to an empty list after the last',()=>{
  const db={sessions:['one','two','three'].map(name=>session(name,1,'2026-12-30'))};
  const [a,b,c]=db.sessions;
  addPlayers(a,['참가자']);
  db.active=b.id;
  deleteSession(db,c.id);
  assert.deepEqual(db,{sessions:[a,b],active:b.id});
  deleteSession(db,b.id);
  assert.deepEqual(db,{sessions:[a],active:a.id});
  assert.throws(()=>deleteSession(db,'missing'));
  assert.equal(db.sessions.length,1);
  deleteSession(db,a.id);
  assert.deepEqual(db,{sessions:[],active:null});
});

test('only deletion erases the registration from records, including 0-game players',()=>{
  const s=session('모임',1,'2026-12-30');
  addPlayers(s,['수정전','수정후','귀가']);
  addPlayers(s,['늦참'],'D',{expected:true});
  const [wrong,valid,left,late]=s.players;
  left.left=true;
  assert.equal(sessionSummary(s).participants,3);
  assert.match(participantGrid(s,{state:'all',grade:'all',sort:'wait'}),/aria-label="수정전 참가자 삭제"/);
  deletePlayer(s,wrong.id);
  deletePlayer(s,late.id);
  assert.deepEqual(s.players,[valid,left]);
  assert.equal(sessionSummary(s).participants,2);
  deletePlayer(s,left.id);
  assert.equal(sessionSummary(s).participants,1);
  assert.throws(()=>deletePlayer(s,wrong.id));
  assert.deepEqual(s.players,[valid]);
  addPlayers(s,['수정전']);
  assert.notEqual(s.players.at(-1).id,wrong.id);
});

test('removing a player clears all links, including recorded and void games, without adding or changing other games',()=>{
  const s=session('모임',2,'2026-12-30');
  addPlayers(s,['오기입','민준','지호','소희','시우','준호','서현','예지']);
  const [a,b,c,d,e,f,g,h]=s.players.map(p=>p.id);
  const bad=[[a,b],[c,d]],good=[[e,f],[g,h]];
  saveFixture(s,bad);
  saveFixture(s,good);
  const other=structuredClone(s.fixtures[1]);
  const match=(teams,status,court=0)=>({id:crypto.randomUUID(),teams,status,court:s.courts[court].id,courtName:s.courts[court].name,start:1234,end:2345});
  s.matches=[match(bad,'done'),match(bad,'void'),match(bad,'live'),{...match(good,'done'),rotationBench:[a,b]},{...match(good,'live',1),rotationBench:a}];
  assert.deepEqual(deletionDetails(s,a),{queued:1,playing:1,completed:1,voided:1});
  assert.deepEqual(deletionDetails(s),{queued:2,playing:2,completed:2,voided:1});
  deletePlayer(s,a);
  assert.deepEqual(s.matches.map(m=>m.teams),[good,good]);
  assert.deepEqual(s.matches[0].rotationBench,[b]);
  assert.equal(s.matches[1].rotationBench,undefined);
  assert.deepEqual(s.fixtures,[other]);
  assert.equal(counts(s).get(e),1);
  assert.equal(counts(s).has(b),false);
  assert.equal(waiting(s).length,3);
  assert.ok(!JSON.stringify(s).includes(a));
  const report=sessionReport(s);
  const html=recordSections(s,{sort:'few',player:'',order:'first'})+reportText(report)+reportPreview(report)+matchList(s)+gameDisplay(s);
  assert.doesNotMatch(html,/오기입|이름 미상/);
  assert.equal(report.matches.length,1);
  assert.equal(sessionSummary(s).participants,7);
});

test('removing a misspelled player also handles old saved nextTeams',()=>{
  const s=session('모임',1,'2026-12-30');
  addPlayers(s,['A','B','C','D']);
  const [a,b,c,d]=s.players.map(p=>p.id);
  s.nextTeams=[[a,b],[c,d]];
  deletePlayer(s,b);
  assert.equal(s.nextTeams,undefined);
  assert.deepEqual(fixtures(s),[]);
});
