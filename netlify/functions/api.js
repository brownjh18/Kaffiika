import serverless from 'serverless-http';
import { app, ensureSeeded } from '../../server/app.js';

const serverlessHandler = serverless(app);

function normalizeEvent(event) {
  const headers = event.headers || {};
  const forwarded = headers['x-forwarded-for'] || headers['client-ip'] || '';
  const sourceIp = forwarded.split(',')[0].trim() || '127.0.0.1';

  let path = event.path || '/';
  const fnPrefix = '/.netlify/functions/api';

  if (path.startsWith(fnPrefix)) {
    path = path.slice(fnPrefix.length) || '/';
  }

  if (!path.startsWith('/api')) {
    path = path === '/' ? '/api' : `/api${path}`;
  }

  return {
    ...event,
    path,
    requestContext: event.requestContext || {
      identity: { sourceIp },
      requestId: event.requestId || 'netlify',
    },
  };
}

export const handler = async (event, context) => {
  await ensureSeeded();
  return serverlessHandler(normalizeEvent(event), context);
};
