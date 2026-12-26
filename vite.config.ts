import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import fs from 'node:fs';
import path from 'node:path';

function collectFiles(dir: string, baseDir: string, acc: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      collectFiles(full, baseDir, acc);
    } else {
      const rel = path.relative(baseDir, full).split(path.sep).join('/');
      if (rel !== 'sw.js' && !rel.endsWith('.map')) {
        acc.push(`./${rel}`);
      }
    }
  }
  return acc;
}

function flujoServiceWorkerPlugin(): Plugin {
  return {
    name: 'flujo-service-worker-generator',
    apply: 'build',
    writeBundle(options) {
      const outDir = options.dir ? path.resolve(options.dir) : path.resolve('dist');
      if (!fs.existsSync(outDir)) return;

      const precacheList = Array.from(
        new Set(['./', './index.html', ...collectFiles(outDir, outDir)])
      ).sort();
      const cacheName = `flujo-v${Date.now()}`;

      const swSource = `/* Generado automáticamente por Flujo build */
const CACHE_NAME = ${JSON.stringify(cacheName)};
const PRECACHE_URLS = ${JSON.stringify(precacheList, null, 2)};

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE_URLS))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put('./index.html', copy));
          return res;
        })
        .catch(() => caches.match('./index.html').then((cached) => cached || caches.match('./')))
    );
    return;
  }

  event.respondWith(
    caches.match(req).then((cached) => {
      if (cached) return cached;
      return fetch(req).then((res) => {
        if (res && res.ok && res.type === 'basic') {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
        }
        return res;
      });
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || './';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientsList) => {
      for (const client of clientsList) {
        if ('focus' in client) return client.focus();
      }
      if (self.clients.openWindow) return self.clients.openWindow(targetUrl);
      return undefined;
    })
  );
});

self.addEventListener('push', (event) => {
  let payload = { title: 'Flujo', body: 'Tienes un recordatorio pendiente.' };
  try {
    if (event.data) {
      const json = event.data.json();
      payload = {
        title: json.title || payload.title,
        body: json.body || payload.body,
      };
    }
  } catch {
    if (event.data) payload.body = event.data.text();
  }
  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: './icons/icon-192.png',
      badge: './icons/icon-192.png',
      data: { url: './' },
    })
  );
});

function readMetaFromIdb(db, key) {
  return new Promise((resolve) => {
    try {
      const tx = db.transaction('meta', 'readonly');
      const req = tx.objectStore('meta').get(key);
      req.onsuccess = () => resolve(req.result ? req.result.value : undefined);
      req.onerror = () => resolve(undefined);
    } catch {
      resolve(undefined);
    }
  });
}

function writeMetaToIdb(db, key, value) {
  return new Promise((resolve) => {
    try {
      const tx = db.transaction('meta', 'readwrite');
      tx.objectStore('meta').put({ key, value });
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

async function runBackgroundReminders() {
  const db = await new Promise((resolve, reject) => {
    const req = indexedDB.open('flujo_db', 1);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

  try {
    const scheduled = (await readMetaFromIdb(db, 'scheduledAlerts')) || [];
    const sentList = (await readMetaFromIdb(db, 'sentNotificationIds')) || [];
    const sentSet = new Set(Array.isArray(sentList) ? sentList : []);
    const now = Date.now();
    let changed = false;

    for (const alert of scheduled) {
      if (!alert || !alert.id || sentSet.has(alert.id)) continue;
      if (typeof alert.triggerAt === 'number' && alert.triggerAt <= now && alert.triggerAt >= now - 24 * 60 * 60 * 1000) {
        await self.registration.showNotification(alert.title || 'Flujo', {
          body: alert.body || '',
          tag: alert.id,
          icon: './icons/icon-192.png',
          badge: './icons/icon-192.png',
          data: { url: './' },
        });
        sentSet.add(alert.id);
        changed = true;
      }
    }

    if (changed) {
      await writeMetaToIdb(db, 'sentNotificationIds', Array.from(sentSet).slice(-120));
    }
  } finally {
    db.close();
  }
}

self.addEventListener('periodicsync', (event) => {
  if (event.tag === 'flujo-reminders') {
    event.waitUntil(runBackgroundReminders());
  }
});
`;
      fs.writeFileSync(path.join(outDir, 'sw.js'), swSource, 'utf8');
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss(), flujoServiceWorkerPlugin()],
});
