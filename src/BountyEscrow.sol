// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

contract BountyEscrow is ReentrancyGuard {
    using SafeERC20 for IERC20;

    uint256 public constant MAX_REVIEW_DURATION = 30 days;
    uint256 public constant MAX_WINNER_POSITIONS = 100;

    IERC20 public immutable usdc;
    address public platformWallet;
    uint256 public nextBountyId;

    enum BountyStatus {
        Active,
        Completed,
        Refunded
    }

    struct Bounty {
        uint256 id;
        address creator;
        uint256 reward;
        uint256 deadline;
        uint256 initialReviewPeriod;
        uint256 reviewEndsAt;
        uint256 maxReviewDuration;
        uint256 winnerCount;
        uint256 paidWinners;
        uint256 submissionCount;
        uint256 resolvedSubmissions;
        uint256 remainingReward;
        BountyStatus status;
        bytes32 metadataHash;
        bool recoveryApproved;
    }

    struct Submission {
        uint256 id;
        address contributor;
        bytes32 contentHash;
        bytes32 rejectionReasonHash;
        bool resolved;
    }

    mapping(uint256 => Bounty) public bounties;
    mapping(uint256 => Submission[]) private bountySubmissions;
    mapping(uint256 => mapping(address => bool)) public hasSubmitted;
    mapping(uint256 => uint256[]) private prizeAmounts;

    error InvalidUSDC();
    error InvalidPlatformWallet();
    error InvalidReward();
    error InvalidDeadline();
    error InvalidReviewPeriod();
    error InvalidMaximumReviewDuration();
    error InvalidMetadataHash();
    error InvalidWinnerCount();
    error InvalidPrizeAmounts();
    error InvalidExtension();
    error InvalidSubmissionHash();
    error InvalidRejectionReason();
    error BountyNotFound();
    error NotCreator();
    error NotPlatformWallet();
    error BountyNotActive();
    error SubmissionWindowClosed();
    error ReviewPeriodNotStarted();
    error ReviewPeriodEnded();
    error ReviewPeriodNotEnded();
    error CreatorCannotSubmit();
    error AlreadySubmitted();
    error SubmissionNotFound();
    error AlreadyResolved();
    error NoPrizePositionsRemaining();
    error AllSubmissionsNotResolved();
    error WinnerRequired();
    error RecoveryNotRequired();
    error RecoveryAlreadyApproved();
    error IncorrectAmountReceived();

    event BountyCreated(
        uint256 indexed bountyId,
        address indexed creator,
        uint256 reward,
        uint256 deadline,
        uint256 reviewEndsAt,
        uint256 maxReviewDuration,
        uint256 winnerCount,
        bytes32 metadataHash
    );

    event WorkSubmitted(
        uint256 indexed bountyId,
        uint256 indexed submissionId,
        address indexed contributor,
        bytes32 contentHash
    );

    event SubmissionApproved(
        uint256 indexed bountyId,
        uint256 indexed submissionId,
        address indexed contributor,
        uint256 position,
        uint256 amount
    );

    event SubmissionRejected(
        uint256 indexed bountyId,
        uint256 indexed submissionId,
        address indexed contributor,
        bytes32 rejectionReasonHash
    );

    event ReviewPeriodExtended(
        uint256 indexed bountyId,
        uint256 previousDeadline,
        uint256 newDeadline
    );

    event WinnerPaid(
        uint256 indexed bountyId,
        uint256 indexed position,
        uint256 indexed submissionId,
        address contributor,
        uint256 amount
    );

    event BountyRefunded(
        uint256 indexed bountyId,
        address indexed creator,
        uint256 amount
    );

    event RecoveryApproved(
        uint256 indexed bountyId,
        address indexed platformWallet
    );

    event PlatformWalletUpdated(
        address indexed previousWallet,
        address indexed newWallet
    );

    constructor(address _usdc, address _platformWallet) {
        if (_usdc == address(0) || _usdc.code.length == 0) {
            revert InvalidUSDC();
        }

        if (_platformWallet == address(0)) {
            revert InvalidPlatformWallet();
        }

        usdc = IERC20(_usdc);
        platformWallet = _platformWallet;
    }

    /**
     * @notice Create and fund a bounty with fixed prize amounts.
     * @param deadline Submission closing timestamp.
     * @param initialReviewPeriod Initial review duration in seconds.
     * @param _maxReviewDuration Maximum total review duration,
     *        measured from the submission deadline. Cannot exceed 30 days.
     * @param _prizeAmounts Exact reward for each consecutive winner position.
     * @param metadataHash Hash of the off-chain bounty details.
     */
    function createBounty(
        uint256 deadline,
        uint256 initialReviewPeriod,
        uint256 _maxReviewDuration,
        uint256[] calldata _prizeAmounts,
        bytes32 metadataHash
    ) external nonReentrant returns (uint256 bountyId) {
        if (deadline <= block.timestamp) revert InvalidDeadline();

        if (initialReviewPeriod == 0) {
            revert InvalidReviewPeriod();
        }

        if (
            _maxReviewDuration < initialReviewPeriod ||
            _maxReviewDuration > MAX_REVIEW_DURATION
        ) {
            revert InvalidMaximumReviewDuration();
        }

        if (_prizeAmounts.length == 0 ||
            _prizeAmounts.length > MAX_WINNER_POSITIONS) {
            revert InvalidWinnerCount();
        }

        if (metadataHash == bytes32(0)) {
            revert InvalidMetadataHash();
        }

        uint256 reward;

        for (uint256 i = 0; i < _prizeAmounts.length; i++) {
            uint256 amount = _prizeAmounts[i];

            if (amount == 0) revert InvalidPrizeAmounts();

            reward += amount;
        }

        if (reward == 0) revert InvalidReward();

        uint256 reviewEndsAt = deadline + initialReviewPeriod;

        // Also validates maximum deadline arithmetic.
        deadline + _maxReviewDuration;

        bountyId = nextBountyId++;

        Bounty storage bounty = bounties[bountyId];

        bounty.id = bountyId;
        bounty.creator = msg.sender;
        bounty.reward = reward;
        bounty.deadline = deadline;
        bounty.initialReviewPeriod = initialReviewPeriod;
        bounty.reviewEndsAt = reviewEndsAt;
        bounty.maxReviewDuration = _maxReviewDuration;
        bounty.winnerCount = _prizeAmounts.length;
        bounty.remainingReward = reward;
        bounty.status = BountyStatus.Active;
        bounty.metadataHash = metadataHash;

        for (uint256 i = 0; i < _prizeAmounts.length; i++) {
            prizeAmounts[bountyId].push(_prizeAmounts[i]);
        }

        uint256 balanceBefore = usdc.balanceOf(address(this));

        usdc.safeTransferFrom(msg.sender, address(this), reward);

        uint256 received = usdc.balanceOf(address(this)) - balanceBefore;

        if (received != reward) revert IncorrectAmountReceived();

        emit BountyCreated(
            bountyId,
            msg.sender,
            reward,
            deadline,
            reviewEndsAt,
            _maxReviewDuration,
            _prizeAmounts.length,
            metadataHash
        );
    }

    /**
     * @notice Contributors submit before the submission deadline.
     */
    function submitWork(
        uint256 bountyId,
        bytes32 contentHash
    ) external {
        Bounty storage bounty = _getActiveBounty(bountyId);

        if (msg.sender == bounty.creator) revert CreatorCannotSubmit();

        if (block.timestamp >= bounty.deadline) {
            revert SubmissionWindowClosed();
        }

        if (hasSubmitted[bountyId][msg.sender]) {
            revert AlreadySubmitted();
        }

        if (contentHash == bytes32(0)) {
            revert InvalidSubmissionHash();
        }

        uint256 submissionId = bountySubmissions[bountyId].length;

        bountySubmissions[bountyId].push(
            Submission({
                id: submissionId,
                contributor: msg.sender,
                contentHash: contentHash,
                rejectionReasonHash: bytes32(0),
                resolved: false
            })
        );

        hasSubmitted[bountyId][msg.sender] = true;
        bounty.submissionCount++;

        emit WorkSubmitted(
            bountyId,
            submissionId,
            msg.sender,
            contentHash
        );
    }

    /**
     * @notice Extend the review deadline.
     * Can be called multiple times before the current deadline,
     * but never beyond deadline + maxReviewDuration.
     */
    function extendReviewPeriod(
        uint256 bountyId,
        uint256 extensionSeconds
    ) external {
        Bounty storage bounty = _getActiveBounty(bountyId);

        _requireCreator(bounty);

        if (block.timestamp < bounty.deadline) {
            revert ReviewPeriodNotStarted();
        }

        if (block.timestamp >= bounty.reviewEndsAt) {
            revert ReviewPeriodEnded();
        }

        if (extensionSeconds == 0) revert InvalidExtension();

        uint256 newDeadline = bounty.reviewEndsAt + extensionSeconds;
        uint256 maximumDeadline = bounty.deadline + bounty.maxReviewDuration;

        if (newDeadline > maximumDeadline) {
            revert InvalidExtension();
        }

        uint256 previousDeadline = bounty.reviewEndsAt;
        bounty.reviewEndsAt = newDeadline;

        emit ReviewPeriodExtended(
            bountyId,
            previousDeadline,
            newDeadline
        );
    }

    /**
     * @notice Approve a submission and pay the next consecutive prize position.
     * Position assignment cannot be skipped or manually selected.
     */
    function approveSubmission(
        uint256 bountyId,
        uint256 submissionId
    ) external nonReentrant {
        Bounty storage bounty = _getActiveBounty(bountyId);

        _requireCreator(bounty);
        _requireReviewPeriod(bounty);

        if (bounty.paidWinners >= bounty.winnerCount) {
            revert NoPrizePositionsRemaining();
        }

        Submission storage submission = _getSubmission(
            bountyId,
            submissionId
        );

        if (submission.resolved) revert AlreadyResolved();

        uint256 position = bounty.paidWinners;
        uint256 amount = prizeAmounts[bountyId][position];

        submission.resolved = true;
        bounty.resolvedSubmissions++;
        bounty.paidWinners++;
        bounty.remainingReward -= amount;

        usdc.safeTransfer(submission.contributor, amount);

        emit SubmissionApproved(
            bountyId,
            submissionId,
            submission.contributor,
            position + 1,
            amount
        );

        emit WinnerPaid(
            bountyId,
            position + 1,
            submissionId,
            submission.contributor,
            amount
        );
    }

    /**
     * @notice Reject a submission with a reason hash.
     * Full rejection reason is stored off-chain.
     */
    function rejectSubmission(
        uint256 bountyId,
        uint256 submissionId,
        bytes32 rejectionReasonHash
    ) external {
        Bounty storage bounty = _getActiveBounty(bountyId);

        _requireCreator(bounty);
        _requireReviewPeriod(bounty);

        if (rejectionReasonHash == bytes32(0)) {
            revert InvalidRejectionReason();
        }

        Submission storage submission = _getSubmission(
            bountyId,
            submissionId
        );

        if (submission.resolved) revert AlreadyResolved();

        submission.resolved = true;
        submission.rejectionReasonHash = rejectionReasonHash;
        bounty.resolvedSubmissions++;

        emit SubmissionRejected(
            bountyId,
            submissionId,
            submission.contributor,
            rejectionReasonHash
        );
    }

    /**
     * @notice Platform authority approves recovery of locked funds.
     * This function does not transfer or withdraw any tokens.
     */
    function approveRecovery(uint256 bountyId) external {
        Bounty storage bounty = _getActiveBounty(bountyId);

        if (msg.sender != platformWallet) {
            revert NotPlatformWallet();
        }

        if (block.timestamp < bounty.reviewEndsAt) {
            revert ReviewPeriodNotEnded();
        }

        if (bounty.recoveryApproved) {
            revert RecoveryAlreadyApproved();
        }

        bool unresolvedSubmissions =
            bounty.resolvedSubmissions < bounty.submissionCount;

        bool noApprovedWinners =
            bounty.submissionCount > 0 && bounty.paidWinners == 0;

        if (!unresolvedSubmissions && !noApprovedWinners) {
            revert RecoveryNotRequired();
        }

        bounty.recoveryApproved = true;

        emit RecoveryApproved(bountyId, platformWallet);
    }

    /**
     * @notice Creator claims remaining unawarded funds.
     *
     * Normal refund:
     * - Review period has ended.
     * - Every submission is resolved.
     * - If submissions exist, at least one winner was approved.
     *
     * Recovery refund:
     * - Platform has approved recovery.
     * - Creator still personally initiates the refund.
     */
    function claimRefund(uint256 bountyId) external nonReentrant {
        Bounty storage bounty = _getActiveBounty(bountyId);

        _requireCreator(bounty);

        if (block.timestamp < bounty.reviewEndsAt) {
            revert ReviewPeriodNotEnded();
        }

        if (!bounty.recoveryApproved) {
            if (bounty.resolvedSubmissions != bounty.submissionCount) {
                revert AllSubmissionsNotResolved();
            }

            if (
                bounty.submissionCount > 0 &&
                bounty.paidWinners == 0
            ) {
                revert WinnerRequired();
            }
        }

        uint256 refund = bounty.remainingReward;

        bounty.remainingReward = 0;

        bounty.status = refund == 0
            ? BountyStatus.Completed
            : BountyStatus.Refunded;

        if (refund > 0) {
            usdc.safeTransfer(bounty.creator, refund);
        }

        emit BountyRefunded(
            bountyId,
            bounty.creator,
            refund
        );
    }

    /**
     * @notice Current platform authority can replace its own wallet.
     * No escrow funds can be withdrawn through this function.
     */
    function setPlatformWallet(address newWallet) external {
        if (msg.sender != platformWallet) {
            revert NotPlatformWallet();
        }

        if (newWallet == address(0)) {
            revert InvalidPlatformWallet();
        }

        address previousWallet = platformWallet;
        platformWallet = newWallet;

        emit PlatformWalletUpdated(previousWallet, newWallet);
    }

    function getPayoutAmounts(
        uint256 bountyId
    ) external view returns (uint256[] memory) {
        if (bounties[bountyId].creator == address(0)) {
            revert BountyNotFound();
        }

        return prizeAmounts[bountyId];
    }

    function getSubmissionCount(
        uint256 bountyId
    ) external view returns (uint256) {
        if (bounties[bountyId].creator == address(0)) {
            revert BountyNotFound();
        }

        return bountySubmissions[bountyId].length;
    }

    function getSubmission(
        uint256 bountyId,
        uint256 submissionId
    ) external view returns (Submission memory) {
        if (bounties[bountyId].creator == address(0)) {
            revert BountyNotFound();
        }

        return _getSubmission(bountyId, submissionId);
    }

    function _getActiveBounty(
        uint256 bountyId
    ) internal view returns (Bounty storage bounty) {
        bounty = bounties[bountyId];

        if (bounty.creator == address(0)) revert BountyNotFound();

        if (bounty.status != BountyStatus.Active) {
            revert BountyNotActive();
        }
    }

    function _requireCreator(Bounty storage bounty) internal view {
        if (msg.sender != bounty.creator) revert NotCreator();
    }

    function _requireReviewPeriod(Bounty storage bounty) internal view {
        if (block.timestamp < bounty.deadline) {
            revert ReviewPeriodNotStarted();
        }

        if (block.timestamp >= bounty.reviewEndsAt) {
            revert ReviewPeriodEnded();
        }
    }

    function _getSubmission(
        uint256 bountyId,
        uint256 submissionId
    ) internal view returns (Submission storage submission) {
        if (submissionId >= bountySubmissions[bountyId].length) {
            revert SubmissionNotFound();
        }

        submission = bountySubmissions[bountyId][submissionId];
    }
}
