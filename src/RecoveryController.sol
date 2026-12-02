// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

interface IRecoveryEscrow {
    function approveRecoveryFromController(uint256 bountyId) external;
}

contract RecoveryController {
    address public immutable escrow;
    address public admin;

    error InvalidEscrow();
    error InvalidAdmin();
    error OnlyAdmin();
    error OnlyEscrow();

    event RecoveryAuthorized(uint256 indexed bountyId, address indexed admin);

    event AdminUpdated(address indexed previousAdmin, address indexed newAdmin);

    modifier onlyAdmin() {
        if (msg.sender != admin) revert OnlyAdmin();
        _;
    }

    modifier onlyEscrow() {
        if (msg.sender != escrow) revert OnlyEscrow();
        _;
    }

    constructor(address escrowAddress, address initialAdmin) {
        if (escrowAddress == address(0)) revert InvalidEscrow();
        if (initialAdmin == address(0)) revert InvalidAdmin();

        escrow = escrowAddress;
        admin = initialAdmin;
    }

    function approveRecovery(uint256 bountyId) external onlyAdmin {
        emit RecoveryAuthorized(bountyId, msg.sender);

        IRecoveryEscrow(escrow).approveRecoveryFromController(bountyId);
    }

    function updateAdminFromEscrow(address newAdmin) external onlyEscrow {
        if (newAdmin == address(0)) revert InvalidAdmin();

        address previousAdmin = admin;
        admin = newAdmin;

        emit AdminUpdated(previousAdmin, newAdmin);
    }
}
