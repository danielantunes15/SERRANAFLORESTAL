/* =========================================================
   MÓDULO: COMBINAÇÕES AET — CORE (ESTADO, CARGA UNIFICADA E HELPERS)
   - Consolida frotas_documentos + frota_carretas_unificadas + frota_engates
   - Suporte a modo PADRAO (Tritrem/Bitrem) e modo PRANCHA (somente categoria Prancha)
   - Fallback para frotas_manutencao (legado)
   - Integra aet_licencas, frotas_combinacoes_aet e frotas_combinacoes_aet_rascunho
   ========================================================= */

window.CombAet = window.CombAet || {};

window.CombAet.state = {
    modoOperacao: "PADRAO",  // "PADRAO" | "PRANCHA"
    combinacoesSalvas: [],
    rascunhosSalvos: [],
    frotasBase: [],          // Base unificada padrão (Tritrem/Bitrem)
    pranchasBase: [],        // Base exclusiva da categoria Prancha (cavalos + carretas)
    placasPranchaSet: new Set(),
    carretasUnificadasPadrao: [],
    carretasUnificadasPrancha: [],
    carretasUnificadas: [],  // Aponta para Padrao ou Prancha conforme modoOperacao
    engatesAtivos: [],       // Registros brutos de frota_engates (ENGATADO)
    documentosCRLV: [],
    licencasAET: [],
    filiais: [],
    mapaFiliais: {},
    mapaCRLVPorPlaca: new Map(),
    mapaTaraConhecida: new Map(),
    mapaAetsPorCavalo: new Map(),
    mapaEngatePorCavalo: new Map(),
    mapaEngatePorCarretaKey: new Map(),

    // Estado do editor
    complementaresSelecionadas: [],

    // Estado do simulador
    simCavalosMarcados: null,
    simCarretasMarcadas: null,

    // Estado do diagnóstico inteligente
    regrasExigidasPorFilial: new Map(), // filialKey -> { FEDERAL: true, UFS: Set(['BA', ...]) }
    ultimoDiagnostico: { cavalos: [], carretasOrfas: [], resumo: {} }
};

window.CombAet.ehModoPrancha = function() {
    return window.CombAet.state.modoOperacao === "PRANCHA";
};

window.CombAet.normPlaca = function(p) {
    return (p || "").toUpperCase().replace(/[^A-Z0-9]/g, "").trim();
};

window.CombAet.safeParseArray = function(val) {
    if (!val) return [];
    if (typeof val === "string") {
        try {
            const parsed = JSON.parse(val);
            return Array.isArray(parsed) ? parsed : [];
        } catch (e) {
            return [];
        }
    }
    return Array.isArray(val) ? val : [];
};

window.CombAet.parseTaraKg = function(valor) {
    if (valor === null || valor === undefined || valor === "") return "";
    const str = String(valor).trim().replace(",", ".");
    const num = parseFloat(str);
    if (isNaN(num)) return "";
    if (num > 0 && num < 50) return Math.round(num * 1000);
    return Math.round(num);
};

window.CombAet.parseComprimentoNum = function(valor) {
    if (!valor) return window.CombAet.ehModoPrancha() ? 18.60 : 28.20;
    const num = parseFloat(String(valor).replace(",", "."));
    return isNaN(num) ? (window.CombAet.ehModoPrancha() ? 18.60 : 28.20) : num;
};

window.CombAet.chaveConjunto = function(c1, c2, c3) {
    const n = window.CombAet.normPlaca;
    return `${n(c1)}_${n(c2)}_${n(c3)}`;
};

window.CombAet.chaveConjuntoOrdenada = function(c1, c2, c3) {
    const n = window.CombAet.normPlaca;
    return [n(c1), n(c2), n(c3)].filter(Boolean).sort().join("|");
};

window.CombAet.isUsuarioGlobal = function() {
    return !!(window.currentUser && (
        window.currentUser.role === 'SuperAdmin' ||
        window.currentUser.filial_id === null ||
        window.currentUser.is_global_session === true
    ));
};

window.CombAet.obterNomeOperacaoFilial = function(filialId) {
    const st = window.CombAet.state;
    const fid = filialId || (window.currentUser && window.currentUser.filial_id);
    if (fid && st.mapaFiliais[fid]) return st.mapaFiliais[fid];
    if (window.currentUser && window.currentUser.filiais && window.currentUser.filiais.nome) {
        return window.currentUser.filiais.nome;
    }
    return fid ? `Filial ${fid}` : "Matriz";
};

window.CombAet.statusEhInativo = function(obj) {
    if (!obj) return false;
    if (obj.ativo === false) return true;
    const s = String(obj.status_operacional || obj.status || "").toUpperCase().trim();
    return ["INATIVO", "INATIVA", "BAIXADO", "BAIXADA", "VENDIDO", "VENDIDA", "DESATIVADO", "DESATIVADA", "DESENGATADO"].includes(s);
};

window.CombAet.categoriaEhNaoCavalo = function(catBruta) {
    const cat = String(catBruta || "").toUpperCase().trim();
    if (!cat) return false;
    const bloqueadas = [
        "GRUA", "CARRETA", "SEMIRREBOQUE", "SEMI-REBOQUE", "SEMI REBOQUE", "REBOQUE",
        "DOLLY", "FROTA LEVE", "LEVE", "COMBOIO", "PRANCHA", "APOIO",
        "MÁQUINA", "MAQUINA", "IMPLEMENTO", "TANQUE", "TRITREM", "BITREM"
    ];
    return bloqueadas.some(b => cat.includes(b));
};

window.CombAet.ehCavaloElegivel = function(f) {
    if (!f) return false;
    if (window.CombAet.statusEhInativo(f)) return false;
    const p = window.CombAet.normPlaca(f.cavalo);
    if (p.length < 7) return false;

    if (window.CombAet.ehModoPrancha()) {
        return !!f.eh_prancha;
    }

    const cat = String(f.tipo_veiculo || f.categoria || "").toUpperCase();
    if (cat && !cat.includes("CAVALO") && window.CombAet.categoriaEhNaoCavalo(cat)) return false;
    return true;
};

window.CombAet.getSupabaseClient = function() {
    if (typeof db !== "undefined" && db && db.supabase) return db.supabase;
    if (window.supabaseClient) return window.supabaseClient;
    if (window._supabase) return window._supabase;
    if (typeof supabase !== "undefined") return supabase;
    return null;
};

window.CombAet.buscarTabelaSegura = async function(nomeTabela, fnDb, filtroFn) {
    try {
        if (typeof fnDb === "function") {
            const res = await fnDb();
            if (Array.isArray(res)) return res;
        }
        const sb = window.CombAet.getSupabaseClient();
        if (sb && typeof sb.from === "function") {
            let q = sb.from(nomeTabela).select("*");
            if (typeof filtroFn === "function") q = filtroFn(q);
            const { data, error } = await q;
            if (!error && Array.isArray(data)) return data;
        }
    } catch (e) {
        console.warn(`[Combinações AET] Aviso ao carregar ${nomeTabela}:`, e);
    }
    return [];
};

window.CombAet.criarObjCarreta = function(placaBruta, chassiInformado, taraInformada) {
    const st = window.CombAet.state;
    const placa = window.CombAet.normPlaca(placaBruta);
    const doc = st.mapaCRLVPorPlaca.get(placa);
    const chassi = chassiInformado || (doc ? (doc.chassi || "") : "");
    const tara = (taraInformada !== undefined && taraInformada !== null && taraInformada !== "")
        ? taraInformada
        : (st.mapaTaraConhecida.has(placa) ? st.mapaTaraConhecida.get(placa) : "");
    return { placa, chassi, tara };
};

window.CombAet.obterConjuntosDaFilial = function(filialId) {
    const st = window.CombAet.state;
    const base = window.CombAet.ehModoPrancha() ? st.pranchasBase : st.frotasBase;
    if (!filialId || filialId === "TODAS") return base;
    return base.filter(f => !f.filial_id || String(f.filial_id) === String(filialId));
};

function classificarVeiculoCategoriaPrancha(doc) {
    const esp = String(doc.especie_tipo || "").toUpperCase();
    const mod = String(doc.marca_modelo || "").toUpperCase();
    const temGo = !!(doc.numero_go && String(doc.numero_go).trim());

    const ehReboque = /(REBOQUE|SEMI[\s-]?REBOQUE|CARRETA|PRANCHA|RANDON|FACCHINI|GUERRA|LIBRELATO|NOMA|RODOFORT|RODOLINEA|KRONE|SCHIFFER)/.test(esp + " " + mod);
    const ehTrator = /(TRATOR|TRACAO|TRAÇÃO|CAMINHAO|CAMINHÃO|CAVALO|VOLVO|SCANIA|MERCEDES|M\.BENZ|IVECO|DAF|MAN|VOLKSWAGEN|\bVW\b|FORD)/.test(esp + " " + mod);

    if (ehReboque && !ehTrator) return "CARRETA";
    if (ehTrator && !ehReboque) return "CAVALO";
    if (temGo && !ehTrator) return "CARRETA";
    return "AMBOS";
}

// Consolida frotas_documentos + frota_carretas_unificadas + frota_engates + fallback legado
window.CombAet.construirBaseFrotasUnificada = function(manut, docs, carretasUnif, engates) {
    const A = window.CombAet;
    const st = A.state;
    const resultado = [];
    const resultadoPrancha = [];
    const carretasPranchaUnif = [];
    const cavalosRegistrados = new Set();
    const conjuntosRegistrados = new Set();

    st.placasPranchaSet = new Set();
    st.mapaEngatePorCavalo = new Map();
    st.mapaEngatePorCarretaKey = new Map();

    // 1. Mapa de carretas unificadas ativas (padrão)
    const mapaCarretaPorId = new Map();
    const listaCarretasUnif = (carretasUnif || []).filter(u => !A.statusEhInativo(u)).map(u => {
        const c1 = A.normPlaca(u.placa_1 || u.carreta1 || u.placa_carreta1 || u.placa1);
        const c2 = A.normPlaca(u.placa_2 || u.carreta2 || u.placa_carreta2 || u.placa2);
        const c3 = A.normPlaca(u.placa_3 || u.carreta3 || u.placa_carreta3 || u.placa3);
        const obj = {
            id: u.id,
            filial_id: u.filial_id || 1,
            go: u.numero_go || u.go || u.numero_frota || u.identificacao || "",
            carreta1: c1,
            carreta2: c2,
            carreta3: c3,
            status: u.status_operacional || u.status || "Ativo",
            ativo: u.ativo !== false
        };
        if (u.id !== undefined && u.id !== null) mapaCarretaPorId.set(String(u.id), obj);
        return obj;
    }).filter(u => u.carreta1);

    st.carretasUnificadasPadrao = listaCarretasUnif;

    // 2. Mapa de engates ativos (frota_engates com status ENGATADO)
    (engates || []).forEach(e => {
        if (e.data_desengate || A.statusEhInativo(e)) return;
        const stEng = String(e.status || "").toUpperCase();
        if (stEng && stEng !== "ENGATADO" && stEng !== "ATIVO") return;

        const placaCav = A.normPlaca(e.cavalo_placa || e.placa_cavalo || e.cavalo);
        if (!placaCav) return;

        let c1 = A.normPlaca(e.compartimento_1 || e.carreta1 || e.placa_carreta1 || e.placa_1);
        let c2 = A.normPlaca(e.compartimento_2 || e.carreta2 || e.placa_carreta2 || e.placa_2);
        let c3 = A.normPlaca(e.compartimento_3 || e.carreta3 || e.placa_carreta3 || e.placa_3);
        let go = e.numero_go || e.go || "";

        const idCarreta = e.carreta_unificada_id || e.carreta_id || e.conjunto_id;
        if (idCarreta && mapaCarretaPorId.has(String(idCarreta))) {
            const ref = mapaCarretaPorId.get(String(idCarreta));
            if (!c1) c1 = ref.carreta1;
            if (!c2) c2 = ref.carreta2;
            if (!c3) c3 = ref.carreta3;
            if (!go) go = ref.go;
        }

        const engInfo = {
            id: e.id,
            filial_id: e.filial_id || null,
            cavalo_placa: placaCav,
            carreta_unificada_id: idCarreta || null,
            go,
            carreta1: c1,
            carreta2: c2,
            carreta3: c3,
            modalidade: e.modalidade || ""
        };
        st.mapaEngatePorCavalo.set(placaCav, engInfo);
        if (c1) {
            st.mapaEngatePorCarretaKey.set(A.chaveConjuntoOrdenada(c1, c2, c3), engInfo);
        }
    });

    // 3. Cavalos e Pranchas cadastrados em frotas_documentos
    const pranchasCavaloRegistradas = new Set();
    const pranchasCarretaRegistradas = new Set();

    (docs || []).forEach(d => {
        if (A.statusEhInativo(d)) return;
        const placa = A.normPlaca(d.placa);
        if (placa.length < 7) return;

        const tipo = String(d.tipo_veiculo || d.categoria || d.tipo || "").toUpperCase();
        const fid = d.filial_id || 1;

        // 3A. Categoria PRANCHA (isolada exclusivamente para o modo Prancha)
        if (tipo.includes("PRANCHA")) {
            st.placasPranchaSet.add(placa);
            const papel = classificarVeiculoCategoriaPrancha(d);
            const numFrota = d.apelido || d.numero_frota || d.frota || "";
            const numGo = d.numero_go || d.apelido || "";

            if (papel === "CAVALO" || papel === "AMBOS") {
                const chaveCavP = `${fid}_${placa}`;
                if (!pranchasCavaloRegistradas.has(chaveCavP)) {
                    pranchasCavaloRegistradas.add(chaveCavP);
                    const eng = st.mapaEngatePorCavalo.get(placa);
                    resultadoPrancha.push({
                        filial_id: fid,
                        numero_frota: numFrota || numGo || "",
                        frota: numFrota || numGo || "",
                        categoria: "PRANCHA",
                        tipo_veiculo: "Prancha",
                        marca_modelo: d.marca_modelo || "",
                        status: d.status_operacional || d.status || "Ativo",
                        ativo: d.ativo !== false,
                        eh_prancha: true,
                        cavalo: placa,
                        go: eng?.go || "",
                        carreta1: eng?.carreta1 || "",
                        carreta2: "",
                        carreta3: ""
                    });
                }
            }

            if (papel === "CARRETA" || papel === "AMBOS") {
                const chaveCarP = `${fid}_${placa}`;
                if (!pranchasCarretaRegistradas.has(chaveCarP)) {
                    pranchasCarretaRegistradas.add(chaveCarP);
                    resultadoPrancha.push({
                        filial_id: fid,
                        numero_frota: numGo || numFrota || "",
                        frota: numGo || numFrota || "",
                        categoria: "PRANCHA",
                        tipo_veiculo: "Prancha",
                        marca_modelo: d.marca_modelo || "",
                        status: d.status_operacional || d.status || "Ativo",
                        ativo: d.ativo !== false,
                        eh_prancha: true,
                        cavalo: "",
                        go: numGo || placa,
                        carreta1: placa,
                        carreta2: "",
                        carreta3: ""
                    });
                    carretasPranchaUnif.push({
                        id: d.id,
                        filial_id: fid,
                        go: numGo || placa,
                        carreta1: placa,
                        carreta2: "",
                        carreta3: "",
                        status: d.status_operacional || d.status || "Ativo",
                        ativo: d.ativo !== false
                    });
                }
            }
            return;
        }

        // 3B. Modo Padrão (Tritrem / Bitrem)
        const ehCavaloExplicito = tipo.includes("CAVALO") || tipo.includes("TRATOR") || tipo.includes("CAMINH");
        if (!ehCavaloExplicito && A.categoriaEhNaoCavalo(tipo)) return;
        if (!ehCavaloExplicito && !tipo) return;

        const eng = st.mapaEngatePorCavalo.get(placa);
        const fidCav = d.filial_id || eng?.filial_id || 1;
        const chaveCav = `${fidCav}_${placa}`;
        if (cavalosRegistrados.has(chaveCav)) return;
        cavalosRegistrados.add(chaveCav);

        const numFrota = d.apelido || d.numero_frota || d.frota || "";
        const item = {
            filial_id: fidCav,
            numero_frota: numFrota,
            frota: numFrota,
            categoria: tipo || "CAVALO MECANICO",
            tipo_veiculo: d.tipo_veiculo || "CAVALO MECANICO",
            marca_modelo: d.marca_modelo || "",
            status: d.status_operacional || d.status || "Ativo",
            ativo: d.ativo !== false,
            cavalo: placa,
            go: eng?.go || "",
            carreta1: eng?.carreta1 || "",
            carreta2: eng?.carreta2 || "",
            carreta3: eng?.carreta3 || ""
        };

        if (item.carreta1) {
            conjuntosRegistrados.add(`${fidCav}_${A.chaveConjunto(item.carreta1, item.carreta2, item.carreta3)}`);
        }
        resultado.push(item);
    });

    st.pranchasBase = resultadoPrancha;
    st.carretasUnificadasPrancha = carretasPranchaUnif;
    st.carretasUnificadas = A.ehModoPrancha() ? st.carretasUnificadasPrancha : st.carretasUnificadasPadrao;

    // 4. Conjuntos de carretas de frota_carretas_unificadas (modo Padrão)
    listaCarretasUnif.forEach(u => {
        const fid = u.filial_id || 1;
        const chaveConj = `${fid}_${A.chaveConjunto(u.carreta1, u.carreta2, u.carreta3)}`;
        if (conjuntosRegistrados.has(chaveConj)) return;
        conjuntosRegistrados.add(chaveConj);

        resultado.push({
            filial_id: fid,
            numero_frota: u.go || "",
            frota: u.go || "",
            categoria: "CARRETA",
            tipo_veiculo: "CARRETA",
            status: u.status || "Ativo",
            ativo: u.ativo !== false,
            cavalo: "",
            go: u.go || "",
            carreta1: u.carreta1,
            carreta2: u.carreta2,
            carreta3: u.carreta3
        });
    });

    // 5. Fallback legado: frotas_manutencao
    (manut || []).forEach(f => {
        if (A.statusEhInativo(f)) return;
        const fid = f.filial_id || 1;
        const placaCav = A.normPlaca(f.cavalo);
        const c1 = A.normPlaca(f.carreta1);
        const c2 = A.normPlaca(f.carreta2);
        const c3 = A.normPlaca(f.carreta3);

        if (placaCav.length >= 7 && !A.categoriaEhNaoCavalo(f.categoria)) {
            const chaveCav = `${fid}_${placaCav}`;
            if (!cavalosRegistrados.has(chaveCav)) {
                cavalosRegistrados.add(chaveCav);
                resultado.push(f);
                if (c1) conjuntosRegistrados.add(`${fid}_${A.chaveConjunto(c1, c2, c3)}`);
            }
        } else if (c1) {
            const chaveConj = `${fid}_${A.chaveConjunto(c1, c2, c3)}`;
            if (!conjuntosRegistrados.has(chaveConj)) {
                conjuntosRegistrados.add(chaveConj);
                resultado.push(f);
            }
        }
    });

    return resultado;
};

window.CombAet.montarMapasAuxiliares = function(filiais) {
    const A = window.CombAet;
    const st = A.state;
    st.filiais = filiais || [];
    st.mapaFiliais = {};
    st.filiais.forEach(f => { st.mapaFiliais[f.id] = f.nome; });

    if (!A.isUsuarioGlobal() && window.currentUser && window.currentUser.filial_id) {
        const fid = window.currentUser.filial_id;
        if (!st.mapaFiliais[fid]) {
            st.mapaFiliais[fid] = (window.currentUser.filiais && window.currentUser.filiais.nome) || `Filial ${fid}`;
        }
    }

    st.mapaCRLVPorPlaca = new Map();
    st.documentosCRLV.forEach(d => {
        const p = A.normPlaca(d.placa);
        if (p && !st.mapaCRLVPorPlaca.has(p)) {
            st.mapaCRLVPorPlaca.set(p, d);
        }
    });

    st.mapaAetsPorCavalo = new Map();
    st.licencasAET.forEach(a => {
        const p = A.normPlaca(a.placa_cavalo);
        if (!p) return;
        if (!st.mapaAetsPorCavalo.has(p)) st.mapaAetsPorCavalo.set(p, []);
        st.mapaAetsPorCavalo.get(p).push(a);
    });

    st.mapaTaraConhecida = new Map();
    const registrarTara = (placa, tara) => {
        const p = A.normPlaca(placa);
        const kg = A.parseTaraKg(tara);
        if (p && kg !== "") st.mapaTaraConhecida.set(p, kg);
    };

    st.documentosCRLV.forEach(d => {
        if (d.tara !== undefined && d.tara !== null && d.tara !== "") {
            registrarTara(d.placa, d.tara);
        }
    });

    st.licencasAET.forEach(a => {
        if (a.tipo === "FEDERAL") {
            registrarTara(a.placa_cavalo, a.tara);
            A.safeParseArray(a.unidades_complementares).forEach(u => registrarTara(u.placa, u.tara));
            A.safeParseArray(a.carretas_complementares).forEach(c => registrarTara(c.placa, c.tara));
        }
    });

    st.combinacoesSalvas.forEach(c => {
        registrarTara(c.cavalo_placa, c.cavalo_tara);
        if (c.composicao_principal) {
            registrarTara(c.composicao_principal.carreta1?.placa, c.composicao_principal.carreta1?.tara);
            registrarTara(c.composicao_principal.carreta2?.placa, c.composicao_principal.carreta2?.tara);
            registrarTara(c.composicao_principal.carreta3?.placa, c.composicao_principal.carreta3?.tara);
        }
        (c.composicoes_complementares || []).forEach(comp => {
            registrarTara(comp.carreta1?.placa, comp.carreta1?.tara);
            registrarTara(comp.carreta2?.placa, comp.carreta2?.tara);
            registrarTara(comp.carreta3?.placa, comp.carreta3?.tara);
        });
    });
};

window.CombAet.popularSelectsFilial = function(filiais) {
    const A = window.CombAet;
    const isGlobal = A.isUsuarioGlobal();
    const selFiltro = document.getElementById("filtroFilialAetComb");
    const selDiag = document.getElementById("diagFilialSelect");
    const badgeOp = document.getElementById("badgeOperacaoLogada");
    const selForm = document.getElementById("combFilialSelect");
    const selSim = document.getElementById("simFilialSelect");

    const preencherFiltro = (sel) => {
        if (!sel) return;
        if (isGlobal) {
            sel.style.display = "inline-block";
            sel.disabled = false;
            sel.innerHTML = '<option value="TODAS">Todas as Operações (Filiais)</option>' +
                filiais.map(f => `<option value="${f.id}">${f.nome}</option>`).join("");
        } else if (window.currentUser && window.currentUser.filial_id) {
            const fid = window.currentUser.filial_id;
            sel.innerHTML = `<option value="${fid}" selected>${A.obterNomeOperacaoFilial(fid)}</option>`;
            sel.disabled = true;
        }
    };

    preencherFiltro(selDiag);

    if (selFiltro) {
        if (isGlobal) {
            selFiltro.style.display = "inline-block";
            selFiltro.innerHTML = '<option value="TODAS">Todas as Operações (Filiais)</option>' +
                filiais.map(f => `<option value="${f.id}">${f.nome}</option>`).join("");
            if (badgeOp) badgeOp.style.display = "none";
        } else {
            selFiltro.style.display = "none";
            if (badgeOp) {
                badgeOp.innerHTML = `<i class="fas fa-building" style="margin-right:6px;"></i> Operação: <strong>${A.obterNomeOperacaoFilial()}</strong>`;
                badgeOp.style.display = "inline-flex";
            }
        }
    }

    const preencherSelectUnico = (sel) => {
        if (!sel) return;
        if (isGlobal) {
            sel.disabled = false;
            sel.innerHTML = filiais.map(f => `<option value="${f.id}">${f.nome}</option>`).join("");
            if (window.currentUser && window.currentUser.filial_id) {
                sel.value = window.currentUser.filial_id;
            }
        } else if (window.currentUser && window.currentUser.filial_id) {
            const fid = window.currentUser.filial_id;
            sel.innerHTML = `<option value="${fid}" selected>${A.obterNomeOperacaoFilial(fid)}</option>`;
            sel.disabled = true;
        }
    };

    preencherSelectUnico(selForm);
    preencherSelectUnico(selSim);
};

window.CombAet.combinacaoPertenceAoModoAtual = function(c) {
    const A = window.CombAet;
    const st = A.state;
    const placaCav = A.normPlaca(c?.cavalo_placa);
    const ehPrancha = st.placasPranchaSet.has(placaCav);
    return A.ehModoPrancha() ? ehPrancha : !ehPrancha;
};

window.CombAet.atualizarKPIs = function() {
    const A = window.CombAet;
    const st = A.state;
    const combsModo = st.combinacoesSalvas.filter(A.combinacaoPertenceAoModoAtual);
    const totalCavalos = combsModo.length;
    const totalPrincipais = combsModo.filter(c => c.composicao_principal && c.composicao_principal.carreta1?.placa).length;
    const totalComp = combsModo.reduce((acc, c) => acc + (Array.isArray(c.composicoes_complementares) ? c.composicoes_complementares.length : 0), 0);

    const setTxt = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
    setTxt("kpiAetCavalos", totalCavalos);
    setTxt("kpiAetPrincipais", totalPrincipais);
    setTxt("kpiAetComplementares", totalComp);
    setTxt("badgeCountRascunhos", st.rascunhosSalvos.length);

    if (st.ultimoDiagnostico && st.ultimoDiagnostico.resumo) {
        const r = st.ultimoDiagnostico.resumo;
        setTxt("kpiAetSemNenhuma", r.semAetNenhuma ?? 0);
        setTxt("kpiAetSolicitar", r.comAetSolicitar ?? 0);
        setTxt("kpiCarretasSemPrincipal", r.carretasOrfas ?? 0);
        setTxt("badgeCountDiagPendencias", (r.comAetSolicitar ?? 0) + (r.carretasOrfas ?? 0));
    }
};

window.alternarModoCombinacoesAET = function(modo) {
    const A = window.CombAet;
    const st = A.state;
    st.modoOperacao = modo === "PRANCHA" ? "PRANCHA" : "PADRAO";
    st.carretasUnificadas = A.ehModoPrancha() ? st.carretasUnificadasPrancha : st.carretasUnificadasPadrao;
    st.complementaresSelecionadas = [];
    st.simCavalosMarcados = null;
    st.simCarretasMarcadas = null;

    const btnPadrao = document.getElementById("btnModoAetPadrao");
    const btnPrancha = document.getElementById("btnModoAetPrancha");
    const badgeAviso = document.getElementById("badgeAvisoModoPrancha");

    if (btnPadrao) btnPadrao.classList.toggle("active", !A.ehModoPrancha());
    if (btnPrancha) btnPrancha.classList.toggle("active-prancha", A.ehModoPrancha());
    if (badgeAviso) badgeAviso.style.display = A.ehModoPrancha() ? "inline-flex" : "none";

    if (typeof window.onMudarFilialCombAET === "function") window.onMudarFilialCombAET();
    if (typeof window.renderizarDiagnosticoAET === "function") window.renderizarDiagnosticoAET();
    if (typeof window.renderizarListaCombinacoesAET === "function") window.renderizarListaCombinacoesAET();
    if (typeof window.renderizarSimuladorAET === "function") window.renderizarSimuladorAET();
    A.atualizarKPIs();
};

window.CombAet.carregarTudo = async function() {
    const A = window.CombAet;
    const st = A.state;
    try {
        const isGlobal = A.isUsuarioGlobal();
        const [filiais, combs, rascunhos, manut, docs, aets, carretasUnif, engates] = await Promise.all([
            isGlobal && typeof db.getTodasFiliaisAdmin === "function"
                ? db.getTodasFiliaisAdmin()
                : (typeof db.getFiliais === "function" ? db.getFiliais() : Promise.resolve([])),
            typeof db.getCombinacoesAET === "function" ? db.getCombinacoesAET() : Promise.resolve([]),
            typeof db.getCombinacoesAETRascunho === "function" ? db.getCombinacoesAETRascunho() : Promise.resolve([]),
            typeof db.getFrotasManutencaoAtivas === "function" ? db.getFrotasManutencaoAtivas().catch(() => []) : Promise.resolve([]),
            typeof db.getFrotasDocumentos === "function" ? db.getFrotasDocumentos().catch(() => []) : Promise.resolve([]),
            typeof db.getAets === "function" ? db.getAets().catch(() => []) : Promise.resolve([]),
            A.buscarTabelaSegura("frota_carretas_unificadas", db.getFrotaCarretasUnificadas || db.getCarretasUnificadas, q => q.order("numero_go", { ascending: true })),
            A.buscarTabelaSegura("frota_engates", db.getFrotaEngates || db.getEngatesAtivos, q => q.eq("status", "ENGATADO"))
        ]);

        st.combinacoesSalvas = combs || [];
        st.rascunhosSalvos = rascunhos || [];
        st.documentosCRLV = docs || [];
        st.licencasAET = aets || [];
        st.engatesAtivos = engates || [];
        st.frotasBase = A.construirBaseFrotasUnificada(manut || [], st.documentosCRLV, carretasUnif, st.engatesAtivos);

        A.montarMapasAuxiliares(filiais || []);
        A.popularSelectsFilial(filiais || []);

        if (typeof window.onMudarFilialCombAET === "function") window.onMudarFilialCombAET();
        if (typeof window.inicializarDiagnosticoAET === "function") window.inicializarDiagnosticoAET();
        A.atualizarKPIs();
        if (typeof window.renderizarListaCombinacoesAET === "function") window.renderizarListaCombinacoesAET();
        if (typeof window.renderizarSimuladorAET === "function") window.renderizarSimuladorAET();
    } catch (err) {
        console.error("Erro ao inicializar Combinações AET:", err);
    }
};

window.alternarAbaCombinacoesAET = function(aba) {
    const mapa = {
        diagnostico: { btn: "btnTabAetDiagnostico", div: "abaAetDiagnostico" },
        lista:       { btn: "btnTabAetLista",       div: "abaAetLista" },
        editor:      { btn: "btnTabAetEditor",      div: "abaAetEditor" },
        simulador:   { btn: "btnTabAetSimulador",   div: "abaAetSimulador" }
    };

    Object.values(mapa).forEach(({ btn, div }) => {
        const b = document.getElementById(btn);
        const d = document.getElementById(div);
        if (b) b.classList.remove("active");
        if (d) d.classList.add("aet-hidden");
    });

    const alvo = mapa[aba] || mapa.diagnostico;
    document.getElementById(alvo.btn)?.classList.add("active");
    document.getElementById(alvo.div)?.classList.remove("aet-hidden");

    if (aba === "diagnostico" && typeof window.renderizarDiagnosticoAET === "function") {
        window.renderizarDiagnosticoAET();
    } else if (aba === "lista" && typeof window.renderizarListaCombinacoesAET === "function") {
        window.renderizarListaCombinacoesAET();
    } else if (aba === "editor" && typeof window.onMudarFilialCombAET === "function") {
        window.onMudarFilialCombAET();
    } else if (aba === "simulador" && typeof window.renderizarSimuladorAET === "function") {
        window.renderizarSimuladorAET();
    }
};

window.initFrotaCombinacoesAET = async function() {
    await window.CombAet.carregarTudo();
};