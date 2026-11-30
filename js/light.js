// 카메라 조명 체크
// - 밝기: 카메라가 노출시간·ISO를 알려 주면(주로 안드로이드 크롬) lux를 대략 추정한다.
//         아이폰 사파리는 이 값을 주지 않으므로 사용자가 4단계 중에서 고른다.
// - 깜빡임: 롤링 셔터 때문에 생기는 줄무늬를 가로·세로 밝기 분포의 주기성으로 찾는다.
//   카메라의 자동 깜빡임 방지 때문에 놓칠 수 있어, 화면을 보고 직접 고르는 선택지를 함께 둔다.

let stream = null;

export async function startCamera(video) {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('이 브라우저는 카메라를 지원하지 않아요.');
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
    });
  } catch (e) {
    throw new Error(e.name === 'NotAllowedError'
      ? '카메라 권한이 꺼져 있어요. 설정에서 이 사이트의 카메라 접근을 허용해 주세요.'
      : '카메라를 켜지 못했어요.');
  }
  video.srcObject = stream;
  video.setAttribute('playsinline', '');
  video.muted = true;
  await video.play();
  await new Promise((r) => (video.videoWidth ? r() : video.addEventListener('loadedmetadata', r, { once: true })));
}

export function stopCamera(video) {
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
  if (video) video.srcObject = null;
}

// sRGB(0~1) → 선형 밝기
const lin = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);

// 노출값으로 조도 추정. exposureTime 단위는 Image Capture 규격의 100µs. 조리개는 폰 평균 f/1.8로 가정.
export function estimateLux(settings, meanLinear) {
  const et = settings?.exposureTime;
  const iso = settings?.iso;
  if (!Number.isFinite(et) || !Number.isFinite(iso) || et <= 0 || iso <= 0) return null;
  const t = et / 10000;
  if (t > 1 || t < 1e-6) return null;
  const N2 = 1.8 * 1.8;
  const ev100 = Math.log2(N2 / t) - Math.log2(iso / 100);
  const lux = 2.5 * 2 ** ev100 * (meanLinear > 0 ? meanLinear / 0.18 : 1);
  return Math.max(0, Math.round(lux));
}

// 한 방향 밝기 분포에서 주기적인 줄무늬 찾기 (단순 DFT)
export function bandScore(profile) {
  const n = profile.length;
  const mean = profile.reduce((a, b) => a + b, 0) / n || 1;
  const p = profile.map((v) => v / mean - 1);
  // 2차식 추세 제거 (조명 그라데이션 같은 완만한 변화)
  const xs = p.map((_, i) => (i / (n - 1)) * 2 - 1);
  const fit = polyfit2(xs, p);
  const r = p.map((v, i) => v - (fit[0] + fit[1] * xs[i] + fit[2] * xs[i] * xs[i]));
  const kMin = 3; const kMax = Math.floor(n / 4);
  const pw = [];
  for (let k = kMin; k <= kMax; k++) {
    let re = 0; let im = 0;
    for (let i = 0; i < n; i++) { const a = (2 * Math.PI * k * i) / n; re += r[i] * Math.cos(a); im -= r[i] * Math.sin(a); }
    pw.push({ k, power: re * re + im * im, amp: (2 * Math.sqrt(re * re + im * im)) / n });
  }
  const sorted = pw.map((x) => x.power).sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)] || 1e-12;
  const best = pw.reduce((a, b) => (b.power > a.power ? b : a));
  return { k: best.k, amp: best.amp, ratio: best.power / median };
}

function polyfit2(x, y) {
  // 최소제곱 2차식 a + bx + cx²
  let s0 = 0, s1 = 0, s2 = 0, s3 = 0, s4 = 0, t0 = 0, t1 = 0, t2 = 0;
  for (let i = 0; i < x.length; i++) {
    const xi = x[i]; const x2 = xi * xi;
    s0 += 1; s1 += xi; s2 += x2; s3 += x2 * xi; s4 += x2 * x2;
    t0 += y[i]; t1 += xi * y[i]; t2 += x2 * y[i];
  }
  const A = [[s0, s1, s2, t0], [s1, s2, s3, t1], [s2, s3, s4, t2]];
  for (let c = 0; c < 3; c++) {
    let m = c; for (let r = c + 1; r < 3; r++) if (Math.abs(A[r][c]) > Math.abs(A[m][c])) m = r;
    [A[c], A[m]] = [A[m], A[c]];
    const d = A[c][c] || 1e-12;
    for (let r = 0; r < 3; r++) if (r !== c) { const f = A[r][c] / d; for (let k = c; k < 4; k++) A[r][k] -= f * A[c][k]; }
  }
  return [A[0][3] / (A[0][0] || 1), A[1][3] / (A[1][1] || 1), A[2][3] / (A[2][2] || 1)];
}

function profiles(data, w, h) {
  const rows = new Float64Array(h); const cols = new Float64Array(w);
  let sumLin = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const l = 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
      rows[y] += l; cols[x] += l;
      sumLin += lin(l / 255);
    }
  }
  return { rows: Array.from(rows), cols: Array.from(cols), meanLinear: sumLin / (w * h) };
}

function mode(arr) {
  const c = new Map(); arr.forEach((v) => c.set(v, (c.get(v) || 0) + 1));
  let best = null; let n = 0; c.forEach((v, k) => { if (v > n) { n = v; best = k; } });
  return { value: best, share: arr.length ? n / arr.length : 0 };
}

// 약 1.5초 동안 프레임을 모아 밝기와 깜빡임을 분석한다.
export async function measure(video, { frames = 24, onProgress } = {}) {
  const W = 120; const H = 160;
  const portrait = video.videoHeight >= video.videoWidth;
  const cw = portrait ? W : H; const ch = portrait ? H : W;
  const canvas = document.createElement('canvas');
  canvas.width = cw; canvas.height = ch;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });

  const track = stream?.getVideoTracks?.()[0];
  const shots = [];
  for (let f = 0; f < frames; f++) {
    await new Promise((r) => (video.requestVideoFrameCallback ? video.requestVideoFrameCallback(() => r()) : setTimeout(r, 60)));
    ctx.drawImage(video, 0, 0, cw, ch);
    shots.push(profiles(ctx.getImageData(0, 0, cw, ch).data, cw, ch));
    onProgress?.((f + 1) / frames);
  }
  const settings = track?.getSettings?.() || {};
  const meanLinear = shots.reduce((a, s) => a + s.meanLinear, 0) / shots.length;

  // 깜빡임: 방향마다 프레임별 공간 주기 + 프레임 간 차이의 주기
  const analyse = (key) => {
    const spatial = shots.map((s) => bandScore(s[key]));
    const strong = spatial.filter((s) => s.ratio >= 8 && s.amp >= 0.01);
    const m = mode(strong.map((s) => s.k));
    const diffs = [];
    for (let i = 1; i < shots.length; i++) {
      const a = shots[i][key]; const b = shots[i - 1][key];
      const mean = a.reduce((x, y) => x + y, 0) / a.length || 1;
      diffs.push(bandScore(a.map((v, j) => mean + (v - b[j]))));
    }
    const moving = diffs.filter((d) => d.ratio >= 8 && d.amp >= 0.005);
    return { consistent: m.share * (strong.length / spatial.length), k: m.value, moving: moving.length / Math.max(1, diffs.length) };
  };
  const a = analyse('rows'); const b = analyse('cols');
  const best = a.consistent + a.moving >= b.consistent + b.moving ? a : b;
  let flicker = 'no';
  if (best.consistent >= 0.5 && best.moving >= 0.4) flicker = 'yes';
  else if (best.consistent >= 0.5 || best.moving >= 0.5) flicker = 'maybe';

  return {
    lux: estimateLux(settings, meanLinear),
    method: Number.isFinite(settings.exposureTime) && Number.isFinite(settings.iso) ? 'exposure' : 'none',
    flicker,
    meanLinear,
  };
}
