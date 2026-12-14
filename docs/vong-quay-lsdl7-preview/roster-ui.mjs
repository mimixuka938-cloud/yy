/** Clipboard table extraction and conservative reconciliation. No remote services. */
export function clipboardTableText(html,Parser=globalThis.DOMParser){
 if(!html||!Parser)return null;
 const doc=new Parser().parseFromString(html,'text/html');
 const table=doc.querySelector('table');if(!table)return null;
 const rows=[...table.querySelectorAll('tr')].filter(row=>row.closest('table')===table).map(row=>[...row.children].filter(cell=>/^(TD|TH)$/.test(cell.tagName)).map(cell=>String(cell.textContent||'').normalize('NFC').replace(/[\t\r\n]+/g,' ').replace(/\s+/gu,' ').trim()));
 return rows.length?rows.map(row=>row.join('\t')).join('\n'):null;
}
export function rosterKey(name){return String(name||'').normalize('NFC').replace(/\s+/gu,' ').trim().toLocaleLowerCase('vi');}
export function matchRoster(names,students,{sourceIds=null,overrides={}}={}){
 const nextCounts=new Map(),oldGroups=new Map();
 names.forEach(name=>nextCounts.set(rosterKey(name),(nextCounts.get(rosterKey(name))||0)+1));
 students.forEach(student=>{const key=rosterKey(student.name);if(!oldGroups.has(key))oldGroups.set(key,[]);oldGroups.get(key).push(student);});
 const rows=names.map((name,index)=>{
  const key=rosterKey(name),matches=oldGroups.get(key)||[];
  const explicit=Object.prototype.hasOwnProperty.call(overrides,index);
  const id=explicit?overrides[index]:sourceIds?.[index]||(matches.length===1&&nextCounts.get(key)===1?matches[0].id:'');
  const student=students.find(s=>s.id===id);
  return {index,name,id:student?.id||'',isNew:!student,ambiguous:!explicit&&!sourceIds?.[index]&&matches.length>0&&(matches.length>1||nextCounts.get(key)>1),renamed:!!student&&student.name!==name};
 });
 const used=new Map();rows.forEach(row=>{if(row.id)used.set(row.id,(used.get(row.id)||0)+1);});
 rows.forEach(row=>row.conflict=!!row.id&&used.get(row.id)>1);
 const removed=students.filter(s=>!used.has(s.id)&&!s.archived);
 return {rows,removed,added:rows.filter(row=>row.isNew),kept:rows.filter(row=>!row.isNew),hasConflicts:rows.some(row=>row.conflict||row.ambiguous)};
}
