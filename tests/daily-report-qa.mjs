// Synthetic data only. No application session or uploaded files are needed.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const source=readFileSync(new URL('../portable/daily-report.js',import.meta.url),'utf8');
const scope={window:{},crypto,TextEncoder,Blob};
vm.runInNewContext(source.replace('return {create};','return {supports,isTable,renderer,relay,validExport,normalize};'),scope);
const {supports,isTable,renderer,relay,validExport,normalize}=scope.window.DailyReport;
assert(!isTable({kind:'raw',name:'Example report.html'}));
assert(isTable({kind:'raw',name:'Example_交互表格与曲线.html'}));
assert(isTable({kind:'raw',name:'Interactive Table.HTM'}));
assert(!isTable({kind:'raw',name:'Interactive Table.xlsx'}));
for(const name of ['Test.HTML','Test.htm','Report.v1.HtMl'])assert(supports({kind:'raw',name}));
for(const name of ['Test.html.csv','Test.xlsx','Test.html.zip','Test.jpg','Test.mp4','Test.pdf']){
  assert(!supports({kind:'raw',name}));
}
assert(!supports({kind:'video',name:'Test.html'}));
assert.equal(await renderer([]),'');
assert.equal(await renderer(['window.unreviewed=true']),'');
assert.equal(await renderer(['','','']),'');
assert.equal(await renderer(['function download(file,data){}']),'');
assert.equal(await renderer(['x'.repeat(150001)]),'');
assert.equal(normalize('<span>2000-01-01　 / 　Test</span>'),'<span>#byline</span>');
assert.notEqual(normalize('<span>2000-01-01　 / 　<em>Test</em></span>'),'<span>#byline</span>');
const btn="function download(file,data){throw Error('unrouted')}";
let sent;
const ctx={parent:{postMessage:x=>sent=x},Blob};
vm.runInNewContext(relay(btn,'linear','unit')+";download('CRY7574_test.csv',new Blob(['Example'],{type:'text/csv'}))",ctx);
assert.equal(sent.token,'unit');
assert.equal(sent.type,'report-export');
assert(validExport(sent));
for(const file of ['Test.csv','CRY7574_/tmp/f.csv','CRY7574_a.html','CRY7574_a.csv.exe','CRY7574_a.png']){
  assert(!validExport({...sent,file}));
}
assert(!validExport({...sent,blob:new Blob([],{type:'text/csv'})}));
assert(!validExport({...sent,blob:new Blob(['body'],{type:'text/html'})}));
const fn="const saveBlob=(data,name,type='text/html;charset=utf-8')=>{throw Error('unrouted')};";
vm.runInNewContext(relay(fn,'daily','example')+"saveBlob('csv','CRY7574_example.csv','text/csv;charset=utf-8')",ctx);
assert.equal(sent.token,'example');
assert(validExport(sent));
assert.equal(await sent.blob.text(),'csv');
console.log('PASS daily HTML classification, renderer checks and scoped CSV/PNG export validation.');
