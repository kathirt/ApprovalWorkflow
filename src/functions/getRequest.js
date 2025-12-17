const { app } = require('@azure/functions');

const { getRequest } = require('../shared/requestStore');

app.http('getRequest', {
  methods: ['GET'],
  authLevel: 'anonymous',
  route: 'chat/requests/{requestId}',
  handler: async (req) => {
    const requestId = req.params.requestId;
    const existing = await getRequest(requestId);
    if (!existing) {
      return { status: 404, jsonBody: { error: 'request not found' } };
    }

    // Don’t leak sasUrl unless approved.
    const safe = {
      id: existing.id,
      userEmail: existing.userEmail,
      video: existing.video,
      status: existing.status,
      createdAt: existing.createdAt,
      decidedAt: existing.decidedAt,
      decision: existing.decision,
      sasUrl: existing.status === 'APPROVED' ? existing.sasUrl : null,
      sasExpiresOn: existing.status === 'APPROVED' ? existing.sasExpiresOn : null
    };

    return { status: 200, jsonBody: safe };
  }
});
