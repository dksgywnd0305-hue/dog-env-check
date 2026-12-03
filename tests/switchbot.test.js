import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseSwitchBot, SWITCHBOT_SERVICE, SWITCHBOT_COMPANY } from '../js/switchbot.js';

const dv = (bytes) => new DataView(Uint8Array.from(bytes).buffer);
const svc = (bytes) => ({ [SWITCHBOT_SERVICE]: dv(bytes) });
const mfr = (bytes) => ({ [SWITCHBOT_COMPANY]: dv(bytes) });
const MAC = [0xc1, 0x22, 0x33, 0x44, 0x55, 0x66];

test('서비스 데이터만 있을 때: 23.5℃, 습도 48%, 배터리 87%', () => {
  const r = parseSwitchBot({ serviceData: svc([0x54, 0x00, 87, 0x05, 0x80 | 23, 48]) });
  assert.deepEqual(r, { model: 'Meter', temp: 23.5, humidity: 48, battery: 87, fahrenheit: false, source: 'service' });
});

test('영하 온도: 부호 비트가 0이면 음수', () => {
  const r = parseSwitchBot({ serviceData: svc([0x69, 0x00, 50, 0x02, 3, 70]) });
  assert.equal(r.model, 'Meter Plus');
  assert.equal(r.temp, -3.2);
});

test('제조사 데이터가 있으면 그 값을 먼저 쓰고, 배터리는 서비스 데이터에서', () => {
  const r = parseSwitchBot({
    serviceData: svc([0x34, 0x00, 64, 0x00, 0x80 | 10, 10]), // 서비스 쪽은 옛 값
    manufacturerData: mfr([...MAC, 0x00, 0x00, 0x07, 0x80 | 26, 55]),
  });
  assert.equal(r.model, 'Meter Pro');
  assert.equal(r.temp, 26.7);
  assert.equal(r.humidity, 55);
  assert.equal(r.battery, 64);
  assert.equal(r.source, 'manufacturer');
});

test('화씨 표시 비트는 표시 설정일 뿐, 값은 섭씨 그대로', () => {
  const r = parseSwitchBot({ serviceData: svc([0x54, 0x00, 90, 0x00, 0x80 | 20, 0x80 | 40]) });
  assert.equal(r.temp, 20);
  assert.equal(r.humidity, 40);
  assert.equal(r.fahrenheit, true);
});

test('온습도계가 아닌 스위치봇 기기나 다른 기기는 무시', () => {
  assert.equal(parseSwitchBot({ serviceData: svc([0x48, 0x00, 90, 0, 0, 0]) }), null); // 0x48 'H' = 스위치봇 봇
  assert.equal(parseSwitchBot({ manufacturerData: mfr([...MAC, 0, 0, 5, 0x80 | 22, 50]) }), null); // 기기 종류 확인 불가
  assert.equal(parseSwitchBot({}), null);
  assert.equal(parseSwitchBot({ serviceData: { '0000180f-0000-1000-8000-00805f9b34fb': dv([1, 2, 3]) } }), null);
});

test('잘린 패킷이나 말이 안 되는 값은 버린다', () => {
  assert.equal(parseSwitchBot({ serviceData: svc([0x54, 0x00, 87]) }), null);
  assert.equal(parseSwitchBot({ serviceData: svc([0x54, 0x00, 87, 0x05, 0x80 | 120, 48]) }), null); // 120℃
  assert.equal(parseSwitchBot({ serviceData: svc([0x54, 0x00, 87, 0x0c, 0x80 | 20, 48]) }), null); // 소수부 12
});

test('Uint8Array로 들어와도 처리한다', () => {
  const r = parseSwitchBot({ serviceData: { [SWITCHBOT_SERVICE]: Uint8Array.from([0x77, 0, 77, 1, 0x80 | 5, 66]) } });
  assert.equal(r.model, '실내외 온습도계');
  assert.equal(r.temp, 5.1);
});
