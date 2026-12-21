import Fastify, { type FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getStatus: vi.fn(),
  getRuntimeVersion: vi.fn(() => '1.4.0'),
}));

vi.mock('../../services/updateCenterStatusService.js', () => ({
  getUpdateCenterStatus: (...args: unknown[]) => mocks.getStatus(...args),
}));

vi.mock('../../services/updateCenterVersionService.js', () => ({
  getCurrentRuntimeVersion: (...args: unknown[]) => mocks.getRuntimeVersion(...args),
}));

import { updateCenterRoutes } from './updateCenter.js';

describe('Lemonfate update center routes', () => {
  let app: FastifyInstance;

  beforeAll(async () => {
    app = Fastify();
    await app.register(updateCenterRoutes);
  });

  afterAll(async () => {
    await app.close();
  });

  it('keeps health output compatible with the upstream v1.4.0 contract', async () => {
    const response = await app.inject({ method: 'GET', url: '/healthz' });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ status: 'ok', ready: true, version: '1.4.0' });
  });

  it('keeps status available for diagnostics', async () => {
    mocks.getStatus.mockResolvedValue({ supported: true, currentVersion: '1.4.0' });
    const response = await app.inject({ method: 'GET', url: '/api/update-center/status' });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ supported: true, currentVersion: '1.4.0' });
  });

  it.each([
    ['POST', '/api/update-center/check'],
    ['PUT', '/api/update-center/config'],
    ['POST', '/api/update-center/deploy'],
    ['POST', '/api/update-center/rollback'],
  ] as const)('blocks %s %s in brand builds', async (method, url) => {
    const response = await app.inject({ method, url, payload: {} });
    expect(response.statusCode).toBe(409);
    expect(response.json()).toEqual({
      success: false,
      code: 'BRAND_BUILD_READ_ONLY',
      message: 'update center is read-only in the Lemonfate brand build',
    });
  });
});
