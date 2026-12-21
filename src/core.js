/* Blockstave: inclusive public block ranges, never event rows. */
const Blockstave = (() => {
  'use strict';
  const MAX = (1n << 256n) - 1n;
  const MAX_ROWS = 2_000;
  const MAX_TEXT = 180_000;
  const EXPORT_LIMIT = 10_000n;
  const cmp = (a, b) => a < b ? -1 : a > b ? 1 : 0;
  const min = (a,b) => a < b ? a : b;
  const max = (a,b) => a > b ? a : b;
  const hex = n => '0x' + n.toString(16);
  const ceil = (n,d) => (n + d - 1n) / d;
  function quantity(value, label='Quantity') {
    const s = String(value ?? '').trim();
    if (!/^(?:0|[1-9]\d{0,77}|0x(?:0|[1-9a-fA-F][0-9a-fA-F]{0,63}))$/.test(s)) {
      throw Error(label + ': enter an unsigned decimal or a compact 0x hexadecimal number (no leading zeroes).');
    }
    const n = BigInt(s);
    if (n > MAX) throw Error(label + ': outside the supported 256-bit range.');
    return n;
  }
  function readManifest(value) {
    if (typeof value !== 'string' || value.length > MAX_TEXT) throw Error('Manifest: maximum 180,000 characters.');
    const rows = [];
    const lines = value.split(/\r\n|\n|\r/);
    for (let i=0;i<lines.length;i++) {
      const line = lines[i].trim();
      if (!line || line.startsWith('#')) continue;
      if (rows.length >= MAX_ROWS) throw Error('Manifest: maximum 2,000 request rows.');
      const cols = line.split(/\s+/);
      const prefix = 'Manifest line ' + (i+1);
      if (cols.length !== 3 || !['complete','failed','pending'].includes(cols[0])) {
        throw Error(prefix + ': use “complete FROM TO”, “failed FROM TO” or “pending FROM TO”.');
      }
      const a=quantity(cols[1],prefix+' start'), b=quantity(cols[2],prefix+' end');
      if (a>b) throw Error(prefix + ': end must not precede start.');
      rows.push({state:cols[0],a,b});
    }
    return rows;
  }
  const demo = Object.freeze({
    chain:'1', scope:'demo-filter.final-20480999', start:'20480000', end:'20480999', cap:'64',
    manifest:[
      '# Synthetic request journal. Both endpoints are included.',
      'complete 20479980 20480159','complete 20480130 20480294',
      'failed   20480295 20480359','complete 20480360 20480519',
      'complete 20480521 20480699','complete 20480680 20480809',
      'pending  20480810 20480949','complete 20480950 20481024',
      'complete 20479810 20479840'
    ].join('\n')
  });
  function analyze(input) {
    const chain=quantity(input.chain,'Chain ID');
    if (chain===0n) throw Error('Chain ID: use a positive chain identifier.');
    const scope=String(input.scope??'').trim();
    if(!/^[a-z0-9][a-z0-9._:@/-]{0,79}$/i.test(scope)) throw Error('Scope label: start with a letter or digit; use up to 80 letters, digits, dots, underscores, colons, slashes, @ or hyphens.');
    const a=quantity(input.start,'Window start'), b=quantity(input.end,'Window end');
    if(a>b) throw Error('Window end must not precede window start.');
    const cap=quantity(input.cap,'Maximum blocks per job');
    if(cap===0n) throw Error('Maximum blocks per job must be at least one.');
    const rows=readManifest(input.manifest);
    const deltas = new Map([[a,0],[b+1n,0]]);
    const add=(x,d)=>deltas.set(x,(deltas.get(x)||0)+d);
    const stats={records:rows.length,complete:0,used:0,outside:0,clipped:0,failed:0,pending:0};
    for(const r of rows){
      if(r.state!=='complete'){stats[r.state]++;continue;}
      stats.complete++;
      const l=max(a,r.a), h=min(b,r.b);
      if(l>h){stats.outside++;continue;}
      stats.used++;
      if(l!==r.a||h!==r.b)stats.clipped++;
      add(l,1);add(h+1n,-1);
    }
    const points=[...deltas.keys()].sort(cmp);
    const segments=[]; let depth=0, repeated=0n,missing=0n,peak=0;
    for(let i=0;i+1<points.length;i++){
      const l=points[i],h=points[i+1]-1n;
      depth+=deltas.get(l);
      const size=h-l+1n;
      if(depth===0)missing+=size;
      if(depth>1)repeated+=size;
      peak=Math.max(peak,depth);
      const last=segments[segments.length-1];
      if(last && last.depth===depth) last.end=h;
      else segments.push({start:l,end:h,depth});
    }
    // A duplicate block is counted once even when three or more scans overlap.
    const gaps=[], overlaps=[];let jobs=0n;
    for(const s of segments) {
      if(!s.depth){
        const len=s.end-s.start+1n, count=ceil(len,cap);
        gaps.push({start:s.start,end:s.end,size:len,first:jobs,count});
        jobs+=count;
      }else if(s.depth>1){
        const last=overlaps[overlaps.length-1];
        if(last&&last.end+1n===s.start){last.end=s.end;last.size=last.end-last.start+1n;last.peak=Math.max(last.peak,s.depth);}
        else overlaps.push({start:s.start,end:s.end,size:s.end-s.start+1n,peak:s.depth});
      }
    }
    const total=b-a+1n;
    return {a,b,total,cap,scope,chain,segments,gaps,overlaps,jobs,missing,repeated,covered:total-missing,once:total-missing-repeated,peak,stats};
  }
  function jobAt(p,index){
    if(typeof index!=='bigint'||index<0n||index>=p.jobs) return null;
    // Only the visible or exported jobs are generated; no per-block expansion.
    let lo=0,hi=p.gaps.length-1;
    while(lo<=hi){const mid=(lo+hi)>>1,g=p.gaps[mid];if(index<g.first)hi=mid-1;
      else if(index>=g.first+g.count)lo=mid+1;
      else {const start=g.start+(index-g.first)*p.cap,end=min(g.end,start+p.cap-1n);
        return {index:index+1n,gap:mid+1,start,end,size:end-start+1n};}}
    return null;
  }
  function page(p,start,limit=5){
    if(typeof start!=='bigint'||start<0n||!Number.isInteger(limit)||limit<1||limit>100) throw Error('Invalid job page.');
    const out=[];
    for(let i=0;i<limit;i++){const job=jobAt(p,start+BigInt(i));if(!job)break;out.push(job);}
    return out;
  }
  const percent = (n,d) => {const t=(n*1000n+d/2n)/d;if(n>0n&&t===0n)return '<0.1%';if(n<d&&t===1000n)return '>99.9%';return (t/10n).toString()+(t%10n?'.'+(t%10n):'')+'%';};
  function exportPlan(p,fmt){
    if(!['json','csv'].includes(fmt))throw Error('Unknown export format.');
    if(p.jobs>EXPORT_LIMIT)throw Error('Export limit: 10,000 jobs. Increase the job size or narrow the window.');
    const list=[];
    for(let i=0n;i<p.jobs;i++){
      const j=jobAt(p,i);
      list.push({job:String(j.index),gap:String(j.gap),from:String(j.start),to:String(j.end),blocks:String(j.size),fromBlock:hex(j.start),toBlock:hex(j.end)});
    }
    if(fmt==='json') return JSON.stringify({
      format:'blockstave-range-plan/v1',scope:p.scope,chainId:String(p.chain),method:'eth_getLogs',
      endpoints:'inclusive',window:{from:String(p.a),to:String(p.b)},maxBlocksPerJob:String(p.cap),
      missingBlocks:String(p.missing),jobCount:String(p.jobs),
      note:'Ranges only. Apply your original filter and verify the same canonical snapshot before use. No requests have been sent.',
      jobs:list
    },null,2)+'\n';
    const columns=['scope','chainId','job','gap','from','to','blocks','fromBlock','toBlock'];
    const quote=s=>'"'+String(s).replaceAll('"','""')+'"';
    return [columns.join(','),...list.map(j=>columns.map(k=>quote(k==='scope'?p.scope:k==='chainId'?p.chain:j[k])).join(','))].join('\r\n')+'\r\n';
  }
  return Object.freeze({MAX,MAX_ROWS,MAX_TEXT,EXPORT_LIMIT,demo,quantity,hex,analyze,jobAt,page,percent,exportPlan});
})();
if(typeof module!=='undefined'&&module.exports) module.exports=Blockstave;
