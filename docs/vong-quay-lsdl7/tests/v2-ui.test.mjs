import test from 'node:test';
import assert from 'node:assert/strict';
import {makePlayers,pickWeighted} from '../core.mjs';
import {parsePastedSyllabus} from '../parser.mjs';
import {validateState} from '../validation.mjs';
import {qlabel,questionMeta,questionScopeKey,makeNameEntries,projectNameEntries,projectWheelEntries,projectedIndex} from '../ui.mjs';

function q(id,number,subject='history',type='mcq',sectionLabel='Phần I'){
 return {id,number,subject,type,sectionLabel,prompt:'Nội dung câu hỏi '+number,options:[],statements:[],answerText:'',correctOption:null,sourcePage:1,sourceEndPage:1,enabled:true,needsReview:false,issues:[]};
}
function leafEntries(qs){return qs.map(question=>({id:question.id,kind:'question',label:qlabel(question),weight:70/qs.length,colorIndex:0}));}
function fixture(qs=[q('q1',1),q('q16',16,'geography')]){
 const players=makePlayers(['Bạn Một','Bạn Hai']);
 return {version:1,classes:[{id:'class-1',name:'Lớp thử nghiệm',students:players.map(p=>({id:p.id,name:p.name}))}],selectedClassId:'class-1',decks:[{id:'deck-1',title:'Bộ thử nghiệm',questions:qs}],selectedDeckId:'deck-1',settings:{subject:'all',type:'all',packSize:2,events:false,sound:true},sessions:{'class-1':{players,phase:'idle',selectedId:null,round:3,queue:[],grades:[],questionIndex:0,result:null,event:null,multiplier:1,history:[],log:[]}}};
}
function assertPartition(leaves,regions){
 const ids=regions.flatMap(region=>region.memberIds||[region.id]);
 assert.equal(ids.length,leaves.length);
 assert.deepEqual([...ids].sort(),leaves.map(e=>e.id).sort());
 for(const region of regions){
  const members=new Set(region.memberIds||[region.id]);
  const sum=leaves.filter(e=>members.has(e.id)).reduce((n,e)=>n+e.weight,0);
  assert.ok(Math.abs(sum-region.weight)<1e-9);
 }
}

test('V2 imports retain duplicate source numbers across parts and geography Câu 16',()=>{
 const parsed=parsePastedSyllabus('LỊCH SỬ\nPHẦN I. TRẮC NGHIỆM\nCâu 1. Chọn thông tin về niên đại.\nA. Mốc thời gian\nB. Màu sắc\nC. Tên nhóm\nD. Âm thanh\nPHẦN II. TỰ LUẬN\nCâu 1. Trình bày cách học lịch sử.\nĐỊA LÍ\nPHẦN I. TRẮC NGHIỆM\nCâu 16. Chọn thông tin về mật độ dân số.\nA. Số dân trên diện tích\nB. Màu sắc\nC. Tên nhóm\nD. Âm thanh');
 assert.equal(parsed.questions.length,3);
 assert.deepEqual(parsed.questions.map(item=>item.sourceNumber),[1,1,16]);
 assert.deepEqual(parsed.questions.map(item=>item.sectionLabel),['Phần I','Phần II','Phần I']);
 assert.deepEqual(parsed.questions.map(item=>item.subject),['history','history','geography']);
 assert.equal(new Set(parsed.questions.map(item=>item.id)).size,3);
 const geography=parsed.questions.filter(item=>item.subject==='geography');
 assert.equal(qlabel(geography[0]),'Câu 16');
 assert.equal(questionMeta(geography[0]),'Địa lí · Phần I — Trắc nghiệm');
 assert.notEqual(questionScopeKey(parsed.questions[0]),questionScopeKey(parsed.questions[1]));
});

test('old unlabeled questions show the known type without inventing a section number',()=>{
 const old=q('old',16,'geography');delete old.sectionLabel;
 assert.equal(questionMeta(old),'Địa lí · Trắc nghiệm');
 assert.equal(qlabel(old),'Câu 16');
});

test('one name sector per student has exact weight and distinct duplicate aliases',()=>{
 const players=makePlayers(['Nguyễn Thị Thùy Dương','Trần Ngọc Bình','Trần Ngọc Bình']);
 players[0].weight=8;players[0].remaining=1;
 const leaves=makeNameEntries(players,players);
 assert.equal(leaves.length,3);
 assert.equal(leaves[0].weight,8);assert.equal(leaves[0].badge,'8 VÉ');
 assert.notEqual(leaves[1].label,leaves[2].label);
 assert.notEqual(leaves[1].compactLabel,leaves[2].compactLabel);
 assert.equal(leaves[0].fullLabel,'Nguyễn Thị Thùy Dương');
 assert.equal(pickWeighted(leaves,()=>.79).playerId,players[0].id);
 assert.equal(pickWeighted(leaves,()=>.81).playerId,players[1].id);
});

test('dense question projection retains every leaf once and exact selection weights',()=>{
 const qs=Array.from({length:42},(_,i)=>q('q'+i,i%21+1,i<21?'history':'geography'));
 const leaves=leafEntries(qs);
 leaves.push(...['double','quad','oct','lucky','choose','shield','revive','repair'].map((id,i)=>({id,kind:'event',label:id,weight:[7,4,1,5,5,3,2,3][i]})));
 const regions=projectWheelEntries(leaves,qs);
 assert.ok(regions.length<leaves.length);
 assertPartition(leaves,regions);
 for(let i=0;i<100;i++){
  let calls=0;const picked=pickWeighted(leaves,()=>{calls++;return i/100;});
  const display=regions[projectedIndex(regions,picked.id)];
  assert.equal(calls,1);assert.ok(display.memberIds.includes(picked.id));
 }
});

test('uneven parts and a short wheel use readable groups without dropping members',()=>{
 const sizes=[18,3,1,16,3,1],qs=[];
 sizes.forEach((size,group)=>{for(let i=1;i<=size;i++)qs.push(q('g'+group+'q'+i,i,group<3?'history':'geography',['mcq','tf','essay'][group%3],'Phần '+(group%3+1)));});
 const leaves=leafEntries(qs),regions=projectWheelEntries(leaves,qs,{minFraction:.10});
 assertPartition(leaves,regions);
 assert.ok(regions.every(region=>region.weight/70>=.1));
 const players=makePlayers(Array.from({length:40},(_,i)=>'Bạn '+i));players[0].weight=8;
 const names=makeNameEntries(players,players),nameGroups=projectNameEntries(names,{diameter:380});
 assertPartition(names,nameGroups);assert.ok(nameGroups.length<40);
 assert.equal(projectNameEntries(names,{diameter:540}).length,40);
});

test('gaps in enabled source numbers never become a false continuous range',()=>{
 const qs=[q('a',2),q('b',4),q('c',8)];
 const regions=projectWheelEntries(leafEntries(qs),qs,{maxQuestions:0});
 assert.equal(regions[0].label,'02, 04, 08');
 assert.ok(!regions[0].label.includes('–'));assertPartition(leafEntries(qs),regions);
});

test('V1 state migration preserves players, scores, credits, source numbers and storage version',()=>{
 const state=fixture();state.sessions['class-1'].players[0].score=23;state.sessions['class-1'].players[0].creditedQuestionIds=['old-source-q'];
 const before=structuredClone(state),next=validateState(state);
 assert.deepEqual(state,before);assert.equal(next.version,1);
 assert.deepEqual(next.classes,state.classes);assert.equal(next.sessions['class-1'].players[0].score,23);
 assert.deepEqual(next.sessions['class-1'].players[0].creditedQuestionIds,['old-source-q']);
 assert.equal(next.decks[0].questions[1].sourceNumber,16);assert.equal(next.decks[0].questions[1].deckId,'deck-1');
 assert.equal(next.settings.tv,true);assert.equal(next.settings.textSize,'large');assert.equal(next.settings.spinSpeed,'normal');
 next.settings.textSize='very-large';next.settings.motion='light';next.settings.spinSpeed='fast';
 assert.deepEqual(validateState(next).settings,next.settings);
});

test('old pending ticket draws and V2 weighted snapshots both survive validation unchanged',()=>{
 const state=fixture(),s=state.sessions['class-1'],p=s.players[0];
 s.pendingDraw={id:'draw-old',kind:'names',entry:{id:p.id+'-ticket-0',playerId:p.id,label:p.name,weight:1},eligibleIds:s.players.map(x=>x.id),queueIds:[],reviveId:null};
 const old=validateState(state).sessions['class-1'].pendingDraw;
 assert.equal(old.entry.id,p.id+'-ticket-0');assert.equal(old.entry.playerId,p.id);
 const leaves=makeNameEntries(s.players,s.players);
 s.pendingDraw={id:'draw-new',kind:'names',entry:leaves[0],frozenEntries:leaves,displayEntries:projectNameEntries(leaves),eligibleIds:s.players.map(x=>x.id),queueIds:[],queue:[],reviveId:null};
 const next=validateState(state).sessions['class-1'].pendingDraw;
 assert.deepEqual(next.entry,leaves[0]);assert.deepEqual(next.eligibleIds,s.players.map(x=>x.id));
 const bad=structuredClone(state);bad.sessions['class-1'].pendingDraw.displayEntries[0].weight=2;
 assert.throws(()=>validateState(bad),/trọng số/);
});

test('saved question packs and teacher acknowledgement phases survive reload validation',()=>{
 const state=fixture(),s=state.sessions['class-1'],qs=state.decks[0].questions;
 s.selectedId=s.players[0].id;s.phase='namesDone';
 const leaves=leafEntries(qs);
 s.pendingDraw={id:'draw-questions',kind:'questions',entry:leaves[1],frozenEntries:leaves,displayEntries:projectWheelEntries(leaves,qs),eligibleIds:[],queueIds:[qs[1].id,qs[0].id],queue:[qs[1],qs[0]],reviveId:null};
 assert.deepEqual(validateState(state).sessions['class-1'].pendingDraw.queueIds,['q16','q1']);
 s.pendingDraw=null;s.phase='packReveal';s.queue=[qs[1],qs[0]];
 const next=validateState(state).sessions['class-1'];
 assert.equal(next.phase,'packReveal');assert.equal(next.questionIndex,0);assert.deepEqual(next.grades,[]);assert.equal(next.showAnswer,false);
 s.phase='nameReveal';s.queue=[];assert.equal(validateState(state).sessions['class-1'].phase,'nameReveal');
});
