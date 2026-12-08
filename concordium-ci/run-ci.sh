#!/bin/bash
# CI orchestration: phase1 -> card to main -> phase2 -> results commit.
# Runs inside GitHub Actions on the concordium-run branch. Testnet only.
set -euo pipefail
cd "$(dirname "$0")"
git config user.name "tgp-guard-ci"
git config user.email "ci@georgeonweb3.invalid"

if [ -f results/receipts.json ]; then
  echo "RESULTS_EXIST: registration already completed; nothing to do."
  exit 0
fi

npm install --no-audit --no-fund

# Seed: use repo secret if provided, else generate fresh (loadOrCreateSeed).
if [ -n "${CCD_SEED_HEX:-}" ]; then
  printf '%s' "$CCD_SEED_HEX" > seed.hex
  chmod 600 seed.hex
  echo "seed: from repo secret"
else
  echo "seed: fresh in-run"
fi

node phase1.mjs
test -f agent-card.json

# Push the agent card to main at concordium/agent-card.json.
rm -rf /tmp/main-wt
git worktree add /tmp/main-wt origin/main
mkdir -p /tmp/main-wt/concordium
cp agent-card.json /tmp/main-wt/concordium/agent-card.json
cd /tmp/main-wt
git add concordium/agent-card.json
if git diff --cached --quiet; then
  echo "card already on main, identical"
else
  git commit -m "Add Concordium agent card for tgp-guard (testnet CIS-8004)"
  git push origin HEAD:main
fi
cd - >/dev/null
git worktree remove /tmp/main-wt --force

node phase2.mjs
test -f receipts.json

mkdir -p results
cp receipts.json state.json results/
cp run.log results/ 2>/dev/null || true
if [ -n "${CCD_SEED_PASSPHRASE:-}" ]; then
  openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -salt -in seed.hex -out results/seed.enc -pass env:CCD_SEED_PASSPHRASE
  echo "seed encrypted to results/seed.enc"
else
  echo "WARNING: CCD_SEED_PASSPHRASE not set; seed not preserved"
fi
git add results/
git commit -m "Concordium testnet registration results (receipts + state)"
git push origin HEAD:concordium-run
echo "CI_DONE"
