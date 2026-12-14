import test from 'node:test';
import assert from 'node:assert/strict';
import * as r from '../v3-rules.mjs';

const students=n=>Array.from({length:n},(_,i)=>({id:`p${i+1}`,name:`Học sinh ${i+1}`}));
const questions=[
  {id:'m1',type:'mcq',subject:'history',number:1,enabled:true},
  {id:'m2',type:'mcq',subject:'geography',number:16,enabled:true},
  {id:'m3',type:'mcq',subject:'history',number:3,enabled:true},
  {id:'s1',type:'short',subject:'geography',number:1,enabled:true},
  {id:'e1',type:'essay',subject:'history',number:1,enabled:true},
  {id:'t1',type:'tf',subject:'history',number:1,enabled:true,statements:[]}
];
const who=(s,id)=>s.players.find(p=>p.id===id);
const part=s=>r.activeParticipant(s);
const start=(s,mode='single',rng=()=>0)=>r.acknowledgeNames(r.resolvePending(r.beginNameDraw(s,{mode,rng})));
function atEntry(entries,id){const i=entries.findIndex(e=>e.id===id);assert.notEqual(i,-1,`Entry ${id} must be eligible`);return (entries.slice(0,i).reduce((n,e)=>n+e.weight,0)+entries[i].weight*.5)/entries.reduce((n,e)=>n+e.weight,0);}
function draw(s,id,qs=questions,extra={}){
  const entries=r.questionEntriesV3(s,qs,{deckId:'deck'}),first=atEntry(entries,id);let calls=0;
  return r.resolvePending(r.beginQuestionDraw(s,{questions:qs,deckId:'deck',rng:()=>calls++?0:first,...extra}));
}
function event(s,id,options={}){return r.applyEvent(draw(s,'event:'+id),{...options,questions,rng:()=>0});}
function answer(s,results,terms=[]){
  s=r.acknowledgePack(s);const ids=part(s).pack.map(q=>q.id);
  ids.forEach((id,i)=>{s=r.gradeAssignment(s,{questionId:id,correct:results[i]??false,operationId:`${s.turn.id}:${part(s).playerId}:${id}`});});
  return r.settleParticipant(s,{correctionTerms:terms});
}
function clearTasks(s,id){
  const task=s.tasks.find(t=>t.playerId===id&&t.status==='pending');
  if(!task)return s;
  if(task.requiresRecall)return r.finishCorrection(s,{playerId:id,recallPassed:true});
  for(const term of task.terms){s=r.markCorrectionWritten(s,{playerId:id,termId:term.id});s=r.finishCorrection(s,{playerId:id,termId:term.id,recallPassed:true});}return s;
}

test('V3 defaults, empty class, immutable commands, and exact question weights',()=>{
  const empty=r.createSessionV3([]);assert.deepEqual(r.nameEntriesV3(empty),[]);
  let s=r.createSessionV3(students(12));const original=structuredClone(s);
  s=start(s);assert.deepEqual(original,r.createSessionV3(students(12)));
  const entries=r.questionEntriesV3(s,questions,{deckId:'deck'}).filter(e=>e.kind==='question');
  assert.deepEqual(entries.map(e=>e.weight),[1,1,1,2,2,4]);
  assert.equal(r.EVENT_DEFINITIONS.length,16);assert.equal(new Set(r.EVENT_DEFINITIONS.map(e=>e.id)).size,16);
  s.settings.preset='uniform';assert.deepEqual(entries.map(e=>e.weight),[1,1,1,2,2,4]); // current turn froze study
});

test('Twin names are weighted without replacement from a frozen pool; TTL consumed once',()=>{
  let s=r.createSessionV3(students(12));who(s,'p1').weight=4;who(s,'p1').remaining=2;
  who(s,'p2').weight=2;who(s,'p2').remaining=2;who(s,'p12').absent=true;who(s,'p12').weight=4;who(s,'p12').remaining=2;
  const pending=r.beginNameDraw(s,{mode:'twins',rng:()=>0});
  assert.deepEqual(pending.pendingDraw.selectedIds,['p1','p2']);assert.equal(who(pending,'p1').remaining,2);
  assert.equal(pending.pendingDraw.wheels[0].entries.find(e=>e.id==='p1').weight,4);
  assert.ok(!pending.pendingDraw.wheels[1].entries.some(e=>e.id==='p1'));
  s=r.resolvePending(pending,pending.pendingDraw.id);assert.equal(who(s,'p1').remaining,1);assert.equal(who(s,'p2').remaining,1);
  assert.equal(who(s,'p12').remaining,2);assert.deepEqual(r.resolvePending(s,pending.pendingDraw.id),s);
  assert.throws(()=>r.resolvePending(s,'stale-other-id'));
});

test('Small pools downgrade existing eight tickets before geometric probabilities are frozen',()=>{
  let s=r.createSessionV3(students(9));Object.assign(who(s,'p1'),{weight:8,remaining:1});
  const d=r.beginNameDraw(s,{rng:()=>0});assert.equal(d.pendingDraw.entries[0].weight,2);
  s=r.resolvePending(d);assert.equal(who(s,'p1').weight,1);assert.equal(who(s,'p1').remaining,0);
});

test('All-resting fallback remains playable but never includes absent, archived, board, or correction students',()=>{
  let s=r.createSessionV3(students(5));s.players.forEach(p=>{p.cooldown=1;p.weight=2;p.remaining=2;});
  who(s,'p2').absent=true;who(s,'p3').archived=true;who(s,'p4').onBoard=true;
  s.tasks.push({id:'c',playerId:'p5',status:'pending',terms:[],requiresRecall:true,reviewTerms:[]});
  assert.deepEqual(r.eligiblePlayersV3(s).map(p=>p.id),['p1']);
  const d=r.beginNameDraw(s,{rng:()=>0});assert.equal(d.pendingDraw.restAdvance,1);assert.equal(d.pendingDraw.warnings.length,1);
  s=r.resolvePending(d);assert.equal(who(s,'p1').remaining,1);
  for(const id of ['p2','p3','p4','p5'])assert.equal(who(s,id).remaining,2);
});

test('Mixed packs use source-distinct questions and never invent disabled types or content',()=>{
  let s=start(r.createSessionV3(students(12),{events:false}));s=draw(s,'m1');
  assert.equal(part(s).pack.length,2);assert.equal(part(s).pack[0].type,'mcq');assert.notEqual(part(s).pack[1].type,'mcq');
  const scoped=[{id:'whole',sourceQuestionId:'tf-parent',type:'tf',referenceOnly:true,prompt:''},{id:'a',parentQuestionId:'tf-parent',type:'tf',prompt:'a'}, {id:'disabled',type:'essay',enabled:false}];
  s=start(r.createSessionV3(students(12),{events:false}));s=draw(s,'whole',scoped);
  assert.equal(part(s).pack.length,1);assert.equal(part(s).pack[0].prompt,'');assert.equal(part(s).pack[0].referenceOnly,true);
});

test('Twin packages remain distinct; a one-source class requires explicit independent shared-answer consent',()=>{
  let s=start(r.createSessionV3(students(12),{events:false}),'twins');s=answer(draw(s,'m1'),[true,true]);
  const first=part(s).pack.map(q=>q.sourceKey);s=r.advanceParticipant(s);s=draw(s,'m2');
  assert.ok(part(s).pack.every(q=>!first.includes(q.sourceKey)));
  s=start(r.createSessionV3(students(12),{events:false}),'twins');
  assert.throws(()=>r.beginQuestionDraw(s,{questions:[questions[0]],deckId:'deck',rng:()=>0}),/dùng chung/);
  s=r.resolvePending(r.beginQuestionDraw(s,{questions:[questions[0]],deckId:'deck',rng:()=>0,allowSharedQuestion:true}));
  s=answer(s,[true]);s=r.advanceParticipant(s);
  s=r.resolvePending(r.beginQuestionDraw(s,{questions:[questions[0]],deckId:'deck',rng:()=>0}));assert.equal(part(s).pack[0].id,'m1');
});

test('Strict >50%: 1/2 fails; 2/3 removes name immediately while correction still requires recall',()=>{
  let s=start(r.createSessionV3(students(12),{events:false}));s=answer(draw(s,'m1'),[true,false],['Gúp-ta']);
  assert.equal(part(s).result.passed,false);assert.equal(who(s,'p1').score,9);assert.deepEqual(who(s,'p1').creditedQuestionIds,[]);
  assert.equal(who(s,'p1').safe,false);assert.equal(s.tasks[0].terms[0].repetitions,10);
  s=clearTasks(s,'p1');assert.equal(who(s,'p1').safe,false);assert.equal(who(s,'p1').onBoard,false);
  s=start(r.createSessionV3(students(12),{packSize:3,events:false}));s=answer(draw(s,'m1'),[true,true,false],['Mật độ dân số']);
  assert.equal(part(s).result.passed,true);assert.equal(who(s,'p1').score,13);assert.equal(who(s,'p1').awaitingSafety,false);
  assert.equal(who(s,'p1').safe,true);assert.ok(!r.nameEntriesV3(s).some(e=>e.id==='p1'));
  const task=s.tasks[0],term=task.terms[0];s=r.markCorrectionWritten(s,{playerId:'p1',termId:term.id});assert.equal(who(s,'p1').safe,true);
  s=r.finishCorrection(s,{playerId:'p1',termId:term.id,recallPassed:false});assert.equal(who(s,'p1').safe,true);
  s=r.finishCorrection(s,{playerId:'p1',termId:term.id,recallPassed:true});assert.equal(who(s,'p1').safe,true);assert.equal(who(s,'p1').score,13);
});

test('Twin outcomes are separate and whole-turn undo restores both people, grades, tasks, limits and credits',()=>{
  const initial=r.createSessionV3(students(12),{events:false});let s=start(initial,'twins');
  s=answer(draw(s,'m1'),[true,true]);assert.equal(who(s,'p1').safe,true);assert.equal(who(s,'p2').score,10);
  s=r.advanceParticipant(s);s=answer(draw(s,'m2'),[false,false],['Taj Mahal']);
  assert.equal(who(s,'p2').safe,false);assert.equal(who(s,'p2').score,8);assert.equal(who(s,'p1').score,14);
  const undone=r.undo(s);assert.deepEqual(undone.players,initial.players);assert.deepEqual(undone.tasks,[]);assert.equal(undone.turn,null);
  assert.ok(undone.nextId>s.nextId-1);assert.equal(undone.history.length,0);
});

test('All 16 events expose reasons; no event after the first card in a twin turn',()=>{
  let s=start(r.createSessionV3(students(12),{timerSeconds:60}));
  const es=r.eventEligibility(s,questions);assert.equal(es.length,16);
  assert.equal(es.find(e=>e.id==='revive').eligible,false);assert.ok(es.find(e=>e.id==='revive').reason);
  assert.equal(es.find(e=>e.id==='cleanse').eligible,false);assert.equal(es.find(e=>e.id==='time').eligible,true);
  s=event(s,'twin');assert.equal(s.turn.participants.length,2);assert.equal(who(s,'p2').onBoard,true);
  assert.equal(r.questionEntriesV3(s,questions).filter(e=>e.kind==='event').length,0);
  assert.deepEqual(r.applyEvent(s),s); // no second participant on replay
});

test('Lucky choices are frozen, are distinct sources, and cannot choose a hidden question',()=>{
  let s=start(r.createSessionV3(students(12)));s=draw(s,'event:lucky');
  const frozen=structuredClone(part(s).event.choices);assert.equal(frozen.length,2);assert.notEqual(frozen[0].sourceKey,frozen[1].sourceKey);
  assert.throws(()=>r.applyEvent(s,{choiceId:'invented',questions,rng:()=>0}),/lựa chọn/);
  s=r.applyEvent(s,{choiceId:frozen[1].id,questions:[],rng:()=>0});assert.equal(part(s).pack[0].id,frozen[1].id);
  assert.equal(s.phase,'packReveal');assert.equal(part(s).pack.length,2);
});

test('Multipliers replace wrong penalty, expire only on eligible draws, and never multiply correction writing',()=>{
  let s=start(r.createSessionV3(students(12)));s=event(s,'quad');s=answer(draw(s,'m1'),[false,false],['Gúp-ta']);
  assert.equal(who(s,'p1').score,10);assert.equal(who(s,'p1').weight,4);assert.equal(who(s,'p1').remaining,2);
  assert.equal(s.tasks[0].terms[0].repetitions,10);s=r.nextTurn(s);
  let drawNames=r.beginNameDraw(s,{rng:()=>0});assert.ok(!drawNames.pendingDraw.eligibleIds.includes('p1'));
  drawNames=r.resolvePending(drawNames);assert.equal(who(drawNames,'p1').remaining,2);
  s=clearTasks(s,'p1');drawNames=r.resolvePending(r.beginNameDraw(s,{rng:()=>0}));assert.equal(who(drawNames,'p1').remaining,1);
});

test('Every route to eight is gated, eight applies once/session, passing cancels unearned clone',()=>{
  let s=start(r.createSessionV3(students(9)));Object.assign(who(s,'p1'),{weight:4,remaining:2});
  let es=r.eventEligibility(s,questions);for(const id of ['double','quad','oct'])assert.equal(es.find(e=>e.id===id).eligible,false);
  s=start(r.createSessionV3(students(12)));Object.assign(who(s,'p1'),{weight:4,remaining:2});
  s=event(s,'double');s=answer(draw(s,'m1'),[false,false]);assert.equal(who(s,'p1').weight,8);assert.equal(who(s,'p1').remaining,1);assert.equal(s.octUsed,true);
  s=clearTasks(s,'p1');s=r.nextTurn(s);s=start(s);Object.assign(who(s,part(s).playerId),{weight:4,remaining:2});
  es=r.eventEligibility(s,questions);assert.equal(es.find(e=>e.id==='double').eligible,false);
  s=start(r.createSessionV3(students(12)));s=event(s,'oct');s=answer(draw(s,'m1'),[true,true]);
  assert.equal(s.octUsed,false);assert.equal(who(s,'p1').weight,1);assert.equal(who(s,'p1').safe,true);
});

test('Shield blocks only an actual negative consequence; at zero no penalty burns it',()=>{
  let s=start(r.createSessionV3(students(12),{events:false}));who(s,'p1').shield=1;who(s,'p1').score=0;
  s=draw(s,'m1');s=r.acknowledgePack(s);for(const q of part(s).pack)s=r.gradeAssignment(s,{questionId:q.id,correct:false});
  s=r.settleParticipant(s,{useShield:true});assert.equal(who(s,'p1').shield,1);assert.equal(part(s).result.shieldUsed,false);
  s=start(r.createSessionV3(students(12)));Object.assign(who(s,'p1'),{shield:1,weight:2,remaining:1});
  s=event(s,'double');s=draw(s,'m1');s=r.acknowledgePack(s);for(const q of part(s).pack)s=r.gradeAssignment(s,{questionId:q.id,correct:false});
  s=r.settleParticipant(s,{useShield:true});assert.equal(who(s,'p1').shield,0);assert.equal(who(s,'p1').score,10);
  assert.equal(who(s,'p1').weight,2);assert.equal(who(s,'p1').remaining,1);assert.equal(part(s).result.cloneBlocked,true);
});

test('Shield can protect a real deduction from newly earned reward even when previous score is zero',()=>{
  let s=start(r.createSessionV3(students(12),{packSize:3,events:false}));Object.assign(who(s,'p1'),{score:0,shield:1});
  s=draw(s,'m1');s=r.acknowledgePack(s);part(s).pack.forEach((q,i)=>{s=r.gradeAssignment(s,{questionId:q.id,correct:i<2});});
  s=r.settleParticipant(s,{useShield:true});assert.equal(who(s,'p1').score,4);assert.equal(who(s,'p1').shield,0);assert.equal(part(s).result.deduction,0);
});

test('Shield duplicate becomes a one-keyword hint; teacher hint is bounded and one-use',()=>{
  let s=start(r.createSessionV3(students(12)));who(s,'p1').shield=1;s=event(s,'shield');
  assert.equal(who(s,'p1').shield,1);assert.equal(part(s).effects.hintAvailable,true);
  s=r.useHint(s,{term:'  mật  độ dân số  '});assert.equal(part(s).effects.hintText,'mật độ dân số');
  assert.throws(()=>r.useHint(s,{term:'thêm'}),/hiệu lực/);
});

test('Revive returns next round only, preserves credits, and cannot reward an already-credited source again',()=>{
  let s=r.createSessionV3(students(12));Object.assign(who(s,'p12'),{safe:true,score:14,creditedQuestionIds:['m1'],creditedSourceIds:['deck::m1']});
  s=start(s);s=event(s,'revive',{targetId:'p12'});assert.equal(who(s,'p12').safe,false);assert.equal(who(s,'p12').eligibleFromRound,2);
  assert.ok(!r.eligiblePlayersV3(s).some(p=>p.id==='p12'));assert.deepEqual(who(s,'p12').creditedQuestionIds,['m1']);
  s=answer(draw(s,'m1'),[true,true]);s=r.nextTurn(s);
  for(const p of s.players)if(p.id!=='p12')p.absent=true;
  s=start(s);s=answer(draw(s,'m1'),[true,true]);assert.equal(part(s).result.reward,2);assert.equal(who(s,'p12').score,16);
  assert.equal(who(s,'p12').revived,1);assert.equal(s.revivalCount,1);
});

test('Substitute requires consent, excludes the twin partner, and assigns scores only to actual responder',()=>{
  let s=start(r.createSessionV3(students(12)),'twins');s=draw(s,'event:substitute');
  assert.ok(!part(s).event.targetIds.includes('p2'));assert.throws(()=>r.applyEvent(s,{targetId:'p3'}),/đồng ý/);
  s=r.applyEvent(s,{targetId:'p3',consent:true});assert.deepEqual(s.turn.participantIds,['p3','p2']);
  s=answer(draw(s,'m1'),[true,true]);assert.equal(who(s,'p3').score,14);assert.equal(who(s,'p1').score,10);
  assert.equal(who(s,'p1').safe,false);assert.equal(who(s,'p3').substitutionsUsed,1);assert.equal(s.turn.participants.length,2);
});

test('Correction normalization deduplicates NFC/space/case, caps 3 required terms, retains overflow, and requires recall',()=>{
  let s=start(r.createSessionV3(students(12),{events:false}));
  s=answer(draw(s,'m1'),[false,false],['  Gúp-ta  ','gúp-ta'.normalize('NFD'),'Taj Mahal','Mật   độ dân số','Lưu vực']);
  const task=s.tasks[0];assert.equal(task.terms.length,3);assert.equal(task.reviewTerms.length,1);assert.equal(task.terms[0].repetitions,10);
  assert.throws(()=>r.finishCorrection(s,{playerId:'p1',termId:task.terms[0].id,recallPassed:true}),/đã viết/);
  s=r.markCorrectionWritten(s,{playerId:'p1',termId:task.terms[0].id,waiveWriting:true});assert.equal(who(s,'p1').onBoard,true);
  s=r.finishCorrection(s,{playerId:'p1',termId:task.terms[0].id,recallPassed:true});assert.equal(s.tasks[0].status,'pending');
  const before=s.players.map(p=>p.score);s=clearTasks(s,'p1');assert.deepEqual(s.players.map(p=>p.score),before);assert.equal(s.tasks[0].status,'complete');
  assert.equal(who(s,'p1').safe,false);assert.equal(who(s,'p1').onBoard,false);
});

test('No-writing alternative still requires oral recall; repeated grade/settlement/recall are idempotent',()=>{
  let s=start(r.createSessionV3(students(12),{events:false}));s=draw(s,'m1');s=r.acknowledgePack(s);
  for(const q of part(s).pack){s=r.gradeAssignment(s,{questionId:q.id,correct:false,operationId:q.id});assert.deepEqual(r.gradeAssignment(s,{questionId:q.id,correct:false,operationId:q.id}),s);}
  assert.equal(s.phase,'question');assert.equal(part(s).result,null);
  s=r.settleParticipant(s,{operationId:'done'});assert.deepEqual(r.settleParticipant(s,{operationId:'done'}),s);
  assert.equal(s.tasks[0].requiresRecall,true);assert.equal(who(s,'p1').onBoard,true);
  s=r.finishCorrection(s,{playerId:'p1',recallPassed:true});assert.deepEqual(r.finishCorrection(s,{playerId:'p1',recallPassed:true}),s);
  assert.equal(who(s,'p1').onBoard,false);
});

test('Swap changes only one pre-grade source, retry changes one grade before settlement, time and explain stay criteria',()=>{
  let s=start(r.createSessionV3(students(12)));s=event(s,'swap');s=draw(s,'m1');
  const original=part(s).pack.map(q=>q.id),alternate=questions.find(q=>!original.includes(q.id));
  s=r.swapAssignment(s,{questionId:original[0],replacementId:alternate.id,questions});assert.equal(part(s).pack.length,2);
  assert.equal(part(s).pack[1].id,original[1]);assert.throws(()=>r.swapAssignment(s,{questionId:alternate.id,questions}),/hiệu lực/);
  s=start(r.createSessionV3(students(12)));s=event(s,'retry');s=draw(s,'m1');s=r.acknowledgePack(s);
  const q=part(s).pack[0];s=r.gradeAssignment(s,{questionId:q.id,correct:false});s=r.gradeAssignment(s,{questionId:q.id,correct:true,replace:true});
  assert.equal(part(s).grades[0].correct,true);assert.throws(()=>r.gradeAssignment(s,{questionId:q.id,correct:false,replace:true}),/Cơ hội/);
  s=start(r.createSessionV3(students(12),{timerSeconds:60}));s=event(s,'time');assert.equal(part(s).effects.extraSeconds,15);
  s=start(r.createSessionV3(students(12)));s=event(s,'explain');s=draw(s,'m1');assert.equal(part(s).effects.requireExplanation,true);assert.equal(part(s).pack.length,2);
});

test('Question cooldown exhaustion starts a disclosed cycle instead of an empty or disabled pool',()=>{
  let s=start(r.createSessionV3(students(12),{events:false,questionCooldown:3}));
  s.questionStats['deck::m1']={asked:1,completed:1,correct:0,wrong:1,lastRound:s.round};
  const qs=[questions[0],{...questions[1],enabled:false}];
  const d=r.beginQuestionDraw(s,{questions:qs,deckId:'deck',rng:()=>0});assert.equal(d.pendingDraw.cycleReset,true);assert.ok(d.pendingDraw.warnings.length);
  s=r.resolvePending(d);assert.equal(part(s).pack.length,1);assert.equal(part(s).pack[0].id,'m1');
  assert.ok(s.log.some(e=>e.type==='question-cycle'));
});

test('Prioritizing one unseen first question still fills the announced mixed pack from enabled sources',()=>{
  let s=start(r.createSessionV3(students(12),{events:false,prioritizeUnseen:true}));
  for(const q of questions.slice(1))s.questionStats['deck::'+q.id]={asked:1,completed:1,correct:1,wrong:0,lastRound:0};
  assert.deepEqual(r.questionEntriesV3(s,questions,{deckId:'deck'}).map(e=>e.questionId),['m1']);
  assert.equal(r.questionPoolStatus(s,questions,{deckId:'deck'}).sourceCount,6);
  s=draw(s,'m1');assert.equal(part(s).pack.length,2);assert.equal(part(s).pack[0].id,'m1');assert.notEqual(part(s).pack[1].type,'mcq');
});

test('A credited TF source cannot earn again through a renamed child statement or whole-question alias',()=>{
  let s=r.createSessionV3(students(12),{packSize:1,events:false});
  who(s,'p1').creditedSourceIds=['deck::parent'];who(s,'p1').creditedQuestionIds=['old-part'];
  const qs=[{id:'new-part',parentQuestionId:'parent',type:'tf',number:1,statementLabel:'a'}];
  s=start(s);s=answer(draw(s,'new-part',qs),[true]);assert.equal(part(s).result.reward,0);assert.equal(who(s,'p1').score,10);
});

test('Explicit sharing fills a short second package while its first result still prefers a separate source',()=>{
  const qs=[questions[0],questions[1],questions[3]];
  let s=start(r.createSessionV3(students(12),{events:false,allowSharedQuestion:true}),'twins');
  s=answer(draw(s,'m1',qs),[true,true]);s=r.advanceParticipant(s);
  assert.deepEqual(r.questionEntriesV3(s,qs,{deckId:'deck'}).map(e=>e.id),['m2']);
  s=draw(s,'m2',qs);assert.equal(part(s).pack.length,2);assert.equal(part(s).pack[0].id,'m2');
  assert.ok(part(s).packWarnings.some(text=>text.includes('dùng chung')));
});

test('Question IDs colliding with an event never produce two geometrically ambiguous winners',()=>{
  let s=start(r.createSessionV3(students(12)));
  const qs=[...questions,{id:'event:lucky',type:'essay',number:4}];
  const entries=r.questionEntriesV3(s,qs,{deckId:'deck'});assert.equal(new Set(entries.map(e=>e.id)).size,entries.length);
  assert.equal(entries.find(e=>e.id==='event:lucky').kind,'question');
  assert.equal(r.eventEligibility(s,qs,{deckId:'deck'}).find(e=>e.id==='lucky').eligible,false);
});
