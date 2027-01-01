#include "escena.hpp"
#include <cassert>
#include <fstream>
#include <iostream>
#include <optional>

int main(int argc, char** argv) {
    if (argc < 2) return 2;
    Escena sin_texturas{}, con_texturas{};
    con_texturas.fotos.push_back({});
    assert(sin_texturas.mismo_programa(sin_texturas));
    assert(!sin_texturas.mismo_programa(con_texturas));
    std::optional<Escena> anterior;
    for (int i = 1; i < argc; ++i) {
        std::ifstream f(argv[i], std::ios::binary | std::ios::ate);
        if (!f || f.tellg() <= 0) return 1;
        std::vector<char> b(static_cast<size_t>(f.tellg()));
        if (!f.seekg(0).read(b.data(), b.size())) return 1;
        auto e = analiza(b.data(), b.size());
        std::cout << argv[i] << " " << e.ancho << "x" << e.alto << " "
                  << e.objetos.size() << " objetos, " << e.mallas.size() << " mallas\n";
        if (e.paso > 1) assert(anterior && anterior->siguiente(e));
        if (e.paso) anterior = e;
        if (e.causticas) assert(e.n_cristales && e.cristales < b.size());
        // Los casos de corrupción usan los campos del triángulo de prueba.
        if (b.size() != 784) continue;
        assert(e.ancho == 32 && e.alto == 24 && e.trozos == 2 && e.muestras == 4);
        assert(e.objetos.at(0).matriz[11] == -2 && e.mallas.at(0).vertices == 3);
        auto rechaza = [](const auto& entrada) {
            try { analiza(entrada.data(), entrada.size()); }
            catch (const std::runtime_error&) { return; }
            throw std::runtime_error("Se aceptó una toma inválida");
        };
        for (int pos : {0, 16, 40, 72, 64+136, 64+172, 472, 488, 520, 752}) {
            auto mala = b;
            std::memset(mala.data() + pos, 255, 4);
            rechaza(mala);
        }
        auto pon = [](auto& datos, size_t pos, auto valor) {
            assert(pos + sizeof valor <= datos.size());
            std::memcpy(datos.data()+pos, &valor, sizeof valor);
        };
        // Una luz, un triángulo y un tramo activo. Los demás tramos quedan vacíos.
        auto luz = b;
        luz.resize(784 + 72 + 129*8);
        pon(luz, 40, uint64_t(luz.size()));
        pon(luz, 4, 1u << 25);
        pon(luz, 64+24, 784ull);
        pon(luz, 64+152, 1u);
        pon(luz, 524, 0u);
        for (int i = 1; i <= 128; ++i) pon(luz, 856+4*i, 1u);
        assert(analiza(luz.data(), luz.size()).tramos_activos == 1);
        auto invalida = [&](size_t pos, uint32_t valor) {
            auto mala = luz;
            pon(mala, pos, valor);
            rechaza(mala);
        };
        invalida(524, 1u); // el tramo de la instancia empieza al final de la tabla
        invalida(484, 2u); // caben los índices de dos caras, pero solo hay una luz
        invalida(784+60, 1u);
        invalida(784+60, 0x80000001u);
        invalida(784+60, 0x40000000u); // sin ALFA
        invalida(856, 1u);
        invalida(856+4, 2u);
        invalida(856+8, 0u);
        invalida(856+128*4, 0u);
        pon(luz, 784+60, 0x80000000u);
        analiza(luz.data(), luz.size());
        pon(luz, 4, 2u);
        pon(luz, 784+60, 0x40000000u);
        analiza(luz.data(), luz.size());
        invalida(784+60, 0x40000001u);
        invalida(524, 0xffffffffu); // el emisor no tiene tramo
        luz.resize(784 + 2*72);
        pon(luz, 40, uint64_t(luz.size()));
        pon(luz, 64+152, 2u);
        pon(luz, 856+60, 0u);
        analiza(luz.data(), luz.size());
        invalida(856+60, 0x40000000u); // segunda luz fuera del tramo del emisor

        auto destino = b;
        destino.resize(784 + sizeof(Revelado) + 32);
        pon(destino, 40, uint64_t(destino.size()));
        pon(destino, 56, 784ull);
        pon(destino, 784, Revelado{});
        pon(destino, 832, 1u);
        pon(destino, 836, 64u);
        pon(destino, 852, 1u);
        pon(destino, 4, (1u << 28) | 64u);
        analiza(destino.data(), destino.size());
        pon(destino, 524, 0xfffffffeu); // mismo número de primitivas, un índice por curva
        rechaza(destino);

        auto solapada = b;
        pon(solapada, 488, 512ull); // vértices dentro de Inst
        rechaza(solapada);

        auto piel = b;
        piel.resize(1008);
        pon(piel, 40, uint64_t(piel.size()));
        pon(piel, 64, 920ull);
        pon(piel, 928, 1u);
        pon(piel, 936, 1u);
        pon(piel, 488, 784ull);
        pon(piel, 944, Piel{656,0,0,784,880,916,3,1,1.f,0});
        analiza(piel.data(), piel.size());
        pon(piel, 944+24, 748ull); // salida parcial sobre reposo e índices
        rechaza(piel);
        pon(piel, 944+24, 784ull);
        pon(piel, 944+32, 800ull); // lectura de formas en la salida
        rechaza(piel);

        auto pelo = b;
        pon(pelo, 4, 64u);
        pon(pelo, 524, 0xfffffffeu);
        analiza(pelo.data(), pelo.size());
        pon(pelo, 656+28, 1.f); // A pide un vecino antes del primer centro
        rechaza(pelo);
        pon(pelo, 656+28, 0.f);
        pon(pelo, 752, 1u); // B pide un vecino después del último
        rechaza(pelo);
        pon(pelo, 656+64+28, -1.f);
        analiza(pelo.data(), pelo.size());
        pon(pelo, 4, 64u | 128u);
        pon(pelo, 656+28, -1.f); // tapa de tubo sin tramo previo
        rechaza(pelo);

        auto foto = b;
        foto.resize(976);
        pon(foto, 40, uint64_t(foto.size()));
        pon(foto, 4, 1u);
        pon(foto, 80, 784ull);
        pon(foto, 896, 952ull);
        pon(foto, 952, 1u);
        pon(foto, 956, 1u);
        pon(foto, 964, 4u);
        analiza(foto.data(), foto.size());
        for (auto pos : {952, 956, 960, 964}) {
            auto mala = foto;
            pon(mala, pos, 0xffffffffu);
            rechaza(mala);
        }
        pon(foto, 952, 2u); // caben la cabecera y el primer texel, falta el segundo
        rechaza(foto);
        pon(foto, 952, 1u);
        pon(foto, 4, 1u | (1u << 30));
        pon(foto, 896+36, 2u << 17);
        pon(foto, 964, 16u);
        analiza(foto.data(), foto.size());
        pon(foto, 964, 32u);
        rechaza(foto);

        // La lista de capas parece válida, pero apunta al campo reubicable Inst.verts.
        auto nativa = b;
        nativa.resize(1024);
        pon(nativa, 40, uint64_t(nativa.size()));
        pon(nativa, 4, 1025u);
        pon(nativa, 80, 784ull);
        pon(nativa, 64, 992ull);
        pon(nativa, 1000, 1u);
        pon(nativa, 1008, 952ull);
        pon(nativa, 952, 1u);
        pon(nativa, 960, LoteMetal{1,1,0,1,37,1,768});
        pon(nativa, 768, 656ull);
        analiza(nativa.data(), nativa.size());
        pon(nativa, 984, 488ull);
        rechaza(nativa);
        pon(nativa, 984, 768ull);
        pon(nativa, 768, 488ull);
        rechaza(nativa);

        auto corta = b;
        corta.pop_back();
        rechaza(corta);
        constexpr uint64_t gpu = 1ull << 34;
        e.reubica(b.data(), gpu, 100, 200, 300);
        auto lee = [&](int offset) {
            uint64_t valor;
            std::memcpy(&valor, b.data() + offset, 8);
            return valor;
        };
        assert(lee(72) == gpu + 488 && lee(80) == gpu + 536 && lee(88) == 0);
        assert(lee(96) == 100 && lee(104) == 200 && lee(112) == 300);
        assert(lee(488) == gpu + 656 && lee(504) == gpu + 752 && lee(512) == 0);
    }
}
