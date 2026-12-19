import { G, DRY } from '../model/flow.ts'
import { weir, orifice } from '../model/drainage.ts'

export const triangle = `#version 300 es
void main(){
    vec2 uv=vec2((gl_VertexID<<1)&2, gl_VertexID&2);
    gl_Position=vec4(uv*2.0-1.0,0.0,1.0);
}`

// An adaptive pass shares its step between inlet competition and both
// sides of every face. A prescribed comparison uses the CPU time history.
const stepLength = `
#ifdef DEVICE_TIME
uniform sampler2D stepInfo;
float dt;
#define READ_STEP dt=texelFetch(stepInfo,ivec2(0),0).r;
#else
uniform float dt;
#define READ_STEP
#endif
`

const sink = `
uniform float clog;
float capture(float h,float count){
    float rating=sqrt(h)*min(${weir}*h,${orifice})*(1.-clog);
    return min(h,rating*count*dt/(dx*dx));
}
`

// One fragment per pool. Its linked list contains only cells with inlets.
// The second pass applies the same fraction to every active inlet in the pool.
export const demandShader = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
uniform sampler2D state,material,rates,ranges,addresses;
uniform float dx,rain;
${stepLength}
out vec4 factor;
${sink}
void main(){
    READ_STEP
    vec3 info=texelFetch(ranges,ivec2(gl_FragCoord.xy),0).xyz;
    float demand=0.;
    int width=textureSize(addresses,0).x;
    for(int j=0;j<int(info.y);j++){
        int index=int(info.x)+j;
        ivec2 p=ivec2(texelFetch(addresses,ivec2(index%width,index/width),0).xy);
        vec4 a=texelFetch(state,p,0),b=texelFetch(material,p,0),r=texelFetch(rates,p,0);
        float wet=a.x+dt*rain;
        float held=max(0.0,a.w-r.y*dt);
        float take=min(wet,min(max(0.0,b.z-held),r.x*dt));
        demand+=capture(max(0.,wet-take),r.z);
    }
    float limit=info.z*dt;
    factor=vec4(demand>limit?limit/demand:1.,demand,limit,1.);
}`

// Depth rather than stage is carried in the R channel. All samples are exact
// texel addresses. Opposing faces use the same left/right ordering.
export const stepShader = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
uniform sampler2D state;
uniform sampler2D history;
uniform sampler2D material; // bed, Manning n, bucket capacity, capacity loss
uniform sampler2D rates; // intake, percolation
uniform float dx, rain, slope;
${stepLength}
#ifdef INLETS
uniform sampler2D factors;
${sink}
#endif
layout(location=0) out vec4 nextState;
layout(location=1) out vec4 diagnostic;
const float G=${G};
const float DRY=${DRY};

struct Cell { float z; float h; vec2 v; vec2 q; float bucket; float rough; };
Cell source(ivec2 p){
    vec4 a=texelFetch(state,p,0);
    vec4 b=texelFetch(material,p,0);
    vec4 r=texelFetch(rates,p,0);
    float wet=a.x+dt*rain;
    float held=max(0.0,a.w-r.y*dt);
    float take=min(wet,min(max(0.0,b.z-held),r.x*dt));
    float h=max(0.0,wet-take-b.w*dt);
#ifdef INLETS
    if(r.z>0.)h=max(0.,h-capture(h,r.z)*texelFetch(factors,ivec2(int(r.w),0),0).r);
#endif
    vec2 q=wet>0.0?a.yz*(h/wet):vec2(0.0);
    return Cell(b.x,h,h>DRY?q/h:vec2(0.0),q,held+take,b.y);
}
Cell neighbor(ivec2 p,Cell c,bool edge){
    if(!edge)return source(p);
    c.z-=dx*slope;
    return c;
}
// (mass, transverse momentum, normal momentum felt on left, normal on right)
vec4 face(Cell a,Cell b,bool vertical){
    if(a.h<=DRY && b.h<=DRY)return vec4(0.0);
    vec2 vl=vertical?a.v.yx:a.v,vr=vertical?b.v.yx:b.v;
    float dz=b.z-a.z;
    float dl=dz>=0.0?min(dz,a.h):min(0.0,dz+b.h);
    float dr=dz>=0.0?min(a.h-dz,0.0):min(-dz,b.h);
    float l=clamp(a.h-dl,0.0,a.h),r=clamp(b.h-dr,0.0,b.h);
    vec3 f=vec3(0.0);
    if(l>DRY||r>DRY){
        float cl=sqrt(G*l),cr=sqrt(G*r);
        float sl=min(vl.x-cl,vr.x-cr),sr=max(vl.x+cl,vr.x+cr);
        if(l<=DRY){sl=vr.x-2.0*cr;sr=vr.x+cr;}
        else if(r<=DRY){sl=vl.x-cl;sr=vl.x+2.0*cl;}
        vec3 ul=vec3(l,l*vl),ur=vec3(r,r*vr);
        vec3 fl=vl.x*ul+vec3(0.0,0.5*G*l*l,0.0);
        vec3 fr=vr.x*ur+vec3(0.0,0.5*G*r*r,0.0);
        if(sl>=0.0)f=fl;
        else if(sr<=0.0)f=fr;
        else f=(sr*fl-sl*fr+(sl*sr)*(ur-ul))/(sr-sl);
    }
    return vec4(f.x,f.z,f.y+0.5*G*(l+a.h)*dl,f.y+0.5*G*(r+b.h)*dr);
}
void main(){
    READ_STEP
    ivec2 p=ivec2(gl_FragCoord.xy), size=textureSize(state,0);
    Cell c=source(p);
    vec4 w=face(neighbor(p-ivec2(1,0),c,p.x==0),c,false);
    vec4 e=face(c,neighbor(p+ivec2(1,0),c,p.x==size.x-1),false);
    vec4 n=face(neighbor(p-ivec2(0,1),c,p.y==0),c,true);
    vec4 s=face(c,neighbor(p+ivec2(0,1),c,p.y==size.y-1),true);
    if(p.x==0&&w.x>0.0)w.xy=vec2(0.0);
    if(p.y==0&&n.x>0.0)n.xy=vec2(0.0);
    if(p.x==size.x-1&&e.x<0.0)e.xy=vec2(0.0);
    if(p.y==size.y-1&&s.x<0.0)s.xy=vec2(0.0);
    float k=dt/dx;
    float rawDepth=c.h-k*(e.x-w.x+s.x-n.x);
    float h=max(0.0,rawDepth);
    vec2 q=c.q-k*vec2(e.z-w.w+s.y-n.y,s.z-n.w+e.y-w.y);
    if(h>DRY){
        q/=1.0+dt*G*c.rough*c.rough*length(q)/(h*h*pow(h,1.0/3.0));
    }else q=vec2(0.0);
    vec4 previous=texelFetch(history,p,0);
    nextState=vec4(h,q,c.bucket);
    diagnostic=vec4(max(h,previous.x),previous.y+max(0.0,-rawDepth),0.0,0.0);
}`

export const reduceShader = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
uniform sampler2D image;
uniform bool fromState;
#ifdef DEVICE_TIME
uniform sampler2D stepInfo;
uniform float interval;
uniform vec2 stepLimits;
#endif
out vec4 highest;
float characteristic(ivec2 p){
    vec4 a=texelFetch(image,p,0);
    if(!fromState)return a.y;
    return a.x>${DRY}?max(abs(a.y),abs(a.z))/a.x+sqrt(${G}*a.x):0.;
}
void main(){
    ivec2 begin=ivec2(gl_FragCoord.xy)*4;
    ivec2 limit=textureSize(image,0);
    float speed=0.0;
    for(int j=0;j<4;j++)for(int i=0;i<4;i++){
        ivec2 p=begin+ivec2(i,j);
        if(all(lessThan(p,limit)))speed=max(speed,characteristic(p));
    }
    highest=vec4(0.0,speed,0.0,0.0);
#ifdef DEVICE_TIME
    // Only the last reduction, from at most 4 by 4 cells to one texel,
    // advances the simulation clock. Store seconds left in this minute.
    if(all(lessThanEqual(limit,ivec2(4)))){
        vec4 prev=texelFetch(stepInfo,ivec2(0),0);
        float remaining=interval>0.0?interval:prev.z;
        float bound=min(stepLimits.x,stepLimits.y/max(speed,1e-9));
        float take=min(remaining,bound);
        float left=remaining-take;
        float worst=max(interval>0.0?0.:prev.w,max(take/stepLimits.x,take*speed/stepLimits.y));
        highest=vec4(take,speed,left,worst);
    }
#endif
}`
