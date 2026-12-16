import http from 'node:http';
import { httpServerHandler } from 'cloudflare:node';
import { app, ensureSeeded } from './app.js';

const port = 8080;

// Start the Node HTTP server once per isolate.
await new Promise((resolve, reject) => {
  const server = http.createServer(app);
  server.listen(port, '127.0.0.1', () => resolve());
  server.on('error', reject);
});

const nodeHandler = httpServerHandler({ port });

async function ensureEnv(env) {
  for (const [k, v] of Object.entries(env || {})) {
    if (typeof v === 'string') process.env[k] ??= v;
  }
  if (!globalThis.__kaffiikaSeeded) {
    globalThis.__kaffiikaSeeded = ensureSeeded().catch((e) => {
      console.error('Seed failed', e);
      globalThis.__kaffiikaSeeded = null;
      throw e;
    });
  }
  return globalThis.__kaffiikaSeeded;
}

export default {
  async fetch(request, env, ctx) {
    await ensureEnv(env);
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/api')) {
      if (env.ASSETS) return env.ASSETS.fetch(request);
      return new Response('Not found', { status: 404 });
    }
    if (typeof nodeHandler?.fetch === 'function') return nodeHandler.fetch(request, env, ctx);
    if (typeof nodeHandler === 'function') return nodeHandler(request, env, ctx);
    return new Response('Worker handler misconfigured', { status: 500 });
  },
};
