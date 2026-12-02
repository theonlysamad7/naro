// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IQorePQC} from "../interfaces/IQorePQC.sol";

library PqcAuth {
    address internal constant PQC_VERIFY =
        0x0000000000000000000000000000000000000a01;

    address internal constant PQC_KEYS =
        0x0000000000000000000000000000000000000a02;

    uint8 internal constant ML_DSA_87 = 1;

    error PqcKeyNotRegistered(address account);
    error PqcKeyNotProven(address account);
    error NotMlDsa87(address account, uint8 algorithmId);
    error BadPqcSignature(address account);
    error PqcPrecompileUnavailable(address precompile);

    function isQuantumSafe(address account) internal view returns (bool) {
        (bool success, bytes memory result) = PQC_KEYS.staticcall(
            abi.encodeCall(IQorePQC.pqcKeyStatus, (account))
        );

        if (!success || result.length == 0) {
            return false;
        }

        (
            bool registered,
            uint8 algorithmId,
            bytes memory publicKey,
            bool proven
        ) = abi.decode(result, (bool, uint8, bytes, bool));

        return registered
            && algorithmId == ML_DSA_87
            && publicKey.length == 2592
            && proven;
    }

    function requireSigned(
        address account,
        bytes memory message,
        bytes calldata signature
    ) internal view {
        (bool statusSuccess, bytes memory statusResult) =
            PQC_KEYS.staticcall(
                abi.encodeCall(IQorePQC.pqcKeyStatus, (account))
            );

        if (!statusSuccess || statusResult.length == 0) {
            revert PqcPrecompileUnavailable(PQC_KEYS);
        }

        (
            bool registered,
            uint8 algorithmId,
            bytes memory publicKey,
            bool proven
        ) = abi.decode(
            statusResult,
            (bool, uint8, bytes, bool)
        );

        if (!registered || publicKey.length == 0) {
            revert PqcKeyNotRegistered(account);
        }

        if (algorithmId != ML_DSA_87) {
            revert NotMlDsa87(account, algorithmId);
        }

        if (!proven || publicKey.length != 2592) {
            revert PqcKeyNotProven(account);
        }

        (bool verifySuccess, bytes memory verifyResult) =
            PQC_VERIFY.staticcall(
                abi.encodeCall(
                    IQorePQC.pqcVerify,
                    (publicKey, signature, message)
                )
            );

        if (!verifySuccess || verifyResult.length < 32) {
            revert PqcPrecompileUnavailable(PQC_VERIFY);
        }

        if (!abi.decode(verifyResult, (bool))) {
            revert BadPqcSignature(account);
        }
    }
}
