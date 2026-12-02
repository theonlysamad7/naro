// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {BountyEscrowV2} from "../src/BountyEscrowV2.sol";

contract RejectingNativeReceiver {
    function submit(BountyEscrowV2 escrow, uint256 bountyId, bytes32 hash) external {
        escrow.submitWork(bountyId, hash);
    }

    receive() external payable {
        revert("NATIVE_TRANSFER_REJECTED");
    }
}

contract ReentrantNativeReceiver {
    address public target;
    bytes public callbackData;
    uint256 public callbackValue;
    bool public attempted;
    bool public reentrySucceeded;

    function submit(BountyEscrowV2 escrow, uint256 bountyId, bytes32 hash) external {
        escrow.submitWork(bountyId, hash);
    }

    function configure(
        address _target,
        bytes calldata _data,
        uint256 _value
    ) external {
        target = _target;
        callbackData = _data;
        callbackValue = _value;
        attempted = false;
        reentrySucceeded = false;
    }

    receive() external payable {
        if (target != address(0) && !attempted) {
            attempted = true;
            (reentrySucceeded,) = target.call{value: callbackValue}(callbackData);
        }
    }
}

contract RejectingNativeCreator {
    function create(
        BountyEscrowV2 escrow,
        uint256 deadline,
        uint256 reviewPeriod,
        uint256[] calldata prizes,
        bytes32 metadataHash
    ) external payable returns (uint256) {
        return escrow.createBounty{value: msg.value}(
            deadline,
            reviewPeriod,
            prizes,
            metadataHash
        );
    }

    function refund(BountyEscrowV2 escrow, uint256 bountyId) external {
        escrow.claimRefund(bountyId);
    }

    receive() external payable {
        revert("REFUND_REJECTED");
    }
}

contract BountyEscrowV2AdversarialTest is Test {
    address constant CREATOR = address(1);
    address constant ALICE = address(2);

    uint256 constant REWARD = 10_000_000;
    uint256 constant DEADLINE_OFFSET = 7 days;
    uint256 constant REVIEW_PERIOD = 2 days;

    bytes32 constant METADATA_HASH = keccak256("adversarial bounty");
    bytes32 constant SUBMISSION_HASH = keccak256("alice work");

    BountyEscrowV2 escrow;

    function setUp() public {
        escrow = new BountyEscrowV2();
        vm.deal(CREATOR, 100_000_000);
    }

    function _createBounty() internal returns (uint256) {
        uint256[] memory prizes = new uint256[](1);
        prizes[0] = REWARD;

        vm.prank(CREATOR);
        return escrow.createBounty{value: REWARD}(
            block.timestamp + DEADLINE_OFFSET,
            REVIEW_PERIOD,
            prizes,
            METADATA_HASH
        );
    }

    function _prepareWinner(address contributor) internal returns (uint256 bountyId) {
        bountyId = _createBounty();

        vm.prank(contributor);
        escrow.submitWork(bountyId, SUBMISSION_HASH);

        vm.warp(block.timestamp + DEADLINE_OFFSET);

        vm.prank(CREATOR);
        escrow.shortlistSubmission(bountyId, 0);

        vm.prank(CREATOR);
        escrow.assignPrizePosition(bountyId, 0, 1);

        vm.warp(block.timestamp + REVIEW_PERIOD);

        vm.prank(CREATOR);
        escrow.finalizeWinners(bountyId);
    }

    function testRejectsIncorrectNativeFunding() public {
        uint256[] memory prizes = new uint256[](1);
        prizes[0] = REWARD;

        vm.prank(CREATOR);
        vm.expectRevert(BountyEscrowV2.IncorrectAmountReceived.selector);
        escrow.createBounty{value: REWARD - 1}(
            block.timestamp + DEADLINE_OFFSET,
            REVIEW_PERIOD,
            prizes,
            METADATA_HASH
        );

        assertEq(escrow.nextBountyId(), 0);
        assertEq(address(escrow.treasuryVault()).balance, 0);
    }

    function testPayoutRevertsWhenWinnerRejectsNativeTransfer() public {
        RejectingNativeReceiver receiver = new RejectingNativeReceiver();
        uint256 bountyId = _prepareWinner(address(receiver));

        vm.expectRevert();
        vm.prank(CREATOR);
        escrow.payoutWinners(bountyId, 1);

        assertEq(address(escrow.treasuryVault()).balance, REWARD);
    }

    function testRefundRevertsWhenCreatorRejectsNativeTransfer() public {
        RejectingNativeCreator rejectingCreator = new RejectingNativeCreator();
        vm.deal(address(rejectingCreator), REWARD);

        uint256[] memory prizes = new uint256[](1);
        prizes[0] = REWARD;

        uint256 bountyId = rejectingCreator.create{value: REWARD}(
            escrow,
            block.timestamp + DEADLINE_OFFSET,
            REVIEW_PERIOD,
            prizes,
            METADATA_HASH
        );

        vm.warp(block.timestamp + DEADLINE_OFFSET + REVIEW_PERIOD);

        vm.expectRevert();
        rejectingCreator.refund(escrow, bountyId);

        assertEq(address(escrow.treasuryVault()).balance, REWARD);
    }

    function testReentrancyAttemptDuringPayoutIsBlocked() public {
        ReentrantNativeReceiver receiver = new ReentrantNativeReceiver();
        vm.deal(address(receiver), 1);

        uint256 bountyId = _prepareWinner(address(receiver));

        uint256[] memory prizes = new uint256[](1);
        prizes[0] = 1;

        bytes memory callbackData = abi.encodeCall(
            escrow.createBounty,
            (
                block.timestamp + DEADLINE_OFFSET,
                REVIEW_PERIOD,
                prizes,
                keccak256("reentrant bounty")
            )
        );

        receiver.configure(address(escrow), callbackData, 1);

        vm.prank(CREATOR);
        escrow.payoutWinners(bountyId, 1);

        assertTrue(receiver.attempted());
        assertFalse(receiver.reentrySucceeded());
        assertEq(address(escrow.treasuryVault()).balance, 0);
        assertEq(address(receiver).balance, REWARD + 1);
        assertEq(escrow.nextBountyId(), 1);
    }
}
