/**
 * @param {string} upstreamVersion
 * @param {string} contentDigest
 * @param {number} createdAt
 */
export function localMarketplaceVersion(
  upstreamVersion,
  contentDigest,
  createdAt,
) {
  // Codex activates the greatest cached version; payload hashes are not build order.
  return `${upstreamVersion}-local-dev.${createdAt}.h${contentDigest.slice(0, 12)}`;
}
