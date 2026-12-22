# CI hardening: token, pins, fork gate (#2940)

- **Token.** `ci.yml` and `pr-body.yml` run with `contents: read`. No job in them writes to the repo.
- **Pins.** Every action in all four workflows is pinned to a full commit SHA, with its version in a comment. The SHAs are
  the ones the old tags pointed to on 2026-12-22. `dtolnay/rust-toolchain` moves from its `stable` branch to a `master`
  commit, which needs `toolchain: stable` spelled out; the installed toolchain is the same.
- **Fork gate.** `e2e-smoke` and `cargo-check` run on Matt's Mac. A pull request from a fork no longer reaches them.

**Choice for Matt.** GitHub counts a skipped required check as passed, so a fork PR can look green without e2e or cargo.
Don't merge one on green alone.

**Not tested here.** The release and Pages workflows only run on a tag and on `main`, so this PR's CI does not exercise
their pins.
