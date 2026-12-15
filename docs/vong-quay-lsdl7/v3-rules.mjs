import {inspectWheelSlots, slotQuestionExposure, MAX_SLOT_QUESTIONS} from './wheel-slots.mjs';
import {defaultTaskTemplates,inspectTaskTemplates,resolveTaskTemplate,templatesCanPair,templateQuestionExposure,MAX_TEMPLATE_QUESTIONS} from './task-templates.mjs';

/** V3/V4 classroom game. All public commands return a detached, serializable session.
 * Draws are chosen and persisted BEFORE animation; committing a draw never draws again.
 * This module has no DOM, clock, storage, network, or generated educational content.
 */
export const QUESTION_WEIGHTS = Object.freeze({mcq:1,short:2,essay:2,tf:4});
export const EVENT_DEFINITIONS = Object.freeze([
  ['lucky','MAY','May mắn','Chọn một trong hai câu; vẫn trả lời cả gói.'],
  ['choose','CHỌN','Tự chọn câu','Chọn câu đầu tiên trong phạm vi đang bật.'],
  ['teacher','THẦY','Thầy/cô chọn câu','Giáo viên chọn câu đầu tiên trong phạm vi đang bật.'],
  ['twin','ĐÔI','Sinh đôi','Thêm một bạn khác từ danh sách đã chốt; chấm riêng từng người.'],
  ['substitute','THAY','Chọn người thay','Một bạn đồng ý nhận vị trí; điểm thuộc người thực sự trả lời.'],
  ['revive','HỒI','Hồi sinh','Một bạn an toàn trở lại hàng chờ từ lượt quay tên kế tiếp.'],
  ['shield','KHIÊN','Thẻ bảo vệ','Chặn một lần tăng vé hoặc mất điểm; vẫn trả lời và sửa lỗi.'],
  ['double','×2','Nhân bản ×2','Chưa đạt mới tăng vé; thay phần trừ điểm sai.'],
  ['quad','×4','Nhân bản ×4','Chưa đạt mới nhân bốn, trần tám vé; thay phần trừ điểm sai.'],
  ['oct','×8','Nhân bản ×8','Tám vé trong một lần đủ điều kiện; cần ít nhất mười bạn trong tập tên.'],
  ['cleanse','GIẢI','Hóa giải','Gỡ hiệu ứng nhân bản đang còn thời hạn; vẫn nhận câu.'],
  ['swap','ĐỔI','Đổi câu','Đổi một câu trước khi chấm; giữ số nhiệm vụ và phạm vi.'],
  ['hint','GỢI','Gợi một từ','Giáo viên gợi một từ khóa đã xác nhận.'],
  ['time','+15s','Thêm 15 giây','Thêm thời gian chuẩn bị; giáo viên bắt đầu đồng hồ khi sẵn sàng.'],
  ['retry','SỬA','Cơ hội sửa đáp án','Sửa kết quả của một câu một lần trước khi chốt lượt.'],
  ['explain','VÌ SAO','Giải thích vì sao','Nêu thêm lý do hoặc sửa nhận định sai trong cùng nhiệm vụ.']
].map(([id,compactLabel,label,description])=>Object.freeze({id,compactLabel,label,description,weight:1})));

const clone = value => structuredClone(value);
const invariant = (condition, message) => {if(!condition)throw new Error(message);};
const own = (obj,key) => Object.prototype.hasOwnProperty.call(obj,key);
const int = (value,fallback,min,max) => Number.isInteger(value)&&value>=min&&value<=max?value:fallback;
const str = value => String(value??'').normalize('NFC').trim().replace(/\s+/g,' ');
const keyOfTerm = term => str(term).toLocaleLowerCase('vi-VN');
const record = value => value&&typeof value==='object'&&!Array.isArray(value);
const unique = values => [...new Set(values)];

export const COMPACT_EVENT_WEIGHTS = Object.freeze({shield:4,lucky:3,hint:2,revive:2,double:2,quad:1,oct:1});
function settings(config={}){
  const taskMode=['slots','templates'].includes(config.taskMode)?config.taskMode:'legacy';
  return {packSize:int(config.packSize,2,1,3),mixedPack:config.mixedPack!==false,
    taskMode,
    eventShare:typeof config.eventShare==='number'&&Number.isFinite(config.eventShare)&&config.eventShare>=0&&config.eventShare<=.8?config.eventShare:taskMode==='templates'?.15:.18,
    eventPreset:['compact','all'].includes(config.eventPreset)?config.eventPreset:taskMode==='templates'?'compact':'all',
    nameMode:config.nameMode==='twins'?'twins':'single',
    preset:['study','dramatic','uniform'].includes(config.preset)?config.preset:'study',
    events:config.events!==false,timerSeconds:int(config.timerSeconds,0,0,3600),
    questionCooldown:int(config.questionCooldown,0,0,100),prioritizeUnseen:!!config.prioritizeUnseen,
    allowSharedQuestion:config.allowSharedQuestion===true,
    passThreshold:typeof config.passThreshold==='number'&&config.passThreshold>=0&&config.passThreshold<1?config.passThreshold:.5};
}
function freshPlayer(student,index){
  const input=typeof student==='string'?{name:student}:student;
  invariant(input&&str(input.name),'Danh sách có học sinh thiếu tên.');
  return {id:String(input.id??`student-${index+1}`),name:str(input.name),weight:1,remaining:0,
    cooldown:0,score:10,safe:false,teacherHidden:false,absent:!!input.absent||input.present===false,archived:!!input.archived,
    answered:0,revived:0,shield:0,substitutionsUsed:0,replacementsUsed:0,
    creditedQuestionIds:[],creditedSourceIds:[],awaitingSafety:false,onBoard:false,eligibleFromRound:1};
}
export function createSessionV3(students,config={}){
  invariant(Array.isArray(students),'Danh sách học sinh không hợp lệ.');
  const players=students.map(freshPlayer);
  invariant(new Set(players.map(p=>p.id)).size===players.length,'Mỗi học sinh cần một mã riêng.');
  return {rulesVersion:3,id:str(config.id)||'game-v3',round:1,phase:'idle',settings:settings(config),
    players,turn:null,pendingDraw:null,lastDraw:null,history:[],log:[],tasks:[],questionStats:{},
    revivalCount:0,octUsed:false,nextId:1,luckyCycle:{normalCompleted:0,bonusDue:false,bonusCompleted:0}};
}
function assertSession(s){invariant(s?.rulesVersion===3&&Array.isArray(s.players),'Ván này không dùng luật V3.');}
function luckyStatus(s){
 const c=s.luckyCycle||{};
 const completed=Number.isInteger(c.normalCompleted)?Math.min(3,Math.max(0,c.normalCompleted)):0;
 return {normalCompleted:completed,bonusDue:!!c.bonusDue,bonusCompleted:c.bonusCompleted||0,
  bonusActive:!!s.turn?.bonusRound,remaining:Math.max(0,3-completed)};
}
export function luckyScheduleStatus(session){assertSession(session);return luckyStatus(session);}
function edit(s){assertSession(s);return clone(s);}
function allocate(s,prefix){const id=`${s.id}:${prefix}:${s.nextId}`;s.nextId+=1;return id;}
function addLog(s,type,details={}){s.log.push({id:allocate(s,'log'),type,round:s.round,...clone(details)});if(s.log.length>250)s.log.splice(0,s.log.length-250);}
function player(s,id){const result=s.players.find(p=>p.id===id);invariant(result,'Không tìm thấy học sinh trong ván.');return result;}
function taskPending(s,id){return s.tasks.some(t=>t.playerId===id&&t.status==='pending');}
function available(s,p,{allowOnBoard=false,ignoreCooldown=false}={}){
  return !p.safe&&!p.teacherHidden&&!p.absent&&!p.archived&&p.present!==false&&(!p.onBoard||allowOnBoard)&&
    !taskPending(s,p.id)&&(ignoreCooldown||(p.cooldown||0)===0)&&(p.eligibleFromRound||1)<=s.round;
}
function namePoolInfo(s){
  const ready=s.players.filter(p=>available(s,p));if(ready.length)return {players:ready,restAdvance:0};
  const resting=s.players.filter(p=>available(s,p,{ignoreCooldown:true}));
  if(!resting.length)return {players:[],restAdvance:0};
  const restAdvance=Math.min(...resting.map(p=>p.cooldown||0));
  return {players:resting.filter(p=>(p.cooldown||0)===restAdvance),restAdvance};
}
export function eligiblePlayersV3(s){assertSession(s);const info=namePoolInfo(s);return info.players.map(p=>({...clone(p),cooldown:0}));}
export function nameEntriesV3(s){
  const pool=eligiblePlayersV3(s);
  return pool.map(p=>({id:p.id,playerId:p.id,kind:'name',label:p.name,fullLabel:p.name,
    weight:p.weight===8&&pool.length<10?2:Math.max(1,p.weight||1)}));
}
function pick(entries,rng=Math.random){
  invariant(entries.length>0,'Không còn mục đủ điều kiện để quay.');
  const value=rng();invariant(Number.isFinite(value)&&value>=0&&value<1,'Nguồn ngẫu nhiên không hợp lệ.');
  const total=entries.reduce((sum,e)=>sum+e.weight,0);invariant(total>0&&Number.isFinite(total),'Trọng số không hợp lệ.');
  let cursor=value*total;
  for(const entry of entries){cursor-=entry.weight;if(cursor<0)return entry;}
  return entries.at(-1);
}
function wheel(entries,winner){return {entries:clone(entries),winningId:winner.id,winningIndex:entries.findIndex(e=>e.id===winner.id)};}
function effects(){return {multiplier:1,extraSeconds:0,swapAvailable:false,swapUsed:false,retryAvailable:false,
  retryUsed:false,hintAvailable:false,hintUsed:false,hintText:'',requireExplanation:false};}
function participant(s,playerId){return {id:allocate(s,'participant'),playerId,originalPlayerId:null,status:'waiting',
  pack:[],grades:[],questionIndex:0,event:null,effects:effects(),result:null};}
export function activeParticipant(s){return s.turn?.participants.find(p=>p.playerId===s.turn.activeParticipantId)||null;}
function getParticipant(s,id){const p=s.turn?.participants.find(p=>p.playerId===(id||s.turn.activeParticipantId)||p.id===id);invariant(p,'Chưa có học sinh đang nhận nhiệm vụ.');return p;}
function turnSettings(s){return s.turn?.settings||s.settings;}
function usesSlots(s){return turnSettings(s).taskMode==='slots';}
function usesTemplates(s){return turnSettings(s).taskMode==='templates';}
function usesExactTasks(s){return usesSlots(s)||usesTemplates(s);}
function setPhase(s,p){
  if(p.result)s.phase='result';
  else if(p.event&&!p.event.resolved)s.phase='event';
  else if(!p.pack.length)s.phase='namesDone';
  else s.phase=p.status==='answering'?'question':'packReveal';
}
function sourceKey(q,deckId){return `${q.sourceSetId||deckId||q.deckId||''}::${q.sourceQuestionId||q.parentQuestionId||q.sourceId||q.id}`;}
export function sourceQuestionKey(q,deckId){return sourceKey(q,deckId);}
function weightFor(q,config){if(config.preset==='uniform')return 1;if(config.preset==='dramatic')return {mcq:1,short:3,essay:2,tf:6}[q.type]||1;return QUESTION_WEIGHTS[q.type]||1;}
function snapshotQuestion(q,deckId){return {...clone(q),deckId:deckId??q.deckId??'',sourceKey:sourceKey(q,deckId)};}
function questionsInScope(questions,deckId){
  invariant(Array.isArray(questions),'Danh sách câu hỏi không hợp lệ.');
  const ids=new Set();return questions.filter(q=>q&&typeof q.id==='string'&&q.enabled!==false&&!q.disabled).filter(q=>{
    if(ids.has(q.id))return false;ids.add(q.id);return true;
  }).map(q=>snapshotQuestion(q,deckId));
}
function questionEntry(q,config){return {id:q.id,kind:'question',questionId:q.id,label:q.label||`${q.type} ${q.sourceNumber??q.number??''}`,
  compactLabel:q.code||'',weight:weightFor(q,config),question:clone(q)};}
function checkpoint(s){
  // Only idle name draws create checkpoints. Undo needs the pre-turn state,
  // not a previous animation's repeated question payload or nested history.
  const snapshot=clone({...s,history:[],pendingDraw:null,lastDraw:null});
  s.history.push({id:allocate(s,'undo'),snapshot});if(s.history.length>30)s.history.shift();
}

export function beginNameDraw(session,{mode,rng=Math.random}={}){
  const s=edit(session);invariant(!s.pendingDraw,'Kết quả quay trước đang chờ công bố.');invariant(!s.turn&&s.phase==='idle','Hãy hoàn tất lượt hiện tại trước.');
  const selectedMode=mode||s.settings.nameMode;invariant(['single','twins'].includes(selectedMode),'Chế độ chọn tên không hợp lệ.');
  const poolInfo=namePoolInfo(s),entries=nameEntriesV3(s);invariant(entries.length>=(selectedMode==='twins'?2:1),'Chưa đủ học sinh hợp lệ cho chế độ này.');
  checkpoint(s);
  const first=pick(entries,rng),selectedIds=[first.id],wheels=[wheel(entries,first)];
  if(selectedMode==='twins'){const rest=entries.filter(e=>e.id!==first.id),second=pick(rest,rng);selectedIds.push(second.id);wheels.push(wheel(rest,second));}
  s.pendingDraw={id:allocate(s,'draw'),kind:'names',mode:selectedMode,entries:clone(entries),eligibleIds:entries.map(e=>e.id),selectedIds,wheels,settings:clone(s.settings),bonusRound:luckyStatus(s).bonusDue,restAdvance:poolInfo.restAdvance,
    warnings:poolInfo.restAdvance?['Các bạn còn lại đã hoàn tất lượt nghỉ; mở lại nhóm đủ điều kiện.']:[]};
  return s;
}

function uniqueSources(questions){const seen=new Set();return questions.filter(q=>{const key=q.sourceKey||sourceKey(q);if(seen.has(key))return false;seen.add(key);return true;});}
function questionPool(s,questions,{participantId,deckId,allowSharedQuestion}={}){
  const config=turnSettings(s),p=s.turn?getParticipant(s,participantId):null;
  const scope=questionsInScope(questions,deckId),otherSources=new Set((s.turn?.participants||[]).filter(x=>x!==p).flatMap(x=>x.pack.map(q=>q.sourceKey||sourceKey(q))));
  const shared=allowSharedQuestion===true||config.allowSharedQuestion===true;
  let disjoint=scope.filter(q=>!otherSources.has(q.sourceKey));
  const warnings=[];
  if(!disjoint.length&&scope.length&&otherSources.size){
    if(shared){disjoint=scope;warnings.push('Hai bạn dùng chung câu và trả lời độc lập theo lựa chọn đã công bố.');}
    else return {scope,pool:[],packPool:[],warnings:['Cần cho phép dùng chung câu để trả lời độc lập, hoặc chọn bộ câu còn đủ câu riêng.'],sharedRequired:true,cycleReset:false};
  }
  const cycle=config.questionCooldown||0;
  let pool=disjoint.filter(q=>!cycle||!s.questionStats[q.sourceKey]||s.round-s.questionStats[q.sourceKey].lastRound>cycle);
  let cycleReset=false;
  if(!pool.length&&disjoint.length){pool=disjoint;cycleReset=true;warnings.push('Các câu trong phạm vi đều đang nghỉ: bắt đầu vòng ôn mới.');}
  // The first draw still prefers a fresh source for the other student. An explicit
  // shared-answer decision may fill the rest of that student's announced package.
  const packPool=shared&&otherSources.size
    ? [...pool,...scope.filter(q=>otherSources.has(q.sourceKey)&&!pool.some(x=>x.id===q.id))]
    : pool;
  if(config.prioritizeUnseen){const unseen=pool.filter(q=>!s.questionStats[q.sourceKey]?.asked);if(unseen.length)pool=unseen;}
  return {scope,pool,packPool,warnings,sharedRequired:false,cycleReset};
}

/** V4 builds whole slots before applying scope, overlap, and cooldown rules.
 * An ineligible member disables its entire bundle. No filtering may silently
 * shrink an announced bundle into a different package.
 */
function slotPool(s,questions,{participantId,deckId,wheelSlots=[]}={}){
  const config=turnSettings(s),p=s.turn?getParticipant(s,participantId):null;
  const scope=questionsInScope(questions,deckId);
  const prepared=inspectWheelSlots(scope,wheelSlots);
  const all=prepared.entries.map(entry=>({...entry,
    weight:entry.slotKind==='single'&&!entry.configuredWeight?weightFor(entry.question,config):entry.weight}));
  const otherSources=new Set((s.turn?.participants||[]).filter(x=>x!==p).flatMap(x=>x.pack.map(q=>q.sourceKey||sourceKey(q))));
  const waitingOthers=(s.turn?.participants||[]).filter(x=>x!==p&&!x.pack.length&&!x.result).length;
  const shared=config.allowSharedQuestion===true,warnings=[],disabledSlots=clone(prepared.disabledSlots);
  const reject=(entry,reason)=>disabledSlots.push({slotId:entry.slotId,label:entry.label,questionIds:entry.questionIds.slice(),enabled:true,reason});
  const disjoint=[];
  for(const entry of all){
    if(!shared&&entry.questions.some(q=>otherSources.has(q.sourceKey))){reject(entry,'Tổ hợp có câu nguồn đã giao cho bạn còn lại.');continue;}
    if(p?.effects.swapAvailable&&!scope.some(q=>!entry.questions.some(first=>first.sourceKey===q.sourceKey)&&(shared||!otherSources.has(q.sourceKey)))){
      reject(entry,'Thẻ Đổi câu cần một câu khác ngoài tổ hợp này.');continue;
    }
    // Before the first twin package lands, leave at least one complete slot
    // for the waiting partner, rather than shortening the winning bundle.
    if(!shared&&waitingOthers&& !all.some(other=>other.id!==entry.id&&other.questions.every(q=>!otherSources.has(q.sourceKey)&&!entry.questions.some(chosen=>chosen.sourceKey===q.sourceKey)))){
      reject(entry,'Ô này không để lại ô nhiệm vụ riêng cho bạn sinh đôi.');continue;
    }
    disjoint.push(entry);
  }
  const sharedRequired=!shared&&!disjoint.length&&all.length>0&&(otherSources.size>0||waitingOthers>0);
  if(sharedRequired)warnings.push('Không còn hai ô nhiệm vụ riêng phù hợp. Hãy công bố dùng chung câu hoặc đổi phạm vi trước khi quay.');
  if(shared&&otherSources.size)warnings.push('Đã công bố dùng chung câu: hai bạn trả lời độc lập; từng ô vẫn giữ nguyên danh sách.');
  const cycle=config.questionCooldown||0;
  let pool=disjoint.filter(entry=>entry.questions.every(q=>!cycle||!s.questionStats[q.sourceKey]||s.round-s.questionStats[q.sourceKey].lastRound>cycle));
  let cycleReset=false;
  if(!pool.length&&disjoint.length){pool=disjoint;cycleReset=true;warnings.push('Các ô trong phạm vi đều có câu đang nghỉ: bắt đầu vòng ôn mới.');}
  else if(cycle)for(const entry of disjoint)if(!pool.some(e=>e.id===entry.id))reject(entry,'Tổ hợp có câu đang trong thời hạn nghỉ.');
  if(config.prioritizeUnseen){
    const unseen=pool.filter(entry=>entry.questions.every(q=>!s.questionStats[q.sourceKey]?.asked));
    if(unseen.length){for(const entry of pool)if(!unseen.some(e=>e.id===entry.id))reject(entry,'Đang ưu tiên ô gồm các câu chưa được hỏi.');pool=unseen;}
  }
  const used=new Set(pool.flatMap(entry=>entry.questionIds));
  return {scope,pool,packPool:scope.filter(q=>used.has(q.id)),warnings,sharedRequired,cycleReset,disabledSlots,
    questionCount:used.size,sourceCount:uniqueSources(scope.filter(q=>used.has(q.id))).length};
}

/** A template is a whole promise, even when its members are sampled later.
 * Keep the bank and all template settings frozen for the entire twin turn.
 */
function swapGroup(q){return [q.type,q.sourceSetId||q.deckId||'',q.exerciseType==='calculation'?q.worksheetKind||'':''].join('::');}
function templateSwapPossible(entry,scope){
  const byId=new Map(scope.map(q=>[q.id,q])),groups=new Map();
  for(const q of uniqueSources(scope)){const group=swapGroup(q);groups.set(group,(groups.get(group)||0)+1);}
  const first=entry.eligibleComponents[0],firstIds=first.kind==='fixed'?first.questionIds.slice(0,1):first.questionIds;
  const firstGroups=new Set(firstIds.map(id=>byId.get(id)).filter(Boolean).map(swapGroup));
  for(const [group,availableCount] of groups){
    if(!firstGroups.has(group))continue;
    let upperBound=0,hasSelectedSource=false;
    for(const part of entry.eligibleComponents){
      const possible=part.questionIds.map(id=>byId.get(id)).filter(q=>q&&swapGroup(q)===group).length;
      if(possible)hasSelectedSource=true;
      upperBound+=part.kind==='fixed'?possible:Math.min(part.count,possible);
    }
    if(hasSelectedSource&&availableCount>upperBound)return true;
  }
  return false;
}
function templatePool(s,questions,{participantId,deckId,taskTemplates}={}){
  const config=turnSettings(s),p=s.turn?getParticipant(s,participantId):null;
  const frozen=s.turn?.templateSnapshot;
  const scope=frozen?clone(frozen.questions):questionsInScope(questions,deckId);
  const templates=frozen?.taskTemplates??taskTemplates??defaultTaskTemplates(scope).templates;
  const original=inspectTaskTemplates(scope,templates),warnings=[];
  const otherSources=new Set((s.turn?.participants||[]).filter(x=>x!==p).flatMap(x=>x.pack.map(q=>q.sourceKey||sourceKey(q))));
  const waitingOthers=(s.turn?.participants||[]).filter(x=>x!==p&&!x.pack.length&&!x.result).length;
  const shared=config.allowSharedQuestion===true;
  let availableScope=shared?scope:scope.filter(q=>!otherSources.has(q.sourceKey));
  const disjoint=inspectTaskTemplates(availableScope,templates);
  let candidates=disjoint.entries,disabledTemplates=clone(disjoint.disabledTemplates),cycleReset=false;
  const cycle=config.questionCooldown||0;
  if(cycle){
    const rested=availableScope.filter(q=>!s.questionStats[q.sourceKey]||s.round-s.questionStats[q.sourceKey].lastRound>cycle);
    const restedReport=inspectTaskTemplates(rested,templates);
    if(!restedReport.entries.length&&candidates.length){cycleReset=true;warnings.push('Không còn gói trọn vẹn hết thời hạn nghỉ: bắt đầu vòng ôn mới.');}
    else {availableScope=rested;candidates=restedReport.entries;disabledTemplates=clone(restedReport.disabledTemplates);}
  }
  if(config.prioritizeUnseen){
    // This optional policy is disclosed and frozen; it must not be described as
    // the default uniform sampling across all sources.
    const unseen=availableScope.filter(q=>!s.questionStats[q.sourceKey]?.asked),report=inspectTaskTemplates(unseen,templates);
    if(report.entries.length){availableScope=unseen;candidates=report.entries;disabledTemplates=clone(report.disabledTemplates);warnings.push('Đang ưu tiên nguồn chưa ôn: xác suất chỉ tính trong nhóm ưu tiên đủ gói.');}
  }
  const reject=(entry,reason)=>disabledTemplates.push({id:entry.templateId,templateId:entry.templateId,slotId:entry.templateId,label:entry.label,enabled:true,reason});
  let pool=candidates.filter(entry=>{
    if(p?.effects.swapAvailable&&!templateSwapPossible(entry,availableScope)){reject(entry,'Thẻ Đổi câu cần một nguồn cùng dạng/phần ngoài nguyên gói.');return false;}
    if(!shared&&waitingOthers&&!candidates.some(other=>templatesCanPair(entry,other,availableScope))){reject(entry,'Gói này không để lại đủ nguồn cho một gói nguyên vẹn của bạn sinh đôi.');return false;}
    return true;
  });
  const sharedRequired=!shared&&!pool.length&&original.entries.length>0&&(otherSources.size>0||waitingOthers>0);
  if(sharedRequired)warnings.push('Không còn hai gói trọn vẹn không trùng nguồn. Công bố dùng chung câu hoặc chọn phạm vi khác trước khi quay.');
  if(shared&&otherSources.size)warnings.push('Đã công bố dùng chung câu: mỗi bạn nhận đủ gói và được chấm độc lập.');
  if(!shared&&waitingOthers)warnings.push('Sinh đôi: bốc có điều kiện để luôn còn một gói nguyên vẹn cho bạn tiếp theo.');
  const used=new Set(pool.flatMap(entry=>entry.eligibleComponents.flatMap(c=>c.questionIds)));
  return {scope,pool,packPool:availableScope.filter(q=>used.has(q.id)),availableScope,partnerTemplates:!shared&&waitingOthers?candidates:[],
    warnings,sharedRequired,cycleReset,disabledTemplates,disabledSlots:clone(disabledTemplates),
    questionCount:used.size,sourceCount:uniqueSources(availableScope.filter(q=>used.has(q.id))).length,
    conditional:!shared&&waitingOthers>0};
}

function exactPool(s,questions,options){return usesTemplates(s)?templatePool(s,questions,options):slotPool(s,questions,options);}
function multiplierEligible(s,p,factor){
  const owner=player(s,p.playerId),target=Math.min(8,owner.weight*factor);
  const poolSize=s.players.filter(x=>available(s,x,{allowOnBoard:true})).length;
  if(target<=owner.weight)return {eligible:false,reason:'Thẻ không làm tăng số vé đang có.',target,poolSize};
  if(target===8&&poolSize<10)return {eligible:false,reason:'Cần ít nhất 10 học sinh đủ điều kiện để tạo mức 8 vé.',target,poolSize};
  if(target===8&&s.octUsed)return {eligible:false,reason:'Phiên này đã áp dụng mức 8 vé một lần.',target,poolSize};
  return {eligible:true,reason:'',target,poolSize};
}
function reviveCandidates(s){return s.players.filter(p=>p.safe&&!p.teacherHidden&&!p.absent&&!p.archived&&p.present!==false&&!p.onBoard&&!taskPending(s,p.id)&&p.revived<1);}
function substituteCandidates(s,p){
  const ids=new Set(s.turn?.participants.map(x=>x.playerId));
  return s.players.filter(x=>available(s,x)&&!ids.has(x.id)&&(x.substitutionsUsed||0)<1);
}
function twinEntries(s){
  if(!s.turn||s.turn.participants.length!==1)return [];
  const used=new Set(s.turn.participants.map(p=>p.playerId));
  return (s.turn.nameSnapshot.entries||[]).filter(e=>!used.has(e.id)&&available(s,player(s,e.id)));
}
export function eventEligibility(s,questions,{participantId,deckId,wheelSlots=[],taskTemplates}={}){
  assertSession(s);const p=s.turn?getParticipant(s,participantId):null;
  const exact=usesExactTasks(s),templates=usesTemplates(s),info=exact?exactPool(s,questions,{participantId,deckId,wheelSlots,taskTemplates}):questionPool(s,questions,{participantId,deckId}),scope=exact?info.packPool:info.pool;
  const distinct=uniqueSources(scope).length,config=turnSettings(s);
  return EVENT_DEFINITIONS.map(def=>{
    const result={...def,eventId:def.id,eligible:true,reason:'',targetIds:[],weight:config.eventPreset==='compact'?(COMPACT_EVENT_WEIGHTS[def.id]||1):1};
    if(exact&&def.id==='lucky')result.description='Chọn một trong hai ô nhiệm vụ đã công bố; làm đúng các câu trong ô được chọn.';
    if(exact&&def.id==='choose')result.description='Tự chọn một ô nhiệm vụ hoàn chỉnh trong phạm vi đang bật.';
    if(exact&&def.id==='teacher')result.description='Thầy/cô chọn một ô nhiệm vụ hoàn chỉnh; không tự thêm câu.';
    const reject=reason=>{result.eligible=false;result.reason=reason;};
    if(!p)reject('Cần gọi học sinh trước.');
    else if(!config.events&&!s.turn?.bonusRound)reject('Biến cố đang tắt.');
    else if(config.eventPreset==='compact'&&!s.turn?.bonusRound&&!COMPACT_EVENT_WEIGHTS[def.id])reject('Thẻ nằm trong thư viện mở rộng; bộ gọn hiện dùng 7 loại thẻ.');
    else if(s.turn.eventUsed)reject('Lượt này đã nhận một biến cố.');
    else if(p.pack.length||p.result)reject('Gói câu của học sinh đã được chốt.');
    else if(!distinct)reject('Chưa có câu trong phạm vi để tiếp tục học bài.');
    else if(scope.some(q=>q.id==='event:'+def.id))reject('Mã câu trùng mã thẻ này; hãy đổi mã câu để bật thẻ.');
    if(!result.eligible)return result;
    if(def.id==='lucky'&&(exact?info.pool.length<2:distinct<2))reject(exact?'Cần hai ô nhiệm vụ hợp lệ để lựa chọn.':'Cần hai câu nguồn khác nhau để lựa chọn.');
    if(def.id==='twin'){
      result.targetIds=twinEntries(s).map(e=>e.id);
      if(s.turn.participants.length>=2)reject('Lượt đã có hai học sinh.');
      else if(!result.targetIds.length)reject('Không còn bạn khác trong danh sách tên đã chốt.');
      else if(distinct<2&&!config.allowSharedQuestion)reject('Cần hai câu khác nhau hoặc công bố cho phép dùng chung câu.');
      else if(exact&&!config.allowSharedQuestion&&!info.pool.some(entry=>info.pool.some(other=>templates?templatesCanPair(entry,other,info.availableScope):other.id!==entry.id&&other.questions.every(q=>!entry.questions.some(first=>first.sourceKey===q.sourceKey)))))reject('Cần hai ô nhiệm vụ không trùng câu, hoặc công bố dùng chung câu.');
    }
    if(def.id==='substitute'){
      result.targetIds=substituteCandidates(s,p).map(x=>x.id);
      if((player(s,p.playerId).replacementsUsed||0)>=1||p.originalPlayerId)reject('Vị trí này đã dùng quyền làm thay.');
      else if(!result.targetIds.length)reject('Không còn người đủ điều kiện làm thay.');
    }
    if(def.id==='revive'){
      result.targetIds=reviveCandidates(s).map(x=>x.id);
      if(s.revivalCount>=3)reject('Phiên đã dùng đủ ba lần hồi sinh.');
      else if(!result.targetIds.length)reject('Chưa có bạn an toàn đủ điều kiện hồi sinh.');
    }
    const factor={double:2,quad:4,oct:8}[def.id];
    if(factor){const m=multiplierEligible(s,p,factor);Object.assign(result,{factor,targetWeight:m.target,eligiblePoolSize:m.poolSize});if(!m.eligible)reject(m.reason);}
    if(def.id==='cleanse'&&!(player(s,p.playerId).weight>1&&player(s,p.playerId).remaining>0))reject('Chưa có hiệu ứng nhân bản còn thời hạn để gỡ.');
    const distinctForPack=uniqueSources(info.packPool).length;
    if(def.id==='swap'&&(exact?!info.pool.some(entry=>templates?templateSwapPossible(entry,info.availableScope):scope.some(q=>!entry.questions.some(first=>first.sourceKey===q.sourceKey))):distinctForPack<=Math.min(config.packSize,distinctForPack)))reject('Cần một câu khác ngoài gói, cùng dạng/phần để đổi.');
    if(def.id==='time'&&config.timerSeconds<=0)reject('Đồng hồ chuẩn bị đang tắt.');
    return result;
  });
}
export function questionEntriesV3(s,questions,{participantId,deckId,wheelSlots=[],taskTemplates}={}){
  // Guaranteed lucky round after three COMPLETED answering rounds.
  // Only beneficial event cards appear on the first question draw; the pupil
  // still receives and answers a real task afterward. The ordinary template
  // pool and all previously earned grades remain untouched.
  if(s.turn?.bonusRound&&!s.turn.eventUsed){
    const eligible=eventEligibility(s,questions,{participantId,deckId,wheelSlots,taskTemplates})
      .filter(e=>e.eligible&&['lucky','shield','hint','choose','teacher','retry','time','swap'].includes(e.id));
    const total=eligible.reduce((sum,e)=>sum+e.weight,0);
    invariant(total>0,'Lượt may mắn cần ít nhất một thẻ đủ điều kiện. Hãy bật câu hỏi trước khi quay.');
    return eligible.map(e=>({...e,id:'event:'+e.id,eventId:e.id,kind:'event',
      sourceWeight:e.weight,weight:e.weight/total*100}));
  }
  if(usesExactTasks(s)){
    const info=exactPool(s,questions,{participantId,deckId,wheelSlots,taskTemplates});
    const events=eventEligibility(s,questions,{participantId,deckId,wheelSlots,taskTemplates}).filter(e=>e.eligible).map(e=>({...e,id:'event:'+e.id,eventId:e.id,kind:'event'}));
    const requested=turnSettings(s).eventShare??(usesTemplates(s)?.15:.18),share=events.length&&info.pool.length?requested:0;
    const total=info.pool.reduce((sum,e)=>sum+e.weight,0);
    const eventTotal=events.reduce((sum,e)=>sum+e.weight,0);
    const tasks=info.pool.map(entry=>({...entry,sourceWeight:entry.weight,weight:total?entry.weight/total*(1-share)*100:0}));
    return [...tasks,...(share>0?events.map(entry=>({...entry,sourceWeight:entry.weight,weight:share*100*entry.weight/eventTotal})):[])];
  }
  const config=turnSettings(s),pool=questionPool(s,questions,{participantId,deckId}).pool;
  return [...pool.map(q=>questionEntry(q,config)),...eventEligibility(s,questions,{participantId,deckId}).filter(e=>e.eligible).map(e=>({...e,id:'event:'+e.id,eventId:e.id,kind:'event',weight:1}))];
}
export function questionPoolStatus(s,questions,options={}){
  if(usesTemplates(s)){
    const info=templatePool(s,questions,options),entries=questionEntriesV3(s,questions,options);
    return {questionCount:info.questionCount,sourceCount:info.sourceCount,slotCount:info.pool.length,templateCount:info.pool.length,
      singleCount:info.pool.filter(entry=>entry.taskCount===1).length,bundleCount:info.pool.filter(entry=>entry.taskCount>1).length,
      eventCount:entries.filter(entry=>entry.kind==='event').length,disabledSlots:clone(info.disabledTemplates),disabledTemplates:clone(info.disabledTemplates),
      questionExposure:templateQuestionExposure(entries,info.availableScope,{conditional:info.conditional}),
      sharedRequired:info.sharedRequired,cycleReset:info.cycleReset,warnings:clone(info.warnings)};
  }
  if(usesSlots(s)){
    const info=slotPool(s,questions,options),entries=questionEntriesV3(s,questions,options);
    return {questionCount:info.questionCount,sourceCount:info.sourceCount,slotCount:info.pool.length,
      singleCount:info.pool.filter(entry=>entry.slotKind==='single').length,bundleCount:info.pool.filter(entry=>entry.slotKind==='bundle').length,
      eventCount:entries.filter(entry=>entry.kind==='event').length,disabledSlots:clone(info.disabledSlots),
      questionExposure:slotQuestionExposure(entries),sharedRequired:info.sharedRequired,cycleReset:info.cycleReset,warnings:clone(info.warnings)};
  }
  const info=questionPool(s,questions,options);return {questionCount:info.pool.length,sourceCount:uniqueSources(info.packPool).length,
    sharedRequired:info.sharedRequired,cycleReset:info.cycleReset,warnings:clone(info.warnings)};
}
function makePack(s,p,first,scope,rng,{allowSharedQuestion=false}={}){
  const config=turnSettings(s),pack=[clone(first)],warnings=[];
  let candidates=scope.filter(q=>q.sourceKey!==first.sourceKey);
  const otherSources=new Set(s.turn.participants.filter(x=>x!==p).flatMap(x=>x.pack.map(q=>q.sourceKey)));
  const waitingOthers=s.turn.participants.filter(x=>x!==p&&!x.pack.length&&!x.result).length;
  const isShared=allowSharedQuestion||config.allowSharedQuestion;
  let target=Math.min(config.packSize,uniqueSources(scope).length);
  if(waitingOthers&&!isShared){const available=uniqueSources(scope).length;target=Math.min(target,Math.max(1,available-waitingOthers));}
  if(target<config.packSize)warnings.push(`Phạm vi hiện có đủ ${target} nhiệm vụ riêng cho bạn này; gói được công bố trước khi làm.`);
  while(pack.length<target&&candidates.length){
    const disjoint=candidates.filter(q=>!otherSources.has(q.sourceKey));
    let options=disjoint.length?disjoint:isShared?candidates:[];
    if(!options.length)break;
    if(config.mixedPack&&pack.length===1){const opposite=options.filter(q=>(first.type==='mcq')!==(q.type==='mcq'));if(opposite.length)options=opposite;}
    if(config.prioritizeUnseen){const unseen=options.filter(q=>!s.questionStats[q.sourceKey]?.asked);if(unseen.length)options=unseen;}
    const picked=pick(options.map(q=>questionEntry(q,config)),rng).question;
    pack.push(clone(picked));candidates=candidates.filter(q=>q.sourceKey!==picked.sourceKey);
  }
  if(pack.some(q=>otherSources.has(q.sourceKey)))warnings.push('Có câu dùng chung với bạn còn lại; hai bạn trả lời và được chấm độc lập theo lựa chọn đã công bố.');
  return {pack,warnings};
}
function eventOutcome(s,p,entry,scope,rng,choicePool=scope,slotChoices=[],templateInfo=null){
  const definition=EVENT_DEFINITIONS.find(e=>e.id===entry.eventId);
  const ev={...definition,description:entry.description||definition.description,resolved:false,choices:[],targetIds:clone(entry.targetIds||[]),chosenId:null,
    questionPool:clone(scope),targetId:null};
  if(['lucky','choose','teacher'].includes(ev.id)){
    if(usesExactTasks(s)){
      ev.choiceMode='slots';
      if(ev.id==='lucky'){
        const first=pick(slotChoices,rng),second=pick(slotChoices.filter(option=>option.id!==first.id),rng);
        ev.choices=clone([first,second]);
      }else ev.choices=clone(slotChoices);
      if(usesTemplates(s)){
        ev.templateChoices=true;
        ev.choices=ev.choices.map(choice=>resolveTaskTemplate(choice,templateInfo.availableScope,rng,{partnerTemplates:templateInfo.partnerTemplates}));
      }
    }else{
      const candidates=uniqueSources(choicePool);
      if(ev.id==='lucky'){
        const first=pick(candidates.map(q=>questionEntry(q,turnSettings(s))),rng).question;
        const second=pick(candidates.filter(q=>q.sourceKey!==first.sourceKey).map(q=>questionEntry(q,turnSettings(s))),rng).question;
        ev.choices=[clone(first),clone(second)];
      }else ev.choices=clone(candidates);
    }
  }
  if(ev.id==='twin')ev.targetId=pick(twinEntries(s),rng).id;
  if(entry.factor){ev.factor=entry.factor;ev.targetWeight=entry.targetWeight;ev.eligiblePoolSize=entry.eligiblePoolSize;}
  return ev;
}
export function beginQuestionDraw(session,{questions,deckId,wheelSlots=[],taskTemplates,rng=Math.random,participantId,allowSharedQuestion}={}){
  const s=edit(session);invariant(!s.pendingDraw,'Kết quả quay trước đang chờ công bố.');
  const p=getParticipant(s,participantId);invariant(!p.result&&!p.pack.length,'Học sinh đã có gói câu.');
  invariant(!p.event||p.event.resolved,'Hãy công bố và xử lý biến cố trước.');
  if(allowSharedQuestion===true)s.turn.settings.allowSharedQuestion=true;
  if(usesTemplates(s)&&!s.turn.templateSnapshot){
    const scope=questionsInScope(questions,deckId);
    s.turn.templateSnapshot={questions:scope,taskTemplates:clone(taskTemplates??defaultTaskTemplates(scope).templates)};
  }
  const exact=usesExactTasks(s),info=exact?exactPool(s,questions,{participantId:p.playerId,deckId,wheelSlots,taskTemplates}):questionPool(s,questions,{participantId:p.playerId,deckId,allowSharedQuestion});
  invariant(!info.sharedRequired,info.warnings[0]);
  invariant(info.pool.length,'Không còn câu hỏi trong phạm vi đang bật.');
  if(s.turn.participants.length>1&&uniqueSources(info.scope).length<2&&!s.turn.settings.allowSharedQuestion)
    throw new Error('Chỉ có một câu nguồn: cần công bố dùng chung câu để hai bạn trả lời độc lập, hoặc chuyển sang cá nhân.');
  s.turn.activeParticipantId=p.playerId;
  const entries=questionEntriesV3(s,questions,{participantId:p.playerId,deckId,wheelSlots,taskTemplates});
  let entry=pick(entries,rng);
  if(usesTemplates(s)&&entry.kind==='question')entry=resolveTaskTemplate(entry,info.availableScope,rng,{partnerTemplates:info.partnerTemplates});
  const drawn={id:allocate(s,'draw'),kind:'questions',participantId:p.playerId,entries:clone(entries),entry:clone(entry),
    wheels:[wheel(entries,entry)],pack:[],eventOutcome:null,warnings:clone(info.warnings),cycleReset:info.cycleReset,taskMode:turnSettings(s).taskMode||'legacy'};
  if(entry.kind==='question'){
    if(exact)drawn.pack=clone(entry.questions);
    else{
      const built=makePack(s,p,entry.question,info.packPool,rng,{allowSharedQuestion});
      drawn.pack=built.pack;drawn.warnings.push(...built.warnings);
    }
  }else drawn.eventOutcome=eventOutcome(s,p,entry,info.packPool,rng,exact?info.packPool:info.pool,exact?info.pool:[],usesTemplates(s)?info:null);
  s.pendingDraw=drawn;return s;
}
function assignPack(s,p,pack,warnings=[],slot=null){
  invariant(pack.length>0,'Gói câu cần ít nhất một nhiệm vụ.');
  invariant(pack.length<=(usesTemplates(s)?MAX_TEMPLATE_QUESTIONS:usesSlots(s)?MAX_SLOT_QUESTIONS:3),'Gói câu vượt giới hạn nhiệm vụ đã công bố.');
  invariant(uniqueSources(pack).length===pack.length,'Một gói không được lặp câu nguồn.');
  if(usesExactTasks(s)&&!turnSettings(s).allowSharedQuestion){
    const otherSources=new Set(s.turn.participants.filter(other=>other!==p).flatMap(other=>other.pack.map(q=>q.sourceKey||sourceKey(q))));
    invariant(!pack.some(q=>otherSources.has(q.sourceKey||sourceKey(q))),'Ô nhiệm vụ có câu đã giao cho bạn còn lại; cần chọn ô riêng hoặc công bố dùng chung câu.');
  }
  p.pack=clone(pack);p.packWarnings=clone(warnings);p.status='assigned';p.questionIndex=0;
  if(slot){p.assignedSlot={id:slot.id,slotId:slot.slotId,slotKind:slot.slotKind,label:slot.label,fullLabel:slot.fullLabel,questionIds:pack.map(q=>q.id)};
    if(slot.templateId){p.assignedSlot.templateId=slot.templateId;p.assignedSlot.concreteLabel=slot.concreteLabel||'';p.assignedSlot.taskCount=pack.length;}}
  for(const q of p.pack){
    const key=q.sourceKey||sourceKey(q);
    const stats=s.questionStats[key]||(s.questionStats[key]={asked:0,completed:0,correct:0,wrong:0,lastRound:0,type:q.type,questionId:q.id});
    stats.asked+=1;stats.lastRound=s.round;
  }
  s.phase='packReveal';
}
export function resolvePending(session,drawId){
  const s=edit(session);
  if(!s.pendingDraw){invariant(!drawId||s.lastDraw?.id===drawId,'Không tìm thấy kết quả quay đang chờ.');return s;}
  const draw=s.pendingDraw;invariant(!drawId||draw.id===drawId,'Mã kết quả quay không khớp; không chốt lượt khác.');
  if(draw.kind==='names'){
    invariant(!s.turn,'Lượt tên đã được chốt.');
    for(const p of s.players){
      if(draw.restAdvance)p.cooldown=Math.max(0,(p.cooldown||0)-draw.restAdvance);
      if(draw.eligibleIds.includes(p.id)){
        const entry=draw.entries.find(e=>e.id===p.id);p.weight=entry.weight;
        if(p.remaining>0){p.remaining-=1;if(p.remaining===0)p.weight=1;}
      }
      if(p.cooldown>0)p.cooldown-=1;
    }
    const participants=draw.selectedIds.map(id=>{player(s,id).onBoard=true;return participant(s,id);});
    s.turn={id:allocate(s,'turn'),round:s.round,mode:draw.mode,participantIds:draw.selectedIds.slice(),
      activeParticipantId:draw.selectedIds[0],participants,nameSnapshot:{entries:clone(draw.entries),eligibleIds:draw.eligibleIds.slice()},
      eventUsed:false,settings:clone(draw.settings),bonusRound:!!draw.bonusRound};
    if(own(draw,'assessmentContext'))s.turn.assessmentContext=clone(draw.assessmentContext);
    s.phase='nameReveal';
    addLog(s,'names',{turnId:s.turn.id,playerIds:draw.selectedIds});
  }else{
    const p=getParticipant(s,draw.participantId);invariant(!p.pack.length&&!p.result,'Gói này đã được chốt.');
    if(draw.entry.kind==='event'){
      invariant(!s.turn.eventUsed,'Lượt đã nhận đủ một biến cố.');
      p.event=clone(draw.eventOutcome);s.turn.eventUsed=true;s.phase='event';
      addLog(s,'event',{turnId:s.turn.id,playerId:p.playerId,eventId:p.event.id});
    }else assignPack(s,p,draw.pack,draw.warnings,['slots','templates'].includes(draw.taskMode)?draw.entry:null);
    if(draw.cycleReset)addLog(s,'question-cycle',{turnId:s.turn.id,notice:'Bắt đầu vòng ôn mới trong phạm vi đang bật.'});
  }
  s.lastDraw=clone(draw);s.pendingDraw=null;return s;
}
export function acknowledgeNames(session){
  const s=edit(session);invariant(s.turn&&!s.pendingDraw,'Chưa có tên được chốt.');
  if(s.phase==='nameReveal')s.phase='namesDone';return s;
}
export function acknowledgePack(session,participantId){
  const s=edit(session),p=getParticipant(s,participantId);invariant(!s.pendingDraw&&p.pack.length&&!p.result,'Chưa có gói câu được chốt.');
  p.status='answering';s.turn.activeParticipantId=p.playerId;s.phase='question';return s;
}
export function applyEvent(session,{participantId,choiceId,targetId,consent=false,questions,rng=Math.random}={}){
  const s=edit(session),p=getParticipant(s,participantId),ev=p.event;
  invariant(ev&&!s.pendingDraw,'Chưa có biến cố được chốt.');if(ev.resolved)return s;
  s.turn.activeParticipantId=p.playerId;const owner=player(s,p.playerId);
  if(['lucky','choose','teacher'].includes(ev.id)){
    const chosen=ev.choices.find(q=>q.id===choiceId);invariant(chosen,'Hãy chọn một câu thuộc các lựa chọn đã công bố.');
    if(ev.choiceMode==='slots'){
      invariant(Array.isArray(chosen.questions)&&chosen.questions.length,'Ô nhiệm vụ đã chọn không có câu cụ thể.');
      ev.chosenId=chosen.id;ev.resolved=true;assignPack(s,p,chosen.questions,[],chosen);return s;
    }
    const built=makePack(s,p,chosen,ev.questionPool,rng);ev.chosenId=chosen.id;ev.resolved=true;
    assignPack(s,p,built.pack,built.warnings);return s;
  }
  if(ev.id==='twin'){
    invariant(s.turn.participants.length===1,'Lượt chỉ có tối đa hai học sinh.');
    const target=player(s,ev.targetId);invariant(twinEntries(s).some(e=>e.id===target.id),'Bạn sinh đôi không còn đủ điều kiện.');
    target.onBoard=true;s.turn.participants.push(participant(s,target.id));s.turn.participantIds.push(target.id);s.turn.mode='twins';
  }
  if(ev.id==='substitute'){
    invariant(consent===true,'Bạn được chọn cần đồng ý làm thay.');
    invariant(ev.targetIds.includes(targetId)&&substituteCandidates(s,p).some(x=>x.id===targetId),'Người làm thay không hợp lệ.');
    invariant((owner.replacementsUsed||0)<1&&!p.originalPlayerId,'Vị trí này đã dùng quyền làm thay.');
    const target=player(s,targetId);owner.onBoard=false;owner.replacementsUsed=(owner.replacementsUsed||0)+1;
    target.onBoard=true;target.substitutionsUsed=(target.substitutionsUsed||0)+1;
    p.originalPlayerId=owner.id;p.playerId=target.id;
    s.turn.participantIds=s.turn.participants.map(x=>x.playerId);s.turn.activeParticipantId=target.id;ev.targetId=target.id;
  }
  if(ev.id==='revive'){
    invariant(s.revivalCount<3&&ev.targetIds.includes(targetId)&&reviveCandidates(s).some(x=>x.id===targetId),'Mục tiêu hồi sinh không còn hợp lệ.');
    const target=player(s,targetId);target.safe=false;target.awaitingSafety=false;target.weight=1;target.remaining=0;
    target.cooldown=0;target.revived+=1;target.eligibleFromRound=s.round+1;s.revivalCount+=1;ev.targetId=target.id;
  }
  if(ev.id==='shield'){if(owner.shield===1)p.effects.hintAvailable=true;else owner.shield=1;}
  if(['double','quad','oct'].includes(ev.id)){
    p.effects.multiplier=ev.factor;p.effects.multiplierTargetWeight=ev.targetWeight;
    p.effects.multiplierBaseWeight=owner.weight;p.effects.multiplierPoolSize=ev.eligiblePoolSize;
  }
  if(ev.id==='cleanse'){owner.weight=1;owner.remaining=0;}
  if(ev.id==='swap')p.effects.swapAvailable=true;
  if(ev.id==='hint')p.effects.hintAvailable=true;
  if(ev.id==='time')p.effects.extraSeconds=15;
  if(ev.id==='retry')p.effects.retryAvailable=true;
  if(ev.id==='explain')p.effects.requireExplanation=true;
  ev.resolved=true;s.phase='namesDone';
  addLog(s,'event-applied',{turnId:s.turn.id,playerId:p.playerId,eventId:ev.id,targetId:ev.targetId});return s;
}

export function gradeAssignment(session,{participantId,questionId,correct,earnedPoints,maxPoints,criteria,operationId,replace=false}={}){
  const s=edit(session),p=getParticipant(s,participantId);
  invariant(!s.pendingDraw&&p.pack.length,'Chưa có gói câu được chốt.');
  const q=p.pack.find(q=>q.id===questionId);invariant(q,'Câu chấm không nằm trong gói đã giao.');
  const rubric=usesTemplates(s)||earnedPoints!==undefined||maxPoints!==undefined||criteria!==undefined;
  let detail={};
  if(rubric){
    const maximum=maxPoints??s.turn.assessmentContext?.points?.[q.type]??1;
    invariant(typeof maximum==='number'&&Number.isFinite(maximum)&&maximum>0&&maximum<=100,'Điểm tối đa của nguồn chưa hợp lệ.');
    const items=criteria===undefined?null:clone(criteria);
    if(items!==null){
      invariant(Array.isArray(items)&&items.length>0&&items.length<=26,'Tiêu chí chấm chưa hợp lệ.');
      invariant(new Set(items.map(c=>c.id)).size===items.length,'Một tiêu chí chỉ được chấm một lần.');
      for(const item of items){
        invariant(record(item)&&typeof item.id==='string'&&!!item.id&&item.id.length<=100,'Mã tiêu chí chưa hợp lệ.');
        invariant(typeof item.label==='string'&&item.label.length<=300,'Tên tiêu chí chưa hợp lệ.');
        invariant(Number.isFinite(item.max)&&item.max>0&&item.max<=maximum&&Number.isFinite(item.earned)&&item.earned>=0&&item.earned<=item.max,'Điểm tiêu chí nằm ngoài mức đã công bố.');
      }
      invariant(Math.abs(items.reduce((sum,c)=>sum+c.max,0)-maximum)<1e-8,'Tổng điểm tiêu chí không khớp điểm tối đa của nguồn.');
    }
    const earned=earnedPoints??(items?items.reduce((sum,c)=>sum+c.earned,0):correct===true?maximum:correct===false?0:NaN);
    invariant(Number.isFinite(earned)&&earned>=0&&earned<=maximum,'Điểm đạt được nằm ngoài mức tối đa của nguồn.');
    if(items)invariant(Math.abs(items.reduce((sum,c)=>sum+c.earned,0)-earned)<1e-8,'Tổng điểm tiêu chí không khớp điểm đã chấm.');
    const allCorrect=Math.abs(earned-maximum)<1e-8;
    invariant(correct===undefined||correct===allCorrect,'Trạng thái Đúng phải khớp hoàn thành đủ tiêu chí; dùng điểm thành phần khi đúng một phần.');
    correct=allCorrect;detail={earnedPoints:Math.round(earned*1e8)/1e8,maxPoints:maximum};
    if(items)detail.criteria=items;
  }
  invariant(typeof correct==='boolean','Giáo viên cần chọn Đúng hoặc Chưa đúng.');
  const old=p.grades.find(g=>g.questionId===questionId);
  const same=old&&old.correct===correct&&(!rubric||(old.earnedPoints===detail.earnedPoints&&old.maxPoints===detail.maxPoints&&JSON.stringify(old.criteria||[])===JSON.stringify(detail.criteria||[])));
  if(operationId&&p.operationIds?.includes(operationId)){
    invariant(same,'Mã thao tác đã dùng với kết quả khác.');return s;
  }
  if(same)return s;
  invariant(!p.result,'Lượt đã chốt; dùng Hoàn tác cả lượt nếu cần sửa.');
  invariant(p.status==='answering','Hãy công bố gói và bắt đầu làm bài trước khi chấm.');
  if(old){
    invariant(replace&&p.effects.retryAvailable&&!p.effects.retryUsed,'Kết quả đã ghi; cần thẻ Cơ hội sửa còn hiệu lực.');
    old.correct=correct;Object.assign(old,detail);old.revised=true;old.operationId=operationId||null;
    if(!detail.criteria)delete old.criteria;
    p.effects.retryUsed=true;p.effects.retryAvailable=false;
  }else{
    invariant(!replace,'Chưa có kết quả cũ để sửa.');
    p.grades.push({questionId,correct,...detail,operationId:operationId||null,revised:false});
  }
  if(operationId){p.operationIds||=[];p.operationIds.push(operationId);}
  p.questionIndex=p.pack.findIndex(q=>!p.grades.some(g=>g.questionId===q.id));
  if(p.questionIndex<0)p.questionIndex=p.pack.length;
  s.turn.activeParticipantId=p.playerId;s.phase='question';return s;
}

function correctionItems(terms,wrongQuestions){
  invariant(Array.isArray(terms),'Danh sách từ khóa sửa lỗi không hợp lệ.');
  const wrongIds=new Set(wrongQuestions.map(q=>q.id)),seen=new Set(),result=[];
  for(const input of terms){
    invariant(typeof input==='string'||record(input),'Từ khóa cần là văn bản do giáo viên xác nhận.');
    const term=str(typeof input==='string'?input:input.term??input.text);
    if(!term)continue;
    invariant(term.length<=240,'Một từ khóa/cụm từ sửa lỗi tối đa 240 ký tự.');
    const questionId=typeof input==='string'?null:input.questionId||null;
    invariant(!questionId||wrongIds.has(questionId),'Từ khóa phải gắn với một câu chưa đúng trong gói.');
    const key=keyOfTerm(term);
    const existing=result.find(t=>t.key===key);
    if(existing){if(questionId)existing.sourceQuestionIds=unique([...existing.sourceQuestionIds,questionId]);continue;}
    if(!seen.has(key)){seen.add(key);result.push({term,key,sourceQuestionIds:questionId?[questionId]:wrongQuestions.map(q=>q.id)});}
  }
  return result;
}
function queueCorrections(s,p,wrongQuestions,terms){
  if(!wrongQuestions.length)return null;
  const items=correctionItems(terms,wrongQuestions);
  let task=s.tasks.find(t=>t.playerId===p.playerId&&t.status==='pending');
  if(!task){task={id:allocate(s,'correction'),playerId:p.playerId,turnId:s.turn.id,turnIds:[s.turn.id],status:'pending',
    terms:[],reviewTerms:[],requiresRecall:false,createdRound:s.round};s.tasks.push(task);}
  task.turnIds=unique([...(task.turnIds||[task.turnId]),s.turn.id]);
  if(!items.length&&task.terms.length===0)task.requiresRecall=true;
  for(const item of items){
    const existing=task.terms.find(t=>t.key===item.key)||task.reviewTerms.find(t=>t.key===item.key);
    if(existing){existing.sourceQuestionIds=unique([...(existing.sourceQuestionIds||[]),...item.sourceQuestionIds]);continue;}
    if(task.terms.length<3)task.terms.push({id:allocate(s,'term'),...item,repetitions:10,written:false,recalled:false,waiveWriting:false,round:s.round});
    else task.reviewTerms.push({...item,round:s.round});
  }
  if(task.terms.length)task.requiresRecall=false;
  return task;
}
function alreadyCredited(owner,q){
  const ids=[q.id,...(q.aliasIds||[])];
  return (owner.creditedSourceIds||[]).includes(q.sourceKey||sourceKey(q))||ids.some(id=>(owner.creditedQuestionIds||[]).includes(id));
}
export function settlementPreview(s,{participantId,useShield=false}={}){
  assertSession(s);const p=getParticipant(s,participantId),owner=player(s,p.playerId);
  invariant(p.pack.length&&p.grades.length===p.pack.length,'Cần chấm đủ nhiệm vụ trước khi chốt.');
  const total=p.pack.length,correct=p.grades.filter(g=>g.correct).length,wrong=total-correct;
  const earnedPoints=usesTemplates(s)?p.grades.reduce((sum,g)=>sum+(g.earnedPoints??(g.correct?1:0)),0):correct;
  const maxPoints=usesTemplates(s)?p.grades.reduce((sum,g)=>sum+(g.maxPoints??1),0):total,safetyRatio=earnedPoints/maxPoints;
  const passed=safetyRatio>turnSettings(s).passThreshold;
  const newlyCredited=passed?p.pack.filter(q=>p.grades.some(g=>g.questionId===q.id&&g.correct)&&!alreadyCredited(owner,q)):[];
  const reward=newlyCredited.length*2;
  const target=Math.min(8,p.effects.multiplierTargetWeight||owner.weight*(p.effects.multiplier||1));
  const frozenPool=p.effects.multiplierPoolSize??s.players.filter(x=>available(s,x,{allowOnBoard:true})).length;
  const cloneConsequence=!passed&&p.effects.multiplier>1&&target>owner.weight&&
    (target<8||(!s.octUsed&&frozenPool>=10));
  const rawDeduction=cloneConsequence?0:Math.min(3,wrong);
  const before=owner.score,withoutShield=Math.max(0,before+reward-rawDeduction);
  const loss=before+reward-withoutShield;
  const shieldUsed=!!useShield&&owner.shield===1&&(cloneConsequence||loss>0);
  const deduction=shieldUsed?0:loss;
  const after=before+reward-deduction;
  return {passed,correct,total,wrong,earnedPoints,maxPoints,safetyRatio,reward,deduction,rawDeduction,delta:after-before,scoreBefore:before,scoreAfter:after,
    shieldUsed,cloneConsequence,cloneApplied:cloneConsequence&&!shieldUsed,cloneTargetWeight:target,
    cloneBlocked:cloneConsequence&&shieldUsed,newlyCreditedQuestionIds:newlyCredited.map(q=>q.id),
    newlyCreditedSourceIds:newlyCredited.map(q=>q.sourceKey||sourceKey(q))};
}
export function settleParticipant(session,{participantId,correctionTerms=[],useShield=false,operationId}={}){
  const s=edit(session),p=getParticipant(s,participantId);
  if(p.result)return s;
  invariant(!s.pendingDraw&&p.status==='answering','Học sinh chưa hoàn tất phần trả lời.');
  const result=settlementPreview(s,{participantId:p.playerId,useShield}),owner=player(s,p.playerId);
  const wrongQuestions=p.pack.filter(q=>!p.grades.find(g=>g.questionId===q.id)?.correct);
  const correction=queueCorrections(s,p,wrongQuestions,correctionTerms);
  owner.score=result.scoreAfter;owner.answered+=result.total;
  owner.creditedQuestionIds=unique([...(owner.creditedQuestionIds||[]),...result.newlyCreditedQuestionIds]);
  owner.creditedSourceIds=unique([...(owner.creditedSourceIds||[]),...result.newlyCreditedSourceIds]);
  if(result.shieldUsed)owner.shield=0;
  if(result.cloneApplied){owner.weight=result.cloneTargetWeight;owner.remaining=owner.weight===8?1:2;if(owner.weight===8)s.octUsed=true;}
  const awaitingCorrection=taskPending(s,owner.id);
  // V6: a passing answer removes every name ticket immediately at settlement.
  // Writing/recall tasks stay queued separately and cannot add new points.
  owner.safe=result.passed;owner.awaitingSafety=false;
  owner.onBoard=awaitingCorrection;
  if(owner.safe){owner.weight=1;owner.remaining=0;}
  for(const q of p.pack){
    const key=q.sourceKey||sourceKey(q),grade=p.grades.find(g=>g.questionId===q.id);
    const stats=s.questionStats[key]||(s.questionStats[key]={asked:0,completed:0,correct:0,wrong:0,lastRound:s.round,type:q.type,questionId:q.id});
    stats.completed+=1;stats[grade.correct?'correct':'wrong']+=1;
  }
  p.result={...result,safe:owner.safe,awaitingCorrection,correctionTaskId:correction?.id||null,operationId:operationId||null};
  p.status='graded';s.turn.activeParticipantId=p.playerId;s.phase='result';
  addLog(s,'settlement',{turnId:s.turn.id,playerId:p.playerId,originalPlayerId:p.originalPlayerId,result:p.result});return s;
}

export function swapAssignment(session,{participantId,questionId,replacementId,questions,rng=Math.random}={}){
  const s=edit(session),p=getParticipant(s,participantId);
  invariant(!s.pendingDraw&&!p.result&&p.pack.length,'Chưa có gói câu hợp lệ để đổi.');
  invariant(p.effects.swapAvailable&&!p.effects.swapUsed,'Thẻ Đổi câu không còn hiệu lực.');
  invariant(!p.grades.length,'Chỉ đổi câu trước khi chấm bất kỳ nhiệm vụ nào trong gói.');
  const index=p.pack.findIndex(q=>q.id===questionId);invariant(index>=0,'Câu muốn đổi không nằm trong gói.');
  const scope=p.event?.questionPool?.length?p.event.questionPool:questionsInScope(questions,p.pack[index].deckId);
  const currentSources=new Set(p.pack.map(q=>q.sourceKey));
  const otherSources=new Set(s.turn.participants.filter(x=>x!==p).flatMap(x=>x.pack.map(q=>q.sourceKey)));
  const previous=p.pack[index];
  let choices=scope.filter(q=>!currentSources.has(q.sourceKey)&&(!otherSources.has(q.sourceKey)||s.turn.settings.allowSharedQuestion));
  if(usesTemplates(s)){
    choices=choices.filter(q=>swapGroup(q)===swapGroup(previous));
    const waiting=s.turn.participants.find(other=>other!==p&&!other.pack.length&&!other.result);
    if(waiting&&!s.turn.settings.allowSharedQuestion)choices=choices.filter(q=>{
      const candidate={...s,turn:{...s.turn,participants:s.turn.participants.map(other=>other===p?{...p,pack:p.pack.map((old,i)=>i===index?q:old)}:other)}};
      return templatePool(candidate,scope,{participantId:waiting.playerId}).pool.length>0;
    });
  }
  invariant(choices.length,'Không còn câu nguồn khác trong phạm vi đã chốt để đổi.');
  const replacement=replacementId?choices.find(q=>q.id===replacementId):pick(choices.map(q=>questionEntry(q,turnSettings(s))),rng).question;
  invariant(replacement,'Câu thay thế không thuộc phạm vi được phép.');
  p.pack[index]=clone(replacement);p.effects.swapAvailable=false;p.effects.swapUsed=true;
  if(p.assignedSlot)p.changedByCard={eventId:'swap',previousQuestionId:previous.id,replacementQuestionId:replacement.id,originalSlot:clone(p.assignedSlot)};
  const key=replacement.sourceKey;
  const stats=s.questionStats[key]||(s.questionStats[key]={asked:0,completed:0,correct:0,wrong:0,lastRound:0,type:replacement.type,questionId:replacement.id});
  stats.asked+=1;stats.lastRound=s.round;
  addLog(s,'swap',{turnId:s.turn.id,playerId:p.playerId,previousQuestionId:previous.id,questionId:replacement.id});return s;
}
export function useHint(session,{participantId,term}={}){
  const s=edit(session),p=getParticipant(s,participantId);
  invariant(!s.pendingDraw&&!p.result&&p.effects.hintAvailable&&!p.effects.hintUsed,'Gợi ý không còn hiệu lực.');
  const text=str(term);invariant(text&&text.length<=160,'Hãy nhập một từ khóa/cụm từ ngắn đã xác nhận (tối đa 160 ký tự).');
  p.effects.hintAvailable=false;p.effects.hintUsed=true;p.effects.hintText=text;return s;
}
function findTask(s,playerId,termId){
  const matching=s.tasks.filter(t=>t.playerId===playerId&&(!termId||t.terms.some(term=>term.id===termId)));
  const task=matching.find(t=>t.status==='pending')||matching.at(-1);invariant(task,'Không tìm thấy nhiệm vụ sửa lỗi.');return task;
}
export function markCorrectionWritten(session,{playerId,termId,waiveWriting=false}={}){
  const s=edit(session),task=findTask(s,playerId,termId),term=task.terms.find(t=>t.id===termId);
  invariant(term,'Không tìm thấy từ khóa cần sửa.');if(task.status==='complete'||term.recalled)return s;
  term.written=true;term.waiveWriting=!!waiveWriting;return s;
}
export function finishCorrection(session,{playerId,termId,recallPassed}={}){
  const s=edit(session),task=findTask(s,playerId,termId);
  if(task.status==='complete')return s;
  invariant(typeof recallPassed==='boolean','Giáo viên cần xác nhận kết quả kiểm tra nhớ lại.');
  if(!recallPassed)return s;
  if(termId){
    const term=task.terms.find(t=>t.id===termId);invariant(term,'Không tìm thấy từ khóa cần kiểm tra.');
    invariant(term.written||term.waiveWriting,'Hãy xác nhận đã viết hoặc đã đổi cách ôn trước khi kiểm tra lại.');term.recalled=true;
  }else{
    invariant(task.requiresRecall&&task.terms.length===0,'Hãy xác nhận riêng từng từ khóa của nhóm.');task.requiresRecall=false;
  }
  if(!task.requiresRecall&&task.terms.every(t=>t.recalled)){
    task.status='complete';task.completedRound=s.round;const owner=player(s,playerId);
    if(!taskPending(s,playerId)){
      owner.onBoard=false;
      if(owner.awaitingSafety){owner.safe=true;owner.awaitingSafety=false;owner.weight=1;owner.remaining=0;}
    }
    addLog(s,'correction-complete',{playerId,taskId:task.id,turnId:task.turnId});
  }
  return s;
}
export function setActiveParticipant(session,id){
  const s=edit(session);invariant(!s.pendingDraw,'Hãy chốt kết quả quay đang chờ.');
  const p=getParticipant(s,id);s.turn.activeParticipantId=p.playerId;setPhase(s,p);return s;
}
export function advanceParticipant(session){
  const s=edit(session);invariant(s.turn&&!s.pendingDraw,'Chưa có lượt để tiếp tục.');
  const active=getParticipant(s);invariant(active.result,'Hãy chốt kết quả của học sinh hiện tại trước.');
  const next=s.turn.participants.find(p=>!p.result);if(next){s.turn.activeParticipantId=next.playerId;setPhase(s,next);}return s;
}
export function nextTurn(session){
  const s=edit(session);if(!s.turn&&s.phase==='idle'&&!s.pendingDraw)return s;
  invariant(!s.pendingDraw&&s.turn&&s.turn.participants.every(p=>p.result),'Cần chốt kết quả riêng của tất cả học sinh trong lượt.');
  for(const p of s.turn.participants){const owner=player(s,p.playerId);owner.onBoard=taskPending(s,owner.id);}
  const bonus=!!s.turn.bonusRound;
  const cycle=luckyStatus(s);
  s.luckyCycle=bonus?{normalCompleted:0,bonusDue:false,bonusCompleted:cycle.bonusCompleted+1}:
    {normalCompleted:Math.min(3,cycle.normalCompleted+1),bonusDue:cycle.normalCompleted+1>=3,bonusCompleted:cycle.bonusCompleted};
  addLog(s,bonus?'lucky-round-complete':'answered-round-complete',{turnId:s.turn.id,normalCompleted:s.luckyCycle.normalCompleted,bonusDue:s.luckyCycle.bonusDue});
  s.turn=null;s.phase='idle';s.round+=1;s.lastDraw=null;delete s.ui;return s;
}

/** V6.7: teacher-directed oral Q&A points, separate from assigned-pack grades.
 * Correct: +1/+2 at the teacher's discretion; wrong oral answer: ALWAYS -2.
 * This only updates game points. KTTX, answer marks, name odds, and safety
 * remain untouched. Safe outside an idle turn; do not change frozen draws.
 */
export function teacherOralScore(session,{playerId,correct,points=2}={}){
  const s=edit(session);
  invariant(!s.pendingDraw && s.phase!=='nameReveal',
    'Đang quay hoặc công bố kết quả; hãy đợi vòng dừng trước khi cộng/trừ vấn đáp.');
  invariant(typeof correct==='boolean','Cần xác nhận học sinh trả lời đúng hoặc sai.');
  invariant(correct ? [1,2].includes(points) : points===2,
    'Câu đúng cộng 1 hoặc 2 điểm; trả lời sai vấn đáp luôn trừ 2 điểm.');
  const p=player(s,playerId);
  invariant(!p.archived&&!p.absent&&p.present!==false,'Học sinh không tham gia lớp hoặc đang vắng.');
  const before=p.score,requestedDelta=correct?points:-2;
  const after=Math.max(0,Math.min(10000000,before+requestedDelta));
  invariant(after!==before,correct?'Điểm đã chạm mức tối đa.':'Học sinh đã ở 0 điểm, không thể trừ thêm.');
  p.score=after;
  addLog(s,'teacher-oral-score',{playerId,reason:correct?'Vấn đáp đúng':'Vấn đáp sai',
    requestedDelta,delta:after-before,before,after});
  return s;
}

/** Undo only the latest teacher oral adjustment, never an entire classroom turn.
 * If a later action changes the score, refuse rather than corrupt its result.
 */
export function undoTeacherOralScore(session,{playerId}={}){
  const s=edit(session);
  invariant(!s.pendingDraw&&s.phase!=='nameReveal','Hãy đợi vòng quay dừng trước khi hoàn tác điểm.');
  const last=s.log.at(-1);
  invariant(last?.type==='teacher-oral-score','Chỉ hoàn tác được lần cộng/trừ vấn đáp vừa thực hiện.');
  invariant(!playerId||last.playerId===playerId,'Học sinh không khớp lần điều chỉnh gần nhất.');
  const p=player(s,last.playerId);
  invariant(p.score===last.after,'Điểm đã thay đổi sau đó; không thể hoàn tác tự động.');
  p.score=last.before;
  addLog(s,'teacher-oral-undo',{playerId:last.playerId,reason:'Giáo viên hoàn tác điểm vấn đáp',
    before:last.after,after:last.before,undoneLogId:last.id,delta:last.before-last.after});
  return s;
}

// V6 teacher controls are deliberate, auditable changes between completed turns.
// Hide is not absence, safe is not deletion, and returning an already-safe pupil
// keeps their previous scores and credited source history intact.
export function teacherAdjustPlayer(session,{playerId,action,weight}={}){
  const s=edit(session);
  invariant(s.phase==='idle'&&!s.pendingDraw&&!s.turn,'Hãy kết thúc lượt hiện tại trước khi can thiệp danh sách.');
  const p=player(s,playerId);
  invariant(!p.archived&&!p.absent&&p.present!==false,'Học sinh đã vắng hoặc ngừng tham gia. Hãy điểm danh trước.');
  invariant(['hide','return','safe','weight','triple'].includes(action),'Thao tác giáo viên chưa hợp lệ.');
  if(action==='hide')invariant(!p.safe&&!p.teacherHidden,'Tên đang được ẩn hoặc đã an toàn.');
  if(action==='safe')invariant(!taskPending(s,p.id),'Học sinh còn nhiệm vụ sửa lỗi; hãy hoàn thành trước khi đánh dấu an toàn.');
  if(action==='weight'){
    invariant([1,2,3,4,6,8].includes(weight),'Số vé phải là 1, 2, 3, 4, 6 hoặc 8.');
    invariant(!p.safe&&!p.teacherHidden&&!p.onBoard&&!taskPending(s,p.id),'Chỉ chỉnh vé cho học sinh đang đủ điều kiện.');
    if(weight===8)invariant(eligiblePlayersV3(s).length>=10,'Dưới 10 học sinh không sử dụng 8 vé; chọn 1, 2 hoặc 4.');
  }
  if(action==='triple'){
    invariant(!p.safe&&!p.teacherHidden&&!p.onBoard&&!taskPending(s,p.id),
      'Chỉ nhân tên học sinh đang đủ điều kiện quay; dùng Cho quay lại nếu đã an toàn.');
    invariant(p.weight<8,'Tên đã có tối đa 8 vé.');
    const eligibleCount=eligiblePlayersV3(s).length;
    const target=Math.min(8,p.weight*3);
    const permitted=target===8&&(eligibleCount<10||s.octUsed)?6:target;
    invariant(permitted>p.weight,'Tên đã ở mức tối đa cho điều kiện hiện tại; dùng chỉnh vé nếu cần.');
  }
  checkpoint(s);
  const previous={safe:p.safe,teacherHidden:!!p.teacherHidden,weight:p.weight,remaining:p.remaining};
  if(action==='hide')p.teacherHidden=true;
  if(action==='return'){
    p.teacherHidden=false;p.safe=false;p.awaitingSafety=false;
    p.weight=1;p.remaining=0;p.cooldown=0;p.eligibleFromRound=s.round;
    p.onBoard=taskPending(s,p.id);
  }
  if(action==='safe'){
    p.safe=true;p.teacherHidden=false;p.awaitingSafety=false;p.onBoard=false;
    p.weight=1;p.remaining=0;p.cooldown=0;
  }
  if(action==='weight'){
    p.weight=weight;p.remaining=weight===1?0:weight===8?1:2;
  }
  if(action==='triple'){
    // Teacher-only talking rule: 1 -> 3, 2 -> 6, 3+ -> at most 8.
    // An eight-ticket name is prohibited with fewer than ten eligible pupils
    // or after the existing once-per-game octuple limit has been reached.
    const target=Math.min(8,p.weight*3);
    const poolSize=eligiblePlayersV3(s).length;
    const capped=target===8&&(poolSize<10||s.octUsed)?6:target;
    p.weight=capped;p.remaining=capped===8?1:2;
    if(capped===8)s.octUsed=true;
  }
  addLog(s,'teacher-adjust',{playerId,action,reason:action==='triple'?'Giáo viên xác nhận học sinh nói chuyện':'',previous,current:{safe:p.safe,teacherHidden:!!p.teacherHidden,weight:p.weight,remaining:p.remaining}});
  return s;
}


/** Restore several safe pupils in ONE auditable teacher action and undo snapshot.
 * Scores, KTTX credit history, previous results and correction tasks are preserved.
 * If a pupil has an unfinished recall task, they stay unavailable until it clears.
 */
export function teacherRestoreSafePlayers(session,{playerIds}={}){
  const s=edit(session);
  invariant(s.phase==='idle'&&!s.turn&&!s.pendingDraw,
    'Hãy hoàn thành lượt hiện tại trước khi thêm học sinh vào vòng.');
  const targetIds=Array.isArray(playerIds)?playerIds:[];
  invariant(targetIds.length>0&&targetIds.length<=s.players.length,
    'Chưa chọn học sinh đã an toàn để thêm lại.');
  invariant(new Set(targetIds).size===targetIds.length,'Có mã học sinh bị trùng.');
  const targets=targetIds.map(id=>player(s,id));
  for(const p of targets){
    invariant(p.safe&&!p.archived&&!p.absent&&p.present!==false,
      'Chỉ có thể đưa học sinh đã an toàn và đang tham gia lớp trở lại.');
  }
  checkpoint(s);
  const previous=targets.map(p=>({id:p.id,score:p.score,weight:p.weight,
    safe:p.safe,awaitingSafety:!!p.awaitingSafety,pendingRecall:taskPending(s,p.id)}));
  for(const p of targets){
    p.safe=false;p.teacherHidden=false;p.awaitingSafety=false;
    p.weight=1;p.remaining=0;p.cooldown=0;p.eligibleFromRound=s.round;
    p.onBoard=taskPending(s,p.id);
  }
  addLog(s,'teacher-restore-safe',{playerIds:targetIds,count:targetIds.length,
    previous,reason:'Giáo viên chủ động thêm học sinh đã thoát trở lại vòng'});
  return s;
}

export function teacherAddPlayer(session,{id,name}={}){
  const s=edit(session);
  invariant(s.phase==='idle'&&!s.pendingDraw&&!s.turn,'Hãy kết thúc lượt hiện tại trước khi thêm học sinh.');
  invariant(typeof id==='string'&&id.length>0&&id.length<190,'Mã học sinh không hợp lệ.');
  const normalized=str(name).normalize('NFC').replace(/\s+/g,' ').trim();
  invariant(normalized.length>=2&&normalized.length<=200,'Nhập họ tên đầy đủ (2–200 ký tự).');
  invariant(s.players.length<100,'Một lớp được lưu tối đa 100 học sinh.');
  invariant(!s.players.some(p=>p.id===id),'Mã học sinh bị trùng.');
  // Adding a class member is permanent roster editing, not a reversible turn.
  // Old turn snapshots reference the old roster and must not be replayed.
  s.history=[];s.players.push(freshPlayer({id,name:normalized},s.players.length));
  addLog(s,'teacher-add',{playerId:id,name:normalized});
  return s;
}

export function undo(session){
  const s=edit(session);if(!s.history.length)return s;
  const previous=s.history.pop(),restored=clone(previous.snapshot);
  restored.history=s.history;restored.nextId=Math.max(s.nextId,restored.nextId);restored.pendingDraw=null;restored.lastDraw=null;
  return restored;
}
