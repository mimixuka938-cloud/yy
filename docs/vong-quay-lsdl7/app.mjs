import {parseRoster,makePlayers,eligiblePlayers,pickWeighted,advanceDraw,settleTurn,resetPlayers,uid,normalizeWeightsForPool} from './core.mjs?v=5.1.1';
import {validateState} from './validation.mjs?v=6.2.0';
import {parseSyllabus,parsePastedSyllabus} from './parser.mjs?v=5.1.1';
import {readPdf} from './pdf-reader.mjs?v=5.1.1';
import {readDocx} from './docx-reader.mjs?v=5.1.1';
import {icon,esc,fold,initials,TYPE_LABELS,SUBJECT_LABELS,qlabel,questionNumber,questionMeta,questionShortMeta,questionScopeKey,groupQuestions,makeNameEntries,projectNameEntries,projectWheelEntries,projectedIndex,optionsHtml} from './ui.mjs?v=5.1.1';
import {drawWheel,animateWheel,random,skipWheel,setSoundEnabled,stopAudio,loadWheelFonts,playCue} from './wheel.mjs?v=6.6.1';
import {clipboardTableText,matchRoster} from './roster-ui.mjs?v=5.1.1';
import {createV3App,createV3Session} from './v3-app.mjs?v=6.6.1';
import {teacherAdjustPlayer,teacherAddPlayer,teacherRestoreSafePlayers,teacherOralScore,undoTeacherOralScore} from './v3-rules.mjs?v=6.7.0';
import {previewReferenceMerge,mergeReferenceContent} from './bank-v3.mjs?v=5.1.1';
import {parseWheelSlots,defaultWheelSlots,formatSlotLabel,inspectWheelSlots} from './wheel-slots.mjs?v=5.1.1';
import {prepareV4Deck,applyV4Defaults,syncIdleV4Settings,questionsForFilters,deckInventory,filterDescription,inventoryHtml,mergeSlotDraft,editorScopeQuestions,slotEditorBody,REFERENCE_DECK_ID} from './admin-v4.mjs?v=5.1.1';
import {prepareV5Deck,installV51Templates,installV51State,appendExpandedTemplates,applyV5Defaults,syncIdleV5Settings,queueFilters,applyPendingV5,mergeWorksheet,templateInventory,inventoryHtmlV5,templateEditorBody,ALL_FILTERS,WORKSHEET_SET_ID,assessmentLedgerBody,assessmentReviewBody,assessmentNumber} from './admin-v5.mjs?v=5.1.1';
import {expandedTaskTemplates} from './task-templates.mjs?v=5.1.1';
import {ensureAssessmentBook,createAssessment,setActiveAssessment,configureAssessment,syncAssessmentSession,assessmentSummary,reviewAssessmentEntry,assessmentRows,exportAssessmentCSV,assessmentActive,removeAssessmentClass} from './assessment.mjs?v=6.5.0';
import {applyClassChange,canEditClassRoster,selectClassSafely} from './class-state.mjs?v=6.5.2';

const QA_MODE=new URLSearchParams(location.search).get('qa')==='1';
const TV_PRESET=new URLSearchParams(location.search).get('tv')==='1';
const KEY=QA_MODE?'vong-quay-lop-hoc.v2.qa':'vong-quay-lop-hoc.v1';
const APP_VERSION='V6.7.0';
const $=function(s){return document.querySelector(s);};
const copy=function(v){return structuredClone(v);};
let state,modal=null,spinning=false,entries=[],angle=0,toastTimer,storageFailed=false,gradeAt=0,wheelObserver=null,revealDuration=360;
let autoFullscreenTried=false,worksheetAsset=null;
let lastStoredValue=null,storageConflict=false;
const sourceUrls=new Map();
const v3=createV3App({state:()=>state,session,getClass,deck:getDeck,questions,setSession:value=>{state.sessions[getClass().id]=value;applyPendingV5(state,value,worksheetAsset);syncIdleV5Settings(value,state.settings);},onSessionChange:(previous,next)=>{state.kttx=syncAssessmentSession(state.kttx,{classId:getClass().id,previous,next});},assessmentSummary:(studentId,assessmentId)=>currentAssessmentSummary(studentId,assessmentId),assessmentConfig:()=>assessmentActive(state.kttx,getClass().id),assessmentActive:()=>assessmentActive(state.kttx,getClass().id),save,render,toast,button,stageHeader,mascotHtml,mascotSource,modal:()=>modal,openModal,closeModal,renderModal,spinning:()=>spinning,setSpinning:value=>{spinning=value;},tryTVFullscreen,confetti,qa:QA_MODE});
const EVENTS=[
 {id:'double',label:'Nhân tên ×2',compactLabel:'×2',weight:7,colorIndex:0,title:'Hai cái bóng!',description:'Tên bạn nhân đôi nếu chưa vượt qua gói câu hỏi. Trả lời đạt để hóa giải.',multiplier:2},
 {id:'quad',label:'Nhân tên ×4',compactLabel:'×4',weight:4,colorIndex:2,title:'Bốn cái bóng!',description:'Tên bạn nhân bốn, tối đa 8 vé. Hiệu ứng thay phần trừ điểm sai trong lượt này.',multiplier:4},
 {id:'oct',label:'Nhân tên ×8',compactLabel:'×8',weight:1,colorIndex:4,title:'Tám cái bóng!',description:'Một biến cố hiếm! Trả lời đạt để hóa giải. Nếu chưa đạt, hiệu ứng giữ trong một lượt đủ điều kiện.',multiplier:8},
 {id:'lucky',label:'May mắn',compactLabel:'MAY',weight:5,colorIndex:3,title:'May mắn ghé thăm!',description:'Bạn được miễn lượt này và nghỉ thêm một lượt quay tên. Điểm giữ nguyên.'},
 {id:'choose',label:'Tự chọn câu',compactLabel:'CHỌN',weight:5,colorIndex:1,title:'Chọn cửa của bạn',description:'Chọn một câu trong đề cương để bắt đầu gói câu hỏi.'},
 {id:'shield',label:'Lá chắn',compactLabel:'CHẮN',weight:3,colorIndex:1,title:'Nhận một lá chắn',description:'Lá chắn giúp chặn một lần nhân tên sau này. Bây giờ, cùng trả lời câu hỏi.'},
 {id:'revive',label:'Hồi sinh',compactLabel:'HS',weight:2,colorIndex:0,title:'Cổng hồi sinh mở ra',description:'Một bạn đã an toàn quay lại với 1 vé tên. Bạn tiếp tục nhận câu hỏi của mình.'},
 {id:'repair',label:'Viết đúng 30 lần',compactLabel:'SỬA',weight:3,colorIndex:5,title:'Thử thách sửa lỗi',description:'Nếu có câu chưa đúng, viết lại một từ khóa đã sửa đúng 30 lần, tối đa 2 phút. Nhiệm vụ thay phần trừ điểm sai.'}
];

function toast(message){clearTimeout(toastTimer);const el=$('#toast');el.textContent=message;el.classList.add('show');toastTimer=setTimeout(function(){el.classList.remove('show');},3800);}
function save(){try{const current=localStorage.getItem(KEY);if(storageConflict||current!==lastStoredValue){storageConflict=true;toast('Dữ liệu đã đổi ở tab khác. Tải bản sao rồi tải lại để tiếp tục đúng phiên.');return false;}const serialized=JSON.stringify(state);localStorage.setItem(KEY,serialized);lastStoredValue=serialized;storageFailed=false;return true;}catch{storageFailed=true;toast('Chưa lưu được trên thiết bị này. Hãy tải bản sao trong phần Cài đặt.');return false;}}
function getClass(){return state.classes.find(function(c){return c.id===state.selectedClassId;})||state.classes[0];}
function getDeck(){return state.decks.find(function(d){return d.id===state.selectedDeckId;})||state.decks[0];}
function currentAssessmentSummary(studentId,assessmentId){const turn=session().turn;if(turn&&Object.prototype.hasOwnProperty.call(turn,'assessmentContext')){if(!turn.assessmentContext)return {enabled:false,raw:0,pending:0,approved:0,applied:0,final:0};assessmentId=turn.assessmentContext.assessmentId;}return assessmentSummary(state.kttx,{classId:getClass().id,studentId,assessmentId});}
function newSession(students){return createV3Session(students,{...applyV5Defaults({...state?.settings}),packSize:state?.settings?.v3PackSize||2});}
function session(){const c=getClass();if(!state.sessions[c.id])state.sessions[c.id]=newSession(c.students);const game=state.sessions[c.id];applyPendingV5(state,game,worksheetAsset);syncIdleV5Settings(game,state.settings);return game;}
function player(){return session().players.find(function(p){return p.id===session().selectedId;});}
function filteredQuestions(settings=state.settings,deck=getDeck()){return questionsForFilters(deck,settings);}
function questions(){return filteredQuestions();}
function locked(){return session().rulesVersion===3?v3.locked():spinning||!!session().pendingDraw||!['idle','result'].includes(session().phase);}
function requireIdle(){if(locked()){toast('Hãy hoàn thành lượt đang chơi trước khi đổi lớp hoặc đề cương.');return false;}return true;}
function snapshotTurn(){const s=session();const snapshot=copy(s);snapshot.history=[];s.history.push(snapshot);if(s.history.length>12)s.history.shift();}
function nameEntries(){const s=session();return makeNameEntries(s.players,eligiblePlayers(normalizeWeightsForPool(s.players)));}
function questionEntries(){
 const qs=questions(),s=session();
 let events=state.settings.events?EVENTS.filter(function(e){if(e.id==='revive')return s.revivalCount<3&&s.players.some(function(p){return p.safe&&p.revived<1;});if(e.id==='repair')return !(s.tasks||[]).some(function(t){return t.playerId===s.selectedId;});if(e.id==='oct')return eligiblePlayers(s.players).length>=10&&!s.octUsed;return true;}):[];
 const eventTotal=events.reduce(function(n,e){return n+e.weight;},0);
 const list=qs.map(function(q,i){return {id:q.id,kind:'question',label:questionNumber(q,true),compactLabel:questionNumber(q,true),sublabel:questionShortMeta(q),fullLabel:qlabel(q)+' · '+questionMeta(q),weight:(events.length?70:100)/Math.max(qs.length,1),colorIndex:q.subject==='history'?i%3:(i+3)%6};});
 events.forEach(function(e){list.push({...e,kind:'event',weight:30*e.weight/eventTotal});});
 return list;
}
function visibleQuestionEntries(leaves=questionEntries()){const diameter=Number($('.wheel-wrap')?.dataset.diameter)||540;return projectWheelEntries(leaves,questions(),{minFraction:.075*Math.max(1,540/diameter)});}
function demoDeck(deck=getDeck()){return !!(deck?.isSample||String(deck?.id||'').startsWith('demo-'));}
function prepareDeck(deck){prepareV5Deck(deck);installV51Templates(deck);return deck;}
function applyPresentation(){
 document.body.classList.toggle('presenting',state.settings.tv??true);
 document.body.dataset.textSize=state.settings.textSize||'very-large';
 document.body.dataset.motion=state.settings.motion||'full';
 setSoundEnabled(state.settings.sound);
}
function measureWheel(){
 if(state&&session().rulesVersion===3){v3.measure();return;}
 const zone=$('.wheel-zone'),wrap=$('.wheel-wrap');if(!zone||!wrap)return;
 const diameter=Math.floor(Math.max(100,Math.min(zone.clientWidth-32,zone.clientHeight-20)));
 if(Number(wrap.dataset.diameter)!==diameter){wrap.dataset.diameter=String(diameter);wrap.style.setProperty('--wheel-size',diameter+'px');}
 if(!spinning){entries=session().phase==='idle'?projectNameEntries(nameEntries(),{diameter}):visibleQuestionEntries();drawWheel($('#wheel-canvas'),entries,angle);}
}
function watchWheel(){
 wheelObserver?.disconnect();
 if(!$('.wheel-zone'))return;
 if(typeof ResizeObserver==='function'){wheelObserver=new ResizeObserver(measureWheel);wheelObserver.observe($('.wheel-zone'));}
 measureWheel();
 requestAnimationFrame(measureWheel);
}
function mascotHtml(status='idle',extra=''){
 return '<div class="mascot-container '+extra+'"><img class="mascot" data-state="'+status+'" src="'+mascotSource(status)+'" alt="" width="240" height="240" decoding="async"></div>';
}
function mascotSource(status){return 'assets/mascot-'+({activate:'cast',suspense:'suspense',celebrate:'celebrate',encourage:'encourage'}[status]||'idle')+'.webp';}
function button(action,label,kind='outline-button',extra=''){return '<button class="'+kind+'" data-action="'+action+'" '+extra+'>'+label+'</button>';}
function selectOptions(values,value){return optionsHtml(values,value);}
function closeModal(){modal=null;$('#overlay-root').innerHTML='';document.body.classList.remove('modal-open');}
function openModal(m){modal=m;renderModal();document.body.classList.add('modal-open');setTimeout(function(){const focus=$('#overlay-root input:not([type=file])')||$('#overlay-root button');focus?.focus();},30);}

function render(){
 const c=getClass(),s=session(),deck=getDeck(),safe=s.players.filter(function(p){return !p.archived&&!p.absent&&p.safe;}).length;
 const ready=s.players.filter(p=>!p.archived&&!p.absent&&!p.onBoard&&!p.safe&&!p.cooldown).length;
 applyPresentation();
 $('#app').innerHTML=
 '<header class="topbar"><div class="brand"><img src="assets/wheel.svg" alt=""><div><strong>Vòng quay tử thần</strong><small class="version-badge">'+APP_VERSION+(s.rulesVersion===3?((s.turn?.settings?.taskMode||s.settings.taskMode)==='templates'?' · GÓI NGẪU NHIÊN':(s.turn?.settings?.taskMode||s.settings.taskMode)==='slots'?' · Ô CÂU RÕ SỐ':' · GIỮ GÓI CŨ'):' · VÁN CŨ')+(QA_MODE?' · KIỂM THỬ':'')+'</small></div></div>'+
 '<div class="session-context" aria-label="Lớp và bộ câu hỏi đang dùng"><span class="context-class" title="'+esc(c.name)+'">'+esc(c.name)+'</span><span class="context-deck" title="'+esc(deck?.title||'Chưa có đề cương')+'">'+esc(deck?.title||'Chưa có đề cương')+'</span><button data-action="filters" class="context-count" title="Đối chiếu tổng câu, câu đang bật và bộ lọc">'+inventoryHtmlV5(deck,state.settings,{compact:true})+'</button>'+(c.isDemo||demoDeck(deck)?'<span class="demo-badge" title="'+(c.isDemo?'Danh sách lớp minh họa':'')+(c.isDemo&&demoDeck(deck)?' · ':'')+(demoDeck(deck)?'Bộ câu hỏi minh họa':'')+'">MINH HỌA</span>':'')+'</div>'+
 '<nav class="nav" aria-label="Quản lý buổi học"><button data-action="classes">'+icon('users')+'<span>Lớp</span></button><button data-action="bank">'+icon('book')+'<span>Đề</span></button><button data-action="filters">'+icon('filter')+'<span>Lọc</span></button><button data-action="v5-templates">'+icon('wheel')+'<span>Gói</span></button><button data-action="v5-kttx">'+icon('book')+'<span>KTTX</span></button><button data-action="teacher-roster" class="v6-teacher-nav">'+icon('shield')+'<span>Can thiệp</span></button></nav>'+
 '<div class="top-actions">'+
 button('sound',icon(state.settings.sound?'volume':'mute'),'icon-button','aria-label="'+(state.settings.sound?'Tắt âm thanh':'Bật âm thanh')+'" title="'+(state.settings.sound?'Tắt âm thanh':'Bật âm thanh')+'"')+
 button('present',icon('tv')+'<span class="tv-label">TV</span>','icon-button tv-button','aria-label="'+(state.settings.tv?'Tắt chế độ TV':'Bật chế độ TV')+'" aria-pressed="'+!!state.settings.tv+'" title="Chế độ TV: bố cục và chữ lớn"')+
 button('fullscreen',icon(document.fullscreenElement?'minimize':'fullscreen'),'icon-button fullscreen-button','aria-label="'+(document.fullscreenElement?'Thoát toàn màn hình':'Toàn màn hình')+'" title="'+(document.fullscreenElement?'Thoát toàn màn hình':'Toàn màn hình')+'"')+
 button('settings',icon('settings'),'icon-button','aria-label="Cài đặt" title="Cài đặt"')+'</div></header>'+
 '<main class="workspace"><div class="workspace-heading"><div><div class="eyebrow">GÓC ÔN TẬP · LỊCH SỬ & ĐỊA LÍ 7</div><h1>Sẵn sàng thử vận may?</h1><p>Chọn một bạn. Mở một câu hỏi. Cùng nhau qua ải.</p></div>'+
 '<div class="status-chips"><span class="pill purple">'+icon('users')+ready+' trong vòng</span><span class="pill green">'+icon('shield')+safe+' an toàn</span></div></div>'+
 '<div class="game-layout"><aside class="sidebar"><section class="panel panel-pad class-panel"><div class="section-heading"><h3>'+icon('users')+'Lớp của bạn</h3>'+button('classes','Quản lý','text-button')+'</div>'+
 '<label class="hidden" for="class-select">Lớp đang chơi</label><select id="class-select" class="select" '+(locked()?'disabled':'')+'>'+selectOptions(state.classes.map(function(x){return [x.id,x.name];}),c.id)+'</select>'+
 '<div class="class-mini"><small>'+s.players.length+' học sinh'+(c.isDemo?' · danh sách mẫu':'')+'</small>'+button('classes',icon('edit')+' Dán danh sách','text-button')+'</div>'+
 '<div class="roster-list">'+s.players.map(function(p,i){return '<div class="student '+(p.safe?'safe':'')+'"><span class="avatar">'+(p.safe?icon('check'):String(i+1).padStart(2,'0'))+'</span><span class="student-name" title="'+esc(p.name)+'">'+esc(p.name)+'</span><span class="weight '+(p.weight>1?'strong':'')+'">'+(p.safe?'Đạt':p.cooldown>0?'Nghỉ':p.weight>1?p.weight+' VÉ':'')+'</span><span class="score" title="Điểm trò chơi">'+p.score+'đ</span></div>';}).join('')+'</div>'+
 '<div class="mini-actions">'+button('new-class',icon('plus')+' Thêm lớp','text-button')+button('reset','Ván mới','text-button')+'</div></section>'+
 '<section class="panel panel-pad deck-panel"><div class="section-heading"><h3>'+icon('book')+'Đề cương</h3>'+button('bank','Thay đổi','text-button')+'</div>'+
 '<div class="row"><span class="deck-icon">'+icon('file')+'</span><div class="grow"><div class="deck-title">'+esc(deck?.title||'Chưa có đề cương')+'</div><div class="deck-meta">'+(deck?deck.questions.length+' câu · '+(deck.pages?deck.pages+' trang':'Nội dung đã nhập'):'Tải PDF để tự nhận diện câu hỏi')+'</div></div></div>'+
 '<div class="filters"><select class="select" id="subject-filter" aria-label="Lọc môn" '+(locked()?'disabled':'')+'>'+selectOptions([['all','Cả hai môn'],['history','Lịch sử'],['geography','Địa lí']],state.settings.subject)+'</select>'+
 '<select class="select" id="type-filter" aria-label="Lọc dạng câu" '+(locked()?'disabled':'')+'>'+selectOptions([['all','Mọi dạng câu'],...Object.entries(TYPE_LABELS)],state.settings.type)+'</select></div>'+button('filters',icon('filter')+' Chọn phần câu hỏi','text-button')+
 '<div class="link-line"><span class="muted">Sẵn sàng để quay</span><strong>'+questions().length+' câu</strong></div>'+
 '</section></aside><section id="stage" class="panel stage" data-rules-version="'+(s.rulesVersion||2)+'" data-phase="'+s.phase+'" data-spinning="'+spinning+'" style="--reveal-ms:'+revealDuration+'ms">'+(s.rulesVersion!==3?'<div class="legacy-session-banner"><span>Ván đang dùng luật cũ · lượt, điểm và nhiệm vụ đã giữ nguyên.</span>'+button('upgrade-v3','Bắt đầu ván V4 mới','outline-button',spinning?'disabled':'')+'</div>':'')+renderStage()+'</section></div>'+
 '<footer class="page-footer"><span>'+icon('save')+' Danh sách lớp và đề cương được giữ trên trình duyệt này.</span><div class="row">'+button('backup','Tải bản sao','text-button')+button('rules','Luật chơi','text-button')+'</div></footer></main>';
 const canvas=$('#wheel-canvas');
 if(s.rulesVersion===3){wheelObserver?.disconnect();v3.afterRender();}
 else if(canvas){entries=(s.phase==='namesDone'?visibleQuestionEntries():nameEntries());watchWheel();}
 else wheelObserver?.disconnect();
}
function stageHeader(){
 const s=session(),step=['idle','nameReveal'].includes(s.phase)?1:['namesDone','event','packReveal'].includes(s.phase)?2:3;
 return '<div class="stage-header"><div class="steps">'+['Chọn bạn','Nhận câu','Trả lời'].map(function(label,i){return (i?'<span class="step-divider"></span>':'')+'<span class="step '+(step===i+1?'active':step>i+1?'complete':'')+'"><b>'+(step>i+1?icon('check'):i+1)+'</b>'+label+'</span>';}).join('')+'</div><span class="round-label">LƯỢT '+String(s.round).padStart(2,'0')+'</span></div>';
}
function stageFooter(){return '<div class="stage-footer"><span>'+icon('shield')+' Đúng trên 50% để an toàn</span><div class="row">'+button('tasks','Sửa lỗi'+((session().tasks||[]).filter(function(t){return t.status==='pending';}).length?' ('+(session().tasks||[]).filter(function(t){return t.status==='pending';}).length+')':''),'text-button')+button('undo',icon('undo')+' Hoàn tác','text-button',''+(!session().history.length||spinning?'disabled':''))+button('history',icon('history')+' Lịch sử','text-button')+'</div></div>';}
function renderStage(){
 const s=session(),p=player();
 if(s.rulesVersion===3)return v3.renderStage();
 if(s.players.length&&s.players.every(function(x){return x.safe;})&&s.phase==='idle')return stageHeader()+'<div class="result-view"><div class="result-icon success">'+icon('trophy')+'</div><h2>Cả lớp đã qua ải!</h2><p>Một lượt quay, nhiều điều được nhớ lại. Cùng xem thành tích của lớp nhé.</p>'+button('summary','Xem tổng kết','primary-button')+' '+button('reset','Chơi ván mới')+'</div>'+stageFooter();
 if(s.phase==='question')return stageHeader()+renderQuestion()+stageFooter();
 if(s.phase==='nameReveal')return stageHeader()+renderNameReveal()+stageFooter();
 if(s.phase==='packReveal')return stageHeader()+renderPackReveal()+stageFooter();
 if(s.phase==='event')return stageHeader()+renderEvent()+stageFooter();
 if(s.phase==='result')return stageHeader()+renderResult()+stageFooter();
 const names=s.phase==='idle',disabled=spinning||!s.players.length||!questions().length;
 const namePool=names?nameEntries():[],qs=questions();
 const activeScope=state.settings.section&&state.settings.section!=='all'?groupQuestions(qs)[0]?.label:state.settings.subject==='all'?'Toàn đề':SUBJECT_LABELS[state.settings.subject];
 return stageHeader()+'<div class="wheel-scene"><div class="wheel-zone"><div class="wheel-wrap" data-wheel-kind="'+(names?'names':'questions')+'"><div class="wheel-pointer"><svg viewBox="0 0 30 36" aria-hidden="true"><path d="M2 3h26L15 32z"/></svg></div><canvas id="wheel-canvas" role="img" aria-label="'+(names?'Vòng quay chọn học sinh. Mỗi vùng có diện tích đúng số vé.':'Vòng quay câu hỏi và biến cố. Nhóm hiển thị giữ nguyên xác suất từng câu.')+'"></canvas><button class="wheel-hub" data-action="spin" aria-label="'+(names?'Quay chọn bạn':'Quay câu hỏi')+'" '+(disabled?'disabled':'')+'>'+icon('wheel')+'<span>QUAY</span></button></div></div>'+
 '<div class="scene-panel"><div class="scene-eyebrow eyebrow">'+(names?'SẴN SÀNG QUA ẢI':'ĐẾN LƯỢT BẠN')+'</div><h2 class="wheel-title">'+(names?'Ai sẽ được gọi tên?':'Câu hỏi nào đang chờ?')+'</h2><p class="wheel-subtitle">'+(names?'Một chút may mắn.<br>Một lần nhớ bài.':'<span class="selected-name">'+esc(p?.name||'bạn')+'</span>')+'</p>'+
 '<div class="turn-stats">'+(names?'<span class="pill">'+namePool.length+' bạn trong vòng</span><span class="pill purple">'+namePool.reduce(function(n,e){return n+e.weight;},0)+' vé</span>':'<span class="pill">'+Math.min(state.settings.packSize,qs.length)+' câu trong lượt này</span><span class="pill purple">'+qs.length+' câu đang bật</span>')+'</div>'+
 (!names?'<p class="scene-scope">'+esc(activeScope||'Phần đã chọn')+'</p>':'')+mascotHtml()+'<div class="spin-controls">'+button('spin',icon('wheel')+(spinning?'Đang quay…':names?'Quay chọn bạn':'Quay câu hỏi'),'primary-button wide',disabled?'disabled':'')+button('skip-effect',icon('skip')+' Bỏ qua hiệu ứng','outline-button skip-effect',spinning?'':'hidden')+'<span class="keyboard-hint">Nhấn <kbd>Space</kbd> để quay</span></div>'+button('wheel-map',icon('list')+' Xem danh sách đối chiếu','text-button wheel-legend-button')+(!qs.length?'<p class="help">Chọn đề cương hoặc đổi bộ lọc để có câu hỏi.</p>':'')+'</div></div>'+stageFooter();
}
function renderNameReveal(){
 const s=session(),p=player(),index=s.players.findIndex(function(x){return x.id===p?.id;});
 const duplicates=s.players.filter(function(x){return x.name===p?.name;}).length>1;
 return '<div class="reveal-view name-reveal result-view" aria-live="polite"><div class="reveal-kicker eyebrow">VÒNG QUAY ĐÃ GỌI TÊN</div><h2 class="reveal-name">'+esc(p?.name||'Bạn được chọn')+'</h2><p class="name-disambiguator">Mã HS '+String(index+1).padStart(2,'0')+' · '+esc(getClass().name)+(duplicates?' · Có tên trùng trong lớp':'')+'</p>'+mascotHtml('celebrate','reveal-mascot')+'<p class="reveal-hint">Sẵn sàng nhận gói câu hỏi của bạn?</p>'+button('ack-name',icon('chevron')+' Tiếp tục đến vòng câu hỏi','primary-button')+'</div>';
}
function renderPackReveal(){
 const s=session();
 return '<div class="reveal-view pack-reveal result-view" aria-live="polite"><div class="reveal-kicker eyebrow">GÓI CÂU HỎI ĐÃ CHỌN</div><h2 class="reveal-title">'+esc(player()?.name)+'</h2><div class="pack-grid" data-count="'+s.queue.length+'">'+s.queue.map(function(q){return '<article class="pack-question-card"><div class="reveal-question-number">CÂU '+esc(questionNumber(q,true))+'</div><div class="reveal-question-meta">'+esc(questionMeta(q))+'</div><span class="source-page">Trang '+q.sourcePage+(q.sourceEndPage>q.sourcePage?'–'+q.sourceEndPage:'')+'</span></article>';}).join('')+'</div><p class="reveal-hint">'+s.queue.length+' câu trong lượt này · Đúng trên 50% để an toàn</p>'+button('ack-pack',icon('book')+' Bắt đầu trả lời','primary-button')+'</div>';
}
function renderQuestion(){
 const s=session(),q=s.queue[s.questionIndex];
 if(!q)return '<div class="empty-state">Chưa có câu hỏi. Hãy hoàn tác lượt và chọn lại đề cương.</div>';
 return '<div class="question-area"><div class="question-progress"><span class="selected-name">'+esc(player()?.name)+'</span><span class="turn-detail">Lượt này: câu thứ '+(s.questionIndex+1)+' trong '+s.queue.length+' câu</span></div>'+
 '<div class="question-head"><h2 class="question-source-number">CÂU '+esc(questionNumber(q))+'</h2><div class="question-source-meta">'+esc(questionMeta(q))+'</div><span class="source-page">Trang '+q.sourcePage+(q.sourceEndPage>q.sourcePage?'–'+q.sourceEndPage:'')+'</span>'+(q.needsReview?'<span class="pill amber">Giáo viên cần kiểm tra</span>':'')+'</div>'+
 '<div class="question-scroll" tabindex="0" aria-label="Nội dung câu hỏi, có thể cuộn"><div class="question-prompt">'+esc(q.prompt)+'</div>'+
 (q.type==='mcq'&&q.options?.length?'<div class="options">'+q.options.map(function(o){return '<div class="option"><b>'+esc(o.label)+'</b><span>'+esc(o.text)+'</span></div>';}).join('')+'</div>':'')+
 (q.type==='tf'&&q.statements?.length?q.statements.map(function(x){return '<div class="statement"><strong>'+esc(x.label)+')</strong> '+esc(x.text)+'</div>';}).join(''):'')+
 (s.showAnswer?'<div class="answer-box"><strong>Đáp án từ tài liệu</strong>\n'+esc(answerDisplay(q)||'Chưa có đáp án trong tài liệu. Giáo viên đối chiếu và chấm trực tiếp.')+'</div>':'')+'</div>'+
 '<div class="question-actions">'+button('grade-correct',icon('check')+' Đúng','grade-button correct')+button('grade-incorrect',icon('close')+' Chưa đúng','grade-button incorrect')+'<span class="grow"></span>'+(q.type==='tf'?button('scroll-stimulus',icon('book')+' Tư liệu','answer-toggle'):'')+button('toggle-answer',icon('eye')+(s.showAnswer?' Ẩn đáp án':' Hiện đáp án'),'answer-toggle')+'</div>'+
 '<p class="help">Giáo viên chấm câu trả lời. Điểm chỉ dùng trong trò chơi.</p></div>';
}
function answerDisplay(q){
 if(q.type==='mcq'&&q.correctOption){const o=q.options.find(function(o){return o.label===q.correctOption;});return q.correctOption+(o?' · '+o.text:'');}
 return q.answerText||'';
}
function renderEvent(){
 const s=session(),event=s.event;
 const selected=questions().find(function(q){return q.id===s.choiceId;})||questions()[0];
 return '<div class="result-view event-view" data-event="'+esc(event.id)+'"><div class="result-icon">'+icon(event.id==='shield'?'shield':event.id==='repair'?'edit':event.id==='revive'?'undo':'spark')+'</div><span class="pill purple">BIẾN CỐ VUI</span><h2>'+esc(event.title)+'</h2><p>'+esc(event.description)+'</p>'+
 (event.multiplier?'<div class="event-multiplier">×'+event.multiplier+'<span> vé tên nếu chưa đạt</span></div>':'')+
 (s.eventMessage?'<div class="notice" style="max-width:470px;margin:0 auto 22px">'+esc(s.eventMessage)+'</div>':'')+
 (event.id==='choose'?'<div class="question-picker">'+questionGrid(questions(),'choose-question',selected?.id)+'<div class="question-preview"><strong>'+esc(selected?qlabel(selected)+' · '+questionMeta(selected):'Chưa có câu hỏi')+'</strong><p>'+esc(selected?.prompt||'')+'</p></div></div>':mascotHtml(event.multiplier?'suspense':'celebrate','event-mascot'))+
 button('continue-event',event.id==='lucky'?'Nhận may mắn':'Công bố gói câu hỏi','primary-button')+'</div>';
}
function renderResult(){
 const s=session(),r=s.result||{},p=player(),lucky=r.lucky;
 const title=lucky?'Hẹn bạn ở lượt sau!':r.safe?'Bạn đã an toàn!':'Thêm một cơ hội nhé!';
 return '<div class="result-view" data-result="'+(lucky?'lucky':r.safe?'safe':'encourage')+'">'+mascotHtml(lucky||r.safe?'celebrate':'encourage','result-mascot')+'<div class="result-student">'+esc(p?.name)+'</div><h2>'+title+'</h2><p>'+(lucky?'Lượt này được miễn. Tên bạn sẽ quay lại sau một lượt nghỉ.':r.safe?'Toàn bộ vé tên của bạn đã được đưa ra khỏi vòng quay.':'Bạn nghỉ một lượt rồi trở lại. Cùng xem lại các ý chưa nhớ nhé.')+'</p>'+
 (!lucky?'<div class="result-stats"><div class="stat-card"><strong>'+r.correct+'/'+r.total+'</strong><span>Câu trả lời đúng</span></div><div class="stat-card"><strong>'+(r.delta>=0?'+':'')+r.delta+'</strong><span>Điểm lượt này</span></div><div class="stat-card"><strong>'+p?.score+'</strong><span>Tổng điểm game</span></div></div>':'')+
 (!r.safe&&p?.weight>1?'<p><span class="pill purple">Tên bạn có '+p.weight+' VÉ · còn '+p.remaining+' lượt đủ điều kiện</span></p>':'')+
 (r.repairNeeded?'<div class="task-box"><strong>Viết đúng 30 lần</strong><p class="small">Chọn một từ khóa đã sửa đúng; tối đa 2 phút. Nhiệm vụ được giữ trong mục Sửa lỗi khi chuyển lượt.</p>'+(r.repairDone?'<span class="pill green">'+icon('check')+' Đã xử lý · +'+(r.repairAwarded||0)+' điểm</span>':button('repair-done',icon('check')+' Xác nhận hoàn thành (+1 điểm)','outline-button'))+'</div>':'')+
 button('next-turn','Lượt tiếp theo','primary-button wide')+'</div>';
}

function tryTVFullscreen(){
 if(autoFullscreenTried||QA_MODE||!state.settings.tv)return;
 autoFullscreenTried=true;
 if(document.fullscreenElement||!document.fullscreenEnabled||!document.documentElement.requestFullscreen)return;
 try{document.documentElement.requestFullscreen().catch(function(){});}catch{}
}
async function spin(){
 if(storageConflict){openModal({name:'storage-conflict'});return;}
 if(session().rulesVersion===3){try{await v3.spin();}catch(error){toast(error.message||'Chưa thể quay lượt này.');}return;}
 if(spinning||modal)return;
 const s=session();
 if(!['idle','namesDone'].includes(s.phase)||!questions().length)return;
 const names=s.phase==='idle';
 if(names&&s.players.every(function(p){return p.safe;}))return;
 if(s.pendingDraw){if(!save())return;completePendingDraw(s);save();render();return;}
 if(names){snapshotTurn();const normalized=normalizeWeightsForPool(s.players);if(normalized.some(function(p,i){return p.weight!==s.players[i].weight;}))toast('Còn dưới 10 bạn đủ điều kiện: hệ số ×8 đã hạ xuống ×2.');s.players=normalized;}
 const frozen=names?nameEntries():questionEntries();
 if(!frozen.length){toast('Chưa có mục phù hợp để quay.');return;}
 const picked=pickWeighted(frozen,random);
 if(!picked)return;
 const displayed=names?projectNameEntries(frozen,{diameter:Number($('.wheel-wrap')?.dataset.diameter)||540}):visibleQuestionEntries(frozen);
 const winningIndex=projectedIndex(displayed,picked.id);
 if(winningIndex<0)throw new Error('Không tìm thấy ô hiển thị cho kết quả đã chọn.');
 const queue=!names&&picked.kind==='question'?buildQueue(picked.id):[];
 const targets=s.players.filter(function(p){return p.safe&&p.revived<1;});
 s.pendingDraw={id:uid(),kind:names?'names':'questions',entry:copy(picked),frozenEntries:copy(frozen),displayEntries:copy(displayed),eligibleIds:names?[...new Set(frozen.map(function(x){return x.playerId;}))]:[],queueIds:queue.map(function(q){return q.id;}),queue:copy(queue),reviveId:picked.id==='revive'&&targets.length?targets[Math.floor(random()*targets.length)].id:null};
 if(!save()){toast('Chưa lưu được kết quả quay. Hãy tải bản sao và kiểm tra bộ nhớ trình duyệt trước khi chơi.');return;}
 spinning=true;
 entries=displayed;
 const canvas=$('#wheel-canvas');
 drawWheel(canvas,displayed,angle);
 $('#stage').dataset.spinning='true';
 document.querySelectorAll('[data-action="spin"]').forEach(function(b){b.disabled=true;});
 const spinButton=$('.spin-controls [data-action="spin"]');if(spinButton)spinButton.innerHTML=icon('wheel')+'Đang quay…';
 const skipButton=$('[data-action="skip-effect"]');if(skipButton)skipButton.hidden=false;
 $('#class-select')?.setAttribute('disabled','');$('#subject-filter')?.setAttribute('disabled','');$('#type-filter')?.setAttribute('disabled','');
 try{
  tryTVFullscreen();
  angle=await animateWheel(canvas,displayed,winningIndex,angle,{motion:state.settings.motion,speed:state.settings.spinSpeed,sound:function(){return state.settings.sound;},onPhase:function(phase,detail){
   const stage=$('#stage');if(stage)stage.dataset.motionPhase=phase;
   const mascot=$('#stage .mascot');if(mascot){const status=['press','charge','accelerate'].includes(phase)?'activate':phase==='reveal'?'celebrate':'suspense';mascot.dataset.state=status;mascot.src=mascotSource(status);}
   if(detail?.revealDuration!==undefined)revealDuration=detail.revealDuration;
  }});
  completePendingDraw(s);
  if(s.phase==='event'&&!document.hidden)playCue('event',function(){return state.settings.sound;});
  save();
 }catch(error){completePendingDraw(s);save();toast('Đã giữ kết quả quay; hiệu ứng hiển thị được bỏ qua.');console.error(error);}
 finally{spinning=false;render();requestAnimationFrame(function(){$('[data-action="ack-name"], [data-action="ack-pack"], [data-action="continue-event"]')?.focus({preventScroll:true});});}
}
function completePendingDraw(s){
 if(s.rulesVersion===3){v3.recover();return;}
 const d=s.pendingDraw;if(!d)return;const picked=d.entry;
 if(d.kind==='names'){
  s.players=advanceDraw(s.players,d.eligibleIds);s.selectedId=picked.playerId;s.phase='nameReveal';s.multiplier=1;s.waiveWrongPenalty=false;s.repair=false;s.event=null;s.eventMessage='';s.grades=[];s.queue=[];s.questionIndex=0;s.choiceId=null;s.showAnswer=false;
 }else if(picked.kind==='event'){
  s.event=copy(EVENTS.find(function(e){return e.id===picked.id;}));s.phase='event';
  if(picked.id==='revive'){
   const target=s.players.find(function(p){return p.id===d.reviveId&&p.safe&&p.revived<1;});
   if(target){target.safe=false;target.weight=1;target.remaining=0;target.cooldown=0;target.revived++;s.revivalCount++;s.eventMessage=target.name+' trở lại với 1 vé tên. Điểm được giữ nguyên.';}
  }
 }else{
  s.queue=d.queue?.length?copy(d.queue):d.queueIds.map(function(id){return copy(getDeck().questions.find(function(q){return q.id===id;}));});s.grades=[];s.questionIndex=0;s.phase='packReveal';s.showAnswer=false;
 }
 s.lastDraw={id:d.id,kind:d.kind,entry:copy(picked),poolSize:d.frozenEntries?.length||d.eligibleIds.length};
 s.pendingDraw=null;
}
function buildQueue(firstId){
 const s=session(),pool=questions().map(copy);
 const first=pool.find(function(q){return q.id===firstId;})||pool[Math.floor(random()*pool.length)];
 if(!first)return [];
 const rest=pool.filter(function(q){return q.id!==first.id;});
 const queue=[first];while(queue.length<state.settings.packSize&&rest.length){queue.push(rest.splice(Math.floor(random()*rest.length),1)[0]);}
 return queue;
}
function startQuestions(firstId){
 const s=session();s.queue=buildQueue(firstId);s.grades=[];s.questionIndex=0;s.phase='packReveal';s.showAnswer=false;
}
function continueEvent(){
 const s=session(),ev=s.event,p=player();
 if(s.phase!=='event'||!ev)return;
 if(ev.id==='lucky'){p.cooldown=1;s.result={lucky:true};s.phase='result';addLog('May mắn · miễn lượt');}
 else{
  if(ev.multiplier){s.waiveWrongPenalty=true;if(ev.id==='oct')s.octUsed=true;if(p.shield){p.shield=false;toast('Lá chắn đã hóa giải nhân tên; vẫn được miễn trừ điểm sai.');}else{s.multiplier=ev.multiplier;}}
  if(ev.id==='shield')p.shield=true;
  if(ev.id==='repair'){s.repair=true;s.waiveWrongPenalty=true;}
  const id=ev.id==='choose'?(s.choiceId||questions()[0]?.id):null;startQuestions(id);
 }
 save();render();
}
function grade(value){
 const s=session();if(s.phase!=='question'||Date.now()-gradeAt<400)return;gradeAt=Date.now();
 s.grades.push(value);s.questionIndex++;s.showAnswer=false;
 if(s.questionIndex>=s.queue.length){
  const correct=s.grades.reduce(function(a,b){return a+b;},0),total=s.queue.length;
  const r=settleTurn(s.players,s.selectedId,{correct,total,questionIds:s.queue.map(function(q){return q.id;}),correctQuestionIds:s.queue.filter(function(q,i){return s.grades[i]===1;}).map(function(q){return q.id;}),waiveWrongPenalty:!!s.waiveWrongPenalty,multiplier:s.multiplier||1,repair:!!s.repair});
  s.players=r.players;s.result={correct,total,safe:r.safe,delta:r.delta,repairNeeded:s.repair&&correct<total,repairDone:false};
  if(s.result.repairNeeded){s.tasks||=[];const task={id:uid(),playerId:s.selectedId,title:'Viết đúng 30 lần',questionIds:s.queue.filter(function(q,i){return !s.grades[i];}).map(function(q){return q.id;}),status:'pending',createdRound:s.round,awarded:0};s.tasks.push(task);s.result.taskId=task.id;}
  s.phase='result';addLog(correct+'/'+total+' câu đúng · '+(r.safe?'An toàn':'Tiếp tục ôn'));
  if(r.safe)playCue('safe',function(){return state.settings.sound;});
 }
 save();render();if(s.phase==='result'&&s.result.safe)confetti();
}
function addLog(text){const s=session();s.log.unshift({round:s.round,name:player()?.name||'',text,time:new Date().toISOString()});s.log=s.log.slice(0,100);}
function finishTask(id,status){
 if(spinning)return;
 const s=session(),task=(s.tasks||[]).find(function(t){return t.id===id;});if(!task||task.status!=='pending')return;
 const p=s.players.find(function(x){return x.id===task.playerId;});if(!p)return;
 task.status=status;task.completedAt=new Date().toISOString();task.awarded=status==='done'?1:0;p.score+=task.awarded;
 if(s.result?.taskId===id){s.result.repairDone=true;s.result.repairAwarded=task.awarded;s.result.delta+=task.awarded;}
 s.log.unshift({round:s.round,name:p.name,text:status==='done'?'Hoàn thành sửa lỗi · +1 điểm':'Giáo viên miễn nhiệm vụ sửa lỗi · 0 điểm',time:new Date().toISOString()});
 s.log=s.log.slice(0,100);
 save();render();if(modal?.name==='tasks')renderModal();
}
function tasksBody(){
 if(session().rulesVersion===3)return v3.tasksBody();
 const s=session();return !(s.tasks||[]).length?'<div class="empty-state">Chưa có nhiệm vụ sửa lỗi. Mỗi bạn nhận tối đa một nhiệm vụ trong một ván.</div>':'<div class="stack">'+s.tasks.map(function(t){const p=s.players.find(function(x){return x.id===t.playerId;});return '<div class="notice"><strong>'+esc(p?.name)+' · '+esc(t.title)+'</strong><p class="small">Từ lượt '+t.createdRound+'. Viết một từ khóa hoặc ý ngắn đã sửa đúng; tối đa 2 phút. Giáo viên có thể miễn nếu không phù hợp.</p><div class="row wrap">'+(t.status==='pending'?button('repair-done','Đã hoàn thành · +1 điểm','outline-button','data-id="'+esc(t.id)+'"')+button('waive-task','Miễn nhiệm vụ','text-button','data-id="'+esc(t.id)+'"'):'<span class="pill green">'+(t.status==='done'?'Đã hoàn thành · +1 điểm':'Đã miễn · 0 điểm')+'</span>')+'</div></div>';}).join('')+'</div>';
}
function confetti(){if(state.settings.motion!=='full')return;const stage=$('#stage');for(let i=0;i<20;i++){const el=document.createElement('i');el.className='confetti';el.style.left=(random()*100)+'%';el.style.background=['#FBBF24','#39DCC5','#8B5CF6','#FF4D6D'][i%4];el.style.animationDelay=(random()*.18)+'s';stage.append(el);setTimeout(function(){el.remove();},2000);}}

function modalShell(title,subtitle,body,footer='',size=''){
 return '<div class="overlay" data-action="overlay"><section class="modal '+size+'" role="dialog" aria-modal="true" aria-label="'+esc(title)+'"><header class="modal-header"><div><h2>'+esc(title)+'</h2><p>'+esc(subtitle)+'</p></div>'+button('close',icon('close'),'icon-button','aria-label="Đóng"')+'</header><div class="modal-body">'+body+'</div>'+(footer?'<footer class="modal-footer">'+footer+'</footer>':'')+'</section></div>';
}
function questionGrid(qs,action,selectedId=null){
 return '<div class="question-grid">'+groupQuestions(qs).map(function(group){return '<section class="question-group"><h3 class="question-group-heading">'+esc(group.label)+'</h3><div class="question-number-grid">'+group.questions.map(function(q){
  const selected=selectedId!==null?' aria-pressed="'+(q.id===selectedId)+'"':'';
  return button(action,'<strong>'+esc(questionNumber(q,true))+'</strong>'+(q.needsReview?'<span class="number-status">Kiểm tra</span>':q.enabled===false?'<span class="number-status">Tắt</span>':''),'question-number-button '+(q.needsReview?'needs-review ':'')+(q.enabled===false?'disabled-question':''),'data-id="'+esc(q.id)+'" data-enabled="'+(q.enabled!==false)+'"'+selected+' title="'+esc(qlabel(q)+' · '+questionMeta(q)+' · '+q.prompt)+'" aria-label="'+esc(qlabel(q)+' · '+questionMeta(q)+(q.needsReview?' · Cần kiểm tra':''))+'"');
 }).join('')+'</div></section>';}).join('')+'</div>';
}
function readonlyClassModal(){
 const s=session();
 const body='<div class="notice">Lượt đang chơi được giữ nguyên. Bạn có thể đối chiếu tên; sửa lớp sau khi kết thúc lượt.</div><div class="roster-reference">'+s.players.map(function(p,i){return '<div class="student"><span class="avatar">'+String(i+1).padStart(2,'0')+'</span><span class="student-name">'+esc(p.name)+'</span><span class="pill '+(p.safe?'green':'')+'">'+(p.safe?'An toàn':p.cooldown?'Nghỉ':p.weight+' vé')+'</span><strong>'+p.score+'đ</strong></div>';}).join('')+'</div>';
 return modalShell('Danh sách '+getClass().name,'Họ tên đầy đủ; mã chỉ dùng thêm để phân biệt hai bạn trùng tên.',body,button('close','Quay lại lượt chơi','primary-button'),'wide');
}
function readonlyBankModal(){
 const qs=questions(),selected=qs.find(function(q){return q.id===modal.selectedId;})||qs[0];
 const body='<div class="notice">'+qs.length+' câu đang bật. Lượt đang chơi được giữ nguyên; bạn có thể xem nội dung và nguồn.</div>'+questionGrid(qs,'preview-live-question',selected?.id||null)+(selected?'<div class="question-preview"><h3>'+esc(qlabel(selected)+' · '+questionMeta(selected))+'</h3><p>'+esc(selected.prompt)+'</p>'+(selected.options?.length?'<div class="stack">'+selected.options.map(function(o){return '<div><strong>'+esc(o.label)+'.</strong> '+esc(o.text)+'</div>';}).join('')+'</div>':'')+(selected.statements?.length?'<div class="stack">'+selected.statements.map(function(x){return '<div><strong>'+esc(x.label)+').</strong> '+esc(x.text)+'</div>';}).join('')+'</div>':'')+'<p class="help">Trang '+selected.sourcePage+(selected.needsReview?' · Giáo viên cần kiểm tra':'')+'</p></div>':'');
 return modalShell(getDeck().title,'Số câu nguồn, môn và phần được giữ nguyên khi lọc.',body,button('close','Quay lại lượt chơi','primary-button'),'wide');
}
function filtersModal(){
 const filter=modal.filter,scopes=groupQuestions(filteredQuestions({...filter,section:'all'}));
 const info=templateInventory(getDeck(),filter),reference=state.decks.find(d=>d.id===REFERENCE_DECK_ID),queued=locked();
 let body=(queued?'<div class="notice amber"><strong>Sẽ áp dụng từ lượt kế tiếp</strong><p>Phạm vi, học sinh và gói đã chốt của lượt hiện tại giữ nguyên, kể cả bạn thứ hai trong sinh đôi.</p></div>':'<p class="v4-filter-explanation">“Đa dạng toàn đề” mở các môn, dạng và phần. Những câu giáo viên đã tắt riêng vẫn giữ nguyên.</p>')+inventoryHtmlV5(getDeck(),filter)+
 '<div class="settings-grid"><div class="form-row"><label class="field-label" for="modal-subject">Môn học</label><select id="modal-subject" class="select">'+selectOptions([['all','Cả hai môn'],...Object.entries(SUBJECT_LABELS)],filter.subject)+'</select></div><div class="form-row"><label class="field-label" for="modal-type">Dạng câu</label><select id="modal-type" class="select">'+selectOptions([['all','Mọi dạng câu'],...Object.entries(TYPE_LABELS)],filter.type)+'</select></div></div><div class="form-row"><label class="field-label" for="modal-section">Phần câu hỏi</label><select id="modal-section" class="select">'+selectOptions([['all','Toàn bộ phần phù hợp'],...scopes.map(group=>[group.key,group.label+' · '+group.questions.length+' câu'])],filter.section||'all')+'</select></div><div class="v4-filter-actions">'+button('all-questions','Đa dạng toàn đề','primary-button')+button('v5-templates','Mẫu gói ngẫu nhiên','outline-button')+button('wheel-slots','Tổ hợp cố định V4','text-button',queued?'disabled':'')+'</div>';
 if(info.total<42&&reference&&getDeck().id!==reference.id)body+='<div class="v4-reference-choice"><h3>Bộ hiện tại lưu '+info.total+' câu nguồn</h3><p>Bộ tham chiếu gồm 30 TN · 4 TÍNH · 1 ĐS · 7 TL, dùng cùng đề cương giấy. Phiếu máy tính giữ nguồn riêng, không thay số của bộ này.</p>'+button('use-reference-numbers','Dùng bộ số đề cương 42 câu','outline-button',queued?'disabled':'')+'</div>';
 return modalShell('Phạm vi câu hỏi và mẫu gói',getDeck().title,body,button('close','Đóng')+button('save-filters',queued?'Lưu cho lượt kế tiếp':'Áp dụng bộ lọc','primary-button'),'wide');
}

function wheelMapModal(){
 if(session().rulesVersion===3)return modalShell('Từng ô và xác suất thực','Câu hỏi, thẻ và số vé được đối chiếu với vòng đang dùng.',v3.wheelMapBody(),button('close','Đã rõ','primary-button'),'wide');
 const s=session(),names=s.pendingDraw?s.pendingDraw.kind==='names':s.phase==='idle';
 const leaves=s.pendingDraw?.frozenEntries||(names?nameEntries():questionEntries());
 const shown=s.pendingDraw?.displayEntries||(names?projectNameEntries(leaves,{diameter:Number($('.wheel-wrap')?.dataset.diameter)||540}):visibleQuestionEntries(leaves));
 const total=leaves.reduce(function(sum,e){return sum+e.weight;},0)||1;
 let body='<p class="help">'+(names?'Mã hoặc tên ngắn trên vòng đối chiếu với họ tên đầy đủ dưới đây. Diện tích mỗi vùng đúng bằng tổng số vé.':'Vòng có thể gộp câu theo môn và phần hoặc gộp các thẻ biến cố. Mỗi câu, mỗi thẻ chỉ thuộc một vùng; kết quả được chọn trực tiếp từ các mục đủ điều kiện.')+'</p><div class="wheel-legend">';
 body+=shown.map(function(entry){
  const ids=entry.memberIds||[entry.id],members=leaves.filter(function(leaf){return ids.includes(leaf.id);});
  const percentage=(entry.weight/total*100).toLocaleString('vi-VN',{maximumFractionDigits:2});
  if(names)return '<div class="legend-entry '+(ids.length>1?'question-legend':'')+'"><span class="avatar">'+esc(entry.code||entry.compactLabel)+'</span><strong>'+esc(entry.fullLabel||entry.label)+'</strong><span class="pill purple">'+entry.weight+' VÉ</span><span>'+percentage+'%</span>'+(ids.length>1?'<p>'+members.map(function(member){return esc('HS '+member.code+' · '+member.fullLabel+' · '+member.weight+' vé');}).join('<br>')+'</p>':'')+'</div>';
  return '<div class="legend-entry question-legend"><strong>'+esc(entry.fullLabel||entry.label)+'</strong><span class="pill">'+percentage+'%</span><p>'+members.map(function(member){const q=getDeck().questions.find(function(x){return x.id===member.id;});return esc(q?qlabel(q)+' · '+questionMeta(q):member.label);}).join('<br>')+'</p></div>';
 }).join('')+'</div>';
 return modalShell(names?'Tên và số vé trên vòng':'Các câu và thẻ trên vòng','Danh sách khớp tập đủ điều kiện của vòng đang hiển thị.',body,button('close','Đã rõ','primary-button'),'wide');
}
function openClasses(id){if(locked()){openModal({name:'classes-readonly'});return;}const classId=id===null?null:(id||getClass().id),c=state.classes.find(x=>x.id===classId);openModal({name:'classes',classId,column:null,matches:{},rowEdits:{},sourceText:c?.students.filter(s=>!s.archived).map(s=>s.name).join('\n')||'',sourceIds:c?.students.filter(s=>!s.archived).map(s=>s.id)||[]});}
function classModal(){
 const c=state.classes.find(function(x){return x.id===modal.classId;});
 const list=state.classes.map(function(x){const selected=x.id===state.selectedClassId;return '<div class="v65-class-item"><button class="class-card '+(x.id===modal.classId?'active':'')+'" data-action="edit-class" data-id="'+esc(x.id)+'" aria-label="Chỉnh sửa danh sách '+esc(x.name)+'"><span class="avatar">'+icon('users')+'</span><span><strong>'+esc(x.name)+'</strong><small>'+x.students.filter(s=>!s.archived).length+' học sinh'+(selected?' · Đang chơi':'')+'</small></span></button>'+(selected?'<span class="v65-current-class">Đang chơi lớp này</span>':button('select-class','▶ Chơi lớp này','v65-class-play','data-id="'+esc(x.id)+'"'))+'</div>';}).join('');
 const body='<div class="class-layout"><aside class="class-sidebar"><div class="class-cards">'+list+button('new-class',icon('plus')+' Lớp mới','outline-button')+'</div><p class="help">Có '+state.classes.length+' lớp · chọn <strong>Chơi lớp này</strong> để chuyển lớp mà không phải lưu lại danh sách. Điểm, vòng quay và sổ KTTX của từng lớp được giữ riêng. Dữ liệu nằm trên trình duyệt này; hãy tải bản sao khi đổi máy.</p></aside><div>'+
 '<div class="form-row"><label class="field-label" for="class-name">Tên lớp</label><input class="input" id="class-name" maxlength="60" placeholder="Ví dụ: Lớp 7A" value="'+esc(c?.name||'')+'"></div>'+
 '<div class="form-row"><label class="field-label" for="class-names">Dán hai cột: Họ và tên đệm + Tên</label><textarea class="paste-text" id="class-names" placeholder="Họ và tên đệm&#9;Tên&#10;Nguyễn Thị Minh&#9;Anh&#10;Trần Hoàng&#9;Gia Hân">'+esc(modal.sourceText||'')+'</textarea><p class="help">Mỗi hàng là một học sinh. Có thể dán nguyên bảng Word/Excel, có hoặc không có tiêu đề và STT. Tên trùng giữ thành hai học sinh riêng.</p></div><div id="roster-preview"></div>'+
 (c?'<p class="help">Sửa tên giữ nguyên mã học sinh, điểm, thẻ và lịch sử. Người bỏ khỏi danh sách được ngừng tham gia, vẫn giữ hồ sơ của ván này.</p><details class="attendance-panel"><summary>Điểm danh · bỏ chọn người vắng</summary><div class="attendance-grid">'+c.students.filter(student=>!student.archived).map(student=>{const present=modal.presence?.[student.id]??!state.sessions[c.id]?.players.find(p=>p.id===student.id)?.absent;return '<label><input class="attendance-toggle" type="checkbox" data-id="'+esc(student.id)+'" '+(present?'checked':'')+'><span>'+esc(student.name)+'</span></label>';}).join('')+'</div></details>':'')+'</div></div>';
 return modalShell(c?'Danh sách lớp':'Thêm lớp mới','Dán một lần, dùng lại trong những buổi học sau.',body,(c?button('delete-class',icon('trash'),'icon-button danger','aria-label="Xóa lớp"'):'')+'<span class="muted">'+icon('save')+' Lưu trên thiết bị này</span>'+button('close','Để sau')+button('save-class',icon('check')+' Lưu và chọn lớp','primary-button'),'wide');
}
function updateRosterPreview(){
 const text=$('#class-names')?.value||'';
 const parsed=parseRoster(text,{column:modal.column});
 modal.rowEdits||={};modal.matches||={};
 for(const [index,name] of Object.entries(modal.rowEdits)){if(parsed.names[Number(index)]!==undefined&&name.trim()){parsed.names[Number(index)]=name.trim().normalize('NFC');const row=parsed.rows?.find(r=>r.index===Number(index));if(row){row.name=parsed.names[Number(index)];row.incomplete=false;row.issues=[];row.corrected=true;}}}
 modal.roster=parsed;
 const c=state.classes.find(x=>x.id===modal.classId),sameSource=text===modal.sourceText;
 const reconciliation=matchRoster(parsed.names,c?.students||[],{sourceIds:sameSource?modal.sourceIds:null,overrides:modal.matches});modal.reconciliation=reconciliation;
 const incomplete=(parsed.rows||[]).filter(row=>row.incomplete||row.name.length>200);
 let html='<div class="row between"><strong>'+parsed.names.length+' hàng → '+parsed.names.length+' học sinh</strong><span class="pill '+(incomplete.length?'amber':'green')+'">'+(incomplete.length?incomplete.length+' hàng cần sửa':'Đã ghép theo hàng')+'</span></div>';
 if(parsed.columns?.length>1){const options=[['auto','Tự nhận diện hai cột tên']];for(let i=0;i<parsed.columns.length-1;i++)options.push([[i,i+1].join(','),'Ghép cột '+(i+1)+' + '+(i+2)]);options.push(...parsed.columns.map(x=>[String(x.index),'Chỉ '+x.label+' · '+x.sample]));html+='<div class="form-row" style="margin-top:12px"><label class="field-label" for="roster-column">Bố cục bảng vừa dán</label><select id="roster-column" class="select">'+selectOptions(options,modal.column===null?'auto':String(modal.column))+'</select><p class="help">'+(Array.isArray(parsed.selectedColumn)?'Đang ghép cột '+parsed.selectedColumn.map(i=>i+1).join(' + '):'Đang đọc cột '+(Number(parsed.selectedColumn||0)+1))+'. Không lấy ô của hàng kế để lấp ô trống.</p></div>';}
 if(parsed.warnings.length)html+='<p class="help">'+esc(parsed.warnings.join(' '))+'</p>';
 html+='<div class="roster-preview-scroll"><table class="roster-preview-table"><thead><tr><th>Dòng</th><th>Họ và đệm / Tên</th><th>Họ tên đầy đủ · sửa được</th><th>Giữ mã học sinh</th><th>Kiểm tra</th></tr></thead><tbody>'+reconciliation.rows.slice(0,100).map(function(row,i){const source=parsed.rows?.find(r=>r.index===i),bad=source?.incomplete||row.name.length>200;return '<tr class="'+(bad||row.conflict||row.ambiguous?'needs-review':'')+'"><td>'+esc(source?.sourceRow||i+1)+'</td><td><span>'+esc(source?.family||source?.parts?.[0]||'')+'</span><small>'+esc(source?.given||source?.parts?.slice(1).join(' ')||'')+'</small></td><td><input class="input roster-name-edit" data-index="'+i+'" maxlength="200" value="'+esc(row.name)+'" aria-label="Họ tên hàng '+(i+1)+'"></td><td>'+(c?'<select class="select roster-match" data-index="'+i+'" aria-label="Đối chiếu học sinh hàng '+(i+1)+'">'+selectOptions([['?','Chọn mã hoặc xác nhận mới'],['','Học sinh mới'],...c.students.map((s,j)=>[s.id,'HS '+String(j+1).padStart(2,'0')+' · '+s.name+(s.archived?' (ngừng tham gia)':'')])],row.ambiguous?'?':row.id)+'</select>':'<span>Mã mới '+String(i+1).padStart(2,'0')+'</span>')+'</td><td>'+esc(bad?'Thiếu ô — sửa họ tên':row.conflict?'Mã đã chọn ở hàng khác':row.ambiguous?'Tên trùng — chọn mã hoặc xác nhận mới':source?.corrected?'Đã sửa và xác nhận':row.renamed?'Giữ mã · sửa tên':row.isNew?'Thêm mới':'Giữ điểm và thẻ')+'</td></tr>';}).join('')+'</tbody></table></div>';
 if(c)html+='<div class="notice '+(reconciliation.removed.length?'amber':'green')+'">Giữ '+reconciliation.kept.length+' · Thêm '+reconciliation.added.length+' · Ngừng tham gia '+reconciliation.removed.length+(reconciliation.removed.length?'<p>'+esc(reconciliation.removed.map(s=>s.name).join(', '))+'</p>':'')+'<p class="small">Thêm/ngừng tham gia sẽ đóng lịch sử hoàn tác cũ để không khôi phục một danh sách lỗi. Điểm, nhật ký và nhiệm vụ vẫn giữ.</p></div>';
 $('#roster-preview').innerHTML=html;
}
function saveClass(){
 if(!requireIdle())return;
 updateRosterPreview();const name=$('#class-name').value.trim(),names=modal.roster.names;
 if(!name){toast('Đặt tên cho lớp trước khi lưu.');$('#class-name').focus();return;}
 if(state.classes.some(c=>c.id!==modal.classId&&fold(c.name)===fold(name))){toast('Tên lớp đã tồn tại. Đặt tên khác để tránh nhầm dữ liệu giữa các lớp.');return;}
 if(!names.length){toast('Hãy dán ít nhất một tên học sinh.');$('#class-names').focus();return;}
 if(names.length>100){toast('Một lớp hỗ trợ tối đa 100 học sinh.');return;}
 if((modal.roster.rows||[]).some(row=>row.incomplete||row.name.length>200)){toast('Hãy sửa các hàng thiếu ô hoặc tên quá dài trong bản xem trước.');return;}
 if(modal.reconciliation.hasConflicts){toast('Hãy đối chiếu rõ các tên trùng; mỗi mã học sinh chỉ được dùng một lần.');return;}
 const existing=state.classes.find(function(c){return c.id===modal.classId;});
 if(!existing&&state.classes.length>=100){toast('Đã đạt tối đa 100 lớp trong một bản dữ liệu.');return;}
 if(existing&&!canEditClassRoster(state,existing.id)){toast('Lớp này đang có lượt dang dở. Hãy vào lớp đó hoàn tất lượt trước khi sửa danh sách.');return;}
 const id=existing?.id||uid();
 const students=modal.reconciliation.rows.map(row=>({id:row.id||uid(),name:row.name,archived:false}));
 const retained=new Set(students.map(s=>s.id));
 for(const old of existing?.students||[])if(!retained.has(old.id))students.push({...old,archived:true});
 if(students.length>100){toast('Tổng số mã học sinh đang lưu vượt 100. Hãy đối chiếu các hàng với mã cũ hoặc tạo lớp mới để giữ hồ sơ hiện tại.');return;}
 const c={id,name,students,isDemo:false};
 const ok=applyClassChange(state,()=>{
  if(existing)state.classes[state.classes.indexOf(existing)]=c;else state.classes.push(c);
  state.selectedClassId=id;
  if(existing&&state.sessions[id]){const s=state.sessions[id],beforeIds=new Set(s.players.map(p=>p.id));s.players=students.map(student=>{const old=s.players.find(p=>p.id===student.id);return old?{...old,name:student.name,archived:student.archived,absent:student.archived?true:modal.presence?.[student.id]!==undefined?!modal.presence[student.id]:old.archived?false:old.absent}:s.rulesVersion===3?createV3Session([student],s.settings).players[0]:{...makePlayers([student.name])[0],id:student.id,archived:false,absent:false};});if(modal.reconciliation.removed.length||students.some(student=>!beforeIds.has(student.id)))s.history=[];else for(const snapshot of s.history||[])for(const p of (snapshot.snapshot||snapshot).players||[]){p.name=students.find(student=>student.id===p.id)?.name||p.name;p.absent=s.players.find(current=>current.id===p.id)?.absent??p.absent;}}
  else state.sessions[id]=newSession(c.students);
 },save);
 if(!ok){toast('Chưa lưu được lớp. Danh sách và điểm cũ vẫn được giữ nguyên.');return;}
 closeModal();render();toast('Đã lưu '+name+' · '+names.length+' học sinh.');
}

function openBank(){if(locked()){openModal({name:'bank-readonly'});return;}openModal({name:'bank',draft:copy(getDeck()||{id:uid(),title:'Đề cương mới',questions:[],warnings:[]}),search:'',type:'all',subject:'all',limit:60});}
function bankModal(){
 const d=modal.draft,qs=d.questions||[],answerCount=qs.filter(function(q){return q.answerText?.trim();}).length,reviewCount=qs.filter(function(q){return q.needsReview;}).length;
 let body='';
 if(modal.importing)body='<div class="import-progress"><span class="spinner"></span><span id="import-status">'+esc(modal.progress||'Đang đọc tài liệu…')+'</span></div>';
 else body='<div class="upload-box" id="drop-zone"><div class="upload-icon">'+icon('upload')+'</div><h3>Thả đề cương vào đây</h3><p>PDF có văn bản, DOCX hoặc TXT · tối đa 20 MB. Tự tách câu, lựa chọn và ghép đáp án có trong file.</p><div class="upload-buttons">'+button('choose-file',icon('upload')+' Chọn tệp','primary-button')+button('paste-syllabus','Dán nội dung')+'</div><input class="hidden" type="file" id="syllabus-file" accept=".pdf,.docx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain"></div>';
 body+='<div class="row" style="margin-top:18px"><div class="grow"><label class="field-label" for="deck-name">Tên bộ câu hỏi</label><input id="deck-name" class="input" maxlength="140" value="'+esc(d.title)+'"></div><div style="width:220px;max-width:45%"><label class="field-label" for="saved-decks">Bộ đã lưu</label><select id="saved-decks" class="select">'+selectOptions(state.decks.map(function(x){return[x.id,x.title];}),d.id)+'</select></div></div>';
 body+='<div class="bank-summary"><div class="bank-stat"><strong>'+qs.length+'</strong><span>Câu đã nhận diện</span></div><div class="bank-stat"><strong>'+answerCount+'</strong><span>Có đáp án từ file</span></div><div class="bank-stat"><strong>'+qs.filter(function(q){return q.subject==='history';}).length+' / '+qs.filter(function(q){return q.subject==='geography';}).length+'</strong><span>Lịch sử / Địa lí</span></div><div class="bank-stat"><strong>'+reviewCount+'</strong><span>Mục cần kiểm tra</span></div></div>';
 body+='<div id="v4-bank-inventory">'+inventoryHtmlV5(d,ALL_FILTERS)+'</div><div class="v4-bank-actions"><div><strong>'+d.taskTemplates.length+' mẫu gói · ngẫu nhiên hoặc đúng số</strong><p class="help">6 TN bốc sáu câu khác nhau; TL 01 + 02 + 03 giao đúng ba số đã ghi.</p></div>'+button('v5-templates',icon('wheel')+' Chỉnh mẫu gói','primary-button',modal.importing?'disabled':'')+'</div><div class="v5-worksheet-import"><div><strong>Phiếu rèn máy tính và đọc tư liệu</strong><p>14 câu nguồn: C01–10, C12–15 · 10 bài tính · 4 Đúng–Sai · 26 mục trả lời. Không có Câu 11.</p></div>'+button('v5-add-worksheet',icon('plus')+' Thêm phiếu máy tính','outline-button',modal.importing?'disabled':'')+'</div>'+(modal.worksheetMessage?'<div class="notice green">'+esc(modal.worksheetMessage)+'</div>':'');
 if(d.isReference||d.mode==='reference-only')body+='<div class="notice green"><strong>Bộ 42 số câu · dùng cùng đề cương giấy</strong><p>30 trắc nghiệm · 4 tính toán · 1 Đúng/Sai (4 ý) · 7 tự luận. Bộ này chỉ có số nguồn, môn, phần và trang. Tải đúng tài liệu để ghép thêm nội dung vào các mã hiện có.</p></div>';
 if(modal.mergePreview){const preview=modal.mergePreview;body+='<div class="notice '+(preview.canMerge?'green':'amber')+'"><strong>Đối chiếu với bộ số đang dùng: '+preview.matchedCount+'/'+preview.total+' câu khớp</strong><p>'+esc(preview.reason)+'</p><p>Thiếu '+preview.missing.length+' · Ngoài cấu trúc '+preview.unexpected.length+' · Trùng '+preview.duplicates.length+'</p>'+(preview.canMerge?'<label class="check-row"><input type="checkbox" id="confirm-reference-document"> Tôi đã đối chiếu và xác nhận đây là đúng đề cương của bộ số này.</label>'+button('merge-reference','Ghép nội dung · giữ nguyên mã câu','outline-button'):'')+'</div>';}
 if(modal.error)body+='<div class="notice amber" style="margin-top:15px">'+esc(modal.error)+'</div>';
 if(reviewCount)body+='<div class="notice amber" style="margin-top:14px">'+reviewCount+' câu có nội dung hoặc môn học cần kiểm tra. Bấm biểu tượng sửa để xem ghi chú và xác nhận.</div>';
 if(d.warnings?.length>1)body+='<p class="help">'+esc(d.warnings.slice(1).join(' '))+'</p>';
 body+='<div class="bank-toolbar"><input id="bank-search" class="input" placeholder="Tìm câu hỏi, từ khóa…" value="'+esc(modal.search||'')+'" aria-label="Tìm câu hỏi"><select id="bank-subject" class="select" aria-label="Lọc môn trong bộ câu hỏi">'+selectOptions([['all','Cả hai môn'],...Object.entries(SUBJECT_LABELS)],modal.subject||'all')+'</select><select id="bank-type" class="select" aria-label="Lọc dạng câu trong bộ câu hỏi">'+selectOptions([['all','Mọi dạng câu'],...Object.entries(TYPE_LABELS)],modal.type||'all')+'</select></div>'+
 '<div class="row between" style="margin-bottom:13px"><span id="bank-selected-count" class="small muted">'+qs.filter(function(q){return q.enabled!==false;}).length+' câu được chọn</span><div class="row">'+button('add-question',icon('plus')+' Thêm câu','text-button')+button('select-all-questions','Bật tất cả câu','text-button')+'</div></div><div id="bank-list">'+bankList()+'</div>';
 const source=(d.filename?'<span class="muted">'+esc(d.filename)+'</span>':'<span class="muted">Nội dung có thể chỉnh sửa trước khi lưu.</span>');
 return modalShell('Đề cương của lớp','Nhận diện cấu trúc, giữ nguyên nội dung và đáp án trong tài liệu.',body,source+button('close','Đóng')+button('save-bank',icon('check')+' Lưu và dùng bộ câu hỏi','primary-button',modal.importing?'disabled':''),'wide');
}
function bankList(){
 const all=modal.draft.questions||[];
 const rows=all.filter(function(q){return (!modal.search||fold(q.prompt+' '+qlabel(q)).includes(fold(modal.search)))&&(modal.type==='all'||q.type===modal.type)&&(modal.subject==='all'||q.subject===modal.subject);});
 if(!rows.length)return '<div class="empty-state">Chưa có câu hỏi phù hợp. Tải đề cương hoặc thay bộ lọc để xem.</div>';
 return '<p class="help">Bấm số để xem trước và xác nhận nội dung. “Tắt” không tham gia vòng quay; “Kiểm tra” cần giáo viên đối chiếu.</p>'+questionGrid(rows,'edit-question')+'<div class="question-list">'+rows.slice(0,modal.limit||60).map(function(q){
  return '<div class="question-row"><input type="checkbox" class="q-enabled" data-id="'+esc(q.id)+'" '+(q.enabled!==false?'checked':'')+' aria-label="Chọn '+esc(qlabel(q)+' · '+questionMeta(q))+'"><div class="grow"><div class="row wrap"><span class="qtype">'+esc(qlabel(q))+'</span><span class="qtype">'+esc(questionMeta(q))+'</span>'+(q.needsReview?'<span class="pill amber">Cần kiểm tra</span>':'')+'</div><div class="qtext">'+esc(q.prompt||(q.referenceOnly?'Số tham chiếu · học sinh làm theo đề cương giấy. Chưa gắn nội dung/đáp án.':''))+'</div><div class="qmeta"><span>Trang '+q.sourcePage+(q.sourceEndPage>q.sourcePage?'–'+q.sourceEndPage:'')+'</span><span>'+(q.answerText?'Có đáp án':'Chấm thủ công')+'</span>'+(q.type==='tf'?'<span>'+(q.statementCount||q.statements.length)+' ý chung tư liệu</span>':'')+'</div></div>'+button('edit-question',icon('edit'),'icon-button','data-id="'+esc(q.id)+'" aria-label="Sửa '+esc(qlabel(q))+'"')+'</div>';
 }).join('')+'</div>'+(rows.length>(modal.limit||60)?'<div style="text-align:center;margin-top:15px">'+button('more-questions','Xem thêm câu hỏi')+'</div>':'');
}
function refreshBankList(){const list=$('#bank-list');if(list)list.innerHTML=bankList();}
function refreshBankCounts(){if(modal?.name!=='bank')return;const count=$('#bank-selected-count');if(count)count.textContent=modal.draft.questions.filter(q=>q.enabled!==false&&!q.disabled).length+' câu được chọn';const details=$('#v4-bank-inventory');if(details)details.innerHTML=inventoryHtmlV5(modal.draft,{subject:'all',type:'all',section:'all'});}

function openTemplates(){
 if(spinning){toast('Bỏ qua hiệu ứng hoặc chờ vòng dừng để chỉnh gói. Kết quả đang quay được giữ nguyên.');return;}
 const parent=modal?.name==='bank'?modal:null;
 if(parent)parent.draft.title=$('#deck-name')?.value||parent.draft.title;
 const draft=prepareDeck(copy(parent?.draft||getDeck()));
 if(draft.pendingTaskTemplates)draft.taskTemplates=copy(draft.pendingTaskTemplates);
 openModal({name:'v5-templates',parent,draft,filter:parent?{...ALL_FILTERS}:{...(state.settings.pendingFilters||{subject:state.settings.subject,type:state.settings.type,section:state.settings.section})},queued:locked(),templateMessage:''});
}
function templatesModal(){return modalShell('Thư viện tổ hợp V5.1',modal.draft.title,templateEditorBody(modal,modal.filter),button('v5-cancel-templates','Quay lại')+button('v5-save-templates',modal.parent?'Giữ mẫu trong bản nháp':modal.queued?'Lưu cho lượt kế tiếp':'Lưu mẫu gói','primary-button'),'wide');}
function saveTemplates(){
 if(modal?.name!=='v5-templates')return;
 const draft=modal.draft,parent=modal.parent;
 if(parent){parent.draft=draft;modal=parent;renderModal();toast('Đã giữ mẫu gói trong bản nháp. Bấm Lưu bộ câu hỏi để áp dụng.');return;}
 const target=state.decks.find(deck=>deck.id===draft.id);if(!target)throw new Error('Không tìm thấy bộ câu hỏi.');
 if(locked()){target.pendingTaskTemplates=copy(draft.taskTemplates);target.v51TemplatesPending=true;}
 else{target.taskTemplates=copy(draft.taskTemplates);target.v51TemplatesVersion=1;delete target.pendingTaskTemplates;delete target.v51TemplatesPending;}
 queueFilters(state.settings,modal.filter,locked());state.settings.taskMode='templates';
 const queued=locked(),ok=save();closeModal();render();if(ok)toast(queued?'Đã lưu mẫu và phạm vi cho lượt kế tiếp.':'Đã lưu mẫu gói; nguồn câu và xác suất được đối chiếu trước mỗi lượt.');
}
async function addWorksheet(){
 if(modal?.name!=='bank'||modal.importing)return;
 const target=modal;target.draft.title=$('#deck-name')?.value||target.draft.title;
 if(!worksheetAsset){const response=await fetch('assets/worksheet-calculator-v1.json?v=5.1.1');if(!response.ok)throw new Error('Chưa tải được phiếu máy tính; thử lại khi kết nối ổn định.');worksheetAsset=await response.json();}
 if(modal!==target)return;
 const merged=mergeWorksheet(target.draft,worksheetAsset);target.draft=merged.deck;
 target.worksheetMessage=merged.added?'Đã thêm '+merged.added+' nguồn từ phiếu, giữ số C01–10 và C12–15. Ý D của C15 được chấm tay. Bấm Lưu bộ câu hỏi để dùng.':'Phiếu đã có trong bộ này; không tạo bản trùng. Các chỉnh sửa và câu giáo viên tắt được giữ nguyên.';
 renderModal();
}
function openKttx(){
 if(spinning){toast('Bỏ qua hiệu ứng hoặc chờ vòng dừng để mở sổ KTTX.');return;}
 state.kttx=ensureAssessmentBook(state.kttx);
 const active=assessmentActive(state.kttx,getClass().id),first=state.kttx.assessments.find(a=>a.classId===getClass().id);
 openModal({name:'v5-kttx',assessmentId:active?.id||first?.id||'',tab:'records',status:'pending',studentId:'all',create:false});
}
function currentAssessmentRows(){return assessmentRows(state.kttx,{classId:getClass().id,assessmentId:modal?.name==='v5-kttx-review'?modal.parent.assessmentId:modal?.assessmentId});}
function kttxModal(){
 const classroom=getClass(),assessments=state.kttx.assessments.filter(a=>a.classId===classroom.id),active=assessmentActive(state.kttx,classroom.id),id=modal.assessmentId;
 const rows=id?assessmentRows(state.kttx,{classId:classroom.id,assessmentId:id}):[],summaries=id?classroom.students.map(student=>({...assessmentSummary(state.kttx,{classId:classroom.id,studentId:student.id,assessmentId:id}),studentId:student.id})):[];
 return modalShell('Sổ theo dõi KTTX · '+classroom.name,'Bài làm, tiêu chí và điểm chờ giáo viên duyệt.',assessmentLedgerBody({classroom,editor:modal,active,assessments,rows,summaries,locked:locked()}),button('backup','Tải bản sao dữ liệu')+button('close','Quay lại trò chơi','primary-button'),'wide');
}
function kttxReviewModal(){
 const row=currentAssessmentRows().find(entry=>entry.id===modal.entryId);
 if(!row)return modalShell('Bài làm không còn ở cột đang xem','Trở lại sổ để cập nhật danh sách.','',button('v5-kttx-back','Quay lại sổ'),'wide');
 const summary=assessmentSummary(state.kttx,{classId:getClass().id,studentId:row.studentId,assessmentId:row.assessmentId});
 const mutable=row.status!=='void'&&row.ready;
 const footer=button('v5-kttx-back','Quay lại')+'<span class="grow"></span>'+button('v5-kttx-reject','Hủy bản ghi','danger-button',!mutable||row.status==='rejected'?'disabled':'')+button('v5-kttx-revise','Sửa điểm → chờ duyệt','outline-button',!mutable?'disabled':'')+(row.status==='approved'||row.status==='rejected'?button('v5-kttx-reopen','Mở lại để duyệt','outline-button'):'')+button('v5-kttx-approve','Duyệt điểm này','primary-button',row.status!=='pending'||!row.ready?'disabled':'');
 return modalShell('Đối chiếu bài làm trước khi duyệt','Duyệt chỉ cập nhật sổ theo dõi trong web.',assessmentReviewBody(row,summary,state.kttx.audit.filter(item=>item.entryId===row.id)),footer,'wide');
}
function downloadCSV(){
 if(modal?.name!=='v5-kttx'||!modal.assessmentId)return;
 const csv=exportAssessmentCSV(state.kttx,{classId:getClass().id,assessmentId:modal.assessmentId,students:getClass().students});
 const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'})),a=document.createElement('a');a.href=url;a.download='KTTX-theo-doi-noi-bo-'+getClass().name.replace(/[^\p{L}\p{N}_-]+/gu,'-')+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),3000);toast('Đã xuất bảng theo dõi nội bộ. Giáo viên đối chiếu trước khi nhập sổ điểm của trường.');
}
function boundedNumber(selector,label,min=0,max=10){const raw=$(selector)?.value;if(raw===''||raw===undefined)throw new Error('Hãy nhập '+label.toLocaleLowerCase('vi-VN')+'.');const number=Number(raw);if(!Number.isFinite(number)||number<min||number>max)throw new Error(label+' phải từ '+min+' đến '+max+'.');return number;}
async function v5AdminAction(action,el){
 if(['v5-templates','v5-template-settings'].includes(action)){openTemplates();return true;}
 if(['v5-kttx','kttx'].includes(action)){openKttx();return true;}
 if(action==='v5-add-worksheet'){await addWorksheet();return true;}
 if(action==='v5-cancel-templates'){if(modal.parent){modal=modal.parent;renderModal();}else closeModal();return true;}
 if(action==='v5-save-templates'){saveTemplates();return true;}
 if(action==='v5-template-all'&&modal?.name==='v5-templates'){modal.filter={...ALL_FILTERS};modal.templateMessage='Đã mở mọi môn, dạng và phần trong bản nháp; các câu tắt riêng vẫn được giữ.';renderModal();return true;}
 if(action==='v51-template-expand'&&modal?.name==='v5-templates'){
  const expanded=appendExpandedTemplates(modal.draft.questions,modal.draft.taskTemplates);modal.draft.taskTemplates=expanded.templates;
  modal.templateMessage=expanded.added?'Đã bổ sung '+expanded.added+' tổ hợp, hiện có '+expanded.total+' mẫu. Giữ nguyên trọng số và các mẫu đã tắt. Bấm Lưu để áp dụng.':'Thư viện đã có đủ mẫu mở rộng; giữ nguyên các lựa chọn hiện tại.';
  if(expanded.limited)modal.templateMessage+=' Bộ này đã chạm giới hạn 250 mẫu; '+expanded.limited+' mẫu chưa thêm để giữ toàn bộ gói riêng của giáo viên.';
  renderModal();return true;
 }
 if(action==='v5-template-restore'&&modal?.name==='v5-templates'){modal.draft.taskTemplates=expandedTaskTemplates(modal.draft.questions,{report:false}).templates;modal.templateMessage='Đã khôi phục '+modal.draft.taskTemplates.length+' mẫu mở rộng trong bản nháp. Bấm Lưu để áp dụng.';renderModal();return true;}
 if(action==='v5-add-random-template'&&modal?.name==='v5-templates'){
  const parts=['mcq','essay','short','tf'].map(type=>({kind:'random',count:boundedNumber('#v5-random-'+type,'Số câu',0,10),filter:{type}})).filter(part=>part.count>0),total=parts.reduce((n,p)=>n+p.count,0);
  if(!parts.length||parts.some(p=>!Number.isInteger(p.count))||total>10)throw new Error('Mỗi gói cần từ 1 đến 10 câu, dùng số nguyên cho từng dạng.');
  const codes={mcq:'TN',essay:'TL',short:'TÍNH',tf:'ĐS'},label=parts.map(part=>part.count+' '+codes[part.filter.type]).join(' + ')+' ngẫu nhiên';
  if(modal.draft.taskTemplates.length>=250)throw new Error('Tối đa 250 mẫu gói.');
  modal.draft.taskTemplates.push({id:'custom-'+uid(),label,weight:2,enabled:true,components:parts});modal.templateMessage='Đã thêm '+label+' trong bản nháp.';renderModal();return true;
 }
 if(action==='v5-import-fixed-slots'&&modal?.name==='v5-templates'){
  let added=0;for(const slot of modal.draft.wheelSlots||[]){const id='custom-slot-'+slot.id;if(modal.draft.taskTemplates.some(t=>t.id===id))continue;if(modal.draft.taskTemplates.length>=250)throw new Error('Tối đa 250 mẫu gói.');modal.draft.taskTemplates.push({id,label:slot.label,weight:slot.weight||1,enabled:slot.enabled!==false,components:[{kind:'fixed',questionIds:copy(slot.questionIds)}]});added++;}
  modal.templateMessage='Đã thêm '+added+' tổ hợp cố định vào thư viện mẫu; không đổi các mẫu đã có.';renderModal();return true;
 }
 if(action==='v5-clarify-d'&&modal?.name==='edit'){
  const q=modal.question;if(!q.suggestedStatementD)return true;const originalD=q.statements.find(x=>String(x.label).toUpperCase()==='D');if(!originalD)return true;
  q.sourceOriginalStatementD??=originalD.text;q.sourceOriginalAnswerText??=q.answerText;q.sourceOriginalTeacherNotes??=q.teacherNotes||'';
  syncEditor();const statement=q.statements.find(x=>String(x.label).toUpperCase()==='D');if(!statement)return true;
  statement.text=q.suggestedStatementD;statement.answer=true;statement.teacherClarified=true;
  q.manualReviewStatements=(q.manualReviewStatements||[]).filter(x=>String(x).toUpperCase()!=='D');q.manualReviewStatementIds=(q.manualReviewStatementIds||[]).filter(x=>String(x).toUpperCase()!=='D');q.teacherClarifiedD=true;delete q.suggestedStatementD;
  const concernsD=text=>/^(?:ý|nhận định)\s+d(?:\s|:|[.)])/iu.test(String(text).trim());
  q.issues=(q.issues||[]).filter(issue=>!concernsD(issue));
  q.answerText=q.statements.map(x=>x.label+') '+(x.answer===null?'Chưa xác nhận':x.answer?'Đúng':'Sai')).join('\n')+'\nÝ D đã được giáo viên xác nhận theo nhận định có điều kiện.';
  const remainingNotes=String(q.teacherNotes||'').split('\n').filter(line=>line.trim()&&!concernsD(line));
  q.teacherNotes=['Giáo viên đã chủ động chọn bản có điều kiện cho ý D: “'+statement.text+'” Đáp án khi chọn: Đúng. Nhận định gốc và ghi chú nguồn được lưu riêng để đối chiếu.',...remainingNotes].join('\n');
  q.needsReview=q.issues.length>0||q.statements.some(x=>x.answer===null)||(q.manualReviewStatements||[]).length>0||(q.manualReviewStatementIds||[]).length>0;
  renderModal();toast('Đã xác nhận bản có điều kiện của ý D và cập nhật đáp án. Bấm Lưu câu để giữ thay đổi.');return true;
 }
 if(action==='v5-kttx-new'&&modal?.name==='v5-kttx'){modal.create=true;renderModal();return true;}
 if(action==='v5-kttx-create'&&modal?.name==='v5-kttx'){
  const title=$('#v5-assessment-title').value.trim();if(!title)throw new Error('Đặt tên cột / lần đánh giá trước khi tạo.');
  const points=Object.fromEntries(['mcq','tf','short','essay'].map(type=>[type,boundedNumber('#v5-point-'+type,'Điểm tối đa',.25,10)]));points.mcq=1;
  state.kttx=createAssessment(state.kttx,{classId:getClass().id,title,baseScore:boundedNumber('#v5-assessment-base','Điểm gốc'),points});
  modal.assessmentId=assessmentActive(state.kttx,getClass().id)?.id||'';modal.create=false;const ok=save();renderModal();if(ok)toast('Đã tạo cột. Bài chấm của lượt mới sẽ được ghi chờ duyệt.');return true;
 }
 if(action==='v5-kttx-activate'&&modal?.name==='v5-kttx'){
  state.kttx=setActiveAssessment(state.kttx,getClass().id,modal.assessmentId);const ok=save();renderModal();if(ok)toast('Đã chọn cột cho lượt mới. Lượt đang chơi giữ cột đã chốt.');return true;
 }
 if(action==='v5-kttx-practice'&&modal?.name==='v5-kttx'){
  state.kttx=setActiveAssessment(state.kttx,getClass().id,null);const ok=save();renderModal();if(ok)toast('Lượt mới chuyển sang luyện tập; giữ nguyên điểm đã có trong sổ.');return true;
 }
 if(action==='v5-kttx-tab'&&modal?.name==='v5-kttx'){modal.tab=el.dataset.tab;renderModal();return true;}
 if(action==='v5-kttx-student'&&modal?.name==='v5-kttx'){modal.baseStudentId=el.dataset.id;renderModal();$('#v5-student-base')?.focus();return true;}
 if(action==='v5-kttx-save-base'&&modal?.name==='v5-kttx'){
  state.kttx=configureAssessment(state.kttx,modal.assessmentId,{studentId:el.dataset.id,studentBaseScore:boundedNumber('#v5-student-base','Điểm gốc')});const ok=save();renderModal();if(ok)toast('Đã lưu điểm gốc của học sinh trong cột này.');return true;
 }
 if(action==='v5-kttx-student-records'&&modal?.name==='v5-kttx'){modal.studentId=el.dataset.id;modal.status='all';modal.tab='records';renderModal();return true;}
 if(action==='v5-kttx-review'&&modal?.name==='v5-kttx'){const parent=modal;openModal({name:'v5-kttx-review',entryId:el.dataset.id,parent});return true;}
 if(action==='v5-kttx-back'&&modal?.parent){modal=modal.parent;renderModal();return true;}
 if(action==='v5-kttx-export'){downloadCSV();return true;}
 if(['v5-kttx-approve','v5-kttx-reject','v5-kttx-revise','v5-kttx-reopen'].includes(action)&&modal?.name==='v5-kttx-review'){
  const operation=action.replace('v5-kttx-',''),note=$('#v5-review-note')?.value.trim()||'',reviewer=$('#v5-reviewer')?.value.trim()||'Giáo viên';
  const row=currentAssessmentRows().find(entry=>entry.id===modal.entryId);if(!row)throw new Error('Không còn bản ghi đang xem.');
  const multiple=(row.criteria||[]).length>1;
  const points=operation==='revise'&&!multiple?boundedNumber('#v5-review-points','Điểm điều chỉnh',0,row.maxPoints):undefined;
  const criteria=operation==='revise'&&multiple?row.criteria.map((criterion,index)=>({id:criterion.id,earned:boundedNumber('#v5-review-criterion-'+index,criterion.label||'Điểm tiêu chí',0,criterion.max)})):undefined;
  state.kttx=reviewAssessmentEntry(state.kttx,{entryId:modal.entryId,action:operation,points,criteria,note,reviewer});
  const ok=save();renderModal();if(ok)toast(operation==='approve'?'Đã duyệt trong sổ nội bộ; chưa gửi vào sổ điểm của trường.':operation==='revise'?'Đã lưu điểm điều chỉnh, chờ duyệt lại.':'Đã cập nhật bản ghi và lịch sử duyệt.');return true;
 }
 return false;
}
function v5AdminChange(el){
 if(modal?.name==='v5-templates'&&el.classList.contains('v5-template-enabled')){const t=modal.draft.taskTemplates.find(t=>t.id===el.dataset.id);if(t)t.enabled=el.checked;renderModal();return true;}
 if(modal?.name==='v5-templates'&&el.classList.contains('v5-template-weight-input')){const t=modal.draft.taskTemplates.find(t=>t.id===el.dataset.id),value=Number(el.value);if(!t)return true;if(!Number.isFinite(value)||value<=0||value>100){toast('Trọng số lớn hơn 0 và không vượt 100.');el.value=String(t.weight);return true;}t.weight=value;renderModal();return true;}
 if(modal?.name==='v5-kttx'&&el.id==='v5-assessment-select'){modal.assessmentId=el.value;modal.baseStudentId=null;modal.create=false;renderModal();return true;}
 if(modal?.name==='v5-kttx'&&el.id==='v5-ledger-student'){modal.studentId=el.value;renderModal();return true;}
 if(modal?.name==='v5-kttx'&&el.id==='v5-ledger-status'){modal.status=el.value;renderModal();return true;}
 return false;
}

function openSlots(){
 if(!requireIdle())return;
 const parent=['bank','v5-templates'].includes(modal?.name)?modal:null;
 if(parent?.name==='bank')parent.draft.title=$('#deck-name')?.value||parent.draft.title;
 const draft=prepareDeck(copy(parent?.draft||getDeck()));
 openModal({name:'wheel-slots',parent,draft,slotText:'',slotType:'mcq',slotSubject:'all',slotSection:'all',slotPreview:null,slotError:'',slotMessage:'',slotEditingId:null});
}
function slotsModal(){
 return modalShell('Các ô câu đơn & tổ hợp',modal.draft.title,slotEditorBody(modal),button('cancel-slots','Quay lại')+button('save-slots',modal.parent?'Giữ các ô trong bản nháp':'Lưu các ô trên vòng','primary-button'),'wide');
}
function syncSlotText(){if(modal?.name!=='wheel-slots')return;const el=$('#slot-text');if(el)modal.slotText=el.value;}
function previewSlots(){
 if(modal?.name!=='wheel-slots')return;
 syncSlotText();modal.slotError='';modal.slotMessage='';
 modal.slotPreview=parseWheelSlots(modal.slotText,editorScopeQuestions(modal),{type:modal.slotType,subject:'all',section:'all',idPrefix:'manual'});
 if(modal.slotEditingId&&modal.slotPreview.rows.length!==1){modal.slotError='Khi sửa một ô, giữ đúng một dòng. Hãy quay lại phần thêm ô để dán nhiều dòng.';modal.slotPreview.errors.push({line:0,input:'',message:modal.slotError});}
 renderModal();
}
function addPreviewSlots(){
 if(modal?.name!=='wheel-slots'||!modal.slotPreview?.slots.length||modal.slotPreview.errors.length)return;
 const incoming=modal.slotPreview.slots;
 try{
  if(modal.slotEditingId){
   const before=modal.draft.wheelSlots.find(slot=>slot.id===modal.slotEditingId);
   if(!before)throw new Error('Ô cần sửa không còn trong bản nháp.');
   const next={...incoming[0],id:before.id,weight:before.weight??1,enabled:before.enabled!==false};
   const others=modal.draft.wheelSlots.filter(slot=>slot.id!==before.id);
   const check=mergeSlotDraft(others,[next]);
   if(check.duplicates)throw new Error('Tổ hợp này đã có trong một ô khác.');
   modal.draft.wheelSlots=modal.draft.wheelSlots.map(slot=>slot.id===before.id?next:slot);
   modal.slotMessage='Đã sửa ô thành '+next.label+'. Bấm Lưu để áp dụng.';
  }else{
   const merged=mergeSlotDraft(modal.draft.wheelSlots,incoming);modal.draft.wheelSlots=merged.slots;
   modal.slotMessage='Đã thêm '+merged.added+' ô'+(merged.duplicates?' · '+merged.duplicates+' ô trùng được giữ nguyên':'')+'. Bấm Lưu để áp dụng.';
  }
  modal.slotText='';modal.slotPreview=null;modal.slotError='';modal.slotEditingId=null;
 }catch(error){modal.slotError=error.message;}
 renderModal();
}
function saveSlots(){
 if(modal?.name!=='wheel-slots'||!requireIdle())return;
 if(modal.slotText?.trim()){toast('Đang có nội dung chưa thêm. Hãy Xem trước rồi Thêm vào bản nháp, hoặc xóa ô nhập trước khi lưu.');return;}
 const draft=prepareDeck(modal.draft),parent=modal.parent;
 if(parent){parent.draft=draft;modal=parent;renderModal();toast('Đã giữ cấu hình ô trong bản nháp. Bấm Lưu và dùng bộ câu hỏi để áp dụng.');return;}
 const target=state.decks.find(deck=>deck.id===draft.id);if(!target){toast('Không tìm thấy bộ đề cần lưu.');return;}
 target.wheelSlots=copy(draft.wheelSlots);target.wheelSlotsVersion=1;
 const ok=save();closeModal();render();if(ok)toast('Đã lưu '+inspectWheelSlots(questions(),target.wheelSlots).bundles+' ô tổ hợp hợp lệ trong phạm vi đang chọn.');
}
function saveBank(){
 if(!requireIdle())return;
 const d=prepareDeck(modal.draft);d.title=$('#deck-name').value.trim()||'Đề cương mới';
 if(!d.questions.length){toast('Chưa có câu hỏi để lưu. Hãy tải tệp hoặc dán nội dung.');return;}
 if(d.questions.some(function(q){return !q.referenceOnly&&!q.prompt.trim();})){toast('Có câu hỏi chưa có nội dung. Hãy sửa hoặc xóa câu đó.');return;}
 const i=state.decks.findIndex(function(x){return x.id===d.id;});if(i>=0)state.decks[i]=copy(d);else state.decks.push(copy(d));
 state.selectedDeckId=d.id;state.settings.subject='all';state.settings.type='all';state.settings.section='all';
 const ok=save();closeModal();render();if(ok)toast('Đã lưu '+d.questions.length+' câu hỏi. Sẵn sàng quay!');
}
async function importFile(file,isSample=false){
 if(!file)return;if(file.size>20*1024*1024){toast('Tệp vượt 20 MB. Hãy tách phần đề cương cần dùng.');return;}
 if(!modal||modal.name!=='bank')openBank();
 const target=modal;target.importing=true;target.error='';target.progress='Đang mở '+file.name+'…';renderModal();
 try{
  let data,pages=0;
  if(/\.pdf$/i.test(file.name)||file.type==='application/pdf'){
   const extracted=await readPdf(file,function(n,total){target.progress='Đang đọc trang '+n+' / '+total+'…';const status=$('#import-status');if(status&&modal===target)status.textContent=target.progress;});
   pages=extracted.length;data=parseSyllabus(extracted,{filename:file.name});
  }else if(/\.docx$/i.test(file.name)||file.type==='application/vnd.openxmlformats-officedocument.wordprocessingml.document'){
   const extracted=await readDocx(file);pages=extracted.pages.length;data=parseSyllabus(extracted.pages,{filename:file.name});data.warnings=[...(extracted.warnings||[]),...(data.warnings||[])];
  }else if(/\.txt$/i.test(file.name)||file.type==='text/plain'){data=parsePastedSyllabus(await file.text());pages=1;}
  else throw new Error('Hãy chọn PDF có văn bản, DOCX hoặc TXT. Với tệp Word cũ .doc, sao chép nội dung rồi dùng nút Dán nội dung.');
  if(modal!==target)return;
  if(!data.questions.length)throw new Error('Chưa đọc được câu hỏi có chữ. PDF dạng ảnh cần OCR riêng; bạn có thể dùng ngay bộ 42 số câu với đề cương giấy, hoặc dán nội dung theo mẫu “Câu 1. …”.');
  if(data.questions.length>500)throw new Error('Bộ câu hỏi có hơn 500 câu. Hãy tách theo chương hoặc học kỳ.');
  target.referenceCandidate=target.draft?.isReference?copy(target.draft):null;
  target.draft=prepareDeck({...data,id:uid(),filename:file.name,pages,isSample,title:isSample?'Đề cương HKI · Lịch sử & Địa lí 7':data.title||file.name.replace(/\.[^.]+$/,''),createdAt:Date.now()});
  if(target.referenceCandidate)target.mergePreview=previewReferenceMerge(target.referenceCandidate,target.draft);
  target.search='';target.type='all';target.subject='all';target.limit=60;
  if(!isSample&&file.type==='application/pdf')sourceUrls.set(target.draft.id,URL.createObjectURL(file));
  toast('Đã nhận diện '+data.questions.length+' câu · '+data.questions.filter(function(q){return q.answerText;}).length+' đáp án. Hãy xem trước rồi lưu.');
 }catch(error){if(modal===target)target.error=error.message||'Không đọc được tài liệu. Hãy thử tệp khác.';}
 finally{target.importing=false;if(modal===target)renderModal();}
}
function editorModal(){
 const q=modal.question;
 let body='<div class="question-editor">'+(q.issues?.length?'<div class="notice amber" style="margin-bottom:18px">'+esc(q.issues.join(' '))+'</div>':'')+
 '<div class="settings-grid"><div class="form-row"><label class="field-label" for="edit-source-number">Số câu gốc trong tài liệu</label><input id="edit-source-number" class="input" type="number" min="1" max="1000000" step="1" value="'+esc(questionNumber(q))+'"><p class="help">Giữ số nguồn, kể cả khi trùng số ở phần khác.</p></div><div class="form-row"><label class="field-label" for="edit-section">Tên phần trong tài liệu</label><input id="edit-section" class="input" maxlength="160" placeholder="Ví dụ: Phần I" value="'+esc(q.sectionLabel||q.sectionTitle||'')+'"></div></div>'+
 '<div class="settings-grid"><div class="form-row"><label class="field-label" for="edit-subject">Môn học</label><select class="select" id="edit-subject">'+selectOptions(Object.entries(SUBJECT_LABELS),q.subject)+'</select></div><div class="form-row"><label class="field-label" for="edit-type">Dạng câu hỏi</label><select class="select" id="edit-type">'+selectOptions(Object.entries(TYPE_LABELS),q.type)+'</select></div></div>'+
 '<div class="form-row"><label class="field-label" for="edit-prompt">Nội dung câu hỏi</label><textarea id="edit-prompt">'+esc(q.prompt)+'</textarea></div>';
 if(q.type==='mcq')body+='<div class="edit-options">'+['A','B','C','D'].map(function(label){return '<div class="form-row"><label class="field-label" for="option-'+label+'">Lựa chọn '+label+'</label><input class="input" id="option-'+label+'" value="'+esc(q.options.find(function(x){return x.label===label;})?.text||'')+'"></div>';}).join('')+'</div><div class="form-row"><label class="field-label" for="edit-correct">Đáp án đúng từ tài liệu</label><select id="edit-correct" class="select">'+selectOptions([['','Chưa có · giáo viên chấm thủ công'],['A','A'],['B','B'],['C','C'],['D','D']],q.correctOption||'')+'</select></div>';
 if(q.type==='tf'&&q.suggestedStatementD)body+='<div class="notice amber"><strong>Ý D cần giáo viên đối chiếu</strong><p>Giữ nguyên nhận định gốc để chấm tay, hoặc chủ động chọn cách viết rõ điều kiện sau:</p><p>'+esc(q.suggestedStatementD)+'</p>'+button('v5-clarify-d','Dùng nhận định có điều kiện này','outline-button')+'</div>';
 if(q.type==='tf')body+='<div class="stack">'+q.statements.map(function(x,i){return '<div class="form-row"><label class="field-label" for="statement-'+i+'">Ý '+esc(x.label)+')</label><textarea id="statement-'+i+'" style="min-height:70px">'+esc(x.text)+'</textarea><label class="field-label" for="statement-answer-'+i+'">Đáp án của ý '+esc(x.label)+'</label><select class="select" id="statement-answer-'+i+'">'+selectOptions([['','Chưa xác nhận'],['true','Đúng'],['false','Sai']],x.answer===true?'true':x.answer===false?'false':'')+'</select></div>';}).join('')+'</div><p class="help">Mỗi đáp án gắn với đúng nhận định bên trên. Nếu sửa nhận định, hãy đối chiếu lại đáp án.</p>';
 if(q.type!=='mcq'&&q.type!=='tf')body+='<div class="form-row"><label class="field-label" for="edit-answer">Đáp án tham khảo</label><textarea id="edit-answer" style="min-height:110px">'+esc(q.answerText||'')+'</textarea><p class="help">Giữ trống nếu chưa có đáp án. Khi chơi, giáo viên chấm trực tiếp.</p></div>';
 body+='<p class="help">Nguồn: trang '+q.sourcePage+(q.sourceEndPage>q.sourcePage?'–'+q.sourceEndPage:'')+'. Lưu xác nhận bạn đã xem lại nội dung và cách phân môn.</p></div>';
 return modalShell('Xem và sửa '+qlabel(q),'Đáp án được giữ riêng, chỉ hiện khi giáo viên bấm xem.',body,button('delete-question',icon('trash')+' Xóa câu','danger-button')+'<span class="grow"></span>'+button('cancel-edit','Quay lại')+button('save-question',icon('check')+' Xác nhận và lưu','primary-button'),'wide');
}
function syncEditor(){
 const q=modal.question;q.subject=$('#edit-subject').value;q.type=$('#edit-type').value;q.prompt=$('#edit-prompt').value.trim();
 q.sourceNumber=Number($('#edit-source-number').value);q.number=q.sourceNumber;q.sectionLabel=$('#edit-section').value.trim();q.deckId=modal.parent.draft.id;
 if(q.type==='mcq'){q.options=['A','B','C','D'].map(function(label){return {label,text:$('#option-'+label)?.value.trim()||''};});q.correctOption=$('#edit-correct')?.value||null;q.answerText=q.correctOption||'';}
 else if(q.type==='tf'){
  q.statements=q.statements.map(function(x,i){const value=$('#statement-answer-'+i).value;return {...x,label:x.label,text:$('#statement-'+i).value.trim(),answer:value===''?null:value==='true'};}).filter(function(x){return x.text;});
  q.answerText=q.statements.map(function(x){return x.label+') '+(x.answer===null?'Chưa xác nhận':x.answer?'Đúng':'Sai');}).join('\n')+(q.teacherClarifiedD?'\nÝ D dùng nhận định có điều kiện đã được giáo viên chọn.':'');q.options=[];q.correctOption=null;
 }else{if($('#edit-answer'))q.answerText=$('#edit-answer').value.trim();q.options=[];q.statements=[];q.correctOption=null;}
 if(q.referenceOnly&&!q.prompt){q.options=[];q.statements=[];q.answerText='';q.correctOption=null;}
 return q;
}
function settingsModal(){
 if(session().rulesVersion===3)return modalShell('Cài đặt buổi ôn tập V5','Vòng TV tối đa, gói ngẫu nhiên và chấm điểm theo tiêu chí.',v3.settingsBody(),button('reset','Ván mới','outline-button')+'<span class="grow"></span>'+button('close','Đóng')+button('save-settings','Lưu cài đặt','primary-button'),'wide');
 const st=state.settings;
 const lock=locked()?'disabled':'';
 const body='<div class="settings-grid"><div class="form-row"><label class="field-label" for="text-size">Cỡ chữ đọc</label><select id="text-size" class="select">'+selectOptions([['large','Lớn'],['very-large','Rất lớn · tăng khoảng 18%']],st.textSize)+'</select></div><div class="form-row"><label class="field-label" for="motion-level">Mức hiệu ứng</label><select id="motion-level" class="select">'+selectOptions([['full','Đầy đủ'],['light','Nhẹ'],['reduced','Giảm chuyển động']],st.motion)+'</select></div><div class="form-row"><label class="field-label" for="spin-speed">Nhịp quay</label><select id="spin-speed" class="select">'+selectOptions([['fast','Nhanh · khoảng 2 giây'],['normal','Tiêu chuẩn · khoảng 3,4 giây'],['cinematic','Điện ảnh · khoảng 4,2 giây']],st.spinSpeed)+'</select><p class="help">Tốc độ và hiệu ứng chỉ thay cách công bố; giữ nguyên cách chọn kết quả.</p></div><div class="form-row"><label class="field-label" for="pack-size">Số câu trong một lượt</label><select id="pack-size" class="select" '+lock+'>'+selectOptions([[1,'1 câu · nhanh gọn'],[2,'2 câu'],[3,'3 câu']],st.packSize)+'</select><p class="help">Đúng trên 50% số câu được giao để an toàn.'+(locked()?' Kết thúc lượt để đổi số câu.':'')+'</p></div></div>'+
 '<label class="switch-row"><span><strong>Biến cố vui</strong><small>Thêm nhân tên, may mắn, tự chọn, hồi sinh và thử thách sửa lỗi.</small></span><input type="checkbox" id="events-toggle" '+(st.events?'checked':'')+' '+lock+'></label>'+
 '<label class="switch-row"><span><strong>Âm thanh khi quay</strong><small>Tiếng tích nhẹ và âm thanh báo kết quả.</small></span><input type="checkbox" id="sound-toggle" '+(st.sound?'checked':'')+'></label>'+
 '<div class="event-list">'+EVENTS.map(function(e){return '<span class="event-chip">'+esc(e.label)+'</span>';}).join('')+'</div><div class="notice">Bắt đầu 10 điểm. Lượt đạt: mỗi câu đúng mới +2, câu sai −1. Lượt chưa đạt: chỉ trừ câu sai, tối đa 3 điểm. Câu đã thưởng không cộng lại.</div>'+
 '<div class="divider"></div><h3>Giữ lại các lớp và đề cương</h3><p class="help" style="margin-bottom:15px">Dữ liệu được lưu trên trình duyệt đang dùng. Tải bản sao JSON để cất giữ hoặc mang sang thiết bị khác.</p><div class="row wrap">'+button('backup',icon('download')+' Tải bản sao')+button('restore',icon('upload')+' Nhập bản sao')+'</div><input class="hidden" type="file" id="backup-file" accept=".json,application/json">'+button('upgrade-v3','Bắt đầu ván V4 mới','outline-button');
 return modalShell('Cài đặt buổi ôn tập','Bạn điều khiển nhịp chơi; mọi điểm số chỉ nằm trong game.',body,button('close','Đóng')+button('save-settings','Lưu cài đặt','primary-button'));
}

function teacherRosterModal(){
 const game=session(),isIdle=!spinning&&game.rulesVersion===3&&game.phase==='idle'&&!game.turn&&!game.pendingDraw;
 const canOral=!spinning&&game.rulesVersion===3&&!game.pendingDraw&&game.phase!=='nameReveal';
 const lastOral=game.log?.at(-1);
 const active=game.players.filter(p=>!p.archived&&!p.absent&&!p.safe&&!p.teacherHidden).length;
 const safe=game.players.filter(p=>!p.archived&&!p.absent&&p.safe).length;
 const hidden=game.players.filter(p=>!p.archived&&!p.absent&&p.teacherHidden&&!p.safe).length;
 const note=isIdle?'<p class="help">Ẩn tên không xóa điểm hoặc lịch sử. Cho quay lại đặt một vé. Bấm Hoàn tác nếu thao tác nhầm.</p>':
 '<div class="notice amber">Đang có lượt chưa kết thúc: không thay đổi tên hoặc số vé. Có thể cộng/trừ điểm vấn đáp khi vòng đã dừng.</div>';
 const rows=game.players.filter(p=>!p.archived).map(p=>{
  const pending=(game.tasks||[]).some(t=>t.playerId===p.id&&t.status==='pending');
  const status=p.absent?'Vắng':p.safe?'Đã an toàn':p.teacherHidden?'Tạm ẩn':pending?'Đang sửa lỗi':'Đang quay';
  const blocked=!isIdle||p.absent||pending,attr=blocked?'disabled':'';
  const canScore=canOral&&!p.absent&&p.present!==false;
  const scoreAttr=(canScore?'':'disabled')+' data-id="'+esc(p.id)+'"';
  const oralButtons='<div class="v67-oral-controls" role="group" aria-label="Điểm vấn đáp của '+esc(p.name)+'">'+
   '<span class="v67-oral-label">Vấn đáp</span>'+
   button('teacher-oral-plus1','+1 điểm','v67-score-plus',scoreAttr)+
   button('teacher-oral-plus2','+2 đúng','v67-score-plus',scoreAttr)+
   button('teacher-oral-minus2','−2 sai','v67-score-minus',scoreAttr)+
   ((canScore&&lastOral?.type==='teacher-oral-score'&&lastOral.playerId===p.id&&p.score===lastOral.after)?
     button('teacher-oral-undo','↶ Hoàn tác điểm','v67-score-undo','data-id="'+esc(p.id)+'"'):'')+'</div>';
  const action=p.safe||p.teacherHidden?'teacher-return':'teacher-hide';
  const verb=p.safe||p.teacherHidden?'Cho quay lại':'Ẩn tên';
  const safeButton=!p.safe&&!pending?button('teacher-safe','Đánh dấu an toàn','text-button',attr+' data-id="'+esc(p.id)+'"'):'';
  const weights=!p.safe&&!p.teacherHidden&&!pending&&!p.absent?
   '<select class="select v6-weight" data-id="'+esc(p.id)+'" aria-label="Số vé của '+esc(p.name)+'" '+attr+'>'+
   [1,2,3,4,6,8].map(n=>'<option value="'+n+'" '+(p.weight===n?'selected':'')+'>'+n+' vé</option>').join('')+'</select>':'';
  const nameIndex=game.players.findIndex(person=>person.id===p.id)+1;
  const search=(p.name||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[đĐ]/g,'d').toLowerCase();
  const triple=!blocked&&!p.safe&&!p.teacherHidden&&p.weight<8?
   button('teacher-triple','×3 Nói chuyện','v62-triple-button',attr+' data-id="'+esc(p.id)+'"'):'';
  return '<article class="v6-roster-row" data-search="'+esc(search)+'"><div class="v6-roster-info"><strong>'+esc(p.name)+'</strong><small>HS '+nameIndex+' · '+status+' · '+p.weight+' vé · '+p.score+' điểm game'+(p.safe?' · Không nằm trong vòng':'')+'</small></div>'+
   '<div class="v6-roster-actions">'+weights+triple+button(action,verb,'outline-button',attr+' data-id="'+esc(p.id)+'"')+safeButton+'</div>'+oralButtons+'</article>';
 }).join('');
 const chatBox='<div class="v62-chat-panel"><strong>🗣️ Bạn nào nói chuyện? Bấm ×3 tên</strong><label for="v62-chat-search">Nhập họ tên để tìm học sinh</label><input class="input" type="search" id="v62-chat-search" autocomplete="off" placeholder="Ví dụ: Nguyễn Hoàng Bảo Nhi" /><small id="v62-chat-count">Chọn đúng người trong danh sách bên dưới. ×3 tăng vé tên, không trừ KTTX.</small></div>';
 const oralNote='<div class="v67-oral-note"><strong>🎤 Điểm vấn đáp do giáo viên điều khiển:</strong> Trả lời đúng cộng +1 hoặc +2; trả lời sai trừ đúng 2 điểm (tối thiểu 0). Đây là <strong>điểm trò chơi</strong>, không sửa sổ KTTX hay tự chấm lại câu trong gói. Không trừ cùng một câu hai lần. Có nút hoàn tác điểm vừa bấm.</div>';
 const body='<div class="v6-roster-totals"><span>'+active+' đang quay</span><span>'+safe+' an toàn</span><span>'+hidden+' tạm ẩn</span></div>'+note+oralNote+chatBox+
 '<div class="v6-roster-list">'+rows+'</div><div class="v6-teacher-add"><label class="field-label" for="v6-student-name">Thêm học sinh mới vào lớp và vòng quay</label>'+
 '<div class="row"><input class="input" id="v6-student-name" maxlength="200" placeholder="Họ và tên đầy đủ" '+(isIdle?'':'disabled')+'>'+
 button('teacher-add','+ Thêm học sinh','primary-button',isIdle?'':'disabled')+'</div></div>'+
 '<p class="help">Thẻ hồi sinh trong game vẫn dùng quy tắc riêng; thao tác “Cho quay lại” là quyền giáo viên và có nhật ký.</p>';
 return modalShell('Giáo viên · Vấn đáp & can thiệp','Cộng/trừ điểm trò chơi · quản lý học sinh · không ảnh hưởng KTTX.',body,
 button('close','Đóng')+button('history','Xem lịch sử','outline-button'),'wide');
}


function safeRosterModal(){
 const g=session();
 const pupils=g.players.filter(p=>p.safe&&!p.archived&&!p.absent&&p.present!==false);
 const idle=!spinning&&g.rulesVersion===3&&g.phase==='idle'&&!g.turn&&!g.pendingDraw;
 const pending=p=>g.tasks.some(task=>task.playerId===p.id&&task.status==='pending');
 if(modal?.confirmAll){
  return modalShell('Thêm lại tất cả học sinh đã thoát',
   'Giáo viên xác nhận khôi phục vòng quay.',
   '<div class="v63-safe-confirm"><strong>Thêm lại '+pupils.length+' học sinh?</strong>'+
   '<p>Tất cả trở lại với 1 vé; điểm game, KTTX, lịch sử câu và việc sửa lỗi giữ nguyên. Những bạn còn nhiệm vụ nhớ lại vẫn cần hoàn thành trước khi quay.</p></div>',
   button('safe-cancel-restore','Quay lại','outline-button')+
   button('safe-restore-all','Xác nhận thêm lại','primary-button',idle?'':'disabled'),'wide');
 }
 const search=modal?.safeSearch||'';
 const rows=pupils.map((p,i)=>{
  const recall=pending(p);
  return '<div class="v63-safe-entry" data-search="'+esc(fold(p.name))+'">'+
   '<div class="v63-safe-ident"><strong>'+esc(p.name)+'</strong>'+
   '<small>'+esc('Đã hoàn thành')+' · '+p.score+' điểm game'+(recall?' · Còn bước kiểm tra nhớ lại':'')+'</small></div>'+
   button('safe-restore-one','+ Thêm lại','v63-safe-restore', (idle?'':'disabled')+' data-id="'+esc(p.id)+'" aria-label="Đưa '+esc(p.name)+' trở lại vòng quay"')+
   '</div>';
 }).join('');
 const body='<div class="v63-safe-tally">'+
  '<strong><span aria-hidden="true">✓</span> '+pupils.length+' học sinh đã thoát vòng</strong>'+
  '<span>Đạt trên 50% bài làm · đã gỡ mọi vé tên</span></div>'+
  (pupils.length?'<label class="v63-safe-label" for="v63-safe-search">Tìm học sinh muốn thêm lại</label>'+
  '<input id="v63-safe-search" class="input v63-safe-search" type="search" autocomplete="off" value="'+esc(search)+'" placeholder="Nhập họ tên đầy đủ hoặc tên không dấu">'+
  '<div class="v63-safe-list">'+rows+'</div><p id="v63-safe-match" class="help"></p>':
  '<div class="v63-safe-empty">Chưa có học sinh nào được gỡ khỏi vòng. Khi trả bài đạt, tên sẽ tự xuất hiện trong danh sách này.</div>')+
  '<p class="help">Thêm lại không xoá điểm, không cấp lại điểm KTTX. Bạn có thể bấm Hoàn tác nếu chọn nhầm.</p>'+
  (!idle?'<p class="notice amber">Danh sách chỉ xem trong lúc đang có lượt. Kết thúc lượt trước khi thêm tên lại.</p>':'');
 return modalShell('Đã thoát vòng · Thêm lại',
  'Ghi nhớ những học sinh đã an toàn, thêm lại bằng một lần bấm.',
  body,button('close','Đóng')+
  (pupils.length?button('safe-restore-all-request','+ Thêm lại tất cả','outline-button',idle?'':'disabled'):''),'wide');
}

function renderModal(){
 if(!modal){closeModal();return;}
 let html='';
 if(modal.name==='classes')html=classModal();
 if(modal.name==='teacher-roster')html=teacherRosterModal();
 if(modal.name==='safe-roster')html=safeRosterModal();
 if(modal.name==='classes-readonly')html=readonlyClassModal();
 if(modal.name==='bank')html=bankModal();
 if(modal.name==='wheel-slots')html=slotsModal();
 if(modal.name==='v5-templates')html=templatesModal();
 if(modal.name==='v5-kttx')html=kttxModal();
 if(modal.name==='v5-kttx-review')html=kttxReviewModal();
 if(modal.name==='bank-readonly')html=readonlyBankModal();
 if(modal.name==='filters')html=filtersModal();
 if(modal.name==='wheel-map')html=wheelMapModal();
 if(modal.name==='edit')html=editorModal();
 if(modal.name==='settings')html=settingsModal();
 if(modal.name==='upgrade-v3')html=modalShell('Bắt đầu ván V4 mới','Danh sách học sinh và các bộ đề vẫn được giữ.', '<div class="notice"><strong>Ván cũ đang dùng luật V2</strong><p>Nút bên dưới tải một bản sao lớp, đề, điểm và lượt hiện tại trước khi tạo ván mới. Ván V4 bắt đầu lại 10 điểm, dùng ô câu đơn hoặc tổ hợp đã công bố, Sinh đôi và sửa lỗi 10 lần.</p><p>Bạn có thể đóng hộp này để tiếp tục ván cũ.</p></div>',button('close','Tiếp tục ván cũ')+button('confirm-upgrade-v3','Tải bản sao & mở ván V4','primary-button'));
 if(modal.name==='storage-conflict')html=modalShell('Phiên đã được cập nhật ở tab khác','Tab này tạm ngừng ghi để tránh mất điểm hoặc kết quả.', '<div class="notice amber"><p>Tải bản sao trạng thái đang thấy nếu cần đối chiếu. Sau đó tải lại để dùng bản mới đã lưu từ tab kia.</p></div>',button('backup','Tải bản sao tab này')+button('reload-current','Tải lại bản mới','primary-button'));
 if(modal.name==='v3-shared')html=modalShell('Phạm vi không đủ câu riêng cho hai bạn','Giáo viên chọn cách giao bài trước khi quay.', '<div class="notice"><p>Có thể công bố dùng chung câu để hai học sinh trả lời độc lập, mỗi người vẫn có điểm và kết quả riêng. Hoặc hoàn tác lượt để quay một người.</p></div>',button('v3-switch-single','Hoàn tác · chuyển Cá nhân')+button('v3-share-confirm','Hai bạn làm độc lập · cho phép dùng chung','primary-button'));
 if(modal.name==='tasks')html=modalShell('Nhiệm vụ sửa lỗi','Nhiệm vụ vẫn được giữ sau khi chuyển lượt và tải lại trang.',tasksBody(),button('close','Đóng'),'narrow');
 if(modal.name==='paste')html=modalShell('Dán nội dung đề cương','Mỗi câu bắt đầu bằng “Câu 1.”, “Câu 2.”… Có thể dán cả phần đáp án.', '<label class="field-label" for="syllabus-text">Nội dung từ Word hoặc tài liệu khác</label><textarea id="syllabus-text" class="import-textarea" placeholder="I. TRẮC NGHIỆM&#10;Câu 1. Nội dung câu hỏi…&#10;A. Lựa chọn thứ nhất&#10;B. Lựa chọn thứ hai&#10;C. Lựa chọn thứ ba&#10;D. Lựa chọn thứ tư"></textarea>',button('cancel-paste','Quay lại')+button('parse-text','Nhận diện câu hỏi','primary-button'));
 if(modal.name==='rules')html=modalShell('Luật chơi gọn gàng','Ôn tập Lịch sử và Địa lí lớp 7.', '<div class="stack"><div class="notice"><strong>1. Quay tên</strong><br>Mỗi bạn có một vé ban đầu. Vùng lớn hơn có nhiều vé hơn. Giáo viên xác nhận thẻ tên trước khi quay câu hỏi.</div><div class="notice"><strong>2. Quay nhiệm vụ</strong><br>Nhận câu hỏi từ đề cương hoặc một biến cố. Cả gói được công bố trước khi trả lời; giáo viên chấm từng câu.</div><div class="notice green"><strong>3. Vượt trên 50% để an toàn</strong><br>Đúng 1/2 chưa đạt; đúng 2/3 được an toàn. Người chưa đạt nghỉ một lượt rồi trở lại.</div><p class="small muted">Nhân tên ×2, ×4, ×8 tăng khả năng được gọi ở các lượt sau, tối đa 8 vé. Hiệu ứng hết sau 2 lượt đủ điều kiện, hoặc 1 lượt ở mức 8. Hồi sinh tối đa một lần/người và ba lần/phiên. Điểm trò chơi tách khỏi điểm KTTX chờ giáo viên duyệt.</p><div class="notice"><strong>4. Cứ 3 lượt trả bài, lượt thứ 4 may mắn</strong><p>Lượt được tính khi giáo viên chấm xong tất cả học sinh của lượt. Sinh đôi chỉ tính một lượt. Ở lượt may mắn, quay một thẻ tích cực rồi vẫn phải làm bài; sau đó bộ đếm trở về 0/3.</p></div><div class="notice"><strong>5. Nói chuyện — giáo viên nhân ba vé tên</strong><p>Giáo viên bấm Can thiệp, tìm họ tên, nhấn ×3 Nói chuyện. Ví dụ 1 vé thành 3 vé; 2 vé thành 6 vé. Tối đa 8 vé; được Hoàn tác, không tự trừ KTTX.</p></div></div>',button('close','Đã hiểu','primary-button'),'narrow');
 if(modal.name==='rules'&&session().rulesVersion===3)html=modalShell('Luật V5 · gói ngẫu nhiên','Điểm game riêng; KTTX chỉ ghi vào cột đã chọn và chờ giáo viên duyệt.',v3.rulesBody(),button('close','Đã hiểu','primary-button'),'wide');
 if(modal.name==='history')html=modalShell('Lịch sử lượt chơi',getClass().name,session().log.length?'<div class="stack">'+session().log.map(function(x){return '<div class="notice"><div class="row between"><strong>'+esc(x.name)+'</strong><span class="small">Lượt '+x.round+'</span></div><div>'+esc(x.text)+'</div></div>';}).join('')+'</div>':'<div class="empty-state">Những lượt đã hoàn thành sẽ xuất hiện ở đây.</div>',button('close','Đóng'),'narrow');
 if(modal.name==='history'&&session().rulesVersion===3)html=modalShell('Lịch sử lượt chơi',getClass().name,v3.historyBody(),button('close','Đóng'),'wide');
 if(modal.name==='summary'){const s=session();html=modalShell('Tổng kết buổi ôn tập',getClass().name,'<div class="bank-summary"><div class="bank-stat"><strong>'+s.players.filter(function(p){return p.safe;}).length+'/'+s.players.length+'</strong><span>Đã an toàn</span></div><div class="bank-stat"><strong>'+s.log.length+'</strong><span>Lượt hoàn thành</span></div><div class="bank-stat"><strong>'+s.players.reduce(function(n,p){return n+p.answered;},0)+'</strong><span>Lượt trả lời</span></div><div class="bank-stat"><strong>'+s.revivalCount+'</strong><span>Lượt hồi sinh</span></div></div><div class="divider"></div>'+s.players.map(function(p){return '<div class="student"><span class="avatar">'+esc(initials(p.name))+'</span><span class="student-name">'+esc(p.name)+'</span><span class="pill '+(p.safe?'green':'')+'">'+(p.safe?'An toàn':'Cần ôn thêm')+'</span><strong class="small">'+p.score+'đ</strong></div>';}).join(''),button('close','Đóng')+button('reset','Bắt đầu ván mới','primary-button'));}
 $('#overlay-root').innerHTML=html;document.body.classList.add('modal-open');
 if(modal.name==='classes')updateRosterPreview();
 const drop=$('#drop-zone');if(drop){drop.addEventListener('dragover',function(e){e.preventDefault();drop.classList.add('dragover');});drop.addEventListener('dragleave',function(){drop.classList.remove('dragover');});drop.addEventListener('drop',function(e){e.preventDefault();drop.classList.remove('dragover');if(e.dataTransfer.files[0])importFile(e.dataTransfer.files[0]);});}
}

function downloadBackup(){const blob=new Blob([JSON.stringify({format:'vong-quay-lop-hoc',version:1,data:state},null,2)],{type:'application/json'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='vong-quay-lop-hoc-backup.json';a.click();setTimeout(function(){URL.revokeObjectURL(url);},3000);toast('Đã chuẩn bị bản sao các lớp, đề cương và lượt chơi.');}
async function restoreBackup(file){
 if(!file)return;
 try{
  if(file.size>10*1024*1024)throw new Error('Bản sao vượt 10 MB.');
  const data=JSON.parse(await file.text());const s=data.data;
  if(data.format!=='vong-quay-lop-hoc'||data.version!==1||!s||!Array.isArray(s.classes)||!s.classes.length||!Array.isArray(s.decks)||!s.decks.length||!s.sessions||!s.settings)throw new Error('Tệp không phải bản sao hợp lệ của trò chơi.');
  const candidate=validateState(s);
  if(!confirm('Nhập bản sao sẽ thay dữ liệu hiện tại trên trình duyệt này. Bạn đã tải bản sao dữ liệu hiện tại chưa?'))return;
  state=candidate;state.kttx=ensureAssessmentBook(state.kttx);applyV5Defaults(state.settings);state.decks.forEach(prepareV5Deck);installV51State(state,{locked:true});completePendingDraw(session());save();closeModal();render();toast('Đã khôi phục các lớp, đề cương và ô nhiệm vụ. Tổ hợp V5.1 áp dụng khi bắt đầu lượt mới.');
 }catch(error){toast(error.message||'Không đọc được bản sao.');}
}


document.addEventListener('change',function(event){
 const target=event.target;
 if(!target||typeof target.matches!=='function'||!target.matches('.v6-weight')||modal?.name!=='teacher-roster')return;
 const game=session(),c=getClass(),before=game;
 if(spinning||game.rulesVersion!==3||game.turn||game.pendingDraw||game.phase!=='idle'){toast('Chỉ chỉnh vé giữa các lượt.');renderModal();return;}
 try{
  state.sessions[c.id]=teacherAdjustPlayer(game,{playerId:target.dataset.id,action:'weight',weight:Number(target.value)});
  if(!save()){state.sessions[c.id]=before;renderModal();return;}
  render();renderModal();toast('Đã chỉnh số vé và cập nhật xác suất.');
 }catch(error){toast(error.message||'Không thể chỉnh vé.');renderModal();}
});

document.addEventListener('click',async function(event){
 const el=event.target.closest('[data-action]');if(!el||el.disabled)return;
 const action=el.dataset.action;
 if(action==='overlay'){if(event.target===el)closeModal();return;}
 event.preventDefault();
 try{
 if(action==='recover-download'){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([localStorage.getItem(KEY)||''],{type:'application/json'}));a.download='du-lieu-can-khoi-phuc.json';a.click();return;}
 if(action==='recover-reset'){if(confirm('Đã tải bản dữ liệu cần khôi phục? Bắt đầu mới sẽ xóa dữ liệu lỗi trên trình duyệt này.')){localStorage.removeItem(KEY);state=undefined;location.reload();}return;}
 if(action==='reload-current'){location.reload();return;}

 
 if(action==='safe-roster'){
  if(spinning){toast('Đang quay, hãy mở danh sách sau khi bánh xe dừng.');return;}
  openModal({name:'safe-roster',safeSearch:'',confirmAll:false});return;
 }
 if(action==='safe-cancel-restore'){
  if(modal?.name==='safe-roster'){modal.confirmAll=false;renderModal();}
  return;
 }
 if(action==='safe-restore-all-request'){
  if(modal?.name!=='safe-roster')return;
  modal.confirmAll=true;renderModal();return;
 }
 if(['safe-restore-one','safe-restore-all'].includes(action)){
  if(modal?.name!=='safe-roster')return;
  const g=session(),c=getClass();
  if(spinning||g.rulesVersion!==3||g.phase!=='idle'||g.turn||g.pendingDraw){
   toast('Kết thúc lượt hiện tại trước khi thêm học sinh trở lại vòng.');return;
  }
  const ids=action==='safe-restore-one'?[el.dataset.id]:
   g.players.filter(p=>p.safe&&!p.archived&&!p.absent&&p.present!==false).map(p=>p.id);
  const previous=g;
  const next=teacherRestoreSafePlayers(g,{playerIds:ids});
  state.sessions[c.id]=next;
  if(!save()){state.sessions[c.id]=previous;return;}
  modal.confirmAll=false;modal.safeSearch='';
  render();renderModal();
  toast(ids.length===1?'Đã thêm lại '+next.players.find(p=>p.id===ids[0])?.name+' vào vòng (1 vé).':
    'Đã thêm lại '+ids.length+' học sinh, mỗi bạn 1 vé.');
  return;
 }

 if(action==='teacher-roster'){if(spinning){toast('Đang quay; đợi vòng dừng rồi mở can thiệp.');return;}openModal({name:'teacher-roster'});return;}
 if(['teacher-oral-plus1','teacher-oral-plus2','teacher-oral-minus2','teacher-oral-undo'].includes(action)){
  if(modal?.name!=='teacher-roster')return;
  const game=session(),c=getClass(),playerId=el.dataset.id;
  if(spinning||game.rulesVersion!==3||game.pendingDraw||game.phase==='nameReveal'){
   toast('Hãy đợi vòng quay dừng và kết quả được công bố trước khi điều chỉnh điểm.');return;
  }
  const student=game.players.find(p=>p.id===playerId);
  if(!student||student.archived||student.absent||student.present===false){
   toast('Học sinh không thuộc danh sách đang tham gia lớp.');return;
  }
  if(action==='teacher-oral-minus2'&&!confirm('Xác nhận '+student.name+' trả lời SAI khi vấn đáp và trừ 2 điểm trò chơi?'))return;
  const next=action==='teacher-oral-undo'
   ?undoTeacherOralScore(game,{playerId})
   :teacherOralScore(game,{playerId,correct:action!=='teacher-oral-minus2',points:action==='teacher-oral-plus1'?1:2});
  state.sessions[c.id]=next;
  if(!save()){state.sessions[c.id]=game;renderModal();toast('Chưa lưu được. Điểm cũ vẫn được giữ nguyên.');return;}
  const newScore=next.players.find(p=>p.id===playerId).score;
  const changed=action==='teacher-oral-undo'? 'Đã hoàn tác điểm vấn đáp của '
   :action==='teacher-oral-minus2'? 'Đã trừ điểm vấn đáp sai của ':'Đã cộng điểm vấn đáp đúng cho ';
  render();renderModal();toast(changed+student.name+' · '+student.score+' → '+newScore+' điểm game. KTTX không đổi.');
  return;
 }

 
 if(['teacher-hide','teacher-return','teacher-safe','teacher-add','teacher-triple'].includes(action)){
  if(modal?.name!=='teacher-roster')return;
  const game=session(),c=getClass();
  if(spinning||game.rulesVersion!==3||game.phase!=='idle'||game.turn||game.pendingDraw){
   toast('Hãy chốt hết lượt chơi trước khi can thiệp.');return;
  }
  const previousGame=game,previousStudents=c.students.slice();
  let next;
  if(action==='teacher-add'){
   const name=($('#v6-student-name')?.value||'').normalize('NFC').replace(/\s+/g,' ').trim();
   if(name.length<2){toast('Hãy nhập họ và tên đầy đủ.');return;}
   const id=uid();
   next=teacherAddPlayer(game,{id,name});
   c.students.push({id,name,archived:false});
  }else{
   const id=el.dataset.id;if(!game.players.some(p=>p.id===id)){toast('Không tìm thấy học sinh.');return;}
   next=teacherAdjustPlayer(game,{playerId:id,action:action==='teacher-hide'?'hide':action==='teacher-safe'?'safe':action==='teacher-triple'?'triple':'return'});
  }
  state.sessions[c.id]=next;
  if(!save()){state.sessions[c.id]=previousGame;c.students=previousStudents;return;}
  render();renderModal();toast(action==='teacher-hide'?'Đã ẩn tên khỏi vòng quay.':action==='teacher-safe'?'Đã chuyển học sinh sang An toàn.':action==='teacher-add'?'Đã thêm học sinh vào vòng.':action==='teacher-triple'?'Đã nhân vé ×3 cho '+next.players.find(p=>p.id===el.dataset.id)?.name+' ('+next.players.find(p=>p.id===el.dataset.id)?.weight+' vé).':'Đã cho học sinh quay lại với 1 vé.');
  return;
 }

 if(storageConflict&&!['backup','close'].includes(action)){openModal({name:'storage-conflict'});return;}
 if(action==='home'){if(!spinning)closeModal();return;}
 if(action==='close'){if(['edit','wheel-slots','v5-templates','v5-kttx-review'].includes(modal?.name)&&modal.parent){modal=modal.parent;renderModal();}else closeModal();return;}
 if(await v5AdminAction(action,el))return;
 if(state&&session().rulesVersion===3&&await v3.action(action,el))return;
 if(action==='spin'){await spin();return;}
 if(action==='skip-effect'){if(spinning){revealDuration=180;skipWheel($('#wheel-canvas'));stopAudio();}return;}
 if(action==='ack-name'){const s=session();if(s.phase!=='nameReveal'||spinning)return;s.phase='namesDone';save();angle=0;render();return;}
 if(action==='ack-pack'){const s=session();if(s.phase!=='packReveal'||spinning)return;s.phase='question';s.showAnswer=false;save();render();return;}
 if(action==='filters'){openModal({name:'filters',filter:{...(state.settings.pendingFilters||{subject:state.settings.subject,type:state.settings.type,section:state.settings.section||'all'})}});return;}
 if(action==='save-filters'){const queued=locked();queueFilters(state.settings,modal.filter,queued);const ok=save();closeModal();angle=0;render();if(ok)toast(queued?'Đã lưu bộ lọc cho lượt kế tiếp.':'Đã áp dụng bộ lọc và kiểm tra lại các mẫu gói.');return;}
 if(action==='all-questions'){const queued=locked();queueFilters(state.settings,ALL_FILTERS,queued);state.settings.taskMode='templates';save();closeModal();angle=0;render();toast(queued?'Đa dạng toàn đề sẽ áp dụng từ lượt kế tiếp; giữ nguyên câu đã tắt riêng.':'Đa dạng toàn đề: '+questions().length+' / '+getDeck().questions.length+' nguồn. Các câu đã tắt riêng vẫn được giữ.');return;}
 if(action==='use-reference-numbers'){if(!requireIdle())return;const reference=state.decks.find(deck=>deck.id===REFERENCE_DECK_ID);if(!reference){toast('Chưa có bộ số tham chiếu trên thiết bị này.');return;}state.selectedDeckId=reference.id;Object.assign(state.settings,{subject:'all',type:'all',section:'all'});save();closeModal();angle=0;render();toast('Đã chọn bộ số tham chiếu 42 câu. Học sinh làm theo đúng đề cương giấy.');return;}
 if(action==='wheel-map'){openModal({name:'wheel-map'});return;}
 if(action==='preview-live-question'){if(modal?.name==='bank-readonly'){modal.selectedId=el.dataset.id;renderModal();}return;}
 if(action==='choose-question'){const s=session();if(s.phase==='event'&&s.event?.id==='choose'&&questions().some(function(q){return q.id===el.dataset.id;})){s.choiceId=el.dataset.id;save();render();}return;}
 if(action==='classes'){openClasses();return;}
 if(action==='new-class'){openClasses(null);return;}
 if(action==='edit-class'){openClasses(el.dataset.id);return;}
 if(action==='select-class'){
  if(!requireIdle())return;
  const target=state.classes.find(c=>c.id===el.dataset.id);
  if(!target){toast('Không tìm thấy lớp này trong danh sách.');return;}
  if(!selectClassSafely(state,target.id,save))return;
  closeModal();render();toast('Đã chuyển sang '+target.name+' · dữ liệu các lớp khác giữ nguyên.');return;
 }
 if(action==='save-class'){saveClass();return;}
 if(action==='delete-class'){
  if(!requireIdle())return;
  if(state.classes.length<=1){toast('Hãy tạo một lớp khác trước khi xóa lớp cuối cùng.');return;}
  const c=state.classes.find(function(x){return x.id===modal.classId;});
  if(!c)return;
  if(!canEditClassRoster(state,c.id)){toast('Lớp này còn lượt dang dở. Hãy kết thúc lượt trước khi xóa.');return;}
  if(!confirm('Xóa vĩnh viễn '+c.name+' cùng điểm, lịch sử và sổ KTTX của riêng lớp này? Hãy tải bản sao nếu cần lưu trước khi xóa.'))return;
  if(!applyClassChange(state,()=>{
   state.classes=state.classes.filter(x=>x.id!==c.id);
   delete state.sessions[c.id];
   if(state.kttx)state.kttx=removeAssessmentClass(state.kttx,c.id);
   if(state.selectedClassId===c.id)state.selectedClassId=state.classes[0].id;
  },save))return;
  openClasses();render();toast('Đã xóa riêng '+c.name+'; dữ liệu các lớp khác được giữ.');return;
 }
 if(action==='bank'){openBank();return;}
 if(action==='wheel-slots'){openSlots();return;}
 if(action==='cancel-slots'){if(modal?.parent){modal=modal.parent;renderModal();}else closeModal();return;}
 if(action==='preview-slots'){previewSlots();return;}
 if(action==='add-preview-slots'){addPreviewSlots();return;}
 if(action==='save-slots'){saveSlots();return;}
 if(action==='slot-examples'){
  if(modal?.name!=='wheel-slots')return;syncSlotText();
  const defaults=defaultWheelSlots(modal.draft.questions),merged=mergeSlotDraft(modal.draft.wheelSlots,defaults.slots);
  modal.draft.wheelSlots=merged.slots;modal.slotError='';modal.slotMessage='Đã thêm '+merged.added+' tổ hợp hợp lệ'+(merged.duplicates?' · '+merged.duplicates+' ô đã có được giữ nguyên':'')+(defaults.skipped.length?' · bỏ qua '+defaults.skipped.length+' mẫu có câu thiếu, đang tắt hoặc số bị trùng giữa các phần':'')+'. Bấm Lưu để áp dụng.';renderModal();return;
 }
 if(action==='enable-all-slots'||action==='disable-all-slots'){if(modal?.name!=='wheel-slots')return;syncSlotText();modal.draft.wheelSlots.forEach(slot=>{slot.enabled=action==='enable-all-slots';});renderModal();return;}
 if(action==='delete-slot'){if(modal?.name!=='wheel-slots')return;syncSlotText();modal.draft.wheelSlots=modal.draft.wheelSlots.filter(slot=>slot.id!==el.dataset.id);if(modal.slotEditingId===el.dataset.id){modal.slotEditingId=null;modal.slotText='';modal.slotPreview=null;}renderModal();return;}
 if(action==='edit-slot'){
  if(modal?.name!=='wheel-slots')return;
  const slot=modal.draft.wheelSlots.find(x=>x.id===el.dataset.id);if(!slot)return;
  const qs=slot.questionIds.map(id=>modal.draft.questions.find(q=>q.id===id)).filter(Boolean);
  modal.slotText=qs.length===slot.questionIds.length?formatSlotLabel(qs):slot.label||'';modal.slotType='all';modal.slotSubject=new Set(qs.map(q=>q.subject)).size===1?qs[0].subject:'all';modal.slotSection=new Set(qs.map(questionScopeKey)).size===1?questionScopeKey(qs[0]):'all';modal.slotEditingId=slot.id;modal.slotPreview=null;modal.slotError='';modal.slotMessage='Đang sửa một ô. Chỉnh dòng bên trên, Xem trước rồi Thêm vào bản nháp để giữ mã ô cũ.';renderModal();$('#slot-text')?.focus();return;
 }
 if(action==='save-bank'){saveBank();return;}
 if(action==='merge-reference'){if(!modal?.mergePreview?.canMerge)return;if(!$('#confirm-reference-document')?.checked){toast('Cần đối chiếu và xác nhận đúng tài liệu trước khi ghép nội dung.');return;}const incomingId=modal.draft.id;modal.draft=prepareDeck(mergeReferenceContent(modal.referenceCandidate,modal.draft,{confirmed:true}));if(sourceUrls.has(incomingId))sourceUrls.set(modal.draft.id,sourceUrls.get(incomingId));modal.referenceCandidate=null;modal.mergePreview=null;renderModal();toast('Đã ghép nội dung vào đúng mã 42 câu. Xem lại rồi bấm Lưu bộ câu hỏi.');return;}
 if(action==='choose-file'){$('#syllabus-file').click();return;}
 if(action==='paste-syllabus'){const parent=modal;parent.draft.title=$('#deck-name').value;openModal({name:'paste',parent});return;}
 if(action==='cancel-paste'){modal=modal.parent;renderModal();return;}
 if(action==='parse-text'){
  const content=$('#syllabus-text').value.trim();if(!content){toast('Hãy dán nội dung đề cương.');return;}
  const data=parsePastedSyllabus(content);if(!data.questions.length){toast('Chưa tìm thấy câu. Hãy bắt đầu từng câu bằng “Câu 1.”, “Câu 2.”…');return;}
  const parent=modal.parent;parent.draft=prepareDeck({...data,id:uid(),title:data.title||'Đề cương đã dán',pages:1,filename:'Nội dung đã dán',createdAt:Date.now()});modal=parent;renderModal();return;
 }
 if(action==='more-questions'){modal.limit=(modal.limit||60)+60;refreshBankList();return;}
 if(action==='select-all-questions'){modal.draft.questions.forEach(function(q){q.enabled=true;q.disabled=false;});refreshBankList();refreshBankCounts();return;}
 if(action==='edit-question'||action==='add-question'){
  modal.draft.title=$('#deck-name').value;
  const q=action==='edit-question'?copy(modal.draft.questions.find(function(x){return x.id===el.dataset.id;})):{id:uid(),deckId:modal.draft.id,type:'essay',number:modal.draft.questions.length+1,sourceNumber:modal.draft.questions.length+1,sectionLabel:'',subject:'history',prompt:'',options:[],statements:[],answerText:'',correctOption:null,sourcePage:1,sourceEndPage:1,needsReview:true,issues:[],enabled:true};
  openModal({name:'edit',question:q,parent:modal,isNew:action==='add-question'});return;
 }
 if(action==='cancel-edit'){modal=modal.parent;renderModal();return;}
 if(action==='save-question'){
  const q=syncEditor();if(!q.prompt&&!q.referenceOnly){toast('Hãy nhập nội dung câu hỏi.');return;}if(q.prompt)q.referenceOnly=false;
  if(!Number.isInteger(q.sourceNumber)||q.sourceNumber<1||q.sourceNumber>1000000){toast('Số câu gốc phải là số nguyên từ 1 đến 1.000.000.');return;}
  if(!q.referenceOnly&&q.type==='mcq'&&q.options.some(function(o){return !o.text;})){toast('Hãy nhập đủ bốn lựa chọn A–D.');return;}
  if(!q.referenceOnly&&q.type==='tf'&&!q.statements.length){toast('Hãy nhập ít nhất một nhận định Đúng/Sai.');return;}
  const unresolvedAnswers=q.type==='tf'&&q.statements.some(x=>x.answer===null);if(q.teacherClarifiedD){q.issues=q.issues||[];if(unresolvedAnswers&&!q.issues.includes('Một số ý Đúng/Sai chưa được xác nhận đáp án.'))q.issues.push('Một số ý Đúng/Sai chưa được xác nhận đáp án.');q.needsReview=unresolvedAnswers||q.issues.length>0||(q.manualReviewStatements||[]).length>0||(q.manualReviewStatementIds||[]).length>0;}else{q.needsReview=unresolvedAnswers;q.issues=q.needsReview?['Một số ý Đúng/Sai chưa được xác nhận đáp án.']:[];}const parent=modal.parent;
  const idx=parent.draft.questions.findIndex(function(x){return x.id===q.id;});if(idx<0)parent.draft.questions.push(q);else parent.draft.questions[idx]=q;
  modal=parent;renderModal();return;
 }
 if(action==='delete-question'){const parent=modal.parent;parent.draft.questions=parent.draft.questions.filter(function(q){return q.id!==modal.question.id;});modal=parent;renderModal();return;}
 if(action==='sound'){state.settings.sound=!state.settings.sound;setSoundEnabled(state.settings.sound);save();if(!spinning)render();else{el.innerHTML=icon(state.settings.sound?'volume':'mute');el.setAttribute('aria-label',state.settings.sound?'Tắt âm thanh':'Bật âm thanh');el.title=state.settings.sound?'Tắt âm thanh':'Bật âm thanh';}return;}
 if(action==='present'){state.settings.tv=!state.settings.tv;save();applyPresentation();if(!spinning)render();else{el.setAttribute('aria-pressed',String(state.settings.tv));requestAnimationFrame(measureWheel);}return;}
 if(action==='fullscreen'){
  autoFullscreenTried=true;
  try{if(document.fullscreenElement)await document.exitFullscreen();else if(document.documentElement.requestFullscreen)await document.documentElement.requestFullscreen();else toast('Trình duyệt này không hỗ trợ nút toàn màn hình. Bạn có thể dùng F11 trên máy tính.');}catch{toast('Chưa bật được toàn màn hình. Bạn có thể dùng F11 trên máy tính.');}return;
 }
 if(action==='settings'){if(spinning){toast('Bạn có thể bỏ qua hiệu ứng để mở cài đặt. Kết quả quay vẫn được giữ nguyên.');return;}openModal({name:'settings'});return;}
 if(action==='save-settings'){
  if(spinning)return;if(!locked()){state.settings.packSize=Number($('#pack-size').value);state.settings.events=$('#events-toggle').checked;}
  state.settings.sound=$('#sound-toggle').checked;state.settings.textSize=$('#text-size').value;state.settings.motion=$('#motion-level').value;state.settings.spinSpeed=$('#spin-speed').value;save();closeModal();render();toast('Đã lưu cỡ chữ, hiệu ứng và cài đặt buổi ôn tập.');return;
 }
 if(action==='rules'){openModal({name:'rules'});return;}
 if(action==='history'){openModal({name:'history'});return;}
 if(action==='summary'){openModal({name:'summary'});return;}
 if(action==='continue-event'){continueEvent();return;}
 if(action==='toggle-answer'){if(session().phase!=='question')return;session().showAnswer=!session().showAnswer;save();render();return;}
 if(action==='scroll-stimulus'){$('.question-scroll')?.scrollTo({top:0,behavior:state.settings.motion==='reduced'?'auto':'smooth'});return;}
 if(action==='grade-correct'){grade(1);return;}
 if(action==='grade-incorrect'){grade(0);return;}
 if(action==='repair-done'){
  finishTask(el.dataset.id||session().result?.taskId,'done');return;
 }
 if(action==='waive-task'){finishTask(el.dataset.id,'waived');return;}
 if(action==='tasks'){openModal({name:'tasks'});return;}
 if(action==='next-turn'){const s=session();if(s.phase!=='result'||spinning)return;s.phase='idle';s.selectedId=null;s.queue=[];s.grades=[];s.event=null;s.result=null;s.choiceId=null;s.showAnswer=false;s.round++;save();angle=0;render();return;}
 if(action==='undo'){
  if(spinning)return;const s=session(),prev=s.history.pop();if(!prev){toast('Chưa có lượt để hoàn tác.');return;}
  const history=s.history;state.sessions[getClass().id]={...prev,history};save();angle=0;render();toast('Đã hoàn tác cả lượt, điểm và hiệu ứng.');return;
 }
 if(action==='reset'){
  if(spinning)return;if(!confirm('Bắt đầu ván mới cho '+getClass().name+'? Danh sách lớp và đề cương vẫn được giữ.'))return;
  const reference=state.decks.find(deck=>deck.id==='reference-lsdl7-hk1-2627');if(reference&&demoDeck()){state.selectedDeckId=reference.id;state.settings.subject='all';state.settings.type='all';state.settings.section='all';}
  const previous=session(),next=newSession(getClass().students);state.kttx=syncAssessmentSession(state.kttx,{classId:getClass().id,previous,next});state.sessions[getClass().id]=next;save();closeModal();angle=0;render();toast('Đã mở ván mới. Bài chưa chốt đã hủy; các điểm KTTX đã chốt vẫn được giữ.');return;
 }
 if(action==='upgrade-v3'){if(spinning)return;openModal({name:'upgrade-v3'});return;}
 if(action==='confirm-upgrade-v3'){downloadBackup();const reference=state.decks.find(deck=>deck.id==='reference-lsdl7-hk1-2627');if(reference&&demoDeck()){state.selectedDeckId=reference.id;state.settings.subject='all';state.settings.type='all';state.settings.section='all';}const previous=session(),next=newSession(getClass().students);state.kttx=syncAssessmentSession(state.kttx,{classId:getClass().id,previous,next});state.sessions[getClass().id]=next;state.settings.spinSpeed='cinematic';state.settings.boardMode=true;save();closeModal();render();toast('Đã mở ván V5. Bản sao ván cũ đã được tải về.');return;}
 if(action==='backup'){downloadBackup();return;}
 if(action==='restore'){if(requireIdle())$('#backup-file').click();return;}
 }catch(error){console.error(error);toast(error.message||'Thao tác chưa hoàn tất. Hãy thử lại.');}
});
document.addEventListener('input',function(event){
 const el=event.target;if(el.id==='class-names'){modal.rowEdits={};modal.matches={};updateRosterPreview();}
 
 if(el.id==='v63-safe-search'&&modal?.name==='safe-roster'){
  modal.safeSearch=el.value;
  const query=fold(el.value).trim();
  let count=0;
  document.querySelectorAll('.v63-safe-entry').forEach(row=>{
   const visible=!query||(row.dataset.search||'').includes(query);
   row.hidden=!visible;if(visible)count++;
  });
  const status=$('#v63-safe-match');
  if(status)status.textContent=query?count+' học sinh khớp tên':'';
 }

 if(el.id==='v62-chat-search'&&modal?.name==='teacher-roster'){
  const query=el.value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[đĐ]/g,'d').toLocaleLowerCase('vi-VN').trim();
  let shown=0;
  document.querySelectorAll('.v6-roster-row').forEach(row=>{
    const match=!query||(row.dataset.search||'').includes(query);
    row.hidden=!match;if(match)shown++;
  });
  const count=$('#v62-chat-count');
  if(count)count.textContent=query?shown+' học sinh khớp tên · chọn đúng nút ×3 ở dòng cần xử lý.':'Chọn đúng người trong danh sách bên dưới. ×3 tăng vé tên, không trừ KTTX.';
 }
 if(modal?.name==='v5-kttx-review'&&el.classList.contains('v5-review-criterion-input')){const row=currentAssessmentRows().find(item=>item.id===modal.entryId);if(row){const total=row.criteria.reduce((sum,item,index)=>sum+(Number($('#v5-review-criterion-'+index)?.value)||0),0),output=$('#v5-review-sum');if(output)output.textContent=assessmentNumber(total)+' / '+assessmentNumber(row.maxPoints);}}
 if(state&&session().rulesVersion===3)v3.input(el);
 if(/^statement-\d+$/.test(el.id)){const answer=$('#statement-answer-'+el.id.split('-')[1]);if(answer)answer.value='';}
 if(el.id==='bank-search'){modal.search=el.value;modal.limit=60;refreshBankList();}
 if(el.id==='slot-text'&&modal?.name==='wheel-slots'){modal.slotText=el.value;modal.slotPreview=null;modal.slotError='';const add=$('[data-action="add-preview-slots"]');if(add)add.disabled=true;}
});
document.addEventListener('change',function(event){
 const el=event.target;
 if(v5AdminChange(el))return;
 if(state&&session().rulesVersion===3)v3.change(el);
 if(el.id==='class-select'){if(!requireIdle()){render();return;}state.selectedClassId=el.value;completePendingDraw(session());save();angle=0;render();}
 if(el.id==='subject-filter'||el.id==='type-filter'){if(!requireIdle()){render();return;}state.settings[el.id==='subject-filter'?'subject':'type']=el.value;state.settings.section='all';save();render();}
 if(['modal-subject','modal-type','modal-section'].includes(el.id)&&modal?.name==='filters'){
  modal.filter[el.id.slice(6)]=el.value;if(el.id!=='modal-section')modal.filter.section='all';renderModal();
 }
 if(['slot-type','slot-subject','slot-section'].includes(el.id)&&modal?.name==='wheel-slots'){
  syncSlotText();modal[{ 'slot-type':'slotType','slot-subject':'slotSubject','slot-section':'slotSection'}[el.id]]=el.value;
  if(el.id==='slot-subject')modal.slotSection='all';modal.slotPreview=null;modal.slotError='';renderModal();
 }
 if(el.classList.contains('slot-enabled')&&modal?.name==='wheel-slots'){syncSlotText();const slot=modal.draft.wheelSlots.find(x=>x.id===el.dataset.id);if(slot)slot.enabled=el.checked;renderModal();}
 if(el.classList.contains('slot-weight')&&modal?.name==='wheel-slots'){
  syncSlotText();const slot=modal.draft.wheelSlots.find(x=>x.id===el.dataset.id),value=Number(el.value);if(!slot)return;
  if(!Number.isFinite(value)||value<=0||value>100){toast('Trọng số phải lớn hơn 0 và không vượt quá 100.');el.value=String(slot.weight??1);return;}
  slot.weight=value;renderModal();
 }
 if(el.id==='roster-column'){modal.column=el.value==='auto'?null:el.value.includes(',')?el.value.split(',').map(Number):Number(el.value);modal.rowEdits={};modal.matches={};updateRosterPreview();}
 if(el.classList.contains('attendance-toggle')){modal.presence||={};modal.presence[el.dataset.id]=el.checked;}
 if(el.classList.contains('roster-match')){if(el.value==='?')delete modal.matches[Number(el.dataset.index)];else modal.matches[Number(el.dataset.index)]=el.value;updateRosterPreview();}
 if(el.classList.contains('roster-name-edit')){modal.rowEdits[Number(el.dataset.index)]=el.value.trim();updateRosterPreview();}
 if(el.id==='syllabus-file'){importFile(el.files?.[0]);}
 if(el.id==='backup-file'){restoreBackup(el.files?.[0]);}
 if(el.id==='bank-type'||el.id==='bank-subject'){modal[el.id==='bank-type'?'type':'subject']=el.value;modal.limit=60;refreshBankList();}
 if(el.classList.contains('q-enabled')){const q=modal.draft.questions.find(function(q){return q.id===el.dataset.id;});if(q){q.enabled=el.checked;if(el.checked)q.disabled=false;}refreshBankCounts();}
 if(el.id==='saved-decks'){modal.draft=copy(state.decks.find(function(d){return d.id===el.value;}));modal.search='';modal.type='all';modal.subject='all';modal.error='';renderModal();}
 if(el.id==='edit-type'){
  const q=modal.question;q.prompt=$('#edit-prompt').value;q.subject=$('#edit-subject').value;
  q.sourceNumber=Number($('#edit-source-number').value);q.number=q.sourceNumber;q.sectionLabel=$('#edit-section').value.trim();
  if($('#edit-answer'))q.answerText=$('#edit-answer').value;
  q.type=el.value;q.options=q.type==='mcq'?['A','B','C','D'].map(function(label){return {label,text:''};}):[];q.statements=q.type==='tf'?['a','b','c','d'].map(function(label){return {label,text:'',answer:null};}):[];q.correctOption=null;q.answerText='';q.needsReview=true;renderModal();
 }
});
document.addEventListener('paste',function(event){
 if(event.target.id!=='class-names'||modal?.name!=='classes')return;
 const table=clipboardTableText(event.clipboardData?.getData('text/html'));
 if(table===null)return;
 event.preventDefault();event.target.value=table;modal.column=null;modal.rowEdits={};modal.matches={};updateRosterPreview();
 toast('Đã đọc các hàng và cột trong bảng. Hãy đối chiếu họ tên trước khi lưu.');
});
document.addEventListener('keydown',function(event){
 if(event.key==='Escape'&&modal){if(['edit','wheel-slots','v5-templates','v5-kttx-review'].includes(modal.name)&&modal.parent){modal=modal.parent;renderModal();}else closeModal();return;}
 if(event.code==='Space'&&!event.repeat&&!modal&&!/^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(event.target.tagName)){event.preventDefault();spin();}
 if(event.key==='Tab'&&modal){const focusable=[...document.querySelectorAll('.modal button:not(:disabled),.modal input:not([type=file]),.modal select,.modal textarea,.modal a[href]')].filter(function(el){return el.getClientRects().length;});if(!focusable.length)return;const first=focusable[0],last=focusable.at(-1);if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}}
});
window.addEventListener('resize',measureWheel);
window.addEventListener('storage',function(event){if(event.key!==KEY||event.newValue===lastStoredValue||!state)return;storageConflict=true;stopAudio();if(spinning){if(session().rulesVersion===3)v3.skip();else skipWheel($('#wheel-canvas'));}openModal({name:'storage-conflict'});});
document.addEventListener('fullscreenchange',function(){const el=$('[data-action="fullscreen"]');if(el){el.innerHTML=icon(document.fullscreenElement?'minimize':'fullscreen');el.setAttribute('aria-label',document.fullscreenElement?'Thoát toàn màn hình':'Toàn màn hình');el.title=el.getAttribute('aria-label');}requestAnimationFrame(measureWheel);});
document.addEventListener('visibilitychange',function(){if(document.hidden){stopAudio();if(spinning){revealDuration=180;if(state&&session().rulesVersion===3)v3.skip();else skipWheel($('#wheel-canvas'));}}});
window.addEventListener('beforeunload',function(){stopAudio();if(state)save();});

async function init(){
 $('#app').innerHTML='<div class="loading-screen"><img src="assets/wheel.svg" width="56" height="56" alt=""><div class="spinner"></div><p>Đang mở góc ôn tập của lớp…</p></div>';
 try{
  const raw=localStorage.getItem(KEY);lastStoredValue=raw;let saved;if(raw){try{saved=JSON.parse(raw);}catch{throw new Error('Dữ liệu đã lưu không đọc được. Hãy tải bản dữ liệu để giữ lại trước khi bắt đầu mới.');}}
  if(saved){state=validateState(saved);for(const game of Object.values(state.sessions))game.rulesVersion??=2;}
  else{
   const res=await fetch('assets/reference-deck.json?v=5.1.1');if(!res.ok)throw new Error('Chưa mở được bộ 42 số câu.');
   const deck=prepareDeck(await res.json()),id=uid();
   const students=['Nguyễn Minh An','Trần Ngọc Bình','Lê Ngọc Chi','Phạm Hoàng Duy','Võ Thanh Hà','Đỗ Gia Minh','Bùi Khánh Ngọc','Lê Minh Phong'].map(function(name){return {id:uid(),name};});
   state={version:1,classes:[{id,name:'Lớp 7A · minh họa',students,isDemo:true}],selectedClassId:id,decks:[deck],selectedDeckId:deck.id,sessions:{},settings:{subject:'all',type:'all',section:'all',packSize:2,v3PackSize:2,mixedPack:true,taskMode:'templates',eventShare:.15,eventPreset:'all',v5DefaultsVersion:1,events:true,sound:true,tv:true,tvProfile:'classroom-45',textSize:'very-large',motion:matchMedia('(prefers-reduced-motion: reduce)').matches?'reduced':'full',spinSpeed:'cinematic',boardMode:true,nameMode:'single',questionPreset:'study',musicVolume:25,sfxVolume:50,masterVolume:60}};
  }
  if(!state.decks.some(deck=>deck.id==='reference-lsdl7-hk1-2627')){try{const res=await fetch('assets/reference-deck.json?v=5.1.1');if(res.ok)state.decks.push(prepareDeck(await res.json()));}catch{}}
  const current=state.sessions[state.selectedClassId],reference=state.decks.find(deck=>deck.id==='reference-lsdl7-hk1-2627');
  if(reference&&demoDeck()&&(!current||current.phase==='idle'&&!current.pendingDraw)){state.selectedDeckId=reference.id;state.settings.subject='all';state.settings.type='all';state.settings.section='all';}
  if(current?.rulesVersion===2&&current.phase==='idle'&&!current.pendingDraw&&!current.log?.length&&!current.history?.length&&!current.tasks?.length&&current.round===1&&current.players.every(p=>p.score===10&&!p.answered&&!p.safe&&p.weight===1&&!p.remaining&&!p.shield&&!p.revived)){state.sessions[state.selectedClassId]=newSession(getClass().students);state.settings.spinSpeed='cinematic';}
  applyV5Defaults(state.settings);state.kttx=ensureAssessmentBook(state.kttx);state.settings.boardMode??=true;state.settings.musicVolume??=25;state.settings.sfxVolume??=50;state.settings.masterVolume??=60;
  if(TV_PRESET||state.settings.tvPresetVersion!==1){state.settings.tv=true;state.settings.textSize='very-large';state.settings.tvPresetVersion=1;}
  state.decks.forEach(prepareV5Deck);
  try{const sheet=await fetch('assets/worksheet-calculator-v1.json?v=5.1.1');if(sheet.ok)worksheetAsset=await sheet.json();}catch{}
  const installingWorksheet=state.settings.v5WorksheetInstallVersion!==1&&!!worksheetAsset;
  if(installingWorksheet){
   getDeck().v5WorksheetPending=true;queueFilters(state.settings,ALL_FILTERS,true);state.settings.v5WorksheetInstallVersion=1;
  }
  const expansion=installV51State(state,{locked:true});
  session();const recovered=!!session().pendingDraw;completePendingDraw(session());await loadWheelFonts();save();render();
  for(const status of ['activate','suspense','celebrate','encourage']){const img=new Image();img.src=mascotSource(status);}
  if(recovered)toast('Đã khôi phục đúng kết quả đã lưu.'+(getDeck().v5WorksheetPending||getDeck().v51TemplatesPending?' Các tổ hợp và thẻ V5.1 sẽ áp dụng từ lượt kế tiếp.':' Giáo viên bấm tiếp tục khi sẵn sàng.'));
  else if(expansion.changed)toast(getDeck().v51TemplatesPending?'V5.1 đã sẵn sàng: tổ hợp phong phú, mở toàn đề và 16 loại thẻ từ lượt kế tiếp.':'V5.1 đã mở toàn đề, '+getDeck().taskTemplates.length+' mẫu gói và 16 loại thẻ. Giữ nguyên từng câu đã tắt.');
  else if(installingWorksheet)toast(getDeck().v5WorksheetPending?'Phiếu máy tính sẽ áp dụng từ lượt kế tiếp.':'Đã thêm phiếu 14 nguồn, giữ nguyên số câu; vòng gói đã mở đa dạng toàn đề.');
 }catch(error){state=undefined;$('#app').innerHTML='<div class="loading-screen"><h2>Chưa mở được lớp học</h2><p>'+esc(error.message)+'</p>'+button('recover-download','Tải dữ liệu để khôi phục','primary-button')+' '+button('recover-reset','Bắt đầu mới')+'</div>';}
}
init();
