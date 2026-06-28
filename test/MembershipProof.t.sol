// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {Test} from "forge-std/Test.sol";
import {CircuitRegistry} from "../src/CircuitRegistry.sol";
import {VerifierHub} from "../src/VerifierHub.sol";
import {HonkVerifier} from "../src/catalog/MembershipVerifier.sol";

/// @notice Step-3 happy path: a REAL UltraHonk membership proof verifies `true` through the hub.
/// @dev The proof fixture is generated off-chain once (cipher proving stack, same circuit the
///      verifier's VK commits to) and committed at test/fixtures/membership_valid.json. Foundry
///      can't run the WASM prover, so we verify a precomputed proof — this exercises the real
///      verifier end-to-end via the hub.
contract MembershipProofTest is Test {
    bytes32 internal constant VK_HASH = 0x0f4c997743e86ee7eecd61d6a2d4307c817a7ecaccd75686b48ca4e1bdcab0cc;
    uint16 internal constant PUBLIC_INPUTS = 3;

    CircuitRegistry internal registry;
    VerifierHub internal hub;
    HonkVerifier internal verifier;
    bytes32 internal membershipId;

    bytes internal proof;
    bytes32[] internal publicInputs;

    function setUp() public {
        address owner = makeAddr("owner");
        registry = new CircuitRegistry(owner);
        hub = new VerifierHub(address(registry));
        verifier = new HonkVerifier();

        vm.prank(owner);
        membershipId = registry.registerCircuit(
            "membership", 1, address(verifier), VK_HASH, PUBLIC_INPUTS, "scope,root,nullifier"
        );

        string memory json = vm.readFile("test/fixtures/membership_valid.json");
        proof = vm.parseJsonBytes(json, ".proof");
        publicInputs = vm.parseJsonBytes32Array(json, ".publicInputs");
    }

    function test_fixtureShape() public view {
        assertEq(publicInputs.length, PUBLIC_INPUTS);
        assertEq(uint256(publicInputs[0]), 12345); // scope
    }

    function test_validProofVerifiesThroughHub() public view {
        assertTrue(hub.verify(membershipId, proof, publicInputs));
    }

    /// External wrapper so a reverting verifier can be caught (UltraHonk reverts on bad proofs).
    function verifyExternal(bytes calldata p, bytes32[] calldata pi) external view returns (bool) {
        return hub.verify(membershipId, p, pi);
    }

    function test_tamperedPublicInputIsRejected() public view {
        bytes32[] memory tampered = publicInputs;
        tampered[2] = bytes32(uint256(tampered[2]) ^ 1); // flip a bit of the nullifier

        try this.verifyExternal(proof, tampered) returns (bool ok) {
            assertFalse(ok); // rejected by returning false
        } catch {
            assertTrue(true); // rejected by reverting — also acceptable
        }
    }

    function test_tamperedProofIsRejected() public view {
        bytes memory bad = proof;
        bad[bad.length - 1] = bytes1(uint8(bad[bad.length - 1]) ^ 0x01);

        try this.verifyExternal(bad, publicInputs) returns (bool ok) {
            assertFalse(ok);
        } catch {
            assertTrue(true);
        }
    }
}
