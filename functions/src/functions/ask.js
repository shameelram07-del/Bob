// Azure Function: POST /api/ask
import { app } from '@azure/functions';
import Anthropic from '@anthropic-ai/sdk';
import { handleAsk } from '../ask-core.js';

let claude; // reused between requests

app.http('ask', {
  methods: ['POST', 'OPTIONS'],
  authLevel: 'anonymous', // protected by VISION_PASSCODE + allowed origins instead
  handler: async (request, context) => {
    claude ??= new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY, maxRetries: 1, timeout: 30_000 });
    let body = null;
    if (request.method === 'POST') {
      try { body = await request.json(); } catch { body = null; }
    }
    const res = await handleAsk({
      method: request.method,
      origin: request.headers.get('origin'),
      passcode: request.headers.get('x-vision-passcode'),
      body,
      env: process.env,
      claude,
      log: { error: (m) => context.error(m) },
    });
    return res.body === null
      ? { status: res.status, headers: res.headers }
      : { status: res.status, headers: res.headers, jsonBody: res.body };
  },
});
