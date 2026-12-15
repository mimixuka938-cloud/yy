import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as rules from '../v3-rules.mjs';
import {validateState} from '../validation.mjs';

const students=Array.from({length:24},(_,i)=>({
  id:'student-'+i,name:'Họ và tên học sinh số '+(i+1),archived:false
}));
const deck=JSON.parse(fs.readFileSync(new URL('../assets/reference-deck.json',import.meta.url),'utf8'));
const nameTickets=game=>rules.nameEntriesV3(game).reduce((sum,item)=>sum+item.weight,0);
const safeNames=game=>game.players.filter(p=>p.safe&&!p.absent&&!p.archived).map(p=>p.name);
const validate=game=>{
  const state={version:1,classes:[{id:'7C',name:'7C',students}],decks:[deck],
   selectedClassId:'7C',selectedDeckId:deck.id,settings:{},sessions:{'7C':game}};
  return validateState(JSON.parse(JSON.stringify(state))).sessions['7C'];
};

test('Safe list is derived from exact full names; returning ONE is one ticket without score loss',()=>{
 let game=rules.createSessionV3(students);
 game.players[0].score=18;game.players[1].score=15;
 game=rules.teacherAdjustPlayer(game,{playerId:'student-0',action:'safe'});
 game=rules.teacherAdjustPlayer(game,{playerId:'student-1',action:'safe'});
 assert.equal(rules.nameEntriesV3(game).length,22);
 assert.deepEqual(safeNames(game),students.slice(0,2).map(x=>x.name));
 game=rules.teacherRestoreSafePlayers(game,{playerIds:['student-0']});
 assert.equal(rules.nameEntriesV3(game).length,23);
 assert.equal(nameTickets(game),23);
 assert.equal(game.players[0].safe,false);
 assert.equal(game.players[0].weight,1);
 assert.equal(game.players[0].score,18);
 assert.deepEqual(safeNames(game),[students[1].name]);
 game=validate(game);
 assert.equal(game.players[0].safe,false);
 game=rules.undo(game);
 assert.equal(game.players[0].safe,true);
 assert.equal(game.players[0].score,18);
});

test('Teacher can return ALL safe pupils with one undo and scores intact',()=>{
 let game=rules.createSessionV3(students);
 game.players[0].score=17;
 for(const id of ['student-0','student-1','student-2']){
   game=rules.teacherAdjustPlayer(game,{playerId:id,action:'safe'});
 }
 const restored=rules.teacherRestoreSafePlayers(game,{playerIds:game.players.filter(p=>p.safe).map(p=>p.id)});
 assert.equal(restored.players.filter(p=>p.safe).length,0);
 assert.equal(rules.nameEntriesV3(restored).length,24);
 assert.equal(restored.players[0].score,17);
 const back=rules.undo(restored);
 assert.equal(back.players.filter(p=>p.safe).length,3);
 assert.equal(back.players[0].score,17);
 assert.equal(validate(restored).players.length,24);
});

test('Returning a safe pupil with an unfinished recall task does not silently skip that task',()=>{
 let game=rules.createSessionV3(students);
 game=rules.teacherAdjustPlayer(game,{playerId:'student-0',action:'safe'});
 game.tasks.push({id:'pending-1',playerId:'student-0',status:'pending',
   terms:[{id:'term-1',term:'Từ khóa'}]});
 game=rules.teacherRestoreSafePlayers(game,{playerIds:['student-0']});
 assert.equal(game.players[0].safe,false);
 assert.equal(game.players[0].onBoard,true);
 assert.equal(rules.nameEntriesV3(game).some(p=>p.id==='student-0'),false);
 assert.equal(game.tasks[0].status,'pending');
});
test('Restoring is forbidden mid-turn or for non-safe pupils',()=>{
 let game=rules.createSessionV3(students);
 assert.throws(()=>rules.teacherRestoreSafePlayers(game,{playerIds:['student-0']}),/đã an toàn/);
 game=rules.teacherAdjustPlayer(game,{playerId:'student-0',action:'safe'});
 game=rules.beginNameDraw(game,{rng:()=>0.1});
 assert.throws(()=>rules.teacherRestoreSafePlayers(game,{playerIds:['student-0']}),/hoàn thành lượt/);
});
