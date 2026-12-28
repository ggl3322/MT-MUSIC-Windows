import {
  searchSongsPage, searchArtists, searchAlbums, searchPlaylists,
  artistSongs, albumDetail,
} from '../lib/netease.js';

// 搜索 / 歌手页 / 专辑页共用一个 Serverless Function（不新增 api 文件，避开 Vercel 12 函数上限）
//   /api/search?q=xx&type=song|artist|album|playlist&offset=0&limit=30  搜索结果分页
//   /api/search?action=artistSongs&id=歌手id&offset=0&limit=30          歌手全部歌曲分页
//   /api/search?action=album&id=专辑id                                  专辑详情 + 全部歌曲
export default async (req, res) => {
  const u = new URL(req.url, 'http://x').searchParams;
  // 搜索结果与账号无关：CDN 短缓存，同一关键词/翻页（热搜点开、重复搜索）秒回
  res.setHeader('Cache-Control', 's-maxage=60, stale-while-revalidate=300');
  const action = u.get('action') ?? '';
  const clamp = (v, min, max, dft) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.max(min, Math.min(max, Math.floor(n))) : dft;
  };
  try {
    if (action === 'artistSongs') {
      const id = Number(u.get('id') ?? 0);
      if (!id) return res.json({ songs: [], total: 0 });
      const limit = clamp(u.get('limit'), 1, 60, 30);
      const offset = clamp(u.get('offset'), 0, 100000, 0);
      return res.json(await artistSongs(id, limit, offset, u.get('order') || 'hot'));
    }
    if (action === 'album') {
      const id = Number(u.get('id') ?? 0);
      if (!id) return res.json({ album: null, songs: [] });
      return res.json(await albumDetail(id));
    }
    const q = u.get('q') ?? '';
    const type = u.get('type') || 'song';
    const limit = clamp(u.get('limit'), 1, 60, type === 'song' ? 30 : 20);
    const offset = clamp(u.get('offset'), 0, 100000, 0);
    if (!q.trim()) return res.json({ songs: [], artists: [], albums: [], playlists: [], total: 0 });
    if (type === 'artist') return res.json(await searchArtists(q, limit, offset));
    if (type === 'album') return res.json(await searchAlbums(q, limit, offset));
    if (type === 'playlist') return res.json(await searchPlaylists(q, limit, offset));
    return res.json(await searchSongsPage(q, limit, offset));
  } catch (e) {
    // 失败响应不交给 CDN 缓存：否则一次上游抖动会把空结果锁 60s，用户重试也拿不到新数据
    res.setHeader('Cache-Control', 'no-store');
    res.json({ songs: [], artists: [], albums: [], playlists: [], total: 0, error: String(e?.message || e) });
  }
};
