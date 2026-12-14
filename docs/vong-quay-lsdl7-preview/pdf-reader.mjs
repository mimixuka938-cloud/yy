export function textRows(items) {
  const rows = [];
  for (const item of items) {
    if (!('str' in item) || !item.str.trim()) continue;
    const y = item.transform[5], x = item.transform[4];
    let row = rows.find(function(r) { return Math.abs(r.y-y)<2.4; });
    if (!row) { row={y,items:[]}; rows.push(row); }
    row.items.push({text:item.str,x,width:item.width || 0,height:item.height || 11});
  }
  return rows.sort(function(a,b){return b.y-a.y;}).map(function(row) {
    const cells=row.items.sort(function(a,b){return a.x-b.x;});
    let text='', previous=null;
    for(const cell of cells) {
      if(previous) {
        const gap=cell.x-(previous.x+previous.width);
        if(gap>20) text+='\t';
        else if(gap>1.1 && !/\s$/.test(text) && !/^\s/.test(cell.text)) text+=' ';
      }
      text+=cell.text; previous=cell;
    }
    return text.replace(/\u00a0/g,' ').normalize('NFC').trim();
  }).filter(Boolean);
}

export async function readPdf(fileOrBuffer, onProgress=function(){}) {
  const pdfjs=await import('./vendor/pdf.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc=new URL('./vendor/pdf.worker.mjs',import.meta.url).href;
  const buffer=fileOrBuffer instanceof ArrayBuffer ? fileOrBuffer : await fileOrBuffer.arrayBuffer();
  const task=pdfjs.getDocument({data:new Uint8Array(buffer),isEvalSupported:false,useSystemFonts:true});
  let pdf;
  try {
    pdf=await task.promise;
    if(pdf.numPages>120) throw new Error('Tài liệu có hơn 120 trang. Hãy tách riêng phần đề cương cần dùng.');
    const pages=[];
    for(let number=1;number<=pdf.numPages;number++) {
      onProgress(number,pdf.numPages);
      const page=await pdf.getPage(number);
      const content=await page.getTextContent();
      const lines=textRows(content.items);
      pages.push({number,lines,text:lines.join('\n')});
      page.cleanup();
    }
    if(pages.reduce(function(n,p){return n+p.text.length;},0)<80)
      throw new Error('PDF này có vẻ là ảnh quét. Hiện tại hãy dùng PDF có thể chọn chữ hoặc dán nội dung đề cương vào ô văn bản.');
    return pages;
  } finally {
    if(pdf) await pdf.destroy(); else await task.destroy();
  }
}
