// Tự co giao diện cho vừa màn hình (điện thoại xoay ngang, cửa sổ nhỏ).
//
// Mỗi màn hình (.screen) được đo kích thước nội dung thật. Nếu nội dung cao/rộng
// hơn khung nhìn, cả màn hình được thu nhỏ bằng CSS zoom: màn hình được dàn
// trang trong một khung ảo lớn hơn (kích thước / zoom) rồi thu nhỏ đúng bằng
// khung nhìn, nên toàn bộ UI hiện đủ mà không phải cuộn.
// Màn hình trận đấu (canvas 3D) giữ nguyên, chỉ thu nhỏ các khối HUD.
(function () {
  'use strict';

  var MIN_ZOOM = 0.3;
  var GAME_ID = 'screen-game';
  var HUD_DESIGN_W = 1280;
  var HUD_DESIGN_H = 760;
  var pending = 0;

  function setViewportVars() {
    var r = document.documentElement.style;
    r.setProperty('--app-h', window.innerHeight + 'px');
    r.setProperty('--app-w', window.innerWidth + 'px');
  }

  function clearZoom(s) {
    s.style.zoom = '';
    s.style.removeProperty('--fit');
    s.classList.remove('fit-scaled');
  }

  function applyZoom(s, z) {
    s.style.setProperty('--fit', String(z));
    s.style.zoom = String(z);
    s.classList.add('fit-scaled');
  }

  // Kích thước thật của nội dung, kể cả phần tràn ra ngoài (lên trên do căn
  // giữa, hoặc phần tử con cao hơn khung cha). Bỏ qua lớp nền trang trí
  // (absolute/fixed) và không đi vào bên trong vùng có thanh cuộn riêng.
  function contentSize(s) {
    var box = s.getBoundingClientRect();
    var b = { top: box.top, bottom: box.bottom, left: box.left, right: box.right };
    walk(s, b, 0);
    return { h: b.bottom - b.top, w: b.right - b.left };
  }

  function walk(parent, b, depth) {
    var kids = parent.children;
    for (var i = 0; i < kids.length; i++) {
      var el = kids[i];
      var cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') continue;
      if (cs.position === 'fixed' || cs.position === 'absolute') continue;
      var r = el.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) continue;
      if (r.top < b.top) b.top = r.top;
      if (r.bottom > b.bottom) b.bottom = r.bottom;
      if (r.left < b.left) b.left = r.left;
      if (r.right > b.right) b.right = r.right;
      var clips = cs.overflowY !== 'visible' || cs.overflowX !== 'visible';
      if (!clips && depth < 8) walk(el, b, depth + 1);
    }
  }

  function fitScreen(s) {
    clearZoom(s);
    var H = window.innerHeight, W = window.innerWidth;
    var size = contentSize(s);
    var z = Math.min(1, H / size.h, W / size.w);
    if (z > 0.985) return;
    z = Math.max(MIN_ZOOM, z);
    applyZoom(s, z);
    // Dàn trang lại trong khung ảo có thể đổi chiều cao nội dung: tinh chỉnh thêm
    for (var i = 0; i < 3; i++) {
      var c = contentSize(s);
      var rect = s.getBoundingClientRect();
      var ratio = Math.min(1, rect.height / c.h, rect.width / c.w);
      if (ratio > 0.99) break;
      z = Math.max(MIN_ZOOM, z * ratio);
      applyZoom(s, z);
    }
  }

  function fitGameHud(s) {
    var z = Math.min(1, window.innerWidth / HUD_DESIGN_W, window.innerHeight / HUD_DESIGN_H);
    z = Math.max(0.45, z);
    var kids = s.children;
    for (var i = 0; i < kids.length; i++) {
      if (kids[i].tagName === 'CANVAS') continue;
      kids[i].style.zoom = z < 0.98 ? String(z) : '';
    }
  }

  // Hộp thoại (role="dialog"): thu nhỏ thẻ bên trong cho vừa khung nhìn
  function fitDialogs() {
    var H = window.innerHeight, W = window.innerWidth;
    var dialogs = document.querySelectorAll('[role="dialog"]');
    for (var i = 0; i < dialogs.length; i++) {
      var d = dialogs[i];
      var card = d.firstElementChild;
      if (!card) continue;
      card.style.zoom = '';
      card.style.maxHeight = '';
      if (d.classList.contains('hidden') || !d.getClientRects().length) continue;
      card.style.maxHeight = 'none';
      var r = card.getBoundingClientRect();
      var h = Math.max(r.height, card.scrollHeight);
      var z = Math.min(1, (H - 12) / h, (W - 12) / r.width);
      if (z < 0.98) card.style.zoom = String(Math.max(MIN_ZOOM, z));
      else card.style.maxHeight = '';
    }
  }

  function fitAll() {
    pending = 0;
    setViewportVars();
    var screens = document.querySelectorAll('.screen');
    for (var i = 0; i < screens.length; i++) {
      var s = screens[i];
      if (!s.classList.contains('active')) { clearZoom(s); continue; }
      if (s.id === GAME_ID) fitGameHud(s);
      else fitScreen(s);
    }
    fitDialogs();
  }

  function schedule() {
    if (pending) return;
    pending = requestAnimationFrame(fitAll);
  }

  window.addEventListener('resize', schedule);
  window.addEventListener('orientationchange', function () { setTimeout(schedule, 120); });
  if (window.visualViewport) window.visualViewport.addEventListener('resize', schedule);

  // Đổi màn hình / mở modal / nội dung đổi kích thước: đo lại
  var mo = new MutationObserver(schedule);
  function start() {
    mo.observe(document.body, { subtree: true, attributes: true, attributeFilter: ['class'], childList: true });
    if (window.ResizeObserver) {
      var ro = new ResizeObserver(schedule);
      var screens = document.querySelectorAll('.screen');
      for (var i = 0; i < screens.length; i++) {
        for (var j = 0; j < screens[i].children.length; j++) ro.observe(screens[i].children[j]);
      }
    }
    fitAll();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(schedule);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();

  window.ub2amFit = fitAll;
})();
