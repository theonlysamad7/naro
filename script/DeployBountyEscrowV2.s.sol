// SPDX-License-Identifier: MIT
pragma solidity ^0.8.37;

import {console2} from "forge-std/console2.sol";
import {Script} from "forge-std/Script.sol";
import {BountyEscrowV2} from "../src/BountyEscrowV2.sol";

contract DeployBountyEscrowV2 is Script {
    function run() external returns (BountyEscrowV2 escrow) {

        vm.startBroadcast();

        escrow = new BountyEscrowV2();

        vm.stopBroadcast();

        console2.log("BountyEscrowV2:", address(escrow));
        console2.log("TreasuryVault:", address(escrow.treasuryVault()));

    }
}
