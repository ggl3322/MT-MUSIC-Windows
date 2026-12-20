import { addToPlaylist } from '../lib/netease.js';
import { getCookie } from '../lib/cookie.js';
export default async (req, res) => {
  const u = new URL(req.url, 'http://x').searchParams;
  const cookie = getCookie(req);
  if (!cookie) return res.json({ code: 0, message: '未登录' });
  try { res.json(await addToPlaylist(u.get('pid'), +(u.get('id')), cookie)); }
  catch { res.json({ code: 0, message: '添加失败' }); }
};
