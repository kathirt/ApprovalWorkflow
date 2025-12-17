const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');

const { createRequest, getRequest, updateRequest } = require('../src/shared/requestStore');

test('request store create/get/update', async () => {
  // Ensure a clean store for this test run.
  const dataDir = path.join(process.cwd(), '.data');
  await fs.rm(dataDir, { recursive: true, force: true });

  await createRequest({ id: '1', userEmail: 'u@x.com', video: { containerName: 'c', blobName: 'b' }, status: 'PENDING', createdAt: 'now' });
  const loaded = await getRequest('1');
  assert.equal(loaded.userEmail, 'u@x.com');

  const updated = await updateRequest('1', { status: 'APPROVED' });
  assert.equal(updated.status, 'APPROVED');
});
