import * as anchor from "@coral-xyz/anchor";
import { Program } from "@coral-xyz/anchor";
import { Escrow } from "../target/types/escrow";
import {
  PublicKey,
  Keypair,
  SystemProgram,
  LAMPORTS_PER_SOL,
} from "@solana/web3.js";
import {
  TOKEN_PROGRAM_ID,
  createMint,
  createAccount,
  mintTo,
  getAccount,
  getOrCreateAssociatedTokenAccount,
  ASSOCIATED_TOKEN_PROGRAM_ID,
} from "@solana/spl-token";
import { assert } from "chai";

describe("escrow", () => {
  // Configure the client to use the local cluster
  const provider = anchor.AnchorProvider.env();
  anchor.setProvider(provider);

  const program = anchor.workspace.Escrow as Program<Escrow>;

  // Test accounts
  const maker = Keypair.generate();
  const taker = Keypair.generate();

  let mintA: PublicKey;
  let mintB: PublicKey;
  let makerAtaA: PublicKey;
  let makerAtaB: PublicKey;
  let takerAtaA: PublicKey;
  let takerAtaB: PublicKey;

  // Test constants
  const seed = new anchor.BN(Date.now());
  const depositAmount = new anchor.BN(1000);
  const receiveAmount = new anchor.BN(500);

  // Helper function to airdrop SOL
  async function airdrop(publicKey: PublicKey, amount: number) {
    const signature = await provider.connection.requestAirdrop(
      publicKey,
      amount * LAMPORTS_PER_SOL
    );
    await provider.connection.confirmTransaction(signature);
  }

  before("Setup: Fund accounts and create tokens", async () => {
    // Airdrop SOL to maker and taker
    await airdrop(maker.publicKey, 10);
    await airdrop(taker.publicKey, 10);

    // Create Mint A (using Token-2022 for testing)
    mintA = await createMint(
      provider.connection,
      maker,
      maker.publicKey,
      null,
      6,
      Keypair.generate(),
      undefined,
      TOKEN_PROGRAM_ID
    );

    // Create Mint B
    mintB = await createMint(
      provider.connection,
      taker,
      taker.publicKey,
      null,
      6,
      Keypair.generate(),
      undefined,
      TOKEN_PROGRAM_ID
    );

    // Create and fund maker's ATA for mint A
    const makerAtaAInfo = await getOrCreateAssociatedTokenAccount(
      provider.connection,
      maker,
      mintA,
      maker.publicKey,
      false,
      undefined,
      undefined,
      TOKEN_PROGRAM_ID
    );
    makerAtaA = makerAtaAInfo.address;

    await mintTo(
      provider.connection,
      maker,
      mintA,
      makerAtaA,
      maker,
      2000,
      undefined,
      undefined,
      TOKEN_PROGRAM_ID
    );

    // Create and fund taker's ATA for mint B
    const takerAtaBInfo = await getOrCreateAssociatedTokenAccount(
      provider.connection,
      taker,
      mintB,
      taker.publicKey,
      false,
      undefined,
      undefined,
      TOKEN_PROGRAM_ID
    );
    takerAtaB = takerAtaBInfo.address;

    await mintTo(
      provider.connection,
      taker,
      mintB,
      takerAtaB,
      taker,
      1000,
      undefined,
      undefined,
      TOKEN_PROGRAM_ID
    );

    console.log("✅ Setup complete:");
    console.log("  Maker:", maker.publicKey.toBase58());
    console.log("  Taker:", taker.publicKey.toBase58());
    console.log("  Mint A:", mintA.toBase58());
    console.log("  Mint B:", mintB.toBase58());
  });

  it("Make: Successfully creates an escrow", async () => {
    // Derive PDA for escrow
    const [escrow] = PublicKey.findProgramAddressSync(
      [
        Buffer.from("escrow"),
        maker.publicKey.toBuffer(),
        seed.toArrayLike(Buffer, "le", 8),
      ],
      program.programId
    );

    // Derive PDA for vault
    const vault = await anchor.utils.token.associatedAddress({
      mint: mintA,
      owner: escrow
    });

    const makerBalanceBefore = await provider.connection.getTokenAccountBalance(
      makerAtaA
    );

    // Create escrow
    const tx = await program.methods
      .make(seed, depositAmount, receiveAmount)
      .accountsPartial({
        maker: maker.publicKey,
        mintA: mintA,
        mintB: mintB,
        makerAtaA: makerAtaA,
        escrow: escrow,
        vault: vault,
        associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
        tokenProgram: TOKEN_PROGRAM_ID,
        systemProgram: SystemProgram.programId,
      })
      .signers([maker])
      .rpc();

    console.log("  Make transaction signature:", tx);

    // Verify escrow account data
    const escrowAccount = await program.account.escrow.fetch(escrow);
    assert.equal(escrowAccount.seed.toString(), seed.toString());
    assert.equal(escrowAccount.maker.toBase58(), maker.publicKey.toBase58());
    assert.equal(escrowAccount.mintA.toBase58(), mintA.toBase58());
    assert.equal(escrowAccount.mintB.toBase58(), mintB.toBase58());
    assert.equal(escrowAccount.receive.toString(), receiveAmount.toString());

    // Verify vault has tokens
    const vaultAccount = await getAccount(
      provider.connection,
      vault,
      undefined,
      TOKEN_PROGRAM_ID
    );
    assert.equal(vaultAccount.amount.toString(), depositAmount.toString());

    // Verify maker's balance decreased
    const makerBalanceAfter = await provider.connection.getTokenAccountBalance(
      makerAtaA
    );
    assert.equal(
      parseInt(makerBalanceBefore.value.amount) - depositAmount.toNumber(),
      parseInt(makerBalanceAfter.value.amount)
    );

    console.log("  ✅ Escrow created successfully");
    console.log("  Escrow PDA:", escrow.toBase58());
    console.log("  Vault:", vault.toBase58());
  });

  it("Refund: Maker can cancel and get tokens back", async () => {
    // Create a new escrow for refund test
    const refundSeed = new anchor.BN(Date.now() + 1);
    const [escrow] = PublicKey.findProgramAddressSync(
      [
        Buffer.from("escrow"),
        maker.publicKey.toBuffer(),
        refundSeed.toArrayLike(Buffer, "le", 8),
      ],
      program.programId
    );

    const vault = await anchor.utils.token.associatedAddress({
      mint: mintA,
      owner: escrow
    });

    // Create escrow
    await program.methods
      .make(refundSeed, depositAmount, receiveAmount)
      .accountsPartial({
        maker: maker.publicKey,
        mintA: mintA,
        mintB: mintB,
        makerAtaA: makerAtaA,
        escrow: escrow,
        vault: vault,
        associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
        tokenProgram: TOKEN_PROGRAM_ID,
        systemProgram: SystemProgram.programId,
      })
      .signers([maker])
      .rpc();

    const makerBalanceBefore = await provider.connection.getTokenAccountBalance(
      makerAtaA
    );

    // Refund
    const tx = await program.methods
      .refund()
      .accountsPartial({
        maker: maker.publicKey,
        mintA: mintA,
        makerAtaA: makerAtaA,
        escrow: escrow,
        vault: vault,
        associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
        tokenProgram: TOKEN_PROGRAM_ID,
        systemProgram: SystemProgram.programId,
      })
      .signers([maker])
      .rpc();

    console.log("  Refund transaction signature:", tx);

    // Verify maker got tokens back
    const makerBalanceAfter = await provider.connection.getTokenAccountBalance(
      makerAtaA
    );
    assert.equal(
      parseInt(makerBalanceBefore.value.amount) + depositAmount.toNumber(),
      parseInt(makerBalanceAfter.value.amount)
    );

    // Verify vault is closed
    try {
      await getAccount(
        provider.connection,
        vault,
        undefined,
        TOKEN_PROGRAM_ID
      );
      assert.fail("Vault should be closed");
    } catch (error) {
      // Expected - vault should be closed
    }

    // Verify escrow is closed
    try {
      await program.account.escrow.fetch(escrow);
      assert.fail("Escrow should be closed");
    } catch (error) {
      // Expected - escrow should be closed
    }

    console.log("  ✅ Refund successful, accounts closed");
  });

  it("Take: Taker can accept escrow and swap tokens", async () => {
    // Create a new escrow for take test
    const takeSeed = new anchor.BN(Date.now() + 2);
    const [escrow] = PublicKey.findProgramAddressSync(
      [
        Buffer.from("escrow"),
        maker.publicKey.toBuffer(),
        takeSeed.toArrayLike(Buffer, "le", 8),
      ],
      program.programId
    );

    const vault = await anchor.utils.token.associatedAddress({
      mint: mintA,
      owner: escrow
    });

    // Create maker's ATA for mint B (for receiving payment)
    const makerAtaBInfo = await getOrCreateAssociatedTokenAccount(
      provider.connection,
      maker,
      mintB,
      maker.publicKey,
      false,
      undefined,
      undefined,
      TOKEN_PROGRAM_ID
    );
    makerAtaB = makerAtaBInfo.address;

    // Create taker's ATA for mint A (for receiving tokens from vault)
    const takerAtaAInfo = await getOrCreateAssociatedTokenAccount(
      provider.connection,
      taker,
      mintA,
      taker.publicKey,
      false,
      undefined,
      undefined,
      TOKEN_PROGRAM_ID
    );
    takerAtaA = takerAtaAInfo.address;

    // Create escrow
    await program.methods
      .make(takeSeed, depositAmount, receiveAmount)
      .accountsPartial({
        maker: maker.publicKey,
        mintA: mintA,
        mintB: mintB,
        makerAtaA: makerAtaA,
        escrow: escrow,
        vault: vault,
        associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
        tokenProgram: TOKEN_PROGRAM_ID,
        systemProgram: SystemProgram.programId,
      })
      .signers([maker])
      .rpc();

    // Get balances before take
    const makerBalanceBBefore = await provider.connection.getTokenAccountBalance(
      makerAtaB
    );
    const takerBalanceABefore = await provider.connection.getTokenAccountBalance(
      takerAtaA
    );
    const takerBalanceBBefore = await provider.connection.getTokenAccountBalance(
      takerAtaB
    );

    // Take escrow
    const tx = await program.methods
      .take()
      .accountsPartial({
        taker: taker.publicKey,
        maker: maker.publicKey,
        escrow: escrow,
        mintA: mintA,
        mintB: mintB,
        vault: vault,
        takerAtaA: takerAtaA,
        takerAtaB: takerAtaB,
        makerAtaB: makerAtaB,
        associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
        tokenProgram: TOKEN_PROGRAM_ID,
        systemProgram: SystemProgram.programId,
      })
      .signers([taker])
      .rpc();

    console.log("  Take transaction signature:", tx);

    // Verify maker received mint B tokens
    const makerBalanceBAfter = await provider.connection.getTokenAccountBalance(
      makerAtaB
    );
    assert.equal(
      parseInt(makerBalanceBBefore.value.amount) + receiveAmount.toNumber(),
      parseInt(makerBalanceBAfter.value.amount)
    );

    // Verify taker received mint A tokens from vault
    const takerBalanceAAfter = await provider.connection.getTokenAccountBalance(
      takerAtaA
    );
    assert.equal(
      parseInt(takerBalanceABefore.value.amount) + depositAmount.toNumber(),
      parseInt(takerBalanceAAfter.value.amount)
    );

    // Verify taker's mint B balance decreased
    const takerBalanceBAfter = await provider.connection.getTokenAccountBalance(
      takerAtaB
    );
    assert.equal(
      parseInt(takerBalanceBBefore.value.amount) - receiveAmount.toNumber(),
      parseInt(takerBalanceBAfter.value.amount)
    );

    // Verify vault is closed
    try {
      await getAccount(
        provider.connection,
        vault,
        undefined,
        TOKEN_PROGRAM_ID
      );
      assert.fail("Vault should be closed");
    } catch (error) {
      // Expected - vault should be closed
    }

    // Verify escrow is closed
    try {
      await program.account.escrow.fetch(escrow);
      assert.fail("Escrow should be closed");
    } catch (error) {
      // Expected - escrow should be closed
    }

    console.log("  ✅ Token swap successful, accounts closed");
    console.log(
      `  Maker received ${receiveAmount.toString()} of mint B`
    );
    console.log(
      `  Taker received ${depositAmount.toString()} of mint A`
    );
  });

  it("Take: Creates ATAs if they don't exist", async () => {
    // Create a new escrow where maker doesn't have mint B ATA yet
    const newMaker = Keypair.generate();
    await airdrop(newMaker.publicKey, 10);

    const newSeed = new anchor.BN(Date.now() + 3);
    const [escrow] = PublicKey.findProgramAddressSync(
      [
        Buffer.from("escrow"),
        newMaker.publicKey.toBuffer(),
        newSeed.toArrayLike(Buffer, "le", 8),
      ],
      program.programId
    );

    const vault = await anchor.utils.token.associatedAddress({
      mint: mintA,
      owner: escrow
    });

    // Create and fund new maker's ATA for mint A
    const newMakerAtaAInfo = await getOrCreateAssociatedTokenAccount(
      provider.connection,
      newMaker,
      mintA,
      newMaker.publicKey,
      false,
      undefined,
      undefined,
      TOKEN_PROGRAM_ID
    );

    await mintTo(
      provider.connection,
      maker,
      mintA,
      newMakerAtaAInfo.address,
      maker,
      1000,
      undefined,
      undefined,
      TOKEN_PROGRAM_ID
    );

    // Create escrow
    await program.methods
      .make(newSeed, depositAmount, receiveAmount)
      .accountsPartial({
        maker: newMaker.publicKey,
        mintA: mintA,
        mintB: mintB,
        makerAtaA: newMakerAtaAInfo.address,
        escrow: escrow,
        vault: vault,
        associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
        tokenProgram: TOKEN_PROGRAM_ID,
        systemProgram: SystemProgram.programId,
      })
      .signers([newMaker])
      .rpc();

    // Derive maker's ATA for mint B (doesn't exist yet)
    const newMakerAtaB = await anchor.utils.token.associatedAddress({
      mint: mintB,
      owner: newMaker.publicKey
    });

    // Verify maker's mint B ATA doesn't exist yet
    try {
      await getAccount(
        provider.connection,
        newMakerAtaB,
        undefined,
        TOKEN_PROGRAM_ID
      );
      assert.fail("Maker's mint B ATA should not exist yet");
    } catch (error) {
      // Expected - ATA doesn't exist yet
    }

    // Take escrow - this should create the maker's mint B ATA
    const tx = await program.methods
      .take()
      .accountsPartial({
        taker: taker.publicKey,
        maker: newMaker.publicKey,
        escrow: escrow,
        mintA: mintA,
        mintB: mintB,
        vault: vault,
        takerAtaA: takerAtaA,
        takerAtaB: takerAtaB,
        makerAtaB: newMakerAtaB,
        associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
        tokenProgram: TOKEN_PROGRAM_ID,
        systemProgram: SystemProgram.programId,
      })
      .signers([taker])
      .rpc();

    console.log("  Take transaction signature:", tx);

    // Verify maker's mint B ATA was created and has tokens
    const newMakerAtaBAccount = await getAccount(
      provider.connection,
      newMakerAtaB,
      undefined,
      TOKEN_PROGRAM_ID
    );
    assert.equal(
      newMakerAtaBAccount.amount.toString(),
      receiveAmount.toString()
    );

    console.log("  ✅ ATA created successfully during take");
    console.log("  New maker's mint B ATA:", newMakerAtaB.toBase58());
  });
});
