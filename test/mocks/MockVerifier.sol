// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {IVerifier} from "../../src/interfaces/IVerifier.sol";

/// @notice Test double for a per-circuit verifier. Returns a configurable result so the registry +
///         hub routing/validation can be tested without a real proving system.
contract MockVerifier is IVerifier {
    bool public result;

    constructor(bool result_) {
        result = result_;
    }

    function setResult(bool result_) external {
        result = result_;
    }

    function verify(bytes calldata, bytes32[] calldata) external view returns (bool) {
        return result;
    }
}
