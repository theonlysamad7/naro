// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {NaroSmartAccount} from "./NaroSmartAccount.sol";
import {PqcAuth} from "../pqc/PqcAuth.sol";

/// @title NaroSmartAccountFactory
/// @notice Deploys one deterministic Naro account per PQC-enabled owner.
contract NaroSmartAccountFactory {
    address public immutable escrow;

    mapping(address => address) public accountOf;

    event AccountCreated(
        address indexed owner,
        address indexed account
    );

    error InvalidEscrow();
    error InvalidOwner();
    error PqcKeyRequired();
    error DeploymentFailed();

    constructor(address escrow_) {
        if (escrow_ == address(0) || escrow_.code.length == 0) {
            revert InvalidEscrow();
        }

        escrow = escrow_;
    }

    /// @notice Returns the deterministic account address for an owner.
    function getAddress(address owner_) public view returns (address) {
        if (owner_ == address(0)) revert InvalidOwner();

        bytes32 salt = _salt(owner_);

        bytes memory initCode = abi.encodePacked(
            type(NaroSmartAccount).creationCode,
            abi.encode(owner_, escrow)
        );

        bytes32 hash = keccak256(
            abi.encodePacked(
                bytes1(0xff),
                address(this),
                salt,
                keccak256(initCode)
            )
        );

        return address(uint160(uint256(hash)));
    }

    /// @notice Deploys an account after verifying the owner's PQC key.
    /// @dev Repeated calls return the owner's existing account.
    function createAccount(address owner_) external returns (address account) {
        if (owner_ == address(0)) revert InvalidOwner();

        account = accountOf[owner_];

        if (account != address(0)) {
            return account;
        }

        if (!PqcAuth.isQuantumSafe(owner_)) {
            revert PqcKeyRequired();
        }

        account = address(
            new NaroSmartAccount{salt: _salt(owner_)}(
                owner_,
                escrow
            )
        );

        if (account == address(0) || account.code.length == 0) {
            revert DeploymentFailed();
        }

        accountOf[owner_] = account;

        emit AccountCreated(owner_, account);
    }

    function _salt(address owner_) internal pure returns (bytes32) {
        return bytes32(uint256(uint160(owner_)));
    }
}
