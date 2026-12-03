/* DashMate 상태 저장소 (localStorage, 서버 없음) */
(function (root) {
  'use strict';
  const E = root.DashEngine;
  const KEY = 'dashmate.v1';

  const COLORS = ['#FF5A36', '#2F7CF6', '#12B886', '#B455F7', '#F5A524', '#E64980', '#0CA6B8'];
  const AVATARS = ['🧒', '👦', '👧', '🧑', '🙂', '😎', '🤓'];

  const defaultSettings = () => ({
    season: 'normal',        // normal | afterExam | vacation
    minMinutes: 30,          // 이 시간보다 짧은 틈새는 제안하지 않음
    maxMinutes: 90,          // 한 번에 운동하는 최대 시간(학원 일정 고려)
    maxWalk: 15,             // 도보 반경(분)
    curfew: '21:00',         // 평일 귀가 완료 시각
    weekdayStart: '15:30',
    weekendStart: '09:00',
    weekendEnd: '21:00',
    notifyDaily: true,
    notifyWeekend: true,
    parent: { name: '', phone: '' },
    kakaoKey: '',            // 카카오 개발자 JavaScript 키(공개키, 이 기기에만 저장)
  });

  const uid = () => Math.random().toString(36).slice(2, 9);

  function newPerson(over = {}) {
    return {
      id: uid(), name: '새 친구', color: COLORS[1], avatar: AVATARS[1],
      home: null, school: null, prefs: {}, paps: {}, blocks: [], ...over,
    };
  }

  const state = { geoFix: {}, me: null, friends: [], selected: [], settings: defaultSettings(), plans: [], checkins: [], onboarded: false };

  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const s = JSON.parse(raw);
        Object.assign(state, s, { settings: { ...defaultSettings(), ...(s.settings || {}) } });
        return true;
      }
    } catch (e) { console.warn('load failed', e); }
    return false;
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { console.warn('save failed', e); }
  }
  function reset() { localStorage.removeItem(KEY); }

  const people = () => [state.me, ...state.friends];
  const byId = (id) => people().find((p) => p.id === id);
  const selectedFriends = () => state.selected.map((id) => state.friends.find((f) => f.id === id)).filter(Boolean);

  // ───── 친구 초대 코드 (서버 없이 친구 정보를 주고받기) ─────
  // 집 위치는 개인정보라서 소수 3자리(약 100m)로 낮춰 공유
  const q3 = (loc) => loc && loc.lat != null ? { label: loc.label, lat: Math.round(loc.lat * 1000) / 1000, lon: Math.round(loc.lon * 1000) / 1000 } : null;
  function encodeShare(p) {
    const data = {
      v: 1, n: p.name, a: p.avatar, c: p.color, h: q3(p.home), s: q3(p.school), p: p.prefs, g: p.paps,
      b: (p.blocks || []).map((b) => [b.day, b.start, b.end, b.kind, b.title, q3(b.loc)]),
    };
    return btoa(unescape(encodeURIComponent(JSON.stringify(data))));
  }
  function decodeShare(code) {
    const d = JSON.parse(decodeURIComponent(escape(atob(code.trim().replace(/^.*#join=/, '')))));
    if (!d || d.v !== 1 || !d.n) throw new Error('올바르지 않은 코드예요');
    return newPerson({
      name: d.n, avatar: d.a, color: d.c, home: d.h, school: d.s, prefs: d.p || {}, paps: d.g || {},
      blocks: (d.b || []).map((x) => ({ id: uid(), day: x[0], start: x[1], end: x[2], kind: x[3], title: x[4], loc: x[5] })),
    });
  }

  root.DashStore = { state, load, save, reset, people, byId, selectedFriends, newPerson, defaultSettings, encodeShare, decodeShare, uid, COLORS, AVATARS };
})(window);
