import * as rules from './v3-rules.mjs?v=6.7.0';
import {projectTaskWheel,equalTaskWheel} from './task-wheel-view.mjs?v=6.9.0';
import {slotQuestionExposure} from './wheel-slots.mjs?v=5.1.1';
import {drawWheel,animateWheel,skipWheel,random} from './wheel.mjs?v=6.6.1';
import {configureAudio,unlockAudio,setAudioScene,playAudioCue,previewAudio,stopAllAudio} from './audio.mjs?v=5.1.1';
import {esc,icon,questionNumber,questionCode,questionTypeTitle,questionLocation,questionCriterion,questionMeta,individualWheelEntries,optionsHtml} from './ui.mjs?v=5.1.1';

const COPY=value=>structuredClone(value);
const $=selector=>document.querySelector(selector);
const IDLE_MODES=[['single','Cá nhân'],['twins','Sinh đôi']];
const EVENT_PRESENTATION={
 lucky:['MAY','May mắn','Chọn một trong hai câu để bắt đầu. Cả gói vẫn cần được trả lời.','lucky'],
 choose:['CHỌN','Tự chọn câu','Chọn câu đầu tiên trong phạm vi đang bật.','lucky'],
 teacher:['THẦY','Thầy/cô chọn','Giáo viên chọn câu đầu tiên; cả gói sẽ công bố trước khi làm.','lucky'],
 twin:['ĐÔI','Sinh đôi','Thêm một bạn, hai gói riêng và hai kết quả độc lập.','twin'],
 twins:['ĐÔI','Sinh đôi','Thêm một bạn, hai gói riêng và hai kết quả độc lập.','twin'],
 substitute:['THAY','Chọn người thay','Một bạn đồng ý nhận vị trí này. Điểm thuộc người thực sự trả lời.','twin'],
 revive:['HỒI','Hồi sinh','Một bạn an toàn trở lại hàng chờ lượt sau; bạn vẫn nhận gói câu của mình.','revive'],
 shield:['KHIÊN','Thẻ bảo vệ','Giữ một thẻ để chặn một lần tăng vé hoặc khoản trừ điểm. Vẫn phải trả lời.','shield'],
 double:['×2','Nhân bản ×2','Nếu chưa đạt, số vé tăng gấp đôi. Hiệu ứng thay phần trừ điểm sai.','multiplier'],
 quad:['×4','Nhân bản ×4','Nếu chưa đạt, số vé nhân bốn, tối đa 8. Nhiệm vụ sửa lỗi vẫn chỉ 10 lần/mục.','multiplier'],
 oct:['×8','Nhân bản ×8','Nếu chưa đạt, số vé tăng đến mức 8 trong một lượt đủ điều kiện.','multiplier'],
 cleanse:['GIẢI','Hóa giải','Gỡ hiệu ứng nhân bản đang có. Vẫn nhận câu và làm bài.','shield'],
 swap:['ĐỔI','Đổi câu','Đổi một câu trong cùng phạm vi trước khi chấm; số nhiệm vụ giữ nguyên.','lucky'],
 hint:['GỢI','Gợi một từ','Giáo viên gợi một từ khóa, không mở nguyên đáp án.','lucky'],
 time:['+15s','Thêm 15 giây','Thêm 15 giây chuẩn bị. Giáo viên bắt đầu đồng hồ khi học sinh sẵn sàng.','lucky'],
 retry:['SỬA','Cơ hội sửa đáp án','Học sinh được sửa một lần trước khi giáo viên chốt điểm.','lucky'],
 explain:['VÌ SAO','Giải thích vì sao','Nêu thêm lý do hoặc sửa nhận định sai. Vẫn chấm trong cùng nhiệm vụ.','lucky']
};
function eventInfo(event){const id=String(event?.eventId||event?.id||'').replace(/^event:/u,'');const fallback=EVENT_PRESENTATION[id]||[id,event?.label||'Biến cố',event?.description||'Giáo viên công bố luật rồi tiếp tục nhận câu.','lucky'];return {id,code:event?.compactLabel||fallback[0],label:event?.fullLabel||event?.label||fallback[1],description:event?.description||fallback[2],cue:fallback[3]};}
function escapeLines(text){return esc(text).replace(/\n/g,'<br>');}
function gradeCount(participant){return participant?.grades?.filter(g=>g.correct).length||0;}
function person(s,id){return s.players.find(p=>p.id===id);}
function answerText(q){if(q.type==='mcq'&&q.correctOption){const option=q.options?.find(o=>o.label===q.correctOption);return q.correctOption+(option?' · '+option.text:'');}return q.answerText||'';}
function termsPending(task){return task.status==='pending'?(task.terms||[]).filter(t=>!t.recalled):[];}
function taskPending(task){return task.status==='pending'&&((task.terms||[]).some(t=>!t.recalled)||task.requiresRecall);}
function pointsText(value){return Number(value||0).toLocaleString('vi-VN',{maximumFractionDigits:4});}
function worksheetQuestion(q){return q?.sourceSetId==='worksheet-calculator-v1'||!!q?.worksheetKind;}
function sourceCode(q){return worksheetQuestion(q)?'Phiếu · C'+questionNumber(q,true):questionCode(q);}
function sourceLocation(q){return worksheetQuestion(q)?(q.subject==='history'?'Lịch sử':'Địa lí')+' · '+(q.type==='tf'?'Đọc tư liệu':'Tính toán'):'Đề cương · '+questionLocation(q);}
function calculationQuestion(q){return q?.exerciseType==='calculation'||(q?.type==='short'&&!!q?.worksheetKind);}
function questionKindLabel(q){return calculationQuestion(q)?'Tính toán':questionTypeTitle(q);}
function roundingText(q){return String(q?.roundingRule||'').replace(/^quy\s*ước(?:\s+của\s+lượt\s+này)?\s*:\s*/iu,'');}
function gradePoints(g){return Number.isFinite(g?.earnedPoints)?g.earnedPoints:g?.correct?Number.isFinite(g.maxPoints)?g.maxPoints:1:0;}
function packPoints(p){return (p?.grades||[]).reduce((sum,g)=>sum+gradePoints(g),0);}

/** A dense disk keeps its exact short code; the independent reader explains it. */
export function wheelReadout(entry,{settled=false}={}){
 if(!entry)return {label:'',meta:''};
 if(entry.kind==='name'||entry.kind==='player')return {label:entry.fullName||entry.label||entry.fullLabel,meta:'HS '+entry.code+(entry.weight>1?' · '+entry.weight+' vé':'')};
 if(entry.kind==='event')return {label:entry.fullLabel||entry.label,meta:eventInfo(entry).description};
 if(entry.kind==='task-group')return entry.exactNumbers
  ?{label:entry.fullLabel||entry.label,meta:'Tổ hợp tự luận cố định · quay trúng sẽ nhận đúng các câu số này.'}
  :{label:entry.label,meta:entry.count+' ô nhiệm vụ thuộc nhóm này · số câu chính xác sẽ công bố sau khi dừng.'};
 const label=String(entry.label||entry.fullLabel||'Gói câu hỏi').replace(/\s*\+\s*/gu,' + ');
 if(entry.slotKind==='template'){
  const count=entry.taskCount||entry.questionIds?.length||entry.questions?.length||1;
  const components=entry.eligibleComponents||entry.taskTemplate?.components||[],fixed=components.length>0&&components.every(part=>part.kind==='fixed');
  const explanation=entry.taskTemplate?.fullLabel||entry.fullLabel||label;
  const concrete=settled&&entry.questions?.length?entry.questions.map(sourceCode).join(' + '):'';
  return {label,meta:concrete?count+' câu · '+concrete:explanation+' · '+(fixed?'Làm đúng các số ghi trên ô.':'Số câu cụ thể hiện khi dừng.')};
 }
 return {label,meta:entry.slotKind==='bundle'?(entry.questionIds?.length||entry.questions?.length||0)+' nhiệm vụ · làm đúng các số đã ghi':entry.fullLabel||''};
}


export function createV3Session(students,settings={}){
 return rules.createSessionV3(students,{id:'game-'+(globalThis.crypto?.randomUUID?.()||Date.now().toString(36)+'-'+Math.random().toString(36).slice(2)),packSize:settings.packSize||2,mixedPack:settings.mixedPack!==false,nameMode:settings.nameMode||'single',preset:settings.questionPreset||'study',events:settings.events!==false,timerSeconds:Number(settings.timerSeconds)||0,questionCooldown:Number(settings.questionCooldown)||0,prioritizeUnseen:!!settings.prioritizeUnseen,taskMode:settings.taskMode||'templates',eventShare:settings.eventShare??.15,eventPreset:settings.eventPreset||'compact',eventWeights:settings.eventWeights});
}

/** DOM controller for V3. The pure rules engine owns all selection and settlement. */
export function createV3App(ctx){
 let observer=null,angles=[0,0],timerInterval=null,lastGradeAt=0,pointerReadouts=[null,null],sequenceIndex=0,skipRequested=false;
 const s=()=>ctx.session(),settings=()=>ctx.state().settings;
 const part=()=>rules.activeParticipant(s());
 const B=ctx.button;
 const setGame=next=>{const previous=s();ctx.onSessionChange?.(previous,next);ctx.setSession(next);return next;};
 const persist=(next,{render=true}={})=>{const previous=s(),priorLedger=structuredClone(ctx.state().kttx);setGame(next);const ok=ctx.save();if(!ok){ctx.setSession(previous);ctx.state().kttx=priorLedger;ctx.toast('Không thể lưu lượt này. Trạng thái đã được khôi phục; hãy kiểm tra bộ nhớ hoặc tab khác.');}if(render)ctx.render();return ok;};
 const ui=()=>s().ui||(s().ui={});
 const projectForWheel=(entries,winningId=null)=>ui().taskWheelMode==='exact'?projectTaskWheel(entries,winningId,{threshold:Number.POSITIVE_INFINITY}):equalTaskWheel(entries,winningId);
 const activePlayer=()=>person(s(),part()?.playerId);
 const slotMode=()=>(s().turn?.settings||s().settings).taskMode==='slots';
 const templateMode=()=>(s().turn?.settings||s().settings).taskMode==='templates';
 const taskSlotMode=()=>slotMode()||templateMode();
 const maxTV=()=>settings().tv!==false&&settings().tvMax!==false&&(globalThis.innerWidth||1280)>=851;
 const wheelPhase=()=>['idle','namesDone'].includes(s().phase)&&!ui().calibrateTV&&!ui().revealParticipants;
 const deckOptions=()=>({deckId:ctx.deck().id,wheelSlots:ctx.deck().wheelSlots,taskTemplates:ctx.deck().taskTemplates,allowSharedQuestion:!!ui().allowSharedQuestion});
 const defaultPoints={mcq:1,tf:1,short:1,essay:1};
 const scoringPoints=()=>!templateMode()?defaultPoints:s().turn&&Object.prototype.hasOwnProperty.call(s().turn,'assessmentContext')?s().turn.assessmentContext?.points||defaultPoints:ctx.assessmentConfig?.()?.points||defaultPoints;
 const pointMax=q=>Number(scoringPoints()[q?.type]??1);
 const ledgerFor=id=>s().turn&&Object.prototype.hasOwnProperty.call(s().turn,'assessmentContext')&&!s().turn.assessmentContext?{enabled:false}:ctx.assessmentSummary?.(id,s().turn?.assessmentContext?.assessmentId)||{enabled:false};
 const twinFocus=()=>settings().twinFocus==='sequence'?String(sequenceIndex):['0','1'].includes(String(settings().twinFocus))?String(settings().twinFocus):'both';

 const isV3=()=>s()?.rulesVersion===3;
 const allGraded=()=>!!s().turn&&s().turn.participants.every(p=>p.status==='graded');
 const locked=()=>ctx.spinning()||!!s().pendingDraw||(s().phase!=='idle'&&!(s().phase==='result'&&allGraded()));
 function configure(){const st=settings();configureAudio({sound:st.sound,musicVolume:st.musicVolume??25,sfxVolume:st.sfxVolume??50,masterVolume:st.masterVolume??60});if(!ctx.spinning())setAudioScene(['question','packReveal','result','event','nameReveal'].includes(s().phase)?'board':'idle');}
 function presentEntry(entry,position=0){
  if(entry.kind==='question'&&entry.slotKind==='template'){
   const label=entry.label||entry.compactLabel||'Gói câu hỏi',fullLabel=entry.fullLabel||label;
   const count=entry.taskCount||entry.questionIds?.length||entry.questions?.length||1;
   const colorIndex=position%6;
   return {...entry,label,compactLabel:entry.compactLabel||label,fullLabel,taskCount:count,sublabel:'',colorIndex,minFontSize:18};
  }
  if(entry.kind==='question'){
   const q=entry.question||entry.questions?.[0]||ctx.questions().find(q=>q.id===(entry.questionId||entry.id));
   const bundle=entry.slotKind==='bundle'||entry.questionIds?.length>1||entry.questions?.length>1;
   if(bundle){const label=entry.label||entry.questions?.map(questionCode).join(' + ')||'Ô tổ hợp';return {...entry,label,compactLabel:label,fullLabel:entry.fullLabel||label,sublabel:(entry.questionIds?.length||entry.questions?.length||0)+' câu',colorIndex:({mcq:q?.subject==='history'?0:2,short:1,tf:4,essay:3}[q?.type])??3,minFontSize:18};}
   if(q)return {...entry,label:worksheetQuestion(q)?'C'+questionNumber(q,true):questionCode(q),compactLabel:worksheetQuestion(q)?'C'+questionNumber(q,true):questionCode(q),fullLabel:sourceCode(q)+' · '+sourceLocation(q),sublabel:q.type==='tf'?'4 ý a–d':'',colorIndex:({mcq:q.subject==='history'?0:2,short:1,tf:4,essay:3}[q.type]),minFontSize:18};
  }
  if(entry.kind==='event'){const info=eventInfo(entry);return {...entry,label:info.code,compactLabel:info.code,fullLabel:info.label,sublabel:'',colorIndex:position%6,minFontSize:18};}
  const p=person(s(),entry.playerId||entry.id),index=s().players.findIndex(x=>x.id===p?.id),code=String(index+1).padStart(2,'0');
  const fullName=p?.name||entry.fullName||entry.fullLabel||entry.label||'Học sinh';
  return {...entry,kind:'name',label:fullName,compactLabel:fullName,fullName,fullLabel:fullName,badge:entry.weight>1?entry.weight+' VÉ':'',code,colorIndex:Math.max(0,index),minFontSize:18};
 }
 function nameLeaves(){return rules.nameEntriesV3(s()).map(presentEntry);}
 function questionLeaves(){return rules.questionEntriesV3(s(),ctx.questions(),deckOptions()).map(presentEntry);}
 function needsSharedQuestion(){if(s().phase!=='namesDone'||s().turn?.participants.length<2||s().turn?.settings.allowSharedQuestion)return false;const status=rules.questionPoolStatus(s(),ctx.questions(),deckOptions());return status.sharedRequired||(status.sourceCount<2&&s().turn.participants.every(p=>!p.pack.length));}
 function displayWheels(){
  const pending=s().pendingDraw;
  if(pending?.wheels?.length){
   return pending.wheels.map(w=>{
    const entries=individualWheelEntries(w.entries.map(presentEntry));
    if(pending.kind==='names')return {...w,entries};
    // Projection is visual only. The winner was already selected and saved
    // from the entire original task bank by beginQuestionDraw.
    const projected=projectForWheel(entries,w.winningId||w.entries[w.winningIndex]?.id);
    return {...w,...projected,sourceWinnerId:w.winningId};
   });
  }
  if(s().phase==='idle'){const entries=individualWheelEntries(nameLeaves());return [{entries},...(s().settings.nameMode==='twins'?[{entries}]:[])];}
  return [projectForWheel(individualWheelEntries(questionLeaves()))];
 }
 function measure(){
  const wheels=displayWheels(),stage=$('#stage'),max=$('.v5-max-scene');
  if(max&&stage){
   const width=stage.clientWidth,height=stage.clientHeight,margin=Math.max(8,height/60),pointer=Math.max(12,height/45),shadow=Math.max(6,height/90),gap=margin*2;
   const twin=max.dataset.twins==='true'&&max.dataset.focus==='both';
   const readouts=[...max.querySelectorAll('.v5-twin-labels>.v4-pointer-preview')];
   let nameHeight=Math.max(70,height/9);
   for(const card of readouts){const label=card.querySelector('strong');if(label)nameHeight=Math.max(nameHeight,label.scrollHeight+20);}
   const between=Math.max(6,height/90);
   const diameter=Math.floor(Math.max(160,twin?Math.min((width-margin*2-gap)/2,height-margin*2-pointer-shadow-nameHeight-between):Math.min(width-margin*2,height-margin*2-pointer-shadow)));
   max.style.setProperty('--v5-diameter',diameter+'px');max.style.setProperty('--v5-margin',margin+'px');max.style.setProperty('--v5-pointer',pointer+'px');max.style.setProperty('--v5-shadow',shadow+'px');max.style.setProperty('--v5-gap',gap+'px');max.style.setProperty('--v5-name-height',nameHeight+'px');max.style.setProperty('--v5-name-gap',between+'px');max.style.setProperty('--v5-gutter',Math.max(0,(width-diameter)/2)+'px');
   stage.dataset.maxWheelDiameter=String(diameter);
  }
  document.querySelectorAll('#stage .wheel-zone').forEach((zone,position)=>{
   const wrap=zone.querySelector('.wheel-wrap'),canvas=zone.querySelector('canvas');if(!wrap||!canvas||zone.clientWidth<10||zone.clientHeight<10)return;
   const index=Number(zone.dataset.wheelIndex??position);
   const diameter=Math.floor(max?zone.clientWidth:Math.max(130,Math.min(zone.clientWidth-22,zone.clientHeight-16)));
   wrap.dataset.diameter=String(diameter);wrap.style.setProperty('--wheel-size',diameter+'px');
   if(!ctx.spinning())drawWheel(canvas,wheels[index]?.entries||wheels[0]?.entries||[],angles[index]||0,{minFontSize:18});
   const dense=Number(canvas.dataset.labelOverflow||0)>0||Number(canvas.dataset.minLabelPx||24)<18;
   zone.dataset.denseLabels=dense?'true':'false';
  });
  updateReadingPages();updateNameHint();
 }
 function updateNameHint(){
  const hint=$('#v4-name-density-hint');if(!hint)return;
  const hidden=[...document.querySelectorAll('#stage .wheel-wrap[data-wheel-kind="names"] canvas')].some(canvas=>canvas.clientWidth>0&&canvas.clientHeight>0&&Number(canvas.dataset.labelOverflow||0)>0);
  hint.dataset.dense=hidden?'true':'false';hint.textContent=hidden?hint.dataset.denseText:hint.dataset.defaultText;
 }
 function afterRender(){
  configure();observer?.disconnect();clearInterval(timerInterval);
  const stage=$('#stage');if(stage){stage.dataset.uiVersion='6';stage.dataset.uiRelease='6';}document.body.dataset.v5Max=String(maxTV()&&wheelPhase()&&!!$('.v5-max-scene'));
  const zones=document.querySelectorAll('#stage .wheel-zone');if(zones.length){if(typeof ResizeObserver==='function'){observer=new ResizeObserver(measure);zones.forEach(zone=>observer.observe(zone));}measure();requestAnimationFrame(measure);}
  if($('#v3-timer')){updateTimer();timerInterval=setInterval(updateTimer,250);}
  const reading=$('#v4-question-pages');if(reading){reading.addEventListener('scroll',updateReadingPages,{passive:true});requestAnimationFrame(()=>{if(ui().readingTop)reading.scrollTop=ui().readingTop;updateReadingPages();});}
 }
 function luckyRibbon(names=false){
  const c=rules.luckyScheduleStatus(s());
  const special=c.bonusActive||(names&&c.bonusDue);
  const claimed=!!s().turn?.bonusRound&&!!s().turn?.eventUsed;
  const title=claimed?'✨ ĐÃ NHẬN THẺ MAY MẮN':special?'✨ LƯỢT MAY MẮN':'✨ MAY MẮN SAU 3 LƯỢT';
  const detail=claimed?'Tiếp tục làm bài để hoàn thành lượt đặc biệt.':special?(names?'Lượt này gọi tên rồi quay thẻ may mắn!':'Quay một thẻ may mắn trước khi nhận bài.')
    :c.bonusDue?'Lượt kế tiếp mở vòng thẻ may mắn.'
      :'Đã trả bài '+c.normalCompleted+'/3 lượt · còn '+c.remaining+' lượt.';
  return '<div class="v62-lucky-ribbon '+(special?'is-special':'')+'" role="status"><strong>'+title+'</strong><span>'+detail+'</span></div>';
 }
 function safeQuickButton(){
  const count=s().players.filter(p=>p.safe&&!p.archived&&!p.absent&&p.present!==false).length;
  return B('safe-roster',icon('shield')+'<span>Đã thoát</span><strong>'+count+'</strong>',
    'v63-safe-trigger','aria-label="Xem '+count+' học sinh đã thoát vòng và thêm lại"');
 }

 function footer(){const count=(s().tasks||[]).filter(taskPending).length;return '<div class="stage-footer v3-stage-footer"><span>'+icon('shield')+' V6.7 · đạt trên 50%: gỡ tên ngay · sửa 10 lần/mục</span><div class="row">'+B('tasks','Sửa lỗi'+(count?' ('+count+')':''),'text-button')+B('undo',icon('undo')+' Hoàn tác','text-button',!s().history.length||ctx.spinning()?'disabled':'')+B('history',icon('history')+' Lịch sử','text-button')+'</div></div>';}
 function header(extra=''){return ctx.stageHeader().replace('class="stage-header"','class="stage-header v4-stage-header"').replace('<span class="round-label">',extra+'<span class="round-label">');}
 function participantsStrip(){const turn=s().turn;if(!turn||turn.participants.length<2)return '';return '<div class="v3-participants" role="group" aria-label="Hai học sinh trong lượt">'+turn.participants.map((p,i)=>{const student=person(s(),p.playerId);return '<button class="v3-participant '+(turn.activeParticipantId===p.playerId?'active':'')+' '+(p.status==='graded'?'graded':'')+'" data-action="v3-participant" data-id="'+esc(p.playerId)+'"><span class="participant-number">'+(i+1)+'</span><span><strong>'+esc(student?.name)+'</strong><small>'+(p.result?p.result.correct+'/'+p.result.total+' đúng':p.pack.length?p.grades.length+'/'+p.pack.length+' đã chấm':'Chờ nhận gói')+'</small></span></button>';}).join('')+'</div>';}
 function wheelMarkup(index,names,disabled=false){return '<div class="wheel-zone" data-wheel-index="'+index+'"><div class="wheel-wrap" data-wheel-kind="'+(names?'names':'questions')+'"><div class="v6-energy-ring" aria-hidden="true"></div><div class="wheel-pointer"><svg viewBox="0 0 30 36" aria-hidden="true"><path d="M2 3h26L15 32z"/></svg></div><canvas id="wheel-canvas'+(index?'-2':'')+'" aria-label="'+(names?'Vòng họ và tên học sinh '+(index+1):'Mỗi câu, tổ hợp và thẻ hợp lệ có một ô riêng')+'" role="img"></canvas><button class="wheel-hub" data-action="spin" '+(ctx.spinning()||disabled||ui().maxMenu?'disabled':'')+' aria-label="Quay vòng">'+icon(names&&s().settings.nameMode==='twins'?'users':'wheel')+'<span>QUAY</span></button></div></div>';}
 function pointerPreview(index,names,twins=false){
  const suffix=index?'-2':'',last=pointerReadouts[index];
  // The name-wheel result must NEVER leak into the question-wheel reader.
  const detail=!names&&last?.entry?.kind==='name'?null:last;
  const entry=detail?.entry?(detail.entry.kind==='task-group'?detail.entry:presentEntry(detail.entry)):null;
  const bonusCards=!names&&!!s().turn?.bonusRound&&!s().turn?.eventUsed;
  const copy=entry?wheelReadout(entry,{settled:detail?.settled}):{label:names?'Sẵn sàng gọi tên':bonusCards?'Sẵn sàng quay may mắn':'Sẵn sàng quay nhiệm vụ',meta:names?'Họ và tên đầy đủ':bonusCards?'Quay một thẻ tích cực trước khi làm bài':templateMode()?'Quay nhóm nhiệm vụ · số câu thật công bố sau khi dừng':'Ô nào trúng, làm đúng câu số đó'};
  const status=detail?.settled?'ĐÃ CHỌN':detail?'ĐANG ĐI QUA':'CHƯA QUAY';
  return '<div class="v3-pointer-preview v4-pointer-preview '+(twins?'v4-twin-readout':'')+'" data-pointer-index="'+index+'" data-kind="'+(names?'names':'tasks')+'" data-long="'+(copy.label.length>24)+'" data-settled="'+!!detail?.settled+'" aria-live="off"><div class="v4-reader-state">'+(twins?'<b>BẠN '+(index?'B':'A')+'</b>':'')+'<span class="pointer-status">'+status+'</span></div><strong id="v3-pointer-label'+suffix+'">'+esc(copy.label)+'</strong><small id="v3-pointer-meta'+suffix+'">'+esc(copy.meta)+'</small></div>';
 }
 function focusControls(){const focus=String(settings().twinFocus||'both');return '<div class="v4-focus-switch" role="group" aria-label="Phóng to vòng sinh đôi">'+[['both','Hai vòng'],['sequence','A → B'],['0','Phóng A'],['1','Phóng B']].map(([value,label])=>B('v4-wheel-focus',label,'text-button','data-focus="'+value+'" aria-pressed="'+(focus===value)+'" '+(ctx.spinning()?'disabled':''))).join('')+'</div>';}
 function maxWheelScene(names,twins,pool,eligible,disabled){
  const modeControls=names?'<div class="v3-mode-switch" role="group" aria-label="Số học sinh trong lượt">'+IDLE_MODES.map(([value,label])=>B('v3-mode',icon(value==='twins'?'users':'wheel')+label,'mode-button','data-mode="'+value+'" aria-pressed="'+(s().settings.nameMode===value)+'" '+(ctx.spinning()?'disabled':''))).join('')+'</div>':'';
  const tasks=pool.filter(e=>e.kind==='question').length,events=pool.filter(e=>e.kind==='event').length;
  const taskView=!names?projectForWheel(pool):null;
  const tlPins=taskView?.entries.filter(e=>e.exactNumbers)||[];
  const pinCodes=['TL 01+02','TL 06+07','TL 01–07']
    .filter(code=>tlPins.some(item=>item.label===code)).join(' · ');
  const groupNotice=taskView?.grouped?'<p class="v61-group-note"><strong>'+tasks+' mẫu gói</strong> · <strong>'+tlPins.length+' mốc TL đánh số</strong>'+(pinCodes?' như '+esc(pinCodes):'')+'. Các tổ hợp còn lại được nhóm; xác suất không đổi. Lát đều chỉ để dễ đọc.</p>':'';
  const toolbar='<div class="v5-corner v5-corner-left">'+B('v5-max-menu',icon('list')+'<span>Menu</span>','outline-button','aria-expanded="'+!!ui().maxMenu+'" '+(ctx.spinning()?'disabled':''))+B('teacher-roster',icon('shield')+'<span>Giáo viên</span>','outline-button v6-teacher-corner',ctx.spinning()?'disabled':'')+'</div><div class="v5-corner v5-corner-right">'+B('sound',icon(settings().sound?'volume':'mute'),'icon-button','aria-label="'+(settings().sound?'Tắt âm thanh':'Bật âm thanh')+'"')+B('fullscreen',icon('fullscreen'),'icon-button','aria-label="Toàn màn hình"')+B('v5-tv-layout',icon('minimize'),'icon-button','aria-label="Hiện bố cục điều khiển đầy đủ" '+(ctx.spinning()?'disabled':''))+'</div>';
  const menu=ui().maxMenu?'<div class="v5-menu-shade" data-action="v5-max-menu"></div><aside class="v5-max-menu" role="dialog" aria-label="Menu lớp học"><div class="v5-menu-title"><strong>'+esc(ctx.getClass().name)+' · Lượt '+String(s().round).padStart(2,'0')+'</strong>'+B('v5-max-menu',icon('close'),'text-button','aria-label="Đóng menu"')+'</div><p>'+esc(ctx.deck()?.title||'Bộ câu hỏi')+'</p>'+modeControls+(twins?focusControls():'')+'<div class="v5-menu-grid">'+[['teacher-roster','shield','Giáo viên can thiệp'],['safe-roster','shield','Đã thoát vòng · Thêm lại'],['classes','users','Danh sách lớp'],['bank','book','Đề cương & phiếu'],['filters','filter','Phạm vi câu'],['v5-template-settings','wheel','Gói nhiệm vụ'],['kttx','trophy','Sổ KTTX'],['settings','settings','Âm thanh & TV'],['tasks','edit','Sửa lỗi'],['history','history','Lịch sử'],['rules','help','Luật chơi']].map(([action,ico,label])=>B(action,icon(ico)+label,'outline-button')).join('')+'</div><div class="row wrap">'+B('undo',icon('undo')+' Hoàn tác lượt','outline-button',!s().history.length?'disabled':'')+B('v5-tv-layout',icon('minimize')+' Bố cục điều khiển','outline-button')+'</div></aside>':'';
  const context='<aside class="v5-max-context"><div class="eyebrow">'+esc(ctx.getClass().name)+' · LƯỢT '+String(s().round).padStart(2,'0')+'</div><h2>'+(names?'Ai lên bảng<br>hôm nay?':s().turn?.bonusRound&&!s().turn?.eventUsed?'Vòng thẻ<br>may mắn':'Gói thử thách<br>nào đang chờ?')+'</h2>'+(names?modeControls:'<strong class="v5-current-student">'+esc(activePlayer()?.name)+'</strong>') +'<div class="v5-scope-pills">'+(names?'<span>'+eligible+' bạn trong vòng</span>':'<span>'+ctx.questions().length+' câu nguồn</span><span>'+(s().turn?.bonusRound&&!s().turn?.eventUsed?'✨ '+events+' thẻ may mắn':tasks+' mẫu · '+events+' thẻ')+'</span>')+'</div>'+luckyRibbon(names)+(names?safeQuickButton():'')+groupNotice+'<p class="v5-press-hint">Bấm tâm vòng để quay<br><kbd>Space</kbd> cũng được</p></aside>';
  const reading=twins?'<div class="v5-twin-labels">'+pointerPreview(0,true,true)+pointerPreview(1,true,true)+'</div>':'<aside class="v5-max-reading">'+pointerPreview(0,names)+B('wheel-map',icon('list')+(names?' Họ tên & số vé':' Số ô & xác suất'),'outline-button')+'<p>'+(names?'Họ tên đầy đủ · hai bạn khác nhau':taskView?.grouped?'Các lát đều để dễ đọc; xem bảng để biết xác suất thật. Quay xong sẽ hiện <b>đúng số câu cụ thể</b> của gói trúng.':templateMode()?'6 TN = sáu câu ngẫu nhiên<br>TN 06 = câu số 6':'Trúng số nào, làm đúng số đó')+'</p></aside>';
  const footerButtons=twins?'<div class="v5-twin-quick">'+B('v5-max-menu',icon('users')+' '+(settings().twinFocus==='sequence'?'A → B':twinFocus()==='both'?'Hai vòng':'Phóng '+(twinFocus()==='0'?'A':'B')),'outline-button',ctx.spinning()?'disabled':'')+'</div>':'';
  return '<div class="v5-max-scene v6-max-scene" data-twins="'+twins+'" data-focus="'+(twins?twinFocus():'single')+'" data-kind="'+(names?'names':'tasks')+'">'+toolbar+(twins?luckyRibbon(names):context)+wheelMarkup(0,names,disabled)+(twins?wheelMarkup(1,true,disabled):'')+reading+footerButtons+(ctx.spinning()?'<div class="v5-skip">'+B('skip-effect',icon('skip')+' Bỏ qua hiệu ứng','outline-button')+'</div>':'')+(!pool.length&&!ctx.spinning()?'<div class="v5-empty-pool"><strong>Chưa có ô hợp lệ</strong><p>Mở Bộ lọc để xem câu còn thiếu hoặc Sửa lỗi để hoàn tất nhiệm vụ.</p>'+B('filters','Mở bộ lọc','primary-button')+'</div>':'')+menu+'</div>';
 }
 function wheelScene(){
  const names=s().phase==='idle',twins=names&&s().settings.nameMode==='twins',pool=names?nameLeaves():questionLeaves(),eligible=rules.eligiblePlayersV3(s()).length;
  const disabled=ctx.spinning()||!ctx.questions().length||(!pool.length&&!needsSharedQuestion())||(names&&twins&&eligible<2);
  if(maxTV())return maxWheelScene(names,twins,pool,eligible,disabled);
  const modeControls=names?'<div class="v3-mode-switch" role="group" aria-label="Số học sinh trong lượt">'+IDLE_MODES.map(([value,label])=>B('v3-mode',icon(value==='twins'?'users':'wheel')+label,'mode-button','data-mode="'+value+'" aria-pressed="'+(s().settings.nameMode===value)+'" '+(ctx.spinning()?'disabled':''))).join('')+'</div>':'';
  const control='<div class="spin-controls v4-spin-controls">'+B('spin',icon('wheel')+(ctx.spinning()?'Đang quay…':names?twins?'Quay hai bạn':'Quay chọn bạn':s().turn?.bonusRound&&!s().turn?.eventUsed?'Quay thẻ may mắn':'Quay ô nhiệm vụ'),'primary-button wide',disabled?'disabled':'')+B('skip-effect',icon('skip')+' Bỏ qua hiệu ứng','outline-button skip-effect',ctx.spinning()?'':'hidden')+'</div>';
  if(twins)return header('<div class="v4-header-controls">'+modeControls+focusControls()+'</div>')+'<div class="v3-twin-scene v4-twin-scene" data-focus="'+esc(twinFocus())+'"><div class="v3-twin-wheels v4-twin-wheels">'+wheelMarkup(0,true)+wheelMarkup(1,true)+pointerPreview(0,true,true)+pointerPreview(1,true,true)+'</div><div class="v3-twin-controls v4-twin-controls"><div class="turn-stats"><span class="pill" id="v4-name-density-hint" data-default-text="'+eligible+' bạn · 2 người khác nhau" data-dense-text="Tên dày · Phóng A/B hoặc xem Họ tên">'+eligible+' bạn · 2 người khác nhau</span></div>'+luckyRibbon(true)+control+B('wheel-map',icon('list')+' Họ tên & số vé','text-button')+'</div></div>'+footer();
  if(names){
    const tickets=pool.reduce((sum,entry)=>sum+entry.weight,0);
    const namePanel='<aside class="scene-panel v63-compact-panel">'+
      '<div class="v63-title-line"><span>ÔN TẬP LỊCH SỬ & ĐỊA LÍ 7</span><h2 class="wheel-title">Ai lên bảng?</h2></div>'+
      '<div class="v63-modes">'+modeControls+'</div>'+
      '<div class="v63-status-row"><span class="v63-stat">'+eligible+' bạn trong vòng</span>'+
        '<span class="v63-stat">'+tickets+' vé</span>'+safeQuickButton()+'</div>'+
      '<div class="v63-lucky">'+luckyRibbon(true)+'</div>'+
      pointerPreview(0,true)+control+
      '<div class="v63-panel-tools">'+B('wheel-map',icon('list')+' Tên & số vé','text-button')+
        B('v5-tv-max',icon('fullscreen')+' Vòng tối đa','v63-max-button',ctx.spinning()?'disabled':'')+
      '</div></aside>';
    return header()+participantsStrip()+
      '<div class="wheel-scene v3-wheel-scene v4-wheel-scene v4-name-scene v63-name-scene">'+
      wheelMarkup(0,true,disabled)+namePanel+'</div>'+footer();
  }
  const qCount=pool.filter(e=>e.kind==='question').length,bundleCount=pool.filter(e=>e.slotKind==='bundle').length,eventCount=pool.filter(e=>e.kind==='event').length;
  const taskView=!names?projectForWheel(pool):null;
  const taskHint=taskView?.grouped?pool.filter(e=>e.kind==='question').length+' mẫu gói → '+taskView.groupCount+' nhóm rõ chữ · kết quả hiện đúng số câu':templateMode()?'Gói ngẫu nhiên + tổ hợp cố định · công bố đủ số câu':slotMode()?'Ô đơn / tổ hợp · đúng số đã ghi':'Gói '+Math.min(s().turn?.settings.packSize||s().settings.packSize,ctx.questions().length)+' câu/người';
  return header()+participantsStrip()+'<div class="wheel-scene v3-wheel-scene v4-wheel-scene '+(names?'v4-name-scene':'v4-task-scene')+'">'+wheelMarkup(0,names)+'<div class="scene-panel"><div class="scene-eyebrow eyebrow">'+(names?'ÔN TẬP LỊCH SỬ & ĐỊA LÍ 7':s().turn?.bonusRound&&!s().turn?.eventUsed?'✨ LƯỢT MAY MẮN':templateMode()?'VÒNG GÓI NGẪU NHIÊN':'VÒNG CÂU ĐƠN & TỔ HỢP')+'</div><h2 class="wheel-title">'+(names?'Ai lên bảng hôm nay?':s().turn?.bonusRound&&!s().turn?.eventUsed?'Quay thẻ may mắn!':'Nhiệm vụ nào đang chờ?')+'</h2>'+(names?modeControls:'<p class="wheel-subtitle"><span class="selected-name">'+esc(activePlayer()?.name)+'</span></p>')+'<div class="turn-stats">'+(names?'<span class="pill">'+eligible+' bạn trong vòng</span><span class="pill purple">'+pool.reduce((n,e)=>n+e.weight,0)+' vé</span>':'<span class="pill">'+qCount+' ô nhiệm vụ'+(bundleCount?' · '+bundleCount+' tổ hợp':'')+'</span><span class="pill purple">'+eventCount+' thẻ hợp lệ</span>')+'</div>'+luckyRibbon(names)+pointerPreview(0,names)+'<p class="v4-scene-hint" '+(names?'id="v4-name-density-hint" data-default-text="Họ tên đầy đủ · kết quả giữ nguyên sau khi dừng" data-dense-text="Tên dày · Xem Họ tên & số vé để đọc đầy đủ"':'')+'>'+esc(names?'Họ tên đầy đủ · kết quả giữ nguyên sau khi dừng':taskHint)+'</p>'+control+B('wheel-map',icon('list')+(names?' Họ tên & số vé':' Đối chiếu số ô & xác suất'),'text-button wheel-legend-button')+(!pool.length?'<p class="help">'+(!ctx.questions().length?'Hãy bật câu hỏi trong Bộ lọc.':'Có người đang nghỉ hoặc sửa bài. Mở Sửa lỗi để tiếp tục.')+'</p>':'')+'</div></div>'+footer();
 }
 function nameReveal(){const participants=s().turn?.participants||[];return header()+'<div class="v3-name-reveal v6-name-reveal '+(participants.length===2?'twins':'')+'" aria-live="polite"><div class="v6-reveal-halo" aria-hidden="true"></div><div class="v6-reveal-sparks" aria-hidden="true"></div><div class="reveal-kicker eyebrow">'+(participants.length===2?'SINH ĐÔI ĐÃ GỌI TÊN':'MỜI BẠN LÊN BẢNG')+'</div><div class="v3-reveal-names">'+participants.map((p,i)=>{const student=person(s(),p.playerId);return '<article class="v3-reveal-person"><span class="participant-number">'+(i+1)+'</span><h2>'+esc(student?.name)+'</h2><p>HS '+String(s().players.findIndex(x=>x.id===p.playerId)+1).padStart(2,'0')+' · '+(s().turn.nameSnapshot.entries.find(e=>e.id===p.playerId)?.weight||student?.weight)+' vé khi quay'+(student?.shield?' · Có khiên':'')+'</p></article>';}).join('')+'</div><p>'+(templateMode()?'Quay gói ngẫu nhiên hoặc tổ hợp cố định · công bố đủ mã câu':slotMode()?'Quay ô câu đơn hoặc tổ hợp · làm đúng số đã công bố':'Gói '+s().turn.settings.packSize+' nhiệm vụ mỗi bạn')+' · chấm riêng từng người</p>'+B('ack-name',icon('chevron')+' Nhận gói câu hỏi','primary-button')+'</div>'+footer();}
 function packCard(q,index,active=false){return '<article class="v3-number-card '+(active?'active':'')+'" data-type="'+esc(q.type)+'" data-worksheet="'+worksheetQuestion(q)+'"><span class="v3-question-type">'+esc(questionKindLabel(q))+'</span><div class="v3-source-number">'+esc(questionNumber(q,true))+'</div><div class="v3-source-location">'+esc(sourceLocation(q))+'</div>'+(q.type==='tf'?'<small>A–D · chấm riêng từng ý</small>':'')+'<span class="v3-task-order">'+(worksheetQuestion(q)?'Phiếu · ':'')+'Nhiệm vụ '+(index+1)+'</span></article>';}
 function rubricFor(q){
  const max=pointMax(q);
  if(q.type==='tf'){
   const statements=q.statements?.length?q.statements:['A','B','C','D'].map(label=>({label,text:'Ý '+label+' trong đề cương giấy'})),count=Math.max(statements.length,Number(q.sourceStatementCount||q.statementCount)||4);
   return statements.map((item,i)=>{const id=String(item.label||String.fromCharCode(65+i)).toUpperCase();return {id,label:'Ý '+id,text:item.text,max:max/count,manual:(q.manualReviewStatements||q.manualReviewStatementIds||[]).includes(id)};});
  }
  if(calculationQuestion(q))return [{id:'formula',label:'Chọn phép tính / công thức đúng'},{id:'conversion',label:'Đổi đơn vị / thay số đúng'},{id:'calculation',label:'Tính và làm tròn đúng'},{id:'unit',label:'Ghi đúng đơn vị'}].map(item=>({...item,max:max/4}));
  if(q.type==='essay')return [{id:'content',label:'Nội dung / kiến thức chính'},{id:'reasoning',label:'Giải thích / lập luận theo yêu cầu'}].map(item=>({...item,max:max/2}));
  return [{id:'answer',label:'Câu trả lời',max}];
 }
 function sourceMax(q){return rubricFor(q).reduce((sum,item)=>sum+item.max,0);}
 function creditNotice(p,compact=false){
  const ledger=ledgerFor(p?.playerId),max=p?.pack?.reduce((sum,q)=>sum+sourceMax(q),0)||0;
  if(!ledger.enabled)return '<p class="v5-credit-note">'+(compact?'Luyện tập · ':'Gói tối đa '+pointsText(max)+' điểm bài làm · ')+'Chọn cột trong Sổ KTTX để ghi điểm chờ duyệt.</p>';
  return '<p class="v5-credit-note">'+(compact?'':'Mỗi TN đúng +'+pointsText(scoringPoints().mcq??1)+' · ')+'KTTX chờ giáo viên duyệt · '+esc(s().turn?.assessmentContext?.title||ledger.title||'Cột đang chọn')+'</p>';
 }
 function packHeading(p){
  const label=p.assignedSlot?.label||'',random=label.match(/^(\d+)\s+(TN|TL)$/u);
  if(random&&templateMode())return random[1]+' CÂU '+(random[2]==='TN'?'TRẮC NGHIỆM':'TỰ LUẬN')+' · GÓI NGẪU NHIÊN';
  return label+' · '+p.pack.length+' câu';
 }
 function packReveal(){
  const p=part(),perPage=(globalThis.innerWidth||1280)>=851?Math.min(10,p.pack.length):p.pack.length<=8?p.pack.length:6,pages=Math.max(1,Math.ceil(p.pack.length/perPage)),page=Math.max(0,Math.min(pages-1,Number(ui().packPage)||0)),start=page*perPage,visible=p.pack.slice(start,start+perPage),max=p.pack.reduce((sum,q)=>sum+sourceMax(q),0);
  return header()+participantsStrip()+'<div class="v3-pack-reveal v4-pack-reveal v5-pack-reveal" data-many="'+(p.pack.length>4)+'"><div class="reveal-kicker eyebrow">GÓI ĐÃ CHỐT · '+p.pack.length+' NHIỆM VỤ</div><h2>'+esc(activePlayer()?.name)+'</h2>'+(p.assignedSlot?.label?'<div class="v5-pack-title">'+esc(packHeading(p))+'</div>':'')+(pages>1?'<div class="v4-pack-index" aria-label="Toàn bộ câu được giao">'+p.pack.map((q,i)=>'<span class="'+(i>=start&&i<start+perPage?'active':'')+'">'+esc(sourceCode(q))+'</span>').join('')+'</div>':'')+'<div class="v3-number-grid v5-number-grid" data-count="'+visible.length+'">'+visible.map((q,i)=>packCard(q,start+i)).join('')+'</div>'+(pages>1?'<div class="v4-page-controls">'+B('v4-pack-page','← Trước','outline-button','data-page="'+(page-1)+'" '+(page===0?'disabled':''))+'<strong>Nhóm '+(page+1)+' / '+pages+'</strong>'+B('v4-pack-page','Tiếp →','outline-button','data-page="'+(page+1)+'" '+(page===pages-1?'disabled':''))+'</div>':'')+(p.packWarnings?.length?'<p class="v3-pack-warning">'+esc(p.packWarnings.join(' '))+'</p>':'')+creditNotice(p)+'<p class="v5-pass-note">Tối đa '+pointsText(max)+' điểm bài làm · đạt trên '+pointsText(max/2)+' để qua lượt</p>'+B('ack-pack',icon('book')+' Bắt đầu làm bài trên bảng','primary-button')+'</div>'+footer();
 }
 function questionIndex(p){if(ui().retryQuestionId)return p.pack.findIndex(q=>q.id===ui().retryQuestionId);return Number.isInteger(p.questionIndex)?p.questionIndex:p.grades.length;}
 function currentQuestion(){const p=part();return p?.pack[questionIndex(p)];}
 function questionContent(q){return '<div class="question-prompt">'+escapeLines(q.prompt||'Bộ số tham chiếu: mở đề cương giấy tại câu này. Gắn nội dung tài liệu trong mục Đề nếu muốn hiện trên TV.')+'</div>'+(q.roundingRule?'<div class="v5-rounding"><strong>Quy ước:</strong> '+esc(roundingText(q))+'</div>':'')+(q.options?.length?'<div class="options">'+q.options.map(o=>'<div class="option"><b>'+esc(o.label)+'</b><span>'+esc(o.text)+'</span></div>').join('')+'</div>':'')+(q.statements?.length?q.statements.map(statement=>'<div class="statement"><strong>'+esc(statement.label)+')</strong> '+esc(statement.text)+'</div>').join(''):'');}
 function rubricSheet(q){
  const criteria=rubricFor(q),draft=ui().rubricDraft?.questionId===q.id?ui().rubricDraft.values||{}:{},max=criteria.reduce((sum,c)=>sum+c.max,0),count=criteria.filter(c=>draft[c.id]!==undefined&&draft[c.id]!=='').length,earned=criteria.reduce((sum,c)=>sum+(Number(draft[c.id])||0),0);
  return '<div class="v5-rubric-backdrop"></div><section class="v5-rubric-sheet" role="dialog" aria-label="Chấm từng tiêu chí"><div class="v5-rubric-heading"><div><span>'+esc(sourceCode(q))+' · '+esc(activePlayer()?.name)+'</span><h3>'+(q.type==='tf'?'Chấm từng ý A–D':'Chấm theo tiêu chí')+'</h3></div>'+B('v5-close-rubric',icon('close'),'outline-button','aria-label="Đóng bảng chấm"')+'</div><p class="v5-rubric-guide">Giáo viên đối chiếu bài làm. Chọn điểm cho từng mục; '+pointsText(max)+' điểm là trọn vẹn câu nguồn này.</p>'+(q.teacherNotes&&((q.manualReviewStatements||[]).length||ui().showAnswer)?'<div class="v5-manual-note">'+esc(q.teacherNotes)+'</div>':'')+'<div class="v5-rubric-list">'+criteria.map(c=>{const values=q.type==='tf'||calculationQuestion(q)?[[0,'Chưa đạt · 0'],[c.max,'Đạt · '+pointsText(c.max)]]:[[0,'Chưa đạt · 0'],[c.max/2,'Một phần · '+pointsText(c.max/2)],[c.max,'Đạt · '+pointsText(c.max)]];return '<label class="v5-rubric-row '+(c.manual?'manual':'')+'"><span><strong>'+esc(c.label)+(c.manual?' · giáo viên duyệt':'')+'</strong>'+(c.text?'<small>'+esc(c.text)+'</small>':'')+'</span><select class="select v5-rubric-score" data-criterion="'+esc(c.id)+'" aria-label="Điểm '+esc(c.label)+'">'+optionsHtml([['','Chưa chấm'],...values],draft[c.id]??'')+'</select></label>';}).join('')+'</div><div class="v5-rubric-footer"><strong><span id="v5-rubric-total">'+pointsText(earned)+' / '+pointsText(max)+'</span><small id="v5-rubric-count">Đã chấm '+count+'/'+criteria.length+' tiêu chí</small></strong>'+B('v5-save-rubric',icon('check')+' Lưu điểm câu này','primary-button',count<criteria.length?'disabled':'')+'</div></section>';
 }
 function board(){
  const p=part(),q=currentQuestion();if(!q||p.grades.length>=p.pack.length&&!ui().retryQuestionId)return settlement();
  const flags=ui(),show=flags.showPrompt||settings().boardMode===false,info=eventInfo(p.event||{}),timer=Number(s().turn?.settings.timerSeconds)||0,partial=templateMode()&&(['tf','essay'].includes(q.type)||calculationQuestion(q)),max=sourceMax(q);
  const tools='<aside class="v3-board-tools v4-tool-drawer" '+(flags.boardToolsOpen?'':'hidden')+' aria-label="Nhiệm vụ và quyền hỗ trợ"><div class="v4-drawer-head"><strong>Nhiệm vụ & thẻ</strong>'+B('v4-board-tools',icon('close'),'text-button','aria-label="Đóng công cụ"')+'</div><div class="v3-task-list">'+p.pack.map((item,i)=>'<div class="v4-task-chip '+(questionIndex(p)===i?'active':'')+'"><strong>'+esc(sourceCode(item))+'</strong><span>'+(p.grades[i]?pointsText(gradePoints(p.grades[i]))+'/'+pointsText(p.grades[i].maxPoints??1)+' điểm':i===questionIndex(p)?'Đang làm':'Sắp tới')+'</span></div>').join('')+'</div>'+(p.event?'<div class="v3-active-event"><span>'+icon('spark')+esc(info.label)+'</span><small>'+esc(p.effects?.requireExplanation?'Nêu lý do trước khi chấm.':p.event.id==='retry'?'Có một lần sửa trước khi chốt.':p.event.id==='hint'?'Giáo viên gợi một từ khóa.':'Hiệu ứng giữ theo luật đã công bố.')+'</small></div>':'')+(p.effects?.swapAvailable&&!p.effects.swapUsed&&!p.grades.length?B('v3-swap',icon('reset')+' Đổi câu này','outline-button'):'')+(p.effects?.hintAvailable&&!p.effects.hintUsed?'<div class="v3-hint-entry"><input id="v3-hint-text" class="input" maxlength="140" placeholder="Một từ khóa đã kiểm tra">'+B('v3-hint','Công bố từ gợi ý','text-button')+'</div>':p.effects?.hintText?'<div class="v3-active-event"><span>Gợi ý: '+esc(p.effects.hintText)+'</span></div>':'')+'<p class="help">'+(q.type==='tf'?'Mỗi ý đúng '+pointsText(max/rubricFor(q).length)+'; cả câu tối đa '+pointsText(max)+'.':partial?rubricFor(q).map(c=>c.label+' '+pointsText(c.max)).join(' · '):'Đúng '+pointsText(max)+' · chưa đúng 0.')+'</p></aside>';
  const teacherAnswer=flags.showAnswer?'<div class="answer-box"><strong>Đáp án từ tài liệu</strong><br>'+escapeLines(answerText(q)||'Chưa gắn đáp án. Giáo viên đối chiếu đề cương và chấm trực tiếp.')+'</div>':'';
  const content=show?'<div class="v3-board-content"><div class="v3-content-heading"><span>'+esc(sourceCode(q))+' · '+esc(sourceLocation(q))+'</span><div class="v4-page-controls">'+B('v4-reading-page','←','outline-button','data-direction="-1" aria-label="Trang trước"')+'<strong id="v4-reading-page-label">Trang 1 / 1</strong>'+B('v4-reading-page','→','outline-button','data-direction="1" aria-label="Trang tiếp"')+'</div></div><div id="v4-question-pages" class="question-scroll" tabindex="0">'+questionContent(q)+teacherAnswer+'</div></div>':'<div class="v3-board-number">'+packCard(q,questionIndex(p),true)+'<p class="v3-criterion">'+esc(q.type==='tf'?'Đọc tư liệu · làm đủ A–D · chấm riêng từng ý':q.roundingRule||questionCriterion(q))+'</p>'+teacherAnswer+'</div>';
  const gradeButtons=partial?B('v5-open-rubric',icon('check')+(q.type==='tf'?' Chấm từng ý':' Chấm theo tiêu chí'),'grade-button correct'):B('grade-incorrect',icon('close')+' Chưa đúng','grade-button incorrect')+B('grade-correct',icon('check')+' Đúng · +'+pointsText(max),'grade-button correct');
  return header()+participantsStrip()+'<div class="v3-board v4-board v5-board '+(show?'show-content':'')+'"><div class="v3-board-heading"><strong>'+esc(activePlayer()?.name)+'</strong><span>Nhiệm vụ '+(questionIndex(p)+1)+' / '+p.pack.length+' · tối đa '+pointsText(max)+'</span></div><div class="v3-board-main">'+content+'</div>'+tools+'<div class="v3-grading-bar v4-grading-bar"><div class="v4-board-actions">'+B('v3-toggle-prompt',icon('book')+(show?' Ẩn đề':' Hiện đề'),'outline-button')+B('toggle-answer',icon('eye')+(flags.showAnswer?' Ẩn đáp án':' Đáp án'),'outline-button')+B('v4-board-tools',icon('list')+' Thẻ & câu','outline-button','aria-expanded="'+!!flags.boardToolsOpen+'"')+'</div>'+(timer?'<div class="v3-timer-box"><strong id="v3-timer">'+timer+'s</strong>'+B('v3-timer',icon('clock'),'text-button','aria-label="Bắt đầu hoặc tạm dừng đồng hồ"')+'</div>':'')+'<div class="v4-grade-actions">'+gradeButtons+'</div></div></div>'+footer()+(flags.rubricOpen?rubricSheet(q):'');
 }
 function updateReadingPages(){
  const reading=$('#v4-question-pages'),label=$('#v4-reading-page-label');if(!reading||!label)return;
  const stride=Math.max(80,reading.clientHeight-46),max=Math.max(0,reading.scrollHeight-reading.clientHeight),pages=Math.max(1,Math.ceil(max/stride)+1),page=max>0&&reading.scrollTop>=max-3?pages:Math.min(pages,Math.floor((reading.scrollTop+3)/stride)+1);
  label.textContent='Trang '+page+' / '+pages;
  const before=$('[data-action="v4-reading-page"][data-direction="-1"]'),after=$('[data-action="v4-reading-page"][data-direction="1"]');if(before)before.disabled=reading.scrollTop<3;if(after)after.disabled=reading.scrollTop>=max-3;
 }
 function settlement(){
  const p=part(),student=activePlayer(),correct=gradeCount(p),wrong=p.pack.filter(q=>!p.grades.find(g=>g.questionId===q.id)?.correct),draft=ui().correctionDraft||[],factor=p.effects?.multiplier||1;
  const preview=rules.settlementPreview(s()),cloneConsequence=preview.cloneConsequence,penalty=preview.deduction,earned=preview.earnedPoints??packPoints(p),max=preview.maxPoints??p.pack.length,passed=earned>max/2;
  const shieldAvailable=!!student.shield&&(cloneConsequence||penalty>0);
  return header()+participantsStrip()+'<div class="v3-settlement"><div class="v3-settlement-heading"><div><span class="eyebrow">KIỂM TRA TRƯỚC KHI CHỐT</span><h2>'+esc(student.name)+'</h2></div><div class="v3-grade-count">'+pointsText(earned)+'<span>/ '+pointsText(max)+' điểm bài làm</span></div></div><div class="v3-settlement-body"><div class="v3-grade-summary">'+p.pack.map(q=>'<div><span>'+esc(sourceCode(q))+'</span><strong class="'+(p.grades.find(g=>g.questionId===q.id)?.correct?'is-correct':'is-incorrect')+'">'+pointsText(gradePoints(p.grades.find(g=>g.questionId===q.id)))+' / '+pointsText(p.grades.find(g=>g.questionId===q.id)?.maxPoints??1)+'</strong>'+(p.effects?.retryAvailable&&!p.effects.retryUsed?B('v3-retry-question','Cho sửa','text-button','data-id="'+esc(q.id)+'"'):'')+'</div>').join('')+creditNotice(p,true)+'<p>'+esc(passed?'Đạt lượt'+(wrong.length?' — hoàn tất sửa lỗi rồi an toàn.':'. Sẵn sàng an toàn!'):'Chưa đạt. Sửa từ khóa rồi trở lại ôn tập.')+'</p>'+(cloneConsequence?'<div class="notice">Nhân bản ×'+factor+' thay phần trừ điểm sai. Viết sửa vẫn 10 lần/mục.</div>':'')+(shieldAvailable?'<label class="v3-shield-choice"><input type="checkbox" id="v3-use-shield" '+(ui().useShield?'checked':'')+'>'+icon('shield')+'<span>Dùng 1 khiên để '+(cloneConsequence?'chặn lần tăng vé này. Khoản trừ điểm không xuất hiện lại.':'chặn toàn bộ '+penalty+' điểm bị trừ.')+'</span></label>':'')+'</div><div class="v3-correction-entry">'+(wrong.length?'<h3>Từ mẫu cần nhớ · mỗi mục 10 lần</h3><p>Giáo viên xác nhận dạng đúng. Chọn tối đa 3 từ/cụm; không tự lấy đáp án chưa kiểm tra.</p>'+[0,1,2].map(i=>'<div class="v3-correction-input"><input class="input" id="v3-term-'+i+'" maxlength="140" placeholder="Từ/cụm đúng '+(i+1)+'" value="'+esc(draft[i]?.term||'')+'"><select class="select" id="v3-term-source-'+i+'" aria-label="Câu nguồn mục '+(i+1)+'">'+optionsHtml(wrong.map(q=>[q.id,questionCode(q)]),draft[i]?.questionId||wrong[0]?.id)+'</select></div>').join('')+'<label class="check-row"><input type="checkbox" id="v3-no-writing" '+(ui().noWriting?'checked':'')+'> Không có từ khóa cần viết; giáo viên kiểm tra lại bằng lời.</label>':'<div class="v3-clean-pass">'+ctx.mascotHtml('celebrate')+'<h3>Trọn gói chính xác!</h3><p>Không có nhiệm vụ sửa lỗi.</p></div>')+'</div></div><div class="v3-settlement-actions">'+B('v3-settle',icon('check')+' Chốt kết quả của '+esc(student.name),'primary-button')+'</div></div>'+footer();
 }
 function eventView(){
  const p=part(),event=p.event||{},info=eventInfo(event),slots=['slots','templates'].includes(event.choiceMode),choices=event.choices||[],targets=(event.targetIds||[]).map(id=>person(s(),id)).filter(Boolean),flags=ui();
  const choiceName=item=>slots?(item.label||item.fullLabel):sourceCode(item),choiceMeta=item=>slots?(item.questionIds?.length||item.questions?.length||1)+' nhiệm vụ · '+(item.questions||[]).map(sourceCode).join(' + '):questionLocation(item);
  let chooser='';
  if(choices.length&&info.id==='lucky')chooser='<div class="v3-event-choices">'+choices.map(q=>B('v3-event-choice','<strong>'+esc(choiceName(q))+'</strong><span>'+esc(choiceMeta(q))+'</span>','event-choice','data-id="'+esc(q.id)+'" aria-pressed="'+((flags.selectedChoice||event.chosenId||choices[0]?.id)===q.id)+'"')).join('')+'</div>';
  else if(['choose','teacher'].includes(info.id)){
   const available=choices.length?choices:slots?questionLeaves().filter(e=>e.kind==='question'):ctx.questions();
   chooser='<label class="field-label" for="v3-question-choice">'+(slots?'Chọn ô nhiệm vụ hoàn chỉnh':'Chọn câu mở gói')+'</label><select id="v3-question-choice" class="select">'+optionsHtml(available.map(q=>[q.id,choiceName(q)+' · '+choiceMeta(q)]),flags.selectedChoice||available[0]?.id)+'</select>';
  }else if(choices.length)chooser='<div class="v3-event-choices">'+choices.map(q=>B('v3-event-choice','<strong>'+esc(choiceName(q))+'</strong><span>'+esc(choiceMeta(q))+'</span>','event-choice','data-id="'+esc(q.id)+'" aria-pressed="'+((flags.selectedChoice||event.chosenId||choices[0]?.id)===q.id)+'"')).join('')+'</div>';
  if(info.id==='twin'){const twin=person(s(),event.targetId);chooser+='<div class="v3-frozen-twin"><small>NGƯỜI THỨ HAI ĐÃ CHỐT</small><strong>'+esc(twin?.name)+'</strong></div>';}
  else if(targets.length)chooser+='<div class="v3-event-targets"><label class="field-label" for="v3-target-choice">'+(info.id==='substitute'?'Bạn đồng ý làm thay':'Người được chọn')+'</label><select class="select" id="v3-target-choice">'+optionsHtml(targets.map(p=>[p.id,p.name]),flags.targetId||event.targetId||targets[0]?.id)+'</select>'+(info.id==='substitute'?'<label class="check-row"><input type="checkbox" id="v3-consent" '+(flags.consent?'checked':'')+'> Bạn được chọn đồng ý trả lời thay.</label>':'')+'</div>';
  const description=slots?({lucky:'Chọn một trong hai ô nhiệm vụ. Làm đúng toàn bộ các số ghi trong ô đã chọn.',choose:'Tự chọn một ô câu đơn hoặc tổ hợp trong phạm vi đang bật.',teacher:'Thầy/cô chọn một ô nhiệm vụ hoàn chỉnh; công bố đủ số câu trước khi làm.'}[info.id]||info.description):info.description;
  return header()+participantsStrip()+'<div class="v3-event-view" data-event="'+esc(info.id)+'"><div class="v3-event-visual"><div class="v3-event-emblem">'+(['double','quad','oct'].includes(info.id)?'<b>'+esc(info.code)+'</b>':icon(info.id==='shield'?'shield':info.id==='revive'?'undo':['twin','twins','substitute'].includes(info.id)?'users':'spark'))+'</div>'+ctx.mascotHtml(['double','quad','oct'].includes(info.id)?'suspense':'celebrate')+'</div><div class="v3-event-details"><div class="eyebrow">BIẾN CỐ · '+esc(activePlayer()?.name)+'</div><h2>'+esc(info.label)+'</h2><p>'+esc(info.id==='shield'&&activePlayer()?.shield?'Bạn đã có một khiên. Thẻ này chuyển thành một gợi ý từ khóa trong lượt, không cộng thêm khiên.':description)+'</p>'+(event.targetWeight?'<div class="event-multiplier">'+activePlayer().weight+' → '+event.targetWeight+'<span>VÉ NẾU CHƯA ĐẠT</span></div>':'')+chooser+'<p class="v3-event-promise">Tối đa một biến cố cho cả lượt. Sau đây tiếp tục nhận câu.</p>'+B('continue-event',icon('chevron')+' Xác nhận & nhận nhiệm vụ','primary-button')+'</div></div>'+footer();
 }
 function resultView(){
  const p=part(),r=p.result||{},student=activePlayer(),pending=(s().tasks||[]).find(t=>t.playerId===p.playerId&&taskPending(t)),passed=r.passed??(r.correct>r.total/2),safe=student.safe;
  const remaining=s().turn.participants.filter(x=>x.status!=='graded');
  const ledger=ledgerFor(p.playerId),earned=r.earnedPoints??packPoints(p),max=r.maxPoints??r.total;
  return header()+participantsStrip()+'<div class="v3-result '+(safe?'v6-safe-result':'')+'" data-result="'+(safe?'safe':passed?'pending':'encourage')+'"><div class="v3-result-art">'+ctx.mascotHtml(safe||passed?'celebrate':'encourage')+'</div><div class="v3-result-content"><div class="eyebrow">KẾT QUẢ ĐÃ LƯU</div><h2>'+esc(student.name)+'</h2><h3>'+esc(safe?'Bạn đã an toàn!':passed?'Đạt lượt — chờ sửa':'Thêm một cơ hội nhớ bài')+'</h3><div class="result-stats"><div class="stat-card"><strong>'+pointsText(earned)+'/'+pointsText(max)+'</strong><span>Điểm bài làm đạt được</span></div><div class="stat-card"><strong>'+(r.delta>=0?'+':'')+(r.delta??0)+'</strong><span>Điểm game của lượt</span></div><div class="stat-card"><strong>'+student.score+'</strong><span>Điểm game</span></div></div>'+(ledger.enabled?'<div class="v5-pending-credit"><strong>+'+pointsText(ledger.pending)+' KTTX chờ duyệt</strong><span>Tổng đang chờ ở cột '+esc(ledger.title)+'. Lượt này đạt '+pointsText(earned)+' điểm bài làm; điểm cộng theo nguồn chưa được ghi trùng.</span>'+B('kttx','Mở sổ & duyệt điểm','outline-button')+'</div>':'<p class="v5-credit-note">Đang ghi kết quả luyện tập. Mở Sổ KTTX để chọn cột cho lượt sau.</p>')+(student.weight>1?'<p class="pill purple">'+student.weight+' VÉ · '+student.remaining+' lượt đủ điều kiện</p>':'')+(pending?'<div class="v3-result-task"><strong>'+(pending.requiresRecall&&!pending.terms.length?'Kiểm tra lại bằng lời':'Sửa '+termsPending(pending).length+' mục · 10 lần mỗi mục')+'</strong><p>'+termsPending(pending).map(t=>esc(t.term)).join(' · ')+'</p>'+B('tasks','Mở nhiệm vụ & kiểm tra nhớ lại','outline-button')+'</div>':'<p>'+esc(safe?'Tên bạn ra khỏi vòng cho đến khi có thẻ Hồi sinh.':'Cùng ôn lại trước lượt tiếp theo.')+'</p>')+B(remaining.length?'v3-next-participant':'next-turn',icon('chevron')+(remaining.length?'Tiếp tục với bạn còn lại':'Lượt tiếp theo'),'primary-button')+'</div></div>'+footer();
 }
 function calibrationView(){return header()+'<section class="v4-calibration"><div class="eyebrow">KIỂM TRA CHỮ TRÊN TV LỚP HỌC</div><h2>Lê Nguyễn Trà My</h2><div class="v4-calibration-numbers"><span>TN <b>02</b></span><span>TN <b>04</b></span><span>TN <b>08</b></span></div><p>Đọc rõ họ tên, số câu và đoạn chữ này từ vị trí học sinh ngồi. Chọn cỡ phù hợp rồi trở lại đúng lượt đang chơi.</p><div class="row wrap">'+B('v4-calibration-size','Chữ lớn','outline-button','data-size="large" aria-pressed="'+(settings().textSize==='large')+'"')+B('v4-calibration-size','Chữ rất lớn','outline-button','data-size="very-large" aria-pressed="'+(settings().textSize!=='large')+'"')+B('v4-close-calibration',icon('check')+' Dùng cỡ này & trở lại','primary-button')+'</div></section>'+footer();}
 function renderStage(){
  const phase=s().phase;
  if(ui().calibrateTV)return calibrationView();
  if(ui().revealParticipants)return nameReveal();
  if(phase==='idle'&&!(s().tasks||[]).some(taskPending)&&s().players.some(p=>!p.archived&&!p.absent)&&s().players.filter(p=>!p.archived&&!p.absent).every(p=>p.safe))return header()+'<div class="v3-complete">'+ctx.mascotHtml('celebrate')+'<h2>Cả lớp đã qua ải!</h2><p>Mỗi lượt là một cơ hội nhớ bài.</p>'+B('summary',icon('trophy')+' Xem thành tích','primary-button')+safeQuickButton()+B('reset','Bắt đầu ván mới','outline-button')+'</div>'+footer();
  if(phase==='nameReveal')return nameReveal();if(phase==='packReveal')return packReveal();if(phase==='question')return board();if(phase==='event')return eventView();if(phase==='result')return resultView();return wheelScene();
 }
 function handlePointer(detail,index=0){
  pointerReadouts[index]=detail;const suffix=index?'-2':'',label=$('#v3-pointer-label'+suffix),meta=$('#v3-pointer-meta'+suffix);if(!label)return;
  const entry=detail.entry?.kind==='task-group'?detail.entry:presentEntry(detail.entry||{}),names=entry.kind==='name',copy=wheelReadout(entry,{settled:detail.settled});if(names)updateNameHint();label.textContent=copy.label;
  if(meta)meta.textContent=copy.meta;
  const root=label.closest('.v4-pointer-preview');if(root){root.dataset.long=String(copy.label.length>24);root.dataset.settled=detail.settled?'true':'false';const status=root.querySelector('.pointer-status');if(status)status.textContent=detail.settled?'ĐÃ CHỌN':'ĐANG ĐI QUA';}
 }
 async function spin(){
  if(ctx.spinning()||ctx.modal()||ui().maxMenu||!['idle','namesDone'].includes(s().phase))return;
  unlockAudio();ctx.tryTVFullscreen();
  if(s().pendingDraw){persist(rules.resolvePending(s()));return;}
  if(!ctx.questions().length){ctx.toast('Bật ít nhất một câu trong Bộ lọc để bắt đầu.');return;}
  if(needsSharedQuestion()&&!ui().allowSharedQuestion){ctx.openModal({name:'v3-shared'});return;}
  let rng=random;
  if(ctx.qa&&settings().qaForceEntry&&s().phase==='namesDone'){
   const leaves=questionLeaves(),target=leaves.find(entry=>entry.id===settings().qaForceEntry),total=leaves.reduce((sum,entry)=>sum+entry.weight,0);
   if(!target){ctx.toast('Mục kiểm thử này không hợp lệ ở lượt hiện tại. Chọn mục khác trong Cài đặt QA.');return;}
   const index=leaves.indexOf(target),before=leaves.slice(0,index).reduce((sum,entry)=>sum+entry.weight,0);let first=true;
   rng=()=>{if(first){first=false;return (before+target.weight/2)/total;}return random();};
  }
  pointerReadouts=[null,null];sequenceIndex=0;skipRequested=false;
  let next=s().phase==='idle'?rules.beginNameDraw(s(),{mode:s().settings.nameMode,rng:random}):rules.beginQuestionDraw(s(),{questions:ctx.questions(),...deckOptions(),rng});
  if(!persist(next,{render:false})){ctx.toast('Chưa thể lưu kết quả quay. Vòng quay chưa bắt đầu và chưa tính lượt.');ctx.render();return;}
  const pending=s().pendingDraw;if(!pending){ctx.render();return;}
  ctx.setSpinning(true);ctx.render();const wheels=displayWheels();
  const animateOne=async(wheel,index,audioOwner=true)=>{const canvas=$('#wheel-canvas'+(index?'-2':'')),win=wheel.winningIndex??wheel.entries.findIndex(e=>e.id===wheel.winningId);const finalAngle=await animateWheel(canvas,wheel.entries,win,angles[index]||0,{motion:skipRequested?'reduced':settings().motion,speed:settings().spinSpeed,audioOwner,delay:audioOwner?0:index?350:0,sound:()=>settings().sound,onPointer:detail=>handlePointer(detail,index),onPhase:audioOwner?(phase,detail)=>{const stage=$('#stage');if(stage){stage.dataset.motionPhase=phase;if(detail?.revealDuration)stage.style.setProperty('--reveal-ms',detail.revealDuration+'ms');}const mascot=$('#stage .mascot');if(mascot){const status=['press','charge','accelerate'].includes(phase)?'activate':'suspense';mascot.src=ctx.mascotSource(status);mascot.dataset.state=status;}}:undefined});angles[index]=finalAngle;};
  try{
   if(pending.kind==='names'&&wheels.length===2&&settings().twinFocus==='sequence'){
    await animateOne(wheels[0],0,true);sequenceIndex=1;
    const scene=$('.v5-max-scene')||$('.v4-twin-scene');if(scene)scene.dataset.focus='1';measure();
    await animateOne(wheels[1],1,true);
   }else await Promise.all(wheels.map((wheel,index)=>animateOne(wheel,index,index===0)));
  }
  catch(error){ctx.toast('Đã giữ kết quả; hoạt cảnh được bỏ qua.');console.error(error);}
  finally{next=rules.resolvePending(s(),pending.id);setGame(next);ctx.save();ctx.setSpinning(false);ui().showAnswer=false;ui().showPrompt=false;ctx.render();if(pending.kind==='names'&&pending.selectedIds?.length===2)playAudioCue('twin');else if(s().phase==='event')playAudioCue(eventInfo(part()?.event).cue);else playAudioCue('reveal');requestAnimationFrame(()=>$('#stage .primary-button')?.focus({preventScroll:true}));}
 }
 function skip(){skipRequested=true;document.querySelectorAll('#stage canvas').forEach(canvas=>skipWheel(canvas));stopAllAudio();}
 function recover(){if(s().pendingDraw)setGame(rules.resolvePending(s(),s().pendingDraw.id));}
 function resetUi(){const old=s().ui||{},cache=old.perParticipant||{};if(part())delete cache[part().playerId];s().ui={timers:old.timers||{},perParticipant:cache,taskWheelMode:old.taskWheelMode||'compact'};}
 function rememberParticipantUi(next){const previous=ui(),cache=previous.perParticipant||{},current=part();if(current){const draft={...previous};delete draft.timers;delete draft.perParticipant;cache[current.playerId]=draft;}next.ui={...(cache[next.turn?.activeParticipantId]||{}),timers:previous.timers||{},perParticipant:cache,taskWheelMode:previous.taskWheelMode||'compact'};return next;}
 function updateTimer(){const timer=$('#v3-timer');if(!timer)return;const timers=ui().timers||{},current=timers[part()?.playerId];const seconds=current?.end?Math.max(0,Math.ceil((current.end-Date.now())/1000)):current?.remaining??((s().turn?.settings.timerSeconds||0)+(part()?.effects?.extraSeconds||part()?.effects?.bonusSeconds||0));timer.textContent=seconds+'s';timer.dataset.ended=seconds===0?'true':'false';}
 function readCorrectionDraft(){return [0,1,2].map(i=>({term:$('#v3-term-'+i)?.value.trim()||'',questionId:$('#v3-term-source-'+i)?.value||''}));}
 function tasksBody(){
  const tasks=s().tasks||[];if(!tasks.length)return '<div class="empty-state">Chưa có từ khóa cần sửa. Khi chấm Chưa đúng, giáo viên chọn tối đa ba mục.</div>';
  return '<div class="v3-correction-tasks">'+tasks.map(task=>{const student=person(s(),task.playerId),pending=termsPending(task),unfinished=taskPending(task);return '<article class="v3-correction-card"><header><strong>'+esc(student?.name)+'</strong><span class="pill '+(unfinished?'amber':'green')+'">'+(unfinished?student?.awaitingSafety?'Đạt lượt — chờ sửa':'Đang ôn lại':'Đã kiểm tra lại')+'</span></header>'+(task.terms||[]).map(term=>'<div class="v3-correction-term"><div><b>'+esc(term.term)+'</b><span>10 lần'+(term.waiveWriting?' · Đã đổi sang cách ôn khác':'')+'</span></div><div class="row wrap">'+(term.recalled?'<span class="pill green">'+icon('check')+' Đã nhớ lại</span>':!term.written?B('v3-written','Đã viết 10 lần','outline-button','data-player="'+esc(task.playerId)+'" data-term="'+esc(term.id)+'"')+B('v3-waive-writing','Đổi cách ôn','text-button','data-player="'+esc(task.playerId)+'" data-term="'+esc(term.id)+'"'):B('v3-recall','Đã nhớ lại · hoàn tất','primary-button','data-player="'+esc(task.playerId)+'" data-term="'+esc(term.id)+'"')+B('v3-not-recalled','Chưa nhớ','text-button'))+'</div></div>').join('')+(task.requiresRecall&&task.status==='pending'&&!task.terms.length?'<div class="v3-correction-term"><div><b>Kiểm tra lại bằng lời</b><span>Không có mục chép. Giáo viên hỏi lại kiến thức vừa sai.</span></div>'+B('v3-recall','Đã nhớ lại · hoàn tất','primary-button','data-player="'+esc(task.playerId)+'"')+'</div>':'')+(task.reviewTerms?.length?'<p class="help">Danh sách cần ôn thêm: '+task.reviewTerms.map(t=>esc(t.term||t)).join(' · ')+'</p>':'')+'<p class="help">Sau khi viết, che mẫu để học sinh đọc lại hoặc giải thích. Hoàn tất không cộng điểm mới.</p></article>';}).join('')+'</div>';
 }
 function wheelMapBody(){
  const names=s().pendingDraw?s().pendingDraw.kind==='names':s().phase==='idle',list=s().pendingDraw?.entries?.map(presentEntry)||(names?nameLeaves():questionLeaves()),total=list.reduce((sum,e)=>sum+e.weight,0),format=value=>Number(value).toLocaleString('vi-VN',{maximumFractionDigits:2});
  const projection=names?null:projectForWheel(individualWheelEntries(list));
  const visible=projection?projection.entries:list;
  const exactMode=ui().taskWheelMode==='exact';
  const switcher=names?'':'<div class="v68-view-switch" role="group" aria-label="Cách hiển thị vòng nhiệm vụ">'+
    B('wheel-view-compact','Ô đều · tối đa 24 ô','outline-button'+(!exactMode?' is-active':''),'aria-pressed="'+(!exactMode)+'"')+
    B('wheel-view-exact','Theo xác suất · mọi ô gốc','outline-button'+(exactMode?' is-active':''),'aria-pressed="'+exactMode+'"')+'</div>';
  const byId=new Map(list.map(entry=>[entry.id,entry]));
  let html=switcher+(projection?.equalSectors?'<p class="help">Các lát có góc bằng nhau để dễ đọc; kích thước lát không biểu thị xác suất. Bảng dưới ghi xác suất thật.</p>':'')+'<div class="notice">'+visible.length+' ô trên vòng'+(projection?.grouped?' (gộp từ '+list.length+' mẫu gói và thẻ), xác suất thật bằng tổng xác suất của các mẫu bên trong':'')+'. '+(names?'Sinh đôi chọn hai học sinh khác nhau, theo số vé.':'Mốc TL 01+02, TL 06+07 và TL 01–07 là câu cố định nếu đang có trong bộ đề. Các nhóm TL còn lại có thể chứa nhiều tổ hợp; bấm mở để xem đầy đủ.')+'</div><div class="v3-probability-list">'+visible.map((entry,index)=>{
   const members=entry.kind==='task-group'?(entry.memberIds||[]).map(id=>byId.get(id)).filter(Boolean):[entry];
   const group=entry.kind==='task-group';
   const details=group&&!entry.exactNumbers&&members.length>1
    ?'<details class="v66-legend-details"><summary>Đối chiếu '+members.length+' tổ hợp và xác suất từng tổ hợp</summary><div class="v68-probability-members">'+
       members.map(item=>'<div class="v68-probability-member"><span>'+esc(item.fullLabel||item.label)+'</span><strong>'+Number(total?item.weight/total*100:0).toLocaleString('vi-VN',{maximumFractionDigits:4})+'%</strong></div>').join('')+
     '</div></details>':'';
   return '<div class="'+(entry.exactNumbers?'v66-exact-essay':'')+'"><strong>'+(names?'':'Ô '+(index+1)+' · ')+esc(entry.fullLabel||entry.label)+'</strong><span>'+(group?(entry.exactNumbers?'TL cố định':members.length+' mẫu'):names?format(entry.weight)+' vé':entry.kind==='event'?'Thẻ':(entry.taskCount||entry.questionIds?.length||1)+' câu')+'</span><b>'+format(total?(entry.probabilityWeight??entry.weight)/total*100:0)+'%</b>'+details+'</div>';
  }).join('')+'</div>';
  if(!names){
   const status=rules.questionPoolStatus(s(),ctx.questions(),deckOptions()),exposure=templateMode()?status.questionExposure||[]:slotMode()?slotQuestionExposure(list):[];
   if(exposure.length)html+='<h3 style="margin-top:20px">Khả năng gặp từng câu nguồn</h3><p class="help">Xác suất của lần quay hiện tại. Chọn gói từ thẻ May mắn làm kết quả cuối lượt phụ thuộc lựa chọn. Khi ghi “Theo điều kiện sinh đôi”, nguồn còn phải chừa một gói hợp lệ cho bạn kia.</p><div class="v3-probability-list">'+exposure.map(q=>'<div><strong>'+esc(q.label)+'</strong><span>'+q.slotCount+' mẫu</span><b>'+(q.conditional?'Theo điều kiện sinh đôi':format(q.probability*100)+'%')+'</b></div>').join('')+'</div>';
   const disabled=status.disabledTemplates||status.disabledSlots||[];if(disabled.length)html+='<h3 style="margin-top:20px">Mẫu nhiệm vụ đang khóa</h3><div class="v3-rules-events">'+disabled.map(e=>'<div><strong>'+esc(e.label||e.slot?.label||e.id||'Ô tổ hợp')+'</strong><p>'+esc(e.reason||e.message||'Có câu nằm ngoài phạm vi đang bật.')+'</p></div>').join('')+'</div>';
   html+='<h3 style="margin-top:20px">Thẻ tạm khóa ở lượt này</h3><div class="v3-rules-events">'+rules.eventEligibility(s(),ctx.questions(),deckOptions()).filter(event=>!event.eligible).map(event=>'<div><strong>'+esc(event.label)+'</strong><p>'+esc(event.reason)+'</p></div>').join('')+'</div>';
  }
  return html;
 }
 function rulesBody(){return '<div class="stack"><div class="notice"><strong>Gói câu hỏi đa dạng</strong><p>'+(templateMode()?'6 TN bốc sáu câu khác nhau. TL 01+02+03 giao đúng ba số ấy; TL 01–07 là đủ bảy câu. Mẫu và mã câu được lưu trước hiệu ứng, tải lại không bốc lại.':slotMode()?'Mỗi ô ghi rõ câu đơn hoặc tổ hợp. Trúng ô nào làm đúng những câu đã ghi.':'Lượt đang giữ cách giao gói cũ.')+' Phiếu và Đề cương có mã nguồn riêng; bộ lọc mới áp dụng từ lượt sau.</p></div><div class="notice green"><strong>Trên 50% điểm bài làm để qua lượt</strong><p>Gói 6 TN: đúng 3/6 chưa đạt, 4/6 đạt. Câu Đúng–Sai chấm từng ý; câu tính toán và tự luận chấm theo tiêu chí đã công bố. An toàn dựa trên điểm đạt / tối đa của gói. Còn sửa lỗi thì hoàn tất kiểm tra nhớ lại rồi mới ra khỏi vòng.</p></div><div class="notice green"><strong>KTTX chờ giáo viên duyệt</strong><p>Mỗi TN đúng mặc định +1. Câu đã được cộng trong cùng cột không cộng trùng sau hồi sinh. Điểm câu đúng vẫn được ghi chờ dù lượt chưa an toàn. Giáo viên chọn cột, điểm gốc và tiêu chí, rồi duyệt trong Sổ KTTX; điểm sau duyệt tối đa 10. Đây là sổ theo dõi trong web.</p></div><div class="notice"><strong>Sinh đôi độc lập</strong><p>Hai ID khác nhau, hai gói và hai kết quả riêng. Gói của A phải chừa gói hợp lệ cho B. Nếu bật dùng chung trước khi quay thì hai bạn vẫn làm độc lập. Chế độ A → B chỉ đổi cách trình chiếu, không đổi cặp đã chọn.</p></div><div class="notice"><strong>Thẻ chỉ tác động luật game</strong><p>Preset gọn có Bảo vệ, May mắn, Gợi ý, Hồi sinh, ×2, ×4, ×8. Mặc định lần đầu 85% gói / 15% thẻ; tối đa một biến cố cho cả lượt, sau đó bắt buộc nhận gói. May mắn cho chọn giữa hai gói đã bốc. Nhân bản chỉ tăng vé tên, không nhân KTTX hoặc số lần viết.</p></div><div class="notice"><strong>Bảo vệ & học lại</strong><p>Khiên chặn hậu quả game đủ điều kiện; học sinh vẫn trả lời, sửa ý sai và chấm theo bài làm. Mỗi mục trọng tâm sửa 10 lần, tối đa 3 mục đang chờ. Giáo viên có thể đổi cách ôn; che mẫu kiểm tra nhớ lại. Viết xong không tự cộng KTTX.</p></div><div class="notice"><strong>Điểm game được giữ riêng</strong><p>Ván bắt đầu 10 điểm game. Thưởng/phạt, vé và thẻ vẫn theo luật của ván; dữ liệu cũ không tự chuyển thành điểm KTTX. Người thực sự trả lời mới có bản ghi học tập của mình.</p></div><h3>Thư viện 16 thẻ</h3><div class="v3-rules-events">'+rules.EVENT_DEFINITIONS.map(event=>{const info=eventInfo(event);return '<div><strong>'+esc(info.label)+'</strong><p>'+esc(taskSlotMode()?({lucky:'Chọn một trong hai gói đã chốt và làm đủ số câu.',choose:'Tự chọn một gói hợp lệ trong phạm vi đã bật.',teacher:'Giáo viên chọn gói hợp lệ và công bố đủ số câu.'}[info.id]||info.description):info.description)+'</p></div>';}).join('')+'</div></div>';}
 function settingsBody(){
  const st=settings(),config=s().settings,lock=locked()?'disabled':'',taskMode=config.taskMode||'legacy',legacyLock=locked()||taskMode!=='legacy'?'disabled':'';
  return '<div class="notice"><strong>TV 45 inch · họ tên đầy đủ</strong><p>Ô quay ghi câu nào thì giao đúng câu đó. Lượt đang chơi giữ nguyên nội dung đã chốt.</p></div><div class="settings-grid"><div class="form-row"><label class="field-label" for="v4-task-mode">Cách giao nhiệm vụ</label><select id="v4-task-mode" class="select" '+lock+'>'+optionsHtml([['templates','V5 · gói ngẫu nhiên & tổ hợp cố định'],['slots','V4 · ô câu đơn / tổ hợp'],['legacy','Gói tự thêm câu · chế độ cũ']],taskMode)+'</select></div><div class="form-row"><label class="field-label" for="v4-event-share">Tỷ lệ thẻ ở lần quay đầu</label><select id="v4-event-share" class="select" '+lock+'>'+optionsHtml([[0,'0% · chỉ học bài'],[.1,'10% thẻ · 90% nhiệm vụ'],[.15,'15% thẻ · 85% nhiệm vụ'],[.18,'18% thẻ · 82% nhiệm vụ'],[.25,'25% thẻ · 75% nhiệm vụ']],config.eventShare??.15)+'</select><p class="help">Các gói hợp lệ chia phần nhiệm vụ; nhóm thẻ luôn giữ tỷ lệ đã chọn.</p></div><div class="form-row"><label class="field-label" for="v5-event-preset">Bộ thẻ</label><select id="v5-event-preset" class="select" '+lock+'>'+optionsHtml([['compact','7 thẻ gọn · ưu tiên học bài'],['all','Thư viện đầy đủ · 16 thẻ']],config.eventPreset||'compact')+'</select></div><div class="form-row"><label class="field-label" for="v3-pack-size">Số câu khi dùng gói cũ</label><select id="v3-pack-size" class="select" '+legacyLock+'>'+optionsHtml([[1,'1 · nhanh'],[2,'2 · preset Học bài'],[3,'3 · nhiều dạng']],config.packSize)+'</select></div><div class="form-row"><label class="field-label" for="v3-question-preset">Trọng số câu</label><select id="v3-question-preset" class="select" '+lock+'>'+optionsHtml([['study','Học bài · TN1, tính2, TL2, ĐS4'],['dramatic','Kịch tính · TN1, tính3, TL2, ĐS6'],['uniform','Mỗi câu 1 vé']],config.preset)+'</select></div><div class="form-row"><label class="field-label" for="v3-timer-seconds">Đồng hồ chuẩn bị</label><select id="v3-timer-seconds" class="select" '+lock+'>'+optionsHtml([[0,'Không dùng'],[30,'30 giây'],[60,'60 giây'],[90,'90 giây'],[120,'120 giây']],config.timerSeconds)+'</select></div><div class="form-row"><label class="field-label" for="v3-cooldown">Câu vừa dùng nghỉ</label><select id="v3-cooldown" class="select" '+lock+'>'+optionsHtml([[0,'Không nghỉ'],[1,'1 lượt'],[2,'2 lượt'],[3,'3 lượt']],config.questionCooldown)+'</select></div></div><label class="switch-row"><span><strong>Chỉ số câu · lên bảng</strong><small>Nội dung và đáp án mở theo thao tác giáo viên.</small></span><input type="checkbox" id="v3-board-mode" '+(st.boardMode!==false?'checked':'')+'></label><label class="switch-row"><span><strong>Gói nhiều dạng · chỉ chế độ cũ</strong><small>Chế độ ô tổ hợp dùng đúng danh sách do giáo viên tạo.</small></span><input type="checkbox" id="v3-mixed-pack" '+(config.mixedPack?'checked':'')+' '+legacyLock+'></label><label class="switch-row"><span><strong>Thẻ bất ngờ theo điều kiện</strong><small>Một biến cố tối đa cho cả lượt rồi bắt buộc nhận câu.</small></span><input type="checkbox" id="v3-events" '+(config.events?'checked':'')+' '+lock+'></label><label class="switch-row"><span><strong>Ưu tiên câu chưa ôn</strong><small>Công bố trong luật và vẫn giữ đúng số nguồn.</small></span><input type="checkbox" id="v3-unseen" '+(config.prioritizeUnseen?'checked':'')+' '+lock+'></label><div class="divider"></div><h3>TV, nhịp quay và âm nhạc</h3><label class="switch-row"><span><strong>TV tối đa · vòng đầy màn hình</strong><small>Thu gọn thanh đầu; menu ở góc, Quay ở tâm vòng.</small></span><input type="checkbox" id="v5-tv-max-toggle" '+(st.tvMax!==false?'checked':'')+'></label>'+B('v4-calibrate',icon('tv')+' Kiểm tra chữ trên TV 45 inch','outline-button')+'<div class="settings-grid"><div class="form-row"><label class="field-label" for="text-size">Cỡ chữ</label><select id="text-size" class="select">'+optionsHtml([['large','Lớn'],['very-large','Rất lớn']],st.textSize)+'</select></div><div class="form-row"><label class="field-label" for="motion-level">Hiệu ứng</label><select id="motion-level" class="select">'+optionsHtml([['full','Đầy đủ'],['light','Nhẹ'],['reduced','Giảm chuyển động']],st.motion)+'</select></div><div class="form-row"><label class="field-label" for="spin-speed">Nhịp quay</label><select id="spin-speed" class="select">'+optionsHtml([['cinematic','WOW · 7 giây'],['normal','Tiêu chuẩn · 4,5 giây'],['fast','Nhanh · 3 giây']],st.spinSpeed)+'</select></div><div class="form-row"><label class="field-label" for="sound-toggle">Âm thanh</label><label class="check-row"><input type="checkbox" id="sound-toggle" '+(st.sound?'checked':'')+'> Bật nhạc và hiệu ứng</label></div></div><div class="v3-volume-controls">'+[['musicVolume','Nhạc nền',25],['sfxVolume','Hiệu ứng',50],['masterVolume','Âm lượng tổng',60]].map(([id,label,fallback])=>'<label>'+label+' <input type="range" id="'+id+'" min="0" max="100" value="'+(st[id]??fallback)+'"><output>'+(st[id]??fallback)+'%</output></label>').join('')+'</div>'+B('v3-audio-preview',icon('volume')+' Nghe thử 10 giây','outline-button')+'<p class="help">Nhạc dừng khi học sinh làm bài. Nút loa tắt toàn bộ ngay.</p><div class="divider"></div><div class="row wrap">'+B('backup',icon('download')+' Tải bản sao')+B('restore',icon('upload')+' Nhập bản sao')+'</div><input class="hidden" type="file" id="backup-file" accept=".json,application/json">'+qaControls();
 }
 function qaControls(){return ctx.qa?'<div class="divider"></div><div class="notice amber"><strong>Chỉ bản KIỂM THỬ · kết quả chỉ định</strong><p>Chọn một ô hợp lệ cho vòng nhiệm vụ kế tiếp. Không có điều khiển này trên đường chơi thông thường.</p><select id="v3-qa-entry" class="select">'+optionsHtml([['','Ngẫu nhiên như bình thường'],...rules.EVENT_DEFINITIONS.map(e=>['event:'+e.id,e.label]),...questionLeaves().filter(e=>e.kind==='question').map(e=>[e.id,e.fullLabel||e.label])],settings().qaForceEntry||'')+'</select></div>':'';}
 function historyBody(){
  const records=s().log.slice().reverse();if(!records.length)return '<div class="empty-state">Chưa có hoạt động trong ván V3.</div>';
  return '<div class="stack">'+records.map(entry=>{const name=entry.playerIds?entry.playerIds.map(id=>person(s(),id)?.name||'Học sinh').join(' + '):person(s(),entry.playerId)?.name||'';let text='';
   if(entry.type==='names')text='Đã chốt tên từ danh sách đủ điều kiện.';
   else if(entry.type==='event')text='Biến cố: '+eventInfo({id:entry.eventId}).label;
   else if(entry.type==='event-applied')text='Đã xử lý '+eventInfo({id:entry.eventId}).label+(entry.targetId?' · '+(person(s(),entry.targetId)?.name||''):'');
   else if(entry.type==='settlement'){const r=entry.result;text=r.correct+'/'+r.total+' nhiệm vụ đúng · '+(r.delta>=0?'+':'')+r.delta+' điểm · '+(r.safe?'An toàn':r.passed?'Đạt lượt — chờ sửa':'Cần ôn tiếp');}
   else if(entry.type==='teacher-oral-score')text=entry.reason+' · '+(entry.delta>=0?'+':'')+entry.delta+' điểm game ('+entry.before+' → '+entry.after+') · Không đổi KTTX.';
   else if(entry.type==='teacher-oral-undo')text='Giáo viên đã hoàn tác điểm vấn đáp ('+entry.before+' → '+entry.after+').';
   else if(entry.type==='correction-complete')text='Đã kiểm tra nhớ lại. Không cộng điểm mới.';
   else if(entry.type==='swap')text='Đã đổi một câu trước khi chấm.';
   else if(entry.type==='question-cycle')text=entry.notice||'Bắt đầu vòng ôn mới.';
   else text=entry.text||'Đã ghi nhận hoạt động của lượt.';
   return '<div class="notice"><div class="row between"><strong>'+esc(name||'Buổi học')+'</strong><span class="small">Lượt '+entry.round+'</span></div><div>'+esc(text)+'</div></div>';
  }).join('')+'</div>';
 }
 async function action(action,el){
  if(action==='wheel-view-compact'||action==='wheel-view-exact'){
   if(ctx.spinning()||s().pendingDraw||!['idle','namesDone'].includes(s().phase)){
    ctx.toast('Hãy hoàn thành lượt đang quay trước khi đổi chế độ hiển thị.');return true;
   }
   ui().taskWheelMode=action==='wheel-view-exact'?'exact':'compact';
   ctx.save();ctx.render();ctx.renderModal?.();return true;
  }
  if(action==='v5-max-menu'){if(ctx.spinning())return true;ui().maxMenu=!ui().maxMenu;ctx.save();ctx.render();return true;}
  if(action==='v5-tv-layout'){if(ctx.spinning())return true;settings().tvMax=false;ui().maxMenu=false;ctx.save();ctx.render();return true;}
  if(action==='v5-tv-max'){if(ctx.spinning())return true;settings().tv=true;settings().tvMax=true;ctx.closeModal();ctx.save();ctx.render();return true;}
  if(ui().maxMenu&&['classes','bank','filters','v5-template-settings','v5-templates','kttx','settings','tasks','history','rules','teacher-roster','safe-roster'].includes(action)){ui().maxMenu=false;ctx.render();}
  if(action==='v5-open-rubric'){const q=currentQuestion();if(!q)return true;ui().rubricOpen=true;if(ui().rubricDraft?.questionId!==q.id)ui().rubricDraft={questionId:q.id,values:{}};ctx.save();ctx.render();return true;}
  if(action==='v5-close-rubric'){ui().rubricOpen=false;ctx.save();ctx.render();return true;}
  if(action==='v5-save-rubric'){
   if(Date.now()-lastGradeAt<450)return true;
   const q=currentQuestion();if(!q||s().phase!=='question')return true;const values=ui().rubricDraft?.values||{},rubric=rubricFor(q);
   if(rubric.some(c=>values[c.id]===undefined||values[c.id]===''||!Number.isFinite(Number(values[c.id]))||Number(values[c.id])<0||Number(values[c.id])>c.max)){ctx.toast('Giáo viên chấm đủ từng mục trước khi lưu.');return true;}
   lastGradeAt=Date.now();const criteria=rubric.map(c=>({id:c.id,label:c.label,earned:Number(values[c.id]),max:c.max})),earnedPoints=criteria.reduce((sum,c)=>sum+c.earned,0),maxPoints=criteria.reduce((sum,c)=>sum+c.max,0),retry=!!ui().retryQuestionId;
   const next=rules.gradeAssignment(s(),{questionId:q.id,correct:Math.abs(earnedPoints-maxPoints)<1e-8,earnedPoints,maxPoints,criteria,replace:retry,operationId:s().turn.id+(retry?':retry:':':grade:')+part().playerId+':'+q.id});setGame(next);resetUi();ctx.save();ctx.render();return true;
  }

  if(action==='v4-calibrate'){if(ctx.spinning())return true;ctx.closeModal();ui().calibrateTV=true;ctx.save();ctx.render();return true;}
  if(action==='v4-close-calibration'){delete ui().calibrateTV;ctx.save();ctx.render();return true;}
  if(action==='v4-calibration-size'){settings().textSize=el.dataset.size;ctx.save();ctx.render();return true;}
  if(action==='v4-wheel-focus'){if(ctx.spinning())return true;sequenceIndex=0;settings().twinFocus=['0','1','sequence'].includes(el.dataset.focus)?el.dataset.focus:'both';ctx.save();ctx.render();return true;}
  if(action==='v4-pack-page'){ui().packPage=Math.max(0,Number(el.dataset.page)||0);ctx.save();ctx.render();return true;}
  if(action==='v4-board-tools'){ui().boardToolsOpen=!ui().boardToolsOpen;ctx.save();ctx.render();return true;}
  if(action==='v4-reading-page'){const reading=$('#v4-question-pages');if(reading){const stride=Math.max(80,reading.clientHeight-46);const top=Math.max(0,Math.min(reading.scrollHeight-reading.clientHeight,reading.scrollTop+stride*Number(el.dataset.direction)));ui().readingTop=top;ctx.save();reading.scrollTo({top,behavior:settings().motion==='reduced'?'auto':'smooth'});}return true;}
  if(action==='spin'){await spin();return true;}
  if(action==='skip-effect'){skip();return true;}
  if(action==='ack-name'){pointerReadouts=[null,null];resetUi();persist(rules.acknowledgeNames(s()));return true;}
  if(action==='ack-pack'){resetUi();persist(rules.acknowledgePack(s()));playAudioCue('page');return true;}
  if(action==='v3-mode'){if(s().phase!=='idle'||ctx.spinning())return true;pointerReadouts=[null,null];const mode=el.dataset.mode;s().settings.nameMode=mode;settings().nameMode=mode;ctx.save();ctx.render();return true;}
  if(action==='v3-participant'){if(ctx.spinning())return true;persist(rememberParticipantUi(rules.setActiveParticipant(s(),el.dataset.id)));return true;}
  if(action==='v3-toggle-prompt'){ui().readingTop=0;ui().showPrompt=!ui().showPrompt;ctx.save();ctx.render();return true;}
  if(action==='toggle-answer'){ui().readingTop=0;ui().showAnswer=!ui().showAnswer;ctx.save();ctx.render();return true;}
  if(action==='grade-correct'||action==='grade-incorrect'){
   if(Date.now()-lastGradeAt<450)return true;lastGradeAt=Date.now();
   const q=currentQuestion();if(!q||s().phase!=='question')return true;
   const retry=!!ui().retryQuestionId,maxPoints=sourceMax(q),correct=action==='grade-correct',criteria=rubricFor(q).map(c=>({id:c.id,label:c.label,earned:correct?c.max:0,max:c.max}));const next=rules.gradeAssignment(s(),{questionId:q.id,correct,earnedPoints:correct?maxPoints:0,maxPoints,criteria,replace:retry,operationId:s().turn.id+(retry?':retry:':':grade:')+part().playerId+':'+q.id});setGame(next);resetUi();ctx.save();ctx.render();return true;
  }
  if(action==='v3-settle'){
   if(part()?.result)return true;
   const draft=readCorrectionDraft(),terms=draft.filter(t=>t.term),wrong=part().grades.some(g=>!g.correct);
   if(wrong&&!terms.length&&!$('#v3-no-writing')?.checked){ctx.toast('Chọn ít nhất một từ mẫu đúng, hoặc xác nhận kiểm tra lại bằng lời.');return true;}
   const useShield=!!$('#v3-use-shield')?.checked;
   persist(rules.settleParticipant(s(),{correctionTerms:terms,useShield,operationId:s().turn.id+':settle:'+part().playerId}));playAudioCue(activePlayer()?.safe?'safe':'encourage');if(activePlayer()?.safe)ctx.confetti?.();return true;
  }
  if(action==='continue-event'){
   const ev=part()?.event;if(!ev)return true;
   const choiceId=$('#v3-question-choice')?.value||ui().selectedChoice||ev.chosenId||ev.choices?.[0]?.id;
   const targetId=$('#v3-target-choice')?.value||ui().targetId||ev.targetId||ev.targetIds?.[0];
   const consent=!!$('#v3-consent')?.checked;
   if(ev.id==='substitute'&&!consent){ctx.toast('Cần bạn được chọn đồng ý trước khi nhận vị trí trả lời thay.');return true;}
   const next=rules.applyEvent(s(),{choiceId,targetId,consent,questions:ctx.questions(),...deckOptions(),rng:random});pointerReadouts=[null,null];setGame(next);resetUi();if(['twin','substitute'].includes(ev.id))ui().revealParticipants=true;ctx.save();ctx.render();return true;
  }
  if(action==='v3-event-choice'){ui().selectedChoice=el.dataset.id;ctx.save();ctx.render();return true;}
  if(action==='v3-share-confirm'){ui().allowSharedQuestion=true;ctx.save();ctx.closeModal();await spin();return true;}
  if(action==='v3-switch-single'){const restored=rules.undo(s());restored.settings.nameMode='single';ctx.closeModal();persist(restored);return true;}
  if(action==='v3-next-participant'){pointerReadouts=[null,null];persist(rememberParticipantUi(rules.advanceParticipant(s())));angles=[0,0];return true;}
  if(action==='next-turn'){pointerReadouts=[null,null];sequenceIndex=0;resetUi();persist(rules.nextTurn(s()));angles=[0,0];return true;}
  if(action==='undo'){if(ctx.spinning())return true;pointerReadouts=[null,null];sequenceIndex=0;persist(rules.undo(s()));angles=[0,0];ctx.toast('Đã hoàn tác cả lượt: hai người, điểm, thẻ và nhiệm vụ.');return true;}
  if(action==='v3-written'||action==='v3-waive-writing'){persist(rules.markCorrectionWritten(s(),{playerId:el.dataset.player,termId:el.dataset.term,waiveWriting:action==='v3-waive-writing'}));ctx.renderModal();return true;}
  if(action==='v3-recall'){persist(rules.finishCorrection(s(),{playerId:el.dataset.player,termId:el.dataset.term,recallPassed:true}));ctx.renderModal();playAudioCue('safe');return true;}
  if(action==='v3-swap'){const q=currentQuestion();if(q)persist(rules.swapAssignment(s(),{questionId:q.id,questions:ctx.questions(),...deckOptions(),rng:random}));return true;}
  if(action==='v3-hint'){const term=$('#v3-hint-text')?.value.trim();if(!term){ctx.toast('Giáo viên nhập một từ khóa đã kiểm tra.');return true;}persist(rules.useHint(s(),{term}));return true;}
  if(action==='v3-retry-question'){ui().retryQuestionId=el.dataset.id;ui().showPrompt=false;ui().showAnswer=false;ctx.save();ctx.render();return true;}
  if(action==='v3-not-recalled'){ctx.toast('Giáo viên giải thích hoặc chọn cách ôn tiếp. Số lần viết vẫn giữ 10.');return true;}
  if(action==='v3-timer'){ui().timers||={};const id=part().playerId,current=ui().timers[id];if(current?.end)ui().timers[id]={remaining:Math.max(0,Math.ceil((current.end-Date.now())/1000))};else{const remaining=current?.remaining??((s().turn?.settings.timerSeconds||0)+(part()?.effects?.extraSeconds||part()?.effects?.bonusSeconds||0));ui().timers[id]={end:Date.now()+remaining*1000};}ctx.save();updateTimer();return true;}
  if(action==='v3-audio-preview'){configureAudio({sound:$('#sound-toggle')?.checked,musicVolume:Number($('#musicVolume')?.value??25),sfxVolume:Number($('#sfxVolume')?.value??50),masterVolume:Number($('#masterVolume')?.value??60)});unlockAudio();previewAudio(10000);ctx.toast('Đang nghe thử nhạc 10 giây. Nút loa tắt toàn bộ ngay.');return true;}
  if(action==='save-settings'){
   if(!locked()){
    const config={taskMode:$('#v4-task-mode').value,eventPreset:$('#v5-event-preset')?.value||s().settings.eventPreset||'compact',eventShare:Number($('#v4-event-share').value),packSize:Number($('#v3-pack-size').value),mixedPack:$('#v3-mixed-pack').checked,preset:$('#v3-question-preset').value,events:$('#v3-events').checked,timerSeconds:Number($('#v3-timer-seconds').value),questionCooldown:Number($('#v3-cooldown').value),prioritizeUnseen:$('#v3-unseen').checked};Object.assign(s().settings,config);Object.assign(settings(),{taskMode:config.taskMode,eventPreset:config.eventPreset,eventShare:config.eventShare,packSize:config.packSize,v3PackSize:config.packSize,mixedPack:config.mixedPack,questionPreset:config.preset,events:config.events,timerSeconds:config.timerSeconds,questionCooldown:config.questionCooldown,prioritizeUnseen:config.prioritizeUnseen});
   }
   Object.assign(settings(),{tvMax:$('#v5-tv-max-toggle')?.checked!==false,boardMode:$('#v3-board-mode').checked,textSize:$('#text-size').value,motion:$('#motion-level').value,spinSpeed:$('#spin-speed').value,sound:$('#sound-toggle').checked,musicVolume:Number($('#musicVolume').value),sfxVolume:Number($('#sfxVolume').value),masterVolume:Number($('#masterVolume').value)});if(ctx.qa)settings().qaForceEntry=$('#v3-qa-entry')?.value||'';ctx.save();ctx.closeModal();ctx.render();ctx.toast('Đã lưu cấu hình V5. Lượt đang chơi giữ luật đã chốt.');return true;
  }
  return false;
 }
 function change(el){
  if(el.classList.contains('v5-rubric-score')){const q=currentQuestion();if(!q)return;ui().rubricDraft||={questionId:q.id,values:{}};ui().rubricDraft.values[el.dataset.criterion]=el.value;ctx.save();const rubric=rubricFor(q),values=ui().rubricDraft.values,count=rubric.filter(c=>values[c.id]!==undefined&&values[c.id]!=='').length,earned=rubric.reduce((sum,c)=>sum+(Number(values[c.id])||0),0),max=rubric.reduce((sum,c)=>sum+c.max,0);if($('#v5-rubric-total'))$('#v5-rubric-total').textContent=pointsText(earned)+' / '+pointsText(max);if($('#v5-rubric-count'))$('#v5-rubric-count').textContent='Đã chấm '+count+'/'+rubric.length+' tiêu chí';const save=$('[data-action="v5-save-rubric"]');if(save)save.disabled=count<rubric.length;return;}
if(el.id==='v4-task-mode'&&!locked()){const legacy=el.value==='legacy';if($('#v3-pack-size'))$('#v3-pack-size').disabled=!legacy;if($('#v3-mixed-pack'))$('#v3-mixed-pack').disabled=!legacy;}if(/^v3-term-/.test(el.id)){ui().correctionDraft=readCorrectionDraft();ctx.save();}if(el.id==='v3-use-shield'||el.id==='v3-no-writing'){ui()[el.id==='v3-use-shield'?'useShield':'noWriting']=el.checked;ctx.save();}if(el.id==='v3-consent'){ui().consent=el.checked;ctx.save();}if(el.id==='v3-target-choice'){ui().targetId=el.value;ctx.save();}if(el.id==='v3-question-choice'){ui().selectedChoice=el.value;ctx.save();}}
 function input(el){if(['musicVolume','sfxVolume','masterVolume'].includes(el.id)){const output=el.parentElement.querySelector('output');if(output)output.textContent=el.value+'%';}}
 return {isV3,locked,renderStage,afterRender,measure,spin,skip,recover,action,change,input,tasksBody,wheelMapBody,rulesBody,settingsBody,historyBody,configure};
}
