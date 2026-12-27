export const formatBytes = (n) => {
  if (n < 1024) return `${n} B`;
  const units = ['KB', 'MB', 'GB'];
  let u = -1;
  do { n /= 1024; u++; } while (n >= 1024 && u < units.length - 1);
  return `${n < 10 ? n.toFixed(1) : Math.round(n)} ${units[u]}`;
};

/** Speed and time left of a running transfer, once there is enough to go by. */
export function pace(t, now = Date.now()) {
  const seconds = (now - t.started) / 1000;
  const moved = t.bytes - (t.startBytes || 0);
  if (!t.started || seconds < 1 || moved <= 0) return '';
  const rate = moved / seconds;
  const left = Math.ceil((t.size - t.bytes) / rate);
  return `${formatBytes(rate)}/s, ${left >= 60 ? `${Math.floor(left / 60)} min ${left % 60} s` : `${left} s`} left`;
}

export function deviceName() {
  const ua = navigator.userAgent;
  const pick = (list) => list.find(([mark]) => ua.includes(mark))?.[1];
  const device = pick([['iPhone', 'iPhone'], ['iPad', 'iPad'], ['Android', 'Android'], ['Windows', 'Windows PC'], ['Macintosh', 'Mac'], ['Linux', 'Linux PC']]) || 'Device';
  const browser = pick([['Edg/', 'Edge'], ['Firefox/', 'Firefox'], ['Chrome/', 'Chrome'], ['Safari/', 'Safari']]);
  return browser ? `${device} (${browser})` : device;
}

export function saveBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
