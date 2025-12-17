const path = require('path');
const fs = require('fs/promises');
const { getEnv } = require('./env');

// In-memory fallback store (used in Azure where file system is read-only).
const memoryStore = { requests: {} };

const DATA_DIR = path.join(process.cwd(), '.data');
const STORE_FILE = path.join(DATA_DIR, 'requests.json');

function useFileStore() {
  return getEnv('STORE_MODE', 'auto') === 'file' ||
    (getEnv('STORE_MODE', 'auto') === 'auto' && !process.env.WEBSITE_SITE_NAME);
}

async function ensureStore() {
  if (!useFileStore()) return;
  try {
    await fs.mkdir(DATA_DIR, { recursive: true });
    await fs.access(STORE_FILE);
  } catch {
    await fs.writeFile(STORE_FILE, JSON.stringify({ requests: {} }, null, 2), 'utf8');
  }
}

async function readStore() {
  if (!useFileStore()) return memoryStore;
  await ensureStore();
  const raw = await fs.readFile(STORE_FILE, 'utf8');
  const parsed = JSON.parse(raw);
  return parsed?.requests ? parsed : { requests: {} };
}

async function writeStore(store) {
  if (!useFileStore()) {
    Object.assign(memoryStore, store);
    return;
  }
  await ensureStore();
  const tmp = STORE_FILE + '.tmp';
  await fs.writeFile(tmp, JSON.stringify(store, null, 2), 'utf8');
  await fs.rename(tmp, STORE_FILE);
}

async function createRequest(request) {
  const store = await readStore();
  store.requests[request.id] = request;
  await writeStore(store);
  return request;
}

async function getRequest(id) {
  const store = await readStore();
  return store.requests[id] || null;
}

async function updateRequest(id, patch) {
  const store = await readStore();
  const existing = store.requests[id];
  if (!existing) return null;
  const updated = { ...existing, ...patch };
  store.requests[id] = updated;
  await writeStore(store);
  return updated;
}

module.exports = { createRequest, getRequest, updateRequest };
