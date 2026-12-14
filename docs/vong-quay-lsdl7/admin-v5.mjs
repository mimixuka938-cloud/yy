import {esc,TYPE_LABELS,SUBJECT_LABELS,optionsHtml,questionScopeKey} from './ui.mjs?v=5.1.1';
import {prepareV4Deck,questionsForFilters,filterDescription} from './admin-v4.mjs?v=5.1.1';
import {defaultTaskTemplates,expandedTaskTemplates,inspectTaskTemplates,MAX_TASK_TEMPLATES} from './task-templates.mjs?v=5.1.1';

const copy=value=>structuredClone(value);
export const WORKSHEET_SET_ID='worksheet-calculator-v1';
export const ALL_FILTERS=Object.freeze({subject:'all',type:'all',section:'all'});
const TYPES=['mcq','tf','short','essay'];
const typeLabel=type=>type==='short'?'Tính toán / ngắn':TYPE_LABELS[type]||type;
function btn(action,label,kind='outline-button',attrs=''){return '<button class="'+kind+'" data-action="'+action+'" '+attrs+'>'+label+'</button>';}
export function sourceIdentity(q){return String(q.sourceSetId||q.deckId||'')+'::'+String(q.sourceQuestionId||q.parentQuestionId||q.sourceId||q.id);}

/** Source IDs survive a deck merge and edits to displayed wording. */
export function prepareV5Deck(deck){
  if(!deck||!Array.isArray(deck.questions))return deck;
  for(const q of deck.questions){q.sourceSetId||=q.deckId||deck.id;q.sourceQuestionId||=q.parentQuestionId||q.sourceId||q.id;}
  prepareV4Deck(deck);
  const defaults=defaultTaskTemplates(deck.questions).templates;
  if(!Array.isArray(deck.taskTemplates))deck.taskTemplates=defaults;
  else for(const extra of defaults.filter(t=>t.id.startsWith('v5-extra-')))if(deck.taskTemplates.length<MAX_TASK_TEMPLATES&&!deck.taskTemplates.some(t=>t.id===extra.id))deck.taskTemplates.push(copy(extra));
  deck.taskTemplatesVersion=1;
  return deck;
}

/** Append the expanded library by stable ID; never replace teacher choices. */
export function appendExpandedTemplates(questions,templates=[]){
  const next=copy(Array.isArray(templates)?templates:[]),seen=new Set(next.map(item=>item.id));
  const defaults=expandedTaskTemplates(questions,{report:false}).templates;
  let added=0,limited=0;
  for(const item of defaults){
    if(seen.has(item.id))continue;
    if(next.length>=MAX_TASK_TEMPLATES){limited++;continue;}
    next.push(copy(item));seen.add(item.id);added++;
  }
  return {templates:next,added,limited,total:next.length};
}

/** Existing turns keep their exact bank until idle. Reopening never duplicates. */
export function installV51Templates(deck,{locked=false,force=false}={}){
  if(!deck||!Array.isArray(deck.questions))return {added:0,limited:0,total:0,queued:false,changed:false};
  if(!force&&(deck.v51TemplatesVersion===1||deck.v51TemplatesPending))return {added:0,limited:0,total:(deck.pendingTaskTemplates||deck.taskTemplates||[]).length,queued:!!deck.v51TemplatesPending,changed:false};
  const result=appendExpandedTemplates(deck.questions,deck.pendingTaskTemplates||deck.taskTemplates||[]);
  if(locked){deck.pendingTaskTemplates=result.templates;deck.v51TemplatesPending=true;}
  else{deck.taskTemplates=result.templates;deck.v51TemplatesVersion=1;delete deck.pendingTaskTemplates;delete deck.v51TemplatesPending;}
  return {...result,queued:locked,changed:true};
}

/** This release opens all imported types once; later filter choices persist. */
export function installV51State(state,{locked=true}={}){
  if(!state?.settings||!Array.isArray(state.decks))return {changed:false,added:0,limited:0,openedAll:false};
  const openedAll=state.settings.v51ExpansionVersion!==1;
  if(openedAll){queueFilters(state.settings,ALL_FILTERS,locked);state.settings.v51ExpansionVersion=1;}
  let changed=openedAll,added=0,limited=0;
  for(const deck of state.decks){const result=installV51Templates(deck,{locked});changed||=result.changed;added+=result.added;limited+=result.limited;}
  return {changed,added,limited,openedAll};
}

/** New V5 defaults affect the next idle turn only; old scores and draws stay intact. */
export function applyV5Defaults(settings){
  if(settings.v5DefaultsVersion!==1){
    settings.taskMode='templates';settings.eventShare=.15;settings.eventPreset='compact';
    settings.v5DefaultsVersion=1;
  }
  if(settings.v51DefaultsVersion!==1){
    settings.taskMode='templates';settings.eventShare=.15;settings.eventPreset='all';
    settings.v51DefaultsVersion=1;
  }
  if(!['templates','slots','legacy'].includes(settings.taskMode))settings.taskMode='templates';
  if(typeof settings.eventShare!=='number'||!Number.isFinite(settings.eventShare)||settings.eventShare<0||settings.eventShare>.8)settings.eventShare=.15;
  settings.tvProfile??='classroom-45';settings.tvMax??=true;
  return settings;
}
export function syncIdleV5Settings(game,settings){
  if(game?.rulesVersion!==3||game.turn||game.pendingDraw||game.phase!=='idle')return false;
  applyV5Defaults(settings);game.settings||={};
  const next={taskMode:settings.taskMode,eventShare:settings.eventShare,eventPreset:settings.eventPreset||'all'};
  const changed=Object.entries(next).some(([key,value])=>game.settings[key]!==value);
  Object.assign(game.settings,next);
  return changed;
}
export function queueFilters(settings,filters,locked){
  const next={subject:filters.subject||'all',type:filters.type||'all',section:filters.section||'all'};
  if(locked)settings.pendingFilters=next;
  else{Object.assign(settings,next);delete settings.pendingFilters;}
  return next;
}
export function applyPendingV5(state,game,worksheet){
  if(!state||!game||game.turn||game.pendingDraw||game.phase!=='idle')return {changed:false,worksheetAdded:0};
  let changed=false,worksheetAdded=0;
  if(state.settings.pendingFilters){Object.assign(state.settings,state.settings.pendingFilters);delete state.settings.pendingFilters;changed=true;}
  const deck=state.decks.find(d=>d.id===state.selectedDeckId)||state.decks[0];
  if(deck?.pendingTaskTemplates){deck.taskTemplates=copy(deck.pendingTaskTemplates);delete deck.pendingTaskTemplates;changed=true;}
  if(deck?.v5WorksheetPending&&worksheet){const merged=mergeWorksheet(deck,worksheet);Object.assign(deck,merged.deck);worksheetAdded=merged.added;delete deck.v5WorksheetPending;changed=true;}
  if(deck?.v51TemplatesPending){
    // Recheck after a queued worksheet merge so all fixed source IDs can bind.
    const expanded=appendExpandedTemplates(deck.questions,deck.taskTemplates);
    deck.taskTemplates=expanded.templates;deck.v51TemplatesVersion=1;delete deck.v51TemplatesPending;changed=true;
  }
  return {changed,worksheetAdded};
}

/** The known worksheet is added once per stable source, without rewriting originals. */
export function mergeWorksheet(deck,worksheet){
  if(!deck?.questions||!Array.isArray(worksheet?.questions))throw new Error('Chưa đọc được nội dung phiếu máy tính.');
  const result=prepareV5Deck(copy(deck)),seen=new Set(result.questions.map(sourceIdentity));
  let added=0,duplicates=0;
  for(const original of worksheet.questions){
    const q=copy(original);q.sourceSetId=q.sourceSetId||WORKSHEET_SET_ID;q.sourceQuestionId||=q.parentQuestionId||q.sourceId||q.id;
    const key=sourceIdentity(q);if(seen.has(key)){duplicates++;continue;}
    q.deckId=result.id;q.sourceSetLabel=q.sourceSetLabel||'Phiếu máy tính';
    if(result.questions.some(old=>old.id===q.id))q.id=WORKSHEET_SET_ID+':'+q.id;
    if(result.questions.some(old=>old.id===q.id))throw new Error('Mã câu trong phiếu bị trùng. Hãy đối chiếu bộ đề trước khi ghép.');
    result.questions.push(q);seen.add(key);added++;
  }
  result.worksheetVersion=1;
  result.sourceSets=[...(result.sourceSets||[]).filter(s=>s.id!==WORKSHEET_SET_ID),{id:WORKSHEET_SET_ID,label:'Phiếu máy tính · dân số, mật độ và Đúng–Sai',sourceCount:14,answerItems:26}];
  return {deck:result,added,duplicates};
}

export function templateInventory(deck,filters={}){
  const all=deck?.questions||[],active=questionsForFilters(deck,filters),enabled=all.filter(q=>q.enabled!==false&&!q.disabled);
  const report=inspectTaskTemplates(active,deck?.taskTemplates||[]);
  const types=TYPES.map(type=>({type,label:typeLabel(type),total:all.filter(q=>q.type===type).length,active:active.filter(q=>q.type===type).length}));
  const sources=new Set(all.map(sourceIdentity)),activeSources=new Set(active.map(sourceIdentity));
  const worksheet=all.filter(q=>q.sourceSetId===WORKSHEET_SET_ID);
  const answerItems=all.reduce((n,q)=>n+(q.type==='tf'?Math.max(1,q.statements?.length||q.statementCount||1):1),0);
  return {total:sources.size,active:activeSources.size,questionTotal:all.length,disabled:all.length-enabled.length,types,templates:report.entries.length,
    configuredTemplates:deck?.taskTemplates?.length||0,unavailable:report.disabledTemplates?.filter(x=>x.enabled!==false).length||0,worksheet:worksheet.length,answerItems,report};
}
export function inventoryHtmlV5(deck,filters={},{compact=false}={}){
  const info=templateInventory(deck,filters),scope=filterDescription(filters,deck);
  if(compact)return '<span class="v4-active-total">'+info.active+' / '+info.total+' nguồn</span><span class="v4-filter-description">'+esc(scope)+' · '+info.templates+' mẫu gói'+(info.disabled?' · '+info.disabled+' tắt':'')+'</span>';
  return '<section class="v4-inventory v5-inventory" aria-label="Nguồn câu và mẫu gói"><div class="v4-inventory-title"><strong>'+info.total+' câu nguồn · '+info.answerItems+' mục trả lời</strong><span>'+info.active+' nguồn đang bật · '+esc(scope)+'</span></div><div class="v4-type-counts">'+info.types.map(t=>'<div class="v4-type-count '+(t.total?'':'is-empty')+'"><span>'+esc(t.label)+'</span><strong>'+t.active+' <small>/ '+t.total+'</small></strong><small>đang tham gia / đã nhập</small></div>').join('')+'</div><div class="v5-inventory-note"><strong>'+info.templates+' / '+info.configuredTemplates+' mẫu gói đủ nguồn</strong><p>Gói chọn nhiều câu từ các nguồn thật; số mẫu gói khác số câu nguồn.'+(info.disabled?' Giữ nguyên '+info.disabled+' câu giáo viên đã tắt.':'')+(info.worksheet?' Phiếu máy tính: '+info.worksheet+' nguồn riêng, không đổi số của đề cương.':'')+'</p></div></section>';
}
const TYPE_CODES={mcq:'TN',tf:'ĐS',short:'TÍNH',essay:'TL'};
export function componentDescription(component,questions=[]){
  const selector=component.selector||component.filter||{},type=TYPE_CODES[selector.type]||'câu';
  const origin=selector.sourceSetId===WORKSHEET_SET_ID?'Phiếu':selector.excludeSourceSetId===WORKSHEET_SET_ID?'Đề cương':selector.sourceSetId?'Bộ '+selector.sourceSetId:'Phạm vi đang bật';
  if(component.kind==='fixed'&&component.questionIds){return component.questionIds.map(id=>{const q=questions.find(item=>item.id===id);return q?(q.sourceSetId===WORKSHEET_SET_ID?'Phiếu · C':'Đề cương · '+(TYPE_CODES[q.type]||'C'))+String(q.sourceNumber??q.number??'').padStart(2,'0'):'Mã chưa có: '+id;}).join(' + ');}
  if(component.kind==='fixed')return origin+' · '+type+' '+(selector.sourceNumbers||[]).map(n=>String(n).padStart(2,'0')).join(' + ');
  const count=component.count||1,range=selector.sourceNumbers?.length?' trong các số '+selector.sourceNumbers.map(n=>String(n).padStart(2,'0')).join(', '):'';
  const kind={sum:'tổng dân số','density-direct':'mật độ trực tiếp','density-million':'đổi triệu người','density-dual':'đổi hai đơn vị'}[selector.worksheetKind];
  return count+' '+type+' ngẫu nhiên · '+origin+(kind?' · '+kind:'')+range;
}
function templateId(item){return item.templateId||String(item.id||'').replace(/^template:/,'');}
export function templateEditorBody(editor,filters=ALL_FILTERS){
  const deck=editor.draft,questions=questionsForFilters(deck,filters),templates=deck.taskTemplates||[],report=inspectTaskTemplates(questions,templates);
  const errors=new Map((report.disabledTemplates||[]).map(item=>[templateId(item),item.reason||item.message||'Chưa đủ nguồn trong phạm vi.']));
  const active=new Set(report.entries.map(templateId)),sum=report.entries.reduce((n,t)=>n+(t.sourceWeight??t.templateWeight??t.weight??0),0);
  let html='<div class="notice green"><strong>Gói ngẫu nhiên và tổ hợp đúng số</strong><p>“6 TN” bốc đủ sáu câu khác nhau; “TN 06” là đúng câu số 6. Gói thiếu nguồn sẽ khóa cả gói, không tự bớt câu.</p></div>'+inventoryHtmlV5(deck,filters);
  if(editor.queued)html+='<div class="notice amber">Đang có lượt chơi. Cấu hình này sẽ áp dụng từ lượt kế tiếp; gói và họ tên đã công bố giữ nguyên.</div>';
  html+='<div class="v5-template-toolbar">'+btn('v51-template-expand','Bổ sung tổ hợp phong phú','primary-button')+btn('v5-template-all','Đa dạng toàn đề')+btn('v5-template-restore','Khôi phục thư viện mở rộng')+btn('wheel-slots','Mở các tổ hợp cố định V4','text-button')+'</div><p class="help">Thư viện mở rộng có từng số TN, từng số TL, các cặp/bộ ba, gói dài, gói trộn và bài trong phiếu. Chỉ các gói đủ nguồn đang bật mới tham gia. Trọng số là tỷ lệ trong nhóm nhiệm vụ. Mặc định nhiệm vụ 85%, thẻ 15% khi có thẻ hợp lệ; sau một biến cố, quay 100% nhiệm vụ. Xem “Đối chiếu ô & xác suất” để biết đúng tỷ lệ của lượt đang chơi.</p>';
  if(editor.templateMessage)html+='<div class="notice green">'+esc(editor.templateMessage)+'</div>';
  html+='<details class="v5-template-composer"><summary>Thêm gói theo số lượng hoặc tổ hợp đã lưu</summary><p class="help">Nhập số câu từng dạng, tổng từ 1 đến 10. Mỗi lần trúng sẽ bốc các nguồn khác nhau trong phạm vi đang bật.</p><div class="v5-rubric-fields">'+['mcq','essay','short','tf'].map(type=>'<div><label class="field-label" for="v5-random-'+type+'">'+esc(typeLabel(type))+'</label><input class="input" id="v5-random-'+type+'" type="number" min="0" max="10" step="1" value="'+(type==='mcq'?1:0)+'"></div>').join('')+'</div><div class="row wrap">'+btn('v5-add-random-template','Thêm gói ngẫu nhiên','primary-button')+btn('v5-import-fixed-slots','Thêm các tổ hợp V4 vào mẫu gói')+'</div></details>';
  html+='<div class="v5-template-list">'+templates.map(t=>{
    const error=errors.get(t.id),ready=active.has(t.id),weight=Number(t.weight??1),share=ready&&sum?weight/sum*100:0;
    return '<article class="v5-template-row '+(error&&t.enabled!==false?'has-error':'')+'"><label class="v5-template-toggle"><input type="checkbox" class="v5-template-enabled" data-id="'+esc(t.id)+'" '+(t.enabled!==false?'checked':'')+' aria-label="Bật gói '+esc(t.label)+'"><span>'+(t.enabled!==false?'Bật':'Tắt')+'</span></label><div class="v5-template-description"><h3>'+esc(t.label)+'</h3><p>'+esc((t.components||[]).map(c=>componentDescription(c,deck.questions)).join(' + '))+'</p><small class="'+(ready?'v5-template-ready':'v5-template-missing')+'">'+(t.enabled===false?'Đã tắt theo lựa chọn giáo viên':ready?'Đủ nguồn · '+share.toLocaleString('vi-VN',{maximumFractionDigits:2})+'% trong nhóm nhiệm vụ':esc(error||'Chưa đủ nguồn trong phạm vi.'))+'</small></div><div class="v5-template-weight"><label class="field-label" for="v5-template-'+esc(t.id)+'">Trọng số</label><input class="input v5-template-weight-input" id="v5-template-'+esc(t.id)+'" type="number" min="0.1" max="100" step="0.1" data-id="'+esc(t.id)+'" value="'+weight+'"></div></article>';
  }).join('')+'</div>';
  return html;
}

export function assessmentNumber(value){return Number(value||0).toLocaleString('vi-VN',{maximumFractionDigits:2});}
export function assessmentStatus(status,ready=true){return ({pending:ready?'Chờ duyệt':'Chờ chốt lượt',approved:'Đã duyệt',rejected:'Đã hủy',void:'Hoàn tác'})[status]||status;}

export function assessmentLedgerBody({classroom,editor={},active,assessments=[],rows=[],summaries=[],locked=false}){
  const selected=assessments.find(a=>a.id===editor.assessmentId)||null;
  let html='<div class="notice green"><strong>1 câu trắc nghiệm đúng = +1 điểm chờ giáo viên duyệt</strong><p>Điểm game được giữ riêng. Sổ này theo dõi nội bộ; xuất CSV để giáo viên đối chiếu trước khi nhập sổ điểm của trường.</p></div>';
  html+='<div class="v5-ledger-setup"><div class="form-row"><label class="field-label" for="v5-assessment-select">Cột / lần đánh giá đang xem</label><select id="v5-assessment-select" class="select">'+optionsHtml([['','Chọn cột đánh giá'],...assessments.map(a=>[a.id,a.title+(active?.id===a.id?' · đang dùng':'')])],selected?.id||'')+'</select></div><div class="row wrap">'+btn('v5-kttx-activate',selected&&active?.id===selected.id?'Cột này đang dùng':'Dùng cột này cho lượt mới','primary-button',!selected||active?.id===selected.id?'disabled':'')+btn('v5-kttx-practice','Chuyển sang luyện tập','outline-button',!active?'disabled':'')+btn('v5-kttx-new','Tạo cột mới')+'</div><p class="help">'+(active?'Lượt mới ghi vào: '+esc(active.title)+'.':'Chưa theo dõi KTTX. Các lượt đang chơi chỉ ghi điểm game.')+(locked?' Lượt hiện tại giữ cột và tiêu chí đã chọn từ khi quay tên.':'')+'</p></div>';
  if(editor.create||!assessments.length){
    html+='<section class="v5-assessment-create"><h3>Tạo lần đánh giá</h3><div class="settings-grid"><div class="form-row"><label class="field-label" for="v5-assessment-title">Tên cột</label><input class="input" id="v5-assessment-title" maxlength="140" placeholder="Dò đề cương HK1 — lần 1" value="'+esc(editor.title||'')+'"></div><div class="form-row"><label class="field-label" for="v5-assessment-base">Điểm gốc mặc định</label><input class="input" id="v5-assessment-base" type="number" min="0" max="10" step="0.1" value="0"><p class="help">Có thể đặt điểm gốc riêng cho từng học sinh.</p></div></div><h4>Điểm tối đa mỗi nguồn</h4><div class="v5-rubric-fields">'+TYPES.map(type=>'<div><label class="field-label" for="v5-point-'+type+'">'+esc(typeLabel(type))+'</label><input class="input" id="v5-point-'+type+'" type="number" min="0.25" max="10" step="0.25" value="1" '+(type==='mcq'?'readonly':'')+'></div>').join('')+'</div><p class="help">Đúng–Sai chia đều theo từng ý; mặc định 4 ý × 0,25 = 1. Câu tính/tự luận chấm theo tiêu chí công bố trước. Cột giữ tiêu chí sau khi có bài chấm; muốn đổi tạo cột mới.</p>'+btn('v5-kttx-create','Tạo cột và chọn cho lượt mới','primary-button')+'</section>';
  }
  if(!selected)return html+'<div class="empty-state">Chọn hoặc tạo một cột để xem bài làm, duyệt điểm và xuất bảng theo dõi.</div>';
  const sums={pending:summaries.reduce((n,s)=>n+s.pending,0),approved:summaries.reduce((n,s)=>n+s.approved,0)},pending=rows.filter(row=>row.status==='pending');
  html+='<div class="v5-ledger-stats"><div><strong>'+pending.length+'</strong><span>Bài chờ duyệt</span></div><div><strong>+'+assessmentNumber(sums.pending)+'</strong><span>Điểm chờ, đã loại trùng nguồn</span></div><div><strong>+'+assessmentNumber(sums.approved)+'</strong><span>Điểm đã duyệt</span></div></div>';
  html+='<div class="v5-ledger-tabs">'+btn('v5-kttx-tab','Bài làm & duyệt điểm',editor.tab!=='summary'?'primary-button':'outline-button','data-tab="records"')+btn('v5-kttx-tab','Tổng hợp & điểm gốc',editor.tab==='summary'?'primary-button':'outline-button','data-tab="summary"')+btn('v5-kttx-export','Xuất CSV nội bộ','outline-button')+'</div>';
  const students=classroom.students||[];
  if(editor.tab==='summary'){
    html+='<p class="help">Điểm sau duyệt = min(10; điểm gốc + điểm được duyệt). Điểm vượt trần vẫn có trong chi tiết bài làm; không tự chuyển sang cột khác. “Cơ hội” là tổng điểm tối đa của những nhiệm vụ đã được giao.</p><div class="v5-ledger-table-wrap"><table class="v5-ledger-table"><thead><tr><th>Họ và tên</th><th>Gốc</th><th>Thực đạt</th><th>Chờ</th><th>Duyệt</th><th>Thực cộng</th><th>Sau duyệt</th><th>Cơ hội</th></tr></thead><tbody>'+students.map(student=>{const s=summaries.find(item=>item.studentId===student.id)||{};return '<tr><th scope="row">'+esc(student.name)+(student.archived?'<small>Ngừng tham gia</small>':'')+btn('v5-kttx-student','Xem bài · sửa điểm gốc','text-button','data-id="'+esc(student.id)+'"')+'</th><td>'+assessmentNumber(s.base)+'</td><td>'+assessmentNumber(s.raw)+'</td><td>+'+assessmentNumber(s.pending)+'</td><td>+'+assessmentNumber(s.approved)+'</td><td>+'+assessmentNumber(s.applied)+'</td><td><strong>'+assessmentNumber(s.final)+'</strong></td><td>'+assessmentNumber(s.opportunities)+'<small>'+Number(s.sourceCount||0)+' nguồn</small><small>'+TYPES.filter(t=>s.byType?.[t]?.count).map(t=>(TYPE_CODES[t]||t)+': '+s.byType[t].count+' / '+assessmentNumber(s.byType[t].max)+'đ').join(' · ')+'</small></td></tr>';}).join('')+'</tbody></table></div>';
    if(editor.baseStudentId){const student=students.find(s=>s.id===editor.baseStudentId),summary=summaries.find(s=>s.studentId===editor.baseStudentId);if(student)html+='<section class="v5-base-editor"><h3>Điểm gốc · '+esc(student.name)+'</h3><label class="field-label" for="v5-student-base">Điểm trước khi cộng vào cột này</label><input class="input" id="v5-student-base" type="number" min="0" max="10" step="0.1" value="'+Number(summary?.base||0)+'"><div class="row wrap">'+btn('v5-kttx-save-base','Lưu điểm gốc','primary-button','data-id="'+esc(student.id)+'"')+btn('v5-kttx-student-records','Xem bài làm của bạn','outline-button','data-id="'+esc(student.id)+'"')+'</div></section>';}
  }else{
    const status=editor.status||'pending',student=editor.studentId||'all';
    const filtered=rows.filter(row=>(status==='all'||row.status===status)&&(student==='all'||row.studentId===student));
    html+='<div class="v5-ledger-filters"><div><label class="field-label" for="v5-ledger-student">Học sinh</label><select id="v5-ledger-student" class="select">'+optionsHtml([['all','Tất cả học sinh'],...students.map(s=>[s.id,s.name])],student)+'</select></div><div><label class="field-label" for="v5-ledger-status">Trạng thái</label><select id="v5-ledger-status" class="select">'+optionsHtml([['pending','Chờ duyệt'],['approved','Đã duyệt'],['rejected','Đã hủy'],['void','Đã hoàn tác'],['all','Tất cả bài làm']],status)+'</select></div></div>';
    html+=filtered.length?'<div class="v5-assessment-records">'+filtered.map(row=>'<article class="v5-assessment-row"><div><strong>'+esc(row.studentName||students.find(s=>s.id===row.studentId)?.name||'Học sinh')+'</strong><p>'+esc(row.sourceLabel||row.questionId)+' · '+esc(row.typeLabel||typeLabel(row.type))+'</p><small>'+esc(assessmentStatus(row.status,row.ready))+(row.support?.hint?' · Có dùng gợi ý':'')+'</small></div><div class="v5-assessment-points"><strong>'+assessmentNumber(assessmentEvidencePoints(row))+' / '+assessmentNumber(row.maxPoints)+'</strong><span>Thực đạt</span><small>Đủ điều kiện cộng: +'+assessmentNumber(row.creditEligible)+'</small></div>'+btn('v5-kttx-review','Xem & duyệt','outline-button','data-id="'+esc(row.id)+'"')+'</article>').join('')+'</div>':'<div class="empty-state">Chưa có bài làm ở trạng thái này. Bài mới chỉ được ghi khi cột đã được chọn trước khi bắt đầu lượt.</div>';
  }
  return html;
}

function assessmentEvidencePoints(row){return (row.status==='approved'?row.reviewedPoints:row.proposedPoints)??row.earnedPoints;}
export function assessmentReviewBody(row,summary,audit=[]){
  const points=assessmentEvidencePoints(row),criteria=row.proposedCriteria||row.reviewedCriteria||row.criteria||[];
  return '<section class="v5-assessment-review"><h3>'+esc(row.studentName)+'</h3><div class="v5-review-source"><strong>'+esc(row.sourceLabel||row.questionId)+'</strong><span>'+esc(row.typeLabel||typeLabel(row.type))+'</span></div><p><span class="pill '+(row.status==='approved'?'green':'amber')+'">'+esc(assessmentStatus(row.status,row.ready))+'</span></p><div class="v5-review-points"><strong>'+assessmentNumber(points)+' / '+assessmentNumber(row.maxPoints)+'</strong><span>Điểm bài làm</span></div>'+(criteria.length?'<div class="v5-review-criteria">'+criteria.map(item=>'<div><span>'+esc(item.label||item.id)+'</span><strong>'+assessmentNumber(item.earned)+' / '+assessmentNumber(item.max)+'</strong></div>').join('')+'</div>':'')+(row.support?.hint?'<div class="notice amber">Đã dùng gợi ý: '+esc(row.support.hintText||'giáo viên hỗ trợ')+'</div>':'')+'<div class="notice"><strong>Đối chiếu với cột đang xem</strong><p>Điểm gốc '+assessmentNumber(summary.base)+' · đã duyệt +'+assessmentNumber(summary.approved)+' · sau duyệt hiện tại '+assessmentNumber(summary.final)+'/10.</p><p>Bài này đủ điều kiện cộng thêm +'+assessmentNumber(row.creditEligible)+' sau khi loại phần nguồn/tiêu chí đã được cộng. Trần cột vẫn là 10.</p>'+(row.status==='pending'?'<p><strong>Nếu duyệt bài này: '+assessmentNumber(summary.final)+' → '+assessmentNumber(Math.round(Math.min(10,summary.base+summary.approved+row.creditEligible)*10)/10)+'/10</strong> · phần thực cộng thêm tối đa '+assessmentNumber(Math.min(Math.max(0,10-summary.base-summary.approved),row.creditEligible))+'.</p>':'')+'</div>'+(row.note?'<p class="help">Ghi chú lần trước: '+esc(row.note)+'</p>':'')+(!row.ready&&row.status==='pending'?'<div class="notice amber">Chờ giáo viên chốt kết quả của học sinh trong lượt này, rồi mới có thể duyệt điểm.</div>':'')+(audit.length?'<details class="v5-review-audit"><summary>Lịch sử duyệt và điều chỉnh ('+audit.length+')</summary>'+audit.slice().reverse().map(item=>'<div><strong>'+esc(({approve:'Duyệt điểm',reject:'Hủy bản ghi',revise:'Sửa điểm',reopen:'Mở lại'})[item.action]||item.type)+'</strong><span>'+esc(item.reviewer||'Giáo viên')+' · '+new Date(item.at).toLocaleString('vi-VN',{timeZone:'Asia/Bangkok'})+'</span>'+(item.points!==null&&item.points!==undefined?'<p>Điểm đề nghị: '+assessmentNumber(item.points)+'</p>':'')+(item.criteria?.length?'<p>'+item.criteria.map(c=>esc(c.label||c.id)+': '+assessmentNumber(c.earned)+'/'+assessmentNumber(c.max)).join(' · ')+'</p>':'')+(item.note?'<p>'+esc(item.note)+'</p>':'')+'</div>').join('')+'</details>':'')+'<div class="settings-grid"><div class="form-row"><label class="field-label" for="v5-reviewer">Người duyệt</label><input class="input" id="v5-reviewer" maxlength="100" value="'+esc(row.reviewer||'Giáo viên')+'"></div>'+(criteria.length===1?'<div class="form-row"><label class="field-label" for="v5-review-points">Điểm điều chỉnh</label><input class="input" id="v5-review-points" type="number" min="0" max="'+row.maxPoints+'" step="any" value="'+Number(points)+'"></div>':'<div class="form-row"><span class="field-label">Tổng điểm điều chỉnh</span><strong id="v5-review-sum">'+assessmentNumber(points)+' / '+assessmentNumber(row.maxPoints)+'</strong><p class="help">Chấm đúng từng ý / tiêu chí bên dưới để giữ chính xác phần được cộng, kể cả khi gặp lại cùng nguồn.</p></div>')+'</div>'+(criteria.length>1?'<div class="v5-rubric-fields v5-review-edit-grid">'+row.criteria.map((criterion,index)=>'<div><label class="field-label" for="v5-review-criterion-'+index+'">'+esc(criterion.label||criterion.id)+' · tối đa '+assessmentNumber(criterion.max)+'</label><input class="input v5-review-criterion-input" id="v5-review-criterion-'+index+'" data-index="'+index+'" type="number" min="0" max="'+criterion.max+'" step="any" value="'+Number(criteria.find(c=>c.id===criterion.id)?.earned??criterion.earned)+'"></div>').join('')+'</div>':'')+'<label class="field-label" for="v5-review-note">Ghi chú / lý do điều chỉnh</label><textarea class="input" id="v5-review-note" rows="3" maxlength="1000" placeholder="Ghi lý do nếu sửa điểm, hủy hoặc mở lại bài…"></textarea><p class="help">Sửa điểm đưa bài trở lại chờ duyệt. Hoàn tác lượt đánh dấu hủy bản ghi liên quan; tệp CSV đã xuất cần được giáo viên đối chiếu lại.</p></section>';
}
