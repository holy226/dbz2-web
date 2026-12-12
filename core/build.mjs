// Nestopia(libretro)를 고정 커밋으로 받아 emcc로 빌드해 public/core/에 낸다.
// 사용: node core/build.mjs   (EMSDK 기본값: ../tools/emsdk)
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { cpus } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const web = resolve(here, '..');
const src = join(here, '.src');
const obj = join(src, 'obj');
const out = join(web, 'public', 'core');
const emsdk = process.env.EMSDK || resolve(web, '..', 'tools', 'emsdk');
// .bat/셸을 거치면 cmd.exe가 한글 경로를 깨뜨리므로 emsdk 내장 python으로 .py를 직접 부른다.
const py = process.platform === 'win32'
  ? join(emsdk, 'python', readdirSync(join(emsdk, 'python'))[0], 'python.exe')
  : 'python3';
const em = (t) => [py, join(emsdk, 'upstream', 'emscripten', t + '.py')];
process.env.EM_CONFIG = join(emsdk, '.emscripten');
const commit = readFileSync(join(here, 'NESTOPIA_COMMIT'), 'utf8').trim();

const git = (...a) => execFileSync('git', a, { cwd: src, stdio: 'inherit' });
if (!existsSync(src)) execFileSync('git', ['clone', '-q', 'https://github.com/libretro/nestopia.git', src], { stdio: 'inherit' });
git('fetch', '-q', 'origin');
git('checkout', '-q', commit);
// 우리 패치(core/patches/*.patch)를 깨끗한 소스에 다시 적용한다. 바뀐 파일만 다시 컴파일된다.
for (const f of readdirSync(join(here, 'patches')).filter((n) => n.endsWith('.patch')).sort()) {
  const patch = join(here, 'patches', f);
  try {
    execFileSync('git', ['apply', '--reverse', '--check', patch], { cwd: src, stdio: 'pipe' });
    continue; // 이미 적용됨
  } catch { /* 아직 안 됨 */ }
  git('apply', patch);
}

// Makefile.common의 소스 목록을 그대로 쓴다.
const mk = readFileSync(join(src, 'libretro', 'Makefile.common'), 'utf8');
const list = (v) => [...mk.matchAll(new RegExp(`^${v}\\s*\\+=\\s*(\\S+)`, 'gm'))].map((m) =>
  m[1].replace('$(LIBRETRO_COMM_DIR)', 'libretro/libretro-common').replace('$(CORE_DIR)/', ''));
const files = [...list('SOURCES_CXX'), ...list('SOURCES_C')];

const inc = ['-I' + join(src, 'libretro'), '-I' + src, '-I' + join(src, 'libretro/libretro-common/include'), '-I' + join(src, 'source')];
const defs = ['-D__LIBRETRO__', '-DNST_NO_ZLIB', '-DNDEBUG', '-O3'];

function run([cmd, script], args) {
  return new Promise((ok, no) => {
    const p = spawn(cmd, [script, ...args], { stdio: 'inherit' });
    p.on('exit', (c) => (c === 0 ? ok() : no(new Error(`${script} 실패(${c}): ${args.at(-1)}`))));
  });
}

mkdirSync(obj, { recursive: true });
const objs = [];
const jobs = files.map((f) => {
  const o = join(obj, f.replace(/[\\/]/g, '_') + '.o');
  objs.push(o);
  const s = join(src, f);
  if (existsSync(o) && statSync(o).mtimeMs > statSync(s).mtimeMs) return null;
  const cxx = f.endsWith('.cpp');
  const args = [...defs, ...inc, ...(cxx ? ['-std=c++98', '-fno-rtti'] : ['-std=gnu99']), '-c', s, '-o', o];
  return () => run(em(cxx ? 'em++' : 'emcc'), args);
}).filter(Boolean);

let i = 0;
await Promise.all(Array.from({ length: cpus().length }, async () => {
  while (i < jobs.length) await jobs[i++]();
}));

const glue = join(obj, 'glue.o');
await run(em('emcc'), ['-O3', '-std=gnu99', ...inc, '-c', join(here, 'glue.c'), '-o', glue]);

mkdirSync(out, { recursive: true });
await run(em('em++'), [
  '-O3', glue, ...objs,
  '-sMODULARIZE=1', '-sEXPORT_NAME=createNestopia', '-sEXPORT_ES6=1',
  '-sENVIRONMENT=web,worker,node', '-sALLOW_MEMORY_GROWTH=1',
  '-sEXPORTED_FUNCTIONS=_malloc,_free',
  '-sEXPORTED_RUNTIME_METHODS=HEAPU8,HEAPU32,HEAP16',
  '-o', join(out, 'nestopia.js'),
]);
console.log('빌드 완료:', commit);
