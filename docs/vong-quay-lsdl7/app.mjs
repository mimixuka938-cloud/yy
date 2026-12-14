import {parseRoster,makePlayers,eligiblePlayers,pickWeighted,advanceDraw,settleTurn,resetPlayers,uid,normalizeWeightsForPool} from './core.mjs';
import {validateState} from './validation.mjs';
import {parseSyllabus,parsePastedSyllabus} from './parser.mjs';
import {readPdf} from './pdf-reader.mjs';
import {icon,esc,fold,initials,TYPE_LABELS,SUBJECT_LABELS,qlabel,optionsHtml} from './ui.mjs';
import {drawWheel,animateWheel,random,tone} from './wheel.mjs';

const KEY='vong-quay-lop-hoc.v1';
const $=function(s){return document.querySelector(s);};
const copy=function(v){return structuredClone(v);};
let state,modal=null,spinning=false,entries=[],angle=0,toastTimer,storageFailed=false,gradeAt=0;
const sourceUrls=new Map();
const EVENTS=[
 {id:'double',label:'Nhân tên ×2',weight:7,color:'#eea0bc',title:'Hai cái bóng!',description:'Tên bạn nhân đôi nếu chưa vượt qua gói câu hỏi. Trả lời đạt để hóa giải.',multiplier:2},
 {id:'quad',label:'Nhân tên ×4',weight:4,color:'#c49ae6',title:'Bốn cái bóng!',description:'Tên bạn nhân bốn, tối đa 8 ô. Hiệu ứng thay phần trừ điểm sai trong lượt này.',multiplier:4},
 {id:'oct',label:'Nhân tên ×8',weight:1,color:'#b999df',title:'Tám cái bóng!',description:'Một biến cố hiếm! Trả lời đạt để hóa giải. Nếu chưa đạt, hiệu ứng giữ trong một lượt đủ điều kiện.',multiplier:8},
 {id:'lucky',label:'May mắn',weight:5,color:'#f4d67f',title:'May mắn ghé thăm!',description:'Bạn được miễn lượt này và nghỉ thêm một lượt quay tên. Điểm giữ nguyên.'},
 {id:'choose',label:'Tự chọn câu',weight:5,color:'#9ecfb8',title:'Chọn cửa của bạn',description:'Chọn một câu trong đề cương để bắt đầu gói câu hỏi.'},
 {id:'shield',label:'Lá chắn',weight:3,color:'#97c7db',title:'Nhận một lá chắn',description:'Lá chắn giúp chặn một lần nhân tên sau này. Bây giờ, cùng trả lời câu hỏi.'},
 {id:'revive',label:'Hồi sinh',weight:2,color:'#d4b3e4',title:'Cổng hồi sinh mở ra',description:'Một bạn đã an toàn quay lại với 1 ô tên. Bạn tiếp tục nhận câu hỏi của mình.'},
 {id:'repair',label:'Viết đúng 30 lần',weight:3,color:'#efba90',title:'Thử thách sửa lỗi',description:'Nếu có câu chưa đúng, viết lại một từ khóa đã sửa đúng 30 lần, tối đa 2 phút. Nhiệm vụ thay phần trừ điểm sai.'}
];

function toast(message){clearTimeout(toastTimer);const el=$('#toast');el.textContent=message;el.classList.add('show');toastTimer=setTimeout(function(){el.classList.remove('show');},3800);}
function save(){try{localStorage.setItem(KEY,JSON.stringify(state));storageFailed=false;return true;}catch{storageFailed=true;toast('Chưa lưu được trên thiết bị này. Hãy tải bản sao trong phần Cài đặt.');return false;}}
function getClass(){return state.classes.find(function(c){return c.id===state.selectedClassId;})||state.classes[0];}
function getDeck(){return state.decks.find(function(d){return d.id===state.selectedDeckId;})||state.decks[0];}
function newSession(students){const players=makePlayers(students.map(function(s){return s.name;})).map(function(p,i){return {...p,id:students[i].id};});return {players,phase:'idle',selectedId:null,round:1,queue:[],grades:[],questionIndex:0,result:null,event:null,multiplier:1,waiveWrongPenalty:false,repair:false,history:[],log:[],revivalCount:0,tasks:[],pendingDraw:null};}
function session(){const c=getClass();if(!state.sessions[c.id])state.sessions[c.id]=newSession(c.students);return state.sessions[c.id];}
function player(){return session().players.find(function(p){return p.id===session().selectedId;});}
function questions(){return (getDeck()?.questions||[]).filter(function(q){return q.enabled!==false&&(state.settings.subject==='all'||q.subject===state.settings.subject)&&(state.settings.type==='all'||q.type===state.settings.type);});}
function locked(){return spinning||!['idle','result'].includes(session().phase);}
function requireIdle(){if(locked()){toast('Hãy hoàn thành lượt đang chơi trước khi đổi lớp hoặc đề cương.');return false;}return true;}
function snapshotTurn(){const s=session();const snapshot=copy(s);snapshot.history=[];s.history.push(snapshot);if(s.history.length>12)s.history.shift();}
function nameEntries(){const s=session();const eligible=eligiblePlayers(normalizeWeightsForPool(s.players));const list=[];for(let ticket=0;ticket<8;ticket++)for(const p of eligible)if(ticket<p.weight)list.push({id:p.id+'-ticket-'+ticket,playerId:p.id,label:p.name.split(/\s+/).slice(-2).join(' '),weight:1,colorIndex:s.players.findIndex(function(x){return x.id===p.id;})});return list;}
function questionEntries(){
 const qs=questions(),s=session();
 let events=state.settings.events?EVENTS.filter(function(e){if(e.id==='revive')return s.revivalCount<3&&s.players.some(function(p){return p.safe&&p.revived<1;});if(e.id==='repair')return !(s.tasks||[]).some(function(t){return t.playerId===s.selectedId;});if(e.id==='oct')return eligiblePlayers(s.players).length>=10&&!s.octUsed;return true;}):[];
 const eventTotal=events.reduce(function(n,e){return n+e.weight;},0);
 const list=qs.map(function(q,i){return {id:q.id,kind:'question',label:qlabel(q),weight:(events.length?70:100)/Math.max(qs.length,1),colorIndex:q.subject==='history'?i%4:(i+3)%8};});
 events.forEach(function(e){list.push({...e,kind:'event',weight:30*e.weight/eventTotal});});
 return list;
}
function button(action,label,kind='outline-button',extra=''){return '<button class="'+kind+'" data-action="'+action+'" '+extra+'>'+label+'</button>';}
function selectOptions(values,value){return optionsHtml(values,value);}
function closeModal(){modal=null;$('#overlay-root').innerHTML='';document.body.classList.remove('modal-open');}
function openModal(m){modal=m;renderModal();document.body.classList.add('modal-open');setTimeout(function(){const focus=$('#overlay-root input:not([type=file])')||$('#overlay-root button');focus?.focus();},30);}

function render(){
 const c=getClass(),s=session(),deck=getDeck(),safe=s.players.filter(function(p){return p.safe;}).length;
 const ready=s.players.length-safe;
 $('#app').innerHTML=
 '<header class="topbar"><div class="brand"><img src="assets/wheel.svg" alt=""><div><strong>Vòng quay tử thần</strong><small>Mỗi lượt quay, thêm một lần nhớ bài.</small></div></div>'+
 '<nav class="nav" aria-label="Điều hướng"><button class="active" data-action="home">'+icon('wheel')+'Vòng quay</button><button data-action="classes">'+icon('users')+'Lớp học</button><button data-action="bank">'+icon('book')+'Đề cương</button></nav>'+
 '<div class="top-actions"><span class="save-note">'+icon('check')+(storageFailed?'Chưa lưu':'Lưu trên thiết bị')+'</span>'+
 button('sound',icon(state.settings.sound?'volume':'mute'),'icon-button','aria-label="'+(state.settings.sound?'Tắt âm thanh':'Bật âm thanh')+'" title="'+(state.settings.sound?'Tắt âm thanh':'Bật âm thanh')+'"')+
 button('present',icon('fullscreen')+'<span class="tv-label">'+(document.body.classList.contains('presenting')?'Thoát TV':'TV chữ lớn')+'</span>','icon-button tv-button','aria-label="Chế độ TV chữ lớn" title="Chế độ TV chữ lớn"')+
 button('settings',icon('settings'),'icon-button','aria-label="Cài đặt" title="Cài đặt"')+'</div></header>'+
 '<main class="workspace"><div class="workspace-heading"><div><div class="eyebrow">GÓC ÔN TẬP · LỊCH SỬ & ĐỊA LÍ 7</div><h1>Sẵn sàng thử vận may?</h1><p>Chọn một bạn. Mở một câu hỏi. Cùng nhau qua ải.</p></div>'+
 '<div class="status-chips"><span class="pill purple">'+icon('users')+ready+' trong vòng</span><span class="pill green">'+icon('shield')+safe+' an toàn</span></div></div>'+
 '<div class="game-layout"><aside class="sidebar"><section class="panel panel-pad class-panel"><div class="section-heading"><h3>'+icon('users')+'Lớp của bạn</h3>'+button('classes','Quản lý','text-button')+'</div>'+
 '<label class="hidden" for="class-select">Lớp đang chơi</label><select id="class-select" class="select" '+(locked()?'disabled':'')+'>'+selectOptions(state.classes.map(function(x){return [x.id,x.name];}),c.id)+'</select>'+
 '<div class="class-mini"><small>'+s.players.length+' học sinh'+(c.isDemo?' · danh sách mẫu':'')+'</small>'+button('classes',icon('edit')+' Dán danh sách','text-button')+'</div>'+
 '<div class="roster-list">'+s.players.map(function(p){return '<div class="student '+(p.safe?'safe':'')+'"><span class="avatar">'+(p.safe?icon('check'):esc(initials(p.name)))+'</span><span class="student-name" title="'+esc(p.name)+'">'+esc(p.name)+'</span><span class="weight '+(p.weight>1?'strong':'')+'">'+(p.safe?'Đạt':p.cooldown>0?'Nghỉ':p.weight>1?'×'+p.weight:'')+'</span><span class="score" title="Điểm trò chơi">'+p.score+'đ</span></div>';}).join('')+'</div>'+
 '<div class="mini-actions">'+button('new-class',icon('plus')+' Thêm lớp','text-button')+button('reset','Ván mới','text-button')+'</div></section>'+
 '<section class="panel panel-pad deck-panel"><div class="section-heading"><h3>'+icon('book')+'Đề cương</h3>'+button('bank','Thay đổi','text-button')+'</div>'+
 '<div class="row"><span class="deck-icon">'+icon('file')+'</span><div class="grow"><div class="deck-title">'+esc(deck?.title||'Chưa có đề cương')+'</div><div class="deck-meta">'+(deck?deck.questions.length+' câu · '+(deck.pages?deck.pages+' trang':'Nội dung đã nhập'):'Tải PDF để tự nhận diện câu hỏi')+'</div></div></div>'+
 '<div class="filters"><select class="select" id="subject-filter" aria-label="Lọc môn" '+(locked()?'disabled':'')+'>'+selectOptions([['all','Cả hai môn'],['history','Lịch sử'],['geography','Địa lí']],state.settings.subject)+'</select>'+
 '<select class="select" id="type-filter" aria-label="Lọc dạng câu" '+(locked()?'disabled':'')+'>'+selectOptions([['all','Mọi dạng câu'],...Object.entries(TYPE_LABELS)],state.settings.type)+'</select></div>'+
 '<div class="link-line"><span class="muted">Sẵn sàng để quay</span><strong>'+questions().length+' câu</strong></div>'+
 '</section></aside><section id="stage" class="panel stage">'+renderStage()+'</section></div>'+
 '<footer class="page-footer"><span>'+icon('save')+' Danh sách lớp và đề cương được giữ trên trình duyệt này.</span><div class="row">'+button('backup','Tải bản sao','text-button')+button('rules','Luật chơi','text-button')+'</div></footer></main>';
 const canvas=$('#wheel-canvas');
 if(canvas){entries=(s.phase==='namesDone'?questionEntries():nameEntries());drawWheel(canvas,entries,angle);}
}
function stageHeader(){
 const s=session(),step=s.phase==='idle'?1:2;
 return '<div class="stage-header"><div class="steps"><span class="step '+(step===1?'active':'complete')+'"><b>'+(step===1?'1':icon('check'))+'</b>Chọn bạn</span><span class="step-divider"></span><span class="step '+(step===2?'active':'')+'"><b>2</b>Nhận câu hỏi</span></div><span class="round-label">LƯỢT '+String(session().round).padStart(2,'0')+'</span></div>';
}
function stageFooter(){return '<div class="stage-footer"><span>'+icon('shield')+' Đúng trên 50% để an toàn</span><div class="row">'+button('tasks','Sửa lỗi'+((session().tasks||[]).filter(function(t){return t.status==='pending';}).length?' ('+(session().tasks||[]).filter(function(t){return t.status==='pending';}).length+')':''),'text-button')+button('undo',icon('undo')+' Hoàn tác','text-button',''+(!session().history.length||spinning?'disabled':''))+button('history',icon('history')+' Lịch sử','text-button')+'</div></div>';}
function renderStage(){
 const s=session(),p=player();
 if(s.players.length&&s.players.every(function(x){return x.safe;})&&s.phase==='idle')return stageHeader()+'<div class="result-view"><div class="result-icon success">'+icon('trophy')+'</div><h2>Cả lớp đã qua ải!</h2><p>Một lượt quay, nhiều điều được nhớ lại. Cùng xem thành tích của lớp nhé.</p>'+button('summary','Xem tổng kết','primary-button')+' '+button('reset','Chơi ván mới')+'</div>'+stageFooter();
 if(s.phase==='question')return stageHeader()+renderQuestion()+stageFooter();
 if(s.phase==='event')return stageHeader()+renderEvent()+stageFooter();
 if(s.phase==='result')return stageHeader()+renderResult()+stageFooter();
 const names=s.phase==='idle',disabled=spinning||!s.players.length||!questions().length;
 return stageHeader()+'<h2 class="wheel-title">'+(names?'Ai sẽ mở màn?':'Câu hỏi nào đang chờ bạn?')+'</h2><p class="wheel-subtitle">'+(names?'Một chút may mắn, một chút kiến thức.':'<span class="selected-name">'+esc(p?.name||'bạn')+'</span><span class="turn-detail"> · '+state.settings.packSize+' câu trong lượt này</span>')+'</p>'+
 '<div class="wheel-wrap"><span class="spark a">✦</span><span class="spark b">✧</span><span class="spark c">✦</span><div class="wheel-pointer"><svg viewBox="0 0 30 36"><path d="M2 3h26L15 32z"/></svg></div><canvas id="wheel-canvas" aria-label="'+(names?'Vòng quay chọn học sinh':'Vòng quay câu hỏi và biến cố')+'"></canvas><button class="wheel-hub" data-action="spin" '+(disabled?'disabled':'')+'>QUAY<small>SỐ PHẬN</small></button></div>'+
 '<div class="spin-controls">'+button('spin',icon('wheel')+(spinning?'Đang quay…':names?'Quay chọn bạn':'Quay câu hỏi'),'primary-button wide',disabled?'disabled':'')+'<span class="keyboard-hint">Nhấn <kbd>Space</kbd> để quay · Chúc bạn may mắn!</span></div>'+(!questions().length?'<p class="help" style="text-align:center">Chọn hoặc tải đề cương có câu hỏi phù hợp để bắt đầu.</p>':'')+stageFooter();
}
function renderQuestion(){
 const s=session(),q=s.queue[s.questionIndex];
 if(!q)return '<div class="empty-state">Chưa có câu hỏi. Hãy hoàn tác lượt và chọn lại đề cương.</div>';
 return '<div class="question-area"><div class="question-progress"><span class="selected-name">'+esc(player()?.name)+'</span><span class="turn-detail"> · Câu '+(s.questionIndex+1)+' / '+s.queue.length+'</span></div>'+
 '<div class="row wrap question-head"><span class="pill purple">'+esc(SUBJECT_LABELS[q.subject])+'</span><span class="pill">'+esc(TYPE_LABELS[q.type])+'</span><span class="muted small">'+esc(qlabel(q))+' · Trang '+q.sourcePage+'</span></div>'+
 '<div class="question-scroll" tabindex="0" aria-label="Nội dung câu hỏi, có thể cuộn"><div class="question-prompt">'+esc(q.prompt)+'</div>'+
 (q.type==='mcq'&&q.options?.length?'<div class="options">'+q.options.map(function(o){return '<div class="option"><b>'+esc(o.label)+'</b><span>'+esc(o.text)+'</span></div>';}).join('')+'</div>':'')+
 (q.type==='tf'&&q.statements?.length?q.statements.map(function(x){return '<div class="statement"><strong>'+esc(x.label)+')</strong> '+esc(x.text)+'</div>';}).join(''):'')+
 (s.showAnswer?'<div class="answer-box"><strong>Đáp án từ tài liệu</strong>\n'+esc(answerDisplay(q)||'Chưa có đáp án trong tài liệu. Giáo viên đối chiếu và chấm trực tiếp.')+'</div>':'')+'</div>'+
 '<div class="question-actions">'+button('grade-correct',icon('check')+' Đúng','grade-button correct')+button('grade-incorrect',icon('close')+' Chưa đúng','grade-button incorrect')+'<span class="grow"></span>'+button('toggle-answer',icon('eye')+(s.showAnswer?' Ẩn đáp án':' Xem đáp án'),'answer-toggle')+'</div>'+
 '<p class="help">Giáo viên chấm câu trả lời. Điểm chỉ dùng trong trò chơi.</p></div>';
}
function answerDisplay(q){
 if(q.type==='mcq'&&q.correctOption){const o=q.options.find(function(o){return o.label===q.correctOption;});return q.correctOption+(o?' · '+o.text:'');}
 return q.answerText||'';
}
function renderEvent(){
 const s=session(),event=s.event;
 return '<div class="result-view"><div class="result-icon">'+icon(event.id==='shield'?'shield':'spark')+'</div><span class="pill purple">BIẾN CỐ VUI</span><h2 style="margin-top:15px">'+esc(event.title)+'</h2><p>'+esc(event.description)+'</p>'+
 (s.eventMessage?'<div class="notice" style="max-width:470px;margin:0 auto 22px">'+esc(s.eventMessage)+'</div>':'')+
 (event.id==='choose'?'<div style="max-width:480px;margin:0 auto 22px"><label class="field-label" for="choose-question">Câu bạn muốn trả lời</label><select id="choose-question" class="select">'+questions().map(function(q){return '<option value="'+esc(q.id)+'">'+esc(qlabel(q)+' · '+q.prompt.slice(0,65))+'</option>';}).join('')+'</select></div>':'')+
 button('continue-event',event.id==='lucky'?'Nhận may mắn':'Tiếp tục trả lời','primary-button')+'</div>';
}
function renderResult(){
 const s=session(),r=s.result||{},p=player(),lucky=r.lucky;
 const title=lucky?'Hẹn bạn ở lượt sau!':r.safe?'Bạn đã an toàn!':'Thêm một cơ hội nhé!';
 return '<div class="result-view"><div class="result-icon '+(r.safe?'success':'')+'">'+icon(lucky?'spark':r.safe?'shield':'book')+'</div><div class="muted small" style="margin-bottom:9px">'+esc(p?.name)+'</div><h2>'+title+'</h2><p>'+(lucky?'Lượt này được miễn. Tên bạn sẽ quay lại sau một lượt nghỉ.':r.safe?'Toàn bộ ô tên của bạn đã được đưa ra khỏi vòng quay.':'Bạn nghỉ một lượt rồi trở lại. Cùng xem lại các ý chưa nhớ nhé.')+'</p>'+
 (!lucky?'<div class="result-stats"><div class="stat-card"><strong>'+r.correct+'/'+r.total+'</strong><span>Câu trả lời đúng</span></div><div class="stat-card"><strong>'+(r.delta>=0?'+':'')+r.delta+'</strong><span>Điểm lượt này</span></div><div class="stat-card"><strong>'+p?.score+'</strong><span>Tổng điểm game</span></div></div>':'')+
 (!r.safe&&p?.weight>1?'<p><span class="pill purple">Tên bạn có '+p.weight+' ô · còn '+p.remaining+' lượt đủ điều kiện</span></p>':'')+
 (r.repairNeeded?'<div class="task-box"><strong>Viết đúng 30 lần</strong><p class="small">Chọn một từ khóa đã sửa đúng; tối đa 2 phút. Nhiệm vụ được giữ trong mục Sửa lỗi khi chuyển lượt.</p>'+(r.repairDone?'<span class="pill green">'+icon('check')+' Đã xử lý · +'+(r.repairAwarded||0)+' điểm</span>':button('repair-done',icon('check')+' Xác nhận hoàn thành (+1 điểm)','outline-button'))+'</div>':'')+
 button('next-turn','Lượt tiếp theo','primary-button wide')+'</div>';
}

async function spin(){
 if(spinning||modal)return;
 const s=session();
 if(!['idle','namesDone'].includes(s.phase)||!questions().length)return;
 const names=s.phase==='idle';
 if(names&&s.players.every(function(p){return p.safe;}))return;
 if(s.pendingDraw){completePendingDraw(s);save();render();return;}
 if(names){snapshotTurn();const normalized=normalizeWeightsForPool(s.players);if(normalized.some(function(p,i){return p.weight!==s.players[i].weight;}))toast('Còn dưới 10 bạn đủ điều kiện: hệ số ×8 đã hạ xuống ×2.');s.players=normalized;}
 const frozen=names?nameEntries():questionEntries();
 if(!frozen.length){toast('Chưa có mục phù hợp để quay.');return;}
 const picked=pickWeighted(frozen,random);
 if(!picked)return;
 const targets=s.players.filter(function(p){return p.safe&&p.revived<1;});
 s.pendingDraw={id:uid(),kind:names?'names':'questions',entry:copy(picked),eligibleIds:names?[...new Set(frozen.map(function(x){return x.playerId;}))]:[],queueIds:!names&&picked.kind==='question'?buildQueue(picked.id).map(function(q){return q.id;}):[],reviveId:picked.id==='revive'&&targets.length?targets[Math.floor(random()*targets.length)].id:null};
 if(!save()){toast('Chưa lưu được kết quả quay. Hãy tải bản sao và kiểm tra bộ nhớ trình duyệt trước khi chơi.');return;}
 spinning=true;
 document.querySelectorAll('[data-action="spin"]').forEach(function(b){b.disabled=true;});
 $('#class-select')?.setAttribute('disabled','');$('#subject-filter')?.setAttribute('disabled','');$('#type-filter')?.setAttribute('disabled','');
 try{
  angle=await animateWheel($('#wheel-canvas'),frozen,frozen.indexOf(picked),angle,state.settings.sound);
  completePendingDraw(s);
  save();
 }catch(error){completePendingDraw(s);save();toast('Đã giữ kết quả quay; hiệu ứng hiển thị được bỏ qua.');console.error(error);}
 finally{spinning=false;render();}
}
function completePendingDraw(s){
 const d=s.pendingDraw;if(!d)return;const picked=d.entry;
 if(d.kind==='names'){
  s.players=advanceDraw(s.players,d.eligibleIds);s.selectedId=picked.playerId;s.phase='namesDone';s.multiplier=1;s.waiveWrongPenalty=false;s.repair=false;s.event=null;s.eventMessage='';s.grades=[];s.queue=[];s.questionIndex=0;
 }else if(picked.kind==='event'){
  s.event=copy(EVENTS.find(function(e){return e.id===picked.id;}));s.phase='event';
  if(picked.id==='revive'){
   const target=s.players.find(function(p){return p.id===d.reviveId&&p.safe&&p.revived<1;});
   if(target){target.safe=false;target.weight=1;target.remaining=0;target.cooldown=0;target.revived++;s.revivalCount++;s.eventMessage=target.name+' trở lại với 1 ô tên. Điểm được giữ nguyên.';}
  }
 }else{
  s.queue=d.queueIds.map(function(id){return copy(getDeck().questions.find(function(q){return q.id===id;}));});s.grades=[];s.questionIndex=0;s.phase='question';s.showAnswer=false;
 }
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
 const s=session();s.queue=buildQueue(firstId);s.grades=[];s.questionIndex=0;s.phase='question';s.showAnswer=false;
}
function continueEvent(){
 const s=session(),ev=s.event,p=player();
 if(s.phase!=='event'||!ev)return;
 if(ev.id==='lucky'){p.cooldown=1;s.result={lucky:true};s.phase='result';addLog('May mắn · miễn lượt');}
 else{
  if(ev.multiplier){s.waiveWrongPenalty=true;if(ev.id==='oct')s.octUsed=true;if(p.shield){p.shield=false;toast('Lá chắn đã hóa giải nhân tên; vẫn được miễn trừ điểm sai.');}else{s.multiplier=ev.multiplier;}}
  if(ev.id==='shield')p.shield=true;
  if(ev.id==='repair'){s.repair=true;s.waiveWrongPenalty=true;}
  const id=ev.id==='choose'?$('#choose-question')?.value:null;startQuestions(id);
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
  if(r.safe)tone(state.settings.sound,1100,.2);
 }
 save();render();if(s.phase==='result'&&s.result.safe)confetti();
}
function addLog(text){const s=session();s.log.unshift({round:s.round,name:player()?.name||'',text,time:new Date().toISOString()});s.log=s.log.slice(0,100);}
function finishTask(id,status){
 const s=session(),task=(s.tasks||[]).find(function(t){return t.id===id;});if(!task||task.status!=='pending')return;
 const p=s.players.find(function(x){return x.id===task.playerId;});if(!p)return;
 task.status=status;task.completedAt=new Date().toISOString();task.awarded=status==='done'?1:0;p.score+=task.awarded;
 if(s.result?.taskId===id){s.result.repairDone=true;s.result.repairAwarded=task.awarded;s.result.delta+=task.awarded;}
 s.log.unshift({round:s.round,name:p.name,text:status==='done'?'Hoàn thành sửa lỗi · +1 điểm':'Giáo viên miễn nhiệm vụ sửa lỗi · 0 điểm',time:new Date().toISOString()});
 s.log=s.log.slice(0,100);
 save();render();if(modal?.name==='tasks')renderModal();
}
function tasksBody(){
 const s=session();return !(s.tasks||[]).length?'<div class="empty-state">Chưa có nhiệm vụ sửa lỗi. Mỗi bạn nhận tối đa một nhiệm vụ trong một ván.</div>':'<div class="stack">'+s.tasks.map(function(t){const p=s.players.find(function(x){return x.id===t.playerId;});return '<div class="notice"><strong>'+esc(p?.name)+' · '+esc(t.title)+'</strong><p class="small">Từ lượt '+t.createdRound+'. Viết một từ khóa hoặc ý ngắn đã sửa đúng; tối đa 2 phút. Giáo viên có thể miễn nếu không phù hợp.</p><div class="row wrap">'+(t.status==='pending'?button('repair-done','Đã hoàn thành · +1 điểm','outline-button','data-id="'+esc(t.id)+'"')+button('waive-task','Miễn nhiệm vụ','text-button','data-id="'+esc(t.id)+'"'):'<span class="pill green">'+(t.status==='done'?'Đã hoàn thành · +1 điểm':'Đã miễn · 0 điểm')+'</span>')+'</div></div>';}).join('')+'</div>';
}
function confetti(){if(matchMedia('(prefers-reduced-motion: reduce)').matches)return;const stage=$('#stage');for(let i=0;i<22;i++){const el=document.createElement('i');el.className='confetti';el.style.left=(random()*100)+'%';el.style.background=['#b79ae3','#efbb6f','#8fc7b0','#e99cb8'][i%4];el.style.animationDelay=(random()*.6)+'s';stage.append(el);setTimeout(function(){el.remove();},3000);}}

function modalShell(title,subtitle,body,footer='',size=''){
 return '<div class="overlay" data-action="overlay"><section class="modal '+size+'" role="dialog" aria-modal="true" aria-label="'+esc(title)+'"><header class="modal-header"><div><h2>'+esc(title)+'</h2><p>'+esc(subtitle)+'</p></div>'+button('close',icon('close'),'icon-button','aria-label="Đóng"')+'</header><div class="modal-body">'+body+'</div>'+(footer?'<footer class="modal-footer">'+footer+'</footer>':'')+'</section></div>';
}
function openClasses(id){if(!requireIdle())return;openModal({name:'classes',classId:id===null?null:(id||getClass().id),column:null});}
function classModal(){
 const c=state.classes.find(function(x){return x.id===modal.classId;});
 const list=state.classes.map(function(x){return '<button class="class-card '+(x.id===modal.classId?'active':'')+'" data-action="edit-class" data-id="'+esc(x.id)+'"><span class="avatar">'+icon('users')+'</span><span><strong>'+esc(x.name)+'</strong><small>'+x.students.length+' học sinh</small></span></button>';}).join('');
 const body='<div class="class-layout"><aside class="class-sidebar"><div class="class-cards">'+list+button('new-class',icon('plus')+' Lớp mới','outline-button')+'</div><p class="help">Lớp được lưu trên trình duyệt này. Bạn có thể tải bản sao để chuyển sang máy khác.</p></aside><div>'+
 '<div class="form-row"><label class="field-label" for="class-name">Tên lớp</label><input class="input" id="class-name" maxlength="60" placeholder="Ví dụ: Lớp 7A" value="'+esc(c?.name||'')+'"></div>'+
 '<div class="form-row"><label class="field-label" for="class-names">Dán danh sách học sinh</label><textarea class="paste-text" id="class-names" placeholder="Mỗi dòng một tên. Có thể dán trực tiếp từ Excel.&#10;&#10;Nguyễn Minh An&#10;Trần Ngọc Chi&#10;Lê Hoàng Duy">'+esc(c?.students.map(function(s){return s.name;}).join('\n')||'')+'</textarea><p class="help">Tự bỏ số thứ tự và dòng trống. Tên trùng vẫn được giữ thành hai học sinh riêng.</p></div><div id="roster-preview"></div>'+
 (c?'<p class="help">Lưu thay đổi danh sách sẽ bắt đầu ván mới cho lớp này.</p>':'')+'</div></div>';
 return modalShell(c?'Danh sách lớp':'Thêm lớp mới','Dán một lần, dùng lại trong những buổi học sau.',body,(c?button('delete-class',icon('trash'),'icon-button danger','aria-label="Xóa lớp"'):'')+'<span class="muted">'+icon('save')+' Lưu trên thiết bị này</span>'+button('close','Để sau')+button('save-class',icon('check')+' Lưu và chọn lớp','primary-button'),'wide');
}
function updateRosterPreview(){
 const text=$('#class-names')?.value||'';
 const parsed=parseRoster(text,{column:modal.column});
 modal.roster=parsed;
 const duplicateNames=new Set(parsed.duplicates.map(function(x){return x.name;}));
 let html='<div class="row between"><strong class="small">'+parsed.names.length+' học sinh</strong>'+(parsed.duplicates.length?'<span class="pill amber">'+parsed.duplicates.length+' tên trùng</span>':'<span class="inline-count">Xem trước</span>')+'</div>';
 if(parsed.columns?.length>1)html+='<div class="form-row" style="margin-top:12px"><label class="field-label" for="roster-column">Cột tên trong bảng vừa dán</label><select id="roster-column" class="select">'+selectOptions([['auto','Tự nhận diện'],...parsed.columns.map(function(x){return [String(x.index),x.label+' · '+x.sample];})],modal.column===null?'auto':String(modal.column))+'</select></div>';
 if(parsed.warnings.length)html+='<p class="help">'+esc(parsed.warnings.join(' '))+'</p>';
 html+='<div class="preview-names">'+parsed.names.slice(0,50).map(function(n){return '<span class="name-chip '+(duplicateNames.has(n)?'duplicate':'')+'">'+esc(n)+'</span>';}).join('')+'</div>';
 $('#roster-preview').innerHTML=html;
}
function saveClass(){
 const name=$('#class-name').value.trim(),names=parseRoster($('#class-names').value,{column:modal.column}).names;
 if(!name){toast('Đặt tên cho lớp trước khi lưu.');$('#class-name').focus();return;}
 if(!names.length){toast('Hãy dán ít nhất một tên học sinh.');$('#class-names').focus();return;}
 if(names.length>100){toast('Một lớp hỗ trợ tối đa 100 học sinh.');return;}
 const existing=state.classes.find(function(c){return c.id===modal.classId;});
 const id=existing?.id||uid();
 const c={id,name,students:names.map(function(n){return {id:uid(),name:n};}),isDemo:false};
 if(existing)state.classes[state.classes.indexOf(existing)]=c;else state.classes.push(c);
 state.selectedClassId=id;state.sessions[id]=newSession(c.students);
 const ok=save();closeModal();render();if(ok)toast('Đã lưu '+name+' · '+names.length+' học sinh.');
}

function openBank(){if(!requireIdle())return;openModal({name:'bank',draft:copy(getDeck()||{id:uid(),title:'Đề cương mới',questions:[],warnings:[]}),search:'',type:'all',subject:'all',limit:60});}
function bankModal(){
 const d=modal.draft,qs=d.questions||[],answerCount=qs.filter(function(q){return q.answerText?.trim();}).length,reviewCount=qs.filter(function(q){return q.needsReview;}).length;
 let body='';
 if(modal.importing)body='<div class="import-progress"><span class="spinner"></span><span id="import-status">'+esc(modal.progress||'Đang đọc tài liệu…')+'</span></div>';
 else body='<div class="upload-box" id="drop-zone"><div class="upload-icon">'+icon('upload')+'</div><h3>Thả đề cương vào đây</h3><p>PDF có văn bản hoặc TXT · tối đa 20 MB. Tự tách câu, lựa chọn và ghép đáp án có trong file.</p><div class="upload-buttons">'+button('choose-file',icon('upload')+' Chọn tệp','primary-button')+button('paste-syllabus','Dán nội dung')+'</div><input class="hidden" type="file" id="syllabus-file" accept=".pdf,.txt,application/pdf,text/plain"></div>';
 body+='<div class="row" style="margin-top:18px"><div class="grow"><label class="field-label" for="deck-name">Tên bộ câu hỏi</label><input id="deck-name" class="input" maxlength="140" value="'+esc(d.title)+'"></div><div style="width:220px;max-width:45%"><label class="field-label" for="saved-decks">Bộ đã lưu</label><select id="saved-decks" class="select">'+selectOptions(state.decks.map(function(x){return[x.id,x.title];}),d.id)+'</select></div></div>';
 body+='<div class="bank-summary"><div class="bank-stat"><strong>'+qs.length+'</strong><span>Câu đã nhận diện</span></div><div class="bank-stat"><strong>'+answerCount+'</strong><span>Có đáp án từ file</span></div><div class="bank-stat"><strong>'+qs.filter(function(q){return q.subject==='history';}).length+' / '+qs.filter(function(q){return q.subject==='geography';}).length+'</strong><span>Lịch sử / Địa lí</span></div><div class="bank-stat"><strong>'+reviewCount+'</strong><span>Mục cần kiểm tra</span></div></div>';
 if(modal.error)body+='<div class="notice amber" style="margin-top:15px">'+esc(modal.error)+'</div>';
 if(reviewCount)body+='<div class="notice amber" style="margin-top:14px">'+reviewCount+' câu có nội dung hoặc môn học cần kiểm tra. Bấm biểu tượng sửa để xem ghi chú và xác nhận.</div>';
 if(d.warnings?.length>1)body+='<p class="help">'+esc(d.warnings.slice(1).join(' '))+'</p>';
 body+='<div class="bank-toolbar"><input id="bank-search" class="input" placeholder="Tìm câu hỏi, từ khóa…" value="'+esc(modal.search||'')+'" aria-label="Tìm câu hỏi"><select id="bank-subject" class="select" aria-label="Lọc môn trong bộ câu hỏi">'+selectOptions([['all','Cả hai môn'],...Object.entries(SUBJECT_LABELS)],modal.subject||'all')+'</select><select id="bank-type" class="select" aria-label="Lọc dạng câu trong bộ câu hỏi">'+selectOptions([['all','Mọi dạng câu'],...Object.entries(TYPE_LABELS)],modal.type||'all')+'</select></div>'+
 '<div class="row between" style="margin-bottom:13px"><span id="bank-selected-count" class="small muted">'+qs.filter(function(q){return q.enabled!==false;}).length+' câu được chọn</span><div class="row">'+button('add-question',icon('plus')+' Thêm câu','text-button')+button('select-all-questions','Chọn tất cả','text-button')+'</div></div><div id="bank-list">'+bankList()+'</div>';
 const source=(d.filename?'<span class="muted">'+esc(d.filename)+'</span>':'<span class="muted">Nội dung có thể chỉnh sửa trước khi lưu.</span>');
 return modalShell('Đề cương của lớp','Nhận diện cấu trúc, giữ nguyên nội dung và đáp án trong tài liệu.',body,source+button('close','Đóng')+button('save-bank',icon('check')+' Lưu và dùng bộ câu hỏi','primary-button',modal.importing?'disabled':''),'wide');
}
function bankList(){
 const all=modal.draft.questions||[];
 const rows=all.filter(function(q){return (!modal.search||fold(q.prompt+' '+qlabel(q)).includes(fold(modal.search)))&&(modal.type==='all'||q.type===modal.type)&&(modal.subject==='all'||q.subject===modal.subject);});
 if(!rows.length)return '<div class="empty-state">Chưa có câu hỏi phù hợp. Tải đề cương hoặc thay bộ lọc để xem.</div>';
 return '<div class="question-list">'+rows.slice(0,modal.limit||60).map(function(q){
  return '<div class="question-row"><input type="checkbox" class="q-enabled" data-id="'+esc(q.id)+'" '+(q.enabled!==false?'checked':'')+' aria-label="Chọn '+esc(qlabel(q))+'"><div class="grow"><div class="row wrap"><span class="qtype">'+esc(qlabel(q))+' · '+esc(TYPE_LABELS[q.type])+'</span><span class="qtype" style="color:#7f9180">'+esc(SUBJECT_LABELS[q.subject])+'</span>'+(q.needsReview?'<span class="pill amber" style="padding:3px 7px;font-size:.66rem">Cần kiểm tra</span>':'')+'</div><div class="qtext">'+esc(q.prompt)+'</div><div class="qmeta"><span>Trang '+q.sourcePage+(q.sourceEndPage>q.sourcePage?'–'+q.sourceEndPage:'')+'</span><span>'+(q.answerText?'Có đáp án':'Chấm thủ công')+'</span>'+(q.type==='tf'?'<span>'+q.statements.length+' ý chung tư liệu</span>':'')+'</div></div>'+button('edit-question',icon('edit'),'icon-button','data-id="'+esc(q.id)+'" aria-label="Sửa '+esc(qlabel(q))+'"')+'</div>';
 }).join('')+'</div>'+(rows.length>(modal.limit||60)?'<div style="text-align:center;margin-top:15px">'+button('more-questions','Xem thêm câu hỏi')+'</div>':'');
}
function refreshBankList(){const list=$('#bank-list');if(list)list.innerHTML=bankList();}
function saveBank(){
 const d=modal.draft;d.title=$('#deck-name').value.trim()||'Đề cương mới';
 if(!d.questions.length){toast('Chưa có câu hỏi để lưu. Hãy tải tệp hoặc dán nội dung.');return;}
 if(d.questions.some(function(q){return !q.prompt.trim();})){toast('Có câu hỏi chưa có nội dung. Hãy sửa hoặc xóa câu đó.');return;}
 const i=state.decks.findIndex(function(x){return x.id===d.id;});if(i>=0)state.decks[i]=copy(d);else state.decks.push(copy(d));
 state.selectedDeckId=d.id;state.settings.subject='all';state.settings.type='all';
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
  }else if(/\.txt$/i.test(file.name)||file.type==='text/plain'){data=parsePastedSyllabus(await file.text());pages=1;}
  else throw new Error('Hãy chọn PDF có văn bản hoặc TXT. Với nội dung từ Word, bạn có thể sao chép và dùng nút Dán nội dung.');
  if(modal!==target)return;
  if(!data.questions.length)throw new Error('Chưa tìm thấy câu hỏi có cấu trúc rõ. Bạn có thể dán nội dung theo mẫu “Câu 1. …” và xem lại.');
  if(data.questions.length>500)throw new Error('Bộ câu hỏi có hơn 500 câu. Hãy tách theo chương hoặc học kỳ.');
  target.draft={...data,id:uid(),filename:file.name,pages,isSample,title:isSample?'Đề cương HKI · Lịch sử & Địa lí 7':data.title||file.name.replace(/\.[^.]+$/,''),createdAt:Date.now()};
  target.search='';target.type='all';target.subject='all';target.limit=60;
  if(!isSample&&file.type==='application/pdf')sourceUrls.set(target.draft.id,URL.createObjectURL(file));
  toast('Đã nhận diện '+data.questions.length+' câu · '+data.questions.filter(function(q){return q.answerText;}).length+' đáp án. Hãy xem trước rồi lưu.');
 }catch(error){if(modal===target)target.error=error.message||'Không đọc được tài liệu. Hãy thử tệp khác.';}
 finally{target.importing=false;if(modal===target)renderModal();}
}
function editorModal(){
 const q=modal.question;
 let body='<div class="question-editor">'+(q.issues?.length?'<div class="notice amber" style="margin-bottom:18px">'+esc(q.issues.join(' '))+'</div>':'')+
 '<div class="settings-grid"><div class="form-row"><label class="field-label" for="edit-subject">Môn học</label><select class="select" id="edit-subject">'+selectOptions(Object.entries(SUBJECT_LABELS),q.subject)+'</select></div><div class="form-row"><label class="field-label" for="edit-type">Dạng câu hỏi</label><select class="select" id="edit-type">'+selectOptions(Object.entries(TYPE_LABELS),q.type)+'</select></div></div>'+
 '<div class="form-row"><label class="field-label" for="edit-prompt">Nội dung câu hỏi</label><textarea id="edit-prompt">'+esc(q.prompt)+'</textarea></div>';
 if(q.type==='mcq')body+='<div class="edit-options">'+['A','B','C','D'].map(function(label){return '<div class="form-row"><label class="field-label" for="option-'+label+'">Lựa chọn '+label+'</label><input class="input" id="option-'+label+'" value="'+esc(q.options.find(function(x){return x.label===label;})?.text||'')+'"></div>';}).join('')+'</div><div class="form-row"><label class="field-label" for="edit-correct">Đáp án đúng từ tài liệu</label><select id="edit-correct" class="select">'+selectOptions([['','Chưa có · giáo viên chấm thủ công'],['A','A'],['B','B'],['C','C'],['D','D']],q.correctOption||'')+'</select></div>';
 if(q.type==='tf')body+='<div class="stack">'+q.statements.map(function(x,i){return '<div class="form-row"><label class="field-label" for="statement-'+i+'">Ý '+esc(x.label)+')</label><textarea id="statement-'+i+'" style="min-height:70px">'+esc(x.text)+'</textarea><label class="field-label" for="statement-answer-'+i+'">Đáp án của ý '+esc(x.label)+'</label><select class="select" id="statement-answer-'+i+'">'+selectOptions([['','Chưa xác nhận'],['true','Đúng'],['false','Sai']],x.answer===true?'true':x.answer===false?'false':'')+'</select></div>';}).join('')+'</div><p class="help">Mỗi đáp án gắn với đúng nhận định bên trên. Nếu sửa nhận định, hãy đối chiếu lại đáp án.</p>';
 if(q.type!=='mcq'&&q.type!=='tf')body+='<div class="form-row"><label class="field-label" for="edit-answer">Đáp án tham khảo</label><textarea id="edit-answer" style="min-height:110px">'+esc(q.answerText||'')+'</textarea><p class="help">Giữ trống nếu chưa có đáp án. Khi chơi, giáo viên chấm trực tiếp.</p></div>';
 body+='<p class="help">Nguồn: trang '+q.sourcePage+(q.sourceEndPage>q.sourcePage?'–'+q.sourceEndPage:'')+'. Lưu xác nhận bạn đã xem lại nội dung và cách phân môn.</p></div>';
 return modalShell('Xem và sửa '+qlabel(q),'Đáp án được giữ riêng, chỉ hiện khi giáo viên bấm xem.',body,button('delete-question',icon('trash')+' Xóa câu','danger-button')+'<span class="grow"></span>'+button('cancel-edit','Quay lại')+button('save-question',icon('check')+' Xác nhận và lưu','primary-button'),'wide');
}
function syncEditor(){
 const q=modal.question;q.subject=$('#edit-subject').value;q.type=$('#edit-type').value;q.prompt=$('#edit-prompt').value.trim();
 if(q.type==='mcq'){q.options=['A','B','C','D'].map(function(label){return {label,text:$('#option-'+label)?.value.trim()||''};});q.correctOption=$('#edit-correct')?.value||null;q.answerText=q.correctOption||'';}
 else if(q.type==='tf'){
  q.statements=q.statements.map(function(x,i){const value=$('#statement-answer-'+i).value;return {label:x.label,text:$('#statement-'+i).value.trim(),answer:value===''?null:value==='true'};}).filter(function(x){return x.text;});
  q.answerText=q.statements.map(function(x){return x.label+') '+(x.answer===null?'Chưa xác nhận':x.answer?'Đúng':'Sai');}).join('\n');q.options=[];q.correctOption=null;
 }else{if($('#edit-answer'))q.answerText=$('#edit-answer').value.trim();q.options=[];q.statements=[];q.correctOption=null;}
 return q;
}
function settingsModal(){
 const st=state.settings;
 const body='<div class="settings-grid"><div class="form-row"><label class="field-label" for="pack-size">Số câu trong một lượt</label><select id="pack-size" class="select">'+selectOptions([[1,'1 câu · nhanh gọn'],[2,'2 câu'],[3,'3 câu']],st.packSize)+'</select><p class="help">Đúng trên 50% số câu được giao để an toàn.</p></div><div class="form-row"><label class="field-label">Điểm trò chơi</label><div class="notice">Bắt đầu 10 điểm. Lượt đạt: mỗi câu đúng mới +2, câu sai −1. Lượt chưa đạt: chỉ trừ câu sai, tối đa 3 điểm. Câu đã thưởng không cộng lại.</div></div></div>'+
 '<label class="switch-row"><span><strong>Biến cố vui</strong><small>Thêm nhân tên, may mắn, tự chọn, hồi sinh và thử thách sửa lỗi.</small></span><input type="checkbox" id="events-toggle" '+(st.events?'checked':'')+'></label>'+
 '<label class="switch-row"><span><strong>Âm thanh khi quay</strong><small>Tiếng tích nhẹ và âm thanh báo kết quả.</small></span><input type="checkbox" id="sound-toggle" '+(st.sound?'checked':'')+'></label>'+
 '<div class="event-list">'+EVENTS.map(function(e){return '<span class="event-chip">'+esc(e.label)+'</span>';}).join('')+'</div>'+
 '<div class="divider"></div><h3>Giữ lại các lớp và đề cương</h3><p class="help" style="margin-bottom:15px">Dữ liệu được lưu trên trình duyệt đang dùng. Tải bản sao JSON để cất giữ hoặc mang sang thiết bị khác.</p><div class="row wrap">'+button('backup',icon('download')+' Tải bản sao')+button('restore',icon('upload')+' Nhập bản sao')+'</div><input class="hidden" type="file" id="backup-file" accept=".json,application/json">';
 return modalShell('Cài đặt buổi ôn tập','Bạn điều khiển nhịp chơi; mọi điểm số chỉ nằm trong game.',body,button('close','Đóng')+button('save-settings','Lưu cài đặt','primary-button'));
}
function renderModal(){
 if(!modal){closeModal();return;}
 let html='';
 if(modal.name==='classes')html=classModal();
 if(modal.name==='bank')html=bankModal();
 if(modal.name==='edit')html=editorModal();
 if(modal.name==='settings')html=settingsModal();
 if(modal.name==='tasks')html=modalShell('Nhiệm vụ sửa lỗi','Nhiệm vụ vẫn được giữ sau khi chuyển lượt và tải lại trang.',tasksBody(),button('close','Đóng'),'narrow');
 if(modal.name==='paste')html=modalShell('Dán nội dung đề cương','Mỗi câu bắt đầu bằng “Câu 1.”, “Câu 2.”… Có thể dán cả phần đáp án.', '<label class="field-label" for="syllabus-text">Nội dung từ Word hoặc tài liệu khác</label><textarea id="syllabus-text" class="import-textarea" placeholder="I. TRẮC NGHIỆM&#10;Câu 1. Nội dung câu hỏi…&#10;A. Lựa chọn thứ nhất&#10;B. Lựa chọn thứ hai&#10;C. Lựa chọn thứ ba&#10;D. Lựa chọn thứ tư"></textarea>',button('cancel-paste','Quay lại')+button('parse-text','Nhận diện câu hỏi','primary-button'));
 if(modal.name==='rules')html=modalShell('Luật chơi gọn gàng','Ôn tập Lịch sử và Địa lí lớp 7.', '<div class="stack"><div class="notice"><strong>1. Quay tên</strong><br>Mỗi bạn có một ô ban đầu. Vòng quay chọn người trả lời.</div><div class="notice"><strong>2. Quay nhiệm vụ</strong><br>Nhận câu hỏi từ đề cương hoặc một biến cố. Giáo viên chấm từng câu.</div><div class="notice green"><strong>3. Vượt trên 50% để an toàn</strong><br>Đúng 1/2 chưa đạt; đúng 2/3 được an toàn. Người chưa đạt nghỉ một lượt rồi trở lại.</div><p class="small muted">Nhân tên ×2, ×4, ×8 tăng khả năng được gọi ở các lượt sau, tối đa 8 ô. Hiệu ứng hết sau 2 lượt đủ điều kiện, hoặc 1 lượt ở mức 8. Hồi sinh tối đa một lần/người và ba lần/phiên. Điểm chỉ dùng trong game.</p></div>',button('close','Đã hiểu','primary-button'),'narrow');
 if(modal.name==='history')html=modalShell('Lịch sử lượt chơi',getClass().name,session().log.length?'<div class="stack">'+session().log.map(function(x){return '<div class="notice"><div class="row between"><strong>'+esc(x.name)+'</strong><span class="small">Lượt '+x.round+'</span></div><div>'+esc(x.text)+'</div></div>';}).join('')+'</div>':'<div class="empty-state">Những lượt đã hoàn thành sẽ xuất hiện ở đây.</div>',button('close','Đóng'),'narrow');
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
  state=candidate;completePendingDraw(session());save();closeModal();document.body.classList.toggle('presenting',state.settings.tv??true);render();toast('Đã khôi phục các lớp và đề cương.');
 }catch(error){toast(error.message||'Không đọc được bản sao.');}
}

document.addEventListener('click',async function(event){
 const el=event.target.closest('[data-action]');if(!el||el.disabled)return;
 const action=el.dataset.action;
 if(action==='overlay'){if(event.target===el)closeModal();return;}
 event.preventDefault();
 try{
 if(action==='recover-download'){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([localStorage.getItem(KEY)||''],{type:'application/json'}));a.download='du-lieu-can-khoi-phuc.json';a.click();return;}
 if(action==='recover-reset'){if(confirm('Đã tải bản dữ liệu cần khôi phục? Bắt đầu mới sẽ xóa dữ liệu lỗi trên trình duyệt này.')){localStorage.removeItem(KEY);state=undefined;location.reload();}return;}
 if(action==='home'){if(!spinning)closeModal();return;}
 if(action==='close'){if(modal?.name==='edit'){modal=modal.parent;renderModal();}else closeModal();return;}
 if(action==='spin'){await spin();return;}
 if(action==='classes'){openClasses();return;}
 if(action==='new-class'){openClasses(null);return;}
 if(action==='edit-class'){openClasses(el.dataset.id);return;}
 if(action==='save-class'){saveClass();return;}
 if(action==='delete-class'){
  if(state.classes.length<=1){toast('Hãy tạo một lớp khác trước khi xóa lớp cuối cùng.');return;}
  const c=state.classes.find(function(x){return x.id===modal.classId;});
  if(!confirm('Xóa '+c.name+' và lượt chơi của lớp này?'))return;
  state.classes=state.classes.filter(function(x){return x.id!==c.id;});delete state.sessions[c.id];
  if(state.selectedClassId===c.id)state.selectedClassId=state.classes[0].id;
  save();openClasses();render();return;
 }
 if(action==='bank'){openBank();return;}
 if(action==='save-bank'){saveBank();return;}
 if(action==='choose-file'){$('#syllabus-file').click();return;}
 if(action==='paste-syllabus'){const parent=modal;parent.draft.title=$('#deck-name').value;openModal({name:'paste',parent});return;}
 if(action==='cancel-paste'){modal=modal.parent;renderModal();return;}
 if(action==='parse-text'){
  const content=$('#syllabus-text').value.trim();if(!content){toast('Hãy dán nội dung đề cương.');return;}
  const data=parsePastedSyllabus(content);if(!data.questions.length){toast('Chưa tìm thấy câu. Hãy bắt đầu từng câu bằng “Câu 1.”, “Câu 2.”…');return;}
  const parent=modal.parent;parent.draft={...data,id:uid(),title:data.title||'Đề cương đã dán',pages:1,filename:'Nội dung đã dán',createdAt:Date.now()};modal=parent;renderModal();return;
 }
 if(action==='more-questions'){modal.limit=(modal.limit||60)+60;refreshBankList();return;}
 if(action==='select-all-questions'){modal.draft.questions.forEach(function(q){q.enabled=true;});refreshBankList();$('#bank-selected-count').textContent=modal.draft.questions.length+' câu được chọn';return;}
 if(action==='edit-question'||action==='add-question'){
  modal.draft.title=$('#deck-name').value;
  const q=action==='edit-question'?copy(modal.draft.questions.find(function(x){return x.id===el.dataset.id;})):{id:uid(),type:'essay',number:modal.draft.questions.length+1,subject:'history',prompt:'',options:[],statements:[],answerText:'',correctOption:null,sourcePage:1,sourceEndPage:1,needsReview:true,issues:[],enabled:true};
  openModal({name:'edit',question:q,parent:modal,isNew:action==='add-question'});return;
 }
 if(action==='cancel-edit'){modal=modal.parent;renderModal();return;}
 if(action==='save-question'){
  const q=syncEditor();if(!q.prompt){toast('Hãy nhập nội dung câu hỏi.');return;}
  if(q.type==='mcq'&&q.options.some(function(o){return !o.text;})){toast('Hãy nhập đủ bốn lựa chọn A–D.');return;}
  if(q.type==='tf'&&!q.statements.length){toast('Hãy nhập ít nhất một nhận định Đúng/Sai.');return;}
  q.needsReview=q.type==='tf'&&q.statements.some(function(x){return x.answer===null;});q.issues=q.needsReview?['Một số ý Đúng/Sai chưa được xác nhận đáp án.']:[];const parent=modal.parent;
  const idx=parent.draft.questions.findIndex(function(x){return x.id===q.id;});if(idx<0)parent.draft.questions.push(q);else parent.draft.questions[idx]=q;
  modal=parent;renderModal();return;
 }
 if(action==='delete-question'){const parent=modal.parent;parent.draft.questions=parent.draft.questions.filter(function(q){return q.id!==modal.question.id;});modal=parent;renderModal();return;}
 if(action==='sound'){state.settings.sound=!state.settings.sound;save();if(!spinning)render();else el.innerHTML=icon(state.settings.sound?'volume':'mute');return;}
 if(action==='present'){if(spinning)return;document.body.classList.toggle('presenting');state.settings.tv=document.body.classList.contains('presenting');save();render();return;}
 if(action==='settings'){if(requireIdle())openModal({name:'settings'});return;}
 if(action==='save-settings'){state.settings.packSize=Number($('#pack-size').value);state.settings.events=$('#events-toggle').checked;state.settings.sound=$('#sound-toggle').checked;save();closeModal();render();toast('Đã lưu cài đặt buổi ôn tập.');return;}
 if(action==='rules'){openModal({name:'rules'});return;}
 if(action==='history'){openModal({name:'history'});return;}
 if(action==='summary'){openModal({name:'summary'});return;}
 if(action==='continue-event'){continueEvent();return;}
 if(action==='toggle-answer'){session().showAnswer=!session().showAnswer;render();return;}
 if(action==='grade-correct'){grade(1);return;}
 if(action==='grade-incorrect'){grade(0);return;}
 if(action==='repair-done'){
  finishTask(el.dataset.id||session().result?.taskId,'done');return;
 }
 if(action==='waive-task'){finishTask(el.dataset.id,'waived');return;}
 if(action==='tasks'){openModal({name:'tasks'});return;}
 if(action==='next-turn'){const s=session();s.phase='idle';s.selectedId=null;s.queue=[];s.grades=[];s.event=null;s.result=null;s.round++;save();angle=0;render();return;}
 if(action==='undo'){
  if(spinning)return;const s=session(),prev=s.history.pop();if(!prev){toast('Chưa có lượt để hoàn tác.');return;}
  const history=s.history;state.sessions[getClass().id]={...prev,history};save();angle=0;render();toast('Đã hoàn tác cả lượt, điểm và hiệu ứng.');return;
 }
 if(action==='reset'){
  if(spinning)return;if(!confirm('Bắt đầu ván mới cho '+getClass().name+'? Danh sách lớp và đề cương vẫn được giữ.'))return;
  state.sessions[getClass().id]=newSession(getClass().students);save();closeModal();angle=0;render();return;
 }
 if(action==='backup'){downloadBackup();return;}
 if(action==='restore'){$('#backup-file').click();return;}
 }catch(error){console.error(error);toast(error.message||'Thao tác chưa hoàn tất. Hãy thử lại.');}
});
document.addEventListener('input',function(event){
 const el=event.target;if(el.id==='class-names')updateRosterPreview();
 if(/^statement-\d+$/.test(el.id)){const answer=$('#statement-answer-'+el.id.split('-')[1]);if(answer)answer.value='';}
 if(el.id==='bank-search'){modal.search=el.value;modal.limit=60;refreshBankList();}
});
document.addEventListener('change',function(event){
 const el=event.target;
 if(el.id==='class-select'){if(!requireIdle()){render();return;}state.selectedClassId=el.value;save();angle=0;render();}
 if(el.id==='subject-filter'||el.id==='type-filter'){if(!requireIdle()){render();return;}state.settings[el.id==='subject-filter'?'subject':'type']=el.value;save();render();}
 if(el.id==='roster-column'){modal.column=el.value==='auto'?null:Number(el.value);updateRosterPreview();}
 if(el.id==='syllabus-file'){importFile(el.files?.[0]);}
 if(el.id==='backup-file'){restoreBackup(el.files?.[0]);}
 if(el.id==='bank-type'||el.id==='bank-subject'){modal[el.id==='bank-type'?'type':'subject']=el.value;modal.limit=60;refreshBankList();}
 if(el.classList.contains('q-enabled')){const q=modal.draft.questions.find(function(q){return q.id===el.dataset.id;});if(q)q.enabled=el.checked;$('#bank-selected-count').textContent=modal.draft.questions.filter(function(q){return q.enabled!==false;}).length+' câu được chọn';}
 if(el.id==='saved-decks'){modal.draft=copy(state.decks.find(function(d){return d.id===el.value;}));modal.search='';modal.type='all';modal.subject='all';modal.error='';renderModal();}
 if(el.id==='edit-type'){
  const q=modal.question;q.prompt=$('#edit-prompt').value;q.subject=$('#edit-subject').value;
  if($('#edit-answer'))q.answerText=$('#edit-answer').value;
  q.type=el.value;q.options=q.type==='mcq'?['A','B','C','D'].map(function(label){return {label,text:''};}):[];q.statements=q.type==='tf'?['a','b','c','d'].map(function(label){return {label,text:'',answer:null};}):[];q.correctOption=null;q.answerText='';q.needsReview=true;renderModal();
 }
});
document.addEventListener('keydown',function(event){
 if(event.key==='Escape'&&modal){if(modal.name==='edit'){modal=modal.parent;renderModal();}else closeModal();return;}
 if(event.code==='Space'&&!modal&&!/^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(event.target.tagName)){event.preventDefault();spin();}
 if(event.key==='Tab'&&modal){const focusable=[...document.querySelectorAll('.modal button:not(:disabled),.modal input:not([type=file]),.modal select,.modal textarea,.modal a[href]')].filter(function(el){return el.getClientRects().length;});if(!focusable.length)return;const first=focusable[0],last=focusable.at(-1);if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}}
});
window.addEventListener('resize',function(){if(!spinning)drawWheel($('#wheel-canvas'),entries,angle);});
window.addEventListener('beforeunload',function(){if(state)save();});

async function init(){
 $('#app').innerHTML='<div class="loading-screen"><img src="assets/wheel.svg" width="56" height="56" alt=""><div class="spinner"></div><p>Đang mở góc ôn tập của lớp…</p></div>';
 try{
  const raw=localStorage.getItem(KEY);let saved;if(raw){try{saved=JSON.parse(raw);}catch{throw new Error('Dữ liệu đã lưu không đọc được. Hãy tải bản dữ liệu để giữ lại trước khi bắt đầu mới.');}}
  if(saved){state=validateState(saved);}
  else{
   const res=await fetch('assets/sample-deck.json');if(!res.ok)throw new Error('Chưa mở được đề cương mẫu.');
   const deck=await res.json(),id=uid();
   const students=['Nguyễn Minh An','Trần Ngọc Bình','Lê Ngọc Chi','Phạm Hoàng Duy','Võ Thanh Hà','Đỗ Gia Minh','Bùi Khánh Ngọc','Lê Minh Phong'].map(function(name){return {id:uid(),name};});
   state={version:1,classes:[{id,name:'Lớp 7A · minh họa',students,isDemo:true}],selectedClassId:id,decks:[deck],selectedDeckId:deck.id,sessions:{},settings:{subject:'all',type:'all',packSize:1,events:true,sound:true,tv:true}};
  }
  session();const recovered=!!session().pendingDraw;completePendingDraw(session());document.body.classList.toggle('presenting',state.settings.tv??true);save();render();if(recovered)toast('Đã khôi phục đúng kết quả của lượt quay trước khi tải lại.');
 }catch(error){state=undefined;$('#app').innerHTML='<div class="loading-screen"><h2>Chưa mở được lớp học</h2><p>'+esc(error.message)+'</p>'+button('recover-download','Tải dữ liệu để khôi phục','primary-button')+' '+button('recover-reset','Bắt đầu mới')+'</div>';}
}
init();
