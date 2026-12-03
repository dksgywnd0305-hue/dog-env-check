import {
  dogRange, judgeIndoor, judgeWalk, judgeLight, summarize, timeOfDay, luxToLevel,
  LIGHT_LEVELS, pm25Grade, pm10Grade, pmGradeName, worst,
} from './rules.js';
import { getPosition, fetchWeather, searchPlaceOnline, fetchTripForecast } from './weather.js';
import { startCamera, stopCamera, measure } from './light.js';
import { recommendClothes, packingList, STAY_CHECKS, CLOTHES } from './outing.js';
import { findPlaces } from './places.js';
import { judgeNoise, noiseRef } from './noise.js';
import { measureNoise, DEFAULT_OFFSET } from './sound.js';

/* ---------- 저장소 (각자 폰에만 저장) ---------- */
const store = {
  get(k, d) { try { const v = localStorage.getItem('mm.' + k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem('mm.' + k, JSON.stringify(v)); } catch { /* 저장 불가 환경 */ } },
};

const state = {
  dogs: store.get('dogs', []),
  activeId: store.get('activeId', null),
  place: store.get('place', 'home'),
  t: store.get('t', 23),
  h: store.get('h', 50),
  weather: reviveWeather(store.get('weather', null)),
  light: { level: null, color: null, flicker: 'unknown', lux: null, auto: null },
  log: store.get('log', []),
  editingId: null,
  trip: store.get('trip', { place: null, start: null, nights: 1, checked: {}, stay: {}, result: null }),
};

function reviveWeather(w) {
  if (!w) return null;
  // 3시간 넘은 날씨는 버림
  if (Date.now() - (w.fetchedAt || 0) > 3 * 3600 * 1000) return null;
  return { ...w, sunrise: w.sunrise ? new Date(w.sunrise) : null, sunset: w.sunset ? new Date(w.sunset) : null };
}

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const activeDog = () => state.dogs.find((d) => d.id === state.activeId) || state.dogs[0] || null;

function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('on');
  clearTimeout(toast.timer); toast.timer = setTimeout(() => t.classList.remove('on'), 2200);
}

const LV_ICON = { good: '😊', caution: '🤔', danger: '🚨' };
const itemHtml = (i) => `<div class="item lv-${i.level}"><i class="dot"></i><div><b>${esc(i.title || i.text)}</b>${i.advice ? `<span>${esc(i.advice)}</span>` : ''}</div></div>`;

/* ---------- 탭 ---------- */
function go(tab) {
  $$('.tab').forEach((s) => (s.hidden = s.dataset.tab !== tab));
  $$('.tabs button').forEach((b) => b.classList.toggle('on', b.dataset.go === tab));
  if (tab !== 'light') { stopCamera($('#camVideo')); camOff(); stopLux(); }
  if (tab !== 'now') stopBle();
  else if (state.ble?.selectedId) startBle();
  if (tab === 'log') renderLog();
  if (tab === 'light') renderLight();
  if (tab === 'trip') renderTrip();
  window.scrollTo({ top: 0 });
}
$$('.tabs button').forEach((b) => b.addEventListener('click', () => go(b.dataset.go)));
$('#dogChip').addEventListener('click', () => {
  if (state.dogs.length > 1) {
    const i = state.dogs.findIndex((d) => d.id === activeDog()?.id);
    state.activeId = state.dogs[(i + 1) % state.dogs.length].id;
    store.set('activeId', state.activeId);
    renderAll();
    toast(`${activeDog().name} 기준으로 볼게요`);
  } else go('dog');
});

/* ---------- 지금 체크 ---------- */
$$('#places button').forEach((b) => b.addEventListener('click', () => {
  state.place = b.dataset.place; store.set('place', state.place); renderNow();
}));

$$('[data-step]').forEach((b) => b.addEventListener('click', () => {
  const k = b.dataset.step; const d = Number(b.dataset.d);
  const [min, max] = k === 't' ? [-10, 45] : [5, 100];
  state[k] = Math.min(max, Math.max(min, Math.round((state[k] + d) * 10) / 10));
  store.set(k, state[k]); renderNow();
}));

$('#weatherBtn').addEventListener('click', loadWeather);

async function loadWeather() {
  const btn = $('#weatherBtn');
  btn.disabled = true; btn.textContent = '불러오는 중…';
  try {
    const pos = await getPosition();
    const w = await fetchWeather(pos);
    state.weather = { ...w, fetchedAt: Date.now() };
    store.set('weather', state.weather);
  } catch (e) {
    $('#weatherBody').innerHTML = `<p class="weather-empty">${esc(e.message)}</p>`;
    btn.disabled = false; btn.textContent = '📍 다시 시도'; return;
  }
  btn.disabled = false; btn.textContent = '↻ 새로고침';
  renderNow(); renderLight();
}

function nowResults() {
  const dog = activeDog();
  const indoorPlace = state.place === 'home' || state.place === 'out' || state.place === 'car';
  const indoor = indoorPlace ? judgeIndoor(state.t, state.h, dog) : [];
  const walk = state.weather ? judgeWalk(state.weather, dog) : null;
  return { dog, indoorPlace, indoor, walk };
}

function renderNow() {
  $$('#places button').forEach((b) => b.classList.toggle('on', b.dataset.place === state.place));
  const { dog, indoorPlace, indoor, walk } = nowResults();

  $('#tVal').textContent = state.t;
  $('#hVal').textContent = state.h;
  const live = bleLive();
  $$('#indoorCard .stepper').forEach((s) => s.classList.toggle('live', !!live));
  $('#indoorCard .sub').innerHTML = live
    ? `📡 <b>${esc(live.name)}</b> 실측값이에요<span class="live-badge">실측</span>`
    : '집 온도계나 에어컨에 표시된 값을 넣어 주세요.';
  $('#indoorCard').hidden = !indoorPlace;
  $('#carCard').hidden = state.place !== 'car';
  $('#indoorResult').innerHTML = indoor.map(itemHtml).join('');
  renderClothes(dog);

  // 날씨 카드
  const w = state.weather;
  if (w) {
    $('#weatherBtn').textContent = '↻ 새로고침';
    const g25 = w.pm25 != null ? pm25Grade(w.pm25) : null;
    const g10 = w.pm10 != null ? pm10Grade(w.pm10) : null;
    const hm = (d) => (d ? d.toLocaleTimeString('ko-KR', { hour: 'numeric', minute: '2-digit' }) : '-');
    $('#weatherBody').innerHTML = `
      <div class="wx-main"><span class="ic">${w.icon}</span>
        <div><div class="t">${Math.round(w.airT)}℃</div><div class="d">${esc(w.desc)} · 체감 ${Math.round(w.apparentT)}℃ · 습도 ${w.humidity}%</div></div></div>
      <div class="wx-grid">
        <div><small>초미세먼지</small><b class="pm-${g25 ?? 1}">${g25 != null ? pmGradeName(g25) : '-'}</b></div>
        <div><small>미세먼지</small><b class="pm-${g10 ?? 1}">${g10 != null ? pmGradeName(g10) : '-'}</b></div>
        <div><small>자외선</small><b>${w.uv != null ? Math.round(w.uv) : '-'}</b></div>
        <div><small>일출</small><b>${hm(w.sunrise)}</b></div>
        <div><small>일몰</small><b>${hm(w.sunset)}</b></div>
        <div><small>바람</small><b>${w.wind != null ? Math.round(w.wind / 3.6) + 'm/s' : '-'}</b></div>
      </div>
      <div class="wx-time">${new Date(w.fetchedAt).toLocaleTimeString('ko-KR', { hour: 'numeric', minute: '2-digit' })}에 불러옴 · Open-Meteo</div>`;
  }

  // 산책 카드
  $('#walkCard').hidden = !walk || state.place === 'car';
  if (walk) {
    $('#walkBody').innerHTML = `<div class="walk-verdict lv-${walk.level}">${walk.label}</div>
      <div class="results">${walk.reasons.map((r) => itemHtml({ level: r.level, title: r.text })).join('')}</div>`;
  }

  // 종합
  const levels = [...indoor.map((i) => i.level)];
  if (state.place === 'walk' && walk) levels.push(walk.level);
  if (state.place === 'car') levels.push('danger');
  const sum = $('#summary');
  if (!levels.length) {
    sum.className = 'summary';
    sum.innerHTML = state.place === 'walk' ? '' : '';
    if (state.place === 'walk' && !walk) {
      sum.className = 'summary lv-caution';
      sum.innerHTML = `<div class="big">📍</div><div><b>날씨를 불러와 주세요</b><span>산책 판단에는 현재 위치의 날씨가 필요해요.</span></div>`;
    }
    return;
  }
  const s = summarize(levels);
  const name = dog?.name || '강아지';
  const msg = state.place === 'car'
    ? '잠깐이라도 차 안에 혼자 두면 위험해요.'
    : s.level === 'good' ? `${name}에게 지금 환경은 괜찮아요.` : '아래 항목을 확인해 주세요.';
  sum.className = `summary lv-${s.level}`;
  sum.innerHTML = `<div class="big">${LV_ICON[s.level]}</div><div><b>${s.label}</b><span>${esc(msg)}</span></div>`;
}

function clothesRow(label, r) {
  const extras = r.extras.map((x) => `<i class="extra">+ ${esc(x)}</i>`).join('');
  return `<div class="cl-row"><div class="ic">${r.icon}</div><div><small>${label}</small><b>${esc(r.title)}</b><span>${esc(r.advice)}</span>${extras ? `<div>${extras}</div>` : ''}</div></div>`;
}

function renderClothes(dog) {
  const rows = [];
  const w = state.weather;
  if (state.place === 'car') { $('#clothesCard').hidden = true; return; }
  $('#clothesCard').hidden = false;
  if (w) rows.push(clothesRow('🚶 산책·바깥', recommendClothes({ temp: w.apparentT, context: 'outdoor', code: w.code, windMs: w.wind != null ? w.wind / 3.6 : null }, dog)));
  if (state.place === 'home' || state.place === 'out') rows.push(clothesRow(state.place === 'home' ? '🏠 집 안' : '☕ 실내에 들어가면', recommendClothes({ temp: state.t, context: 'indoor' }, dog)));
  $('#clothesBody').innerHTML = rows.join('');
}

$('#saveNow').addEventListener('click', () => {
  const { dog, indoor, walk } = nowResults();
  const lines = [...indoor.map((i) => i.title)];
  if (walk && state.place !== 'car') lines.push(`산책: ${walk.label}`);
  if (state.weather) lines.push(`바깥 ${Math.round(state.weather.airT)}℃ · 습도 ${state.weather.humidity}%`);
  if (!lines.length) return toast('저장할 내용이 없어요. 날씨를 먼저 불러와 주세요.');
  const levels = indoor.map((i) => i.level);
  if (state.place === 'walk' && walk) levels.push(walk.level);
  if (state.place === 'car') levels.push('danger');
  addLog({ kind: 'env', place: state.place, level: worst(levels), lines, dog });
});

/* ---------- 조명 ---------- */
const PLACE_NAME = { home: '🏠 집', walk: '🚶 산책', out: '☕ 외출지 실내', car: '🚗 차 안' };
const TOD_NAME = { day: '☀️ 낮', evening: '🌇 저녁', night: '🌙 밤' };
const LEVEL_ICON = { dark: '🌑', dim: '🌘', bright: '🌕', vbright: '☀️' };

$('#levelChoices').innerHTML = LIGHT_LEVELS.map((l) => `<button type="button" data-v="${l.id}"><span class="lvl">${LEVEL_ICON[l.id]}</span><b>${l.name}</b><span>${l.hint}</span></button>`).join('');
$$('#levelChoices button').forEach((b) => b.addEventListener('click', () => { state.light.level = b.dataset.v; renderLight(); }));
$$('#colorChoices button').forEach((b) => b.addEventListener('click', () => { state.light.color = b.dataset.v; renderLight(); }));
$$('#flickerSeg button').forEach((b) => b.addEventListener('click', () => { state.light.flicker = b.dataset.v; renderLight(); }));

const tod = () => timeOfDay(new Date(), state.weather?.sunrise, state.weather?.sunset);

function camOff() {
  $('#camEmpty').hidden = false;
  $('#camBtn').disabled = false;
  $('#camBtn').textContent = '카메라로 재기';
}

$('#camBtn').addEventListener('click', async () => {
  const video = $('#camVideo'); const btn = $('#camBtn'); const bar = $('#camProgress');
  btn.disabled = true; btn.textContent = '카메라 켜는 중…'; $('#camNote').textContent = '';
  try {
    await startCamera(video);
    $('#camEmpty').hidden = true;
    btn.textContent = '가만히 비춰 주세요…';
    await new Promise((r) => setTimeout(r, 900)); // 자동 노출이 안정될 시간
    bar.classList.add('on');
    const res = await measure(video, { onProgress: (p) => (bar.firstElementChild.style.width = `${p * 100}%`) });
    bar.classList.remove('on'); bar.firstElementChild.style.width = '0';
    state.light.auto = res;
    if (res.lux != null && state.light.source !== 'sensor') { state.light.lux = res.lux; state.light.level = luxToLevel(res.lux); state.light.source = 'camera'; }
    if (res.flicker === 'yes' && state.light.flicker === 'unknown') state.light.flicker = 'yes';
    const notes = [];
    notes.push(res.lux != null ? `밝기를 약 ${res.lux.toLocaleString()} lux로 추정했어요.` : '이 폰은 카메라 노출값을 주지 않아 밝기는 직접 골라 주세요.');
    notes.push({ yes: '줄무늬가 감지됐어요. 화면을 보고 한 번 더 확인해 주세요.', maybe: '줄무늬일 수도 있는 무늬가 보여요. 화면을 보고 직접 골라 주세요.', no: '자동 분석으로는 줄무늬가 안 보여요. 그래도 화면을 보고 확인해 주세요.' }[res.flicker]);
    $('#camNote').textContent = notes.join(' ');
    btn.disabled = false; btn.textContent = '다시 재기';
    renderLight();
    // 미리보기는 15초 더 켜 두어 줄무늬를 눈으로 확인할 수 있게 한 뒤 끈다
    clearTimeout(camOff.timer);
    camOff.timer = setTimeout(() => { stopCamera(video); camOff(); }, 15000);
  } catch (e) {
    bar.classList.remove('on');
    stopCamera(video); camOff();
    $('#camNote').textContent = e.message;
  }
});

function renderLight() {
  const t = tod();
  $('#todBadge').textContent = TOD_NAME[t] + (state.weather ? '' : ' (시계 기준)');
  const L = state.light;
  $$('#levelChoices button').forEach((b) => b.classList.toggle('on', b.dataset.v === L.level));
  $$('#colorChoices button').forEach((b) => b.classList.toggle('on', b.dataset.v === L.color));
  $$('#flickerSeg button').forEach((b) => b.classList.toggle('on', b.dataset.v === L.flicker));
  $('#luxLine').textContent = L.lux == null
    ? '지금 공간의 밝기와 가장 가까운 것을 골라 주세요.'
    : L.source === 'sensor'
      ? `조도 센서로 잰 ${L.lux.toLocaleString()} lux 기준으로 골랐어요.`
      : `카메라 추정 약 ${L.lux.toLocaleString()} lux예요. 실제와 다르면 직접 바꿔 주세요.`;

  if (!L.level) { $('#lightResult').innerHTML = ''; return; }
  const r = judgeLight({ level: L.level, color: L.color || 'unknown', flicker: L.flicker, tod: t }, activeDog() || {});
  $('#lightResult').innerHTML = `<article class="card"><h2>조명 판정</h2><div class="results">${r.items.map(itemHtml).join('')}</div></article>`;
}

$('#saveLight').addEventListener('click', () => {
  const L = state.light;
  if (!L.level) return toast('밝기를 먼저 골라 주세요.');
  const r = judgeLight({ level: L.level, color: L.color || 'unknown', flicker: L.flicker, tod: tod() }, activeDog() || {});
  const lv = LIGHT_LEVELS.find((x) => x.id === L.level).name;
  addLog({ kind: 'light', place: state.place, level: r.level, lines: [`조명 ${lv}${L.lux != null ? ` (약 ${L.lux} lux)` : ''}`, ...r.items.map((i) => i.title)], dog: activeDog() });
});

/* ---------- 소음 ---------- */
state.noise = null;
state.micOffset = store.get('micOffset', DEFAULT_OFFSET);

function showDb(db) {
  $('#dbNow').textContent = Math.round(db);
  $('#dbBar').style.left = `calc(${Math.min(100, Math.max(0, ((db - 20) / 80) * 100))}% - 2px)`;
  $('#dbRef').textContent = `${noiseRef(db)} 정도`;
}

function renderNoise() {
  const n = state.noise;
  if (!n) { $('#noiseResult').innerHTML = ''; return; }
  const r = judgeNoise(n, activeDog());
  $('#noiseResult').innerHTML = r.items.map(itemHtml).join('');
}

async function runNoise({ calibrate = false } = {}) {
  const btn = calibrate ? $('#calibBtn') : $('#noiseBtn');
  const label = btn.textContent;
  $('#noiseBtn').disabled = true; $('#calibBtn').disabled = true;
  btn.textContent = '측정 중… 5초';
  try {
    const m = await measureNoise({
      seconds: 5, offset: state.micOffset,
      onTick: (db, p) => { showDb(db); btn.textContent = `측정 중… ${Math.max(1, Math.ceil(5 - p * 5))}초`; },
    });
    if (calibrate) {
      // 측정 평균이 35dB가 되도록 보정값 조정
      state.micOffset = Math.round((state.micOffset + (35 - m.leq)) * 10) / 10;
      store.set('micOffset', state.micOffset);
      $('#calibNote').textContent = `보정했어요 (보정값 ${state.micOffset}). 이제부터 이 폰 기준으로 더 정확해요.`;
      showDb(35);
    } else {
      state.noise = m;
      showDb(m.leq);
      $('#dbRef').textContent = `평균 ${Math.round(m.leq)}dB · 최대 ${Math.round(m.max)}dB · ${noiseRef(m.leq)} 정도`;
      renderNoise();
    }
  } catch (e) {
    toast(e.message);
  }
  btn.textContent = label;
  $('#noiseBtn').disabled = false; $('#calibBtn').disabled = false;
}

$('#noiseBtn').addEventListener('click', () => runNoise());
$('#calibBtn').addEventListener('click', () => runNoise({ calibrate: true }));
$('#calibReset').addEventListener('click', () => {
  state.micOffset = DEFAULT_OFFSET; store.set('micOffset', DEFAULT_OFFSET);
  $('#calibNote').textContent = '보정을 초기화했어요.';
});
if (state.micOffset !== DEFAULT_OFFSET) $('#calibNote').textContent = `이 폰은 보정되어 있어요 (보정값 ${state.micOffset}).`;

$('#saveNoise').addEventListener('click', () => {
  const n = state.noise;
  if (!n) return toast('소음을 먼저 재 주세요.');
  const r = judgeNoise(n, activeDog());
  addLog({ kind: 'noise', place: state.place, level: r.level, lines: [`평균 ${Math.round(n.leq)}dB · 최대 ${Math.round(n.max)}dB (${noiseRef(n.leq)} 정도)`, ...r.items.map((i) => i.title)], dog: activeDog() });
});

/* ---------- 여행 ---------- */
const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const md = (s, opt = { month: 'numeric', day: 'numeric', weekday: 'short' }) => new Date(s + 'T00:00').toLocaleDateString('ko-KR', opt);
const saveTrip = () => store.set('trip', state.trip);

$('#tripStart').min = ymd(new Date());

function placeButtons(list, emptyMsg) {
  const box = $('#placeResults');
  if (!list.length) { box.innerHTML = `<span class="none">${esc(emptyMsg)}</span>`; return; }
  box.innerHTML = list.map((p, i) => `<button type="button" data-i="${i}" class="${state.trip.place?.name === p.name && state.trip.place?.region === p.region ? 'on' : ''}">${esc(p.name)}${p.region ? `<small>${esc(p.region)}</small>` : ''}</button>`).join('');
  $$('button', box).forEach((b) => b.addEventListener('click', () => {
    state.trip.place = list[Number(b.dataset.i)];
    saveTrip();
    $$('button', box).forEach((x) => x.classList.toggle('on', x === b));
  }));
}

async function searchTrip() {
  const q = $('#tripQuery').value.trim();
  if (!q) return;
  const local = findPlaces(q);
  if (local.length) return placeButtons(local);
  $('#placeResults').innerHTML = '<span class="none">찾는 중…</span>';
  try { placeButtons(await searchPlaceOnline(q), '목록에 없어요. 가까운 시·군 이름으로 찾거나, 이미 도착했다면 📍를 눌러 주세요.'); }
  catch { placeButtons([], '검색에 실패했어요. 인터넷 연결을 확인해 주세요.'); }
}
$('#tripHereBtn').addEventListener('click', async () => {
  try {
    const p = await getPosition();
    placeButtons([{ name: '지금 있는 곳', region: '', lat: p.lat, lon: p.lon }]);
    $('#placeResults button').click();
  } catch (e) { toast(e.message); }
});
$('#tripSearchBtn').addEventListener('click', searchTrip);
$('#tripQuery').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); searchTrip(); } });
$('#tripQuery').addEventListener('input', () => { const l = findPlaces($('#tripQuery').value); if (l.length) placeButtons(l); });
$('#tripStart').addEventListener('change', (e) => { state.trip.start = e.target.value; saveTrip(); });
$$('.nights button').forEach((b) => b.addEventListener('click', () => {
  state.trip.nights = Math.min(14, Math.max(0, state.trip.nights + Number(b.dataset.n)));
  $('#tripNights').textContent = state.trip.nights; saveTrip();
}));

$('#tripGo').addEventListener('click', async () => {
  const t = state.trip;
  if (!t.place) return toast('여행지를 먼저 골라 주세요');
  if (!t.start) t.start = $('#tripStart').value || ymd(new Date());
  const btn = $('#tripGo'); btn.disabled = true; btn.textContent = '예보 불러오는 중…';
  try {
    const f = await fetchTripForecast(t.place, t.start, t.nights);
    const key = `${t.place.name}|${t.start}|${t.nights}`;
    if (t.result?.key !== key) t.checked = {}; // 새 여행이면 체크 초기화
    t.result = { key, ...f, place: t.place, start: t.start, nights: t.nights, fetchedAt: Date.now() };
    saveTrip();
    renderTrip();
    $('#tripResult').scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch { toast('예보를 불러오지 못했어요'); }
  btn.disabled = false; btn.textContent = '예보 보고 준비물 만들기';
});

function renderTrip() {
  const t = state.trip; const dog = activeDog();
  $('#tripStart').value = t.start || ymd(new Date());
  $('#tripNights').textContent = t.nights;
  if (t.place && !$('#placeResults').children.length) placeButtons([t.place]);

  const r = t.result;
  if (!r) { $('#tripResult').innerHTML = ''; }
  else {
    const endDate = new Date(r.start + 'T00:00'); endDate.setDate(endDate.getDate() + r.nights);
    const head = `📍 ${esc(r.place.name)} · ${md(r.start)}${r.nights ? ` ~ ${md(ymd(endDate))} · ${r.nights}박` : ' 당일'}`;
    let daysHtml = '';
    if (r.tooFar) daysHtml = '<p class="sub">출발 16일 전부터 예보가 나와요. 지금은 기본 준비물만 보여 드려요.</p>';
    else {
      daysHtml = `<div class="days">${r.days.map((d) => {
        const am = recommendClothes({ temp: d.appMin, context: 'outdoor', code: d.code }, dog);
        const pm = recommendClothes({ temp: d.appMax, context: 'outdoor', code: d.code }, dog);
        return `<div class="day">
          <div class="dt">${md(d.date, { month: 'numeric', day: 'numeric' })}<small>${md(d.date, { weekday: 'short' })}요일</small></div>
          <div class="ic">${d.icon}</div>
          <div class="tt">${Math.round(d.tMin)}~${Math.round(d.tMax)}℃<small>${esc(d.desc)} · 비 ${d.rainProb}%</small></div>
          <div class="cl">아침 ${am.icon} ${CLOTHES[am.pick].name}<br>낮 ${pm.icon} ${CLOTHES[pm.pick].name}</div></div>`;
      }).join('')}</div>`;
      if (r.partial) daysHtml += '<p class="note">뒷부분 날짜는 아직 예보가 없어요. 출발이 가까워지면 다시 눌러 주세요.</p>';
    }
    const month = new Date(r.start + 'T00:00').getMonth() + 1;
    const items = packingList({ days: r.days, month, nights: r.nights }, dog);
    const done = items.filter((i) => t.checked[i.id]).length;
    const groups = [...new Set(items.map((i) => i.group))];
    const listHtml = groups.map((g) => `<h3>${g}</h3>${items.filter((i) => i.group === g).map((i) => `
      <label class="chk ${t.checked[i.id] ? 'done' : ''}"><input type="checkbox" data-pack="${i.id}" ${t.checked[i.id] ? 'checked' : ''}>
        <div><b>${esc(i.text)}</b>${i.why ? `<span>${esc(i.why)}</span>` : ''}</div></label>`).join('')}`).join('');
    $('#tripResult').innerHTML = `
      <article class="card"><h2>${head}</h2>${daysHtml}</article>
      <article class="card"><div class="card-head"><h2>${esc(dog?.name || '강아지')} 준비물</h2><span class="progress">${done}/${items.length} 챙김</span></div>
        <div class="checklist">${listHtml}</div></article>`;
    $$('[data-pack]').forEach((c) => c.addEventListener('change', () => {
      t.checked[c.dataset.pack] = c.checked; saveTrip(); renderTrip();
    }));
  }

  $('#stayList').innerHTML = STAY_CHECKS.map((c) => `
    <label class="chk ${t.stay[c.id] ? 'done' : ''}"><input type="checkbox" data-stay="${c.id}" ${t.stay[c.id] ? 'checked' : ''}>
      <div><b>${esc(c.text)}</b>${c.why ? `<span>${esc(c.why)}</span>` : ''}${c.id === 'vet' ? '<span> · <a href="https://map.naver.com/p/search/24%EC%8B%9C%20%EB%8F%99%EB%AC%BC%EB%B3%91%EC%9B%90" target="_blank" rel="noopener">지도에서 찾기</a></span>' : ''}</div></label>`).join('');
  $$('[data-stay]').forEach((c) => c.addEventListener('change', () => { t.stay[c.dataset.stay] = c.checked; saveTrip(); renderTrip(); }));
}

$('#stayTempBtn').addEventListener('click', () => {
  state.place = 'out'; store.set('place', 'out'); renderNow(); go('now');
});

/* ---------- 기록 ---------- */
function addLog({ kind, place, level, lines, dog }) {
  state.log.unshift({ id: crypto.randomUUID?.() || String(Date.now()), at: Date.now(), kind, place, level, lines, dogName: dog?.name || '' });
  state.log = state.log.slice(0, 300);
  store.set('log', state.log);
  toast('기록에 저장했어요');
}

function renderLog() {
  const list = $('#logList');
  if (!state.log.length) { list.innerHTML = '<div class="empty">아직 기록이 없어요.<br>체크 결과를 저장하면 여기에 쌓여요.</div>'; return; }
  const LBL = { good: '좋음', caution: '주의', danger: '위험' };
  list.innerHTML = state.log.map((e) => `
    <article class="card log-item">
      <div class="log-top">
        <div><b>${e.kind === 'light' ? '💡 조명' : e.kind === 'noise' ? '🔊 소음' : PLACE_NAME[e.place] || ''}</b> ${e.dogName ? `· ${esc(e.dogName)}` : ''}</div>
        <span class="pill lv-${e.level}">${LBL[e.level]}</span>
      </div>
      <div class="when">${new Date(e.at).toLocaleString('ko-KR', { month: 'long', day: 'numeric', weekday: 'short', hour: 'numeric', minute: '2-digit' })}</div>
      <ul class="log-lines">${e.lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>
      <div><button class="log-del" type="button" data-del="${e.id}">삭제</button></div>
    </article>`).join('');
  $$('[data-del]', list).forEach((b) => b.addEventListener('click', () => {
    state.log = state.log.filter((e) => e.id !== b.dataset.del); store.set('log', state.log); renderLog();
  }));
}
$('#clearLog').addEventListener('click', () => {
  if (!state.log.length) return;
  if (confirm('기록을 모두 지울까요? 되돌릴 수 없어요.')) { state.log = []; store.set('log', []); renderLog(); }
});

/* ---------- 우리 강아지 ---------- */
const SIZE = { small: '소형', medium: '중형', large: '대형' };
const COAT = { short: '단모', long: '장모', double: '이중모' };
const AGE = { puppy: '퍼피', adult: '성견', senior: '노견' };

const form = $('#dogForm');
$$('.seg[data-name] button', form).forEach((b) => b.addEventListener('click', () => {
  $$('button', b.parentElement).forEach((x) => x.classList.toggle('on', x === b)); renderPreview();
}));
form.brachy.addEventListener('change', renderPreview);
form.name.addEventListener('input', renderPreview);

function formDog() {
  const pick = (n) => $(`.seg[data-name="${n}"] button.on`, form)?.dataset.v;
  return { name: form.name.value.trim(), size: pick('size'), coat: pick('coat'), age: pick('age'), brachy: form.brachy.checked };
}
function fillForm(d) {
  form.name.value = d?.name || '';
  form.brachy.checked = !!d?.brachy;
  for (const [n, def] of [['size', 'medium'], ['coat', 'long'], ['age', 'adult']]) {
    $$(`.seg[data-name="${n}"] button`, form).forEach((b) => b.classList.toggle('on', b.dataset.v === (d?.[n] || def)));
  }
  renderPreview();
}
function renderPreview() {
  const d = formDog(); const r = dogRange(d);
  $('#rangePreview').innerHTML = `<b>${esc(d.name || '우리 강아지')}</b> 적정 실내 <b>${r.tMin}~${r.tMax}℃</b> · 습도 <b>40~60%</b>${r.notes.length ? `<ul>${r.notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>` : ''}`;
}

form.addEventListener('submit', (ev) => {
  ev.preventDefault();
  const d = formDog();
  if (!d.name) return toast('이름을 적어 주세요');
  if (state.editingId) {
    state.dogs = state.dogs.map((x) => (x.id === state.editingId ? { ...x, ...d } : x));
  } else {
    const id = crypto.randomUUID?.() || String(Date.now());
    state.dogs.push({ id, ...d });
    state.activeId = id;
  }
  const first = state.dogs.length === 1 && !state.editingId;
  state.editingId = null;
  store.set('dogs', state.dogs); store.set('activeId', state.activeId);
  fillForm(null);
  renderAll();
  toast(`${d.name} 저장했어요`);
  if (first) go('now');
});
$('#dogCancel').addEventListener('click', () => { state.editingId = null; fillForm(null); renderDogs(); });

function renderDogs() {
  const a = activeDog();
  $('#dogIntro').hidden = state.dogs.length > 0;
  $('#dogFormTitle').textContent = state.editingId ? '정보 고치기' : state.dogs.length ? '강아지 추가' : '우리 강아지 등록';
  $('#dogCancel').hidden = !state.editingId;
  $('#dogList').innerHTML = state.dogs.map((d) => {
    const r = dogRange(d);
    return `<article class="card dog-card ${a?.id === d.id ? 'active' : ''}">
      <div class="av">🐕</div>
      <div class="info"><b>${esc(d.name)}${a?.id === d.id ? ' · 지금 보는 중' : ''}</b>
        <span>${SIZE[d.size]} · ${COAT[d.coat]} · ${AGE[d.age]}${d.brachy ? ' · 단두종' : ''} | 적정 ${r.tMin}~${r.tMax}℃</span></div>
      <div class="acts">
        ${a?.id === d.id ? '' : `<button class="btn small" type="button" data-pick="${d.id}">선택</button>`}
        <button class="btn small ghost" type="button" data-edit="${d.id}">고치기</button>
      </div></article>`;
  }).join('');
  $$('[data-pick]').forEach((b) => b.addEventListener('click', () => { state.activeId = b.dataset.pick; store.set('activeId', state.activeId); renderAll(); }));
  $$('[data-edit]').forEach((b) => b.addEventListener('click', () => {
    state.editingId = b.dataset.edit; fillForm(state.dogs.find((d) => d.id === b.dataset.edit)); renderDogs();
    form.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }));
  // 고치는 중이면 삭제 버튼 노출
  let del = $('#dogDelete');
  if (state.editingId && !del) {
    del = document.createElement('button');
    del.type = 'button'; del.id = 'dogDelete'; del.className = 'btn ghost'; del.textContent = '삭제';
    del.addEventListener('click', () => {
      const d = state.dogs.find((x) => x.id === state.editingId);
      if (!d || !confirm(`${d.name} 정보를 지울까요?`)) return;
      state.dogs = state.dogs.filter((x) => x.id !== d.id);
      if (state.activeId === d.id) state.activeId = state.dogs[0]?.id || null;
      state.editingId = null; store.set('dogs', state.dogs); store.set('activeId', state.activeId);
      fillForm(null); renderAll();
    });
    $('.row', form).prepend(del);
  } else if (!state.editingId && del) del.remove();
}

$('#shareBtn').addEventListener('click', async () => {
  const url = location.origin + location.pathname;
  const data = { title: '멍멍 환경체크', text: '지금 있는 곳이 우리 강아지에게 괜찮은지 바로 확인해 봐요 🐶', url };
  try {
    if (navigator.share) await navigator.share(data);
    else { await navigator.clipboard.writeText(url); toast('링크를 복사했어요'); }
  } catch (e) { if (e.name !== 'AbortError') toast('공유하지 못했어요'); }
});

/* ---------- 앱(네이티브) 전용: 조도 센서 · 블루투스 온습도계 ---------- */
// 웹 버전에서는 아무것도 하지 않는다. 앱에서는 www/js/native.js(native/bridge.js 번들)를 불러온다.
const isNative = !!window.Capacitor?.isNativePlatform?.();
let nat = null;
let luxOn = false;
let bleTimer = null;
let bleDrawAt = 0;
state.ble = { devices: {}, selectedId: store.get('bleId', null), live: null, scanning: false };

// 1분 안에 받은 값만 "실측"으로 본다
function bleLive() {
  const l = state.ble.live;
  return l && Date.now() - l.at < 60 * 1000 ? l : null;
}

async function initNative() {
  if (!isNative) return;
  try { await import('./native.js'); nat = window.mmNative; } catch (e) { console.warn('native load failed', e); return; }
  $$('.web-only').forEach((el) => (el.hidden = true));
  $('#sensorBox').hidden = false;
  if (await nat.light.available()) $('#luxBox').hidden = false;
  if (state.ble.selectedId && !$('#tab-now').hidden) startBle(); // 전에 고른 온습도계가 있으면 자동 연결
  setInterval(() => { if (state.ble.live) renderNow(); }, 15000); // 실측이 끊기면 배지를 내리기 위해
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { stopBle(); stopLux(); } else if (!$('#tab-now').hidden && state.ble.selectedId) startBle();
  });
}

function onLux(lux) {
  const v = Math.round(lux);
  const lv = LIGHT_LEVELS.find((l) => l.id === luxToLevel(v));
  $('#luxNow').textContent = v.toLocaleString();
  $('#luxRef').textContent = `${lv.name} — ${lv.hint}`;
  Object.assign(state.light, { lux: v, level: lv.id, source: 'sensor' });
  renderLight();
}
async function stopLux() {
  if (!luxOn) return;
  luxOn = false;
  $('#luxBtn').textContent = '재기 시작';
  await nat?.light.stop();
}
$('#luxBtn').addEventListener('click', async () => {
  if (luxOn) return stopLux();
  try {
    await nat.light.start(onLux);
    luxOn = true;
    $('#luxBtn').textContent = '멈추기';
  } catch (e) { toast(e.message || '조도 센서를 켜지 못했어요'); }
});

async function startBle() {
  if (!nat || state.ble.scanning) return;
  state.ble.scanning = true;
  $('#bleBtn').textContent = '멈추기';
  $('#bleNote').textContent = '주변 온습도계를 찾고 있어요…';
  try {
    await nat.ble.start(onReading);
    clearTimeout(bleTimer);
    bleTimer = setTimeout(() => {
      if (state.ble.scanning && !Object.keys(state.ble.devices).length) {
        $('#bleNote').textContent = '찾지 못했어요. 온습도계가 5m 안에 있는지, 폰 블루투스가 켜져 있는지 확인해 주세요.';
      }
    }, 15000);
  } catch (e) {
    state.ble.scanning = false;
    $('#bleBtn').textContent = '찾기';
    $('#bleNote').textContent = e.message || '블루투스를 켜지 못했어요. "근처 기기" 권한을 허용해 주세요.';
  }
}
async function stopBle() {
  if (!state.ble.scanning) return;
  state.ble.scanning = false;
  clearTimeout(bleTimer);
  $('#bleBtn').textContent = '찾기';
  await nat?.ble.stop();
}
$('#bleBtn').addEventListener('click', () => (state.ble.scanning ? stopBle() : startBle()));

function useReading(r) {
  state.ble.live = r;
  state.t = r.temp;
  state.h = r.humidity;
  renderNow();
}
function onReading(r) {
  state.ble.devices[r.id] = r;
  if (r.id === state.ble.selectedId) useReading(r);
  if (Date.now() - bleDrawAt > 1000) { bleDrawAt = Date.now(); renderBleList(); }
}
function renderBleList() {
  const list = Object.values(state.ble.devices).sort((a, b) => b.rssi - a.rssi);
  $('#bleNote').textContent = list.length
    ? (state.ble.selectedId ? '고른 온습도계 값이 실내 온습도에 자동으로 들어가요.' : '쓸 온습도계를 눌러 골라 주세요.')
    : $('#bleNote').textContent;
  $('#bleList').innerHTML = list.map((d) => `
    <button type="button" class="ble-dev ${d.id === state.ble.selectedId ? 'on' : ''}" data-ble="${esc(d.id)}">
      <div><b>${esc(d.name)}</b><small>${esc(d.model)} · 배터리 ${d.battery}% · 신호 ${d.rssi}</small></div>
      <div class="val">${d.temp}℃ · ${d.humidity}%</div>
    </button>`).join('');
  $$('[data-ble]').forEach((b) => b.addEventListener('click', () => {
    state.ble.selectedId = b.dataset.ble;
    store.set('bleId', state.ble.selectedId);
    useReading(state.ble.devices[state.ble.selectedId]);
    renderBleList();
    toast('이 온습도계 값을 쓸게요');
  }));
}

/* ---------- 공통 ---------- */
function renderHeader() {
  const d = activeDog();
  $('#dogChip').textContent = d ? `🐕 ${d.name}${state.dogs.length > 1 ? ' ⇄' : ''}` : '🐶 강아지 등록';
}
function renderAll() { renderHeader(); renderNow(); renderLight(); renderNoise(); renderDogs(); }

fillForm(null);
renderAll();
go(state.dogs.length ? 'now' : 'dog');

if ('serviceWorker' in navigator && location.protocol === 'https:' && !isNative) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
initNative();
