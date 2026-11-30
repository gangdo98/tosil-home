/* 토실이 방 — 공간별 육아용품 체크리스트
   체크·메모·직접 추가한 품목: Firebase `tosil_story/home` (도완 폰 ↔ 명주 폰)
   후쿠오카 쇼핑: `tosil_story/trip/fukuoka/shopping` 읽기 전용 구독 */
(function () {
  'use strict';

  const FB_CONFIG = {
    apiKey: 'AIzaSyCvKMCwlJ-C0hgNQU_9mdWckhWciYa49js',
    authDomain: 'tosil-family.firebaseapp.com',
    databaseURL: 'https://tosil-family-default-rtdb.asia-southeast1.firebasedatabase.app',
    projectId: 'tosil-family',
    storageBucket: 'tosil-family.firebasestorage.app',
    messagingSenderId: '1017568368990',
    appId: '1:1017568368990:web:f6a30f86556847b01957cf'
  };
  const HOME_PATH = 'tosil_story/home';
  const TRIP_PATH = 'tosil_story/trip/fukuoka/shopping';
  const STORE_KEY = 'tosil.home.v1';
  const BIRTH = new Date('2027-04-12T00:00:00+09:00');

  const DATA = window.TOSIL_HOME || { ROOMS: [], ITEMS: [], SETUP: [] };
  const ROOMS = DATA.ROOMS;
  const SETUP = DATA.SETUP;
  const BASE_ITEMS = DATA.ITEMS;
  const ROOM_BY_ID = ROOMS.reduce((m, r) => { m[r.id] = r; return m; }, {});

  /* ───────── 상태 ───────── */
  const state = {
    checks: {},          // { itemId: true }
    memos: {},           // { itemId: 'text' }
    custom: {},          // { id: {name, room, when, method, memo, at} }
    fb: {},              // 후쿠오카 쇼핑 checks (읽기 전용)
    room: 'bed',
    when: 'all',
    sync: { state: 'off', text: '연결 중…' }
  };

  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.prototype.slice.call((root || document).querySelectorAll(sel));
  const esc = (s) => String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

  /* ───────── 저장(오프라인 캐시) ───────── */
  function persist() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify({
        checks: state.checks, memos: state.memos, custom: state.custom, room: state.room
      }));
    } catch (e) { /* 사생활 모드 */ }
  }
  function restore() {
    try {
      const raw = JSON.parse(localStorage.getItem(STORE_KEY));
      if (!raw) return;
      state.checks = raw.checks || {};
      state.memos = raw.memos || {};
      state.custom = raw.custom || {};
      if (raw.room && (raw.room === 'all' || ROOM_BY_ID[raw.room])) state.room = raw.room;
    } catch (e) { /* 사생활 모드 */ }
  }

  /* ───────── 품목 목록 ───────── */
  function customToItem(id, c) {
    return {
      id: id,
      room: ROOM_BY_ID[c.room] ? c.room : 'health',
      when: c.when === 'after' ? 'after' : 'before',
      methods: [c.method === 'carrot' ? 'carrot' : c.method === 'rent' ? 'rent' : 'new'],
      name: c.name || '이름 없는 품목',
      tip: c.memo || '',
      custom: true
    };
  }
  function allItems() {
    return BASE_ITEMS.concat(Object.keys(state.custom).map((id) => customToItem(id, state.custom[id])));
  }
  function itemsOfRoom(roomId) {
    return allItems().filter((it) => it.room === roomId);
  }
  function itemById(id) {
    const base = BASE_ITEMS.find((x) => x.id === id);
    if (base) return base;
    return state.custom[id] ? customToItem(id, state.custom[id]) : null;
  }

  /* ───────── 완료 판정 ───────── */
  const fbDone = (item) => !!(item.fb && state.fb[item.fb]);
  const isDone = (item) => fbDone(item) || state.checks[item.id] === true;

  /* ───────── 날짜 ───────── */
  function kstToday() {
    const now = new Date(Date.now() + 9 * 3600 * 1000);
    return Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  }
  function paintDates() {
    const days = Math.round((BIRTH.getTime() - kstToday()) / 86400000);
    const dEl = $('#dday'), gEl = $('#gest');
    if (dEl) dEl.textContent = days >= 0 ? 'D-' + days : 'D+' + (-days);
    if (gEl) {
      const gestDays = 280 - days;
      if (gestDays >= 0 && gestDays <= 300) {
        gEl.textContent = Math.floor(gestDays / 7) + '주 ' + (gestDays % 7) + '일';
      } else {
        gEl.textContent = '태명 토실이';
      }
    }
  }

  /* ───────── 렌더: 탭 ───────── */
  function roomCount(roomId) {
    const list = itemsOfRoom(roomId);
    return { done: list.filter(isDone).length, total: list.length };
  }
  function renderTabs() {
    const host = $('#tabs');
    if (!host) return;
    const tabs = ROOMS.map((r) => {
      const c = roomCount(r.id);
      return `<button class="tab" type="button" role="tab" data-room="${r.id}" aria-selected="${state.room === r.id}">
        <span class="tab__icon" aria-hidden="true">${r.icon}</span>
        <span class="tab__text"><span class="tab__name">${esc(r.name)}</span><span class="tab__count">${c.done}/${c.total}</span></span>
      </button>`;
    });
    const all = roomCountAll();
    tabs.push(`<button class="tab tab--all" type="button" role="tab" data-room="all" aria-selected="${state.room === 'all'}">
      <span class="tab__icon" aria-hidden="true">📋</span>
      <span class="tab__text"><span class="tab__name">전체보기</span><span class="tab__count">${all.done}/${all.total}</span></span>
    </button>`);
    host.innerHTML = tabs.join('');
  }
  function roomCountAll() {
    const list = allItems();
    return { done: list.filter(isDone).length, total: list.length };
  }
  function paintTabCounts() {
    ROOMS.forEach((r) => {
      const c = roomCount(r.id);
      const el = $(`#tabs .tab[data-room="${r.id}"] .tab__count`);
      if (el) el.textContent = c.done + '/' + c.total;
    });
    const all = roomCountAll();
    const allEl = $('#tabs .tab[data-room="all"] .tab__count');
    if (allEl) allEl.textContent = all.done + '/' + all.total;
  }

  /* ───────── 렌더: 필터 ───────── */
  function renderFilters() {
    $$('#filters .chip').forEach((b) => {
      const on = b.dataset.when === state.when;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }

  /* ───────── 금액 표기 ───────── */
  function wonText(p) {
    if (p >= 10000) {
      let man = Math.floor(p / 10000);
      let cheon = Math.round((p % 10000) / 1000);
      if (cheon === 10) { man += 1; cheon = 0; }
      let t = '';
      if (man) t += man + '만';
      if (cheon) t += ' ' + cheon + '천';
      return '약 ' + t + ' 원';
    }
    return '약 ' + String(p).replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '원';
  }
  function priceLabel(item) {
    if (typeof item.price !== 'number') return '';
    const base = wonText(item.price);
    return item.priceNote ? base + ' · ' + item.priceNote : base;
  }
  function roomSum(list) {
    return list.reduce((s, it) => s + (typeof it.price === 'number' ? it.price : 0), 0);
  }
  function sumText(total) {
    if (!total) return '';
    if (total >= 10000) return '약 ' + Math.round(total / 10000) + '만 원';
    return '약 ' + total + '원';
  }

  /* ───────── 렌더: 품목 한 줄 ───────── */
  const METHOD_LABEL = { new: '새상품', carrot: '당근', rent: '대여(보건소)' };
  const METHOD_CLASS = { new: 'tag--new', carrot: 'tag--carrot', rent: 'tag--rent' };

  function itemHTML(item) {
    const done = isDone(item);
    const fb = fbDone(item);
    const memo = state.memos[item.id] || '';
    const tags = [];
    tags.push(`<span class="tag ${item.when === 'before' ? 'tag--before' : 'tag--after'}">${item.when === 'before' ? '출생 전 필수' : '50일·100일 이후'}</span>`);
    (item.methods || ['new']).forEach((m) => {
      tags.push(`<span class="tag ${METHOD_CLASS[m] || 'tag--new'}">${METHOD_LABEL[m] || '새상품'}</span>`);
    });
    return `
      <li class="item${done ? ' is-done' : ''}${fb ? ' is-fb' : ''}" data-item="${esc(item.id)}">
        <label class="item__box">
          <input class="item__input" type="checkbox" data-check="${esc(item.id)}" ${done ? 'checked' : ''} ${fb ? 'disabled' : ''}>
          <span class="item__tick" aria-hidden="true"></span>
          <span class="sr-only">${esc(item.name)} 준비 완료</span>
        </label>
        <div class="item__body">
          <div class="item__top">
            <p class="item__name">${esc(item.name)}${priceLabel(item) ? ` <span class="item__price">(${priceLabel(item)})</span>` : ''}</p>
            <span class="item__flag" aria-hidden="true">✓</span>
          </div>
          <div class="item__tags">
            ${tags.join('')}
            <span class="item__fb">🇯🇵 후쿠오카 구매 완료</span>
          </div>
          ${item.tip ? `<p class="item__tip">${esc(item.tip)}</p>` : ''}
          <div class="item__actions">
            <button class="item__memoBtn" type="button" data-memo="${esc(item.id)}">메모</button>
            ${item.custom ? `<button class="item__del" type="button" data-del="${esc(item.id)}">삭제</button>` : ''}
          </div>
          <p class="item__memoText" data-memotext="${esc(item.id)}"${memo ? '' : ' hidden'}>${esc(memo)}</p>
          <div class="item__memoWrap" data-memowrap="${esc(item.id)}" hidden>
            <textarea class="item__memo" data-memofield="${esc(item.id)}" rows="2" maxlength="200" placeholder="메모 (예: 이마트에서 3만 원대)">${esc(memo)}</textarea>
          </div>
        </div>
      </li>`;
  }

  /* ───────── 렌더: 방 섹션 ───────── */
  function matchesFilter(item) {
    if (state.when === 'all') return true;
    if (state.when === 'fb') return !!item.fb;
    return item.when === state.when;
  }

  function roomSectionHTML(room, list) {
    const shown = list.filter(matchesFilter);
    if (!shown.length) return '';
    const done = list.filter(isDone).length;
    const allDone = done === list.length && list.length > 0;
    const sum = sumText(roomSum(list));
    return `
      <section class="room" data-room="${room.id}" aria-labelledby="room-${room.id}">
        <header class="room__head">
          <span class="room__icon" aria-hidden="true">${room.icon}</span>
          <div class="room__title">
            <h2 id="room-${room.id}">${esc(room.name)} <span class="room__sub">${esc(room.sub)}</span></h2>
            <p class="room__desc">${esc(room.desc)}</p>
          </div>
          ${sum ? `<span class="room__sum">${sum}</span>` : ''}
          <span class="room__count${allDone ? ' is-complete' : ''}">${done}/${list.length}</span>
        </header>
        <ul class="items">${shown.map(itemHTML).join('')}</ul>
      </section>`;
  }

  function setupHTML() {
    const shown = SETUP.filter(matchesFilter);
    if (!shown.length) return '';
    const done = SETUP.filter((s) => state.checks[s.id]).length;
    const allDone = done === SETUP.length;
    const rows = shown.map((s) => {
      const d = state.checks[s.id] === true;
      return `
        <li class="item item--setup${d ? ' is-done' : ''}" data-item="${esc(s.id)}">
          <label class="item__box">
            <input class="item__input" type="checkbox" data-check="${esc(s.id)}" ${d ? 'checked' : ''}>
            <span class="item__tick" aria-hidden="true"></span>
            <span class="sr-only">${esc(s.name)} 완료</span>
          </label>
          <div class="item__body">
            <div class="item__top">
              <p class="item__name">${esc(s.name)}</p>
              <span class="item__flag" aria-hidden="true">✓</span>
            </div>
            <p class="item__tip">${esc(s.tip)}</p>
          </div>
        </li>`;
    }).join('');
    return `
      <section class="room room--setup" aria-labelledby="room-setup">
        <header class="room__head">
          <span class="room__icon" aria-hidden="true">🧺</span>
          <div class="room__title">
            <h2 id="room-setup">퇴소 전 세팅 할 일 <span class="room__sub">조리원에서 집으로 오기 전</span></h2>
            <p class="room__desc">출산 2~3주 전부터 하나씩 지워 두면 퇴소일이 편해요</p>
          </div>
          <span class="room__count${allDone ? ' is-complete' : ''}">${done}/${SETUP.length}</span>
        </header>
        <ul class="items">${rows}</ul>
      </section>`;
  }

  function fbSummaryHTML() {
    const fbItems = allItems().filter((i) => i.fb);
    if (!fbItems.length) return '';
    const got = fbItems.filter(fbDone).length;
    const rows = fbItems.map((it) => `
      <li class="fbsum__row${fbDone(it) ? ' is-got' : ''}">
        <span class="fbsum__mark" aria-hidden="true">${fbDone(it) ? '✓' : '○'}</span>
        <span class="fbsum__name">${esc(it.name.replace(/\s*\(.*\)\s*$/, ''))}</span>
        <span class="fbsum__state">${fbDone(it) ? '구매 완료' : '살 것'}</span>
      </li>`).join('');
    return `
      <section class="fbsum" aria-labelledby="fbsum-title">
        <header class="fbsum__head">
          <span class="fbsum__icon" aria-hidden="true">🇯🇵</span>
          <div>
            <h2 id="fbsum-title">후쿠오카에서 사 올 것 <span class="fbsum__count">${got}/${fbItems.length}</span></h2>
            <p>여행 사이트에서 체크하면 여기 품목이 자동으로 완료돼요.</p>
          </div>
        </header>
        <ul class="fbsum__list">${rows}</ul>
        <a class="fbsum__link" href="https://gangdo98.github.io/fukuoka-trip/#shopping">후쿠오카 쇼핑 목록 열기 →</a>
      </section>`;
  }

  function emptyHTML(text) {
    return `<div class="empty"><span aria-hidden="true">🌱</span><p>${text}</p></div>`;
  }

  function renderBoard() {
    const host = $('#board');
    if (!host) return;
    const scrollY = window.scrollY;
    let html = '';
    if (state.room === 'all') {
      const all = allItems();
      html += `<p class="allsum"><span>전체 ${all.length}개 · 대략 합계</span><b>${sumText(roomSum(all))}</b><em>새상품·당근·대여 현실 시세 기준</em></p>`;
      ROOMS.forEach((r) => { html += roomSectionHTML(r, itemsOfRoom(r.id)); });
      html += setupHTML();
      html += fbSummaryHTML();
      if (!html) html = emptyHTML('조건에 맞는 품목이 없어요.');
    } else {
      const room = ROOM_BY_ID[state.room] || ROOMS[0];
      const list = itemsOfRoom(room.id);
      const section = roomSectionHTML(room, list);
      html = section || emptyHTML('이 조건에 맞는 품목이 없어요. 필터를 「전체」로 바꿔 보세요.');
      if (room.id === 'health') {
        html += setupHTML();
        html += fbSummaryHTML();
      }
    }
    host.innerHTML = html;
    paintCounts();
    if (scrollY) window.scrollTo(0, scrollY);
  }

  /* ───────── 카운트 ───────── */
  function paintCounts() {
    const all = roomCountAll();
    const pct = all.total ? Math.round((all.done / all.total) * 100) : 0;
    const n = (sel, v) => { const el = $(sel); if (el) el.textContent = v; };
    n('#doneNum', all.done);
    n('#totalNum', all.total);
    n('#pctText', pct + '%');
    const bar = $('#bar'), fill = $('#barFill');
    if (bar) bar.setAttribute('aria-valuenow', String(pct));
    if (fill) fill.style.width = pct + '%';

    const fbItems = allItems().filter((i) => i.fb);
    n('#fbDone', fbItems.filter(fbDone).length);
    n('#fbTotal', fbItems.length);

    paintTabCounts();
    paintRoomCounts();
    paintFbSummary();
  }

  function paintRoomCounts() {
    $$('#board .room[data-room]').forEach((sec) => {
      const roomId = sec.dataset.room;
      const list = itemsOfRoom(roomId);
      const el = $('.room__count', sec);
      if (el && list.length) {
        const done = list.filter(isDone).length;
        el.textContent = done + '/' + list.length;
        el.classList.toggle('is-complete', done === list.length);
      }
    });
    const setupSec = $('#board .room--setup');
    if (setupSec) {
      const done = SETUP.filter((s) => state.checks[s.id]).length;
      const el = $('.room__count', setupSec);
      if (el) {
        el.textContent = done + '/' + SETUP.length;
        el.classList.toggle('is-complete', done === SETUP.length);
      }
    }
  }

  function paintFbSummary() {
    const sec = $('#board .fbsum');
    if (!sec) return;
    const fbItems = allItems().filter((i) => i.fb);
    const got = fbItems.filter(fbDone).length;
    const c = $('.fbsum__count', sec);
    if (c) c.textContent = got + '/' + fbItems.length;
    $$('.fbsum__row', sec).forEach((row, i) => {
      const it = fbItems[i];
      if (!it) return;
      const on = fbDone(it);
      row.classList.toggle('is-got', on);
      const mark = $('.fbsum__mark', row);
      if (mark) mark.textContent = on ? '✓' : '○';
      const st = $('.fbsum__state', row);
      if (st) st.textContent = on ? '구매 완료' : '살 것';
    });
  }

  function patchRow(id) {
    const item = itemById(id) || SETUP.find((s) => s.id === id);
    const row = document.querySelector('[data-item="' + (window.CSS && CSS.escape ? CSS.escape(id) : id) + '"]');
    if (!item || !row) return;
    const done = isDone(item);
    row.classList.toggle('is-done', done);
    row.classList.toggle('is-fb', fbDone(item));
    const box = $('input[type="checkbox"]', row);
    if (box) {
      box.checked = done;
      box.disabled = fbDone(item);
    }
  }
  function patchAllRows() {
    allItems().forEach((it) => patchRow(it.id));
    SETUP.forEach((s) => patchRow(s.id));
  }

  /* ───────── 메모 ───────── */
  const memoFieldFor = (id) => document.querySelector('[data-memofield="' + (window.CSS && CSS.escape ? CSS.escape(id) : id) + '"]');

  function applyMemos() {
    allItems().forEach((it) => {
      const text = state.memos[it.id] || '';
      const field = memoFieldFor(it.id);
      if (field && document.activeElement !== field) field.value = text;
      const preview = document.querySelector('[data-memotext="' + (window.CSS && CSS.escape ? CSS.escape(it.id) : it.id) + '"]');
      if (preview && document.activeElement !== field) {
        preview.textContent = text;
        preview.hidden = !text;
      }
    });
  }

  /* ───────── 토스트 ───────── */
  let toastTimer = null;
  function toast(msg) {
    const el = $('#toast');
    if (!el) return;
    el.textContent = msg;
    el.hidden = false;
    el.classList.add('is-on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.classList.remove('is-on');
      setTimeout(() => { el.hidden = true; }, 220);
    }, 2200);
  }

  /* ───────── Firebase ───────── */
  let db = null;
  const refs = {};
  const pending = {};      // 메모 저장 디바운스
  let firstChecks = true;
  let firstMemos = true;

  function setSync(stateName, text) {
    state.sync = { state: stateName, text: text };
    const el = $('#syncChip');
    if (!el) return;
    el.dataset.state = stateName;
    const t = $('.synchip__text', el);
    if (t) t.textContent = text;
  }

  function normalizeChecks(raw) {
    const out = {};
    Object.keys(raw || {}).forEach((k) => { if (raw[k] === true) out[k] = true; });
    return out;
  }

  function initSync() {
    if (!window.firebase || typeof window.firebase.database !== 'function') {
      setSync('off', '이 폰에만 저장');
      return;
    }
    try {
      const app = firebase.apps && firebase.apps.length ? firebase.app() : firebase.initializeApp(FB_CONFIG);
      db = firebase.database(app);

      db.ref('.info/connected').on('value', (snap) => {
        const on = snap.val() === true;
        setSync(on ? 'on' : 'wait', on ? '부부 실시간 동기화 중' : '연결 대기 · 이 폰에 저장');
      });

      /* 체크 */
      refs.checks = db.ref(HOME_PATH + '/checks');
      refs.checks.on('value', (snap) => {
        const val = snap.val() || {};
        if (firstChecks) {
          firstChecks = false;
          const patch = {};
          Object.keys(state.checks).forEach((k) => { if (!(k in val) && state.checks[k]) patch[k] = true; });
          if (Object.keys(patch).length) refs.checks.update(patch).catch(() => {});
        }
        state.checks = normalizeChecks(val);
        persist();
        patchAllRows();
        paintCounts();
        if (state.room === 'health') paintRoomCounts();
      }, () => setSync('err', '동기화 끊김 · 이 폰에만'));

      /* 메모 */
      refs.memos = db.ref(HOME_PATH + '/memos');
      refs.memos.on('value', (snap) => {
        const val = snap.val() || {};
        if (firstMemos) {
          firstMemos = false;
          const patch = {};
          Object.keys(state.memos).forEach((k) => { if (!(k in val) && state.memos[k]) patch[k] = state.memos[k]; });
          if (Object.keys(patch).length) refs.memos.update(patch).catch(() => {});
        }
        state.memos = val;
        persist();
        applyMemos();
      }, () => {});

      /* 직접 추가한 품목 */
      refs.custom = db.ref(HOME_PATH + '/custom');
      refs.custom.on('value', (snap) => {
        state.custom = snap.val() || {};
        persist();
        renderTabs();
        renderBoard();
      }, () => {});

      /* 후쿠오카 쇼핑 — 읽기 전용 */
      db.ref(TRIP_PATH).on('value', (snap) => {
        const val = snap.val() || {};
        state.fb = normalizeChecks(val.checks || {});
        patchAllRows();
        paintCounts();
        if (state.when === 'fb') renderBoard();
      }, () => {});

    } catch (e) {
      console.warn('[tosil-home] 동기화 시작 실패', e);
      setSync('err', '동기화 끊김 · 이 폰에만');
    }
  }

  function writeCheck(id, on) {
    if (!refs.checks) return;
    refs.checks.child(id).set(!!on).catch(() => setSync('err', '저장 실패 · 이 폰에만'));
  }
  function writeMemo(id, text) {
    if (!refs.memos) return;
    clearTimeout(pending[id]);
    pending[id] = setTimeout(() => {
      refs.memos.child(id).set(text || null).catch(() => toast('메모는 이 폰에만 저장됐어요'));
    }, 500);
  }

  /* ───────── 이벤트 ───────── */
  function wire() {
    /* 탭 */
    $('#tabs').addEventListener('click', (e) => {
      const btn = e.target.closest('.tab');
      if (!btn) return;
      state.room = btn.dataset.room;
      persist();
      renderTabs();
      renderBoard();
      const ctl = $('#controls');
      if (ctl) {
        const top = ctl.getBoundingClientRect().top + window.scrollY;
        if (window.scrollY > top) window.scrollTo({ top: top - 8, behavior: 'smooth' });
      }
    });

    /* 필터 */
    $('#filters').addEventListener('click', (e) => {
      const btn = e.target.closest('.chip');
      if (!btn) return;
      state.when = btn.dataset.when;
      renderFilters();
      renderBoard();
    });

    /* 체크 / 메모 / 삭제 */
    $('#board').addEventListener('change', (e) => {
      const box = e.target.closest('[data-check]');
      if (!box) return;
      const id = box.dataset.check;
      if (box.checked) state.checks[id] = true; else delete state.checks[id];
      persist();
      patchRow(id);
      paintCounts();
      writeCheck(id, box.checked);
    });

    $('#board').addEventListener('click', (e) => {
      const memoBtn = e.target.closest('[data-memo]');
      if (memoBtn) {
        const id = memoBtn.dataset.memo;
        const wrap = document.querySelector('[data-memowrap="' + (window.CSS && CSS.escape ? CSS.escape(id) : id) + '"]');
        if (!wrap) return;
        const opening = wrap.hidden;
        wrap.hidden = !opening;
        if (opening) {
          const f = $('textarea', wrap);
          if (f) {
            f.focus();
            f.setSelectionRange(f.value.length, f.value.length);
            f.scrollIntoView({ block: 'center', behavior: 'smooth' });
          }
        }
        memoBtn.textContent = opening ? '메모 접기' : '메모';
        return;
      }
      const delBtn = e.target.closest('[data-del]');
      if (delBtn) {
        const id = delBtn.dataset.del;
        const item = state.custom[id];
        if (!item) return;
        if (!window.confirm('「' + item.name + '」 품목을 지울까요? 두 폰에서 함께 사라져요.')) return;
        delete state.custom[id];
        delete state.checks[id];
        delete state.memos[id];
        persist();
        if (refs.custom) refs.custom.child(id).remove().catch(() => toast('지우지 못했어요'));
        if (refs.checks) refs.checks.child(id).remove().catch(() => {});
        if (refs.memos) refs.memos.child(id).remove().catch(() => {});
        renderTabs();
        renderBoard();
        toast('품목을 지웠어요');
      }
    });

    /* 메모 입력 */
    $('#board').addEventListener('input', (e) => {
      const f = e.target.closest('[data-memofield]');
      if (!f) return;
      const id = f.dataset.memofield;
      const text = f.value;
      if (text) state.memos[id] = text; else delete state.memos[id];
      persist();
      const preview = document.querySelector('[data-memotext="' + (window.CSS && CSS.escape ? CSS.escape(id) : id) + '"]');
      if (preview) { preview.textContent = text; preview.hidden = !text; }
      writeMemo(id, text);
    });

    /* 추가 시트 */
    const sheet = $('#sheet');
    const form = $('#addForm');
    const openSheet = () => {
      sheet.hidden = false;
      document.body.classList.add('is-sheet');
      const sel = $('#fRoom');
      if (sel && !sel.options.length) {
        sel.innerHTML = ROOMS.map((r) => `<option value="${r.id}">${r.icon} ${esc(r.name)}</option>`).join('');
      }
      if (sel && state.room !== 'all') sel.value = state.room;
      setTimeout(() => { const n = $('#fName'); if (n) n.focus(); }, 60);
    };
    const closeSheet = () => {
      sheet.hidden = true;
      document.body.classList.remove('is-sheet');
      form.reset();
      const sel = $('#fRoom');
      if (sel && state.room !== 'all') sel.value = state.room;
    };
    $('#addOpen').addEventListener('click', openSheet);
    $$('[data-close]', sheet).forEach((el) => el.addEventListener('click', closeSheet));
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !sheet.hidden) closeSheet(); });

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const name = ($('#fName').value || '').trim();
      if (!name) { $('#fName').focus(); return; }
      const payload = {
        name: name.slice(0, 60),
        room: $('#fRoom').value || 'health',
        when: $('#fWhen').value === 'after' ? 'after' : 'before',
        method: (form.querySelector('input[name="method"]:checked') || {}).value || 'new',
        memo: ($('#fMemo').value || '').trim().slice(0, 200),
        at: Date.now()
      };
      const tempId = 'local-' + Date.now();
      state.custom[tempId] = payload;
      persist();
      if (refs.custom) {
        const ref = refs.custom.push();
        ref.set(payload, (err) => {
          if (err) { toast('이 폰에만 저장했어요'); return; }
          /* 실제 키로 옮겨 두고 임시 키는 정리 */
          delete state.custom[tempId];
          state.custom[ref.key] = payload;
          persist();
          renderTabs();
          renderBoard();
        });
      } else {
        toast('동기화 없이 이 폰에만 저장했어요');
      }
      state.room = payload.room;
      closeSheet();
      renderTabs();
      renderBoard();
      paintCounts();
      toast('「' + payload.name + '」 추가했어요');
    });
  }

  /* ───────── 하단 ↑ 버튼 ───────── */
  function bindToTop() {
    const btn = document.getElementById('toTop');
    if (!btn) return;
    const sync = () => btn.classList.toggle('is-on', window.scrollY > 260);
    window.addEventListener('scroll', sync, { passive: true });
    sync();
    btn.addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));
  }

  /* ───────── 시작 ───────── */
  function boot() {
    restore();
    paintDates();
    renderTabs();
    renderFilters();
    renderBoard();
    wire();
    bindToTop();
    initSync();
    if (state.checks && Object.keys(state.checks).length) {
      setTimeout(() => { patchAllRows(); paintCounts(); }, 0);
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
