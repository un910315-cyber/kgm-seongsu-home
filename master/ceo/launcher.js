// Companion for the existing master/app.js module. No new database listener or writes.
const text=(v,len=80)=>typeof v==="string"||typeof v==="number"?String(v).trim().slice(0,len):"";
const norm=v=>text(v,30).normalize("NFC").replace(/[\s-]/g,"").toUpperCase();
const plate=/^(?:[가-힣]{2})?\d{2,3}[가-힣]\d{4}$/;
const amount=n=>Number.isSafeInteger(n)?n:null;
function calendar(v){
  const s=text(v,32);
  if(/^\d{5}(?:\.\d+)?$/.test(s)){
    const day=Math.floor(Number(s));
    if(day>25000&&day<75000)return new Date(Date.UTC(1899,11,30)+day*86400000).toISOString().slice(0,10);
    return "";
  }
  const match=/^(\d{4})[.\/-]?(\d\d)[.\/-]?(\d\d)(?:[ T].*)?$/.exec(s);
  if(!match)return "";
  const iso=match.slice(1).join("-"), date=new Date(iso+"T00:00:00Z");
  return isFinite(date)&&date.toISOString().slice(0,10)===iso?iso:"";
}
// The memo stays inside the host. Only an explicit amount attached to its own
// label can contribute; a percentage, range or limit is not an amount paid.
function memoMoney(before,after){
  const head=before.split(/[\n;,/]/).at(-1);
  const tail=after.split(/\r?\n/,1)[0].trim();
  if(/(?:최소|최대|한도|상한|하한|예상|약|대략|[~%])\s*$/.test(head))return null;
  if(/[%~∼～?]|최대|최소|한도|상한|하한|이상|이하|부터|까지|또는|포함|별도|없음|미정|예상|취소|환불|변경|미납|미수|미입금|면제|제외/.test(tail))return null;
  const match=/^(?:은|는)?\s*[:=]?\s*(₩)?\s*(\d{1,3}(?:,\d{3})+|\d+)\s*(만\s*원|원)?(.*)$/.exec(tail);
  if(!match)return null;
  const [,symbol,raw,unit,rest]=match;
  if(/^0\d/.test(raw)||raw.replaceAll(",","").length>9)return null;
  if(/[\d+\-–—]|만원|만\s*원|천\s*원/.test(rest))return null;
  if(!unit&&!symbol&&(!/^\d{1,3}(?:,\d{3})+$/.test(raw)&&!/^[1-9]\d{4,}$/.test(raw)))return null;
  if(!unit&&/^[^;,.() /\t]/.test(rest))return null;
  const value=Number(raw.replaceAll(",",""))*(unit?.startsWith("만")?10000:1);
  return Number.isSafeInteger(value)?value:null;
}
function memoAmounts(memo,cover,mixed){
  const s=typeof memo==="string"?memo.normalize("NFKC"):"";
  const fields=[...s.matchAll(/부가\s*(?:가치\s*)?세|(?<![A-Z])VAT(?![A-Z])|면책\s*금?|자기\s*부담\s*금?|자부담\s*금?/gi)];
  const vat=[],deductible=[];
  fields.forEach((field,i)=>{
    const target=/^(부가|VAT)/i.test(field[0])?vat:deductible;
    const before=s.slice(Math.max(0,field.index-40),field.index);
    const scope=before.match(/(자차|대물)\s*[:\-]?\s*$/)?.[1];
    const after=s.slice(field.index+field[0].length,fields[i+1]?.index);
    const unscoped=mixed&&!scope&&target===vat;
    target.push(unscoped||scope&&scope!==cover?null:memoMoney(before,after));
  });
  return {deductible:cover==="자차"&&deductible.length===1?deductible[0]:null,
    vat:vat.length===1?vat[0]:null,vatMarked:vat.length>0,deductibleMarked:deductible.length>0,caseMatched:true};
}
function caseMemo(c,visits){
  const none={deductible:null,vat:null,vatMarked:false,deductibleMarked:false,caseMatched:false};
  const id=v=>text(v,256).normalize("NFKC").toUpperCase().replace(/[\s\p{P}\p{S}]/gu,"");
  const insurance=v=>id(v).replace(/^주식회사|주식회사$/g,"").replace(/(?:해상화재보험|화재해상보험|손해보험|손보)$/,"");
  const cover=({"자차":"자차","자기차량손해":"자차","대물":"대물","대물배상":"대물"})[id(c.cover)];
  const receipt=id(c.receiptNo);
  if(!cover||!/\d/.test(receipt))return none;
  const [number,insurer]=cover==="자차"?["jachaReceipt","insJacha"]:["daemulReceipt","insDaemul"];
  const matched=visits.filter(r=>id(r[number])===receipt);
  if(matched.length!==1)return none;
  const r=matched[0],a=insurance(c.insurer),b=insurance(r[insurer]);
  if(a&&b&&a!==b)return none;
  const mixed=!!(id(r.jachaReceipt)&&id(r.daemulReceipt));
  return memoAmounts(r.memo,cover,mixed);
}
// Only the matching vehicle(s) and specified fields leave the host's in-memory store.
export function lookupCEO(store,target){
  if(!store||store.recordsReady===false)throw new Error("UN_NOT_READY");
  const query=norm(target),suffix=/^\d{4}$/.test(query);
  if(!suffix&&!plate.test(query))throw new Error("번호를 확인해 주세요.");
  const matches=n=>plate.test(n)&&(suffix?n.endsWith(query):n===query);
  const dates=Object.keys(store.aos||{}).filter(d=>d.length===10&&calendar(d)===d).sort();
  const day=dates.at(-1);
  const batch=day&&store.aos[day]?.claims;
  const rows=[],records=[],visits=new Map();
  for(const r of Object.values(store.records||{})){
    if(!r||r._deletedAt)continue;
    const n=norm(r.carNum);
    if(!matches(n))continue;
    if(!visits.has(n))visits.set(n,[]);
    visits.get(n).push(r);
  }
  for(const c of Object.values(batch||{})){
    const n=norm(c?.carNum);
    if(!matches(n))continue;
    rows.push({
      plate:n,model:text(c.carName),insurer:text(c.insurer),claimNo:text(c.receiptNo),cover:text(c.cover),
      amount:amount(c.claimAmount),claimDate:calendar(c.claimDate),paid:amount(c.payAmount),payDate:calendar(c.payDate),status:text(c.status),
      ...caseMemo(c,visits.get(n)||[])
    });
  }
  for(const [n,group] of visits)for(const r of group){
    const status=text(r.status,30);
    const closed=["출고","미수리 출고","전손처리"].includes(status);
    const memo=text(r.repair,2501).replace(/\b0\d{1,2}[- .]?\d{3,4}[- .]?\d{4}\b/g,"[연락처]").replace(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi,"[메일]");
    records.push({plate:n,model:text(r.carModel),inDate:calendar(r.inDate),outDate:calendar(r.outDate),status,
      location:closed?"":text(r.location,32),repair:memo.length>2500?memo.slice(0,2499)+"…":memo});
  }
  records.sort((a,b)=>b.inDate.localeCompare(a.inDate));
  // Do not pass unrelated accident histories to the picker for a partial plate.
  const candidates=[...new Set([...records,...rows].map(r=>r.plate))];
  if(suffix&&candidates.length>1)return {rows:[],records:[],candidates,stamp:"UN · 전체 차량번호 선택"};
  return {rows,records,stamp:batch?"UN · AOS 업로드 "+day:"UN · AOS 업로드 미확인"};
}


// The same Google login and the same records + aosClaims listeners as the host.
// No independent data fetch, worker prompt, remote speech, or stored login token.
export function installCinema({auth,onIdTokenChanged,snapshot,suspendVoice,onData,logout}){
  const anchor=document.getElementById("logoutBtn");
  const button=document.createElement("button");
  button.id="ceoLookup";button.textContent="시네마";button.hidden=true;
  button.style.cssText="white-space:nowrap;color:#9feaff;opacity:1;border-color:#357493";
  anchor.before(button);
  let active=null,expires=0,epoch=0,dialog=null,finish=null,first=true,resetTimer=0;
  const valid=()=>{
    if(!active||auth.currentUser!==active||Date.now()>=expires)return false;
    const s=snapshot();
    return s.owner===active.uid&&s.recordsReady&&s.aosReady;
  };
  function close(){
    const d=dialog;dialog=null;clearTimeout(resetTimer);
    if(!d)return;
    try{finish?.()}finally{finish=null;d.close();d.remove()}
  }
  function refresh(){
    button.hidden=!valid();
    if(button.hidden){close();return}
    if(!first)return;
    first=false;
    if(!document.querySelector("#settingsModal:not([hidden])")&&!interacted)open();
  }
  let interacted=false;
  const touched=()=>{if(auth.currentUser&&document.getElementById("app")?.style.display==="flex")interacted=true};
  document.addEventListener("pointerdown",touched,{capture:true});
  document.addEventListener("keydown",touched,{capture:true});
  onData(refresh);
  onIdTokenChanged(auth,async user=>{
    const version=++epoch;
    if(user!==active){active=null;expires=0;refresh()}
    if(!user)return;
    try{
      const token=await user.getIdTokenResult();
      if(version!==epoch||user!==auth.currentUser)return;
      const until=Date.parse(token.expirationTime);
      if(!(until>Date.now()))throw Error();
      active=user;expires=until;refresh();
    }catch{if(version===epoch){active=null;refresh()}}
  });
  setInterval(()=>{if(active&&!valid())refresh()},1000);
  window.addEventListener("pagehide",close);
  window.addEventListener("pageshow",ev=>{if(ev.persisted)location.reload()});
  button.onclick=open;
  function open(){
    if(dialog||!valid())return;
    const user=active;
    const d=document.createElement("dialog"),frame=document.createElement("iframe");
    d.id="masterCinema";d.setAttribute("aria-label","대표님 자비스 시네마");
    d.style.cssText="box-sizing:border-box;inset:0;margin:auto;background:#01060e;color:#9feaff;padding:0;border:0;width:100vw;max-width:100vw;height:100vh;height:100dvh;max-height:100dvh;overflow:hidden;";
    const bar=document.createElement("div");
    bar.style.cssText="display:flex;align-items:center;justify-content:space-between;gap:4px;box-sizing:border-box;height:calc(36px + env(safe-area-inset-top));padding:env(safe-area-inset-top) clamp(8px,3vw,56px) 0;background:#030e18;border-bottom:1px solid #153141;font:12px system-ui;";
    const action=(s,fn)=>{
      const b=document.createElement("button");b.textContent=s;b.onclick=fn;
      b.style.cssText="border:0;background:none;font:inherit;color:#a4d1df;height:100%;padding:0 6px;cursor:pointer;white-space:nowrap";
      bar.append(b);return b;
    };
    action("‹ 기존 자비스",close);
    const status=action("연결 중…",()=>{});status.disabled=true;status.style.color="#77d7de";status.style.cursor="default";
    action("로그아웃",()=>{close();logout()});
    d.addEventListener("cancel",ev=>{ev.preventDefault();close()});
    frame.style.cssText="display:block;width:100%;height:calc(100% - 36px - env(safe-area-inset-top));border:0;background:#01060e";
    frame.title="자비스 · UN 차량 조회와 보험사 지급 내역";
    frame.referrerPolicy="no-referrer";
    const src=new URL("./panel.html?v=v24-cinema-20261217",import.meta.url);
    if(src.origin!==location.origin)return;
    const current=()=>dialog===d&&active===user&&valid();
    const resume=suspendVoice();
    let releaseVoice;
    finish=()=>{
      try{frame.contentWindow?.stopKgmCinema?.()}catch{}
      releaseVoice?.();resume();
    };
    const failed=()=>{
      if(dialog!==d)return;
      close();button.textContent="시네마 재시도";button.focus();
    };
    resetTimer=setTimeout(failed,18000);
    frame.onload=()=>{
      if(dialog!==d)return;
      try{
        const win=frame.contentWindow;
        if(!current()||win.location.href!==src.href)throw Error();
        const ok=win.mountKgmCEO(key=>{
          if(!current())throw new Error("로그인 확인 필요");
          return lookupCEO(snapshot(),key);
        });
        if(!ok)throw Error();
        clearTimeout(resetTimer);button.textContent="시네마";
        status.textContent="기기 음성";
        status.title="이 기기의 한국어 음성을 사용합니다. 복제 음성은 전용 실행 창에서 연결할 수 있습니다.";
        releaseVoice=connectVoice({win,status,current});
      }catch{failed()}
    };
    frame.src=src.href;dialog=d;d.append(bar,frame);document.body.append(d);d.showModal();
  }
}

// Only a user-launched companion on this PC can offer a port. This page never
// receives its API credentials, audio, HTTP capability, or a reusable token.
function connectVoice({win,status,current}){
  const local="http://127.0.0.1:8790",opener=window.opener;
  if(!opener||location.origin!=="https://kgm-seongsu.co.kr"||window.top!==window||location.pathname!=="/master/")return;
  let port=null,active=false,job=null,serial=0,watch;
  function settle(ok){
    const before=job;job=null;if(!before)return;
    before.detach();
    if(ok)before.resolve();else before.reject(Error("voice"));
  }
  function stop(){
    if(job){port?.postMessage({type:"stop",id:job.id});settle(false)}
  }
  function close(){
    window.removeEventListener("message",accept);clearInterval(watch);
    if(!port)return;
    stop();port.postMessage({type:"close"});port.close();port=null;
    status.textContent="음성 연결 종료";status.disabled=true;
    status.title="창을 닫았다가 다시 열면 기기 음성으로 돌아갑니다.";
    status.style.cursor="default";status.onclick=null;
  }
  function accept(event){
    if(port||!current()||event.origin!==local||event.source!==opener||event.data?.type!=="kgm-voice-v1"||event.ports.length!==1)return;
    port=event.ports[0];
    window.removeEventListener("message",accept);
    watch=setInterval(()=>{if(!current()||opener.closed)close()},1000);
    port.onmessage=({data})=>{
      if(!current()||data?.type==="closed"){close();return}
      if(!job||job.id!==data?.id)return;
      if(data.type==="started")job.started();
      if(data.type==="done"||data.type==="error")settle(data.type==="done");
    };
    port.onmessageerror=close;
    const voice=Object.freeze({
      enabled:()=>Boolean(active&&port&&current()&&!opener.closed),
      choose:()=>{},
      explain:()=>"내 목소리를 재생하지 못했습니다. PC의 음성 연결 창을 확인해 주세요.",
      play(text,signal,started){
        return new Promise((resolve,reject)=>{
          if(!voice.enabled()||signal.aborted||job||typeof text!=="string"||!text.trim())return reject(Error("voice"));
          const id=++serial;
          job={id,resolve,reject,started,detach:()=>signal.removeEventListener("abort",stop)};
          signal.addEventListener("abort",stop,{once:true});
          port.postMessage({type:"say",id,text});
        });
      }
    });
    status.disabled=false;status.style.cursor="pointer";status.textContent="내 목소리 켜기";
    status.title="답변 문장을 ElevenLabs에 전달해 유료 합성합니다.";
    status.onclick=()=>{
      if(!port||!current())return;
      if(!active&&!window.confirm("이 창의 음성·입력 질문에 대한 답변 문장을 PC를 통해 ElevenLabs로 보내 자동으로 읽습니다. 유료 크레딧이 사용될 수 있습니다. 내 목소리를 켤까요?"))return;
      active=!active;
      win.setKgmVoice(active?voice:null);
      status.textContent=active?"내 목소리 켜짐 · 끄기":"내 목소리 켜기";
    };
  }
  window.addEventListener("message",accept);
  try{opener.postMessage({type:"kgm-cinema-ready-v1"},local)}catch{close()}
  return close;
}
