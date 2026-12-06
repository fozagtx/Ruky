#!/usr/bin/env bash
# Local validator with the real pm-AMM program, Metaplex and the Pyth SOL feed cloned from devnet.
set -euo pipefail
exec solana-test-validator --reset --quiet --ledger "${LEDGER:-.anchor/test-ledger}" --url devnet \
  --clone-upgradeable-program GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y \
  --clone-upgradeable-program metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s \
  --clone 7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE \
  --upgradeable-program "$(solana-keygen pubkey target/deploy/ruky_cover-keypair.json)" target/deploy/ruky_cover.so keys/admin.json
