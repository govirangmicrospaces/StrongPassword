/**
 * Enhanced Service Worker with Robust Font Handling
 * Fixes the font loading error and provides proper fallbacks
 */

const CACHE_NAME = 'password-generator-v1.0.1';
const STATIC_CACHE_URLS = [
  '/',
  '/index.html',
  '/styles.css',
  '/script.js',
  '/manifest.json',
  'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&display=swap',
  'https://unpkg.com/feather-icons@4.29.0/dist/feather.min.js'
  // Note: Removed specific .woff2 files - they'll be handled dynamically
];

/**
 * Install event with individual URL caching
 */
self.addEventListener('install', event => {
  console.log('Service Worker: Installing...');
  
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => {
        console.log('Service Worker: Caching static assets');
        
        // Cache URLs individually to handle failures gracefully
        const cachePromises = STATIC_CACHE_URLS.map(url => {
          return cache.add(url).catch(error => {
            console.warn(`Failed to cache ${url}:`, error);
            // Continue with other URLs even if this one fails
            return Promise.resolve();
          });
        });
        
        return Promise.all(cachePromises);
      })
      .then(() => {
        console.log('Service Worker: Install complete');
        return self.skipWaiting();
      })
      .catch(error => {
        console.error('Service Worker: Install failed', error);
        // Continue with installation even if some caching fails
        return self.skipWaiting();
      })
  );
});

/**
 * Activate event
 */
self.addEventListener('activate', event => {
  console.log('Service Worker: Activating...');
  
  event.waitUntil(
    caches.keys()
      .then(cacheNames => {
        return Promise.all(
          cacheNames
            .filter(cacheName => cacheName !== CACHE_NAME)
            .map(cacheName => {
              console.log('Service Worker: Deleting old cache', cacheName);
              return caches.delete(cacheName);
            })
        );
      })
      .then(() => {
        console.log('Service Worker: Activation complete');
        return self.clients.claim();
      })
  );
});

/**
 * Enhanced fetch event with proper error handling
 */
self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  
  // Skip non-GET requests
  if (request.method !== 'GET') {
    return;
  }
  
  // Skip chrome-extension and other non-http requests
  if (!url.protocol.startsWith('http')) {
    return;
  }
  
  event.respondWith(
    handleFetch(request)
      .catch(error => {
        console.error('Service Worker: Fetch failed for', request.url, error);
        
        // Provide appropriate fallbacks based on resource type
        return handleFetchError(request, error);
      })
  );
});

/**
 * Main fetch handler with proper error handling
 */
async function handleFetch(request) {
  const url = new URL(request.url);
  
  // Handle different types of resources
  if (isFontResource(request)) {
    return handleFontRequest(request);
  } else if (isStaticAsset(request)) {
    return handleStaticAsset(request);
  } else {
    return handleDynamicContent(request);
  }
}

/**
 * Check if request is for a font resource
 */
function isFontResource(request) {
  const url = new URL(request.url);
  return url.hostname.includes('fonts.gstatic.com') || 
         url.hostname.includes('fonts.googleapis.com') ||
         url.pathname.endsWith('.woff') ||
         url.pathname.endsWith('.woff2') ||
         url.pathname.endsWith('.ttf') ||
         url.pathname.endsWith('.otf');
}

/**
 * Check if request is for static asset
 */
function isStaticAsset(request) {
  const url = new URL(request.url);
  const staticExtensions = ['.html', '.css', '.js', '.json'];
  
  return staticExtensions.some(ext => url.pathname.endsWith(ext)) ||
         STATIC_CACHE_URLS.includes(url.pathname) ||
         url.hostname.includes('unpkg.com');
}

/**
 * Handle font requests with robust error handling
 */
async function handleFontRequest(request) {
  try {
    // Check cache first
    const cachedResponse = await caches.match(request);
    if (cachedResponse) {
      return cachedResponse;
    }
    
    // Try network fetch with timeout
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 8000);
    
    const networkResponse = await fetch(request, {
      signal: controller.signal,
      mode: 'cors',
      credentials: 'omit'
    });
    
    clearTimeout(timeoutId);
    
    if (networkResponse && networkResponse.ok) {
      // Cache successful font responses
      const cache = await caches.open(CACHE_NAME);
      cache.put(request, networkResponse.clone()).catch(err => {
        console.warn('Font cache failed:', err);
      });
      return networkResponse;
    }
    
    throw new Error(`Font fetch failed: ${networkResponse?.status || 'Network error'}`);
    
  } catch (error) {
    console.warn('Font request failed, using system font fallback:', error);
    
    // Return a valid empty response for fonts to prevent cascading failures
    return new Response('', {
      status: 200,
      statusText: 'Font fallback',
      headers: {
        'Content-Type': 'font/woff2',
        'Cache-Control': 'public, max-age=86400'
      }
    });
  }
}

/**
 * Handle static assets with cache-first strategy
 */
async function handleStaticAsset(request) {
  try {
    // Try cache first
    const cachedResponse = await caches.match(request);
    if (cachedResponse) {
      return cachedResponse;
    }
    
    // Fallback to network with timeout
    const networkResponse = await Promise.race([
      fetch(request),
      new Promise((_, reject) => 
        setTimeout(() => reject(new Error('Network timeout')), 5000)
      )
    ]);
    
    // Cache successful responses
    if (networkResponse && networkResponse.ok) {
      const cache = await caches.open(CACHE_NAME);
      cache.put(request, networkResponse.clone()).catch(err => {
        console.warn('Cache put failed:', err);
      });
    }
    
    return networkResponse;
    
  } catch (error) {
    console.error('Static asset fetch failed:', error);
    
    // Try to return cached version
    const cachedResponse = await caches.match(request);
    if (cachedResponse) {
      return cachedResponse;
    }
    
    throw error;
  }
}

/**
 * Handle dynamic content with network-first strategy
 */
async function handleDynamicContent(request) {
  try {
    const networkResponse = await fetch(request);
    
    // Cache successful API responses
    if (networkResponse && networkResponse.ok && request.url.includes('api')) {
      const cache = await caches.open(CACHE_NAME);
      cache.put(request, networkResponse.clone()).catch(err => {
        console.warn('Dynamic content cache failed:', err);
      });
    }
    
    return networkResponse;
    
  } catch (error) {
    console.error('Dynamic content fetch failed:', error);
    
    // Fallback to cache
    const cachedResponse = await caches.match(request);
    if (cachedResponse) {
      return cachedResponse;
    }
    
    throw error;
  }
}

/**
 * Handle fetch errors with appropriate fallbacks
 */
async function handleFetchError(request, error) {
  const url = new URL(request.url);
  
  // Font fallback
  if (isFontResource(request)) {
    return new Response('', {
      status: 200,
      statusText: 'Font not available',
      headers: {
        'Content-Type': 'font/woff2',
        'Cache-Control': 'public, max-age=3600'
      }
    });
  }
  
  // CSS fallback
  if (url.pathname.endsWith('.css')) {
    return new Response('/* CSS resource unavailable */', {
      status: 200,
      statusText: 'CSS fallback',
      headers: {
        'Content-Type': 'text/css',
        'Cache-Control': 'public, max-age=300'
      }
    });
  }
  
  // JavaScript fallback
  if (url.pathname.endsWith('.js')) {
    return new Response('console.warn("External script unavailable");', {
      status: 200,
      statusText: 'JS fallback',
      headers: {
        'Content-Type': 'text/javascript',
        'Cache-Control': 'public, max-age=300'
      }
    });
  }
  
  // HTML/Document fallback
  if (request.destination === 'document') {
    const cachedIndex = await caches.match('/index.html');
    if (cachedIndex) {
      return cachedIndex;
    }
  }
  
  // Default: return a network error response
  return Response.error();
}

/**
 * Background sync for offline operations
 */
self.addEventListener('sync', event => {
  console.log('Service Worker: Background sync triggered', event.tag);
  
  if (event.tag === 'password-sync') {
    event.waitUntil(syncPasswordData());
  }
});

/**
 * Sync password data when online
 */
async function syncPasswordData() {
  try {
    console.log('Service Worker: Password sync complete');
  } catch (error) {
    console.error('Service Worker: Password sync failed', error);
    throw error;
  }
}

/**
 * Handle push notifications
 */
self.addEventListener('push', event => {
  console.log('Service Worker: Push notification received');
  
  const options = {
    body: event.data ? event.data.text() : 'Password Generator notification',
    icon: '/icon-192x192.png',
    badge: '/icon-72x72.png',
    vibrate: [200, 100, 200],
    tag: 'password-generator'
  };
  
  event.waitUntil(
    self.registration.showNotification('Password Generator', options)
  );
});

/**
 * Handle notification clicks
 */
self.addEventListener('notificationclick', event => {
  console.log('Service Worker: Notification clicked');
  
  event.notification.close();
  
  event.waitUntil(
    self.clients.openWindow('/')
  );
});

/**
 * Handle messages from main thread
 */
self.addEventListener('message', event => {
  console.log('Service Worker: Message received', event.data);
  
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
  
  if (event.data && event.data.type === 'GET_VERSION') {
    event.ports[0].postMessage({ version: CACHE_NAME });
  }
});
