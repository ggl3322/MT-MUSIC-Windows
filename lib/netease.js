// MT Music 自研网易云接口层
// 原理：按网易云客户端 eapi 协议加密请求（AES-128-ECB + MD5 校验串），
// 代码为本项目自行实现，不使用任何第三方播放器/API 项目的代码。
import crypto from 'node:crypto';

const EAPI_KEY = 'e82ckenh8dichen8';

function eapiEncrypt(apiPath, payload) {
  const text = JSON.stringify(payload);
  const digest = crypto.createHash('md5')
    .update(`nobody${apiPath}use${text}md5forencrypt`).digest('hex');
  const data = `${apiPath}-36cd479b6b5-${text}-36cd479b6b5-${digest}`;
  const cipher = crypto.createCipheriv('aes-128-ecb', Buffer.from(EAPI_KEY), null);
  const encrypted = Buffer.concat([cipher.update(data, 'utf8'), cipher.final()]);
  return encrypted.toString('hex').toUpperCase();
}

function eapiDecrypt(hex) {
  const decipher = crypto.createDecipheriv('aes-128-ecb', Buffer.from(EAPI_KEY), null);
  const plain = Buffer.concat([decipher.update(Buffer.from(hex, 'hex')), decipher.final()]);
  return plain.toString('utf8');
}

export async function eapiRequest(apiPath, payload, cookie = '') {
  const params = eapiEncrypt(apiPath, payload);
  const url = 'https://interface.music.163.com' + apiPath.replace('/api/', '/eapi/');
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36',
      'Referer': 'https://music.163.com',
      'Cookie': `os=pc; appver=3.0.18; ${cookie}`,
    },
    body: new URLSearchParams({ params }).toString(),
    signal: AbortSignal.timeout(10000), // 上游 hang 时 10s 熔断（早于前端 12s），让前端 SWR/重试更早接管
  });
  const body = await res.text();
  try { return JSON.parse(body); } catch { return JSON.parse(eapiDecrypt(body.trim())); }
}

// 统一歌曲字段：补齐歌手 id / 专辑 id，播放页可点进歌手页、专辑页
function mapSong(s) {
  const ar = s.ar ?? s.artists ?? [];
  const al = s.al ?? s.album ?? {};
  return {
    id: s.id, name: s.name,
    artists: ar.map(a => a.name).join(' / '),
    artistId: ar[0]?.id ?? 0,
    album: al.name ?? '',
    albumId: al.id ?? 0,
    cover: al.picUrl ?? '',
    durationMs: s.duration ?? s.dt ?? 0,
  };
}

export async function searchSongs(keyword, limit = 30, offset = 0) {
  const data = await eapiRequest('/api/cloudsearch/pc', {
    s: keyword, type: 1, limit, offset, total: true,
  });
  const songs = data?.result?.songs ?? [];
  return songs.map(mapSong);
}

// 搜索（分页）：歌曲 / 歌手 / 专辑 / 歌单，返回对应列表与总数
export async function searchSongsPage(keyword, limit = 30, offset = 0) {
  const data = await eapiRequest('/api/cloudsearch/pc', { s: keyword, type: 1, limit, offset, total: true });
  const r = data?.result ?? {};
  const songs = (r.songs ?? []).map(mapSong);
  return { songs, total: r.songCount ?? songs.length };
}

export async function searchArtists(keyword, limit = 20, offset = 0) {
  const data = await eapiRequest('/api/cloudsearch/pc', { s: keyword, type: 100, limit, offset, total: true });
  const r = data?.result ?? {};
  const artists = (r.artists ?? []).map(a => ({
    id: a.id, name: a.name,
    alias: (a.alias ?? []).join(' / '),
    cover: a.picUrl ?? a.img1v1Url ?? '',
    albumSize: a.albumSize ?? 0, musicSize: a.musicSize ?? 0,
  }));
  return { artists, total: r.artistCount ?? artists.length };
}

export async function searchAlbums(keyword, limit = 20, offset = 0) {
  const data = await eapiRequest('/api/cloudsearch/pc', { s: keyword, type: 10, limit, offset, total: true });
  const r = data?.result ?? {};
  const albums = (r.albums ?? []).map(a => ({
    id: a.id, name: a.name,
    cover: a.picUrl ?? a.blurPicUrl ?? '',
    artist: a.artist?.name ?? (a.artists ?? []).map(x => x.name).join(' / '),
    artistId: a.artist?.id ?? a.artists?.[0]?.id ?? 0,
    size: a.size ?? 0, publishTime: a.publishTime ?? 0,
  }));
  return { albums, total: r.albumCount ?? albums.length };
}

export async function searchPlaylists(keyword, limit = 20, offset = 0) {
  const data = await eapiRequest('/api/cloudsearch/pc', { s: keyword, type: 1000, limit, offset, total: true });
  const r = data?.result ?? {};
  const playlists = (r.playlists ?? []).map(p => ({
    id: p.id, name: p.name, cover: p.coverImgUrl ?? '',
    creator: p.creator?.nickname ?? '', trackCount: p.trackCount ?? 0, playCount: p.playCount ?? 0,
  }));
  return { playlists, total: r.playlistCount ?? playlists.length };
}

// 歌手全部歌曲（分页）；order=hot 热门优先，time 按时间
export async function artistSongs(id, limit = 30, offset = 0, order = 'hot') {
  const data = await eapiRequest('/api/v1/artist/songs', {
    id: Number(id), offset, limit, order, private_cloud: true, work_type: 1,
  });
  const songs = (data?.songs ?? []).map(mapSong);
  return { songs, total: data?.total ?? songs.length };
}

// 专辑详情：专辑信息 + 全部歌曲（可播放）
export async function albumDetail(id) {
  const data = await eapiRequest('/api/v1/album/' + Number(id), {});
  const a = data?.album ?? null;
  const album = a ? {
    id: a.id, name: a.name,
    cover: a.picUrl ?? '',
    artist: a.artist?.name ?? (a.artists ?? []).map(x => x.name).join(' / '),
    artistId: a.artist?.id ?? a.artists?.[0]?.id ?? 0,
    size: data?.songs?.length ?? a.size ?? 0, publishTime: a.publishTime ?? 0,
  } : null;
  const songs = (data?.songs ?? []).map(mapSong);
  return { album, songs };
}

export async function songPlayUrl(id, level = 'standard') {
  const data = await eapiRequest('/api/song/enhance/player/url/v1', {
    ids: JSON.stringify([id]), level, encodeType: 'aac',
  });
  const item = data?.data?.[0] ?? {};
  return { url: item.url ?? null, br: item.br ?? 0, type: item.type ?? '', freeTrial: !!item.freeTrialInfo };
}

export async function songLyric(id) {
  const data = await eapiRequest('/api/song/lyric', { id, lv: -1, kv: -1, tv: -1 });
  return data?.lrc?.lyric ?? '';
}


// ---- weapi 协议（网页版）：双层 AES-CBC + RSA 封装随机密钥，自行实现 ----
const WEAPI_PRESET = '0CoJUm6Qyw8W8jud';
const WEAPI_IV = '0102030405060708';
const WEAPI_MODULUS = '00e0b509f6259df8642dbc35662901477df22677ec152b5ff68ace615bb7b725152b3ab17a876aea8a5aa76d2e417629ec4ee341f56135fccf695280104e0312ecbda92557c93870114af6c9d05c4f7f0c3685b7a46bee255932575cce10b424d813cfe4875d3e82047b97ddef52741d546b8e289dc6935b3ece0462db0a22b8e7';

function aesCbcEncrypt(text, key) {
  const cipher = crypto.createCipheriv('aes-128-cbc', Buffer.from(key), Buffer.from(WEAPI_IV));
  return Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]).toString('base64');
}

function weapiEncrypt(payload) {
  const chars = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  const secret = [...crypto.randomBytes(16)].map(b => chars[b % 62]).join('');
  const params = aesCbcEncrypt(aesCbcEncrypt(JSON.stringify(payload), WEAPI_PRESET), secret);
  const reversedHex = Buffer.from([...secret].reverse().join(''), 'utf8').toString('hex');
  const encSecKey = (BigInt('0x' + reversedHex) ** 65537n % BigInt('0x' + WEAPI_MODULUS))
    .toString(16).padStart(256, '0');
  return { params, encSecKey };
}

export async function weapiRequest(path, payload, cookie = '') {
  const { params, encSecKey } = weapiEncrypt(payload);
  const res = await fetch(`https://music.163.com${path}?csrf_token=`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36',
      'Referer': 'https://music.163.com',
      'Cookie': `os=pc; appver=3.0.18; ${cookie}`,
    },
    body: new URLSearchParams({ params, encSecKey }).toString(),
    signal: AbortSignal.timeout(10000), // 上游 hang 时 10s 熔断（早于前端 12s）
  });
  const raw = await res.text();
  const data = raw ? JSON.parse(raw) : { code: res.status };
  const setCookie = res.headers.getSetCookie?.() ?? [];
  if (setCookie.length) data.__setCookie = setCookie.map(c => c.split(';')[0]).join('; ');
  return data;
}

// 每日推荐歌曲（需要登录）：weapi v2 返回 data.dailySongs，字段与搜索旧格式一致
export async function dailyRecommendSongs(cookie = '') {
  const data = await weapiRequest('/weapi/v2/discovery/recommend/songs', {
    limit: 30, offset: 0, total: true, csrf_token: '',
  }, cookie);
  const songs = data?.data?.dailySongs ?? data?.recommend ?? [];
  return songs.map(mapSong);
}

export async function qrLoginKey() {
  const data = await weapiRequest('/weapi/login/qrcode/unikey', { type: 1 });
  return data?.unikey ?? null;
}

export async function qrLoginCheck(key) {
  const data = await weapiRequest('/weapi/login/qrcode/client/login', { key, type: 1 });
  return { code: data?.code ?? 0, cookie: data?.cookie || data?.__setCookie || '', message: data?.message ?? '' };
}

export async function accountInfo(cookie) {
  const data = await eapiRequest('/api/nuser/account/get', {}, cookie);
  return data?.profile ?? null;
}

export async function userPlaylists(uid, cookie) {
  const data = await eapiRequest('/api/user/playlist', { uid, limit: 1000, offset: 0 }, cookie);
  return (data?.playlist ?? []).map(p => ({
    id: p.id, name: p.name, trackCount: p.trackCount,
    cover: p.coverImgUrl ?? '', specialType: p.specialType ?? 0, creatorId: p.creator?.userId ?? null,
  }));
}

export async function hotSearch() {
  const data = await weapiRequest('/weapi/search/hot', { type: 1111 });
  return (data?.result?.hots ?? []).map(h => h.first).filter(Boolean);
}

// 热搜词 → 代表歌曲（含封面）。3 路并发减少等待；统一取 5 条，避免 limit=1 时个别词（如"王菲"）返回空
export async function hotWithCovers() {
  const words = await hotSearch();
  const hot = new Array(words.length).fill(null);
  let cursor = 0;
  async function worker() {
    while (cursor < words.length) {
      const i = cursor++;
      const word = words[i];
      const songs = await searchSongs(word, 5).catch(() => []);
      const song = songs.find(s => s.cover) ?? songs[0] ?? null;
      hot[i] = { word, artist: song?.artists ?? '', cover: song?.cover ?? '', song };
    }
  }
  await Promise.all([worker(), worker(), worker()]);
  return hot;
}

export async function playlistTracks(id, cookie, limit = 500) {
  const data = await eapiRequest('/api/v6/playlist/detail', { id, n: limit, s: 0 }, cookie);
  const tracks = data?.playlist?.tracks ?? [];
  return tracks.map(mapSong);
}

export async function refreshLogin(cookie) {
  const data = await weapiRequest('/weapi/login/token/refresh', {}, cookie);
  const fresh = data?.cookie || data?.__setCookie || '';
  if (!fresh) return { code: data?.code ?? 0, cookie: '' };
  const jar = {};
  for (const part of `${cookie}; ${fresh}`.split(';')) {
    const i = part.indexOf('=');
    if (i > 0) jar[part.slice(0, i).trim()] = part.slice(i + 1).trim();
  }
  return { code: data?.code ?? 200, cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ') };
}

export async function addToPlaylist(pid, trackId, cookie) {
  const data = await eapiRequest('/api/playlist/manipulate/tracks', {
    op: 'add', pid, trackIds: JSON.stringify([trackId]), imme: 'true',
  }, cookie);
  return { code: data?.code ?? 0, message: data?.message ?? '' };
}

export async function intelligenceList(songId, playlistId, cookie, count = 30) {
  const data = await weapiRequest('/weapi/playmode/intelligence/list',
    { songId: +songId, playlistId: +playlistId, startMusicId: +songId, count, type: 'fromPlayOne' }, cookie);
  return (data?.data ?? []).map(x => mapSong(x.songInfo ?? {})).filter(t => t.id);
}
