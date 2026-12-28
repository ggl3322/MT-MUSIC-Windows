// 单仓同步核对：当前本地文件夹 ↔ 它对应的 GitHub 仓库 main
// 用法: node scripts/sync-check.cjs [--branch main] [--only 路径1,路径2] [--json]
// 退出码: 0=完全一致  1=有差异(漏推/本地落后)  2=检查失败
//
// 四文件夹一一对应四仓库，本脚本在四个文件夹里内容完全一致，
// 只按所在文件夹名核对它自己的仓库，不能跨仓检查、也没有指定其它仓库的参数：
//   J:\MT-MUSIC          -> ggl3322/MT-MUSIC          (网页版 mtzoey.xyz)
//   J:\MTMUSIC\MT-MUSIC-Android  -> ggl3322/MT-MUSIC-Android
//   J:\MTMUSIC\MT-MUSIC-iOS      -> ggl3322/MT-MUSIC-iOS
//   J:\MTMUSIC\MT-MUSIC-Windows  -> ggl3322/MT-MUSIC-Windows
//
// 推送前跑一次确认待推清单，推送后再跑一次必须退出码 0 才算同步完成。
const fs = require('fs'), path = require('path'), crypto = require('crypto'), zlib = require('zlib');

const ROOT = path.resolve(__dirname, '..');
const OWNER = 'ggl3322';
const REPO_BY_FOLDER = {
  'MT-MUSIC': 'MT-MUSIC',
  'MT-MUSIC-Android': 'MT-MUSIC-Android',
  'MT-MUSIC-iOS': 'MT-MUSIC-iOS',
  'MT-MUSIC-Windows': 'MT-MUSIC-Windows',
};

// 不参与同步/核对的本地内容（构建产物、依赖、本地部署脚本、日志、密钥）
const SKIP_DIRS = new Set(['node_modules', '.git', '.signing', '.venv', '.tmp_mt', 'target', 'icons', 'assets', 'dist', 'build', '.gradle', '.idea']);
const LOCAL_ONLY = new Set([
  'open-mt.ps1', 'watchdog.ps1', '启动MT-Music.bat', '本地部署说明.txt',
  'server/login-qr.js', 'server/test-interface.js', 'src-tauri/Cargo.lock',
  '.DS_Store', 'Thumbs.db',
]);
const SKIP_FILES = new Set(['server/.cookie', 'login-qr.png', 'ls_send.js', 'ls_send.py']);
const SKIP_EXT = new Set(['.apk', '.exe', '.log', '.webp', '.jpg', '.jpeg', '.png', '.gif', '.tmp']);

const args = process.argv.slice(2);
const opt = { branch: 'main', only: [], json: false };
for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (a === '--json') opt.json = true;
  else if (a === '--branch') opt.branch = args[++i] || opt.branch;
  else if (a.startsWith('--branch=')) opt.branch = a.slice(9);
  else if (a === '--only') opt.only = String(args[++i] || '').split(',').map(s => s.trim()).filter(Boolean);
  else if (a.startsWith('--only=')) opt.only = a.slice(7).split(',').map(s => s.trim()).filter(Boolean);
  else { console.error('未知参数: ' + a); process.exit(2); }
}

const FOLDER = path.basename(ROOT);
const REPO = REPO_BY_FOLDER[FOLDER];
if (!REPO) {
  console.error(`无法识别文件夹 "${FOLDER}"：只有 MT-MUSIC / MT-MUSIC-Android / MT-MUSIC-iOS / MT-MUSIC-Windows 四个文件夹可以运行本脚本。`);
  process.exit(2);
}

function gitBlobSha(buf) {
  return crypto.createHash('sha1').update(`blob ${buf.length}\0`).update(buf).digest('hex');
}

function inScope(rel) {
  if (!opt.only.length) return true;
  return opt.only.some(q => rel === q || rel.startsWith(q.replace(/\/+$/, '') + '/'));
}

function walkLocal() {
  const out = [];
  (function walk(dir, base) {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.isDirectory()) {
        if (SKIP_DIRS.has(e.name) || e.name === '.DS_Store') continue;
        walk(path.join(dir, e.name), base + e.name + '/');
      } else {
        const rel = base + e.name;
        if (LOCAL_ONLY.has(rel) || rel.startsWith('mockup-')) continue;
        if (SKIP_FILES.has(rel) || SKIP_EXT.has(path.extname(e.name).toLowerCase())) continue;
        out.push(rel);
      }
    }
  })(ROOT, '');
  return out.sort();
}

// 解析 codeload 的 .tar.gz（只取普通文件，处理 pax/GNU 长路径）
function untar(buf) {
  const out = new Map();
  let off = 0, nextPath = null;
  const cstr = (b, start, len) => {
    let end = start;
    while (end < start + len && b[end] !== 0) end++;
    return b.subarray(start, end).toString('utf8');
  };
  while (off + 512 <= buf.length) {
    const h = buf.subarray(off, off + 512);
    let allZero = true;
    for (let i = 0; i < 512; i++) if (h[i] !== 0) { allZero = false; break; }
    if (allZero) break;
    const name = cstr(h, 0, 100);
    const prefix = cstr(h, 345, 155);
    const sizeStr = cstr(h, 124, 12).trim();
    const size = sizeStr ? parseInt(sizeStr, 8) : 0;
    const type = String.fromCharCode(h[156] || 48);
    const dataStart = off + 512;
    const safeSize = isNaN(size) || size < 0 ? 0 : size;
    const data = buf.subarray(dataStart, dataStart + safeSize);
    if (type === 'x') {
      const m = data.toString('utf8').match(/\d+ path=([^\n]+)\n/);
      if (m) nextPath = m[1];
    } else if (type === 'g') {
      // pax 全局头，忽略
    } else if (type === 'L') {
      nextPath = data.toString('utf8').replace(/\0+$/, '');
    } else if (type === '0' || type === '\0' || type === '7') {
      const full = nextPath || (prefix ? prefix + '/' + name : name);
      nextPath = null;
      const rel = full.split('/').slice(1).join('/');
      if (rel && !full.endsWith('/') && !rel.split('/').includes('..') && !rel.startsWith('/')) {
        out.set(rel, Buffer.from(data));
      }
    } else if (type === '5') {
      nextPath = null;
    }
    off = dataStart + Math.ceil(safeSize / 512) * 512;
  }
  return out;
}

async function fetchRemote() {
  const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN || '';
  const headers = { 'User-Agent': 'mt-sync-check', ...(token ? { Authorization: `Bearer ${token}` } : {}) };
  // 1) codeload tar.gz：完整内容、不吃 API 限流、匿名可用
  try {
    const res = await fetch(`https://codeload.github.com/${OWNER}/${REPO}/tar.gz/refs/heads/${opt.branch}`, {
      headers: { ...headers, 'Accept-Encoding': 'identity' },
      signal: AbortSignal.timeout(60000),
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    let raw = Buffer.from(await res.arrayBuffer());
    if (raw[0] === 0x1f && raw[1] === 0x8b) raw = zlib.gunzipSync(raw);
    const map = untar(raw);
    if (!map.size) throw new Error('压缩包为空');
    const files = new Map();
    for (const [p, buf] of map) files.set(p, { sha: gitBlobSha(buf), buf });
    return { source: 'codeload', files };
  } catch (e1) {
    // 2) 兜底：GitHub API tree（只有 sha，够核对）
    try {
      const res = await fetch(`https://api.github.com/repos/${OWNER}/${REPO}/git/trees/${opt.branch}?recursive=1`, {
        headers: { ...headers, Accept: 'application/vnd.github+json' },
        signal: AbortSignal.timeout(30000),
      });
      const j = await res.json().catch(() => null);
      if (!res.ok || !j || !j.tree) throw new Error(`API ${res.status} ${(j && j.message) || ''}`.trim());
      const files = new Map();
      for (const t of j.tree) if (t.type === 'blob') files.set(t.path, { sha: t.sha, buf: null });
      return { source: 'api-tree', files };
    } catch (e2) {
      throw new Error(`拉取 ${OWNER}/${REPO}@${opt.branch} 失败：codeload(${e1.message}) / API(${e2.message})`);
    }
  }
}

(async () => {
  const local = new Map();
  for (const rel of walkLocal()) {
    if (!inScope(rel)) continue;
    local.set(rel, gitBlobSha(fs.readFileSync(path.join(ROOT, rel))));
  }
  let remoteAll;
  try { remoteAll = await fetchRemote(); }
  catch (e) { console.error(String(e.message || e)); process.exit(2); }

  const remote = new Map();
  for (const [p, v] of remoteAll.files) {
    if (SKIP_FILES.has(p) || LOCAL_ONLY.has(p) || SKIP_EXT.has(path.extname(p).toLowerCase())) continue;
    if (!inScope(p)) continue;
    remote.set(p, v.sha);
  }

  const onlyLocal = [], diff = [], onlyRemote = [];
  for (const [p, sha] of local) {
    if (!remote.has(p)) onlyLocal.push(p);
    else if (remote.get(p) !== sha) diff.push(p);
  }
  for (const p of remote.keys()) if (!local.has(p)) onlyRemote.push(p);
  onlyLocal.sort(); diff.sort(); onlyRemote.sort();
  const ok = !onlyLocal.length && !diff.length && !onlyRemote.length;

  const result = {
    folder: FOLDER, repo: `${OWNER}/${REPO}`, branch: opt.branch, source: remoteAll.source,
    localFiles: local.size, remoteFiles: remote.size,
    onlyLocal, diff, onlyRemote, ok,
  };
  if (opt.json) {
    console.log(JSON.stringify(result, null, 2));
  } else {
    console.log(`文件夹: ${FOLDER}  对应仓库: ${OWNER}/${REPO}@${opt.branch}  (远端来源: ${remoteAll.source})`);
    console.log(`本地文件 ${local.size} 个，仓库文件 ${remote.size} 个`);
    if (onlyLocal.length) console.log(`本地有、仓库没有(待推/漏推) ${onlyLocal.length} 个:\n  ` + onlyLocal.join('\n  '));
    if (diff.length) console.log(`内容不一致(改了没推/推了旧版) ${diff.length} 个:\n  ` + diff.join('\n  '));
    if (onlyRemote.length) console.log(`仓库有、本地没有(本地落后) ${onlyRemote.length} 个:\n  ` + onlyRemote.join('\n  '));
    console.log(ok ? '一致：本地与对应仓库完全相同' : '不一致：请按上面清单处理，不许当作已同步');
  }
  process.exit(ok ? 0 : 1);
})();
