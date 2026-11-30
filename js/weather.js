// 현재 위치의 날씨·대기질 — Open-Meteo (무료, 키 없음). 위치 좌표는 Open-Meteo에만 보내고 저장하지 않는다.

const FORECAST = 'https://api.open-meteo.com/v1/forecast';
const AIR = 'https://air-quality-api.open-meteo.com/v1/air-quality';

export function getPosition() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error('이 브라우저는 위치를 지원하지 않아요.'));
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lon: p.coords.longitude }),
      (e) => reject(new Error(e.code === 1
        ? '위치 권한이 꺼져 있어요. 설정에서 이 사이트의 위치 접근을 허용해 주세요.'
        : '위치를 찾지 못했어요. 잠시 후 다시 시도해 주세요.')),
      { enableHighAccuracy: false, timeout: 12000, maximumAge: 10 * 60 * 1000 },
    );
  });
}

const WMO = {
  0: ['맑음', '☀️'], 1: ['대체로 맑음', '🌤️'], 2: ['구름 조금', '⛅'], 3: ['흐림', '☁️'],
  45: ['안개', '🌫️'], 48: ['안개', '🌫️'],
  51: ['이슬비', '🌦️'], 53: ['이슬비', '🌦️'], 55: ['이슬비', '🌦️'], 56: ['어는 비', '🌧️'], 57: ['어는 비', '🌧️'],
  61: ['비', '🌧️'], 63: ['비', '🌧️'], 65: ['강한 비', '🌧️'], 66: ['어는 비', '🌧️'], 67: ['어는 비', '🌧️'],
  71: ['눈', '🌨️'], 73: ['눈', '🌨️'], 75: ['많은 눈', '❄️'], 77: ['싸락눈', '🌨️'],
  80: ['소나기', '🌦️'], 81: ['소나기', '🌧️'], 82: ['강한 소나기', '⛈️'], 85: ['눈 소나기', '🌨️'], 86: ['눈 소나기', '❄️'],
  95: ['뇌우', '⛈️'], 96: ['뇌우·우박', '⛈️'], 99: ['뇌우·우박', '⛈️'],
};

// API의 "2026-11-30T17:14" 같은 현지 시각을 그대로 Date로 (기기 시간대가 현지와 같다고 가정)
const local = (s) => (s ? new Date(s) : null);

export async function fetchWeather({ lat, lon }) {
  const q = (o) => new URLSearchParams(o).toString();
  const fUrl = `${FORECAST}?${q({
    latitude: lat.toFixed(3), longitude: lon.toFixed(3),
    current: 'temperature_2m,relative_humidity_2m,apparent_temperature,is_day,uv_index,shortwave_radiation,weather_code,wind_speed_10m',
    daily: 'sunrise,sunset', timezone: 'auto', forecast_days: 1,
  })}`;
  const aUrl = `${AIR}?${q({ latitude: lat.toFixed(3), longitude: lon.toFixed(3), current: 'pm10,pm2_5', timezone: 'auto' })}`;

  const [f, a] = await Promise.allSettled([fetch(fUrl).then(okJson), fetch(aUrl).then(okJson)]);
  if (f.status !== 'fulfilled') throw new Error('날씨 정보를 불러오지 못했어요. 인터넷 연결을 확인해 주세요.');
  const c = f.value.current;
  const air = a.status === 'fulfilled' ? a.value.current : {};
  let [desc, icon] = WMO[c.weather_code] || ['-', '🌡️'];
  if (c.is_day !== 1 && c.weather_code <= 2) icon = c.weather_code === 0 ? '🌙' : '☁️';
  return {
    time: c.time,
    airT: c.temperature_2m,
    apparentT: c.apparent_temperature,
    humidity: c.relative_humidity_2m,
    isDay: c.is_day === 1,
    uv: c.uv_index,
    shortwave: c.shortwave_radiation,
    wind: c.wind_speed_10m,
    desc, icon,
    pm10: air.pm10 ?? null,
    pm25: air.pm2_5 ?? null,
    sunrise: local(f.value.daily?.sunrise?.[0]),
    sunset: local(f.value.daily?.sunset?.[0]),
  };
}

async function okJson(r) {
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}
