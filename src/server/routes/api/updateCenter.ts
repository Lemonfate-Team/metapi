import type { FastifyInstance, FastifyReply } from 'fastify';

import { getUpdateCenterStatus } from '../../services/updateCenterStatusService.js';
import { getCurrentRuntimeVersion } from '../../services/updateCenterVersionService.js';

function brandReadOnly(_request: unknown, reply: FastifyReply) {
  return reply.code(409).send({
    success: false,
    code: 'BRAND_BUILD_READ_ONLY',
    message: 'update center is read-only in the Lemonfate brand build',
  });
}

export async function updateCenterRoutes(app: FastifyInstance): Promise<void> {
  // Probe the version this process actually started with. Runtime pointers can
  // switch before the replacement process is ready.
  const runningVersion = getCurrentRuntimeVersion();
  app.get('/healthz', async () => ({
    status: 'ok',
    ready: true,
    version: runningVersion,
  }));

  // Retain only diagnostics. The brand image is advanced by its own immutable
  // GitHub Actions release rather than by an in-process official updater.
  app.get('/api/update-center/status', async () => await getUpdateCenterStatus());
  app.post('/api/update-center/check', brandReadOnly);
  app.put('/api/update-center/config', brandReadOnly);
  app.post('/api/update-center/deploy', brandReadOnly);
  app.post('/api/update-center/rollback', brandReadOnly);
}
