/** Numbered task slots. A label is a projection of concrete question IDs,
 * never an instruction to invent, replace, or append questions after a draw.
 * This module is shared by the editor and the game engine; it has no DOM.
 */
export const MAX_SLOT_QUESTIONS = 10;
export const MAX_CUSTOM_SLOTS = 250;
export const SLOT_TYPE_LABELS = Object.freeze({mcq:'TN',short:'TÍNH',tf:'ĐS',essay:'TL'});
const SUBJECT_LABELS = Object.freeze({history:'Lịch sử',geography:'Địa lí',mixed:'Liên môn'});
const clone = value => structuredClone(value);
const clean = value => String(value??'').normalize('NFC').trim().replace(/\s+/g,' ');
const plain = value => clean(value).normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/Đ/g,'D').replace(/đ/g,'d').toUpperCase();
const source = q => `${q.deckId||''}::${q.sourceQuestionId||q.parentQuestionId||q.sourceId||q.id}`;
const enabled = q => q.enabled!==false&&!q.disabled;
const positiveWeight = value => typeof value==='number'&&Number.isFinite(value)&&value>0&&value<=100;
const safeId = value => typeof value==='string'&&!!value.trim()&&value.length<=190&&!/[\u0000-\u001f\u007f]/u.test(value)&&!['__proto__','constructor','prototype'].includes(value);
const sourceNumber = q => String(q.sourceNumber??q.number??'').padStart(2,'0')+(q.statementLabel?String(q.statementLabel).trim().toLowerCase():'');

export function questionSlotLabel(q,{full=false}={}) {
  const code=`${SLOT_TYPE_LABELS[q.type]||'CÂU'} ${sourceNumber(q)}`.trim();
  if(!full)return code;
  return [SUBJECT_LABELS[q.subject]||'',q.sectionLabel||q.sectionTitle||'',code].filter(Boolean).join(' · ');
}

export function formatSlotLabel(questions,{full=false}={}) {
  if(!Array.isArray(questions)||!questions.length)return '';
  if(full)return questions.map(q=>questionSlotLabel(q,{full:true})).join(' + ');
  let previousType=null;
  return questions.map(q=>{
    const label=q.type===previousType?sourceNumber(q):questionSlotLabel(q);
    previousType=q.type;return label;
  }).join(' + ');
}

function slotProblem(slot,byId) {
  if(!slot||typeof slot!=='object'||Array.isArray(slot))return 'Ô nhiệm vụ không đúng định dạng.';
  if(!safeId(slot.id))return 'Mã ô nhiệm vụ không hợp lệ.';
  if(!Array.isArray(slot.questionIds)||slot.questionIds.length<1||slot.questionIds.length>MAX_SLOT_QUESTIONS)return `Mỗi ô cần từ 1 đến ${MAX_SLOT_QUESTIONS} câu cụ thể.`;
  if(slot.questionIds.some(value=>typeof value!=='string'||!value))return 'Mã câu tham chiếu không hợp lệ.';
  if(new Set(slot.questionIds).size!==slot.questionIds.length)return 'Một ô không được lặp cùng câu hỏi.';
  if(slot.questionIds.some(value=>!byId.has(value)))return 'Có câu không tồn tại hoặc nằm ngoài phạm vi đang chọn.';
  const questions=slot.questionIds.map(value=>byId.get(value));
  if(new Set(questions.map(source)).size!==questions.length)return 'Một ô không được lặp câu nguồn hoặc ghép toàn câu Đúng–Sai với ý thuộc câu đó.';
  if(questions.some(q=>!enabled(q)))return 'Có câu đang tắt hoặc tạm ngừng tham gia.';
  if(slot.weight!==undefined&&!positiveWeight(slot.weight))return 'Trọng số ô phải lớn hơn 0 và không vượt quá 100.';
  if(slot.enabled!==undefined&&typeof slot.enabled!=='boolean')return 'Trạng thái bật/tắt ô không hợp lệ.';
  if(slot.label!==undefined&&(typeof slot.label!=='string'||slot.label.length>300))return 'Tên ô nhiệm vụ quá dài hoặc không hợp lệ.';
  return '';
}

function makeEntry(questions,{slot=null,disambiguate=false}={}) {
  const first=questions[0],single=questions.length===1;
  const short=formatSlotLabel(questions),scope=disambiguate?SUBJECT_LABELS[first.subject]||first.subject:'';
  const label=disambiguate?`${short} · ${scope}${first.sectionLabel?' · '+first.sectionLabel:''}`:short;
  // Number labels are always generated from resolved IDs. A teacher's custom
  // title is secondary and cannot make "2,4,8" hand out a different package.
  return {id:single?first.id:`slot:${slot.id}`,slotId:slot?.id||first.id,kind:'question',slotKind:single?'single':'bundle',
    questionId:first.id,questionIds:questions.map(q=>q.id),questions:clone(questions),question:clone(first),
    label,compactLabel:label,fullLabel:formatSlotLabel(questions,{full:true}),
    title:clean(slot?.label||''),weight:slot?.weight??1,configuredWeight:slot?.weight!==undefined};
}

/** Build one implicit single for every enabled question plus explicit bundles.
 * Invalid or out-of-scope slots are reported, never partially rewritten.
 * A one-question explicit slot overrides the corresponding implicit single.
 */
export function inspectWheelSlots(questions,wheelSlots=[]) {
  const input=Array.isArray(questions)?questions:[],byId=new Map(input.filter(q=>q&&typeof q.id==='string').map(q=>[q.id,q]));
  const slots=Array.isArray(wheelSlots)?wheelSlots:[],entries=[],disabledSlots=[],overrides=new Map(),bundles=[],seenIds=new Set(),signatures=new Set();
  const reject=(slot,reason)=>disabledSlots.push({slot:clone(slot),slotId:slot?.id||'',label:clean(slot?.label)||'Ô chưa hợp lệ',questionIds:Array.isArray(slot?.questionIds)?slot.questionIds.slice():[],enabled:slot?.enabled!==false,reason});
  for(const [index,slot] of slots.entries()){
    if(index>=MAX_CUSTOM_SLOTS){reject(slot,`Tối đa ${MAX_CUSTOM_SLOTS} ô tùy chỉnh trong một bộ.`);continue;}
    const issue=slotProblem(slot,byId);
    if(issue){reject(slot,issue);continue;}
    if(seenIds.has(slot.id)){reject(slot,'Mã ô nhiệm vụ bị trùng.');continue;}
    seenIds.add(slot.id);
    const signature=slot.questionIds.slice().sort().join('\u001f');
    if(signatures.has(signature)){reject(slot,'Ô này trùng danh sách câu với một ô đã có.');continue;}
    signatures.add(signature);
    if(slot.questionIds.length===1){overrides.set(slot.questionIds[0],slot);if(slot.enabled===false)reject(slot,'Ô này đang tắt.');continue;}
    if(slot.enabled===false){reject(slot,'Ô này đang tắt.');continue;}
    bundles.push(slot);
  }
  const codes=new Map();
  for(const q of byId.values()){const code=questionSlotLabel(q);codes.set(code,(codes.get(code)||0)+1);}
  for(const q of byId.values()){
    const override=overrides.get(q.id);
    if(enabled(q)&&override?.enabled!==false)entries.push(makeEntry([q],{slot:override,disambiguate:codes.get(questionSlotLabel(q))>1}));
  }
  for(const slot of bundles){
    const entry=makeEntry(slot.questionIds.map(value=>byId.get(value)),{slot});
    if(entries.some(e=>e.id===entry.id)){reject(slot,'Mã ô tổ hợp trùng với một mã câu; hãy đổi mã ô.');continue;}
    entries.push(entry);
  }
  return {entries,disabledSlots,singles:entries.filter(e=>e.slotKind==='single').length,bundles:entries.filter(e=>e.slotKind==='bundle').length};
}

function stableHash(text) {
  let value=2166136261;
  for(const char of text){value^=char.codePointAt(0);value=Math.imul(value,16777619);}
  return (value>>>0).toString(36);
}

/** Parse one explicit package per line. Number-only terms inherit the selected
 * type or the most recent explicit type on that line. Ambiguous numbering is
 * rejected instead of guessing the subject/section from the first match.
 */
export function parseWheelSlots(text,questions,{type='mcq',subject='all',section='all',idPrefix='manual'}={}) {
  const slots=[],errors=[],warnings=[],rows=[],seen=new Set();
  const all=Array.isArray(questions)?questions:[];
  const scope=all.filter(q=>(subject==='all'||q.subject===subject)&&(section==='all'||[q.sectionLabel,q.sectionToken,String(q.sectionOrdinal||''),q.sectionTitle].includes(section)));
  const aliases={TN:'mcq',MCQ:'mcq',TL:'essay',ESSAY:'essay',TINH:'short',NGAN:'short',NG:'short',SHORT:'short',DS:'tf',TF:'tf'};
  for(const [index,raw] of String(text??'').split(/\r?\n/).entries()){
    const input=clean(raw);if(!input)continue;
    const line=index+1,refs=[],problems=[];let inherited=Object.keys(SLOT_TYPE_LABELS).includes(type)?type:null;
    const parts=input.split(/[,+;]/u).map(clean);
    if(parts.length>MAX_SLOT_QUESTIONS)problems.push(`Ô có ${parts.length} câu; tối đa ${MAX_SLOT_QUESTIONS}.`);
    for(const part of parts){
      const match=plain(part).match(/^(?:(TN|MCQ|TL|ESSAY|TINH|NGAN|NG|SHORT|DS|TF)\s*)?(\d+)([A-Z])?$/);
      if(!match){problems.push(`Không hiểu “${part}”. Dùng số câu hoặc dạng như TN 02 + TL 01.`);continue;}
      if(match[1])inherited=aliases[match[1]];
      if(!inherited){problems.push(`Câu ${match[2]} chưa có dạng; hãy chọn dạng hoặc ghi TN/TL/TÍNH/ĐS.`);continue;}
      const candidates=scope.filter(q=>q.type===inherited&&Number(q.sourceNumber??q.number)===Number(match[2])&&String(q.statementLabel||'').toUpperCase()===(match[3]||''));
      if(candidates.length!==1){problems.push(candidates.length?`${SLOT_TYPE_LABELS[inherited]} ${match[2]} có ở nhiều môn/phần; hãy chọn phạm vi cụ thể.`:`Không có ${SLOT_TYPE_LABELS[inherited]} ${match[2]}${match[3]?.toLowerCase()||''} trong phạm vi này.`);continue;}
      if(!enabled(candidates[0]))problems.push(`${questionSlotLabel(candidates[0])} đang tắt.`);
      refs.push(candidates[0]);
    }
    if(new Set(refs.map(q=>q.id)).size!==refs.length)problems.push('Một ô không được lặp cùng câu hỏi.');
    if(new Set(refs.map(source)).size!==refs.length)problems.push('Ô có câu nguồn bị lặp, hoặc toàn câu Đúng–Sai cùng ý con.');
    const signature=refs.map(q=>q.id).slice().sort().join('\u001f');
    if(refs.length&&seen.has(signature))problems.push('Dòng này trùng danh sách câu của một dòng trước.');
    const row={line,input,questionIds:refs.map(q=>q.id),label:formatSlotLabel(refs),valid:!problems.length,errors:[...new Set(problems)]};
    if(problems.length)errors.push({line,input,message:[...new Set(problems)].join(' ')});
    else {
      seen.add(signature);
      const slot={id:`${clean(idPrefix).replace(/[^a-zA-Z0-9_-]/g,'').slice(0,30)||'manual'}-${stableHash(refs.map(q=>q.id).join('|'))}`,label:row.label,questionIds:row.questionIds,enabled:true,weight:1};
      slots.push(slot);row.slot=slot;
      if(refs.length>4)warnings.push({line,message:`Ô có ${refs.length} nhiệm vụ; cần đúng ít nhất ${Math.floor(refs.length/2)+1} để vượt 50%.`});
    }
    rows.push(row);
  }
  if(slots.length>MAX_CUSTOM_SLOTS)errors.push({line:0,input:'',message:`Tối đa ${MAX_CUSTOM_SLOTS} ô tùy chỉnh; hãy giảm số dòng.`});
  return {slots,errors,warnings,rows};
}

/** The 18 optional examples from the V4 plan. Missing/ambiguous numbers are
 * disclosed as skipped; this never fabricates a question or its content.
 */
export function defaultWheelSlots(questions) {
  const examples=[
    'TN 01 + 03','TN 02 + 04','TN 06 + 09','TN 10 + 18','TN 16 + 22','TN 24 + 30',
    'TN 01 + 02 + 04','TN 02 + 04 + 08','TN 06 + 08 + 09 + 10','TN 02 + 04 + 08 + 10',
    'TL 01 + 03','TL 02 + 04','TL 05 + 07','TL 01 + 02 + 03',
    'TÍNH 01 + 02','TÍNH 02 + 04','TN 05 + TL 02','TN 18 + TÍNH 01 + ĐS 01'
  ];
  const parsed=parseWheelSlots(examples.join('\n'),questions,{type:'all',idPrefix:'example'});
  return {slots:parsed.slots,skipped:parsed.errors.map(error=>({label:error.input,reason:error.message}))};
}

/** Probability of receiving a source on this task spin; event entries count in
 * the denominator. This is not the probability of an entire multi-spin turn.
 */
export function slotQuestionExposure(entries) {
  const total=entries.reduce((sum,e)=>sum+(Number(e.weight)||0),0),byId=new Map();
  for(const entry of entries.filter(e=>e.kind==='question')){
    for(const q of entry.questions||[entry.question].filter(Boolean)){
      const item=byId.get(q.id)||{questionId:q.id,label:questionSlotLabel(q,{full:true}),slotCount:0,probability:0};
      item.slotCount+=1;item.probability+=total?entry.weight/total:0;byId.set(q.id,item);
    }
  }
  return [...byId.values()];
}
