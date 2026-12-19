import crypto from 'node:crypto';
import type express from 'express';

interface RealtimeClient {
  id: string;
  workspaceId: string;
  userId: string;
  res: express.Response;
  heartbeat: NodeJS.Timeout;
}

const MAX_CLIENTS_PER_WORKSPACE = 200;
const HEARTBEAT_INTERVAL_MS = 25_000;

const workspaceRooms = new Map<string, Set<RealtimeClient>>();
const workspaceRevisions = new Map<string, number>();

function safeWrite(client: RealtimeClient, chunk: string): boolean {
  try {
    if (client.res.writableEnded || client.res.destroyed) {
      return false;
    }
    client.res.write(chunk);
    return true;
  } catch {
    return false;
  }
}

function removeClient(client: RealtimeClient): void {
  clearInterval(client.heartbeat);
  const room = workspaceRooms.get(client.workspaceId);
  if (room) {
    room.delete(client);
    if (room.size === 0) {
      workspaceRooms.delete(client.workspaceId);
    }
  }
}

export function getWorkspaceRevision(workspaceId: string): number {
  return workspaceRevisions.get(workspaceId) ?? 0;
}

/**
 * Registers an authenticated SSE client inside a workspace-isolated room.
 * Only minimal invalidation signals are emitted (never raw entity payloads),
 * so clients re-fetch through RBAC- and data_scope-enforced APIs.
 */
export function subscribeWorkspaceClient(
  workspaceId: string,
  userId: string,
  req: express.Request,
  res: express.Response,
): void {
  let room = workspaceRooms.get(workspaceId);
  if (!room) {
    room = new Set<RealtimeClient>();
    workspaceRooms.set(workspaceId, room);
  }

  // Evict oldest client if workspace hits concurrency ceiling
  if (room.size >= MAX_CLIENTS_PER_WORKSPACE) {
    const oldest = room.values().next().value as RealtimeClient | undefined;
    if (oldest) {
      removeClient(oldest);
      try {
        oldest.res.end();
      } catch {
        // ignore
      }
    }
  }

  res.status(200);
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  const client: RealtimeClient = {
    id: crypto.randomBytes(6).toString('hex'),
    workspaceId,
    userId,
    res,
    heartbeat: setInterval(() => {
      if (!safeWrite(client, ': ping\n\n')) {
        removeClient(client);
      }
    }, HEARTBEAT_INTERVAL_MS),
  };

  room.add(client);

  const initPayload = JSON.stringify({
    type: 'connected',
    revision: getWorkspaceRevision(workspaceId),
    ts: new Date().toISOString(),
  });
  safeWrite(client, `event: connected\ndata: ${initPayload}\n\n`);

  const onClose = () => {
    removeClient(client);
  };
  req.on('close', onClose);
  res.on('close', onClose);
  res.on('error', onClose);
}

/**
 * Emits a lightweight workspace invalidation signal to all connected users
 * in the same workspace room (Cloud and Desktop Office LAN).
 */
export function broadcastWorkspaceChange(
  workspaceId: string,
  details: {
    actorUserId?: string;
    resource?: string;
    method?: string;
  },
): void {
  const nextRevision = (workspaceRevisions.get(workspaceId) ?? 0) + 1;
  workspaceRevisions.set(workspaceId, nextRevision);

  const room = workspaceRooms.get(workspaceId);
  if (!room || room.size === 0) return;

  const payload = JSON.stringify({
    type: 'workspace.updated',
    revision: nextRevision,
    actorUserId: details.actorUserId ?? null,
    resource: details.resource ?? 'workspace',
    method: details.method ?? 'POST',
    ts: new Date().toISOString(),
  });
  const frame = `event: workspace.updated\ndata: ${payload}\n\n`;

  for (const client of Array.from(room)) {
    if (!safeWrite(client, frame)) {
      removeClient(client);
    }
  }
}
