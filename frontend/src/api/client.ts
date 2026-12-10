const API_BASE_URL = '/api/v1';
const MAX_CACHE_ENTRIES = 150;

export class ApiError extends Error {
  public statusCode: number;
  public code: string;
  public details?: any;
  public isAborted?: boolean;

  constructor(
    message: string,
    statusCode: number,
    code = 'API_ERROR',
    details?: any,
    isAborted = false
  ) {
    super(message);
    this.name = 'ApiError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
    this.isAborted = isAborted;
  }
}

export interface ApiGetOptions {
  ttlMs?: number;
  force?: boolean;
  signal?: AbortSignal;
}

export interface ApiMutationOptions {
  signal?: AbortSignal;
  headers?: HeadersInit;
}

interface CacheEntry<T = unknown> {
  data: T;
  expiresAt: number;
}

const responseCache = new Map<string, CacheEntry>();
const inFlightGets = new Map<string, Promise<unknown>>();
const unauthorizedListeners = new Set<() => void>();

export function isAbortError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const anyErr = err as { name?: string; isAborted?: boolean };
  return anyErr.name === 'AbortError' || anyErr.isAborted === true;
}

export function subscribeUnauthorized(listener: () => void): () => void {
  unauthorizedListeners.add(listener);
  return () => {
    unauthorizedListeners.delete(listener);
  };
}

export function clearApiCache(): void {
  responseCache.clear();
  inFlightGets.clear();
}

export function invalidateApiCache(prefixes: string | string[]): void {
  const list = Array.isArray(prefixes) ? prefixes : [prefixes];
  for (const key of responseCache.keys()) {
    const colonIdx = key.indexOf(':');
    const url = colonIdx >= 0 ? key.slice(colonIdx + 1) : key;
    if (list.some((prefix) => url.startsWith(prefix))) {
      responseCache.delete(key);
    }
  }
}

function getDefaultTtlMs(endpoint: string): number {
  const path = endpoint.split('?')[0];

  // Static / slow-changing setup & catalog lookups (60s)
  if (
    path === '/station/profile' ||
    path === '/fuels' ||
    path === '/dispensers' ||
    path === '/shifts' ||
    path === '/shifts/denominations' ||
    path === '/suppliers'
  ) {
    return 60_000;
  }

  // Medium-freshness operational lookups (30s)
  if (
    path.startsWith('/tanks') ||
    path.startsWith('/users') ||
    path === '/discrepancies/thresholds' ||
    path === '/credit/customers' ||
    path.startsWith('/fuels/prices/history')
  ) {
    return 30_000;
  }

  // Shared header/sidebar stats & config (15s; auto-invalidated on writes)
  if (
    path === '/dashboard/stats' ||
    path === '/discrepancies/stats' ||
    path === '/owner-summary/config' ||
    path === '/shifts/handover/logs'
  ) {
    return 15_000;
  }

  // Tabbed listings & reports (10s short navigation cache; auto-invalidated on writes)
  if (
    path.startsWith('/shifts/sessions') ||
    path.startsWith('/expenses') ||
    path.startsWith('/purchases') ||
    path.startsWith('/stock/') ||
    path.startsWith('/attendance') ||
    path.startsWith('/discrepancies') ||
    path.startsWith('/reports/') ||
    path === '/owner-summary'
  ) {
    return 10_000;
  }

  // Live forecourt worker console & cash drawer stay ultra-fresh (dedup only)
  return 0;
}

const INVALIDATION_RULES: Array<{ match: string; targets: string[]; notifyStats?: boolean }> = [
  {
    match: '/fuels',
    targets: ['/fuels', '/dashboard/stats', '/reports', '/owner-summary', '/shifts/worker-context'],
    notifyStats: true
  },
  {
    match: '/tanks',
    targets: ['/tanks', '/stock', '/dashboard/stats', '/owner-summary', '/discrepancies', '/reports'],
    notifyStats: true
  },
  {
    match: '/stock',
    targets: ['/stock', '/tanks', '/dashboard/stats', '/owner-summary', '/discrepancies', '/reports'],
    notifyStats: true
  },
  {
    match: '/dispensers',
    targets: ['/dispensers', '/dashboard/stats', '/shifts/worker-context', '/reports'],
    notifyStats: true
  },
  {
    match: '/shifts',
    targets: ['/shifts', '/dashboard/stats', '/owner-summary', '/discrepancies', '/attendance', '/stock', '/reports'],
    notifyStats: true
  },
  {
    match: '/credit',
    targets: ['/credit', '/owner-summary', '/reports', '/shifts']
  },
  {
    match: '/expenses',
    targets: ['/expenses', '/owner-summary', '/reports', '/shifts']
  },
  {
    match: '/purchases',
    targets: ['/purchases', '/stock', '/tanks', '/suppliers', '/dashboard/stats', '/owner-summary', '/discrepancies', '/reports'],
    notifyStats: true
  },
  {
    match: '/suppliers',
    targets: ['/suppliers', '/purchases', '/reports']
  },
  {
    match: '/users',
    targets: ['/users', '/dashboard/stats', '/shifts', '/attendance', '/reports'],
    notifyStats: true
  },
  {
    match: '/attendance',
    targets: ['/attendance', '/owner-summary', '/reports', '/shifts/worker-context']
  },
  {
    match: '/discrepancies',
    targets: ['/discrepancies', '/owner-summary'],
    notifyStats: true
  },
  {
    match: '/owner-summary',
    targets: ['/owner-summary']
  },
  {
    match: '/station',
    targets: ['/station', '/dashboard/stats', '/owner-summary'],
    notifyStats: true
  }
];

function handleMutationInvalidation(endpoint: string): void {
  const path = endpoint.split('?')[0];
  let shouldNotifyStats = false;
  for (const rule of INVALIDATION_RULES) {
    if (path.startsWith(rule.match)) {
      invalidateApiCache(rule.targets);
      if (rule.notifyStats) shouldNotifyStats = true;
    }
  }
  if (shouldNotifyStats && typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('ppms:stats-updated'));
  }
}

function getCacheKey(endpoint: string): string {
  const token = typeof localStorage !== 'undefined' ? localStorage.getItem('ppms_token') : null;
  const userTag = token ? token.slice(-16) : 'anon';
  return `${userTag}:${endpoint}`;
}

function setBoundedCache(key: string, data: unknown, ttlMs: number): void {
  if (ttlMs <= 0) return;
  if (responseCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = responseCache.keys().next().value;
    if (oldestKey) responseCache.delete(oldestKey);
  }
  responseCache.set(key, {
    data,
    expiresAt: Date.now() + ttlMs
  });
}

function withAbortSignal<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return promise;
  if (signal.aborted) {
    return Promise.reject(new ApiError('Request aborted', 0, 'ABORTED', undefined, true));
  }
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => {
      reject(new ApiError('Request aborted', 0, 'ABORTED', undefined, true));
    };
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(
      (val) => {
        signal.removeEventListener('abort', onAbort);
        resolve(val);
      },
      (err) => {
        signal.removeEventListener('abort', onAbort);
        reject(err);
      }
    );
  });
}

async function rawRequest<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const token = typeof localStorage !== 'undefined' ? localStorage.getItem('ppms_token') : null;

  const headers: HeadersInit = {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...options.headers
  };

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${endpoint}`, {
      ...options,
      headers
    });
  } catch (err: any) {
    if (err?.name === 'AbortError') {
      throw new ApiError('Request aborted', 0, 'ABORTED', undefined, true);
    }
    throw err;
  }

  const json = await response.json().catch(() => ({}));

  if (!response.ok) {
    if (response.status === 401 && endpoint !== '/auth/login') {
      unauthorizedListeners.forEach((cb) => cb());
    }
    const error = json.error || {};
    throw new ApiError(
      error.message || json.message || 'An error occurred while communicating with the server.',
      response.status,
      error.code || 'HTTP_ERROR',
      error.details
    );
  }

  return json.data;
}

async function cachedGet<T>(endpoint: string, options: ApiGetOptions = {}): Promise<T> {
  const { ttlMs, force = false, signal } = options;
  const effectiveTtl = ttlMs !== undefined ? ttlMs : getDefaultTtlMs(endpoint);
  const cacheKey = getCacheKey(endpoint);

  if (!force && effectiveTtl > 0) {
    const cached = responseCache.get(cacheKey);
    if (cached && Date.now() < cached.expiresAt) {
      return withAbortSignal(Promise.resolve(cached.data as T), signal);
    }
    responseCache.delete(cacheKey);
  }

  if (!force) {
    const existing = inFlightGets.get(cacheKey);
    if (existing) {
      return withAbortSignal(existing as Promise<T>, signal);
    }
  }

  const promise = rawRequest<T>(endpoint, { method: 'GET' })
    .then((data) => {
      if (effectiveTtl > 0) {
        setBoundedCache(cacheKey, data, effectiveTtl);
      }
      return data;
    })
    .finally(() => {
      if (inFlightGets.get(cacheKey) === promise) {
        inFlightGets.delete(cacheKey);
      }
    });

  inFlightGets.set(cacheKey, promise);
  return withAbortSignal(promise, signal);
}

async function mutate<T>(
  method: 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  endpoint: string,
  body?: unknown,
  options: ApiMutationOptions = {}
): Promise<T> {
  const data = await rawRequest<T>(endpoint, {
    method,
    body: body !== undefined ? JSON.stringify(body) : undefined,
    signal: options.signal,
    headers: options.headers
  });
  handleMutationInvalidation(endpoint);
  return data;
}

async function downloadFile(endpoint: string, fallbackFilename: string): Promise<void> {
  const token = typeof localStorage !== 'undefined' ? localStorage.getItem('ppms_token') : null;
  const response = await fetch(`${API_BASE_URL}${endpoint}`, {
    method: 'GET',
    headers: token ? { Authorization: `Bearer ${token}` } : {}
  });

  if (!response.ok) {
    const json = await response.json().catch(() => ({}));
    const error = json.error || {};
    throw new ApiError(
      error.message || json.message || 'Failed to download file.',
      response.status,
      error.code || 'DOWNLOAD_ERROR'
    );
  }

  const disposition = response.headers.get('Content-Disposition') || '';
  const match = disposition.match(/filename="?([^"]+)"?/i);
  const filename = match?.[1] || fallbackFilename;

  const blob = await response.blob();
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}

export const api = {
  get: <T>(url: string, options?: ApiGetOptions) => cachedGet<T>(url, options),
  post: <T>(url: string, body?: unknown, options?: ApiMutationOptions) =>
    mutate<T>('POST', url, body, options),
  put: <T>(url: string, body?: unknown, options?: ApiMutationOptions) =>
    mutate<T>('PUT', url, body, options),
  patch: <T>(url: string, body?: unknown, options?: ApiMutationOptions) =>
    mutate<T>('PATCH', url, body, options),
  delete: <T>(url: string, options?: ApiMutationOptions) =>
    mutate<T>('DELETE', url, undefined, options),
  prefetch: <T>(url: string, options?: ApiGetOptions) => {
    void cachedGet<T>(url, options).catch(() => {});
  },
  download: (url: string, fallbackFilename: string) => downloadFile(url, fallbackFilename)
};
