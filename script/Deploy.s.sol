// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {Script, console} from "forge-std/Script.sol";
import {CircuitRegistry} from "../src/CircuitRegistry.sol";
import {VerifierHub} from "../src/VerifierHub.sol";
import {HonkVerifier} from "../src/catalog/MembershipVerifier.sol";

/// @notice Deploys Beacon v1: CircuitRegistry + VerifierHub + the `membership` catalog circuit.
/// @dev The deployer owns the registry so it can register the seed circuit, then (optionally)
///      hands ownership to `BEACON_OWNER` (e.g. a multisig) once registration is done.
contract Deploy is Script {
    /// VK hash published by the membership UltraHonk verifier (see MembershipVerifier.sol `VK_HASH`).
    bytes32 internal constant MEMBERSHIP_VK_HASH =
        0x0f4c997743e86ee7eecd61d6a2d4307c817a7ecaccd75686b48ca4e1bdcab0cc;
    /// Public inputs: [scope, root, nullifier].
    uint16 internal constant MEMBERSHIP_PUBLIC_INPUTS = 3;

    /// Default key used only for local simulation (`forge script` without `PRIVATE_KEY`); real
    /// deployments must pass `PRIVATE_KEY`.
    uint256 internal constant DEFAULT_SIM_KEY = uint256(keccak256("beacon.deploy.simulation"));

    function run()
        external
        returns (CircuitRegistry registry, VerifierHub hub, address verifier, bytes32 membershipId)
    {
        uint256 deployerKey = vm.envOr("PRIVATE_KEY", DEFAULT_SIM_KEY);
        address deployer = vm.addr(deployerKey);
        address finalOwner = vm.envOr("BEACON_OWNER", deployer);
        // If MEMBERSHIP_VERIFIER is set, reuse that already-deployed verifier (e.g. cipher's
        // HonkVerifier, whose VK matches our membership circuit) instead of redeploying the
        // multi-million-gas verifier. Its VK_HASH must equal MEMBERSHIP_VK_HASH.
        address existingVerifier = vm.envOr("MEMBERSHIP_VERIFIER", address(0));

        // Broadcasting from `deployerKey` makes the registration call come from the registry owner.
        vm.startBroadcast(deployerKey);

        registry = new CircuitRegistry(deployer); // deployer owns so it can register the seed circuit
        hub = new VerifierHub(address(registry));
        verifier = existingVerifier == address(0) ? address(new HonkVerifier()) : existingVerifier;

        membershipId = registry.registerCircuit(
            "membership", 1, verifier, MEMBERSHIP_VK_HASH, MEMBERSHIP_PUBLIC_INPUTS, "scope,root,nullifier"
        );

        // Hand the catalog to its long-term owner (multisig) if one was provided.
        if (finalOwner != deployer) {
            registry.transferOwnership(finalOwner);
        }

        vm.stopBroadcast();

        console.log("CircuitRegistry     ", address(registry));
        console.log("VerifierHub         ", address(hub));
        console.log("MembershipVerifier  ", verifier);
        console.log("verifier reused?    ", existingVerifier != address(0));
        console.log("registry owner      ", finalOwner);
        console.logBytes32(membershipId);
    }
}
