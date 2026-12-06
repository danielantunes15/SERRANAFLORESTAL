// ==================== modules/gestao_frotas/engate_desengate/engate_desengate.js ====================

(function () {
    let listaEngatesAtivos = [];
    let listaHistoricoEngates = [];
    let listaLogCompartimentos = [];
    let listaCarretasUnificadas = [];
    let listaAetsMemoria = [];
    let sugestoesCarretas = [];
    let cavalosCadastrados = [];       // Somente Cavalo Mecânico de frotas_documentos
    let semirreboquesCadastrados = []; // Somente Semirreboque de frotas_documentos
    let abaAtual = 'ativos';
    let operacaoEmAndamento = false;
    let dragOrigemSugestao = null;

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
        return cavalosCadastrados.find(c => c.placa === p) || null;
    }

    function obterFrotaCavalo(placa) {
        const info = obterInfoCavalo(placa);
        return info?.apelido ? normalizarTexto(info.apelido) : '';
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

    function encontrarEngateOrigemDaPlacaReserva(placa) {
        const p = normalizarPlaca(placa);
        if (!p) return null;

        for (const eng of listaEngatesAtivos) {
            const unif = obterCarretaUnificadaDoEngate(eng);
            if (!unif) continue;

            for (const slot of [1, 2, 3]) {
                const placaOrig = normalizarPlaca(unif[`placa_${slot}`]);
                const placaAtual = normalizarPlaca(eng[`compartimento_${slot}`]);
                if (placaOrig === p && !placaAtual) {
                    return { engate: eng, slot, numero_go: eng.numero_go || unif.numero_go };
                }
            }
        }
        return null;
    }

    // ==================== 1. CARREGAMENTO DA FROTA E AETs ====================
    async function carregarFrotaDocumentos() {
        cavalosCadastrados = [];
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
        const ativos = (docs || []).filter(v => {
            if (v.ativo === false) return false;
            if (filialAtual && String(v.filial_id) !== String(filialAtual)) return false;
            return true;
        });

        ativos.forEach(v => {
            const tipo = normalizarTexto(v.tipo_veiculo);
            const placa = normalizarPlaca(v.placa);
            if (!placa) return;

            if (tipo.includes('CAVALO')) {
                cavalosCadastrados.push({
                    placa,
                    apelido: v.apelido || v.numero_frota || v.frota || v.numero_go || '',
                    marca_modelo: v.marca_modelo || '',
                    filial_id: v.filial_id
                });
            } else if (
                tipo.includes('SEMI') ||
                tipo.includes('REBOQUE') ||
                tipo.includes('CARRETA')
            ) {
                const go = normalizarChaveGO(v.numero_go || v.rmt || v.apelido || v.frota || v.numero_frota);
                semirreboquesCadastrados.push({
                    placa,
                    numero_go: go,
                    marca_modelo: v.marca_modelo || '',
                    filial_id: v.filial_id
                });
            }
        });

        cavalosCadastrados.sort((a, b) => a.placa.localeCompare(b.placa));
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

    // Valida se a placa do CAVALO está como PRINCIPAL e com PDF anexado na AET
    function verificarAetCavalo(placaCavalo, tipoAet) {
        const placa = normalizarPlaca(placaCavalo);
        const encontrada = listaAetsMemoria.find(a =>
            normalizarTexto(a.tipo) === tipoAet &&
            !!a.pdf_url &&
            normalizarPlaca(a.placa_cavalo) === placa
        );
        return encontrada || null;
    }

    // Valida se TODAS as placas da CARRETA UNIFICADA estão como PRINCIPAIS e com PDF anexado na AET
    function verificarAetCarreta(carretaUnificada, tipoAet) {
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
            let qUnif = sb.from('frota_carretas_unificadas').select('*').eq('ativo', true).order('numero_go', { ascending: true });
            if (filial) qUnif = qUnif.eq('filial_id', filial);
            const { data: unif, error: errUnif } = await qUnif;
            if (errUnif) throw errUnif;
            listaCarretasUnificadas = unif || [];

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
            renderizarHistoricoEngates();

            await window.buscarHistoricoCompartimentos(true);
        } catch (err) {
            console.error('[Engate] Erro ao carregar dados:', err);
            const container = document.getElementById('listaConjuntosEngatados');
            if (container) {
                container.innerHTML = `
                    <div class="col-span-full bg-red-950/40 border border-red-700/60 rounded-xl p-6 text-center text-red-200">
                        <i class="fas fa-exclamation-triangle text-2xl mb-2 text-red-400"></i>
                        <p class="font-bold">Erro ao carregar dados do banco.</p>
                        <p class="text-xs text-red-300 mt-1">Verifique se executou o script SQL completo.</p>
                    </div>`;
            }
        }
    }

    // ==================== 3. RECONHECIMENTO AUTOMÁTICO DE SEMIRREBOQUES POR GO/RMT ====================
    function calcularSugestoesUnificacao() {
        const placasJaUnificadas = new Set();

        listaCarretasUnificadas.forEach(c => {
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
            if (lista.length >= 1) {
                const existente = listaCarretasUnificadas.find(c => normalizarChaveGO(c.numero_go) === go);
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

        sugestoesCarretas.sort((a, b) => b.total_encontrado - a.total_encontrado || a.numero_go.localeCompare(b.numero_go));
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
        const carretasLivres = listaCarretasUnificadas.filter(u => !unificadasUsadas.has(String(u.id))).length;

        const elAtivos = document.getElementById('kpiEngatesAtivos');
        const elCav = document.getElementById('kpiCavalosLivres');
        const elUnif = document.getElementById('kpiCarretasUnificadas');
        const elUnifLivres = document.getElementById('kpiCarretasLivresTexto');
        const elSug = document.getElementById('kpiSugestoesPendentes');

        if (elAtivos) elAtivos.textContent = listaEngatesAtivos.length;
        if (elCav) elCav.textContent = cavalosLivres;
        if (elUnif) elUnif.textContent = listaCarretasUnificadas.length;
        if (elUnifLivres) elUnifLivres.textContent = carretasLivres;
        if (elSug) elSug.textContent = sugestoesCarretas.length;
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

    // ==================== 5. RENDERIZAÇÃO ====================
    function renderizarSlotCompartimento(item, numeroSlot, placa, modalidade) {
        if (placa) {
            return `
                <div class="bg-slate-800/90 border border-amber-500/40 rounded-lg p-3 flex flex-col justify-between gap-2">
                    <div class="flex items-center justify-between">
                        <span class="text-[11px] font-bold uppercase text-amber-400">Comp. ${numeroSlot}</span>
                        <div class="flex items-center gap-1.5">
                            <button onclick="window.rastrearPlacaCompartimento('${placa}')" class="text-sky-400 hover:text-sky-300 text-xs" title="Ver histórico desta placa">
                                <i class="fas fa-history"></i>
                            </button>
                            <span class="w-2 h-2 rounded-full bg-emerald-400"></span>
                        </div>
                    </div>
                    <div class="text-base font-extrabold text-white tracking-wide">${placa}</div>
                    <button onclick="window.desengatarCompartimento('${item.id}', ${numeroSlot})" class="w-full py-1.5 rounded bg-red-500/15 hover:bg-red-500/30 border border-red-500/30 text-red-300 text-xs font-semibold transition">
                        <i class="fas fa-unlink mr-1"></i> Desengatar
                    </button>
                </div>`;
        }

        const placaOriginal = obterPlacaOriginalCompartimento(item, numeroSlot);
        if (placaOriginal) {
            return `
                <div class="bg-slate-900/70 border border-dashed border-purple-500/50 rounded-lg p-3 flex flex-col justify-between gap-2">
                    <div class="flex items-center justify-between">
                        <span class="text-[11px] font-bold uppercase text-purple-300">Comp. ${numeroSlot}</span>
                        <span class="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-purple-500/20 text-purple-300">Livre</span>
                    </div>
                    <div>
                        <div class="text-[10px] text-slate-400 uppercase font-semibold">Original do GO/RMT:</div>
                        <div class="text-sm font-extrabold text-slate-200 tracking-wide">${placaOriginal}</div>
                    </div>
                    <button onclick="window.reengatarCompartimentoOriginal('${item.id}', ${numeroSlot}, '${placaOriginal}')" class="w-full py-1.5 rounded bg-emerald-600/25 hover:bg-emerald-600/40 border border-emerald-500/50 text-emerald-300 text-xs font-bold transition">
                        <i class="fas fa-undo-alt mr-1"></i> Voltar ao Conjunto
                    </button>
                </div>`;
        }

        const labelVazio = modalidade === 'BITREM' ? 'Modo Bitrem (Livre)' : 'Vazio';
        return `
            <div class="bg-slate-900/60 border border-dashed border-slate-700 rounded-lg p-3 flex flex-col justify-between gap-2">
                <div class="flex items-center justify-between">
                    <span class="text-[11px] font-bold uppercase text-slate-500">Comp. ${numeroSlot}</span>
                    <span class="w-2 h-2 rounded-full bg-slate-600"></span>
                </div>
                <div class="text-xs font-semibold text-slate-500 italic">${labelVazio}</div>
                <button onclick="window.abrirModalEditarEngate('${item.id}')" class="w-full py-1.5 rounded bg-emerald-500/15 hover:bg-emerald-500/30 border border-emerald-500/30 text-emerald-300 text-xs font-semibold transition">
                    <i class="fas fa-plus mr-1"></i> Engatar
                </button>
            </div>`;
    }

    function renderizarConjuntosEngatados() {
        const container = document.getElementById('listaConjuntosEngatados');
        if (!container) return;

        const termo = normalizarTexto(document.getElementById('filtroBuscaEngate')?.value);
        const filtrados = listaEngatesAtivos.filter(item => {
            if (!termo) return true;
            const frotaCav = obterFrotaCavalo(item.cavalo_placa);
            return (
                normalizarTexto(item.cavalo_placa).includes(termo) ||
                frotaCav.includes(termo) ||
                normalizarTexto(item.numero_go).includes(termo) ||
                normalizarTexto(item.compartimento_1).includes(termo) ||
                normalizarTexto(item.compartimento_2).includes(termo) ||
                normalizarTexto(item.compartimento_3).includes(termo)
            );
        });

        if (filtrados.length === 0) {
            container.innerHTML = `
                <div class="col-span-full bg-slate-900/70 border border-slate-700/70 rounded-xl p-10 text-center text-slate-400">
                    <i class="fas fa-truck-moving text-4xl mb-3 text-slate-600"></i>
                    <p class="text-base font-semibold text-slate-300">Nenhum conjunto engatado encontrado.</p>
                    <p class="text-xs mt-1">Unifique suas carretas na aba <strong>Unificar Carretas</strong> e clique em <strong>Novo Engate</strong>.</p>
                </div>`;
            return;
        }

        container.innerHTML = filtrados.map(item => {
            const frotaCav = obterFrotaCavalo(item.cavalo_placa);
            const modalidade = detectarModalidadeConjunto(item);
            const obsLimpa = limparTagModalidadeObs(item.observacao);

            const badgeModalidade = modalidade === 'BITREM'
                ? `<span class="px-2 py-0.5 rounded bg-purple-500/20 border border-purple-500/40 text-purple-300 text-[11px] font-extrabold tracking-wide">BITREM</span>`
                : modalidade === 'TRITREM'
                    ? `<span class="px-2 py-0.5 rounded bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 text-[11px] font-extrabold tracking-wide">TRITREM</span>`
                    : `<span class="px-2 py-0.5 rounded bg-slate-700 border border-slate-600 text-slate-300 text-[11px] font-bold">PARCIAL</span>`;

            const tituloCavalo = frotaCav
                ? `<span class="text-sky-300">${frotaCav}</span> <span class="text-slate-500 mx-1">-</span> <span class="text-white">${item.cavalo_placa}</span>`
                : `<span class="text-white">${item.cavalo_placa}</span>`;

            return `
                <div class="bg-slate-900/90 border border-slate-700/80 rounded-xl p-5 shadow-lg space-y-4">
                    <div class="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
                        <div class="flex items-center gap-3">
                            <div class="w-11 h-11 rounded-xl bg-sky-500/20 border border-sky-500/40 flex items-center justify-center text-sky-400 text-lg shrink-0">
                                <i class="fas fa-truck"></i>
                            </div>
                            <div>
                                <div class="flex flex-wrap items-center gap-2">
                                    <span class="text-xs uppercase font-bold text-sky-400">Cavalo Mecânico</span>
                                    ${badgeModalidade}
                                </div>
                                <div class="flex flex-wrap items-center gap-2.5 mt-0.5">
                                    <div class="text-xl font-extrabold tracking-wider flex items-center">
                                        ${tituloCavalo}
                                    </div>
                                    ${item.numero_go ? `<span class="px-2.5 py-0.5 rounded-md bg-amber-500/20 border border-amber-500/40 text-amber-300 text-xs font-extrabold">GO/RMT: ${item.numero_go}</span>` : ''}
                                </div>
                            </div>
                        </div>
                        <div class="flex items-center gap-2">
                            <button onclick="window.abrirModalEditarEngate('${item.id}')" class="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-200 text-xs font-semibold transition">
                                <i class="fas fa-edit mr-1"></i> Editar
                            </button>
                            <button onclick="window.desengatarConjuntoTotal('${item.id}')" class="px-3 py-1.5 rounded-lg bg-red-600/80 hover:bg-red-600 text-white text-xs font-bold transition">
                                <i class="fas fa-unlink mr-1"></i> Desengatar Tudo
                            </button>
                        </div>
                    </div>

                    <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        ${renderizarSlotCompartimento(item, 1, item.compartimento_1, modalidade)}
                        ${renderizarSlotCompartimento(item, 2, item.compartimento_2, modalidade)}
                        ${renderizarSlotCompartimento(item, 3, item.compartimento_3, modalidade)}
                    </div>

                    <div class="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400 pt-1">
                        <span><i class="far fa-clock mr-1"></i> Engatado em: <strong class="text-slate-200">${formatarDataHora(item.data_engate)}</strong></span>
                        <span><i class="far fa-user mr-1"></i> ${item.usuario_responsavel || 'Sistema'}</span>
                    </div>
                    ${obsLimpa ? `<div class="text-xs text-slate-300 bg-slate-800/60 border border-slate-700/60 rounded-lg px-3 py-2"><i class="fas fa-comment-alt mr-1.5 text-slate-400"></i>${obsLimpa}</div>` : ''}
                </div>
            `;
        }).join('');
    }

    // SEÇÃO DE CARRETAS RESERVAS NA TELA PRINCIPAL (ABAIXO DOS CONJUNTOS ENGATADOS)
    function renderizarCarretasReservasPrincipal() {
        const containerUnif = document.getElementById('listaCarretasReservasUnificadas');
        const contUnif = document.getElementById('contadorCarretasReservasUnif');
        const containerAvulsos = document.getElementById('listaSemirreboquesReservasAvulsos');
        const contAvulsos = document.getElementById('contadorSemirreboquesReservas');

        if (!containerUnif || !containerAvulsos) return;

        const termo = normalizarTexto(document.getElementById('filtroBuscaEngate')?.value);
        const { carretasUsadas, unificadasUsadas } = obterPlacasEmUso();

        // 1. Carretas Unificadas (GO / RMT) Reservas (não engatadas)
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

        if (contUnif) contUnif.textContent = `${unificadasLivres.length} reserva(s)`;

        if (unificadasLivres.length === 0) {
            containerUnif.innerHTML = `
                <div class="col-span-full text-center py-5 text-slate-400 text-sm">
                    <i class="fas fa-info-circle text-slate-500 mr-1"></i> Nenhuma carreta unificada (GO/RMT) reserva disponível no momento.
                </div>`;
        } else {
            containerUnif.innerHTML = unificadasLivres.map(u => {
                const qtdPlacas = [u.placa_1, u.placa_2, u.placa_3].filter(Boolean).length;
                const tipoBadge = qtdPlacas === 2
                    ? `<span class="px-2 py-0.5 rounded bg-purple-500/20 text-purple-300 border border-purple-500/30 text-[10px] font-bold">BITREM</span>`
                    : `<span class="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 text-[10px] font-bold">TRITREM</span>`;

                return `
                    <div class="bg-slate-800/80 border border-amber-500/30 hover:border-amber-400/60 rounded-xl p-3.5 flex flex-col justify-between gap-3 transition">
                        <div class="flex items-center justify-between gap-2">
                            <span class="px-2.5 py-1 rounded-md bg-amber-500/20 border border-amber-500/40 text-amber-300 font-extrabold text-xs">
                                GO/RMT: ${u.numero_go}
                            </span>
                            ${tipoBadge}
                        </div>
                        <div class="grid grid-cols-3 gap-1.5 text-center">
                            <div class="bg-slate-900/90 rounded p-1.5 border border-slate-700/80">
                                <span class="block text-[9px] uppercase text-slate-400 font-bold">1º Comp</span>
                                <span class="text-xs font-extrabold text-white">${u.placa_1 || '—'}</span>
                            </div>
                            <div class="bg-slate-900/90 rounded p-1.5 border border-slate-700/80">
                                <span class="block text-[9px] uppercase text-slate-400 font-bold">2º Comp</span>
                                <span class="text-xs font-extrabold text-white">${u.placa_2 || '—'}</span>
                            </div>
                            <div class="bg-slate-900/90 rounded p-1.5 border border-slate-700/80">
                                <span class="block text-[9px] uppercase text-slate-400 font-bold">3º Comp</span>
                                <span class="text-xs font-extrabold text-white">${u.placa_3 || '—'}</span>
                            </div>
                        </div>
                        <button onclick="window.abrirModalNovoEngateComCarreta('${u.id}')" class="w-full py-1.5 rounded-lg bg-emerald-600/90 hover:bg-emerald-500 text-white text-xs font-bold transition flex items-center justify-center gap-1.5">
                            <i class="fas fa-link"></i> Engatar Carreta
                        </button>
                    </div>
                `;
            }).join('');
        }

        // 2. Semirreboques Avulsos / Reservas Livres (não engatados em nenhum cavalo)
        const placasEmUnificadasLivres = new Set();
        unificadasLivres.forEach(u => {
            if (u.placa_1) placasEmUnificadasLivres.add(normalizarPlaca(u.placa_1));
            if (u.placa_2) placasEmUnificadasLivres.add(normalizarPlaca(u.placa_2));
            if (u.placa_3) placasEmUnificadasLivres.add(normalizarPlaca(u.placa_3));
        });

        const avulsosLivres = semirreboquesCadastrados.filter(sr => {
            if (carretasUsadas.has(sr.placa)) return false;
            if (placasEmUnificadasLivres.has(sr.placa)) return false;
            if (!termo) return true;
            return (
                normalizarTexto(sr.placa).includes(termo) ||
                normalizarTexto(sr.numero_go).includes(termo) ||
                normalizarTexto(sr.marca_modelo).includes(termo)
            );
        });

        if (contAvulsos) contAvulsos.textContent = `${avulsosLivres.length} placa(s) livre(s)`;

        if (avulsosLivres.length === 0) {
            containerAvulsos.innerHTML = `
                <div class="col-span-full text-center py-4 text-slate-400 text-xs">
                    Nenhum semirreboque avulso livre fora das carretas unificadas.
                </div>`;
        } else {
            containerAvulsos.innerHTML = avulsosLivres.map(sr => {
                const origem = encontrarEngateOrigemDaPlacaReserva(sr.placa);
                return `
                    <div class="bg-slate-800/70 border ${origem ? 'border-purple-500/50' : 'border-slate-700'} hover:border-sky-500/50 rounded-lg p-3 flex flex-col justify-between gap-2.5 transition">
                        <div class="flex items-start justify-between gap-2">
                            <div>
                                <div class="text-sm font-extrabold text-white tracking-wide">${sr.placa}</div>
                                <div class="text-[11px] text-amber-300 font-semibold">${sr.numero_go ? 'GO/RMT: ' + sr.numero_go : 'Sem GO/RMT'}</div>
                                ${sr.marca_modelo ? `<div class="text-[10px] text-slate-400 truncate max-w-[150px]">${sr.marca_modelo}</div>` : ''}
                            </div>
                            <button onclick="window.rastrearPlacaCompartimento('${sr.placa}')" class="px-2.5 py-1.5 rounded bg-slate-900 hover:bg-slate-700 border border-slate-600 text-sky-400 text-xs" title="Ver histórico desta placa">
                                <i class="fas fa-history"></i>
                            </button>
                        </div>
                        ${origem ? `
                            <button onclick="window.reengatarCompartimentoOriginal('${origem.engate.id}', ${origem.slot}, '${sr.placa}')" class="w-full py-1.5 rounded bg-emerald-600/25 hover:bg-emerald-600/40 border border-emerald-500/50 text-emerald-300 text-xs font-bold transition flex items-center justify-center gap-1.5">
                                <i class="fas fa-undo-alt"></i> Voltar ao GO ${origem.numero_go}
                            </button>
                        ` : ''}
                    </div>
                `;
            }).join('');
        }
    }

    // NOVA ABA: DISPONÍVEIS (CAVALOS E CARRETAS) COM VALIDAÇÃO DE AET PRINCIPAL
    function renderizarDisponiveisAet() {
        const tbodyCav = document.getElementById('tabelaCavalosDisponiveis');
        const tbodyCar = document.getElementById('tabelaCarretasDisponiveis');
        const contCav = document.getElementById('contadorCavalosDisp');
        const contCar = document.getElementById('contadorCarretasDisp');
        if (!tbodyCav || !tbodyCar) return;

        const termo = normalizarTexto(document.getElementById('filtroBuscaEngate')?.value);
        const { cavalosUsados, unificadasUsadas } = obterPlacasEmUso();

        // 1. Cavalos Disponíveis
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
            tbodyCav.innerHTML = `<tr><td colspan="5" class="py-6 text-center text-slate-400">Nenhum cavalo mecânico disponível no momento.</td></tr>`;
        } else {
            tbodyCav.innerHTML = cavalosLivres.map(c => {
                const aetFed = verificarAetCavalo(c.placa, 'FEDERAL');
                const aetEst = verificarAetCavalo(c.placa, 'ESTADUAL');
                return `
                    <tr class="hover:bg-slate-800/60 transition">
                        <td class="py-3 px-4 font-extrabold text-sky-300 tracking-wide">${c.placa}</td>
                        <td class="py-3 px-4 font-semibold text-white">${c.apelido || '-'}</td>
                        <td class="py-3 px-4 text-xs text-slate-300">${c.marca_modelo || '-'}</td>
                        <td class="py-3 px-4 text-center">${renderizarSeloAet(aetFed)}</td>
                        <td class="py-3 px-4 text-center">${renderizarSeloAet(aetEst)}</td>
                    </tr>`;
            }).join('');
        }

        // 2. Carretas Unificadas Disponíveis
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
            tbodyCar.innerHTML = `<tr><td colspan="6" class="py-6 text-center text-slate-400">Nenhuma carreta unificada disponível no momento.</td></tr>`;
        } else {
            tbodyCar.innerHTML = carretasLivres.map(u => {
                const aetFed = verificarAetCarreta(u, 'FEDERAL');
                const aetEst = verificarAetCarreta(u, 'ESTADUAL');
                return `
                    <tr class="hover:bg-slate-800/60 transition">
                        <td class="py-3 px-4 font-extrabold text-amber-300">${u.numero_go}</td>
                        <td class="py-3 px-4 font-bold text-white">${u.placa_1 || '-'}</td>
                        <td class="py-3 px-4 font-bold text-white">${u.placa_2 || '-'}</td>
                        <td class="py-3 px-4 font-bold text-white">${u.placa_3 || '-'}</td>
                        <td class="py-3 px-4 text-center">${renderizarSeloAet(aetFed)}</td>
                        <td class="py-3 px-4 text-center">${renderizarSeloAet(aetEst)}</td>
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

        const filtradas = listaCarretasUnificadas.filter(c => {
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
            const emUso = unificadasUsadas.has(String(c.id));
            const badge = emUso
                ? `<span class="px-2.5 py-1 rounded-full text-xs font-bold bg-sky-500/20 text-sky-300 border border-sky-500/30">ENGATADA</span>`
                : `<span class="px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">DISPONÍVEL</span>`;

            return `
                <tr class="hover:bg-slate-800/60 transition">
                    <td class="py-3 px-4 font-extrabold text-amber-300">${c.numero_go}</td>
                    <td class="py-3 px-4">${linkPlaca(c.placa_1)}</td>
                    <td class="py-3 px-4">${linkPlaca(c.placa_2)}</td>
                    <td class="py-3 px-4">${linkPlaca(c.placa_3)}</td>
                    <td class="py-3 px-4">${badge}</td>
                    <td class="py-3 px-4 text-right space-x-2">
                        <button onclick="window.abrirModalEditarCarretaUnificada('${c.id}')" class="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 border border-slate-600 text-amber-300 text-xs" title="Editar ordem/placas">
                            <i class="fas fa-edit"></i>
                        </button>
                        <button onclick="window.excluirCarretaUnificada('${c.id}')" class="px-2.5 py-1 rounded bg-red-500/15 hover:bg-red-500/30 border border-red-500/30 text-red-300 text-xs" title="Remover">
                            <i class="fas fa-trash"></i>
                        </button>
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

    // ==================== 6. PREENCHIMENTO DE SELECTS DOS MODAIS ====================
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
            const livres = cavalosCadastrados.filter(c => !cavalosUsados.has(c.placa) || c.placa === cavaloAtual);
            selCav.innerHTML = '<option value="">Selecione o Cavalo Mecânico...</option>' +
                livres.map(c => `<option value="${c.placa}">${c.apelido ? c.apelido + ' - ' : ''}${c.placa}</option>`).join('');
        }

        const selUnif = document.getElementById('selectCarretaUnificadaEngate');
        if (selUnif) {
            const livresUnif = listaCarretasUnificadas.filter(u =>
                !unificadasUsadas.has(String(u.id)) || String(u.id) === String(carretaUnifAtualId)
            );
            selUnif.innerHTML = '<option value="">Selecione o GO / RMT...</option>' +
                livresUnif.map(u => `<option value="${u.id}">GO / RMT: ${u.numero_go}</option>`).join('');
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

    // ==================== 7. ARRASTAR E SOLTAR (DRAG & DROP) NOS CARDS DE UNIFICAÇÃO ====================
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

    // ==================== 8. FUNÇÕES GLOBAIS ====================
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
        document.getElementById('tituloModalUnificar').innerHTML = '<i class="fas fa-layer-group text-sky-400"></i> Unificar Carreta (3 Semirreboques)';
        document.getElementById('inputUnificarGO').value = '';
        document.getElementById('selectUnifPlaca1').value = '';
        document.getElementById('selectUnifPlaca2').value = '';
        document.getElementById('selectUnifPlaca3').value = '';
        document.getElementById('inputUnificarObs').value = '';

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
        if (!placa_1) return Swal.fire({ icon: 'warning', title: 'Atenção', text: 'Selecione pelo menos a 1ª placa.', background: '#0f172a', color: '#f8fafc' });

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

    window.excluirCarretaUnificada = async function (id) {
        if (operacaoEmAndamento) return;
        const c = listaCarretasUnificadas.find(x => String(x.id) === String(id));
        if (!c) return;

        const { isConfirmed } = await Swal.fire({
            title: `Remover carreta GO ${c.numero_go}?`,
            icon: 'warning',
            background: '#0f172a',
            color: '#f8fafc',
            showCancelButton: true,
            confirmButtonText: 'Sim, Remover',
            cancelButtonText: 'Cancelar',
            confirmButtonColor: '#dc2626'
        });
        if (!isConfirmed) return;

        const sb = getSupabaseClient();
        operacaoEmAndamento = true;
        try {
            const { error } = await sb.from('frota_carretas_unificadas').update({ ativo: false }).eq('id', id);
            if (error) throw error;
            await carregarDadosModulo();
        } catch (err) {
            Swal.fire({ icon: 'error', title: 'Erro', text: tratarErroBanco(err), background: '#0f172a', color: '#f8fafc' });
        } finally {
            operacaoEmAndamento = false;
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
            return;
        }
        const unif = listaCarretasUnificadas.find(u => String(u.id) === String(idUnif));
        if (!unif) {
            atualizarPreviewCompartimentosModal('', '', '');
            return;
        }
        atualizarPreviewCompartimentosModal(unif.placa_1, unif.placa_2, unif.placa_3);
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
        const podeVirarBitrem = qtdAntes === 3;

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

                    ${podeVirarBitrem ? `
                        <label style="background:#2e1065; border:1px solid #a855f7; border-radius:10px; padding:12px;" class="flex items-start gap-3 cursor-pointer">
                            <input type="checkbox" id="swalVirarBitrem" checked class="mt-1 w-4 h-4 accent-purple-500">
                            <div>
                                <span style="color:#e9d5ff; font-weight:800; display:block;">Virar BITREM?</span>
                                <span style="color:#cbd5e1; font-size:12px; display:block; margin-top:2px;">
                                    O conjunto passará a operar como <strong style="color:#ffffff">BITREM</strong> (2 compartimentos). A placa <strong style="color:#fbbf24">${placaCarreta}</strong> ficará reservada e poderá voltar somente para este mesmo GO/RMT (${item.numero_go || '-'}).
                                </span>
                            </div>
                        </label>
                    ` : ''}

                    <div>
                        <label style="color:#94a3b8; font-size:11px; font-weight:700; text-transform:uppercase; display:block; margin-bottom:4px;">Motivo do desengate (opcional)</label>
                        <input id="swalMotivoDesengate" type="text" placeholder="Ex: Conversão para Bitrem, manutenção..." style="width:100%; padding:10px 12px; border-radius:8px; background:#1e293b; border:1px solid #475569; color:#ffffff; font-size:13px;">
                    </div>
                </div>
            `,
            icon: 'warning',
            showCancelButton: true,
            confirmButtonText: 'Confirmar Desengate',
            cancelButtonText: 'Cancelar',
            confirmButtonColor: '#dc2626',
            cancelButtonColor: '#475569',
            preConfirm: () => {
                return {
                    virarBitrem: podeVirarBitrem ? !!document.getElementById('swalVirarBitrem')?.checked : false,
                    motivo: (document.getElementById('swalMotivoDesengate')?.value || '').trim()
                };
            }
        });
        if (!isConfirmed) return;

        const virarBitrem = formValues?.virarBitrem || false;
        const motivo = formValues?.motivo || '';

        const sb = getSupabaseClient();
        operacaoEmAndamento = true;
        try {
            const novoComp1 = numeroSlot === 1 ? null : item.compartimento_1;
            const novoComp2 = numeroSlot === 2 ? null : item.compartimento_2;
            const novoComp3 = numeroSlot === 3 ? null : item.compartimento_3;
            const qtdRestante = [novoComp1, novoComp2, novoComp3].filter(Boolean).length;
            const ficouVazio = qtdRestante === 0;
            const novaModalidade = virarBitrem || qtdRestante === 2 ? 'BITREM' : (qtdRestante >= 3 ? 'TRITREM' : 'SIMPLES');

            const { error } = await sb.from('frota_engates').update({
                [campo]: null,
                modalidade: novaModalidade,
                status: ficouVazio ? 'DESENGATADO' : 'ENGATADO',
                observacao: limparTagModalidadeObs(item.observacao),
                updated_at: new Date().toISOString()
            }).eq('id', id);
            if (error) throw error;

            const motivoCompleto = virarBitrem
                ? `Convertido para BITREM${motivo ? ' — ' + motivo : ''}`
                : (motivo || `Desengate individual do ${numeroSlot}º compartimento`);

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
                acao: ficouVazio ? 'DESENGATE_TOTAL' : 'DESENGATE_PARCIAL',
                cavalo_placa: item.cavalo_placa,
                numero_go: item.numero_go,
                modalidade: novaModalidade,
                compartimento_1: novoComp1,
                compartimento_2: novoComp2,
                compartimento_3: novoComp3,
                detalhe: `Desengatado Comp. ${numeroSlot} (${placaCarreta}) — ${motivoCompleto}`
            });

            Swal.fire({
                icon: 'success',
                title: virarBitrem ? 'Convertido para BITREM!' : 'Desengatado!',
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

    // REENGATAR PLACA ORIGINAL DE VOLTA AO CONJUNTO (MESMO GO / RMT -> VOLTAR PARA TRITREM)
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
            const novaModalidade = qtdNova >= 3 ? 'TRITREM' : (qtdNova === 2 ? 'BITREM' : 'SIMPLES');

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
            text: 'O cavalo e os semirreboques acoplados ficarão disponíveis.',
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

        const sb = getSupabaseClient();
        operacaoEmAndamento = true;
        try {
            const { error } = await sb.from('frota_engates').update({
                status: 'DESENGATADO',
                updated_at: new Date().toISOString()
            }).eq('id', id);
            if (error) throw error;

            const logsComp = [];
            [item.compartimento_1, item.compartimento_2, item.compartimento_3].forEach((placa, idx) => {
                if (placa) {
                    logsComp.push({
                        engate_id: id,
                        placa_compartimento: placa,
                        posicao_compartimento: idx + 1,
                        acao: 'DESENGATE',
                        cavalo_placa: item.cavalo_placa,
                        numero_go: item.numero_go,
                        motivo: motivo || 'Desengate total do conjunto'
                    });
                }
            });

            await registrarLogsCompartimentos(logsComp);
            await registrarHistoricoGeral({
                acao: 'DESENGATE_TOTAL',
                cavalo_placa: item.cavalo_placa,
                numero_go: item.numero_go,
                modalidade: detectarModalidadeConjunto(item),
                compartimento_1: item.compartimento_1,
                compartimento_2: item.compartimento_2,
                compartimento_3: item.compartimento_3,
                detalhe: motivo || 'Desengate total do conjunto'
            });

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

        const dadosAtivos = listaEngatesAtivos.map(i => ({
            'Frota Cavalo': obterFrotaCavalo(i.cavalo_placa) || '',
            'Cavalo Mecânico': i.cavalo_placa || '',
            'Modalidade': detectarModalidadeConjunto(i),
            'GO / RMT': i.numero_go || '',
            '1º Compartimento': i.compartimento_1 || '',
            '2º Compartimento': i.compartimento_2 || '',
            '3º Compartimento': i.compartimento_3 || '',
            'Data Engate': formatarDataHora(i.data_engate),
            'Responsável': i.usuario_responsavel || '',
            'Observação': limparTagModalidadeObs(i.observacao) || ''
        }));

        const dadosUnif = listaCarretasUnificadas.map(c => ({
            'GO / RMT': c.numero_go || '',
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