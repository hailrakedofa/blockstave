'use strict';
const {test}=require('node:test'), A=require('node:assert/strict');
const B=require('../src/core.js');
const plan=(over={})=>B.analyze({...B.demo,...over});
test('the worked example has a one-block hole, two clipped reports and one outside',()=>{
 const p=plan();A.deepEqual([p.covered,p.missing,p.repeated,p.once,p.jobs],[794n,206n,50n,744n,6n]);
 A.deepEqual(p.gaps.map(x=>[x.start,x.end,x.count]),[[20480295n,20480359n,2n],[20480520n,20480520n,1n],[20480810n,20480949n,3n]]);
 A.deepEqual(p.stats,{records:9,complete:7,used:6,outside:1,clipped:2,failed:1,pending:1});
});
test('equal or adjacent endpoints, singleton windows, full and empty manifests',()=>{
 const p=plan({start:'0',end:'0',cap:'1',manifest:''});A.equal(p.jobs,1n);A.equal(B.jobAt(p,0n).end,0n);
 const q=plan({start:'0',end:'3',manifest:'complete 0 1\ncomplete 2 3'});A.deepEqual([q.missing,q.repeated,q.jobs],[0n,0n,0n]);A.equal(q.segments.length,1);A.deepEqual(B.page(q,0n),[]);
 const r=plan({start:'0',end:'4',manifest:'complete 0 2\ncomplete 2 4\ncomplete 2 2'});A.equal(r.repeated,1n);A.equal(r.peak,3);A.equal(r.overlaps[0].start,2n);
});
test('unusual spaces, BOM, hexadecimal, CRLF and ignored comments',()=>{
 const p=plan({start:'0xa',end:'0xF',cap:'0x2',manifest:'\ufeff# note\r\ncomplete\t0xa  0xc\rfailed 0xd 0xe\r\npending 0xf 0xf'});
 A.equal(p.missing,3n);A.deepEqual(B.page(p,0n).map(x=>[x.start,x.end]),[[13n,14n],[15n,15n]]);
});
test('validation does not drop malformed or out-of-bound records',()=>{
 for (const key of ['-1','1.2','1e8','0x','0x00','01','latest','0X1','Infinity',(B.MAX+1n).toString(),'0x'+'f'.repeat(65)])A.throws(()=>B.quantity(key));
 for(const over of [{scope:'=formula'},{scope:'Hello\nthere'},{scope:'a'.repeat(81)},{chain:'0'},{cap:'0'},{start:'12',end:'2'},
 {manifest:'foo 1 2'},{manifest:'complete 1 2 extra'},{manifest:'pending 3 2'},{manifest:'complete 1 2\nbad 1 2'},{manifest:'complete 1 2\n'.repeat(2001)},{manifest:'#'.repeat(B.MAX_TEXT+1)}])A.throws(()=>plan(over));
 A.equal(B.quantity('0xFf'),255n);A.equal(B.quantity(B.MAX.toString()),B.MAX);
});
test('full-width range count may exceed uint256; no range/job enumeration on analysis',()=>{
 const p=plan({start:'0',end:String(B.MAX),cap:'1',manifest:''});A.equal(p.total,1n<<256n);A.equal(p.jobs,p.total);
 A.equal(B.jobAt(p,p.jobs-1n).start,B.MAX);A.equal(B.jobAt(p,p.jobs),null);A.equal(B.jobAt(p,-1n),null);
 A.throws(()=>B.exportPlan(p,'json'),/10,000/);
 const q=plan({start:String(B.MAX-2n),end:String(B.MAX),cap:'2',manifest:'complete '+B.MAX+' '+B.MAX});
 A.deepEqual(B.page(q,0n).map(v=>[v.start,v.end]),[[B.MAX-2n,B.MAX-1n]]);
});
test('range export is deterministic, scoped and non-executing, without precision loss',()=>{
 const p=plan({scope:'ops.filter/one',start:'9007199254740992',end:'9007199254740994',manifest:'',cap:'2'});
 const out=B.exportPlan(p,'json'),j=JSON.parse(out);A.equal(j.chainId,'1');A.equal(j.scope,'ops.filter/one');A.equal(j.jobCount,'2');
 A.equal(j.jobs[1].to,'9007199254740994');A.equal(j.jobs[1].fromBlock,'0x20000000000002');A.equal(out,B.exportPlan(p,'json'));A(!('params' in j));A(!('url' in j));
 const csv=B.exportPlan(p,'csv');A.equal(csv.trimEnd().split('\r\n').length,3);A(csv.includes('"ops.filter/one"'));A.throws(()=>B.exportPlan(p,'xml'));
 const empty=plan({manifest:'complete 0 2147483647'});A.equal(JSON.parse(B.exportPlan(empty,'json')).jobs.length,0);
 A.equal(B.exportPlan(empty,'csv').trimEnd().split('\n').length,1);
});
test('export limit is inclusive at 10,000; repeated block counts are unique',()=>{
 const p=plan({start:'0',end:'9999',cap:'1',manifest:''});A.equal(JSON.parse(B.exportPlan(p,'json')).jobs.length,10000);
 A.throws(()=>B.exportPlan(plan({start:'0',end:'10000',cap:'1',manifest:''}),'csv'));
 const q=plan({start:'2',end:'6',manifest:'complete 2 6\ncomplete 3 5\ncomplete 4 6'});A.deepEqual(q.overlaps,[{start:3n,end:6n,size:4n,peak:3}]);
});
test('percent rounds to one decimal; invalid paging is rejected',()=>{
 A.equal(B.percent(794n,1000n),'79.4%');A.equal(B.percent(1n,3n),'33.3%');A.equal(B.percent(0n,1n),'0%');A.equal(B.percent(1n,100000n),'<0.1%');A.equal(B.percent(99999n,100000n),'>99.9%');
 const p=plan();for(const [start,limit] of [[-1n,1],[1,1],[0n,0],[0n,101]])A.throws(()=>B.page(p,start,limit));
 A.deepEqual(B.page(p,6n),[]);A.equal(B.page(p,4n).length,2);
});
test('2,400 generated manifests agree with an independent per-block oracle',()=>{
 let seed=917463;const rnd=(n)=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)%n);
 for(let t=0;t<2400;t++){
  const lo=2+rnd(15),hi=lo+rnd(50), cap=1+rnd(11), lines=[], counts=Array(hi-lo+1).fill(0);
  for(let j=0,n=rnd(16);j<n;j++){const l=rnd(hi+12),r=l+rnd(18),s=['complete','complete','complete','failed','pending'][rnd(5)];
   lines.push(s+' '+l+' '+r);if(s==='complete')for(let k=Math.max(lo,l);k<=Math.min(hi,r);k++)counts[k-lo]++;}
  const p=plan({start:String(lo),end:String(hi),cap:String(cap),manifest:lines.join('\n')});
  A.equal(Number(p.repeated),counts.filter(x=>x>1).length);
  const empty=counts.flatMap((x,i)=>x===0?[i+lo]:[]);A.equal(Number(p.missing),empty.length);
  const recovered=[];for(let i=0n;i<p.jobs;i++){const j=B.jobAt(p,i);A(j.size>=1n&&j.size<=BigInt(cap));for(let k=j.start;k<=j.end;k++)recovered.push(Number(k));}
  A.deepEqual(recovered,empty);
  const expanded=p.segments.flatMap(s=>Array(Number(s.end-s.start+1n)).fill(s.depth));A.deepEqual(expanded,counts);
 }
});
