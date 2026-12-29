#![no_std]

#[cfg(test)]
extern crate std;

use soroban_sdk::{
    auth::{Context, CustomAccountInterface},
    contract, contractimpl,
    crypto::Hash,
    Address, BytesN, Env, Map, String, Val, Vec,
};
use stellar_accounts::smart_account::{
    self, AuthDigestPreimage, AuthPayload, ContextRule, ContextRuleType, Signer, SmartAccount,
    SmartAccountError,
};

#[cfg(test)]
mod test;

const DAY_IN_LEDGERS: u32 = 17_280;
const INSTANCE_TTL_EXTEND: u32 = 2 * DAY_IN_LEDGERS;
const INSTANCE_TTL_THRESHOLD: u32 = DAY_IN_LEDGERS;

#[contract]
pub struct MandateAccount;

fn bump_instance(e: &Env) {
    e.storage()
        .instance()
        .extend_ttl(INSTANCE_TTL_THRESHOLD, INSTANCE_TTL_EXTEND);
}

#[contractimpl]
impl MandateAccount {
    /// Initializes a Mandate smart account with:
    /// - Rule 0 (`Default`, "owner"): unrestricted human owner signer, no policy.
    /// - Rule 1 (`CallContract(token)`, "agent"): scoped AI agent signer governed by
    ///   `mandate_policy` with `valid_until = current_ledger + valid_for_ledgers`.
    #[allow(clippy::too_many_arguments)]
    pub fn __constructor(
        e: &Env,
        owner: Signer,
        agent: Signer,
        token: Address,
        mandate_policy: Address,
        policy_params: Val,
        valid_for_ledgers: u32,
    ) {
        // Rule 0: Unrestricted owner rule
        smart_account::add_context_rule(
            e,
            &ContextRuleType::Default,
            &String::from_str(e, "owner"),
            None,
            &Vec::from_array(e, [owner]),
            &Map::new(e),
        );

        // Rule 1: Scoped agent rule bound to the payment token + Mandate policy
        let mut policies: Map<Address, Val> = Map::new(e);
        policies.set(mandate_policy, policy_params);

        let valid_until = e.ledger().sequence().saturating_add(valid_for_ledgers);

        smart_account::add_context_rule(
            e,
            &ContextRuleType::CallContract(token),
            &String::from_str(e, "agent"),
            Some(valid_until),
            &Vec::from_array(e, [agent]),
            &policies,
        );

        bump_instance(e);
    }

    /// Explicitly extends instance storage TTL so testnet contracts remain live.
    pub fn extend_ttl(e: Env) {
        bump_instance(&e);
    }
}

#[contractimpl]
impl CustomAccountInterface for MandateAccount {
    type Signature = AuthPayload;
    type Error = SmartAccountError;

    fn __check_auth(
        e: Env,
        signature_payload: Hash<32>,
        signatures: AuthPayload,
        auth_contexts: Vec<Context>,
    ) -> Result<(), SmartAccountError> {
        bump_instance(&e);
        smart_account::do_check_auth(&e, &signature_payload, &signatures, &auth_contexts)
    }
}

#[contractimpl(contracttrait)]
impl SmartAccount for MandateAccount {}
