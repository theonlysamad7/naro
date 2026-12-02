// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

interface IBountyEscrowV2 {

    function createBounty(
        uint256 deadline,
        uint256 initialReviewPeriod,
        uint256[] calldata prizeAmounts,
        bytes32 metadataHash
    ) external payable returns (uint256 bountyId);

    function submitWork(uint256 bountyId, bytes32 contentHash) external;

    function extendReviewPeriod(
        uint256 bountyId,
        uint256 extensionSeconds
    ) external;

    function shortlistSubmission(
        uint256 bountyId,
        uint256 submissionId
    ) external;

    function rejectSubmission(
        uint256 bountyId,
        uint256 submissionId,
        bytes32 rejectionReasonHash
    ) external;

    function assignPrizePosition(
        uint256 bountyId,
        uint256 submissionId,
        uint256 position
    ) external;

    function removePrizeAssignment(
        uint256 bountyId,
        uint256 submissionId
    ) external;

    function finalizeWinners(uint256 bountyId) external;

    function payoutWinners(
        uint256 bountyId,
        uint256 maxPositions
    ) external;

    function claimRefund(uint256 bountyId) external;
}
