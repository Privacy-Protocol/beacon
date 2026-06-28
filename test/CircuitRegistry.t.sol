// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {Test} from "forge-std/Test.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {CircuitRegistry} from "../src/CircuitRegistry.sol";
import {ICircuitRegistry} from "../src/interfaces/ICircuitRegistry.sol";
import {MockVerifier} from "./mocks/MockVerifier.sol";

contract CircuitRegistryTest is Test {
    CircuitRegistry internal registry;
    MockVerifier internal verifier;

    address internal owner = makeAddr("owner");
    address internal stranger = makeAddr("stranger");

    string internal constant NAME = "membership";
    uint32 internal constant VERSION = 1;
    bytes32 internal constant VK_HASH = keccak256("vk");
    uint16 internal constant PUBLIC_INPUTS = 3;

    function setUp() public {
        registry = new CircuitRegistry(owner);
        verifier = new MockVerifier(true);
    }

    function _register() internal returns (bytes32 id) {
        vm.prank(owner);
        id = registry.registerCircuit(NAME, VERSION, address(verifier), VK_HASH, PUBLIC_INPUTS, "scope,root,nullifier");
    }

    function test_circuitId_isDeterministicAndContentAddressed() public view {
        assertEq(registry.circuitId(NAME, VERSION), keccak256(abi.encode(NAME, VERSION)));
        assertTrue(registry.circuitId(NAME, VERSION) != registry.circuitId(NAME, VERSION + 1));
        assertTrue(registry.circuitId(NAME, VERSION) != registry.circuitId("other", VERSION));
    }

    function test_register_storesCircuitAndEmits() public {
        bytes32 id = registry.circuitId(NAME, VERSION);

        vm.expectEmit(true, true, false, true, address(registry));
        emit ICircuitRegistry.CircuitRegistered(id, NAME, VERSION, address(verifier), VK_HASH, PUBLIC_INPUTS);

        bytes32 returned = _register();
        assertEq(returned, id);
        assertTrue(registry.isRegistered(id));

        ICircuitRegistry.Circuit memory c = registry.getCircuit(id);
        assertEq(c.verifier, address(verifier));
        assertEq(c.vkHash, VK_HASH);
        assertEq(c.publicInputs, PUBLIC_INPUTS);
        assertTrue(c.active);
        assertEq(c.schema, "scope,root,nullifier");
    }

    function test_register_onlyOwner() public {
        vm.prank(stranger);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, stranger));
        registry.registerCircuit(NAME, VERSION, address(verifier), VK_HASH, PUBLIC_INPUTS, "");
    }

    function test_register_revertsOnDuplicate() public {
        bytes32 id = _register();
        vm.prank(owner);
        vm.expectRevert(abi.encodeWithSelector(ICircuitRegistry.CircuitRegistry__AlreadyRegistered.selector, id));
        registry.registerCircuit(NAME, VERSION, address(verifier), VK_HASH, PUBLIC_INPUTS, "");
    }

    function test_register_revertsOnEoaVerifier() public {
        vm.prank(owner);
        vm.expectRevert(ICircuitRegistry.CircuitRegistry__InvalidVerifier.selector);
        registry.registerCircuit(NAME, VERSION, stranger, VK_HASH, PUBLIC_INPUTS, "");
    }

    function test_register_revertsOnZeroPublicInputs() public {
        vm.prank(owner);
        vm.expectRevert(ICircuitRegistry.CircuitRegistry__InvalidPublicInputs.selector);
        registry.registerCircuit(NAME, VERSION, address(verifier), VK_HASH, 0, "");
    }

    function test_setActive_togglesAndEmits() public {
        bytes32 id = _register();

        vm.expectEmit(true, false, false, true, address(registry));
        emit ICircuitRegistry.CircuitActiveSet(id, false);
        vm.prank(owner);
        registry.setCircuitActive(id, false);
        assertFalse(registry.getCircuit(id).active);

        vm.prank(owner);
        registry.setCircuitActive(id, true);
        assertTrue(registry.getCircuit(id).active);
    }

    function test_setActive_onlyOwner() public {
        bytes32 id = _register();
        vm.prank(stranger);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, stranger));
        registry.setCircuitActive(id, false);
    }

    function test_setActive_revertsIfNotRegistered() public {
        bytes32 id = registry.circuitId("ghost", 1);
        vm.prank(owner);
        vm.expectRevert(abi.encodeWithSelector(ICircuitRegistry.CircuitRegistry__NotRegistered.selector, id));
        registry.setCircuitActive(id, false);
    }

    function test_unregistered_readsReturnZeroAndFalse() public view {
        bytes32 id = registry.circuitId("ghost", 1);
        assertFalse(registry.isRegistered(id));
        assertEq(registry.getCircuit(id).verifier, address(0));
    }
}
