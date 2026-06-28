// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {Test} from "forge-std/Test.sol";
import {CircuitRegistry} from "../src/CircuitRegistry.sol";
import {VerifierHub} from "../src/VerifierHub.sol";
import {MockVerifier} from "./mocks/MockVerifier.sol";

contract VerifierHubTest is Test {
    CircuitRegistry internal registry;
    VerifierHub internal hub;
    MockVerifier internal verifier;

    address internal owner = makeAddr("owner");

    bytes32 internal circuitId;
    uint16 internal constant PUBLIC_INPUTS = 3;

    bytes internal proof = hex"1234";

    function setUp() public {
        registry = new CircuitRegistry(owner);
        hub = new VerifierHub(address(registry));
        verifier = new MockVerifier(true);

        vm.prank(owner);
        circuitId =
            registry.registerCircuit("membership", 1, address(verifier), keccak256("vk"), PUBLIC_INPUTS, "scope,root,nullifier");
    }

    function _inputs() internal pure returns (bytes32[] memory pi) {
        pi = new bytes32[](PUBLIC_INPUTS);
        pi[0] = bytes32(uint256(1));
        pi[1] = bytes32(uint256(2));
        pi[2] = bytes32(uint256(3));
    }

    function test_constructor_revertsOnNonContractRegistry() public {
        vm.expectRevert(VerifierHub.VerifierHub__InvalidRegistry.selector);
        new VerifierHub(makeAddr("eoa"));
    }

    function test_verify_returnsTrueWhenVerifierAccepts() public view {
        assertTrue(hub.verify(circuitId, proof, _inputs()));
    }

    function test_verify_returnsFalseWhenVerifierRejects() public {
        verifier.setResult(false);
        assertFalse(hub.verify(circuitId, proof, _inputs()));
    }

    function test_verify_revertsOnUnknownCircuit() public {
        bytes32 ghost = registry.circuitId("ghost", 1);
        vm.expectRevert(abi.encodeWithSelector(VerifierHub.VerifierHub__UnknownCircuit.selector, ghost));
        hub.verify(ghost, proof, _inputs());
    }

    function test_verify_revertsOnInactiveCircuit() public {
        vm.prank(owner);
        registry.setCircuitActive(circuitId, false);
        vm.expectRevert(abi.encodeWithSelector(VerifierHub.VerifierHub__InactiveCircuit.selector, circuitId));
        hub.verify(circuitId, proof, _inputs());
    }

    function test_verify_revertsOnPublicInputCountMismatch() public {
        bytes32[] memory wrong = new bytes32[](2);
        vm.expectRevert(
            abi.encodeWithSelector(VerifierHub.VerifierHub__PublicInputCountMismatch.selector, PUBLIC_INPUTS, 2)
        );
        hub.verify(circuitId, proof, wrong);
    }

    function test_registry_isExposed() public view {
        assertEq(address(hub.registry()), address(registry));
    }
}
