const paths={
 wheel:'<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2.5"/><path d="M12 3v6.5M12 14.5V21M3 12h6.5M14.5 12H21M5.6 5.6l4.6 4.6m3.6 3.6 4.6 4.6m0-12.8-4.6 4.6m-3.6 3.6-4.6 4.6"/>',
 users:'<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m20 0v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8"/><circle cx="9" cy="7" r="4"/>',
 book:'<path d="M3 3h6a4 4 0 0 1 3 1.5A4 4 0 0 1 15 3h6v17h-6a4 4 0 0 0-3 1.5A4 4 0 0 0 9 20H3zM12 4.5v17"/>',
 file:'<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M8 13h8M8 17h6"/>',
 check:'<path d="m5 12 4 4L19 6"/>',close:'<path d="m6 6 12 12M6 18 18 6"/>',plus:'<path d="M12 5v14M5 12h14"/>',
 settings:'<path d="M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zm-2-5h4l.7 3 2.2 1.3 3-.9 2 3.4-2.2 2.1v2.4l2.2 2.1-2 3.4-3-.9-2.2 1.3-.7 3h-4l-.7-3-2.2-1.3-3 .9-2-3.4 2.2-2.1v-2.4L2.1 9.8l2-3.4 3 .9L9.3 6z"/>',
 volume:'<path d="m11 5-6 4H2v6h3l6 4zM15 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/>',
 mute:'<path d="m11 5-6 4H2v6h3l6 4zM16 9l5 6m-5 0 5-6"/>',
 fullscreen:'<path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5"/>',
 tv:'<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8m-4-4v4"/>',
 minimize:'<path d="M3 8h5V3m8 0v5h5M8 21v-5H3m18 0h-5v5"/>',
 filter:'<path d="M4 5h16l-6 7v7l-4 2v-9z"/>',
 skip:'<path d="m5 5 10 7-10 7zM19 5v14"/>',
 list:'<path d="M8 5h13M8 12h13M8 19h13M3 5h.01M3 12h.01M3 19h.01"/>',
 save:'<path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2zM7 3v6h10V4M7 21v-8h10v8"/>',
 trash:'<path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7"/>',
 edit:'<path d="m16 3 5 5L9 20l-6 1 1-6zM14 5l5 5"/>',
 spark:'<path d="m12 3 2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5zM20 2v4m-2-2h4"/>',
 upload:'<path d="M12 16V3m-5 5 5-5 5 5M3 15v6h18v-6"/>',
 download:'<path d="M12 3v13m-5-5 5 5 5-5M3 16v5h18v-5"/>',
 reset:'<path d="M3 10a9 9 0 1 1 1.8 8M3 4v6h6"/>',
 undo:'<path d="m9 5-6 5 6 5M3 10h10a7 7 0 0 1 7 7v2"/>',
 eye:'<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12"/><circle cx="12" cy="12" r="3"/>',
 trophy:'<path d="M8 3h8v6a4 4 0 0 1-8 0zM8 5H4v3a4 4 0 0 0 4 4m8-7h4v3a4 4 0 0 1-4 4M12 13v7M8 21h8"/>',
 shield:'<path d="m12 3 8 3v5c0 5-8 10-8 10S4 16 4 11V6z"/><path d="m8 11 3 3 5-5"/>',
 clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
 help:'<circle cx="12" cy="12" r="9"/><path d="M9.5 8a2.5 2.5 0 0 1 5 .5c0 2-2.5 2-2.5 4M12 16h.01"/>',
 chevron:'<path d="m8 5 7 7-7 7"/>',
 history:'<path d="M3 10a9 9 0 1 1 1.8 8M3 4v6h6M12 7v5l4 2"/>',
 search:'<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>'
};
export function icon(name){return '<svg viewBox="0 0 24 24" aria-hidden="true">'+(paths[name]||paths.spark)+'</svg>';}
export function esc(value){return String(value??'').replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
export function fold(s){return String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[đĐ]/g,'d').toLowerCase();}
export function initials(name){return name.trim().split(/\s+/).slice(-2).map(function(p){return p[0];}).join('').toUpperCase();}
export const TYPE_LABELS={mcq:'Trắc nghiệm',short:'Trả lời ngắn',tf:'Đúng / Sai',essay:'Tự luận'};
export const SUBJECT_LABELS={history:'Lịch sử',geography:'Địa lí',mixed:'Cần phân môn'};
export const TYPE_SHORT={mcq:'TN',short:'NG',tf:'ĐS',essay:'TL'};
export const SUBJECT_SHORT={history:'LS',geography:'ĐL',mixed:'?'};

/** The source number is a label, never an ID or an index in a filtered pool. */
export function questionNumber(q,padded=false){
 const value=String(q?.sourceNumber??q?.number??'?');
 return padded&&/^\d+$/.test(value)?value.padStart(2,'0'):value;
}
export function qlabel(q,padded=false){return 'Câu '+questionNumber(q,padded);}
export function questionSection(q){
 const label=q?.sectionLabel||q?.section?.label||q?.sectionTitle;
 if(label)return String(label);
 const token=q?.sectionToken??q?.section?.token;
 return token?'Phần '+token:(TYPE_LABELS[q?.type]||'Chưa ghi tên phần');
}
export function questionMeta(q){
 const section=questionSection(q),type=TYPE_LABELS[q?.type]||'Câu hỏi';
 return (SUBJECT_LABELS[q?.subject]||'Cần phân môn')+' · '+section+(fold(section)===fold(type)?'':' — '+type);
}
export function questionShortMeta(q){
 const section=questionSection(q).replace(/^phần\s+/iu,'');
 return [SUBJECT_SHORT[q.subject]||'?',fold(section)===fold(TYPE_LABELS[q.type])?'':section,TYPE_SHORT[q.type]||'C'].filter(Boolean).join(' · ');
}
export function questionScopeKey(q){
 return JSON.stringify([q.subject,q.sectionId||q.sectionLabel||q.sectionToken||(q.sectionOrdinal?'section-'+q.sectionOrdinal:'unlabeled'),q.type]);
}
export function groupQuestions(questions){
 const groups=new Map();
 for(const q of questions){
  const key=questionScopeKey(q);
  if(!groups.has(key))groups.set(key,{key,label:questionMeta(q),questions:[]});
  groups.get(key).questions.push(q);
 }
 return [...groups.values()];
}

/** One sector per student. Its exact area is the sum of that student's tickets. */
export function makeNameEntries(players,eligible){
 const shortNames=players.map(p=>p.name.trim().split(/\s+/).slice(-2).join(' '));
 const counts=new Map();
 for(const name of shortNames)counts.set(name,(counts.get(name)||0)+1);
 return eligible.map(p=>{
  const index=players.findIndex(x=>x.id===p.id),code=String(index+1).padStart(2,'0');
  const short=shortNames[index],label=eligible.length>24?code:short+(counts.get(short)>1?' · '+code:'');
  return {id:p.id,kind:'player',playerId:p.id,label,compactLabel:code,fullLabel:p.name,code,weight:p.weight,colorIndex:index,badge:p.weight>1?p.weight+' VÉ':''};
 });
}

/**
 * Presentation only: every leaf appears exactly once and group weights are sums.
 * Pick a leaf with the game engine BEFORE mapping it to one of these sectors.
 */
export function projectWheelEntries(leaves,questions,{maxQuestions=12,groupSize=8,minFraction=.075}={}){
 const questionById=new Map(questions.map(q=>[q.id,q]));
 const questionLeaves=leaves.filter(e=>e.kind==='question');
 const eventLeaves=leaves.filter(e=>e.kind==='event');
 const projected=[];
 const totalWeight=leaves.reduce((sum,e)=>sum+e.weight,0)||1;
 const grouped=questionLeaves.length>maxQuestions||questionLeaves.some(e=>e.weight/totalWeight<minFraction);
 if(grouped){
  const scopes=new Map();
  for(const leaf of questionLeaves){
   const q=questionById.get(leaf.id);
   const key=q?questionScopeKey(q):leaf.id;
   if(!scopes.has(key))scopes.set(key,[]);
   scopes.get(key).push(leaf);
  }
  for(const members of scopes.values()){
   const count=Math.ceil(members.length/groupSize),base=Math.floor(members.length/count),extra=members.length%count;
   let offset=0;
   for(let part=0;part<count;part++){
    const size=base+(part<extra?1:0),chunk=members.slice(offset,offset+size),first=questionById.get(chunk[0].id);
    offset+=size;
    const numbers=chunk.map(e=>questionNumber(questionById.get(e.id),true));
    const unique=new Set(numbers);
    const consecutive=unique.size===numbers.length&&numbers.every((n,i)=>Number(n)===Number(numbers[0])+i);
    const range=chunk.length===1?numbers[0]:consecutive?numbers[0]+'–'+numbers.at(-1):numbers.length<=3?numbers.join(', '):numbers.slice(0,2).join(', ')+'…';
    projected.push({id:'question-group-'+projected.length,kind:'group',groupKind:'question',label:range,compactLabel:range,sublabel:first?questionShortMeta(first):'Câu hỏi',fullLabel:(first?questionMeta(first):'Câu hỏi')+' · '+numbers.map(n=>'Câu '+n).join(' + '),memberIds:chunk.map(e=>e.id),weight:chunk.reduce((sum,e)=>sum+e.weight,0),colorIndex:chunk[0].colorIndex||0});
   }
  }
 }else{
  for(const leaf of questionLeaves)projected.push({...leaf,memberIds:[leaf.id]});
 }
 if(grouped){
  const smallSubjects=new Set(projected.filter(e=>e.weight/totalWeight<minFraction).map(e=>questionById.get(e.memberIds[0])?.subject||'mixed'));
  if(smallSubjects.size){
   const merged=[],done=new Set();
   for(const region of projected){
    const subject=questionById.get(region.memberIds[0])?.subject||'mixed';
    if(!smallSubjects.has(subject)){merged.push(region);continue;}
    if(done.has(subject))continue;done.add(subject);
    const members=questionLeaves.filter(e=>(questionById.get(e.id)?.subject||'mixed')===subject);
    const scopes=new Set(members.map(e=>questionScopeKey(questionById.get(e.id))));
    merged.push({id:'question-subject-'+subject,kind:'group',groupKind:'question',label:(SUBJECT_LABELS[subject]||'Câu hỏi').toUpperCase(),compactLabel:SUBJECT_SHORT[subject]||'C',sublabel:members.length+' câu'+(scopes.size>1?' · nhiều phần':''),fullLabel:(SUBJECT_LABELS[subject]||'Câu hỏi')+' · '+(scopes.size>1?'Nhiều phần':'Câu hỏi trong phần đã chọn'),memberIds:members.map(e=>e.id),weight:members.reduce((sum,e)=>sum+e.weight,0),colorIndex:members[0].colorIndex||0});
   }
   projected.splice(0,projected.length,...merged);
  }
  if(projected.some(e=>e.weight/totalWeight<minFraction)){
   projected.splice(0,projected.length,{id:'question-all-groups',kind:'group',groupKind:'question',label:'CÂU HỎI',compactLabel:'CÂU',sublabel:questionLeaves.length+' câu · nhiều phần',fullLabel:'Các câu đủ điều kiện · nhiều môn hoặc phần',memberIds:questionLeaves.map(e=>e.id),weight:questionLeaves.reduce((sum,e)=>sum+e.weight,0),colorIndex:0});
  }
 }
 if(eventLeaves.length>4){
  projected.push({id:'event-group',kind:'group',groupKind:'event',label:'BIẾN CỐ',compactLabel:'?',sublabel:eventLeaves.length+' thẻ',fullLabel:'Biến cố · '+eventLeaves.map(e=>e.label).join(', '),memberIds:eventLeaves.map(e=>e.id),weight:eventLeaves.reduce((sum,e)=>sum+e.weight,0),colorIndex:4});
 }else{
  for(const leaf of eventLeaves)projected.push({...leaf,memberIds:[leaf.id]});
 }
 for(const leaf of leaves)if(!['question','event'].includes(leaf.kind))projected.push({...leaf,memberIds:[leaf.id]});
 return projected;
}
/** Use code groups only when exact student sectors cannot hold readable labels. */
export function projectNameEntries(leaves,{diameter=540,maxGroups=10}={}){
 const total=leaves.reduce((sum,e)=>sum+e.weight,0)||1;
 if(leaves.every(e=>e.weight/total*diameter>=11))return leaves.map(e=>({...e,memberIds:[e.id]}));
 const target=total/maxGroups,buckets=[];
 let current=[],weight=0;
 for(const leaf of leaves){
  if(leaf.weight>=target){if(current.length){buckets.push(current);current=[];weight=0;}buckets.push([leaf]);continue;}
  current.push(leaf);weight+=leaf.weight;
  if(weight>=target){buckets.push(current);current=[];weight=0;}
 }
 if(current.length){if(buckets.length)buckets[buckets.length-1].push(...current);else buckets.push(current);}
 // A run cut by a large ticket region can be short: merge it with a neighbour.
 for(let i=buckets.length-1;i>=0;i--){
  if(buckets.length>1&&buckets[i].reduce((sum,e)=>sum+e.weight,0)/total*diameter<21){
   const targetIndex=i?i-1:1;buckets[targetIndex].push(...buckets[i]);buckets.splice(i,1);
  }
 }
 return buckets.map((members,index)=>members.length===1?{...members[0],memberIds:[members[0].id]}:{id:'name-group-'+index,kind:'group',groupKind:'player',label:'NHÓM '+(index+1),compactLabel:'N'+(index+1),sublabel:members.length+' bạn',fullLabel:'Nhóm '+(index+1),memberIds:members.map(e=>e.id),weight:members.reduce((sum,e)=>sum+e.weight,0),colorIndex:index,badge:''});
}
export function projectedIndex(entries,leafId){return entries.findIndex(e=>e.id===leafId||e.memberIds?.includes(leafId));}
export function optionsHtml(values,selected){return values.map(function(x){return '<option value="'+esc(x[0])+'"'+(String(x[0])===String(selected)?' selected':'')+'>'+esc(x[1])+'</option>';}).join('');}

/** V3 keeps every eligible source question and event visible as its own sector. */
export function individualWheelEntries(leaves){return leaves.map(entry=>({...entry,memberIds:[entry.id]}));}
export function questionCode(q){return ({mcq:'TN',short:'TÍNH',tf:'ĐS',essay:'TL'}[q?.type]||'CÂU')+' '+questionNumber(q,true);}
export function questionTypeTitle(q){return ({mcq:'TRẮC NGHIỆM',short:'TÍNH TOÁN',tf:'ĐÚNG / SAI',essay:'TỰ LUẬN'}[q?.type]||'CÂU HỎI');}
export function questionLocation(q){
 const section=q?.sectionToken?'Phần '+q.sectionToken:questionSection(q);
 return [SUBJECT_LABELS[q?.subject]||'Cần phân môn',section,q?.sourcePage?'Trang '+q.sourcePage+(q.sourceEndPage>q.sourcePage?'–'+q.sourceEndPage:''):''].filter(Boolean).join(' · ');
}
export function questionCriterion(q){return ({mcq:'Nêu phương án và giải thích một lý do ngắn.',short:'Viết công thức, thay số, ghi kết quả và đơn vị.',tf:'Làm đủ 4 ý a–d; giải thích hoặc sửa ý sai. Cả câu tính một nhiệm vụ.',essay:'Trình bày các ý chính theo đề cương; giáo viên đối chiếu và chấm.'}[q?.type]||'Giáo viên đối chiếu đề cương và chấm trực tiếp.');}
