const { BlobServiceClient, StorageSharedKeyCredential, BlobSASPermissions, generateBlobSASQueryParameters } = require('@azure/storage-blob');
const { DefaultAzureCredential } = require('@azure/identity');
const { getEnv } = require('./env');

function parseConnectionString(connString) {
  // Very small parser for AccountName/AccountKey from a storage connection string.
  const parts = connString.split(';').filter(Boolean);
  const map = new Map(parts.map(p => {
    const idx = p.indexOf('=');
    return [p.slice(0, idx), p.slice(idx + 1)];
  }));
  return {
    accountName: map.get('AccountName'),
    accountKey: map.get('AccountKey')
  };
}

async function createReadSasUrl({ containerName, blobName, ttlMinutes }) {
  const connString = getEnv('BLOB_CONNECTION_STRING', '') || getEnv('AzureWebJobsStorage', '');
  const storageAccountName = getEnv('BLOB_STORAGE_ACCOUNT_NAME', '');
  
  // If we have a connection string with account key, use shared key SAS
  if (connString && connString.includes('AccountKey=')) {
    const blobServiceClient = BlobServiceClient.fromConnectionString(connString);
    const containerClient = blobServiceClient.getContainerClient(containerName);
    const blobClient = containerClient.getBlobClient(blobName);

    const { accountName, accountKey } = parseConnectionString(connString);
    if (!accountName || !accountKey) {
      return { ok: false, reason: 'missing_account_key' };
    }

    const credential = new StorageSharedKeyCredential(accountName, accountKey);
    const startsOn = new Date(Date.now() - 60 * 1000);
    const expiresOn = new Date(Date.now() + ttlMinutes * 60 * 1000);

    const sas = generateBlobSASQueryParameters(
      {
        containerName,
        blobName,
        permissions: BlobSASPermissions.parse('r'),
        startsOn,
        expiresOn
      },
      credential
    ).toString();

    return { ok: true, url: `${blobClient.url}?${sas}`, expiresOn: expiresOn.toISOString() };
  }
  
  // Use managed identity with User Delegation SAS
  if (storageAccountName) {
    const credential = new DefaultAzureCredential();
    const blobServiceClient = new BlobServiceClient(
      `https://${storageAccountName}.blob.core.windows.net`,
      credential
    );
    
    const containerClient = blobServiceClient.getContainerClient(containerName);
    const blobClient = containerClient.getBlobClient(blobName);
    
    const startsOn = new Date(Date.now() - 60 * 1000);
    const expiresOn = new Date(Date.now() + ttlMinutes * 60 * 1000);
    
    // Get user delegation key (valid for up to 7 days)
    const userDelegationKey = await blobServiceClient.getUserDelegationKey(startsOn, expiresOn);
    
    const sas = generateBlobSASQueryParameters(
      {
        containerName,
        blobName,
        permissions: BlobSASPermissions.parse('r'),
        startsOn,
        expiresOn
      },
      userDelegationKey,
      storageAccountName
    ).toString();

    return { ok: true, url: `${blobClient.url}?${sas}`, expiresOn: expiresOn.toISOString() };
  }
  
  return { ok: false, reason: 'missing_storage_configuration' };
}

module.exports = { createReadSasUrl };
