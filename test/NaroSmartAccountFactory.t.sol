// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {BountyEscrowV2} from "../src/BountyEscrowV2.sol";
import {NaroSmartAccount} from "../src/smart-account/NaroSmartAccount.sol";
import {NaroSmartAccountFactory} from "../src/smart-account/NaroSmartAccountFactory.sol";
import {IQorePQC} from "../src/interfaces/IQorePQC.sol";

contract NaroSmartAccountFactoryTest is Test {
    address constant PQC_KEYS =
        0x0000000000000000000000000000000000000a02;

    address owner = address(0xA11CE);

    BountyEscrowV2 escrow;
    NaroSmartAccountFactory factory;

    function setUp() public {
        escrow = new BountyEscrowV2();
        factory = new NaroSmartAccountFactory(address(escrow));
    }

    function _mockKeyStatus(
        bool registered,
        uint8 algorithmId,
        bool proven,
        uint256 publicKeyLength
    ) internal {
        bytes memory publicKey = new bytes(publicKeyLength);

        vm.mockCall(
            PQC_KEYS,
            abi.encodeWithSelector(
                IQorePQC.pqcKeyStatus.selector,
                owner
            ),
            abi.encode(
                registered,
                algorithmId,
                publicKey,
                proven
            )
        );
    }

    function testGetAddressIsDeterministic() public view {
        address first = factory.getAddress(owner);
        address second = factory.getAddress(owner);

        assertEq(first, second);
        assertTrue(first != address(0));
    }

    function testCreatesAccountAtPredictedAddress() public {
        _mockKeyStatus(true, 1, true, 2592);

        address predicted = factory.getAddress(owner);
        address deployed = factory.createAccount(owner);

        assertEq(deployed, predicted);
        assertEq(factory.accountOf(owner), predicted);
        assertTrue(deployed.code.length > 0);

        NaroSmartAccount account = NaroSmartAccount(payable(deployed));

        assertEq(account.owner(), owner);
        assertEq(address(account.escrow()), address(escrow));

    }

    function testRepeatedCreationReturnsSameAccount() public {
        _mockKeyStatus(true, 1, true, 2592);

        address first = factory.createAccount(owner);
        address second = factory.createAccount(owner);

        assertEq(first, second);
        assertEq(factory.accountOf(owner), first);
    }

    function testRejectsUnregisteredKey() public {
        _mockKeyStatus(false, 1, false, 0);

        vm.expectRevert(
            NaroSmartAccountFactory.PqcKeyRequired.selector
        );

        factory.createAccount(owner);
    }

    function testRejectsUnprovenKey() public {
        _mockKeyStatus(true, 1, false, 2592);

        vm.expectRevert(
            NaroSmartAccountFactory.PqcKeyRequired.selector
        );

        factory.createAccount(owner);
    }

    function testRejectsWrongAlgorithm() public {
        _mockKeyStatus(true, 2, true, 2592);

        vm.expectRevert(
            NaroSmartAccountFactory.PqcKeyRequired.selector
        );

        factory.createAccount(owner);
    }

    function testRejectsIncorrectPublicKeyLength() public {
        _mockKeyStatus(true, 1, true, 100);

        vm.expectRevert(
            NaroSmartAccountFactory.PqcKeyRequired.selector
        );

        factory.createAccount(owner);
    }

    function testRejectsZeroOwner() public {
        vm.expectRevert(
            NaroSmartAccountFactory.InvalidOwner.selector
        );

        factory.createAccount(address(0));
    }
}
