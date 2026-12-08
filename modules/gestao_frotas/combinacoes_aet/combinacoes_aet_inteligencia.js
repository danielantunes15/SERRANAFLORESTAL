/* =========================================================
   MÓDULO: COMBINAÇÕES AET — INTELIGÊNCIA & DIAGNÓSTICO
   - Detecta frotas SEM AET nenhuma e lista exatamente quais solicitar
   - Detecta AETs faltantes, vencidas ou a vencer (<= 30 dias)
   - Auto-detecta o perfil de AETs (Federal + UFs Estaduais) de cada operação
   - Identifica Carretas / GOs que NÃO estão como Principal em nenhuma frota
   - Sugere vínculos inteligentes com base nos engates ativos (frota_engates)
   ========================================================= */

(function() {
    const DIAS_ALERTA_VENCIMENTO = 30;
    const UFS_BR = ["AC","AL","AM","AP","BA","CE","DF","ES","GO","MA","MG","MS","MT","PA","PB","PE","PI","PR","RJ","RN","RO","RR","RS","SC","SE","SP","TO"];

    function parseDataISO(str) {
        if (!str) return null;
        const s = String(str).trim();
        if (/^\d{4}-\d{2}-\d{2}/.test(s)) {
            const [y, m, d] = s.slice(0, 10).split("-").map(Number);
            return new Date(y, m - 1, d);
        }
        if (/^\d{2}\/\d{2}\/\d{4}$/.test(s)) {
            const [d, m, y] = s.split("/").map(Number);
            return new Date(y, m - 1, d);
        }
        const dt = new Date(s);
        return isNaN(dt.getTime()) ? null : dt;
    }

    function diasParaVencer(validadeFim) {
        const dt = parseDataISO(validadeFim);
        if (!dt) return null;
        const hoje = new Date();
        hoje.setHours(0, 0, 0, 0);
        dt.setHours(0, 0, 0, 0);
        return Math.round((dt - hoje) / 86400000);
    }

    function obterFilialDiagAtual() {
        const A = window.CombAet;
        if (!A.isUsuarioGlobal()) {
            return String(window.currentUser?.filial_id || "TODAS");
        }
        return document.getElementById("diagFilialSelect")?.value || "TODAS";
    }

    // Auto-detecta quais AETs (FEDERAL + UFs) são usadas naquela filial
    function obterOuDetectarRegrasExigidas(filialKey) {
        const st = window.CombAet.state;
        if (st.regrasExigidasPorFilial.has(filialKey)) {
            return st.regrasExigidasPorFilial.get(filialKey);
        }

        const aetsFilial = st.licencasAET.filter(a => filialKey === "TODAS" || !a.filial_id || String(a.filial_id) === String(filialKey));
        let exigeFederal = false;
        const ufsDetectadas = new Set();

        aetsFilial.forEach(a => {
            const tipo = String(a.tipo || "").toUpperCase();
            if (tipo === "FEDERAL") exigeFederal = true;
            if (tipo === "ESTADUAL" && a.uf) {
                ufsDetectadas.add(String(a.uf).toUpperCase().trim());
            }
        });

        // Se a filial ainda não tem nenhuma AET cadastrada, assume padrão seguro: Federal (DNIT) + Estadual (BA)
        if (!exigeFederal && ufsDetectadas.size === 0) {
            exigeFederal = true;
            ufsDetectadas.add("BA");
        }

        const regra = {
            FEDERAL: exigeFederal,
            UFS: ufsDetectadas,
            TODAS_UFS_VISIVEIS: new Set(ufsDetectadas)
        };
        st.regrasExigidasPorFilial.set(filialKey, regra);
        return regra;
    }

    function renderizarChipsExigidas(filialKey) {
        const container = document.getElementById("diagChipsExigidas");
        const selAdd = document.getElementById("diagAddUfSelect");
        if (!container) return;

        const regra = obterOuDetectarRegrasExigidas(filialKey);

        if (selAdd && selAdd.options.length <= 1) {
            selAdd.innerHTML = '<option value="">+ Adicionar UF...</option>' +
                UFS_BR.map(uf => `<option value="${uf}">${uf}</option>`).join("");
        }

        const chips = [];
        chips.push(`
            <span class="aet-chip-uf ${regra.FEDERAL ? "ativo" : ""}" onclick="window.toggleRegraAetDiag('FEDERAL')">
                <i class="fas ${regra.FEDERAL ? "fa-check-circle" : "fa-circle"}" style="color:${regra.FEDERAL ? "#4ade80" : "#64748b"};"></i>
                AET Federal (DNIT)
            </span>
        `);

        Array.from(regra.TODAS_UFS_VISIVEIS).sort().forEach(uf => {
            const ativa = regra.UFS.has(uf);
            chips.push(`
                <span class="aet-chip-uf ${ativa ? "ativo" : ""}" onclick="window.toggleRegraAetDiag('${uf}')">
                    <i class="fas ${ativa ? "fa-check-circle" : "fa-circle"}" style="color:${ativa ? "#4ade80" : "#64748b"};"></i>
                    AET Estadual (${uf})
                </span>
            `);
        });

        container.innerHTML = chips.join("");
    }

    window.toggleRegraAetDiag = function(chave) {
        const filialKey = obterFilialDiagAtual();
        const regra = obterOuDetectarRegrasExigidas(filialKey);
        if (chave === "FEDERAL") {
            regra.FEDERAL = !regra.FEDERAL;
        } else {
            if (regra.UFS.has(chave)) regra.UFS.delete(chave);
            else regra.UFS.add(chave);
        }
        window.renderizarDiagnosticoAET();
    };

    window.adicionarUfExigidaDiag = function() {
        const sel = document.getElementById("diagAddUfSelect");
        const uf = (sel?.value || "").toUpperCase().trim();
        if (!uf) return;
        const filialKey = obterFilialDiagAtual();
        const regra = obterOuDetectarRegrasExigidas(filialKey);
        regra.TODAS_UFS_VISIVEIS.add(uf);
        regra.UFS.add(uf);
        sel.value = "";
        window.renderizarDiagnosticoAET();
    };

    window.onMudarFilialDiagnostico = function() {
        window.renderizarDiagnosticoAET();
    };

    // Analisa todas as frotas ativas e todas as carretas unificadas
    window.calcularDiagnosticoAET = function(filialKey) {
        const A = window.CombAet;
        const st = A.state;
        const regra = obterOuDetectarRegrasExigidas(filialKey);

        // 1. Análise de Cavalos Ativos
        const cavalosAtivos = A.obterConjuntosDaFilial(filialKey).filter(A.ehCavaloElegivel);
        const analiseCavalos = cavalosAtivos.map(f => {
            const placa = A.normPlaca(f.cavalo);
            const aets = (st.mapaAetsPorCavalo.get(placa) || []).filter(a =>
                filialKey === "TODAS" || !a.filial_id || String(a.filial_id) === String(f.filial_id)
            );

            const aetsFederal = aets.filter(a => String(a.tipo || "").toUpperCase() === "FEDERAL");
            const aetsEstadualPorUf = new Map();
            aets.filter(a => String(a.tipo || "").toUpperCase() === "ESTADUAL").forEach(a => {
                const uf = String(a.uf || "UF").toUpperCase().trim();
                if (!aetsEstadualPorUf.has(uf)) aetsEstadualPorUf.set(uf, []);
                aetsEstadualPorUf.get(uf).push(a);
            });

            const avaliarGrupo = (listaAets, rotulo) => {
                if (!listaAets || listaAets.length === 0) {
                    return { estado: "FALTANDO", textoSolicitar: `Solicitar ${rotulo}`, melhorAet: null, dias: null };
                }
                // Pega a AET com maior validade
                let melhor = listaAets[0];
                let melhorDias = diasParaVencer(melhor.validade_fim);
                listaAets.forEach(item => {
                    const d = diasParaVencer(item.validade_fim);
                    if (d !== null && (melhorDias === null || d > melhorDias)) {
                        melhor = item;
                        melhorDias = d;
                    }
                });

                if (melhorDias !== null && melhorDias < 0) {
                    return { estado: "VENCIDA", textoSolicitar: `Renovar ${rotulo} (vencida há ${Math.abs(melhorDias)}d)`, melhorAet: melhor, dias: melhorDias };
                }
                if (melhorDias !== null && melhorDias <= DIAS_ALERTA_VENCIMENTO) {
                    return { estado: "A_VENCER", textoSolicitar: `Renovar ${rotulo} (vence em ${melhorDias}d)`, melhorAet: melhor, dias: melhorDias };
                }
                return { estado: "VALIDA", textoSolicitar: null, melhorAet: melhor, dias: melhorDias };
            };

            const aetsAtivasBadges = [];
            const solicitacoes = [];
            let temAlgumaValida = false;
            let temAlgumaLicenca = aets.length > 0;
            let temVencidaOuFaltando = false;
            let temAVencer = false;

            if (regra.FEDERAL) {
                const av = avaliarGrupo(aetsFederal, "AET Federal (DNIT)");
                if (av.estado === "VALIDA") {
                    temAlgumaValida = true;
                    aetsAtivasBadges.push({ label: `Federal (${av.melhorAet.numero_aet || "OK"})`, tipo: "ok", dias: av.dias });
                } else if (av.estado === "A_VENCER") {
                    temAlgumaValida = true;
                    temAVencer = true;
                    aetsAtivasBadges.push({ label: `Federal (${av.dias}d)`, tipo: "alerta", dias: av.dias });
                    solicitacoes.push({ tipo: "alerta", texto: av.textoSolicitar });
                } else {
                    temVencidaOuFaltando = true;
                    solicitacoes.push({ tipo: "critico", texto: av.textoSolicitar });
                }
            } else if (aetsFederal.length > 0) {
                const av = avaliarGrupo(aetsFederal, "AET Federal");
                if (av.estado === "VALIDA" || av.estado === "A_VENCER") {
                    temAlgumaValida = true;
                    aetsAtivasBadges.push({ label: `Federal`, tipo: av.estado === "VALIDA" ? "ok" : "alerta", dias: av.dias });
                }
            }

            Array.from(regra.UFS).sort().forEach(uf => {
                const av = avaliarGrupo(aetsEstadualPorUf.get(uf), `AET Estadual (${uf})`);
                if (av.estado === "VALIDA") {
                    temAlgumaValida = true;
                    aetsAtivasBadges.push({ label: `Est. ${uf}`, tipo: "ok", dias: av.dias });
                } else if (av.estado === "A_VENCER") {
                    temAlgumaValida = true;
                    temAVencer = true;
                    aetsAtivasBadges.push({ label: `Est. ${uf} (${av.dias}d)`, tipo: "alerta", dias: av.dias });
                    solicitacoes.push({ tipo: "alerta", texto: av.textoSolicitar });
                } else {
                    temVencidaOuFaltando = true;
                    solicitacoes.push({ tipo: "critico", texto: av.textoSolicitar });
                }
            });

            // Inclui outras UFs estaduais que o cavalo tenha além das exigidas
            aetsEstadualPorUf.forEach((listaUf, uf) => {
                if (regra.UFS.has(uf)) return;
                const av = avaliarGrupo(listaUf, `AET Estadual (${uf})`);
                if (av.estado === "VALIDA" || av.estado === "A_VENCER") {
                    temAlgumaValida = true;
                    aetsAtivasBadges.push({ label: `Est. ${uf}`, tipo: av.estado === "VALIDA" ? "ok" : "alerta", dias: av.dias });
                }
            });

            let situacao = "REGULAR";
            if (!temAlgumaLicenca || !temAlgumaValida) {
                situacao = !temAlgumaLicenca ? "SEM_NENHUMA" : "INCOMPLETA";
            } else if (temVencidaOuFaltando) {
                situacao = "INCOMPLETA";
            } else if (temAVencer) {
                situacao = "A_VENCER";
            }

            const docCrlv = st.mapaCRLVPorPlaca.get(placa);
            const temCrlvUrl = !!(docCrlv && (docCrlv.arquivo_url || docCrlv.url_arquivo || docCrlv.crlv_url || docCrlv.documento_url || docCrlv.url_pdf));
            const temChassi = !!(docCrlv && docCrlv.chassi);
            const engate = st.mapaEngatePorCavalo.get(placa);
            const combSalva = st.combinacoesSalvas.find(c => A.normPlaca(c.cavalo_placa) === placa && String(c.filial_id) === String(f.filial_id));

            return {
                filial_id: f.filial_id || 1,
                filial_nome: A.obterNomeOperacaoFilial(f.filial_id),
                numero_frota: f.numero_frota || f.frota || "-",
                cavalo_placa: placa,
                status_frota: f.status || "Ativo",
                situacao,
                aetsAtivasBadges,
                solicitacoes,
                engate,
                combSalva,
                temCrlvUrl,
                temChassi,
                chassi: docCrlv?.chassi || ""
            };
        });

        // Ordena por criticidade: SEM_NENHUMA -> INCOMPLETA -> A_VENCER -> REGULAR
        const pesoSit = { SEM_NENHUMA: 0, INCOMPLETA: 1, A_VENCER: 2, REGULAR: 3 };
        analiseCavalos.sort((a, b) => {
            if (pesoSit[a.situacao] !== pesoSit[b.situacao]) return pesoSit[a.situacao] - pesoSit[b.situacao];
            return String(a.numero_frota).localeCompare(String(b.numero_frota), undefined, { numeric: true });
        });

        // 2. Mapeia TODAS as carretas/conjuntos que JÁ SÃO PRINCIPAIS (em Combinações Salvas ou em AETs vigentes)
        const conjuntosPrincipaisKeys = new Set();
        const placasIndividuaisPrincipais = new Set();
        const usoComoComplementarMap = new Map(); // chaveConjOrdenada -> Set de cavalos

        const marcarPrincipal = (p1, p2, p3) => {
            const kOrd = A.chaveConjuntoOrdenada(p1, p2, p3);
            if (kOrd) conjuntosPrincipaisKeys.add(kOrd);
            [p1, p2, p3].map(A.normPlaca).filter(Boolean).forEach(p => placasIndividuaisPrincipais.add(p));
        };

        st.combinacoesSalvas.forEach(c => {
            if (filialKey !== "TODAS" && String(c.filial_id) !== String(filialKey)) return;
            const p = c.composicao_principal || {};
            marcarPrincipal(p.carreta1?.placa, p.carreta2?.placa, p.carreta3?.placa);

            (c.composicoes_complementares || []).forEach(comp => {
                const kOrd = A.chaveConjuntoOrdenada(comp.carreta1?.placa, comp.carreta2?.placa, comp.carreta3?.placa);
                if (!kOrd) return;
                if (!usoComoComplementarMap.has(kOrd)) usoComoComplementarMap.set(kOrd, new Set());
                usoComoComplementarMap.get(kOrd).add(A.normPlaca(c.cavalo_placa));
            });
        });

        st.licencasAET.forEach(a => {
            if (filialKey !== "TODAS" && a.filial_id && String(a.filial_id) !== String(filialKey)) return;
            const dias = diasParaVencer(a.validade_fim);
            if (dias !== null && dias < 0) return; // Ignora AET vencida para efeito de cobertura principal

            if (String(a.tipo || "").toUpperCase() === "FEDERAL") {
                const uComps = A.safeParseArray(a.unidades_complementares).map(u => A.normPlaca(u.placa)).filter(Boolean);
                if (uComps.length > 0) marcarPrincipal(uComps[0], uComps[1], uComps[2]);
            } else {
                const rebs = [a.placa_reb1, a.placa_reb2, a.placa_reb3].map(A.normPlaca).filter(Boolean);
                if (rebs.length > 0) marcarPrincipal(rebs[0], rebs[1], rebs[2]);
            }
        });

        // 3. Verifica todas as carretas unificadas (e conjuntos da base) que NÃO estão como Principal
        const cavalosSemPrincipal = analiseCavalos.filter(c => !c.combSalva || !c.combSalva.composicao_principal?.carreta1?.placa);
        const carretasVistas = new Set();
        const carretasOrfas = [];

        const candidatosCarretas = [
            ...st.carretasUnificadas.filter(u => filialKey === "TODAS" || String(u.filial_id) === String(filialKey)),
            ...A.obterConjuntosDaFilial(filialKey).filter(f => f.carreta1).map(f => ({
                filial_id: f.filial_id || 1,
                go: f.go || "",
                carreta1: A.normPlaca(f.carreta1),
                carreta2: A.normPlaca(f.carreta2),
                carreta3: A.normPlaca(f.carreta3)
            }))
        ];

        candidatosCarretas.forEach(u => {
            if (!u.carreta1) return;
            const kOrd = A.chaveConjuntoOrdenada(u.carreta1, u.carreta2, u.carreta3);
            if (!kOrd || carretasVistas.has(kOrd)) return;
            carretasVistas.add(kOrd);

            // Está como Principal em alguma combinação ou AET vigente?
            const trio = [u.carreta1, u.carreta2, u.carreta3].filter(Boolean);
            const jaEhPrincipal = conjuntosPrincipaisKeys.has(kOrd) || (trio.length > 0 && trio.every(p => placasIndividuaisPrincipais.has(p)));
            if (jaEhPrincipal) return;

            const eng = st.mapaEngatePorCarretaKey.get(kOrd);
            const cavalosComp = usoComoComplementarMap.has(kOrd) ? Array.from(usoComoComplementarMap.get(kOrd)) : [];

            let sugestao = "Vincular como Principal em um cavalo disponível";
            let cavaloSugerido = "";

            if (eng && eng.cavalo_placa) {
                cavaloSugerido = eng.cavalo_placa;
                const infoCav = analiseCavalos.find(c => c.cavalo_placa === eng.cavalo_placa);
                if (infoCav && infoCav.situacao === "SEM_NENHUMA") {
                    sugestao = `Engatada no ${eng.cavalo_placa} (Frota ${infoCav.numero_frota}, SEM AET) — Solicitar AET já com esta Principal!`;
                } else {
                    sugestao = `Engatada no ${eng.cavalo_placa} — Definir como Principal deste cavalo`;
                }
            } else if (cavalosSemPrincipal.length > 0) {
                const cand = cavalosSemPrincipal.find(c => String(c.filial_id) === String(u.filial_id)) || cavalosSemPrincipal[0];
                cavaloSugerido = cand.cavalo_placa;
                sugestao = `Desengatada — Pode ser Principal da Frota ${cand.numero_frota} (${cand.cavalo_placa})`;
            }

            carretasOrfas.push({
                filial_id: u.filial_id || 1,
                filial_nome: A.obterNomeOperacaoFilial(u.filial_id),
                go: u.go || "-",
                key: A.chaveConjunto(u.carreta1, u.carreta2, u.carreta3),
                carreta1: u.carreta1,
                carreta2: u.carreta2,
                carreta3: u.carreta3,
                engate: eng || null,
                cavalosComplementares: cavalosComp,
                sugestao,
                cavaloSugerido
            });
        });

        carretasOrfas.sort((a, b) => String(a.go).localeCompare(String(b.go), undefined, { numeric: true }));

        const resumo = {
            totalCavalosAtivos: analiseCavalos.length,
            semAetNenhuma: analiseCavalos.filter(c => c.situacao === "SEM_NENHUMA").length,
            comAetSolicitar: analiseCavalos.filter(c => c.solicitacoes.length > 0).length,
            regulares: analiseCavalos.filter(c => c.situacao === "REGULAR").length,
            carretasOrfas: carretasOrfas.length
        };

        st.ultimoDiagnostico = { cavalos: analiseCavalos, carretasOrfas, resumo };
        return st.ultimoDiagnostico;
    };

    window.inicializarDiagnosticoAET = function() {
        window.renderizarDiagnosticoAET();
    };

    window.renderizarDiagnosticoAET = function() {
        const A = window.CombAet;
        const filialKey = obterFilialDiagAtual();
        const filtroStatus = document.getElementById("diagStatusFiltro")?.value || "PENDENTES";
        const busca = (document.getElementById("buscaDiagAet")?.value || "").toLowerCase().trim();

        renderizarChipsExigidas(filialKey);
        const diag = window.calcularDiagnosticoAET(filialKey);
        A.atualizarKPIs();

        // 1. Renderizar tabela de Cavalos / AETs a Solicitar
        const tbodyCav = document.getElementById("tbodyDiagCavalosAet");
        const elCountCav = document.getElementById("diagCountCavalos");

        const cavalosFiltrados = diag.cavalos.filter(c => {
            if (filtroStatus === "PENDENTES" && c.solicitacoes.length === 0) return false;
            if (filtroStatus === "SEM_NENHUMA" && c.situacao !== "SEM_NENHUMA") return false;
            if (filtroStatus === "INCOMPLETA" && !["INCOMPLETA", "A_VENCER"].includes(c.situacao)) return false;

            if (busca) {
                const txt = `${c.numero_frota} ${c.cavalo_placa} ${c.filial_nome} ${c.engate?.go || ""} ${c.solicitacoes.map(s => s.texto).join(" ")}`.toLowerCase();
                if (!txt.includes(busca)) return false;
            }
            return true;
        });

        if (elCountCav) elCountCav.textContent = cavalosFiltrados.length;

        if (tbodyCav) {
            if (cavalosFiltrados.length === 0) {
                tbodyCav.innerHTML = `<tr><td colspan="7" style="text-align:center; color:#4ade80; padding:22px; font-weight:600;"><i class="fas fa-check-circle"></i> Nenhuma frota pendente para este filtro!</td></tr>`;
            } else {
                tbodyCav.innerHTML = cavalosFiltrados.map(c => {
                    const badgeSit = c.situacao === "SEM_NENHUMA"
                        ? '<span class="aet-badge-critico"><i class="fas fa-ban"></i> Sem AET Nenhuma</span>'
                        : c.situacao === "INCOMPLETA"
                            ? '<span class="aet-badge-alerta"><i class="fas fa-exclamation-triangle"></i> Incompleta / Vencida</span>'
                            : c.situacao === "A_VENCER"
                                ? '<span class="aet-badge-alerta"><i class="fas fa-clock"></i> A Vencer</span>'
                                : '<span class="aet-badge-ok"><i class="fas fa-check"></i> Regular</span>';

                    const htmlAtivas = c.aetsAtivasBadges.length > 0
                        ? c.aetsAtivasBadges.map(b => `<span class="aet-badge-${b.tipo}" style="margin:2px;">${b.label}</span>`).join("")
                        : '<span style="color:#64748b; font-size:0.78rem;">Nenhuma</span>';

                    const htmlSolicitar = c.solicitacoes.length > 0
                        ? c.solicitacoes.map(s => `<div style="margin-bottom:3px;"><span class="aet-badge-${s.tipo}"><i class="fas fa-arrow-right"></i> ${s.texto}</span></div>`).join("")
                        : '<span style="color:#4ade80; font-size:0.8rem; font-weight:600;">Tudo em dia</span>';

                    const engTxt = c.engate
                        ? `<div style="color:#60a5fa; font-size:0.78rem; font-weight:700;">Engatado: ${c.engate.go || "S/GO"} (${[c.engate.carreta1, c.engate.carreta2, c.engate.carreta3].filter(Boolean).join("/")})</div>`
                        : `<div style="color:#94a3b8; font-size:0.76rem;">Sem engate ativo</div>`;

                    const crlvTxt = c.temCrlvUrl
                        ? `<span style="color:#4ade80; font-size:0.74rem;"><i class="fas fa-file-pdf"></i> CRLV OK</span>`
                        : `<span style="color:#f87171; font-size:0.74rem;"><i class="fas fa-exclamation-circle"></i> Sem PDF CRLV</span>`;

                    return `
                        <tr>
                            <td><span class="badge-filial" style="color:#fbbf24;">${c.filial_nome}</span></td>
                            <td>
                                <span class="aet-badge-frota" style="font-size:0.78rem; padding:2px 7px;">Frota ${c.numero_frota}</span>
                                <strong style="color:#fff; margin-left:6px;">${c.cavalo_placa}</strong>
                                <div style="font-size:0.72rem; color:#94a3b8; font-family:monospace; margin-top:2px;">${c.chassi || "Sem chassi"}</div>
                            </td>
                            <td>${badgeSit}</td>
                            <td>${htmlAtivas}</td>
                            <td>${htmlSolicitar}</td>
                            <td>${engTxt}${crlvTxt}</td>
                            <td style="text-align:right; white-space:nowrap;">
                                <button class="btn-primary-green" style="padding:5px 10px; font-size:0.76rem;" onclick="window.abrirSugestaoCadastroFrota('${c.cavalo_placa}', ${c.filial_id})" title="Montar combinação para solicitar AET">
                                    <i class="fas fa-magic"></i> Montar
                                </button>
                            </td>
                        </tr>
                    `;
                }).join("");
            }
        }

        // 2. Renderizar tabela de Carretas sem Principal
        const tbodyCar = document.getElementById("tbodyDiagCarretasOrfas");
        const elCountCar = document.getElementById("diagCountCarretasOrfas");

        const carretasFiltradas = diag.carretasOrfas.filter(u => {
            if (!busca) return true;
            const txt = `${u.go} ${u.carreta1} ${u.carreta2} ${u.carreta3} ${u.filial_nome} ${u.engate?.cavalo_placa || ""} ${u.sugestao}`.toLowerCase();
            return txt.includes(busca);
        });

        if (elCountCar) elCountCar.textContent = carretasFiltradas.length;

        if (tbodyCar) {
            if (carretasFiltradas.length === 0) {
                tbodyCar.innerHTML = `<tr><td colspan="7" style="text-align:center; color:#4ade80; padding:22px; font-weight:600;"><i class="fas fa-check-circle"></i> Todas as carretas cadastradas já estão vinculadas como Principal em alguma frota!</td></tr>`;
            } else {
                tbodyCar.innerHTML = carretasFiltradas.map(u => {
                    const placas = [u.carreta1, u.carreta2, u.carreta3].filter(Boolean).map(p => `<strong style="color:#fff;">${p}</strong>`).join(" • ");
                    const engHtml = u.engate
                        ? `<span class="aet-badge-ok"><i class="fas fa-link"></i> Cavalo ${u.engate.cavalo_placa}</span>`
                        : `<span class="aet-badge-alerta"><i class="fas fa-unlink"></i> Desengatada</span>`;

                    const compHtml = u.cavalosComplementares.length > 0
                        ? `<span class="aet-badge-comp">Complementar em ${u.cavalosComplementares.length} frota(s)</span>`
                        : `<span class="aet-badge-critico">Em nenhuma AET/Comb.</span>`;

                    return `
                        <tr>
                            <td><span class="badge-filial" style="color:#fbbf24;">${u.filial_nome}</span></td>
                            <td><strong style="color:#60a5fa;">${u.go}</strong></td>
                            <td>${placas}</td>
                            <td>${engHtml}</td>
                            <td>${compHtml}</td>
                            <td style="font-size:0.8rem; color:#cbd5e1;">${u.sugestao}</td>
                            <td style="text-align:right; white-space:nowrap;">
                                <button class="btn-primary-blue" style="padding:5px 10px; font-size:0.76rem;" onclick="window.vincularCarretaOrfaComoPrincipal('${u.key}', '${u.cavaloSugerido || ""}', ${u.filial_id})">
                                    <i class="fas fa-star"></i> Vincular Principal
                                </button>
                            </td>
                        </tr>
                    `;
                }).join("");
            }
        }
    };

    window.vincularCarretaOrfaComoPrincipal = function(carretaKey, cavaloPlaca, filialId) {
        const A = window.CombAet;
        A.state.complementaresSelecionadas = [];
        window.alternarAbaCombinacoesAET("editor");

        const selFilial = document.getElementById("combFilialSelect");
        if (selFilial && filialId) selFilial.value = filialId;
        window.onMudarFilialCombAET();

        if (cavaloPlaca) {
            const selCav = document.getElementById("combCavaloSelect");
            if (selCav) selCav.value = cavaloPlaca;
            window.onSelecionarCavaloCombAET(cavaloPlaca);
        }

        const selPrin = document.getElementById("combPrincipalConjuntoSelect");
        if (selPrin) selPrin.value = carretaKey;
        window.aplicarConjuntoPrincipalSelecionado(carretaKey);
    };

    window.enviarPendentesParaSimulador = function() {
        const st = window.CombAet.state;
        const pendentes = (st.ultimoDiagnostico?.cavalos || []).filter(c => c.situacao === "SEM_NENHUMA" || c.situacao === "INCOMPLETA");
        if (pendentes.length === 0) {
            alert("Não há frotas sem AET ou incompletas para enviar ao Simulador.");
            return;
        }
        st.simCavalosMarcados = new Set(pendentes.map(c => c.cavalo_placa));
        const chkIncluir = document.getElementById("simIncluirJaCombinados");
        if (chkIncluir) chkIncluir.checked = true;
        window.alternarAbaCombinacoesAET("simulador");

        if (typeof Swal !== "undefined") {
            Swal.fire({
                icon: "info",
                title: `${pendentes.length} Frota(s) Enviada(s) ao Simulador`,
                text: "Elas já foram marcadas no Passo 1. Defina as Principais, misture as Complementares e exporte o Excel + ZIP de CRLVs.",
                timer: 2800,
                showConfirmButton: false,
                background: "#1e293b",
                color: "#f8fafc"
            });
        }
    };
})();
