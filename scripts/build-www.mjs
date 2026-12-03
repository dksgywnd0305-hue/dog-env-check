// 앱(Capacitor)용 웹 파일을 www/에 모은다. 웹 버전(GitHub Pages)은 저장소 루트를 그대로 쓰므로 영향 없음.
import { cp, rm, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const path = (p) => fileURLToPath(new URL(`../${p}`, import.meta.url));

await rm(path('www'), { recursive: true, force: true });
await mkdir(path('www'), { recursive: true });
for (const f of ['index.html', 'style.css', 'manifest.webmanifest', 'js', 'icons']) {
  await cp(path(f), path(`www/${f}`), { recursive: true });
}

// 네이티브 기능(블루투스·조도 센서)은 npm 패키지를 쓰므로 한 파일로 묶는다. 앱에서만 불러온다.
await build({
  entryPoints: [path('native/bridge.js')],
  bundle: true,
  format: 'esm',
  target: 'es2020',
  outfile: path('www/js/native.js'),
  logLevel: 'warning',
});
console.log('www/ 준비 완료');
