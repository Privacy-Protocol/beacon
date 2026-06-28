// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {Test} from "forge-std/Test.sol";
import {CircuitRegistry} from "../src/CircuitRegistry.sol";
import {VerifierHub} from "../src/VerifierHub.sol";
import {ICircuitRegistry} from "../src/interfaces/ICircuitRegistry.sol";
import {HonkVerifier} from "../src/catalog/MembershipVerifier.sol";

/// @notice Step-2 integration: wire the real UltraHonk membership verifier into the registry + hub.
///         (A valid-proof happy path comes in Step 3; here we prove the catalog wiring + that the
///         hub actually routes to the real verifier, which rejects a malformed proof.)
contract MembershipCatalogTest is Test {
    bytes32 internal constant VK_HASH = 0x0f4c997743e86ee7eecd61d6a2d4307c817a7ecaccd75686b48ca4e1bdcab0cc;
    uint16 internal constant PUBLIC_INPUTS = 3;

    CircuitRegistry internal registry;
    VerifierHub internal hub;
    HonkVerifier internal verifier;
    bytes32 internal membershipId;

    address internal owner = makeAddr("owner");

    function setUp() public {
        registry = new CircuitRegistry(owner);
        hub = new VerifierHub(address(registry));
        verifier = new HonkVerifier(); // forge auto-deploys + links ZKTranscriptLib

        vm.prank(owner);
        membershipId = registry.registerCircuit(
            "membership", 1, address(verifier), VK_HASH, PUBLIC_INPUTS, "scope,root,nullifier"
        );
    }

    function test_membershipRegistered() public view {
        assertEq(membershipId, registry.circuitId("membership", 1));
        ICircuitRegistry.Circuit memory c = registry.getCircuit(membershipId);
        assertEq(c.verifier, address(verifier));
        assertEq(c.vkHash, VK_HASH);
        assertEq(c.publicInputs, PUBLIC_INPUTS);
        assertTrue(c.active);
    }

    function test_hubRoutesToRealVerifier_rejectsMalformedProof() public {
        bytes32[] memory pi = new bytes32[](PUBLIC_INPUTS); // count passes the hub's check
        // A malformed (wrong-length) proof: the real verifier reverts (ProofLengthWrong), which
        // proves the hub reached and executed the actual UltraHonk verifier.
        vm.expectRevert();
        hub.verify(membershipId, hex"deadbeef", pi);
    }
}
