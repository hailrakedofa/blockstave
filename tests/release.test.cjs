'use strict';
const {test}=require('node:test'),A=require('node:assert/strict'),fs=require('node:fs'),p=require('node:path');
const {execFileSync}=require('node:child_process'),B=require('../src/core.js'),root=p.join(__dirname,'..');
const read=f=>fs.readFileSync(p.join(root,f),'utf8');
test('the shipped HTML is byte-reproducible and has no runtime network or storage dependencies',()=>{
 execFileSync(process.execPath,['build.cjs','--check'],{cwd:root});
 const html=read('Blockstave.html');A(html.includes("connect-src 'none'"));
 A(!/<script\b[^>]*\bsrc=|<link\b[^>]*\bhref=|<iframe\b|<object\b/i.test(html));
 A(!/\b(?:fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon|localStorage|sessionStorage|indexedDB)\s*[(.]/.test(html));
 A(!html.includes('/*STYLE*/'));A(!html.includes('/*CORE*/'));A(!html.includes('/*UI*/'));
});
test('the documentation fixtures match the built-in journal and the exact exported bytes',()=>{
 A.equal(read('docs/example-manifest.txt').trimEnd(),B.demo.manifest);const plan=B.analyze(B.demo);
 A.equal(read('docs/example-plan.json'),B.exportPlan(plan,'json'));
 A.equal(read('docs/example-plan.csv'),B.exportPlan(plan,'csv'));
});
test('all relative walkthrough links resolve, and both preview assets are actual PNG files',()=>{
 const links=[...read('README.md').matchAll(/\]\(([^)]+)\)/g)].map(x=>x[1]).filter(s=>!/^https?:/.test(s));
 for(const link of links)A(fs.statSync(p.join(root,link)).isFile(),link);
 for(const f of ['docs/workspace.png','docs/mobile.png']){const buf=fs.readFileSync(p.join(root,f));A.equal(buf.subarray(1,4).toString(),'PNG');A(buf.length>10000);}
});
