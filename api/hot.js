import { hotWithCovers } from '../lib/netease.js';
let cache = { at: 0, data: null };
let inflight = null;
function refresh() {
  if (!inflight) {
    inflight = hotWithCovers()
      .then(data => { cache = { at: Date.now(), data }; return data; })
      .finally(() => { inflight = null; });
  }
  return inflight;
}
export default async (req, res) => {
  const force = /[?&]refresh=1/.test(req.url || '');
  const age = Date.now() - cache.at;
  let hot;
  if (cache.data && (age < 15_000 || (!force && age < 30_000))) hot = cache.data;
  else if (force) hot = await refresh();
  else if (cache.data && age < 10 * 60_000) { refresh().catch(() => {}); hot = cache.data; }
  else hot = await refresh();
  res.setHeader('Cache-Control', force ? 'no-store' : 's-maxage=30, stale-while-revalidate=120');
  res.json({ hot });
};
