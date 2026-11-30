import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bandScore, estimateLux } from '../js/light.js';

// 재현 가능한 의사 난수
let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

test('줄무늬(주기적 밝기 변화)가 있으면 강한 피크를 찾는다', () => {
  const n = 160;
  const p = Array.from({ length: n }, (_, i) => 120 + 30 * (i / n) + 120 * 0.04 * Math.sin((2 * Math.PI * 6 * i) / n) + (rnd() - 0.5) * 2);
  const r = bandScore(p);
  assert.equal(r.k, 6);
  assert.ok(r.ratio > 8, `ratio ${r.ratio}`);
  assert.ok(r.amp > 0.01);
});

test('완만한 그라데이션과 잡음만 있으면 줄무늬로 보지 않는다', () => {
  const n = 160;
  const p = Array.from({ length: n }, (_, i) => 100 + 40 * Math.sin((Math.PI * i) / n) + (rnd() - 0.5) * 2);
  const r = bandScore(p);
  assert.ok(!(r.ratio >= 8 && r.amp >= 0.01), `ratio ${r.ratio} amp ${r.amp}`);
});

test('노출값으로 조도 추정: 밝을수록 크고, 값이 없으면 null', () => {
  const office = estimateLux({ exposureTime: 100, iso: 100 }, 0.18); // 1/100초, ISO100
  const dim = estimateLux({ exposureTime: 330, iso: 800 }, 0.18);    // 1/30초, ISO800
  assert.ok(office > dim * 10);
  assert.ok(office > 200 && office < 2000, `office ${office}`);
  assert.equal(estimateLux({}, 0.18), null);
});
