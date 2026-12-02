// SPDX-License-Identifier: MIT
pragma solidity ^0.8.37;

import {console2} from "forge-std/console2.sol";
import {Script} from "forge-std/Script.sol";
import {NaroSmartAccountFactory} from "../src/smart-account/NaroSmartAccountFactory.sol";

contract DeployNaroSmartAccountFactory is Script {
    function run() external returns (NaroSmartAccountFactory factory) {
        address escrow = 0xf49757d704FF878A6aDAe22797Cc8D8DEFc4376C;

        vm.startBroadcast();

        factory = new NaroSmartAccountFactory(escrow);

        vm.stopBroadcast();

        console2.log("NaroSmartAccountFactory:", address(factory));
        console2.log("BountyEscrowV2:", escrow);
    }
}
