import { test } from 'node:test';
import assert from 'node:assert/strict';
import { aWeightDb, leq, judgeNoise, noiseRef } from '../js/noise.js';

test('A 가중치: 1kHz는 0dB, 저음은 크게 깎인다', () => {
  assert.ok(Math.abs(aWeightDb(1000)) < 0.1);
  assert.ok(aWeightDb(100) < -18);
  assert.ok(aWeightDb(50) < aWeightDb(100));
});

test('Leq는 에너지 평균이라 큰 소리 쪽으로 기운다', () => {
  assert.ok(Math.abs(leq([60, 60, 60]) - 60) < 1e-9);
  const v = leq([40, 80]);
  assert.ok(v > 76 && v < 78, `${v}`); // 산술평균 60이 아니라 약 77
  assert.equal(leq([]), null);
});

test('소음 단계', () => {
  assert.equal(judgeNoise({ leq: 38, max: 45 }).level, 'good');
  assert.equal(judgeNoise({ leq: 55, max: 62 }).level, 'good');
  assert.equal(judgeNoise({ leq: 68, max: 75 }).level, 'caution');
  assert.equal(judgeNoise({ leq: 80, max: 86 }).level, 'caution');
  assert.equal(judgeNoise({ leq: 88, max: 92 }).level, 'danger');
});

test('평균은 조용해도 갑자기 큰 소리가 있으면 알린다', () => {
  const r = judgeNoise({ leq: 55, max: 85 });
  assert.equal(r.level, 'caution');
  assert.ok(r.items.some((i) => /갑자기/.test(i.title)));
  assert.equal(judgeNoise({ leq: 55, max: 98 }).level, 'danger');
});

test('문구에 이름과 조사가 맞게 들어간다', () => {
  assert.match(judgeNoise({ leq: 40, max: 45 }, { name: '보리' }).items[0].advice, /보리가 쉬기/);
  assert.match(judgeNoise({ leq: 40, max: 45 }, { name: '콩' }).items[0].advice, /콩이 쉬기/);
});

test('비교 예시', () => {
  assert.equal(noiseRef(61), '보통 대화');
  assert.equal(noiseRef(28), '속삭임');
  assert.equal(noiseRef(103), '불꽃놀이 근처');
});
