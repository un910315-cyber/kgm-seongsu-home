// KGM 성수 내부 페이지 — 메인 모듈 (un-v2 리팩토링 2단계)
// Firebase 초기화 + 인증 + 거래·연차·게시판·블랙리스트 등 메인 로직

  import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js";
  import { getDatabase, ref, onValue, push, update, remove, set, get, runTransaction, query, orderByKey, limitToLast } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-database.js";
  import { getFirestore, collection, doc, setDoc, getDoc, getDocs, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";
  import { getAuth, signInWithPopup, signInWithRedirect, getRedirectResult, GoogleAuthProvider, onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js";
  import { getStorage, ref as sRef, uploadBytes, getDownloadURL, deleteObject, listAll } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-storage.js";

  const firebaseConfig = {
    apiKey: "AIzaSyDkXYh2P-EJPf2A_jwq2Kk2gDs0ZFdMP2M",
    authDomain: "unmotors.firebaseapp.com",
    databaseURL: "https://unmotors-default-rtdb.firebaseio.com",
    projectId: "unmotors",
    storageBucket: "unmotors.firebasestorage.app",
    messagingSenderId: "1065890938470",
    appId: "1:1065890938470:web:d6d1c3503322fd1d9eb7a7",
    measurementId: "G-HG4L33W4KT"
  };

  const app = initializeApp(firebaseConfig);
  const db = getDatabase(app);
  const fsd = getFirestore(app);
  const auth = getAuth(app);
  // (setPersistence 블록 제거 — Firebase 기본 persistence 사용으로 되돌림)
  const provider = new GoogleAuthProvider();
  const storage = getStorage(app);
  getRedirectResult(auth).catch(function(e){
    var btn = document.getElementById('googleLoginBtn');
    var err = document.getElementById('loginError');
    if (btn) { btn.style.pointerEvents=''; btn.style.opacity=''; }
    if (err && e && e.message) {
      err.textContent = '로그인 실패: ' + e.message;
      err.style.display = 'block';
    }
  });
  const LOCAL_DASHBOARD_PREVIEW =
    new URLSearchParams(location.search).get('preview') === 'dashboard' &&
    ['127.0.0.1', 'localhost', ''].includes(location.hostname);
  // Storage 헬퍼 전역 노출 (사진 업로드/조회/삭제 로직에서 사용)
  window._storage = storage;
  window._sRef = sRef;
  window._uploadBytes = uploadBytes;
  window._getDownloadURL = getDownloadURL;
  window._deleteObject = deleteObject;
  window._listAll = listAll;

  // HTML escape (XSS 방지)
  function esc(str) {
    if (!str) return '';
    return String(str).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
  }
  window.esc = esc;

  function renderLocalDashboardPreview() {
    document.body.classList.add('dashboard-preview');
    window._userRole = 'admin';
    window._userEmail = 'preview@local';
    window._userName = 'Preview';
    document.body.style.overflow = '';
    const loginScreen = document.getElementById('loginScreen');
    const loadingScreen = document.getElementById('loadingScreen');
    if (loginScreen) loginScreen.style.display = 'none';
    if (loadingScreen) loadingScreen.style.display = 'none';
    document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
    const dash = document.getElementById('page-dashboard');
    if (dash) dash.classList.add('active');
    document.querySelectorAll('.nav-tab').forEach(tab => { tab.style.display = ''; });

    const setText = (id, value) => {
      const el = document.getElementById(id);
      if (el) el.textContent = value;
    };
    setText('stat-total', '22');
    setText('stat-wait', '7');
    setText('stat-repair', '5');
    setText('stat-done', '6');
    setText('stat-today', '7');
    setText('stat-kgm-today', '7');
    setText('stat-kgm-week', '24');
    setText('stat-kgm-month', '86');
    setText('kgm-daily-avg', '4.3');
    setText('kgm-week-diff', '+6대 ↑');
    setText('daily-report-date', '05/18 기준');

    const spark = (id, values, color) => {
      const el = document.getElementById(id);
      if (!el) return;
      const max = Math.max(1, ...values);
      const pts = values.map((v, i) => {
        const x = 6 + i * (188 / (values.length - 1));
        const y = 30 - (v / max * 22);
        return { x, y };
      });
      const line = pts.map((p, i) => (i ? 'L' : 'M') + p.x.toFixed(1) + ' ' + p.y.toFixed(1)).join(' ');
      el.innerHTML = '<svg viewBox="0 0 204 34" preserveAspectRatio="none" style="width:100%;height:100%;display:block;">'
        + '<path d="'+line+'" fill="none" stroke="'+color+'" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>'
        + '<circle cx="'+pts[pts.length-1].x+'" cy="'+pts[pts.length-1].y+'" r="3.5" fill="'+color+'"/>'
        + '</svg>';
    };
    spark('daily-parts-spark', [0,2,1,3,5,4,6,7,5,8,9,8,10,9], '#fb923c');
    spark('daily-function-spark', [1,1,2,3,2,4,3,5,6,5,7,7,8,8], '#34d399');
    spark('deposit-spark', [3,4,3,5,6,8], '#fbbf24');

    const chart = document.getElementById('kgmIntakeChart');
    if (chart) {
      const values = [4,6,9,14,11,7,16,8,10,12,14,18,15,6];
      const max = Math.max(...values);
      const pts = values.map((v, i) => ({ x: 38 + i * 52, y: 136 - (v / max * 104), v }));
      const line = pts.map((p, i) => (i ? 'L' : 'M') + p.x + ' ' + p.y).join(' ');
      const area = line + ' L ' + pts[pts.length-1].x + ' 148 L ' + pts[0].x + ' 148 Z';
      chart.innerHTML = '<svg viewBox="0 0 760 190" preserveAspectRatio="none" style="width:100%;height:185px;display:block;">'
        + '<defs><linearGradient id="previewArea" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#8b5cf6" stop-opacity=".45"/><stop offset="100%" stop-color="#8b5cf6" stop-opacity=".02"/></linearGradient></defs>'
        + '<line x1="30" y1="148" x2="736" y2="148" stroke="rgba(255,255,255,.06)" stroke-dasharray="3,3"/>'
        + '<line x1="30" y1="92" x2="736" y2="92" stroke="rgba(255,255,255,.06)" stroke-dasharray="3,3"/>'
        + '<path d="'+area+'" fill="url(#previewArea)"/>'
        + '<path d="'+line+'" fill="none" stroke="#8b5cf6" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>'
        + pts.map((p, i) => '<circle cx="'+p.x+'" cy="'+p.y+'" r="4" fill="#a78bfa" stroke="#111827" stroke-width="2"/><text x="'+p.x+'" y="172" text-anchor="middle" font-size="10" fill="#94a3b8">'+(i+5)+'</text>').join('')
        + '</svg>';
    }

    renderCumulativeSalesChart({
      weeks: [
        { label: '1주', value: 3200000 },
        { label: '2주', value: 4800000 },
        { label: '3주', value: 4100000 },
        { label: '4주', value: 6540000 }
      ],
      months: [
        { label: '2월', value: 14200000 },
        { label: '3월', value: 16800000 },
        { label: '4월', value: 15500000 },
        { label: '5월', value: 18640000 }
      ],
      partsAmount: 11820000,
      functionAmount: 6820000,
      depositAmount: 4800000,
      totalText: '18,640,000원',
      partsText: '11,820,000원',
      functionText: '6,820,000원'
    });

    const statsChart = document.getElementById('stats-chart');
    if (statsChart) {
      const months = [20,27,12,9,14,10,18,20,19,28,17,8,6,9,26,11,16,19,18,10,26,7,19,12,23,6,11,18,28,4,24];
      const max = Math.max(...months);
      statsChart.innerHTML = months.map((v, i) => {
        const h = Math.max(4, Math.round(v / max * 120));
        return '<div style="flex:1;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;gap:5px;">'
          + '<div style="width:100%;height:'+h+'px;border-radius:4px 4px 2px 2px;background:linear-gradient(180deg,#8b5cf6,#4c1d95);box-shadow:0 0 18px rgba(139,92,246,.18);"></div>'
          + (i % 2 === 0 ? '<div style="font-size:10px;color:#8b95a8;">'+(i+1)+'</div>' : '<div style="height:12px;"></div>')
          + '</div>';
      }).join('');
    }
  }

  // 막대그래프 렌더 — 주차별·월별 공용
  function _renderSalesBars(el, items, emptyMsg) {
    if (!el) return;
    if (!items.length || items.every(x => !(Number(x.value) > 0))) {
      el.innerHTML = '<div class="cum-week-empty">' + emptyMsg + '</div>';
      return;
    }
    const mx = Math.max(1, ...items.map(x => Number(x.value) || 0));
    const compact = (v) => v >= 10000
      ? Math.round(v / 10000).toLocaleString('ko-KR') + '만'
      : (v ? v.toLocaleString('ko-KR') : '0');
    el.innerHTML = items.map(x => {
      const val = Number(x.value) || 0;
      const h = val > 0 ? Math.max(4, Math.round(val / mx * 100)) : 0;
      return '<div class="cum-week-bar">'
        + '<div class="cum-week-amt">' + (val ? compact(val) : '—') + '</div>'
        + '<div class="cum-week-track"><i style="height:' + h + '%;"></i></div>'
        + '<div class="cum-week-label">' + esc(x.label) + '</div>'
        + '</div>';
    }).join('');
  }

  function renderCumulativeSalesChart(opts) {
    const chart = document.getElementById('cumSalesChart');
    const partsAmount = Number(opts?.partsAmount) || 0;
    const funcAmount = Number(opts?.functionAmount) || 0;
    const depositAmount = Number(opts?.depositAmount) || 0;
    const totalEl = document.getElementById('cum-sales-total');
    const partsEl = document.getElementById('cum-sales-parts');
    const funcEl = document.getElementById('cum-sales-function');
    if (totalEl) totalEl.textContent = opts?.totalText || '0원';
    if (partsEl) partsEl.textContent = opts?.partsText || '0원';
    if (funcEl) funcEl.textContent = opts?.functionText || '0원';
    // 주차별 / 월별 매출 막대
    _renderSalesBars(chart, Array.isArray(opts?.weeks) ? opts.weeks : [], '이번 달 매출 데이터 대기 중');
    _renderSalesBars(document.getElementById('cumMonthChart'), Array.isArray(opts?.months) ? opts.months : [], '월별 매출 데이터 대기 중');
    const labels = [
      { name: '\uBD80\uD488', value: partsAmount, color: '#fb923c' },
      { name: '\uAE30\uB2A5', value: funcAmount, color: '#34d399' },
      { name: '\uBCF4\uC99D', value: depositAmount, color: '#fbbf24' }
    ];

    const mix = document.getElementById('cumSalesMixChart');
    if (mix) {
      const total = Math.max(1, partsAmount + funcAmount + depositAmount);
      mix.innerHTML = labels.map(item => {
        const pct = Math.round((item.value / total) * 100);
        return '<div class="cum-sales-breakdown-row" style="--seg-color:'+item.color+';--seg-width:'+pct+'%;">'
          + '<div class="cum-sales-breakdown-head"><span>'+item.name+'</span><strong>'+_fmtKRW(item.value)+'</strong><em>'+pct+'%</em></div>'
          + '<div class="cum-sales-breakdown-track"><i></i></div>'
          + '</div>';
      }).join('');
    }
    const mixMain = document.getElementById('cum-sales-mix-main');
    const mixSub = document.getElementById('cum-sales-mix-sub');
    const top = [
      { name: '부품 중심', value: partsAmount, pct: partsAmount / Math.max(1, partsAmount + funcAmount + depositAmount) },
      { name: '기능 중심', value: funcAmount, pct: funcAmount / Math.max(1, partsAmount + funcAmount + depositAmount) },
      { name: '보증 중심', value: depositAmount, pct: depositAmount / Math.max(1, partsAmount + funcAmount + depositAmount) }
    ].sort((a,b) => b.value - a.value)[0];
    if (mixMain) mixMain.textContent = top.name;
    if (mixSub) mixSub.textContent = '최대 비중 ' + Math.round(top.pct * 100) + '%';
  }

  // 전화번호 → tel: 링크 셀 (테이블 표시 + 클릭 다이얼)
  function phoneCell(phone) {
    if (!phone) return '-';
    var digits = String(phone).replace(/[^0-9+]/g, '');
    if (!digits) return esc(phone);
    return '<a href="tel:' + esc(digits) + '" onclick="event.stopPropagation();" style="color:var(--text);text-decoration:none;" title="전화 걸기"> ' + esc(phone) + '</a>';
  }

  // 역할��� 접근 가능 메뉴
  const ROLE_MENUS = {
    admin: ['dashboard','list','status','carboard','carprogress','complete','out','migyeol','leave','board','estimate','insurance','vendors','sales','reservation','opscalendar','usermgmt','repairguide','bizlookup'],
    staff: ['status','carboard','complete','leave','board','insurance','vendors'],
    viewer: ['leave','board']
  };
  window._requireRole=function(...roles){if(roles.includes(window._userRole)&&window._userEmail)return true;showNotif('접근 권한이 없습니다.',true);return false;};
  window._canAccessPage=function(name){return (ROLE_MENUS[window._userRole]||[]).includes(name)||(name==='blacklist'&&window._userRole==='admin')||(name==='custrequests'&&window._userRole==='admin'&&window._custRequestsAllowed===true);};
  // 'blacklist' 페이지는 ROLE_MENUS에 포함하지 않음 — 출고완료 페이지의 작은 버튼으로만 진입 (admin 전용 가드)

  // (이전에 여기에도 authGoogleLogin 정의가 있었는데 아래쪽 두 번째 정의가
  //  덮어써서 의도 불분명한 상태였음 — 첫 정의 제거하고 단일 정의만 유지)
  window.authSignOut = async function(){
    await signOut(auth);
    document.getElementById('loginDenied').style.display='none';
    document.getElementById('loginError').style.display='none';
    document.getElementById('googleLoginBtn').style.display='flex';
    var lb = document.getElementById('logout-btn'); if (lb) lb.style.display='none';
  };
  // 사이드바 로그아웃 버튼 클릭 핸들러 (확인 후 로그아웃)
  window._logout = async function(){
    if (await window._confirm('로그아웃 하시겠습니까?','로그아웃','취소')) window.authSignOut();
  };

  // 매월 교육 안내: 사용자·월별로 이 브라우저에서만 다시 보지 않기 저장
  var trainingReminderShownFor = '';
  function trainingReminderMonth() {
    return window.KgmSafety.date().slice(0, 7);
  }
  function trainingReminderKey() {
    return 'kgmTrainingReminderDismissed:' + String(window._userEmail || '').toLowerCase();
  }
  window._closeTrainingReminder = function(dismissForMonth) {
    var modal = document.getElementById('trainingReminderModal');
    if (dismissForMonth) {
      try { localStorage.setItem(trainingReminderKey(), trainingReminderMonth()); } catch(_) {}
    }
    if (modal) modal.classList.remove('open');
  };
  window._maybeShowMonthlyTrainingReminder = function(attempt) {
    if (!window._userEmail) return;
    var month = trainingReminderMonth();
    var shownKey = String(window._userEmail).toLowerCase() + '|' + month;
    if (trainingReminderShownFor === shownKey) return;
    try { if (localStorage.getItem(trainingReminderKey()) === month) return; } catch(_) {}
    var modal = document.getElementById('trainingReminderModal');
    if (!modal) return;
    var anotherModal = document.querySelector('.modal-overlay.open:not(#trainingReminderModal)');
    if (anotherModal && (attempt || 0) < 12) {
      setTimeout(function(){ window._maybeShowMonthlyTrainingReminder((attempt || 0) + 1); }, 1000);
      return;
    }
    if (anotherModal) return;
    trainingReminderShownFor = shownKey;
    modal.classList.add('open');
  };

  // 인증 상태 감시
  function _authDiag(){}  // no-op (진단 종료)
  try { sessionStorage.removeItem('_authDiagLog'); } catch(_) {}
  onAuthStateChanged(auth, async(user)=>{
    const loginScreen = document.getElementById('loginScreen');
    const loadingScreen = document.getElementById('loadingScreen');

    if(!user){
      _authDiag('-> showing login screen (no user)');
      stopRealtimeListeners();
      if (LOCAL_DASHBOARD_PREVIEW) {
        renderLocalDashboardPreview();
        setTimeout(renderLocalDashboardPreview, 300);
        setTimeout(renderLocalDashboardPreview, 1000);
        return;
      }
      loginScreen.style.display='flex';
      document.body.style.overflow='hidden';
      return;
    }

    // 로그인됨 → Firestore에서 역할 확인
    document.getElementById('googleLoginBtn').style.display='none';
    try {
      const userDoc = await getDoc(doc(fsd, 'users', user.email));
      if(!userDoc.exists()){
        stopRealtimeListeners();
        // 미등록 사용자 → Firestore에 접근 요청 기록
        await setDoc(doc(fsd, 'access_requests', user.email), {
          email: user.email,
          name: user.displayName || '',
          photo: user.photoURL || '',
          requestedAt: new Date().toISOString(),
          status: 'pending'
        });
        document.getElementById('loginDenied').style.display='block';
        return;
      }
      const userData = userDoc.data();
      if(userData._deleted || !['admin','staff','viewer'].includes(userData.role||'viewer')){
        stopRealtimeListeners();window._userRole=null;window._userEmail=null;
        loginScreen.style.display='flex';document.getElementById('loginDenied').style.display='block';
        document.getElementById('googleLoginBtn').style.display='flex';return;
      }
      const role = userData.role || 'viewer';
      window._userRole = role;
      window._userEmail = user.email;
      window._userName = user.displayName || user.email;
      if (window._startReservationSubscription) window._startReservationSubscription();
      // 기존 승인 사용자 자기치유 마이그레이션 — 로그인 시 allowedEmails에 본인 등록 (비차단)
      _syncAllowedEmail(user.email, role);

      // 메뉴 권한 적용
      const allowedMenus = ROLE_MENUS[role] || ROLE_MENUS.viewer;
      document.querySelectorAll('.nav-tab').forEach(tab=>{
        const page = tab.getAttribute('onclick')?.match(/switchPage\('(.+?)'\)/)?.[1];
        if(page){
          tab.style.display = allowedMenus.includes(page) ? '' : 'none';
        }
      });
      // 권한 없는 페이지가 active면 첫 허용 페이지로 자동 전환 (예: 비admin이 대시보드 못 봄)
      const activeEl = document.querySelector('.page.active');
      const activePage = activeEl ? activeEl.id.replace('page-','') : '';
      if (activePage && !allowedMenus.includes(activePage) && allowedMenus.length > 0) {
        if (typeof switchPage === 'function') switchPage(allowedMenus[0]);
      }
      // 견적 권한 없는 역할(viewer)은 등록 모달의 "저장 후 견적도우미" 버튼 숨김
      const saveAndEstimateGroup = document.getElementById('saveAndEstimateGroup');
      if (saveAndEstimateGroup) saveAndEstimateGroup.style.display = allowedMenus.includes('estimate') ? '' : 'none';

      // 사이드바 하단 사용자 뱃지 (대시보드 사이드바 모드 ::before 콘텐츠)
      try {
        const header = document.querySelector('.header');
        if (header) {
          const firstName = (window._userName || '').split(' ')[0] || (user.email || '').split('@')[0] || 'USER';
          const roleLabel = role === 'admin' ? 'ADMIN' : (role === 'staff' ? 'STAFF' : 'VIEWER');
          header.setAttribute('data-user-badge', firstName + '   ' + roleLabel);
        }
      } catch(_) {}

      // 헤더에 사용자 정보 표시 (중복 방지)
      const headerRight = document.querySelector('.header-right');
      const existingBadge = document.getElementById('user-badge');
      if(existingBadge) existingBadge.remove();
      if(headerRight){
        const badge = document.createElement('div');
        badge.id = 'user-badge';
        badge.className='date-badge';
        badge.style.cssText='display:flex;align-items:center;gap:6px;';
        badge.innerHTML='<img src="'+(user.photoURL||'')+'" style="width:20px;height:20px;border-radius:50%;border:1px solid rgba(139,92,246,.3)">'
          +'<span style="font-family:Inter,sans-serif;font-size:11px;">'+(window._userName||'').split(' ')[0]+'</span>'
          +'<span style="font-size:9px;color:var(--accent);font-weight:700;text-transform:uppercase;">'+role+'</span>';
        badge.title='로그인한 사용자';
        // 사용자 이름·사진은 정보만 표시하며 로그아웃 동작을 연결하지 않는다.
        headerRight.appendChild(badge);
      }
      // 사이드바 하단 로그아웃 버튼 표시 (버튼은 index.html에 정적으로 존재)
      var _lb = document.getElementById('logout-btn'); if (_lb) _lb.style.display='';

      // 로그인 화면 숨기기 → 앱 표시
      _authDiag('-> login OK, role=' + role + ', hiding login screen');
      startRealtimeListeners();
      try { if (window._initCustRequests) window._initCustRequests(); } catch(_) {}
      loginScreen.style.display='none';
      document.body.style.overflow='';
      // Matrix 배경 애니메이션 중지 (성능)
      if(window._matrixTimer){clearInterval(window._matrixTimer);window._matrixTimer=null;}
      var mc=document.getElementById('matrixBg');if(mc)mc.style.display='none';

      // 공지사항 admin 버튼 가시화 + 중요 공지 팝업 트리거
      try { if (window._renderBoardNotices) window._renderBoardNotices(); } catch(_) {}
      setTimeout(function(){ try { if (window._maybeShowImportantBoardNotice) window._maybeShowImportantBoardNotice(); } catch(_) {} }, 600);
      setTimeout(function(){ try { window._maybeShowMonthlyTrainingReminder(0); } catch(_) {} }, 900);

    } catch(e){
      document.getElementById('loginError').textContent='권한 확인 실패: '+e.message;
      document.getElementById('loginError').style.display='block';
    }
  });

  window.authGoogleLogin = async function(){
    var btn = document.getElementById('googleLoginBtn');
    var err = document.getElementById('loginError');
    var denied = document.getElementById('loginDenied');
    _authDiag('authGoogleLogin called');
    try {
      if (err) err.style.display='none';
      if (denied) denied.style.display='none';
      if (btn) { btn.style.pointerEvents=''; btn.style.opacity=''; }
      _authDiag('calling signInWithPopup...');
      await signInWithPopup(auth, provider);
      _authDiag('signInWithPopup RESOLVED');
    } catch(e) {
      _authDiag('signInWithPopup REJECTED code=' + (e && e.code) + ' msg=' + (e && e.message));
      if (e && (e.code === 'auth/popup-closed-by-user' || e.code === 'auth/cancelled-popup-request')) {
        if (btn) { btn.style.pointerEvents=''; btn.style.opacity=''; }
        return;
      }
      // redirect 폴백 제거 — popup만 사용, 실패 시 에러 메시지만
      if (btn) { btn.style.pointerEvents=''; btn.style.opacity=''; }
      if (err) {
        err.textContent = '로그인 실패: ' + (e && e.message ? e.message : e);
        err.style.display='block';
      }
    }
  };
  // (addEventListener 제거 — index.html의 onclick과 중복 호출 일으킴.
  //  onclick 한 곳에서만 authGoogleLogin 호출.)

  // 승인 사용자 RTDB 미러 — RTDB 보안 규칙(allowedEmails 화이트리스트) 적용 준비용 동기화.
  // 이메일의 '.'은 RTDB 키로 쓸 수 없어 ','로 치환 (규칙의 auth.token.email.replace('.', ',')와 매칭).
  function _aeKey(email){ return String(email||'').toLowerCase().replace(/\./g,','); }
  function _syncAllowedEmail(email, role){
    try { set(ref(db,'allowedEmails/'+_aeKey(email)), role||'staff').catch(function(){}); } catch(_){}
  }
  function _removeAllowedEmail(email){
    try { remove(ref(db,'allowedEmails/'+_aeKey(email))).catch(function(){}); } catch(_){}
  }

  // 관리자: 접근 요청 목록 로드
  window.loadAccessRequests = async function(){
    if(window._userRole!=='admin') return;
    try {
      const snap = await getDocs(collection(fsd, 'access_requests'));
      const reqs = snap.docs.map(d=>({id:d.id,...d.data()})).filter(r=>r.status==='pending');
      const panel = document.getElementById('accessRequests');
      const list = document.getElementById('arList');
      if(!reqs.length){ panel.style.display='none'; return; }
      panel.style.display='block';
      document.getElementById('arCount').textContent=reqs.length+'명 대기중';
      list.innerHTML = reqs.map(r=>
        '<div style="display:flex;align-items:center;gap:10px;padding:8px;background:var(--surface);border:1px solid var(--border);border-radius:8px;margin-bottom:6px;">'
        +(r.photo?'<img src="'+esc(r.photo)+'" style="width:28px;height:28px;border-radius:50%;">':'')
        +'<div style="flex:1;min-width:0;">'
        +'<div style="font-size:12px;font-weight:600;color:var(--text);">'+esc(r.name||r.email)+'</div>'
        +'<div style="font-size:10px;color:var(--text-dim);">'+esc(r.email)+'</div>'
        +'<div style="font-size:9px;color:var(--text-dim);">'+r.requestedAt+'</div>'
        +'</div>'
        +'<select id="role-'+r.id.replace(/[@.]/g,'_')+'" style="padding:4px 6px;background:var(--surface2);border:1px solid var(--border);border-radius:6px;color:var(--text);font-size:11px;">'
        +'<option value="staff">Staff 1단계</option><option value="viewer">Staff 2단계</option><option value="admin">관리자</option></select>'
        +'<button data-email="'+esc(r.email)+'" data-safe-id="'+esc(r.id.replace(/[@.]/g,'_'))+'" onclick="approveUser(this.dataset.email,this.dataset.safeId)" style="padding:5px 12px;background:linear-gradient(135deg,#8b5cf6,#6d28d9);border:none;border-radius:6px;color:#fff;font-size:11px;font-weight:700;cursor:pointer;">승인</button>'
        +'<button data-email="'+esc(r.email)+'" onclick="denyUser(this.dataset.email)" style="padding:5px 8px;background:transparent;border:1px solid var(--border);border-radius:6px;color:var(--text-dim);font-size:11px;cursor:pointer;">거절</button>'
        +'</div>'
      ).join('');
    }catch(e){console.error('AR load error:',e);}
  };

  // 승인
  window.approveUser = async function(email, safeId){
    if(window._userRole!=='admin'){alert('관리자 전용 기능입니다');return;}
    const role = document.getElementById('role-'+safeId).value;
    await setDoc(doc(fsd, 'users', email), {
      email: email, role: role, name: email.split('@')[0],
      approvedAt: new Date().toISOString(), approvedBy: window._userEmail
    });
    await setDoc(doc(fsd, 'access_requests', email), { status: 'approved' }, { merge: true });
    _syncAllowedEmail(email, role);
    alert(email+' → '+role+' 승인 완료!');
    window.loadAccessRequests();
  };

  // 거절
  window.denyUser = async function(email){
    if(window._userRole!=='admin'){alert('관리자 전용 기능입니다');return;}
    await setDoc(doc(fsd, 'access_requests', email), { status: 'denied' }, { merge: true });
    window.loadAccessRequests();
  };

  // 페이지 로드 후 접근 요청 확인
  setTimeout(()=>{
    if(window._userRole==='admin'){
      window.loadAccessRequests();
      // 관리자만 사용자관리 탭 표시
      var umTab=document.getElementById('tab-usermgmt');
      if(umTab) umTab.style.display='';
      var lvTab=document.getElementById('tab-leave');
      if(lvTab) lvTab.style.display='';
      var bdTab=document.getElementById('tab-board');
      if(bdTab) bdTab.style.display='';
      // 출고완료 페이지 안의 블랙리스트 진입 버튼 표시
      var blBtn=document.getElementById('blacklistEntryBtn');
      if(blBtn) blBtn.style.display='';
      // 블랙 차량 입고 배너 초기 평가 (admin 권한 확정된 직후)
      if (window._refreshBlacklistAlerts) window._refreshBlacklistAlerts(true);
    }
    // 권한이 결정된 후 연차 화면을 한 번 더 그려서 admin/비admin 분기를 정확히 반영
    if(window._renderLeave) try{ window._renderLeave(); }catch(e){ console.error(e); }
  }, 2000);

  // 사용자 관리 (역할 라벨/설명/색상)
  var _RL={'admin':' 관리자','staff':' Staff 1단계','viewer':' Staff 2단계'};
  var _RD={'admin':'전체 메뉴','staff':'현황, 현황판, 출고예정, 연차, 공지·게시판, 보험사·거래처 연락처','viewer':'연차(본인 것만), 공지·게시판'};
  var _RC={'admin':'var(--accent)','staff':'var(--blue)','viewer':'var(--text-dim)'};

  window.loadUserMgmt = async function(){
    if(window._userRole!=='admin') return;
    var tbody=document.getElementById('umApproved');
    var ptbody=document.getElementById('umPending');
    if(!tbody||!ptbody) return;

    // 사진 맵
    var pm={};
    try{
      var as=await getDocs(collection(fsd,'access_requests'));
      as.docs.forEach(function(d){var x=d.data();if(x.photo)pm[d.id]=x.photo;if(x.name)pm[d.id+'_n']=x.name;});
    }catch(e){console.log('ar error',e);}

    // 승인된 사용자
    try{
      var us=await getDocs(collection(fsd,'users'));
      var rows='';
      us.docs.forEach(function(d){
        var u=d.data();
        if(u._deleted||u.role==='removed') return;
        var email=d.id;
        var photo=u.photo||pm[email]||'';
        var name=pm[email+'_n']||u.name||email.split('@')[0];
        var role=u.role||'viewer';
        var si=email.replace(/[@.]/g,'_');
        var isSelf=(email===window._userEmail);
        rows+='<tr>'
          +'<td>'+(photo?'<img src="'+esc(photo)+'" style="width:28px;height:28px;border-radius:50%;border:1px solid var(--border);" onerror="this.style.display=\'none\'">':'—')+'</td>'
          +'<td style="font-size:12px;font-family:monospace;">'+esc(email)+'</td>'
          +'<td style="font-size:12px;">'+esc(name)+'</td>'
          +'<td><span style="color:'+(_RC[role]||'#aaa')+';font-weight:700;font-size:12px;">'+(_RL[role]||role)+'</span></td>'
          +'<td style="font-size:11px;color:var(--text-dim);">'+(_RD[role]||'-')+'</td>'
          +'<td style="font-size:11px;color:var(--text-dim);">'+(u.approvedAt||u.createdAt||'-').toString().slice(0,10)+'</td>'
          +'<td>'+(isSelf?'<span style="font-size:10px;color:var(--text-dim);">본인</span>'
            :'<select id="umr-'+si+'" style="padding:3px 6px;background:var(--surface2);border:1px solid var(--border);border-radius:4px;color:var(--text);font-size:11px;">'
            +'<option value="admin"'+(role==='admin'?' selected':'')+'>관리자</option>'
            +'<option value="staff"'+(role==='staff'?' selected':'')+'>Staff 1단계</option>'
            +'<option value="viewer"'+(role==='viewer'?' selected':'')+'>Staff 2단계</option>'
            +'</select> '
            +'<button data-email="'+esc(email)+'" data-si="'+esc(si)+'" onclick="umChange(this.dataset.email,this.dataset.si)" style="padding:3px 8px;background:var(--accent);border:none;border-radius:4px;color:#fff;font-size:10px;font-weight:700;cursor:pointer;">변경</button> '
            +'<button data-email="'+esc(email)+'" onclick="umRemove(this.dataset.email)" style="padding:3px 8px;background:transparent;border:1px solid var(--border);border-radius:4px;color:var(--red);font-size:10px;cursor:pointer;">삭제</button>')
          +'</td></tr>';
      });
      tbody.innerHTML=rows||'<tr><td colspan="7" style="text-align:center;color:var(--text-dim);padding:20px;">사용자 없음</td></tr>';
    }catch(e){console.error('users load error:',e);tbody.innerHTML='<tr><td colspan="7" style="color:var(--red);padding:12px;">로드 실패: '+e.message+'</td></tr>';}

    // 대기 요청
    try{
      var as2=await getDocs(collection(fsd,'access_requests'));
      var pend=[];
      as2.docs.forEach(function(d){var x=d.data();if(x.status==='pending')pend.push({id:d.id,...x});});
      if(!pend.length){
        ptbody.innerHTML='<tr><td colspan="6" style="text-align:center;color:var(--text-dim);padding:20px;">대기 중인 요청이 없습니다</td></tr>';
      } else {
        var pr='';
        pend.forEach(function(r){
          var si=r.email.replace(/[@.]/g,'_');
          pr+='<tr>'
            +'<td>'+(r.photo?'<img src="'+esc(r.photo)+'" style="width:28px;height:28px;border-radius:50%;" onerror="this.style.display=\'none\'">':'—')+'</td>'
            +'<td style="font-size:12px;font-family:monospace;">'+esc(r.email)+'</td>'
            +'<td style="font-size:12px;">'+esc(r.name||'-')+'</td>'
            +'<td style="font-size:11px;color:var(--text-dim);">'+(r.requestedAt||'').slice(0,10)+'</td>'
            +'<td><select id="umpr-'+si+'" style="padding:4px 8px;background:var(--surface2);border:1px solid var(--border);border-radius:4px;color:var(--text);font-size:11px;">'
            +'<option value="staff">Staff 1단계</option><option value="viewer">Staff 2단계</option><option value="admin">관리자</option></select></td>'
            +'<td><button data-email="'+esc(r.email)+'" data-si="'+esc(si)+'" data-name="'+esc(r.name||'')+'" onclick="umApprove(this.dataset.email,this.dataset.si,this.dataset.name)" style="padding:4px 12px;background:linear-gradient(135deg,#8b5cf6,#6d28d9);border:none;border-radius:6px;color:#fff;font-size:11px;font-weight:700;cursor:pointer;">승인</button> '
            +'<button data-email="'+esc(r.email)+'" onclick="umDeny(this.dataset.email)" style="padding:4px 8px;background:transparent;border:1px solid var(--border);border-radius:6px;color:var(--text-dim);font-size:11px;cursor:pointer;">거절</button></td></tr>';
        });
        ptbody.innerHTML=pr;
      }
    }catch(e){console.error('pending load error:',e);}
  };

  window.umChange = async function(email,si){
    if(window._userRole!=='admin'){alert('관리자 전용 기능입니다');return;}
    var sel=document.getElementById('umr-'+si);
    if(!sel)return;
    await setDoc(doc(fsd,'users',email),{role:sel.value},{merge:true});
    _syncAllowedEmail(email, sel.value);
    alert(email+' → '+(_RL[sel.value]||sel.value)+' 변경 완료!');
    loadUserMgmt();
  };

  window.umRemove = async function(email){
    if(window._userRole!=='admin'){alert('관리자 전용 기능입니다');return;}
    if(!(await window._confirm(email+' 삭제하시겠습니까?','삭제','취소'))) return;
    await setDoc(doc(fsd,'users',email),{_deleted:true,role:'removed'},{merge:true});
    _removeAllowedEmail(email);
    alert(email+' 삭제 완료');
    loadUserMgmt();
  };

  window.umApprove = async function(email,si,name){
    if(window._userRole!=='admin'){alert('관리자 전용 기능입니다');return;}
    var sel=document.getElementById('umpr-'+si);
    var role=sel?sel.value:'staff';
    await setDoc(doc(fsd,'users',email),{
      email:email,role:role,name:name||email.split('@')[0],
      approvedAt:new Date().toISOString(),approvedBy:window._userEmail
    });
    await setDoc(doc(fsd,'access_requests',email),{status:'approved'},{merge:true});
    _syncAllowedEmail(email, role);
    alert(email+' → '+(_RL[role]||role)+' 승인!');
    loadUserMgmt();
    if(window.loadAccessRequests)loadAccessRequests();
  };

  window.umDeny = async function(email){
    if(window._userRole!=='admin'){alert('관리자 전용 기능입니다');return;}
    await setDoc(doc(fsd,'access_requests',email),{status:'denied'},{merge:true});
    loadUserMgmt();
  };

  // usermgmt 페이지가 active되면 자동 로드
  var _umObs = new MutationObserver(function(muts){
    muts.forEach(function(m){
      if(m.target.id==='page-usermgmt' && m.target.classList.contains('active')){
        console.log('usermgmt page active detected');
        if(window.loadUserMgmt) window.loadUserMgmt();
      }
    });
  });
  var _umEl = document.getElementById('page-usermgmt');
  if(_umEl) _umObs.observe(_umEl, {attributes:true, attributeFilter:['class']});

  window.fsSaveMp=async(e)=>{try{await setDoc(doc(fsd,"mappings",e.label),{...e,at:serverTimestamp()});return true;}catch{return false;}};
  window.fsSaveEst=async(e)=>{try{const id="E"+Date.now();await setDoc(doc(fsd,"estimates",id),{...e,id,at:serverTimestamp()});return id;}catch{return null;}};
  window.fsLoadEst=async()=>{try{const s=await getDocs(collection(fsd,"estimates"));return s.docs.map(d=>d.data()).sort((a,b)=>(b.at?.seconds||0)-(a.at?.seconds||0));}catch{return[];}};
  window.fsLoadMp=async()=>{try{const s=await getDocs(collection(fsd,"mappings"));return s.docs.map(d=>d.data());}catch{return[];}};
  // 견적↔차량 연동용: Firebase RTDB update/ref 전역 노출
  window._fbDb=db; window._fbRef=ref; window._fbUpdate=update;
  (async()=>{const ms=await window.fsLoadMp();if(ms.length){let lc=[];try{lc=JSON.parse(localStorage.getItem("kgm_custom")||"[]");}catch{}const mg=[...ms,...lc.filter(l=>!ms.some(c=>c.label===l.label))];localStorage.setItem("kgm_custom",JSON.stringify(mg));}})();
  const recordsRef = ref(db, 'records');
  const blacklistRef = ref(db, 'blacklist');
  const kgmDailyRef = ref(db, 'kgmDailyCount');
  const salesDailyRef = ref(db, 'salesDaily');     // { 'YYYY-MM-DD': { parts, function } }
  const depositRef = ref(db, 'monthlyDeposit');    // { 'YYYY-MM': number }
  let realtimeReady = false;
  let realtimeStarted = false;
  // 구독 시작 함수를 영구 보관 — 로그아웃 후 재로그인 시에도 전체 재구독 가능해야 함
  const realtimeStarters = [];
  const realtimeUnsubs = [];
  // roles를 주면 그 역할일 때만 구독한다 (규칙이 막는 데이터를 다른 역할이 구독해 권한 오류를 내지 않게)
  function authReadyOnValue(targetRef, next, error, roles) {
    const start = () => (roles && !roles.includes(window._userRole)) ? function(){} : onValue(targetRef, next, error);
    realtimeStarters.push(start);
    if (realtimeReady) {
      const unsub = start();
      realtimeUnsubs.push(unsub);
      return unsub;
    }
    return function(){};
  }
  function startRealtimeListeners() {
    if (realtimeStarted) return;
    realtimeReady = true;
    realtimeStarted = true;
    realtimeStarters.forEach((start) => {
      try { realtimeUnsubs.push(start()); } catch(e) { console.warn('realtime listener start failed', e); }
    });
  }
  function stopRealtimeListeners() {
    while (realtimeUnsubs.length) {
      try { realtimeUnsubs.pop()(); } catch(e) {}
    }
    realtimeReady = false;
    realtimeStarted = false;
  }

  let records = {};
  let deletedRecords = {};
  let editingBaseline = null;
  let editingOriginal = null;
  let blacklistMap = {};
  let kgmDailyMap = {};
  let salesDailyMap = {};  // { 'YYYY-MM-DD': { parts:N, function:N } }
  let depositMap = {};      // { 'YYYY-MM': N }
  let editingId = null;
  window._getRecord = function(id){ return records[id]; };

  // 차량번호 정규화: 공백 제거, 대문자 (DB 키로도 사용)
  function normalizeCarNum(s) { return String(s||'').replace(/\s+/g,'').toUpperCase(); }
  window._getBlacklistEntry = function(carNum) {
    return blacklistMap[normalizeCarNum(carNum)] || null;
  };
  window._isAdmin = function() {
    return (window._userRole === 'admin') || (window.currentUser && window.currentUser.role === 'admin');
  };

  // 블랙리스트 실시간 구독
  authReadyOnValue(blacklistRef, (snapshot) => {
    blacklistMap = snapshot.val() || {};
    // 현재 열려있는 입출고 폼이 있으면 경고 다시 평가
    if (typeof window._checkBlacklistWarning === 'function') {
      const inp = document.getElementById('f-carnum');
      if (inp && inp.value) window._checkBlacklistWarning();
    }
    if (typeof window._renderBlacklist === 'function') window._renderBlacklist();
    // 목록의 블랙 표시도 다시 그림 (차량 기록을 받은 뒤에만)
    if (Object.keys(records).length) refreshAll();
    // 블랙 목록이 갱신되면 알림도 다시 계산 (새로 블랙 등록된 차량이 이미 입고 중인 경우 포함)
    if (typeof window._refreshBlacklistAlerts === 'function') window._refreshBlacklistAlerts(true);
  }, (err) => { console.warn('blacklist subscribe', err); });

  // 이전에 알린 블랙 차량 추적 (같은 차량 반복 토스트 방지)
  var _notifiedBlackKeys = new Set();
  var _blacklistAlertsInitialized = false;

  window._refreshBlacklistAlerts = function(skipToast) {
    if (!window._isAdmin || !window._isAdmin()) {
      var banner = document.getElementById('blacklistAlertBanner');
      if (banner) banner.style.display = 'none';
      return;
    }
    // 현재 입고 중(출고 아닌) + 블랙 등록된 차량 모두 찾기
    var currentlyIn = [];
    Object.entries(records || {}).forEach(function(kv){
      var r = kv[1] || {};
      if (r.status === '출고' || r.status === '미수리 출고') return;
      var key = normalizeCarNum(r.carNum || '');
      if (!key) return;
      if (blacklistMap[key]) {
        currentlyIn.push({ recordId: kv[0], record: r, blEntry: blacklistMap[key], key: key });
      }
    });
    // 배너 렌더
    var banner = document.getElementById('blacklistAlertBanner');
    var countEl = document.getElementById('blacklistAlertCount');
    var listEl = document.getElementById('blacklistAlertList');
    if (banner) {
      if (!currentlyIn.length) {
        banner.style.display = 'none';
      } else {
        banner.style.display = 'block';
        if (countEl) countEl.textContent = '현재 ' + currentlyIn.length + '대 — 즉시 확인 필요';
        if (listEl) {
          listEl.innerHTML = currentlyIn.map(function(c){
            var sev = c.blEntry.severity || 'medium';
            var sevColor = sev === 'high' ? '#e8442a' : sev === 'low' ? '#fbbf24' : '#ef4444';
            return '<span style="display:inline-flex;align-items:center;gap:6px;padding:5px 10px;background:rgba(232,68,42,.18);border:1px solid rgba(232,68,42,.4);border-radius:5px;font-size:12px;cursor:pointer;" onclick="window._openModal(\'' + esc(c.recordId) + '\')" title="' + esc(c.blEntry.reason||'') + '">'
              + '<span style="width:6px;height:6px;border-radius:50%;background:' + sevColor + ';"></span>'
              + '<span style="font-family:JetBrains Mono,monospace;font-weight:800;color:#fafafa;">' + esc(c.record.carNum||'') + '</span>'
              + (c.record.name ? '<span style="color:rgba(250,250,250,.7);">' + esc(c.record.name) + '</span>' : '')
              + '</span>';
          }).join('');
        }
      }
    }
    // 토스트: 신규 차량만 (첫 호출은 토스트 생략 — 페이지 로드 직후 기존 차량까지 토스트되면 시끄러움)
    if (!skipToast && _blacklistAlertsInitialized) {
      currentlyIn.forEach(function(c){
        var dedupeKey = c.recordId + '|' + c.key;
        if (!_notifiedBlackKeys.has(dedupeKey)) {
          _notifiedBlackKeys.add(dedupeKey);
          showNotif(' 블랙 차량 입고: ' + (c.record.carNum||'') + ' — ' + (c.blEntry.reason||'사유 미입력'), true);
        }
      });
    } else {
      // 초기 한 번은 토스트 없이 기존 차량 표시만 — dedupe set에 미리 등록해 중복 방지
      currentlyIn.forEach(function(c){ _notifiedBlackKeys.add(c.recordId + '|' + c.key); });
      _blacklistAlertsInitialized = true;
    }
    // 출고/삭제된 차량은 dedupe에서 제거 (재입고 시 다시 알림 받게)
    var presentKeys = new Set(currentlyIn.map(function(c){ return c.recordId + '|' + c.key; }));
    Array.from(_notifiedBlackKeys).forEach(function(k){ if (!presentKeys.has(k)) _notifiedBlackKeys.delete(k); });
  };

  // 실시간 데이터 수신
  authReadyOnValue(recordsRef, (snapshot) => {
    const allRecords = snapshot.val() || {};
    records = Object.fromEntries(Object.entries(allRecords).filter(([id,r])=>!r._deletedAt));
    deletedRecords = Object.fromEntries(Object.entries(allRecords).filter(([id,r])=>r._deletedAt));
    document.getElementById('loadingScreen').style.display = 'none';
    refreshAll();
    if (typeof window._refreshBlacklistAlerts === 'function') window._refreshBlacklistAlerts();
  }, (error) => {
    document.getElementById('loadingScreen').style.display = 'none';
    showNotif(' Firebase 연결 실패. databaseURL을 확인해주세요.', true);
    console.error(error);
  });

  // KGM 일일 카운트 실시간 수신
  authReadyOnValue(kgmDailyRef, (snap) => {
    const val = snap.val() || {};
    kgmDailyMap = {};
    Object.entries(val).forEach(([k, v]) => {
      const n = Number(v);
      if (Number.isFinite(n) && n >= 0) kgmDailyMap[k] = n;
    });
    if (typeof renderDashboard === 'function') { try { renderDashboard(); } catch(e){} }
    if (typeof renderSalesWidget === 'function') { try { renderSalesWidget(); } catch(e){} }
  }, (err) => { console.warn('kgmDaily subscribe', err); }, ['admin']);

  // 일일 매출 실시간 수신
  authReadyOnValue(salesDailyRef, (snap) => {
    salesDailyMap = snap.val() || {};
    if (typeof renderSalesWidget === 'function') { try { renderSalesWidget(); } catch(e){} }
  }, (err) => { console.warn('salesDaily subscribe', err); }, ['admin']);

  // 매달 보증금 실시간 수신
  authReadyOnValue(depositRef, (snap) => {
    depositMap = snap.val() || {};
    if (typeof renderSalesWidget === 'function') { try { renderSalesWidget(); } catch(e){} }
  }, (err) => { console.warn('deposit subscribe', err); }, ['admin']);

  // 작업 진행 체크 (관리자 전용) — carProgress/<records id>/<단계키> = { done, at, by }. 화면·window.unProgress는 app-car-progress.js
  let carProgressData = {};
  window._getCarProgress = function(){ return carProgressData; };
  authReadyOnValue(ref(db, 'carProgress'), (snap) => {
    carProgressData = snap.val() || {};
    try { if (window._renderCarProgress) window._renderCarProgress(); } catch(e) { console.error('car progress:', e); }
  }, (err) => { console.warn('carProgress subscribe', err); }, ['admin']);
  window._saveCarProgress = async function(id, key, done) {
    if (window._userRole !== 'admin' || !window._userEmail) throw new Error('관리자 로그인이 필요합니다.');
    if (!id || !records[id]) throw new Error('차량 기록이 없습니다.');
    if (!/^[A-Za-z]+$/.test(String(key || ''))) throw new Error('단계 키가 올바르지 않습니다.');
    const v = { done: !!done, at: new Date().toISOString(), by: window._userEmail };
    await set(ref(db, `carProgress/${id}/${key}`), v);
    carProgressData = Object.assign({}, carProgressData, { [id]: Object.assign({}, carProgressData[id], { [key]: v }) });
    return v;
  };

  // 월별 목표 (KGM 입고 대수) — { 'YYYY-MM': number }
  let monthlyTargetMap = {};
  window._monthlyTargetMap = monthlyTargetMap;
  const monthlyTargetRef = ref(db, 'monthlyTarget');
  authReadyOnValue(monthlyTargetRef, (snap) => {
    monthlyTargetMap = snap.val() || {};
    window._monthlyTargetMap = monthlyTargetMap;
    try { if (window._renderStats) window._renderStats(); } catch(e) {}
  }, (err) => { console.warn('monthlyTarget subscribe', err); }, ['admin']);

  // 관리자: 이번 달 목표 설정 (insight bar 클릭)
  window._setMonthlyTargetPrompt = async function() {
    if (window._userRole !== 'admin') {
      if (typeof showNotif === 'function') showNotif('관리자만 목표를 설정할 수 있어요', true);
      return;
    }
    const now = new Date();
    const ym = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0');
    const current = monthlyTargetMap[ym] || '';
    const v = prompt(ym + ' KGM 입고 목표(대수)를 입력하세요. 0 또는 빈칸 = 목표 해제', current);
    if (v == null) return;
    const n = parseInt(String(v).replace(/[^0-9]/g, ''), 10);
    try {
      if (!n) {
        await set(ref(db, 'monthlyTarget/' + ym), null);
        if (typeof showNotif === 'function') showNotif(ym + ' 목표 해제됨');
      } else {
        await set(ref(db, 'monthlyTarget/' + ym), n);
        if (typeof showNotif === 'function') showNotif(ym + ' 목표 ' + n + '대 저장');
      }
    } catch (e) {
      if (typeof showNotif === 'function') showNotif('목표 저장 실패: ' + (e && e.message), true);
    }
  };

  // ══════════════════════════════════════════════════════════════════
  //  작업코드 참고표 — 견적 페이지에서 엑셀 시트를 검색 가능한 표로
  // ══════════════════════════════════════════════════════════════════
  let workCodeData = { rows: [], sheetName: '', uploadedAt: '', uploadedBy: '' };
  authReadyOnValue(ref(db, 'workCodes'), (snap) => {
    const v = snap.val() || {};
    workCodeData = {
      rows: Array.isArray(v.rows) ? v.rows : [],
      sheetName: v.sheetName || '',
      uploadedAt: v.uploadedAt || '',
      uploadedBy: v.uploadedBy || ''
    };
    try { _renderWorkCodeTable(); } catch(_) {}
  }, (err) => { console.warn('workCodes subscribe', err); });

  // 엑셀 2D 배열을 부품 카테고리별 섹션으로 파싱
  function _parseWorkCodeSections(rows) {
    const codeOf = (row, cols) => {
      for (const i of cols) {
        const v = String((row && row[i]) || '').trim();
        if (v && /\d{3,}/.test(v)) return v;
      }
      return '';
    };
    const isHeader = (text) => !!text && text.length <= 30 && !/\d{3,}/.test(text);
    const extractInline = (text) => {
      // "이름 ... 코드숫자" 패턴 분리 (B 셀 안에 이름+코드가 함께 있는 행)
      const m = text.match(/^(.+?)\s{2,}([0-9][\w\s\/.\-,()]*?)$/);
      if (m && /\d{3,}/.test(m[2])) return { name: m[1].trim(), code: m[2].trim() };
      return null;
    };
    const sections = [];
    let curB = null, curJ = null;
    const pushItem = (cur, item) => {
      if (!cur) { cur = { name: '기타', items: [] }; sections.push(cur); }
      cur.items.push(item);
      return cur;
    };
    rows.forEach((row) => {
      if (!Array.isArray(row)) return;
      const b = String(row[1] || '').trim();
      const j = String(row[9] || '').trim();
      const bCode = codeOf(row, [5, 2, 3, 4, 6, 7]);
      const jCode = codeOf(row, [13, 10, 11, 12, 14, 15, 16]);
      // B-side
      if (b) {
        if (!bCode && isHeader(b)) {
          curB = { name: b.replace(/\s+/g, ' '), items: [] };
          sections.push(curB);
        } else if (bCode) {
          curB = pushItem(curB, { name: b, code: bCode });
        } else {
          const inline = extractInline(b);
          if (inline) curB = pushItem(curB, inline);
        }
      }
      // J-side
      if (j) {
        if (!jCode && isHeader(j)) {
          curJ = { name: j.replace(/\s+/g, ' '), items: [] };
          sections.push(curJ);
        } else if (jCode) {
          curJ = pushItem(curJ, { name: j, code: jCode });
        } else {
          const inline = extractInline(j);
          if (inline) curJ = pushItem(curJ, inline);
        }
      }
    });
    return sections.filter(s => s.items.length > 0);
  }

  function _renderWorkCodeTable() {
    const grid = document.getElementById('workCodeTable');
    if (!grid) return;
    const statusEl = document.getElementById('workCodeStatus');
    const searchEl = document.getElementById('workCodeSearch');
    const q = (searchEl && searchEl.value || '').trim().toLowerCase();
    // 정적 임베드(work-codes-data.js) 우선 — Firebase의 옛 업로드 데이터는 무시.
    // (RTDB가 2D 배열을 object로 변환해서 파싱이 깨지는 문제 회피)
    const rows = Array.isArray(window._workCodeStatic) ? window._workCodeStatic : [];
    if (!rows.length) {
      grid.innerHTML = '<div style="padding:30px;text-align:center;color:var(--text-dim);grid-column:1/-1;">아직 업로드된 작업코드가 없습니다. 관리자가 엑셀 파일을 올려주세요.</div>';
      if (statusEl) statusEl.textContent = '';
      return;
    }
    let sections = _parseWorkCodeSections(rows);
    if (typeof window._wcPrepareTableSections === 'function') sections = window._wcPrepareTableSections(sections);
    const highlight = (s) => {
      const txt = String(s == null ? '' : s);
      if (!q) return esc(txt);
      const idx = txt.toLowerCase().indexOf(q);
      if (idx < 0) return esc(txt);
      return esc(txt.slice(0, idx)) + '<mark style="background:rgba(251,191,36,.45);color:inherit;padding:0 2px;border-radius:2px;">'
        + esc(txt.slice(idx, idx + q.length)) + '</mark>' + esc(txt.slice(idx + q.length));
    };
    const sideClass = (name) => {
      if (/^\s*(LH|좌)\b|좌\)/i.test(name)) return 'lh';
      if (/^\s*(RH|우)\b|우\)/i.test(name)) return 'rh';
      return '';
    };
    let totalItems = 0, shownItems = 0;
    const cards = sections.map(sec => {
      const items = q
        ? sec.items.filter(it => ((it.name || '') + ' ' + (it.code || '')).toLowerCase().includes(q))
        : sec.items;
      totalItems += sec.items.length;
      shownItems += items.length;
      if (!items.length && (!window._wcTableEditMode || q)) return '';
      const sc = sideClass(sec.name);
      const sectionId = encodeURIComponent(sec._wcSectionId || sec.name || '');
      const editMode = !!window._wcTableEditMode;
      const rowsHtml = items.map(it => {
        const key = encodeURIComponent(it._wcKey || '');
        const section = sectionId;
        const actions = editMode ? '<div class="wc-table-item-actions">'
          + '<button title="위로" onclick="window._wcMoveTableItem(\'' + section + '\',\'' + key + '\',-1)">↑</button>'
          + '<button title="아래로" onclick="window._wcMoveTableItem(\'' + section + '\',\'' + key + '\',1)">↓</button>'
          + '<button onclick="window._wcEditTableItem(\'' + section + '\',\'' + key + '\')">수정</button>'
          + '<button class="delete" onclick="window._wcDeleteTableItem(\'' + section + '\',\'' + key + '\')">삭제</button></div>' : '';
        return '<div class="wc-item">' + actions
          + '<span class="wc-item-name">' + highlight(it.name) + '</span>'
          + '<span class="wc-item-code">' + highlight(it.code) + '</span>'
          + '</div>';
      }).join('');
      const rename = editMode ? '<button class="wc-table-rename" onclick="window._wcRenameTableSection(\'' + sectionId + '\')">이름변경</button>' : '';
      const add = editMode ? '<button class="wc-table-add" onclick="window._wcAddTableItem(\'' + sectionId + '\')">+ 소항목 추가</button>' : '';
      return '<div class="wc-card ' + sc + '">'
        + '<div class="wc-card-head"><span>' + esc(sec.name) + '</span><div class="wc-card-head-tools"><em>' + items.length + '</em>' + rename + add + '</div></div>'
        + '<div class="wc-card-items">' + rowsHtml + '</div>'
        + '</div>';
    }).filter(Boolean).join('');
    grid.innerHTML = cards || '<div style="padding:30px;text-align:center;color:var(--text-dim);grid-column:1/-1;">검색 결과가 없어요.</div>';
    if (statusEl) {
      statusEl.textContent = '작업코드 최종본 · ' + sections.length + '개 섹션 · '
        + (q ? (shownItems + ' / ' + totalItems + '개 일치') : (totalItems + '개 항목'));
    }
  }

  window._renderWorkCodeTable = _renderWorkCodeTable;

  window._openWorkCodeRef = function() {
    document.getElementById('workCodeRefModal').classList.add('open');
    // 정적 임베드 사용 — 업로드 버튼은 누구에게도 보이지 않게(항상 숨김)
    const upBtn = document.getElementById('workCodeUploadBtn');
    if (upBtn) upBtn.style.display = 'none';
    _renderWorkCodeTable();
  };

  window._uploadWorkCodes = function(file) {
    if (!file) return;
    if (window._userRole !== 'admin') {
      if (typeof showNotif === 'function') showNotif('관리자만 갱신할 수 있어요', true);
      return;
    }
    const statusEl = document.getElementById('workCodeStatus');
    const setStatus = (t) => { if (statusEl) statusEl.textContent = t; };
    setStatus('📂 파일 처리 중…');
    window._loadXlsx(function() {
    const reader = new FileReader();
    reader.onerror = () => {
      setStatus('파일을 읽지 못했어요');
      if (typeof showNotif === 'function') showNotif('파일을 읽지 못했어요', true);
    };
    reader.onload = async (ev) => {
      let sheetName = '', cleaned = [];
      try {
        const wb = XLSX.read(new Uint8Array(ev.target.result), { type: 'array' });
        sheetName = wb.SheetNames.find(n => n.indexOf('최종본') >= 0) || wb.SheetNames[0];
        const ws = wb.Sheets[sheetName];
        const raw = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });
        cleaned = raw.filter(r => Array.isArray(r) && r.some(c => String(c || '').trim() !== ''));
        setStatus('💾 저장 중… (' + cleaned.length + '행)');
      } catch (e) {
        console.error('uploadWorkCodes parse', e);
        setStatus('엑셀 파싱 실패: ' + (e && e.message || '알 수 없음'));
        if (typeof showNotif === 'function') showNotif('엑셀 파싱 실패 — 파일 확인해주세요', true);
        return;
      }
      try {
        await set(ref(db, 'workCodes'), {
          uploadedAt: new Date().toISOString(),
          uploadedBy: window._userEmail || '',
          sheetName: sheetName,
          rows: cleaned
        });
        setStatus('✅ 저장 완료 — ' + cleaned.length + '행');
        if (typeof showNotif === 'function') showNotif('작업코드 ' + cleaned.length + '행 갱신 완료');
      } catch (e) {
        console.error('uploadWorkCodes save', e);
        const txt = String((e && e.code) || (e && e.message) || '');
        const isPerm = /PERMISSION_DENIED|permission/i.test(txt);
        const msg = isPerm
          ? '⚠️ Firebase 규칙에 workCodes 권한이 없어요 — 규칙 페이지에서 추가해주세요'
          : '저장 실패: ' + (e && e.message || '알 수 없음');
        setStatus(msg);
        if (typeof showNotif === 'function') showNotif(msg, true);
      }
    };
    reader.readAsArrayBuffer(file);
    }); // _loadXlsx
  };

  // 검색창 실시간 필터
  document.addEventListener('input', function(e) {
    if (e.target && e.target.id === 'workCodeSearch') {
      try { _renderWorkCodeTable(); } catch(_) {}
    }
  });

  // ── 매출 / 보증금 위젯 ──
  const SALES_CATS = ['parts', 'function'];
  const SALES_LABELS = { parts: '부품', function: '기능' };
  function _todayStr() {
    return window.KgmSafety.date();
  }
  function _thisMonthStr() {
    const d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0');
  }
  function _fmtKRW(n) {
    return '₩' + (Number(n)||0).toLocaleString('ko-KR');
  }
  // 매출 보고 페이지 활성 날짜·월 (사용자가 input에서 선택; 없으면 오늘/이번달)
  function _getActiveSalesDate() {
    return (window._activeSalesDate && /^\d{4}-\d{2}-\d{2}$/.test(window._activeSalesDate))
      ? window._activeSalesDate : _todayStr();
  }
  function _getActiveSalesMonth() {
    return (window._activeSalesMonth && /^\d{4}-\d{2}$/.test(window._activeSalesMonth))
      ? window._activeSalesMonth : _thisMonthStr();
  }
  window._setSalesDate = function(d) {
    window._activeSalesDate = (d && /^\d{4}-\d{2}-\d{2}$/.test(d)) ? d : null;
    var inp = document.getElementById('sales-page-date');
    if (inp && !window._activeSalesDate) inp.value = '';
    // 매출 보고 페이지를 활성 날짜 데이터로 다시 그림 (대시보드 위젯 아님)
    if (typeof renderSalesReport === 'function') { try { renderSalesReport(); } catch(_) {} }
  };
  window._setSalesMonth = function(m) {
    window._activeSalesMonth = (m && /^\d{4}-\d{2}$/.test(m)) ? m : null;
    var inp = document.getElementById('sales-page-month');
    if (inp && !window._activeSalesMonth) inp.value = '';
    if (typeof renderSalesReport === 'function') { try { renderSalesReport(); } catch(_) {} }
  };
  // 14일치 일자별 값 추출 (오래된 → 최신)
  function _last14Days() {
    const days = [];
    const today = new Date();
    for (let i = 13; i >= 0; i--) {
      const d = new Date(today);
      d.setDate(d.getDate() - i);
      const ds = d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0') + '-' + String(d.getDate()).padStart(2,'0');
      days.push(ds);
    }
    return days;
  }
  function _last7Days() {
    const days = [];
    const today = new Date();
    for (let i = 6; i >= 0; i--) {
      const d = new Date(today);
      d.setDate(d.getDate() - i);
      days.push(d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0') + '-' + String(d.getDate()).padStart(2,'0'));
    }
    return days;
  }
  // 최근 평일 5일(월~금), 오래된→최신
  function _last5Weekdays() {
    const days = [];
    const d = new Date();
    while (days.length < 5) {
      const dow = d.getDay();
      if (dow !== 0 && dow !== 6) {
        days.unshift(d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0') + '-' + String(d.getDate()).padStart(2,'0'));
      }
      d.setDate(d.getDate() - 1);
    }
    return days;
  }
  // 최근 6개월 키 (오래된 → 최신)
  function _last6Months() {
    const months = [];
    const today = new Date();
    for (let i = 5; i >= 0; i--) {
      const d = new Date(today.getFullYear(), today.getMonth() - i, 1);
      months.push(d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0'));
    }
    return months;
  }
  // 스파크라인 SVG (라인 + 그라데이션 영역 + 마지막 포인트)
  function _renderSpark(elId, values, color) {
    const el = document.getElementById(elId);
    if (!el) return;
    const W = 280, H = 36, padX = 2, padY = 4;
    const innerW = W - padX*2, innerH = H - padY*2;
    const maxV = Math.max(1, ...values);
    const n = values.length;
    const pts = values.map((v, i) => {
      const x = padX + (n === 1 ? innerW/2 : (i/(n-1)) * innerW);
      const y = padY + innerH - (v / maxV) * innerH;
      return [x, y];
    });
    const linePath = 'M ' + pts.map(p => p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' L ');
    const areaPath = linePath + ' L ' + (padX + innerW).toFixed(1) + ' ' + (padY + innerH) + ' L ' + padX + ' ' + (padY + innerH) + ' Z';
    const lastPt = pts[pts.length - 1];
    const gradId = 'spark-grad-' + elId;
    el.innerHTML =
      `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">` +
      `<defs><linearGradient id="${gradId}" x1="0" y1="0" x2="0" y2="1">` +
        `<stop offset="0%" stop-color="${color}" stop-opacity="0.35"/>` +
        `<stop offset="100%" stop-color="${color}" stop-opacity="0"/>` +
      `</linearGradient></defs>` +
      `<path d="${areaPath}" fill="url(#${gradId})"/>` +
      `<path d="${linePath}" stroke="${color}" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>` +
      `<circle cx="${lastPt[0].toFixed(1)}" cy="${lastPt[1].toFixed(1)}" r="3" fill="${color}" stroke="#1a1c20" stroke-width="2"/>` +
      `</svg>`;
  }
  // 추세 계산: 오늘 vs 어제 비교
  function _trendLabel(today, yesterday) {
    if (yesterday === 0 && today === 0) return { cls: 'flat', text: '데이터 없음' };
    if (yesterday === 0) return { cls: 'up', text: '신규' };
    const diff = today - yesterday;
    const pct = Math.round((diff / yesterday) * 100);
    if (pct === 0) return { cls: 'flat', text: '어제 동일' };
    if (pct > 0) return { cls: 'up', text: '↑ 어제 +' + pct + '%' };
    return { cls: 'down', text: '↓ 어제 ' + pct + '%' };
  }

  function renderSalesTrendChart(days) {
    const chart = document.getElementById('salesTrendChart');
    if (!chart) return;
    const items = (days || _last5Weekdays()).map(day => {
      const rec = salesDailyMap[day] || {};
      const w = rec.warranty || {};
      const f = rec.func || {};
      const d = rec.disaster || {};
      const warranty = (Number(w.labor) || 0) + (Number(w.parts) || 0);
      const func = (Number(f.labor) || 0) + (Number(f.parts) || 0);
      const disaster = (Number(d.labor) || 0) + (Number(d.parts) || 0);
      return { day, warranty, func, disaster, total: warranty + func + disaster };
    });
    const max = Math.max(1, ...items.map(x => x.total));
    const hasData = items.some(x => x.total > 0);
    const fmtShort = n => {
      n = Number(n) || 0;
      if (n >= 100000000) return Math.round(n / 10000000) / 10 + '억';
      if (n >= 10000) return Math.round(n / 10000) + '만';
      return n ? n.toLocaleString('ko-KR') : '0';
    };
    if (!hasData) {
      chart.innerHTML = '<div class="empty-mini">최근 매출 입력 데이터가 없습니다</div>';
      const sub = document.getElementById('salesTrendSub');
      if (sub) sub.textContent = '평일 5일 · 매출 입력 대기';
      return;
    }
    const W = 620, H = 188, padL = 30, padR = 18, padT = 24, padB = 38;
    const innerW = W - padL - padR;
    const innerH = H - padT - padB;
    const barGap = 7;
    const barW = Math.max(12, innerW / items.length - barGap);
    const bars = items.map((it, i) => {
      const x = padL + i * (innerW / items.length) + barGap / 2;
      let y = padT + innerH;
      const segs = [
        { key: 'warranty', value: it.warranty, color: '#fbbf24' },
        { key: 'func', value: it.func, color: '#34d399' },
        { key: 'disaster', value: it.disaster, color: '#ef4444' }
      ];
      const rects = segs.map(seg => {
        const h = (seg.value / max) * innerH;
        y -= h;
        return h > 0.8 ? '<rect x="'+x.toFixed(1)+'" y="'+y.toFixed(1)+'" width="'+barW.toFixed(1)+'" height="'+Math.max(1, h).toFixed(1)+'" rx="3" fill="'+seg.color+'" opacity=".9"/>' : '';
      }).join('');
      const date = new Date(it.day + 'T00:00:00');
      const dowName = ['일','월','화','수','목','금','토'][date.getDay()];
      const label = (date.getMonth() + 1) + '/' + date.getDate();
      const cx = (x + barW / 2).toFixed(1);
      const totalLabel = it.total > 0 ? '<text x="'+cx+'" y="'+Math.max(12, y-7).toFixed(1)+'" text-anchor="middle" font-size="10" font-weight="900" fill="#dbeafe">'+fmtShort(it.total)+'</text>' : '';
      return '<g>'+rects+totalLabel
        +'<text x="'+cx+'" y="'+(H-21)+'" text-anchor="middle" font-size="10" font-weight="800" fill="#aab4c8">'+dowName+'</text>'
        +'<text x="'+cx+'" y="'+(H-9)+'" text-anchor="middle" font-size="9" font-weight="700" fill="#7c879d">'+label+'</text></g>';
    }).join('');
    const total = items.reduce((s, x) => s + x.total, 0);
    const lastNonZero = [...items].reverse().find(x => x.total > 0);
    const sub = document.getElementById('salesTrendSub');
    if (sub) sub.textContent = '평일 5일 합계 ' + _fmtKRW(total) + (lastNonZero ? ' · 최근 입력 ' + lastNonZero.day.slice(5).replace('-', '/') : '');
    chart.innerHTML =
      '<svg viewBox="0 0 '+W+' '+H+'" preserveAspectRatio="none" class="sales-trend-svg">'
      + '<defs><linearGradient id="salesTrendBg" x1="0" y1="0" x2="1" y2="0"><stop offset="0%" stop-color="#8b5cf6" stop-opacity=".08"/><stop offset="100%" stop-color="#38bdf8" stop-opacity=".04"/></linearGradient></defs>'
      + '<rect x="0" y="0" width="'+W+'" height="'+H+'" rx="10" fill="url(#salesTrendBg)"/>'
      + '<line x1="'+padL+'" y1="'+(padT+innerH)+'" x2="'+(W-padR)+'" y2="'+(padT+innerH)+'" stroke="rgba(255,255,255,.08)"/>'
      + '<line x1="'+padL+'" y1="'+(padT+innerH/2)+'" x2="'+(W-padR)+'" y2="'+(padT+innerH/2)+'" stroke="rgba(255,255,255,.055)" stroke-dasharray="4,6"/>'
      + bars
      + '</svg>';
  }

  // 대시보드 매출 보고 위젯 — 매출이 기록된 가장 최근 날(오늘 이전) 기준.
  // 토·일·휴무일은 입력이 없어 자동으로 건너뜀 (예: 화요일에 금요일 데이터 표시)
  function renderSalesWidget() {
    const todayStr = _todayStr();
    const pastDays = Object.keys(salesDailyMap)
      .filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d) && d < todayStr)
      .sort();
    const refDay = pastDays.length ? pastDays[pastDays.length - 1] : '';
    const rec = (refDay && salesDailyMap[refDay]) || {};
    const w = rec.warranty || {};
    const f = rec.func || {};
    const dz = rec.disaster || {};
    const wl = Number(w.labor) || 0, wp = Number(w.parts) || 0;
    const fl = Number(f.labor) || 0, fp = Number(f.parts) || 0;
    const dl = Number(dz.labor) || 0, dp = Number(dz.parts) || 0;
    const received = Number(rec.received) || 0;
    const set = (id, v) => {
      const el = document.getElementById(id);
      if (el) el.textContent = '₩' + v.toLocaleString('ko-KR');
    };
    set('dash-w-labor', wl); set('dash-w-parts', wp); set('dash-w-total', wl + wp);
    set('dash-f-labor', fl); set('dash-f-parts', fp); set('dash-f-total', fl + fp);
    set('dash-d-labor', dl); set('dash-d-parts', dp); set('dash-d-total', dl + dp);
    set('dash-received', received);
    const dateEl = document.getElementById('daily-sales-date');
    if (dateEl) {
      if (refDay) {
        const wd = ['일','월','화','수','목','금','토'][new Date(refDay + 'T00:00:00').getDay()];
        dateEl.textContent = refDay.replace(/^\d{4}-/, '').replace('-', '/') + ' (' + wd + ') 기준';
      } else {
        dateEl.textContent = '매출 데이터 없음';
      }
    }
    renderSalesTrendChart(_last5Weekdays());

    // 이번 달 매출 — 부품(보증부품+기능부품) / 기능 공임 / 보증 공임, 주차별 집계
    const mo = _thisMonthStr();
    const monthDays = Object.keys(salesDailyMap).filter(d => d.startsWith(mo)).sort();
    let partsRun = 0, funcRun = 0, warrRun = 0;
    const wkTotals = {};
    monthDays.forEach(d => {
      const r = salesDailyMap[d] || {};
      const ww = r.warranty || {}, ff = r.func || {};
      const dp = (Number(ww.parts) || 0) + (Number(ff.parts) || 0);
      const df = Number(ff.labor) || 0;
      const dw = Number(ww.labor) || 0;
      partsRun += dp; funcRun += df; warrRun += dw;
      const wk = Math.ceil((parseInt(d.slice(8, 10), 10) || 1) / 7);
      wkTotals[wk] = (wkTotals[wk] || 0) + dp + df + dw;
    });
    const curWeek = Math.ceil((new Date().getDate()) / 7);
    const weeks = [];
    for (let w = 1; w <= Math.max(curWeek, 1); w++) {
      weeks.push({ label: w + '주', value: wkTotals[w] || 0 });
    }
    // 월별 매출 — 최근 12개월
    const monthAgg = {};
    Object.keys(salesDailyMap).forEach(d => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return;
      const r = salesDailyMap[d] || {};
      const ww = r.warranty || {}, ff = r.func || {};
      const tot = (Number(ww.parts) || 0) + (Number(ff.parts) || 0)
        + (Number(ff.labor) || 0) + (Number(ww.labor) || 0);
      const ym = d.slice(0, 7);
      monthAgg[ym] = (monthAgg[ym] || 0) + tot;
    });
    const months = Object.keys(monthAgg).sort().slice(-12)
      .map(ym => ({ label: (parseInt(ym.slice(5, 7), 10) || 0) + '월', value: monthAgg[ym] }));
    renderCumulativeSalesChart({
      weeks: weeks,
      months: months,
      partsAmount: partsRun,
      functionAmount: funcRun,
      depositAmount: warrRun,
      totalText:    '₩' + (partsRun + funcRun + warrRun).toLocaleString('ko-KR'),
      partsText:    '₩' + partsRun.toLocaleString('ko-KR'),
      functionText: '₩' + funcRun.toLocaleString('ko-KR')
    });
  }
  window._renderSalesWidget = renderSalesWidget;

  // ══════════════════════════════════════════════════════════════════
  //  일일 매출 보고 (새 구조) — salesDaily/{날짜} = {warranty:{labor,parts}, func:{labor,parts}, received}
  // ══════════════════════════════════════════════════════════════════
  const SALES_REPORT_FIELDS = ['w_labor','w_parts','f_labor','f_parts','d_labor','d_parts','received','kgm'];

  function _srNum(id) {
    const el = document.getElementById(id);
    return el ? (parseInt(String(el.value || '0').replace(/[^0-9]/g,''), 10) || 0) : 0;
  }

  function refreshSalesReportTotals() {
    const wt = document.getElementById('sv-w_total');
    const ft = document.getElementById('sv-f_total');
    const dt = document.getElementById('sv-d_total');
    if (wt) wt.textContent = '₩' + (_srNum('si-w_labor') + _srNum('si-w_parts')).toLocaleString('ko-KR');
    if (ft) ft.textContent = '₩' + (_srNum('si-f_labor') + _srNum('si-f_parts')).toLocaleString('ko-KR');
    if (dt) dt.textContent = '₩' + (_srNum('si-d_labor') + _srNum('si-d_parts')).toLocaleString('ko-KR');
  }
  window._refreshSalesReportTotals = refreshSalesReportTotals;

  function renderSalesReport() {
    const day = _getActiveSalesDate();
    const rec = salesDailyMap[day] || {};
    const w = rec.warranty || {};
    const f = rec.func || {};
    const dz = rec.disaster || {};
    const vals = {
      w_labor:  Number(w.labor) || 0,
      w_parts:  Number(w.parts) || 0,
      f_labor:  Number(f.labor) || 0,
      f_parts:  Number(f.parts) || 0,
      d_labor:  Number(dz.labor) || 0,
      d_parts:  Number(dz.parts) || 0,
      received: Number(rec.received) || 0,
      kgm:      Number(kgmDailyMap[day]) || 0
    };
    SALES_REPORT_FIELDS.forEach(k => {
      const hid = document.getElementById('si-' + k);
      if (hid) hid.value = String(vals[k]);
      const card = document.getElementById('sv-' + k);
      if (card) card.textContent = (k === 'kgm')
        ? (vals[k].toLocaleString('ko-KR') + '대')
        : ('₩' + vals[k].toLocaleString('ko-KR'));
    });
    refreshSalesReportTotals();
    const dlabel = document.getElementById('daily-report-date');
    if (dlabel) dlabel.textContent = (day === _todayStr()) ? (day + ' (오늘)') : day;
    const dinp = document.getElementById('sales-page-date');
    if (dinp && !dinp.value && window._activeSalesDate) dinp.value = window._activeSalesDate;
  }
  window._renderSalesReport = renderSalesReport;

  window._saveSalesReport = async function() {
    const day = _getActiveSalesDate();
    const data = {
      warranty: { labor: _srNum('si-w_labor'), parts: _srNum('si-w_parts') },
      func:     { labor: _srNum('si-f_labor'), parts: _srNum('si-f_parts') },
      disaster: { labor: _srNum('si-d_labor'), parts: _srNum('si-d_parts') },
      received: _srNum('si-received')
    };
    const kgm = _srNum('si-kgm');
    try {
      await update(ref(db, 'salesDaily/' + day), data);
      await update(ref(db, 'kgmDailyCount'), { [day]: kgm });
      showNotif(day + ' 매출 보고 저장 ');
    } catch(e) {
      console.error('saveSalesReport', e);
      showNotif('저장 실패: ' + (e.message || e), true);
    }
  };

  // 볼트 매출현황 엑셀(.xls/.xlsx) 파싱 → 보증·기능·수납금계 자동 채움
  function handleSalesExcel(file) {
    if (!file) return;
    const statusEl = document.getElementById('salesExcelStatus');
    window._loadXlsx(function() {
    const reader = new FileReader();
    reader.onload = function(ev) {
      try {
        const wb = XLSX.read(new Uint8Array(ev.target.result), { type: 'array' });
        const ws = wb.Sheets[wb.SheetNames[0]];
        const rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });
        const num = (v) => {
          if (typeof v === 'number') return v;
          const n = parseInt(String(v).replace(/[^0-9]/g, ''), 10);
          return Number.isFinite(n) ? n : 0;
        };
        let dateStr = '', w = null, f = null, received = null;
        let wCnt = 0, fCnt = 0;  // 보증 건수, 기능 건수 (제일 오른쪽 셀 r52)
        const dz = { labor: 0, parts: 0 };  // 파손+보험 합산
        rows.forEach(r => {
          const joined = r.join(' ');
          if (!dateStr && joined.indexOf('기준일자') >= 0) {
            const m = joined.match(/\d{4}-\d{2}-\d{2}/);
            if (m) dateStr = m[0];
          }
          // 보증: 공임 + 부품대를 합쳐 단일 금액으로
          if (!w && String(r[1]).trim() === '보증') { w = { labor: num(r[5]) + num(r[8]), parts: 0 }; wCnt = num(r[52]); }
          if (!f && String(r[3]).trim() === '기능') { f = { labor: num(r[5]), parts: num(r[8]) }; fCnt = num(r[52]); }
          const u3 = String(r[3]).trim();
          if (u3 === '파손' || u3 === '보험') { dz.labor += num(r[5]); dz.parts += num(r[8]); }
          if (received == null && String(r[1]).trim() === '총계') {
            received = num(r[46]);
          }
        });
        if (!dateStr || (!w && !f && received == null)) {
          if (statusEl) statusEl.textContent = '볼트 매출현황 양식이 아닌 것 같습니다 — 파일을 확인해주세요';
          return;
        }
        w = w || { labor: 0, parts: 0 };
        f = f || { labor: 0, parts: 0 };
        received = received || 0;
        if (window._setSalesDate) window._setSalesDate(dateStr);
        const dinp = document.getElementById('sales-page-date');
        if (dinp) dinp.value = dateStr;
        const fill = (k, v) => {
          const hid = document.getElementById('si-' + k);
          if (hid) hid.value = String(v);
          const card = document.getElementById('sv-' + k);
          if (card) card.textContent = '₩' + v.toLocaleString('ko-KR');
        };
        fill('w_labor', w.labor);
        fill('f_labor', f.labor); fill('f_parts', f.parts);
        fill('d_labor', dz.labor); fill('d_parts', dz.parts);
        fill('received', received);
        // KGM 정비 대수 = 보증 건수 + 기능 건수 (자동)
        const kgmTotal = wCnt + fCnt;
        const kgmHid = document.getElementById('si-kgm');
        if (kgmHid) kgmHid.value = String(kgmTotal);
        const kgmCard = document.getElementById('sv-kgm');
        if (kgmCard) kgmCard.textContent = kgmTotal + '대';
        refreshSalesReportTotals();
        if (statusEl) {
          statusEl.textContent = dateStr + ' 불러옴 · 정비대수 ' + kgmTotal + '대 자동 입력 — 확인 후 [저장]';
        }
        showNotif(dateStr + ' 매출 엑셀 불러옴 — [저장]을 누르면 기록됩니다');
      } catch(e) {
        console.error('handleSalesExcel', e);
        if (statusEl) statusEl.textContent = '엑셀 읽기 실패: ' + (e.message || e);
      }
    };
    reader.readAsArrayBuffer(file);
    }); // _loadXlsx
  }
  window._handleSalesExcel = handleSalesExcel;

  // 엑셀 드롭존 — 클릭/파일선택/드래그앤드롭
  (function bindSalesExcelDrop() {
    const drop = document.getElementById('salesExcelDrop');
    const input = document.getElementById('salesExcelInput');
    if (!drop || !input) return;
    drop.addEventListener('click', () => input.click());
    input.addEventListener('change', () => {
      if (input.files && input.files[0]) handleSalesExcel(input.files[0]);
      input.value = '';
    });
    ['dragenter','dragover'].forEach(ev =>
      drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('dragover'); }));
    ['dragleave','drop'].forEach(ev =>
      drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove('dragover'); }));
    drop.addEventListener('drop', (e) => {
      e.preventDefault();
      const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (file) handleSalesExcel(file);
    });
  })();

  // ══════════════════════════════════════════════════════════════════
  //  AOS 보험청구 미수금 / 입금 추적 (관리자 전용 — 매출 보고 > AOS)
  // ══════════════════════════════════════════════════════════════════
  // 쌍용(KGM) 차종 — 차량명에 아래 키워드가 들어가면 AOS에서 제외
  const KGM_MODELS = ['렉스턴','무쏘','무소','로디우스','코란도','액티언','엑티언','이스타나','체어맨','카이런','티볼리','토레스','토래스'];
  function _isKgmCar(carName) {
    const s = String(carName || '');
    return KGM_MODELS.some(k => s.indexOf(k) >= 0);
  }
  function _aosNum(v) {
    if (typeof v === 'number') return Math.round(v);
    const s = String(v == null ? '' : v).trim();
    if (!s) return 0;
    const f = parseFloat(s.replace(/,/g, ''));
    return Number.isFinite(f) ? Math.round(f) : 0;
  }
  function _aosWon(n) { return '₩' + (Number(n) || 0).toLocaleString('ko-KR'); }
  // 보험사가 오픈링크면 목록 맨 아래로
  function _isOpenlink(c) { return String((c && c.insurer) || '').indexOf('오픈링크') >= 0; }

  // 청구 한 건을 가르는 키 = 보험사 | 접수번호 | 차량번호.
  // 한 사고로 차 두 대가 들어오면 접수번호가 같아도 각각 받을 돈이라 따로 저장한다(2026-12-24).
  // 같은 차가 같은 접수번호로 두 번 있으면(추가·재청구) 하나만 남는다.
  function _aosClaimKey(c, fallback) {
    return ((c.insurer || '_') + '|' + (c.receiptNo || fallback || '') + '|' + (c.carNum || '')).replace(/[.#$/\[\]]/g, '_');
  }
  // 소유자가 *** 로 시작하면(***, ***88 등) 2팀 차량이라 우리 매출이 아니다. 000 · * 한 개는 우리 차(2026-12-24)
  function _aosTeam2(owner) { return String(owner || '').trim().startsWith('***'); }
  // 옛 자료는 키에 차량번호가 없다 → 저장된 키 대신 내용으로 다시 맞춰 비교한다
  function _aosNewlyPaid(latest, prev) {
    const paidBefore = {};
    Object.values(prev || {}).forEach(c => {
      if (c && (Number(c.payAmount) || 0) > 0) paidBefore[_aosClaimKey(c)] = true;
    });
    return Object.values(latest || {}).filter(c =>
      c && (Number(c.payAmount) || 0) > 0 && !paidBefore[_aosClaimKey(c)]);
  }

  let aosClaimsData = {};

  // 보험청구 현황 엑셀 파싱 → 소유자 ***로 시작(2팀) 제외 → 오늘 날짜로 저장
  function handleAosExcel(file) {
    if (!file) return;
    const statusEl = document.getElementById('aosExcelStatus');
    window._loadXlsx(function() {
    const reader = new FileReader();
    reader.onload = async function(ev) {
      try {
        const wb = XLSX.read(new Uint8Array(ev.target.result), { type: 'array' });
        const ws = wb.Sheets[wb.SheetNames[0]];
        const rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });
        const claims = {};
        let kept = 0, exStar = 0, exRentMinus = 0;
        for (let i = 1; i < rows.length; i++) {
          const r = rows[i];
          if (!r) continue;
          const carNum = String(r[7] || '').trim();      // H 차량번호
          if (!carNum) continue;
          if (_aosTeam2(r[9])) { exStar++; continue; }  // J 소유자
          const carName = String(r[8] || '').trim();      // I 차량명 (KGM 쌍용차 포함)
          const claimAmount = _aosNum(r[10]);              // K 청구금액
          // 렌트카(하/호/허 번호판)의 마이너스 청구는 제외
          if (claimAmount < 0 && /[하호허]/.test(carNum)) { exRentMinus++; continue; }
          const insurer = String(r[3] || '').trim();       // D 보험사
          const receiptNo = String(r[4] || '').trim();     // E 접수번호
          const key = _aosClaimKey({ insurer: insurer, receiptNo: receiptNo, carNum: carNum }, 'row' + i);
          claims[key] = {
            carNum: carNum, carName: carName, insurer: insurer, receiptNo: receiptNo,
            cover: String(r[5] || '').trim(),             // F 담보
            claimAmount: claimAmount,                      // K 청구금액
            claimDate: String(r[11] || '').trim(),         // L 청구일자
            payAmount: _aosNum(r[12]),                     // M 지급금액
            payDate: String(r[14] || '').trim(),           // O 지급일자
            status: String(r[15] || '').trim()             // P 상태
          };
          kept++;
        }
        if (!kept) {
          if (statusEl) statusEl.textContent = '유효한 청구 데이터를 찾지 못했어요 — 보험청구 현황 파일인지 확인해주세요';
          return;
        }
        const day = _todayStr();
        await set(ref(db, 'aosClaims/' + day), {
          uploadedAt: new Date().toISOString(),
          uploadedBy: (window._userEmail || ''),
          claims: claims
        });
        if (statusEl) {
          statusEl.textContent = day + ' 저장 완료 — ' + Object.keys(claims).length + '건 (제외: 소유자*** ' + exStar + ' · 렌트카 마이너스 ' + exRentMinus + ')';
        }
        showNotif('AOS 보험청구 ' + Object.keys(claims).length + '건 저장 — 미수금/입금이 갱신됩니다');
      } catch (e) {
        console.error('handleAosExcel', e);
        if (statusEl) statusEl.textContent = '파일을 읽지 못했어요 — 파일을 확인해주세요';
      }
    };
    reader.readAsArrayBuffer(file);
    }); // _loadXlsx
  }
  window._handleAosExcel = handleAosExcel;

  function renderAosReport() {
    const todayBox = document.getElementById('aosTodayBox');
    const owedBox = document.getElementById('aosOwedBox');
    const todayMeta = document.getElementById('aosTodayMeta');
    const owedMeta = document.getElementById('aosOwedMeta');
    if (!todayBox || !owedBox) return;
    const dates = Object.keys(aosClaimsData || {}).filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort();
    if (!dates.length) {
      todayBox.innerHTML = '<div class="aos-empty">아직 업로드된 보험청구 자료가 없어요. 위에서 엑셀을 올려주세요.</div>';
      owedBox.innerHTML = '';
      if (todayMeta) todayMeta.textContent = '';
      if (owedMeta) owedMeta.textContent = '';
      return;
    }
    const latestDate = dates[dates.length - 1];
    const latest = (aosClaimsData[latestDate] || {}).claims || {};
    const prevDate = dates.length >= 2 ? dates[dates.length - 2] : null;
    const prev = prevDate ? ((aosClaimsData[prevDate] || {}).claims || {}) : {};

    const paidNew = _aosNewlyPaid(latest, prev);
    // 미수 = 지급금액 없음 + 청구일자 있음 (청구 안 한 건은 아직 미수 아님)
    let owed = Object.keys(latest).map(k => latest[k]).filter(c =>
      (Number(c.payAmount) || 0) <= 0 && String(c.claimDate || '').trim() !== '');
    // 동일 차량에 자차·대물이 함께 미수면 → 자차만 반영 (대물 제외)
    const _carHasJacha = {};
    owed.forEach(c => { if (c.cover === '자차') _carHasJacha[c.carNum] = true; });
    owed = owed.filter(c => !(c.cover === '대물' && _carHasJacha[c.carNum]));

    const rowHtml = (c, cls, amt) =>
      '<div class="aos-row">'
      + '<div><div class="aos-car">' + esc(c.carNum) + ' <span class="aos-sub">' + esc(c.carName) + '</span></div>'
      + '<div class="aos-sub">' + esc(c.insurer) + (c.cover ? ' · ' + esc(c.cover) : '')
      + (c.status ? ' · ' + esc(c.status) : '')
      + (c.claimDate ? ' · 청구 ' + esc(c.claimDate) : '') + '</div></div>'
      + '<div class="aos-amt ' + cls + '">' + _aosWon(amt) + '</div>'
      + '</div>';

    if (!prevDate) {
      todayBox.innerHTML = '<div class="aos-empty">' + latestDate
        + ' 자료가 기준일로 저장됐어요. 내일 다시 올리면 그날 입금된 건이 여기 표시됩니다.</div>';
    } else if (!paidNew.length) {
      todayBox.innerHTML = '<div class="aos-empty">' + prevDate + ' 대비 새로 입금된 건이 없어요.</div>';
    } else {
      const sorted = paidNew.slice().sort((a, b) => {
        const ao = _isOpenlink(a) ? 1 : 0, bo = _isOpenlink(b) ? 1 : 0;
        if (ao !== bo) return ao - bo;
        return (Number(b.payAmount) || 0) - (Number(a.payAmount) || 0);
      });
      const sum = sorted.reduce((s, c) => s + (Number(c.payAmount) || 0), 0);
      todayBox.innerHTML =
        '<div class="aos-bigtotal paid"><span class="aos-bigtotal-label">입금 합계 · ' + sorted.length + '건</span>'
        + '<span class="aos-bigtotal-amt">' + _aosWon(sum) + '</span></div>'
        + sorted.map(c => rowHtml(c, 'paid', c.payAmount)).join('');
    }
    if (todayMeta) todayMeta.textContent = prevDate ? ('(' + prevDate + ' → ' + latestDate + ')') : ('기준일 ' + latestDate);

    if (!owed.length) {
      owedBox.innerHTML = '<div class="aos-empty">청구한 미수금이 없습니다.</div>';
    } else {
      // 3분류 — 타사차 / KGM(쌍용) / 오픈링크
      const G = { other: [], kgm: [], openlink: [] };
      owed.forEach(c => {
        if (_isOpenlink(c)) G.openlink.push(c);
        else if (_isKgmCar(c.carName)) G.kgm.push(c);
        else G.other.push(c);
      });
      const sumOf = (arr) => arr.reduce((s, c) => s + (Number(c.claimAmount) || 0), 0);
      const sOther = sumOf(G.other), sKgm = sumOf(G.kgm), sOpen = sumOf(G.openlink);
      const grand = sOther + sKgm + sOpen;
      const sumRow = (label, n, amt) =>
        '<div class="aos-summary-row"><span class="aos-summary-label">' + label + ' · ' + n + '건</span>'
        + '<span class="aos-summary-amt">' + _aosWon(amt) + '</span></div>';
      const summary =
        '<div class="aos-summary">'
        + sumRow('타사차', G.other.length, sOther)
        + sumRow('KGM (쌍용)', G.kgm.length, sKgm)
        + sumRow('오픈링크', G.openlink.length, sOpen)
        + '<div class="aos-summary-row total"><span class="aos-summary-label">총계 · ' + owed.length + '건</span>'
        + '<span class="aos-summary-amt">' + _aosWon(grand) + '</span></div>'
        + '</div>';
      const groupBlock = (label, arr) => {
        if (!arr.length) return '';
        const sorted = arr.slice().sort((a, b) => (Number(b.claimAmount) || 0) - (Number(a.claimAmount) || 0));
        return '<div class="aos-group-head"><span>' + label + ' · ' + sorted.length + '건</span>'
          + '<span class="aos-group-sum">' + _aosWon(sumOf(sorted)) + '</span></div>'
          + sorted.map(c => rowHtml(c, 'owed', c.claimAmount)).join('');
      };
      owedBox.innerHTML = summary
        + groupBlock('타사차', G.other)
        + groupBlock('KGM (쌍용)', G.kgm)
        + groupBlock('오픈링크', G.openlink);
    }
    if (owedMeta) owedMeta.textContent = owed.length ? (owed.length + '건 · ' + latestDate + ' 기준') : '';
  }
  window._renderAosReport = renderAosReport;

  // ── 대시보드 AOS 풀폭 띠 — 미수금 분류 + 최근 7일 일별 입금 ──
  // 컴팩트 원 표기 (만/억) — 카드 좁아도 짤리지 않게
  function _wonCompact(v) {
    const n = Number(v) || 0;
    if (n >= 100000000) {
      const eok = Math.round(n / 10000000) / 10;
      return '₩' + (eok % 1 === 0 ? eok.toFixed(0) : eok.toFixed(1)) + '억';
    }
    if (n >= 10000) return '₩' + Math.round(n / 10000).toLocaleString('ko-KR') + '만';
    return '₩' + n.toLocaleString('ko-KR');
  }
  function renderAosDashboardStrip() {
    const stripEl = document.getElementById('dashAosStrip');
    if (!stripEl) return;
    const dates = Object.keys(aosClaimsData || {}).filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort();
    if (!dates.length) { stripEl.style.display = 'none'; return; }
    stripEl.style.display = '';

    const latestDate = dates[dates.length - 1];
    const latest = (aosClaimsData[latestDate] || {}).claims || {};
    // 미수 = 지급금액 없음 + 청구일자 있음 + 자차/대물 dedup (같은 차 자차 있으면 대물 제외)
    let owed = Object.values(latest).filter(c =>
      (Number(c.payAmount) || 0) <= 0 && String(c.claimDate || '').trim() !== '');
    const _hj = {};
    owed.forEach(c => { if (c.cover === '자차') _hj[c.carNum] = true; });
    owed = owed.filter(c => !(c.cover === '대물' && _hj[c.carNum]));

    let total = 0, kgmAmt = 0, kgmCnt = 0, otherAmt = 0, otherCnt = 0, openAmt = 0, openCnt = 0;
    owed.forEach(c => {
      const amt = Number(c.claimAmount) || 0;
      total += amt;
      if (_isOpenlink(c)) { openAmt += amt; openCnt++; }
      else if (_isKgmCar(c.carName)) { kgmAmt += amt; kgmCnt++; }
      else { otherAmt += amt; otherCnt++; }
    });

    const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
    set('das-summary-note', '최신 업로드 기준 ' + latestDate.replace(/-/g, '.'));
    set('das-total', _wonCompact(total));
    set('das-other-amt', _wonCompact(otherAmt)); set('das-other-cnt', otherCnt + '건');
    set('das-kgm-amt',   _wonCompact(kgmAmt));   set('das-kgm-cnt',   kgmCnt + '건');
    set('das-open-amt',  _wonCompact(openAmt));  set('das-open-cnt',  openCnt + '건');

    // 최근 14일 일별 입금 — latest 스냅샷의 모든 청구 중 payAmount>0 & payDate 그룹
    const dailyMap = {};
    Object.values(latest).forEach(c => {
      const amt = Number(c.payAmount) || 0;
      const pd = String(c.payDate || '').trim();
      if (amt > 0 && /^\d{4}-\d{2}-\d{2}$/.test(pd)) {
        dailyMap[pd] = (dailyMap[pd] || 0) + amt;
      }
    });
    const today = new Date();
    const days = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(today); d.setDate(d.getDate() - i);
      const ds = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
      days.push({ date: ds, value: dailyMap[ds] || 0, label: (d.getMonth() + 1) + '/' + d.getDate() });
    }
    const total7 = days.reduce((s, x) => s + x.value, 0);
    set('das-chart-total', _wonCompact(total7));

    const mx = Math.max(1, ...days.map(d => d.value));
    const chartEl = document.getElementById('dasChart');
    if (chartEl) {
      chartEl.innerHTML = days.map(d => {
        const h = d.value > 0 ? Math.max(3, Math.round(d.value / mx * 100)) : 0;
        const compact = d.value >= 10000 ? Math.round(d.value / 10000) + '만' : '';
        return '<div class="das-bar">'
          + '<div class="das-bar-amt">' + (compact || '·') + '</div>'
          + '<div class="das-bar-track"><div class="das-bar-fill" style="height:' + h + '%;"></div></div>'
          + '<div class="das-bar-label">' + d.label + '</div>'
          + '</div>';
      }).join('');
    }
  }
  window._renderAosDashboardStrip = renderAosDashboardStrip;

  // ESC 키 = 열린 팝업/모달 닫기 (위에 뜬 것부터)
  document.addEventListener('keydown', function(e) {
    if (e.key !== 'Escape' && e.key !== 'Esc') return;
    const shown = (id) => {
      const el = document.getElementById(id);
      return el && el.style.display && el.style.display !== 'none';
    };
    if (shown('cameraModal')) { if (window._closeCameraModal) window._closeCameraModal(); return; }
    if (shown('photoLightbox')) { if (window._closeLightbox) window._closeLightbox(); return; }
    const opens = document.querySelectorAll('.modal-overlay.open');
    if (opens.length) { opens[opens.length - 1].classList.remove('open'); }
  });

  window._switchSalesCat = function(cat) {
    const kgm = document.getElementById('sales-cat-kgm');
    const aos = document.getElementById('sales-cat-aos');
    const kBtn = document.getElementById('salesCatKgmBtn');
    const aBtn = document.getElementById('salesCatAosBtn');
    const isAos = cat === 'aos';
    if (kgm) kgm.style.display = isAos ? 'none' : '';
    if (aos) aos.style.display = isAos ? '' : 'none';
    if (kBtn) kBtn.classList.toggle('active', !isAos);
    if (aBtn) aBtn.classList.toggle('active', isAos);
    if (isAos) { try { renderAosReport(); } catch (e) {} }
  };

  (function bindAosExcelDrop() {
    const drop = document.getElementById('aosExcelDrop');
    const input = document.getElementById('aosExcelInput');
    if (!drop || !input) return;
    drop.addEventListener('click', () => input.click());
    input.addEventListener('change', () => {
      if (input.files && input.files[0]) handleAosExcel(input.files[0]);
      input.value = '';
    });
    ['dragenter', 'dragover'].forEach(ev =>
      drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('dragover'); }));
    ['dragleave', 'drop'].forEach(ev =>
      drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove('dragover'); }));
    drop.addEventListener('drop', (e) => {
      e.preventDefault();
      const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (file) handleAosExcel(file);
    });
  })();

  // 날짜별 스냅숏이 쌓이지만(2026-10 기준 13개·2.7MB) 화면은 최신·직전 두 개만 쓴다 → 최근 2개만 받는다
  authReadyOnValue(query(ref(db, 'aosClaims'), orderByKey(), limitToLast(2)), function(snap) {
    aosClaimsData = snap.val() || {};
    try { renderAosReport(); } catch (e) {}
    try { renderAosDashboardStrip(); } catch (e) {}
  }, function(err) { console.warn('aosClaims subscribe', err); }, ['admin']);

  // 일일 매출 저장 (부품 / 기능) — 매출 보고 페이지에서 호출
  window._salesSavePage = async function(cat) {
    if (SALES_CATS.indexOf(cat) < 0) return;
    const inp = document.getElementById('sales-page-input-' + cat);
    if (!inp) return;
    const raw = String(inp.value || '').trim();
    if (raw === '') { showNotif('금액을 입력해주세요', true); inp.focus(); return; }
    const n = parseInt(raw, 10);
    if (!Number.isFinite(n) || n < 0 || n > 999999999) {
      showNotif('0 ~ 9억9천만원 범위로 입력', true);
      inp.focus(); inp.select();
      return;
    }
    const day = _getActiveSalesDate();
    try {
      await update(ref(db, 'salesDaily/' + day), { [cat]: n });
      showNotif(SALES_LABELS[cat] + ' ' + day + ' ' + _fmtKRW(n) + ' 저장 ');
      inp.value = '';
    } catch(e) {
      console.error('salesDaily save fail', e);
      showNotif('저장 실패: ' + (e.message || e), true);
    }
  };

  // KGM 오늘 정비 대수 저장 — 매출 보고 페이지에서 호출
  window._kgmDailySavePage = async function() {
    const inp = document.getElementById('sales-page-input-kgm');
    if (!inp) return;
    const raw = String(inp.value || '').trim();
    if (raw === '') { showNotif('대수를 입력해주세요', true); inp.focus(); return; }
    const n = parseInt(raw, 10);
    if (!Number.isFinite(n) || n < 0 || n > 999) {
      showNotif('0 ~ 999 사이 숫자만 입력', true);
      inp.focus(); inp.select();
      return;
    }
    const day = _getActiveSalesDate();
    try {
      await update(ref(db, 'kgmDailyCount'), { [day]: n });
      showNotif('KGM 정비 ' + day + ' ' + n + '대 저장 ');
      inp.value = '';
    } catch(e) {
      console.error('kgmDaily save fail', e);
      showNotif('저장 실패: ' + (e.message || e), true);
    }
  };

  // 매달 보증금 저장 — 매출 보고 페이지에서 호출
  window._depositSave = async function() {
    const inp = document.getElementById('deposit-input');
    if (!inp) return;
    const raw = String(inp.value || '').trim();
    if (raw === '') { showNotif('보증금액을 입력해주세요', true); inp.focus(); return; }
    const n = parseInt(raw, 10);
    if (!Number.isFinite(n) || n < 0 || n > 999999999) {
      showNotif('0 ~ 9억9천만원 범위로 입력', true);
      inp.focus(); inp.select();
      return;
    }
    const mo = _getActiveSalesMonth();
    try {
      await update(ref(db, 'monthlyDeposit'), { [mo]: n });
      showNotif(mo + ' 보증 ' + _fmtKRW(n) + ' 저장 ');
      inp.value = '';
    } catch(e) {
      console.error('deposit save fail', e);
      showNotif('저장 실패: ' + (e.message || e), true);
    }
  };

  // ── KGM 일일 카운트 저장 — 입력값 → 오늘 자리에 덮어쓰기 ──
  function kgmTodayStr() { return window.KgmSafety.date(); }
  window._kgmDailySave = async function() {
    const inp = document.getElementById('kgm-today-input');
    if (!inp) return;
    const raw = String(inp.value || '').trim();
    if (raw === '') { showNotif('숫자를 입력해주세요', true); inp.focus(); return; }
    const n = parseInt(raw, 10);
    if (!Number.isFinite(n) || n < 0 || n > 999) {
      showNotif('0 ~ 999 사이 숫자만 입력', true);
      inp.focus(); inp.select();
      return;
    }
    try {
      await update(ref(db, 'kgmDailyCount'), { [kgmTodayStr()]: n });
      showNotif('오늘 정비 ' + n + '대 저장됨 ');
      inp.value = '';  // 저장 후 입력란 비움
    } catch(e) {
      console.error('kgmDaily save fail', e);
      showNotif('저장 실패: ' + (e.message || e), true);
    }
  };

  function getList() {
    return Object.entries(records).map(([id, val]) => ({ id, ...val }));
  }
  window._carBoardList = getList;

  // Calendar reads the existing admission subscription; all edits use the existing form.
  window.KgmOpsCalendarBridge = {
    getRecords:function(){
      if(window._userRole!=='admin')return [];
      return Object.entries(records).map(([id,r])=>({id,carNum:r.carNum,carModel:r.carModel,name:r.name,inDate:r.inDate,outDate:r.outDate,status:r.status}));
    }
  };

  window._getIdToken=async function(){if(!auth.currentUser||!['admin','staff'].includes(window._userRole))throw new Error('직원 로그인이 필요합니다.');return auth.currentUser.getIdToken();};

  // Isolated guide bridge: existing admissions/auth are reused without a new listener.
  window.KgmRepairBridge={
    config:window.KGM_REPAIR_CONFIG||{enabled:false,apiBase:''},selection:null,
    get role(){return window._userRole;},
    getToken:async function(){if(!auth.currentUser||window._userRole!=='admin')throw new Error('직원 로그인이 필요합니다.');return auth.currentUser.getIdToken();},
    getRecords:function(){if(window._userRole!=='admin')return [];return getList().map(function(r){return {id:r.id,carNum:r.carNum,carModel:r.carModel,name:r.name,phone:r.phone,inDate:r.inDate,outDate:r.outDate,status:r.status,insJacha:r.insJacha||'',sourceShop:r.sourceShop||''};});}
  };

  function recordTimeValue(r) {
    const t = new Date(r.createdAt || '').getTime();
    return Number.isFinite(t) ? t : 0;
  }
  function sortByInDateNewestRegistered(a, b) {
    const dateDiff = new Date(b.inDate || 0) - new Date(a.inDate || 0);
    if (dateDiff) return dateDiff;
    const createdDiff = recordTimeValue(b) - recordTimeValue(a);
    if (createdDiff) return createdDiff;
    return String(b.id || '').localeCompare(String(a.id || ''));
  }

  function _activePage() {
    const el = document.querySelector('.page.active');
    return el ? el.id.replace('page-','') : 'dashboard';
  }
  function refreshAll() {
    try { if(_activePage()==='opscalendar'&&window._renderOpsCalendar)window._renderOpsCalendar(); } catch(e) { console.error('ops calendar:',e); }
    try { renderDashboard(); } catch(e) { console.error('renderDashboard error:', e); }
    try { if(_activePage()==='carboard'&&window._renderCarBoard)window._renderCarBoard(); } catch(e) { console.error('carboard:',e); }
    try { if(_activePage()==='carprogress'&&window._renderCarProgress)window._renderCarProgress(); } catch(e) { console.error('car progress:',e); }
    try { renderList(); } catch(e) { console.error('renderList error:', e); }
    try { renderComplete(); } catch(e) {
      // 에러 발생 시 화면에 직접 표시
      var el = document.getElementById('complete-empty');
      if(el) { el.style.display='block'; el.innerHTML='<div class="empty-icon"></div><div>renderComplete 에러: '+e.message+'</div>'; }
    }
    try { renderOut(); } catch(e) { console.error('renderOut error:', e); }
    try { initYearSelect(); renderStats(); } catch(e) { console.error('renderStats error:', e); }
  }

  // ---- HELPERS ----
  function statusBadge(s) {
    const map = { '입고': 'badge-in', '수리대기': 'badge-wait', '수리중': 'badge-repair', '금일 출고예정': 'badge-pickup-today', '수리완료': 'badge-done', '출고': 'badge-out', '미수리 출고': 'badge-out-norepair', '전손처리': 'badge-total-loss' };
    return `<span class="badge ${map[s]||''}"><span class="bdot"></span>${s}</span>`;
  }
  function locationBadge(loc, status) {
    if (!loc) return '-';
    if (status === '출고' || status === '미수리 출고') return '-';
    const colors = { '1층':'#a78bfa', '판금':'#f472b6', '도장':'#fb923c', '정비':'#34d399', '도장대기중':'#fbbf24', '조립대기중':'#2dd4bf', '조립중':'#84cc16', '4층':'#c9a27e', '5층':'#60a5fa', '지하':'#94a3b8' };
    const c = colors[loc]||'#94a3b8';
    return `<span class="loc-badge" data-loc="${esc(loc)}" style="display:inline-block;white-space:nowrap;background:${c}22;color:${c};padding:2px 10px;border-radius:5px;font-size:12px;font-weight:700;border:1px solid ${c}44;">${loc}</span>`;
  }
  // 블랙 등록 차량 표시 (목록 차량번호 아래·상세 팝업). 사유는 관리자에게만, 관리자는 눌러서 블랙 관리로 이동.
  function blacklistTag(carNum) {
    const e = window._getBlacklistEntry(carNum);
    if (!e) return '';
    const admin = window._isAdmin();
    const title = admin ? '블랙 등록 차량 — ' + (e.reason || '사유 미입력') + ' (누르면 블랙 관리)' : '블랙 등록 차량';
    return `<span class="bl-car-badge" title="${esc(title)}"${admin ? ` role="button" tabindex="0" onclick="switchPage('blacklist')"` : ''}>블랙</span>`;
  }
  function blacklistDetailNote(carNum) {
    const e = window._getBlacklistEntry(carNum);
    if (!e || !window._isAdmin()) return '';
    const sev = e.severity === 'high' ? '높음' : e.severity === 'low' ? '낮음' : '중간';
    const added = e.addedAt ? String(e.addedAt).slice(0, 10) : '-';
    return `<div class="bl-detail-note"><b>블랙 등록 차량</b> · 심각도 ${sev} · 등록일 ${esc(added)}<div>${esc(e.reason || '사유 미입력')}</div></div>`;
  }
  function insBadge(val, label) {
    if (!val) return `<span style="color:var(--text-dim);font-size:12px;">-</span>`;
    return `<span style="display:inline-flex;align-items:center;gap:4px;white-space:nowrap;"><span style="font-size:10px;color:var(--text-dim);">${esc(label)}</span><span style="background:rgba(75,156,255,0.12);color:var(--blue);padding:2px 7px;border-radius:5px;font-size:12px;white-space:nowrap;">${esc(val)}</span></span>`;
  }
  function fmt(d) { if (!d) return '-'; const x = new Date(d); return `${x.getMonth()+1}/${x.getDate()}`; }
  function fmtCost(v) { return (!v || v==0) ? '-' : Number(v).toLocaleString()+'원'; }
  function repairCell(text, limit) {
    if (!text) return '-';
    const max = limit || 20;
    const escaped = esc(text);
    const short = text.length > max ? esc(text.substring(0,max))+'…' : escaped;
    const hasMore = text.length > max;
    if (!hasMore) return `<span style="font-size:13px;">${escaped}</span>`;
    return `<span class="repair-cell" onclick="toggleRepair(this)" data-full="${escaped}" data-short="${short}" style="cursor:pointer;font-size:13px;color:var(--text);">${short}<span style="margin-left:5px;font-size:10px;white-space:nowrap;color:#f5a623;background:rgba(245,166,35,0.12);padding:1px 6px;border-radius:4px;border:1px solid rgba(245,166,35,0.3);">더보기</span></span>`;
  }
  window.toggleRepair = function(el) {
    const isFull = el.dataset.expanded === 'true';
    if (isFull) {
      el.innerHTML = el.dataset.short + `<span style="margin-left:5px;font-size:10px;white-space:nowrap;color:#f5a623;background:rgba(245,166,35,0.12);padding:1px 6px;border-radius:4px;border:1px solid rgba(245,166,35,0.3);">더보기</span>`;
      el.dataset.expanded = 'false';
      el.style.whiteSpace = '';
    } else {
      el.innerHTML = el.dataset.full + `<span style="margin-left:5px;font-size:10px;white-space:nowrap;color:var(--text-dim);background:rgba(124,130,150,0.12);padding:1px 6px;border-radius:4px;border:1px solid rgba(124,130,150,0.3);">접기</span>`;
      el.dataset.expanded = 'true';
      el.style.whiteSpace = 'pre-wrap';
    }
  };

  // 위치별 색 (시인성 — 위치마다 다른 색)
  const LOC_CHIP_COLORS = {
    '1층': '#a78bfa', '판금': '#f472b6', '도장': '#fb923c', '정비': '#34d399',
    '도장대기중': '#fbbf24', '조립대기중': '#2dd4bf', '조립중': '#84cc16',
    '4층': '#c9a27e', '5층': '#60a5fa', '지하': '#94a3b8'
  };
  // 상태별 색
  const STATUS_CHIP_COLORS = {
    '입고': '#fb923c', '수리대기': '#fbbf24', '수리중': '#3b82f6',
    '금일 출고예정': '#8b5cf6', '수리완료': '#10b981', '출고': '#64748b', '미수리출고': '#ef4444', '전손처리': '#ef4444'
  };
  function _chipStyle(c) {
    return `--chip-color:${c};background:linear-gradient(135deg,${c}2e,${c}10);border-color:${c}66;color:${c};`;
  }

  // 위치 빠른변경 셀
  function locationQuickCell(id, loc, status) {
    if (status === '출고' || status === '미수리 출고') return '-';
    const label = loc || '위치없음';
    const emptyClass = loc ? '' : ' empty';
    const styleAttr = loc ? ` style="${_chipStyle(LOC_CHIP_COLORS[loc] || '#94a3b8')}"` : '';
    return `<button class="ops-chip ops-location${emptyClass}" data-loc="${esc(loc || '')}"${styleAttr} onclick="openLocPicker('${id}','${loc||''}')" type="button" title="클릭하여 위치 선택"><span>${esc(label)}</span></button>`;
  }

  // 상태 빠른변경 셀
  function statusQuickCell(id, status) {
    const key = (status || '').replace(/\s/g, '');
    const styleAttr = ` style="${_chipStyle(STATUS_CHIP_COLORS[key] || '#94a3b8')}"`;
    return `<button class="ops-chip ops-status status-${esc(key)}"${styleAttr} onclick="openStatusPicker('${id}','${status}')" type="button" title="클릭하여 상태 선택"><span>${esc(status || '상태없음')}</span></button>`;
  }

  window.openStatusPicker = function(id, current) {
    document.getElementById('statusPickerId').value = id;
    document.querySelectorAll('.status-pick-btn').forEach(btn => {
      btn.style.opacity = btn.dataset.val === current ? '1' : '0.5';
      btn.style.transform = btn.dataset.val === current ? 'scale(1.05)' : 'scale(1)';
    });
    document.getElementById('statusPickerModal').classList.add('open');
  };

  window.saveStatus = async function(val) {
    const id = document.getElementById('statusPickerId').value;
    const updateData = { status: val, updatedAt: new Date().toISOString() };
    if (val === '출고' || val === '미수리 출고') updateData.outDate = window.KgmSafety.date();
    try {
      await update(ref(db, `records/${id}`), updateData);
      showNotif(`상태가 "${val}"(으)로 변경되었습니다 `);
    } catch(e) { showNotif('변경 실패', true); }
    document.getElementById('statusPickerModal').classList.remove('open');
  };

  // 위치 선택 팝업 열기
  window.openLocPicker = function(id, current) {
    document.getElementById('locPickerId').value = id;
    document.querySelectorAll('.loc-pick-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.val === current);
    });
    document.getElementById('locPickerModal').classList.add('open');
  };

  // 위치 저장
  window.saveLocation = async function(val) {
    const id = document.getElementById('locPickerId').value;
    try {
      await update(ref(db, `records/${id}`), { location: val, updatedAt: new Date().toISOString() });
      showNotif(`위치가 "${val}"(으)로 변경되었습니다 `);
    } catch(e) { showNotif('변경 실패', true); }
    document.getElementById('locPickerModal').classList.remove('open');
  };

  // 현황판 우선순위 저장 ('' | '우선' | '긴급') — 해당 차량의 priority 필드만 갱신
  window._saveCarPriority = async function(id, val) {
    try {
      await update(ref(db, `records/${id}`), { priority: val || '', updatedAt: new Date().toISOString() });
      showNotif(val ? `우선순위: ${val}` : '우선순위를 해제했습니다');
    } catch(e) { showNotif('변경 실패', true); }
  };

  window.clearLocation = async function() {
    const id = document.getElementById('locPickerId').value;
    try {
      await update(ref(db, `records/${id}`), { location: '', updatedAt: new Date().toISOString() });
      showNotif('위치가 초기화되었습니다');
    } catch(e) { showNotif('변경 실패', true); }
    document.getElementById('locPickerModal').classList.remove('open');
  };

  // ---- DASHBOARD ----
  function _weekRange(offset) {
    const now = new Date();
    const day = now.getDay() || 7; // 일요일=7로 처리
    const monday = new Date(now);
    monday.setDate(now.getDate() - day + 1 + offset * 7);
    monday.setHours(0,0,0,0);
    const sunday = new Date(monday);
    sunday.setDate(monday.getDate() + 6);
    sunday.setHours(23,59,59,999);
    return { start: monday.getTime(), end: sunday.getTime() };
  }
  function renderOutSchedule() {
    const list = getList().filter(r => r.status !== '출고' && r.status !== '미수리 출고' && r.outDate);
    const tw = _weekRange(0);
    const nw = _weekRange(1);
    const inRange = (d, r) => { const t = new Date(d).getTime(); return !isNaN(t) && t >= r.start && t <= r.end; };
    const thisWk = list.filter(r => inRange(r.outDate, tw)).sort((a,b)=> new Date(a.outDate)-new Date(b.outDate));
    const nextWk = list.filter(r => inRange(r.outDate, nw)).sort((a,b)=> new Date(a.outDate)-new Date(b.outDate));
    const dayLabel = (d) => { const x = new Date(d); const wk = ['일','월','화','수','목','금','토'][x.getDay()]; return `${x.getMonth()+1}/${x.getDate()}(${wk})`; };
    const itemHtml = (r) => `<div class="item" onclick="openDetailModal('${esc(r.id)}')" title="클릭하여 상세보기"><div class="car">${esc(r.carNum)}${r.carModel ? ` <span style="font-size:11px;color:var(--text-dim);font-weight:500;">${esc(r.carModel)}</span>` : ''}</div><div class="meta"><span class="nm">${esc(r.name)||'-'}</span><span>${dayLabel(r.outDate)}</span></div></div>`;
    const tEl = document.getElementById('outSideThis');
    const nEl = document.getElementById('outSideNext');
    if (tEl) tEl.innerHTML = thisWk.length ? thisWk.map(itemHtml).join('') : `<div class="empty-mini">예정 없음</div>`;
    if (nEl) nEl.innerHTML = nextWk.length ? nextWk.map(itemHtml).join('') : `<div class="empty-mini">예정 없음</div>`;
    const tc = document.getElementById('outSideThisCnt');
    const nc = document.getElementById('outSideNextCnt');
    if (tc) tc.textContent = thisWk.length;
    if (nc) nc.textContent = nextWk.length;
  }

  // ══════════════════════════════════════════════════════════════════
  //  목록 페이지네이션 — 현황/입출고/출고완료 (검색·필터는 전체에 적용 후 페이지 분할)
  // ══════════════════════════════════════════════════════════════════
  const PAGE_SIZE = 20;        // 한 페이지에 보일 차량 수
  const _pageState = {};       // { key: 현재 페이지 }
  const _pageSig = {};         // { key: 직전 검색·필터 시그니처 }
  // 검색/필터가 바뀌면 1페이지로 리셋. 전체(data)는 이미 필터링된 배열.
  function _paginate(key, data, sig) {
    if (_pageSig[key] !== sig) { _pageSig[key] = sig; _pageState[key] = 1; }
    const total = data.length;
    const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
    let page = _pageState[key] || 1;
    if (page > totalPages) { page = totalPages; _pageState[key] = page; }
    const start = (page - 1) * PAGE_SIZE;
    return { pageData: data.slice(start, start + PAGE_SIZE), page, totalPages, total };
  }
  window._gotoPage = function(key, n, fnName) {
    _pageState[key] = n;
    try { if (typeof window[fnName] === 'function') window[fnName](); } catch(e) { console.error(e); }
    const map = { dashboard: 'page-status', list: 'page-list', out: 'page-out' };
    const pg = document.getElementById(map[key]);
    const tw = pg && pg.querySelector('.table-wrap');
    if (tw && tw.scrollIntoView) tw.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  function _renderPager(containerId, key, page, totalPages, total, fnName) {
    const el = document.getElementById(containerId);
    if (!el) return;
    if (totalPages <= 1) { el.innerHTML = ''; return; }
    const win = 2;
    let lo = Math.max(1, page - win), hi = Math.min(totalPages, page + win);
    if (page <= win) hi = Math.min(totalPages, 1 + win * 2);
    if (page > totalPages - win) lo = Math.max(1, totalPages - win * 2);
    const btn = (n, label, opts) => {
      const o = opts || {};
      return '<button class="pager-btn' + (o.active ? ' active' : '') + '"' +
        (o.disabled ? ' disabled' : '') +
        ' onclick="window._gotoPage(\'' + key + '\',' + n + ',\'' + fnName + '\')">' + label + '</button>';
    };
    let b = btn(page - 1, '‹', { disabled: page === 1 });
    if (lo > 1) { b += btn(1, '1'); if (lo > 2) b += '<span class="pager-gap">…</span>'; }
    for (let n = lo; n <= hi; n++) b += btn(n, String(n), { active: n === page });
    if (hi < totalPages) { if (hi < totalPages - 1) b += '<span class="pager-gap">…</span>'; b += btn(totalPages, String(totalPages)); }
    b += btn(page + 1, '›', { disabled: page === totalPages });
    const from = (page - 1) * PAGE_SIZE + 1, to = Math.min(total, page * PAGE_SIZE);
    el.innerHTML = '<div class="pager-info">' + total + '대 중 ' + from + '–' + to + '</div><div class="pager-btns">' + b + '</div>';
  }

  function renderDashboard() {
    if (LOCAL_DASHBOARD_PREVIEW) {
      renderLocalDashboardPreview();
      return;
    }
    const list = getList();
    const active = list.filter(r => r.status !== '출고' && r.status !== '미수리 출고' && r.status !== '전손처리');  // 전손처리는 현재 입고 숫자에서 뺌(현황목록·현황판과 같은 기준)
    const today = window.KgmSafety.date();
    document.getElementById('stat-total').textContent = active.length;
    document.getElementById('stat-wait').textContent = list.filter(r=>r.status==='수리대기').length;
    document.getElementById('stat-repair').textContent = list.filter(r=>r.status==='수리중').length;
    document.getElementById('stat-done').textContent = list.filter(r => r.status === '수리완료' || r.status === '금일 출고예정').length;
    document.getElementById('stat-today').textContent = list.filter(r=>r.inDate===today).length;

    // 정비차량 (KGM) 일일 카운트 — kgmDailyMap 기반
    const thisMonth = today.slice(0, 7); // 'YYYY-MM'
    const setText = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
    const todayCount = kgmDailyMap[today] || 0;
    let monthSum = 0;
    Object.entries(kgmDailyMap).forEach(([day, cnt]) => { if (day.startsWith(thisMonth)) monthSum += cnt; });
    setText('stat-kgm-today', todayCount);
    setText('stat-kgm-month', monthSum);

    // 이번 주 (월요일 ~ 오늘) 누적
    const nowD = new Date();
    const dow = nowD.getDay(); // 0=일, 1=월, ..., 6=토
    const daysFromMon = (dow + 6) % 7; // 월=0, 일=6
    const weekStart = new Date(nowD); weekStart.setDate(nowD.getDate() - daysFromMon); weekStart.setHours(0,0,0,0);
    let weekSum = 0;
    Object.entries(kgmDailyMap).forEach(([day, cnt]) => {
      const d = new Date(day + 'T00:00:00');
      if (d >= weekStart && d <= nowD) weekSum += cnt;
    });
    setText('stat-kgm-week', weekSum);

    // 이번 분기 (1~3월=Q1, 4~6=Q2, 7~9=Q3, 10~12=Q4)
    const curMonth = nowD.getMonth(); // 0-11
    const qStartMonth = Math.floor(curMonth / 3) * 3;
    const qStart = new Date(nowD.getFullYear(), qStartMonth, 1);
    let quarterSum = 0;
    Object.entries(kgmDailyMap).forEach(([day, cnt]) => {
      const d = new Date(day + 'T00:00:00');
      if (d >= qStart && d <= nowD) quarterSum += cnt;
    });
    setText('stat-kgm-quarter', quarterSum);

    // 인사이트: 이번 달 일평균 (지난 일수 기준)
    const daysIntoMonth = nowD.getDate(); // 1-31
    const avg = (monthSum / daysIntoMonth).toFixed(1);
    setText('kgm-daily-avg', avg);

    // 인사이트: 지난 주 대비 (지난 주 월~일 합계 vs 이번 주까지 합계)
    const lastWeekStart = new Date(weekStart); lastWeekStart.setDate(weekStart.getDate() - 7);
    const lastWeekEnd = new Date(weekStart); lastWeekEnd.setDate(weekStart.getDate() - 1); lastWeekEnd.setHours(23,59,59,999);
    let lastWeekSum = 0;
    Object.entries(kgmDailyMap).forEach(([day, cnt]) => {
      const d = new Date(day + 'T00:00:00');
      if (d >= lastWeekStart && d <= lastWeekEnd) lastWeekSum += cnt;
    });
    const diff = weekSum - lastWeekSum;
    const diffEl = document.getElementById('kgm-week-diff');
    if (diffEl) {
      if (lastWeekSum === 0 && weekSum === 0) {
        diffEl.textContent = '—';
        diffEl.style.color = '#a0a4ac';
      } else if (diff > 0) {
        diffEl.textContent = '+' + diff + '대 ↑';
        diffEl.style.color = '#69db7c';
      } else if (diff < 0) {
        diffEl.textContent = diff + '대 ↓';
        diffEl.style.color = '#ff8787';
      } else {
        diffEl.textContent = '동일';
        diffEl.style.color = '#a0a4ac';
      }
    }

    // 메타: 저장 상태 안내
    const metaEl = document.getElementById('kgm-today-meta');
    if (metaEl) metaEl.textContent = todayCount > 0 ? '저장됨' : '하루 끝에 저장';

    renderKgmIntakeChart();  // kgmDailyMap 사용
    renderLocationDonut(active);
    renderDashboardOps(active, list);
    renderTrendWaitList(list);

    // 월별 통계도 대시보드로 통합됨 → 같이 렌더
    if (typeof initYearSelect === 'function') { try { initYearSelect(); } catch(e){} }
    if (typeof renderStats === 'function') { try { renderStats(); } catch(e){} }

    renderOutSchedule();

    const dq = (document.getElementById('dashSearchInput')?.value||'').toLowerCase().trim();
    const dLoc = document.getElementById('dashFilterLoc')?.value||'';
    const dSt = document.getElementById('dashFilterStatus')?.value||'';
    const resultEl = document.getElementById('dashSearchResult');

    const show = list.filter(r => {
      if (r.status === '출고' || r.status === '미수리 출고' || r.status === '전손처리') return false;  // 전손처리는 현황목록에서 숨김(입출고 목록·현황판엔 그대로)
      const mq = !dq || (r.carNum||'').toLowerCase().includes(dq) || (r.carModel||'').toLowerCase().includes(dq) || (r.name||'').toLowerCase().includes(dq) || (r.phone||'').includes(dq) || (r.repair||'').toLowerCase().includes(dq) || (r.rent||'').toLowerCase().includes(dq);
      const ml = !dLoc || (r.location||'') === dLoc;
      const ms = !dSt || r.status === dSt;
      return mq && ml && ms;
    }).sort(sortByInDateNewestRegistered);
    _setExcelRows('dashboard', show, dq, 'dashExcelBtn');

    const recentTbody = document.getElementById('recent-dashboard-tbody');
    if (recentTbody) {
      const recent = show.slice(0, 5);
      recentTbody.innerHTML = recent.length ? recent.map(r => `
        <tr>
          <td>${fmt(r.inDate)}</td>
          <td><span class="car-num" tabindex="0" role="button" onclick="openDetailModal('${esc(r.id)}')" style="cursor:pointer;" title="클릭하여 상세보기">${esc(r.carNum)}</span>${blacklistTag(r.carNum)}${srcTag(r)}</td>
          <td>${esc(r.carModel)||'-'}</td>
          <td>${statusQuickCell(r.id, r.status)}</td>
        </tr>`).join('') : `<tr><td colspan="4" class="empty" style="padding:22px">최근 입고 차량이 없습니다</td></tr>`;
    }

    if (dq || dLoc || dSt) {
      resultEl.style.display = 'block';
      resultEl.textContent = `검색 결과: ${show.length}대` + (dq ? ` (\"${dq}\")` : '') + (dLoc ? ` · 위치: ${dLoc}` : '') + (dSt ? ` · 상태: ${dSt}` : '');
    } else {
      resultEl.style.display = 'none';
    }

    const tbody = document.getElementById('dashboard-tbody');
    if (!show.length) { tbody.innerHTML = `<tr><td colspan="11" class="empty" style="padding:30px">${(dq||dLoc||dSt) ? '검색 결과가 없습니다' : '입고 차량이 없습니다'}</td></tr>`; _renderPager('dashboard-pager','dashboard',1,1,0,'renderDashboard'); return; }
    const pg = _paginate('dashboard', show, dq + '|' + dLoc + '|' + dSt);
    tbody.innerHTML = pg.pageData.map(r => `
      <tr class="${r.carType === '현대해상' ? 'hyundai-partner-row' : ''}">
        <td><span class="car-num" tabindex="0" role="button" onclick="openDetailModal('${esc(r.id)}')" style="cursor:pointer;" title="클릭하여 상세보기"> ${esc(r.carNum)}</span>${r.carType === '현대해상' ? '<span class="hyundai-partner-badge">현대해상</span>' : ''}${blacklistTag(r.carNum)}${srcTag(r)}</td>
        <td>${esc(r.carModel)||'-'}</td>
        <td>${phoneCell(r.phone)}</td>
        <td>${locationQuickCell(r.id, r.location, r.status)}</td>
        <td>${statusQuickCell(r.id, r.status)}</td>
        <td>${insBadge(r.insDaemul,'대물')}</td>
        <td>${insBadge(r.insJacha,'자차')}</td>
        <td>${repairCell(r.repair, 30)}</td>
        <td>${fmt(r.inDate)}</td>
        <td>${r.rent ? `<span style="background:rgba(251,146,60,0.12);color:#fb923c;padding:2px 8px;border-radius:5px;font-size:12px;font-weight:600;"> ${esc(r.rent)}</span>` : '-'}</td>
        <td><button class="btn btn-ghost btn-sm" onclick="window._openModal('${esc(r.id)}')">수정</button>${window._repairGuideButton?window._repairGuideButton(r.id):''}</td>
      </tr>`).join('');
    _renderPager('dashboard-pager', 'dashboard', pg.page, pg.totalPages, pg.total, 'renderDashboard');
  }

  // ── 정비차량 (KGM) 입고 추이 SVG 차트 — 평일(월~금) 14일, kgmDailyMap 기반 ──
  function renderKgmIntakeChart() {
    const el = document.getElementById('kgmIntakeChart');
    if (!el) return;
    const today = new Date();
    const todayStr = today.getFullYear() + '-' + String(today.getMonth()+1).padStart(2,'0') + '-' + String(today.getDate()).padStart(2,'0');
    const days = [];
    const cur = new Date(today);
    // 오늘부터 거슬러 평일(토·일 제외) 14개 수집
    while (days.length < 14) {
      const dow = cur.getDay();
      if (dow !== 0 && dow !== 6) {
        const ds = cur.getFullYear() + '-' + String(cur.getMonth()+1).padStart(2,'0') + '-' + String(cur.getDate()).padStart(2,'0');
        days.unshift({
          date: ds,
          count: kgmDailyMap[ds] || 0,
          label: (cur.getMonth()+1) + '/' + cur.getDate(),
          dow: ['일','월','화','수','목','금','토'][dow],
          isToday: ds === todayStr,
          isWeekend: false
        });
      }
      cur.setDate(cur.getDate() - 1);
    }
    const max = Math.max(2, ...days.map(d => d.count));
    const w = 760, h = 210, padL = 32, padR = 16, padB = 46, padT = 18;
    const innerW = w - padL - padR;
    const innerH = h - padT - padB;
    const slot = innerW / days.length;
    const yTicks = [0, Math.ceil(max/2), max];

    const yLines = yTicks.map(v => {
      const y = h - padB - (innerH * v) / max;
      return `<line x1="${padL}" y1="${y}" x2="${w-padR}" y2="${y}" stroke="rgba(255,255,255,.06)" stroke-dasharray="3,3"/>` +
             `<text x="${padL-6}" y="${y+3}" text-anchor="end" font-size="10" fill="#a0a4ac" font-family="JetBrains Mono,monospace">${v}</text>`;
    }).join('');

    const points = days.map((d, i) => {
      const x = padL + i * slot + slot / 2;
      const y = h - padB - (innerH * d.count) / max;
      return { x, y, d };
    });
    const linePath = points.map((p, i) => (i ? 'L' : 'M') + p.x.toFixed(1) + ' ' + p.y.toFixed(1)).join(' ');
    const areaPath = linePath + ` L ${points[points.length-1].x.toFixed(1)} ${h-padB} L ${points[0].x.toFixed(1)} ${h-padB} Z`;

    const labels = points.map((p, i) => {
      const d = p.d;
      const labelColor = d.isWeekend ? '#94a3b8' : '#c1c5cc';
      return `<g>` +
        `<circle cx="${p.x}" cy="${p.y}" r="${d.isToday ? 4 : 3}" fill="${d.isToday ? '#c4b5fd' : '#8b5cf6'}" stroke="#111827" stroke-width="2"/>` +
        `<text x="${p.x}" y="${h - padB + 16}" text-anchor="middle" font-size="10" fill="${labelColor}" font-family="JetBrains Mono,monospace">${d.label}</text>` +
        `<text x="${p.x}" y="${h - padB + 30}" text-anchor="middle" font-size="9" fill="${labelColor}" opacity="0.7">${d.dow}</text>` +
      `</g>`;
    }).join('');

    el.innerHTML = `<svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="xMidYMid meet" style="width:100%;min-width:600px;height:${h}px;display:block;">` +
      `<defs><linearGradient id="kgmArea" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#8b5cf6" stop-opacity=".42"/><stop offset="100%" stop-color="#8b5cf6" stop-opacity=".02"/></linearGradient><filter id="kgmGlow"><feGaussianBlur stdDeviation="3" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>` +
      yLines +
      `<path d="${areaPath}" fill="url(#kgmArea)"/>` +
      `<path d="${linePath}" fill="none" stroke="#8b5cf6" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" filter="url(#kgmGlow)"/>` +
      labels +
      `</svg>`;
  }
  window._renderKgmIntakeChart = renderKgmIntakeChart;

  // ── 건물 모양 위치 분포 (5층 + 도장팀 + 판금팀 + 정비팀 + 지하) ──
  // 실제 location 값들을 5개 층으로 그룹핑
  // 실제 건물 구조: 5층=주차장 / 3층=도장 / 2층=판금 / 1층=정비+마당 / 지하=주차장
  // (4층은 2026-12-08 추가. 도장대기중은 주로 5층, 조립*은 2층 기본)
  const FLOOR_MAP = {
    '5층':         { floor: '5층' },
    '4층':         { floor: '4층' },
    '도장대기중':  { floor: '5층' },
    '도장':        { floor: '3층' },
    '판금':        { floor: '2층' },
    '조립대기중':  { floor: '2층' },
    '조립중':      { floor: '2층' },
    '정비':        { floor: '1층' },
    '1층':         { floor: '1층' },
    '지하':        { floor: '지하' },
  };
  const FLOOR_ORDER = ['5층', '4층', '3층', '2층', '1층', '지하'];
  const FLOOR_ROLES = {
    '5층':   '주차장',
    '4층':   '주차장',
    '3층':   '도장',
    '2층':   '판금',
    '1층':   '정비·마당',
    '지하':   '주차장',
  };
  const FLOOR_COLORS = {
    '5층':   '#60a5fa',  // 파랑 (옥상 주차장)
    '4층':   '#c9a27e',  // 갈색 (4층)
    '3층':   '#fb923c',  // 오렌지 (도장)
    '2층':   '#f472b6',  // 핑크 (판금)
    '1층':   '#34d399',  // 그린 (정비)
    '지하':   '#94a3b8',  // 회색 (지하 주차장)
    '미지정': '#6b7280',
  };

  function renderLocationDonut(activeList) {
    const el = document.getElementById('locationBuilding');
    const totalEl = document.getElementById('loc-total');
    if (!el) return;

    // 층별 카운트 + 미지정 위치
    const floorCounts = { '5층':0, '4층':0, '3층':0, '2층':0, '1층':0, '지하':0 };
    let unmapped = 0;
    activeList.forEach(r => {
      const loc = (r.location || '').trim();
      const mapped = FLOOR_MAP[loc];
      if (mapped) floorCounts[mapped.floor]++;
      else unmapped++;
    });
    const total = activeList.length;
    if (totalEl) totalEl.textContent = total;

    if (total === 0) {
      el.innerHTML = '<div style="text-align:center;padding:36px 10px;color:var(--text-dim);font-size:13px;">현재 입고된 차량이 없습니다</div>';
      return;
    }

    const floors = FLOOR_ORDER.map(name => {
      const cnt = floorCounts[name];
      const color = FLOOR_COLORS[name];
      const role = FLOOR_ROLES[name] || '';
      const dots = Array.from({length: cnt}, () => `<span class="car-dot" style="--car-color:${color};"></span>`).join('');
      const countCls = cnt === 0 ? 'floor-count zero' : 'floor-count';
      return `<div class="floor">` +
        `<div class="floor-name"><span>${name}</span><span class="floor-sub" style="color:${color};">${role}</span></div>` +
        `<div class="floor-cars">${dots}</div>` +
        `<div class="${countCls}">${cnt}</div>` +
      `</div>`;
    }).join('');

    // 매핑 안 된 차량(미지정 등) 있으면 추가 표시
    let unmappedFloor = '';
    if (unmapped > 0) {
      const color = FLOOR_COLORS['미지정'];
      const dots = Array.from({length: unmapped}, () => `<span class="car-dot" style="--car-color:${color};"></span>`).join('');
      unmappedFloor = `<div class="floor"><div class="floor-name">미지정<span class="floor-sub" style="color:${color};opacity:0.85;">●</span></div><div class="floor-cars">${dots}</div><div class="floor-count">${unmapped}</div></div>`;
    }

    el.innerHTML = floors + unmappedFloor;
  }
  window._renderLocationDonut = renderLocationDonut;

  // 매출 추이 카드 하단 — 좌: 수리 대기 / 우: 수리 완료 (각각 오래된 입고순)
  function renderTrendWaitList(list) {
    const box = document.getElementById('trendWaitList');
    if (!box) return;
    const arr = Array.isArray(list) ? list : [];
    const byInDate = (a, b) => String(a.inDate || '').localeCompare(String(b.inDate || ''));
    const waiting = arr.filter(r => r.status === '수리대기').sort(byInDate);
    const done = arr.filter(r => r.status === '수리완료' || r.status === '금일 출고예정').sort(byInDate);

    const rowsHtml = (rows) => rows.map(r => {
      const inD = r.inDate ? String(r.inDate).slice(5).replace('-', '/') : '-';
      const model = r.carModel ? '<span class="tw-model">' + esc(r.carModel) + '</span>' : '';
      return '<div class="trend-wait-row">'
        + '<span class="tw-date">' + inD + '</span>'
        + '<span class="tw-carbox" onclick="openDetailModal(\'' + esc(r.id) + '\')" title="클릭하여 상세보기">'
        +   '<span class="tw-car">' + esc(r.carNum) + '</span>'
        +   model
        + '</span>'
        + '<span class="tw-loc">' + (esc(r.location) || '-') + '</span>'
        + '</div>';
    }).join('');

    const col = (mod, dot, title, rows, emptyMsg) => {
      const head = '<div class="trend-wait-head"><span class="tw-dot" style="background:' + dot + ';"></span>' + title + '</div>';
      const body = rows.length ? rowsHtml(rows) : '<div class="trend-wait-empty">' + emptyMsg + '</div>';
      return '<div class="trend-wait-col ' + mod + '">' + head + body + '</div>';
    };

    box.innerHTML =
      col('tw-waiting', '#a78bfa', '수리 대기 ' + waiting.length + '대', waiting, '대기 중인 차량 없음')
      + col('tw-finished', '#34d399', '수리 완료 ' + done.length + '대', done, '완료된 차량 없음');
  }

  function renderDashboardOps(activeList, allList) {
    const active = Array.isArray(activeList) ? activeList : [];
    const all = Array.isArray(allList) ? allList : active;
    const today = window.KgmSafety.date();
    const wait = all.filter(r => r.status === '수리대기').length;
    const repair = all.filter(r => r.status === '수리중').length;
    const done = all.filter(r => r.status === '수리완료' || r.status === '금일 출고예정').length;
    const intake = all.filter(r => r.inDate === today).length;
    const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
    set('ops-active-total', active.length);
    set('ops-workload', wait + repair);
    set('ops-ready', done);

    const statusChart = document.getElementById('opsStatusChart');
    if (statusChart) {
      const rows = [
        { label: '수리 대기', value: wait, color: 'var(--st-wait, #a78bfa)' },
        { label: '수리 중', value: repair, color: 'var(--st-work, #60a5fa)' },
        { label: '수리 완료', value: done, color: 'var(--st-done, #34d399)' },
        { label: '오늘 입고', value: intake, color: 'var(--st-in, #fb7185)' }
      ];
      const max = Math.max(1, ...rows.map(r => r.value));
      statusChart.innerHTML = rows.map(row => {
        const pct = Math.round(row.value / max * 100);
        return '<div class="ops-status-row" style="--ops-color:'+row.color+';--ops-width:'+pct+'%;">'
          + '<div class="ops-status-head"><span>'+row.label+'</span><strong>'+row.value+'대</strong></div>'
          + '<div class="ops-status-track"><i></i></div>'
          + '</div>';
      }).join('');
    }

    const floorCounts = { '5층':0, '4층':0, '3층':0, '2층':0, '1층':0, '지하':0, '미지정':0 };
    active.forEach(r => {
      const loc = (r.location || '').trim();
      const mapped = FLOOR_MAP[loc];
      if (mapped && floorCounts[mapped.floor] !== undefined) floorCounts[mapped.floor]++;
      else floorCounts['미지정']++;
    });
    const locEl = document.getElementById('opsLocationList');
    if (locEl) {
      const total = Math.max(1, active.length);
      const names = FLOOR_ORDER.concat(['미지정']);
      locEl.innerHTML = names.map(name => {
        const value = floorCounts[name] || 0;
        const pct = Math.round(value / total * 100);
        const color = FLOOR_COLORS[name] || FLOOR_COLORS['미지정'];
        const role = FLOOR_ROLES[name] || '위치 미지정';
        return '<div class="ops-location-row" style="--ops-color:'+color+';--ops-width:'+pct+'%;">'
          + '<div class="ops-location-meta"><span>'+name+' · '+role+'</span><strong>'+value+'대</strong></div>'
          + '<div class="ops-location-track"><i></i></div>'
          + '</div>';
      }).join('');
    }
  }
  window._renderDashboardOps = renderDashboardOps;

  // ---- 엑셀 저장 (현황·입출고·출고완료) — 지금 화면에 검색·필터된 차량 전체(모든 쪽)를 저장. 관리자만 ----
  const _excelRows = {};
  function _setExcelRows(kind, rows, q, btnId) {
    _excelRows[kind] = { rows: rows, q: (q||'').trim() };
    const btn = document.getElementById(btnId);
    if (btn) btn.style.display = window._userRole === 'admin' ? '' : 'none';
  }
  function _excelInsText(a, b) {
    a = String(a||'').trim(); b = String(b||'').trim();
    if (a && b) return a === b ? a : '대물 ' + a + ' / 자차 ' + b;
    return a || b;
  }
  function _excelRowValues(r) {
    const isOut = r.status === '출고' || r.status === '미수리 출고';
    return [
      r.carNum || '',
      r.carModel || '',
      _excelInsText(r.insDaemul, r.insJacha),
      _excelInsText(r.daemulReceipt, r.jachaReceipt),
      r.inDate || '',
      r.outDate ? (isOut ? r.outDate : r.outDate + ' (예정)') : '',
      r.rent || ''
    ];
  }
  window._excelRowValues = _excelRowValues;
  window._exportListExcel = function(kind) {
    if (window._userRole !== 'admin') return;
    const cur = _excelRows[kind];
    if (!cur || !cur.rows.length) { showNotif('저장할 차량이 없습니다', true); return; }
    if (!window._loadXlsx) { showNotif('엑셀 기능을 불러올 수 없습니다', true); return; }
    window._loadXlsx(function() {
      try {
        const head = ['차량번호', '차종', '보험사', '보험사 접수번호', '입고일', '출고일', '렌트카'];
        const ws = XLSX.utils.aoa_to_sheet([head].concat(cur.rows.map(_excelRowValues)));
        ws['!cols'] = [{wch:14},{wch:16},{wch:22},{wch:26},{wch:12},{wch:18},{wch:16}];
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, '차량 목록');
        const label = { dashboard: '현황목록', list: '입출고목록', out: '출고완료' }[kind] || '차량목록';
        const qPart = cur.q ? '_' + cur.q.replace(/[\\/:*?"<>|\s]+/g, '') : '';
        XLSX.writeFile(wb, label + qPart + '_' + window.KgmSafety.date() + '.xlsx');
        showNotif('엑셀 저장: ' + cur.rows.length + '대');
      } catch (e) { console.error(e); showNotif('엑셀 저장에 실패했습니다', true); }
    });
  };

  // 검색어가 렌트카 업체명과 맞은 줄에만, 렌트카 열이 없는 목록에서 업체명을 보여 준다
  function srcTag(r) {
    return r && r.sourceShop ? '<span class="src-shop-tag" title="입고처(보낸 곳)">' + esc(r.sourceShop) + '</span>' : '';
  }
  function rentMatchTag(rent, q) {
    q = (q||'').trim();
    if (!q || !rent || !String(rent).toLowerCase().includes(q)) return '';
    return ' <span class="rent-match-tag">렌트 ' + esc(rent) + '</span>';
  }

  // ---- LIST ----
  function renderList() {
    const trashBtn=document.getElementById('recordTrashBtn');if(trashBtn)trashBtn.style.display=window._userRole==='admin'?'':'none';
    const shopSel=document.getElementById('filterSourceShop');if(shopSel){shopSel.style.display=window._userRole==='admin'?'':'none';if(window._userRole!=='admin')shopSel.value='';}
    const q = (document.getElementById('searchInput')?.value||'').toLowerCase();
    const fs = document.getElementById('filterStatus')?.value||'';
    const shop = document.getElementById('filterSourceShop')?.value||'';
    let data = getList().filter(r => {
      const m = !q || (r.carNum||'').toLowerCase().includes(q) || (r.carModel||'').toLowerCase().includes(q) || (r.name||'').toLowerCase().includes(q) || (r.phone||'').includes(q) || (r.rent||'').toLowerCase().includes(q) || (r.sourceShop||'').toLowerCase().includes(q);
      return m && (!fs || r.status===fs) && (!shop || (r.sourceShop||'').trim()===shop);
    }).sort(sortByInDateNewestRegistered);
    _setExcelRows('list', data, q, 'listExcelBtn');

    const tbody = document.getElementById('list-tbody');
    const empty = document.getElementById('list-empty');
    if (!data.length) { tbody.innerHTML=''; empty.style.display='block'; _renderPager('list-pager','list',1,1,0,'renderList'); return; }
    empty.style.display='none';
    const pg = _paginate('list', data, q + '|' + fs + '|' + shop);
    tbody.innerHTML = pg.pageData.map(r => `
      <tr class="${r.carType === '현대해상' ? 'hyundai-partner-row' : ''}">
        <td><span class="car-num" tabindex="0" role="button" onclick="openDetailModal('${esc(r.id)}')" style="cursor:pointer;" title="클릭하여 상세보기">${esc(r.carNum)}</span>${r.carType === '현대해상' ? '<span class="hyundai-partner-badge">현대해상</span>' : ''}${blacklistTag(r.carNum)}${srcTag(r)}</td>
        <td>${esc(r.carModel)||'-'}${rentMatchTag(r.rent, q)}</td>
        <td>${phoneCell(r.phone)}</td>
        <td>${locationBadge(r.location, r.status)}</td>
        <td>${insBadge(r.insDaemul,'대물')}</td>
        <td>${insBadge(r.insJacha,'자차')}</td>
        <td>${repairCell(r.repair)}</td>
        <td>${fmt(r.inDate)}</td>
        <td>${fmt(r.outDate)}</td>
        <td style="color:var(--green);font-weight:600;">${fmtCost(r.cost)}</td>
        <td>${statusBadge(r.status)}</td>
        <td>
          <div style="display:flex;gap:5px;">
            <button class="btn btn-ghost btn-sm" onclick="window._openModal('${esc(r.id)}')">수정</button>
            ${window._repairGuideButton?window._repairGuideButton(r.id):''}
            <button class="btn btn-sm" style="background:rgba(232,68,42,0.15);color:var(--red);border:1px solid rgba(232,68,42,0.3);" onclick="window._delete('${esc(r.id)}','${esc(r.carNum)}','${esc(r.name)}')">삭제</button>
          </div>
        </td>
      </tr>`).join('');
    _renderPager('list-pager', 'list', pg.page, pg.totalPages, pg.total, 'renderList');
  }

  // ---- OUT ----
  function renderOut() {
    const q = (document.getElementById('searchOutInput')?.value||'').toLowerCase();
    const month = document.getElementById('filterOutMonth')?.value||'';
    let data = getList().filter(r => {
      if (r.status !== '출고') return false;
      const mq = !q || (r.carNum||'').toLowerCase().includes(q) || (r.carModel||'').toLowerCase().includes(q) || (r.name||'').toLowerCase().includes(q) || (r.rent||'').toLowerCase().includes(q);
      const mm = !month || (r.outDate||'').startsWith(month);
      return mq && mm;
    }).sort((a,b) => new Date(b.outDate) - new Date(a.outDate));
    _setExcelRows('out', data, q, 'outExcelBtn');

    const tbody = document.getElementById('out-tbody');
    const empty = document.getElementById('out-empty');
    if (!tbody) return;
    if (!data.length) { tbody.innerHTML=''; empty.style.display='block'; _renderPager('out-pager','out',1,1,0,'renderOut'); return; }
    empty.style.display='none';
    const pg = _paginate('out', data, q + '|' + month);
    tbody.innerHTML = pg.pageData.map(r => `
      <tr>
        <td><span class="car-num" tabindex="0" role="button" onclick="openDetailModal('${esc(r.id)}')" style="cursor:pointer;" title="클릭하여 상세보기"> ${esc(r.carNum)}</span>${blacklistTag(r.carNum)}${srcTag(r)}</td>
        <td>${esc(r.carModel)||'-'}${rentMatchTag(r.rent, q)}</td>
        <td>${phoneCell(r.phone)}</td>
        <td>${insBadge(r.insDaemul,'대물')}</td>
        <td>${insBadge(r.insJacha,'자차')}</td>
        <td>${repairCell(r.repair)}</td>
        <td style="color:var(--green);font-weight:700;">${fmtCost(r.cost)}</td>
        <td>${fmtFull(r.inDate)}</td>
        <td style="color:var(--accent);font-weight:600;">${fmtFull(r.outDate)}</td>
        <td>${esc(r.km)||'-'}</td>
        <td>
          <button class="btn btn-ghost btn-sm" onclick="window._openModal('${esc(r.id)}')">수정</button>
        </td>
      </tr>`).join('');
    _renderPager('out-pager', 'out', pg.page, pg.totalPages, pg.total, 'renderOut');
  }
  function fmtFull(d) { if(!d) return '-'; return d; }
  window.renderOut = renderOut;

  // ---- COMPLETE ----
  function renderComplete() {
    const allList = getList();
    const data = allList.filter(r => r.status === '수리완료' || r.status === '금일 출고예정').sort(sortByInDateNewestRegistered);
    const tbody = document.getElementById('complete-tbody');
    const empty = document.getElementById('complete-empty');
    if (!data.length) { tbody.innerHTML=''; empty.style.display='block'; return; }
    empty.style.display='none';
    tbody.innerHTML = data.map(r => `
      <tr class="${r.carType === '현대해상' ? 'hyundai-partner-row' : ''}">
        <td><span class="car-num" tabindex="0" role="button" onclick="openDetailModal('${esc(r.id)}')" style="cursor:pointer;" title="클릭하여 상세보기"> ${esc(r.carNum)}</span>${r.carType === '현대해상' ? '<span class="hyundai-partner-badge">현대해상</span>' : ''}${blacklistTag(r.carNum)}${srcTag(r)}</td>
        <td>${esc(r.carModel)||'-'}</td>
        <td>${phoneCell(r.phone)}</td>
        <td>${locationQuickCell(r.id, r.location, r.status)}</td>
        <td>${insBadge(r.insDaemul,'대물')}</td>
        <td>${insBadge(r.insJacha,'자차')}</td>
        <td>${repairCell(r.repair)}</td>
        <td style="color:#fb923c;font-weight:600;">${esc(r.rent)||'-'}</td>
        <td>${fmt(r.inDate)}</td>
        <td>${esc(r.km)||'-'}</td>
        <td>
          <div style="display:flex;gap:5px;flex-wrap:wrap;">
            <button class="btn btn-success btn-sm" onclick="window._markOut('${esc(r.id)}','${esc(r.carNum)}','${esc(r.name)}')">출고 처리</button>
            ${window._isAdmin && window._isAdmin() ? `<button class="btn btn-sm" style="background:rgba(232,68,42,0.18);color:#e8442a;border:1px solid rgba(232,68,42,0.4);font-weight:700;" onclick="window._openBlacklistRegModal('${esc(r.id)}','${esc(r.carNum)}','${esc(r.name||'')}','${esc(r.phone||'')}')"> 블랙+출고</button>` : ''}
            <button class="btn btn-ghost btn-sm" onclick="window._openModal('${esc(r.id)}')">수정</button>
          </div>
        </td>
      </tr>`).join('');
  }

  window.renderComplete = renderComplete;
  // ---- MODAL ----
  window._pickSourceShop = function(v) {
    var i = document.getElementById('f-source-shop');
    i.value = (i.value.trim() === v) ? '' : v;
  };
  window.openModal = function() { _openModal(null); };
  window._openModal = function(id) {
    if(!window._requireRole('admin','staff','viewer'))return;
    editingId = id || null;
    document.getElementById('modalTitle').textContent = id ? '차량 정보 수정' : '차량 등록';
    if (id && records[id]) {
      const r = records[id];
      document.getElementById('f-carnum').value = r.carNum||'';
      document.getElementById('f-status').value = r.status||'입고';
      document.getElementById('f-phone').value = r.phone||'';
      document.getElementById('f-indate').value = r.inDate||'';
      document.getElementById('f-outdate').value = r.outDate||'';
      document.getElementById('f-repair').value = r.repair||'';
      document.getElementById('f-cost').value = r.cost||'';
      document.getElementById('f-km').value = r.km||'';
      document.getElementById('f-rent').value = r.rent||'';
      document.getElementById('f-ins-daemul').value = r.insDaemul||'';
      document.getElementById('f-ins-jacha').value = r.insJacha||'';
      document.getElementById('f-carmodel').value = r.carModel||'';
      document.getElementById('f-source-shop').value = r.sourceShop||'';
      document.getElementById('f-daemul-receipt').value = r.daemulReceipt||'';
      document.getElementById('f-daemul-manager').value = r.daemulManager||'';
      document.getElementById('f-jacha-receipt').value = r.jachaReceipt||'';
      document.getElementById('f-jacha-manager').value = r.jachaManager||'';
      document.querySelectorAll('input[name="location"]').forEach(el => { el.checked = el.value === (r.location||''); });
      document.querySelectorAll('input[name="carType"]').forEach(el => { el.checked = el.value === (r.carType||''); });
      document.getElementById('f-memo').value = r.memo||'';
    } else {
      ['f-carnum','f-phone','f-outdate','f-repair','f-cost','f-km','f-rent','f-ins-daemul','f-ins-jacha','f-memo','f-carmodel','f-source-shop','f-daemul-receipt','f-daemul-manager','f-jacha-receipt','f-jacha-manager'].forEach(id=>document.getElementById(id).value='');
      document.querySelectorAll('input[name="location"]').forEach(el => el.checked = false);
      document.querySelectorAll('input[name="carType"]').forEach(el => el.checked = false);
      document.getElementById('f-status').value = '입고';
      // 입고일 = 오늘 (한국 시간 기준 — UTC 쓰면 새벽에 어제로 잡힘)
      document.getElementById('f-indate').value = _todayStr();
    }
    editingBaseline = id ? collectFormData() : null;
    editingOriginal = id ? JSON.parse(JSON.stringify(records[id]||{})) : null;
    document.getElementById('formModal').classList.add('open');
    // 블랙 경고 평가 (수정 모드면 기존 차량번호로 즉시, 신규면 비워둠)
    setTimeout(function() { if (window._checkBlacklistWarning) window._checkBlacklistWarning(); }, 0);
  };

  window.closeModal = function() {
    document.getElementById('formModal').classList.remove('open');
    editingId = null;
    var w = document.getElementById('blacklistWarning');
    if (w) { w.style.display = 'none'; w.innerHTML = ''; }
  };

  // 블랙리스트 경고 박스 평가
  window._checkBlacklistWarning = function() {
    var inp = document.getElementById('f-carnum');
    var box = document.getElementById('blacklistWarning');
    if (!inp || !box) return;
    var val = inp.value.trim();
    if (!val) { box.style.display = 'none'; box.innerHTML = ''; return; }
    var entry = window._getBlacklistEntry(val);
    if (!entry) { box.style.display = 'none'; box.innerHTML = ''; return; }
    var sev = entry.severity || 'medium';
    var sevColor = sev === 'high' ? '#e8442a' : sev === 'low' ? '#fbbf24' : '#ef4444';
    var sevLabel = sev === 'high' ? ' 높음' : sev === 'low' ? ' 낮음' : ' 중간';
    var pastCount = 0;
    var nv = normalizeCarNum(val);
    Object.values(records).forEach(function(r){ if (r && normalizeCarNum(r.carNum||'') === nv) pastCount++; });
    var addedDate = entry.addedAt ? String(entry.addedAt).slice(0,10) : '-';
    box.innerHTML = ''
      + '<div style="display:flex;align-items:center;gap:8px;margin-bottom:6px;">'
      +   ''
      +   '<span style="font-weight:800;color:#e8442a;font-size:14px;">블랙 등록 차량입니다</span>'
      +   '<span style="margin-left:auto;font-size:11px;padding:2px 8px;border-radius:4px;background:rgba(232,68,42,.2);color:'+sevColor+';font-weight:700;">'+sevLabel+'</span>'
      + '</div>'
      + '<div style="font-size:12px;color:rgba(250,250,250,.85);margin-bottom:4px;"><b>사유:</b> ' + esc(entry.reason||'(미입력)') + '</div>'
      + '<div style="font-size:11px;color:rgba(250,250,250,.55);">등록일 ' + esc(addedDate) + ' · 등록자 ' + esc(entry.addedBy||'-') + ' · 과거 입고 ' + pastCount + '건</div>';
    box.style.display = 'block';
  };

  // 폼 데이터 수집 (공통)
  function collectFormData() {
    const carNum = document.getElementById('f-carnum').value.trim();
    const inDate = document.getElementById('f-indate').value;
    if (!carNum) { showNotif('차량번호를 입력해주세요', true); return null; }
    if (!inDate) { showNotif('입고일을 입력해주세요', true); return null; }
    const status = document.getElementById('f-status').value;
    return {
      carNum,
      phone: document.getElementById('f-phone').value.trim(),
      status,
      inDate,
      outDate: (status === '출고' || status === '미수리 출고')
        ? (document.getElementById('f-outdate').value || window.KgmSafety.date())
        : document.getElementById('f-outdate').value||'',
      repair: document.getElementById('f-repair').value.trim(),
      cost: parseInt(document.getElementById('f-cost').value)||0,
      km: document.getElementById('f-km').value.trim(),
      rent: document.getElementById('f-rent').value.trim(),
      insDaemul: document.getElementById('f-ins-daemul').value.trim(),
      insJacha: document.getElementById('f-ins-jacha').value.trim(),
      carModel: document.getElementById('f-carmodel').value.trim(),
      sourceShop: document.getElementById('f-source-shop').value.trim(),
      daemulReceipt: document.getElementById('f-daemul-receipt').value.trim(),
      daemulManager: document.getElementById('f-daemul-manager').value.trim(),
      jachaReceipt: document.getElementById('f-jacha-receipt').value.trim(),
      jachaManager: document.getElementById('f-jacha-manager').value.trim(),
      location: (document.querySelector('input[name="location"]:checked')||{}).value||'',
      carType: (document.querySelector('input[name="carType"]:checked')||{}).value||'',
      memo: document.getElementById('f-memo').value.trim(),
      updatedAt: new Date().toISOString(),
    };
  }

  async function saveRecordChanges(id, changes, baseline) {
    const original=JSON.parse(JSON.stringify(editingOriginal||{}));
    await get(ref(db,'records/'+id));
    var result = await runTransaction(ref(db,'records/'+id), function(current){
      if(!current || current._deletedAt)return;
      try {
        var delta=window.KgmSafety.diff(baseline,changes).map(function(c){c.before=original[c.path[0]]==null?null:original[c.path[0]];return c;});
        var merged=window.KgmSafety.merge(current,delta);merged.updatedAt=new Date().toISOString();return merged;
      }
      catch(e){return;}
    },{applyLocally:false});
    if(!result.committed)throw Error('다른 사용자가 같은 항목을 변경했거나 차량이 삭제되었습니다. 다시 열어 확인해주세요.');
  }
  window._openRecordTrash = function(){
    if(!window._requireRole('admin'))return;
    var modal=document.getElementById('recordTrashModal');
    if(!modal){
      modal=document.createElement('div');modal.id='recordTrashModal';modal.className='modal-overlay';
      modal.innerHTML='<div class="modal"><div class="modal-header"><div class="modal-title">차량 휴지통</div><button class="modal-close" onclick="this.closest(\'.modal-overlay\').classList.remove(\'open\')">×</button></div><div class="modal-body" id="recordTrashBody"></div></div>';
      document.body.appendChild(modal);
    }
    document.getElementById('recordTrashBody').innerHTML=Object.entries(deletedRecords).map(function(pair){
      var id=pair[0],r=pair[1];
      return '<div style="padding:12px;border-bottom:1px solid var(--border)"><strong>'+esc(r.carNum)+'</strong> · '+esc(r.carModel||'')+'<br><small>'+esc(r._deletedAt||'')+'</small><button class="btn btn-ghost" data-id="'+esc(id)+'">복원</button></div>';
    }).join('')||'삭제된 차량이 없습니다.';
    document.querySelectorAll('#recordTrashBody button').forEach(function(b){b.onclick=async function(){b.disabled=true;try{await window._restoreRecord(b.dataset.id);}finally{b.disabled=false;}};});
    modal.classList.add('open');
  };
  window._restoreRecord=async function(id){
    if(!window._requireRole('admin'))return;
    if(!await window._confirm('차량과 사진을 목록으로 복원할까요?','복원','취소'))return;
    try{
      var result=await runTransaction(ref(db,'records/'+id),function(r){if(!r||!r._deletedAt)return;delete r._deletedAt;delete r._deletedBy;r.updatedAt=new Date().toISOString();return r;},{applyLocally:false});
      if(!result.committed)throw Error('이미 복원되었거나 차량이 없습니다.');
      showNotif('차량과 사진을 복원했습니다.');window._openRecordTrash();
    }catch(e){showNotif('복원 실패: '+e.message,true);}
  };

  window.saveRecord = async function() {
    if(!window._requireRole('admin','staff','viewer'))return;
    const data = collectFormData();
    if (!data) return;

    const btn = document.getElementById('saveBtn');
    if(btn.disabled)return;
    btn.disabled = true; btn.textContent = '저장 중...';

    try {
      if (editingId) {
        const base = {...editingBaseline};
        delete base.updatedAt;
        const next = {...data};delete next.updatedAt;
        await saveRecordChanges(editingId,next,base);
        showNotif(`${data.carNum} 정보가 수정되었습니다 `);
      } else {
        data.createdAt = new Date().toISOString();
        await push(recordsRef, data);
        showNotif(`${data.carNum} 차량이 등록되었습니다 `);
      }
      closeModal();
    } catch(e) {
      showNotif('저장 실패: ' + e.message, true);
    }
    btn.disabled = false; btn.textContent = '저장';
  };

  window._delete = async function(id, carNum, name) {
    if(!window._requireRole('admin'))return;
    if(!await window._confirm((carNum||'차량')+'을 휴지통으로 이동할까요? 사진도 보관되며 복원할 수 있습니다.','휴지통으로 이동','취소'))return;
    try{
      var result=await runTransaction(ref(db,'records/'+id),function(r){
        if(!r||r._deletedAt)return;r._deletedAt=new Date().toISOString();r._deletedBy=window._userEmail;return r;
      },{applyLocally:false});
      if(!result.committed)throw Error('이미 삭제되었거나 차량이 없습니다.');
      showNotif('휴지통으로 이동했습니다.');
    }catch(e){showNotif('삭제 실패: '+e.message,true);}
  };

  window._markOut = async function(id, carNum, name) {
    var rec = records[id];
    var subtitle = name || (rec && rec.carModel) || '';
    if (!(await window._confirm(`${carNum}${subtitle ? ' (' + subtitle + ')' : ''} 차량을 출고 처리하시겠습니까?`,'출고 처리',''))) return;
    try {
      await update(ref(db, `records/${id}`), {
        status: '출고',
        outDate: window.KgmSafety.date(),
        updatedAt: new Date().toISOString()
      });
      showNotif(`${carNum} 출고 처리 완료! `);
    } catch(e) { showNotif('처리 실패', true); }
  };

  // ── 블랙리스트 등록 후 출고 ──
  let _blacklistRegTarget = null;
  window._openBlacklistRegModal = function(id, carNum, name, phone) {
    if (!window._isAdmin()) { showNotif('관리자 권한이 필요합니다', true); return; }
    _blacklistRegTarget = { id: id, carNum: carNum, name: name||'', phone: phone||'' };
    document.getElementById('bl-carnum').value = carNum;
    document.getElementById('bl-name').value = name || '(미입력)';
    document.getElementById('bl-severity').value = 'medium';
    document.getElementById('bl-reason').value = '';
    document.getElementById('blacklistRegModal').classList.add('open');
    setTimeout(function(){ document.getElementById('bl-reason').focus(); }, 50);
  };

  window._confirmBlacklistAndOut = async function() {
    if (!_blacklistRegTarget) return;
    if (!window._isAdmin()) { showNotif('관리자 권한이 필요합니다', true); return; }
    var reason = document.getElementById('bl-reason').value.trim();
    if (!reason) { showNotif('사유를 입력해주세요', true); return; }
    if (reason.length > 500) { showNotif('사유가 너무 깁니다 (500자 이내)', true); return; }
    var severity = document.getElementById('bl-severity').value;
    if (['high','medium','low'].indexOf(severity) < 0) severity = 'medium';
    var t = _blacklistRegTarget;
    var key = normalizeCarNum(t.carNum);
    if (!key) { showNotif('차량번호가 없습니다', true); return; }
    try {
      await update(ref(db, 'blacklist/' + key), {
        carNum: t.carNum,
        name: t.name,
        phone: t.phone,
        reason: reason,
        severity: severity,
        addedAt: new Date().toISOString(),
        addedBy: (window.currentUser && window.currentUser.email) || (window._userEmail || '-')
      });
      // 동시 출고 처리
      await update(ref(db, 'records/' + t.id), {
        status: '출고',
        outDate: window.KgmSafety.date(),
        updatedAt: new Date().toISOString()
      });
      document.getElementById('blacklistRegModal').classList.remove('open');
      _blacklistRegTarget = null;
      showNotif(' 블랙 등록 + 출고 완료');
    } catch(e) {
      console.error('blacklist+out failed', e);
      showNotif('처리 실패: ' + (e.message||e), true);
    }
  };

  // ── 블랙리스트 페이지 렌더 ──
  window._renderBlacklist = function() {
    var body = document.getElementById('blacklistBody');
    var empty = document.getElementById('blacklist-empty');
    if (!body) return;
    var q = (document.getElementById('searchBlacklist')?.value || '').trim().toLowerCase();
    var entries = Object.entries(blacklistMap || {})
      .map(function(kv){ return Object.assign({_key: kv[0]}, kv[1] || {}); })
      .filter(function(e){
        if (!q) return true;
        return (e.carNum||'').toLowerCase().includes(q)
          || (e.name||'').toLowerCase().includes(q)
          || (e.reason||'').toLowerCase().includes(q);
      })
      .sort(function(a,b){ return (b.addedAt||'').localeCompare(a.addedAt||''); });

    if (!entries.length) {
      body.innerHTML = '';
      empty.style.display = '';
      return;
    }
    empty.style.display = 'none';
    body.innerHTML = entries.map(function(e){
      var sev = e.severity || 'medium';
      var sevColor = sev === 'high' ? '#e8442a' : sev === 'low' ? '#fbbf24' : '#ef4444';
      var sevLabel = sev === 'high' ? ' 높음' : sev === 'low' ? ' 낮음' : ' 중간';
      var addedDate = e.addedAt ? String(e.addedAt).slice(0,10) : '-';
      var nv = normalizeCarNum(e.carNum||'');
      var pastCount = 0;
      Object.values(records).forEach(function(r){ if (r && normalizeCarNum(r.carNum||'') === nv) pastCount++; });
      return '<tr>'
        + '<td><span class="car-num" style="color:#e8442a;">' + esc(e.carNum||'-') + '</span></td>'
        + '<td>' + esc(e.name||'-') + '</td>'
        + '<td>' + esc(e.phone||'-') + '</td>'
        + '<td><span style="padding:2px 8px;border-radius:4px;background:rgba(232,68,42,.18);color:' + sevColor + ';font-weight:700;font-size:11px;">' + sevLabel + '</span></td>'
        + '<td style="max-width:280px;white-space:normal;word-break:keep-all;">' + esc(e.reason||'-') + '</td>'
        + '<td>' + esc(addedDate) + '</td>'
        + '<td style="font-size:11px;color:var(--text-dim);">' + esc(e.addedBy||'-') + '</td>'
        + '<td style="text-align:center;">' + pastCount + '건</td>'
        + '<td>'
        +   '<div style="display:flex;gap:5px;">'
        +     '<button class="btn btn-ghost btn-sm" onclick="window._editBlacklistEntry(\'' + esc(e._key) + '\')">수정</button>'
        +     '<button class="btn btn-sm" style="background:rgba(232,68,42,0.18);color:#e8442a;border:1px solid rgba(232,68,42,0.4);" onclick="window._removeBlacklistEntry(\'' + esc(e._key) + '\',\'' + esc(e.carNum||'') + '\')">해제</button>'
        +   '</div>'
        + '</td>'
        + '</tr>';
    }).join('');
  };

  window._removeBlacklistEntry = async function(key, carNum) {
    if (!window._isAdmin()) { showNotif('관리자 권한이 필요합니다', true); return; }
    if (!(await window._confirm((carNum||key) + ' 블랙 등록을 해제할까요?','해제',''))) return;
    try {
      await update(ref(db, 'blacklist'), { [key]: null });
      showNotif('블랙 해제 완료');
    } catch(e) { showNotif('해제 실패: ' + (e.message||e), true); }
  };

  window._editBlacklistEntry = async function(key) {
    if (!window._isAdmin()) { showNotif('관리자 권한이 필요합니다', true); return; }
    var entry = blacklistMap[key];
    if (!entry) return;
    var newReason = prompt('새 사유 (최대 500자):', entry.reason || '');
    if (newReason === null) return;
    newReason = String(newReason).trim().slice(0, 500);
    if (!newReason) { showNotif('사유는 비어둘 수 없습니다', true); return; }
    var newSeverity = prompt('심각도 (high / medium / low):', entry.severity || 'medium');
    if (newSeverity === null) return;
    newSeverity = String(newSeverity).trim().toLowerCase();
    if (['high','medium','low'].indexOf(newSeverity) < 0) newSeverity = 'medium';
    try {
      await update(ref(db, 'blacklist/' + key), {
        reason: newReason,
        severity: newSeverity,
        updatedAt: new Date().toISOString(),
        updatedBy: (window.currentUser && window.currentUser.email) || (window._userEmail || '-')
      });
      showNotif('수정 완료');
    } catch(e) { showNotif('수정 실패: ' + (e.message||e), true); }
  };

  // ---- STATS ----
  function renderMonthlyInsightBar(monthlyData, opts) {
    const bar = document.getElementById('monthlyInsightBar');
    if (!bar || !Array.isArray(monthlyData) || !monthlyData.length) return;
    const now = new Date();
    const currentYear = String(now.getFullYear());
    const currentMonth = now.getMonth() + 1;
    const targetMonth = opts.isMonthly
      ? parseInt(opts.selMonth, 10)
      : (opts.year === currentYear ? currentMonth : ((monthlyData.filter(d => d.total > 0).slice(-1)[0] || {}).m || currentMonth));
    const monthNo = Math.max(1, Math.min(12, targetMonth || currentMonth));
    const current = monthlyData[monthNo - 1] || { total: 0, mKgm: 0, mDom: 0, mFor: 0 };
    const prevDate = new Date(Number(opts.year), monthNo - 2, 1);
    const ym = (y, m) => y + '-' + String(m).padStart(2, '0');
    const monthPrefix = ym(opts.year, monthNo);
    const prevPrefix = ym(prevDate.getFullYear(), prevDate.getMonth() + 1);
    const best = monthlyData.reduce((top, item) => item.total > top.total ? item : top, monthlyData[0]);
    const kgmPct = current.total ? Math.round((current.mKgm / current.total) * 100) : 0;
    const monthLabel = monthNo + '월';
    const bestLabel = (best && best.total) ? best.m + '월 ' + best.total + '대' : '-';

    // 출고 완료: 그 달에 실제 출고(출고·미수리 출고)된 차량. 출고 예정 차량의 outDate(예정일)는 세지 않는다.
    const isOut = r => r.status === '출고' || r.status === '미수리 출고';
    const outsIn = prefix => (opts.allList || []).filter(r => isOut(r) && (r.outDate || '').startsWith(prefix));
    const outs = outsIn(monthPrefix);
    // 평균 수리 기간: 그 달에 출고된 차량의 입고일→출고일 일수 평균 (미수리 출고·날짜 오류 제외)
    const avgDays = list => {
      const days = list.filter(r => r.status === '출고' && r.inDate)
        .map(r => (new Date(r.outDate) - new Date(r.inDate)) / 86400000)
        .filter(d => Number.isFinite(d) && d >= 0);
      return days.length ? { avg: days.reduce((a, b) => a + b, 0) / days.length, n: days.length } : null;
    };
    const cur = avgDays(outs), prev = avgDays(outsIn(prevPrefix));
    const daysTile = cur
      ? { cls: 'days', label: '평균 수리 기간', value: cur.avg.toFixed(1) + '일',
          meta: prev ? '전월 ' + prev.avg.toFixed(1) + '일' : '출고 ' + cur.n + '대 기준' }
      : { cls: 'days', label: '평균 수리 기간', value: '-', meta: '이달 출고 없음' };

    bar.innerHTML = [
      { cls: 'now', label: monthLabel + ' 입고', value: current.total + '대', meta: 'KGM 비중 ' + kgmPct + '%' },
      { cls: 'out', label: monthLabel + ' 출고', value: outs.length + '대', meta: '같은 달 입고 ' + current.total + '대' },
      daysTile,
      { cls: 'best', label: '올해 최고월', value: bestLabel, meta: '월별 입고 피크' }
    ].map(item => (
      '<div class="monthly-insight-item ' + item.cls + '">' +
        '<span>' + item.label + '</span>' +
        '<strong>' + item.value + '</strong>' +
        '<em>' + item.meta + '</em>' +
      '</div>'
    )).join('');
  }

  function renderStats() {
    if (LOCAL_DASHBOARD_PREVIEW) {
      renderLocalDashboardPreview();
      return;
    }
    const list = getList();
    const yearSel = document.getElementById('statsYear');
    const monthSel = document.getElementById('statsMonth');
    const year = yearSel?.value || new Date().getFullYear().toString();
    const selMonth = monthSel?.value || 'all';

    const yearData = list.filter(r => (r.inDate||'').startsWith(year));

    // 선택된 월 또는 연간 데이터
    const isMonthly = selMonth !== 'all';
    const prefix = isMonthly ? year+'-'+selMonth : year;
    const periodData = isMonthly
      ? list.filter(r => (r.inDate||'').startsWith(prefix))
      : yearData;
    const periodOut = isMonthly
      ? list.filter(r => r.status === '출고' && (r.outDate||'').startsWith(prefix))
      : list.filter(r => r.status === '출고' && (r.outDate||'').startsWith(year));

    const kgm = periodData.filter(r => r.carType === 'KGM');
    const domestic = periodData.filter(r => r.carType === '국산차');
    const foreign = periodData.filter(r => r.carType === '외산차');
    const hyundai = periodData.filter(r => r.carType === '현대해상');
    const uncat = periodData.filter(r => !r.carType);
    const outDone = periodOut;

    // 기간 라벨
    const periodLabel = document.getElementById('statsPeriodLabel');
    if(periodLabel) periodLabel.textContent = isMonthly ? year+'년 '+parseInt(selMonth)+'월 분석' : year+'년 연간 분석';

    // 요약 카드
    const periodName = isMonthly ? parseInt(selMonth)+'월' : '연간';
    const summary = document.getElementById('stats-summary');
    if (summary) summary.innerHTML = `
      <div class="stat-card orange"><div class="stat-label">KGM</div><div class="stat-value" style="color:var(--c-kgm, var(--accent));">${kgm.length}</div><div class="stat-sub">${periodData.length ? Math.round(kgm.length/periodData.length*100) : 0}% 비율</div></div>
      <div class="stat-card blue"><div class="stat-label">국산차</div><div class="stat-value" style="color:var(--c-dom, var(--blue));">${domestic.length}</div><div class="stat-sub">타사 국산</div></div>
      <div class="stat-card red"><div class="stat-label">외산차</div><div class="stat-value" style="color:var(--c-for, var(--red));">${foreign.length}</div><div class="stat-sub">현대해상 제외</div></div>
      <div class="stat-card red"><div class="stat-label">현대해상</div><div class="stat-value" style="color:var(--c-hy, #f59e0b);">${hyundai.length}</div><div class="stat-sub">협력업체 · 외산차</div></div>
      <div class="stat-card green"><div class="stat-label">${periodName} 입고</div><div class="stat-value" style="color:var(--green);">${periodData.length}</div><div class="stat-sub">출고완료 ${outDone.length}대</div></div>
    `;

    // 월별 데이터 수집 (한 번 순회로 O(N) 최적화)
    const monthBuckets = Array.from({length:12},()=>({mKgm:0,mDom:0,mFor:0,mHy:0,mUn:0,mOut:0,total:0}));
    list.forEach(r => {
      const inM = (r.inDate||'').slice(0,7);
      if(inM.startsWith(year)) {
        const mi = parseInt(inM.slice(5,7),10) - 1;
        if(mi >= 0 && mi < 12) {
          monthBuckets[mi].total++;
          if(r.carType==='KGM') monthBuckets[mi].mKgm++;
          else if(r.carType==='국산차') monthBuckets[mi].mDom++;
          else if(r.carType==='외산차') monthBuckets[mi].mFor++;
          else if(r.carType==='현대해상') monthBuckets[mi].mHy++;
          else monthBuckets[mi].mUn++;
        }
      }
      if(r.status==='출고') {
        const outM = (r.outDate||'').slice(0,7);
        if(outM.startsWith(year)) {
          const oi = parseInt(outM.slice(5,7),10) - 1;
          if(oi >= 0 && oi < 12) monthBuckets[oi].mOut++;
        }
      }
    });
    const monthlyData = [];
    let tKgm=0,tDom=0,tFor=0,tHy=0,tUn=0,tTotal=0,tOut=0,maxMonth=0;
    for (let m = 1; m <= 12; m++) {
      const b = monthBuckets[m-1];
      const mm = String(m).padStart(2,'0');
      const pfx = `${year}-${mm}`;
      tKgm+=b.mKgm;tDom+=b.mDom;tFor+=b.mFor;tHy+=b.mHy;tUn+=b.mUn;tTotal+=b.total;tOut+=b.mOut;
      if(b.total>maxMonth)maxMonth=b.total;
      monthlyData.push({m,mKgm:b.mKgm,mDom:b.mDom,mFor:b.mFor,mHy:b.mHy,mUn:b.mUn,mOut:b.mOut,total:b.total,prefix:pfx});
    }

    // 월별 리본 차트 — 총량 흐름 + 차종 비중 스트립
    const chart = document.getElementById('stats-chart');
    if(chart){
      const curMonth = new Date().toISOString().slice(0,7);
      const selPrefix = isMonthly ? prefix : '';
      const W = 760, H = 150, padL = 34, padR = 18, padT = 18, padB = 34;
      const innerW = W - padL - padR;
      const innerH = H - padT - padB;
      const maxV = Math.max(1, maxMonth);
      const pts = monthlyData.map((d, i) => {
        const x = padL + (monthlyData.length === 1 ? innerW / 2 : i / (monthlyData.length - 1) * innerW);
        const y = padT + innerH - (d.total / maxV) * innerH;
        return { x, y, d };
      });
      const linePath = pts.map((p, i) => (i ? 'L' : 'M') + p.x.toFixed(1) + ' ' + p.y.toFixed(1)).join(' ');
      const areaPath = linePath + ` L ${pts[pts.length-1].x.toFixed(1)} ${padT+innerH} L ${pts[0].x.toFixed(1)} ${padT+innerH} Z`;
      const dots = pts.map(p => {
        const d = p.d;
        const isCur = d.prefix===curMonth;
        const isSel = selPrefix && d.prefix===selPrefix;
        const highlight = isSel||isCur;
        return `<g opacity="${selPrefix&&!isSel ? '.28' : '1'}">`
          + `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${highlight ? 5 : 3.5}" fill="${highlight ? '#c4b5fd' : '#8b5cf6'}" stroke="#0b1020" stroke-width="2"/>`
          + (d.total ? `<text x="${p.x.toFixed(1)}" y="${Math.max(12, p.y - 9).toFixed(1)}" text-anchor="middle" font-size="10" font-weight="800" fill="${highlight ? '#ffffff' : '#9aa6bd'}">${d.total}</text>` : '')
          + `<text x="${p.x.toFixed(1)}" y="${H-6}" text-anchor="middle" font-size="10" font-weight="${highlight ? '800' : '600'}" fill="${highlight ? '#c4b5fd' : '#7c879d'}">${d.m}월</text>`
          + `</g>`;
      }).join('');
      const strips = monthlyData.map((d, i) => {
        const x = padL + i * (innerW / monthlyData.length) + 2;
        const w = Math.max(14, innerW / monthlyData.length - 5);
        const y = H - 25;
        if (!d.total) return `<rect x="${x.toFixed(1)}" y="${y}" width="${w.toFixed(1)}" height="5" rx="3" fill="rgba(148,163,184,.18)"/>`;
        const kgmW = w * d.mKgm / d.total;
        const domW = w * d.mDom / d.total;
        const forW = w * d.mFor / d.total;
        const hyW = w * d.mHy / d.total;
        const unW = Math.max(0, w - kgmW - domW - forW - hyW);
        let xx = x;
        const seg = (ww, color) => {
          const out = ww > 0 ? `<rect x="${xx.toFixed(1)}" y="${y}" width="${Math.max(1, ww).toFixed(1)}" height="5" rx="2" fill="${color}"/>` : '';
          xx += ww;
          return out;
        };
        return seg(kgmW, 'var(--c-kgm, #8b5cf6)') + seg(domW, 'var(--c-dom, #3b82f6)') + seg(forW, 'var(--c-for, #f43f5e)') + seg(hyW, 'var(--c-hy, #f59e0b)') + seg(unW, '#475569');
      }).join('');
      chart.innerHTML = `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" class="monthly-ribbon-svg">`
        + `<defs><linearGradient id="monthlyRibbonArea" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#8b5cf6" stop-opacity=".34"/><stop offset="100%" stop-color="#8b5cf6" stop-opacity=".015"/></linearGradient><filter id="monthlyRibbonGlow"><feGaussianBlur stdDeviation="2.5" result="blur"/><feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>`
        + `<line x1="${padL}" y1="${padT+innerH}" x2="${W-padR}" y2="${padT+innerH}" stroke="rgba(255,255,255,.08)"/>`
        + `<line x1="${padL}" y1="${padT+innerH/2}" x2="${W-padR}" y2="${padT+innerH/2}" stroke="rgba(255,255,255,.06)" stroke-dasharray="3,5"/>`
        + `<path d="${areaPath}" fill="url(#monthlyRibbonArea)"/>`
        + `<path d="${linePath}" fill="none" stroke="#8b5cf6" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round" filter="url(#monthlyRibbonGlow)"/>`
        + dots + strips + `</svg>`;
    }
    renderMonthlyInsightBar(monthlyData, { year, selMonth, isMonthly, allList: list });

    // 월별 테이블 — 가로형: 열=월(그래프와 같은 방향), 행=차량 구분 4가지
    const tbody = document.getElementById('stats-tbody');
    if (!tbody) return;
    const curMonth2 = new Date().toISOString().slice(0,7);
    const curCls = (d) => d.prefix === curMonth2 ? ' class="cur-month"' : '';
    const detailThead = tbody.closest('table')?.querySelector('thead');
    if (detailThead) detailThead.innerHTML = '<tr><th>구분</th>' + monthlyData.map(d => '<th' + curCls(d) + '>' + d.m + '월</th>').join('') + '<th>합계</th></tr>';
    const typeRows = [
      { label: 'KGM', key: 'mKgm', total: tKgm, color: 'var(--c-kgm, var(--accent))' },
      { label: '국산차', key: 'mDom', total: tDom, color: 'var(--c-dom, var(--blue))' },
      { label: '외산차', key: 'mFor', total: tFor, color: 'var(--c-for, var(--red))' },
      { label: '현대해상', key: 'mHy', total: tHy, color: 'var(--c-hy, #f59e0b)' }
    ];
    tbody.innerHTML = typeRows.map(r => '<tr><td class="type-name" style="color:' + r.color + ';">' + r.label + '</td>'
      + monthlyData.map(d => '<td' + curCls(d) + '>' + (d[r.key] || '-') + '</td>').join('')
      + '<td class="type-total">' + r.total + '</td></tr>').join('');
    const tfoot = document.getElementById('stats-tfoot');
    if (tfoot) tfoot.innerHTML = '';

    // 비율 바 (선택 월/연간 기준)
    const bar = document.getElementById('stats-bar');
    if (bar && periodData.length > 0) {
      const kgmPct = Math.round(kgm.length/periodData.length*100);
      const domPct = Math.round(domestic.length/periodData.length*100);
      const forPct = Math.round(foreign.length/periodData.length*100);
      const hyPct = Math.round(hyundai.length/periodData.length*100);
      bar.innerHTML = _ratioBarHtml([
        { label: 'KGM', count: kgm.length, pct: kgmPct, color: 'var(--c-kgm, var(--accent))' },
        { label: '국산차', count: domestic.length, pct: domPct, color: 'var(--c-dom, var(--blue))' },
        { label: '외산차', count: foreign.length, pct: forPct, color: 'var(--c-for, var(--red))' },
        { label: '현대해상', count: hyundai.length, pct: hyPct, color: 'var(--c-hy, #f59e0b)' },
        { label: '미분류', count: uncat.length, pct: Math.max(0, 100 - kgmPct - domPct - forPct - hyPct), color: 'var(--border)' }
      ], 32);
    } else if (bar) {
      bar.innerHTML = `<div style="color:var(--text-dim);text-align:center;padding:20px;">데이터가 없습니다</div>`;
    }

    // 이번 달 차량 구분 비율 — 항상 현재 월 기준 (필터 무관)
    const tmBar = document.getElementById('thisMonthRatioBar');
    if (tmBar) {
      const now = new Date();
      const moPrefix = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0');
      const tmData = list.filter(r => (r.inDate || '').startsWith(moPrefix));
      if (tmData.length > 0) {
        const tmKgm = tmData.filter(r => r.carType === 'KGM').length;
        const tmDom = tmData.filter(r => r.carType === '국산차').length;
        const tmFor = tmData.filter(r => r.carType === '외산차').length;
        const tmHy = tmData.filter(r => r.carType === '현대해상').length;
        const tmTot = tmData.length;
        const pct = (n) => Math.round(n / tmTot * 100);
        const kP = pct(tmKgm), dP = pct(tmDom), fP = pct(tmFor), hP = pct(tmHy);
        const moLabel = (now.getMonth() + 1) + '월';
        tmBar.innerHTML = `<div style="font-size:11px;color:var(--text-dim);margin-bottom:6px;font-weight:600;letter-spacing:.3px;">이번 달(${moLabel}) 차량 구분 · 총 ${tmTot}대</div>`
          + _ratioBarHtml([
            { label: 'KGM', count: tmKgm, pct: kP, color: 'var(--c-kgm, var(--accent))' },
            { label: '국산', count: tmDom, pct: dP, color: 'var(--c-dom, var(--blue))' },
            { label: '외산', count: tmFor, pct: fP, color: 'var(--c-for, var(--red))' },
            { label: '현대해상', count: tmHy, pct: hP, color: 'var(--c-hy, #f59e0b)' },
            { label: '미분류', count: tmTot - tmKgm - tmDom - tmFor - tmHy, pct: Math.max(0, 100 - kP - dP - fP - hP), color: 'var(--border)' }
          ], 24);
      } else {
        tmBar.innerHTML = `<div style="font-size:11px;color:var(--text-dim);text-align:center;padding:6px 0;">이번 달 입고 데이터 없음</div>`;
      }
    }

    // 공장 운영 요약 카드 맨 아래 빈 자리: 선택한 연도의 차량 구분 비중 (자리가 모자라면 CSS가 숨김)
    const yearTypeBox = document.getElementById('opsYearType');
    if (yearTypeBox) {
      const yTot = yearData.length;
      if (yTot > 0) {
        const yK = yearData.filter(r => r.carType === 'KGM').length;
        const yD = yearData.filter(r => r.carType === '국산차').length;
        const yF = yearData.filter(r => r.carType === '외산차').length;
        const yH = yearData.filter(r => r.carType === '현대해상').length;
        const yP = (n) => Math.round(n / yTot * 100);
        yearTypeBox.innerHTML = '<div class="ops-location-title">' + year + '년 차량 구분 비중 · 총 ' + yTot + '대</div>'
          + _ratioBarHtml([
            { label: 'KGM', count: yK, pct: yP(yK), color: 'var(--c-kgm, var(--accent))' },
            { label: '국산', count: yD, pct: yP(yD), color: 'var(--c-dom, var(--blue))' },
            { label: '외산', count: yF, pct: yP(yF), color: 'var(--c-for, var(--red))' },
            { label: '현대해상', count: yH, pct: yP(yH), color: 'var(--c-hy, #f59e0b)' },
            { label: '미분류', count: yTot - yK - yD - yF - yH, pct: Math.max(0, 100 - yP(yK) - yP(yD) - yP(yF) - yP(yH)), color: 'var(--border)' }
          ], 24);
      } else {
        yearTypeBox.innerHTML = '';
      }
    }
  }
  // 차량 구분 비율 막대: 칸이 넓을 때만 안에 글씨를 쓰고(좁은 칸에서 "현대해상" 등이 잘리던 문제),
  // 모든 구분은 아래 범례에 대수·비율을 함께 적는다. 0대인 구분은 막대·범례에서 뺀다. (label은 코드의 고정 문구)
  function _ratioBarHtml(parts, height) {
    const shown = parts.filter(p => p.count > 0);
    const total = shown.reduce((sum, p) => sum + p.count, 0) || 1;
    const segs = shown.map(p => {
      const inside = p.pct >= 16 ? p.label + ' ' + p.pct + '%' : '';
      // 폭은 반올림 전 실제 비율로 (반올림 합이 100이 안 돼 끝에 빈칸이 생기지 않게)
      return '<div title="' + p.label + ' ' + p.count + '대 (' + p.pct + '%)" style="width:' + (p.count / total * 100).toFixed(2) + '%;background:' + p.color
        + ';display:flex;align-items:center;justify-content:center;font-size:11.5px;font-weight:700;color:#0b1220;white-space:nowrap;overflow:hidden;">' + inside + '</div>';
    }).join('');
    const legend = parts.filter(p => p.count > 0).map(p =>
      '<span style="display:inline-flex;align-items:center;gap:6px;font-size:12px;color:var(--text-body,#dce3ed);white-space:nowrap;">'
        + '<i style="width:9px;height:9px;border-radius:2px;background:' + p.color + ';display:inline-block;"></i>'
        + p.label + ' <b style="font-variant-numeric:tabular-nums;">' + p.count + '대</b>'
        + '<span style="color:var(--text-dim);font-variant-numeric:tabular-nums;">' + p.pct + '%</span></span>'
    ).join('');
    return '<div style="display:flex;border-radius:6px;overflow:hidden;height:' + height + 'px;margin-bottom:10px;">' + segs + '</div>'
      + '<div style="display:flex;gap:8px 16px;flex-wrap:wrap;">' + legend + '</div>';
  }

  window.renderStats = renderStats;
  window.initYearSelect = initYearSelect;

  // 연도 셀렉트 초기화
  var _yearInitDone = false;
  function initYearSelect() {
    const list = getList();
    const years = new Set(list.map(r => (r.inDate||'').slice(0,4)).filter(y => y));
    years.add(new Date().getFullYear().toString());
    const sel = document.getElementById('statsYear');
    if (!sel) return;
    const prevVal = sel.value;
    const cur = new Date().getFullYear().toString();
    sel.innerHTML = [...years].sort().reverse().map(y => `<option value="${y}" ${y===cur?'selected':''}>${y}년</option>`).join('');
    // 사용자가 이미 연도를 선택했으면 보존
    if(prevVal && [...years].includes(prevVal)) sel.value = prevVal;
    // 최초 1회만 현재 월 자동 선택
    if(!_yearInitDone) {
      const mSel = document.getElementById('statsMonth');
      if(mSel) mSel.value = String(new Date().getMonth()+1).padStart(2,'0');
      _yearInitDone = true;
    }
  }

  // ---- 상세보기 ----
  window.openDetailModal = function(id) {
    const r = records[id];
    if (!r) return;
    const typeBadge = r.carType ? {
      'KGM': `<span style="background:rgba(245,166,35,0.15);color:var(--c-kgm, var(--accent));padding:3px 12px;border-radius:20px;font-weight:700;font-size:13px;border:1px solid rgba(245,166,35,0.3);">KGM</span>`,
      '국산차': `<span style="background:rgba(75,156,255,0.15);color:var(--c-dom, var(--blue));padding:3px 12px;border-radius:20px;font-weight:700;font-size:13px;border:1px solid rgba(75,156,255,0.3);">국산차</span>`,
      '외산차': `<span style="background:rgba(232,68,42,0.15);color:var(--c-for, var(--red));padding:3px 12px;border-radius:20px;font-weight:700;font-size:13px;border:1px solid rgba(232,68,42,0.3);">외산차</span>`,
      '현대해상': `<span style="background:rgba(232,68,42,0.15);color:var(--c-hy, var(--red));padding:3px 12px;border-radius:20px;font-weight:700;font-size:13px;border:1px solid rgba(232,68,42,0.3);">현대해상</span>`,
    }[r.carType] || '-' : '-';

    document.getElementById('detailContent').innerHTML = `
      <div style="text-align:center;padding:16px 0 20px;border-bottom:1px solid var(--border);margin-bottom:20px;">
        <div style="font-family:'JetBrains Mono',monospace;font-size:24px;font-weight:900;color:var(--accent);margin-bottom:8px;">${esc(r.carNum)}</div>
        <div style="display:flex;justify-content:center;gap:8px;flex-wrap:wrap;">
          ${statusBadge(r.status)}
          ${typeBadge}
          ${r.location ? locationBadge(r.location, '') : ''}
          ${blacklistTag(r.carNum)}
        </div>
        ${blacklistDetailNote(r.carNum)}
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:0;">
        ${detailRow(' 차종', esc(r.carModel)||'-')}
        ${detailRow(' 입고처', esc(r.sourceShop)||'-')}
        ${detailRow(' 연락처', esc(r.phone)||'-')}
        ${detailRow(' 입고일', esc(r.inDate)||'-')}
        ${detailRow(' 출고(예정)일', esc(r.outDate)||'-')}
        ${detailRow(' 주행거리', (esc(r.km) ? esc(r.km)+' km' : '-'))}
        ${detailRow(' 렌트카', esc(r.rent)||'-')}
        ${detailRow(' 대물보험', esc(r.insDaemul)||'-')}
        ${detailRow(' 자차보험', esc(r.insJacha)||'-')}
        ${detailRow(' 대물 접수번호', '<span style="overflow-wrap:anywhere;word-break:break-word;">'+(esc(r.daemulReceipt)||'-')+'</span>')}
        ${detailRow(' 자차 접수번호', '<span style="overflow-wrap:anywhere;word-break:break-word;">'+(esc(r.jachaReceipt)||'-')+'</span>')}
      </div>
      <div style="margin-top:16px;padding:14px;background:var(--surface2);border-radius:10px;border:1px solid var(--border);">
        <div style="font-size:11px;color:var(--text-dim);font-weight:600;text-transform:uppercase;letter-spacing:0.5px;margin-bottom:8px;"> 수리내용</div>
        <div style="font-size:13px;line-height:1.7;white-space:pre-wrap;">${esc(r.repair)||'-'}</div>
      </div>
      ${r.memo ? `<div style="margin-top:10px;padding:12px;background:var(--surface2);border-radius:10px;border:1px solid var(--border);"><div style="font-size:11px;color:var(--text-dim);font-weight:600;margin-bottom:6px;"> 메모</div><div style="font-size:13px;">${esc(r.memo)}</div></div>` : ''}
      <div style="margin-top:16px;display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap;">
        <button class="btn btn-ghost btn-sm" onclick="window._openPhotoModal('${esc(id)}','intake')"> 입고사진 ${photoCountBadge(r,'intake')}</button>
        <button class="btn btn-ghost btn-sm" onclick="window._openPhotoModal('${esc(id)}','outbound')"> 출고사진 ${photoCountBadge(r,'outbound')}</button>
        <button class="btn btn-primary btn-sm" onclick="window._openWorkOrder('${esc(id)}')"> 작업지시서 인쇄</button>
      </div>
    `;
    document.getElementById('detailModal').classList.add('open');
  };

  // 사진 개수 배지 (입고/출고 버튼 옆에 작게 표시)
  function photoCountBadge(r, stage) {
    var arr = (r && r.photos && r.photos[stage]) || [];
    if (!arr.length) return '';
    return '<span style="background:rgba(139,92,246,0.18);color:var(--accent);padding:1px 7px;border-radius:10px;font-size:10px;font-weight:700;margin-left:4px;">' + arr.length + '</span>';
  }

  function detailRow(label, val) {
    return `
      <div style="padding:10px 0;border-bottom:1px solid var(--border);">
        <div style="font-size:11px;color:var(--text-dim);margin-bottom:3px;">${label}</div>
        <div style="font-size:13px;font-weight:500;">${val}</div>
      </div>`;
  }

  window.fixMissingOutDates = async function() {
    const list = getList();
    const missing = list.filter(r => r.status === '출고' && !r.outDate);
    if (!missing.length) { showNotif('보정할 차량이 없어요 '); return; }
    if (!(await window._confirm(`출고일이 없는 차량 ${missing.length}대를 오늘 날짜로 보정할까요?`,'보정',''))) return;
    const today = window.KgmSafety.date();
    try {
      for (const r of missing) {
        await update(ref(db, `records/${r.id}`), { outDate: today });
      }
      showNotif(`${missing.length}대 보정 완료! `);
    } catch(e) { showNotif('보정 실패', true); }
  };

  // ---- NOTIF ----
  // 직원에게 Firebase 원문 오류 대신 읽을 수 있는 안내를 보여준다 (앞의 "저장 실패:" 같은 머리말은 유지)
  function _friendlyErrorText(msg) {
    const s = String(msg);
    const cut = s.indexOf(':');
    const head = cut > 0 ? s.slice(0, cut + 1) + ' ' : '';
    if (/permission[_ ]denied/i.test(s)) return head + '권한이 없어 처리하지 못했어요. 다시 로그인해 보세요.';
    if (/network|failed to fetch|unavailable|offline/i.test(s)) return head + '인터넷 연결을 확인한 뒤 다시 시도해 주세요.';
    return s;
  }
  function showNotif(msg, isError) {
    const n = document.getElementById('notif');
    n.textContent = isError ? _friendlyErrorText(msg) : msg;
    n.style.background = isError ? 'var(--red)' : 'var(--green)';
    n.style.color = isError ? '#fff' : '#000';
    n.classList.add('show');
    setTimeout(()=>n.classList.remove('show'), 2800);
  }
  window.showNotif = showNotif;

  // expose renderList for search input
  window.renderList = renderList;
  window.renderDashboard = renderDashboard;

  // ---- 견적도우미 연동 ----
  // 현재 견적 연동 중인 차량 레코드 ID
  window._estimateLinkedRecordId = null;

  // 저장 후 견적도우미로 이동
  window.saveAndGoEstimate = async function() {
    const data = collectFormData();
    if (!data) return;

    const btn = document.getElementById('saveAndEstimateBtn');
    btn.disabled = true; btn.textContent = '저장 중...';

    try {
      let recordId;
      if (editingId) {
        await update(ref(db, `records/${editingId}`), data);
        recordId = editingId;
        showNotif(`${data.carNum} 저장 완료 → 견적도우미로 이동합니다 `);
      } else {
        data.createdAt = new Date().toISOString();
        const newRef = await push(recordsRef, data);
        recordId = newRef.key;
        showNotif(`${data.carNum} 등록 완료 → 견적도우미로 이동합니다 `);
      }
      closeModal();
      window._estimateLinkedRecordId = recordId;
      window._estimateLinkedCarNum = data.carNum;
      window._estimateLinkedCarType = data.carType;
      switchPage('estimate');
      showEstimateLinkedBanner(data.carNum, recordId);
    } catch(e) {
      showNotif('저장 실패: ' + e.message, true);
    }
    btn.disabled = false; btn.textContent = ' 저장 후 견적도우미';
  };

  // 대시보드에서 바로 견적도우미로 이동
  window.goEstimateForRecord = function(id) {
    const r = records[id];
    if (!r) return;
    window._estimateLinkedRecordId = id;
    window._estimateLinkedCarNum = r.carNum;
    window._estimateLinkedCarType = r.carType;
    switchPage('estimate');
    showEstimateLinkedBanner(r.carNum, id);
  };

  // 견적도우미 연동 배너 표시
  function showEstimateLinkedBanner(carNum, recordId) {
    let banner = document.getElementById('estimateLinkedBanner');
    if (!banner) {
      banner = document.createElement('div');
      banner.id = 'estimateLinkedBanner';
      banner.style.cssText = 'padding:10px 18px;background:rgba(139,92,246,0.1);border:1px solid rgba(139,92,246,0.3);border-radius:10px;margin:10px 14px 0;display:flex;align-items:center;gap:10px;font-size:13px;';
      const estPage = document.getElementById('page-estimate');
      if (estPage) estPage.insertBefore(banner, estPage.firstChild);
    }
    banner.innerHTML = `<span style="font-weight:700;color:var(--accent);">${carNum}</span><span style="color:var(--text-dim);">차량 견적 작성 중</span><button onclick="clearEstimateLink()" style="margin-left:auto;background:none;border:1px solid rgba(139,92,246,0.3);color:var(--text-dim);border-radius:6px;padding:3px 10px;font-size:11px;cursor:pointer;">연동 해제</button>`;
    banner.style.display = 'flex';
  }

  window.clearEstimateLink = function() {
    window._estimateLinkedRecordId = null;
    window._estimateLinkedCarNum = null;
    window._estimateLinkedCarType = null;
    const banner = document.getElementById('estimateLinkedBanner');
    if (banner) banner.style.display = 'none';
  };

  // 견적서 팝업 보기 (대시보드에서)
  window.showEstimatePopup = async function(estimateId) {
    if (!window.fsLoadEst) { showNotif('Firestore 연결 대기', true); return; }
    if (typeof EBC === 'undefined') { showNotif('견적 데이터 로딩 중입니다. 잠시 후 다시 시도해주세요.', true); return; }
    try {
      const estimates = await window.fsLoadEst();
      const est = estimates.find(e => e.id === estimateId);
      if (!est) { showNotif('견적서를 찾을 수 없습니다', true); return; }
      // 견적서 팝업 생성 (printModal과 동일한 형식)
      const items = est.items || [];
      const pm = est.priceMode === 'i' ? '보험' : '일반';
      let tp = 0, tc = 0, n = 0;
      let rows = '';
      items.forEach(function(item) {
        const part = item.description || item.label || '';
        (item.codes || []).forEach(function(c) {
          const p = typeof c.price === 'number' ? c.price : (function(){ var r=EBC[c.code]; if(!r) return 0; return est.priceMode==='i'?r.pi:r.p; })();
          if (p > 0) tp += p; tc++; n++;
          const dr = EBC[c.code] || {};
          rows += '<tr>'
            + '<td style="text-align:center;color:#666;">' + n + '</td>'
            + '<td style="font-size:11px;color:#888;">' + part + '</td>'
            + '<td style="font-family:monospace;font-weight:600;">' + (c.code || '') + '</td>'
            + '<td>' + (c.name || dr.n || '') + '</td>'
            + '<td style="text-align:center;color:#666;">' + (c.type || dr.t || '') + '</td>'
            + '<td style="text-align:right;font-family:monospace;font-weight:700;">' + (p > 0 ? p.toLocaleString() + '원' : '-') + '</td>'
            + '</tr>';
        });
      });
      // 차량 정보
      const v = est.vehicle || {};
      const html = '<div style="text-align:center;margin-bottom:24px;">'
        + '<div style="font-size:22px;font-weight:900;letter-spacing:2px;margin-bottom:4px;">KGM SEONGSU</div>'
        + '<div style="font-size:11px;color:#888;letter-spacing:3px;">SERVICE CENTER · 공임 견적서</div>'
        + '</div>'
        + '<div style="display:flex;justify-content:space-between;margin-bottom:16px;padding:10px 14px;background:#f8f8f8;border-radius:8px;font-size:12px;">'
        + '<span>발행일: ' + (est.date || '-') + '</span>'
        + '<span>구분: ' + pm + '</span>'
        + '<span>항목: ' + items.length + '건 / 코드: ' + tc + '개</span>'
        + '</div>'
        + (v.plate || v.model ? '<div style="margin-bottom:16px;padding:10px 14px;background:#f0f0ff;border-radius:8px;font-size:12px;display:flex;gap:20px;">'
          + (v.plate ? '<span>차량: ' + v.plate + '</span>' : '')
          + (v.model ? '<span>차종: ' + v.model + '</span>' : '')
          + (v.year ? '<span>연식: ' + v.year + '</span>' : '')
          + '</div>' : '')
        + '<table style="width:100%;border-collapse:collapse;font-size:12px;">'
        + '<thead><tr style="background:#f0f0f0;border-bottom:2px solid #333;">'
        + '<th style="padding:8px 6px;text-align:center;width:30px;">#</th>'
        + '<th style="padding:8px 6px;text-align:left;width:80px;">부위</th>'
        + '<th style="padding:8px 6px;text-align:left;width:90px;">코드</th>'
        + '<th style="padding:8px 6px;text-align:left;">작업명</th>'
        + '<th style="padding:8px 6px;text-align:center;width:55px;">분류</th>'
        + '<th style="padding:8px 6px;text-align:right;width:90px;">공임</th>'
        + '</tr></thead>'
        + '<tbody>' + rows + '</tbody>'
        + '<tfoot><tr style="border-top:2px solid #333;background:#f8f0ff;">'
        + '<td colspan="5" style="padding:10px;font-weight:900;font-size:14px;text-align:right;">공임 합계</td>'
        + '<td style="padding:10px;font-weight:900;font-size:16px;text-align:right;color:#6d28d9;">₩' + (est.totalPrice || tp).toLocaleString() + '</td>'
        + '</tr></tfoot>'
        + '</table>'
        + '<div style="margin-top:24px;padding-top:16px;border-top:1px solid #ddd;display:flex;justify-content:space-between;font-size:10px;color:#aaa;">'
        + '<span>KGM 성수서비스센터 · UN Motors</span>'
        + '<span>본 견적서는 공임만 포함하며 부품대는 별도입니다</span>'
        + '</div>';
      document.getElementById('printContent').innerHTML = html;
      document.getElementById('printModal').style.display = 'block';
    } catch(e) {
      showNotif('견적서 로딩 실패: ' + e.message, true);
    }
  };

  window._renderComplete = renderComplete;
  window._renderList = renderList;
  window._renderOut = renderOut;
  window._renderStats = renderStats;
  window._initYearSelect = initYearSelect;

  // ---- LEAVE MANAGEMENT ----
  const leaveEmpRef = ref(db, 'leaveEmployees');
  const leaveUseRef = ref(db, 'leaveUsage');
  let leaveEmployees = {};
  let leaveUsage = {};
  let editingLeaveEmpId = null;

  authReadyOnValue(leaveEmpRef, (snap) => { leaveEmployees = snap.val() || {}; try { renderLeave(); } catch(e) { console.error(e); } try { if(window._renderCalendar) window._renderCalendar(); } catch(e) {} try { if(window._renderMyRequests) window._renderMyRequests(); if(window._renderApprovalQueue) window._renderApprovalQueue(); } catch(e) {} try { if(window._renderOrgChart) window._renderOrgChart(); } catch(e) {} try { if(window._renderNotices) window._renderNotices(); } catch(e) {} });
  authReadyOnValue(leaveUseRef, (snap) => { leaveUsage = snap.val() || {}; try { renderLeave(); } catch(e) { console.error(e); } try { if(window._renderCalendar) window._renderCalendar(); } catch(e) {} });

  // 총 사용 시간 (시간 단위로 통합 계산, 1일=8시간)
  function getLeavePeriod(empId, asOf) { return window.KgmLeave.period(leaveEmployees[empId] || {}, asOf); }
  function getLeaveUsedHours(empId, asOf) {
    var period = getLeavePeriod(empId, asOf);
    return window.KgmLeave.stats(Object.values(leaveUsage).filter(function(u){return u.empId===empId && window.KgmLeave.inPeriod(u,period);})).hours;
  }
  // 시간을 "X일 반차" 또는 "X일 Y시간" 형태로 변환
  function formatDayHour(hours) {
    var d = Math.floor(hours / 8);
    var h = hours % 8;
    if (d > 0 && h === 4) return d + '\uc77c \ubc18\ucc28';
    if (d > 0 && h > 0) return d + '\uc77c ' + h + '\uc2dc\uac04';
    if (d > 0) return d + '\uc77c';
    if (h === 4) return '\ubc18\ucc28';
    if (h > 0) return h + '\uc2dc\uac04';
    return '0\uc77c';
  }
  // 입사일 기반 연차 자동 계산 (index.html 인라인 change 핸들러에서도 사용 → window 노출)
  function calcTotalLeave(hireDate, asOf) { return window.KgmLeave.period({hireDate:hireDate}, asOf).total; }
  window.calcTotalLeave = calcTotalLeave;
  function formatHireInfo(hireDate) {
    if (!hireDate) return '-';
    var hire = new Date(hireDate);
    var now = new Date();
    var diffMonths = (now.getFullYear() - hire.getFullYear()) * 12 + (now.getMonth() - hire.getMonth());
    if (now.getDate() < hire.getDate()) diffMonths--;
    var years = Math.floor(diffMonths / 12);
    var months = diffMonths % 12;
    if (years > 0 && months > 0) return years + '\ub144 ' + months + '\uac1c\uc6d4';
    if (years > 0) return years + '\ub144';
    if (months > 0) return months + '\uac1c\uc6d4';
    return '\uc2e0\uaddc';
  }
  function getHalfDayCount(empId) {
    return Object.values(leaveUsage).filter(u => u.empId === empId && window.KgmLeave.inPeriod(u,getLeavePeriod(empId)) && window.KgmLeave.isChargeableDate(u.date) && (u.type === '\uc624\uc804\ubc18\ucc28' || u.type === '\uc624\ud6c4\ubc18\ucc28')).length;
  }
  function getEtcCount(empId) {
    return Object.values(leaveUsage).filter(u => u.empId === empId && window.KgmLeave.inPeriod(u,getLeavePeriod(empId)) && window.KgmLeave.isChargeableDate(u.date) && (u.type === '\uc870\ud1f4' || u.type === '\uc678\ucd9c')).length;
  }
  function getYearLeaveCount(empId) {
    return Object.values(leaveUsage).filter(u => u.empId === empId && window.KgmLeave.inPeriod(u,getLeavePeriod(empId)) && window.KgmLeave.isChargeableDate(u.date) && u.type === '\uc5f0\ucc28').length;
  }

  function renderLeaveAnnualReport() {
    var host = document.getElementById('leave-annual-report');
    if (!host) return;
    var admin = window._userRole === 'admin';
    host.hidden = false;
    if (!admin) { document.getElementById('leave-annual-summary').innerHTML=''; return; }
    var all = Object.values(leaveUsage);
    var yearSel = document.getElementById('leaveReportYear');
    var selected = yearSel.value || window.KgmLeave.today().slice(0,4);
    var years = Array.from(new Set([window.KgmLeave.today().slice(0,4), selected].concat(all.map(function(u){return (u.date||'').slice(0,4);}).filter(function(y){return /^\d{4}$/.test(y);})))) .sort().reverse();
    yearSel.innerHTML=years.map(function(y){return '<option value="'+y+'">'+y+'년</option>';}).join(''); yearSel.value=selected;
    var empSel=document.getElementById('leaveReportEmp'), chosen=empSel.value;
    var ids=Array.from(new Set(Object.keys(leaveEmployees).concat(all.map(function(u){return u.empId;}).filter(Boolean))));
    function name(id){return leaveEmployees[id]?leaveEmployees[id].name:'퇴사/삭제된 직원 ('+id+')';}
    ids.sort(function(a,b){return name(a).localeCompare(name(b),'ko');});
    empSel.innerHTML='<option value="">전체 직원</option>'+ids.map(function(id){return '<option value="'+esc(id)+'">'+esc(name(id))+'</option>';}).join(''); empSel.value=chosen;
    var rows=all.filter(function(u){return (u.date||'').slice(0,4)===selected&&(!chosen||u.empId===chosen);});
    document.getElementById('leave-annual-summary').innerHTML=ids.filter(function(id){return !chosen||id===chosen;}).map(function(id){var s=window.KgmLeave.stats(rows.filter(function(u){return u.empId===id;}));return '<tr><td>'+esc(name(id))+'</td><td>'+selected+'년</td><td>'+s.annual+'회</td><td>'+s.half+'회</td><td>'+s.etc+'회</td><td>'+formatDayHour(s.hours)+'</td></tr>';}).join('');

  }
  window._renderLeaveAnnualReport=renderLeaveAnnualReport;

  function renderLeave() {
    renderLeaveAnnualReport();
    var isAdmin = window._userRole === 'admin';
    var myEmail = (window._userEmail || '').toLowerCase();
    var myName = window._userName || '';

    document.querySelectorAll('.leave-admin-only').forEach(function(el){ el.style.display = isAdmin ? '' : 'none'; });

    var allEmpList = Object.entries(leaveEmployees).map(function(e) { return {id:e[0], name:e[1].name, totalLeave:e[1].totalLeave, hireDate:e[1].hireDate, email:e[1].email||''}; });
    var empList = isAdmin ? allEmpList : allEmpList.filter(function(emp) {
      if (emp.email && emp.email.toLowerCase() === myEmail) return true;
      if (!emp.email && emp.name && emp.name === myName) return true;
      return false;
    });

    var empTbody = document.getElementById('leave-emp-tbody');
    var empEmpty = document.getElementById('leave-emp-empty');
    if (!empTbody) return;
    if (!empList.length) {
      empTbody.innerHTML='';
      empEmpty.style.display='block';
      var msgEl = empEmpty.querySelector('div:last-child');
      if (msgEl) msgEl.textContent = isAdmin ? '\ub4f1\ub85d\ub41c \uc9c1\uc6d0\uc774 \uc5c6\uc2b5\ub2c8\ub2e4. \uc9c1\uc6d0\uc744 \ucd94\uac00\ud574\uc8fc\uc138\uc694.' : '\ubcf8\uc778 \uc815\ubcf4\uac00 \ub4f1\ub85d\ub418\uc9c0 \uc54a\uc558\uc2b5\ub2c8\ub2e4. \uad00\ub9ac\uc790\uc5d0\uac8c \ubb38\uc758\ud574\uc8fc\uc138\uc694.';
    }
    else {
      empEmpty.style.display='none';
      empTbody.innerHTML = empList.map(function(emp) {
        var autoTotal = emp.hireDate ? calcTotalLeave(emp.hireDate) : (emp.totalLeave||15);
        var totalHours = autoTotal * 8;
        var usedHours = getLeaveUsedHours(emp.id);
        var remainHours = totalHours - usedHours;
        var yearCount = getYearLeaveCount(emp.id);
        var halfCount = getHalfDayCount(emp.id);
        var etcCount = getEtcCount(emp.id);
        var remainColor = remainHours <= 24 ? 'var(--red)' : 'var(--green)';
        var hireDateStr = emp.hireDate ? emp.hireDate : '-';
        var balancePeriod = getLeavePeriod(emp.id);
        var periodLabel = balancePeriod.missingHire ? '입사일 미등록 · 임시 올해 기준' : balancePeriod.start + ' ~ ' + balancePeriod.end;
        var tenureStr = emp.hireDate ? formatHireInfo(emp.hireDate) : '-';
        var manageCell = isAdmin ? ('<td><div style="display:flex;gap:5px;"><button class="btn btn-ghost btn-sm" onclick="window._editLeaveEmp(\''+esc(emp.id)+'\')">\uc218\uc815</button><button class="btn btn-sm" style="background:rgba(232,68,42,0.15);color:var(--red);border:1px solid rgba(232,68,42,0.3);" onclick="window._deleteLeaveEmp(\''+esc(emp.id)+'\',\''+esc(emp.name)+'\')">\uc0ad\uc81c</button></div></td>') : '';
        return '<tr><td><strong>'+esc(emp.name)+'</strong></td><td style="font-size:12px;">'+esc(hireDateStr)+'</td><td style="font-size:12px;">'+tenureStr+'</td><td style="font-size:11px;">'+esc(periodLabel)+'</td><td>'+autoTotal+'\uc77c</td><td style="color:var(--accent);font-weight:600;">'+formatDayHour(usedHours)+'</td><td style="color:'+remainColor+';font-weight:700;">'+formatDayHour(Math.max(0,remainHours))+'</td><td>'+yearCount+'\ud68c</td><td>'+halfCount+'\ud68c</td><td>'+etcCount+'\ud68c</td>'+manageCell+'</tr>';
      }).join('');
    }
    var useSel = document.getElementById('lu-emp');
    if (useSel) { var pv2=useSel.value; useSel.innerHTML='<option value="">직원 선택</option>'+allEmpList.map(function(e){return '<option value="'+e.id+'">'+esc(e.name)+'</option>';}).join(''); if(pv2) useSel.value=pv2; }
    var filterEmp = isAdmin ? document.getElementById('leaveReportEmp').value : '';
    var filterYear = isAdmin ? document.getElementById('leaveReportYear').value : '';
    var useList = Object.entries(leaveUsage).map(function(e){return {id:e[0],empId:e[1].empId,type:e[1].type,date:e[1].date,reason:e[1].reason,createdAt:e[1].createdAt,hours:e[1].hours,fromRequestId:e[1].fromRequestId};});
    if (!isAdmin) {
      var myEmpIds = empList.map(function(e){return e.id;});
      useList = useList.filter(function(u){return myEmpIds.indexOf(u.empId)!==-1;});
    } else if (filterEmp) {
      useList = useList.filter(function(u){return u.empId===filterEmp;});
    }
    if (filterYear) useList = useList.filter(function(u){return (u.date||'').slice(0,4)===filterYear;});
    useList.sort(function(a,b){return new Date(b.date)-new Date(a.date);});
    // 같은 신청건(fromRequestId)끼리 묶어 기간 1행으로 표시 (연차 연속 사용)
    var _gmap = {}, _grouped = [];
    useList.forEach(function(u){
      var k = u.fromRequestId;
      if (k) {
        if (!_gmap[k]) { _gmap[k] = Object.assign({}, u); _gmap[k]._ids = []; _gmap[k]._dates = []; _grouped.push(_gmap[k]); }
        _gmap[k]._ids.push(u.id); _gmap[k]._dates.push(u.date);
      } else {
        var s = Object.assign({}, u); s._ids = [u.id]; s._dates = [u.date]; _grouped.push(s);
      }
    });
    _grouped.forEach(function(g){
      g._dates.sort(function(a,b){return (a||'').localeCompare(b||'');});
      g._count = g._dates.length;
      if (g._count > 1) {
        g._dateLabel = esc(g._dates[0]||'-') + ' ~ ' + esc(g._dates[g._count-1]||'-') + ' <span style="color:var(--text-dim);font-size:11px;">(' + g._count + '일)</span>';
        g._delAttr = 'window._deleteLeaveUseGroup(\'' + esc(g._ids.join(',')) + '\')';
      } else {
        g._dateLabel = esc(g._dates[0]||'-');
        g._delAttr = 'window._deleteLeaveUse(\'' + esc(g._ids[0]) + '\')';
      }
    });
    useList = _grouped;
    var useTbody = document.getElementById('leave-use-tbody');
    var useEmpty = document.getElementById('leave-use-empty');
    if (!useTbody) return;
    if (!useList.length) { useTbody.innerHTML=''; useEmpty.style.display='block'; }
    else {
      useEmpty.style.display='none';
      useTbody.innerHTML = useList.map(function(u) {
        var empName = leaveEmployees[u.empId] ? leaveEmployees[u.empId].name : '(삭제됨)';
        var typeBadge;
        if (u.type==='\uc5f0\ucc28') typeBadge='<span style="background:rgba(75,156,255,0.15);color:var(--blue);padding:2px 8px;border-radius:5px;font-size:11px;font-weight:700;">\uc5f0\ucc28</span>';
        else if (u.type==='\uc870\ud1f4') typeBadge='<span style="background:rgba(232,68,42,0.15);color:var(--red);padding:2px 8px;border-radius:5px;font-size:11px;font-weight:700;">\uc870\ud1f4 '+(u.hours||'')+'h</span>';
        else if (u.type==='\uc678\ucd9c') typeBadge='<span style="background:rgba(139,92,246,0.15);color:var(--accent);padding:2px 8px;border-radius:5px;font-size:11px;font-weight:700;">\uc678\ucd9c '+(u.hours||'')+'h</span>';
        else typeBadge='<span style="background:rgba(251,146,60,0.15);color:#fb923c;padding:2px 8px;border-radius:5px;font-size:11px;font-weight:700;">'+esc(u.type)+'</span>';
        var deleteCell = isAdmin ? ('<td><button class="btn btn-sm" style="background:rgba(232,68,42,0.15);color:var(--red);border:1px solid rgba(232,68,42,0.3);" onclick="'+(u._delAttr||('window._deleteLeaveUse(\''+esc(u.id)+'\')'))+'">\uc0ad\uc81c</button></td>') : '';
        return '<tr><td>'+esc(empName)+'</td><td>'+typeBadge+'</td><td>'+(u._dateLabel||esc(u.date||'-'))+'</td><td>'+esc(u.reason||'-')+'</td><td style="font-size:11px;color:var(--text-dim);">'+esc((u.createdAt||'').split('T')[0])+'</td>'+deleteCell+'</tr>';
      }).join('');
    }
    try { if(window._renderMyRequests) window._renderMyRequests(); if(window._renderApprovalQueue) window._renderApprovalQueue(); } catch(e) { console.error(e); }
    try { if(window._renderNotices) window._renderNotices(); } catch(e) { console.error(e); }
  }
  window._renderLeave = renderLeave;


  // ---- 예약 및 체크 현황판 (admin 전용) ----
  const reservationRef = ref(db, 'reservationChecks');
  let reservationChecks = {}, editingReservationId = null;
  let reservationSubscribed = false;
  window._startReservationSubscription = function(){
    if (window._userRole !== 'admin' || reservationSubscribed) return;
    reservationSubscribed = true;
    onValue(reservationRef, function(snap){ reservationChecks=snap.val()||{}; try{renderReservationBoard();}catch(e){console.error('reservation board:',e);} });
  };
  function renderReservationBoard(){
    if(window._userRole!=='admin') return;
    var q=((document.getElementById('rv-search')||{}).value||'').trim().toLowerCase(), tf=((document.getElementById('rv-type-filter')||{}).value||'all'), sf=((document.getElementById('rv-status-filter')||{}).value||'active'), today=window.KgmSafety.date();
    var all=Object.entries(reservationChecks).map(function(e){return Object.assign({id:e[0]},e[1]);});
    var nums=[all.filter(i=>i.type==='reservation'&&i.status!=='done').length,all.filter(i=>i.type==='check'&&i.status!=='done').length,all.filter(i=>i.dueDate===today&&i.status!=='done').length,all.filter(i=>i.status==='done').length];
    ['rv-stat-res','rv-stat-check','rv-stat-today','rv-stat-done'].forEach(function(id,n){var el=document.getElementById(id);if(el)el.textContent=nums[n];});
    var list=all.filter(function(i){return (tf==='all'||i.type===tf)&&(sf==='all'||(sf==='active'?i.status!=='done':i.status===sf))&&(!q||[i.title,i.carNum,i.customer,i.phone,i.memo].join(' ').toLowerCase().includes(q));});
    list.sort(function(a,b){if((a.status==='done')!==(b.status==='done'))return a.status==='done'?1:-1;return ((a.dueDate||'9999')+' '+(a.dueTime||'')).localeCompare((b.dueDate||'9999')+' '+(b.dueTime||''));});
    var box=document.getElementById('rv-list'),empty=document.getElementById('rv-empty');if(!box||!empty)return;empty.style.display=list.length?'none':'block';
    box.innerHTML=list.map(function(i){var done=i.status==='done',late=!done&&i.dueDate&&i.dueDate<today,c=i.type==='reservation'?'#60a5fa':'#f59e0b',date=i.dueDate?(Number(i.dueDate.slice(5,7))+'/'+Number(i.dueDate.slice(8,10))+(i.dueTime?' '+i.dueTime:'')):'날짜 미정';return '<article style="background:var(--surface);border:1px solid '+(late?'rgba(232,68,42,.55)':'var(--border)')+';border-left:4px solid '+c+';border-radius:12px;padding:16px;opacity:'+(done?'.65':'1')+'"><div style="display:flex;justify-content:space-between;gap:12px"><div style="min-width:0"><div style="color:'+c+';font-size:11px;font-weight:800;margin-bottom:6px">'+(i.type==='reservation'?'차량 예약':'체크 업무')+' · '+(done?'완료':i.status==='confirmed'?'확정':'대기')+(late?' · <span style="color:var(--red)">기한 지남</span>':'')+'</div><div style="font-size:16px;font-weight:800;word-break:break-word;'+(done?'text-decoration:line-through':'')+'">'+esc(i.title||'')+'</div></div><strong style="white-space:nowrap;color:'+(late?'var(--red)':'var(--text)')+'">'+date+'</strong></div>'+(i.carNum||i.customer||i.phone?'<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px">'+(i.carNum?'<b style="color:var(--accent)">차량 '+esc(i.carNum)+'</b>':'')+(i.customer?'<span>고객 '+esc(i.customer)+'</span>':'')+(i.phone?'<a href="tel:'+esc(i.phone.replace(/[^0-9+]/g,''))+'" style="color:var(--blue)">'+esc(i.phone)+'</a>':'')+'</div>':'')+(i.memo?'<div style="white-space:pre-wrap;word-break:break-word;background:var(--surface2);padding:10px;border-radius:8px;color:var(--text-dim);font-size:13px;margin-top:10px">'+esc(i.memo)+'</div>':'')+'<div style="display:flex;justify-content:flex-end;gap:6px;margin-top:12px"><button class="btn btn-sm" style="color:var(--green)" onclick="window._toggleReservation(\''+esc(i.id)+'\')">'+(done?'다시 열기':'완료')+'</button><button class="btn btn-ghost btn-sm" onclick="window._editReservation(\''+esc(i.id)+'\')">수정</button><button class="btn btn-sm" style="color:var(--red)" onclick="window._deleteReservation(\''+esc(i.id)+'\')">삭제</button></div></article>';}).join('');
  }
  window._renderReservationBoard=renderReservationBoard;
  window._openReservationModal=function(){if(window._userRole!=='admin')return;editingReservationId=null;document.getElementById('reservationModalTitle').textContent='새 항목 등록';['rv-title','rv-time','rv-car','rv-customer','rv-phone','rv-memo'].forEach(id=>document.getElementById(id).value='');document.getElementById('rv-type').value='reservation';document.getElementById('rv-status').value='waiting';document.getElementById('rv-date').value=window.KgmSafety.date();document.getElementById('reservationModal').classList.add('open');};
  window._editReservation=function(id){if(window._userRole!=='admin')return;var i=reservationChecks[id];if(!i)return;editingReservationId=id;document.getElementById('reservationModalTitle').textContent='항목 수정';[['rv-type','type'],['rv-status','status'],['rv-title','title'],['rv-date','dueDate'],['rv-time','dueTime'],['rv-car','carNum'],['rv-customer','customer'],['rv-phone','phone'],['rv-memo','memo']].forEach(x=>document.getElementById(x[0]).value=i[x[1]]||'');document.getElementById('reservationModal').classList.add('open');};
  window._saveReservation=async function(){if(window._userRole!=='admin')return;var title=document.getElementById('rv-title').value.trim();if(!title){showNotif('내용을 입력해주세요',true);return;}var d={type:document.getElementById('rv-type').value,status:document.getElementById('rv-status').value,title:title,dueDate:document.getElementById('rv-date').value,dueTime:document.getElementById('rv-time').value,carNum:document.getElementById('rv-car').value.trim(),customer:document.getElementById('rv-customer').value.trim(),phone:document.getElementById('rv-phone').value.trim(),memo:document.getElementById('rv-memo').value.trim(),author:window._userName||'',authorEmail:window._userEmail||'',updatedAt:new Date().toISOString()},btn=document.getElementById('rv-save-btn');btn.disabled=true;try{if(editingReservationId)await update(ref(db,'reservationChecks/'+editingReservationId),d);else{d.createdAt=new Date().toISOString();await push(reservationRef,d);}document.getElementById('reservationModal').classList.remove('open');showNotif('저장되었습니다');}catch(e){showNotif('저장 실패: '+e.message,true);}btn.disabled=false;};
  window._toggleReservation=async function(id){if(window._userRole!=='admin')return;var i=reservationChecks[id];if(i)try{await update(ref(db,'reservationChecks/'+id),{status:i.status==='done'?'waiting':'done',updatedAt:new Date().toISOString()});}catch(e){showNotif('상태 변경 실패: '+e.message,true);}};
  window._deleteReservation=async function(id){if(window._userRole!=='admin')return;if(await window._confirm('이 항목을 삭제하시겠습니까?','삭제','취소'))try{await remove(ref(db,'reservationChecks/'+id));showNotif('삭제되었습니다');}catch(e){showNotif('삭제 실패: '+e.message,true);}};
  // ---- BOARD (게시판) ----
  const boardRef = ref(db, 'board');
  let boardPosts = {};

  authReadyOnValue(boardRef, (snap) => { boardPosts = snap.val() || {}; try { renderBoard(); } catch(e) { console.error(e); } });

  function renderBoard() {
    var list = Object.entries(boardPosts).map(function(e) { return {id:e[0], text:e[1].text, author:e[1].author, authorEmail:e[1].authorEmail, createdAt:e[1].createdAt}; });
    list.sort(function(a,b) { return new Date(b.createdAt) - new Date(a.createdAt); });
    var container = document.getElementById('board-list');
    var empty = document.getElementById('board-empty');
    if (!container) return;
    if (!list.length) { container.innerHTML=''; empty.style.display='block'; return; }
    empty.style.display='none';
    container.innerHTML = list.map(function(p) {
      var date = p.createdAt ? new Date(p.createdAt) : new Date();
      var dateStr = date.getFullYear()+'.'+String(date.getMonth()+1).padStart(2,'0')+'.'+String(date.getDate()).padStart(2,'0')+' '+String(date.getHours()).padStart(2,'0')+':'+String(date.getMinutes()).padStart(2,'0');
      var isMe = window._userEmail === p.authorEmail;
      return '<div style="background:var(--surface);border:1px solid var(--border);border-radius:12px;padding:16px;margin-bottom:10px;">'
        +'<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">'
        +'<div style="display:flex;align-items:center;gap:8px;">'
        +'<span style="background:rgba(139,92,246,0.15);color:var(--accent);padding:2px 10px;border-radius:6px;font-size:11px;font-weight:700;">'+esc(p.author||'')+'</span>'
        +'<span style="font-size:11px;color:var(--text-dim);">'+dateStr+'</span>'
        +'</div>'
        +(isMe ? '<button class="btn btn-sm" style="background:rgba(232,68,42,0.15);color:var(--red);border:1px solid rgba(232,68,42,0.3);font-size:10px;" onclick="window._deleteBoard(\''+esc(p.id)+'\')">삭제</button>' : '')
        +'</div>'
        +'<div style="font-size:13px;color:var(--text);white-space:pre-wrap;line-height:1.7;">'+esc(p.text)+'</div>'
        +'</div>';
    }).join('');
  }
  window._renderBoard = renderBoard;

  window._postBoard = async function() {
    var text = document.getElementById('board-input').value.trim();
    if (!text) { showNotif('\uba54\ubaa8\ub97c \uc785\ub825\ud574\uc8fc\uc138\uc694', true); return; }
    try {
      await push(boardRef, {
        text: text,
        author: window._userName || '',
        authorEmail: window._userEmail || '',
        createdAt: new Date().toISOString()
      });
      document.getElementById('board-input').value = '';
      showNotif('\uba54\ubaa8\uac00 \ub4f1\ub85d\ub418\uc5c8\uc2b5\ub2c8\ub2e4');
    } catch(e) { showNotif('\ub4f1\ub85d \uc2e4\ud328: ' + e.message, true); }
  };

  window._deleteBoard = async function(id) {
    if (!(await window._confirm('\uc774 \uba54\ubaa8\ub97c \uc0ad\uc81c\ud558\uc2dc\uaca0\uc2b5\ub2c8\uae4c?','\uc0ad\uc81c',''))) return;
    try { await remove(ref(db, 'board/' + id)); showNotif('\uc0ad\uc81c\ub418\uc5c8\uc2b5\ub2c8\ub2e4'); }
    catch(e) { showNotif('\uc0ad\uc81c \uc2e4\ud328: ' + e.message, true); }
  };

  // ---- BOARD NOTICES (\uac8c\uc2dc\ud310 \uacf5\uc9c0\uc0ac\ud56d) ----
  // \u26a0 leave \ubaa8\ub4c8\uc758 noticesRef/renderNotices/editingNoticeId\uc640 \ucda9\ub3cc \ubc29\uc9c0 \uc704\ud574 board \ud504\ub9ac\ud53d\uc2a4 \ud544\uc218
  const boardNoticesRef = ref(db, 'notices');
  let boardNoticesMap = {};
  let editingBoardNoticeId = null;

  authReadyOnValue(boardNoticesRef, (snap) => {
    boardNoticesMap = snap.val() || {};
    try { renderBoardNotices(); } catch(e) { console.error('renderBoardNotices', e); }
    if (window._userEmail) setTimeout(maybeShowImportantBoardNotice, 300);
  }, (err) => { console.warn('boardNotices subscribe', err); });

  function renderBoardNotices() {
    const list = document.getElementById('notice-list');
    const empty = document.getElementById('notice-empty');
    if (!list) return;
    const isAdmin = window._userRole === 'admin';
    document.querySelectorAll('.notice-admin-only').forEach(el => {
      el.style.display = isAdmin ? '' : 'none';
    });
    const entries = Object.entries(boardNoticesMap).map(e => Object.assign({ id: e[0] }, e[1]));
    entries.sort((a, b) => {
      if (!!a.important !== !!b.important) return a.important ? -1 : 1;
      return (b.createdAt || '').localeCompare(a.createdAt || '');
    });
    if (!entries.length) {
      list.innerHTML = '';
      if (empty) empty.style.display = 'block';
      return;
    }
    if (empty) empty.style.display = 'none';
    list.innerHTML = entries.map(n => {
      const dateStr = (n.createdAt || '').slice(0, 10);
      const updated = n.updatedAt && n.updatedAt !== n.createdAt
        ? ' \u00b7 \uc218\uc815 ' + n.updatedAt.slice(0, 10)
        : '';
      const pin = n.important
        ? '<span class="notice-pin">\ud83d\udccc \uc911\uc694</span>'
        : '';
      const adminBtns = isAdmin
        ? '<div class="notice-actions">'
          + '<button onclick="window._openBoardNoticeModal(\'' + esc(n.id) + '\')">\uc218\uc815</button>'
          + '<button onclick="window._deleteBoardNotice(\'' + esc(n.id) + '\')">\uc0ad\uc81c</button>'
          + '</div>'
        : '';
      return '<div class="notice-card' + (n.important ? ' notice-important' : '') + '">'
        + '<div class="notice-head">'
        + pin
        + '<div class="notice-title">' + esc(n.title || '') + '</div>'
        + adminBtns
        + '</div>'
        + '<div class="notice-meta">' + esc(n.createdByName || '') + ' \u00b7 ' + esc(dateStr) + esc(updated) + '</div>'
        + '<div class="notice-body">' + esc(n.body || '') + '</div>'
        + '</div>';
    }).join('');
  }
  window._renderBoardNotices = renderBoardNotices;

  window._openBoardNoticeModal = function(id) {
    if (window._userRole !== 'admin') return;
    editingBoardNoticeId = id || null;
    const titleEl = document.getElementById('notice-title');
    const bodyEl  = document.getElementById('notice-body');
    const impEl   = document.getElementById('notice-important');
    const mt      = document.getElementById('noticeModalTitle');
    if (id && boardNoticesMap[id]) {
      const n = boardNoticesMap[id];
      titleEl.value = n.title || '';
      bodyEl.value  = n.body || '';
      impEl.checked = !!n.important;
      if (mt) mt.textContent = '\uacf5\uc9c0 \uc218\uc815';
    } else {
      titleEl.value = '';
      bodyEl.value  = '';
      impEl.checked = false;
      if (mt) mt.textContent = '\uc0c8 \uacf5\uc9c0 \uc791\uc131';
    }
    document.getElementById('noticeModal').classList.add('open');
    setTimeout(() => titleEl.focus(), 50);
  };

  window._closeBoardNoticeModal = function() {
    document.getElementById('noticeModal').classList.remove('open');
    editingBoardNoticeId = null;
  };

  window._saveBoardNotice = async function() {
    if (window._userRole !== 'admin') return;
    const title = String(document.getElementById('notice-title').value || '').trim();
    const body  = String(document.getElementById('notice-body').value || '').trim();
    const important = document.getElementById('notice-important').checked;
    if (!title || !body) { showNotif('\uc81c\ubaa9\uacfc \ub0b4\uc6a9\uc744 \uc785\ub825\ud574\uc8fc\uc138\uc694', true); return; }
    if (title.length > 80)   { showNotif('\uc81c\ubaa9\uc740 80\uc790 \uc774\ub0b4', true); return; }
    if (body.length > 2000)  { showNotif('\ub0b4\uc6a9\uc740 2000\uc790 \uc774\ub0b4', true); return; }
    const now = new Date().toISOString();
    try {
      if (editingBoardNoticeId) {
        await update(ref(db, 'notices/' + editingBoardNoticeId), {
          title: title, body: body, important: !!important, updatedAt: now
        });
        showNotif('\uacf5\uc9c0\ub97c \uc218\uc815\ud588\uc2b5\ub2c8\ub2e4');
      } else {
        const newRef = push(boardNoticesRef);
        await update(newRef, {
          title: title, body: body, important: !!important,
          createdAt: now,
          createdBy: window._userEmail || '',
          createdByName: window._userName || ''
        });
        showNotif('\uacf5\uc9c0\ub97c \uc791\uc131\ud588\uc2b5\ub2c8\ub2e4');
      }
      window._closeBoardNoticeModal();
    } catch(e) {
      console.error('boardNotice save', e);
      showNotif('\uc800\uc7a5 \uc2e4\ud328: ' + (e.message || e), true);
    }
  };

  window._deleteBoardNotice = async function(id) {
    if (window._userRole !== 'admin') return;
    if (!(await window._confirm('\uc774 \uacf5\uc9c0\ub97c \uc0ad\uc81c\ud558\uc2dc\uaca0\uc2b5\ub2c8\uae4c?','\uc0ad\uc81c',''))) return;
    try {
      await remove(ref(db, 'notices/' + id));
      showNotif('\uacf5\uc9c0\ub97c \uc0ad\uc81c\ud588\uc2b5\ub2c8\ub2e4');
    } catch(e) {
      console.error('boardNotice delete', e);
      showNotif('\uc0ad\uc81c \uc2e4\ud328: ' + (e.message || e), true);
    }
  };

  function maybeShowImportantBoardNotice() {
    if (!window._userEmail) return;
    const popup = document.getElementById('noticePopupModal');
    if (!popup) return;
    if (popup.classList.contains('open')) return;
    let seen = [];
    try { seen = JSON.parse(localStorage.getItem('seenNoticeIds') || '[]') || []; } catch(_) {}
    const candidates = Object.entries(boardNoticesMap)
      .map(e => Object.assign({ id: e[0] }, e[1]))
      .filter(n => n.important && !seen.includes(n.id))
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
    if (!candidates.length) return;
    const n = candidates[0];
    const t = document.getElementById('noticePopupTitle');
    const m = document.getElementById('noticePopupMeta');
    const b = document.getElementById('noticePopupBody');
    if (t) t.textContent = n.title || '\uacf5\uc9c0';
    if (m) m.textContent = (n.createdByName || '') + ' \u00b7 ' + (n.createdAt || '').slice(0, 10);
    if (b) b.textContent = n.body || '';
    popup.setAttribute('data-notice-id', n.id);
    popup.classList.add('open');
  }
  window._maybeShowImportantBoardNotice = maybeShowImportantBoardNotice;

  window._closeBoardNoticePopup = function(markSeen) {
    const popup = document.getElementById('noticePopupModal');
    if (!popup) return;
    if (markSeen) {
      const id = popup.getAttribute('data-notice-id');
      if (id) {
        let seen = [];
        try { seen = JSON.parse(localStorage.getItem('seenNoticeIds') || '[]') || []; } catch(_) {}
        if (!seen.includes(id)) seen.push(id);
        seen = seen.slice(-100);
        try { localStorage.setItem('seenNoticeIds', JSON.stringify(seen)); } catch(_) {}
      }
    }
    popup.classList.remove('open');
  };

  // ---- COMPANY EVENTS / CALENDAR ----
  const companyEventsRef = ref(db, 'companyEvents');
  let companyEvents = {};
  let calCursor = new Date(); calCursor.setDate(1);
  let editingEventId = null;

  authReadyOnValue(companyEventsRef, (snap) => { companyEvents = snap.val() || {}; try { renderCalendar(); } catch(e) { console.error(e); } });

  function leaveTypeColor(t) {
    if (t==='\uc5f0\ucc28') return 'var(--blue)';
    if (t==='\uc870\ud1f4') return 'var(--red)';
    if (t==='\uc678\ucd9c') return 'var(--accent)';
    return '#fb923c';
  }
  function leaveTypeBg(t) {
    if (t==='\uc5f0\ucc28') return 'rgba(75,156,255,0.15)';
    if (t==='\uc870\ud1f4') return 'rgba(232,68,42,0.15)';
    if (t==='\uc678\ucd9c') return 'rgba(139,92,246,0.15)';
    return 'rgba(251,146,60,0.15)';
  }

  function renderCalendar() {
    var year = calCursor.getFullYear();
    var month = calCursor.getMonth();
    var titleEl = document.getElementById('cal-title');
    if (titleEl) titleEl.textContent = year + '\ub144 ' + (month+1) + '\uc6d4';

    var firstDay = new Date(year, month, 1);
    var lastDay = new Date(year, month+1, 0);
    var startDow = firstDay.getDay();
    var daysInMonth = lastDay.getDate();
    var todayD = new Date();
    var todayStr = todayD.getFullYear()+'-'+String(todayD.getMonth()+1).padStart(2,'0')+'-'+String(todayD.getDate()).padStart(2,'0');

    var grid = document.getElementById('cal-grid');
    if (!grid) return;

    var html = '';
    for (var i=0; i<startDow; i++) html += '<div class="cal-cell empty"></div>';
    for (var d=1; d<=daysInMonth; d++) {
      var dateStr = year + '-' + String(month+1).padStart(2,'0') + '-' + String(d).padStart(2,'0');
      var isToday = dateStr === todayStr;
      var dow = (startDow + d - 1) % 7;
      var dateColor = dow===0 ? 'var(--red)' : (dow===6 ? 'var(--blue)' : 'var(--text)');

      var dayEvents = Object.entries(companyEvents).filter(function(e){ return e[1] && e[1].date === dateStr; });
      var dayLeaves = Object.entries(leaveUsage).filter(function(e){ return e[1] && e[1].date === dateStr; });

      var ind = '';
      var shown = 0;
      for (var k=0; k<dayEvents.length && shown<2; k++,shown++) {
        ind += '<div class="cal-event" title="'+esc(dayEvents[k][1].title||'')+'">'+esc(dayEvents[k][1].title||'')+'</div>';
      }
      for (var k2=0; k2<dayLeaves.length && shown<3; k2++,shown++) {
        var u = dayLeaves[k2][1];
        var emp = leaveEmployees[u.empId];
        var nm = emp ? emp.name : '?';
        ind += '<div class="cal-leave" style="color:'+leaveTypeColor(u.type)+';background:'+leaveTypeBg(u.type)+'" title="'+esc(nm)+' '+esc(u.type)+'">'+esc(nm)+' '+esc(u.type)+'</div>';
      }
      var totalCount = dayEvents.length + dayLeaves.length;
      if (totalCount > shown) ind += '<div class="cal-more">+'+(totalCount-shown)+' \ub354\ubcf4\uae30</div>';

      html += '<div class="cal-cell '+(isToday?'today':'')+'" onclick="window._openDateDetail(\''+dateStr+'\')"><div class="cal-date" style="'+(isToday?'':'color:'+dateColor)+'">'+d+'</div>'+ind+'</div>';
    }
    grid.innerHTML = html;

    var isAdmin = window._userRole === 'admin';
    document.querySelectorAll('.cal-admin-only').forEach(function(el){ el.style.display = isAdmin ? '' : 'none'; });
  }
  window._renderCalendar = renderCalendar;

  window._calPrev = function(){ calCursor.setMonth(calCursor.getMonth()-1); renderCalendar(); };
  window._calNext = function(){ calCursor.setMonth(calCursor.getMonth()+1); renderCalendar(); };
  window._calToday = function(){ calCursor = new Date(); calCursor.setDate(1); renderCalendar(); };

  window._setBoardView = function(view) {
    var calSec = document.getElementById('cal-section');
    var bdSec = document.getElementById('board-section');
    ['cal','board','all'].forEach(function(v){
      var b = document.getElementById('bv-'+v);
      if (b) b.classList.remove('active');
    });
    var key = view==='calendar' ? 'cal' : (view==='board' ? 'board' : 'all');
    var ab = document.getElementById('bv-'+key);
    if (ab) ab.classList.add('active');
    if (calSec) calSec.style.display = (view==='board') ? 'none' : '';
    if (bdSec) bdSec.style.display = (view==='calendar') ? 'none' : '';
  };

  window._openEventModal = function(date) {
    if (window._userRole !== 'admin') return;
    editingEventId = null;
    document.getElementById('eventModalTitle').textContent = '\uc77c\uc815 \ucd94\uac00';
    var defaultDate = (typeof date === 'string' && date) ? date : (window.KgmSafety.date());
    document.getElementById('ev-date').value = defaultDate;
    document.getElementById('ev-title').value = '';
    document.getElementById('ev-desc').value = '';
    document.getElementById('eventModal').classList.add('open');
  };
  window._editEvent = function(id) {
    if (window._userRole !== 'admin') return;
    var e = companyEvents[id]; if (!e) return;
    editingEventId = id;
    document.getElementById('eventModalTitle').textContent = '\uc77c\uc815 \uc218\uc815';
    document.getElementById('ev-date').value = e.date || '';
    document.getElementById('ev-title').value = e.title || '';
    document.getElementById('ev-desc').value = e.description || '';
    document.getElementById('eventModal').classList.add('open');
  };
  window._saveEvent = async function() {
    var title = document.getElementById('ev-title').value.trim();
    var date = document.getElementById('ev-date').value;
    var desc = document.getElementById('ev-desc').value.trim();
    if (!title) { showNotif('\uc81c\ubaa9\uc744 \uc785\ub825\ud574\uc8fc\uc138\uc694', true); return; }
    if (!date) { showNotif('\ub0a0\uc9dc\ub97c \uc120\ud0dd\ud574\uc8fc\uc138\uc694', true); return; }
    var btn = document.getElementById('eventSaveBtn');
    btn.disabled = true; btn.textContent = '\uc800\uc7a5 \uc911...';
    try {
      var data = { title: title, date: date, description: desc, updatedAt: new Date().toISOString() };
      if (editingEventId) {
        await update(ref(db, 'companyEvents/' + editingEventId), data);
        showNotif('\uc77c\uc815\uc774 \uc218\uc815\ub418\uc5c8\uc2b5\ub2c8\ub2e4');
      } else {
        data.createdAt = new Date().toISOString();
        data.createdBy = window._userEmail || '';
        await push(companyEventsRef, data);
        showNotif('\uc77c\uc815\uc774 \ub4f1\ub85d\ub418\uc5c8\uc2b5\ub2c8\ub2e4');
      }
      document.getElementById('eventModal').classList.remove('open');
    } catch(e) { showNotif('\uc800\uc7a5 \uc2e4\ud328: ' + e.message, true); }
    btn.disabled = false; btn.textContent = '\uc800\uc7a5';
  };
  window._deleteEvent = async function(id) {
    if (window._userRole !== 'admin') return;
    if (!(await window._confirm('\uc774 \uc77c\uc815\uc744 \uc0ad\uc81c\ud558\uc2dc\uaca0\uc2b5\ub2c8\uae4c?','\uc0ad\uc81c',''))) return;
    try {
      await remove(ref(db, 'companyEvents/' + id));
      showNotif('\uc0ad\uc81c\ub418\uc5c8\uc2b5\ub2c8\ub2e4');
      document.getElementById('dateDetailModal').classList.remove('open');
    } catch(e) { showNotif('\uc0ad\uc81c \uc2e4\ud328: ' + e.message, true); }
  };

  // ---- INSURANCE CONTACTS ----
  const insuranceRef = ref(db, 'insuranceContacts');
  let insuranceContacts = {};
  let editingInsuranceId = null;

  authReadyOnValue(insuranceRef, function(snap){
    insuranceContacts = snap.val() || {};
    try { window._renderInsurance && window._renderInsurance(); } catch(e) { console.error(e); }
  });

  function _telLink(num) {
    if (!num) return '';
    var digits = String(num).replace(/[^0-9+]/g, '');
    return digits;
  }

  // 단일 객체(legacy) 또는 배열 → 배열로 정규화 (빈 행 제외)
  function _insNormalize(v) {
    if (!v) return [];
    var arr = Array.isArray(v) ? v : [v];
    return arr.filter(function(x){ return x && (x.name || x.phone || x.fax); });
  }

  window._renderInsurance = function() {
    var listEl = document.getElementById('insurance-list');
    var emptyEl = document.getElementById('insurance-empty');
    var noresEl = document.getElementById('insurance-noresult');
    if (!listEl) return;
    var isAdmin = window._userRole === 'admin';
    document.querySelectorAll('.ins-admin-only').forEach(function(el){ el.style.display = isAdmin ? '' : 'none'; });

    var entries = Object.entries(insuranceContacts).filter(function(e){ return e[1]; });
    entries.sort(function(a, b){
      var oa = (a[1].order != null) ? a[1].order : 9999;
      var ob = (b[1].order != null) ? b[1].order : 9999;
      if (oa !== ob) return oa - ob;
      return (a[1].company || '').localeCompare(b[1].company || '', 'ko');
    });
    if (!entries.length) {
      listEl.innerHTML = '';
      if (emptyEl) emptyEl.style.display = '';
      if (noresEl) noresEl.style.display = 'none';
      return;
    }
    if (emptyEl) emptyEl.style.display = 'none';

    var html = '';
    entries.forEach(function(en){
      var id = en[0], c = en[1];
      var dom = _insNormalize(c.domestic);
      var fgn = _insNormalize(c.foreign);
      var searchText = (c.company || '');
      dom.concat(fgn).forEach(function(p){ searchText += ' ' + (p.name||'') + ' ' + (p.phone||'') + ' ' + (p.fax||''); });
      html += '<div class="ins-card" data-id="'+esc(id)+'" data-search="'+esc(searchText.toLowerCase())+'" style="background:var(--surface);border:1px solid var(--border);border-radius:12px;padding:16px;display:flex;flex-direction:column;gap:12px;">';
      html += '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">';
      html += '<div style="font-size:16px;font-weight:800;letter-spacing:0.3px;">'+esc(c.company || '(이름 없음)')+'</div>';
      if (isAdmin) {
        html += '<div class="ins-admin-only" style="display:flex;gap:4px;">';
        html += '<button class="btn btn-ghost btn-sm" onclick="window._editInsurance(\''+esc(id)+'\')">수정</button>';
        html += '<button class="btn btn-ghost btn-sm" onclick="window._deleteInsurance(\''+esc(id)+'\')">삭제</button>';
        html += '</div>';
      }
      html += '</div>';

      html += '<div class="ins-domestic" style="background:var(--surface2);border-radius:8px;padding:12px;border-left:3px solid var(--accent);">';
      html += '<div style="font-size:11px;font-weight:700;color:var(--text-dim);letter-spacing:1px;margin-bottom:8px;"> 국산차 담당'+(dom.length>1?' · '+dom.length+'명':'')+'</div>';
      html += _renderInsPersonList(dom);
      html += '</div>';

      html += '<div class="ins-foreign" style="background:var(--surface2);border-radius:8px;padding:12px;border-left:3px solid var(--blue);">';
      html += '<div style="font-size:11px;font-weight:700;color:var(--text-dim);letter-spacing:1px;margin-bottom:8px;"> 외제차 담당'+(fgn.length>1?' · '+fgn.length+'명':'')+'</div>';
      html += _renderInsPersonList(fgn);
      html += '</div>';
      html += '</div>';
    });
    listEl.innerHTML = html;
    var page = document.getElementById('page-insurance');
    var view = (page && page.getAttribute('data-filter')) || 'all';
    if (view !== 'all') window._setInsuranceFilter(view);
    var searchEl = document.getElementById('insurance-search');
    if (searchEl && searchEl.value) window._setInsuranceSearch(searchEl.value);
  };

  function _renderInsPersonList(arr) {
    if (!arr.length) {
      return '<div style="font-size:12px;color:var(--text-dim);">— 미등록 —</div>';
    }
    return arr.map(function(c, idx){
      var html = '';
      if (idx > 0) html += '<div style="border-top:1px dashed var(--border);margin:8px 0;"></div>';
      if (c.name) html += '<div style="font-size:14px;font-weight:600;margin-bottom:6px;">'+esc(c.name)+'</div>';
      if (c.phone) {
        html += '<div style="font-size:13px;margin-bottom:4px;">'
          + '<a href="tel:'+esc(_telLink(c.phone))+'" style="color:var(--text);text-decoration:none;display:inline-flex;align-items:center;gap:6px;">'
          + ''
          + '<span style="font-family:\'JetBrains Mono\',monospace;">'+esc(c.phone)+'</span>'
          + '</a></div>';
      }
      if (c.fax) {
        html += '<div style="font-size:12px;color:var(--text-dim);display:inline-flex;align-items:center;gap:6px;">'
          + '<span></span>'
          + '<span style="font-family:\'JetBrains Mono\',monospace;">'+esc(c.fax)+'</span>'
          + '</div>';
      }
      return html;
    }).join('');
  }

  window._setInsuranceSearch = function(q) {
    var query = String(q||'').trim().toLowerCase();
    var cards = document.querySelectorAll('#insurance-list .ins-card');
    var visibleCount = 0;
    cards.forEach(function(card){
      var hay = card.getAttribute('data-search') || '';
      var match = !query || hay.indexOf(query) !== -1;
      card.style.display = match ? '' : 'none';
      if (match) visibleCount++;
    });
    var noresEl = document.getElementById('insurance-noresult');
    var emptyEl = document.getElementById('insurance-empty');
    if (noresEl) noresEl.style.display = (query && visibleCount === 0 && cards.length > 0) ? '' : 'none';
    if (emptyEl && cards.length > 0) emptyEl.style.display = 'none';
  };


  window._setInsuranceFilter = function(view) {
    var page = document.getElementById('page-insurance');
    if (page) page.setAttribute('data-filter', view);
    ['all','domestic','foreign'].forEach(function(v){
      var btn = document.getElementById('if-'+v);
      if (btn) btn.classList.toggle('active', v === view);
    });
    // \uce74\ub4dc \ub0b4\ubd80 \uc139\uc158 \ud1a0\uae00
    document.querySelectorAll('#page-insurance .ins-card').forEach(function(card){
      var d = card.querySelector('.ins-domestic');
      var f = card.querySelector('.ins-foreign');
      if (d) d.style.display = (view === 'foreign') ? 'none' : '';
      if (f) f.style.display = (view === 'domestic') ? 'none' : '';
    });
  };

  // ---- 연락처 인쇄 (사무실 비치용 A4 흑백 표) ----
  function _contactPrint(title, toolsText, bodyHtml) {
    var today = (window.KgmSafety && window.KgmSafety.date) ? window.KgmSafety.date() : new Date().toISOString().slice(0, 10);
    var html = '<!DOCTYPE html><html lang="ko"><head><meta charset="UTF-8"><title>' + esc(title) + '</title>'
      + '<style>@page{size:A4;margin:12mm 11mm;}*{box-sizing:border-box;}'
      + 'body{margin:0;background:#fff;color:#111;font-family:"Malgun Gothic","Noto Sans KR",sans-serif;font-size:10.5pt;line-height:1.4;}'
      + 'header{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:2px solid #111;padding-bottom:6px;margin:0 0 8px;}'
      + 'h1{font-size:16pt;margin:0;}header p{margin:0;font-size:9pt;color:#444;text-align:right;}'
      + 'table{width:100%;border-collapse:collapse;}thead{display:table-header-group;}'
      + 'th,td{border:1px solid #9a9a9a;padding:4px 6px;vertical-align:top;text-align:left;overflow-wrap:anywhere;}'
      + 'th{background:#e6e6e6;font-size:9.5pt;}tr{break-inside:avoid;page-break-inside:avoid;}'
      + 'tbody tr:nth-child(even) td{background:#f5f5f5;}tr.cat td{background:#d9d9d9;font-weight:700;}'
      + '.co{font-weight:700;}.ph{font-weight:700;white-space:nowrap;font-variant-numeric:tabular-nums;}'
      + '.fx{color:#444;font-size:9pt;white-space:nowrap;}.dim{color:#777;}.p+.p{border-top:1px dashed #bbb;margin-top:3px;padding-top:3px;}'
      + '.note{margin-top:8px;font-size:8.5pt;color:#555;}'
      + '.print-tools{padding:12px 16px;margin-bottom:12px;background:#eee;font:14px sans-serif;}.print-tools button{padding:8px 18px;margin-right:12px;}'
      + '@media print{.print-tools{display:none;}body{-webkit-print-color-adjust:exact;print-color-adjust:exact;}}</style></head><body>'
      + '<div class="print-tools"><button onclick="window.print()">인쇄</button>' + esc(toolsText) + '</div>'
      + '<header><h1>' + esc(title) + '</h1><p>KGM 성수서비스센터<br>출력일 ' + esc(today) + '</p></header>'
      + bodyHtml + '</body></html>';
    var w = window.open('', '_blank', 'width=900,height=1100');
    if (!w) { showNotif('팝업을 허용한 뒤 인쇄를 다시 눌러주세요.', true); return; }
    w.document.write(html); w.document.close();
    var ready = w.document.fonts ? w.document.fonts.ready : Promise.resolve();
    ready.then(function(){ setTimeout(function(){ if (w.closed) return; try { w.focus(); w.print(); } catch(e) {} }, 300); });
  }

  // 화면에 보이는 보험사(검색·국산/외제 필터 반영)를 표로 인쇄
  window._printInsuranceContacts = function() {
    var page = document.getElementById('page-insurance');
    var view = (page && page.getAttribute('data-filter')) || 'all';
    var ids = [];
    document.querySelectorAll('#insurance-list .ins-card').forEach(function(card){
      if (card.style.display !== 'none') ids.push(card.getAttribute('data-id'));
    });
    ids = ids.filter(function(id){ return insuranceContacts[id]; });
    if (!ids.length) { showNotif('인쇄할 보험사가 없습니다', true); return; }
    var showDom = view !== 'foreign', showFor = view !== 'domestic';
    function people(list) {
      if (!list.length) return '<span class="dim">미등록</span>';
      return list.map(function(p){
        return '<div class="p">' + (p.name ? esc(p.name) + ' ' : '') + (p.phone ? '<span class="ph">' + esc(p.phone) + '</span>' : '')
          + (p.fax ? '<div class="fx">팩스 ' + esc(p.fax) + '</div>' : '') + '</div>';
      }).join('');
    }
    // 국산차·외제차 담당자가 같아도 두 칸 모두 그대로 적는다 (한 칸만 보고도 바로 찾을 수 있게)
    var rows = ids.map(function(id){
      var c = insuranceContacts[id];
      var dom = _insNormalize(c.domestic), fgn = _insNormalize(c.foreign);
      var cells = (showDom ? '<td>' + people(dom) + '</td>' : '') + (showFor ? '<td>' + people(fgn) + '</td>' : '');
      return '<tr><td class="co">' + esc(c.company || '(이름 없음)') + '</td>' + cells + '</tr>';
    }).join('');
    var head = '<tr><th style="width:24%">보험사</th>' + (showDom ? '<th>국산차 담당</th>' : '') + (showFor ? '<th>외제차 담당</th>' : '') + '</tr>';
    var title = '보험사 연락처' + (view === 'domestic' ? ' (국산차)' : view === 'foreign' ? ' (외제차)' : '');
    _contactPrint(title, '보험사 ' + ids.length + '곳 · 화면에 보이는 목록(검색·국산/외제 선택)을 그대로 인쇄합니다.',
      '<table><thead>' + head + '</thead><tbody>' + rows + '</tbody></table>');
  };

  function _renderInsRowHTML(p) {
    p = p || {};
    return '<div class="ins-row" style="display:grid;grid-template-columns:1fr 1fr auto;gap:6px;align-items:center;background:var(--bg);border:1px solid var(--border);border-radius:6px;padding:8px;">'
      + '<input class="form-input ins-row-name" placeholder="이름" value="'+esc(p.name||'')+'" style="font-size:13px;">'
      + '<input class="form-input ins-row-phone" placeholder="010-0000-0000" value="'+esc(p.phone||'')+'" style="font-size:13px;">'
      + '<button type="button" class="btn btn-ghost btn-sm" onclick="this.closest(\'.ins-row\').remove()" style="padding:6px 10px;">\uC0AD\uC81C</button>'
      + '<input class="form-input ins-row-fax" placeholder="팩스 (선택)" value="'+esc(p.fax||'')+'" style="grid-column:1/-1;font-size:13px;">'
      + '</div>';
  }

  function _populateInsRows(containerId, list) {
    var c = document.getElementById(containerId);
    if (!c) return;
    if (!list || !list.length) {
      c.innerHTML = _renderInsRowHTML({});
      return;
    }
    c.innerHTML = list.map(function(p){ return _renderInsRowHTML(p); }).join('');
  }

  function _collectInsRows(containerId) {
    var rows = document.querySelectorAll('#' + containerId + ' .ins-row');
    var out = [];
    rows.forEach(function(r){
      var name = (r.querySelector('.ins-row-name')||{}).value || '';
      var phone = (r.querySelector('.ins-row-phone')||{}).value || '';
      var fax = (r.querySelector('.ins-row-fax')||{}).value || '';
      name = name.trim(); phone = phone.trim(); fax = fax.trim();
      if (name || phone || fax) out.push({ name: name, phone: phone, fax: fax });
    });
    return out;
  }

  window._addInsRow = function(type) {
    var containerId = (type === 'foreign') ? 'ins-for-rows' : 'ins-dom-rows';
    var c = document.getElementById(containerId);
    if (!c) return;
    c.insertAdjacentHTML('beforeend', _renderInsRowHTML({}));
    var lastRow = c.lastElementChild;
    var firstInput = lastRow && lastRow.querySelector('.ins-row-name');
    if (firstInput) firstInput.focus();
  };

  window._openInsuranceModal = function() {
    if (window._userRole !== 'admin') return;
    editingInsuranceId = null;
    document.getElementById('insuranceModalTitle').textContent = '보험사 추가';
    document.getElementById('ins-company').value = '';
    _populateInsRows('ins-dom-rows', []);
    _populateInsRows('ins-for-rows', []);
    document.getElementById('insuranceModal').classList.add('open');
  };

  window._editInsurance = function(id) {
    if (window._userRole !== 'admin') return;
    var c = insuranceContacts[id]; if (!c) return;
    editingInsuranceId = id;
    document.getElementById('insuranceModalTitle').textContent = '보험사 수정';
    document.getElementById('ins-company').value = c.company || '';
    _populateInsRows('ins-dom-rows', _insNormalize(c.domestic));
    _populateInsRows('ins-for-rows', _insNormalize(c.foreign));
    document.getElementById('insuranceModal').classList.add('open');
  };

  window._saveInsurance = async function() {
    var company = document.getElementById('ins-company').value.trim();
    if (!company) { showNotif('보험사명을 입력해주세요', true); return; }
    var domList = _collectInsRows('ins-dom-rows');
    var fgnList = _collectInsRows('ins-for-rows');
    var data = {
      company: company,
      domestic: domList,
      foreign: fgnList,
      updatedAt: new Date().toISOString()
    };
    var btn = document.getElementById('insuranceSaveBtn');
    btn.disabled = true; btn.textContent = '저장 중...';
    try {
      if (editingInsuranceId) {
        // 기존 단일 객체 형태를 배열로 덮어쓰기 위해 set-style update
        await update(ref(db, 'insuranceContacts/' + editingInsuranceId), data);
        showNotif('보험사가 수정되었습니다');
      } else {
        data.createdAt = new Date().toISOString();
        data.createdBy = window._userEmail || '';
        await push(insuranceRef, data);
        showNotif('보험사가 등록되었습니다');
      }
      document.getElementById('insuranceModal').classList.remove('open');
    } catch(e) { showNotif('저장 실패: ' + e.message, true); }
    btn.disabled = false; btn.textContent = '저장';
  };

  window._deleteInsurance = async function(id) {
    if (window._userRole !== 'admin') return;
    var c = insuranceContacts[id];
    var name = (c && c.company) ? c.company : '';
    if (!(await window._confirm((name ? '[' + name + '] ' : '') + '이 보험사를 삭제하시겠습니까?','삭제',''))) return;
    try {
      await remove(ref(db, 'insuranceContacts/' + id));
      showNotif('삭제되었습니다');
    } catch(e) { showNotif('삭제 실패: ' + e.message, true); }
  };


  // ---- VENDOR CONTACTS (거래처 연락처 — 전 직원 보기, 관리자만 등록·삭제) ----
  // 공개 범위별로 저장 위치를 나눠 Firebase 규칙이 직접 막는다 (화면에서만 숨기던 방식 대체).
  // all → vendorContacts (승인된 전원), staff → vendorContactsStaff (관리자·Staff), admin → vendorContactsAdmin (관리자)
  const VENDOR_NODES = { all: 'vendorContacts', staff: 'vendorContactsStaff', admin: 'vendorContactsAdmin' };
  const VENDOR_READERS = { all: ['admin', 'staff', 'viewer'], staff: ['admin', 'staff'], admin: ['admin'] };
  const vendorBuckets = { all: {}, staff: {}, admin: {} };
  const vendorBucketOf = {};
  let vendorContacts = {};
  let editingVendorId = null;

  // 옮기는 도중 같은 id가 두 곳에 있으면 더 좁은 공개 범위를 따른다
  function _mergeVendors() {
    var merged = {};
    ['all', 'staff', 'admin'].forEach(function(bucket){
      Object.keys(vendorBuckets[bucket]).forEach(function(id){
        var v = vendorBuckets[bucket][id];
        if (!v) return;
        merged[id] = Object.assign({}, v, { visibility: bucket });
        vendorBucketOf[id] = bucket;
      });
    });
    Object.keys(vendorBucketOf).forEach(function(id){ if (!merged[id]) delete vendorBucketOf[id]; });
    vendorContacts = merged;
    try { window._renderVendors && window._renderVendors(); } catch(e) { console.error(e); }
  }

  // 역할이 읽을 수 없는 목록은 구독하지 않는다 (권한 오류를 만들지 않고, 로그아웃 뒤 이전 사용자 목록도 남기지 않음)
  Object.keys(VENDOR_NODES).forEach(function(bucket){
    const start = () => {
      vendorBuckets[bucket] = {};
      _mergeVendors();
      if (!VENDOR_READERS[bucket].includes(window._userRole)) return function(){};
      return onValue(ref(db, VENDOR_NODES[bucket]), function(snap){
        vendorBuckets[bucket] = snap.val() || {};
        _mergeVendors();
      }, function(e){ console.warn('vendor contacts ' + bucket, e && e.code); });
    };
    realtimeStarters.push(start);
    if (realtimeReady) realtimeUnsubs.push(start());
  });

  window._renderVendors = function() {
    var listEl = document.getElementById('vendor-list');
    var emptyEl = document.getElementById('vendor-empty');
    var noresEl = document.getElementById('vendor-noresult');
    if (!listEl) return;
    var role = window._userRole || 'viewer';
    var isAdmin = role === 'admin';
    document.querySelectorAll('.vendor-admin-only').forEach(function(el){ el.style.display = isAdmin ? '' : 'none'; });

    // 공개 범위 필터 — visibility: all/staff/admin
    // admin: 모두 봄 / staff: all+staff / viewer: all 만
    function _canSee(vis) {
      var v = vis || 'all';
      if (v === 'all') return true;
      if (v === 'staff') return role === 'admin' || role === 'staff';
      if (v === 'admin') return role === 'admin';
      return true;
    }
    var entries = Object.entries(vendorContacts).filter(function(e){
      return e[1] && (e[1].name || e[1].phone) && _canSee(e[1].visibility);
    });
    entries.sort(function(a, b){
      var ca = (a[1].category || ''), cb = (b[1].category || '');
      if (ca !== cb) return ca.localeCompare(cb, 'ko');
      return (a[1].name || '').localeCompare(b[1].name || '', 'ko');
    });

    if (!entries.length) {
      listEl.innerHTML = '';
      if (emptyEl) emptyEl.style.display = '';
      if (noresEl) noresEl.style.display = 'none';
      return;
    }
    if (emptyEl) emptyEl.style.display = 'none';

    var html = entries.map(function(en){
      var id = en[0], v = en[1];
      var name = v.name || '(이름 없음)';
      var phone = v.phone || '';
      var person = v.person || '';
      var category = v.category || '';
      var memo = v.memo || '';
      var digits = String(phone).replace(/[^0-9+]/g, '');
      var searchText = (name + ' ' + phone + ' ' + person + ' ' + category + ' ' + memo).toLowerCase();
      var catBadge = category
        ? '<span style="display:inline-block;padding:2px 8px;border-radius:10px;background:rgba(139,92,246,.18);color:#c4b5fd;font-size:10px;font-weight:700;margin-left:6px;">' + esc(category) + '</span>'
        : '';
      var visibility = v.visibility || 'all';
      var visBadge = '';
      if (visibility === 'staff') {
        visBadge = '<span title="직원 이상만 보임" style="display:inline-block;padding:2px 8px;border-radius:10px;background:rgba(251,191,36,.18);color:#fbbf24;font-size:10px;font-weight:700;margin-left:6px;">🔒 직원+</span>';
      } else if (visibility === 'admin') {
        visBadge = '<span title="관리자 전용" style="display:inline-block;padding:2px 8px;border-radius:10px;background:rgba(239,68,68,.18);color:#fca5a5;font-size:10px;font-weight:700;margin-left:6px;">🔒 관리자만</span>';
      }
      var phoneLink = phone
        ? '<a href="tel:' + esc(digits) + '" style="display:flex;align-items:center;gap:8px;background:rgba(34,197,94,.12);border:1px solid rgba(34,197,94,.32);border-radius:8px;padding:10px 12px;color:#86efac;text-decoration:none;font-size:15px;font-weight:700;font-family:\'JetBrains Mono\',monospace;margin-top:8px;">'
          + '<span style="font-size:14px;">📞</span>'
          + '<span>' + esc(phone) + '</span>'
          + '</a>'
        : '<div style="font-size:12px;color:var(--text-dim);padding:8px 0;">전화번호 없음</div>';
      var adminBtns = isAdmin
        ? '<div class="vendor-admin-only" style="display:flex;gap:4px;">'
          + '<button class="btn btn-ghost btn-sm" onclick="window._editVendor(\'' + esc(id) + '\')">수정</button>'
          + '<button class="btn btn-ghost btn-sm" onclick="window._deleteVendor(\'' + esc(id) + '\')">삭제</button>'
          + '</div>'
        : '';
      return '<div class="vendor-card" data-id="' + esc(id) + '" data-search="' + esc(searchText) + '" '
        + 'style="background:var(--surface);border:1px solid var(--border);border-radius:12px;padding:14px 16px;display:flex;flex-direction:column;gap:6px;">'
        + '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">'
          + '<div style="font-size:15px;font-weight:800;color:var(--text);display:flex;align-items:center;flex-wrap:wrap;">'
            + esc(name) + catBadge + visBadge
          + '</div>'
          + adminBtns
        + '</div>'
        + (person ? '<div style="font-size:12px;color:var(--text-dim);">담당 ' + esc(person) + '</div>' : '')
        + phoneLink
        + (memo ? '<div style="font-size:12px;color:var(--text-dim);white-space:pre-wrap;border-top:1px dashed var(--border);padding-top:7px;margin-top:4px;">' + esc(memo) + '</div>' : '')
        + '</div>';
    }).join('');
    listEl.innerHTML = html;

    var searchEl = document.getElementById('vendor-search');
    if (searchEl && searchEl.value) window._setVendorSearch(searchEl.value);
  };

  window._setVendorSearch = function(q) {
    var qq = String(q || '').trim().toLowerCase();
    var cards = document.querySelectorAll('#vendor-list .vendor-card');
    var visible = 0;
    cards.forEach(function(card){
      var match = !qq || (card.getAttribute('data-search') || '').includes(qq);
      card.style.display = match ? '' : 'none';
      if (match) visible++;
    });
    var noresEl = document.getElementById('vendor-noresult');
    if (noresEl) noresEl.style.display = (qq && visible === 0) ? '' : 'none';
  };

  window._openVendorModal = function(id) {
    if (window._userRole !== 'admin') return;
    editingVendorId = id || null;
    document.getElementById('vendorModalTitle').textContent = id ? '거래처 수정' : '거래처 등록';
    var v = (id && vendorContacts[id]) || {};
    document.getElementById('vendor-name').value = v.name || '';
    document.getElementById('vendor-phone').value = v.phone || '';
    document.getElementById('vendor-person').value = v.person || '';
    document.getElementById('vendor-category').value = v.category || '';
    document.getElementById('vendor-visibility').value = v.visibility || 'all';
    document.getElementById('vendor-memo').value = v.memo || '';
    document.getElementById('vendorModal').classList.add('open');
    setTimeout(function(){ document.getElementById('vendor-name').focus(); }, 50);
  };

  window._editVendor = function(id) { window._openVendorModal(id); };

  window._saveVendor = async function() {
    if (window._userRole !== 'admin') { showNotif('관리자만 등록할 수 있어요', true); return; }
    var name = document.getElementById('vendor-name').value.trim();
    var phone = document.getElementById('vendor-phone').value.trim();
    var person = document.getElementById('vendor-person').value.trim();
    var category = document.getElementById('vendor-category').value;
    var visibility = document.getElementById('vendor-visibility').value || 'all';
    var memo = document.getElementById('vendor-memo').value.trim();
    if (!name) { showNotif('거래처 이름을 입력해주세요', true); return; }
    if (!phone) { showNotif('전화번호를 입력해주세요', true); return; }
    if (!VENDOR_NODES[visibility]) visibility = 'all';
    var data = {
      name: name, phone: phone, person: person, category: category, visibility: visibility, memo: memo
    };
    var targetNode = VENDOR_NODES[visibility];
    try {
      if (editingVendorId) {
        data.updatedAt = new Date().toISOString();
        data.updatedBy = window._userEmail || '';
        var fromBucket = vendorBucketOf[editingVendorId] || 'all';
        if (fromBucket === visibility) {
          await update(ref(db, targetNode + '/' + editingVendorId), data);
        } else {
          // 공개 범위를 바꾸면 한 번의 쓰기로 옛 위치에서 지우고 새 위치에 옮긴다
          var moved = Object.assign({}, vendorContacts[editingVendorId] || {}, data);
          var paths = {};
          paths[VENDOR_NODES[fromBucket] + '/' + editingVendorId] = null;
          paths[targetNode + '/' + editingVendorId] = moved;
          await update(ref(db), paths);
        }
        showNotif(name + ' 수정 완료');
      } else {
        data.addedAt = new Date().toISOString();
        data.addedBy = window._userEmail || '';
        await push(ref(db, targetNode), data);
        showNotif(name + ' 등록 완료');
      }
      document.getElementById('vendorModal').classList.remove('open');
      editingVendorId = null;
    } catch (e) {
      console.error('saveVendor', e);
      showNotif('저장 실패: ' + (e && e.message), true);
    }
  };

  window._deleteVendor = async function(id) {
    if (window._userRole !== 'admin') return;
    var v = vendorContacts[id];
    var name = (v && v.name) ? v.name : '';
    if (!(await window._confirm((name ? '[' + name + '] ' : '') + '이 거래처를 삭제하시겠습니까?','삭제',''))) return;
    try {
      await remove(ref(db, VENDOR_NODES[vendorBucketOf[id] || 'all'] + '/' + id));
      showNotif('삭제되었습니다');
    } catch (e) { showNotif('삭제 실패: ' + e.message, true); }
  };

  window._openDateDetail = function(dateStr) {
    var titleEl = document.getElementById('dateDetailTitle');
    var contentEl = document.getElementById('dateDetailContent');
    var modal = document.getElementById('dateDetailModal');
    if (!titleEl || !contentEl || !modal) return;

    var dt = new Date(dateStr);
    var dowK = ['\uc77c','\uc6d4','\ud654','\uc218','\ubaa9','\uae08','\ud1a0'][dt.getDay()];
    titleEl.textContent = dateStr + ' (' + dowK + ')';

    var events = Object.entries(companyEvents).filter(function(e){ return e[1] && e[1].date === dateStr; });
    var leaves = Object.entries(leaveUsage).filter(function(e){ return e[1] && e[1].date === dateStr; });
    var isAdmin = window._userRole === 'admin';

    var html = '';
    if (events.length) {
      html += '<div style="margin-bottom:16px;"><div style="font-size:11px;color:var(--text-dim);margin-bottom:8px;font-weight:700;letter-spacing:1px;">\ud68c\uc0ac \uc77c\uc815</div>';
      events.forEach(function(e){
        html += '<div style="background:var(--surface2);padding:12px;border-radius:8px;margin-bottom:8px;border-left:3px solid var(--accent);">';
        html += '<div style="font-weight:700;font-size:14px;margin-bottom:4px;">'+esc(e[1].title||'')+'</div>';
        if (e[1].description) html += '<div style="font-size:12px;color:var(--text-dim);white-space:pre-wrap;line-height:1.6;">'+esc(e[1].description)+'</div>';
        if (isAdmin) {
          html += '<div style="display:flex;gap:6px;margin-top:10px;">';
          html += '<button class="btn btn-ghost btn-sm" onclick="document.getElementById(\'dateDetailModal\').classList.remove(\'open\');window._editEvent(\''+e[0]+'\')">\uc218\uc815</button>';
          html += '<button class="btn btn-sm" style="background:rgba(232,68,42,0.15);color:var(--red);border:1px solid rgba(232,68,42,0.3);" onclick="window._deleteEvent(\''+e[0]+'\')">\uc0ad\uc81c</button>';
          html += '</div>';
        }
        html += '</div>';
      });
      html += '</div>';
    }
    if (leaves.length) {
      html += '<div><div style="font-size:11px;color:var(--text-dim);margin-bottom:8px;font-weight:700;letter-spacing:1px;">\uc9c1\uc6d0 \ud734\uac00</div>';
      leaves.forEach(function(e){
        var u = e[1];
        var emp = leaveEmployees[u.empId];
        var nm = emp ? emp.name : '(\uc0ad\uc81c\ub428)';
        var typeText = esc(u.type) + (u.hours ? ' '+u.hours+'h' : '');
        html += '<div style="background:var(--surface2);padding:10px 12px;border-radius:8px;margin-bottom:6px;display:flex;justify-content:space-between;align-items:center;gap:10px;">';
        html += '<div><strong style="font-size:13px;">'+esc(nm)+'</strong>';
        if (u.reason) html += '<div style="font-size:11px;color:var(--text-dim);margin-top:2px;">'+esc(u.reason)+'</div>';
        html += '</div>';
        html += '<span style="background:'+leaveTypeBg(u.type)+';color:'+leaveTypeColor(u.type)+';padding:4px 10px;border-radius:5px;font-size:11px;font-weight:700;white-space:nowrap;">'+typeText+'</span>';
        html += '</div>';
      });
      html += '</div>';
    }
    if (!events.length && !leaves.length) {
      html = '<div style="text-align:center;padding:30px 0;color:var(--text-dim);">\ub4f1\ub85d\ub41c \uc77c\uc815\uc774 \uc5c6\uc2b5\ub2c8\ub2e4</div>';
    }
    if (isAdmin) {
      html += '<div style="margin-top:16px;text-align:right;">';
      html += '<button class="btn btn-primary btn-sm" onclick="document.getElementById(\'dateDetailModal\').classList.remove(\'open\');window._openEventModal(\''+dateStr+'\')">\uc774\ub0a0 \uc77c\uc815 \ucd94\uac00</button>';
      html += '</div>';
    }
    contentEl.innerHTML = html;
    modal.classList.add('open');
  };

  window._openLeaveEmpModal = function() {
    editingLeaveEmpId = null;
    document.getElementById('leaveEmpModalTitle').textContent = '\uc9c1\uc6d0 \ucd94\uac00';
    document.getElementById('le-name').value = '';
    document.getElementById('le-email').value = '';
    document.getElementById('le-team').value = '';
    document.getElementById('le-position').value = '\uc77c\ubc18';
    document.getElementById('le-display-team').value = '';
    document.getElementById('le-hiredate').value = '';
    document.getElementById('le-total').value = '15';
    document.getElementById('leaveEmpModal').classList.add('open');
  };
  window._editLeaveEmp = function(id) {
    var emp = leaveEmployees[id]; if (!emp) return;
    editingLeaveEmpId = id;
    document.getElementById('leaveEmpModalTitle').textContent = '\uc9c1\uc6d0 \uc218\uc815';
    document.getElementById('le-name').value = emp.name || '';
    document.getElementById('le-email').value = emp.email || '';
    var teamSel = document.getElementById('le-team');
    var savedTeam = emp.team || '';
    var preset = ['', '\uc0ac\ubb34\uc2e4', '\ud310\uae08\ubd80', '\ub3c4\uc7a5\ubd80', '\uae30\ub2a5\ubd80', '\uc0ac\uace0\uc804\ub2f4\ubd80'];
    // 기존 옵션에 없는 커스텀 값이면 임시로 옵션 추가
    Array.from(teamSel.querySelectorAll('option[data-custom]')).forEach(function(o){ o.remove(); });
    if (savedTeam && preset.indexOf(savedTeam) === -1) {
      var opt = document.createElement('option');
      opt.value = savedTeam; opt.textContent = savedTeam + ' (\uc774\uc804 \uac12)'; opt.setAttribute('data-custom','1');
      teamSel.appendChild(opt);
    }
    teamSel.value = savedTeam;
    document.getElementById('le-position').value = emp.position || '\uc77c\ubc18';
    document.getElementById('le-display-team').value = emp.displayTeam || '';
    document.getElementById('le-hiredate').value = emp.hireDate || '';
    document.getElementById('le-total').value = emp.hireDate ? calcTotalLeave(emp.hireDate) : (emp.totalLeave || 15);
    document.getElementById('leaveEmpModal').classList.add('open');
  };
  function buildLeaveAccess(employees){
    var result={};
    Object.entries(employees).forEach(function(pair){
      if(pair[1].email)result[_aeKey(pair[1].email)]=pair[0];
    });
    return result;
  }
  window._saveLeaveEmp = async function() {
    if(!window._requireRole('admin'))return;
    var name = document.getElementById('le-name').value.trim();
    var email = document.getElementById('le-email').value.trim();
    var team = document.getElementById('le-team').value.trim();
    var position = document.getElementById('le-position').value;
    var displayTeam = document.getElementById('le-display-team').value.trim();
    var hireDate = document.getElementById('le-hiredate').value;
    var total = hireDate ? calcTotalLeave(hireDate) : parseFloat(document.getElementById('le-total').value);
    if (!isFinite(total)) total = 15; // 빈 입력 → NaN이 Firebase 쓰기 거부를 유발하므로 기본값
    if (!name) { showNotif('\uc9c1\uc6d0\uba85\uc744 \uc785\ub825\ud574\uc8fc\uc138\uc694', true); return; }
    var btn = document.getElementById('leaveEmpSaveBtn');
    btn.disabled = true; btn.textContent = '\uc800\uc7a5 \uc911...';
    try {
      var data = { name: name, email: email, team: team, position: position, displayTeam: displayTeam, totalLeave: total, hireDate: hireDate, updatedAt: new Date().toISOString() };
      var id=editingLeaveEmpId||push(leaveEmpRef).key;
      if(!editingLeaveEmpId)data.createdAt=new Date().toISOString();
      var duplicate=Object.entries(leaveEmployees).some(([key,emp])=>key!==id&&email&&_aeKey(emp.email)===_aeKey(email));
      if(duplicate)throw Error('같은 이메일의 직원이 이미 있습니다.');
      var paths={};paths['leaveEmployees/'+id]={...(leaveEmployees[id]||{}),...data};
      var oldEmail=(leaveEmployees[id]||{}).email;
      if(oldEmail&&_aeKey(oldEmail)!==_aeKey(email))paths['leaveAccess/'+_aeKey(oldEmail)]=null;
      if(email)paths['leaveAccess/'+_aeKey(email)]=id;
      await update(ref(db),paths);showNotif(name+' 직원 정보를 저장했습니다.');
      document.getElementById('leaveEmpModal').classList.remove('open');
    } catch(e) { showNotif('\uc800\uc7a5 \uc2e4\ud328: ' + e.message, true); }
    btn.disabled = false; btn.textContent = '\uc800\uc7a5';
  };
  // ---- LEAVE REQUESTS (신청서 워크플로) ----
  const leaveRequestsRef = ref(db, 'leaveRequests');
  let leaveRequests = {};
  let editingRejectId = null;
  let editingRejectStage = null;

  authReadyOnValue(leaveRequestsRef, (snap) => { leaveRequests = snap.val() || {}; try { renderMyRequests(); renderApprovalQueue(); } catch(e) { console.error(e); } });

  function getMyEmpRecord() {
    if (!window._userEmail) return null;
    var myEmail = window._userEmail.toLowerCase();
    var myName = window._userName || '';
    var entries = Object.entries(leaveEmployees);
    for (var i=0; i<entries.length; i++) {
      var e = entries[i];
      if (e[1] && e[1].email && e[1].email.toLowerCase() === myEmail) return Object.assign({id:e[0]}, e[1]);
    }
    for (var i=0; i<entries.length; i++) {
      var e = entries[i];
      if (e[1] && !e[1].email && e[1].name && e[1].name === myName) return Object.assign({id:e[0]}, e[1]);
    }
    return null;
  }
  function teamHasManager(team) {
    if (!team) return false;
    var entries = Object.entries(leaveEmployees);
    for (var i=0; i<entries.length; i++) {
      if (entries[i][1] && entries[i][1].team === team && entries[i][1].position === '\ubd80\uc11c\uc7a5') return true;
    }
    return false;
  }
  function statusLabel(status) {
    switch(status) {
      case 'pending_manager': return '\ubd80\uc11c\uc7a5 \ub300\uae30';
      case 'pending_admin': return '\uad00\ub9ac\uc790 \ub300\uae30';
      case 'pending_director': return '\ub300\ud45c \ub300\uae30';
      case 'approved': return '\uc2b9\uc778';
      case 'rejected': return '\ubc18\ub824';
      case 'canceled': return '\ucde8\uc18c';
      default: return status;
    }
  }
  function reqStatusBadge(status) {
    var bg, color;
    if (status === 'approved') { bg='rgba(75,156,255,0.15)'; color='var(--blue)'; }
    else if (status === 'rejected') { bg='rgba(232,68,42,0.15)'; color='var(--red)'; }
    else if (status === 'canceled') { bg='rgba(163,163,163,0.15)'; color='var(--text-dim)'; }
    else { bg='rgba(251,146,60,0.15)'; color='#fb923c'; }
    return '<span style="background:'+bg+';color:'+color+';padding:2px 8px;border-radius:5px;font-size:11px;font-weight:700;white-space:nowrap;">'+statusLabel(status)+'</span>';
  }
  function determineInitialStatus(emp) {
    var pos = emp.position || '\uc77c\ubc18';
    var requesterIsAdmin = window._userRole === 'admin';
    if (pos === '\ub300\ud45c') return 'approved';
    if (pos === '\uc784\uc6d0') return 'pending_director';
    var startsWithManager = (pos !== '\ubd80\uc11c\uc7a5' && teamHasManager(emp.team));
    if (startsWithManager) return 'pending_manager';
    if (requesterIsAdmin) return 'pending_director';
    return 'pending_admin';
  }
  function canApproveStage(stage, currentEmp) {
    var isAdmin = window._userRole === 'admin';
    if (stage === 'pending_admin') return isAdmin;
    if (stage === 'pending_manager') {
      if (!currentEmp) return false;
      return currentEmp.position === '\ubd80\uc11c\uc7a5';
    }
    if (stage === 'pending_director') {
      if (!currentEmp) return false;
      return currentEmp.position === '\ub300\ud45c';
    }
    return false;
  }

  // \uc2dc\uc791~\uc885\ub8cc \uc0ac\uc774\uc758 \uc5f0\ucc28 \ucc28\uac10\uc77c \ubc18\ud658 (\uc8fc\ub9d0\u00b7\uacf5\ud734\uc77c \uc81c\uc678)
  function eachWeekdayInRange(start, end) {
    if (window.KgmLeave && window.KgmLeave.businessDates) return window.KgmLeave.businessDates(start, end);
    var out = [];
    if (!start || !end) return out;
    var s = new Date(start + 'T00:00:00');
    var e = new Date(end + 'T00:00:00');
    if (isNaN(s.getTime()) || isNaN(e.getTime()) || e < s) return out;
    var cur = new Date(s);
    var guard = 0;
    while (cur <= e && guard < 400) {
      var dow = cur.getDay();
      if (dow !== 0 && dow !== 6) {
        var yy = cur.getFullYear();
        var mm = String(cur.getMonth() + 1).padStart(2, '0');
        var dd = String(cur.getDate()).padStart(2, '0');
        out.push(yy + '-' + mm + '-' + dd);
      }
      cur.setDate(cur.getDate() + 1);
      guard++;
    }
    return out;
  }
  // \uc2e0\uccad\uac74(req)\uc5d0 \ud574\ub2f9\ud558\ub294 \uc0ac\uc6a9\ub0b4\uc5ed\uc744 leaveUsage\uc5d0 \uc0dd\uc131. \uc5f0\ucc28 \ub2e4\uc77c\uc774\uba74 \ud3c9\uc77c\ub9c8\ub2e4 1\uac74\uc529 \uac19\uc740 fromRequestId\ub85c \ubb36\uc74c.
  // \ubc18\ud658: \uc0dd\uc131\ub41c \uccab usage \ud0a4 (finalUsageId \uc6a9)
  function canActOnLeave(req){
    var me=getMyEmpRecord();
    if(!req||!canApproveStage(req.status,me))return false;
    if(req.status==='pending_manager'){
      var employee=leaveEmployees[req.empId];
      return !!(me&&employee&&me.team===employee.team);
    }
    return true;
  }
  function leaveUsageUpdates(req,id){
    var dates=req.type==='연차'?eachWeekdayInRange(req.date,req.endDate||req.date):eachWeekdayInRange(req.date,req.date);
    if(!dates.length)throw Error('선택한 날짜는 주말 또는 공휴일이라 연차에서 차감할 수 없습니다.');
    var updates={},first=null;
    dates.forEach(function(date){
      var key=id+'_'+date;
      if(!first)first=key;
      var row={empId:req.empId,type:req.type,date:date,reason:req.reason||'',createdAt:new Date().toISOString(),fromRequestId:id};
      if(req.hours)row.hours=req.hours;
      if(req.submittedOnBehalf)row.registeredOnBehalfBy=req.onBehalfBy;
      updates['leaveUsage/'+key]=row;
    });
    return {updates:updates,first:first};
  }
  async function commitNewApprovedRequest(data){
    var id=push(leaveRequestsRef).key,usage=leaveUsageUpdates(data,id);
    data.finalUsageId=usage.first;
    usage.updates['leaveRequests/'+id]=data;
    await update(ref(db),usage.updates);
    return id;
  }
  const leaveApprovalBusy=new Set();
  // \uc2e0\uccad \ubaa8\ub2ec \uc720\ud615 \ubcc0\uacbd: \uc2dc\uac04 \uc120\ud0dd(\uc870\ud1f4/\uc678\ucd9c)\u00b7\uc885\ub8cc\uc77c(\uc5f0\ucc28)\u00b7\ub77c\ubca8 \ud1a0\uae00
  window._onMrTypeChange = function() {
    var type = (document.getElementById('mr-type') || {}).value;
    var hoursGroup = document.getElementById('mr-hours-group');
    if (hoursGroup) hoursGroup.style.display = (type === '\uc870\ud1f4' || type === '\uc678\ucd9c') ? 'flex' : 'none';
    var endGroup = document.getElementById('mr-enddate-group');
    var isYC = (type === '\uc5f0\ucc28');
    if (endGroup) endGroup.style.display = isYC ? 'flex' : 'none';
    var dateLabel = document.getElementById('mr-date-label');
    if (dateLabel) dateLabel.textContent = isYC ? '\uc2dc\uc791\uc77c *' : '\uc0ac\uc6a9\uc77c *';
    if (!isYC) { var ed = document.getElementById('mr-end-date'); if (ed) ed.value = ''; }
  };

  window._openMyRequestModal = function() {
    var myEmp = getMyEmpRecord();
    if (!myEmp) { showNotif('\ubcf8\uc778 \uc9c1\uc6d0 \uc815\ubcf4\uac00 \ub4f1\ub85d\ub418\uc9c0 \uc54a\uc544 \uc2e0\uccad\ud560 \uc218 \uc5c6\uc2b5\ub2c8\ub2e4. \uad00\ub9ac\uc790\uc5d0\uac8c \ubb38\uc758\ud574\uc8fc\uc138\uc694.', true); return; }
    document.getElementById('mr-type').value = '\uc5f0\ucc28';
    document.getElementById('mr-date').value = window.KgmSafety.date();
    document.getElementById('mr-end-date').value = '';
    document.getElementById('mr-reason').value = '';
    document.getElementById('mr-hours').value = '1';
    document.getElementById('mr-hours-group').style.display = 'none';
    window._onMrTypeChange();
    document.getElementById('myRequestModal').classList.add('open');
  };
  window._submitLeaveRequest = async function() {
    var myEmp = getMyEmpRecord();
    if (!myEmp) { showNotif('\uc9c1\uc6d0 \uc815\ubcf4\uac00 \uc5c6\uc2b5\ub2c8\ub2e4', true); return; }
    var type = document.getElementById('mr-type').value;
    var date = document.getElementById('mr-date').value;
    var endDate = (type === '\uc5f0\ucc28') ? ((document.getElementById('mr-end-date')||{}).value || '') : '';
    var reason = document.getElementById('mr-reason').value.trim();
    var hours = (type === '\uc870\ud1f4' || type === '\uc678\ucd9c') ? parseInt(document.getElementById('mr-hours').value) : null;
    if (!date) { showNotif('\uc0ac\uc6a9\uc77c\uc744 \uc120\ud0dd\ud574\uc8fc\uc138\uc694', true); return; }
    // \uc5f0\ucc28 \uc5f0\uc18d \uc2e0\uccad: \uc885\ub8cc\uc77c \uac80\uc99d
    var rangeDays = null;
    if (type === '\uc5f0\ucc28') {
      if (endDate && endDate < date) { showNotif('\uc885\ub8cc\uc77c\uc774 \uc2dc\uc791\uc77c\ubcf4\ub2e4 \ube60\ub985\ub2c8\ub2e4', true); return; }
      try { rangeDays = eachWeekdayInRange(date, endDate || date); }
      catch(e) { showNotif(e.message, true); return; }
      if (!rangeDays.length) { showNotif('\uc120\ud0dd\ud55c \uae30\uac04\uc5d0 \ucc28\uac10\ud560 \uadfc\ubb34\uc77c\uc774 \uc5c6\uc2b5\ub2c8\ub2e4 (\uc8fc\ub9d0\u00b7\uacf5\ud734\uc77c)', true); return; }
      if (!endDate || endDate === date) rangeDays = null;
    } else {
      try { if (!eachWeekdayInRange(date,date).length) { showNotif('\uc8fc\ub9d0 \ub610\ub294 \uacf5\ud734\uc77c\uc5d0\ub294 \uc2e0\uccad\ud560 \uc218 \uc5c6\uc2b5\ub2c8\ub2e4', true); return; } }
      catch(e) { showNotif(e.message, true); return; }
    }
    var btn = document.getElementById('myReqSaveBtn');
    btn.disabled = true; btn.textContent = '\uc81c\ucd9c \uc911...';
    try {
      var initStatus = determineInitialStatus(myEmp);
      var nowStr = new Date().toISOString();
      var data = { empId: myEmp.id, type: type, date: date, reason: reason, team: myEmp.team || '', status: initStatus, createdAt: nowStr, requestedBy: window._userEmail || '' };
      if (hours) data.hours = hours;
      if (rangeDays) data.endDate = endDate;
      if (initStatus === 'approved') {
        data.approvedAt = nowStr; data.approvedBy = window._userEmail || '';
        data.directorApprovedAt = nowStr; data.directorApprovedBy = window._userEmail || '';
        await commitNewApprovedRequest(data);
        showNotif(rangeDays ? ('\uc2e0\uccad\uc774 \uc989\uc2dc \uc2b9\uc778\ub418\uc5c8\uc2b5\ub2c8\ub2e4 (\uc8fc\ub9d0\u00b7\uacf5\ud734\uc77c \uc81c\uc678 ' + rangeDays.length + '\uc77c)') : '\uc2e0\uccad\uc774 \uc989\uc2dc \uc2b9\uc778\ub418\uc5c8\uc2b5\ub2c8\ub2e4');
      } else {
        await push(leaveRequestsRef, data);
        showNotif('\uc2e0\uccad\uc774 \uc81c\ucd9c\ub418\uc5c8\uc2b5\ub2c8\ub2e4' + (rangeDays ? ' \u00b7 \uc8fc\ub9d0\u00b7\uacf5\ud734\uc77c \uc81c\uc678 ' + rangeDays.length + '\uc77c' : '') + ' (' + statusLabel(initStatus) + ')');
      }
      document.getElementById('myRequestModal').classList.remove('open');
    } catch(e) { showNotif('\uc81c\ucd9c \uc2e4\ud328: ' + e.message, true); }
    btn.disabled = false; btn.textContent = '\uc81c\ucd9c';
  };
  window._openProxyRequestModal = function() {
    if (window._userRole !== 'admin') return;
    var sel = document.getElementById('pr-emp');
    sel.innerHTML = '<option value="">-- \uc9c1\uc6d0 \uc120\ud0dd --</option>';
    Object.entries(leaveEmployees || {})
      .map(function(e){ return Object.assign({id:e[0]}, e[1]); })
      .sort(function(a,b){ return (a.name||'').localeCompare(b.name||''); })
      .forEach(function(emp){
        var label = (emp.name||'') + (emp.team ? ' ('+emp.team+')' : '') + (emp.position && emp.position !== '\uc77c\ubc18' ? ' \u00b7 '+emp.position : '');
        var opt = document.createElement('option');
        opt.value = emp.id;
        opt.textContent = label;
        sel.appendChild(opt);
      });
    document.getElementById('pr-type').value = '\uc5f0\ucc28';
    document.getElementById('pr-date').value = window.KgmSafety.date();
    document.getElementById('pr-reason').value = '';
    document.getElementById('pr-hours').value = '1';
    document.getElementById('pr-hours-group').style.display = 'none';
    document.getElementById('proxyRequestModal').classList.add('open');
  };
  window._submitProxyRequest = async function() {
    if (window._userRole !== 'admin') { showNotif('\uad00\ub9ac\uc790\ub9cc \uc0ac\uc6a9\ud560 \uc218 \uc788\uc2b5\ub2c8\ub2e4', true); return; }
    var empId = document.getElementById('pr-emp').value;
    var type = document.getElementById('pr-type').value;
    var date = document.getElementById('pr-date').value;
    var reason = document.getElementById('pr-reason').value.trim();
    var hours = (type === '\uc870\ud1f4' || type === '\uc678\ucd9c') ? parseInt(document.getElementById('pr-hours').value) : null;
    if (!empId) { showNotif('\uc9c1\uc6d0\uc744 \uc120\ud0dd\ud574\uc8fc\uc138\uc694', true); return; }
    if (!date) { showNotif('\uc0ac\uc6a9\uc77c\uc744 \uc120\ud0dd\ud574\uc8fc\uc138\uc694', true); return; }
    var emp = leaveEmployees[empId];
    if (!emp) { showNotif('\uc9c1\uc6d0 \uc815\ubcf4\ub97c \ucc3e\uc744 \uc218 \uc5c6\uc2b5\ub2c8\ub2e4', true); return; }
    var addHours = (type === '\uc5f0\ucc28') ? 8 : (type === '\uc624\uc804\ubc18\ucc28' || type === '\uc624\ud6c4\ubc18\ucc28') ? 4 : (hours || 0);
    var usedHours = getLeaveUsedHours(empId, date);
    var autoTotal = (emp.hireDate) ? calcTotalLeave(emp.hireDate, date) : (emp.totalLeave || 15);
    var totalHours = autoTotal * 8;
    if (addHours > 0 && (usedHours + addHours) > totalHours) {
      var remain = Math.max(0, totalHours - usedHours);
      if (!(await window._confirm(emp.name + ' \ub2d8\uc758 \uc794\uc5ec \uc5f0\ucc28\uac00 \ubd80\uc871\ud569\ub2c8\ub2e4 (\uc794\uc5ec: ' + formatDayHour(remain) + ').\n\uadf8\ub798\ub3c4 \ub300\uc2e0 \ub4f1\ub85d\ud558\uc2dc\uaca0\uc2b5\ub2c8\uae4c?','\ub4f1\ub85d',''))) return;
    }
    var btn = document.getElementById('proxyReqSaveBtn');
    btn.disabled = true; btn.textContent = '\ub4f1\ub85d \uc911...';
    try {
      var nowStr = new Date().toISOString();
      var adminEmail = window._userEmail || '';
      var data = {
        empId: empId, type: type, date: date, reason: reason,
        team: emp.team || '',
        status: 'approved',
        createdAt: nowStr,
        requestedBy: adminEmail,
        submittedOnBehalf: true,
        onBehalfBy: adminEmail,
        managerApprovedAt: nowStr, managerApprovedBy: adminEmail,
        adminApprovedAt: nowStr, adminApprovedBy: adminEmail,
        directorApprovedAt: nowStr, directorApprovedBy: adminEmail,
        approvedAt: nowStr, approvedBy: adminEmail
      };
      if (hours) data.hours = hours;
      await commitNewApprovedRequest(data);
      showNotif(emp.name + ' \ub2d8\uc758 ' + type + ' \uc2e0\uccad\uc744 \ub300\uc2e0 \ub4f1\ub85d\u00b7\uc2b9\uc778\ud588\uc2b5\ub2c8\ub2e4');
      document.getElementById('proxyRequestModal').classList.remove('open');
    } catch(e) { showNotif('\ub4f1\ub85d \uc2e4\ud328: ' + e.message, true); }
    btn.disabled = false; btn.textContent = '\ub4f1\ub85d';
  };
  window._cancelMyRequest = async function(id) {
    var me=getMyEmpRecord(),req=leaveRequests[id];
    if(!me||!req||req.empId!==me.id){showNotif('본인 신청만 취소할 수 있습니다.',true);return;}
    if(!await window._confirm('이 신청을 취소하시겠습니까?','신청 취소','취소'))return;
    try{
      var result=await runTransaction(ref(db,'leaveRequests/'+id),function(current){
        if(!current||current.empId!==me.id||!String(current.status).startsWith('pending_')||current._approvalLock)return;
        current.status='canceled';current.canceledAt=new Date().toISOString();current.canceledBy=window._userEmail;return current;
      },{applyLocally:false});
      if(!result.committed)throw Error('결재 중이거나 이미 처리된 신청입니다.');
      showNotif('신청이 취소되었습니다.');
    }catch(e){showNotif(e.message,true);}
  };
  window._approveRequest = async function(id) {
    if(leaveApprovalBusy.has(id))return;
    var req=leaveRequests[id];
    if(!canActOnLeave(req)){showNotif('현재 결재 순서의 승인 권한이 없습니다.',true);return;}
    leaveApprovalBusy.add(id);
    var token=window._userEmail+'_'+Date.now()+'_'+Math.random().toString(36).slice(2),locked=false;
    try{
      var lockedResult=await runTransaction(ref(db,'leaveRequests/'+id),function(current){
        if(!current||current.status!==req.status||!canActOnLeave(current))return;
        if(current._approvalLock&&current._approvalLock.until>Date.now())return;
        current._approvalLock={token:token,by:window._userEmail,until:Date.now()+120000};return current;
      },{applyLocally:false});
      if(!lockedResult.committed)throw Error('다른 결재자가 처리 중이거나 결재 상태가 바뀌었습니다.');
      locked=true;req=lockedResult.snapshot.val();
      var stage=req.status,nowStr=new Date().toISOString(),fields={_approvalLock:null},updates={};
      if(stage==='pending_manager'){fields.status='pending_admin';fields.managerApprovedAt=nowStr;fields.managerApprovedBy=window._userEmail;}
      else if(stage==='pending_admin'){fields.status='pending_director';fields.adminApprovedAt=nowStr;fields.adminApprovedBy=window._userEmail;}
      else {
        fields.status='approved';fields.directorApprovedAt=nowStr;fields.directorApprovedBy=window._userEmail;fields.approvedAt=nowStr;fields.approvedBy=window._userEmail;
        var usage=leaveUsageUpdates(req,id);updates=usage.updates;fields.finalUsageId=usage.first;
      }
      Object.keys(fields).forEach(function(k){updates['leaveRequests/'+id+'/'+k]=fields[k];});
      await update(ref(db),updates);
      locked=false;showNotif(fields.status==='approved'?'최종 승인 및 사용 내역 등록이 완료되었습니다.':'승인 완료 → '+statusLabel(fields.status));
    }catch(e){showNotif('승인 실패: '+e.message,true);}
    finally{
      if(locked){try{await runTransaction(ref(db,'leaveRequests/'+id),function(current){
        if(!current||!current._approvalLock||current._approvalLock.token!==token)return;
        delete current._approvalLock;return current;
      },{applyLocally:false});}catch(_){}}
      leaveApprovalBusy.delete(id);
    }
  };
  window._acknowledgeRequest = async function(id) {
    if (window._userRole !== 'admin') return;
    var req = leaveRequests[id]; if (!req) return;
    if (req.status !== 'approved') return;
    if (!(await window._confirm('이 신청서의 양식을 인쇄·확인하셨나요?\n확인하면 결재 대기 목록에서 제거됩니다.','확인 완료',''))) return;
    try {
      await update(ref(db, 'leaveRequests/' + id), {
        adminAcknowledged: true,
        adminAcknowledgedAt: new Date().toISOString(),
        adminAcknowledgedBy: window._userEmail || ''
      });
      showNotif('확인 완료, 목록에서 제거됩니다');
    } catch(e) { showNotif('처리 실패: ' + e.message, true); }
  };
  window._openRejectModal = function(id) {
    editingRejectId = id;
    var req = leaveRequests[id];
    editingRejectStage = req ? req.status : null;
    document.getElementById('reject-reason').value = '';
    document.getElementById('rejectModal').classList.add('open');
  };
  function findEmpNameByEmail(email) {
    if (!email) return '';
    var e = email.toLowerCase();
    var entries = Object.entries(leaveEmployees);
    for (var i=0; i<entries.length; i++) {
      var emp = entries[i][1];
      if (emp && emp.email && emp.email.toLowerCase() === e) return emp.name || '';
    }
    return email.split('@')[0];
  }
  function buildRequestFormHTML(req) {
    if (!req) return '<div style="padding:30px;text-align:center;color:#999;">신청서를 찾을 수 없습니다</div>';
    var emp = leaveEmployees[req.empId] || {};
    var name = emp.name || '';
    var team = emp.team || '';
    var position = emp.position || '';
    var type = req.type || '';
    var hours = req.hours || 0;
    var reason = req.reason || '';
    var date = req.date || '';
    var d = date ? new Date(date) : null;
    var y = d ? d.getFullYear() : '';
    var mo = d ? (d.getMonth()+1) : '';
    var da = d ? d.getDate() : '';
    // 연차 연속 사용 시 종료일(까지) 별도 표기
    var endDate = req.endDate || date;
    var ed = endDate ? new Date(endDate) : d;
    var ey = ed ? ed.getFullYear() : '';
    var emo = ed ? (ed.getMonth()+1) : '';
    var eda = ed ? ed.getDate() : '';
    var isOut = (type === '\uc678\ucd9c');
    var isEarly = (type === '\uc870\ud1f4');
    var isYC = (type === '\uc5f0\ucc28');
    var isHalf = (type === '\uc624\uc804\ubc18\ucc28' || type === '\uc624\ud6c4\ubc18\ucc28');
    var halfNote = type === '\uc624\uc804\ubc18\ucc28' ? '\uc624\uc804\ubc18\ucc28' : (type === '\uc624\ud6c4\ubc18\ucc28' ? '\uc624\ud6c4\ubc18\ucc28' : '');
    var managerName = req.managerApprovedBy ? findEmpNameByEmail(req.managerApprovedBy) : '';
    var adminName = req.adminApprovedBy ? findEmpNameByEmail(req.adminApprovedBy) : '';
    var directorName = req.directorApprovedBy ? findEmpNameByEmail(req.directorApprovedBy) : '';
    var ck = function(b){ return b ? '\u2611' : '\u2610'; };
    var cellBorder = 'border:1px solid #000;';
    var hdrCell = 'border:1px solid #000;background:#f0f0f0;text-align:center;font-weight:600;padding:6px 8px;';
    var sealHdr = 'border:1px solid #000;background:#f0f0f0;text-align:center;font-weight:600;padding:4px;font-size:12px;';
    var sealBody = 'border:1px solid #000;text-align:center;height:48px;vertical-align:middle;font-size:13px;';
    var html = ''
      + '<div class="leave-form" style="font-family:\'\ub9d1\uc740 \uace0\ub515\',\'Malgun Gothic\',sans-serif;color:#000;background:#fff;padding:24px 28px;max-width:680px;margin:0 auto;font-size:13px;">'
      + '<div style="border:2px solid #000;padding:10px;text-align:center;font-size:17px;font-weight:700;margin-bottom:0;">'
      + '(\uc678\ucd9c'+ck(isOut)+', \uc870\ud1f4'+ck(isEarly)+', \ud734\uac00\u2610, \uc5f0\ucc28'+ck(isYC)+', \ubc18\ucc28'+ck(isHalf)+') \uc2e0\uccad\uc11c'
      + '</div>'
      + '<table style="width:100%;border-collapse:collapse;margin-top:6px;">'
      + '<tr>'
      + '<td rowspan="2" style="'+hdrCell+'width:24%;">\uc218&nbsp;\uc2e0&nbsp;\ubd80&nbsp;\uc11c</td>'
      + '<td style="'+sealHdr+'width:25%;">\ubd80\uc11c\ud300\uc7a5</td>'
      + '<td style="'+sealHdr+'width:25%;">\uad00\ub9ac\ud300\uc7a5</td>'
      + '<td style="'+sealHdr+'width:26%;">\ub300\ud45c</td>'
      + '</tr>'
      + '<tr>'
      + '<td style="'+sealBody+'">'+esc(managerName)+'</td>'
      + '<td style="'+sealBody+'">'+esc(adminName)+'</td>'
      + '<td style="'+sealBody+'">'+esc(directorName)+'</td>'
      + '</tr>'
      + '</table>'
      + '<table style="width:100%;border-collapse:collapse;border-top:none;margin-top:6px;">'
      + '<tr>'
      + '<td style="'+hdrCell+'width:14%;">\uc18c&nbsp;\uc18d</td>'
      + '<td style="'+cellBorder+'width:36%;padding:8px 10px;">'+esc(team)+'</td>'
      + '<td style="'+hdrCell+'width:14%;">\uc0ac&nbsp;\ubc88</td>'
      + '<td style="'+cellBorder+'width:36%;padding:8px 10px;">&nbsp;</td>'
      + '</tr>'
      + '<tr>'
      + '<td style="'+hdrCell+'">\uc9c1&nbsp;\uc704</td>'
      + '<td style="'+cellBorder+'padding:8px 10px;">'+esc(position)+'</td>'
      + '<td style="'+hdrCell+'">\uc131&nbsp;\uba85</td>'
      + '<td style="'+cellBorder+'padding:8px 10px;">'+esc(name)+' <span style="color:#888;font-size:11px;">(\uc11c\uba85)</span></td>'
      + '</tr>'
      + '</table>'
      + '<div style="border:1px solid #000;border-top:none;padding:16px 18px;line-height:1.8;">'
      + '<div style="margin-bottom:8px;">\uc704 \uc0ac\ub78c\uc758 ( '+esc(type)+' ) \uc2e0\uccad\uc6d0\uc744 \uc81c\ucd9c\ud558\uc624\ub2c8 \ud5c8\uac00\ud558\uc5ec \uc8fc\uc2dc\uae30 \ubc14\ub78d\ub2c8\ub2e4.</div>'
      + '<div style="margin:14px 0 6px;font-weight:700;">1. \uae30 \uac04 :</div>'
      + '<div style="margin-left:18px;">'+y+'\ub144 '+mo+'\uc6d4 '+da+'\uc77c \ubd80\ud130</div>'
      + '<div style="margin-left:18px;">'+ey+'\ub144 '+emo+'\uc6d4 '+eda+'\uc77c \uae4c\uc9c0</div>'
      + (hours ? '<div style="margin-left:18px;color:#444;">( \u3000 \uc2dc \u3000 \ubd84\ubd80\ud130 \u3000 \uc2dc \u3000 \ubd84\uae4c\uc9c0 \u00a0\u00a0 '+hours+'\uc2dc\uac04 )</div>' : '')
      + (halfNote ? '<div style="margin-left:18px;color:#444;">( '+halfNote+' )</div>' : '')
      + '<div style="margin:18px 0 6px;font-weight:700;">2. \uc0ac \uc720 :</div>'
      + '<div style="margin-left:18px;min-height:60px;white-space:pre-wrap;">'+esc(reason)+'</div>'
      + '</div>'
      + '<div style="text-align:center;padding:24px 0 6px;font-size:15px;font-weight:700;">\ucf00\uc774\uc9c0\ubaa8\ube4c\ub9ac\ud2f0\uc131\uc218\uc11c\ube44\uc2a4\uc13c\ud130</div>'
      + '</div>';
    return html;
  }
  var _currentPrintReqId = null;
  window._openRequestPrintView = function(id) {
    var req = leaveRequests[id];
    if (!req) { showNotif('\uc2e0\uccad\uc11c\ub97c \ucc3e\uc744 \uc218 \uc5c6\uc2b5\ub2c8\ub2e4', true); return; }
    _currentPrintReqId = id;
    document.getElementById('requestPrintContent').innerHTML = buildRequestFormHTML(req);
    document.getElementById('requestPrintModal').classList.add('open');
  };
  window._printRequest = function() {
    if (!_currentPrintReqId) return;
    var req = leaveRequests[_currentPrintReqId];
    if (!req) return;
    var html = '<!DOCTYPE html><html><head><meta charset="UTF-8"><title>\uc5f0\uc6d4\ucc28 \uc2e0\uccad\uc11c</title>'
      + '<style>@page{size:A4;margin:18mm 16mm;}body{margin:0;padding:0;background:#fff;}@media print{body{-webkit-print-color-adjust:exact;print-color-adjust:exact;}}</style>'
      + '</head><body>' + buildRequestFormHTML(req) + '</body></html>';
    var w = window.open('', '_blank', 'width=820,height=1100');
    if (!w) { showNotif('\ud31d\uc5c5 \ucc28\ub2e8 \uc2dc \uc778\uc1c4\uac00 \uc548 \ub429\ub2c8\ub2e4', true); return; }
    w.document.write(html);
    w.document.close();
    w.focus();
    setTimeout(function(){ try { w.print(); } catch(e){} }, 300);
  };

  function getApprovedRequestsForBatchPrint() {
    return Object.entries(leaveRequests).map(function(e){return Object.assign({},e[1],{id:e[0]});})
      .filter(function(r){return r.status==='approved'&&!r.adminAcknowledged;})
      .sort(function(a,b){return new Date(a.createdAt)-new Date(b.createdAt);});
  }
  window._printApprovedRequests = function() {
    if(window._userRole!=='admin'){showNotif('관리자만 일괄 인쇄할 수 있습니다.',true);return;}
    var requests=getApprovedRequestsForBatchPrint();
    if(!requests.length){showNotif('인쇄할 승인완료 신청서가 없습니다.',true);return;}
    var forms=requests.map(function(req){return '<section class="request-sheet">'+buildRequestFormHTML(req)+'</section>';}).join('');
    var html='<!DOCTYPE html><html lang="ko"><head><meta charset="UTF-8"><title>승인완료 신청서 일괄 인쇄</title>'
      +'<style>@page{size:A4;margin:18mm 16mm;}*{box-sizing:border-box;}body{margin:0;background:#fff;color:#000;}'
      +'.request-sheet{break-after:page;page-break-after:always;overflow-wrap:anywhere;}.request-sheet:last-child{break-after:auto;page-break-after:auto;}'
      +'.leave-form{width:100%;}.leave-form table{table-layout:fixed;}'
      +'.print-tools{padding:16px;background:#eee;font:14px sans-serif;}.print-tools button{padding:8px 18px;margin-right:12px;}'
      +'@media print{.print-tools{display:none;}body{-webkit-print-color-adjust:exact;print-color-adjust:exact;}}</style></head><body>'
      +'<div class="print-tools"><button onclick="window.print()">다시 인쇄</button>승인완료 '+requests.length+'건 · 출력 확인 후 원래 화면에서 인쇄완료 확인을 눌러주세요.</div>'
      +forms+'</body></html>';
    var w=window.open('','_blank','width=820,height=1100');
    if(!w){showNotif('팝업을 허용한 뒤 일괄 인쇄를 다시 눌러주세요.',true);return;}
    w.document.write(html);w.document.close();
    var ready=w.document.fonts?w.document.fonts.ready:Promise.resolve();
    ready.then(function(){setTimeout(function(){if(w.closed)return;try{w.focus();w.print();}catch(e){showNotif('인쇄 창의 다시 인쇄 버튼을 눌러주세요.',true);}},300);});
  };

  function renderOrgChart() {
    var container = document.getElementById('orgChartContainer');
    if (!container) return;
    var allEmps = Object.entries(leaveEmployees || {}).map(function(e){ var x = Object.assign({id:e[0]}, e[1]); x._displayTeam = (x.displayTeam && x.displayTeam.trim()) || x.team || ''; return x; });
    var ceo = allEmps.find(function(e){ return e.position === '\ub300\ud45c'; });
    var executives = allEmps.filter(function(e){ return e.position === '\uc784\uc6d0'; });
    var teams = ['\uae30\ub2a5\ubd80','\ud310\uae08\ubd80','\ub3c4\uc7a5\ubd80','\uc0ac\ubb34\uc2e4'];
    var specialTeams = ['\uc0ac\uace0\uc804\ub2f4\ubd80'];
    function card(emp, role) {
      if (!emp) return '<div class="org-card empty">\ubbf8\uc9c0\uc815</div>';
      return '<div class="org-card role-'+role+'"><div class="org-card-name">'+esc(emp.name||'')+'</div>'+(emp.position?'<div class="org-card-sub">'+esc(emp.position)+'</div>':'')+'</div>';
    }
    var html = '<div class="org-section">';
    html += '<div class="org-tier-label">\ub300\ud45c</div>';
    html += card(ceo, '\ub300\ud45c');
    if (executives.length) {
      html += '<div class="org-vline"></div>';
      html += '<div class="org-tier-label">\uc784\uc6d0</div>';
      html += '<div class="org-row">';
      executives.forEach(function(e){ html += card(e, '\uc784\uc6d0'); });
      html += '</div>';
    }
    html += '<div class="org-vline"></div>';
    html += '<div class="org-tier-label">\ubd80\uc11c</div>';
    html += '<div class="org-dept-grid">';
    teams.forEach(function(team) {
      var head = allEmps.find(function(e){ return e._displayTeam === team && e.position === '\ubd80\uc11c\uc7a5'; });
      var members = allEmps.filter(function(e){ return e._displayTeam === team && e.position !== '\ubd80\uc11c\uc7a5' && e.position !== '\ub300\ud45c' && e.position !== '\uc784\uc6d0'; });
      html += '<div class="org-dept">';
      html += '<div class="org-dept-name">'+esc(team)+'</div>';
      html += '<div class="org-mini-label">\ubd80\uc11c\uc7a5</div>';
      html += card(head, '\ubd80\uc11c\uc7a5');
      if (members.length) {
        html += '<div class="org-vline" style="height:12px;"></div>';
        html += '<div class="org-mini-label">\ud300\uc6d0</div>';
        members.forEach(function(m){ html += card(m, '\uc77c\ubc18'); });
      } else {
        html += '<div style="font-size:10px;color:var(--text-dim);margin-top:6px;font-style:italic;opacity:0.6;">\ud300\uc6d0 \uc5c6\uc74c</div>';
      }
      html += '</div>';
    });
    html += '</div>';
    // 별도 부서 (사고전담부 등) — 옆으로 분리 표시
    var allDisplayTeams = {};
    allEmps.forEach(function(e){ if (e._displayTeam) allDisplayTeams[e._displayTeam] = true; });
    var specialDeptsToShow = Object.keys(allDisplayTeams).filter(function(t){ return teams.indexOf(t) === -1; });
    if (specialDeptsToShow.length) {
      html += '<div class="org-tier-label" style="margin-top:18px;">\ud2b9\uc218 \ubd80\uc11c</div>';
      html += '<div class="org-row" style="align-items:flex-start;">';
      specialDeptsToShow.forEach(function(team) {
        var head = allEmps.find(function(e){ return e._displayTeam === team && e.position === '\ubd80\uc11c\uc7a5'; });
        var members = allEmps.filter(function(e){ return e._displayTeam === team && e.position !== '\ubd80\uc11c\uc7a5' && e.position !== '\ub300\ud45c' && e.position !== '\uc784\uc6d0'; });
        html += '<div class="org-dept" style="min-width:140px;">';
        html += '<div class="org-dept-name">'+esc(team)+'</div>';
        if (head) { html += '<div class="org-mini-label">\ubd80\uc11c\uc7a5</div>' + card(head, '\ubd80\uc11c\uc7a5'); }
        if (members.length) {
          if (head) html += '<div class="org-vline" style="height:12px;"></div>';
          html += '<div class="org-mini-label">\ud300\uc6d0</div>';
          members.forEach(function(m){ html += card(m, '\uc77c\ubc18'); });
        }
        if (!head && !members.length) {
          html += '<div style="font-size:10px;color:var(--text-dim);font-style:italic;opacity:0.6;">\uc778\uc6d0 \uc5c6\uc74c</div>';
        }
        html += '</div>';
      });
      html += '</div>';
    }
    var unassigned = allEmps.filter(function(e){
      if (e.position === '\ub300\ud45c' || e.position === '\uc784\uc6d0') return false;
      if (e._displayTeam) return false;
      return true;
    });
    if (unassigned.length) {
      html += '<div class="org-tier-label" style="margin-top:18px;">\ubd80\uc11c \ubbf8\uc9c0\uc815</div>';
      html += '<div class="org-row">';
      unassigned.forEach(function(e){ html += card(e, e.position === '\ubd80\uc11c\uc7a5' ? '\ubd80\uc11c\uc7a5' : '\uc77c\ubc18'); });
      html += '</div>';
    }
    html += '</div>';
    container.innerHTML = html;
  }
  window._renderOrgChart = renderOrgChart;

  // ---- ANNUAL LEAVE NOTICES (사용촉진 통지서) ----
  const noticesRef = ref(db, 'annualLeaveNotices');
  let leaveNotices = {};
  let editingNoticeId = null;
  let viewingNoticeId = null;

  authReadyOnValue(noticesRef, (snap) => { leaveNotices = snap.val() || {}; try { renderNotices(); } catch(e) { console.error(e); } });

  function noticeStatusLabel(s) {
    if (s === 'issued') return '발행됨';
    if (s === 'draft') return '작성중';
    if (s === 'submitted') return '제출됨';
    if (s === 'approved') return '승인완료';
    return s || '-';
  }
  function noticeStatusBadge(s) {
    var bg, color;
    if (s === 'approved') { bg='rgba(75,156,255,0.15)'; color='var(--blue)'; }
    else if (s === 'submitted') { bg='rgba(139,92,246,0.15)'; color='var(--accent)'; }
    else if (s === 'draft') { bg='rgba(251,146,60,0.15)'; color='#fb923c'; }
    else { bg='rgba(163,163,163,0.15)'; color='var(--text-dim)'; }
    return '<span style="background:'+bg+';color:'+color+';padding:2px 8px;border-radius:5px;font-size:11px;font-weight:700;white-space:nowrap;">'+noticeStatusLabel(s)+'</span>';
  }

  function calcRemaining(empId) {
    var emp = leaveEmployees[empId];
    if (!emp) return 0;
    var total = emp.hireDate ? (calcTotalLeave ? calcTotalLeave(emp.hireDate) : (emp.totalLeave||15)) : (emp.totalLeave||15);
    var usedHours = (typeof getLeaveUsedHours==='function') ? getLeaveUsedHours(empId) : 0;
    return Math.max(0, total - (usedHours/8));
  }

  window._openIssueNoticeModal = function() {
    editingNoticeId = null;
    var sel = document.getElementById('ni-emp');
    sel.innerHTML = '<option value="">직원 선택</option>' + Object.entries(leaveEmployees).map(function(e){
      return '<option value="'+e[0]+'">'+esc(e[1].name||'')+(e[1].team?' ('+esc(e[1].team)+')':'')+'</option>';
    }).join('');
    ['ni-birth','ni-dept','ni-position','ni-hire','ni-total','ni-used','ni-remain','ni-accruedate'].forEach(function(id){ var el=document.getElementById(id); if(el) el.value=''; });
    document.getElementById('ni-under1y').checked = false;
    var yr = new Date().getFullYear();
    document.getElementById('ni-accrue-start').value = yr + '-01-01';
    document.getElementById('ni-accrue-end').value = yr + '-12-31';
    document.getElementById('ni-usage-start').value = yr + '-01-01';
    document.getElementById('ni-usage-end').value = yr + '-12-31';
    // 제출기한 기본값: 오늘 + 10일 (법정 사용촉진 기준). 필요 시 발행 시 직접 수정
    var dl = new Date(); dl.setDate(dl.getDate() + 10);
    document.getElementById('ni-submit-deadline').value = window.KgmSafety.date(dl);
    document.getElementById('issueNoticeModal').classList.add('open');
  };
  window._onIssueEmpSelect = function() {
    var empId = document.getElementById('ni-emp').value;
    var emp = leaveEmployees[empId];
    if (!emp) return;
    document.getElementById('ni-dept').value = emp.team || '';
    document.getElementById('ni-position').value = emp.position && emp.position !== '\uc77c\ubc18' ? emp.position : '';
    document.getElementById('ni-hire').value = emp.hireDate || '';
    document.getElementById('ni-accruedate').value = emp.hireDate || '';
    var total = emp.hireDate && typeof calcTotalLeave==='function' ? calcTotalLeave(emp.hireDate) : (emp.totalLeave||15);
    var usedHours = (typeof getLeaveUsedHours==='function') ? getLeaveUsedHours(empId) : 0;
    var usedDays = usedHours/8;
    var remainDays = Math.max(0, total - usedDays);
    document.getElementById('ni-total').value = total;
    document.getElementById('ni-used').value = usedDays;
    document.getElementById('ni-remain').value = remainDays;
    var period = getLeavePeriod(empId);
    document.getElementById('ni-under1y').checked = period.under1;
    document.getElementById('ni-accruedate').value = period.under1 ? '' : period.start;
    document.getElementById('ni-accrue-start').value = period.accrualStart || period.start;
    document.getElementById('ni-accrue-end').value = period.accrualEnd || period.end;
    document.getElementById('ni-usage-start').value = period.start;
    document.getElementById('ni-usage-end').value = period.end;
  };
  window._submitIssueNotice = async function() {
    var empId = document.getElementById('ni-emp').value;
    if (!empId) { showNotif('직원을 선택해주세요', true); return; }
    var emp = leaveEmployees[empId] || {};
    var data = {
      employee: {
        empId: empId,
        name: emp.name || '',
        birthDate: document.getElementById('ni-birth').value,
        department: document.getElementById('ni-dept').value.trim(),
        position: document.getElementById('ni-position').value.trim()
      },
      leaveInfo: {
        hireDate: document.getElementById('ni-hire').value,
        isUnder1Year: document.getElementById('ni-under1y').checked,
        accrueDate: document.getElementById('ni-accruedate').value,
        totalDays: parseFloat(document.getElementById('ni-total').value) || 0,
        usedDays: parseFloat(document.getElementById('ni-used').value) || 0,
        remainingDays: parseFloat(document.getElementById('ni-remain').value) || 0,
        accrualPeriod: { start: document.getElementById('ni-accrue-start').value, end: document.getElementById('ni-accrue-end').value },
        usagePeriod: { start: document.getElementById('ni-usage-start').value, end: document.getElementById('ni-usage-end').value }
      },
      noticeDate: new Date().toISOString(),
      submitDeadline: document.getElementById('ni-submit-deadline').value,
      plan: [],
      status: 'issued',
      createdAt: new Date().toISOString(),
      createdBy: window._userEmail || ''
    };
    if (!data.employee.department) { showNotif('부서를 입력해주세요', true); return; }
    if (!data.leaveInfo.usagePeriod.start || !data.leaveInfo.usagePeriod.end) { showNotif('사용대상기간을 입력해주세요', true); return; }
    if (!data.submitDeadline) { showNotif('사용계획서 제출기한을 입력해주세요', true); return; }
    var btn = document.getElementById('issueNoticeBtn');
    btn.disabled = true; btn.textContent = '발행 중...';
    try {
      await push(noticesRef, data);
      showNotif(data.employee.name + ' 통지서가 발행되었습니다');
      document.getElementById('issueNoticeModal').classList.remove('open');
    } catch(e) { showNotif('발행 실패: ' + e.message, true); }
    btn.disabled = false; btn.textContent = '발행';
  };

  function buildPlanRowsHTML(plan, readonly) {
    var html = '';
    for (var i=0; i<7; i++) {
      var row = (plan && plan[i]) || { startDate:'', endDate:'', days:'', note:'' };
      var ro = readonly ? 'readonly' : '';
      html += '<tr>'
        + '<td style="text-align:center;font-weight:700;">'+(i+1)+'</td>'
        + '<td><input type="date" data-pi="'+i+'" data-pf="startDate" '+ro+' value="'+esc(row.startDate||'')+'" oninput="window._onPlanChange('+i+')" style="width:100%;background:var(--surface2);border:1px solid var(--border);color:var(--text);padding:6px 8px;border-radius:6px;font-size:12px;"></td>'
        + '<td><input type="date" data-pi="'+i+'" data-pf="endDate" '+ro+' value="'+esc(row.endDate||'')+'" oninput="window._onPlanChange('+i+')" style="width:100%;background:var(--surface2);border:1px solid var(--border);color:var(--text);padding:6px 8px;border-radius:6px;font-size:12px;"></td>'
        + '<td><input type="number" step="0.5" min="0" data-pi="'+i+'" data-pf="days" '+ro+' value="'+esc(row.days||'')+'" style="width:100%;background:var(--surface2);border:1px solid var(--border);color:var(--text);padding:6px 8px;border-radius:6px;font-size:12px;text-align:center;"></td>'
        + '<td><input type="text" data-pi="'+i+'" data-pf="note" '+ro+' value="'+esc(row.note||'')+'" style="width:100%;background:var(--surface2);border:1px solid var(--border);color:var(--text);padding:6px 8px;border-radius:6px;font-size:12px;" placeholder="비고"></td>'
        + '</tr>';
    }
    return html;
  }
  window._onPlanChange = function(i) {
    var s = document.querySelector('[data-pi="'+i+'"][data-pf="startDate"]').value;
    var e = document.querySelector('[data-pi="'+i+'"][data-pf="endDate"]').value;
    if (s && e) {
      var d1 = new Date(s), d2 = new Date(e);
      var diff = Math.floor((d2-d1)/86400000) + 1;
      if (diff > 0) document.querySelector('[data-pi="'+i+'"][data-pf="days"]').value = diff;
    }
  };
  function collectPlan(readonly) {
    var plan = [];
    for (var i=0; i<7; i++) {
      var s = document.querySelector('[data-pi="'+i+'"][data-pf="startDate"]');
      if (!s) continue;
      var sv = s.value;
      var ev = document.querySelector('[data-pi="'+i+'"][data-pf="endDate"]').value;
      var dv = document.querySelector('[data-pi="'+i+'"][data-pf="days"]').value;
      var nv = document.querySelector('[data-pi="'+i+'"][data-pf="note"]').value;
      if (sv || ev || dv || nv) {
        plan.push({ startDate:sv, endDate:ev, days:parseFloat(dv)||0, note:nv });
      }
    }
    return plan;
  }

  window._openFillNoticeModal = function(id) {
    var n = leaveNotices[id]; if (!n) return;
    editingNoticeId = id;
    var info = n.employee || {}; var li = n.leaveInfo || {};
    var html = '<strong>대상자:</strong> '+esc(info.name||'')+' / '+esc(info.department||'')+' / '+esc(info.position||'')
      + '<br><strong>입사일:</strong> '+esc(li.hireDate||'-')+(li.isUnder1Year?' (1년 미만)':'')
      + '<br><strong>연차발생:</strong> '+li.totalDays+'일 / <strong>사용:</strong> '+li.usedDays+'일 / <strong>잔여:</strong> <span style="color:var(--accent);font-weight:700;">'+li.remainingDays+'일</span>'
      + '<br><strong>발생대상기간:</strong> '+esc((li.accrualPeriod||{}).start||'-')+' ~ '+esc((li.accrualPeriod||{}).end||'-')
      + '<br><strong>사용대상기간:</strong> '+esc((li.usagePeriod||{}).start||'-')+' ~ '+esc((li.usagePeriod||{}).end||'-');
    document.getElementById('fillNoticeInfo').innerHTML = html;
    var readonly = (n.status === 'submitted' || n.status === 'approved');
    document.getElementById('fill-plan-tbody').innerHTML = buildPlanRowsHTML(n.plan, readonly);
    document.getElementById('fillNoticeSaveBtn').style.display = readonly ? 'none' : '';
    document.getElementById('fillNoticeSubmitBtn').style.display = readonly ? 'none' : '';
    document.getElementById('fillNoticeModal').classList.add('open');
  };
  window._saveNoticeDraft = async function() {
    if (!editingNoticeId) return;
    var plan = collectPlan();
    try {
      await update(ref(db, 'annualLeaveNotices/' + editingNoticeId), { plan: plan, status: 'draft', updatedAt: new Date().toISOString() });
      showNotif('임시저장되었습니다');
    } catch(e) { showNotif('저장 실패: ' + e.message, true); }
  };
  window._submitNoticePlan = async function() {
    if (!editingNoticeId) return;
    var plan = collectPlan();
    if (!plan.length) { showNotif('사용계획을 1행 이상 입력해주세요', true); return; }
    if (!(await window._confirm('제출 후에는 수정할 수 없습니다.\n제출하시겠습니까?','제출',''))) return;
    try {
      await update(ref(db, 'annualLeaveNotices/' + editingNoticeId), { plan: plan, status: 'submitted', submittedAt: new Date().toISOString(), submittedBy: window._userEmail||'', updatedAt: new Date().toISOString() });
      showNotif('통지서가 제출되었습니다');
      document.getElementById('fillNoticeModal').classList.remove('open');
    } catch(e) { showNotif('제출 실패: ' + e.message, true); }
  };

  window._approveNotice = async function() {
    if (!viewingNoticeId) return;
    var n = leaveNotices[viewingNoticeId]; if (!n) return;
    if (n.status !== 'submitted') { showNotif('제출된 통지서만 승인 가능합니다', true); return; }
    if (!(await window._confirm('이 통지서를 승인하시겠습니까?','승인',''))) return;
    var nowStr = new Date().toISOString();
    try {
      await update(ref(db, 'annualLeaveNotices/' + viewingNoticeId), { status: 'approved', approval: { approved: true, timestamp: nowStr, approverEmail: window._userEmail||'', approverName: window._userName||'' }, updatedAt: nowStr });
      showNotif('승인 완료');
      document.getElementById('noticePrintModal').classList.remove('open');
    } catch(e) { showNotif('승인 실패: ' + e.message, true); }
  };

  function buildNoticeFormHTML(n) {
    if (!n) return '<div style="padding:30px;text-align:center;color:#999;">통지서를 찾을 수 없습니다</div>';
    var emp = n.employee || {};
    var li = n.leaveInfo || {};
    var ap = li.accrualPeriod || {}; var up = li.usagePeriod || {};
    var plan = n.plan || [];
    var noticeDateStr = n.noticeDate ? n.noticeDate.split('T')[0] : '';
    var deadlineStr = n.submitDeadline ? String(n.submitDeadline).split('T')[0] : '';
    function fmtKorDate(d) { if (!d) return ''; var p = String(d).split('-'); if (p.length < 3) return d; return p[0] + '년 ' + parseInt(p[1],10) + '월 ' + parseInt(p[2],10) + '일'; }
    var approval = n.approval || {};
    var border = 'border:1px solid #000;';
    var hdr = 'border:1px solid #000;background:#f0f0f0;text-align:center;font-weight:600;padding:6px 8px;font-size:12px;';
    var cell = 'border:1px solid #000;padding:7px 10px;font-size:12px;';
    function fmtRange(p) {
      if (!p.start && !p.end) return '20  년  월  일 ~ 20  년  월  일';
      return (p.start||'____-__-__') + ' ~ ' + (p.end||'____-__-__');
    }
    var planRows = '';
    for (var i=0; i<7; i++) {
      var r = plan[i] || {};
      planRows += '<tr>'
        + '<td style="'+cell+'text-align:center;width:40px;">'+(i+1)+'</td>'
        + '<td style="'+cell+'">'+esc(r.startDate||'')+(r.startDate&&r.endDate?'  ~  ':'')+esc(r.endDate||'')+'</td>'
        + '<td style="'+cell+'text-align:center;width:90px;">'+(r.days?(r.days+'일'):'')+'</td>'
        + '<td style="'+cell+'width:140px;">'+esc(r.note||'')+'</td>'
        + '</tr>';
    }
    var html = '<div style="font-family:\'Malgun Gothic\',\'맑은 고딕\',sans-serif;color:#000;background:#fff;padding:24px 28px;max-width:740px;margin:0 auto;font-size:13px;">'
      + '<div style="font-size:11px;text-align:left;margin-bottom:6px;">[별지-확인서식 제22호]</div>'
      + '<div style="text-align:center;font-size:20px;font-weight:700;padding:14px 0 18px;">연차휴가 사용일 지정 통지서</div>'
      + '<div style="font-weight:700;margin-bottom:6px;">1. 대상근로자</div>'
      + '<table style="width:100%;border-collapse:collapse;margin-bottom:14px;">'
      + '<tr><td style="'+hdr+'width:20%;">성명</td><td style="'+cell+'width:30%;">'+esc(emp.name||'')+'</td>'
      + '<td style="'+hdr+'width:20%;">생년월일</td><td style="'+cell+'width:30%;">'+esc(emp.birthDate||'')+'</td></tr>'
      + '<tr><td style="'+hdr+'">부서</td><td style="'+cell+'">'+esc(emp.department||'')+'</td>'
      + '<td style="'+hdr+'">직책/직무</td><td style="'+cell+'">'+esc(emp.position||'')+'</td></tr>'
      + '</table>'
      + '<div style="font-weight:700;margin-bottom:6px;">2. 세부 내용</div>'
      + '<div style="margin-bottom:8px;line-height:1.7;">「근로기준법」 제61조 연차휴가의 사용촉진 조항에 근거하여 「잔여 연차유급휴가 사용일」을 지정하여 통지합니다.</div>'
      + '<table style="width:100%;border-collapse:collapse;margin-bottom:14px;">'
      + '<tr><td style="'+hdr+'width:24%;">입사일</td><td style="'+cell+'width:26%;">'+esc(li.hireDate||'')+'</td>'
      + '<td style="'+hdr+'width:24%;">1년 미만</td><td style="'+cell+'width:26%;text-align:center;">'+(li.isUnder1Year?' 해당':' 해당')+'</td></tr>'
      + '<tr><td style="'+hdr+'">발생일</td><td style="'+cell+'">'+esc(li.accrueDate||'')+'</td>'
      + '<td style="'+hdr+'">연차발생일수</td><td style="'+cell+'text-align:center;font-weight:700;">'+(li.totalDays||0)+'일</td></tr>'
      + '<tr><td style="'+hdr+'">사용일</td><td style="'+cell+'">'+(li.usedDays||0)+'일</td>'
      + '<td style="'+hdr+'">잔여연차일수</td><td style="'+cell+'text-align:center;font-weight:700;color:#c00;">'+(li.remainingDays||0)+'일</td></tr>'
      + '<tr><td style="'+hdr+'">발생대상기간</td><td colspan="3" style="'+cell+'">'+fmtRange(ap)+'</td></tr>'
      + '<tr><td style="'+hdr+'">사용대상기간</td><td colspan="3" style="'+cell+'">'+fmtRange(up)+'</td></tr>'
      + '</table>'
      + '<div style="font-weight:700;margin-bottom:6px;">3. 휴가 사용계획서 제출</div>'
      + '<table style="width:100%;border-collapse:collapse;margin-bottom:14px;">'
      + '<thead><tr>'
      + '<td style="'+hdr+'width:40px;">구분</td>'
      + '<td style="'+hdr+'">사용일자 (시작일 / 종료일)</td>'
      + '<td style="'+hdr+'width:90px;">휴가사용일수</td>'
      + '<td style="'+hdr+'width:140px;">비고</td>'
      + '</tr></thead><tbody>' + planRows + '</tbody></table>'
      + (deadlineStr ? '<div style="margin:18px 0 6px;">※ 본 통지서를 받은 후 <strong>' + esc(fmtKorDate(deadlineStr)) + '</strong>까지 사용계획서를 제출해 주십시오.</div>' : '')
      + '<div style="text-align:center;margin-top:24px;font-size:14px;font-weight:700;">회사명: 케이지모빌리티성수서비스센터(주)</div>';
    html += '<div style="margin-top:26px;border-top:1px solid #000;padding-top:14px;font-size:12px;">'
      + '<div style="margin-bottom:16px;">위 「연차휴가 사용일 지정 통지서」를 통지받았음을 확인합니다.</div>'
      + '<div style="text-align:right;line-height:2.3;">'
      + '통지받은 날 : 20&nbsp;&nbsp;&nbsp;년&nbsp;&nbsp;&nbsp;월&nbsp;&nbsp;&nbsp;일<br>'
      + '대상근로자 : ' + esc(emp.name || '') + '&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;(서명 또는 인)'
      + '</div></div>';
    if (approval.approved) {
      var apDate = approval.timestamp ? approval.timestamp.replace('T',' ').slice(0,16) : '';
      html += '<div style="margin-top:20px;border:2px solid #c00;padding:14px 16px;text-align:right;font-size:12px;">'
        + '<div style="font-weight:700;color:#c00;margin-bottom:4px;">[ 결재 완료 ]</div>'
        + '<div>승인자: <strong>' + esc(approval.approverName||approval.approverEmail||'') + '</strong></div>'
        + '<div>승인일시: ' + esc(apDate) + '</div>'
        + '</div>';
    }
    html += '</div>';
    return html;
  }

  window._openNoticePrintView = function(id) {
    var n = leaveNotices[id]; if (!n) { showNotif('통지서를 찾을 수 없습니다', true); return; }
    viewingNoticeId = id;
    document.getElementById('noticePrintContent').innerHTML = buildNoticeFormHTML(n);
    var apBtn = document.getElementById('noticeApproveBtn');
    if (apBtn) apBtn.style.display = (window._userRole==='admin' && n.status==='submitted') ? '' : 'none';
    document.getElementById('noticePrintModal').classList.add('open');
  };
  window._printNotice = function() {
    if (!viewingNoticeId) return;
    var n = leaveNotices[viewingNoticeId]; if (!n) return;
    var html = '<!DOCTYPE html><html><head><meta charset="UTF-8"><title>연차휴가 사용일 지정 통지서</title>'
      + '<style>@page{size:A4;margin:18mm 16mm;}body{margin:0;padding:0;background:#fff;}@media print{body{-webkit-print-color-adjust:exact;print-color-adjust:exact;}}</style>'
      + '</head><body>' + buildNoticeFormHTML(n) + '</body></html>';
    var w = window.open('', '_blank', 'width=820,height=1100');
    if (!w) { showNotif('팝업 차단 시 인쇄 안 됩니다', true); return; }
    w.document.write(html); w.document.close(); w.focus();
    setTimeout(function(){ try { w.print(); } catch(e){} }, 300);
  };
  window._printAllNotices = function() {
    if (window._userRole !== 'admin') return;
    var filter = (document.getElementById('noticeFilterStatus') || {}).value || '';
    var list = Object.keys(leaveNotices).map(function(id){ return leaveNotices[id]; });
    if (filter) list = list.filter(function(n){ return n.status === filter; });
    if (!list.length) { showNotif('프린트할 통지서가 없습니다', true); return; }
    // 발행일(createdAt) 순 정렬
    list.sort(function(a,b){ return new Date(a.createdAt||0) - new Date(b.createdAt||0); });
    var body = list.map(function(n, i){
      var brk = (i < list.length - 1) ? 'always' : 'auto';
      return '<div style="page-break-after:' + brk + ';">' + buildNoticeFormHTML(n) + '</div>';
    }).join('');
    var html = '<!DOCTYPE html><html><head><meta charset="UTF-8"><title>연차휴가 사용일 지정 통지서 (전체 ' + list.length + '건)</title>'
      + '<style>@page{size:A4;margin:18mm 16mm;}body{margin:0;padding:0;background:#fff;}@media print{body{-webkit-print-color-adjust:exact;print-color-adjust:exact;}}</style>'
      + '</head><body>' + body + '</body></html>';
    var w = window.open('', '_blank', 'width=820,height=1100');
    if (!w) { showNotif('팝업 차단 시 인쇄 안 됩니다', true); return; }
    w.document.write(html); w.document.close(); w.focus();
    setTimeout(function(){ try { w.print(); } catch(e){} }, 500);
  };
  window._deleteNotice = async function(id) {
    if (window._userRole !== 'admin') return;
    if (!(await window._confirm('이 통지서를 삭제하시겠습니까?','삭제',''))) return;
    try { await remove(ref(db, 'annualLeaveNotices/' + id)); showNotif('삭제되었습니다'); }
    catch(e) { showNotif('삭제 실패: ' + e.message, true); }
  };

  function renderNotices() {
    var tbody = document.getElementById('notice-tbody');
    var empty = document.getElementById('notice-empty');
    if (!tbody) return;
    var isAdmin = window._userRole === 'admin';
    var myEmp = (typeof getMyEmpRecord==='function') ? getMyEmpRecord() : null;
    var all = Object.entries(leaveNotices).map(function(e){ return Object.assign({id:e[0]}, e[1]); });
    var visible = isAdmin ? all : all.filter(function(n){ return myEmp && n.employee && n.employee.empId === myEmp.id; });
    if (isAdmin) {
      var filterStatus = (document.getElementById('noticeFilterStatus')||{}).value || '';
      if (filterStatus) visible = visible.filter(function(n){ return n.status === filterStatus; });
    }
    visible.sort(function(a,b){ return new Date(b.createdAt||b.noticeDate) - new Date(a.createdAt||a.noticeDate); });
    if (!visible.length) { tbody.innerHTML=''; if (empty) empty.style.display='block'; return; }
    if (empty) empty.style.display='none';
    tbody.innerHTML = visible.map(function(n) {
      var emp = n.employee || {}; var li = n.leaveInfo || {}; var up = li.usagePeriod || {};
      var actions = '<div style="display:flex;gap:5px;flex-wrap:wrap;">';
      var isMyNotice = myEmp && emp.empId === myEmp.id;
      var canFill = isMyNotice && (n.status === 'issued' || n.status === 'draft');
      if (canFill) actions += '<button class="btn btn-primary btn-sm" onclick="window._openFillNoticeModal(\''+esc(n.id)+'\')"> 작성</button>';
      actions += '<button class="btn btn-ghost btn-sm" onclick="window._openNoticePrintView(\''+esc(n.id)+'\')"> 보기</button>';
      if (isAdmin && n.status !== 'approved') actions += '<button class="btn btn-sm" style="background:rgba(232,68,42,0.15);color:var(--red);border:1px solid rgba(232,68,42,0.3);" onclick="window._deleteNotice(\''+esc(n.id)+'\')">삭제</button>';
      actions += '</div>';
      return '<tr><td><strong>'+esc(emp.name||'-')+'</strong></td><td style="font-size:12px;">'+esc(emp.department||'-')+'</td><td style="text-align:center;font-weight:700;color:var(--accent);">'+(li.remainingDays||0)+'일</td><td style="font-size:11px;">'+esc(up.start||'-')+' ~ '+esc(up.end||'-')+'</td><td>'+noticeStatusBadge(n.status)+'</td><td style="font-size:11px;color:var(--text-dim);">'+esc((n.noticeDate||'').split('T')[0])+'</td><td>'+actions+'</td></tr>';
    }).join('');
  }
  window._renderNotices = renderNotices;

  window._confirmReject = async function() {
    if (!editingRejectId) return;
    if(!canActOnLeave(leaveRequests[editingRejectId])){showNotif('반려 권한이 없습니다.',true);return;}
    var reason = document.getElementById('reject-reason').value.trim();
    if (!reason) { showNotif('\ubc18\ub824 \uc0ac\uc720\ub97c \uc785\ub825\ud574\uc8fc\uc138\uc694', true); return; }
    var btn = document.getElementById('rejectConfirmBtn');
    btn.disabled = true; btn.textContent = '\ucc98\ub9ac \uc911...';
    try {
      var outcome=await runTransaction(ref(db,'leaveRequests/'+editingRejectId),function(current){
        if(!current||current.status!==editingRejectStage||!canActOnLeave(current)||current._approvalLock)return;
        return {...current,status:'rejected',rejectedAt:new Date().toISOString(),rejectedBy:window._userEmail,rejectedReason:reason,rejectedAtStage:editingRejectStage};
      },{applyLocally:false});
      if(!outcome.committed)throw Error('다른 결재자가 처리 중이거나 상태가 바뀌었습니다.');
      document.getElementById('rejectModal').classList.remove('open');
      showNotif('\ubc18\ub824 \ucc98\ub9ac\ub418\uc5c8\uc2b5\ub2c8\ub2e4');
    } catch(e) { showNotif('\ubc18\ub824 \uc2e4\ud328: ' + e.message, true); }
    btn.disabled = false; btn.textContent = '\ubc18\ub824';
    editingRejectId = null; editingRejectStage = null;
  };

  function renderMyRequests() {
    var tbody = document.getElementById('myreq-tbody');
    var empty = document.getElementById('myreq-empty');
    if (!tbody) return;
    var myEmp = getMyEmpRecord();
    if (!myEmp) { tbody.innerHTML = ''; if (empty) empty.style.display = 'block'; return; }
    var list = Object.entries(leaveRequests).filter(function(e){ return e[1] && e[1].empId === myEmp.id; }).map(function(e){ return Object.assign({id:e[0]}, e[1]); });
    list.sort(function(a,b){ return new Date(b.createdAt) - new Date(a.createdAt); });
    if (!list.length) { tbody.innerHTML = ''; if (empty) empty.style.display = 'block'; return; }
    if (empty) empty.style.display = 'none';
    tbody.innerHTML = list.map(function(r) {
      var typeText = r.type + (r.hours ? ' '+r.hours+'h' : '');
      var dateText = (r.endDate && r.endDate !== r.date) ? (esc(r.date)+' ~ '+esc(r.endDate)) : esc(r.date||'-');
      var canCancel = (r.status === 'pending_manager' || r.status === 'pending_admin' || r.status === 'pending_director');
      var viewBtn = '<button class="btn btn-ghost btn-sm" onclick="window._openRequestPrintView(\''+esc(r.id)+'\')">\uc591\uc2dd</button>';
      var afterBtn = canCancel
        ? '<button class="btn btn-sm" style="background:rgba(232,68,42,0.15);color:var(--red);border:1px solid rgba(232,68,42,0.3);" onclick="window._cancelMyRequest(\''+esc(r.id)+'\')">\ucde8\uc18c</button>'
        : (r.status === 'rejected' && r.rejectedReason ? '<span style="font-size:11px;color:var(--text-dim);" title="'+esc(r.rejectedReason)+'">\uc0ac\uc720: '+esc(r.rejectedReason).slice(0,20)+'</span>' : '');
      var actionCell = '<div style="display:flex;gap:5px;align-items:center;">'+viewBtn+afterBtn+'</div>';
      return '<tr><td>'+esc(typeText)+'</td><td>'+dateText+'</td><td>'+esc(r.reason||'-')+'</td><td>'+reqStatusBadge(r.status)+'</td><td style="font-size:11px;color:var(--text-dim);">'+esc((r.createdAt||'').split('T')[0])+'</td><td>'+actionCell+'</td></tr>';
    }).join('');
  }
  function renderApprovalQueue() {
    var section = document.getElementById('approval-section');
    var tbody = document.getElementById('approval-tbody');
    var empty = document.getElementById('approval-empty');
    var batchBtn=document.getElementById('printApprovedRequestsBtn');
    if(batchBtn){var count=getApprovedRequestsForBatchPrint().length;batchBtn.style.display=window._userRole==='admin'?'':'none';batchBtn.disabled=!count;batchBtn.textContent='승인완료 일괄 인쇄 ('+count+'건)';}
    if (!tbody || !section) return;
    var myEmp = getMyEmpRecord();
    var isAdmin = window._userRole === 'admin';
    var canBeApprover = isAdmin || (myEmp && (myEmp.position === '\ubd80\uc11c\uc7a5' || myEmp.position === '\ub300\ud45c'));
    if (!canBeApprover) { section.style.display = 'none'; return; }
    section.style.display = '';
    var allReq = Object.entries(leaveRequests).map(function(e){ return Object.assign({id:e[0]}, e[1]); });
    function userCanActOn(r) {
      if (!canApproveStage(r.status, myEmp)) return false;
      if (r.status === 'pending_manager') {
        var reqEmp = leaveEmployees[r.empId];
        if (!reqEmp) return false;
        if (myEmp && reqEmp.team !== myEmp.team) return false;
      }
      return true;
    }
    var visible = allReq.filter(function(r) {
      var isPending = (r.status === 'pending_manager' || r.status === 'pending_admin' || r.status === 'pending_director');
      // 관리자: 진행중 + 승인 후 미확인 모두 표시
      if (isAdmin) return isPending || (r.status === 'approved' && !r.adminAcknowledged);
      // 비관리자: 본인이 처리 가능한 진행중만
      return isPending && userCanActOn(r);
    });
    visible.sort(function(a,b){ return new Date(a.createdAt) - new Date(b.createdAt); });
    if (!visible.length) { tbody.innerHTML = ''; if (empty) empty.style.display = 'block'; return; }
    if (empty) empty.style.display = 'none';
    tbody.innerHTML = visible.map(function(r) {
      var emp = leaveEmployees[r.empId];
      var name = emp ? emp.name : '(\uc0ad\uc81c\ub428)';
      var team = emp ? (emp.team || '-') : '-';
      var typeText = r.type + (r.hours ? ' '+r.hours+'h' : '');
      var dateText = (r.endDate && r.endDate !== r.date) ? (esc(r.date)+' ~ '+esc(r.endDate)) : esc(r.date||'-');
      var viewBtn = '<button class="btn btn-ghost btn-sm" onclick="window._openRequestPrintView(\''+esc(r.id)+'\')">\uc591\uc2dd</button>';
      var actBtns;
      var rowStyle = '';
      if (r.status === 'approved') {
        // 승인 완료, 관리자 확인 대기
        actBtns = '<button class="btn btn-primary btn-sm" style="background:#22c55e;border-color:#22c55e;" onclick="window._acknowledgeRequest(\''+esc(r.id)+'\')">\u2705 \uc778\uc1c4 \uc644\ub8cc \ud655\uc778</button>';
        rowStyle = ' style="background:rgba(75,156,255,0.05);"';
      } else if (userCanActOn(r)) {
        actBtns = '<button class="btn btn-primary btn-sm" onclick="window._approveRequest(\''+esc(r.id)+'\')">\uc2b9\uc778</button><button class="btn btn-sm" style="background:rgba(232,68,42,0.15);color:var(--red);border:1px solid rgba(232,68,42,0.3);" onclick="window._openRejectModal(\''+esc(r.id)+'\')">\ubc18\ub824</button>';
      } else {
        actBtns = '<span style="font-size:11px;color:var(--text-dim);">' + (r.status==='pending_manager'?(team+' \ubd80\uc11c\uc7a5'):(r.status==='pending_admin'?'\uad00\ub9ac\uc790':'\ub300\ud45c')) + ' \ub300\uae30 \uc911</span>';
      }
      var actions = '<div style="display:flex;gap:5px;align-items:center;flex-wrap:wrap;">'+viewBtn+actBtns+'</div>';
      return '<tr'+rowStyle+'><td><strong>'+esc(name)+'</strong></td><td style="font-size:12px;">'+esc(team)+'</td><td>'+esc(typeText)+'</td><td>'+dateText+'</td><td>'+esc(r.reason||'-')+'</td><td>'+reqStatusBadge(r.status)+'</td><td>'+actions+'</td></tr>';
    }).join('');
  }
  window._renderMyRequests = renderMyRequests;
  window._renderApprovalQueue = renderApprovalQueue;

  window._deleteLeaveEmp = async function(id, name) {
    if(!window._requireRole('admin'))return;
    if (!(await window._confirm(name + ' \uc9c1\uc6d0\uc744 \uc0ad\uc81c\ud558\uc2dc\uaca0\uc2b5\ub2c8\uae4c?\n\ud574\ub2f9 \uc9c1\uc6d0\uc758 \uc5f0\ucc28 \uc0ac\uc6a9 \ub0b4\uc5ed\ub3c4 \ubaa8\ub450 \uc0ad\uc81c\ub429\ub2c8\ub2e4.','\uc0ad\uc81c',''))) return;
    try {
      var changes={};changes['leaveEmployees/'+id]=null;
      if(leaveEmployees[id]&&leaveEmployees[id].email)changes['leaveAccess/'+_aeKey(leaveEmployees[id].email)]=null;
      await update(ref(db),changes);
      var toDelete = Object.entries(leaveUsage).filter(function(e){return e[1].empId===id;});
      for (var d of toDelete) { await remove(ref(db, 'leaveUsage/' + d[0])); }
      showNotif(name + ' \uc9c1\uc6d0\uc774 \uc0ad\uc81c\ub418\uc5c8\uc2b5\ub2c8\ub2e4');
    } catch(e) { showNotif('\uc0ad\uc81c \uc2e4\ud328: ' + e.message, true); }
  };
  window._openLeaveUseModal = function() {
    document.getElementById('lu-emp').value = '';
    document.getElementById('lu-type').value = '\uc5f0\ucc28';
    document.getElementById('lu-date').value = window.KgmSafety.date();
    document.getElementById('lu-reason').value = '';
    document.getElementById('lu-hours').value = '1';
    document.getElementById('lu-hours-group').style.display = 'none';
    document.getElementById('leaveUseModal').classList.add('open');
  };
  window._saveLeaveUse = async function() {
    if(!window._requireRole('admin'))return;
    var empId = document.getElementById('lu-emp').value;
    var type = document.getElementById('lu-type').value;
    var date = document.getElementById('lu-date').value;
    var reason = document.getElementById('lu-reason').value.trim();
    var hours = (type === '\uc870\ud1f4' || type === '\uc678\ucd9c') ? parseInt(document.getElementById('lu-hours').value) || 1 : 0;
    if (!empId) { showNotif('\uc9c1\uc6d0\uc744 \uc120\ud0dd\ud574\uc8fc\uc138\uc694', true); return; }
    if (!date) { showNotif('\uc0ac\uc6a9\uc77c\uc744 \uc785\ub825\ud574\uc8fc\uc138\uc694', true); return; }
    try { if (!eachWeekdayInRange(date,date).length) { showNotif('\uc8fc\ub9d0 \ub610\ub294 \uacf5\ud734\uc77c\uc740 \uc0ac\uc6a9 \ub0b4\uc5ed\uc73c\ub85c \ub4f1\ub85d\ud560 \uc218 \uc5c6\uc2b5\ub2c8\ub2e4', true); return; } }
    catch(e) { showNotif(e.message, true); return; }
    var emp = leaveEmployees[empId];
    var usedHours = getLeaveUsedHours(empId, date);
    var autoTotal = (emp && emp.hireDate) ? calcTotalLeave(emp.hireDate, date) : (emp ? emp.totalLeave || 15 : 15);
    var totalHours = autoTotal * 8;
    var addHours = (type === '\uc5f0\ucc28') ? 8 : (type === '\uc624\uc804\ubc18\ucc28' || type === '\uc624\ud6c4\ubc18\ucc28') ? 4 : hours;
    if ((usedHours + addHours) > totalHours) {
      showNotif(emp.name + '\uc758 \uc794\uc5ec \uc5f0\ucc28\uac00 \ubd80\uc871\ud569\ub2c8\ub2e4! (\uc794\uc5ec: ' + formatDayHour(Math.max(0, totalHours - usedHours)) + ')', true); return;
    }
    var btn = document.getElementById('leaveUseSaveBtn');
    btn.disabled = true; btn.textContent = '\ub4f1\ub85d \uc911...';
    try {
      var saveData = { empId: empId, type: type, date: date, reason: reason, createdAt: new Date().toISOString() };
      if (hours > 0) saveData.hours = hours;
      await push(leaveUseRef, saveData);
      showNotif(type + '\uc774 \ub4f1\ub85d\ub418\uc5c8\uc2b5\ub2c8\ub2e4');
      document.getElementById('leaveUseModal').classList.remove('open');
    } catch(e) { showNotif('\ub4f1\ub85d \uc2e4\ud328: ' + e.message, true); }
    btn.disabled = false; btn.textContent = '\ub4f1\ub85d';
  };
  window._deleteLeaveUse = async function(id) {
    if(!window._requireRole('admin'))return;
    if (!(await window._confirm('\uc774 \uc0ac\uc6a9 \ub0b4\uc5ed\uc744 \uc0ad\uc81c\ud558\uc2dc\uaca0\uc2b5\ub2c8\uae4c?','\uc0ad\uc81c',''))) return;
    try { await remove(ref(db, 'leaveUsage/' + id)); showNotif('\uc0ad\uc81c\ub418\uc5c8\uc2b5\ub2c8\ub2e4'); }
    catch(e) { showNotif('\uc0ad\uc81c \uc2e4\ud328: ' + e.message, true); }
  };
  // \ub2e4\uc77c \uc5f0\ucc28(\uac19\uc740 \uc2e0\uccad\uac74) \uc0ac\uc6a9\ub0b4\uc5ed\uc744 \ud55c \ubc88\uc5d0 \uc0ad\uc81c
  window._deleteLeaveUseGroup = async function(idsCsv) {
    if(!window._requireRole('admin'))return;
    var ids = (idsCsv || '').split(',').filter(function(x){ return x; });
    if (!ids.length) return;
    if (!(await window._confirm('\uc774 \uae30\uac04(' + ids.length + '\uc77c)\uc758 \uc0ac\uc6a9 \ub0b4\uc5ed\uc744 \ubaa8\ub450 \uc0ad\uc81c\ud558\uc2dc\uaca0\uc2b5\ub2c8\uae4c?','\uc0ad\uc81c',''))) return;
    try {
      for (var i = 0; i < ids.length; i++) { await remove(ref(db, 'leaveUsage/' + ids[i])); }
      showNotif(ids.length + '\uac74 \uc0ad\uc81c\ub418\uc5c8\uc2b5\ub2c8\ub2e4');
    } catch(e) { showNotif('\uc0ad\uc81c \uc2e4\ud328: ' + e.message, true); }
  };
