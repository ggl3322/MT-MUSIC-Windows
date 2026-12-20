import { eapiRequest } from '../../lib/netease.js';
import { getCookie } from '../../lib/cookie.js';
export default async (req, res) => {
  const params = new URL(req.url, 'http://x').searchParams;
  const data = await eapiRequest('/api/song/enhance/player/url/v1',
    { ids: JSON.stringify([Number(params.get('id'))]), level: params.get('level') ?? 'standard', encodeType: 'aac' }, getCookie(req));
  const item = data?.data?.[0] ?? {};
  res.json({ url: item.url ?? null, br: item.br ?? 0, type: item.type ?? '', freeTrial: !!item.freeTrialInfo });
};
