(() => {
  const TARGETS = {
    'macos-arm64': 1,
    'macos-x64': 1,
    'windows-x64': 1,
    'windows-arm64': 1,
    'android-arm64': 1,
    'linux-x64': 1,
  };
  const detect = () => {
    const ua = navigator.userAgent || '';
    if (/Android/i.test(ua)) return 'android-arm64';
    if (/Macintosh|Mac OS X/i.test(ua)) return 'macos-arm64';
    if (/Linux/i.test(ua)) return 'linux-x64';
    if (/Windows/i.test(ua) && /ARM64|aarch64/i.test(ua)) return 'windows-arm64';
    return 'windows-x64';
  };
  const meta = document.querySelector('meta[name="reldock-storage-prefix"]');
  const prefix = (meta && meta.getAttribute('content')) || 'reldock';
  let t = '';
  let m = '';
  try {
    t = localStorage.getItem(`${prefix}:target`) || '';
    m = localStorage.getItem(`${prefix}:mode`) || '';
  } catch {
    // ignore storage errors
  }
  const el = document.documentElement;
  el.dataset.target = TARGETS[t] ? t : detect();
  el.dataset.mode = m === 'pro' ? 'pro' : 'simple';
})();
