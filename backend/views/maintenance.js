const fs=require('node:fs'),path=require('node:path');
const template=fs.readFileSync(path.resolve(__dirname,'../../frontend/mikyaj-demo/maintenance.html'),'utf8');
module.exports=lang=>template.replace('__LANG__',lang==='en'?'en':'ar');
