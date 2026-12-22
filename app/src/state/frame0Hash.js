// The shape of a recipe link's `f` (#2325). Apart from recipeFidelity.js, which computes the hash and needs the live
// resolver, so that the recipe codec can check a link without loading it.

const HASH_RE = /^[0-9a-f]{16}$/;

/** True for a well-formed frame-0 hash (16 lowercase hex chars). */
export const isFrame0Hash = (v) => typeof v === 'string' && HASH_RE.test(v);
