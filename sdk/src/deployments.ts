import type { Hex } from "./field";
import { MEMBERSHIP_ID } from "./membership";

/** A deployed Beacon instance on one network. */
export type BeaconDeployment = {
  /** EIP-155 chain id. */
  chainId: number;
  /** The CircuitRegistry (catalog) address. */
  CircuitRegistry: Hex;
  /** The VerifierHub address — the entrypoint consumers call. */
  VerifierHub: Hex;
  /** The deployed `membership` UltraHonk verifier. */
  MembershipVerifier: Hex;
};

/**
 * Live Beacon deployments, keyed by network name. Pin the `circuitId` ({@link MEMBERSHIP_ID}) in
 * your contract and point it at the `VerifierHub` for your chain.
 */
export const DEPLOYMENTS = {
  "ethereum-sepolia": {
    chainId: 11155111,
    CircuitRegistry: "0x7d4aeE3Fd0c84545B84263C98233392b4180fDb5",
    VerifierHub: "0x61AC77da289D9f76B2F91C371bC6bba20cDCa807",
    MembershipVerifier: "0x6554ebdBc25e9023BC80006775958be57f8d8ea1",
  },
} as const satisfies Record<string, BeaconDeployment>;

/** Convenience accessor for the Sepolia testnet deployment. */
export const SEPOLIA = DEPLOYMENTS["ethereum-sepolia"];

/** The membership circuit id registered in every deployment above. */
export { MEMBERSHIP_ID };
