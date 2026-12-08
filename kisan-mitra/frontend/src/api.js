let authenticated = false;
let onUnauthorized = () => {};
let refreshPromise = null;
const OFFLINE_CACHE_PREFIX = "km_offline_cache:";
const OFFLINE_PRIVATE_PATHS = new Set(["/profile", "/loans", "/checklist", "/applications"]);
const OFFLINE_PUBLIC_PATHS = new Set(["/schemes"]);
let privateOfflineCacheUsed = false;

try {
  localStorage.removeItem("token");
} catch (error) {
  // Storage may be unavailable in restricted browser contexts.
}

export const getToken = () => authenticated;
export const setToken = value => { authenticated = Boolean(value); };
export const setUnauthorizedHandler = handler => { onUnauthorized = handler; };

const request = (path, method, body) => fetch("/api" + path, {
  method,
  credentials: "include",
  headers: { "Content-Type": "application/json" },
  body: body === undefined ? undefined : JSON.stringify(body)
});

function privateOfflineCacheEnabled() {
  try { return localStorage.getItem("offlinePrivateCache") === "true"; }
  catch (error) { return false; }
}

function offlineCacheKey(path) {
  return OFFLINE_CACHE_PREFIX + path;
}

export function getOfflineCachedData(path) {
  const isPublic = OFFLINE_PUBLIC_PATHS.has(path);
  if (!isPublic && (!OFFLINE_PRIVATE_PATHS.has(path) || !privateOfflineCacheEnabled())) return undefined;
  try {
    const stored = localStorage.getItem(offlineCacheKey(path));
    return stored ? JSON.parse(stored).data : undefined;
  } catch (error) {
    return undefined;
  }
}

export function hasOfflineProfileCache() {
  return getOfflineCachedData("/profile") !== undefined;
}

export function consumePrivateOfflineCacheUse() {
  const used = privateOfflineCacheUsed;
  privateOfflineCacheUsed = false;
  return used;
}

export function clearOfflinePrivateCache() {
  privateOfflineCacheUsed = false;
  try {
    for (const path of OFFLINE_PRIVATE_PATHS) {
      localStorage.removeItem(offlineCacheKey(path));
    }
  } catch (error) {
    // Offline storage may be unavailable in restricted browser contexts.
  }
}

function cacheResponse(path, data) {
  const isPublic = OFFLINE_PUBLIC_PATHS.has(path);
  if (!isPublic && (!OFFLINE_PRIVATE_PATHS.has(path) || !privateOfflineCacheEnabled())) return;
  const cacheable = path === "/profile" && data && typeof data === "object"
    ? { ...data, bank: "" }
    : data;
  try {
    localStorage.setItem(offlineCacheKey(path), JSON.stringify({ savedAt: Date.now(), data: cacheable }));
  } catch (error) {
    // The online request remains successful when local storage is full or unavailable.
  }
}

function refreshSession() {
  if (!refreshPromise) {
    refreshPromise = request("/auth/refresh", "POST")
      .then(async response => {
        if (response.ok) return true;
        if (response.status === 401 || response.status === 403) return false;
        let data = {};
        try { data = await response.json(); } catch (error) { /* The endpoint may return an empty response. */ }
        const failure = new Error(data.error || "Session refresh failed");
        failure.status = response.status;
        throw failure;
      })
      .finally(() => { refreshPromise = null; });
  }
  return refreshPromise;
}

export async function api(path, method = "GET", body) {
  const cachePath = path.split("?")[0];
  let response;
  try {
    response = await request(path, method, body);
  } catch (error) {
    if (method === "GET") {
      const cached = getOfflineCachedData(cachePath);
      if (cached !== undefined) {
        if (OFFLINE_PRIVATE_PATHS.has(cachePath)) privateOfflineCacheUsed = true;
        return cached;
      }
    }
    throw error;
  }

  if (response.ok && method === "GET") {
    try { cacheResponse(cachePath, await response.clone().json()); }
    catch (error) { /* Non-JSON responses are not offline-cacheable. */ }
  } else if (method === "GET" && response.status >= 500) {
    const cached = getOfflineCachedData(cachePath);
    if (cached !== undefined) {
      if (OFFLINE_PRIVATE_PATHS.has(cachePath)) privateOfflineCacheUsed = true;
      return cached;
    }
  }
  let unauthorizedHandled = false;

  if (response.status === 401 && authenticated && path !== "/auth/refresh" && path !== "/auth/logout") {
    const refreshed = await refreshSession();
    if (refreshed) {
      response = await request(path, method, body);
    } else {
      authenticated = false;
      onUnauthorized();
      unauthorizedHandled = true;
    }
  }

  let data = {};
  try { data = await response.json(); } catch (error) { /* The endpoint may return an empty response. */ }

  if (!response.ok) {
    if (response.status === 401 && !unauthorizedHandled) {
      authenticated = false;
      onUnauthorized();
    }
    const error = new Error(data.error || "Something went wrong");
    error.status = response.status;
    throw error;
  }
  return data;
}
