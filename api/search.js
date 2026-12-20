import { searchSongs } from '../lib/netease.js';
export default async (req, res) => {
  const u = new URL(req.url, 'http://x').searchParams;
  // 搜索结果与账号无关：CDN 短缓存，同一关键词/翻页（热搜点开、重复搜索）秒回
  res.setHeader('Cache-Control', 's-maxage=60, stale-while-revalidate=300');
  res.json({ songs: await searchSongs(u.get('q') ?? '', 30, +(u.get('offset') ?? 0)) });
};
