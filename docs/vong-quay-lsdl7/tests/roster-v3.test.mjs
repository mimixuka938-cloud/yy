import test from 'node:test';
import assert from 'node:assert/strict';
import {parseRoster} from '../core.mjs';

test('two name columns without headers preserve 40 complete students in order',()=>{
  const source=Array.from({length:40},(_,i)=>`${i+1}\tNguyễn Thị Minh\t${i%2?'Anh':'Gia Hân'}`).join('\n');
  const result=parseRoster(source);
  assert.equal(result.names.length,40);
  assert.deepEqual(result.selectedColumn,[1,2]);
  assert.equal(result.names[0],'Nguyễn Thị Minh Gia Hân');
  assert.equal(result.names[39],'Nguyễn Thị Minh Anh');
  assert.equal(result.hasBlockingIssues,false);
  assert.equal(result.duplicates.length,2);
});
test('split headers recognize both đệm and lót without keeping header as a name',()=>{
  for(const header of ['Họ và tên đệm','Họ và tên lót']){
    const result=parseRoster(`${header}\tTên\nTrần Hoàng\tGia Hân\nLê Văn\tKhôi`);
    assert.deepEqual(result.names,['Trần Hoàng Gia Hân','Lê Văn Khôi']);
    assert.equal(result.rows[0].family,'Trần Hoàng');
    assert.equal(result.rows[0].given,'Gia Hân');
  }
});
test('missing cells remain attached to source rows, never slide across a blank',()=>{
  const result=parseRoster('Họ và tên đệm\tTên\nNguyễn Thị\tAn\n\t\nTrần Văn\t\n\tKhôi');
  assert.deepEqual(result.names,['Nguyễn Thị An','Trần Văn','Khôi']);
  assert.deepEqual(result.rows.map(row=>row.sourceRow),[2,4,5]);
  assert.equal(result.hasBlockingIssues,true);
  assert.equal(result.rows[1].incomplete,true);
  assert.equal(result.rows[2].incomplete,true);
});
test('explicit single column overrides inferred join and complete-name headers remain single',()=>{
  assert.deepEqual(parseRoster('Trần Hoàng\tGia Hân',{column:1}).names,['Gia Hân']);
  const result=parseRoster('STT\tHọ và tên\tLớp\n1\tTrần Hoàng Gia Hân\t7A');
  assert.deepEqual(result.names,['Trần Hoàng Gia Hân']);
});
test('duplicates and Unicode stay intact while overlong names cannot be saved silently',()=>{
  const result=parseRoster('Nguyễn Thị\tAn\nNguyễn Thị\tAn');
  assert.equal(result.names.length,2);
  assert.deepEqual(result.duplicates[0].indices,[0,1]);
  assert.equal(parseRoster('Nguyễn '+ 'An '.repeat(90)).hasBlockingIssues,true);
});
