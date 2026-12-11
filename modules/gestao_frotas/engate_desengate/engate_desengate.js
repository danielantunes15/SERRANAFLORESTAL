// ==================== modules/gestao_frotas/engate_desengate/engate_desengate.js ====================

(function () {
    let listaEngatesAtivos = [];
    let listaHistoricoEngates = [];
    let listaLogCompartimentos = [];
    let listaCarretasUnificadas = [];         // Ativas + Reserva
    let listaCarretasUnificadasInativas = []; // Inativas
    let listaAetsMemoria = [];
    let sugestoesCarretas = [];
    let cavalosCadastrados = [];              // Cavalos Ativos + Reserva
    let cavalosInativos = [];                 // Cavalos Inativos
    let semirreboquesCadastrados = [];        // Semirreboques Ativos + Reserva
    let abaAtual = 'ativos';
    let operacaoEmAndamento = false;
    let dragOrigemSugestao = null;
    let dragOrigemModalUnificar = null;

    function getSupabaseClient() {
        if (window.supabaseClient) return window.supabaseClient;
        if (typeof supabase !== 'undefined' && supabase) return supabase;
        if (typeof db !== 'undefined' && db && db.supabase) return db.supabase;
        return null;
    }

    function getFilialAtual() {
        if (window.currentUser && window.currentUser.filial_id && window.currentUser.filial_id !== 'CENTRAL') {
            return parseInt(window.currentUser.filial_id, 10);
        }
        return null;
    }

    function getUsuarioAtual() {
        if (window.currentUser) {
            const nome = window.currentUser.nome || window.currentUser.username || window.currentUser.email || 'Sistema';
            if (window.currentUser.nome && window.currentUser.username && window.currentUser.nome !== window.currentUser.username) {
                return `${window.currentUser.nome} (${window.currentUser.username})`;
            }
            return nome;
        }
        return 'Sistema';
    }

    function getUsuarioId() {
        if (window.currentUser && window.currentUser.id) {
            return String(window.currentUser.id);
        }
        return null;
    }

    function normalizarTexto(valor) {
        return (valor || '').toString().trim().toUpperCase();
    }

    function normalizarPlaca(valor) {
        return (valor || '').toString().toUpperCase().replace(/[^A-Z0-9]/g, '').trim();
    }

    function normalizarChaveGO(valor) {
        return (valor || '').toString().trim().toUpperCase().replace(/\s+/g, ' ');
    }

    function normalizarStatusOperacional(registro) {
        if (!registro) return 'ATIVO';
        if (registro.ativo === false) return 'INATIVO';
        const st = normalizarTexto(registro.status_operacional);
        if (st === 'RESERVA' || st === 'INATIVO') return st;
        return 'ATIVO';
    }

    function safeParseArray(val) {
        if (!val) return [];
        if (typeof val === 'string') {
            try {
                const parsed = JSON.parse(val);
                return Array.isArray(parsed) ? parsed : [];
            } catch {
                return [];
            }
        }
        return Array.isArray(val) ? val : [];
    }

    function formatarDataHora(iso) {
        if (!iso) return '-';
        try {
            return new Date(iso).toLocaleString('pt-BR', {
                day: '2-digit',
                month: '2-digit',
                year: 'numeric',
                hour: '2-digit',
                minute: '2-digit'
            });
        } catch {
            return iso;
        }
    }

    function formatarDataBR(isoDate) {
        if (!isoDate) return '-';
        const partes = String(isoDate).split('T')[0].split('-');
        if (partes.length === 3) return `${partes[2]}/${partes[1]}/${partes[0]}`;
        return isoDate;
    }

    function tratarErroBanco(err) {
        const msg = err?.message || String(err);
        if (msg.includes('BLOQUEIO_INTEGRIDADE')) {
            return msg.replace('BLOQUEIO_INTEGRIDADE:', '').trim();
        }
        if (msg.includes('uq_frota_engates_cavalo_ativo') || msg.includes('duplicate key')) {
            return 'Este cavalo mecânico já possui um engate ativo. Atualize a tela para ver o estado atual.';
        }
        return msg;
    }

    function obterInfoCavalo(placa) {
        const p = normalizarPlaca(placa);
        return cavalosCadastrados.find(c => c.placa === p) || cavalosInativos.find(c => c.placa === p) || null;
    }

    function obterFrotaCavalo(placa) {
        const info = obterInfoCavalo(placa);
        return info?.apelido ? normalizarTexto(info.apelido) : '';
    }

    function renderizarBadgeStatusOperacional(status) {
        if (status === 'RESERVA') {
            return `<span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bg-amber-500/20 text-amber-300 border border-amber-500/40"><i class="fas fa-pause-circle"></i> RESERVA</span>`;
        }
        if (status === 'INATIVO') {
            return `<span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bg-red-500/20 text-red-300 border border-red-500/40"><i class="fas fa-ban"></i> INATIVO</span>`;
        }
        return `<span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40"><i class="fas fa-check-circle"></i> ATIVO</span>`;
    }

    function detectarModalidadeConjunto(item) {
        const qtdAtivos = [item?.compartimento_1, item?.compartimento_2, item?.compartimento_3].filter(Boolean).length;
        if (qtdAtivos >= 3) return 'TRITREM';
        if (qtdAtivos === 2) return 'BITREM';
        const modBanco = normalizarTexto(item?.modalidade);
        if (modBanco === 'BITREM' || modBanco === 'TRITREM') return modBanco;
        const obs = normalizarTexto(item?.observacao);
        if (obs.includes('[BITREM]')) return 'BITREM';
        return qtdAtivos === 1 ? 'SIMPLES' : 'TRITREM';
    }

    function limparTagModalidadeObs(obs) {
        return (obs || '').replace(/\[(BITREM|TRITREM)\]\s*/gi, '').trim();
    }

    function obterCarretaUnificadaDoEngate(item) {
        if (!item) return null;
        if (item.carreta_unificada_id) {
            const porId = listaCarretasUnificadas.find(u => String(u.id) === String(item.carreta_unificada_id));
            if (porId) return porId;
        }
        if (item.numero_go) {
            const chave = normalizarChaveGO(item.numero_go);
            return listaCarretasUnificadas.find(u => normalizarChaveGO(u.numero_go) === chave) || null;
        }
        return null;
    }

    function obterPlacaOriginalCompartimento(item, numeroSlot) {
        const unif = obterCarretaUnificadaDoEngate(item);
        if (!unif) return null;
        const placa = normalizarPlaca(unif[`placa_${numeroSlot}`]);
        return placa || null;
    }

    // ==================== 1. CARREGAMENTO DA FROTA E AETs ====================
    async function carregarFrotaDocumentos() {
        cavalosCadastrados = [];
        cavalosInativos = [];
        semirreboquesCadastrados = [];

        let docs = [];
        try {
            if (typeof db !== 'undefined' && typeof db.getFrotasDocumentos === 'function') {
                docs = await db.getFrotasDocumentos();
            } else {
                const sb = getSupabaseClient();
                if (sb) {
                    let q = sb.from('frotas_documentos').select('*');
                    const filial = getFilialAtual();
                    if (filial) q = q.eq('filial_id', filial);
                    const { data } = await q;
                    docs = data || [];
                }
            }
        } catch (err) {
            console.error('[Engate] Erro ao carregar frotas_documentos:', err);
        }

        const filialAtual = getFilialAtual();
        const filtradosFilial = (docs || []).filter(v => {
            if (filialAtual && String(v.filial_id) !== String(filialAtual)) return false;
            return true;
        });

        filtradosFilial.forEach(v => {
            const tipo = normalizarTexto(v.tipo_veiculo);
            const placa = normalizarPlaca(v.placa);
            if (!placa) return;

            const statusOp = normalizarStatusOperacional(v);

            if (tipo.includes('CAVALO')) {
                const obj = {
                    id: v.id,
                    placa,
                    apelido: v.apelido || v.numero_frota || v.frota || v.numero_go || '',
                    marca_modelo: v.marca_modelo || '',
                    cor: v.cor || '',
                    data_entrada: v.data_entrada || null,
                    filial_id: v.filial_id,
                    ativo: v.ativo !== false,
                    status_operacional: statusOp,
                    ultimo_dia_trabalho: v.ultimo_dia_trabalho || null,
                    motivo_inativacao: v.motivo_inativacao || ''
                };
                if (statusOp === 'INATIVO') {
                    cavalosInativos.push(obj);
                } else {
                    cavalosCadastrados.push(obj);
                }
            } else if (
                tipo.includes('SEMI') ||
                tipo.includes('REBOQUE') ||
                tipo.includes('CARRETA')
            ) {
                if (statusOp !== 'INATIVO') {
                    const go = normalizarChaveGO(v.numero_go || v.rmt || v.apelido || v.frota || v.numero_frota);
                    semirreboquesCadastrados.push({
                        id: v.id,
                        placa,
                        numero_go: go,
                        marca_modelo: v.marca_modelo || '',
                        filial_id: v.filial_id,
                        status_operacional: statusOp
                    });
                }
            }
        });

        cavalosCadastrados.sort((a, b) => {
            const refA = (a.apelido || a.placa || '').toString();
            const refB = (b.apelido || b.placa || '').toString();
            return refA.localeCompare(refB, undefined, { numeric: true, sensitivity: 'base' });
        });
        cavalosInativos.sort((a, b) => {
            const refA = (a.apelido || a.placa || '').toString();
            const refB = (b.apelido || b.placa || '').toString();
            return refA.localeCompare(refB, undefined, { numeric: true, sensitivity: 'base' });
        });
        semirreboquesCadastrados.sort((a, b) => a.placa.localeCompare(b.placa));
    }

    async function carregarAets() {
        listaAetsMemoria = [];
        try {
            if (typeof db !== 'undefined' && typeof db.getAets === 'function') {
                const todas = await db.getAets();
                const filial = getFilialAtual();
                listaAetsMemoria = (todas || []).filter(a => !filial || String(a.filial_id) === String(filial));
            }
        } catch (err) {
            console.error('[Engate] Erro ao carregar AETs:', err);
        }
    }

    function aetEstaVencida(aet) {
        if (!aet || !aet.validade_fim) return false;
        const dataFim = new Date(String(aet.validade_fim).split('T')[0] + 'T23:59:59');
        if (Number.isNaN(dataFim.getTime())) return false;
        return dataFim.getTime() < Date.now();
    }

    function extrairComplementaresAet(aet) {
        const raw = safeParseArray(aet?.unidades_complementares);
        return raw.map(u => {
            if (typeof u === 'string') {
                return { placa: normalizarPlaca(u), papel: 'COMPLEMENTAR' };
            }
            return {
                placa: normalizarPlaca(u?.placa || u?.numero_placa || u?.veiculo_placa),
                papel: normalizarTexto(u?.tipo || u?.papel || u?.categoria || 'COMPLEMENTAR')
            };
        }).filter(x => !!x.placa);
    }

    function verificarAetCavalo(placaCavalo, tipoAet) {
        const placa = normalizarPlaca(placaCavalo);
        if (!placa) return null;
        const encontrada = listaAetsMemoria.find(a =>
            normalizarTexto(a.tipo) === tipoAet &&
            !!a.pdf_url &&
            normalizarPlaca(a.placa_cavalo) === placa
        );
        return encontrada || null;
    }

    function verificarAetCarreta(carretaUnificada, tipoAet) {
        if (!carretaUnificada) return null;
        const placasCarreta = [carretaUnificada.placa_1, carretaUnificada.placa_2, carretaUnificada.placa_3]
            .map(normalizarPlaca)
            .filter(Boolean);
        if (placasCarreta.length === 0) return null;

        const encontrada = listaAetsMemoria.find(a => {
            if (normalizarTexto(a.tipo) !== tipoAet || !a.pdf_url) return false;

            let placasPrincipaisAet = [];
            if (tipoAet === 'FEDERAL') {
                const uComps = safeParseArray(a.unidades_complementares).slice(0, 3);
                placasPrincipaisAet = uComps.map(u => normalizarPlaca(u?.placa)).filter(Boolean);
            } else {
                placasPrincipaisAet = [a.placa_reb1, a.placa_reb2, a.placa_reb3]
                    .map(normalizarPlaca)
                    .filter(Boolean);
            }

            return placasCarreta.every(p => placasPrincipaisAet.includes(p));
        });

        return encontrada || null;
    }

    // Diagnóstico detalhado por placa (Federal / Estadual, Principal / Complementar, Validade / PDF)
    function avaliarPlacaNaAet(placa, papelEsperado = 'UNIDADE', cavaloReferencia = '') {
        const p = normalizarPlaca(placa);
        const cavRef = normalizarPlaca(cavaloReferencia);

        if (!p) {
            return {
                placa: '',
                vazio: true,
                federal: { status: 'AUSENTE', rotulo: 'Sem placa', detalhe: '' },
                estadual: { status: 'AUSENTE', rotulo: 'Sem placa', detalhe: '' }
            };
        }

        function avaliarPorTipo(tipo) {
            const candidatas = listaAetsMemoria.filter(a => normalizarTexto(a.tipo) === tipo);
            let matchPrincipal = null;
            let matchComplementar = null;

            for (const a of candidatas) {
                const pCav = normalizarPlaca(a.placa_cavalo);
                const reb1 = normalizarPlaca(a.placa_reb1);
                const reb2 = normalizarPlaca(a.placa_reb2);
                const reb3 = normalizarPlaca(a.placa_reb3);
                const comps = extrairComplementaresAet(a);

                if (papelEsperado === 'CAVALO') {
                    if (pCav === p) {
                        matchPrincipal = matchPrincipal || a;
                    } else if (comps.some(c => c.placa === p)) {
                        matchComplementar = matchComplementar || a;
                    }
                } else {
                    const ehPrincipalEst = [reb1, reb2, reb3].includes(p);
                    const compMatch = comps.find(c => c.placa === p);
                    if (ehPrincipalEst) {
                        matchPrincipal = matchPrincipal || a;
                    } else if (compMatch) {
                        const papelItem = compMatch.papel.includes('PRINC') ? 'PRINCIPAL' : 'COMPLEMENTAR';
                        if (papelItem === 'PRINCIPAL') {
                            matchPrincipal = matchPrincipal || a;
                        } else {
                            matchComplementar = matchComplementar || a;
                        }
                    } else if (tipo === 'FEDERAL' && pCav && cavRef && pCav === cavRef) {
                        // Caso federal onde a placa não constou explicitamente nos arrays, mantém checagem conservadora
                    }
                }
            }

            const escolhida = matchPrincipal || matchComplementar;
            const vinculo = matchPrincipal ? 'Principal' : (matchComplementar ? 'Complementar' : null);

            if (!escolhida) {
                return {
                    status: 'PENDENTE',
                    vinculo: null,
                    rotulo: 'Sem AET',
                    detalhe: `${tipo === 'FEDERAL' ? 'Federal' : 'Estadual'}: não encontrada`
                };
            }

            const temPdf = !!escolhida.pdf_url;
            const vencida = aetEstaVencida(escolhida);
            const num = escolhida.numero_aet ? `Nº ${escolhida.numero_aet}` : '';
            const val = escolhida.validade_fim ? `Val: ${formatarDataBR(escolhida.validade_fim)}` : '';
            const infoExtra = [vinculo, num, val].filter(Boolean).join(' • ');

            if (!temPdf) {
                return {
                    status: 'PENDENTE',
                    vinculo,
                    rotulo: `${vinculo} (Sem PDF)`,
                    detalhe: `${tipo === 'FEDERAL' ? 'Federal' : 'Estadual'} ${infoExtra} — PDF pendente`
                };
            }

            if (vencida) {
                return {
                    status: 'VENCIDA',
                    vinculo,
                    rotulo: `${vinculo} (Vencida)`,
                    detalhe: `${tipo === 'FEDERAL' ? 'Federal' : 'Estadual'} ${infoExtra}`
                };
            }

            return {
                status: 'OK',
                vinculo,
                rotulo: vinculo,
                detalhe: `${tipo === 'FEDERAL' ? 'Federal' : 'Estadual'} ${infoExtra}`
            };
        }

        return {
            placa: p,
            vazio: false,
            federal: avaliarPorTipo('FEDERAL'),
            estadual: avaliarPorTipo('ESTADUAL')
        };
    }

    function avaliarCompatibilidadeEngate(cavaloPlaca, carretaUnifObj) {
        const cavNorm = normalizarPlaca(cavaloPlaca);
        const infoCav = obterInfoCavalo(cavNorm);
        const placasCarreta = carretaUnifObj
            ? [
                { slot: 1, placa: normalizarPlaca(carretaUnifObj.placa_1) },
                { slot: 2, placa: normalizarPlaca(carretaUnifObj.placa_2) },
                { slot: 3, placa: normalizarPlaca(carretaUnifObj.placa_3) }
            ].filter(x => !!x.placa)
            : [];

        if (!cavNorm && placasCarreta.length === 0) {
            return {
                nivel: 'NEUTRO',
                titulo: 'Selecione Cavalo e Carreta (GO / RMT)',
                resumo: 'O sistema verificará automaticamente AET Federal/Estadual (Principal ou Complementar) e compatibilidade do conjunto.',
                cavaloEval: null,
                compsEval: []
            };
        }

        const cavaloEval = cavNorm ? avaliarPlacaNaAet(cavNorm, 'CAVALO', cavNorm) : null;
        const compsEval = placasCarreta.map(item => ({
            slot: item.slot,
            evalData: avaliarPlacaNaAet(item.placa, 'UNIDADE', cavNorm)
        }));

        const pendenciasCriticas = [];
        const avisos = [];

        if (cavNorm) {
            if (infoCav && infoCav.status_operacional === 'INATIVO') {
                pendenciasCriticas.push(`Cavalo ${cavNorm} está INATIVO.`);
            } else if (infoCav && infoCav.status_operacional === 'RESERVA') {
                avisos.push(`Cavalo ${cavNorm} está em RESERVA.`);
            }

            if (cavaloEval.federal.status === 'PENDENTE' && cavaloEval.estadual.status === 'PENDENTE') {
                pendenciasCriticas.push(`Cavalo ${cavNorm} sem AET Federal e Estadual.`);
            } else {
                if (cavaloEval.federal.status === 'VENCIDA') pendenciasCriticas.push(`Cavalo ${cavNorm}: AET Federal vencida.`);
                else if (cavaloEval.federal.status === 'PENDENTE') avisos.push(`Cavalo ${cavNorm}: sem AET Federal.`);

                if (cavaloEval.estadual.status === 'VENCIDA') pendenciasCriticas.push(`Cavalo ${cavNorm}: AET Estadual vencida.`);
                else if (cavaloEval.estadual.status === 'PENDENTE') avisos.push(`Cavalo ${cavNorm}: sem AET Estadual.`);
            }
        }

        if (carretaUnifObj) {
            if (carretaUnifObj.status_operacional === 'INATIVO') {
                pendenciasCriticas.push(`Carreta GO ${carretaUnifObj.numero_go} está INATIVA.`);
            } else if (carretaUnifObj.status_operacional === 'RESERVA') {
                avisos.push(`Carreta GO ${carretaUnifObj.numero_go} está em RESERVA.`);
            }
        }

        compsEval.forEach(({ slot, evalData }) => {
            const semAmbas = evalData.federal.status === 'PENDENTE' && evalData.estadual.status === 'PENDENTE';
            if (semAmbas) {
                pendenciasCriticas.push(`${slot}º Comp. (${evalData.placa}) sem AET Federal e Estadual.`);
                return;
            }
            if (evalData.federal.status === 'VENCIDA') {
                pendenciasCriticas.push(`${slot}º Comp. (${evalData.placa}): AET Federal vencida.`);
            } else if (evalData.federal.status === 'PENDENTE') {
                avisos.push(`${slot}º Comp. (${evalData.placa}): sem AET Federal.`);
            }

            if (evalData.estadual.status === 'VENCIDA') {
                pendenciasCriticas.push(`${slot}º Comp. (${evalData.placa}): AET Estadual vencida.`);
            } else if (evalData.estadual.status === 'PENDENTE') {
                avisos.push(`${slot}º Comp. (${evalData.placa}): sem AET Estadual.`);
            }
        });

        let nivel = 'COMPATIVEL';
        let titulo = 'Conjunto Compatível (AETs Verificadas)';
        let resumo = 'Todas as placas selecionadas possuem documentação de AET válida na base.';

        if (pendenciasCriticas.length > 0) {
            nivel = 'INCOMPATIVEL';
            titulo = 'Atenção: Incompatibilidade / Pendência Crítica de AET';
            resumo = pendenciasCriticas.join(' ');
        } else if (avisos.length > 0) {
            nivel = 'ALERTA';
            titulo = 'Compatível com Ressalvas de AET / Status';
            resumo = avisos.join(' ');
        }

        return {
            nivel,
            titulo,
            resumo,
            cavaloEval,
            compsEval
        };
    }

    function renderizarChipAetDetalhe(prefixo, itemAet) {
        if (!itemAet) return '';
        let corClasses = 'bg-slate-900/80 text-slate-400 border-slate-700';
        let icone = 'fa-minus-circle';

        if (itemAet.status === 'OK') {
            corClasses = 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40';
            icone = 'fa-check-circle';
        } else if (itemAet.status === 'VENCIDA') {
            corClasses = 'bg-red-500/20 text-red-300 border-red-500/50';
            icone = 'fa-exclamation-circle';
        } else if (itemAet.status === 'PENDENTE') {
            corClasses = 'bg-amber-500/15 text-amber-300 border-amber-500/40';
            icone = 'fa-exclamation-triangle';
        }

        return `
            <span title="${itemAet.detalhe}" class="inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[10px] font-bold ${corClasses}">
                <i class="fas ${icone}"></i> ${prefixo}: ${itemAet.rotulo}
            </span>`;
    }

    function garantirPainelCompatibilidadeNoModal() {
        const modal = document.getElementById('modalEngateConjunto');
        if (!modal) return null;

        let painel = document.getElementById('painelCompatibilidadeEngate');
        if (!painel) {
            painel = document.createElement('div');
            painel.id = 'painelCompatibilidadeEngate';
            painel.className = 'rounded-xl p-4 border transition space-y-3';

            const inputObs = document.getElementById('inputEngateObs');
            const blocoObs = inputObs ? inputObs.parentElement : null;
            if (blocoObs && blocoObs.parentElement) {
                blocoObs.parentElement.insertBefore(painel, blocoObs);
            } else {
                const corpo = modal.querySelector('.p-6.space-y-5');
                if (corpo) corpo.appendChild(painel);
            }
        }

        const selCav = document.getElementById('selectCavaloEngate');
        if (selCav && !selCav.dataset.compatBound) {
            selCav.dataset.compatBound = '1';
            selCav.addEventListener('change', window.atualizarSinalCompatibilidadeEngate);
        }

        return painel;
    }

    window.atualizarSinalCompatibilidadeEngate = function () {
        const painel = garantirPainelCompatibilidadeNoModal();
        if (!painel) return;

        const cavalo = normalizarPlaca(document.getElementById('selectCavaloEngate')?.value);
        const idUnif = document.getElementById('selectCarretaUnificadaEngate')?.value;
        const unifObj = idUnif
            ? listaCarretasUnificadas.find(u => String(u.id) === String(idUnif))
            : null;

        const diag = avaliarCompatibilidadeEngate(cavalo, unifObj);

        const estiloContainer = {
            NEUTRO: 'bg-slate-800/70 border-slate-700 text-slate-200',
            COMPATIVEL: 'bg-emerald-950/40 border-emerald-500/50 text-emerald-100',
            ALERTA: 'bg-amber-950/40 border-amber-500/50 text-amber-100',
            INCOMPATIVEL: 'bg-red-950/45 border-red-500/50 text-red-100'
        }[diag.nivel] || 'bg-slate-800/70 border-slate-700 text-slate-200';

        const badgeSinal = {
            NEUTRO: `<span class="px-2.5 py-1 rounded-full text-[11px] font-extrabold bg-slate-700 text-slate-200 border border-slate-600"><i class="fas fa-info-circle mr-1"></i> AGUARDANDO</span>`,
            COMPATIVEL: `<span class="px-2.5 py-1 rounded-full text-[11px] font-extrabold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40"><i class="fas fa-check-circle mr-1"></i> COMPATÍVEL</span>`,
            ALERTA: `<span class="px-2.5 py-1 rounded-full text-[11px] font-extrabold bg-amber-500/20 text-amber-300 border border-amber-500/40"><i class="fas fa-exclamation-triangle mr-1"></i> RESSALVA AET</span>`,
            INCOMPATIVEL: `<span class="px-2.5 py-1 rounded-full text-[11px] font-extrabold bg-red-500/20 text-red-300 border border-red-500/40"><i class="fas fa-times-circle mr-1"></i> INCOMPATÍVEL</span>`
        }[diag.nivel];

        painel.className = `rounded-xl p-4 border transition space-y-3 ${estiloContainer}`;

        let htmlPlacas = '';
        if (diag.cavaloEval || diag.compsEval.length > 0) {
            const cards = [];
            if (diag.cavaloEval) {
                cards.push(`
                    <div class="bg-slate-900/80 border border-slate-700/80 rounded-lg p-2.5 space-y-1.5">
                        <div class="flex items-center justify-between">
                            <span class="text-[10px] font-bold uppercase text-sky-400">Cavalo</span>
                            <span class="text-xs font-extrabold text-white">${diag.cavaloEval.placa}</span>
                        </div>
                        <div class="flex flex-wrap gap-1">
                            ${renderizarChipAetDetalhe('FED', diag.cavaloEval.federal)}
                            ${renderizarChipAetDetalhe('EST', diag.cavaloEval.estadual)}
                        </div>
                    </div>
                `);
            }
            diag.compsEval.forEach(({ slot, evalData }) => {
                cards.push(`
                    <div class="bg-slate-900/80 border border-slate-700/80 rounded-lg p-2.5 space-y-1.5">
                        <div class="flex items-center justify-between">
                            <span class="text-[10px] font-bold uppercase text-amber-400">${slot}º Comp.</span>
                            <span class="text-xs font-extrabold text-white">${evalData.placa}</span>
                        </div>
                        <div class="flex flex-wrap gap-1">
                            ${renderizarChipAetDetalhe('FED', evalData.federal)}
                            ${renderizarChipAetDetalhe('EST', evalData.estadual)}
                        </div>
                    </div>
                `);
            });

            htmlPlacas = `<div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 pt-1">${cards.join('')}</div>`;
        }

        painel.innerHTML = `
            <div class="flex flex-wrap items-center justify-between gap-2">
                <div class="text-xs font-extrabold uppercase tracking-wider flex items-center gap-2">
                    <i class="fas fa-shield-alt"></i>
                    <span>${diag.titulo}</span>
                </div>
                ${badgeSinal}
            </div>
            <p class="text-xs text-slate-300 leading-relaxed">${diag.resumo}</p>
            ${htmlPlacas}
        `;
    };

    function renderizarSeloAet(aetEncontrada) {
        if (aetEncontrada) {
            const titulo = `AET nº ${aetEncontrada.numero_aet || '-'} | Validade: ${aetEncontrada.validade_fim || '-'}`;
            return `
                <span title="${titulo}" class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                    <i class="fas fa-check-circle text-emerald-400"></i> Validada
                </span>`;
        }
        return `
            <span title="AET principal não anexada" class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-red-500/15 text-red-300 border border-red-500/40">
                <i class="fas fa-times-circle text-red-400"></i> Pendente
            </span>`;
    }

    // ==================== 2. CARREGAMENTO DE CARRETAS UNIFICADAS, ENGATES E HISTÓRICO ====================
    async function carregarDadosModulo() {
        const sb = getSupabaseClient();
        if (!sb) {
            Swal.fire({ icon: 'error', title: 'Erro', text: 'Conexão com o Supabase não encontrada.', background: '#0f172a', color: '#f8fafc' });
            return;
        }

        const filial = getFilialAtual();

        try {
            let qUnif = sb.from('frota_carretas_unificadas').select('*').order('numero_go', { ascending: true });
            if (filial) qUnif = qUnif.eq('filial_id', filial);
            const { data: todasUnif, error: errUnif } = await qUnif;
            if (errUnif) throw errUnif;

            listaCarretasUnificadas = [];
            listaCarretasUnificadasInativas = [];
            (todasUnif || []).forEach(u => {
                const st = normalizarStatusOperacional(u);
                u.status_operacional = st;
                if (st === 'INATIVO') {
                    listaCarretasUnificadasInativas.push(u);
                } else {
                    listaCarretasUnificadas.push(u);
                }
            });

            listaCarretasUnificadas.sort((a, b) => (a.numero_go || '').localeCompare(b.numero_go || '', undefined, { numeric: true, sensitivity: 'base' }));
            listaCarretasUnificadasInativas.sort((a, b) => (a.numero_go || '').localeCompare(b.numero_go || '', undefined, { numeric: true, sensitivity: 'base' }));

            let qEng = sb.from('frota_engates').select('*').eq('status', 'ENGATADO').order('data_engate', { ascending: false });
            if (filial) qEng = qEng.eq('filial_id', filial);
            const { data: eng, error: errEng } = await qEng;
            if (errEng) throw errEng;
            listaEngatesAtivos = eng || [];

            let qHist = sb.from('frota_engates_historico').select('*').order('data_movimentacao', { ascending: false }).limit(300);
            if (filial) qHist = qHist.eq('filial_id', filial);
            const { data: hist, error: errHist } = await qHist;
            if (errHist) throw errHist;
            listaHistoricoEngates = hist || [];

            calcularSugestoesUnificacao();
            atualizarKPIs();
            renderizarConjuntosEngatados();
            renderizarCarretasReservasPrincipal();
            renderizarDisponiveisAet();
            renderizarSugestoesCarretas();
            renderizarTabelaCarretasUnificadas();
            renderizarAbaInativos();
            renderizarHistoricoEngates();

            await window.buscarHistoricoCompartimentos(true);
        } catch (err) {
            console.error('[Engate] Erro ao carregar dados:', err);
            const tbody = document.getElementById('listaConjuntosEngatados');
            if (tbody) {
                tbody.innerHTML = `
                    <tr>
                        <td colspan="11" class="py-8 text-center text-red-300">
                            <i class="fas fa-exclamation-triangle text-xl mr-2"></i>
                            Erro ao carregar dados do banco. Verifique se executou o script SQL completo.
                        </td>
                    </tr>`;
            }
        }
    }

    // ==================== 3. RECONHECIMENTO AUTOMÁTICO DE SEMIRREBOQUES POR GO/RMT ====================
    function calcularSugestoesUnificacao() {
        const placasJaUnificadas = new Set();

        [...listaCarretasUnificadas, ...listaCarretasUnificadasInativas].forEach(c => {
            if (c.placa_1) placasJaUnificadas.add(normalizarPlaca(c.placa_1));
            if (c.placa_2) placasJaUnificadas.add(normalizarPlaca(c.placa_2));
            if (c.placa_3) placasJaUnificadas.add(normalizarPlaca(c.placa_3));
        });

        const gruposPorGO = {};
        semirreboquesCadastrados.forEach(sr => {
            if (!sr.numero_go) return;
            if (placasJaUnificadas.has(sr.placa)) return;
            const chaveGO = normalizarChaveGO(sr.numero_go);
            if (!gruposPorGO[chaveGO]) gruposPorGO[chaveGO] = [];
            gruposPorGO[chaveGO].push(sr);
        });

        sugestoesCarretas = [];
        Object.entries(gruposPorGO).forEach(([go, lista]) => {
            const existente = listaCarretasUnificadas.find(c => normalizarChaveGO(c.numero_go) === go);
            if (lista.length >= 2 || existente) {
                sugestoesCarretas.push({
                    numero_go: go,
                    placa_1: lista[0]?.placa || null,
                    placa_2: lista[1]?.placa || null,
                    placa_3: lista[2]?.placa || null,
                    total_encontrado: lista.length,
                    ja_existe_parcial: !!existente,
                    carreta_existente_id: existente?.id || null,
                    filial_id: lista[0]?.filial_id || getFilialAtual()
                });
            }
        });

        sugestoesCarretas.sort((a, b) => b.total_encontrado - a.total_encontrado || a.numero_go.localeCompare(b.numero_go, undefined, { numeric: true, sensitivity: 'base' }));
    }

    function obterPlacasEmUso(ignorarEngateId = null) {
        const cavalosUsados = new Set();
        const carretasUsadas = new Set();
        const unificadasUsadas = new Set();

        listaEngatesAtivos.forEach(e => {
            if (ignorarEngateId && String(e.id) === String(ignorarEngateId)) return;
            if (e.cavalo_placa) cavalosUsados.add(normalizarPlaca(e.cavalo_placa));
            if (e.carreta_unificada_id) unificadasUsadas.add(String(e.carreta_unificada_id));
            if (e.compartimento_1) carretasUsadas.add(normalizarPlaca(e.compartimento_1));
            if (e.compartimento_2) carretasUsadas.add(normalizarPlaca(e.compartimento_2));
            if (e.compartimento_3) carretasUsadas.add(normalizarPlaca(e.compartimento_3));
        });

        return { cavalosUsados, carretasUsadas, unificadasUsadas };
    }

    function atualizarKPIs() {
        const { cavalosUsados, unificadasUsadas } = obterPlacasEmUso();
        const cavalosLivres = cavalosCadastrados.filter(c => !cavalosUsados.has(c.placa)).length;
        const cavalosReserva = cavalosCadastrados.filter(c => c.status_operacional === 'RESERVA').length;
        const carretasLivres = listaCarretasUnificadas.filter(u => !unificadasUsadas.has(String(u.id))).length;
        const carretasReserva = listaCarretasUnificadas.filter(u => u.status_operacional === 'RESERVA').length;
        const totalInativos = cavalosInativos.length + listaCarretasUnificadasInativas.length;

        const elAtivos = document.getElementById('kpiEngatesAtivos');
        const elCav = document.getElementById('kpiCavalosLivres');
        const elCavRes = document.getElementById('kpiCavalosReservaTexto');
        const elUnif = document.getElementById('kpiCarretasUnificadas');
        const elUnifLivres = document.getElementById('kpiCarretasLivresTexto');
        const elUnifRes = document.getElementById('kpiCarretasReservaTexto');
        const elSug = document.getElementById('kpiSugestoesPendentes');
        const badgeInat = document.getElementById('badgeQtdInativos');

        if (elAtivos) elAtivos.textContent = listaEngatesAtivos.length;
        if (elCav) elCav.textContent = cavalosLivres;
        if (elCavRes) elCavRes.textContent = cavalosReserva;
        if (elUnif) elUnif.textContent = listaCarretasUnificadas.length;
        if (elUnifLivres) elUnifLivres.textContent = carretasLivres;
        if (elUnifRes) elUnifRes.textContent = carretasReserva;
        if (elSug) elSug.textContent = sugestoesCarretas.length;

        if (badgeInat) {
            if (totalInativos > 0) {
                badgeInat.textContent = totalInativos;
                badgeInat.classList.remove('hidden');
            } else {
                badgeInat.classList.add('hidden');
            }
        }
    }

    // ==================== 4. GRAVAÇÃO DE HISTÓRICO ====================
    async function registrarHistoricoGeral(payload) {
        const sb = getSupabaseClient();
        if (!sb) return;
        const { error } = await sb.from('frota_engates_historico').insert([{
            filial_id: getFilialAtual(),
            usuario_responsavel: getUsuarioAtual(),
            ...payload
        }]);
        if (error) console.error('[Engate] Erro ao gravar histórico geral:', error);
    }

    async function registrarLogsCompartimentos(registros) {
        if (!Array.isArray(registros) || registros.length === 0) return;
        const sb = getSupabaseClient();
        if (!sb) return;

        const filial = getFilialAtual();
        const usuario = getUsuarioAtual();
        const usuarioId = getUsuarioId();

        const payload = registros.map(r => ({
            filial_id: filial,
            engate_id: r.engate_id || null,
            placa_compartimento: normalizarPlaca(r.placa_compartimento),
            posicao_compartimento: r.posicao_compartimento,
            acao: r.acao,
            cavalo_placa: normalizarPlaca(r.cavalo_placa),
            numero_go: r.numero_go || null,
            motivo: r.motivo || null,
            usuario_id: usuarioId,
            usuario_responsavel: usuario
        }));

        const { error } = await sb.from('frota_engates_compartimentos_log').insert(payload);
        if (error) console.error('[Engate] Erro ao gravar log por compartimento:', error);
    }

    async function registrarHistoricoDocumento(placa, filialId, acao, detalhes = {}) {
        try {
            const sb = getSupabaseClient();
            if (!sb) return;
            await sb.from('frotas_documentos_historico').insert({
                frota_documento_id: detalhes.id ? String(detalhes.id) : null,
                placa: normalizarPlaca(placa),
                filial_id: filialId || getFilialAtual(),
                acao,
                ultimo_dia_trabalho: detalhes.ultimo_dia_trabalho || null,
                motivo: detalhes.motivo || null,
                usuario: getUsuarioAtual(),
                criado_em: new Date().toISOString()
            });
        } catch (err) {
            console.warn('[Engate] Aviso ao gravar em frotas_documentos_historico:', err);
        }
    }

    async function desengatarAutomaticamenteSeEngatado(engateItem, motivoAuto) {
        if (!engateItem) return;
        const sb = getSupabaseClient();
        if (!sb) return;

        const { error } = await sb.from('frota_engates').update({
            status: 'DESENGATADO',
            updated_at: new Date().toISOString()
        }).eq('id', engateItem.id);
        if (error) throw error;

        const logsComp = [];
        [engateItem.compartimento_1, engateItem.compartimento_2, engateItem.compartimento_3].forEach((placa, idx) => {
            if (placa) {
                logsComp.push({
                    engate_id: engateItem.id,
                    placa_compartimento: placa,
                    posicao_compartimento: idx + 1,
                    acao: 'DESENGATE',
                    cavalo_placa: engateItem.cavalo_placa,
                    numero_go: engateItem.numero_go,
                    motivo: motivoAuto
                });
            }
        });

        await registrarLogsCompartimentos(logsComp);
        await registrarHistoricoGeral({
            acao: 'DESENGATE_TOTAL',
            cavalo_placa: engateItem.cavalo_placa,
            numero_go: engateItem.numero_go,
            modalidade: detectarModalidadeConjunto(engateItem),
            compartimento_1: engateItem.compartimento_1,
            compartimento_2: engateItem.compartimento_2,
            compartimento_3: engateItem.compartimento_3,
            detalhe: motivoAuto
        });
    }

    // ==================== 5. GESTÃO DE STATUS (ATIVO / RESERVA / INATIVO) SEPARADO ====================
    window.abrirMenuStatusConjunto = async function (engateId) {
        const item = listaEngatesAtivos.find(e => String(e.id) === String(engateId));
        if (!item) return;

        const infoCav = obterInfoCavalo(item.cavalo_placa);
        const statusCav = infoCav?.status_operacional || 'ATIVO';
        const unifObj = obterCarretaUnificadaDoEngate(item);
        const statusCar = unifObj?.status_operacional || 'ATIVO';
        const frotaCav = obterFrotaCavalo(item.cavalo_placa);

        await Swal.fire({
            title: `<span style="color:#f8fafc">Status: ${frotaCav ? frotaCav + ' - ' : ''}${item.cavalo_placa}</span>`,
            background: '#0f172a',
            color: '#f8fafc',
            showConfirmButton: false,
            showCloseButton: true,
            html: `
                <div class="text-left space-y-4 text-sm mt-2">
                    <div style="background:#1e293b; border:1px solid #334155; border-radius:10px; padding:14px;">
                        <div class="flex items-center justify-between mb-3">
                            <span style="color:#38bdf8; font-weight:800;"><i class="fas fa-truck mr-1"></i> CAVALO: ${item.cavalo_placa}</span>
                            <span style="font-size:11px; font-weight:800; color:${statusCav === 'RESERVA' ? '#fbbf24' : '#34d399'}">${statusCav}</span>
                        </div>
                        <div class="flex gap-2">
                            <button onclick="Swal.close(); window.alternarReservaCavalo('${item.cavalo_placa}')" class="flex-1 py-2 rounded-lg bg-amber-500/20 hover:bg-amber-500/35 border border-amber-500/40 text-amber-300 font-bold text-xs transition">
                                <i class="fas fa-pause-circle mr-1"></i> ${statusCav === 'RESERVA' ? 'Voltar p/ Ativo' : 'Colocar Reserva'}
                            </button>
                            <button onclick="Swal.close(); window.inativarCavaloSeparado('${item.cavalo_placa}')" class="flex-1 py-2 rounded-lg bg-red-500/20 hover:bg-red-500/35 border border-red-500/40 text-red-300 font-bold text-xs transition">
                                <i class="fas fa-ban mr-1"></i> Inativar Cavalo
                            </button>
                        </div>
                    </div>

                    ${unifObj ? `
                    <div style="background:#1e293b; border:1px solid #334155; border-radius:10px; padding:14px;">
                        <div class="flex items-center justify-between mb-3">
                            <span style="color:#fbbf24; font-weight:800;"><i class="fas fa-trailer mr-1"></i> CARRETA GO: ${unifObj.numero_go}</span>
                            <span style="font-size:11px; font-weight:800; color:${statusCar === 'RESERVA' ? '#fbbf24' : '#34d399'}">${statusCar}</span>
                        </div>
                        <div class="flex gap-2">
                            <button onclick="Swal.close(); window.alternarReservaCarreta('${unifObj.id}')" class="flex-1 py-2 rounded-lg bg-amber-500/20 hover:bg-amber-500/35 border border-amber-500/40 text-amber-300 font-bold text-xs transition">
                                <i class="fas fa-pause-circle mr-1"></i> ${statusCar === 'RESERVA' ? 'Voltar p/ Ativa' : 'Colocar Reserva'}
                            </button>
                            <button onclick="Swal.close(); window.inativarCarretaSeparada('${unifObj.id}')" class="flex-1 py-2 rounded-lg bg-red-500/20 hover:bg-red-500/35 border border-red-500/40 text-red-300 font-bold text-xs transition">
                                <i class="fas fa-ban mr-1"></i> Inativar Carreta
                            </button>
                        </div>
                    </div>
                    ` : ''}
                </div>
            `
        });
    };

    window.alternarReservaCavalo = async function (placa) {
        if (operacaoEmAndamento) return;
        const cav = obterInfoCavalo(placa);
        if (!cav) return;

        const novoStatus = cav.status_operacional === 'RESERVA' ? 'ATIVO' : 'RESERVA';
        const textoAcao = novoStatus === 'RESERVA' ? 'colocar em RESERVA' : 'retornar para ATIVO';

        const { isConfirmed } = await Swal.fire({
            title: `Alterar status do Cavalo ${cav.placa}?`,
            text: `Deseja ${textoAcao} apenas o cavalo mecânico ${cav.placa}?`,
            icon: 'question',
            background: '#0f172a',
            color: '#f8fafc',
            showCancelButton: true,
            confirmButtonText: novoStatus === 'RESERVA' ? 'Sim, Colocar Reserva' : 'Sim, Tornar Ativo',
            cancelButtonText: 'Cancelar',
            confirmButtonColor: novoStatus === 'RESERVA' ? '#d97706' : '#059669'
        });
        if (!isConfirmed) return;

        const sb = getSupabaseClient();
        operacaoEmAndamento = true;
        try {
            let q = sb.from('frotas_documentos').update({
                ativo: true,
                status_operacional: novoStatus,
                atualizado_em: new Date().toISOString()
            });
            q = cav.id ? q.eq('id', cav.id) : q.eq('placa', cav.placa);
            const { error } = await q;
            if (error) throw error;

            await registrarHistoricoDocumento(cav.placa, cav.filial_id, 'STATUS_OPERACIONAL', {
                id: cav.id,
                motivo: `Cavalo alterado para ${novoStatus} via Engate e Desengate`
            });

            Swal.fire({ icon: 'success', title: `Cavalo ${novoStatus}!`, timer: 1400, showConfirmButton: false, background: '#0f172a', color: '#f8fafc' });
            await window.initFrotaEngateDesengate();
        } catch (err) {
            Swal.fire({ icon: 'error', title: 'Erro', text: tratarErroBanco(err), background: '#0f172a', color: '#f8fafc' });
        } finally {
            operacaoEmAndamento = false;
        }
    };

    window.inativarCavaloSeparado = async function (placa) {
        if (operacaoEmAndamento) return;
        const cav = obterInfoCavalo(placa);
        if (!cav) return;

        const engateAtual = listaEngatesAtivos.find(e => normalizarPlaca(e.cavalo_placa) === cav.placa);
        const hojeISO = new Date().toISOString().split('T')[0];

        const { value: formValues } = await Swal.fire({
            title: `<span style="color:#f8fafc">Inativar Cavalo ${cav.placa}</span>`,
            background: '#0f172a',
            color: '#f8fafc',
            html: `
                <div class="text-left space-y-3 text-sm" style="color:#e2e8f0">
                    ${engateAtual ? `
                        <div style="background:#451a03; border:1px solid #f59e0b; border-radius:8px; padding:10px 12px; color:#fde68a; font-size:12px;">
                            <i class="fas fa-exclamation-triangle mr-1"></i>
                            Este cavalo está engatado com a carreta <strong>GO/RMT ${engateAtual.numero_go || '-'}</strong>. Ao inativar o cavalo, a carreta será <strong>desengatada automaticamente</strong> e ficará disponível.
                        </div>
                    ` : ''}
                    <div>
                        <label style="color:#94a3b8; font-size:11px; font-weight:700; text-transform:uppercase; display:block; margin-bottom:4px;">Último Dia de Trabalho *</label>
                        <input type="date" id="swalCavUltDia" value="${hojeISO}" style="width:100%; padding:10px; border-radius:8px; background:#1e293b; border:1px solid #475569; color:#ffffff;">
                    </div>
                    <div>
                        <label style="color:#94a3b8; font-size:11px; font-weight:700; text-transform:uppercase; display:block; margin-bottom:4px;">Motivo da Inativação *</label>
                        <input type="text" id="swalCavMotivo" placeholder="Ex: Venda, Fim de contrato, Manutenção longa..." style="width:100%; padding:10px; border-radius:8px; background:#1e293b; border:1px solid #475569; color:#ffffff;">
                    </div>
                </div>
            `,
            showCancelButton: true,
            confirmButtonText: 'Confirmar Inativação',
            cancelButtonText: 'Cancelar',
            confirmButtonColor: '#dc2626',
            preConfirm: () => {
                const ultimoDia = document.getElementById('swalCavUltDia')?.value;
                const motivo = (document.getElementById('swalCavMotivo')?.value || '').trim();
                if (!ultimoDia || !motivo) return Swal.showValidationMessage('Preencha a data e o motivo.');
                return { ultimoDia, motivo };
            }
        });
        if (!formValues) return;

        const sb = getSupabaseClient();
        operacaoEmAndamento = true;
        try {
            if (engateAtual) {
                await desengatarAutomaticamenteSeEngatado(engateAtual, `Desengate automático: Cavalo ${cav.placa} inativado (${formValues.motivo})`);
            }

            const agora = new Date().toISOString();
            let q = sb.from('frotas_documentos').update({
                ativo: false,
                status_operacional: 'INATIVO',
                ultimo_dia_trabalho: formValues.ultimoDia,
                motivo_inativacao: formValues.motivo,
                inativado_em: agora,
                inativado_por: getUsuarioAtual(),
                atualizado_em: agora
            });
            q = cav.id ? q.eq('id', cav.id) : q.eq('placa', cav.placa);
            const { error } = await q;
            if (error) throw error;

            await registrarHistoricoDocumento(cav.placa, cav.filial_id, 'INATIVACAO', {
                id: cav.id,
                ultimo_dia_trabalho: formValues.ultimoDia,
                motivo: formValues.motivo
            });

            Swal.fire({ icon: 'success', title: 'Cavalo Inativado!', text: `${cav.placa} movido para a aba Inativos.`, background: '#0f172a', color: '#f8fafc' });
            await window.initFrotaEngateDesengate();
        } catch (err) {
            Swal.fire({ icon: 'error', title: 'Erro', text: tratarErroBanco(err), background: '#0f172a', color: '#f8fafc' });
        } finally {
            operacaoEmAndamento = false;
        }
    };

    window.reativarCavaloSeparado = async function (placa) {
        if (operacaoEmAndamento) return;
        const cav = cavalosInativos.find(c => c.placa === normalizarPlaca(placa));
        if (!cav) return;

        const { isConfirmed } = await Swal.fire({
            title: `Reativar Cavalo ${cav.placa}?`,
            text: 'O cavalo voltará a ficar disponível como ATIVO no sistema.',
            icon: 'question',
            background: '#0f172a',
            color: '#f8fafc',
            showCancelButton: true,
            confirmButtonText: 'Sim, Reativar',
            cancelButtonText: 'Cancelar',
            confirmButtonColor: '#059669'
        });
        if (!isConfirmed) return;

        const sb = getSupabaseClient();
        operacaoEmAndamento = true;
        try {
            let q = sb.from('frotas_documentos').update({
                ativo: true,
                status_operacional: 'ATIVO',
                atualizado_em: new Date().toISOString()
            });
            q = cav.id ? q.eq('id', cav.id) : q.eq('placa', cav.placa);
            const { error } = await q;
            if (error) throw error;

            await registrarHistoricoDocumento(cav.placa, cav.filial_id, 'REATIVACAO', {
                id: cav.id,
                motivo: 'Cavalo reativado via Engate e Desengate'
            });

            Swal.fire({ icon: 'success', title: 'Cavalo Reativado!', timer: 1500, showConfirmButton: false, background: '#0f172a', color: '#f8fafc' });
            await window.initFrotaEngateDesengate();
        } catch (err) {
            Swal.fire({ icon: 'error', title: 'Erro', text: tratarErroBanco(err), background: '#0f172a', color: '#f8fafc' });
        } finally {
            operacaoEmAndamento = false;
        }
    };

    window.alternarReservaCarreta = async function (carretaId) {
        if (operacaoEmAndamento) return;
        const u = listaCarretasUnificadas.find(x => String(x.id) === String(carretaId));
        if (!u) return;

        const novoStatus = u.status_operacional === 'RESERVA' ? 'ATIVO' : 'RESERVA';
        const placas = [u.placa_1, u.placa_2, u.placa_3].map(normalizarPlaca).filter(Boolean);

        const { isConfirmed } = await Swal.fire({
            title: `Alterar status da Carreta GO ${u.numero_go}?`,
            text: `Todas as ${placas.length} placas (${placas.join(', ')}) passarão para ${novoStatus}.`,
            icon: 'question',
            background: '#0f172a',
            color: '#f8fafc',
            showCancelButton: true,
            confirmButtonText: novoStatus === 'RESERVA' ? 'Sim, Colocar Reserva' : 'Sim, Tornar Ativa',
            cancelButtonText: 'Cancelar',
            confirmButtonColor: novoStatus === 'RESERVA' ? '#d97706' : '#059669'
        });
        if (!isConfirmed) return;

        const sb = getSupabaseClient();
        operacaoEmAndamento = true;
        try {
            const agora = new Date().toISOString();
            const { error: errU } = await sb.from('frota_carretas_unificadas').update({
                ativo: true,
                status_operacional: novoStatus,
                atualizado_em: agora
            }).eq('id', u.id);
            if (errU) throw errU;

            if (placas.length > 0) {
                let qDocs = sb.from('frotas_documentos').update({
                    ativo: true,
                    status_operacional: novoStatus,
                    atualizado_em: agora
                }).in('placa', placas);
                if (u.filial_id) qDocs = qDocs.eq('filial_id', u.filial_id);
                const { error: errD } = await qDocs;
                if (errD) throw errD;

                for (const p of placas) {
                    await registrarHistoricoDocumento(p, u.filial_id, 'STATUS_OPERACIONAL', {
                        motivo: `Carreta GO/RMT ${u.numero_go} alterada para ${novoStatus}`
                    });
                }
            }

            Swal.fire({ icon: 'success', title: `Carreta ${novoStatus}!`, timer: 1400, showConfirmButton: false, background: '#0f172a', color: '#f8fafc' });
            await window.initFrotaEngateDesengate();
        } catch (err) {
            Swal.fire({ icon: 'error', title: 'Erro', text: tratarErroBanco(err), background: '#0f172a', color: '#f8fafc' });
        } finally {
            operacaoEmAndamento = false;
        }
    };

    window.inativarCarretaSeparada = async function (carretaId) {
        if (operacaoEmAndamento) return;
        const u = listaCarretasUnificadas.find(x => String(x.id) === String(carretaId));
        if (!u) return;

        const placas = [u.placa_1, u.placa_2, u.placa_3].map(normalizarPlaca).filter(Boolean);
        const engateAtual = listaEngatesAtivos.find(e =>
            String(e.carreta_unificada_id) === String(u.id) ||
            normalizarChaveGO(e.numero_go) === normalizarChaveGO(u.numero_go)
        );
        const hojeISO = new Date().toISOString().split('T')[0];

        const { value: formValues } = await Swal.fire({
            title: `<span style="color:#f8fafc">Inativar Carreta GO ${u.numero_go}</span>`,
            background: '#0f172a',
            color: '#f8fafc',
            html: `
                <div class="text-left space-y-3 text-sm" style="color:#e2e8f0">
                    <div style="background:#1e293b; border:1px solid #334155; border-radius:8px; padding:10px 12px; font-size:12px;">
                        Placas que serão inativadas juntas: <strong style="color:#fbbf24">${placas.join(' • ')}</strong>
                    </div>
                    ${engateAtual ? `
                        <div style="background:#451a03; border:1px solid #f59e0b; border-radius:8px; padding:10px 12px; color:#fde68a; font-size:12px;">
                            <i class="fas fa-exclamation-triangle mr-1"></i>
                            Esta carreta está engatada no cavalo <strong>${engateAtual.cavalo_placa}</strong>. Ao inativar a carreta, o cavalo será <strong>desengatado automaticamente</strong> e ficará disponível.
                        </div>
                    ` : ''}
                    <div>
                        <label style="color:#94a3b8; font-size:11px; font-weight:700; text-transform:uppercase; display:block; margin-bottom:4px;">Último Dia de Trabalho *</label>
                        <input type="date" id="swalCarUltDia" value="${hojeISO}" style="width:100%; padding:10px; border-radius:8px; background:#1e293b; border:1px solid #475569; color:#ffffff;">
                    </div>
                    <div>
                        <label style="color:#94a3b8; font-size:11px; font-weight:700; text-transform:uppercase; display:block; margin-bottom:4px;">Motivo da Inativação *</label>
                        <input type="text" id="swalCarMotivo" placeholder="Ex: Reforma, Fim de contrato, Baixa..." style="width:100%; padding:10px; border-radius:8px; background:#1e293b; border:1px solid #475569; color:#ffffff;">
                    </div>
                </div>
            `,
            showCancelButton: true,
            confirmButtonText: 'Confirmar Inativação',
            cancelButtonText: 'Cancelar',
            confirmButtonColor: '#dc2626',
            preConfirm: () => {
                const ultimoDia = document.getElementById('swalCarUltDia')?.value;
                const motivo = (document.getElementById('swalCarMotivo')?.value || '').trim();
                if (!ultimoDia || !motivo) return Swal.showValidationMessage('Preencha a data e o motivo.');
                return { ultimoDia, motivo };
            }
        });
        if (!formValues) return;

        const sb = getSupabaseClient();
        operacaoEmAndamento = true;
        try {
            if (engateAtual) {
                await desengatarAutomaticamenteSeEngatado(engateAtual, `Desengate automático: Carreta GO ${u.numero_go} inativada (${formValues.motivo})`);
            }

            const agora = new Date().toISOString();
            const usuario = getUsuarioAtual();

            const { error: errU } = await sb.from('frota_carretas_unificadas').update({
                ativo: false,
                status_operacional: 'INATIVO',
                ultimo_dia_trabalho: formValues.ultimoDia,
                motivo_inativacao: formValues.motivo,
                inativado_em: agora,
                inativado_por: usuario,
                atualizado_em: agora
            }).eq('id', u.id);
            if (errU) throw errU;

            if (placas.length > 0) {
                let qDocs = sb.from('frotas_documentos').update({
                    ativo: false,
                    status_operacional: 'INATIVO',
                    ultimo_dia_trabalho: formValues.ultimoDia,
                    motivo_inativacao: formValues.motivo,
                    inativado_em: agora,
                    inativado_por: usuario,
                    atualizado_em: agora
                }).in('placa', placas);
                if (u.filial_id) qDocs = qDocs.eq('filial_id', u.filial_id);
                const { error: errD } = await qDocs;
                if (errD) throw errD;

                for (const p of placas) {
                    await registrarHistoricoDocumento(p, u.filial_id, 'INATIVACAO', {
                        ultimo_dia_trabalho: formValues.ultimoDia,
                        motivo: `Carreta GO/RMT ${u.numero_go} inativada — ${formValues.motivo}`
                    });
                }
            }

            Swal.fire({ icon: 'success', title: 'Carreta Inativada!', text: `GO/RMT ${u.numero_go} inativada. Você pode reativá-la a qualquer momento na lista ou na aba Inativos.`, background: '#0f172a', color: '#f8fafc' });
            await window.initFrotaEngateDesengate();
        } catch (err) {
            Swal.fire({ icon: 'error', title: 'Erro', text: tratarErroBanco(err), background: '#0f172a', color: '#f8fafc' });
        } finally {
            operacaoEmAndamento = false;
        }
    };

    window.reativarCarretaSeparada = async function (carretaId) {
        if (operacaoEmAndamento) return;
        const u = listaCarretasUnificadasInativas.find(x => String(x.id) === String(carretaId));
        if (!u) return;

        const placas = [u.placa_1, u.placa_2, u.placa_3].map(normalizarPlaca).filter(Boolean);

        const { isConfirmed } = await Swal.fire({
            title: `Reativar Carreta GO ${u.numero_go}?`,
            text: `Todas as placas (${placas.join(', ')}) voltarão a ficar ATIVAS e disponíveis para engate.`,
            icon: 'question',
            background: '#0f172a',
            color: '#f8fafc',
            showCancelButton: true,
            confirmButtonText: 'Sim, Reativar Carreta',
            cancelButtonText: 'Cancelar',
            confirmButtonColor: '#059669'
        });
        if (!isConfirmed) return;

        const sb = getSupabaseClient();
        operacaoEmAndamento = true;
        try {
            const agora = new Date().toISOString();
            const { error: errU } = await sb.from('frota_carretas_unificadas').update({
                ativo: true,
                status_operacional: 'ATIVO',
                atualizado_em: agora
            }).eq('id', u.id);
            if (errU) throw errU;

            if (placas.length > 0) {
                let qDocs = sb.from('frotas_documentos').update({
                    ativo: true,
                    status_operacional: 'ATIVO',
                    atualizado_em: agora
                }).in('placa', placas);
                if (u.filial_id) qDocs = qDocs.eq('filial_id', u.filial_id);
                const { error: errD } = await qDocs;
                if (errD) throw errD;

                for (const p of placas) {
                    await registrarHistoricoDocumento(p, u.filial_id, 'REATIVACAO', {
                        motivo: `Carreta GO/RMT ${u.numero_go} reativada via Engate e Desengate`
                    });
                }
            }

            Swal.fire({ icon: 'success', title: 'Carreta Reativada!', timer: 1500, showConfirmButton: false, background: '#0f172a', color: '#f8fafc' });
            await window.initFrotaEngateDesengate();
        } catch (err) {
            Swal.fire({ icon: 'error', title: 'Erro', text: tratarErroBanco(err), background: '#0f172a', color: '#f8fafc' });
        } finally {
            operacaoEmAndamento = false;
        }
    };

    // ==================== 6. RENDERIZAÇÃO EM LISTA (TABELA) ====================
    function renderizarCelulaCompartimentoTabela(item, numeroSlot, placa) {
        if (placa) {
            return `
                <div class="inline-flex items-center gap-1.5 group">
                    <button onclick="window.rastrearPlacaCompartimento('${placa}')" class="font-bold text-white hover:text-sky-400 transition" title="Ver histórico da placa ${placa}">
                        ${placa}
                    </button>
                    <button onclick="window.desengatarCompartimento('${item.id}', ${numeroSlot})" class="text-slate-500 hover:text-red-400 text-[11px] opacity-60 group-hover:opacity-100 transition" title="Desengatar ${numeroSlot}º compartimento (Bitrem)">
                        <i class="fas fa-unlink"></i>
                    </button>
                </div>`;
        }

        const placaOriginal = obterPlacaOriginalCompartimento(item, numeroSlot);
        if (placaOriginal) {
            return `
                <button onclick="window.reengatarCompartimentoOriginal('${item.id}', ${numeroSlot}, '${placaOriginal}')" class="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/15 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-300 text-[11px] font-bold transition" title="Voltar ${placaOriginal} ao conjunto">
                    <i class="fas fa-undo-alt"></i> ${placaOriginal}
                </button>`;
        }

        return `<span class="text-slate-600">-</span>`;
    }

    function renderizarConjuntosEngatados() {
        const tbody = document.getElementById('listaConjuntosEngatados');
        const contador = document.getElementById('contadorConjuntosEngatados');
        if (!tbody) return;

        const termo = normalizarTexto(document.getElementById('filtroBuscaEngate')?.value);
        const filtrados = listaEngatesAtivos.filter(item => {
            if (!termo) return true;
            const infoCav = obterInfoCavalo(item.cavalo_placa);
            const frotaCav = infoCav?.apelido ? normalizarTexto(infoCav.apelido) : '';
            const descCav = infoCav?.marca_modelo ? normalizarTexto(infoCav.marca_modelo) : '';
            return (
                normalizarTexto(item.cavalo_placa).includes(termo) ||
                frotaCav.includes(termo) ||
                descCav.includes(termo) ||
                normalizarTexto(item.numero_go).includes(termo) ||
                normalizarTexto(item.compartimento_1).includes(termo) ||
                normalizarTexto(item.compartimento_2).includes(termo) ||
                normalizarTexto(item.compartimento_3).includes(termo)
            );
        });

        filtrados.sort((a, b) => {
            const refA = obterFrotaCavalo(a.cavalo_placa) || a.cavalo_placa || '';
            const refB = obterFrotaCavalo(b.cavalo_placa) || b.cavalo_placa || '';
            return refA.localeCompare(refB, undefined, { numeric: true, sensitivity: 'base' });
        });

        if (contador) contador.textContent = `${filtrados.length} registro(s)`;

        if (filtrados.length === 0) {
            tbody.innerHTML = `
                <tr>
                    <td colspan="11" class="py-10 text-center text-slate-400">
                        <i class="fas fa-truck-moving text-3xl mb-2 text-slate-600 block"></i>
                        Nenhum conjunto engatado encontrado.
                    </td>
                </tr>`;
            return;
        }

        tbody.innerHTML = filtrados.map(item => {
            const infoCav = obterInfoCavalo(item.cavalo_placa);
            const statusCav = infoCav?.status_operacional || 'ATIVO';
            const unifObj = obterCarretaUnificadaDoEngate(item);
            const statusCar = unifObj?.status_operacional || 'ATIVO';
            const frotaCav = infoCav?.apelido ? normalizarTexto(infoCav.apelido) : '-';
            const descCav = infoCav?.marca_modelo || '-';
            const corCav = infoCav?.cor || '-';
            const modalidade = detectarModalidadeConjunto(item);

            const isReserva = statusCav === 'RESERVA' || statusCar === 'RESERVA';
            const statusBadge = isReserva
                ? renderizarBadgeStatusOperacional('RESERVA')
                : renderizarBadgeStatusOperacional('ATIVO');

            const badgeModalidade = modalidade === 'BITREM'
                ? `<span class="px-2 py-0.5 rounded bg-purple-500/20 border border-purple-500/40 text-purple-300 text-[10px] font-extrabold">BITREM</span>`
                : `<span class="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-[10px] font-extrabold">TRITREM</span>`;

            return `
                <tr class="hover:bg-slate-800/60 transition ${isReserva ? 'bg-amber-500/5' : ''}">
                    <td class="py-3 px-3 whitespace-nowrap">${statusBadge}</td>
                    <td class="py-3 px-3 whitespace-nowrap">${badgeModalidade}</td>
                    <td class="py-3 px-3 font-extrabold text-white whitespace-nowrap">${frotaCav}</td>
                    <td class="py-3 px-3 font-extrabold text-sky-400 tracking-wide whitespace-nowrap">${item.cavalo_placa}</td>
                    <td class="py-3 px-3 text-xs text-slate-300 max-w-[200px] truncate" title="${descCav}">${descCav}</td>
                    <td class="py-3 px-3 text-xs text-slate-300 whitespace-nowrap">${corCav}</td>
                    <td class="py-3 px-3 font-extrabold text-amber-300 whitespace-nowrap">${item.numero_go || '-'}</td>
                    <td class="py-3 px-3 whitespace-nowrap">${renderizarCelulaCompartimentoTabela(item, 1, item.compartimento_1)}</td>
                    <td class="py-3 px-3 whitespace-nowrap">${renderizarCelulaCompartimentoTabela(item, 2, item.compartimento_2)}</td>
                    <td class="py-3 px-3 whitespace-nowrap">${renderizarCelulaCompartimentoTabela(item, 3, item.compartimento_3)}</td>
                    <td class="py-3 px-3 text-right whitespace-nowrap space-x-1">
                        <button onclick="window.abrirModalEditarEngate('${item.id}')" class="px-2.5 py-1.5 rounded bg-purple-600/80 hover:bg-purple-500 text-white text-xs transition" title="Trocar Carreta / Editar Engate">
                            <i class="fas fa-exchange-alt"></i>
                        </button>
                        <button onclick="window.abrirMenuStatusConjunto('${item.id}')" class="px-2.5 py-1.5 rounded bg-amber-500/20 hover:bg-amber-500/35 border border-amber-500/40 text-amber-300 text-xs transition" title="Status (Reserva / Inativar Cavalo ou Carreta)">
                            <i class="fas fa-sliders-h"></i>
                        </button>
                        <button onclick="window.desengatarConjuntoTotal('${item.id}')" class="px-2.5 py-1.5 rounded bg-red-600/80 hover:bg-red-500 text-white text-xs transition" title="Desengatar Tudo">
                            <i class="fas fa-unlink"></i>
                        </button>
                    </td>
                </tr>
            `;
        }).join('');
    }

    function renderizarCarretasReservasPrincipal() {
        const tbodyUnif = document.getElementById('listaCarretasReservasUnificadas');
        const contUnif = document.getElementById('contadorCarretasReservasUnif');
        if (!tbodyUnif) return;

        const termo = normalizarTexto(document.getElementById('filtroBuscaEngate')?.value);
        const { carretasUsadas, unificadasUsadas } = obterPlacasEmUso();

        const unificadasLivres = listaCarretasUnificadas.filter(u => {
            if (unificadasUsadas.has(String(u.id))) return false;
            const placasU = [u.placa_1, u.placa_2, u.placa_3].map(normalizarPlaca).filter(Boolean);
            if (placasU.some(p => carretasUsadas.has(p))) return false;
            if (!termo) return true;
            return (
                normalizarTexto(u.numero_go).includes(termo) ||
                normalizarTexto(u.placa_1).includes(termo) ||
                normalizarTexto(u.placa_2).includes(termo) ||
                normalizarTexto(u.placa_3).includes(termo)
            );
        });

        unificadasLivres.sort((a, b) => (a.numero_go || '').localeCompare(b.numero_go || '', undefined, { numeric: true, sensitivity: 'base' }));

        if (contUnif) contUnif.textContent = `${unificadasLivres.length} disponível(is)`;

        if (unificadasLivres.length === 0) {
            tbodyUnif.innerHTML = `
                <tr>
                    <td colspan="7" class="py-6 text-center text-slate-400 text-sm">
                        Nenhuma carreta unificada (GO/RMT) disponível no momento.
                    </td>
                </tr>`;
            return;
        }

        tbodyUnif.innerHTML = unificadasLivres.map(u => {
            const qtdPlacas = [u.placa_1, u.placa_2, u.placa_3].filter(Boolean).length;
            const tipoBadge = qtdPlacas === 2
                ? `<span class="px-2 py-0.5 rounded bg-purple-500/20 text-purple-300 border border-purple-500/30 text-[10px] font-bold">BITREM</span>`
                : `<span class="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 text-[10px] font-bold">TRITREM</span>`;
            const isRes = u.status_operacional === 'RESERVA';

            return `
                <tr class="hover:bg-slate-800/60 transition ${isRes ? 'bg-amber-500/5' : ''}">
                    <td class="py-3 px-3 whitespace-nowrap">${renderizarBadgeStatusOperacional(u.status_operacional)}</td>
                    <td class="py-3 px-3 whitespace-nowrap">${tipoBadge}</td>
                    <td class="py-3 px-3 font-extrabold text-amber-300 whitespace-nowrap">${u.numero_go}</td>
                    <td class="py-3 px-3 font-bold text-white whitespace-nowrap">${u.placa_1 || '-'}</td>
                    <td class="py-3 px-3 font-bold text-white whitespace-nowrap">${u.placa_2 || '-'}</td>
                    <td class="py-3 px-3 font-bold text-white whitespace-nowrap">${u.placa_3 || '-'}</td>
                    <td class="py-3 px-3 text-right whitespace-nowrap space-x-1">
                        <button onclick="window.abrirModalNovoEngateComCarreta('${u.id}')" class="px-2.5 py-1.5 rounded bg-emerald-600/90 hover:bg-emerald-500 text-white text-xs font-bold transition" title="Engatar em Cavalo">
                            <i class="fas fa-link mr-1"></i>Engatar
                        </button>
                        <button onclick="window.alternarReservaCarreta('${u.id}')" class="px-2.5 py-1.5 rounded bg-amber-500/20 hover:bg-amber-500/35 border border-amber-500/40 text-amber-300 text-xs transition" title="${isRes ? 'Tornar Ativa' : 'Marcar como Reserva'}">
                            <i class="fas fa-pause-circle"></i>
                        </button>
                        <button onclick="window.inativarCarretaSeparada('${u.id}')" class="px-2.5 py-1.5 rounded bg-red-500/15 hover:bg-red-500/30 border border-red-500/40 text-red-300 text-xs transition" title="Inativar Carreta">
                            <i class="fas fa-ban"></i>
                        </button>
                    </td>
                </tr>
            `;
        }).join('');
    }

    function renderizarDisponiveisAet() {
        const tbodyCav = document.getElementById('tabelaCavalosDisponiveis');
        const tbodyCar = document.getElementById('tabelaCarretasDisponiveis');
        const contCav = document.getElementById('contadorCavalosDisp');
        const contCar = document.getElementById('contadorCarretasDisp');
        if (!tbodyCav || !tbodyCar) return;

        const termo = normalizarTexto(document.getElementById('filtroBuscaEngate')?.value);
        const { cavalosUsados, unificadasUsadas } = obterPlacasEmUso();

        const cavalosLivres = cavalosCadastrados.filter(c => {
            if (cavalosUsados.has(c.placa)) return false;
            if (!termo) return true;
            return (
                normalizarTexto(c.placa).includes(termo) ||
                normalizarTexto(c.apelido).includes(termo) ||
                normalizarTexto(c.marca_modelo).includes(termo)
            );
        });

        if (contCav) contCav.textContent = `${cavalosLivres.length} disponível(is)`;

        if (cavalosLivres.length === 0) {
            tbodyCav.innerHTML = `<tr><td colspan="7" class="py-6 text-center text-slate-400">Nenhum cavalo mecânico disponível no momento.</td></tr>`;
        } else {
            tbodyCav.innerHTML = cavalosLivres.map(c => {
                const aetFed = verificarAetCavalo(c.placa, 'FEDERAL');
                const aetEst = verificarAetCavalo(c.placa, 'ESTADUAL');
                const isRes = c.status_operacional === 'RESERVA';
                return `
                    <tr class="hover:bg-slate-800/60 transition">
                        <td class="py-3 px-4 font-extrabold text-sky-300 tracking-wide">${c.placa}</td>
                        <td class="py-3 px-4 font-semibold text-white">${c.apelido || '-'}</td>
                        <td class="py-3 px-4 text-xs text-slate-300">${c.marca_modelo || '-'}</td>
                        <td class="py-3 px-4 text-center">${renderizarBadgeStatusOperacional(c.status_operacional)}</td>
                        <td class="py-3 px-4 text-center">${renderizarSeloAet(aetFed)}</td>
                        <td class="py-3 px-4 text-center">${renderizarSeloAet(aetEst)}</td>
                        <td class="py-3 px-4 text-right whitespace-nowrap space-x-1.5">
                            <button onclick="window.alternarReservaCavalo('${c.placa}')" class="px-2.5 py-1 rounded bg-amber-500/20 hover:bg-amber-500/35 border border-amber-500/40 text-amber-300 text-xs font-bold transition" title="${isRes ? 'Voltar para Ativo' : 'Colocar em Reserva'}">
                                <i class="fas fa-pause-circle mr-1"></i>${isRes ? 'Ativar' : 'Reserva'}
                            </button>
                            <button onclick="window.inativarCavaloSeparado('${c.placa}')" class="px-2.5 py-1 rounded bg-red-500/15 hover:bg-red-500/30 border border-red-500/40 text-red-300 text-xs font-bold transition" title="Inativar Cavalo">
                                <i class="fas fa-ban mr-1"></i>Inativar
                            </button>
                        </td>
                    </tr>`;
            }).join('');
        }

        const carretasLivres = listaCarretasUnificadas.filter(u => {
            if (unificadasUsadas.has(String(u.id))) return false;
            if (!termo) return true;
            return (
                normalizarTexto(u.numero_go).includes(termo) ||
                normalizarTexto(u.placa_1).includes(termo) ||
                normalizarTexto(u.placa_2).includes(termo) ||
                normalizarTexto(u.placa_3).includes(termo)
            );
        });

        if (contCar) contCar.textContent = `${carretasLivres.length} disponível(is)`;

        if (carretasLivres.length === 0) {
            tbodyCar.innerHTML = `<tr><td colspan="8" class="py-6 text-center text-slate-400">Nenhuma carreta unificada disponível no momento.</td></tr>`;
        } else {
            tbodyCar.innerHTML = carretasLivres.map(u => {
                const aetFed = verificarAetCarreta(u, 'FEDERAL');
                const aetEst = verificarAetCarreta(u, 'ESTADUAL');
                const isRes = u.status_operacional === 'RESERVA';
                return `
                    <tr class="hover:bg-slate-800/60 transition">
                        <td class="py-3 px-4 font-extrabold text-amber-300">${u.numero_go}</td>
                        <td class="py-3 px-4 font-bold text-white">${u.placa_1 || '-'}</td>
                        <td class="py-3 px-4 font-bold text-white">${u.placa_2 || '-'}</td>
                        <td class="py-3 px-4 font-bold text-white">${u.placa_3 || '-'}</td>
                        <td class="py-3 px-4 text-center">${renderizarBadgeStatusOperacional(u.status_operacional)}</td>
                        <td class="py-3 px-4 text-center">${renderizarSeloAet(aetFed)}</td>
                        <td class="py-3 px-4 text-center">${renderizarSeloAet(aetEst)}</td>
                        <td class="py-3 px-4 text-right whitespace-nowrap space-x-1.5">
                            <button onclick="window.alternarReservaCarreta('${u.id}')" class="px-2.5 py-1 rounded bg-amber-500/20 hover:bg-amber-500/35 border border-amber-500/40 text-amber-300 text-xs font-bold transition" title="${isRes ? 'Voltar para Ativa' : 'Colocar em Reserva'}">
                                <i class="fas fa-pause-circle mr-1"></i>${isRes ? 'Ativar' : 'Reserva'}
                            </button>
                            <button onclick="window.inativarCarretaSeparada('${u.id}')" class="px-2.5 py-1 rounded bg-red-500/15 hover:bg-red-500/30 border border-red-500/40 text-red-300 text-xs font-bold transition" title="Inativar Carreta Completa">
                                <i class="fas fa-ban mr-1"></i>Inativar
                            </button>
                        </td>
                    </tr>`;
            }).join('');
        }
    }

    function renderizarAbaInativos() {
        const tbodyCav = document.getElementById('tabelaCavalosInativos');
        const tbodyCar = document.getElementById('tabelaCarretasInativas');
        const contCav = document.getElementById('contadorCavalosInativos');
        const contCar = document.getElementById('contadorCarretasInativas');
        if (!tbodyCav || !tbodyCar) return;

        const termo = normalizarTexto(document.getElementById('filtroBuscaEngate')?.value);

        const cavs = cavalosInativos.filter(c => {
            if (!termo) return true;
            return (
                normalizarTexto(c.placa).includes(termo) ||
                normalizarTexto(c.apelido).includes(termo) ||
                normalizarTexto(c.motivo_inativacao).includes(termo)
            );
        });

        if (contCav) contCav.textContent = `${cavs.length} inativo(s)`;

        if (cavs.length === 0) {
            tbodyCav.innerHTML = `<tr><td colspan="6" class="py-6 text-center text-slate-400">Nenhum cavalo mecânico inativo.</td></tr>`;
        } else {
            tbodyCav.innerHTML = cavs.map(c => `
                <tr class="hover:bg-slate-800/60 transition">
                    <td class="py-3 px-4 font-extrabold text-red-300 tracking-wide">${c.placa}</td>
                    <td class="py-3 px-4 font-semibold text-white">${c.apelido || '-'}</td>
                    <td class="py-3 px-4 text-xs text-slate-300">${c.marca_modelo || '-'}</td>
                    <td class="py-3 px-4 text-xs text-slate-300">${formatarDataBR(c.ultimo_dia_trabalho)}</td>
                    <td class="py-3 px-4 text-xs text-slate-300">${c.motivo_inativacao || '-'}</td>
                    <td class="py-3 px-4 text-right">
                        <button onclick="window.reativarCavaloSeparado('${c.placa}')" class="px-3 py-1.5 rounded-lg bg-emerald-600/90 hover:bg-emerald-500 text-white text-xs font-bold transition">
                            <i class="fas fa-undo mr-1"></i> Reativar
                        </button>
                    </td>
                </tr>
            `).join('');
        }

        const cars = listaCarretasUnificadasInativas.filter(u => {
            if (!termo) return true;
            return (
                normalizarTexto(u.numero_go).includes(termo) ||
                normalizarTexto(u.placa_1).includes(termo) ||
                normalizarTexto(u.placa_2).includes(termo) ||
                normalizarTexto(u.placa_3).includes(termo) ||
                normalizarTexto(u.motivo_inativacao).includes(termo)
            );
        });

        if (contCar) contCar.textContent = `${cars.length} inativa(s)`;

        if (cars.length === 0) {
            tbodyCar.innerHTML = `<tr><td colspan="5" class="py-6 text-center text-slate-400">Nenhuma carreta unificada inativa.</td></tr>`;
        } else {
            tbodyCar.innerHTML = cars.map(u => {
                const placas = [u.placa_1, u.placa_2, u.placa_3].filter(Boolean).join(' • ');
                return `
                    <tr class="hover:bg-slate-800/60 transition">
                        <td class="py-3 px-4 font-extrabold text-red-300">${u.numero_go}</td>
                        <td class="py-3 px-4 font-bold text-white text-xs">${placas || '-'}</td>
                        <td class="py-3 px-4 text-xs text-slate-300">${formatarDataBR(u.ultimo_dia_trabalho)}</td>
                        <td class="py-3 px-4 text-xs text-slate-300">${u.motivo_inativacao || '-'}</td>
                        <td class="py-3 px-4 text-right">
                            <button onclick="window.reativarCarretaSeparada('${u.id}')" class="px-3 py-1.5 rounded-lg bg-emerald-600/90 hover:bg-emerald-500 text-white text-xs font-bold transition">
                                <i class="fas fa-undo mr-1"></i> Reativar Carreta
                            </button>
                        </td>
                    </tr>`;
            }).join('');
        }
    }

    function renderizarSlotSugestaoArrastavel(cardIdx, slotNum, placa) {
        return `
            <div draggable="true"
                 ondragstart="window.iniciarArrastoPlacaSugestao(event, ${cardIdx}, ${slotNum})"
                 ondragover="window.permitirSoltarPlacaSugestao(event, ${cardIdx})"
                 ondragleave="window.sairAreaSoltarPlacaSugestao(event)"
                 ondrop="window.soltarPlacaSugestao(event, ${cardIdx}, ${slotNum})"
                 ondragend="window.finalizarArrastoPlacaSugestao(event)"
                 title="Arraste para trocar de compartimento"
                 class="bg-slate-900 hover:bg-slate-800 rounded-lg p-2.5 border border-slate-700 hover:border-purple-400/70 cursor-grab active:cursor-grabbing transition select-none">
                <div class="flex items-center justify-between text-[10px] text-slate-400 uppercase font-bold">
                    <span>Comp. ${slotNum}</span>
                    <i class="fas fa-grip-vertical text-slate-500"></i>
                </div>
                <div class="text-xs font-extrabold text-white mt-1 tracking-wide">${placa || '-'}</div>
            </div>
        `;
    }

    function renderizarSugestoesCarretas() {
        const container = document.getElementById('listaSugestoesCarretas');
        const btnTodas = document.getElementById('btnSalvarTodasSugestoes');
        if (!container) return;

        if (sugestoesCarretas.length === 0) {
            if (btnTodas) btnTodas.classList.add('hidden');
            container.innerHTML = `
                <div class="col-span-full text-center py-6 text-slate-400 text-sm">
                    <i class="fas fa-check-circle text-emerald-400 text-2xl mb-2"></i>
                    <p>Nenhum grupo pendente de unificação encontrado em <strong>Cadastros e Documentos</strong>.</p>
                </div>`;
            return;
        }

        if (btnTodas) btnTodas.classList.remove('hidden');

        container.innerHTML = sugestoesCarretas.map((s, idx) => `
            <div class="bg-slate-800/80 border border-purple-500/40 rounded-xl p-4 flex flex-col justify-between gap-3">
                <div class="flex items-center justify-between gap-2">
                    <span class="px-2.5 py-1 rounded-md bg-purple-500/20 text-purple-300 font-extrabold text-xs border border-purple-500/30">
                        GO / RMT: ${s.numero_go}
                    </span>
                    <span class="text-xs font-semibold ${s.total_encontrado === 3 ? 'text-emerald-400' : 'text-amber-400'}">
                        ${s.total_encontrado} placa(s)
                    </span>
                </div>

                <div class="text-[11px] text-slate-400 flex items-center gap-1.5">
                    <i class="fas fa-hand-pointer text-purple-400"></i>
                    Arraste as placas abaixo para ajustar a ordem dos compartimentos:
                </div>

                <div class="grid grid-cols-3 gap-2 text-center">
                    ${renderizarSlotSugestaoArrastavel(idx, 1, s.placa_1)}
                    ${renderizarSlotSugestaoArrastavel(idx, 2, s.placa_2)}
                    ${renderizarSlotSugestaoArrastavel(idx, 3, s.placa_3)}
                </div>

                <button onclick="window.salvarCarretaSugerida(${idx})" class="w-full py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition flex items-center justify-center gap-2">
                    <i class="fas fa-save"></i> ${s.ja_existe_parcial ? 'Atualizar / Unificar GO' : 'Salvar Carreta Unificada'}
                </button>
            </div>
        `).join('');
    }

    function renderizarTabelaCarretasUnificadas() {
        const tbody = document.getElementById('tabelaCarretasUnificadas');
        if (!tbody) return;

        const termo = normalizarTexto(document.getElementById('filtroBuscaEngate')?.value);
        const { unificadasUsadas } = obterPlacasEmUso();

        const todas = [...listaCarretasUnificadas, ...listaCarretasUnificadasInativas];

        const filtradas = todas.filter(c => {
            if (!termo) return true;
            return (
                normalizarTexto(c.numero_go).includes(termo) ||
                normalizarTexto(c.placa_1).includes(termo) ||
                normalizarTexto(c.placa_2).includes(termo) ||
                normalizarTexto(c.placa_3).includes(termo)
            );
        });

        if (filtradas.length === 0) {
            tbody.innerHTML = `<tr><td colspan="6" class="py-8 text-center text-slate-400">Nenhuma carreta unificada salva no banco ainda.</td></tr>`;
            return;
        }

        const linkPlaca = (placa) => placa
            ? `<button onclick="window.rastrearPlacaCompartimento('${placa}')" class="hover:text-sky-400 underline decoration-dotted underline-offset-4 font-bold text-white" title="Ver histórico desta placa">${placa}</button>`
            : '-';

        tbody.innerHTML = filtradas.map(c => {
            const isInativa = c.status_operacional === 'INATIVO';
            const emUso = !isInativa && unificadasUsadas.has(String(c.id));

            let badgeSituacao = '';
            if (isInativa) {
                badgeSituacao = renderizarBadgeStatusOperacional('INATIVO');
            } else {
                const badgeEngate = emUso
                    ? `<span class="px-2.5 py-1 rounded-full text-xs font-bold bg-sky-500/20 text-sky-300 border border-sky-500/30">ENGATADA</span>`
                    : `<span class="px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">DISPONÍVEL</span>`;
                badgeSituacao = `${badgeEngate} ${c.status_operacional === 'RESERVA' ? renderizarBadgeStatusOperacional('RESERVA') : ''}`;
            }

            const botoesAcao = isInativa
                ? `
                    <button onclick="window.reativarCarretaSeparada('${c.id}')" class="px-3 py-1.5 rounded-lg bg-emerald-600/90 hover:bg-emerald-500 text-white text-xs font-bold transition" title="Reativar Carreta Completa">
                        <i class="fas fa-undo mr-1"></i> Ativar Novamente
                    </button>
                  `
                : `
                    <button onclick="window.alternarReservaCarreta('${c.id}')" class="px-2.5 py-1 rounded bg-amber-500/15 hover:bg-amber-500/30 border border-amber-500/30 text-amber-300 text-xs" title="Alternar Ativo / Reserva">
                        <i class="fas fa-pause-circle"></i>
                    </button>
                    <button onclick="window.abrirModalEditarCarretaUnificada('${c.id}')" class="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 border border-slate-600 text-amber-300 text-xs" title="Editar ordem/placas">
                        <i class="fas fa-edit"></i>
                    </button>
                    <button onclick="window.inativarCarretaSeparada('${c.id}')" class="px-2.5 py-1 rounded bg-red-500/15 hover:bg-red-500/30 border border-red-500/40 text-red-300 text-xs" title="Inativar Carreta Completa">
                        <i class="fas fa-ban"></i>
                    </button>
                  `;

            return `
                <tr class="hover:bg-slate-800/60 transition ${isInativa ? 'bg-red-950/20 opacity-85' : ''}">
                    <td class="py-3 px-4 font-extrabold ${isInativa ? 'text-red-300' : 'text-amber-300'}">${c.numero_go}</td>
                    <td class="py-3 px-4">${linkPlaca(c.placa_1)}</td>
                    <td class="py-3 px-4">${linkPlaca(c.placa_2)}</td>
                    <td class="py-3 px-4">${linkPlaca(c.placa_3)}</td>
                    <td class="py-3 px-4 space-x-1">${badgeSituacao}</td>
                    <td class="py-3 px-4 text-right space-x-1.5 whitespace-nowrap">
                        ${botoesAcao}
                    </td>
                </tr>
            `;
        }).join('');
    }

    function renderizarTabelaHistoricoCompartimentos() {
        const tbody = document.getElementById('tabelaHistoricoCompartimentos');
        const contador = document.getElementById('contadorResultadosCompLog');
        if (!tbody) return;

        if (contador) contador.textContent = `${listaLogCompartimentos.length} registro(s)`;

        if (listaLogCompartimentos.length === 0) {
            tbody.innerHTML = `<tr><td colspan="8" class="py-8 text-center text-slate-400">Nenhuma movimentação encontrada para os filtros informados.</td></tr>`;
            return;
        }

        tbody.innerHTML = listaLogCompartimentos.map(log => {
            const badge = log.acao === 'ENGATE'
                ? `<span class="px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30"><i class="fas fa-link mr-1"></i>ENGATE</span>`
                : `<span class="px-2.5 py-1 rounded-full text-xs font-bold bg-red-500/20 text-red-300 border border-red-500/30"><i class="fas fa-unlink mr-1"></i>DESENGATE</span>`;

            return `
                <tr class="hover:bg-slate-800/60 transition">
                    <td class="py-3 px-4 whitespace-nowrap text-xs text-slate-300">${formatarDataHora(log.data_movimentacao)}</td>
                    <td class="py-3 px-4 whitespace-nowrap">${badge}</td>
                    <td class="py-3 px-4 font-extrabold text-white tracking-wide">${log.placa_compartimento}</td>
                    <td class="py-3 px-4 text-xs font-bold text-amber-300">${log.posicao_compartimento}º Comp.</td>
                    <td class="py-3 px-4 font-bold text-sky-300">${log.cavalo_placa}</td>
                    <td class="py-3 px-4 font-semibold text-amber-200">${log.numero_go || '-'}</td>
                    <td class="py-3 px-4 text-xs text-slate-300">${log.motivo || '-'}</td>
                    <td class="py-3 px-4 text-xs font-semibold text-slate-200"><i class="far fa-user mr-1 text-slate-400"></i>${log.usuario_responsavel || '-'}</td>
                </tr>
            `;
        }).join('');
    }

    function renderizarHistoricoEngates() {
        const tbody = document.getElementById('tabelaHistoricoEngates');
        if (!tbody) return;

        const termo = normalizarTexto(document.getElementById('filtroBuscaEngate')?.value);
        const filtrados = listaHistoricoEngates.filter(h => {
            if (!termo) return true;
            return (
                normalizarTexto(h.cavalo_placa).includes(termo) ||
                normalizarTexto(h.numero_go).includes(termo) ||
                normalizarTexto(h.compartimento_1).includes(termo) ||
                normalizarTexto(h.compartimento_2).includes(termo) ||
                normalizarTexto(h.compartimento_3).includes(termo) ||
                normalizarTexto(h.usuario_responsavel).includes(termo)
            );
        });

        if (filtrados.length === 0) {
            tbody.innerHTML = `<tr><td colspan="9" class="py-8 text-center text-slate-400">Nenhuma movimentação registrada.</td></tr>`;
            return;
        }

        const badgeAcao = (acao) => {
            if (acao === 'ENGATE_COMPLETO' || acao === 'ENGATE_PARCIAL') {
                return `<span class="px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">${acao.replace('_', ' ')}</span>`;
            }
            if (acao === 'DESENGATE_PARCIAL') {
                return `<span class="px-2.5 py-1 rounded-full text-xs font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30">DESENGATE PARCIAL</span>`;
            }
            return `<span class="px-2.5 py-1 rounded-full text-xs font-bold bg-red-500/20 text-red-300 border border-red-500/30">DESENGATE TOTAL</span>`;
        };

        tbody.innerHTML = filtrados.map(h => `
            <tr class="hover:bg-slate-800/60 transition">
                <td class="py-3 px-4 whitespace-nowrap text-xs text-slate-300">${formatarDataHora(h.data_movimentacao)}</td>
                <td class="py-3 px-4 whitespace-nowrap">${badgeAcao(h.acao)}</td>
                <td class="py-3 px-4 font-bold text-sky-300">${h.cavalo_placa || '-'}</td>
                <td class="py-3 px-4 font-bold text-amber-300">${h.numero_go || '-'}</td>
                <td class="py-3 px-4 font-semibold text-white">${h.compartimento_1 || '-'}</td>
                <td class="py-3 px-4 font-semibold text-white">${h.compartimento_2 || '-'}</td>
                <td class="py-3 px-4 font-semibold text-white">${h.compartimento_3 || '-'}</td>
                <td class="py-3 px-4 text-xs text-slate-300">${h.detalhe || '-'}</td>
                <td class="py-3 px-4 text-xs text-slate-300">${h.usuario_responsavel || '-'}</td>
            </tr>
        `).join('');
    }

    // ==================== 7. PREENCHIMENTO DE SELECTS DOS MODAIS ====================
    function atualizarPreviewCompartimentosModal(p1, p2, p3) {
        const el1 = document.getElementById('previewEngateComp1');
        const el2 = document.getElementById('previewEngateComp2');
        const el3 = document.getElementById('previewEngateComp3');
        if (el1) el1.textContent = p1 || '—';
        if (el2) el2.textContent = p2 || '—';
        if (el3) el3.textContent = p3 || '—';
    }

    function popularSelectsEngate(ignorarEngateId = null, cavaloAtual = '', carretaUnifAtualId = '') {
        const { cavalosUsados, unificadasUsadas } = obterPlacasEmUso(ignorarEngateId);

        const selCav = document.getElementById('selectCavaloEngate');
        if (selCav) {
            const livres = cavalosCadastrados
                .filter(c => !cavalosUsados.has(c.placa) || c.placa === cavaloAtual)
                .sort((a, b) => {
                    const refA = (a.apelido || a.placa || '').toString();
                    const refB = (b.apelido || b.placa || '').toString();
                    return refA.localeCompare(refB, undefined, { numeric: true, sensitivity: 'base' });
                });

            selCav.innerHTML = '<option value="">Selecione o Cavalo Mecânico...</option>' +
                livres.map(c => `<option value="${c.placa}">${c.apelido ? c.apelido + ' - ' : ''}${c.placa}${c.status_operacional === 'RESERVA' ? ' [RESERVA]' : ''}</option>`).join('');
        }

        const selUnif = document.getElementById('selectCarretaUnificadaEngate');
        if (selUnif) {
            const livresUnif = listaCarretasUnificadas
                .filter(u => !unificadasUsadas.has(String(u.id)) || String(u.id) === String(carretaUnifAtualId))
                .sort((a, b) => (a.numero_go || '').localeCompare(b.numero_go || '', undefined, { numeric: true, sensitivity: 'base' }));

            selUnif.innerHTML = '<option value="">Selecione o GO / RMT...</option>' +
                livresUnif.map(u => `<option value="${u.id}">GO / RMT: ${u.numero_go}${u.status_operacional === 'RESERVA' ? ' [RESERVA]' : ''}</option>`).join('');
        }
    }

    function popularSelectsUnificar() {
        const opcoesSR = '<option value="">Selecione o Semirreboque...</option>' +
            semirreboquesCadastrados
                .map(sr => `<option value="${sr.placa}">${sr.placa}${sr.numero_go ? ' (GO/RMT: ' + sr.numero_go + ')' : ''}</option>`)
                .join('');

        ['selectUnifPlaca1', 'selectUnifPlaca2', 'selectUnifPlaca3'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.innerHTML = opcoesSR;
        });
    }

    // ==================== 8. ARRASTAR E SOLTAR (DRAG & DROP) ====================
    window.iniciarArrastoPlacaSugestao = function (event, cardIdx, slotNum) {
        dragOrigemSugestao = { cardIdx, slotNum };
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('text/plain', `${cardIdx}:${slotNum}`);
        event.currentTarget.classList.add('opacity-50', 'scale-95');
    };

    window.permitirSoltarPlacaSugestao = function (event, cardIdx) {
        if (!dragOrigemSugestao || dragOrigemSugestao.cardIdx !== cardIdx) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = 'move';
        event.currentTarget.classList.add('border-emerald-400', 'bg-emerald-500/20', 'ring-2', 'ring-emerald-400/50');
    };

    window.sairAreaSoltarPlacaSugestao = function (event) {
        event.currentTarget.classList.remove('border-emerald-400', 'bg-emerald-500/20', 'ring-2', 'ring-emerald-400/50');
    };

    window.soltarPlacaSugestao = function (event, cardIdx, slotDestino) {
        event.preventDefault();
        event.currentTarget.classList.remove('border-emerald-400', 'bg-emerald-500/20', 'ring-2', 'ring-emerald-400/50');

        if (!dragOrigemSugestao || dragOrigemSugestao.cardIdx !== cardIdx) return;
        const slotOrigem = dragOrigemSugestao.slotNum;
        if (slotOrigem === slotDestino) return;

        const sug = sugestoesCarretas[cardIdx];
        if (!sug) return;

        const chaveOrigem = `placa_${slotOrigem}`;
        const chaveDestino = `placa_${slotDestino}`;
        const temp = sug[chaveOrigem];
        sug[chaveOrigem] = sug[chaveDestino];
        sug[chaveDestino] = temp;

        dragOrigemSugestao = null;
        renderizarSugestoesCarretas();
    };

    window.finalizarArrastoPlacaSugestao = function (event) {
        event.currentTarget.classList.remove('opacity-50', 'scale-95');
        dragOrigemSugestao = null;
    };

    window.renderizarSlotsDragModalUnificar = function () {
        const container = document.getElementById('containerDragModalUnificar');
        if (!container) return;

        const p1 = document.getElementById('selectUnifPlaca1')?.value || '';
        const p2 = document.getElementById('selectUnifPlaca2')?.value || '';
        const p3 = document.getElementById('selectUnifPlaca3')?.value || '';
        const placas = [p1, p2, p3];

        container.innerHTML = [1, 2, 3].map((slotNum, idx) => {
            const placa = placas[idx];
            return `
                <div draggable="true"
                     ondragstart="window.iniciarArrastoPlacaModalUnificar(event, ${slotNum})"
                     ondragover="window.permitirSoltarPlacaModalUnificar(event)"
                     ondragleave="window.sairAreaSoltarPlacaModalUnificar(event)"
                     ondrop="window.soltarPlacaModalUnificar(event, ${slotNum})"
                     ondragend="window.finalizarArrastoPlacaModalUnificar(event)"
                     title="Arraste para trocar de compartimento"
                     class="bg-slate-900 hover:bg-slate-800 rounded-lg p-3 border border-slate-700 hover:border-purple-400/70 cursor-grab active:cursor-grabbing transition select-none">
                    <div class="flex items-center justify-between text-[10px] text-slate-400 uppercase font-bold">
                        <span>${slotNum}º Comp.</span>
                        <i class="fas fa-grip-vertical text-slate-500"></i>
                    </div>
                    <div class="text-sm font-extrabold ${placa ? 'text-white' : 'text-slate-500'} mt-1 tracking-wide">${placa || '—'}</div>
                </div>
            `;
        }).join('');
    };

    window.iniciarArrastoPlacaModalUnificar = function (event, slotNum) {
        dragOrigemModalUnificar = slotNum;
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('text/plain', String(slotNum));
        event.currentTarget.classList.add('opacity-50', 'scale-95');
    };

    window.permitirSoltarPlacaModalUnificar = function (event) {
        if (!dragOrigemModalUnificar) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = 'move';
        event.currentTarget.classList.add('border-emerald-400', 'bg-emerald-500/20', 'ring-2', 'ring-emerald-400/50');
    };

    window.sairAreaSoltarPlacaModalUnificar = function (event) {
        event.currentTarget.classList.remove('border-emerald-400', 'bg-emerald-500/20', 'ring-2', 'ring-emerald-400/50');
    };

    window.soltarPlacaModalUnificar = function (event, slotDestino) {
        event.preventDefault();
        event.currentTarget.classList.remove('border-emerald-400', 'bg-emerald-500/20', 'ring-2', 'ring-emerald-400/50');

        if (!dragOrigemModalUnificar || dragOrigemModalUnificar === slotDestino) return;

        const selOrigem = document.getElementById(`selectUnifPlaca${dragOrigemModalUnificar}`);
        const selDestino = document.getElementById(`selectUnifPlaca${slotDestino}`);
        if (!selOrigem || !selDestino) return;

        const temp = selOrigem.value;
        selOrigem.value = selDestino.value;
        selDestino.value = temp;

        dragOrigemModalUnificar = null;
        window.renderizarSlotsDragModalUnificar();
    };

    window.finalizarArrastoPlacaModalUnificar = function (event) {
        event.currentTarget.classList.remove('opacity-50', 'scale-95');
        dragOrigemModalUnificar = null;
    };

    // ==================== 9. FUNÇÕES GLOBAIS ====================
    window.initFrotaEngateDesengate = async function () {
        await Promise.all([carregarFrotaDocumentos(), carregarAets()]);
        await carregarDadosModulo();
    };

    window.alternarAbaEngate = function (aba) {
        abaAtual = aba;
        const abas = {
            ativos: { div: 'abaEngatesAtivos', btn: 'tabBtnEngatesAtivos' },
            disponiveis: { div: 'abaDisponiveis', btn: 'tabBtnDisponiveis' },
            unificar: { div: 'abaUnificarCarretas', btn: 'tabBtnUnificarCarretas' },
            inativos: { div: 'abaInativos', btn: 'tabBtnInativos' },
            compartimento: { div: 'abaHistoricoCompartimento', btn: 'tabBtnHistoricoCompartimento' },
            historico: { div: 'abaEngatesHistorico', btn: 'tabBtnEngatesHistorico' }
        };

        Object.entries(abas).forEach(([chave, cfg]) => {
            const div = document.getElementById(cfg.div);
            const btn = document.getElementById(cfg.btn);
            if (chave === aba) {
                div?.classList.remove('hidden');
                btn?.classList.replace('bg-slate-800', 'bg-emerald-600');
                btn?.classList.replace('text-slate-300', 'text-white');
            } else {
                div?.classList.add('hidden');
                btn?.classList.replace('bg-emerald-600', 'bg-slate-800');
                btn?.classList.replace('text-white', 'text-slate-300');
            }
        });

        if (aba === 'compartimento') {
            window.buscarHistoricoCompartimentos(true);
        }
    };

    window.filtrarEngates = function () {
        renderizarConjuntosEngatados();
        renderizarCarretasReservasPrincipal();
        renderizarDisponiveisAet();
        renderizarTabelaCarretasUnificadas();
        renderizarAbaInativos();
        renderizarHistoricoEngates();
    };

    window.buscarHistoricoCompartimentos = async function (silencioso = false) {
        const sb = getSupabaseClient();
        if (!sb) return;

        const placaComp = normalizarPlaca(document.getElementById('filtroCompLogPlaca')?.value);
        const placaCav = normalizarPlaca(document.getElementById('filtroCompLogCavalo')?.value);
        const usuario = (document.getElementById('filtroCompLogUsuario')?.value || '').trim();
        const acao = document.getElementById('filtroCompLogAcao')?.value || 'TODAS';
        const dataIni = document.getElementById('filtroCompLogDataIni')?.value;
        const dataFim = document.getElementById('filtroCompLogDataFim')?.value;
        const filial = getFilialAtual();

        try {
            let q = sb
                .from('frota_engates_compartimentos_log')
                .select('*')
                .order('data_movimentacao', { ascending: false })
                .limit(500);

            if (filial) q = q.eq('filial_id', filial);
            if (placaComp) q = q.ilike('placa_compartimento', `%${placaComp}%`);
            if (placaCav) q = q.ilike('cavalo_placa', `%${placaCav}%`);
            if (usuario) q = q.ilike('usuario_responsavel', `%${usuario}%`);
            if (acao && acao !== 'TODAS') q = q.eq('acao', acao);
            if (dataIni) q = q.gte('data_movimentacao', `${dataIni}T00:00:00`);
            if (dataFim) q = q.lte('data_movimentacao', `${dataFim}T23:59:59`);

            const { data, error } = await q;
            if (error) throw error;

            listaLogCompartimentos = data || [];
            renderizarTabelaHistoricoCompartimentos();
        } catch (err) {
            console.error('[Engate] Erro ao buscar histórico por compartimento:', err);
            if (!silencioso) {
                Swal.fire({ icon: 'error', title: 'Erro', text: 'Não foi possível consultar o histórico: ' + tratarErroBanco(err), background: '#0f172a', color: '#f8fafc' });
            }
        }
    };

    window.limparFiltrosCompartimentoLog = function () {
        ['filtroCompLogPlaca', 'filtroCompLogCavalo', 'filtroCompLogUsuario', 'filtroCompLogDataIni', 'filtroCompLogDataFim'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.value = '';
        });
        const selAcao = document.getElementById('filtroCompLogAcao');
        if (selAcao) selAcao.value = 'TODAS';
        window.buscarHistoricoCompartimentos();
    };

    window.rastrearPlacaCompartimento = function (placa) {
        window.alternarAbaEngate('compartimento');
        window.limparFiltrosCompartimentoLog();
        const inputPlaca = document.getElementById('filtroCompLogPlaca');
        if (inputPlaca) inputPlaca.value = normalizarPlaca(placa);
        window.buscarHistoricoCompartimentos();
    };

    // --- Ações de Unificação de Carretas ---
    window.salvarCarretaSugerida = async function (index) {
        if (operacaoEmAndamento) return;
        const sug = sugestoesCarretas[index];
        if (!sug) return;

        const sb = getSupabaseClient();
        operacaoEmAndamento = true;
        try {
            if (sug.ja_existe_parcial && sug.carreta_existente_id) {
                const existente = listaCarretasUnificadas.find(c => String(c.id) === String(sug.carreta_existente_id));
                const placasCombinadas = [
                    existente?.placa_1,
                    existente?.placa_2,
                    existente?.placa_3,
                    sug.placa_1,
                    sug.placa_2,
                    sug.placa_3
                ].map(normalizarPlaca).filter(Boolean);
                const unicas = [...new Set(placasCombinadas)];

                const { error } = await sb.from('frota_carretas_unificadas').update({
                    placa_1: unicas[0] || null,
                    placa_2: unicas[1] || null,
                    placa_3: unicas[2] || null,
                    atualizado_em: new Date().toISOString()
                }).eq('id', sug.carreta_existente_id);
                if (error) throw error;
            } else {
                const { error } = await sb.from('frota_carretas_unificadas').insert([{
                    filial_id: sug.filial_id || getFilialAtual(),
                    numero_go: sug.numero_go,
                    placa_1: sug.placa_1,
                    placa_2: sug.placa_2,
                    placa_3: sug.placa_3,
                    ativo: true,
                    status_operacional: 'ATIVO',
                    usuario_responsavel: getUsuarioAtual()
                }]);
                if (error) throw error;
            }

            Swal.fire({ icon: 'success', title: 'Carreta Unificada!', text: `GO/RMT ${sug.numero_go} salvo com sucesso.`, timer: 1600, showConfirmButton: false, background: '#0f172a', color: '#f8fafc' });
            await carregarDadosModulo();
        } catch (err) {
            Swal.fire({ icon: 'error', title: 'Erro', text: 'Não foi possível salvar: ' + tratarErroBanco(err), background: '#0f172a', color: '#f8fafc' });
        } finally {
            operacaoEmAndamento = false;
        }
    };

    window.salvarTodasCarretasSugeridas = async function () {
        if (operacaoEmAndamento || sugestoesCarretas.length === 0) return;

        const { isConfirmed } = await Swal.fire({
            title: `Salvar ${sugestoesCarretas.length} carreta(s) unificada(s)?`,
            text: 'Todas as carretas reconhecidas por GO/RMT serão gravadas no banco de dados na ordem atual.',
            icon: 'question',
            background: '#0f172a',
            color: '#f8fafc',
            showCancelButton: true,
            confirmButtonText: 'Sim, Salvar Todas',
            cancelButtonText: 'Cancelar'
        });
        if (!isConfirmed) return;

        const sb = getSupabaseClient();
        operacaoEmAndamento = true;
        try {
            const novas = sugestoesCarretas.filter(s => !s.ja_existe_parcial);
            const parciais = sugestoesCarretas.filter(s => s.ja_existe_parcial && s.carreta_existente_id);

            if (novas.length > 0) {
                const registros = novas.map(sug => ({
                    filial_id: sug.filial_id || getFilialAtual(),
                    numero_go: sug.numero_go,
                    placa_1: sug.placa_1,
                    placa_2: sug.placa_2,
                    placa_3: sug.placa_3,
                    ativo: true,
                    status_operacional: 'ATIVO',
                    usuario_responsavel: getUsuarioAtual()
                }));
                const { error } = await sb.from('frota_carretas_unificadas').insert(registros);
                if (error) throw error;
            }

            for (const sug of parciais) {
                const existente = listaCarretasUnificadas.find(c => String(c.id) === String(sug.carreta_existente_id));
                const placasCombinadas = [
                    existente?.placa_1,
                    existente?.placa_2,
                    existente?.placa_3,
                    sug.placa_1,
                    sug.placa_2,
                    sug.placa_3
                ].map(normalizarPlaca).filter(Boolean);
                const unicas = [...new Set(placasCombinadas)];

                const { error } = await sb.from('frota_carretas_unificadas').update({
                    placa_1: unicas[0] || null,
                    placa_2: unicas[1] || null,
                    placa_3: unicas[2] || null,
                    atualizado_em: new Date().toISOString()
                }).eq('id', sug.carreta_existente_id);
                if (error) throw error;
            }

            Swal.fire({ icon: 'success', title: 'Sucesso!', text: `${sugestoesCarretas.length} carreta(s) unificada(s) salva(s) no banco.`, background: '#0f172a', color: '#f8fafc' });
            await carregarDadosModulo();
        } catch (err) {
            Swal.fire({ icon: 'error', title: 'Erro', text: 'Erro ao salvar em lote: ' + tratarErroBanco(err), background: '#0f172a', color: '#f8fafc' });
        } finally {
            operacaoEmAndamento = false;
        }
    };

    window.abrirModalNovaCarretaUnificada = function () {
        popularSelectsUnificar();
        document.getElementById('unificarEditId').value = '';
        document.getElementById('tituloModalUnificar').innerHTML = '<i class="fas fa-layer-group text-sky-400"></i> Unificar Carreta (2 ou 3 Semirreboques)';
        document.getElementById('inputUnificarGO').value = '';
        document.getElementById('selectUnifPlaca1').value = '';
        document.getElementById('selectUnifPlaca2').value = '';
        document.getElementById('selectUnifPlaca3').value = '';
        document.getElementById('inputUnificarObs').value = '';
        window.renderizarSlotsDragModalUnificar();

        const modal = document.getElementById('modalCarretaUnificada');
        modal.classList.remove('hidden');
        modal.classList.add('flex');
    };

    window.abrirModalEditarCarretaUnificada = function (id) {
        const c = listaCarretasUnificadas.find(x => String(x.id) === String(id));
        if (!c) return;

        popularSelectsUnificar();
        document.getElementById('unificarEditId').value = c.id;
        document.getElementById('tituloModalUnificar').innerHTML = `<i class="fas fa-edit text-amber-400"></i> Editar Carreta GO: ${c.numero_go}`;
        document.getElementById('inputUnificarGO').value = c.numero_go || '';
        document.getElementById('selectUnifPlaca1').value = c.placa_1 || '';
        document.getElementById('selectUnifPlaca2').value = c.placa_2 || '';
        document.getElementById('selectUnifPlaca3').value = c.placa_3 || '';
        document.getElementById('inputUnificarObs').value = c.observacao || '';
        window.renderizarSlotsDragModalUnificar();

        const modal = document.getElementById('modalCarretaUnificada');
        modal.classList.remove('hidden');
        modal.classList.add('flex');
    };

    window.fecharModalCarretaUnificada = function () {
        const modal = document.getElementById('modalCarretaUnificada');
        modal.classList.add('hidden');
        modal.classList.remove('flex');
    };

    window.salvarCarretaUnificada = async function () {
        if (operacaoEmAndamento) return;
        const sb = getSupabaseClient();
        if (!sb) return;

        const editId = document.getElementById('unificarEditId').value;
        const numero_go = normalizarChaveGO(document.getElementById('inputUnificarGO').value);
        const placa_1 = normalizarPlaca(document.getElementById('selectUnifPlaca1').value) || null;
        const placa_2 = normalizarPlaca(document.getElementById('selectUnifPlaca2').value) || null;
        const placa_3 = normalizarPlaca(document.getElementById('selectUnifPlaca3').value) || null;
        const observacao = document.getElementById('inputUnificarObs').value.trim();

        if (!numero_go) return Swal.fire({ icon: 'warning', title: 'Atenção', text: 'Informe o número do GO / RMT.', background: '#0f172a', color: '#f8fafc' });
        if (!placa_1 || !placa_2) {
            return Swal.fire({ icon: 'warning', title: 'Atenção', text: 'Selecione no mínimo 2 placas (Bitrem) ou 3 placas (Tritrem). Não trabalhamos com semirreboque avulso.', background: '#0f172a', color: '#f8fafc' });
        }

        const placas = [placa_1, placa_2, placa_3].filter(Boolean);
        if (new Set(placas).size !== placas.length) {
            return Swal.fire({ icon: 'warning', title: 'Atenção', text: 'Não repita a mesma placa nos compartimentos.', background: '#0f172a', color: '#f8fafc' });
        }

        const btn = document.getElementById('btnSalvarCarretaUnificada');
        operacaoEmAndamento = true;
        if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Salvando...'; }

        try {
            if (editId) {
                const { error } = await sb.from('frota_carretas_unificadas').update({
                    numero_go, placa_1, placa_2, placa_3, observacao,
                    atualizado_em: new Date().toISOString()
                }).eq('id', editId);
                if (error) throw error;
            } else {
                const { error } = await sb.from('frota_carretas_unificadas').insert([{
                    filial_id: getFilialAtual(),
                    numero_go, placa_1, placa_2, placa_3, observacao,
                    ativo: true,
                    status_operacional: 'ATIVO',
                    usuario_responsavel: getUsuarioAtual()
                }]);
                if (error) throw error;
            }

            window.fecharModalCarretaUnificada();
            Swal.fire({ icon: 'success', title: 'Salvo!', text: `Carreta GO/RMT ${numero_go} gravada no banco de dados.`, background: '#0f172a', color: '#f8fafc' });
            await carregarDadosModulo();
        } catch (err) {
            Swal.fire({ icon: 'error', title: 'Erro', text: 'Não foi possível salvar: ' + tratarErroBanco(err), background: '#0f172a', color: '#f8fafc' });
        } finally {
            operacaoEmAndamento = false;
            if (btn) { btn.disabled = false; btn.innerHTML = '<i class="fas fa-save"></i> Salvar Carreta no Banco'; }
        }
    };

    // --- Ações de Engate e Desengate ---
    window.abrirModalNovoEngate = function () {
        document.getElementById('engateEditId').value = '';
        document.getElementById('tituloModalEngate').innerHTML = '<i class="fas fa-link text-emerald-400"></i> Novo Engate';
        popularSelectsEngate(null, '', '');

        const selCav = document.getElementById('selectCavaloEngate');
        if (selCav) { selCav.value = ''; selCav.disabled = false; }
        document.getElementById('selectCarretaUnificadaEngate').value = '';
        atualizarPreviewCompartimentosModal('', '', '');
        document.getElementById('inputEngateObs').value = '';

        garantirPainelCompatibilidadeNoModal();
        window.atualizarSinalCompatibilidadeEngate();

        const modal = document.getElementById('modalEngateConjunto');
        modal.classList.remove('hidden');
        modal.classList.add('flex');
    };

    window.abrirModalNovoEngateComCarreta = function (carretaUnificadaId) {
        window.abrirModalNovoEngate();
        const selUnif = document.getElementById('selectCarretaUnificadaEngate');
        if (selUnif) {
            selUnif.value = carretaUnificadaId;
            window.aoSelecionarCarretaUnificada();
        }
    };

    window.abrirModalEditarEngate = function (id) {
        const item = listaEngatesAtivos.find(e => String(e.id) === String(id));
        if (!item) return;

        document.getElementById('engateEditId').value = item.id;
        document.getElementById('tituloModalEngate').innerHTML = `<i class="fas fa-edit text-amber-400"></i> Editar Engate — ${item.cavalo_placa}`;
        popularSelectsEngate(item.id, item.cavalo_placa, item.carreta_unificada_id || '');

        const selCav = document.getElementById('selectCavaloEngate');
        if (selCav) { selCav.value = item.cavalo_placa || ''; selCav.disabled = true; }
        document.getElementById('selectCarretaUnificadaEngate').value = item.carreta_unificada_id || '';
        atualizarPreviewCompartimentosModal(item.compartimento_1, item.compartimento_2, item.compartimento_3);
        document.getElementById('inputEngateObs').value = limparTagModalidadeObs(item.observacao || '');

        garantirPainelCompatibilidadeNoModal();
        window.atualizarSinalCompatibilidadeEngate();

        const modal = document.getElementById('modalEngateConjunto');
        modal.classList.remove('hidden');
        modal.classList.add('flex');
    };

    window.fecharModalEngate = function () {
        const modal = document.getElementById('modalEngateConjunto');
        modal.classList.add('hidden');
        modal.classList.remove('flex');
    };

    window.aoSelecionarCarretaUnificada = function () {
        const idUnif = document.getElementById('selectCarretaUnificadaEngate').value;
        if (!idUnif) {
            atualizarPreviewCompartimentosModal('', '', '');
            window.atualizarSinalCompatibilidadeEngate();
            return;
        }
        const unif = listaCarretasUnificadas.find(u => String(u.id) === String(idUnif));
        if (!unif) {
            atualizarPreviewCompartimentosModal('', '', '');
            window.atualizarSinalCompatibilidadeEngate();
            return;
        }
        atualizarPreviewCompartimentosModal(unif.placa_1, unif.placa_2, unif.placa_3);
        window.atualizarSinalCompatibilidadeEngate();
    };

    window.salvarEngateConjunto = async function () {
        if (operacaoEmAndamento) return;
        const sb = getSupabaseClient();
        if (!sb) return;

        const editId = document.getElementById('engateEditId').value;
        const cavalo = normalizarPlaca(document.getElementById('selectCavaloEngate').value);
        const carretaUnifId = document.getElementById('selectCarretaUnificadaEngate').value || null;
        const obs = document.getElementById('inputEngateObs').value.trim();

        if (!cavalo) return Swal.fire({ icon: 'warning', title: 'Atenção', text: 'Selecione o Cavalo Mecânico.', background: '#0f172a', color: '#f8fafc' });
        if (!carretaUnifId) return Swal.fire({ icon: 'warning', title: 'Atenção', text: 'Selecione o GO / RMT da Carreta Unificada.', background: '#0f172a', color: '#f8fafc' });

        const unifObj = listaCarretasUnificadas.find(u => String(u.id) === String(carretaUnifId));
        if (!unifObj) return Swal.fire({ icon: 'warning', title: 'Atenção', text: 'Carreta Unificada selecionada não encontrada.', background: '#0f172a', color: '#f8fafc' });

        const numero_go = unifObj.numero_go;
        const comp1 = normalizarPlaca(unifObj.placa_1) || null;
        const comp2 = normalizarPlaca(unifObj.placa_2) || null;
        const comp3 = normalizarPlaca(unifObj.placa_3) || null;
        const qtdComps = [comp1, comp2, comp3].filter(Boolean).length;
        const modalidade = qtdComps === 2 ? 'BITREM' : 'TRITREM';

        const btn = document.getElementById('btnSalvarEngateConjunto');
        operacaoEmAndamento = true;
        if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Salvando...'; }

        try {
            if (editId) {
                const anterior = listaEngatesAtivos.find(e => String(e.id) === String(editId));
                const { error } = await sb.from('frota_engates').update({
                    carreta_unificada_id: carretaUnifId,
                    numero_go,
                    compartimento_1: comp1,
                    compartimento_2: comp2,
                    compartimento_3: comp3,
                    modalidade,
                    observacao: obs,
                    updated_at: new Date().toISOString()
                }).eq('id', editId);
                if (error) throw error;

                const logsComp = [];
                const pares = [
                    { pos: 1, ant: normalizarPlaca(anterior?.compartimento_1) || null, nov: comp1 },
                    { pos: 2, ant: normalizarPlaca(anterior?.compartimento_2) || null, nov: comp2 },
                    { pos: 3, ant: normalizarPlaca(anterior?.compartimento_3) || null, nov: comp3 }
                ];

                pares.forEach(p => {
                    if (p.ant !== p.nov) {
                        if (p.ant) {
                            logsComp.push({
                                engate_id: editId,
                                placa_compartimento: p.ant,
                                posicao_compartimento: p.pos,
                                acao: 'DESENGATE',
                                cavalo_placa: cavalo,
                                numero_go: anterior?.numero_go || numero_go,
                                motivo: obs || 'Troca de carreta (GO/RMT)'
                            });
                        }
                        if (p.nov) {
                            logsComp.push({
                                engate_id: editId,
                                placa_compartimento: p.nov,
                                posicao_compartimento: p.pos,
                                acao: 'ENGATE',
                                cavalo_placa: cavalo,
                                numero_go,
                                motivo: obs || 'Engate de carreta (GO/RMT)'
                            });
                        }
                    }
                });

                await registrarLogsCompartimentos(logsComp);
                await registrarHistoricoGeral({
                    acao: 'ENGATE_PARCIAL',
                    cavalo_placa: cavalo,
                    numero_go,
                    modalidade,
                    compartimento_1: comp1,
                    compartimento_2: comp2,
                    compartimento_3: comp3,
                    detalhe: obs || 'Atualização de conjunto'
                });
            } else {
                const { data: inserido, error } = await sb.from('frota_engates').insert([{
                    filial_id: getFilialAtual(),
                    cavalo_placa: cavalo,
                    carreta_unificada_id: carretaUnifId,
                    numero_go,
                    compartimento_1: comp1,
                    compartimento_2: comp2,
                    compartimento_3: comp3,
                    modalidade,
                    status: 'ENGATADO',
                    observacao: obs,
                    usuario_responsavel: getUsuarioAtual()
                }]).select().single();
                if (error) throw error;

                const logsComp = [];
                [comp1, comp2, comp3].forEach((placa, idx) => {
                    if (placa) {
                        logsComp.push({
                            engate_id: inserido?.id || null,
                            placa_compartimento: placa,
                            posicao_compartimento: idx + 1,
                            acao: 'ENGATE',
                            cavalo_placa: cavalo,
                            numero_go,
                            motivo: obs || 'Engate de conjunto'
                        });
                    }
                });

                await registrarLogsCompartimentos(logsComp);
                await registrarHistoricoGeral({
                    acao: 'ENGATE_COMPLETO',
                    cavalo_placa: cavalo,
                    numero_go,
                    modalidade,
                    compartimento_1: comp1,
                    compartimento_2: comp2,
                    compartimento_3: comp3,
                    detalhe: obs || 'Novo engate realizado'
                });
            }

            window.fecharModalEngate();
            Swal.fire({ icon: 'success', title: 'Sucesso!', text: 'Engate salvo com segurança.', background: '#0f172a', color: '#f8fafc' });
            await carregarDadosModulo();
        } catch (err) {
            Swal.fire({ icon: 'error', title: 'Operação Bloqueada', text: tratarErroBanco(err), background: '#0f172a', color: '#f8fafc' });
            await carregarDadosModulo();
        } finally {
            operacaoEmAndamento = false;
            if (btn) { btn.disabled = false; btn.innerHTML = '<i class="fas fa-check"></i> Salvar Engate'; }
        }
    };

    window.desengatarCompartimento = async function (id, numeroSlot) {
        if (operacaoEmAndamento) return;
        const item = listaEngatesAtivos.find(e => String(e.id) === String(id));
        if (!item) return;

        const campo = `compartimento_${numeroSlot}`;
        const placaCarreta = item[campo];
        const frotaCav = obterFrotaCavalo(item.cavalo_placa);
        const labelCavalo = frotaCav ? `${frotaCav} - ${item.cavalo_placa}` : item.cavalo_placa;
        const qtdAntes = [item.compartimento_1, item.compartimento_2, item.compartimento_3].filter(Boolean).length;

        if (qtdAntes <= 2) {
            return Swal.fire({
                icon: 'info',
                title: 'Operação Bitrem (2 Compartimentos)',
                text: 'Não trabalhamos com apenas 1 semirreboque sozinho. Para liberar esta carreta, use o botão "Desengatar Tudo".',
                background: '#0f172a',
                color: '#f8fafc'
            });
        }

        const { value: formValues, isConfirmed } = await Swal.fire({
            title: `<span style="color:#f8fafc">Desengatar Compartimento ${numeroSlot}?</span>`,
            background: '#0f172a',
            color: '#f8fafc',
            html: `
                <div class="text-left space-y-3 text-sm" style="color:#e2e8f0">
                    <div style="background:#1e293b; border:1px solid #334155; border-radius:10px; padding:12px;" class="space-y-1.5">
                        <div style="color:#cbd5e1">Cavalo: <strong style="color:#38bdf8">${labelCavalo}</strong></div>
                        <div style="color:#cbd5e1">GO / RMT: <strong style="color:#fbbf24">${item.numero_go || '-'}</strong></div>
                        <div style="color:#cbd5e1">Semirreboque: <strong style="color:#ffffff">${placaCarreta}</strong></div>
                    </div>

                    <div style="background:#2e1065; border:1px solid #a855f7; border-radius:10px; padding:12px;">
                        <span style="color:#e9d5ff; font-weight:800; display:block;">Conversão para BITREM (2 Compartimentos)</span>
                        <span style="color:#cbd5e1; font-size:12px; display:block; margin-top:2px;">
                            O conjunto passará a operar como <strong style="color:#ffffff">BITREM</strong>. A placa <strong style="color:#fbbf24">${placaCarreta}</strong> ficará vinculada ao GO/RMT (${item.numero_go || '-'}) para retorno posterior.
                        </span>
                    </div>

                    <div>
                        <label style="color:#94a3b8; font-size:11px; font-weight:700; text-transform:uppercase; display:block; margin-bottom:4px;">Motivo do desengate (opcional)</label>
                        <input id="swalMotivoDesengate" type="text" placeholder="Ex: Conversão para Bitrem, manutenção..." style="width:100%; padding:10px 12px; border-radius:8px; background:#1e293b; border:1px solid #475569; color:#ffffff; font-size:13px;">
                    </div>
                </div>
            `,
            icon: 'warning',
            showCancelButton: true,
            confirmButtonText: 'Confirmar e Virar BITREM',
            cancelButtonText: 'Cancelar',
            confirmButtonColor: '#dc2626',
            cancelButtonColor: '#475569',
            preConfirm: () => ({
                motivo: (document.getElementById('swalMotivoDesengate')?.value || '').trim()
            })
        });
        if (!isConfirmed) return;

        const motivo = formValues?.motivo || '';

        const sb = getSupabaseClient();
        operacaoEmAndamento = true;
        try {
            const novoComp1 = numeroSlot === 1 ? null : item.compartimento_1;
            const novoComp2 = numeroSlot === 2 ? null : item.compartimento_2;
            const novoComp3 = numeroSlot === 3 ? null : item.compartimento_3;

            const { error } = await sb.from('frota_engates').update({
                [campo]: null,
                modalidade: 'BITREM',
                status: 'ENGATADO',
                observacao: limparTagModalidadeObs(item.observacao),
                updated_at: new Date().toISOString()
            }).eq('id', id);
            if (error) throw error;

            const motivoCompleto = `Convertido para BITREM${motivo ? ' — ' + motivo : ''}`;

            await registrarLogsCompartimentos([{
                engate_id: id,
                placa_compartimento: placaCarreta,
                posicao_compartimento: numeroSlot,
                acao: 'DESENGATE',
                cavalo_placa: item.cavalo_placa,
                numero_go: item.numero_go,
                motivo: motivoCompleto
            }]);

            await registrarHistoricoGeral({
                acao: 'DESENGATE_PARCIAL',
                cavalo_placa: item.cavalo_placa,
                numero_go: item.numero_go,
                modalidade: 'BITREM',
                compartimento_1: novoComp1,
                compartimento_2: novoComp2,
                compartimento_3: novoComp3,
                detalhe: `Desengatado Comp. ${numeroSlot} (${placaCarreta}) — ${motivoCompleto}`
            });

            Swal.fire({
                icon: 'success',
                title: 'Convertido para BITREM!',
                text: `Semirreboque ${placaCarreta} liberado. Você pode retorná-lo ao GO ${item.numero_go || '-'} quando precisar.`,
                background: '#0f172a',
                color: '#f8fafc'
            });
            await carregarDadosModulo();
        } catch (err) {
            Swal.fire({ icon: 'error', title: 'Erro', text: tratarErroBanco(err), background: '#0f172a', color: '#f8fafc' });
        } finally {
            operacaoEmAndamento = false;
        }
    };

    window.reengatarCompartimentoOriginal = async function (id, numeroSlot, placaOriginal) {
        if (operacaoEmAndamento) return;
        const item = listaEngatesAtivos.find(e => String(e.id) === String(id));
        if (!item) return;

        const placaNorm = normalizarPlaca(placaOriginal);
        const { carretasUsadas } = obterPlacasEmUso();
        if (carretasUsadas.has(placaNorm)) {
            return Swal.fire({
                icon: 'warning',
                title: 'Placa em uso',
                text: `A placa ${placaNorm} já está engatada em outro conjunto.`,
                background: '#0f172a',
                color: '#f8fafc'
            });
        }

        const frotaCav = obterFrotaCavalo(item.cavalo_placa);
        const labelCavalo = frotaCav ? `${frotaCav} - ${item.cavalo_placa}` : item.cavalo_placa;
        const qtdAntes = [item.compartimento_1, item.compartimento_2, item.compartimento_3].filter(Boolean).length;
        const vaiVirarTritrem = (qtdAntes + 1) >= 3;

        const { value: motivo, isConfirmed } = await Swal.fire({
            title: `<span style="color:#f8fafc">Voltar Placa ao Conjunto?</span>`,
            background: '#0f172a',
            color: '#f8fafc',
            html: `
                <div class="text-left space-y-3 text-sm" style="color:#e2e8f0">
                    <div style="background:#1e293b; border:1px solid #334155; border-radius:10px; padding:12px;" class="space-y-1.5">
                        <div style="color:#cbd5e1">Cavalo: <strong style="color:#38bdf8">${labelCavalo}</strong></div>
                        <div style="color:#cbd5e1">GO / RMT: <strong style="color:#fbbf24">${item.numero_go || '-'}</strong></div>
                        <div style="color:#cbd5e1">Compartimento: <strong style="color:#ffffff">${numeroSlot}º Comp. — ${placaNorm}</strong></div>
                    </div>
                    ${vaiVirarTritrem ? `
                        <div style="background:#064e3b; border:1px solid #10b981; border-radius:10px; padding:10px 12px; color:#d1fae5; font-size:12px;">
                            <i class="fas fa-check-circle mr-1"></i> O conjunto voltará automaticamente para a modalidade <strong>TRITREM</strong> (3 compartimentos).
                        </div>
                    ` : ''}
                    <div>
                        <label style="color:#94a3b8; font-size:11px; font-weight:700; text-transform:uppercase; display:block; margin-bottom:4px;">Observação (opcional)</label>
                        <input id="swalMotivoReengate" type="text" placeholder="Ex: Retorno para Tritrem..." style="width:100%; padding:10px 12px; border-radius:8px; background:#1e293b; border:1px solid #475569; color:#ffffff; font-size:13px;">
                    </div>
                </div>
            `,
            icon: 'question',
            showCancelButton: true,
            confirmButtonText: vaiVirarTritrem ? 'Confirmar e Virar TRITREM' : 'Confirmar Retorno',
            cancelButtonText: 'Cancelar',
            confirmButtonColor: '#059669',
            cancelButtonColor: '#475569',
            preConfirm: () => (document.getElementById('swalMotivoReengate')?.value || '').trim()
        });
        if (!isConfirmed) return;

        const sb = getSupabaseClient();
        operacaoEmAndamento = true;
        try {
            const campo = `compartimento_${numeroSlot}`;
            const novoComp1 = numeroSlot === 1 ? placaNorm : item.compartimento_1;
            const novoComp2 = numeroSlot === 2 ? placaNorm : item.compartimento_2;
            const novoComp3 = numeroSlot === 3 ? placaNorm : item.compartimento_3;
            const qtdNova = [novoComp1, novoComp2, novoComp3].filter(Boolean).length;
            const novaModalidade = qtdNova >= 3 ? 'TRITREM' : 'BITREM';

            const { error } = await sb.from('frota_engates').update({
                [campo]: placaNorm,
                modalidade: novaModalidade,
                observacao: limparTagModalidadeObs(item.observacao),
                updated_at: new Date().toISOString()
            }).eq('id', id);
            if (error) throw error;

            const motivoCompleto = vaiVirarTritrem
                ? `Retorno ao conjunto (Voltou para TRITREM)${motivo ? ' — ' + motivo : ''}`
                : (motivo || `Retorno do ${numeroSlot}º compartimento ao conjunto original`);

            await registrarLogsCompartimentos([{
                engate_id: id,
                placa_compartimento: placaNorm,
                posicao_compartimento: numeroSlot,
                acao: 'ENGATE',
                cavalo_placa: item.cavalo_placa,
                numero_go: item.numero_go,
                motivo: motivoCompleto
            }]);

            await registrarHistoricoGeral({
                acao: 'ENGATE_PARCIAL',
                cavalo_placa: item.cavalo_placa,
                numero_go: item.numero_go,
                modalidade: novaModalidade,
                compartimento_1: novoComp1,
                compartimento_2: novoComp2,
                compartimento_3: novoComp3,
                detalhe: `Reengatado Comp. ${numeroSlot} (${placaNorm}) — ${motivoCompleto}`
            });

            Swal.fire({
                icon: 'success',
                title: vaiVirarTritrem ? 'Voltou para TRITREM!' : 'Placa Reengatada!',
                text: `Semirreboque ${placaNorm} conectado novamente ao GO/RMT ${item.numero_go || '-'}.`,
                background: '#0f172a',
                color: '#f8fafc'
            });
            await carregarDadosModulo();
        } catch (err) {
            Swal.fire({ icon: 'error', title: 'Erro', text: tratarErroBanco(err), background: '#0f172a', color: '#f8fafc' });
        } finally {
            operacaoEmAndamento = false;
        }
    };

    window.desengatarConjuntoTotal = async function (id) {
        if (operacaoEmAndamento) return;
        const item = listaEngatesAtivos.find(e => String(e.id) === String(id));
        if (!item) return;

        const { value: motivo, isConfirmed } = await Swal.fire({
            title: `Desengatar todo o conjunto ${item.cavalo_placa}?`,
            text: 'O cavalo e a carreta (GO/RMT) ficarão disponíveis separadamente.',
            input: 'text',
            inputPlaceholder: 'Motivo do desengate total (opcional)',
            icon: 'warning',
            background: '#0f172a',
            color: '#f8fafc',
            showCancelButton: true,
            confirmButtonText: 'Sim, Desengatar Tudo',
            cancelButtonText: 'Cancelar',
            confirmButtonColor: '#dc2626',
            cancelButtonColor: '#475569'
        });
        if (!isConfirmed) return;

        operacaoEmAndamento = true;
        try {
            await desengatarAutomaticamenteSeEngatado(item, motivo || 'Desengate total do conjunto');
            Swal.fire({ icon: 'success', title: 'Desengatado!', text: `Conjunto ${item.cavalo_placa} liberado.`, background: '#0f172a', color: '#f8fafc' });
            await carregarDadosModulo();
        } catch (err) {
            Swal.fire({ icon: 'error', title: 'Erro', text: tratarErroBanco(err), background: '#0f172a', color: '#f8fafc' });
        } finally {
            operacaoEmAndamento = false;
        }
    };

    window.exportarEngatesExcel = function () {
        if (typeof XLSX === 'undefined') return Swal.fire({ icon: 'error', title: 'Erro', text: 'Biblioteca XLSX não carregada.', background: '#0f172a', color: '#f8fafc' });

        const dadosAtivos = listaEngatesAtivos.map(i => {
            const infoCav = obterInfoCavalo(i.cavalo_placa);
            const unifObj = obterCarretaUnificadaDoEngate(i);
            return {
                'Frota Cavalo': obterFrotaCavalo(i.cavalo_placa) || '',
                'Cavalo Mecânico': i.cavalo_placa || '',
                'Descrição': infoCav?.marca_modelo || '',
                'Cor': infoCav?.cor || '',
                'Status Cavalo': infoCav?.status_operacional || 'ATIVO',
                'Modalidade': detectarModalidadeConjunto(i),
                'GO / RMT': i.numero_go || '',
                'Status Carreta': unifObj?.status_operacional || 'ATIVO',
                '1º Compartimento': i.compartimento_1 || '',
                '2º Compartimento': i.compartimento_2 || '',
                '3º Compartimento': i.compartimento_3 || '',
                'Data Engate': formatarDataHora(i.data_engate),
                'Responsável': i.usuario_responsavel || '',
                'Observação': limparTagModalidadeObs(i.observacao) || ''
            };
        });

        const dadosUnif = listaCarretasUnificadas.map(c => ({
            'GO / RMT': c.numero_go || '',
            'Status': c.status_operacional || 'ATIVO',
            '1ª Placa': c.placa_1 || '',
            '2ª Placa': c.placa_2 || '',
            '3ª Placa': c.placa_3 || '',
            'Observação': c.observacao || ''
        }));

        const dadosCompLog = listaLogCompartimentos.map(l => ({
            'Data / Hora': formatarDataHora(l.data_movimentacao),
            'Ação': l.acao || '',
            'Placa Compartimento': l.placa_compartimento || '',
            'Posição': `${l.posicao_compartimento}º Comp.`,
            'Cavalo Mecânico': l.cavalo_placa || '',
            'GO / RMT': l.numero_go || '',
            'Motivo': l.motivo || '',
            'Usuário Responsável': l.usuario_responsavel || ''
        }));

        const dadosHist = listaHistoricoEngates.map(h => ({
            'Data / Hora': formatarDataHora(h.data_movimentacao),
            'Ação': h.acao || '',
            'Modalidade': h.modalidade || '',
            'Cavalo Mecânico': h.cavalo_placa || '',
            'GO / RMT': h.numero_go || '',
            '1º Compartimento': h.compartimento_1 || '',
            '2º Compartimento': h.compartimento_2 || '',
            '3º Compartimento': h.compartimento_3 || '',
            'Detalhe': h.detalhe || '',
            'Responsável': h.usuario_responsavel || ''
        }));

        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(dadosAtivos.length ? dadosAtivos : [{ Info: 'Sem engates ativos' }]), 'Conjuntos Engatados');
        XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(dadosUnif.length ? dadosUnif : [{ Info: 'Sem carretas unificadas' }]), 'Carretas Unificadas');
        XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(dadosCompLog.length ? dadosCompLog : [{ Info: 'Sem movimentações' }]), 'Historico Compartimentos');
        XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(dadosHist.length ? dadosHist : [{ Info: 'Sem histórico' }]), 'Historico Geral');

        XLSX.writeFile(wb, `Engates_Desengates_${new Date().toISOString().slice(0, 10)}.xlsx`);
    };
})();