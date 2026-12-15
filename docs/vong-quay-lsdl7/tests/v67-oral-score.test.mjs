import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as rules from '../v3-rules.mjs';
import {validateState} from '../validation.mjs';
import {createAssessment,assessmentSummary} from '../assessment.mjs';

const deck=JSON.parse(fs.readFileSync(new URL('../assets/reference-deck.json',import.meta.url),'utf8'));
const roster=className=>Array.from({length:12},(_,i)=>({
 id:'s'+i,name:'Học sinh '+className+' số '+(i+1),archived:false
}));
function multiClass(){
 const a=roster('7A'),b=roster('7B');
 return {version:1,classes:[{id:'7A',name:'7A',students:a},{id:'7B',name:'7B',students:b}],
   selectedClassId:'7A',selectedDeckId:deck.id,decks:[deck],settings:{},
   sessions:{'7A':rules.createSessionV3(a),'7B':rules.createSessionV3(b)}};
}
const get=(s,id='s0')=>s.players.find(p=>p.id===id);
const reload=state=>validateState(JSON.parse(JSON.stringify(state)));
test('A wrong oral answer subtracts exactly 2 game points and keeps source credits unchanged',()=>{
 const g=rules.createSessionV3(roster('7A'));
 const before=structuredClone(g);
 const next=rules.teacherOralScore(g,{playerId:'s0',correct:false});
 assert.equal(get(next).score,8);
 assert.equal(get(g).score,10);
 assert.equal(next.log.at(-1).type,'teacher-oral-score');
 assert.equal(next.log.at(-1).delta,-2);
 assert.equal(next.log.at(-1).reason,'Vấn đáp sai');
 assert.deepEqual(get(next).creditedQuestionIds,get(before).creditedQuestionIds);
 assert.equal(get(next).safe,get(before).safe);
 assert.equal(get(next).weight,get(before).weight);
 assert.equal(next.round,before.round);
 assert.deepEqual(next.luckyCycle,before.luckyCycle);
 assert.deepEqual(next.questionStats,before.questionStats);
});
test('Teacher can give +2 for a correct response or +1 encouragement, independently',()=>{
 let s=rules.createSessionV3(roster('7A'));
 s=rules.teacherOralScore(s,{playerId:'s0',correct:true,points:2});
 s=rules.teacherOralScore(s,{playerId:'s0',correct:true,points:1});
 assert.equal(get(s).score,13);
 assert.equal(s.log.at(-1).delta,1);
 assert.equal(s.log.at(-1).reason,'Vấn đáp đúng');
});
test('Score cannot go below zero; an insufficient balance deducts only remaining points',()=>{
 let s=rules.createSessionV3(roster('7A'));
 get(s).score=1;
 s=rules.teacherOralScore(s,{playerId:'s0',correct:false});
 assert.equal(get(s).score,0);
 assert.equal(s.log.at(-1).requestedDelta,-2);
 assert.equal(s.log.at(-1).delta,-1);
 assert.throws(()=>rules.teacherOralScore(s,{playerId:'s0',correct:false}),/0 điểm/);
});
test('Teacher oral score may be recorded mid-question without changing the frozen pack or grade',()=>{
 const students=roster('7A'),q=deck.questions.slice(0,1);
 let s=rules.createSessionV3(students,{events:false,taskMode:'legacy',packSize:1});
 s=rules.beginNameDraw(s,{rng:()=>0});
 assert.throws(()=>rules.teacherOralScore(s,{playerId:'s0',correct:false}),/Đang quay/);
 s=rules.resolvePending(s);
 s=rules.acknowledgeNames(s);
 s=rules.beginQuestionDraw(s,{questions:q,deckId:deck.id,rng:()=>0});
 assert.throws(()=>rules.teacherOralScore(s,{playerId:'s0',correct:false}),/Đang quay/);
 s=rules.resolvePending(s);
 s=rules.acknowledgePack(s);
 assert.equal(s.phase,'question');
 const phase=s.phase,turn=structuredClone(s.turn),before=get(s).score;
 s=rules.teacherOralScore(s,{playerId:'s0',correct:false});
 assert.equal(get(s).score,before-2);
 assert.deepEqual(s.turn,turn);
 assert.equal(s.phase,phase);
 s=rules.gradeAssignment(s,{questionId:q[0].id,correct:true});
 s=rules.settleParticipant(s);
 assert.equal(s.phase,'result');
 assert.ok(get(s).score>=0);
});
test('Only the last Q&A adjustment may be undone, restoring original score without undoing the turn',()=>{
 let s=rules.createSessionV3(roster('7A'));
 s=rules.teacherOralScore(s,{playerId:'s0',correct:false});
 s=rules.teacherOralScore(s,{playerId:'s1',correct:true});
 assert.throws(()=>rules.undoTeacherOralScore(s,{playerId:'s0'}),/không khớp/);
 const snapshot=structuredClone(s);
 s=rules.undoTeacherOralScore(s,{playerId:'s1'});
 assert.equal(get(s,'s1').score,10);
 assert.equal(get(s).score,8);
 assert.equal(s.log.at(-1).type,'teacher-oral-undo');
 assert.equal(s.round,snapshot.round);
 assert.equal(s.turn,snapshot.turn);
 assert.throws(()=>rules.undoTeacherOralScore(s,{playerId:'s0'}),/vừa thực hiện/);
});
test('Reject invalid points, wrong class students and nonparticipating students',()=>{
 let s=rules.createSessionV3(roster('7A'));
 for(const points of [0,3,2.5,-2,99,'2'])assert.throws(()=>rules.teacherOralScore(s,{playerId:'s0',correct:true,points}),/Câu đúng cộng/);
 assert.throws(()=>rules.teacherOralScore(s,{playerId:'s0',correct:'false'}),/xác nhận/);
 assert.throws(()=>rules.teacherOralScore(s,{playerId:'missing',correct:false}),/Không tìm thấy/);
 assert.throws(()=>rules.teacherOralScore(s,{playerId:'s0',correct:false,points:1}),/trừ 2/);
 s.players[0].absent=true;
 assert.throws(()=>rules.teacherOralScore(s,{playerId:'s0',correct:false}),/đang vắng/);
 s.players[0].absent=false;s.players[0].archived=true;
 assert.throws(()=>rules.teacherOralScore(s,{playerId:'s0',correct:false}),/không tham gia/);
});
test('Saving and restoring two classrooms preserves only the edited class game score; KTTX unchanged',()=>{
 const state=multiClass();
 state.kttx=createAssessment(null,{classId:'7A',title:'Bài kiểm tra lớp 7A'});
 state.kttx=createAssessment(state.kttx,{classId:'7B',title:'Bài kiểm tra lớp 7B'});
 const originalKttx=structuredClone(state.kttx);
 const b=structuredClone(state.sessions['7B']);
 state.sessions['7A']=rules.teacherOralScore(state.sessions['7A'],{playerId:'s0',correct:false});
 state.sessions['7A']=rules.teacherOralScore(state.sessions['7A'],{playerId:'s1',correct:true});
 const restored=reload(state);
 assert.equal(get(restored.sessions['7A']).score,8);
 assert.equal(get(restored.sessions['7A'],'s1').score,12);
 assert.equal(get(restored.sessions['7B']).score,10);
 assert.deepEqual(restored.sessions['7B'],b);
 assert.deepEqual(restored.kttx,originalKttx);
 assert.equal(assessmentSummary(restored.kttx,{classId:'7A',studentId:'s0'}).approved,0);
 assert.equal(assessmentSummary(restored.kttx,{classId:'7B',studentId:'s0'}).approved,0);
});
test('Standard turn undo returns to its pre-turn game score without inventing extra oral credits',()=>{
 let s=rules.createSessionV3(roster('7A'));
 s=rules.teacherOralScore(s,{playerId:'s0',correct:true});
 assert.equal(get(s).score,12);
 s=rules.beginNameDraw(s,{rng:()=>0});
 s=rules.resolvePending(s);
 s=rules.acknowledgeNames(s);
 s=rules.undo(s);
 assert.equal(get(s).score,12);
 assert.equal(s.phase,'idle');
});
