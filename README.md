# Naro
### Human-powered bounties with post-quantum-aware authorization on QoreChain

Naro is a decentralized bounty platform built on **QoreChain Diana Testnet**. It connects bounty creators with human contributors through funded on-chain rewards, structured submission reviews, and transparent payout rules.

Naro combines a Solidity-based bounty and escrow system with QoreX wallet integration and a post-quantum authorization layer using **ML-DSA-87**.

> **Hackathon:** QoreChain Developer Fest — Build Before Q-Day
> **Category:** Post-Quantum dApp
> **Network:** QoreChain Diana Testnet
> **EVM Chain ID:** 9800

---

## 1. The Problem

Bounty programs help coordinate work across open-source communities, developer ecosystems, research groups, and independent contributors. They allow organizations or individuals to offer rewards in exchange for useful work.

However, many bounty workflows still depend on centralized platforms, informal agreements, and trust between participants.

### Unclear reward custody

A creator may announce a reward without placing it under independently verifiable control. Contributors must trust that the reward exists and will be paid after their work is completed.

This creates uncertainty. A participant may spend hours or days completing a task without strong assurance that the advertised reward is secured.

### Opaque reviews and payouts

Contributors need to know that their submissions have been received and will be evaluated according to a clear process.

Without structured review and payout rules, decisions can become difficult to track. Payments may be delayed, handled manually, or disputed.

### Fragmented coordination

Bounty creation, submission collection, evaluation, and payment are often handled through separate tools. This makes it difficult to follow the full lifecycle of a bounty and independently verify important actions.

### Dependence on conventional account security

Many blockchain applications rely on conventional elliptic-curve cryptography, particularly secp256k1, for account authorization.

The development of sufficiently capable quantum computers could threaten cryptographic systems vulnerable to quantum attacks. This creates a long-term challenge for applications that manage permissions and digital assets.

Applications need ways to explore post-quantum authorization without abandoning the familiar EVM development environment.

### The missing combination

A useful bounty application needs:

- Verifiable reward custody.
- Predictable bounty lifecycle rules.
- Transparent submission and review states.
- Controlled payouts and refunds.
- An accessible EVM application experience.
- An authorization architecture that can incorporate post-quantum cryptography.

## 2. The Solution

Naro brings bounty creation, submissions, reviews, and reward distribution into one application backed by QoreChain smart contracts.

Creators define and fund bounties. Contributors submit work before the deadline. Creators review submissions and assign winning positions. The smart contracts enforce the relevant lifecycle conditions and handle reward distribution and eligible refunds.

Naro combines two complementary layers:

1. **Bounty and financial logic:** Solidity contracts manage bounty creation, reward accounting, submission lifecycle rules, reviews, payouts, and refunds.
2. **Post-quantum-aware authorization:** QoreX integration connects the user's native QoreChain identity with the EVM account and checks the required PQC registration and authorization conditions for supported smart-account operations.

Naro therefore addresses an immediate coordination problem while demonstrating a practical application of QoreChain's post-quantum technology.

---
## 3. How Naro Works

### Create a bounty

A creator connects through QoreX and defines a bounty's metadata, deadline, review period, and prize positions. The application calculates the total reward and submits the creation transaction.

### Secure the reward

The bounty reward is transferred into the contract-controlled treasury and accounted for by the bounty system. The reward is not merely an informal promise to pay.

### Receive submissions

Contributors discover available bounties and submit their work before the deadline. Submissions are associated with the bounty lifecycle for creator review.

### Review submissions

The creator evaluates submissions and assigns winning positions. Contract rules enforce the relevant lifecycle conditions. Rejection actions require a non-zero reason hash.

### Distribute rewards

After the required review and finalization conditions are met, the creator can trigger winner payouts. Payouts support batch processing, and the creator can claim eligible remaining funds through the refund mechanism.

### Apply post-quantum authorization

For supported smart-account operations, Naro checks QoreX account identity, PQC registration, proof-of-possession status, and the applicable EVM authorization window.

---

## 4. How QoreChain Technology Is Used

QoreChain is central to Naro's architecture. Its EVM environment, native account ecosystem, QoreX wallet, and post-quantum capabilities are used in different parts of the application.

### QoreChain Diana Testnet and EVM

Naro's bounty contracts are deployed on QoreChain Diana Testnet.

The EVM environment allows Naro to use familiar development technologies:

- Solidity for smart contracts.
- Foundry for contract compilation, testing, and deployment.
- Viem for EVM interaction.
- Wagmi for wallet and application connectivity.

The Diana EVM chain ID is `9800` (`0x2648`).

### QoreX wallet integration

Naro uses **QoreX as its wallet connector** through the QoreX injected EVM provider.

The application connects to the EVM account exposed by QoreX and accesses the corresponding native QoreChain identity through its security integration.

The application checks that the native and EVM account identities correspond before allowing supported protected operations to proceed.

### ML-DSA-87 post-quantum authorization

Naro integrates **ML-DSA-87**, a post-quantum digital signature algorithm standardized by NIST.

Conventional EVM accounts commonly use secp256k1 signatures. ML-DSA-87 provides a different cryptographic security foundation designed to resist attacks from quantum computers.

Naro's QoreX security integration checks:

1. The QoreX native account and its registered post-quantum public key.
2. The relationship between the native account and the connected EVM account.
3. PQC registration and proof-of-possession status.
4. The state and validity of the EVM authorization window.
5. Remaining transaction capacity and other applicable authorization limits.

The goal is to make post-quantum authorization part of the application's permission model, rather than treating wallet connectivity as the only security requirement.

### EVM Authorization Windows

Naro checks QoreChain EVM Authorization Window status before supported protected operations.

The integration checks whether the authorization window is live and whether it has remaining transaction capacity and validity.

This helps ensure that a connected account is not automatically treated as having unlimited authorization.

### Naro smart-account infrastructure

Naro includes a smart-account implementation and deterministic factory for PQC-enabled owners.

The smart-account layer supports QoreX post-quantum authorization for supported bounty actions.

Its authorization message uses the QoreChain-specific prefix:

`qorechain-msg-v1|qorechain-diana|`

The implementation also applies limits to action batches and authorization lifetimes.

### Why this matters

Naro demonstrates a practical direction for post-quantum-aware dApps:

- Preserve the familiar EVM development environment.
- Use QoreX to connect native and EVM identities.
- Incorporate ML-DSA-87 into supported authorization flows.
- Check scoped authorization before protected smart-account operations.
- Apply these capabilities to a real application with bounty and reward contract state.

---
## 5. Smart Contract Architecture

Naro separates bounty lifecycle logic, treasury custody, and smart-account authorization.

### BountyEscrowV2

The primary bounty contract manages:

- Funded bounty creation.
- Bounty deadlines and review periods.
- Prize positions.
- Submission lifecycle rules.
- Review and finalization conditions.
- Winner payouts.
- Eligible creator refunds.

The contract supports up to 100 winner positions and batched winner payout operations.

### TreasuryVault

The treasury handles the custody and accounting role associated with bounty reward funds. This separates treasury responsibilities from the main bounty lifecycle logic.

### NaroSmartAccount

The smart-account implementation provides the authorization-aware execution layer for supported actions. It integrates with the QoreChain ML-DSA-87 authorization path and applies constraints to action batches and authorization validity.

### NaroSmartAccountFactory

The factory deploys deterministic smart accounts for eligible PQC-enabled owners.

---

## 6. Contract Addresses

All addresses below refer to QoreChain Diana Testnet.

| Contract or token | Address |
|---|---|
| BountyEscrowV2 | `0xf49757d704FF878A6aDAe22797Cc8D8DEFc4376C` |
| TreasuryVault | `0x101019CD2e1747e0b29B864cD9DA1B4f48597F91` |
| NaroSmartAccountFactory | `0xA79BeC430a1ad9570B67d3599Ce4511eB4002a3c` |
| fUSD reward token | `0x97143B771D34ddb9130b807b135Ae675A5a963CA` |

### Network configuration

| Setting | Value |
|---|---|
| Network | QoreChain Diana Testnet |
| Native chain identifier | `qorechain-diana` |
| EVM chain ID | `9800` |
| EVM chain ID (hex) | `0x2648` |
| Native gas token | QOR |
| EVM RPC | `https://evm-testnet.qore.host` |
| Explorer | https://explore.qore.network |
| Reward token | fUSD |
| Token decimals | 6 |

---

## 7. Technology Stack

| Layer | Technology | Purpose |
|---|---|---|
| Frontend | Next.js | Application interface and routing |
| UI | React | Interactive user experience |
| Language | TypeScript | Application logic and type safety |
| Wallet | QoreX injected EVM provider | Wallet connection |
| EVM interaction | Viem | Contract calls and transactions |
| Wallet state | Wagmi | Account and connector state |
| Smart contracts | Solidity | Bounty, treasury, and account logic |
| Development | Foundry | Compilation, deployment, and testing |
| Blockchain | QoreChain Diana | Smart-contract execution |
| Backend/data | Supabase | Application data and server-side operations |

---

## 8. Repository Structure

```text
naro/
├── src/                    # Solidity smart contracts
├── test/                   # Foundry tests
├── script/                 # Deployment scripts
├── lib/                    # Solidity dependencies
├── foundry.toml
└── web/
    ├── src/
    │   ├── app/            # Next.js routes and pages
    │   ├── components/     # Application components
    │   └── lib/            # QoreX, Wagmi, Diana and contract config
    ├── package.json
    └── next.config.ts
```

---
## 9. Run Naro Locally

### Requirements

- Node.js 20 or newer.
- npm.
- Foundry.
- A QoreX wallet configured for QoreChain Diana Testnet.
- Supabase project credentials.

### Clone the repository

```bash
git clone https://github.com/theonlysamad7/naro.git
cd naro
```

### Configure the frontend

Create `web/.env.local`:

```env
NEXT_PUBLIC_SUPABASE_URL=your_supabase_project_url
SUPABASE_SECRET_KEY=your_supabase_secret_key
```

Keep secret keys private. Never commit `.env.local` or expose server-side credentials in client-side code.

### Install dependencies and start the frontend

```bash
cd web
npm install
npm run dev
```

Open `http://localhost:3000`.

For wallet operations, use a compatible QoreX browser environment with a Diana Testnet account configured.

### Build the frontend

```bash
npm run build
```

### Build and test smart contracts

From the repository root:

```bash
forge build
forge test
```

---

## 10. Security and Scope

Naro is a hackathon-stage application deployed on a test network.

Important security distinctions:

- Smart-contract escrow rules provide on-chain enforcement for the bounty lifecycle.
- QoreX wallet connectivity is separate from PQC authorization.
- ML-DSA-87 registration and authorization checks apply to supported protected smart-account flows.
- EVM Authorization Windows are checked as part of the supported authorization path.
- A connected wallet alone does not mean every application action has post-quantum authorization.

The contracts and application should receive independent security review before production deployment or use with real assets.

Diana Testnet assets and deployments are for testing and demonstration, not production financial use.

---

## 11. Hackathon Context

Naro is built for **QoreChain Developer Fest — Build Before Q-Day**.

The project explores how a complete dApp can use QoreChain's EVM environment and post-quantum authorization capabilities in a practical application.

Its QoreChain integration includes:

- Diana Testnet smart-contract deployment.
- QoreX wallet integration.
- ML-DSA-87 post-quantum authorization.
- EVM Authorization Window checks.
- PQC-enabled smart-account infrastructure.

Official event: https://build.qorechain.io/

QoreChain documentation: https://docs.qorechain.io/

---

## 12. Open-Source Dependencies

Naro uses technologies and open-source tools from the QoreChain ecosystem and wider developer community:

- QoreChain for the Diana Testnet and EVM environment.
- QoreX and QoreChain post-quantum authorization infrastructure.
- Foundry for smart-contract development and testing.
- OpenZeppelin Contracts for reusable smart-contract components.
- Next.js, React, TypeScript, Wagmi, and Viem for the frontend and EVM integration.
- Supabase for backend data services.
- QoreSign (`@qorechain/qoresign`) for the QoreX signing integration.

Upstream projects retain their respective licences and copyrights.

---

## 13. Project Links

- **GitHub:** https://github.com/theonlysamad7/naro
- **Live application:** https://naro-blush.vercel.app/
- **QoreChain explorer:** https://explore.qore.network
- **Hackathon:** https://build.qorechain.io/


**Demo video:** Add the video link before submission.

---

## 14. Vision

Naro is built around a simple idea: decentralized work coordination should be transparent, rewards should follow enforceable rules, and application authorization should evolve alongside cryptographic security.

By combining a practical bounty lifecycle with QoreChain's EVM and post-quantum capabilities, Naro demonstrates how existing dApp experiences can begin adopting post-quantum-aware security.

**Naro — Build trust into the work. Secure the value behind it.**
