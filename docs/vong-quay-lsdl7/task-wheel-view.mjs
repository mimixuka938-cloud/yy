/**
 * V6.1 accessible task-wheel projection.
 *
 * A 156-slice disk cannot print full Vietnamese task names at classroom-TV
 * reading distance. This is a probability-preserving visual projection:
 * rules pick from ALL original entries, and the animated sector represents
 * the bucket containing that exact preselected result.
 *
 * Sum(weights of bucket) === sum(weights of its members). No entry is removed,
 * re-rolled, or assigned a different chance. Never persist this view to game
 * state. The exact task is announced by the rules after the animation.
 */
const positive=v=>typeof v==='number'&&Number.isFinite(v)&&v>0?v:0;
const normalize=s=>String(s||'').normalize('NFC').toUpperCase().trim();
const contains=(s,w)=>new RegExp('(^|[^A-ZÀ-Ỹ])'+w+'(?=$|[^A-ZÀ-Ỹ])','u').test(s);
const band=(n,kind)=>{
 if(n<=1)return '1 '+kind;
 if(n<=3)return '2–3 '+kind;
 if(n<=6)return '4–6 '+kind;
 return '7–10 '+kind;
};
function category(entry){
 if(entry.kind==='event'){
  const id=String(entry.eventId||entry.id||'').replace(/^event:/,'');
  if(['revive','shield','cleanse'].includes(id))return {key:'event:protect',label:'THẺ BẢO VỆ',event:true};
  if(['double','quad','oct','twin','twins','substitute'].includes(id))return {key:'event:twist',label:'THẺ BIẾN CỐ',event:true};
  return {key:'event:lucky',label:'THẺ MAY MẮN',event:true};
 }
 const label=normalize(entry.label||entry.compactLabel||entry.fullLabel);
 const tn=contains(label,'TN'),tl=contains(label,'TL'),ds=contains(label,'ĐS');
 const calc=/TÍNH|MẬT ĐỘ|ĐỔI TRIỆU|TỔNG|DÂN SỐ|C0[1-9]|C10\b/u.test(label);
 const number=Number(entry.taskCount||entry.questions?.length||entry.questionIds?.length||1);
 const n=Number.isFinite(number)&&number>0?number:1;
 if(tn&&tl)return {key:'task:mixed:tn-tl',label:'TN + TL',event:false};
 if(ds&&(tn||tl||calc))return {key:'task:mixed:ds',label:'GÓI ĐÚNG SAI',event:false};
 if(tn&&calc)return {key:'task:mixed:calc',label:'TN + TÍNH',event:false};
 if(tn){
  // Distinct A/B/C labels are only shown when the ORIGINAL template declares
  // them. A generic 1 TN task is never falsely called 1 TN A.
  const variant=label.match(/(?:^|\s)(?:1|2[–-]3)\s+TN\s+([ABC])(?:\s|$)/u);
  if(variant){
   const bandLabel=n===1?'1 TN':n>=2&&n<=3?'2–3 TN':band(n,'TN');
   return {key:'task:tn:variant:'+bandLabel+':'+variant[1],
    label:bandLabel+' '+variant[1],event:false};
  }
  return {key:'task:tn:'+band(n,'TN'),label:band(n,'TN'),event:false};
 }
 if(tl)return {key:'task:tl:'+band(n,'TL'),label:n===1?'TL NGẪU NHIÊN':n<=3?'TL TỔ HỢP':n<=6?'TL 4–6 CÂU':'TL NHIỀU CÂU',event:false};
 if(ds||/MALACCA|GUPTA|ĐỊA HÌNH|TỰ NHIÊN.*A.D/u.test(label))
  return {key:'task:tf',label:'ĐÚNG / SAI',event:false};
 if(calc)return {key:'task:calc',label:'TÍNH TOÁN',event:false};
 if(/PHIẾU|CHỌN|CÂU/u.test(label))return {key:'task:sheet',label:'GÓI PHIẾU',event:false};
 return {key:'task:other',label:'GÓI TỔ HỢP',event:false};
}
/** Keep meaningful TL source-number milestones on the projected TV wheel.
 * Other fixed tasks remain eligible, but are only represented by truthful
 * "other combinations" buckets. Never give a group a false exact label.
 */
const TL_MILESTONES=Object.freeze([
 // Most recognisable exact-source landmarks go first, so they survive the
 // compact 24-sector cap whenever those templates exist in the task bank.
 [1,2,3,4,5,6,7],[1],[1,2],[6,7],
 [2],[3],[4],[5],[6],[7],
 [2,3],[3,4],[4,5],[5,6],[1,3],[1,7],
 [1,2,3],[2,3,4],[3,4,5],[4,5,6],[5,6,7],[1,2,3,4]
]);
const keyOfNumbers=numbers=>numbers.join(',');
function exactEssayNumbers(entry){
 if(entry?.kind!=='question'||entry.slotKind!=='template')return null;
 const components=entry.taskTemplate?.components;
 if(!Array.isArray(components)||!components.length)return null;
 if(components.some(part=>part.kind!=='fixed'||part.selector?.type!=='essay'||!Array.isArray(part.selector.sourceNumbers)))return null;
 const numbers=components.flatMap(part=>part.selector.sourceNumbers.map(Number));
 if(!numbers.length||numbers.some(n=>!Number.isInteger(n)||n<1)||new Set(numbers).size!==numbers.length)return null;
 return numbers.slice().sort((a,b)=>a-b);
}
function pinnedEssay(entry,index,numbers){
 const label=numbers.length===7&&numbers.every((n,i)=>n===i+1)
  ?'TL 01–07'
  :'TL '+numbers.map(n=>String(n).padStart(2,'0')).join('+');
 const fullLabel='TL '+numbers.map(n=>String(n).padStart(2,'0')).join('/');
 return {key:'tl:exact:'+keyOfNumbers(numbers),label,fullLabel,pinned:true,
  event:false,members:[entry],weight:positive(entry.weight),first:index};
}
const idOf=(category,index)=>'view:'+category+':'+index;
function compact(g,index,total){
 const label=g.suffix?g.label+' '+String.fromCharCode(64+Math.min(26,Number(g.suffix))):g.label;
 return {id:idOf(g.key,index),kind:'task-group',label,compactLabel:label,
  fullLabel:g.fullLabel||label,exactNumbers:!!g.pinned,weight:g.weight,colorIndex:index%6,count:g.members.length,
  memberIds:g.members.map(e=>e.id),groupKey:g.key,groupsTotal:total};
}
/** Returns one wheel of readable group sectors plus the precise winner mapping. */
export function projectTaskWheel(entries,winningId=null,{threshold=42,targetShare=.033,maxGroups=45,maxPins=TL_MILESTONES.length}={}){
 if(!Array.isArray(entries))throw new TypeError('Phải có các ô nhiệm vụ.');
 const originals=entries.map(e=>({...e,memberIds:[e.id]}));
 const winner=winningId===null?-1:originals.findIndex(e=>e.id===winningId);
 if(entries.length<=threshold)return {
   grouped:false,entries:originals,winningId,winningIndex:winner,
   originalCount:entries.length,groupCount:entries.length};
 const total=entries.reduce((sum,e)=>sum+positive(e.weight),0);
 if(total<=0)return {grouped:false,entries:originals,winningId,winningIndex:winner,originalCount:entries.length,groupCount:entries.length};
 // Exact named combinations are separate, true one-template sectors. Reserve
 // enough sectors for the rest of the bank and for optional game cards.
 const preferred=new Map();
 TL_MILESTONES.forEach((numbers,priority)=>preferred.set(keyOfNumbers(numbers),priority));
 const candidates=new Map();
 entries.forEach((entry,index)=>{
  const numbers=exactEssayNumbers(entry);
  if(!numbers)return;
  const signature=keyOfNumbers(numbers);
  if(preferred.has(signature)&&!candidates.has(signature))
   candidates.set(signature,{entry,index,numbers,priority:preferred.get(signature)});
 });
 const pinLimit=Math.max(0,Math.min(maxPins,TL_MILESTONES.length,maxGroups-6));
 const pins=[...candidates.values()].sort((a,b)=>a.priority-b.priority).slice(0,pinLimit)
   .map(({entry,index,numbers})=>pinnedEssay(entry,index,numbers));
 const pinnedIds=new Set(pins.flatMap(group=>group.members.map(entry=>entry.id)));
 const categorized=new Map();
 entries.forEach((e,index)=>{
  if(pinnedIds.has(e.id))return;
  const c=category(e);
  if(!categorized.has(c.key))categorized.set(c.key,{...c,members:[],weight:0,first:index});
  const g=categorized.get(c.key);g.members.push(e);g.weight+=positive(e.weight);
 });
 // Merge undersized groups instead of rendering illegible hairline captions.
 const merged=new Map();
 for(const g of categorized.values()){
  const rare=g.weight<total*.023&&!g.key.startsWith('task:tn:variant:');
  const c=rare?(g.event?{key:'event:other',label:'THẺ BÍ ẨN',event:true}:
                            {key:'task:other',label:'GÓI BẤT NGỜ',event:false}):g;
  if(!merged.has(c.key))merged.set(c.key,{key:c.key,label:c.label,event:c.event,members:[],weight:0,first:g.first});
  const target=merged.get(c.key);
  target.members.push(...g.members);target.weight+=g.weight;target.first=Math.min(target.first,g.first);
 }
 // Split only very large categories, to show a varied but still readable disk.
 // Subgroups are still real disjoint sets of original entries.
 const groups=[];
 for(const g of [...merged.values()].sort((a,b)=>a.first-b.first)){
  const size=g.members.length;
  const n=Math.min(size,16,Math.max(1,Math.ceil(g.weight/(total*targetShare))));
  if(n===1){groups.push(g);continue;}
  const partitions=Array.from({length:n},(_,i)=>({...g,members:[],weight:0,suffix:String(i+1)}));
  let current=0;
  const targetWeight=g.weight/n;
  for(let i=0;i<size;i++){
   const remaining=size-i;
   if(current<n-1&&partitions[current].members.length>0&&partitions[current].weight>=targetWeight&&remaining>=n-current-1)current++;
   partitions[current].members.push(g.members[i]);
   partitions[current].weight+=positive(g.members[i].weight);
  }
  groups.push(...partitions.filter(p=>p.members.length));
 }
 // Safety limit for unusually large user-supplied catalogs: merge the last
 // groups by adjacency without ever losing a member or modifying weight.
 while(groups.length+pins.length>maxGroups && groups.length>1){
  let smallest=0,best=Infinity;
  for(let i=0;i<groups.length-1;i++){
   const sum=groups[i].weight+groups[i+1].weight;
   if(sum<best){best=sum;smallest=i;}
  }
  const left=groups[smallest],right=groups[smallest+1];
  groups.splice(smallest,2,{key:'mixed:'+smallest,label:'GÓI TỔ HỢP',
    members:[...left.members,...right.members],weight:left.weight+right.weight,first:left.first,event:left.event&&right.event});
 }
 // The reserved TL sectors are appended after grouped categories; never merge
 // an exact label with a different question combination.
 groups.push(...pins);
 const visual=groups.map((g,i)=>compact(g,i,groups.length));
 const groupWinner=visual.findIndex(g=>g.memberIds.includes(winningId));
 // If a future rules revision changes winner IDs, keep the canonical wheel.
 if(winningId!==null&&groupWinner<0)return {
   grouped:false,entries:originals,winningId,winningIndex:winner,
   originalCount:entries.length,groupCount:entries.length};
 return {grouped:true,entries:visual,winningId:groupWinner<0?null:visual[groupWinner].id,
   winningIndex:groupWinner,originalCount:entries.length,groupCount:visual.length};
}

/** V6.9: TV presentation with equal angles, without changing the lottery.
 * Only the displayed wheel receives weight 1. Actual group weight is retained
 * separately for the probability legend. Exact mode uses projectTaskWheel
 * directly and still renders the true weighted geometry.
 */
export function equalTaskWheel(entries,winningId=null,options={}){
 const projection=projectTaskWheel(entries,winningId,{threshold:24,targetShare:.045,maxGroups:24,maxPins:12,...options});
 const taken=new Set(projection.entries.map(e=>e.label));
 const used=new Set();
 const counters=new Map();
 const duplicateCounts=new Map();
 for(const e of projection.entries)duplicateCounts.set(e.label,(duplicateCounts.get(e.label)||0)+1);
 const visual=projection.entries.map(e=>{
  const probabilityWeight=e.weight;
  const next={...e,probabilityWeight,weight:positive(probabilityWeight)>0?1:0};
  if(e.kind==='task-group'&&!e.exactNumbers&&(duplicateCounts.get(e.label)||0)>1){
   let i=counters.get(e.label)||0,name;
   do{
    i++;
    name=e.label+' '+(i<=26?String.fromCharCode(64+i):String(i));
   }while(taken.has(name)||used.has(name));
   counters.set(e.label,i);used.add(name);
   next.label=name;next.compactLabel=name;next.fullLabel=name;
  }
  return next;
 });
 return {...projection,entries:visual,equalSectors:true};
}
