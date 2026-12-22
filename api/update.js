// 更新检查走自己的站点：服务端访问 GitHub API 再返回精简结果，国内手机不必直连 api.github.com
// 三端版本线分开：?platform=android 只看 android-v*，?platform=windows 只看 windows-v*，?platform=ios 只看 ios-v*
// 只查各端新仓库，只认对应平台标签 + 对应安装包；旧统一仓库 MT-MUSIC 与旧 v* 标签不再使用
const REPOS = { android: 'ggl3322/MT-MUSIC-Android', ios: 'ggl3322/MT-MUSIC-iOS', windows: 'ggl3322/MT-MUSIC-Windows' };
const PREFIX = { android: 'android-v', windows: 'windows-v', ios: 'ios-v' };
const EXT = { android: '.apk', windows: '.exe', ios: '.ipa' };
export default async function handler(req, res) {
  res.setHeader('Cache-Control', 's-maxage=120, stale-while-revalidate=600');
  const platform = (req.query?.platform || '').toLowerCase();
  const repo = REPOS[platform];
  const prefix = PREFIX[platform];
  const ext = EXT[platform];
  if (!repo || !prefix || !ext) return res.status(200).json({ tag: '', assets: [] });
  try {
    const r = await fetch(`https://api.github.com/repos/${repo}/releases?per_page=20`, {
      headers: { 'User-Agent': 'MT-Music-Update-Check', 'Accept': 'application/vnd.github+json' },
      signal: AbortSignal.timeout(6000),
    });
    if (!r.ok) throw new Error('github ' + r.status);
    const list = await r.json();
    const pick = (list || []).find(rel => {
      const tag = String(rel.tag_name || '');
      if (!tag.startsWith(prefix)) return false;
      return (rel.assets || []).some(a => String(a.name || '').endsWith(ext));
    });
    if (!pick) return res.status(200).json({ tag: '', assets: [] });
    return res.status(200).json({
      tag: (pick.tag_name || '').replace(/^(android-|windows-|ios-)?v/, ''),
      assets: (pick.assets || []).map(a => ({
        name: a.name, size: a.size, digest: a.digest || '', url: a.browser_download_url,
      })),
    });
  } catch {
    return res.status(200).json({ tag: '', assets: [], error: 'update_check_failed' });
  }
}
