// WHISTLE FC STAT — script.js
// Claude Design "Whistle STAT.dc.html"의 로직(WhistleApp)을 그대로 옮기고,
// 디자인 컴포넌트 템플릿({{ }} / <sc-for> / <sc-if> / on*)을 해석하는 소형 렌더러를 붙였다.
// 상태가 바뀌면 renderVals() → 템플릿 전체를 다시 그린다(#app).

// ── 템플릿 렌더러 ──
const SVG_NS = 'http://www.w3.org/2000/svg';
const HOLE = /\{\{\s*([\w$.]+)\s*\}\}/g;
const WHOLE = /^\s*\{\{\s*([\w$.]+)\s*\}\}\s*$/;

function lookup(scope, path) {
  if (path === 'true') return true;
  if (path === 'false') return false;
  if (path === 'null') return null;
  let cur = scope;
  for (const key of path.split('.')) {
    if (cur == null) return undefined;
    cur = cur[key];
  }
  return cur;
}

function interpolate(str, scope) {
  return str.replace(HOLE, (_, path) => {
    const v = lookup(scope, path);
    return v == null ? '' : String(v);
  });
}

function pathOf(attr) {
  return (attr || '').replace(/[{}\s]/g, '');
}

function renderNodes(parent, nodes, scope) {
  for (const node of nodes) {
    if (node.nodeType === Node.TEXT_NODE) {
      parent.appendChild(document.createTextNode(node.nodeValue.includes('{{') ? interpolate(node.nodeValue, scope) : node.nodeValue));
      continue;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) continue;
    const tag = node.tagName.toLowerCase();

    if (tag === 'sc-for') {
      const list = lookup(scope, pathOf(node.getAttribute('list'))) || [];
      const as = node.getAttribute('as') || 'item';
      list.forEach((item, index) => {
        const inner = Object.create(scope);
        inner[as] = item;
        inner.$index = index;
        renderNodes(parent, node.childNodes, inner);
      });
      continue;
    }
    if (tag === 'sc-if') {
      if (lookup(scope, pathOf(node.getAttribute('value')))) renderNodes(parent, node.childNodes, scope);
      continue;
    }

    const inSvg = tag === 'svg' || parent.namespaceURI === SVG_NS;
    const el = inSvg ? document.createElementNS(SVG_NS, node.tagName) : document.createElement(tag);
    let pendingValue;
    for (const { name, value } of Array.from(node.attributes)) {
      if (name.startsWith('hint-')) continue;
      const whole = WHOLE.exec(value);
      if (name.startsWith('on') && whole) {
        const fn = lookup(scope, whole[1]);
        if (typeof fn === 'function') el.addEventListener(name.slice(2), fn);
        continue;
      }
      if (name === 'value' && whole) { pendingValue = lookup(scope, whole[1]); continue; }
      el.setAttribute(name, value.includes('{{') ? interpolate(value, scope) : value);
    }
    renderNodes(el, node.childNodes, scope);
    if (pendingValue !== undefined) el.value = pendingValue;
    parent.appendChild(el);
  }
}

const KAKAO_MAP_API_KEY = '47eed652b004605d8a8e3e39df268f24'; // JS 키(도메인 제한: fcwhistle.vercel.app · github.io 등록)
const escapeHtml = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const MIN_PLAYERS = 11;  // 경기 성립 최소 인원
// 시상식 전까지 홈에서 시즌 MVP(배너의 시즌 MVP 줄 · 최다 MVP 카드)를 가릴 시즌. 공개하면 목록에서 뺀다.
// 가릴 때는 실제 이름·횟수 대신 자리 표시 글자를 흐리게 그려서, 홈 화면에는 실제 값이 들어가지 않는다.
// 운영진 관리 화면(설정 탭)에서 켜고 끈다(mvp_hidden_seasons 표). 표를 못 읽으면 아래 기본값을 쓴다.
let MVP_HIDDEN_SEASONS = [2026];
// ── 내비 연결(휴대폰) ──
// T맵·네이버지도는 앱 주소로 연다. 안드로이드는 intent 주소라 앱이 없으면 스토어로 간다.
// 아이폰은 앱 주소를 연 뒤 1.5초가 지나도 화면이 그대로면 앱이 없는 것으로 보고 스토어로 보낸다.
// 카카오내비는 카카오 JS SDK로 실행한다(앱이 없으면 설치 화면). 안드로이드·아이폰이 아니면 버튼을 주지 않는다.
function navLinks(name, lat, lng) {
  const android = /Android/i.test(navigator.userAgent), ios = /iPhone|iPad|iPod/i.test(navigator.userAgent);
  if (!android && !ios) return [];
  const n = encodeURIComponent(name);
  const storeLater = store => () => { setTimeout(() => { if (!document.hidden) location.href = store; }, 1500); };
  const tmap = `route?goalname=${n}&goalx=${lng}&goaly=${lat}`;
  const nmap = `route/car?dlat=${lat}&dlng=${lng}&dname=${n}&appname=${encodeURIComponent(location.host)}`;
  return [
    android
      ? { label: 'T맵', href: `intent://${tmap}#Intent;scheme=tmap;package=com.skt.tmap.ku;end` }
      : { label: 'T맵', href: `tmap://${tmap}`, onClick: storeLater('https://apps.apple.com/kr/app/id431589174') },
    { label: '카카오내비', href: '#', onClick: e => { e.preventDefault(); startKakaoNavi(name, lat, lng); } },
    android
      ? { label: '네이버지도', href: `intent://${nmap}#Intent;scheme=nmap;action=android.intent.action.VIEW;category=android.intent.category.BROWSABLE;package=com.nhn.android.nmap;end` }
      : { label: '네이버지도', href: `nmap://${nmap}`, onClick: storeLater('http://itunes.apple.com/app/id311867728?mt=8') }
  ];
}

// 카카오 JS SDK(지도 SDK와 별개, window.Kakao). 구장 좌표를 구하면 미리 불러 두어 버튼을 누르는 즉시 실행되게 한다.
let kakaoSdkReady = null;
function loadKakaoSdk() {
  if (kakaoSdkReady) return kakaoSdkReady;
  kakaoSdkReady = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://t1.kakaocdn.net/kakao_js_sdk/2.8.3/kakao.min.js';
    s.integrity = 'sha384-oroumrnFVE0xtgqyDZJARgERibXg2C28380uaUZz2kHDS5CR7tu20eGiOU6GkTpy';
    s.crossOrigin = 'anonymous';
    s.onload = () => { if (!window.Kakao.isInitialized()) window.Kakao.init(KAKAO_MAP_API_KEY); resolve(); };
    s.onerror = () => { kakaoSdkReady = null; reject(new Error('kakao js sdk load failed')); };
    document.head.appendChild(s);
  });
  return kakaoSdkReady;
}
function startKakaoNavi(name, lat, lng) {
  const go = () => window.Kakao.Navi.start({ name, x: lng, y: lat, coordType: 'wgs84' });
  if (window.Kakao && window.Kakao.Navi && window.Kakao.isInitialized()) go();
  else loadKakaoSdk().then(go).catch(() => {});
}

const MVP_HIDE_TOP = 5;   // 가림 시즌에 선수 탭에서 MVP 횟수를 가릴 상위 인원
const MVP_BLUR = 'display:inline-block; filter:blur(6px); user-select:none; pointer-events:none;';
const MAX_GUESTS = 10;   // 한 사람이 올릴 수 있는 용병 수 상한(DB 제약과 같은 값)
// 기기 시간대 기준 오늘 날짜(YYYY-MM-DD). toISOString()은 UTC라 한국 오전 9시 전에는 어제가 된다.
const localDate = () => { const n = new Date(); return new Date(n - n.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };

// 따로 설명이 필요한 경기(날짜 → 사유): 경기 카드 상대명 옆에 (사유 앞부분) 표시 — 예: 유토피아 FC(몰수승), 경기 목록 아래에 날짜·사유. 기록 확인 중이면 확정 후 여기서 지운다.
const MATCH_FLAGS = {
  '2026-03-22': '몰수승 — 실제 경기 5:6, 상대팀 중도 이탈',
};

// Chronicle 탭 역대 주장. 1~7대는 확정 기록(고정값), 현 주장은 since 시즌부터의 경기 기록을 합산해 자동으로 계산한다.
const CAPTAINS = [
  { no: 1, name: '윤호진', term: '2000.7 ~ 2001.7', w: 21, d: 3, l: 11 },
  { no: 2, name: '김기호', term: '2001.7 ~ 2001.12', w: 7, d: 3, l: 7 },
  { no: 3, name: '윤정광', term: '2002.1 ~ 2002.12', w: 17, d: 1, l: 19 },
  { no: 4, name: '강명국', term: '2003.1 ~ 2004.4', w: 37, d: 2, l: 19 },
  { no: 5, name: '김영주', term: '2004.5 ~ 2007.4', w: 58, d: 16, l: 53 },
  { no: 6, name: '김경배', term: '2007.5 ~ 2014.7', w: 297, d: 52, l: 80 },
  { no: 7, name: '반기훈', term: '2014.7 ~ 2024.1', w: 299, d: 33, l: 98 },
  { no: 8, name: '박지성', term: '2024.1 ~ 현재', since: 2024 },
];

// ── 앱 로직 (디자인 원본 그대로) ──
class WhistleApp {
  props = { koreanTabs: false, recentCount: 3 };

  // 첫 화면 시즌: 경기 기록이 있는 가장 최근 시즌. 지난번에 확인한 값을 먼저 쓰고(화면 깜빡임 방지), 열 때마다 다시 확인한다(componentDidMount)
  state = { tab: 'home', season: (() => { try { const y = localStorage.getItem('whistle_latest_season'); return /^20\d\d$/.test(y) && Number(y) >= 2026 ? y : '2026'; } catch (e) { return '2026'; } })(), matchSort: 'desc', playerFilter: 'all', regionalSort: 'winrate', teamSort: 'season', openMatch: null,
            me: (() => { try { return Number(localStorage.getItem('whistle_me')) || null; } catch (e) { return null; } })(), pickerOpen: false,
            isMobile: window.innerWidth < 640, mapOpen: false, listOpen: null, voteOpen: false, flash: '' };

  // 카톡 공유 카드의 참석 · 불참을 눌러 들어온 경우(?s=일정 id&r=응답). 명단과 응답을 읽은 뒤 한 번만 반영하고,
  // 새로고침해도 다시 반영되지 않도록 주소에서는 바로 지운다.
  pendingRsvp = (() => {
    const qs = new URLSearchParams(location.search);
    const p = qs.get('s') && ['attend', 'absent'].includes(qs.get('r')) ? { id: qs.get('s'), status: qs.get('r') } : null;
    if (qs.has('s') || qs.has('r')) history.replaceState(null, '', location.pathname);
    return p;
  })();

  async supa(path, opt) {
    const URL = 'https://sgzanwxgdcyojcoskseo.supabase.co';
    const KEY = 'sb_publishable_tHW4O3rv3B0hk1p-v4s7gg_MLc2BeN4';
    const headers = { apikey: KEY, Authorization: 'Bearer ' + KEY };
    const res = await fetch(URL + '/rest/v1/' + path, opt
      ? { method: opt.method, headers: { ...headers, 'Content-Type': 'application/json', Prefer: opt.prefer || 'return=minimal' }, body: opt.body && JSON.stringify(opt.body) }
      : { headers });
    if (!res.ok) throw new Error('Supabase ' + res.status);
    return opt ? null : res.json();
  }

  async supaAll(path, pageSize = 1000) {
    const rows = [];
    const sep = path.includes('?') ? '&' : '?';
    for (let offset = 0; ; offset += pageSize) {
      const batch = await this.supa(`${path}${sep}limit=${pageSize}&offset=${offset}`);
      rows.push(...batch);
      if (batch.length < pageSize) return rows;
    }
  }

  db(year) {
    this._db = this._db || {};
    if (this._db[year]) return this._db[year];
    this._db[year] = { matches: [], players: [], total: 0, loading: true };
    this.loadSeason(year);
    return this._db[year];
  }

  async loadSeason(y) {
    try {
      const s2026 = y >= 2026;
      const [matchesRaw, playersRaw] = await Promise.all([
        this.supa(`matches_with_result?season=eq.${y}&order=date.desc`),
        s2026
          ? this.supa(`season_player_stats?season=eq.${y}&select=name,appearances,goals,mvp&order=goals.desc`)
          : this.supa(`legacy_stats?season=eq.${y}&select=appearances,goals,mvp,players(name)&order=goals.desc`)
      ]);
      const ids = matchesRaw.map(m => m.id).join(',') || '0';
      let mvpRaw = [];
      try { mvpRaw = await this.supa(`match_mvps?select=raw_name,match_id,players(name)&match_id=in.(${ids})`); } catch (e) {}
      const mvpMap = {};
      mvpRaw.forEach(r => { (mvpMap[r.match_id] = mvpMap[r.match_id] || []).push({ label: r.raw_name, name: r.players ? r.players.name : null }); });
      const matches = matchesRaw.map(m => ({
        id: m.id, date: m.date, opponent: m.opponent,
        gf: m.our_score, ga: m.opp_score, score: m.our_score + ':' + m.opp_score,
        result: m.result === 'W' ? 'win' : m.result === 'D' ? 'draw' : 'loss',
        mvp: (mvpMap[m.id] || []).map(v => v.label).join(', ') || '-',
        mvpNames: mvpMap[m.id] || []
      }));
      const players = playersRaw.map(r => ({
        name: s2026 ? r.name : (r.players && r.players.name),
        ap: r.appearances || 0, goals: r.goals || 0, mvp: r.mvp || 0
      })).filter(p => p.name);
      this._db[y] = { matches, players, total: matches.length, loading: false };
    } catch (e) {
      this._db[y] = { matches: [], players: [], total: 0, error: true };
    }
    this.setState({ tick: Date.now() });
  }

  loadDetail(m) {
    this._details = this._details || {};
    if (this._details[m.id]) return;
    this._details[m.id] = { loading: true, lineup: [], goalChips: [] };
    Promise.all([
      this.supa(`match_lineups?match_id=eq.${m.id}&select=is_mercenary,players(name)&order=is_mercenary.asc`),
      this.supa(`match_goals?match_id=eq.${m.id}&select=is_mercenary,players(name)`)
    ]).then(([lineups, goals]) => {
      const lineup = lineups.filter(l => !l.is_mercenary && l.players).map(l => l.players.name);
      const merc = lineups.filter(l => l.is_mercenary).length;
      const gm = {};
      goals.forEach(g => { const n = g.players ? g.players.name : '용병'; gm[n] = (gm[n] || 0) + 1; });
      this._details[m.id] = { lineup, merc, goalChips: Object.entries(gm).map(([n, c]) => c > 1 ? n + ' ' + c + '골' : n) };
      this.setState({ tick: Date.now() });
    }).catch(() => {
      this._details[m.id] = { error: true, lineup: [], goalChips: [] };
      this.setState({ tick: Date.now() });
    });
  }

  async loadSchedules() {
    try {
      const rows = await this.supa(`schedules?date=gte.${localDate()}&order=date.asc&select=id,date,time,opponent,venue,address,note`);
      // 킥오프 시간이 지난 오늘 경기는 빼고 다음 일정을 보여 준다(투표도 그 경기로 넘어감). 시간이 비어 있으면 그날 하루는 유지.
      // 켜 둔 화면을 저절로 바꾸지는 않는다 — 새로고침하면 넘어감
      const today = localDate(), t = new Date(), now = String(t.getHours()).padStart(2, '0') + ':' + String(t.getMinutes()).padStart(2, '0');
      this._sched = rows.filter(r => !(r.date === today && r.time && String(r.time).slice(0, 5) <= now));
    } catch (e) { this._sched = []; }
    this.setState({ tick: Date.now() });
    const s = this._sched[0];
    if (s && (s.address || s.venue)) this.findVenue(s.address || '', s.venue || '');
    this.loadRsvp(true).then(() => {
      this.applyPendingRsvp();
      if (this._rsvp) loadKakaoSdk().catch(() => {});   // 공유 링크가 보이면 SDK를 미리 불러 둔다
    });
  }

  // ── 참석 투표: 다음 경기(일정 첫 행)에 대한 명단 선수의 응답 ──
  // 투표 테이블이 아직 없거나 조회에 실패하면 this._rsvp가 비어 있어 투표 영역만 숨는다.
  async loadRsvp(first) {
    const next = (this._sched || [])[0];
    if (!next) return;
    const seq = this._rsvpSeq || 0;
    try {
      if (first) {
        // 선수 전체(이름 검색 대상)와 기본 명단(화면에 먼저 보이는 사람).
        // 기본 명단 = 최근 3시즌에 2번 이상 출전한 선수(예: 2026년 경기면 2024~2026년 합계)
        //   + 운영진이 관리 화면 '참석 명단'에서 직접 켠 선수 − 직접 끈 선수(rsvp_roster)
        const since = Number(next.date.slice(0, 4)) - 2;
        const [roster, mgr, played, own] = await Promise.all([
          this.supaAll('players?select=id,name,number&order=id.asc'),
          this.supa('rsvp_managers?select=player_id'),
          this.supaAll(`match_lineups?select=player_id,matches!inner(season)&matches.season=gte.${since}&player_id=not.is.null&order=id.asc`),
          this.supa('rsvp_roster?select=player_id,show').catch(() => [])   // 표가 아직 없으면 자동 기준만
        ]);
        this._roster = roster;
        const apps = {};
        played.forEach(l => { apps[l.player_id] = (apps[l.player_id] || 0) + 1; });
        this._core = new Set(Object.keys(apps).filter(id => apps[id] >= 2).map(Number));
        (own || []).forEach(o => { if (o.show) this._core.add(o.player_id); else this._core.delete(o.player_id); });
        this._mgr = mgr.map(m => m.player_id);
      }
      const rows = await this.supa(`schedule_rsvps?schedule_id=eq.${next.id}&select=player_id,status,guests,updated_at`);
      if (seq !== (this._rsvpSeq || 0)) return; // 조회 중에 내가 투표했으면 오래된 응답은 버린다
      const sig = JSON.stringify(rows);
      if (sig === this._rsvpSig && Date.now() - this._rsvpAt < 60000) return;
      this._rsvp = rows; this._rsvpSig = sig; this._rsvpAt = Date.now();
    } catch (e) { return; }
    this.setState({ tick: Date.now() });
  }

  // 내 응답 저장. patch = { status } 또는 { guests }. 응답도 용병도 없으면 행을 지운다.
  async saveRsvp(patch) {
    const next = this._sched[0], me = this.state.me;
    const cur = this._rsvp.find(r => r.player_id === me) || { status: null, guests: 0 };
    const row = { schedule_id: next.id, player_id: me, status: cur.status, guests: cur.guests, ...patch };
    const empty = !row.status && !row.guests;
    this._rsvpSeq = (this._rsvpSeq || 0) + 1;
    this._rsvp = this._rsvp.filter(r => r.player_id !== me).concat(empty ? [] : [{ ...row, updated_at: new Date().toISOString() }]);
    this._rsvpErr = false;
    this.setState({ tick: Date.now() });
    try {
      if (empty) await this.supa(`schedule_rsvps?schedule_id=eq.${next.id}&player_id=eq.${me}`, { method: 'DELETE' });
      else await this.supa('schedule_rsvps?on_conflict=schedule_id,player_id', { method: 'POST', body: row, prefer: 'resolution=merge-duplicates,return=minimal' });
    } catch (e) { this._rsvpErr = true; }
    this._rsvpSig = null;
    this.loadRsvp();
  }

  // ── 카톡 공유 카드 ──
  // 홈 위쪽 안내 한 줄. 6초 뒤 사라진다
  flash(text) {
    clearTimeout(this._flashTimer);
    this.setState({ flash: text });
    this._flashTimer = setTimeout(() => this.setState({ flash: '' }), 6000);
  }
  // 카드에서 누른 응답을 저장한다. 이름을 아직 안 골랐으면 이름 선택 창을 열고, 고른 뒤에 다시 불린다.
  // 투표는 다음 경기 하나만 받으므로, 지난 카드(다른 일정)의 응답은 저장하지 않는다.
  applyPendingRsvp() {
    const p = this.pendingRsvp, next = (this._sched || [])[0];
    if (!p || !this._sched) return;
    if (!next || String(next.id) !== p.id) { this.pendingRsvp = null; this.flash('이 카드의 경기는 지금 응답을 받는 경기가 아니에요.'); return; }
    if (!this._rsvp || !this._roster) return;
    if (!this._roster.some(r => r.id === this.state.me)) { this.setState({ tab: 'home', pickerOpen: true }); return; }
    this.pendingRsvp = null;
    const d = new Date(next.date + 'T00:00:00');
    const label = { attend: '참석', absent: '불참' }[p.status];
    this.setState({ tab: 'home', voteOpen: false });
    this.saveRsvp({ status: p.status }).then(() => this.flash(this._rsvpErr
      ? '저장하지 못했어요. 잠시 후 다시 눌러주세요.'
      : (d.getMonth() + 1) + '/' + d.getDate() + ' 경기 "' + label + '"으로 저장했어요.'));
  }
  // 단체방에 올릴 카드: 참석 · 불참 항목마다 응답이 담긴 주소를 건다
  shareToKakao() {
    const s = this._sched[0], d = new Date(s.date + 'T00:00:00');
    const base = location.origin + location.pathname;
    const link = query => ({ mobileWebUrl: base + query, webUrl: base + query });
    const title = (d.getMonth() + 1) + '/' + d.getDate() + ' (' + '일월화수목금토'[d.getDay()] + ')' + (s.time ? ' ' + s.time.slice(0, 5) : '') + ' · ' + (s.venue || '구장 미정');
    const send = () => {
      window.Kakao.Share.sendDefault({
        objectType: 'list',
        headerTitle: title,
        headerLink: link(''),
        contents: [['attend', '참석'], ['absent', '불참']].map(([k, l]) => ({
          title: l, description: '눌러서 응답하기', link: link('?s=' + encodeURIComponent(s.id) + '&r=' + k)
        })),
        buttons: [{ title: '참석 현황 보기', link: link('') }]
      });
      // 눌렀는데 아무 일도 없어 보이지 않게 안내를 남긴다. PC는 새 창으로 열리는데 브라우저가 팝업을 막으면 창이 안 뜬다
      this.flash(/Android|iPhone|iPad|iPod/i.test(navigator.userAgent)
        ? '카카오톡을 여는 중이에요.'
        : '카카오톡 공유 창을 열었어요. 창이 안 보이면 주소창 끝의 팝업 차단 표시를 눌러 허용해 주세요.');
    };
    const fail = () => alert('카카오톡 공유를 열지 못했어요. 잠시 후 다시 눌러 주세요.');
    // SDK를 미리 불러 둔 경우에는 누른 그 자리에서 바로 실행한다(늦게 실행하면 브라우저가 새 창을 막을 수 있다)
    if (window.Kakao && window.Kakao.Share && window.Kakao.isInitialized()) { try { send(); } catch (e) { fail(); } }
    else loadKakaoSdk().then(send).catch(fail);
  }

  componentDidMount() {
    this.loadSchedules();
    // 새해 첫 경기 기록이 들어오면 그때부터 첫 화면이 새 시즌으로 넘어간다. 이미 시즌을 직접 고른 뒤라면 바꾸지 않는다
    this.supa('matches?select=season&order=season.desc&limit=1').then(rows => {
      const y = rows[0] && String(rows[0].season);
      if (!y) return;
      try { localStorage.setItem('whistle_latest_season', y); } catch (e) {}
      if (!this._seasonPicked && y !== this.state.season) this.setState({ season: y });
    }).catch(() => {});
    this.supa('mvp_hidden_seasons?select=season').then(rows => {
      MVP_HIDDEN_SEASONS = rows.map(r => Number(r.season));
      this.setState({ tick: Date.now() });
    }).catch(() => {});
    // 화면 폭이 640px 경계를 넘나들 때만 다시 그린다(모바일용 여백·헤더 전환)
    window.addEventListener('resize', () => { const m = window.innerWidth < 640; if (m !== this.state.isMobile) this.setState({ isMobile: m }); });
    setInterval(() => {
      if (this._rsvp && this.state.tab === 'home' && !this.state.pickerOpen && !document.hidden) this.loadRsvp();
    }, 20000);
  }

  async loadNorwich() {
    try {
      const get = u => fetch(u).then(r => r.json());
      let view = [], league = '';
      for (const lg of ['eng.2', 'eng.1']) {
        try {
          const j = await get(`https://site.api.espn.com/apis/v2/sports/soccer/${lg}/standings`);
          const entries = (j.children && j.children[0] && j.children[0].standings && j.children[0].standings.entries) || [];
          const stat = (e, n) => { const s = e.stats.find(x => x.name === n); return s ? s.displayValue : '-'; };
          const rows = entries.map(e => ({
            rank: Number(stat(e, 'rank')), team: e.team.displayName,
            played: stat(e, 'gamesPlayed'), pts: stat(e, 'points'),
            isNor: (e.team.displayName || '').includes('Norwich')
          })).sort((a, b) => a.rank - b.rank);
          const idx = rows.findIndex(r => r.isNor);
          if (idx > -1) {
            view = rows.slice(Math.max(0, idx - 2), idx + 3);
            league = (j.children[0].name || '') + ' · ' + rows.length + '팀 중 ' + rows[idx].rank + '위';
            break;
          }
        } catch (e) {}
      }
      let lastRows = [];
      try {
        const j2 = await get('https://site.api.espn.com/apis/site/v2/sports/soccer/eng.2/teams/381/schedule');
        const done = (j2.events || []).filter(e => e.competitions && e.competitions[0] && e.competitions[0].status.type.completed);
        lastRows = done.slice(-5).reverse().map(e => {
          const c = e.competitions[0];
          const us = c.competitors.find(x => (x.team.displayName || '').includes('Norwich'));
          const them = c.competitors.find(x => x !== us);
          const ug = Number(us.score && us.score.displayValue || 0);
          const tg = Number(them.score && them.score.displayValue || 0);
          return {
            date: (e.date || '').slice(5, 10).replace('-', '.'),
            opp: them.team.displayName, score: ug + ':' + tg,
            ha: us.homeAway === 'home' ? '홈' : '원정',
            res: ug > tg ? 'win' : ug === tg ? 'draw' : 'loss'
          };
        });
      } catch (e) {}
      this._nor = { view, lastRows, league, error: !view.length && !lastRows.length };
    } catch (e) { this._nor = { view: [], lastRows: [], error: true }; }
    this.setState({ tick: Date.now() });
  }

  // 다음 경기 뒤의 일정(보기만, 투표는 다음 경기 하나만): 바로 다음 경기는 상단 카드에 한 줄,
  // '이후 일정'은 다음·다다음·다다다음 3칸 고정(없는 칸은 빈 줄)
  laterVals() {
    const rows = (this._sched || []).slice(1, 4).map(s => {
      const d = new Date(s.date + 'T00:00:00');
      const days = Math.round((d - new Date(localDate() + 'T00:00:00')) / 86400000);
      return {
        date: (d.getMonth() + 1) + '/' + d.getDate(),
        when: '일월화수목금토'[d.getDay()] + (s.time ? ' ' + String(s.time).slice(0, 5) : ''),
        opponent: s.opponent || '상대 미정', venue: s.venue || '구장 미정', dday: 'D-' + days,
        mapUrl: 'https://map.kakao.com/link/search/' + encodeURIComponent(s.address || s.venue || ''),
        hasMap: !!(s.address || s.venue), filled: true, blank: false
      };
    });
    const slots = [0, 1, 2].map(i => rows[i] || { filled: false, blank: true });
    return { followOn: rows.length > 0, follow: rows[0] || {}, laterOn: !!(this._sched && this._sched[0]), laterSched: slots };
  }

  // 홈 상단(다가오는 경기 · 참석 투표 · 참석 현황) 템플릿 값
  rsvpVals() {
    const off = { noNext: false, hasNext: false, rsvpOn: false, pickerOpen: false };
    if (!this._sched) return off;
    const s = this._sched[0];
    if (!s) return { ...off, noNext: true };
    const day = new Date(s.date + 'T00:00:00');
    const days = Math.round((day - new Date(localDate() + 'T00:00:00')) / 86400000);
    const where = s.address || s.venue || '';
    const coord = this._mapCoord && this._mapCoord.key === (s.address || '') + '|' + (s.venue || '') ? this._mapCoord : null;
    const navApps = coord && this.state.isMobile ? navLinks(s.venue || where, coord.lat, coord.lng) : [];
    const next = {
      dday: days <= 0 ? 'D-DAY' : 'D-' + days,
      dateShort: (day.getMonth() + 1) + '/' + day.getDate(),
      when: '일월화수목금토'[day.getDay()] + '요일' + (s.time ? ' · ' + s.time.slice(0, 5) + ' 킥오프' : ''),
      opponent: s.opponent, venue: s.venue || '구장 미정',
      addressDot: s.address ? s.address + ' · ' : '',
      address: s.address || '', name: s.venue || '',
      hasMap: !!where, mapUrl: 'https://map.kakao.com/link/search/' + encodeURIComponent(where),
      // 모바일은 지도를 접어 두고 '지도 보기'로 펼친다. 데스크톱은 항상 보이고 '지도 보기'는 카카오맵 링크
      mapLink: !!where && !this.state.isMobile, mapToggle: !!where && this.state.isMobile,
      showMap: !!where && (!this.state.isMobile || this.state.mapOpen), mapOpenLink: !!where && this.state.isMobile && this.state.mapOpen,
      navOn: navApps.length > 0, navApps,
      mapToggleLabel: this.state.mapOpen ? '지도 접기 \u25B4' : '지도 보기 \u25BE',
      toggleMap: () => this.setState(s => ({ mapOpen: !s.mapOpen })),
      note: s.note || ''
    };
    if (!this._rsvp) return { ...off, hasNext: true, next };

    const st = this.state;
    const label = { attend: '참석', absent: '불참' };
    const mark = { attend: '○', absent: '×' };
    const pal = { attend: ['#E4F5EA', '#15803D', '#2E7D4F', '#FFFFFF'], absent: ['#FBE9E9', '#C0392B', '#C0392B', '#FFFFFF'] };
    const collator = new Intl.Collator('ko');
    const all = [...this._roster].sort((a, b) => collator.compare(a.name, b.name));
    const rowOf = {};
    this._rsvp.forEach(r => { rowOf[r.player_id] = r; });
    // 2026-10-29부터 '미정' 선택지 없음 — 예전 '미정' 응답은 미응답으로 본다
    const statusOf = p => { const s = rowOf[p.id] && rowOf[p.id].status; return s === 'attend' || s === 'absent' ? s : null; };
    const guestsOf = p => (rowOf[p.id] && rowOf[p.id].guests) || 0;
    const me = all.find(p => p.id === st.me) || null;
    // 화면에 보이는 명단 = 기본 명단 + 이미 응답한 사람 + 나. 그 밖의 선수는 이름 검색으로 고른다.
    const roster = all.filter(p => this._core.has(p.id) || rowOf[p.id] || p === me);
    const shown = new Set(roster);
    const keyOf = p => p.name.replace(/\s/g, '');
    const dup = {};
    all.forEach(p => { dup[keyOf(p)] = (dup[keyOf(p)] || 0) + 1; });
    const labelOf = p => dup[keyOf(p)] > 1 ? p.name + (p.number != null ? ' ' + p.number + '번' : ' (번호 없음)') : p.name;
    const myStatus = me ? statusOf(me) : null;
    const myGuests = me ? guestsOf(me) : 0;

    const by = k => roster.filter(p => statusOf(p) === k).sort((a, b) => (b === me) - (a === me));
    const bringers = roster.filter(p => guestsOf(p) > 0);
    const guests = bringers.reduce((n, p) => n + guestsOf(p), 0);
    const cnt = { attend: by('attend').length, absent: by('absent').length, none: by(null).length, guests, total: roster.length };
    cnt.head = cnt.attend + guests;
    cnt.sub = guests ? `팀원 ${cnt.attend} + 용병 ${guests} · 명단 ${cnt.total}명` : `/ 전체 ${cnt.total}명`;
    const whole = cnt.total + guests || 1;
    const pct = n => (n / whole * 100).toFixed(1) + '%';

    const chip = (p, k) => {
      const c = k ? pal[k] : ['#F3F1EA', '#6B675C'];
      const onClick = e => window.WhistleCard && window.WhistleCard.open(p.name, e.currentTarget, this, MVP_HIDDEN_SEASONS);
      return p === me ? { name: p.name, bg: '#17533A', fg: '#FFFFFF', weight: 800, bd: '#17533A', onClick } : { name: p.name, bg: c[0], fg: c[1], weight: 600, bd: 'transparent', onClick };
    };
    const group = (k, l, color) => { const list = by(k); return { label: l, color, n: list.length, names: list.map(p => chip(p, k)), empty: !list.length }; };
    const groups = [group('attend', '참석', '#15803D')];
    if (guests) groups.push({ label: '용병', color: '#17533A', n: guests, empty: false, names: bringers.map(p => ({ name: p.name + ' +' + guestsOf(p), bg: '#EAF4EE', fg: '#17533A', weight: 600, bd: 'transparent' })) });
    groups.push(group('absent', '불참', '#C0392B'), group(null, '미응답', '#6B675C'));

    const short = MIN_PLAYERS - cnt.head;
    const quorum = short <= 0
      ? { label: '경기 성립 · 여유 ' + (-short) + '명', bg: '#E4F5EA', fg: '#15803D' }
      : { label: short + '명 더 필요', bg: '#FBE9E9', fg: '#C0392B' };

    const last = roster.filter(p => statusOf(p) || guestsOf(p) > 0).sort((a, b) => new Date(rowOf[b.id].updated_at) - new Date(rowOf[a.id].updated_at))[0];
    let lastUpdate = '아직 응답이 없어요';
    if (last) {
      const min = Math.max(0, Math.round((Date.now() - new Date(rowOf[last.id].updated_at)) / 60000));
      const ago = min < 1 ? '방금 전' : min < 60 ? min + '분 전' : min < 1440 ? Math.floor(min / 60) + '시간 전' : Math.floor(min / 1440) + '일 전';
      lastUpdate = ago + ' · ' + last.name + ' ' + (statusOf(last) ? label[statusOf(last)] : '용병 +' + guestsOf(last));
    }

    const rsvpButtons = ['attend', 'absent'].map(k => {
      const on = myStatus === k;
      return {
        label: label[k], mark: mark[k],
        bg: on ? pal[k][2] : '#FFFFFF', color: on ? pal[k][3] : '#1A1A1A', bd: on ? pal[k][2] : '#E7E4DB',
        dotBg: on ? 'rgba(255,255,255,.25)' : pal[k][0], dotFg: on ? pal[k][3] : pal[k][1],
        onClick: () => { this.setState({ voteOpen: false }); this.saveRsvp({ status: on ? null : k }); }
      };
    });

    const folded = !!me && !!myStatus && !st.voteOpen;
    // 명단: 직접 여닫은 적이 없으면(null) 모바일은 접고, PC는 내가 응답한 뒤에 접는다
    const listOpen = st.listOpen != null ? st.listOpen : (!st.isMobile && !myStatus);
    return {
      noNext: false, hasNext: true, next, rsvpOn: true, minPlayers: MIN_PLAYERS,
      noIdentity: !me, hasIdentity: !!me, myName: me && me.name, rsvpButtons,
      // 응답한 뒤에는 내 참석 여부를 한 줄로 접는다. '변경'을 누르면 다시 펼친다
      voteFolded: folded, voteExpanded: !!me && !folded,
      voteCanFold: !!me && !!myStatus && st.voteOpen, voteNoFold: !(!!myStatus && st.voteOpen),
      voteFoldLabel: '접기 \u25B4',
      my: myStatus ? { label: label[myStatus], mark: mark[myStatus], bg: pal[myStatus][2], fg: pal[myStatus][3] } : null,
      openVote: () => this.setState({ voteOpen: true }), closeVote: () => this.setState({ voteOpen: false }),
      myNote: this._rsvpErr ? '저장하지 못했어요. 잠시 후 다시 눌러주세요' : myStatus ? '응답 완료 · 경기 당일까지 언제든 바꿀 수 있어요' : '아직 응답하지 않았어요',
      myNoteColor: !this._rsvpErr && myStatus ? '#15803D' : '#C0392B',
      isManager: !!me && this._mgr.includes(me.id), myGuests,
      guestPlus: () => { if (myGuests < MAX_GUESTS) this.saveRsvp({ guests: myGuests + 1 }); },
      guestMinus: () => { if (myGuests > 0) this.saveRsvp({ guests: myGuests - 1 }); },
      lastUpdate, cnt, quorum, groups,
      // 이름 명단은 버튼으로 여닫는다
      listToggle: true, showGroups: listOpen,
      listToggleLabel: listOpen ? '명단 접기 \u25B4' : '명단 보기 \u25BE',
      toggleList: () => this.setState({ listOpen: !listOpen }),
      bar: { attend: pct(cnt.attend), guests: pct(guests), absent: pct(cnt.absent), minPos: 'calc(' + Math.min(100, MIN_PLAYERS / whole * 100).toFixed(1) + '% - 1px)' },
      pickerOpen: st.pickerOpen,
      pickList: all.map(p => ({
        name: labelOf(p), key: keyOf(p), core: shown.has(p) ? '1' : '', disp: shown.has(p) ? 'flex' : 'none', bg: p === me ? '#17533A' : '#FFFFFF', fg: p === me ? '#FFFFFF' : '#1A1A1A', bd: p === me ? '#17533A' : '#E7E4DB',
        onClick: () => { try { localStorage.setItem('whistle_me', p.id); } catch (e) {} this._rsvpErr = false; this.setState({ me: p.id, pickerOpen: false }); this.applyPendingRsvp(); }
      })),
      openPicker: () => this.setState({ pickerOpen: true }),
      closePicker: () => { this.pendingRsvp = null; this.setState({ pickerOpen: false }); },
      pickerNote: this.pendingRsvp ? '이름을 고르면 ' + next.dateShort + ' 경기 "' + label[this.pendingRsvp.status] + '"이 바로 저장돼요.' : '',
      shareKakao: () => this.shareToKakao(),
      stop: e => e.stopPropagation(),
      // 검색은 다시 그리지 않고 보이는 이름만 걸러낸다(다시 그리면 입력 칸이 포커스를 잃음).
      // 검색어가 없으면 기본 명단만, 있으면 선수 전체에서 찾는다.
      onQuery: e => {
        const q = e.target.value.replace(/\s/g, '');
        let shown = 0;
        document.querySelectorAll('[data-pick]').forEach(el => {
          const hit = q ? el.dataset.pick.includes(q) : el.dataset.core === '1';
          el.style.display = hit ? 'flex' : 'none';
          if (hit) shown++;
        });
        document.getElementById('pickEmpty').style.display = shown ? 'none' : 'block';
      }
    };
  }

  allTime() {
    if (this._all) return this._all;
    if (!this._allLoading) { this._allLoading = true; this.loadAll(); }
    return { overall: { matches: 0, wins: 0, draws: 0, losses: 0, gf: 0, ga: 0 }, perSeason: [], players: [], regional: [], bigWin: '-', bigLoss: '-', loading: true };
  }

  async loadAll() {
    try {
      const [playerStats, allMatches, regional, legacySeasons, newSeasons] = await Promise.all([
        this.supaAll('alltime_player_stats?select=*&order=total_goals.desc,name.asc'),
        this.supaAll('matches_with_result?select=season,date,opponent,our_score,opp_score,result&order=date.asc,id.asc'),
        this.supa('regional_stats?select=region,matches,wins,draws,losses&order=matches.desc').catch(() => []),
        this.supaAll('legacy_stats?select=season,players(name)&order=id.asc').catch(() => []),
        this.supaAll('season_player_stats?select=season,name&order=season.asc,name.asc').catch(() => [])
      ]);
      const debut = {};
      legacySeasons.forEach(r => { const n = r.players && r.players.name; if (n && (!debut[n] || r.season < debut[n])) debut[n] = r.season; });
      newSeasons.forEach(r => { if (r.name && (!debut[r.name] || r.season < debut[r.name])) debut[r.name] = r.season; });
      const players = playerStats.map(p => ({
        name: p.name, ap: p.total_appearances || 0, goals: p.total_goals || 0, mvp: p.total_mvp || 0,
        debut: p.debut_season || p.first_season || debut[p.name] || '-'
      }));
      const overall = { matches: 0, wins: 0, draws: 0, losses: 0, gf: 0, ga: 0 };
      const per = {};
      let bigWin = null, bigLoss = null;
      allMatches.forEach(m => {
        const res = m.result === 'W' ? 'wins' : m.result === 'D' ? 'draws' : 'losses';
        const s = per[m.season] = per[m.season] || { season: String(m.season), matches: 0, wins: 0, draws: 0, losses: 0 };
        s.matches++; s[res]++;
        overall.matches++; overall[res]++; overall.gf += m.our_score; overall.ga += m.opp_score;
        const diff = m.our_score - m.opp_score;
        const txt = `${m.season} ${m.our_score}:${m.opp_score} vs ${m.opponent}`;
        if (!bigWin || diff > bigWin.diff) bigWin = { diff, txt };
        if (!bigLoss || diff < bigLoss.diff) bigLoss = { diff, txt };
      });
      const perSeason = Object.values(per).map(s => ({ ...s, winRate: (s.wins / (s.matches || 1) * 100).toFixed(1) }));
      this._all = { overall, perSeason, players, regional, bigWin: bigWin ? bigWin.txt : '-', bigLoss: bigLoss ? bigLoss.txt : '-' };
    } catch (e) {
      this._all = { overall: { matches: 0, wins: 0, draws: 0, losses: 0, gf: 0, ga: 0 }, perSeason: [], players: [], regional: [], bigWin: '-', bigLoss: '-', error: true };
    }
    this.setState({ tick: Date.now() });
  }

  renderVals() {
    const koreanTabs = this.props.koreanTabs ?? false;
    const recentCount = this.props.recentCount ?? 3;
    const st = this.state;
    const d = this.db(Number(st.season));
    const resPal = { win: ['#E4F5EA', '#15803D'], draw: ['#FAF3DC', '#A5841B'], loss: ['#FBE9E9', '#C0392B'] };
    const resLabel = { win: '승', draw: '무', loss: '패' };
    const rateColor = v => v >= 60 ? '#15803D' : v >= 40 ? '#A5841B' : '#C0392B';
    const chip = (on, label, onClick) => ({ label, onClick, bg: on ? '#17533A' : '#FFFFFF', color: on ? '#FFFFFF' : '#8A8577', bd: on ? '#17533A' : '#E7E4DB' });
    const deco = m => ({ ...m, resLabel: resLabel[m.result], resBg: resPal[m.result][0], resColor: resPal[m.result][1], flag: MATCH_FLAGS[m.date] ? '(' + MATCH_FLAGS[m.date].split(' — ')[0] + ')' : '', flagTip: MATCH_FLAGS[m.date] || '' });

    const wins = d.matches.filter(m => m.result === 'win').length;
    const draws = d.matches.filter(m => m.result === 'draw').length;
    const losses = d.matches.length - wins - draws;
    const gf = d.matches.reduce((s, m) => s + m.gf, 0);
    const ga = d.matches.reduce((s, m) => s + m.ga, 0);
    const mvpP = [...d.players].sort((a, b) => b.mvp - a.mvp || b.ap - a.ap)[0];

    const sortedMatches = [...d.matches].sort((a, b) => st.matchSort === 'asc' ? (a.date < b.date ? -1 : 1) : (a.date < b.date ? 1 : -1));
    const matchList = sortedMatches.map(m => {
      const det = (this._details || {})[m.id];
      const lineup = det ? det.lineup : [];
      const goalChips = det ? det.goalChips : [];
      return {
        ...deco(m), lineup, goalChips,
        mvpList: (m.mvpNames && m.mvpNames.length ? m.mvpNames : [{ label: '-', name: null }]).map((v, i, a) => ({
          label: v.label, sep: i < a.length - 1 ? ', ' : '', cls: v.name ? 'pc-link' : '',
          onClick: v.name ? (e => { e.stopPropagation(); window.WhistleCard && window.WhistleCard.open(v.name, e.currentTarget, this, MVP_HIDDEN_SEASONS); }) : null
        })),
        lineupLabel: lineup.length ? `출전 선수 (${lineup.length}명${det.merc ? ' + 용병 ' + det.merc + '명' : ''})` : '',
        goalLabel: goalChips.length ? '득점' : '',
        detailNote: !det ? '' : det.loading ? '불러오는 중...' : det.error ? '불러오기 실패' : !lineup.length ? '출전 명단 없음 (레거시 데이터)' : '',
        detailDisplay: st.openMatch === m.id ? 'block' : 'none',
        toggleLabel: st.openMatch === m.id ? '▲ 닫기' : '▼ 상세보기',
        onToggle: () => { this.loadDetail(m); this.setState(s => ({ openMatch: s.openMatch === m.id ? null : m.id })); }
      };
    });

    const collator = new Intl.Collator('ko');
    const mvpHidden = MVP_HIDDEN_SEASONS.includes(Number(st.season));
    // 시상식 전 가림 시즌: MVP 횟수 상위 5명은 선수 탭 어디서든 MVP 횟수를 자리 표시로 흐리게, 'MVP 횟수' 정렬에선 순위 번호도 가리고 5명끼리는 이름순(줄 순서로 1위가 드러나지 않게, 실제 값은 화면에 안 넣음)
    const mvpTop = new Set(mvpHidden ? [...d.players].filter(p => p.mvp > 0).sort((a, b) => b.mvp - a.mvp || b.goals - a.goals).slice(0, MVP_HIDE_TOP).map(p => p.name) : []);
    let pl = [...d.players];
    if (st.playerFilter === 'goals') pl.sort((a, b) => b.goals - a.goals || b.ap - a.ap);
    else if (st.playerFilter === 'attendance') pl.sort((a, b) => b.ap - a.ap || b.goals - a.goals);
    else if (st.playerFilter === 'mvp') pl.sort((a, b) => mvpTop.has(b.name) - mvpTop.has(a.name) || (mvpTop.has(a.name) ? collator.compare(a.name, b.name) : b.mvp - a.mvp || b.goals - a.goals));
    else pl.sort((a, b) => collator.compare(a.name, b.name));
    const playerList = pl.map((p, i) => {
      const hide = mvpTop.has(p.name), hideRank = hide && st.playerFilter === 'mvp';
      const rate = Math.round(p.ap / (d.total || 1) * 100);
      const rk = hideRank ? ['#FAF3DC', '#A5841B'] : i === 0 ? ['#F2C94C', '#17533A'] : i === 1 ? ['#D9D9D9', '#374151'] : i === 2 ? ['#CD9B6A', '#5B3A1E'] : ['#F3F1EA', '#8A8577'];
      const rc = rate >= 70 ? ['#E4F5EA', '#15803D'] : rate >= 40 ? ['#FAF3DC', '#A5841B'] : ['#FBE9E9', '#C0392B'];
      const chips = [
        { key: 'attendance', label: '출전 ' + p.ap, bg: '#F3F1EA', color: '#8A8577', weight: 500 },
        { key: 'goals', label: '골 ' + p.goals, bg: '#EAF4EE', color: '#17533A', weight: 700 },
        { key: 'mvp', label: 'MVP ' + (hide ? 0 : p.mvp) + '회', bg: '#FAF3DC', color: '#A5841B', weight: 500, blur: hide ? MVP_BLUR : '' }
      ];
      const ai = chips.findIndex(c => c.key === st.playerFilter);
      if (ai > -1) {
        const [act] = chips.splice(ai, 1);
        chips.unshift({ ...act, bg: '#FEE2E2', color: '#DC2626', weight: 700 });
      }
      const badge = st.playerFilter === 'goals' ? { badgeLabel: p.goals + '골', badgeBg: '#EAF4EE', badgeColor: '#17533A' }
        : st.playerFilter === 'mvp' ? { badgeLabel: 'MVP ' + (hide ? 0 : p.mvp) + '회', badgeBg: '#FAF3DC', badgeColor: '#A5841B', badgeBlur: hide ? MVP_BLUR : '' }
        : { badgeLabel: '참석률 ' + rate + '%', badgeBg: rc[0], badgeColor: rc[1] };
      const onCard = e => window.WhistleCard && window.WhistleCard.open(p.name, e && e.currentTarget, this, MVP_HIDDEN_SEASONS);
      const onCardKey = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onCard(e); } };
      return { ...p, onCard, onCardKey, rate, rank: hideRank ? 0 : i + 1, rankBlur: hideRank ? MVP_BLUR : '', rankBg: rk[0], rankColor: rk[1], rateBg: rc[0], rateColor: rc[1], statChips: chips, ...badge };
    });

    const tops = k => [...d.players].sort((a, b) => b[k] - a[k])[0];
    const tg = tops('goals'), ta = tops('ap'), tm = tops('mvp');
    const seasonCards = [
      { title: '경기 수', value: d.matches.length, sub: `${wins}승 ${draws}무 ${losses}패`, accent: '#17533A' },
      { title: '승률', value: (wins / (d.matches.length || 1) * 100).toFixed(1) + '%', sub: st.season + ' 시즌', accent: '#17533A' },
      { title: '득점', value: gf, sub: `경기당 ${(gf / (d.matches.length || 1)).toFixed(1)}골`, accent: '#17533A' },
      { title: '실점', value: ga, sub: `경기당 ${(ga / (d.matches.length || 1)).toFixed(1)}골`, accent: '#17533A' }
    ];
    const maskBest = list => list.map(b => b.title === '최다 MVP' && mvpHidden ? { ...b, name: '수상자', sub: '0회', blur: MVP_BLUR, note: '시상식에서 공개' } : b);
    const seasonBest = [
      { icon: '골', title: '최다 골', name: tg ? tg.name : '-', sub: tg ? tg.goals + '골' : '' },
      { icon: '출', title: '최다 참여', name: ta ? ta.name : '-', sub: ta ? ta.ap + '경기' : '' },
      { icon: 'M', title: '최다 MVP', name: tm && tm.mvp > 0 ? tm.name : '-', sub: tm && tm.mvp > 0 ? tm.mvp + '회' : '' }
    ];
    const formPal = { win: ['#2E7D4F', '#FFFFFF'], draw: ['#E0B94B', '#5B4708'], loss: ['#C0392B', '#FFFFFF'] };
    const formList = [...d.matches].sort((a, b) => a.date < b.date ? 1 : -1).slice(0, 5).reverse()
      .map(m => ({ label: resLabel[m.result], bg: formPal[m.result][0], fg: formPal[m.result][1] }));
    const monthlyMap = {};
    d.matches.forEach(m => {
      const mo = Number(m.date.slice(5, 7));
      const e = monthlyMap[mo] = monthlyMap[mo] || { gf: 0, ga: 0 };
      e.gf += m.gf; e.ga += m.ga;
    });
    const moKeys = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
    const moMax = Math.max(1, ...moKeys.map(k => monthlyMap[k] ? Math.max(monthlyMap[k].gf, monthlyMap[k].ga) : 0));
    const monthly = moKeys.map(k => {
      const e = monthlyMap[k] || { gf: 0, ga: 0 };
      return {
        label: k + '월', gf: e.gf, ga: e.ga,
        gfH: Math.max(3, Math.round(e.gf / moMax * 80)) + 'px',
        gaH: Math.max(3, Math.round(e.ga / moMax * 80)) + 'px',
        tipDisplay: st.hoverMonth === k ? 'block' : 'none',
        onEnter: () => this.setState({ hoverMonth: k }),
        onLeave: () => this.setState(s => s.hoverMonth === k ? { hoverMonth: null } : null)
      };
    });

    const A = this.allTime();
    const bestRate = Math.max(...A.perSeason.map(s => Number(s.winRate)));
    const trendBars = [...A.perSeason].sort((a, b) => a.season.localeCompare(b.season)).map(s => ({
      label: "'" + s.season.slice(2),
      h: Math.max(4, Math.round(Number(s.winRate) / 100 * 74)) + 'px',
      bg: Number(s.winRate) === bestRate ? '#C9A227' : '#17533A'
    }));
    const seasonRows = [...A.perSeason];
    if (st.teamSort === 'winrate') seasonRows.sort((a, b) => b.winRate - a.winRate);
    else if (st.teamSort === 'wins') seasonRows.sort((a, b) => b.wins - a.wins);
    else if (st.teamSort === 'matches') seasonRows.sort((a, b) => b.matches - a.matches);
    else seasonRows.sort((a, b) => b.season.localeCompare(a.season));

    let regional = A.regional.map(x => ({ ...x, winRate: (x.wins / (x.matches || 1) * 100).toFixed(1) }));
    if (st.regionalSort === 'matches') regional.sort((a, b) => b.matches - a.matches);
    else if (st.regionalSort === 'wins') regional.sort((a, b) => b.wins - a.wins);
    else if (st.regionalSort === 'name') regional.sort((a, b) => collator.compare(a.region, b.region));
    else regional.sort((a, b) => b.winRate - a.winRate);

    // 지역 그룹: 서울(구) / 경기(시·군) / 인천 / 기타 — 표·히트맵 공용
    const GROUP_THEME = { '서울': ['#17533A', '#EAF4EE'], '경기': ['#0F766E', '#E6F4F1'], '인천': ['#7C3AED', '#F1EBFB'], '기타': ['#8A8577', '#F3F1EA'] };
    const SEOUL_GU = new Set(['강남구','강동구','강북구','강서구','관악구','광진구','구로구','금천구','노원구','도봉구','동대문구','동작구','마포구','서대문구','서초구','성동구','성북구','송파구','양천구','영등포구','용산구','은평구','종로구','중구','중랑구']);
    const groupOf = r => SEOUL_GU.has(r.region) ? '서울' : r.region.startsWith('인천') ? '인천' : /(시|군)$/.test(r.region) ? '경기' : '기타';
    const regionalGroups = ['서울', '경기', '인천', '기타'].map(name => {
      const rows = regional.filter(r => groupOf(r) === name).map(r => ({ ...r, rateColor: rateColor(Number(r.winRate)) }));
      const sum = rows.reduce((s, r) => ({ m: s.m + r.matches, w: s.w + r.wins }), { m: 0, w: 0 });
      const heat = rows.map(r => {
        const v = Number(r.winRate);
        const pal = v >= 60 ? ['#CDEBD8', '#14532D'] : v >= 40 ? ['#F6ECC8', '#7C5E0B'] : ['#F6D5D5', '#8E2323'];
        return { ...r, bg: pal[0], fg: pal[1] };
      });
      const theme = GROUP_THEME[name];
      const byRegion = Object.fromEntries(heat.map(r => [r.region, r]));
      const isSeoul = name === '서울' && !!window.SEOUL_DISTRICTS;
      // 서울 지도: 선택 구(hover/터치) — 기본값은 최다 경기 구
      const defaultGu = isSeoul ? [...heat].sort((a, b) => b.matches - a.matches)[0]?.region : null;
      const selGu = !isSeoul ? null : st.seoulGu === null ? null : (st.seoulGu && byRegion[st.seoulGu] ? st.seoulGu : defaultGu);
      const mapCells = isSeoul ? Object.entries(window.SEOUL_DISTRICTS).map(([gu, geo]) => {
        const r = byRegion[gu];
        const short = gu.replace(/구$/, '');
        const selected = gu === selGu;
        return {
          path: geo.d, cx: geo.cx, cy: geo.cy, cy2: geo.cy + 10,
          fill: r ? r.bg : '#EFEDE6', stroke: selected ? '#17533A' : '#FFFFFF', strokeWidth: selected ? 2.4 : 1.2,
          labelColor: r ? r.fg : '#B0AB9D', label: short, sub: r ? r.winRate + '%' : '-',
          tip: r ? `${gu} · ${r.matches}경기 ${r.wins}승 ${r.draws}무 ${r.losses}패 · 승률 ${r.winRate}%` : `${gu} · 경기 없음`,
          onPick: r ? () => this.setState({ seoulGu: gu }) : () => {}
        };
      }).sort((a, b) => (a.stroke === '#17533A') - (b.stroke === '#17533A')) : [];
      const selR = selGu ? byRegion[selGu] : null;
      const sel = selR ? { gu: selGu, winRate: selR.winRate, matches: selR.matches, record: `${selR.wins}승 ${selR.draws}무 ${selR.losses}패`, bg: selR.bg, fg: selR.fg,
                           rank: [...heat].sort((a, b) => b.winRate - a.winRate).findIndex(r => r.region === selGu) + 1, total: heat.length }
                       : { gu: '-', winRate: '-', matches: 0, record: '', bg: '#F3F1EA', fg: '#8A8577', rank: 0, total: heat.length };
      const onMapBlank = () => this.setState({ seoulGu: null });
      return { name, rows, heat, mapCells, sel, hasSel: !!selR, selVis: selR ? 'visible' : 'hidden', onMapBlank, isSeoul, notSeoul: !isSeoul, color: theme[0], bg: theme[1], count: rows.length + '개 지역',
               summary: `${rows.length}개 지역 · ${sum.m}경기 · 승률 ${(sum.w / (sum.m || 1) * 100).toFixed(1)}%` };
    }).filter(g => g.rows.length);

    const topOf = k => [...A.players].sort((a, b) => b[k] - a[k])[0];
    const hg = topOf('goals'), hap = topOf('ap'), hm = topOf('mvp');

    const captains = CAPTAINS.map(c => {
      const r = c.since
        ? (A.perSeason || []).filter(s => Number(s.season) >= c.since).reduce((t, s) => ({ w: t.w + s.wins, d: t.d + s.draws, l: t.l + s.losses }), { w: 0, d: 0, l: 0 })
        : c;
      const n = r.w + r.d + r.l, pct = v => n ? (v / n * 100).toFixed(2) : 0;
      return { no: c.no, name: c.name, term: c.term, now: !!c.since, wP: pct(r.w), dP: pct(r.d), lP: pct(r.l),
               line: n ? `${n}전 ${r.w}승 ${r.d}무 ${r.l}패` : (A.error ? '기록을 불러올 수 없습니다' : '기록을 불러오는 중...'),
               rate: n ? '승률 ' + Math.round(r.w / n * 100) + '%' : '' };
    });

    const tabDefs = [['Home', '홈', 'home'], ['Chronicle', '연혁', 'chronicle'], ['Seasons', '시즌', 'seasons'], ['Matches', '경기', 'matches'], ['Players', '선수', 'players'], ['Records', '기록', 'records']];
    const mkTabs = pos => tabDefs.map(([en, kr, key]) => {
      const on = st.tab === key;
      const label = koreanTabs ? kr : en;
      const onClick = () => { this.setState({ tab: key, openMatch: null }); window.scrollTo({ top: 0 }); };
      return pos === 'top'
        ? { label, onClick, color: on ? '#17533A' : '#C6E0CF', bg: on ? '#F6F5F1' : 'rgba(255,255,255,.06)' }
        : { label, onClick, color: on ? '#17533A' : '#8A8577', bd: on ? '#17533A' : 'transparent' };
    });

    const allOn = st.tab === 'records';
    const nor = this._nor || {};
    return {
      vNorwich: !!st.norwich,
      norLeague: nor.league || 'NORWICH CITY',
      norStatus: nor.loading ? '노리치 데이터를 불러오는 중...' : nor.error ? '지금은 노리치 데이터를 불러올 수 없습니다.' : '',
      norRows: (nor.view || []).map(r => ({ ...r, bg: r.isNor ? '#00A650' : 'transparent', fg: r.isNor ? '#FFFFFF' : '#1A1A1A', weight: r.isNor ? 800 : 600 })),
      norLast: (nor.lastRows || []).map(e => ({ ...e, resLabel: resLabel[e.res], resBg: resPal[e.res][0], resColor: resPal[e.res][1] })),
      onNorClose: () => this.setState({ norwich: false }),
      onLogo: () => {
        const now = Date.now();
        this._clicks = (this._lastClick && now - this._lastClick < 2000) ? (this._clicks || 0) + 1 : 1;
        this._lastClick = now;
        // 한 번 누르면 홈 탭으로(세 번 연속은 아래 노리치 그대로)
        if (this.state.tab !== 'home' || this.state.openMatch) { this.setState({ tab: 'home', openMatch: null }); window.scrollTo({ top: 0 }); }
        if (this._clicks >= 3) {
          this._clicks = 0;
          if (!this._nor) { this._nor = { loading: true }; this.loadNorwich(); }
          this.setState(s => ({ norwich: !s.norwich }));
        }
      },
      season: st.season,
      lastSeason: (A.perSeason || []).reduce((m, s) => s.season > m ? s.season : m, '2026'),
      onSeason: e => { this._seasonPicked = true; this.setState({ season: e.target.value, tab: st.tab === 'records' ? 'home' : st.tab, openMatch: null }); },
      allBtnLabel: allOn ? '시즌 보기' : '역대 기록',
      allBtnBg: allOn ? '#F2C94C' : 'transparent', allBtnColor: allOn ? '#17533A' : '#C6E0CF', allBtnBd: allOn ? '#F2C94C' : '#4F8F68',
      onAllTime: () => { this.setState({ tab: allOn ? 'home' : 'records' }); window.scrollTo({ top: 0 }); },
      tabsTop: mkTabs('top'), tabsBottom: mkTabs('bottom'),
      vHome: st.tab === 'home', vChronicle: st.tab === 'chronicle', captains, vSeasons: st.tab === 'seasons', vMatches: st.tab === 'matches', vPlayers: st.tab === 'players', vRecords: st.tab === 'records',
      stTotal: d.matches.length, stRate: (wins / (d.matches.length || 1) * 100).toFixed(1), stRecord: `${wins}승 ${draws}무 ${losses}패`,
      stGoals: gf, stGpm: (gf / (d.matches.length || 1)).toFixed(1),
      mvpName: mvpHidden ? '수상자' : mvpP ? mvpP.name : '-',
      mvpSub: mvpHidden ? 'MVP 0회' : mvpP ? `MVP ${mvpP.mvp}회 · 출전 ${mvpP.ap}회` : 'MVP 0회',
      mvpBlur: mvpHidden ? MVP_BLUR : '',
      homeBest: maskBest(seasonBest),
      recentMatches: sortedMatches.slice(0, recentCount).map(deco),
      // 화면 폭별 여백·헤더(모바일은 상단 탭을 숨기고 하단 탭만 쓴다)
      ui: st.isMobile
        ? { headPad: '12px 14px', logo: '36px', title: '17px', topTabs: 'none', mainPad: '16px 14px 0', heroPad: '18px 18px 16px', cardPad: '16px', groupCols: 'minmax(0,1fr)', groupGap: '6px' }
        : { headPad: '16px 20px 0', logo: '44px', title: '20px', topTabs: 'flex', mainPad: '22px 20px 0', heroPad: '20px 24px 18px', cardPad: '16px 20px 18px', groupCols: '60px minmax(0,1fr)', groupGap: '10px' },
      ...this.rsvpVals(),
      ...this.laterVals(),
      flash: st.flash, closeFlash: () => this.setState({ flash: '' }),
      goMatches: () => { this.setState({ tab: 'matches', openMatch: null }); window.scrollTo({ top: 0 }); },
      hasStatus: !!(d.loading || d.error || (st.tab === 'records' && A.loading)),
      statusMsg: d.error ? st.season + ' 시즌 데이터를 불러올 수 없습니다.' : (st.tab === 'records' && A.loading) ? '역대 기록을 불러오는 중...' : st.season + ' 시즌 데이터를 불러오는 중...',
      seasonCards, seasonBest: maskBest(seasonBest), formList, monthly, trendBars,
      stGa: ga,
      wdlWin: (wins / (d.matches.length || 1) * 100).toFixed(1) + '%', wdlDraw: (draws / (d.matches.length || 1) * 100).toFixed(1) + '%', wdlLoss: (losses / (d.matches.length || 1) * 100).toFixed(1) + '%',
      wdlWinN: wins, wdlDrawN: draws, wdlLossN: losses,
      matchChips: [chip(st.matchSort === 'desc', '날짜 내림차순', () => this.setState({ matchSort: 'desc' })), chip(st.matchSort === 'asc', '날짜 오름차순', () => this.setState({ matchSort: 'asc' }))],
      matchList,
      hasFlag: sortedMatches.some(m => MATCH_FLAGS[m.date]),
      flagNote: sortedMatches.filter(m => MATCH_FLAGS[m.date]).map(m => `${+m.date.slice(5, 7)}/${+m.date.slice(8)} ${MATCH_FLAGS[m.date]}`).join(' · '),
      playerChips: [['all', '전체'], ['goals', '골 순'], ['attendance', '참석 순'], ['mvp', 'MVP 횟수']].map(([k, l]) => chip(st.playerFilter === k, l, () => this.setState({ playerFilter: k }))),
      playerList,
      mvpSortNote: st.playerFilter === 'mvp' && mvpTop.size > 0 ? `상위 ${mvpTop.size}명은 시상식 전까지 가나다순으로 보여 드려요 · 순위와 MVP 횟수는 시상식에서 공개` : '',
      ovMatches: A.overall.matches, ovRecord: `${A.overall.wins}승 ${A.overall.draws}무 ${A.overall.losses}패`,
      ovRate: (A.overall.wins / (A.overall.matches || 1) * 100).toFixed(1), ovGf: A.overall.gf, ovGa: A.overall.ga,
      bigWin: A.bigWin, bigLoss: A.bigLoss,
      teamChips: [['season', '시즌 순'], ['winrate', '승률 순'], ['wins', '승수 순'], ['matches', '경기수 순']].map(([k, l]) => chip(st.teamSort === k, l, () => this.setState({ teamSort: k }))),
      seasonRows: seasonRows.map(r => ({ ...r, rateColor: rateColor(Number(r.winRate)) })),
      highlights: [
        { icon: '골', title: '최다 득점', name: hg ? hg.name : '-', sub: hg ? hg.goals + '골' : '' },
        { icon: '출', title: '최다 출장', name: hap ? hap.name : '-', sub: hap ? hap.ap + '경기' : '' },
        { icon: 'M', title: '최다 MVP', name: hm ? hm.name : '-', sub: hm ? hm.mvp + '회' : '' }
      ],
      allPlayers: [...A.players].sort((a, b) => b.goals - a.goals).map((p, i) => ({
        ...p, debut: p.debut || '-', rank: i + 1,
        rankBg: i === 0 ? '#F2C94C' : i === 1 ? '#D9D9D9' : i === 2 ? '#CD9B6A' : '#F3F1EA',
        rankColor: i === 0 ? '#17533A' : i === 1 ? '#374151' : i === 2 ? '#5B3A1E' : '#8A8577'
      })),
      regionalChips: [['matches', '경기수 순'], ['winrate', '승률 순'], ['wins', '승수 순'], ['name', '지역명 순']].map(([k, l]) => chip(st.regionalSort === k, l, () => this.setState({ regionalSort: k }))),
      regionalGroups: regionalGroups
    };
  }
}

// ── 상태 관리 / 마운트 ──
Object.assign(WhistleApp.prototype, {
  setState(update) {
    const patch = typeof update === 'function' ? update(this.state) : update;
    if (!patch) return;
    const next = { ...this.state, ...patch };
    const keys = new Set([...Object.keys(this.state), ...Object.keys(next)]);
    let changed = false;
    for (const k of keys) if (this.state[k] !== next[k]) { changed = true; break; }
    if (!changed) return;
    this.state = next;
    this.render();
  },

  mount(rootEl, templateEl) {
    this.root = rootEl;
    this.template = templateEl.content;
    this.render();
    if (this.componentDidMount) this.componentDidMount();
  },

  // ── 카카오지도: 다음 경기 구장을 경기 카드 안에 표시. 주소가 있으면 주소로, 없으면 구장 이름으로 찾는다. ──
  // 화면을 다시 그릴 때마다 #venueMap 자리가 새로 생기므로, 지도 본체(this._mapEl)는 한 번만 만들고 옮겨 붙인다.
  loadKakao() {
    if (this._kakaoReady) return this._kakaoReady;
    this._kakaoReady = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = `https://dapi.kakao.com/v2/maps/sdk.js?appkey=${KAKAO_MAP_API_KEY}&autoload=false&libraries=services`;
      s.onload = () => window.kakao.maps.load(resolve);
      s.onerror = () => reject(new Error('kakao sdk load failed'));
      document.head.appendChild(s);
    });
    return this._kakaoReady;
  },

  // 구장 좌표 찾기: 주소로 찾고, 안 되면 구장 이름으로 찾는다. 같은 구장은 한 번만 찾는다. 못 찾으면 null.
  // 지도 표시와 내비 연결 버튼이 같이 쓴다. 좌표를 처음 구하면 화면을 다시 그린다(내비 버튼 표시).
  findVenue(address, name) {
    const key = address + '|' + name;
    if (this._venue && this._venue.key === key) return this._venue.promise;
    const promise = this.loadKakao().then(() => new Promise(resolve => {
      const sv = window.kakao.maps.services;
      const ok = (result, status) => status === sv.Status.OK && result.length > 0;
      const done = result => resolve({ lat: Number(result[0].y), lng: Number(result[0].x) });
      const byName = () => {
        if (!name) { resolve(null); return; }
        new sv.Places().keywordSearch(name, (result, status) => { if (ok(result, status)) done(result); else resolve(null); });
      };
      if (!address) { byName(); return; }
      new sv.Geocoder().addressSearch(address, (result, status) => { if (ok(result, status)) done(result); else byName(); });
    })).catch(() => null).then(coord => {
      if (coord && this._venue && this._venue.key === key) {
        this._mapCoord = { key, lat: coord.lat, lng: coord.lng };
        if (this.state.isMobile) loadKakaoSdk().catch(() => {});
        this.setState({ tick: Date.now() });
      }
      return coord;
    });
    this._venue = { key, promise };
    return promise;
  },

  afterRender() {
    const slot = document.getElementById('venueMap');
    if (!slot) return;
    const address = slot.dataset.address || '';
    const name = slot.dataset.name || '';
    const key = address + '|' + name;
    // 지도를 못 찾았거나 못 불러온 구장은 자리를 숨긴다("지도 보기" 링크는 그대로 남는다)
    if (this._mapFail === key) { slot.style.display = 'none'; return; }
    if (!this._mapEl) {
      this._mapEl = document.createElement('div');
      this._mapEl.style.cssText = 'width:100%; height:100%;';
    }
    slot.appendChild(this._mapEl);
    this.findVenue(address, name).then(coord => {
      if (!coord) {
        this._mapFail = key;
        const cur = document.getElementById('venueMap');
        if (cur) cur.style.display = 'none';
        return;
      }
      const km = window.kakao.maps;
      const pos = new km.LatLng(coord.lat, coord.lng);
      if (!this._map) {
        this._map = new km.Map(this._mapEl, { center: pos, level: 4 });
        this._marker = new km.Marker({ map: this._map });
        this._info = new km.InfoWindow({});
      }
      this._map.relayout();
      this._map.setCenter(pos);
      if (this._mapKey === key) return;
      this._mapKey = key;
      this._marker.setPosition(pos);
      this._info.setContent(`<div style="padding:4px 8px; font-size:12px; font-weight:700; color:#17533A; white-space:nowrap;">${escapeHtml(name)}</div>`);
      this._info.open(this._map, this._marker);
    });
  },

  render() {
    if (this._rendering) { this._dirty = true; return; }
    this._rendering = true;
    try {
      const vals = this.renderVals();
      const frag = document.createDocumentFragment();
      renderNodes(frag, this.template.childNodes, vals);
      this.root.replaceChildren(frag);
      this.afterRender();
    } finally {
      this._rendering = false;
    }
    if (this._dirty) { this._dirty = false; this.render(); }
  }
});

const whistleApp = new WhistleApp();
whistleApp.mount(document.getElementById('app'), document.getElementById('dc-template'));
window.whistleApp = whistleApp;
