/**
 * Public keys that may sign a Pro module artifact manifest, by key id ("kid").
 *
 * This registry ships in the FREE edition on purpose: the free core must be
 * able to verify a Pro artifact before installing it, without containing any
 * Pro code. Only PUBLIC keys belong here. The matching private key lives in
 * the license service's secret store (Cloudflare) and in the owner's offline
 * backup - never in this repository, never in a customer download.
 *
 * It is intentionally EMPTY until the owner runs the key ceremony described
 * in docs/PACKAGING.md. While it is empty, artifact installation fails
 * closed: no artifact can be verified, so none is installed. Local staging
 * tests inject a throw-away public key through the function parameter
 * instead of editing this file.
 *
 * Rotation: add the new kid, ship a free release containing both keys, then
 * start signing with the new key. Remove an old kid only after every
 * supported core version has been superseded.
 */
export const ARTIFACT_TRUSTED_KEYS: Record<string, string> = {};
