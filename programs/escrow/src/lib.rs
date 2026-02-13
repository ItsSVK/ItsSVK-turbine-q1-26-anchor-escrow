use anchor_lang::prelude::*;

declare_id!("L2jAefCrkitnjkkLv1JS8aB4fM2VQdKTDw8hX2Xh5TS");

#[program]
pub mod escrow {
    use super::*;

    pub fn initialize(ctx: Context<Initialize>) -> Result<()> {
        msg!("Greetings from: {:?}", ctx.program_id);
        Ok(())
    }
}

#[derive(Accounts)]
pub struct Initialize {}
