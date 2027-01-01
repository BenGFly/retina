#pragma once
#include "escena.hpp"
#include <new>

// Los dos búferes ya están reubicados y deformados, y han terminado los
// envíos que los usaban. Comparar sólo direcciones, índices de malla o
// vértices en reposo ocultaría cambios de postura. No se guardan copias.
struct PlanGeometria {
    std::vector<uint8_t> conserva;
    size_t repetidas = 0;
    bool conjunto = false;

    PlanGeometria() = default;
    PlanGeometria(const Escena& a, const void* anterior, const Escena& b, const void* actual) {
        auto x = static_cast<const uint8_t*>(anterior);
        auto y = static_cast<const uint8_t*>(actual);
        conserva.resize(b.mallas.size());
        for (size_t i = 0; i < std::min(a.mallas.size(), b.mallas.size()); ++i) {
            const auto& m = a.mallas[i];
            const auto& n = b.mallas[i];
            if (m.curvas != n.curvas || m.vertices != n.vertices || m.triangulos != n.triangulos)
                continue;
            // La comparación incluye los radios de las curvas. Se permite
            // que las mismas tablas cambien de sitio entre instantáneas.
            if (std::memcmp(x+m.verts, y+n.verts, size_t(m.vertices)*32) ||
                std::memcmp(x+m.indices, y+n.indices, size_t(m.triangulos)*(m.curvas ? 4 : 12)))
                continue;
            conserva[i] = 1;
            ++repetidas;
        }
        // La TLAS apunta a las BLAS originales. Hasta una sola sustitución
        // exige otra TLAS, aunque las matrices sigan siendo las mismas.
        conjunto = repetidas == a.mallas.size() && repetidas == b.mallas.size() &&
                   a.objetos.size() == b.objetos.size() && !b.objetos.empty() &&
                   !std::memcmp(a.objetos.data(), b.objetos.data(), b.objetos.size()*sizeof(Objeto));
    }
};

// Para un vecino ya terminado, conservar solo lo que compara PlanGeometria.
// Los offsets se vuelven relativos al caché; ni las texturas ni los materiales
// de la escena anterior necesitan quedarse en memoria.
struct CopiaGeometria {
    Escena escena{};
    std::vector<uint8_t> datos;

    static CopiaGeometria toma(const Escena& e, const void* bytes, size_t limite = 64u * 1024 * 1024) {
        if (e.mallas.empty() || e.objetos.size() > limite / sizeof(Objeto)) return {};
        limite -= e.objetos.size() * sizeof(Objeto);
        if (e.mallas.size() > limite / sizeof(Malla)) return {};
        limite -= e.mallas.size() * sizeof(Malla);
        size_t tam = 0;
        for (const auto& m : e.mallas) {
            size_t nv = size_t(m.vertices) * 32;
            size_t ni = size_t(m.triangulos) * (m.curvas ? 4 : 12);
            if (nv > limite - tam || ni > limite - tam - nv) return {};
            tam += nv + ni;
        }
        try {
            CopiaGeometria c;
            c.escena.mallas = e.mallas;
            c.escena.objetos = e.objetos;
            c.datos.resize(tam);
            auto p = static_cast<const uint8_t*>(bytes);
            size_t pos = 0;
            for (auto& m : c.escena.mallas) {
                const size_t nv = size_t(m.vertices) * 32;
                const size_t ni = size_t(m.triangulos) * (m.curvas ? 4 : 12);
                std::memcpy(c.datos.data()+pos, p+m.verts, nv);
                m.verts = pos;
                pos += nv;
                std::memcpy(c.datos.data()+pos, p+m.indices, ni);
                m.indices = pos;
                pos += ni;
            }
            return c;
        } catch (const std::bad_alloc&) {
            return {};  // Un caché es optativo; reconstruimos normalmente.
        }
    }
};
