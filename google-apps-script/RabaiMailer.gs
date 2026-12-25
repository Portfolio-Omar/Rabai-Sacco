/**
 * Rabai SACCO Gmail delivery bridge.
 * In Apps Script > Project Settings > Script Properties, add:
 * MAILER_SHARED_SECRET = the same value configured as RABAI_MAILER_SECRET in Supabase.
 * Deploy as a Web App, execute as your Google account, access: Anyone.
 */
function doPost(e) {
  try {
    var payload = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    var expected = PropertiesService.getScriptProperties().getProperty('MAILER_SHARED_SECRET');
    if (!expected || !payload.token || !constantTimeEquals_(String(payload.token), String(expected))) {
      return json_({ success: false, error: 'Unauthorized mail request.' });
    }
    var to = String(payload.to || '').trim();
    var subject = String(payload.subject || '').trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to) || !subject) {
      return json_({ success: false, error: 'A valid recipient and subject are required.' });
    }
    GmailApp.sendEmail(to, subject, String(payload.textBody || 'Please view this message in an HTML-capable email client.'), {
      htmlBody: String(payload.htmlBody || ''),
      name: 'Rabai SACCO'
    });
    return json_({ success: true });
  } catch (err) {
    return json_({ success: false, error: String(err && err.message || err) });
  }
}
function constantTimeEquals_(a, b) {
  if (a.length !== b.length) return false;
  var diff = 0;
  for (var i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
function json_(value) {
  return ContentService.createTextOutput(JSON.stringify(value)).setMimeType(ContentService.MimeType.JSON);
}
