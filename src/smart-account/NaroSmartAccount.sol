// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {Strings} from "@openzeppelin/contracts/utils/Strings.sol";

import {PqcAuth} from "../pqc/PqcAuth.sol";
import {IBountyEscrowV2} from "../interfaces/IBountyEscrowV2.sol";

/// @title NaroSmartAccount
/// @notice QoreX ML-DSA-87 controlled account for Naro bounty operations.
/// @dev The owner signs an authorization in QoreX. A relayer submits it.
///      The account independently verifies the PQC signature on-chain.
contract NaroSmartAccount is ReentrancyGuard {

    string public constant PREFIX =
        "qorechain-msg-v1|qorechain-diana|";

    uint256 public constant MAX_AUTHORIZATION_LIFETIME = 15 minutes;
    uint256 public constant MAX_ACTIONS = 20;
    uint256 public constant MAX_SUMMARY_LENGTH = 160;

    address public immutable owner;
    IBountyEscrowV2 public immutable escrow;

    uint256 public nonce;

    enum Operation {
        CreateBounty,
        SubmitWork,
        ExtendReviewPeriod,
        ShortlistSubmission,
        RejectSubmission,
        AssignPrizePosition,
        RemovePrizeAssignment,
        FinalizeWinners,
        PayoutWinners,
        ClaimRefund,
        WithdrawToOwner
    }

    /// @notice Typed actions; these are NOT arbitrary target/calldata calls.
    struct Action {
        Operation operation;
        uint256 bountyId;
        uint256 value1;
        uint256 value2;
        uint256 bountyDeadline;
        uint256 initialReviewPeriod;
        uint256[] prizeAmounts;
        bytes32 metadataHash;
        bytes32 rejectionReasonHash;
        bytes32 contentHash;
    }

    event Executed(
        uint256 indexed authorizationNonce,
        bytes32 indexed actionsHash,
        address indexed submitter,
        uint256 actionCount
    );

    event BountyCreatedByAccount(
        uint256 indexed bountyId,
        uint256 reward
    );

    event WithdrawnToOwner(uint256 amount);

    error InvalidOwner();
    error InvalidEscrow();
    error NoActions();
    error TooManyActions();
    error InvalidSummary();
    error AuthorizationExpired();
    error AuthorizationTooFarInFuture();
    error InvalidWithdrawalAmount();
    error NativeTransferFailed();
    error IncorrectNativeValue();
    error InvalidAction();
    error InvalidPrizeList();
    error InvalidPrizeAmount();
    error InvalidBountyMetadata();

    constructor(address owner_, address escrow_) {
        if (owner_ == address(0)) revert InvalidOwner();
        if (escrow_ == address(0) || escrow_.code.length == 0) {
            revert InvalidEscrow();
        }

        owner = owner_;
        escrow = IBountyEscrowV2(escrow_);
    }

    /// @notice Returns the exact text that must be signed through QoreX.
    function textFor(
        Action[] calldata actions,
        string calldata summary,
        uint256 validUntil
    ) public view returns (string memory) {
        return string.concat(
            summary,
            "\n\nNaro account ",
            Strings.toHexString(address(this)),
            "\nnonce ",
            Strings.toString(nonce),
            "\nvalid until ",
            Strings.toString(validUntil),
            "\nactions ",
            Strings.toHexString(
                uint256(keccak256(abi.encode(actions))),
                32
            )
        );
    }

    /// @notice Executes owner-authorized typed actions.
    /// @dev Anyone may submit a valid authorization; the submitter gains no authority.
    function execute(
        Action[] calldata actions,
        string calldata summary,
        uint256 validUntil,
        bytes calldata pqSignature
    ) external payable nonReentrant returns (uint256[] memory results) {
        uint256 count = actions.length;

        if (count == 0) revert NoActions();
        if (count > MAX_ACTIONS) revert TooManyActions();

        uint256 requiredValue;
        for (uint256 i; i < count; ++i) {
            if (actions[i].operation == Operation.CreateBounty) {
                for (uint256 j; j < actions[i].prizeAmounts.length; ++j) {
                    requiredValue += actions[i].prizeAmounts[j];
                }
            }
        }
        if (msg.value != requiredValue) revert IncorrectNativeValue();

        uint256 summaryLength = bytes(summary).length;
        if (summaryLength == 0 || summaryLength > MAX_SUMMARY_LENGTH) {
            revert InvalidSummary();
        }

        if (block.timestamp >= validUntil) {
            revert AuthorizationExpired();
        }

        if (
            validUntil >
            block.timestamp + MAX_AUTHORIZATION_LIFETIME
        ) {
            revert AuthorizationTooFarInFuture();
        }

        bytes memory signedMessage = bytes(
            string.concat(PREFIX, textFor(actions, summary, validUntil))
        );

        PqcAuth.requireSigned(owner, signedMessage, pqSignature);

        uint256 authorizationNonce = nonce;
        nonce = authorizationNonce + 1;

        results = new uint256[](count);

        for (uint256 i; i < count; ++i) {
            results[i] = _executeAction(actions[i]);
        }

        emit Executed(
            authorizationNonce,
            keccak256(abi.encode(actions)),
            msg.sender,
            count
        );
    }

    function _executeAction(Action calldata action)
        internal
        returns (uint256 result)
    {
        if (action.operation == Operation.CreateBounty) {
            return _createBounty(action);
        }

        if (action.operation == Operation.SubmitWork) {
            if (action.contentHash == bytes32(0)) revert InvalidAction();
            escrow.submitWork(action.bountyId, action.contentHash);
            return 0;
        }

        if (action.operation == Operation.ExtendReviewPeriod) {
            escrow.extendReviewPeriod(
                action.bountyId,
                action.value1
            );
            return 0;
        }

        if (action.operation == Operation.ShortlistSubmission) {
            escrow.shortlistSubmission(
                action.bountyId,
                action.value1
            );
            return 0;
        }

        if (action.operation == Operation.RejectSubmission) {
            escrow.rejectSubmission(
                action.bountyId,
                action.value1,
                action.rejectionReasonHash
            );
            return 0;
        }

        if (action.operation == Operation.AssignPrizePosition) {
            escrow.assignPrizePosition(
                action.bountyId,
                action.value1,
                action.value2
            );
            return 0;
        }

        if (action.operation == Operation.RemovePrizeAssignment) {
            escrow.removePrizeAssignment(
                action.bountyId,
                action.value1
            );
            return 0;
        }

        if (action.operation == Operation.FinalizeWinners) {
            escrow.finalizeWinners(action.bountyId);
            return 0;
        }

        if (action.operation == Operation.PayoutWinners) {
            escrow.payoutWinners(
                action.bountyId,
                action.value1
            );
            return 0;
        }

        if (action.operation == Operation.ClaimRefund) {
            escrow.claimRefund(action.bountyId);
            return 0;
        }

        if (action.operation == Operation.WithdrawToOwner) {
            uint256 amount = action.value1;

            if (amount == 0) revert InvalidWithdrawalAmount();

            (bool success,) = payable(owner).call{value: amount}("");
            if (!success) revert NativeTransferFailed();

            emit WithdrawnToOwner(amount);
            return amount;
        }

        revert InvalidAction();
    }

    function _createBounty(Action calldata action)
        internal
        returns (uint256 bountyId)
    {
        uint256 length = action.prizeAmounts.length;

        if (length == 0 || length > 100) {
            revert InvalidPrizeList();
        }

        if (action.metadataHash == bytes32(0)) {
            revert InvalidBountyMetadata();
        }

        uint256 reward;

        for (uint256 i; i < length; ++i) {
            uint256 amount = action.prizeAmounts[i];

            if (amount == 0) revert InvalidPrizeAmount();

            reward += amount;
        }

        bountyId = escrow.createBounty{value: reward}(
            action.bountyDeadline,
            action.initialReviewPeriod,
            action.prizeAmounts,
            action.metadataHash
        );

        emit BountyCreatedByAccount(bountyId, reward);
    }
    receive() external payable {}

}
