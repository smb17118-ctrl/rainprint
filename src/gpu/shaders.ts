import { G, DRY } from '../model/flow.ts'

export const triangle = `#version 300 es
void main(){
    vec2 uv=vec2((gl_VertexID<<1)&2, gl_VertexID&2);
    gl_Position=vec4(uv*2.0-1.0,0.0,1.0);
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
uniform float dt, dx, rain, slope;
layout(location=0) out vec4 nextState;
layout(location=1) out vec4 diagnostic;
const float G=${G};
const float DRY=${DRY};

struct Cell { float z; float h; vec2 v; vec2 q; float bucket; float rough; };
Cell source(ivec2 p){
    vec4 a=texelFetch(state,p,0);
    vec4 b=texelFetch(material,p,0);
    vec2 r=texelFetch(rates,p,0).rg;
    float wet=a.x+dt*rain;
    float held=max(0.0,a.w-r.y*dt);
    float take=min(wet,min(max(0.0,b.z-held),r.x*dt));
    float h=max(0.0,wet-take-b.w*dt);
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
    float speed=0.0;
    if(h>DRY){
        q/=1.0+dt*G*c.rough*c.rough*length(q)/(h*h*pow(h,1.0/3.0));
        speed=max(abs(q.x),abs(q.y))/h+sqrt(G*h);
    }else q=vec2(0.0);
    vec4 previous=texelFetch(history,p,0);
    nextState=vec4(h,q,c.bucket);
    diagnostic=vec4(max(h,previous.x),speed,previous.z+max(0.0,-rawDepth),max(previous.w,length(q)));
}`

export const reduceShader = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
uniform sampler2D image;
out vec4 highest;
void main(){
    ivec2 begin=ivec2(gl_FragCoord.xy)*4;
    ivec2 limit=textureSize(image,0);
    float speed=0.0;
    for(int j=0;j<4;j++)for(int i=0;i<4;i++){
        ivec2 p=begin+ivec2(i,j);
        if(all(lessThan(p,limit)))speed=max(speed,texelFetch(image,p,0).g);
    }
    highest=vec4(0.0,speed,0.0,0.0);
}`
