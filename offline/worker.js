const { cacheName, urls, samples } = __OFFLINE_MANIFEST__;
// Library files and CDN samples can be reused across releases, so they keep
// their own caches across updates. The kill switch deletes them by prefix.
const libraryCache = 'music-theory-lab-offline-library';
const sampleCache = 'music-theory-lab-offline-samples';
const keptCaches = new Set([cacheName, libraryCache, sampleCache]);
const absolute = (url) => new URL(url, self.location.origin).href;
const precachedUrls = new Set(urls.map(absolute));
const sampleUrls = new Set(samples.map(absolute));

const download = (url) =>
  new Request(absolute(url), {
    cache: 'reload',
    mode: 'cors',
    credentials: 'same-origin',
  });

async function installSamples() {
  const cache = await caches.open(sampleCache);
  const cached = await Promise.all(
    samples.map((url) => cache.match(absolute(url))),
  );
  // A single unavailable CDN sample must not pin the app to an old build.
  const signal = AbortSignal.timeout?.(15000);
  await Promise.allSettled(
    samples
      .filter((_, index) => !cached[index])
      .map((url) => cache.addAll([new Request(download(url), { signal })])),
  );
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    Promise.all([
      caches.open(cacheName).then((cache) => cache.addAll(urls.map(download))),
      installSamples().catch(() => {}),
    ]).then(() => self.skipWaiting()),
  );
});

self.addEventListener('message', (event) => {
  if (
    event.data?.type === 'check-entry' &&
    !precachedUrls.has(event.data.url)
  ) {
    event.source?.postMessage('app-outdated');
  }
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      // An open tab can still import lazy chunks from the previous build.
      const previous = names
        .filter(
          (name) =>
            /^music-theory-lab-offline-[a-f0-9]{20}$/.test(name) &&
            name !== cacheName,
        )
        .pop();
      if (previous) keptCaches.add(previous);
      await Promise.all(
        names
          .filter(
            (name) =>
              name.startsWith('music-theory-lab-offline-') &&
              !keptCaches.has(name),
          )
          .map((name) => caches.delete(name)),
      );
      await self.clients.claim();
    })(),
  );
});

async function libraryFile(request) {
  const cache = await caches.open(libraryCache);
  const cached = await cache.match(request.url);
  if (request.method === 'HEAD') {
    return cached
      ? new Response(null, { status: 200, headers: cached.headers })
      : fetch(request);
  }
  if (new URL(request.url).pathname.endsWith('.json')) {
    try {
      const fresh = await downloadLibraryFile(
        new Request(request, { cache: 'no-cache' }),
        cache,
      );
      if (
        !cached ||
        (fresh.ok && !fresh.headers.get('content-type')?.includes('text/html'))
      )
        return fresh;
    } catch (error) {
      if (!cached) throw error;
    }
    return cached;
  }
  const response = cached || (await downloadLibraryFile(request, cache));
  const range = request.headers.get('range');
  return range && response.status === 200
    ? rangeResponse(response, range)
    : response;
}

async function downloadLibraryFile(request, cache) {
  const headers = new Headers(request.headers);
  headers.delete('range');
  headers.delete('if-range');
  const fullRequest = new Request(request, { headers });
  const response = await fetch(fullRequest);
  if (
    response.status === 200 &&
    !response.redirected &&
    !response.headers.get('content-type')?.includes('text/html')
  ) {
    try {
      await cache.put(request.url, response.clone());
    } catch {
      // Storage pressure must not prevent online playback.
    }
  }
  return response;
}

async function rangeResponse(response, range) {
  // A Blob from Cache Storage is read from disk only for the slice it sends.
  const body = await response.blob();
  const size = body.size;
  const match = /^bytes=(\d*)-(\d*)$/.exec(range);
  const start = match?.[1]
    ? Number(match[1])
    : Math.max(0, size - Number(match?.[2]));
  const end =
    match?.[1] && match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
  const headers = new Headers(response.headers);
  headers.set('accept-ranges', 'bytes');
  if (!match || (!match[1] && !match[2]) || start > end || start >= size) {
    headers.set('content-range', `bytes */${size}`);
    headers.delete('content-length');
    return new Response(null, { status: 416, headers });
  }
  headers.set('content-range', `bytes ${start}-${end}/${size}`);
  headers.set('content-length', String(end - start + 1));
  return new Response(body.slice(start, end + 1), { status: 206, headers });
}

async function navigate(request) {
  try {
    const response = await fetch(request, {
      cache: 'no-cache',
      signal: AbortSignal.timeout?.(8000),
    });
    if (response.ok) return response;
    return (await cachedPage()) || response;
  } catch (error) {
    const page = await cachedPage();
    if (!page) throw error;
    return page;
  }
}

async function cachedPage() {
  const cache = await caches.open(cacheName);
  return cache.match('/index.html', { ignoreVary: true });
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (/^\/(api|intake)(\/|$)/i.test(url.pathname)) return;
  if (
    ['GET', 'HEAD'].includes(request.method) &&
    url.origin === self.location.origin &&
    url.pathname.startsWith('/library/')
  ) {
    event.respondWith(libraryFile(request));
    return;
  }
  if (request.method !== 'GET') return;
  const navigation =
    request.mode === 'navigate' && url.origin === self.location.origin;
  if (navigation) {
    event.respondWith(navigate(request));
    return;
  }
  const sample = sampleUrls.has(url.href);
  if (sample || precachedUrls.has(url.href)) {
    event.respondWith(
      caches.open(sample ? sampleCache : cacheName).then(async (cache) => {
        const cached = await cache.match(request, { ignoreVary: true });
        if (cached) return cached;
        const response = await fetch(request);
        if (sample && response.ok) {
          await cache.put(request, response.clone()).catch(() => {});
        }
        return response;
      }),
    );
  } else if (
    url.origin === self.location.origin &&
    url.pathname.startsWith('/assets/')
  ) {
    event.respondWith(
      caches
        .match(request, { ignoreVary: true })
        .then((cached) => cached || fetch(request)),
    );
  }
});
