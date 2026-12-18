/* Optional x86-64 Float64 inner loop for batch reference runs.
 * The TypeScript driver supplies the same CFL, mesh, forcing, observation
 * and drainage schedule. No approximation to the governing equations.
 * Based on the project reference/rainprint_ref.c and src/model/flow.ts.
 * Build with clang or zig cc using scripts/build-native.ts.
 */
#include <immintrin.h>
#include <stdint.h>
#include <math.h>
#include <string.h>

#ifdef _WIN32
#define API __declspec(dllexport)
#else
#define API __attribute__((visibility("default")))
#endif
#define MAX_WIDTH 1024
#define G 9.81
#define DRY 1e-6
typedef __m256d V;
#define zero _mm256_setzero_pd()
#define one _mm256_set1_pd(1.0)
#define splat _mm256_set1_pd
#define load _mm256_loadu_pd
#define store _mm256_storeu_pd
#define minv _mm256_min_pd
#define maxv _mm256_max_pd
#define root _mm256_sqrt_pd
#define le(a,b) _mm256_cmp_pd((a),(b),_CMP_LE_OQ)
#define pick(mask,yes,no) _mm256_blendv_pd((no),(yes),(mask))

/* The 32 m planning screen is 110 cells wide. Its last vector has only
 * two real lanes. Mask memory operations, timestep, clip and boundary sums
 * in this separately compiled variant. No extra column of model terrain. */
#ifdef SHORT_ROW
#define LANES(i,n) _mm256_castsi256_pd(_mm256_cmpgt_epi64(_mm256_set1_epi64x(n), _mm256_set_epi64x((i)+3,(i)+2,(i)+1,i)))
#define active_lanes(v,i,n) _mm256_and_pd((v),LANES(i,n))
#define get_lanes(p,i,n) _mm256_maskload_pd((p),_mm256_castpd_si256(LANES(i,n)))
#define put_lanes(p,x,i,n) _mm256_maskstore_pd((p),_mm256_castpd_si256(LANES(i,n)),(x))
#else
#define active_lanes(v,i,n) (v)
#define get_lanes(p,i,n) load(p)
#define put_lanes(p,x,i,n) store(p,x)
#endif

static inline double total(V v) {return (v[0]+v[1])+(v[2]+v[3]);}
static inline double maximum(V v) {
  return fmax(fmax(v[0],v[1]),fmax(v[2],v[3]));
}
static inline V magnitude(V v){return _mm256_andnot_pd(splat(-0.0),v);}

/* All inputs are positive depths. An exponent-based starting estimate
 * followed by three cubic Halley iterations converges to double precision. */
static inline V cube_root(V x) {
  __m128 as_float = _mm256_cvtpd_ps(x);
  __m128 bits = _mm_cvtepi32_ps(_mm_castps_si128(as_float));
  __m128 initial = _mm_add_ps(_mm_mul_ps(bits,_mm_set1_ps(1.0f/3.0f)),_mm_set1_ps(709921088.0f));
  V y = _mm256_cvtps_pd(_mm_castsi128_ps(_mm_cvtps_epi32(initial)));
  for(int k=0;k<3;k++){
    V cube=y*y*y;
    y*= (cube+x+x)/(cube+cube+x);
  }
  return y;
}

API void sources(int count,double dt,double rain,double *h,double *hu,double *hv,double *water,
                 const double *cap,const double *rate,const double *release,const double *drains,
                 double *ledger,double *into_soil,double *into_sewer) {
  V a=zero,b=zero,c=zero;
  V time=splat(dt),add=splat(dt*rain);
  for(int k=0;k<count;k+=4) {
    V out=minv(load(water+k),load(release+k)*time);
    V held=load(water+k)-out;
    V prev=load(h+k)+add;
    V take=minv(prev,minv(maxv(zero,load(cap+k)-held),load(rate+k)*time));
    V capture=minv(prev-take,load(drains+k)*time);
    V left=prev-take-capture;
    V ratio=pick(le(prev,zero),one,left/maxv(prev,splat(1e-100)));
    store(h+k,left);
    store(hu+k,load(hu+k)*ratio);
    store(hv+k,load(hv+k)*ratio);
    store(water+k,held+take);
    if(into_soil){store(into_soil+k,take);store(into_sewer+k,capture);}
    a+=take;b+=out;c+=capture;
  }
  ledger[0]=total(a);ledger[1]=total(b);ledger[2]=total(c);
}

typedef struct {V mass,transverse,L,R;} Flux;
typedef struct {double h[MAX_WIDTH+8],u[MAX_WIDTH+8],v[MAX_WIDTH+8],z[MAX_WIDTH+8];} Row;
typedef struct {double mass[MAX_WIDTH+8],transverse[MAX_WIDTH+8],L[MAX_WIDTH+8],R[MAX_WIDTH+8];} Faces;

static inline void row(Row *r,int width,const double *h,const double *hu,const double *hv,
                       const double *z,double edge) {
  for(int i=0;i<width;i+=4){
    V depth=get_lanes(h+i,i,width);
    V inv=pick(le(depth,splat(DRY)),zero,one/maxv(depth,splat(DRY)));
    store(r->h+i+1,depth);store(r->u+i+1,get_lanes(hu+i,i,width)*inv);store(r->v+i+1,get_lanes(hv+i,i,width)*inv);
    store(r->z+i+1,get_lanes(z+i,i,width));
  }
  r->h[0]=r->h[1]; r->u[0]=r->u[1]; r->v[0]=r->v[1];r->z[0]=r->z[1]-edge;
  for(int i=width+1;i<=width+4;i++){
    r->h[i]=r->h[width];r->u[i]=r->u[width];r->v[i]=r->v[width];r->z[i]=r->z[width]-edge;
  }
}

static inline Flux face(V zL,V hL,V uL,V vL,V zR,V hR,V uR,V vR){
  if(_mm256_movemask_pd(le(maxv(hL,hR),splat(DRY)))==15)return (Flux){zero,zero,zero,zero};
  V dz=zR-zL;
  V dL=pick(le(zero,dz),minv(dz,hL),minv(zero,dz+hR));
  V dR=pick(le(zero,dz),minv(hL-dz,zero),minv(-dz,hR));
  V l=maxv(zero,minv(hL-dL,hL)),r=maxv(zero,minv(hR-dR,hR));
  V cl=root(splat(G)*l),cr=root(splat(G)*r);
  V ldry=le(l,splat(DRY)),rdry=le(r,splat(DRY));
  V sl=pick(ldry,uR-cr-cr,pick(rdry,uL-cl,minv(uL-cl,uR-cr)));
  V sr=pick(ldry,uR+cr,pick(rdry,uL+cl+cl,maxv(uL+cl,uR+cr)));
  V ql=l*uL,qr=r*uR;
  V ml=ql*uL+splat(G/2)*l*l,mr=qr*uR+splat(G/2)*r*r;
  V both=_mm256_and_pd(ldry,rdry);
  V inv=one/maxv(sr-sl,splat(1e-100));
  V product=sl*sr;
  #define HLL(fl,fr,delta) pick(both,zero,pick(le(zero,sl),(fl),pick(le(sr,zero),(fr),(sr*(fl)-sl*(fr)+product*(delta))*inv)))
  V mass=HLL(ql,qr,r-l);
  V mom=HLL(ml,mr,qr-ql);
  V tangent=HLL(ql*vL,qr*vR,r*vR-l*vL);
  #undef HLL
  return (Flux){mass,tangent,mom+splat(G/2)*(l+hL)*dL,mom+splat(G/2)*(hR+r)*dR};
}

static inline Flux yface(const Row *a,const Row *b,int i,double dzA,double dzB){
  return face(load(a->z+i)-splat(dzA),load(a->h+i),load(a->v+i),load(a->u+i),
              load(b->z+i)-splat(dzB),load(b->h+i),load(b->v+i),load(b->u+i));
}
static inline void put(Faces *dst,int i,Flux f){
  store(dst->mass+i,f.mass);store(dst->transverse+i,f.transverse);
  store(dst->L+i,f.L);store(dst->R+i,f.R);
}

/* A sliding two-row stencil computes each face once. Only tag runs export
 * the two full flux planes. Other batches keep the working set in cache. */
API int sweep(int nx,int ny,double dx,double dt,double edge,
              const double *z,const double *rough,double *h,double *hu,double *hv,double *peak,
              double *result,double *fx,double *fy) {
  if(nx<4||nx>MAX_WIDTH||ny<1)return 1;
  #ifndef SHORT_ROW
  if(nx%4)return 1;
  #endif
  Row rows[2];
  Faces x,y;
  #ifdef SHORT_ROW
  memset(&x,0,sizeof(x));  /* trailing lane in right-face loads */
  #endif
  row(&rows[0],nx,h,hu,hv,z,edge);
  double west=0,east=0;
  V speed=zero,clip=zero,out=zero;
  for(int i=0;i<nx;i+=4){
    Flux f=yface(&rows[0],&rows[0],i+1,edge,0);
    f.transverse=pick(le(f.mass,zero),f.transverse,zero);
    f.mass=minv(zero,f.mass);
    out-=active_lanes(f.mass,i,nx);put(&y,i,f);
  }
  if(fy)memcpy(fy,y.mass,nx*sizeof(double));
  for(int j=0;j<ny;j++){
    Row *a=&rows[j&1],*b=&rows[(j+1)&1];
    int offset=j*nx;
    if(j+1<ny)row(b,nx,h+offset+nx,hu+offset+nx,hv+offset+nx,z+offset+nx,edge);
    else b=a;
    for(int i=0;i<=nx;i+=4){
      Flux f=face(load(a->z+i),load(a->h+i),load(a->u+i),load(a->v+i),
                  load(a->z+i+1),load(a->h+i+1),load(a->u+i+1),load(a->v+i+1));
      put(&x,i,f);
    }
    if(x.mass[0]>0)x.mass[0]=x.transverse[0]=0;
    if(x.mass[nx]<0)x.mass[nx]=x.transverse[nx]=0;
    west-=x.mass[0];east+=x.mass[nx];
    if(fx)memcpy(fx+j*(nx+1),x.mass,(nx+1)*sizeof(double));
    for(int i=0;i<nx;i+=4){
      int c=offset+i;
      Flux f=yface(a,b,i+1,0,j==ny-1?edge:0.);
      if(j==ny-1){
        f.transverse=pick(le(zero,f.mass),f.transverse,zero);
        f.mass=maxv(f.mass,zero);
        out+=active_lanes(f.mass,i,nx);
      }
      V k=splat(dt/dx);
      V raw=load(a->h+i+1)-k*(load(x.mass+i+1)-load(x.mass+i)+f.mass-load(y.mass+i));
      raw=active_lanes(raw,i,nx);
      V depth=maxv(zero,raw);
      clip+=depth-raw;
      if(_mm256_movemask_pd(_mm256_cmp_pd(raw,raw,_CMP_UNORD_Q)))return 2;
      put_lanes(h+c,depth,i,nx);
      put_lanes(peak+c,maxv(depth,get_lanes(peak+c,i,nx)),i,nx);
      V dry=le(depth,splat(DRY));
      if(_mm256_movemask_pd(dry)==15){
        put_lanes(hu+c,zero,i,nx);put_lanes(hv+c,zero,i,nx);
      }else{
        V px=get_lanes(hu+c,i,nx)-k*(load(x.L+i+1)-load(x.R+i)+f.transverse-load(y.transverse+i));
        V py=get_lanes(hv+c,i,nx)-k*(f.L-load(y.R+i)+load(x.transverse+i+1)-load(x.transverse+i));
        V wet=maxv(depth,splat(DRY)),n=get_lanes(rough+c,i,nx);
        V div=one+splat(dt*G)*n*n*root(px*px+py*py)/(wet*wet*cube_root(wet));
        V u=pick(dry,zero,px/div),v=pick(dry,zero,py/div);
        V signal=maxv(magnitude(u),magnitude(v))/wet+root(splat(G)*wet);
        speed=maxv(speed,pick(dry,zero,signal));
        put_lanes(hu+c,u,i,nx);put_lanes(hv+c,v,i,nx);
      }
      put(&y,i,f);
    }
    if(fy)memcpy(fy+offset+nx,y.mass,nx*sizeof(double));
  }
  result[0]=maximum(speed);result[1]=(total(out)+west+east)*dx*dt;
  result[2]=east*dx;result[3]=total(clip)*dx*dx;
  return 0;
}
