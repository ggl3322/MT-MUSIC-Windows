import { accountInfo, userPlaylists } from '../lib/netease.js';
import { getCookie } from '../lib/cookie.js';
export default async (req, res) => {
  const cookie = getCookie(req);
  const profile = await accountInfo(cookie);
  if (!profile) return res.json({ loggedIn: false, liked: null, playlists: [] });
  const all = await userPlaylists(profile.userId, cookie);
  const liked = all.find(p => p.specialType === 5) ?? null;
  res.json({ loggedIn: true, nickname: profile.nickname, liked, playlists: all.filter(p => p !== liked) });
};
