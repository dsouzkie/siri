/**
 * Google Apps Script Web App for sending email notifications via Gmail.
 *
 * SETUP:
 * 1. Go to https://script.google.com and create a new project.
 * 2. Paste this entire file into Code.gs.
 * 3. In Project Settings -> Script Properties, add:
 *      - APPS_SCRIPT_SECRET : a long random string (same as in Cloudflare secrets)
 *      - OWNER_EMAIL        : your email address where notifications should go
 *    Optional (if you also want Apps Script to trigger the 5-min fallback cron):
 *      - SITE_CRON_URL      : https://your-site.workers.dev/api/cron
 *      - CRON_SECRET        : same CRON_SECRET as in Cloudflare secrets
 * 4. Click Deploy -> New deployment -> Web app:
 *      - Execute as: Me
 *      - Who has access: Anyone
 * 5. Copy the Web App URL into Cloudflare secret APPS_SCRIPT_WEBHOOK_URL.
 */

function doPost(e) {
  try {
    const props = PropertiesService.getScriptProperties();
    const expectedSecret = props.getProperty('APPS_SCRIPT_SECRET');
    const fallbackOwner = props.getProperty('OWNER_EMAIL');

    if (!expectedSecret) {
      return jsonResponse({ ok: false, error: 'Missing configuration' });
    }

    const payload = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    if (!payload.secret || payload.secret !== expectedSecret) {
      return jsonResponse({ ok: false, error: 'Unauthorized' });
    }

    const recipient = payload.to || fallbackOwner;
    if (!recipient || !payload.subject || !payload.body) {
      return jsonResponse({ ok: false, error: 'Invalid payload' });
    }

    MailApp.sendEmail({
      to: recipient,
      subject: String(payload.subject),
      body: String(payload.body),
      htmlBody: payload.html ? String(payload.html) : undefined,
      name: 'For Siri 💛',
    });

    return jsonResponse({ ok: true });
  } catch (err) {
    return jsonResponse({ ok: false, error: String(err) });
  }
}

/**
 * Optional fallback cron trigger (in addition to Cloudflare Cron Triggers).
 * In Apps Script -> Triggers -> Add Trigger -> runCloseStaleVisits -> Time-driven -> Every 5 minutes.
 */
function runCloseStaleVisits() {
  const props = PropertiesService.getScriptProperties();
  const url = props.getProperty('SITE_CRON_URL');
  const cronSecret = props.getProperty('CRON_SECRET');
  if (!url || !cronSecret) return;

  UrlFetchApp.fetch(url, {
    method: 'get',
    headers: {
      'x-cron-secret': cronSecret,
    },
    muteHttpExceptions: true,
  });
}

function jsonResponse(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON
  );
}
