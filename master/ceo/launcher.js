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
export function installCinema({auth,onIdTokenChanged,snapshot,suspendVoice,onData,logout,changeAccount,showMaster,chooseClassic,showDataError,voiceOrigin}){
  const anchor=document.getElementById("logoutBtn");
  const button=document.createElement("button");
  button.id="ceoLookup";button.textContent="시네마";button.hidden=true;
  button.style.cssText="white-space:nowrap;color:#9feaff;opacity:1;border-color:#357493";
  anchor.before(button);
  let active=null,expires=0,epoch=0,dialog=null,finish=null,resetTimer=0;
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
    if(button.hidden){
      if(dialog){close();showDataError()}
      return;
    }
    if(document.documentElement.dataset.view!=="classic"&&!dialog)open();
  }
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
    }catch{if(version===epoch){active=null;refresh();showDataError()}}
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
    action("‹ 기존 자비스",()=>{close();chooseClassic()});
    const status=action("연결 중…",()=>{});status.disabled=true;status.style.color="#77d7de";status.style.cursor="default";
    action("로그아웃",()=>{close();showMaster("waiting","로그아웃하고 있습니다");logout()});
    d.addEventListener("cancel",ev=>{ev.preventDefault()});
    frame.style.cssText="display:block;width:100%;height:calc(100% - 36px - env(safe-area-inset-top));border:0;background:#01060e";
    frame.title="자비스 · UN 차량 조회와 보험사 지급 내역";
    frame.allow="microphone 'self'; autoplay 'self'";
    frame.referrerPolicy="no-referrer";
    const src=new URL("./panel.html?v=v31-cinema-20261218",import.meta.url);
    if(src.origin!==location.origin)return;
    const current=()=>dialog===d&&active===user&&valid();
    const resume=suspendVoice();
    let releaseVoice,chat,scribe;
    finish=()=>{
      try{frame.contentWindow?.stopKgmCinema?.()}catch{}
      scribe?.stop();chat?.clear();releaseVoice?.();resume();
    };
    const failed=()=>{
      if(dialog!==d)return;
      close();showMaster("issue","시네마 화면을 열지 못했습니다. 다시 시도해 주세요.");
    };
    resetTimer=setTimeout(failed,18000);
    frame.onload=()=>{
      if(dialog!==d)return;
      try{
        const win=frame.contentWindow;
        if(!current()||win.location.href!==src.href)throw Error();
        chat=makeKgmChat({user,current,snapshot,base:voiceOrigin});
        scribe=makeKgmScribe({user,current,base:voiceOrigin,win});
        if(scribe)win.kgmAskScribe=scribe;
        const ok=win.mountKgmCEO(key=>{
          if(!current())throw new Error("로그인 확인 필요");
          return lookupCEO(snapshot(),key);
        },chat);
        if(!ok)throw Error();
        clearTimeout(resetTimer);button.textContent="시네마";
        d.style.visibility="visible";showMaster("cinema");
        releaseVoice=selectVoice({win,status,current,user,changeAccount,base:voiceOrigin});
      }catch{failed()}
    };
    showMaster("waiting","자비스를 시작합니다");
    d.style.visibility="hidden";
    frame.src=src.href;dialog=d;d.append(bar,frame);document.body.append(d);d.showModal();
  }
}

// A locally opened companion keeps priority. Regular links use server voice.
function selectVoice({win,status,current,user,changeAccount,base}){
  const silent={enabled:()=>false,choose:()=>status.focus()};
  win.setKgmVoice(silent);
  let remote,local,delay,paired=false;
  const activate=()=>{
    if(!paired&&current())remote=connectRemote({win,status,current,user,changeAccount,base});
  };
  if(window.opener){
    local=connectVoice({win,status,current,onPair:()=>{
      paired=true;clearTimeout(delay);remote?.();remote=null;
      win.setKgmVoice(silent);
      status.removeAttribute("aria-label");status.removeAttribute("aria-pressed");
    }});
    delay=setTimeout(activate,800);
  }else activate();
  return ()=>{clearTimeout(delay);local?.();remote?.()};
}

// Only a user-launched companion on this PC can offer a port. This page never
// receives its API credentials, audio, HTTP capability, or a reusable token.
function connectVoice({win,status,current,onPair}){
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
    onPair?.();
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
      win.setKgmVoice(voice);
      status.textContent=active?"내 목소리 켜짐 · 끄기":"내 목소리 켜기";
    };
  }
  window.addEventListener("message",accept);
  try{opener.postMessage({type:"kgm-cinema-ready-v1"},local)}catch{close()}
  return close;
}

// The master window owns the Firebase user and the audio. The same-origin
// cinema receives only a player interface, never a token or ElevenLabs key.
function connectRemote({win,status,current,user,changeAccount,base}){
  const cost="ElevenLabs 유료 · 답변·금액 전송";
  const details="답변 문장에 지급액 등 업무 정보가 포함될 수 있습니다. ElevenLabs에 전달해 합성하며 크레딧이 사용됩니다.";
  const problems={
    setup:["음성 서버 준비 중","서버 연결이 완료되면 내 목소리를 사용할 수 있습니다."],
    unauthorized:["로그인 확인","로그인 상태를 확인한 뒤 다시 시도해 주세요."],
    forbidden:["음성 권한 없음","음성 사용이 허용된 계정인지 확인해 주세요."],
    config:["음성 설정 필요","서버의 음성 설정을 확인해 주세요."],
    no_key:["음성 설정 필요","서버에 ElevenLabs 키가 필요합니다."],
    key:["음성 키 확인","서버에 등록한 ElevenLabs 키를 확인해 주세요."],
    permission:["음성 권한 확인","ElevenLabs 키의 음성 조회와 합성 권한을 확인해 주세요."],
    missing:["복제 음성 없음","계정에 등록한 KGM 자비스 음성을 확인해 주세요."],
    ambiguous:["복제 음성 중복","같은 이름의 음성이 있습니다. 서버에 음성 ID를 지정해 주세요."],
    credits:["크레딧 확인","ElevenLabs 크레딧 잔액을 확인해 주세요."],
    busy:["합성 중","이전 합성을 마친 후 다시 시도해 주세요."],
    rate:["사용량 제한","음성 사용량 한도에 도달했습니다. 잠시 후 다시 시도해 주세요."],
    privacy:["화면에만 표시","개인정보가 포함될 수 있어 이 답변은 화면에서만 보여 드립니다."],
    review:["화면에만 표시","이 답변은 화면에서 확인해 주세요."],
    playback:["소리 허용 필요","브라우저의 오디오 권한을 확인한 후 상단에서 음성을 다시 연결해 주세요."],
    timeout:["음성 연결 지연","음성 연결이 지연되고 있습니다. 잠시 후 다시 시도해 주세요."],
    invalid_audio:["음성 재생 오류","음성 파일을 재생할 수 없습니다."],
    service:["음성 연결 오류","음성 서버에 연결할 수 없습니다. 네트워크를 확인해 주세요."]
  };
  const reason=err=>typeof err==="string"&&Object.hasOwn(problems,err)?err:"service";
  let disposed=false,mode="checking",context=null,pending=null,needsAccount=false,checking=null;
  const live=()=>!disposed&&current();
  const audible=()=>live()&&mode==="ready"&&!document.hidden&&!win.document.hidden;
  function display(next,err){
    mode=next;
    needsAccount=next==="failed"&&err==="forbidden"&&typeof changeAccount==="function";
    if(needsAccount){
      const id=String(user.email||"").split("@")[0];
      const safe=id.length>=8?id.slice(0,3)+"•••"+id.slice(-3):id?id[0]+"•••":"Google";
      status.textContent="AI·음성 권한 없음\n"+safe+" · 계정 변경";
      status.title="허용된 Google 계정으로 다시 로그인합니다. 같은 브라우저의 UN 로그인도 변경될 수 있습니다.";
      status.setAttribute("aria-label",status.textContent+". "+status.title);
      status.removeAttribute("aria-pressed");status.style.color="#ffd398";
      return;
    }
    const problem=problems[reason(err)];
    const label=next==="ready"?"텍스트 + 내 목소리 켜짐 · 끄기":next==="checking"?"내 목소리 확인 중 · 끄기":
      next==="muted"?"텍스트만 · 내 목소리 꺼짐 · 켜기":problem[0]+" · 재시도";
    status.textContent=label+"\n"+(next==="failed"?"화면으로만 답변":cost);
    status.title=next==="failed"?problem[1]:details;
    status.setAttribute("aria-label",label+". "+status.title);
    status.setAttribute("aria-pressed",String(next==="ready"));
    status.style.color=next==="failed"?"#ffd398":"#77d7de";
  }
  // Resolve cancellation even while the browser is waiting for a gesture or
  // Firebase is refreshing a token. Late callbacks cannot submit or play.
  async function run(ms,external,fn){
    if(pending||!live()||external?.aborted)throw "cancelled";
    const ctrl=new AbortController();
    const j={signal:ctrl.signal,check(){if(ctrl.signal.aborted||!live()||pending!==j)throw "cancelled"}};
    const interrupted=new Promise((_,reject)=>{
      j.cancel=(why="cancelled")=>{ctrl.abort();reject(why)};
    });
    const cancel=()=>j.cancel();
    pending=j;
    external?.addEventListener("abort",cancel,{once:true});
    const timer=setTimeout(()=>j.cancel("timeout"),ms);
    try{return await Promise.race([fn(j),interrupted])}
    finally{
      clearTimeout(timer);
      external?.removeEventListener("abort",cancel);
      if(pending===j)pending=null;
      if(j.src){
        j.src.onended=null;
        try{j.src.stop();j.src.disconnect()}catch{}
      }
    }
  }
  async function request(j,text){
    // base is fixed by the deployment; never take it from a URL or message.
    if(typeof base!=="string"||!/^https:\/\/[a-z0-9.-]+\/?$/i.test(base)||
       window.top!==window||location.origin!=="https://kgm-seongsu.co.kr")throw "config";
    // Probe the protocol without sending account data to a previous deployment.
    if(text===undefined){
      const probe=await fetch(new URL("/v1/voice/health",base),{
        cache:"no-store",credentials:"omit",redirect:"error",mode:"cors",referrerPolicy:"no-referrer",signal:j.signal
      });
      j.check();
      if(!probe.ok||(await probe.json())?.protocol!=="kgm-voice-v1")throw "setup";
      j.check();
    }
    const token=await user.getIdToken();
    j.check();
    if(!token)throw "unauthorized";
    const post=text!==undefined;
    if(post&&!audible())throw "cancelled";
    const res=await fetch(new URL(post?"/v1/voice":"/v1/voice/status",base),{
      method:post?"POST":"GET",mode:"cors",cache:"no-store",credentials:"omit",referrerPolicy:"no-referrer",
      redirect:"error",signal:j.signal,body:post?JSON.stringify({text}):undefined,
      headers:{Authorization:"Bearer "+token,...(post?{"Content-Type":"application/json"}:{})}
    });
    j.check();
    if(!res.ok){
      const code=await res.json().then(x=>x?.error).catch(()=>null);
      throw typeof code==="string"&&Object.hasOwn(problems,code)?code:
        ({401:"unauthorized",403:"forbidden",429:"rate"})[res.status]||"service";
    }
    if(!post){
      if((await res.json())?.ready!==true)throw "config";
      j.check();return;
    }
    if(!/^audio\/mpeg(?:;|$)/i.test(res.headers.get("content-type")||"")||
        Number(res.headers.get("content-length"))>1048576)throw "invalid_audio";
    const bytes=await res.arrayBuffer();
    j.check();
    if(!bytes.byteLength||bytes.byteLength>1048576)throw "invalid_audio";
    return bytes;
  }
  async function check(){
    display("checking");
    try{await run(19000,null,j=>request(j));if(live()&&mode==="checking")display("ready")}
    catch(err){if(live()&&mode==="checking"&&err!=="cancelled")display("failed",err)}
  }
  // iOS requires the context to be created and primed during a real gesture,
  // before awaiting microphone access, a token, or the network.
  function unlock(event){
    if(!event.isTrusted||!live()||mode==="muted")return;
    try{
      if(context?.state==="running")return;
      if(!context||context.state==="closed")context=new (window.AudioContext||window.webkitAudioContext)();
      context.resume().catch(()=>{});
      const silent=context.createBufferSource();
      silent.buffer=context.createBuffer(1,1,context.sampleRate);
      silent.connect(context.destination);
      silent.onended=()=>silent.disconnect();
      silent.start();
    }catch{}
  }
  function cancel(){
    const j=pending;pending=null;j?.cancel();
  }
  function closeAudio(){
    try{context?.close().catch(()=>{})}catch{}
    context=null;
  }
  // On iOS releasing a recording stream can interrupt the output context.
  // Resume the context primed on the tap before requesting paid audio.
  async function ensurePlayback(ctx,j){
    if(!ctx||ctx!==context||ctx.state==="closed")throw "playback";
    if(ctx.state!=="running"){
      let timer;
      try{
        await Promise.race([ctx.resume(),new Promise((_,reject)=>{
          timer=setTimeout(()=>reject("playback"),2400);
        })]);
      }catch{throw "playback"}finally{clearTimeout(timer)}
    }
    j.check();
    if(!audible()||ctx!==context)throw "cancelled";
    if(ctx.state!=="running")throw "playback";
  }
  const voice=Object.freeze({
    // A quick first answer may be ready before the initial voice check.
    // Keep the text visible immediately. Only synthesize after authorization.
    enabled:()=>audible()||(live()&&mode==="checking"&&!document.hidden&&!win.document.hidden),
    choose(){if(live())status.focus()},
    explain:err=>problems[reason(err)][1],
    async play(text,signal,started){
      if(mode==="checking")await checking;
      if(!audible()||signal.aborted)throw "cancelled";
      if(typeof text!=="string"||!text.trim()||text.length>400)throw "review";
      try{
        await run(52000+Math.max(30000,text.length*480),signal,async j=>{
          const ctx=context;
          await ensurePlayback(ctx,j);
          const bytes=await request(j,text);
          const buffer=await ctx.decodeAudioData(bytes).catch(()=>{throw "invalid_audio"});
          j.check();
          if(!audible())throw "cancelled";
          await ensurePlayback(ctx,j);
          const src=j.src=ctx.createBufferSource();
          src.buffer=buffer;src.connect(ctx.destination);
          await new Promise(resolve=>{src.onended=resolve;src.start();started()});
        });
      }catch(err){
        if(audible()&&!signal.aborted&&!["privacy","review","cancelled"].includes(err))display("failed",err);
        throw reason(err);
      }
    }
  });
  const gestures=["pointerdown","pointerup","touchend","keydown","click"];
  for(const name of gestures)win.document.addEventListener(name,unlock,{capture:true,passive:true});
  status.style.cssText+=";cursor:pointer;white-space:pre;font-size:clamp(10px,2.8vw,12px);line-height:1.3;padding:0 2px";
  status.setAttribute("aria-live","polite");
  status.disabled=false;
  status.onclick=event=>{
    if(!live())return;
    if(needsAccount){
      status.disabled=true;
      changeAccount().catch(()=>{
        if(!live())return;
        status.disabled=false;display("failed","forbidden");
        status.textContent="로그인 취소 또는 차단\n계정 변경 다시 시도";
      });
      return;
    }
    cancel();win.setKgmVoice(voice);
    if(mode==="ready"||mode==="checking"){display("muted");closeAudio();return}
    unlock(event);checking=check();
  };
  // Keep this adapter attached even on failure. A null adapter would make
  // the cinema silently fall back to the browser's unrelated system voice.
  win.setKgmVoice(voice);
  checking=check();
  return ()=>{
    disposed=true;cancel();closeAudio();
    for(const name of gestures)win.document.removeEventListener(name,unlock,true);
    status.onclick=null;status.disabled=true;
  };
}

// Only the returned pair may leave the host. Never serialize the store, a raw
// question, a claim, or a UN record as a fallback on error.
function makeChatContext(store,key,question){
  const reject=()=>{throw Error("privacy")};
  if(typeof question!=="string"||question.length>500)reject();
  let q=question.normalize("NFKC").replace(/\p{Cf}/gu,"").trim();
  if(!q||q.length>500||/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f@]|https?:|www\.|(?:api|비밀)\s*[-_ ]?(?:키|key)|비밀번호|암호|토큰|bearer|sk[-_]|[a-z\d_-]{17}/i.test(q))reject();
  const screened=q.replace(/(?:^|\s)(?:이\s*)?(?:차를|차량을|내용을|내용으로|상황을|금액을|결과를|답변을|그걸|이걸|이거|그거|어떻게|먼저|짧게|오늘|지금)\s+(?=고객)/g," ")
    .replace(/(?:^|\s)(?:자비스야?|너의?|네)\s*이름/g," ").replace(/(?:^|\s)(?:대표님|고객님|기사님|직원분|선생님)/g," ");
  if(/주민\s*(?:번호|등록)|전화\s*번호|연락처|(?:휴대폰|계좌|접수|청구|차대|증권|고객)\s*번호|차주|명의자|소유자|주소|성명|이름|고객\s*정보|[가-힣]{2,4}\s*(?:고객님?|씨(?:의|는|가|에게|\s|$)|님(?:의|은|이|께|에게|\s|$))|\bvin\b/i.test(screened)
    ||/(?:^|\s)[가-힣]{2,4}\s+(?:고객님|기사님|대표님)/.test(q.replace(/(?:차를|차량을|내용을|결과를|이걸|오늘|지금)\s+(?=고객님)/g," ")))reject();
  // Remove a full identifier first. A suffix alone must be tied to this
  // lookup, never to a second car, a phone number, or a previous selection.
  let id=norm(key);
  if(id&&!plate.test(id)&&!/^\d{4}$/.test(id))reject();
  let explicit=false;
  q=q.replace(/(?:서울|인천|대전|부산|대구|광주|울산|세종|경기|충북|충남|전북|전남|경북|경남|강원|제주)?\s*(?<!\d)\d{2,3}[\s-]*[가-힣][\s-]*\d{4}(?!\d)/g,hit=>{
    const n=norm(hit);
    if(explicit||id&&id!==n&&id!==n.slice(-4))reject();
    explicit=true;id=n;return " 해당 차량";
  });
  if(/(?:\d[\s/.(),+_-]*){5}|[a-z]{2,}[-_ ]?\d{4}/i.test(q))reject();
  q=q.replace(/\d{4}/g,(n,i)=>{
    if(/^년/.test(q.slice(i+4))&&!id&&/^20\d\d$/.test(n))return n;
    if(explicit||!id||id.slice(-4)!==n)reject();
    explicit=true;return "해당 차량";
  });
  // If the browser kept a spoken number, don't transmit the syllables.
  if(/(?:[영공일이삼사오육칠팔구십백천\d][\s.-]*){4,}|(?:(?:하나|둘|셋|넷|다섯|여섯|일곱|여덟|아홉)\s*){3,}/.test(q.replace(/20\d\d년/g,"년")))reject();
  q=q.trim();
  if(q.length>500)reject();
  const today=new Date(Date.now()+9*3600000).toISOString().slice(0,10);
  const active=["입고","수리대기","수리중","수리완료","금일 출고예정"];
  const closed=["출고","미수리 출고","전손처리"];
  const zones={"판금":"2층 판금","도장":"3층 도장","정비":"1층 정비","조립중":"2층 조립","5층":"5층 주차장"};
  const location=v=>Object.hasOwn(zones,v)?zones[v]:
    [...Object.values(zones),"1층","2층","3층","4층","지하","도장대기중","조립대기중"].includes(v)?v:"위치 미확인";
  const result=lines=>({question:q,context:lines.join("\n")});
  const compact=q.replace(/\s/g,"");
  const fleet=!explicit&&/(?:차량|입고|출고|수리|작업|판금|도장|정비|조립|공장|센터|주차|층|재고|몇대|남은차)/.test(compact)&&
    /몇대|대수|차량수(?!리)|총몇|전체|각각몇|차량현황|공장현황|센터현황|입고현황|출고현황|수리현황|작업현황|층별|구역별|몇건|전부|집계|통계|차가많|얼마나많|얼마나있|얼마나들어/.test(compact);
  if(!id&&!fleet)return result([]);
  if(!store||store.recordsReady===false)return result(["UN 자료 미수신. 차량 수와 상태를 추정하지 마세요."]);
  if(fleet){
    const now=new Map(),arrivals=new Set(),departures=new Set(),byState={},byZone={};
    let missing=0,conflicts=0;
    const inc=(dict,k)=>dict[k]=(dict[k]||0)+1;
    for(const r of Object.values(store.records||{})){
      if(!r||r._deletedAt)continue;
      const n=norm(r.carNum);
      if(!plate.test(n)){if(active.includes(r.status))missing++;continue}
      if(calendar(r.inDate)===today)arrivals.add(n);
      if(closed.slice(0,2).includes(r.status)&&calendar(r.outDate)===today)departures.add(n);
      if(active.includes(r.status))now.set(n,now.has(n)?null:r);
    }
    for(const r of now.values()){
      if(!r){conflicts++;continue}
      inc(byState,r.status);inc(byZone,location(text(r.location,32)));
    }
    const tally=dict=>Object.entries(dict).map(([k,v])=>k+" "+v+"대").join(", ")||"0대";
    return result(["UN 한국 기준일 "+today+". 번호 중복을 제거한 등록 차량 수입니다. 실시간 현장 확인은 아닙니다.",
      "오늘 입고 "+arrivals.size+"대, 오늘 출고 "+departures.size+"대(예정과 전손 제외).",
      "현재 입고 상태 차량 총 "+now.size+"대. 상태별 "+tally(byState)+". 위치별 "+tally(byZone)+".",
      "현재 중복 기록 "+conflicts+"대는 총수에만 포함. 번호 미확인 "+missing+"건은 제외. 오늘 작업 완료 건수는 별도 자료가 필요합니다."]);
  }
  const data=lookupCEO(store,id);
  if(data.candidates?.length>1)return result(["같은 끝번호가 여러 대입니다. 전체 차량번호로 다시 선택해 주세요. 이전 차량 자료는 사용하지 마세요."]);
  const lines=["해당 차량의 UN 등록 자료. 한국 기준일 "+today+"."];
  const visits=data.records;
  if(!visits.length)lines.push("UN 입고 기록 없음.");
  else if(visits.length!==1)lines.push("UN 입고 이력 여러 건. 해당 입고 건 미확정. 현재 위치·상태 확인 필요.");
  else{
    const r=visits[0],open=active.includes(r.status),out=closed.includes(r.status);
    if(open||out)lines.push("UN 상태 "+r.status+(r.inDate?", 입고일 "+r.inDate:"")+
      (open?", 등록 위치 "+location(r.location):"")+(r.outDate&&r.status!=="전손처리"?(open?", 출고 예정일 ":", 출고일 ")+r.outDate:"")+".");
    else lines.push("UN 상태 미확인.");
  }
  if(store.aosReady===false||!data.rows.length)lines.push("AOS 지급 자료 미확인. 미지급으로 간주하지 마세요.");
  else if(data.rows.length!==1)lines.push("AOS 청구 여러 건. 지급액을 합치지 말고 청구 건 선택을 요청하세요.");
  else{
    const r=data.rows[0],day=data.stamp.match(/\d{4}-\d\d-\d\d$/)?.[0];
    const money=v=>Number.isSafeInteger(v)&&v>=0&&v<=999999999?v.toLocaleString("ko-KR")+"원":"";
    const claim=money(r.amount),paid=money(r.paid),fee=money(r.deductible),vat=money(r.vat);
    const clear=r.paid>0&&paid&&r.payDate&&!(r.amount<0)&&!/반송|취소|환수|거절|반려|회수|부지급|정정|미지급|지급보류/.test(r.status);
    lines.push("AOS 업로드 "+(day||"일자 미상")+". 은행 실입금은 별도 확인. "+(r.caseMatched?"접수 건 일치.":"UN 입고 건과 동일 사고인지 미확인."));
    if(["자차","대물","자기차량손해","대물배상"].includes(r.cover))lines.push("담보 "+r.cover+".");
    if(claim)lines.push("청구액 "+claim+(r.claimDate?", 청구일 "+r.claimDate:"")+".");
    lines.push(clear?"보험사 지급액 "+paid+", 지급일 "+r.payDate+".":"지급액 또는 지급 상태 확인 필요.");
    if(r.caseMatched&&fee)lines.push("UN 기재 면책금 "+fee+". 수납 여부 미확인.");
    if(r.caseMatched&&vat)lines.push("UN 기재 부가세 "+vat+". 수납 여부 미확인. 지급액에 합산 금지.");
  }
  lines.push("작업 완료·실제 도장 부위와 판수는 이 자료로 확정할 수 없습니다.");
  return result(lines);
}

// Only a short, redacted conversation is kept in memory in this window.
function makeKgmChat({snapshot,current,user,base}){
  let history=[],key="",last=0,round=0,active=null;
  const why={
    privacy:"차량번호나 개인 정보가 포함된 문장은 전송하지 않았습니다. 차량을 먼저 선택하고 질문만 말씀해 주세요.",
    review:"짧은 문장으로 다시 질문해 주세요.",
    forbidden:"현재 Google 계정에는 AI 대화 권한이 없습니다. 상단에서 계정 변경을 눌러 허용된 계정으로 로그인해 주세요.",
    unauthorized:"로그인을 다시 확인해 주세요.",
    config:"서버의 로그인 설정을 확인해 주세요.",
    no_key:"서버에 Claude API 키가 등록되지 않았습니다.",
    key:"Claude API 키를 확인해 주세요.",
    model:"서버에서 사용 중인 Claude 모델을 확인해 주세요.",
    permission:"Claude API 키의 사용 권한을 확인해 주세요.",
    credits:"Claude API 잔액을 확인해 주세요.",
    rate:"요청이 많습니다. 잠시 후 다시 질문해 주세요.",
    busy:"앞선 답변이 정리되면 다시 말씀해 주세요.",
    timeout:"Claude 답변이 지연되고 있습니다. 잠시 후 다시 질문해 주세요.",
    service:"Claude에 연결할 수 없습니다. 잠시 후 다시 질문해 주세요."
  };
  const problem=c=>new Error(why[Object.hasOwn(why,c)?c:"service"]);
  function clear(){
    active?.abort();active=null;history=[];key="";last=0;round++;
  }
  async function chat({question,plate="",reset,summary=""},signal){
    if(!current()||!user||location.origin!=="https://kgm-seongsu.co.kr"||window.top!==window||base!=="https://trusty-crane-45.un910315-cyber.deno.net/")throw problem("unauthorized");
    if(reset||key!==plate||Date.now()-last>180000)clear();
    let pair;
    try{pair=makeChatContext(snapshot(),plate,question)}catch{throw problem("privacy")}
    const group=pair.context.startsWith("UN 한국 기준일");
    if(group&&key)clear();
    if(plate&&!group&&pair.context.startsWith("해당 차량")&&typeof summary==="string"&&summary.length<=125){
      const facts=summary.split(" · ").filter(t=>/^(?:(?:예상 면책금|지급액 \+ 예상 면책금|부가세) \d{1,3}(?:,\d{3}){0,3}원|선택한 BOLT 청구서의 외판 도장 \d{1,2}판)$/.test(t));
      if(facts.length)pair.context=(pair.context+"\n추가 확인 자료 • "+facts.join(" · ")).slice(0,1600);
    }
    active?.abort();
    const seq=++round,req=active=new AbortController();
    const abort=()=>req.abort();
    const live=()=>current()&&!document.hidden&&seq===round&&!signal?.aborted&&!req.signal.aborted;
    let expired=false;
    const timer=setTimeout(()=>{expired=true;abort()},39000);
    signal?.addEventListener("abort",abort,{once:true});
    try{
      if(!live())throw "unauthorized";
      const token=await user.getIdToken();
      if(!live()||!token)throw "unauthorized";
      const response=await fetch(new URL("/v1/chat",base),{
        method:"POST",mode:"cors",credentials:"omit",redirect:"error",
        referrerPolicy:"no-referrer",cache:"no-store",signal:req.signal,
        headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},
        body:JSON.stringify({question:pair.question,context:pair.context,history:history.slice(-6)})
      });
      if(!/^application\/json\b/i.test(response.headers.get("content-type")||"")||Number(response.headers.get("content-length"))>16384)throw "service";
      const data=await response.json();
      if(!live())throw "unauthorized";
      if(!response.ok)throw typeof data?.error==="string"?data.error:"service";
      if(typeof data?.answer!=="string"||!data.answer.trim()||data.answer.length>380)throw "service";
      key=plate;last=Date.now();
      history=[...history,{role:"user",content:pair.question},{role:"assistant",content:data.answer}].slice(-6);
      return data.answer;
    }catch(e){throw problem(expired?"timeout":typeof e==="string"?e:"service")}
    finally{
      clearTimeout(timer);signal?.removeEventListener("abort",abort);
      if(active===req)active=null;
    }
  }
  chat.clear=clear;
  return chat;
}

// Called synchronously by the host during one consented tap. This function
// owns its own audio graph. It never plays the mic or stores or sends audio.
function captureKgmQuestion({signal,onOpening,onListening,onLevel}={}){
  const hz=16000,max=15*hz,block=hz/50;
  const bytes=new Uint8Array(max*2),pcm=new DataView(bytes.buffer);
  let resolve,reject;
  const audio=new Promise((ok,fail)=>{resolve=ok;reject=fail});
  let done=false,ctx,stream,track,source,node,url;
  let startup,workletTimer,silence,limit;
  let size=0,phase=0,sum=0,power=0,noise=.002,hits=0,first=-1,last=0;
  const cancel=()=>end("cancelled");
  const failed=()=>end("capture");
  const finish=()=>end();
  function stopTracks(s){
    for(const t of s?.getTracks()||[])try{t.stop()}catch{}
  }
  function revoke(){
    clearTimeout(workletTimer);
    if(url){URL.revokeObjectURL(url);url=null}
  }
  function end(error){
    if(done)return;
    done=true;
    clearTimeout(startup);clearTimeout(silence);clearTimeout(limit);revoke();
    signal?.removeEventListener("abort",cancel);
    track?.removeEventListener?.("ended",failed);
    stopTracks(stream);
    if(node?.port){
      node.onprocessorerror=null;node.port.onmessage=null;node.port.close();
    }else if(node)node.onaudioprocess=null;
    try{source?.disconnect()}catch{}
    try{node?.disconnect()}catch{}
    try{ctx?.close()?.catch(()=>{})}catch{}
    if(!error&&(first<0||size<hz/4))error="no_speech";
    // Keep a little lead-in and final consonants, not seconds of room noise.
    if(!error){
      const start=Math.max(0,first-16*block);
      const stop=Math.min(size,last+14*block);
      resolve(bytes.slice(2*start,2*stop));
    }
    bytes.fill(0);sum=power=0;
    if(error)reject(error);
  }
  function meter(){
    const rms=Math.sqrt(power/block);
    power=0;
    const hot=rms>=Math.max(first<0?.006:.004,noise*(first<0?2.8:1.8));
    if(hot){
      if(first<0&&++hits>=3){
        first=size-3*block;clearTimeout(silence);
      }
      last=size;
    }else{
      hits=Math.max(0,hits-1);
      noise=Math.min(.018,noise*.92+rms*.08);
    }
    if(size%(2*block)===0)onLevel?.(Math.min(1,rms*8));
    if(first>=0&&size-last>=65*block)finish();
    else if(first<0&&size>=6*hz)end("no_speech");
  }
  function receive(input){
    if(done||!input?.length)return;
    // Sample intervals in common integer ticks. Carry unfinished intervals
    // across packets, including non-integral ratios such as 44.1 to 16 kHz.
    const rate=ctx.sampleRate;
    for(let i=0;i<input.length&&!done;i++){
      let left=hz;
      while(left&&!done){
        const n=Math.min(rate-phase,left);
        sum+=input[i]*n;phase+=n;left-=n;
        if(phase<rate)continue;
        const sample=Math.max(-1,Math.min(1,sum/rate));
        phase=sum=0;
        pcm.setInt16(2*size++,Math.round(sample*(sample<0?32768:32767)),true);
        power+=sample*sample;
        if(size%block===0)meter();
        if(size===max)finish();
      }
    }
  }
  async function loadWorklet(){
    if(!ctx.audioWorklet||!window.AudioWorkletNode)return false;
    try{
      // Transfer short mono packets. The default output stays silent. Stop
      // producing packets at the cap even if the UI thread becomes busy.
      const code=`
        class KgmInput extends AudioWorkletProcessor{
          constructor(){
            super();this.packet=new Float32Array(1024);this.at=0;this.left=15*sampleRate;
          }
          process(inputs){
            const mono=inputs[0][0];
            if(mono)for(let i=0;i<mono.length&&this.left>0;i++){
              this.packet[this.at++]=mono[i];
              if(--this.left===0||this.at===this.packet.length){
                this.port.postMessage(this.packet.subarray(0,this.at),[this.packet.buffer]);
                this.packet=new Float32Array(1024);this.at=0;
              }
            }
            return this.left>0;
          }
        }
        registerProcessor("kgm-input",KgmInput);`;
      url=URL.createObjectURL(new Blob([code],{type:"text/javascript"}));
      await Promise.race([ctx.audioWorklet.addModule(url),new Promise((_,fail)=>{
        workletTimer=setTimeout(fail,1200);
      })]);
      return true;
    }catch{return false}
    finally{revoke()}
  }
  function processor(loaded){
    if(loaded)try{
      const n=new window.AudioWorkletNode(ctx,"kgm-input",{
        channelCount:1,channelCountMode:"explicit",outputChannelCount:[1]
      });
      n.onprocessorerror=failed;
      n.port.onmessage=e=>{
        try{receive(e.data)}catch{failed()}finally{e.data.fill(0)}
      };
      return n;
    }catch{}
    // Legacy WebKit or a host policy blocking blob modules.
    if(!ctx.createScriptProcessor)throw "unsupported";
    const n=ctx.createScriptProcessor(1024,1,1);
    n.onaudioprocess=e=>{
      try{
        e.outputBuffer.getChannelData(0).fill(0);
        receive(e.inputBuffer.getChannelData(0));
      }catch{failed()}
    };
    return n;
  }
  async function start(){
    const Context=window.AudioContext||window.webkitAudioContext;
    if(!Context||!navigator.mediaDevices?.getUserMedia||window.isSecureContext===false)throw "unsupported";
    if(signal?.aborted)return cancel();
    signal?.addEventListener("abort",cancel,{once:true});
    startup=setTimeout(()=>end("permission_wait"),20000);
    // Both calls must start within the original gesture, before any await.
    ctx=new Context();
    if(!Number.isFinite(ctx.sampleRate)||ctx.sampleRate<8000)throw "unsupported";
    ctx.resume().catch(()=>{});
    const pending=navigator.mediaDevices.getUserMedia({
      audio:{channelCount:1,echoCancellation:true,noiseSuppression:true,autoGainControl:true},video:false
    });
    const ready=loadWorklet();
    const granted=await pending;
    // Browsers cannot cancel an open permission prompt. Release a late grant
    // immediately without ever attaching it to a recorder or graph.
    if(done){stopTracks(granted);return}
    stream=granted;
    track=stream.getAudioTracks()[0];
    if(!track||track.readyState==="ended")return failed();
    track.addEventListener?.("ended",failed,{once:true});
    onOpening?.();
    clearTimeout(startup);startup=setTimeout(()=>end("audio_wait"),5000);
    if(ctx.state!=="running")await ctx.resume();
    const loaded=await ready;
    if(done)return;
    if(ctx.state!=="running")return failed();
    source=ctx.createMediaStreamSource(stream);
    node=processor(loaded);
    node.connect(ctx.destination);source.connect(node);
    clearTimeout(startup);
    silence=setTimeout(()=>end(size?"no_speech":"audio_wait"),6000);
    limit=setTimeout(finish,15000);
    onListening?.();
  }
  start().catch(e=>{
    const name=e?.name;
    if(["NotAllowedError","PermissionDeniedError","SecurityError"].includes(name))end("permission");
    else if(e==="unsupported"||name==="NotSupportedError"||name==="NotFoundError")end("unsupported");
    else failed();
  });
  return {finish,audio};
}

// Privileged parent adapter. The frame never receives the PCM, user token or API key.
function makeKgmScribe({user,current,base,win}){
  if(window.top!==window||location.origin!=="https://kgm-seongsu.co.kr"||
     base!=="https://trusty-crane-45.un910315-cyber.deno.net/"||
     !window.isSecureContext||!navigator.mediaDevices?.getUserMedia||
     !(window.AudioContext||window.webkitAudioContext))return null;
  let active=null,disposed=false;
  function stop(){disposed=true;active?.abort()}
  function begin({event,signal,onReady,onOpening,onListening,onUploading}){
    if(disposed||!current())throw "unauthorized";
    if(active)throw "busy";
    if(!event?.isTrusted||event.currentTarget?.id!=="kgmScribe"||
       event.currentTarget.ownerDocument!==win.document)throw "gesture";
    if(signal.aborted||document.hidden||win.document.hidden)throw "cancelled";
    const ctrl=active=new AbortController();
    const end=()=>ctrl.abort();
    const hidden=()=>{if(document.hidden)end()};
    signal.addEventListener("abort",end,{once:true});
    document.addEventListener("visibilitychange",hidden);
    window.addEventListener("pagehide",end);
    let job,expired=false,timer;
    const live=()=>!disposed&&active===ctrl&&!ctrl.signal.aborted&&current()&&!document.hidden&&!win.document.hidden;
    const check=()=>{if(!live())throw "cancelled"};
    function deadline(ms){
      clearTimeout(timer);timer=setTimeout(()=>{expired=true;end()},ms);
    }
    async function recognize(){
      let audio;
      try{
        deadline(45000);
        onReady?.();
        check();
        job=captureKgmQuestion({signal:ctrl.signal,onOpening:()=>{if(live())onOpening?.()},onListening:()=>{if(live())onListening()}});
        audio=await job.audio;
        check();
        if(!(audio instanceof Uint8Array)||audio.length<8000||audio.length>480000||audio.length%2)throw "no_speech";
        onUploading();
        deadline(35000);
        const token=await user.getIdToken();
        check();if(!token)throw "unauthorized";
        const response=await fetch(new URL("/v1/voice/transcribe",base),{
          method:"POST",credentials:"omit",mode:"cors",redirect:"error",cache:"no-store",
          referrerPolicy:"no-referrer",signal:ctrl.signal,body:audio,
          headers:{"Content-Type":"application/octet-stream",Authorization:"Bearer "+token}
        });
        check();
        if(!/^application\/json\b/i.test(response.headers.get("content-type")||"")||
           Number(response.headers.get("content-length"))>8192)throw "service";
        const obj=await response.json();
        check();
        if(!response.ok)throw obj?.error==="permission"?"scope":typeof obj?.error==="string"?obj.error:"service";
        if(typeof obj?.text!=="string"||!obj.text.trim()||obj.text.length>500)throw "no_speech";
        return obj.text.trim();
      }catch(err){
        throw expired?"timeout":ctrl.signal.aborted?"cancelled":typeof err==="string"?err:"service";
      }finally{
        clearTimeout(timer);signal.removeEventListener("abort",end);
        document.removeEventListener("visibilitychange",hidden);
        window.removeEventListener("pagehide",end);
        if(audio instanceof Uint8Array)audio.fill(0);
        if(active===ctrl)active=null;
      }
    }
    const result=recognize();
    return {result,finish:()=>{if(live())job?.finish()}};
  }
  begin.stop=stop;
  return begin;
}
