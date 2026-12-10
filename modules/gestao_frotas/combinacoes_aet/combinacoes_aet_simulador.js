/* =========================================================
   MÓDULO: COMBINAÇÕES AET — SIMULADOR / RASCUNHO (2 ETAPAS)
   - Passo 1: Conectar Cavalos às Carretas Principais (GO)
   - Passo 2: Selecionar Carretas e distribuir 10/15/20/30 complementares
   - Reconhece AET Federal e AET Estadual + Combinações Salvas
   - Compatível com modo Padrão (Tritrem/Bitrem) e modo Prancha
   - Salva na tabela isolada frotas_combinacoes_aet_rascunho
   ========================================================= */

(function() {
    function obterInfoAetsCavalo(placaCav, filialId) {
        const A = window.CombAet;
        const st = A.state;
        const placa = A.normPlaca(placaCav);
        const lista = (st.mapaAetsPorCavalo.get(placa) || []).filter(a =>
            !filialId || !a.filial_id || String(a.filial_id) === String(filialId)
        );

        const federais = [];
        const estaduais = [];

        lista.forEach(a => {
            const tipo = String(a.tipo || "").toUpperCase().trim();
            if (tipo.includes("FEDERAL")) {
                federais.push(a);
            } else if (tipo.includes("ESTADUAL")) {
                estaduais.push(a);
            }
        });

        return {
            todas: lista,
            federais,
            estaduais,
            temFederal: federais.length > 0,
            temEstadual: estaduais.length > 0,
            temAlguma: lista.length > 0
        };
    }

    function extrairChavePrincipalDeAet(aet) {
        const A = window.CombAet;
        if (!aet) return "";
        const tipo = String(aet.tipo || "").toUpperCase().trim();
        if (tipo.includes("FEDERAL")) {
            const uComps = A.safeParseArray(aet.unidades_complementares)
                .map(u => A.normPlaca(u?.placa))
                .filter(Boolean)
                .slice(0, 3);
            if (uComps.length > 0) return A.chaveConjunto(uComps[0], uComps[1], uComps[2]);
        } else {
            const rebs = [aet.placa_reb1, aet.placa_reb2, aet.placa_reb3]
                .map(A.normPlaca)
                .filter(Boolean);
            if (rebs.length > 0) return A.chaveConjunto(rebs[0], rebs[1], rebs[2]);
        }
        return "";
    }

    function obterCatalogoCarretasPorGO(filialId, incluirJaCombinados) {
        const A = window.CombAet;
        const st = A.state;
        const conjuntosFilial = A.obterConjuntosDaFilial(filialId);
        const placasOficiais = new Set(
            st.combinacoesSalvas
                .filter(c => (!filialId || String(c.filial_id) === String(filialId)) && A.combinacaoPertenceAoModoAtual(c))
                .map(c => A.normPlaca(c.cavalo_placa))
        );

        const vistos = new Set();
        const lista = [];
        conjuntosFilial.forEach(f => {
            if (!f.carreta1) return;
            const key = A.chaveConjunto(f.carreta1, f.carreta2, f.carreta3);
            if (vistos.has(key)) return;
            const placaCav = A.normPlaca(f.cavalo);
            const infoAet = placaCav ? obterInfoAetsCavalo(placaCav, filialId) : { temAlguma: false };
            const jaComb = placasOficiais.has(placaCav) || infoAet.temAlguma;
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

    function coletarPrincipaisDefinidasPasso1(filialId) {
        const A = window.CombAet;
        const compPadrao = A.ehModoPrancha() ? 18.60 : 28.20;
        const conjuntosFilial = A.obterConjuntosDaFilial(filialId);
        const mapaCarretasPorKey = new Map();
        conjuntosFilial.forEach(f => {
            if (!f.carreta1) return;
            const key = A.chaveConjunto(f.carreta1, f.carreta2, f.carreta3);
            if (!mapaCarretasPorKey.has(key)) mapaCarretasPorKey.set(key, f);
        });

        const selecionados = [];
        document.querySelectorAll(".sim-chk-cavalo:checked").forEach(chk => {
            const placaCav = A.normPlaca(chk.value);
            const selPrin = document.querySelector(`.sim-select-principal[data-cavalo="${placaCav}"]`);
            const principalKey = selPrin ? selPrin.value : "";
            const carretaObj = principalKey ? mapaCarretasPorKey.get(principalKey) : null;

            selecionados.push({
                placaCav,
                principalKey,
                composicaoPrincipal: carretaObj ? {
                    go: carretaObj.go || "",
                    comprimento: compPadrao,
                    carreta1: A.criarObjCarreta(carretaObj.carreta1),
                    carreta2: A.criarObjCarreta(carretaObj.carreta2),
                    carreta3: A.criarObjCarreta(carretaObj.carreta3)
                } : { comprimento: compPadrao, carreta1: {}, carreta2: {}, carreta3: {} }
            });
        });

        return selecionados;
    }

    function renderizarListaRascunhosSalvos(filialId) {
        const A = window.CombAet;
        const st = A.state;
        const container = document.getElementById("containerRascunhosAET");
        const elCount = document.getElementById("simCountRascunhosSalvos");
        const badgeTab = document.getElementById("badgeCountRascunhos");
        if (!container) return;

        const lista = st.rascunhosSalvos.filter(r =>
            (!filialId || String(r.filial_id) === String(filialId)) &&
            A.combinacaoPertenceAoModoAtual(r)
        );

        if (elCount) elCount.textContent = lista.length;
        if (badgeTab) badgeTab.textContent = st.rascunhosSalvos.filter(A.combinacaoPertenceAoModoAtual).length;

        if (lista.length === 0) {
            container.innerHTML = `<p style="text-align: center; color: var(--text-secondary); padding: 20px;">Nenhum rascunho salvo para esta operação${A.ehModoPrancha() ? " no modo Prancha" : ""}. Defina as Principais no Passo 1 e clique em <strong>Misturar e Distribuir Complementares</strong> no Passo 2.</p>`;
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
                            <span class="badge-filial" style="color: #fbbf24;">Op: ${A.obterNomeOperacaoFilial(r.filial_id)}</span>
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

    window.onToggleSimCavalo = function(placa, checked) {
        const A = window.CombAet;
        if (!A.state.simCavalosMarcados) A.state.simCavalosMarcados = new Set();
        if (checked) A.state.simCavalosMarcados.add(A.normPlaca(placa));
        else A.state.simCavalosMarcados.delete(A.normPlaca(placa));
    };

    window.onToggleSimCarreta = function(key, checked) {
        const st = window.CombAet.state;
        if (!st.simCarretasMarcadas) st.simCarretasMarcadas = new Set();
        if (checked) st.simCarretasMarcadas.add(key);
        else st.simCarretasMarcadas.delete(key);
    };

    window.renderizarSimuladorAET = function() {
        const A = window.CombAet;
        const st = A.state;
        const filialId = document.getElementById("simFilialSelect")?.value;
        const incluirJaCombinados = document.getElementById("simIncluirJaCombinados")?.checked || false;

        const conjuntosFilial = A.obterConjuntosDaFilial(filialId);
        const placasOficiais = new Set(
            st.combinacoesSalvas
                .filter(c => (!filialId || String(c.filial_id) === String(filialId)) && A.combinacaoPertenceAoModoAtual(c))
                .map(c => A.normPlaca(c.cavalo_placa))
        );

        const mapaRascunhoPorPlaca = new Map();
        st.rascunhosSalvos
            .filter(r => (!filialId || String(r.filial_id) === String(filialId)) && A.combinacaoPertenceAoModoAtual(r))
            .forEach(r => mapaRascunhoPorPlaca.set(A.normPlaca(r.cavalo_placa), r));

        const todasCarretasGO = obterCatalogoCarretasPorGO(filialId, true);
        const carretasPoolPasso2 = obterCatalogoCarretasPorGO(filialId, incluirJaCombinados);

        const cavalosPool = conjuntosFilial.filter(f => {
            if (!A.ehCavaloElegivel(f)) return false;
            const placa = A.normPlaca(f.cavalo);
            const infoAet = obterInfoAetsCavalo(placa, filialId);
            const jaTemCombinacaoCompleta = placasOficiais.has(placa) || (infoAet.temFederal && infoAet.temEstadual);
            if (!incluirJaCombinados && jaTemCombinacaoCompleta) return false;
            return true;
        });

        if (st.simCavalosMarcados === null) {
            const rascModo = st.rascunhosSalvos.filter(A.combinacaoPertenceAoModoAtual);
            st.simCavalosMarcados = new Set(
                rascModo.length > 0
                    ? rascModo.map(r => A.normPlaca(r.cavalo_placa))
                    : cavalosPool.map(f => A.normPlaca(f.cavalo))
            );
        }
        if (st.simCarretasMarcadas === null) {
            st.simCarretasMarcadas = new Set(carretasPoolPasso2.map(f => f._key));
        }

        const elCavCount = document.getElementById("simCountCavalosPool");
        const tbodyCav = document.getElementById("simTbodyCavalosPrincipais");
        if (elCavCount) elCavCount.textContent = cavalosPool.length;

        if (tbodyCav) {
            if (cavalosPool.length === 0) {
                tbodyCav.innerHTML = `<tr><td colspan="4" style="text-align:center; color:#64748b; padding:16px;">Nenhum cavalo disponível${A.ehModoPrancha() ? " na categoria Prancha" : ""}. Marque "Misturar cavalos e carretas já combinadas" para incluir todos.</td></tr>`;
            } else {
                const optionsBase = `<option value="">-- Selecione a Carreta Principal${A.ehModoPrancha() ? " (Prancha)" : " (GO)"} --</option>` +
                    todasCarretasGO.map(c => `<option value="${c._key}">${c._label}</option>`).join("");

                tbodyCav.innerHTML = cavalosPool.map(f => {
                    const placa = A.normPlaca(f.cavalo);
                    const jaCombSalva = placasOficiais.has(placa);
                    const infoAet = obterInfoAetsCavalo(placa, filialId);
                    const isChecked = st.simCavalosMarcados.has(placa);

                    const badges = [];
                    if (jaCombSalva) {
                        badges.push('<span class="aet-badge-licenca">Comb. Salva</span>');
                    }
                    if (infoAet.temFederal) {
                        badges.push('<span class="aet-badge-ok"><i class="fas fa-id-card"></i> AET Federal</span>');
                    }
                    if (infoAet.temEstadual) {
                        const ufs = [...new Set(infoAet.estaduais.map(a => String(a.uf || "EST").toUpperCase().trim()))].join("/");
                        badges.push(`<span class="aet-badge-comp"><i class="fas fa-id-card"></i> AET Est. (${ufs})</span>`);
                    }
                    if (!jaCombSalva && !infoAet.temAlguma) {
                        badges.push('<span class="aet-badge-rascunho">Sem Combinação / Sem AET</span>');
                    }

                    return `
                        <tr>
                            <td style="text-align:center;">
                                <input type="checkbox" class="sim-chk-cavalo" value="${placa}" ${isChecked ? "checked" : ""} onchange="window.onToggleSimCavalo('${placa}', this.checked)" style="width:16px; height:16px; accent-color:#10b981;" />
                            </td>
                            <td><strong>${f.numero_frota || f.frota || "-"}</strong></td>
                            <td>
                                <strong style="color:#fff;">${placa}</strong>
                                <div style="margin-top:4px; display:flex; flex-wrap:wrap; gap:4px;">${badges.join("")}</div>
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
                    const placa = A.normPlaca(f.cavalo);
                    const rasc = mapaRascunhoPorPlaca.get(placa);
                    let keySel = "";
                    if (rasc && rasc.composicao_principal?.carreta1?.placa) {
                        keySel = A.chaveConjunto(
                            rasc.composicao_principal.carreta1?.placa,
                            rasc.composicao_principal.carreta2?.placa,
                            rasc.composicao_principal.carreta3?.placa
                        );
                    } else if (f.carreta1) {
                        keySel = A.chaveConjunto(f.carreta1, f.carreta2, f.carreta3);
                    } else {
                        const infoAet = obterInfoAetsCavalo(placa, filialId);
                        const aetRef = infoAet.federais[0] || infoAet.estaduais[0];
                        if (aetRef) keySel = extrairChavePrincipalDeAet(aetRef);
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
                elCarList.innerHTML = `<div style="grid-column:1/-1; color:#64748b; padding:12px; text-align:center;">Nenhum conjunto de carretas disponível${A.ehModoPrancha() ? " na categoria Prancha" : ""}. Marque "Misturar cavalos e carretas já combinadas" para ampliar o pool.</div>`;
            } else {
                elCarList.innerHTML = carretasPoolPasso2.map(f => {
                    const placas = [f.carreta1, f.carreta2, f.carreta3].filter(Boolean).join(" • ");
                    const isChecked = st.simCarretasMarcadas.has(f._key);
                    const origemTxt = A.ehModoPrancha()
                        ? "Carreta Prancha"
                        : ((f.categoria || "").toUpperCase() === "CARRETA" ? "Carreta Unificada" : `Cavalo ${f.cavalo}`);
                    return `
                        <label class="aet-comp-item ${isChecked ? "selecionado" : ""}">
                            <input type="checkbox" class="sim-chk-carreta" value="${f._key}" ${isChecked ? "checked" : ""} onchange="window.onToggleSimCarreta('${f._key}', this.checked); this.closest('label').classList.toggle('selecionado', this.checked);" />
                            <div style="flex:1;">
                                <div style="color:#fff; font-weight:700; font-size:0.84rem;">
                                    <span style="color:#60a5fa;">${f.go || "S/GO"}</span> — ${placas}
                                </div>
                                <div style="color:#94a3b8; font-size:0.74rem; margin-top:2px;">
                                    Origem: ${origemTxt}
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
        const A = window.CombAet;
        if (!A.state.simCavalosMarcados) A.state.simCavalosMarcados = new Set();
        document.querySelectorAll(".sim-chk-cavalo").forEach(chk => {
            chk.checked = marcar;
            const p = A.normPlaca(chk.value);
            if (marcar) A.state.simCavalosMarcados.add(p);
            else A.state.simCavalosMarcados.delete(p);
        });
    };

    window.toggleTodasCarretasSim = function(marcar) {
        const st = window.CombAet.state;
        if (!st.simCarretasMarcadas) st.simCarretasMarcadas = new Set();
        document.querySelectorAll(".sim-chk-carreta").forEach(chk => {
            chk.checked = marcar;
            chk.closest("label")?.classList.toggle("selecionado", marcar);
            if (marcar) st.simCarretasMarcadas.add(chk.value);
            else st.simCarretasMarcadas.delete(chk.value);
        });
    };

    window.salvarApenasPrincipaisRascunho = async function() {
        const A = window.CombAet;
        const st = A.state;
        const filialId = parseInt(document.getElementById("simFilialSelect")?.value, 10);
        const nomeOp = A.obterNomeOperacaoFilial(filialId);
        const compPadrao = A.ehModoPrancha() ? 18.60 : 28.20;
        const cavalosDefinidos = coletarPrincipaisDefinidasPasso1(filialId);

        if (cavalosDefinidos.length === 0) {
            alert("Marque pelo menos 1 cavalo no Passo 1.");
            return;
        }

        const conjuntosFilial = A.obterConjuntosDaFilial(filialId);
        const placasOficiais = new Set(st.combinacoesSalvas.map(c => A.normPlaca(c.cavalo_placa)));

        const payloads = cavalosDefinidos.map(item => {
            const itemFrota = conjuntosFilial.find(f => A.normPlaca(f.cavalo) === item.placaCav);
            const docCav = st.mapaCRLVPorPlaca.get(item.placaCav);
            const rascExist = st.rascunhosSalvos.find(r => A.normPlaca(r.cavalo_placa) === item.placaCav && String(r.filial_id) === String(filialId));

            const compsMantidas = (rascExist?.composicoes_complementares || []).filter(c => {
                const k = A.chaveConjunto(c.carreta1?.placa, c.carreta2?.placa, c.carreta3?.placa);
                return k !== item.principalKey;
            });

            return {
                filial_id: filialId,
                operacao: nomeOp,
                numero_frota: itemFrota ? (itemFrota.numero_frota || itemFrota.frota || null) : null,
                cavalo_placa: item.placaCav,
                cavalo_chassi: docCav ? (docCav.chassi || null) : null,
                cavalo_tara: st.mapaTaraConhecida.has(item.placaCav) ? st.mapaTaraConhecida.get(item.placaCav) : null,
                comprimento: compPadrao,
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
            await A.carregarTudo();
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

    window.gerarDistribuicaoAutomaticaRascunho = async function() {
        const A = window.CombAet;
        const st = A.state;
        const filialId = parseInt(document.getElementById("simFilialSelect")?.value, 10);
        const qtdAlvo = parseInt(document.getElementById("simQtdComplementares")?.value, 10) || 10;
        const nomeOp = A.obterNomeOperacaoFilial(filialId);
        const compPadrao = A.ehModoPrancha() ? 18.60 : 28.20;

        const cavalosDefinidos = coletarPrincipaisDefinidasPasso1(filialId);
        const carretasMarcadasKeys = new Set(Array.from(document.querySelectorAll(".sim-chk-carreta:checked")).map(el => el.value));

        if (cavalosDefinidos.length === 0) { alert("Selecione pelo menos 1 Cavalo no Passo 1."); return; }
        if (carretasMarcadasKeys.size === 0) { alert("Selecione pelo menos 1 conjunto de Carretas (GO) no Passo 2."); return; }

        const conjuntosFilial = A.obterConjuntosDaFilial(filialId);
        const placasOficiais = new Set(st.combinacoesSalvas.map(c => A.normPlaca(c.cavalo_placa)));

        const poolCarretas = [];
        const vistos = new Set();
        conjuntosFilial.forEach(f => {
            if (!f.carreta1) return;
            const key = A.chaveConjunto(f.carreta1, f.carreta2, f.carreta3);
            if (!carretasMarcadasKeys.has(key) || vistos.has(key)) return;
            vistos.add(key);
            poolCarretas.push({
                key,
                go: f.go || "",
                comprimento: compPadrao,
                carreta1: A.criarObjCarreta(f.carreta1),
                carreta2: A.criarObjCarreta(f.carreta2),
                carreta3: A.criarObjCarreta(f.carreta3),
                usoCount: 0
            });
        });

        const payloadsRascunho = [];
        cavalosDefinidos.forEach((item, idxCav) => {
            const itemFrota = conjuntosFilial.find(f => A.normPlaca(f.cavalo) === item.placaCav);
            const docCav = st.mapaCRLVPorPlaca.get(item.placaCav);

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
                numero_frota: itemFrota ? (itemFrota.numero_frota || itemFrota.frota || null) : null,
                cavalo_placa: item.placaCav,
                cavalo_chassi: docCav ? (docCav.chassi || null) : null,
                cavalo_tara: st.mapaTaraConhecida.has(item.placaCav) ? st.mapaTaraConhecida.get(item.placaCav) : null,
                comprimento: compPadrao,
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
            await A.carregarTudo();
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

    window.confirmarRascunhoUnicoParaOficial = async function(id) {
        const A = window.CombAet;
        const r = A.state.rascunhosSalvos.find(x => x.id === id);
        if (!r) return;
        if (!confirm(`Confirmar e mover o rascunho do cavalo ${r.cavalo_placa} para a tabela oficial de Combinações AET?`)) return;

        try {
            await db.upsertCombinacaoAET({
                filial_id: r.filial_id,
                operacao: A.obterNomeOperacaoFilial(r.filial_id),
                numero_frota: r.numero_frota,
                cavalo_placa: r.cavalo_placa,
                cavalo_chassi: r.cavalo_chassi,
                cavalo_tara: r.cavalo_tara,
                comprimento: r.comprimento || (A.ehModoPrancha() ? 18.60 : 28.20),
                composicao_principal: r.composicao_principal,
                composicoes_complementares: r.composicoes_complementares,
                status: "Ativo"
            });
            await db.deleteCombinacaoAETRascunho(r.id);
            await A.carregarTudo();
            window.alternarAbaCombinacoesAET("simulador");
        } catch (err) {
            console.error("Erro ao confirmar rascunho:", err);
            alert("Erro ao confirmar rascunho: " + err.message);
        }
    };

    window.confirmarTodosRascunhosParaOficial = async function() {
        const A = window.CombAet;
        const st = A.state;
        const filialId = document.getElementById("simFilialSelect")?.value;
        const lista = st.rascunhosSalvos.filter(r =>
            (!filialId || String(r.filial_id) === String(filialId)) &&
            A.combinacaoPertenceAoModoAtual(r)
        );
        if (lista.length === 0) { alert("Não há rascunhos para confirmar."); return; }

        if (!confirm(`Confirmar todos os ${lista.length} rascunho(s) e gravar na tabela oficial de Combinações AET?`)) return;

        try {
            for (const r of lista) {
                await db.upsertCombinacaoAET({
                    filial_id: r.filial_id,
                    operacao: A.obterNomeOperacaoFilial(r.filial_id),
                    numero_frota: r.numero_frota,
                    cavalo_placa: r.cavalo_placa,
                    cavalo_chassi: r.cavalo_chassi,
                    cavalo_tara: r.cavalo_tara,
                    comprimento: r.comprimento || (A.ehModoPrancha() ? 18.60 : 28.20),
                    composicao_principal: r.composicao_principal,
                    composicoes_complementares: r.composicoes_complementares,
                    status: "Ativo"
                });
                await db.deleteCombinacaoAETRascunho(r.id);
            }
            st.simCavalosMarcados = null;
            await A.carregarTudo();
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
            await window.CombAet.carregarTudo();
            window.alternarAbaCombinacoesAET("simulador");
        } catch (err) {
            alert("Erro ao excluir rascunho: " + err.message);
        }
    };

    window.limparTodosRascunhosAET = async function() {
        const A = window.CombAet;
        const filialId = document.getElementById("simFilialSelect")?.value;
        if (!confirm("Limpar todos os rascunhos desta operação? A tabela oficial não será afetada.")) return;
        try {
            await db.limparRascunhosAETFilial(filialId);
            A.state.simCavalosMarcados = null;
            A.state.simCarretasMarcadas = null;
            await A.carregarTudo();
            window.alternarAbaCombinacoesAET("simulador");
        } catch (err) {
            alert("Erro ao limpar rascunhos: " + err.message);
        }
    };
})();