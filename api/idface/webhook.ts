import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  processIdfaceWebhookEvent,
  verifyIdfaceWebhookSignature,
} from './_idfaceService.js';

export const config = {
  api: {
    bodyParser: false,
  },
};

async function readRawBody(req: IncomingMessage & { body?: any }): Promise<string> {
  if (!req.readableEnded) {
    const chunks: Buffer[] = [];
    for await (const chunk of req) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    if (chunks.length > 0) {
      return Buffer.concat(chunks).toString('utf8');
    }
  }
  if (Buffer.isBuffer(req.body)) {
    return req.body.toString('utf8');
  }
  if (typeof req.body === 'string') {
    return req.body;
  }
  if (req.body && typeof req.body === 'object') {
    return JSON.stringify(req.body);
  }
  return '';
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
  if (req.method !== 'POST') {
    sendJson(res, 405, { ok: false, error: 'Método não permitido.' });
    return;
  }

  try {
    const rawBody = await readRawBody(req);
    const sigHeader = req.headers['idface-assinatura'] || req.headers['IDface-Assinatura'];

    if (!verifyIdfaceWebhookSignature(sigHeader, rawBody)) {
      sendJson(res, 401, { ok: false, error: 'Assinatura IDface-Assinatura inválida.' });
      return;
    }

    let payload: any = {};
    try {
      payload = rawBody ? JSON.parse(rawBody) : {};
    } catch {
      sendJson(res, 400, { ok: false, error: 'Payload JSON inválido.' });
      return;
    }

    sendJson(res, 200, { received: true });
    try {
      await processIdfaceWebhookEvent(payload);
    } catch (procErr) {
      console.error('Erro assíncrono em /api/idface/webhook:', procErr);
    }
  } catch (err) {
    if (!res.headersSent) {
      console.error('Erro em /api/idface/webhook:', err);
      sendJson(res, 500, { ok: false, error: 'Erro interno no webhook IDface.' });
    }
  }
}
