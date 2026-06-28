/** BN254 scalar field order. All field elements (scope, root, nullifier, secrets) must be < this. */
export const SNARK_SCALAR_FIELD =
  21888242871839275222246405745257275088548364400416034343698204186575808495617n;

/** Depth of the Poseidon2 membership Merkle tree (matches the on-chain circuit). */
export const TREE_HEIGHT = 32;
