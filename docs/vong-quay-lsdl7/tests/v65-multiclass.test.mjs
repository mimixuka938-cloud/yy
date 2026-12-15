import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as rules from '../v3-rules.mjs';
import {canEditClassRoster,applyClassChange,selectClassSafely} from '../class-state.mjs';
import {createAssessment,removeAssessmentClass,syncAssessmentSession,assessmentSummary,validateAssessmentBook} from '../assessment.mjs';
import {validateState} from '../validation.mjs';

const deck=JSON.parse(fs.readFileSync(new URL('../assets/reference-deck.json',import.meta.url),'utf8'));
const students=id=>Array.from({length:5},(_,i)=>({id:'p'+i,name:'Học sinh '+id+' số '+i}));
function twoClassState(){
 const a=students('7A'),b=students('7C');
 return {version:1,classes:[{id:'7A',name:'7A',students:a},{id:'7C',name:'7C',students:b}],
   selectedClassId:'7A',selectedDeckId:deck.id,decks:[deck],settings:{},sessions:{
     '7A':rules.createSessionV3(a,{events:false,packSize:1,taskMode:'legacy'}),
     '7C':rules.createSessionV3(b,{events:false,packSize:1,taskMode:'legacy'})
   }};
}
test('Two classes may reuse student IDs without merging games, names or scores',()=>{
 const s=twoClassState();s.sessions['7A']=rules.teacherAdjustPlayer(s.sessions['7A'],{playerId:'p0',action:'triple'});
 s.sessions['7A']=rules.teacherAdjustPlayer(s.sessions['7A'],{playerId:'p1',action:'safe'});
 assert.equal(s.sessions['7A'].players[0].weight,3);
 assert.equal(s.sessions['7C'].players[0].weight,1);
 assert.equal(s.sessions['7C'].players[1].safe,false);
 const roundtrip=validateState(JSON.parse(JSON.stringify(s)));
 assert.equal(roundtrip.sessions['7A'].players[0].weight,3);
 assert.equal(roundtrip.sessions['7C'].players[0].weight,1);
});
test('Switching classes preserves each pending game and returns to the prior session',()=>{
 const s=twoClassState();
 s.sessions['7C']=rules.beginNameDraw(s.sessions['7C'],{rng:()=>.01});
 assert.equal(canEditClassRoster(s,'7C'),false);
 const pending=structuredClone(s.sessions['7C'].pendingDraw);
 assert.equal(selectClassSafely(s,'7C',()=>true),true);
 assert.equal(s.selectedClassId,'7C');
 assert.deepEqual(s.sessions['7C'].pendingDraw,pending);
 assert.equal(canEditClassRoster(s,'7A'),true);
 assert.equal(selectClassSafely(s,'7A',()=>true),true);
 assert.equal(s.sessions['7A'].phase,'idle');
 assert.deepEqual(s.sessions['7C'].pendingDraw,pending);
 assert.equal(validateState(JSON.parse(JSON.stringify(s))).selectedClassId,'7A');
});
test('Failed localStorage save rolls back class edits, selected class, sessions and KTTX',()=>{
 const s=twoClassState();s.kttx=createAssessment(null,{classId:'7A',title:'Cột 1'});
 const original=structuredClone(s);
 let saveCalls=0;
 const ok=applyClassChange(s,()=>{
   s.classes[0].name='Tên bị thay sai';s.selectedClassId='7C';
   s.sessions['7A'].players[0].score=123;
   s.kttx.activeByClass['7A']=null;
 },()=>{saveCalls++;return false;});
 assert.equal(ok,false);assert.equal(saveCalls,1);assert.deepEqual(s,original);
 assert.throws(()=>applyClassChange(s,()=>{s.classes.pop();throw Error('editing failed');},()=>true),/editing failed/);
 assert.deepEqual(s,original);
});
test('A paused class cannot have its roster rewritten while another class is active',()=>{
 const s=twoClassState();s.sessions['7C']=rules.beginNameDraw(s.sessions['7C'],{rng:()=>0});
 assert.equal(s.selectedClassId,'7A');
 assert.equal(canEditClassRoster(s,'7C'),false);
 assert.equal(canEditClassRoster(s,'7A'),true);
 s.sessions['7C']=rules.resolvePending(s.sessions['7C']);
 assert.equal(canEditClassRoster(s,'7C'),false);
});
function capture(book,classId){
 const id='session-'+classId, studentId='p0';
 const base={id,rulesVersion:3,phase:'idle',round:1,players:[{id:studentId,name:'Học sinh '+classId}],turn:null,pendingDraw:null};
 const draw={...structuredClone(base),pendingDraw:{id:'draw-'+classId,kind:'names',settings:{taskMode:'templates'}}};
 book=syncAssessmentSession(book,{classId,previous:base,next:draw});
 const question={id:'question-1',type:'mcq',sourceSetId:'reference',sourceQuestionId:'question-1'};
 const result={...structuredClone(base),phase:'result',turn:{id:'turn-'+classId,settings:{taskMode:'templates'},participants:[
   {id:'participant-'+classId,playerId:studentId,pack:[question],grades:[{questionId:question.id,correct:true}],effects:{},result:{correct:1,total:1}}
 ]}};
 book=syncAssessmentSession(book,{classId,previous:draw,next:result});
 return book;
}
test('Deleting 7A KTTX removes ONLY 7A and retains 7C entries, audits and grades',()=>{
 let book=createAssessment(null,{classId:'7A',title:'Kiểm tra 7A'});
 book=createAssessment(book,{classId:'7C',title:'Kiểm tra 7C'});
 book=capture(book,'7A');book=capture(book,'7C');
 const beforeC=assessmentSummary(book,{classId:'7C',studentId:'p0'});
 assert.equal(book.assessments.length,2);assert.equal(book.entries.length,2);
 const after=removeAssessmentClass(book,'7A');
 assert.equal(after.assessments.length,1);
 assert.equal(after.assessments[0].classId,'7C');
 assert.equal(after.entries.length,1);
 assert.equal(after.entries[0].classId,'7C');
 assert.equal(after.opportunities.every(e=>e.classId==='7C'),true);
 assert.equal(after.bindings.every(e=>e.classId==='7C'),true);
 assert.equal(after.activeByClass['7A'],undefined);
 assert.equal(after.activeByClass['7C'],book.activeByClass['7C']);
 assert.equal(assessmentSummary(after,{classId:'7C',studentId:'p0'}).pending,beforeC.pending);
 assert.equal(validateAssessmentBook(after).entries.length,1);
});

test('Switching many classes does not clone or modify other class histories on failed save',()=>{
 const s=twoClassState();
 const beforeA=s.sessions['7A'],beforeC=s.sessions['7C'];
 assert.equal(selectClassSafely(s,'7C',()=>false),false);
 assert.equal(s.selectedClassId,'7A');
 assert.equal(s.sessions['7A'],beforeA);
 assert.equal(s.sessions['7C'],beforeC);
 assert.throws(()=>selectClassSafely(s,'missing',()=>true),/Không tìm thấy/);
 assert.throws(()=>selectClassSafely(s,'7C',()=>{throw Error('quota');}),/quota/);
 assert.equal(s.selectedClassId,'7A');
});
