// 앱에서만 쓰는 네이티브 기능. scripts/build-www.mjs가 www/js/native.js로 묶는다.
// 웹 버전에서는 불러오지 않는다 (js/app.js가 Capacitor 네이티브일 때만 import).
import { registerPlugin } from '@capacitor/core';
import { BleClient, ScanMode } from '@capacitor-community/bluetooth-le';
import { parseSwitchBot } from '../js/switchbot.js';

// android/app/src/main/java/com/dogenvcheck/app/AmbientLightPlugin.kt
const AmbientLight = registerPlugin('AmbientLight');

let luxListener = null;
export const light = {
  async available() {
    try { return (await AmbientLight.isAvailable()).available; } catch { return false; }
  },
  async start(onLux) {
    await light.stop();
    luxListener = await AmbientLight.addListener('lux', (e) => onLux(e.lux));
    await AmbientLight.start();
  },
  async stop() {
    try { await AmbientLight.stop(); } catch { /* 이미 멈춤 */ }
    await luxListener?.remove();
    luxListener = null;
  },
};

let bleReady = false;
let scanning = false;
export const ble = {
  // 주변 스위치봇 온습도계를 계속 찾으며, 값이 들어올 때마다 onReading 호출
  async start(onReading) {
    if (!bleReady) {
      await BleClient.initialize({ androidNeverForLocation: true }); // 위치 권한 없이 블루투스 권한만
      bleReady = true;
    }
    if (!(await BleClient.isEnabled())) throw new Error('블루투스가 꺼져 있어요. 켜고 다시 시도해 주세요.');
    await ble.stop();
    await BleClient.requestLEScan({ allowDuplicates: true, scanMode: ScanMode.SCAN_MODE_BALANCED }, (r) => {
      const v = parseSwitchBot(r);
      if (v) onReading({ id: r.device.deviceId, name: r.localName || r.device.name || 'SwitchBot', rssi: r.rssi, ...v, at: Date.now() });
    });
    scanning = true;
  },
  async stop() {
    if (!scanning) return;
    try { await BleClient.stopLEScan(); } catch { /* 이미 멈춤 */ }
    scanning = false;
  },
};

window.mmNative = { light, ble };
