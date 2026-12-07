# Drafts for the factor_analyzer maintainers

Two errors in `factor_analyzer` 0.5.1 that SurveyDoctor corrects in its own code (`backend/surveydoctor/structure.py`; evidence against R's `psych` in `docs/validation.md`). Reporting them helps everyone who uses the library. The owner posts them at https://github.com/EducationalTestingService/factor_analyzer/issues from their own GitHub account.

On 7 December 2026 the issue list had no report of the first problem (searched for "phi"; #113 introduced `phi_` but is about something else). The second is open as #151 with no comments.

The numbers below come from running the script in the issue (factor_analyzer 0.5.1, numpy 2.4.6, Python 3.11, 7 December 2026). It downloads the public `bfi` data, so the maintainers can run it as it is.

---

## 1. New issue

**Title:** `phi_` is not reordered when factors are sorted after an oblique rotation

**Body:**

After an oblique rotation, `FactorAnalyzer.fit` sorts the factors by explained variance and reorders `loadings_` and `structure_`, but not `phi_`. So `phi_` no longer matches the other two: for an oblique solution, `structure_` should equal `loadings_ @ phi_`, and it does not.

The values in `phi_` are right, only their order is wrong: one permutation of its rows and columns gives the factor correlations that do satisfy `structure = loadings @ phi`.

```python
import warnings
from importlib.metadata import version
from itertools import permutations

import numpy as np
import pandas as pd
from factor_analyzer import FactorAnalyzer

URL = "https://raw.githubusercontent.com/vincentarelbundock/Rdatasets/master/csv/psych/bfi.csv"
items = [f"{s}{i}" for s in "ACENO" for i in range(1, 6)]
data = pd.read_csv(URL)[items].dropna()

with warnings.catch_warnings():
    warnings.simplefilter("ignore")
    fa = FactorAnalyzer(n_factors=5, rotation="oblimin", method="minres").fit(data)

L, S, phi = fa.loadings_, fa.structure_, fa.phi_
print(version("factor_analyzer"), len(data))
print(np.abs(L @ phi - S).max())                      # should be ~0

phi_fixed = np.linalg.lstsq(L, S, rcond=None)[0]       # the Phi that fits L and S
print(np.abs(L @ phi_fixed - S).max())

best = min(permutations(range(5)), key=lambda p: np.abs(phi[np.ix_(p, p)] - phi_fixed).max())
print(best, np.abs(phi[np.ix_(best, best)] - phi_fixed).max())
```

Output (rounded, with a note on each line):

```
0.5.1 2436
0.4516            max |loadings_ @ phi_ - structure_|
5.6e-16           with the Phi solved from loadings_ and structure_
(1, 2, 0, 4, 3) 6.9e-16    phi_, permuted, equals that Phi
```

In our own validation (the same model, with the reverse-worded items reverse-scored first), the reordered `phi_` matches R's `psych::fa(r, nfactors = 5, fm = "minres", rotate = "oblimin")$Phi` to within 4e-6.

**Suggested fix:** wherever `fit` sorts the factors (the same index that reorders `loadings_` and `structure_`), apply it to both the rows and the columns of `phi_`: `phi_ = phi_[np.ix_(order, order)]`.

---

## 2. Comment on issue #151 (oblique communalities)

**Comment:**

I can confirm this with 0.5.1. After an oblique rotation, `get_communalities()` returns the row sums of squared pattern loadings, but with correlated factors the communality is `diag(L Φ Lᵀ)`.

On the 25 `bfi` items (5 factors, minres, oblimin, n = 2,436 complete cases), the largest difference between `get_communalities()` and `diag(L Φ Lᵀ)` is **0.1175** (item E3). In our validation against R, `diag(L Φ Lᵀ)` matches `psych::fa`'s communalities to within 3e-6.

One thing to watch when fixing it: `phi_` is currently in a different order from `loadings_` after sorting (new issue: "`phi_` is not reordered when factors are sorted after an oblique rotation"), so `diag(loadings_ @ phi_ @ loadings_.T)` gives wrong values until that is fixed too. With Φ solved from the library's own matrices (`np.linalg.lstsq(fa.loadings_, fa.structure_, rcond=None)[0]`) the result is correct.
