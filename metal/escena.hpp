// RTM1 conserva los desplazamientos escalares de comun.glsl. Solo admite
// instantáneas locales de confianza generadas por la misma versión del motor.
#pragma once
#include <cstdint>
#include <cstring>
#include <algorithm>
#include <stdexcept>
#include <vector>
#include <map>
#include <cmath>
#include "texturas_plan.hpp"

struct Cabecera {
    uint32_t magic, opciones, n_objetos, n_materiales;
    uint64_t vk_offset, tamanos_offset;
    uint32_t blender, n_mallas;
    uint64_t total_bytes;
    uint32_t lamparas, opciones_2;
    uint64_t reservado2;
};
struct Objeto {
    float matriz[12];
    uint32_t id_mascara, flags;
    uint64_t malla;
};
static_assert(sizeof(Cabecera) == 64 && sizeof(Objeto) == 64);
struct Malla {
    uint64_t verts, indices;
    uint32_t vertices, triangulos;
    bool curvas = false;
};
struct Revelado {
    float resplandor = .04f, exposicion = 0, contraste = 1.1f, saturacion = 1.1f, vineta = .3f, grano = .012f;
    uint32_t fotograma = 0;
    float tinte[3] = {1,1,1}, fundido = 1;
    uint32_t detalle = 1;
};
static_assert(sizeof(Revelado) == 48);
struct Piel {
    uint64_t reposo, pesos, huesos, salida, formas, cuanto;
    uint32_t n, n_formas;
    float escala;
    uint32_t n_huesos; // solo para validar en CPU, se reemplaza por puntos al enviar
};
static_assert(sizeof(Piel) == 64 && offsetof(Piel, escala) == 56);
struct Escena {
    std::vector<Piel> piel;
    Revelado revelado;
    DatosFotos fotos;
    bool vivos = false;
    uint32_t lado_cache = 16, tramos_activos = 0;
    uint32_t toma = 0, fases = 1, partes = 1;
    float obturador = 0;
    std::vector<uint32_t> baldosas;
    uint32_t turnos() const { return fases + uint32_t(!baldosas.empty()); }
    uint32_t ronda(uint32_t envio) const {
        if (envio % turnos() == fases) return 22;
        uint32_t k = envio / turnos() * fases + envio % turnos();
        if (fases == 4) return 18 + ((k ^ (k >> 2)) & 3);
        return fases == 2 ? 16 + (k & 1) : 0;
    }
    bool central(uint32_t envio) const {
        if (envio % turnos() == fases) return envio / turnos() == trozos / 2;
        return envio / turnos() * fases + envio % turnos() == (trozos * fases) / 2;
    }
    uint32_t n_cristales, causticas, semilla;
    uint64_t cristales;
    Cabecera cab;
    std::vector<Objeto> objetos;
    std::vector<Malla> mallas;
    uint32_t ancho, alto, muestras, trozos, cristal, reparto, paso, semilla_pixel;

    bool mismo_programa(const Escena& otra) const {
        return cab.opciones == otra.cab.opciones && cab.opciones_2 == otra.cab.opciones_2 &&
               cab.lamparas == otra.cab.lamparas && cab.blender == otra.cab.blender &&
               fotos.empty() == otra.fotos.empty();
    }
    bool siguiente(const Escena& otra) const {
        // Los recursos que acumulan datos durante la exposición no pueden
        // cambiar de uso. Cada postura trae sus propios materiales y luces.
        constexpr uint32_t fijos = (1u << 20) | (15u << 25);
        return lado_cache == otra.lado_cache && partes == otra.partes && fases == otra.fases && baldosas == otra.baldosas && paso && otra.paso == paso+1 && trozos == otra.trozos &&
               ancho == otra.ancho && alto == otra.alto && muestras == otra.muestras &&
               cristal == otra.cristal && reparto == otra.reparto && semilla_pixel == otra.semilla_pixel &&
               revelado.detalle == otra.revelado.detalle && revelado.fotograma == otra.revelado.fotograma &&
               ((cab.opciones ^ otra.cab.opciones) & fijos) == 0 && causticas == otra.causticas;
    }
    struct Enlace { uint64_t campo, destino; };
    std::vector<Enlace> enlaces;

    // Se escribe en la copia compartida con la GPU, nunca en el archivo.
    void reubica(void* blob, uint64_t gpu, uint64_t color, uint64_t albedo, uint64_t normal) const {
        if (gpu > UINT64_MAX - cab.total_bytes) throw std::runtime_error("Dirección fuera de rango");
        auto p = static_cast<uint8_t*>(blob);
        for (auto e : enlaces) {
            uint64_t dir = gpu + e.destino;
            std::memcpy(p + e.campo, &dir, 8);
        }
        const uint64_t salida[] = {color, albedo, normal};
        std::memcpy(p + 64 + 32, salida, sizeof salida);
    }
};

inline Escena analiza(const void* blob, size_t bytes) {
    auto p = static_cast<const uint8_t*>(blob);
    auto exige = [](bool bien, const char* mensaje) {
        if (!bien) throw std::runtime_error(mensaje);
    };
    exige(p && bytes >= 64 + 352, "Falta la cabecera o la toma");
    Escena e{};
    auto& c = e.cab;
    std::memcpy(&c, p, sizeof c);
    exige(c.magic == 0x314d5452 && c.total_bytes == bytes, "Versión o tamaño RTM1 incorrectos");
    exige(c.n_objetos && c.n_objetos <= 0x1000000 && c.n_materiales && c.n_mallas, "Escena vacía o demasiado grande");
    exige(!(c.opciones & 1024u) || (c.opciones & 1u), "Faltan los mapas");
    // Inst y Mat se reubican en el propio búfer. La piel escribe únicamente
    // vértices completos. Ninguna otra lectura puede compartir esas regiones.
    struct Region { uint64_t inicio, fin; bool escritura; };
    std::vector<Region> regiones;
    std::map<uint64_t, const Piel*> deformadas;
    enum class Uso { lectura, escritura, vertices };
    auto rango = [&](uint64_t pos, uint64_t n, uint64_t paso, Uso uso = Uso::lectura) {
        exige(pos >= 416 && !(pos % 4) && pos <= bytes && n <= (bytes - pos) / paso, "Tabla RTM1 fuera de rango");
        // piel.comp produce exactamente esta lectura de vértices.
        if (uso == Uso::vertices && deformadas.count(pos)) return;
        if (n) regiones.push_back({pos, pos + n*paso, uso == Uso::escritura});
    };
    auto u32 = [&](uint64_t pos) {
        uint32_t v;
        std::memcpy(&v, p + pos, 4);
        return v;
    };
    auto enlace = [&](uint64_t campo, uint64_t n, uint64_t paso, bool opcional = false, Uso uso = Uso::lectura) {
        uint64_t pos;
        std::memcpy(&pos, p + campo, 8);
        if (pos || (n && !opcional)) {
            rango(pos, n, paso, uso);
            e.enlaces.push_back({campo, pos});
        }
        return pos;
    };
    constexpr uint64_t t = 64;
    e.ancho = u32(t+128);
    e.alto = u32(t+132);
    e.muestras = u32(t+140);
    e.partes = 1 + u32(t+332);
    exige(e.partes && e.partes <= 65536 && !(u32(t+164) % e.partes), "Pasadas incorrectas");
    e.trozos = u32(t+164) / e.partes;
    exige(e.ancho && e.alto && uint64_t(e.ancho)*e.alto <= UINT32_MAX, "Resolución incorrecta");
    e.paso = u32(t+344);
    e.semilla_pixel = u32(t+144);
    uint64_t reloj;
    std::memcpy(&reloj, p+t, 8);
    if (reloj) {
        rango(reloj, 1, 16);
        e.toma = u32(reloj);
        std::memcpy(&e.obturador, p+reloj+4, 4);
        e.fases = u32(reloj+8);
        exige(e.fases == 1 || e.fases == 2 || e.fases == 4, "Número de fases incorrecto");
        auto n = u32(reloj+12);
        if (n) {
            exige(e.fases > 1 && n == ((e.ancho+63ull)/64)*((e.alto+63ull)/64), "Mapa de posturas incorrecto");
            rango(reloj+16, n, 4);
            e.baldosas.resize(n);
            std::memcpy(e.baldosas.data(), p+reloj+16, 4ull*n);
        }
    }
    if (c.opciones & 1024u) {
        auto campo = reloj + 16 + 4*e.baldosas.size();
        rango(campo, 1, 8);
        uint64_t tabla;
        std::memcpy(&tabla, p+campo, 8);
        e.fotos = analiza_fotos(blob, bytes, tabla);
        rango(tabla, 1, 8 + sizeof(LoteMetal)*e.fotos.size());
        for (const auto& lote : e.fotos) {
            rango(lote.offsets, lote.capas, 8);
            const PiramideMetal piramide(lote);
            for (auto inicio : lote.inicios) rango(inicio, 1, piramide.bytes);
        }
    }
    if (reloj) {
        auto campo = reloj + 16 + 4*e.baldosas.size() + (e.fotos.empty() ? 0 : 8);
        rango(campo, 1, 8);
        uint32_t n = u32(campo);
        e.lado_cache = u32(campo+4);
        exige(e.lado_cache <= 0xffffff, "Lado de caché incorrecto");
        if ((c.opciones & (1u << 26)) && !(c.opciones & (1u << 20)))
            exige(e.lado_cache > 0, "Falta el lado de la caché");
        exige(n <= c.n_mallas, "Número de deformaciones incorrecto");
        rango(campo+8, n, sizeof(Piel));
        auto fin = campo + 8 + n*sizeof(Piel);
        if (fin < bytes) {
            exige(bytes-fin == 4 && u32(fin) <= 1, "Marca de reflejos incorrecta");
            rango(fin, 1, 4);
            e.vivos = u32(fin) != 0;
        }
        e.piel.resize(n);
        if (n) std::memcpy(e.piel.data(), p+campo+8, n*sizeof(Piel));
        for (auto& m : e.piel) {
            exige(m.n && (m.pesos || m.n_formas) && m.reposo != m.salida, "Deformación incorrecta");
            rango(m.reposo, m.n, 32);
            rango(m.salida, m.n, 32, Uso::escritura);
            deformadas.emplace(m.salida, &m);
            if (m.pesos) {
                rango(m.pesos, m.n, 8);
                rango(m.huesos, m.n_huesos, 48);
                for (uint64_t j = 0; j < m.n; ++j) {
                    uint32_t ids = u32(m.pesos+8*j);
                    for (unsigned k = 0; k < 32; k += 8)
                        exige(((ids >> k) & 255) < m.n_huesos, "Hueso inexistente");
                }
            }
            if (m.n_formas) {
                exige(uint64_t(m.n)*m.n_formas <= UINT32_MAX, "Demasiadas expresiones");
                rango(m.formas, uint64_t(m.n)*m.n_formas, 12);
                rango(m.cuanto, m.n_formas, 4);
            }
        }
    }
    exige(e.trozos <= 4096 && e.paso <= e.trozos * e.turnos(), "Instante fuera del obturador");
    e.cristal = u32(t+304);
    e.reparto = u32(t+308);
    exige(e.reparto && e.reparto <= 16 && (e.reparto == 1 || std::max(e.ancho,e.alto) <= 32768),
          "Reparto fuera de rango");
    exige(!u32(t+136) && !u32(t+160) && e.muestras && e.trozos &&
          uint64_t(e.muestras)*u32(t+164) <= UINT32_MAX / std::max(e.cristal, e.reparto), "Muestreo no admitido");
    exige(c.n_materiales == u32(t+172), "Número de materiales incorrecto");
    const auto inst = enlace(t+8, c.n_objetos, 48, false, Uso::escritura);
    const auto mats = enlace(t+16, c.n_materiales, 112 + (c.opciones & 1 ? 56 : 0) + (c.opciones & 2 ? 8 : 0), false, Uso::escritura);
    if (c.reservado2) {
        rango(c.reservado2, 1, sizeof(Revelado));
        std::memcpy(&e.revelado, p + c.reservado2, sizeof(Revelado));
        auto d = e.revelado.detalle;
        exige(d && d <= 4 && !(e.ancho%d) && !(e.alto%d), "Detalle incorrecto");
    }
    if (e.fases > 1)
        exige(e.paso && e.reparto == 1 && e.cristal == 1 && e.revelado.detalle == 2 &&
              (c.opciones & (1u<<21)), "Entrelazado incompatible");
    if (c.opciones & (1u<<28)) {
        const auto cfg = c.reservado2 + sizeof(Revelado);
        rango(cfg, 1, 16);
        e.n_cristales = u32(cfg);
        e.causticas = u32(cfg+4);
        e.semilla = u32(cfg+8);
        e.cristales = cfg+16;
        exige(e.n_cristales <= c.n_objetos && e.causticas && e.causticas <= 4194240,
              "Mapa de fotones incorrecto");
        rango(e.cristales, e.n_cristales, 16);
    }
    const auto n_luces = u32(t+152);
    exige(n_luces <= 65536, "Demasiadas luces"); // MAX_LUCES en carga.blood
    const auto luces = enlace(t+24, n_luces, 72);
    if (n_luces && (c.opciones & (1u<<25))) {
        const auto tramos = luces + 72ull*n_luces;
        rango(tramos, 129, 8);
        // tramos_de rellena la cola con el final de la lista.
        uint32_t desde = u32(tramos);
        exige(desde == 0, "Inicio de luces incorrecto");
        for (unsigned i = 1; i <= 128; ++i) {
            const auto fin = u32(tramos+4*i);
            exige(desde <= fin && fin <= n_luces && (desde != fin || fin == n_luces), "Tramo de luces incorrecto");
            if (desde < fin) ++e.tramos_activos;
            desde = fin;
        }
        exige(desde == n_luces, "Tabla de luces incompleta");
    }
    enlace(t+256, u32(t+264), 96);
    enlace(t+288, 32ull*u32(t+296) + 80ull*u32(t+124) + (c.opciones & (1u<<24) ? 4100 : 0), 1);
    enlace(t+320, 1, 104, true);
    const auto pixeles = uint64_t(u32(t+236))*u32(t+252);
    auto cielo = enlace(t+56, pixeles, 4, !(c.opciones & (1u<<22)));
    exige(!cielo || pixeles, "Panorama vacío");
    if (c.opciones & (1u<<22)) {
        const auto tabla = cielo + 4*pixeles;
        rango(tabla, 1, 16);
        const uint64_t x = u32(tabla), y = u32(tabla+4);
        exige(x && y && x <= UINT32_MAX-2, "Tabla de cielo incorrecta");
        rango(tabla+16, y+1, 4);
        rango(tabla+16+4*(y+1), y, (x+1)*4);
    }
    if (c.opciones & 1) {
        for (uint64_t i = 0; i < c.n_materiales; ++i) {
            auto mapa = mats + 112ull*c.n_materiales + i*56;
            const bool juntos = (u32(mapa+36) & 65536) && e.fotos.empty();
            uint64_t base = 0;
            for (auto k : {0, 8, 16, 24, 40}) {
                // La alta precisión sigue usando una dirección, incluso con muestreo nativo.
                uint32_t modo = k == 40 ? u32(mapa+52) >> 4 : u32(mapa+36) >> (17+3*(k/8));
                modo = (c.opciones & (1u << 30)) ? modo & 7 : 0;
                exige(modo != 4, "Modo de textura incorrecto");
                if (e.fotos.empty() || (modo & 3) == 2) {
                    auto dir = enlace(mapa+k, 1, 16, true);
                    if (juntos && k <= 16) {
                        exige(dir && !modo, "Falta una pirámide del filtro común");
                        if (!k) base = dir;
                        exige(!std::memcmp(p+base, p+dir, 12), "Pirámides incompatibles");
                    }
                    if (!dir) continue;
                    uint64_t w = u32(dir), h = u32(dir+4);
                    exige(w && h && w*h <= INT32_MAX, "Dimensiones de textura incorrectas");
                    if (modo) {
                        auto bits = u32(dir+12);
                        exige((modo & 1) || bits == 16 || bits == 32, "Precisión incorrecta");
                        uint64_t palabras = w*h*((modo & 1) ? 1 : bits/8);
                        exige(palabras <= UINT32_MAX-4, "Imagen demasiado grande");
                        rango(dir+16, palabras, 4);
                    } else {
                        auto ultimo = u32(dir+8);
                        exige(ultimo < 31, "Demasiados niveles");
                        rango(dir+12, ultimo+1, 4);
                        uint64_t inicio = 4 + ultimo;
                        for (uint32_t j = 0; j <= ultimo; ++j) {
                            exige(u32(dir+12+j*4) == inicio, "Desplazamiento de nivel incorrecto");
                            auto palabras = w*h*((k == 0 || k == 24) ? 2 : 1);
                            exige(inicio + palabras <= UINT32_MAX, "Pirámide demasiado grande");
                            rango(dir+inicio*4, palabras, 4);
                            inicio += palabras;
                            w = std::max<uint64_t>(1, w/2);
                            h = std::max<uint64_t>(1, h/2);
                        }
                    }
                } else {
                    uint64_t id;
                    std::memcpy(&id, p + mapa+k, 8);
                    valida_capa(e.fotos, id);
                }
            }
        }
    }
    rango(c.vk_offset, c.n_objetos, 64);
    rango(c.tamanos_offset, c.n_mallas, 8);
    e.objetos.resize(c.n_objetos);
    std::memcpy(e.objetos.data(), p + c.vk_offset, 64ull*c.n_objetos);
    e.mallas.resize(c.n_mallas);
    for (uint64_t i = 0; i < c.n_objetos; ++i) {
        auto& o = e.objetos[i];
        exige((o.id_mascara & 0xffffff) == i && o.malla < c.n_mallas, "Instancia incorrecta");
        const auto tam = c.tamanos_offset + o.malla*8;
        const uint32_t nv = u32(tam), nt = u32(tam+4);
        exige(nv && nt && nt <= UINT32_MAX/3, "Malla vacía o demasiado grande");
        const auto a = inst + i*48;
        auto v = enlace(a, nv, 32, false, Uso::vertices);
        auto piel = deformadas.find(v);
        auto reposo = enlace(a+8, nv, 32);
        if (piel != deformadas.end())
            exige(piel->second->n == nv && piel->second->reposo == reposo, "Salida de piel incompatible");
        const auto inicio = u32(a+36);
        if (inicio <= INT32_MAX)
            exige(inicio < n_luces && nt <= n_luces - inicio, "Luces de instancia fuera de rango");
        bool pelo = inicio == 0xfffffffeu;
        exige(!pelo || (c.opciones & 64u), "Falta la opción de pelo");
        bool curva = pelo && !(c.opciones & 128u);
        auto ix = enlace(a+16, nt, curva ? 4 : 12);
        auto ids = enlace(a+24, nt, 4, true);
        enlace(a+40, nv, 8, true);
        exige(u32(a+32) < c.n_materiales, "Material incorrecto");
        if (ids) for (uint64_t k = 0; k < nt; ++k)
            exige(u32(ids + k*4) < c.n_materiales, "Material de triángulo incorrecto");
        if (pelo) {
            // piel.comp conserva v del vértice en reposo. pelo.glsl usa su
            // signo para la tapa y para los dos vecinos de la tangente.
            const auto fuente = piel == deformadas.end() ? v : reposo;
            const uint64_t salto = curva ? 1 : 7;
            auto marca = [&](uint64_t j) {
                exige(j < nv, "Centro de hebra fuera de rango");
                float valor;
                std::memcpy(&valor, p + fuente + j*32 + 28, 4);
                exige(std::isfinite(valor), "Marca de hebra incorrecta");
                return valor;
            };
            for (uint64_t k = 0; k < nt; ++k) {
                uint64_t j = u32(ix + k*(curva ? 4 : 12));
                j -= j % salto;
                if (!curva && marca(j) < 0) {
                    exige(j >= salto, "Tapa sin tramo anterior");
                    j -= salto;
                }
                exige(marca(j) <= 0 || j >= salto, "Falta el tramo anterior");
                exige(marca(j+salto) < 0 || j+2*salto < nv, "Falta el tramo siguiente");
            }
        }
        auto& m = e.mallas[o.malla];
        if (!m.vertices) {
            for (uint64_t k = 0; k < (curva ? nt : 3ull*nt); ++k)
                exige(u32(ix + k*4) < nv - uint32_t(curva), "Índice de vértice incorrecto");
            m = {v, ix, nv, nt, curva};
        } else {
            exige(m.verts == v && m.indices == ix && m.curvas == curva, "Geometrías distintas comparten identificador");
        }
    }
    // Luz.material contiene un material o, con LUZ_ALFA, el emisor que
    // cobertura_luz indexa por triángulo mediante luz - Inst.luz.
    constexpr uint32_t luz_alfa = 0x40000000u, muestra_luz = 0x80000000u;
    for (uint32_t i = 0; i < n_luces; ++i) {
        const auto material = u32(luces + 72ull*i + 60);
        if (material & luz_alfa) {
            const auto id = material & ~luz_alfa;
            exige((c.opciones & 2u) && id < c.n_objetos, "Emisor de luz incorrecto");
            const auto inicio = u32(inst + 48ull*id + 36);
            const auto& m = e.mallas[e.objetos[id].malla];
            exige(inicio <= i && i - inicio < m.triangulos, "Luz fuera del tramo del emisor");
        } else {
            exige((material & ~muestra_luz) < c.n_materiales, "Material de luz incorrecto");
        }
    }
    // Metal no admite un BLAS vacío para las mallas sin instancias.
    std::vector<uint32_t> nuevos(c.n_mallas);
    uint32_t usados = 0;
    for (uint32_t i = 0; i < c.n_mallas; ++i) {
        if (!e.mallas[i].vertices) continue;
        nuevos[i] = usados;
        e.mallas[usados++] = e.mallas[i];
    }
    for (auto& o : e.objetos) o.malla = nuevos[o.malla];
    e.mallas.resize(usados);
    for (uint32_t i = 0; i < e.n_cristales; ++i) {
        const auto pos = e.cristales + 16ull*i;
        auto id = u32(pos);
        exige(id < c.n_objetos, "Objeto de fotones incorrecto");
        const auto& m = e.mallas[e.objetos[id].malla];
        exige(!m.curvas && u32(pos+4) == m.triangulos, "Destino de fotones incorrecto");
    }
    std::sort(regiones.begin(), regiones.end(), [](const Region& a, const Region& b) {
        return a.inicio < b.inicio;
    });
    uint64_t fin = 0, fin_escritura = 0;
    for (auto r : regiones) {
        exige(r.inicio >= (r.escritura ? fin : fin_escritura), "Regiones RTM1 solapadas");
        fin = std::max(fin, r.fin);
        if (r.escritura) fin_escritura = r.fin;
    }
    return e;
}
