#!/usr/bin/env bash
# macOS: the Command Line Tools SDK can break host build scripts ("tapi error: malformed file").
# Use Xcode's SDK when it exists.
set -euo pipefail
XSDK=/Applications/Xcode.app/Contents/Developer/Platforms/MacOSX.platform/Developer/SDKs/MacOSX.sdk
[ -d "$XSDK" ] && export SDKROOT="$XSDK"
# Devnet/mainnet now reject deploying SBPF v0-v2 programs (SIMD-0500), so build v3.
# The IDL step runs `cargo test`, which rejects --arch, so build it separately.
anchor build --no-idl "$@" -- --arch v3
mkdir -p target/idl target/types
anchor idl build -o target/idl/ruky_cover.json -t target/types/ruky_cover.ts
