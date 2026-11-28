/* =========================================================
   MÓDULO: COMBINAÇÕES AET (CAVALO + PRINCIPAL + COMPLEMENTARES)
   - Integrado com Cadastro Frota (frotas_manutencao)
   - Mostra sugestões automáticas (só salva após confirmação)
   - Integrado com frotas_documentos (chassis do CRLV)
   - Reaproveita automaticamente taras já digitadas para qualquer placa
   - Exportação para Excel (.xlsx) no padrão Relação de Composição
   ========================================================= */

window.initFrotaCombinacoesAET = async function() {
    let combinacoesSalvas = [];
    let frotasManutencao = [];
    let documentosCRLV = [];
    let mapaFiliais = {};
    let mapaCRLVPorPlaca = new Map();
    let mapaTaraConhecida = new Map();

    // Estado atual do editor
    let complementaresSelecionadas = []; // Array de { key, go, comprimento, carreta1, carreta2, carreta3 }

    const normPlaca = (p) => (p || "").toUpperCase().replace(/[^A-Z0-9]/g, "").trim();

    function isUsuarioGlobal() {
        return !!(window.currentUser && (
            window.currentUser.role === 'SuperAdmin' ||
            window.currentUser.filial_id === null ||
            window.currentUser.is_global_session === true
        ));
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
            const [filiais, combs, manut, docs] = await Promise.all([
                isGlobal && typeof db.getTodasFiliaisAdmin === "function"
                    ? db.getTodasFiliaisAdmin()
                    : (typeof db.getFiliais === "function" ? db.getFiliais() : Promise.resolve([])),
                typeof db.getCombinacoesAET === "function" ? db.getCombinacoesAET() : Promise.resolve([]),
                typeof db.getFrotasManutencaoAtivas === "function" ? db.getFrotasManutencaoAtivas() : Promise.resolve([]),
                typeof db.getFrotasDocumentos === "function" ? db.getFrotasDocumentos() : Promise.resolve([])
            ]);

            combinacoesSalvas = combs || [];
            frotasManutencao = manut || [];
            documentosCRLV = docs || [];

            montarMapasAuxiliares(filiais || []);
            popularSelectsFilial(filiais || []);
            window.onMudarFilialCombAET();
            atualizarKPIs();
            window.renderizarListaCombinacoesAET();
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

        // Mapa de CRLVs por placa
        mapaCRLVPorPlaca = new Map();
        documentosCRLV.forEach(d => {
            const p = normPlaca(d.placa);
            if (p && !mapaCRLVPorPlaca.has(p)) {
                mapaCRLVPorPlaca.set(p, d);
            }
        });

        // Mapa de Taras já conhecidas em combinações anteriores (evita redigitar)
        mapaTaraConhecida = new Map();
        const registrarTara = (placa, tara) => {
            const p = normPlaca(placa);
            if (p && tara !== null && tara !== undefined && tara !== "" && !isNaN(Number(tara))) {
                mapaTaraConhecida.set(p, Number(tara));
            }
        };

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
        const selForm = document.getElementById("combFilialSelect");
        const isGlobal = isUsuarioGlobal();

        if (selFiltro) {
            if (isGlobal) {
                selFiltro.style.display = "inline-block";
                selFiltro.innerHTML = '<option value="TODAS">Todas as Filiais</option>' +
                    filiais.map(f => `<option value="${f.id}">${f.nome}</option>`).join("");
            } else {
                selFiltro.style.display = "none";
            }
        }

        if (selForm) {
            if (isGlobal) {
                selForm.disabled = false;
                selForm.innerHTML = filiais.map(f => `<option value="${f.id}">${f.nome}</option>`).join("");
                if (window.currentUser && window.currentUser.filial_id) {
                    selForm.value = window.currentUser.filial_id;
                }
            } else if (window.currentUser && window.currentUser.filial_id) {
                const fid = window.currentUser.filial_id;
                selForm.innerHTML = `<option value="${fid}" selected>${mapaFiliais[fid] || `Filial ${fid}`}</option>`;
                selForm.disabled = true;
            }
        }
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
    }

    // =====================================================
    // NAVEGAÇÃO ENTRE ABAS
    // =====================================================
    window.alternarAbaCombinacoesAET = function(aba) {
        const btnLista = document.getElementById("btnTabAetLista");
        const btnEditor = document.getElementById("btnTabAetEditor");
        const divLista = document.getElementById("abaAetLista");
        const divEditor = document.getElementById("abaAetEditor");

        if (aba === "lista") {
            btnLista.classList.add("active");
            btnEditor.classList.remove("active");
            divLista.classList.remove("aet-hidden");
            divEditor.classList.add("aet-hidden");
            window.renderizarListaCombinacoesAET();
        } else {
            btnEditor.classList.add("active");
            btnLista.classList.remove("active");
            divEditor.classList.remove("aet-hidden");
            divLista.classList.add("aet-hidden");
            window.onMudarFilialCombAET();
        }
    };

    // =====================================================
    // ABA 1: LISTAGEM DE COMBINAÇÕES + SUGESTÕES DO CADASTRO FROTA
    // =====================================================
    function obterCombinacoesFiltradas() {
        const isGlobal = isUsuarioGlobal();
        const filtroFilial = isGlobal ? (document.getElementById("filtroFilialAetComb")?.value || "TODAS") : String(window.currentUser?.filial_id || "TODAS");
        const filtroOp = document.getElementById("filtroOperacaoAetComb")?.value || "TODAS";
        const busca = (document.getElementById("buscaAetComb")?.value || "").toLowerCase().trim();

        return combinacoesSalvas.filter(c => {
            if (filtroFilial !== "TODAS" && String(c.filial_id) !== String(filtroFilial)) return false;
            if (filtroOp !== "TODAS" && (c.operacao || "").toUpperCase() !== filtroOp) return false;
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
                const nomeFilial = mapaFiliais[c.filial_id] || `Filial ${c.filial_id}`;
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
                                <span class="badge-filial">${nomeFilial}</span>
                                <span class="badge-filial" style="color: #fbbf24;">Op: ${c.operacao || "BA"}</span>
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

        // Bloco de Sugestões do Cadastro Frota (Não salvas até o usuário confirmar)
        let htmlSugestoes = "";
        if (sugestoes.length > 0) {
            const linhasSug = sugestoes.map(f => {
                const nomeFilial = mapaFiliais[f.filial_id] || `Filial ${f.filial_id || 1}`;
                const placaCav = normPlaca(f.cavalo);
                const docCav = mapaCRLVPorPlaca.get(placaCav);
                const c1 = f.carreta1 ? normPlaca(f.carreta1) : "-";
                const c2 = f.carreta2 ? normPlaca(f.carreta2) : "-";
                const c3 = f.carreta3 ? normPlaca(f.carreta3) : "-";
                const badgeStatus = f.status === "Reserva"
                    ? '<span class="badge-status warn" style="font-size:0.7rem;">Reserva</span>'
                    : '<span class="badge-status ok" style="font-size:0.7rem;">Ativo</span>';

                return `
                    <tr>
                        <td><span class="badge-filial">${nomeFilial}</span></td>
                        <td><strong>${f.numero_frota || f.frota || "-"}</strong></td>
                        <td>
                            <strong style="color:#fff;">${placaCav}</strong> ${badgeStatus}
                            <div style="font-size:0.72rem; color:#94a3b8; font-family:monospace;">${docCav?.chassi || "Chassi sem CRLV"}</div>
                        </td>
                        <td><strong style="color:#60a5fa;">${f.go || "-"}</strong></td>
                        <td>${c1}</td>
                        <td>${c2}</td>
                        <td>${c3}</td>
                        <td style="text-align: right;">
                            <button class="btn-primary-green" style="padding: 6px 12px; font-size: 0.8rem;" onclick="window.abrirSugestaoCadastroFrota('${placaCav}', ${f.filial_id || 1})">
                                <i class="fas fa-magic"></i> Montar / Confirmar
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
                                <i class="fas fa-lightbulb"></i> Sugestões do Cadastro Frota (${sugestoes.length} pendente(s) de confirmação)
                            </h3>
                            <p style="color: var(--text-secondary); font-size: 0.82rem; margin: 4px 0 0 0;">
                                Conjuntos atuais vindos do menu Cadastro Frota. Clique em <strong>Montar / Confirmar</strong> para revisar, escolher as complementares e salvar.
                            </p>
                        </div>
                    </div>
                    <div class="table-responsive" style="overflow-x: auto;">
                        <table class="data-table-modern" style="width: 100%; border-collapse: collapse; min-width: 820px;">
                            <thead>
                                <tr>
                                    <th>Filial</th>
                                    <th>Nº Frota</th>
                                    <th>Cavalo</th>
                                    <th>Nº GO</th>
                                    <th>1ª Carreta (Sugestão)</th>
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
                    <p style="font-size: 0.85rem; margin: 0;">Clique em <strong>Nova Combinação</strong> para montar manualmente.</p>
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

    window.onMudarFilialCombAET = function() {
        const filialId = document.getElementById("combFilialSelect")?.value;
        const conjuntos = obterConjuntosDaFilial(filialId);

        const selCavalo = document.getElementById("combCavaloSelect");
        if (selCavalo) {
            const valorAtual = selCavalo.value;
            const cavalos = conjuntos.filter(ehCavaloElegivel);
            selCavalo.innerHTML = '<option value="">-- Selecione o Cavalo --</option>' +
                cavalos.map(f => {
                    const placa = normPlaca(f.cavalo);
                    const frota = f.numero_frota || f.frota || "-";
                    const jaConfig = combinacoesSalvas.some(c => normPlaca(c.cavalo_placa) === placa && String(c.filial_id) === String(f.filial_id));
                    return `<option value="${placa}">${placa} | Frota: ${frota}${f.go ? ` | GO: ${f.go}` : ""}${f.status === "Reserva" ? " [RESERVA]" : ""}${jaConfig ? " (Já salvo)" : ""}</option>`;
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

        document.getElementById("combCavaloSelect").value = "";
        document.getElementById("combNumeroFrota").value = "";
        document.getElementById("combOperacao").value = "BA";
        document.getElementById("combCavaloPlaca").value = "";
        document.getElementById("combCavaloChassi").value = "";
        document.getElementById("combCavaloTara").value = "";
        document.getElementById("combComprimento").value = "28.20";
        document.getElementById("combPrincipalConjuntoSelect").value = "";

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
        document.getElementById("combOperacao").value = comb.operacao || "BA";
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
        document.getElementById("combCavaloChassi").value = docCavalo ? (docCavalo.chassi || "") : "";
        document.getElementById("combCavaloTara").value = mapaTaraConhecida.has(placa) ? mapaTaraConhecida.get(placa) : "";
        if (docCavalo && docCavalo.uf) {
            document.getElementById("combOperacao").value = docCavalo.uf;
        }

        // Já sugere como Composição Principal o conjunto atual do cavalo na frotas_manutencao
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

        // Remove das complementares se esse conjunto estava lá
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
    // SALVAR E EXCLUIR
    // =====================================================
    window.salvarCombinacaoAET = async function() {
        const filialId = parseInt(document.getElementById("combFilialSelect")?.value, 10);
        const cavaloPlaca = normPlaca(document.getElementById("combCavaloPlaca")?.value);
        const numeroFrota = (document.getElementById("combNumeroFrota")?.value || "").trim();
        const operacao = (document.getElementById("combOperacao")?.value || "BA").toUpperCase().trim();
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
    // EXPORTAÇÃO EXCEL (LAYOUT RELAÇÃO DE COMPOSIÇÃO)
    // =====================================================
    function gerarExcelCombinacoes(lista, nomeArquivo) {
        if (typeof XLSX === "undefined") {
            alert("Biblioteca XLSX não carregada.");
            return;
        }
        if (!lista || lista.length === 0) {
            alert("Não há combinações para exportar.");
            return;
        }

        const aoa = [
            ["Relação de Composição - Operação Florestal", "", "", "", "", "", "", "", "", "", "", "", "", "", "", ""],
            ["Nº Frota", "Operação", "CAVALO", "", "", "AET", "", "1ª CARRETA TRANSTORA", "", "", "2ª CARRETA TRANSTORA", "", "", "3ª CARRETA TRANSTORA", "", ""],
            ["", "", "PLACA", "Chassi", "Tara", "Composição", "Comprimento", "PLACA", "Chassi", "Tara", "PLACA", "Chassi", "Tara", "PLACA", "Chassi", "Tara"]
        ];

        lista.forEach(c => {
            const p = c.composicao_principal || {};
            aoa.push([
                c.numero_frota || "",
                c.operacao || "BA",
                c.cavalo_placa || "",
                c.cavalo_chassi || "",
                c.cavalo_tara ?? "",
                "Principal",
                Number(p.comprimento || c.comprimento || 28.20),
                p.carreta1?.placa || "", p.carreta1?.chassi || "", p.carreta1?.tara ?? "",
                p.carreta2?.placa || "", p.carreta2?.chassi || "", p.carreta2?.tara ?? "",
                p.carreta3?.placa || "", p.carreta3?.chassi || "", p.carreta3?.tara ?? ""
            ]);

            (c.composicoes_complementares || []).forEach((comp, idx) => {
                aoa.push([
                    "", "", "", "", "",
                    idx === 0 ? "Complementar" : "",
                    Number(comp.comprimento || c.comprimento || 28.20),
                    comp.carreta1?.placa || "", comp.carreta1?.chassi || "", comp.carreta1?.tara ?? "",
                    comp.carreta2?.placa || "", comp.carreta2?.chassi || "", comp.carreta2?.tara ?? "",
                    comp.carreta3?.placa || "", comp.carreta3?.chassi || "", comp.carreta3?.tara ?? ""
                ]);
            });
        });

        const ws = XLSX.utils.aoa_to_sheet(aoa);
        ws["!merges"] = [
            { s: { r: 0, c: 0 }, e: { r: 0, c: 15 } },
            { s: { r: 1, c: 0 }, e: { r: 2, c: 0 } },
            { s: { r: 1, c: 1 }, e: { r: 2, c: 1 } },
            { s: { r: 1, c: 2 }, e: { r: 1, c: 4 } },
            { s: { r: 1, c: 5 }, e: { r: 1, c: 6 } },
            { s: { r: 1, c: 7 }, e: { r: 1, c: 9 } },
            { s: { r: 1, c: 10 }, e: { r: 1, c: 12 } },
            { s: { r: 1, c: 13 }, e: { r: 1, c: 15 } }
        ];
        ws["!cols"] = [
            { wch: 10 }, { wch: 10 },
            { wch: 11 }, { wch: 22 }, { wch: 9 },
            { wch: 14 }, { wch: 13 },
            { wch: 11 }, { wch: 20 }, { wch: 9 },
            { wch: 11 }, { wch: 20 }, { wch: 9 },
            { wch: 11 }, { wch: 20 }, { wch: 9 }
        ];

        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, "Relacao_Composicao");
        XLSX.writeFile(wb, nomeArquivo);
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