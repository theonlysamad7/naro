// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;



import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {TreasuryVault} from "./TreasuryVault.sol";
contract BountyEscrowV2 is ReentrancyGuard {

    uint256 public constant MAX_WINNER_POSITIONS = 100;

    TreasuryVault public immutable treasuryVault;
    uint256 public nextBountyId;

    enum BountyStatus {
        Active,
        Completed,
        Refunded
    }
    enum SubmissionStatus {
        Pending,
        Shortlisted,
        Rejected
    }

    struct Bounty {
        uint256 id;
        address creator;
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
        BountyStatus status;
        bytes32 metadataHash;
        bool winnersFinalized;
        bool payoutsComplete;
    }

    struct Submission {
        uint256 id;
        address contributor;
        bytes32 contentHash;
        bytes32 rejectionReasonHash;
        SubmissionStatus status;
        uint256 assignedPosition;
    }

    mapping(uint256 => Bounty) public bounties;
    mapping(uint256 => Submission[]) private bountySubmissions;
    mapping(uint256 => mapping(address => bool)) public hasSubmitted;
    mapping(uint256 => uint256[]) private prizeAmounts;
    mapping(uint256 => mapping(uint256 => uint256)) private positionSubmissionPlusOne;

    mapping(uint256 => uint256) public nextPayoutPosition;

    error InvalidReward();
    error InvalidDeadline();
    error InvalidReviewPeriod();
    error InvalidMetadataHash();
    error InvalidWinnerCount();
    error InvalidPrizeAmounts();
    error InvalidExtension();
    error InvalidSubmissionHash();
    error InvalidRejectionReason();
    error InvalidPosition();
    error InvalidPayoutBatchSize();
    error BountyNotFound();
    error NotCreator();
    error BountyNotActive();
    error SubmissionWindowClosed();
    error ReviewPeriodNotStarted();
    error ReviewPeriodEnded();
    error ReviewPeriodNotEnded();
    error CreatorCannotSubmit();
    error AlreadySubmitted();
    error SubmissionNotFound();
    error AlreadyResolved();
    error SubmissionNotShortlisted();
    error AssignmentUnchanged();
    error AllSubmissionsNotResolved();
    error WinnersAlreadyFinalized();
    error WinnersNotFinalized();
    error PayoutsAlreadyComplete();
    error PayoutsNotComplete();
    error IncorrectAmountReceived();

    event BountyCreated(
        uint256 indexed bountyId,
        address indexed creator,
        uint256 reward,
        uint256 deadline,
        uint256 reviewEndsAt,
        uint256 winnerCount,
        bytes32 metadataHash
    );

    event WorkSubmitted(
        uint256 indexed bountyId, uint256 indexed submissionId, address indexed contributor, bytes32 contentHash
    );

    event SubmissionShortlisted(uint256 indexed bountyId, uint256 indexed submissionId, address indexed contributor);

    event SubmissionRejected(
        uint256 indexed bountyId, uint256 indexed submissionId, address indexed contributor, bytes32 rejectionReasonHash
    );

    event PrizePositionAssigned(
        uint256 indexed bountyId, uint256 indexed submissionId, uint256 indexed position, uint256 amount
    );

    event PrizePositionUnassigned(uint256 indexed bountyId, uint256 indexed submissionId, uint256 indexed position);

    event WinnersFinalized(uint256 indexed bountyId, uint256 winnerCount);

    event WinnerPaid(
        uint256 indexed bountyId,
        uint256 indexed position,
        uint256 indexed submissionId,
        address contributor,
        uint256 amount
    );

    event PayoutsCompleted(uint256 indexed bountyId);

    event ReviewPeriodExtended(uint256 indexed bountyId, uint256 previousDeadline, uint256 newDeadline);

    event BountyRefunded(uint256 indexed bountyId, address indexed creator, uint256 amount);
constructor() {
        treasuryVault = new TreasuryVault(address(this));
    }

    // BOUNTY CREATION AND FUNDING

    function createBounty(
        uint256 deadline,
        uint256 initialReviewPeriod,
        uint256[] calldata _prizeAmounts,
        bytes32 metadataHash
    ) external payable nonReentrant returns (uint256 bountyId) {
        if (deadline <= block.timestamp) revert InvalidDeadline();
        if (initialReviewPeriod == 0) revert InvalidReviewPeriod();

        if (_prizeAmounts.length == 0 || _prizeAmounts.length > MAX_WINNER_POSITIONS) revert InvalidWinnerCount();

        if (metadataHash == bytes32(0)) revert InvalidMetadataHash();

        uint256 reward = 0;
        for (uint256 i; i < _prizeAmounts.length; ++i) {
            if (_prizeAmounts[i] == 0) revert InvalidPrizeAmounts();
            reward += _prizeAmounts[i];
        }

        if (reward == 0) revert InvalidReward();

        bountyId = nextBountyId++;
        Bounty storage bounty = bounties[bountyId];

        bounty.id = bountyId;
        bounty.creator = msg.sender;
        bounty.reward = reward;
        bounty.deadline = deadline;
        bounty.initialReviewPeriod = initialReviewPeriod;
        bounty.reviewEndsAt = deadline + initialReviewPeriod;
        bounty.winnerCount = _prizeAmounts.length;
        bounty.remainingReward = reward;
        bounty.status = BountyStatus.Active;
        bounty.metadataHash = metadataHash;

        for (uint256 i; i < _prizeAmounts.length; ++i) {
            prizeAmounts[bountyId].push(_prizeAmounts[i]);
        }

        if (msg.value != reward) revert IncorrectAmountReceived();

        treasuryVault.deposit{value: reward}();

        emit BountyCreated(
            bountyId,
            msg.sender,
            reward,
            deadline,
            bounty.reviewEndsAt,
            _prizeAmounts.length,
            metadataHash
        );
    }

    // SUBMISSIONS

    function submitWork(uint256 bountyId, bytes32 contentHash) external {
        Bounty storage bounty = _getActiveBounty(bountyId);

        if (msg.sender == bounty.creator) revert CreatorCannotSubmit();
        if (block.timestamp >= bounty.deadline) revert SubmissionWindowClosed();
        if (hasSubmitted[bountyId][msg.sender]) revert AlreadySubmitted();
        if (contentHash == bytes32(0)) revert InvalidSubmissionHash();

        uint256 submissionId = bountySubmissions[bountyId].length;

        bountySubmissions[bountyId].push(
            Submission({
                id: submissionId,
                contributor: msg.sender,
                contentHash: contentHash,
                rejectionReasonHash: bytes32(0),
                status: SubmissionStatus.Pending,
                assignedPosition: 0
            })
        );

        hasSubmitted[bountyId][msg.sender] = true;
        bounty.submissionCount++;

        emit WorkSubmitted(bountyId, submissionId, msg.sender, contentHash);
    }

    // REVIEW PERIOD

    function extendReviewPeriod(uint256 bountyId, uint256 extensionSeconds) external {
        Bounty storage bounty = _getActiveBounty(bountyId);
        _requireCreator(bounty);

        if (block.timestamp < bounty.deadline) revert ReviewPeriodNotStarted();
        if (block.timestamp >= bounty.reviewEndsAt) revert ReviewPeriodEnded();
        if (extensionSeconds == 0) revert InvalidExtension();

        uint256 newDeadline = bounty.reviewEndsAt + extensionSeconds;
        uint256 previousDeadline = bounty.reviewEndsAt;
        bounty.reviewEndsAt = newDeadline;

        emit ReviewPeriodExtended(bountyId, previousDeadline, newDeadline);
    }

    // SHORTLISTING AND REJECTION

    function shortlistSubmission(uint256 bountyId, uint256 submissionId) external {
        Bounty storage bounty = _getActiveBounty(bountyId);
        _requireCreator(bounty);
        _requireReviewPeriod(bounty);

        Submission storage submission = _getSubmission(bountyId, submissionId);
        if (submission.status != SubmissionStatus.Pending) revert AlreadyResolved();

        submission.status = SubmissionStatus.Shortlisted;
        bounty.resolvedSubmissions++;

        emit SubmissionShortlisted(bountyId, submissionId, submission.contributor);
    }

    function rejectSubmission(uint256 bountyId, uint256 submissionId, bytes32 rejectionReasonHash) external {
        Bounty storage bounty = _getActiveBounty(bountyId);
        _requireCreator(bounty);
        _requireReviewPeriod(bounty);

        if (rejectionReasonHash == bytes32(0)) revert InvalidRejectionReason();

        Submission storage submission = _getSubmission(bountyId, submissionId);
        if (submission.status == SubmissionStatus.Rejected) revert AlreadyResolved();

        if (submission.assignedPosition != 0) {
            uint256 oldPosition = submission.assignedPosition;
            delete positionSubmissionPlusOne[bountyId][oldPosition];
            submission.assignedPosition = 0;
            bounty.assignedWinnerCount--;

            emit PrizePositionUnassigned(bountyId, submissionId, oldPosition);
        }

        if (submission.status == SubmissionStatus.Pending) {
            bounty.resolvedSubmissions++;
        }

        submission.status = SubmissionStatus.Rejected;
        submission.rejectionReasonHash = rejectionReasonHash;

        emit SubmissionRejected(bountyId, submissionId, submission.contributor, rejectionReasonHash);
    }

    // EDITABLE PRIZE ASSIGNMENTS

    function assignPrizePosition(uint256 bountyId, uint256 submissionId, uint256 position) external {
        Bounty storage bounty = _getActiveBounty(bountyId);
        _requireCreator(bounty);
        _requireReviewPeriod(bounty);

        if (bounty.winnersFinalized) revert WinnersAlreadyFinalized();
        if (position == 0 || position > bounty.winnerCount) {
            revert InvalidPosition();
        }

        Submission storage submission = _getSubmission(bountyId, submissionId);

        if (submission.status != SubmissionStatus.Shortlisted) {
            revert SubmissionNotShortlisted();
        }

        uint256 oldPosition = submission.assignedPosition;
        if (oldPosition == position) revert AssignmentUnchanged();

        // Displace the current occupant, leaving them shortlisted.
        uint256 occupantPlusOne = positionSubmissionPlusOne[bountyId][position];

        if (occupantPlusOne != 0) {
            uint256 displacedId = occupantPlusOne - 1;
            Submission storage displaced = bountySubmissions[bountyId][displacedId];

            displaced.assignedPosition = 0;
            bounty.assignedWinnerCount--;

            emit PrizePositionUnassigned(bountyId, displacedId, position);
        }

        // Remove this submission from its previous position.
        if (oldPosition != 0) {
            delete positionSubmissionPlusOne[bountyId][oldPosition];
            bounty.assignedWinnerCount--;

            emit PrizePositionUnassigned(bountyId, submissionId, oldPosition);
        }

        positionSubmissionPlusOne[bountyId][position] = submissionId + 1;
        submission.assignedPosition = position;
        bounty.assignedWinnerCount++;

        emit PrizePositionAssigned(bountyId, submissionId, position, prizeAmounts[bountyId][position - 1]);
    }

    function removePrizeAssignment(uint256 bountyId, uint256 submissionId) external {
        Bounty storage bounty = _getActiveBounty(bountyId);
        _requireCreator(bounty);
        _requireReviewPeriod(bounty);

        if (bounty.winnersFinalized) revert WinnersAlreadyFinalized();

        Submission storage submission = _getSubmission(bountyId, submissionId);

        if (submission.status != SubmissionStatus.Shortlisted) {
            revert SubmissionNotShortlisted();
        }

        uint256 position = submission.assignedPosition;
        if (position == 0) revert AssignmentUnchanged();

        delete positionSubmissionPlusOne[bountyId][position];
        submission.assignedPosition = 0;
        bounty.assignedWinnerCount--;

        emit PrizePositionUnassigned(bountyId, submissionId, position);
    }

    // WINNER FINALISATION

    function finalizeWinners(uint256 bountyId) external {
        Bounty storage bounty = _getActiveBounty(bountyId);
        _requireCreator(bounty);

        if (block.timestamp < bounty.reviewEndsAt) revert ReviewPeriodNotEnded();
        if (bounty.winnersFinalized) revert WinnersAlreadyFinalized();

        if (bounty.resolvedSubmissions != bounty.submissionCount) {
            revert AllSubmissionsNotResolved();
        }

        bounty.winnersFinalized = true;
        nextPayoutPosition[bountyId] = 1;

        // With no assigned winners, there are no payouts to process.
        if (bounty.assignedWinnerCount == 0) {
            bounty.payoutsComplete = true;
            emit PayoutsCompleted(bountyId);
        }

        emit WinnersFinalized(bountyId, bounty.assignedWinnerCount);
    }

    // WINNER PAYOUTS

    /**
     * Only the bounty creator can trigger payouts after finalisation.
     * maxPositions limits the number of prize positions processed per call.
     */
    function payoutWinners(uint256 bountyId, uint256 maxPositions) external nonReentrant {
        Bounty storage bounty = _getActiveBounty(bountyId);
        _requireCreator(bounty);

        if (!bounty.winnersFinalized) revert WinnersNotFinalized();
        if (bounty.payoutsComplete) revert PayoutsAlreadyComplete();
        if (maxPositions == 0) revert InvalidPayoutBatchSize();

        uint256 position = nextPayoutPosition[bountyId];
        uint256 processed = 0;

        while (position <= bounty.winnerCount && processed < maxPositions) {
            uint256 nextPosition = position + 1;

            // Update payout progress before any external token transfer.
            nextPayoutPosition[bountyId] = nextPosition;

            if (nextPosition > bounty.winnerCount) {
                bounty.payoutsComplete = true;
                emit PayoutsCompleted(bountyId);
            }

            uint256 submissionPlusOne = positionSubmissionPlusOne[bountyId][position];

            if (submissionPlusOne != 0) {
                uint256 submissionId = submissionPlusOne - 1;
                Submission storage submission = bountySubmissions[bountyId][submissionId];

                uint256 amount = prizeAmounts[bountyId][position - 1];

                bounty.remainingReward -= amount;
                bounty.paidWinners++;

                emit WinnerPaid(bountyId, position, submissionId, submission.contributor, amount);

                treasuryVault.release(submission.contributor, amount);
            }

            position = nextPosition;
            processed++;
        }
    }

    // REFUNDS

    function claimRefund(uint256 bountyId) external nonReentrant {
        Bounty storage bounty = _getActiveBounty(bountyId);
        _requireCreator(bounty);

        if (block.timestamp < bounty.reviewEndsAt) revert ReviewPeriodNotEnded();

        // If submissions exist, every submission must be resolved and
        // finalization must be complete before the creator can reclaim funds.
        if (bounty.submissionCount > 0) {
            if (bounty.resolvedSubmissions != bounty.submissionCount) {
                revert AllSubmissionsNotResolved();
            }
            if (!bounty.winnersFinalized) revert WinnersNotFinalized();
            if (!bounty.payoutsComplete) revert PayoutsNotComplete();
        }

        uint256 refund = bounty.remainingReward;
        bounty.remainingReward = 0;
        bounty.status = refund == 0 ? BountyStatus.Completed : BountyStatus.Refunded;

        emit BountyRefunded(bountyId, bounty.creator, refund);

        if (refund > 0) {
            treasuryVault.release(bounty.creator, refund);
        }
    }

    // GETTERS

    function getPayoutAmounts(uint256 bountyId) external view returns (uint256[] memory) {
        if (bounties[bountyId].creator == address(0)) {
            revert BountyNotFound();
        }

        return prizeAmounts[bountyId];
    }

    function getSubmissionCount(uint256 bountyId) external view returns (uint256) {
        if (bounties[bountyId].creator == address(0)) {
            revert BountyNotFound();
        }

        return bountySubmissions[bountyId].length;
    }

    function getSubmission(uint256 bountyId, uint256 submissionId) external view returns (Submission memory) {
        if (bounties[bountyId].creator == address(0)) {
            revert BountyNotFound();
        }

        return _getSubmission(bountyId, submissionId);
    }

    function getPositionAssignment(uint256 bountyId, uint256 position)
        external
        view
        returns (bool assigned, uint256 submissionId, uint256 amount)
    {
        if (bounties[bountyId].creator == address(0)) {
            revert BountyNotFound();
        }

        if (position == 0 || position > bounties[bountyId].winnerCount) {
            revert InvalidPosition();
        }

        uint256 submissionPlusOne = positionSubmissionPlusOne[bountyId][position];

        if (submissionPlusOne == 0) {
            return (false, 0, prizeAmounts[bountyId][position - 1]);
        }

        return (true, submissionPlusOne - 1, prizeAmounts[bountyId][position - 1]);
    }

    // INTERNAL HELPERS

    function _getActiveBounty(uint256 bountyId) internal view returns (Bounty storage bounty) {
        bounty = bounties[bountyId];

        if (bounty.creator == address(0)) revert BountyNotFound();
        if (bounty.status != BountyStatus.Active) revert BountyNotActive();
    }

    function _requireCreator(Bounty storage bounty) internal view {
        if (msg.sender != bounty.creator) revert NotCreator();
    }

    function _requireReviewPeriod(Bounty storage bounty) internal view {
        if (block.timestamp < bounty.deadline) revert ReviewPeriodNotStarted();
    }

    function _getSubmission(uint256 bountyId, uint256 submissionId)
        internal
        view
        returns (Submission storage submission)
    {
        if (submissionId >= bountySubmissions[bountyId].length) {
            revert SubmissionNotFound();
        }

        submission = bountySubmissions[bountyId][submissionId];
    }
}
