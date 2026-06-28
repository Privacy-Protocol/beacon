/**
 * @privacy-protocol/beacon — client SDK for the Beacon ZK proof oracle.
 *
 * Generate membership proofs in the browser or Node and hand the `(proof, publicInputs)` straight
 * to your consumer contract via `VerifierHub.verify`. Proving runs locally; secrets never leave the
 * device.
 */
export { SNARK_SCALAR_FIELD, TREE_HEIGHT } from "./constants";
export { type Hex, toBig, toBytes32, toField, requireField } from "./field";
export { circuitId } from "./circuitId";
export { CATALOG, type CatalogEntry, type CircuitName } from "./catalog";

export { poseidon2, poseidon2Pair, computeLeaf } from "./poseidon";
export {
  buildMembershipTree,
  buildMembershipTreeFromLeaves,
  type MembershipTree,
  type LeafTree,
  type LeafWitness,
} from "./merkle";
export { createIdentity, computeNullifier, type Identity } from "./identity";

export {
  MEMBERSHIP_ID,
  proveMembershipFromWitness,
  proveMembershipFromSecrets,
  type MembershipProof,
} from "./membership";

export { DEPLOYMENTS, SEPOLIA, type BeaconDeployment } from "./deployments";
