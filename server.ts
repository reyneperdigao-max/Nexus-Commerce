import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import {
  HttpError,
  criarCadastroIdface,
  criarContratoIdface,
  getIdfaceConfigStatus,
  processIdfaceWebhookEvent,
  saveRuntimeIdfaceConfig,
  syncIdfaceForUser,
  verifyFirebaseBearerToken,
  verifyIdfaceWebhookSignature,
} from './api/idface/_idfaceService.ts';

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

function sendApiError(res: Response, err: unknown) {
  if (err instanceof HttpError) {
    res.status(err.statusCode).json({
      ok: false,
      statusCode: err.statusCode,
      error: err.message,
      ...(err.details ? { details: err.details } : {}),
    });
    return;
  }
  console.error('Erro interno na API IDface:', err);
  res.status(500).json({ ok: false, statusCode: 500, error: 'Erro interno no servidor ao processar requisição.' });
}

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);
  app.set('trust proxy', 1);

  // Webhook route MUST receive the exact raw body before JSON parsing for HMAC-SHA256 verification
  app.post(
    '/api/idface/webhook',
    express.raw({ type: '*/*', limit: '2mb' }),
    (req: Request, res: Response) => {
      try {
        const rawBody = Buffer.isBuffer(req.body)
          ? req.body.toString('utf8')
          : typeof req.body === 'string'
            ? req.body
            : JSON.stringify(req.body || {});

        const sigHeader = req.headers['idface-assinatura'];
        const isValid = verifyIdfaceWebhookSignature(sigHeader, rawBody);
        if (!isValid) {
          res.status(401).json({ ok: false, error: 'Assinatura IDface-Assinatura inválida.' });
          return;
        }

        let payload: any = {};
        try {
          payload = rawBody ? JSON.parse(rawBody) : {};
        } catch {
          res.status(400).json({ ok: false, error: 'Payload JSON inválido.' });
          return;
        }

        // Respond 200 OK immediately as required by IDface webhook spec
        res.status(200).json({ received: true });

        // Process event asynchronously (e.g. GET /cadastros/{id} on cadastro.concluido)
        void processIdfaceWebhookEvent(payload).catch((err) => {
          console.error('Erro assíncrono ao processar webhook IDface:', err);
        });
      } catch (err) {
        if (!res.headersSent) {
          sendApiError(res, err);
        }
      }
    }
  );

  app.use(express.json({ limit: '1mb' }));

  app.get('/api/idface/config', async (req: Request, res: Response) => {
    try {
      await verifyFirebaseBearerToken(req.headers.authorization);
      res.status(200).json({ ok: true, status: getIdfaceConfigStatus() });
    } catch (err) {
      sendApiError(res, err);
    }
  });

  app.post('/api/idface/config', async (req: Request, res: Response) => {
    try {
      const decoded = await verifyFirebaseBearerToken(req.headers.authorization);
      const status = saveRuntimeIdfaceConfig(decoded.uid, req.body || {});
      res.status(200).json({ ok: true, status });
    } catch (err) {
      sendApiError(res, err);
    }
  });

  app.post('/api/idface/criar-cadastro', async (req: Request, res: Response) => {
    try {
      const decoded = await verifyFirebaseBearerToken(req.headers.authorization);
      const result = await criarCadastroIdface(decoded.uid, req.body || {});
      res.status(200).json(result);
    } catch (err) {
      sendApiError(res, err);
    }
  });

  app.post('/api/idface/criar-contrato', async (req: Request, res: Response) => {
    try {
      const decoded = await verifyFirebaseBearerToken(req.headers.authorization);
      const result = await criarContratoIdface(decoded.uid, req.body || {});
      res.status(200).json(result);
    } catch (err) {
      sendApiError(res, err);
    }
  });

  app.post('/api/idface/sync', async (req: Request, res: Response) => {
    try {
      const decoded = await verifyFirebaseBearerToken(req.headers.authorization);
      const result = await syncIdfaceForUser(decoded.uid, req.body || {});
      res.status(200).json(result);
    } catch (err) {
      sendApiError(res, err);
    }
  });

  app.get('/api/idface/sync', async (req: Request, res: Response) => {
    try {
      const decoded = await verifyFirebaseBearerToken(req.headers.authorization);
      const result = await syncIdfaceForUser(decoded.uid, {});
      res.status(200).json(result);
    } catch (err) {
      sendApiError(res, err);
    }
  });

  if (!isProduction) {
    const hmrDisabled = process.env.DISABLE_HMR === 'true';
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: hmrDisabled ? false : undefined,
        hmr: hmrDisabled ? false : { server: httpServer },
        watch: hmrDisabled ? null : undefined,
      },
      plugins: hmrDisabled
        ? [
            {
              name: 'disable-vite-client-ws-when-hmr-off',
              enforce: 'post',
              transform(code, id) {
                const normalized = id.replace(/\\/g, '/');
                if (
                  normalized.endsWith('/vite/dist/client/client.mjs') &&
                  code.includes('const createWebSocketModuleRunnerTransport = (options) => {')
                ) {
                  return code.replace(
                    'const createWebSocketModuleRunnerTransport = (options) => {',
                    'const createWebSocketModuleRunnerTransport = (_options) => ({ async connect() {}, disconnect() {}, send() {} });\nconst _unusedCreateWebSocketModuleRunnerTransport = (options) => {'
                  );
                }
              },
            },
          ]
        : undefined,
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (req: Request, res: Response) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ ok: false, error: 'Endpoint não encontrado.' });
        return;
      }
      const indexPath = path.join(distDir, 'index.html');
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(404).send('Build not found.');
      }
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Nexus Commerce server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
