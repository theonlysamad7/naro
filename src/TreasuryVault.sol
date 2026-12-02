// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

contract TreasuryVault {
    address public immutable escrow;

    error InvalidEscrow();
    error OnlyEscrow();
    error InvalidRecipient();
    error DepositFailed();
    error ReleaseFailed();

    event FundsDeposited(uint256 amount);
    event FundsReleased(address indexed recipient, uint256 amount);

    modifier onlyEscrow() {
        if (msg.sender != escrow) revert OnlyEscrow();
        _;
    }

    constructor(address escrowAddress) {
        if (escrowAddress == address(0)) revert InvalidEscrow();
        escrow = escrowAddress;
    }

    function deposit() external payable onlyEscrow {
        if (msg.value == 0) revert DepositFailed();
        emit FundsDeposited(msg.value);
    }

    function release(address recipient, uint256 amount) external onlyEscrow {
        if (recipient == address(0)) revert InvalidRecipient();

        (bool success,) = payable(recipient).call{value: amount}("");
        if (!success) revert ReleaseFailed();

        emit FundsReleased(recipient, amount);
    }

    receive() external payable {
        revert OnlyEscrow();
    }
}
