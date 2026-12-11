// 12월 한 달만: 머리 줄 로고 옆 작은 트리 + 눈 내리기. 1월이 되면 저절로 아무것도 안 함.
(function () {
  var now = new Date();
  if (now.getMonth() !== 11) return; // 12월만
  document.documentElement.classList.add('xmas');
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return; // 움직임 줄이기면 눈 없음
  function snow() {
    if (document.querySelector('.xmas-snow')) return;
    var box = document.createElement('div');
    box.className = 'xmas-snow';
    box.setAttribute('aria-hidden', 'true');
    var n = window.innerWidth < 600 ? 22 : 40;
    for (var i = 0; i < n; i++) {
      var f = document.createElement('i');
      var size = 3 + Math.random() * 4;
      f.style.left = (Math.random() * 100).toFixed(2) + '%';
      f.style.width = f.style.height = size.toFixed(1) + 'px';
      f.style.opacity = (0.45 + Math.random() * 0.45).toFixed(2);
      f.style.animationDuration = (9 + Math.random() * 9).toFixed(1) + 's, ' + (3 + Math.random() * 3).toFixed(1) + 's';
      f.style.animationDelay = (-Math.random() * 18).toFixed(1) + 's, ' + (-Math.random() * 3).toFixed(1) + 's';
      box.appendChild(f);
    }
    document.body.appendChild(box);
  }
  if (document.body) snow(); else document.addEventListener('DOMContentLoaded', snow);
})();
