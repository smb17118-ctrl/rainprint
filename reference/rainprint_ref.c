/* ============================================================================
 * rainprint_ref.c — designer's reference prototype for the Rainprint project
 * ----------------------------------------------------------------------------
 * PURPOSE   A small, dependency-free C reference used during the design phase to
 *           (1) choose the numerical scheme and (2) fix realistic acceptance
 *           thresholds for the benchmark suite in MASTER_PROMPT.md. Use it for
 *           DIFFERENTIAL TESTING of the production TypeScript/GLSL solver. It is
 *           not the product solver (no infiltration, inlets, sewers, interventions).
 * PROVENANCE Written by an AI assistant (Anthropic Claude) on 2026-12-17/18 during
 *           the hackathon period as part of project design. Disclose it as such.
 * BUILD     gcc -O3 -march=native -o rainprint_ref rainprint_ref.c -lm
 * RUN       ./rainprint_ref            (~1 minute on one laptop core)
 *
 * MODEL     2-D shallow-water equations, first-order Godunov finite volumes,
 *           HLL approximate Riemann flux, hydrostatic reconstruction of
 *           Chen & Noelle (2017, SIAM J. Numer. Anal. 55(2):758-784), pointwise
 *           semi-implicit Manning friction, rain as a mass source, CFL = 0.25.
 *           State per cell: h (depth), hu, hv (unit discharges). Double precision.
 *           For the scheme-selection study it also contains
 *             - HLL + classic Audusse et al. (2004) hydrostatic reconstruction
 *             - local-inertial scheme of de Almeida et al. (2012) with a Froude limiter
 * RAINDROP TAGGING ("rainprint")
 *           Particles carry a rain volume and the id of the cell they fell on.
 *           Each step a particle in cell c leaves through face f with probability
 *              p_f = max(0, outward mass flux through f) * dt / (h_c * dx)
 *           using the SAME face fluxes as the solver, so particle volume equals
 *           solver volume in expectation (an unbiased Monte-Carlo tracer).
 * ==========================================================================*/
#include <stdio.h>
#include <stdlib.h>
#include <math.h>
#include <string.h>
#include <time.h>
#define G 9.81
#define HDRY 1e-6               /* below this depth a cell carries no momentum */
typedef enum { HCN, HLA, LI } Scheme;   /* HLL+Chen-Noelle (primary), HLL+Audusse, local-inertial */
static const char *NAME[3] = { "HLL+ChenNoelle", "HLL+Audusse", "LocalInertial" };

typedef struct {
  int nx, ny; double dx;
  double *z, *h, *n, *hu, *hv;          /* cell: bed, depth, Manning n, unit discharges   */
  double *qx, *qy, *nqx, *nqy, *r;      /* local-inertial face fluxes + limiter           */
  double *fxh, *fxt, *fxmL, *fxmR;      /* x-faces: mass, transverse mom., normal mom. as */
  double *fyh, *fyt, *fymL, *fymR;      /*          seen by the left / right cell         */
  int bcW, bcE;                         /* 0 wall, 1 open (transmissive, outward bed slope sb), 2 inflow qin (west only) */
  double sbW, sbE, qin;
  double cfl, dtcap;                    /* HLL: CFL (0.25 in 2-D); dt never exceeds dtcap */
  double alpha, theta, hmin;            /* local-inertial parameters                      */
  double qoutE, clip;                   /* east outflow (m3/s); volume created by clipping */
} Grid;
#define C(g,i,j) ((i) + (j) * (g)->nx)

static Grid *grid_new(int nx, int ny, double dx) {
  Grid *g = calloc(1, sizeof(Grid)); int N = nx * ny, FX = (nx + 1) * ny, FY = nx * (ny + 1);
  g->nx = nx; g->ny = ny; g->dx = dx;
  g->z = calloc(N, 8); g->h = calloc(N, 8); g->n = calloc(N, 8); g->hu = calloc(N, 8); g->hv = calloc(N, 8); g->r = calloc(N, 8);
  g->qx = calloc(FX, 8); g->nqx = calloc(FX, 8); g->qy = calloc(FY, 8); g->nqy = calloc(FY, 8);
  g->fxh = calloc(FX, 8); g->fxt = calloc(FX, 8); g->fxmL = calloc(FX, 8); g->fxmR = calloc(FX, 8);
  g->fyh = calloc(FY, 8); g->fyt = calloc(FY, 8); g->fymL = calloc(FY, 8); g->fymR = calloc(FY, 8);
  g->cfl = 0.25; g->dtcap = dx / 4.0; g->alpha = 0.5; g->theta = 0.8; g->hmin = 1e-3;
  for (int k = 0; k < N; k++) g->n[k] = 0.03;
  return g;
}
static void grid_free(Grid *g) {
  free(g->z); free(g->h); free(g->n); free(g->hu); free(g->hv); free(g->r); free(g->qx); free(g->nqx); free(g->qy); free(g->nqy);
  free(g->fxh); free(g->fxt); free(g->fxmL); free(g->fxmR); free(g->fyh); free(g->fyt); free(g->fymL); free(g->fymR); free(g);
}
static double volume(const Grid *g) { double s = 0; for (int k = 0; k < g->nx * g->ny; k++) s += g->h[k]; return s * g->dx * g->dx; }
static double hmax(const Grid *g) { double m = 0; for (int k = 0; k < g->nx * g->ny; k++) if (g->h[k] > m) m = g->h[k]; return m; }

/* ---------------- HLL flux for the x-split Riemann problem ---------------- */
static inline void hll(double hL, double uL, double vL, double hR, double uR, double vR, double *Fh, double *Fm, double *Ft) {
  if (hL <= HDRY && hR <= HDRY) { *Fh = *Fm = *Ft = 0; return; }
  double cL = sqrt(G * hL), cR = sqrt(G * hR), sL, sR;
  if (hL <= HDRY)      { sL = uR - 2 * cR; sR = uR + cR; }            /* dry-bed wave speeds */
  else if (hR <= HDRY) { sL = uL - cL;     sR = uL + 2 * cL; }
  else                 { sL = fmin(uL - cL, uR - cR); sR = fmax(uL + cL, uR + cR); }
  double FhL = hL * uL, FmL = hL * uL * uL + 0.5 * G * hL * hL, FtL = hL * uL * vL;
  double FhR = hR * uR, FmR = hR * uR * uR + 0.5 * G * hR * hR, FtR = hR * uR * vR;
  if (sL >= 0)      { *Fh = FhL; *Fm = FmL; *Ft = FtL; }
  else if (sR <= 0) { *Fh = FhR; *Fm = FmR; *Ft = FtR; }
  else { double id = 1.0 / (sR - sL);
    *Fh = (sR * FhL - sL * FhR + sL * sR * (hR - hL)) * id;
    *Fm = (sR * FmL - sL * FmR + sL * sR * (hR * uR - hL * uL)) * id;
    *Ft = (sR * FtL - sL * FtR + sL * sR * (hR * vR - hL * vL)) * id; }
}
/* One face: reconstruct, solve, and return the momentum flux as felt by each side (bed-slope source folded in). */
static inline void face_flux(Scheme s, double zL, double hL, double uL, double vL, double zR, double hR, double uR, double vR,
                             double *Fh, double *Ft, double *FmL, double *FmR) {
  double Fm;
  if (s == HLA) {                         /* Audusse et al. 2004 */
    double zf = fmax(zL, zR), hLs = fmax(0, hL + zL - zf), hRs = fmax(0, hR + zR - zf);
    hll(hLs, uL, vL, hRs, uR, vR, Fh, &Fm, Ft);
    *FmL = Fm + 0.5 * G * (hL * hL - hLs * hLs);
    *FmR = Fm + 0.5 * G * (hR * hR - hRs * hRs);
  } else {                                /* Chen & Noelle 2017: keeps the bed-slope pull when the bed step exceeds the depth */
    double wL = zL + hL, wR = zR + hR;
    double zf = fmin(fmax(zL, zR), fmin(wL, wR));
    double hLs = fmax(0, fmin(wL - zf, hL)), hRs = fmax(0, fmin(wR - zf, hR));
    hll(hLs, uL, vL, hRs, uR, vR, Fh, &Fm, Ft);
    *FmL = Fm - 0.5 * G * (hLs + hL) * (zL - zf);
    *FmR = Fm + 0.5 * G * (hR + hRs) * (zf - zR);
  }
}
static void step_hll(Grid *g, Scheme s, double dt, double rain) {
  int nx = g->nx, ny = g->ny; double dx = g->dx;
  if (rain > 0) for (int k = 0; k < nx * ny; k++) g->h[k] += rain * dt;
  for (int j = 0; j < ny; j++) for (int i = 0; i <= nx; i++) {            /* x-faces */
    int f = i + j * (nx + 1), hasL = i > 0, hasR = i < nx;
    double zL = 0, hL = 0, uL = 0, vL = 0, zR = 0, hR = 0, uR = 0, vR = 0;
    if (hasL) { int c = C(g, i - 1, j); zL = g->z[c]; hL = g->h[c]; if (hL > HDRY) { uL = g->hu[c] / hL; vL = g->hv[c] / hL; } }
    if (hasR) { int c = C(g, i, j);     zR = g->z[c]; hR = g->h[c]; if (hR > HDRY) { uR = g->hu[c] / hR; vR = g->hv[c] / hR; } }
    if (!hasL) { zL = zR; hL = hR; uL = -uR; vL = vR; if (g->bcW == 1) { zL = zR - g->sbW * dx; uL = uR; } }   /* wall = mirror */
    if (!hasR) { zR = zL; hR = hL; uR = -uL; vR = vL; if (g->bcE == 1) { zR = zL - g->sbE * dx; uR = uL; } }
    face_flux(s, zL, hL, uL, vL, zR, hR, uR, vR, &g->fxh[f], &g->fxt[f], &g->fxmL[f], &g->fxmR[f]);
    if (!hasL && g->bcW == 2) { g->fxh[f] = g->qin; g->fxt[f] = 0; g->fxmR[f] = (hR > HDRY ? g->qin * g->qin / hR : 0) + 0.5 * G * hR * hR; }
  }
  for (int j = 0; j <= ny; j++) for (int i = 0; i < nx; i++) {            /* y-faces (walls at south/north) */
    int f = i + j * nx, hasL = j > 0, hasR = j < ny;
    double zL = 0, hL = 0, uL = 0, vL = 0, zR = 0, hR = 0, uR = 0, vR = 0;
    if (hasL) { int c = C(g, i, j - 1); zL = g->z[c]; hL = g->h[c]; if (hL > HDRY) { uL = g->hv[c] / hL; vL = g->hu[c] / hL; } }
    if (hasR) { int c = C(g, i, j);     zR = g->z[c]; hR = g->h[c]; if (hR > HDRY) { uR = g->hv[c] / hR; vR = g->hu[c] / hR; } }
    if (!hasL) { zL = zR; hL = hR; uL = -uR; vL = vR; }
    if (!hasR) { zR = zL; hR = hL; uR = -uL; vR = vL; }
    face_flux(s, zL, hL, uL, vL, zR, hR, uR, vR, &g->fyh[f], &g->fyt[f], &g->fymL[f], &g->fymR[f]);
  }
  double qe = 0; for (int j = 0; j < ny; j++) qe += g->fxh[nx + j * (nx + 1)] * dx; g->qoutE = qe;
  double k = dt / dx;
  for (int j = 0; j < ny; j++) for (int i = 0; i < nx; i++) {
    int c = C(g, i, j), fw = i + j * (nx + 1), fe = fw + 1, fs = i + j * nx, fn = i + (j + 1) * nx;
    double h  = g->h[c]  - k * (g->fxh[fe]  - g->fxh[fw]  + g->fyh[fn]  - g->fyh[fs]);
    double hu = g->hu[c] - k * (g->fxmL[fe] - g->fxmR[fw] + g->fyt[fn]  - g->fyt[fs]);
    double hv = g->hv[c] - k * (g->fymL[fn] - g->fymR[fs] + g->fxt[fe]  - g->fxt[fw]);
    if (h < 0) { g->clip += -h * dx * dx; h = 0; }                          /* never triggered at CFL 0.25; counted to prove it */
    if (h > HDRY) { double sp = hypot(hu, hv) / h, d = 1.0 + dt * G * g->n[c] * g->n[c] * sp / pow(h, 4.0 / 3.0); hu /= d; hv /= d; }
    else { hu = 0; hv = 0; }
    g->h[c] = h; g->hu[c] = hu; g->hv[c] = hv;
  }
}
/* ---------------- local-inertial (de Almeida et al. 2012), comparison only ---------------- */
static inline double li_q(const Grid *g, double qo, double qm, double qp, double zl, double hl, double zr, double hr, double nm, double dt) {
  double el = zl + hl, er = zr + hr, hf = fmax(el, er) - fmax(zl, zr);
  if (hf <= g->hmin) return 0;
  double q = (g->theta * qo + (1 - g->theta) * 0.5 * (qm + qp) - G * hf * dt * (er - el) / g->dx) / (1.0 + G * dt * nm * nm * fabs(qo) / pow(hf, 7.0 / 3.0));
  double qmax = hf * sqrt(G * hf); if (q > qmax) q = qmax; else if (q < -qmax) q = -qmax;      /* Froude <= 1 limiter (required for stability) */
  if (q > 0 && hl <= 0) q = 0; if (q < 0 && hr <= 0) q = 0; return q;
}
static void step_li(Grid *g, double dt, double rain) {
  int nx = g->nx, ny = g->ny; double dx = g->dx, *a = g->nqx, *b = g->nqy;
  if (rain > 0) for (int k = 0; k < nx * ny; k++) g->h[k] += rain * dt;
  for (int j = 0; j < ny; j++) {
    for (int i = 1; i < nx; i++) { int f = i + j * (nx + 1), L = C(g, i - 1, j), R = C(g, i, j);
      a[f] = li_q(g, g->qx[f], g->qx[f - 1], g->qx[f + 1], g->z[L], g->h[L], g->z[R], g->h[R], 0.5 * (g->n[L] + g->n[R]), dt); }
    a[j * (nx + 1)] = (g->bcW == 2) ? g->qin : 0;
    { int f = nx + j * (nx + 1), L = C(g, nx - 1, j); double q = 0;
      if (g->bcE == 1) { q = li_q(g, g->qx[f], g->qx[f - 1], g->qx[f], g->z[L], g->h[L], g->z[L] - g->sbE * dx, g->h[L], g->n[L], dt); if (q < 0) q = 0; }
      a[f] = q; }
  }
  for (int i = 0; i < nx; i++) {
    for (int j = 1; j < ny; j++) { int f = i + j * nx, L = C(g, i, j - 1), R = C(g, i, j);
      b[f] = li_q(g, g->qy[f], g->qy[f - nx], g->qy[f + nx], g->z[L], g->h[L], g->z[R], g->h[R], 0.5 * (g->n[L] + g->n[R]), dt); }
    b[i] = 0; b[i + ny * nx] = 0;
  }
  for (int j = 0; j < ny; j++) for (int i = 0; i < nx; i++) {              /* donor-cell positivity limiter */
    int c = C(g, i, j); double out = (fmax(0, -a[i + j * (nx + 1)]) + fmax(0, a[i + 1 + j * (nx + 1)]) + fmax(0, -b[i + j * nx]) + fmax(0, b[i + (j + 1) * nx])) * dt / dx;
    g->r[c] = (out > g->h[c] && out > 0) ? g->h[c] / out : 1.0; }
  for (int j = 0; j < ny; j++) for (int i = 0; i <= nx; i++) { int f = i + j * (nx + 1); double q = a[f];
    if (q > 0) { if (i > 0) q *= g->r[C(g, i - 1, j)]; } else if (q < 0) { if (i < nx) q *= g->r[C(g, i, j)]; } a[f] = q; }
  for (int j = 0; j <= ny; j++) for (int i = 0; i < nx; i++) { int f = i + j * nx; double q = b[f];
    if (q > 0) { if (j > 0) q *= g->r[C(g, i, j - 1)]; } else if (q < 0) { if (j < ny) q *= g->r[C(g, i, j)]; } b[f] = q; }
  double qe = 0; for (int j = 0; j < ny; j++) qe += a[nx + j * (nx + 1)] * dx; g->qoutE = qe;
  for (int j = 0; j < ny; j++) for (int i = 0; i < nx; i++) { int c = C(g, i, j);
    g->h[c] += dt / dx * (a[i + j * (nx + 1)] - a[i + 1 + j * (nx + 1)] + b[i + j * nx] - b[i + (j + 1) * nx]);
    if (g->h[c] < 0) { g->clip += -g->h[c] * dx * dx; g->h[c] = 0; } }
  memcpy(g->qx, a, 8 * (nx + 1) * ny); memcpy(g->qy, b, 8 * nx * (ny + 1));
}
static double stable_dt(const Grid *g, Scheme s) {
  double dt;
  if (s == LI) { double hm = hmax(g); if (hm < 1e-6) hm = 1e-6; dt = g->alpha * g->dx / sqrt(G * hm); }   /* alpha<=0.5 in 2-D: 0.7 is unstable with theta<1 */
  else { double m = 1e-9; for (int k = 0; k < g->nx * g->ny; k++) { double h = g->h[k]; if (h > HDRY) { double sp = fmax(fabs(g->hu[k]), fabs(g->hv[k])) / h + sqrt(G * h); if (sp > m) m = sp; } } dt = g->cfl * g->dx / m; }
  return dt > g->dtcap ? g->dtcap : dt;
}
static double advance(Grid *g, Scheme s, double rain, double dtmax) {
  double dt = stable_dt(g, s); if (dt > dtmax) dt = dtmax;
  if (s == LI) step_li(g, dt, rain); else step_hll(g, s, dt, rain);
  return dt;
}

/* =============================== BENCHMARKS ================================ */
static int fails = 0;
static void gate(const char *what, int ok) { printf("        GATE %-58s %s\n", what, ok ? "PASS" : "FAIL"); if (!ok) fails++; }
static void urban_bed(Grid *g, int blocks) {       /* bowl + tilt + ripples + raised 6 m "building" blocks */
  int nx = g->nx, ny = g->ny; srand(7);
  for (int j = 0; j < ny; j++) for (int i = 0; i < nx; i++) { double x = (i - nx / 2.0) / nx, y = (j - ny / 2.0) / ny;
    g->z[C(g, i, j)] = 20 * (x * x + y * y) + 0.02 * i + 0.3 * sin(i * 0.7) * cos(j * 0.5); g->n[C(g, i, j)] = 0.02; }
  for (int b = 0; b < blocks; b++) { int bi = 4 + rand() % (nx - 12), bj = 4 + rand() % (ny - 12), w = 2 + rand() % 4, d = 2 + rand() % 4;
    for (int j = bj; j < bj + d; j++) for (int i = bi; i < bi + w; i++) g->z[C(g, i, j)] += 6.0; }
}

/* A1 — lake at rest over a rough bed with dry islands and a 6 m block (well-balancedness) */
static void A1(Scheme s) {
  int nx = 64, ny = 64; Grid *g = grid_new(nx, ny, 4.0); double eta = 2.0;
  for (int j = 0; j < ny; j++) for (int i = 0; i < nx; i++) { double x = i / (double)nx, y = j / (double)ny;
    double z = 1.5 * sin(6 * x) * cos(5 * y) + 0.8 * ((i * 7 + j * 13) % 5) / 5.0; if (i > 20 && i < 26 && j > 30 && j < 40) z = 6.0;
    g->z[C(g, i, j)] = z; g->h[C(g, i, j)] = fmax(0, eta - z); }
  for (int k = 0; k < 5000; k++) advance(g, s, 0, 1e9);
  double mq = 0, me = 0;
  for (int k = 0; k < nx * ny; k++) { if (g->h[k] > 1e-9) me = fmax(me, fabs(g->z[k] + g->h[k] - eta)); mq = fmax(mq, fmax(fabs(g->hu[k]), fabs(g->hv[k]))); }
  if (s == LI) { for (int k = 0; k < (nx + 1) * ny; k++) mq = fmax(mq, fabs(g->qx[k])); for (int k = 0; k < nx * (ny + 1); k++) mq = fmax(mq, fabs(g->qy[k])); }
  printf("  A1 lake-at-rest        %-14s max|q|=%.1e m2/s  max|d_eta|=%.1e m\n", NAME[s], mq, me);
  if (s == HCN) gate("A1: max|q| < 1e-10 and max|d_eta| < 1e-10 after 5000 steps", mq < 1e-10 && me < 1e-10);
  grid_free(g);
}
/* A2 — rain on 6 m blocks in a closed basin: positivity, stability, exact mass budget */
static void A2(Scheme s) {
  int nx = 96, ny = 96; Grid *g = grid_new(nx, ny, 4.0); urban_bed(g, 60);
  double rain = 100e-3 / 3600.0, t = 0, vin = 0; int steps = 0, bad = 0; clock_t c0 = clock();
  while (t < 1800) { double dt = advance(g, s, rain, 1800 - t + 1e-9); vin += rain * dt * nx * ny * 16.0; t += dt; steps++; }
  while (t < 7200) { t += advance(g, s, 0, 1e9); steps++; }
  double sec = (double)(clock() - c0) / CLOCKS_PER_SEC, err = fabs(volume(g) - vin) / vin;
  for (int k = 0; k < nx * ny; k++) if (!(g->h[k] >= 0)) bad++;
  printf("  A2 rain-on-blocks mass %-14s rel.mass.err=%.1e  clipped=%.1e m3  bad cells=%d  hmax=%.3f m  steps=%d  (%.0f ns/cell-step)\n", NAME[s], err, g->clip, bad, hmax(g), steps, 1e9 * sec / (steps * (double)nx * ny));
  if (s == HCN) gate("A2: rel. mass error < 1e-10, zero clipping, no negative/NaN", err < 1e-10 && g->clip == 0 && bad == 0);
  grid_free(g);
}
/* A3 — steady uniform flow must sit at Manning normal depth (mild AND supercritical street-like slope) */
static void A3(Scheme s, double S, double q0, double n, double dx, double tol) {
  int nx = 200; Grid *g = grid_new(nx, 1, dx);
  for (int i = 0; i < nx; i++) { g->z[i] = S * dx * (nx - 1 - i); g->n[i] = n; }
  g->bcW = 2; g->qin = q0; g->bcE = 1; g->sbE = S;
  double t = 0, T = fmax(3600.0, 20 * nx * dx); while (t < T) t += advance(g, s, 0, 1e9);
  double hn = pow(n * q0 / sqrt(S), 0.6), e = 0; for (int i = 60; i < 140; i++) e = fmax(e, fabs(g->h[i] - hn) / hn);
  printf("  A3 uniform S=%.3f Fr=%.2f %-14s normal depth=%.4f m  simulated=%.4f m  max rel.err=%.2f%%\n", S, (q0 / hn) / sqrt(G * hn), NAME[s], hn, g->h[100], 100 * e);
  if (s == HCN) { char b[96]; snprintf(b, 96, "A3: S=%.3f normal-depth error < %.0f%%", S, 100 * tol); gate(b, e < tol); }
  grid_free(g);
}
/* A4 — constant rain on a plane: rising hydrograph vs kinematic-wave analytical solution */
static double A4(Scheme s, double S, double dx, double *eqerr) {
  double L = 100, n = 0.02, ir = 100e-3 / 3600.0; int nx = (int)round(L / dx); Grid *g = grid_new(nx, 1, dx);
  for (int i = 0; i < nx; i++) { g->z[i] = S * dx * (nx - 1 - i + 0.5); g->n[i] = n; }
  g->bcE = 1; g->sbE = S;
  double a = sqrt(S) / n, m = 5.0 / 3.0, tc = pow(L * pow(ir, 1 - m) / a, 1.0 / m), T = 2.5 * tc, t = 0, qeq = ir * L, ds = tc / 100.0, next = 0;
  double obs[400], sim[400]; int ns = 0;
  while (t < T) { t += advance(g, s, ir, fmin(ds, T - t + 1e-12)); if (t >= next && ns < 400) { obs[ns] = t < tc ? a * pow(ir * t, m) : qeq; sim[ns] = g->qoutE / dx; ns++; next += ds; } }
  double mean = 0, sse = 0, sst = 0, qe = 0; int c = 0;
  for (int k = 0; k < ns; k++) mean += obs[k]; mean /= ns;
  for (int k = 0; k < ns; k++) { sse += (sim[k] - obs[k]) * (sim[k] - obs[k]); sst += (obs[k] - mean) * (obs[k] - mean); }
  for (int k = (int)(0.8 * ns); k < ns; k++) { qe += sim[k]; c++; } qe /= c; *eqerr = (qe - qeq) / qeq;
  grid_free(g); return 1 - sse / sst;
}
/* A5 — 1-D dam break at t=30 s vs Stoker (wet bed) / Ritter (dry bed) */
static double stoker_hm(double hL, double hR) { double cL = sqrt(G * hL), lo = hR, hi = hL;
  for (int it = 0; it < 200; it++) { double hm = 0.5 * (lo + hi), um = 2 * (cL - sqrt(G * hm)), us = (hm - hR) * sqrt(0.5 * G * (hm + hR) / (hm * hR)); if (um > us) lo = hm; else hi = hm; }
  return 0.5 * (lo + hi); }
static void A5(Scheme s, int dry) {
  double dx = 2.5, hL = 2.0, hR = dry ? 0.0 : 0.5, x0 = 500.0, T = 30.0, t = 0; int nx = 400; Grid *g = grid_new(nx, 1, dx);
  for (int i = 0; i < nx; i++) { g->n[i] = 0.0; g->h[i] = (i + 0.5) * dx < x0 ? hL : hR; }
  g->bcW = 1; g->bcE = 1; while (t < T) t += advance(g, s, 0, T - t + 1e-12);
  double cL = sqrt(G * hL), l1 = 0, hm = 0, um = 0, sh = 0; if (!dry) { hm = stoker_hm(hL, hR); um = 2 * (cL - sqrt(G * hm)); sh = hm * um / (hm - hR); }
  for (int i = 0; i < nx; i++) { double x = (i + 0.5) * dx - x0, ha;
    if (dry) { if (x <= -cL * T) ha = hL; else if (x >= 2 * cL * T) ha = 0; else { double c = (2 * cL - x / T) / 3.0; ha = c * c / G; } }
    else { double xa = -cL * T, xb = (um - sqrt(G * hm)) * T, xs = sh * T; if (x <= xa) ha = hL; else if (x <= xb) { double c = (2 * cL - x / T) / 3.0; ha = c * c / G; } else if (x <= xs) ha = hm; else ha = hR; }
    l1 += fabs(g->h[i] - ha); }
  double e = l1 / nx / hL;
  printf("  A5 dam-break %-9s %-14s L1 error = %.2f%% of hL\n", dry ? "dry/Ritter" : "wet/Stoker", NAME[s], 100 * e);
  if (s == HCN) gate(dry ? "A5: dry-bed dam break L1 < 1% of hL" : "A5: wet-bed dam break L1 < 1% of hL", e < 0.01);
  grid_free(g);
}
/* A6 — x/y symmetry: solving the transposed problem must give the transposed answer */
static void A6(void) {
  int n = 48; Grid *a = grid_new(n, n, 4.0), *b = grid_new(n, n, 4.0); urban_bed(a, 15);
  for (int j = 0; j < n; j++) for (int i = 0; i < n; i++) { b->z[C(b, i, j)] = a->z[C(a, j, i)]; b->n[C(b, i, j)] = a->n[C(a, j, i)]; }
  double rain = 100e-3 / 3600.0, t = 0, d = 0;
  while (t < 1200) { double dt = fmin(stable_dt(a, HCN), stable_dt(b, HCN)); step_hll(a, HCN, dt, rain); step_hll(b, HCN, dt, rain); t += dt; }
  for (int j = 0; j < n; j++) for (int i = 0; i < n; i++) d = fmax(d, fabs(b->h[C(b, i, j)] - a->h[C(a, j, i)]));
  printf("  A6 x/y symmetry        %-14s max |h(x,y) - h_transposed(y,x)| = %.1e m\n", NAME[HCN], d);
  gate("A6: transposed problem matches to 1e-10 m", d < 1e-10);
  grid_free(a); grid_free(b);
}
/* P1 — raindrop tagging: Monte-Carlo particles vs solver volume, by 32 m zone */
typedef struct { int c, origin; float w; } Particle;
static unsigned long long rng_state = 88172645463325252ULL;
static inline double rng(void) { rng_state ^= rng_state << 13; rng_state ^= rng_state >> 7; rng_state ^= rng_state << 17; return (rng_state >> 11) * (1.0 / 9007199254740992.0); }
static void P1(int nbatch) {
  int nx = 96, ny = 96, N = nx * ny, zone = 8; double dx = 4.0; Grid *g = grid_new(nx, ny, dx); urban_bed(g, 60);
  double rain = 100e-3 / 3600.0, Train = 1800, Tend = 3600, t = 0, bint = Train / nbatch; int nextb = 0; long np = 0;
  Particle *ps = malloc(sizeof(Particle) * (size_t)N * nbatch); double *hpre = malloc(8 * N);
  while (t < Tend) {
    double r = t < Train ? rain : 0, dt = stable_dt(g, HCN);
    if (t < Train && dt > Train - t) dt = Train - t + 1e-12; if (dt > Tend - t) dt = Tend - t + 1e-12;
    while (nextb < nbatch && t >= (nextb + 0.5) * bint) {           /* release at interval mid-points; weight = rain of that interval */
      for (int c = 0; c < N; c++) { ps[np].c = c; ps[np].origin = c; ps[np].w = (float)(rain * bint * dx * dx); np++; } nextb++; }
    for (int c = 0; c < N; c++) hpre[c] = g->h[c] + r * dt;         /* depth the fluxes are drawn from */
    step_hll(g, HCN, dt, r);
    for (long p = 0; p < np; p++) { int c = ps[p].c; double h = hpre[c]; if (h <= 1e-12) continue;
      int i = c % nx, j = c / nx; double k = dt / dx / h, u = rng();
      double pw = fmax(0, -g->fxh[i + j * (nx + 1)]) * k, pe = fmax(0, g->fxh[i + 1 + j * (nx + 1)]) * k, pso = fmax(0, -g->fyh[i + j * nx]) * k, pn = fmax(0, g->fyh[i + (j + 1) * nx]) * k;
      if (u < pw) { if (i > 0) ps[p].c = c - 1; } else if (u < pw + pe) { if (i < nx - 1) ps[p].c = c + 1; }
      else if (u < pw + pe + pso) { if (j > 0) ps[p].c = c - nx; } else if (u < pw + pe + pso + pn) { if (j < ny - 1) ps[p].c = c + nx; } }
    t += dt;
  }
  int zx = nx / zone, nz = zx * (ny / zone); double *ve = calloc(nz, 8), *vp = calloc(nz, 8), se = 0, sp = 0;
  for (int c = 0; c < N; c++) ve[(c % nx) / zone + ((c / nx) / zone) * zx] += g->h[c] * dx * dx;
  for (long p = 0; p < np; p++) { int c = ps[p].c; vp[(c % nx) / zone + ((c / nx) / zone) * zx] += ps[p].w; }
  for (int k = 0; k < nz; k++) { se += ve[k]; sp += vp[k]; }
  double me = se / nz, mp = sp / nz, sxy = 0, sxx = 0, syy = 0;
  for (int k = 0; k < nz; k++) { sxy += (ve[k] - me) * (vp[k] - mp); sxx += (ve[k] - me) * (ve[k] - me); syy += (vp[k] - mp) * (vp[k] - mp); }
  double *tmp = malloc(8 * nz); memcpy(tmp, ve, 8 * nz);
  for (int a = 0; a < nz; a++) for (int b = a + 1; b < nz; b++) if (tmp[b] > tmp[a]) { double q = tmp[a]; tmp[a] = tmp[b]; tmp[b] = q; }
  double thr = tmp[nz / 10], pe2 = 0, pp2 = 0; for (int k = 0; k < nz; k++) if (ve[k] >= thr) { pe2 += ve[k]; pp2 += vp[k]; }
  double r2 = sxy * sxy / (sxx * syy), tot = (sp - se) / se, pond = (pp2 - pe2) / pe2;
  printf("  P1 raindrop tagging    %ld particles (%d batches): total %+.3f%%  zone R2=%.5f  ponded zones (top 10%%) %+.2f%%\n", np, nbatch, 100 * tot, r2, 100 * pond);
  if (nbatch >= 20) gate("P1: total within 0.5%, zone R2 >= 0.995, ponded zones within 2%", fabs(tot) < 0.005 && r2 >= 0.995 && fabs(pond) < 0.02);
  free(tmp); free(ve); free(vp); free(ps); free(hpre); grid_free(g);
}

int main(void) {
  Scheme all[3] = { HCN, HLA, LI };
  printf("Rainprint reference benchmarks — gates apply to the primary scheme (%s)\n\n", NAME[HCN]);
  for (int k = 0; k < 3; k++) A1(all[k]);
  for (int k = 0; k < 3; k++) A2(all[k]);
  for (int k = 0; k < 3; k++) A3(all[k], 0.001, 1.0, 0.030, 10, 0.01);     /* mild river-like flow            */
  for (int k = 0; k < 3; k++) A3(all[k], 0.050, 0.3, 0.016, 4, 0.15);      /* supercritical street flow, 4 m  */
  printf("  A4 kinematic plane (L=100 m, n=0.02, i=100 mm/h): Nash-Sutcliffe efficiency of the outflow hydrograph\n");
  printf("        slope   dx   %-16s%-16s%-16s\n", NAME[HCN], NAME[HLA], NAME[LI]);
  double S[4] = { 0.005, 0.02, 0.05, 0.10 }, D[3] = { 1, 2, 4 }, nse[4][3], eq[4][3];
  for (int a = 0; a < 4; a++) for (int b = 0; b < 3; b++) { double e1, e2, e3, n1 = A4(HCN, S[a], D[b], &e1), n2 = A4(HLA, S[a], D[b], &e2), n3 = A4(LI, S[a], D[b], &e3);
    nse[a][b] = n1; eq[a][b] = e1; printf("        %.3f  %2.0f m  %-16.4f%-16.4f%-16.4f\n", S[a], D[b], n1, n2, n3); }
  gate("A4: S=0.020, dx=1,2,4 m: NSE >= 0.97", nse[1][0] >= 0.97 && nse[1][1] >= 0.97 && nse[1][2] >= 0.97);
  gate("A4: S=0.005, dx=1,2,4 m: NSE >= 0.90", nse[0][0] >= 0.90 && nse[0][1] >= 0.90 && nse[0][2] >= 0.90);
  gate("A4: S=0.050, dx=1 m:     NSE >= 0.95", nse[2][0] >= 0.95);
  { int ok = 1; for (int a = 0; a < 3; a++) for (int b = 0; b < 3; b++) if (fabs(eq[a][b]) > 0.005) ok = 0; gate("A4: equilibrium discharge within 0.5% (S <= 0.05)", ok); }
  for (int k = 0; k < 3; k++) { A5(all[k], 0); A5(all[k], 1); }
  A6();
  P1(20); P1(6);
  printf("\n%s\n", fails ? "RESULT: SOME GATES FAILED" : "RESULT: ALL GATES PASSED");
  return fails ? 1 : 0;
}
