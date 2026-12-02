// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {BountyEscrowV2} from "../src/BountyEscrowV2.sol";
import {NaroSmartAccount} from "../src/smart-account/NaroSmartAccount.sol";
import {IQorePQC} from "../src/interfaces/IQorePQC.sol";

contract NaroSmartAccountBountyCreationTest is Test {
    address constant PQC_VERIFY =
        0x0000000000000000000000000000000000000a01;
    address constant PQC_KEYS =
        0x0000000000000000000000000000000000000a02;

    address owner = address(0xA11CE);
    BountyEscrowV2 escrow;
    NaroSmartAccount account;

    bytes signature = hex"123456";

    function setUp() public {
        escrow = new BountyEscrowV2();
        account = new NaroSmartAccount(owner, address(escrow));
        vm.warp(1_800_000_000);
        vm.deal(address(this), 100 ether);
    }

    function _createAction(
        uint256[] memory prizes,
        bytes32 metadataHash
    ) internal view returns (NaroSmartAccount.Action[] memory actions) {
        actions = new NaroSmartAccount.Action[](1);
        actions[0] = NaroSmartAccount.Action({
            operation: NaroSmartAccount.Operation.CreateBounty,
            bountyId: 0,
            value1: 0,
            value2: 0,
            bountyDeadline: block.timestamp + 7 days,
            initialReviewPeriod: 1 days,
            prizeAmounts: prizes,
            metadataHash: metadataHash,
            rejectionReasonHash: bytes32(0),
            contentHash: bytes32(0)
        });
    }

    function _mockValidSignature(
        NaroSmartAccount.Action[] memory actions,
        string memory summary,
        uint256 validUntil
    ) internal {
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
    }

    function testCreatesAndFundsBountyThroughAccount() public {
        uint256[] memory prizes = new uint256[](2);
        prizes[0] = 7 ether;
        prizes[1] = 3 ether;

        bytes32 metadataHash = keccak256("naro-bounty-metadata");
        NaroSmartAccount.Action[] memory actions =
            _createAction(prizes, metadataHash);

        uint256 validUntil = block.timestamp + 5 minutes;
        _mockValidSignature(actions, "Create Naro bounty", validUntil);

        uint256[] memory results = account.execute{value: 10 ether}(
            actions,
            "Create Naro bounty",
            validUntil,
            signature
        );

        assertEq(results.length, 1);
        assertEq(results[0], 0);
        assertEq(account.nonce(), 1);
        assertEq(escrow.nextBountyId(), 1);
        assertEq(address(account).balance, 0);
        assertEq(address(escrow).balance, 0);
        assertEq(address(escrow.treasuryVault()).balance, 10 ether);

        (
            uint256 bountyId,
            address creator,
            uint256 reward,
            ,
            ,
            ,
            ,
            ,
            ,
            ,
            ,
            uint256 remainingReward,
            BountyEscrowV2.BountyStatus status,
            bytes32 storedMetadataHash,
            ,

        ) = escrow.bounties(0);

        assertEq(bountyId, 0);
        assertEq(creator, address(account));
        assertEq(reward, 10 ether);
        assertEq(remainingReward, 10 ether);
        assertEq(
            uint256(status),
            uint256(BountyEscrowV2.BountyStatus.Active)
        );
        assertEq(storedMetadataHash, metadataHash);
    }

    function testRejectsEmptyPrizeList() public {
        uint256[] memory prizes = new uint256[](0);
        NaroSmartAccount.Action[] memory actions =
            _createAction(prizes, keccak256("metadata"));

        uint256 validUntil = block.timestamp + 5 minutes;
        _mockValidSignature(actions, "Empty prizes", validUntil);

        vm.expectRevert(NaroSmartAccount.InvalidPrizeList.selector);
        account.execute(actions, "Empty prizes", validUntil, signature);

        assertEq(account.nonce(), 0);
        assertEq(escrow.nextBountyId(), 0);
    }

    function testRejectsZeroPrizeAmount() public {
        uint256[] memory prizes = new uint256[](2);
        prizes[0] = 5 ether;
        prizes[1] = 0;

        NaroSmartAccount.Action[] memory actions =
            _createAction(prizes, keccak256("metadata"));

        uint256 validUntil = block.timestamp + 5 minutes;
        _mockValidSignature(actions, "Zero prize", validUntil);

        vm.expectRevert(NaroSmartAccount.InvalidPrizeAmount.selector);
        account.execute{value: 5 ether}(actions, "Zero prize", validUntil, signature);

        assertEq(account.nonce(), 0);
        assertEq(escrow.nextBountyId(), 0);
    }

    function testRejectsZeroMetadataHash() public {
        uint256[] memory prizes = new uint256[](1);
        prizes[0] = 5 ether;

        NaroSmartAccount.Action[] memory actions =
            _createAction(prizes, bytes32(0));

        uint256 validUntil = block.timestamp + 5 minutes;
        _mockValidSignature(actions, "Missing metadata", validUntil);

        vm.expectRevert(NaroSmartAccount.InvalidBountyMetadata.selector);
        account.execute{value: 5 ether}(
            actions,
            "Missing metadata",
            validUntil,
            signature
        );

        assertEq(account.nonce(), 0);
        assertEq(escrow.nextBountyId(), 0);
    }

    function testInsufficientFundingRevertsAtomically() public {
        uint256[] memory prizes = new uint256[](1);
        prizes[0] = 10 ether;

        NaroSmartAccount.Action[] memory actions =
            _createAction(prizes, keccak256("metadata"));

        uint256 validUntil = block.timestamp + 5 minutes;
        _mockValidSignature(actions, "Insufficient funding", validUntil);

        vm.expectRevert(NaroSmartAccount.IncorrectNativeValue.selector);
        account.execute{value: 5 ether}(
            actions,
            "Insufficient funding",
            validUntil,
            signature
        );

        assertEq(account.nonce(), 0);
        assertEq(escrow.nextBountyId(), 0);
        assertEq(address(account).balance, 0);
        assertEq(address(escrow.treasuryVault()).balance, 0);
    }
}
