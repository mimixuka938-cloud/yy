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
export function qlabel(q){return ({mcq:'TN',short:'NG',tf:'ĐS',essay:'TL'}[q.type]||'C')+' '+q.number;}
export function optionsHtml(values,selected){return values.map(function(x){return '<option value="'+esc(x[0])+'"'+(String(x[0])===String(selected)?' selected':'')+'>'+esc(x[1])+'</option>';}).join('');}
