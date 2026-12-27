// 시즌 수상자 팝업(종합): MVP · 득점왕 · 참가왕을 카드 한 장에 함께 보여 준다. 관리자 설정 탭에서 그 시즌 MVP를 '공개'로 바꾸면 그때부터 뜨고, 가림 상태면 아무것도 안 한다.
// 수상자는 사이트 집계(season_player_stats)에서 각각 MVP 횟수 · 골 · 출전이 가장 많은 선수 — 동률이면 함께 보여 준다.
// 수상자 아래에는 2등 · 3등을 작게 적는다. 등수는 '나보다 많은 사람 수 + 1' — 공동 2등이 둘이면 3등은 없다.
// 들어올 때마다 뜨지만, '7일간 다시 보지 않기'를 누르면 그 기기에서는 7일 동안 안 뜬다(localStorage). UNTIL 날짜가 지나면 저절로 안 뜬다.
// 확인용: 주소 끝에 #mvp 를 붙이면 가림 · 기간 · 7일 숨김과 상관없이 바로 뜬다(가림 상태에서는 운영진만 주소를 알고 확인).
(function () {
  var SEASON = 2026;
  var UNTIL = '2026-12-31';   // 이 날짜까지만 띄움 — 2027-01-01부터는 안 뜸
  var HIDE_DAYS = 7;          // '다시 보지 않기'를 누르면 숨기는 기간
  var HIDE_KEY = 'whistle_awards_hide_until_' + SEASON;
  var SB_URL = 'https://sgzanwxgdcyojcoskseo.supabase.co';
  var SB_KEY = 'sb_publishable_tHW4O3rv3B0hk1p-v4s7gg_MLc2BeN4';   // script.js와 같은 공개 키(읽기 전용)

  var force = location.hash === '#mvp';
  var n = new Date(), today = new Date(n - n.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  if (!force && today > UNTIL) return;
  try { if (!force && Number(localStorage.getItem(HIDE_KEY)) > Date.now()) return; } catch (e) {}

  function get(path) {
    return fetch(SB_URL + '/rest/v1/' + path, { headers: { apikey: SB_KEY, Authorization: 'Bearer ' + SB_KEY } })
      .then(function (r) { if (!r.ok) throw new Error('Supabase ' + r.status); return r.json(); });
  }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  var STAR = '<svg viewBox="0 0 24 24" width="34" height="34"><path d="M12 2.6l2.8 5.9 6.4.8-4.7 4.4 1.2 6.4L12 17l-5.7 3.1 1.2-6.4L2.8 9.3l6.4-.8z" fill="#17533A"/></svg>';

  // 상 3개. rows = 그 시즌 선수별 { name, appearances, goals, mvp }. 1등 값이 0이면 그 상은 건너뜀
  function awards(rows) {
    var num = function (v) { return Number(v) || 0; };
    var byName = function (a, b) { return a.localeCompare(b, 'ko'); };
    // 등수별 묶음: [{ rank, value, names }] — 1~3등만, 기록이 0이면 넣지 않음
    function ranks(key) {
      var out = [];
      rows.forEach(function (r) {
        var v = num(r[key]); if (!v) return;
        var rank = 1 + rows.filter(function (o) { return num(o[key]) > v; }).length;
        if (rank > 3) return;
        var g = out.filter(function (x) { return x.rank === rank; })[0];
        if (!g) out.push(g = { rank: rank, value: v, names: [] });
        g.names.push(r.name);
      });
      out.forEach(function (g) { g.names.sort(byName); });
      return out.sort(function (a, b) { return a.rank - b.rank; });
    }
    return [
      { title: 'MVP', key: 'mvp', unit: '회' },
      { title: '득점왕', key: 'goals', unit: '골' },
      { title: '참가왕', key: 'appearances', unit: '경기' }
    ].map(function (a) {
      var r = ranks(a.key);
      return { title: a.title, unit: a.unit, winners: r.length ? r[0] : null, runners: r.slice(1) };
    }).filter(function (a) { return a.winners; });
  }

  function show(list) {
    if (document.querySelector('.mvp-pop') || !list.length) return;
    var wrap = el('div', 'mvp-pop'); wrap.setAttribute('role', 'dialog'); wrap.setAttribute('aria-modal', 'true'); wrap.setAttribute('aria-label', SEASON + ' 시즌 수상자');
    function close() { document.removeEventListener('keydown', onKey); wrap.remove(); }
    function onKey(e) { if (e.key === 'Escape') close(); }
    function button(cls, text, fn) { var b = el('button', cls, text); b.type = 'button'; b.addEventListener('click', fn); return b; }
    function join(names) { return names.length > 3 ? names.slice(0, 3).join(' · ') + ' 외 ' + (names.length - 3) + '명' : names.join(' · '); }

    var card = el('div', 'mvp-card');
    var head = el('div', 'mvp-head');
    head.appendChild(el('div', 'mvp-season', SEASON + ' SEASON'));
    head.appendChild(el('div', 'mvp-title', SEASON + ' 수상자'));
    var medal = el('div', 'mvp-medal'); medal.setAttribute('aria-hidden', 'true'); medal.innerHTML = STAR;
    head.appendChild(medal);
    card.appendChild(head);

    var body = el('div', 'mvp-body');
    list.forEach(function (a) {
      var row = el('div', 'mvp-award');
      row.appendChild(el('div', 'mvp-award-title', a.title));
      var main = el('div', 'mvp-award-main');
      var names = el('div', 'mvp-award-names' + (a.winners.names.length > 1 ? ' mvp-award-co' : ''));
      a.winners.names.slice(0, 3).forEach(function (name, k) {
        if (k) names.appendChild(document.createTextNode(' · '));
        // 이름을 누르면 선수 카드
        names.appendChild(button('mvp-name', name, function () {
          close();
          try { window.WhistleCard.open(name, document.body, whistleApp, MVP_HIDDEN_SEASONS); } catch (e) {}
        }));
      });
      if (a.winners.names.length > 3) names.appendChild(document.createTextNode(' 외 ' + (a.winners.names.length - 3) + '명'));
      main.appendChild(names);
      main.appendChild(el('div', 'mvp-count', a.winners.value + a.unit));
      row.appendChild(main);
      if (a.runners.length) {
        var ru = el('div', 'mvp-runners');
        a.runners.forEach(function (g) {
          var r = el('div', 'mvp-runner');
          r.appendChild(el('b', '', g.rank + '등'));
          r.appendChild(el('span', '', join(g.names)));
          r.appendChild(el('em', '', g.value + a.unit));
          ru.appendChild(r);
        });
        row.appendChild(ru);
      }
      body.appendChild(row);
    });
    body.appendChild(el('div', 'mvp-cheer', '축하합니다! 한 해 동안 고생 많으셨습니다.'));

    var btns = el('div', 'mvp-btns');
    btns.appendChild(button('mvp-btn mvp-btn-line', HIDE_DAYS + '일간 다시 보지 않기', function () {
      try { localStorage.setItem(HIDE_KEY, String(Date.now() + HIDE_DAYS * 86400000)); } catch (e) {}
      close();
    }));
    var ok = button('mvp-btn mvp-btn-fill', '닫기', close);
    btns.appendChild(ok);
    body.appendChild(btns);
    card.appendChild(body);
    wrap.appendChild(card);

    wrap.addEventListener('click', function (e) { if (e.target === wrap) close(); });
    document.addEventListener('keydown', onKey);
    document.body.appendChild(wrap);
    try { ok.focus({ preventScroll: true }); } catch (e) {}
  }

  function start() {
    // 카톡 공유 카드의 참석 · 불참을 눌러 들어온 방문은 응답이 먼저 — 이번에는 띄우지 않고 다음 방문 때 띄운다
    try { if (!force && whistleApp.pendingRsvp) return; } catch (e) {}
    get('mvp_hidden_seasons?select=season').then(function (rows) {
      var hidden = rows.some(function (r) { return Number(r.season) === SEASON; });
      if (hidden && !force) return null;
      return get('season_player_stats?season=eq.' + SEASON + '&select=name,appearances,goals,mvp');
    }).then(function (rows) {
      if (!rows) return;
      var list = awards(rows);
      if (!list.some(function (a) { return a.title === 'MVP'; })) return;   // MVP 기록이 하나도 없으면 띄우지 않음
      show(list);
    }).catch(function () {});   // 표를 못 읽으면 띄우지 않음(가림 여부를 모르는 채로 공개하지 않게)
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
