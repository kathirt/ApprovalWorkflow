const { app } = require('@azure/functions');

const { requireEnv, getIntEnv } = require('../shared/env');
const { verifyApprovalToken } = require('../shared/token');
const { getRequest, updateRequest } = require('../shared/requestStore');
const { createReadSasUrl } = require('../shared/sas');
const { sendEmail } = require('../shared/email');

app.http('decideRequest', {
  methods: ['GET'],
  authLevel: 'anonymous',
  route: 'chat/decide',
  handler: async (req, context) => {
    const url = new URL(req.url);
    const requestId = url.searchParams.get('requestId') || '';
    const decision = (url.searchParams.get('decision') || '').toLowerCase();
    const token = url.searchParams.get('token') || '';

    if (!requestId || (decision !== 'approve' && decision !== 'deny') || !token) {
      return { status: 400, jsonBody: { error: 'requestId, decision, token are required' } };
    }

    const signingKey = requireEnv('APPROVAL_SIGNING_KEY');
    const verified = verifyApprovalToken(signingKey, token);
    if (!verified.ok) {
      return { status: 401, jsonBody: { error: 'invalid token', reason: verified.reason } };
    }

    const payload = verified.payload;
    if (payload.requestId !== requestId || payload.decision !== decision) {
      return { status: 401, jsonBody: { error: 'token does not match request' } };
    }

    const existing = await getRequest(requestId);
    if (!existing) {
      return { status: 404, jsonBody: { error: 'request not found' } };
    }

    if (existing.status !== 'PENDING') {
      return {
        status: 409,
        jsonBody: { error: 'request already decided', status: existing.status }
      };
    }

    const decidedAt = new Date().toISOString();

    let sasUrl = null;
    let sasExpiresOn = null;

    if (decision === 'approve') {
      const ttlMinutes = getIntEnv('SAS_TTL_MINUTES', 30);
      const sas = await createReadSasUrl({
        containerName: existing.video.containerName,
        blobName: existing.video.blobName,
        ttlMinutes
      });
      if (sas.ok) {
        sasUrl = sas.url;
        sasExpiresOn = sas.expiresOn;
      } else {
        context.log(`SAS generation failed: ${sas.reason}`);
      }
    }

    const updated = await updateRequest(requestId, {
      status: decision === 'approve' ? 'APPROVED' : 'DENIED',
      decidedAt,
      decision,
      sasUrl,
      sasExpiresOn
    });

    // Notify requester (POC uses email; a real bot would send a proactive message).
    if (decision === 'approve') {
      const linkLine = sasUrl
        ? `Your video link (expires ${sasExpiresOn}):\n${sasUrl}`
        : 'Approved, but SAS URL could not be generated (check storage connection string).';

      await sendEmail({
        to: updated.userEmail,
        subject: `Approved: video access for ${updated.video.containerName}/${updated.video.blobName}`,
        text: linkLine
      });
    } else {
      await sendEmail({
        to: updated.userEmail,
        subject: `Denied: video access for ${updated.video.containerName}/${updated.video.blobName}`,
        text: 'Your request was denied by an administrator.'
      });
    }

    return {
      status: 200,
      jsonBody: {
        requestId,
        status: updated.status,
        sasUrl: updated.sasUrl,
        sasExpiresOn: updated.sasExpiresOn
      }
    };
  }
});
