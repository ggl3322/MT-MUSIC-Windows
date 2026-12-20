import { songLyric } from '../lib/netease.js';
export default async (req, res) => {
  const id = new URL(req.url, 'http://x').searchParams.get('id');
  // 歌词基本不变：CDN 长缓存，重复听同一首不再走函数
  res.setHeader('Cache-Control', 's-maxage=86400, stale-while-revalidate=604800');
  res.json({ lyric: await songLyric(id) });
};
