const crypto = require('crypto');

function base64urlEncode(buffer) {
  return Buffer.from(buffer)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function base64urlDecode(str) {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  return Buffer.from(padded + '='.repeat(padLen), 'base64');
}

function hmacSha256(key, message) {
  return crypto.createHmac('sha256', key).update(message).digest();
}

function signApprovalToken(signingKey, payload) {
  const json = JSON.stringify(payload);
  const body = base64urlEncode(Buffer.from(json, 'utf8'));
  const sig = base64urlEncode(hmacSha256(signingKey, body));
  return `${body}.${sig}`;
}

function verifyApprovalToken(signingKey, token) {
  const parts = token.split('.');
  if (parts.length !== 2) return { ok: false, reason: 'bad_format' };

  const [body, sig] = parts;
  const expected = base64urlEncode(hmacSha256(signingKey, body));

  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { ok: false, reason: 'bad_signature' };
  }

  let payload;
  try {
    payload = JSON.parse(base64urlDecode(body).toString('utf8'));
  } catch {
    return { ok: false, reason: 'bad_payload' };
  }

  if (typeof payload?.exp !== 'number' || Date.now() > payload.exp) {
    return { ok: false, reason: 'expired' };
  }

  return { ok: true, payload };
}

module.exports = { signApprovalToken, verifyApprovalToken };
