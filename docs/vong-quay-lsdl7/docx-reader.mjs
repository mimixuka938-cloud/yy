/** Read the text inside a DOCX locally. No uploads, external XML, macros or OCR. */
const INPUT_LIMIT = 20 * 1024 * 1024;
const XML_LIMIT = 25 * 1024 * 1024;
const WORD_NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const strictWordNS = 'http://purl.oclc.org/ooxml/wordprocessingml/main';
const fail = message => { throw new Error(message); };
const crcTable = Array.from({length:256}, (_, n) => {
  for (let bit=0;bit<8;bit++) n=n&1?0xedb88320^(n>>>1):n>>>1;
  return n>>>0;
});
function crc32(bytes) {
  let crc=0xffffffff;
  for(const byte of bytes) crc=crcTable[(crc^byte)&255]^(crc>>>8);
  return (crc^0xffffffff)>>>0;
}
const local = node => node?.localName || String(node?.nodeName || '').split(':').at(-1);
const elements = node => Array.from(node?.childNodes || []).filter(item => item.nodeType===1);
const direct = (node, name) => elements(node).find(child => local(child)===name);
const val = (node, name='val') => node?.getAttributeNS?.(WORD_NS,name)
  || node?.getAttributeNS?.(strictWordNS,name) || node?.getAttribute?.('w:'+name) || node?.getAttribute?.(name) || '';

function readDirectory(bytes) {
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  const range=(offset,length)=>Number.isInteger(offset)&&Number.isInteger(length)&&offset>=0&&length>=0&&offset+length<=bytes.length;
  const u16=offset=>view.getUint16(offset,true),u32=offset=>view.getUint32(offset,true);
  if(bytes.length<22||u32(0)!==0x04034b50) fail('Tệp này không phải DOCX hợp lệ. Tệp .doc cũ cần lưu lại thành .docx.');
  let end=-1;
  for(let at=bytes.length-22;at>=Math.max(0,bytes.length-65557);at--) {
    if(u32(at)===0x06054b50&&at+22+u16(at+20)===bytes.length){end=at;break;}
  }
  if(end<0) fail('Không tìm được mục lục DOCX. Tệp có thể bị thiếu hoặc hỏng.');
  const count=u16(end+10),size=u32(end+12),offset=u32(end+16);
  if(u16(end+4)||u16(end+6)||u16(end+8)!==count) fail('Chưa hỗ trợ DOCX chia thành nhiều tệp ZIP.');
  if(count===65535||size===0xffffffff||offset===0xffffffff) fail('Chưa hỗ trợ DOCX dạng ZIP64. Hãy lưu một bản nhỏ hơn.');
  if(!count||count>2000||!range(offset,size)||offset+size>end) fail('Mục lục DOCX không hợp lệ hoặc có quá nhiều thành phần.');
  const entries=new Map(),decoder=new TextDecoder('utf-8');
  let at=offset,totalXml=0;
  for(let n=0;n<count;n++) {
    if(!range(at,46)||u32(at)!==0x02014b50) fail('Mục lục DOCX bị hỏng.');
    const flags=u16(at+8),method=u16(at+10),crc=u32(at+16),compressed=u32(at+20),uncompressed=u32(at+24);
    const nameLength=u16(at+28),extra=u16(at+30),comment=u16(at+32),disk=u16(at+34),localOffset=u32(at+42);
    const next=at+46+nameLength+extra+comment;
    if(!nameLength||!range(at+46,nameLength+extra+comment)||next>offset+size) fail('Tên thành phần trong DOCX không hợp lệ.');
    const name=decoder.decode(bytes.subarray(at+46,at+46+nameLength));
    if(name.includes('\0')||name.startsWith('/')||name.includes('\\')||name.split('/').includes('..')) fail('DOCX có đường dẫn thành phần không hợp lệ.');
    if(flags&1||flags&64) fail('DOCX có mã hóa hoặc mật khẩu. Hãy lưu một bản DOCX không đặt mật khẩu.');
    if(disk||compressed===0xffffffff||uncompressed===0xffffffff||localOffset===0xffffffff) fail('Chưa hỗ trợ DOCX nhiều phần hoặc ZIP64.');
    if(entries.has(name)) fail('DOCX có thành phần trùng tên nên không thể nhận diện chắc chắn.');
    if(/\.xml$/i.test(name)) {
      totalXml+=uncompressed;
      if(totalXml>XML_LIMIT) fail('Nội dung XML của DOCX vượt 25 MB. Hãy tách phần đề cương cần dùng.');
    }
    entries.set(name,{name,flags,method,crc,compressed,uncompressed,localOffset});
    at=next;
  }
  if(at!==offset+size) fail('Kích thước mục lục DOCX không khớp với nội dung.');
  if(!entries.has('[Content_Types].xml')||!entries.has('word/document.xml')) fail('Tệp ZIP này không phải tài liệu Word DOCX.');
  return {entries,centralOffset:offset,view,range};
}

async function inflateEntry(bytes,zip,entry) {
  if(!entry) return '';
  const {view,range,centralOffset}=zip;
  const at=entry.localOffset,u16=n=>view.getUint16(n,true),u32=n=>view.getUint32(n,true);
  if(!range(at,30)||u32(at)!==0x04034b50) fail('Phần văn bản DOCX bị hỏng.');
  const flags=u16(at+6),method=u16(at+8),nameLength=u16(at+26),extraLength=u16(at+28);
  const start=at+30+nameLength+extraLength;
  if(flags!==entry.flags||method!==entry.method||!range(at+30,nameLength+extraLength)
    ||!range(start,entry.compressed)||start+entry.compressed>centralOffset) fail('Dữ liệu nén DOCX không khớp với mục lục.');
  const name=new TextDecoder().decode(bytes.subarray(at+30,at+30+nameLength));
  if(name!==entry.name) fail('Tên phần văn bản DOCX không khớp.');
  if(entry.uncompressed>XML_LIMIT) fail('Phần văn bản DOCX vượt 25 MB.');
  const compressed=bytes.subarray(start,start+entry.compressed);
  let result;
  if(method===0) result=compressed;
  else if(method===8) {
    let decompressor;
    try {decompressor=new DecompressionStream('deflate-raw');}
    catch {fail('Trình duyệt này chưa hỗ trợ đọc DOCX nén. Hãy dùng Chrome/Edge mới hoặc dán văn bản.');}
    const reader=new Blob([compressed]).stream().pipeThrough(decompressor).getReader();
    const chunks=[];let total=0;
    try {
      while(true) {
        const {done,value}=await reader.read();if(done)break;
        total+=value.byteLength;
        if(total>XML_LIMIT||total>entry.uncompressed) {
          await reader.cancel().catch(()=>{});
          fail('Kích thước giải nén DOCX vượt giới hạn hoặc không khớp.');
        }
        chunks.push(value);
      }
    } catch(error) {
      if(/DOCX/.test(error.message))throw error;
      fail('Không giải nén được phần văn bản DOCX. Tệp có thể bị hỏng.');
    } finally {reader.releaseLock();}
    result=new Uint8Array(total);let cursor=0;
    for(const chunk of chunks){result.set(chunk,cursor);cursor+=chunk.byteLength;}
  } else fail('DOCX dùng phương pháp nén chưa được hỗ trợ. Hãy lưu lại bằng Word hoặc xuất PDF có văn bản.');
  if(result.byteLength!==entry.uncompressed||crc32(result)!==entry.crc) fail('Văn bản DOCX không vượt qua kiểm tra toàn vẹn. Hãy tải lại tệp gốc.');
  try {
    const encoding=result[0]===255&&result[1]===254?'utf-16le':result[0]===254&&result[1]===255?'utf-16be':'utf-8';
    return new TextDecoder(encoding,{fatal:true}).decode(result);
  } catch {fail('Mã hóa văn bản DOCX không hợp lệ. Hãy lưu lại tệp dưới dạng DOCX mới.');}
}

function parseXml(text,Parser) {
  if(!Parser)fail('Trình duyệt chưa hỗ trợ bộ đọc XML của DOCX.');
  if(/<!DOCTYPE|<!ENTITY/i.test(text))fail('DOCX có khai báo thực thể XML không được hỗ trợ.');
  let doc;
  try {doc=new Parser().parseFromString(text,'application/xml');}
  catch {fail('XML bên trong DOCX không hợp lệ.');}
  if(!doc?.documentElement||local(doc.documentElement)==='parsererror'
    ||doc.getElementsByTagName?.('parsererror')?.length||doc.getElementsByTagNameNS?.('*','parsererror')?.length) fail('XML bên trong DOCX không hợp lệ.');
  return doc;
}

function numberingInfo(xml,Parser) {
  if(!xml)return new Map();
  const root=parseXml(xml,Parser).documentElement,abstracts=new Map(),numbers=new Map();
  const startValue=node=>{const raw=val(node),number=Number(raw);return raw!==''&&Number.isInteger(number)&&number>=0?number:1;};
  const level=node=>({start:startValue(direct(node,'start')),format:val(direct(node,'numFmt'))||'decimal',text:val(direct(node,'lvlText'))||'%1.'});
  for(const node of elements(root).filter(n=>local(n)==='abstractNum')) {
    const levels=new Map();
    for(const child of elements(node).filter(n=>local(n)==='lvl'))levels.set(Number(val(child,'ilvl'))||0,level(child));
    abstracts.set(val(node,'abstractNumId'),levels);
  }
  for(const node of elements(root).filter(n=>local(n)==='num')) {
    const source=abstracts.get(val(direct(node,'abstractNumId'))),levels=new Map([...source||[]].map(([key,value])=>[key,{...value}]));
    for(const override of elements(node).filter(n=>local(n)==='lvlOverride')) {
      const index=Number(val(override,'ilvl'))||0,custom=direct(override,'lvl'),start=direct(override,'startOverride');
      if(custom)levels.set(index,level(custom));
      if(start&&levels.has(index))levels.get(index).start=startValue(start);
    }
    numbers.set(val(node,'numId'),levels);
  }
  return numbers;
}

function numberText(number,format) {
  if(format==='lowerLetter'||format==='upperLetter') {
    let value='',n=number;
    while(n>0){n--;value=String.fromCharCode(65+n%26)+value;n=Math.floor(n/26);}
    return format==='lowerLetter'?value.toLowerCase():value;
  }
  if(format==='lowerRoman'||format==='upperRoman') {
    let value='',n=Math.min(3999,Math.max(0,number));
    for(const [amount,glyph] of [[1000,'M'],[900,'CM'],[500,'D'],[400,'CD'],[100,'C'],[90,'XC'],[50,'L'],[40,'XL'],[10,'X'],[9,'IX'],[5,'V'],[4,'IV'],[1,'I']])while(n>=amount){value+=glyph;n-=amount;}
    return format==='lowerRoman'?value.toLowerCase():value;
  }
  if(format==='decimalZero')return String(number).padStart(2,'0');
  return String(number);
}

/** Exported for deterministic text-extraction tests; browser DOMParser is default. */
export function extractDocxXml(xml,{numberingXml='',DOMParser:Parser=globalThis.DOMParser}={}) {
  const doc=parseXml(xml,Parser),root=doc.documentElement;
  if(local(root)!=='document')fail('DOCX thiếu phần tài liệu chính.');
  const body=direct(root,'body');if(!body)fail('DOCX không có nội dung thân tài liệu.');
  const definitions=numberingInfo(numberingXml,Parser),counts=new Map();
  const stats={images:0,equations:0,tables:0,paragraphs:0,numberedParagraphs:0,unresolvedNumbering:0,pageBreaks:0,notes:0};
  const autoMarker=p=>{
    const numPr=direct(direct(p,'pPr'),'numPr');if(!numPr)return '';
    const id=val(direct(numPr,'numId'));if(!id||id==='0')return '';
    const at=Math.min(8,Math.max(0,Number(val(direct(numPr,'ilvl')))||0)),levels=definitions.get(id),spec=levels?.get(at);
    if(!spec){stats.unresolvedNumbering++;return '';}
    stats.numberedParagraphs++;
    const state=counts.get(id)||[];state[at]=state[at]===undefined?spec.start:state[at]+1;state.length=at+1;counts.set(id,state);
    if(spec.format==='bullet')return '• ';
    if(spec.format==='none')return '';
    return spec.text.replace(/%([1-9])/g,(_,n)=>{const i=Number(n)-1,definition=levels.get(i)||spec;return numberText(state[i]??definition.start,definition.format);})+' ';
  };
  const inline=node=>{
    const name=local(node);
    if(name==='t')return node.textContent||'';
    if(['pPr','rPr','instrText','del','moveFrom'].includes(name))return '';
    if(name==='tab')return '\t';
    if(name==='lastRenderedPageBreak'||name==='br'&&val(node,'type')==='page'){stats.pageBreaks++;return '\f';}
    if(name==='br'||name==='cr')return '\n';
    if(name==='noBreakHyphen')return '‑';
    if(name==='softHyphen')return '\u00ad';
    if(name==='oMath'||name==='oMathPara'){stats.equations++;return '[Công thức]';}
    if(['drawing','pict','object'].includes(name)){stats.images++;return '[Hình ảnh]';}
    if(['footnoteReference','endnoteReference'].includes(name)){stats.notes++;return '[Chú thích]';}
    if(name==='AlternateContent'){const chosen=direct(node,'Choice')||direct(node,'Fallback');return chosen?inline(chosen):'';}
    return elements(node).map(inline).join('');
  };
  const blocks=node=>{
    const name=local(node);
    if(name==='p') {
      stats.paragraphs++;
      const pPr=direct(node,'pPr'),before=direct(pPr,'pageBreakBefore');
      const prefix=before&&!['0','false','off'].includes(val(before))?'\f':'';
      if(prefix)stats.pageBreaks++;
      const section=direct(pPr,'sectPr'),sectionType=val(direct(section,'type'));
      const after=section&&sectionType!=='continuous'&&sectionType!=='nextColumn'?'\f':'';
      if(after)stats.pageBreaks++;
      return prefix+autoMarker(node)+inline(node)+after;
    }
    if(name==='tbl') {
      stats.tables++;
      return elements(node).filter(n=>local(n)==='tr').map(row=>elements(row).filter(n=>local(n)==='tc').map(cell=>elements(cell).map(blocks).filter(Boolean).join('\n')).join('\t')).join('\n');
    }
    if(['sectPr','tblPr','tcPr','trPr'].includes(name))return '';
    return elements(node).map(blocks).filter(Boolean).join('\n');
  };
  const text=blocks(body).replace(/\u00a0/g,' ').replace(/\r\n?/g,'\n').normalize('NFC').trim();
  const pages=text.split(/\f+/).map(t=>t.trim()).filter(Boolean).map((text,index)=>({number:index+1,page:index+1,text}));
  if(pages.length>120)fail('DOCX có hơn 120 phần ngắt trang. Hãy tách phần đề cương cần dùng.');
  const warnings=['DOCX không giữ chính xác bố cục trang/cột như bản in. Hãy kiểm tra số câu và thứ tự trước khi dùng; số trang ở đây dựa trên ngắt trang có trong tệp.'];
  if(stats.images)warnings.push('Có '+stats.images+' hình ảnh hoặc đối tượng nhúng: đã giữ vị trí bằng [Hình ảnh], chưa đọc chữ trong ảnh.');
  if(stats.equations)warnings.push('Có '+stats.equations+' công thức: đã giữ vị trí bằng [Công thức]. Giáo viên đối chiếu bản gốc trước khi chấm.');
  if(stats.notes)warnings.push('Có chú thích cuối trang/cuối tài liệu chưa được ghép vào câu hỏi.');
  if(stats.numberedParagraphs)warnings.push('Đã chuyển '+stats.numberedParagraphs+' mục đánh số tự động sang văn bản; cần đối chiếu lại số câu.');
  if(stats.unresolvedNumbering)warnings.push('Có '+stats.unresolvedNumbering+' mục đánh số tự động chưa đọc được số. Cần điền số câu khi xem trước.');
  if(!text)warnings.push('Không tìm thấy văn bản trong thân tài liệu. DOCX chỉ có ảnh cần nhập văn bản hoặc OCR riêng.');
  return {pages,text,warnings,stats};
}

export async function readDocx(file,{DOMParser:Parser=globalThis.DOMParser}={}) {
  if(Number(file?.size)>INPUT_LIMIT)fail('Tệp DOCX vượt 20 MB. Hãy tách phần đề cương cần dùng.');
  const buffer=file instanceof ArrayBuffer?file:ArrayBuffer.isView(file)?file.buffer.slice(file.byteOffset,file.byteOffset+file.byteLength):await file?.arrayBuffer?.();
  if(!(buffer instanceof ArrayBuffer))fail('Chưa nhận được tệp DOCX.');
  if(buffer.byteLength>INPUT_LIMIT)fail('Tệp DOCX vượt 20 MB. Hãy tách phần đề cương cần dùng.');
  const bytes=new Uint8Array(buffer),zip=readDirectory(bytes);
  const xml=await inflateEntry(bytes,zip,zip.entries.get('word/document.xml'));
  const numberingXml=await inflateEntry(bytes,zip,zip.entries.get('word/numbering.xml'));
  const result=extractDocxXml(xml,{numberingXml,DOMParser:Parser});
  if(zip.entries.has('word/vbaProject.bin'))result.warnings.push('Tệp có thành phần macro; chỉ phần văn bản được đọc, macro không chạy.');
  return {...result,filename:String(file?.name||'Đề cương.docx'),format:'docx'};
}
