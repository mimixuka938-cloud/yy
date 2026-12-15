/* V7.0 — manual classroom picker. No DOM, storage, or automatic grading. */
export const VERSION='V7.4.2';
export const COLORS=['#643ab1','#e6b447','#176b61','#96345b','#315ba2','#e99a49','#247d53','#f5d679'];
export const WEIGHTS=[1,2,3,4,8];
const EVENTS=[
 ['Thầy Phú chọn câu','teacher',true],['Tự chọn câu','choose',true],['May mắn','lucky',true],
 ['Hồi sinh','revive',true],['Chọn người thay thế','substitute',true],['Sinh đôi','twins',true],
 ['Cứu cánh','hint',true],['Cơ hội thứ hai','retry',true],['Thêm 30 giây','time',true],
 ['Thẻ bảo vệ','shield',true],['Đổi câu hỏi','swap',true],['Thoát vòng','escape',true],
 ['Nhân tên ×2','x2',false],['Nhân tên ×3','x3',false],['Nhân tên ×4','x4',false],['Nhân tên ×8','x8',false],
 ['Ra chơi ôn bài','review',false],['Chép 30 lần trên bảng','write',false],['Thử thách bất ngờ','challenge',false]
];
const eventByLabel=new Map(EVENTS.map(x=>[x[0].toLowerCase(),x]));
let idCounter=0;
export const newId=()=>{
 try{const id=globalThis.crypto?.randomUUID?.();if(id)return id;}catch{}
 return 'v7-'+Date.now().toString(36)+'-'+(++idCounter).toString(36)+'-'+Math.random().toString(36).slice(2);
};
export const clone=x=>JSON.parse(JSON.stringify(x));
export const normalize=s=>String(s??'').normalize('NFC').trim().replace(/\s+/gu,' ');
const short=s=>normalize(s).slice(0,200);
const safeInt=(x,min,max,fallback)=>Number.isInteger(x)&&x>=min&&x<=max?x:fallback;
export function normalizeSlot(label,id=newId(),enabled=true,color=''){
 const text=normalize(label);
 if(!text||text.length>80)throw Error('Tên ô cần từ 1 đến 80 ký tự.');
 const event=eventByLabel.get(text.toLowerCase());
 const numbers=/^\d+(?:\s*[/,+]\s*\d+)*$/u.test(text)?text.split(/[/,+]/u).map(Number):null;
 if(numbers&&(numbers.some(x=>!Number.isInteger(x)||x<1||x>100)||new Set(numbers).size!==numbers.length))throw Error('Số câu phải từ 1 đến 100, không lặp.');
 if(/^(?:TL\s*)?\d+\s*[-–—]\s*\d+$/iu.test(text))throw Error('Hãy ghi đầy đủ từng số, ví dụ 1/2/3/4/5/6/7.');
 return {id:String(id),label:numbers?numbers.join('/'):event?event[0]:text,kind:numbers?'essay':event?'event':'manual',event:event?.[1]||null,lucky:!!event?.[2],enabled:!!enabled,color:/^#[0-9a-f]{6}$/i.test(color)?color:''};
}
export function defaultSlots(){
 const numbers=['1','2/4','3','1/3','4','1/2/3','5','2/3','6','4/6','7','1/2','6/7','2/4/6','3/5/7','1/4/7','5/6/7','1/2/3/4','1/2/3/4/5/6/7'];
 const manual=['Trắc nghiệm','Trả lời ngắn','Đúng/Sai','Tính toán'];
 // Interleave the categories for visual variety; every enabled entry is one ticket.
 const labels=[...numbers,...manual,...EVENTS.map(x=>x[0])];
 return labels.map((label,i)=>normalizeSlot(label,'slot-'+(i+1)));
}
export function makeStudent(id,name,old={}){
 return {id:String(id),name:short(name),weight:safeInt(old.weight,1,8,1),safe:!!old.safe,hidden:!!(old.teacherHidden||old.hidden),absent:!!(old.absent||old.archived||old.present===false),score:Number.isFinite(old.score)?Math.max(0,old.score):10,shield:safeInt(old.shield,0,99,0)};
}
export function makeClass(id,name,students=[],legacy={}){
 return {id:String(id),name:short(name)||'Lớp mới',students:students.map(p=>makeStudent(p.id,p.name,p)),slots:defaultSlots(),round:safeInt(legacy.round,1,999999,1),normalCompleted:Math.min(3,safeInt(legacy.luckyCycle?.normalCompleted,0,3,0)),bonusDue:!!legacy.luckyCycle?.bonusDue,mode:'single',phase:'names',selected:[],assignments:[],tasks:[],log:[],history:[]};
}
/** All roster edits happen on a cloned state before the application persists it.
 * Empty classes are intentional: teachers may save a class before pasting names.
 */
function checkedNames(names,limit=100){
 if(!Array.isArray(names)||names.length>limit)throw Error('Tối đa 100 học sinh mỗi lớp.');
 return names.map(n=>{
  const name=normalize(n);
  if(name.length<1||name.length>200||!/[\p{L}]/u.test(name))throw Error('Có họ tên không hợp lệ; kiểm tra danh sách trước khi lưu.');
  return name;
 });
}
export function createClass(data,label,names=[],id=newId()){
 const name=normalize(label);
 if(!name||name.length>80)throw Error('Nhập tên lớp từ 1 đến 80 ký tự.');
 if(data.classes.length>=50)throw Error('Tối đa 50 lớp. Hãy xóa lớp không dùng.');
 if(data.classes.some(c=>c.id===String(id)))throw Error('Mã lớp bị trùng.');
 const students=checkedNames(names).map(n=>makeStudent(newId(),n));
 const c=makeClass(id,name,students);
 data.classes.push(c);data.selectedClassId=c.id;return c;
}
export function addStudents(c,names){
 if(c.phase!=='names')throw Error('Hoàn thành lượt hiện tại trước khi sửa danh sách.');
 const clean=checkedNames(names,100-c.students.length);
 if(!clean.length)throw Error('Dán ít nhất một họ tên hợp lệ.');
 const students=clean.map(n=>makeStudent(newId(),n));
 checkpoint(c);c.students.push(...students);
 audit(c,'teacher','Thêm '+students.length+' học sinh vào lớp');
 return students;
}
export function deleteStudents(c,ids){
 if(c.phase!=='names')throw Error('Hoàn thành lượt hiện tại trước khi xóa học sinh.');
 if(!Array.isArray(ids)||!ids.length||new Set(ids).size!==ids.length||ids.some(id=>!c.students.some(p=>p.id===id)))throw Error('Chọn đúng học sinh cần xóa.');
 const selected=new Set(ids);
 checkpoint(c);
 c.students=c.students.filter(p=>!selected.has(p.id));
 c.tasks=c.tasks.filter(t=>!selected.has(t.studentId));
 audit(c,'teacher','Xóa '+ids.length+' học sinh khỏi lớp và tất cả vé tên tương ứng');
 return ids.length;
}
export function deleteClasses(data,ids,{discardPending=false}={}){
 if(!Array.isArray(ids)||!ids.length||new Set(ids).size!==ids.length||ids.some(id=>!data.classes.some(c=>c.id===id)))throw Error('Chọn đúng lớp cần xóa.');
 const selected=new Set(ids),targets=data.classes.filter(c=>selected.has(c.id));
 if(targets.some(c=>c.phase!=='names')&&discardPending!==true)throw Error('Xác nhận hủy lượt chơi chưa hoàn thành trước khi xóa lớp.');
 data.classes=data.classes.filter(c=>!selected.has(c.id));
 if(!data.classes.length)data.classes.push(makeClass(newId(),'Lớp mới',[]));
 if(!data.classes.some(c=>c.id===data.selectedClassId))data.selectedClassId=data.classes[0].id;
 return ids.length;
}
export function fromLegacy(data){
 const groups=Array.isArray(data?.classes)?data.classes:[],out=[];
 for(const c of groups.slice(0,50)){
  if(!c||typeof c.id!=='string'||typeof c.name!=='string'||!Array.isArray(c.students))continue;
  const old=data.sessions?.[c.id]||{},byId=new Map((Array.isArray(old.players)?old.players:[]).map(p=>[p.id,p]));
  const students=c.students.filter(p=>p&&typeof p.id==='string'&&typeof p.name==='string'&&!p.archived).slice(0,100).map(p=>makeStudent(p.id,p.name,{...p,...byId.get(p.id)}));
  out.push(makeClass(c.id,c.name,students,old));
 }
 if(!out.length)out.push(makeClass('demo-v7','Lớp mẫu · thêm danh sách thật',[]));
 return {version:7,classes:out,selectedClassId:out.some(c=>c.id===data?.selectedClassId)?data.selectedClassId:out[0].id,sound:data?.settings?.sound!==false,motion:data?.settings?.motion==='reduced'?'reduced':'full'};
}
export const activeStudents=c=>c.students.filter(p=>!p.safe&&!p.absent&&!p.hidden);
export function namePool(c,exclude=[]){
 return activeStudents(c).filter(p=>!exclude.includes(p.id)).map((p,i)=>({id:p.id,playerId:p.id,kind:'name',label:p.name,fullName:p.name,weight:p.weight,badge:p.weight>1?'×'+p.weight:'',colorIndex:i%8,color:COLORS[i%COLORS.length]}));
}
/** A real ticket is a distinct, equally sized sector, not a weighted wedge.
 * Anchor the largest group and spread all other groups across the gaps.
 * If the largest group has <= half the tickets, the cyclic wheel has no
 * adjacent tickets for the same pupil. If it has > half, distribute the
 * unavoidable adjacent tickets evenly. Selection and geometry share this list.
 */
export function nameTicketPool(c,exclude=[]){
 const groups=namePool(c,exclude).sort((a,b)=>b.weight-a.weight);
 if(!groups.length)return [];
 const anchor=groups[0],count=anchor.weight;
 const others=groups.slice(1),remaining=others.reduce((sum,g)=>sum+g.weight,0);
 const gaps=Array.from({length:count},()=>[]);
 const ticket=(g,index)=>({...g,id:JSON.stringify([g.playerId,index+1]),weight:1,badge:'',ticketIndex:index+1,ticketTotal:g.weight});
 let cursor=0;
 for(const g of others){
  for(let i=0;i<g.weight;i++){
   const at=remaining<count?Math.floor(cursor*count/remaining):cursor%count;
   gaps[at].push(ticket(g,i));cursor++;
  }
 }
 return gaps.flatMap((gap,i)=>[ticket(anchor,i),...gap]);
}
export function searchStudents(c,query){
 const fold=s=>normalize(s).normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[đĐ]/g,'d').toLocaleLowerCase('vi-VN');
 const q=fold(query);if(!q)return [];
 const tokens=q.split(' ');
 return c.students.filter(p=>tokens.every(t=>fold(p.name).includes(t)));
}
export function addStudent(c,name,id=newId()){
 if(c.phase!=='names')throw Error('Chỉ thêm học sinh giữa các lượt.');
 const value=normalize(name);
 if(value.length<2||value.length>200||!String(id)||c.students.length>=100)throw Error('Nhập họ tên hợp lệ; tối đa 100 học sinh mỗi lớp.');
 if(c.students.some(p=>p.id===String(id)))throw Error('Mã học sinh bị trùng.');
 checkpoint(c);const p=makeStudent(id,value);c.students.push(p);audit(c,'teacher','Thêm học sinh: '+p.name);return p;
}
export function taskPool(c){
 const pool=c.slots.filter(s=>s.enabled&&(!c.bonusDue||s.lucky));
 return pool.map((s,i)=>({...s,kind:'question',slotKind:s.kind,weight:1,color:s.color||COLORS[i%COLORS.length],colorIndex:i%8,fullLabel:s.label,compactLabel:s.label}));
}
export function choose(pool,rng=Math.random){
 if(!pool.length)throw Error('Không còn ô hợp lệ để quay.');
 const v=rng();if(!Number.isFinite(v)||v<0||v>=1)throw Error('Nguồn ngẫu nhiên không hợp lệ.');
 const total=pool.reduce((n,e)=>n+e.weight,0);
 let point=v*total;
 for(const entry of pool){point-=entry.weight;if(point<0)return entry;}
 return pool[pool.length-1];
}
export function checkpoint(c){
 const snapshot=clone({...c,history:[]});
 c.history.push(snapshot);if(c.history.length>12)c.history.shift();
}
function audit(c,type,message){c.log.push({round:c.round,type,message,at:Date.now()});if(c.log.length>180)c.log.shift();}
export function drawName(c,rng=Math.random){
 if(c.phase!=='names')throw Error('Hãy hoàn thành lượt đang chơi.');
 const pool=namePool(c),count=c.mode==='twins'?2:1;
 if(pool.length<count)throw Error('Không đủ học sinh trong vòng. Hãy thêm lại hoặc đổi sang Cá nhân.');
 checkpoint(c);
 const draws=[];
 const ids=[];
 for(let i=0;i<count;i++){
  const available=nameTicketPool(c,ids),chosen=choose(available,rng);ids.push(chosen.playerId);draws.push({pool:available,winnerId:chosen.id,studentId:chosen.playerId});
 }
 c.selected=ids;c.assignments=ids.map(id=>({studentId:id,slot:null,outcome:null}));c.phase='tasks';
 audit(c,'names','Gọi tên: '+ids.map(id=>c.students.find(p=>p.id===id).name).join(' · '));
 return draws;
}
export function drawTask(c,rng=Math.random){
 if(c.phase!=='tasks')throw Error('Chưa đến bước quay nhiệm vụ.');
 const a=c.assignments.find(a=>!a.slot);
 if(!a)throw Error('Đã chọn đủ nhiệm vụ.');
 const pool=taskPool(c),chosen=choose(pool,rng);checkpoint(c);
 a.slot={id:chosen.id,label:chosen.label,kind:chosen.slotKind,event:chosen.event,lucky:chosen.lucky};
 if(c.assignments.every(a=>a.slot))c.phase='review';
 audit(c,'task',c.students.find(p=>p.id===a.studentId).name+' → '+chosen.label);
 return [{pool,winnerId:chosen.id,studentId:a.studentId}];
}
export function setOutcome(c,id,outcome){
 if(c.phase!=='review'||!['safe','keep'].includes(outcome))throw Error('Chưa đến bước xác nhận trả bài.');
 const a=c.assignments.find(x=>x.studentId===id);if(!a)throw Error('Không có học sinh này trong lượt.');
 checkpoint(c);a.outcome=outcome;
}
export function changeParticipant(c,id,targetId,action){
 if(c.phase!=='review')throw Error('Chỉ xác nhận sau khi quay ra thẻ.');
 const assignment=c.assignments.find(a=>a.studentId===id),target=activeStudents(c).find(p=>p.id===targetId);
 if(!assignment||!target||c.selected.includes(targetId)||assignment.outcome)throw Error('Chọn bạn khác đang trong vòng trước khi xác nhận kết quả.');
 if(action==='substitute'&&assignment.slot.event!=='substitute'||action==='twins'&&(assignment.slot.event!=='twins'||c.assignments.length!==1)||!['substitute','twins'].includes(action))throw Error('Thẻ không cho phép thao tác này.');
 checkpoint(c);
 if(action==='substitute'){
  c.selected=c.selected.map(x=>x===id?targetId:x);
  assignment.studentId=targetId;
  audit(c,'substitute',target.name+' đồng ý trả bài thay.');
 }else{
  c.selected.push(targetId);c.assignments.push({studentId:targetId,slot:null,outcome:null});c.phase='tasks';
  audit(c,'twins',target.name+' cùng tham gia trả bài.');
 }
}
export function finishTurn(c){
 if(c.phase!=='review'||!c.assignments.length||c.assignments.some(a=>!a.outcome))throw Error('Hãy xác nhận kết quả cho từng học sinh.');
 checkpoint(c);
 for(const a of c.assignments){
  const p=c.students.find(p=>p.id===a.studentId);if(!p)continue;
  if(a.outcome==='safe'){p.safe=true;p.weight=1;p.hidden=false;}
  audit(c,'result',p.name+' · '+a.slot.label+' · '+(a.outcome==='safe'?'Đã thuộc, thoát vòng':'Cần ôn lại, còn trong vòng'));
 }
 if(c.bonusDue){c.normalCompleted=0;c.bonusDue=false;}else{c.normalCompleted=Math.min(3,c.normalCompleted+1);c.bonusDue=c.normalCompleted===3;}
 c.round++;c.phase='names';c.selected=[];c.assignments=[];
}
export function adjust(c,id,action,value){
 const p=c.students.find(p=>p.id===id);if(!p)throw Error('Không tìm thấy học sinh.');
 if(!['weight','multiply','decrement','safe','restore','attendance','hide','shield','score'].includes(action))throw Error('Thao tác không hợp lệ.');
 if(action==='decrement'&&(p.safe||p.hidden||p.absent||p.weight<=1))throw Error('Chỉ gỡ vé bổ sung của học sinh đang trong vòng. Giữ ít nhất 1 vé; dùng Thoát vòng nếu muốn bỏ hết.');
 checkpoint(c);
 if(action==='weight')p.weight=safeInt(Number(value),1,8,1);
 if(action==='decrement')p.weight-=1;
 if(action==='multiply'){if(!WEIGHTS.includes(Number(value)))throw Error('Mức nhân không hợp lệ.');p.weight=Math.min(8,p.weight*Number(value));}
 if(action==='safe'){p.safe=true;p.hidden=false;p.weight=1;}
 if(action==='restore'){p.safe=false;p.hidden=false;p.weight=1;}
 if(action==='attendance')p.absent=!!value;
 if(action==='hide')p.hidden=!!value;
 if(action==='shield')p.shield=Math.max(0,Math.min(99,p.shield+Number(value||0)));
 if(action==='score')p.score=Math.max(0,p.score+Number(value||0));
 audit(c,'teacher',p.name+' · '+({weight:'Đặt vé '+p.weight,multiply:'Số vé → '+p.weight,decrement:'Gỡ 1 vé → '+p.weight+' vé',safe:'Cho thoát vòng',restore:'Thêm lại vòng',attendance:p.absent?'Vắng':'Có mặt',hide:p.hidden?'Tạm ẩn':'Hiện lại',shield:'Thẻ bảo vệ '+p.shield,score:'Điểm trò chơi '+p.score}[action]));
}
/** Compact roster manager: move whole pupils, never individual name tickets.
 * Absence, temporary hiding and successful completion stay distinct. */
export function rosterGroups(c){
 return {in:activeStudents(c),out:c.students.filter(p=>!p.absent&&(p.safe||p.hidden)),absent:c.students.filter(p=>p.absent)};
}
export function canMoveRoster(c,id,action){
 const p=c.students.find(x=>x.id===id);
 if(!p||p.absent||!['exit','hide','restore'].includes(action))return false;
 if(action==='restore')return (p.safe||p.hidden)&&(c.phase==='names'||c.phase==='review'&&!c.selected.includes(id));
 return c.phase==='names'&&!p.safe&&!p.hidden;
}
export function moveRoster(c,ids,action){
 if(!Array.isArray(ids)||!ids.length||new Set(ids).size!==ids.length||ids.some(id=>!canMoveRoster(c,id,action)))throw Error('Chỉ chuyển học sinh hợp lệ; không thay đổi lượt đang trả bài.');
 checkpoint(c);
 for(const id of ids){
  const p=c.students.find(x=>x.id===id);
  if(action==='exit'){p.safe=true;p.hidden=false;p.weight=1;}
  if(action==='hide'){p.hidden=true;}
  if(action==='restore'){p.safe=false;p.hidden=false;p.weight=1;}
 }
 const label=action==='exit'?'Thoát vòng':action==='hide'?'Tạm ẩn':'Thêm lại vòng (1 vé)';
 audit(c,'teacher',label+': '+(ids.length===1?c.students.find(p=>p.id===ids[0]).name:ids.length+' học sinh'));
}
export function addTask(c,id,kind,note=''){
 const p=c.students.find(p=>p.id===id);if(!p)throw Error('Không tìm thấy học sinh.');
 if(!['review','write'].includes(kind))throw Error('Nhiệm vụ không hợp lệ.');
 if(c.tasks.some(t=>t.studentId===id&&t.kind===kind&&!t.done))throw Error('Học sinh đã có nhiệm vụ này chưa hoàn thành.');
 checkpoint(c);c.tasks.push({id:newId(),studentId:id,kind,note:short(note),round:c.round,done:false});
 audit(c,'review',p.name+' · '+(kind==='write'?'Viết lại nội dung trên bảng':'Ôn lại giờ ra chơi'));
}
export function markTask(c,id,remove=false){
 const t=c.tasks.find(t=>t.id===id);if(!t)throw Error('Không tìm thấy nhiệm vụ.');
 checkpoint(c);if(remove)c.tasks=c.tasks.filter(x=>x.id!==id);else t.done=!t.done;
}
export function undo(c){
 const past=c.history.pop();if(!past)throw Error('Chưa có thao tác để hoàn tác.');
 const history=c.history;Object.assign(c,past,{history});
}
export function validate(data){
 if(data?.version!==7||!Array.isArray(data.classes)||!data.classes.length||data.classes.length>50)throw Error('Bản sao V7 không hợp lệ.');
 if(new Set(data.classes.map(c=>c.id)).size!==data.classes.length)throw Error('Trùng mã lớp.');
 for(const c of data.classes){
  if(typeof c.id!=='string'||typeof c.name!=='string'||!Array.isArray(c.students)||c.students.length>100||!Array.isArray(c.slots)||c.slots.length>150||!Array.isArray(c.assignments)||!Array.isArray(c.tasks)||!Array.isArray(c.log)||!Array.isArray(c.history)||!Array.isArray(c.selected)||!['names','tasks','review'].includes(c.phase)||!['single','twins'].includes(c.mode))throw Error('Dữ liệu lớp V7 không hợp lệ.');
  if(new Set(c.students.map(p=>p.id)).size!==c.students.length||new Set(c.slots.map(p=>p.id)).size!==c.slots.length)throw Error('Trùng mã học sinh hoặc ô quay.');
  if(c.students.some(p=>typeof p.id!=='string'||typeof p.name!=='string'||!Number.isInteger(p.weight)||p.weight<1||p.weight>8))throw Error('Danh sách học sinh không hợp lệ.');
  c.slots=c.slots.map(s=>normalizeSlot(s.label,s.id,s.enabled,s.color));
  if(c.assignments.some(a=>!c.students.some(p=>p.id===a.studentId)||a.slot&&typeof a.slot.label!=='string'||a.outcome&&!['safe','keep'].includes(a.outcome)))throw Error('Lượt chơi không hợp lệ.');
  if(c.phase==='names'&&(c.assignments.length||c.selected.length)||c.phase!=='names'&&(!c.assignments.length||c.assignments.length!==c.selected.length)||c.phase==='review'&&c.assignments.some(a=>!a.slot))throw Error('Bước quay không hợp lệ.');
  c.history=c.history.slice(-12);c.log=c.log.slice(-180);
  c.normalCompleted=safeInt(c.normalCompleted,0,3,0);c.bonusDue=c.normalCompleted===3;
 }
 if(!data.classes.some(c=>c.id===data.selectedClassId))data.selectedClassId=data.classes[0].id;
 return data;
}
