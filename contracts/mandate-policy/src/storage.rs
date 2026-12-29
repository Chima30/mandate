use soroban_sdk::{contracttype, Address, Env, Vec};

pub const DAY_IN_LEDGERS: u32 = 17_280;
pub const TTL_EXTEND_TO: u32 = 2 * DAY_IN_LEDGERS;
pub const TTL_THRESHOLD: u32 = DAY_IN_LEDGERS;
pub const MAX_HISTORY_ENTRIES: u32 = 512;

#[contracttype]
#[derive(Clone, Debug, PartialEq)]
pub struct MandatePolicyParams {
    pub max_per_tx: i128,
    pub max_per_period: i128,
    pub period_ledgers: u32,
    pub allowed_recipients: Vec<Address>,
    pub valid_until: Option<u32>,
}

#[contracttype]
#[derive(Clone, Debug, PartialEq)]
pub struct SpendEntry {
    pub amount: i128,
    pub ledger_sequence: u32,
}

#[contracttype]
#[derive(Clone, Debug, PartialEq)]
pub struct MandatePolicyData {
    pub max_per_tx: i128,
    pub max_per_period: i128,
    pub period_ledgers: u32,
    pub allowed_recipients: Vec<Address>,
    pub valid_until: Option<u32>,
    pub revoked: bool,
    pub spending_history: Vec<SpendEntry>,
    pub cached_total_spent: i128,
}

#[contracttype]
#[derive(Clone, Debug, PartialEq)]
pub struct MandatePolicyState {
    pub max_per_tx: i128,
    pub max_per_period: i128,
    pub period_ledgers: u32,
    pub spent_in_window: i128,
    pub remaining_in_window: i128,
    pub allowed_recipients: Vec<Address>,
    pub valid_until: Option<u32>,
    pub revoked: bool,
    pub is_expired: bool,
}

#[contracttype]
#[derive(Clone, Debug, PartialEq)]
pub enum PolicyStorageKey {
    AccountContext(Address, u32),
}

pub fn extend_instance_ttl(e: &Env) {
    e.storage()
        .instance()
        .extend_ttl(TTL_THRESHOLD, TTL_EXTEND_TO);
}

pub fn read_policy_data(
    e: &Env,
    smart_account: &Address,
    context_rule_id: u32,
) -> Option<MandatePolicyData> {
    let key = PolicyStorageKey::AccountContext(smart_account.clone(), context_rule_id);
    let data = e
        .storage()
        .persistent()
        .get::<PolicyStorageKey, MandatePolicyData>(&key);
    if data.is_some() {
        e.storage()
            .persistent()
            .extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND_TO);
    }
    data
}

pub fn write_policy_data(
    e: &Env,
    smart_account: &Address,
    context_rule_id: u32,
    data: &MandatePolicyData,
) {
    let key = PolicyStorageKey::AccountContext(smart_account.clone(), context_rule_id);
    e.storage().persistent().set(&key, data);
    e.storage()
        .persistent()
        .extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND_TO);
    extend_instance_ttl(e);
}

pub fn remove_policy_data(e: &Env, smart_account: &Address, context_rule_id: u32) {
    let key = PolicyStorageKey::AccountContext(smart_account.clone(), context_rule_id);
    e.storage().persistent().remove(&key);
    extend_instance_ttl(e);
}
