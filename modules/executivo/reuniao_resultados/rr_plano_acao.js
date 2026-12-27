// ==================== modules/executivo/reuniao_resultados/rr_plano_acao.js ====================
// Pilar 5: Gestão Executiva de Planos de Ação (Multi-Filial, Múltiplos Responsáveis, Dependência Matriz/Externa, Histórico de Prazos, Kanban, Lista e Cobrança WhatsApp)

window.paState = {
    lista: [],
    colaboradoresPorFilial: {}, // Cache por filial ('TODAS' ou id) para evitar buscas desnecessárias
    setoresMap: {},
    visualizacao: 'kanban', // 'kanban' | 'lista' | 'arquivadas'
    dragId: null,
    modalResponsaveis: [], // Lista temporária de responsáveis selecionados no modal
    modalPrazoAnterior: null // Guarda o prazo salvo ao abrir edição para detectar reprogramação
};

window.carregarColaboradoresAtivosPA = async function(filialVal) {
    const chave = (filialVal && filialVal !== 'TODAS') ? String(filialVal) : 'TODAS';
    if (window.paState.colaboradoresPorFilial[chave]) {
        return window.paState.colaboradoresPorFilial[chave];
    }

    let qColabs = window.supabaseClient
        .from('rh_colaboradores')
        .select('id, nome, status, filial_id, setor_id, funcao, telefone')
        .order('nome', { ascending: true });

    qColabs = window.rrAplicarFiltroFilial(qColabs, chave);

    const { data, error } = await qColabs;
    if (error) {
        console.warn('[Plano de Ação] Erro ao buscar colaboradores:', error);
        return [];
    }

    const ativos = (data || []).filter(c => {
        const st = String(c.status || '').toLowerCase();
        return st !== 'inativo' && st !== 'desligado';
    });

    window.paState.colaboradoresPorFilial[chave] = ativos;
    return ativos;
};

window.carregarPilarPlanoAcao = async function(filtros) {
    const { filialId } = filtros || window.rrObterFiltros();

    try {
        let query = window.supabaseClient
            .from('executivo_planos_acao')
            .select('*')
            .order('data_prazo', { ascending: true, nullsFirst: false })
            .order('created_at', { ascending: false });

        query = window.rrAplicarFiltroFilial(query, filialId);

        const [resPlanos, resSetores] = await Promise.all([
            query,
            window.supabaseClient.from('setores').select('id, nome'),
            window.carregarColaboradoresAtivosPA(filialId)
        ]);

        if (resPlanos.error) throw resPlanos.error;

        window.paState.lista = resPlanos.data || [];

        const sMap = {};
        (resSetores.data || []).forEach(s => { sMap[String(s.id)] = s.nome; });
        window.paState.setoresMap = sMap;

        window.popularFiltroSetoresPA();
        window.renderizarPlanosAcao();
    } catch (e) {
        console.error('[Plano de Ação] Erro ao carregar:', e);
        const col = document.getElementById('paColTodo');
        if (col) col.innerHTML = `<div style="color:#f87171; font-size:0.82rem; padding:12px;">Erro ao carregar tabela executivo_planos_acao. Verifique se o SQL foi executado.</div>`;
    }
};

window.popularFiltroSetoresPA = function() {
    const selFiltro = document.getElementById('paFiltroSetor');
    const datalist = document.getElementById('paDatalistSetores');
    const nomesSetores = new Set(['Operacional', 'Manutenção', 'RH', 'SSMA', 'Almoxarifado', 'Controladoria', 'Diretoria']);

    Object.values(window.paState.setoresMap || {}).forEach(n => { if (n) nomesSetores.add(n); });
    (window.paState.lista || []).forEach(p => { if (p.setor) nomesSetores.add(p.setor); });

    const ordenados = Array.from(nomesSetores).sort((a, b) => a.localeCompare(b));

    if (selFiltro) {
        const atual = selFiltro.value || 'TODOS';
        selFiltro.innerHTML = '<option value="TODOS">Todos os Setores</option>' +
            ordenados.map(s => `<option value="${paEsc(s)}">${paEsc(s)}</option>`).join('');
        if (atual === 'TODOS' || ordenados.includes(atual)) selFiltro.value = atual;
    }

    if (datalist) {
        datalist.innerHTML = ordenados.map(s => `<option value="${paEsc(s)}"></option>`).join('');
    }
};

window.mudarVisualizacaoPA = function(modo) {
    window.paState.visualizacao = modo;
    ['kanban', 'lista', 'arquivadas'].forEach(m => {
        document.getElementById(`paViewBtn-${m}`)?.classList.toggle('active', m === modo);
    });

    const elKanban = document.getElementById('paView-kanban');
    const elTabela = document.getElementById('paView-tabela');
    if (elKanban) elKanban.style.display = modo === 'kanban' ? 'grid' : 'none';
    if (elTabela) elTabela.style.display = modo === 'kanban' ? 'none' : 'block';

    window.renderizarPlanosAcao();
};

function paEsc(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function paFormatarDataBR(dataIso) {
    if (!dataIso) return 'Sem data';
    const [a, m, d] = String(dataIso).slice(0, 10).split('-');
    if (!a || !m || !d) return String(dataIso);
    return `${d}/${m}/${a}`;
}

function paFormatarDataHoraBR(isoStr) {
    if (!isoStr) return '';
    try {
        const dt = new Date(isoStr);
        return dt.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
    } catch {
        return String(isoStr);
    }
}

function paObterResponsaveis(item) {
    if (Array.isArray(item?.responsaveis) && item.responsaveis.length > 0) {
        return item.responsaveis;
    }
    if (item?.responsavel) {
        return [{
            nome: item.responsavel,
            setor: item.setor || '',
            telefone: item.telefone_responsavel || ''
        }];
    }
    return [];
}

function paObterHistoricoPrazos(item) {
    return Array.isArray(item?.historico_prazos) ? item.historico_prazos : [];
}

function paNomeFilial(filialId) {
    if (filialId === null || filialId === undefined || filialId === '') return 'Corporativo';
    const f = (window.rrState?.filiais || []).find(x => String(x.id) === String(filialId));
    return f ? f.nome : `Filial ${filialId}`;
}

function paInfoPrazo(dataIso, status) {
    if (!dataIso) return { texto: 'Sem prazo', classe: 'info', atrasado: false, dias: 0 };
    const [a, m, d] = String(dataIso).slice(0, 10).split('-');
    const br = `${d}/${m}/${a}`;
    if (status === 'DONE' || status === 'ARCHIVED') {
        return { texto: br, classe: 'ok', atrasado: false, dias: 0 };
    }

    const hoje = new Date();
    hoje.setHours(0, 0, 0, 0);
    const dt = new Date(Number(a), Number(m) - 1, Number(d));
    const diff = Math.round((dt - hoje) / 86400000);

    if (diff < 0) return { texto: `${br} (${Math.abs(diff)}d atraso)`, classe: 'danger', atrasado: true, dias: diff };
    if (diff === 0) return { texto: `${br} (Vence hoje)`, classe: 'warn', atrasado: false, dias: 0 };
    if (diff === 1) return { texto: `${br} (Falta 1 dia)`, classe: 'warn', atrasado: false, dias: 1 };
    if (diff <= 3) return { texto: `${br} (Faltam ${diff}d)`, classe: 'warn', atrasado: false, dias: diff };
    return { texto: `${br} (Faltam ${diff}d)`, classe: 'info', atrasado: false, dias: diff };
}

function paBadgePrioridade(prio) {
    const map = {
        CRITICA: { label: 'Crítica', cls: 'danger' },
        ALTA: { label: 'Alta', cls: 'warn' },
        MEDIA: { label: 'Média', cls: 'info' },
        BAIXA: { label: 'Baixa', cls: 'ok' }
    };
    const p = map[prio] || map.MEDIA;
    return `<span class="rr-pill ${p.cls}">${p.label}</span>`;
}

function paHtmlDependenciaExterna(item) {
    const tipo = item?.tipo_dependencia || 'INTERNA';
    if (tipo === 'INTERNA') return '';

    const labelTipo = tipo === 'MATRIZ' ? 'Matriz' : 'Externo';
    const icone = tipo === 'MATRIZ' ? 'fa-building' : 'fa-handshake';
    const empresa = item.externo_empresa ? paEsc(item.externo_empresa) : '';
    const contato = item.externo_contato ? paEsc(item.externo_contato) : '';
    const detalhe = [empresa, contato].filter(Boolean).join(' • ');

    return `
        <div style="background: rgba(245, 158, 11, 0.12); border: 1px solid rgba(245, 158, 11, 0.3); border-radius: 7px; padding: 6px 8px; font-size: 0.72rem; color: #fde68a; display: flex; align-items: flex-start; gap: 6px;">
            <i class="fas ${icone}" style="color: #fbbf24; margin-top: 2px;"></i>
            <div>
                <strong style="color: #fbbf24;">Depende (${labelTipo}):</strong> ${detalhe || 'Não informado'}
            </div>
        </div>
    `;
}

window.renderizarPlanosAcao = function() {
    const todos = window.paState.lista || [];
    const ativos = todos.filter(x => x.status !== 'ARCHIVED');

    const todo = ativos.filter(x => x.status === 'TODO');
    const doing = ativos.filter(x => x.status === 'DOING');
    const done = ativos.filter(x => x.status === 'DONE');
    const abertas = todo.length + doing.length;
    const atrasadas = ativos.filter(x => paInfoPrazo(x.data_prazo, x.status).atrasado).length;
    const criticas = ativos.filter(x => x.status !== 'DONE' && (x.prioridade === 'CRITICA' || x.prioridade === 'ALTA')).length;
    const taxa = ativos.length > 0 ? Math.round((done.length / ativos.length) * 100) : 0;

    window.rrSetText('paKpiAbertas', abertas);
    window.rrSetText('paKpiAbertasSub', `${todo.length} a iniciar • ${doing.length} em andamento`);
    window.rrSetText('paKpiAtrasadas', atrasadas);
    window.rrSetText('paKpiConcluidas', done.length);
    window.rrSetText('paKpiTaxaEntrega', `${taxa}% de conclusão`);
    window.rrSetText('paKpiCriticas', criticas);

    const bAtr = document.getElementById('paKpiAtrasadasBadge');
    if (bAtr) {
        bAtr.className = `rr-pill ${atrasadas > 0 ? 'danger' : 'ok'}`;
        bAtr.textContent = atrasadas > 0 ? 'Cobrar' : 'Em Dia';
    }

    const termo = (document.getElementById('paBusca')?.value || '').toLowerCase().trim();
    const setorFiltro = document.getElementById('paFiltroSetor')?.value || 'TODOS';
    const prioFiltro = document.getElementById('paFiltroPrioridade')?.value || 'TODAS';

    const baseModo = window.paState.visualizacao === 'arquivadas'
        ? todos.filter(x => x.status === 'ARCHIVED')
        : ativos;

    const filtrados = baseModo.filter(item => {
        if (setorFiltro !== 'TODOS' && item.setor !== setorFiltro) return false;
        if (prioFiltro !== 'TODAS' && item.prioridade !== prioFiltro) return false;
        if (termo) {
            const nomesResps = paObterResponsaveis(item).map(r => r.nome).join(' ');
            const txt = `${item.titulo || ''} ${item.descricao || ''} ${item.responsavel || ''} ${nomesResps} ${item.setor || ''} ${item.externo_empresa || ''} ${item.externo_contato || ''}`.toLowerCase();
            if (!txt.includes(termo)) return false;
        }
        return true;
    });

    if (window.paState.visualizacao === 'kanban') {
        window.renderizarKanbanPA(filtrados);
    } else {
        window.renderizarTabelaPA(filtrados);
    }
};

window.renderizarKanbanPA = function(lista) {
    const cols = {
        TODO: document.getElementById('paColTodo'),
        DOING: document.getElementById('paColDoing'),
        DONE: document.getElementById('paColDone')
    };
    const counts = { TODO: 0, DOING: 0, DONE: 0 };

    Object.values(cols).forEach(c => { if (c) c.innerHTML = ''; });

    lista.forEach(item => {
        const st = cols[item.status] ? item.status : 'TODO';
        counts[st]++;
        const prazo = paInfoPrazo(item.data_prazo, item.status);
        const prog = Number(item.progresso || 0);
        const resps = paObterResponsaveis(item);
        const histPrazos = paObterHistoricoPrazos(item);
        const isDepExterna = item.tipo_dependencia && item.tipo_dependencia !== 'INTERNA';

        const nomesHtml = resps.length > 0
            ? resps.map(r => paEsc(r.nome)).join(', ')
            : paEsc(item.responsavel || 'Não definido');

        const cobrancasTxt = item.cobrancas_count > 0
            ? `<span title="Cobranças enviadas" style="font-size:0.7rem; color:#fbbf24;"><i class="fas fa-bell"></i> ${item.cobrancas_count}x</span>`
            : '';

        const histBadgeHtml = histPrazos.length > 0
            ? `<button type="button" onclick="window.abrirModalHistoricoPrazosPA(${item.id})" title="Ver histórico de alterações de data" style="background: rgba(251, 191, 36, 0.14); border: 1px solid rgba(251, 191, 36, 0.35); color: #fbbf24; border-radius: 999px; padding: 2px 7px; font-size: 0.68rem; font-weight: 700; cursor: pointer; display: inline-flex; align-items: center; gap: 4px;"><i class="fas fa-history"></i> ${histPrazos.length}x</button>`
            : '';

        const cardHtml = `
            <div class="pa-card prio-${item.prioridade || 'MEDIA'}" draggable="true" data-id="${item.id}"
                 ondragstart="window.paDragStart(event)" ondragend="window.paDragEnd(event)">
                <div class="pa-card-top">
                    <div style="display:flex; gap:6px; align-items:center; flex-wrap:wrap;">
                        ${paBadgePrioridade(item.prioridade)}
                        <span class="rr-pill info">${paEsc(item.setor)}</span>
                    </div>
                    <span style="font-size:0.7rem; color:#94a3b8;">${paEsc(paNomeFilial(item.filial_id))}</span>
                </div>

                <div class="pa-card-title">${paEsc(item.titulo)}</div>
                ${item.descricao ? `<div class="pa-card-desc">${paEsc(item.descricao)}</div>` : ''}
                ${paHtmlDependenciaExterna(item)}

                <div>
                    <div style="display:flex; justify-content:space-between; font-size:0.7rem; color:#94a3b8; margin-bottom:4px;">
                        <span>Avanço</span>
                        <strong style="color:#e2e8f0;">${prog}%</strong>
                    </div>
                    <div class="pa-progress-track">
                        <div class="pa-progress-fill" style="width:${prog}%;"></div>
                    </div>
                </div>

                <div class="pa-card-meta" style="align-items: flex-start; gap: 6px;">
                    <span style="line-height: 1.35;">
                        <i class="fas ${resps.length > 1 ? 'fa-users' : 'fa-user'}" style="color:#38bdf8; margin-right:4px;"></i>${isDepExterna ? '<strong style="color:#94a3b8; font-size:0.68rem;">Filial: </strong>' : ''}${nomesHtml}
                    </span>
                    <div style="display:flex; align-items:center; gap:4px; flex-shrink:0;">
                        <span class="rr-pill ${prazo.classe}"><i class="fas fa-calendar-alt" style="margin-right:4px;"></i>${prazo.texto}</span>
                        ${histBadgeHtml}
                    </div>
                </div>

                <div class="pa-card-footer">
                    <div style="display:flex; align-items:center; gap:8px;">${cobrancasTxt}</div>
                    <div style="display:flex; gap:5px;">
                        ${item.status !== 'DONE' ? `<button class="pa-icon-btn wpp" onclick="window.cobrarResponsavelPA(${item.id})" title="Cobrar responsável via WhatsApp"><i class="fab fa-whatsapp"></i></button>` : ''}
                        <button class="pa-icon-btn" onclick="window.abrirModalPlanoAcao(${item.id})" title="Editar"><i class="fas fa-edit"></i></button>
                        ${item.status === 'DONE'
                            ? `<button class="pa-icon-btn ok" onclick="window.alterarStatusPA(${item.id}, 'ARCHIVED')" title="Arquivar no Histórico"><i class="fas fa-archive"></i></button>`
                            : `<button class="pa-icon-btn ok" onclick="window.alterarStatusPA(${item.id}, 'DONE')" title="Concluir Ação"><i class="fas fa-check"></i></button>`}
                        <button class="pa-icon-btn danger" onclick="window.excluirPlanoAcao(${item.id})" title="Excluir"><i class="fas fa-trash"></i></button>
                    </div>
                </div>
            </div>
        `;

        cols[st]?.insertAdjacentHTML('beforeend', cardHtml);
    });

    window.rrSetText('paCountTodo', counts.TODO);
    window.rrSetText('paCountDoing', counts.DOING);
    window.rrSetText('paCountDone', counts.DONE);

    Object.entries(cols).forEach(([k, el]) => {
        if (el && counts[k] === 0) {
            el.innerHTML = `<div style="text-align:center; padding:26px 10px; color:#64748b; font-size:0.8rem; border:1px dashed rgba(148,163,184,0.18); border-radius:10px;">Nenhuma ação nesta coluna</div>`;
        }
    });
};

window.renderizarTabelaPA = function(lista) {
    const tbody = document.getElementById('paTabelaBody');
    if (!tbody) return;

    if (lista.length === 0) {
        tbody.innerHTML = `<tr><td colspan="8" style="text-align:center; padding:28px; color:#94a3b8;">Nenhum plano de ação encontrado.</td></tr>`;
        return;
    }

    const statusLabel = {
        TODO: '<span class="rr-pill danger">A Iniciar</span>',
        DOING: '<span class="rr-pill warn">Em Andamento</span>',
        DONE: '<span class="rr-pill ok">Concluído</span>',
        ARCHIVED: '<span class="rr-pill info">Arquivado</span>'
    };

    tbody.innerHTML = lista.map(item => {
        const prazo = paInfoPrazo(item.data_prazo, item.status);
        const prog = Number(item.progresso || 0);
        const isArch = item.status === 'ARCHIVED';
        const resps = paObterResponsaveis(item);
        const histPrazos = paObterHistoricoPrazos(item);

        const nomesHtml = resps.length > 0
            ? resps.map(r => paEsc(r.nome)).join(', ')
            : paEsc(item.responsavel || '—');

        const depHtml = (item.tipo_dependencia && item.tipo_dependencia !== 'INTERNA')
            ? `<div style="font-size:0.71rem; color:#fbbf24; margin-top:3px;"><i class="fas ${item.tipo_dependencia === 'MATRIZ' ? 'fa-building' : 'fa-handshake'}"></i> ${item.tipo_dependencia === 'MATRIZ' ? 'Matriz' : 'Externo'}: ${paEsc([item.externo_empresa, item.externo_contato].filter(Boolean).join(' • '))}</div>`
            : '';

        const histBtn = histPrazos.length > 0
            ? `<div style="margin-top:4px;"><button type="button" onclick="window.abrirModalHistoricoPrazosPA(${item.id})" style="background: rgba(251, 191, 36, 0.14); border: 1px solid rgba(251, 191, 36, 0.35); color: #fbbf24; border-radius: 999px; padding: 2px 7px; font-size: 0.68rem; font-weight: 700; cursor: pointer;"><i class="fas fa-history"></i> ${histPrazos.length}x reprogramado</button></div>`
            : '';

        return `
            <tr>
                <td>${paBadgePrioridade(item.prioridade)}</td>
                <td>
                    <strong style="color:#f8fafc; display:block;">${paEsc(item.titulo)}</strong>
                    ${item.descricao ? `<span style="font-size:0.75rem; color:#94a3b8;">${paEsc(item.descricao)}</span>` : ''}
                </td>
                <td>
                    <div style="font-weight:600; color:#e2e8f0;">${paEsc(item.setor)}</div>
                    <div style="font-size:0.73rem; color:#94a3b8;">${paEsc(paNomeFilial(item.filial_id))}</div>
                </td>
                <td>
                    <div style="font-weight:600;">${nomesHtml}</div>
                    ${depHtml}
                    ${item.cobrancas_count > 0 ? `<div style="font-size:0.7rem; color:#fbbf24; margin-top:2px;">Cobrado ${item.cobrancas_count}x</div>` : ''}
                </td>
                <td>
                    <span class="rr-pill ${prazo.classe}">${prazo.texto}</span>
                    ${histBtn}
                </td>
                <td style="min-width:110px;">
                    <div style="font-size:0.74rem; font-weight:700; margin-bottom:3px;">${prog}%</div>
                    <div class="pa-progress-track"><div class="pa-progress-fill" style="width:${prog}%;"></div></div>
                </td>
                <td>${statusLabel[item.status] || item.status}</td>
                <td style="text-align:right; white-space:nowrap;">
                    <div style="display:inline-flex; gap:5px;">
                        ${!isArch && item.status !== 'DONE' ? `<button class="pa-icon-btn wpp" onclick="window.cobrarResponsavelPA(${item.id})" title="Cobrar no WhatsApp"><i class="fab fa-whatsapp"></i></button>` : ''}
                        <button class="pa-icon-btn" onclick="window.abrirModalPlanoAcao(${item.id})" title="Editar"><i class="fas fa-edit"></i></button>
                        ${isArch
                            ? `<button class="pa-icon-btn ok" onclick="window.alterarStatusPA(${item.id}, 'DONE')" title="Restaurar para Concluído"><i class="fas fa-undo"></i></button>`
                            : (item.status === 'DONE'
                                ? `<button class="pa-icon-btn ok" onclick="window.alterarStatusPA(${item.id}, 'ARCHIVED')" title="Arquivar"><i class="fas fa-archive"></i></button>`
                                : `<button class="pa-icon-btn ok" onclick="window.alterarStatusPA(${item.id}, 'DONE')" title="Concluir"><i class="fas fa-check"></i></button>`)}
                        <button class="pa-icon-btn danger" onclick="window.excluirPlanoAcao(${item.id})" title="Excluir"><i class="fas fa-trash"></i></button>
                    </div>
                </td>
            </tr>
        `;
    }).join('');
};

// ==================== DRAG & DROP ====================
window.paDragStart = function(e) {
    window.paState.dragId = e.currentTarget.getAttribute('data-id');
    e.currentTarget.classList.add('dragging');
};

window.paDragEnd = function(e) {
    e.currentTarget.classList.remove('dragging');
    document.querySelectorAll('.pa-kanban-col').forEach(c => c.classList.remove('drag-over'));
};

window.paDragOver = function(e) {
    e.preventDefault();
    e.currentTarget.classList.add('drag-over');
};

window.paDragLeave = function(e) {
    e.currentTarget.classList.remove('drag-over');
};

window.paDrop = function(e) {
    e.preventDefault();
    const col = e.currentTarget;
    col.classList.remove('drag-over');
    const novoStatus = col.getAttribute('data-status');
    if (window.paState.dragId && novoStatus) {
        window.alterarStatusPA(Number(window.paState.dragId), novoStatus);
    }
};

// ==================== MODAL: MÚLTIPLOS RESPONSÁVEIS, DEPENDÊNCIA EXTERNA E PRAZOS ====================
window.aoMudarTipoDependenciaPA = function(tipo) {
    const box = document.getElementById('paBoxDependenciaExterna');
    const titulo = document.getElementById('paTituloDependenciaExterna');
    const lblEmpresa = document.getElementById('paLabelExternoEmpresa');
    const lblResps = document.getElementById('paLabelResponsaveis');
    const inpEmpresa = document.getElementById('paExternoEmpresa');
    const inpContato = document.getElementById('paExternoContato');

    const isExterna = tipo === 'MATRIZ' || tipo === 'EXTERNA';
    if (box) box.style.display = isExterna ? 'flex' : 'none';

    if (inpEmpresa) inpEmpresa.required = isExterna;
    if (inpContato) inpContato.required = isExterna;

    if (tipo === 'MATRIZ') {
        if (titulo) titulo.textContent = 'Dependência da Matriz — Quem precisa atender a demanda';
        if (lblEmpresa) lblEmpresa.textContent = 'Setor / Área da Matriz *';
        if (inpEmpresa) inpEmpresa.placeholder = 'Ex: Matriz - Compras / Diretoria / TI';
        if (lblResps) lblResps.textContent = 'Responsável(is) na Filial por Acompanhar esta Demanda *';
    } else if (tipo === 'EXTERNA') {
        if (titulo) titulo.textContent = 'Dependência Externa — Empresa / Terceiro';
        if (lblEmpresa) lblEmpresa.textContent = 'Nome da Empresa / Fornecedor / Cliente *';
        if (inpEmpresa) inpEmpresa.placeholder = 'Ex: Fornecedor XYZ / Oficina Terceira / Cliente';
        if (lblResps) lblResps.textContent = 'Responsável(is) na Filial por Acompanhar esta Demanda *';
    } else {
        if (lblResps) lblResps.textContent = 'Responsável(is) da Filial (Colaboradores Ativos) *';
    }
};

window.renderizarChipsResponsaveisModalPA = function() {
    const container = document.getElementById('paListaResponsaveisChips');
    if (!container) return;

    const lista = window.paState.modalResponsaveis || [];
    if (lista.length === 0) {
        container.innerHTML = `<span style="font-size: 0.76rem; color: #64748b;">Nenhum responsável adicionado ainda. Selecione acima e clique em "Adicionar".</span>`;
        return;
    }

    container.innerHTML = lista.map((r, idx) => `
        <span style="display: inline-flex; align-items: center; gap: 6px; background: rgba(56, 189, 248, 0.14); border: 1px solid rgba(56, 189, 248, 0.35); color: #e0f2fe; border-radius: 999px; padding: 4px 10px; font-size: 0.78rem; font-weight: 600;">
            <i class="fas fa-user" style="color: #38bdf8; font-size: 0.7rem;"></i>
            <span>${paEsc(r.nome)}${r.setor ? ` <small style="color:#94a3b8;">(${paEsc(r.setor)})</small>` : ''}</span>
            <button type="button" onclick="window.removerResponsavelListaPA(${idx})" title="Remover" style="background: none; border: none; color: #f87171; cursor: pointer; font-size: 0.9rem; line-height: 1; padding: 0 2px;">&times;</button>
        </span>
    `).join('');
};

window.adicionarResponsavelListaPA = function() {
    const sel = document.getElementById('paResponsavel');
    if (!sel || !sel.value) return;

    const opt = sel.options[sel.selectedIndex];
    const nome = sel.value.trim();
    const setor = opt?.getAttribute('data-setor') || '';
    const telefone = opt?.getAttribute('data-tel') || '';

    const jaExiste = (window.paState.modalResponsaveis || []).some(r => r.nome.toLowerCase() === nome.toLowerCase());
    if (!jaExiste) {
        window.paState.modalResponsaveis.push({ nome, setor, telefone });
        window.renderizarChipsResponsaveisModalPA();

        const elSetor = document.getElementById('paSetor');
        const elTel = document.getElementById('paTelefone');
        if (elSetor && !elSetor.value.trim() && setor) elSetor.value = setor;
        if (elTel && !elTel.value.trim() && telefone) elTel.value = telefone;
    }

    sel.value = '';
};

window.removerResponsavelListaPA = function(index) {
    window.paState.modalResponsaveis.splice(index, 1);
    window.renderizarChipsResponsaveisModalPA();
};

window.popularSelectResponsaveisPA = async function(filialVal) {
    const sel = document.getElementById('paResponsavel');
    if (!sel) return;

    sel.innerHTML = '<option value="">Carregando colaboradores...</option>';
    const colabs = await window.carregarColaboradoresAtivosPA(filialVal || 'TODAS');

    let html = '<option value="">-- Selecione um colaborador para adicionar --</option>';
    colabs.forEach(c => {
        const setorNome = (c.setor_id && window.paState.setoresMap[String(c.setor_id)]) ? window.paState.setoresMap[String(c.setor_id)] : '';
        const extra = c.funcao ? ` (${c.funcao})` : (setorNome ? ` (${setorNome})` : '');
        html += `<option value="${paEsc(c.nome)}" data-setor="${paEsc(setorNome)}" data-tel="${paEsc(c.telefone || '')}">${paEsc(c.nome + extra)}</option>`;
    });

    sel.innerHTML = html;
};

window.aoMudarFilialModalPA = async function(filialVal) {
    await window.popularSelectResponsaveisPA(filialVal);
};

window.verificarMudancaPrazoPA = function() {
    const id = document.getElementById('paId')?.value;
    const novoPrazo = document.getElementById('paPrazo')?.value || '';
    const anterior = window.paState.modalPrazoAnterior || '';
    const box = document.getElementById('paBoxMotivoPrazo');
    const inp = document.getElementById('paMotivoPrazo');

    const alterou = Boolean(id && anterior && novoPrazo && novoPrazo !== anterior);
    if (box) box.style.display = alterou ? 'block' : 'none';
    if (inp) {
        inp.required = alterou;
        if (!alterou) inp.value = '';
    }
};

window.abrirModalPlanoAcao = async function(id = null) {
    const selFilial = document.getElementById('paFilial');
    const isAdminOuSuper = window.rrIsAdminOuSuper();
    const filtroAtual = window.rrObterFiltros();

    if (selFilial) {
        let opts = isAdminOuSuper ? '<option value="">Corporativo (Todas)</option>' : '';
        (window.rrState?.filiais || []).forEach(f => {
            if (isAdminOuSuper || String(f.id) === String(filtroAtual.filialId)) {
                opts += `<option value="${f.id}">${paEsc(f.nome)}</option>`;
            }
        });
        selFilial.innerHTML = opts || `<option value="${filtroAtual.filialId}">Filial Atual</option>`;
        selFilial.disabled = !isAdminOuSuper;
    }

    const item = id ? window.paState.lista.find(x => String(x.id) === String(id)) : null;
    const filialInicial = item
        ? (item.filial_id ?? '')
        : (filtroAtual.filialId !== 'TODAS' ? filtroAtual.filialId : '');

    document.getElementById('paModalTitulo').innerHTML = item
        ? '<i class="fas fa-edit" style="color:#38bdf8;"></i> Editar Plano de Ação'
        : '<i class="fas fa-bullseye" style="color:#34d399;"></i> Novo Plano de Ação';

    document.getElementById('paId').value = item ? item.id : '';
    document.getElementById('paTitulo').value = item ? item.titulo : '';
    document.getElementById('paDescricao').value = item ? (item.descricao || '') : '';
    document.getElementById('paFilial').value = filialInicial;
    document.getElementById('paPrioridade').value = item ? item.prioridade : 'MEDIA';
    document.getElementById('paSetor').value = item ? (item.setor || '') : '';
    document.getElementById('paTelefone').value = item ? (item.telefone_responsavel || '') : '';
    document.getElementById('paPrazo').value = item ? (item.data_prazo || '') : '';
    document.getElementById('paStatus').value = item ? item.status : 'TODO';

    // Dependência Externa / Matriz
    const tipoDep = item?.tipo_dependencia || 'INTERNA';
    document.getElementById('paTipoDependencia').value = tipoDep;
    document.getElementById('paExternoEmpresa').value = item?.externo_empresa || '';
    document.getElementById('paExternoContato').value = item?.externo_contato || '';
    document.getElementById('paExternoTelefone').value = item?.externo_telefone || '';
    window.aoMudarTipoDependenciaPA(tipoDep);

    // Múltiplos Responsáveis
    window.paState.modalResponsaveis = item ? paObterResponsaveis(item).map(r => ({ ...r })) : [];
    window.renderizarChipsResponsaveisModalPA();

    // Controle de alteração de prazo e histórico
    window.paState.modalPrazoAnterior = item ? (item.data_prazo || '') : '';
    const boxMotivo = document.getElementById('paBoxMotivoPrazo');
    const inpMotivo = document.getElementById('paMotivoPrazo');
    if (boxMotivo) boxMotivo.style.display = 'none';
    if (inpMotivo) { inpMotivo.value = ''; inpMotivo.required = false; }

    const hist = item ? paObterHistoricoPrazos(item) : [];
    const boxHist = document.getElementById('paBoxHistoricoPrazosModal');
    const listaHist = document.getElementById('paListaHistoricoPrazosModal');
    if (boxHist && listaHist) {
        if (hist.length > 0) {
            boxHist.style.display = 'block';
            listaHist.innerHTML = hist.slice().reverse().map(h => `
                <div style="background: rgba(30, 41, 59, 0.85); border-left: 3px solid #fbbf24; border-radius: 6px; padding: 7px 10px; font-size: 0.74rem;">
                    <div style="display:flex; justify-content:space-between; color:#e2e8f0; font-weight:700;">
                        <span>${paFormatarDataBR(h.data_anterior)} &rarr; <strong style="color:#fbbf24;">${paFormatarDataBR(h.data_nova)}</strong></span>
                        <span style="color:#94a3b8; font-weight:500;">${paEsc(paFormatarDataHoraBR(h.alterado_em))}</span>
                    </div>
                    <div style="color:#cbd5e1; margin-top:3px;"><strong>Motivo:</strong> ${paEsc(h.motivo || 'Não informado')}</div>
                    <div style="color:#64748b; font-size:0.69rem; margin-top:2px;">Alterado por: ${paEsc(h.alterado_por || 'Sistema')}</div>
                </div>
            `).join('');
        } else {
            boxHist.style.display = 'none';
            listaHist.innerHTML = '';
        }
    }

    const prog = item ? Number(item.progresso || 0) : 0;
    document.getElementById('paProgresso').value = prog;
    document.getElementById('paProgressoVal').textContent = `${prog}%`;

    document.getElementById('modalPlanoAcaoRR').style.display = 'flex';
    await window.popularSelectResponsaveisPA(filialInicial);
};

window.fecharModalPlanoAcao = function() {
    document.getElementById('modalPlanoAcaoRR').style.display = 'none';
};

window.abrirModalHistoricoPrazosPA = function(id) {
    const item = window.paState.lista.find(x => String(x.id) === String(id));
    if (!item) return;

    const hist = paObterHistoricoPrazos(item);
    const prazoOrig = item.prazo_original || (hist[0]?.data_anterior) || item.data_prazo;

    const elTitulo = document.getElementById('paHistModalTitulo');
    const elSub = document.getElementById('paHistModalSub');
    const elCorpo = document.getElementById('paHistModalCorpo');

    if (elTitulo) elTitulo.innerHTML = `<i class="fas fa-history" style="color:#fbbf24;"></i> Histórico de Prazos (${hist.length}x reprogramado)`;
    if (elSub) elSub.textContent = `${item.titulo} • Prazo Original: ${paFormatarDataBR(prazoOrig)} • Prazo Atual: ${paFormatarDataBR(item.data_prazo)}`;

    if (elCorpo) {
        if (hist.length === 0) {
            elCorpo.innerHTML = `<div style="color:#94a3b8; font-size:0.84rem; text-align:center; padding:20px;">Nenhuma alteração de data registrada para este plano de ação.</div>`;
        } else {
            elCorpo.innerHTML = hist.slice().reverse().map((h, i) => `
                <div style="background: rgba(15, 23, 42, 0.75); border: 1px solid rgba(148,163,184,0.16); border-left: 4px solid #fbbf24; border-radius: 9px; padding: 12px 14px;">
                    <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px; margin-bottom:6px;">
                        <span style="font-size:0.85rem; font-weight:700; color:#f8fafc;">
                            #${hist.length - i} &nbsp; ${paFormatarDataBR(h.data_anterior)} <i class="fas fa-arrow-right" style="color:#fbbf24; margin:0 5px;"></i> <span style="color:#fbbf24;">${paFormatarDataBR(h.data_nova)}</span>
                        </span>
                        <span style="font-size:0.74rem; color:#94a3b8;">${paEsc(paFormatarDataHoraBR(h.alterado_em))}</span>
                    </div>
                    <div style="font-size:0.82rem; color:#e2e8f0; margin-bottom:4px;"><strong>Motivo:</strong> ${paEsc(h.motivo || 'Não informado')}</div>
                    <div style="font-size:0.74rem; color:#94a3b8;"><i class="fas fa-user-edit" style="margin-right:4px;"></i>Alterado por: ${paEsc(h.alterado_por || 'Diretoria')}</div>
                </div>
            `).join('');
        }
    }

    document.getElementById('modalHistoricoPrazosPA').style.display = 'flex';
};

window.fecharModalHistoricoPrazosPA = function() {
    document.getElementById('modalHistoricoPrazosPA').style.display = 'none';
};

window.salvarPlanoAcao = async function(e) {
    e.preventDefault();

    // Caso o usuário tenha selecionado alguém no dropdown mas esqueceu de clicar em "+ Adicionar", adiciona automaticamente
    const selResp = document.getElementById('paResponsavel');
    if (selResp && selResp.value) {
        window.adicionarResponsavelListaPA();
    }

    const responsaveis = window.paState.modalResponsaveis || [];
    if (responsaveis.length === 0) {
        if (typeof Swal !== 'undefined') {
            Swal.fire({ icon: 'warning', title: 'Responsável obrigatório', text: 'Adicione pelo menos um colaborador da filial responsável pela ação.', background: '#1e293b', color: '#f8fafc' });
        } else {
            alert('Adicione pelo menos um colaborador da filial responsável pela ação.');
        }
        return;
    }

    const id = document.getElementById('paId').value;
    const itemAtual = id ? window.paState.lista.find(x => String(x.id) === String(id)) : null;
    const filialVal = document.getElementById('paFilial').value;
    const status = document.getElementById('paStatus').value;
    const progresso = status === 'DONE' ? 100 : parseInt(document.getElementById('paProgresso').value || 0, 10);
    const usuario = (window.currentUser && (window.currentUser.nome || window.currentUser.username)) || 'Diretoria';
    const novoPrazo = document.getElementById('paPrazo').value || null;
    const tipoDep = document.getElementById('paTipoDependencia').value || 'INTERNA';

    // Histórico de prazos
    let historicoPrazos = itemAtual ? paObterHistoricoPrazos(itemAtual).slice() : [];
    const prazoAnterior = window.paState.modalPrazoAnterior || '';
    if (id && prazoAnterior && novoPrazo && novoPrazo !== prazoAnterior) {
        const motivoPrazo = (document.getElementById('paMotivoPrazo')?.value || '').trim();
        if (!motivoPrazo) {
            if (typeof Swal !== 'undefined') {
                Swal.fire({ icon: 'warning', title: 'Informe o motivo', text: 'Como a data de prazo foi alterada, informe o motivo da reprogramação.', background: '#1e293b', color: '#f8fafc' });
            }
            return;
        }
        historicoPrazos.push({
            data_anterior: prazoAnterior,
            data_nova: novoPrazo,
            motivo: motivoPrazo,
            alterado_por: usuario,
            alterado_em: new Date().toISOString()
        });
    }

    const nomesConsolidados = responsaveis.map(r => r.nome).join(', ');
    const telPrincipal = responsaveis[0]?.telefone || document.getElementById('paTelefone').value.trim() || null;

    const payload = {
        filial_id: filialVal ? parseInt(filialVal, 10) : null,
        titulo: document.getElementById('paTitulo').value.trim(),
        descricao: document.getElementById('paDescricao').value.trim() || null,
        setor: document.getElementById('paSetor').value.trim() || responsaveis[0]?.setor || 'Geral',
        prioridade: document.getElementById('paPrioridade').value,
        responsavel: nomesConsolidados,
        responsaveis: responsaveis,
        telefone_responsavel: telPrincipal,
        tipo_dependencia: tipoDep,
        externo_empresa: tipoDep !== 'INTERNA' ? (document.getElementById('paExternoEmpresa').value.trim() || null) : null,
        externo_contato: tipoDep !== 'INTERNA' ? (document.getElementById('paExternoContato').value.trim() || null) : null,
        externo_telefone: tipoDep !== 'INTERNA' ? (document.getElementById('paExternoTelefone').value.trim() || null) : null,
        data_prazo: novoPrazo,
        prazo_original: itemAtual ? (itemAtual.prazo_original || itemAtual.data_prazo || novoPrazo) : novoPrazo,
        historico_prazos: historicoPrazos,
        status,
        progresso,
        atualizado_por: usuario,
        updated_at: new Date().toISOString()
    };

    if (status === 'DONE') payload.concluido_em = new Date().toISOString();

    try {
        if (id) {
            const { error } = await window.supabaseClient
                .from('executivo_planos_acao')
                .update(payload)
                .eq('id', id);
            if (error) throw error;
        } else {
            payload.criado_por = usuario;
            const { error } = await window.supabaseClient
                .from('executivo_planos_acao')
                .insert([payload]);
            if (error) throw error;
        }

        window.fecharModalPlanoAcao();
        if (typeof Swal !== 'undefined') {
            Swal.fire({ toast: true, position: 'top-end', icon: 'success', title: 'Plano de ação salvo!', showConfirmButton: false, timer: 2000, background: '#1e293b', color: '#f8fafc' });
        }
        await window.carregarPilarPlanoAcao(window.rrObterFiltros());
    } catch (err) {
        console.error('[Plano de Ação] Erro ao salvar:', err);
        if (typeof Swal !== 'undefined') {
            Swal.fire({ icon: 'error', title: 'Erro ao salvar', text: err.message, background: '#1e293b', color: '#f8fafc' });
        }
    }
};

window.alterarStatusPA = async function(id, novoStatus) {
    const usuario = (window.currentUser && (window.currentUser.nome || window.currentUser.username)) || 'Diretoria';
    const updates = {
        status: novoStatus,
        atualizado_por: usuario,
        updated_at: new Date().toISOString()
    };
    if (novoStatus === 'DONE') {
        updates.progresso = 100;
        updates.concluido_em = new Date().toISOString();
    }

    try {
        const { error } = await window.supabaseClient
            .from('executivo_planos_acao')
            .update(updates)
            .eq('id', id);
        if (error) throw error;

        await window.carregarPilarPlanoAcao(window.rrObterFiltros());
    } catch (err) {
        console.error('[Plano de Ação] Erro ao alterar status:', err);
    }
};

window.excluirPlanoAcao = async function(id) {
    const ok = typeof Swal !== 'undefined'
        ? (await Swal.fire({
            title: 'Excluir Plano de Ação?',
            text: 'Esta ação será removida permanentemente.',
            icon: 'warning',
            showCancelButton: true,
            confirmButtonText: 'Excluir',
            cancelButtonText: 'Cancelar',
            confirmButtonColor: '#ef4444',
            background: '#1e293b',
            color: '#f8fafc'
        })).isConfirmed
        : confirm('Deseja excluir permanentemente este plano de ação?');

    if (!ok) return;

    try {
        const { error } = await window.supabaseClient
            .from('executivo_planos_acao')
            .delete()
            .eq('id', id);
        if (error) throw error;

        await window.carregarPilarPlanoAcao(window.rrObterFiltros());
    } catch (err) {
        console.error('[Plano de Ação] Erro ao excluir:', err);
    }
};

// ==================== COBRANÇA AO RESPONSÁVEL (WHATSAPP + REGISTRO) ====================
window.cobrarResponsavelPA = async function(id) {
    const item = window.paState.lista.find(x => String(x.id) === String(id));
    if (!item) return;

    const resps = paObterResponsaveis(item);
    const destinos = resps.map(r => ({
        label: `${r.nome} (Filial)`,
        nome: r.nome,
        telefone: r.telefone || ''
    }));

    if (item.tipo_dependencia && item.tipo_dependencia !== 'INTERNA' && item.externo_contato) {
        destinos.push({
            label: `${item.externo_contato} (${item.tipo_dependencia === 'MATRIZ' ? 'Matriz' : 'Externo'}${item.externo_empresa ? ' - ' + item.externo_empresa : ''})`,
            nome: item.externo_contato,
            telefone: item.externo_telefone || ''
        });
    }

    let escolhido = destinos[0] || { nome: item.responsavel || 'Responsável', telefone: item.telefone_responsavel || '' };

    if (destinos.length > 1 && typeof Swal !== 'undefined') {
        const inputOptions = {};
        destinos.forEach((d, idx) => { inputOptions[idx] = d.label; });

        const { value: idxSel } = await Swal.fire({
            title: 'Quem você deseja cobrar?',
            input: 'select',
            inputOptions,
            showCancelButton: true,
            confirmButtonText: 'Abrir WhatsApp',
            cancelButtonText: 'Cancelar',
            confirmButtonColor: '#10b981',
            background: '#1e293b',
            color: '#f8fafc'
        });

        if (idxSel === undefined || idxSel === null) return;
        escolhido = destinos[Number(idxSel)] || escolhido;
    }

    const prazo = paInfoPrazo(item.data_prazo, item.status);
    const statusPrazo = prazo.atrasado
        ? `⚠️ *EM ATRASO* (${prazo.texto})`
        : `📅 Prazo: *${prazo.texto}*`;

    const linhaDep = (item.tipo_dependencia && item.tipo_dependencia !== 'INTERNA')
        ? `\n🏛️ *Dependência (${item.tipo_dependencia === 'MATRIZ' ? 'Matriz' : 'Externa'}):* ${[item.externo_empresa, item.externo_contato].filter(Boolean).join(' - ')}`
        : '';

    const msg =
`Olá ${escolhido.nome}, tudo bem?

Estou entrando em contato para acompanhar o status do seguinte *Plano de Ação* definido na Reunião de Resultados (*${paNomeFilial(item.filial_id)}*):

🎯 *Ação:* ${item.titulo}
🏢 *Setor:* ${item.setor}${linhaDep}
📊 *Avanço atual:* ${item.progresso || 0}%
${statusPrazo}

Poderia me passar uma atualização sobre o andamento e previsão de conclusão? Obrigado!`;

    let telBruto = escolhido.telefone || '';
    if (!telBruto) {
        const colabsFilial = await window.carregarColaboradoresAtivosPA(item.filial_id || 'TODAS');
        const colab = colabsFilial.find(c => c.nome === escolhido.nome);
        if (colab && colab.telefone) telBruto = colab.telefone;
    }

    let telLimpo = telBruto.replace(/\D/g, '');
    if (telLimpo && telLimpo.length <= 11 && !telLimpo.startsWith('55')) telLimpo = '55' + telLimpo;

    const urlWpp = telLimpo
        ? `https://wa.me/${telLimpo}?text=${encodeURIComponent(msg)}`
        : `https://wa.me/?text=${encodeURIComponent(msg)}`;

    try {
        await window.supabaseClient
            .from('executivo_planos_acao')
            .update({
                cobrancas_count: (item.cobrancas_count || 0) + 1,
                ultima_cobranca_em: new Date().toISOString()
            })
            .eq('id', id);
        await window.carregarPilarPlanoAcao(window.rrObterFiltros());
    } catch (e) {
        console.warn('[Plano de Ação] Aviso ao registrar cobrança:', e);
    }

    window.open(urlWpp, '_blank');
};

// ==================== IMPRESSÃO / ATA PDF ====================
window.imprimirPlanosAcaoRR = function() {
    const ativos = (window.paState.lista || []).filter(x => x.status !== 'ARCHIVED');
    const dataHoje = new Date().toLocaleDateString('pt-BR');

    const linhas = ativos.map(item => {
        const prazo = paInfoPrazo(item.data_prazo, item.status);
        const stTxt = item.status === 'TODO' ? 'A Iniciar' : (item.status === 'DOING' ? 'Em Andamento' : 'Concluído');
        const resps = paObterResponsaveis(item).map(r => r.nome).join(', ') || item.responsavel || '—';
        const hist = paObterHistoricoPrazos(item);

        const depTxt = (item.tipo_dependencia && item.tipo_dependencia !== 'INTERNA')
            ? `<br><small style="color:#b45309;"><strong>Dep. ${item.tipo_dependencia === 'MATRIZ' ? 'Matriz' : 'Externa'}:</strong> ${paEsc([item.externo_empresa, item.externo_contato].filter(Boolean).join(' - '))}</small>`
            : '';

        const histTxt = hist.length > 0
            ? `<br><small style="color:#b45309;">(${hist.length}x reprogramado • Orig: ${paFormatarDataBR(item.prazo_original || hist[0]?.data_anterior)})</small>`
            : '';

        return `
            <tr>
                <td><strong>${item.prioridade}</strong></td>
                <td><strong>${paEsc(item.titulo)}</strong>${item.descricao ? `<br><small style="color:#475569;">${paEsc(item.descricao)}</small>` : ''}</td>
                <td>${paEsc(paNomeFilial(item.filial_id))} / ${paEsc(item.setor)}</td>
                <td>${paEsc(resps)}${depTxt}</td>
                <td style="text-align:center;">${prazo.texto}${histTxt}</td>
                <td style="text-align:center;">${item.progresso || 0}%</td>
                <td style="text-align:center;"><strong>${stTxt}</strong></td>
            </tr>
        `;
    }).join('');

    const win = window.open('', '_blank');
    win.document.write(`
        <!DOCTYPE html><html lang="pt-br"><head><meta charset="UTF-8"><title>Ata de Planos de Ação - Serranalog</title>
        <style>
            body { font-family: Arial, sans-serif; font-size: 11px; color: #0f172a; margin: 20px; }
            .head { display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #0f172a; padding-bottom: 10px; margin-bottom: 16px; }
            h2 { margin: 0; font-size: 16px; }
            table { width: 100%; border-collapse: collapse; }
            th, td { border: 1px solid #cbd5e1; padding: 8px; text-align: left; }
            th { background: #f1f5f9; text-transform: uppercase; font-size: 10px; }
        </style></head><body>
        <div class="head">
            <div><h2>SERRANALOG FLORESTAL — ATA DE PLANOS DE AÇÃO</h2><span>Reunião de Resultados</span></div>
            <div><strong>Emissão:</strong> ${dataHoje} | <strong>Total:</strong> ${ativos.length} ação(ões)</div>
        </div>
        <table>
            <thead><tr><th>Prioridade</th><th>Ação / Meta</th><th>Filial / Setor</th><th>Responsável(is) / Dependência</th><th>Prazo</th><th>Avanço</th><th>Status</th></tr></thead>
            <tbody>${linhas || '<tr><td colspan="7" style="text-align:center;">Nenhuma ação ativa.</td></tr>'}</tbody>
        </table>
        </body></html>
    `);
    win.document.close();
    setTimeout(() => win.print(), 400);
};