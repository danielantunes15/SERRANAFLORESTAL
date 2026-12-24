// ==================== modules/tecnologia/cadastros_servicos/classificacoes.js ====================

let listaClassificacoesCache = [];
let mapaUsoClassificacoesOS = {};

function escClassif(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function notificarClassif(msg, tipo = 'info') {
    if (typeof window.mostrarToast === 'function') window.mostrarToast(msg, tipo);
    else if (typeof Swal !== 'undefined') {
        Swal.fire({
            toast: true, position: 'top-end',
            icon: tipo === 'error' ? 'error' : (tipo === 'success' ? 'success' : (tipo === 'warning' ? 'warning' : 'info')),
            title: msg, showConfirmButton: false, timer: 3200,
            background: '#1e293b', color: '#f8fafc'
        });
    } else alert(msg);
}

function obterPermissoesClassif() {
    const u = window.currentUser || null;
    const isAdmin = !!(u && (u.role === 'SuperAdmin' || u.role === 'Admin'));
    const check = (acao, fallback) => {
        if (isAdmin) return true;
        if (typeof window.podeExecutar === 'function') {
            return window.podeExecutar('classificacoes', acao) || window.podeExecutar('cadastros_servicos', acao);
        }
        return fallback;
    };
    return {
        criar: check('criar', true),
        editar: check('editar', true),
        excluir: check('excluir', false),
        isAdmin
    };
}

function obterQtdUsoServico(nome) {
    const k = String(nome || '').trim().toUpperCase();
    return Number(mapaUsoClassificacoesOS[k] || 0);
}

window.renderizarCadastroClassificacoes = async function() {
    const tbody = document.getElementById('tabelaClassificacoesOS');
    if (!tbody) return;

    const perms = obterPermissoesClassif();
    const btnNova = document.getElementById('btnNovaClassificacaoOS');
    if (btnNova) btnNova.style.display = perms.criar ? 'inline-flex' : 'none';

    tbody.innerHTML = '<tr><td colspan="6" style="text-align: center; padding: 24px; color: #94a3b8;"><i class="fas fa-spinner fa-spin"></i> Carregando classificações e uso em O.S....</td></tr>';

    try {
        const buscarContagemUso = async () => {
            if (!window.supabaseClient) return { data: null };
            try {
                return await window.supabaseClient.rpc('sgc_contagem_uso_classificacoes_os');
            } catch (e) {
                return { data: null };
            }
        };

        const [dados, usoRes] = await Promise.all([
            db.getClassificacoesOS(true),
            buscarContagemUso()
        ]);

        listaClassificacoesCache = Array.isArray(dados) ? dados : [];
        mapaUsoClassificacoesOS = (usoRes && usoRes.data && usoRes.data.ok && usoRes.data.contagem_por_nome)
            ? usoRes.data.contagem_por_nome
            : {};

        atualizarKPIsClassificacoesOS();
        window.filtrarTabelaClassificacoesOS();
    } catch (error) {
        console.error(error);
        tbody.innerHTML = `<tr><td colspan="6" style="text-align: center; color: #ef4444; padding: 20px;">Erro ao carregar dados: ${escClassif(error.message || error)}</td></tr>`;
    }
};

function atualizarKPIsClassificacoesOS() {
    const total = listaClassificacoesCache.length;
    const ativos = listaClassificacoesCache.filter(c => (c.status || 'Ativo') === 'Ativo').length;
    const inativos = total - ativos;
    const emUso = listaClassificacoesCache.filter(c => obterQtdUsoServico(c.nome) > 0).length;

    const setTxt = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = String(v); };
    setTxt('clsKpiTotal', total);
    setTxt('clsKpiAtivos', ativos);
    setTxt('clsKpiInativos', inativos);
    setTxt('clsKpiEmUso', emUso);
}

window.filtrarTabelaClassificacoesOS = function() {
    const tbody = document.getElementById('tabelaClassificacoesOS');
    const infoEl = document.getElementById('infoClassifFiltradas');
    if (!tbody) return;

    const termo = (document.getElementById('filtroClassifBusca')?.value || '').toLowerCase().trim();
    const cat = document.getElementById('filtroClassifCategoria')?.value || '';
    const st = document.getElementById('filtroClassifStatus')?.value || '';

    const filtradas = listaClassificacoesCache.filter(c => {
        const stItem = c.status || 'Ativo';
        if (st && stItem !== st) return false;
        if (cat && (c.categoria_veiculo || 'TODAS') !== cat) return false;
        if (termo) {
            const hay = `${c.id} ${c.nome || ''} ${c.categoria_veiculo || ''}`.toLowerCase();
            if (!hay.includes(termo)) return false;
        }
        return true;
    });

    if (infoEl) infoEl.textContent = `${filtradas.length} de ${listaClassificacoesCache.length} registro(s)`;

    if (filtradas.length === 0) {
        tbody.innerHTML = '<tr><td colspan="6" style="text-align: center; padding: 26px; color: #94a3b8;">Nenhuma classificação encontrada para os filtros selecionados.</td></tr>';
        return;
    }

    const perms = obterPermissoesClassif();

    tbody.innerHTML = filtradas.map(c => {
        const ativo = (c.status || 'Ativo') === 'Ativo';
        const qtdUso = obterQtdUsoServico(c.nome);
        const badgeStatus = ativo
            ? '<span style="background: rgba(16,185,129,0.16); color: #34d399; border: 1px solid rgba(16,185,129,0.35); padding: 3px 9px; border-radius: 999px; font-size: 0.72rem; font-weight: 700;">Ativo</span>'
            : '<span style="background: rgba(239,68,68,0.16); color: #f87171; border: 1px solid rgba(239,68,68,0.35); padding: 3px 9px; border-radius: 999px; font-size: 0.72rem; font-weight: 700;">Inativo</span>';

        const badgeUso = qtdUso > 0
            ? `<span style="background:rgba(56,189,248,0.14); color:#7dd3fc; border:1px solid rgba(56,189,248,0.35); padding:2px 8px; border-radius:999px; font-size:0.74rem; font-weight:700;">${qtdUso.toLocaleString('pt-BR')} O.S.</span>`
            : '<span style="color:#64748b; font-size:0.76rem;">0 O.S.</span>';

        return `
            <tr>
                <td style="color:#94a3b8; font-family:monospace; font-weight:700;">#${Number(c.id)}</td>
                <td style="font-weight: 700; color: #f8fafc;">${escClassif(c.nome)}</td>
                <td style="text-align:center;">
                    <span style="background: rgba(59, 130, 246, 0.18); color: #93c5fd; border: 1px solid rgba(59,130,246,0.35); padding: 3px 9px; border-radius: 6px; font-size: 0.74rem; font-weight: 700;">
                        ${escClassif(c.categoria_veiculo || 'TODAS')}
                    </span>
                </td>
                <td style="text-align:center;">${badgeUso}</td>
                <td style="text-align:center;">${badgeStatus}</td>
                <td style="text-align:right; white-space:nowrap;">
                    ${perms.editar ? `
                        <button type="button" class="cls-btn-act edit" title="Editar Serviço" onclick="editarClassificacaoOS(${Number(c.id)})">
                            <i class="fas fa-edit"></i>
                        </button>` : ''}
                    ${(perms.excluir || perms.editar) ? `
                        <button type="button" class="cls-btn-act ${ativo ? 'off' : 'on'}" title="${ativo ? 'Inativar Serviço' : 'Reativar Serviço'}" onclick="alternarStatusClassificacaoOS(${Number(c.id)})">
                            <i class="fas ${ativo ? 'fa-pause' : 'fa-play'}"></i>
                        </button>` : ''}
                </td>
            </tr>
        `;
    }).join('');
};

window.abrirModalClassificacaoOS = function() {
    if (!obterPermissoesClassif().criar) {
        notificarClassif('Seu perfil não possui permissão para cadastrar novos tipos de serviço.', 'error');
        return;
    }
    document.getElementById('tituloModalClassificacaoOS').innerText = 'Novo Tipo de Serviço';
    document.getElementById('classificacaoOSId').value = '';
    document.getElementById('classificacaoOSNome').value = '';
    document.getElementById('classificacaoOSCategoria').value = 'TODAS';
    document.getElementById('classificacaoOSStatus').value = 'Ativo';
    const grpSt = document.getElementById('grupoStatusClassifOS');
    if (grpSt) grpSt.style.display = 'none';
    document.getElementById('modalClassificacaoOS').style.display = 'flex';
};

window.fecharModalClassificacaoOS = function() {
    const m = document.getElementById('modalClassificacaoOS');
    if (m) m.style.display = 'none';
};

window.editarClassificacaoOS = function(id) {
    if (!obterPermissoesClassif().editar) {
        notificarClassif('Seu perfil não possui permissão para editar tipos de serviço.', 'error');
        return;
    }
    const obj = listaClassificacoesCache.find(c => Number(c.id) === Number(id));
    if (!obj) return;

    document.getElementById('tituloModalClassificacaoOS').innerText = `Editar Tipo de Serviço #${Number(obj.id)}`;
    document.getElementById('classificacaoOSId').value = obj.id;
    document.getElementById('classificacaoOSNome').value = obj.nome || '';
    document.getElementById('classificacaoOSCategoria').value = obj.categoria_veiculo || 'TODAS';
    document.getElementById('classificacaoOSStatus').value = obj.status || 'Ativo';
    const grpSt = document.getElementById('grupoStatusClassifOS');
    if (grpSt) grpSt.style.display = 'block';
    document.getElementById('modalClassificacaoOS').style.display = 'flex';
};

window.salvarClassificacaoOS = async function() {
    const perms = obterPermissoesClassif();
    const id = document.getElementById('classificacaoOSId').value;
    if (!id && !perms.criar) { notificarClassif('Sem permissão para criar.', 'error'); return; }
    if (id && !perms.editar) { notificarClassif('Sem permissão para editar.', 'error'); return; }

    const nome = (document.getElementById('classificacaoOSNome').value || '').trim();
    const categoria = document.getElementById('classificacaoOSCategoria').value || 'TODAS';
    const statusSel = id ? (document.getElementById('classificacaoOSStatus')?.value || 'Ativo') : 'Ativo';

    if (!nome) {
        notificarClassif('Preencha o nome do serviço.', 'warning');
        return;
    }

    // Validação contra duplicidade na mesma categoria
    const duplicado = listaClassificacoesCache.find(c =>
        String(c.id) !== String(id) &&
        String(c.nome || '').trim().toUpperCase() === nome.toUpperCase() &&
        String(c.categoria_veiculo || 'TODAS').toUpperCase() === categoria.toUpperCase()
    );
    if (duplicado) {
        notificarClassif(`Já existe o serviço "${duplicado.nome}" cadastrado para a categoria ${categoria} (#${duplicado.id}).`, 'warning');
        return;
    }

    const btn = document.getElementById('btnSalvarClassifOS');
    if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Salvando...'; }

    try {
        if (id) {
            const anterior = listaClassificacoesCache.find(c => Number(c.id) === Number(id)) || null;
            const novoPayload = { nome, categoria_veiculo: categoria, status: statusSel };
            await db.updateClassificacaoOS(id, novoPayload);

            if (typeof window.registrarLogAuditoria === 'function') {
                await window.registrarLogAuditoria(
                    'Tecnologia', 'Edição de Tipo de Serviço (O.S.)',
                    `Serviço #${id} atualizado: "${nome}" (${categoria}) — Status: ${statusSel}.`,
                    'Alerta', anterior, novoPayload, 'classificacoes_os', id
                );
            }
            notificarClassif('Tipo de serviço atualizado com sucesso!', 'success');
        } else {
            const novoPayload = { nome, categoria_veiculo: categoria, status: 'Ativo' };
            await db.addClassificacaoOS(novoPayload);

            if (typeof window.registrarLogAuditoria === 'function') {
                await window.registrarLogAuditoria(
                    'Tecnologia', 'Criação de Tipo de Serviço (O.S.)',
                    `Novo serviço cadastrado: "${nome}" (${categoria}).`,
                    'Info', null, novoPayload, 'classificacoes_os', null
                );
            }
            notificarClassif('Tipo de serviço cadastrado com sucesso!', 'success');
        }

        window.fecharModalClassificacaoOS();
        await window.renderizarCadastroClassificacoes();
    } catch (e) {
        console.error(e);
        notificarClassif('Erro ao salvar: ' + (e.message || e), 'error');
    } finally {
        if (btn) { btn.disabled = false; btn.innerHTML = '<i class="fas fa-save"></i> Salvar Registro'; }
    }
};

window.alternarStatusClassificacaoOS = async function(id) {
    const perms = obterPermissoesClassif();
    if (!perms.editar && !perms.excluir) {
        notificarClassif('Sem permissão para alterar status de tipos de serviço.', 'error');
        return;
    }
    const obj = listaClassificacoesCache.find(c => Number(c.id) === Number(id));
    if (!obj) return;

    const ativoAtual = (obj.status || 'Ativo') === 'Ativo';
    const novoStatus = ativoAtual ? 'Inativo' : 'Ativo';
    const qtdUso = obterQtdUsoServico(obj.nome);

    const avisoUso = (ativoAtual && qtdUso > 0)
        ? ` Este serviço já foi utilizado em ${qtdUso} O.S. (o histórico será preservado, apenas deixará de aparecer em novas O.S.).`
        : '';

    const ok = typeof window.confirmarAcaoSGC === 'function'
        ? await window.confirmarAcaoSGC({
            titulo: `${ativoAtual ? 'Inativar' : 'Reativar'} tipo de serviço?`,
            texto: `Deseja ${ativoAtual ? 'inativar' : 'reativar'} "${obj.nome}"?${avisoUso}`,
            textoConfirmar: ativoAtual ? 'Sim, inativar' : 'Sim, reativar',
            icone: ativoAtual ? 'warning' : 'question',
            corConfirmar: ativoAtual ? '#d97706' : '#10b981'
        })
        : confirm(`Deseja ${ativoAtual ? 'inativar' : 'reativar'} "${obj.nome}"?`);

    if (!ok) return;

    try {
        if (novoStatus === 'Inativo' && typeof db.deleteClassificacaoOS === 'function') {
            await db.deleteClassificacaoOS(id);
        } else {
            await db.updateClassificacaoOS(id, { status: novoStatus });
        }

        if (typeof window.registrarLogAuditoria === 'function') {
            await window.registrarLogAuditoria(
                'Tecnologia', `${novoStatus === 'Inativo' ? 'Inativação' : 'Reativação'} de Tipo de Serviço`,
                `Serviço "${obj.nome}" (#${id}) alterado para ${novoStatus}.`,
                'Alerta', { status: obj.status || 'Ativo' }, { status: novoStatus }, 'classificacoes_os', id
            );
        }

        notificarClassif(`Serviço "${obj.nome}" marcado como ${novoStatus}.`, 'success');
        await window.renderizarCadastroClassificacoes();
    } catch (e) {
        console.error(e);
        notificarClassif('Erro ao alterar status: ' + (e.message || e), 'error');
    }
};

// Compatibilidade retroativa caso alguma tela ainda chame excluirClassificacaoOS
window.excluirClassificacaoOS = window.alternarStatusClassificacaoOS;