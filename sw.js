// Offline copies for BooBot Arcade.
//
// Nothing is stored until the player switches offline play on in a game, and
// switching it off deletes the copies and this helper with them.
// Internet first, saved copy second: a visit with a connection always gets the
// newest page and refreshes the copy, so nobody is stuck on an old version.
// Only the files named here are ever stored or answered for, and only from
// this site. Every other request goes to the browser untouched.
const CACHE = 'boobot-offline-v2';
const HOME = 'index.html';
const GAMES = ['world-at-war.html', 'world-at-war-mobile.html'];   // add a game here to make it work offline
const EXTRAS = [HOME, 'apple-touch-icon.png'];
const PATIENCE = 5000;                                             // ms to wait on a poor connection

const here = new URL('./', self.location).href;
const urlOf = name => here + name;

// Which of our files is this address, ignoring any ?v= on the end? null = not ours.
function nameOf(address){
  const u = new URL(address); u.search = ''; u.hash = '';
  if (u.href === here) return HOME;
  return [...EXTRAS, ...GAMES].find(n => urlOf(n) === u.href) || null;
}

// Fetch the newest and store it, but only a complete, genuine answer from this
// site: never an error page, a redirect, or a wifi sign-in page.
async function fetchAndKeep(name){      // stores only while offline play is on
  const res = await fetch(urlOf(name), {cache: 'no-cache', credentials: 'omit'});
  const type = res.headers.get('content-type') || '';
  const right = name.endsWith('.html') ? type.startsWith('text/html') : type.startsWith('image/');
  if (res.ok && !res.redirected && res.type === 'basic' && right && await caches.has(CACHE))
    await (await caches.open(CACHE)).put(urlOf(name), res.clone()).catch(() => {});   // full disk: play on
  return res;
}
const kept = async name => (await caches.has(CACHE)) ? (await caches.open(CACHE)).match(urlOf(name)) : undefined;

self.addEventListener('install', e => e.waitUntil(self.skipWaiting()));
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const key of await caches.keys())
    if (key.startsWith('boobot-offline-') && key !== CACHE) await caches.delete(key);
  await self.clients.claim();
})()));

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const name = nameOf(e.request.url);
  if (!name) return;
  const net = fetchAndKeep(name);
  e.waitUntil(net.catch(() => {}));          // a slow download still finishes and is kept
  e.respondWith((async () => {
    const slow = new Promise(r => setTimeout(r, PATIENCE));
    const res = await Promise.race([net, slow]).catch(() => null);
    if (res && res.ok) return res;
    return (await kept(name)) || net;        // nothing kept: whatever the network says
  })());
});

// The switch. 'save' downloads the newest game and arcade page, and answers
// whether both are safely stored. 'remove' deletes everything, but only after
// reaching the internet: deleted in mid-air, the game could not be opened again.
self.addEventListener('message', e => {
  const port = e.ports[0], {ask, game} = e.data || {};
  if (!port) return;
  if (ask === 'save' && GAMES.includes(game)) e.waitUntil((async () => {
    await caches.open(CACHE);
    const got = await Promise.all([game, ...EXTRAS].map(n => fetchAndKeep(n).then(r => r.ok, () => false)));
    const ok = got[0] && got[1] && !!(await kept(game)) && !!(await kept(HOME));
    if (!ok && !(await kept(game))) await caches.delete(CACHE);
    port.postMessage(ok ? 'saved' : 'failed');
  })().catch(() => port.postMessage('failed')));
  if (ask === 'remove') e.waitUntil((async () => {
    const online = await Promise.race([
      fetch(urlOf(HOME), {cache: 'no-store', credentials: 'omit'}).then(r => r.ok && !r.redirected, () => false),
      new Promise(r => setTimeout(r, 8000, false))]);
    if (online) await caches.delete(CACHE);
    port.postMessage(online ? 'removed' : 'offline');
  })().catch(() => port.postMessage('offline')));
});
