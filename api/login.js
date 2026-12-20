// 登录三接口合并为一个函数：Vercel Hobby 每部署最多 12 个 Serverless Function，
// api/ 原有 13 个文件导致部署失败（线上停留在 v0.1.3 旧部署，/api/update 404）。
// 对外路径不变，vercel.json rewrites 把 /api/login/key|check|refresh 转到 ?action=。
import QRCode from 'qrcode';
import { qrLoginKey, qrLoginCheck, refreshLogin } from '../lib/netease.js';
import { getCookie } from '../lib/cookie.js';

export default async function handler(req, res) {
  const url = new URL(req.url, 'http://x');
  const action = url.searchParams.get('action');
  if (action === 'key') {
    const key = await qrLoginKey();
    if (!key) return res.json({ error: '二维码生成失败' });
    const qr = await QRCode.toDataURL(`https://music.163.com/login?codekey=${key}`, { width: 320, margin: 2 });
    return res.json({ key, qr });
  }
  if (action === 'check') {
    const result = await qrLoginCheck(url.searchParams.get('key'));
    return res.json(result);
  }
  if (action === 'refresh') {
    const cookie = getCookie(req);
    if (!cookie) return res.status(200).json({ code: 0, cookie: '' });
    try {
      return res.status(200).json(await refreshLogin(cookie));
    } catch {
      return res.status(200).json({ code: 0, cookie: '' });
    }
  }
  return res.status(404).json({ error: 'unknown action' });
}
