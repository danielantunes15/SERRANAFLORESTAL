// ==================== modules/rh/admissao/admissao_vagas.js ====================
// Gestão de Vagas em Aberto integrada a Cargos e Salários (rh_cargos), Gestão de Custos (centro_custo) e Admissão (rh_admissoes)

window.__rhVagasState = {
    vagas: [],
    cargosSalario: [],
    centrosCusto: [],
    responsaveis: [],
    abaPrincipal: 'candidatos' // 'candidatos' | 'vagas'
};

function vagaFormatMoeda(val) {
    return (parseFloat(val) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function vagaCalcRemuneracaoCargo(cargo) {
    if (!cargo) return 0;
    const base = parseFloat(cargo.salario_base) || 0;
    const adic = parseFloat(cargo.adicional_funcao) || 0;
    const peric = cargo.adicional_periculosidade ? base * 0.30 : 0;
    const insal = (parseInt(cargo.percentual_insalubridade, 10) || 0) > 0
        ? base * ((parseInt(cargo.percentual_insalubridade, 10) || 0) / 100)
        : 0;
    return base + adic + peric + insal;
}

window.alternarAbaPrincipalAdmissao = async function(aba) {
    window.__rhVagasState.abaPrincipal = aba;
    document.getElementById('admSwitchCandidatos')?.classList.toggle('active', aba === 'candidatos');
    document.getElementById('admSwitchVagas')?.classList.toggle('active', aba === 'vagas');

    const paneCand = document.getElementById('admPaneCandidatos');
    const paneVagas = document.getElementById('admPaneVagas');
    if (paneCand) paneCand.style.display = aba === 'candidatos' ? 'block' : 'none';
    if (paneVagas) paneVagas.style.display = aba === 'vagas' ? 'block' : 'none';

    if (aba === 'vagas') {
        await window.carregarVagasRH();
    }
};

window.carregarBasesVagasRH = async function() {
    const client = window.supabaseClient;
    if (!client) return;
    const filialId = (window.currentUser && window.currentUser.filial_id && window.currentUser.filial_id !== 'CENTRAL')
        ? parseInt(window.currentUser.filial_id, 10)
        : null;

    let qCargos = client.from('rh_cargos').select('*').eq('status', 'Ativo').order('nome');
    let qCC = client.from('centro_custo').select('id, codigo, nome, filial_id').eq('status', 'Ativo').order('codigo');
    let qResp = client.from('responsaveis_setor').select('id, nome_responsavel, cargo, setor_id, filial_id').eq('status', 'Ativo').order('nome_responsavel');

    if (filialId !== null) {
        qCargos = qCargos.or(`filial_id.eq.${filialId},filial_id.is.null`);
        qCC = qCC.eq('filial_id', filialId);
        qResp = qResp.eq('filial_id', filialId);
    }

    const [resC, resCC, resR] = await Promise.all([qCargos, qCC, qResp]);
    window.__rhVagasState.cargosSalario = resC.data || [];
    window.__rhVagasState.centrosCusto = resCC.data || [];
    window.__rhVagasState.responsaveis = resR.data || [];
};

window.carregarVagasRH = async function() {
    const client = window.supabaseClient;
    const tbody = document.getElementById('tbListaVagasRH');
    if (!client) return;

    if (tbody) {
        tbody.innerHTML = '<tr><td colspan="7" style="text-align:center; padding:24px; color:#94a3b8;"><i class="fas fa-spinner fa-spin"></i> Carregando vagas...</td></tr>';
    }

    try {
        await window.carregarBasesVagasRH();

        const filialId = (window.currentUser && window.currentUser.filial_id && window.currentUser.filial_id !== 'CENTRAL')
            ? parseInt(window.currentUser.filial_id, 10)
            : null;

        let q = client.from('rh_vagas').select('*').order('created_at', { ascending: false });
        if (filialId !== null) q = q.eq('filial_id', filialId);

        const { data, error } = await q;
        if (error) throw error;

        window.__rhVagasState.vagas = data || [];
        window.atualizarKPIsVagasRH();
        window.renderizarTabelaVagasRH();
        window.popularSelectVagasNoPreCadastro();
    } catch (e) {
        console.error('[RH Vagas] Erro ao carregar:', e);
        if (tbody) {
            tbody.innerHTML = '<tr><td colspan="7" style="text-align:center; padding:24px; color:#f87171;">Erro ao carregar vagas. Verifique se a tabela <b>rh_vagas</b> foi criada no Supabase.</td></tr>';
        }
    }
};

window.atualizarKPIsVagasRH = function() {
    const vagas = window.__rhVagasState.vagas || [];
    const abertas = vagas.filter(v => ['ABERTA', 'EM_SELECAO'].includes(v.status));
    const posicoesDisponiveis = abertas.reduce((acc, v) => acc + Math.max(0, (v.qtd_vagas || 1) - (v.qtd_preenchidas || 0)), 0);
    const impactoMensal = abertas.reduce((acc, v) => {
        const rest = Math.max(0, (v.qtd_vagas || 1) - (v.qtd_preenchidas || 0));
        return acc + ((parseFloat(v.remuneracao_total_unitaria) || 0) * rest);
    }, 0);
    const urgentes = abertas.filter(v => v.prioridade === 'URGENTE').length;

    const setTxt = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
    setTxt('vagaKpiAbertas', abertas.length);
    setTxt('vagaKpiPosicoes', posicoesDisponiveis);
    setTxt('vagaKpiImpacto', vagaFormatMoeda(impactoMensal));
    setTxt('vagaKpiUrgentes', urgentes);
    setTxt('badgeQtdVagasAbertas', abertas.length);
};

window.renderizarTabelaVagasRH = function() {
    const tbody = document.getElementById('tbListaVagasRH');
    if (!tbody) return;

    const busca = (document.getElementById('vagaFiltroBusca')?.value || '').trim().toLowerCase();
    const statusFiltro = document.getElementById('vagaFiltroStatus')?.value || '';

    const filtradas = (window.__rhVagasState.vagas || []).filter(v => {
        if (statusFiltro && v.status !== statusFiltro) return false;
        if (busca) {
            const txt = `${v.titulo || ''} ${v.cargo_nome || ''} ${v.gestor_nome || ''}`.toLowerCase();
            if (!txt.includes(busca)) return false;
        }
        return true;
    });

    if (filtradas.length === 0) {
        tbody.innerHTML = '<tr><td colspan="7" style="text-align:center; padding:26px; color:#94a3b8;">Nenhuma vaga encontrada. Clique em "+ Nova Vaga" para abrir uma requisição.</td></tr>';
        return;
    }

    const setores = window.__rhAdmissaoState?.setores || [];
    const ccs = window.__rhVagasState.centrosCusto || [];

    const badgeStatus = {
        ABERTA: '<span class="adm-badge adm-badge-blue">Aberta</span>',
        EM_SELECAO: '<span class="adm-badge adm-badge-amber">Em Seleção</span>',
        PAUSADA: '<span class="adm-badge adm-badge-slate">Pausada</span>',
        PREENCHIDA: '<span class="adm-badge adm-badge-green">Preenchida</span>',
        CANCELADA: '<span class="adm-badge adm-badge-red">Cancelada</span>'
    };

    const badgePrio = {
        URGENTE: '<span class="adm-badge adm-badge-red">Urgente</span>',
        ALTA: '<span class="adm-badge adm-badge-amber">Alta</span>',
        NORMAL: '<span class="adm-badge adm-badge-slate">Normal</span>'
    };

    tbody.innerHTML = filtradas.map(v => {
        const setorObj = setores.find(s => String(s.id) === String(v.setor_id));
        const ccObj = ccs.find(c => String(c.id) === String(v.centro_custo_id));
        const ccTxt = ccObj ? `[${ccObj.codigo}] ${ccObj.nome}` : 'Não vinculado';
        const preench = v.qtd_preenchidas || 0;
        const total = v.qtd_vagas || 1;
        const pct = Math.min(100, Math.round((preench / total) * 100));
        const podeLancarCand = ['ABERTA', 'EM_SELECAO'].includes(v.status) && preench < total;

        return `
            <tr>
                <td style="text-align:left;">
                    <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                        <strong style="color:#fff;">${v.titulo}</strong>
                        ${badgePrio[v.prioridade] || ''}
                    </div>
                    <div style="font-size:0.74rem; color:#94a3b8; margin-top:2px;">
                        ${v.cargo_nome} • ${v.motivo_abertura || 'Aumento de Quadro'}
                    </div>
                </td>
                <td style="text-align:left;">
                    <div style="color:#60a5fa; font-weight:600; font-size:0.78rem;">${ccTxt}</div>
                    <div style="color:#94a3b8; font-size:0.74rem;">${setorObj ? setorObj.nome : 'Sem setor'} • Gestor: ${v.gestor_nome || '-'}</div>
                </td>
                <td style="text-align:right;">
                    <div style="color:#34d399; font-weight:700;">${vagaFormatMoeda(v.remuneracao_total_unitaria)}</div>
                    <div style="font-size:0.72rem; color:#94a3b8;">Total: ${vagaFormatMoeda(v.custo_mensal_estimado)}/mês</div>
                </td>
                <td>
                    <div style="font-size:0.78rem; font-weight:700; color:#e2e8f0;">${preench} / ${total}</div>
                    <div class="adm-progress-mini"><div class="adm-progress-mini-fill" style="width:${pct}%;"></div></div>
                </td>
                <td>${v.data_limite ? v.data_limite.split('-').reverse().join('/') : '-'}</td>
                <td>${badgeStatus[v.status] || v.status}</td>
                <td style="text-align:right; white-space:nowrap;">
                    <div style="display:inline-flex; gap:5px;">
                        ${podeLancarCand ? `<button class="btn-primary-green" style="padding:5px 9px; font-size:0.74rem;" onclick="window.criarCandidatoDaVagaRH(${v.id})" title="Abrir pré-cadastro vinculado a esta vaga"><i class="fas fa-user-plus"></i> Candidato</button>` : ''}
                        <button class="btn-secondary-dark" style="padding:5px 9px; font-size:0.74rem;" onclick="window.abrirModalVagaRH(${v.id})" title="Editar Vaga"><i class="fas fa-edit"></i></button>
                        <button class="btn-danger-outline" style="padding:5px 9px; font-size:0.74rem;" onclick="window.excluirVagaRH(${v.id})" title="Excluir Vaga"><i class="fas fa-trash"></i></button>
                    </div>
                </td>
            </tr>
        `;
    }).join('');
};

// ==================== MODAL NOVA / EDITAR VAGA ====================
window.abrirModalVagaRH = async function(id = null) {
    await window.carregarBasesVagasRH();

    const selCargo = document.getElementById('vagaCargoId');
    const selCC = document.getElementById('vagaCentroCustoId');
    const selSetor = document.getElementById('vagaSetorId');
    const selResp = document.getElementById('vagaResponsavelId');

    if (selCargo) {
        selCargo.innerHTML = '<option value="">-- Selecione o Cargo (Cargos e Salários) --</option>' +
            window.__rhVagasState.cargosSalario.map(c => `<option value="${c.id}">${c.nome} (${vagaFormatMoeda(c.salario_base)})</option>`).join('');
    }
    if (selCC) {
        selCC.innerHTML = '<option value="">-- Selecione o Centro de Custo --</option>' +
            window.__rhVagasState.centrosCusto.map(cc => `<option value="${cc.id}">[${cc.codigo}] ${cc.nome}</option>`).join('');
    }
    if (selSetor) {
        selSetor.innerHTML = '<option value="">-- Selecione o Setor --</option>' +
            (window.__rhAdmissaoState?.setores || []).map(s => `<option value="${s.id}">${s.nome}</option>`).join('');
    }
    if (selResp) {
        selResp.innerHTML = '<option value="">-- Selecione o Gestor Responsável --</option>' +
            window.__rhVagasState.responsaveis.map(r => `<option value="${r.id}" data-nome="${r.nome_responsavel}">${r.nome_responsavel} (${r.cargo})</option>`).join('');
    }

    const v = id ? window.__rhVagasState.vagas.find(x => String(x.id) === String(id)) : null;

    document.getElementById('vagaModalTitulo').innerHTML = v
        ? '<i class="fas fa-edit" style="color:#60a5fa;"></i> Editar Vaga'
        : '<i class="fas fa-briefcase" style="color:#34d399;"></i> Abrir Nova Vaga';

    document.getElementById('vagaId').value = v ? v.id : '';
    document.getElementById('vagaTitulo').value = v ? v.titulo : '';
    document.getElementById('vagaCargoId').value = v ? (v.rh_cargo_id || '') : '';
    document.getElementById('vagaCentroCustoId').value = v ? (v.centro_custo_id || '') : '';
    document.getElementById('vagaSetorId').value = v ? (v.setor_id || '') : '';
    document.getElementById('vagaResponsavelId').value = v ? (v.responsavel_setor_id || '') : '';
    document.getElementById('vagaTipoContrato').value = v ? (v.tipo_contrato || 'Temporário') : 'Temporário';
    document.getElementById('vagaMotivo').value = v ? (v.motivo_abertura || 'Aumento de Quadro') : 'Aumento de Quadro';
    document.getElementById('vagaQtd').value = v ? (v.qtd_vagas || 1) : 1;
    document.getElementById('vagaPrioridade').value = v ? (v.prioridade || 'NORMAL') : 'NORMAL';
    document.getElementById('vagaStatus').value = v ? (v.status || 'ABERTA') : 'ABERTA';
    document.getElementById('vagaDataLimite').value = v ? (v.data_limite || '') : '';
    document.getElementById('vagaRequisitos').value = v ? (v.requisitos || '') : '';
    document.getElementById('vagaObs').value = v ? (v.observacoes || '') : '';

    window.atualizarPreviewCustoVagaRH();
    document.getElementById('modalVagaRH').style.display = 'flex';
};

window.fecharModalVagaRH = function() {
    document.getElementById('modalVagaRH').style.display = 'none';
};

window.aoSelecionarCargoNaVagaRH = function(cargoId) {
    const cargo = window.__rhVagasState.cargosSalario.find(c => String(c.id) === String(cargoId));
    if (!cargo) {
        window.atualizarPreviewCustoVagaRH();
        return;
    }

    const elTitulo = document.getElementById('vagaTitulo');
    if (elTitulo && !elTitulo.value.trim()) elTitulo.value = cargo.nome;

    if (cargo.setor_id) {
        const elSetor = document.getElementById('vagaSetorId');
        if (elSetor) elSetor.value = cargo.setor_id;
    }

    const reqPartes = [];
    if (cargo.escolaridade_minima) reqPartes.push(`Escolaridade: ${cargo.escolaridade_minima}`);
    if (cargo.cnh_exigida && cargo.cnh_exigida !== 'Não exigida') reqPartes.push(`CNH: ${cargo.cnh_exigida}`);
    if (cargo.requisitos) reqPartes.push(cargo.requisitos);

    const elReq = document.getElementById('vagaRequisitos');
    if (elReq && reqPartes.length > 0 && !elReq.value.trim()) {
        elReq.value = reqPartes.join(' | ');
    }

    window.atualizarPreviewCustoVagaRH();
};

window.atualizarPreviewCustoVagaRH = function() {
    const cargoId = document.getElementById('vagaCargoId')?.value;
    const qtd = Math.max(1, parseInt(document.getElementById('vagaQtd')?.value || 1, 10));
    const cargo = window.__rhVagasState.cargosSalario.find(c => String(c.id) === String(cargoId));

    const base = cargo ? (parseFloat(cargo.salario_base) || 0) : 0;
    const unitTotal = cargo ? vagaCalcRemuneracaoCargo(cargo) : 0;
    const custoTotal = unitTotal * qtd;

    const setTxt = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
    setTxt('vagaPrevSalarioBase', vagaFormatMoeda(base));
    setTxt('vagaPrevRemunUnit', vagaFormatMoeda(unitTotal));
    setTxt('vagaPrevCustoMensal', vagaFormatMoeda(custoTotal));
};

window.salvarVagaRH = async function(e) {
    e.preventDefault();
    const client = window.supabaseClient;
    if (!client) return;

    const id = document.getElementById('vagaId').value;
    const cargoId = document.getElementById('vagaCargoId').value;
    const cargo = window.__rhVagasState.cargosSalario.find(c => String(c.id) === String(cargoId));
    if (!cargo) {
        if (typeof Swal !== 'undefined') Swal.fire('Atenção', 'Selecione um cargo cadastrado em Cargos e Salários.', 'warning');
        return;
    }

    const qtd = Math.max(1, parseInt(document.getElementById('vagaQtd').value || 1, 10));
    const unitTotal = vagaCalcRemuneracaoCargo(cargo);
    const selResp = document.getElementById('vagaResponsavelId');
    const respOpt = selResp?.options[selResp.selectedIndex];
    const gestorNome = respOpt ? (respOpt.getAttribute('data-nome') || '') : '';

    const filialId = (window.currentUser && window.currentUser.filial_id && window.currentUser.filial_id !== 'CENTRAL')
        ? parseInt(window.currentUser.filial_id, 10)
        : null;

    const payload = {
        filial_id: filialId,
        titulo: document.getElementById('vagaTitulo').value.trim(),
        rh_cargo_id: parseInt(cargoId, 10),
        cargo_nome: cargo.nome,
        setor_id: document.getElementById('vagaSetorId').value ? parseInt(document.getElementById('vagaSetorId').value, 10) : null,
        centro_custo_id: document.getElementById('vagaCentroCustoId').value ? parseInt(document.getElementById('vagaCentroCustoId').value, 10) : null,
        responsavel_setor_id: selResp?.value ? parseInt(selResp.value, 10) : null,
        gestor_nome: gestorNome || null,
        tipo_contrato: document.getElementById('vagaTipoContrato').value,
        motivo_abertura: document.getElementById('vagaMotivo').value,
        qtd_vagas: qtd,
        salario_base: parseFloat(cargo.salario_base) || 0,
        remuneracao_total_unitaria: unitTotal,
        custo_mensal_estimado: unitTotal * qtd,
        prioridade: document.getElementById('vagaPrioridade').value,
        status: document.getElementById('vagaStatus').value,
        data_limite: document.getElementById('vagaDataLimite').value || null,
        requisitos: document.getElementById('vagaRequisitos').value.trim() || null,
        observacoes: document.getElementById('vagaObs').value.trim() || null,
        updated_at: new Date().toISOString()
    };

    try {
        if (id) {
            const { error } = await client.from('rh_vagas').update(payload).eq('id', id);
            if (error) throw error;
        } else {
            payload.criado_por = (window.currentUser && (window.currentUser.nome || window.currentUser.username)) || 'RH';
            const { error } = await client.from('rh_vagas').insert([payload]);
            if (error) throw error;
        }

        window.fecharModalVagaRH();
        await window.carregarVagasRH();
        if (typeof Swal !== 'undefined') {
            Swal.fire({ toast: true, position: 'top-end', icon: 'success', title: 'Vaga salva com sucesso!', showConfirmButton: false, timer: 2000, background: '#1e293b', color: '#f8fafc' });
        }
    } catch (err) {
        console.error('[RH Vagas] Erro ao salvar:', err);
        if (typeof Swal !== 'undefined') Swal.fire('Erro', err.message, 'error');
    }
};

window.excluirVagaRH = async function(id) {
    const ok = typeof Swal !== 'undefined'
        ? (await Swal.fire({ title: 'Excluir vaga?', icon: 'warning', showCancelButton: true, confirmButtonText: 'Excluir', confirmButtonColor: '#ef4444', background: '#0f172a', color: '#f8fafc' })).isConfirmed
        : confirm('Deseja excluir esta vaga?');
    if (!ok) return;

    await window.supabaseClient.from('rh_vagas').delete().eq('id', id);
    await window.carregarVagasRH();
};

// ==================== INTEGRAÇÃO COM PRÉ-CADASTRO ====================
window.popularSelectVagasNoPreCadastro = function() {
    const sel = document.getElementById('admVagaId');
    if (!sel) return;
    const abertas = (window.__rhVagasState.vagas || []).filter(v => ['ABERTA', 'EM_SELECAO'].includes(v.status));
    sel.innerHTML = '<option value="">-- Sem vínculo de vaga (avulso) --</option>' +
        abertas.map(v => `<option value="${v.id}">${v.titulo} (${v.qtd_preenchidas || 0}/${v.qtd_vagas || 1})</option>`).join('');
};

window.aoSelecionarVagaNoPreCadastro = function(vagaId) {
    const vaga = (window.__rhVagasState.vagas || []).find(v => String(v.id) === String(vagaId));
    if (!vaga) return;

    if (vaga.setor_id) {
        document.getElementById('admSetorId').value = vaga.setor_id;
        if (typeof window.admFiltrarCargosPorSetor === 'function') window.admFiltrarCargosPorSetor(vaga.setor_id);
    }
    const selFunc = document.getElementById('admFuncao');
    if (selFunc) {
        if (!Array.from(selFunc.options).some(o => o.value === vaga.cargo_nome)) {
            selFunc.innerHTML += `<option value="${vaga.cargo_nome}">${vaga.cargo_nome}</option>`;
        }
        selFunc.value = vaga.cargo_nome;
        if (typeof window.admAtualizarRegraMotorista === 'function') window.admAtualizarRegraMotorista(vaga.cargo_nome);
    }
    if (vaga.tipo_contrato) document.getElementById('admTipoContrato').value = vaga.tipo_contrato;
    if (vaga.salario_base) {
        const elSal = document.getElementById('admSalario');
        elSal.value = (parseFloat(vaga.salario_base) * 100).toFixed(0);
        if (typeof window.admMascaraMoeda === 'function') window.admMascaraMoeda(elSal);
    }
};

window.criarCandidatoDaVagaRH = function(vagaId) {
    window.abrirFichaAdmissaoRH(null);
    window.popularSelectVagasNoPreCadastro();
    const sel = document.getElementById('admVagaId');
    if (sel) {
        sel.value = vagaId;
        window.aoSelecionarVagaNoPreCadastro(vagaId);
    }
};

// Chamado automaticamente ao efetivar um candidato em admissao.js
window.contabilizarEfetivacaoNaVagaRH = async function(vagaId) {
    if (!vagaId || !window.supabaseClient) return;
    const { data: vaga } = await window.supabaseClient.from('rh_vagas').select('id, qtd_vagas, qtd_preenchidas, status').eq('id', vagaId).single();
    if (!vaga) return;

    const novasPreenchidas = (vaga.qtd_preenchidas || 0) + 1;
    const novoStatus = novasPreenchidas >= (vaga.qtd_vagas || 1) ? 'PREENCHIDA' : 'EM_SELECAO';

    await window.supabaseClient.from('rh_vagas').update({
        qtd_preenchidas: novasPreenchidas,
        status: novoStatus,
        updated_at: new Date().toISOString()
    }).eq('id', vagaId);
};