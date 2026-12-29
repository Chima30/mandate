#![no_std]

use soroban_sdk::{
    contract, contractevent, contractimpl, contracttype, vec, Address, BytesN, Env, IntoVal,
    String, Symbol, Val,
};
use stellar_accounts::smart_account::Signer;

const DAY_IN_LEDGERS: u32 = 17_280;
const TTL_EXTEND: u32 = 2 * DAY_IN_LEDGERS;
const TTL_THRESHOLD: u32 = DAY_IN_LEDGERS;

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
enum DataKey {
    Admin,
    Registry,
    AccountWasmHash,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct CellDeployed {
    #[topic]
    pub org_id: Symbol,
    #[topic]
    pub cell_id: Symbol,
    pub account: Address,
    pub token: Address,
    pub auditor_id: u32,
}

fn bump_instance(e: &Env) {
    e.storage().instance().extend_ttl(TTL_THRESHOLD, TTL_EXTEND);
}

#[contract]
pub struct MandateFactory;

#[contractimpl]
impl MandateFactory {
    pub fn __constructor(
        e: &Env,
        admin: Address,
        registry: Address,
        account_wasm_hash: BytesN<32>,
    ) {
        e.storage().instance().set(&DataKey::Admin, &admin);
        e.storage().instance().set(&DataKey::Registry, &registry);
        e.storage()
            .instance()
            .set(&DataKey::AccountWasmHash, &account_wasm_hash);
        bump_instance(e);
    }

    /// Deploys a brand-new isolated MandateAccount treasury cell via `deploy_v2`
    /// and registers it in `MandateRegistry`.
    #[allow(clippy::too_many_arguments)]
    pub fn deploy_cell(
        e: &Env,
        deployer: Address,
        org_id: Symbol,
        cell_id: Symbol,
        label: String,
        salt: BytesN<32>,
        owner: Signer,
        operator: Signer,
        token: Address,
        mandate_policy: Address,
        policy_params: Val,
        valid_for_ledgers: u32,
        auditor_id: u32,
    ) -> Address {
        deployer.require_auth();

        let wasm_hash: BytesN<32> = e
            .storage()
            .instance()
            .get(&DataKey::AccountWasmHash)
            .unwrap();
        let registry_addr: Address = e.storage().instance().get(&DataKey::Registry).unwrap();

        let account_addr = e.deployer().with_current_contract(salt).deploy_contract(
            soroban_sdk::ContractExecutable::Wasm(wasm_hash),
            (
                owner,
                operator,
                token.clone(),
                mandate_policy.clone(),
                policy_params,
                valid_for_ledgers,
            ),
        );

        let reg_args = vec![
            e,
            e.current_contract_address().into_val(e),
            org_id.clone().into_val(e),
            cell_id.clone().into_val(e),
            label.into_val(e),
            account_addr.clone().into_val(e),
            mandate_policy.into_val(e),
            token.clone().into_val(e),
            auditor_id.into_val(e),
            false.into_val(e),
        ];
        let _: Val = e.invoke_contract(&registry_addr, &Symbol::new(e, "register_cell"), reg_args);

        bump_instance(e);

        CellDeployed {
            org_id,
            cell_id,
            account: account_addr.clone(),
            token,
            auditor_id,
        }
        .publish(e);

        account_addr
    }

    pub fn get_admin(e: &Env) -> Address {
        e.storage().instance().get(&DataKey::Admin).unwrap()
    }

    pub fn get_registry(e: &Env) -> Address {
        e.storage().instance().get(&DataKey::Registry).unwrap()
    }

    pub fn get_account_wasm_hash(e: &Env) -> BytesN<32> {
        e.storage()
            .instance()
            .get(&DataKey::AccountWasmHash)
            .unwrap()
    }
}
