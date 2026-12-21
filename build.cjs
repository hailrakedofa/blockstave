'use strict';
const fs=require('node:fs'), path=require('node:path');const root=__dirname;
const read=n=>fs.readFileSync(path.join(root,n),'utf8').replace(/\r\n/g,'\n').trimEnd();
let html=read('src/shell.html');
for(const [key,name] of Object.entries({STYLE:'src/style.css',CORE:'src/core.js',UI:'src/ui.js'})){
 const marker='/*'+key+'*/',body=read(name); if(html.split(marker).length!==2)throw Error('Missing or duplicate '+key);
 if(key!=='STYLE'&&/<\/script/i.test(body))throw Error('Unexpected closing script');
 html=html.replace(marker,()=>'\n'+body+'\n');
}
const dest=path.join(root,'Blockstave.html'),out=html+'\n';
if(process.argv.includes('--check')) {if(!fs.existsSync(dest)||fs.readFileSync(dest,'utf8')!==out)throw Error('Rebuild Blockstave.html with node build.cjs');}
else fs.writeFileSync(dest,out);
