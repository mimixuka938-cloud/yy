import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as r from '../v3-rules.mjs';
import {validateState} from '../validation.mjs';
const deck=JSON.parse(fs.readFileSync(new URL('../assets/reference-deck.json',import.meta.url),'utf8'));
const students=Array.from({length:12},(_,i)=>({id:'student-'+i,name:'Học sinh '+(i+1)}));
function envelope(session){return {version:1,classes:[{id:'class',name:'Lớp thử',students}],decks:[deck],selectedClassId:'class',selectedDeckId:deck.id,settings:{},sessions:{class:session}};}
function restored(session){return validateState(JSON.parse(JSON.stringify(envelope(session)))).sessions.class;}
function chooseEvent(session,id){
 const entries=r.questionEntriesV3(session,deck.questions,{deckId:deck.id}),index=entries.findIndex(e=>e.eventId===id);
 assert.ok(index>=0,'Eligible event '+id);
 const position=(entries.slice(0,index).reduce((sum,e)=>sum+e.weight,0)+entries[index].weight/2)/entries.reduce((sum,e)=>sum+e.weight,0);let n=0;
 return r.beginQuestionDraw(session,{questions:deck.questions,deckId:deck.id,rng:()=>n++?0:position});
}
test('all stages of a twin turn survive strict backup validation including partial grading',()=>{
 let s=restored(r.createSessionV3(students,{events:false}));
 s=restored(r.beginNameDraw(s,{mode:'twins',rng:()=>0}));
 const chosen=s.pendingDraw.selectedIds.slice();
 s=restored(r.resolvePending(s));s=restored(r.acknowledgeNames(s));
 for(let i=0;i<2;i++){
  s=restored(r.beginQuestionDraw(s,{questions:deck.questions,deckId:deck.id,rng:()=>0}));
  s=restored(r.resolvePending(s));s=restored(r.acknowledgePack(s));
  for(const q of r.activeParticipant(s).pack)s=restored(r.gradeAssignment(s,{questionId:q.id,correct:true,operationId:'grade:'+chosen[i]+':'+q.id}));
  s=restored(r.settleParticipant(s,{operationId:'settle:'+chosen[i]}));
  if(i===0){assert.equal(s.players.find(p=>p.id===chosen[0]).score,14);assert.equal(s.players.find(p=>p.id===chosen[1]).score,10);s=restored(r.advanceParticipant(s));}
 }
 s=restored(r.nextTurn(s));assert.equal(s.round,2);
 const before=restored(r.undo(s));assert.ok(before.players.every(p=>p.score===10&&!p.safe));
});
test('pending event and 10-copy correction survive reload through recall without extra points',()=>{
 let s=r.createSessionV3(students,{packSize:3,timerSeconds:30});
 s=restored(r.acknowledgeNames(r.resolvePending(r.beginNameDraw(s,{rng:()=>0}))));
 s=restored(chooseEvent(s,'double'));s=restored(r.resolvePending(s));
 s=restored(r.applyEvent(s));
 s=restored(r.resolvePending(r.beginQuestionDraw(s,{questions:deck.questions,deckId:deck.id,rng:()=>0})));
 s=restored(r.acknowledgePack(s));const pack=r.activeParticipant(s).pack;
 for(const [i,q] of pack.entries())s=restored(r.gradeAssignment(s,{questionId:q.id,correct:i<2}));
 s=restored(r.settleParticipant(s,{correctionTerms:[{term:'Từ mẫu đã xác nhận',questionId:pack[2].id}]}));
 const id=r.activeParticipant(s).playerId,score=s.players.find(p=>p.id===id).score,term=s.tasks[0].terms[0];
 assert.equal(s.players.find(p=>p.id===id).safe,true);
 assert.ok(!r.nameEntriesV3(s).some(e=>e.id===id));
 s=restored(r.markCorrectionWritten(s,{playerId:id,termId:term.id}));
 s=restored(r.finishCorrection(s,{playerId:id,termId:term.id,recallPassed:true}));
 assert.equal(s.players.find(p=>p.id===id).safe,true);assert.equal(s.players.find(p=>p.id===id).score,score);
});
test('tampered twin selection, geometry, and empty full-content questions are rejected',()=>{
 const base=r.beginNameDraw(r.createSessionV3(students),{mode:'twins',rng:()=>0});
 const duplicate=structuredClone(base);duplicate.pendingDraw.selectedIds[1]=duplicate.pendingDraw.selectedIds[0];assert.throws(()=>restored(duplicate));
 const geometry=structuredClone(base);geometry.pendingDraw.wheels[0].entries[0].weight=7;assert.throws(()=>restored(geometry),/trọng số/);
 const data=envelope(r.createSessionV3(students));data.decks=structuredClone(data.decks);data.decks[0].questions[0].referenceOnly=false;assert.throws(()=>validateState(data),/Nội dung/);
});
