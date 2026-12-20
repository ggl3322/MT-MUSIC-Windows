import { dailyRecommendSongs } from '../../lib/netease.js';
import { getCookie } from '../../lib/cookie.js';
export default async (req, res) => {
  const cookie = getCookie(req);
  if (!cookie) return res.status(200).json({ code: 0, message: '还没有登录，先去设置扫码', songs: [] });
  res.setHeader('Cache-Control', 'no-store');
  try {
    const songs = await dailyRecommendSongs(cookie);
    res.status(200).json(songs.length ? { code: 200, songs } : { code: -1, message: '今日暂无推荐', songs: [] });
  } catch {
    res.status(200).json({ code: -1, message: '每日推荐加载失败，稍后再试', songs: [] });
  }
};
