#![no_std]

use soroban_sdk::{
    contract, contractimpl, contracttype, Address, Env, String,
};

const DAY_IN_LEDGERS: u32 = 17_280;
const INSTANCE_BUMP_AMOUNT: u32 = 2 * DAY_IN_LEDGERS;
const INSTANCE_LIFETIME_THRESHOLD: u32 = DAY_IN_LEDGERS;
const BALANCE_BUMP_AMOUNT: u32 = 2 * DAY_IN_LEDGERS;
const BALANCE_LIFETIME_THRESHOLD: u32 = DAY_IN_LEDGERS;

#[derive(Clone)]
#[contracttype]
pub enum DataKey {
    Admin,
    Name,
    Symbol,
    Decimals,
    Balance(Address),
    Allowance(Address, Address),
}

#[derive(Clone)]
#[contracttype]
pub struct AllowanceValue {
    pub amount: i128,
    pub expiration_ledger: u32,
}

#[contract]
pub struct MockUsdc;

fn bump_instance(e: &Env) {
    e.storage()
        .instance()
        .extend_ttl(INSTANCE_LIFETIME_THRESHOLD, INSTANCE_BUMP_AMOUNT);
}

fn read_balance(e: &Env, addr: &Address) -> i128 {
    let key = DataKey::Balance(addr.clone());
    if let Some(bal) = e.storage().persistent().get::<DataKey, i128>(&key) {
        e.storage()
            .persistent()
            .extend_ttl(&key, BALANCE_LIFETIME_THRESHOLD, BALANCE_BUMP_AMOUNT);
        bal
    } else {
        0
    }
}

fn write_balance(e: &Env, addr: &Address, amount: i128) {
    let key = DataKey::Balance(addr.clone());
    e.storage().persistent().set(&key, &amount);
    e.storage()
        .persistent()
        .extend_ttl(&key, BALANCE_LIFETIME_THRESHOLD, BALANCE_BUMP_AMOUNT);
}

#[contractimpl]
impl MockUsdc {
    pub fn __constructor(e: Env, admin: Address, name: String, symbol: String, decimals: u32) {
        e.storage().instance().set(&DataKey::Admin, &admin);
        e.storage().instance().set(&DataKey::Name, &name);
        e.storage().instance().set(&DataKey::Symbol, &symbol);
        e.storage().instance().set(&DataKey::Decimals, &decimals);
        bump_instance(&e);
    }

    pub fn mint(e: Env, to: Address, amount: i128) {
        assert!(amount >= 0, "negative amount");
        bump_instance(&e);
        let admin: Address = e.storage().instance().get(&DataKey::Admin).unwrap();
        admin.require_auth();
        let bal = read_balance(&e, &to);
        write_balance(&e, &to, bal + amount);
    }

    pub fn balance(e: Env, id: Address) -> i128 {
        bump_instance(&e);
        read_balance(&e, &id)
    }

    pub fn transfer(e: Env, from: Address, to: Address, amount: i128) {
        assert!(amount >= 0, "negative amount");
        from.require_auth();
        bump_instance(&e);
        let from_bal = read_balance(&e, &from);
        assert!(from_bal >= amount, "insufficient balance");
        write_balance(&e, &from, from_bal - amount);
        let to_bal = read_balance(&e, &to);
        write_balance(&e, &to, to_bal + amount);
    }

    pub fn approve(e: Env, from: Address, spender: Address, amount: i128, expiration_ledger: u32) {
        assert!(amount >= 0, "negative amount");
        from.require_auth();
        bump_instance(&e);
        let key = DataKey::Allowance(from, spender);
        e.storage().persistent().set(
            &key,
            &AllowanceValue {
                amount,
                expiration_ledger,
            },
        );
        e.storage()
            .persistent()
            .extend_ttl(&key, BALANCE_LIFETIME_THRESHOLD, BALANCE_BUMP_AMOUNT);
    }

    pub fn allowance(e: Env, from: Address, spender: Address) -> i128 {
        bump_instance(&e);
        let key = DataKey::Allowance(from, spender);
        if let Some(val) = e.storage().persistent().get::<DataKey, AllowanceValue>(&key) {
            if val.expiration_ledger < e.ledger().sequence() {
                0
            } else {
                val.amount
            }
        } else {
            0
        }
    }

    pub fn transfer_from(e: Env, spender: Address, from: Address, to: Address, amount: i128) {
        assert!(amount >= 0, "negative amount");
        spender.require_auth();
        bump_instance(&e);
        let key = DataKey::Allowance(from.clone(), spender);
        let mut allowance = e
            .storage()
            .persistent()
            .get::<DataKey, AllowanceValue>(&key)
            .expect("no allowance");
        assert!(
            allowance.expiration_ledger >= e.ledger().sequence(),
            "allowance expired"
        );
        assert!(allowance.amount >= amount, "insufficient allowance");
        allowance.amount -= amount;
        e.storage().persistent().set(&key, &allowance);
        let from_bal = read_balance(&e, &from);
        assert!(from_bal >= amount, "insufficient balance");
        write_balance(&e, &from, from_bal - amount);
        let to_bal = read_balance(&e, &to);
        write_balance(&e, &to, to_bal + amount);
    }

    pub fn burn(e: Env, from: Address, amount: i128) {
        assert!(amount >= 0, "negative amount");
        from.require_auth();
        bump_instance(&e);
        let bal = read_balance(&e, &from);
        assert!(bal >= amount, "insufficient balance");
        write_balance(&e, &from, bal - amount);
    }

    pub fn decimals(e: Env) -> u32 {
        bump_instance(&e);
        e.storage().instance().get(&DataKey::Decimals).unwrap()
    }

    pub fn name(e: Env) -> String {
        bump_instance(&e);
        e.storage().instance().get(&DataKey::Name).unwrap()
    }

    pub fn symbol(e: Env) -> String {
        bump_instance(&e);
        e.storage().instance().get(&DataKey::Symbol).unwrap()
    }
}
