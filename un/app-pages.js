// 페이지 전환·UI 핸들러 (un-v2 리팩토링 3단계)

  // ── 미니 확인 모달 (브라우저 confirm() 대체) ──
  window._confirm = function(msg, yesLabel, noLabel) {
    return new Promise(function(resolve) {
      var modal = document.getElementById('miniConfirmModal');
      var msgEl  = document.getElementById('miniConfirmMsg');
      var yesBtn = document.getElementById('miniConfirmYes');
      var noBtn  = document.getElementById('miniConfirmNo');
      if (!modal || !msgEl || !yesBtn || !noBtn) { resolve(window.confirm(msg)); return; }
      msgEl.textContent = msg;
      yesBtn.textContent = yesLabel || '확인';
      noBtn.textContent  = noLabel  || '취소';
      modal.classList.add('open');
      document.body.style.overflow = 'hidden';
      function done(val) {
        yesBtn.removeEventListener('click', onYes);
        noBtn.removeEventListener('click', onNo);
        modal.classList.remove('open');
        document.body.style.overflow = '';
        resolve(val);
      }
      function onYes() { done(true); }
      function onNo()  { done(false); }
      yesBtn.addEventListener('click', onYes);
      noBtn.addEventListener('click', onNo);
    });
  };

  // PAGE SWITCH
  function switchPage(name) {
    if(!window._canAccessPage || !window._canAccessPage(name)){if(window.showNotif)window.showNotif('접근 권한이 없습니다.',true);return;}
    if (name === 'reservation' && window._userRole !== 'admin') { console.warn('예약 현황판 접근 차단'); return; }
    document.body.setAttribute('data-page', name);
    document.querySelectorAll('.page').forEach(p=>p.classList.remove('active'));
    document.querySelectorAll('.nav-tab').forEach(t=>t.classList.remove('active'));
    var el = document.getElementById('page-'+name);
    if(el) el.classList.add('active');
    var opsGroup = document.getElementById('opsNavGroup');
    if (opsGroup && ['list','status','complete','out','reservation','opscalendar'].indexOf(name) >= 0) {
      opsGroup.classList.add('nav-group-open', 'active');
    } else if (opsGroup) {
      opsGroup.classList.remove('active');
    }
    var tabEls = document.querySelectorAll('.nav-tab');
    tabEls.forEach(function(t){
      var pg = t.getAttribute('onclick');
      if(pg) { var m = pg.match(/switchPage\('(.+?)'\)/); if(m && m[1]===name) t.classList.add('active'); }
    });
    try {
      if (name==='list' && window._renderList) window._renderList();
      if (name==='status' && window.renderDashboard) window.renderDashboard();
      if (name==='dashboard' && window._renderAosDashboardStrip) window._renderAosDashboardStrip();
      if (name==='carboard' && window._renderCarBoard) window._renderCarBoard();
      if (name==='carprogress' && window._renderCarProgress) window._renderCarProgress();
      if (name==='complete' && window._renderComplete) window._renderComplete();
      if (name==='out' && window._renderOut) window._renderOut();
      if (name==='usermgmt') { if(window.loadUserMgmt) window.loadUserMgmt(); if(window._renderOrgChart) window._renderOrgChart(); }
      if (name==='leave' && window._renderLeave) window._renderLeave();
      if (name==='board') { if(window._renderBoardNotices) window._renderBoardNotices(); if(window._renderBoard) window._renderBoard(); if(window._renderCalendar) window._renderCalendar(); }
      if (name==='insurance' && window._renderInsurance) window._renderInsurance();
      if (name==='vendors' && window._renderVendors) window._renderVendors();
      if (name==='repairguide' && window._mountRepairGuide) window._mountRepairGuide();
      if (name==='custrequests' && window._mountCustRequests) window._mountCustRequests();
      if (name==='bizlookup' && window._mountBizLookup) window._mountBizLookup();
      if (name==='reservation' && window._renderReservationBoard) window._renderReservationBoard();
      if (name==='opscalendar' && window._renderOpsCalendar) window._renderOpsCalendar();
      if (name==='maintenance' && window._renderMaintenanceBoard) window._renderMaintenanceBoard();
      if (name==='blacklist' && window._renderBlacklist) window._renderBlacklist();
      if (name==='sales') { if(window._renderSalesReport) window._renderSalesReport(); if(window._renderAosReport) window._renderAosReport(); }
    } catch(e) {
      console.error('switchPage 에러 [' + name + ']:', e);
    }
  }

  function toggleOpsNav() {
    var group = document.getElementById('opsNavGroup');
    if (group) group.classList.toggle('nav-group-open');
  }
  window.toggleOpsNav = toggleOpsNav;

  // 키보드로도 메뉴와 차량번호를 열 수 있게 (Tab으로 이동, Enter/Space로 실행)
  document.querySelectorAll('.nav-tab').forEach(function(t){
    t.setAttribute('tabindex', '0');
    t.setAttribute('role', 'button');
  });
  document.addEventListener('keydown', function(e){
    if (e.key !== 'Enter' && e.key !== ' ') return;
    var t = e.target;
    if (!t || !t.matches || !t.matches('.nav-tab[role="button"], .car-num[role="button"]')) return;
    e.preventDefault();
    t.click();
  });
  // 왼쪽 메뉴: 바로가기(카톡·EPC·볼트·홈페이지)와 날짜를 메뉴 목록 아래로 옮겨 메뉴와 겹치지 않게 한다
  (function(){
    var nav = document.querySelector('.nav-tabs');
    if (!nav) return;
    var before = nav.querySelector('.account-settings');
    ['.sidebar-links', '.sidebar-status'].forEach(function(sel){
      var el = document.querySelector(sel);
      if (el && el.parentElement !== nav) nav.insertBefore(el, before);
    });
  })();
  // 팝업(.modal-overlay): 화면읽기 프로그램에 대화상자로 알리고, 열리면 안으로 포커스를 옮기고,
  // Tab이 팝업 밖으로 새지 않게 하고, 닫히면 열기 전에 있던 곳으로 포커스를 돌려준다
  (function(){
    var FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]):not([type="hidden"]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';
    var stack = [];
    function visibleItems(m){
      return Array.prototype.filter.call(m.querySelectorAll(FOCUSABLE), function(el){ return el.offsetParent !== null; });
    }
    document.querySelectorAll('.modal-overlay').forEach(function(m, i){
      m.setAttribute('role', 'dialog');
      m.setAttribute('aria-modal', 'true');
      var title = m.querySelector('.modal-title');
      if (title) {
        if (!title.id) title.id = (m.id || 'modal' + i) + '-title';
        m.setAttribute('aria-labelledby', title.id);
      }
      new MutationObserver(function(){
        var open = m.classList.contains('open');
        var at = stack.findIndex(function(s){ return s.modal === m; });
        if (open && at < 0) {
          stack.push({ modal: m, back: document.activeElement });
          if (!m.contains(document.activeElement)) {
            var first = visibleItems(m)[0];
            if (first) first.focus({ preventScroll: true });
          }
        } else if (!open && at >= 0) {
          var back = stack.splice(at, 1)[0].back;
          if (back && back.focus && document.contains(back)) back.focus({ preventScroll: true });
        }
      }).observe(m, { attributes: true, attributeFilter: ['class'] });
    });
    document.addEventListener('keydown', function(e){
      if (e.key !== 'Tab' || !stack.length) return;
      var m = stack[stack.length - 1].modal;
      var items = visibleItems(m);
      if (!items.length) return;
      var first = items[0], last = items[items.length - 1];
      if (e.shiftKey && (document.activeElement === first || !m.contains(document.activeElement))) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && (document.activeElement === last || !m.contains(document.activeElement))) { e.preventDefault(); first.focus(); }
    });
  })();
  // 휴대폰 한 줄 메뉴: 선택한 메뉴가 화면 밖에 있으면 보이는 곳으로 밀어 준다
  document.addEventListener('click', function(e){
    var t = e.target && e.target.closest ? e.target.closest('.nav-tab') : null;
    if (!t || window.innerWidth > 900) return;
    setTimeout(function(){
      var a = document.querySelector('.nav-tab.active:not(.nav-parent)') || t;
      if (a.scrollIntoView) a.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }, 0);
  });

  // DATE
  function updateDate() {
    const now = new Date();
    const days = ['일','월','화','수','목','금','토'];
    const label = `${now.getFullYear()}.${String(now.getMonth()+1).padStart(2,'0')}.${String(now.getDate()).padStart(2,'0')} (${days[now.getDay()]})`;
    const dateDisplay = document.getElementById('dateDisplay');
    const dashboardDateDisplay = document.getElementById('dashboardDateDisplay');
    if (dateDisplay) dateDisplay.textContent = label;
    if (dashboardDateDisplay) dashboardDateDisplay.textContent = label;
  }
  updateDate();
  setInterval(updateDate, 60000);
  (function initActivePageFlag(){
    var active = document.querySelector('.page.active');
    if (active) document.body.setAttribute('data-page', active.id.replace('page-', ''));
  })();

  // CLOSE MODAL ON OVERLAY CLICK
  // formModal은 백드롭 클릭으로 닫지 않음 — 입력 중 실수로 작업 날아가는 사고 방지.
  // 닫으려면 ✕ 버튼 또는 취소 버튼 사용.
  document.getElementById('locPickerModal').addEventListener('click', function(e) {
    if (e.target === this) this.classList.remove('open');
  });
  document.getElementById('statusPickerModal').addEventListener('click', function(e) {
    if (e.target === this) this.classList.remove('open');
  });
  document.getElementById('detailModal').addEventListener('click', function(e) {
    if (e.target === this) this.classList.remove('open');
  });
  document.getElementById('insDetailModal').addEventListener('click', function(e) {
    if (e.target === this) closeInsDetail();
  });
  var _insMo = document.getElementById('insuranceModal');
  if (_insMo) _insMo.addEventListener('click', function(e) {
    if (e.target === this) this.classList.remove('open');
  });
  var _photoMo = document.getElementById('photoModal');
  if (_photoMo) _photoMo.addEventListener('click', function(e) {
    if (e.target === this) this.classList.remove('open');
  });
  // 공지 작성 모달은 백드롭 클릭으로 닫지 않음 (실수 방지). 팝업은 백드롭 클릭 시 닫음.
  var _ntcPop = document.getElementById('noticePopupModal');
  if (_ntcPop) _ntcPop.addEventListener('click', function(e) {
    if (e.target === this) window._closeBoardNoticePopup && window._closeBoardNoticePopup(false);
  });

  // ── 매출 보고 POS 키패드 모달 ──
  (function() {
    var SK = { cat: null, value: '' };
    var WON_QUICK = [{l:'+1만',d:10000},{l:'+10만',d:100000},{l:'+100만',d:1000000}];
    var CFG = {
      // 일일 매출 보고 항목 (report:true → 즉시 저장 안 함, 카드만 갱신 후 저장 버튼으로 일괄 저장)
      w_labor:  { label: '보증 공임',     color: '#fbbf24', unit: '원', max: 9999999999, report: true, quick: WON_QUICK },
      w_parts:  { label: '보증 부품',     color: '#fbbf24', unit: '원', max: 9999999999, report: true, quick: WON_QUICK },
      f_labor:  { label: '기능 공임',     color: '#34d399', unit: '원', max: 9999999999, report: true, quick: WON_QUICK },
      f_parts:  { label: '기능 부품',     color: '#34d399', unit: '원', max: 9999999999, report: true, quick: WON_QUICK },
      d_labor:  { label: '파손+보험 공임', color: '#ef4444', unit: '원', max: 9999999999, report: true, quick: WON_QUICK },
      d_parts:  { label: '파손+보험 부품', color: '#ef4444', unit: '원', max: 9999999999, report: true, quick: WON_QUICK },
      received: { label: '총 수납금계',   color: '#38bdf8', unit: '원', max: 9999999999, report: true, quick: [{l:'+10만',d:100000},{l:'+100만',d:1000000},{l:'+1000만',d:10000000}] },
      kgm:      { label: 'KGM 정비 대수', color: '#ff8787', unit: '대', max: 999,        report: true, quick: [{l:'+1',d:1},{l:'+5',d:5},{l:'+10',d:10}] },
      // 매달 보고 (즉시 저장)
      deposit:  { label: '이달 보증',     color: '#fbbf24', unit: '원', max: 999999999,  quick: [{l:'+10만',d:100000},{l:'+100만',d:1000000},{l:'+1000만',d:10000000}] }
    };
    var INPUT_ID = { deposit:'deposit-input' };

    function fmtDisp() {
      var n = parseInt(SK.value || '0', 10) || 0;
      var c = CFG[SK.cat]; if (!c) return '0';
      return c.unit === '대' ? (n.toLocaleString('ko-KR') + '대') : ('₩' + n.toLocaleString('ko-KR'));
    }
    function clamp() {
      var n = parseInt(SK.value || '0', 10) || 0;
      var c = CFG[SK.cat]; if (!c) return;
      if (n > c.max) n = c.max;
      if (n < 0) n = 0;
      SK.value = n > 0 ? String(n) : '';
    }
    function refresh() {
      var disp = document.getElementById('skDisplay');
      if (disp) disp.textContent = fmtDisp();
    }

    window.openSalesKeypad = function(cat) {
      var c = CFG[cat]; if (!c) return;
      SK.cat = cat; SK.value = '';
      var overlay = document.getElementById('salesKeypadOverlay');
      var title   = document.getElementById('skModalTitle');
      var dot     = document.getElementById('skModalDot');
      var quick   = document.getElementById('skQuick');
      if (title) title.textContent = c.label;
      if (dot)   dot.style.background = c.color;
      if (quick) {
        quick.innerHTML = c.quick.map(function(q){
          return '<button type="button" data-add="'+q.d+'">'+q.l+'</button>';
        }).join('') + '<button type="button" class="sk-quick-clear" data-act="clear">지움</button>';
      }
      refresh();
      if (overlay) overlay.classList.add('open');
      document.body.style.overflow = 'hidden';
    };

    window.closeSalesKeypad = function() {
      var overlay = document.getElementById('salesKeypadOverlay');
      if (overlay) overlay.classList.remove('open');
      document.body.style.overflow = '';
      SK.cat = null; SK.value = '';
    };

    window.salesKeypadClear = function() { SK.value = ''; refresh(); };

    window.salesKeypadSave = function() {
      if (!SK.cat) return;
      var c = CFG[SK.cat];
      clamp();
      // 일일 매출 보고 항목 — 카드·hidden만 갱신, 저장은 별도 버튼
      if (c && c.report) {
        var n = parseInt(SK.value || '0', 10) || 0;
        var hid = document.getElementById('si-' + SK.cat);
        if (hid) hid.value = String(n);
        var card = document.getElementById('sv-' + SK.cat);
        if (card) card.textContent = c.unit === '대'
          ? (n.toLocaleString('ko-KR') + '대')
          : ('₩' + n.toLocaleString('ko-KR'));
        if (window._refreshSalesReportTotals) window._refreshSalesReportTotals();
        window.closeSalesKeypad();
        return;
      }
      // 매달 보고(deposit 등) — 즉시 저장
      var inp = document.getElementById(INPUT_ID[SK.cat]);
      if (!inp) { window.closeSalesKeypad(); return; }
      inp.value = SK.value || '0';
      var saveBtn = document.querySelector('.sk-save');
      if (saveBtn) saveBtn.disabled = true;
      try {
        if (SK.cat === 'deposit' && window._depositSave) window._depositSave();
      } catch(_) {}
      setTimeout(function(){
        if (saveBtn) saveBtn.disabled = false;
        window.closeSalesKeypad();
      }, 400);
    };

    document.addEventListener('click', function(e) {
      if (!SK.cat) return;
      var key = e.target.closest('.sk-key');
      if (key) {
        var d = key.getAttribute('data-d');
        var act = key.getAttribute('data-act');
        if (act === 'back') {
          SK.value = SK.value.slice(0, -1);
        } else if (d != null) {
          var raw = (SK.value || '') + d;
          raw = raw.replace(/^0+(?=\d)/, '');
          if (raw.length > 12) raw = raw.slice(0, 12);
          SK.value = raw;
        }
        clamp(); refresh(); return;
      }
      var q = e.target.closest('#skQuick button');
      if (q) {
        var qact = q.getAttribute('data-act');
        if (qact === 'clear') {
          SK.value = '';
        } else {
          var add = parseInt(q.getAttribute('data-add'), 10) || 0;
          var cur = parseInt(SK.value || '0', 10) || 0;
          SK.value = String(cur + add);
        }
        clamp(); refresh();
      }
    });

    document.addEventListener('keydown', function(e) {
      var overlay = document.getElementById('salesKeypadOverlay');
      if (!overlay || !overlay.classList.contains('open')) return;
      if (e.key === 'Escape') { window.closeSalesKeypad(); return; }
      if (e.key === 'Enter')  { window.salesKeypadSave(); return; }
      if (e.key === 'Backspace') {
        SK.value = SK.value.slice(0, -1); clamp(); refresh(); e.preventDefault(); return;
      }
      if (/^[0-9]$/.test(e.key)) {
        var raw = (SK.value || '') + e.key;
        raw = raw.replace(/^0+(?=\d)/, '');
        if (raw.length > 12) raw = raw.slice(0, 12);
        SK.value = raw; clamp(); refresh();
      }
    });
  })();

  // ── 날짜 칸: 칸 어디를 눌러도 달력이 열리게 (CSS로 안 되는 브라우저 대비) ──
  document.addEventListener('click', function(e) {
    var el = e.target;
    if (!el || el.tagName !== 'INPUT' || el.type !== 'date' || el.readOnly || el.disabled) return;
    if (typeof el.showPicker === 'function') { try { el.showPicker(); } catch (err) {} }
  });
