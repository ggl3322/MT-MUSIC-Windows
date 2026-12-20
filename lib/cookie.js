import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
// 登录状态优先级：浏览器传来的 cookie > 环境变量 > 本地开发文件
export function getCookie(req) {
  const fromBrowser = req?.headers?.['x-netease-cookie'];
  if (fromBrowser) return fromBrowser;
  if (process.env.NETEASE_COOKIE) return process.env.NETEASE_COOKIE;
  const p = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'server', '.cookie');
  return fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : '';
}
