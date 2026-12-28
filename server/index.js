// MT Music 后端：静态页面 + 自研网易云接口层转发
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as ne from '../lib/netease.js';
import { getCookie } from '../lib/cookie.js';
import crypto from 'node:crypto';
import QRCode from 'qrcode';

const dir = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.join(dir, '..', 'public');
const cookiePath = path.join(dir, '.cookie');
// 登录态持久化：扫码/刷新成功即写入 server/.cookie（已在 .gitignore），之后不带浏览器 cookie 也能用
function saveCookie(c){
  c = String(c || '').trim();
  if(!c) return;
  try { fs.writeFileSync(cookiePath, c, { mode: 0o600 }); } catch {}
}
// 优先级同 lib/cookie.js：浏览器传的 > 环境变量 > server/.cookie
const cookie = (req) => String(getCookie(req) || '').trim();

let dailyCache = { key: '', at: 0, songs: [] };
// 每日推荐跟着网易云同步：跨天立刻失效；当天缓存 15 分钟，避免网易云凌晨更新后一直拿到旧推
async function dailyFor(c, force = false) {
  const day = new Date().toLocaleDateString('zh-CN', { timeZone: 'Asia/Shanghai' });
  const key = day + '|' + crypto.createHash('sha256').update(c).digest('hex').slice(0, 16);
  const age = Date.now() - dailyCache.at;
  if (!force && dailyCache.key === key && dailyCache.songs.length && age < 15 * 60 * 1000) return dailyCache.songs;
  try {
    const songs = await ne.dailyRecommendSongs(c);
    if (songs.length) { dailyCache = { key, at: Date.now(), songs }; return songs; }
  } catch (e) {
    if (dailyCache.key === key && dailyCache.songs.length) return dailyCache.songs;
    throw e;
  }
  return dailyCache.key === key ? dailyCache.songs : [];
}

let hotCache = { at: 0, data: null };
let hotInflight = null;
// 更新检查代理：App/本地页只问本站，由服务端访问 GitHub Releases（国内不必直连 api.github.com）
// 三端版本线分开：?platform=android 只看 android-v*，?platform=windows 只看 windows-v*，?platform=ios 只看 ios-v*
// 只查各端新仓库，只认对应平台标签 + 对应安装包；旧统一仓库 MT-MUSIC 与旧 v* 标签不再使用
const UPDATE_REPOS = { android: 'ggl3322/MT-MUSIC-Android', ios: 'ggl3322/MT-MUSIC-iOS', windows: 'ggl3322/MT-MUSIC-Windows' };
const UPDATE_PREFIX = { android: 'android-v', windows: 'windows-v', ios: 'ios-v' };
const UPDATE_EXT = { android: '.apk', windows: '.exe', ios: '.ipa' };
const updateCache = new Map();
function normalizePlatform(p) {
  p = String(p || '').toLowerCase();
  return p === 'android' || p === 'windows' || p === 'ios' ? p : '';
}
async function latestRelease(platform) {
  platform = normalizePlatform(platform);
  const repo = UPDATE_REPOS[platform], prefix = UPDATE_PREFIX[platform], ext = UPDATE_EXT[platform];
  if (!repo || !prefix || !ext) return { tag: '', assets: [] };
  const hit = updateCache.get(platform);
  if (hit && Date.now() - hit.at < 120 * 1000) return hit.data;
  const r = await fetch(`https://api.github.com/repos/${repo}/releases?per_page=20`, {
    headers: { 'User-Agent': 'MT-Music-Update-Check', 'Accept': 'application/vnd.github+json' },
    signal: AbortSignal.timeout(6000),
  });
  if (!r.ok) throw new Error('github ' + r.status);
  const list = await r.json();
  const pick = (Array.isArray(list) ? list : []).find(rel => {
    const tag = String(rel.tag_name || '');
    if (!tag.startsWith(prefix)) return false;
    return (rel.assets || []).some(a => String(a.name || '').endsWith(ext));
  });
  const data = pick ? {
    tag: (pick.tag_name || '').replace(/^(android-|windows-|ios-)?v/, ''),
    assets: (pick.assets || []).map(a => ({ name: a.name, size: a.size, digest: a.digest || '', url: a.browser_download_url })),
  } : { tag: '', assets: [] };
  updateCache.set(platform, { at: Date.now(), data });
  return data;
}
function refreshHot() {
  if (!hotInflight) {
    hotInflight = ne.hotWithCovers()
      .then(data => { hotCache = { at: Date.now(), data }; return data; })
      .finally(() => { hotInflight = null; });
  }
  return hotInflight;
}
// 热搜榜实时同步：force 时等最新；普通请求 15s 内复用，过 60s 先回旧榜并后台刷新
async function hotWithCovers(force) {
  const age = Date.now() - hotCache.at;
  if (force) return refreshHot(); // force 必须等最新，不能被下面的短缓存短路
  if (hotCache.data && age < 15 * 1000) return hotCache.data;
  if (hotCache.data && age < 60 * 1000) return hotCache.data;
  if (hotCache.data && age < 10 * 60 * 1000) { refreshHot().catch(() => {}); return hotCache.data; }
  return refreshHot();
}

const searchCache = new Map();
const lyricCache = new Map();
function sendJson(res, obj, status = 200) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(obj));
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  try {
    if (url.pathname === '/api/search') {
      const sp = url.searchParams, action = sp.get('action') || '';
      const clamp = (v, min, max, dft) => { const n = Number(v); return Number.isFinite(n) ? Math.max(min, Math.min(max, Math.floor(n))) : dft; };
      try {
        if (action === 'artistSongs') {
          const id = Number(sp.get('id') ?? 0);
          if (!id) return sendJson(res, { songs: [], total: 0 });
          return sendJson(res, await ne.artistSongs(id, clamp(sp.get('limit'), 1, 60, 30), clamp(sp.get('offset'), 0, 100000, 0), sp.get('order') || 'hot'));
        }
        if (action === 'album') {
          const id = Number(sp.get('id') ?? 0);
          if (!id) return sendJson(res, { album: null, songs: [] });
          return sendJson(res, await ne.albumDetail(id));
        }
        const q = sp.get('q') ?? '', type = sp.get('type') || 'song';
        const limit = clamp(sp.get('limit'), 1, 60, type === 'song' ? 30 : 20);
        const offset = clamp(sp.get('offset'), 0, 100000, 0);
        if (!q.trim()) return sendJson(res, { songs: [], artists: [], albums: [], playlists: [], total: 0 });
        const key = type + '|' + q + '|' + offset + '|' + limit;
        const hit = searchCache.get(key);
        if (hit && Date.now() - hit.at < 60 * 1000) return sendJson(res, hit.data);
        let data;
        if (type === 'artist') data = await ne.searchArtists(q, limit, offset);
        else if (type === 'album') data = await ne.searchAlbums(q, limit, offset);
        else if (type === 'playlist') data = await ne.searchPlaylists(q, limit, offset);
        else data = await ne.searchSongsPage(q, limit, offset);
        if (searchCache.size > 80) searchCache.delete(searchCache.keys().next().value);
        searchCache.set(key, { at: Date.now(), data });
        return sendJson(res, data);
      } catch (e) {
        return sendJson(res, { songs: [], artists: [], albums: [], playlists: [], total: 0, error: String(e?.message || e) });
      }
    }
    if (url.pathname === '/api/hot') return sendJson(res, { hot: await hotWithCovers(url.searchParams.has('refresh')) });
    if (url.pathname === '/api/update') {
      const plat = url.searchParams.get('platform') || '';
      try { return sendJson(res, await latestRelease(plat)); }
      catch { return sendJson(res, updateCache.get(normalizePlatform(plat))?.data ?? { tag: '', assets: [] }); }
    }
    if (url.pathname === '/api/song/url') {
      const id = url.searchParams.get('id');
      const data = await ne.eapiRequest('/api/song/enhance/player/url/v1',
        { ids: JSON.stringify([Number(id)]), level: url.searchParams.get('level') ?? 'standard', encodeType: 'aac' }, cookie(req));
      const item = data?.data?.[0] ?? {};
      return sendJson(res, { url: item.url ?? null, br: item.br ?? 0, freeTrial: !!item.freeTrialInfo });
    }
    if (url.pathname === '/api/recommend/daily') {
      const c = cookie(req);
      if (!c) return sendJson(res, { code: 0, message: '还没有登录，先去设置扫码', songs: [] });
      try { return sendJson(res, { code: 200, songs: await dailyFor(c, url.searchParams.has('refresh')) }); }
      catch { return sendJson(res, { code: -1, message: '每日推荐加载失败，稍后再试', songs: [] }); }
    }
    if (url.pathname === '/api/login/key') {
      const key = await ne.qrLoginKey();
      const qr = await QRCode.toDataURL(`https://music.163.com/login?codekey=${key}`, { width: 320, margin: 2 });
      return sendJson(res, { key, qr });
    }
    if (url.pathname === '/api/login/check') {
      const result = await ne.qrLoginCheck(url.searchParams.get('key'));
      if (result?.code === 803 && result.cookie) saveCookie(result.cookie);
      return sendJson(res, result);
    }
    if (url.pathname === '/api/add') {
      return sendJson(res, await ne.addToPlaylist(url.searchParams.get('pid'), +(url.searchParams.get('id')), cookie(req)));
    }
    if (url.pathname === '/api/intelligence') {
      if (!cookie(req)) return sendJson(res, { code: 0, message: '未登录', songs: [] });
      return sendJson(res, { code: 200, songs: await ne.intelligenceList(url.searchParams.get('id'), url.searchParams.get('pid'), cookie(req)) });
    }
    if (url.pathname === '/api/lyric') {
      const id = url.searchParams.get('id');
      let lyric = lyricCache.get(id);
      if (lyric === undefined) {
        lyric = await ne.songLyric(id);
        if (lyricCache.size > 200) lyricCache.delete(lyricCache.keys().next().value);
        lyricCache.set(id, lyric);
      }
      return sendJson(res, { lyric });
    }
    if (url.pathname === '/api/login/refresh') {
      const saved = cookie(req);
      const result = saved ? await ne.refreshLogin(saved) : { code: 0, cookie: '' };
      if (result?.cookie) saveCookie(result.cookie);
      return sendJson(res, result);
    }
    if (url.pathname === '/api/playlists') {
      const profile = await ne.accountInfo(cookie(req));
      if (!profile) return sendJson(res, { loggedIn: false, liked: null, playlists: [] });
      const all = await ne.userPlaylists(profile.userId, cookie(req));
      const liked = all.find(p => p.specialType === 5) ?? null;
      return sendJson(res, { loggedIn: true, nickname: profile.nickname, liked,
        playlists: all.filter(p => p !== liked) });
    }
    if (url.pathname === '/api/playlist') {
      return sendJson(res, { tracks: await ne.playlistTracks(url.searchParams.get('id'), cookie(req)) });
    }
    // 静态文件
    const file = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
    const filePath = path.join(publicDir, file);
    if (!filePath.startsWith(publicDir) || !fs.existsSync(filePath)) { res.writeHead(404); return res.end('not found'); }
    const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webp': 'image/webp' };
    res.writeHead(200, { 'Content-Type': types[path.extname(filePath)] ?? 'application/octet-stream' });
    return res.end(fs.readFileSync(filePath));
  } catch (e) {
    return sendJson(res, { error: e.message }, 500);
  }
});

const port = process.env.PORT ?? 3210;
server.listen(port, () => {
  console.log(`MT Music server http://localhost:${port}`);
  // 后台维持登录态：启动后刷新一次，之后每 12 小时续期并回写 server/.cookie
  const refreshSaved = async () => {
    const saved = cookie();
    if (!saved) return;
    try {
      const result = await ne.refreshLogin(saved);
      if (result?.cookie) saveCookie(result.cookie);
    } catch {}
  };
  setTimeout(refreshSaved, 5000).unref?.();
  setInterval(refreshSaved, 12 * 3600 * 1000).unref?.();
});
