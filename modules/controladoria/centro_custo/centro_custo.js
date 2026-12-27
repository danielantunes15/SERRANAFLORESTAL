// ==================== MÓDULO UNIFICADO: GESTÃO CORPORATIVA, ORGANOGRAMA E CUSTOS ====================

// Cache local em memória para busca instantânea, KPIs e abertura segura de modais por ID
const ctrlCache = {
    cc: [],
    obj: [],
    ativ: [],
    setores: [],
    cargos: [],
    responsaveis: []
};

// --- FUNÇÕES AUXILIARES ---
function obterFilialDb(fElementId) {
    const el = document.getElementById(fElementId);
    if (!el) return null;
    const val = el.value;
    return (val === 'CENTRAL' || val === '') ? null : parseInt(val, 10);
}

function obterFilialUsuarioLogado() {
    return (window.currentUser && window.currentUser.filial_id && window.currentUser.filial_id !== 'CENTRAL')
        ? parseInt(window.currentUser.filial_id, 10)
        : null;
}

function escapeHtmlCtrl(str) {
    if (str === null || str === undefined) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function formatarMoedaBRL(valor) {
    const num = Number(valor) || 0;
    return num.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function renderStatusBadgeCtrl(status) {
    if (status === 'Ativo') {
        return '<span class="ctrl-badge ctrl-badge-ativo">Ativo</span>';
    }
    if (status === 'Manutenção') {
        return '<span class="ctrl-badge ctrl-badge-manutencao">Em Manutenção</span>';
    }
    return '<span class="ctrl-badge ctrl-badge-inativo">Inativo</span>';
}

function agruparPorFilialCtrl(lista) {
    const filiaisMap = new Map();
    filiaisMap.set('CENTRAL', { nome: 'Matriz Corporativa', items: [] });

    const filiaisIds = Object.keys(window.mapaFiliais || {}).map(Number).sort((a, b) => a - b);
    filiaisIds.forEach(id => {
        filiaisMap.set(id, { nome: window.mapaFiliais[id], items: [] });
    });

    lista.forEach(item => {
        const fKey = item.filial_id === null ? 'CENTRAL' : Number(item.filial_id);
        if (!filiaisMap.has(fKey)) {
            filiaisMap.set(fKey, { nome: `Filial ID: ${fKey}`, items: [] });
        }
        filiaisMap.get(fKey).items.push(item);
    });

    return filiaisMap;
}

function atualizarKpisControladoria() {
    const ccAtivos = ctrlCache.cc.filter(c => c.status === 'Ativo');
    const budgetTotal = ccAtivos.reduce((acc, c) => acc + (Number(c.orcamento_mensal) || 0), 0);
    const objAtivos = ctrlCache.obj.filter(o => o.status === 'Ativo').length;
    const setoresAtivos = ctrlCache.setores.filter(s => s.status === 'Ativo').length;
    const cargosAtivos = ctrlCache.cargos.filter(c => c.status === 'Ativo').length;

    const elCC = document.getElementById('kpiTotalCC');
    const elBudget = document.getElementById('kpiBudgetTotal');
    const elObj = document.getElementById('kpiTotalObj');
    const elSC = document.getElementById('kpiSetoresCargos');

    if (elCC) elCC.textContent = ccAtivos.length;
    if (elBudget) elBudget.textContent = formatarMoedaBRL(budgetTotal);
    if (elObj) elObj.textContent = objAtivos;
    if (elSC) elSC.textContent = `${setoresAtivos} / ${cargosAtivos}`;
}

function renderBotoesAcaoCtrl(tabela, id, status, fnEditar, labelEntidade) {
    const isAtivo = status === 'Ativo';
    const toggleIcon = isAtivo ? 'fa-ban' : 'fa-check-circle';
    const toggleColor = isAtivo ? '#f97316' : '#4ade80';
    const toggleTitle = isAtivo ? 'Inativar registro' : 'Reativar registro';

    let html = `
        <button class="ctrl-action-btn" onclick="${fnEditar}(${id})" style="color: #fbbf24;" title="Editar">
            <i class="fas fa-edit"></i>
        </button>
        <button class="ctrl-action-btn" onclick="alternarStatusControladoria('${tabela}', ${id}, '${escapeHtmlCtrl(status)}')" style="color: ${toggleColor};" title="${toggleTitle}">
            <i class="fas ${toggleIcon}"></i>
        </button>
    `;

    // Exclusão física liberada apenas para registros já Inativos (proteção contra perda de histórico)
    if (!isAtivo) {
        html += `
            <button class="ctrl-action-btn" onclick="excluirRegistroControladoria('${tabela}', ${id}, '${escapeHtmlCtrl(labelEntidade)}')" style="color: #ef4444;" title="Excluir definitivamente">
                <i class="fas fa-trash"></i>
            </button>
        `;
    }
    return html;
}

window.alternarStatusControladoria = async function(tabela, id, statusAtual) {
    const novoStatus = statusAtual === 'Ativo' ? 'Inativo' : 'Ativo';
    const acao = novoStatus === 'Inativo' ? 'inativar' : 'reativar';
    if (!confirm(`Deseja realmente ${acao} este registro?`)) return;

    try {
        const { error } = await supabaseClient.from(tabela).update({ status: novoStatus }).eq('id', id);
        if (error) throw error;
        await recarregarTabelaControladoria(tabela);
    } catch (e) {
        console.error('Erro ao alterar status:', e);
        alert('Não foi possível alterar o status do registro.');
    }
};

window.excluirRegistroControladoria = async function(tabela, id, labelEntidade) {
    if (!confirm(`Excluir definitivamente este ${labelEntidade}? Esta ação não pode ser desfeita.`)) return;

    try {
        const { error } = await supabaseClient.from(tabela).delete().eq('id', id);
        if (error) throw error;
        await recarregarTabelaControladoria(tabela);
    } catch (e) {
        console.error('Erro ao excluir registro:', e);
        if (e.code === '23503' || (e.message && e.message.includes('foreign key'))) {
            alert(`Não é possível excluir este ${labelEntidade} pois existem registros ou movimentações vinculados a ele. Mantenha-o como Inativo.`);
        } else {
            alert(`Erro ao excluir ${labelEntidade}. Verifique o console.`);
        }
    }
};

async function recarregarTabelaControladoria(tabela) {
    if (tabela === 'centro_custo') await carregarCentrosCusto();
    else if (tabela === 'objetos_custo') await carregarObjetosCusto();
    else if (tabela === 'atividades_processos') await carregarAtividades();
    else if (tabela === 'setores') await carregarSetores();
    else if (tabela === 'cargos') await carregarCargos();
    else if (tabela === 'responsaveis_setor') await carregarResponsaveis();
}

window.carregarOpcoesFilialGenerico = async function(selectId) {
    const select = document.getElementById(selectId);
    if (!select) return;
    try {
        const filialLogada = obterFilialUsuarioLogado();
        let options = '';

        if (filialLogada === null) {
            options += '<option value="CENTRAL">Matriz Corporativa (Acesso Global)</option>';
        }

        if (typeof db !== 'undefined' && typeof db.getTodasFiliaisAdmin === 'function') {
            const filiais = await db.getTodasFiliaisAdmin();
            if (filiais && filiais.length > 0) {
                filiais.forEach(f => {
                    if (filialLogada === null || f.id === filialLogada) {
                        options += `<option value="${f.id}">${escapeHtmlCtrl(f.nome)}</option>`;
                    }
                });
            }
        }
        select.innerHTML = options;
    } catch (e) {
        console.error('Erro ao carregar filiais no select:', e);
    }
};

window.initControladoria = async function() {
    window.mapaFiliais = {};
    try {
        if (typeof db !== 'undefined' && typeof db.getTodasFiliaisAdmin === 'function') {
            const list = await db.getTodasFiliaisAdmin();
            if (list && list.length > 0) {
                list.forEach(f => { window.mapaFiliais[f.id] = f.nome; });
            }
        }
    } catch (e) {
        console.error('Erro ao carregar lista de filiais:', e);
    }

    await Promise.all([
        carregarCentrosCusto(),
        carregarObjetosCusto(),
        carregarAtividades(),
        carregarSetores(),
        carregarCargos(),
        carregarResponsaveis()
    ]);
};

window.switchTabControladoria = function(tabId, btnElement) {
    document.querySelectorAll('.ctrl-tab-content').forEach(el => el.classList.remove('active'));
    document.querySelectorAll('.ctrl-tab-btn').forEach(el => el.classList.remove('active'));

    const target = document.getElementById(tabId);
    if (target) target.classList.add('active');
    if (btnElement) btnElement.classList.add('active');

    if (tabId === 'tab-cc') renderizarCentrosCusto();
    if (tabId === 'tab-obj') renderizarObjetosCusto();
    if (tabId === 'tab-ativ') renderizarAtividades();
    if (tabId === 'tab-setores') renderizarSetores();
    if (tabId === 'tab-cargos') renderizarCargos();
    if (tabId === 'tab-responsaveis') renderizarResponsaveis();
};

// =====================================================================
// NÍVEL 1: CENTROS DE CUSTO
// =====================================================================
window.carregarOpcoesGestorParaCC = async function(valorSelecionado = '') {
    const select = document.getElementById('ccGestor');
    const filialId = document.getElementById('ccFilialId').value;
    if (!select) return;

    let query = supabaseClient
        .from('responsaveis_setor')
        .select('nome_responsavel, cargo')
        .eq('status', 'Ativo')
        .order('nome_responsavel');

    if (filialId !== 'CENTRAL' && filialId !== '') {
        query = query.eq('filial_id', parseInt(filialId, 10));
    } else {
        query = query.is('filial_id', null);
    }

    const { data } = await query;
    let html = '<option value="">Sem gestor definido</option>';
    const nomesExistentes = new Set();

    if (data && data.length > 0) {
        data.forEach(r => {
            const label = `${r.nome_responsavel} (${r.cargo})`;
            nomesExistentes.add(r.nome_responsavel);
            html += `<option value="${escapeHtmlCtrl(r.nome_responsavel)}">${escapeHtmlCtrl(label)}</option>`;
        });
    }

    // Preserva gestor antigo caso já estivesse salvo e hoje esteja inativo
    if (valorSelecionado && !nomesExistentes.has(valorSelecionado)) {
        html += `<option value="${escapeHtmlCtrl(valorSelecionado)}">${escapeHtmlCtrl(valorSelecionado)} (Atual)</option>`;
    }

    select.innerHTML = html;
    if (valorSelecionado) select.value = valorSelecionado;
};

window.carregarCentrosCusto = async function() {
    const tbody = document.getElementById('tbodyCentrosCusto');
    if (!tbody) return;
    tbody.innerHTML = '<tr><td colspan="6" style="text-align: center; padding: 24px;">Carregando dados...</td></tr>';

    try {
        let query = supabaseClient.from('centro_custo').select('*').order('codigo', { ascending: true });
        const filialLogada = obterFilialUsuarioLogado();
        if (filialLogada !== null) query = query.eq('filial_id', filialLogada);

        const { data, error } = await query;
        if (error) throw error;

        ctrlCache.cc = data || [];
        atualizarKpisControladoria();
        renderizarCentrosCusto();
    } catch (e) {
        console.error(e);
        tbody.innerHTML = '<tr><td colspan="6" style="text-align: center; color: #ef4444; padding: 20px;">Erro ao carregar Centros de Custo.</td></tr>';
    }
};

window.renderizarCentrosCusto = function() {
    const tbody = document.getElementById('tbodyCentrosCusto');
    const contador = document.getElementById('contadorCC');
    if (!tbody) return;

    const termo = (document.getElementById('buscaCC')?.value || '').trim().toLowerCase();
    const statusFiltro = document.getElementById('filtroStatusCC')?.value || 'TODOS';

    const filtrados = ctrlCache.cc.filter(cc => {
        if (statusFiltro !== 'TODOS' && cc.status !== statusFiltro) return false;
        if (!termo) return true;
        return (
            (cc.codigo || '').toLowerCase().includes(termo) ||
            (cc.nome || '').toLowerCase().includes(termo) ||
            (cc.descricao || '').toLowerCase().includes(termo) ||
            (cc.gestor_responsavel || '').toLowerCase().includes(termo)
        );
    });

    if (contador) contador.textContent = `${filtrados.length} ${filtrados.length === 1 ? 'registro' : 'registros'}`;

    if (filtrados.length === 0) {
        tbody.innerHTML = '<tr><td colspan="6" style="text-align: center; color: #94a3b8; padding: 28px;">Nenhum Centro de Custo encontrado com os filtros atuais.</td></tr>';
        return;
    }

    const grupos = agruparPorFilialCtrl(filtrados);
    let html = '';

    grupos.forEach(group => {
        if (group.items.length === 0) return;
        const subtotalFilial = group.items
            .filter(i => i.status === 'Ativo')
            .reduce((acc, i) => acc + (Number(i.orcamento_mensal) || 0), 0);

        html += `
            <tr class="ctrl-group-row">
                <td colspan="6">
                    <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px;">
                        <span><i class="fas fa-building" style="margin-right: 8px;"></i>${escapeHtmlCtrl(group.nome)}</span>
                        <span style="font-size: 0.8rem; color: #94a3b8; font-weight: 600;">
                            Budget Ativo: <strong style="color: #4ade80;">${formatarMoedaBRL(subtotalFilial)}</strong>
                        </span>
                    </div>
                </td>
            </tr>
        `;

        group.items.forEach(cc => {
            const rowClass = cc.status === 'Inativo' ? 'ctrl-row ctrl-row-inativo' : 'ctrl-row';
            const gestorDisplay = cc.gestor_responsavel
                ? `<span style="color: #e2e8f0;"><i class="fas fa-user-tie" style="color: #64748b; margin-right: 6px;"></i>${escapeHtmlCtrl(cc.gestor_responsavel)}</span>`
                : '<span style="color: #64748b; font-style: italic;">Não definido</span>';
            const orcamentoDisplay = Number(cc.orcamento_mensal) > 0
                ? `<span style="color: #4ade80; font-weight: 600;">${formatarMoedaBRL(cc.orcamento_mensal)}</span>`
                : '<span style="color: #64748b;">R$ 0,00</span>';

            html += `
                <tr class="${rowClass}">
                    <td><span class="ctrl-code-pill">${escapeHtmlCtrl(cc.codigo)}</span></td>
                    <td>
                        <strong style="color: #f8fafc;">${escapeHtmlCtrl(cc.nome)}</strong>
                        ${cc.descricao ? `<span class="ctrl-subtext">${escapeHtmlCtrl(cc.descricao)}</span>` : ''}
                    </td>
                    <td>${gestorDisplay}</td>
                    <td style="text-align: right;">${orcamentoDisplay}</td>
                    <td>${renderStatusBadgeCtrl(cc.status)}</td>
                    <td style="text-align: center; white-space: nowrap;">
                        ${renderBotoesAcaoCtrl('centro_custo', cc.id, cc.status, 'abrirModalCentroCusto', 'Centro de Custo')}
                    </td>
                </tr>
            `;
        });
    });

    tbody.innerHTML = html;
};

window.abrirModalCentroCusto = function(id = null) {
    const cc = id ? ctrlCache.cc.find(item => item.id === id) : null;
    document.getElementById('modalCentroCusto').style.display = 'flex';

    carregarOpcoesFilialGenerico('ccFilialId').then(() => {
        const filialLogada = obterFilialUsuarioLogado();
        if (cc) {
            document.getElementById('modalCentroCustoTitle').innerHTML = '<i class="fas fa-building"></i> Editar Centro de Custo';
            document.getElementById('ccId').value = cc.id;
            document.getElementById('ccFilialId').value = cc.filial_id === null ? 'CENTRAL' : cc.filial_id;
            document.getElementById('ccCodigo').value = cc.codigo || '';
            document.getElementById('ccNome').value = cc.nome || '';
            document.getElementById('ccOrcamento').value = cc.orcamento_mensal || '';
            document.getElementById('ccDescricao').value = cc.descricao || '';
            document.getElementById('ccStatus').value = cc.status || 'Ativo';
            carregarOpcoesGestorParaCC(cc.gestor_responsavel || '');
        } else {
            document.getElementById('modalCentroCustoTitle').innerHTML = '<i class="fas fa-building"></i> Novo Centro de Custo';
            document.getElementById('ccId').value = '';
            document.getElementById('ccFilialId').value = filialLogada === null ? 'CENTRAL' : filialLogada;
            document.getElementById('ccCodigo').value = '';
            document.getElementById('ccNome').value = '';
            document.getElementById('ccOrcamento').value = '';
            document.getElementById('ccDescricao').value = '';
            document.getElementById('ccStatus').value = 'Ativo';
            carregarOpcoesGestorParaCC('');
        }
    });
};

window.fecharModalCentroCusto = () => document.getElementById('modalCentroCusto').style.display = 'none';

window.salvarCentroCusto = async function() {
    const id = document.getElementById('ccId').value;
    const codigo = document.getElementById('ccCodigo').value.trim().toUpperCase();
    const nome = document.getElementById('ccNome').value.trim();
    const orcamentoRaw = document.getElementById('ccOrcamento').value;

    if (!codigo || !nome) {
        return alert('Preencha o Código e o Nome do Centro de Custo.');
    }

    const payload = {
        filial_id: obterFilialDb('ccFilialId'),
        codigo: codigo,
        nome: nome,
        gestor_responsavel: document.getElementById('ccGestor').value || null,
        orcamento_mensal: orcamentoRaw !== '' ? parseFloat(orcamentoRaw) : 0,
        descricao: document.getElementById('ccDescricao').value.trim(),
        status: document.getElementById('ccStatus').value
    };

    try {
        const { error } = id
            ? await supabaseClient.from('centro_custo').update(payload).eq('id', id)
            : await supabaseClient.from('centro_custo').insert([payload]);

        if (error) throw error;

        fecharModalCentroCusto();
        await carregarCentrosCusto();
    } catch (e) {
        console.error('Erro no Supabase:', e);
        if (e.code === '23505' || e.status === 409 || (e.message && e.message.includes('duplicate key'))) {
            alert('Erro 409 (Conflito): O Código de Centro de Custo informado já está cadastrado.');
        } else {
            alert(`Erro ao salvar o Centro de Custo: ${e.message || 'Verifique o console.'}`);
        }
    }
};

// =====================================================================
// NÍVEL 2: OBJETOS DE CUSTO
// =====================================================================
window.carregarOpcoesCentroCusto = async function() {
    const select = document.getElementById('objCentroCustoId');
    const filialId = document.getElementById('objFilialId').value;
    if (!select) return;

    let query = supabaseClient.from('centro_custo').select('id, codigo, nome, filial_id').eq('status', 'Ativo').order('codigo');
    if (filialId !== 'CENTRAL' && filialId !== '') {
        query = query.eq('filial_id', parseInt(filialId, 10));
    } else {
        query = query.is('filial_id', null);
    }

    const { data } = await query;
    if (!data || data.length === 0) {
        select.innerHTML = '<option value="">Nenhum Centro Ativo nesta Filial</option>';
        return;
    }

    select.innerHTML = '<option value="">Selecione...</option>' + data.map(cc => {
        return `<option value="${cc.id}">[${escapeHtmlCtrl(cc.codigo)}] - ${escapeHtmlCtrl(cc.nome)}</option>`;
    }).join('');
};

window.carregarObjetosCusto = async function() {
    const tbody = document.getElementById('tbodyObjetosCusto');
    if (!tbody) return;
    tbody.innerHTML = '<tr><td colspan="6" style="text-align: center; padding: 24px;">Carregando dados...</td></tr>';

    try {
        let query = supabaseClient.from('objetos_custo').select('*, centro_custo(codigo, nome)').order('codigo');
        const filialLogada = obterFilialUsuarioLogado();
        if (filialLogada !== null) query = query.eq('filial_id', filialLogada);

        const { data, error } = await query;
        if (error) throw error;

        ctrlCache.obj = data || [];
        atualizarKpisControladoria();
        renderizarObjetosCusto();
    } catch (e) {
        console.error(e);
        tbody.innerHTML = '<tr><td colspan="6" style="text-align: center; color: #ef4444; padding: 20px;">Erro ao carregar Objetos de Custo.</td></tr>';
    }
};

window.renderizarObjetosCusto = function() {
    const tbody = document.getElementById('tbodyObjetosCusto');
    const contador = document.getElementById('contadorObj');
    if (!tbody) return;

    const termo = (document.getElementById('buscaObj')?.value || '').trim().toLowerCase();
    const statusFiltro = document.getElementById('filtroStatusObj')?.value || 'TODOS';

    const filtrados = ctrlCache.obj.filter(obj => {
        if (statusFiltro !== 'TODOS' && obj.status !== statusFiltro) return false;
        if (!termo) return true;
        const ccTexto = obj.centro_custo ? `${obj.centro_custo.codigo} ${obj.centro_custo.nome}` : '';
        return (
            (obj.codigo || '').toLowerCase().includes(termo) ||
            (obj.nome || '').toLowerCase().includes(termo) ||
            (obj.tipo || '').toLowerCase().includes(termo) ||
            ccTexto.toLowerCase().includes(termo)
        );
    });

    if (contador) contador.textContent = `${filtrados.length} ${filtrados.length === 1 ? 'registro' : 'registros'}`;

    if (filtrados.length === 0) {
        tbody.innerHTML = '<tr><td colspan="6" style="text-align: center; color: #94a3b8; padding: 28px;">Nenhum Objeto de Custo encontrado.</td></tr>';
        return;
    }

    const grupos = agruparPorFilialCtrl(filtrados);
    let html = '';

    grupos.forEach(group => {
        if (group.items.length === 0) return;
        html += `
            <tr class="ctrl-group-row">
                <td colspan="6"><i class="fas fa-building" style="margin-right: 8px;"></i>${escapeHtmlCtrl(group.nome)}</td>
            </tr>
        `;

        group.items.forEach(obj => {
            const rowClass = obj.status === 'Inativo' ? 'ctrl-row ctrl-row-inativo' : 'ctrl-row';
            const ccDisplay = obj.centro_custo
                ? `[${escapeHtmlCtrl(obj.centro_custo.codigo)}] ${escapeHtmlCtrl(obj.centro_custo.nome)}`
                : '<span style="color:#f87171;">Sem vínculo</span>';
            const codigoDisplay = obj.codigo
                ? `<span class="ctrl-code-pill" style="background: rgba(139,92,246,0.14); color: #c084fc;">${escapeHtmlCtrl(obj.codigo)}</span>`
                : '<span style="color: #f87171; font-size: 0.78rem;"><i class="fas fa-exclamation-triangle"></i> Sem código</span>';

            html += `
                <tr class="${rowClass}">
                    <td>${codigoDisplay}</td>
                    <td>
                        <strong style="color: #f8fafc;">${escapeHtmlCtrl(obj.nome)}</strong>
                        ${obj.descricao ? `<span class="ctrl-subtext">${escapeHtmlCtrl(obj.descricao)}</span>` : ''}
                    </td>
                    <td style="color: #94a3b8;">${escapeHtmlCtrl(obj.tipo || '-')}</td>
                    <td style="color: #cbd5e1;">${ccDisplay}</td>
                    <td>${renderStatusBadgeCtrl(obj.status)}</td>
                    <td style="text-align: center; white-space: nowrap;">
                        ${renderBotoesAcaoCtrl('objetos_custo', obj.id, obj.status, 'abrirModalObjetoCusto', 'Objeto de Custo')}
                    </td>
                </tr>
            `;
        });
    });

    tbody.innerHTML = html;
};

window.abrirModalObjetoCusto = function(id = null) {
    const obj = id ? ctrlCache.obj.find(item => item.id === id) : null;
    document.getElementById('modalObjetoCusto').style.display = 'flex';

    carregarOpcoesFilialGenerico('objFilialId').then(() => {
        const filialLogada = obterFilialUsuarioLogado();
        if (obj) {
            document.getElementById('modalObjetoCustoTitle').innerHTML = '<i class="fas fa-tags"></i> Editar Objeto de Custo';
            document.getElementById('objId').value = obj.id;
            document.getElementById('objFilialId').value = obj.filial_id === null ? 'CENTRAL' : obj.filial_id;
            carregarOpcoesCentroCusto().then(() => {
                document.getElementById('objCentroCustoId').value = obj.centro_custo_id || '';
            });
            document.getElementById('objCodigo').value = obj.codigo || '';
            document.getElementById('objNome').value = obj.nome || '';
            document.getElementById('objTipo').value = obj.tipo || 'Outros';
            document.getElementById('objDescricao').value = obj.descricao || '';
            document.getElementById('objStatus').value = obj.status || 'Ativo';
        } else {
            document.getElementById('modalObjetoCustoTitle').innerHTML = '<i class="fas fa-tags"></i> Novo Objeto de Custo';
            document.getElementById('objId').value = '';
            document.getElementById('objFilialId').value = filialLogada === null ? 'CENTRAL' : filialLogada;
            carregarOpcoesCentroCusto();
            document.getElementById('objCodigo').value = '';
            document.getElementById('objNome').value = '';
            document.getElementById('objTipo').value = 'Veículo Pesado';
            document.getElementById('objDescricao').value = '';
            document.getElementById('objStatus').value = 'Ativo';
        }
    });
};

window.fecharModalObjetoCusto = () => document.getElementById('modalObjetoCusto').style.display = 'none';

window.salvarObjetoCusto = async function() {
    const id = document.getElementById('objId').value;
    const centroCustoId = parseInt(document.getElementById('objCentroCustoId').value, 10);
    const codigo = document.getElementById('objCodigo').value.trim().toUpperCase();
    const nome = document.getElementById('objNome').value.trim();

    if (isNaN(centroCustoId) || !codigo || !nome) {
        return alert('Preencha o Centro de Custo, Código/Placa e Nome do Objeto.');
    }

    const payload = {
        filial_id: obterFilialDb('objFilialId'),
        centro_custo_id: centroCustoId,
        codigo: codigo,
        nome: nome,
        tipo: document.getElementById('objTipo').value,
        descricao: document.getElementById('objDescricao').value.trim(),
        status: document.getElementById('objStatus').value
    };

    try {
        const { error } = id
            ? await supabaseClient.from('objetos_custo').update(payload).eq('id', id)
            : await supabaseClient.from('objetos_custo').insert([payload]);

        if (error) throw error;

        fecharModalObjetoCusto();
        await carregarObjetosCusto();
    } catch (e) {
        console.error('Erro no Supabase:', e);
        if (e.code === '23505' || e.status === 409 || (e.message && e.message.includes('duplicate key'))) {
            alert('Erro 409 (Conflito): O Código ou Placa informado já está cadastrado.');
        } else {
            alert(`Erro ao salvar o Objeto de Custo: ${e.message || 'Verifique o console.'}`);
        }
    }
};

// =====================================================================
// NÍVEL 3: ATIVIDADES / PROCESSOS
// =====================================================================
window.carregarOpcoesObjetoCustoAtiv = async function() {
    const select = document.getElementById('ativObjetoCustoId');
    const filialId = document.getElementById('ativFilialId').value;
    if (!select) return;

    let query = supabaseClient
        .from('objetos_custo')
        .select('id, codigo, nome, filial_id, centro_custo(nome)')
        .eq('status', 'Ativo')
        .order('codigo');

    if (filialId !== 'CENTRAL' && filialId !== '') {
        query = query.eq('filial_id', parseInt(filialId, 10));
    } else {
        query = query.is('filial_id', null);
    }

    const { data } = await query;
    if (!data || data.length === 0) {
        select.innerHTML = '<option value="">Nenhum Objeto Ativo nesta Filial</option>';
        return;
    }

    select.innerHTML = '<option value="">Selecione...</option>' + data.map(obj => {
        const ccNome = obj.centro_custo ? obj.centro_custo.nome : 'Sem CC';
        return `<option value="${obj.id}">[${escapeHtmlCtrl(obj.codigo || '-')}] ${escapeHtmlCtrl(obj.nome)} (${escapeHtmlCtrl(ccNome)})</option>`;
    }).join('');
};

window.carregarAtividades = async function() {
    const tbody = document.getElementById('tbodyAtividades');
    if (!tbody) return;
    tbody.innerHTML = '<tr><td colspan="6" style="text-align: center; padding: 24px;">Carregando dados...</td></tr>';

    try {
        let query = supabaseClient
            .from('atividades_processos')
            .select('*, objetos_custo(codigo, nome, centro_custo(nome))')
            .order('codigo');

        const filialLogada = obterFilialUsuarioLogado();
        if (filialLogada !== null) query = query.eq('filial_id', filialLogada);

        const { data, error } = await query;
        if (error) throw error;

        ctrlCache.ativ = data || [];
        renderizarAtividades();
    } catch (e) {
        console.error(e);
        tbody.innerHTML = '<tr><td colspan="6" style="text-align: center; color: #ef4444; padding: 20px;">Erro ao carregar Atividades.</td></tr>';
    }
};

window.renderizarAtividades = function() {
    const tbody = document.getElementById('tbodyAtividades');
    const contador = document.getElementById('contadorAtiv');
    if (!tbody) return;

    const termo = (document.getElementById('buscaAtiv')?.value || '').trim().toLowerCase();
    const statusFiltro = document.getElementById('filtroStatusAtiv')?.value || 'TODOS';

    const filtrados = ctrlCache.ativ.filter(ativ => {
        if (statusFiltro !== 'TODOS' && ativ.status !== statusFiltro) return false;
        if (!termo) return true;
        const objTexto = ativ.objetos_custo ? `${ativ.objetos_custo.codigo} ${ativ.objetos_custo.nome}` : '';
        const ccTexto = (ativ.objetos_custo && ativ.objetos_custo.centro_custo) ? ativ.objetos_custo.centro_custo.nome : '';
        return (
            (ativ.codigo || '').toLowerCase().includes(termo) ||
            (ativ.nome || '').toLowerCase().includes(termo) ||
            objTexto.toLowerCase().includes(termo) ||
            ccTexto.toLowerCase().includes(termo)
        );
    });

    if (contador) contador.textContent = `${filtrados.length} ${filtrados.length === 1 ? 'registro' : 'registros'}`;

    if (filtrados.length === 0) {
        tbody.innerHTML = '<tr><td colspan="6" style="text-align: center; color: #94a3b8; padding: 28px;">Nenhuma Atividade encontrada.</td></tr>';
        return;
    }

    const grupos = agruparPorFilialCtrl(filtrados);
    let html = '';

    grupos.forEach(group => {
        if (group.items.length === 0) return;
        html += `
            <tr class="ctrl-group-row">
                <td colspan="6"><i class="fas fa-building" style="margin-right: 8px;"></i>${escapeHtmlCtrl(group.nome)}</td>
            </tr>
        `;

        group.items.forEach(ativ => {
            const rowClass = ativ.status === 'Inativo' ? 'ctrl-row ctrl-row-inativo' : 'ctrl-row';
            const objDisplay = ativ.objetos_custo
                ? `[${escapeHtmlCtrl(ativ.objetos_custo.codigo || '-')}] ${escapeHtmlCtrl(ativ.objetos_custo.nome)}`
                : '<span style="color:#f87171;">Sem vínculo</span>';
            const ccDisplay = (ativ.objetos_custo && ativ.objetos_custo.centro_custo)
                ? escapeHtmlCtrl(ativ.objetos_custo.centro_custo.nome)
                : '-';

            html += `
                <tr class="${rowClass}">
                    <td><span class="ctrl-code-pill" style="background: rgba(16,185,129,0.14); color: #34d399;">${escapeHtmlCtrl(ativ.codigo)}</span></td>
                    <td>
                        <strong style="color: #f8fafc;">${escapeHtmlCtrl(ativ.nome)}</strong>
                        ${ativ.descricao ? `<span class="ctrl-subtext">${escapeHtmlCtrl(ativ.descricao)}</span>` : ''}
                    </td>
                    <td style="color: #c084fc;">${objDisplay}</td>
                    <td style="color: #60a5fa;">${ccDisplay}</td>
                    <td>${renderStatusBadgeCtrl(ativ.status)}</td>
                    <td style="text-align: center; white-space: nowrap;">
                        ${renderBotoesAcaoCtrl('atividades_processos', ativ.id, ativ.status, 'abrirModalAtividade', 'Atividade')}
                    </td>
                </tr>
            `;
        });
    });

    tbody.innerHTML = html;
};

window.abrirModalAtividade = function(id = null) {
    const ativ = id ? ctrlCache.ativ.find(item => item.id === id) : null;
    document.getElementById('modalAtividade').style.display = 'flex';

    carregarOpcoesFilialGenerico('ativFilialId').then(() => {
        const filialLogada = obterFilialUsuarioLogado();
        if (ativ) {
            document.getElementById('modalAtividadeTitle').innerHTML = '<i class="fas fa-project-diagram"></i> Editar Atividade / Processo';
            document.getElementById('ativId').value = ativ.id;
            document.getElementById('ativFilialId').value = ativ.filial_id === null ? 'CENTRAL' : ativ.filial_id;
            carregarOpcoesObjetoCustoAtiv().then(() => {
                document.getElementById('ativObjetoCustoId').value = ativ.objeto_custo_id || '';
            });
            document.getElementById('ativCodigo').value = ativ.codigo || '';
            document.getElementById('ativNome').value = ativ.nome || '';
            document.getElementById('ativDescricao').value = ativ.descricao || '';
            document.getElementById('ativStatus').value = ativ.status || 'Ativo';
        } else {
            document.getElementById('modalAtividadeTitle').innerHTML = '<i class="fas fa-project-diagram"></i> Nova Atividade / Processo';
            document.getElementById('ativId').value = '';
            document.getElementById('ativFilialId').value = filialLogada === null ? 'CENTRAL' : filialLogada;
            carregarOpcoesObjetoCustoAtiv();
            document.getElementById('ativCodigo').value = '';
            document.getElementById('ativNome').value = '';
            document.getElementById('ativDescricao').value = '';
            document.getElementById('ativStatus').value = 'Ativo';
        }
    });
};

window.fecharModalAtividade = () => document.getElementById('modalAtividade').style.display = 'none';

window.salvarAtividade = async function() {
    const id = document.getElementById('ativId').value;
    const objetoCustoId = parseInt(document.getElementById('ativObjetoCustoId').value, 10);
    const codigo = document.getElementById('ativCodigo').value.trim().toUpperCase();
    const nome = document.getElementById('ativNome').value.trim();

    if (isNaN(objetoCustoId) || !codigo || !nome) {
        return alert('Preencha o Objeto de Custo, Código e Nome da Atividade.');
    }

    const payload = {
        filial_id: obterFilialDb('ativFilialId'),
        objeto_custo_id: objetoCustoId,
        codigo: codigo,
        nome: nome,
        descricao: document.getElementById('ativDescricao').value.trim(),
        status: document.getElementById('ativStatus').value
    };

    try {
        const { error } = id
            ? await supabaseClient.from('atividades_processos').update(payload).eq('id', id)
            : await supabaseClient.from('atividades_processos').insert([payload]);

        if (error) throw error;

        fecharModalAtividade();
        await carregarAtividades();
    } catch (e) {
        console.error('Erro no Supabase:', e);
        if (e.code === '23505' || e.status === 409 || (e.message && e.message.includes('duplicate key'))) {
            alert('Erro 409 (Conflito): O Código da Atividade informado já está cadastrado.');
        } else {
            alert(`Erro ao salvar Atividade: ${e.message || 'Verifique o console.'}`);
        }
    }
};

// =====================================================================
// ESTRUTURA CORPORATIVA: SETORES
// =====================================================================
window.carregarSetores = async function() {
    const tbody = document.getElementById('tbodySetores');
    if (!tbody) return;
    tbody.innerHTML = '<tr><td colspan="4" style="text-align: center; padding: 24px;">Carregando dados...</td></tr>';

    try {
        let query = supabaseClient.from('setores').select('*').order('nome');
        const filialLogada = obterFilialUsuarioLogado();
        if (filialLogada !== null) query = query.eq('filial_id', filialLogada);

        const { data, error } = await query;
        if (error) throw error;

        ctrlCache.setores = data || [];
        atualizarKpisControladoria();
        renderizarSetores();
    } catch (e) {
        console.error(e);
        tbody.innerHTML = '<tr><td colspan="4" style="text-align: center; color: #ef4444; padding: 20px;">Erro ao carregar Setores.</td></tr>';
    }
};

window.renderizarSetores = function() {
    const tbody = document.getElementById('tbodySetores');
    const contador = document.getElementById('contadorSetor');
    if (!tbody) return;

    const termo = (document.getElementById('buscaSetor')?.value || '').trim().toLowerCase();
    const statusFiltro = document.getElementById('filtroStatusSetor')?.value || 'TODOS';

    const filtrados = ctrlCache.setores.filter(setor => {
        if (statusFiltro !== 'TODOS' && setor.status !== statusFiltro) return false;
        if (!termo) return true;
        return (
            (setor.nome || '').toLowerCase().includes(termo) ||
            (setor.descricao || '').toLowerCase().includes(termo)
        );
    });

    if (contador) contador.textContent = `${filtrados.length} ${filtrados.length === 1 ? 'registro' : 'registros'}`;

    if (filtrados.length === 0) {
        tbody.innerHTML = '<tr><td colspan="4" style="text-align: center; color: #94a3b8; padding: 28px;">Nenhum Setor encontrado.</td></tr>';
        return;
    }

    const grupos = agruparPorFilialCtrl(filtrados);
    let html = '';

    grupos.forEach(group => {
        if (group.items.length === 0) return;
        html += `
            <tr class="ctrl-group-row">
                <td colspan="4"><i class="fas fa-building" style="margin-right: 8px;"></i>${escapeHtmlCtrl(group.nome)}</td>
            </tr>
        `;

        group.items.forEach(setor => {
            const rowClass = setor.status === 'Inativo' ? 'ctrl-row ctrl-row-inativo' : 'ctrl-row';
            html += `
                <tr class="${rowClass}">
                    <td style="font-weight: 700; color: #34d399;">${escapeHtmlCtrl(setor.nome)}</td>
                    <td style="color: #94a3b8;">${escapeHtmlCtrl(setor.descricao || '-')}</td>
                    <td>${renderStatusBadgeCtrl(setor.status)}</td>
                    <td style="text-align: center; white-space: nowrap;">
                        ${renderBotoesAcaoCtrl('setores', setor.id, setor.status, 'abrirModalSetor', 'Setor')}
                    </td>
                </tr>
            `;
        });
    });

    tbody.innerHTML = html;
};

window.abrirModalSetor = function(id = null) {
    const setor = id ? ctrlCache.setores.find(item => item.id === id) : null;
    document.getElementById('modalSetor').style.display = 'flex';

    carregarOpcoesFilialGenerico('setorFilialId').then(() => {
        const filialLogada = obterFilialUsuarioLogado();
        if (setor) {
            document.getElementById('modalSetorTitle').innerHTML = '<i class="fas fa-network-wired"></i> Editar Setor';
            document.getElementById('setorId').value = setor.id;
            document.getElementById('setorNome').value = setor.nome || '';
            document.getElementById('setorDescricao').value = setor.descricao || '';
            document.getElementById('setorStatus').value = setor.status || 'Ativo';
            document.getElementById('setorFilialId').value = setor.filial_id === null ? 'CENTRAL' : setor.filial_id;
        } else {
            document.getElementById('modalSetorTitle').innerHTML = '<i class="fas fa-network-wired"></i> Novo Setor Corporativo';
            document.getElementById('setorId').value = '';
            document.getElementById('setorNome').value = '';
            document.getElementById('setorDescricao').value = '';
            document.getElementById('setorStatus').value = 'Ativo';
            document.getElementById('setorFilialId').value = filialLogada === null ? 'CENTRAL' : filialLogada;
        }
    });
};

window.fecharModalSetor = () => document.getElementById('modalSetor').style.display = 'none';

window.salvarSetor = async function() {
    const id = document.getElementById('setorId').value;
    const nome = document.getElementById('setorNome').value.trim();

    if (!nome) return alert('Preencha o Nome do Setor.');

    const payload = {
        filial_id: obterFilialDb('setorFilialId'),
        nome: nome,
        descricao: document.getElementById('setorDescricao').value.trim(),
        status: document.getElementById('setorStatus').value
    };

    try {
        const { error } = id
            ? await supabaseClient.from('setores').update(payload).eq('id', id)
            : await supabaseClient.from('setores').insert([payload]);

        if (error) throw error;

        fecharModalSetor();
        await carregarSetores();
    } catch (e) {
        console.error('Erro no Supabase:', e);
        if (e.code === '23505' || e.status === 409 || (e.message && e.message.includes('duplicate key'))) {
            alert('Erro 409 (Conflito): O Nome do Setor informado já está cadastrado.');
        } else {
            alert(`Erro ao salvar Setor: ${e.message || 'Verifique o console.'}`);
        }
    }
};

// =====================================================================
// ESTRUTURA CORPORATIVA: CARGOS & ORGANOGRAMA
// =====================================================================
window.atualizarFiltrosCargo = async function() {
    await Promise.all([
        carregarOpcoesSetorParaCargo(),
        carregarOpcoesCentroCustoParaCargo(),
        carregarOpcoesCargoSuperior()
    ]);
};

window.carregarOpcoesCargoSuperior = async function() {
    const select = document.getElementById('cargoSuperiorId');
    const filialId = document.getElementById('cargoFilialId').value;
    const cargoAtualId = document.getElementById('cargoId').value;
    if (!select) return;

    let query = supabaseClient.from('cargos').select('id, nome, filial_id').eq('status', 'Ativo').order('nome');
    if (filialId !== 'CENTRAL' && filialId !== '') {
        query = query.eq('filial_id', parseInt(filialId, 10));
    } else {
        query = query.is('filial_id', null);
    }

    const { data } = await query;
    if (!data || data.length === 0) {
        select.innerHTML = '<option value="">Nenhum (Topo da Hierarquia)</option>';
        return;
    }

    select.innerHTML = '<option value="">Nenhum (Topo da Hierarquia)</option>' + data
        .filter(c => String(c.id) !== String(cargoAtualId))
        .map(c => `<option value="${c.id}">${escapeHtmlCtrl(c.nome)}</option>`)
        .join('');
};

window.carregarOpcoesSetorParaCargo = async function() {
    const select = document.getElementById('cargoSetorId');
    const filialId = document.getElementById('cargoFilialId').value;
    if (!select) return;

    let query = supabaseClient.from('setores').select('id, nome').eq('status', 'Ativo').order('nome');
    if (filialId !== 'CENTRAL' && filialId !== '') {
        query = query.eq('filial_id', parseInt(filialId, 10));
    } else {
        query = query.is('filial_id', null);
    }

    const { data } = await query;
    if (!data || data.length === 0) {
        select.innerHTML = '<option value="">Nenhum Setor Ativo nesta Filial</option>';
        return;
    }

    select.innerHTML = '<option value="">Selecione o Setor...</option>' +
        data.map(s => `<option value="${s.id}">${escapeHtmlCtrl(s.nome)}</option>`).join('');
};

window.carregarOpcoesCentroCustoParaCargo = async function() {
    const select = document.getElementById('cargoCentroCustoId');
    const filialId = document.getElementById('cargoFilialId').value;
    if (!select) return;

    let query = supabaseClient.from('centro_custo').select('id, codigo, nome').eq('status', 'Ativo').order('codigo');
    if (filialId !== 'CENTRAL' && filialId !== '') {
        query = query.eq('filial_id', parseInt(filialId, 10));
    } else {
        query = query.is('filial_id', null);
    }

    const { data } = await query;
    if (!data || data.length === 0) {
        select.innerHTML = '<option value="">Nenhum CC Ativo nesta Filial</option>';
        return;
    }

    select.innerHTML = '<option value="">Selecione o CC Base...</option>' +
        data.map(cc => `<option value="${cc.id}">[${escapeHtmlCtrl(cc.codigo)}] - ${escapeHtmlCtrl(cc.nome)}</option>`).join('');
};

window.carregarCargos = async function() {
    const tbody = document.getElementById('tbodyCargos');
    if (!tbody) return;
    tbody.innerHTML = '<tr><td colspan="6" style="text-align: center; padding: 24px;">Carregando dados...</td></tr>';

    try {
        let query = supabaseClient.from('cargos').select('*, setores(nome), centro_custo(codigo, nome)').order('nivel_hierarquico');
        const filialLogada = obterFilialUsuarioLogado();
        if (filialLogada !== null) query = query.eq('filial_id', filialLogada);

        const { data, error } = await query;
        if (error) throw error;

        ctrlCache.cargos = data || [];
        atualizarKpisControladoria();
        renderizarCargos();
    } catch (e) {
        console.error(e);
        tbody.innerHTML = '<tr><td colspan="6" style="text-align: center; color: #ef4444; padding: 20px;">Erro ao carregar Cargos.</td></tr>';
    }
};

window.renderizarCargos = function() {
    const tbody = document.getElementById('tbodyCargos');
    const contador = document.getElementById('contadorCargo');
    if (!tbody) return;

    const termo = (document.getElementById('buscaCargo')?.value || '').trim().toLowerCase();
    const statusFiltro = document.getElementById('filtroStatusCargo')?.value || 'TODOS';

    const filtrados = ctrlCache.cargos.filter(cargo => {
        if (statusFiltro !== 'TODOS' && cargo.status !== statusFiltro) return false;
        if (!termo) return true;
        const setorNome = cargo.setores ? cargo.setores.nome : '';
        const ccNome = cargo.centro_custo ? `${cargo.centro_custo.codigo || ''} ${cargo.centro_custo.nome}` : '';
        return (
            (cargo.nome || '').toLowerCase().includes(termo) ||
            (cargo.nivel_hierarquico || '').toLowerCase().includes(termo) ||
            setorNome.toLowerCase().includes(termo) ||
            ccNome.toLowerCase().includes(termo)
        );
    });

    if (contador) contador.textContent = `${filtrados.length} ${filtrados.length === 1 ? 'registro' : 'registros'}`;

    if (filtrados.length === 0) {
        tbody.innerHTML = '<tr><td colspan="6" style="text-align: center; color: #94a3b8; padding: 28px;">Nenhum Cargo encontrado.</td></tr>';
        return;
    }

    function buildHierarchy(cargosGroup) {
        const groupIds = new Set(cargosGroup.map(c => c.id));
        const result = [];
        const roots = cargosGroup.filter(c => !c.cargo_superior_id || !groupIds.has(c.cargo_superior_id));
        roots.sort((a, b) => (a.nome || '').localeCompare(b.nome || ''));

        function traverse(node, level) {
            result.push({ ...node, treeLevel: level });
            const children = cargosGroup.filter(c => c.cargo_superior_id === node.id);
            children.sort((a, b) => (a.nome || '').localeCompare(b.nome || ''));
            children.forEach(child => traverse(child, level + 1));
        }
        roots.forEach(root => traverse(root, 0));
        return result;
    }

    const grupos = agruparPorFilialCtrl(filtrados);
    let html = '';

    grupos.forEach(group => {
        if (group.items.length === 0) return;
        html += `
            <tr class="ctrl-group-row">
                <td colspan="6"><i class="fas fa-building" style="margin-right: 8px;"></i>${escapeHtmlCtrl(group.nome)}</td>
            </tr>
        `;

        const hierarchicalCargos = buildHierarchy(group.items);
        hierarchicalCargos.forEach(cargo => {
            const isRoot = cargo.treeLevel === 0;
            const indent = cargo.treeLevel * 22;
            const prefix = isRoot ? '' : '<span style="color: #64748b; margin-right: 6px;">↳</span>';
            const rowClass = cargo.status === 'Inativo' ? 'ctrl-row ctrl-row-inativo' : 'ctrl-row';
            const setorNome = cargo.setores ? escapeHtmlCtrl(cargo.setores.nome) : 'N/A';
            const ccNome = cargo.centro_custo
                ? `[${escapeHtmlCtrl(cargo.centro_custo.codigo || '-')}] ${escapeHtmlCtrl(cargo.centro_custo.nome)}`
                : 'Global/Nenhum';

            html += `
                <tr class="${rowClass}">
                    <td style="padding-left: ${12 + indent}px; font-weight: ${isRoot ? '700' : '500'}; color: ${isRoot ? '#fde047' : '#f59e0b'};">
                        ${prefix}${escapeHtmlCtrl(cargo.nome)}
                    </td>
                    <td style="color: #f8fafc;">${escapeHtmlCtrl(cargo.nivel_hierarquico)}</td>
                    <td style="color: #94a3b8;">${setorNome}</td>
                    <td style="color: #60a5fa;">${ccNome}</td>
                    <td>${renderStatusBadgeCtrl(cargo.status)}</td>
                    <td style="text-align: center; white-space: nowrap;">
                        ${renderBotoesAcaoCtrl('cargos', cargo.id, cargo.status, 'abrirModalCargo', 'Cargo')}
                    </td>
                </tr>
            `;
        });
    });

    tbody.innerHTML = html;
};

window.abrirModalCargo = function(id = null) {
    const cargo = id ? ctrlCache.cargos.find(item => item.id === id) : null;
    document.getElementById('modalCargo').style.display = 'flex';

    carregarOpcoesFilialGenerico('cargoFilialId').then(() => {
        const filialLogada = obterFilialUsuarioLogado();
        if (cargo) {
            document.getElementById('modalCargoTitle').innerHTML = '<i class="fas fa-user-tie"></i> Editar Cargo';
            document.getElementById('cargoId').value = cargo.id;
            document.getElementById('cargoFilialId').value = cargo.filial_id === null ? 'CENTRAL' : cargo.filial_id;

            atualizarFiltrosCargo().then(() => {
                document.getElementById('cargoNome').value = cargo.nome || '';
                document.getElementById('cargoHierarquia').value = cargo.nivel_hierarquico || 'Operacional';
                document.getElementById('cargoStatus').value = cargo.status || 'Ativo';
                document.getElementById('cargoSetorId').value = cargo.setor_id || '';
                document.getElementById('cargoCentroCustoId').value = cargo.centro_custo_id || '';
                document.getElementById('cargoSuperiorId').value = cargo.cargo_superior_id || '';
            });
        } else {
            document.getElementById('modalCargoTitle').innerHTML = '<i class="fas fa-user-tie"></i> Novo Cargo / Posição';
            document.getElementById('cargoId').value = '';
            document.getElementById('cargoFilialId').value = filialLogada === null ? 'CENTRAL' : filialLogada;

            atualizarFiltrosCargo().then(() => {
                document.getElementById('cargoNome').value = '';
                document.getElementById('cargoHierarquia').value = 'Operacional';
                document.getElementById('cargoStatus').value = 'Ativo';
                document.getElementById('cargoSetorId').value = '';
                document.getElementById('cargoCentroCustoId').value = '';
                document.getElementById('cargoSuperiorId').value = '';
            });
        }
    });
};

window.fecharModalCargo = () => document.getElementById('modalCargo').style.display = 'none';

window.salvarCargo = async function() {
    const id = document.getElementById('cargoId').value;
    const superiorVal = document.getElementById('cargoSuperiorId').value;
    const nomeCargo = document.getElementById('cargoNome').value.trim();
    const setorId = parseInt(document.getElementById('cargoSetorId').value, 10);
    const centroCustoId = parseInt(document.getElementById('cargoCentroCustoId').value, 10);

    if (!nomeCargo || isNaN(setorId) || isNaN(centroCustoId)) {
        return alert('Preencha o Nome, Setor e Centro de Custo corretamente.');
    }

    const payload = {
        filial_id: obterFilialDb('cargoFilialId'),
        nome: nomeCargo,
        nivel_hierarquico: document.getElementById('cargoHierarquia').value,
        nivel_acesso: nomeCargo,
        setor_id: setorId,
        centro_custo_id: centroCustoId,
        cargo_superior_id: superiorVal ? parseInt(superiorVal, 10) : null,
        status: document.getElementById('cargoStatus').value
    };

    try {
        const { error } = id
            ? await supabaseClient.from('cargos').update(payload).eq('id', id)
            : await supabaseClient.from('cargos').insert([payload]);

        if (error) throw error;

        fecharModalCargo();
        await carregarCargos();
    } catch (e) {
        console.error('Erro no Supabase:', e);
        if (e.code === '23505' || e.status === 409 || (e.message && e.message.includes('duplicate key'))) {
            alert('Erro 409 (Conflito): O Nome do Cargo informado já está cadastrado.');
        } else {
            alert(`Falha ao salvar Cargo: ${e.message || 'Verifique o console.'}`);
        }
    }
};

// =====================================================================
// ESTRUTURA CORPORATIVA: GESTORES E RESPONSÁVEIS (VÍNCULO OFICIAL RH)
// =====================================================================
let lideresModalCache = [];

window.atualizarOpcoesModalResponsavel = async function(colabIdAtual = null, nomeLegado = '', cargoLegado = '') {
    await Promise.all([
        carregarOpcoesSetorParaResponsavel(),
        carregarOpcoesLideresParaResponsavel(colabIdAtual, nomeLegado, cargoLegado)
    ]);
};

window.carregarOpcoesLideresParaResponsavel = async function(colabIdAtual = null, nomeLegado = '', cargoLegado = '') {
    const select = document.getElementById('respColaboradorId');
    const filialId = document.getElementById('respFilialId').value;
    if (!select) return;

    select.innerHTML = '<option value="">Carregando líderes...</option>';

    try {
        let query = supabaseClient
            .from('rh_colaboradores')
            .select('id, cod_funcionario, nome, funcao, filial_id, status, data_desligamento')
            .eq('status', 'Ativo')
            .is('data_desligamento', null)
            .order('nome', { ascending: true });

        if (filialId !== 'CENTRAL' && filialId !== '') {
            query = query.eq('filial_id', parseInt(filialId, 10));
        } else {
            query = query.is('filial_id', null);
        }

        const { data, error } = await query;
        if (error) throw error;

        const termosLideranca = ['supervisor', 'coordenador', 'gerente', 'diretor', 'encarregado', 'lider', 'líder'];
        const lideres = (data || []).filter(col => {
            if (colabIdAtual && String(col.id) === String(colabIdAtual)) return true;
            const funcNorm = String(col.funcao || '').toLowerCase();
            return termosLideranca.some(t => funcNorm.includes(t));
        });

        lideresModalCache = lideres;

        let html = '<option value="">Selecione o gestor responsável...</option>';
        if (lideres.length === 0) {
            html = '<option value="">Nenhum gestor/líder ativo encontrado nesta filial</option>';
        } else {
            html += lideres.map(col => {
                const mat = col.cod_funcionario ? `[${String(col.cod_funcionario).padStart(4, '0')}] ` : '';
                const func = col.funcao ? ` — ${col.funcao}` : '';
                return `<option value="${col.id}">${escapeHtmlCtrl(mat + col.nome + func)}</option>`;
            }).join('');
        }

        // Mantém compatibilidade visual ao editar um registro legado ainda sem colaborador_id
        if (!colabIdAtual && nomeLegado) {
            html += `<option value="LEGADO" selected>${escapeHtmlCtrl(nomeLegado)} (Cadastro anterior — selecione o novo vínculo)</option>`;
        }

        select.innerHTML = html;

        if (colabIdAtual) {
            select.value = String(colabIdAtual);
            aoSelecionarColaboradorResponsavel();
        } else if (nomeLegado) {
            document.getElementById('respCargo').value = cargoLegado || '';
        } else {
            document.getElementById('respCargo').value = '';
        }
    } catch (e) {
        console.error('Erro ao carregar líderes do RH:', e);
        select.innerHTML = '<option value="">Erro ao carregar líderes</option>';
    }
};

window.aoSelecionarColaboradorResponsavel = function() {
    const colabId = document.getElementById('respColaboradorId')?.value || '';
    const inputCargo = document.getElementById('respCargo');
    if (!inputCargo) return;

    if (!colabId || colabId === 'LEGADO') {
        if (!colabId) inputCargo.value = '';
        return;
    }

    const colab = lideresModalCache.find(c => String(c.id) === String(colabId));
    inputCargo.value = colab ? (colab.funcao || 'Função não informada') : '';
};

window.carregarOpcoesSetorParaResponsavel = async function() {
    const select = document.getElementById('respSetorId');
    const filialId = document.getElementById('respFilialId').value;
    if (!select) return;

    let query = supabaseClient.from('setores').select('id, nome').eq('status', 'Ativo').order('nome');
    if (filialId !== 'CENTRAL' && filialId !== '') {
        query = query.eq('filial_id', parseInt(filialId, 10));
    } else {
        query = query.is('filial_id', null);
    }

    const { data } = await query;
    if (!data || data.length === 0) {
        select.innerHTML = '<option value="">Nenhum Setor Ativo nesta Filial</option>';
        return;
    }

    select.innerHTML = '<option value="">Selecione o Setor...</option>' +
        data.map(s => `<option value="${s.id}">${escapeHtmlCtrl(s.nome)}</option>`).join('');
};

window.carregarResponsaveis = async function() {
    const tbody = document.getElementById('tbodyResponsaveis');
    if (!tbody) return;
    tbody.innerHTML = '<tr><td colspan="5" style="text-align: center; padding: 24px;">Carregando dados...</td></tr>';

    try {
        let query = supabaseClient.from('responsaveis_setor').select('*, setores(nome)').order('nome_responsavel');
        const filialLogada = obterFilialUsuarioLogado();
        if (filialLogada !== null) query = query.eq('filial_id', filialLogada);

        const { data, error } = await query;
        if (error) throw error;

        ctrlCache.responsaveis = data || [];
        renderizarResponsaveis();
    } catch (e) {
        console.error(e);
        tbody.innerHTML = '<tr><td colspan="5" style="text-align: center; color: #ef4444; padding: 20px;">Erro ao carregar Responsáveis.</td></tr>';
    }
};

window.renderizarResponsaveis = function() {
    const tbody = document.getElementById('tbodyResponsaveis');
    const contador = document.getElementById('contadorResp');
    if (!tbody) return;

    const termo = (document.getElementById('buscaResp')?.value || '').trim().toLowerCase();
    const statusFiltro = document.getElementById('filtroStatusResp')?.value || 'TODOS';

    const filtrados = ctrlCache.responsaveis.filter(resp => {
        if (statusFiltro !== 'TODOS' && resp.status !== statusFiltro) return false;
        if (!termo) return true;
        const setorNome = resp.setores ? resp.setores.nome : '';
        return (
            (resp.nome_responsavel || '').toLowerCase().includes(termo) ||
            (resp.cargo || '').toLowerCase().includes(termo) ||
            setorNome.toLowerCase().includes(termo)
        );
    });

    if (contador) contador.textContent = `${filtrados.length} ${filtrados.length === 1 ? 'registro' : 'registros'}`;

    if (filtrados.length === 0) {
        tbody.innerHTML = '<tr><td colspan="5" style="text-align: center; color: #94a3b8; padding: 28px;">Nenhum Responsável encontrado.</td></tr>';
        return;
    }

    const grupos = agruparPorFilialCtrl(filtrados);
    let html = '';

    grupos.forEach(group => {
        if (group.items.length === 0) return;
        html += `
            <tr class="ctrl-group-row">
                <td colspan="5"><i class="fas fa-building" style="margin-right: 8px;"></i>${escapeHtmlCtrl(group.nome)}</td>
            </tr>
        `;

        group.items.forEach(resp => {
            const rowClass = resp.status === 'Inativo' ? 'ctrl-row ctrl-row-inativo' : 'ctrl-row';
            const setorNome = resp.setores ? escapeHtmlCtrl(resp.setores.nome) : 'Desconhecido';
            const seloRh = resp.colaborador_id
                ? ' <i class="fas fa-check-circle" style="color:#34d399; font-size:0.78rem;" title="Vinculado ao cadastro oficial do RH"></i>'
                : ' <i class="fas fa-exclamation-circle" style="color:#fbbf24; font-size:0.78rem;" title="Cadastro legado sem vínculo por ID (edite para vincular)"></i>';

            html += `
                <tr class="${rowClass}">
                    <td style="font-weight: 700; color: #f8fafc;">${escapeHtmlCtrl(resp.nome_responsavel)}${seloRh}</td>
                    <td style="color: #cbd5e1;">${escapeHtmlCtrl(resp.cargo)}</td>
                    <td style="color: #94a3b8;">${setorNome}</td>
                    <td>${renderStatusBadgeCtrl(resp.status)}</td>
                    <td style="text-align: center; white-space: nowrap;">
                        ${renderBotoesAcaoCtrl('responsaveis_setor', resp.id, resp.status, 'abrirModalResponsavel', 'Responsável')}
                    </td>
                </tr>
            `;
        });
    });

    tbody.innerHTML = html;
};

window.abrirModalResponsavel = function(id = null) {
    const resp = id ? ctrlCache.responsaveis.find(item => item.id === id) : null;
    document.getElementById('modalResponsavel').style.display = 'flex';

    carregarOpcoesFilialGenerico('respFilialId').then(() => {
        const filialLogada = obterFilialUsuarioLogado();
        if (resp) {
            document.getElementById('modalResponsavelTitle').innerHTML = '<i class="fas fa-user-check"></i> Editar Responsável';
            document.getElementById('respId').value = resp.id;
            document.getElementById('respFilialId').value = resp.filial_id === null ? 'CENTRAL' : resp.filial_id;
            document.getElementById('respStatus').value = resp.status || 'Ativo';

            atualizarOpcoesModalResponsavel(resp.colaborador_id || null, resp.nome_responsavel || '', resp.cargo || '').then(() => {
                document.getElementById('respSetorId').value = resp.setor_id || '';
            });
        } else {
            document.getElementById('modalResponsavelTitle').innerHTML = '<i class="fas fa-user-check"></i> Novo Responsável por Setor';
            document.getElementById('respId').value = '';
            document.getElementById('respFilialId').value = filialLogada === null ? 'CENTRAL' : filialLogada;
            document.getElementById('respStatus').value = 'Ativo';
            document.getElementById('respCargo').value = '';

            atualizarOpcoesModalResponsavel(null, '', '').then(() => {
                document.getElementById('respSetorId').value = '';
            });
        }
    });
};

window.fecharModalResponsavel = () => document.getElementById('modalResponsavel').style.display = 'none';

window.salvarResponsavel = async function() {
    const id = document.getElementById('respId').value;
    const colabVal = document.getElementById('respColaboradorId').value;
    const setorId = parseInt(document.getElementById('respSetorId').value, 10);

    if (!colabVal || colabVal === 'LEGADO' || isNaN(setorId)) {
        return alert('Selecione um Gestor/Líder oficial da base de RH e o Setor corretamente.');
    }

    const colabObj = lideresModalCache.find(c => String(c.id) === String(colabVal));
    if (!colabObj) {
        return alert('Colaborador selecionado não encontrado. Recarregue o modal e tente novamente.');
    }

    const payload = {
        filial_id: obterFilialDb('respFilialId'),
        colaborador_id: colabObj.id,
        nome_responsavel: colabObj.nome,
        cargo: colabObj.funcao || 'Gestor',
        setor_id: setorId,
        status: document.getElementById('respStatus').value
    };

    try {
        const { error } = id
            ? await supabaseClient.from('responsaveis_setor').update(payload).eq('id', id)
            : await supabaseClient.from('responsaveis_setor').insert([payload]);

        if (error) throw error;

        fecharModalResponsavel();
        await carregarResponsaveis();
    } catch (e) {
        console.error('Erro no Supabase:', e);
        if (e.code === '23505' || e.status === 409 || (e.message && e.message.includes('duplicate key'))) {
            alert('Erro 409 (Conflito): Este Responsável já está cadastrado.');
        } else {
            alert(`Erro ao salvar o Responsável: ${e.message || 'Verifique o console.'}`);
        }
    }
};