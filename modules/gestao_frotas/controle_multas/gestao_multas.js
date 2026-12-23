// ==================== modules/gestao_frotas/controle_multas/gestao_multas.js ====================
(function () {
    'use strict';

    const LS_EMAIL_RH = 'sgc_multas_email_rh';

    const state = {
        multas: [],
        filtradas: [],
        filiais: [],
        mapaFiliais: {},
        responsaveis: [],
        abaAtiva: 'pendentes_gestor',
        rhMultaRefId: null
    };

    const STATUS_COBRANCA_CFG = {
        NAO_COBRADO:       { label: 'Não Cobrado',       cls: 'bg-rose-500/20 text-rose-300 border-rose-500/40' },
        TERMO_ENVIADO:     { label: 'Termo Emitido',     cls: 'bg-amber-500/20 text-amber-300 border-amber-500/40' },
        EM_DESCONTO_FOLHA: { label: 'Em Desconto Folha', cls: 'bg-sky-500/20 text-sky-300 border-sky-500/40' },
        QUITADO:           { label: 'Quitado',           cls: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40' },
        ISENTO_EMPRESA:    { label: 'Custo Empresa',     cls: 'bg-slate-600/30 text-slate-300 border-slate-500/40' }
    };

    const getP = () => window.MultasParser;
    const getSb = () => window.supabaseClient || null;
    const getFilialUsuario = () => {
        const fid = window.currentUser?.filial_id;
        return (fid && fid !== 'CENTRAL') ? parseInt(fid, 10) : null;
    };
    const getUsuarioNome = () => window.currentUser?.nome || window.currentUser?.username || 'Sistema';

    const isPeso = (m) => Boolean(m?.eh_excesso_peso || m?.status_tratativa === 'DESCONSIDERADA_PESO');
    const isCancelada = (m) => m?.status_tratativa === 'CANCELADA_DEFERIDA';
    const isValidaOperacao = (m) => !isPeso(m) && !isCancelada(m);
    const isAguardandoCobranca = (m) => isValidaOperacao(m) && Boolean(m.condutor_nome) && !m.aprovado_gestor_por && m.status_cobranca !== 'QUITADO' && m.status_cobranca !== 'ISENTO_EMPRESA';
    const isEmCobranca = (m) => isValidaOperacao(m) && (m.status_cobranca === 'TERMO_ENVIADO' || m.status_cobranca === 'EM_DESCONTO_FOLHA');
    const isQuitadaOuIsenta = (m) => !isCancelada(m) && (m.status_cobranca === 'QUITADO' || m.status_cobranca === 'ISENTO_EMPRESA' || isPeso(m));

    function setVal(id, val) { const el = document.getElementById(id); if (el) el.value = val ?? ''; }
    function getVal(id) { const el = document.getElementById(id); return el ? el.value.trim() : ''; }

    function notificar(titulo, texto, icone = 'success') {
        if (window.Swal) window.Swal.fire({ title: titulo, text: texto, icon: icone, background: '#0f172a', color: '#f8fafc' });
        else alert(`${titulo}: ${texto}`);
    }

    async function abrirPdfUrl(url, titulo = 'Notificação de Multa (PDF)') {
        const P = getP();
        if (P?.abrirVisualizadorPdf) return P.abrirVisualizadorPdf(url, titulo);
        if (!url) return notificar('Sem PDF', 'Esta multa não possui PDF anexado.', 'info');
        window.open(url, '_blank');
    }

    if (!window.__gmKeyBound) {
        window.__gmKeyBound = true;
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') fecharModalSinalizarRH();
        });
    }

    // ==================== CARREGAMENTO ====================
    async function carregarFiliais() {
        const sb = getSb();
        const P = getP();
        if (!sb || !P) return;
        try {
            const { data: filiais } = await sb.from('filiais').select('id, nome').order('nome');
            state.filiais = filiais || [];
            state.mapaFiliais = {};
            state.filiais.forEach(f => { state.mapaFiliais[f.id] = f.nome; });

            const sel = document.getElementById('gmFiltroFilial');
            if (sel) {
                sel.innerHTML = '<option value="">Todas as Filiais</option>' +
                    state.filiais.map(f => `<option value="${f.id}">${P.escHtml(f.nome)}</option>`).join('');
            }
        } catch (err) {
            console.warn('[Gestão Multas] Aviso ao carregar filiais:', err);
        }
    }

    async function carregarResponsaveis() {
        const sb = getSb();
        if (!sb) return;
        try {
            let query = sb
                .from('responsaveis_setor')
                .select('id, nome_responsavel, cargo, filial_id, status, setores(nome)')
                .eq('status', 'Ativo')
                .order('nome_responsavel', { ascending: true });

            const filialUser = getFilialUsuario();
            if (filialUser) {
                query = query.or(`filial_id.eq.${filialUser},filial_id.is.null`);
            }

            const { data, error } = await query;
            if (error) throw error;
            state.responsaveis = data || [];
        } catch (err) {
            console.warn('[Gestão Multas] Aviso ao carregar gestores e responsáveis:', err);
            state.responsaveis = [];
        }
    }

    function montarOptionsGestores(filialId = null, gestorAtual = '') {
        const P = getP();
        const lista = [...(state.responsaveis || [])];

        lista.sort((a, b) => {
            const aMesma = filialId && Number(a.filial_id) === Number(filialId) ? 0 : 1;
            const bMesma = filialId && Number(b.filial_id) === Number(filialId) ? 0 : 1;
            if (aMesma !== bMesma) return aMesma - bMesma;
            return String(a.nome_responsavel || '').localeCompare(String(b.nome_responsavel || ''), 'pt-BR');
        });

        const alvo = String(gestorAtual || '').trim().toUpperCase();
        const userAtual = String(getUsuarioNome() || '').trim();
        let encontrouSelecionado = false;

        let html = '<option value="">Selecione o Gestor do Setor...</option>';

        lista.forEach(r => {
            const nome = String(r.nome_responsavel || '').trim();
            if (!nome) return;
            const cargo = r.cargo ? ` — ${r.cargo}` : '';
            const setor = r.setores?.nome ? ` (${r.setores.nome})` : '';
            const filialTag = r.filial_id ? (state.mapaFiliais[r.filial_id] ? ` [${state.mapaFiliais[r.filial_id]}]` : '') : ' [Matriz]';
            const sel = (alvo && nome.toUpperCase() === alvo) ? 'selected' : '';
            if (sel) encontrouSelecionado = true;
            html += `<option value="${P.escHtml(nome)}" ${sel}>${P.escHtml(nome + cargo + setor + filialTag)}</option>`;
        });

        if (!lista.length && userAtual) {
            html += `<option value="${P.escHtml(userAtual)}" selected>${P.escHtml(userAtual)} (Usuário Logado)</option>`;
        } else if (alvo && !encontrouSelecionado) {
            html += `<option value="${P.escHtml(gestorAtual)}" selected>${P.escHtml(gestorAtual)}</option>`;
        }

        return html;
    }

    async function carregarDados(forcarToast = false) {
        const sb = getSb();
        const P = getP();
        if (!sb || !P) return;

        const listaPend = document.getElementById('gmListaPendentes');
        if (listaPend && state.abaAtiva === 'pendentes_gestor') {
            listaPend.innerHTML = `<div class="gm-card p-10 text-center text-slate-400"><i class="fas fa-spinner fa-spin mr-2"></i> Carregando cobranças...</div>`;
        }

        try {
            let query = sb.from('frotas_multas').select('*').neq('pertence_operacao', false).order('created_at', { ascending: false });
            const filialUser = getFilialUsuario();
            if (filialUser) query = query.eq('filial_id', filialUser);

            const { data, error } = await query;
            if (error) throw error;
            state.multas = (data || []).filter(m => m.pertence_operacao !== false);
            aplicarFiltros();

            if (forcarToast && window.Swal) {
                window.Swal.fire({ toast: true, position: 'top-end', icon: 'success', title: 'Gestão de Multas atualizada', showConfirmButton: false, timer: 1500, background: '#0f172a', color: '#f8fafc' });
            }
        } catch (err) {
            if (listaPend) listaPend.innerHTML = `<div class="gm-card p-8 text-center text-rose-400">${P.escHtml(err.message)}</div>`;
        }
    }

    // ==================== FILTROS, KPIs E ABAS ====================
    function aplicarFiltros() {
        const busca = getVal('gmFiltroBusca').toUpperCase();
        const filial = getVal('gmFiltroFilial');
        const cobranca = getVal('gmFiltroCobranca');
        const dtIni = getVal('gmFiltroDataInicio');
        const dtFim = getVal('gmFiltroDataFim');

        const base = state.multas.filter(m => {
            if (m.pertence_operacao === false) return false;
            if (filial && String(m.filial_id || '') !== String(filial)) return false;
            if (cobranca && m.status_cobranca !== cobranca) return false;
            if (dtIni && m.data_infracao && m.data_infracao < dtIni) return false;
            if (dtFim && m.data_infracao && m.data_infracao > dtFim) return false;
            if (busca) {
                const alvo = [
                    m.condutor_nome, m.condutor_doc, m.numero_ait, m.placa,
                    m.marca_modelo, m.codigo_infracao, m.descricao_infracao, m.aprovado_gestor_por
                ].join(' ').toUpperCase();
                if (!alvo.includes(busca)) return false;
            }
            return true;
        });

        atualizarKPIsEBadges(base);

        let lista = [];
        if (state.abaAtiva === 'pendentes_gestor') lista = base.filter(isAguardandoCobranca);
        else if (state.abaAtiva === 'em_cobranca') lista = base.filter(isEmCobranca);
        else if (state.abaAtiva === 'quitadas') lista = base.filter(isQuitadaOuIsenta);
        else lista = base;

        state.filtradas = lista;

        if (state.abaAtiva === 'pendentes_gestor') renderizarPendentesPorCondutor(lista);
        else if (state.abaAtiva === 'indicadores') renderizarIndicadores(base);
        else renderizarTabela(lista);
    }

    function atualizarKPIsEBadges(base) {
        const P = getP();
        const aguardando = base.filter(isAguardandoCobranca);
        const emCobranca = base.filter(isEmCobranca);
        const quitadas = base.filter(m => !isCancelada(m) && m.status_cobranca === 'QUITADO');
        const quitadasEIsentas = base.filter(isQuitadaOuIsenta);
        const custoEmpresa = base.filter(m => !isCancelada(m) && (m.status_cobranca === 'ISENTO_EMPRESA' || isPeso(m)));
        const validas = base.filter(m => !isCancelada(m));

        const soma = (arr) => arr.reduce((acc, x) => acc + Number(x.valor_multa || 0), 0);
        const setTxt = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };

        setTxt('gmKpiAguardQtd', aguardando.length);
        setTxt('gmKpiAguardVal', P.fmtMoeda(soma(aguardando)));

        setTxt('gmKpiCobrancaQtd', emCobranca.length);
        setTxt('gmKpiCobrancaVal', P.fmtMoeda(soma(emCobranca)));

        setTxt('gmKpiQuitadoQtd', quitadas.length);
        setTxt('gmKpiQuitadoVal', P.fmtMoeda(soma(quitadas)));

        setTxt('gmKpiTotalQtd', validas.length);
        setTxt('gmKpiTotalVal', P.fmtMoeda(soma(validas)));
        setTxt('gmKpiTotalSub', `Custo Empresa / Peso: ${custoEmpresa.length} (${P.fmtMoeda(soma(custoEmpresa))})`);

        setTxt('gmBadgePendentes', aguardando.length);
        setTxt('gmBadgeCobranca', emCobranca.length);
        setTxt('gmBadgeQuitadas', quitadasEIsentas.length);
    }

    function mudarAba(aba) {
        state.abaAtiva = aba;
        document.querySelectorAll('#gmAbasContainer .gm-aba-btn').forEach(btn => {
            btn.classList.toggle('gm-tab-active', btn.dataset.aba === aba);
        });
        document.getElementById('gmSecaoPendentes')?.classList.toggle('hidden', aba !== 'pendentes_gestor');
        document.getElementById('gmSecaoTabela')?.classList.toggle('hidden', aba !== 'em_cobranca' && aba !== 'quitadas');
        document.getElementById('gmSecaoIndicadores')?.classList.toggle('hidden', aba !== 'indicadores');
        aplicarFiltros();
    }

    function limparFiltros() {
        ['gmFiltroBusca', 'gmFiltroFilial', 'gmFiltroCobranca', 'gmFiltroDataInicio', 'gmFiltroDataFim']
            .forEach(id => setVal(id, ''));
        aplicarFiltros();
    }

    // ==================== ABA 1: SOLICITAR COBRANÇA (AGRUPADO POR CONDUTOR) ====================
    function renderizarPendentesPorCondutor(lista) {
        const container = document.getElementById('gmListaPendentes');
        const P = getP();
        if (!container || !P) return;

        if (!lista.length) {
            container.innerHTML = `
                <div class="gm-card p-10 text-center text-slate-400">
                    <i class="fas fa-check-circle text-3xl text-emerald-500/60 mb-2 block"></i>
                    <div class="text-sm font-bold text-slate-200">Nenhuma multa aguardando solicitação de cobrança.</div>
                    <p class="text-xs mt-1">Assim que o Controlador de Tráfego reconhecer o condutor em <b>Controle de Multas</b>, os registros aparecerão agrupados aqui.</p>
                </div>`;
            return;
        }

        const grupos = {};
        lista.forEach(m => {
            const k = m.condutor_nome || 'SEM NOME';
            if (!grupos[k]) grupos[k] = { nome: k, cpf: m.condutor_doc || '', multas: [], total: 0, pontos: 0 };
            grupos[k].multas.push(m);
            grupos[k].total += Number(m.valor_multa || 0);
            grupos[k].pontos += Number(m.pontos || 0);
        });

        const ordenados = Object.values(grupos).sort((a, b) => b.total - a.total);
        container.innerHTML = ordenados.map(g => {
            const nomeArg = P.escHtml(g.nome).replace(/'/g, "\\'");
            const rows = g.multas.map(m => `
                <tr class="hover:bg-slate-800/40">
                    <td class="py-2.5 px-3 font-bold text-white">${P.escHtml(m.numero_ait)}</td>
                    <td class="py-2.5 px-3 font-bold text-amber-300">${P.escHtml(m.placa)} <span class="text-[10px] text-slate-400 block">${P.escHtml(state.mapaFiliais[m.filial_id] || '')}</span></td>
                    <td class="py-2.5 px-3 text-slate-300 whitespace-nowrap">${P.fmtDataBR(m.data_infracao)} ${P.escHtml(m.hora_infracao || '')}</td>
                    <td class="py-2.5 px-3 text-slate-300">[${P.escHtml(m.codigo_infracao || '-')}] ${P.escHtml((m.descricao_infracao || '-').slice(0, 62))}</td>
                    <td class="py-2.5 px-3 text-center text-amber-300 font-bold">${m.pontos || 0}</td>
                    <td class="py-2.5 px-3 text-right font-extrabold text-white whitespace-nowrap">${P.fmtMoeda(m.valor_multa)}</td>
                    <td class="py-2.5 px-3 text-center whitespace-nowrap">
                        <div class="flex items-center justify-center gap-1">
                            <button type="button" onclick="window.GestaoMultasCtrl.aprovarIndividual(${m.id})" title="Aprovar e Emitir Desconto desta multa" class="px-2 py-1 rounded-lg bg-emerald-600/25 hover:bg-emerald-600 text-emerald-300 hover:text-white text-[11px] font-bold cursor-pointer transition"><i class="fas fa-hand-holding-usd"></i></button>
                            <button type="button" onclick="window.GestaoMultasCtrl.isentarEmpresa(${m.id})" title="Marcar como Custo Empresa (Isentar Motorista)" class="px-2 py-1 rounded-lg bg-slate-700 hover:bg-slate-600 text-slate-300 hover:text-white text-[11px] font-bold cursor-pointer transition"><i class="fas fa-building"></i></button>
                            ${m.pdf_url ? `<button type="button" onclick="window.GestaoMultasCtrl.abrirPdf(${m.id})" title="Ver PDF" class="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] cursor-pointer"><i class="fas fa-file-pdf"></i></button>` : ''}
                        </div>
                    </td>
                </tr>`).join('');

            return `
                <div class="gm-card overflow-hidden">
                    <div class="p-4 bg-slate-950/80 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
                        <div>
                            <div class="text-base font-extrabold text-white flex items-center gap-2 flex-wrap">
                                <i class="fas fa-user-tie text-emerald-400"></i> ${P.escHtml(g.nome)}
                                <span class="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 text-[11px] font-bold">${g.multas.length} multa(s)</span>
                            </div>
                            <div class="text-xs text-slate-400 mt-0.5">${g.cpf ? 'CPF: ' + P.escHtml(g.cpf) : 'CPF não informado'} • Total Pontos: <b class="text-amber-300">${g.pontos} pts</b></div>
                        </div>
                        <div class="flex items-center gap-3 flex-wrap">
                            <div class="text-right">
                                <div class="text-[10px] uppercase text-slate-400 font-bold">Total Valor Cheio</div>
                                <div class="text-xl font-black text-emerald-400">${P.fmtMoeda(g.total)}</div>
                            </div>
                            <button type="button" onclick="window.GestaoMultasCtrl.aprovarLoteCondutor('${nomeArg}')" class="gm-btn gm-btn-emerald">
                                <i class="fas fa-check-double"></i> Solicitar Cobrança (${g.multas.length}) & Emitir Termo
                            </button>
                        </div>
                    </div>
                    <div class="gm-table-wrap">
                        <table class="w-full text-left border-collapse text-xs">
                            <thead class="bg-slate-900/70 text-slate-400 uppercase text-[10px] border-b border-slate-800">
                                <tr>
                                    <th class="py-2 px-3">AIT</th>
                                    <th class="py-2 px-3">Placa / Filial</th>
                                    <th class="py-2 px-3">Data Ocorrido</th>
                                    <th class="py-2 px-3">Infração</th>
                                    <th class="py-2 px-3 text-center">Pts</th>
                                    <th class="py-2 px-3 text-right">Valor Cheio</th>
                                    <th class="py-2 px-3 text-center">Ações</th>
                                </tr>
                            </thead>
                            <tbody class="divide-y divide-slate-800/70">${rows}</tbody>
                        </table>
                    </div>
                </div>`;
        }).join('');
    }

    // ==================== ABA 2 & 3: TABELA EM COBRANÇA / QUITADAS ====================
    function renderizarTabela(lista) {
        const tbody = document.getElementById('gmTabelaBody');
        const P = getP();
        if (!tbody || !P) return;

        if (!lista.length) {
            tbody.innerHTML = `<tr><td colspan="8" class="p-12 text-center text-slate-400"><i class="fas fa-inbox text-2xl mb-2 block text-slate-600"></i>Nenhum registro encontrado nesta aba.</td></tr>`;
            return;
        }

        tbody.innerHTML = lista.map(m => {
            const peso = isPeso(m);
            const cob = peso
                ? { label: 'Excesso de Peso', cls: 'bg-purple-500/20 text-purple-300 border-purple-500/40' }
                : (STATUS_COBRANCA_CFG[m.status_cobranca] || STATUS_COBRANCA_CFG.NAO_COBRADO);
            const parc = Math.max(1, parseInt(m.parcelas_cobranca || 1, 10));
            const valParc = Number(m.valor_multa || 0) / parc;

            return `
                <tr class="hover:bg-slate-800/50 transition">
                    <td class="p-3 align-top">
                        <div class="font-bold text-white">${P.escHtml(m.condutor_nome || (peso ? 'Excesso de Peso (Empresa)' : 'Não identificado'))}</div>
                        ${m.condutor_doc ? `<div class="text-[10px] text-slate-400">CPF: ${P.escHtml(m.condutor_doc)}</div>` : ''}
                    </td>
                    <td class="p-3 align-top">
                        <div class="font-extrabold text-white">${P.escHtml(m.numero_ait)}</div>
                        <div class="text-[11px] font-bold text-amber-300 mt-0.5">${P.escHtml(m.placa)}</div>
                        <div class="text-[10px] text-slate-400">${P.escHtml(state.mapaFiliais[m.filial_id] || 'Sem filial')}</div>
                    </td>
                    <td class="p-3 align-top whitespace-nowrap">
                        <div class="font-bold text-slate-200">${P.fmtDataBR(m.data_infracao)}</div>
                        <div class="text-[10px] text-slate-400">${P.escHtml(m.hora_infracao || '-')}</div>
                    </td>
                    <td class="p-3 align-top max-w-xs">
                        <div class="font-semibold text-slate-200">[${P.escHtml(m.codigo_infracao || '-')}] ${P.escHtml((m.descricao_infracao || '-').slice(0, 60))}</div>
                        <div class="text-[10px] text-amber-400 mt-0.5">${m.pontos || 0} pts</div>
                    </td>
                    <td class="p-3 align-top text-right whitespace-nowrap">
                        <div class="font-extrabold text-white text-sm">${P.fmtMoeda(m.valor_multa)}</div>
                        ${!peso && m.status_cobranca !== 'ISENTO_EMPRESA' ? `<div class="text-[10px] text-sky-300 font-bold">${parc}x de ${P.fmtMoeda(valParc)}</div>` : ''}
                    </td>
                    <td class="p-3 align-top">
                        <div class="text-xs text-slate-200 font-semibold">${P.escHtml(m.mes_inicio_desconto || '-')}</div>
                        ${m.aprovado_gestor_por ? `<div class="text-[10px] text-emerald-400 mt-0.5">Gestor: ${P.escHtml(m.aprovado_gestor_por)}</div>` : ''}
                    </td>
                    <td class="p-3 align-top text-center">
                        <span class="inline-block px-2.5 py-1 rounded-full border text-[11px] font-bold ${cob.cls}">${cob.label}</span>
                        ${!peso && m.condutor_nome && m.status_cobranca !== 'ISENTO_EMPRESA' ? (
                            m.termo_assinado_url
                                ? `<div class="mt-1"><span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-[10px] font-bold"><i class="fas fa-check-circle"></i> Termo Assinado</span></div>`
                                : `<div class="mt-1"><span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/10 border border-amber-500/30 text-amber-300 text-[10px] font-semibold"><i class="fas fa-clock"></i> Sem Assinatura</span></div>`
                        ) : ''}
                    </td>
                    <td class="p-3 align-top text-center whitespace-nowrap">
                        <div class="flex items-center justify-center gap-1">
                            ${!peso && m.condutor_nome && m.status_cobranca !== 'ISENTO_EMPRESA' ? `<button type="button" onclick="window.GestaoMultasCtrl.anexarTermoAssinado(${m.id})" title="${m.termo_assinado_url ? 'Substituir Termo Assinado' : 'Anexar Termo Assinado (Evidência)'}" class="w-8 h-8 rounded-lg ${m.termo_assinado_url ? 'bg-slate-700 hover:bg-emerald-600 text-emerald-300 hover:text-white' : 'bg-emerald-500/20 hover:bg-emerald-500 text-emerald-300 hover:text-white'} cursor-pointer"><i class="fas fa-upload"></i></button>` : ''}
                            ${m.termo_assinado_url ? `<button type="button" onclick="window.GestaoMultasCtrl.verTermoAssinado(${m.id})" title="Ver Evidência (Termo Assinado)" class="w-8 h-8 rounded-lg bg-emerald-600/25 hover:bg-emerald-600 text-emerald-300 hover:text-white cursor-pointer"><i class="fas fa-file-signature"></i></button>` : ''}
                            ${!peso && m.condutor_nome ? `<button type="button" onclick="window.GestaoMultasCtrl.abrirModalSinalizarRH(${m.id})" title="Sinalizar RH por E-mail / Gerar PDF" class="w-8 h-8 rounded-lg bg-sky-500/20 hover:bg-sky-500 text-sky-300 hover:text-white cursor-pointer"><i class="fas fa-envelope"></i></button>` : ''}
                            ${!peso && m.condutor_nome ? `<button type="button" onclick="window.GestaoMultasCtrl.imprimirTermo(${m.id})" title="Emitir / Reimprimir Termo de Desconto" class="w-8 h-8 rounded-lg bg-indigo-500/20 hover:bg-indigo-500 text-indigo-300 hover:text-white cursor-pointer"><i class="fas fa-print"></i></button>` : ''}
                            ${m.status_cobranca === 'TERMO_ENVIADO' ? `<button type="button" onclick="window.GestaoMultasCtrl.atualizarStatusCobranca(${m.id}, 'EM_DESCONTO_FOLHA')" title="Enviar para Desconto em Folha" class="w-8 h-8 rounded-lg bg-amber-500/20 hover:bg-amber-500 text-amber-300 hover:text-slate-950 cursor-pointer"><i class="fas fa-file-invoice-dollar"></i></button>` : ''}
                            ${(m.status_cobranca === 'TERMO_ENVIADO' || m.status_cobranca === 'EM_DESCONTO_FOLHA') ? `<button type="button" onclick="window.GestaoMultasCtrl.atualizarStatusCobranca(${m.id}, 'QUITADO')" title="Marcar como Quitado" class="w-8 h-8 rounded-lg bg-emerald-500/20 hover:bg-emerald-500 text-emerald-300 hover:text-white cursor-pointer"><i class="fas fa-check-double"></i></button>` : ''}
                            ${m.pdf_url ? `<button type="button" onclick="window.GestaoMultasCtrl.abrirPdf(${m.id})" title="Ver PDF da Multa" class="w-8 h-8 rounded-lg bg-slate-700 hover:bg-slate-600 text-white cursor-pointer"><i class="fas fa-file-pdf"></i></button>` : ''}
                        </div>
                    </td>
                </tr>`;
        }).join('');
    }

    // ==================== ABA 4: INDICADORES & RANKINGS ====================
    function renderizarIndicadores(base) {
        const P = getP();
        const validas = base.filter(m => !isCancelada(m));
        const operacionais = validas.filter(m => !isPeso(m));
        const totalGeral = validas.reduce((acc, x) => acc + Number(x.valor_multa || 0), 0) || 1;

        const agrupar = (arr, chaveFn, extraFn) => {
            const mapa = {};
            arr.forEach(m => {
                const k = chaveFn(m);
                if (!mapa[k]) mapa[k] = { chave: k, qtd: 0, total: 0, pts: 0, extra: extraFn ? extraFn(m) : '' };
                mapa[k].qtd++;
                mapa[k].total += Number(m.valor_multa || 0);
                mapa[k].pts += Number(m.pontos || 0);
            });
            return Object.values(mapa).sort((a, b) => b.total - a.total);
        };

        const fill = (id, rows, cols) => {
            const el = document.getElementById(id);
            if (el) el.innerHTML = rows.length ? rows.join('') : `<tr><td colspan="${cols}" class="py-4 text-center text-slate-500">Sem dados</td></tr>`;
        };

        fill('gmIndMotoristas', agrupar(operacionais, m => m.condutor_nome || 'NÃO IDENTIFICADO').map(r => `
            <tr>
                <td class="py-2 font-bold ${r.chave === 'NÃO IDENTIFICADO' ? 'text-rose-400' : 'text-white'}">${P.escHtml(r.chave)}</td>
                <td class="py-2 text-center">${r.qtd}</td>
                <td class="py-2 text-center text-amber-300 font-bold">${r.pts}</td>
                <td class="py-2 text-right font-bold text-emerald-400">${P.fmtMoeda(r.total)}</td>
            </tr>`), 4);

        fill('gmIndStatus', agrupar(validas, m => isPeso(m) ? 'EXCESSO_PESO' : (m.status_cobranca || 'NAO_COBRADO')).map(r => {
            const label = r.chave === 'EXCESSO_PESO' ? 'Excesso de Peso (Empresa)' : (STATUS_COBRANCA_CFG[r.chave]?.label || r.chave);
            const pct = ((r.total / totalGeral) * 100).toFixed(1);
            return `
                <tr>
                    <td class="py-2 font-bold text-slate-200">${P.escHtml(label)}</td>
                    <td class="py-2 text-center">${r.qtd}</td>
                    <td class="py-2 text-right font-bold text-white">${P.fmtMoeda(r.total)}</td>
                    <td class="py-2 text-right text-sky-400 font-bold">${pct}%</td>
                </tr>`;
        }), 4);

        fill('gmIndPlacas', agrupar(validas, m => m.placa || 'SEM PLACA', m => m.marca_modelo || '').map(r => `
            <tr>
                <td class="py-2"><b class="text-white">${P.escHtml(r.chave)}</b> <span class="text-slate-400 text-[11px]">${P.escHtml(r.extra)}</span></td>
                <td class="py-2 text-center">${r.qtd}</td>
                <td class="py-2 text-right font-bold text-amber-400">${P.fmtMoeda(r.total)}</td>
            </tr>`), 3);

        fill('gmIndInfracoes', agrupar(validas, m => `${m.codigo_infracao || 'S/C'} - ${(m.descricao_infracao || 'Não informada').slice(0, 55)}`).map(r => `
            <tr>
                <td class="py-2 text-slate-200">${P.escHtml(r.chave)}</td>
                <td class="py-2 text-center">${r.qtd}</td>
                <td class="py-2 text-right font-bold text-rose-400">${P.fmtMoeda(r.total)}</td>
            </tr>`), 3);
    }

    // ==================== SINALIZAÇÃO PARA O RH (E-MAIL + PDF) ====================
    function obterMultasEscopoRH(escopo) {
        const ref = state.rhMultaRefId ? state.multas.find(x => Number(x.id) === Number(state.rhMultaRefId)) : null;
        if (escopo === 'unica' && ref) return [ref];
        if (escopo === 'condutor' && ref?.condutor_nome) {
            return state.multas.filter(m =>
                m.condutor_nome === ref.condutor_nome &&
                (isEmCobranca(m) || Number(m.id) === Number(ref.id))
            );
        }
        return state.multas.filter(isEmCobranca);
    }

    function abrirModalSinalizarRH(id = null) {
        const modal = document.getElementById('modalSinalizarRH');
        if (!modal) return;

        state.rhMultaRefId = id;
        const selEscopo = document.getElementById('gmRhEscopo');
        const emailSalvo = localStorage.getItem(LS_EMAIL_RH) || '';
        setVal('gmRhEmailDestino', emailSalvo);

        if (selEscopo) {
            const optUnica = selEscopo.querySelector('option[value="unica"]');
            const optCond = selEscopo.querySelector('option[value="condutor"]');
            if (id) {
                if (optUnica) optUnica.disabled = false;
                if (optCond) optCond.disabled = false;
                selEscopo.value = 'unica';
            } else {
                if (optUnica) optUnica.disabled = true;
                if (optCond) optCond.disabled = true;
                selEscopo.value = 'todas_cobranca';
            }
        }

        atualizarEscopoRH();
        modal.classList.remove('hidden');
        modal.classList.add('flex');
    }

    function fecharModalSinalizarRH() {
        const modal = document.getElementById('modalSinalizarRH');
        if (modal) { modal.classList.add('hidden'); modal.classList.remove('flex'); }
    }

    function atualizarEscopoRH() {
        const P = getP();
        const escopo = getVal('gmRhEscopo') || 'todas_cobranca';
        const lista = obterMultasEscopoRH(escopo);
        const banner = document.getElementById('gmRhResumoBanner');

        if (!lista.length) {
            if (banner) banner.innerHTML = `<span class="text-amber-300 font-bold"><i class="fas fa-exclamation-triangle mr-1"></i> Nenhuma multa em cobrança encontrada para este escopo.</span>`;
            setVal('gmRhAssunto', 'Sinalização de Desconto em Folha — Multas de Trânsito');
            setVal('gmRhCorpo', 'Nenhuma multa selecionada no escopo atual.');
            return;
        }

        const totalGeral = lista.reduce((acc, x) => acc + Number(x.valor_multa || 0), 0);
        const ref = lista[0];
        const mesmoCondutor = lista.every(x => x.condutor_nome === ref.condutor_nome);

        if (banner) {
            banner.innerHTML = `
                <div>
                    <span class="text-slate-400">Escopo:</span>
                    <b class="text-white ml-1">${lista.length} multa(s)</b>
                    ${mesmoCondutor && ref.condutor_nome ? ` • <b class="text-sky-300">${P.escHtml(ref.condutor_nome)}</b>` : ' • <b class="text-sky-300">Múltiplos Condutores</b>'}
                </div>
                <div class="font-extrabold text-emerald-400 text-sm">Total: ${P.fmtMoeda(totalGeral)}</div>`;
        }

        let assunto = '';
        if (lista.length === 1) {
            assunto = `Desconto em Folha — Multa AIT ${ref.numero_ait} — ${ref.condutor_nome || 'Condutor'}`;
        } else if (mesmoCondutor) {
            assunto = `Desconto em Folha — ${lista.length} Multas — ${ref.condutor_nome || 'Condutor'}`;
        } else {
            assunto = `Sinalização de Desconto em Folha — Lote de ${lista.length} Multas (${new Date().toLocaleDateString('pt-BR')})`;
        }

        const linhasDetalhe = lista.map((m, idx) => {
            const parc = Math.max(1, parseInt(m.parcelas_cobranca || 1, 10));
            const valParc = Number(m.valor_multa || 0) / parc;
            const filialNome = state.mapaFiliais[m.filial_id] || 'Não informada';
            return [
                `${idx + 1}. Condutor: ${m.condutor_nome || 'NÃO IDENTIFICADO'}${m.condutor_doc ? ' (CPF: ' + m.condutor_doc + ')' : ''}`,
                `   AIT: ${m.numero_ait} | Placa: ${m.placa} | Filial: ${filialNome}`,
                `   Data Ocorrido: ${P.fmtDataBR(m.data_infracao)} ${m.hora_infracao || ''}`,
                `   Valor Cheio: ${P.fmtMoeda(m.valor_multa)} | Parcelamento: ${parc}x de ${P.fmtMoeda(valParc)}`,
                `   Início Previsto do Desconto: ${m.mes_inicio_desconto || 'A definir'}`
            ].join('\n');
        }).join('\n\n');

        const corpo = [
            'Prezados (RH),',
            '',
            `Segue sinalização para lançamento de desconto em folha referente ${lista.length > 1 ? `às ${lista.length} multas de trânsito abaixo` : 'à multa de trânsito abaixo'}, já com termo de autorização emitido:`,
            '',
            linhasDetalhe,
            '',
            `VALOR TOTAL INTEGRAL A DESCONTAR: ${P.fmtMoeda(totalGeral)}`,
            '',
            'Obs.: O PDF resumo e a(s) autorização(ões) assinada(s) seguem em anexo.',
            '',
            'Atenciosamente,',
            `${getUsuarioNome()} — Gestão de Frotas | Serranalog Florestal`
        ].join('\n');

        setVal('gmRhAssunto', assunto);
        setVal('gmRhCorpo', corpo);
    }

    function gerarPdfSinalizacaoRH(modo = 'escopo') {
        const P = getP();
        const jsPDF = window.jspdf?.jsPDF;
        if (!jsPDF) return notificar('Aviso', 'Biblioteca de PDF indisponível.', 'warning');

        const escopo = modo === 'todas' ? 'todas_cobranca' : (getVal('gmRhEscopo') || 'todas_cobranca');
        const lista = obterMultasEscopoRH(escopo);
        if (!lista.length) return notificar('Aviso', 'Nenhuma multa disponível para gerar PDF.', 'info');

        const totalGeral = lista.reduce((acc, x) => acc + Number(x.valor_multa || 0), 0);
        const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });

        doc.setFontSize(13);
        doc.text('SERRANALOG FLORESTAL — SINALIZAÇÃO DE DESCONTO EM FOLHA (RH)', 14, 14);
        doc.setFontSize(9);
        doc.setTextColor(80);
        doc.text(`Emitido em: ${new Date().toLocaleString('pt-BR')} | Responsável: ${getUsuarioNome()} | Qtd: ${lista.length} multa(s) | Total: ${P.fmtMoeda(totalGeral)}`, 14, 20);
        doc.setTextColor(0);

        doc.autoTable({
            startY: 25,
            head: [['Condutor', 'CPF', 'AIT', 'Placa', 'Filial', 'Ocorrido', 'Valor Cheio', 'Parcelas', 'Início Desconto']],
            body: lista.map(m => {
                const parc = Math.max(1, parseInt(m.parcelas_cobranca || 1, 10));
                const valParc = Number(m.valor_multa || 0) / parc;
                return [
                    m.condutor_nome || '-',
                    m.condutor_doc || '-',
                    m.numero_ait,
                    m.placa,
                    state.mapaFiliais[m.filial_id] || '-',
                    P.fmtDataBR(m.data_infracao),
                    P.fmtMoeda(m.valor_multa),
                    `${parc}x de ${P.fmtMoeda(valParc)}`,
                    m.mes_inicio_desconto || '-'
                ];
            }),
            foot: [[
                { content: `TOTAL GERAL (${lista.length} multa(s))`, colSpan: 6, styles: { halign: 'right', fontStyle: 'bold' } },
                { content: P.fmtMoeda(totalGeral), styles: { fontStyle: 'bold' } },
                { content: '', colSpan: 2 }
            ]],
            styles: { fontSize: 8 }
        });

        const sufixo = lista.length === 1 ? `AIT_${lista[0].numero_ait}` : `Lote_${new Date().toISOString().slice(0, 10)}`;
        doc.save(`Sinalizacao_RH_Multas_${sufixo}.pdf`);
    }

    async function copiarTextoRH() {
        const assunto = getVal('gmRhAssunto');
        const corpo = getVal('gmRhCorpo');
        const completo = `Assunto: ${assunto}\n\n${corpo}`;
        try {
            await navigator.clipboard.writeText(completo);
            if (window.Swal) {
                window.Swal.fire({ toast: true, position: 'top-end', icon: 'success', title: 'Texto copiado para a área de transferência', showConfirmButton: false, timer: 1800, background: '#0f172a', color: '#f8fafc' });
            } else {
                alert('Texto copiado!');
            }
        } catch {
            notificar('Aviso', 'Não foi possível copiar automaticamente. Selecione o texto manualmente.', 'info');
        }
    }

    async function enviarEmailRH() {
        const destino = getVal('gmRhEmailDestino');
        const assunto = getVal('gmRhAssunto');
        const corpo = getVal('gmRhCorpo');
        const escopo = getVal('gmRhEscopo') || 'todas_cobranca';
        const marcarFolha = Boolean(document.getElementById('gmRhMarcarFolha')?.checked);

        if (destino) localStorage.setItem(LS_EMAIL_RH, destino);

        const lista = obterMultasEscopoRH(escopo);
        if (marcarFolha && lista.length) {
            const idsAtualizar = lista
                .filter(m => m.status_cobranca === 'TERMO_ENVIADO' || m.status_cobranca === 'NAO_COBRADO')
                .map(m => m.id);
            if (idsAtualizar.length) {
                const { error } = await getSb().from('frotas_multas').update({
                    status_cobranca: 'EM_DESCONTO_FOLHA',
                    atualizado_por: getUsuarioNome()
                }).in('id', idsAtualizar);
                if (error) console.warn('[Gestão Multas] Aviso ao atualizar status para folha:', error.message);
                else await carregarDados();
            }
        }

        const mailto = `mailto:${encodeURIComponent(destino)}?subject=${encodeURIComponent(assunto)}&body=${encodeURIComponent(corpo)}`;
        window.location.href = mailto;
    }

    // ==================== AÇÕES DE COBRANÇA E EMISSÃO ====================
    async function aprovarLoteCondutor(condutorNome) {
        const P = getP();
        const multasCondutor = state.multas.filter(m => isAguardandoCobranca(m) && m.condutor_nome === condutorNome);
        if (!multasCondutor.length || !window.Swal) return;

        if (!state.responsaveis.length) await carregarResponsaveis();

        const totalCheio = multasCondutor.reduce((acc, x) => acc + Number(x.valor_multa || 0), 0);
        const mesPadrao = new Date().toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
        const aitsResumo = multasCondutor.map(x => x.numero_ait).join(', ');
        const optionsGestores = montarOptionsGestores(multasCondutor[0].filial_id, multasCondutor[0].aprovado_gestor_por || '');

        const { value: formVal } = await window.Swal.fire({
            title: `Solicitar Cobrança — ${condutorNome}`,
            width: 560,
            html: `
                <div style="text-align:left; font-size:13px; color:#cbd5e1;">
                    <div style="background:#020617; border:1px solid #334155; border-radius:8px; padding:10px 12px; margin-bottom:12px;">
                        <div>Quantidade: <b style="color:#fff;">${multasCondutor.length} multa(s)</b> (${P.escHtml(aitsResumo)})</div>
                        <div style="margin-top:4px;">Total (Valor Cheio): <b style="color:#34d399; font-size:16px;">${P.fmtMoeda(totalCheio)}</b></div>
                    </div>
                    <label style="display:block; margin-bottom:4px; font-weight:bold;">Gestor do Setor (Assinatura no Termo) *</label>
                    <select id="gmSwGestor" style="width:100%; padding:9px; border-radius:8px; background:#1e293b; color:#fff; border:1px solid #475569; margin-bottom:10px; box-sizing:border-box;">
                        ${optionsGestores}
                    </select>
                    <label style="display:block; margin-bottom:4px; font-weight:bold;">Quantidade de Parcelas *</label>
                    <input type="number" id="gmSwParcelas" min="1" max="24" value="1" style="width:100%; padding:9px; border-radius:8px; background:#1e293b; color:#fff; border:1px solid #475569; margin-bottom:6px; box-sizing:border-box;">
                    <div id="gmSwPreview" style="font-size:12px; color:#38bdf8; font-weight:bold; margin-bottom:10px;">1x de ${P.fmtMoeda(totalCheio)} (à vista em folha)</div>
                    <label style="display:block; margin-bottom:4px; font-weight:bold;">Mês/Ano de Início do Desconto *</label>
                    <input type="text" id="gmSwMes" value="${P.escHtml(mesPadrao)}" style="width:100%; padding:9px; border-radius:8px; background:#1e293b; color:#fff; border:1px solid #475569; box-sizing:border-box;">
                </div>`,
            showCancelButton: true, confirmButtonText: 'Aprovar e Emitir Termo', cancelButtonText: 'Cancelar',
            confirmButtonColor: '#059669', background: '#0f172a', color: '#f8fafc',
            didOpen: () => {
                const inp = document.getElementById('gmSwParcelas');
                const prev = document.getElementById('gmSwPreview');
                inp.addEventListener('input', () => {
                    const p = Math.max(1, parseInt(inp.value || '1', 10));
                    prev.textContent = `${p}x de ${P.fmtMoeda(totalCheio / p)} ${p === 1 ? '(à vista em folha)' : '(parcelado em folha)'}`;
                });
            },
            preConfirm: () => {
                const gestor = document.getElementById('gmSwGestor')?.value.trim();
                const parcelas = parseInt(document.getElementById('gmSwParcelas')?.value || '1', 10);
                const mes = document.getElementById('gmSwMes')?.value.trim();
                if (!gestor) return window.Swal.showValidationMessage('Selecione o Gestor do Setor para constar no termo.');
                if (!parcelas || parcelas < 1) return window.Swal.showValidationMessage('Informe ao menos 1 parcela.');
                return { gestor, parcelas, mes };
            }
        });

        if (!formVal) return;

        const ids = multasCondutor.map(m => m.id);
        const payload = {
            parcelas_cobranca: formVal.parcelas,
            mes_inicio_desconto: formVal.mes,
            responsavel_pagamento: 'MOTORISTA',
            status_cobranca: 'TERMO_ENVIADO',
            status_tratativa: 'AGUARDANDO_PAGAMENTO',
            aprovado_gestor_por: formVal.gestor,
            aprovado_gestor_em: new Date().toISOString(),
            atualizado_por: getUsuarioNome()
        };

        const { error } = await getSb().from('frotas_multas').update(payload).in('id', ids);
        if (error) return notificar('Erro ao solicitar cobrança', error.message, 'error');

        await carregarDados();
        P.imprimirAutorizacaoLoteCondutor(multasCondutor.map(m => ({ ...m, ...payload })), state.mapaFiliais[multasCondutor[0].filial_id] || '');
    }

    async function aprovarIndividual(id) {
        const m = state.multas.find(x => Number(x.id) === Number(id));
        const P = getP();
        if (!m || !P || !window.Swal) return;

        if (!state.responsaveis.length) await carregarResponsaveis();

        const valorCheio = Number(m.valor_multa || 0);
        const mesPadrao = new Date().toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
        const optionsGestores = montarOptionsGestores(m.filial_id, m.aprovado_gestor_por || '');

        const { value: formVal } = await window.Swal.fire({
            title: `Solicitar Cobrança — ${m.numero_ait}`,
            width: 520,
            html: `
                <div style="text-align:left; font-size:13px; color:#cbd5e1;">
                    <p style="margin-bottom:10px;">Condutor: <b style="color:#fff;">${P.escHtml(m.condutor_nome)}</b><br>
                    Valor Cheio: <b style="color:#34d399; font-size:15px;">${P.fmtMoeda(valorCheio)}</b></p>
                    <label style="display:block; margin-bottom:4px; font-weight:bold;">Gestor do Setor (Assinatura no Termo) *</label>
                    <select id="gmIndGestor" style="width:100%; padding:9px; border-radius:8px; background:#1e293b; color:#fff; border:1px solid #475569; margin-bottom:10px; box-sizing:border-box;">
                        ${optionsGestores}
                    </select>
                    <label style="display:block; margin-bottom:4px; font-weight:bold;">Parcelas *</label>
                    <input type="number" id="gmIndParc" min="1" max="12" value="${m.parcelas_cobranca || 1}" style="width:100%; padding:9px; border-radius:8px; background:#1e293b; color:#fff; border:1px solid #475569; margin-bottom:6px; box-sizing:border-box;">
                    <div id="gmIndPrev" style="font-size:12px; color:#38bdf8; font-weight:bold; margin-bottom:10px;">${m.parcelas_cobranca || 1}x de ${P.fmtMoeda(valorCheio / (m.parcelas_cobranca || 1))}</div>
                    <label style="display:block; margin-bottom:4px; font-weight:bold;">Mês/Ano de Início *</label>
                    <input type="text" id="gmIndMes" value="${P.escHtml(m.mes_inicio_desconto || mesPadrao)}" style="width:100%; padding:9px; border-radius:8px; background:#1e293b; color:#fff; border:1px solid #475569; box-sizing:border-box;">
                </div>`,
            showCancelButton: true, confirmButtonText: 'Aprovar e Emitir Termo', cancelButtonText: 'Cancelar',
            confirmButtonColor: '#059669', background: '#0f172a', color: '#f8fafc',
            didOpen: () => {
                const inp = document.getElementById('gmIndParc');
                const prev = document.getElementById('gmIndPrev');
                inp.addEventListener('input', () => {
                    const p = Math.max(1, parseInt(inp.value || '1', 10));
                    prev.textContent = `${p}x de ${P.fmtMoeda(valorCheio / p)}`;
                });
            },
            preConfirm: () => {
                const gestor = document.getElementById('gmIndGestor')?.value.trim();
                const parcelas = parseInt(document.getElementById('gmIndParc')?.value || '1', 10);
                const mes = document.getElementById('gmIndMes')?.value.trim();
                if (!gestor) return window.Swal.showValidationMessage('Selecione o Gestor do Setor para constar no termo.');
                if (!parcelas || parcelas < 1) return window.Swal.showValidationMessage('Informe ao menos 1 parcela.');
                return { gestor, parcelas, mes };
            }
        });

        if (!formVal) return;

        const payload = {
            parcelas_cobranca: formVal.parcelas,
            mes_inicio_desconto: formVal.mes,
            responsavel_pagamento: 'MOTORISTA',
            status_cobranca: 'TERMO_ENVIADO',
            status_tratativa: 'AGUARDANDO_PAGAMENTO',
            aprovado_gestor_por: formVal.gestor,
            aprovado_gestor_em: new Date().toISOString(),
            atualizado_por: getUsuarioNome()
        };

        const { error } = await getSb().from('frotas_multas').update(payload).eq('id', m.id);
        if (error) return notificar('Erro', error.message, 'error');

        await carregarDados();
        P.imprimirAutorizacaoDescontoFolha({ ...m, ...payload }, state.mapaFiliais[m.filial_id] || '');
    }

    async function isentarEmpresa(id) {
        const m = state.multas.find(x => Number(x.id) === Number(id));
        if (!m) return;
        const ok = window.Swal
            ? (await window.Swal.fire({
                title: `Isentar motorista no AIT ${m.numero_ait}?`,
                text: 'A multa será classificada como Custo Empresa e não irá para desconto em folha.',
                icon: 'question', showCancelButton: true, confirmButtonText: 'Sim, Custo Empresa', cancelButtonText: 'Cancelar',
                confirmButtonColor: '#475569', background: '#0f172a', color: '#f8fafc'
            })).isConfirmed
            : confirm(`Marcar ${m.numero_ait} como Custo Empresa?`);
        if (!ok) return;

        const { error } = await getSb().from('frotas_multas').update({
            responsavel_pagamento: 'EMPRESA',
            status_cobranca: 'ISENTO_EMPRESA',
            aprovado_gestor_por: getUsuarioNome(),
            aprovado_gestor_em: new Date().toISOString(),
            atualizado_por: getUsuarioNome()
        }).eq('id', m.id);

        if (error) return notificar('Erro', error.message, 'error');
        await carregarDados();
        notificar('Atualizado', `AIT ${m.numero_ait} movido para Custo Empresa.`, 'success');
    }

    async function atualizarStatusCobranca(id, novoStatus) {
        const m = state.multas.find(x => Number(x.id) === Number(id));
        if (!m) return;
        const payload = {
            status_cobranca: novoStatus,
            atualizado_por: getUsuarioNome()
        };
        if (novoStatus === 'QUITADO') {
            payload.status_tratativa = 'PAGA';
            payload.data_pagamento = m.data_pagamento || new Date().toISOString().slice(0, 10);
        }

        const { error } = await getSb().from('frotas_multas').update(payload).eq('id', m.id);
        if (error) return notificar('Erro', error.message, 'error');
        await carregarDados();
        notificar('Status atualizado', `AIT ${m.numero_ait}: ${STATUS_COBRANCA_CFG[novoStatus]?.label || novoStatus}.`, 'success');
    }

    // ==================== EVIDÊNCIA: TERMO ASSINADO PELO COLABORADOR ====================
    async function anexarTermoAssinado(id) {
        const m = state.multas.find(x => Number(x.id) === Number(id));
        const P = getP();
        const sb = getSb();
        if (!m || !P || !sb || !window.Swal) return;

        const outrasMesmoCondutor = m.condutor_nome
            ? state.multas.filter(x =>
                x.condutor_nome === m.condutor_nome &&
                isEmCobranca(x) &&
                Number(x.id) !== Number(m.id)
            )
            : [];

        const { value: formVal } = await window.Swal.fire({
            title: m.termo_assinado_url ? `Substituir Termo Assinado — ${m.numero_ait}` : `Anexar Termo Assinado — ${m.numero_ait}`,
            width: 520,
            html: `
                <div style="text-align:left; font-size:13px; color:#cbd5e1;">
                    <div style="background:#020617; border:1px solid #334155; border-radius:8px; padding:10px 12px; margin-bottom:12px;">
                        <div>Condutor: <b style="color:#fff;">${P.escHtml(m.condutor_nome || 'Não informado')}</b></div>
                        <div style="margin-top:3px;">AIT: <b style="color:#fbbf24;">${P.escHtml(m.numero_ait)}</b> • Placa: <b>${P.escHtml(m.placa)}</b></div>
                        ${m.termo_assinado_url ? `<div style="margin-top:6px; font-size:11px; color:#34d399;"><i class="fas fa-check-circle"></i> Já possui anexo: ${P.escHtml(m.termo_assinado_nome || 'Termo Assinado')}</div>` : ''}
                    </div>
                    <label style="display:block; margin-bottom:6px; font-weight:bold;">Arquivo do Termo Assinado (PDF ou Foto) *</label>
                    <input type="file" id="gmSwArquivoTermo" accept=".pdf,image/*" style="width:100%; padding:10px; border-radius:8px; background:#1e293b; color:#fff; border:1px dashed #475569; box-sizing:border-box;">
                    <div style="font-size:11px; color:#94a3b8; margin-top:4px;">Formatos aceitos: PDF, JPG, PNG ou WEBP (máx. 15 MB).</div>
                    ${outrasMesmoCondutor.length > 0 ? `
                    <label style="display:flex; align-items:flex-start; gap:8px; margin-top:12px; padding:10px; border-radius:8px; background:#0f172a; border:1px solid #334155; cursor:pointer;">
                        <input type="checkbox" id="gmSwAplicarLote" checked style="margin-top:2px; accent-color:#10b981;">
                        <span style="font-size:12px; color:#e2e8f0;">
                            Vincular também às outras <b>${outrasMesmoCondutor.length}</b> multa(s) em cobrança de <b>${P.escHtml(m.condutor_nome)}</b> (termo em lote)
                        </span>
                    </label>` : ''}
                </div>`,
            showCancelButton: true,
            confirmButtonText: 'Salvar Evidência',
            cancelButtonText: 'Cancelar',
            confirmButtonColor: '#059669',
            background: '#0f172a',
            color: '#f8fafc',
            preConfirm: () => {
                const inp = document.getElementById('gmSwArquivoTermo');
                const file = inp?.files?.[0];
                if (!file) return window.Swal.showValidationMessage('Selecione o PDF ou a foto do termo assinado.');
                if (file.size > 15 * 1024 * 1024) return window.Swal.showValidationMessage('O arquivo excede o limite de 15 MB.');
                const aplicarLote = Boolean(document.getElementById('gmSwAplicarLote')?.checked);
                return { file, aplicarLote };
            }
        });

        if (!formVal) return;

        window.Swal.fire({
            title: 'Enviando evidência...',
            text: 'Salvando arquivo no servidor...',
            allowOutsideClick: false,
            didOpen: () => window.Swal.showLoading(),
            background: '#0f172a',
            color: '#f8fafc'
        });

        try {
            const { file, aplicarLote } = formVal;
            const ext = (file.name.split('.').pop() || 'pdf').toLowerCase().replace(/[^a-z0-9]/g, '');
            const aitLimpo = String(m.numero_ait || m.id).replace(/[^a-zA-Z0-9_-]/g, '_');
            const caminho = `termos_assinados/${aitLimpo}_${Date.now()}.${ext}`;

            const { error: upErr } = await sb.storage
                .from('multas_termos')
                .upload(caminho, file, { upsert: true, contentType: file.type || 'application/octet-stream' });

            if (upErr) throw upErr;

            const { data: pub } = sb.storage.from('multas_termos').getPublicUrl(caminho);
            const urlPublica = pub?.publicUrl;
            if (!urlPublica) throw new Error('Não foi possível gerar a URL pública do arquivo.');

            const idsAtualizar = aplicarLote
                ? [m.id, ...outrasMesmoCondutor.map(x => x.id)]
                : [m.id];

            const { error: dbErr } = await sb.from('frotas_multas').update({
                termo_assinado_url: urlPublica,
                termo_assinado_nome: file.name,
                termo_assinado_em: new Date().toISOString(),
                termo_assinado_por: getUsuarioNome(),
                atualizado_por: getUsuarioNome()
            }).in('id', idsAtualizar);

            if (dbErr) throw dbErr;

            await carregarDados();
            notificar(
                'Evidência salva!',
                idsAtualizar.length > 1
                    ? `Termo assinado vinculado a ${idsAtualizar.length} multas de ${m.condutor_nome}.`
                    : `Termo assinado anexado ao AIT ${m.numero_ait}.`,
                'success'
            );
        } catch (err) {
            notificar('Erro ao anexar evidência', err.message || 'Falha no envio do arquivo.', 'error');
        }
    }

    function verTermoAssinado(id) {
        const m = state.multas.find(x => Number(x.id) === Number(id));
        if (!m?.termo_assinado_url) {
            return notificar('Sem evidência', 'Nenhum termo assinado foi anexado para esta multa ainda.', 'info');
        }
        abrirPdfUrl(m.termo_assinado_url, `Termo Assinado — AIT ${m.numero_ait} (${m.condutor_nome || m.placa})`);
    }

    // ==================== EXPORTAÇÕES ====================
    function exportarExcel() {
        const P = getP();
        if (!window.XLSX || !state.filtradas.length) return notificar('Aviso', 'Sem dados para exportar.', 'info');
        const ws = window.XLSX.utils.json_to_sheet(state.filtradas.map(m => ({
            'Condutor': m.condutor_nome || 'NÃO IDENTIFICADO',
            'CPF': m.condutor_doc || '',
            'AIT': m.numero_ait,
            'Placa': m.placa,
            'Filial': state.mapaFiliais[m.filial_id] || '',
            'Data Ocorrido': P.fmtDataBR(m.data_infracao),
            'Valor Cheio': Number(m.valor_multa || 0),
            'Parcelas': m.parcelas_cobranca || 1,
            'Início Desconto': m.mes_inicio_desconto || '',
            'Gestor do Setor': m.aprovado_gestor_por || '',
            'Status Cobrança': STATUS_COBRANCA_CFG[m.status_cobranca]?.label || m.status_cobranca || '',
            'Termo Assinado': m.termo_assinado_url ? 'Sim' : 'Não'
        })));
        const wb = window.XLSX.utils.book_new();
        window.XLSX.utils.book_append_sheet(wb, ws, 'Gestao_Multas');
        window.XLSX.writeFile(wb, `Gestao_Multas_${new Date().toISOString().slice(0, 10)}.xlsx`);
    }

    function exportarPDF() {
        const P = getP();
        const jsPDF = window.jspdf?.jsPDF;
        if (!jsPDF || !state.filtradas.length) return notificar('Aviso', 'Sem dados para gerar PDF.', 'info');
        const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
        doc.setFontSize(13);
        doc.text('SERRANALOG FLORESTAL — GESTÃO DE MULTAS (COBRANÇA & FOLHA)', 14, 14);
        doc.autoTable({
            startY: 20,
            head: [['Condutor', 'AIT', 'Placa', 'Ocorrido', 'Valor Cheio', 'Parcelas', 'Início Desconto', 'Status Cobrança']],
            body: state.filtradas.map(m => [
                m.condutor_nome || '-', m.numero_ait, m.placa, P.fmtDataBR(m.data_infracao),
                P.fmtMoeda(m.valor_multa), `${m.parcelas_cobranca || 1}x`,
                m.mes_inicio_desconto || '-', STATUS_COBRANCA_CFG[m.status_cobranca]?.label || '-'
            ]),
            styles: { fontSize: 8 }
        });
        doc.save(`Gestao_Multas_${new Date().toISOString().slice(0, 10)}.pdf`);
    }

    // ==================== API PÚBLICA ====================
    window.GestaoMultasCtrl = {
        carregarDados, mudarAba, aplicarFiltros, limparFiltros,
        aprovarLoteCondutor, aprovarIndividual, isentarEmpresa, atualizarStatusCobranca,
        anexarTermoAssinado, verTermoAssinado,
        abrirModalSinalizarRH, fecharModalSinalizarRH, atualizarEscopoRH,
        gerarPdfSinalizacaoRH, copiarTextoRH, enviarEmailRH,
        exportarExcel, exportarPDF,
        abrirPdf: (id) => {
            const m = state.multas.find(x => Number(x.id) === Number(id));
            abrirPdfUrl(m?.pdf_url, m ? `AIT ${m.numero_ait} — ${m.placa}` : 'Notificação de Multa');
        },
        imprimirTermo: (id) => {
            const m = state.multas.find(x => Number(x.id) === Number(id));
            if (m) getP().imprimirAutorizacaoDescontoFolha(m, state.mapaFiliais[m.filial_id] || '');
        }
    };

    window.initFrotaGestaoMultas = async function () {
        await carregarFiliais();
        await carregarResponsaveis();
        await carregarDados();
    };
})();