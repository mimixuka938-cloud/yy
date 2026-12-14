import {esc,TYPE_LABELS,SUBJECT_LABELS,questionScopeKey,groupQuestions,optionsHtml} from './ui.mjs?v=4.0.2';
import {inspectWheelSlots,defaultWheelSlots,formatSlotLabel,questionSlotLabel,MAX_CUSTOM_SLOTS} from './wheel-slots.mjs?v=4.0.2';

const TYPES=['mcq','tf','short','essay'];
const copy=value=>structuredClone(value);
export const REFERENCE_DECK_ID='reference-lsdl7-hk1-2627';

/** Preparing the view never replaces imported questions or resets a class. */
export function prepareV4Deck(deck){
  if(!deck||!Array.isArray(deck.questions))return deck;
  for(const q of deck.questions){q.deckId=deck.id;if(q.sourceNumber===undefined)q.sourceNumber=q.number;}
  if(!Array.isArray(deck.wheelSlots)){
    const totals=Object.fromEntries(TYPES.map(type=>[type,deck.questions.filter(q=>q.type===type).length]));
    const isReference=deck.id===REFERENCE_DECK_ID&&totals.mcq===30&&totals.short===4&&totals.tf===1&&totals.essay===7;
    const defaults=isReference?defaultWheelSlots(deck.questions).slots:[];
    deck.wheelSlots=defaults.length===18?defaults:[];
  }
  deck.wheelSlotsVersion=1;
  return deck;
}

/** An in-flight V3 turn keeps its frozen settings. New modes apply at idle. */
export function applyV4Defaults(settings){
  if(!['slots','legacy'].includes(settings.taskMode))settings.taskMode='slots';
  if(typeof settings.eventShare!=='number'||!Number.isFinite(settings.eventShare)||settings.eventShare<0||settings.eventShare>.8)settings.eventShare=.18;
  settings.tvProfile??='classroom-45';
  return settings;
}
export function syncIdleV4Settings(game,settings){
  if(game?.rulesVersion!==3||game.turn||game.pendingDraw||game.phase!=='idle')return false;
  applyV4Defaults(settings);
  game.settings||={};
  const changed=game.settings.taskMode!==settings.taskMode||game.settings.eventShare!==settings.eventShare;
  game.settings.taskMode=settings.taskMode;
  game.settings.eventShare=settings.eventShare;
  return changed;
}

export function questionsForFilters(deck,filters={}){
  return (deck?.questions||[]).filter(q=>q.enabled!==false&&!q.disabled&&
    (!filters.subject||filters.subject==='all'||q.subject===filters.subject)&&
    (!filters.type||filters.type==='all'||q.type===filters.type)&&
    (!filters.section||filters.section==='all'||questionScopeKey(q)===filters.section));
}

export function deckInventory(deck,filters={}){
  const all=deck?.questions||[],active=questionsForFilters(deck,filters);
  const enabled=all.filter(q=>q.enabled!==false&&!q.disabled);
  const slots=inspectWheelSlots(active,deck?.wheelSlots||[]);
  const types=TYPES.map(type=>({type,label:TYPE_LABELS[type],total:all.filter(q=>q.type===type).length,
    enabled:enabled.filter(q=>q.type===type).length,active:active.filter(q=>q.type===type).length}));
  return {total:all.length,enabled:enabled.length,active:active.length,disabled:all.length-enabled.length,
    types,singles:slots.singles,bundles:slots.bundles,slotCount:slots.entries.length,
    unavailableSlots:slots.disabledSlots.filter(x=>x.enabled).length};
}

export function filterDescription(filters={},deck){
  const labels=[];
  if(filters.subject&&filters.subject!=='all')labels.push(SUBJECT_LABELS[filters.subject]||filters.subject);
  if(filters.type&&filters.type!=='all')labels.push(TYPE_LABELS[filters.type]||filters.type);
  if(filters.section&&filters.section!=='all'){
    const group=groupQuestions(deck?.questions||[]).find(x=>x.key===filters.section);
    labels.push(group?.label||'Một phần của đề');
  }
  return labels.length?labels.join(' · '):'Toàn đề';
}

export function inventoryHtml(deck,filters={},{compact=false}={}){
  const info=deckInventory(deck,filters),scope=filterDescription(filters,deck);
  if(compact)return '<span class="v4-active-total">'+info.active+' / '+info.total+' câu</span><span class="v4-filter-description">'+esc(scope)+(info.disabled?' · '+info.disabled+' câu tắt':'')+'</span>';
  return '<section class="v4-inventory" aria-label="Đối chiếu số câu"><div class="v4-inventory-title"><strong>'+info.total+' câu gốc</strong><span>'+info.active+' đang tham gia · '+esc(scope)+'</span></div><div class="v4-type-counts">'+info.types.map(t=>'<div class="v4-type-count '+(t.total?'':'is-empty')+'"><span>'+esc(t.label)+'</span><strong>'+t.active+' <small>/ '+t.total+'</small></strong><small>đang tham gia / đã nhập</small></div>').join('')+'</div><p class="help">'+info.singles+' ô câu đơn · '+info.bundles+' ô tổ hợp hợp lệ'+(info.disabled?' · '+info.disabled+' câu đang tắt':'')+(info.unavailableSlots?' · '+info.unavailableSlots+' ô tổ hợp ngoài phạm vi hoặc cần kiểm tra':'')+'. Tổ hợp tham chiếu câu gốc, không làm tăng số câu đã nhập.</p></section>';
}

export function mergeSlotDraft(existing,incoming){
  const result=copy(existing||[]),seen=new Map(result.map(slot=>[slot.questionIds.slice().sort().join('\u001f'),slot]));
  let added=0,duplicates=0;
  for(const slot of incoming||[]){
    const signature=slot.questionIds.slice().sort().join('\u001f');
    if(seen.has(signature)){duplicates++;continue;}
    if(result.length>=MAX_CUSTOM_SLOTS)throw new Error('Tối đa '+MAX_CUSTOM_SLOTS+' ô tùy chỉnh. Hãy xóa bớt trước khi thêm.');
    const next=copy(slot);
    if(result.some(x=>x.id===next.id))throw new Error('Mã ô bị trùng; hãy sửa hoặc xóa ô cũ trước khi thêm.');
    result.push(next);seen.set(signature,next);added++;
  }
  return {slots:result,added,duplicates};
}

export function editorScopeQuestions(editor){
  return (editor.draft.questions||[]).filter(q=>(!editor.slotSubject||editor.slotSubject==='all'||q.subject===editor.slotSubject)&&
    (!editor.slotSection||editor.slotSection==='all'||questionScopeKey(q)===editor.slotSection));
}

function btn(action,label,kind='outline-button',attrs=''){return '<button class="'+kind+'" data-action="'+action+'" '+attrs+'>'+label+'</button>';}

export function slotEditorBody(editor){
  const deck=editor.draft,all=deck.questions||[],slots=deck.wheelSlots||[],report=inspectWheelSlots(all,slots);
  const issues=new Map(report.disabledSlots.map(x=>[x.slotId,x.reason]));
  const subject=editor.slotSubject||'all',sectionQuestions=all.filter(q=>subject==='all'||q.subject===subject);
  const groups=groupQuestions(sectionQuestions);
  let html='<div class="notice green"><strong>Ô ghi số nào, học sinh nhận đúng những câu đó.</strong><p>Ô đơn có sẵn cho mỗi câu đang bật. Thêm tổ hợp như “TN 02 + 04 + 08” để giao đúng ba câu; không có câu tự thêm phía sau.</p></div>';
  html+=inventoryHtml(deck,{subject:'all',type:'all',section:'all'});
  html+='<div class="v4-slot-composer"><h3>Dán các ô tổ hợp</h3><div class="v4-slot-scope"><div><label class="field-label" for="slot-type">Dạng khi chỉ nhập số</label><select id="slot-type" class="select">'+optionsHtml([['mcq','TN · Trắc nghiệm'],['essay','TL · Tự luận'],['short','TÍNH · Tính toán / ngắn'],['tf','ĐS · Đúng–Sai'],['all','Trộn dạng · ghi TN / TL / TÍNH / ĐS']],editor.slotType||'mcq')+'</select></div><div><label class="field-label" for="slot-subject">Môn</label><select id="slot-subject" class="select">'+optionsHtml([['all','Cả hai môn'],...Object.entries(SUBJECT_LABELS)],subject)+'</select></div><div><label class="field-label" for="slot-section">Phần</label><select id="slot-section" class="select">'+optionsHtml([['all','Mọi phần của môn đã chọn'],...groups.map(g=>[g.key,g.label])],editor.slotSection||'all')+'</select></div></div>';
  html+='<label class="field-label" for="slot-text">Mỗi dòng là một ô trên vòng</label><textarea id="slot-text" class="import-textarea v4-slot-text" rows="5" spellcheck="false" placeholder="1,3&#10;2,4,8&#10;TN 18 + TÍNH 01 + ĐS 01">'+esc(editor.slotText||'')+'</textarea><p class="help">Tối đa 10 nhiệm vụ trong một ô. Với gói trên 4 câu, bản xem trước ghi rõ số câu và ngưỡng đúng. Trùng số giữa các phần sẽ được báo để chọn phạm vi.</p><div class="row wrap">'+btn('preview-slots','Xem trước các ô','primary-button')+btn('slot-examples','Thêm các tổ hợp mẫu có trong đề')+'</div>';
  if(editor.slotError)html+='<div class="notice amber">'+esc(editor.slotError)+'</div>';
  if(editor.slotMessage)html+='<div class="notice green">'+esc(editor.slotMessage)+'</div>';
  const preview=editor.slotPreview;
  if(preview){
    html+='<div class="v4-slot-preview"><h4>Bản xem trước · '+preview.slots.length+' ô hợp lệ'+(preview.errors.length?' · '+preview.errors.length+' dòng cần sửa':'')+'</h4>';
    html+=(preview.rows||[]).map(row=>'<div class="v4-preview-row '+(row.valid?'':'has-error')+'"><span>Dòng '+row.line+'</span><div><strong>'+esc(row.valid?row.label:row.input)+'</strong><p>'+esc(row.valid?row.questionIds.length+' nhiệm vụ · cần đúng '+(Math.floor(row.questionIds.length/2)+1)+' để vượt 50%':row.errors.join(' '))+'</p></div></div>').join('');
    if(preview.errors.length)html+='<p class="help">Sửa các dòng báo lỗi rồi xem trước lại. Chưa có ô nào được thêm.</p>';
    html+=btn('add-preview-slots','Thêm '+preview.slots.length+' ô vào bản nháp','primary-button',!preview.slots.length||preview.errors.length?'disabled':'')+'</div>';
  }
  html+='</div><div class="divider"></div><div class="v4-slot-list-heading"><div><h3>Các ô đã cấu hình</h3><p class="help">'+report.singles+' ô đơn tự có · '+report.bundles+' tổ hợp hợp lệ · '+slots.length+' ô tùy chỉnh đã lưu trong bản nháp.</p></div><div class="row wrap">'+btn('enable-all-slots','Bật các tổ hợp','text-button')+btn('disable-all-slots','Tắt các tổ hợp','text-button')+'</div></div>';
  if(!slots.length)html+='<div class="empty-state">Chưa thêm tổ hợp. Các câu đang bật vẫn có từng ô câu đơn riêng.</div>';
  else html+='<div class="v4-slot-list">'+slots.map(slot=>{
    const qs=slot.questionIds.map(id=>all.find(q=>q.id===id)).filter(Boolean),label=qs.length===slot.questionIds.length?formatSlotLabel(qs):slot.label||'Ô cần kiểm tra';
    const issue=issues.get(slot.id),disabled=slot.enabled===false;
    return '<article class="v4-slot-row '+(issue&&!disabled?'has-error':'')+'"><label class="v4-slot-toggle"><input type="checkbox" class="slot-enabled" data-id="'+esc(slot.id)+'" '+(!disabled?'checked':'')+' aria-label="Bật '+esc(label)+'"><span>'+(!disabled?'Bật':'Tắt')+'</span></label><div class="v4-slot-description"><strong>'+esc(label)+'</strong><p>'+slot.questionIds.length+' nhiệm vụ · đúng '+(Math.floor(slot.questionIds.length/2)+1)+' để vượt 50%</p><small>'+esc(qs.map(q=>questionSlotLabel(q,{full:true})).join(' + '))+'</small>'+(issue?'<p class="v4-slot-issue">'+esc(issue)+'</p>':'')+'</div><div class="v4-slot-weight"><label class="field-label" for="slot-weight-'+esc(slot.id)+'">Trọng số</label><input class="input slot-weight" id="slot-weight-'+esc(slot.id)+'" type="number" min="0.1" max="100" step="0.1" data-id="'+esc(slot.id)+'" value="'+Number(slot.weight??1)+'"></div>'+btn('edit-slot','Sửa','text-button','data-id="'+esc(slot.id)+'"')+btn('delete-slot','Xóa','text-button','data-id="'+esc(slot.id)+'" aria-label="Xóa ô '+esc(label)+'"')+'</article>';
  }).join('')+'</div>';
  const exposure=report.entries.flatMap(entry=>entry.questionIds),repeated=all.map(q=>({q,count:exposure.filter(id=>id===q.id).length})).filter(x=>x.count>1);
  if(repeated.length)html+='<details class="v4-slot-exposure"><summary>Các câu xuất hiện trong nhiều ô ('+repeated.length+')</summary><p class="help">Câu nằm trong nhiều tổ hợp có thể được gặp thường xuyên hơn. Xem “Đối chiếu ô & xác suất” trên màn quay để biết xác suất trong phạm vi và lượt thực tế.</p><div class="v4-exposure-grid">'+repeated.map(x=>'<span>'+esc(questionSlotLabel(x.q))+' <strong>'+x.count+' ô</strong></span>').join('')+'</div></details>';
  return html;
}
