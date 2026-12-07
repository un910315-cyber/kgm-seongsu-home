const fs=require('fs');
function patch(f,fn){let s=fs.readFileSync(f,'utf8');const crlf=s.includes('\r\n');if(crlf)s=s.split('\r\n').join('\n');const o=s;s=fn(s);if(s===o)throw Error('nochange '+f);if(crlf)s=s.split('\n').join('\r\n');fs.writeFileSync(f,s);console.log(f);}
function rep(s,a,b){const n=s.split(a).length-1;if(n!==1)throw Error('count '+n+' '+a.slice(0,50));return s.split(a).join(b);}
patch('index.html',s=>rep(s,'<th>자차보험</th><th>수리내용</th><th>렌트카</th><th>입고일</th><th>출고예정</th><th>관리</th></tr></thead>\n        <tbody id="dashboard-tbody">','<th>자차보험</th><th>렌트카</th><th>입고일</th><th>출고예정</th><th>수리내용</th><th>관리</th></tr></thead>\n        <tbody id="dashboard-tbody">'));
patch('app-module.js',s=>{
 const rp="        <td>${repairCell(r.repair, 30)}</td>\n";
 const i=s.indexOf(rp); if(i<0||s.indexOf(rp,i+1)>=0)throw Error('repair td');
 s=s.replace(rp,'');
 const out="        <td>${fmt(r.outDate)}</td>\n        <td><button class=\"btn btn-ghost btn-sm\" onclick=\"window._openModal('${esc(r.id)}')\">수정</button>${window._repairGuideButton";
 return rep(s,out,"        <td>${fmt(r.outDate)}</td>\n"+rp+"        <td><button class=\"btn btn-ghost btn-sm\" onclick=\"window._openModal('${esc(r.id)}')\">수정</button>${window._repairGuideButton");
});
patch('styles.css',s=>{
 s=rep(s,'#page-status td:nth-child(9),\n#page-status td:nth-child(12) {\n  white-space: nowrap;\n}','#page-status td:nth-child(8),\n#page-status td:nth-child(9),\n#page-status td:nth-child(10),\n#page-status td:nth-child(12) {\n  white-space: nowrap;\n}');
 s=rep(s,'#page-status th:nth-child(8),\n#page-status td:nth-child(8) {\n  min-width: 200px;','#page-status th:nth-child(11),\n#page-status td:nth-child(11) {\n  min-width: 200px;');
 s+='\n/* 현황목록: 관리(수정) 칸은 오른쪽에 고정 — 옆으로 밀어도 수정 버튼이 항상 보임 */\n#page-status th:nth-child(12),\n#page-status td:nth-child(12) {\n  position: sticky;\n  right: 0;\n  z-index: 2;\n  background: var(--surface, #fff);\n  box-shadow: -6px 0 8px -6px rgba(15, 23, 42, .18);\n}\nbody.ui-dark #page-status th:nth-child(12),\nbody.ui-dark #page-status td:nth-child(12) {\n  background: var(--surface, #172033);\n}\n';
 return s;});
