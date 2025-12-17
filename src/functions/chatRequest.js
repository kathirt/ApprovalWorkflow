const { app } = require('@azure/functions');

const { newId } = require('../shared/id');
const { getEnv, getIntEnv, requireEnv } = require('../shared/env');
const { createRequest } = require('../shared/requestStore');
const { parseVideoRef } = require('../shared/video');
const { signApprovalToken } = require('../shared/token');
const { sendEmail } = require('../shared/email');

function getPublicBaseUrl(req) {
  const configured = getEnv('PUBLIC_BASE_URL', '');
  if (configured) return configured.replace(/\/+$/, '');

  const host = req.headers?.get('x-forwarded-host') || req.headers?.get('host');
  const proto = req.headers?.get('x-forwarded-proto') || 'http';
  if (host) return `${proto}://${host}`;

  return 'http://localhost:7071';
}

app.http('chatRequest', {
  methods: ['POST'],
  authLevel: 'anonymous',
  route: 'chat/request',
  handler: async (req, context) => {
    const body = await req.json().catch(() => null);
    const userEmail = body?.userEmail ? String(body.userEmail) : '';
    const video = parseVideoRef(body?.video);

    if (!userEmail || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(userEmail)) {
      return { status: 400, jsonBody: { error: 'userEmail is required' } };
    }
    if (!video) {
      return {
        status: 400,
        jsonBody: { error: 'video is required (use "container/blob" or {containerName, blobName})' }
      };
    }

    const requestId = newId();
    const now = new Date().toISOString();

    const requestRecord = {
      id: requestId,
      userEmail,
      video,
      status: 'PENDING',
      createdAt: now,
      decidedAt: null,
      decision: null,
      sasUrl: null,
      sasExpiresOn: null
    };

    await createRequest(requestRecord);

    const adminEmail = requireEnv('ADMIN_EMAIL');
    const signingKey = requireEnv('APPROVAL_SIGNING_KEY');
    const tokenTtlMinutes = getIntEnv('APPROVAL_TOKEN_TTL_MINUTES', 24 * 60);
    const exp = Date.now() + tokenTtlMinutes * 60 * 1000;

    const baseUrl = getPublicBaseUrl(req);

    const approveToken = signApprovalToken(signingKey, {
      requestId,
      decision: 'approve',
      exp
    });
    const denyToken = signApprovalToken(signingKey, {
      requestId,
      decision: 'deny',
      exp
    });

    const approveUrl = `${baseUrl}/api/chat/decide?requestId=${encodeURIComponent(requestId)}&decision=approve&token=${encodeURIComponent(approveToken)}`;
    const denyUrl = `${baseUrl}/api/chat/decide?requestId=${encodeURIComponent(requestId)}&decision=deny&token=${encodeURIComponent(denyToken)}`;

    await sendEmail({
      to: adminEmail,
      subject: `Video access approval: ${video.containerName}/${video.blobName}`,
      text:
        `User: ${userEmail}\n` +
        `Video: ${video.containerName}/${video.blobName}\n` +
        `RequestId: ${requestId}\n\n` +
        `Approve: ${approveUrl}\n` +
        `Deny: ${denyUrl}\n`
    });

    context.log(`Created request ${requestId} for ${userEmail}`);

    return {
      status: 202,
      jsonBody: {
        requestId,
        status: 'PENDING',
        adminApprovalLinks: getEnv('INCLUDE_APPROVAL_LINKS_IN_RESPONSE', 'true') === 'true'
          ? { approveUrl, denyUrl }
          : undefined
      }
    };
  }
});
