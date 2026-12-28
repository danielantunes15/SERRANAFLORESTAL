// ==================== modules/suprimentos/painel/suprimentos_painel.js ====================

let __catalogoServicosSup = [];
let __timerBuscaFornSup = null;

function getSupabasePainelSup() {
    if (typeof supabaseClient !== 'undefined' && supabaseClient) return supabaseClient;
    if (window.supabaseClient) return window.supabaseClient;
    if (typeof db !== 'undefined' && db) {
        if (db.supabase) return db.supabase;
        if (db.client) return db.client;
    }
    return null;
}

function escSup(str) {
    return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function moedaSup(v) {
    return Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function dataBrSup(iso) {
    if (!iso) return '—';
    const p = String(iso).slice(0, 10).split('-');
    return p.length === 3 ? `${p[2]}/${p[1]}/${p[0]}` : iso;
}

function notificarSup(msg, tipo = 'info') {
    if (typeof window.mostrarToast === 'function') {
        window.mostrarToast(msg, tipo);
    } else if (typeof Swal !== 'undefined') {
        Swal.fire({
            toast: true, position: 'top-end', icon: tipo === 'error' ? 'error' : (tipo === 'success' ? 'success' : 'info'),
            title: msg, showConfirmButton: false, timer: 3000, background: '#0f172a', color: '#f8fafc'
        });
    } else {
        alert(msg);
    }
}

function obterIntervaloSup(periodo) {
    const hoje = new Date();
    const fmt = d => d.toISOString().slice(0, 10);
    const fim = fmt(hoje);
    if (periodo === 'mes_atual') return { ini: fmt(new Date(hoje.getFullYear(), hoje.getMonth(), 1)), fim };
    if (periodo === '30d') { const d = new Date(hoje); d.setDate(d.getDate() - 30); return { ini: fmt(d), fim }; }
    if (periodo === '90d') { const d = new Date(hoje); d.setDate(d.getDate() - 90); return { ini: fmt(d), fim }; }
    if (periodo === 'ano') return { ini: `${hoje.getFullYear()}-01-01`, fim };
    return null;
}

// ==================== INICIALIZAÇÃO & ABAS ====================
window.initSuprimentosPainel = async function () {
    window.alternarAbaSupPainel('monitoramento');
    await window.atualizarPainelSuprimentos();
};

window.atualizarPainelSuprimentos = async function () {
    await Promise.all([
        window.carregarMonitoramentoSuprimentos(),
        window.carregarCatalogoServicosSup()
    ]);
};

window.alternarAbaSupPainel = function (aba) {
    const elMon = document.getElementById('abaSupMonitoramento');
    const elCat = document.getElementById('abaSupCatalogo');
    const btnMon = document.getElementById('tabBtnSupMonitor');
    const btnCat = document.getElementById('tabBtnSupCatalogo');
    const wrapPer = document.getElementById('wrapFiltroPeriodoSup');

    const ehMon = aba === 'monitoramento';
    if (elMon) elMon.style.display = ehMon ? 'flex' : 'none';
    if (elCat) elCat.style.display = ehMon ? 'none' : 'flex';
    if (btnMon) btnMon.classList.toggle('ativo', ehMon);
    if (btnCat) btnCat.classList.toggle('ativo', !ehMon);
    if (wrapPer) wrapPer.style.display = ehMon ? 'flex' : 'none';
};

// ==================== ABA 1: MONITORAMENTO ====================
window.carregarMonitoramentoSuprimentos = async function () {
    const client = getSupabasePainelSup();
    if (!client) return;

    const periodo = document.getElementById('filtroSupPainelPeriodo')?.value || 'mes_atual';
    const intervalo = obterIntervaloSup(periodo);

    try {
        let q = client
            .from('suprimentos_ordens_compra')
            .select('id, numero_ordem, tipo_ordem, parceiro_nome, data_emissao, data_previsao, valor_total, status')
            .order('id', { ascending: false });

        if (typeof window.aplicarFiltroFilial === 'function') q = window.aplicarFiltroFilial(q);
        if (intervalo) q = q.gte('data_emissao', intervalo.ini).lte('data_emissao', intervalo.fim);

        const { data, error } = await q.limit(1000);
        if (error) throw error;

        const ordens = data || [];
        const ativas = ordens.filter(o => o.status !== 'Cancelada' && o.status !== 'Reprovada');
        const aprovadas = ativas.filter(o => ['Aprovada', 'Em Execução', 'Concluída'].includes(o.status));
        const pendentes = ativas.filter(o => ['Rascunho', 'Aguardando Supervisor', 'Aguardando Coordenador', 'Aguardando Aprovação', 'Aguardando Assinatura'].includes(o.status));

        const hojeIso = new Date().toISOString().slice(0, 10);
        const atrasadas = ativas.filter(o => o.data_previsao && !['Concluída', 'Rascunho'].includes(o.status) && String(o.data_previsao).slice(0, 10) < hojeIso);

        const somaAprov = aprovadas.reduce((a, o) => a + Number(o.valor_total || 0), 0);
        const somaPend = pendentes.reduce((a, o) => a + Number(o.valor_total || 0), 0);
        const somaAtivas = ativas.reduce((a, o) => a + Number(o.valor_total || 0), 0);
        const ticketMedio = ativas.length > 0 ? somaAtivas / ativas.length : 0;

        document.getElementById('supKpiSaidasValor').textContent = moedaSup(somaAprov);
        document.getElementById('supKpiSaidasQtd').textContent = `${aprovadas.length} ordens aprovadas/concluídas`;
        document.getElementById('supKpiPendentesValor').textContent = moedaSup(somaPend);
        document.getElementById('supKpiPendentesQtd').textContent = `${pendentes.length} aguardando fluxo/PIN`;
        document.getElementById('supKpiTotalPedidos').textContent = ativas.length.toLocaleString('pt-BR');
        document.getElementById('supKpiTicketMedio').textContent = `Ticket médio: ${moedaSup(ticketMedio)}`;
        document.getElementById('supKpiAtrasadas').textContent = atrasadas.length.toLocaleString('pt-BR');

        // Saídas por Tipo
        const mapaTipos = {};
        ativas.forEach(o => {
            const t = o.tipo_ordem || 'Outros';
            if (!mapaTipos[t]) mapaTipos[t] = { qtd: 0, valor: 0 };
            mapaTipos[t].qtd += 1;
            mapaTipos[t].valor += Number(o.valor_total || 0);
        });
        const listaTipos = Object.entries(mapaTipos).sort((a, b) => b[1].valor - a[1].valor);
        const maxTipo = listaTipos.length > 0 ? Math.max(1, listaTipos[0][1].valor) : 1;
        const coresTipo = {
            'Ordem de Compra': '#38bdf8',
            'Serviço Contratado': '#fbbf24',
            'Serviço Prestado': '#818cf8',
            'Hospedagem / Alimentação': '#34d399',
            'Serviço de Lavador': '#22d3ee'
        };

        const elTipos = document.getElementById('supGraficoTipos');
        if (elTipos) {
            elTipos.innerHTML = listaTipos.length === 0
                ? '<div style="color:#64748b; font-size:12.5px;">Nenhuma ordem ativa no período selecionado.</div>'
                : listaTipos.map(([tipo, info]) => {
                    const pct = Math.max(4, Math.round((info.valor / maxTipo) * 100));
                    const cor = coresTipo[tipo] || '#94a3b8';
                    return `
                        <div class="sup-bar-row">
                            <div class="sup-bar-head">
                                <span><strong>${escSup(tipo)}</strong> <span style="color:#64748b;">(${info.qtd})</span></span>
                                <span style="font-weight:700; font-variant-numeric:tabular-nums;">${moedaSup(info.valor)}</span>
                            </div>
                            <div class="sup-bar-track">
                                <div class="sup-bar-fill" style="width:${pct}%; background:${cor};"></div>
                            </div>
                        </div>`;
                }).join('');
        }

        // Top Fornecedores
        const mapaForn = {};
        ativas.forEach(o => {
            const nome = o.parceiro_nome || 'Não informado';
            if (!mapaForn[nome]) mapaForn[nome] = { qtd: 0, valor: 0 };
            mapaForn[nome].qtd += 1;
            mapaForn[nome].valor += Number(o.valor_total || 0);
        });
        const topForn = Object.entries(mapaForn).sort((a, b) => b[1].valor - a[1].valor).slice(0, 6);
        const maxForn = topForn.length > 0 ? Math.max(1, topForn[0][1].valor) : 1;

        const elForn = document.getElementById('supRankingFornecedores');
        if (elForn) {
            elForn.innerHTML = topForn.length === 0
                ? '<div style="color:#64748b; font-size:12.5px;">Sem movimentação de fornecedores no período.</div>'
                : topForn.map(([nome, info]) => {
                    const pct = Math.max(4, Math.round((info.valor / maxForn) * 100));
                    return `
                        <div class="sup-bar-row">
                            <div class="sup-bar-head">
                                <span style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap; max-width:65%;" title="${escSup(nome)}">${escSup(nome)} <span style="color:#64748b;">(${info.qtd})</span></span>
                                <span style="font-weight:700; font-variant-numeric:tabular-nums;">${moedaSup(info.valor)}</span>
                            </div>
                            <div class="sup-bar-track">
                                <div class="sup-bar-fill" style="width:${pct}%; background:#0284c7;"></div>
                            </div>
                        </div>`;
                }).join('');
        }

        // Últimas 10 Ordens
        const tbody = document.getElementById('supUltimasOrdensBody');
        if (tbody) {
            const ultimas = ordens.slice(0, 10);
            tbody.innerHTML = ultimas.length === 0
                ? '<tr><td colspan="6" style="padding:30px; text-align:center; color:#64748b;">Nenhuma ordem encontrada no período.</td></tr>'
                : ultimas.map(o => `
                    <tr>
                        <td style="font-family:ui-monospace,monospace; font-weight:700; color:#38bdf8;">${escSup(o.numero_ordem)}</td>
                        <td>${escSup(o.tipo_ordem)}</td>
                        <td style="font-weight:600; color:#f8fafc;">${escSup(o.parceiro_nome)}</td>
                        <td>${dataBrSup(o.data_emissao)}</td>
                        <td style="text-align:right; font-weight:700; font-variant-numeric:tabular-nums;">${moedaSup(o.valor_total)}</td>
                        <td style="text-align:center;"><span style="padding:2px 9px; border-radius:999px; font-size:11px; font-weight:700; background:#1e293b; color:#cbd5e1;">${escSup(o.status)}</span></td>
                    </tr>`).join('');
        }
    } catch (err) {
        console.error('[Painel Suprimentos] Erro no monitoramento:', err);
    }
};

// ==================== ABA 2: CATÁLOGO DE SERVIÇOS & PREÇOS ====================
window.carregarCatalogoServicosSup = async function () {
    const client = getSupabasePainelSup();
    if (!client) return;

    try {
        const { data, error } = await client
            .from('suprimentos_catalogo_servicos')
            .select('*')
            .order('fornecedor_nome', { ascending: true })
            .order('descricao', { ascending: true });

        if (error) throw error;
        __catalogoServicosSup = data || [];
        const badge = document.getElementById('badgeQtdCatalogoSup');
        if (badge) badge.textContent = String(__catalogoServicosSup.length);
        window.filtrarCatalogoSup();
    } catch (err) {
        console.error('[Catálogo Suprimentos] Erro:', err);
        const tbody = document.getElementById('supCatalogoBody');
        if (tbody) tbody.innerHTML = `<tr><td colspan="7" style="padding:30px; text-align:center; color:#fb7185;">Erro ao carregar catálogo: ${escSup(err.message)}</td></tr>`;
    }
};

window.filtrarCatalogoSup = function () {
    const termo = (document.getElementById('filtroSupCatBusca')?.value || '').trim().toLowerCase();
    const cat = document.getElementById('filtroSupCatCategoria')?.value || '';
    const st = document.getElementById('filtroSupCatStatus')?.value || '';

    const filtrados = __catalogoServicosSup.filter(item => {
        if (cat && item.categoria !== cat) return false;
        if (st && item.status !== st) return false;
        if (termo) {
            const hay = `${item.fornecedor_nome || ''} ${item.descricao || ''} ${item.categoria || ''} ${item.observacoes || ''}`.toLowerCase();
            if (!hay.includes(termo)) return false;
        }
        return true;
    });

    const tbody = document.getElementById('supCatalogoBody');
    if (!tbody) return;

    if (filtrados.length === 0) {
        tbody.innerHTML = `<tr><td colspan="7" style="padding:36px; text-align:center; color:#64748b;">Nenhum serviço ou preço cadastrado para esse filtro.</td></tr>`;
        return;
    }

    tbody.innerHTML = filtrados.map(item => `
        <tr>
            <td>
                <div style="font-weight:600; color:#f8fafc;">${escSup(item.fornecedor_nome)}</div>
                <div style="font-size:11px; color:#94a3b8; font-family:ui-monospace,monospace;">${escSup(item.fornecedor_cpf_cnpj || '')}</div>
            </td>
            <td>
                <div style="font-weight:600; color:#e2e8f0;">${escSup(item.descricao)}</div>
                ${item.observacoes ? `<div style="font-size:11.5px; color:#94a3b8; margin-top:2px;">${escSup(item.observacoes)}</div>` : ''}
            </td>
            <td><span style="padding:2px 8px; border-radius:6px; font-size:11px; font-weight:600; background:rgba(14,165,233,0.12); color:#7dd3fc; border:1px solid rgba(56,189,248,0.28);">${escSup(item.categoria)}</span></td>
            <td style="text-align:center; font-family:ui-monospace,monospace;">${escSup(item.unidade)}</td>
            <td style="text-align:right; font-weight:700; color:#34d399; font-variant-numeric:tabular-nums;">${moedaSup(item.valor_unitario)}</td>
            <td style="text-align:center;">
                <span style="padding:2px 9px; border-radius:999px; font-size:11px; font-weight:700; background:${item.status === 'Ativo' ? 'rgba(16,185,129,0.14)' : 'rgba(100,116,139,0.2)'}; color:${item.status === 'Ativo' ? '#34d399' : '#cbd5e1'};">
                    ${escSup(item.status)}
                </span>
            </td>
            <td style="text-align:right; white-space:nowrap;">
                <button type="button" onclick="gerarOcDoCatalogoSup(${item.id})" class="sup-action-btn emerald" title="Gerar Ordem de Compra com este serviço e valor">
                    <i class="fas fa-file-invoice-dollar"></i>
                </button>
                <button type="button" onclick="editarServicoFornecedorSup(${item.id})" class="sup-action-btn sky" title="Editar">
                    <i class="fas fa-edit"></i>
                </button>
                <button type="button" onclick="excluirServicoFornecedorSup(${item.id})" class="sup-action-btn rose" title="Excluir">
                    <i class="fas fa-trash-alt"></i>
                </button>
            </td>
        </tr>
    `).join('');
};

// ==================== GERAR OC DIRETO DO CATÁLOGO ====================
window.gerarOcDoCatalogoSup = async function (id) {
    const item = __catalogoServicosSup.find(i => Number(i.id) === Number(id));
    if (!item) return;

    await window.navegarPara('suprimentos_ordens');
    setTimeout(async () => {
        if (typeof window.abrirModalOrdemCompra !== 'function') return;
        await window.abrirModalOrdemCompra(null, false);

        const elFornId = document.getElementById('ocFornecedorId');
        const elNome = document.getElementById('ocParceiroNome');
        const elDoc = document.getElementById('ocParceiroDoc');
        const elTipo = document.getElementById('ocTipo');

        if (elFornId) elFornId.value = item.fornecedor_id || '';
        if (elNome) elNome.value = item.fornecedor_nome || '';
        if (elDoc) elDoc.value = item.fornecedor_cpf_cnpj || '';

        if (elTipo) {
            if (item.categoria === 'Serviço de Lavador') elTipo.value = 'Serviço de Lavador';
            else if (item.categoria === 'Hospedagem / Alimentação') elTipo.value = 'Hospedagem / Alimentação';
            else if (item.categoria === 'Peças e Materiais') elTipo.value = 'Ordem de Compra';
            else elTipo.value = 'Serviço Contratado';
            if (typeof window.atualizarRotuloParceiroOc === 'function') window.atualizarRotuloParceiroOc();
        }

        const tbody = document.getElementById('ocItensBody');
        if (tbody) {
            tbody.innerHTML = '';
            window.adicionarLinhaItemOc({
                descricao: item.descricao,
                unidade: item.unidade || 'UN',
                quantidade: 1,
                valor_unitario: Number(item.valor_unitario || 0)
            });
            if (typeof window.recalcularTotaisOc === 'function') window.recalcularTotaisOc();
        }
        notificarSup('Ordem pré-preenchida com o serviço e valor tabelado!', 'success');
    }, 250);
};

// ==================== MODAL CRUD DO CATÁLOGO ====================
window.buscarFornecedoresCatalogoSup = function (termo) {
    clearTimeout(__timerBuscaFornSup);
    const menu = document.getElementById('menuFornSupCatalogo');
    if (!menu) return;

    __timerBuscaFornSup = setTimeout(async () => {
        const client = getSupabasePainelSup();
        if (!client) return;

        menu.innerHTML = '<div style="padding:10px; font-size:12px; color:#94a3b8; text-align:center;">Buscando fornecedores...</div>';
        menu.classList.add('aberto');

        try {
            const limpo = String(termo || '').replace(/[,()]/g, ' ').trim();
            let q = client
                .from('suprimentos_fornecedores')
                .select('id, razao_social, nome_fantasia, cpf_cnpj')
                .neq('status', 'Bloqueado')
                .order('razao_social', { ascending: true })
                .limit(20);

            if (limpo) q = q.or(`razao_social.ilike.%${limpo}%,nome_fantasia.ilike.%${limpo}%,cpf_cnpj.ilike.%${limpo}%`);

            const { data, error } = await q;
            if (error) throw error;

            if (!data || data.length === 0) {
                menu.innerHTML = '<div style="padding:10px; font-size:12px; color:#64748b; text-align:center;">Nenhum fornecedor encontrado. Você pode digitar manualmente.</div>';
                return;
            }

            menu.innerHTML = data.map(f => {
                const payload = encodeURIComponent(JSON.stringify({ id: f.id, nome: f.razao_social, doc: f.cpf_cnpj || '' }));
                return `
                    <button type="button" class="sup-combo-item" onmousedown="selecionarFornCatalogoSup('${payload}')">
                        <div style="font-size:12.5px; font-weight:600;">${escSup(f.razao_social)}</div>
                        <div style="font-size:11px; color:#94a3b8;">${escSup(f.cpf_cnpj || 'Sem doc.')}${f.nome_fantasia ? ' • ' + escSup(f.nome_fantasia) : ''}</div>
                    </button>`;
            }).join('');
        } catch (e) {
            menu.innerHTML = '<div style="padding:10px; font-size:12px; color:#fb7185; text-align:center;">Erro ao buscar.</div>';
        }
    }, 200);
};

window.selecionarFornCatalogoSup = function (encoded) {
    try {
        const f = JSON.parse(decodeURIComponent(encoded));
        document.getElementById('supServFornecedorId').value = f.id || '';
        document.getElementById('supServFornecedorNome').value = f.nome || '';
        document.getElementById('supServFornecedorDoc').value = f.doc || '';
    } catch (e) {}
    document.getElementById('menuFornSupCatalogo')?.classList.remove('aberto');
};

document.addEventListener('click', function (e) {
    const wrap = document.getElementById('comboFornSupWrap');
    if (wrap && !wrap.contains(e.target)) {
        document.getElementById('menuFornSupCatalogo')?.classList.remove('aberto');
    }
});

window.abrirModalServicoFornecedor = function (item = null) {
    const modal = document.getElementById('modalServicoFornecedorSup');
    const form = document.getElementById('formServicoFornecedorSup');
    const titulo = document.getElementById('modalServFornTitulo');
    if (!modal || !form) return;

    form.reset();
    document.getElementById('supServId').value = '';
    document.getElementById('supServFornecedorId').value = '';
    document.getElementById('supServFornecedorDoc').value = '';

    if (item) {
        titulo.innerHTML = '<i class="fas fa-edit" style="color:#38bdf8;"></i> Editar Serviço / Preço';
        document.getElementById('supServId').value = item.id;
        document.getElementById('supServFornecedorId').value = item.fornecedor_id || '';
        document.getElementById('supServFornecedorNome').value = item.fornecedor_nome || '';
        document.getElementById('supServFornecedorDoc').value = item.fornecedor_cpf_cnpj || '';
        document.getElementById('supServDescricao').value = item.descricao || '';
        document.getElementById('supServCategoria').value = item.categoria || 'Serviços Gerais';
        document.getElementById('supServStatus').value = item.status || 'Ativo';
        document.getElementById('supServUnidade').value = item.unidade || 'UN';
        document.getElementById('supServValor').value = item.valor_unitario ?? 0;
        document.getElementById('supServObs').value = item.observacoes || '';
    } else {
        titulo.innerHTML = '<i class="fas fa-tags" style="color:#38bdf8;"></i> Cadastrar Serviço / Preço do Fornecedor';
        document.getElementById('supServStatus').value = 'Ativo';
    }

    modal.classList.add('aberto');
};

window.fecharModalServicoFornecedor = function () {
    document.getElementById('modalServicoFornecedorSup')?.classList.remove('aberto');
};

window.editarServicoFornecedorSup = function (id) {
    const item = __catalogoServicosSup.find(i => Number(i.id) === Number(id));
    if (item) window.abrirModalServicoFornecedor(item);
};

window.salvarServicoFornecedorSup = async function (event) {
    event.preventDefault();
    const client = getSupabasePainelSup();
    if (!client) return;

    const id = document.getElementById('supServId').value;
    const fornId = document.getElementById('supServFornecedorId').value;
    const payload = {
        fornecedor_id: fornId ? Number(fornId) : null,
        fornecedor_nome: document.getElementById('supServFornecedorNome').value.trim(),
        fornecedor_cpf_cnpj: document.getElementById('supServFornecedorDoc').value.trim() || null,
        descricao: document.getElementById('supServDescricao').value.trim(),
        categoria: document.getElementById('supServCategoria').value,
        unidade: document.getElementById('supServUnidade').value,
        valor_unitario: Number(parseFloat(document.getElementById('supServValor').value || 0).toFixed(2)),
        status: document.getElementById('supServStatus').value,
        observacoes: document.getElementById('supServObs').value.trim() || null,
        updated_at: new Date().toISOString()
    };

    const btn = document.getElementById('btnSalvarServSup');
    if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fas fa-circle-notch fa-spin"></i> Salvando...'; }

    try {
        if (id) {
            const { error } = await client.from('suprimentos_catalogo_servicos').update(payload).eq('id', id);
            if (error) throw error;
            notificarSup('Serviço atualizado na tabela!', 'success');
        } else {
            const u = (typeof currentUser !== 'undefined' && currentUser) ? currentUser : window.currentUser;
            payload.filial_id = (u && u.filial_id) ? u.filial_id : null;
            payload.criado_por = (u && u.username) ? u.username : 'Sistema';
            const { error } = await client.from('suprimentos_catalogo_servicos').insert([payload]);
            if (error) throw error;
            notificarSup('Serviço cadastrado na tabela de preços!', 'success');
        }
        window.fecharModalServicoFornecedor();
        await window.carregarCatalogoServicosSup();
    } catch (err) {
        notificarSup('Erro ao salvar: ' + err.message, 'error');
    } finally {
        if (btn) { btn.disabled = false; btn.innerHTML = '<i class="fas fa-save"></i> Salvar na Tabela'; }
    }
};

window.excluirServicoFornecedorSup = async function (id) {
    const item = __catalogoServicosSup.find(i => Number(i.id) === Number(id));
    if (!item) return;

    let ok = false;
    if (typeof Swal !== 'undefined') {
        const res = await Swal.fire({
            title: 'Excluir serviço da tabela?',
            text: `Remover "${item.descricao}" (${item.fornecedor_nome})?`,
            icon: 'warning', showCancelButton: true, confirmButtonColor: '#e11d48', cancelButtonColor: '#334155',
            confirmButtonText: 'Sim, excluir', cancelButtonText: 'Cancelar', background: '#0f172a', color: '#f8fafc'
        });
        ok = res.isConfirmed;
    } else {
        ok = confirm(`Remover "${item.descricao}"?`);
    }
    if (!ok) return;

    const client = getSupabasePainelSup();
    if (!client) return;

    try {
        const { error } = await client.from('suprimentos_catalogo_servicos').delete().eq('id', id);
        if (error) throw error;
        notificarSup('Serviço removido da tabela.', 'success');
        await window.carregarCatalogoServicosSup();
    } catch (err) {
        notificarSup('Erro ao excluir: ' + err.message, 'error');
    }
};