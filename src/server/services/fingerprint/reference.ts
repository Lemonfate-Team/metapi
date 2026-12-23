import { open } from 'node:fs/promises';
import { join } from 'node:path';
import { loadDetector, type Detector } from 'lmfpd-sdk';
import { config } from '../../config.js';
import type { FingerprintModel as ReferenceModel } from '../../../shared/fingerprint.js';

export type Reference = { detector: Detector; models: ReferenceModel[]; version: string };
const DAY = 86_400;
let loading: Promise<Reference> | undefined;

// SDK 0.4 has no catalogue accessor. Read only the length-prefixed bundle header
// of its atomic cache. Never combine models from one build with scores from another.
async function readCatalogue(path: string, detector: Detector) {
  const file = await open(path, 'r');
  try {
    const header = Buffer.alloc(4);
    await file.read(header);
    const length = header.readUInt32LE();
    if (!length || length > 4 * 1024 * 1024) throw new Error('Invalid bank header');
    const json = Buffer.alloc(length);
    if ((await file.read(json)).bytesRead !== length) throw new Error('Incomplete bank');
    const bank = JSON.parse(json.toString('utf8'));
    if (bank.schema !== 'lmfpd-data-v1' || !detector.builtAt || bank.built_at !== detector.builtAt) {
      throw new Error('Reference build changed');
    }
    const models: ReferenceModel[] = bank.models.map((row: { id: string; display_name?: string }) => ({
      id: row.id, displayName: row.display_name?.trim() || row.id,
    }));
    if (!models.length || !models.every(({ id }) => typeof id === 'string' && id.trim().length > 0)) {
      throw new Error('Invalid model catalogue');
    }
    return models.sort((a, b) => a.id.localeCompare(b.id));
  } finally {
    await file.close();
  }
}

async function loadReference(): Promise<Reference> {
  const path = join(config.dataDir, 'dubias', 'data.bin');
  // loadDetector serves a valid offline cache immediately and checks stale data
  // in the background. Observe a replacement on the next round, even within a day.
  const detector = await loadDetector({ cache: path, ttl: DAY });
  const models = await readCatalogue(path, detector);
  return { detector, models, version: detector.builtAt };
}

export function getReference(): Promise<Reference> {
  loading ??= loadReference().finally(() => { loading = undefined; });
  return loading;
}

export async function getFingerprintCatalogue() {
  const { version, models } = await getReference();
  return { version, models };
}
