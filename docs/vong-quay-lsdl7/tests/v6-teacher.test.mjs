import test from 'node:test';
import assert from 'node:assert/strict';
import * as rules from '../v3-rules.mjs';
import {validateState} from '../validation.mjs';
import fs from 'node:fs';

const students = Array.from({length:24},(_,i)=>({id:'p'+(i+1),name:'Học sinh đầy đủ số '+(i+1)}));
const deck=JSON.parse(fs.readFileSync(new URL('../assets/reference-deck.json',import.meta.url),'utf8'));
const owner=(game,id)=>game.players.find(p=>p.id===id);
function saveAndLoad(game,roster=students){
  const state={version:1,classes:[{id:'7C',name:'7C',students:roster}],decks:[deck],
    selectedClassId:'7C',selectedDeckId:deck.id,settings:{},sessions:{'7C':game}};
  return validateState(JSON.parse(JSON.stringify(state))).sessions['7C'];
}
test('teacher hide excludes one name, persists, and undo restores it',()=>{
  let s=rules.createSessionV3(students);
  s=rules.teacherAdjustPlayer(s,{playerId:'p1',action:'hide'});
  assert.equal(owner(s,'p1').teacherHidden,true);
  assert.equal(rules.nameEntriesV3(s).length,23);
  s=saveAndLoad(s);
  assert.equal(owner(s,'p1').teacherHidden,true);
  s=rules.undo(s);
  assert.equal(owner(s,'p1').teacherHidden,false);
  assert.equal(rules.nameEntriesV3(s).length,24);
});
test('teacher safe removes all tickets and return does not reset game score or credits',()=>{
  let s=rules.createSessionV3(students);
  owner(s,'p1').score=17;
  owner(s,'p1').creditedQuestionIds=['old-q'];
  s=rules.teacherAdjustPlayer(s,{playerId:'p1',action:'weight',weight:8});
  assert.equal(owner(s,'p1').weight,8);
  s=rules.teacherAdjustPlayer(s,{playerId:'p1',action:'safe'});
  assert.equal(owner(s,'p1').safe,true);
  assert.equal(owner(s,'p1').weight,1);
  assert.ok(!rules.nameEntriesV3(s).some(e=>e.id==='p1'));
  s=saveAndLoad(s);
  s=rules.teacherAdjustPlayer(s,{playerId:'p1',action:'return'});
  assert.equal(owner(s,'p1').safe,false);
  assert.equal(owner(s,'p1').weight,1);
  assert.equal(owner(s,'p1').score,17);
  assert.deepEqual(owner(s,'p1').creditedQuestionIds,['old-q']);
  assert.equal(rules.nameEntriesV3(s).length,24);
});
test('teacher can add a pupil between turns while keeping older student IDs',()=>{
  let s=rules.createSessionV3(students);
  const id='p-new';
  s=rules.teacherAddPlayer(s,{id,name:'Nguyễn   Thị  Mai Anh'});
  const roster=[...students,{id,name:'Nguyễn Thị Mai Anh'}];
  assert.equal(s.players.length,25);
  assert.equal(owner(s,id).name,'Nguyễn Thị Mai Anh');
  assert.deepEqual(rules.nameEntriesV3(s).map(p=>p.id).slice(0,24),students.map(p=>p.id));
  assert.equal(saveAndLoad(s,roster).players.length,25);
});
test('teacher cannot manipulate a committed or spinning turn or create invalid eight-ticket odds',()=>{
  let s=rules.createSessionV3(students.slice(0,9));
  assert.throws(()=>rules.teacherAdjustPlayer(s,{playerId:'p1',action:'weight',weight:8}),/Dưới 10/);
  s=rules.beginNameDraw(s,{rng:()=>0});
  assert.throws(()=>rules.teacherAdjustPlayer(s,{playerId:'p1',action:'hide'}),/kết thúc lượt/);
  assert.throws(()=>rules.teacherAddPlayer(s,{id:'p-new',name:'Nguyễn Văn A'}),/kết thúc lượt/);
});
