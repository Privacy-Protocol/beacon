/**
 * Poseidon2 membership Merkle tree. The tree is sparse: only populated leaves are stored per level
 * and missing siblings default to 0n, exactly mirroring how roots are built elsewhere so the
 * computed root matches what the circuit (and the on-chain consumer) commits to.
 */
import { TREE_HEIGHT } from "./constants";
import { computeLeaf, poseidon2Pair } from "./poseidon";

export type LeafWitness = {
  leafHash: bigint;
  leafIndex: number;
  siblingPath: bigint[];
  root: bigint;
};

export type LeafTree = {
  leafHashes: bigint[];
  root: bigint;
  witnesses: LeafWitness[];
};

export type MembershipTree = LeafTree & {
  secrets: bigint[];
  proofs: (LeafWitness & { secret: bigint })[];
};

/** Build the tree (root + per-leaf sibling paths) directly from ordered leaf commitments. */
export async function buildMembershipTreeFromLeaves(leafHashes: bigint[]): Promise<LeafTree> {
  if (leafHashes.length === 0) throw new Error("at least one leaf is required");

  const levels: Array<Map<number, bigint>> = [];
  levels[0] = new Map<number, bigint>();
  leafHashes.forEach((leafHash, index) => levels[0].set(index, leafHash));

  for (let level = 0; level < TREE_HEIGHT; level++) {
    const currentLevel = levels[level];
    const nextLevel = new Map<number, bigint>();
    const parentIndexes = new Set<number>();
    for (const nodeIndex of currentLevel.keys()) parentIndexes.add(nodeIndex >> 1);
    for (const parentIndex of [...parentIndexes].sort((a, b) => a - b)) {
      const left = currentLevel.get(parentIndex * 2) ?? 0n;
      const right = currentLevel.get(parentIndex * 2 + 1) ?? 0n;
      nextLevel.set(parentIndex, await poseidon2Pair(left, right));
    }
    levels[level + 1] = nextLevel;
  }

  const root = levels[TREE_HEIGHT].get(0) ?? 0n;
  const witnesses: LeafWitness[] = leafHashes.map((leafHash, index) => {
    let currentIndex = index;
    const siblingPath: bigint[] = [];
    for (let level = 0; level < TREE_HEIGHT; level++) {
      siblingPath.push(levels[level].get(currentIndex ^ 1) ?? 0n);
      currentIndex >>= 1;
    }
    return { leafHash, leafIndex: index, siblingPath, root };
  });

  return { leafHashes, root, witnesses };
}

/** Build the tree from identity secrets (hashes each to a leaf first). */
export async function buildMembershipTree(secrets: bigint[]): Promise<MembershipTree> {
  if (secrets.length === 0) throw new Error("at least one secret is required");
  const leafHashes = await Promise.all(secrets.map(computeLeaf));
  const { root, witnesses } = await buildMembershipTreeFromLeaves(leafHashes);
  return {
    leafHashes,
    root,
    witnesses,
    secrets,
    proofs: witnesses.map((w, i) => ({ ...w, secret: secrets[i] })),
  };
}
