// 스위치봇 온습도계 블루투스 광고 패킷 해석 (순수 함수, tests/switchbot.test.js)
// 형식: OpenWonderLabs/SwitchBotAPI-BLE devicetypes/meter.md
// - 서비스 데이터(0xFD3D): 0 기기 종류, 2 배터리, 3 온도 소수, 4 부호+온도 정수, 5 화씨표시+습도
// - 제조사 데이터(회사 ID 0x0969, 회사 ID 뒤부터): 0~5 MAC, 8 온도 소수, 9 부호+정수, 10 화씨표시+습도
//   최신 펌웨어는 제조사 데이터 쪽이 더 자주 갱신되므로 먼저 읽는다.

export const SWITCHBOT_SERVICE = '0000fd3d-0000-1000-8000-00805f9b34fb';
export const SWITCHBOT_COMPANY = String(0x0969); // 2409 — BleClient는 회사 ID를 10진 문자열 키로 준다

const MODELS = { 0x54: 'Meter', 0x69: 'Meter Plus', 0x77: '실내외 온습도계', 0x34: 'Meter Pro', 0x35: 'Meter Pro CO2' };

const bytesOf = (v) => {
  if (!v) return null;
  if (v instanceof Uint8Array) return v;
  if (v instanceof DataView) return new Uint8Array(v.buffer, v.byteOffset, v.byteLength);
  return null;
};

function decode(decByte, intByte, humByte) {
  const dec = decByte & 0x0f;
  if (dec > 9) return null;
  const sign = intByte & 0x80 ? 1 : -1;
  const temp = sign * ((intByte & 0x7f) + dec / 10);
  const humidity = humByte & 0x7f;
  if (temp < -40 || temp > 80 || humidity > 100) return null;
  return { temp: Math.round(temp * 10) / 10, humidity, fahrenheit: !!(humByte & 0x80) };
}

// result: { serviceData?: {uuid: DataView}, manufacturerData?: {companyId: DataView} }
export function parseSwitchBot(result) {
  const s = bytesOf(result?.serviceData?.[SWITCHBOT_SERVICE]);
  if (!s || s.length < 3) return null; // 기기 종류는 서비스 데이터로만 확인할 수 있다
  const model = MODELS[s[0] & 0x7f];
  if (!model) return null;
  const battery = s[2] & 0x7f;

  const m = bytesOf(result?.manufacturerData?.[SWITCHBOT_COMPANY]);
  if (m && m.length >= 11) {
    const v = decode(m[8], m[9], m[10]);
    if (v) return { model, ...v, battery, source: 'manufacturer' };
  }
  if (s.length >= 6) {
    const v = decode(s[3], s[4], s[5]);
    if (v) return { model, ...v, battery, source: 'service' };
  }
  return null;
}
