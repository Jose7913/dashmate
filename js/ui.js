/* 공통 UI 헬퍼: 시트, 토스트, 미니맵, 위치 검색 */
(function (root) {
  'use strict';
  const E = root.DashEngine;

  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  let toastT;
  function toast(msg, ms = 2200) {
    const el = $('#toast');
    el.textContent = msg; el.classList.add('show');
    clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('show'), ms);
  }

  // ───── 바텀시트 ─────
  let stack = [];
  function openSheet({ title, html, onMount, onClose }) {
    const root_ = $('#sheet-root');
    const back = document.createElement('div'); back.className = 'sheet-back';
    const sh = document.createElement('div'); sh.className = 'sheet'; sh.setAttribute('role', 'dialog'); sh.setAttribute('aria-label', title || '');
    sh.innerHTML = `<div class="grab"></div><div class="sh-head"><h2>${esc(title || '')}</h2><button class="x" data-close aria-label="닫기">✕</button></div><div class="sh-body">${html}</div>`;
    root_.append(back, sh);
    requestAnimationFrame(() => { back.classList.add('show'); sh.classList.add('show'); });
    const api = {
      el: sh, body: $('.sh-body', sh),
      close() {
        back.classList.remove('show'); sh.classList.remove('show');
        setTimeout(() => { back.remove(); sh.remove(); }, 250);
        stack = stack.filter((x) => x !== api);
        onClose && onClose();
      },
      set(htmlNew) { $('.sh-body', sh).innerHTML = htmlNew; },
    };
    back.addEventListener('click', api.close);
    sh.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) api.close(); });
    stack.push(api);
    onMount && onMount(api);
    return api;
  }
  const closeTop = () => stack.length && stack[stack.length - 1].close();

  // ───── 아바타 ─────
  const avatar = (p, cls = '') => `<span class="av ${cls}" style="background:${p.color}22;border-color:#fff" title="${esc(p.name)}">${p.avatar}</span>`;
  const avatars = (ps) => `<span class="avatars">${ps.map((p) => avatar(p)).join('')}</span>`;

  // ───── 날짜 ─────
  const fmtDate = (d) => `${d.getMonth() + 1}/${d.getDate()}(${E.DAYS[(d.getDay() + 6) % 7]})`;

  // ───── 미니맵 (타일 없는 SVG, 오프라인에서도 동작) ─────
  function miniMap({ facility, travels, people }) {
    const W = 440, H = 240, pad = 34;
    const pts = [{ lat: facility.lat, lon: facility.lon }];
    travels.forEach((t) => { pts.push(t.from); pts.push(t.to); });
    const lat0 = pts.reduce((a, p) => a + p.lat, 0) / pts.length;
    const kx = Math.cos(lat0 * Math.PI / 180);
    const xs = pts.map((p) => p.lon * kx), ys = pts.map((p) => -p.lat);
    const minx = Math.min(...xs), maxx = Math.max(...xs), miny = Math.min(...ys), maxy = Math.max(...ys);
    const span = Math.max(maxx - minx, maxy - miny, 0.004);
    const sc = Math.min((W - pad * 2) / span, (H - pad * 2) / span);
    const cx = (minx + maxx) / 2, cy = (miny + maxy) / 2;
    const P = (p) => [W / 2 + (p.lon * kx - cx) * sc, H / 2 + (-p.lat - cy) * sc];
    const [fx, fy] = P(facility);
    // 눈금(500m)
    const km500 = (0.5 / 111.32) * sc; // 위도 1도 ≈ 111.32km
    let s = `<svg class="minimap" viewBox="0 0 ${W} ${H}" role="img" aria-label="이동 경로 미니맵">`;
    s += `<defs><pattern id="gp" width="40" height="40" patternUnits="userSpaceOnUse"><path d="M40 0H0V40" fill="none" stroke="#D5E6D9" stroke-width="1"/></pattern></defs><rect width="${W}" height="${H}" fill="url(#gp)"/>`;
    travels.forEach((t, i) => {
      const person = people.find((p) => p.id === t.id);
      const [x, y] = P(t.from);
      s += `<line x1="${x}" y1="${y}" x2="${fx}" y2="${fy}" stroke="${person.color}" stroke-width="3" stroke-dasharray="2 7" stroke-linecap="round"/>`;
      const lx = (x + fx) / 2, ly = (y + fy) / 2;
      s += `<g><rect x="${lx - 22}" y="${ly - 10}" width="44" height="20" rx="10" fill="#fff" stroke="${person.color}"/><text x="${lx}" y="${ly + 4}" text-anchor="middle" font-size="11" font-weight="800" fill="${person.color}">${t.in}분</text></g>`;
      s += `<circle cx="${x}" cy="${y}" r="13" fill="#fff" stroke="${person.color}" stroke-width="2.5"/><text x="${x}" y="${y + 5}" text-anchor="middle" font-size="14">${person.avatar}</text>`;
      s += `<text x="${x}" y="${y + 28}" text-anchor="middle" font-size="10.5" font-weight="700" fill="#4A5164">${esc(t.from.label || '')}</text>`;
    });
    s += `<g><circle cx="${fx}" cy="${fy}" r="18" fill="#FF5A36"/><text x="${fx}" y="${fy + 6}" text-anchor="middle" font-size="17">${E.SPORT_EMOJI[facility.sports[0]] || '🏟️'}</text></g>`;
    s += `<g transform="translate(14,${H - 14})"><line x1="0" y1="0" x2="${km500}" y2="0" stroke="#4A5164" stroke-width="3"/><text x="${km500 + 6}" y="4" font-size="10.5" fill="#4A5164" font-weight="700">500m</text></g>`;
    s += '</svg>';
    return s;
  }

  // ───── 위치 선택(검색 / GPS / 자치구) ─────
  const GU = () => root.DASH_GU || {};
  function locationPicker({ title = '위치 선택', current, onPick }) {
    const guChips = Object.keys(GU()).map((g) => `<button class="chip" data-gu="${g}">${g}</button>`).join('');
    const sh = openSheet({
      title,
      html: `
        <label class="f">주소·학교·학원·지하철역 이름으로 검색
          <div class="row"><input class="input" id="loc-q" placeholder="예) 서초중학교, 대치동 은마상가, 반포역" value="${esc(current && current.label || '')}"><button class="btn primary sm" id="loc-go">검색</button></div>
        </label>
        <div class="row"><button class="btn line sm" id="loc-gps">📍 내 현재 위치</button><span class="muted">GPS는 기기 안에서만 사용돼요</span></div>
        <div id="loc-res" class="list"></div>
        <div><p class="muted" style="margin-bottom:6px">검색이 안 되면 자치구 중심으로 대략 지정할 수 있어요 (이동시간이 부정확해져요)</p><div class="chips">${guChips}</div></div>`,
      onMount(api) {
        const res = $('#loc-res', api.el);
        const choose = (loc) => { onPick(loc); api.close(); };
        const search = async () => {
          const q = $('#loc-q', api.el).value.trim(); if (!q) return;
          res.innerHTML = '<p class="muted">검색 중…</p>';
          try {
            const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=6&countrycodes=kr&accept-language=ko&viewbox=126.76,37.72,127.19,37.41&bounded=1&q=${encodeURIComponent(q)}`;
            const r = await fetch(url); const j = await r.json();
            if (!j.length) { res.innerHTML = '<p class="muted">결과가 없어요. 다른 이름이나 자치구 선택을 써 보세요.</p>'; return; }
            res.innerHTML = j.map((x, i) => `<button class="card row" data-i="${i}" style="text-align:left;padding:12px"><span class="ic">📌</span><span class="grow"><span class="title">${esc(x.name || x.display_name.split(',')[0])}</span><span class="desc" style="display:block">${esc(x.display_name.split(',').slice(0, 4).join(','))}</span></span></button>`).join('');
            res.onclick = (e) => {
              const b = e.target.closest('[data-i]'); if (!b) return;
              const x = j[+b.dataset.i];
              choose({ label: x.name || x.display_name.split(',')[0], lat: +(+x.lat).toFixed(5), lon: +(+x.lon).toFixed(5) });
            };
          } catch (e) { res.innerHTML = '<p class="muted">검색에 실패했어요(오프라인?). 자치구를 선택해 주세요.</p>'; }
        };
        $('#loc-go', api.el).onclick = search;
        $('#loc-q', api.el).onkeydown = (e) => { if (e.key === 'Enter') search(); };
        $('#loc-gps', api.el).onclick = () => {
          if (!navigator.geolocation) return toast('이 기기에서는 위치를 쓸 수 없어요');
          navigator.geolocation.getCurrentPosition(
            (pos) => choose({ label: '현재 위치', lat: +pos.coords.latitude.toFixed(5), lon: +pos.coords.longitude.toFixed(5) }),
            () => toast('위치 권한이 필요해요'), { timeout: 8000 });
        };
        api.el.addEventListener('click', (e) => {
          const g = e.target.closest('[data-gu]'); if (!g) return;
          const c = GU()[g.dataset.gu];
          choose({ label: g.dataset.gu + ' 중심', lat: c[0], lon: c[1], approx: true });
        });
      },
    });
    return sh;
  }

  root.DashUI = { $, $$, esc, toast, openSheet, closeTop, avatar, avatars, fmtDate, miniMap, locationPicker };
})(window);

// Esc 키로 맨 위 시트 닫기
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') window.DashUI.closeTop(); });
