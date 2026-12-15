import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as r from '../v3-rules.mjs';
import {validateState} from '../validation.mjs';

const deck=JSON.parse(fs.readFileSync(new URL('../assets/reference-deck.json',import.meta.url),'utf8'));
const questions=deck.questions.slice(0,12);
const students=Array.from({length:20},(_,i)=>({id:'s'+i,name:'Học sinh lớp 7C số '+i,archived:false}));
const get=(game,id='s0')=>game.players.find(p=>p.id===id);
function create(){return r.createSessionV3(students,{events:false,packSize:1,taskMode:'legacy'});}
function saveLoad(game){
 const state={version:1,classes:[{id:'7C',name:'7C',students}],decks:[deck],
   selectedClassId:'7C',selectedDeckId:deck.id,settings:{},sessions:{'7C':game}};
 return validateState(JSON.parse(JSON.stringify(state))).sessions['7C'];
}
function startNames(game,{mode='single'}={}){
 game=r.beginNameDraw(game,{mode,rng:()=>.01});
 game=r.resolvePending(game);
 return r.acknowledgeNames(game);
}
function answerOne(game){
 game=r.beginQuestionDraw(game,{questions,deckId:deck.id,rng:()=>.01});
 game=r.resolvePending(game);
 game=r.acknowledgePack(game);
 for(const q of game.turn.participants.find(p=>p.playerId===game.turn.activeParticipantId).pack){
  game=r.gradeAssignment(game,{questionId:q.id,correct:true});
 }
 return r.settleParticipant(game);
}
test('teacher talking ×3: one to three tickets and undo safely restores odds',()=>{
 let g=create();
 g=r.teacherAdjustPlayer(g,{playerId:'s0',action:'triple'});
 assert.equal(get(g).weight,3);
 assert.equal(r.nameEntriesV3(g).reduce((n,e)=>n+e.weight,0),22);
 g=saveLoad(g);
 assert.equal(get(g).weight,3);
 g=r.undo(g);
 assert.equal(get(g).weight,1);
 assert.equal(r.nameEntriesV3(g).reduce((n,e)=>n+e.weight,0),20);
});
test('×3 respects prior tickets, eight-ticket cap and limits in small groups',()=>{
 let g=create();
 g=r.teacherAdjustPlayer(g,{playerId:'s1',action:'weight',weight:2});
 g=r.teacherAdjustPlayer(g,{playerId:'s1',action:'triple'});
 assert.equal(get(g,'s1').weight,6);
 g=r.teacherAdjustPlayer(g,{playerId:'s0',action:'triple'});
 g=r.teacherAdjustPlayer(g,{playerId:'s0',action:'triple'});
 assert.equal(get(g).weight,8);
 assert.throws(()=>r.teacherAdjustPlayer(g,{playerId:'s0',action:'triple'}),/tối đa/);
 assert.equal(saveLoad(g).players[0].weight,8);
 let small=r.createSessionV3(students.slice(0,9));
 small=r.teacherAdjustPlayer(small,{playerId:'s0',action:'triple'});
 small=r.teacherAdjustPlayer(small,{playerId:'s0',action:'triple'});
 assert.equal(get(small).weight,6);
 assert.throws(()=>r.teacherAdjustPlayer(small,{playerId:'s0',action:'triple'}),/tối đa|giới hạn/);
});
test('three finished answering turns guarantee beneficial lucky cards on the fourth',()=>{
 let g=create();
 for(let n=1;n<=3;n++){
  g=startNames(g);
  g=answerOne(g);
  assert.equal(g.luckyCycle.normalCompleted,n-1); // only nextTurn counts a finished round
  g=r.nextTurn(g);
  assert.equal(g.luckyCycle.normalCompleted,n);
  assert.equal(g.luckyCycle.bonusDue,n===3);
 }
 g=saveLoad(g);
 assert.equal(r.luckyScheduleStatus(g).bonusDue,true);
 g=startNames(g);
 assert.equal(g.turn.bonusRound,true);
 const cards=r.questionEntriesV3(g,questions,{deckId:deck.id});
 assert.ok(cards.length>=3);
 assert.ok(cards.every(c=>c.kind==='event'));
 assert.ok(cards.every(c=>['lucky','choose','teacher','shield','swap','hint','retry','time'].includes(c.eventId)));
 assert.ok(Math.abs(cards.reduce((n,c)=>n+c.weight,0)-100)<1e-6);
 g=r.beginQuestionDraw(g,{questions,deckId:deck.id,rng:()=>.99});
 g=r.resolvePending(g);
 const card=g.turn.participants[0].event;
 assert.ok(card);
 g=r.applyEvent(g,{choiceId:card.choices?.[0]?.id,questions,rng:()=>.1});
 assert.equal(g.turn.eventUsed,true);
 if(!g.turn.participants[0].pack.length){
  const tasks=r.questionEntriesV3(g,questions,{deckId:deck.id});
  assert.ok(tasks.every(e=>e.kind==='question'));
  g=answerOne(g);
 }else{
  g=r.acknowledgePack(g);
  for(const q of g.turn.participants[0].pack)g=r.gradeAssignment(g,{questionId:q.id,correct:true});
  g=r.settleParticipant(g);
 }
 g=r.nextTurn(g);
 assert.deepEqual(g.luckyCycle,{normalCompleted:0,bonusDue:false,bonusCompleted:1});
 assert.deepEqual(saveLoad(g).luckyCycle,g.luckyCycle);
});
test('a twin pair completing answers counts as ONE round, not two',()=>{
 let g=create();
 g=startNames(g,{mode:'twins'});
 assert.equal(g.turn.participants.length,2);
 g=answerOne(g);
 g=r.advanceParticipant(g);
 g=answerOne(g);
 g=r.nextTurn(g);
 assert.equal(r.luckyScheduleStatus(g).normalCompleted,1);
 assert.equal(r.luckyScheduleStatus(g).bonusDue,false);
});
