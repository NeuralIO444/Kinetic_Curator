# agent2/2911-bake-cap — stillBakeWait's cap scales with the change (#2911)

**Ruling.** Matt, 2026-12-20: scale the cap with the change. The share is 0.25, amended from my first proposal of 0.2, which left the #2918 case failing.

**Defect.** The load verdict was `mean <= min(0.35 × change, 3)`. The fixed cap of 3 (a QA note on #2892) was set when load changes read 2.88–7.59. On CI they now read 18–25, and the healthy ambient floor scales with them. Two healthy loads failed: #2918 (mean 4.41, ratio 0.23, change 18.9) and #2934 (mean 3.64, ratio 0.14, change 25.1).

**Fix.** `cap = max(3, 0.25 × change)`, still under the 0.35 ratio. The failure message prints the cap it used.

| Case                              | Mean  | Limit | Verdict |
| --------------------------------- | ----- | ----- | ------- |
| #2918 healthy                     | 4.41  | 4.72  | pass    |
| #2934 healthy                     | 3.64  | 6.28  | pass    |
| #2884 healthy                     | 1.88  | 2.45  | pass    |
| reverted-hold defect (ratio 1.29) | 10.32 | 2.80  | fail    |
| the same defect at change 25      | 32.25 | 6.25  | fail    |

Lint and prettier are clean. Test bound only.
