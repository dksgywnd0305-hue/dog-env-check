// 마이크 소음 측정 (아이폰 사파리·갤럭시 크롬 모두 동작)
// 폰마다 마이크 감도가 달라 dB는 대략치다. 조용한 방에서 한 번 보정하면 정확도가 올라간다.
import { aWeightDb, leq } from './noise.js';

export const DEFAULT_OFFSET = 110; // dBFS → dB 환산값 (폰 MEMS 마이크 평균에 가까운 값)
// AnalyserNode는 Blackman 창을 씌우므로 한쪽 스펙트럼 에너지 합이 실제 RMS²보다 작다 (2 / mean(w²) ≈ +8.2dB)
const WINDOW_GAIN = 2 / 0.3046;

export async function measureNoise({ seconds = 5, offset = DEFAULT_OFFSET, onTick } = {}) {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('이 브라우저는 마이크를 지원하지 않아요.');
  let stream;
  try {
    // 자동 음량 조절·잡음 제거를 끄지 않으면 시끄러운 곳도 조용하게 측정된다
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    });
  } catch (e) {
    throw new Error(e.name === 'NotAllowedError'
      ? '마이크 권한이 꺼져 있어요. 설정에서 이 사이트의 마이크 접근을 허용해 주세요.'
      : '마이크를 켜지 못했어요.');
  }
  const Ctx = window.AudioContext || window.webkitAudioContext;
  const ctx = new Ctx();
  try {
    await ctx.resume();
    const src = ctx.createMediaStreamSource(stream);
    const an = ctx.createAnalyser();
    an.fftSize = 4096;
    an.smoothingTimeConstant = 0;
    src.connect(an);

    const bins = new Float32Array(an.frequencyBinCount);
    const hz = ctx.sampleRate / an.fftSize;
    const weights = Array.from(bins, (_, i) => aWeightDb(i * hz));
    const levels = [];
    const t0 = performance.now();
    while (performance.now() - t0 < seconds * 1000) {
      await new Promise((r) => setTimeout(r, 100));
      an.getFloatFrequencyData(bins);
      let p = 0;
      for (let i = 1; i < bins.length; i++) {
        if (Number.isFinite(bins[i]) && Number.isFinite(weights[i])) p += 10 ** ((bins[i] + weights[i]) / 10);
      }
      if (p > 0) {
        const db = 10 * Math.log10(p * WINDOW_GAIN) + offset;
        levels.push(db);
        onTick?.(db, (performance.now() - t0) / (seconds * 1000));
      }
    }
    if (!levels.length) throw new Error('소리를 읽지 못했어요. 다시 시도해 주세요.');
    return { leq: leq(levels), max: Math.max(...levels), min: Math.min(...levels), samples: levels.length };
  } finally {
    stream.getTracks().forEach((t) => t.stop());
    ctx.close?.();
  }
}
