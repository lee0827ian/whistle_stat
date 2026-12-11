// 12월 한 달만: 머리 줄 로고 옆 작은 트리 + 눈 내리기. 1월이 되면 저절로 아무것도 안 함.
(function () {
  var now = new Date();
  if (now.getMonth() !== 11) return; // 12월만
  document.documentElement.classList.add('xmas');
  var TREE = "<svg viewBox=\"0 0 26 32\" aria-hidden=\"true\"><path class=\"star\" d=\"M13 1.5l1.3 2.7 3 .4-2.2 2 .6 2.9L13 8.1l-2.7 1.4.6-2.9-2.2-2 3-.4z\" fill=\"#F2C94C\"/><path d=\"M13 7l5 7h-2.5l5 7h-3l5.5 7H3l5.5-7h-3l5-7H8z\" fill=\"#2E9A5E\"/><rect x=\"11\" y=\"28\" width=\"4\" height=\"3.5\" rx=\".8\" fill=\"#8A5A2B\"/><circle class=\"bulb\" cx=\"11\" cy=\"15\" r=\"1.4\" fill=\"#D8392B\"/><circle class=\"bulb b2\" cx=\"15.5\" cy=\"20\" r=\"1.4\" fill=\"#F2C94C\"/><circle class=\"bulb b3\" cx=\"10\" cy=\"24.5\" r=\"1.4\" fill=\"#FFFFFF\"/><circle class=\"bulb\" cx=\"17\" cy=\"25.5\" r=\"1.4\" fill=\"#D8392B\"/></svg>";
  function corner() { if (document.querySelector('.xmas-corner')) return; var d = document.createElement('div'); d.className = 'xmas-corner xmas-tree'; d.setAttribute('aria-hidden', 'true'); d.innerHTML = TREE; document.body.appendChild(d);
    // PC: 트리 둘레에만 작은 눈(날씨와 상관없이, 12월 장식). 움직임 줄이기면 없음
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    var g = document.createElement('div'); g.className = 'xmas-corner-snow'; g.setAttribute('aria-hidden', 'true');
    for (var i = 0; i < 18; i++) { var f = document.createElement('i'); var sz = 2.5 + Math.random() * 3.5;
      f.style.left = (Math.random() * 100).toFixed(1) + '%'; f.style.width = f.style.height = sz.toFixed(1) + 'px';
      f.style.opacity = (0.55 + Math.random() * 0.4).toFixed(2);
      f.style.animationDuration = (5 + Math.random() * 5).toFixed(1) + 's, ' + (2.5 + Math.random() * 2.5).toFixed(1) + 's';
      f.style.animationDelay = (-Math.random() * 10).toFixed(1) + 's, ' + (-Math.random() * 3).toFixed(1) + 's';
      g.appendChild(f); }
    document.body.appendChild(g); }
  if (document.body) corner(); else document.addEventListener('DOMContentLoaded', corner);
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
  function start() { if (document.body) snow(); else document.addEventListener('DOMContentLoaded', snow); }
  // 눈은 서울에 지금 실제로 눈이 올 때만 (Open-Meteo 현재 날씨, 키 없음). 30분 동안 결과 저장. 확인용: 주소 끝 #snow
  if (location.hash === '#snow') return start();
  var KEY = 'whistle.snowNow';
  try { var c = JSON.parse(sessionStorage.getItem(KEY) || 'null'); if (c && Date.now() - c.t < 30 * 60 * 1000) { if (c.snow) start(); return; } } catch (e) {}
  var SNOW = [71, 73, 75, 77, 85, 86]; // 눈·눈날림·소낙눈
  fetch('https://api.open-meteo.com/v1/forecast?latitude=37.57&longitude=127.0&current=weather_code,snowfall&timezone=Asia%2FSeoul')
    .then(function (r) { return r.json(); })
    .then(function (d) {
      var cur = (d && d.current) || {};
      var on = SNOW.indexOf(cur.weather_code) >= 0 || cur.snowfall > 0;
      try { sessionStorage.setItem(KEY, JSON.stringify({ t: Date.now(), snow: on })); } catch (e) {}
      if (on) start();
    })
    .catch(function () {}); // 날씨를 못 받으면 눈 없음
})();
