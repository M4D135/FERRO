#pragma once
#include <algorithm>
#include <array>
#include <cmath>
#include <vector>

// Maillage décoratif extérieur FERRO. X droite, Y bas, Z avance ; cm.
// Aucun accès à Partie, à la caméra, au joueur ou aux collisions.
namespace navetter01 {
enum Matiere { Email, Metal, Sombre, Ambre, Pilote, Visiere, Verriere, Nombre };
struct Nuancier { std::array<float,4> couleur; float rugosite,metal,emission; };
inline constexpr std::array<Nuancier,Nombre> materiaux{{
    {{{.67f,.72f,.73f,1.f}},.35f,.48f,0.f}, // émail céramique, panneaux porteurs
    {{{.21f,.31f,.37f,1.f}},.29f,.83f,0.f}, // métal usiné
    {{{.026f,.042f,.057f,1.f}},.56f,.40f,0.f}, // prises d'air et siège
    {{{1.f,.37f,.066f,1.f}},.39f,.35f,.08f}, // marquages et feux ambrés
    {{{.13f,.209f,.244f,1.f}},.70f,.06f,0.f}, // toile du pilote
    {{{.31f,.085f,.039f,1.f}},.13f,.66f,0.f}, // visière métallique sombre
    {{{.32f,.71f,.81f,.23f}},.10f,.12f,0.f} // vitrage léger, dernier passage
}};
struct V {float x=0,y=0,z=0;};
inline V operator+(V a,V b){return {a.x+b.x,a.y+b.y,a.z+b.z};}
inline V operator-(V a,V b){return {a.x-b.x,a.y-b.y,a.z-b.z};}
inline V operator*(V a,float u){return {a.x*u,a.y*u,a.z*u};}
inline float dot(V a,V b){return a.x*b.x+a.y*b.y+a.z*b.z;}
inline V croix(V a,V b){return {a.y*b.z-a.z*b.y,a.z*b.x-a.x*b.z,a.x*b.y-a.y*b.x};}
inline V unitaire(V a){return a*(1.f/std::sqrt(std::max(dot(a,a),1.e-12f)));}
inline constexpr float pi=3.14159265358979323846f;
inline constexpr float largeur=139.f,hauteur=77.f,longueur=232.f;
inline constexpr unsigned budgetTriangles=4550;

template<class Sommet> using Groupes=std::array<std::vector<Sommet>,Nombre>;

template<class Sommet> Groupes<Sommet> maillage(){
    Groupes<Sommet> lots;
    auto sommet=[](V p,V n){return Sommet{{p.x,p.y,p.z,0},{n.x,n.y,n.z,0}};};
    auto tri=[&](Matiere m,V a,V b,V c,V dehors){
        auto n=croix(b-a,c-a);
        if(dot(n,n)<1.e-7f)return;
        if(dot(n,dehors)<0.f){std::swap(b,c);n=n*-1.f;}
        n=unitaire(n);
        lots[m].insert(lots[m].end(),{sommet(a,n),sommet(b,n),sommet(c,n)});
    };
    auto quad=[&](Matiere m,V a,V b,V c,V d,V dehors){
        tri(m,a,b,c,dehors);tri(m,a,c,d,dehors);
    };
    auto boite=[&](Matiere m,V c,V d){
        V p[8];for(int i=0;i<8;++i)
            p[i]=c+V{i&1?d.x:-d.x,i&2?d.y:-d.y,i&4?d.z:-d.z};
        quad(m,p[0],p[2],p[6],p[4],{-1,0,0});quad(m,p[1],p[3],p[7],p[5],{1,0,0});
        quad(m,p[0],p[1],p[5],p[4],{0,-1,0});quad(m,p[2],p[3],p[7],p[6],{0,1,0});
        quad(m,p[0],p[1],p[3],p[2],{0,0,-1});quad(m,p[4],p[5],p[7],p[6],{0,0,1});
    };
    auto ovale=[&](Matiere m,int faces,int rangs,V c,V d){
        auto q=[&](int i,int j){
            const float a=2.f*pi*i/faces,b=pi*j/rangs;
            return c+V{d.x*std::cos(a)*std::sin(b),-d.y*std::cos(b),d.z*std::sin(a)*std::sin(b)};
        };
        auto lisse=[&](V a,V b,V v){
            const auto brut=croix(b-a,v-a);
            if(dot(brut,brut)<1.e-7f)return;
            if(dot(brut,(a+b+v)*(1.f/3.f)-c)<0.f)std::swap(b,v);
            for(auto p:{a,b,v}){
                const V e=p-c;
                const auto n=unitaire({e.x/(d.x*d.x),e.y/(d.y*d.y),e.z/(d.z*d.z)});
                lots[m].push_back(sommet(p,n));
            }
        };
        for(int j=0;j<rangs;++j)for(int i=0;i<faces;++i){
            const auto a=q(i,j),b=q(i+1,j),g=q(i+1,j+1),f=q(i,j+1);
            lisse(a,b,g);lisse(a,g,f);
        }
    };
    // Anneaux facettés de la coque principale : arrière fin, épaulement
    // tronqué, large nervure d'habitacle, puis nez effilé non symétrique.
    struct Station {float z,x,haut,bas;};
    constexpr Station coque[]{{-109,24,-10,11},{-85,43,-17,16},{-45,49,-18,19},
        {0,43,-15,17},{35,38,-13,15},{72,29,-10,10},{103,17,-6,5},{118,8,-2,3}};
    auto sections=[](Station g){
        return std::array<V,14>{{{-g.x*.69f,g.haut,g.z},{g.x*.69f,g.haut,g.z},
            {g.x*.86f,g.haut*.88f,g.z},{g.x*.965f,g.haut*.69f,g.z},
            {g.x,g.haut*.40f,g.z},{g.x*.91f,g.bas*.48f,g.z},
            {g.x*.73f,g.bas*.81f,g.z},{g.x*.53f,g.bas,g.z},
            {-g.x*.53f,g.bas,g.z},{-g.x*.73f,g.bas*.81f,g.z},
            {-g.x*.91f,g.bas*.48f,g.z},{-g.x,g.haut*.40f,g.z},
            {-g.x*.965f,g.haut*.69f,g.z},{-g.x*.86f,g.haut*.88f,g.z}}};
    };
    for(unsigned j=0;j+1<std::size(coque);++j){
        const auto a=sections(coque[j]),b=sections(coque[j+1]);
        for(unsigned i=0;i<a.size();++i){
            const auto k=(i+1)%a.size();
            const auto m=i>=5&&i<=8?Sombre:(i==4||i==9?Metal:Email);
            quad(m,a[i],a[k],b[k],b[i],{a[i].x+a[k].x,a[i].y+a[k].y,0});
        }
    }
    for(const int j:{0,7}){
        const auto s=sections(coque[j]);
        for(unsigned i=1;i+1<s.size();++i)tri(j==0?Sombre:Metal,s[0],s[i],s[i+1],{0,0,j?1.f:-1.f});
    }
    for(const float s:{-1.f,1.f}){
        auto P=[&](float x,float y,float z){return V{s*x,y,z};};
        // Surfaces en flèche courtes, dimensionnées pour rester dans le
        // tunnel ; elles s'enracinent dans les flancs plutôt qu'en ailes longues.
        const std::array<V,6> aile{{P(35,-7,48),P(48,-6,24),P(67,-2,-24),
            P(66,-2,-57),P(47,-7,-83),P(37,-9,-78)}};
        for(unsigned i=1;i+1<aile.size();++i){
            tri(Email,aile[0],aile[i],aile[i+1],{0,-1,0});
            tri(Metal,aile[0]+V{0,6,0},aile[i]+V{0,6,0},aile[i+1]+V{0,6,0},{0,1,0});
        }
        for(unsigned i=0;i<aile.size();++i){
            const auto a=aile[i],b=aile[(i+1)%aile.size()];
            quad(Metal,a,b,b+V{0,6,0},a+V{0,6,0},{s,.2f,0});
        }
        // Grands panneaux supérieur et renfort longitudinal affleurant :
        // la surface est calculée depuis les mêmes stations que la coque.
        for(int j=1;j<7;++j){
            const auto a=coque[j],b=coque[j+1];
            auto panneau=[&](float t,float u,float levee){
                const float x=a.x+(b.x-a.x)*t;
                return P(x*u,a.haut+(b.haut-a.haut)*t-levee,a.z+(b.z-a.z)*t);
            };
            const float division=s>0?.543f:.598f;
            quad(Metal,panneau(.003f,division,.20f),panneau(.003f,division+.095f,.20f),
                panneau(.997f,division+.095f,.20f),panneau(.997f,division,.20f),{0,-1,0});
            if(j==1||j==4||j==5){
                const float fin=j==5?.64f:.81f;
                quad(s>0?Ambre:Email,panneau(.21f,division+.014f,.42f),panneau(.29f,division+.078f,.42f),
                    panneau(fin,division+.078f,.42f),panneau(fin-.08f,division+.014f,.42f),{0,-1,0});
            }
            if(j==2||j==4){
                // Joint transversal fin sur les baies techniques, en
                // restant hors de la zone transparente de l'habitacle.
                quad(Sombre,panneau(.062f,.43f,.16f),panneau(.062f,.74f,.16f),
                    panneau(.09f,.74f,.16f),panneau(.09f,.43f,.16f),{0,-1,0});
                for(const float u:{.47f,.69f}){
                    const auto ref=panneau(.156f,u,.11f);
                    boite(Metal,ref,{1.14f,.38f,1.14f});
                }
            }
        }
        // Deux échangeurs dans le pont arrière : le rebord et les
        // trois ailettes ont de vraies hauteurs, sans texture peinte.
        // On réutilise la pente de la station -85 → -45.
        const auto grille=[&](float x,float z,float relief){
            return P(x,-17.f-.025f*(z+85.f)-relief,z);
        };
        auto cadre=[&](float x,float X,float z,float Z,float h){
            return std::array<V,4>{grille(x,z,h),grille(X,z+1.4f,h),
                                   grille(X-.9f,Z,h),grille(x+.3f,Z-1.6f,h)};
        };
        const auto socle=cadre(11.9f,26.8f,-81.4f,-54.1f,.30f);
        const auto nez=cadre(13.0f,26.0f,-80.0f,-55.4f,2.38f);
        const auto levre=cadre(14.5f,24.5f,-78.3f,-57.1f,2.1f);
        quad(Sombre,socle[0],socle[1],socle[2],socle[3],{0,-1,0});
        for(int i=0;i<4;++i){
            const auto j=(i+1)%4;
            quad(Metal,socle[i],socle[j],nez[j],nez[i],{0,-1,0});
            quad(Email,nez[i],nez[j],levre[j],levre[i],{0,-1,0});
        }
        for(const float z:{-75.7f,-69.7f,-63.7f}){
            const auto A=grille(14.3f,z,.47f),B=grille(24.6f,z+1.f,.47f);
            const auto C=grille(14.3f,z+1.1f,1.98f),D=grille(24.6f,z+2.1f,1.98f);
            const auto E=grille(14.3f,z+2.6f,1.96f),F=grille(24.6f,z+3.6f,1.96f);
            const auto G=grille(14.3f,z+4.2f,.47f),H=grille(24.6f,z+5.2f,.47f);
            quad(Metal,A,B,D,C,{0,-1,-.8f});
            quad(Email,C,D,F,E,{0,-1,0});
            quad(Sombre,E,F,H,G,{0,-1,.7f});
        }
        const V l0=P(60,-3.3f,-20),l1=P(64,-3.1f,-34),l2=P(64,-3.1f,-49),l3=P(60,-3.3f,-42);
        quad(Ambre,l0,l1,l2,l3,{0,-1,0});
        // Larges entrées d'air latérales : chambre sombre encastrée, trois
        // raidisseurs, puis tuyères tubulaires à l'arrière.
        quad(Sombre,P(44,-10,22),P(55,-7,-12),P(51,1,-41),P(42,1,-13),{s,-.5f,0});
        for(int i=0;i<3;++i){
            const float z=-25.f+i*10.f,x=47.f+i*1.7f,y=-4.f-i*.72f;
            quad(Metal,P(x-4,y,z+1),P(x+3,y,z-4),P(x+3,y,z-6),P(x-4,y,z-1),{s,-.5f,0});
        }
        auto ring=[&](int k,float z,float r){const float a=2*pi*k/16;
            return P(30+r*std::cos(a),2+r*.91f*std::sin(a),z);};
        for(int i=0;i<16;++i){
            quad(Metal,ring(i,-78,9),ring(i+1,-78,9),ring(i+1,-103,15),ring(i,-103,15),
                 ring(i,-99,15)-P(30,2,-99));
            quad(Email,ring(i,-103,15),ring(i+1,-103,15),ring(i+1,-113,12),ring(i,-113,12),
                 ring(i,-110,15)-P(30,2,-110));
            quad(Sombre,ring(i,-113,12),ring(i+1,-113,12),ring(i+1,-102,8),ring(i,-102,8),{0,0,-1});
            quad(Ambre,ring(i,-102,7),ring(i+1,-102,7),ring(i+1,-102,5.9f),ring(i,-102,5.9f),{0,0,-1});
            tri(Sombre,P(30,2,-101),ring(i,-101,6),ring(i+1,-101,6),{0,0,-1});
        }
        // Dérive courte et creux entre la dérive et le bloc propulsif.
        tri(Metal,P(36,-13,-50),P(40,-29,-89),P(44,-11,-99),{s,0,0});
        tri(Email,P(36,-13,-50),P(38,-26,-89),P(39,-11,-99),{-s,0,0});
        // Rainure claire sur le bord du nez sans texte plaqué.
        quad(Metal,P(19,-8,75),P(23,-8,75),P(14,-5,98),P(10,-5,98),{0,-1,0});
    }
    // Siège à dossier incliné, accoudoirs et gants. Le cou et les bras
    // plongent sous la ceinture : le casque n'est pas une bille flottante.
    ovale(Sombre,14,9,{0,-16,-36},{15,18,14});
    ovale(Pilote,16,10,{0,-18,-15},{14,14,18});
    ovale(Email,24,16,{0,-33,-9},{9.5f,10.5f,11.8f});
    // L'écran du casque épouse une coque sphéroïdale, refermée sous
    // un joint sombre et de petits blocs de communication affleurants.
    ovale(Sombre,20,10,{0,-32,-.55f},{8.9f,5.6f,4.52f});
    ovale(Visiere,20,12,{0,-32,.48f},{8.55f,4.62f,4.22f});
    for(float s:{-1.f,1.f}){
        ovale(Metal,12,7,{s*9.15f,-32.3f,-8.7f},{1.31f,3.55f,4.1f});
        ovale(Ambre,9,5,{s*10.15f,-32.25f,-8.6f},{.48f,1.35f,1.5f});
    }
    for(float s:{-1.f,1.f}){
        ovale(Pilote,12,8,{s*14,-18,-8},{5,6.6f,10.5f});
        ovale(Pilote,12,8,{s*16,-16,3},{4,4.4f,11.1f});
        ovale(Sombre,12,7,{s*15,-14,12},{4.1f,3.8f,5});
        boite(Metal,{s*15,-13,15},{3.5f,3.5f,2.4f});
        boite(Ambre,{s*12,-18,-11},{1.0f,2.3f,5.f});
    }
    // Canopée en goutte, avec un joint solide périmétrique. Base ouverte :
    // on voit le pilote, sans double feuille de verre sous la carlingue.
    constexpr Station canopee[]{{-51,11,-23,-17},{-34,20,-42,-16},
        {-13,23,-54,-16},{5,20,-52,-15},{23,14,-38,-14},{42,9,-21,-13}};
    auto verre=[](Station g,int i){
        const float a=pi*i/12;
        return V{g.x*std::cos(a),g.bas+(g.haut-g.bas)*std::sin(a),g.z};
    };
    for(unsigned j=0;j+1<std::size(canopee);++j){
        const auto a=canopee[j],b=canopee[j+1];
        for(int i=0;i<12;++i){
            const auto q=verre(a,i),r=verre(a,i+1),u=verre(b,i+1),v=verre(b,i);
            const auto dehors=V{q.x+r.x,q.y+r.y+32.f,0};
            quad(Verriere,q,r,u,v,dehors);
            if(j==0||j==4){
                // Deux montants minces, éloignés de la zone de lecture du casque.
                const float f=j==0?.14f:.83f;
                const auto e=q+(v-q)*f,g=r+(u-r)*f;
                quad(Metal,e+V{0,-.55f,0},g+V{0,-.55f,0},
                    g+V{0,-.55f,2.1f},e+V{0,-.55f,2.1f},dehors);
            }
        }
        for(int k:{0,12}){
            const float s=k==0?1.f:-1.f;
            const auto q=verre(a,k),v=verre(b,k);
            const V haut{0,-1.05f,0},rebord{2.70f*s,.38f,0},assise{3.05f*s,2.1f,0};
            quad(Sombre,q+haut,v+haut,v+rebord,q+rebord,{0,-1,0});
            quad(Metal,q+rebord,v+rebord,v+assise,q+assise,{s,-.26f,0});
            if(j==1||j==3){
                const V c=(q+v)*.5f+V{3.1f*s,.95f,0};
                boite(Metal,c,{.83f,.55f,1.1f});
            }
        }
    }
    for(unsigned j:{0u,5u}){
        const auto a=canopee[j];
        const V milieu{0,a.bas,a.z};
        for(int i=0;i<12;++i)tri(Verriere,milieu,verre(a,i),verre(a,i+1),{0,0,j?1.f:-1.f});
    }
    return lots;
}
}
