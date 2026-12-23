# The drawings in app/src/data/assets/assets-redrawn.js (new.json) and the pen lines in growRedrawn.mjs (pen.json).
import math, json
from shapely.geometry import Polygon, Point
from shapely.ops import unary_union
I='var(--ink)'; A='var(--accent)'
f=lambda v:('%.1f'%v).rstrip('0').rstrip('.') if '.' in '%.1f'%v else '%.1f'%v
def spline(p,n=12,closed=False,vals=None):
    q=[tuple(x) for x in p]; m=len(q); out=[]
    g=lambda i:(q[i%m] if closed else q[max(0,min(m-1,i))])
    for i in range(m if closed else m-1):
        a,b,c,d=g(i-1),g(i),g(i+1),g(i+2)
        for k in range(n):
            t=k/n; out.append(tuple(.5*(2*b[j]+(c[j]-a[j])*t+(2*a[j]-5*b[j]+4*c[j]-d[j])*t*t+(3*b[j]-a[j]-3*c[j]+d[j])*t**3) for j in range(len(b))))
    if not closed: out.append(q[-1])
    return out
def path(p,closed=True):
    """smooth cubic through the points"""
    m=len(p); g=lambda i:(p[i%m] if closed else p[max(0,min(m-1,i))])
    s=f'M{f(p[0][0])} {f(p[0][1])}'
    for i in range(m if closed else m-1):
        a,b,c,d=g(i-1),g(i),g(i+1),g(i+2)
        s+=f' C{f(b[0]+(c[0]-a[0])/6)} {f(b[1]+(c[1]-a[1])/6)} {f(c[0]-(d[0]-b[0])/6)} {f(c[1]-(d[1]-b[1])/6)} {f(c[0])} {f(c[1])}'
    return s+(' Z' if closed else '')
def fill(d,c=I,rule=''): return f'<path d="{d}" fill="{c}"{rule}/>'
def line(d,w=3,c=I): return f'<path d="{d}" fill="none" stroke="{c}" stroke-width="{f(w)}" stroke-linecap="round" stroke-linejoin="round"/>'
def dot(x,y,r,c=A): return f'<circle cx="{f(x)}" cy="{f(y)}" r="{f(r)}" fill="{c}"/>'
def ribbon(p,cap=True):
    """a tapered limb: points (x, y, width). Outline points, few and even"""
    s=spline(p,8); n=len(s); L=[];R=[]
    for i,(x,y,w) in enumerate(s):
        a=s[max(0,i-1)];b=s[min(n-1,i+1)]; dx,dy=b[0]-a[0],b[1]-a[1]; h=math.hypot(dx,dy) or 1
        L.append((x-dy/h*w/2,y+dx/h*w/2)); R.append((x+dy/h*w/2,y-dx/h*w/2))
    def end(i,sg):
        a=s[1] if i==0 else s[-2]; x,y,w=s[i]; h=math.hypot(x-a[0],y-a[1]) or 1
        return (x+(x-a[0])/h*w*.45,y+(y-a[1])/h*w*.45)
    k=6 if n>40 else 4 if n>16 else 3
    pick=lambda l:[l[i] for i in range(0,n,k)]+([l[-1]] if (n-1)%k else [])
    return pick(L)+[end(-1,1)]+pick(R)[::-1]+[end(0,-1)]
def limb(*p,c=I): return fill(path(ribbon(p)),c).replace('<path',f'<path data-c="{path([q[:2] for q in p],False)}"',1)
KEEP=[]; MID={}
def hole(x,y,rx,ry=None):
    ry=ry or rx; return path([(x,y-ry),(x-rx*.7071,y-ry*.7071),(x-rx,y),(x-rx*.7071,y+ry*.7071),(x,y+ry),(x+rx*.7071,y+ry*.7071),(x+rx,y),(x+rx*.7071,y-ry*.7071)][::2])
def petal(cx,cy,deg,r0,r1,w,fat=.6,tip=.0):
    """a petal pointing deg (0 = up) from r0 to r1, widest at `fat` of its length: two smooth curves a side"""
    t=math.radians(deg); L=r1-r0; h=w/2
    T=lambda a,b:f'{f(cx+(r0+a*L)*math.sin(t)+b*math.cos(t))} {f(cy-(r0+a*L)*math.cos(t)+b*math.sin(t))}'
    e=(1-fat)*.55
    C=lambda p,q,r:f' C{T(*p)} {T(*q)} {T(*r)}'
    return f'M{T(0,0)}'+C((fat*.25,h*.45),(fat*.55,h),(fat,h))+C((fat+e,h),(1-tip*.4,h*(.55-.45*tip)),(1,0))+C((1-tip*.4,-h*(.55-.45*tip)),(fat+e,-h),(fat,-h))+C((fat*.55,-h),(fat*.25,-h*.45),(0,0))+' Z'
def ringpts(poly,step):
    e=poly.exterior; n=max(6,round(e.length/step)); return [e.interpolate(i/n,normalized=True).coords[0] for i in range(n)]
pol=lambda pts:Polygon(spline(pts,8,True)).buffer(0)
def lim(*p,plus=None):
    g=Polygon(spline(ribbon(p),4,True)).buffer(0)
    if plus is not None: g=g.union(plus)
    KEEP.append(g); MID[id(g)]=path([q[:2] for q in p],False); return g
D={}
# ── lines
def spiral(turns,r0,r1,a0=0,pw=1,cx=50,cy=50,n=18,s=1):
    m=round(turns*n); return [(cx+(r0+(r1-r0)*(i/m)**pw)*math.cos(s*(a0+2*math.pi*turns*i/m)),cy+(r0+(r1-r0)*(i/m)**pw)*math.sin(s*(a0+2*math.pi*turns*i/m))) for i in range(m+1)]
D['line_spiral_01']=line(path(spiral(4.25,1,40),False),3.4)
D['line_spiral_02']=line(path(spiral(2.25,1.5,41,0,1.7),False),4)
D['line_spiral_03']=line(path(spiral(1.75,3,40,0,1.1),False),3.6)+line(path(spiral(1.75,3,40,math.pi,1.1),False),3.6,A)
D['line_hatch_01']=''.join(line(f'M{x} 14 L{x} 86',2.6) for x in range(14,87,9))
def slant(w,c=I,flip=False):
    o=''
    for k in range(-54,55,18):
        a,b=max(14,14+k),min(86,86+k); p=(a,a-k,b,b-k)
        x0,y0,x1,y1=p
        if flip:x0,x1=100-x0,100-x1
        o+=line(f'M{x0} {y0} L{x1} {y1}',w,c)
    return o
D['line_hatch_02']=slant(2.6)
D['line_hatch_03']=slant(2.4)+slant(2.4,I,True)
D['line_curl_01']=line(path([(74,12),(56,16),(40,28),(32,46),(34,66),(48,80),(65,77),(73,63),(66,50),(53,51),(49,62)],False),4)
D['line_omega_01']=line(path([(14,84),(24,84.5),(34,82),(36,74),(27,60),(23,44),(30,27),(50,18),(70,27),(77,44),(73,60),(64,74),(66,82),(76,84.5),(86,84)],False),4)
tal=[(24,20,22,80),(38,19,38.5,81),(53,20,52,80),(67,19,68,81)]
D['line_tally_01']=''.join(line(f'M{a} {b} L{c} {d}',4) for a,b,c,d in tal)+line('M11 71 L82 29',4,A)
# ── cave marks
brush=lambda x0,y0,x1,y1,w=6.4,b=1.2:limb((x0,y0,w*.62),((x0+x1)/2+b,(y0+y1)/2,w),(x1,y1,w*.5))
D['mrk_tally_01']=brush(25,22,27,79)+brush(39,20,38,80,b=-1)+brush(53,22,54,79)+brush(67,20,66,81,b=-1)+brush(13,70,83,31,6.4,0)
D['mrk_tally_02']=brush(10,51,90,49,6,0)+''.join(brush(x,30+(i%2)*2,x+(1 if i%2 else -1),70-(i%3),6,.8*(-1)**i) for i,x in enumerate((20,32,44,56,68,80)))
def bison():
    body=pol([(27,42),(32,31),(40,23),(50,21),(59,26),(69,32),(80,34),(87,39),(89,48),(86,57),(77,60),(66,61.5),(55,64),(45,67),(36,66),(29,60),(26,51)])
    head=pol([(31,35),(24,37),(18,43),(14,51),(10,59),(9,65),(12,69),(17,68.5),(21,65),(27,62),(33,55),(35,45)])
    beard=pol([(18,65),(20,73),(23,79),(27,72),(32,63),(26,59)])
    horn=lim((25,39,4.6),(19,37,3.4),(16,32,2.4),(17,27,1))
    L=lim
    nf=L((40,58,14),(40.5,68,8),(40,76,5),(39.5,85,4.6),plus=L((40,86,5),(36.5,87.5,3.4))); ff=L((51,58,11),(52,69,6.4),(52,77,4.2),(52.5,85,4),plus=L((53,86,4.4),(49.5,87.5,3)))
    nh=L((80,50,19),(82.5,60,12),(82,68,6.4),(83.5,74,4.8),(83,85,4.6),plus=L((83.5,86,5),(80,87.5,3.4))); fh=L((73,54,13),(74,62,8.4),(73,69,5),(74,76,4),(73.5,85,4),plus=L((74,86,4.4),(70.5,87.5,3)))
    tail=L((87,39,3),(93,46,2.4),(94,55,2),(93,62,4),(92,66,1))
    return body,head,beard,horn,nf,ff,nh,fh,tail
B=bison(); 
def P(g,st=6):
    o=fill(path(ringpts(g,st))); m=MID.get(id(g)); return o.replace('<path',f'<path data-c="{m}"',1) if m else o
D['mrk_beast_01']=P(B[5],4)+P(B[7],4)+P(B[8],4)+P(B[0],8)+P(B[4],4)+P(B[6],4)+P(B[2],5)+P(B[1],6)+P(B[3],3)+dot(19,51,1.5)
def hand(k=1):
    palm=pol([(35,52),(45,49),(56,49),(66,53),(68,64),(65,76),(63,88),(62,95),(41,95),(40,87),(36,78),(32,66)])
    F=[lim((63,58,9),(69,43,8.6),(74,30,7.2),(77,23,5.4)),lim((56,54,10),(60,36,9.4),(62.5,22,8),(63.5,14,6)),lim((48,54,10),(47.5,34,9.8),(47,18,8.2),(47,9,6)),lim((40,56,10),(36,38,9.6),(33,24,8),(31.5,16,6)),lim((38,72,13),(27,64,11),(18,54,9),(12,45,6.4))]
    return palm,F
pm,F=hand()
D['mrk_hand_01']=''.join(P(x,6) for x in F)+P(pm,8)
u=unary_union([pm]+F).buffer(-1.2).buffer(1.2)
pp=u.exterior; n=round(pp.length/5); D['mrk_hand_02']=fill(path([pp.interpolate(i/n,normalized=True).coords[0] for i in range(n)]),'none').replace('fill="none"',f'fill="none" stroke="{I}" stroke-width="3.6" stroke-linejoin="round"')+dot(50,72,6)
mo=Point(50,50).buffer(38,32).difference(Point(64,44).buffer(31,32)); D['mrk_moon_01']=P(mo,5)
# ── plain shapes
star=lambda n,r0,r1,cx=50,cy=50:'M'+' L'.join(f'{f(cx+(r1 if i%2==0 else r0)*math.sin(math.pi*i/n))} {f(cy-(r1 if i%2==0 else r0)*math.cos(math.pi*i/n))}' for i in range(2*n))+' Z'
D['geo_star6_01']=fill(star(6,24,44)); D['geo_star5_01']=fill(star(5,19,44,50,53))
D['geo_halfcircle_01']=fill('M10 70 A40 40 0 0 1 90 70 Z'); D['geo_quartercircle_01']=fill('M18 82 L18 14 A68 68 0 0 1 86 82 Z')
D['geo_arc_01']=line('M23.5 69 A32 32 0 1 1 76.5 69',7)
D['geo_burst_02']=''.join(fill(petal(50,50,i*30,13,38 if i%3 else 48,6 if i%3 else 9,.3,.6)) for i in range(12))
# ── flowers and plants
c=lambda n,r0,r1,w,fat=.62,a=0,col=I,cx=50,cy=50,tip=0:''.join(fill(petal(cx,cy,a+i*360/n,r0,r1,w,fat,tip),col) for i in range(n))
D['flora_flower_01']=c(4,6,47,26,.66)+dot(50,50,9)
D['flora_flower_02']=c(6,7,46,20,.66)+dot(50,50,9)
D['flora_flower_03']=c(5,8,42,27,.72)+dot(50,50,10)+''.join(dot(50+5.5*math.sin(i*1.2566),50-5.5*math.cos(i*1.2566),1.5,I) for i in range(5))
D['flora_flower_04']=c(8,6,46,14,.45,tip=.8)+c(8,6,30,9,.5,22.5,A,tip=.8)+dot(50,50,6,I)
stem=lambda *p:limb(*p)
def leaf(x,y,deg,l,w,c=I): return fill(petal(x,y,deg,0,l,w,.45,.55),c)
D['flora_sprig_01']=stem((48,92,3.6),(50,70,3.2),(52,45,2.6),(50,18,1.6))+leaf(50,74,-58,24,11)+leaf(51,64,56,25,11)+leaf(52,52,-54,22,10)+leaf(52,41,54,20,9)+leaf(51.5,31,-48,16,8)+leaf(50,20,4,14,7)
D['flora_sprig_02']=stem((50,94,3.6),(50,60,3),(50,10,1.4))+''.join(limb((50,y,2.4),(50+s*l*.55,y-l*.14,2.2),(50+s*l,y-l*.5,1)) for y,l in((78,34),(63,31),(49,26),(36,20),(24,13)) for s in(-1,1))
D['flora_bud_01']=stem((52,94,4),(48,78,3.4),(50,58,3))+leaf(49,78,58,24,10)+leaf(48.5,84,-60,20,9)+fill(petal(50,62,0,0,54,34,.42,.7))+fill(petal(50,62,0,5,40,13,.42,1),A)
D['flora_seed_01']=''.join(line(f'M{f(50+7*math.sin(t))} {f(50-7*math.cos(t))} L{f(50+r*math.sin(t))} {f(50-r*math.cos(t))}',1.8)+dot(50+(r+2)*math.sin(t),50-(r+2)*math.cos(t),2.6 if i%2==0 else 2,I if i%2 else A) for i in range(16) for t in[i*math.pi/8] for r in[40 if i%2==0 else 30])+dot(50,50,6,I)
vine=[(9,84,3.8),(24,72,3.6),(33,54,3.4),(44,36,3.2),(58,34,3),(66,48,2.8),(74,62,2.4),(86,58,1.9),(88,46,1.5),(80,42,1.1)]
D['flora_vine_01']=limb(*vine)+leaf(24,72,-38,20,10)+leaf(33,54,118,20,10)+leaf(44,37,-28,20,10)+leaf(64,44,62,18,9)+leaf(72,61,190,18,9)+dot(80,43,3)
D['flora_branch_01']=limb((14,90,4.6),(34,68,4),(55,46,3.2),(86,12,1.6))+limb((34,68,2.8),(33,54,2.2),(24,44,1.2))+limb((48,53,2.6),(62,54,2.2),(74,60,1.2))+limb((58,42,2.4),(57,28,2),(50,17,1.1))+limb((70,29,2),(80,31,1.7),(90,36,1))+''.join(dot(x,y,3) for x,y in((23,42),(76,61),(49,15),(91,37),(87,11)))
D['flora_clover_01']=stem((56,94,3.8),(51,76,3.4),(50,52,3))+''.join(fill(path([(50+x*math.cos(t)-y*math.sin(t),48+x*math.sin(t)+y*math.cos(t)) for x,y in[(0,0),(-11,-9),(-16,-20),(-11,-30),(-3,-29),(0,-25),(3,-29),(11,-30),(16,-20),(11,-9)]])) for t in(0,2.0944,-2.0944))+dot(50,48,3.6)
D['flora_starflower_01']=c(5,5,47,27,.45,tip=.6)+dot(50,50,10)+dot(50,50,4,I)
D['flora_palm_01']=stem((50,95,4),(50,60,3.4),(50,12,1.6))+''.join(fill(petal(50,y,s*d,0,l,w,.45,.8)) for y,d,l,w in((78,76,42,12),(64,66,42,12),(50,56,38,11),(37,44,31,10),(25,30,22,8)) for s in(-1,1))+leaf(50,16,0,14,7)
D['flora_seedhead_01']=stem((53,95,3.8),(49,80,3.4),(50,60,3))+dot(50,38,24,I)+''.join(dot(50+r*math.cos(i*2.39996),38+r*math.sin(i*2.39996),2.3) for i in range(17) for r in[4.6*math.sqrt(i)])
# ── sea creatures: solid bodies, soft inner layers, tips that trail
def tent(x,y,l,w,s,ph=0): return limb((x,y,w),(x+s*4,y+l*.33,w*.8),(x-s*4,y+l*.66,w*.55),(x+s*3,y+l,w*.22))
D['hae_medusa_01']=''.join(tent(x,42,l,w,s) for x,l,w,s in((22,30,2.4,1),(32,42,2.8,-1),(68,42,2.8,1),(78,30,2.4,-1)))+''.join(tent(x,40,l,6.4,s) for x,l,s in((42,52,1),(50,56,-1),(58,50,1)))+fill(path([(12,44),(14,30),(26,15),(50,8),(74,15),(86,30),(88,44),(81,47),(75,43),(68,48),(60,44),(50,49),(40,44),(32,48),(25,43),(19,47)]))+fill(path([(24,34),(32,22),(50,16),(68,22),(76,34),(62,30),(50,32),(38,30)]),A)
D['hae_radiolarian_01']=c(12,34,48,5,.3)+fill(path([(50+36*math.cos(t),50+36*math.sin(t)) for t in[i*math.pi/8 for i in range(16)]])+' '+' '.join(path([(50+r*math.cos(t)+q*math.cos(k*math.pi/3),50+r*math.sin(t)+q*math.sin(k*math.pi/3)) for k in range(6)][::-1]) for r,q,m,o in((26,4.6,12,0),(14.5,3.4,8,.2)) for t in[o+j*2*math.pi/m for j in range(m)]),I,' fill-rule="evenodd"')+dot(50,50,6)
D['hae_radiolarian_02']=''.join(limb((50,50,3.4),(50+20*math.sin(t),50-20*math.cos(t),2.2),(50+36*math.sin(t),50-36*math.cos(t),2)) for t in[i*math.pi/3 for i in range(6)])+''.join(dot(50+38*math.sin(t),50-38*math.cos(t),7,I) for t in[i*math.pi/3 for i in range(6)])+''.join(dot(50+24*math.sin(t),50-24*math.cos(t),5,I) for t in[(i+.5)*math.pi/3 for i in range(6)])+dot(50,50,15,I)+dot(50,50,7)+''.join(dot(50+38*math.sin(t),50-38*math.cos(t),2.6) for t in[i*math.pi/3 for i in range(6)])
def lens(rx,ry,cx=50,cy=50): return [(cx-rx,cy),(cx-rx*.7,cy-ry*.7),(cx,cy-ry),(cx+rx*.7,cy-ry*.7),(cx+rx,cy),(cx+rx*.7,cy+ry*.7),(cx,cy+ry),(cx-rx*.7,cy+ry*.7)]
D['hae_diatom_01']=fill(path(lens(46,17))+' '+' '.join(path(list(reversed(lens(1.5,h,x,50+s*(h+2.6))))) for x,h in((22,2),(28,3.1),(34,4),(40,4.6),(60,4.6),(66,4),(72,3.1),(78,2)) for s in(-1,1)),I,' fill-rule="evenodd"')+limb((14,50,1),(50,50,2.4),(86,50,1),c=A)+dot(50,50,5)
tri=[(50,7),(57,20),(66,42),(80,62),(93,79),(84,85),(64,80),(50,79),(36,80),(16,85),(7,79),(20,62),(34,42),(43,20)]
D['hae_diatom_02']=fill(path(tri)+' '+' '.join(path([(50+(x-50)*1+3.2*math.cos(k*1.0472),y+3.2*math.sin(k*1.0472)) for k in range(6)][::-1]) for x,y in((50,32),(42,46),(58,46),(35,60),(65,60),(28,72),(72,72),(43,71),(57,71))),I,' fill-rule="evenodd"')+dot(50,58,5.4)
sh=[(50+r*math.cos(t),54+r*math.sin(t)) for i in range(41) for t in[i*2*math.pi*2.4/40+2.2] for r in[2.2*math.exp(.198*t)]]
def ammonite():
    o=[]; N=46; T=2.9*2*math.pi
    s=[(1.6*math.exp(.1755*T*i/N),T*i/N) for i in range(N+1)]
    k=43/s[-1][0]; pts=[]
    for r,t in s:
        w=r*k*.5; pts.append((48+(r*k-w*.5)*math.cos(t+.4),52+(r*k-w*.5)*math.sin(t+.4),w*.93))
    body=limb(*pts[8:])
    ribs=''.join(limb((48+r*k*.98*math.cos(t+.4),52+r*k*.98*math.sin(t+.4),max(.7,r*k*.05)),(48+r*k*.62*math.cos(t+.28),52+r*k*.62*math.sin(t+.28),max(.4,r*k*.02)),c=A) for r,t in s[18:-1:2])
    return body+ribs
D['hae_ammonite_01']=ammonite()
arm=lambda t,cx=50,cy=51:fill(path([(cx+a*math.sin(t+b),cy-a*math.cos(t+b)) for a,b in((9,-.62),(21,-.36),(33,-.2),(43,-.07),(47,.05),(43,.13),(34,.17),(22,.33),(9,.62))]))
D['hae_starfish_01']=''.join(arm(i*1.25664) for i in range(5))+dot(50,51,11,I)+''.join(dot(50+r*math.sin(t+.02),51-r*math.cos(t+.02),q) for t in[i*1.25664 for i in range(5)] for r,q in((13,2.4),(21,2),(28.5,1.6),(35,1.2)))+dot(50,51,3.6)
D['hae_sponge_01']=fill(path([(34,90),(26,72),(20,52),(20,32),(27,19),(38,16),(44,27),(50,20),(55,10),(68,9),(76,20),(78,40),(75,62),(68,80),(64,91),(50,94)])+' '+' '.join(path([(x+rx*math.cos(k*1.0472),y+ry*math.sin(k*1.0472)) for k in range(6)][::-1]) for x,y,rx,ry in((31,24,5,3),(64,17,6.4,3.2),(32,44,3.4,4),(45,42,3.8,4.6),(62,34,4.2,4.8),(68,50,3,3.8),(54,58,4,4.6),(38,62,3.4,4),(60,74,3.2,3.8),(46,78,3,3.6))),I,' fill-rule="evenodd"')+dot(45,42,1.8)+dot(62,34,1.9)+dot(54,58,1.9)
def bell(y,w,h): return fill(path([(50-w,y+h),(50-w*.86,y+h*.35),(50-w*.45,y),(50,y-h*.12),(50+w*.45,y),(50+w*.86,y+h*.35),(50+w,y+h),(50+w*.5,y+h*.78),(50,y+h),(50-w*.5,y+h*.78)]))
D['hae_siphonophore_01']=''.join(tent(50+x,60,l,2.6,s) for x,l,s in((-6,30,1),(-2,37,-1),(3,38,1),(7,30,-1)))+limb((50,8,3),(50,40,2.6),(50,66,1.6))+bell(18,19,15)+bell(33,16,13)+bell(46,12,11)+bell(57,8.5,9)+dot(50,10,5)
D['hae_pollen_01']=c(16,27,46,8,.28)+dot(50,50,31,I)+''.join(dot(50+r*math.cos(i*2.39996),50+r*math.sin(i*2.39996),2.5) for i in range(1,20) for r in[6*math.sqrt(i)] if r<27)
def cil():
    e=lambda t,k=1:(50+32*k*math.cos(t),50+19*k*math.sin(t)); o=''
    for i in range(22):
        t=i*2*math.pi/22; x,y=e(t,.94); nx,ny=math.cos(t)/32,math.sin(t)/19; h=math.hypot(nx,ny); nx/=h;ny/=h
        o+=limb((x,y,2.6),(x+nx*6-ny*1,y+ny*6+nx*1,1.8),(x+nx*12-ny*5,y+ny*12+nx*5,.7))
    return o
D['hae_ciliate_01']=cil()+fill(path([(18,52),(22,40),(36,31),(54,30),(72,34),(82,45),(81,57),(70,66),(52,69),(34,68),(22,62)]))+limb((28,46,2),(42,52,4),(56,48,2),c=A)+dot(66,52,5)
D['hae_flagella_01']=''.join(limb((40+d*.9,24+abs(d)*.25,3.6),(33+d*1.6,42,3.2),(56+d*1.7,60,2.6),(46+d*2.2,78,1.8),(58+d*2.6,94,.7)) for d in(-12,-4,4,12))+fill(path([(24,20),(30,10),(44,7),(58,10),(65,20),(60,30),(46,34),(31,30)]))+dot(42,19,4)
import re
def shorter(d):
    '''the same path in steps from the point before, tenths of a unit'''
    out='';cur=(0,0)
    for cmd,arg in re.findall(r'([MCLAZ])([^MCLAZ]*)',d):
        v=[float(x) for x in arg.replace(',',' ').split()]
        if cmd=='M': out+=f'M{f(v[0])} {f(v[1])}'; cur=(v[0],v[1])
        elif cmd=='Z': out+='z'
        elif cmd in 'CL':
            for i in range(0,len(v),6 if cmd=='C' else 2):
                w=v[i:i+(6 if cmd=='C' else 2)]; out+=cmd.lower()+' '.join(f(round(x-cur[j%2],1)+0) for j,x in enumerate(w)); cur=(w[-2],w[-1])
        else: return d
    n=lambda t:re.sub(r'(?<![\d.])0\.',lambda m:'.',t).replace('-0 ','0 ').replace(' -','-')
    return n(out)
short=lambda v:re.sub(r'd="([^"]*)"',lambda m:f'd="{shorter(m[1])}"',v)
pen=lambda v:re.sub(r'<path data-c="([^"]*)"[^>]*/>',lambda m:f'<path d="{m[1]}" fill="none" stroke="var(--ink)" stroke-width="4"/>',v)
ART={k:pen(v) for k,v in D.items() if 'data-c' in v}
D={k:re.sub(r' data-c="[^"]*"','',v) for k,v in D.items()}
D={k:short(v) for k,v in D.items()}; ART={k:short(v) for k,v in ART.items()}
json.dump(D,open('new.json','w'),indent=0); json.dump(ART,open('pen.json','w'),indent=0); print(len(D),max((len(v),k) for k,v in D.items()))
