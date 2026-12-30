'use strict';
// 고객 요청사항(입고 및 수리 안내 화면에서 고객이 적는 글)과 고객에게 안내한 출고 시기.
const d=require('./domain.cjs'),messages=require('./message.cjs');
const MAX_TEXT=500,MAX_PER_SEND=10,DAY=86400000;
// 기간으로 안내한 건은 보낸 날 기준 가장 늦은 날을 약속일로 본다.
const RANGE_DAYS={'3일 이내':3,'1주 이내':7,'1~2주':14,'2~3주':21,'3~4주':28};
function cleanText(value){
 if(typeof value!=='string')throw d.fail(400,'요청사항을 입력해주세요.');
 const text=value.replace(/\r\n?/g,'\n').replace(/[\x00-\x09\x0b-\x1f\x7f]/g,' ').trim();
 if(!text)throw d.fail(400,'요청사항을 입력해주세요.');if(text.length>MAX_TEXT)throw d.fail(400,'요청사항은 '+MAX_TEXT+'자까지 적을 수 있습니다.');return text;
}
const kstDay=ms=>new Date(ms+9*3600000).toISOString().slice(0,10);
// 문자에는 차량번호만 넣는다. SMS 한 건(90바이트) 안에 들어와야 한다.
const smsText=carNum=>'[고객 요청] '+String(carNum||'').replace(/[\x00-\x1f\x7f]/g,'').slice(0,12)+'\n요청사항이 접수됐습니다. 내부페이지에서 확인하세요.';
function promiseOf(row){
 const s=row.snapshot||{},kind=row.kind||'repair';let text='',due='';
 if(kind==='release')text=s.releaseText||'';
 else if(['repair','delay','plaza'].includes(kind)){
  if(s.expectedDeliveryRange){text=messages.rangeText(s.expectedDeliveryRange)||s.expectedDeliveryRange;const days=RANGE_DAYS[s.expectedDeliveryRange];if(days)due=kstDay(row.created+days*DAY);}
  else if(s.expectedDeliveryDate){text=messages.dayText(s.expectedDeliveryDate);due=s.expectedDeliveryDate;}
 }
 return text?{kind,text,due,created:row.created}:null;
}
// 차마다 고객에게 마지막으로 전한 출고 시기. 전달 실패한 안내는 전한 것으로 치지 않고 따로 표시한다.
function promises(rows){
 const cars=new Map();
 for(const row of [...rows].sort((a,b)=>b.created-a.created)){
  if(row.mode!=='live')continue;const p=promiseOf(row);if(!p)continue;
  const v=row.snapshot.vehicle;let car=cars.get(row.admission);
  if(!car){car={admission:row.admission,carNum:v.carNum,carModel:v.carModel,name:v.name,phone:v.phone,current:null,previous:[],failed:null};cars.set(row.admission,car);}
  if(row.delivery==='failed'){if(!car.current&&!car.failed)car.failed=p;continue;}
  if(!car.current){car.current={...p,uncertain:row.delivery==='unknown'};car.phone=v.phone;}else if(car.previous.length<3)car.previous.push(p);
 }
 return [...cars.values()];
}
module.exports=({db,sends,notify,now=Date.now})=>{
 const requests=db.collection('customerRequests'),counters=db.collection('customerRequestCounts');
 async function create(sendId,token,body){
  const text=cleanText(body&&body.text),key=String(body&&body.requestKey||'');if(!/^[a-zA-Z0-9-]{16,100}$/.test(key))throw d.fail(400,'요청 번호를 확인해주세요.');
  const id=d.hash(sendId+':'+key),ref=requests.doc(id),counterRef=counters.doc(sendId);
  const outcome=await db.runTransaction(async tx=>{
   const row=d.checkToken((await tx.get(sends.doc(sendId))).data(),token);if((row.kind||'repair')!=='repair')throw d.fail(404,'경로를 확인해주세요.');
   const old=await tx.get(ref),counter=await tx.get(counterRef);if(old.exists)return {item:old.data(),created:false};
   const count=counter.exists?counter.data().count:0;if(count>=MAX_PER_SEND)throw d.fail(429,'요청사항을 여러 번 보내셨습니다. 급하신 내용은 센터로 전화해주세요.');
   const v=row.snapshot.vehicle,item={id,send:sendId,admission:row.admission,mode:row.mode,carNum:v.carNum,carModel:v.carModel,name:v.name,phone:v.phone,text,created:now(),done:null,notice:row.mode==='live'?'pending':'skipped'};
   tx.create(ref,item);tx.set(counterRef,{count:count+1});return {item,created:true};
  });
  // 저장이 먼저다. 문자가 실패해도 고객 요청은 남고, 실패 사실은 내부 화면에 표시한다.
  if(outcome.created&&outcome.item.mode==='live'){
   let notice='failed';try{const result=await notify(smsText(outcome.item.carNum));if((result.messageList||[]).length&&!(result.failedMessageList||[]).length)notice='sent';}catch(e){console.error('request notice failed',e&&e.providerCode||'');}
   try{await db.runTransaction(async tx=>{await tx.get(ref);tx.update(ref,{notice});});}catch{console.error('request notice state not saved');}
  }
  return {created:outcome.item.created};
 }
 async function list(){
  const [r,s]=await Promise.all([requests.orderBy('created','desc').limit(300).get(),sends.orderBy('created','desc').limit(500).get()]);
  return {requests:r.docs.map(x=>x.data()).sort((a,b)=>b.created-a.created),promises:promises(s.docs.map(x=>x.data()))};
 }
 async function setDone(id,done){
  if(typeof done!=='boolean')throw d.fail(400,'처리 상태를 확인해주세요.');const ref=requests.doc(d.id(id));
  return db.runTransaction(async tx=>{const doc=await tx.get(ref);if(!doc.exists)throw d.fail(404,'요청사항을 찾을 수 없습니다.');const value=done?(doc.data().done||now()):null;tx.update(ref,{done:value});return {...doc.data(),done:value};});
 }
 return {create,list,setDone};
};
Object.assign(module.exports,{cleanText,smsText,promises});
