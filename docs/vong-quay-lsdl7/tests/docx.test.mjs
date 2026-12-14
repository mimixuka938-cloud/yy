import test from 'node:test';
import assert from 'node:assert/strict';
import {deflateRawSync} from 'node:zlib';
import {createRequire} from 'node:module';
import {readDocx,extractDocxXml} from '../docx-reader.mjs';

// XML parsing is a test-only dependency. Production uses the browser DOMParser.
// The installed XML parser is adapted to the small standard DOM surface used
// by the reader; no XML parser or document fixture is bundled in the website.
const xml2js=createRequire(import.meta.url)('xml-js').xml2js;
class TestDOMParser {
  parseFromString(xml) {
    const tree=xml2js(xml,{compact:false});
    const wrap=ast=>({nodeType:ast.type==='element'?1:3,nodeName:ast.name||'#text',localName:ast.name?.split(':').at(-1),
      childNodes:(ast.elements||[]).map(wrap),_text:ast.text||ast.cdata||'',
      get textContent(){return this._text+this.childNodes.map(n=>n.textContent).join('');},
      getAttribute(name){return ast.attributes?.[name]||'';},
      getAttributeNS(_ns,name){return ast.attributes?.['w:'+name]||'';}});
    const roots=(tree.elements||[]).filter(x=>x.type==='element').map(wrap);
    const all=node=>[node,...node.childNodes.flatMap(all)];
    return {documentElement:roots[0],getElementsByTagName:name=>roots.flatMap(all).filter(n=>n.nodeName===name),
      getElementsByTagNameNS:(_ns,name)=>roots.flatMap(all).filter(n=>n.localName===name)};
  }
}
const word=body=>'<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math"><w:body>'+body+'</w:body></w:document>';
const p=text=>'<w:p><w:r><w:t xml:space="preserve">'+text+'</w:t></w:r></w:p>';
const docxOptions={DOMParser:TestDOMParser};
const xmlTest={skip:!xml2js?'Install xml-js for test-only XML parsing':false};

function crc32(bytes) {
  let crc=0xffffffff;
  for(const byte of bytes){crc^=byte;for(let i=0;i<8;i++)crc=crc&1?0xedb88320^(crc>>>1):crc>>>1;}
  return (crc^0xffffffff)>>>0;
}
function zipFiles(files,{method=8,flags=0}={}) {
  let offset=0;const locals=[],centrals=[];
  for(const [filename,text] of Object.entries(files)) {
    const name=Buffer.from(filename),raw=Buffer.from(text),data=method===8?deflateRawSync(raw):raw,crc=crc32(raw);
    const head=Buffer.alloc(30);head.writeUInt32LE(0x04034b50);head.writeUInt16LE(20,4);head.writeUInt16LE(flags,6);head.writeUInt16LE(method,8);
    head.writeUInt32LE(crc,14);head.writeUInt32LE(data.length,18);head.writeUInt32LE(raw.length,22);head.writeUInt16LE(name.length,26);
    locals.push(head,name,data);
    const central=Buffer.alloc(46);central.writeUInt32LE(0x02014b50);central.writeUInt16LE(20,4);central.writeUInt16LE(20,6);central.writeUInt16LE(flags,8);central.writeUInt16LE(method,10);
    central.writeUInt32LE(crc,16);central.writeUInt32LE(data.length,20);central.writeUInt32LE(raw.length,24);central.writeUInt16LE(name.length,28);central.writeUInt32LE(offset,42);
    centrals.push(central,name);offset+=head.length+name.length+data.length;
  }
  const central=Buffer.concat(centrals),end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50);end.writeUInt16LE(Object.keys(files).length,8);end.writeUInt16LE(Object.keys(files).length,10);end.writeUInt32LE(central.length,12);end.writeUInt32LE(offset,16);
  return Buffer.concat([...locals,central,end]);
}
const documentFiles=xml=>({'[Content_Types].xml':'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>','word/document.xml':xml});

test('compressed DOCX retains Vietnamese paragraphs, tabs between table cells and explicit page breaks',xmlTest,async()=>{
  const xml=word(p('LỊCH SỬ')+p('Câu 1. Nhà Trần &amp; nhà Lý')+'<w:tbl><w:tr><w:tc>'+p('A. Thăng Long')+'</w:tc><w:tc>'+p('B. Huế')+'</w:tc></w:tr></w:tbl>'
    +'<w:p><w:r><w:br w:type="page"/><w:t>ĐỊA LÍ</w:t></w:r></w:p>'+p('Câu 2. Dân số châu Á'));
  const file=new File([zipFiles(documentFiles(xml))],'de-cuong-thu.docx');
  const result=await readDocx(file,docxOptions);
  assert.equal(result.filename,'de-cuong-thu.docx');assert.equal(result.pages.length,2);
  assert.equal(result.pages[0].number,1);assert.equal(result.pages[1].page,2);
  assert.match(result.pages[0].text,/Câu 1\. Nhà Trần & nhà Lý\nA\. Thăng Long\tB\. Huế/);
  assert.match(result.pages[1].text,/ĐỊA LÍ\nCâu 2\. Dân số châu Á/);
  assert.equal(result.stats.tables,1);assert.equal(result.stats.pageBreaks,1);
  assert.match(result.warnings[0],/không giữ chính xác/);
});

test('images and equations keep their places and are never claimed to be OCR text',xmlTest,async()=>{
  const xml=word('<w:p><w:r><w:t>Câu 1. Quan sát </w:t><w:drawing><w:t>Chữ trong hình không phải văn bản</w:t></w:drawing><w:t> rồi tính </w:t><m:oMath><m:r><m:t>x2</m:t></m:r></m:oMath></w:r></w:p>');
  const result=await readDocx(zipFiles(documentFiles(xml)),docxOptions);
  assert.match(result.text,/Câu 1\. Quan sát \[Hình ảnh\] rồi tính \[Công thức\]/);
  assert.doesNotMatch(result.text,/Chữ trong hình|x2/);
  assert.equal(result.stats.images,1);assert.equal(result.stats.equations,1);
  assert.ok(result.warnings.some(w=>w.includes('chưa đọc chữ trong ảnh')));
});

test('stored DOCX and supported Word automatic numbering preserve original source numbers',xmlTest,async()=>{
  const list=text=>'<w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="7"/></w:numPr></w:pPr><w:r><w:t>'+text+'</w:t></w:r></w:p>';
  const files=documentFiles(word(list('Nêu đặc điểm')+list('Trình bày ý nghĩa')));
  files['word/numbering.xml']='<w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:abstractNum w:abstractNumId="2"><w:lvl w:ilvl="0"><w:start w:val="5"/><w:numFmt w:val="decimal"/><w:lvlText w:val="Câu %1."/></w:lvl></w:abstractNum><w:num w:numId="7"><w:abstractNumId w:val="2"/></w:num></w:numbering>';
  const result=await readDocx(zipFiles(files,{method:0}),docxOptions);
  assert.equal(result.text,'Câu 5. Nêu đặc điểm\nCâu 6. Trình bày ý nghĩa');
  assert.equal(result.stats.numberedParagraphs,2);
});

test('deleted tracked text and alternate fallback cannot duplicate question numbers',xmlTest,()=>{
  const xml=word('<w:p><w:del><w:r><w:t>Câu 99. Đã xóa</w:t></w:r></w:del><w:ins><w:r><w:t>Câu 1. Đã giữ</w:t></w:r></w:ins></w:p>'
    +'<w:p><mc:AlternateContent xmlns:mc="urn:mc"><mc:Choice>'+p('Một phiên bản')+'</mc:Choice><mc:Fallback>'+p('Bản lặp không lấy')+'</mc:Fallback></mc:AlternateContent></w:p>');
  const result=extractDocxXml(xml,docxOptions);
  assert.match(result.text,/Câu 1\. Đã giữ/);assert.doesNotMatch(result.text,/Câu 99|Bản lặp/);
});

test('password flags, ZIP paths, non-DOCX archives and truncated central records are rejected',async()=>{
  const files=documentFiles(word(p('Câu 1. Thử')));
  await assert.rejects(readDocx(zipFiles(files,{flags:1}),docxOptions),/mã hóa|mật khẩu/);
  await assert.rejects(readDocx(zipFiles({...files,'../outside.xml':'<x/>'}),docxOptions),/đường dẫn/);
  await assert.rejects(readDocx(zipFiles({'plain.txt':'not a docx'}),docxOptions),/không phải tài liệu Word/);
  await assert.rejects(readDocx(zipFiles(files).subarray(0,-6),docxOptions),/mục lục/);
});

test('input and declared expanded-XML limits reject a document before decompression',async()=>{
  await assert.rejects(readDocx({size:20*1024*1024+1,arrayBuffer(){throw Error('must not read');}}),/20 MB/);
  const zip=zipFiles(documentFiles(word(p('Câu 1. Thử'))));
  const end=zip.length-22,central=zip.readUInt32LE(end+16);
  zip.writeUInt32LE(26*1024*1024,central+24);
  await assert.rejects(readDocx(zip,docxOptions),/25 MB/);
});

test('CRC mismatch and local-header name mismatch cannot silently supply altered text',async()=>{
  const zip=zipFiles(documentFiles(word(p('Câu 1. Thử'))),{method:0});
  const end=zip.length-22,central=zip.readUInt32LE(end+16),next=central+46+zip.readUInt16LE(central+28);
  const bad=Buffer.from(zip);bad.writeUInt32LE(0,next+16);
  await assert.rejects(readDocx(bad,docxOptions),/toàn vẹn/);
  const local=zip.readUInt32LE(next+42);zip[local+30]^=1;
  await assert.rejects(readDocx(zip,docxOptions),/không khớp/);
});

test('external XML declarations are rejected before the XML parser can run',()=>{
  class UnusedParser {constructor(){throw Error('must not run');}}
  assert.throws(()=>extractDocxXml('<!DOCTYPE w:document [<!ENTITY x SYSTEM "https://example.test/secret">]>'+word(p('&x;')),{DOMParser:UnusedParser}),/thực thể XML/);
});
