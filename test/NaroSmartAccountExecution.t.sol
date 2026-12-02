// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {BountyEscrowV2} from "../src/BountyEscrowV2.sol";
import {NaroSmartAccount} from "../src/smart-account/NaroSmartAccount.sol";
import {IQorePQC} from "../src/interfaces/IQorePQC.sol";
import {PqcAuth} from "../src/pqc/PqcAuth.sol";

contract NaroSmartAccountExecutionTest is Test {
    address constant PQC_VERIFY =
        0x0000000000000000000000000000000000000a01;
    address constant PQC_KEYS =
        0x0000000000000000000000000000000000000a02;

    address owner = address(0xA11CE);
    address relayer = address(0xBEEF);

    BountyEscrowV2 escrow;
    NaroSmartAccount account;

    bytes signature = hex"123456";

    function setUp() public {
        escrow = new BountyEscrowV2();
        account = new NaroSmartAccount(owner, address(escrow));
        vm.warp(1_800_000_000);
    }

    function _mockRegisteredKey() internal {
        bytes memory publicKey = new bytes(2592);

        vm.mockCall(
            PQC_KEYS,
            abi.encodeCall(IQorePQC.pqcKeyStatus, (owner)),
            abi.encode(true, uint8(1), publicKey, true)
        );
    }

    function _withdrawAction(uint256 amount)
        internal
        pure
        returns (NaroSmartAccount.Action[] memory actions)
    {
        actions = new NaroSmartAccount.Action[](1);

        actions[0] = NaroSmartAccount.Action({
            operation: NaroSmartAccount.Operation.WithdrawToOwner,
            bountyId: 0,
            value1: amount,
            value2: 0,
            bountyDeadline: 0,
            initialReviewPeriod: 0,
            prizeAmounts: new uint256[](0),
            metadataHash: bytes32(0),
            rejectionReasonHash: bytes32(0),
            contentHash: bytes32(0)
        });
    }

    function _mockValidSignature(
        NaroSmartAccount.Action[] memory actions,
        string memory summary,
        uint256 validUntil
    ) internal {
        _mockRegisteredKey();

        bytes memory message = bytes(
            string.concat(
                account.PREFIX(),
                account.textFor(actions, summary, validUntil)
            )
        );

        bytes memory publicKey = new bytes(2592);

        vm.mockCall(
            PQC_VERIFY,
            abi.encodeCall(
                IQorePQC.pqcVerify,
                (publicKey, signature, message)
            ),
            abi.encode(true)
        );
    }

    function testValidAuthorizationExecutesWithdrawal() public {
        uint256 amount = 40 ether;
        uint256 validUntil = block.timestamp + 5 minutes;

        vm.deal(address(account), 100 ether);

        NaroSmartAccount.Action[] memory actions =
            _withdrawAction(amount);

        _mockValidSignature(actions, "Withdraw test funds", validUntil);

        vm.prank(relayer);
        uint256[] memory results = account.execute(
            actions,
            "Withdraw test funds",
            validUntil,
            signature
        );

        assertEq(results.length, 1);
        assertEq(results[0], amount);
        assertEq(owner.balance, amount);
        assertEq(address(account).balance, 60 ether);
        assertEq(account.nonce(), 1);
    }

    function testRejectsInvalidPqcSignature() public {
        uint256 validUntil = block.timestamp + 5 minutes;
        NaroSmartAccount.Action[] memory actions =
            _withdrawAction(10 ether);

        _mockRegisteredKey();

        bytes memory publicKey = new bytes(2592);
        bytes memory message = bytes(
            string.concat(
                account.PREFIX(),
                account.textFor(actions, "Invalid signature", validUntil)
            )
        );

        vm.mockCall(
            PQC_VERIFY,
            abi.encodeCall(
                IQorePQC.pqcVerify,
                (publicKey, signature, message)
            ),
            abi.encode(false)
        );

        vm.expectRevert(
            abi.encodeWithSelector(
                PqcAuth.BadPqcSignature.selector,
                owner
            )
        );

        account.execute(
            actions,
            "Invalid signature",
            validUntil,
            signature
        );

        assertEq(account.nonce(), 0);
    }

    function testRejectsExpiredAuthorization() public {
        NaroSmartAccount.Action[] memory actions =
            _withdrawAction(10 ether);

        vm.expectRevert(
            NaroSmartAccount.AuthorizationExpired.selector
        );

        account.execute(
            actions,
            "Expired authorization",
            block.timestamp,
            signature
        );
    }

    function testRejectsAuthorizationTooFarInFuture() public {
        NaroSmartAccount.Action[] memory actions =
            _withdrawAction(10 ether);

        uint256 validUntil =
            block.timestamp + account.MAX_AUTHORIZATION_LIFETIME() + 1;

        vm.expectRevert(
            NaroSmartAccount.AuthorizationTooFarInFuture.selector
        );

        account.execute(
            actions,
            "Long authorization",
            validUntil,
            signature
        );
    }

    function testRejectsReplayedAuthorization() public {
        uint256 validUntil = block.timestamp + 5 minutes;
        NaroSmartAccount.Action[] memory actions =
            _withdrawAction(10 ether);

        vm.deal(address(account), 20 ether);

        _mockValidSignature(actions, "Replay test", validUntil);

        account.execute(
            actions,
            "Replay test",
            validUntil,
            signature
        );

        assertEq(account.nonce(), 1);

        // The same signature now produces a different message because
        // the account nonce has advanced.
        vm.expectRevert(
            abi.encodeWithSelector(
                PqcAuth.PqcPrecompileUnavailable.selector,
                PQC_VERIFY
            )
        );

        account.execute(
            actions,
            "Replay test",
            validUntil,
            signature
        );

        assertEq(account.nonce(), 1);
        assertEq(owner.balance, 10 ether);
    }

    function testRejectsZeroWithdrawal() public {
        uint256 validUntil = block.timestamp + 5 minutes;
        NaroSmartAccount.Action[] memory actions =
            _withdrawAction(0);

        _mockValidSignature(actions, "Zero withdrawal", validUntil);

        vm.expectRevert(
            NaroSmartAccount.InvalidWithdrawalAmount.selector
        );

        account.execute(
            actions,
            "Zero withdrawal",
            validUntil,
            signature
        );

        assertEq(account.nonce(), 0);
    }

    function testRejectsEmptyActionList() public {
        NaroSmartAccount.Action[] memory actions =
            new NaroSmartAccount.Action[](0);

        vm.expectRevert(NaroSmartAccount.NoActions.selector);

        account.execute(
            actions,
            "Empty action list",
            block.timestamp + 5 minutes,
            signature
        );
    }

    function testRejectsEmptySummary() public {
        NaroSmartAccount.Action[] memory actions =
            _withdrawAction(1 ether);

        vm.expectRevert(
            NaroSmartAccount.InvalidSummary.selector
        );

        account.execute(
            actions,
            "",
            block.timestamp + 5 minutes,
            signature
        );
    }
}
