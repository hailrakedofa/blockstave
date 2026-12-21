/* The application operates on user-supplied request records, with no RPC client. */
(() => {
  'use strict';
  const B=Blockstave, $=id=>document.getElementById(id);
  const field={chain:'chain',scope:'scope',start:'start',end:'end',cap:'cap',manifest:'journal'};
  let active=null,jobStart=0n,mode='gaps',intervalStart=0,selected=-1,revision=0;
  const jobPage=4n,intervalPage=5;
  const read=()=>Object.fromEntries(Object.entries(field).map(([k,id])=>[k,$(id).value]));
  const fmt=x=>x.toLocaleString('en-US');
  // Keep enormous identifiers inside narrow layouts. The exact values remain in titles, the index and exports.
  const short=x=>{const v=fmt(x);return v.length>21?v.slice(0,8)+'…'+v.slice(-7):v;};
  const tagNumber=(x)=>String(x).padStart(2,'0');
  const text=(id,v)=>{$(id).textContent=v;};
  const number=(id,n)=>{const e=$(id),label=short(n);e.title=String(n);e.textContent=label;
    if(label!==fmt(n)){const visual=node('span','',label),full=node('span','sr',String(n));visual.setAttribute('aria-hidden','true');e.replaceChildren(visual,full);}
  };
  const say=s=>text('status',s);
  const node=(t,cl,txt)=>{const e=document.createElement(t);if(cl)e.className=cl;if(txt!==undefined)e.textContent=txt;return e;};
  const makeSvg=(tag,attrs={})=>{const e=document.createElementNS('http://www.w3.org/2000/svg',tag);for(const[k,v]of Object.entries(attrs))e.setAttribute(k,String(v));return e;};
  const paint=(p,chosen)=>{
    const width=Math.max(1,$('chart').clientWidth);
    const svg=makeSvg('svg',{viewBox:'0 0 '+width+' 84',preserveAspectRatio:'none','aria-hidden':'true'});
    const defs=makeSvg('defs');
    for(const [id,color,base,d,w] of [['holes','#e1a17d','#614a3e','M-2 2L2 -2M0 7L7 0M5 9L9 5',7],['twice','#f0d997','#a68b59','M1 0V7',5]]){
      const pattern=makeSvg('pattern',{id,width:w,height:7,patternUnits:'userSpaceOnUse'});
      pattern.append(makeSvg('rect',{width:w,height:7,fill:base}),makeSvg('path',{d,stroke:color,'stroke-width':1.5}));defs.append(pattern);
    }
    svg.append(defs);
    const x=(key)=>Number(((key-p.a)*10000000n)/p.total)*width/10000000;
    for(let i=0;i<=40;i++){const xx=i*width/40;svg.append(makeSvg('path',{d:'M'+xx+' 8V79',stroke:i%5===0?'#45625a':'#2c4942','stroke-width':i%5===0?.9:.6}));}
    for(const s of p.segments){const left=x(s.start),right=x(s.end+1n);svg.append(makeSvg('rect',{x:left,y:32,width:Math.max(0,right-left),height:28,fill:s.depth===0?'url(#holes)':s.depth>1?'url(#twice)':'#afd2b8'}));}
    // Mark even a subpixel, single-block gap. Nearby markers may merge; the paged index stays exact.
    for(const g of p.gaps){const mid=(x(g.start)+x(g.end+1n))/2;svg.append(makeSvg('path',{d:'M'+(mid-3.1)+' 20L'+mid+' 24L'+(mid+3.1)+' 20L'+mid+' 16Z', fill:'#f0b08a'}));}
    if(chosen){const x1=x(chosen.start),x2=x(chosen.end+1n),cx=(x1+x2)/2,w=Math.max(2,x2-x1);
      svg.append(makeSvg('rect',{x:cx-w/2,y:29,width:w,height:34,fill:'none',stroke:'#fff9d8','stroke-width':2}));}
    for(const y of [31,61])svg.append(makeSvg('path',{d:'M0 '+y+'H'+width,stroke:'#bed4bf','stroke-opacity':.5,'stroke-width':.7}));
    $('chart').replaceChildren(svg);
  };
  const rangeText=(x)=>x.start===x.end?short(x.start):short(x.start)+' – '+short(x.end);
  const renderIntervals=()=>{
    const p=active,list=mode==='gaps'?p.gaps:p.overlaps,host=$('intervals');host.replaceChildren();
    $('show-gaps').setAttribute('aria-pressed',String(mode==='gaps'));
    $('show-repeats').setAttribute('aria-pressed',String(mode==='overlaps'));
    text('show-gaps','Gaps ('+p.gaps.length+')');text('show-repeats','Rescans ('+p.overlaps.length+')');
    if(!list.length)host.append(node('p','blank',mode==='gaps'?'No recorded gaps in this window.':'No block was scanned more than once.'));
    list.slice(intervalStart,intervalStart+intervalPage).forEach((v,j)=>{
      const i=j+intervalStart, btn=node('button','interval'+(mode==='overlaps'?' rep':''));
      btn.type='button';btn.setAttribute('aria-pressed',String(selected===i));btn.title='Blocks '+v.start+' to '+v.end;
      const name=(mode==='gaps'?'Gap ':'Rescan ')+(i+1)+': '+v.start+' to '+v.end+', '+v.size+' block'+(v.size===1n?'':'s');
      btn.setAttribute('aria-label',name+(mode==='gaps'?'; show its jobs':'; highlight on map'));
      btn.append(node('span','interval-id',(mode==='gaps'?'G':'R')+tagNumber(i+1)),node('span','range-num',rangeText(v)),node('small','',short(v.size)+(v.size===1n?' block':' blocks')));
      btn.addEventListener('click',()=>{
        selected=i;
        for(const b of host.querySelectorAll('button'))b.setAttribute('aria-pressed',String(b===btn));
        paint(p,v);
        if(mode==='gaps'){jobStart=(v.first/jobPage)*jobPage;renderJobs();text('interval-help','Gap '+(i+1)+': '+v.start+' to '+v.end+', '+v.count+' planned '+(v.count===1n?'job.':'jobs.'));$('view-jobs').hidden=false;say(name+'. Backfill queue now shows its first job.');}
        else{text('interval-help','Rescan '+(i+1)+': '+v.start+' to '+v.end+'; at most '+v.peak+' overlapping completed requests. Highlighted on the map.');say(name+'. Up to '+v.peak+' completed requests.');}
      });host.append(btn);
    });
    text('int-count',list.length?'Intervals '+(intervalStart+1)+'–'+Math.min(list.length,intervalStart+intervalPage)+' of '+list.length:'No intervals');
    $('i-prev').disabled=intervalStart===0;$('i-next').disabled=intervalStart+intervalPage>=list.length;$('int-pager').hidden=list.length<=intervalPage;
    text('interval-help',mode==='gaps'?'Select a gap to highlight it and show its first job.':'Select a rescan to inspect the highest overlap. Rescans never become backfill jobs.');
    $('view-jobs').hidden=true;paint(p,list[selected]);
  };
  const renderJobs=()=>{
    const p=active,host=$('job-rows');host.replaceChildren();const entries=B.page(p,jobStart,Number(jobPage));
    for(const j of entries){
      const row=node('tr',mode==='gaps'&&selected===j.gap-1?'marked':'');
      for(const [k,v]of [['job-num',j.index],['',j.start],['',j.end],['',j.size]]){
        const cell=node('td',k,k?'#'+short(v):short(v));cell.title=String(v);if(short(v)!==fmt(v))cell.setAttribute('aria-label',String(v));row.append(cell);
      }host.append(row);
    }
    if(!entries.length){const row=node('tr'),cell=node('td','blank','All blocks covered. No backfill jobs are needed.');cell.colSpan=4;row.append(cell);host.append(row);}
    text('job-count',entries.length?'Jobs '+short(jobStart+1n)+'–'+short(jobStart+BigInt(entries.length))+' of '+short(p.jobs):'0 jobs');
    $('j-prev').disabled=jobStart===0n;$('j-next').disabled=jobStart+jobPage>=p.jobs;$('jump-wrap').hidden=p.jobs<=12n;
    $('jump').value='';text('jump-error','');
    $('json-btn').disabled=p.jobs>B.EXPORT_LIMIT;$('csv-btn').disabled=p.jobs>B.EXPORT_LIMIT;
    text('export-note',p.jobs>B.EXPORT_LIMIT?'Export limit: 10,000 jobs. Increase the job size or narrow the window. The preview still works.':'Exports all jobs, not just this page. JSON and CSV retain exact decimal and hexadecimal boundaries.');
    text('q-state',p.jobs?'Range plan':'Fully scanned');
  };
  function render(p){
    number('scope-chain',p.chain);number('axis-a',p.a);number('axis-mid',p.a+(p.total-1n)/2n);number('axis-b',p.b);
    text('m-percent',B.percent(p.covered,p.total));text('m-covered',short(p.covered)+' of '+short(p.total)+' blocks');$('m-covered').title=String(p.covered)+' of '+String(p.total);
    number('m-missing',p.missing);number('m-repeat',p.repeated);number('m-jobs',p.jobs);
    text('m-gaps','Across '+p.gaps.length+(p.gaps.length===1?' interval':' intervals'));text('m-cap','Up to '+short(p.cap)+(p.cap===1n?' block / job':' blocks / job'));
    text('map-alt','Window '+p.a+' to '+p.b+'. '+p.once+' blocks scanned once, '+p.repeated+' scanned more than once, and '+p.missing+' unscanned. Exact gaps and rescans are listed in the interval index.');
    const s=p.stats;text('stats','Current journal: '+s.used+' completed requests intersect the window; '+s.clipped+' were clipped. Ignored: '+s.outside+' complete outside, '+s.failed+' failed and '+s.pending+' pending.');
    renderIntervals();renderJobs();
  }
  function dirty(){
    revision++;active=null;$('result').hidden=true;$('pending-state').hidden=false;$('form-error').hidden=true;$('form-error').textContent='';
    text('dirty-title','Manifest changed.');text('dirty-message','Analyze the current inputs to see and export a new plan.');text('workspace-name','Unanalyzed input');
    // Remove outdated stats too: the receipt is outside the result container.
    text('stats','');
    for(const id of Object.values(field))$(id).removeAttribute('aria-invalid');
  }
  function report(msg){
    active=null;$('result').hidden=true;$('pending-state').hidden=false;
    text('dirty-title','No current plan.');text('dirty-message','Correct the manifest and analyze again.');
    text('workspace-name','Input needs review');text('stats','');$('form-error').hidden=false;text('form-error',msg);say('No plan: '+msg);
  }
  function analyze(user){
    try {
      const data=read(),p=B.analyze(data);
      active=p;jobStart=0n;mode='gaps';intervalStart=0;selected=-1;
      $('pending-state').hidden=true;$('form-error').hidden=true;$('form-error').textContent='';$('result').hidden=false;
      for(const id of Object.values(field))$(id).removeAttribute('aria-invalid');
      text('workspace-name',Object.keys(B.demo).every(k=>B.demo[k]===data[k])?'Synthetic example':'Custom journal');render(p);
      if(user){$('cover-h').tabIndex=-1;$('cover-h').focus();say('Analysis ready. '+p.missing+' missing blocks, '+p.jobs+' planned jobs.');}
    }catch(err){
      const msg=String(err.message);report(msg);
      const target=/^Chain/.test(msg)?'chain':/^Scope/.test(msg)?'scope':/^Window start/.test(msg)?'start':/^Window end/.test(msg)?'end':/^Maximum/.test(msg)?'cap':'journal';
      $(target).setAttribute('aria-invalid','true');if(user)$(target).focus();
    }
  }
  function demo(){revision++;for(const[k,id]of Object.entries(field))$(id).value=B.demo[k];analyze(false);}
  function switchIntervals(key){if(!active)return;mode=key;intervalStart=0;selected=-1;renderIntervals();renderJobs();say('Showing '+(key==='gaps'?'gaps':'rescans')+'.');}
  $('show-gaps').addEventListener('click',()=>switchIntervals('gaps'));$('show-repeats').addEventListener('click',()=>switchIntervals('overlaps'));
  $('i-prev').addEventListener('click',()=>{intervalStart=Math.max(0,intervalStart-intervalPage);renderIntervals();say($('int-count').textContent);});
  $('i-next').addEventListener('click',()=>{intervalStart+=intervalPage;renderIntervals();say($('int-count').textContent);});
  $('j-prev').addEventListener('click',()=>{jobStart=jobStart>=jobPage?jobStart-jobPage:0n;renderJobs();say($('job-count').textContent);});
  $('j-next').addEventListener('click',()=>{jobStart+=jobPage;renderJobs();say($('job-count').textContent);});
  const jump=()=>{if(!active)return;const s=$('jump').value.trim();
    if(!/^[1-9]\d{0,77}$/.test(s)||BigInt(s)>active.jobs){text('jump-error','Enter a job number between 1 and '+String(active.jobs)+'.');return;}
    jobStart=((BigInt(s)-1n)/jobPage)*jobPage;renderJobs();say($('job-count').textContent);};
  $('jump-btn').addEventListener('click',jump);$('jump').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();jump();}});
  for(const fmtName of ['json','csv'])$(fmtName+'-btn').addEventListener('click',()=>{
    if(!active||active.jobs>B.EXPORT_LIMIT)return;
    const blob=new Blob([B.exportPlan(active,fmtName)],{type:fmtName==='json'?'application/json':'text/csv;charset=utf-8'});
    const url=URL.createObjectURL(blob), link=node('a');link.href=url;link.download='blockstave-'+active.chain+'-'+active.a+'-'+active.b+'.'+fmtName;
    document.body.append(link);link.click();link.remove();window.setTimeout(()=>URL.revokeObjectURL(url),2000);
    say('Downloaded the '+fmtName.toUpperCase()+' range plan.');
  });
  $('form').addEventListener('submit',e=>{e.preventDefault();revision++;analyze(true);});
  for(const id of Object.values(field))$(id).addEventListener('input',dirty);
  $('demo-btn').addEventListener('click',()=>{
    if(!Object.keys(B.demo).every(k=>read()[k]===B.demo[k])&&!window.confirm('Replace the current inputs with the synthetic example?'))return;
    demo();$('cover-h').tabIndex=-1;$('cover-h').focus();say('Synthetic example restored.');
  });
  $('import-btn').addEventListener('click',()=>$('file').click());
  $('file').addEventListener('change',async()=>{
    const file=$('file').files[0];$('file').value='';if(!file)return;
    const thisRead=++revision;
    if(file.size>B.MAX_TEXT){dirty();report('Manifest file: maximum 180,000 bytes.');return;}
    try{const contents=await file.text();if(thisRead!==revision)return;$('journal').value=contents;dirty();say('Manifest imported locally. Review the inputs, then analyze.');$('journal').focus();}
    catch{if(thisRead===revision){dirty();report('This file could not be read. Your inputs have not been replaced.');}}
  });
  $('view-jobs').addEventListener('click',()=>{$('job-h').tabIndex=-1;$('job-h').focus();});
  for(const link of document.querySelectorAll('nav a[href="#coverage"],nav a[href="#jobs"]'))link.addEventListener('click',e=>{if(!active){e.preventDefault();$('analyze').focus();say('Analyze the current inputs first.');}});
  let lastWidth=-1;if('ResizeObserver' in window)new ResizeObserver(()=>{const w=$('chart').clientWidth;if(active&&w!==lastWidth){lastWidth=w;paint(active,(mode==='gaps'?active.gaps:active.overlaps)[selected]);}}).observe($('chart'));
  demo();
})();
