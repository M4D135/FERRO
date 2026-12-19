#pragma once
#include "NavetteR01.hpp"
#include <utility>

namespace ferro::assets::r01 {
inline constexpr char id[]="navette-r01";
inline constexpr float centimetre=.01f;
struct Sommet { std::array<float,4> p,n; };
struct Lot {
    std::vector<Sommet> sommets;
    navetter01::Nuancier materiau;
    bool testProfondeur=true;
    bool ecritProfondeur=true;
    bool melangePremultiplie=false;
    bool faceAvantSeulement=false;
};
using Modele=std::array<Lot,navetter01::Nombre>;

// Origine au centre du véhicule ; X droite, Y bas, Z vers le nez.
// Les positions sortent en mètres. Garder l'ordre des sept lots.
inline Modele creer(){
    auto source=navetter01::maillage<Sommet>();
    Modele resultat{};
    for(std::size_t i=0;i<source.size();++i){
        auto& lot=resultat[i];
        lot.sommets=std::move(source[i]);
        lot.materiau=navetter01::materiaux[i];
        for(auto& sommet:lot.sommets)
            for(unsigned j=0;j<3;++j)sommet.p[j]*=centimetre;
        const bool vitre=i==navetter01::Verriere;
        lot.ecritProfondeur=!vitre;
        lot.melangePremultiplie=vitre;
        lot.faceAvantSeulement=vitre;
    }
    return resultat;
}
}
