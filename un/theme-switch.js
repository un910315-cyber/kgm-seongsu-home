/* KGM 화면 테마 스위치: 라이트(기본) / 다크. 선택은 이 기기 localStorage('kgmTheme')에만 저장. 표시 전용 — 업무 로직·데이터 무관 */
(function () {
  var KEY = 'kgmTheme';
  function saved() { try { var v = localStorage.getItem(KEY); return v === 'dark' ? 'dark' : 'light'; } catch (e) { return 'light'; } }
  function apply(t) {
    var b = document.body;
    b.classList.add('ui-next');
    b.classList.toggle('ui-dark', t === 'dark');
    var s = document.getElementById('themeSwitch');
    if (s) { s.setAttribute('aria-checked', t === 'dark' ? 'true' : 'false'); s.setAttribute('aria-label', t === 'dark' ? '다크 화면 (누르면 라이트)' : '라이트 화면 (누르면 다크)'); }
    var m = document.querySelector('meta[name="theme-color"]'); if (m) m.setAttribute('content', t === 'dark' ? '#10151e' : '#eef0fb');
  }
  function build() {
    if (document.getElementById('themeSwitch')) return;
    var b = document.createElement('button');
    b.id = 'themeSwitch'; b.type = 'button'; b.className = 'theme-switch'; b.setAttribute('role', 'switch');
    b.innerHTML = '<i class="ts-thumb"></i>'
      + '<span class="ts-opt ts-light"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg><span>라이트</span></span>'
      + '<span class="ts-opt ts-dark"><svg viewBox="0 0 24 24"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg><span>다크</span></span>';
    b.addEventListener('click', function () {
      var next = document.body.classList.contains('ui-dark') ? 'light' : 'dark';
      try { localStorage.setItem(KEY, next); } catch (e) {}
      apply(next);
    });
    document.body.appendChild(b);
  }
  function init() { build(); apply(saved()); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
