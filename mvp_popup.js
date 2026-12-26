// 시즌 시상 팝업(복권처럼 긁어서 확인): 득점왕 → 출장왕 → MVP 순서로 한 장씩. 관리자 설정 탭에서 그 시즌 MVP를 '공개'로 바꾸면 그때부터 뜨고, 가림 상태면 아무것도 안 한다.
// 처음에는 이름 자리가 금색 칠로 덮여 있고, 손가락(마우스)으로 긁으면 벗겨진다. 절반을 긁으면 전부 열리고 화면 가득 꽃가루가 날린다. '바로 공개' 버튼으로도 열 수 있다.
// 수상자는 사이트 집계(season_player_stats)에서 각각 골 · 출전 · MVP 횟수가 가장 많은 선수 — 동률이면 함께 보여 준다.
// 수상자 아래에는 2등 · 3등을 작게 적는다(칠 안쪽이라 긁어야 보임). 등수는 '나보다 많은 사람 수 + 1' — 공동 2등이 둘이면 3등은 없다.
// 이미 본 사람에게도 들어올 때마다 뜬다(본 것을 기억하지 않음). UNTIL 날짜가 지나면 저절로 안 뜬다.
// 확인용: 주소 끝에 #mvp 를 붙이면 가림·기간과 상관없이 바로 뜬다(가림 상태에서는 운영진만 주소를 알고 확인).
(function () {
  var SEASON = 2026;
  var UNTIL = '2027-01-31';   // 이 날짜까지만 띄움
  var OPEN_AT = 0.5;          // 칠이 절반 벗겨지면 전부 공개
  var SB_URL = 'https://sgzanwxgdcyojcoskseo.supabase.co';
  var SB_KEY = 'sb_publishable_tHW4O3rv3B0hk1p-v4s7gg_MLc2BeN4';   // script.js와 같은 공개 키(읽기 전용)

  var force = location.hash === '#mvp';
  var n = new Date(), today = new Date(n - n.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  if (!force && today > UNTIL) return;
  var calm = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  function get(path) {
    return fetch(SB_URL + '/rest/v1/' + path, { headers: { apikey: SB_KEY, Authorization: 'Bearer ' + SB_KEY } })
      .then(function (r) { if (!r.ok) throw new Error('Supabase ' + r.status); return r.json(); });
  }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  var STAR = '<svg viewBox="0 0 24 24" width="34" height="34"><path d="M12 2.6l2.8 5.9 6.4.8-4.7 4.4 1.2 6.4L12 17l-5.7 3.1 1.2-6.4L2.8 9.3l6.4-.8z" fill="#17533A"/></svg>';

  // 상 3개. rows = 그 시즌 선수별 { name, appearances, goals, mvp }, total = 그 시즌 경기 수. 값이 0이면 그 상은 건너뜀
  function awards(rows, total) {
    function top(key) {
      var best = 0; rows.forEach(function (r) { best = Math.max(best, Number(r[key]) || 0); });
      return best > 0 ? rows.filter(function (r) { return Number(r[key]) === best; }) : [];
    }
    var num = function (v) { return Number(v) || 0; };
    // 2등 · 3등: [{ rank, value, names }] — 기록이 0이면 넣지 않음
    function runners(key) {
      var out = [];
      rows.forEach(function (r) {
        var v = num(r[key]); if (!v) return;
        var rank = 1 + rows.filter(function (o) { return num(o[key]) > v; }).length;
        if (rank !== 2 && rank !== 3) return;
        var g = out.filter(function (x) { return x.rank === rank; })[0];
        if (!g) out.push(g = { rank: rank, value: v, names: [] });
        g.names.push(r.name);
      });
      out.forEach(function (g) { g.names.sort(function (a, b) { return a.localeCompare(b, 'ko'); }); });
      return out.sort(function (a, b) { return a.rank - b.rank; });
    }
    var list = [
      { title: '득점왕', ko: true, medal: '골', ask: '올해의 득점왕은?', name: '올해의 득점왕', coat: '득점왕이', winners: top('goals'), runners: runners('goals'), unit: '골',
        pill: function (w) { return num(w.goals) + '골'; },
        sub: function (w) { var a = num(w.appearances); return '출전 ' + a + '경기' + (a ? ' · 경기당 ' + (num(w.goals) / a).toFixed(1) + '골' : ''); } },
      { title: '출장왕', ko: true, medal: '출', ask: '올해의 출장왕은?', name: '올해의 출장왕', coat: '출장왕이', winners: top('appearances'), runners: runners('appearances'), unit: '경기',
        pill: function (w) { return num(w.appearances) + '경기 출전'; },
        sub: function (w) { return total ? '시즌 ' + total + '경기 중 ' + num(w.appearances) + '경기' : ''; } },
      { title: 'MVP', ko: false, medal: null, ask: '올해의 MVP는?', name: '올해의 MVP', coat: 'MVP가', winners: top('mvp'), runners: runners('mvp'), unit: '회',
        pill: function (w) { return '경기 MVP ' + num(w.mvp) + '회'; },
        sub: function (w) { return '출전 ' + num(w.appearances) + '경기 · ' + num(w.goals) + '골'; } }
    ];
    return list.filter(function (a) { return a.winners.length; });
  }

  // 긁는 칠: 금색 바탕 + 안내 글자를 그린 캔버스. 긁은 자리는 지워져 아래 글자가 보인다.
  function coat(box, what, onOpen) {
    var cv = el('canvas', 'mvp-coat'); cv.setAttribute('aria-hidden', 'true');
    box.appendChild(cv);
    var r = box.getBoundingClientRect(), dpr = Math.min(window.devicePixelRatio || 1, 2);
    var W = Math.max(1, Math.round(r.width)), H = Math.max(1, Math.round(r.height));
    cv.width = W * dpr; cv.height = H * dpr;
    var c = cv.getContext('2d'); c.scale(dpr, dpr);
    var g = c.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, '#E9BC3A'); g.addColorStop(.35, '#F7DC7E'); g.addColorStop(.6, '#E2B02C'); g.addColorStop(1, '#F2C94C');
    c.fillStyle = g; c.fillRect(0, 0, W, H);
    c.fillStyle = 'rgba(255,255,255,.28)';
    for (var i = 0; i < 46; i++) { c.beginPath(); c.arc(Math.random() * W, Math.random() * H, 0.8 + Math.random() * 1.6, 0, 6.3); c.fill(); }
    c.fillStyle = '#17533A'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.font = "800 19px 'Pretendard','Apple SD Gothic Neo',sans-serif"; c.fillText('여기를 긁어 보세요', W / 2, H / 2 - 10);
    c.font = "600 12.5px 'Pretendard','Apple SD Gothic Neo',sans-serif"; c.fillStyle = 'rgba(23,83,58,.75)'; c.fillText('손가락으로 문지르면 ' + what + ' 나와요', W / 2, H / 2 + 14);
    c.globalCompositeOperation = 'destination-out'; c.lineCap = 'round'; c.lineJoin = 'round'; c.lineWidth = 40;

    var down = false, last = null, moves = 0, done = false;
    function pos(e) { var b = cv.getBoundingClientRect(); return { x: e.clientX - b.left, y: e.clientY - b.top }; }
    function rub(p) {
      c.beginPath();
      if (last) { c.moveTo(last.x, last.y); c.lineTo(p.x, p.y); c.stroke(); }
      else { c.arc(p.x, p.y, 20, 0, 6.3); c.fill(); }
      last = p;
      if (++moves % 6 === 0) check();
    }
    function check() {
      if (done) return;
      var d;
      try { d = c.getImageData(0, 0, cv.width, cv.height).data; } catch (e) { return; }
      var clear = 0, total = 0;
      for (var i = 3; i < d.length; i += 64) { total++; if (d[i] < 40) clear++; }   // 16픽셀마다 하나씩만 셈
      if (clear / total >= OPEN_AT) open();
    }
    function open() {
      if (done) return; done = true;
      cv.classList.add('mvp-coat-off');
      setTimeout(function () { cv.remove(); }, calm ? 0 : 420);
      onOpen();
    }
    cv.addEventListener('pointerdown', function (e) { down = true; last = null; try { cv.setPointerCapture(e.pointerId); } catch (x) {} rub(pos(e)); e.preventDefault(); });
    cv.addEventListener('pointermove', function (e) { if (down) { rub(pos(e)); e.preventDefault(); } });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (t) { cv.addEventListener(t, function () { if (down) { down = false; last = null; check(); } }); });
    return open;
  }

  // 꽃가루: ① 메달 자리에서 사방으로 터지는 한 번의 폭죽 ② 화면 위에서 계속 흩날리며 내리는 꽃가루. 누르는 데 방해되지 않게 손길은 통과
  var COLORS = ['#F2C94C', '#FFFFFF', '#D8392B', '#2E9A5E', '#FF8FB1', '#7EC8F2', '#F7DC7E'];
  function piece(i) {
    var c = el('i'), kind = i % 3;   // 네모 조각 · 동그라미 · 긴 띠
    var w = kind === 2 ? 5 : 7 + Math.random() * 4, h = kind === 0 ? 11 + Math.random() * 4 : kind === 1 ? w : 16;
    c.style.width = w.toFixed(1) + 'px'; c.style.height = h.toFixed(1) + 'px';
    c.style.borderRadius = kind === 1 ? '50%' : '2px';
    c.style.background = COLORS[Math.floor(Math.random() * COLORS.length)];
    return c;
  }
  function party(wrap, fromEl) {
    var box = el('div', 'mvp-party'); box.setAttribute('aria-hidden', 'true');
    wrap.appendChild(box);
    var small = window.innerWidth < 600, i;
    // ② 내리는 꽃가루(계속)
    for (i = 0; i < (small ? 64 : 120); i++) {
      var f = piece(i);
      f.className = 'mvp-fall';
      f.style.left = (Math.random() * 100).toFixed(1) + '%';
      f.style.setProperty('--dx', Math.round(-70 + Math.random() * 140) + 'px');
      f.style.setProperty('--rot', Math.round(360 + Math.random() * 900) * (Math.random() < .5 ? -1 : 1) + 'deg');
      f.style.animationDuration = (3.2 + Math.random() * 3.4).toFixed(2) + 's';
      f.style.animationDelay = (Math.random() * 3.5 - (i % 2 ? 2.5 : 0)).toFixed(2) + 's';   // 절반은 이미 내리는 중으로 시작
      box.appendChild(f);
    }
    // ① 폭죽(한 번)
    if (!box.animate) return;
    var b = wrap.getBoundingClientRect(), m = fromEl.getBoundingClientRect();
    var ox = m.left + m.width / 2 - b.left, oy = m.top + m.height / 2 - b.top;
    for (i = 0; i < (small ? 46 : 70); i++) {
      (function () {
        var s = piece(i); s.className = 'mvp-burst'; s.style.left = ox + 'px'; s.style.top = oy + 'px';
        var ang = Math.random() * Math.PI * 2, dist = 90 + Math.random() * (small ? 170 : 260);
        var dx = Math.cos(ang) * dist, dy = Math.sin(ang) * dist - 60, rot = Math.round(-720 + Math.random() * 1440);
        box.appendChild(s);
        var a = s.animate([
          { transform: 'translate(-50%,-50%) rotate(0deg)', opacity: 1 },
          { transform: 'translate(calc(-50% + ' + dx.toFixed(0) + 'px), calc(-50% + ' + dy.toFixed(0) + 'px)) rotate(' + rot * .6 + 'deg)', opacity: 1, offset: .45, easing: 'ease-in' },
          { transform: 'translate(calc(-50% + ' + (dx * 1.25).toFixed(0) + 'px), calc(-50% + ' + (dy + 340).toFixed(0) + 'px)) rotate(' + rot + 'deg)', opacity: 0 }
        ], { duration: 1500 + Math.random() * 900, easing: 'cubic-bezier(.15,.75,.35,1)', fill: 'forwards' });
        a.onfinish = function () { s.remove(); };
      })();
    }
  }

  function show(list) {
    if (document.querySelector('.mvp-pop') || !list.length) return;
    var wrap = el('div', 'mvp-pop'); wrap.setAttribute('role', 'dialog'); wrap.setAttribute('aria-modal', 'true'); wrap.setAttribute('aria-label', SEASON + ' 시즌 시상');
    var opened = false;
    function close() { document.removeEventListener('keydown', onKey); wrap.remove(); }
    function onKey(e) { if (e.key === 'Escape') close(); }
    function button(cls, text, fn) { var b = el('button', 'mvp-btn ' + cls, text); b.type = 'button'; b.addEventListener('click', fn); return b; }

    function step(i) {
      var a = list[i], winners = a.winners, w0 = winners[0], co = winners.length > 1, lastStep = i === list.length - 1;
      opened = false;
      wrap.textContent = '';   // 앞 장의 카드와 꽃가루를 걷어 냄
      var card = el('div', 'mvp-card');

      var head = el('div', 'mvp-head');
      head.appendChild(el('div', 'mvp-season', SEASON + ' SEASON'));
      head.appendChild(el('div', 'mvp-title' + (a.ko ? ' mvp-title-ko' : ''), a.title));
      if (list.length > 1) {
        var dots = el('div', 'mvp-dots'); dots.setAttribute('aria-label', (i + 1) + ' / ' + list.length);
        list.forEach(function (x, k) { dots.appendChild(el('i', k === i ? 'on' : '')); });
        head.appendChild(dots);
      }
      var medal = el('div', 'mvp-medal'); medal.setAttribute('aria-hidden', 'true');
      if (a.medal) medal.textContent = a.medal; else medal.innerHTML = STAR;
      head.appendChild(medal);
      card.appendChild(head);

      var body = el('div', 'mvp-body');
      var kicker = el('div', 'mvp-kicker', a.ask);
      body.appendChild(kicker);
      var secret = el('div', 'mvp-secret');
      var inner = el('div', 'mvp-secret-in'); inner.setAttribute('aria-hidden', 'true');   // 긁기 전에는 화면 읽기에서도 가림
      inner.appendChild(el('div', 'mvp-name' + (co ? ' mvp-name-co' : ''), winners.map(function (w) { return w.name; }).join(' · ')));
      inner.appendChild(el('div', 'mvp-count', a.pill(w0) + (co ? ' (동률)' : '')));
      var sub = co ? '' : a.sub(w0);
      if (sub) inner.appendChild(el('div', 'mvp-sub', sub));
      if (a.runners.length) {
        var ru = el('div', 'mvp-runners');
        a.runners.forEach(function (g) {
          var row = el('div', 'mvp-runner');
          row.appendChild(el('b', '', g.rank + '등'));
          var names = g.names.length > 3 ? g.names.slice(0, 3).join(' · ') + ' 외 ' + (g.names.length - 3) + '명' : g.names.join(' · ');
          row.appendChild(el('span', '', names));
          row.appendChild(el('em', '', g.value + a.unit));
          ru.appendChild(row);
        });
        inner.appendChild(ru);
      }
      secret.appendChild(inner);
      body.appendChild(secret);
      var cheer = el('div', 'mvp-cheer mvp-wait', '축하합니다! 한 해 동안 고생 많으셨습니다.');
      body.appendChild(cheer);

      var btns = el('div', 'mvp-btns'), openCoat = null;
      function revealed() {
        if (opened) return; opened = true;
        inner.removeAttribute('aria-hidden');
        kicker.textContent = co ? a.name.replace('올해의 ', '올해의 공동 ') : a.name;
        cheer.classList.remove('mvp-wait');
        card.classList.add('mvp-open');
        if (!calm) party(wrap, medal);
        btns.textContent = '';
        winners.slice(0, co ? 2 : 1).forEach(function (w) {
          btns.appendChild(button('mvp-btn-line', co ? w.name + ' 카드' : '선수 카드 보기', function () {
            close();
            try { window.WhistleCard.open(w.name, document.body, whistleApp, MVP_HIDDEN_SEASONS); } catch (e) {}
          }));
        });
        var next = lastStep ? button('mvp-btn-fill', '확인', close) : button('mvp-btn-fill', '다음 · ' + list[i + 1].title + ' ▸', function () { step(i + 1); });
        btns.appendChild(next);
        try { next.focus({ preventScroll: true }); } catch (e) {}
      }
      // 긁기 전: 바로 공개(긁기 어려운 사람·키보드용) / 닫기
      btns.appendChild(button('mvp-btn-line', '닫기', close));
      btns.appendChild(button('mvp-btn-fill', '바로 공개', function () { if (openCoat) openCoat(); else revealed(); }));
      body.appendChild(btns);
      card.appendChild(body);
      wrap.appendChild(card);
      try { openCoat = coat(secret, a.coat, revealed); } catch (e) { revealed(); }   // 칠을 못 그리면 그냥 공개
    }

    // 바깥을 눌러 닫기는 공개한 뒤에만(긁다가 손이 밖으로 나가 닫히지 않게)
    wrap.addEventListener('click', function (e) { if (e.target === wrap && opened) close(); });
    document.addEventListener('keydown', onKey);
    document.body.appendChild(wrap);
    step(0);
  }

  function start() {
    // 카톡 공유 카드의 참석 · 불참을 눌러 들어온 방문은 응답이 먼저 — 이번에는 띄우지 않고 다음 방문 때 띄운다
    try { if (!force && whistleApp.pendingRsvp) return; } catch (e) {}
    get('mvp_hidden_seasons?select=season').then(function (rows) {
      var hidden = rows.some(function (r) { return Number(r.season) === SEASON; });
      if (hidden && !force) return null;
      return Promise.all([
        get('season_player_stats?season=eq.' + SEASON + '&select=name,appearances,goals,mvp'),
        get('matches?season=eq.' + SEASON + '&select=id').catch(function () { return []; })   // 경기 수(출장왕 설명용) — 못 읽어도 진행
      ]);
    }).then(function (res) {
      if (!res) return;
      var list = awards(res[0] || [], (res[1] || []).length);
      if (!list.some(function (a) { return a.title === 'MVP'; })) return;   // MVP 기록이 하나도 없으면 띄우지 않음
      // 안내 글자를 그리기 전에 글꼴이 준비되기를 잠깐 기다림(못 기다려도 그대로 진행)
      var go = function () { show(list); };
      if (document.fonts && document.fonts.ready) Promise.race([document.fonts.ready, new Promise(function (r) { setTimeout(r, 800); })]).then(go, go); else go();
    }).catch(function () {});   // 표를 못 읽으면 띄우지 않음(가림 여부를 모르는 채로 공개하지 않게)
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
