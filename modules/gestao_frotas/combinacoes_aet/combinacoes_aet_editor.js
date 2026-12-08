/* =========================================================
   MÓDULO: COMBINAÇÕES AET — LISTAGEM, SUGESTÕES E EDITOR
   - Renderiza Combinações Cadastradas + Sugestões do Cadastro Frota
   - Montagem / Edição de Cavalo + Principal + Complementares
   - Importação direta de Licença AET (Federal / Estadual)
   ========================================================= */

(function() {
    function extrairDadosDeLicencaAET(aet) {
        const A = window.CombAet;
        const st = A.state;
        const placaCavalo = A.normPlaca(aet.placa_cavalo);
        const comprimento = A.parseComprimentoNum(aet.comprimento);

        const cavalo = {
            placa: placaCavalo,
            chassi: (aet.chassi || st.mapaCRLVPorPlaca.get(placaCavalo)?.chassi || "").toUpperCase(),
            tara: A.parseTaraKg(aet.tara) !== "" ? A.parseTaraKg(aet.tara) : (st.mapaTaraConhecida.get(placaCavalo) ?? "")
        };

        const metaAetPorPlaca = new Map();
        const registrarMeta = (obj) => {
            if (!obj || !obj.placa) return;
            const p = A.normPlaca(obj.placa);
            if (!p) return;
            metaAetPorPlaca.set(p, {
                chassi: (obj.chassi || "").toUpperCase(),
                tara: A.parseTaraKg(obj.tara)
            });
        };

        let principalPlacas = [];
        let extrasPlacas = [];

        if (aet.tipo === "FEDERAL") {
            const uComps = A.safeParseArray(aet.unidades_complementares);
            const cComps = A.safeParseArray(aet.carretas_complementares);
            uComps.forEach(registrarMeta);
            cComps.forEach(registrarMeta);

            principalPlacas = uComps.map(u => A.normPlaca(u.placa)).filter(Boolean).slice(0, 3);
            const setPrin = new Set(principalPlacas);
            extrasPlacas = cComps.map(c => A.normPlaca(c.placa)).filter(p => p && !setPrin.has(p));
        } else {
            principalPlacas = [aet.placa_reb1, aet.placa_reb2, aet.placa_reb3].map(A.normPlaca).filter(Boolean);
            const setPrin = new Set(principalPlacas);
            extrasPlacas = A.safeParseArray(aet.placas_adicionais).map(A.normPlaca).filter(p => p && !setPrin.has(p));
        }

        const montarCarreta = (placa) => {
            if (!placa) return { placa: "", chassi: "", tara: "" };
            const meta = metaAetPorPlaca.get(placa);
            return A.criarObjCarreta(placa, meta?.chassi || "", meta?.tara !== undefined ? meta.tara : "");
        };

        const principal = {
            comprimento,
            carreta1: montarCarreta(principalPlacas[0]),
            carreta2: montarCarreta(principalPlacas[1]),
            carreta3: montarCarreta(principalPlacas[2])
        };

        const setExtrasRestantes = new Set(extrasPlacas);
        const complementares = [];

        st.frotasBase.forEach(f => {
            const c1 = A.normPlaca(f.carreta1);
            const c2 = A.normPlaca(f.carreta2);
            const c3 = A.normPlaca(f.carreta3);
            if (!c1) return;

            const trio = [c1, c2, c3].filter(Boolean);
            const todasNoExtra = trio.length > 0 && trio.every(p => setExtrasRestantes.has(p));
            if (todasNoExtra) {
                trio.forEach(p => setExtrasRestantes.delete(p));
                complementares.push({
                    key: A.chaveConjunto(c1, c2, c3),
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
                key: A.chaveConjunto(p1, p2, p3),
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
    // LISTAGEM DE COMBINAÇÕES + SUGESTÕES
    // =====================================================
    window.CombAet.obterCombinacoesFiltradas = function() {
        const A = window.CombAet;
        const st = A.state;
        const isGlobal = A.isUsuarioGlobal();
        const filtroFilial = isGlobal ? (document.getElementById("filtroFilialAetComb")?.value || "TODAS") : String(window.currentUser?.filial_id || "TODAS");
        const busca = (document.getElementById("buscaAetComb")?.value || "").toLowerCase().trim();

        return st.combinacoesSalvas.filter(c => {
            if (filtroFilial !== "TODAS" && String(c.filial_id) !== String(filtroFilial)) return false;
            if (busca && !JSON.stringify(c).toLowerCase().includes(busca)) return false;
            return true;
        });
    };

    function obterSugestoesCadastroFrota() {
        const A = window.CombAet;
        const st = A.state;
        const isGlobal = A.isUsuarioGlobal();
        const filtroFilial = isGlobal ? (document.getElementById("filtroFilialAetComb")?.value || "TODAS") : String(window.currentUser?.filial_id || "TODAS");
        const busca = (document.getElementById("buscaAetComb")?.value || "").toLowerCase().trim();

        const chavesSalvas = new Set(st.combinacoesSalvas.map(c => `${c.filial_id || 1}_${A.normPlaca(c.cavalo_placa)}`));

        return st.frotasBase.filter(f => {
            if (!A.ehCavaloElegivel(f)) return false;
            if (filtroFilial !== "TODAS" && String(f.filial_id) !== String(filtroFilial)) return false;

            const chave = `${f.filial_id || 1}_${A.normPlaca(f.cavalo)}`;
            if (chavesSalvas.has(chave)) return false;

            if (busca) {
                const texto = `${f.numero_frota || ""} ${f.frota || ""} ${f.cavalo || ""} ${f.go || ""} ${f.carreta1 || ""} ${f.carreta2 || ""} ${f.carreta3 || ""}`.toLowerCase();
                if (!texto.includes(busca)) return false;
            }
            return true;
        });
    }

    window.renderizarListaCombinacoesAET = function() {
        const A = window.CombAet;
        const st = A.state;
        const container = document.getElementById("containerListaCombinacoesAET");
        if (!container) return;

        const lista = A.obterCombinacoesFiltradas();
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
                const nomeFilial = A.obterNomeOperacaoFilial(c.filial_id);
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
                const nomeFilial = A.obterNomeOperacaoFilial(f.filial_id || 1);
                const placaCav = A.normPlaca(f.cavalo);
                const docCav = st.mapaCRLVPorPlaca.get(placaCav);
                const aetsCav = st.mapaAetsPorCavalo.get(placaCav) || [];

                const c1 = f.carreta1 ? A.normPlaca(f.carreta1) : "-";
                const c2 = f.carreta2 ? A.normPlaca(f.carreta2) : "-";
                const c3 = f.carreta3 ? A.normPlaca(f.carreta3) : "-";
                const badgeStatus = String(f.status || "").toUpperCase() === "RESERVA"
                    ? '<span class="badge-status warn" style="font-size:0.7rem;">Reserva</span>'
                    : '<span class="badge-status ok" style="font-size:0.7rem;">Ativo</span>';

                const badgesAet = aetsCav.length > 0
                    ? `<div style="margin-top:4px; display:flex; gap:4px; flex-wrap:wrap;">${aetsCav.map(a => `<span class="aet-badge-licenca"><i class="fas fa-id-card"></i> AET ${a.tipo}</span>`).join("")}</div>`
                    : `<div style="margin-top:4px;"><span class="aet-badge-critico" style="font-size:0.68rem;">Sem AET</span></div>`;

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
                                <i class="fas fa-lightbulb"></i> Frotas Cadastradas sem Combinação Salva (${sugestoes.length} pendente(s))
                            </h3>
                            <p style="color: var(--text-secondary); font-size: 0.82rem; margin: 4px 0 0 0;">
                                Use <strong>Puxar da AET</strong> para importar automaticamente da licença lançada, ou <strong>Montar</strong> para partir do engate atual.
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

    // =====================================================
    // EDITOR / MONTAGEM
    // =====================================================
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

    function obterKeyPrincipalAtual() {
        return window.CombAet.chaveConjunto(
            document.getElementById("prinC1Placa")?.value,
            document.getElementById("prinC2Placa")?.value,
            document.getElementById("prinC3Placa")?.value
        );
    }

    function popularSelectLicencasEditor(filialId) {
        const A = window.CombAet;
        const st = A.state;
        const selLic = document.getElementById("combLicencaAetSelect");
        if (!selLic) return;

        const aetsFilial = st.licencasAET.filter(a => !filialId || !a.filial_id || String(a.filial_id) === String(filialId));
        selLic.innerHTML = '<option value="">-- Puxar placas de uma Licença (AET) --</option>' +
            aetsFilial.map(a => {
                const cav = A.normPlaca(a.placa_cavalo) || "S/Cavalo";
                const val = `${a.tipo}|${a.numero_aet}`;
                return `<option value="${val}">[${a.tipo}] ${cav} — AET ${a.numero_aet}${a.uf ? ` (${a.uf})` : ""}</option>`;
            }).join("");
    }

    function renderizarTabelaCompEdit() {
        const st = window.CombAet.state;
        const wrapper = document.getElementById("wrapperTabelaCompEdit");
        const tbody = document.getElementById("tbodyCompEdit");
        const elCount = document.getElementById("countCompSelecionadas");

        if (elCount) elCount.textContent = st.complementaresSelecionadas.length;
        if (!wrapper || !tbody) return;

        if (st.complementaresSelecionadas.length === 0) {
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

        tbody.innerHTML = st.complementaresSelecionadas.map((item, idx) => `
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

    function aplicarObjetoLicencaNoEditor(aet) {
        if (!aet) return;
        const A = window.CombAet;
        const st = A.state;
        const extraido = extrairDadosDeLicencaAET(aet);
        const placaCav = extraido.cavalo.placa;
        const filialId = document.getElementById("combFilialSelect")?.value;
        const itemFrota = st.frotasBase.find(f => A.normPlaca(f.cavalo) === placaCav && (!filialId || String(f.filial_id) === String(filialId)));

        const selCav = document.getElementById("combCavaloSelect");
        if (selCav) selCav.value = placaCav;

        document.getElementById("combCavaloPlaca").value = placaCav;
        document.getElementById("combNumeroFrota").value = itemFrota ? (itemFrota.numero_frota || itemFrota.frota || "") : "";
        document.getElementById("combOperacao").value = A.obterNomeOperacaoFilial(filialId);
        document.getElementById("combCavaloChassi").value = extraido.cavalo.chassi || "";
        document.getElementById("combCavaloTara").value = extraido.cavalo.tara ?? "";
        document.getElementById("combComprimento").value = Number(extraido.comprimento || 28.20).toFixed(2);

        preencherCamposPrincipal(extraido.principal);

        st.complementaresSelecionadas = extraido.complementares;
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

    window.abrirSugestaoCadastroFrota = function(placaCavalo, filialId) {
        window.CombAet.state.complementaresSelecionadas = [];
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
        const A = window.CombAet;
        const aetsCav = A.state.mapaAetsPorCavalo.get(A.normPlaca(placaCavalo)) || [];
        if (aetsCav.length === 0) {
            window.abrirSugestaoCadastroFrota(placaCavalo, filialId);
            return;
        }
        const aetEscolhida = aetsCav.find(a => a.tipo === "FEDERAL") || aetsCav[0];

        A.state.complementaresSelecionadas = [];
        window.alternarAbaCombinacoesAET("editor");

        const selFilial = document.getElementById("combFilialSelect");
        if (selFilial && filialId) selFilial.value = filialId;
        window.onMudarFilialCombAET();

        aplicarObjetoLicencaNoEditor(aetEscolhida);
    };

    window.aplicarLicencaAetSelecionada = function() {
        const sel = document.getElementById("combLicencaAetSelect");
        if (!sel || !sel.value) {
            alert("Selecione uma Licença AET na lista ao lado primeiro.");
            return;
        }
        const [tipo, numero] = sel.value.split("|");
        const aet = window.CombAet.state.licencasAET.find(a => a.tipo === tipo && String(a.numero_aet) === String(numero));
        if (!aet) return;
        aplicarObjetoLicencaNoEditor(aet);
    };

    window.onMudarFilialCombAET = function() {
        const A = window.CombAet;
        const st = A.state;
        const filialId = document.getElementById("combFilialSelect")?.value;
        const conjuntos = A.obterConjuntosDaFilial(filialId);

        const inpOp = document.getElementById("combOperacao");
        if (inpOp) inpOp.value = A.obterNomeOperacaoFilial(filialId);

        popularSelectLicencasEditor(filialId);

        const selCavalo = document.getElementById("combCavaloSelect");
        if (selCavalo) {
            const valorAtual = selCavalo.value;
            const cavalos = conjuntos.filter(A.ehCavaloElegivel);
            selCavalo.innerHTML = '<option value="">-- Selecione o Cavalo --</option>' +
                cavalos.map(f => {
                    const placa = A.normPlaca(f.cavalo);
                    const frota = f.numero_frota || f.frota || "-";
                    const jaConfig = st.combinacoesSalvas.some(c => A.normPlaca(c.cavalo_placa) === placa && String(c.filial_id) === String(f.filial_id));
                    const temAet = st.mapaAetsPorCavalo.has(placa) ? " ★AET" : " [SEM AET]";
                    return `<option value="${placa}">${placa} | Frota: ${frota}${f.go ? ` | GO: ${f.go}` : ""}${String(f.status || "").toUpperCase() === "RESERVA" ? " [RESERVA]" : ""}${temAet}${jaConfig ? " (Já salvo)" : ""}</option>`;
                }).join("");
            if (valorAtual) selCavalo.value = valorAtual;
        }

        const selPrin = document.getElementById("combPrincipalConjuntoSelect");
        if (selPrin) {
            const valorAtualPrin = selPrin.value;
            const vistos = new Set();
            const opts = [];
            conjuntos.filter(f => f.carreta1).forEach(f => {
                const key = A.chaveConjunto(f.carreta1, f.carreta2, f.carreta3);
                if (vistos.has(key)) return;
                vistos.add(key);
                const placas = [f.carreta1, f.carreta2, f.carreta3].filter(Boolean).join(" + ");
                const origem = (f.categoria || "").toUpperCase() === "CARRETA" ? "Carreta Unificada" : `Cavalo ${f.cavalo}`;
                opts.push(`<option value="${key}">${f.go ? `${f.go} — ` : ""}${placas} (${origem})</option>`);
            });
            selPrin.innerHTML = '<option value="">-- Carregar de um conjunto do Cadastro Frota --</option>' + opts.join("");
            if (valorAtualPrin) selPrin.value = valorAtualPrin;
        }

        window.renderizarChecklistComplementares();
    };

    window.abrirNovaCombinacaoAET = function() {
        const A = window.CombAet;
        A.state.complementaresSelecionadas = [];
        window.alternarAbaCombinacoesAET("editor");

        const filialId = document.getElementById("combFilialSelect")?.value;
        document.getElementById("combCavaloSelect").value = "";
        document.getElementById("combNumeroFrota").value = "";
        document.getElementById("combOperacao").value = A.obterNomeOperacaoFilial(filialId);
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
        const A = window.CombAet;
        const st = A.state;
        const comb = st.combinacoesSalvas.find(c => c.id === id);
        if (!comb) return;

        window.alternarAbaCombinacoesAET("editor");

        const selFilial = document.getElementById("combFilialSelect");
        if (selFilial && comb.filial_id) selFilial.value = comb.filial_id;
        window.onMudarFilialCombAET();

        const placaCav = A.normPlaca(comb.cavalo_placa);
        document.getElementById("combCavaloSelect").value = placaCav;
        document.getElementById("combNumeroFrota").value = comb.numero_frota || "";
        document.getElementById("combOperacao").value = A.obterNomeOperacaoFilial(comb.filial_id);
        document.getElementById("combCavaloPlaca").value = placaCav;
        document.getElementById("combCavaloChassi").value = comb.cavalo_chassi || "";
        document.getElementById("combCavaloTara").value = comb.cavalo_tara ?? "";
        document.getElementById("combComprimento").value = comb.comprimento ?? "28.20";

        preencherCamposPrincipal(comb.composicao_principal || {});

        st.complementaresSelecionadas = (comb.composicoes_complementares || []).map(item => ({
            key: A.chaveConjunto(item.carreta1?.placa, item.carreta2?.placa, item.carreta3?.placa),
            go: item.go || "",
            comprimento: item.comprimento || comb.comprimento || 28.20,
            carreta1: A.criarObjCarreta(item.carreta1?.placa, item.carreta1?.chassi, item.carreta1?.tara),
            carreta2: A.criarObjCarreta(item.carreta2?.placa, item.carreta2?.chassi, item.carreta2?.tara),
            carreta3: A.criarObjCarreta(item.carreta3?.placa, item.carreta3?.chassi, item.carreta3?.tara)
        }));

        renderizarTabelaCompEdit();
        window.renderizarChecklistComplementares();
    };

    window.onSelecionarCavaloCombAET = function(placaSelecionada) {
        const A = window.CombAet;
        const st = A.state;
        const placa = A.normPlaca(placaSelecionada);
        if (!placa) return;

        const filialId = document.getElementById("combFilialSelect")?.value;
        const existente = st.combinacoesSalvas.find(c => A.normPlaca(c.cavalo_placa) === placa && (!filialId || String(c.filial_id) === String(filialId)));
        if (existente) {
            window.editarCombinacaoAET(existente.id);
            return;
        }

        const itemFrota = st.frotasBase.find(f => A.normPlaca(f.cavalo) === placa && (!filialId || String(f.filial_id) === String(filialId)));
        const docCavalo = st.mapaCRLVPorPlaca.get(placa);

        document.getElementById("combCavaloPlaca").value = placa;
        document.getElementById("combNumeroFrota").value = itemFrota ? (itemFrota.numero_frota || itemFrota.frota || "") : "";
        document.getElementById("combOperacao").value = A.obterNomeOperacaoFilial(filialId);
        document.getElementById("combCavaloChassi").value = docCavalo ? (docCavalo.chassi || "") : "";
        document.getElementById("combCavaloTara").value = st.mapaTaraConhecida.has(placa) ? st.mapaTaraConhecida.get(placa) : "";

        const aetsCav = st.mapaAetsPorCavalo.get(placa) || [];
        const selLic = document.getElementById("combLicencaAetSelect");
        if (selLic && aetsCav.length > 0) {
            const pref = aetsCav.find(a => a.tipo === "FEDERAL") || aetsCav[0];
            selLic.value = `${pref.tipo}|${pref.numero_aet}`;
        }

        if (itemFrota && itemFrota.carreta1) {
            const key = A.chaveConjunto(itemFrota.carreta1, itemFrota.carreta2, itemFrota.carreta3);
            document.getElementById("combPrincipalConjuntoSelect").value = key;
            preencherCamposPrincipal({
                carreta1: A.criarObjCarreta(itemFrota.carreta1),
                carreta2: A.criarObjCarreta(itemFrota.carreta2),
                carreta3: A.criarObjCarreta(itemFrota.carreta3)
            });
        } else {
            preencherCamposPrincipal({});
        }

        window.renderizarChecklistComplementares();
    };

    window.aplicarConjuntoPrincipalSelecionado = function(key) {
        if (!key) return;
        const A = window.CombAet;
        const st = A.state;
        const filialId = document.getElementById("combFilialSelect")?.value;
        const conjuntos = A.obterConjuntosDaFilial(filialId);
        const achado = conjuntos.find(f => A.chaveConjunto(f.carreta1, f.carreta2, f.carreta3) === key);
        if (!achado) return;

        preencherCamposPrincipal({
            carreta1: A.criarObjCarreta(achado.carreta1),
            carreta2: A.criarObjCarreta(achado.carreta2),
            carreta3: A.criarObjCarreta(achado.carreta3)
        });

        st.complementaresSelecionadas = st.complementaresSelecionadas.filter(c => c.key !== key);
        renderizarTabelaCompEdit();
        window.renderizarChecklistComplementares();
    };

    window.autopreencherCarretaPrincipal = function(num) {
        const inpPlaca = document.getElementById(`prinC${num}Placa`);
        const inpChassi = document.getElementById(`prinC${num}Chassi`);
        const inpTara = document.getElementById(`prinC${num}Tara`);
        if (!inpPlaca) return;
        const obj = window.CombAet.criarObjCarreta(inpPlaca.value, inpChassi.value, inpTara.value);
        inpPlaca.value = obj.placa;
        if (!inpChassi.value && obj.chassi) inpChassi.value = obj.chassi;
        if (!inpTara.value && obj.tara !== "") inpTara.value = obj.tara;
    };

    window.renderizarChecklistComplementares = function() {
        const A = window.CombAet;
        const st = A.state;
        const container = document.getElementById("checklistComplementares");
        if (!container) return;

        const filialId = document.getElementById("combFilialSelect")?.value;
        const busca = (document.getElementById("buscaConjuntosComp")?.value || "").toLowerCase().trim();
        const keyPrincipal = obterKeyPrincipalAtual();
        const keysMarcadas = new Set(st.complementaresSelecionadas.map(c => c.key));

        const conjuntos = A.obterConjuntosDaFilial(filialId).filter(f => f.carreta1);
        const vistos = new Set();
        const unicos = [];

        conjuntos.forEach(f => {
            const key = A.chaveConjunto(f.carreta1, f.carreta2, f.carreta3);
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
                ? "Carreta Unificada"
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
        if (elCount) elCount.textContent = st.complementaresSelecionadas.length;
    };

    window.toggleComplementarChecklist = function(key, marcar) {
        const A = window.CombAet;
        const st = A.state;
        if (marcar) {
            if (st.complementaresSelecionadas.some(c => c.key === key)) return;
            const filialId = document.getElementById("combFilialSelect")?.value;
            const f = A.obterConjuntosDaFilial(filialId).find(x => A.chaveConjunto(x.carreta1, x.carreta2, x.carreta3) === key);
            if (!f) return;

            const compPadrao = parseFloat(document.getElementById("combComprimento")?.value) || 28.20;
            st.complementaresSelecionadas.push({
                key,
                go: f.go || "",
                comprimento: compPadrao,
                carreta1: A.criarObjCarreta(f.carreta1),
                carreta2: A.criarObjCarreta(f.carreta2),
                carreta3: A.criarObjCarreta(f.carreta3)
            });
        } else {
            st.complementaresSelecionadas = st.complementaresSelecionadas.filter(c => c.key !== key);
        }

        renderizarTabelaCompEdit();
        window.renderizarChecklistComplementares();
    };

    window.selecionarTodosComplementares = function(marcar) {
        const A = window.CombAet;
        const st = A.state;
        if (!marcar) {
            st.complementaresSelecionadas = [];
            renderizarTabelaCompEdit();
            window.renderizarChecklistComplementares();
            return;
        }

        const filialId = document.getElementById("combFilialSelect")?.value;
        const keyPrincipal = obterKeyPrincipalAtual();
        const compPadrao = parseFloat(document.getElementById("combComprimento")?.value) || 28.20;
        const conjuntos = A.obterConjuntosDaFilial(filialId).filter(f => f.carreta1);

        conjuntos.forEach(f => {
            const key = A.chaveConjunto(f.carreta1, f.carreta2, f.carreta3);
            if (key === keyPrincipal || st.complementaresSelecionadas.some(c => c.key === key)) return;
            st.complementaresSelecionadas.push({
                key,
                go: f.go || "",
                comprimento: compPadrao,
                carreta1: A.criarObjCarreta(f.carreta1),
                carreta2: A.criarObjCarreta(f.carreta2),
                carreta3: A.criarObjCarreta(f.carreta3)
            });
        });

        renderizarTabelaCompEdit();
        window.renderizarChecklistComplementares();
    };

    window.adicionarComplementarManual = function() {
        const compPadrao = parseFloat(document.getElementById("combComprimento")?.value) || 28.20;
        window.CombAet.state.complementaresSelecionadas.push({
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
        const A = window.CombAet;
        const item = A.state.complementaresSelecionadas[idx];
        if (!item) return;

        if (carretaKey === "comprimento") {
            item.comprimento = parseFloat(valor) || 28.20;
            return;
        }

        item[carretaKey][campo] = campo === "placa" ? A.normPlaca(valor) : valor.trim();
        if (campo === "placa") {
            item[carretaKey] = A.criarObjCarreta(valor, item[carretaKey].chassi, item[carretaKey].tara);
            renderizarTabelaCompEdit();
        }
    };

    window.removerCompEdit = function(idx) {
        window.CombAet.state.complementaresSelecionadas.splice(idx, 1);
        renderizarTabelaCompEdit();
        window.renderizarChecklistComplementares();
    };

    window.salvarCombinacaoAET = async function() {
        const A = window.CombAet;
        const st = A.state;
        const filialId = parseInt(document.getElementById("combFilialSelect")?.value, 10);
        const cavaloPlaca = A.normPlaca(document.getElementById("combCavaloPlaca")?.value);
        const numeroFrota = (document.getElementById("combNumeroFrota")?.value || "").trim();
        const operacao = A.obterNomeOperacaoFilial(filialId);
        const cavaloChassi = (document.getElementById("combCavaloChassi")?.value || "").toUpperCase().trim();
        const cavaloTaraRaw = document.getElementById("combCavaloTara")?.value;
        const comprimento = parseFloat(document.getElementById("combComprimento")?.value) || 28.20;

        if (!filialId) { alert("Selecione a filial."); return; }
        if (!cavaloPlaca || cavaloPlaca.length < 7) { alert("Informe uma placa válida para o Cavalo."); return; }

        const lerCarreta = (n) => ({
            placa: A.normPlaca(document.getElementById(`prinC${n}Placa`)?.value),
            chassi: (document.getElementById(`prinC${n}Chassi`)?.value || "").toUpperCase().trim(),
            tara: document.getElementById(`prinC${n}Tara`)?.value ? Number(document.getElementById(`prinC${n}Tara`).value) : null
        });

        const prinC1 = lerCarreta(1);
        const prinC2 = lerCarreta(2);
        const prinC3 = lerCarreta(3);

        if (!prinC1.placa) {
            alert("Informe pelo menos a 1ª Carreta da Composição Principal.");
            return;
        }

        const composicoesCompLimpa = st.complementaresSelecionadas
            .filter(c => c.carreta1?.placa)
            .map(c => ({
                go: c.go || "",
                comprimento: parseFloat(c.comprimento) || comprimento,
                carreta1: { placa: A.normPlaca(c.carreta1.placa), chassi: (c.carreta1.chassi || "").toUpperCase(), tara: c.carreta1.tara !== "" && c.carreta1.tara !== null ? Number(c.carreta1.tara) : null },
                carreta2: { placa: A.normPlaca(c.carreta2?.placa), chassi: (c.carreta2?.chassi || "").toUpperCase(), tara: c.carreta2?.tara !== "" && c.carreta2?.tara !== null ? Number(c.carreta2.tara) : null },
                carreta3: { placa: A.normPlaca(c.carreta3?.placa), chassi: (c.carreta3?.chassi || "").toUpperCase(), tara: c.carreta3?.tara !== "" && c.carreta3?.tara !== null ? Number(c.carreta3.tara) : null }
            }));

        const payload = {
            filial_id: filialId,
            operacao,
            numero_frota: numeroFrota || null,
            cavalo_placa: cavaloPlaca,
            cavalo_chassi: cavaloChassi || null,
            cavalo_tara: cavaloTaraRaw !== "" ? Number(cavaloTaraRaw) : null,
            comprimento,
            composicao_principal: { comprimento, carreta1: prinC1, carreta2: prinC2, carreta3: prinC3 },
            composicoes_complementares: composicoesCompLimpa,
            status: "Ativo"
        };

        const btn = document.getElementById("btnSalvarCombAET");
        if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Salvando...'; }

        try {
            await db.upsertCombinacaoAET(payload);
            await A.carregarTudo();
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
            await window.CombAet.carregarTudo();
        } catch (err) {
            console.error("Erro ao excluir:", err);
            alert("Erro ao excluir combinação: " + err.message);
        }
    };
})();
