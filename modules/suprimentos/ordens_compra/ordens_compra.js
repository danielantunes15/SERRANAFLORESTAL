// ==================== modules/suprimentos/ordens_compra/ordens_compra.js ====================
// CORE: Estado, Helpers, Escopo/Visibilidade, KPIs, Filtros, Tabela, Paginação, CSV e Exclusão

window.__listaOrdensCompra = [];
window.__paginaAtualOc = 1;
window.__totalFiltradosOc = 0;
window.__ordemFichaAtual = null;
window.__apenasMinhaAcaoOc = false;

let __timerBuscaOc = null;
const ITENS_POR_PAGINA_OC = 40;
window.BUCKET_ANEXOS_OC = 'suprimentos';

// ==================== HELPERS COMPARTILHADOS ====================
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

function obterDadosHospedagemOc(oc) {
    if (!oc || !oc.dados_hospedagem) return null;
    if (typeof oc.dados_hospedagem === 'string') {
        try { return JSON.parse(oc.dados_hospedagem); } catch (e) { return null; }
    }
    return typeof oc.dados_hospedagem === 'object' ? oc.dados_hospedagem : null;
}

function formatarResumoHospedagemOc(oc) {
    const h = obterDadosHospedagemOc(oc);
    if (!h) return '';
    const partes = [];
    const pessoas = Number(h.qtd_pessoas || 0);
    const dias = Number(h.qtd_dias || 0);
    if (pessoas > 0 && dias > 0) {
        partes.push(`${pessoas} ${pessoas === 1 ? 'pessoa' : 'pessoas'} × ${dias} ${dias === 1 ? 'dia' : 'dias'}`);
    } else if (pessoas > 0) {
        partes.push(`${pessoas} ${pessoas === 1 ? 'pessoa' : 'pessoas'}`);
    } else if (dias > 0) {
        partes.push(`${dias} ${dias === 1 ? 'dia' : 'dias'}`);
    }
    if (h.frente_fazenda) partes.push(h.frente_fazenda);
    if (h.data_checkin && h.data_checkout) {
        partes.push(`${formatarDataBrOc(h.data_checkin)} a ${formatarDataBrOc(h.data_checkout)}`);
    }
    return partes.join(' • ');
}

function obterDadosLavadorOc(oc) {
    if (!oc || !oc.dados_lavador) return null;
    if (typeof oc.dados_lavador === 'string') {
        try { return JSON.parse(oc.dados_lavador); } catch (e) { return null; }
    }
    return typeof oc.dados_lavador === 'object' ? oc.dados_lavador : null;
}

function formatarResumoLavadorOc(oc) {
    const l = obterDadosLavadorOc(oc);
    if (!l) return '';
    const partes = [];
    const cam = Number(l.caminhoes_semana || 0);
    const lev = Number(l.leves_semana || 0);
    const sem = Number(l.qtd_semanas || 0);
    if (cam > 0) partes.push(`${cam} ${cam === 1 ? 'caminhão' : 'caminhões'}/sem`);
    if (lev > 0) partes.push(`${lev} ${lev === 1 ? 'leve' : 'leves'}/sem`);
    if (sem > 0) partes.push(`${sem} ${sem === 1 ? 'semana' : 'semanas'}`);
    return partes.join(' • ');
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

// Limpa qualquer autofill indevido do navegador no campo de busca
window.garantirBuscaOcLimpa = function () {
    const elBusca = document.getElementById('filtroOcBusca');
    if (!elBusca) return;
    if (document.activeElement !== elBusca) {
        elBusca.setAttribute('readonly', 'readonly');
    }
    const u = obterUsuarioLogadoOc();
    const valUpper = String(elBusca.value || '').trim().toUpperCase();
    if (u && u.username && valUpper === String(u.username).trim().toUpperCase() && document.activeElement !== elBusca) {
        elBusca.value = '';
    }
};

// ==================== INICIALIZAÇÃO ====================
window.initSuprimentosOrdens = async function () {
    window.__paginaAtualOc = 1;
    window.__apenasMinhaAcaoOc = false;

    const elBusca = document.getElementById('filtroOcBusca');
    if (elBusca) {
        elBusca.value = '';
        elBusca.setAttribute('readonly', 'readonly');
    }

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
    window.garantirBuscaOcLimpa();
    await Promise.all([
        carregarKPIsOc(),
        executarConsultaOrdensCompra(window.__paginaAtualOc)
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
    window.__apenasMinhaAcaoOc = false;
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
    window.__apenasMinhaAcaoOc = !window.__apenasMinhaAcaoOc;
    const btn = document.getElementById('btnFiltroMinhaAcaoOc');
    if (btn) btn.classList.toggle('ativo', window.__apenasMinhaAcaoOc);
    if (window.__apenasMinhaAcaoOc) {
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
    if (btn) btn.classList.toggle('visivel', Boolean(b || t || s || p || per || window.__apenasMinhaAcaoOc));
}

window.limparFiltrosOrdensCompra = function () {
    ['filtroOcBusca', 'filtroOcTipo', 'filtroOcStatus', 'filtroOcPrioridade', 'filtroOcPeriodo'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.value = '';
    });
    window.__apenasMinhaAcaoOc = false;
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

    window.garantirBuscaOcLimpa();
    window.__paginaAtualOc = pagina;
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

        if (window.__apenasMinhaAcaoOc) {
            const { data, error } = await query.limit(500);
            if (error) throw error;
            const filtradas = (data || []).filter(oc => ordemAguardaMinhaAcaoOc(oc));
            window.__totalFiltradosOc = filtradas.length;
            window.__listaOrdensCompra = filtradas.slice(from, to + 1);
        } else {
            const { data, count, error } = await query.range(from, to);
            if (error) throw error;
            window.__listaOrdensCompra = data || [];
            window.__totalFiltradosOc = count || 0;
        }

        renderizarTabelaOrdensCompra(window.__listaOrdensCompra);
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

    if (window.__totalFiltradosOc === 0) {
        bar.style.display = 'none';
        return;
    }

    const totalPags = Math.max(1, Math.ceil(window.__totalFiltradosOc / ITENS_POR_PAGINA_OC));
    const ini = ((window.__paginaAtualOc - 1) * ITENS_POR_PAGINA_OC) + 1;
    const fim = Math.min(window.__paginaAtualOc * ITENS_POR_PAGINA_OC, window.__totalFiltradosOc);

    bar.style.display = 'flex';
    document.getElementById('infoPagOc').textContent = `Exibindo ${ini}–${fim} de ${window.__totalFiltradosOc} ordens`;
    document.getElementById('numPagOc').textContent = `Página ${window.__paginaAtualOc} de ${totalPags}`;

    const btnAnt = document.getElementById('btnPagOcAnt');
    const btnProx = document.getElementById('btnPagOcProx');
    if (btnAnt) { btnAnt.disabled = window.__paginaAtualOc <= 1; btnAnt.style.opacity = window.__paginaAtualOc <= 1 ? '0.45' : '1'; }
    if (btnProx) { btnProx.disabled = window.__paginaAtualOc >= totalPags; btnProx.style.opacity = window.__paginaAtualOc >= totalPags ? '0.45' : '1'; }
}

window.mudarPaginaOc = function (delta) {
    const totalPags = Math.max(1, Math.ceil(window.__totalFiltradosOc / ITENS_POR_PAGINA_OC));
    const nova = window.__paginaAtualOc + delta;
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
        if (oc.tipo_ordem === 'Hospedagem / Alimentação') { tBg = 'rgba(16, 185, 129, 0.14)'; tCor = '#34d399'; tBd = 'rgba(52, 211, 153, 0.35)'; }
        if (oc.tipo_ordem === 'Serviço de Lavador') { tBg = 'rgba(6, 182, 212, 0.14)'; tCor = '#22d3ee'; tBd = 'rgba(34, 211, 238, 0.38)'; }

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

        const resumoHosp = formatarResumoHospedagemOc(oc);
        const resumoLav = formatarResumoLavadorOc(oc);
        const aplicacao = [
            oc.centro_custo,
            oc.placa_equipamento ? `Frota: ${oc.placa_equipamento}` : '',
            oc.numero_os ? `OS: ${oc.numero_os}` : ''
        ].filter(Boolean).join(' • ');

        const aplicacaoHtml = [
            aplicacao ? `<div>${escaparHtmlOc(aplicacao)}</div>` : '',
            resumoHosp ? `<div style="font-size:11.5px; color:#34d399; margin-top:2px;"><i class="fas fa-hotel" style="margin-right:4px; font-size:10px;"></i>${escaparHtmlOc(resumoHosp)}</div>` : '',
            resumoLav ? `<div style="font-size:11.5px; color:#22d3ee; margin-top:2px;"><i class="fas fa-tint" style="margin-right:4px; font-size:10px;"></i>${escaparHtmlOc(resumoLav)}</div>` : ''
        ].filter(Boolean).join('') || '<span style="color:#475569;">—</span>';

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
                    ${aplicacaoHtml}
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

// ==================== EXPORTAÇÃO CSV & EXCLUSÃO ====================
window.exportarOrdensCompraCSV = function () {
    if (!window.__listaOrdensCompra || window.__listaOrdensCompra.length === 0) {
        notificarOc('Não há ordens carregadas para exportar.', 'info');
        return;
    }

    const cab = [
        'Nº Ordem', 'Tipo', 'Regime Financeiro', 'Status', 'Prioridade', 'Parceiro', 'CNPJ/CPF',
        'Solicitante', 'Emissão', 'Previsão', 'Centro Custo', 'Placa', 'OS',
        'Modalidade Hosp.', 'Período Estadia', 'Qtd. Dias', 'Qtd. Pessoas', 'Frente / Fazenda',
        'Tipo Lavagem', 'Caminhões/Sem', 'Carros Leves/Sem', 'Qtd. Semanas',
        'Forma Pagto', 'NF', 'Valor Total'
    ];
    const esc = (v) => `"${String(v || '').replace(/"/g, '""')}"`;

    const rows = window.__listaOrdensCompra.map(o => {
        const h = obterDadosHospedagemOc(o);
        const l = obterDadosLavadorOc(o);
        const periodoHosp = (h && h.data_checkin && h.data_checkout)
            ? `${formatarDataBrOc(h.data_checkin)} a ${formatarDataBrOc(h.data_checkout)}`
            : '';

        return [
            o.numero_ordem, o.tipo_ordem, obterRegimeOc(o), o.status, o.prioridade, o.parceiro_nome,
            o.parceiro_cpf_cnpj, o.solicitante || o.criado_por, formatarDataBrOc(o.data_emissao), formatarDataBrOc(o.data_previsao),
            o.centro_custo, o.placa_equipamento, o.numero_os,
            h?.modalidade || '', periodoHosp, h?.qtd_dias || '', h?.qtd_pessoas || '', h?.frente_fazenda || '',
            l?.tipo_lavagem || '', l?.caminhoes_semana || '', l?.leves_semana || '', l?.qtd_semanas || '',
            o.forma_pagamento, o.numero_nf,
            obterRegimeOc(o) === 'Com Custo' ? Number(o.valor_total || 0).toFixed(2).replace('.', ',') : formatarValorRegimeTextoOc(o)
        ].map(esc).join(';');
    });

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

    const oc = window.__listaOrdensCompra.find(o => Number(o.id) === Number(id));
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