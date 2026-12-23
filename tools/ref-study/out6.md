===== .jW("runes/" + ...): контекст после =====
  … +a+"/place",m),$async$d7B) case 7:l=e s=l!=null&&J.m(J.h(l,"success"),!0)?8:10 break case 8:s=11 return A.i(n.d3O(l,i),$async$d7B) case 11:q=!0 s=1 break s=9 break case 10:n.jG(l,"Failed to place rune") n.D() q=!1 s=1 break case 9:p=2 s=6 break case 4:p=3 h=o.pop() k=A.ah(h) n.jG(A.lY("place rune",k 

  … +a+"/unplace",m),$async$d8f) case 7:l=c s=l!=null&&J.m(J.h(l,"success"),!0)?8:10 break case 8:s=11 return A.i(n.d3O(l,i),$async$d8f) case 11:q=!0 s=1 break s=9 break case 10:n.jG(l,"Failed to unplace rune") n.D() q=!1 s=1 break case 9:p=2 s=6 break case 4:p=3 h=o.pop() k=A.ah(h) n.jG(A.lY("unplace r 

  … +a+"/drain",m),$async$dDY) case 7:l=d if(l!=null&&J.m(J.h(l,"success"),!0)){m=A.K(J.h(l,"rune_dust")) m=m==null?null:B.d.n(m) n.y=m==null?n.y:m n.vn(l) n.rR(l) n.XH(l) k=n.d3q(t.P.a(J.h(l,"rune"))) if(i&&b!==n.k2)n.dpN(l,k) else n.cYo(k) m=t.g.a(J.h(l,"stats_summary")) if(m==null)m=null else{m=J.bH( 

  … +a+"/remove-awakening",m),$async$dHt) case 7:l=d if(l!=null&&J.m(J.h(l,"success"),!0)){n.vn(l) n.rR(l) n.XH(l) k=n.d3q(t.P.a(J.h(l,"rune"))) if(i&&b!==n.k2)n.dpN(l,k) else n.cYo(k) n.dpR(l) n.cKr(l) n.D() m=A.K(J.h(l,"cores_refunded")) m=m==null?null:B.d.n(m) if(m==null)m=0 q=new A.a7v(m,null,k) s=1 

  … +a+"/awaken",m),$async$dCz) case 7:l=d if(l!=null&&J.m(J.h(l,"success"),!0)){n.vn(l) n.rR(l) n.XH(l) n.cKr(l) k=n.d3q(t.P.a(J.h(l,"rune"))) if(i&&b!==n.k2)n.dpN(l,k) else n.cYo(k) m=t.g.a(J.h(l,"stats_summary")) if(m==null)m=null else{m=J.bH(m,new A.e1B(),t.R_) m=A.P(m,m.$ti.i("ap.E"))}n.w=m==null?n 

  … +a+"/reroll-secondary",A.L(t.N,t.z)),$async$dHG) case 7:m=c if(m!=null&&J.m(J.h(m,"success"),!0)){n.rR(m) n.XH(m) l=n.d3q(t.P.a(J.h(m,"rune"))) n.cYo(l) j=t.g.a(J.h(m,"stats_summary")) if(j==null)j=null else{j=J.bH(j,new A.e1P(),t.R_) j=A.P(j,j.$ti.i("ap.E"))}n.w=j==null?n.w:j n.D() q=new A.a7j(null 

  … +a+"/toggle-lock",A.L(t.N,t.z)),$async$dnr) case 7:m=c if(m!=null&&J.h(m,"locked")!=null){l=J.h(m,"locked") i=n.a i=new A.fh(i,A.a_(i).i("fh<1,fb?>")) h=i.hz(i,new A.e1T(a),new A.e1U()) if(h==null){i=n.b i=new A.fh(i,A.a_(i).i("fh<1,fb?>")) h=i.hz(i,new A.e1V(a),new A.e1W())}k=h if(k!=null)n.cYo(k.h 

===== определение d7B (постановка) =====
  … d7B(a,b,c){return this.hQ5(a,b,c)}, hQ5(a,b,c){var s=0,r=A.v(t.y),q,p=2,o=[],n=this,m,l,k,j,i,h var $async$d7B=A.q(function(d,e){if(d===1){o.push(e) s=p}for(;;)switch(s){case 0:i=n.p1 p=4 m=A.L(t.N,t.z) J.b_(m,"x",b) J.b_(m,"y",c) J.b_(m,"swap",!0) if(i!=null)J.b_(m,"grid_slot",i) s=7 return A.i(n.jW("runes/"+a+"/place",m),$async$d7B) case 7:l=e s=l!=null&&J.m(J.h(l,"success"),!0)?8:10 break case 8:s=11 return A.i(n.d3O(l,i),$async$d7B) case 11:q=!0 s=1 break s=9 break case 10:n.jG(l,"Failed to place rune") n.D() q=!1 s=1 break case 9:p=2 s=6 break case 4:p=3 h=o.pop() k=A.ah(h) n.jG(A.lY("place rune",k),"Request failed") n.D() q=!1 s=1 break s=6 break case 3:s=2 break case 6:case 1:return A.t(q,r) case 2:return A.r(o.at(-1),r)}}) return A.u($async$d7B,r)}, d8f(a){return this.hUV(a)}, hUV(a){var s=0,r=A.v(t.y),q,p=2,o=[],n=this,m,l,k,j,i,h var $async$d8f=A.q(function(b,c){if(b===1){o.pus 

===== контекст после .gbSI() шире (с d7B) =====
  … ll,null,null,null,null),null,B.a_,null,null,null,null,null,null,null,null,null,null)) o.td()}return A.t(null,r)}}) return A.u($async$$0,r)}, $S:2} A.drD.prototype={ $0(){var s=0,r=A.v(t.x),q,p=this,o,n,m,l,k,j var $async$$0=A.q(function(a,b){if(a===1)return A.r(b,r) for(;;)switch(s){case 0:l=p.b k=p.c j=l?k.p2:k.f if(j==null){l=p.a.c l.toString l=A.d(l,B.b,t.t) l.toString q=l.gcte() s=1 break}o=p.d n=o.w m=j.eOE(n.d,n.e) if(m==null){l=p.a.c l.toString l=A.d(l,B.b,t.t) l.toString q=l.gab3() s=1 break}s=3 return A.i(k.d7B(o.a,m.a,m.b),$async$$0) case 3:if(!b){l=p.a if(k.dx==null){l=l.c l.toString l=A.d(l,B.b,t.t) l.toString l=l.gbSI()}else l=l.cMO(k) q=l s=1 break}if(!l){l=p.a.c l.toString A.p 

