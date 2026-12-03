/* DashMate 앱 본체: 라우팅 + 화면 */
(function () {
  'use strict';
  const E = window.DashEngine, St = window.DashStore, U = window.DashUI;
  const { $, $$, esc, toast, openSheet, avatar, avatars, fmtDate, miniMap, locationPicker } = U;
  const S = St.state;
  const FAC = window.DASH_FACILITIES || [];
  const META = window.DASH_META || {};

  const KIND = { school: { label: '학교', color: '#64748B', emoji: '🏫' }, academy: { label: '학원', color: '#7C5CFF', emoji: '📚' }, etc: { label: '기타', color: '#F5A524', emoji: '📌' } };
  const SPORT_COLOR = { 농구: '#FF7A3D', 배드민턴: '#2F7CF6', 축구: '#12B886', 풋살: '#12B886', 탁구: '#B455F7', 수영: '#0CA6B8', 러닝: '#E64980', 스트레칭: '#8A91A3', 배구: '#F5A524', 테니스: '#84B814', 줄넘기: '#E64980', 족구: '#12B886' };
  const sportColor = (s) => SPORT_COLOR[s] || '#4A5164';
  const LEVEL = ['싫어요', '보통', '좋아요', '최애'];
  const GEO_LABEL = { osm: '', near: '📍 인근 추정', district: '📍 위치 미확인' };

  let route = 'home';
  let matchSub = 'rec'; // rec | fac
  let matchSport = '';
  let schedPerson = 'me';
  const REG = {}; // 제안 레지스트리

  // ───────────────────────── 공통 ─────────────────────────
  const effSettings = () => {
    const s = { ...S.settings };
    if (s.season === 'vacation') s.weekdayStart = '09:00';
    if (s.season === 'afterExam') s.maxMinutes = Math.min(120, s.maxMinutes + 30);
    return s;
  };
  const group = () => [S.me, ...St.selectedFriends()];
  const nowDate = () => new Date();

  let memo = { key: '', recs: [] };
  function getRecs(sport = '') {
    const sf = St.selectedFriends();
    const t5 = Math.floor(Date.now() / 300000);
    const key = JSON.stringify([S.me, sf, S.settings, t5, sport, Object.keys(S.geoFix).length]);
    if (memo.key === key) return memo.recs;
    const t0 = performance.now();
    const recs = E.recommend(S.me, sf, FAC, effSettings(), nowDate(), { sport });
    memo = { key, recs };
    console.debug('recommend', recs.length, 'candidates in', Math.round(performance.now() - t0), 'ms');
    return recs;
  }
  const groupsOf = (sport = '', limit = 24) => {
    const gs = E.groupProposals(getRecs(sport), limit);
    gs.forEach((g) => { g.key = `${g.best.window.day}-${g.best.window.start}-${g.best.window.end}-${g.best.people.join('_')}`; REG[g.key] = g; });
    return gs;
  };
  const todayIdx = () => (nowDate().getDay() + 6) % 7;
  const scoreOf = (p) => Math.min(99, Math.round(p.score));
  const nm = (id) => (St.byId(id) || {}).name || id;
  const peopleOf = (ids) => ids.map((id) => St.byId(id)).filter(Boolean);
  const fmtRange = (a, b) => `${E.fmt(a)}~${E.fmt(b)}`;

  function segBar(plan) {
    const tot = plan.segments.reduce((a, s) => a + s.minutes, 0);
    return `<div class="seg-bar">${plan.segments.map((s) => `<span style="flex:${s.minutes};background:${sportColor(s.sport)}">${E.SPORT_EMOJI[s.sport] || ''} ${s.sport} ${s.minutes}′</span>`).join('')}</div>`;
  }

  function slotCard(g, opts = {}) {
    const p = g.best, d = p.date, ppl = peopleOf(p.people);
    const isToday = p.window.day === todayIdx() && d.toDateString() === nowDate().toDateString();
    const maxIn = Math.max(...p.travel.map((t) => t.in));
    const approx = p.facility.geo !== 'osm';
    const others = ppl.filter((x) => x.id !== S.me.id).map((x) => x.name);
    return `<button class="card slot" data-act="open-prop" data-key="${g.key}">
      <div class="row1"><span class="when">${isToday ? '오늘' : fmtDate(d)} ${E.fmt(p.meet)}~${E.fmt(p.finish)}</span><span class="score">매칭 ${scoreOf(p)}점</span></div>
      <div class="what">${esc(p.facility.name)}<br><span style="color:var(--ink-2);font-weight:600">${others.length ? E.josa(others.join('·'), '이랑') + ' ' : '혼자 '}${esc(E.planText(p.plan))}</span></div>
      ${segBar(p.plan)}
      <div class="where">${avatars(ppl)} <span class="chip">🚶 ${approx ? '약 ' : ''}${maxIn}분</span> ${p.indoor === true ? '<span class="chip blue">🏠 실내</span>' : p.night ? '<span class="chip warn">🌙 야간</span>' : '<span class="chip free">🌤️ 일몰 전</span>'} ${GEO_LABEL[p.facility.geo] ? `<span class="chip">${GEO_LABEL[p.facility.geo]}</span>` : ''}</div>
    </button>`;
  }

  const emptyRecs = () => `<div class="card empty"><span class="em">🫥</span><b>지금 조건으로는 겹치는 틈새를 못 찾았어요</b><p class="muted" style="margin-top:6px">집·학원 위치를 정확히 입력했는지, 도보 반경(${S.settings.maxWalk}분)과 최소 운동 시간(${S.settings.minMinutes}분)을 조금 늘려 보세요. 친구를 줄이면 더 많은 조합이 나와요.</p><div class="row" style="justify-content:center;margin-top:12px"><button class="btn soft sm" data-act="go" data-r="me">설정 바꾸기</button><button class="btn soft sm" data-act="go" data-r="schedule">스케줄 보기</button></div></div>`;

  // ───────────────────────── 환영/온보딩 ─────────────────────────
  function welcome() {
    return `<div class="hero-wel">
      <div class="logo" style="font-size:22px"><i style="background:rgba(255,255,255,.25)">⚡</i> DashMate</div>
      <div><h1>학원 사이 틈새,<br>친구랑 한 판 뛰자</h1><p style="margin-top:10px">내 학교·학원 스케줄과 친구들의 빈 시간을 겹쳐서, 도보 15분 안 공공체육시설에서 같이 운동할 수 있게 짜 줘요.</p></div>
      <div class="feat"><span style="font-size:24px">🕒</span><div><b>시간 틈새 매칭</b><span>“수요일 18:40~19:30, 민준·서윤이랑 다 비어요”</span></div></div>
      <div class="feat"><span style="font-size:24px">📍</span><div><b>동선 맞춤 장소 추천</b><span>서울시 공공체육시설 ${META.count || FAC.length}곳 중 학원 앞에서 가장 가까운 곳</span></div></div>
      <div class="feat"><span style="font-size:24px">🤝</span><div><b>종목 자동 조율</b><span>“농구 30분 + 배드민턴 20분” 같은 절충안, PAPS 약점 보완까지</span></div></div>
      <div style="margin-top:auto;display:flex;flex-direction:column;gap:10px">
        <button class="btn white block" style="height:52px;font-size:16px" data-act="start-demo">Jane네 3명으로 바로 체험하기</button>
        <button class="btn ghost block" style="height:52px" data-act="start-new">내 정보로 시작하기</button>
        <p style="font-size:12px;opacity:.8;text-align:center">회원가입 없음 · 입력한 정보는 이 기기에만 저장돼요</p>
      </div></div>`;
  }

  // ───────────────────────── 홈 ─────────────────────────
  function timeline() {
    const t = todayIdx(), weekend = t >= 5, s = effSettings();
    const [dlo, dhi] = E.dayRange(s, t);
    const lo = weekend ? dlo : Math.min(dlo, 15 * 60), hi = Math.max(dhi, weekend ? dhi : 21 * 60 + 30);
    const pct = (m) => ((Math.min(Math.max(m, lo), hi) - lo) / (hi - lo)) * 100;
    const blocks = E.personBlocks(S.me, t, s).filter((b) => b.e > lo && b.s < hi);
    const wins = E.commonWindows(group(), t, s, null).filter((w) => w.end - w.start >= 20);
    const nowM = nowDate().getHours() * 60 + nowDate().getMinutes();
    let h = '<div class="tl">';
    blocks.forEach((b) => { h += `<div class="blk" style="left:${pct(b.s)}%;width:${pct(b.e) - pct(b.s)}%;background:${(KIND[b.kind] || KIND.etc).color}">${esc(b.title || KIND[b.kind].label)}</div>`; });
    wins.forEach((w) => { h += `<div class="free" style="left:${pct(w.start)}%;width:${pct(w.end) - pct(w.start)}%">${E.fmt(w.start)}<br>${w.end - w.start}분</div>`; });
    if (nowM > lo && nowM < hi) h += `<div style="position:absolute;top:0;bottom:0;left:${pct(nowM)}%;width:2px;background:var(--brand);z-index:3"></div>`;
    h += `</div><div class="tl-axis"><span>${E.fmt(lo)}</span><span>${E.fmt(Math.round((lo + hi) / 2 / 30) * 30)}</span><span>${E.fmt(hi)}</span></div>`;
    return h;
  }

  function upcomingPlans() {
    const today = new Date(); today.setHours(0, 0, 0, 0);
    return S.plans.filter((p) => new Date(p.dateISO) >= today).sort((a, b) => (a.dateISO + a.meet).localeCompare(b.dateISO + b.meet));
  }

  function neighborhoodStats() {
    if (!S.me.home) return '';
    const within = FAC.filter((f) => f.geo !== 'district' && E.walkMin(S.me.home, f) <= S.settings.maxWalk);
    const precise = within.filter((f) => f.geo === 'osm').length;
    const gu = nearestGu(S.me.home);
    const cnt = {}; FAC.forEach((f) => { cnt[f.gu] = (cnt[f.gu] || 0) + 1; });
    const rank = Object.entries(cnt).sort((a, b) => b[1] - a[1]).findIndex(([g]) => g === gu) + 1;
    return `<div class="card"><h2>🏘️ 우리 동네 체육시설</h2><p class="sub">내 집 도보 ${S.settings.maxWalk}분 안에 <b style="color:var(--ink)">${within.length}곳</b>${precise !== within.length ? ` (그중 ${within.length - precise}곳은 인근 추정)` : ''}</p>
      <div class="chips" style="margin-top:10px"><span class="chip brand">${gu} ${cnt[gu] || 0}곳</span><span class="chip">서울 25개 구 중 ${rank || '-'}위</span>${(function () { const sp = {}; within.forEach((f) => E.facilitySports(f).list.forEach((x) => { sp[x] = (sp[x] || 0) + 1; })); return Object.entries(sp).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k, v]) => `<span class="chip">${E.SPORT_EMOJI[k] || ''} ${k} ${v}</span>`).join(''); })()}</div>
      <p class="muted" style="margin-top:8px">출처: 서울시 공공체육시설 현황(2024년말), 문화체육관광부 전수조사</p></div>`;
  }
  function nearestGu(loc) {
    let best = null, bd = 1e9;
    Object.entries(window.DASH_GU || {}).forEach(([g, c]) => { const d = E.distKm(loc, { lat: c[0], lon: c[1] }); if (d < bd) { bd = d; best = g; } });
    return best;
  }

  function homeView() {
    const gs = groupsOf('', 30);
    const t = todayIdx();
    const nowD = nowDate();
    const today = gs.filter((g) => g.best.window.day === t && g.best.date.toDateString() === nowD.toDateString()).sort((a, b) => b.best.score - a.best.score);
    const hero = today[0] || gs[0];
    const rest = gs.filter((g) => g !== hero && g.best.window.day < 5).slice(0, 6).sort((x, y) => (x.best.date - y.best.date) || (x.best.meet - y.best.meet));
    const weekend = gs.filter((g) => g.best.window.day >= 5).slice(0, 2).sort((x, y) => (x.best.date - y.best.date) || (x.best.meet - y.best.meet));
    const sf = St.selectedFriends();
    let h = `<div class="topbar"><div class="logo"><i>⚡</i>DashMate</div><button class="icon-btn" data-act="notifs" aria-label="알림">🔔<span class="dot"></span></button></div>
    <div class="page">
      <div class="hello"><h1>${esc(S.me.name)}, ${nowD.getHours() < 12 ? '좋은 아침!' : nowD.getHours() < 18 ? '오늘도 수고했어' : '저녁 운동 어때?'} 👋</h1>
      <p>${fmtDate(nowD)} · ${sf.length ? `${esc(E.josa(sf.map((f) => f.name).join('·'), '와'))} 함께` : '친구를 선택하면 겹치는 시간을 찾아요'}</p></div>
      <div class="scroll-x" style="padding-top:0">${[['normal', '📘 평소'], ['afterExam', '🎉 시험 직후'], ['vacation', '🏖️ 방학']].map(([k, l]) => `<button class="chip ${S.settings.season === k ? 'on' : ''}" data-act="season" data-v="${k}">${l}</button>`).join('')}
      <button class="chip" data-act="go" data-r="friends">👥 친구 ${sf.length}/${S.friends.length}명 선택됨</button></div>`;

    if (hero) {
      const p = hero.best, isT = hero.best.date.toDateString() === nowD.toDateString();
      h += `<div class="hero"><div class="kicker">⚡ ${isT ? '오늘의 틈새' : '가장 가까운 틈새'} · 매칭 ${scoreOf(p)}점</div>
        <div class="big">${esc(E.headline(p, group(), S.me))}</div>
        <div class="meta"><span class="chip">${isT ? '오늘' : fmtDate(p.date)} ${fmtRange(p.meet, p.finish)}</span><span class="chip">🚶 최대 ${Math.max(...p.travel.map((x) => x.in))}분</span><span class="chip">👥 ${p.people.length}명</span>${p.indoor === true ? '<span class="chip">🏠 실내</span>' : ''}</div>
        <div class="cta"><button class="btn white" data-act="open-prop" data-key="${hero.key}">자세히 보기</button><button class="btn ghost" data-act="quick-confirm" data-key="${hero.key}">이걸로 정하기</button></div></div>`;
    } else h += emptyRecs();

    const ups = upcomingPlans();
    if (ups.length) {
      h += `<div class="sec-head"><h2>✅ 확정된 약속</h2></div><div class="list">${ups.map((pl) => planCard(pl)).join('')}</div>`;
    }

    h += `<div class="card"><div class="sec-head" style="padding:0"><h2>오늘 내 하루</h2><span class="chip free">초록 = 모두 비는 시간</span></div><div style="margin-top:10px">${timeline()}</div></div>`;

    if (rest.length) h += `<div class="sec-head"><h2>이번 주 틈새</h2><button class="link" data-act="go" data-r="match">전체 보기</button></div><div class="list">${rest.map((g) => slotCard(g)).join('')}</div>`;
    if (weekend.length) h += `<div class="sec-head"><h2>🏖️ 이번 주말</h2></div><div class="list">${weekend.map((g) => slotCard(g)).join('')}</div>`;
    h += neighborhoodStats();
    h += `</div>`;
    return h;
  }

  function planCard(pl) {
    const d = new Date(pl.dateISO);
    return `<div class="card" style="border:2px solid var(--free-soft)"><div class="row"><div class="grow"><div class="title">${fmtDate(d)} ${E.fmt(pl.meet)}~${E.fmt(pl.finish)}</div><div class="desc">${esc(pl.facilityName)} · ${esc(pl.text)}</div></div><button class="icon-btn" data-act="plan-del" data-id="${pl.id}" aria-label="약속 취소" style="width:32px;height:32px;font-size:14px">✕</button></div>
      <div class="row" style="margin-top:10px;flex-wrap:wrap">
        <button class="btn sm ${pl.arrivedAt ? 'soft' : 'primary'}" data-act="checkin" data-id="${pl.id}" data-kind="arrived">${pl.arrivedAt ? '✔ 도착 ' + pl.arrivedAt : '📍 도착했어요'}</button>
        <button class="btn sm ${pl.homeAt ? 'soft' : 'line'}" data-act="checkin" data-id="${pl.id}" data-kind="home">${pl.homeAt ? '✔ 귀가 ' + pl.homeAt : '🏠 집 도착'}</button>
        <button class="btn sm line" data-act="parent-msg" data-id="${pl.id}">👪 ${esc(S.settings.parent.name || '부모님')}께 알리기</button></div></div>`;
  }

  // ───────────────────────── 제안 상세 ─────────────────────────
  const mapLinks = (f) => `<a class="btn line sm" target="_blank" rel="noopener" href="https://map.kakao.com/link/search/${encodeURIComponent(f.name)}">카카오맵</a><a class="btn line sm" target="_blank" rel="noopener" href="https://map.naver.com/p/search/${encodeURIComponent(f.name)}">네이버지도</a><a class="btn line sm" target="_blank" rel="noopener" href="https://www.google.com/maps/search/?api=1&query=${f.lat},${f.lon}">구글맵</a>`;

  function proposalHtml(p, g, altIdx) {
    const ppl = peopleOf(p.people);
    const f = p.facility;
    // 구간별 시간표
    let t = p.meet; const steps = p.plan.segments.map((s) => { const r = `${E.fmt(t)} ${E.SPORT_EMOJI[s.sport] || ''} ${s.sport} ${s.minutes}분`; t += s.minutes; return r; });
    const reasons = E.explain(p, group().concat(ppl), S.me);
    const all = [g.best, ...g.alts];
    const alts = all.map((a, i) => [a, i]).filter(([a]) => a !== p);
    const approx = f.geo !== 'osm';
    return `
      <div class="card"><div class="muted">${fmtDate(p.date)} ${E.DAY_FULL[p.window.day]} · 매칭 ${scoreOf(p)}점</div>
        <h2 style="font-size:20px;line-height:1.35;margin:4px 0 12px">${esc(E.headline(p, group(), S.me))}</h2>
        ${segBar(p.plan)}
        <div class="chips" style="margin-top:10px">${steps.map((s) => `<span class="chip">${s}</span>`).join('')}</div>
        <div class="row" style="margin-top:10px">${avatars(ppl)}<span class="muted">${ppl.map((x) => esc(x.name)).join(' · ')}</span></div></div>
      <div class="card"><h2>🚶 이동 동선 ${approx ? '<span class="chip warn">위치 대략</span>' : ''}</h2>
        <div style="margin:10px 0">${miniMap({ facility: f, travels: p.travel, people: ppl })}</div>
        <div class="list">${p.travel.map((tr) => { const pe = St.byId(tr.id); return `<div class="row">${avatar(pe)}<div class="grow"><div class="title">${esc(pe.name)}</div><div class="desc">${esc(tr.from.label || '출발지')} → 시설 도보 ${approx ? '약 ' : ''}${tr.in}분 · 끝나고 ${esc(tr.to.label || '집')}까지 ${tr.out}분</div></div></div>`; }).join('')}</div>
        ${approx ? `<p class="muted" style="margin-top:8px">원자료(공공체육시설 현황)에는 좌표가 없어 이 시설의 위치는 ${f.geo === 'near' ? '비슷한 이름의 OSM 지점' : '자치구 중심'} 기준으로 추정했어요. 정확한 위치는 지도 앱에서 확인하세요.</p>` : ''}</div>
      <div class="card"><h2>🤖 이렇게 짰어요</h2><div class="list" style="margin-top:10px">${reasons.map((r) => `<div class="reason"><span class="ic">${r.icon}</span><span>${esc(r.text)}</span></div>`).join('')}</div></div>
      <div class="card"><h2>🏟️ ${esc(f.name)}</h2><dl class="kv" style="margin-top:10px"><dt>유형</dt><dd>${esc(f.type)} · ${esc(f.gu)}</dd><dt>종목</dt><dd>${f.sports.map((s) => `${E.SPORT_EMOJI[s] || ''}${s}`).join(' ')}</dd>${f.manager ? `<dt>관리주체</dt><dd>${esc(f.manager)}</dd>` : ''}${f.floor_m2 ? `<dt>연면적</dt><dd>${Math.round(f.floor_m2).toLocaleString()}㎡</dd>` : f.site_m2 ? `<dt>부지면적</dt><dd>${Math.round(f.site_m2).toLocaleString()}㎡</dd>` : ''}${f.built ? `<dt>준공</dt><dd>${f.built}년</dd>` : ''}</dl>
        <div class="notice" style="margin-top:10px"><span>⚠️</span><span>운영시간·대관·이용료는 공공데이터에 없어요. 가기 전에 시설에 꼭 확인하세요.</span></div>
        <div class="row" style="margin-top:10px;flex-wrap:wrap">${mapLinks(f)}</div></div>
      ${alts.length ? `<div class="card"><h2>다른 장소 후보</h2><div class="list" style="margin-top:10px">${alts.map(([a, i]) => `<button class="row" data-act="open-alt" data-key="${g.key}" data-i="${i}" style="text-align:left"><span class="chip brand">${scoreOf(a)}점</span><span class="grow"><span class="title">${esc(a.facility.name)}</span><span class="desc" style="display:block">${esc(E.planText(a.plan))} · 도보 최대 ${Math.max(...a.travel.map((x) => x.in))}분</span></span>›</button>`).join('')}</div></div>` : ''}
      <div class="row" style="flex-wrap:wrap"><button class="btn primary grow" data-act="confirm" data-key="${g.key}" data-alt="${altIdx}">이 약속 확정하기</button><button class="btn line" data-act="share-friends" data-key="${g.key}" data-alt="${altIdx}">친구에게 보내기</button><button class="btn line" data-act="share-parent" data-key="${g.key}" data-alt="${altIdx}">👪 부모님 안심</button></div>`;
  }
  const pickProp = (key, alt) => { const g = REG[key]; const all = [g.best, ...g.alts]; return { g, p: alt === '' || alt == null ? g.best : all[+alt] }; };
  function openProp(key, altIdx = '') {
    const { g, p } = pickProp(key, altIdx);
    // 대안 클릭 시: 표시 대상 p, 목록에서 제외되는 것도 p
    const sh = openSheet({ title: '매칭 상세', html: proposalHtml(p, g, altIdx) });
    return sh;
  }

  function planSummary(p) {
    return { id: St.uid(), dateISO: p.date.toISOString(), dayIdx: p.window.day, meet: p.meet, finish: p.finish, facilityId: p.facility.id, facilityName: p.facility.name, gu: p.facility.gu, people: p.people.map(nm), text: E.planText(p.plan), sunset: p.sunset, indoor: p.indoor, night: p.night, createdAt: Date.now() };
  }
  const shareText = (p) => `[DashMate] ${E.headline(p, group(), S.me)}\n📍 ${p.facility.name} (${p.facility.gu})\n⏰ ${fmtDate(p.date)} ${E.fmt(p.meet)}~${E.fmt(p.finish)}\n같이 갈 사람 👉 ${location.origin}${location.pathname}`;
  const withWho = (names) => (names.length ? `${E.josa(names.join('·'), '와')} 함께 ` : '혼자 ');
  const parentText = (p, extra = '') => {
    const home = p.finish + Math.max(...p.travel.map((t) => t.out));
    return `[DashMate 안심 알림]\n${S.me.name}이(가) ${fmtDate(p.date)} ${E.fmt(p.meet)}에 ${p.facility.name}(${p.facility.gu})에서 ${withWho(p.people.filter((i) => i !== S.me.id).map(nm))}${E.planText(p.plan)} 운동해요.\n귀가 예정 ${E.fmt(home)} · ${p.indoor === true ? '실내 시설' : `해지는 시각 ${E.fmt(p.sunset)}${p.night ? ' (해 진 뒤 야외, 조심해서 귀가)' : ''}`}${extra}`;
  };

  // ───────────────────────── 보내기(카카오톡 / 문자 / 공유 / 복사) ─────────────────────────
  const KK = window.DashKakao;
  const appUrl = () => location.origin + location.pathname;
  async function copyText(text, msg) {
    try { await navigator.clipboard.writeText(text); toast(msg || '복사했어요'); } catch (e) { prompt('아래 내용을 복사하세요', text); }
  }
  function sendSheet(text, { to = 'friend', title = '메시지 보내기', kakaoUrl, kakaoText } = {}) {
    const par = S.settings.parent, pn = par.name || '부모님';
    const key = S.settings.kakaoKey, phoneOk = KK.isMobile(par.phone);
    openSheet({
      title,
      html: `<div class="card"><div class="muted" style="font-weight:700;margin-bottom:6px">보낼 내용 (고쳐 써도 돼요)</div><textarea class="input" id="snd-text" style="height:150px;padding:10px;line-height:1.55">${esc(text)}</textarea></div>
        <div class="list">
          <button class="card row" id="snd-kakao" style="text-align:left"><span style="font-size:26px">💬</span><span class="grow"><span class="title">카카오톡으로 보내기</span><span class="desc" style="display:block">${key ? '카카오 연동됨 · 대화방/친구를 골라 보내요' : navigator.share ? '공유창에서 카카오톡을 골라요' : '내용을 복사하고 카카오톡을 열어요'}</span></span><span class="chip ${key ? 'free' : ''}">${key ? '연동' : '간편'}</span></button>
          ${to === 'parent' ? (phoneOk
            ? `<a class="card row" id="snd-sms" href="${KK.smsHref(par.phone, text)}" style="text-decoration:none;color:inherit"><span style="font-size:26px">📱</span><span class="grow"><span class="title">${esc(pn)}께 문자 보내기</span><span class="desc" style="display:block">${KK.maskPhone(par.phone)} · 번호와 내용이 채워진 문자 앱이 열려요</span></span></a>`
            : `<button class="card row" id="snd-nophone" style="text-align:left"><span style="font-size:26px">📱</span><span class="grow"><span class="title">${esc(pn)} 휴대폰 번호 등록하기</span><span class="desc" style="display:block">등록하면 문자로 바로 보낼 수 있어요</span></span></button>`) : ''}
          ${navigator.share ? '<button class="card row" id="snd-share" style="text-align:left"><span style="font-size:26px">📤</span><span class="grow"><span class="title">다른 앱으로 공유</span></span></button>' : ''}
          <button class="card row" id="snd-copy" style="text-align:left"><span style="font-size:26px">📋</span><span class="grow"><span class="title">복사하기</span></span></button>
        </div>
        ${key ? '<p class="muted">카카오 메시지는 본문 200자까지 보내져요. 더 긴 내용은 잘려요.</p>' : ''}`,
      onMount(api) {
        const el = api.el, ta = () => $('#snd-text', el).value;
        $('#snd-kakao', el).onclick = async () => {
          const msg = ta();
          if (key) {
            try { await KK.send(key, kakaoText || msg, kakaoUrl || appUrl()); toast('카카오톡 공유창을 열었어요'); } catch (e) { toast('카카오 오류: ' + e.message, 3500); }
          } else if (navigator.share) { try { await navigator.share({ text: msg }); } catch (e) { /* 취소 */ } }
          else { await copyText(msg, '복사했어요. 카카오톡 대화방에 붙여넣기 하세요'); if (/Android|iPhone|iPad/i.test(navigator.userAgent)) location.href = 'kakaotalk://'; }
        };
        const sms = $('#snd-sms', el); if (sms) sms.addEventListener('click', () => { sms.href = KK.smsHref(par.phone, ta()); });
        const np = $('#snd-nophone', el); if (np) np.onclick = () => { api.close(); route = 'me'; render(); setTimeout(() => { const i = $('[data-parent=phone]'); if (i) { i.scrollIntoView({ block: 'center' }); i.focus(); } }, 50); };
        const sh = $('#snd-share', el); if (sh) sh.onclick = async () => { try { await navigator.share({ text: ta() }); } catch (e) { /* 취소 */ } };
        $('#snd-copy', el).onclick = () => copyText(ta());
      },
    });
  }

  // ───────────────────────── 스케줄 ─────────────────────────
  const H0 = 7 * 60, H1 = 22 * 60, PX = 40;
  const yOf = (m) => ((Math.min(Math.max(m, H0), H1) - H0) / 60) * PX;

  function scheduleView() {
    const person = St.byId(schedPerson) || S.me;
    const s = effSettings(), g = group(), t = todayIdx();
    let cols = '';
    for (let d = 0; d < 7; d++) {
      const wins = E.commonWindows(g, d, s, null).filter((w) => w.end - w.start >= 20);
      cols += `<div class="col" data-act="grid-click" data-day="${d}" style="height:${(H1 - H0) / 60 * PX}px">${Array.from({ length: 15 }, (_, i) => `<div class="hl" style="top:${i * PX}px"></div>`).join('')}
        ${wins.map((w) => `<div class="c" style="top:${yOf(w.start)}px;height:${yOf(w.end) - yOf(w.start)}px">${w.end - w.start >= 40 ? `${w.end - w.start}분` : ''}</div>`).join('')}
        ${E.personBlocks(person, d, s).map((b) => `<div class="b" data-act="edit-block" data-id="${b.id}" style="top:${yOf(b.s)}px;height:${Math.max(18, yOf(b.e) - yOf(b.s))}px;background:${(KIND[b.kind] || KIND.etc).color}">${esc(b.title || KIND[b.kind].label)}<br>${b.start}</div>`).join('')}</div>`;
    }
    const axis = `<div class="axis" style="height:${(H1 - H0) / 60 * PX}px">${Array.from({ length: 15 }, (_, i) => `<span style="top:${i * PX}px">${H0 / 60 + i}</span>`).join('')}</div>`;
    const hd = ['<div class="hd"></div>', ...E.DAYS.map((x, i) => `<div class="hd ${i === t ? 'today' : ''} ${i >= 5 ? 'we' : ''}">${x}</div>`)].join('');
    return `<div class="topbar"><div class="logo">🗓️ 스케줄</div><button class="btn primary sm" data-act="add-block">+ 일정 추가</button></div>
      <div class="page">
        <div class="scroll-x" style="padding-top:0">${St.people().map((p) => `<button class="chip ${p.id === person.id ? 'on' : ''}" data-act="sched-person" data-id="${p.id}">${p.avatar} ${esc(p.name)}</button>`).join('')}</div>
        <div class="legend"><span><i style="background:${KIND.school.color}"></i>학교</span><span><i style="background:${KIND.academy.color}"></i>학원</span><span><i style="background:${KIND.etc.color}"></i>기타</span><span><i style="background:repeating-linear-gradient(135deg,#8be0c3,#8be0c3 3px,#d1f3e6 3px,#d1f3e6 6px);border:1px solid var(--free)"></i>${g.length > 1 ? g.map((x) => esc(x.name)).join('·') + ' 모두 빈 시간' : '내 빈 시간'}</span></div>
        <div class="wk">${hd}${axis}${cols}</div>
        <p class="muted">빈 칸을 누르면 일정이 추가돼요 · 일정을 누르면 수정/삭제 · ${s.weekdayStart} 이전·${s.curfew} 이후는 운동 시간에서 제외</p>
        <div class="row" style="flex-wrap:wrap">${person.blocks.some((b) => b.kind === 'school') ? '' : `<button class="btn soft sm" data-act="add-school">🏫 월~금 학교 시간표 자동 추가</button>`}<button class="btn line sm" data-act="clear-blocks">🗑️ ${esc(person.name)} 일정 모두 지우기</button></div>
      </div>`;
  }

  function blockEditor(person, block, defDay, defStart) {
    const b = block ? { ...block } : { id: St.uid(), day: defDay ?? 0, start: defStart || '17:00', end: '18:30', kind: 'academy', title: '', loc: null };
    const days = new Set([b.day]);
    const sh = openSheet({
      title: `${block ? '일정 수정' : '일정 추가'} · ${person.name}`,
      html: `<div class="form">
        <div class="seg" id="be-kind">${Object.entries(KIND).map(([k, v]) => `<button data-k="${k}" class="${b.kind === k ? 'on' : ''}">${v.emoji} ${v.label}</button>`).join('')}</div>
        <label class="f">이름<input class="input" id="be-title" value="${esc(b.title)}" placeholder="예) 수학학원, 영어학원, 피아노"></label>
        <div><div class="muted" style="margin-bottom:6px;font-weight:700">요일 ${block ? '' : '(여러 개 선택 가능)'}</div><div class="chips" id="be-days">${E.DAYS.map((x, i) => `<button class="chip ${days.has(i) ? 'on' : ''}" data-d="${i}">${x}</button>`).join('')}</div></div>
        <div class="grid2"><label class="f">시작<input class="input" type="time" step="300" id="be-s" value="${b.start}"></label><label class="f">끝<input class="input" type="time" step="300" id="be-e" value="${b.end}"></label></div>
        <label class="f">장소 (이동시간 계산에 쓰여요)<button class="input" id="be-loc" style="text-align:left;display:flex;align-items:center">${b.loc ? '📍 ' + esc(b.loc.label) : '장소 선택 (없으면 집 기준)'}</button></label>
        <div class="row">${block ? '<button class="btn danger" id="be-del">삭제</button>' : ''}<button class="btn primary grow" id="be-save">저장</button></div></div>`,
      onMount(api) {
        const el = api.el;
        $('#be-kind', el).onclick = (e) => { const k = e.target.closest('[data-k]'); if (!k) return; b.kind = k.dataset.k; $$('#be-kind button', el).forEach((x) => x.classList.toggle('on', x === k)); if (b.kind === 'school' && person.school && !b.loc) { b.loc = person.school; $('#be-loc', el).textContent = '📍 ' + person.school.label; if (!$('#be-title', el).value) $('#be-title', el).value = '학교'; } };
        $('#be-days', el).onclick = (e) => { const d = e.target.closest('[data-d]'); if (!d) return; const i = +d.dataset.d; if (block) { days.clear(); days.add(i); } else if (days.has(i) && days.size > 1) days.delete(i); else days.add(i); $$('#be-days .chip', el).forEach((x) => x.classList.toggle('on', days.has(+x.dataset.d))); };
        $('#be-loc', el).onclick = () => locationPicker({ title: '일정 장소', current: b.loc, onPick: (loc) => { b.loc = loc; $('#be-loc', el).textContent = '📍 ' + loc.label; } });
        const del = $('#be-del', el); if (del) del.onclick = () => { person.blocks = person.blocks.filter((x) => x.id !== b.id); St.save(); api.close(); render(); };
        $('#be-save', el).onclick = () => {
          const s = $('#be-s', el).value, e2 = $('#be-e', el).value;
          if (!s || !e2 || E.toMin(e2) <= E.toMin(s)) return toast('끝나는 시간이 시작보다 늦어야 해요');
          const title = $('#be-title', el).value.trim() || KIND[b.kind].label;
          if (block) { Object.assign(person.blocks.find((x) => x.id === b.id), { day: [...days][0], start: s, end: e2, kind: b.kind, title, loc: b.loc }); } else {
            [...days].forEach((d) => person.blocks.push({ id: St.uid(), day: d, start: s, end: e2, kind: b.kind, title, loc: b.loc || (b.kind === 'school' ? person.school : null) }));
          }
          St.save(); api.close(); render(); toast('저장했어요');
        };
      },
    });
  }

  // ───────────────────────── 매칭 ─────────────────────────
  function matchView() {
    const sf = St.selectedFriends();
    const sportOpts = E.SPORTS.filter((s) => FAC.some((f) => E.facilitySports(f).list.includes(s)));
    let h = `<div class="topbar"><div class="logo">🎯 매칭</div><div class="seg" style="width:170px"><button data-act="match-sub" data-v="rec" class="${matchSub === 'rec' ? 'on' : ''}">추천</button><button data-act="match-sub" data-v="fac" class="${matchSub === 'fac' ? 'on' : ''}">시설 탐색</button></div></div><div class="page">
      <div class="scroll-x" style="padding-top:0"><button class="chip ${matchSport === '' ? 'on' : ''}" data-act="sport-filter" data-v="">전체 종목</button>${sportOpts.map((s) => `<button class="chip ${matchSport === s ? 'on' : ''}" data-act="sport-filter" data-v="${s}">${E.SPORT_EMOJI[s] || ''} ${s}</button>`).join('')}</div>`;
    if (matchSub === 'rec') {
      const gs = groupsOf(matchSport, 30);
      h += `<div class="muted">${[S.me, ...sf].map((p) => esc(p.name)).join('·')} 기준 · 도보 ${S.settings.maxWalk}분 이내 · 최소 ${S.settings.minMinutes}분 · ${gs.length}개 제안</div>`;
      h += gs.length ? `<div class="list">${gs.map((g) => slotCard(g)).join('')}</div>` : emptyRecs();
    } else {
      h += facilityList();
    }
    return h + '</div>';
  }

  // 개방 시간 문자열 (학교 운동장 등). 자료에 없으면 '확인 필요'
  const openText = (f) => {
    if (f.hoursUnknown) return '개방시간 확인 필요(학교 문의)';
    if (!f.open) return '';
    const rg = (r) => r.map(([s, e]) => `${s}~${e}`).join(', ');
    const sameWe = JSON.stringify(f.open.sat) === JSON.stringify(f.open.sun);
    const parts = [];
    if (f.open.wd.length) parts.push(`평일 ${rg(f.open.wd)}`);
    if (sameWe && f.open.sat.length) parts.push(`주말 ${rg(f.open.sat)}`);
    else {
      if (f.open.sat.length) parts.push(`토 ${rg(f.open.sat)}`);
      if (f.open.sun.length) parts.push(`일 ${rg(f.open.sun)}`);
    }
    return parts.join(' · ') || '개방 안 함';
  };
  const facRow = (f, w) => `<button class="card row" data-act="fac" data-id="${f.id}" style="text-align:left;padding:12px 14px"><span class="ic" style="font-size:26px">${E.SPORT_EMOJI[f.sports[0]] || '🏟️'}</span><span class="grow"><span class="title">${esc(f.name)}</span><span class="desc" style="display:block">${esc(f.type)} · ${esc(f.gu)} · ${f.sports.slice(0, 3).join('/')}</span>${f.open || f.hoursUnknown ? `<span class="desc" style="display:block">🕒 ${esc(openText(f))}</span>` : ''}</span><span style="text-align:right">${w != null ? `<b>${f.geo === 'osm' ? '' : '약 '}${w}분</b>` : '<span class="chip warn">위치 미확인</span>'}<span class="muted" style="display:block">${f.indoor === true ? '실내' : f.indoor === false ? '야외' : ''}</span></span></button>`;
  function facilityList() {
    if (!S.me.home) return '<div class="card empty">먼저 내 집 위치를 입력해 주세요</div>';
    const sportOk = (f) => !matchSport || E.facilitySports(f).list.includes(matchSport);
    const located = FAC.filter((f) => f.geo !== 'district' && sportOk(f)).map((f) => ({ f, w: E.walkMin(S.me.home, f) })).filter((x) => x.w <= S.settings.maxWalk * 2).sort((a, b) => a.w - b.w);
    const gu = nearestGu(S.me.home);
    const unloc = FAC.filter((f) => f.geo === 'district' && f.gu === gu && sportOk(f));
    return `<div class="muted">내 집에서 도보 ${S.settings.maxWalk * 2}분 안 위치 확인된 시설 ${located.length}곳 (가까운 순)</div>
      <div class="list">${located.slice(0, 60).map(({ f, w }) => facRow(f, w)).join('') || '<div class="card empty">조건에 맞는 시설이 없어요</div>'}</div>
      ${unloc.length ? `<div class="sec-head"><h2>📍 ${esc(gu)} 위치 미확인 ${unloc.length}곳</h2></div><p class="muted" style="margin-top:-6px">공공데이터에 주소·좌표가 없어 추천에서는 빠졌어요. 시설을 눌러 위치를 보정하면 추천에 반영돼요.</p><div class="list">${unloc.slice(0, 40).map((f) => facRow(f, null)).join('')}</div>` : ''}`;
  }

  function openFacility(f) {
    const w = S.me.home && f.geo !== 'district' ? E.walkMin(S.me.home, f) : null;
    openSheet({
      title: f.name, html: `
      <div class="card"><div class="chips"><span class="chip brand">${esc(f.type)}</span><span class="chip">${esc(f.gu)}</span>${f.indoor === true ? '<span class="chip blue">실내</span>' : f.indoor === false ? '<span class="chip free">야외</span>' : ''}${GEO_LABEL[f.geo] ? `<span class="chip warn">${GEO_LABEL[f.geo]}</span>` : '<span class="chip free">📍 위치 확인됨</span>'}</div>
      <dl class="kv" style="margin-top:12px"><dt>종목</dt><dd>${f.sports.map((s) => `${E.SPORT_EMOJI[s] || ''}${s}`).join(' ')}</dd>${f.open || f.hoursUnknown ? `<dt>개방시간</dt><dd>${esc(openText(f))}</dd>` : ''}${f.source ? `<dt>자료</dt><dd>${esc(f.source)}</dd>` : ''}${w != null ? `<dt>내 집에서</dt><dd>도보 ${f.geo === 'osm' ? '' : '약 '}${w}분</dd>` : ''}${f.manager ? `<dt>관리주체</dt><dd>${esc(f.manager)}</dd>` : ''}${f.floor_m2 ? `<dt>연면적</dt><dd>${Math.round(f.floor_m2).toLocaleString()}㎡</dd>` : ''}${f.site_m2 ? `<dt>부지면적</dt><dd>${Math.round(f.site_m2).toLocaleString()}㎡</dd>` : ''}${f.built ? `<dt>준공</dt><dd>${f.built}년</dd>` : ''}</dl>
      <div class="row" style="margin-top:12px;flex-wrap:wrap">${mapLinks(f)}</div></div>
      ${f.geo !== 'osm' ? `<div class="card"><h2>위치가 정확하지 않아요</h2><p class="sub">공공체육시설 현황 원자료에는 주소·좌표가 없어요. 지도 앱에서 확인한 뒤 위치를 직접 보정하면 이동시간이 정확해져요(이 기기에만 저장).</p><button class="btn soft block" style="margin-top:10px" data-act="fix-geo" data-id="${f.id}">📍 위치 보정하기</button></div>` : ''}`,
    });
  }

  // ───────────────────────── 친구 ─────────────────────────
  function nextFree(p) {
    const s = effSettings(), t = todayIdx(), nowM = nowDate().getHours() * 60 + nowDate().getMinutes();
    for (let k = 0; k < 7; k++) {
      const d = (t + k) % 7;
      const w = E.commonWindows([p], d, s, k === 0 ? nowM : null).filter((x) => x.end - x.start >= 40)[0];
      if (w) return `${k === 0 ? '오늘' : E.DAYS[d] + '요일'} ${E.fmt(w.start)}부터 비어요`;
    }
    return '이번 주는 빈 시간이 거의 없어요';
  }

  function friendsView() {
    const code = St.encodeShare(S.me);
    return `<div class="topbar"><div class="logo">👥 친구</div><button class="btn primary sm" data-act="add-friend">+ 친구 추가</button></div><div class="page">
      <p class="muted">체크한 친구들과 겹치는 시간을 찾아요. 서버 없이도 쓸 수 있도록 <b>초대 코드</b>로 스케줄을 주고받아요.</p>
      <div class="list">${S.friends.map((f) => `<div class="card row"><input type="checkbox" class="toggle" data-act="toggle-friend" data-id="${f.id}" ${S.selected.includes(f.id) ? 'checked' : ''} aria-label="${esc(f.name)} 선택">${avatar(f, 'lg')}<div class="grow"><div class="title">${esc(f.name)}</div><div class="desc">${esc(nextFree(f))}</div><div class="desc">${esc(f.home ? '🏠 ' + f.home.label : '집 위치 미입력')} · ${Object.entries(f.prefs).filter(([, v]) => v >= 2).map(([k]) => k).slice(0, 3).join('·') || '선호 종목 미입력'}</div></div><button class="btn line sm" data-act="edit-person" data-id="${f.id}">수정</button></div>`).join('') || '<div class="card empty"><span class="em">🙋</span>아직 친구가 없어요. 초대 코드를 받아 추가해 보세요</div>'}</div>
      <div class="card"><h2>📨 내 초대 코드</h2><p class="sub">친구에게 보내면 내 스케줄·선호가 친구 앱에 들어가요. 집 위치는 약 100m 단위로만 공유돼요.</p>
        <textarea class="input" readonly style="height:64px;padding:8px;margin-top:10px;font-size:11px;word-break:break-all" id="my-code">${code}</textarea>
        <div class="row" style="margin-top:10px"><button class="btn primary grow" data-act="copy-code">코드 복사</button><button class="btn line" data-act="copy-link">초대 링크</button></div></div></div>`;
  }

  function addFriendSheet() {
    openSheet({
      title: '친구 추가', html: `<div class="form"><label class="f">친구에게 받은 초대 코드(또는 링크)<textarea class="input" id="fc" style="height:90px;padding:8px" placeholder="코드를 붙여넣기"></textarea></label><button class="btn primary" id="fc-ok">코드로 추가</button><div class="sep" style="margin:0"></div><p class="muted">친구가 앱이 없다면, 내가 대신 입력해 둘 수도 있어요.</p><button class="btn line" id="fc-new">직접 만들기</button></div>`,
      onMount(api) {
        $('#fc-ok', api.el).onclick = () => {
          try { const p = St.decodeShare($('#fc', api.el).value); S.friends.push(p); S.selected.push(p.id); St.save(); api.close(); render(); toast(`${p.name} 추가 완료!`); } catch (e) { toast('코드를 읽을 수 없어요'); }
        };
        $('#fc-new', api.el).onclick = () => { api.close(); const p = St.newPerson({ name: '친구' + (S.friends.length + 1), color: St.COLORS[(S.friends.length + 1) % 7], avatar: St.AVATARS[(S.friends.length + 1) % 7], home: S.me.home }); S.friends.push(p); S.selected.push(p.id); St.save(); personEditor(p); };
      },
    });
  }

  // ───────────────────────── 프로필 편집(공용) ─────────────────────────
  function personEditor(person, { onDone } = {}) {
    const d = JSON.parse(JSON.stringify(person));
    d.prefs = d.prefs || {}; d.paps = d.paps || {};
    const sportList = E.SPORTS.filter((s) => FAC.some((f) => E.facilitySports(f).list.includes(s)));
    const sportsHtml = () => sportList.map((s) => { const lv = d.prefs[s] != null ? d.prefs[s] : 1; return `<button class="sport" data-s="${s}" data-lv="${lv}"><span class="em">${E.SPORT_EMOJI[s] || ''}</span>${s}<span class="lv">${LEVEL[lv]}</span></button>`; }).join('');
    const papsHtml = () => E.PAPS.map((c) => `<div><div class="row" style="margin-bottom:6px"><b class="grow">${c}</b><span class="muted">${E.PAPS_TEST[c]}</span></div><div class="grade" data-c="${c}">${[1, 2, 3, 4, 5].map((g) => `<button data-g="${g}" class="${(d.paps[c] || 3) === g ? 'on' : ''}">${g}</button>`).join('')}</div></div>`).join('');
    openSheet({
      title: person.id === S.me.id ? '내 프로필' : `${person.name} 프로필`,
      html: `<div class="form">
        <label class="f">이름<input class="input" id="pe-name" value="${esc(d.name)}"></label>
        <div><div class="muted" style="font-weight:700;margin-bottom:6px">아바타</div><div class="chips" id="pe-av">${St.AVATARS.map((a, i) => `<button class="chip ${d.avatar === a ? 'on' : ''}" data-i="${i}" style="font-size:20px;padding:4px 10px">${a}</button>`).join('')}</div></div>
        <label class="f">집 위치<button class="input" id="pe-home" style="text-align:left">${d.home ? '🏠 ' + esc(d.home.label) : '집 위치 선택'}</button></label>
        <label class="f">학교 위치<button class="input" id="pe-school" style="text-align:left">${d.school ? '🏫 ' + esc(d.school.label) : '학교 위치 선택'}</button></label>
        <div><div class="muted" style="font-weight:700;margin-bottom:6px">운동 선호 (눌러서 바꿔요: 싫어요→보통→좋아요→최애)</div><div class="sport-grid" id="pe-sports">${sportsHtml()}</div></div>
        <div><div class="muted" style="font-weight:700;margin-bottom:2px">PAPS(학생건강체력평가) 등급</div><p class="muted" style="margin-bottom:8px">학교에서 받은 결과를 입력하세요. 1등급이 가장 좋고 4~5등급은 보완이 필요해요. 모르면 3등급 그대로 두세요.</p><div class="form" id="pe-paps">${papsHtml()}</div></div>
        <button class="btn primary" id="pe-save">저장</button></div>`,
      onMount(api) {
        const el = api.el;
        $('#pe-av', el).onclick = (e) => { const b = e.target.closest('[data-i]'); if (!b) return; d.avatar = St.AVATARS[+b.dataset.i]; d.color = St.COLORS[+b.dataset.i]; $$('#pe-av .chip', el).forEach((x) => x.classList.toggle('on', x === b)); };
        $('#pe-home', el).onclick = () => locationPicker({ title: '집 위치', current: d.home, onPick: (l) => { d.home = l; $('#pe-home', el).textContent = '🏠 ' + l.label; } });
        $('#pe-school', el).onclick = () => locationPicker({ title: '학교 위치', current: d.school, onPick: (l) => { d.school = l; $('#pe-school', el).textContent = '🏫 ' + l.label; } });
        $('#pe-sports', el).onclick = (e) => { const b = e.target.closest('[data-s]'); if (!b) return; const s = b.dataset.s; d.prefs[s] = ((d.prefs[s] != null ? d.prefs[s] : 1) + 1) % 4; $('#pe-sports', el).innerHTML = sportsHtml(); };
        $('#pe-paps', el).onclick = (e) => { const b = e.target.closest('[data-g]'); if (!b) return; d.paps[b.parentElement.dataset.c] = +b.dataset.g; $('#pe-paps', el).innerHTML = papsHtml(); };
        $('#pe-save', el).onclick = () => {
          d.name = $('#pe-name', el).value.trim() || person.name;
          if (!d.home) return toast('집 위치를 선택해 주세요');
          Object.assign(person, d); St.save(); api.close(); onDone ? onDone() : render(); toast('저장했어요');
        };
      },
    });
  }

  // ───────────────────────── 내 정보/설정 ─────────────────────────
  function meView() {
    const s = S.settings, me = S.me;
    const row = (label, inner) => `<div class="row" style="padding:6px 0"><span class="grow title">${label}</span>${inner}</div>`;
    return `<div class="topbar"><div class="logo">🙂 내 정보</div></div><div class="page">
      <div class="card"><div class="row">${avatar(me, 'lg')}<div class="grow"><div class="title" style="font-size:17px">${esc(me.name)}</div><div class="desc">🏠 ${esc(me.home ? me.home.label : '미입력')} · 🏫 ${esc(me.school ? me.school.label : '미입력')}</div></div><button class="btn soft sm" data-act="edit-person" data-id="${me.id}">수정</button></div>
        <div class="chips" style="margin-top:10px">${Object.entries(me.prefs).filter(([, v]) => v >= 2).map(([k, v]) => `<span class="chip brand">${E.SPORT_EMOJI[k] || ''} ${k}${v === 3 ? ' ♥' : ''}</span>`).join('') || '<span class="muted">선호 종목을 입력해 보세요</span>'}</div></div>
      <div class="card form"><h2>⚙️ 매칭 조건</h2>
        <div><div class="row"><b class="grow">도보 반경</b><span class="chip brand" id="v-walk">${s.maxWalk}분</span></div><input class="range" type="range" min="5" max="25" step="1" value="${s.maxWalk}" data-set="maxWalk" data-u="분"></div>
        <div><div class="row"><b class="grow">최소 운동 시간</b><span class="chip brand" id="v-min">${s.minMinutes}분</span></div><input class="range" type="range" min="20" max="60" step="5" value="${s.minMinutes}" data-set="minMinutes" data-u="분"></div>
        <div><div class="row"><b class="grow">최대 운동 시간</b><span class="chip brand" id="v-max">${s.maxMinutes}분</span></div><input class="range" type="range" min="40" max="150" step="10" value="${s.maxMinutes}" data-set="maxMinutes" data-u="분"></div>
        <div class="grid2"><label class="f">평일 학교 끝나는 시각<input class="input" type="time" value="${s.weekdayStart}" data-set="weekdayStart"></label><label class="f">평일 귀가 완료 시각<input class="input" type="time" value="${s.curfew}" data-set="curfew"></label></div>
        <div class="grid2"><label class="f">주말 시작<input class="input" type="time" value="${s.weekendStart}" data-set="weekendStart"></label><label class="f">주말 귀가 완료<input class="input" type="time" value="${s.weekendEnd}" data-set="weekendEnd"></label></div>
        <div><div class="muted" style="font-weight:700;margin-bottom:6px">시즌</div><div class="seg">${[['normal', '평소'], ['afterExam', '시험 직후'], ['vacation', '방학']].map(([k, l]) => `<button data-act="season" data-v="${k}" class="${s.season === k ? 'on' : ''}">${l}</button>`).join('')}</div><p class="muted" style="margin-top:6px">시험 직후: 한 번에 더 오래 · 방학: 학교 일정을 빼고 낮 시간까지 탐색</p></div></div>
      <div class="card form"><h2>👪 부모님 안심 알림</h2><p class="sub">약속을 확정하면 장소·시간·귀가 예정·일몰 시각이 담긴 메시지를 만들어요. ‘도착’, ‘집 도착’을 누르면 안심 메시지도 보낼 수 있어요.</p>
        <label class="f">부모님 호칭<input class="input" value="${esc(s.parent.name)}" placeholder="예) 엄마" data-parent="name"></label>
        <label class="f">부모님 휴대폰 번호 ${KK.isMobile(s.parent.phone) ? '<span class="chip free">등록됨</span>' : '<span class="chip">미등록</span>'}<input class="input" type="tel" inputmode="numeric" autocomplete="off" maxlength="13" value="${esc(KK.formatPhone(s.parent.phone))}" placeholder="010-0000-0000" data-parent="phone"></label>
        <p class="muted">번호는 이 기기에만 저장되고 친구 초대 코드에는 들어가지 않아요. 안심 메시지를 보낼 때 이 번호로 문자 앱이 열려요. 서버가 없어서 자동 발송은 하지 않아요.</p>
        <div class="row" style="flex-wrap:wrap"><button class="btn line sm" data-act="test-sms" ${KK.isMobile(s.parent.phone) ? '' : 'disabled'}>📱 테스트 문자 보내기</button>${KK.isMobile(s.parent.phone) ? `<a class="btn line sm" href="${KK.telHref(s.parent.phone)}">📞 전화 걸기</a>` : ''}</div></div>
      <div class="card form"><h2>💬 카카오톡 연동</h2>
        <p class="sub">안심 메시지·친구 초대·약속 공유를 카카오톡으로 보내요. 키를 넣으면 카카오링크로 대화방/친구를 골라 보내고, 비워 두면 폰의 공유창에서 카카오톡을 골라요.</p>
        <label class="f">카카오 JavaScript 키 <span class="chip ${s.kakaoKey ? 'free' : ''}" id="kk-status">${s.kakaoKey ? '입력됨' : '선택사항'}</span><input class="input" value="${esc(s.kakaoKey)}" placeholder="developers.kakao.com → 내 앱 → 앱 키" data-kakao="key" autocomplete="off" spellcheck="false"></label>
        <div class="row" style="flex-wrap:wrap"><button class="btn line sm" data-act="kakao-check">🔌 연결 확인</button><button class="btn soft sm" data-act="kakao-test">💬 테스트 메시지 보내기</button></div>
        <details><summary class="muted" style="cursor:pointer;font-weight:700">키 발급 방법</summary><ol class="muted" style="margin:8px 0 0;padding-left:18px"><li>developers.kakao.com에서 앱을 만들어요</li><li>[앱 설정 &gt; 플랫폼 &gt; Web]에 이 앱 주소(<b>${esc(location.origin)}</b>)를 등록해요</li><li>[앱 키]의 <b>JavaScript 키</b>를 위에 붙여넣어요</li></ol></details></div>
      <div class="card form"><h2>🔔 알림</h2>
        ${row('매일 저녁 “오늘 틈새” 알림', `<input class="toggle" type="checkbox" data-bool="notifyDaily" ${s.notifyDaily ? 'checked' : ''}>`)}
        ${row('금요일 밤 “주말 빈 시간” 알림', `<input class="toggle" type="checkbox" data-bool="notifyWeekend" ${s.notifyWeekend ? 'checked' : ''}>`)}
        <button class="btn line" data-act="notifs">알림 미리보기 · 권한 설정</button></div>
      <div class="card"><h2>📊 사용한 공공데이터</h2><div class="list" style="margin-top:10px">
        <div class="row"><span class="chip free">연동</span><div class="grow"><div class="title">서울시 공공체육시설 현황</div><div class="desc">서울 열린데이터광장 OA-1115 · ${META.baseYear || '2024년말'} 기준 · ${META.count || FAC.length}개 시설 · 위치확인 ${META.geoOsm || 0}곳 + 인근추정 ${META.geoNear || 0}곳</div></div></div>
        <div class="row"><span class="chip warn">구조 호환</span><div class="grow"><div class="title">전국 공공체육시설 현황</div><div class="desc">공공데이터포털 15119078 · 같은 문체부 전수조사 양식이라 같은 파서로 시·도 확장 가능 (파일 다운로드는 로그인 필요)</div></div></div>
        <div class="row"><span class="chip">예정</span><div class="grow"><div class="title">지역별 공공체육시설 보급현황</div><div class="desc">문화빅데이터플랫폼 · 지역 격차 지표로 연계 예정</div></div></div></div>
        <p class="muted" style="margin-top:10px">출처: 문화체육관광부·서울특별시 (공공누리 출처표시). 학교 운동장 개방·PAPS 원자료는 개인/학교 단위라 앱에서는 사용자가 입력한 PAPS 등급을 씁니다.</p></div>
      <div class="card form"><h2>🧰 데이터</h2><div class="row" style="flex-wrap:wrap"><button class="btn line sm" data-act="load-demo">Jane네 데모 불러오기</button><button class="btn danger sm" data-act="reset">모든 정보 지우기</button></div></div>
    </div>`;
  }

  // ───────────────────────── 알림 ─────────────────────────
  function notifPreviews() {
    const gs = groupsOf('', 30);
    const t = todayIdx();
    const nowD = nowDate();
    const today = gs.filter((g) => g.best.date.toDateString() === nowD.toDateString()).sort((a, b) => a.best.meet - b.best.meet)[0];
    const next = gs.filter((g) => g.best.window.day < 5)[0];
    const wk = gs.filter((g) => g.best.window.day >= 5).sort((a, b) => b.best.score - a.best.score)[0];
    const out = [];
    const pk = (g) => g.best;
    const msg = (g, when) => {
      const p = pk(g); const others = p.people.filter((i) => i !== S.me.id).map(nm);
      return `${when} ${E.fmt(p.meet)}에 ${others.length ? E.josa(others.join('·'), '이랑') + ' ' : ''}${p.facility.name}에서 ${E.planText(p.plan)} 어때요?`;
    };
    const g1 = today || next;
    if (g1) out.push({ time: '매일 오후 5:00', title: '⚡ 오늘 틈새 도착', body: msg(g1, g1 === today ? '오늘' : fmtDate(g1.best.date)), key: g1.key });
    if (wk) { const p = pk(wk); out.push({ time: '금요일 밤 9:00', title: '🏖️ 주말 빈 시간 찾았어요', body: `${E.DAY_FULL[p.window.day]} ${fmtRange(p.window.start, p.window.end)} ${p.people.length}명 모두 비어요. ${p.facility.name}에서 ${E.planText(p.plan)}`, key: wk.key }); }
    return out;
  }
  function openNotifs() {
    const list = notifPreviews();
    const perm = 'Notification' in window ? Notification.permission : 'unsupported';
    openSheet({
      title: '알림', html: `<p class="muted">서버 푸시는 앱 스토어 배포 단계에서 붙고, 지금은 아래처럼 어떤 알림이 가는지 미리 볼 수 있어요. 브라우저 알림을 허용하면 앱을 연 상태에서 테스트 알림을 받을 수 있어요.</p>
      <div class="list">${list.map((n) => `<button class="push" data-act="open-prop" data-key="${n.key}" style="text-align:left;width:100%"><span class="app-ic">⚡</span><span class="grow"><span class="t"><span>DashMate</span><span>${n.time}</span></span><b class="m" style="display:block">${esc(n.title)}</b><span class="m" style="font-weight:500">${esc(n.body)}</span></span></button>`).join('') || '<div class="empty">알림을 만들 틈새가 아직 없어요</div>'}</div>
      <button class="btn primary" data-act="notif-perm">${perm === 'granted' ? '🔔 테스트 알림 보내기' : '🔔 브라우저 알림 허용하고 테스트'}</button>`,
    });
  }
  async function testNotif() {
    if (!('Notification' in window)) return toast('이 브라우저는 알림을 지원하지 않아요');
    if (Notification.permission !== 'granted') { const r = await Notification.requestPermission(); if (r !== 'granted') return toast('알림 권한이 꺼져 있어요'); }
    const n = notifPreviews()[0];
    const title = n ? n.title : 'DashMate', body = n ? n.body : '알림이 켜졌어요';
    try { const reg = await navigator.serviceWorker.getRegistration(); if (reg) { reg.showNotification(title, { body, icon: 'icons/icon.svg' }); return; } } catch (e) { /* fallthrough */ }
    new Notification(title, { body });
  }

  // ───────────────────────── 렌더/라우팅 ─────────────────────────
  const TABS = [['home', '🏠', '홈'], ['schedule', '🗓️', '스케줄'], ['match', '🎯', '매칭'], ['friends', '👥', '친구'], ['me', '🙂', '내 정보']];
  function render() {
    const app = $('#app');
    if (!S.me || !S.onboarded) { app.innerHTML = welcome(); return; }
    const v = { home: homeView, schedule: scheduleView, match: matchView, friends: friendsView, me: meView }[route];
    const scroll = window.scrollY;
    app.innerHTML = v() + `<nav class="tabbar">${TABS.map(([r, ic, l]) => `<button data-act="go" data-r="${r}" class="${route === r ? 'on' : ''}"><span class="ic">${ic}</span>${l}</button>`).join('')}</nav>`;
    window.scrollTo(0, route === app.dataset.last ? scroll : 0);
    app.dataset.last = route;
  }

  const H = {
    go: (t) => { route = t.dataset.r; render(); },
    'start-demo': () => { window.DashDemo.load(); route = 'home'; render(); },
    'start-new': () => {
      S.me = St.newPerson({ id: 'me', name: '나', avatar: '🧒', color: St.COLORS[0] }); S.friends = []; S.selected = []; S.onboarded = false;
      personEditor(S.me, { onDone: () => { S.onboarded = true; S.me.blocks.length || null; St.save(); route = 'schedule'; render(); toast('이제 학교·학원 시간을 넣어 주세요'); } });
    },
    'load-demo': () => { window.DashDemo.load(); route = 'home'; render(); toast('Jane네 데모를 불렀어요'); },
    reset: () => { if (confirm('저장된 모든 정보를 지울까요?')) { St.reset(); location.hash = ''; location.reload(); } },
    season: (t) => { S.settings.season = t.dataset.v; St.save(); render(); },
    notifs: openNotifs,
    'notif-perm': testNotif,
    'open-prop': (t) => { if (!REG[t.dataset.key]) groupsOf('', 30); openProp(t.dataset.key); },
    'open-alt': (t) => { const g = REG[t.dataset.key]; const all = [g.best, ...g.alts]; const i = +t.dataset.i; const sh = $$('.sheet').pop(); const b = sh.querySelector('.sh-body'); b.innerHTML = proposalHtml(all[i], g, String(i)); b.scrollTop = 0; },
    confirm: (t) => { const { p } = pickProp(t.dataset.key, t.dataset.alt); S.plans.push(planSummary(p)); St.save(); U.closeTop(); render(); toast('약속 확정! 홈에서 부모님께 알릴 수 있어요'); },
    'quick-confirm': (t) => { const { p } = pickProp(t.dataset.key, ''); S.plans.push(planSummary(p)); St.save(); render(); toast('약속 확정!'); },
    'share-friends': (t) => { const { p } = pickProp(t.dataset.key, t.dataset.alt); sendSheet(shareText(p), { to: 'friend', title: '친구에게 보내기' }); },
    'share-parent': (t) => { const { p } = pickProp(t.dataset.key, t.dataset.alt); sendSheet(parentText(p), { to: 'parent', title: `${S.settings.parent.name || '부모님'}께 안심 알림` }); },
    'plan-del': (t) => { S.plans = S.plans.filter((p) => p.id !== t.dataset.id); St.save(); render(); },
    checkin: (t) => {
      const pl = S.plans.find((p) => p.id === t.dataset.id); if (!pl) return;
      const hm = nowDate().toTimeString().slice(0, 5);
      const kind = t.dataset.kind; if (kind === 'arrived') pl.arrivedAt = hm; else pl.homeAt = hm; St.save(); render();
      sendSheet(`[DashMate] ${S.me.name}: ${kind === 'arrived' ? `${pl.facilityName}에 도착했어요 (${hm})` : `집에 도착했어요 (${hm})`} 😊`, { to: 'parent', title: `${S.settings.parent.name || '부모님'}께 안심 메시지` });
    },
    'parent-msg': (t) => { const pl = S.plans.find((p) => p.id === t.dataset.id); if (!pl) return; const home = pl.finish + 10; sendSheet(`[DashMate 안심 알림]\n${S.me.name}이(가) ${fmtDate(new Date(pl.dateISO))} ${E.fmt(pl.meet)}에 ${pl.facilityName}(${pl.gu})에서 ${withWho(pl.people.filter((x) => x !== S.me.name))}${pl.text} 운동해요.\n귀가 예정 약 ${E.fmt(home)} · ${pl.indoor === true ? '실내 시설' : `해지는 시각 ${E.fmt(pl.sunset)}`}`, { to: 'parent', title: `${S.settings.parent.name || '부모님'}께 안심 알림` }); },
    'sched-person': (t) => { schedPerson = t.dataset.id; render(); },
    'add-block': () => blockEditor(St.byId(schedPerson) || S.me, null),
    'edit-block': (t, e) => { e.stopPropagation(); const p = St.byId(schedPerson) || S.me; const b = p.blocks.find((x) => x.id === t.dataset.id); if (b) blockEditor(p, b); },
    'grid-click': (t, e) => {
      if (e.target.closest('.b')) return;
      const r = t.getBoundingClientRect(); const m = H0 + Math.round(((e.clientY - r.top) / PX) * 12) * 5;
      const s = Math.floor(m / 30) * 30; blockEditor(St.byId(schedPerson) || S.me, null, +t.dataset.day, E.fmt(Math.min(s, 21 * 60)));
    },
    'add-school': () => {
      const p = St.byId(schedPerson) || S.me;
      for (let d = 0; d < 5; d++) p.blocks.push({ id: St.uid(), day: d, start: '08:40', end: '15:30', kind: 'school', title: '학교', loc: p.school });
      St.save(); render(); toast('월~금 학교 시간을 넣었어요 (필요하면 수정하세요)');
    },
    'clear-blocks': () => { const p = St.byId(schedPerson) || S.me; if (confirm(`${p.name}의 일정을 모두 지울까요?`)) { p.blocks = []; St.save(); render(); } },
    'match-sub': (t) => { matchSub = t.dataset.v; render(); },
    'sport-filter': (t) => { matchSport = t.dataset.v; render(); },
    fac: (t) => { const f = FAC.find((x) => x.id === t.dataset.id); if (f) openFacility(f); },
    'fix-geo': (t) => { const f = FAC.find((x) => x.id === t.dataset.id); locationPicker({ title: `${f.name} 위치 보정`, current: { label: f.name }, onPick: (l) => { S.geoFix[f.id] = { lat: l.lat, lon: l.lon }; Object.assign(f, { lat: l.lat, lon: l.lon, geo: 'osm' }); St.save(); U.closeTop(); render(); toast('위치를 보정했어요'); } }); },
    'toggle-friend': (t) => { const id = t.dataset.id; S.selected = t.checked ? [...new Set([...S.selected, id])] : S.selected.filter((x) => x !== id); St.save(); },
    'add-friend': addFriendSheet,
    'edit-person': (t) => { const p = St.byId(t.dataset.id); if (p) personEditor(p); },
    'test-sms': () => { const p = S.settings.parent; location.href = KK.smsHref(p.phone, `[DashMate] ${S.me.name}의 안심 알림 테스트예요. 이 문자가 보이면 설정이 끝난 거예요 😊`); },
    'kakao-check': async () => {
      const key = S.settings.kakaoKey; if (!key) return toast('JavaScript 키를 먼저 입력해 주세요');
      toast('카카오 SDK 확인 중…');
      try { await KK.init(key); toast('✅ 카카오 SDK를 불러왔어요. 키가 맞는지는 테스트 메시지로 확인해요', 3500); } catch (e) { toast('❌ ' + e.message, 3500); }
    },
    'kakao-test': () => sendSheet(`[DashMate] ${S.me.name}의 카카오톡 연동 테스트예요. 이 메시지가 보이면 성공! 😊`, { to: 'parent', title: '카카오톡 테스트' }),
    'copy-code': () => copyText(St.encodeShare(S.me), '코드를 복사했어요'),
    'copy-link': () => {
      const link = `${appUrl()}#join=${St.encodeShare(S.me)}`;
      sendSheet(`[DashMate] ${S.me.name}이(가) 같이 운동하자고 초대했어요! 아래 링크로 들어와 친구로 추가해요 👉\n${link}`, { to: 'friend', title: '친구 초대 링크 보내기', kakaoText: `${S.me.name}이(가) DashMate에서 같이 운동하자고 초대했어요! 버튼을 눌러 친구로 추가해요.`, kakaoUrl: link.length <= 1900 ? link : appUrl() });
      if (link.length > 1900) toast('링크가 길어 카카오에는 앱 주소만 담겨요. 코드 복사를 함께 보내 주세요', 4000);
    },
  };

  document.addEventListener('click', (e) => {
    const t = e.target.closest('[data-act]');
    if (!t || t.tagName === 'INPUT' && t.type === 'checkbox') return;
    const fn = H[t.dataset.act]; if (fn) fn(t, e);
  });
  document.addEventListener('change', (e) => {
    const t = e.target;
    if (t.dataset.act === 'toggle-friend') return H['toggle-friend'](t);
    if (t.dataset.set) { S.settings[t.dataset.set] = t.type === 'range' ? +t.value : t.value; St.save(); }
    if (t.dataset.bool) { S.settings[t.dataset.bool] = t.checked; St.save(); }
    if (t.dataset.parent === 'phone') {
      const v = t.value.trim();
      if (!v) { S.settings.parent.phone = ''; St.save(); return render(); }
      if (!KK.isMobile(v)) return toast('휴대폰 번호 형식이 아니에요 (예: 010-1234-5678)', 3000);
      S.settings.parent.phone = KK.digits(v); St.save(); t.value = KK.formatPhone(v); toast('부모님 번호를 저장했어요'); return render();
    }
    if (t.dataset.parent) { S.settings.parent[t.dataset.parent] = t.value; St.save(); }
    if (t.dataset.kakao === 'key') { S.settings.kakaoKey = t.value.trim(); St.save(); const st = $('#kk-status'); if (st) { st.textContent = S.settings.kakaoKey ? '입력됨' : '선택사항'; st.className = 'chip ' + (S.settings.kakaoKey ? 'free' : ''); } }
  });
  document.addEventListener('input', (e) => {
    const t = e.target;
    if (t.type === 'range' && t.dataset.set) { const lab = t.parentElement.querySelector('.chip'); if (lab) lab.textContent = `${t.value}${t.dataset.u || ''}`; }
  });

  // ───────────────────────── 부팅 ─────────────────────────
  function boot() {
    const had = St.load();
    // 예전 데모(현우) 저장본이 남아 있으면 Jane 데모로 교체
    if (had && S.me && /현우/.test(S.me.name)) window.DashDemo.load();
    // 사용자가 보정한 시설 위치 적용
    Object.entries(S.geoFix || {}).forEach(([id, g]) => { const f = FAC.find((x) => x.id === id); if (f) Object.assign(f, g, { geo: 'osm' }); });
    if (!had || !S.me) { S.onboarded = false; }
    const m = location.hash.match(/#join=(.+)$/);
    if (m && S.me && S.onboarded) {
      try { const p = St.decodeShare(m[1]); S.friends.push(p); S.selected.push(p.id); St.save(); toast(`${p.name}이(가) 친구로 추가됐어요`); } catch (e) { toast('초대 링크를 읽을 수 없어요'); }
      history.replaceState(null, '', location.pathname);
    }
    render();
    if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
  }
  window.DashApp = { render, getRecs, groupsOf, S };
  boot();
})();
