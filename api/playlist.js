import { playlistTracks } from '../lib/netease.js';
import { getCookie } from '../lib/cookie.js';
export default async (req, res) => {
  const id = new URL(req.url, 'http://x').searchParams.get('id');
  res.json({ tracks: await playlistTracks(id, getCookie(req)) });
};
