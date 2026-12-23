import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  fetchLatest: vi.fn(),
  loadConfig: vi.fn(),
  localStatus: vi.fn(),
  loadRuntime: vi.fn(),
  patchRuntime: vi.fn(),
  tasks: vi.fn(),
  resolveReminder: vi.fn(),
}));

vi.mock('./updateCenterVersionService.js', () => ({
  fetchLatestGitHubRelease: (...args: unknown[]) => mocks.fetchLatest(...args),
  findChecksumsAsset: () => null,
  findServerReleaseAsset: () => null,
  getCurrentRuntimeVersion: () => '1.4.0',
}));
vi.mock('./updateCenterConfigService.js', () => ({
  loadUpdateCenterConfig: () => mocks.loadConfig(),
}));
vi.mock('./updateCenterLocalUpdateService.js', () => ({
  getUpdateCenterLocalStatus: () => mocks.localStatus(),
}));
vi.mock('./updateCenterRuntimeStateService.js', () => ({
  loadUpdateCenterRuntimeState: () => mocks.loadRuntime(),
  patchUpdateCenterRuntimeState: (patch: unknown) => mocks.patchRuntime(patch),
}));
vi.mock('./backgroundTaskService.js', () => ({
  listBackgroundTasks: () => mocks.tasks(),
}));
vi.mock('./updateCenterReminderService.js', () => ({
  resolveUpdateReminderCandidate: (...args: unknown[]) => mocks.resolveReminder(...args),
}));
vi.mock('./localTimeService.js', () => ({
  formatUtcSqlDateTime: () => '2026-12-23 09:00:00',
}));
vi.mock('./updateCenterReleaseSignature.js', () => ({
  RELEASE_CHECKSUM_SIGNATURE_ASSET: 'checksums.txt.sigstore.json',
}));
vi.mock('../config.js', () => ({
  config: { updateCenterRuntimeDir: '/tmp/runtime' },
}));

import { getUpdateCenterStatus } from './updateCenterStatusService.js';

function candidate(repository: string, version: string) {
  return {
    source: 'github-release' as const,
    channel: 'stable' as const,
    prerelease: false,
    rawVersion: `v${version}`,
    normalizedVersion: version,
    url: `https://github.com/${repository}/releases/tag/v${version}`,
    tagName: `v${version}`,
    digest: null,
    displayVersion: version,
    publishedAt: null,
    assets: [],
  };
}

const staleRelease = candidate('cita-777/metapi', '1.4.0');
const brandRelease = candidate('Lemonfate-Team/metapi', '1.5.0');

const runtimeState = {
  schemaVersion: 1,
  updateState: 'healthy' as const,
  currentVersion: '1.4.0',
  previousVersion: null,
  installedVersions: ['1.4.0'],
  restartPending: false,
  taskId: null,
  lastError: null,
  updatedAt: null,
  lastCheckedAt: '2026-12-17 09:40:05',
  lastCheckError: null,
  lastResolvedSource: null,
  lastResolvedDisplayVersion: null,
  lastResolvedCandidateKey: null,
  lastNotifiedCandidateKey: null,
  lastNotifiedAt: null,
  statusSnapshot: {
    channel: 'stable' as const,
    githubRelease: staleRelease,
    installedVersions: ['1.4.0'],
    capability: { supported: true, mode: 'local-bundle' as const, reason: null },
  },
};

const localStatus = {
  capability: {
    supported: true,
    mode: 'local-bundle' as const,
    reason: null,
    runtimeDir: '/tmp/runtime',
    architecture: 'amd64' as const,
    platform: process.platform,
    nodeMajor: Number.parseInt(process.versions.node.split('.')[0] || '0', 10),
    persistent: true,
    writable: true,
    currentVersion: '1.4.0',
  },
  state: runtimeState,
  pending: null,
  installedVersions: [],
};

describe('Lemonfate read-only update detection', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.loadConfig.mockResolvedValue({ enabled: false, channel: 'stable', autoCheck: false });
    mocks.localStatus.mockResolvedValue(localStatus);
    mocks.loadRuntime.mockResolvedValue(runtimeState);
    mocks.patchRuntime.mockImplementation(async (patch: Record<string, unknown>) => ({
      ...runtimeState,
      ...patch,
    }));
    mocks.tasks.mockReturnValue([]);
    mocks.resolveReminder.mockReturnValue(null);
    mocks.fetchLatest.mockResolvedValue(brandRelease);
  });

  it('checks the brand repository even though install is disabled', async () => {
    const status = await getUpdateCenterStatus();

    expect(mocks.fetchLatest).toHaveBeenCalledWith('stable');
    expect(status.latestRelease).toMatchObject({
      rawVersion: 'v1.5.0',
      url: 'https://github.com/Lemonfate-Team/metapi/releases/tag/v1.5.0',
    });
    expect(status.config.enabled).toBe(false);
    expect(status.canUpdate).toBe(false);
    expect(status.canRollback).toBe(false);
  });

  it('does not fall back to the stale upstream cache when detection fails', async () => {
    mocks.fetchLatest.mockRejectedValue(new Error('github unavailable'));

    const status = await getUpdateCenterStatus();

    expect(status.latestRelease).toBeNull();
    expect(status.lastError).toContain('github unavailable');
  });
});
