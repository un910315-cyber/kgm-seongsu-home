(function(global){
  'use strict';
  const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const date=value=>value?new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',year:'numeric',month:'long',day:'numeric',weekday:'short'}).format(new Date(value+'T12:00:00+09:00')):'담당자 확인 중';
  const time=value=>new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',dateStyle:'medium',timeStyle:'short'}).format(new Date(value));
  // 예상 출고: 기간이면 「약 1~2주」+(안내 기준일), 「부품 입고 후 안내」면 다시 안내 문구, 날짜면 지금처럼. 예전 안내(날짜만)도 그대로.
  const basisText=value=>{const t=Number(value);return Number.isFinite(t)&&t>0?new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',month:'long',day:'numeric'}).format(new Date(t))+' 안내 기준':'';};
  function delivery(s){
    const range=s.expectedDeliveryRange||'',note='부품 수급과 수리 진행 상황에 따라 달라질 수 있습니다.',changed=s.deliveryChanged?'<div class="rg-sub">출고 일정이 변경되어 새로 안내드립니다.</div>':'';
    if(range==='부품 입고 후 안내')return {label:'예상 출고',value:'<span style="word-break:keep-all">부품 입고 후 다시 안내드립니다</span>',html:true,sub:changed+'<div class="rg-sub">부품이 입고되면 담당자가 출고 일정을 다시 안내드립니다.</div>'};
    if(range){const basis=basisText(s.deliveryBasis);return {label:'예상 출고',value:(global.KgmRepairMessage.rangeText(range)||range)+(basis?' <small class="rg-basis" style="font-size:.58em;font-weight:500;opacity:.75;white-space:nowrap">('+escape(basis)+')</small>':''),sub:changed+'<div class="rg-sub">'+note+'</div>',html:true};}
    return {label:'예상 출고일',value:date(s.expectedDeliveryDate),sub:changed+'<div class="rg-sub">'+note+'</div>'};
  }
  function message(snapshot){return global.KgmRepairMessage.text(snapshot);}
  function render(target,view,{preview=false,demo=false,onFile=()=>{},onConfirm=()=>{},onRequest=()=>{},onClose=()=>{}}={}){
    const s=view.snapshot,eta=delivery(s),plaza=s.kind==='plaza';
    if(parent!==window)parent.postMessage({type:'kgm-repair-focus'},location.origin);
    const documents=demo?'<div class="rg-example"><div class="rg-document-label">견적서 예시</div><div><span>부품</span><span>450,000원</span></div><div><span>수리 공임</span><span>750,000원</span></div><div class="rg-total"><strong>합계 <small>부가세 포함</small></strong><strong>1,320,000원</strong></div><p class="rg-sub">검수용 가상 견적이며 실제 고객 자료가 아닙니다.</p></div>':s.files.map((f,i)=>`<div class="rg-file"><div class="rg-file-icon" aria-hidden="true">${f.type==='application/pdf'?'PDF':'IMG'}</div><div class="rg-file-info"><strong>견적서${s.files.length>1?' '+(i+1):''}</strong><span>${escape(f.name)}</span></div><button type="button" data-file="${escape(f.id)}">견적서 보기 <span aria-hidden="true">↗</span></button></div>`).join('');
    target.innerHTML=`<div class="rg-shell rg-customer"><header class="rg-header"><div class="rg-brand"><span class="rg-wordmark">KGM</span><span class="rg-brand-divider"></span><span>성수서비스센터</span></div><div class="rg-header-caption">SERVICE INFORMATION</div><h1>${plaza?'프라자 입고 안내':'입고 및 수리 안내'}</h1><p>${plaza?'요청하신 차량이 입고되었습니다.':'고객님의 차량, 꼼꼼하게 살피겠습니다.'}</p></header><main class="rg-body"><div class="rg-mode"><span class="rg-badge">${preview?'직원 미리보기 · 기록 생성 안 됨':demo?'검수용 예시 · 실제 차량 아님':view.mode==='live'?(plaza?'프라자 입고 안내':'차량 수리 안내'):'테스트 안내'}</span></div><section class="rg-vehicle"><div class="rg-eyebrow">${plaza?'입고 차량':'고객님의 차량'}</div><h2>${escape(s.vehicle.carNum)}</h2><div class="rg-vehicle-meta"><span>${escape(s.vehicle.carModel)}</span><span>${plaza?escape(s.plazaName||'')+' 담당자님':escape(s.vehicle.name)+' 고객님'}</span></div></section>${plaza?'<section class="rg-date"><div class="rg-date-label">견적금액 (부가세 포함)</div><strong>'+escape(global.KgmRepairMessage.amountText(s.amount))+'원</strong><div class="rg-sub">수리 중 추가 작업이 생기면 별도로 안내드리겠습니다.</div></section>':''}<section class="rg-date"><div class="rg-date-label"><span class="rg-calendar" aria-hidden="true">▦</span> ${eta.label}</div><strong>${eta.html?eta.value:escape(eta.value)}</strong>${eta.sub}</section><section class="rg-section"><div class="rg-section-title"><h2>견적서 확인</h2><span>01</span></div><p class="rg-section-intro">수리 항목과 금액을 확인해주세요.</p>${documents}</section>${plaza?'':`<section class="rg-section"><div class="rg-section-title"><h2>수리 안내</h2><span>02</span></div><div class="rg-copy">${escape(s.notice)}</div></section><section class="rg-section rg-request"><div class="rg-section-title"><h2>요청사항</h2><span>03</span></div><p class="rg-request-lead">추가 안내나 전화를 원하시면 요청사항에 내용을 적어주세요. 확인 후 전화드리겠습니다.</p><textarea aria-label="요청사항" id="rg-request-text" rows="4" maxlength="500" placeholder="궁금하신 점이나 요청하실 내용을 적어주세요."></textarea><button type="button" data-request>요청사항 보내기</button><p class="rg-request-status" role="status"></p></section>`}<div class="rg-contact"><div><span>${plaza?'궁금한 점이 있으신가요?':'급하신 경우 전화 주세요'}</span><strong>${escape(s.center)}</strong></div><div class="rg-contact-numbers"><a href="tel:${escape(String(s.centerPhone).replace(/[^0-9+]/g,''))}"><span>담당자 윤유현 부장</span>${escape(s.centerPhone)} ↗</a><a href="tel:024655582"><span>서비스센터 대표전화</span>02-465-5582 ↗</a></div></div><div class="rg-response"></div><footer class="rg-footer">KGM 성수서비스센터<span>고객님의 안전한 일상으로 함께합니다.</span></footer></main></div>`;

    const response=target.querySelector('.rg-response');
    if(plaza){target.querySelectorAll('[data-file]').forEach(b=>b.onclick=()=>onFile(s.files.find(f=>f.id===b.dataset.file)));return;}
    response.innerHTML='<div class="rg-actions"><button type="button" class="rg-primary" data-confirm>확인하고 닫기</button></div>';
    let sendRequest;
    const confirm=response.querySelector('[data-confirm]');
    const status=document.createElement('p');status.setAttribute('role','status');response.append(status);
    // 확인 시각은 그대로 기록하고 창을 닫는다. 기종에 따라 닫히지 않으면 안내 문구와 닫기 버튼이 남는다.
    let done=false;
    function completed(value){done=true;confirm.textContent='닫기';confirm.disabled=false;status.textContent='확인되었습니다. 창을 닫으셔도 됩니다. (확인 일시: '+time(value.created)+')';}
    if(view.confirmation)completed(view.confirmation);
    confirm.onclick=async()=>{
      if(preview){target.closest('dialog')?.close();return;}
      if(demo){confirm.textContent='확인했습니다';return;}
      confirm.disabled=true;
      // 요청사항을 적어 두고 확인만 누른 경우에도 적은 글을 먼저 보낸다. 못 보냈으면 확인을 마치지 않는다.
      if(!await sendRequest(true)){status.textContent='요청사항을 보내지 못했습니다. 다시 눌러주세요.';confirm.disabled=false;return;}
      try{if(!done)completed(await onConfirm());confirm.disabled=false;setTimeout(onClose,700);}catch(e){status.textContent=e.message||'저장하지 못했습니다. 다시 눌러주세요.';confirm.disabled=false;}
    };
    target.querySelectorAll('[data-file]').forEach(b=>b.onclick=()=>onFile(s.files.find(f=>f.id===b.dataset.file)));
    sendRequest=mountRequest(target.querySelector('.rg-request'),{sample:preview||demo,onRequest});
  }
  // 요청사항: 적지 않아도 되고 확인 버튼과 따로 움직인다. 같은 글을 다시 눌러도 한 번만 접수되도록 요청 번호를 유지한다.
  function mountRequest(section,{sample,onRequest}){
    const input=section.querySelector('textarea'),button=section.querySelector('[data-request]'),status=section.querySelector('[role=status]');let key='',sentText='';
    const say=(text,bad)=>{status.textContent=text;status.classList.toggle('rg-error',!!bad);};
    const send=async optional=>{
      if(button.disabled)return false;
      const text=input.value.trim();if(!text){if(optional)return true;say('요청사항을 적어주세요.',true);input.focus();return false;}
      if(sample){say('미리보기에서는 실제로 보내지지 않습니다.');return true;}
      if(!key||sentText!==text){key=Array.from(global.crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');sentText=text;}
      button.disabled=input.disabled=true;say('보내는 중입니다.');
      try{const saved=await onRequest({text,requestKey:key});key='';input.value='';say('요청사항이 접수되었습니다. 확인 후 연락드리겠습니다. ('+time(saved.created)+')');return true;}
      catch(e){say(e.message||'보내지 못했습니다. 다시 눌러주세요.',true);return false;}
      finally{button.disabled=input.disabled=false;}
    };
    button.onclick=()=>send(false);return send;
  }
  const scriptUrl=global.document?.currentScript?.src;
  function showFile(file,url){
    if(parent!==window)parent.postMessage({type:'kgm-repair-focus'},location.origin);
    const dialog=document.createElement('dialog'),close=document.createElement('button');let dispose,closed=false;
    close.className='rg-close';close.textContent='닫기';dialog.append(close);
    if(file.type==='application/pdf'){
      const host=document.createElement('div'),download=document.createElement('a');host.className='rg-pdf-host';host.textContent='견적서를 불러오는 중…';
      download.href=url;download.download=file.name;download.textContent='견적서 파일 내려받기';download.className='rg-pdf-download';dialog.append(host,download);
      import(new URL('pdf-viewer.js?v=v173-2026-10-15',new URL('.',scriptUrl)).href).then(module=>{if(closed)return;host.textContent='';dispose=module.mountPdf(host,url);}).catch(()=>{if(!closed)host.textContent='미리보기를 불러오지 못했습니다. 파일을 내려받아 확인해주세요.';});
    }else{const image=document.createElement('img');image.className='rg-image';image.alt=file.name;image.src=url;dialog.append(image);}
    document.body.append(dialog);close.onclick=()=>dialog.close();dialog.onclose=()=>{closed=true;dispose?.();if(url.startsWith('blob:'))URL.revokeObjectURL(url);dialog.remove();};dialog.showModal();
  }
  global.KgmRepairUI={escape,date,time,message,render,showFile,delivery};
})(window);
