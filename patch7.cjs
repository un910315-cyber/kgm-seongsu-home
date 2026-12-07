const fs=require('fs');
let s=fs.readFileSync('index.html','utf8');const crlf=s.includes('\r\n');if(crlf)s=s.split('\r\n').join('\n');
const i=s.indexOf('      <select class="filter-select" id="filterSourceShop"');const j=s.indexOf('</select>\n',i)+10;
if(i<0)throw Error('sel');
const blk=s.slice(i,j);s=s.slice(0,i)+s.slice(j);
const t='onclick="window._openRecordTrash()">휴지통</button>\n';
if(s.split(t).length!==2)throw Error('trash');
s=s.replace(t,t+blk);
if(crlf)s=s.split('\n').join('\r\n');fs.writeFileSync('index.html',s);console.log('ok');
