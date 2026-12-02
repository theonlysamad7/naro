// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {StdInvariant} from "forge-std/StdInvariant.sol";
import {BountyEscrowV2} from "../src/BountyEscrowV2.sol";

contract BountyEscrowV2Handler is Test {
    BountyEscrowV2 public immutable escrow;
    uint256 public immutable bountyId;
    address public immutable creator;

    address[4] internal contributors = [
        address(0xA11CE),
        address(0xB0B),
        address(0xCA701),
        address(0xD00D)
    ];

    constructor(
        BountyEscrowV2 _escrow,
        uint256 _bountyId,
        address _creator
    ) {
        escrow = _escrow;
        bountyId = _bountyId;
        creator = _creator;
    }

    function submit(uint8 actor, bytes32 workHash) external {
        if (block.timestamp >= _deadline() || !_active()) return;

        address contributor = contributors[actor % 4];
        vm.prank(contributor);
        try escrow.submitWork(
            bountyId,
            workHash == bytes32(0) ? bytes32(uint256(1)) : workHash
        ) {} catch {}
    }

    function startReview() external {
        if (block.timestamp < _deadline()) {
            vm.warp(_deadline());
        }
    }

    function decide(uint8 rawId, bool shortlist, bytes32 reason) external {
        if (!_inReview()) return;

        uint256 count = escrow.getSubmissionCount(bountyId);
        if (count == 0) return;

        uint256 id = uint256(rawId) % count;
        vm.prank(creator);

        if (shortlist) {
            try escrow.shortlistSubmission(bountyId, id) {} catch {}
        } else {
            bytes32 validReason =
                reason == bytes32(0) ? bytes32(uint256(1)) : reason;
            try escrow.rejectSubmission(bountyId, id, validReason) {} catch {}
        }
    }

    function assign(uint8 rawId, uint8 rawPosition) external {
        if (!_inReview()) return;

        uint256 count = escrow.getSubmissionCount(bountyId);
        if (count == 0) return;

        uint256 id = uint256(rawId) % count;
        uint256 position = uint256(rawPosition) % 3 + 1;

        vm.prank(creator);
        try escrow.assignPrizePosition(bountyId, id, position) {} catch {}
    }

    function removeAssignment(uint8 rawId) external {
        if (!_inReview()) return;

        uint256 count = escrow.getSubmissionCount(bountyId);
        if (count == 0) return;

        vm.prank(creator);
        try escrow.removePrizeAssignment(bountyId, uint256(rawId) % count) {} catch {}
    }

    function extendReview(uint32 rawExtension) external {
        if (!_inReview()) return;

        uint256 extension = uint256(rawExtension) % 2 days + 1;
        vm.prank(creator);
        try escrow.extendReviewPeriod(bountyId, extension) {} catch {}
    }

    function finalize() external {
        if (!_inReview()) return;

        vm.prank(creator);
        try escrow.finalizeWinners(bountyId) {} catch {}
    }

    function payout(uint8 rawBatch) external {
        if (!_active()) return;

        uint256 batch = uint256(rawBatch) % 3 + 1;
        vm.prank(creator);
        try escrow.payoutWinners(bountyId, batch) {} catch {}
    }

    function advanceReview() external {
        uint256 end = _reviewEnd();
        if (block.timestamp < end) vm.warp(end);
    }

    function refund() external {
        if (!_active() || block.timestamp < _reviewEnd()) return;

        vm.prank(creator);
        try escrow.claimRefund(bountyId) {} catch {}
    }

    function _active() internal view returns (bool) {
        (,,,,,,,,,,,, BountyEscrowV2.BountyStatus status,,,) =
            escrow.bounties(bountyId);
        return status == BountyEscrowV2.BountyStatus.Active;
    }

    function _deadline() internal view returns (uint256 deadline) {
        (,,, deadline,,,,,,,,,,,,) = escrow.bounties(bountyId);
    }

    function _reviewEnd() internal view returns (uint256 reviewEnd) {
        (,,,,, reviewEnd,,,,,,,,,,) = escrow.bounties(bountyId);
    }

    function _inReview() internal view returns (bool) {
        return _active() && block.timestamp >= _deadline();
    }
}

contract BountyEscrowV2InvariantTest is StdInvariant, Test {
    struct Snapshot {
        uint256 id;
        address bountyCreator;
        uint256 reward;
        uint256 deadline;
        uint256 initialReviewPeriod;
        uint256 reviewEndsAt;
        uint256 winnerCount;
        uint256 assignedWinnerCount;
        uint256 paidWinners;
        uint256 submissionCount;
        uint256 resolvedSubmissions;
        uint256 remainingReward;
        BountyEscrowV2.BountyStatus status;
        bytes32 metadataHash;
        bool winnersFinalized;
        bool payoutsComplete;
    }

    BountyEscrowV2 internal escrow;
    BountyEscrowV2Handler internal handler;
    address internal creator = address(0xC0FFEE);

    uint256 internal constant INITIAL_REWARD = 10_000_000;
    uint256 internal bountyId;

    function setUp() public {
        escrow = new BountyEscrowV2();
        vm.deal(creator, 100_000_000);

        uint256[] memory prizes = new uint256[](3);
        prizes[0] = 5_000_000;
        prizes[1] = 3_000_000;
        prizes[2] = 2_000_000;

        vm.prank(creator);
        bountyId = escrow.createBounty{value: INITIAL_REWARD}(
            block.timestamp + 7 days,
            2 days,
            prizes,
            keccak256("invariant bounty")
        );

        handler = new BountyEscrowV2Handler(escrow, bountyId, creator);
        targetContract(address(handler));
    }

    function _snapshot() internal view returns (Snapshot memory b) {
        (
            b.id,
            b.bountyCreator,
            b.reward,
            b.deadline,
            b.initialReviewPeriod,
            b.reviewEndsAt,
            b.winnerCount,
            b.assignedWinnerCount,
            b.paidWinners,
            b.submissionCount,
            b.resolvedSubmissions,
            b.remainingReward,
            b.status,
            b.metadataHash,
            b.winnersFinalized,
            b.payoutsComplete
        ) = escrow.bounties(bountyId);
    }

    function invariant_AssignmentCountMatchesOccupiedPositions() public view {
        Snapshot memory b = _snapshot();
        uint256 occupied;

        for (uint256 position = 1; position <= b.winnerCount; position++) {
            (bool assigned, uint256 submissionId,) =
                escrow.getPositionAssignment(bountyId, position);

            if (assigned) {
                occupied++;

                BountyEscrowV2.Submission memory submission =
                    escrow.getSubmission(bountyId, submissionId);

                assertEq(submission.assignedPosition, position);
                assertEq(
                    uint256(submission.status),
                    uint256(BountyEscrowV2.SubmissionStatus.Shortlisted)
                );
            }
        }

        assertEq(b.assignedWinnerCount, occupied);
    }

    function invariant_SubmissionAndPositionReferencesAgree() public view {
        uint256 count = escrow.getSubmissionCount(bountyId);

        for (uint256 id = 0; id < count; id++) {
            BountyEscrowV2.Submission memory submission =
                escrow.getSubmission(bountyId, id);

            if (submission.assignedPosition != 0) {
                (bool assigned, uint256 assignedId,) =
                    escrow.getPositionAssignment(
                        bountyId,
                        submission.assignedPosition
                    );

                assertTrue(assigned);
                assertEq(assignedId, id);
            }
        }
    }

    function invariant_ResolvedSubmissionsNeverExceedTotal() public view {
        Snapshot memory b = _snapshot();

        assertLe(b.resolvedSubmissions, b.submissionCount);
        assertEq(b.submissionCount, escrow.getSubmissionCount(bountyId));
    }

    function invariant_EscrowAccountingNeverExceedsOriginalReward() public view {
        Snapshot memory b = _snapshot();
        uint256[] memory prizes = escrow.getPayoutAmounts(bountyId);
        uint256 paidAmount;

        for (uint256 position = 1; position <= prizes.length; position++) {
            (bool assigned,, uint256 amount) =
                escrow.getPositionAssignment(bountyId, position);

            if (assigned && position < escrow.nextPayoutPosition(bountyId)) {
                paidAmount += amount;
            }
        }

        assertEq(b.paidWinners, _countPaidPositions());
        assertLe(b.remainingReward + paidAmount, INITIAL_REWARD);

        if (b.status == BountyEscrowV2.BountyStatus.Active) {
            assertEq(b.remainingReward + paidAmount, INITIAL_REWARD);
            assertEq(
                address(escrow.treasuryVault()).balance,
                b.remainingReward
            );
        } else {
            assertEq(b.remainingReward, 0);
            assertEq(address(escrow.treasuryVault()).balance, 0);
        }
    }

    function invariant_PayoutCursorRemainsWithinBounds() public view {
        Snapshot memory b = _snapshot();
        uint256 cursor = escrow.nextPayoutPosition(bountyId);
        assertLe(cursor, b.winnerCount + 1);
    }

    function invariant_NoPayoutBeforeFinalisation() public view {
        Snapshot memory b = _snapshot();

        if (!b.winnersFinalized) {
            assertEq(b.paidWinners, 0);
        }
    }

    function _countPaidPositions() internal view returns (uint256 count) {
        uint256 cursor = escrow.nextPayoutPosition(bountyId);

        for (uint256 position = 1; position < cursor; position++) {
            (bool assigned,,) =
                escrow.getPositionAssignment(bountyId, position);

            if (assigned) count++;
        }
    }
}
