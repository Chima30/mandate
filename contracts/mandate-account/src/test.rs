#![cfg(test)]

use ed25519_dalek::{Signer as DalekSigner, SigningKey};
use ed25519_verifier::Ed25519Verifier;
use mandate_policy::{MandatePolicy, MandatePolicyClient, MandatePolicyParams};
use mock_usdc::{MockUsdc, MockUsdcClient};
use soroban_sdk::{
    auth::{Context, ContractContext, CustomAccountInterface},
    crypto::Hash,
    symbol_short,
    testutils::{Address as _, Ledger},
    vec, Address, Bytes, BytesN, Env, IntoVal, Map, String, Val, Vec,
};
use stellar_accounts::smart_account::{AuthDigestPreimage, AuthPayload, Signer};

use crate::{MandateAccount, MandateAccountClient};

const ONE_USDC: i128 = 10_000_000; // 7 decimals
const HALF_USDC: i128 = 5_000_000;
const TWO_USDC: i128 = 20_000_000;
const FIVE_USDC: i128 = 50_000_000;
const DAY_LEDGERS: u32 = 17_280;

struct TestHarness {
    env: Env,
    owner_sk: SigningKey,
    agent_sk: SigningKey,
    verifier_id: Address,
    policy_id: Address,
    token_id: Address,
    account_id: Address,
    merchant: Address,
    untrusted: Address,
    owner_dest: Address,
}

fn make_payload(env: &Env, seed: u8) -> Hash<32> {
    env.crypto().sha256(&Bytes::from_slice(env, &[seed; 32]))
}

fn make_external_signer(env: &Env, verifier: &Address, sk: &SigningKey) -> Signer {
    let pk_bytes = Bytes::from_slice(env, sk.verifying_key().as_bytes());
    Signer::External(verifier.clone(), pk_bytes)
}

fn sign_auth(
    env: &Env,
    account_id: &Address,
    verifier: &Address,
    sk: &SigningKey,
    rule_ids: Vec<u32>,
    payload: &Hash<32>,
) -> AuthPayload {
    let preimage = AuthDigestPreimage {
        account: account_id.clone(),
        context_rule_ids: rule_ids.clone(),
        signature_payload: payload.to_bytes(),
    };
    let digest: BytesN<32> = preimage.digest(env);
    let sig = sk.sign(&digest.to_array());

    let signer = make_external_signer(env, verifier, sk);
    let mut signers_map = Map::new(env);
    signers_map.set(signer, Bytes::from_slice(env, &sig.to_bytes()));

    AuthPayload {
        signers: signers_map,
        context_rule_ids: rule_ids,
    }
}

fn transfer_context(
    env: &Env,
    token: &Address,
    from: &Address,
    to: &Address,
    amount: i128,
) -> Context {
    let args: Vec<Val> = vec![
        env,
        from.into_val(env),
        to.into_val(env),
        amount.into_val(env),
    ];
    Context::Contract(ContractContext {
        contract: token.clone(),
        fn_name: symbol_short!("transfer"),
        args,
    })
}

fn setup() -> TestHarness {
    let env = Env::default();
    env.ledger().set_sequence_number(1000);

    let owner_sk = SigningKey::from_bytes(&[1u8; 32]);
    let agent_sk = SigningKey::from_bytes(&[2u8; 32]);

    let admin = Address::generate(&env);
    let merchant = Address::generate(&env);
    let untrusted = Address::generate(&env);
    let owner_dest = Address::generate(&env);

    let verifier_id = env.register(Ed25519Verifier, ());
    let policy_id = env.register(MandatePolicy, ());
    let token_id = env.register(
        MockUsdc,
        (
            admin.clone(),
            String::from_str(&env, "USD Coin"),
            String::from_str(&env, "USDC"),
            7u32,
        ),
    );

    let owner_signer = make_external_signer(&env, &verifier_id, &owner_sk);
    let agent_signer = make_external_signer(&env, &verifier_id, &agent_sk);

    let policy_params = MandatePolicyParams {
        max_per_tx: ONE_USDC,
        max_per_period: FIVE_USDC,
        period_ledgers: DAY_LEDGERS,
        allowed_recipients: vec![&env, merchant.clone()],
        valid_until: Some(1000 + DAY_LEDGERS * 7),
    };
    let policy_params_val: Val = policy_params.into_val(&env);

    let account_id = env.register(
        MandateAccount,
        (
            owner_signer,
            agent_signer,
            token_id.clone(),
            policy_id.clone(),
            policy_params_val,
            DAY_LEDGERS * 7,
        ),
    );

    // Mint 20 USDC to the smart account
    env.mock_all_auths();
    let token = MockUsdcClient::new(&env, &token_id);
    token.mint(&account_id, &(20 * ONE_USDC));

    TestHarness {
        env,
        owner_sk,
        agent_sk,
        verifier_id,
        policy_id,
        token_id,
        account_id,
        merchant,
        untrusted,
        owner_dest,
    }
}

#[test]
fn test_agent_payment_within_limits_succeeds() {
    let h = setup();
    let payload = make_payload(&h.env, 7);
    let ctx = transfer_context(&h.env, &h.token_id, &h.account_id, &h.merchant, HALF_USDC);
    let auth = sign_auth(
        &h.env,
        &h.account_id,
        &h.verifier_id,
        &h.agent_sk,
        vec![&h.env, 1u32],
        &payload,
    );

    let res = h.env.as_contract(&h.account_id, || {
        MandateAccount::__check_auth(h.env.clone(), payload, auth, vec![&h.env, ctx])
    });
    assert!(res.is_ok());

    let policy = MandatePolicyClient::new(&h.env, &h.policy_id);
    let state = policy.get_policy_state(&h.account_id, &1u32);
    assert_eq!(state.spent_in_window, HALF_USDC);
    assert_eq!(state.remaining_in_window, FIVE_USDC - HALF_USDC);
}

#[test]
#[should_panic(expected = "Error(Contract, #3901)")]
fn test_payment_exceeding_per_tx_limit_fails_3901() {
    let h = setup();
    let payload = make_payload(&h.env, 8);
    let ctx = transfer_context(&h.env, &h.token_id, &h.account_id, &h.merchant, TWO_USDC);
    let auth = sign_auth(
        &h.env,
        &h.account_id,
        &h.verifier_id,
        &h.agent_sk,
        vec![&h.env, 1u32],
        &payload,
    );

    let _ = h.env.as_contract(&h.account_id, || {
        MandateAccount::__check_auth(h.env.clone(), payload, auth, vec![&h.env, ctx])
    });
}


#[test]
fn test_rolling_period_limit_fails_3902_and_recovers_after_window() {
    let h = setup();

    // Spend 5 x 1 USDC = 5 USDC (exact rolling cap)
    for i in 0..5u8 {
        let payload = make_payload(&h.env, 10 + i);
        let ctx = transfer_context(&h.env, &h.token_id, &h.account_id, &h.merchant, ONE_USDC);
        let auth = sign_auth(
            &h.env,
            &h.account_id,
            &h.verifier_id,
            &h.agent_sk,
            vec![&h.env, 1u32],
            &payload,
        );
        let res = h.env.as_contract(&h.account_id, || {
            MandateAccount::__check_auth(h.env.clone(), payload, auth, vec![&h.env, ctx])
        });
        assert!(res.is_ok());
    }

    // 6th payment inside the same window must fail with #3902
    let fail_res = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
        let payload = make_payload(&h.env, 99);
        let ctx = transfer_context(&h.env, &h.token_id, &h.account_id, &h.merchant, HALF_USDC);
        let auth = sign_auth(
            &h.env,
            &h.account_id,
            &h.verifier_id,
            &h.agent_sk,
            vec![&h.env, 1u32],
            &payload,
        );
        let _ = h.env.as_contract(&h.account_id, || {
            MandateAccount::__check_auth(h.env.clone(), payload, auth, vec![&h.env, ctx])
        });
    }));
    assert!(fail_res.is_err(), "Expected rolling limit failure #3902");

    // Advance ledger past the rolling window (1000 + DAY_LEDGERS + 1)
    h.env.ledger().set_sequence_number(1000 + DAY_LEDGERS + 1);

    // Payment succeeds again once window rolls
    let payload_after = make_payload(&h.env, 42);
    let ctx_after = transfer_context(&h.env, &h.token_id, &h.account_id, &h.merchant, HALF_USDC);
    let auth_after = sign_auth(
        &h.env,
        &h.account_id,
        &h.verifier_id,
        &h.agent_sk,
        vec![&h.env, 1u32],
        &payload_after,
    );
    let res_after = h.env.as_contract(&h.account_id, || {
        MandateAccount::__check_auth(
            h.env.clone(),
            payload_after,
            auth_after,
            vec![&h.env, ctx_after],
        )
    });
    assert!(res_after.is_ok());
}

#[test]
#[should_panic(expected = "Error(Contract, #3902)")]
fn test_rolling_period_limit_exact_error_code_3902() {
    let h = setup();
    for i in 0..5u8 {
        let payload = make_payload(&h.env, 20 + i);
        let ctx = transfer_context(&h.env, &h.token_id, &h.account_id, &h.merchant, ONE_USDC);
        let auth = sign_auth(
            &h.env,
            &h.account_id,
            &h.verifier_id,
            &h.agent_sk,
            vec![&h.env, 1u32],
            &payload,
        );
        let _ = h.env.as_contract(&h.account_id, || {
            MandateAccount::__check_auth(h.env.clone(), payload, auth, vec![&h.env, ctx])
        });
    }

    let payload = make_payload(&h.env, 29);
    let ctx = transfer_context(&h.env, &h.token_id, &h.account_id, &h.merchant, HALF_USDC);
    let auth = sign_auth(
        &h.env,
        &h.account_id,
        &h.verifier_id,
        &h.agent_sk,
        vec![&h.env, 1u32],
        &payload,
    );
    let _ = h.env.as_contract(&h.account_id, || {
        MandateAccount::__check_auth(h.env.clone(), payload, auth, vec![&h.env, ctx])
    });
}


#[test]
#[should_panic(expected = "Error(Contract, #3903)")]
fn test_non_whitelisted_recipient_fails_3903() {
    let h = setup();
    let payload = make_payload(&h.env, 31);
    let ctx = transfer_context(&h.env, &h.token_id, &h.account_id, &h.untrusted, HALF_USDC);
    let auth = sign_auth(
        &h.env,
        &h.account_id,
        &h.verifier_id,
        &h.agent_sk,
        vec![&h.env, 1u32],
        &payload,
    );

    let _ = h.env.as_contract(&h.account_id, || {
        MandateAccount::__check_auth(h.env.clone(), payload, auth, vec![&h.env, ctx])
    });
}


#[test]
#[should_panic(expected = "Error(Contract, #3002)")]
fn test_expired_agent_key_fails() {
    let h = setup();
    // Advance ledger past valid_until (1000 + 7 * DAY_LEDGERS)
    h.env
        .ledger()
        .set_sequence_number(1000 + DAY_LEDGERS * 7 + 10);

    let payload = make_payload(&h.env, 32);
    let ctx = transfer_context(&h.env, &h.token_id, &h.account_id, &h.merchant, HALF_USDC);
    let auth = sign_auth(
        &h.env,
        &h.account_id,
        &h.verifier_id,
        &h.agent_sk,
        vec![&h.env, 1u32],
        &payload,
    );

    let _ = h.env.as_contract(&h.account_id, || {
        MandateAccount::__check_auth(h.env.clone(), payload, auth, vec![&h.env, ctx])
    });
}


#[test]
fn test_revoked_agent_key_fails_and_owner_can_withdraw() {
    let h = setup();

    // Owner revokes agent rule (rule_id = 1)
    let account = MandateAccountClient::new(&h.env, &h.account_id);
    account.remove_context_rule(&1u32);

    // Agent attempts 0.5 USDC payment -> must panic with ContextRuleNotFound (#3000)
    let agent_res = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
        let payload = make_payload(&h.env, 33);
        let ctx = transfer_context(&h.env, &h.token_id, &h.account_id, &h.merchant, HALF_USDC);
        let auth = sign_auth(
            &h.env,
            &h.account_id,
            &h.verifier_id,
            &h.agent_sk,
            vec![&h.env, 1u32],
            &payload,
        );
        let _ = h.env.as_contract(&h.account_id, || {
            MandateAccount::__check_auth(h.env.clone(), payload, auth, vec![&h.env, ctx])
        });
    }));
    assert!(agent_res.is_err(), "Revoked agent rule must fail auth");

    // Owner withdraws full 20 USDC freely via Rule 0 to any address
    let owner_payload = make_payload(&h.env, 34);
    let owner_ctx = transfer_context(
        &h.env,
        &h.token_id,
        &h.account_id,
        &h.owner_dest,
        20 * ONE_USDC,
    );
    let owner_auth = sign_auth(
        &h.env,
        &h.account_id,
        &h.verifier_id,
        &h.owner_sk,
        vec![&h.env, 0u32],
        &owner_payload,
    );
    let owner_res = h.env.as_contract(&h.account_id, || {
        MandateAccount::__check_auth(
            h.env.clone(),
            owner_payload,
            owner_auth,
            vec![&h.env, owner_ctx],
        )
    });
    assert!(
        owner_res.is_ok(),
        "Owner must retain unrestricted withdrawal access"
    );
}

#[test]
fn test_agent_cannot_modify_rules_or_call_unauthorized_functions() {
    let h = setup();

    // 1. Agent tries to call `remove_context_rule` on the smart account itself using Rule 1
    let res1 = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
        let payload1 = make_payload(&h.env, 40);
        let admin_ctx = Context::Contract(ContractContext {
            contract: h.account_id.clone(),
            fn_name: symbol_short!("rm_rule"),
            args: vec![&h.env, 0u32.into_val(&h.env)],
        });
        let auth1 = sign_auth(
            &h.env,
            &h.account_id,
            &h.verifier_id,
            &h.agent_sk,
            vec![&h.env, 1u32],
            &payload1,
        );
        let _ = h.env.as_contract(&h.account_id, || {
            MandateAccount::__check_auth(h.env.clone(), payload1, auth1, vec![&h.env, admin_ctx])
        });
    }));
    assert!(
        res1.is_err(),
        "Agent must not authorize calls to the smart account"
    );

    // 2. Agent tries to use Owner Rule 0
    let res2 = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
        let payload2 = make_payload(&h.env, 41);
        let ctx2 = transfer_context(&h.env, &h.token_id, &h.account_id, &h.merchant, HALF_USDC);
        let auth2 = sign_auth(
            &h.env,
            &h.account_id,
            &h.verifier_id,
            &h.agent_sk,
            vec![&h.env, 0u32],
            &payload2,
        );
        let _ = h.env.as_contract(&h.account_id, || {
            MandateAccount::__check_auth(h.env.clone(), payload2, auth2, vec![&h.env, ctx2])
        });
    }));
    assert!(res2.is_err(), "Agent key must not satisfy Owner Rule 0");

    // 3. Agent tries to call `approve` instead of `transfer` on the token contract -> #3905
    let approve_res = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
        let payload3 = make_payload(&h.env, 42);
        let approve_ctx = Context::Contract(ContractContext {
            contract: h.token_id.clone(),
            fn_name: symbol_short!("approve"),
            args: vec![
                &h.env,
                h.account_id.into_val(&h.env),
                h.merchant.into_val(&h.env),
                HALF_USDC.into_val(&h.env),
                2000u32.into_val(&h.env),
            ],
        });
        let auth3 = sign_auth(
            &h.env,
            &h.account_id,
            &h.verifier_id,
            &h.agent_sk,
            vec![&h.env, 1u32],
            &payload3,
        );
        let _ = h.env.as_contract(&h.account_id, || {
            MandateAccount::__check_auth(h.env.clone(), payload3, auth3, vec![&h.env, approve_ctx])
        });
    }));
    assert!(
        approve_res.is_err(),
        "Agent must not call non-transfer functions on token"
    );
}

#[test]
fn test_multiple_scoped_agents_enforce_independent_limits() {
    let h = setup();

    // Register a second scoped agent ("compute-agent") on the same smart account
    // with a different signer key, higher limits (1 USDC/tx, 5 USDC/24h), and a distinct merchant.
    let compute_sk = SigningKey::from_bytes(&[9u8; 32]);
    let compute_signer = make_external_signer(&h.env, &h.verifier_id, &compute_sk);
    let compute_merchant = Address::generate(&h.env);

    let compute_params = MandatePolicyParams {
        max_per_tx: ONE_USDC,
        max_per_period: FIVE_USDC,
        period_ledgers: DAY_LEDGERS,
        allowed_recipients: vec![&h.env, compute_merchant.clone()],
        valid_until: Some(1000 + DAY_LEDGERS * 7),
    };
    let compute_params_val: Val = compute_params.into_val(&h.env);
    let mut policies = Map::new(&h.env);
    policies.set(h.policy_id.clone(), compute_params_val);

    let account = MandateAccountClient::new(&h.env, &h.account_id);
    let compute_rule = account.add_context_rule(
        &stellar_accounts::smart_account::ContextRuleType::CallContract(h.token_id.clone()),
        &String::from_str(&h.env, "compute-agent"),
        &Some(1000 + DAY_LEDGERS * 7),
        &vec![&h.env, compute_signer],
        &policies,
    );
    assert_eq!(compute_rule.id, 2u32);

    // Exhaust Agent 1 (Rule #1) rolling cap: 5 x 1 USDC = 5 USDC to h.merchant
    for i in 0..5u8 {
        let p = make_payload(&h.env, 60 + i);
        let ctx = transfer_context(&h.env, &h.token_id, &h.account_id, &h.merchant, ONE_USDC);
        let auth = sign_auth(&h.env, &h.account_id, &h.verifier_id, &h.agent_sk, vec![&h.env, 1u32], &p);
        let res = h.env.as_contract(&h.account_id, || {
            MandateAccount::__check_auth(h.env.clone(), p, auth, vec![&h.env, ctx])
        });
        assert!(res.is_ok());
    }

    // Agent 1 is now capped (#3902)
    let agent1_blocked = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
        let p = make_payload(&h.env, 70);
        let ctx = transfer_context(&h.env, &h.token_id, &h.account_id, &h.merchant, HALF_USDC);
        let auth = sign_auth(&h.env, &h.account_id, &h.verifier_id, &h.agent_sk, vec![&h.env, 1u32], &p);
        let _ = h.env.as_contract(&h.account_id, || {
            MandateAccount::__check_auth(h.env.clone(), p, auth, vec![&h.env, ctx])
        });
    }));
    assert!(agent1_blocked.is_err(), "Agent 1 must be capped at 5 USDC");

    // Compute Agent (Rule #2) still has its full independent 5 USDC allowance for compute_merchant
    let p2 = make_payload(&h.env, 71);
    let ctx2 = transfer_context(&h.env, &h.token_id, &h.account_id, &compute_merchant, ONE_USDC);
    let auth2 = sign_auth(&h.env, &h.account_id, &h.verifier_id, &compute_sk, vec![&h.env, 2u32], &p2);
    let res2 = h.env.as_contract(&h.account_id, || {
        MandateAccount::__check_auth(h.env.clone(), p2, auth2, vec![&h.env, ctx2])
    });
    assert!(res2.is_ok(), "Compute Agent must have an independent rolling allowance");

    // Compute Agent cannot pay Agent 1's merchant (#3903 — independent whitelist)
    let cross_merchant = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
        let p3 = make_payload(&h.env, 72);
        let ctx3 = transfer_context(&h.env, &h.token_id, &h.account_id, &h.merchant, HALF_USDC);
        let auth3 = sign_auth(&h.env, &h.account_id, &h.verifier_id, &compute_sk, vec![&h.env, 2u32], &p3);
        let _ = h.env.as_contract(&h.account_id, || {
            MandateAccount::__check_auth(h.env.clone(), p3, auth3, vec![&h.env, ctx3])
        });
    }));
    assert!(cross_merchant.is_err(), "Compute Agent must not pay Agent 1's merchant");

    // Verify independent policy states
    let policy = MandatePolicyClient::new(&h.env, &h.policy_id);
    assert_eq!(policy.get_policy_state(&h.account_id, &1u32).spent_in_window, FIVE_USDC);
    assert_eq!(policy.get_policy_state(&h.account_id, &2u32).spent_in_window, ONE_USDC);
}

#[test]
#[should_panic(expected = "Error(Contract, #3903)")]
fn test_lookalike_address_poisoning_fails_3903() {
    let h = setup();
    let lookalike_recipient = Address::generate(&h.env);
    assert_ne!(lookalike_recipient, h.merchant);

    let payload = make_payload(&h.env, 88);
    let ctx = transfer_context(
        &h.env,
        &h.token_id,
        &h.account_id,
        &lookalike_recipient,
        HALF_USDC,
    );
    let auth = sign_auth(
        &h.env,
        &h.account_id,
        &h.verifier_id,
        &h.agent_sk,
        vec![&h.env, 1u32],
        &payload,
    );

    let _ = h.env.as_contract(&h.account_id, || {
        MandateAccount::__check_auth(h.env.clone(), payload, auth, vec![&h.env, ctx])
    });
}

#[test]
fn test_isolated_treasury_cells_enforce_boundaries_and_independent_kill_switch() {
    let h = setup();

    // Cell A is h.account_id (Supplier Payments Cell) with h.agent_sk -> h.merchant.
    // Deploy Cell B (Contractor Payroll Cell) as a completely distinct MandateAccount contract
    // with its own operator key, its own contractor recipient, and its own isolated policy state.
    let payroll_owner_sk = SigningKey::from_bytes(&[21u8; 32]);
    let payroll_op_sk = SigningKey::from_bytes(&[22u8; 32]);
    let payroll_owner = make_external_signer(&h.env, &h.verifier_id, &payroll_owner_sk);
    let payroll_op = make_external_signer(&h.env, &h.verifier_id, &payroll_op_sk);
    let contractor = Address::generate(&h.env);

    let payroll_params = MandatePolicyParams {
        max_per_tx: ONE_USDC,
        max_per_period: FIVE_USDC,
        period_ledgers: DAY_LEDGERS,
        allowed_recipients: vec![&h.env, contractor.clone()],
        valid_until: Some(1000 + DAY_LEDGERS * 7),
    };
    let payroll_params_val: Val = payroll_params.into_val(&h.env);

    let cell_b_id = h.env.register(
        MandateAccount,
        (
            payroll_owner,
            payroll_op,
            h.token_id.clone(),
            h.policy_id.clone(),
            payroll_params_val,
            DAY_LEDGERS * 7,
        ),
    );

    // 1. Distinct contract addresses per cell
    assert_ne!(h.account_id, cell_b_id);

    let ctx_a = transfer_context(&h.env, &h.token_id, &h.account_id, &h.merchant, HALF_USDC);
    let ctx_b = transfer_context(&h.env, &h.token_id, &cell_b_id, &contractor, HALF_USDC);

    // 2. Kill Switch on Cell A revokes Supplier operator...
    let cell_a_client = MandateAccountClient::new(&h.env, &h.account_id);
    cell_a_client.remove_context_rule(&1u32);

    // 3. ...while Cell B (Contractor Payroll) continues settling normally!
    let p_b_ok = make_payload(&h.env, 94);
    let auth_b_ok = sign_auth(
        &h.env,
        &cell_b_id,
        &h.verifier_id,
        &payroll_op_sk,
        vec![&h.env, 1u32],
        &p_b_ok,
    );
    let ok_b = h.env.as_contract(&cell_b_id, || {
        MandateAccount::__check_auth(h.env.clone(), p_b_ok, auth_b_ok, vec![&h.env, ctx_b.clone()])
    });
    assert!(ok_b.is_ok(), "Cell B must remain unaffected by Cell A kill switch");

    // 4. Supplier operator (Cell A) CANNOT authorize a payout on Cell B
    let cross_a_res = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
        let p_cross_a = make_payload(&h.env, 91);
        let auth_a_on_b = sign_auth(
            &h.env,
            &cell_b_id,
            &h.verifier_id,
            &h.agent_sk,
            vec![&h.env, 1u32],
            &p_cross_a,
        );
        let _ = h.env.as_contract(&cell_b_id, || {
            MandateAccount::__check_auth(h.env.clone(), p_cross_a, auth_a_on_b, vec![&h.env, ctx_b])
        });
    }));
    assert!(cross_a_res.is_err(), "Supplier operator must not authorize Cell B");

    // 5. Payroll operator (Cell B) CANNOT authorize a payout on Cell A
    let cross_b_res = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
        let p_cross_b = make_payload(&h.env, 92);
        let auth_b_on_a = sign_auth(
            &h.env,
            &h.account_id,
            &h.verifier_id,
            &payroll_op_sk,
            vec![&h.env, 1u32],
            &p_cross_b,
        );
        let _ = h.env.as_contract(&h.account_id, || {
            MandateAccount::__check_auth(h.env.clone(), p_cross_b, auth_b_on_a, vec![&h.env, ctx_a.clone()])
        });
    }));
    assert!(cross_b_res.is_err(), "Payroll operator must not authorize Cell A");

    // 6. Cell A operator is blocked after Cell A kill switch
    let killed_a = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
        let p_a_after_kill = make_payload(&h.env, 93);
        let auth_a_dead = sign_auth(
            &h.env,
            &h.account_id,
            &h.verifier_id,
            &h.agent_sk,
            vec![&h.env, 1u32],
            &p_a_after_kill,
        );
        let _ = h.env.as_contract(&h.account_id, || {
            MandateAccount::__check_auth(h.env.clone(), p_a_after_kill, auth_a_dead, vec![&h.env, ctx_a])
        });
    }));
    assert!(killed_a.is_err(), "Cell A operator must be blocked after Cell A kill switch");
}
