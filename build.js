const fs=require('fs'),r=f=>fs.readFileSync(__dirname+'/src/'+f,'utf8');
const js=['data.js','engine.js','odds.js','feed.js','app.js'].map(r).join('\n');
fs.writeFileSync(__dirname+'/index.html',r('shell.html').replace('/*CSS*/',()=>r('style.css')).replace('/*JS*/',()=>js));
console.log(fs.statSync(__dirname+'/index.html').size,'bytes');
