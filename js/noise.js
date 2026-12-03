// 소음 판정 기준 (순수 함수, tests/noise.test.js)
import { iga, worst } from './rules.js';
// 강아지는 사람보다 작은 소리, 높은 소리를 잘 듣는다. 폰 마이크로는 사람이 못 듣는 초음파는 잴 수 없다.

// A 가중치 (IEC 61672) — 사람·동물 귀가 덜 민감한 저음을 깎아 체감 소음에 가깝게
export function aWeightDb(f) {
  if (f <= 0) return -Infinity;
  const f2 = f * f;
  const ra = (12194 ** 2 * f2 * f2)
    / ((f2 + 20.6 ** 2) * Math.sqrt((f2 + 107.7 ** 2) * (f2 + 737.9 ** 2)) * (f2 + 12194 ** 2));
  return 20 * Math.log10(ra) + 2.0;
}

// 에너지 평균 (Leq)
export function leq(levels) {
  const v = levels.filter(Number.isFinite);
  if (!v.length) return null;
  return 10 * Math.log10(v.reduce((a, l) => a + 10 ** (l / 10), 0) / v.length);
}

export const NOISE_REFS = [
  [30, '속삭임'], [40, '조용한 도서관'], [50, '조용한 사무실'], [60, '보통 대화'],
  [70, '청소기·시끄러운 식당'], [80, '지하철 안'], [90, '공사장·오토바이'], [100, '불꽃놀이 근처'],
];
export function noiseRef(db) {
  let r = NOISE_REFS[0][1];
  for (const [d, name] of NOISE_REFS) if (db >= d - 5) r = name;
  return r;
}

// m: { leq, max }  (dB, 대략치)
export function judgeNoise(m, dog) {
  dog = dog || {};
  const name = dog.name || '강아지';
  const L = Math.round(m.leq);
  const items = [];
  if (L < 45) items.push({ level: 'good', title: `평균 ${L}dB — 조용해요`, advice: `${iga(name)} 쉬기 좋은 환경이에요.` });
  else if (L < 60) items.push({ level: 'good', title: `평균 ${L}dB — 생활 소음 정도예요`, advice: '대부분의 강아지에게 무난한 수준이에요.' });
  else if (L < 75) items.push({ level: 'caution', title: `평균 ${L}dB — 시끄러운 편이에요`, advice: '오래 머물면 스트레스를 받을 수 있어요. 쉴 때는 조용한 구석이나 이동장 안에 있게 해 주세요.' });
  else if (L < 85) items.push({ level: 'caution', title: `평균 ${L}dB — 많이 시끄러워요`, advice: `사람보다 귀가 예민한 ${name}에게는 더 크게 들려요. 짧게만 머물러 주세요.` });
  else items.push({ level: 'danger', title: `평균 ${L}dB — 너무 시끄러워요`, advice: '귀에 무리가 가고 겁을 먹을 수 있어요. 자리를 옮겨 주세요.' });

  if (Number.isFinite(m.max) && m.max >= 80 && m.max - m.leq >= 15) {
    items.push({ level: m.max >= 95 ? 'danger' : 'caution', title: `갑자기 큰 소리 (최대 ${Math.round(m.max)}dB)`, advice: '갑작스러운 큰 소리는 평균보다 더 놀라게 해요. 소리에 예민한 아이라면 귀를 감싸 주거나 자리를 피해 주세요.' });
  }
  return { level: worst(items.map((i) => i.level)), items };
}

