export interface EvidenceReceipt {
  id: string;
  cell: string;
  event: string;
  amount: string;
  detail: string;
  ledger?: number;
  dateLabel: string;
  verdict: "settled" | "blocked";
  errorCode?: number;
  hash: string | null;
}

export const VERIFIED_EVIDENCE_RECEIPTS: EvidenceReceipt[] = [
  {
    id: "supplier-cell-deployed",
    cell: "Supplier Payments",
    event: "Supplier Payments cell deployed",
    amount: "—",
    detail: "Supplier Payments smart account deployed on Stellar Testnet",
    ledger: 6387588,
    dateLabel: "Dec 2026",
    verdict: "settled",
    hash: "c4669a705c15b3fa81ddaee2b24be35011f5faec56cc30a520a52d6ba37a4eb7",
  },
  {
    id: "legitimate-supplier-payout",
    cell: "Supplier Payments",
    event: "Legitimate supplier payout",
    amount: "0.50 Mock USDC",
    detail: "Finance Officer paid verified supplier within per-payment and 24-hour caps",
    ledger: 6509881,
    dateLabel: "Dec 29, 2026",
    verdict: "settled",
    hash: "3cd40fc23163a9d40d24e2a75bec2182c7b2249049714f505effadef76ef2959",
  },
  {
    id: "changed-address-block",
    cell: "Supplier Payments",
    event: "Changed-address block",
    amount: "0.50 Mock USDC",
    detail: "Unapproved recipient address stopped before funds moved — balance unchanged",
    dateLabel: "Dec 29, 2026",
    verdict: "blocked",
    errorCode: 3903,
    hash: null,
  },
  {
    id: "payroll-cell-created",
    cell: "Contractor Payroll",
    event: "Contractor Payroll cell created",
    amount: "—",
    detail: "Deployed via MandateFactory and indexed in MandateRegistry",
    ledger: 6507431,
    dateLabel: "Dec 29, 2026",
    verdict: "settled",
    hash: "2d74891bf8643c86f01f0e483e8f3e81c72be48b72c4a5ddae6b8f80e7c44c83",
  },
  {
    id: "payroll-cell-funded",
    cell: "Contractor Payroll",
    event: "Contractor Payroll cell funded",
    amount: "250.00 Mock USDC",
    detail: "Initial operating float minted to isolated Contractor Payroll cell",
    ledger: 6507432,
    dateLabel: "Dec 29, 2026",
    verdict: "settled",
    hash: "3933066453e6d97db14a2dd3b37318720ac55841bc5b90384adb62a56a59c69f",
  },
  {
    id: "contractor-payout-settled",
    cell: "Contractor Payroll",
    event: "Contractor payout settled",
    amount: "0.50 Mock USDC",
    detail: "Payroll Operator paid verified contractor from isolated cell",
    ledger: 6507443,
    dateLabel: "Dec 29, 2026",
    verdict: "settled",
    hash: "8deac8c633110a6a1f4459e2525a9cde544944236614107c10bde46d59a1f4bc",
  },
  {
    id: "cross-cell-rejection",
    cell: "Cross-cell boundary",
    event: "Cross-cell rejection",
    amount: "0.50 Mock USDC",
    detail:
      "Supplier Payments operator blocked from spending Contractor Payroll cell during Soroban preflight simulation — no settled tx hash because funds never moved",
    dateLabel: "Dec 29, 2026",
    verdict: "blocked",
    errorCode: 3016,
    hash: null,
  },
];

export const VERIFIED_HISTORICAL_LEDGER = [
  {
    id: "hist-settled-1",
    attempt: "Legitimate supplier payout",
    amount: "0.50 Mock USDC",
    recipientLabel: "Verified supplier",
    recipient: "GDMDLQKLR7RZEA7MUTUPJQNKZ6RS4VQZ5EBT3PJP5KLFET4W5CUQMTFX",
    ruleChecked: "Supplier whitelist + Per-payment cap",
    status: "settled" as const,
    reason: "Confirmed on Stellar Testnet · Ledger #6,509,881 · Dec 29, 2026",
    errorCode: null,
    txHash: "3cd40fc23163a9d40d24e2a75bec2182c7b2249049714f505effadef76ef2959",
    explorerUrl:
      "https://stellar.expert/explorer/testnet/tx/3cd40fc23163a9d40d24e2a75bec2182c7b2249049714f505effadef76ef2959",
  },
  {
    id: "hist-blocked-1",
    attempt: "Changed-address invoice",
    amount: "0.50 Mock USDC",
    recipientLabel: "Unapproved recipient",
    recipient: "GCWFYTRHDUB72E2YFOPXEVLNBD2OOIRXHQBBWJWJI4FGQ5PGUEYFYKYH",
    ruleChecked: "Supplier whitelist",
    status: "blocked" as const,
    reason: "Preflight block · #3903 · Balance unchanged · Dec 29, 2026",
    errorCode: 3903,
    txHash: null,
    explorerUrl: null,
  },
];

export const SUBMISSION_PROOF_BUNDLE = [
  "Mandate — Pre-Committed Payouts on Stellar (Testnet)",
  "Repo: https://github.com/Chima30/mandate",
  "Live Demo: https://web-five-lovat-ppreq5pigu.vercel.app/",
  "Treasury Cells: https://web-five-lovat-ppreq5pigu.vercel.app/passport",
  "",
  "Contracts (Stellar Testnet):",
  "- Supplier Payments Cell: CDFSDKZUGQJNRYOXYJZ5ZF3XE62OTIAHHFTWLLY4ASUEFULZJIQ726SM",
  "- Contractor Payroll Cell: CABBAQ5QDJ7MOKJFXF3FC4CALC3YLBL7LNQDLGU73424P5MKLQX5UFVB",
  "- MandatePolicy: CAQUD533DKC5WIZT6QZGGS4M5O4YYBMEGWVUMKCFQFLUJ4WII5ZUCNEH",
  "- Ed25519Verifier: CCEG52BGU6M3D5MU3DJ2TXGJLUCT2WLK677FRXCXKUAQSPOLAYNWLHCP",
  "- MandateFactory: CDD63Z2FN7JYC5G2P762EBOV3SSVEGRFZNMN2VXXCRHUL7DXELC3VQUI",
  "- MandateRegistry: CBHS44KEM5W3Y6UTIM4JEHJJ6XHYXPELYHJCKOO2SLGWCN3D5EFNDFYD",
  "- Mock USDC (testnet): CBJGUWG4WVA7P7HDI7KVHRTDEHD67UBZ6CZMPI2XQGFNLG5CJ4JE6KA2",
  "",
  "Verified Transaction Evidence (Stellar Expert Testnet):",
  "- Supplier Payments cell deployed (Ledger #6,387,588): c4669a705c15b3fa81ddaee2b24be35011f5faec56cc30a520a52d6ba37a4eb7",
  "- Legitimate supplier payout (Ledger #6,509,881): 3cd40fc23163a9d40d24e2a75bec2182c7b2249049714f505effadef76ef2959",
  "- Contractor Payroll cell created (Ledger #6,507,431): 2d74891bf8643c86f01f0e483e8f3e81c72be48b72c4a5ddae6b8f80e7c44c83",
  "- Contractor Payroll funded (Ledger #6,507,432): 3933066453e6d97db14a2dd3b37318720ac55841bc5b90384adb62a56a59c69f",
  "- Contractor payout settled (Ledger #6,507,443): 8deac8c633110a6a1f4459e2525a9cde544944236614107c10bde46d59a1f4bc",
  "- Changed-address & Cross-cell blocks: Preflight blocks (#3903 / #3016), balance unchanged, no settled tx hash.",
].join("\n");
