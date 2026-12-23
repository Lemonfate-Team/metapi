import { open } from 'node:fs/promises';
import { join } from 'node:path';
import { loadDetector, type Detector } from 'lmfpd-sdk';
import { config } from '../../config.js';
import type {
  FingerprintCatalogueRefreshResult,
  FingerprintCatalogueStatus,
  FingerprintModel as ReferenceModel,
} from '../../../shared/fingerprint.js';

export type Reference = { detector: Detector; models: ReferenceModel[]; version: string };
const DAY = 86_400;
const LOAD_ERROR_MESSAGE = '暂时无法加载 Dubias 参考库，请检查网络或本地缓存';
const REFRESH_ERROR_MESSAGE = '刷新 Dubias 参考库失败，请检查网络或本地缓存';

let loading: Promise<Reference> | undefined;
let refreshing: Promise<FingerprintCatalogueRefreshResult> | undefined;
let lastGood: Reference | undefined;
let lastLoadedAt: string | null = null;
let lastRefreshRequestedAt: string | null = null;
let lastError: string | null = null;
let isRefreshing = false;

function cachePath() {
  return join(config.dataDir, 'dubias', 'data.bin');
}

// SDK 0.4 has no catalogue accessor. Read only the length-prefixed bundle header
// of its atomic cache. Never combine models from one build with scores from another.
async function readCatalogueHeader(path: string): Promise<{ version: string; models: ReferenceModel[] }> {
  const file = await open(path, 'r');
  try {
    const header = Buffer.alloc(4);
    const headerRead = await file.read(header, 0, 4, 0);
    if (headerRead.bytesRead !== 4) throw new Error('Incomplete bank header');
    const length = header.readUInt32LE(0);
    if (!length || length > 4 * 1024 * 1024) throw new Error('Invalid bank header');
    const json = Buffer.alloc(length);
    if ((await file.read(json, 0, length, 4)).bytesRead !== length) throw new Error('Incomplete bank');
    const bank = JSON.parse(json.toString('utf8'));
    if (bank.schema !== 'lmfpd-data-v1' || typeof bank.built_at !== 'string' || !bank.built_at.trim()) {
      throw new Error('Invalid bank metadata');
    }
    if (!Array.isArray(bank.models)) throw new Error('Invalid model catalogue');
    const models: ReferenceModel[] = bank.models.map((row: { id: string; display_name?: string }) => ({
      id: row.id,
      displayName: row.display_name?.trim() || row.id,
    }));
    if (!models.length || !models.every(({ id }) => typeof id === 'string' && id.trim().length > 0)) {
      throw new Error('Invalid model catalogue');
    }
    return {
      version: bank.built_at,
      models: models.sort((a, b) => a.id.localeCompare(b.id)),
    };
  } finally {
    await file.close();
  }
}

async function readCatalogue(path: string, detector: Detector) {
  const parsed = await readCatalogueHeader(path);
  if (!detector.builtAt || parsed.version !== detector.builtAt) {
    throw new Error('Reference build changed');
  }
  return parsed.models;
}

async function readDiskCatalogueHeader(path: string): Promise<{ version: string; modelCount: number } | null> {
  try {
    const parsed = await readCatalogueHeader(path);
    return { version: parsed.version, modelCount: parsed.models.length };
  } catch {
    return null;
  }
}

async function loadReference(ttl: number): Promise<Reference> {
  const path = cachePath();
  // loadDetector serves a valid offline cache immediately and checks stale data
  // in the background. Observe a replacement on the next round, even within a day.
  const detector = await loadDetector({ cache: path, ttl });
  const models = await readCatalogue(path, detector);
  return { detector, models, version: detector.builtAt };
}

export function getReference(): Promise<Reference> {
  loading ??= loadReference(DAY)
    .then((ref) => {
      lastGood = ref;
      lastLoadedAt = new Date().toISOString();
      lastError = null;
      return ref;
    })
    .catch((error) => {
      lastError = LOAD_ERROR_MESSAGE;
      throw error;
    })
    .finally(() => {
      loading = undefined;
    });
  return loading;
}

export async function getFingerprintCatalogue() {
  const { version, models } = await getReference();
  return { version, models };
}

export async function getFingerprintCatalogueStatus(): Promise<FingerprintCatalogueStatus> {
  const disk = await readDiskCatalogueHeader(cachePath());
  const cached = Boolean(disk || lastGood);
  const version = disk?.version ?? lastGood?.version ?? null;
  const modelCount = disk?.modelCount ?? lastGood?.models.length ?? 0;
  const status = isRefreshing
    ? 'refreshing'
    : lastError
      ? 'error'
      : version
        ? 'ready'
        : 'unloaded';
  return {
    status,
    version,
    modelCount,
    cached,
    lastLoadedAt,
    lastRefreshRequestedAt,
    lastError,
  };
}

export function refreshFingerprintCatalogue(): Promise<FingerprintCatalogueRefreshResult> {
  if (!refreshing) {
    refreshing = (async (): Promise<FingerprintCatalogueRefreshResult> => {
      const path = cachePath();
      const diskBefore = await readDiskCatalogueHeader(path);
      const previousVersion = lastGood?.version ?? diskBefore?.version ?? null;
      const hadCache = Boolean(diskBefore);
      isRefreshing = true;
      lastRefreshRequestedAt = new Date().toISOString();
      try {
        const ref = await loadReference(0);
        lastGood = ref;
        lastLoadedAt = new Date().toISOString();
        lastError = null;
        isRefreshing = false;

        const updated = !hadCache || (previousVersion !== null && ref.version !== previousVersion);
        const outcome: FingerprintCatalogueRefreshResult['outcome'] = updated
          ? 'loaded'
          : 'refresh_requested_cached';
        const message = updated
          ? (previousVersion ? 'Dubias 参考库已更新到新版本' : 'Dubias 参考库已加载最新数据')
          : '已请求刷新 Dubias 参考库；SDK 已先返回现有缓存并在后台检查更新，请稍后重新查看版本状态';

        return {
          outcome,
          message,
          previousVersion,
          status: await getFingerprintCatalogueStatus(),
          catalogue: { version: ref.version, models: ref.models },
        };
      } catch {
        lastError = REFRESH_ERROR_MESSAGE;
        isRefreshing = false;
        const diskAfter = await readDiskCatalogueHeader(path);
        const hasFallback = Boolean(lastGood || diskAfter);
        const message = hasFallback
          ? `${REFRESH_ERROR_MESSAGE}；当前仍可继续使用已有本地缓存`
          : REFRESH_ERROR_MESSAGE;
        return {
          outcome: 'failed',
          message,
          previousVersion,
          status: await getFingerprintCatalogueStatus(),
          catalogue: lastGood ? { version: lastGood.version, models: lastGood.models } : null,
        };
      }
    })().finally(() => {
      refreshing = undefined;
    });
  }
  return refreshing;
}

export function __resetReferenceStateForTests() {
  loading = undefined;
  refreshing = undefined;
  lastGood = undefined;
  lastLoadedAt = null;
  lastRefreshRequestedAt = null;
  lastError = null;
  isRefreshing = false;
}
