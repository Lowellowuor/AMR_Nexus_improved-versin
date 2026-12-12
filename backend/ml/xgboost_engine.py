"""
Pure-Python ML Engines (Zero External Pip Dependencies):
1. Regularized XGBoost (Second-Order Newton-Raphson GBDT, Chen & Guestrin 2016)
2. Exact Path-Dependent TreeSHAP Explainer (Lundberg et al. 2020)
3. Unsupervised Isolation Forest for Out-of-Distribution (OOD) Anomaly Detection (Liu et al. 2008)
4. Ridge-Regularized Multivariate Linear Regression (for Spatiotemporal EWS Forecasting)
"""

from __future__ import annotations

import math
import random
from typing import Any


def sigmoid(z: float) -> float:
    if z >= 0.0:
        ez = math.exp(-min(z, 35.0))
        return 1.0 / (1.0 + ez)
    ez = math.exp(max(z, -35.0))
    return ez / (1.0 + ez)


def logit(p: float) -> float:
    clipped = max(1e-6, min(1.0 - 1e-6, p))
    return math.log(clipped / (1.0 - clipped))


def _is_missing(val: Any) -> bool:
    if val is None:
        return True
    if isinstance(val, float) and math.isnan(val):
        return True
    return False


# ---------------------------------------------------------------------------
# 1. Second-Order Regularized XGBoost (binary:logistic)
# ---------------------------------------------------------------------------

def _fit_tree(
    rows: list[list[float]],
    g: list[float],
    h: list[float],
    indices: list[int],
    feature_names: list[str],
    *,
    depth: int,
    max_depth: int,
    reg_lambda: float,
    gamma: float,
    min_child_weight: float,
    col_indices: list[int],
    gain_accum: dict[str, float],
) -> dict[str, Any]:
    G = sum(g[i] for i in indices)
    H = sum(h[i] for i in indices)
    leaf_weight = -G / (H + reg_lambda)

    if depth >= max_depth or len(indices) < 8 or H < 2.0 * min_child_weight:
        return {"leaf": round(leaf_weight, 6), "cover": round(H, 4)}

    parent_score = (G * G) / (H + reg_lambda)
    best_gain = 0.0
    best_split: tuple[int, float, bool, list[int], list[int]] | None = None

    for f_idx in col_indices:
        missing_idx: list[int] = []
        non_missing: list[tuple[float, int]] = []
        for i in indices:
            val = rows[i][f_idx]
            if _is_missing(val):
                missing_idx.append(i)
            else:
                non_missing.append((float(val), i))

        if len(non_missing) < 4:
            continue

        non_missing.sort(key=lambda pair: pair[0])
        G_miss = sum(g[i] for i in missing_idx)
        H_miss = sum(h[i] for i in missing_idx)
        G_non_miss = G - G_miss
        H_non_miss = H - H_miss

        g_left_nm = 0.0
        h_left_nm = 0.0
        total_nm = len(non_missing)
        for pos in range(total_nm - 1):
            val_cur, idx_cur = non_missing[pos]
            g_left_nm += g[idx_cur]
            h_left_nm += h[idx_cur]
            val_next = non_missing[pos + 1][0]
            if val_next <= val_cur + 1e-9:
                continue

            g_right_nm = G_non_miss - g_left_nm
            h_right_nm = H_non_miss - h_left_nm
            threshold = 0.5 * (val_cur + val_next)

            directions = (True, False) if missing_idx else (True,)
            for default_left in directions:
                if default_left:
                    G_L = g_left_nm + G_miss
                    H_L = h_left_nm + H_miss
                    G_R = g_right_nm
                    H_R = h_right_nm
                else:
                    G_L = g_left_nm
                    H_L = h_left_nm
                    G_R = g_right_nm + G_miss
                    H_R = h_right_nm + H_miss

                if H_L < min_child_weight or H_R < min_child_weight:
                    continue

                gain = 0.5 * (
                    (G_L * G_L) / (H_L + reg_lambda)
                    + (G_R * G_R) / (H_R + reg_lambda)
                    - parent_score
                ) - gamma

                if gain > best_gain:
                    best_gain = gain
                    left_ids = [idx for _, idx in non_missing[: pos + 1]] + (missing_idx if default_left else [])
                    right_ids = [idx for _, idx in non_missing[pos + 1 :]] + ([] if default_left else missing_idx)
                    best_split = (f_idx, threshold, default_left, left_ids, right_ids)

    if best_split is None or best_gain <= 1e-6:
        return {"leaf": round(leaf_weight, 6), "cover": round(H, 4)}

    f_idx, threshold, default_left, left_ids, right_ids = best_split
    feat_name = feature_names[f_idx]
    gain_accum[feat_name] = gain_accum.get(feat_name, 0.0) + best_gain

    left_node = _fit_tree(
        rows,
        g,
        h,
        left_ids,
        feature_names,
        depth=depth + 1,
        max_depth=max_depth,
        reg_lambda=reg_lambda,
        gamma=gamma,
        min_child_weight=min_child_weight,
        col_indices=col_indices,
        gain_accum=gain_accum,
    )
    right_node = _fit_tree(
        rows,
        g,
        h,
        right_ids,
        feature_names,
        depth=depth + 1,
        max_depth=max_depth,
        reg_lambda=reg_lambda,
        gamma=gamma,
        min_child_weight=min_child_weight,
        col_indices=col_indices,
        gain_accum=gain_accum,
    )
    return {
        "feature": feat_name,
        "threshold": round(threshold, 6),
        "default_left": bool(default_left),
        "gain": round(best_gain, 4),
        "cover": round(H, 4),
        "left": left_node,
        "right": right_node,
    }


def _scale_tree_leaves(node: dict[str, Any], learning_rate: float) -> None:
    if "leaf" in node:
        node["leaf"] = round(float(node["leaf"]) * learning_rate, 6)
        return
    _scale_tree_leaves(node["left"], learning_rate)
    _scale_tree_leaves(node["right"], learning_rate)


def predict_tree_margin(node: dict[str, Any], vec: dict[str, float | None]) -> float:
    cur = node
    while "leaf" not in cur:
        val = vec.get(cur["feature"])
        if _is_missing(val):
            cur = cur["left"] if cur.get("default_left", True) else cur["right"]
        elif float(val) <= float(cur["threshold"]):  # type: ignore[arg-type]
            cur = cur["left"]
        else:
            cur = cur["right"]
    return float(cur["leaf"])


def expected_tree_value(node: dict[str, Any]) -> float:
    if "leaf" in node:
        return float(node["leaf"])
    cov_l = max(1e-6, float(node["left"].get("cover", 1.0)))
    cov_r = max(1e-6, float(node["right"].get("cover", 1.0)))
    tot = cov_l + cov_r
    return (cov_l / tot) * expected_tree_value(node["left"]) + (cov_r / tot) * expected_tree_value(node["right"])


# ---------------------------------------------------------------------------
# 2. Exact Path-Dependent TreeSHAP
# ---------------------------------------------------------------------------

def _tree_shap_recurse(
    node: dict[str, Any],
    vec: dict[str, float | None],
    unique_path: list[tuple[str, float, float, float]],
    phi: dict[str, float],
) -> None:
    if "leaf" in node:
        leaf_val = float(node["leaf"])
        for i in range(1, len(unique_path)):
            feat_i = unique_path[i][0]
            z_i, o_i = unique_path[i][1], unique_path[i][2]
            prev = [path_item for idx_p, path_item in enumerate(unique_path) if idx_p != i]
            m = [0.0] * len(prev)
            m[0] = 1.0
            for j in range(1, len(prev)):
                pj = prev[j]
                pj_z, pj_o = pj[1], pj[2]
                next_m = [0.0] * len(prev)
                for k in range(j + 1):
                    if k < j:
                        next_m[k] += m[k] * pj_z * ((j - k) / float(j + 1))
                    if k > 0:
                        next_m[k] += m[k - 1] * pj_o * (k / float(j + 1))
                m = next_m
            w_sum = sum(m)
            phi[feat_i] = phi.get(feat_i, 0.0) + w_sum * (o_i - z_i) * leaf_val
        return

    feat = node["feature"]
    left_node = node["left"]
    right_node = node["right"]
    cov_node = max(1e-6, float(node.get("cover", 1.0)))
    cov_l = max(1e-6, float(left_node.get("cover", 1.0)))
    cov_r = max(1e-6, float(right_node.get("cover", 1.0)))
    r_l = cov_l / cov_node
    r_r = cov_r / cov_node

    val = vec.get(feat)
    if _is_missing(val):
        goes_left = bool(node.get("default_left", True))
    else:
        goes_left = float(val) <= float(node["threshold"])  # type: ignore[arg-type]

    hot_node, cold_node = (left_node, right_node) if goes_left else (right_node, left_node)
    hot_zero, cold_zero = (r_l, r_r) if goes_left else (r_r, r_l)

    existing_idx = next((idx for idx, item in enumerate(unique_path) if item[0] == feat), None)

    def _extend(path: list[tuple[str, float, float, float]], z_f: float, o_f: float, f_name: str) -> list[tuple[str, float, float, float]]:
        new_path = list(path)
        if existing_idx is not None:
            old_f, old_z, old_o, _ = new_path[existing_idx]
            new_path[existing_idx] = (old_f, old_z * z_f, old_o * o_f, 1.0)
        else:
            new_path.append((f_name, z_f, o_f, 1.0))
        return new_path

    _tree_shap_recurse(hot_node, vec, _extend(unique_path, hot_zero, 1.0, feat), phi)
    _tree_shap_recurse(cold_node, vec, _extend(unique_path, cold_zero, 0.0, feat), phi)


def compute_exact_treeshap(
    trees: list[dict[str, Any]],
    vec: dict[str, float | None],
) -> dict[str, float]:
    phi: dict[str, float] = {}
    for tree in trees:
        _tree_shap_recurse(tree, vec, [("__root__", 1.0, 1.0, 1.0)], phi)
    return phi


def train_xgboost_classifier(
    train_vecs: list[dict[str, float | None]],
    train_y: list[int],
    feature_names: list[str],
    *,
    sample_weights: list[float] | None = None,
    n_estimators: int = 55,
    max_depth: int = 3,
    learning_rate: float = 0.085,
    reg_lambda: float = 2.5,
    gamma: float = 0.25,
    min_child_weight: float = 4.0,
    subsample: float = 0.85,
    colsample_bytree: float = 0.8,
    seed: int = 202612,
) -> dict[str, Any]:
    rng = random.Random(seed)
    n = len(train_vecs)
    if sample_weights is None:
        weights = [1.0] * n
    else:
        weights = list(sample_weights)

    rows: list[list[float]] = [
        [float("nan") if _is_missing(vec.get(name)) else float(vec[name]) for name in feature_names]  # type: ignore[arg-type]
        for vec in train_vecs
    ]

    pos_w = sum(w for y, w in zip(train_y, weights) if y == 1)
    tot_w = max(1e-6, sum(weights))
    base_prob = max(0.05, min(0.95, pos_w / tot_w))
    base_score = logit(base_prob)

    margins = [base_score] * n
    trees: list[dict[str, Any]] = []
    gain_accum: dict[str, float] = {name: 0.0 for name in feature_names}
    n_cols = max(1, int(round(len(feature_names) * colsample_bytree)))

    for _round in range(n_estimators):
        g = [weights[i] * (sigmoid(margins[i]) - train_y[i]) for i in range(n)]
        h = [
            weights[i] * max(1e-6, sigmoid(margins[i]) * (1.0 - sigmoid(margins[i])))
            for i in range(n)
        ]

        if subsample < 1.0:
            sub_indices = [i for i in range(n) if rng.random() < subsample]
            if len(sub_indices) < max(20, int(0.4 * n)):
                sub_indices = list(range(n))
        else:
            sub_indices = list(range(n))

        col_indices = sorted(rng.sample(range(len(feature_names)), n_cols))
        tree = _fit_tree(
            rows,
            g,
            h,
            sub_indices,
            feature_names,
            depth=0,
            max_depth=max_depth,
            reg_lambda=reg_lambda,
            gamma=gamma,
            min_child_weight=min_child_weight,
            col_indices=col_indices,
            gain_accum=gain_accum,
        )
        if "leaf" in tree and abs(float(tree["leaf"])) < 1e-6:
            break

        _scale_tree_leaves(tree, learning_rate)
        trees.append(tree)
        for i in range(n):
            margins[i] += predict_tree_margin(tree, train_vecs[i])

    total_gain = sum(gain_accum.values()) or 1.0
    feature_importance = {
        name: round(gain_accum[name] / total_gain, 4)
        for name in sorted(feature_names, key=lambda fn: gain_accum.get(fn, 0.0), reverse=True)
    }

    return {
        "base_score": round(base_score, 6),
        "trees": trees,
        "xgboost_params": {
            "objective": "binary:logistic",
            "booster": "gbtree",
            "n_estimators": len(trees),
            "max_depth": max_depth,
            "learning_rate": learning_rate,
            "reg_lambda": reg_lambda,
            "gamma": gamma,
            "min_child_weight": min_child_weight,
            "subsample": subsample,
            "colsample_bytree": colsample_bytree,
            "missing_value_strategy": "learned_default_direction",
            "explainer": "Exact TreeSHAP (Lundberg et al., 2020)",
        },
        "feature_importance": feature_importance,
    }


def predict_xgboost_margin(artifact: dict[str, Any], vec: dict[str, float | None]) -> float:
    margin = float(artifact.get("base_score", 0.0))
    for tree in artifact.get("trees", []):
        margin += predict_tree_margin(tree, vec)
    platt_slope = float(artifact.get("platt_slope", 1.0))
    platt_intercept = float(artifact.get("platt_intercept", 0.0))
    return platt_intercept + platt_slope * margin


# ---------------------------------------------------------------------------
# 3. Unsupervised Isolation Forest (Liu et al. 2008)
# ---------------------------------------------------------------------------

def _iforest_c(n: int) -> float:
    if n <= 1:
        return 0.0
    if n == 2:
        return 1.0
    h_n_1 = math.log(n - 1) + 0.5772156649
    return 2.0 * h_n_1 - (2.0 * (n - 1) / float(n))


def _encode_iforest_val(val: float | None) -> float:
    return -1.0 if _is_missing(val) else float(val)  # type: ignore[arg-type]


def _fit_itree(
    sample_rows: list[list[float]],
    feature_names: list[str],
    depth: int,
    max_depth: int,
    rng: random.Random,
) -> dict[str, Any]:
    n = len(sample_rows)
    if depth >= max_depth or n <= 1:
        return {"size": n}

    n_feats = len(feature_names)
    candidates = list(range(n_feats))
    rng.shuffle(candidates)
    for f_idx in candidates:
        vals = [r[f_idx] for r in sample_rows]
        lo, hi = min(vals), max(vals)
        if hi <= lo + 1e-9:
            continue
        split_val = rng.uniform(lo, hi)
        left = [r for r in sample_rows if r[f_idx] < split_val]
        right = [r for r in sample_rows if r[f_idx] >= split_val]
        if not left or not right:
            continue
        return {
            "f": feature_names[f_idx],
            "t": round(split_val, 4),
            "l": _fit_itree(left, feature_names, depth + 1, max_depth, rng),
            "r": _fit_itree(right, feature_names, depth + 1, max_depth, rng),
        }
    return {"size": n}


def _itree_path_length(node: dict[str, Any], vec: dict[str, float | None], depth: int = 0) -> tuple[float, list[str]]:
    if "size" in node:
        return float(depth) + _iforest_c(int(node["size"])), []
    val = _encode_iforest_val(vec.get(node["f"]))
    if val < float(node["t"]):
        ln, path_feats = _itree_path_length(node["l"], vec, depth + 1)
    else:
        ln, path_feats = _itree_path_length(node["r"], vec, depth + 1)
    return ln, [node["f"], *path_feats]


def train_isolation_forest(
    vecs: list[dict[str, float | None]],
    feature_names: list[str],
    *,
    n_trees: int = 48,
    sample_size: int = 128,
    seed: int = 202644,
) -> dict[str, Any]:
    rng = random.Random(seed)
    encoded_rows = [[_encode_iforest_val(v.get(name)) for name in feature_names] for v in vecs]
    max_depth = max(4, int(math.ceil(math.log2(max(2, sample_size)))))
    trees: list[dict[str, Any]] = []
    n_rows = len(encoded_rows)
    for _ in range(n_trees):
        if n_rows > sample_size:
            sub = rng.sample(encoded_rows, sample_size)
        else:
            sub = list(encoded_rows)
        trees.append(_fit_itree(sub, feature_names, 0, max_depth, rng))
    return {
        "n_trees": len(trees),
        "sample_size": min(sample_size, max(2, n_rows)),
        "c_norm": round(_iforest_c(min(sample_size, max(2, n_rows))), 4),
        "trees": trees,
    }


def score_isolation_forest(
    iforest: dict[str, Any],
    vec: dict[str, float | None],
    feature_means: dict[str, float],
    feature_labels: dict[str, str],
) -> tuple[float, list[str]]:
    trees = iforest.get("trees", [])
    c_norm = max(1e-6, float(iforest.get("c_norm", 1.0)))
    if not trees:
        return 0.15, []
    total_len = 0.0
    split_counts: dict[str, int] = {}
    for t in trees:
        plen, feats = _itree_path_length(t, vec, 0)
        total_len += plen
        for f in feats[:3]:
            split_counts[f] = split_counts.get(f, 0) + 1
    avg_len = total_len / len(trees)
    score = math.pow(2.0, -(avg_len / c_norm))
    score = max(0.02, min(0.99, round(score, 2)))

    # Identify top rare / unusual feature values relative to cohort prevalence
    deviations: list[tuple[float, str]] = []
    for f, val in vec.items():
        if val is None:
            continue
        mu = float(feature_means.get(f, 0.5))
        if f in {"age_years", "prior_antibiotic_days"}:
            diff = abs(float(val) - mu) / max(1.0, mu)
            if diff >= 0.8:
                deviations.append((diff, feature_labels.get(f, f)))
        else:
            rarity = abs(float(val) - mu)
            if rarity >= 0.72:
                deviations.append((rarity + 0.1 * split_counts.get(f, 0), feature_labels.get(f, f)))
    deviations.sort(key=lambda x: x[0], reverse=True)
    return score, [d[1] for d in deviations[:3]]


# ---------------------------------------------------------------------------
# 4. Ridge-Regularized Multivariate Linear Regression
# ---------------------------------------------------------------------------

def fit_ridge_regression(
    X: list[list[float]],
    y: list[float],
    l2_penalty: float = 1.5,
) -> list[float]:
    """
    Solves (X^T X + l2 * I) w = X^T y via Gauss-Jordan elimination.
    Assumes bias term (1.0) is included by caller as first column (unpenalized).
    """
    n = len(X)
    if n == 0 or not X[0]:
        return []
    d = len(X[0])
    A = [[0.0] * d for _ in range(d)]
    b = [0.0] * d
    for row, target in zip(X, y):
        for i in range(d):
            b[i] += row[i] * target
            for j in range(d):
                A[i][j] += row[i] * row[j]
    for i in range(1, d):
        A[i][i] += l2_penalty
    A[0][0] += 1e-6

    # Gauss-Jordan elimination with partial pivoting
    aug = [A[i] + [b[i]] for i in range(d)]
    for col in range(d):
        piv = max(range(col, d), key=lambda r: abs(aug[r][col]))
        aug[col], aug[piv] = aug[piv], aug[col]
        denom = aug[col][col]
        if abs(denom) < 1e-12:
            continue
        for j in range(col, d + 1):
            aug[col][j] /= denom
        for r in range(d):
            if r == col:
                continue
            factor = aug[r][col]
            for j in range(col, d + 1):
                aug[r][j] -= factor * aug[col][j]
    return [aug[i][d] for i in range(d)]
