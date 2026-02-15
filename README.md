# Solana Escrow Program

A secure and efficient escrow program built with Anchor framework on Solana blockchain. This program enables trustless token swaps between two parties using a decentralized escrow mechanism.

## 📋 Overview

This escrow program facilitates peer-to-peer token exchanges where:
- **Maker** deposits tokens into an escrow vault and specifies the amount they want to receive
- **Taker** can accept the escrow by providing the requested tokens and receiving the deposited tokens
- **Maker** can refund their deposit and close the escrow at any time before it's taken

## 🏗️ Program Architecture

### Instructions

The program implements three core instructions:

#### 1. **Make** (`make.rs`)
Creates a new escrow and deposits tokens into a vault.
- Initializes an escrow account with specified parameters
- Transfers maker's tokens to a program-derived vault
- Sets the amount of tokens the maker wants to receive

#### 2. **Take** (`take.rs`)
Allows a taker to accept the escrow and complete the token swap.
- Transfers requested tokens from taker to maker
- Transfers deposited tokens from vault to taker
- Closes the escrow and vault accounts
- Creates Associated Token Accounts (ATAs) if they don't exist

#### 3. **Refund** (`refund.rs`)
Enables the maker to cancel the escrow and retrieve their deposit.
- Returns deposited tokens from vault to maker
- Closes the escrow and vault accounts
- Reclaims rent from closed accounts

### State Management

**Escrow Account** (`state.rs`)
```rust
pub struct Escrow {
    pub seed: u64,           // Unique identifier for the escrow
    pub maker: Pubkey,       // Address of the escrow creator
    pub mint_a: Pubkey,      // Token mint being deposited
    pub mint_b: Pubkey,      // Token mint being requested
    pub receive: u64,        // Amount of mint_b tokens to receive
    pub bump: u8,            // PDA bump seed
}
```

### Error Handling

Custom error types defined in `errors.rs` provide robust validation:

```rust
#[error_code]
pub enum EscrowError {
    #[msg("Invalid amount")]
    InvalidAmount,
    #[msg("Invalid maker")]
    InvalidMaker,
    #[msg("Invalid mint a")]
    InvalidMintA,
    #[msg("Invalid mint b")]
    InvalidMintB,
}
```

**Validation Checks:**
- `InvalidAmount` - Ensures deposit and receive amounts are greater than zero
- Additional constraints enforced through Anchor's `has_one` and account type validation

## 🧪 Tests

The program includes comprehensive test coverage for all instructions and edge cases:

### Test Suite
- ✅ **Setup**: Initializes test environment with maker and taker accounts
- ✅ **Make Instruction**: Tests escrow creation and token deposit
- ✅ **Refund Instruction**: Validates maker can cancel and retrieve tokens
- ✅ **Take Instruction**: Verifies successful token swap between parties

### Test Results

All tests passing successfully:

![Test Results](./assets/tests.png)

**Test Summary:**
- 4 passing tests
- Total execution time: ~12 seconds
- All instructions validated with proper account state verification

## 🚀 Getting Started

### Prerequisites

- Rust 1.70+
- Solana CLI 1.16+
- Anchor Framework 0.29+
- Node.js 16+ and Yarn

### Installation

1. Clone the repository:
```bash
git clone <your-repo-url>
cd escrow
```

2. Install dependencies:
```bash
yarn install
```

3. Build the program:
```bash
anchor build
```

### Running Tests

Execute the test suite:
```bash
anchor test
```

For verbose output:
```bash
anchor test -- --nocapture
```

## 📝 Program Details

- **Program ID**: `L2jAefCrkitnjkkLv1JS8aB4fM2VQdKTDw8hX2Xh5TS`
- **Cluster**: Localnet (configurable in `Anchor.toml`)
- **Framework**: Anchor 0.29+

## 🔑 Key Features

- **Trustless Swaps**: No intermediary required for token exchanges
- **Atomic Operations**: All transfers happen atomically or fail completely
- **Rent Reclamation**: Closed accounts return rent to the maker
- **ATA Management**: Automatically creates Associated Token Accounts when needed
- **Secure PDAs**: Uses Program Derived Addresses for vault security

## 📂 Project Structure

```
escrow/
├── programs/
│   └── escrow/
│       └── src/
│           ├── lib.rs              # Program entry point
│           ├── state.rs            # Escrow state definition
│           ├── errors.rs           # Custom error types
│           └── instructions/
│               ├── mod.rs          # Instruction module exports
│               ├── make.rs         # Make instruction
│               ├── take.rs         # Take instruction
│               └── refund.rs       # Refund instruction
├── tests/
│   └── escrow.ts                   # Comprehensive test suite
├── assets/
│   └── tests.png                   # Test results screenshot
└── Anchor.toml                     # Anchor configuration
```

## 🛠️ Usage Example

```typescript
// Create an escrow
await program.methods
  .make(seed, depositAmount, receiveAmount)
  .accounts({
    maker: makerKeypair.publicKey,
    mintA: mintA,
    mintB: mintB,
    // ... other accounts
  })
  .rpc();

// Take the escrow
await program.methods
  .take()
  .accounts({
    taker: takerKeypair.publicKey,
    maker: makerKeypair.publicKey,
    // ... other accounts
  })
  .rpc();

// Refund the escrow
await program.methods
  .refund()
  .accounts({
    maker: makerKeypair.publicKey,
    // ... other accounts
  })
  .rpc();
```

## 🔒 Security Considerations

- All token transfers are validated and atomic
- PDA-based vault ensures only the program can control deposited tokens
- Proper ownership and signer checks on all instructions
- Account validation prevents unauthorized access

## 📄 License

This project is licensed under the MIT License.

## 👨‍💻 Author

Built as part of the Turbine blockchain development course.

---

**Note**: This program is for educational purposes. Always audit smart contracts before deploying to mainnet.
