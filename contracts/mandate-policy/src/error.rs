use soroban_sdk::contracterror;

/// Custom Mandate policy errors following OpenZeppelin's 39XX convention.
#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum MandatePolicyError {
    /// Single transfer amount exceeds max_per_tx.
    PerTxLimitExceeded = 3901,
    /// Cumulative spend in the rolling ledger window exceeds max_per_period.
    RollingPeriodLimitExceeded = 3902,
    /// Transfer recipient is not in the configured whitelist.
    RecipientNotWhitelisted = 3903,
    /// Policy has expired (valid_until passed), been revoked, or is not installed.
    PolicyExpiredOrRevoked = 3904,
    /// Attempted to invoke a function other than SEP-41 `transfer`.
    UnauthorizedFunction = 3905,
    /// Invalid policy configuration or malformed transfer arguments.
    InvalidPolicyConfig = 3906,
}
