const c=require('./cores.json'); const a=+process.argv[2], b=+process.argv[3];
for(let i=a;i<Math.min(b,c.length);i++) console.log(i+'\t'+c[i].replace(/\n/g,'\\n'));
