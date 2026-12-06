"""Linear-time symmetric tridiagonal factorization and transport solves."""

import numpy as np


def factor_tridiagonal(diagonal, adjacent):
    pivots = np.asarray(diagonal, dtype=np.float64).copy()
    multipliers = np.empty_like(adjacent)
    for i in range(len(adjacent)):
        multipliers[i] = adjacent[i] / pivots[i]
        pivots[i + 1] -= multipliers[i] * adjacent[i]
    return pivots, multipliers


def solve_factored(factor, adjacent, rhs):
    pivots, multipliers = factor
    result = np.asarray(rhs, dtype=np.float64).copy()
    for i, multiplier in enumerate(multipliers, 1):
        result[i] -= multiplier * result[i - 1]
    result[-1] /= pivots[-1]
    for i in range(len(result) - 2, -1, -1):
        result[i] = (result[i] - adjacent[i] * result[i + 1]) / pivots[i]
    return result
