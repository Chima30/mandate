#![no_std]

pub mod error;
pub mod storage;

use soroban_sdk::{
    auth::{Context, ContractContext},
    contract, contractevent, contractimpl, panic_with_error, symbol_short, Address, Env,
    TryFromVal, Vec,
};
use stellar_accounts::{
    policies::Policy,
    smart_account::{ContextRule, ContextRuleType, Signer},
};

pub use error::MandatePolicyError;
pub use storage::{MandatePolicyData, MandatePolicyParams, MandatePolicyState, SpendEntry};

#[contractevent]
#[derive(Clone, Debug)]
pub struct MandatePolicyInstalled {
    #[topic]
    pub smart_account: Address,
    pub context_rule_id: u32,
    pub max_per_tx: i128,
    pub max_per_period: i128,
    pub period_ledgers: u32,
}

#[contractevent]
#[derive(Clone, Debug)]
pub struct MandatePolicyEnforced {
    #[topic]
    pub smart_account: Address,
    pub context_rule_id: u32,
    pub recipient: Address,
    pub amount: i128,
    pub total_spent_in_period: i128,
}

#[contractevent]
#[derive(Clone, Debug)]
pub struct MandatePolicyUninstalled {
    #[topic]
    pub smart_account: Address,
    pub context_rule_id: u32,
}

#[contract]
pub struct MandatePolicy;

fn evict_expired_entries(
    e: &Env,
    history: &Vec<SpendEntry>,
    current_ledger: u32,
    period_ledgers: u32,
) -> (Vec<SpendEntry>, i128) {
    let cutoff = current_ledger.saturating_sub(period_ledgers);
    let mut kept = Vec::new(e);
    let mut total: i128 = 0;

    for entry in history.iter() {
        if entry.ledger_sequence > cutoff {
            total += entry.amount;
            kept.push_back(entry);
        }
    }

    (kept, total)
}

#[contractimpl]
impl Policy for MandatePolicy {
    type AccountParams = MandatePolicyParams;

    fn install(
        e: &Env,
        install_params: MandatePolicyParams,
        context_rule: ContextRule,
        smart_account: Address,
    ) {
        smart_account.require_auth();

        // Mandate policy must only be attached to a token CallContract rule.
        match context_rule.context_type {
            ContextRuleType::CallContract(_) => {}
            _ => panic_with_error!(e, MandatePolicyError::InvalidPolicyConfig),
        }

        if install_params.max_per_tx <= 0
            || install_params.max_per_period <= 0
            || install_params.max_per_tx > install_params.max_per_period
            || install_params.period_ledgers == 0
        {
            panic_with_error!(e, MandatePolicyError::InvalidPolicyConfig);
        }

        if let Some(vu) = install_params.valid_until {
            if vu < e.ledger().sequence() {
                panic_with_error!(e, MandatePolicyError::PolicyExpiredOrRevoked);
            }
        }

        let data = MandatePolicyData {
            max_per_tx: install_params.max_per_tx,
            max_per_period: install_params.max_per_period,
            period_ledgers: install_params.period_ledgers,
            allowed_recipients: install_params.allowed_recipients,
            valid_until: install_params.valid_until,
            revoked: false,
            spending_history: Vec::new(e),
            cached_total_spent: 0,
        };

        storage::write_policy_data(e, &smart_account, context_rule.id, &data);

        MandatePolicyInstalled {
            smart_account,
            context_rule_id: context_rule.id,
            max_per_tx: data.max_per_tx,
            max_per_period: data.max_per_period,
            period_ledgers: data.period_ledgers,
        }
        .publish(e);
    }

    fn enforce(
        e: &Env,
        context: Context,
        authenticated_signers: Vec<Signer>,
        context_rule: ContextRule,
        smart_account: Address,
    ) {
        smart_account.require_auth();

        if authenticated_signers.is_empty() {
            panic_with_error!(e, MandatePolicyError::PolicyExpiredOrRevoked);
        }

        let mut data = storage::read_policy_data(e, &smart_account, context_rule.id)
            .unwrap_or_else(|| panic_with_error!(e, MandatePolicyError::PolicyExpiredOrRevoked));

        let current_ledger = e.ledger().sequence();

        // Check revocation & expiry
        if data.revoked {
            panic_with_error!(e, MandatePolicyError::PolicyExpiredOrRevoked);
        }
        if let Some(vu) = data.valid_until {
            if current_ledger > vu {
                panic_with_error!(e, MandatePolicyError::PolicyExpiredOrRevoked);
            }
        }

        // Only SEP-41 `transfer(from, to, amount)` is permitted
        let (recipient, amount) = match &context {
            Context::Contract(ContractContext { fn_name, args, .. }) => {
                if fn_name != &symbol_short!("transfer") {
                    panic_with_error!(e, MandatePolicyError::UnauthorizedFunction);
                }
                let to_val = args
                    .get(1)
                    .unwrap_or_else(|| panic_with_error!(e, MandatePolicyError::InvalidPolicyConfig));
                let amount_val = args
                    .get(2)
                    .unwrap_or_else(|| panic_with_error!(e, MandatePolicyError::InvalidPolicyConfig));

                let to = Address::try_from_val(e, &to_val).unwrap_or_else(|_| {
                    panic_with_error!(e, MandatePolicyError::InvalidPolicyConfig)
                });
                let amount = i128::try_from_val(e, &amount_val).unwrap_or_else(|_| {
                    panic_with_error!(e, MandatePolicyError::InvalidPolicyConfig)
                });

                if amount < 0 {
                    panic_with_error!(e, MandatePolicyError::InvalidPolicyConfig);
                }

                (to, amount)
            }
            _ => panic_with_error!(e, MandatePolicyError::UnauthorizedFunction),
        };

        // 1. Check per-transaction cap (3901)
        if amount > data.max_per_tx {
            panic_with_error!(e, MandatePolicyError::PerTxLimitExceeded);
        }

        // 2. Check recipient whitelist if configured (3903)
        if !data.allowed_recipients.is_empty() && !data.allowed_recipients.contains(&recipient) {
            panic_with_error!(e, MandatePolicyError::RecipientNotWhitelisted);
        }

        // 3. Evict expired rolling-window entries & check cumulative cap (3902)
        let (mut active_history, active_spent) = evict_expired_entries(
            e,
            &data.spending_history,
            current_ledger,
            data.period_ledgers,
        );

        let next_total = active_spent
            .checked_add(amount)
            .unwrap_or_else(|| panic_with_error!(e, MandatePolicyError::RollingPeriodLimitExceeded));

        if next_total > data.max_per_period {
            panic_with_error!(e, MandatePolicyError::RollingPeriodLimitExceeded);
        }

        if amount > 0 {
            if active_history.len() >= storage::MAX_HISTORY_ENTRIES {
                panic_with_error!(e, MandatePolicyError::RollingPeriodLimitExceeded);
            }
            active_history.push_back(SpendEntry {
                amount,
                ledger_sequence: current_ledger,
            });
        }

        data.spending_history = active_history;
        data.cached_total_spent = next_total;
        storage::write_policy_data(e, &smart_account, context_rule.id, &data);

        MandatePolicyEnforced {
            smart_account,
            context_rule_id: context_rule.id,
            recipient,
            amount,
            total_spent_in_period: next_total,
        }
        .publish(e);
    }

    fn uninstall(e: &Env, context_rule: ContextRule, smart_account: Address) {
        smart_account.require_auth();
        storage::remove_policy_data(e, &smart_account, context_rule.id);

        MandatePolicyUninstalled {
            smart_account,
            context_rule_id: context_rule.id,
        }
        .publish(e);
    }
}

#[contractimpl]
impl MandatePolicy {
    /// Read-only view of the live policy state for the agent CLI and web dashboard.
    pub fn get_policy_state(
        e: Env,
        smart_account: Address,
        context_rule_id: u32,
    ) -> MandatePolicyState {
        let data = storage::read_policy_data(&e, &smart_account, context_rule_id)
            .unwrap_or_else(|| panic_with_error!(&e, MandatePolicyError::PolicyExpiredOrRevoked));

        let current_ledger = e.ledger().sequence();
        let (_, spent_in_window) = evict_expired_entries(
            &e,
            &data.spending_history,
            current_ledger,
            data.period_ledgers,
        );

        let remaining_in_window = if data.max_per_period > spent_in_window {
            data.max_per_period - spent_in_window
        } else {
            0
        };

        let is_expired = match data.valid_until {
            Some(vu) => current_ledger > vu,
            None => false,
        };

        MandatePolicyState {
            max_per_tx: data.max_per_tx,
            max_per_period: data.max_per_period,
            period_ledgers: data.period_ledgers,
            spent_in_window,
            remaining_in_window,
            allowed_recipients: data.allowed_recipients,
            valid_until: data.valid_until,
            revoked: data.revoked,
            is_expired,
        }
    }

    /// Instant policy-level revocation authorized by the smart account (owner).
    pub fn revoke(e: Env, smart_account: Address, context_rule_id: u32) {
        smart_account.require_auth();
        let mut data = storage::read_policy_data(&e, &smart_account, context_rule_id)
            .unwrap_or_else(|| panic_with_error!(&e, MandatePolicyError::PolicyExpiredOrRevoked));
        data.revoked = true;
        storage::write_policy_data(&e, &smart_account, context_rule_id, &data);
    }
}
