import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {ensureAssessmentBook,createAssessment,assessmentActive,syncAssessmentSession,assessmentSummary,reviewAssessmentEntry,assessmentRows,configureAssessment,exportAssessmentCSV,validateAssessmentBook} from '../assessment.mjs';
const copy=x=>structuredClone(x);
const q=(id,type='mcq',extra={})=>({id,sourceSetId:'outline',sourceQuestionId:id,type,sourceNumber:1,statements:[],...extra});
function initial(){return createAssessment(null,{classId:'class',title:'Dò đề cương',baseScore:0});}
function capture(book,questions,grades,{sessionId='game',drawId='draw-1',turnId='turn-1',ready=true,round=1,settingsMode='templates'}={}){
 const before={id:sessionId,rulesVersion:3,phase:'idle',round,players:[{id:'student',name:'Nguyễn Bạn Minh Họa'}],turn:null,pendingDraw:null};
 const draw={...copy(before),pendingDraw:{id:drawId,kind:'names',settings:{taskMode:settingsMode}}};
 book=syncAssessmentSession(book,{classId:'class',previous:before,next:draw});
 const answer={...copy(before),phase:ready?'result':'question',turn:{id:turnId,settings:{taskMode:settingsMode},participants:[{id:'p1',playerId:'student',pack:questions,grades,effects:{},result:ready?{correct:grades.filter(g=>g.correct).length,total:questions.length}:null}]}};
 book=syncAssessmentSession(book,{classId:'class',previous:draw,next:answer});
 return {book,answer,before};
}
const sum=book=>assessmentSummary(book,{classId:'class',studentId:'student'});
test('KTTX records each correct MCQ even if game result is only 3/6',()=>{
 const qs=Array.from({length:6},(_,i)=>q('q'+i));
 const {book,answer}=capture(initial(),qs,qs.map((q,i)=>({questionId:q.id,correct:i<3})));
 assert.equal(sum(book).pending,3);assert.equal(sum(book).opportunities,6);assert.equal(sum(book).approved,0);
 assert.equal(answer.turn.assessmentContext.points.mcq,1);
 const again=syncAssessmentSession(book,{classId:'class',previous:answer,next:copy(answer)});assert.equal(again.entries.length,6);assert.equal(sum(again).pending,3);
});
test('approval is idempotent, caps grade at10 and retains raw attempted credits',()=>{
 let book=configureAssessment(initial(),'assessment-1',{studentId:'student',studentBaseScore:7});
 const qs=[q('a'),q('b'),q('c'),q('d')];book=capture(book,qs,qs.map(q=>({questionId:q.id,correct:true}))).book;
 for(const e of book.entries)book=reviewAssessmentEntry(book,{entryId:e.id,action:'approve'});
 assert.equal(sum(book).raw,4);assert.equal(sum(book).approved,4);assert.equal(sum(book).applied,3);assert.equal(sum(book).final,10);
 const size=book.audit.length;book=reviewAssessmentEntry(book,{entryId:book.entries[0].id,action:'approve'});assert.equal(book.audit.length,size);
});
test('same source across turns or new merged deck never earns duplicate marks',()=>{
 let book=capture(initial(),[q('a')],[{questionId:'a',correct:true}]).book;
 book=reviewAssessmentEntry(book,{entryId:book.entries[0].id,action:'approve'});
 book=capture(book,[q('new-copy','mcq',{sourceQuestionId:'a',deckId:'merged'})],[{questionId:'new-copy',correct:true}],{drawId:'draw-2',turnId:'turn-2',round:2}).book;
 assert.equal(sum(book).pending,0);assert.equal(sum(book).raw,2);assert.equal(assessmentRows(book,{classId:'class'})[0].creditEligible,0);
});
test('whole TF and its individual statements share one credit budget',()=>{
 const whole=q('tf','tf',{statements:['A','B','C','D'].map(label=>({label,text:'x'})),sourceStatementCount:4});
 let book=capture(initial(),[whole],[{questionId:'tf',correct:false,earnedPoints:.5,maxPoints:1,criteria:['A','B','C','D'].map((id,i)=>({id,earned:i<2?.25:0,max:.25}))}]).book;
 book=reviewAssessmentEntry(book,{entryId:book.entries[0].id,action:'approve'});
 const child=q('tf-a','tf',{parentQuestionId:'tf',sourceQuestionId:'tf',statementLabel:'A',sourceStatementCount:4});
 book=capture(book,[child],[{questionId:'tf-a',correct:true}],{drawId:'d2',turnId:'t2',round:2}).book;assert.equal(sum(book).pending,0);
 const childC=q('tf-c','tf',{parentQuestionId:'tf',sourceQuestionId:'tf',statementLabel:'C',sourceStatementCount:4});
 book=capture(book,[childC],[{questionId:'tf-c',correct:true}],{drawId:'d3',turnId:'t3',round:3}).book;assert.equal(sum(book).pending,.25);assert.equal(sum(book).approved,.5);
});
test('old game data and a legacy active turn never become assessment entries',()=>{
 let book=initial();const old=capture(book,[q('old')],[{questionId:'old',correct:true}],{settingsMode:'slots'});assert.equal(old.book.entries.length,0);
 const newbook=syncAssessmentSession(book,{classId:'class',previous:old.answer,next:copy(old.answer)});assert.equal(newbook.entries.length,0);
});
test('undo voids internal approved credits and opportunities with audit',()=>{
 let {book,answer,before}=capture(initial(),[q('a')],[{questionId:'a',correct:true}]);
 book=reviewAssessmentEntry(book,{entryId:book.entries[0].id,action:'approve'});
 book=syncAssessmentSession(book,{classId:'class',previous:answer,next:before});
 assert.equal(sum(book).approved,0);assert.equal(sum(book).opportunities,0);assert.equal(book.entries[0].status,'void');assert.equal(book.audit.at(-1).type,'undo');
});
test('unsettled marks cannot be approved and teacher revision requires explanation',()=>{
 let {book}=capture(initial(),[q('a')],[{questionId:'a',correct:true}],{ready:false});
 assert.throws(()=>reviewAssessmentEntry(book,{entryId:book.entries[0].id,action:'approve'}),/Chốt/);
 assert.throws(()=>reviewAssessmentEntry(book,{entryId:book.entries[0].id,action:'revise',points:0}),/lý do/);
 book=reviewAssessmentEntry(book,{entryId:book.entries[0].id,action:'revise',points:0,note:'Đính chính kết quả'});assert.equal(sum(book).pending,0);
});
test('assessment scale freezes and CSV neutralizes spreadsheet formulas',()=>{
 let book=capture(initial(),[q('a')],[{questionId:'a',correct:true}]).book;
 assert.throws(()=>configureAssessment(book,assessmentActive(book,'class').id,{points:{essay:2}}),/đã có bài/);
 const csv=exportAssessmentCSV(book,{classId:'class',students:[{id:'student',name:'=HYPERLINK("x")'}]});assert.match(csv,/'=HYPERLINK/);assert.equal(validateAssessmentBook(book).entries.length,1);
});
test('worksheet retains14source numbers, crosspageC13, conversion results and manual C15D',()=>{
 const deck=JSON.parse(fs.readFileSync(new URL('../assets/worksheet-calculator-v1.json',import.meta.url)));
 assert.deepEqual(deck.questions.map(q=>q.sourceNumber),[1,2,3,4,5,6,7,8,9,10,12,13,14,15]);
 const by=n=>deck.questions.find(q=>q.sourceNumber===n);
 assert.equal(Math.round(by(9).answerValue),104);assert.equal(Math.round(by(10).answerValue),384);
 assert.equal(by(13).sourcePage,1);assert.equal(by(13).sourceEndPage,2);assert.equal(by(13).statements.length,4);
 assert.equal(by(15).statements[3].answer,null);assert.deepEqual(by(15).manualReviewStatements,['D']);
 assert.deepEqual(by(12).statements.map(s=>s.answer),[false,true,false,true]);
 assert.deepEqual(by(14).statements.map(s=>s.answer),[true,false,true,true]);
});
