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
