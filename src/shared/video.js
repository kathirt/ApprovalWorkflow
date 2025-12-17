function parseVideoRef(video) {
  // Accept:
  // - { containerName, blobName }
  // - "container/blob"
  // - "container:blob"
  if (!video) return null;

  if (typeof video === 'object' && video.containerName && video.blobName) {
    return { containerName: String(video.containerName), blobName: String(video.blobName) };
  }

  const text = String(video);
  const colonIdx = text.indexOf(':');
  if (colonIdx > 0) {
    return { containerName: text.slice(0, colonIdx), blobName: text.slice(colonIdx + 1) };
  }

  const slashIdx = text.indexOf('/');
  if (slashIdx > 0) {
    return { containerName: text.slice(0, slashIdx), blobName: text.slice(slashIdx + 1) };
  }

  return null;
}

module.exports = { parseVideoRef };
