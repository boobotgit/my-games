// Offline copies for BooBot Arcade.
//
// Internet first, saved copy second: a visit with a connection always gets the
// newest page and refreshes the copy, so nobody is stuck on an old version.
// Only the files named here are ever stored or answered for, and only from
// this site. Every other request goes to the browser untouched.
const CACHE = 'boobot-offline-v1';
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
async function fetchAndKeep(name){
  const res = await fetch(urlOf(name), {cache: 'no-cache', credentials: 'omit'});
  const type = res.headers.get('content-type') || '';
  const right = name.endsWith('.html') ? type.startsWith('text/html') : type.startsWith('image/');
  if (res.ok && !res.redirected && res.type === 'basic' && right)
    await (await caches.open(CACHE)).put(urlOf(name), res.clone()).catch(() => {});   // full disk: play on
  return res;
}
const kept = async name => (await caches.open(CACHE)).match(urlOf(name));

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

// A game asks to be kept; the answer is whether it, and the arcade page, will open offline.
self.addEventListener('message', e => {
  const port = e.ports[0];
  if (!GAMES.includes(e.data) || !port) return;
  e.waitUntil((async () => {
    const need = [e.data, ...EXTRAS];
    await Promise.all(need.map(async n => { if (!await kept(n)) await fetchAndKeep(n).catch(() => {}); }));
    port.postMessage(!!(await kept(e.data)) && !!(await kept(HOME)));
  })());
});
