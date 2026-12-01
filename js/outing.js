// 외출·여행 기준: 옷 추천과 여행 준비물. 화면과 분리된 순수 함수 (tests/outing.test.js)
import { iga } from './rules.js';

export const CLOTHES = {
  none: { name: '옷 없이', icon: '🐕' },
  tshirt: { name: '얇은 티', icon: '👕' },
  knit: { name: '맨투맨·니트', icon: '🧶' },
  padding: { name: '패딩', icon: '🧥' },
};
const ORDER = ['none', 'tshirt', 'knit', 'padding'];

// 추위를 얼마나 타는지 (+면 더 일찍 옷이 필요, −면 추위에 강함)
export function coldOffset(dog) {
  dog = dog || {};
  let o = 0;
  if (dog.coat === 'short') o += dog.size === 'small' ? 4 : 2;
  if (dog.coat === 'long' && dog.size === 'small') o += 1;
  if (dog.coat === 'double') o -= 12; // 이중모는 영하 근처까지 옷이 필요 없음
  if (dog.age === 'senior' || dog.age === 'puppy') o += 2;
  return o;
}

export function weatherKind(code) {
  if (code == null) return 'clear';
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82) || code >= 95) return 'rain';
  return 'clear';
}

// c: { temp, context: 'outdoor'|'indoor', code?, windMs? }
// temp는 바깥이면 체감온도, 실내면 실내 온도
export function recommendClothes(c, dog) {
  dog = dog || {};
  const name = dog.name || '강아지';
  const t = Math.round(c.temp);
  const eff = c.temp - coldOffset(dog);
  const extras = [];
  let pick; let title; let advice;

  if (c.context === 'indoor') {
    if (eff >= 20) { pick = 'none'; title = '실내에선 옷을 벗겨 주세요'; advice = `${t}℃면 ${name}에게 옷은 더워요. 들어오자마자 벗겨 주세요.`; }
    else if (eff >= 16) { pick = 'tshirt'; title = '얇은 티 정도만'; advice = '실내가 조금 서늘해요. 두꺼운 옷은 벗기고 얇은 티 정도만 입혀 주세요.'; }
    else { pick = 'knit'; title = '실내도 쌀쌀해요'; advice = `실내 ${t}℃는 ${name}에게 추워요. 니트를 입히거나 담요를 깔아 주세요.`; }
    return { pick, ...CLOTHES[pick], title, advice, extras };
  }

  if (eff >= 24) {
    pick = 'none';
    title = '옷 입히지 마세요';
    advice = `체감 ${t}℃ — 옷을 입으면 ${iga(name)} 더위 먹기 쉬워요.`;
    if (eff >= 27) extras.push('쿨링조끼');
  } else {
    const windy = Number.isFinite(c.windMs) && c.windMs >= 8;
    let i = eff >= 15 ? 0 : eff >= 10 ? 1 : eff >= 3 ? 2 : 3;
    if (windy && i < 3) i += 1; // 바람이 세면 한 단계 따뜻하게
    pick = ORDER[i];
    title = pick === 'none' ? '옷 없이 괜찮아요' : `${CLOTHES[pick].name} 추천`;
    advice = {
      none: `체감 ${t}℃ — ${name}에게 딱 좋은 날씨예요.`,
      tshirt: `체감 ${t}℃ — 살짝 쌀쌀해요. 얇은 티면 충분해요.`,
      knit: `체감 ${t}℃ — 쌀쌀해요. 맨투맨이나 니트를 입혀 주세요.`,
      padding: `체감 ${t}℃ — 추워요. 패딩을 입히고 산책은 짧게 해 주세요.`,
    }[pick];
    if (windy) advice += ' 바람이 세서 한 단계 따뜻하게 골랐어요.';
  }
  const kind = weatherKind(c.code);
  if (kind === 'rain') extras.push('우비');
  if (kind === 'snow' || c.temp <= -5) extras.push('신발·발 보호 크림');
  return { pick, ...CLOTHES[pick], title, advice, extras };
}

// days: [{ appMin, appMax, rainProb, code, uv }], month: 1~12
export function packingList({ days = [], month, nights = 1 } = {}, dog) {
  dog = dog || {};
  const items = [];
  const add = (group, id, text, why = '') => items.push({ group, id, text, why });

  add('기본', 'food', `사료·간식 ${nights + 2}일분`, '사료가 바뀌면 배탈이 나기 쉬워요. 여유분을 더 챙겨요.');
  add('기본', 'water', '물·휴대용 물병과 그릇');
  add('기본', 'potty', '배변봉투·배변패드');
  add('기본', 'leash', '리드줄·하네스·인식표', '낯선 곳에서는 놀라서 뛰쳐나가기 쉬워요. 인식표에 연락처를 적어 두세요.');
  add('기본', 'carrier', '이동장 또는 개모차');
  add('기본', 'blanket', '평소 쓰는 담요·장난감', '익숙한 냄새가 낯선 숙소에서 마음을 안정시켜 줘요.');
  add('기본', 'docs', '동물등록·접종 기록 (사진으로)');
  add('기본', 'meds', '먹던 약·상비약');

  if (days.length) {
    const appMin = Math.min(...days.map((d) => d.appMin));
    const appMax = Math.max(...days.map((d) => d.appMax));
    const rainy = days.some((d) => d.rainProb >= 50 || weatherKind(d.code) === 'rain');
    const snowy = days.some((d) => weatherKind(d.code) === 'snow');
    const uvMax = Math.max(...days.map((d) => d.uv ?? 0));
    const cold = recommendClothes({ temp: appMin, context: 'outdoor' }, dog);
    if (cold.pick !== 'none') add('날씨', 'clothes', `${cold.name} (최저 체감 ${Math.round(appMin)}℃)`, '아침저녁 산책용이에요. 실내에 들어가면 벗겨 주세요.');
    if (cold.pick === 'padding' || cold.pick === 'knit') add('날씨', 'thin', '실내용 얇은 티', '숙소가 따뜻하면 두꺼운 옷은 벗기고 갈아입혀요.');
    if (appMax >= 25) add('날씨', 'cool', '쿨매트·쿨링조끼', `최고 체감 ${Math.round(appMax)}℃까지 올라가요.`);
    if (appMax >= 25 && dog.brachy) add('날씨', 'fan', '휴대용 선풍기', '단두종은 더위에 특히 약해요.');
    if (rainy) add('날씨', 'rain', '우비·큰 수건·물티슈', '비 예보가 있어요. 젖은 털은 바로 말려 주세요.');
    if (snowy || appMin <= -5) add('날씨', 'boots', '신발·발 보호 크림', '눈길의 제설제와 언 바닥에서 발바닥을 지켜요.');
    if (uvMax >= 7) add('날씨', 'shade', '그늘막·햇빛 가리개', '자외선이 강해요. 한낮엔 그늘에서 쉬어요.');
  }

  if (month >= 4 && month <= 10) add('건강', 'tick', '진드기·모기 예방약', '풀숲, 산, 캠핑장에 간다면 꼭 챙겨요.');
  if (dog.age === 'senior') add('건강', 'joint', '미끄럼 방지 매트', '노견은 숙소의 미끄러운 바닥에서 관절을 다치기 쉬워요.');
  return items;
}

// 숙소 도착 체크리스트
export const STAY_CHECKS = [
  { id: 'temp', text: '실내 온도·습도 확인', why: '"지금 체크"에서 외출지 실내로 확인해요.' },
  { id: 'aircon', text: '에어컨·난방이 잘 되는지' },
  { id: 'floor', text: '바닥이 미끄럽지 않은지', why: '미끄러우면 매트나 수건을 깔아 주세요.' },
  { id: 'danger', text: '전선·약·쓰레기통·작은 물건 치우기' },
  { id: 'escape', text: '현관·창문·베란다 탈출 경로 막기' },
  { id: 'vet', text: '근처 24시 동물병원 위치 확인' },
];
