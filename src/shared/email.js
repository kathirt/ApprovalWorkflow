const { getEnv } = require('./env');

async function sendEmail({ to, subject, text, html }) {
  const mode = (getEnv('EMAIL_MODE', 'console') || 'console').toLowerCase();

  if (mode === 'console') {
    // POC default: log “emails” to the Functions logs.
    // The caller can also return the approval URLs in the HTTP response for easy demo.
    /* eslint-disable no-console */
    console.log('--- EMAIL (console mode) ---');
    console.log('To:', to);
    console.log('Subject:', subject);
    if (text) console.log('Text:\n' + text);
    if (html) console.log('HTML:\n' + html);
    console.log('---------------------------');
    return { mode };
  }

  if (mode === 'sendgrid') {
    const apiKey = getEnv('SENDGRID_API_KEY', '');
    const from = getEnv('SENDGRID_FROM', '');
    if (!apiKey || !from) {
      throw new Error('EMAIL_MODE=sendgrid requires SENDGRID_API_KEY and SENDGRID_FROM');
    }
    // Lazy import so console mode needs no extra dependencies.
    // eslint-disable-next-line global-require
    const sg = require('@sendgrid/mail');
    sg.setApiKey(apiKey);
    await sg.send({
      to,
      from,
      subject,
      text: text || undefined,
      html: html || undefined
    });
    return { mode };
  }

  throw new Error(`Unsupported EMAIL_MODE: ${mode}`);
}

module.exports = { sendEmail };
