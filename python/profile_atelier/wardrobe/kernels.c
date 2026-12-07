#include <stddef.h>

#if defined(_WIN32)
#define API __declspec(dllexport)
#else
#define API __attribute__((visibility("default")))
#endif

API void factor_tridiagonal(size_t n, double *pivots,
                           const double *adjacent, double *multipliers) {
    for (size_t i = 0; i + 1 < n; ++i) {
        const double m = adjacent[i] / pivots[i];
        multipliers[i] = m;
        pivots[i + 1] -= m * adjacent[i];
    }
}

API void solve_factored(size_t n, size_t columns, const double *pivots,
                       const double *multipliers, const double *adjacent,
                       double *result) {
    for (size_t i = 1; i < n; ++i) {
        const double m = multipliers[i - 1];
        for (size_t j = 0; j < columns; ++j)
            result[i * columns + j] -= m * result[(i - 1) * columns + j];
    }
    for (size_t j = 0; j < columns; ++j)
        result[(n - 1) * columns + j] /= pivots[n - 1];
    for (size_t i = n - 1; i-- > 0;) {
        const double a = adjacent[i], p = pivots[i];
        for (size_t j = 0; j < columns; ++j)
            result[i * columns + j] = (result[i * columns + j] -
                                       a * result[(i + 1) * columns + j]) / p;
    }
}

#include <stdint.h>
#include <math.h>

static void alpha_interval(size_t n, size_t lo, size_t hi, size_t left,
                           size_t right, const double *previous,
                           const int64_t *cost, double *current, int32_t *parent) {
    const size_t mid = lo + (hi - lo) / 2;
    const size_t last = right < mid - 1 ? right : mid - 1;
    size_t best = left;
    double value = previous[left] + (double)cost[left * n + mid - 1];
    for (size_t k = left + 1; k <= last; ++k) {
        const double candidate = previous[k] + (double)cost[k * n + mid - 1];
        if (candidate < value) { value = candidate; best = k; }
    }
    current[mid] = value;
    parent[mid] = (int32_t)best;
    if (lo < mid) alpha_interval(n, lo, mid - 1, left, best, previous, cost, current, parent);
    if (mid < hi) alpha_interval(n, mid + 1, hi, best, right, previous, cost, current, parent);
}

API void alpha_partition_row(size_t n, size_t levels, const double *previous,
                             const int64_t *cost, double *current, int32_t *parent) {
    alpha_interval(n, levels, n, levels - 1, n - 1, previous, cost, current, parent);
}

API void joint_pass(size_t n, const double *transition, const double *drive,
                    const double *force, double *state, double *response, int emit) {
    double a = state[0], b = state[1];
    for (size_t i = 0; i < n; ++i) {
        if (emit) response[i] = atan(a);
        const double next_a = transition[0] * a + transition[1] * b + drive[0] * force[i];
        const double next_b = transition[2] * a + transition[3] * b + drive[1] * force[i];
        a = next_a; b = next_b;
    }
    state[0] = a; state[1] = b;
}
