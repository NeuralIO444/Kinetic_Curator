# The native memory check runs alone

`cargo-check` failed on two pull requests that touch no Rust (#3012, #3016) with "RSS growth must be strictly bounded".

The check reads the memory of the whole process, and `cargo test` runs all tests as threads of one process. The video and codec tests allocate at the same moment, and what they took was counted as growth.

The test now starts its own binary again with only itself selected, and that child does the 300 cycles. The 24 MB bound and every assertion are unchanged. The parent fails unless the child reports one passed test, so a renamed test cannot pass by running nothing.

Not run here: the test needs macOS, so CI's Mac proves it.
