// 판정 기준 모음 — 화면과 분리된 순수 함수. tests/rules.test.js 로 검증한다.
// 근거와 한계는 README.md 참고. 수의학적 진단이 아니라 생활 안내용 기준이다.

export const LEVEL = { GOOD: 'good', CAUTION: 'caution', DANGER: 'danger' };
const RANK = { good: 0, caution: 1, danger: 2 };

export function worst(levels) {
  return levels.reduce((a, b) => (RANK[b] > RANK[a] ? b : a), LEVEL.GOOD);
}

const round1 = (n) => Math.round(n * 10) / 10;

// 받침 유무에 따라 이/가 고르기: 콩 → 콩이, 초코 → 초코가
export function iga(word) {
  const c = word.charCodeAt(word.length - 1);
  if (c < 0xac00 || c > 0xd7a3) return word + '이(가)';
  return word + ((c - 0xac00) % 28 ? '이' : '가');
}

/* ---------- 1. 강아지별 적정 범위 ---------- */
// dog: { name, size: small|medium|large, coat: short|long|double, brachy: bool, age: puppy|adult|senior }
export function dogRange(dog) {
  dog = dog || {};
  let tMin = 20;
  let tMax = 25;
  const notes = [];

  if (dog.brachy) { tMax -= 2; notes.push('단두종이라 더위에 특히 약해요'); }
  if (dog.age === 'senior') { tMax -= 1; tMin += 1; notes.push('노견은 체온 조절이 느려요'); }
  if (dog.age === 'puppy') { tMax -= 1; tMin += 1; notes.push('어린 강아지는 체온 조절이 서툴러요'); }
  if (dog.coat === 'double') { tMax -= 2; tMin -= 2; notes.push('이중모라 더위엔 약하고 추위엔 강한 편이에요'); }
  if (dog.coat === 'short' && dog.size === 'small') { tMin += 2; notes.push('소형 단모견은 추위를 잘 타요'); }

  // 더위·추위 보정이 겹쳐 범위가 좁아지면 더위 쪽(더 위험)을 지키고 하한을 내린다
  if (tMax - tMin < 2) { tMin = tMax - 2; notes.push('더위와 추위 기준이 겹쳐서 더 위험한 더위 쪽을 우선했어요'); }
  return { tMin, tMax, hMin: 40, hMax: 60, heatSensitive: tMax <= 23, coldSensitive: tMin >= 22, notes };
}

/* ---------- 2. 실내 온·습도 ---------- */
// 체감(열지수) — 미국 기상청(NWS) 방식. 섭씨로 받아 섭씨로 돌려준다.
export function heatIndexC(tC, rh) {
  const T = tC * 9 / 5 + 32;
  let hi = 0.5 * (T + 61 + (T - 68) * 1.2 + rh * 0.094);
  if ((hi + T) / 2 >= 80) {
    hi = -42.379 + 2.04901523 * T + 10.14333127 * rh - 0.22475541 * T * rh
      - 0.00683783 * T * T - 0.05481717 * rh * rh + 0.00122874 * T * T * rh
      + 0.00085282 * T * rh * rh - 0.00000199 * T * T * rh * rh;
    if (rh < 13 && T >= 80 && T <= 112) hi -= ((13 - rh) / 4) * Math.sqrt((17 - Math.abs(T - 95)) / 17);
    else if (rh > 85 && T >= 80 && T <= 87) hi += ((rh - 85) / 10) * ((87 - T) / 5);
  }
  return round1((hi - 32) * 5 / 9);
}

export function judgeIndoorTemp(t, dog) {
  const r = dogRange(dog);
  const name = dog?.name || '강아지';
  if (t >= 30) return { level: LEVEL.DANGER, title: `실내 ${t}℃ — 너무 더워요`, advice: `${name}에게 위험한 온도예요. 바로 에어컨이나 선풍기를 켜고 시원한 물을 주세요.` };
  if (t <= 10) return { level: LEVEL.DANGER, title: `실내 ${t}℃ — 너무 추워요`, advice: `${iga(name)} 떨 수 있어요. 난방을 켜고 담요를 깔아 주세요.` };
  if (t > r.tMax) {
    const d = round1(t - r.tMax);
    return d > 3
      ? { level: LEVEL.DANGER, title: `실내 ${t}℃ — 더워요`, advice: `${name}의 적정 상한(${r.tMax}℃)보다 ${d}℃ 높아요. 지금 온도를 낮춰 주세요.` }
      : { level: LEVEL.CAUTION, title: `실내 ${t}℃ — 조금 더워요`, advice: `${name}에게는 ${d}℃만 낮춰 주면 딱 좋아요 (적정 ${r.tMin}~${r.tMax}℃).` };
  }
  if (t < r.tMin) {
    const d = round1(r.tMin - t);
    return d > 4
      ? { level: LEVEL.DANGER, title: `실내 ${t}℃ — 추워요`, advice: `${name}의 적정 하한(${r.tMin}℃)보다 ${d}℃ 낮아요. 난방이나 옷, 담요를 챙겨 주세요.` }
      : { level: LEVEL.CAUTION, title: `실내 ${t}℃ — 조금 쌀쌀해요`, advice: `${name}에게는 ${d}℃만 올려 주거나 포근한 잠자리를 만들어 주세요 (적정 ${r.tMin}~${r.tMax}℃).` };
  }
  return { level: LEVEL.GOOD, title: `실내 ${t}℃ — 적당해요`, advice: `${name}에게 맞는 온도예요 (적정 ${r.tMin}~${r.tMax}℃).` };
}

export function judgeHumidity(h) {
  if (h > 80) return { level: LEVEL.DANGER, title: `습도 ${h}% — 매우 습해요`, advice: '열이 몸 밖으로 잘 안 빠져요. 제습기나 에어컨 제습을 켜 주세요. 피부병도 생기기 쉬워요.' };
  if (h > 60) return { level: LEVEL.CAUTION, title: `습도 ${h}% — 습한 편이에요`, advice: '헐떡임으로 체온을 식히기 어려워져요. 환기나 제습을 해 주세요.' };
  if (h < 30) return { level: LEVEL.CAUTION, title: `습도 ${h}% — 건조해요`, advice: '코와 피부, 호흡기가 건조해져요. 가습기나 젖은 수건을 두세요.' };
  if (h < 40) return { level: LEVEL.CAUTION, title: `습도 ${h}% — 조금 건조해요`, advice: '가습을 살짝 해 주면 좋아요.' };
  return { level: LEVEL.GOOD, title: `습도 ${h}% — 적당해요`, advice: '40~60% 사이로 좋아요.' };
}

// 고온 + 고습이 겹칠 때 열사병 위험 판정
export function judgeHeatStress(t, h, dog) {
  const r = dogRange(dog);
  const hi = heatIndexC(t, h);
  const name = dog?.name || '강아지';
  if (hi >= r.tMax + 6) return { level: LEVEL.DANGER, heatIndex: hi, title: `체감 ${hi}℃ — 열사병 주의`, advice: `온도와 습도가 겹쳐 ${iga(name)} 체감하는 더위가 커요. 심하게 헐떡이거나 잇몸이 붉어지면 바로 시원한 곳으로 옮기세요.` };
  if (hi >= r.tMax + 3) return { level: LEVEL.CAUTION, heatIndex: hi, title: `체감 ${hi}℃ — 후덥지근해요`, advice: '습도 때문에 실제보다 덥게 느껴요. 제습과 환기를 같이 해 주세요.' };
  return null;
}

export function judgeIndoor(t, h, dog) {
  const items = [];
  if (Number.isFinite(t)) items.push({ key: 'temp', ...judgeIndoorTemp(t, dog) });
  if (Number.isFinite(h)) items.push({ key: 'humidity', ...judgeHumidity(h) });
  if (Number.isFinite(t) && Number.isFinite(h)) {
    const hs = judgeHeatStress(t, h, dog);
    if (hs) items.push({ key: 'heat', ...hs });
  }
  return items;
}

/* ---------- 3. 미세먼지 (환경부 예보 등급) ---------- */
const PM_NAMES = ['좋음', '보통', '나쁨', '매우나쁨'];
export function pm25Grade(v) { return v <= 15 ? 0 : v <= 35 ? 1 : v <= 75 ? 2 : 3; }
export function pm10Grade(v) { return v <= 30 ? 0 : v <= 80 ? 1 : v <= 150 ? 2 : 3; }
export function pmGradeName(g) { return PM_NAMES[g]; }

/* ---------- 4. 산책 ---------- */
// 햇빛을 받은 아스팔트 표면 온도 추정. 일사량 1000W/m²에서 기온보다 약 25℃ 높다는 관측치를 단순화했다.
export function estimateAsphaltC(airT, shortwave = 0, isDay = true) {
  return round1(airT + 0.025 * Math.max(0, shortwave) + (isDay ? 0 : 1));
}

// w: { airT, apparentT, shortwave, isDay, pm25, pm10, uv }
export function judgeWalk(w, dog) {
  dog = dog || {};
  const r = dogRange(dog);
  const reasons = [];
  // 더위에 약한 아이는 기준을 낮춤: 단두종 4℃, 그 밖에 더위 민감 3℃
  const heatShift = dog.brachy ? 4 : r.heatSensitive ? 3 : 0;
  const t = Number.isFinite(w.apparentT) ? w.apparentT : w.airT;

  if (t >= 32 - heatShift) reasons.push({ level: LEVEL.DANGER, text: `체감 ${t}℃ — 한낮 산책은 위험해요. 이른 아침이나 해 진 뒤로 미뤄 주세요.` });
  else if (t >= 27 - heatShift) reasons.push({ level: LEVEL.CAUTION, text: `체감 ${t}℃ — 덥습니다. 그늘 위주로 짧게, 물을 꼭 챙기세요.` });

  const small = dog.size === 'small' || dog.coat === 'short' || dog.age === 'senior' || dog.age === 'puppy';
  if (t <= (small ? -10 : -15)) reasons.push({ level: LEVEL.DANGER, text: `체감 ${t}℃ — 너무 추워요. 실내 놀이로 대신해 주세요.` });
  else if (t <= (small ? 0 : -5)) reasons.push({ level: LEVEL.CAUTION, text: `체감 ${t}℃ — 추워요. 옷을 입히고 짧게 다녀오세요. 제설제 묻은 발은 닦아 주세요.` });

  if (Number.isFinite(w.airT)) {
    const asphalt = estimateAsphaltC(w.airT, w.shortwave, w.isDay);
    if (asphalt >= 52) reasons.push({ level: LEVEL.DANGER, text: `아스팔트 약 ${asphalt}℃ 추정 — 발바닥 화상 위험! 손등을 7초 대 보고 뜨거우면 나가지 마세요.` });
    else if (asphalt >= 45) reasons.push({ level: LEVEL.CAUTION, text: `아스팔트 약 ${asphalt}℃ 추정 — 뜨거울 수 있어요. 흙길·잔디 위주로 걸어 주세요.` });
  }

  if (Number.isFinite(w.pm25) || Number.isFinite(w.pm10)) {
    const g = Math.max(Number.isFinite(w.pm25) ? pm25Grade(w.pm25) : 0, Number.isFinite(w.pm10) ? pm10Grade(w.pm10) : 0);
    if (g === 3) reasons.push({ level: LEVEL.DANGER, text: '미세먼지 매우나쁨 — 오늘 산책은 쉬고 실내 놀이를 해 주세요.' });
    else if (g === 2) reasons.push({ level: LEVEL.CAUTION, text: '미세먼지 나쁨 — 짧게 다녀오고, 다녀와서 발과 얼굴을 닦아 주세요.' });
  }

  if (Number.isFinite(w.uv) && w.uv >= 8) reasons.push({ level: LEVEL.CAUTION, text: `자외선 ${round1(w.uv)} — 매우 강해요. 털이 짧거나 피부가 분홍빛인 아이는 그늘로 다니세요.` });

  const level = worst(reasons.map((x) => x.level));
  const verdict = level === LEVEL.DANGER ? 'postpone' : level === LEVEL.CAUTION ? 'short' : 'ok';
  const label = { ok: '지금 산책 좋아요', short: '짧게 다녀오세요', postpone: '산책은 미뤄 주세요' }[verdict];
  if (!reasons.length) reasons.push({ level: LEVEL.GOOD, text: '날씨와 공기 모두 무난해요. 즐거운 산책 하세요!' });
  return { level, verdict, label, reasons };
}

/* ---------- 5. 조명 ---------- */
export const LIGHT_LEVELS = [
  { id: 'dark', name: '어두움', hint: '물건 윤곽만 보여요 (취침등)', maxLux: 10 },
  { id: 'dim', name: '은은함', hint: '글씨는 보이지만 오래 읽긴 힘들어요', maxLux: 100 },
  { id: 'bright', name: '밝음', hint: '책 읽기 편한 보통 거실 조명', maxLux: 500 },
  { id: 'vbright', name: '매우 밝음', hint: '창가 햇빛, 아주 밝은 조명', maxLux: Infinity },
];
export function luxToLevel(lux) {
  return LIGHT_LEVELS.find((l) => lux < l.maxLux).id;
}

// 일출·일몰(Date)과 현재 시각으로 시간대 판단. 해 지고 1시간 뒤 ~ 해 뜨기 전 = 밤
export function timeOfDay(now, sunrise, sunset) {
  if (!(sunrise instanceof Date) || !(sunset instanceof Date)) {
    const h = now.getHours();
    return h >= 20 || h < 6 ? 'night' : h >= 18 ? 'evening' : 'day';
  }
  if (now < sunrise) return 'night';
  if (now < sunset) return 'day';
  if (now - sunset < 60 * 60 * 1000) return 'evening';
  return 'night';
}

// l: { level: dark|dim|bright|vbright, color: warm|neutral|cool|unknown, flicker: yes|no|unknown, tod: day|evening|night }
export function judgeLight(l, dog) {
  dog = dog || {};
  const name = dog.name || '강아지';
  const items = [];
  const brightish = l.level === 'bright' || l.level === 'vbright';

  if (l.tod === 'night') {
    if (brightish) items.push({ level: LEVEL.CAUTION, title: '잘 시간인데 밝아요', advice: `밤에 밝은 빛은 ${name}의 수면 리듬을 흐트러뜨릴 수 있어요. 잠자리 주변은 은은하게 낮춰 주세요.` });
    else items.push({ level: LEVEL.GOOD, title: '밤 조명 밝기 좋아요', advice: '은은하거나 어두운 지금 정도가 쉬기에 좋아요.' });
    if (l.color === 'cool') items.push({ level: LEVEL.CAUTION, title: '밤인데 푸른빛(주광색)이에요', advice: '밤에는 푸른빛보다 전구색(노란빛)이 수면에 덜 방해돼요.' });
  } else if (l.tod === 'evening') {
    if (l.level === 'vbright') items.push({ level: LEVEL.CAUTION, title: '저녁인데 꽤 밝아요', advice: '이제 서서히 조명을 낮추면 밤잠 준비에 도움이 돼요.' });
    else items.push({ level: LEVEL.GOOD, title: '저녁 조명 무난해요', advice: '해가 진 뒤엔 점점 은은하게 바꿔 주세요.' });
  } else {
    if (l.level === 'dark' || l.level === 'dim') items.push({ level: LEVEL.CAUTION, title: '낮인데 어두워요', advice: `낮에는 밝아야 ${name}의 생체리듬이 잡혀요. 커튼을 열거나 조명을 켜 주세요. 집을 비울 때도 빛이 들게 해 주면 좋아요.` });
    else items.push({ level: LEVEL.GOOD, title: '낮 밝기 좋아요', advice: '낮에 밝은 환경은 활동과 기분에 좋아요. 자연광이면 더 좋아요.' });
  }

  if (l.flicker === 'yes') items.push({ level: LEVEL.CAUTION, title: '조명이 깜빡이는 것 같아요', advice: '강아지는 사람보다 깜빡임을 더 잘 느껴요. 오래 머무는 공간이라면 플리커 프리 조명으로 바꾸거나 밝기 조절(디밍)을 최대로 두세요.' });

  return { level: worst(items.map((i) => i.level)), items };
}

/* ---------- 6. 종합 ---------- */
export function summarize(levels) {
  const l = worst(levels.filter(Boolean));
  return { level: l, label: { good: '좋아요', caution: '살펴 주세요', danger: '지금 조치가 필요해요' }[l] };
}
