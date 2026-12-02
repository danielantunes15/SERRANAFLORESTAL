/* =========================================================
   MÓDULO: COMBINAÇÕES AET (CAVALO + PRINCIPAL + COMPLEMENTARES)
   - Integrado com Cadastro Frota (frotas_manutencao)
   - Integrado com Licenças AET (aet_licencas: Federal e Estadual)
   - Operação exibe automaticamente a Filial logada/selecionada
   - Simulador / Rascunho em 2 passos (frotas_combinacoes_aet_rascunho):
       Passo 1: Conectar Cavalos às Carretas Principais (por GO)
       Passo 2: Selecionar Carretas e distribuir 10, 15, 20 ou 30 complementares
   - Exportação moderna em ExcelJS (.xlsx) com bordas, cores e mesclagens
   - Exportação em lote de CRLV (.zip) das placas relacionadas no rascunho
   ========================================================= */

window.initFrotaCombinacoesAET = async function() {
    let combinacoesSalvas = [];
    let rascunhosSalvos = [];
    let frotasManutencao = [];
    let documentosCRLV = [];
    let licencasAET = [];
    let mapaFiliais = {};
    let mapaCRLVPorPlaca = new Map();
    let mapaTaraConhecida = new Map();
    let mapaAetsPorCavalo = new Map();

    // Estado atual do editor
    let complementaresSelecionadas = []; // Array de { key, go, comprimento, carreta1, carreta2, carreta3 }

    // Estado de seleção do Simulador (preserva o que o usuário marca/desmarca)
    let simCavalosMarcados = null;  // Set de placas marcadas no Passo 1
    let simCarretasMarcadas = null; // Set de keys marcadas no Passo 2

    const normPlaca = (p) => (p || "").toUpperCase().replace(/[^A-Z0-9]/g, "").trim();

    function safeParseArray(val) {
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
    }

    function parseTaraKg(valor) {
        if (valor === null || valor === undefined || valor === "") return "";
        const str = String(valor).trim().replace(",", ".");
        const num = parseFloat(str);
        if (isNaN(num)) return "";
        if (num > 0 && num < 50) return Math.round(num * 1000);
        return Math.round(num);
    }

    function parseComprimentoNum(valor) {
        if (!valor) return 28.20;
        const num = parseFloat(String(valor).replace(",", "."));
        return isNaN(num) ? 28.20 : num;
    }

    function isUsuarioGlobal() {
        return !!(window.currentUser && (
            window.currentUser.role === 'SuperAdmin' ||
            window.currentUser.filial_id === null ||
            window.currentUser.is_global_session === true
        ));
    }

    function obterNomeOperacaoFilial(filialId) {
        const fid = filialId || (window.currentUser && window.currentUser.filial_id);
        if (fid && mapaFiliais[fid]) return mapaFiliais[fid];
        if (window.currentUser && window.currentUser.filiais && window.currentUser.filiais.nome) {
            return window.currentUser.filiais.nome;
        }
        return fid ? `Filial ${fid}` : "Matriz";
    }

    function ehCavaloElegivel(f) {
        const cat = (f.categoria || "").toUpperCase();
        if (cat === "GRUA" || cat === "CARRETA" || cat === "FROTA LEVE" || cat === "COMBOIO") return false;
        const p = normPlaca(f.cavalo);
        return p.length >= 7;
    }

    // =====================================================
    // INICIALIZAÇÃO E CARREGAMENTO
    // =====================================================
    async function carregarTudo() {
        try {
            const isGlobal = isUsuarioGlobal();
            const [filiais, combs, rascunhos, manut, docs, aets] = await Promise.all([
                isGlobal && typeof db.getTodasFiliaisAdmin === "function"
                    ? db.getTodasFiliaisAdmin()
                    : (typeof db.getFiliais === "function" ? db.getFiliais() : Promise.resolve([])),
                typeof db.getCombinacoesAET === "function" ? db.getCombinacoesAET() : Promise.resolve([]),
                typeof db.getCombinacoesAETRascunho === "function" ? db.getCombinacoesAETRascunho() : Promise.resolve([]),
                typeof db.getFrotasManutencaoAtivas === "function" ? db.getFrotasManutencaoAtivas() : Promise.resolve([]),
                typeof db.getFrotasDocumentos === "function" ? db.getFrotasDocumentos() : Promise.resolve([]),
                typeof db.getAets === "function" ? db.getAets().catch(() => []) : Promise.resolve([])
            ]);

            combinacoesSalvas = combs || [];
            rascunhosSalvos = rascunhos || [];
            frotasManutencao = manut || [];
            documentosCRLV = docs || [];
            licencasAET = aets || [];

            montarMapasAuxiliares(filiais || []);
            popularSelectsFilial(filiais || []);
            window.onMudarFilialCombAET();
            atualizarKPIs();
            window.renderizarListaCombinacoesAET();
            window.renderizarSimuladorAET();
        } catch (err) {
            console.error("Erro ao inicializar Combinações AET:", err);
        }
    }

    function montarMapasAuxiliares(filiais) {
        mapaFiliais = {};
        filiais.forEach(f => { mapaFiliais[f.id] = f.nome; });

        if (!isUsuarioGlobal() && window.currentUser && window.currentUser.filial_id) {
            const fid = window.currentUser.filial_id;
            if (!mapaFiliais[fid]) {
                mapaFiliais[fid] = (window.currentUser.filiais && window.currentUser.filiais.nome) || `Filial ${fid}`;
            }
        }

        mapaCRLVPorPlaca = new Map();
        documentosCRLV.forEach(d => {
            const p = normPlaca(d.placa);
            if (p && !mapaCRLVPorPlaca.has(p)) {
                mapaCRLVPorPlaca.set(p, d);
            }
        });

        mapaAetsPorCavalo = new Map();
        licencasAET.forEach(a => {
            const p = normPlaca(a.placa_cavalo);
            if (!p) return;
            if (!mapaAetsPorCavalo.has(p)) mapaAetsPorCavalo.set(p, []);
            mapaAetsPorCavalo.get(p).push(a);
        });

        mapaTaraConhecida = new Map();
        const registrarTara = (placa, tara) => {
            const p = normPlaca(placa);
            const kg = parseTaraKg(tara);
            if (p && kg !== "") {
                mapaTaraConhecida.set(p, kg);
            }
        };

        licencasAET.forEach(a => {
            if (a.tipo === "FEDERAL") {
                registrarTara(a.placa_cavalo, a.tara);
                safeParseArray(a.unidades_complementares).forEach(u => registrarTara(u.placa, u.tara));
                safeParseArray(a.carretas_complementares).forEach(c => registrarTara(c.placa, c.tara));
            }
        });

        combinacoesSalvas.forEach(c => {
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
    }

    function popularSelectsFilial(filiais) {
        const selFiltro = document.getElementById("filtroFilialAetComb");
        const badgeOp = document.getElementById("badgeOperacaoLogada");
        const selForm = document.getElementById("combFilialSelect");
        const selSim = document.getElementById("simFilialSelect");
        const isGlobal = isUsuarioGlobal();

        if (selFiltro) {
            if (isGlobal) {
                selFiltro.style.display = "inline-block";
                selFiltro.innerHTML = '<option value="TODAS">Todas as Operações (Filiais)</option>' +
                    filiais.map(f => `<option value="${f.id}">${f.nome}</option>`).join("");
                if (badgeOp) badgeOp.style.display = "none";
            } else {
                selFiltro.style.display = "none";
                if (badgeOp) {
                    badgeOp.innerHTML = `<i class="fas fa-building" style="margin-right:6px;"></i> Operação: <strong>${obterNomeOperacaoFilial()}</strong>`;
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
                sel.innerHTML = `<option value="${fid}" selected>${obterNomeOperacaoFilial(fid)}</option>`;
                sel.disabled = true;
            }
        };

        preencherSelectUnico(selForm);
        preencherSelectUnico(selSim);
    }

    function atualizarKPIs() {
        const totalCavalos = combinacoesSalvas.length;
        const totalPrincipais = combinacoesSalvas.filter(c => c.composicao_principal && c.composicao_principal.carreta1?.placa).length;
        const totalComp = combinacoesSalvas.reduce((acc, c) => acc + (Array.isArray(c.composicoes_complementares) ? c.composicoes_complementares.length : 0), 0);

        const placasConfiguradas = new Set(combinacoesSalvas.map(c => normPlaca(c.cavalo_placa)));
        const cavalosElegiveis = new Set(frotasManutencao.filter(ehCavaloElegivel).map(f => normPlaca(f.cavalo)));
        let semComb = 0;
        cavalosElegiveis.forEach(p => { if (!placasConfiguradas.has(p)) semComb++; });

        const setTxt = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
        setTxt("kpiAetCavalos", totalCavalos);
        setTxt("kpiAetPrincipais", totalPrincipais);
        setTxt("kpiAetComplementares", totalComp);
        setTxt("kpiAetSemComb", semComb);
        setTxt("badgeCountRascunhos", rascunhosSalvos.length);
    }

    // =====================================================
    // EXTRAÇÃO DE COMPOSIÇÃO A PARTIR DE UMA LICENÇA AET
    // =====================================================
    function extrairDadosDeLicencaAET(aet) {
        const placaCavalo = normPlaca(aet.placa_cavalo);
        const comprimento = parseComprimentoNum(aet.comprimento);

        const cavalo = {
            placa: placaCavalo,
            chassi: (aet.chassi || mapaCRLVPorPlaca.get(placaCavalo)?.chassi || "").toUpperCase(),
            tara: parseTaraKg(aet.tara) !== "" ? parseTaraKg(aet.tara) : (mapaTaraConhecida.get(placaCavalo) ?? "")
        };

        const metaAetPorPlaca = new Map();
        const registrarMeta = (obj) => {
            if (!obj || !obj.placa) return;
            const p = normPlaca(obj.placa);
            if (!p) return;
            metaAetPorPlaca.set(p, {
                chassi: (obj.chassi || "").toUpperCase(),
                tara: parseTaraKg(obj.tara)
            });
        };

        let principalPlacas = [];
        let extrasPlacas = [];

        if (aet.tipo === "FEDERAL") {
            const uComps = safeParseArray(aet.unidades_complementares);
            const cComps = safeParseArray(aet.carretas_complementares);
            uComps.forEach(registrarMeta);
            cComps.forEach(registrarMeta);

            principalPlacas = uComps.map(u => normPlaca(u.placa)).filter(Boolean).slice(0, 3);
            const setPrin = new Set(principalPlacas);
            extrasPlacas = cComps.map(c => normPlaca(c.placa)).filter(p => p && !setPrin.has(p));
        } else {
            principalPlacas = [aet.placa_reb1, aet.placa_reb2, aet.placa_reb3].map(normPlaca).filter(Boolean);
            const setPrin = new Set(principalPlacas);
            extrasPlacas = safeParseArray(aet.placas_adicionais).map(normPlaca).filter(p => p && !setPrin.has(p));
        }

        const montarCarreta = (placa) => {
            if (!placa) return { placa: "", chassi: "", tara: "" };
            const meta = metaAetPorPlaca.get(placa);
            return criarObjCarreta(placa, meta?.chassi || "", meta?.tara !== undefined ? meta.tara : "");
        };

        const principal = {
            comprimento,
            carreta1: montarCarreta(principalPlacas[0]),
            carreta2: montarCarreta(principalPlacas[1]),
            carreta3: montarCarreta(principalPlacas[2])
        };

        const setExtrasRestantes = new Set(extrasPlacas);
        const complementares = [];

        frotasManutencao.forEach(f => {
            const c1 = normPlaca(f.carreta1);
            const c2 = normPlaca(f.carreta2);
            const c3 = normPlaca(f.carreta3);
            if (!c1) return;

            const trio = [c1, c2, c3].filter(Boolean);
            const todasNoExtra = trio.length > 0 && trio.every(p => setExtrasRestantes.has(p));
            if (todasNoExtra) {
                trio.forEach(p => setExtrasRestantes.delete(p));
                complementares.push({
                    key: chaveConjunto(c1, c2, c3),
                    go: f.go || "",
                    comprimento,
                    carreta1: montarCarreta(c1),
                    carreta2: montarCarreta(c2),
                    carreta3: montarCarreta(c3)
                });
            }
        });

        const sobras = Array.from(setExtrasRestantes);
        for (let i = 0; i < sobras.length; i += 3) {
            const p1 = sobras[i] || "";
            const p2 = sobras[i + 1] || "";
            const p3 = sobras[i + 2] || "";
            complementares.push({
                key: chaveConjunto(p1, p2, p3),
                go: "",
                comprimento,
                carreta1: montarCarreta(p1),
                carreta2: montarCarreta(p2),
                carreta3: montarCarreta(p3)
            });
        }

        return { cavalo, comprimento, principal, complementares };
    }

    // =====================================================
    // NAVEGAÇÃO ENTRE ABAS
    // =====================================================
    window.alternarAbaCombinacoesAET = function(aba) {
        const btnLista = document.getElementById("btnTabAetLista");
        const btnEditor = document.getElementById("btnTabAetEditor");
        const btnSim = document.getElementById("btnTabAetSimulador");
        const divLista = document.getElementById("abaAetLista");
        const divEditor = document.getElementById("abaAetEditor");
        const divSim = document.getElementById("abaAetSimulador");

        [btnLista, btnEditor, btnSim].forEach(b => b && b.classList.remove("active"));
        [divLista, divEditor, divSim].forEach(d => d && d.classList.add("aet-hidden"));

        if (aba === "lista") {
            if (btnLista) btnLista.classList.add("active");
            if (divLista) divLista.classList.remove("aet-hidden");
            window.renderizarListaCombinacoesAET();
        } else if (aba === "editor") {
            if (btnEditor) btnEditor.classList.add("active");
            if (divEditor) divEditor.classList.remove("aet-hidden");
            window.onMudarFilialCombAET();
        } else if (aba === "simulador") {
            if (btnSim) btnSim.classList.add("active");
            if (divSim) divSim.classList.remove("aet-hidden");
            window.renderizarSimuladorAET();
        }
    };

    // =====================================================
    // ABA 1: LISTAGEM DE COMBINAÇÕES + SUGESTÕES
    // =====================================================
    function obterCombinacoesFiltradas() {
        const isGlobal = isUsuarioGlobal();
        const filtroFilial = isGlobal ? (document.getElementById("filtroFilialAetComb")?.value || "TODAS") : String(window.currentUser?.filial_id || "TODAS");
        const busca = (document.getElementById("buscaAetComb")?.value || "").toLowerCase().trim();

        return combinacoesSalvas.filter(c => {
            if (filtroFilial !== "TODAS" && String(c.filial_id) !== String(filtroFilial)) return false;
            if (busca) {
                const texto = JSON.stringify(c).toLowerCase();
                if (!texto.includes(busca)) return false;
            }
            return true;
        });
    }

    function obterSugestoesCadastroFrota() {
        const isGlobal = isUsuarioGlobal();
        const filtroFilial = isGlobal ? (document.getElementById("filtroFilialAetComb")?.value || "TODAS") : String(window.currentUser?.filial_id || "TODAS");
        const busca = (document.getElementById("buscaAetComb")?.value || "").toLowerCase().trim();

        const chavesSalvas = new Set(combinacoesSalvas.map(c => `${c.filial_id || 1}_${normPlaca(c.cavalo_placa)}`));

        return frotasManutencao.filter(f => {
            if (!ehCavaloElegivel(f)) return false;
            if (filtroFilial !== "TODAS" && String(f.filial_id) !== String(filtroFilial)) return false;

            const chave = `${f.filial_id || 1}_${normPlaca(f.cavalo)}`;
            if (chavesSalvas.has(chave)) return false;

            if (busca) {
                const texto = `${f.numero_frota || ""} ${f.frota || ""} ${f.cavalo || ""} ${f.go || ""} ${f.carreta1 || ""} ${f.carreta2 || ""} ${f.carreta3 || ""}`.toLowerCase();
                if (!texto.includes(busca)) return false;
            }
            return true;
        });
    }

    window.renderizarListaCombinacoesAET = function() {
        const container = document.getElementById("containerListaCombinacoesAET");
        if (!container) return;

        const lista = obterCombinacoesFiltradas();
        const sugestoes = obterSugestoesCadastroFrota();

        const formatCarretaCell = (car) => {
            if (!car || !car.placa) return '<span style="color:#64748b;">-</span>';
            return `
                <strong style="color:#fff;">${car.placa}</strong>
                <div style="font-size: 0.74rem; color: #94a3b8; font-family: monospace;">${car.chassi || "Sem chassi"}</div>
                <div style="font-size: 0.74rem; color: #60a5fa;">Tara: ${car.tara || "-"}</div>
            `;
        };

        let htmlSalvas = "";
        if (lista.length > 0) {
            htmlSalvas = lista.map(c => {
                const nomeFilial = obterNomeOperacaoFilial(c.filial_id);
                const p = c.composicao_principal || {};
                const comps = Array.isArray(c.composicoes_complementares) ? c.composicoes_complementares : [];

                const linhaPrincipal = `
                    <tr style="background: rgba(16, 185, 129, 0.06);">
                        <td><span class="aet-badge-principal"><i class="fas fa-star"></i> Principal</span></td>
                        <td><strong>${Number(p.comprimento || c.comprimento || 28.20).toFixed(2)} m</strong></td>
                        <td>${formatCarretaCell(p.carreta1)}</td>
                        <td>${formatCarretaCell(p.carreta2)}</td>
                        <td>${formatCarretaCell(p.carreta3)}</td>
                    </tr>
                `;

                const linhasComp = comps.map((item, idx) => `
                    <tr>
                        <td><span class="aet-badge-comp">Complementar ${idx + 1}</span></td>
                        <td>${Number(item.comprimento || c.comprimento || 28.20).toFixed(2)} m</td>
                        <td>${formatCarretaCell(item.carreta1)}</td>
                        <td>${formatCarretaCell(item.carreta2)}</td>
                        <td>${formatCarretaCell(item.carreta3)}</td>
                    </tr>
                `).join("");

                return `
                    <div class="aet-cavalo-card">
                        <div class="aet-cavalo-header">
                            <div class="aet-cavalo-meta">
                                <span class="aet-badge-frota">Frota ${c.numero_frota || "-"}</span>
                                <span class="badge-filial" style="color: #fbbf24;">Op: ${nomeFilial}</span>
                                <strong style="color: #fff; font-size: 1.05rem;">
                                    <i class="fas fa-truck" style="color: #60a5fa; margin-right: 5px;"></i>${c.cavalo_placa}
                                </strong>
                                <span style="color: #94a3b8; font-size: 0.82rem; font-family: monospace;">Chassi: ${c.cavalo_chassi || "-"}</span>
                                <span style="color: #60a5fa; font-size: 0.82rem; font-weight: 600;">Tara: ${c.cavalo_tara || "-"} kg</span>
                                <span style="color: #cbd5e1; font-size: 0.82rem;">(${comps.length} complementar(es))</span>
                            </div>
                            <div style="display: flex; gap: 6px;">
                                <button class="tabela-acoes-btn btn-pdf" title="Exportar Excel deste Cavalo" onclick="window.exportarCombinacaoUnicaExcel(${c.id})">
                                    <i class="fas fa-file-excel"></i>
                                </button>
                                <button class="tabela-acoes-btn btn-edit" title="Editar Combinação" onclick="window.editarCombinacaoAET(${c.id})">
                                    <i class="fas fa-edit"></i> Editar
                                </button>
                                <button class="tabela-acoes-btn btn-trash" title="Excluir" onclick="window.excluirCombinacaoAET(${c.id}, '${c.cavalo_placa}')">
                                    <i class="fas fa-trash"></i>
                                </button>
                            </div>
                        </div>
                        <div class="table-responsive" style="overflow-x: auto;">
                            <table class="data-table-modern" style="width: 100%; border-collapse: collapse; min-width: 820px;">
                                <thead>
                                    <tr>
                                        <th style="width: 165px;">Composição</th>
                                        <th style="width: 110px;">Comprimento</th>
                                        <th>1ª Carreta Transtora</th>
                                        <th>2ª Carreta Transtora</th>
                                        <th>3ª Carreta Transtora</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    ${linhaPrincipal}
                                    ${linhasComp || '<tr><td colspan="5" style="text-align:center; color:#64748b; font-style:italic; padding: 12px;">Nenhuma composição complementar vinculada.</td></tr>'}
                                </tbody>
                            </table>
                        </div>
                    </div>
                `;
            }).join("");
        }

        let htmlSugestoes = "";
        if (sugestoes.length > 0) {
            const linhasSug = sugestoes.map(f => {
                const nomeFilial = obterNomeOperacaoFilial(f.filial_id || 1);
                const placaCav = normPlaca(f.cavalo);
                const docCav = mapaCRLVPorPlaca.get(placaCav);
                const aetsCav = mapaAetsPorCavalo.get(placaCav) || [];

                const c1 = f.carreta1 ? normPlaca(f.carreta1) : "-";
                const c2 = f.carreta2 ? normPlaca(f.carreta2) : "-";
                const c3 = f.carreta3 ? normPlaca(f.carreta3) : "-";
                const badgeStatus = f.status === "Reserva"
                    ? '<span class="badge-status warn" style="font-size:0.7rem;">Reserva</span>'
                    : '<span class="badge-status ok" style="font-size:0.7rem;">Ativo</span>';

                const badgesAet = aetsCav.length > 0
                    ? `<div style="margin-top:4px; display:flex; gap:4px; flex-wrap:wrap;">${aetsCav.map(a => `<span class="aet-badge-licenca"><i class="fas fa-id-card"></i> AET ${a.tipo}</span>`).join("")}</div>`
                    : "";

                const btnPuxarAet = aetsCav.length > 0
                    ? `<button class="btn-primary-blue" style="padding: 6px 10px; font-size: 0.78rem; background: #7c3aed; margin-right: 5px;" onclick="window.abrirSugestaoDeLicencaAET('${placaCav}', ${f.filial_id || 1})" title="Carregar principal e complementares direto da Licença AET">
                           <i class="fas fa-id-card"></i> Puxar da AET
                       </button>`
                    : "";

                return `
                    <tr>
                        <td><span class="badge-filial" style="color: #fbbf24;">${nomeFilial}</span></td>
                        <td><strong>${f.numero_frota || f.frota || "-"}</strong></td>
                        <td>
                            <strong style="color:#fff;">${placaCav}</strong> ${badgeStatus}
                            <div style="font-size:0.72rem; color:#94a3b8; font-family:monospace;">${docCav?.chassi || "Chassi sem CRLV"}</div>
                            ${badgesAet}
                        </td>
                        <td><strong style="color:#60a5fa;">${f.go || "-"}</strong></td>
                        <td>${c1}</td>
                        <td>${c2}</td>
                        <td>${c3}</td>
                        <td style="text-align: right; white-space: nowrap;">
                            ${btnPuxarAet}
                            <button class="btn-primary-green" style="padding: 6px 10px; font-size: 0.78rem;" onclick="window.abrirSugestaoCadastroFrota('${placaCav}', ${f.filial_id || 1})">
                                <i class="fas fa-magic"></i> Montar
                            </button>
                        </td>
                    </tr>
                `;
            }).join("");

            htmlSugestoes = `
                <div class="content-panel" style="padding: 20px; border: 1px dashed rgba(245, 158, 11, 0.45); margin-top: 10px;">
                    <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px; margin-bottom: 14px;">
                        <div>
                            <h3 style="color: #fbbf24; font-size: 1.05rem; font-weight: 700; margin: 0; display: flex; align-items: center; gap: 8px;">
                                <i class="fas fa-lightbulb"></i> Sugestões do Cadastro Frota & Licenças (${sugestoes.length} pendente(s))
                            </h3>
                            <p style="color: var(--text-secondary); font-size: 0.82rem; margin: 4px 0 0 0;">
                                Use <strong>Puxar da AET</strong> para importar automaticamente principal + complementares da licença lançada, ou <strong>Montar</strong> para partir do engate atual. Nada é salvo sem sua confirmação.
                            </p>
                        </div>
                    </div>
                    <div class="table-responsive" style="overflow-x: auto;">
                        <table class="data-table-modern" style="width: 100%; border-collapse: collapse; min-width: 850px;">
                            <thead>
                                <tr>
                                    <th>Operação (Filial)</th>
                                    <th>Nº Frota</th>
                                    <th>Cavalo / Licenças</th>
                                    <th>Nº GO</th>
                                    <th>1ª Carreta</th>
                                    <th>2ª Carreta</th>
                                    <th>3ª Carreta</th>
                                    <th style="text-align: right;">Ação</th>
                                </tr>
                            </thead>
                            <tbody>${linhasSug}</tbody>
                        </table>
                    </div>
                </div>
            `;
        }

        if (!htmlSalvas && !htmlSugestoes) {
            container.innerHTML = `
                <div class="content-panel" style="padding: 40px; text-align: center; color: var(--text-secondary);">
                    <i class="fas fa-link" style="font-size: 2.8rem; opacity: 0.3; margin-bottom: 12px;"></i>
                    <p style="font-size: 1.05rem; font-weight: 600; margin: 0 0 6px 0;">Nenhuma combinação ou sugestão encontrada.</p>
                    <p style="font-size: 0.85rem; margin: 0;">Clique em <strong>Nova Combinação</strong> para montar manualmente ou use o <strong>Simulador / Rascunho</strong>.</p>
                </div>
            `;
            return;
        }

        container.innerHTML = htmlSalvas + htmlSugestoes;
    };

    window.abrirSugestaoCadastroFrota = function(placaCavalo, filialId) {
        complementaresSelecionadas = [];
        window.alternarAbaCombinacoesAET("editor");

        const selFilial = document.getElementById("combFilialSelect");
        if (selFilial && filialId) selFilial.value = filialId;
        window.onMudarFilialCombAET();

        const selCav = document.getElementById("combCavaloSelect");
        if (selCav) selCav.value = placaCavalo;
        window.onSelecionarCavaloCombAET(placaCavalo);
        renderizarTabelaCompEdit();
    };

    window.abrirSugestaoDeLicencaAET = function(placaCavalo, filialId) {
        const aetsCav = mapaAetsPorCavalo.get(normPlaca(placaCavalo)) || [];
        if (aetsCav.length === 0) {
            window.abrirSugestaoCadastroFrota(placaCavalo, filialId);
            return;
        }

        const aetEscolhida = aetsCav.find(a => a.tipo === "FEDERAL") || aetsCav[0];

        complementaresSelecionadas = [];
        window.alternarAbaCombinacoesAET("editor");

        const selFilial = document.getElementById("combFilialSelect");
        if (selFilial && filialId) selFilial.value = filialId;
        window.onMudarFilialCombAET();

        aplicarObjetoLicencaNoEditor(aetEscolhida);
    };

    function aplicarObjetoLicencaNoEditor(aet) {
        if (!aet) return;
        const extraido = extrairDadosDeLicencaAET(aet);
        const placaCav = extraido.cavalo.placa;
        const filialId = document.getElementById("combFilialSelect")?.value;
        const itemManut = frotasManutencao.find(f => normPlaca(f.cavalo) === placaCav && (!filialId || String(f.filial_id) === String(filialId)));

        const selCav = document.getElementById("combCavaloSelect");
        if (selCav) selCav.value = placaCav;

        document.getElementById("combCavaloPlaca").value = placaCav;
        document.getElementById("combNumeroFrota").value = itemManut ? (itemManut.numero_frota || itemManut.frota || "") : "";
        document.getElementById("combOperacao").value = obterNomeOperacaoFilial(filialId);
        document.getElementById("combCavaloChassi").value = extraido.cavalo.chassi || "";
        document.getElementById("combCavaloTara").value = extraido.cavalo.tara ?? "";
        document.getElementById("combComprimento").value = Number(extraido.comprimento || 28.20).toFixed(2);

        preencherCamposPrincipal(extraido.principal);

        complementaresSelecionadas = extraido.complementares;
        renderizarTabelaCompEdit();
        window.renderizarChecklistComplementares();

        if (typeof Swal !== "undefined") {
            Swal.fire({
                icon: "info",
                title: `Dados puxados da AET ${aet.tipo}`,
                text: `Nº ${aet.numero_aet}: 1 principal + ${extraido.complementares.length} complementar(es) carregada(s). Revise e clique em Salvar.`,
                timer: 2600,
                showConfirmButton: false,
                background: "#1e293b",
                color: "#f8fafc"
            });
        }
    }

    window.aplicarLicencaAetSelecionada = function() {
        const sel = document.getElementById("combLicencaAetSelect");
        if (!sel || !sel.value) {
            alert("Selecione uma Licença AET na lista ao lado primeiro.");
            return;
        }
        const [tipo, numero] = sel.value.split("|");
        const aet = licencasAET.find(a => a.tipo === tipo && String(a.numero_aet) === String(numero));
        if (!aet) return;
        aplicarObjetoLicencaNoEditor(aet);
    };

    // =====================================================
    // ABA 2: EDITOR (NOVA / EDITAR COMBINAÇÃO)
    // =====================================================
    function obterConjuntosDaFilial(filialId) {
        return frotasManutencao.filter(f => !filialId || String(f.filial_id) === String(filialId));
    }

    function criarObjCarreta(placaBruta, chassiInformado, taraInformada) {
        const placa = normPlaca(placaBruta);
        const doc = mapaCRLVPorPlaca.get(placa);
        const chassi = chassiInformado || (doc ? (doc.chassi || "") : "");
        const tara = (taraInformada !== undefined && taraInformada !== null && taraInformada !== "")
            ? taraInformada
            : (mapaTaraConhecida.has(placa) ? mapaTaraConhecida.get(placa) : "");
        return { placa, chassi, tara };
    }

    function chaveConjunto(c1, c2, c3) {
        return `${normPlaca(c1)}_${normPlaca(c2)}_${normPlaca(c3)}`;
    }

    function popularSelectLicencasEditor(filialId) {
        const selLic = document.getElementById("combLicencaAetSelect");
        if (!selLic) return;

        const aetsFilial = licencasAET.filter(a => !filialId || !a.filial_id || String(a.filial_id) === String(filialId));
        selLic.innerHTML = '<option value="">-- Puxar placas de uma Licença (AET) --</option>' +
            aetsFilial.map(a => {
                const cav = normPlaca(a.placa_cavalo) || "S/Cavalo";
                const val = `${a.tipo}|${a.numero_aet}`;
                return `<option value="${val}">[${a.tipo}] ${cav} — AET ${a.numero_aet}${a.uf ? ` (${a.uf})` : ""}</option>`;
            }).join("");
    }

    window.onMudarFilialCombAET = function() {
        const filialId = document.getElementById("combFilialSelect")?.value;
        const conjuntos = obterConjuntosDaFilial(filialId);

        const inpOp = document.getElementById("combOperacao");
        if (inpOp) inpOp.value = obterNomeOperacaoFilial(filialId);

        popularSelectLicencasEditor(filialId);

        const selCavalo = document.getElementById("combCavaloSelect");
        if (selCavalo) {
            const valorAtual = selCavalo.value;
            const cavalos = conjuntos.filter(ehCavaloElegivel);
            selCavalo.innerHTML = '<option value="">-- Selecione o Cavalo --</option>' +
                cavalos.map(f => {
                    const placa = normPlaca(f.cavalo);
                    const frota = f.numero_frota || f.frota || "-";
                    const jaConfig = combinacoesSalvas.some(c => normPlaca(c.cavalo_placa) === placa && String(c.filial_id) === String(f.filial_id));
                    const temAet = mapaAetsPorCavalo.has(placa) ? " ★AET" : "";
                    return `<option value="${placa}">${placa} | Frota: ${frota}${f.go ? ` | GO: ${f.go}` : ""}${f.status === "Reserva" ? " [RESERVA]" : ""}${temAet}${jaConfig ? " (Já salvo)" : ""}</option>`;
                }).join("");
            if (valorAtual) selCavalo.value = valorAtual;
        }

        const selPrin = document.getElementById("combPrincipalConjuntoSelect");
        if (selPrin) {
            const valorAtualPrin = selPrin.value;
            selPrin.innerHTML = '<option value="">-- Carregar de um conjunto do Cadastro Frota --</option>' +
                conjuntos.filter(f => f.carreta1).map(f => {
                    const key = chaveConjunto(f.carreta1, f.carreta2, f.carreta3);
                    const placas = [f.carreta1, f.carreta2, f.carreta3].filter(Boolean).join(" + ");
                    const origem = (f.categoria || "").toUpperCase() === "CARRETA" ? "Carreta Avulsa" : `Cavalo ${f.cavalo}`;
                    return `<option value="${key}">${f.go ? `${f.go} — ` : ""}${placas} (${origem})</option>`;
                }).join("");
            if (valorAtualPrin) selPrin.value = valorAtualPrin;
        }

        window.renderizarChecklistComplementares();
    };

    window.abrirNovaCombinacaoAET = function() {
        complementaresSelecionadas = [];
        window.alternarAbaCombinacoesAET("editor");

        const filialId = document.getElementById("combFilialSelect")?.value;
        document.getElementById("combCavaloSelect").value = "";
        document.getElementById("combNumeroFrota").value = "";
        document.getElementById("combOperacao").value = obterNomeOperacaoFilial(filialId);
        document.getElementById("combCavaloPlaca").value = "";
        document.getElementById("combCavaloChassi").value = "";
        document.getElementById("combCavaloTara").value = "";
        document.getElementById("combComprimento").value = "28.20";
        document.getElementById("combPrincipalConjuntoSelect").value = "";
        if (document.getElementById("combLicencaAetSelect")) document.getElementById("combLicencaAetSelect").value = "";

        preencherCamposPrincipal({});
        renderizarTabelaCompEdit();
        window.renderizarChecklistComplementares();
    };

    window.editarCombinacaoAET = function(id) {
        const comb = combinacoesSalvas.find(c => c.id === id);
        if (!comb) return;

        window.alternarAbaCombinacoesAET("editor");

        const selFilial = document.getElementById("combFilialSelect");
        if (selFilial && comb.filial_id) selFilial.value = comb.filial_id;
        window.onMudarFilialCombAET();

        const placaCav = normPlaca(comb.cavalo_placa);
        document.getElementById("combCavaloSelect").value = placaCav;
        document.getElementById("combNumeroFrota").value = comb.numero_frota || "";
        document.getElementById("combOperacao").value = obterNomeOperacaoFilial(comb.filial_id);
        document.getElementById("combCavaloPlaca").value = placaCav;
        document.getElementById("combCavaloChassi").value = comb.cavalo_chassi || "";
        document.getElementById("combCavaloTara").value = comb.cavalo_tara ?? "";
        document.getElementById("combComprimento").value = comb.comprimento ?? "28.20";

        preencherCamposPrincipal(comb.composicao_principal || {});

        complementaresSelecionadas = (comb.composicoes_complementares || []).map(item => ({
            key: chaveConjunto(item.carreta1?.placa, item.carreta2?.placa, item.carreta3?.placa),
            go: item.go || "",
            comprimento: item.comprimento || comb.comprimento || 28.20,
            carreta1: criarObjCarreta(item.carreta1?.placa, item.carreta1?.chassi, item.carreta1?.tara),
            carreta2: criarObjCarreta(item.carreta2?.placa, item.carreta2?.chassi, item.carreta2?.tara),
            carreta3: criarObjCarreta(item.carreta3?.placa, item.carreta3?.chassi, item.carreta3?.tara)
        }));

        renderizarTabelaCompEdit();
        window.renderizarChecklistComplementares();
    };

    window.onSelecionarCavaloCombAET = function(placaSelecionada) {
        const placa = normPlaca(placaSelecionada);
        if (!placa) return;

        const filialId = document.getElementById("combFilialSelect")?.value;
        const existente = combinacoesSalvas.find(c => normPlaca(c.cavalo_placa) === placa && (!filialId || String(c.filial_id) === String(filialId)));
        if (existente) {
            window.editarCombinacaoAET(existente.id);
            return;
        }

        const itemManut = frotasManutencao.find(f => normPlaca(f.cavalo) === placa && (!filialId || String(f.filial_id) === String(filialId)));
        const docCavalo = mapaCRLVPorPlaca.get(placa);

        document.getElementById("combCavaloPlaca").value = placa;
        document.getElementById("combNumeroFrota").value = itemManut ? (itemManut.numero_frota || itemManut.frota || "") : "";
        document.getElementById("combOperacao").value = obterNomeOperacaoFilial(filialId);
        document.getElementById("combCavaloChassi").value = docCavalo ? (docCavalo.chassi || "") : "";
        document.getElementById("combCavaloTara").value = mapaTaraConhecida.has(placa) ? mapaTaraConhecida.get(placa) : "";

        const aetsCav = mapaAetsPorCavalo.get(placa) || [];
        const selLic = document.getElementById("combLicencaAetSelect");
        if (selLic && aetsCav.length > 0) {
            const pref = aetsCav.find(a => a.tipo === "FEDERAL") || aetsCav[0];
            selLic.value = `${pref.tipo}|${pref.numero_aet}`;
        }

        if (itemManut && itemManut.carreta1) {
            const key = chaveConjunto(itemManut.carreta1, itemManut.carreta2, itemManut.carreta3);
            document.getElementById("combPrincipalConjuntoSelect").value = key;
            preencherCamposPrincipal({
                carreta1: criarObjCarreta(itemManut.carreta1),
                carreta2: criarObjCarreta(itemManut.carreta2),
                carreta3: criarObjCarreta(itemManut.carreta3)
            });
        } else {
            preencherCamposPrincipal({});
        }

        window.renderizarChecklistComplementares();
    };

    function preencherCamposPrincipal(p) {
        document.getElementById("prinC1Placa").value = p.carreta1?.placa || "";
        document.getElementById("prinC1Chassi").value = p.carreta1?.chassi || "";
        document.getElementById("prinC1Tara").value = p.carreta1?.tara ?? "";

        document.getElementById("prinC2Placa").value = p.carreta2?.placa || "";
        document.getElementById("prinC2Chassi").value = p.carreta2?.chassi || "";
        document.getElementById("prinC2Tara").value = p.carreta2?.tara ?? "";

        document.getElementById("prinC3Placa").value = p.carreta3?.placa || "";
        document.getElementById("prinC3Chassi").value = p.carreta3?.chassi || "";
        document.getElementById("prinC3Tara").value = p.carreta3?.tara ?? "";
    }

    window.aplicarConjuntoPrincipalSelecionado = function(key) {
        if (!key) return;
        const filialId = document.getElementById("combFilialSelect")?.value;
        const conjuntos = obterConjuntosDaFilial(filialId);
        const achado = conjuntos.find(f => chaveConjunto(f.carreta1, f.carreta2, f.carreta3) === key);
        if (!achado) return;

        preencherCamposPrincipal({
            carreta1: criarObjCarreta(achado.carreta1),
            carreta2: criarObjCarreta(achado.carreta2),
            carreta3: criarObjCarreta(achado.carreta3)
        });

        complementaresSelecionadas = complementaresSelecionadas.filter(c => c.key !== key);
        renderizarTabelaCompEdit();
        window.renderizarChecklistComplementares();
    };

    window.autopreencherCarretaPrincipal = function(num) {
        const inpPlaca = document.getElementById(`prinC${num}Placa`);
        const inpChassi = document.getElementById(`prinC${num}Chassi`);
        const inpTara = document.getElementById(`prinC${num}Tara`);
        if (!inpPlaca) return;
        const obj = criarObjCarreta(inpPlaca.value, inpChassi.value, inpTara.value);
        inpPlaca.value = obj.placa;
        if (!inpChassi.value && obj.chassi) inpChassi.value = obj.chassi;
        if (!inpTara.value && obj.tara !== "") inpTara.value = obj.tara;
    };

    // =====================================================
    // CHECKLIST E TABELA DE COMPOSIÇÕES COMPLEMENTARES
    // =====================================================
    function obterKeyPrincipalAtual() {
        return chaveConjunto(
            document.getElementById("prinC1Placa")?.value,
            document.getElementById("prinC2Placa")?.value,
            document.getElementById("prinC3Placa")?.value
        );
    }

    window.renderizarChecklistComplementares = function() {
        const container = document.getElementById("checklistComplementares");
        if (!container) return;

        const filialId = document.getElementById("combFilialSelect")?.value;
        const busca = (document.getElementById("buscaConjuntosComp")?.value || "").toLowerCase().trim();
        const keyPrincipal = obterKeyPrincipalAtual();
        const keysMarcadas = new Set(complementaresSelecionadas.map(c => c.key));

        const conjuntos = obterConjuntosDaFilial(filialId).filter(f => f.carreta1);
        const vistos = new Set();
        const unicos = [];

        conjuntos.forEach(f => {
            const key = chaveConjunto(f.carreta1, f.carreta2, f.carreta3);
            if (key === keyPrincipal || vistos.has(key)) return;
            vistos.add(key);

            const textoBusca = `${f.go || ""} ${f.cavalo || ""} ${f.carreta1 || ""} ${f.carreta2 || ""} ${f.carreta3 || ""} ${f.numero_frota || ""}`.toLowerCase();
            if (busca && !textoBusca.includes(busca)) return;
            unicos.push({ ...f, _key: key });
        });

        if (unicos.length === 0) {
            container.innerHTML = `<div style="grid-column: 1 / -1; color: #64748b; padding: 14px; text-align: center;">Nenhum conjunto disponível para complementar nesta filial.</div>`;
            return;
        }

        container.innerHTML = unicos.map(f => {
            const checked = keysMarcadas.has(f._key);
            const placas = [f.carreta1, f.carreta2, f.carreta3].filter(Boolean).join(" • ");
            const origem = (f.categoria || "").toUpperCase() === "CARRETA"
                ? "Carreta Avulsa"
                : `Cavalo titular: ${f.cavalo || "-"} (Frota ${f.numero_frota || f.frota || "-"})`;
            return `
                <label class="aet-comp-item ${checked ? "selecionado" : ""}">
                    <input type="checkbox" ${checked ? "checked" : ""} onchange="window.toggleComplementarChecklist('${f._key}', this.checked)" />
                    <div style="flex: 1;">
                        <div style="color: #fff; font-weight: 700; font-size: 0.85rem;">${placas}</div>
                        <div style="color: #94a3b8; font-size: 0.76rem; margin-top: 2px;">
                            ${f.go ? `GO: <strong style="color:#60a5fa;">${f.go}</strong> | ` : ""}${origem}
                        </div>
                    </div>
                </label>
            `;
        }).join("");

        const elCount = document.getElementById("countCompSelecionadas");
        if (elCount) elCount.textContent = complementaresSelecionadas.length;
    };

    window.toggleComplementarChecklist = function(key, marcar) {
        if (marcar) {
            if (complementaresSelecionadas.some(c => c.key === key)) return;
            const filialId = document.getElementById("combFilialSelect")?.value;
            const f = obterConjuntosDaFilial(filialId).find(x => chaveConjunto(x.carreta1, x.carreta2, x.carreta3) === key);
            if (!f) return;

            const compPadrao = parseFloat(document.getElementById("combComprimento")?.value) || 28.20;
            complementaresSelecionadas.push({
                key,
                go: f.go || "",
                comprimento: compPadrao,
                carreta1: criarObjCarreta(f.carreta1),
                carreta2: criarObjCarreta(f.carreta2),
                carreta3: criarObjCarreta(f.carreta3)
            });
        } else {
            complementaresSelecionadas = complementaresSelecionadas.filter(c => c.key !== key);
        }

        renderizarTabelaCompEdit();
        window.renderizarChecklistComplementares();
    };

    window.selecionarTodosComplementares = function(marcar) {
        if (!marcar) {
            complementaresSelecionadas = [];
            renderizarTabelaCompEdit();
            window.renderizarChecklistComplementares();
            return;
        }

        const filialId = document.getElementById("combFilialSelect")?.value;
        const keyPrincipal = obterKeyPrincipalAtual();
        const compPadrao = parseFloat(document.getElementById("combComprimento")?.value) || 28.20;
        const conjuntos = obterConjuntosDaFilial(filialId).filter(f => f.carreta1);

        conjuntos.forEach(f => {
            const key = chaveConjunto(f.carreta1, f.carreta2, f.carreta3);
            if (key === keyPrincipal || complementaresSelecionadas.some(c => c.key === key)) return;
            complementaresSelecionadas.push({
                key,
                go: f.go || "",
                comprimento: compPadrao,
                carreta1: criarObjCarreta(f.carreta1),
                carreta2: criarObjCarreta(f.carreta2),
                carreta3: criarObjCarreta(f.carreta3)
            });
        });

        renderizarTabelaCompEdit();
        window.renderizarChecklistComplementares();
    };

    window.adicionarComplementarManual = function() {
        const compPadrao = parseFloat(document.getElementById("combComprimento")?.value) || 28.20;
        complementaresSelecionadas.push({
            key: `manual_${Date.now()}`,
            go: "",
            comprimento: compPadrao,
            carreta1: { placa: "", chassi: "", tara: "" },
            carreta2: { placa: "", chassi: "", tara: "" },
            carreta3: { placa: "", chassi: "", tara: "" }
        });
        renderizarTabelaCompEdit();
    };

    window.atualizarCampoCompEdit = function(idx, carretaKey, campo, valor) {
        const item = complementaresSelecionadas[idx];
        if (!item) return;

        if (carretaKey === "comprimento") {
            item.comprimento = parseFloat(valor) || 28.20;
            return;
        }

        item[carretaKey][campo] = campo === "placa" ? normPlaca(valor) : valor.trim();

        if (campo === "placa") {
            const obj = criarObjCarreta(valor, item[carretaKey].chassi, item[carretaKey].tara);
            item[carretaKey] = obj;
            renderizarTabelaCompEdit();
        }
    };

    window.removerCompEdit = function(idx) {
        complementaresSelecionadas.splice(idx, 1);
        renderizarTabelaCompEdit();
        window.renderizarChecklistComplementares();
    };

    function renderizarTabelaCompEdit() {
        const wrapper = document.getElementById("wrapperTabelaCompEdit");
        const tbody = document.getElementById("tbodyCompEdit");
        const elCount = document.getElementById("countCompSelecionadas");

        if (elCount) elCount.textContent = complementaresSelecionadas.length;
        if (!wrapper || !tbody) return;

        if (complementaresSelecionadas.length === 0) {
            wrapper.style.display = "none";
            tbody.innerHTML = "";
            return;
        }

        wrapper.style.display = "block";
        const renderInputsCarreta = (idx, cKey, car) => `
            <div style="display:flex; flex-direction:column; gap:4px;">
                <input type="text" class="aet-mini-input" value="${car?.placa || ""}" placeholder="Placa" style="text-transform:uppercase; font-weight:700;" onchange="window.atualizarCampoCompEdit(${idx}, '${cKey}', 'placa', this.value)" />
                <input type="text" class="aet-mini-input" value="${car?.chassi || ""}" placeholder="Chassi" style="text-transform:uppercase;" onchange="window.atualizarCampoCompEdit(${idx}, '${cKey}', 'chassi', this.value)" />
                <input type="number" step="any" class="aet-mini-input" value="${car?.tara ?? ""}" placeholder="Tara (kg)" onchange="window.atualizarCampoCompEdit(${idx}, '${cKey}', 'tara', this.value)" />
            </div>
        `;

        tbody.innerHTML = complementaresSelecionadas.map((item, idx) => `
            <tr>
                <td><strong>${idx + 1}</strong></td>
                <td style="width: 90px;">
                    <input type="number" step="0.01" class="aet-mini-input" value="${item.comprimento || 28.20}" onchange="window.atualizarCampoCompEdit(${idx}, 'comprimento', 'val', this.value)" />
                </td>
                <td>${renderInputsCarreta(idx, "carreta1", item.carreta1)}</td>
                <td>${renderInputsCarreta(idx, "carreta2", item.carreta2)}</td>
                <td>${renderInputsCarreta(idx, "carreta3", item.carreta3)}</td>
                <td style="text-align:center;">
                    <button type="button" class="tabela-acoes-btn btn-trash" onclick="window.removerCompEdit(${idx})" title="Remover">
                        <i class="fas fa-trash"></i>
                    </button>
                </td>
            </tr>
        `).join("");
    }

    // =====================================================
    // ABA 3: SIMULADOR / RASCUNHO (2 ETAPAS — TABELA ISOLADA)
    // =====================================================
    function obterCatalogoCarretasPorGO(filialId, incluirJaCombinados) {
        const conjuntosFilial = obterConjuntosDaFilial(filialId);
        const placasOficiais = new Set(
            combinacoesSalvas
                .filter(c => !filialId || String(c.filial_id) === String(filialId))
                .map(c => normPlaca(c.cavalo_placa))
        );

        const vistos = new Set();
        const lista = [];
        conjuntosFilial.forEach(f => {
            if (!f.carreta1) return;
            const key = chaveConjunto(f.carreta1, f.carreta2, f.carreta3);
            if (vistos.has(key)) return;
            const jaComb = placasOficiais.has(normPlaca(f.cavalo));
            if (!incluirJaCombinados && jaComb) return;
            vistos.add(key);
            lista.push({
                ...f,
                _key: key,
                _jaComb: jaComb,
                _label: `${f.go ? `${f.go} — ` : ""}${[f.carreta1, f.carreta2, f.carreta3].filter(Boolean).join(" / ")}`
            });
        });

        lista.sort((a, b) => String(a.go || "").localeCompare(String(b.go || ""), undefined, { numeric: true }));
        return lista;
    }

    window.onToggleSimCavalo = function(placa, checked) {
        if (!simCavalosMarcados) simCavalosMarcados = new Set();
        if (checked) simCavalosMarcados.add(normPlaca(placa));
        else simCavalosMarcados.delete(normPlaca(placa));
    };

    window.onToggleSimCarreta = function(key, checked) {
        if (!simCarretasMarcadas) simCarretasMarcadas = new Set();
        if (checked) simCarretasMarcadas.add(key);
        else simCarretasMarcadas.delete(key);
    };

    window.renderizarSimuladorAET = function() {
        const filialId = document.getElementById("simFilialSelect")?.value;
        const incluirJaCombinados = document.getElementById("simIncluirJaCombinados")?.checked || false;

        const conjuntosFilial = obterConjuntosDaFilial(filialId);
        const placasOficiais = new Set(
            combinacoesSalvas
                .filter(c => !filialId || String(c.filial_id) === String(filialId))
                .map(c => normPlaca(c.cavalo_placa))
        );

        const mapaRascunhoPorPlaca = new Map();
        rascunhosSalvos
            .filter(r => !filialId || String(r.filial_id) === String(filialId))
            .forEach(r => mapaRascunhoPorPlaca.set(normPlaca(r.cavalo_placa), r));

        const todasCarretasGO = obterCatalogoCarretasPorGO(filialId, true);
        const carretasPoolPasso2 = obterCatalogoCarretasPorGO(filialId, incluirJaCombinados);

        const cavalosPool = conjuntosFilial.filter(f => {
            if (!ehCavaloElegivel(f)) return false;
            const placa = normPlaca(f.cavalo);
            if (!incluirJaCombinados && placasOficiais.has(placa)) return false;
            return true;
        });

        // Inicializa a seleção apenas na primeira vez (preserva o que o usuário desmarcou)
        if (simCavalosMarcados === null) {
            simCavalosMarcados = new Set(
                rascunhosSalvos.length > 0
                    ? rascunhosSalvos.map(r => normPlaca(r.cavalo_placa))
                    : cavalosPool.map(f => normPlaca(f.cavalo))
            );
        }
        if (simCarretasMarcadas === null) {
            simCarretasMarcadas = new Set(carretasPoolPasso2.map(f => f._key));
        }

        const elCavCount = document.getElementById("simCountCavalosPool");
        const tbodyCav = document.getElementById("simTbodyCavalosPrincipais");
        if (elCavCount) elCavCount.textContent = cavalosPool.length;

        if (tbodyCav) {
            if (cavalosPool.length === 0) {
                tbodyCav.innerHTML = `<tr><td colspan="4" style="text-align:center; color:#64748b; padding:16px;">Nenhum cavalo disponível. Marque "Misturar cavalos e carretas já combinadas" para incluir todos.</td></tr>`;
            } else {
                const optionsBase = '<option value="">-- Selecione a Carreta Principal (GO) --</option>' +
                    todasCarretasGO.map(c => `<option value="${c._key}">${c._label}</option>`).join("");

                tbodyCav.innerHTML = cavalosPool.map(f => {
                    const placa = normPlaca(f.cavalo);
                    const jaComb = placasOficiais.has(placa);
                    const isChecked = simCavalosMarcados.has(placa);
                    const badge = jaComb
                        ? '<span class="aet-badge-licenca">Já Combinado</span>'
                        : '<span class="aet-badge-rascunho">Sem Combinação</span>';

                    return `
                        <tr>
                            <td style="text-align:center;">
                                <input type="checkbox" class="sim-chk-cavalo" value="${placa}" ${isChecked ? "checked" : ""} onchange="window.onToggleSimCavalo('${placa}', this.checked)" style="width:16px; height:16px; accent-color:#10b981;" />
                            </td>
                            <td><strong>${f.numero_frota || f.frota || "-"}</strong></td>
                            <td>
                                <strong style="color:#fff;">${placa}</strong>
                                <div style="margin-top:3px;">${badge}</div>
                            </td>
                            <td>
                                <select class="dark-select sim-select-principal" data-cavalo="${placa}" style="width:100%; font-size:0.84rem; padding:8px;">
                                    ${optionsBase}
                                </select>
                            </td>
                        </tr>
                    `;
                }).join("");

                cavalosPool.forEach(f => {
                    const placa = normPlaca(f.cavalo);
                    const rasc = mapaRascunhoPorPlaca.get(placa);
                    let keySel = "";
                    if (rasc && rasc.composicao_principal?.carreta1?.placa) {
                        keySel = chaveConjunto(
                            rasc.composicao_principal.carreta1?.placa,
                            rasc.composicao_principal.carreta2?.placa,
                            rasc.composicao_principal.carreta3?.placa
                        );
                    } else if (f.carreta1) {
                        keySel = chaveConjunto(f.carreta1, f.carreta2, f.carreta3);
                    }
                    const sel = tbodyCav.querySelector(`select[data-cavalo="${placa}"]`);
                    if (sel && keySel) sel.value = keySel;
                });
            }
        }

        const elCarCount = document.getElementById("simCountCarretasPool");
        const elCarList = document.getElementById("simListaCarretasPool");
        if (elCarCount) elCarCount.textContent = carretasPoolPasso2.length;

        if (elCarList) {
            if (carretasPoolPasso2.length === 0) {
                elCarList.innerHTML = `<div style="grid-column:1/-1; color:#64748b; padding:12px; text-align:center;">Nenhum conjunto de carretas disponível. Marque "Misturar cavalos e carretas já combinadas" para ampliar o pool.</div>`;
            } else {
                elCarList.innerHTML = carretasPoolPasso2.map(f => {
                    const placas = [f.carreta1, f.carreta2, f.carreta3].filter(Boolean).join(" • ");
                    const isChecked = simCarretasMarcadas.has(f._key);
                    return `
                        <label class="aet-comp-item ${isChecked ? "selecionado" : ""}">
                            <input type="checkbox" class="sim-chk-carreta" value="${f._key}" ${isChecked ? "checked" : ""} onchange="window.onToggleSimCarreta('${f._key}', this.checked); this.closest('label').classList.toggle('selecionado', this.checked);" />
                            <div style="flex:1;">
                                <div style="color:#fff; font-weight:700; font-size:0.84rem;">
                                    <span style="color:#60a5fa;">${f.go || "S/GO"}</span> — ${placas}
                                </div>
                                <div style="color:#94a3b8; font-size:0.74rem; margin-top:2px;">
                                    Origem: ${(f.categoria || "").toUpperCase() === "CARRETA" ? "Carreta Avulsa" : `Cavalo ${f.cavalo}`}
                                </div>
                            </div>
                        </label>
                    `;
                }).join("");
            }
        }

        renderizarListaRascunhosSalvos(filialId);
    };

    window.toggleTodosCavalosSim = function(marcar) {
        if (!simCavalosMarcados) simCavalosMarcados = new Set();
        document.querySelectorAll(".sim-chk-cavalo").forEach(chk => {
            chk.checked = marcar;
            const p = normPlaca(chk.value);
            if (marcar) simCavalosMarcados.add(p);
            else simCavalosMarcados.delete(p);
        });
    };

    window.toggleTodasCarretasSim = function(marcar) {
        if (!simCarretasMarcadas) simCarretasMarcadas = new Set();
        document.querySelectorAll(".sim-chk-carreta").forEach(chk => {
            chk.checked = marcar;
            chk.closest("label")?.classList.toggle("selecionado", marcar);
            if (marcar) simCarretasMarcadas.add(chk.value);
            else simCarretasMarcadas.delete(chk.value);
        });
    };

    function coletarPrincipaisDefinidasPasso1(filialId) {
        const conjuntosFilial = obterConjuntosDaFilial(filialId);
        const mapaCarretasPorKey = new Map();
        conjuntosFilial.forEach(f => {
            if (!f.carreta1) return;
            const key = chaveConjunto(f.carreta1, f.carreta2, f.carreta3);
            if (!mapaCarretasPorKey.has(key)) mapaCarretasPorKey.set(key, f);
        });

        const selecionados = [];
        document.querySelectorAll(".sim-chk-cavalo:checked").forEach(chk => {
            const placaCav = normPlaca(chk.value);
            const selPrin = document.querySelector(`.sim-select-principal[data-cavalo="${placaCav}"]`);
            const principalKey = selPrin ? selPrin.value : "";
            const carretaObj = principalKey ? mapaCarretasPorKey.get(principalKey) : null;

            selecionados.push({
                placaCav,
                principalKey,
                composicaoPrincipal: carretaObj ? {
                    go: carretaObj.go || "",
                    comprimento: 28.20,
                    carreta1: criarObjCarreta(carretaObj.carreta1),
                    carreta2: criarObjCarreta(carretaObj.carreta2),
                    carreta3: criarObjCarreta(carretaObj.carreta3)
                } : { comprimento: 28.20, carreta1: {}, carreta2: {}, carreta3: {} }
            });
        });

        return selecionados;
    }

    // PASSO 1: Limpa rascunhos antigos da filial e salva somente os cavalos marcados agora
    window.salvarApenasPrincipaisRascunho = async function() {
        const filialId = parseInt(document.getElementById("simFilialSelect")?.value, 10);
        const nomeOp = obterNomeOperacaoFilial(filialId);
        const cavalosDefinidos = coletarPrincipaisDefinidasPasso1(filialId);

        if (cavalosDefinidos.length === 0) {
            alert("Marque pelo menos 1 cavalo no Passo 1.");
            return;
        }

        const conjuntosFilial = obterConjuntosDaFilial(filialId);
        const placasOficiais = new Set(combinacoesSalvas.map(c => normPlaca(c.cavalo_placa)));

        const payloads = cavalosDefinidos.map(item => {
            const itemManut = conjuntosFilial.find(f => normPlaca(f.cavalo) === item.placaCav);
            const docCav = mapaCRLVPorPlaca.get(item.placaCav);
            const rascExist = rascunhosSalvos.find(r => normPlaca(r.cavalo_placa) === item.placaCav && String(r.filial_id) === String(filialId));

            const compsMantidas = (rascExist?.composicoes_complementares || []).filter(c => {
                const k = chaveConjunto(c.carreta1?.placa, c.carreta2?.placa, c.carreta3?.placa);
                return k !== item.principalKey;
            });

            return {
                filial_id: filialId,
                operacao: nomeOp,
                numero_frota: itemManut ? (itemManut.numero_frota || itemManut.frota || null) : null,
                cavalo_placa: item.placaCav,
                cavalo_chassi: docCav ? (docCav.chassi || null) : null,
                cavalo_tara: mapaTaraConhecida.has(item.placaCav) ? mapaTaraConhecida.get(item.placaCav) : null,
                comprimento: 28.20,
                composicao_principal: item.composicaoPrincipal,
                composicoes_complementares: compsMantidas,
                qtd_complementares_alvo: rascExist?.qtd_complementares_alvo || 10,
                origem_cavalo: placasOficiais.has(item.placaCav) ? "JA_COMBINADO" : "SEM_COMBINACAO",
                status: "Rascunho"
            };
        });

        try {
            await db.limparRascunhosAETFilial(filialId);
            await db.upsertCombinacoesAETRascunhoLote(payloads);
            await carregarTudo();
            window.alternarAbaCombinacoesAET("simulador");

            if (typeof Swal !== "undefined") {
                Swal.fire({
                    icon: "success",
                    title: "Principais Salvas no Rascunho!",
                    text: `${payloads.length} cavalo(s) salvo(s). Agora selecione as carretas no Passo 2 para misturar as complementares.`,
                    timer: 2400,
                    showConfirmButton: false,
                    background: "#1e293b",
                    color: "#f8fafc"
                });
            }
        } catch (err) {
            console.error("Erro ao salvar principais no rascunho:", err);
            alert("Erro ao salvar principais no rascunho: " + (err.message || err));
        }
    };

    // PASSO 2: Limpa rascunhos antigos da filial e gera distribuição apenas com os cavalos e carretas marcados agora
    window.gerarDistribuicaoAutomaticaRascunho = async function() {
        const filialId = parseInt(document.getElementById("simFilialSelect")?.value, 10);
        const qtdAlvo = parseInt(document.getElementById("simQtdComplementares")?.value, 10) || 10;
        const nomeOp = obterNomeOperacaoFilial(filialId);

        const cavalosDefinidos = coletarPrincipaisDefinidasPasso1(filialId);
        const carretasMarcadasKeys = new Set(Array.from(document.querySelectorAll(".sim-chk-carreta:checked")).map(el => el.value));

        if (cavalosDefinidos.length === 0) {
            alert("Selecione pelo menos 1 Cavalo no Passo 1.");
            return;
        }
        if (carretasMarcadasKeys.size === 0) {
            alert("Selecione pelo menos 1 conjunto de Carretas (GO) no Passo 2.");
            return;
        }

        const conjuntosFilial = obterConjuntosDaFilial(filialId);
        const placasOficiais = new Set(combinacoesSalvas.map(c => normPlaca(c.cavalo_placa)));

        const poolCarretas = [];
        const vistos = new Set();
        conjuntosFilial.forEach(f => {
            if (!f.carreta1) return;
            const key = chaveConjunto(f.carreta1, f.carreta2, f.carreta3);
            if (!carretasMarcadasKeys.has(key) || vistos.has(key)) return;
            vistos.add(key);
            poolCarretas.push({
                key,
                go: f.go || "",
                comprimento: 28.20,
                carreta1: criarObjCarreta(f.carreta1),
                carreta2: criarObjCarreta(f.carreta2),
                carreta3: criarObjCarreta(f.carreta3),
                usoCount: 0
            });
        });

        const payloadsRascunho = [];

        cavalosDefinidos.forEach((item, idxCav) => {
            const itemManut = conjuntosFilial.find(f => normPlaca(f.cavalo) === item.placaCav);
            const docCav = mapaCRLVPorPlaca.get(item.placaCav);

            const candidatos = poolCarretas
                .filter(c => c.key !== item.principalKey)
                .sort((a, b) => {
                    if (a.usoCount !== b.usoCount) return a.usoCount - b.usoCount;
                    return ((poolCarretas.indexOf(a) + idxCav) % poolCarretas.length) - ((poolCarretas.indexOf(b) + idxCav) % poolCarretas.length);
                });

            const escolhidas = candidatos.slice(0, qtdAlvo);
            escolhidas.forEach(c => { c.usoCount++; });

            payloadsRascunho.push({
                filial_id: filialId,
                operacao: nomeOp,
                numero_frota: itemManut ? (itemManut.numero_frota || itemManut.frota || null) : null,
                cavalo_placa: item.placaCav,
                cavalo_chassi: docCav ? (docCav.chassi || null) : null,
                cavalo_tara: mapaTaraConhecida.has(item.placaCav) ? mapaTaraConhecida.get(item.placaCav) : null,
                comprimento: 28.20,
                composicao_principal: item.composicaoPrincipal,
                composicoes_complementares: escolhidas.map(e => ({
                    go: e.go,
                    comprimento: e.comprimento,
                    carreta1: e.carreta1,
                    carreta2: e.carreta2,
                    carreta3: e.carreta3
                })),
                qtd_complementares_alvo: qtdAlvo,
                origem_cavalo: placasOficiais.has(item.placaCav) ? "JA_COMBINADO" : "SEM_COMBINACAO",
                status: "Rascunho"
            });
        });

        try {
            await db.limparRascunhosAETFilial(filialId);
            await db.upsertCombinacoesAETRascunhoLote(payloadsRascunho);
            await carregarTudo();
            window.alternarAbaCombinacoesAET("simulador");

            if (typeof Swal !== "undefined") {
                Swal.fire({
                    icon: "success",
                    title: "Complementares Distribuídas no Rascunho!",
                    text: `${payloadsRascunho.length} cavalo(s) distribuído(s) usando somente as ${poolCarretas.length} carreta(s) selecionada(s).`,
                    background: "#1e293b",
                    color: "#f8fafc"
                });
            }
        } catch (err) {
            console.error("Erro ao gerar rascunho:", err);
            alert("Erro ao salvar rascunho: " + (err.message || err));
        }
    };

    function renderizarListaRascunhosSalvos(filialId) {
        const container = document.getElementById("containerRascunhosAET");
        const elCount = document.getElementById("simCountRascunhosSalvos");
        if (!container) return;

        const lista = rascunhosSalvos.filter(r => !filialId || String(r.filial_id) === String(filialId));
        if (elCount) elCount.textContent = lista.length;

        if (lista.length === 0) {
            container.innerHTML = `<p style="text-align: center; color: var(--text-secondary); padding: 20px;">Nenhum rascunho salvo para esta operação. Defina as Principais no Passo 1 e clique em <strong>Misturar e Distribuir Complementares</strong> no Passo 2.</p>`;
            return;
        }

        container.innerHTML = lista.map(r => {
            const p = r.composicao_principal || {};
            const comps = Array.isArray(r.composicoes_complementares) ? r.composicoes_complementares : [];
            const prinTexto = [p.carreta1?.placa, p.carreta2?.placa, p.carreta3?.placa].filter(Boolean).join(" • ") || "Sem principal";
            const prinGo = p.go ? `${p.go}: ` : "";

            const chipsComp = comps.map((c, i) => {
                const trio = [c.carreta1?.placa, c.carreta2?.placa, c.carreta3?.placa].filter(Boolean).join("/");
                return `<span class="sim-chip-comp" title="Complementar ${i + 1}">${c.go ? `${c.go}: ` : ""}${trio}</span>`;
            }).join("");

            return `
                <div class="aet-cavalo-card" style="border-color: rgba(245, 158, 11, 0.35);">
                    <div class="aet-cavalo-header">
                        <div class="aet-cavalo-meta">
                            <span class="aet-badge-rascunho"><i class="fas fa-flask"></i> Rascunho</span>
                            <span class="aet-badge-frota">Frota ${r.numero_frota || "-"}</span>
                            <span class="badge-filial" style="color: #fbbf24;">Op: ${obterNomeOperacaoFilial(r.filial_id)}</span>
                            <strong style="color: #fff; font-size: 1rem;">${r.cavalo_placa}</strong>
                            <span style="color: #4ade80; font-size: 0.82rem;"><strong>Principal:</strong> ${prinGo}${prinTexto}</span>
                            <span style="color: #c084fc; font-size: 0.82rem; font-weight: 700;">(${comps.length} complementares)</span>
                        </div>
                        <div style="display: flex; gap: 6px; flex-wrap: wrap;">
                            <button class="btn-primary-green" style="padding: 6px 12px; font-size: 0.78rem;" onclick="window.confirmarRascunhoUnicoParaOficial(${r.id})">
                                <i class="fas fa-check"></i> Confirmar para Oficial
                            </button>
                            <button class="tabela-acoes-btn btn-trash" title="Excluir Rascunho" onclick="window.excluirRascunhoAET(${r.id})">
                                <i class="fas fa-trash"></i>
                            </button>
                        </div>
                    </div>
                    <div style="padding: 12px 18px; background: rgba(15, 23, 42, 0.35);">
                        ${chipsComp || '<span style="color:#64748b; font-size:0.82rem;">Apenas Principal definida (nenhuma complementar distribuída ainda).</span>'}
                    </div>
                </div>
            `;
        }).join("");
    }

    window.confirmarRascunhoUnicoParaOficial = async function(id) {
        const r = rascunhosSalvos.find(x => x.id === id);
        if (!r) return;
        if (!confirm(`Confirmar e mover o rascunho do cavalo ${r.cavalo_placa} para a tabela oficial de Combinações AET?`)) return;

        try {
            await db.upsertCombinacaoAET({
                filial_id: r.filial_id,
                operacao: obterNomeOperacaoFilial(r.filial_id),
                numero_frota: r.numero_frota,
                cavalo_placa: r.cavalo_placa,
                cavalo_chassi: r.cavalo_chassi,
                cavalo_tara: r.cavalo_tara,
                comprimento: r.comprimento || 28.20,
                composicao_principal: r.composicao_principal,
                composicoes_complementares: r.composicoes_complementares,
                status: "Ativo"
            });
            await db.deleteCombinacaoAETRascunho(r.id);
            await carregarTudo();
            window.alternarAbaCombinacoesAET("simulador");
        } catch (err) {
            console.error("Erro ao confirmar rascunho:", err);
            alert("Erro ao confirmar rascunho: " + err.message);
        }
    };

    window.confirmarTodosRascunhosParaOficial = async function() {
        const filialId = document.getElementById("simFilialSelect")?.value;
        const lista = rascunhosSalvos.filter(r => !filialId || String(r.filial_id) === String(filialId));
        if (lista.length === 0) { alert("Não há rascunhos para confirmar."); return; }

        if (!confirm(`Confirmar todos os ${lista.length} rascunho(s) e gravar na tabela oficial de Combinações AET?`)) return;

        try {
            for (const r of lista) {
                await db.upsertCombinacaoAET({
                    filial_id: r.filial_id,
                    operacao: obterNomeOperacaoFilial(r.filial_id),
                    numero_frota: r.numero_frota,
                    cavalo_placa: r.cavalo_placa,
                    cavalo_chassi: r.cavalo_chassi,
                    cavalo_tara: r.cavalo_tara,
                    comprimento: r.comprimento || 28.20,
                    composicao_principal: r.composicao_principal,
                    composicoes_complementares: r.composicoes_complementares,
                    status: "Ativo"
                });
                await db.deleteCombinacaoAETRascunho(r.id);
            }
            simCavalosMarcados = null;
            await carregarTudo();
            window.alternarAbaCombinacoesAET("lista");

            if (typeof Swal !== "undefined") {
                Swal.fire({ icon: "success", title: "Confirmado!", text: `${lista.length} combinação(ões) movida(s) para a tabela oficial.`, timer: 2200, showConfirmButton: false, background: "#1e293b", color: "#f8fafc" });
            }
        } catch (err) {
            console.error("Erro ao confirmar rascunhos:", err);
            alert("Erro ao confirmar rascunhos: " + err.message);
        }
    };

    window.excluirRascunhoAET = async function(id) {
        if (!confirm("Remover este cavalo do rascunho?")) return;
        try {
            await db.deleteCombinacaoAETRascunho(id);
            await carregarTudo();
            window.alternarAbaCombinacoesAET("simulador");
        } catch (err) {
            alert("Erro ao excluir rascunho: " + err.message);
        }
    };

    window.limparTodosRascunhosAET = async function() {
        const filialId = document.getElementById("simFilialSelect")?.value;
        if (!confirm("Limpar todos os rascunhos desta operação? A tabela oficial não será afetada.")) return;
        try {
            await db.limparRascunhosAETFilial(filialId);
            simCavalosMarcados = null;
            simCarretasMarcadas = null;
            await carregarTudo();
            window.alternarAbaCombinacoesAET("simulador");
        } catch (err) {
            alert("Erro ao limpar rascunhos: " + err.message);
        }
    };

    window.exportarRascunhosExcel = function() {
        const filialId = document.getElementById("simFilialSelect")?.value;
        const lista = rascunhosSalvos.filter(r => !filialId || String(r.filial_id) === String(filialId));
        const hoje = new Date().toISOString().slice(0, 10);
        gerarExcelCombinacoes(lista, `Rascunho_Combinacoes_AET_${hoje}.xlsx`);
    };

    // =====================================================
    // EXPORTAÇÃO DE CRLV EM ZIP (PLACAS RELACIONADAS NO RASCUNHO)
    // =====================================================
    async function carregarJSZip() {
        if (window.JSZip) return window.JSZip;
        return new Promise((resolve, reject) => {
            const script = document.createElement("script");
            script.src = "https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js";
            script.onload = () => resolve(window.JSZip);
            script.onerror = () => reject(new Error("Não foi possível carregar a biblioteca JSZip."));
            document.head.appendChild(script);
        });
    }

    function obterUrlDocumentoCRLV(doc) {
        if (!doc) return "";
        return (
            doc.arquivo_url ||
            doc.url_arquivo ||
            doc.crlv_url ||
            doc.documento_url ||
            doc.url_pdf ||
            doc.pdf_url ||
            doc.url ||
            ""
        ).trim();
    }

    function extrairExtensaoArquivo(url, contentType) {
        const urlLimpa = String(url || "").split("?")[0].toLowerCase();
        const match = urlLimpa.match(/\.([a-z0-9]{2,5})$/);
        if (match && ["pdf", "jpg", "jpeg", "png", "webp"].includes(match[1])) {
            return match[1];
        }
        const ct = String(contentType || "").toLowerCase();
        if (ct.includes("pdf")) return "pdf";
        if (ct.includes("jpeg") || ct.includes("jpg")) return "jpg";
        if (ct.includes("png")) return "png";
        if (ct.includes("webp")) return "webp";
        return "pdf";
    }

    window.exportarCrlvRascunhosZip = async function() {
        const filialId = document.getElementById("simFilialSelect")?.value;
        const lista = rascunhosSalvos.filter(r => !filialId || String(r.filial_id) === String(filialId));

        if (!lista || lista.length === 0) {
            alert("Não há rascunhos salvos para exportar os CRLVs.");
            return;
        }

        // Coleta todas as placas únicas relacionadas nos rascunhos (Cavalo + Principal + Complementares)
        const placasSet = new Set();
        const addPlaca = (p) => {
            const np = normPlaca(p);
            if (np) placasSet.add(np);
        };

        lista.forEach(r => {
            addPlaca(r.cavalo_placa);
            const p = r.composicao_principal || {};
            addPlaca(p.carreta1?.placa);
            addPlaca(p.carreta2?.placa);
            addPlaca(p.carreta3?.placa);
            (r.composicoes_complementares || []).forEach(c => {
                addPlaca(c.carreta1?.placa);
                addPlaca(c.carreta2?.placa);
                addPlaca(c.carreta3?.placa);
            });
        });

        const placasOrdenadas = Array.from(placasSet).sort();
        if (placasOrdenadas.length === 0) {
            alert("Nenhuma placa encontrada nos rascunhos.");
            return;
        }

        const btn = document.getElementById("btnExportarCrlvZipRascunho");
        const htmlOriginal = btn ? btn.innerHTML : "";
        if (btn) {
            btn.disabled = true;
            btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Gerando ZIP...';
        }

        try {
            const JSZip = await carregarJSZip();
            const zip = new JSZip();

            const baixados = [];
            const semDocumento = [];
            const errosDownload = [];

            for (const placa of placasOrdenadas) {
                const doc = mapaCRLVPorPlaca.get(placa);
                const url = obterUrlDocumentoCRLV(doc);

                if (!url) {
                    semDocumento.push(placa);
                    continue;
                }

                try {
                    const resp = await fetch(url);
                    if (!resp.ok) {
                        errosDownload.push(`${placa} (HTTP ${resp.status})`);
                        continue;
                    }
                    const blob = await resp.blob();
                    const ext = extrairExtensaoArquivo(url, resp.headers.get("content-type"));
                    zip.file(`CRLV_${placa}.${ext}`, blob);
                    baixados.push(placa);
                } catch (errFetch) {
                    console.error(`Erro ao baixar CRLV da placa ${placa}:`, errFetch);
                    errosDownload.push(`${placa} (Erro de rede/CORS)`);
                }
            }

            if (baixados.length === 0) {
                const msgAviso = `Nenhum arquivo de CRLV pôde ser baixado para as ${placasOrdenadas.length} placa(s) do rascunho.\n` +
                    `Sem CRLV cadastrado: ${semDocumento.length}\n` +
                    `Erros de download: ${errosDownload.length}`;
                if (typeof Swal !== "undefined") {
                    Swal.fire({
                        icon: "warning",
                        title: "Nenhum CRLV Encontrado",
                        text: msgAviso,
                        background: "#1e293b",
                        color: "#f8fafc"
                    });
                } else {
                    alert(msgAviso);
                }
                return;
            }

            const nomeOp = obterNomeOperacaoFilial(filialId);
            const hoje = new Date().toISOString().slice(0, 10);

            const linhasResumo = [
                `EXPORTAÇÃO DE CRLV - SIMULADOR / RASCUNHO AET`,
                `Operação: ${nomeOp}`,
                `Data: ${hoje}`,
                `Total de placas relacionadas: ${placasOrdenadas.length}`,
                `CRLVs incluídos no ZIP: ${baixados.length}`,
                `Placas sem CRLV cadastrado: ${semDocumento.length}`,
                `Erros no download: ${errosDownload.length}`,
                ``,
                `--- PLACAS INCLUÍDAS (${baixados.length}) ---`,
                ...baixados,
                ``,
                `--- PLACAS SEM CRLV CADASTRADO (${semDocumento.length}) ---`,
                ...(semDocumento.length ? semDocumento : ["Nenhuma"]),
                ``,
                `--- ERROS NO DOWNLOAD (${errosDownload.length}) ---`,
                ...(errosDownload.length ? errosDownload : ["Nenhum"])
            ];
            zip.file("RESUMO_CRLV.txt", linhasResumo.join("\r\n"));

            const zipBlob = await zip.generateAsync({ type: "blob" });
            const urlZip = URL.createObjectURL(zipBlob);
            const link = document.createElement("a");
            link.href = urlZip;
            const opLimpa = String(nomeOp).replace(/[^a-zA-Z0-9_-]/g, "_");
            link.download = `CRLV_Rascunho_AET_${opLimpa}_${hoje}.zip`;
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            URL.revokeObjectURL(urlZip);

            if (typeof Swal !== "undefined") {
                Swal.fire({
                    icon: semDocumento.length > 0 || errosDownload.length > 0 ? "info" : "success",
                    title: "ZIP de CRLVs Gerado!",
                    html: `
                        <div style="text-align:left; font-size:0.9rem;">
                            <p><strong>${baixados.length}</strong> de <strong>${placasOrdenadas.length}</strong> CRLV(s) exportado(s).</p>
                            ${semDocumento.length > 0 ? `<p style="color:#fbbf24;">Sem CRLV cadastrado (${semDocumento.length}): ${semDocumento.join(", ")}</p>` : ""}
                            ${errosDownload.length > 0 ? `<p style="color:#f87171;">Falha ao baixar (${errosDownload.length}): ${errosDownload.join(", ")}</p>` : ""}
                        </div>
                    `,
                    background: "#1e293b",
                    color: "#f8fafc"
                });
            }
        } catch (err) {
            console.error("Erro ao exportar CRLVs em ZIP:", err);
            alert("Erro ao gerar arquivo ZIP de CRLVs: " + (err.message || err));
        } finally {
            if (btn) {
                btn.disabled = false;
                btn.innerHTML = htmlOriginal;
            }
        }
    };

    // =====================================================
    // SALVAR E EXCLUIR (OFICIAL)
    // =====================================================
    window.salvarCombinacaoAET = async function() {
        const filialId = parseInt(document.getElementById("combFilialSelect")?.value, 10);
        const cavaloPlaca = normPlaca(document.getElementById("combCavaloPlaca")?.value);
        const numeroFrota = (document.getElementById("combNumeroFrota")?.value || "").trim();
        const operacao = obterNomeOperacaoFilial(filialId);
        const cavaloChassi = (document.getElementById("combCavaloChassi")?.value || "").toUpperCase().trim();
        const cavaloTaraRaw = document.getElementById("combCavaloTara")?.value;
        const comprimento = parseFloat(document.getElementById("combComprimento")?.value) || 28.20;

        if (!filialId) { alert("Selecione a filial."); return; }
        if (!cavaloPlaca || cavaloPlaca.length < 7) { alert("Informe uma placa válida para o Cavalo."); return; }

        const prinC1 = {
            placa: normPlaca(document.getElementById("prinC1Placa")?.value),
            chassi: (document.getElementById("prinC1Chassi")?.value || "").toUpperCase().trim(),
            tara: document.getElementById("prinC1Tara")?.value ? Number(document.getElementById("prinC1Tara").value) : null
        };
        const prinC2 = {
            placa: normPlaca(document.getElementById("prinC2Placa")?.value),
            chassi: (document.getElementById("prinC2Chassi")?.value || "").toUpperCase().trim(),
            tara: document.getElementById("prinC2Tara")?.value ? Number(document.getElementById("prinC2Tara").value) : null
        };
        const prinC3 = {
            placa: normPlaca(document.getElementById("prinC3Placa")?.value),
            chassi: (document.getElementById("prinC3Chassi")?.value || "").toUpperCase().trim(),
            tara: document.getElementById("prinC3Tara")?.value ? Number(document.getElementById("prinC3Tara").value) : null
        };

        if (!prinC1.placa) {
            alert("Informe pelo menos a 1ª Carreta da Composição Principal.");
            return;
        }

        const composicoesCompLimpa = complementaresSelecionadas
            .filter(c => c.carreta1?.placa)
            .map(c => ({
                go: c.go || "",
                comprimento: parseFloat(c.comprimento) || comprimento,
                carreta1: { placa: normPlaca(c.carreta1.placa), chassi: (c.carreta1.chassi || "").toUpperCase(), tara: c.carreta1.tara !== "" && c.carreta1.tara !== null ? Number(c.carreta1.tara) : null },
                carreta2: { placa: normPlaca(c.carreta2?.placa), chassi: (c.carreta2?.chassi || "").toUpperCase(), tara: c.carreta2?.tara !== "" && c.carreta2?.tara !== null ? Number(c.carreta2.tara) : null },
                carreta3: { placa: normPlaca(c.carreta3?.placa), chassi: (c.carreta3?.chassi || "").toUpperCase(), tara: c.carreta3?.tara !== "" && c.carreta3?.tara !== null ? Number(c.carreta3.tara) : null }
            }));

        const payload = {
            filial_id: filialId,
            operacao,
            numero_frota: numeroFrota || null,
            cavalo_placa: cavaloPlaca,
            cavalo_chassi: cavaloChassi || null,
            cavalo_tara: cavaloTaraRaw !== "" ? Number(cavaloTaraRaw) : null,
            comprimento,
            composicao_principal: {
                comprimento,
                carreta1: prinC1,
                carreta2: prinC2,
                carreta3: prinC3
            },
            composicoes_complementares: composicoesCompLimpa,
            status: "Ativo"
        };

        const btn = document.getElementById("btnSalvarCombAET");
        if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Salvando...'; }

        try {
            await db.upsertCombinacaoAET(payload);
            await carregarTudo();
            window.alternarAbaCombinacoesAET("lista");

            if (typeof Swal !== "undefined") {
                Swal.fire({
                    icon: "success",
                    title: "Combinação Salva!",
                    text: `Cavalo ${cavaloPlaca} salvo com ${composicoesCompLimpa.length} composição(ões) complementar(es).`,
                    timer: 2000,
                    showConfirmButton: false,
                    background: "#1e293b",
                    color: "#f8fafc"
                });
            }
        } catch (err) {
            console.error("Erro ao salvar combinação AET:", err);
            alert("Erro ao salvar combinação AET: " + (err.message || err));
        } finally {
            if (btn) { btn.disabled = false; btn.innerHTML = '<i class="fas fa-save"></i> Salvar Combinação AET'; }
        }
    };

    window.excluirCombinacaoAET = async function(id, placa) {
        if (!confirm(`Deseja excluir a combinação AET do cavalo ${placa}?`)) return;
        try {
            await db.deleteCombinacaoAET(id);
            await carregarTudo();
        } catch (err) {
            console.error("Erro ao excluir:", err);
            alert("Erro ao excluir combinação: " + err.message);
        }
    };

    // =====================================================
    // EXPORTAÇÃO EXCEL MODERNA (EXCELJS — BORDAS, CORES E MESCLAGENS)
    // =====================================================
    async function carregarExcelJS() {
        if (window.ExcelJS) return window.ExcelJS;
        return new Promise((resolve, reject) => {
            const script = document.createElement("script");
            script.src = "https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js";
            script.onload = () => resolve(window.ExcelJS);
            script.onerror = () => reject(new Error("Não foi possível carregar o motor de estilo ExcelJS."));
            document.head.appendChild(script);
        });
    }

    async function gerarExcelCombinacoes(lista, nomeArquivo) {
        if (!lista || lista.length === 0) {
            alert("Não há combinações para exportar.");
            return;
        }

        let ExcelJS;
        try {
            ExcelJS = await carregarExcelJS();
        } catch (err) {
            alert(err.message);
            return;
        }

        const wb = new ExcelJS.Workbook();
        const ws = wb.addWorksheet("Relação de Composição", {
            views: [{ state: "frozen", ySplit: 3 }]
        });

        const operacaoTitulo = lista.length > 0 ? obterNomeOperacaoFilial(lista[0].filial_id) : obterNomeOperacaoFilial();

        ws.columns = [
            { width: 11 }, // A: Nº Frota
            { width: 18 }, // B: Operação
            { width: 12 }, // C: Cavalo Placa
            { width: 22 }, // D: Cavalo Chassi
            { width: 10 }, // E: Cavalo Tara
            { width: 15 }, // F: Composição
            { width: 13 }, // G: Comprimento
            { width: 12 }, // H: 1ª Placa
            { width: 21 }, // I: 1ª Chassi
            { width: 10 }, // J: 1ª Tara
            { width: 12 }, // K: 2ª Placa
            { width: 21 }, // L: 2ª Chassi
            { width: 10 }, // M: 2ª Tara
            { width: 12 }, // N: 3ª Placa
            { width: 21 }, // O: 3ª Chassi
            { width: 10 }  // P: 3ª Tara
        ];

        const bordaFina = { style: "thin", color: { argb: "FFCBD5E1" } };
        const bordaMedia = { style: "medium", color: { argb: "FF334155" } };
        const bordaPadrao = { top: bordaFina, left: bordaFina, bottom: bordaFina, right: bordaFina };
        const alignCenter = { horizontal: "center", vertical: "middle", wrapText: true };

        // LINHA 1: TÍTULO
        ws.mergeCells("A1:P1");
        const cellTitulo = ws.getCell("A1");
        cellTitulo.value = `RELAÇÃO DE COMPOSIÇÃO AET — OPERAÇÃO ${String(operacaoTitulo).toUpperCase()}`;
        cellTitulo.font = { name: "Calibri", size: 14, bold: true, color: { argb: "FFFFFFFF" } };
        cellTitulo.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F172A" } };
        cellTitulo.alignment = alignCenter;
        ws.getRow(1).height = 30;

        // LINHA 2: GRUPOS
        const row2 = ws.getRow(2);
        row2.height = 24;
        ws.mergeCells("A2:A3"); ws.getCell("A2").value = "Nº Frota";
        ws.mergeCells("B2:B3"); ws.getCell("B2").value = "Operação";
        ws.mergeCells("C2:E2"); ws.getCell("C2").value = "CAVALO";
        ws.mergeCells("F2:G2"); ws.getCell("F2").value = "AET";
        ws.mergeCells("H2:J2"); ws.getCell("H2").value = "1ª CARRETA TRANSTORA";
        ws.mergeCells("K2:M2"); ws.getCell("K2").value = "2ª CARRETA TRANSTORA";
        ws.mergeCells("N2:P2"); ws.getCell("N2").value = "3ª CARRETA TRANSTORA";

        // LINHA 3: SUBCABEÇALHO
        const row3 = ws.getRow(3);
        row3.height = 22;
        const subHeaders = [
            "", "",
            "PLACA", "Chassi", "Tara (kg)",
            "Composição", "Comprimento",
            "PLACA", "Chassi", "Tara (kg)",
            "PLACA", "Chassi", "Tara (kg)",
            "PLACA", "Chassi", "Tara (kg)"
        ];
        subHeaders.forEach((txt, i) => {
            if (i >= 2) row3.getCell(i + 1).value = txt;
        });

        const corGrupo = (col) => {
            if (col <= 2) return "FF1E293B";
            if (col <= 5) return "FF1E3A8A";
            if (col <= 7) return "FF334155";
            return "FF065F46";
        };

        for (let c = 1; c <= 16; c++) {
            const cell2 = row2.getCell(c);
            cell2.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FFFFFFFF" } };
            cell2.fill = { type: "pattern", pattern: "solid", fgColor: { argb: corGrupo(c) } };
            cell2.alignment = alignCenter;
            cell2.border = bordaPadrao;

            const cell3 = row3.getCell(c);
            cell3.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FFF8FAFC" } };
            cell3.fill = { type: "pattern", pattern: "solid", fgColor: { argb: c <= 2 ? "FF1E293B" : "FF334155" } };
            cell3.alignment = alignCenter;
            cell3.border = { ...bordaPadrao, bottom: bordaMedia };
        }

        // LINHAS DE DADOS
        let linhaAtual = 4;

        lista.forEach((c) => {
            const p = c.composicao_principal || {};
            const comps = Array.isArray(c.composicoes_complementares) ? c.composicoes_complementares : [];
            const nomeOp = obterNomeOperacaoFilial(c.filial_id);
            const linhaInicioCavalo = linhaAtual;

            // Linha Principal
            const rPrin = ws.getRow(linhaAtual);
            rPrin.height = 22;
            rPrin.values = [
                c.numero_frota || "-",
                nomeOp,
                c.cavalo_placa || "-",
                c.cavalo_chassi || "-",
                c.cavalo_tara !== null && c.cavalo_tara !== "" ? Number(c.cavalo_tara) : "-",
                "Principal",
                Number(p.comprimento || c.comprimento || 28.20),
                p.carreta1?.placa || "-", p.carreta1?.chassi || "-", p.carreta1?.tara ? Number(p.carreta1.tara) : "-",
                p.carreta2?.placa || "-", p.carreta2?.chassi || "-", p.carreta2?.tara ? Number(p.carreta2.tara) : "-",
                p.carreta3?.placa || "-", p.carreta3?.chassi || "-", p.carreta3?.tara ? Number(p.carreta3.tara) : "-"
            ];

            for (let col = 1; col <= 16; col++) {
                const cell = rPrin.getCell(col);
                cell.alignment = alignCenter;
                cell.border = { ...bordaPadrao, top: bordaMedia };
                cell.font = {
                    name: "Calibri",
                    size: 10,
                    bold: [1, 3, 6, 8, 11, 14].includes(col),
                    color: { argb: col === 6 ? "FF065F46" : "FF0F172A" }
                };
                cell.fill = {
                    type: "pattern",
                    pattern: "solid",
                    fgColor: { argb: col >= 6 ? "FFECFDF5" : "FFFFFFFF" }
                };
                if (col === 7 && typeof cell.value === "number") cell.numFmt = "0.00";
                if ([5, 10, 13, 16].includes(col) && typeof cell.value === "number") cell.numFmt = "#,##0";
            }

            linhaAtual++;

            // Linhas Complementares
            const linhaInicioComp = linhaAtual;
            comps.forEach((comp, idx) => {
                const rComp = ws.getRow(linhaAtual);
                rComp.height = 20;
                rComp.values = [
                    "", "", "", "", "",
                    idx === 0 ? "Complementar" : "",
                    Number(comp.comprimento || c.comprimento || 28.20),
                    comp.carreta1?.placa || "-", comp.carreta1?.chassi || "-", comp.carreta1?.tara ? Number(comp.carreta1.tara) : "-",
                    comp.carreta2?.placa || "-", comp.carreta2?.chassi || "-", comp.carreta2?.tara ? Number(comp.carreta2.tara) : "-",
                    comp.carreta3?.placa || "-", comp.carreta3?.chassi || "-", comp.carreta3?.tara ? Number(comp.carreta3.tara) : "-"
                ];

                const bgZebra = idx % 2 === 0 ? "FFFFFFFF" : "FFF8FAFC";
                for (let col = 1; col <= 16; col++) {
                    const cell = rComp.getCell(col);
                    cell.alignment = alignCenter;
                    cell.border = bordaPadrao;
                    cell.font = {
                        name: "Calibri",
                        size: 10,
                        bold: [6, 8, 11, 14].includes(col),
                        color: { argb: col === 6 ? "FF1E3A8A" : "FF1E293B" }
                    };
                    cell.fill = {
                        type: "pattern",
                        pattern: "solid",
                        fgColor: { argb: col === 6 ? "FFEFF6FF" : bgZebra }
                    };
                    if (col === 7 && typeof cell.value === "number") cell.numFmt = "0.00";
                    if ([10, 13, 16].includes(col) && typeof cell.value === "number") cell.numFmt = "#,##0";
                }
                linhaAtual++;
            });

            const linhaFimCavalo = linhaAtual - 1;

            // Mescla verticalmente os dados do Cavalo (colunas A até E)
            if (linhaFimCavalo > linhaInicioCavalo) {
                for (let col = 1; col <= 5; col++) {
                    ws.mergeCells(linhaInicioCavalo, col, linhaFimCavalo, col);
                }
            }

            // Mescla verticalmente a etiqueta "Complementar" (coluna F)
            if (comps.length > 1) {
                ws.mergeCells(linhaInicioComp, 6, linhaFimCavalo, 6);
            }

            // Borda inferior mais forte fechando o bloco do cavalo
            for (let col = 1; col <= 16; col++) {
                const cellFim = ws.getRow(linhaFimCavalo).getCell(col);
                cellFim.border = { ...cellFim.border, bottom: bordaMedia };
            }
        });

        const buffer = await wb.xlsx.writeBuffer();
        const blob = new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = nomeArquivo;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
    }

    window.exportarTodasCombinacoesExcel = function() {
        const lista = obterCombinacoesFiltradas();
        const hoje = new Date().toISOString().slice(0, 10);
        gerarExcelCombinacoes(lista, `Relacao_Combinacoes_AET_${hoje}.xlsx`);
    };

    window.exportarCombinacaoUnicaExcel = function(id) {
        const item = combinacoesSalvas.find(c => c.id === id);
        if (!item) return;
        gerarExcelCombinacoes([item], `Combinacao_AET_${item.cavalo_placa}.xlsx`);
    };

    await carregarTudo();
};