// Run with node tests/daily-table-qa.mjs. Synthetic measurements only.
// Expose the private parsers in an isolated test context without changing the public API.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const source=readFileSync(new URL('../portable/daily-table.js',import.meta.url),'utf8');
const sandbox={window:{},TextDecoder};
vm.runInNewContext(source.replace('return {create};','return {supports,workbook,overview,pairing};'),sandbox);
const {supports,workbook,overview,pairing}=sandbox.window.DailyTable;
const load=async (data,name='runs.csv')=>(await workbook(Buffer.from(data),name))[0].read();
const unwrap=value=>JSON.parse(JSON.stringify(value));

assert(supports({kind:'raw',name:'demo.XLSX'}));
assert(!supports({kind:'image',name:'demo.csv'}));
assert(!supports({kind:'raw',name:'demo.html'}));
assert.deepEqual(unwrap(await load('\uFEFFHz,Note\r\n15,"two, ""quoted""\nlines"\r\n20,=1+2\r\n')),
  [['Hz','Note'],['15','two, "quoted"\nlines'],['20','=1+2']]);
assert.deepEqual(unwrap(await load('Hz\tV\n200\t0\n','demo.tsv')),[['Hz','V'],['200','0']]);
await assert.rejects(load('a,"broken'));
await assert.rejects(load('x,'.repeat(512)+'x'));
await assert.rejects(load('x'.repeat(65537)));

const sheets=[{name:'65 dB'},{name:'75 dB'}];
const rows=[
  ['Level (dB SPL)','Run 1','Run 2','Run 3','Count','Mean at 1 kHz','Mean THD (%)'],
  ['65','','118','116','2','65.10','0.123'],
  ['75','113','111','119','3','75.01','0.092']
];
const summary=overview(rows,sheets);
assert.equal(summary.entries[0].sheet,sheets[0]);
assert.deepEqual(unwrap(summary.entries[0].ids),['','118','116']);
assert.deepEqual(unwrap(summary.entries[1].ids),['113','111','119']);
assert.equal(overview(rows,[sheets[0]]),undefined);
assert.equal(overview(rows,[...sheets,sheets[1]]),undefined);

const pairs=[
  ['Frequency','Response (dB SPL)','','','THD (%)','',''],
  ['Hz','Missing','Run 2 M118','Run 3 M116','Missing','Run 2 M118','Run 3 M116'],
  ['100','','64.84','65.1','','0','0.05'],
  ['150','','64.72','64.8','','','0.04']
];
const result=pairing(pairs);
assert.deepEqual(unwrap(result.runs),[{id:'118',run:2,fr:2,thd:5},{id:'116',run:3,fr:3,thd:6}]);
assert.equal(result.data[0][5],'0');
assert.equal(result.data[1][5],'');
for(const [row,col,replacement] of [[1,5,'M116'],[1,2,''],[0,4,'THD (dB)'],[3,0,'95']]){
  const edited=structuredClone(pairs);
  edited[row][col]=replacement;
  assert.equal(pairing(edited),undefined);
}
console.log('PASS daily attachment formats, missing runs, explicit pairing, units and frequency order.');
