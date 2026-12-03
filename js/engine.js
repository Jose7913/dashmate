/* DashMate 매칭 엔진 — 의존성 없는 순수 JS (브라우저/테스트 공용)
 *
 * 파이프라인
 *  ① 시간 교집합   : 각자의 학교·학원 블록의 여집합 -> 친구들과 겹치는 빈 시간
 *  ② 동선 최적화   : 직전/직후 장소(학원·집) -> 공공체육시설 도보 시간, 도보 N분 반경 필터
 *  ③ 종목 조율     : 시설이 제공하는 종목 ∩ 모두의 선호 -> 단일 종목 또는 2종목 절충안
 *  ④ 체력 보완     : PAPS 등급이 낮은 요소를 공통으로 채우는 종목 가산점
 */
(function (root) {
  'use strict';

  const DAYS = ['월', '화', '수', '목', '금', '토', '일'];
  const DAY_FULL = ['월요일', '화요일', '수요일', '목요일', '금요일', '토요일', '일요일'];

  // ───────── 시간 유틸 ─────────
  const toMin = (s) => { const [h, m] = String(s).split(':').map(Number); return h * 60 + (m || 0); };
  const fmt = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  const fmtKo = (m) => { const h = Math.floor(m / 60), mm = m % 60; return mm ? `${h}시 ${mm}분` : `${h}시`; };
  const ceil5 = (m) => Math.ceil(m / 5) * 5;
  const floor5 = (m) => Math.floor(m / 5) * 5;

  // 해지는 시각(서울 근사). 동지 약 17:20, 하지 약 19:56
  function sunsetMin(date) {
    const start = new Date(date.getFullYear(), 0, 0);
    const doy = Math.floor((date - start) / 86400000);
    return Math.round(1118 + 78 * Math.cos((2 * Math.PI * (doy - 172)) / 365));
  }

  // 요일 인덱스(0=월) -> 다음 해당 요일의 실제 날짜 (오늘 포함)
  function dateForDay(dayIdx, now) {
    const todayIdx = (now.getDay() + 6) % 7;
    const delta = (dayIdx - todayIdx + 7) % 7;
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + delta);
    return d;
  }

  // ───────── 거리/도보 ─────────
  function distKm(a, b) {
    const R = 6371, rad = Math.PI / 180;
    const dLat = (b.lat - a.lat) * rad, dLon = (b.lon - a.lon) * rad;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
  }
  // 직선거리 × 1.3(우회계수) ÷ 중학생 보행속도 4.8km/h
  const walkMin = (a, b) => Math.max(1, Math.round((distKm(a, b) * 1.3) / 4.8 * 60));

  // ───────── 종목/체력 메타 ─────────
  const SPORTS = ['축구', '풋살', '농구', '배드민턴', '탁구', '배구', '족구', '테니스', '야구', '러닝', '줄넘기', '수영', '롤러·인라인', '클라이밍', '스케이트보드', '핸드볼', '근력운동', '검도', '태권도'];
  const SPORT_EMOJI = { 축구: '⚽', 풋살: '⚽', 농구: '🏀', 배드민턴: '🏸', 탁구: '🏓', 배구: '🏐', 족구: '🦶', 테니스: '🎾', 야구: '⚾', 러닝: '🏃', 줄넘기: '🪢', 수영: '🏊', '롤러·인라인': '🛼', 클라이밍: '🧗', 스케이트보드: '🛹', 핸드볼: '🤾', 근력운동: '💪', 검도: '🥋', 태권도: '🥋', 유도: '🥋', 스트레칭: '🧘', 다목적: '🏟️' };
  // 종목이 정해지지 않은 '다목적' 시설에서 가능하다고 가정하는 활동(현장 확인 필요)
  const MULTI_EXPAND = ['풋살', '농구', '러닝', '줄넘기'];
  // 최소 의미 있는 세션 길이(분)
  const MIN_SESSION = { 수영: 50, 야구: 60, 축구: 40, 테니스: 40, 클라이밍: 30 };

  const PAPS = ['심폐지구력', '근력·근지구력', '유연성', '순발력', '체지방(비만)'];
  const PAPS_TEST = { 심폐지구력: '왕복오래달리기', '근력·근지구력': '윗몸말아올리기·팔굽혀펴기', 유연성: '앉아윗몸앞으로굽히기', 순발력: '제자리멀리뛰기', '체지방(비만)': 'BMI·체지방률' };
  // 종목 -> 체력요소 기여도(0~3). 앱 설계자가 정한 휴리스틱(공식 PAPS 지표 아님)
  const FIT = {
    축구: [3, 1, 0, 2, 3], 풋살: [3, 1, 0, 2, 3], 농구: [3, 2, 0, 3, 3], 배드민턴: [2, 1, 1, 3, 2], 탁구: [1, 0, 0, 2, 1],
    배구: [1, 1, 0, 3, 1], 족구: [2, 1, 0, 2, 2], 테니스: [2, 1, 0, 2, 2], 야구: [1, 1, 0, 2, 1], 러닝: [3, 0, 0, 1, 3],
    줄넘기: [3, 1, 0, 3, 3], 수영: [3, 2, 1, 1, 3], '롤러·인라인': [2, 1, 1, 1, 2], 클라이밍: [2, 3, 2, 1, 2],
    스케이트보드: [1, 1, 0, 1, 1], 핸드볼: [2, 2, 0, 2, 2], 근력운동: [1, 3, 0, 1, 2], 검도: [2, 2, 0, 2, 2], 태권도: [2, 2, 2, 2, 2], 유도: [2, 3, 1, 2, 2],
    스트레칭: [0, 0, 3, 0, 0],
  };

  // ───────── ① 시간 교집합 ─────────
  function dayRange(settings, dayIdx) {
    const weekend = dayIdx >= 5;
    const s = toMin(weekend ? settings.weekendStart : settings.weekdayStart);
    const e = toMin(weekend ? settings.weekendEnd : settings.curfew);
    return [s, e];
  }

  function personBlocks(person, dayIdx, settings) {
    return (person.blocks || [])
      .filter((b) => b.day === dayIdx)
      .filter((b) => !(settings.season === 'vacation' && b.kind === 'school'))
      .map((b) => ({ ...b, s: toMin(b.start), e: toMin(b.end) }))
      .sort((a, b) => a.s - b.s);
  }

  function freeIntervals(person, dayIdx, settings, lo, hi) {
    let cur = lo;
    const out = [];
    for (const b of personBlocks(person, dayIdx, settings)) {
      if (b.e <= lo || b.s >= hi) continue;
      if (b.s > cur) out.push([cur, Math.min(b.s, hi)]);
      cur = Math.max(cur, b.e);
    }
    if (cur < hi) out.push([cur, hi]);
    return out.filter(([a, b]) => b > a);
  }

  function intersect(A, B) {
    const out = [];
    let i = 0, j = 0;
    while (i < A.length && j < B.length) {
      const s = Math.max(A[i][0], B[j][0]), e = Math.min(A[i][1], B[j][1]);
      if (e > s) out.push([s, e]);
      if (A[i][1] < B[j][1]) i++; else j++;
    }
    return out;
  }

  function anchorAt(person, dayIdx, settings, t, dir) {
    // dir=-1: t 직전에 끝난 일정 장소 / dir=+1: t 직후 시작하는 일정 장소 / 멀면 집
    const bl = personBlocks(person, dayIdx, settings);
    const home = { ...person.home, label: '집', kind: 'home' };
    if (dir < 0) {
      const prev = bl.filter((b) => b.e <= t).sort((a, b) => b.e - a.e)[0];
      if (prev && t - prev.e <= 90) return { ...(prev.loc || person.home), label: prev.title || prev.loc?.label, kind: prev.kind, at: prev.e };
      return home;
    }
    const next = bl.filter((b) => b.s >= t).sort((a, b) => a.s - b.s)[0];
    if (next && next.s - t <= 90) return { ...(next.loc || person.home), label: next.title || next.loc?.label, kind: next.kind, at: next.s };
    return home;
  }

  function commonWindows(people, dayIdx, settings, minStart) {
    let [lo, hi] = dayRange(settings, dayIdx);
    if (minStart != null) lo = Math.max(lo, minStart);
    if (hi - lo < 20) return [];
    let acc = null;
    for (const p of people) {
      const f = freeIntervals(p, dayIdx, settings, lo, hi);
      acc = acc ? intersect(acc, f) : f;
    }
    return (acc || []).map(([s, e]) => ({ day: dayIdx, start: s, end: e }));
  }

  // ───────── ③ 종목 조율 ─────────
  function facilitySports(f) {
    const set = new Set();
    let uncertain = false;
    for (const s of f.sports || []) {
      if (s === '다목적') { MULTI_EXPAND.forEach((x) => set.add(x)); uncertain = true; } else set.add(s);
    }
    return { list: [...set], uncertain };
  }

  const prefOf = (p, s) => (p.prefs && p.prefs[s] != null ? p.prefs[s] : 1);

  function papsWeakness(people) {
    // 요소별 약점도 0~1 (등급 3=0, 5=1), 그룹 평균
    return PAPS.map((c) => {
      const v = people.map((p) => Math.max(0, ((p.paps && p.paps[c]) || 3) - 3) / 2);
      return v.reduce((a, b) => a + b, 0) / v.length;
    });
  }
  const fitScore = (sport, weak) => {
    const f = FIT[sport]; if (!f) return 0;
    let tot = 0, wsum = 0;
    for (let i = 0; i < weak.length; i++) { tot += weak[i] * f[i] / 3; wsum += weak[i]; }
    return wsum > 0 ? tot / wsum : 0; // 0~1
  };

  function planSports(people, avail, minutes, weak, opts = {}) {
    const wantStretch = weak[2] >= 0.5 && minutes >= 45;
    const stretch = wantStretch ? 10 : 0;
    const play = minutes - stretch;
    // 한 명이라도 '싫어요(0)'인 종목은 제외
    const ok = avail.filter((s) => people.every((p) => prefOf(p, s) > 0) && play >= (MIN_SESSION[s] || 25));
    const sat = (segs) => {
      const per = people.map((p) => segs.reduce((a, g) => a + prefOf(p, g.sport) * g.minutes, 0) / play);
      const mn = Math.min(...per), mean = per.reduce((a, b) => a + b, 0) / per.length;
      const fit = segs.reduce((a, g) => a + fitScore(g.sport, weak) * g.minutes, 0) / play;
      return { per, mn, mean, fit, score: 0.6 * mn + 0.4 * mean + 0.5 * fit };
    };
    const cands = [];
    for (const s of ok) cands.push({ segs: [{ sport: s, minutes: play }], kind: 'single' });
    for (let i = 0; i < ok.length; i++) for (let j = i + 1; j < ok.length; j++) {
      for (const r of [0.5, 0.6]) {
        const a = floor5(play * r), b = play - a;
        if (play < 45 || a < 20 || b < 20) continue;
        // 더 선호가 높은(그룹 합) 종목을 앞에 둠
        const sum = (s) => people.reduce((x, p) => x + prefOf(p, s), 0);
        const [first, second] = sum(ok[i]) >= sum(ok[j]) ? [ok[i], ok[j]] : [ok[j], ok[i]];
        cands.push({ segs: [{ sport: first, minutes: a }, { sport: second, minutes: b }], kind: 'combo' });
      }
    }
    if (!cands.length) return null;
    cands.forEach((c) => { c.sat = sat(c.segs); });
    // 절충안은 단일 최선보다 눈에 띄게(+0.2) 좋을 때만 (모두가 만족하는 단일 종목이 있으면 그걸 우선)
    const bestSingle = cands.filter((c) => c.kind === 'single').sort((a, b) => b.sat.score - a.sat.score)[0];
    const bestCombo = cands.filter((c) => c.kind === 'combo').sort((a, b) => b.sat.score - a.sat.score)[0];
    let pick = bestSingle || bestCombo;
    if (bestSingle && bestCombo && bestCombo.sat.score > bestSingle.sat.score + 0.2) pick = bestCombo;
    const segs = pick.segs.slice();
    if (stretch) segs.push({ sport: '스트레칭', minutes: stretch, extra: true });
    return { segments: segs, kind: pick.kind, sat: pick.sat, stretch: !!stretch };
  }

  // ───────── ②④ 후보 생성/점수 ─────────
  function nearbyFacilities(person, facilities, settings) {
    // 집·학교·학원 중 한 곳이라도 도보 반경 안에 있는 시설 id 집합 (사전 필터)
    const anchors = [person.home, person.school, ...(person.blocks || []).map((b) => b.loc)].filter((x) => x && x.lat);
    return new Set(facilities.filter((f) => anchors.some((a) => walkMin(a, f) <= settings.maxWalk)).map((f) => f.id));
  }

  // 개방 시간이 정해진 시설(학교 운동장 등)은 그 시간과 겹치는 구간만 후보로 사용
  function openWindows(f, win, minLen) {
    if (!f.open) return [win];
    const key = win.day === 5 ? 'sat' : win.day === 6 ? 'sun' : 'wd';
    const out = [];
    for (const [a, b] of f.open[key] || []) {
      const s = Math.max(win.start, toMin(a)), e = Math.min(win.end, toMin(b));
      if (e - s >= minLen) out.push({ day: win.day, start: s, end: e });
    }
    return out;
  }

  function anchorsFor(group, w, settings) {
    return group.map((p) => ({
      prev: anchorAt(p, w.day, settings, w.start, -1),
      next: anchorAt(p, w.day, settings, w.end, +1),
    }));
  }

  function evaluate(group, win, date, facilities, settings, weak) {
    const out = [];
    const sunset = sunsetMin(date);
    const memo = new Map();
    const anchorsOf = (w) => {
      const k = `${w.start}-${w.end}`;
      if (!memo.has(k)) memo.set(k, anchorsFor(group, w, settings));
      return memo.get(k);
    };
    for (const f of facilities) {
      for (const w of openWindows(f, win, settings.minMinutes)) {
        const anchors = anchorsOf(w);
        const ins = [], outs = [];
        let reject = false;
        for (let i = 0; i < group.length; i++) {
          const a = walkMin(anchors[i].prev, f), b = walkMin(f, anchors[i].next);
          if (a > settings.maxWalk || b > settings.maxWalk) { reject = true; break; }
          ins.push(a); outs.push(b);
        }
        if (reject) continue;
        const meet = ceil5(w.start + Math.max(...ins));
        const finish = floor5(w.end - Math.max(...outs));
        const night = f.indoor !== true && finish > sunset + 30;
        // 야외(또는 실내 여부 불명) 시설은 일몰+30분 이후면 '야간'으로 표시하고 감점
        const usable = Math.min(finish - meet, settings.maxMinutes);
        if (usable < settings.minMinutes) continue;
        const fs = facilitySports(f);
        const plan = planSports(group, fs.list, usable, weak);
        if (!plan) continue;

        const timeS = Math.min(usable, 90) / 90 * 22;
        const maxIn = Math.max(...ins), maxOut = Math.max(...outs);
        const walkS = (1 - (maxIn + maxOut) / (2 * settings.maxWalk)) * 22;
        const fairS = plan.sat.score / 3.5 * 38;
        const fitS = plan.sat.fit * 8;
        const safeS = f.indoor === true ? 10 : night ? 0 : 7;
        const geoPen = f.geo === 'osm' ? 0 : f.geo === 'near' ? 2 : 8;
        const uncertainPen = fs.uncertain ? 3 : 0;
        const score = timeS + walkS + fairS + fitS + safeS - geoPen - uncertainPen + (group.length - 1) * 18;
        out.push({
          facility: f, window: w, date, meet, finish: meet + usable, usable,
          people: group.map((p) => p.id), plan,
          travel: group.map((p, i) => ({ id: p.id, in: ins[i], out: outs[i], from: anchors[i].prev, to: anchors[i].next })),
          sunset, night, indoor: f.indoor, uncertain: fs.uncertain,
          score: Math.round(score * 10) / 10,
          parts: { time: timeS, walk: walkS, fair: fairS, fit: fitS, safe: safeS },
        });
      }
    }
    return out;
  }

  function subsets(arr) {
    const res = [];
    const n = arr.length;
    for (let m = 1; m < (1 << n); m++) res.push(arr.filter((_, i) => m & (1 << i)));
    return res.sort((a, b) => b.length - a.length);
  }

  /**
   * recommend(state, facilities, opts)
   *  state.me, state.friends(선택된 친구), state.settings
   *  opts.now: Date, opts.facilities
   */
  function recommend(me, friends, facilities, settings, now = new Date(), opts = {}) {
    const everyone = [me, ...friends];
    const nowMin = now.getHours() * 60 + now.getMinutes();
    const todayIdx = (now.getDay() + 6) % 7;
    // 사전 필터: 최소 한 명이 접근 가능한 시설만 남겨 속도 확보
    const near = new Set();
    everyone.forEach((p) => nearbyFacilities(p, facilities, settings).forEach((id) => near.add(id)));
    // 좌표를 모르는(자치구 단위) 시설은 이동시간을 약속할 수 없어 추천에서 제외 — 사용자가 위치를 보정하면 포함
    // 개방시간을 모르는 시설(hoursUnknown)과 위치 미확인 시설은 추천에서 제외
    const pool = facilities.filter((f) => f.geo !== 'district' && !f.hoursUnknown && near.has(f.id) && (!opts.sport || facilitySports(f).list.includes(opts.sport)));
    const all = [];
    const groups = subsets(friends).map((s) => [me, ...s]).concat([[me]]);
    for (let d = 0; d < 7; d++) {
      const date = dateForDay(d, now);
      const minStart = d === todayIdx ? nowMin + 10 : null;
      for (const g of groups) {
        const wins = commonWindows(g, d, settings, minStart);
        for (const w of wins) {
          if (w.end - w.start < settings.minMinutes) continue;
          const weak = papsWeakness(g);
          for (const ev of evaluate(g, w, date, pool, settings, weak)) all.push(ev);
        }
      }
    }
    // 같은 날·같은 시작 창에 대해 가장 많은 친구가 함께하는 안 우선 -> 점수순
    all.sort((a, b) => b.score - a.score);
    return all;
  }

  // 결과를 (요일, 인원 구성, 시간 창) 기준으로 묶어 대표안 + 대안 구성
  function groupProposals(all, limit = 12) {
    const byKey = new Map();
    for (const p of all) {
      const k = `${p.window.day}|${p.window.start}|${p.window.end}|${p.people.join(',')}`;
      if (!byKey.has(k)) byKey.set(k, { best: p, alts: [] });
      else if (byKey.get(k).alts.length < 3) byKey.get(k).alts.push(p);
    }
    // 같은 날 같은 인원이 겹치는 시간창이 여러 개면 최고점 1~2개만
    let list = [...byKey.values()].sort((a, b) => b.best.score - a.best.score);
    // 친구와 함께하는 제안이 충분하면 '혼자' 제안은 숨김
    if (list.filter((g) => g.best.people.length > 1).length >= 3) list = list.filter((g) => g.best.people.length > 1);
    const perDay = {};
    const out = [];
    for (const g of list) {
      const key = `${g.best.window.day}|${g.best.people.length}`;
      perDay[key] = (perDay[key] || 0) + 1;
      if (perDay[key] > 2) continue;
      out.push(g);
      if (out.length >= limit) break;
    }
    return out;
  }

  // ───────── 문장 생성(설명) ─────────
  const nameOf = (people, id) => (people.find((p) => p.id === id) || {}).name || id;
  function planText(plan) {
    return plan.segments.map((s) => `${s.sport} ${s.minutes}분`).join(' + ');
  }
  function headline(p, people, me) {
    const others = p.people.filter((id) => id !== me.id).map((id) => nameOf(people, id));
    const day = DAY_FULL[p.window.day];
    return `${day} ${fmt(p.meet)}, ${p.facility.name}, ${others.length ? `${josa(others.join('·'), '이랑')} ` : ''}${planText(p.plan)}`;
  }
  function josa(name, type) {
    // 받침 유무에 따라 조사 선택: 이랑/랑, 와/과, 이/가, 은/는
    const ch = name.charCodeAt(name.length - 1);
    const has = ch >= 0xac00 && ch <= 0xd7a3 && (ch - 0xac00) % 28 !== 0;
    const map = { '이랑': ['이랑', '랑'], '와': ['과', '와'], '이': ['이', '가'], '은': ['은', '는'], '을': ['을', '를'] };
    const m = map[type];
    return m ? name + (has ? m[0] : m[1]) : name;
  }

  function explain(p, people, me) {
    const R = [];
    const names = p.people.map((id) => nameOf(people, id));
    const w = p.window;
    R.push({ icon: '🕒', text: `${names.join('·')} 모두 ${DAY_FULL[w.day]} ${fmt(w.start)}~${fmt(w.end)}에 비어 있어요. 이동시간을 빼면 ${p.usable}분 운동할 수 있어요.` });
    R.push({ icon: '🚶', text: '도보 ' + p.travel.map((t) => `${nameOf(people, t.id)} ${t.in}분`).join(' · ') + ` (집/학원 → 시설). 돌아갈 때는 ${p.travel.map((t) => `${nameOf(people, t.id)} ${t.out}분`).join(' · ')}.` });
    const planPlay = p.plan.segments.filter((s) => !s.extra);
    if (p.plan.kind === 'combo') {
      const likes = (s) => p.people.filter((id) => (people.find((x) => x.id === id).prefs || {})[s] >= 2).map((id) => nameOf(people, id));
      const a = planPlay[0].sport, b = planPlay[1].sport;
      const who = (s) => (likes(s).length ? josa(likes(s).join('·'), '이') : '일부 친구가');
      R.push({ icon: '🤝', text: `${a}는 ${who(a)}, ${b}는 ${who(b)} 좋아해서 ${planPlay[0].minutes}+${planPlay[1].minutes}분 절충안으로 짰어요.` });
    } else {
      R.push({ icon: '🤝', text: `${planPlay[0].sport}는 ${names.length > 1 ? '모두' : '내'} 하고 싶어 하는 종목이에요.` });
    }
    const weak = papsWeakness(p.people.map((id) => people.find((x) => x.id === id)));
    const idx = weak.map((v, i) => [v, i]).sort((a, b) => b[0] - a[0]).filter((x) => x[0] >= 0.5).map((x) => PAPS[x[1]]);
    if (idx.length) {
      R.push({ icon: '💪', text: `PAPS 등급이 낮은 ${josa(idx.join('·'), '을')} ${p.plan.segments.some((s) => s.extra) ? '스트레칭까지 포함해 ' : ''}함께 채울 수 있는 구성이에요.` });
    }
    if (p.indoor === true) R.push({ icon: '🏠', text: '실내 시설이라 해가 진 뒤에도 안전해요.' });
    else if (p.night) R.push({ icon: '🌙', text: `해지는 시각(${fmt(p.sunset)}) 이후 야외라 부모님 안심 알림을 켜는 걸 추천해요.` });
    else R.push({ icon: '🌤️', text: `해지는 시각(${fmt(p.sunset)}) 전에 끝나요.` });
    if (p.uncertain) R.push({ icon: 'ℹ️', text: '종목 정보가 없는 다목적 시설이라 현장 확인이 필요해요.' });
    return R;
  }

  root.DashEngine = {
    DAYS, DAY_FULL, SPORTS, SPORT_EMOJI, PAPS, PAPS_TEST, FIT,
    toMin, fmt, fmtKo, sunsetMin, dateForDay, distKm, walkMin,
    freeIntervals, intersect, commonWindows, personBlocks, anchorAt,
    facilitySports, papsWeakness, fitScore, planSports, evaluate, openWindows,
    recommend, groupProposals, headline, explain, planText, josa, subsets, dayRange,
  };
})(typeof window !== 'undefined' ? window : globalThis);
