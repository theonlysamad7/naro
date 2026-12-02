// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {BountyEscrowV2} from "../src/BountyEscrowV2.sol";

contract BountyEscrowV2Test is Test {
    BountyEscrowV2 public escrow;

    address public creator = address(1);
    address public alice = address(2);
    address public bob = address(3);
    address public carol = address(4);
    address public platform = address(5);
    address public outsider = address(6);

    uint256 constant REWARD = 10_000_000;
    uint256 constant DEADLINE_OFFSET = 7 days;
    uint256 constant REVIEW_PERIOD = 2 days;
    uint256 constant MAX_REVIEW = 10 days;

    bytes32 constant METADATA_HASH = keccak256("bounty metadata");
    bytes32 constant ALICE_HASH = keccak256("alice submission");
    bytes32 constant BOB_HASH = keccak256("bob submission");
    bytes32 constant CAROL_HASH = keccak256("carol submission");
    bytes32 constant REJECTION_HASH = keccak256("rejection reason");

    function setUp() public {
        escrow = new BountyEscrowV2();
        vm.deal(creator, 100_000_000);
    }

    function _prizes() internal pure returns (uint256[] memory amounts) {
        amounts = new uint256[](3);
        amounts[0] = 5_000_000;
        amounts[1] = 3_000_000;
        amounts[2] = 2_000_000;
    }

    function _create() internal returns (uint256) {
        vm.prank(creator);
        return escrow.createBounty{value: REWARD}(
            block.timestamp + DEADLINE_OFFSET, REVIEW_PERIOD, _prizes(), METADATA_HASH
        );
    }

    function _createWithPrizes(uint256[] memory amounts) internal returns (uint256) {
        uint256 total;
        for (uint256 i; i < amounts.length; ++i) total += amounts[i];
        vm.prank(creator);
        return escrow.createBounty{value: total}(
            block.timestamp + DEADLINE_OFFSET, REVIEW_PERIOD, amounts, METADATA_HASH
        );
    }

    function _submit(uint256 bountyId, address contributor, bytes32 contentHash)
        internal
        returns (uint256 submissionId)
    {
        vm.prank(contributor);
        escrow.submitWork(bountyId, contentHash);
        submissionId = escrow.getSubmissionCount(bountyId) - 1;
    }

    function _startReview() internal {
        vm.warp(block.timestamp + DEADLINE_OFFSET);
    }

    function testConstructorCreatesTreasuryVault() public {
        assertTrue(address(escrow.treasuryVault()).code.length > 0);
    }

    function testCreateBountyLocksExactReward() public {
        uint256 bountyId = _create();

        assertEq(bountyId, 0);
        assertEq((address(escrow.treasuryVault())).balance, REWARD);
        assertEq((creator).balance, 90_000_000);

        uint256[] memory amounts = escrow.getPayoutAmounts(bountyId);

        assertEq(amounts.length, 3);
        assertEq(amounts[0], 5_000_000);
        assertEq(amounts[1], 3_000_000);
        assertEq(amounts[2], 2_000_000);

        assertEq(escrow.getSubmissionCount(bountyId), 0);
        assertEq(escrow.nextBountyId(), 1);
    }

    function testCreateBountyRejectsEmptyPrizeList() public {
        uint256[] memory amounts = new uint256[](0);

        vm.expectRevert(BountyEscrowV2.InvalidWinnerCount.selector);
        _createWithPrizes(amounts);
    }

    function testCreateBountyRejectsZeroPrize() public {
        uint256[] memory amounts = new uint256[](2);
        amounts[0] = 5_000_000;
        amounts[1] = 0;

        vm.expectRevert(BountyEscrowV2.InvalidPrizeAmounts.selector);
        _createWithPrizes(amounts);
    }

    function testCreateBountyRejectsZeroMetadataHash() public {
        vm.prank(creator);
        vm.expectRevert(BountyEscrowV2.InvalidMetadataHash.selector);

        escrow.createBounty{value: REWARD}(block.timestamp + DEADLINE_OFFSET, REVIEW_PERIOD, _prizes(), bytes32(0));
    }

    function testCreateBountyRejectsPastDeadline() public {
        vm.prank(creator);
        vm.expectRevert(BountyEscrowV2.InvalidDeadline.selector);

        escrow.createBounty{value: REWARD}(block.timestamp, REVIEW_PERIOD, _prizes(), METADATA_HASH);
    }

    function testCreatorCannotSubmit() public {
        uint256 bountyId = _create();

        vm.prank(creator);
        vm.expectRevert(BountyEscrowV2.CreatorCannotSubmit.selector);
        escrow.submitWork(bountyId, ALICE_HASH);
    }

    function testContributorCanSubmit() public {
        uint256 bountyId = _create();

        _submit(bountyId, alice, ALICE_HASH);

        assertEq(escrow.getSubmissionCount(bountyId), 1);
        assertTrue(escrow.hasSubmitted(bountyId, alice));

        BountyEscrowV2.Submission memory submission = escrow.getSubmission(bountyId, 0);

        assertEq(submission.contributor, alice);
        assertEq(submission.contentHash, ALICE_HASH);
        assertEq(uint256(submission.status), uint256(BountyEscrowV2.SubmissionStatus.Pending));
        assertEq(submission.assignedPosition, 0);
    }

    function testContributorCannotSubmitTwice() public {
        uint256 bountyId = _create();
        _submit(bountyId, alice, ALICE_HASH);

        vm.prank(alice);
        vm.expectRevert(BountyEscrowV2.AlreadySubmitted.selector);
        escrow.submitWork(bountyId, BOB_HASH);
    }

    function testSubmissionRejectsZeroHash() public {
        uint256 bountyId = _create();

        vm.prank(alice);
        vm.expectRevert(BountyEscrowV2.InvalidSubmissionHash.selector);
        escrow.submitWork(bountyId, bytes32(0));
    }

    function testSubmissionClosesAtDeadline() public {
        uint256 bountyId = _create();

        _startReview();

        vm.prank(alice);
        vm.expectRevert(BountyEscrowV2.SubmissionWindowClosed.selector);
        escrow.submitWork(bountyId, ALICE_HASH);
    }

    function testReviewCanBeExtendedMultipleTimes() public {
        uint256 bountyId = _create();

        _startReview();

        vm.prank(creator);
        escrow.extendReviewPeriod(bountyId, 2 days);

        vm.prank(creator);
        escrow.extendReviewPeriod(bountyId, 2 days);

        (,,,,, uint256 reviewEndsAt,,,,,,,,,,) = escrow.bounties(bountyId);

        assertEq(reviewEndsAt, block.timestamp + REVIEW_PERIOD + 4 days);
    }

    function testReviewCanBeExtendedBeyondThirtyDays() public {
        uint256 bountyId = _create();
        _startReview();

        vm.prank(creator);
        escrow.extendReviewPeriod(bountyId, 31 days);

        (,,,,, uint256 reviewEndsAt,,,,,,,,,,) = escrow.bounties(bountyId);
        assertEq(reviewEndsAt, block.timestamp + REVIEW_PERIOD + 31 days);
    }

    function testOnlyCreatorCanExtendReview() public {
        uint256 bountyId = _create();

        _startReview();

        vm.prank(alice);
        vm.expectRevert(BountyEscrowV2.NotCreator.selector);
        escrow.extendReviewPeriod(bountyId, 1 days);
    }

    function testShortlistSubmission() public {
        uint256 bountyId = _create();
        _submit(bountyId, alice, ALICE_HASH);

        _startReview();

        vm.prank(creator);
        escrow.shortlistSubmission(bountyId, 0);

        BountyEscrowV2.Submission memory submission = escrow.getSubmission(bountyId, 0);

        assertEq(uint256(submission.status), uint256(BountyEscrowV2.SubmissionStatus.Shortlisted));
    }

    function testRejectSubmissionStoresReasonHash() public {
        uint256 bountyId = _create();
        _submit(bountyId, alice, ALICE_HASH);

        _startReview();

        vm.prank(creator);
        escrow.rejectSubmission(bountyId, 0, REJECTION_HASH);

        BountyEscrowV2.Submission memory submission = escrow.getSubmission(bountyId, 0);

        assertEq(uint256(submission.status), uint256(BountyEscrowV2.SubmissionStatus.Rejected));
        assertEq(submission.rejectionReasonHash, REJECTION_HASH);
    }

    function testRejectSubmissionRequiresReason() public {
        uint256 bountyId = _create();
        _submit(bountyId, alice, ALICE_HASH);

        _startReview();

        vm.prank(creator);
        vm.expectRevert(BountyEscrowV2.InvalidRejectionReason.selector);
        escrow.rejectSubmission(bountyId, 0, bytes32(0));
    }

    function testOnlyCreatorCanShortlist() public {
        uint256 bountyId = _create();
        _submit(bountyId, alice, ALICE_HASH);

        _startReview();

        vm.prank(alice);
        vm.expectRevert(BountyEscrowV2.NotCreator.selector);
        escrow.shortlistSubmission(bountyId, 0);
    }

    // PRIZE ASSIGNMENT TESTS

    function _shortlist(uint256 bountyId, uint256 submissionId) internal {
        vm.prank(creator);
        escrow.shortlistSubmission(bountyId, submissionId);
    }

    function testAssignPrizePosition() public {
        uint256 bountyId = _create();
        _submit(bountyId, alice, ALICE_HASH);

        _startReview();
        _shortlist(bountyId, 0);

        vm.prank(creator);
        escrow.assignPrizePosition(bountyId, 0, 1);

        (bool assigned, uint256 submissionId, uint256 amount) = escrow.getPositionAssignment(bountyId, 1);

        assertTrue(assigned);
        assertEq(submissionId, 0);
        assertEq(amount, 5_000_000);

        BountyEscrowV2.Submission memory submission = escrow.getSubmission(bountyId, 0);

        assertEq(submission.assignedPosition, 1);
    }

    function testAssignPositionDisplacesPreviousOccupant() public {
        uint256 bountyId = _create();

        _submit(bountyId, alice, ALICE_HASH);
        _submit(bountyId, bob, BOB_HASH);

        _startReview();
        _shortlist(bountyId, 0);
        _shortlist(bountyId, 1);

        vm.startPrank(creator);
        escrow.assignPrizePosition(bountyId, 0, 1);
        escrow.assignPrizePosition(bountyId, 1, 1);
        vm.stopPrank();

        (bool assigned, uint256 submissionId,) = escrow.getPositionAssignment(bountyId, 1);

        assertTrue(assigned);
        assertEq(submissionId, 1);

        BountyEscrowV2.Submission memory displaced = escrow.getSubmission(bountyId, 0);

        assertEq(displaced.assignedPosition, 0);
        assertEq(uint256(displaced.status), uint256(BountyEscrowV2.SubmissionStatus.Shortlisted));
    }

    function testSubmissionCanMoveBetweenPositions() public {
        uint256 bountyId = _create();
        _submit(bountyId, alice, ALICE_HASH);

        _startReview();
        _shortlist(bountyId, 0);

        vm.startPrank(creator);
        escrow.assignPrizePosition(bountyId, 0, 1);
        escrow.assignPrizePosition(bountyId, 0, 2);
        vm.stopPrank();

        (bool firstAssigned,,) = escrow.getPositionAssignment(bountyId, 1);

        (bool secondAssigned, uint256 submissionId,) = escrow.getPositionAssignment(bountyId, 2);

        assertFalse(firstAssigned);
        assertTrue(secondAssigned);
        assertEq(submissionId, 0);
    }

    function testCreatorCanRemovePrizeAssignment() public {
        uint256 bountyId = _create();
        _submit(bountyId, alice, ALICE_HASH);

        _startReview();
        _shortlist(bountyId, 0);

        vm.startPrank(creator);
        escrow.assignPrizePosition(bountyId, 0, 1);
        escrow.removePrizeAssignment(bountyId, 0);
        vm.stopPrank();

        (bool assigned,,) = escrow.getPositionAssignment(bountyId, 1);

        assertFalse(assigned);

        BountyEscrowV2.Submission memory submission = escrow.getSubmission(bountyId, 0);

        assertEq(submission.assignedPosition, 0);
    }

    function testRejectingAssignedSubmissionClearsPosition() public {
        uint256 bountyId = _create();
        _submit(bountyId, alice, ALICE_HASH);

        _startReview();
        _shortlist(bountyId, 0);

        vm.startPrank(creator);
        escrow.assignPrizePosition(bountyId, 0, 1);
        escrow.rejectSubmission(bountyId, 0, REJECTION_HASH);
        vm.stopPrank();

        (bool assigned,,) = escrow.getPositionAssignment(bountyId, 1);

        assertFalse(assigned);
    }

    function testCannotAssignPendingSubmission() public {
        uint256 bountyId = _create();
        _submit(bountyId, alice, ALICE_HASH);

        _startReview();

        vm.prank(creator);
        vm.expectRevert(BountyEscrowV2.SubmissionNotShortlisted.selector);
        escrow.assignPrizePosition(bountyId, 0, 1);
    }

    function testCannotAssignInvalidPosition() public {
        uint256 bountyId = _create();
        _submit(bountyId, alice, ALICE_HASH);

        _startReview();
        _shortlist(bountyId, 0);

        vm.prank(creator);
        vm.expectRevert(BountyEscrowV2.InvalidPosition.selector);
        escrow.assignPrizePosition(bountyId, 0, 0);
    }

    // FINALISATION AND PAYOUT TESTS

    function testCannotFinalizeWithUnresolvedSubmissions() public {
        uint256 bountyId = _create();
        _submit(bountyId, alice, ALICE_HASH);
        _submit(bountyId, bob, BOB_HASH);

        _startReview();
        _shortlist(bountyId, 0);

        vm.prank(creator);
        escrow.assignPrizePosition(bountyId, 0, 1);

        vm.prank(creator);
        vm.expectRevert(BountyEscrowV2.AllSubmissionsNotResolved.selector);
        vm.warp(block.timestamp + REVIEW_PERIOD);
        escrow.finalizeWinners(bountyId);
    }

    function testCanFinalizeWithZeroWinnersAfterAllRejected() public {
        uint256 bountyId = _create();
        _submit(bountyId, alice, ALICE_HASH);
        _startReview();

        vm.prank(creator);
        escrow.rejectSubmission(bountyId, 0, REJECTION_HASH);

        vm.warp(block.timestamp + REVIEW_PERIOD);

        vm.prank(creator);
        vm.warp(block.timestamp + REVIEW_PERIOD);
        escrow.finalizeWinners(bountyId);

        (,,,,,,,,,,,,,, bool winnersFinalized, bool payoutsComplete) = escrow.bounties(bountyId);
        assertTrue(winnersFinalized);
        assertTrue(payoutsComplete);
    }

    function testFinalizeWinnersLocksAssignments() public {
        uint256 bountyId = _create();
        _submit(bountyId, alice, ALICE_HASH);

        _startReview();
        _shortlist(bountyId, 0);

        vm.prank(creator);
        escrow.assignPrizePosition(bountyId, 0, 1);

        vm.prank(creator);
        vm.warp(block.timestamp + REVIEW_PERIOD);
        escrow.finalizeWinners(bountyId);

        vm.prank(creator);
        vm.expectRevert(BountyEscrowV2.WinnersAlreadyFinalized.selector);
        escrow.removePrizeAssignment(bountyId, 0);
    }

    function testPayoutRequiresFinalisation() public {
        uint256 bountyId = _create();

        vm.expectRevert(BountyEscrowV2.WinnersNotFinalized.selector);
        vm.prank(creator);
        escrow.payoutWinners(bountyId, 1);
    }

    function testPayoutRejectsZeroBatchSize() public {
        uint256 bountyId = _create();
        _submit(bountyId, alice, ALICE_HASH);

        _startReview();
        _shortlist(bountyId, 0);

        vm.prank(creator);
        escrow.assignPrizePosition(bountyId, 0, 1);

        vm.prank(creator);
        vm.warp(block.timestamp + REVIEW_PERIOD);
        escrow.finalizeWinners(bountyId);

        vm.expectRevert(BountyEscrowV2.InvalidPayoutBatchSize.selector);
        vm.prank(creator);
        escrow.payoutWinners(bountyId, 0);
    }

    function testBatchedPayoutsPayAssignedWinnersOnly() public {
        uint256 bountyId = _create();

        _submit(bountyId, alice, ALICE_HASH);
        _submit(bountyId, bob, BOB_HASH);

        _startReview();

        _shortlist(bountyId, 0);
        _shortlist(bountyId, 1);

        vm.startPrank(creator);
        escrow.assignPrizePosition(bountyId, 0, 1);
        escrow.assignPrizePosition(bountyId, 1, 2);
        vm.warp(block.timestamp + REVIEW_PERIOD);
        escrow.finalizeWinners(bountyId);
        vm.stopPrank();

        // First batch pays position 1.
        vm.prank(creator);
        escrow.payoutWinners(bountyId, 1);

        assertEq((alice).balance, 5_000_000);
        assertEq((bob).balance, 0);

        // Second batch pays position 2 and scans position 3.
        vm.prank(creator);
        escrow.payoutWinners(bountyId, 2);

        assertEq((alice).balance, 5_000_000);
        assertEq((bob).balance, 3_000_000);

        // The unassigned third position remains in escrow.
        assertEq((address(escrow.treasuryVault())).balance, 2_000_000);
    }

    function testOnlyCreatorCanTriggerPayouts() public {
        uint256 bountyId = _create();
        _submit(bountyId, alice, ALICE_HASH);

        _startReview();
        _shortlist(bountyId, 0);

        vm.prank(creator);
        escrow.assignPrizePosition(bountyId, 0, 1);

        vm.prank(creator);
        vm.warp(block.timestamp + REVIEW_PERIOD);
        escrow.finalizeWinners(bountyId);

        vm.expectRevert(BountyEscrowV2.NotCreator.selector);
        vm.prank(outsider);
        escrow.payoutWinners(bountyId, 3);

        assertEq((alice).balance, 0);
        assertEq((address(escrow.treasuryVault())).balance, REWARD);

        vm.prank(creator);
        escrow.payoutWinners(bountyId, 3);

        assertEq((alice).balance, 5_000_000);
    }

    function testCannotPayTwiceAfterCompletion() public {
        uint256 bountyId = _create();
        _submit(bountyId, alice, ALICE_HASH);

        _startReview();
        _shortlist(bountyId, 0);

        vm.prank(creator);
        escrow.assignPrizePosition(bountyId, 0, 1);

        vm.prank(creator);
        vm.warp(block.timestamp + REVIEW_PERIOD);
        escrow.finalizeWinners(bountyId);

        vm.prank(creator);
        escrow.payoutWinners(bountyId, 3);

        vm.expectRevert(BountyEscrowV2.PayoutsAlreadyComplete.selector);
        vm.prank(creator);
        escrow.payoutWinners(bountyId, 1);

        assertEq((alice).balance, 5_000_000);
    }

    // REFUND AND RECOVERY TESTS

    function testNoSubmissionAllowsFullRefund() public {
        uint256 bountyId = _create();

        vm.warp(block.timestamp + DEADLINE_OFFSET + REVIEW_PERIOD);

        vm.prank(creator);
        escrow.claimRefund(bountyId);

        assertEq((creator).balance, 100_000_000);
        assertEq((address(escrow.treasuryVault())).balance, 0);
    }

    function testNormalRefundReturnsUnawardedPrizes() public {
        uint256 bountyId = _create();

        _submit(bountyId, alice, ALICE_HASH);
        _submit(bountyId, bob, BOB_HASH);

        _startReview();

        _shortlist(bountyId, 0);
        vm.prank(creator);
        escrow.rejectSubmission(bountyId, 1, REJECTION_HASH);

        vm.prank(creator);
        escrow.assignPrizePosition(bountyId, 0, 1);

        vm.prank(creator);
        vm.warp(block.timestamp + REVIEW_PERIOD);
        escrow.finalizeWinners(bountyId);

        vm.prank(creator);
        escrow.payoutWinners(bountyId, 3);

        vm.warp(block.timestamp + REVIEW_PERIOD);

        vm.prank(creator);
        escrow.claimRefund(bountyId);

        assertEq((alice).balance, 5_000_000);
        assertEq((creator).balance, 95_000_000);
        assertEq((address(escrow.treasuryVault())).balance, 0);
    }

    function testCannotRefundBeforeReviewEnds() public {
        uint256 bountyId = _create();

        vm.prank(creator);
        vm.expectRevert(BountyEscrowV2.ReviewPeriodNotEnded.selector);
        escrow.claimRefund(bountyId);
    }

    function testCannotRefundWithUnresolvedSubmissionsWithoutRecovery() public {
        uint256 bountyId = _create();
        _submit(bountyId, alice, ALICE_HASH);

        vm.warp(block.timestamp + DEADLINE_OFFSET + REVIEW_PERIOD);

        vm.prank(creator);
        vm.expectRevert(BountyEscrowV2.AllSubmissionsNotResolved.selector);
        escrow.claimRefund(bountyId);
    }

    function testFuzz_EscrowAccountingNeverExceedsDepositedFunds(uint256 rawWinnerAmount) public {
        uint256 winnerAmount = bound(rawWinnerAmount, 1, REWARD - 1);
        uint256 unawardedAmount = REWARD - winnerAmount;

        uint256[] memory prizes = new uint256[](2);
        prizes[0] = winnerAmount;
        prizes[1] = unawardedAmount;

        uint256 bountyId = _createWithPrizes(prizes);

        uint256 creatorBalanceBefore = (creator).balance;
        uint256 aliceBalanceBefore = (alice).balance;

        _submit(bountyId, alice, ALICE_HASH);
        _startReview();
        _shortlist(bountyId, 0);

        vm.prank(creator);
        escrow.assignPrizePosition(bountyId, 0, 1);

        vm.prank(creator);
        vm.warp(block.timestamp + REVIEW_PERIOD);
        escrow.finalizeWinners(bountyId);

        vm.prank(creator);
        escrow.payoutWinners(bountyId, 2);

        vm.warp(block.timestamp + REVIEW_PERIOD);

        vm.prank(creator);
        escrow.claimRefund(bountyId);

        assertEq((alice).balance - aliceBalanceBefore, winnerAmount, "Winner received incorrect amount");

        assertEq((creator).balance - creatorBalanceBefore, unawardedAmount, "Creator received incorrect refund");

        assertEq((address(escrow.treasuryVault())).balance, 0, "Escrow should be empty");
    }
}
