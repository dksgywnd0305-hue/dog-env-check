import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  dogRange, judgeIndoorTemp, judgeHumidity, judgeHeatStress, judgeIndoor, heatIndexC,
  pm25Grade, pm10Grade, estimateAsphaltC, judgeWalk, luxToLevel, timeOfDay, judgeLight, iga, worst,
} from '../js/rules.js';

const adult = { name: '초코', size: 'medium', coat: 'long', brachy: false, age: 'adult' };
const pug = { name: '콩', size: 'small', coat: 'short', brachy: true, age: 'senior' };
const husky = { name: '설이', size: 'large', coat: 'double', brachy: false, age: 'adult' };

test('기본 적정 범위는 20~25℃, 습도 40~60%', () => {
  const r = dogRange(adult);
  assert.equal(r.tMin, 20); assert.equal(r.tMax, 25);
  assert.equal(r.hMin, 40); assert.equal(r.hMax, 60);
});

test('단두종 노견 소형 단모견은 더위 상한이 낮고 추위 하한이 높다', () => {
  const r = dogRange(pug);
  assert.equal(r.tMax, 22); // 25 -2(단두) -1(노견)
  assert.equal(r.tMin, 20, '범위가 겹치면 더위 상한을 지키고 하한을 내린다');
  assert.ok(r.heatSensitive);
});

test('이중모는 더위 상한과 추위 하한이 모두 내려간다', () => {
  const r = dogRange(husky);
  assert.equal(r.tMax, 23); assert.equal(r.tMin, 18);
});

test('실내 온도 판정', () => {
  assert.equal(judgeIndoorTemp(23, adult).level, 'good');
  assert.equal(judgeIndoorTemp(27, adult).level, 'caution');
  assert.equal(judgeIndoorTemp(29, adult).level, 'danger');
  assert.equal(judgeIndoorTemp(30, husky).level, 'danger');
  assert.equal(judgeIndoorTemp(18, adult).level, 'caution');
  assert.equal(judgeIndoorTemp(10, adult).level, 'danger');
  // 같은 24℃라도 퍼그에게는 덥다
  assert.equal(judgeIndoorTemp(24, adult).level, 'good');
  assert.notEqual(judgeIndoorTemp(26, pug).level, 'good');
});

test('조언 문구에 이름과 적정 범위가 들어간다', () => {
  const r = judgeIndoorTemp(26, adult);
  assert.match(r.advice, /초코/);
  assert.match(r.advice, /20~25/);
});

test('습도 판정', () => {
  assert.equal(judgeHumidity(50).level, 'good');
  assert.equal(judgeHumidity(65).level, 'caution');
  assert.equal(judgeHumidity(85).level, 'danger');
  assert.equal(judgeHumidity(25).level, 'caution');
});

test('열지수: 저온에선 기온과 비슷하고, 고온다습하면 크게 오른다', () => {
  assert.ok(Math.abs(heatIndexC(22, 50) - 22) < 1.5);
  assert.ok(heatIndexC(32, 70) > 38);
});

test('고온다습이 겹치면 열사병 경고, 쾌적하면 없음', () => {
  assert.equal(judgeHeatStress(22, 50, adult), null);
  assert.equal(judgeHeatStress(31, 75, adult).level, 'danger');
  const items = judgeIndoor(28, 70, adult);
  assert.ok(items.some((i) => i.key === 'heat'));
  assert.equal(judgeIndoor(NaN, 50, adult).length, 1, '온도가 없으면 습도만');
});

test('미세먼지 등급 경계 (환경부)', () => {
  assert.deepEqual([15, 16, 35, 36, 75, 76].map(pm25Grade), [0, 1, 1, 2, 2, 3]);
  assert.deepEqual([30, 31, 80, 81, 150, 151].map(pm10Grade), [0, 1, 1, 2, 2, 3]);
});

test('아스팔트 온도 추정: 한낮 일사량이면 기온보다 20℃ 이상 높다', () => {
  assert.ok(estimateAsphaltC(30, 900, true) >= 52);
  assert.equal(estimateAsphaltC(20, 0, false), 21);
});

test('산책: 선선하고 공기 좋으면 OK', () => {
  const r = judgeWalk({ airT: 18, apparentT: 18, shortwave: 300, isDay: true, pm25: 10, pm10: 20, uv: 3 }, adult);
  assert.equal(r.verdict, 'ok');
});

test('산책: 한여름 낮에는 미루기 (아스팔트 화상)', () => {
  const r = judgeWalk({ airT: 31, apparentT: 31, shortwave: 850, isDay: true, pm25: 10, pm10: 20, uv: 9 }, adult);
  assert.equal(r.verdict, 'postpone');
  assert.ok(r.reasons.some((x) => /아스팔트/.test(x.text)));
});

test('산책: 더위에 약한 퍼그는 같은 날씨에도 더 엄격하다', () => {
  const w = { airT: 27, apparentT: 28, shortwave: 0, isDay: false, pm25: 10, pm10: 20, uv: 0 };
  assert.equal(judgeWalk(w, adult).verdict, 'short');
  assert.equal(judgeWalk(w, pug).verdict, 'postpone');
});

test('산책: 미세먼지 나쁨은 짧게, 매우나쁨은 미루기', () => {
  const base = { airT: 15, apparentT: 15, shortwave: 200, isDay: true, uv: 2 };
  assert.equal(judgeWalk({ ...base, pm25: 50, pm10: 60 }, adult).verdict, 'short');
  assert.equal(judgeWalk({ ...base, pm25: 90, pm10: 60 }, adult).verdict, 'postpone');
});

test('산책: 영하 추위는 소형 단모견에게 더 엄격하다', () => {
  const w = { airT: -3, apparentT: -6, shortwave: 100, isDay: true, pm25: 10, pm10: 20, uv: 1 };
  assert.equal(judgeWalk(w, husky).verdict, 'short');
  assert.equal(judgeWalk({ ...w, apparentT: -11 }, pug).verdict, 'postpone');
  assert.equal(judgeWalk({ ...w, apparentT: -11 }, husky).verdict, 'short');
});

test('조도 단계', () => {
  assert.deepEqual([3, 50, 300, 2000].map(luxToLevel), ['dark', 'dim', 'bright', 'vbright']);
});

test('시간대: 일몰 1시간 뒤부터 밤', () => {
  const sr = new Date('2026-11-30T07:26'); const ss = new Date('2026-11-30T17:14');
  assert.equal(timeOfDay(new Date('2026-11-30T05:00'), sr, ss), 'night');
  assert.equal(timeOfDay(new Date('2026-11-30T12:00'), sr, ss), 'day');
  assert.equal(timeOfDay(new Date('2026-11-30T17:40'), sr, ss), 'evening');
  assert.equal(timeOfDay(new Date('2026-11-30T21:00'), sr, ss), 'night');
});

test('조명: 밤에 밝고 푸르면 주의, 낮에 어두우면 주의, 깜빡이면 주의', () => {
  const night = judgeLight({ level: 'bright', color: 'cool', flicker: 'no', tod: 'night' }, adult);
  assert.equal(night.level, 'caution');
  assert.equal(night.items.length, 2);
  assert.equal(judgeLight({ level: 'dim', color: 'warm', flicker: 'no', tod: 'night' }).level, 'good');
  assert.equal(judgeLight({ level: 'dark', color: 'unknown', flicker: 'no', tod: 'day' }).level, 'caution');
  assert.equal(judgeLight({ level: 'bright', color: 'neutral', flicker: 'yes', tod: 'day' }).level, 'caution');
});

test('조사: 받침 있으면 이, 없으면 가', () => {
  assert.equal(iga('콩'), '콩이');
  assert.equal(iga('초코'), '초코가');
  assert.equal(iga('Max'), 'Max이(가)');
});

test('worst는 가장 나쁜 단계를 고른다', () => {
  assert.equal(worst(['good', 'caution', 'good']), 'caution');
  assert.equal(worst([]), 'good');
});

test('강아지 정보가 없어도(null) 기본 기준으로 판정한다', () => {
  assert.equal(dogRange(null).tMax, 25);
  assert.equal(judgeIndoorTemp(23, null).level, 'good');
  assert.equal(judgeWalk({ airT: 18, apparentT: 18, shortwave: 0, isDay: true }, null).verdict, 'ok');
  assert.equal(judgeLight({ level: 'bright', tod: 'day' }, null).level, 'good');
});
