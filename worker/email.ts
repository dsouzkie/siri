import type { Env } from './types';

interface EmailPayload {
  subject: string;
  body: string;
  html?: string;
}

export async function sendOwnerEmail(env: Env, payload: EmailPayload): Promise<boolean> {
  const webhookUrl = env.APPS_SCRIPT_WEBHOOK_URL;
  const secret = env.APPS_SCRIPT_SECRET;
  const to = env.OWNER_EMAIL;

  if (!webhookUrl || !secret || !to) return false;
  if (
    webhookUrl.includes('CHANGE_ME') ||
    secret === 'CHANGE_ME' ||
    to.includes('CHANGE_ME')
  ) {
    return false;
  }

  try {
    const res = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        secret,
        to,
        subject: payload.subject,
        body: payload.body,
        html: payload.html,
      }),
      redirect: 'follow',
    });
    return res.ok;
  } catch {
    return false;
  }
}
