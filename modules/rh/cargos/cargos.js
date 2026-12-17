// ==================== modules/rh/cargos/cargos.js ====================

window.__rhCargosState = {
    cargos: [],
    setores: [],
    setoresMap: {},
    contagemPorFuncao: {}
};

function getSupabaseClientRHCargos() {
    if (window.supabaseClient) return window.supabaseClient;
    if (typeof supabaseClient !== 'undefined' && supabaseClient) return supabaseClient;
    if (typeof db !== 'undefined' && db.supabase) return db.supabase;
    return null;
}

function getFilialAtualRHCargos() {
    if (window.currentUser && window.currentUser.filial_id && window.currentUser.filial_id !== 'CENTRAL') {
        return parseInt(window.currentUser.filial_id, 10);
    }
    return null;
}

function getUsuarioLogadoNomeRHCargos() {
    if (window.currentUser) {
        const n = window.currentUser.nome_completo || window.currentUser.nome || window.currentUser.username || window.currentUser.email;
        if (n && String(n).trim() !== '') return String(n).trim();
    }
    try {
        const sessaoStr = localStorage.getItem('ccol_user_session');
        if (sessaoStr) {
            const u = JSON.parse(sessaoStr);
            const n = u.nome_completo || u.nome || u.username || u.email;
            if (n && String(n).trim() !== '') return String(n).trim();
        }
    } catch (e) {}
    return 'Sistema';
}

function formatarMoedaBRLCargoRH(valor) {
    const num = parseFloat(valor) || 0;
    return num.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function normalizarNomeFuncaoCargoRH(str) {
    return String(str || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .trim()
        .toUpperCase();
}

function calcularRemuneracaoTotalCargoRH(salarioBase, periculosidade, insalubridadePerc, adicionalFuncao) {
    const base = parseFloat(salarioBase) || 0;
    const adic = parseFloat(adicionalFuncao) || 0;
    const percPeric = periculosidade ? (base * 0.30) : 0;
    const percInsal = (parseInt(insalubridadePerc, 10) || 0) > 0 ? (base * ((parseInt(insalubridadePerc, 10) || 0) / 100)) : 0;
    return base + adic + percPeric + percInsal;
}

// ==================== INICIALIZAÇÃO ====================
window.initRHCargos = async function() {
    await window.carregarCargosRH();
};

window.carregarCargosRH = async function() {
    const client = getSupabaseClientRHCargos();
    const tbody = document.getElementById('rhCargosTbody');
    if (!client) {
        if (tbody) tbody.innerHTML = '<tr><td colspan="10" class="p-6 text-center text-red-400">Cliente Supabase não inicializado.</td></tr>';
        return;
    }

    if (tbody) {
        tbody.innerHTML = '<tr><td colspan="10" class="p-8 text-center text-slate-400"><i class="fas fa-spinner fa-spin mr-2"></i>Carregando cargos e salários...</td></tr>';
    }

    try {
        const filialId = getFilialAtualRHCargos();

        // 1. Carrega Setores
        let qSetores = client.from('setores').select('id, nome, filial_id').eq('status', 'Ativo').order('nome', { ascending: true });
        if (filialId !== null) qSetores = qSetores.eq('filial_id', filialId);
        const { data: setoresData } = await qSetores;

        const setores = setoresData || [];
        const setoresMap = {};
        setores.forEach(s => { setoresMap[String(s.id)] = s.nome; });
        window.__rhCargosState.setores = setores;
        window.__rhCargosState.setoresMap = setoresMap;
        preencherSelectsSetorCargoRH(setores);

        // 2. Carrega contagem de colaboradores ativos por função
        let qColabs = client.from('colaboradores').select('id, funcao, status, ativo, data_desligamento');
        if (filialId !== null) qColabs = qColabs.eq('filial_id', filialId);
        const { data: colabsData } = await qColabs;

        const contagem = {};
        (colabsData || []).forEach(c => {
            if (c.ativo === false || c.data_desligamento) return;
            const st = normalizarNomeFuncaoCargoRH(c.status || 'ATIVO');
            if (st.includes('INATIVO') || st.includes('DESLIGADO') || st.includes('DEMITIDO')) return;
            const key = normalizarNomeFuncaoCargoRH(c.funcao);
            if (!key) return;
            contagem[key] = (contagem[key] || 0) + 1;
        });
        window.__rhCargosState.contagemPorFuncao = contagem;

        // 3. Carrega Cargos
        let qCargos = client.from('rh_cargos').select('*').order('nome', { ascending: true });
        if (filialId !== null) qCargos = qCargos.or(`filial_id.eq.${filialId},filial_id.is.null`);
        const { data: cargosData, error } = await qCargos;
        if (error) throw error;

        window.__rhCargosState.cargos = cargosData || [];
        atualizarKPIsCargosRH();
        window.renderizarTabelaCargosRH();
    } catch (err) {
        console.error('[RH Cargos] Erro ao carregar:', err);
        if (tbody) {
            tbody.innerHTML = `<tr><td colspan="10" class="p-6 text-center text-red-400">Erro ao carregar cargos: ${err.message}</td></tr>`;
        }
    }
};

function preencherSelectsSetorCargoRH(setores) {
    const selFiltro = document.getElementById('rhCargosFiltroSetor');
    const selModal = document.getElementById('rhCargoSetor');

    if (selFiltro) {
        const atual = selFiltro.value;
        selFiltro.innerHTML = '<option value="">Todos os Setores</option>' +
            setores.map(s => `<option value="${s.id}">${s.nome}</option>`).join('');
        selFiltro.value = atual;
    }

    if (selModal) {
        const atual = selModal.value;
        selModal.innerHTML = '<option value="">Sem setor fixo</option>' +
            setores.map(s => `<option value="${s.id}">${s.nome}</option>`).join('');
        selModal.value = atual;
    }
}

// ==================== KPIS E RENDERIZAÇÃO ====================
function atualizarKPIsCargosRH() {
    const { cargos, contagemPorFuncao } = window.__rhCargosState;
    const ativos = cargos.filter(c => c.status === 'Ativo');

    let somaBase = 0;
    let totalColabsVinculados = 0;
    let folhaEstimada = 0;

    ativos.forEach(c => {
        const base = parseFloat(c.salario_base) || 0;
        const total = calcularRemuneracaoTotalCargoRH(c.salario_base, c.adicional_periculosidade, c.percentual_insalubridade, c.adicional_funcao);
        const qtd = contagemPorFuncao[normalizarNomeFuncaoCargoRH(c.nome)] || 0;

        somaBase += base;
        totalColabsVinculados += qtd;
        folhaEstimada += (total * qtd);
    });

    const media = ativos.length > 0 ? (somaBase / ativos.length) : 0;

    const setTxt = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
    setTxt('rhCargosKpiTotal', ativos.length);
    setTxt('rhCargosKpiMedia', formatarMoedaBRLCargoRH(media));
    setTxt('rhCargosKpiColabs', totalColabsVinculados);
    setTxt('rhCargosKpiFolha', formatarMoedaBRLCargoRH(folhaEstimada));
}

function getCargosFiltradosRH() {
    const busca = (document.getElementById('rhCargosBusca')?.value || '').trim().toLowerCase();
    const nivel = document.getElementById('rhCargosFiltroNivel')?.value || '';
    const setor = document.getElementById('rhCargosFiltroSetor')?.value || '';
    const status = document.getElementById('rhCargosFiltroStatus')?.value || '';

    return (window.__rhCargosState.cargos || []).filter(c => {
        if (busca) {
            const matchNome = String(c.nome || '').toLowerCase().includes(busca);
            const matchCbo = String(c.cbo || '').toLowerCase().includes(busca);
            if (!matchNome && !matchCbo) return false;
        }
        if (nivel && c.nivel_hierarquico !== nivel) return false;
        if (setor && String(c.setor_id || '') !== String(setor)) return false;
        if (status && c.status !== status) return false;
        return true;
    });
}

window.renderizarTabelaCargosRH = function() {
    const tbody = document.getElementById('rhCargosTbody');
    if (!tbody) return;

    const filtrados = getCargosFiltradosRH();
    const { setoresMap, contagemPorFuncao } = window.__rhCargosState;

    if (filtrados.length === 0) {
        tbody.innerHTML = '<tr><td colspan="10" class="p-8 text-center text-slate-400">Nenhum cargo encontrado. Clique em "Novo Cargo / Função" para cadastrar.</td></tr>';
        return;
    }

    tbody.innerHTML = filtrados.map(c => {
        const setorNome = c.setor_id ? (setoresMap[String(c.setor_id)] || '-') : 'Geral';
        const remunTotal = calcularRemuneracaoTotalCargoRH(c.salario_base, c.adicional_periculosidade, c.percentual_insalubridade, c.adicional_funcao);
        const qtdColabs = contagemPorFuncao[normalizarNomeFuncaoCargoRH(c.nome)] || 0;

        const badgesAdic = [];
        if (c.adicional_periculosidade) badgesAdic.push('<span class="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30 text-[10px] font-bold">Peric. 30%</span>');
        if (parseInt(c.percentual_insalubridade, 10) > 0) badgesAdic.push(`<span class="px-1.5 py-0.5 rounded bg-orange-500/20 text-orange-300 border border-orange-500/30 text-[10px] font-bold">Insal. ${c.percentual_insalubridade}%</span>`);
        if (parseFloat(c.adicional_funcao) > 0) badgesAdic.push(`<span class="px-1.5 py-0.5 rounded bg-blue-500/20 text-blue-300 border border-blue-500/30 text-[10px] font-bold">+${formatarMoedaBRLCargoRH(c.adicional_funcao)}</span>`);

        const badgeStatus = c.status === 'Ativo'
            ? '<span class="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 font-bold text-[10px]">Ativo</span>'
            : '<span class="px-2 py-0.5 rounded bg-slate-700 text-slate-400 border border-slate-600 font-bold text-[10px]">Inativo</span>';

        return `<tr class="hover:bg-slate-800/40 transition">
            <td class="px-4 py-3">
                <div class="font-bold text-white">${c.nome}</div>
                <div class="text-[10px] text-slate-400">${c.cnh_exigida && c.cnh_exigida !== 'Não exigida' ? 'CNH: ' + c.cnh_exigida : ''}${c.escolaridade_minima ? (c.cnh_exigida && c.cnh_exigida !== 'Não exigida' ? ' • ' : '') + c.escolaridade_minima : ''}</div>
            </td>
            <td class="px-4 py-3 text-slate-300 font-mono">${c.cbo || '-'}</td>
            <td class="px-4 py-3">
                <div class="text-slate-200 font-semibold">${setorNome}</div>
                <div class="text-[10px] text-slate-400">${c.nivel_hierarquico || '-'}</div>
            </td>
            <td class="px-4 py-3 text-center text-sky-300 font-bold">${c.carga_horaria_semanal || 42}h/sem</td>
            <td class="px-4 py-3 text-right text-slate-200 font-semibold">${formatarMoedaBRLCargoRH(c.salario_base)}</td>
            <td class="px-4 py-3 text-center">
                <div class="flex flex-wrap items-center justify-center gap-1">
                    ${badgesAdic.length > 0 ? badgesAdic.join('') : '<span class="text-slate-500">-</span>'}
                </div>
            </td>
            <td class="px-4 py-3 text-right text-emerald-300 font-extrabold">${formatarMoedaBRLCargoRH(remunTotal)}</td>
            <td class="px-4 py-3 text-center">
                <span class="px-2 py-0.5 rounded-full bg-slate-800 border border-slate-700 text-white font-bold">${qtdColabs}</span>
            </td>
            <td class="px-4 py-3 text-center">${badgeStatus}</td>
            <td class="px-4 py-3 text-right space-x-1 whitespace-nowrap">
                <button onclick="abrirModalCargoRH(${c.id})" class="px-2.5 py-1 bg-blue-600/20 hover:bg-blue-600/40 text-blue-300 rounded text-xs font-semibold" title="Editar">
                    <i class="fas fa-edit"></i>
                </button>
                <button onclick="excluirCargoRH(${c.id})" class="px-2.5 py-1 bg-red-600/20 hover:bg-red-600/40 text-red-300 rounded text-xs font-semibold" title="Excluir">
                    <i class="fas fa-trash"></i>
                </button>
            </td>
        </tr>`;
    }).join('');
};

// ==================== MODAL CRUD ====================
window.atualizarPreviewRemuneracaoCargoRH = function() {
    const base = document.getElementById('rhCargoSalarioBase')?.value || 0;
    const adic = document.getElementById('rhCargoAdicionalFuncao')?.value || 0;
    const insal = document.getElementById('rhCargoInsalubridade')?.value || 0;
    const peric = document.getElementById('rhCargoPericulosidade')?.checked || false;

    const total = calcularRemuneracaoTotalCargoRH(base, peric, insal, adic);
    const el = document.getElementById('rhCargoPreviewTotal');
    if (el) el.textContent = formatarMoedaBRLCargoRH(total);
};

window.abrirModalCargoRH = function(id = null) {
    const form = document.getElementById('formCargoRH');
    if (form) form.reset();

    document.getElementById('rhCargoId').value = '';
    document.getElementById('rhCargoCargaHoraria').value = '42';
    document.getElementById('rhCargoStatus').value = 'Ativo';
    document.getElementById('rhCargoInsalubridade').value = '0';
    document.getElementById('rhCargoPericulosidade').checked = false;

    const titulo = document.getElementById('rhCargoModalTitulo');

    if (id) {
        const cargo = (window.__rhCargosState.cargos || []).find(c => String(c.id) === String(id));
        if (cargo) {
            if (titulo) titulo.innerHTML = `<i class="fas fa-edit text-blue-400"></i> Editar Cargo: ${cargo.nome}`;
            document.getElementById('rhCargoId').value = cargo.id;
            document.getElementById('rhCargoNome').value = cargo.nome || '';
            document.getElementById('rhCargoCbo').value = cargo.cbo || '';
            document.getElementById('rhCargoNivel').value = cargo.nivel_hierarquico || 'Operacional';
            document.getElementById('rhCargoSetor').value = cargo.setor_id || '';
            document.getElementById('rhCargoStatus').value = cargo.status || 'Ativo';
            document.getElementById('rhCargoSalarioBase').value = cargo.salario_base ?? '';
            document.getElementById('rhCargoAdicionalFuncao').value = cargo.adicional_funcao ?? '';
            document.getElementById('rhCargoInsalubridade').value = String(cargo.percentual_insalubridade || 0);
            document.getElementById('rhCargoPericulosidade').checked = Boolean(cargo.adicional_periculosidade);
            document.getElementById('rhCargoCargaHoraria').value = cargo.carga_horaria_semanal || 42;
            document.getElementById('rhCargoEscolaridade').value = cargo.escolaridade_minima || '';
            document.getElementById('rhCargoCnh').value = cargo.cnh_exigida || 'Não exigida';
            document.getElementById('rhCargoDescricao').value = cargo.descricao_atividades || '';
            document.getElementById('rhCargoRequisitos').value = cargo.requisitos || '';
        }
    } else {
        if (titulo) titulo.innerHTML = '<i class="fas fa-briefcase text-emerald-400"></i> Novo Cargo / Função';
    }

    window.atualizarPreviewRemuneracaoCargoRH();

    const modal = document.getElementById('modalCargoRH');
    modal.classList.remove('hidden');
    modal.classList.add('flex');
};

window.fecharModalCargoRH = function() {
    const modal = document.getElementById('modalCargoRH');
    modal.classList.add('hidden');
    modal.classList.remove('flex');
};

window.salvarCargoRH = async function(event) {
    event.preventDefault();
    const client = getSupabaseClientRHCargos();
    if (!client) return;

    const id = document.getElementById('rhCargoId').value;
    const nome = (document.getElementById('rhCargoNome').value || '').trim();
    const salarioBase = parseFloat(document.getElementById('rhCargoSalarioBase').value) || 0;

    if (!nome) {
        if (typeof Swal !== 'undefined') Swal.fire('Atenção', 'Informe o nome do cargo/função.', 'warning');
        return;
    }

    const setorVal = document.getElementById('rhCargoSetor').value;
    const usuario = getUsuarioLogadoNomeRHCargos();
    const agora = new Date().toISOString();

    const payload = {
        filial_id: getFilialAtualRHCargos(),
        nome: nome,
        cbo: (document.getElementById('rhCargoCbo').value || '').trim() || null,
        setor_id: setorVal ? parseInt(setorVal, 10) : null,
        nivel_hierarquico: document.getElementById('rhCargoNivel').value || 'Operacional',
        salario_base: salarioBase,
        adicional_periculosidade: document.getElementById('rhCargoPericulosidade').checked,
        percentual_insalubridade: parseInt(document.getElementById('rhCargoInsalubridade').value, 10) || 0,
        adicional_funcao: parseFloat(document.getElementById('rhCargoAdicionalFuncao').value) || 0,
        carga_horaria_semanal: parseInt(document.getElementById('rhCargoCargaHoraria').value, 10) || 42,
        escolaridade_minima: document.getElementById('rhCargoEscolaridade').value || null,
        cnh_exigida: document.getElementById('rhCargoCnh').value || 'Não exigida',
        descricao_atividades: (document.getElementById('rhCargoDescricao').value || '').trim() || null,
        requisitos: (document.getElementById('rhCargoRequisitos').value || '').trim() || null,
        status: document.getElementById('rhCargoStatus').value || 'Ativo',
        updated_by: usuario,
        updated_at: agora
    };

    try {
        if (id) {
            const { error } = await client.from('rh_cargos').update(payload).eq('id', id);
            if (error) throw error;
        } else {
            payload.created_by = usuario;
            const { error } = await client.from('rh_cargos').insert([payload]);
            if (error) throw error;
        }

        window.fecharModalCargoRH();
        await window.carregarCargosRH();

        if (typeof Swal !== 'undefined') {
            Swal.fire('Sucesso!', `Cargo "${nome}" salvo com sucesso.`, 'success');
        }
    } catch (err) {
        console.error('[RH Cargos] Erro ao salvar:', err);
        if (typeof Swal !== 'undefined') Swal.fire('Erro', 'Falha ao salvar cargo: ' + err.message, 'error');
    }
};

window.excluirCargoRH = async function(id) {
    const client = getSupabaseClientRHCargos();
    if (!client) return;

    const cargo = (window.__rhCargosState.cargos || []).find(c => String(c.id) === String(id));
    const confirmar = typeof Swal !== 'undefined'
        ? (await Swal.fire({
            title: 'Excluir cargo?',
            text: `Deseja excluir o cargo "${cargo ? cargo.nome : id}"?`,
            icon: 'warning',
            showCancelButton: true,
            confirmButtonText: 'Sim, excluir',
            cancelButtonText: 'Cancelar'
        })).isConfirmed
        : confirm('Deseja realmente excluir este cargo?');

    if (!confirmar) return;

    try {
        const { error } = await client.from('rh_cargos').delete().eq('id', id);
        if (error) throw error;
        await window.carregarCargosRH();
        if (typeof Swal !== 'undefined') Swal.fire('Excluído!', 'Cargo removido com sucesso.', 'success');
    } catch (err) {
        if (typeof Swal !== 'undefined') Swal.fire('Erro', 'Falha ao excluir: ' + err.message, 'error');
    }
};

// ==================== EXPORTAÇÃO EXCEL ====================
window.exportarCargosRHExcel = function() {
    const filtrados = getCargosFiltradosRH();
    if (filtrados.length === 0) {
        alert('Nenhum cargo para exportar.');
        return;
    }

    const { setoresMap, contagemPorFuncao } = window.__rhCargosState;

    let html = `
    <html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
    <head>
        <meta charset="UTF-8">
        <style>
            table { border-collapse: collapse; font-family: Calibri, Arial, sans-serif; font-size: 10pt; }
            th, td { border: 1px solid #cbd5e1; padding: 6px 8px; vertical-align: middle; }
            .title { background-color: #0f172a; color: #ffffff; font-size: 13pt; font-weight: bold; text-align: center; }
            .header { background-color: #065f46; color: #ffffff; font-weight: bold; text-align: center; }
            .num { text-align: right; }
            .center { text-align: center; }
        </style>
    </head>
    <body>
        <table>
            <tr><td colspan="12" class="title">SERRANALOG FLORESTAL — ESTRUTURA DE CARGOS E SALÁRIOS (RH)</td></tr>
            <tr>
                <th class="header">Cargo / Função</th>
                <th class="header">CBO</th>
                <th class="header">Nível</th>
                <th class="header">Setor</th>
                <th class="header">Carga Horária</th>
                <th class="header">Salário Base</th>
                <th class="header">Periculosidade</th>
                <th class="header">Insalubridade</th>
                <th class="header">Gratificação</th>
                <th class="header">Remuneração Total</th>
                <th class="header">Efetivo Ativo</th>
                <th class="header">Status</th>
            </tr>
    `;

    filtrados.forEach(c => {
        const setorNome = c.setor_id ? (setoresMap[String(c.setor_id)] || '-') : 'Geral';
        const remunTotal = calcularRemuneracaoTotalCargoRH(c.salario_base, c.adicional_periculosidade, c.percentual_insalubridade, c.adicional_funcao);
        const qtd = contagemPorFuncao[normalizarNomeFuncaoCargoRH(c.nome)] || 0;

        html += `<tr>
            <td><strong>${c.nome || ''}</strong></td>
            <td class="center">${c.cbo || '-'}</td>
            <td>${c.nivel_hierarquico || '-'}</td>
            <td>${setorNome}</td>
            <td class="center">${c.carga_horaria_semanal || 42}h/sem</td>
            <td class="num">${formatarMoedaBRLCargoRH(c.salario_base)}</td>
            <td class="center">${c.adicional_periculosidade ? '30%' : 'Não'}</td>
            <td class="center">${c.percentual_insalubridade || 0}%</td>
            <td class="num">${formatarMoedaBRLCargoRH(c.adicional_funcao)}</td>
            <td class="num"><strong>${formatarMoedaBRLCargoRH(remunTotal)}</strong></td>
            <td class="center">${qtd}</td>
            <td class="center">${c.status}</td>
        </tr>`;
    });

    html += '</table></body></html>';

    const blob = new Blob(['\uFEFF' + html], { type: 'application/vnd.ms-excel;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Cargos_e_Salarios_RH.xls`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
};