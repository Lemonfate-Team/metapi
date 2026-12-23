import { readdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const currentDir = dirname(fileURLToPath(import.meta.url));
const routePath = resolve(currentDir, '../../routes/api/fingerprint.ts');

describe('fingerprint architecture boundaries', () => {
  it('keeps the route layer thin and delegating to services', () => {
    const source = readFileSync(routePath, 'utf8');
    expect(source).not.toMatch(/from\s+['"][^'"]*db\/index/);
    expect(source).not.toMatch(/from\s+['"]lmfpd-sdk['"]/);
    expect(source).not.toMatch(/from\s+['"][^'"]*notifyService/);
    expect(source).not.toMatch(/from\s+['"][^'"]*services\/fingerprint\/decision/);
    expect(source).not.toMatch(/sendNotification|notifyMismatch/);
  });

  it('never imports or invokes external notification channels in fingerprint services', () => {
    const files = readdirSync(currentDir)
      .filter(name => name.endsWith('.ts') && !name.endsWith('.test.ts'));
    for (const file of files) {
      const source = readFileSync(resolve(currentDir, file), 'utf8');
      expect(source, file).not.toMatch(/notifyService/);
      expect(source, file).not.toMatch(/\bsendNotification\b/);
      expect(source, file).not.toMatch(/\bnotifyMismatch\b/);
    }
  });
});
