/** V5 task templates: the wheel chooses a published task, then freezes its
 * concrete source IDs before any animation. This module never creates content.
 * Basic random components sample uniformly without replacement. In independent
 * twins, candidates are conditioned on leaving a complete task for the partner.
 */
export const MAX_TEMPLATE_QUESTIONS = 10;
export const MAX_TASK_TEMPLATES = 250;
export const WORKSHEET_SOURCE_SET = 'worksheet-calculator-v1';
export const TEMPLATE_TYPES = Object.freeze({mcq:'TN',short:'TÍNH',tf:'ĐS',essay:'TL'});
const clone = value => structuredClone(value);
const clean = value => String(value??'').normalize('NFC').trim().replace(/\s+/g,' ');
const own = (value,key) => Object.prototype.hasOwnProperty.call(value,key);
const safeId = value => typeof value==='string'&&!!value.trim()&&value.length<=190&&!/[\u0000-\u001f\u007f]/u.test(value)&&!['__proto__','constructor','prototype'].includes(value);
const positive = value => typeof value==='number'&&Number.isFinite(value)&&value>0&&value<=100;
const enabled = q => q&&q.enabled!==false&&!q.disabled;
const sourceNumber = q => Number(q.sourceNumber??q.number);
export const templateSourceKey = q => q.sourceKey||`${q.sourceSetId||q.deckId||''}::${q.sourceQuestionId||q.parentQuestionId||q.sourceId||q.id}`;
const uniqueSources = questions => {const seen=new Set();return questions.filter(q=>{const key=templateSourceKey(q);if(seen.has(key))return false;seen.add(key);return true;});};
const round = value => Math.round(value*1e12)/1e12;

export function templateQuestionLabel(q,{full=false}={}) {
  const isWorksheet=q.sourceSetId===WORKSHEET_SOURCE_SET;
  const code=`${TEMPLATE_TYPES[q.type]||'CÂU'} ${String(q.sourceNumber??q.number??'').padStart(2,'0')}${q.statementLabel?String(q.statementLabel).toUpperCase():''}`;
  if(!full)return isWorksheet?`Phiếu · C${String(q.sourceNumber??q.number??'').padStart(2,'0')}`:code;
  return [isWorksheet?'Phiếu máy tính':q.sourceSetLabel||'Đề cương',q.subject==='history'?'Lịch sử':q.subject==='geography'?'Địa lí':'',code].filter(Boolean).join(' · ');
}

function matches(q,filter={}) {
  if(filter.type&&filter.type!=='all'&&q.type!==filter.type)return false;
  if(filter.types&&!filter.types.includes(q.type))return false;
  if(filter.subject&&filter.subject!=='all'&&q.subject!==filter.subject)return false;
  if(filter.sourceSetId&&q.sourceSetId!==filter.sourceSetId)return false;
  if(filter.excludeSourceSetId&&q.sourceSetId===filter.excludeSourceSetId)return false;
  if(filter.worksheetKind&&q.worksheetKind!==filter.worksheetKind)return false;
  if(filter.sourceNumbers&&!filter.sourceNumbers.map(Number).includes(sourceNumber(q)))return false;
  if(filter.section&&!['all',q.sectionLabel,q.sectionTitle,q.sectionToken,String(q.sectionOrdinal??'')].includes(filter.section))return false;
  // A whole TF block is a source. A separately imported statement must be
  // explicitly selected instead of accidentally substituting for that block.
  if(filter.wholeSource===true&&(q.statementLabel||q.parentQuestionId))return false;
  return true;
}

function filterIssue(filter) {
  if(!filter||typeof filter!=='object'||Array.isArray(filter))return 'Bộ lọc thành phần không hợp lệ.';
  if(filter.type!==undefined&&!['all','mcq','short','tf','essay'].includes(filter.type))return 'Dạng câu của mẫu chưa hợp lệ.';
  if(filter.types!==undefined&&(!Array.isArray(filter.types)||!filter.types.length||filter.types.some(t=>!['mcq','short','tf','essay'].includes(t))))return 'Các dạng câu của mẫu chưa hợp lệ.';
  if(filter.subject!==undefined&&!['all','history','geography','mixed'].includes(filter.subject))return 'Môn của mẫu chưa hợp lệ.';
  for(const key of ['sourceSetId','excludeSourceSetId','worksheetKind','section'])if(filter[key]!==undefined&&(typeof filter[key]!=='string'||filter[key].length>800))return 'Phạm vi nguồn của mẫu chưa hợp lệ.';
  if(filter.sourceNumbers!==undefined&&(!Array.isArray(filter.sourceNumbers)||!filter.sourceNumbers.length||filter.sourceNumbers.length>500||filter.sourceNumbers.some(n=>!Number.isInteger(Number(n))||Number(n)<1)))return 'Các số câu của mẫu chưa hợp lệ.';
  if(filter.wholeSource!==undefined&&typeof filter.wholeSource!=='boolean')return 'Chế độ lấy nguyên nguồn chưa hợp lệ.';
  return '';
}

/** Structural validation is intentionally independent of the current bank.
 * A missing source disables a template; it does not make the saved class fail.
 */
export function taskTemplateProblem(template) {
  if(!template||typeof template!=='object'||Array.isArray(template))return 'Mẫu gói không đúng định dạng.';
  if(!safeId(template.id))return 'Mã mẫu gói không hợp lệ.';
  if(typeof template.label!=='string'||!template.label.trim()||template.label.length>300)return 'Tên mẫu gói không hợp lệ.';
  if(template.fullLabel!==undefined&&(typeof template.fullLabel!=='string'||template.fullLabel.length>3000))return 'Mô tả mẫu gói quá dài.';
  if(!positive(template.weight))return 'Trọng số mẫu phải lớn hơn 0 và không vượt quá 100.';
  if(template.enabled!==undefined&&typeof template.enabled!=='boolean')return 'Trạng thái mẫu gói không hợp lệ.';
  if(!Array.isArray(template.components)||!template.components.length||template.components.length>10)return 'Mẫu gói cần từ 1 đến 10 thành phần.';
  let total=0;
  for(const part of template.components){
    if(!part||typeof part!=='object'||Array.isArray(part)||!['fixed','random'].includes(part.kind))return 'Thành phần gói chưa hợp lệ.';
    if(part.kind==='random'){
      if(!Number.isInteger(part.count)||part.count<1||part.count>MAX_TEMPLATE_QUESTIONS)return 'Số câu ngẫu nhiên phải từ 1 đến 10.';
      const issue=filterIssue(part.filter||{});if(issue)return issue;total+=part.count;
    }else if(Array.isArray(part.questionIds)){
      if(!part.questionIds.length||part.questionIds.length>MAX_TEMPLATE_QUESTIONS||part.questionIds.some(id=>!safeId(id))||new Set(part.questionIds).size!==part.questionIds.length)return 'Câu cố định cần các mã nguồn riêng hợp lệ.';
      if(part.selector){const issue=filterIssue(part.selector);if(issue)return issue;}
      total+=part.questionIds.length;
    }else{
      const issue=filterIssue(part.selector);if(issue)return issue;
      if(!part.selector.sourceNumbers?.length)return 'Thành phần cố định cần mã câu hoặc số nguồn cụ thể.';
      if(new Set(part.selector.sourceNumbers.map(Number)).size!==part.selector.sourceNumbers.length)return 'Không được lặp số nguồn trong một thành phần cố định.';
      total+=part.selector.sourceNumbers.length;
    }
  }
  if(total<1||total>MAX_TEMPLATE_QUESTIONS)return `Mỗi gói cần từ 1 đến ${MAX_TEMPLATE_QUESTIONS} nguồn; không tự giảm gói khi thiếu.`;
  return '';
}

function fixedIds(part,questions) {
  const byId=new Map(questions.map(q=>[q.id,q]));
  if(Array.isArray(part.questionIds)){
    const missing=part.questionIds.filter(id=>!byId.has(id)||!enabled(byId.get(id)));
    if(missing.length)return {reason:`Thiếu ${missing.length}/${part.questionIds.length} câu cố định trong phạm vi đang bật; giữ nguyên đủ gói.`};
    return {ids:part.questionIds.slice()};
  }
  const ids=[];
  for(const n of part.selector.sourceNumbers){
    const found=questions.filter(q=>enabled(q)&&sourceNumber(q)===Number(n)&&matches(q,part.selector));
    if(!found.length)return {reason:`Chưa có ${part.selector.sourceSetId===WORKSHEET_SOURCE_SET?'Phiếu · C':(TEMPLATE_TYPES[part.selector.type]||'Câu')+' '}${String(n).padStart(2,'0')} trong phạm vi đang bật.`};
    if(found.length>1)return {reason:`Số ${n} có ở nhiều môn/phần. Chọn mã nguồn cụ thể cho gói cố định, không tự đoán.`};
    ids.push(found[0].id);
  }
  return {ids};
}

function requirements(entry) {
  const result=[];
  for(const [componentIndex,part] of entry.eligibleComponents.entries()){
    for(let index=0;index<part.count;index++)result.push({componentIndex,index,kind:part.kind,questionIds:part.kind==='fixed'?[part.questionIds[index]]:part.questionIds});
  }
  return result;
}

/** Bipartite matching tests whether complete components can use distinct
 * sources. The maximum is 20 tasks (two 10-task packages), not all combinations.
 */
function canMatch(reqs,byId,excluded=new Set()) {
  if(!reqs.length)return true;
  const pools=reqs.map(req=>[...new Set(req.questionIds.map(id=>byId.get(id)).filter(Boolean).map(templateSourceKey))].filter(key=>!excluded.has(key))).sort((a,b)=>a.length-b.length);
  if(pools.some(pool=>!pool.length)||new Set(pools.flat()).size<pools.length)return false;
  const assigned=new Map();
  function visit(index,seen){
    for(const key of pools[index]){
      if(seen.has(key))continue;seen.add(key);
      if(!assigned.has(key)||visit(assigned.get(key),seen)){assigned.set(key,index);return true;}
    }
    return false;
  }
  return pools.every((_,index)=>visit(index,new Set()));
}

export function templatesCanPair(first,second,questions,{excludedSourceKeys=[]}={}) {
  const byId=new Map(questions.map(q=>[q.id,q]));
  return canMatch([...requirements(first),...requirements(second)],byId,new Set(excludedSourceKeys));
}

export function inspectTaskTemplates(questions,taskTemplates) {
  const scope=(Array.isArray(questions)?questions:[]).filter(q=>q&&typeof q.id==='string'),byId=new Map(scope.map(q=>[q.id,q]));
  const templates=Array.isArray(taskTemplates)?taskTemplates:defaultTaskTemplates(scope,{report:false}).templates;
  const entries=[],disabledTemplates=[],seen=new Set();
  function reject(template,reason){disabledTemplates.push({id:template?.id||'',templateId:template?.id||'',slotId:template?.id||'',label:clean(template?.label)||'Mẫu chưa hợp lệ',enabled:template?.enabled!==false,reason});}
  for(const [index,template] of templates.entries()){
    if(index>=MAX_TASK_TEMPLATES){reject(template,`Tối đa ${MAX_TASK_TEMPLATES} mẫu gói trong một bộ.`);continue;}
    const issue=taskTemplateProblem(template);if(issue){reject(template,issue);continue;}
    if(seen.has(template.id)){reject(template,'Mã mẫu gói bị trùng.');continue;}seen.add(template.id);
    if(template.enabled===false){reject(template,'Giáo viên đã tắt mẫu này.');continue;}
    const components=[];let problem='';
    for(const part of template.components){
      if(part.kind==='fixed'){
        const resolved=fixedIds(part,scope);if(resolved.reason){problem=resolved.reason;break;}
        components.push({kind:'fixed',count:resolved.ids.length,questionIds:resolved.ids});
      }else{
        const candidates=uniqueSources(scope.filter(q=>enabled(q)&&matches(q,part.filter)));
        if(candidates.length<part.count){problem=`Cần ${part.count}, hiện có ${candidates.length} nguồn ${TEMPLATE_TYPES[part.filter?.type]||'phù hợp'} hợp lệ; gói không bị rút ngắn.`;break;}
        components.push({kind:'random',count:part.count,questionIds:candidates.map(q=>q.id)});
      }
    }
    if(problem){reject(template,problem);continue;}
    const types=[...new Set(components.flatMap(c=>c.questionIds.map(id=>byId.get(id)?.type)).filter(Boolean))];
    const entry={id:'template:'+template.id,templateId:template.id,slotId:template.id,kind:'question',slotKind:'template',
      label:template.label,compactLabel:template.label,fullLabel:template.fullLabel||template.label,weight:template.weight,
      taskCount:components.reduce((sum,c)=>sum+c.count,0),category:template.category||(types.length===1?types[0]:'mixed'),
      taskTemplate:clone(template),eligibleComponents:components,questionIds:[],questions:[]};
    if(!canMatch(requirements(entry),byId)){reject(template,'Các thành phần chồng cùng nguồn; không đủ nguồn riêng để giữ nguyên cơ cấu gói.');continue;}
    entries.push(entry);
  }
  const covered=new Set(entries.flatMap(entry=>entry.eligibleComponents.flatMap(c=>c.questionIds)));
  return {entries,disabledTemplates,disabledSlots:clone(disabledTemplates),templates:clone(templates),
    questionCount:covered.size,sourceCount:uniqueSources(scope.filter(q=>covered.has(q.id))).length};
}

/** Freeze one entire package. Conditional candidates for twins always leave a
 * complete partner template; there is no rejection-loop or shortened fallback.
 */
export function resolveTaskTemplate(entry,questions,rng=Math.random,{partnerTemplates=[]}={}) {
  const byId=new Map(questions.map(q=>[q.id,q])),reqs=requirements(entry);
  const fixed=reqs.filter(r=>r.kind==='fixed'),random=reqs.filter(r=>r.kind!=='fixed'),ordered=[...fixed,...random];
  const chosen=[],used=new Set();
  for(let i=0;i<ordered.length;i++){
    const req=ordered[i],rest=ordered.slice(i+1);
    let candidates=uniqueSources(req.questionIds.map(id=>byId.get(id)).filter(q=>q&&!used.has(templateSourceKey(q))));
    candidates=candidates.filter(q=>{
      const excluded=new Set([...used,templateSourceKey(q)]);
      if(!partnerTemplates.length)return canMatch(rest,byId,excluded);
      return partnerTemplates.some(partner=>canMatch([...rest,...requirements(partner)],byId,excluded));
    });
    if(!candidates.length)throw new Error('Không còn cách giao trọn gói mà giữ nguồn riêng cho bạn còn lại. Chọn phạm vi khác trước khi quay.');
    let index=0;
    if(req.kind!=='fixed'){
      const value=rng();if(!Number.isFinite(value)||value<0||value>=1)throw new Error('Nguồn ngẫu nhiên không hợp lệ.');
      index=Math.floor(value*candidates.length);
    }
    const q=candidates[index];chosen.push({q,componentIndex:req.componentIndex,index:req.index});used.add(templateSourceKey(q));
  }
  chosen.sort((a,b)=>a.componentIndex-b.componentIndex||a.index-b.index);
  const pack=chosen.map(item=>clone(item.q));
  if(pack.length!==entry.taskCount||new Set(pack.map(templateSourceKey)).size!==pack.length)throw new Error('Gói đã bốc không khớp mẫu đã công bố.');
  return {...clone(entry),questionIds:pack.map(q=>q.id),questions:pack,questionId:pack[0].id,question:clone(pack[0]),
    concreteLabel:pack.map(q=>templateQuestionLabel(q)).join(' + '),
    fullLabel:`${entry.fullLabel} · ${pack.map(q=>templateQuestionLabel(q,{full:true})).join(' + ')}`};
}

function randomPart(count,type,extra={}) {return {kind:'random',count,filter:{type,...extra}};}
function fixedPart(type,sourceNumbers,extra={}) {return {kind:'fixed',selector:{type,sourceNumbers,...extra}};}
/** All 24 definitions are kept. Unavailable examples appear with reasons and
 * automatically become eligible after real sources are added to the bank.
 */
export function defaultTaskTemplates(questions=[],{report:includeReport=true}={}) {
  const outline={excludeSourceSetId:WORKSHEET_SOURCE_SET},sheet={sourceSetId:WORKSHEET_SOURCE_SET},whole={...sheet,wholeSource:true};
  const specs=[
    ['tn-1','1 TN',8,[randomPart(1,'mcq',outline)],'1 câu trắc nghiệm ngẫu nhiên'],
    ['tn-2','2 TN',6,[randomPart(2,'mcq',outline)],'2 câu trắc nghiệm ngẫu nhiên'],
    ['tn-3','3 TN',6,[randomPart(3,'mcq',outline)],'3 câu trắc nghiệm ngẫu nhiên'],
    ['tn-6','6 TN',6,[randomPart(6,'mcq',outline)],'6 câu trắc nghiệm khác nhau, bốc ngẫu nhiên'],
    ['tn-10','10 TN',2,[randomPart(10,'mcq',outline)],'10 câu trắc nghiệm khác nhau, gói dài hiếm'],
    ['tl-04','TL 04',5,[fixedPart('essay',[4],outline)],'Đề cương · đúng câu tự luận 4'],
    ['tl-123','TL 01+02+03',5,[fixedPart('essay',[1,2,3],outline)],'Đề cương · đúng ba câu tự luận 1, 2, 3'],
    ['tl-246','TL 02+04+06',3,[fixedPart('essay',[2,4,6],outline)],'Đề cương · đúng ba câu tự luận 2, 4, 6'],
    ['tl-1357','TL 01+03+05+07',2,[fixedPart('essay',[1,3,5,7],outline)],'Đề cương · đúng bốn câu tự luận 1, 3, 5, 7'],
    ['tl-all7','TL 01–07',1,[fixedPart('essay',[1,2,3,4,5,6,7],outline)],'Đề cương · đủ 7 câu tự luận từ 1 đến 7'],
    ['tl-random-1','1 TL',6,[randomPart(1,'essay',outline)],'1 câu tự luận ngẫu nhiên'],
    ['tl-random-2','2 TL',5,[randomPart(2,'essay',outline)],'2 câu tự luận ngẫu nhiên'],
    ['tl-random-3','3 TL',3,[randomPart(3,'essay',outline)],'3 câu tự luận ngẫu nhiên'],
    ['tn3-tl1','3 TN + 1 TL',4,[randomPart(3,'mcq',outline),randomPart(1,'essay',outline)],'Ngẫu nhiên đúng 3 trắc nghiệm và 1 tự luận'],
    ['mixed-sheet','2 TN + TÍNH + ĐS',3,[randomPart(2,'mcq',outline),randomPart(1,'short',sheet),randomPart(1,'tf',whole)],'2 TN đề cương + 1 bài tính và 1 khối Đúng–Sai trong phiếu'],
    ['sheet-sum2','2 TỔNG',5,[randomPart(2,'short',{...sheet,sourceNumbers:[1,2,3,4]})],'Phiếu · bốc 2 bài tổng dân số trong C01–C04'],
    ['sheet-density','MẬT ĐỘ',4,[randomPart(1,'short',{...sheet,sourceNumbers:[5,6]})],'Phiếu · C05 hoặc C06, mật độ trực tiếp'],
    ['sheet-million','ĐỔI TRIỆU',4,[randomPart(1,'short',{...sheet,sourceNumbers:[7,8]})],'Phiếu · C07 hoặc C08, đổi triệu người'],
    ['sheet-dual','C09 + C10',3,[fixedPart('short',[9,10],sheet)],'Phiếu · làm đủ C09 và C10, đổi hai đơn vị'],
    ['sheet-levels','3 MỨC TÍNH',4,[randomPart(1,'short',{...sheet,sourceNumbers:[1,2,3,4]}),randomPart(1,'short',{...sheet,sourceNumbers:[5,6,7,8]}),randomPart(1,'short',{...sheet,sourceNumbers:[9,10]})],'Phiếu · một bài tổng, một mật độ, một đổi hai đơn vị'],
    ['sheet-malacca','MALACCA A–D',4,[fixedPart('tf',[12],whole)],'Phiếu · C12 Malacca, đủ bốn ý A–D'],
    ['sheet-gupta','GUPTA A–D',3,[fixedPart('tf',[14],whole)],'Phiếu · C14 Gupta, đủ bốn ý A–D'],
    ['sheet-terrain','ĐỊA HÌNH A–D',4,[fixedPart('tf',[13],whole)],'Phiếu · C13 địa hình châu Á, đủ bốn ý A–D'],
    ['sheet-nature','TỰ NHIÊN A–D',4,[fixedPart('tf',[15],whole)],'Phiếu · C15 tự nhiên châu Á; giáo viên duyệt riêng ý D']
  ];
  const templates=specs.map(([id,label,weight,components,fullLabel])=>({id:'v5-'+id,label,fullLabel,weight,enabled:true,components}));
  // The 24 curated worksheet templates must not hide existing short answers
  // or TF blocks in another outline. Add only the real, otherwise uncovered
  // types; their weights are transparently normalized with the core weights.
  for(const [type,id,label,fullLabel] of [
    ['short','v5-extra-short','1 NGẮN','1 câu trả lời ngắn/tính toán ngẫu nhiên trong đề cương'],
    ['tf','v5-extra-tf','1 ĐS','1 nguồn Đúng–Sai ngẫu nhiên trong đề cương']
  ])if(questions.some(q=>q.type===type&&q.sourceSetId!==WORKSHEET_SOURCE_SET))templates.push({id,label,fullLabel,weight:3,enabled:true,components:[randomPart(1,type,outline)]});
  // Bind concrete fixed sources once they exist. Selectors remain descriptive;
  // unbound definitions can become valid when the worksheet is deliberately added.
  for(const template of templates)for(const part of template.components)if(part.kind==='fixed'){
    const bound=fixedIds(part,questions);if(bound.ids)part.questionIds=bound.ids;
  }
  const report=includeReport&&questions.length?inspectTaskTemplates(questions,templates):null;
  return {templates,skipped:report?.disabledTemplates||[]};
}

/** V5.1 classroom library. Keep the V5 definitions and their weights intact,
 * then add concrete numbered branches and a bounded set of mixed packages.
 * Selectors describe exact sources: a missing member disables the whole branch
 * in inspectTaskTemplates; its label is never silently changed or shortened.
 * The pair/triple loops stop at the same 250-template limit used by validation.
 */
export function expandedTaskTemplates(questions=[],{report:includeReport=true}={}) {
  const scope=(Array.isArray(questions)?questions:[]).filter(q=>q&&typeof q.id==='string');
  const templates=defaultTaskTemplates(scope,{report:false}).templates;
  const outline={excludeSourceSetId:WORKSHEET_SOURCE_SET},sheet={sourceSetId:WORKSHEET_SOURCE_SET},whole={...sheet,wholeSource:true};
  const byId=new Map(scope.map(q=>[q.id,q]));
  const signature=template=>{
    if(template.components.some(part=>part.kind!=='fixed'))return '';
    const members=template.components.flatMap(part=>Array.isArray(part.questionIds)
      ?part.questionIds.map(id=>`source:${byId.has(id)?templateSourceKey(byId.get(id)):id}`)
      :part.selector.sourceNumbers.map(n=>`selector:${JSON.stringify(Object.fromEntries(Object.entries({...part.selector,sourceNumbers:undefined,sourceNumber:Number(n)}).filter(([,v])=>v!==undefined).sort(([a],[b])=>a.localeCompare(b))))}`));
    return members.sort().join('|');
  };
  const seen=new Set(templates.map(signature).filter(Boolean));
  function add(id,label,components,fullLabel,weight=2){
    if(templates.length>=MAX_TASK_TEMPLATES)return false;
    const template={id:`v51-${id}`,label,fullLabel,weight,enabled:true,components};
    for(const part of components)if(part.kind==='fixed'){
      const bound=fixedIds(part,scope);if(bound.ids)part.questionIds=bound.ids;
    }
    const key=signature(template);if(key&&seen.has(key))return true;
    if(key)seen.add(key);templates.push(template);return true;
  }
  const numbers=(type,filter=outline)=>[...new Set(scope.filter(q=>matches(q,{type,...filter})).map(sourceNumber).filter(n=>Number.isInteger(n)&&n>0))].sort((a,b)=>a-b);
  const code=n=>String(n).padStart(2,'0');
  function numbered(type,ns,{prefix=type==='essay'?'tl':'tn',filter=outline,weight=2}={}){
    const mark=type==='essay'?'TL':type==='mcq'?'TN':'C';
    return add(`${prefix}-${ns.map(code).join('-')}`,`${mark} ${ns.map(code).join('+')}`,[fixedPart(type,ns,filter)],`${filter.sourceSetId===WORKSHEET_SOURCE_SET?'Phiếu':'Đề cương'} · đúng ${ns.length} ${type==='essay'?'câu tự luận':type==='mcq'?'câu trắc nghiệm':'bài tính'}: ${ns.join(', ')}`,weight);
  }
  // Numbered single branches come only from actual imported source numbers.
  // Disabled questions are retained as unavailable definitions, so a teacher
  // can re-enable the same branch without losing its stable identity.
  const essays=numbers('essay'),mcqs=numbers('mcq');
  for(const n of mcqs)if(!numbered('mcq',[n],{weight:2}))break;
  for(const n of essays)if(!numbered('essay',[n],{weight:2}))break;

  // These explicitly announced examples stay exact, including when a smaller
  // imported bank cannot yet supply every number. No invented source is added.
  for(const ns of [[1,2],[1,3],[2,4],[2,4,8],[1,2,4],[2,4,8,10],[3,6],[6,9],[1,2,3,4],[1,6],[2,10],[11,15],[16,20],[21,25],[26,30]])
    if(!numbered('mcq',ns))break;
  for(const ns of [[1,2,3,4],[2,3,4,5],[4,5,6,7],[1,2,3,4,5],[3,4,5,6,7],[1,2,3,4,5,6],[2,3,4,5,6,7]])
    if(!numbered('essay',ns))break;
  for(const count of [4,5,7,8,9])add(`tn-random-${count}`,`${count} TN`,[randomPart(count,'mcq',outline)],`${count} câu trắc nghiệm khác nhau, bốc ngẫu nhiên trong đề cương`,2);
  for(const [id,label,components,fullLabel] of [
    ['tn2-tl1','2 TN + 1 TL',[randomPart(2,'mcq',outline),randomPart(1,'essay',outline)],'Ngẫu nhiên đúng 2 trắc nghiệm và 1 tự luận'],
    ['tn1-tl1','1 TN + 1 TL',[randomPart(1,'mcq',outline),randomPart(1,'essay',outline)],'Ngẫu nhiên đúng 1 trắc nghiệm và 1 tự luận'],
    ['tn3-tl2','3 TN + 2 TL',[randomPart(3,'mcq',outline),randomPart(2,'essay',outline)],'Ngẫu nhiên đúng 3 trắc nghiệm và 2 tự luận'],
    ['tn6-tl123','6 TN + TL 01+02+03',[randomPart(6,'mcq',outline),fixedPart('essay',[1,2,3],outline)],'6 trắc nghiệm ngẫu nhiên + đúng ba tự luận 1, 2, 3; đủ 9 nguồn'],
    ['tl1-sheet1','1 TL + 1 TÍNH',[randomPart(1,'essay',outline),randomPart(1,'short',sheet)],'1 tự luận trong đề cương + 1 bài tính trong phiếu'],
    ['tn2-sheet-tf1','2 TN + 1 ĐS',[randomPart(2,'mcq',outline),randomPart(1,'tf',whole)],'2 trắc nghiệm trong đề cương + 1 khối Đúng–Sai đủ A–D trong phiếu']
  ])add(id,label,components,fullLabel,2);
  for(const ns of [[1,2],[3,4],[5,6],[7,8],[1,5],[2,7]])numbered('short',ns,{prefix:'sheet',filter:sheet});
  add('sheet-tf-12-14','ĐS C12+C14',[fixedPart('tf',[12,14],whole)],'Phiếu · đủ hai nguồn Malacca C12 và Gupta C14, mỗi nguồn bốn ý A–D');

  // All pairs and triples for the actual essay bank, stopping as soon as the
  // budget is full instead of enumerating an exponential power set.
  for(let i=0;i<essays.length&&templates.length<MAX_TASK_TEMPLATES;i++)
    for(let j=i+1;j<essays.length&&templates.length<MAX_TASK_TEMPLATES;j++)numbered('essay',[essays[i],essays[j]]);
  for(let i=0;i<essays.length&&templates.length<MAX_TASK_TEMPLATES;i++)
    for(let j=i+1;j<essays.length&&templates.length<MAX_TASK_TEMPLATES;j++)
      for(let k=j+1;k<essays.length&&templates.length<MAX_TASK_TEMPLATES;k++)numbered('essay',[essays[i],essays[j],essays[k]]);
  const report=includeReport&&scope.length?inspectTaskTemplates(scope,templates):null;
  return {templates,skipped:report?.disabledTemplates||[]};
}

/** Exact marginal inclusion for the normal, disjoint component sampler.
 * Twin-conditioned/overlapping pools are explicitly marked conditional rather
 * than presenting a fabricated exact source probability.
 */
export function templateQuestionExposure(entries,questions,{conditional=false}={}) {
  const byQuestion=new Map(questions.map(q=>[q.id,q])),result=new Map(),total=entries.reduce((sum,e)=>sum+e.weight,0);
  for(const entry of entries.filter(e=>e.kind==='question')){
    const parts=entry.eligibleComponents||[],seen=new Set(),overlap=parts.some(part=>part.questionIds.some(id=>{const key=templateSourceKey(byQuestion.get(id)||{id});if(seen.has(key))return true;seen.add(key);return false;}));
    for(const part of parts){
      const p=part.kind==='fixed'?1:part.count/part.questionIds.length;
      for(const id of part.questionIds){
        const q=byQuestion.get(id);if(!q)continue;
        const item=result.get(id)||{questionId:id,label:templateQuestionLabel(q,{full:true}),slotCount:0,probability:0,conditional:false};
        item.slotCount++;item.probability=round(item.probability+(total?entry.weight/total*p:0));
        item.conditional||=conditional||overlap;result.set(id,item);
      }
    }
  }
  return [...result.values()];
}
