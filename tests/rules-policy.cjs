'use strict';
const assert=require('node:assert/strict'),vm=require('vm');
const {rules}=require('../tools/backup/build-rules.cjs');
function at(root,path){return path.reduce((v,k)=>v&&v[k],root);}
class Snap{constructor(root,path=[]){this.root=root;this.path=path;}val(){return at(this.root,this.path)??null;}exists(){return this.val()!=null;}child(p){return new Snap(this.root,this.path.concat(String(p).split('/')));}parent(){return new Snap(this.root,this.path.slice(0,-1));}hasChildren(k){const v=this.val();return !!v&&typeof v==="object"&&k.every(x=>v[x]!=null);}isString(){return typeof this.val()==="string";}isNumber(){return typeof this.val()==="number";}isBoolean(){return typeof this.val()==="boolean";}}
const base={allowedEmails:{'admin@test':'admin','staff@test':'staff','rep@test':'viewer','manager@test':'viewer'},leaveAccess:{'staff@test':'staff','rep@test':'rep','manager@test':'manager'},leaveEmployees:{staff:{team:'A',position:'일반'},rep:{team:'대표',position:'대표'},manager:{team:'B',position:'부서장'}},leaveRequests:{r:{empId:'staff',type:'연차',date:'2026-09-12',requestedBy:'staff@test',status:'pending_director'}},leaveUsage:{},records:{car:{carNum:'테스트',status:'입고'}}};
function check(node,path,email,after,readOnly=false){
 const current=structuredClone(base),next=after||structuredClone(base),rule=rules[node];
 const target=path?[node,path]:[node];
 const expr=String(readOnly?rule['.read']:('.write' in rule?rule['.write']:rule.$id['.write']));
 const ctx={root:new Snap(current),data:new Snap(current,target),newData:new Snap(next,target),auth:email?{token:{email}}:null,now:Date.now(),$id:path};
 vm.createContext(ctx);vm.runInContext('String.prototype.beginsWith=String.prototype.startsWith',ctx);
 if(!vm.runInContext(expr,ctx))return false;
 if(!readOnly&&rule.$id&&rule.$id['.validate']&&new Snap(next,target).exists())return !!vm.runInContext(rule.$id['.validate'],ctx);
 return true;
}
assert(!check('records',null,null,null,true));assert(!check('records',null,'outsider@test',null,true));assert(check('records',null,'staff@test',null,true));
assert(!check('leaveEmployees',null,'staff@test'));assert(check('leaveEmployees',null,'admin@test'));
let locked=structuredClone(base);locked.leaveRequests.r._approvalLock={by:'rep@test',token:'t',until:Date.now()+120000};
assert(check('leaveRequests','r','rep@test',locked));assert(!check('leaveRequests','r','staff@test',locked));
let partial=structuredClone(base);Object.assign(partial.leaveRequests.r,{status:'approved',approvedBy:'rep@test',finalUsageId:'r_2026-09-12'});
assert(!check('leaveRequests','r','rep@test',partial));
let full=structuredClone(partial);full.leaveUsage['r_2026-09-12']={fromRequestId:'r',empId:'staff',type:'연차',date:'2026-09-12'};
assert(check('leaveRequests','r','rep@test',full));assert(check('leaveUsage','r_2026-09-12','rep@test',full));assert(!check('leaveUsage','r_2026-09-12','staff@test',full));
let trash=structuredClone(base);trash.records.car._deletedAt='now';assert(!check('records','car','staff@test',trash));assert(check('records','car','admin@test',trash));
base.leaveRequests.r.status='pending_manager';let wrongTeam=structuredClone(base);wrongTeam.leaveRequests.r.status='pending_admin';assert(!check('leaveRequests','r','manager@test',wrongTeam));
base.leaveEmployees.manager.team='A';assert(check('leaveRequests','r','manager@test',wrongTeam));
// 거래처 공개 범위는 저장 위치로 나뉘고 규칙이 읽기를 막는다. 연락처 쓰기는 관리자만.
assert(check('vendorContacts',null,'rep@test',null,true));
assert(!check('vendorContactsStaff',null,'rep@test',null,true));assert(check('vendorContactsStaff',null,'staff@test',null,true));
assert(!check('vendorContactsAdmin',null,'staff@test',null,true));assert(check('vendorContactsAdmin',null,'admin@test',null,true));
const vendor=(node,visibility)=>{const next=structuredClone(base);next[node]={v:{name:'거래처',phone:'010',visibility}};return next;};
assert(!check('vendorContacts','v','staff@test',vendor('vendorContacts','all')));assert(check('vendorContacts','v','admin@test',vendor('vendorContacts','all')));
assert(!check('vendorContacts','v','admin@test',vendor('vendorContacts','admin')),'admin-only vendor must not land in the public list');
assert(check('vendorContactsAdmin','v','admin@test',vendor('vendorContactsAdmin','admin')));assert(!check('vendorContactsAdmin','v','admin@test',vendor('vendorContactsAdmin','all')));
assert(check('vendorContactsStaff','v','admin@test',vendor('vendorContactsStaff','staff')));assert(!check('vendorContactsStaff','v','staff@test',vendor('vendorContactsStaff','staff')));
const ins=structuredClone(base);ins.insuranceContacts={i:{company:'보험사'}};assert(!check('insuranceContacts','i','staff@test',ins));assert(check('insuranceContacts','i','admin@test',ins));
// 매출·보증금·KGM 대수·월 목표·보험 미결은 관리자만 읽고 쓴다. 권한 표는 관리자만 읽는다.
for(const key of ['salesDaily','monthlyDeposit','kgmDailyCount','monthlyTarget','aosClaims']){
 assert(!check(key,null,'staff@test',null,true),key+' read');assert(check(key,null,'admin@test',null,true),key+' admin read');
 const next=structuredClone(base);next[key]={'2026-10-24':1};assert(!check(key,null,'staff@test',next),key+' write');assert(check(key,null,'admin@test',next),key+' admin write');
}
// 견적검색 공임표: 관리자·Staff 1단계만 읽고, 화면에서는 관리자도 못 바꾼다 (CLI 전용).
assert(!check('laborCodes',null,null,null,true));assert(!check('laborCodes',null,'outsider@test',null,true));
assert(!check('laborCodes',null,'rep@test',null,true),'viewer cannot read labor codes');assert(check('laborCodes',null,'staff@test',null,true));assert(check('laborCodes',null,'admin@test',null,true));
const labor=structuredClone(base);labor.laborCodes={meta:{count:1},chunks:['0001\t작업']};
assert(!check('laborCodes',null,'staff@test',labor),'staff cannot replace labor codes');assert(!check('laborCodes',null,'admin@test',labor),'admin cannot replace labor codes from the page');
assert(!check('allowedEmails',null,'staff@test',null,true));assert(check('allowedEmails',null,'admin@test',null,true));
assert(!check('leaveAccess',null,'rep@test',null,true));assert(check('leaveAccess',null,'admin@test',null,true));
// 작업 진행 체크: 관리자만 읽고 쓴다.
assert(!check('carProgress',null,'staff@test',null,true),'staff cannot read progress');assert(!check('carProgress',null,'rep@test',null,true));assert(check('carProgress',null,'admin@test',null,true));
assert(!check('ceoDocs',null,'staff@test',null,true),'staff cannot read ceo docs');assert(check('ceoDocs',null,'admin@test',null,true));
{const m=structuredClone(base);m.ceoMsgAccess={"boss@test":"sender","ceo@test":"reader"};Object.assign(base,{ceoMsgAccess:m.ceoMsgAccess});
assert(check("ceoMessages",null,"boss@test",null,true));assert(check("ceoMessages",null,"ceo@test",null,true));assert(!check("ceoMessages",null,"admin@test",null,true),"other admins cannot read messages");assert(!check("ceoMessages",null,null,null,true));
const msg=structuredClone(base);msg.ceoMessages={m1:{text:"안녕하세요",at:1,from:"boss@test"}};
assert(check("ceoMessages","m1","boss@test",msg));assert(!check("ceoMessages","m1","ceo@test",msg),"ceo cannot write messages");assert(!check("ceoMessages","m1","admin@test",msg),"admin cannot send");
const fake=structuredClone(base);fake.ceoMessages={m1:{text:"x",at:1,from:"ceo@test"}};assert(!check("ceoMessages","m1","boss@test",fake),"from must be sender");
const long=structuredClone(base);long.ceoMessages={m1:{text:"가".repeat(501),at:1,from:"boss@test"}};assert(!check("ceoMessages","m1","boss@test",long));
const pt=structuredClone(base);pt.ceoPushTokens={p1:{token:"abc",at:1}};
assert(check("ceoPushTokens","p1","ceo@test",pt),"reader saves own push token");assert(!check("ceoPushTokens","p1","boss@test",pt));assert(!check("ceoPushTokens","p1","admin@test",pt));
assert(check("ceoPushTokens",null,"boss@test",null,true));assert(!check("ceoPushTokens",null,"ceo@test",null,true));assert(!check("ceoPushTokens",null,"admin@test",null,true));
assert(!check("ceoMsgAccess",null,"admin@test",null,true));assert(!check("ceoMsgAccess",null,"admin@test"));delete base.ceoMsgAccess;}
const prog=structuredClone(base);prog.carProgress={car:{esti:{done:true,at:'2026-12-03T00:00:00Z',by:'admin@test'}}};
assert(!check('carProgress','car','staff@test',prog),'staff cannot write progress');assert(check('carProgress','car','admin@test',prog));
// 게시판: 본인 이름으로만 쓰고, 남의 글은 지우지 못한다 (관리자는 가능)
const post=(email)=>{const s=structuredClone(base);s.board={p:{text:'메모',authorEmail:email}};return s;};
assert(check('board','p','staff@test',post('staff@test')),'own post');
assert(!check('board','p','staff@test',post('admin@test')),'cannot post as someone else');
const withPost=structuredClone(base);withPost.board={p:{text:'메모',authorEmail:'rep@test'}};
const removed=structuredClone(withPost);delete removed.board.p;
const checkFrom=(email,before,after)=>{const saved=structuredClone(base);Object.keys(base).forEach(k=>delete base[k]);Object.assign(base,before);try{return check('board','p',email,after);}finally{Object.keys(base).forEach(k=>delete base[k]);Object.assign(base,saved);}};
assert(!checkFrom('staff@test',withPost,removed),'cannot delete another person post');
assert(checkFrom('rep@test',withPost,removed),'can delete own post');
assert(checkFrom('admin@test',withPost,removed),'admin can delete any post');
console.log('PASS: approved membership, admin data controls, approver roles/teams, atomic approval rules, usage protection, trash permissions, vendor visibility by location, admin-only contact writes, admin-only sales/claims data, staff+ read-only labor codes,private permission tables, own board posts, admin-only car progress');
