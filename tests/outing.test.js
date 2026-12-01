import { test } from 'node:test';
import assert from 'node:assert/strict';
import { recommendClothes, coldOffset, weatherKind, packingList } from '../js/outing.js';

const chi = { name: '두부', size: 'small', coat: 'short', brachy: false, age: 'adult' }; // 소형 단모
const poodle = { name: '보리', size: 'small', coat: 'long', brachy: false, age: 'adult' };
const husky = { name: '설이', size: 'large', coat: 'double', brachy: false, age: 'adult' };
const pug = { name: '콩', size: 'small', coat: 'short', brachy: true, age: 'senior' };

test('추위 민감도: 소형 단모견 > 소형 장모견 > 이중모', () => {
  assert.ok(coldOffset(chi) > coldOffset(poodle));
  assert.ok(coldOffset(poodle) > coldOffset(husky));
  assert.equal(coldOffset(null), 0);
});

test('옷 추천: 같은 체감 5℃에도 소형 단모견은 패딩, 장모는 니트, 이중모는 옷 없이', () => {
  assert.equal(recommendClothes({ temp: 5, context: 'outdoor' }, chi).pick, 'padding');
  assert.equal(recommendClothes({ temp: 5, context: 'outdoor' }, poodle).pick, 'knit');
  assert.equal(recommendClothes({ temp: 5, context: 'outdoor' }, husky).pick, 'none');
});

test('옷 추천: 더운 날은 옷 금지, 아주 더우면 쿨링조끼', () => {
  const r = recommendClothes({ temp: 30, context: 'outdoor' }, poodle);
  assert.equal(r.pick, 'none');
  assert.match(r.title, /입히지 마세요/);
  assert.match(r.advice, /보리가/);
  assert.ok(r.extras.includes('쿨링조끼'));
});

test('옷 추천: 바람이 세면 한 단계 따뜻하게, 비 오면 우비, 눈이면 신발', () => {
  assert.equal(recommendClothes({ temp: 12, context: 'outdoor' }, poodle).pick, 'tshirt');
  assert.equal(recommendClothes({ temp: 12, context: 'outdoor', windMs: 9 }, poodle).pick, 'knit');
  assert.ok(recommendClothes({ temp: 12, context: 'outdoor', code: 61 }, poodle).extras.includes('우비'));
  assert.ok(recommendClothes({ temp: 0, context: 'outdoor', code: 73 }, poodle).extras.includes('신발·발 보호 크림'));
});

test('옷 추천: 따뜻한 실내에서는 벗기라고 하고, 추운 실내면 니트', () => {
  const r = recommendClothes({ temp: 24, context: 'indoor' }, chi);
  assert.equal(r.pick, 'none');
  assert.match(r.title, /벗겨/);
  assert.equal(recommendClothes({ temp: 15, context: 'indoor' }, chi).pick, 'knit');
});

test('날씨 코드 분류', () => {
  assert.deepEqual([0, 61, 81, 73, 86, 95].map(weatherKind), ['clear', 'rain', 'rain', 'snow', 'snow', 'rain']);
});

test('준비물: 겨울 비 예보 여행이면 옷·실내용 티·우비, 진드기·쿨매트는 없음', () => {
  const days = [{ appMin: -2, appMax: 6, rainProb: 70, code: 61, uv: 2 }];
  const ids = packingList({ days, month: 12, nights: 2 }, poodle).map((i) => i.id);
  for (const id of ['clothes', 'thin', 'rain']) assert.ok(ids.includes(id), id);
  assert.ok(!ids.includes('tick'));
  assert.ok(!ids.includes('cool'));
});

test('준비물: 여름 여행 노견 단두종이면 쿨매트·선풍기·진드기·그늘막·매트', () => {
  const days = [{ appMin: 24, appMax: 33, rainProb: 10, code: 1, uv: 9 }];
  const ids = packingList({ days, month: 7, nights: 1 }, pug).map((i) => i.id);
  for (const id of ['cool', 'fan', 'tick', 'shade', 'joint']) assert.ok(ids.includes(id), id);
  assert.ok(!ids.includes('clothes'));
});

test('준비물: 사료는 박수 + 2일분, 예보가 없어도 기본 목록은 나온다', () => {
  const list = packingList({ days: [], month: 1, nights: 3 }, null);
  assert.match(list.find((i) => i.id === 'food').text, /5일분/);
  assert.ok(list.length >= 8);
});
