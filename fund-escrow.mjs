// fund-escrow.mjs — one-off helper: move test USDC from the burner wallet
// into the burner's Telegraph escrow balance on Sepolia.
//
//   node --env-file=.env fund-escrow.mjs [amount-usdc]   (default 1)
//
// Steps: approve the Telegraph diamond to pull USDC, then call
// LedgerFacet.depositUSDC(amount). Testnet only. The escrow balance is what
// the devnode charges for /engine/v1/ask calls paid with scheme "escrow"
// (see ask.mjs --auto). No per-request settlement; failed asks never bill.
import { createPublicClient, createWalletClient, http, parseAbi } from "viem";
import { sepolia } from "viem/chains";
import { privateKeyToAccount } from "viem/accounts";

const USDC = "0xcc194e1a843B658526D0D5C431f670028582Ae17";
const DIAMOND = "0x72a70e949362670Bf8bceAd24eFC5b8f950aa08b";
// F10: a non-numeric, zero or negative amount used to throw uncaught from
// BigInt(). Validate before any key use or chain call.
const rawAmount = process.argv[2] || "1";
const amountNum = Number(rawAmount);
if (!Number.isFinite(amountNum) || amountNum <= 0) {
  console.error(`amount must be a positive number of USDC (got ${JSON.stringify(rawAmount)})`);
  process.exit(1);
}
const amount = BigInt(Math.round(amountNum * 1e6));
const account = privateKeyToAccount(process.env.EVM_PRIVATE_KEY);
const rpc = process.env.SEPOLIA_RPC_URL || "https://ethereum-sepolia-rpc.publicnode.com";
const publicClient = createPublicClient({ chain: sepolia, transport: http(rpc) });
const wallet = createWalletClient({ account, chain: sepolia, transport: http(rpc) });

console.log("burner:", account.address, "depositing", (Number(amount) / 1e6).toFixed(2), "test USDC to escrow");
const approveHash = await wallet.writeContract({
  address: USDC,
  abi: parseAbi(["function approve(address,uint256) returns (bool)"]),
  functionName: "approve",
  args: [DIAMOND, amount],
});
console.log("approve tx:", approveHash);
console.log("approve status:", (await publicClient.waitForTransactionReceipt({ hash: approveHash })).status);
const depositHash = await wallet.writeContract({
  address: DIAMOND,
  abi: parseAbi(["function depositUSDC(uint256)"]),
  functionName: "depositUSDC",
  args: [amount],
});
console.log("deposit tx:", depositHash);
console.log("deposit status:", (await publicClient.waitForTransactionReceipt({ hash: depositHash })).status);
