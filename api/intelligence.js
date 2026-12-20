import { intelligenceList } from '../lib/netease.js';
import { getCookie } from '../lib/cookie.js';
export default async (req, res) => {
  const u = new URL(req.url, 'http://x').searchParams;
  const cookie = getCookie(req);
  if (!cookie) return res.json({ code: 0, message: '未登录', songs: [] });
  try { res.json({ code: 200, songs: await intelligenceList(u.get('id'), u.get('pid'), cookie) }); }
  catch { res.json({ code: 0, message: '心动模式获取失败', songs: [] }); }
};
