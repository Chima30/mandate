#![no_std]

use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, panic_with_error, Address,
    Env, String, Symbol, Vec,
};

const DAY_IN_LEDGERS: u32 = 17_280;
const TTL_EXTEND: u32 = 2 * DAY_IN_LEDGERS;
const TTL_THRESHOLD: u32 = DAY_IN_LEDGERS;

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum RegistryError {
    Unauthorized = 3950,
    CellAlreadyExists = 3951,
    CellNotFound = 3952,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct CellRecord {
    pub cell_id: Symbol,
    pub org_id: Symbol,
    pub label: String,
    pub account: Address,
    pub policy: Address,
    pub token: Address,
    pub auditor_id: u32,
    pub confidential_mode: bool,
    pub created_at_ledger: u32,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
enum DataKey {
    Admin,
    Factory,
    Cell(Symbol),
    AllCells,
    OrgCells(Symbol),
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct CellRegistered {
    #[topic]
    pub org_id: Symbol,
    #[topic]
    pub cell_id: Symbol,
    pub account: Address,
    pub policy: Address,
    pub token: Address,
    pub auditor_id: u32,
    pub confidential_mode: bool,
}

fn bump_instance(e: &Env) {
    e.storage().instance().extend_ttl(TTL_THRESHOLD, TTL_EXTEND);
}

fn bump_persistent(e: &Env, key: &DataKey) {
    e.storage()
        .persistent()
        .extend_ttl(key, TTL_THRESHOLD, TTL_EXTEND);
}

#[contract]
pub struct MandateRegistry;

#[contractimpl]
impl MandateRegistry {
    pub fn __constructor(e: &Env, admin: Address) {
        e.storage().instance().set(&DataKey::Admin, &admin);
        bump_instance(e);
    }

    pub fn set_factory(e: &Env, factory: Address) {
        let admin: Address = e.storage().instance().get(&DataKey::Admin).unwrap();
        admin.require_auth();
        e.storage().instance().set(&DataKey::Factory, &factory);
        bump_instance(e);
    }

    #[allow(clippy::too_many_arguments)]
    pub fn register_cell(
        e: &Env,
        caller: Address,
        org_id: Symbol,
        cell_id: Symbol,
        label: String,
        account: Address,
        policy: Address,
        token: Address,
        auditor_id: u32,
        confidential_mode: bool,
    ) -> CellRecord {
        caller.require_auth();
        let admin: Address = e.storage().instance().get(&DataKey::Admin).unwrap();
        let factory: Option<Address> = e.storage().instance().get(&DataKey::Factory);
        let authorized = caller == admin || factory.as_ref() == Some(&caller);
        if !authorized {
            panic_with_error!(e, RegistryError::Unauthorized);
        }

        let cell_key = DataKey::Cell(cell_id.clone());
        if e.storage().persistent().has(&cell_key) {
            panic_with_error!(e, RegistryError::CellAlreadyExists);
        }

        let record = CellRecord {
            cell_id: cell_id.clone(),
            org_id: org_id.clone(),
            label,
            account: account.clone(),
            policy: policy.clone(),
            token: token.clone(),
            auditor_id,
            confidential_mode,
            created_at_ledger: e.ledger().sequence(),
        };

        e.storage().persistent().set(&cell_key, &record);
        bump_persistent(e, &cell_key);

        let all_key = DataKey::AllCells;
        let mut all_ids: Vec<Symbol> = e
            .storage()
            .persistent()
            .get(&all_key)
            .unwrap_or_else(|| Vec::new(e));
        all_ids.push_back(cell_id.clone());
        e.storage().persistent().set(&all_key, &all_ids);
        bump_persistent(e, &all_key);

        let org_key = DataKey::OrgCells(org_id.clone());
        let mut org_ids: Vec<Symbol> = e
            .storage()
            .persistent()
            .get(&org_key)
            .unwrap_or_else(|| Vec::new(e));
        org_ids.push_back(cell_id.clone());
        e.storage().persistent().set(&org_key, &org_ids);
        bump_persistent(e, &org_key);

        bump_instance(e);

        CellRegistered {
            org_id,
            cell_id,
            account,
            policy,
            token,
            auditor_id,
            confidential_mode,
        }
        .publish(e);

        record
    }

    pub fn get_cell(e: &Env, cell_id: Symbol) -> CellRecord {
        let key = DataKey::Cell(cell_id);
        match e.storage().persistent().get::<DataKey, CellRecord>(&key) {
            Some(record) => {
                bump_persistent(e, &key);
                record
            }
            None => panic_with_error!(e, RegistryError::CellNotFound),
        }
    }

    pub fn list_cells(e: &Env) -> Vec<CellRecord> {
        let all_ids: Vec<Symbol> = e
            .storage()
            .persistent()
            .get(&DataKey::AllCells)
            .unwrap_or_else(|| Vec::new(e));
        let mut out = Vec::new(e);
        for id in all_ids.iter() {
            if let Some(rec) = e.storage().persistent().get(&DataKey::Cell(id)) {
                out.push_back(rec);
            }
        }
        out
    }

    pub fn list_org_cells(e: &Env, org_id: Symbol) -> Vec<CellRecord> {
        let org_ids: Vec<Symbol> = e
            .storage()
            .persistent()
            .get(&DataKey::OrgCells(org_id))
            .unwrap_or_else(|| Vec::new(e));
        let mut out = Vec::new(e);
        for id in org_ids.iter() {
            if let Some(rec) = e.storage().persistent().get(&DataKey::Cell(id)) {
                out.push_back(rec);
            }
        }
        out
    }

    pub fn cell_count(e: &Env) -> u32 {
        let all_ids: Vec<Symbol> = e
            .storage()
            .persistent()
            .get(&DataKey::AllCells)
            .unwrap_or_else(|| Vec::new(e));
        all_ids.len()
    }

    pub fn get_admin(e: &Env) -> Address {
        e.storage().instance().get(&DataKey::Admin).unwrap()
    }

    pub fn get_factory(e: &Env) -> Option<Address> {
        e.storage().instance().get(&DataKey::Factory)
    }
}

#[cfg(test)]
mod test {
    use super::*;
    use soroban_sdk::{symbol_short, testutils::Address as _, Env};

    #[test]
    fn registry_registers_and_lists_isolated_cells() {
        let env = Env::default();
        env.mock_all_auths();

        let admin = Address::generate(&env);
        let factory = Address::generate(&env);
        let reg_id = env.register(MandateRegistry, (&admin,));
        let client = MandateRegistryClient::new(&env, &reg_id);

        client.set_factory(&factory);
        assert_eq!(client.get_factory(), Some(factory.clone()));

        let acc_supplier = Address::generate(&env);
        let acc_payroll = Address::generate(&env);
        let policy = Address::generate(&env);
        let token = Address::generate(&env);

        let rec_a = client.register_cell(
            &factory,
            &symbol_short!("acme"),
            &symbol_short!("supplier"),
            &String::from_str(&env, "Supplier Payments Cell"),
            &acc_supplier,
            &policy,
            &token,
            &1u32,
            &false,
        );
        let rec_b = client.register_cell(
            &factory,
            &symbol_short!("acme"),
            &symbol_short!("payroll"),
            &String::from_str(&env, "Contractor Payroll Cell"),
            &acc_payroll,
            &policy,
            &token,
            &2u32,
            &false,
        );

        assert_ne!(rec_a.account, rec_b.account);
        assert_ne!(rec_a.auditor_id, rec_b.auditor_id);
        assert_eq!(client.cell_count(), 2);
        assert_eq!(client.list_cells().len(), 2);
        assert_eq!(client.list_org_cells(&symbol_short!("acme")).len(), 2);
        assert_eq!(client.get_cell(&symbol_short!("supplier")).account, acc_supplier);
        assert_eq!(client.get_cell(&symbol_short!("payroll")).account, acc_payroll);
    }

    #[test]
    #[should_panic(expected = "Error(Contract, #3950)")]
    fn unauthorized_caller_cannot_register_cell() {
        let env = Env::default();
        env.mock_all_auths();

        let admin = Address::generate(&env);
        let intruder = Address::generate(&env);
        let reg_id = env.register(MandateRegistry, (&admin,));
        let client = MandateRegistryClient::new(&env, &reg_id);

        client.register_cell(
            &intruder,
            &symbol_short!("acme"),
            &symbol_short!("rogue"),
            &String::from_str(&env, "Rogue Cell"),
            &Address::generate(&env),
            &Address::generate(&env),
            &Address::generate(&env),
            &99u32,
            &false,
        );
    }
}
