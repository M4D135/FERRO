#include "FerroNavetteR01.hpp"
#include <cassert>
#include <cstdio>
#include <cstdint>

int main(int argc,char** argv){
    using namespace ferro::assets::r01;
    const auto modele=creer();
    const auto source=navetter01::maillage<Sommet>();
    const auto vecteur=[](const auto& a){return navetter01::V{a[0],a[1],a[2]};};
    const auto totalAttendu=4540u;
    constexpr std::array<unsigned,7> tailles{940,730,1084,242,960,440,144};
    std::size_t total=0;
    FILE* exportMetres=argc==2?std::fopen(argv[1],"wb"):nullptr;
    assert(argc!=2||exportMetres);
    navetter01::V mini{9,9,9},maxi{-9,-9,-9};
    for(std::size_t i=0;i<modele.size();++i){
        const auto& g=modele[i]; const auto& original=source[i];
        const bool verre=i==6;
        assert(g.sommets.size()==3u*tailles[i]&&original.size()==g.sommets.size());
        assert(g.materiau.couleur==navetter01::materiaux[i].couleur&&g.testProfondeur);
        assert(g.materiau.rugosite==navetter01::materiaux[i].rugosite&&g.materiau.metal==navetter01::materiaux[i].metal&&
                g.materiau.emission==navetter01::materiaux[i].emission);
        assert(g.ecritProfondeur!=verre&&g.melangePremultiplie==verre&&g.faceAvantSeulement==verre);
        assert(g.materiau.couleur[3]==(verre?.23f:1.f));
        for(std::size_t j=0;j<g.sommets.size();++j){
            const auto& a=g.sommets[j];const auto& b=original[j];
            for(unsigned k=0;k<3;++k)assert(std::abs(a.p[k]*100.f-b.p[k])<.00003f);
            assert(a.n==b.n&&a.p[3]==b.p[3]);
            const auto p=vecteur(a.p), n=vecteur(a.n);
            assert(std::abs(dot(n,n)-1.f)<.0002f);
            mini={std::min(mini.x,p.x),std::min(mini.y,p.y),std::min(mini.z,p.z)};
            maxi={std::max(maxi.x,p.x),std::max(maxi.y,p.y),std::max(maxi.z,p.z)};
            if(j%3==0){
                const auto p1=vecteur(g.sommets[j+1].p),p2=vecteur(g.sommets[j+2].p);
                assert(dot(n,croix(p1-p,p2-p))>1.e-9f);
            }
            if(exportMetres)std::fprintf(exportMetres,"%zu %.8f %.8f %.8f %.8f %.8f %.8f\n",
                i,a.p[0],a.p[1],a.p[2],a.n[0],a.n[1],a.n[2]);
        }
        total+=g.sommets.size()/3u;
        std::printf("Lot %zu : %zu triangles ; alpha %.2f ; profondeur %s.\n",
            i,g.sommets.size()/3,g.materiau.couleur[3],g.ecritProfondeur?"lecture/écriture":"lecture seule");
    }
    if(exportMetres) assert(std::fclose(exportMetres)==0);
    assert(total==totalAttendu&&modele.size()==7u);
    assert(std::abs(maxi.x-mini.x-1.34f)<.0001f&&std::abs(maxi.y-mini.y-.73f)<.0001f&&
           std::abs(maxi.z-mini.z-2.31f)<.0001f);
    std::printf("R-01 canonique : %zu triangles, origine préservée, enveloppe %.2f × %.2f × %.2f m.\n",
           total,maxi.x-mini.x,maxi.y-mini.y,maxi.z-mini.z);
}
