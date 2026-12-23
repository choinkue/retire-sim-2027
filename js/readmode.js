/* 보기 모드(기본 / 크게 / 아주 크게·고대비). calculator-hub와 같은 라벨을 씁니다.
 * <head>에서 먼저 실행해 화면이 깜빡이지 않게 합니다. */
(function () {
  if (!(window.SIM_CONFIG && window.SIM_CONFIG.features && window.SIM_CONFIG.features.readMode)) return;
  var KEY = 'retire-sim:v1:read-mode';
  var MODES = [['base', '기본'], ['large', '크게 보기'], ['xl', '아주 크게·고대비']];
  var root = document.documentElement, current = 'base';

  try {
    var v = localStorage.getItem(KEY);
    if (MODES.some(function (m) { return m[0] === v; })) current = v;
  } catch (e) { /* 저장 불가 환경 */ }
  root.setAttribute('data-read', current);

  document.addEventListener('DOMContentLoaded', function () {
    var box = document.getElementById('readmode');
    if (!box) return;
    MODES.forEach(function (m) {
      var b = document.createElement('button');
      b.type = 'button';
      b.textContent = m[1];
      b.setAttribute('data-read-set', m[0]);
      b.setAttribute('aria-pressed', String(m[0] === current));
      b.addEventListener('click', function () {
        current = m[0];
        root.setAttribute('data-read', current);
        Array.prototype.forEach.call(box.children, function (c) { c.setAttribute('aria-pressed', String(c === b)); });
        try { localStorage.setItem(KEY, current); } catch (e) { /* 이 화면에만 적용 */ }
        window.dispatchEvent(new Event('resize')); // 차트를 새 글자 크기에 맞춰 다시 그립니다
      });
      box.appendChild(b);
    });
    box.hidden = false;
  });
})();
