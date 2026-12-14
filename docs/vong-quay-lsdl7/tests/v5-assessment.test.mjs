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

test('undo after nextTurn removes that completed turn while preserving an earlier approved turn',async()=>{
 const r=await import('../v3-rules.mjs');
 const students=[{id:'a',name:'Bạn A'},{id:'b',name:'Bạn B'}],question=q('undo-source');
 let game=r.createSessionV3(students,{id:'undo-after-idle',taskMode:'templates',events:false}),book=initial();
 const templates=[{id:'one-source',label:'1 TN',weight:1,enabled:true,components:[{kind:'fixed',questionIds:[question.id]}]}];
 const step=next=>{book=syncAssessmentSession(book,{classId:'class',previous:game,next});game=next;};
 for(let index=0;index<2;index++){
  step(r.beginNameDraw(game,{rng:()=>0}));step(r.resolvePending(game));step(r.acknowledgeNames(game));
  step(r.beginQuestionDraw(game,{questions:[question],taskTemplates:templates,deckId:'outline',rng:()=>0}));step(r.resolvePending(game));step(r.acknowledgePack(game));
  step(r.gradeAssignment(game,{questionId:question.id,correct:true,earnedPoints:1,maxPoints:1}));step(r.settleParticipant(game));
  book=reviewAssessmentEntry(book,{entryId:book.entries.at(-1).id,action:'approve'});step(r.nextTurn(game));
 }
 assert.equal(game.round,3);assert.equal(game.turn,null);
 step(r.undo(game));assert.equal(game.round,2);
 assert.equal(assessmentSummary(book,{classId:'class',studentId:'a'}).approved,1);
 assert.equal(assessmentSummary(book,{classId:'class',studentId:'b'}).approved,0);
 assert.equal(book.entries.find(e=>e.studentId==='b').status,'void');
 assert.equal(assessmentSummary(book,{classId:'class',studentId:'b'}).opportunities,0);
 step(r.undo(game));assert.equal(game.round,1);assert.equal(assessmentSummary(book,{classId:'class',studentId:'a'}).approved,0);
});

test('reset midpack retires unfinished evidence and opportunities but preserves older finalized credits',()=>{
 let book=capture(initial(),[q('finished')],[{questionId:'finished',correct:true}],{drawId:'done-draw',turnId:'done-turn'}).book;
 book=reviewAssessmentEntry(book,{entryId:book.entries[0].id,action:'approve'});
 const partial=capture(book,[q('unfinished'),q('not-answered')],[{questionId:'unfinished',correct:true}],{drawId:'partial-draw',turnId:'partial-turn',round:2,ready:false});
 const reset={...copy(partial.before),id:'new-game-after-reset',round:1,turn:null,pendingDraw:null,phase:'idle'};
 book=syncAssessmentSession(partial.book,{classId:'class',previous:partial.answer,next:reset});
 assert.equal(book.entries.find(e=>e.questionId==='unfinished').status,'void');
 assert.equal(book.entries.find(e=>e.questionId==='finished').status,'approved');
 assert.equal(sum(book).approved,1);assert.equal(sum(book).pending,0);assert.equal(sum(book).opportunities,1);
 assert.equal(book.audit.at(-1).type,'reset-unfinished');
});

test('reset in twins preserves the already-settled participant and cancels only the unfinished partner',()=>{
 let {book,answer,before}=capture(initial(),[q('a-question')],[{questionId:'a-question',correct:true}]);
 book=reviewAssessmentEntry(book,{entryId:book.entries[0].id,action:'approve'});
 const withPartner=copy(answer);withPartner.players.push({id:'partner',name:'Bạn B'});
 withPartner.turn.participants.push({id:'p2',playerId:'partner',pack:[q('b-question')],grades:[{questionId:'b-question',correct:true}],effects:{},result:null});
 book=syncAssessmentSession(book,{classId:'class',previous:answer,next:withPartner});
 const reset={...copy(before),id:'reset-twins',round:1,turn:null,pendingDraw:null,phase:'idle'};
 book=syncAssessmentSession(book,{classId:'class',previous:withPartner,next:reset});
 assert.equal(book.entries.find(e=>e.studentId==='student').status,'approved');
 assert.equal(book.entries.find(e=>e.studentId==='partner').status,'void');
 assert.equal(sum(book).approved,1);assert.equal(sum(book).opportunities,1);
 assert.equal(assessmentSummary(book,{classId:'class',studentId:'partner'}).pending,0);
 assert.equal(assessmentSummary(book,{classId:'class',studentId:'partner'}).opportunities,0);
});

test('TF revision changes explicitly chosen criteria, never redistributes a scalar into invented statement credit',()=>{
 const whole=q('tf-revision','tf',{statements:['A','B','C','D'].map(label=>({label,text:'x'})),sourceStatementCount:4});
 let book=capture(initial(),[whole],[{questionId:whole.id,correct:false,earnedPoints:.5,maxPoints:1,criteria:['A','B','C','D'].map((id,index)=>({id,earned:index<2?.25:0,max:.25}))}]).book;
 const id=book.entries[0].id;
 assert.throws(()=>reviewAssessmentEntry(book,{entryId:id,action:'revise',points:.25,note:'Chỉ ý B đúng'}),/từng tiêu chí/);
 const edits=['A','B','C','D'].map(id=>({id,earned:id==='B'?.25:0,max:999}));
 book=reviewAssessmentEntry(book,{entryId:id,action:'revise',criteria:edits,note:'Ý A được đính chính; chỉ ý B đúng.'});
 assert.deepEqual(book.entries[0].proposedCriteria.map(c=>[c.id,c.earned,c.max]),[['A',0,.25],['B',.25,.25],['C',0,.25],['D',0,.25]]);
 assert.equal(book.entries[0].earnedPoints,.5,'Raw original evidence remains available');
 assert.equal(assessmentRows(book,{classId:'class'})[0].proposedPoints,.25);
 book=reviewAssessmentEntry(book,{entryId:id,action:'approve'});assert.equal(sum(book).approved,.25);
 const child=q('tf-revision-a','tf',{parentQuestionId:whole.id,sourceQuestionId:whole.id,statementLabel:'A',sourceStatementCount:4});
 book=capture(book,[child],[{questionId:child.id,correct:true}],{drawId:'a-retry-draw',turnId:'a-retry-turn',round:2}).book;
 assert.equal(sum(book).pending,.25,'A has not previously earned a credit after the correction to B');
 assert.throws(()=>reviewAssessmentEntry(book,{entryId:id,action:'revise',criteria:edits.map(c=>c.id==='D'?{...c,id:'X'}:c),note:'Sai mã'}),/mã tiêu chí/);
});
