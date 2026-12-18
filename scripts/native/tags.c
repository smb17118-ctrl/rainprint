/* Optional Float64 transport loop for the Rainprint tag observer.
 * c is the same row-major cell used by the flow. The horizontal face
 * plane has one additional column, the vertical plane one additional row.
 * Keep the draws and tests in the same order as Particles.move.
 */
#include <stdint.h>
#include <math.h>
#ifdef _WIN32
#define API __declspec(dllexport)
#else
#define API __attribute__((visibility("default")))
#endif
enum { WATER_STORED=-1, WATER_DRAINED=-2, WATER_EXITED=-3 };
API int move_tags(int nx,int size,int count,double scale,
                  uint32_t *random_state,int32_t *positions,uint32_t *active,
                  const double *h,const double *fx,const double *fy,
                  const double *soil,const double *sewer) {
  uint32_t s=*random_state;
  int kept=0;
  for (int j=0;j<count;j++) {
    uint32_t p=active[j];
    int32_t c=positions[p];
    if((unsigned)c>=(unsigned)size)return -1;
    double a=soil[c],b=sewer[c];
    s^=s<<13; s^=s>>17; s^=s<<5;
    double u=(double)s*(1.0/4294967296.0)*(h[c]+a+b);
    int32_t to=c;
    if(u<a)to=WATER_STORED;
    else if((u-=a)<b)to=WATER_DRAINED;
    else {
      u-=b;
      int y=c/nx, i=c+y;
      double w=fmax(0.0,-fx[i])*scale, e=fmax(0.0,fx[i+1])*scale;
      double n=fmax(0.0,-fy[c])*scale, t=fmax(0.0,fy[c+nx])*scale;
      if(u<w)to=c==y*nx?WATER_EXITED:c-1;
      else if((u-=w)<e)to=c+1==(y+1)*nx?WATER_EXITED:c+1;
      else if((u-=e)<n)to=c<nx?WATER_EXITED:c-nx;
      else if((u-=n)<t)to=c+nx>=size?WATER_EXITED:c+nx;
    }
    positions[p]=to;
    if(to>=0)active[kept++]=p;
  }
  *random_state=s;
  return kept;
}
