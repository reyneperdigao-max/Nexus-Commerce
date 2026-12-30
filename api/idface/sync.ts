import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  HttpError,
  syncIdfaceForUser,
  verifyFirebaseBearerToken,
} from './_idfaceService.js';

async function readJsonBody(req: IncomingMessage & { body?: any }): Promise<Record<string, unknown>> {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
    return req.body as Record<string, unknown>;
  }
  if (typeof req.body === 'string') {
    if (!req.body.trim()) return {};
    try {
      return JSON.parse(req.body);
    } catch {
      throw new HttpError(400, 'Payload JSON inválido.');
    }
  }
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    throw new HttpError(400, 'Payload JSON inválido.');
  }
}

function sendJson(res: ServerResponse, status: number, payload: unknown) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

export default async function handler(
  req: IncomingMessage & { body?: any; headers: Record<string, string | string[] | undefined> },
  res: ServerResponse
) {
  if (req.method !== 'POST' && req.method !== 'GET') {
    sendJson(res, 405, { ok: false, error: 'Método não permitido.' });
    return;
  }

  try {
    const authHeader = req.headers.authorization || req.headers.Authorization;
    const decoded = await verifyFirebaseBearerToken(authHeader);
    const body = req.method === 'POST' ? await readJsonBody(req) : {};
    const result = await syncIdfaceForUser(decoded.uid, body as any);
    sendJson(res, 200, result);
  } catch (err) {
    if (err instanceof HttpError) {
      sendJson(res, err.statusCode, {
        ok: false,
        statusCode: err.statusCode,
        error: err.message,
        ...(err.details ? { details: err.details } : {}),
      });
      return;
    }
    console.error('Erro em /api/idface/sync:', err);
    sendJson(res, 500, {
      ok: false,
      statusCode: 500,
      error: 'Erro interno ao sincronizar IDface.',
    });
  }
}
