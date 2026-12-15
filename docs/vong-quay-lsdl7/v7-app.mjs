import * as R from './v7-rules.mjs?v=7.4.2';
import {drawWheel,animateWheel,skipWheel,setSoundEnabled,stopAudio,random} from './wheel.mjs?v=6.6.1';
import {parseRoster} from './core.mjs?v=5.1.1';
import {esc} from './ui.mjs?v=5.1.1';

const KEY='vong-quay-lop-hoc.v7.manual',LEGACY='vong-quay-lop-hoc.v1';
const $=s=>document.querySelector(s),E=s=>esc(String(s??''));
let state,lastRaw=null,spinning=false,angle=0,panel='',notice='',timer,blocked=false,selectedTeacher='',dialogFilter='',quickId='',quickQuery='',quickClass='',rosterTab='out';
let classTab='list',classDraft='',namesDraft='',addDraft='',classFilter='',classError='',classSelection=new Set(),studentSelection=new Set(),selectionClass='';
const c=()=>state.classes.find(x=>x.id===state.selectedClassId)||state.classes[0];
const pupil=id=>c().students.find(p=>p.id===id);
const name=id=>pupil(id)?.name||'Học sinh';
const btn=(action,label,cls='',attrs='')=>'<button type="button" data-v7="'+action+'" class="v7-btn '+cls+'" '+attrs+'>'+label+'</button>';
const attr=(key,value)=>' data-'+key+'="'+E(value)+'" ';
const disabled=()=>spinning||blocked?' disabled ':'';
const idle=()=>c().phase==='names'&&!spinning&&!blocked;
const canRestore=id=>!spinning&&!blocked&&(idle()||c().phase==='review'&&!c().selected.includes(id));
const fmt=x=>new Intl.NumberFormat('vi-VN',{maximumFractionDigits:2}).format(x);
function toast(msg){const el=$('#v7-toast');if(!el)return;el.textContent=msg;el.hidden=false;clearTimeout(timer);timer=setTimeout(()=>{el.hidden=true;},4400);}
function persist(next){
 if(blocked||localStorage.getItem(KEY)!==lastRaw){blocked=true;throw Error('Dữ liệu V7 đã đổi ở tab khác. Hãy tải lại trang để tránh ghi đè.');}
 const raw=JSON.stringify(next);
 try{localStorage.setItem(KEY,raw);}catch(err){throw Error(err?.name==='QuotaExceededError'?'Bộ nhớ trình duyệt đã đầy. Hãy tải bản sao rồi xóa dữ liệu/lớp không dùng; thay đổi này chưa lưu.':'Không lưu được dữ liệu. Hãy kiểm tra quyền lưu trữ của trình duyệt; dữ liệu cũ vẫn giữ nguyên.');}
 lastRaw=raw;state=next;
}
function mutate(fn,{paint=true}={}){
 if(spinning||blocked)throw Error('Hãy đợi vòng dừng hoặc tải lại trang.');
 const next=R.clone(state),g=next.classes.find(x=>x.id===next.selectedClassId);
 fn(g,next);persist(next);if(paint){angle=0;render();renderDialog();}
}
function readLegacy(){
 try{const raw=localStorage.getItem(LEGACY);return raw?JSON.parse(raw):null;}
 catch{notice='Dữ liệu V6 chưa đọc được. Bản cũ không bị thay đổi.';return null;}
}
function init(){
 try{
  lastRaw=localStorage.getItem(KEY);
  if(lastRaw)state=R.validate(JSON.parse(lastRaw));
  else{
   const old=readLegacy();state=R.fromLegacy(old);persist(state);
   notice=old?'Đã sao chép danh sách lớp, vé, điểm và trạng thái đã thoát từ bản cũ. V7 bắt đầu lượt chọn mới, không sửa V6.':'Thêm lớp hoặc dán danh sách học sinh để bắt đầu.';
  }
  setSoundEnabled(state.sound);render();
 }catch(err){
  blocked=true;$('#app').innerHTML='<main class="v7-recovery"><h1>Không mở được dữ liệu V7</h1><p>'+E(err.message)+'</p><p>Dữ liệu cũ không bị xóa.</p>'+btn('raw-backup','Tải dữ liệu V7 để khôi phục')+' <a href="./">Mở bản V6</a></main>';
 }
}
function pool(){return c().phase==='names'?R.nameTicketPool(c()):R.taskPool(c());}
function selectedText(){return c().selected.map(name).join(' · ');}
function phaseLabel(){return c().phase==='names'?'Chọn học sinh':c().phase==='tasks'?'Chọn nhiệm vụ':'Xác nhận trả bài';}
function bonusText(){return c().bonusDue?'LƯỢT MAY MẮN':c().normalCompleted+'/3 lượt trả bài';}
function currentTaskStudent(){return c().assignments.find(a=>!a.slot)?.studentId;}
function compactProgress(g){return '<div class="v72-progress"><div class="v72-progress-steps" aria-label="Tiến trình lượt chơi">'+[['names','① Chọn bạn'],['tasks','② Nhận câu'],['review','③ Trả bài']].map(([phase,label])=>'<span class="'+(g.phase===phase?'current':'')+'">'+label+'</span>').join('')+'</div><strong>LƯỢT '+g.round+'</strong></div>';}
function compactTools(g){return '<div class="v72-compact-tools">'+btn('undo','↶ Hoàn tác','',g.history.length?disabled():'disabled')+btn('history','Lịch sử','',disabled())+'</div>';}
function render(){
 if(quickClass!==c().id){quickClass=c().id;quickId='';quickQuery='';}
 if(quickId&&!pupil(quickId)){quickId='';quickQuery='';}
 const g=c(),list=pool(),n=R.activeStudents(g).length,safe=R.rosterGroups(g).out.length,pending=g.tasks.filter(t=>!t.done).length;
 const canSpin=g.phase==='names'?n>=(g.mode==='twins'?2:1):g.phase==='tasks'&&list.length>0;
 const view=g.phase==='review'?reviewHTML():wheelHTML(list,canSpin);
 $('#app').innerHTML='<header class="v7-top"><div class="v7-brand"><img src="assets/wheel.svg" alt=""><div><strong>Vòng quay tử thần</strong><small>'+R.VERSION+' · THẦY PHÚ · QUAY CHỌN</small></div></div><select id="v7-class" aria-label="Chọn lớp" '+disabled()+'>'+state.classes.map(x=>'<option value="'+E(x.id)+'" '+(x.id===g.id?'selected':'')+'>'+E(x.name)+'</option>').join('')+'</select><div class="v7-top-tools">'+btn('classes','Lớp')+btn('slots','Các ô quay')+btn('teacher','Giáo viên')+btn('sound',state.sound?'🔊':'🔇','', ' aria-label="Âm thanh" ')+btn('fullscreen','⛶ TV','v72-tv', ' aria-label="Toàn màn hình" title="Phóng vòng quay theo màn hình TV" ')+btn('menu','☰','', ' aria-label="Menu" ')+'</div></header>'+
 '<main class="v7-main"><section class="v7-stage"><div class="v7-steps"><span class="'+(g.phase==='names'?'current':'')+'">① Chọn bạn</span><span class="'+(g.phase==='tasks'?'current':'')+'">② Nhận câu</span><span class="'+(g.phase==='review'?'current':'')+'">③ Trả bài</span><strong>LƯỢT '+g.round+'</strong></div><div class="v7-body">'+view+'<aside class="v7-control">'+compactProgress(g)+'<div class="v7-kicker">'+E(g.name)+' · '+(g.bonusDue?'✨ MAY MẮN':'LỊCH SỬ & ĐỊA LÍ')+'</div><h1>'+phaseLabel()+'</h1><div class="v7-counts">'+btn('manage-roster','Trong <b>'+n+'</b>','v73-roster-chip')+btn('safe-list','Ngoài <b>'+safe+'</b>','v7-safe v73-roster-chip')+btn('tasks','Cần ôn <b>'+pending+'</b>','v7-amber v73-roster-chip')+'</div><div class="v7-status '+(g.bonusDue?'v7-bonus':'')+'">'+bonusText()+'<small>'+(g.bonusDue?'Quay thẻ tích cực · thầy quyết định quyền lợi':'Sau 3 lượt hoàn thành có 1 lượt may mắn')+'</small></div>'+
 (g.phase==='names'?'<div class="v7-mode">'+btn('mode','Cá nhân',g.mode==='single'?'active':'',attr('mode','single')+disabled())+btn('mode','Sinh đôi',g.mode==='twins'?'active':'',attr('mode','twins')+disabled())+'</div><p class="v7-muted">'+n+' học sinh · '+list.length+' ô vé bằng nhau</p>':'<p class="v7-names">'+E(g.phase==='tasks'?name(currentTaskStudent()):selectedText())+'</p>')+
 (g.phase==='names'?quickHTML():'')+
 (g.phase!=='review'?'<div class="v7-read" id="v7-read">Sẵn sàng quay<small>'+(g.phase==='names'?'Mỗi vé là một ô bằng nhau':'Mỗi ô có xác suất bằng nhau')+'</small></div>'+btn('spin','QUAY','v7-primary',canSpin&&!spinning&&!blocked?'':'disabled')+btn('legend','Xem ô & xác suất','',disabled())+'<small class="v7-muted">Nhấn Space hoặc nút tâm vòng.</small>':'<p class="v7-muted">Thầy tự kiểm tra bài. Không tự sinh câu, tự chấm hoặc tự phạt.</p>'+btn('finish','XONG · LƯỢT MỚI','v7-primary',g.assignments.every(a=>a.outcome)&&!blocked?'':'disabled'))+
 (!n&&g.phase==='names'?'<p class="v7-note">Không còn học sinh đủ điều kiện. Mở “Đã thoát” hoặc thêm danh sách.</p>':'')+
 compactTools(g)+'</aside></div><footer class="v7-footer"><span>'+R.VERSION+' · Mọi quyết định do thầy xác nhận</span><div>'+btn('undo','↶ Hoàn tác','',g.history.length?disabled():'disabled')+btn('history','Lịch sử','',disabled())+'</div></footer></section>'+(notice?'<p class="v7-notice">'+E(notice)+' '+btn('dismiss','Đóng')+'</p>':'')+'</main>';
 if(g.phase!=='review'&&!spinning)requestAnimationFrame(()=>drawWheel($('#v7-canvas'),list,angle));
}
function quickStatus(p){
 return p.absent?'Vắng':p.safe?'Đã thoát':p.hidden?'Tạm ẩn':'Trong vòng';
}
function quickMatches(){
 return R.searchStudents(c(),quickQuery);
}
function decrementButton(p){
 return btn('decrement','−1 vé','v742-minus',attr('id',p.id)+' title="Gỡ đúng một vé tên, giữ ít nhất 1 vé" aria-label="Gỡ một vé tên của '+E(p.name)+'" '+(!spinning&&!blocked&&!p.safe&&!p.hidden&&!p.absent&&p.weight>1?'':'disabled'));
}
function quickDetail(){
 const p=pupil(quickId);
 if(p){
  const eligible=R.activeStudents(c()).some(x=>x.id===p.id),total=R.nameTicketPool(c()).length;
  const chance=eligible&&total?100*p.weight/total:0;
  const data=attr('id',p.id);
  return '<div class="v71-quick-selected"><div><strong>'+E(p.name)+'</strong><small>'+quickStatus(p)+' · '+p.weight+' vé · '+fmt(chance)+'%</small></div>'+btn('quick-clear','×','v71-clear','aria-label="Bỏ chọn học sinh"')+'</div>'+
   (eligible?'<div class="v71-multipliers">'+[2,3,4,8].map(n=>btn('quick-multiply','×'+n,n===8?'v71-x8':'',data+attr('value',n)+(p.weight<8&&idle()?'':'disabled'))).join('')+decrementButton(p)+'</div>':'')+
   '<div class="v71-quick-actions v73-quick-actions">'+
   (p.absent?btn('attendance','Có mặt','v7-good',data+(idle()?'':'disabled')):p.safe||p.hidden?btn('roster-move','+ Thêm vòng','v7-good',data+attr('move','restore')+(R.canMoveRoster(c(),p.id,'restore')?'':'disabled')):btn('reset-weight','1 vé','',data+(idle()?'':'disabled'))+btn('roster-move','Thoát vòng','v7-good',data+attr('move','exit')+(idle()?'':'disabled'))+btn('roster-move','Tạm ẩn','',data+attr('move','hide')+(idle()?'':'disabled')))+
   '</div>';
 }
 const query=R.normalize(quickQuery);if(!query)return '';
 const matches=quickMatches();
 return '<div class="v71-suggestions" role="group" aria-label="Học sinh tìm được">'+
 (matches.length?matches.slice(0,8).map(p=>btn('quick-select','<span>'+E(p.name)+'</span><small>HS '+(c().students.findIndex(x=>x.id===p.id)+1)+' · '+p.weight+' vé · '+quickStatus(p)+'</small>','v71-suggestion',attr('id',p.id))).join('')+
 (matches.length>8?'<small class="v7-muted">Nhập thêm họ hoặc tên để thu hẹp kết quả.</small>':''):
 '<small>Chưa có học sinh khớp tên.</small>'+btn('quick-add','+ Thêm '+E(query.slice(0,70)),'v7-good',query.length>=2&&query.length<=200&&idle()?'':'disabled'))+'</div>';
}
function quickHTML(){
 return '<section class="v71-quick"><div class="v71-quick-title"><strong>Can thiệp nhanh</strong>'+btn('teacher','Danh sách','v71-link')+'</div><input id="v71-quick-search" type="search" autocomplete="off" maxlength="200" placeholder="Nhập tên học sinh…" aria-label="Tìm hoặc thêm học sinh" value="'+E(quickQuery)+'" '+disabled()+'><div id="v71-quick-detail">'+quickDetail()+'</div><small class="v71-quick-note">Tìm tên · nhân vé · gỡ từng vé · chuyển vòng.</small></section>';
}
function refreshQuick(){
 const detail=$('#v71-quick-detail');if(detail)detail.innerHTML=quickDetail();
}
function wheelHTML(list,canSpin){
 const g=c();
 return '<div class="v7-wheel-zone"><div class="v7-wheel" id="v7-wheel"><canvas id="v7-canvas" role="img" aria-label="'+E(g.phase==='names'?'Vòng quay chọn học sinh':'Vòng quay chọn nhiệm vụ, các lát bằng nhau')+'"></canvas><div class="v7-pointer" aria-hidden="true"></div>'+btn('spin','<span>✦</span>QUAY','v7-hub',canSpin&&!blocked?'':'disabled')+'</div></div>';
}
const EVENT_HELP={
 teacher:'Thầy Phú trực tiếp chỉ định câu hỏi.',choose:'Học sinh tự chọn câu.',lucky:'Thầy quyết định quyền lợi.',revive:'Chọn một học sinh đã thoát để thêm lại vòng.',substitute:'Chọn bạn khác đồng ý thay thế; thầy xác nhận.',twins:'Thầy chọn thêm một bạn cùng trả bài.',hint:'Thầy gợi ý một từ khóa.',retry:'Cho trả lời lại một lần.',time:'Cho thêm thời gian suy nghĩ.',shield:'Thầy có thể cấp một thẻ bảo vệ.',swap:'Thầy chọn câu thay thế.',escape:'Thầy có thể xác nhận cho thoát vòng.',x2:'Thầy có thể nhân số vé ×2.',x3:'Thầy có thể nhân số vé ×3.',x4:'Thầy có thể nhân số vé ×4.',x8:'Thầy có thể nhân số vé ×8 (tối đa 8 vé).',review:'Nếu cần, ôn phần chưa thuộc vào một phần giờ ra chơi; vẫn bảo đảm thời gian nghỉ.',write:'Nếu cần, thầy chọn nội dung viết lại trên bảng; điều chỉnh số lần phù hợp.',challenge:'Thầy quyết định nhiệm vụ.'
};
function reviewHTML(){
 return '<div class="v7-review">'+c().assignments.map(a=>{
  const p=pupil(a.studentId),s=a.slot;let help=s.kind==='essay'?'Trả bài các câu tự luận '+s.label+'.':s.kind==='manual'?'Thầy Phú tự chỉ định câu hoặc bài tập.':EVENT_HELP[s.event]||'Thầy quyết định cách thực hiện.';
  const data=attr('id',p.id);
  const extra=!a.outcome&&['substitute','twins'].includes(s.event)?btn('participant','Chọn bạn '+(s.event==='substitute'?'thay thế':'cùng trả bài'),'v7-primary',data+attr('event',s.event)):s.event==='revive'?btn('safe-list','Chọn bạn hồi sinh','v7-good'):s.event==='shield'?btn('shield','+ Thẻ bảo vệ','v7-good',data):'';
  return '<article class="v7-result"><div class="v7-kicker">KẾT QUẢ VÒNG QUAY</div><h2>'+E(p.name)+'</h2><div class="v7-result-label">'+E(s.label)+'</div><p>'+E(help)+'</p><div class="v7-choice">'+btn('outcome','✓ Đã thuộc · Thoát vòng',a.outcome==='safe'?'v7-good active':'v7-good',data+attr('outcome','safe'))+btn('outcome','Cần ôn · Giữ lại',a.outcome==='keep'?'v7-amber active':'v7-amber',data+attr('outcome','keep'))+'</div><div class="v7-result-tools">'+[2,3,4,8].map(n=>btn('multiply','×'+n,'',data+attr('value',n))).join('')+decrementButton(p)+btn('add-review','Ra chơi ôn bài','',data)+btn('add-write','Viết 30 lần trên bảng','',data)+btn('teacher','Can thiệp khác','',data)+'</div>'+extra+'<small class="v7-muted">Số vé: '+p.weight+' · '+(a.outcome==='safe'?'Đã chọn thoát vòng':a.outcome==='keep'?'Đã chọn giữ lại':'Chưa xác nhận')+'</small></article>';
 }).join('')+'</div>';
}
async function spin(){
 if(spinning||blocked||panel||c().phase==='review')return;
 const next=R.clone(state),g=next.classes.find(x=>x.id===next.selectedClassId);
 const draws=g.phase==='names'?R.drawName(g,random):R.drawTask(g,random);
 // Persist the actual result BEFORE motion: reload cannot draw another winner.
 persist(next);spinning=true;
 document.querySelectorAll('#app button,#app select,#app input').forEach(x=>x.disabled=true);
 const canvas=$('#v7-canvas'),control=$('.v7-control');
 if(control)control.insertAdjacentHTML('beforeend',btn('skip','Bỏ qua hiệu ứng','v7-skip'));
 try{
  for(const draw of draws){
   const index=draw.pool.findIndex(x=>x.id===draw.winnerId);
   angle=await animateWheel(canvas,draw.pool,index,angle,{sound:state.sound,motion:state.motion,speed:'normal',onPointer:detail=>{
    const read=$('#v7-read');if(read){read.textContent=detail.entry.label;const small=document.createElement('small');small.textContent=detail.settled?'ĐÃ CHỌN':'Đang quay…';read.appendChild(small);}
   }});
  }
 }finally{spinning=false;angle=0;render();if(c().phase==='tasks'&&draws[0]?.pool[0]?.kind==='name')toast('Đã gọi: '+selectedText());}
}
function open(which,id=''){rosterTab=which==='manage-roster'?'in':'out';panel=which==='manage-roster'?'safe-list':which;selectedTeacher=id;dialogFilter='';if(which==='classes'){classTab='list';classError='';classSelection.clear();studentSelection.clear();classFilter='';selectionClass=c().id;}renderDialog();if(panel==='safe-list')$('#v73-roster-search')?.focus();}
function close(){panel='';$('#v7-dialog-root').innerHTML='';}
function renderDialog(){
 const root=$('#v7-dialog-root');if(!root)return;
 if(!panel){root.innerHTML='';return;}
 const g=c(),content=dialogContent(),scroll=panel==='safe-list'?$('#v73-roster-list')?.scrollTop||0:panel==='classes'?$('#v74-class-list')?.scrollTop||0:0;
 root.innerHTML='<div class="v7-shade" data-v7="backdrop"><section class="v7-dialog '+(panel==='safe-list'?'v73-roster-dialog':panel==='classes'?'v74-class-dialog':'')+'" role="dialog" aria-modal="true" aria-label="'+E(content.title)+'"><header><h2>'+E(content.title)+'</h2>'+btn('close','✕','', ' aria-label="Đóng" ')+'</header><div class="v7-dialog-body">'+content.body+'</div><footer>'+((panel==='safe-list'||panel==='classes'&&classTab==='students')?btn('undo','↶ Hoàn tác','',g.history.length?disabled():'disabled'):'')+btn('close','Đóng','v7-primary')+'</footer></section></div>';
 if(panel==='safe-list'||panel==='classes'){const list=$(panel==='safe-list'?'#v73-roster-list':'#v74-class-list');if(list)list.scrollTop=scroll;}
}
function readNames(raw,allowEmpty=false){
 if(!String(raw).trim()){if(allowEmpty)return [];throw Error('Dán ít nhất một họ tên.');}
 const parsed=parseRoster(raw);
 if(parsed.hasBlockingIssues)throw Error(parsed.warnings.join(' ')||'Danh sách còn hàng thiếu họ tên.');
 const names=parsed.names.map(R.normalize).filter(Boolean);
 if(!names.length||names.length>100||names.some(n=>n.length>200))throw Error('Danh sách phải có từ 1 đến 100 họ tên hợp lệ.');
 return names;
}
function previewNames(raw){
 if(!String(raw).trim())return 'Chưa nhập tên · có thể tạo lớp trống.';
 try{const parsed=parseRoster(raw);return parsed.names.length+' học sinh nhận diện'+(parsed.warnings.length?' · '+parsed.warnings.join(' '):'');}catch(err){return err.message;}
}
function visibleStudents(g){
 return classFilter?R.searchStudents(g,classFilter):g.students;
}
function classDialogContent(g){
 if(selectionClass!==g.id){selectionClass=g.id;studentSelection.clear();classFilter='';addDraft='';}
 for(const id of [...classSelection])if(!state.classes.some(x=>x.id===id))classSelection.delete(id);
 for(const id of [...studentSelection])if(!g.students.some(x=>x.id===id))studentSelection.delete(id);
 const tabs='<div class="v74-tabs" role="group" aria-label="Quản lý lớp">'+[['list','Danh sách lớp'],['students','Học sinh'],['create','+ Tạo lớp']].map(([t,label])=>btn('class-tab',label,classTab===t?'active':'',attr('tab',t)+'aria-pressed="'+(classTab===t)+'"')).join('')+'</div>';
 const error=classError?'<p class="v74-error" role="alert">'+E(classError)+'</p>':'';
 if(classTab==='create')return {title:'Tạo và lưu lớp mới',body:tabs+error+'<label>Tên lớp mới<input id="v7-new-class" maxlength="80" placeholder="Ví dụ: 7C" value="'+E(classDraft)+'"></label><label>Danh sách học sinh (không bắt buộc)<textarea id="v7-class-names" rows="6" placeholder="Dán từ Word/Excel hoặc mỗi dòng một họ tên">'+E(namesDraft)+'</textarea></label><p id="v74-preview" class="v7-muted">'+E(previewNames(namesDraft))+'</p><div class="v74-save">'+btn('create-class','Tạo & lưu lớp','v7-primary',disabled())+btn('class-tab','Quay lại','',attr('tab','list'))+'</div><p class="v7-muted">Có thể chỉ nhập tên lớp và lưu. Lớp mới được chọn ngay, dữ liệu tự lưu trên trình duyệt này.</p>'};
 if(classTab==='students'){
  const shown=visibleStudents(g);
  const ready=idle();
  const rows=shown.map(p=>'<div class="v74-edit-row"><input type="checkbox" data-change="student-select" data-id="'+E(p.id)+'" aria-label="Chọn '+E(p.name)+'" '+(studentSelection.has(p.id)?'checked ':'')+(ready?'':'disabled')+'><span class="v74-index">'+(g.students.findIndex(x=>x.id===p.id)+1)+'</span><div class="v74-edit-name"><strong>'+E(p.name)+'</strong><small>'+quickStatus(p)+' · '+p.weight+' vé</small></div>'+btn('delete-student','Xóa','v74-danger',attr('id',p.id)+(ready?'':'disabled'))+'</div>').join('');
  return {title:'Học sinh · '+g.name,body:tabs+error+'<div class="v74-summary"><strong>'+g.students.length+' học sinh</strong><span>Đã chọn '+studentSelection.size+'</span></div><input id="v74-class-search" type="search" placeholder="Tìm tên học sinh…" aria-label="Tìm học sinh trong lớp" value="'+E(classFilter)+'"><div class="v74-bulk">'+btn('student-select-all',classFilter?'Chọn tất cả kết quả':'Chọn tất cả','',shown.length&&ready?'':'disabled')+btn('student-select-none','Bỏ chọn','',studentSelection.size?'':'disabled')+btn('delete-selected-students','Xóa đã chọn ('+studentSelection.size+')','v74-danger',ready&&studentSelection.size?'':'disabled')+'</div><div id="v74-class-list" class="v74-list">'+(rows||'<p class="v73-empty">'+(classFilter?'Không tìm thấy tên.':'Lớp chưa có học sinh.')+'</p>')+'</div><details class="v74-add-box" '+(addDraft?'open':'')+'><summary>+ Nhập thêm học sinh</summary><textarea id="v74-add-names" rows="4" placeholder="Dán danh sách từ Word hoặc Excel">'+E(addDraft)+'</textarea><p id="v74-add-preview" class="v7-muted">'+E(previewNames(addDraft))+'</p>'+btn('add-students','Lưu học sinh','v7-primary',ready?'':'disabled')+'</details><p class="v7-muted">'+(ready?'Xóa học sinh sẽ bỏ mọi vé và nhiệm vụ ôn của bạn đó. Có thể hoàn tác ngay.':'Hoàn thành lượt đang chơi trước khi thêm/xóa học sinh.')+'</p>'};
 }
 const removable=state.classes;
 const rows=state.classes.map(x=>'<div class="v74-edit-row"><input type="checkbox" data-change="class-select" data-id="'+E(x.id)+'" aria-label="Chọn lớp '+E(x.name)+'" '+(classSelection.has(x.id)?'checked ':'')+disabled()+'><div class="v74-edit-name"><strong>'+E(x.name)+(x.id===g.id?' <small class="v74-active">Đang dùng</small>':'')+'</strong><small>'+x.students.length+' học sinh'+(x.phase==='names'?'':' · Đang có lượt chơi')+'</small></div>'+btn('class-edit-students','Mở','',attr('id',x.id))+btn('delete-class','Xóa','v74-danger',attr('id',x.id)+disabled())+'</div>').join('');
 return {title:'Quản lý lớp',body:tabs+error+'<div class="v74-summary"><strong>'+state.classes.length+' lớp</strong><span>Đã chọn '+classSelection.size+'</span></div><div class="v74-bulk">'+btn('class-select-all','Chọn tất cả','',removable.length?'':'disabled')+btn('class-select-none','Bỏ chọn','',classSelection.size?'':'disabled')+btn('delete-selected-classes','Xóa đã chọn ('+classSelection.size+')','v74-danger',classSelection.size?'':'disabled')+'</div><div id="v74-class-list" class="v74-list">'+rows+'</div><div class="v74-save">'+btn('class-tab','+ Tạo lớp mới','v7-primary',attr('tab','create'))+btn('backup','Tải bản sao')+'</div><details class="v74-add-box"><summary>Nhập dữ liệu cũ</summary><p class="v7-muted">Dữ liệu V6 không bị xóa bởi thao tác V7.</p>'+btn('import-legacy','Nhập thêm lớp từ V6')+'</details><p class="v7-muted">Mọi lớp đều xóa được, kể cả lớp có lượt chơi dở. Xóa lớp sẽ xóa dữ liệu V7 của lớp đó; nên tải bản sao trước. Nếu xóa hết lớp, web tạo một lớp trống.</p>'};
}
function dialogContent(){
 const g=c(),filter=dialogFilter.toLowerCase();
 if(panel==='participant'){const a=g.assignments.find(x=>x.studentId===selectedTeacher),event=a?.slot?.event;return {title:event==='twins'?'Chọn bạn cùng trả bài':'Chọn người thay thế',body:'<p>Chỉ thực hiện khi học sinh đồng ý và thầy xác nhận.</p><div class="v7-list">'+R.activeStudents(g).filter(p=>!g.selected.includes(p.id)).map(p=>'<div class="v7-row"><strong>'+E(p.name)+'</strong>'+btn('confirm-participant','Chọn','v7-primary',attr('id',p.id)+attr('event',event))+'</div>').join('')+'</div>'};}
 if(panel==='classes')return classDialogContent(g);
 if(panel==='slots')return {title:'Danh sách ô quay · mỗi ô 1 vé',body:'<p class="v7-muted">Không có nhóm ẩn. Tự luận ghi 1/2/3, không ghi 1–3. Các dạng câu khác do thầy chọn. Có '+g.slots.filter(s=>s.enabled).length+'/'+g.slots.length+' ô bật. Chỉ sửa giữa các lượt.</p><div class="v7-list">'+g.slots.map((s,i)=>'<div class="v7-row v7-slot-row"><input type="checkbox" aria-label="Bật ô '+E(s.label)+'" data-change="slot-enabled" data-id="'+E(s.id)+'" '+(s.enabled?'checked':'')+(idle()?'':' disabled')+'><input aria-label="Nội dung ô" data-change="slot-label" data-id="'+E(s.id)+'" value="'+E(s.label)+'" maxlength="80" '+(idle()?'':'disabled')+'><input type="color" aria-label="Màu ô" data-change="slot-color" data-id="'+E(s.id)+'" value="'+(s.color||R.COLORS[i%R.COLORS.length])+'" '+(idle()?'':'disabled')+'><span>1 vé</span>'+btn('delete-slot','Xóa','',attr('id',s.id)+(idle()?'':'disabled'))+'</div>').join('')+'</div><label>Thêm nhiều ô (mỗi dòng một ô)<textarea id="v7-slot-input" rows="4" placeholder="1/3/5&#10;2/6/7"></textarea></label>'+btn('add-slots','+ Thêm ô','v7-primary',idle()?'':'disabled')+btn('reset-slots','Khôi phục bộ ô mẫu','',idle()?'':'disabled')};
 if(panel==='safe-list'){
  const groups=R.rosterGroups(g),rows=groups[rosterTab]||groups.out;
  const ids=new Set(dialogFilter?R.searchStudents(g,dialogFilter).map(p=>p.id):rows.map(p=>p.id));
  const shown=rows.filter(p=>ids.has(p.id)),allRestore=groups.out.filter(p=>R.canMoveRoster(g,p.id,'restore'));
  const tabs='<div class="v73-roster-tabs" role="group" aria-label="Chọn danh sách">'+
   btn('roster-tab','Trong vòng <b>'+groups.in.length+'</b>',rosterTab==='in'?'active':'',attr('tab','in')+'aria-pressed="'+(rosterTab==='in')+'"')+
   btn('roster-tab','Ngoài vòng <b>'+groups.out.length+'</b>',rosterTab==='out'?'active':'',attr('tab','out')+'aria-pressed="'+(rosterTab==='out')+'"')+'</div>';
  const list=shown.map(p=>{
   const data=attr('id',p.id),ordinal=g.students.findIndex(x=>x.id===p.id)+1;
   const actions=rosterTab==='out'?btn('roster-move','+ Thêm vòng','v7-good',data+attr('move','restore')+(R.canMoveRoster(g,p.id,'restore')?'':'disabled')):
    btn('roster-move','Thoát vòng','v7-good',data+attr('move','exit')+(R.canMoveRoster(g,p.id,'exit')?'':'disabled'))+btn('roster-move','Tạm ẩn','',data+attr('move','hide')+(R.canMoveRoster(g,p.id,'hide')?'':'disabled'));
   return '<div class="v73-roster-row"><span class="v73-roster-index">'+ordinal+'</span><div class="v73-roster-name"><strong>'+E(p.name)+'</strong><small>'+(rosterTab==='out'?(p.safe?'Đã thoát':'Tạm ẩn')+' · thêm lại 1 vé':p.weight+' vé')+'</small></div><div class="v73-roster-actions">'+actions+'</div></div>';
  }).join('');
  return {title:'Quản lý vòng quay',body:tabs+'<div class="v73-roster-search"><input id="v73-roster-search" type="search" aria-label="Tìm học sinh" placeholder="Tìm tên học sinh…" value="'+E(dialogFilter)+'"><span>'+shown.length+'/'+rows.length+'</span></div><div id="v73-roster-list" class="v73-roster-list">'+(list||'<p class="v73-empty">'+(dialogFilter?'Không tìm thấy học sinh.':rosterTab==='out'?'Chưa có học sinh ngoài vòng.':'Không còn học sinh trong vòng.')+'</p>')+'</div><div class="v73-roster-bottom"><small>'+groups.absent.length+' vắng · '+(g.phase==='names'?'Thao tác có hiệu lực ngay.':'Đang có lượt chơi; giữ nguyên người đang trả bài.')+'</small><div class="v74-roster-extra">'+btn('roster-edit','Sửa / xóa tên','',idle()?'':'disabled')+(rosterTab==='out'?btn('roster-restore-all','+ Thêm tất cả','',allRestore.length&&g.phase==='names'?'':'disabled'):'')+'</div></div>'};
 }
 if(panel==='tasks')return {title:'Theo dõi ôn lại & viết bảng',body:'<p class="v7-muted">Chỉ ghi nhận khi thầy xác nhận. Ưu tiên ôn tập, bảo đảm thời gian nghỉ và không tự động xử lý.</p><div class="v7-list">'+(g.tasks.map(t=>'<div class="v7-row v7-task-row"><div><strong>'+E(name(t.studentId))+'</strong><small>'+E(t.kind==='write'?'Viết 30 lần trên bảng (có thể điều chỉnh)':'Ra chơi ôn bài')+' · '+E(t.note||'Thầy chỉ định nội dung')+'</small></div>'+btn('task-done',t.done?'Đã xong ✓':'Xác nhận xong',t.done?'v7-good':'',attr('id',t.id))+btn('task-remove','Hủy','',attr('id',t.id))+'</div>').join('')||'<p>Chưa có nhiệm vụ cần theo dõi.</p>')+'</div>'};
 if(panel==='teacher'){
  const students=filter?R.searchStudents(g,dialogFilter):g.students;
  return {title:'Thầy Phú · Giáo viên can thiệp',body:'<p class="v7-muted">Chọn đúng học sinh. Tên tối đa 8 vé, các thao tác do thầy quyết định. Trạng thái/điểm V7 riêng với KTTX cũ.</p><label>Tìm học sinh<input id="v7-student-search" type="search" placeholder="Nhập họ tên" value="'+E(dialogFilter)+'"></label><div class="v7-list">'+students.map(p=>'<article class="v7-person '+(selectedTeacher===p.id?'selected':'')+'"><strong>'+E(p.name)+'</strong><small>'+p.weight+' vé · '+(p.safe?'Đã thoát':p.absent?'Vắng':p.hidden?'Tạm ẩn':'Trong vòng')+' · '+fmt(p.score)+' điểm · '+p.shield+' bảo vệ</small><div class="v7-result-tools">'+[2,3,4,8].map(n=>btn('multiply','×'+n,'',attr('id',p.id)+attr('value',n))).join('')+decrementButton(p)+btn('reset-weight','1 vé','',attr('id',p.id))+btn(p.safe?'restore':'safe',p.safe?'Thêm lại':'Thoát vòng','v7-good',attr('id',p.id)+((p.safe?canRestore(p.id):idle())?'':'disabled'))+btn('attendance',p.absent?'Có mặt':'Vắng','',attr('id',p.id)+(idle()?'':'disabled'))+btn('hide',p.hidden?'Hiện lại':'Tạm ẩn','',attr('id',p.id)+(idle()?'':'disabled'))+btn('add-review','Ôn bài','',attr('id',p.id))+btn('add-write','Viết bảng','',attr('id',p.id))+btn('shield','+ Bảo vệ','',attr('id',p.id))+[1,2,-2].map(n=>btn('score',(n>0?'+':'')+n+'đ','',attr('id',p.id)+attr('value',n))).join('')+'</div></article>').join('')+'</div>'};
 }
 if(panel==='legend'){
  const names=c().phase==='names',entries=names?R.namePool(g):R.taskPool(g),total=entries.reduce((n,e)=>n+e.weight,0);
  return {title:'Các ô và xác suất thực',body:'<p class="v7-muted">'+total+' ô bằng nhau · '+(names?entries.length+' học sinh. Xác suất = số vé của học sinh / tổng vé.':'Tất cả ô nhiệm vụ cùng 1 vé.')+'</p><div class="v7-list">'+entries.map(e=>'<div class="v7-row"><span class="v7-dot" style="background:'+E(e.color)+'"></span><strong>'+E(e.label)+(names?' <small>· HS '+(g.students.findIndex(p=>p.id===e.playerId)+1)+'</small>':'')+'</strong>'+(names?'<span>'+e.weight+' ô</span>':'')+'<span>'+fmt(total?100*e.weight/total:0)+'%</span></div>').join('')+'</div>'};
 }
 if(panel==='history')return {title:'Lịch sử lượt quay',body:'<div class="v7-list">'+(g.log.slice().reverse().map(x=>'<div class="v7-row"><small>Lượt '+E(x.round)+'</small><strong>'+E(x.message)+'</strong></div>').join('')||'<p>Chưa có lịch sử.</p>')+'</div>'};
 return {title:'Cài đặt & dữ liệu',body:'<p>V7.4 hỗ trợ tạo lớp trống, lưu danh sách và xóa hàng loạt. Mỗi vé tên là một lát riêng. Dữ liệu V6 vẫn giữ nguyên trên trình duyệt này.</p><div class="v7-menu-grid">'+btn('backup','Tải bản sao V7')+btn('restore-backup','Nhập bản sao V7')+btn('motion',state.motion==='reduced'?'Hiệu ứng: giảm':'Hiệu ứng: đầy đủ')+btn('fullscreen','Toàn màn hình')+btn('reset-round','Bắt đầu ván mới','',idle()?'':'disabled')+'</div><input type="file" accept=".json,application/json" id="v7-file" hidden><p><a href="./?legacy=1">Mở bản V6 · đề cương & KTTX</a></p><p class="v7-muted">Nên tải bản sao V7 và bản sao V6 riêng trước khi đổi máy.</p>'};
}
function confirmTask(id,kind){
 const assignment=c().assignments.find(a=>a.studentId===id);
 const note=prompt((kind==='write'?'Nội dung cần viết lại trên bảng (có thể điều chỉnh số lần):':'Nội dung cần ôn lại vào một phần giờ ra chơi:'),assignment?.slot?.label||'');
 if(note===null)return;
 if(!confirm('Xác nhận ghi nhận nhiệm vụ ôn tập cho '+name(id)+'?'))return;
 mutate(g=>R.addTask(g,id,kind,note));toast('Đã ghi nhận nhiệm vụ ôn tập.');
}
function download(raw,filename){
 const url=URL.createObjectURL(new Blob([raw],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
}
document.addEventListener('click',async e=>{
 const el=e.target.closest('[data-v7]');if(!el||el.disabled)return;
 const a=el.dataset.v7,id=el.dataset.id; if(a==='backdrop'&&e.target!==el)return;
 try{
  if(a==='skip'){skipWheel($('#v7-canvas'));return;}
  if(a==='raw-backup'){download(localStorage.getItem(KEY)||'','v7-recovery.json');return;}
  if(spinning||blocked)return;
  if(a==='close'||a==='backdrop'){close();return;}
  if(a==='roster-edit'){open('classes');classTab='students';renderDialog();return;}
  if(a==='roster-tab'){if(!['in','out'].includes(el.dataset.tab))return;rosterTab=el.dataset.tab;dialogFilter='';renderDialog();const list=$('#v73-roster-list');if(list)list.scrollTop=0;return;}
  if(a==='roster-move'){const move=el.dataset.move;mutate(g=>R.moveRoster(g,[id],move));toast((move==='restore'?'Đã thêm vòng: ':move==='exit'?'Đã thoát vòng: ':'Đã tạm ẩn: ')+name(id));return;}
  if(a==='roster-restore-all'){if(!idle())return;const ids=R.rosterGroups(c()).out.filter(p=>R.canMoveRoster(c(),p.id,'restore')).map(p=>p.id);if(!ids.length||!confirm('Thêm lại '+ids.length+' học sinh ngoài vòng, mỗi bạn 1 vé?'))return;mutate(g=>R.moveRoster(g,ids,'restore'));toast('Đã thêm lại '+ids.length+' học sinh.');return;}
  if(a==='quick-select'){if(!idle()||!pupil(id))return;quickId=id;quickQuery=pupil(id).name;const input=$('#v71-quick-search');if(input)input.value=quickQuery;refreshQuick();return;}
  if(a==='quick-clear'){quickId='';quickQuery='';const input=$('#v71-quick-search');if(input){input.value='';input.focus();}refreshQuick();return;}
  if(a==='quick-add'){if(!idle()||quickMatches().length)throw Error('Chọn học sinh đã có hoặc nhập tên mới.');const value=R.normalize(quickQuery);if(!confirm('Thêm '+value+' vào lớp '+c().name+'?'))return;const newId=R.newId();quickId=newId;quickQuery=value;try{mutate(g=>R.addStudent(g,value,newId));}catch(err){quickId='';throw err;}toast('Đã thêm học sinh với 1 vé.');return;}
  if(a==='quick-multiply'){if(!idle()||quickId!==id||!R.activeStudents(c()).some(p=>p.id===id))throw Error('Chọn học sinh đang trong vòng.');mutate(g=>R.adjust(g,id,'multiply',Number(el.dataset.value)));toast('Đã cập nhật '+name(id)+': '+pupil(id).weight+' vé.');return;}
  if(a==='quick-restore'){if(!idle()||quickId!==id||!pupil(id)?.hidden||pupil(id)?.absent)throw Error('Chỉ thêm lại học sinh đang tạm ẩn.');mutate(g=>R.adjust(g,id,'restore'));return;}
  if(['classes','slots','safe-list','manage-roster','tasks','teacher','legend','history','menu','participant'].includes(a)){open(a,id||'');return;}
  if(a==='confirm-participant'){if(!confirm('Xác nhận học sinh đồng ý tham gia?'))return;const original=selectedTeacher,event=el.dataset.event;mutate(g=>R.changeParticipant(g,original,id,event));close();return;}
  if(a==='spin'){await spin();return;}
  if(a==='fullscreen'){if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen();return;}
  if(a==='sound'){mutate((g,s)=>{s.sound=!s.sound;});setSoundEnabled(state.sound);return;}
  if(a==='motion'){mutate((g,s)=>{s.motion=s.motion==='reduced'?'full':'reduced';});return;}
  if(a==='dismiss'){notice='';render();return;}
  if(a==='mode'){if(!idle())return;mutate(g=>{R.checkpoint(g);g.mode=el.dataset.mode;});return;}
  if(a==='outcome'){mutate(g=>R.setOutcome(g,id,el.dataset.outcome));return;}
  if(a==='finish'){mutate(R.finishTurn);return;}
  if(a==='undo'){mutate(R.undo);return;}
  if(a==='decrement'){mutate(g=>R.adjust(g,id,'decrement'));toast('Đã gỡ 1 vé của '+name(id)+' · Còn '+pupil(id).weight+' vé.');return;}
  if(a==='multiply'||a==='reset-weight'||a==='shield'||a==='score'){
   mutate(g=>R.adjust(g,id,a==='multiply'?'multiply':a==='reset-weight'?'weight':a, a==='reset-weight'||a==='shield'?1:Number(el.dataset.value)));
   toast('Đã cập nhật '+name(id));return;
  }
  if(a==='safe'||a==='restore'||a==='attendance'||a==='hide'){
   if(a==='restore'?!canRestore(id):!idle())throw Error('Chỉnh danh sách giữa các lượt hoặc hồi sinh khi xác nhận bài.');
   mutate(g=>R.adjust(g,id,a,a==='attendance'?!pupil(id).absent:a==='hide'?!pupil(id).hidden:undefined));return;
  }
  if(a==='restore-all'){if(!idle()||!confirm('Thêm lại tất cả học sinh đã thoát với 1 vé?'))return;mutate(g=>{R.checkpoint(g);for(const p of g.students)if(p.safe&&!p.absent){p.safe=false;p.hidden=false;p.weight=1;}});return;}
  if(a==='add-review'||a==='add-write'){confirmTask(id,a==='add-write'?'write':'review');return;}
  if(a==='task-done'||a==='task-remove'){if(a==='task-remove'&&!confirm('Hủy nhiệm vụ này?'))return;mutate(g=>R.markTask(g,id,a==='task-remove'));return;}
  if(a==='choose-class'||a==='class-edit-students'){classError='';if(a==='class-edit-students'){classTab='students';classFilter='';studentSelection.clear();}mutate((g,s)=>{if(!s.classes.some(x=>x.id===id))throw Error('Lớp không tồn tại.');s.selectedClassId=id;});if(a==='choose-class')close();return;}
  if(a==='class-tab'){
   if(!['list','students','create'].includes(el.dataset.tab))return;
   classTab=el.dataset.tab;classError='';renderDialog();return;
  }
  if(a==='student-select-all'||a==='student-select-none'){
   if(a==='student-select-all'){if(!idle())return;for(const p of visibleStudents(c()))studentSelection.add(p.id);}else studentSelection.clear();
   renderDialog();return;
  }
  if(a==='class-select-all'||a==='class-select-none'){
   if(a==='class-select-all'){for(const x of state.classes)classSelection.add(x.id);}else classSelection.clear();
   renderDialog();return;
  }
  if(a==='delete-student'||a==='delete-selected-students'){
   const ids=a==='delete-student'?[id]:[...studentSelection];
   if(!idle()||!ids.length)throw Error('Chỉ xóa học sinh giữa các lượt.');
   const label=ids.length===1?name(ids[0]):ids.length+' học sinh';
   if(!confirm('Xóa '+label+' khỏi lớp '+c().name+' và toàn bộ vé tên tương ứng? Có thể hoàn tác ngay.'))return;
   mutate(g=>R.deleteStudents(g,ids));for(const x of ids)studentSelection.delete(x);
   renderDialog();toast('Đã xóa '+ids.length+' học sinh.');return;
  }
  if(a==='delete-class'||a==='delete-selected-classes'){
   const ids=a==='delete-class'?[id]:[...classSelection];
   if(!ids.length)return;
   const targets=state.classes.filter(x=>ids.includes(x.id));
   if(targets.length!==ids.length)throw Error('Danh sách lớp đã thay đổi; chọn lại lớp.');
   const label=ids.length===1?targets[0].name:ids.length+' lớp';
   const pending=targets.filter(x=>x.phase!=='names');
   const warning=pending.length?'\n\nLớp đang có lượt chưa hoàn thành: '+pending.map(x=>x.name).join(', ')+'. Xác nhận sẽ hủy lượt chơi của lớp bị xóa.':'';
   if(!confirm('Xóa '+label+' và dữ liệu V7 của lớp? Chỉ khôi phục được bằng bản sao đã tải.'+warning+(ids.length===state.classes.length?'\n\nWeb sẽ tạo một lớp trống mới, không tự tạo lại 7C.':'')))return;
   mutate((g,s)=>R.deleteClasses(s,ids,{discardPending:pending.length>0}));
   classSelection.clear();studentSelection.clear();classError='';renderDialog();toast('Đã xóa '+label+'.');return;
  }
  if(a==='create-class'||a==='add-students'){
   classError='';
   if(a==='create-class'){
    classDraft=$('#v7-new-class')?.value??classDraft;namesDraft=$('#v7-class-names')?.value??namesDraft;
    const names=readNames(namesDraft,true),label=R.normalize(classDraft);
    if(!label)throw Error('Nhập tên lớp trước khi lưu.');
    mutate((g,s)=>R.createClass(s,label,names),{paint:false});
    classDraft='';namesDraft='';addDraft='';classFilter='';classTab='students';studentSelection.clear();render();renderDialog();
    toast('Đã tạo và lưu lớp '+c().name+' · '+c().students.length+' học sinh.');
   }else{
    addDraft=$('#v74-add-names')?.value??addDraft;const names=readNames(addDraft);
    if(!idle())throw Error('Hoàn thành lượt hiện tại trước khi thêm học sinh.');
    mutate(g=>R.addStudents(g,names),{paint:false});addDraft='';render();renderDialog();toast('Đã lưu thêm '+names.length+' học sinh.');
   }
   return;
  }
  if(a==='import-legacy'){
   const old=readLegacy();if(!old)throw Error('Chưa có dữ liệu V6 trên trình duyệt này.');
   const imported=R.fromLegacy(old);mutate((g,s)=>{for(const x of imported.classes){const existing=s.classes.find(z=>z.id===x.id);if(!existing){if(s.classes.length<50)s.classes.push(x);}else if(existing.phase==='names'){const known=new Set(existing.students.map(p=>p.id));existing.students.push(...x.students.filter(p=>!known.has(p.id)).slice(0,100-existing.students.length));}}});toast('Đã nhập thêm lớp và tên chưa có. Không ghi đè dữ liệu hiện có.');return;
  }
  if(a==='add-slots'||a==='delete-slot'||a==='reset-slots'){
   if(!idle())throw Error('Chỉ sửa ô giữa các lượt.');
   const text=$('#v7-slot-input')?.value||'';
   if(a==='reset-slots'&&!confirm('Khôi phục 42 ô mẫu?'))return;
   mutate(g=>{R.checkpoint(g);if(a==='delete-slot')g.slots=g.slots.filter(s=>s.id!==id);else if(a==='reset-slots')g.slots=R.defaultSlots();else{const rows=text.split(/\r?\n/u).map(R.normalize).filter(Boolean);if(!rows.length||g.slots.length+rows.length>150)throw Error('Nhập ít nhất 1 ô, tối đa 150 ô.');g.slots.push(...rows.map(s=>R.normalizeSlot(s)));}});return;
  }
  if(a==='backup'){download(JSON.stringify({format:'vong-quay-v7',data:state},null,2),'vong-quay-v7-backup.json');return;}
  if(a==='restore-backup'){$('#v7-file').click();return;}
  if(a==='reset-round'){if(!idle()||!confirm('Bắt đầu ván V7 mới? Danh sách lớp, ô quay và ghi chú vẫn được giữ.'))return;mutate(g=>{R.checkpoint(g);g.students.forEach(p=>{p.safe=false;p.weight=1;p.hidden=false;});g.normalCompleted=0;g.bonusDue=false;g.round=1;g.log=[];});return;}
 }catch(err){if(panel==='classes'){classError=err.message||'Chưa thực hiện được.';renderDialog();}toast(err.message||'Chưa thực hiện được.');}
});
document.addEventListener('change',async e=>{
 const el=e.target;if(!state||spinning||blocked)return;
 try{
  if(el.id==='v7-class'){mutate((g,s)=>{s.selectedClassId=el.value;});return;}
  if(el.dataset.change==='class-select'||el.dataset.change==='student-select'){const set=el.dataset.change==='class-select'?classSelection:studentSelection;if(el.checked)set.add(el.dataset.id);else set.delete(el.dataset.id);renderDialog();return;}
  if(el.id==='v7-file'){
   const file=el.files?.[0];if(!file)return;if(file.size>8*1024*1024)throw Error('Bản sao quá lớn.');
   const raw=JSON.parse(await file.text());if(raw.format!=='vong-quay-v7')throw Error('Chọn bản sao V7.');
   const next=R.validate(raw.data);if(!confirm('Nhập bản sao sẽ thay dữ liệu V7. Đã sao lưu bản hiện tại?'))return;
   persist(next);close();render();toast('Đã khôi phục V7.');return;
  }
  if(el.dataset.change?.startsWith('slot-')){
   if(!idle())throw Error('Chỉ sửa ô giữa các lượt.');
   const id=el.dataset.id;mutate(g=>{const i=g.slots.findIndex(s=>s.id===id);if(i<0)throw Error('Ô không tồn tại.');const old=g.slots[i];R.checkpoint(g);g.slots[i]=R.normalizeSlot(el.dataset.change==='slot-label'?el.value:old.label,id,el.dataset.change==='slot-enabled'?el.checked:old.enabled,el.dataset.change==='slot-color'?el.value:old.color);});return;
  }
 }catch(err){toast(err.message);renderDialog();}
});
document.addEventListener('input',e=>{const el=e.target;if(el.id==='v7-new-class'){classDraft=el.value;return;}if(el.id==='v7-class-names'){namesDraft=el.value;const p=$('#v74-preview');if(p)p.textContent=previewNames(namesDraft);return;}if(el.id==='v74-add-names'){addDraft=el.value;const p=$('#v74-add-preview');if(p)p.textContent=previewNames(addDraft);return;}if(el.id==='v74-class-search'){classFilter=el.value;const pos=el.selectionStart;renderDialog();const n=$('#v74-class-search');n?.focus();try{n?.setSelectionRange(pos,pos);}catch{}return;}if(e.target.id==='v71-quick-search'){quickQuery=e.target.value;quickId='';refreshQuick();return;}if(e.target.id==='v73-roster-search'){dialogFilter=e.target.value;const pos=e.target.selectionStart;renderDialog();const next=$('#v73-roster-search');next?.focus();try{next?.setSelectionRange(pos,pos);}catch{}return;}if(e.target.id==='v7-student-search'){dialogFilter=e.target.value;const pos=e.target.selectionStart;renderDialog();const next=$('#v7-student-search');next?.focus();try{next?.setSelectionRange(pos,pos);}catch{}}});
document.addEventListener('keydown',e=>{
 if(e.key==='Enter'&&e.target.id==='v71-quick-search'){e.preventDefault();const matches=quickMatches();if(matches.length===1&&!spinning&&!blocked){quickId=matches[0].id;quickQuery=matches[0].name;e.target.value=quickQuery;refreshQuick();}return;}
 if(e.key==='Escape'&&panel){close();return;}
 if(e.code==='Space'&&!e.repeat&&!panel&&!/^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(e.target.tagName)){e.preventDefault();spin().catch(err=>toast(err.message));}
});
window.addEventListener('resize',()=>{if(state&&!spinning&&c().phase!=='review')drawWheel($('#v7-canvas'),pool(),angle);});
window.addEventListener('storage',e=>{if(e.key===KEY&&e.newValue!==lastRaw){blocked=true;skipWheel($('#v7-canvas'));toast('Dữ liệu đã đổi ở tab khác. Hãy tải lại trang.');}});
document.addEventListener('visibilitychange',()=>{if(document.hidden){stopAudio();if(spinning)skipWheel($('#v7-canvas'));}});
init();
