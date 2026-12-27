// ==================== modules/suprimentos/ordens_compra/ordens_compra.js ====================

let __listaOrdensCompra = [];
let __paginaAtualOc = 1;
let __totalFiltradosOc = 0;
let __timerBuscaOc = null;
let __timerBuscaParceiroOc = null;
let __ordemFichaAtual = null;
let __apenasMinhaAcaoOc = false;
const ITENS_POR_PAGINA_OC = 40;
const BUCKET_ANEXOS_OC = 'suprimentos';

function getSupabaseOc() {
    if (typeof supabaseClient !== 'undefined' && supabaseClient) return supabaseClient;
    if (window.supabaseClient) return window.supabaseClient;
    if (typeof db !== 'undefined' && db) {
        if (db.supabase) return db.supabase;
        if (db.client) return db.client;
    }
    return null;
}

function escaparHtmlOc(str) {
    return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function formatarMoedaOc(valor) {
    return Number(valor || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function obterRegimeOc(oc) {
    return (oc && oc.regime_financeiro) ? oc.regime_financeiro : 'Com Custo';
}

function formatarValorRegimeTextoOc(oc) {
    const regime = obterRegimeOc(oc);
    if (regime === 'Garantia / Sem Custo') return 'GARANTIA / SEM CUSTO';
    if (regime === 'Valor a Definir') return 'A DEFINIR (EXTERNO)';
    return formatarMoedaOc(oc?.valor_total);
}

function renderizarValorTabelaOc(oc) {
    const regime = obterRegimeOc(oc);
    if (regime === 'Garantia / Sem Custo') {
        return `<span style="display:inline-block; padding:2px 8px; border-radius:6px; font-size:10.5px; font-weight:700; background:rgba(16,185,129,0.14); color:#34d399; border:1px solid rgba(16,185,129,0.35);">SEM CUSTO / GARANTIA</span>`;
    }
    if (regime === 'Valor a Definir') {
        return `<span style="display:inline-block; padding:2px 8px; border-radius:6px; font-size:10.5px; font-weight:700; background:rgba(245,158,11,0.14); color:#fbbf24; border:1px solid rgba(245,158,11,0.35);">A DEFINIR (EXTERNO)</span>`;
    }
    return formatarMoedaOc(oc?.valor_total);
}

function formatarDataBrOc(iso) {
    if (!iso) return '—';
    const partes = String(iso).slice(0, 10).split('-');
    if (partes.length !== 3) return iso;
    return `${partes[2]}/${partes[1]}/${partes[0]}`;
}

function obterIniciaisOc(nome) {
    const limpo = String(nome || '').replace(/[._-]+/g, ' ').trim();
    const partes = limpo.split(/\s+/).filter(Boolean);
    if (partes.length === 0) return '—';
    if (partes.length === 1) return partes[0].slice(0, 2).toUpperCase();
    return (partes[0][0] + partes[partes.length - 1][0]).toUpperCase();
}

function notificarOc(msg, tipo = 'info') {
    if (typeof window.mostrarToast === 'function') {
        window.mostrarToast(msg, tipo);
    } else if (typeof Swal !== 'undefined') {
        Swal.fire({
            toast: true,
            position: 'top-end',
            icon: tipo === 'error' ? 'error' : (tipo === 'success' ? 'success' : 'info'),
            title: msg,
            showConfirmButton: false,
            timer: 3200,
            background: '#0f172a',
            color: '#f8fafc'
        });
    } else {
        alert(msg);
    }
}

// ==================== CONTROLE DE VISIBILIDADE (MINHAS ORDENS) & MINHA AÇÃO ====================
function obterUsuarioLogadoOc() {
    return (typeof currentUser !== 'undefined' && currentUser) ? currentUser : (window.currentUser || null);
}

function usuarioEhFinanceiroOc() {
    const u = obterUsuarioLogadoOc();
    if (!u) return false;
    const texto = `${u.cargo_nome || ''} ${u.funcao || ''} ${u.role || ''} ${u.setor || ''}`
        .toUpperCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '');
    return /(FINANCEIR|FINANCAS|TESOURARIA|CONTAS A PAGAR|CONTROLADORIA)/.test(texto);
}

function usuarioVeApenasPropriasOc() {
    const niveis = typeof window.obterNiveisOc === 'function' ? window.obterNiveisOc() : null;
    if (!niveis) return false;
    if (niveis.isAdmin || niveis.isSuper || niveis.aprovar) return false;
    if (niveis.assinarSupervisor || niveis.assinarCoordenador || niveis.assinarGerente) return false;
    if (usuarioEhFinanceiroOc()) return false;
    return true;
}

function aplicarFiltroEscopoUsuarioOc(query) {
    if (!usuarioVeApenasPropriasOc()) return query;
    const u = obterUsuarioLogadoOc();
    if (!u) return query;
    if (u.id) return query.eq('solicitante_usuario_id', Number(u.id));
    if (u.username) return query.eq('criado_por', u.username);
    return query;
}

function usuarioEhDonoDaOrdemOc(oc) {
    const u = obterUsuarioLogadoOc();
    if (!u || !oc) return false;
    if (oc.solicitante_usuario_id && u.id && Number(oc.solicitante_usuario_id) === Number(u.id)) return true;
    if (oc.criado_por && u.username && String(oc.criado_por).toUpperCase() === String(u.username).toUpperCase()) return true;
    return false;
}

function ordemAguardaMinhaAcaoOc(oc) {
    if (!oc || oc.status === 'Cancelada' || oc.status === 'Concluída') return false;
    const u = obterUsuarioLogadoOc();
    const uid = u && u.id ? Number(u.id) : null;
    const niveis = typeof window.obterNiveisOc === 'function' ? window.obterNiveisOc() : null;
    if (!niveis) return false;

    if ((oc.status === 'Rascunho' || oc.status === 'Reprovada') && niveis.assinarSolicitante && usuarioEhDonoDaOrdemOc(oc)) {
        return true;
    }
    if (oc.status === 'Aguardando Supervisor' && niveis.assinarSupervisor) {
        return !oc.supervisor_destino_id || !uid || Number(oc.supervisor_destino_id) === uid;
    }
    if (oc.status === 'Aguardando Coordenador' && niveis.assinarCoordenador) {
        return !oc.coordenador_destino_id || !uid || Number(oc.coordenador_destino_id) === uid;
    }
    if (oc.status === 'Aguardando Aprovação' && niveis.aprovar) {
        return !oc.gerente_destino_id || !uid || Number(oc.gerente_destino_id) === uid;
    }
    if (oc.status === 'Aguardando Assinatura' && niveis.assinarGerente) {
        return !oc.aprovado_por_id || !uid || Number(oc.aprovado_por_id) === uid;
    }
    return false;
}

function obterIntervaloPeriodoOc(periodo) {
    if (!periodo) return null;
    const hoje = new Date();
    const fmt = (d) => d.toISOString().slice(0, 10);
    const hojeIso = fmt(hoje);

    if (periodo === 'hoje') return { ini: hojeIso, fim: hojeIso };
    if (periodo === '7d') {
        const d = new Date(hoje);
        d.setDate(d.getDate() - 7);
        return { ini: fmt(d), fim: hojeIso };
    }
    if (periodo === '30d') {
        const d = new Date(hoje);
        d.setDate(d.getDate() - 30);
        return { ini: fmt(d), fim: hojeIso };
    }
    if (periodo === 'mes_atual') {
        const ini = new Date(hoje.getFullYear(), hoje.getMonth(), 1);
        return { ini: fmt(ini), fim: hojeIso };
    }
    if (periodo === 'mes_anterior') {
        const ini = new Date(hoje.getFullYear(), hoje.getMonth() - 1, 1);
        const fim = new Date(hoje.getFullYear(), hoje.getMonth(), 0);
        return { ini: fmt(ini), fim: fmt(fim) };
    }
    return null;
}

function ordemEstaAtrasadaOc(oc) {
    if (!oc || !oc.data_previsao) return false;
    if (['Concluída', 'Cancelada', 'Reprovada', 'Rascunho'].includes(oc.status)) return false;
    const hojeIso = new Date().toISOString().slice(0, 10);
    return String(oc.data_previsao).slice(0, 10) < hojeIso;
}

// ==================== INICIALIZAÇÃO ====================
window.initSuprimentosOrdens = async function () {
    __paginaAtualOc = 1;
    __apenasMinhaAcaoOc = false;
    const badgeEscopo = document.getElementById('ocBadgeEscopoRestrito');
    if (badgeEscopo) {
        badgeEscopo.style.display = usuarioVeApenasPropriasOc() ? 'inline-flex' : 'none';
    }
    document.getElementById('btnFiltroMinhaAcaoOc')?.classList.remove('ativo');
    atualizarBotaoLimparOc();
    await Promise.all([
        carregarKPIsOc(),
        executarConsultaOrdensCompra(1)
    ]);
};

window.carregarOrdensCompra = async function () {
    await Promise.all([
        carregarKPIsOc(),
        executarConsultaOrdensCompra(__paginaAtualOc)
    ]);
};

// ==================== KPIs ====================
async function carregarKPIsOc() {
    const client = getSupabaseOc();
    if (!client) return;

    try {
        let q = client
            .from('suprimentos_ordens_compra')
            .select('status, valor_total, solicitante_usuario_id, criado_por, supervisor_destino_id, coordenador_destino_id, gerente_destino_id, aprovado_por_id');
        if (typeof window.aplicarFiltroFilial === 'function') q = window.aplicarFiltroFilial(q);
        q = aplicarFiltroEscopoUsuarioOc(q);

        const { data, error } = await q;

        if (error) throw error;
        const rows = data || [];

        const total = rows.length;
        const pendentes = rows.filter(r => r.status === 'Aguardando Aprovação').length;
        const aguardAssin = rows.filter(r => r.status === 'Aguardando Assinatura').length;
        const andamento = rows.filter(r => r.status === 'Aprovada' || r.status === 'Em Execução').length;
        const volumeAtivo = rows
            .filter(r => r.status !== 'Cancelada' && r.status !== 'Reprovada')
            .reduce((acc, r) => acc + Number(r.valor_total || 0), 0);
        const minhaAcaoCount = rows.filter(r => ordemAguardaMinhaAcaoOc(r)).length;

        const elT = document.getElementById('ocKpiTotal');
        const elP = document.getElementById('ocKpiPendentes');
        const elS = document.getElementById('ocKpiAssinatura');
        const elA = document.getElementById('ocKpiAndamento');
        const elV = document.getElementById('ocKpiValorTotal');
        const elM = document.getElementById('badgeMinhaAcaoOc');

        if (elT) elT.textContent = total.toLocaleString('pt-BR');
        if (elP) elP.textContent = pendentes.toLocaleString('pt-BR');
        if (elS) elS.textContent = aguardAssin.toLocaleString('pt-BR');
        if (elA) elA.textContent = andamento.toLocaleString('pt-BR');
        if (elV) elV.textContent = formatarMoedaOc(volumeAtivo);
        if (elM) elM.textContent = minhaAcaoCount.toLocaleString('pt-BR');
    } catch (err) {
        console.warn('[Ordens de Compra] Erro ao carregar KPIs:', err);
    }
}

window.filtrarPorKpiOc = function (status) {
    __apenasMinhaAcaoOc = false;
    document.getElementById('btnFiltroMinhaAcaoOc')?.classList.remove('ativo');

    const sel = document.getElementById('filtroOcStatus');
    if (sel) sel.value = status || '';

    document.querySelectorAll('.oc-kpi-card').forEach(c => c.classList.remove('ativo'));
    if (!status) document.getElementById('ocKpiTotalCard')?.classList.add('ativo');
    else if (status === 'Aguardando Aprovação') document.getElementById('ocKpiPendentesCard')?.classList.add('ativo');
    else if (status === 'Aguardando Assinatura') document.getElementById('ocKpiAssinaturaCard')?.classList.add('ativo');
    else if (status === 'Aprovada' || status === 'Em Execução') document.getElementById('ocKpiAndamentoCard')?.classList.add('ativo');

    atualizarBotaoLimparOc();
    executarConsultaOrdensCompra(1);
};

window.alternarFiltroMinhaAcaoOc = function () {
    __apenasMinhaAcaoOc = !__apenasMinhaAcaoOc;
    const btn = document.getElementById('btnFiltroMinhaAcaoOc');
    if (btn) btn.classList.toggle('ativo', __apenasMinhaAcaoOc);
    if (__apenasMinhaAcaoOc) {
        document.querySelectorAll('.oc-kpi-card').forEach(c => c.classList.remove('ativo'));
        const sel = document.getElementById('filtroOcStatus');
        if (sel) sel.value = '';
    }
    atualizarBotaoLimparOc();
    executarConsultaOrdensCompra(1);
};

// ==================== FILTROS E CONSULTA ====================
function atualizarBotaoLimparOc() {
    const b = (document.getElementById('filtroOcBusca')?.value || '').trim();
    const t = document.getElementById('filtroOcTipo')?.value || '';
    const s = document.getElementById('filtroOcStatus')?.value || '';
    const p = document.getElementById('filtroOcPrioridade')?.value || '';
    const per = document.getElementById('filtroOcPeriodo')?.value || '';
    const btn = document.getElementById('btnLimparFiltrosOc');
    if (btn) btn.classList.toggle('visivel', Boolean(b || t || s || p || per || __apenasMinhaAcaoOc));
}

window.limparFiltrosOrdensCompra = function () {
    ['filtroOcBusca', 'filtroOcTipo', 'filtroOcStatus', 'filtroOcPrioridade', 'filtroOcPeriodo'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.value = '';
    });
    __apenasMinhaAcaoOc = false;
    document.getElementById('btnFiltroMinhaAcaoOc')?.classList.remove('ativo');
    document.querySelectorAll('.oc-kpi-card').forEach(c => c.classList.remove('ativo'));
    atualizarBotaoLimparOc();
    executarConsultaOrdensCompra(1);
};

window.filtrarOrdensCompra = function () {
    clearTimeout(__timerBuscaOc);
    atualizarBotaoLimparOc();
    __timerBuscaOc = setTimeout(() => {
        executarConsultaOrdensCompra(1);
    }, 300);
};

async function executarConsultaOrdensCompra(pagina = 1) {
    const tbody = document.getElementById('tabelaOrdensCompraBody');
    const client = getSupabaseOc();
    if (!client) return;

    __paginaAtualOc = pagina;
    const from = (pagina - 1) * ITENS_POR_PAGINA_OC;
    const to = from + ITENS_POR_PAGINA_OC - 1;

    if (tbody) {
        tbody.innerHTML = `
            <tr>
                <td colspan="9" style="padding: 36px; text-align: center; color: #94a3b8;">
                    <i class="fas fa-circle-notch fa-spin" style="margin-right: 8px; color: #38bdf8;"></i> Carregando ordens...
                </td>
            </tr>
        `;
    }

    try {
        const termo = (document.getElementById('filtroOcBusca')?.value || '').trim();
        const tipo = document.getElementById('filtroOcTipo')?.value || '';
        const status = document.getElementById('filtroOcStatus')?.value || '';
        const prioridade = document.getElementById('filtroOcPrioridade')?.value || '';
        const periodo = document.getElementById('filtroOcPeriodo')?.value || '';
        const intervalo = obterIntervaloPeriodoOc(periodo);

        let query = client
            .from('suprimentos_ordens_compra')
            .select('*', { count: 'exact' });
        if (typeof window.aplicarFiltroFilial === 'function') query = window.aplicarFiltroFilial(query);
        query = aplicarFiltroEscopoUsuarioOc(query);

        if (termo) {
            const seg = termo.replace(/[,()]/g, ' ').trim();
            query = query.or([
                `numero_ordem.ilike.%${seg}%`,
                `parceiro_nome.ilike.%${seg}%`,
                `parceiro_cpf_cnpj.ilike.%${seg}%`,
                `solicitante.ilike.%${seg}%`,
                `placa_equipamento.ilike.%${seg}%`,
                `numero_os.ilike.%${seg}%`,
                `centro_custo.ilike.%${seg}%`,
                `numero_nf.ilike.%${seg}%`
            ].join(','));
        }
        if (tipo) query = query.eq('tipo_ordem', tipo);
        if (status) query = query.eq('status', status);
        if (prioridade) query = query.eq('prioridade', prioridade);
        if (intervalo) {
            query = query.gte('data_emissao', intervalo.ini).lte('data_emissao', intervalo.fim);
        }

        query = query.order('id', { ascending: false });

        if (__apenasMinhaAcaoOc) {
            const { data, error } = await query.limit(500);
            if (error) throw error;
            const filtradas = (data || []).filter(oc => ordemAguardaMinhaAcaoOc(oc));
            __totalFiltradosOc = filtradas.length;
            __listaOrdensCompra = filtradas.slice(from, to + 1);
        } else {
            const { data, count, error } = await query.range(from, to);
            if (error) throw error;
            __listaOrdensCompra = data || [];
            __totalFiltradosOc = count || 0;
        }

        renderizarTabelaOrdensCompra(__listaOrdensCompra);
        atualizarPaginacaoOc();
    } catch (err) {
        console.error('[Ordens de Compra] Erro na consulta:', err);
        if (tbody) {
            tbody.innerHTML = `
                <tr>
                    <td colspan="9" style="padding: 36px; text-align: center; color: #fb7185;">
                        Erro ao carregar ordens: ${escaparHtmlOc(err.message)}
                    </td>
                </tr>
            `;
        }
    }
}

function atualizarPaginacaoOc() {
    const bar = document.getElementById('paginacaoOcBar');
    if (!bar) return;

    if (__totalFiltradosOc === 0) {
        bar.style.display = 'none';
        return;
    }

    const totalPags = Math.max(1, Math.ceil(__totalFiltradosOc / ITENS_POR_PAGINA_OC));
    const ini = ((__paginaAtualOc - 1) * ITENS_POR_PAGINA_OC) + 1;
    const fim = Math.min(__paginaAtualOc * ITENS_POR_PAGINA_OC, __totalFiltradosOc);

    bar.style.display = 'flex';
    document.getElementById('infoPagOc').textContent = `Exibindo ${ini}–${fim} de ${__totalFiltradosOc} ordens`;
    document.getElementById('numPagOc').textContent = `Página ${__paginaAtualOc} de ${totalPags}`;

    const btnAnt = document.getElementById('btnPagOcAnt');
    const btnProx = document.getElementById('btnPagOcProx');
    if (btnAnt) { btnAnt.disabled = __paginaAtualOc <= 1; btnAnt.style.opacity = __paginaAtualOc <= 1 ? '0.45' : '1'; }
    if (btnProx) { btnProx.disabled = __paginaAtualOc >= totalPags; btnProx.style.opacity = __paginaAtualOc >= totalPags ? '0.45' : '1'; }
}

window.mudarPaginaOc = function (delta) {
    const totalPags = Math.max(1, Math.ceil(__totalFiltradosOc / ITENS_POR_PAGINA_OC));
    const nova = __paginaAtualOc + delta;
    if (nova < 1 || nova > totalPags) return;
    executarConsultaOrdensCompra(nova);
};

function renderizarTabelaOrdensCompra(lista) {
    const tbody = document.getElementById('tabelaOrdensCompraBody');
    if (!tbody) return;

    if (!lista || lista.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="9" style="padding: 46px 20px; text-align: center; color: #64748b;">
                    <i class="fas fa-file-invoice" style="font-size: 28px; display: block; margin-bottom: 10px; color: #334155;"></i>
                    <div style="font-size: 14px; font-weight: 600; color: #cbd5e1;">Nenhuma ordem de compra ou serviço encontrada</div>
                    <p style="font-size: 12px; margin-top: 4px;">Ajuste os filtros ou clique em <strong>Nova Ordem / Serviço</strong> para emitir uma solicitação.</p>
                </td>
            </tr>
        `;
        return;
    }

    tbody.innerHTML = lista.map(oc => {
        let tBg = 'rgba(14, 165, 233, 0.12)', tCor = '#7dd3fc', tBd = 'rgba(56, 189, 248, 0.3)';
        if (oc.tipo_ordem === 'Serviço Contratado') { tBg = 'rgba(245, 158, 11, 0.12)'; tCor = '#fcd34d'; tBd = 'rgba(251, 191, 36, 0.3)'; }
        if (oc.tipo_ordem === 'Serviço Prestado') { tBg = 'rgba(99, 102, 241, 0.14)'; tCor = '#a5b4fc'; tBd = 'rgba(129, 140, 248, 0.3)'; }

        let sBg = 'rgba(148, 163, 184, 0.15)', sCor = '#cbd5e1', sBd = '#475569';
        if (oc.status === 'Aguardando Supervisor') { sBg = 'rgba(14, 165, 233, 0.14)'; sCor = '#7dd3fc'; sBd = 'rgba(56, 189, 248, 0.38)'; }
        if (oc.status === 'Aguardando Coordenador') { sBg = 'rgba(99, 102, 241, 0.16)'; sCor = '#a5b4fc'; sBd = 'rgba(129, 140, 248, 0.4)'; }
        if (oc.status === 'Aguardando Aprovação') { sBg = 'rgba(245, 158, 11, 0.15)'; sCor = '#fcd34d'; sBd = 'rgba(251, 191, 36, 0.35)'; }
        if (oc.status === 'Aguardando Assinatura') { sBg = 'rgba(168, 85, 247, 0.18)'; sCor = '#d8b4fe'; sBd = 'rgba(168, 85, 247, 0.45)'; }
        if (oc.status === 'Aprovada' || oc.status === 'Em Execução') { sBg = 'rgba(14, 165, 233, 0.15)'; sCor = '#38bdf8'; sBd = 'rgba(56, 189, 248, 0.35)'; }
        if (oc.status === 'Concluída') { sBg = 'rgba(20, 184, 166, 0.16)'; sCor = '#5eead4'; sBd = 'rgba(45, 212, 191, 0.35)'; }
        if (oc.status === 'Reprovada' || oc.status === 'Cancelada') { sBg = 'rgba(244, 63, 94, 0.15)'; sCor = '#fb7185'; sBd = 'rgba(244, 63, 94, 0.35)'; }

        const niveis = typeof window.obterNiveisOc === 'function'
            ? window.obterNiveisOc()
            : { criar: true, editar: true, excluir: true, aprovar: false, assinarSupervisor: false, assinarCoordenador: false, assinarGerente: false, isAdmin: false };
        const bloqueadaEdicao = !niveis.isAdmin && !niveis.aprovar && ['Aguardando Supervisor', 'Aguardando Coordenador', 'Aguardando Aprovação', 'Aguardando Assinatura', 'Aprovada', 'Em Execução', 'Concluída'].includes(oc.status);
        const podeEditarLinha = niveis.editar && !bloqueadaEdicao;
        const podeExcluirLinha = niveis.excluir && (niveis.isSuper || !['Aprovada', 'Em Execução', 'Concluída'].includes(oc.status));
        const seloAssinaturas = typeof window.renderizarSeloAssinaturasTabelaOc === 'function'
            ? window.renderizarSeloAssinaturasTabelaOc(oc)
            : '';

        const prioBadge = oc.prioridade === 'Urgente'
            ? `<span style="margin-left:6px; padding:1px 6px; border-radius:4px; font-size:10px; font-weight:700; background:rgba(244,63,94,0.2); color:#fb7185;">URGENTE</span>`
            : '';

        const atrasadaBadge = ordemEstaAtrasadaOc(oc)
            ? `<div><span class="oc-sla-atrasada"><i class="fas fa-exclamation-triangle"></i> ATRASADA</span></div>`
            : '';

        const temAnexo = Boolean(oc.anexo_cotacao_url || oc.anexo_nf_url);
        const anexoIcon = temAnexo
            ? `<i class="fas fa-paperclip" title="Possui anexo(s) digitalizado(s)" style="margin-left:6px; color:#38bdf8; font-size:11px;"></i>`
            : '';

        const solicitanteNome = (oc.solicitante || oc.criado_por || '').trim();
        const solicitanteHtml = solicitanteNome
            ? `<div class="oc-user-pill">
                    <span class="oc-user-avatar">${obterIniciaisOc(solicitanteNome)}</span>
                    <span style="font-size:12.5px; color:#e2e8f0; font-weight:500;">${escaparHtmlOc(solicitanteNome)}</span>
               </div>`
            : '<span style="color:#475569;">—</span>';

        const aplicacao = [
            oc.centro_custo,
            oc.placa_equipamento ? `Frota: ${oc.placa_equipamento}` : '',
            oc.numero_os ? `OS: ${oc.numero_os}` : ''
        ].filter(Boolean).join(' • ');

        return `
            <tr>
                <td style="white-space: nowrap;">
                    <button type="button" onclick="abrirFichaOc(${oc.id})" style="background:none; border:none; padding:0; cursor:pointer; font-family:ui-monospace, monospace; font-weight:700; color:#38bdf8; font-size:13px;">
                        ${escaparHtmlOc(oc.numero_ordem)}
                    </button>
                    ${anexoIcon}
                    ${prioBadge}
                </td>
                <td>
                    <span style="display:inline-block; padding:3px 9px; border-radius:6px; font-size:11px; font-weight:600; background:${tBg}; color:${tCor}; border:1px solid ${tBd}; white-space:nowrap;">
                        ${escaparHtmlOc(oc.tipo_ordem)}
                    </span>
                </td>
                <td>
                    <div style="font-weight: 600; color: #f8fafc;">${escaparHtmlOc(oc.parceiro_nome)}</div>
                    <div style="font-size: 11.5px; color: #94a3b8; font-family: ui-monospace, monospace;">${escaparHtmlOc(oc.parceiro_cpf_cnpj || '')}</div>
                </td>
                <td style="white-space: nowrap;">
                    ${solicitanteHtml}
                </td>
                <td style="font-size: 12px; color: #cbd5e1;">
                    ${aplicacao ? escaparHtmlOc(aplicacao) : '<span style="color:#475569;">—</span>'}
                </td>
                <td style="font-size: 12px; white-space: nowrap;">
                    <div>${formatarDataBrOc(oc.data_emissao)}</div>
                    <div style="font-size: 11px; color: #94a3b8;">Prev: ${formatarDataBrOc(oc.data_previsao)}</div>
                    ${atrasadaBadge}
                </td>
                <td style="text-align: right; font-weight: 700; color: #f8fafc; font-variant-numeric: tabular-nums; white-space: nowrap;">
                    ${renderizarValorTabelaOc(oc)}
                </td>
                <td style="text-align: center;">
                    <span style="display:inline-block; padding:3px 10px; border-radius:999px; font-size:11px; font-weight:700; background:${sBg}; color:${sCor}; border:1px solid ${sBd}; white-space:nowrap;">
                        ${escaparHtmlOc(oc.status)}
                    </span>
                    ${seloAssinaturas}
                </td>
                <td style="text-align: right; white-space: nowrap;">
                    ${(oc.status === 'Aguardando Supervisor' && niveis.assinarSupervisor) ? `
                        <button type="button" onclick="window.assinarOcComoSupervisor(${oc.id})" class="oc-action-btn" style="color:#38bdf8; border-color:rgba(56,189,248,0.45);" title="Confirmar e Assinar (Supervisor)">
                            <i class="fas fa-signature"></i>
                        </button>` : ''}
                    ${(oc.status === 'Aguardando Coordenador' && niveis.assinarCoordenador) ? `
                        <button type="button" onclick="window.assinarOcComoCoordenador(${oc.id})" class="oc-action-btn" style="color:#a5b4fc; border-color:rgba(129,140,248,0.45);" title="Confirmar e Assinar (Coordenador)">
                            <i class="fas fa-signature"></i>
                        </button>` : ''}
                    ${(oc.status === 'Aguardando Assinatura' && niveis.assinarGerente) ? `
                        <button type="button" onclick="window.assinarOcComoGerente(${oc.id})" class="oc-action-btn" style="color:#c084fc; border-color:rgba(168,85,247,0.45);" title="Confirmar e Assinatura (Gerente)">
                            <i class="fas fa-file-signature"></i>
                        </button>` : ''}
                    ${(oc.status === 'Aguardando Aprovação' && niveis.aprovar) ? `
                        <button type="button" onclick="window.aprovarOcGerente(${oc.id})" class="oc-action-btn" style="color:#34d399; border-color:rgba(16,185,129,0.45);" title="Aprovar Ordem (Gerente)">
                            <i class="fas fa-check-double"></i>
                        </button>` : ''}
                    <button type="button" onclick="abrirFichaOc(${oc.id})" class="oc-action-btn" title="Visualizar / Assinar / Imprimir">
                        <i class="fas fa-eye"></i>
                    </button>
                    ${niveis.criar ? `
                        <button type="button" onclick="duplicarOrdemCompra(${oc.id})" class="oc-action-btn amber" title="Duplicar Ordem">
                            <i class="fas fa-copy"></i>
                        </button>` : ''}
                    ${podeEditarLinha ? `
                        <button type="button" onclick="editarOrdemCompra(${oc.id})" class="oc-action-btn sky" title="Editar">
                            <i class="fas fa-edit"></i>
                        </button>` : ''}
                    ${podeExcluirLinha ? `
                        <button type="button" onclick="excluirOrdemCompra(${oc.id})" class="oc-action-btn rose" title="Excluir">
                            <i class="fas fa-trash-alt"></i>
                        </button>` : ''}
                </td>
            </tr>
        `;
    }).join('');
}

// ==================== COMBOBOX DE PARCEIROS (INTEGRAÇÃO FORNECEDORES) ====================
window.atualizarRotuloParceiroOc = function () {
    const tipo = document.getElementById('ocTipo')?.value || '';
    const lbl = document.getElementById('lblOcParceiro');
    if (!lbl) return;
    if (tipo === 'Serviço Prestado') lbl.textContent = 'Cliente (Tomador do Serviço) *';
    else if (tipo === 'Serviço Contratado') lbl.textContent = 'Prestador / Oficina Terceira *';
    else lbl.textContent = 'Fornecedor *';
};

window.buscarParceirosOc = function (termo) {
    clearTimeout(__timerBuscaParceiroOc);
    const menu = document.getElementById('menuParceirosOc');
    if (!menu) return;

    __timerBuscaParceiroOc = setTimeout(async () => {
        const client = getSupabaseOc();
        if (!client) return;

        menu.innerHTML = `<div style="padding:10px; font-size:12px; color:#94a3b8; text-align:center;"><i class="fas fa-circle-notch fa-spin"></i> Buscando parceiros...</div>`;
        menu.classList.add('aberto');

        try {
            const limpo = String(termo || '').replace(/[,()]/g, ' ').trim();
            let q = client
                .from('suprimentos_fornecedores')
                .select('id, razao_social, nome_fantasia, cpf_cnpj, contato_nome, celular, telefone, modalidades, status')
                .neq('status', 'Bloqueado')
                .order('razao_social', { ascending: true })
                .limit(20);

            if (limpo) {
                q = q.or(`razao_social.ilike.%${limpo}%,nome_fantasia.ilike.%${limpo}%,cpf_cnpj.ilike.%${limpo}%`);
            }

            const { data, error } = await q;
            if (error) throw error;

            if (!data || data.length === 0) {
                menu.innerHTML = `<div style="padding:10px; font-size:12px; color:#64748b; text-align:center;">Nenhum parceiro encontrado na base. Você pode digitar o nome manualmente.</div>`;
                return;
            }

            menu.innerHTML = data.map(p => {
                const contato = [p.contato_nome, p.celular || p.telefone].filter(Boolean).join(' - ');
                const payload = encodeURIComponent(JSON.stringify({
                    id: p.id,
                    nome: p.razao_social,
                    doc: p.cpf_cnpj || '',
                    contato
                }));
                return `
                    <button type="button" class="oc-combo-item" onmousedown="selecionarParceiroOc('${payload}')">
                        <div style="font-size:12.5px; font-weight:600; color:#f8fafc;">${escaparHtmlOc(p.razao_social)}</div>
                        <div style="font-size:11px; color:#94a3b8;">
                            ${p.cpf_cnpj ? escaparHtmlOc(p.cpf_cnpj) : 'Sem doc.'}
                            ${p.nome_fantasia ? ' • ' + escaparHtmlOc(p.nome_fantasia) : ''}
                        </div>
                    </button>
                `;
            }).join('');
        } catch (err) {
            menu.innerHTML = `<div style="padding:10px; font-size:12px; color:#fb7185; text-align:center;">Erro ao buscar parceiros.</div>`;
        }
    }, 220);
};

window.selecionarParceiroOc = function (encoded) {
    try {
        const p = JSON.parse(decodeURIComponent(encoded));
        document.getElementById('ocFornecedorId').value = p.id || '';
        document.getElementById('ocParceiroNome').value = p.nome || '';
        document.getElementById('ocParceiroDoc').value = p.doc || '';
        document.getElementById('ocParceiroContato').value = p.contato || '';
    } catch (e) { /* silencioso */ }
    document.getElementById('menuParceirosOc')?.classList.remove('aberto');
};

document.addEventListener('click', function (e) {
    const wrap = document.getElementById('comboParceiroWrap');
    if (wrap && !wrap.contains(e.target)) {
        document.getElementById('menuParceirosOc')?.classList.remove('aberto');
    }
});

// ==================== UPLOAD DE ANEXOS (SUPABASE STORAGE) ====================
async function enviarAnexoOcStorage(file, pasta, numeroOrdem) {
    if (!file) return null;
    const client = getSupabaseOc();
    if (!client || !client.storage) return null;

    const ext = (file.name.split('.').pop() || 'pdf').toLowerCase().replace(/[^a-z0-9]/g, '');
    const safeNum = String(numeroOrdem || 'OC').replace(/[^a-zA-Z0-9_-]/g, '_');
    const caminho = `ordens_compra/${pasta}/${safeNum}_${Date.now()}.${ext}`;

    const { error } = await client.storage
        .from(BUCKET_ANEXOS_OC)
        .upload(caminho, file, { upsert: true, contentType: file.type || undefined });

    if (error) {
        console.warn(`[Ordens de Compra] Falha ao enviar anexo (${pasta}):`, error.message);
        notificarOc(`Não foi possível enviar o anexo (${pasta}): verifique se o bucket "${BUCKET_ANEXOS_OC}" existe no Storage.`, 'warning');
        return null;
    }

    const { data } = client.storage.from(BUCKET_ANEXOS_OC).getPublicUrl(caminho);
    return data?.publicUrl || null;
}

// ==================== ITENS DINÂMICOS E CÁLCULO ====================
window.adicionarLinhaItemOc = function (item = null) {
    const tbody = document.getElementById('ocItensBody');
    if (!tbody) return;

    const desc = item?.descricao || '';
    const unid = item?.unidade || 'UN';
    const qtd = item?.quantidade ?? 1;
    const vlr = item?.valor_unitario ?? 0;

    const tr = document.createElement('tr');
    tr.className = 'oc-item-row';
    tr.innerHTML = `
        <td>
            <input type="text" class="oc-input oc-item-desc" required value="${escaparHtmlOc(desc)}" placeholder="Ex: Filtro de óleo / Mão de obra mecânica...">
        </td>
        <td>
            <select class="oc-select oc-item-unid">
                <option value="UN" ${unid === 'UN' ? 'selected' : ''}>UN</option>
                <option value="SV" ${unid === 'SV' ? 'selected' : ''}>SV</option>
                <option value="H" ${unid === 'H' ? 'selected' : ''}>H</option>
                <option value="L" ${unid === 'L' ? 'selected' : ''}>L</option>
                <option value="KG" ${unid === 'KG' ? 'selected' : ''}>KG</option>
                <option value="M" ${unid === 'M' ? 'selected' : ''}>M</option>
                <option value="CX" ${unid === 'CX' ? 'selected' : ''}>CX</option>
                <option value="PAR" ${unid === 'PAR' ? 'selected' : ''}>PAR</option>
                <option value="JG" ${unid === 'JG' ? 'selected' : ''}>JG</option>
            </select>
        </td>
        <td>
            <input type="number" step="0.01" min="0.01" class="oc-input oc-item-qtd" value="${qtd}" oninput="recalcularTotaisOc()">
        </td>
        <td>
            <input type="number" step="0.01" min="0" class="oc-input oc-item-vlr" value="${vlr}" oninput="recalcularTotaisOc()">
        </td>
        <td style="text-align: right; font-weight: 600; color: #e2e8f0; font-variant-numeric: tabular-nums;" class="oc-item-sub">
            R$ 0,00
        </td>
        <td style="text-align: center;">
            <button type="button" onclick="removerLinhaItemOc(this)" class="oc-action-btn rose" style="margin:0; width:28px; height:28px;" title="Remover item">
                <i class="fas fa-times"></i>
            </button>
        </td>
    `;
    tbody.appendChild(tr);
    window.atualizarRegimeFinanceiroOc(false);
};

window.removerLinhaItemOc = function (btn) {
    const tbody = document.getElementById('ocItensBody');
    if (!tbody) return;
    if (tbody.querySelectorAll('.oc-item-row').length <= 1) {
        notificarOc('A ordem precisa ter pelo menos 1 item ou serviço.', 'info');
        return;
    }
    btn.closest('tr')?.remove();
    window.recalcularTotaisOc();
};

window.atualizarRegimeFinanceiroOc = function (alterouManual = false) {
    const regime = document.getElementById('ocRegimeFinanceiro')?.value || 'Com Custo';
    const semValor = regime === 'Garantia / Sem Custo' || regime === 'Valor a Definir';
    const hint = document.getElementById('ocRegimeHint');
    const elDesc = document.getElementById('ocDesconto');
    const elFrete = document.getElementById('ocFrete');
    const elPag = document.getElementById('ocFormaPagamento');

    document.querySelectorAll('#ocItensBody .oc-item-vlr').forEach(inp => {
        if (semValor) {
            inp.value = 0;
            inp.disabled = true;
            inp.style.opacity = '0.45';
        } else {
            inp.disabled = false;
            inp.style.opacity = '1';
        }
    });

    [elDesc, elFrete].forEach(el => {
        if (!el) return;
        if (semValor) {
            el.value = 0;
            el.disabled = true;
            el.style.opacity = '0.45';
        } else {
            el.disabled = false;
            el.style.opacity = '1';
        }
    });

    if (hint) {
        if (regime === 'Garantia / Sem Custo') {
            hint.innerHTML = `<i class="fas fa-shield-alt" style="color: #34d399; margin-right: 5px;"></i><strong style="color:#34d399;">Garantia / Sem Custo:</strong> Os valores ficam zerados e a ordem é emitida sem ônus financeiro.`;
        } else if (regime === 'Valor a Definir') {
            hint.innerHTML = `<i class="fas fa-search-dollar" style="color: #fbbf24; margin-right: 5px;"></i><strong style="color:#fbbf24;">Valor a Definir:</strong> Permite aprovar a saída/envio para análise externa. Ao lançar o orçamento depois, o fluxo de assinaturas será reiniciado.`;
        } else {
            hint.innerHTML = `<i class="fas fa-info-circle" style="color: #38bdf8; margin-right: 5px;"></i>Informe os valores unitários dos itens normalmente.`;
        }
    }

    if (alterouManual && elPag) {
        if (regime === 'Garantia / Sem Custo') elPag.value = 'Sem Custo (Garantia / Cortesia)';
        else if (regime === 'Valor a Definir') elPag.value = 'A Definir (Após Orçamento)';
        else if (elPag.value === 'Sem Custo (Garantia / Cortesia)' || elPag.value === 'A Definir (Após Orçamento)') {
            elPag.value = 'Boleto Bancário';
        }
    }

    window.recalcularTotaisOc();
};

window.recalcularTotaisOc = function () {
    const regime = document.getElementById('ocRegimeFinanceiro')?.value || 'Com Custo';
    const elSub = document.getElementById('ocSubtotalExibir');
    const elTot = document.getElementById('ocValorTotalExibir');

    if (regime === 'Garantia / Sem Custo' || regime === 'Valor a Definir') {
        const rotuloItem = regime === 'Garantia / Sem Custo' ? 'Sem custo' : 'A definir';
        document.querySelectorAll('#ocItensBody .oc-item-sub').forEach(td => {
            td.textContent = rotuloItem;
        });
        if (elSub) elSub.value = regime === 'Garantia / Sem Custo' ? 'Sem custo (Garantia)' : 'Aguardando orçamento';
        if (elTot) elTot.textContent = regime === 'Garantia / Sem Custo' ? 'SEM CUSTO' : 'A DEFINIR';
        return { subtotal: 0, desconto: 0, frete: 0, total: 0 };
    }

    let subtotal = 0;
    document.querySelectorAll('#ocItensBody .oc-item-row').forEach(tr => {
        const qtd = parseFloat(tr.querySelector('.oc-item-qtd')?.value || 0);
        const vlr = parseFloat(tr.querySelector('.oc-item-vlr')?.value || 0);
        const sub = Math.max(0, qtd * vlr);
        subtotal += sub;
        const tdSub = tr.querySelector('.oc-item-sub');
        if (tdSub) tdSub.textContent = formatarMoedaOc(sub);
    });

    const desconto = Math.max(0, parseFloat(document.getElementById('ocDesconto')?.value || 0));
    const frete = Math.max(0, parseFloat(document.getElementById('ocFrete')?.value || 0));
    const total = Math.max(0, subtotal - desconto + frete);

    if (elSub) elSub.value = formatarMoedaOc(subtotal);
    if (elTot) elTot.textContent = formatarMoedaOc(total);

    return { subtotal, desconto, frete, total };
};

// ==================== GERADOR DE NÚMERO DA ORDEM ====================
async function gerarProximoNumeroOc() {
    const ano = new Date().getFullYear();
    const client = getSupabaseOc();
    if (!client) return `OC-${ano}-0001`;

    try {
        const { data } = await client
            .from('suprimentos_ordens_compra')
            .select('id')
            .order('id', { ascending: false })
            .limit(1);

        const prox = ((data && data[0] && Number(data[0].id)) || 0) + 1;
        return `OC-${ano}-${String(prox).padStart(4, '0')}`;
    } catch (e) {
        return `OC-${ano}-${String(Date.now()).slice(-4)}`;
    }
}

// ==================== MODAL CADASTRO / EDIÇÃO / DUPLICAÇÃO ====================
window.abrirModalOrdemCompra = async function (ordem = null, modoDuplicar = false) {
    const niveis = typeof window.obterNiveisOc === 'function' ? window.obterNiveisOc() : { criar: true, editar: true, aprovar: true, isAdmin: true };
    const isNova = !ordem || modoDuplicar;

    if (isNova && !niveis.criar) {
        notificarOc('Seu perfil não possui permissão para criar novas Ordens de Compra.', 'error');
        return;
    }
    if (!isNova) {
        if (!niveis.editar) {
            notificarOc('Seu perfil não possui permissão para editar Ordens de Compra.', 'error');
            return;
        }
        if (!niveis.isAdmin && !niveis.aprovar && ['Aguardando Supervisor', 'Aguardando Coordenador', 'Aguardando Aprovação', 'Aguardando Assinatura', 'Aprovada', 'Em Execução', 'Concluída'].includes(ordem.status)) {
            notificarOc('Ordens já assinadas ou em fluxo de aprovação não podem ser editadas diretamente.', 'warning');
            return;
        }
    }

    const modal = document.getElementById('modalOrdemCompra');
    const form = document.getElementById('formOrdemCompra');
    const titulo = document.getElementById('modalOcTitulo');
    const tbody = document.getElementById('ocItensBody');
    if (!modal || !form || !tbody) return;

    form.reset();
    tbody.innerHTML = '';
    document.getElementById('ocId').value = '';
    document.getElementById('ocFornecedorId').value = '';
    document.getElementById('ocAnexoCotacaoUrl').value = '';
    document.getElementById('ocAnexoNfUrl').value = '';
    document.getElementById('menuParceirosOc')?.classList.remove('aberto');

    const elCotStatus = document.getElementById('ocAnexoCotacaoStatus');
    const elNfStatus = document.getElementById('ocAnexoNfStatus');
    if (elCotStatus) elCotStatus.innerHTML = 'Nenhum arquivo';
    if (elNfStatus) elNfStatus.innerHTML = 'Nenhum arquivo';

    const elSolic = document.getElementById('ocSolicitante');
    const btnAssinSolic = document.getElementById('btnSalvarEAssinarOc');
    const usuarioLogado = typeof window.obterNomeSolicitanteLogadoOc === 'function'
        ? window.obterNomeSolicitanteLogadoOc()
        : ((typeof currentUser !== 'undefined' && currentUser) ? (currentUser.nome_completo || currentUser.nome || currentUser.username || '') : '');

    if (ordem && !modoDuplicar) {
        titulo.innerHTML = `<i class="fas fa-edit" style="color: #38bdf8;"></i> Editar ${escaparHtmlOc(ordem.numero_ordem)}`;
        document.getElementById('ocId').value = ordem.id;
        document.getElementById('ocNumero').value = ordem.numero_ordem || '';
        document.getElementById('ocTipo').value = ordem.tipo_ordem || 'Ordem de Compra';
        document.getElementById('ocPrioridade').value = ordem.prioridade || 'Normal';
        document.getElementById('ocStatus').value = ordem.status || 'Rascunho';

        document.getElementById('ocFornecedorId').value = ordem.fornecedor_id || '';
        document.getElementById('ocParceiroNome').value = ordem.parceiro_nome || '';
        document.getElementById('ocParceiroDoc').value = ordem.parceiro_cpf_cnpj || '';
        document.getElementById('ocParceiroContato').value = ordem.parceiro_contato || '';

        if (elSolic) elSolic.value = ordem.solicitante || ordem.criado_por || '';
        document.getElementById('ocDataEmissao').value = (ordem.data_emissao || '').slice(0, 10);
        document.getElementById('ocDataPrevisao').value = (ordem.data_previsao || '').slice(0, 10);

        document.getElementById('ocCentroCusto').value = ordem.centro_custo || '';
        document.getElementById('ocPlaca').value = ordem.placa_equipamento || '';
        document.getElementById('ocNumeroOs').value = ordem.numero_os || '';
        document.getElementById('ocLocalEntrega').value = ordem.local_entrega || '';

        const elRegEdit = document.getElementById('ocRegimeFinanceiro');
        if (elRegEdit) elRegEdit.value = ordem.regime_financeiro || 'Com Custo';
        document.getElementById('ocDesconto').value = ordem.desconto || 0;
        document.getElementById('ocFrete').value = ordem.frete_despesas || 0;
        document.getElementById('ocFormaPagamento').value = ordem.forma_pagamento || 'Boleto Bancário';
        document.getElementById('ocCondicaoPagamento').value = ordem.condicao_pagamento || '';
        document.getElementById('ocNumeroNf').value = ordem.numero_nf || '';
        document.getElementById('ocObservacoes').value = ordem.observacoes || '';

        if (ordem.anexo_cotacao_url) {
            document.getElementById('ocAnexoCotacaoUrl').value = ordem.anexo_cotacao_url;
            if (elCotStatus) elCotStatus.innerHTML = `<a href="${escaparHtmlOc(ordem.anexo_cotacao_url)}" target="_blank" class="oc-anexo-link"><i class="fas fa-external-link-alt"></i> Ver atual</a>`;
        }
        if (ordem.anexo_nf_url) {
            document.getElementById('ocAnexoNfUrl').value = ordem.anexo_nf_url;
            if (elNfStatus) elNfStatus.innerHTML = `<a href="${escaparHtmlOc(ordem.anexo_nf_url)}" target="_blank" class="oc-anexo-link"><i class="fas fa-external-link-alt"></i> Ver atual</a>`;
        }

        const itens = Array.isArray(ordem.itens) && ordem.itens.length > 0 ? ordem.itens : [null];
        itens.forEach(it => window.adicionarLinhaItemOc(it));

        if (typeof window.carregarAlcadaOc === 'function') {
            await window.carregarAlcadaOc({
                supervisorId: ordem.supervisor_destino_id || '',
                coordenadorId: ordem.coordenador_destino_id || '',
                gerenteId: ordem.gerente_destino_id || '',
                exigeCoordenador: Boolean(ordem.exige_coordenador)
            });
        }
        if (btnAssinSolic) {
            const precisaAssinSolic = !ordem.solicitante_assinado_em || ordem.status === 'Rascunho' || ordem.status === 'Reprovada';
            btnAssinSolic.style.display = precisaAssinSolic ? 'inline-flex' : 'none';
        }
    } else if (ordem && modoDuplicar) {
        titulo.innerHTML = `<i class="fas fa-copy" style="color: #fbbf24;"></i> Duplicar ${escaparHtmlOc(ordem.numero_ordem)}`;
        document.getElementById('ocNumero').value = await gerarProximoNumeroOc();
        document.getElementById('ocTipo').value = ordem.tipo_ordem || 'Ordem de Compra';
        document.getElementById('ocPrioridade').value = ordem.prioridade || 'Normal';
        document.getElementById('ocStatus').value = 'Rascunho';

        document.getElementById('ocFornecedorId').value = ordem.fornecedor_id || '';
        document.getElementById('ocParceiroNome').value = ordem.parceiro_nome || '';
        document.getElementById('ocParceiroDoc').value = ordem.parceiro_cpf_cnpj || '';
        document.getElementById('ocParceiroContato').value = ordem.parceiro_contato || '';

        if (elSolic) elSolic.value = usuarioLogado;
        document.getElementById('ocDataEmissao').value = new Date().toISOString().slice(0, 10);
        document.getElementById('ocDataPrevisao').value = '';

        document.getElementById('ocCentroCusto').value = ordem.centro_custo || '';
        document.getElementById('ocPlaca').value = ordem.placa_equipamento || '';
        document.getElementById('ocNumeroOs').value = ordem.numero_os || '';
        document.getElementById('ocLocalEntrega').value = ordem.local_entrega || '';

        const elRegDup = document.getElementById('ocRegimeFinanceiro');
        if (elRegDup) elRegDup.value = ordem.regime_financeiro || 'Com Custo';
        document.getElementById('ocDesconto').value = ordem.desconto || 0;
        document.getElementById('ocFrete').value = ordem.frete_despesas || 0;
        document.getElementById('ocFormaPagamento').value = ordem.forma_pagamento || 'Boleto Bancário';
        document.getElementById('ocCondicaoPagamento').value = ordem.condicao_pagamento || '';
        document.getElementById('ocNumeroNf').value = '';
        document.getElementById('ocObservacoes').value = ordem.observacoes || '';

        const itens = Array.isArray(ordem.itens) && ordem.itens.length > 0 ? ordem.itens : [null];
        itens.forEach(it => window.adicionarLinhaItemOc(it));

        if (typeof window.carregarAlcadaOc === 'function') {
            await window.carregarAlcadaOc({
                supervisorId: ordem.supervisor_destino_id || '',
                coordenadorId: ordem.coordenador_destino_id || '',
                gerenteId: ordem.gerente_destino_id || '',
                exigeCoordenador: Boolean(ordem.exige_coordenador)
            });
        }
        if (btnAssinSolic) btnAssinSolic.style.display = 'inline-flex';
        notificarOc(`Ordem ${ordem.numero_ordem} clonada como novo rascunho. Revise e salve.`, 'info');
    } else {
        titulo.innerHTML = `<i class="fas fa-file-invoice-dollar" style="color: #38bdf8;"></i> Nova Ordem de Compra / Serviço`;
        document.getElementById('ocNumero').value = await gerarProximoNumeroOc();
        document.getElementById('ocStatus').value = 'Rascunho';
        const elRegNovo = document.getElementById('ocRegimeFinanceiro');
        if (elRegNovo) elRegNovo.value = 'Com Custo';
        document.getElementById('ocDataEmissao').value = new Date().toISOString().slice(0, 10);
        if (elSolic) elSolic.value = usuarioLogado;
        window.adicionarLinhaItemOc();
        if (typeof window.carregarAlcadaOc === 'function') {
            await window.carregarAlcadaOc({});
        }
        if (btnAssinSolic) btnAssinSolic.style.display = 'inline-flex';
    }

    window.atualizarRotuloParceiroOc();
    window.atualizarRegimeFinanceiroOc(false);
    modal.classList.add('aberto');
};

window.fecharModalOrdemCompra = function () {
    document.getElementById('modalOrdemCompra')?.classList.remove('aberto');
};

window.editarOrdemCompra = function (id) {
    const oc = __listaOrdensCompra.find(o => Number(o.id) === Number(id));
    if (oc) window.abrirModalOrdemCompra(oc, false);
};

window.duplicarOrdemCompra = function (id) {
    const oc = __listaOrdensCompra.find(o => Number(o.id) === Number(id));
    if (oc) window.abrirModalOrdemCompra(oc, true);
};

window.salvarOrdemCompra = async function (event, assinarAposSalvar = false) {
    if (event) event.preventDefault();
    const formEl = document.getElementById('formOrdemCompra');
    if (formEl && !formEl.reportValidity()) return;

    const client = getSupabaseOc();
    if (!client) {
        notificarOc('Erro: conexão com o Supabase não disponível.', 'error');
        return;
    }

    const niveis = typeof window.obterNiveisOc === 'function' ? window.obterNiveisOc() : { criar: true, editar: true, isAdmin: true };
    const idCheck = document.getElementById('ocId').value;
    if (!idCheck && !niveis.criar) {
        notificarOc('Sem permissão para criar Ordens de Compra.', 'error');
        return;
    }
    if (idCheck && !niveis.editar) {
        notificarOc('Sem permissão para editar Ordens de Compra.', 'error');
        return;
    }

    const parceiroNome = document.getElementById('ocParceiroNome').value.trim();
    if (!parceiroNome) {
        notificarOc('Informe ou selecione o Fornecedor / Cliente.', 'error');
        return;
    }

    const regimeFinanceiro = document.getElementById('ocRegimeFinanceiro')?.value || 'Com Custo';
    const semValorRegime = regimeFinanceiro === 'Garantia / Sem Custo' || regimeFinanceiro === 'Valor a Definir';

    const itens = [];
    document.querySelectorAll('#ocItensBody .oc-item-row').forEach(tr => {
        const descricao = (tr.querySelector('.oc-item-desc')?.value || '').trim();
        const unidade = tr.querySelector('.oc-item-unid')?.value || 'UN';
        const quantidade = parseFloat(tr.querySelector('.oc-item-qtd')?.value || 0);
        const valor_unitario = semValorRegime ? 0 : parseFloat(tr.querySelector('.oc-item-vlr')?.value || 0);
        if (descricao) {
            itens.push({
                descricao,
                unidade,
                quantidade,
                valor_unitario,
                subtotal: semValorRegime ? 0 : Number((quantidade * valor_unitario).toFixed(2))
            });
        }
    });

    if (itens.length === 0) {
        notificarOc('Adicione pelo menos um item ou serviço válido.', 'error');
        return;
    }

    const calc = window.recalcularTotaisOc();
    const id = document.getElementById('ocId').value;
    const fornId = document.getElementById('ocFornecedorId').value;
    const numeroOrdem = document.getElementById('ocNumero').value.trim();
    const ordemAnterior = id ? __listaOrdensCompra.find(o => Number(o.id) === Number(id)) : null;

    const selSup = document.getElementById('ocSupervisorDestino');
    const supervisorDestinoId = selSup && selSup.value ? Number(selSup.value) : null;
    const supervisorDestinoNome = (selSup && selSup.selectedIndex > 0)
        ? (selSup.options[selSup.selectedIndex].getAttribute('data-nome') || selSup.options[selSup.selectedIndex].text.split('—')[0].trim())
        : null;

    const exigeCoordenador = document.getElementById('ocExigeCoordenador')?.value === '1';
    const selCoord = document.getElementById('ocCoordenadorDestino');
    const coordVal = selCoord ? selCoord.value : '';
    const coordenadorDestinoId = (exigeCoordenador && coordVal && /^\d+$/.test(coordVal)) ? Number(coordVal) : null;
    const coordenadorDestinoNome = (coordenadorDestinoId && selCoord && selCoord.selectedIndex >= 0)
        ? (selCoord.options[selCoord.selectedIndex].getAttribute('data-nome') || selCoord.options[selCoord.selectedIndex].text.split('—')[0].trim())
        : null;

    const selGerente = document.getElementById('ocGerenteDestino');
    const gerenteDestinoId = selGerente && selGerente.value ? Number(selGerente.value) : null;
    const gerenteDestinoNome = (selGerente && selGerente.selectedIndex > 0)
        ? (selGerente.options[selGerente.selectedIndex].getAttribute('data-nome') || selGerente.options[selGerente.selectedIndex].text.split('—')[0].trim())
        : null;

    const nomeSolicitanteLogado = typeof window.obterNomeSolicitanteLogadoOc === 'function'
        ? window.obterNomeSolicitanteLogadoOc()
        : (document.getElementById('ocSolicitante').value.trim() || null);

    // Garante que nenhuma edição manual pule etapas de aprovação/assinatura
    let statusFinal = 'Rascunho';
    let invalidouAssinaturas = false;
    if (ordemAnterior) {
        const valorMudou = Number(ordemAnterior.valor_total || 0).toFixed(2) !== Number(calc.total || 0).toFixed(2);
        const itensMudaram = JSON.stringify(ordemAnterior.itens || []) !== JSON.stringify(itens);
        const parceiroMudou = String(ordemAnterior.parceiro_nome || '').trim() !== parceiroNome;
        const regimeMudou = String(ordemAnterior.regime_financeiro || 'Com Custo') !== regimeFinanceiro;
        const jaTinhaAssinatura = Boolean(ordemAnterior.solicitante_assinado_em || ordemAnterior.supervisor_assinado_em || ordemAnterior.coordenador_assinado_em || ordemAnterior.gerente_assinado_em);

        if (jaTinhaAssinatura && (valorMudou || itensMudaram || parceiroMudou || regimeMudou)) {
            invalidouAssinaturas = true;
            statusFinal = 'Rascunho';
        } else if (ordemAnterior.status === 'Reprovada') {
            statusFinal = 'Rascunho';
        } else {
            statusFinal = ordemAnterior.status || 'Rascunho';
        }
    }

    const btn = document.getElementById('btnSalvarOc');
    const btnAssinar = document.getElementById('btnSalvarEAssinarOc');

    if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fas fa-circle-notch fa-spin"></i> Salvando...'; }
    if (btnAssinar) btnAssinar.disabled = true;

    try {
        let anexoCotacaoUrl = document.getElementById('ocAnexoCotacaoUrl')?.value || null;
        let anexoNfUrl = document.getElementById('ocAnexoNfUrl')?.value || null;

        const fileCot = document.getElementById('ocAnexoCotacaoFile')?.files?.[0];
        const fileNf = document.getElementById('ocAnexoNfFile')?.files?.[0];

        if (fileCot) {
            const urlUp = await enviarAnexoOcStorage(fileCot, 'cotacoes', numeroOrdem);
            if (urlUp) anexoCotacaoUrl = urlUp;
        }
        if (fileNf) {
            const urlUp = await enviarAnexoOcStorage(fileNf, 'notas_fiscais', numeroOrdem);
            if (urlUp) anexoNfUrl = urlUp;
        }

        const payload = {
            numero_ordem: numeroOrdem,
            tipo_ordem: document.getElementById('ocTipo').value,
            prioridade: document.getElementById('ocPrioridade').value,
            status: statusFinal,

            fornecedor_id: fornId ? Number(fornId) : null,
            parceiro_nome: parceiroNome,
            parceiro_cpf_cnpj: document.getElementById('ocParceiroDoc').value.trim() || null,
            parceiro_contato: document.getElementById('ocParceiroContato').value.trim() || null,

            solicitante: ordemAnterior ? (ordemAnterior.solicitante || nomeSolicitanteLogado) : nomeSolicitanteLogado,
            data_emissao: document.getElementById('ocDataEmissao').value,
            data_previsao: document.getElementById('ocDataPrevisao').value || null,

            centro_custo: document.getElementById('ocCentroCusto').value.trim() || null,
            placa_equipamento: document.getElementById('ocPlaca').value.trim() || null,
            numero_os: document.getElementById('ocNumeroOs').value.trim() || null,
            local_entrega: document.getElementById('ocLocalEntrega').value.trim() || null,

            supervisor_destino_id: supervisorDestinoId,
            supervisor_destino_nome: supervisorDestinoNome,
            exige_coordenador: exigeCoordenador,
            coordenador_destino_id: coordenadorDestinoId,
            coordenador_destino_nome: coordenadorDestinoNome,
            gerente_destino_id: gerenteDestinoId,
            gerente_destino_nome: gerenteDestinoNome,

            regime_financeiro: regimeFinanceiro,
            itens,
            subtotal: Number(calc.subtotal.toFixed(2)),
            desconto: Number(calc.desconto.toFixed(2)),
            frete_despesas: Number(calc.frete.toFixed(2)),
            valor_total: Number(calc.total.toFixed(2)),

            forma_pagamento: document.getElementById('ocFormaPagamento').value || null,
            condicao_pagamento: document.getElementById('ocCondicaoPagamento').value.trim() || null,
            numero_nf: document.getElementById('ocNumeroNf').value.trim() || null,
            anexo_cotacao_url: anexoCotacaoUrl,
            anexo_nf_url: anexoNfUrl,
            observacoes: document.getElementById('ocObservacoes').value.trim() || null,
            updated_at: new Date().toISOString()
        };

        if (invalidouAssinaturas) {
            payload.solicitante_assinado_em = null;
            payload.solicitante_assinatura_cod = null;
            payload.supervisor_usuario_id = null;
            payload.supervisor_nome = null;
            payload.supervisor_assinado_em = null;
            payload.supervisor_assinatura_cod = null;
            payload.coordenador_usuario_id = null;
            payload.coordenador_nome = null;
            payload.coordenador_assinado_em = null;
            payload.coordenador_assinatura_cod = null;
            payload.aprovado_por = null;
            payload.aprovado_por_id = null;
            payload.data_aprovacao = null;
            payload.gerente_assinado_em = null;
            payload.gerente_assinatura_cod = null;
        }

        let ordemSalvaId = id ? Number(id) : null;

        if (id) {
            const { error } = await client
                .from('suprimentos_ordens_compra')
                .update(payload)
                .eq('id', id);
            if (error) throw error;

            if (invalidouAssinaturas) {
                await client
                    .from('assinaturas_pendencias')
                    .update({ status: 'CANCELADO' })
                    .eq('documento_tipo', 'ORDEM_COMPRA')
                    .eq('documento_id', String(id))
                    .eq('status', 'PENDENTE');
                notificarOc('Itens/valores alterados: a ordem voltou para Rascunho e exigirá novas assinaturas digitais.', 'warning');
            } else if (!assinarAposSalvar) {
                notificarOc('Ordem atualizada com sucesso!', 'success');
            }
        } else {
            const u = obterUsuarioLogadoOc();
            payload.filial_id = (u && u.filial_id) ? u.filial_id : null;
            payload.criado_por = (u && u.username) ? u.username : 'Sistema';
            payload.solicitante_usuario_id = (u && u.id) ? Number(u.id) : null;
            payload.solicitante_username = (u && u.username) ? u.username : null;

            const { data: inserida, error } = await client
                .from('suprimentos_ordens_compra')
                .insert([payload])
                .select('id')
                .single();
            if (error) throw error;
            ordemSalvaId = inserida ? Number(inserida.id) : null;
            if (!assinarAposSalvar) notificarOc('Rascunho salvo! Assine como Solicitante para enviar ao Gerente.', 'success');
        }

        window.fecharModalOrdemCompra();
        await window.carregarOrdensCompra();
        if (typeof window.atualizarIndicadorAssinaturaHeader === 'function') {
            window.atualizarIndicadorAssinaturaHeader();
        }

        if (assinarAposSalvar && ordemSalvaId && typeof window.assinarOcComoSolicitante === 'function') {
            await window.assinarOcComoSolicitante(ordemSalvaId);
        }
    } catch (err) {
        console.error('[Ordens de Compra] Erro ao salvar:', err);
        notificarOc('Erro ao salvar ordem: ' + err.message, 'error');
    } finally {
        if (btn) { btn.disabled = false; btn.innerHTML = '<i class="fas fa-save"></i> Salvar Rascunho'; }
        if (btnAssinar) btnAssinar.disabled = false;
    }
};

// ==================== MODAL FICHA EXECUTIVA & IMPRESSÃO CORPORATIVA ====================
window.abrirFichaOc = async function (id) {
    const client = getSupabaseOc();
    let oc = __listaOrdensCompra.find(o => Number(o.id) === Number(id));
    if (client) {
        try {
            const { data: fresh } = await client.from('suprimentos_ordens_compra').select('*').eq('id', id).maybeSingle();
            if (fresh) oc = fresh;
        } catch (e) {}
    }
    if (!oc) return;

    // Bloqueio de segurança: usuário restrito não pode abrir ficha de outro solicitante
    if (usuarioVeApenasPropriasOc() && !usuarioEhDonoDaOrdemOc(oc)) {
        notificarOc('Acesso restrito: você só pode visualizar as ordens solicitadas por você.', 'error');
        return;
    }

    __ordemFichaAtual = oc;

    const modal = document.getElementById('modalFichaOc');
    const titulo = document.getElementById('fichaOcTitulo');
    const subtitulo = document.getElementById('fichaOcSubtitulo');
    const conteudo = document.getElementById('fichaOcConteudo');
    const selStatus = document.getElementById('fichaOcStatusRapido');
    const btnCancelar = document.getElementById('btnCancelarOcFicha');
    const btnEditar = document.getElementById('btnEditarOcFicha');
    if (!modal || !conteudo) return;

    const niveis = typeof window.obterNiveisOc === 'function' ? window.obterNiveisOc() : { editar: true, aprovar: true, isAdmin: true };
    const assinaturas = typeof window.obterAssinaturasDocumento === 'function'
        ? await window.obterAssinaturasDocumento('ORDEM_COMPRA', String(oc.id), false)
        : [];
    const painelWorkflowHtml = typeof window.renderizarPainelWorkflowOc === 'function'
        ? window.renderizarPainelWorkflowOc(oc, assinaturas)
        : '';

    titulo.innerHTML = `<i class="fas fa-file-invoice" style="color: #38bdf8;"></i> ${escaparHtmlOc(oc.numero_ordem)} — ${escaparHtmlOc(oc.tipo_ordem)}`;
    subtitulo.textContent = `${oc.parceiro_nome}  •  Solicitante: ${oc.solicitante || oc.criado_por || '—'}`;

    const jaAprovada = ['Aprovada', 'Em Execução', 'Concluída'].includes(oc.status);
    if (selStatus) {
        if (jaAprovada && (niveis.aprovar || niveis.editar)) {
            selStatus.style.display = 'inline-block';
            selStatus.value = oc.status;
        } else {
            selStatus.style.display = 'none';
        }
    }
    if (btnCancelar) {
        btnCancelar.style.display = (!jaAprovada && oc.status !== 'Cancelada' && (niveis.aprovar || niveis.isAdmin)) ? 'inline-flex' : 'none';
    }
    if (btnEditar) {
        const podeEd = niveis.editar && (niveis.isAdmin || niveis.aprovar || !['Aguardando Supervisor', 'Aguardando Coordenador', 'Aguardando Aprovação', 'Aguardando Assinatura', 'Aprovada', 'Em Execução', 'Concluída'].includes(oc.status));
        btnEditar.style.display = podeEd ? 'inline-flex' : 'none';
    }

    const regime = obterRegimeOc(oc);
    const semValor = regime === 'Garantia / Sem Custo' || regime === 'Valor a Definir';
    const txtSemValor = regime === 'Garantia / Sem Custo' ? 'Sem custo' : 'A definir';

    const itens = Array.isArray(oc.itens) ? oc.itens : [];
    const linhasItens = itens.map((it, idx) => `
        <tr style="${idx % 2 === 1 ? 'background: rgba(15, 23, 42, 0.55);' : ''}">
            <td style="padding:9px 10px; border-bottom:1px solid #1e293b; color:#64748b; text-align:center;">${String(idx + 1).padStart(2, '0')}</td>
            <td style="padding:9px 10px; border-bottom:1px solid #1e293b; color:#f8fafc; font-weight:500;">${escaparHtmlOc(it.descricao)}</td>
            <td style="padding:9px 10px; border-bottom:1px solid #1e293b; text-align:center; color:#cbd5e1;">${escaparHtmlOc(it.unidade)}</td>
            <td style="padding:9px 10px; border-bottom:1px solid #1e293b; text-align:right; font-variant-numeric:tabular-nums;">${Number(it.quantidade || 0).toLocaleString('pt-BR')}</td>
            <td style="padding:9px 10px; border-bottom:1px solid #1e293b; text-align:right; font-variant-numeric:tabular-nums;">${semValor ? txtSemValor : formatarMoedaOc(it.valor_unitario)}</td>
            <td style="padding:9px 10px; border-bottom:1px solid #1e293b; text-align:right; font-weight:700; color:#f8fafc; font-variant-numeric:tabular-nums;">${semValor ? txtSemValor : formatarMoedaOc(it.subtotal)}</td>
        </tr>
    `).join('');

    const blocoAnexosHtml = (oc.anexo_cotacao_url || oc.anexo_nf_url) ? `
        <div class="oc-section">
            <div class="oc-section-title"><span><i class="fas fa-paperclip" style="margin-right:6px;"></i> Documentos Anexados</span></div>
            <div style="display:flex; gap:10px; flex-wrap:wrap;">
                ${oc.anexo_cotacao_url ? `
                    <a href="${escaparHtmlOc(oc.anexo_cotacao_url)}" target="_blank" rel="noopener" class="oc-btn oc-btn-outline-sky" style="height:34px; text-decoration:none; font-size:12px;">
                        <i class="fas fa-file-pdf"></i> Abrir Cotação / Orçamento
                    </a>` : ''}
                ${oc.anexo_nf_url ? `
                    <a href="${escaparHtmlOc(oc.anexo_nf_url)}" target="_blank" rel="noopener" class="oc-btn oc-btn-save" style="height:34px; text-decoration:none; font-size:12px;">
                        <i class="fas fa-receipt"></i> Abrir Nota Fiscal / Comprovante
                    </a>` : ''}
            </div>
        </div>` : '';

    conteudo.innerHTML = `
        ${painelWorkflowHtml}

        <!-- Faixa Executiva -->
        <div class="oc-ficha-hero">
            <div>
                <div class="oc-ficha-lbl">Valor Total da Ordem (${escaparHtmlOc(regime)})</div>
                <div style="font-size: ${semValor ? '16px' : '22px'}; font-weight: 800; color: ${regime === 'Garantia / Sem Custo' ? '#34d399' : (regime === 'Valor a Definir' ? '#fbbf24' : '#38bdf8')}; font-variant-numeric: tabular-nums;">${formatarValorRegimeTextoOc(oc)}</div>
            </div>
            <div>
                <div class="oc-ficha-lbl">Solicitante</div>
                <div class="oc-ficha-val" style="font-weight: 600;">${escaparHtmlOc(oc.solicitante || oc.criado_por || '—')}</div>
            </div>
            <div>
                <div class="oc-ficha-lbl">Emissão / Previsão</div>
                <div class="oc-ficha-val">${formatarDataBrOc(oc.data_emissao)} <span style="color:#64748b;">/</span> ${formatarDataBrOc(oc.data_previsao)}</div>
            </div>
            <div>
                <div class="oc-ficha-lbl">Status / Prioridade</div>
                <div class="oc-ficha-val" style="font-weight: 600;">${escaparHtmlOc(oc.status)} <span style="color:#64748b;">•</span> ${escaparHtmlOc(oc.prioridade)}</div>
            </div>
        </div>

        <div class="oc-section">
            <div class="oc-section-title"><span><i class="fas fa-building" style="margin-right:6px;"></i> 1. Dados do Parceiro</span></div>
            <div class="oc-grid-3">
                <div><div class="oc-ficha-lbl">Razão Social / Nome</div><div class="oc-ficha-val" style="font-weight:600;">${escaparHtmlOc(oc.parceiro_nome)}</div></div>
                <div><div class="oc-ficha-lbl">CNPJ / CPF</div><div class="oc-ficha-val" style="font-family:ui-monospace,monospace;">${escaparHtmlOc(oc.parceiro_cpf_cnpj || '—')}</div></div>
                <div><div class="oc-ficha-lbl">Contato</div><div class="oc-ficha-val">${escaparHtmlOc(oc.parceiro_contato || '—')}</div></div>
            </div>
        </div>

        <div class="oc-section">
            <div class="oc-section-title"><span><i class="fas fa-truck" style="margin-right:6px;"></i> 2. Aplicação & Condições Financeiras</span></div>
            <div class="oc-grid-4">
                <div><div class="oc-ficha-lbl">Centro de Custo</div><div class="oc-ficha-val">${escaparHtmlOc(oc.centro_custo || '—')}</div></div>
                <div><div class="oc-ficha-lbl">Placa / Equipamento</div><div class="oc-ficha-val">${escaparHtmlOc(oc.placa_equipamento || '—')}</div></div>
                <div><div class="oc-ficha-lbl">Nº OS Vinculada</div><div class="oc-ficha-val">${escaparHtmlOc(oc.numero_os || '—')}</div></div>
                <div><div class="oc-ficha-lbl">Local Entrega / Execução</div><div class="oc-ficha-val">${escaparHtmlOc(oc.local_entrega || '—')}</div></div>
                <div><div class="oc-ficha-lbl">Forma de Pagamento</div><div class="oc-ficha-val">${escaparHtmlOc(oc.forma_pagamento || '—')}</div></div>
                <div><div class="oc-ficha-lbl">Condição / Prazo</div><div class="oc-ficha-val">${escaparHtmlOc(oc.condicao_pagamento || '—')}</div></div>
                <div><div class="oc-ficha-lbl">Nº Nota Fiscal</div><div class="oc-ficha-val">${escaparHtmlOc(oc.numero_nf || '—')}</div></div>
                <div><div class="oc-ficha-lbl">Aprovado Por</div><div class="oc-ficha-val">${escaparHtmlOc(oc.aprovado_por || '—')}</div></div>
            </div>
        </div>

        <div class="oc-section">
            <div class="oc-section-title"><span><i class="fas fa-list" style="margin-right:6px;"></i> 3. Itens e Serviços (${itens.length})</span></div>
            <div style="overflow-x:auto; border: 1px solid #1e293b; border-radius: 8px;">
                <table style="width:100%; border-collapse:collapse; font-size:12.5px;">
                    <thead>
                        <tr style="background:#070d1a; color:#94a3b8; font-size:10.5px; text-transform:uppercase;">
                            <th style="padding:9px 10px; text-align:center; width:46px;">Item</th>
                            <th style="padding:9px 10px; text-align:left;">Descrição</th>
                            <th style="padding:9px 10px; text-align:center; width:64px;">Unid.</th>
                            <th style="padding:9px 10px; text-align:right; width:76px;">Qtd.</th>
                            <th style="padding:9px 10px; text-align:right; width:115px;">Vlr. Unit.</th>
                            <th style="padding:9px 10px; text-align:right; width:120px;">Subtotal</th>
                        </tr>
                    </thead>
                    <tbody>${linhasItens}</tbody>
                </table>
            </div>
            <div style="display:flex; justify-content:flex-end; padding-top:6px;">
                <div style="min-width: 280px; background:#070d1a; border:1px solid #1e293b; border-radius:9px; padding:10px 14px; display:flex; flex-direction:column; gap:5px; font-size:12.5px;">
                    <div style="display:flex; justify-content:space-between; color:#94a3b8;"><span>Subtotal:</span><strong style="color:#e2e8f0;">${semValor ? txtSemValor : formatarMoedaOc(oc.subtotal)}</strong></div>
                    <div style="display:flex; justify-content:space-between; color:#94a3b8;"><span>Desconto:</span><strong style="color:#fb7185;">${semValor ? '—' : '- ' + formatarMoedaOc(oc.desconto)}</strong></div>
                    <div style="display:flex; justify-content:space-between; color:#94a3b8;"><span>Frete / Despesas:</span><strong style="color:#e2e8f0;">${semValor ? '—' : '+ ' + formatarMoedaOc(oc.frete_despesas)}</strong></div>
                    <div style="display:flex; justify-content:space-between; border-top:1px solid #1e293b; padding-top:6px; margin-top:2px; font-size:14.5px; color:#38bdf8; font-weight:800;"><span>TOTAL GERAL:</span><span>${formatarValorRegimeTextoOc(oc)}</span></div>
                </div>
            </div>
        </div>

        ${blocoAnexosHtml}

        ${oc.observacoes ? `
        <div class="oc-section">
            <div class="oc-section-title"><span><i class="fas fa-sticky-note" style="margin-right:6px;"></i> 4. Observações / Escopo Técnico</span></div>
            <div style="font-size:12.5px; color:#cbd5e1; white-space:pre-line; line-height:1.55;">${escaparHtmlOc(oc.observacoes)}</div>
        </div>` : ''}
    `;

    modal.classList.add('aberto');
};

window.fecharFichaOc = function () {
    document.getElementById('modalFichaOc')?.classList.remove('aberto');
};

window.editarOrdemDaFicha = function () {
    const oc = __ordemFichaAtual;
    window.fecharFichaOc();
    if (oc) window.abrirModalOrdemCompra(oc, false);
};

window.alterarStatusRapidoDaFicha = async function (novoStatus) {
    const oc = __ordemFichaAtual;
    const client = getSupabaseOc();
    if (!oc || !client) return;

    const niveis = typeof window.obterNiveisOc === 'function' ? window.obterNiveisOc() : { editar: true, aprovar: true };

    if (novoStatus === 'Aprovada' && !oc.gerente_assinado_em && !oc.gerente_assinatura_cod) {
        notificarOc('A aprovação definitiva exige a confirmação e assinatura digital do Gerente com PIN.', 'warning');
        return;
    }
    if ((novoStatus === 'Em Execução' || novoStatus === 'Concluída') && !['Aprovada', 'Em Execução', 'Concluída'].includes(oc.status)) {
        notificarOc('A ordem só pode entrar em execução após a assinatura digital do Gerente.', 'warning');
        return;
    }
    if (novoStatus === 'Cancelada' && !niveis.aprovar && !niveis.isAdmin) {
        notificarOc('Apenas perfis com permissão de aprovação ou administração podem cancelar ordens.', 'error');
        return;
    }

    const update = { status: novoStatus, updated_at: new Date().toISOString() };

    try {
        const { error } = await client
            .from('suprimentos_ordens_compra')
            .update(update)
            .eq('id', oc.id);
        if (error) throw error;

        if (novoStatus === 'Cancelada') {
            await client
                .from('assinaturas_pendencias')
                .update({ status: 'CANCELADO' })
                .eq('documento_tipo', 'ORDEM_COMPRA')
                .eq('documento_id', String(oc.id))
                .eq('status', 'PENDENTE');
            if (typeof window.atualizarIndicadorAssinaturaHeader === 'function') {
                await window.atualizarIndicadorAssinaturaHeader();
            }
        }

        oc.status = novoStatus;
        notificarOc(`Status alterado para "${novoStatus}".`, 'success');
        await window.carregarOrdensCompra();
        await window.abrirFichaOc(oc.id);
    } catch (err) {
        notificarOc('Erro ao atualizar status: ' + err.message, 'error');
    }
};

window.imprimirFichaOc = async function () {
    const oc = __ordemFichaAtual;
    if (!oc) return;

    const assinaturas = typeof window.obterAssinaturasDocumento === 'function'
        ? await window.obterAssinaturasDocumento('ORDEM_COMPRA', String(oc.id), false)
        : [];
    const blocoAssinaturasHtml = typeof window.renderizarBlocoAssinaturasImpressaoOc === 'function'
        ? window.renderizarBlocoAssinaturasImpressaoOc(oc, assinaturas)
        : '';

    const regime = obterRegimeOc(oc);
    const semValor = regime === 'Garantia / Sem Custo' || regime === 'Valor a Definir';
    const txtSemValor = regime === 'Garantia / Sem Custo' ? 'Sem custo' : 'A definir';

    const itens = Array.isArray(oc.itens) ? oc.itens : [];
    const val = (v) => (v && String(v).trim()) ? escaparHtmlOc(v) : '—';
    const dataGeracao = new Date().toLocaleString('pt-BR');
    const logoUrl = new URL('assets/logo.png', window.location.href).href;

    const linhas = itens.map((it, i) => `
        <tr>
            <td class="col-center">${String(i + 1).padStart(2, '0')}</td>
            <td class="col-desc">${escaparHtmlOc(it.descricao)}</td>
            <td class="col-center">${escaparHtmlOc(it.unidade)}</td>
            <td class="col-right">${Number(it.quantidade || 0).toLocaleString('pt-BR')}</td>
            <td class="col-right">${semValor ? txtSemValor : formatarMoedaOc(it.valor_unitario)}</td>
            <td class="col-right col-bold">${semValor ? txtSemValor : formatarMoedaOc(it.subtotal)}</td>
        </tr>
    `).join('');

    const html = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="UTF-8">
<title>${escaparHtmlOc(oc.numero_ordem)} - ${escaparHtmlOc(oc.parceiro_nome)}</title>
<style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
        font-family: "Segoe UI", Arial, Helvetica, sans-serif;
        color: #0f172a;
        background: #ffffff;
        padding: 20px;
        font-size: 11px;
        line-height: 1.4;
        -webkit-print-color-adjust: exact;
        print-color-adjust: exact;
    }
    .doc-wrap {
        max-width: 820px;
        margin: 0 auto;
    }

    /* Cabeçalho Corporativo Monocromático */
    .doc-header {
        display: grid;
        grid-template-columns: 1.35fr 0.95fr;
        border: 1.5px solid #0f172a;
        margin-bottom: 14px;
    }
    .doc-company {
        padding: 12px 14px;
        display: flex;
        align-items: center;
        gap: 14px;
        border-right: 1.5px solid #0f172a;
    }
    .doc-logo {
        max-height: 52px;
        max-width: 110px;
        object-fit: contain;
        filter: grayscale(100%) contrast(1.15);
    }
    .doc-company-name {
        font-size: 14px;
        font-weight: 800;
        letter-spacing: 0.02em;
        text-transform: uppercase;
        color: #0f172a;
    }
    .doc-company-meta {
        font-size: 10px;
        color: #334155;
        margin-top: 2px;
    }
    .doc-order-box {
        display: flex;
        flex-direction: column;
        justify-content: space-between;
    }
    .doc-order-top {
        background: #0f172a;
        color: #ffffff;
        padding: 7px 12px;
        text-align: center;
    }
    .doc-order-type {
        font-size: 9.5px;
        text-transform: uppercase;
        letter-spacing: 0.08em;
        opacity: 0.85;
    }
    .doc-order-num {
        font-size: 15px;
        font-weight: 800;
        letter-spacing: 0.04em;
        margin-top: 1px;
    }
    .doc-order-meta {
        display: grid;
        grid-template-columns: 1fr 1fr;
        font-size: 10px;
    }
    .doc-order-meta div {
        padding: 5px 10px;
        border-top: 1px solid #cbd5e1;
    }
    .doc-order-meta div:nth-child(odd) {
        border-right: 1px solid #cbd5e1;
    }

    /* Blocos Estruturados */
    .sec {
        border: 1px solid #94a3b8;
        margin-bottom: 12px;
        page-break-inside: avoid;
    }
    .sec-head {
        background: #f1f5f9;
        border-bottom: 1px solid #94a3b8;
        padding: 5px 10px;
        font-size: 10px;
        font-weight: 800;
        text-transform: uppercase;
        letter-spacing: 0.06em;
        color: #0f172a;
    }
    .kv-grid {
        display: grid;
        grid-template-columns: repeat(3, 1fr);
    }
    .kv-grid-4 {
        display: grid;
        grid-template-columns: repeat(4, 1fr);
    }
    .kv-cell {
        padding: 6px 10px;
        border-right: 1px solid #e2e8f0;
        border-bottom: 1px solid #e2e8f0;
    }
    .kv-cell:last-child { border-right: none; }
    .kv-lbl {
        font-size: 8.5px;
        font-weight: 700;
        text-transform: uppercase;
        color: #64748b;
        letter-spacing: 0.04em;
    }
    .kv-val {
        font-size: 11px;
        font-weight: 600;
        color: #0f172a;
        margin-top: 2px;
        word-break: break-word;
    }

    /* Tabela de Itens */
    .items-table {
        width: 100%;
        border-collapse: collapse;
    }
    .items-table th {
        background: #e2e8f0;
        color: #0f172a;
        font-size: 9.5px;
        font-weight: 800;
        text-transform: uppercase;
        padding: 7px 8px;
        border-bottom: 1px solid #94a3b8;
        border-right: 1px solid #cbd5e1;
        text-align: left;
    }
    .items-table th:last-child { border-right: none; }
    .items-table td {
        padding: 7px 8px;
        border-bottom: 1px solid #e2e8f0;
        border-right: 1px solid #e2e8f0;
        font-size: 10.5px;
        vertical-align: top;
    }
    .items-table td:last-child { border-right: none; }
    .items-table tbody tr:nth-child(even) { background: #f8fafc; }
    .col-center { text-align: center !important; }
    .col-right { text-align: right !important; font-variant-numeric: tabular-nums; }
    .col-bold { font-weight: 700; }
    .col-desc { font-weight: 500; }

    /* Rodapé de Totais + Observações */
    .summary-row {
        display: grid;
        grid-template-columns: 1.35fr 0.85fr;
        gap: 12px;
        margin-bottom: 12px;
        page-break-inside: avoid;
    }
    .obs-box {
        border: 1px solid #94a3b8;
        display: flex;
        flex-direction: column;
    }
    .obs-body {
        padding: 8px 10px;
        font-size: 10.5px;
        color: #1e293b;
        white-space: pre-line;
        flex: 1;
        min-height: 78px;
    }
    .totals-box {
        border: 1px solid #94a3b8;
    }
    .tot-line {
        display: flex;
        justify-content: space-between;
        padding: 6px 10px;
        border-bottom: 1px solid #e2e8f0;
        font-size: 10.5px;
    }
    .tot-line strong { font-variant-numeric: tabular-nums; }
    .tot-final {
        display: flex;
        justify-content: space-between;
        padding: 8px 10px;
        background: #0f172a;
        color: #ffffff;
        font-size: 12.5px;
        font-weight: 800;
        font-variant-numeric: tabular-nums;
    }

    /* Assinaturas Digitais Monocromáticas */
    .sigs {
        display: grid;
        grid-template-columns: repeat(3, 1fr);
        gap: 18px;
        margin-top: 22px;
        page-break-inside: avoid;
    }
    .sig-col {
        text-align: center;
        display: flex;
        flex-direction: column;
        justify-content: flex-end;
    }
    .sig-rubrica-slot {
        height: 54px;
        display: flex;
        align-items: center;
        justify-content: center;
        margin-bottom: 4px;
    }
    .sig-rubrica-img {
        max-height: 50px;
        max-width: 100%;
        object-fit: contain;
        filter: grayscale(100%) contrast(125%);
    }
    .sig-pending-txt {
        font-size: 8.5px;
        color: #64748b;
        font-style: italic;
    }
    .sig-line {
        border-top: 1px solid #0f172a;
        padding-top: 5px;
        font-size: 10px;
        font-weight: 700;
        color: #0f172a;
    }
    .sig-sub {
        font-size: 9px;
        color: #334155;
        margin-top: 2px;
    }
    .sig-code {
        font-family: ui-monospace, Menlo, Consolas, monospace;
        font-size: 8px;
        color: #475569;
        margin-top: 4px;
        padding-top: 3px;
        border-top: 1px dashed #cbd5e1;
        line-height: 1.3;
    }
    .doc-footer {
        margin-top: 22px;
        padding-top: 8px;
        border-top: 1px dashed #cbd5e1;
        display: flex;
        justify-content: space-between;
        font-size: 9px;
        color: #64748b;
    }
    @media print {
        body { padding: 0; }
        @page { size: A4 portrait; margin: 12mm; }
    }
</style>
</head>
<body>
<div class="doc-wrap">
    <!-- Cabeçalho -->
    <div class="doc-header">
        <div class="doc-company">
            <img src="${logoUrl}" alt="Serranalog" class="doc-logo" onerror="this.style.display='none'">
            <div>
                <div class="doc-company-name">Serranalog Florestal LTDA</div>
                <div class="doc-company-meta">CNPJ: 64.120.338/0001-60</div>
                <div class="doc-company-meta">Departamento de Suprimentos & Logística</div>
            </div>
        </div>
        <div class="doc-order-box">
            <div class="doc-order-top">
                <div class="doc-order-type">${escaparHtmlOc(oc.tipo_ordem)}</div>
                <div class="doc-order-num">${escaparHtmlOc(oc.numero_ordem)}</div>
            </div>
            <div class="doc-order-meta">
                <div><strong>Emissão:</strong> ${formatarDataBrOc(oc.data_emissao)}</div>
                <div><strong>Previsão:</strong> ${formatarDataBrOc(oc.data_previsao)}</div>
                <div><strong>Status:</strong> ${val(oc.status)}</div>
                <div><strong>Prioridade:</strong> ${val(oc.prioridade)}</div>
            </div>
        </div>
    </div>

    <!-- 1. Parceiro -->
    <div class="sec">
        <div class="sec-head">1. Dados do Fornecedor / Cliente</div>
        <div class="kv-grid">
            <div class="kv-cell" style="grid-column: span 2;">
                <div class="kv-lbl">Razão Social / Nome</div>
                <div class="kv-val">${val(oc.parceiro_nome)}</div>
            </div>
            <div class="kv-cell">
                <div class="kv-lbl">CNPJ / CPF</div>
                <div class="kv-val">${val(oc.parceiro_cpf_cnpj)}</div>
            </div>
            <div class="kv-cell" style="grid-column: span 2; border-bottom: none;">
                <div class="kv-lbl">Contato / Telefone</div>
                <div class="kv-val">${val(oc.parceiro_contato)}</div>
            </div>
            <div class="kv-cell" style="border-bottom: none;">
                <div class="kv-lbl">Solicitante</div>
                <div class="kv-val">${val(oc.solicitante || oc.criado_por)}</div>
            </div>
        </div>
    </div>

    <!-- 2. Aplicação e Condições -->
    <div class="sec">
        <div class="sec-head">2. Aplicação Operacional e Condições Comerciais</div>
        <div class="kv-grid-4">
            <div class="kv-cell">
                <div class="kv-lbl">Centro de Custo</div>
                <div class="kv-val">${val(oc.centro_custo)}</div>
            </div>
            <div class="kv-cell">
                <div class="kv-lbl">Placa / Equipamento</div>
                <div class="kv-val">${val(oc.placa_equipamento)}</div>
            </div>
            <div class="kv-cell">
                <div class="kv-lbl">Nº OS Vinculada</div>
                <div class="kv-val">${val(oc.numero_os)}</div>
            </div>
            <div class="kv-cell">
                <div class="kv-lbl">Nº Nota Fiscal</div>
                <div class="kv-val">${val(oc.numero_nf)}</div>
            </div>
            <div class="kv-cell" style="grid-column: span 2; border-bottom: none;">
                <div class="kv-lbl">Local de Entrega / Execução</div>
                <div class="kv-val">${val(oc.local_entrega)}</div>
            </div>
            <div class="kv-cell" style="border-bottom: none;">
                <div class="kv-lbl">Forma de Pagamento</div>
                <div class="kv-val">${val(oc.forma_pagamento)}</div>
            </div>
            <div class="kv-cell" style="border-bottom: none;">
                <div class="kv-lbl">Condição / Prazo</div>
                <div class="kv-val">${val(oc.condicao_pagamento)}</div>
            </div>
        </div>
    </div>

    <!-- 3. Itens -->
    <div class="sec">
        <div class="sec-head">3. Discriminação dos Itens / Serviços</div>
        <table class="items-table">
            <thead>
                <tr>
                    <th class="col-center" style="width: 42px;">Item</th>
                    <th>Descrição do Produto / Serviço</th>
                    <th class="col-center" style="width: 54px;">Unid.</th>
                    <th class="col-right" style="width: 66px;">Qtd.</th>
                    <th class="col-right" style="width: 96px;">Vlr. Unitário</th>
                    <th class="col-right" style="width: 104px;">Subtotal</th>
                </tr>
            </thead>
            <tbody>${linhas}</tbody>
        </table>
    </div>

    <!-- 4. Observações + Resumo Financeiro -->
    <div class="summary-row">
        <div class="obs-box">
            <div class="sec-head">4. Observações / Escopo Técnico</div>
            <div class="obs-body">${oc.observacoes ? escaparHtmlOc(oc.observacoes) : 'Sem observações adicionais. Favor mencionar o número desta ordem na Nota Fiscal.'}</div>
        </div>
        <div class="totals-box">
            <div class="sec-head">Resumo Financeiro (${escaparHtmlOc(regime)})</div>
            <div class="tot-line"><span>Subtotal dos Itens</span><strong>${semValor ? txtSemValor : formatarMoedaOc(oc.subtotal)}</strong></div>
            <div class="tot-line"><span>Desconto</span><strong>${semValor ? '—' : '- ' + formatarMoedaOc(oc.desconto)}</strong></div>
            <div class="tot-line"><span>Frete / Despesas</span><strong>${semValor ? '—' : '+ ' + formatarMoedaOc(oc.frete_despesas)}</strong></div>
            <div class="tot-final"><span>TOTAL GERAL</span><span>${formatarValorRegimeTextoOc(oc)}</span></div>
        </div>
    </div>

    <!-- Assinaturas Digitais / Físicas -->
    ${blocoAssinaturasHtml}

    <div class="doc-footer">
        <span>Documento gerado pelo SGC — Serranalog Florestal LTDA</span>
        <span>Emitido em: ${dataGeracao}</span>
    </div>
</div>
<script>window.onload = function() { setTimeout(function() { window.print(); }, 250); };<\/script>
</body>
</html>`;

    const win = window.open('', '_blank', 'width=940,height=760');
    if (!win) {
        notificarOc('Permita pop-ups no navegador para imprimir a ordem.', 'error');
        return;
    }
    win.document.open();
    win.document.write(html);
    win.document.close();
};

// ==================== EXPORTAÇÃO CSV & EXCLUSÃO ====================
window.exportarOrdensCompraCSV = function () {
    if (!__listaOrdensCompra || __listaOrdensCompra.length === 0) {
        notificarOc('Não há ordens carregadas para exportar.', 'info');
        return;
    }

    const cab = ['Nº Ordem', 'Tipo', 'Regime Financeiro', 'Status', 'Prioridade', 'Parceiro', 'CNPJ/CPF', 'Solicitante', 'Emissão', 'Previsão', 'Centro Custo', 'Placa', 'OS', 'Forma Pagto', 'NF', 'Valor Total'];
    const esc = (v) => `"${String(v || '').replace(/"/g, '""')}"`;

    const rows = __listaOrdensCompra.map(o => [
        o.numero_ordem, o.tipo_ordem, obterRegimeOc(o), o.status, o.prioridade, o.parceiro_nome,
        o.parceiro_cpf_cnpj, o.solicitante || o.criado_por, formatarDataBrOc(o.data_emissao), formatarDataBrOc(o.data_previsao),
        o.centro_custo, o.placa_equipamento, o.numero_os, o.forma_pagamento, o.numero_nf,
        obterRegimeOc(o) === 'Com Custo' ? Number(o.valor_total || 0).toFixed(2).replace('.', ',') : formatarValorRegimeTextoOc(o)
    ].map(esc).join(';'));

    const csv = '\uFEFF' + [cab.map(esc).join(';'), ...rows].join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ordens_compra_servicos_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    notificarOc('Relatório CSV exportado com sucesso!', 'success');
};

window.excluirOrdemCompra = async function (id) {
    const niveis = typeof window.obterNiveisOc === 'function' ? window.obterNiveisOc() : { excluir: true, isSuper: false };
    if (!niveis.excluir) {
        notificarOc('Seu perfil não possui permissão para excluir Ordens de Compra.', 'error');
        return;
    }

    const oc = __listaOrdensCompra.find(o => Number(o.id) === Number(id));
    if (!oc) return;

    if (!niveis.isSuper && ['Aprovada', 'Em Execução', 'Concluída'].includes(oc.status)) {
        notificarOc('Ordens já aprovadas ou concluídas não podem ser excluídas. Utilize Cancelar para preservar a auditoria.', 'warning');
        return;
    }

    let confirmado = false;
    if (typeof Swal !== 'undefined') {
        const res = await Swal.fire({
            title: 'Excluir ordem?',
            text: `Deseja remover "${oc.numero_ordem} - ${oc.parceiro_nome}"?`,
            icon: 'warning',
            showCancelButton: true,
            confirmButtonColor: '#e11d48',
            cancelButtonColor: '#334155',
            confirmButtonText: 'Sim, excluir',
            cancelButtonText: 'Cancelar',
            background: '#0f172a',
            color: '#f8fafc'
        });
        confirmado = res.isConfirmed;
    } else {
        confirmado = confirm(`Deseja excluir "${oc.numero_ordem}"?`);
    }

    if (!confirmado) return;
    const client = getSupabaseOc();
    if (!client) return;

    try {
        const { error } = await client
            .from('suprimentos_ordens_compra')
            .delete()
            .eq('id', id);
        if (error) throw error;

        notificarOc('Ordem excluída com sucesso.', 'success');
        await window.carregarOrdensCompra();
        if (typeof window.atualizarIndicadorAssinaturaHeader === 'function') {
            window.atualizarIndicadorAssinaturaHeader();
        }
    } catch (err) {
        notificarOc('Erro ao excluir: ' + err.message, 'error');
    }
};