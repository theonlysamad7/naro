// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {BountyEscrowV2} from "../src/BountyEscrowV2.sol";
import {NaroSmartAccount} from "../src/smart-account/NaroSmartAccount.sol";
import {IQorePQC} from "../src/interfaces/IQorePQC.sol";

contract NaroSmartAccountLifecycleTest is Test {
    address constant PQC_VERIFY =
        0x0000000000000000000000000000000000000a01;
    address constant PQC_KEYS =
        0x0000000000000000000000000000000000000a02;

    address owner = address(0xA11CE);
    address contributor = address(0xBEEF);

    BountyEscrowV2 escrow;
    NaroSmartAccount account;

    bytes signature = hex"123456";

    function setUp() public {
        escrow = new BountyEscrowV2();
        account = new NaroSmartAccount(owner, address(escrow));
        vm.warp(1_800_000_000);
    }

    function _authorizeAndExecute(
        NaroSmartAccount.Action[] memory actions,
        string memory summary
    ) internal returns (uint256[] memory results) {
        uint256 validUntil = block.timestamp + 5 minutes;
        uint256 nativeValue;

        for (uint256 i; i < actions.length; i++) {
            if (
                actions[i].operation ==
                NaroSmartAccount.Operation.CreateBounty
            ) {
                for (
                    uint256 j;
                    j < actions[i].prizeAmounts.length;
                    j++
                ) {
                    nativeValue += actions[i].prizeAmounts[j];
                }
            }
        }

        if (nativeValue > 0) {
            vm.deal(address(this), address(this).balance + nativeValue);
        }

        bytes memory publicKey = new bytes(2592);

        vm.mockCall(
            PQC_KEYS,
            abi.encodeCall(IQorePQC.pqcKeyStatus, (owner)),
            abi.encode(true, uint8(1), publicKey, true)
        );

        bytes memory message = bytes(
            string.concat(
                account.PREFIX(),
                account.textFor(actions, summary, validUntil)
            )
        );

        vm.mockCall(
            PQC_VERIFY,
            abi.encodeCall(
                IQorePQC.pqcVerify,
                (publicKey, signature, message)
            ),
            abi.encode(true)
        );

        return account.execute{value: nativeValue}(
            actions,
            summary,
            validUntil,
            signature
        );
    }

    function _singleAction(
        NaroSmartAccount.Operation operation,
        uint256 bountyId,
        uint256 value1,
        uint256 value2
    ) internal pure returns (NaroSmartAccount.Action[] memory actions) {
        actions = new NaroSmartAccount.Action[](1);

        actions[0] = NaroSmartAccount.Action({
            operation: operation,
            bountyId: bountyId,
            value1: value1,
            value2: value2,
            bountyDeadline: 0,
            initialReviewPeriod: 0,
            prizeAmounts: new uint256[](0),
            metadataHash: bytes32(0),
            rejectionReasonHash: bytes32(0),
            contentHash: bytes32(0)
        });
    }

    function _createBounty(uint256 deadline) internal {
        uint256[] memory prizes = new uint256[](2);
        prizes[0] = 7 ether;
        prizes[1] = 3 ether;

        NaroSmartAccount.Action[] memory actions =
            new NaroSmartAccount.Action[](1);

        actions[0] = NaroSmartAccount.Action({
            operation: NaroSmartAccount.Operation.CreateBounty,
            bountyId: 0,
            value1: 0,
            value2: 0,
            bountyDeadline: deadline,
            initialReviewPeriod: 1 days,
            prizeAmounts: prizes,
            metadataHash: keccak256("lifecycle-bounty"),
            rejectionReasonHash: bytes32(0),
            contentHash: bytes32(0)
        });

        uint256[] memory results =
            _authorizeAndExecute(actions, "Create lifecycle bounty");

        assertEq(results[0], 0);
        assertEq(account.nonce(), 1);
        assertEq(
            address(escrow.treasuryVault()).balance,
            10 ether
        );
    }

    function testCompleteReviewPayoutRefundAndWithdrawalLifecycle() public {
        uint256 deadline = block.timestamp + 7 days;

        // 1. Create and fund the bounty through the smart account.
        _createBounty(deadline);

        // 2. A separate contributor submits before the deadline.
        bytes32 contentHash = keccak256("completed contributor work");

        vm.prank(contributor);
        escrow.submitWork(0, contentHash);

        assertEq(escrow.getSubmissionCount(0), 1);

        BountyEscrowV2.Submission memory submission =
            escrow.getSubmission(0, 0);

        assertEq(submission.contributor, contributor);
        assertEq(
            uint256(submission.status),
            uint256(BountyEscrowV2.SubmissionStatus.Pending)
        );

        // 3. The review period begins at the bounty deadline.
        vm.warp(deadline);

        // 4. Shortlist the submission.
        _authorizeAndExecute(
            _singleAction(
                NaroSmartAccount.Operation.ShortlistSubmission,
                0,
                0,
                0
            ),
            "Shortlist submission"
        );

        // 5. Assign the submission to prize position 1.
        _authorizeAndExecute(
            _singleAction(
                NaroSmartAccount.Operation.AssignPrizePosition,
                0,
                0,
                1
            ),
            "Assign first prize"
        );

        (bool assigned, uint256 assignedSubmission, uint256 amount) =
            escrow.getPositionAssignment(0, 1);

        assertTrue(assigned);
        assertEq(assignedSubmission, 0);
        assertEq(amount, 7 ether);

        // The second prize position intentionally remains unassigned.
        (bool secondAssigned,, uint256 secondAmount) =
            escrow.getPositionAssignment(0, 2);

        assertFalse(secondAssigned);
        assertEq(secondAmount, 3 ether);

        // Wait until the configured one-day review period has ended.
        vm.warp(deadline + 1 days);

        // 6. Finalize the winners.
        _authorizeAndExecute(
            _singleAction(
                NaroSmartAccount.Operation.FinalizeWinners,
                0,
                0,
                0
            ),
            "Finalize winners"
        );

        // 7. Pay position 1 in the first batch.
        _authorizeAndExecute(
            _singleAction(
                NaroSmartAccount.Operation.PayoutWinners,
                0,
                1,
                0
            ),
            "Pay first batch"
        );

        assertEq(contributor.balance, 7 ether);
        assertEq(address(escrow.treasuryVault()).balance, 3 ether);
        assertEq(escrow.nextPayoutPosition(0), 2);

        // Position 2 is unassigned. Process it in the second batch.
        _authorizeAndExecute(
            _singleAction(
                NaroSmartAccount.Operation.PayoutWinners,
                0,
                1,
                0
            ),
            "Complete second payout batch"
        );

        assertEq(escrow.nextPayoutPosition(0), 3);
        assertEq(contributor.balance, 7 ether);
        assertEq(address(escrow.treasuryVault()).balance, 3 ether);

        // 8. Claim the remaining bounty funds.
        vm.warp(deadline + 1 days);

        _authorizeAndExecute(
            _singleAction(
                NaroSmartAccount.Operation.ClaimRefund,
                0,
                0,
                0
            ),
            "Claim remaining bounty funds"
        );

        assertEq(address(account).balance, 3 ether);
        assertEq(address(escrow.treasuryVault()).balance, 0);

        // 9. Withdraw the refunded balance to the account owner.
        _authorizeAndExecute(
            _singleAction(
                NaroSmartAccount.Operation.WithdrawToOwner,
                0,
                3 ether,
                0
            ),
            "Withdraw refunded funds"
        );

        assertEq(owner.balance, 3 ether);
        assertEq(address(account).balance, 0);
        assertEq(account.nonce(), 8);
    }

    function testPqcAuthorizedSmartAccountCanSubmitWork() public {
        uint256 deadline = block.timestamp + 7 days;

        // The EOA owner creates the bounty with native QOR.
        vm.deal(owner, 5 ether);
        vm.prank(owner);

        uint256[] memory prizes = new uint256[](1);
        prizes[0] = 5 ether;

        escrow.createBounty{value: 5 ether}(
            deadline,
            1 days,
            prizes,
            keccak256("submission-test-bounty")
        );

        // The smart account submits through a PQC-authorized action.
        bytes32 contentHash = keccak256("smart-account-work");

        NaroSmartAccount.Action[] memory actions =
            _singleAction(
                NaroSmartAccount.Operation.SubmitWork,
                0,
                0,
                0
            );

        actions[0].contentHash = contentHash;

        _authorizeAndExecute(actions, "Submit work through Naro");

        assertEq(escrow.getSubmissionCount(0), 1);

        BountyEscrowV2.Submission memory submission =
            escrow.getSubmission(0, 0);

        assertEq(submission.contributor, address(account));
        assertEq(submission.contentHash, contentHash);
        assertEq(
            uint256(submission.status),
            uint256(BountyEscrowV2.SubmissionStatus.Pending)
        );

        assertEq(account.nonce(), 1);
    }
}
