// ==================== modules/rh/advertencias/advertencias.js ====================

window.__rhAdvState = {
    advertencias: [],
    matriz: [],
    colaboradores: []
};

function getSupabaseClientRHAdv() {
    if (window.supabaseClient) return window.supabaseClient;
    if (typeof supabaseClient !== 'undefined' && supabaseClient) return supabaseClient;
    if (typeof db !== 'undefined' && db.supabase) return db.supabase;
    return null;
}

function getFilialAtualRHAdv() {
    if (window.currentUser && window.currentUser.filial_id && window.currentUser.filial_id !== 'CENTRAL') {
        return parseInt(window.currentUser.filial_id, 10);
    }
    return null;
}

function getUsuarioLogadoNomeRHAdv() {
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

function getDataHojeISORHAdv() {
    const h = new Date();
    return `${h.getFullYear()}-${String(h.getMonth() + 1).padStart(2, '0')}-${String(h.getDate()).padStart(2, '0')}`;
}

function formatarDataBRRHAdv(iso) {
    if (!iso) return '-';
    const [y, m, d] = String(iso).slice(0, 10).split('-');
    return y ? `${d}/${m}/${y}` : iso;
}

function escapeHtmlRHAdv(str) {
    return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

// ==================== INICIALIZAÇÃO E ABAS ====================
window.initRHAdvertencias = async function() {
    await window.carregarAdvertenciasRH();
};

window.mudarAbaAdvertenciasRH = function(aba) {
    const divReg = document.getElementById('abaAdvRegistrosRH');
    const divMat = document.getElementById('abaAdvMatrizRH');
    const btnReg = document.getElementById('tabBtnAdvRegistrosRH');
    const btnMat = document.getElementById('tabBtnAdvMatrizRH');

    if (aba === 'registros') {
        divReg?.classList.remove('hidden');
        divMat?.classList.add('hidden');
        if (btnReg) btnReg.className = 'px-4 py-2 rounded-lg text-sm font-bold bg-amber-600 text-white transition flex items-center gap-2';
        if (btnMat) btnMat.className = 'px-4 py-2 rounded-lg text-sm font-bold bg-slate-900 text-slate-400 hover:text-white border border-slate-800 transition flex items-center gap-2';
    } else {
        divReg?.classList.add('hidden');
        divMat?.classList.remove('hidden');
        if (btnMat) btnMat.className = 'px-4 py-2 rounded-lg text-sm font-bold bg-emerald-600 text-white transition flex items-center gap-2';
        if (btnReg) btnReg.className = 'px-4 py-2 rounded-lg text-sm font-bold bg-slate-900 text-slate-400 hover:text-white border border-slate-800 transition flex items-center gap-2';
        window.renderizarTabelaMatrizRH();
    }
};

// ==================== CARREGAMENTO PRINCIPAL ====================
window.carregarAdvertenciasRH = async function() {
    const client = getSupabaseClientRHAdv();
    const tbody = document.getElementById('rhAdvTbody');
    if (!client) {
        if (tbody) tbody.innerHTML = '<tr><td colspan="8" class="p-6 text-center text-red-400">Cliente Supabase não inicializado.</td></tr>';
        return;
    }

    if (tbody) {
        tbody.innerHTML = '<tr><td colspan="8" class="p-8 text-center text-slate-400"><i class="fas fa-spinner fa-spin mr-2"></i>Carregando medidas disciplinares e matriz...</td></tr>';
    }

    try {
        const filialId = getFilialAtualRHAdv();

        // 1. Colaboradores ativos
        let colabs = [];
        if (typeof db !== 'undefined' && typeof db.getColaboradores === 'function') {
            colabs = await db.getColaboradores();
        } else {
            let qCol = client.from('colaboradores').select('id, nome, cod_funcionario, funcao, status, ativo, data_desligamento, filial_id').order('nome', { ascending: true });
            if (filialId !== null) qCol = qCol.eq('filial_id', filialId);
            const { data } = await qCol;
            colabs = data || [];
        }
        window.__rhAdvState.colaboradores = (colabs || [])
            .filter(c => c.ativo !== false && !c.data_desligamento && !String(c.status || 'ATIVO').toUpperCase().includes('INATIVO') && !String(c.status || 'ATIVO').toUpperCase().includes('DESLIGADO'))
            .sort((a, b) => (a.nome || '').localeCompare(b.nome || ''));
        preencherSelectColaboradoresAdvRH();

        // 2. Matriz de Consequências
        const { data: matrizData, error: errMat } = await client
            .from('rh_matriz_consequencias')
            .select('*')
            .eq('ativo', true)
            .order('codigo', { ascending: true });
        if (errMat) throw errMat;
        window.__rhAdvState.matriz = matrizData || [];
        preencherSelectDesviosModalRH('');

        // 3. Registros de Advertências / Abordagens
        let qAdv = client.from('rh_advertencias').select('*').order('data_ocorrencia', { ascending: false }).order('id', { ascending: false });
        if (filialId !== null) qAdv = qAdv.eq('filial_id', filialId);
        const { data: advData, error: errAdv } = await qAdv;
        if (errAdv) throw errAdv;

        window.__rhAdvState.advertencias = advData || [];
        atualizarKPIsAdvertenciasRH();
        window.renderizarTabelaAdvertenciasRH();
        window.renderizarTabelaMatrizRH();
    } catch (err) {
        console.error('[RH Advertências] Erro ao carregar:', err);
        if (tbody) {
            tbody.innerHTML = `<tr><td colspan="8" class="p-6 text-center text-red-400">Erro ao carregar dados: ${err.message}</td></tr>`;
        }
    }
};

function preencherSelectColaboradoresAdvRH() {
    const sel = document.getElementById('rhAdvColaborador');
    if (!sel) return;
    const atual = sel.value;
    sel.innerHTML = '<option value="">Selecione o colaborador...</option>' +
        window.__rhAdvState.colaboradores.map(c => {
            const mat = c.cod_funcionario ? `[${String(c.cod_funcionario).padStart(4, '0')}] ` : '';
            return `<option value="${c.id}">${mat}${escapeHtmlRHAdv(c.nome)} (${escapeHtmlRHAdv(c.funcao || '-')})</option>`;
        }).join('');
    sel.value = atual;
}

function preencherSelectDesviosModalRH(filtroTexto = '', valorManter = '') {
    const sel = document.getElementById('rhAdvMatrizId');
    if (!sel) return;
    const termo = String(filtroTexto || '').trim().toLowerCase();
    const lista = window.__rhAdvState.matriz.filter(m => {
        if (!termo) return true;
        return String(m.codigo || '').toLowerCase().includes(termo) ||
               String(m.descricao || '').toLowerCase().includes(termo) ||
               String(m.natureza || '').toLowerCase().includes(termo);
    });

    sel.innerHTML = '<option value="">Selecione o desvio (DVS) da Matriz...</option>' +
        lista.map(m => {
            const nat = m.subnivel ? `${m.natureza} ${m.subnivel}` : m.natureza;
            const descCurta = m.descricao.length > 95 ? m.descricao.slice(0, 92) + '...' : m.descricao;
            return `<option value="${m.id}">[${m.codigo}] (${nat}) — ${escapeHtmlRHAdv(descCurta)}</option>`;
        }).join('');

    if (valorManter) sel.value = String(valorManter);
}

window.filtrarOpcoesDesvioModalRH = function() {
    const termo = document.getElementById('rhAdvFiltroDesvioSelect')?.value || '';
    const atual = document.getElementById('rhAdvMatrizId')?.value || '';
    preencherSelectDesviosModalRH(termo, atual);
};

// ==================== KPIS E RENDERIZAÇÃO DA TABELA DE MEDIDAS ====================
function getBadgeNaturezaRHAdv(natureza, subnivel) {
    const nat = String(natureza || '');
    if (nat === 'Leve') return '<span class="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 font-bold text-[10px]">Leve</span>';
    if (nat === 'Média') return '<span class="px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30 font-bold text-[10px]">Média</span>';
    if (nat === 'Grave') return '<span class="px-2 py-0.5 rounded bg-orange-500/20 text-orange-300 border border-orange-500/30 font-bold text-[10px]">Grave</span>';
    if (nat.startsWith('Gravíssima')) {
        const sub = subnivel ? ` (${subnivel})` : '';
        return `<span class="px-2 py-0.5 rounded bg-red-600/25 text-red-300 border border-red-500/40 font-bold text-[10px]">Gravíssima${sub}</span>`;
    }
    return `<span class="px-2 py-0.5 rounded bg-slate-700 text-slate-300 text-[10px]">${nat || '-'}</span>`;
}

function getBadgeNivelAplicacaoRHAdv(nivel) {
    const n = String(nivel || '');
    if (n.includes('Orientação')) return `<span class="px-2 py-0.5 rounded bg-sky-500/20 text-sky-300 border border-sky-500/30 font-bold text-[11px]">${n}</span>`;
    if (n.includes('Advertência')) return `<span class="px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30 font-bold text-[11px]">${n}</span>`;
    if (n.includes('Suspensão')) return `<span class="px-2 py-0.5 rounded bg-orange-500/20 text-orange-300 border border-orange-500/30 font-bold text-[11px]">${n}</span>`;
    if (n.includes('Rescisão')) return `<span class="px-2 py-0.5 rounded bg-red-600/30 text-red-200 border border-red-500/50 font-extrabold text-[11px]">${n}</span>`;
    return `<span class="text-slate-200 font-semibold">${n}</span>`;
}

function atualizarKPIsAdvertenciasRH() {
    const lista = window.__rhAdvState.advertencias || [];
    let orientacao = 0, advertencia = 0, suspensao = 0, rescisao = 0, pendentes = 0;

    lista.forEach(a => {
        const n = String(a.nivel_aplicacao || '');
        if (n.includes('Orientação')) orientacao++;
        else if (n.includes('Advertência')) advertencia++;
        else if (n.includes('Suspensão')) suspensao++;
        else if (n.includes('Rescisão')) rescisao++;
        if (a.status_assinatura === 'Pendente Assinatura') pendentes++;
    });

    const setTxt = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
    setTxt('rhAdvKpiTotal', lista.length);
    setTxt('rhAdvKpiOrientacao', orientacao);
    setTxt('rhAdvKpiAdvertencia', advertencia);
    setTxt('rhAdvKpiSuspensao', suspensao);
    setTxt('rhAdvKpiRescisao', rescisao);
    setTxt('rhAdvKpiPendentes', pendentes);
}

function getAdvertenciasFiltradasRH() {
    const busca = (document.getElementById('rhAdvBusca')?.value || '').trim().toLowerCase();
    const nat = document.getElementById('rhAdvFiltroNatureza')?.value || '';
    const nivel = document.getElementById('rhAdvFiltroNivel')?.value || '';
    const ass = document.getElementById('rhAdvFiltroAssinatura')?.value || '';
    const mes = document.getElementById('rhAdvFiltroMes')?.value || '';

    return (window.__rhAdvState.advertencias || []).filter(a => {
        if (busca) {
            const hay = `${a.colaborador_nome || ''} ${a.colaborador_matricula || ''} ${a.codigo_desvio || ''} ${a.descricao_desvio || ''} ${a.placa_equipamento || ''}`.toLowerCase();
            if (!hay.includes(busca)) return false;
        }
        if (nat && a.natureza_desvio !== nat) return false;
        if (nivel && a.nivel_aplicacao !== nivel) return false;
        if (ass && a.status_assinatura !== ass) return false;
        if (mes && !String(a.data_ocorrencia || '').startsWith(mes)) return false;
        return true;
    });
}

window.renderizarTabelaAdvertenciasRH = function() {
    const tbody = document.getElementById('rhAdvTbody');
    if (!tbody) return;

    const filtradas = getAdvertenciasFiltradasRH();
    if (filtradas.length === 0) {
        tbody.innerHTML = '<tr><td colspan="8" class="p-8 text-center text-slate-400">Nenhum registro encontrado. Clique em "Nova Abordagem / Medida" para lançar.</td></tr>';
        return;
    }

    tbody.innerHTML = filtradas.map(a => {
        const badgeAss = a.status_assinatura === 'Assinado'
            ? '<span class="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 font-bold text-[10px]">Assinado</span>'
            : (a.status_assinatura === 'Recusou Assinar'
                ? '<span class="px-2 py-0.5 rounded bg-red-500/20 text-red-300 border border-red-500/30 font-bold text-[10px]">Recusou (Test.)</span>'
                : '<span class="px-2 py-0.5 rounded bg-fuchsia-500/20 text-fuchsia-300 border border-fuchsia-500/30 font-bold text-[10px]">Pendente</span>');

        const infoSusp = (a.nivel_aplicacao && a.nivel_aplicacao.includes('Suspensão') && a.dias_suspensao > 0)
            ? `<div class="text-[10px] text-orange-300 mt-0.5">${a.dias_suspensao} dia(s) • Retorno: ${formatarDataBRRHAdv(a.data_retorno_suspensao)}</div>`
            : '';

        return `<tr class="hover:bg-slate-800/40 transition">
            <td class="px-4 py-3 whitespace-nowrap">
                <div class="text-white font-bold">${formatarDataBRRHAdv(a.data_ocorrencia)}</div>
                <div class="text-[10px] text-slate-400">Aplic: ${formatarDataBRRHAdv(a.data_aplicacao)}</div>
            </td>
            <td class="px-4 py-3">
                <div class="text-white font-bold">${escapeHtmlRHAdv(a.colaborador_nome)}</div>
                <div class="text-[10px] text-slate-400">${a.colaborador_matricula ? 'Mat: ' + a.colaborador_matricula + ' • ' : ''}${escapeHtmlRHAdv(a.colaborador_funcao || '-')}</div>
            </td>
            <td class="px-4 py-3 max-w-[290px]">
                <div class="text-amber-300 font-mono font-bold">${escapeHtmlRHAdv(a.codigo_desvio || '-')}</div>
                <div class="text-slate-300 truncate" title="${escapeHtmlRHAdv(a.descricao_desvio || '')}">${escapeHtmlRHAdv(a.descricao_desvio || '-')}</div>
                ${a.placa_equipamento ? `<div class="text-[10px] text-slate-400">Equip/Placa: ${escapeHtmlRHAdv(a.placa_equipamento)}</div>` : ''}
            </td>
            <td class="px-4 py-3 text-center">${getBadgeNaturezaRHAdv(a.natureza_desvio, a.subnivel_desvio)}</td>
            <td class="px-4 py-3 text-center">
                <span class="px-2 py-0.5 rounded-full bg-slate-800 border border-slate-700 text-white font-extrabold">${a.ocorrencia_numero || 1}ª</span>
            </td>
            <td class="px-4 py-3">
                ${getBadgeNivelAplicacaoRHAdv(a.nivel_aplicacao)}
                ${infoSusp}
            </td>
            <td class="px-4 py-3 text-center">${badgeAss}</td>
            <td class="px-4 py-3 text-right space-x-1 whitespace-nowrap">
                <button onclick="imprimirTermoAdvertenciaRH(${a.id})" class="px-2.5 py-1 bg-emerald-600/20 hover:bg-emerald-600/40 text-emerald-300 rounded text-xs font-semibold" title="Imprimir Termo para Assinatura">
                    <i class="fas fa-print"></i>
                </button>
                <button onclick="abrirModalAdvertenciaRH(${a.id})" class="px-2.5 py-1 bg-blue-600/20 hover:bg-blue-600/40 text-blue-300 rounded text-xs font-semibold" title="Editar">
                    <i class="fas fa-edit"></i>
                </button>
                <button onclick="excluirAdvertenciaRH(${a.id})" class="px-2.5 py-1 bg-red-600/20 hover:bg-red-600/40 text-red-300 rounded text-xs font-semibold" title="Excluir">
                    <i class="fas fa-trash"></i>
                </button>
            </td>
        </tr>`;
    }).join('');
};

// ==================== MOTOR INTELIGENTE DE REINCIDÊNCIA (MATRIZ) ====================
function determinarNivelPelaMatrizRH(itemMatriz, numeroOcorrencia) {
    if (!itemMatriz) return 'Orientação Educativa Notificada';
    const n = Math.max(1, parseInt(numeroOcorrencia, 10) || 1);
    const nStr = `${n}ª`;

    if (itemMatriz.nivel_1_orientacao === nStr) return 'Orientação Educativa Notificada';
    if (itemMatriz.nivel_2_adv_1 === nStr) return 'Advertência Escrita (1ª)';
    if (itemMatriz.nivel_3_adv_2 === nStr) return 'Advertência Escrita (2ª)';
    if (itemMatriz.nivel_4_suspensao === nStr) return 'Suspensão Temporária do contrato de trabalho';
    if (itemMatriz.nivel_5_rescisao === nStr) return 'Rescisão do Contrato de Trabalho';

    // Se exceder a última ocorrência prevista na matriz, aplica o teto (Rescisão)
    return 'Rescisão do Contrato de Trabalho';
}

window.calcularSugestaoMatrizAdvertenciaRH = function() {
    const colabId = document.getElementById('rhAdvColaborador')?.value;
    const matrizId = document.getElementById('rhAdvMatrizId')?.value;
    const editId = document.getElementById('rhAdvId')?.value;
    const box = document.getElementById('rhAdvBoxSugestaoMatriz');

    if (!box) return;
    if (!matrizId) {
        box.classList.add('hidden');
        return;
    }

    const item = window.__rhAdvState.matriz.find(m => String(m.id) === String(matrizId));
    if (!item) {
        box.classList.add('hidden');
        return;
    }

    // Conta ocorrências anteriores do colaborador para este mesmo desvio
    let anterioresMesmoDesvio = 0;
    let totalHistoricoColab = 0;
    if (colabId) {
        window.__rhAdvState.advertencias.forEach(a => {
            if (editId && String(a.id) === String(editId)) return;
            if (String(a.colaborador_id) === String(colabId)) {
                totalHistoricoColab++;
                if (String(a.matriz_id) === String(item.id) || a.codigo_desvio === item.codigo) {
                    anterioresMesmoDesvio++;
                }
            }
        });
    }

    const proxOcorrencia = anterioresMesmoDesvio + 1;
    const medidaSugerida = determinarNivelPelaMatrizRH(item, proxOcorrencia);

    // Só sobrescreve automaticamente se for novo registro (não edição)
    if (!editId) {
        document.getElementById('rhAdvOcorrenciaNum').value = proxOcorrencia;
        document.getElementById('rhAdvNivelAplicacao').value = medidaSugerida;
        window.aoMudarNivelAplicacaoModalRH();
    }

    const natLabel = item.subnivel ? `${item.natureza} (${item.subnivel})` : item.natureza;
    const clsBox = item.natureza.startsWith('Gravíssima')
        ? 'rounded-lg p-3 text-xs border space-y-1 bg-red-500/15 border-red-500/40 text-red-100'
        : (item.natureza === 'Grave'
            ? 'rounded-lg p-3 text-xs border space-y-1 bg-orange-500/15 border-orange-500/40 text-orange-100'
            : 'rounded-lg p-3 text-xs border space-y-1 bg-amber-500/10 border-amber-500/30 text-amber-100');

    box.className = clsBox;
    box.classList.remove('hidden');
    box.innerHTML = `
        <div class="flex flex-wrap items-center justify-between gap-2 font-bold">
            <span><i class="fas fa-robot mr-1"></i> Sugestão da Matriz (${item.codigo} • ${natLabel})</span>
            <span class="px-2 py-0.5 rounded bg-slate-900/80 text-white">${proxOcorrencia}ª ocorrência neste desvio</span>
        </div>
        <p><strong>Medida Prevista:</strong> <span class="underline">${medidaSugerida}</span></p>
        <p class="text-[11px] opacity-85">Histórico do colaborador: ${anterioresMesmoDesvio} registro(s) anterior(es) neste mesmo código • ${totalHistoricoColab} registro(s) disciplinar(es) no total.</p>
    `;
};

window.aoMudarNivelAplicacaoModalRH = function() {
    const nivel = document.getElementById('rhAdvNivelAplicacao')?.value || '';
    const boxSusp = document.getElementById('rhAdvBoxSuspensao');
    if (boxSusp) {
        boxSusp.classList.toggle('hidden', !nivel.includes('Suspensão'));
    }
};

window.calcularRetornoSuspensaoRH = function() {
    const dias = parseInt(document.getElementById('rhAdvDiasSuspensao')?.value || '0', 10);
    const inicio = document.getElementById('rhAdvDataInicioSusp')?.value;
    const inpRetorno = document.getElementById('rhAdvDataRetornoSusp');
    if (!inicio || !inpRetorno || dias <= 0) return;

    const dt = new Date(inicio + 'T00:00:00');
    dt.setDate(dt.getDate() + dias);
    inpRetorno.value = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
};

// ==================== MODAL CRUD: MEDIDA DISCIPLINAR ====================
window.abrirModalAdvertenciaRH = function(id = null) {
    const form = document.getElementById('formAdvertenciaRH');
    if (form) form.reset();

    document.getElementById('rhAdvId').value = '';
    document.getElementById('rhAdvFiltroDesvioSelect').value = '';
    preencherSelectDesviosModalRH('');

    const hoje = getDataHojeISORHAdv();
    document.getElementById('rhAdvDataOcorrencia').value = hoje;
    document.getElementById('rhAdvDataAplicacao').value = hoje;
    document.getElementById('rhAdvAplicadoPor').value = getUsuarioLogadoNomeRHAdv();
    document.getElementById('rhAdvStatusAssinatura').value = 'Pendente Assinatura';
    document.getElementById('rhAdvBoxSugestaoMatriz')?.classList.add('hidden');

    const titulo = document.getElementById('rhAdvModalTitulo');

    if (id) {
        const reg = window.__rhAdvState.advertencias.find(a => String(a.id) === String(id));
        if (reg) {
            if (titulo) titulo.innerHTML = `<i class="fas fa-edit text-blue-400"></i> Editar Medida Disciplinar #${reg.id}`;
            document.getElementById('rhAdvId').value = reg.id;
            document.getElementById('rhAdvColaborador').value = reg.colaborador_id || '';
            document.getElementById('rhAdvDataOcorrencia').value = reg.data_ocorrencia || hoje;
            document.getElementById('rhAdvDataAplicacao').value = reg.data_aplicacao || hoje;
            document.getElementById('rhAdvMatrizId').value = reg.matriz_id || '';
            document.getElementById('rhAdvNivelAplicacao').value = reg.nivel_aplicacao || 'Orientação Educativa Notificada';
            document.getElementById('rhAdvOcorrenciaNum').value = reg.ocorrencia_numero || 1;
            document.getElementById('rhAdvDiasSuspensao').value = reg.dias_suspensao || 1;
            document.getElementById('rhAdvDataInicioSusp').value = reg.data_inicio_suspensao || '';
            document.getElementById('rhAdvDataRetornoSusp').value = reg.data_retorno_suspensao || '';
            document.getElementById('rhAdvPlaca').value = reg.placa_equipamento || '';
            document.getElementById('rhAdvLocal').value = reg.local_ocorrencia || '';
            document.getElementById('rhAdvStatusAssinatura').value = reg.status_assinatura || 'Pendente Assinatura';
            document.getElementById('rhAdvRelato').value = reg.relato_detalhado || '';
            document.getElementById('rhAdvAplicadoPor').value = reg.aplicado_por || '';
            document.getElementById('rhAdvTestemunha1').value = reg.testemunha_1 || '';
            document.getElementById('rhAdvTestemunha2').value = reg.testemunha_2 || '';
            document.getElementById('rhAdvObs').value = reg.observacoes || '';
            window.calcularSugestaoMatrizAdvertenciaRH();
        }
    } else {
        if (titulo) titulo.innerHTML = '<i class="fas fa-gavel text-amber-400"></i> Nova Abordagem / Medida Disciplinar';
    }

    window.aoMudarNivelAplicacaoModalRH();

    const modal = document.getElementById('modalAdvertenciaRH');
    modal.classList.remove('hidden');
    modal.classList.add('flex');
};

window.fecharModalAdvertenciaRH = function() {
    const modal = document.getElementById('modalAdvertenciaRH');
    modal.classList.add('hidden');
    modal.classList.remove('flex');
};

window.salvarAdvertenciaRH = async function(event) {
    event.preventDefault();
    const client = getSupabaseClientRHAdv();
    if (!client) return;

    const id = document.getElementById('rhAdvId').value;
    const colabId = document.getElementById('rhAdvColaborador').value;
    const matrizId = document.getElementById('rhAdvMatrizId').value;
    const colab = window.__rhAdvState.colaboradores.find(c => String(c.id) === String(colabId));
    const itemMatriz = window.__rhAdvState.matriz.find(m => String(m.id) === String(matrizId));

    if (!colab || !itemMatriz) {
        if (typeof Swal !== 'undefined') Swal.fire('Atenção', 'Selecione o colaborador e o desvio da Matriz de Consequências.', 'warning');
        return;
    }

    const nivel = document.getElementById('rhAdvNivelAplicacao').value;
    const isSusp = nivel.includes('Suspensão');
    const usuario = getUsuarioLogadoNomeRHAdv();
    const agora = new Date().toISOString();

    const payload = {
        filial_id: colab.filial_id || getFilialAtualRHAdv(),
        colaborador_id: String(colab.id),
        colaborador_nome: colab.nome || '',
        colaborador_matricula: colab.cod_funcionario ? String(colab.cod_funcionario) : null,
        colaborador_funcao: colab.funcao || null,
        data_ocorrencia: document.getElementById('rhAdvDataOcorrencia').value,
        data_aplicacao: document.getElementById('rhAdvDataAplicacao').value,
        matriz_id: itemMatriz.id,
        codigo_desvio: itemMatriz.codigo,
        natureza_desvio: itemMatriz.natureza,
        subnivel_desvio: itemMatriz.subnivel || null,
        descricao_desvio: itemMatriz.descricao,
        ocorrencia_numero: parseInt(document.getElementById('rhAdvOcorrenciaNum').value, 10) || 1,
        nivel_aplicacao: nivel,
        dias_suspensao: isSusp ? (parseInt(document.getElementById('rhAdvDiasSuspensao').value, 10) || 1) : 0,
        data_inicio_suspensao: isSusp ? (document.getElementById('rhAdvDataInicioSusp').value || null) : null,
        data_retorno_suspensao: isSusp ? (document.getElementById('rhAdvDataRetornoSusp').value || null) : null,
        placa_equipamento: (document.getElementById('rhAdvPlaca').value || '').trim() || null,
        local_ocorrencia: (document.getElementById('rhAdvLocal').value || '').trim() || null,
        relato_detalhado: (document.getElementById('rhAdvRelato').value || '').trim(),
        aplicado_por: (document.getElementById('rhAdvAplicadoPor').value || '').trim() || usuario,
        testemunha_1: (document.getElementById('rhAdvTestemunha1').value || '').trim() || null,
        testemunha_2: (document.getElementById('rhAdvTestemunha2').value || '').trim() || null,
        status_assinatura: document.getElementById('rhAdvStatusAssinatura').value || 'Pendente Assinatura',
        observacoes: (document.getElementById('rhAdvObs').value || '').trim() || null,
        updated_by: usuario,
        updated_at: agora
    };

    try {
        if (id) {
            const { error } = await client.from('rh_advertencias').update(payload).eq('id', id);
            if (error) throw error;
        } else {
            payload.created_by = usuario;
            const { error } = await client.from('rh_advertencias').insert([payload]);
            if (error) throw error;
        }

        window.fecharModalAdvertenciaRH();
        await window.carregarAdvertenciasRH();
        if (typeof Swal !== 'undefined') Swal.fire('Salvo!', 'Medida disciplinar registrada com sucesso.', 'success');
    } catch (err) {
        console.error('[RH Advertências] Erro ao salvar:', err);
        if (typeof Swal !== 'undefined') Swal.fire('Erro', 'Falha ao salvar registro: ' + err.message, 'error');
    }
};

window.excluirAdvertenciaRH = async function(id) {
    const client = getSupabaseClientRHAdv();
    if (!client) return;

    const confirmar = typeof Swal !== 'undefined'
        ? (await Swal.fire({
            title: 'Excluir registro disciplinar?',
            text: 'Esta ação removerá permanentemente o lançamento.',
            icon: 'warning',
            showCancelButton: true,
            confirmButtonText: 'Sim, excluir',
            cancelButtonText: 'Cancelar'
        })).isConfirmed
        : confirm('Deseja excluir este registro disciplinar?');

    if (!confirmar) return;

    try {
        const { error } = await client.from('rh_advertencias').delete().eq('id', id);
        if (error) throw error;
        await window.carregarAdvertenciasRH();
        if (typeof Swal !== 'undefined') Swal.fire('Excluído!', 'Registro removido com sucesso.', 'success');
    } catch (err) {
        if (typeof Swal !== 'undefined') Swal.fire('Erro', 'Erro ao excluir: ' + err.message, 'error');
    }
};

// ==================== IMPRESSÃO DO TERMO DISCIPLINAR ====================
window.imprimirTermoAdvertenciaRH = function(id) {
    const reg = window.__rhAdvState.advertencias.find(a => String(a.id) === String(id));
    if (!reg) return;

    const tituloDoc = reg.nivel_aplicacao.toUpperCase();
    const blocoSuspensao = reg.nivel_aplicacao.includes('Suspensão')
        ? `<p><strong>PERÍODO DE SUSPENSÃO:</strong> ${reg.dias_suspensao || 1} dia(s), com início em <strong>${formatarDataBRRHAdv(reg.data_inicio_suspensao)}</strong> e retorno previsto às atividades em <strong>${formatarDataBRRHAdv(reg.data_retorno_suspensao)}</strong>, sem remuneração correspondente aos dias suspensos.</p>`
        : '';

    const win = window.open('', '_blank', 'width=900,height=750');
    win.document.write(`
        <!DOCTYPE html>
        <html lang="pt-br">
        <head>
            <meta charset="UTF-8">
            <title>Termo Disciplinar - ${escapeHtmlRHAdv(reg.colaborador_nome)}</title>
            <style>
                body { font-family: Arial, Helvetica, sans-serif; color: #111; padding: 36px 44px; line-height: 1.55; font-size: 13px; }
                .header { display: flex; align-items: center; justify-content: space-between; border-bottom: 2px solid #0f172a; padding-bottom: 12px; margin-bottom: 22px; }
                .header img { height: 48px; }
                .header-title { text-align: right; }
                .header-title h1 { margin: 0; font-size: 16px; color: #0f172a; }
                .header-title p { margin: 2px 0 0; font-size: 11px; color: #475569; }
                .doc-badge { text-align: center; background: #f1f5f9; border: 1px solid #cbd5e1; padding: 10px; font-size: 15px; font-weight: bold; letter-spacing: 0.5px; margin-bottom: 20px; }
                .grid { width: 100%; border-collapse: collapse; margin-bottom: 18px; }
                .grid td { border: 1px solid #cbd5e1; padding: 7px 10px; }
                .grid td.lbl { background: #f8fafc; font-weight: bold; width: 22%; color: #334155; }
                .box-relato { border: 1px solid #cbd5e1; padding: 12px; min-height: 90px; background: #fff; margin-bottom: 16px; white-space: pre-wrap; }
                .clausula { font-size: 12px; text-align: justify; margin-bottom: 24px; color: #1e293b; }
                .assinaturas { display: grid; grid-template-columns: 1fr 1fr; gap: 36px 40px; margin-top: 44px; text-align: center; }
                .sig-line { border-top: 1px solid #111; padding-top: 6px; font-size: 12px; }
                @media print { .no-print { display: none; } body { padding: 18px 24px; } }
            </style>
        </head>
        <body>
            <div class="no-print" style="text-align:right; margin-bottom:12px;">
                <button onclick="window.print()" style="padding:8px 16px; background:#059669; color:#fff; border:none; border-radius:6px; font-weight:bold; cursor:pointer;">Imprimir / Salvar PDF</button>
            </div>
            <div class="header">
                <img src="assets/logo.png" alt="Serranalog Florestal" onerror="this.style.display='none'">
                <div class="header-title">
                    <h1>SERRANALOG FLORESTAL</h1>
                    <p>Gestão de Recursos Humanos • Matriz de Consequências</p>
                </div>
            </div>

            <div class="doc-badge">${escapeHtmlRHAdv(tituloDoc)}</div>

            <table class="grid">
                <tr>
                    <td class="lbl">Colaborador:</td>
                    <td><strong>${escapeHtmlRHAdv(reg.colaborador_nome)}</strong></td>
                    <td class="lbl">Matrícula:</td>
                    <td>${escapeHtmlRHAdv(reg.colaborador_matricula || '-')}</td>
                </tr>
                <tr>
                    <td class="lbl">Função / Cargo:</td>
                    <td>${escapeHtmlRHAdv(reg.colaborador_funcao || '-')}</td>
                    <td class="lbl">Data do Fato:</td>
                    <td>${formatarDataBRRHAdv(reg.data_ocorrencia)}</td>
                </tr>
                <tr>
                    <td class="lbl">Código Matriz:</td>
                    <td><strong>${escapeHtmlRHAdv(reg.codigo_desvio || '-')}</strong> (${escapeHtmlRHAdv(reg.natureza_desvio || '')}${reg.subnivel_desvio ? ' - ' + escapeHtmlRHAdv(reg.subnivel_desvio) : ''})</td>
                    <td class="lbl">Ocorrência Nº:</td>
                    <td>${reg.ocorrencia_numero || 1}ª ocorrência</td>
                </tr>
                <tr>
                    <td class="lbl">Local / Placa:</td>
                    <td colspan="3">${escapeHtmlRHAdv(reg.local_ocorrencia || '-')} ${reg.placa_equipamento ? ' | Equip/Placa: ' + escapeHtmlRHAdv(reg.placa_equipamento) : ''}</td>
                </tr>
            </table>

            <p style="margin:0 0 6px;"><strong>DESVIO ENQUADRADO NA MATRIZ DE CONSEQUÊNCIAS:</strong></p>
            <div class="box-relato" style="min-height:auto; background:#f8fafc;">${escapeHtmlRHAdv(reg.descricao_desvio || '-')}</div>

            <p style="margin:0 0 6px;"><strong>RELATO DETALHADO DA OCORRÊNCIA:</strong></p>
            <div class="box-relato">${escapeHtmlRHAdv(reg.relato_detalhado || '-')}</div>

            ${blocoSuspensao}

            <p class="clausula">
                Fica o colaborador formalmente cientificado da medida disciplinar aplicada acima, em conformidade com o Regulamento Interno, a Matriz de Consequências da Serranalog Florestal e a Consolidação das Leis do Trabalho (CLT), ficando ciente de que a reincidência no presente desvio ou em outras normas da empresa poderá ensejar a aplicação de penalidades mais severas, inclusive suspensão ou rescisão contratual por justa causa (Art. 482 da CLT).
            </p>

            <p style="text-align:right; margin-bottom:28px;">Data de Aplicação: <strong>${formatarDataBRRHAdv(reg.data_aplicacao)}</strong></p>

            <div class="assinaturas">
                <div class="sig-line">
                    <strong>${escapeHtmlRHAdv(reg.colaborador_nome)}</strong><br>Colaborador (Ciente)
                </div>
                <div class="sig-line">
                    <strong>${escapeHtmlRHAdv(reg.aplicado_por || 'Liderança / RH')}</strong><br>Responsável pela Aplicação
                </div>
                <div class="sig-line">
                    <strong>${escapeHtmlRHAdv(reg.testemunha_1 || '________________________________')}</strong><br>Testemunha 1
                </div>
                <div class="sig-line">
                    <strong>${escapeHtmlRHAdv(reg.testemunha_2 || '________________________________')}</strong><br>Testemunha 2
                </div>
            </div>
        </body>
        </html>
    `);
    win.document.close();
};

// ==================== SUBMENU 2: MATRIZ DE CONSEQUÊNCIAS ====================
window.renderizarTabelaMatrizRH = function() {
    const tbody = document.getElementById('rhMatrizTbody');
    const rodape = document.getElementById('rhMatrizResumoRodape');
    if (!tbody) return;

    const busca = (document.getElementById('rhMatrizBusca')?.value || '').trim().toLowerCase();
    const natFiltro = document.getElementById('rhMatrizFiltroNatureza')?.value || '';

    const lista = (window.__rhAdvState.matriz || []).filter(m => {
        if (busca) {
            const hay = `${m.codigo || ''} ${m.descricao || ''} ${m.natureza || ''} ${m.subnivel || ''}`.toLowerCase();
            if (!hay.includes(busca)) return false;
        }
        if (natFiltro) {
            if (natFiltro.includes('|')) {
                const [n, sub] = natFiltro.split('|');
                if (m.natureza !== n || m.subnivel !== sub) return false;
            } else if (m.natureza !== natFiltro) {
                return false;
            }
        }
        return true;
    });

    if (rodape) rodape.textContent = `Exibindo ${lista.length} de ${window.__rhAdvState.matriz.length} desvios cadastrados na Matriz Serranalog.`;

    if (lista.length === 0) {
        tbody.innerHTML = '<tr><td colspan="9" class="p-8 text-center text-slate-400">Nenhum desvio encontrado na Matriz para os filtros selecionados.</td></tr>';
        return;
    }

    const celNivel = (val, cls) => val
        ? `<span class="inline-block px-2 py-0.5 rounded font-extrabold text-[11px] ${cls}">${val}</span>`
        : '<span class="text-slate-700">-</span>';

    tbody.innerHTML = lista.map(m => `
        <tr class="hover:bg-slate-800/40 transition">
            <td class="px-3 py-2.5 whitespace-nowrap">${getBadgeNaturezaRHAdv(m.natureza, m.subnivel)}</td>
            <td class="px-3 py-2.5 font-mono font-bold text-white whitespace-nowrap">${escapeHtmlRHAdv(m.codigo)}</td>
            <td class="px-3 py-2.5 text-slate-200">${escapeHtmlRHAdv(m.descricao)}</td>
            <td class="px-2 py-2.5 text-center">${celNivel(m.nivel_1_orientacao, 'bg-sky-500/20 text-sky-300 border border-sky-500/30')}</td>
            <td class="px-2 py-2.5 text-center">${celNivel(m.nivel_2_adv_1, 'bg-amber-500/20 text-amber-300 border border-amber-500/30')}</td>
            <td class="px-2 py-2.5 text-center">${celNivel(m.nivel_3_adv_2, 'bg-yellow-500/20 text-yellow-200 border border-yellow-500/30')}</td>
            <td class="px-2 py-2.5 text-center">${celNivel(m.nivel_4_suspensao, 'bg-orange-500/20 text-orange-300 border border-orange-500/30')}</td>
            <td class="px-2 py-2.5 text-center">${celNivel(m.nivel_5_rescisao, 'bg-red-600/25 text-red-300 border border-red-500/40')}</td>
            <td class="px-3 py-2.5 text-right space-x-1 whitespace-nowrap">
                <button onclick="abrirModalItemMatrizRH(${m.id})" class="px-2 py-1 bg-blue-600/20 hover:bg-blue-600/40 text-blue-300 rounded text-xs" title="Editar desvio">
                    <i class="fas fa-edit"></i>
                </button>
                <button onclick="excluirItemMatrizRH(${m.id})" class="px-2 py-1 bg-red-600/20 hover:bg-red-600/40 text-red-300 rounded text-xs" title="Excluir desvio">
                    <i class="fas fa-trash"></i>
                </button>
            </td>
        </tr>
    `).join('');
};

window.aoMudarNaturezaItemMatrizRH = function() {
    const nat = document.getElementById('rhMatrizItemNatureza')?.value || 'Leve';
    const sub = document.getElementById('rhMatrizItemSubnivel')?.value || '';

    const setVals = (v1, v2, v3, v4, v5) => {
        document.getElementById('rhMatrizN1').value = v1;
        document.getElementById('rhMatrizN2').value = v2;
        document.getElementById('rhMatrizN3').value = v3;
        document.getElementById('rhMatrizN4').value = v4;
        document.getElementById('rhMatrizN5').value = v5;
    };

    if (nat === 'Leve') setVals('1ª', '2ª', '3ª', '4ª', '5ª');
    else if (nat === 'Média') setVals('', '1ª', '2ª', '3ª', '4ª');
    else if (nat === 'Grave') setVals('', '', '1ª', '2ª', '3ª');
    else if (nat === 'Gravíssima' && sub === 'Nível 1') setVals('', '', '', '1ª', '2ª');
    else if (nat === 'Gravíssima') setVals('', '', '', '', '1ª');
};

window.abrirModalItemMatrizRH = function(id = null) {
    const form = document.getElementById('formItemMatrizRH');
    if (form) form.reset();
    document.getElementById('rhMatrizItemId').value = '';

    const titulo = document.getElementById('rhMatrizModalTitulo');

    if (id) {
        const m = window.__rhAdvState.matriz.find(x => String(x.id) === String(id));
        if (m) {
            if (titulo) titulo.innerHTML = `<i class="fas fa-edit text-blue-400"></i> Editar Desvio ${m.codigo}`;
            document.getElementById('rhMatrizItemId').value = m.id;
            document.getElementById('rhMatrizItemCodigo').value = m.codigo || '';
            document.getElementById('rhMatrizItemNatureza').value = m.natureza || 'Leve';
            document.getElementById('rhMatrizItemSubnivel').value = m.subnivel || '';
            document.getElementById('rhMatrizItemDescricao').value = m.descricao || '';
            document.getElementById('rhMatrizN1').value = m.nivel_1_orientacao || '';
            document.getElementById('rhMatrizN2').value = m.nivel_2_adv_1 || '';
            document.getElementById('rhMatrizN3').value = m.nivel_3_adv_2 || '';
            document.getElementById('rhMatrizN4').value = m.nivel_4_suspensao || '';
            document.getElementById('rhMatrizN5').value = m.nivel_5_rescisao || '';
        }
    } else {
        if (titulo) titulo.innerHTML = '<i class="fas fa-balance-scale text-emerald-400"></i> Novo Desvio na Matriz';
        window.aoMudarNaturezaItemMatrizRH();
    }

    const modal = document.getElementById('modalItemMatrizRH');
    modal.classList.remove('hidden');
    modal.classList.add('flex');
};

window.fecharModalItemMatrizRH = function() {
    const modal = document.getElementById('modalItemMatrizRH');
    modal.classList.add('hidden');
    modal.classList.remove('flex');
};

window.salvarItemMatrizRH = async function(event) {
    event.preventDefault();
    const client = getSupabaseClientRHAdv();
    if (!client) return;

    const id = document.getElementById('rhMatrizItemId').value;
    const payload = {
        codigo: (document.getElementById('rhMatrizItemCodigo').value || '').trim().toUpperCase(),
        natureza: document.getElementById('rhMatrizItemNatureza').value,
        subnivel: document.getElementById('rhMatrizItemSubnivel').value || null,
        descricao: (document.getElementById('rhMatrizItemDescricao').value || '').trim(),
        nivel_1_orientacao: (document.getElementById('rhMatrizN1').value || '').trim() || null,
        nivel_2_adv_1: (document.getElementById('rhMatrizN2').value || '').trim() || null,
        nivel_3_adv_2: (document.getElementById('rhMatrizN3').value || '').trim() || null,
        nivel_4_suspensao: (document.getElementById('rhMatrizN4').value || '').trim() || null,
        nivel_5_rescisao: (document.getElementById('rhMatrizN5').value || '').trim() || null,
        updated_at: new Date().toISOString()
    };

    try {
        if (id) {
            const { error } = await client.from('rh_matriz_consequencias').update(payload).eq('id', id);
            if (error) throw error;
        } else {
            const { error } = await client.from('rh_matriz_consequencias').insert([payload]);
            if (error) throw error;
        }
        window.fecharModalItemMatrizRH();
        await window.carregarAdvertenciasRH();
        if (typeof Swal !== 'undefined') Swal.fire('Salvo!', 'Item da Matriz de Consequências salvo com sucesso.', 'success');
    } catch (err) {
        if (typeof Swal !== 'undefined') Swal.fire('Erro', 'Erro ao salvar item da matriz: ' + err.message, 'error');
    }
};

window.excluirItemMatrizRH = async function(id) {
    const client = getSupabaseClientRHAdv();
    if (!client) return;

    const confirmar = typeof Swal !== 'undefined'
        ? (await Swal.fire({ title: 'Remover desvio da Matriz?', icon: 'warning', showCancelButton: true, confirmButtonText: 'Sim, remover', cancelButtonText: 'Cancelar' })).isConfirmed
        : confirm('Deseja remover este desvio da Matriz?');
    if (!confirmar) return;

    try {
        const { error } = await client.from('rh_matriz_consequencias').delete().eq('id', id);
        if (error) throw error;
        await window.carregarAdvertenciasRH();
    } catch (err) {
        if (typeof Swal !== 'undefined') Swal.fire('Erro', err.message, 'error');
    }
};

// ==================== EXPORTAÇÃO EXCEL ====================
window.exportarAdvertenciasRHExcel = function() {
    const lista = getAdvertenciasFiltradasRH();
    if (lista.length === 0) {
        alert('Nenhum registro encontrado para exportar.');
        return;
    }

    let html = `
    <html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
    <head>
        <meta charset="UTF-8">
        <style>
            table { border-collapse: collapse; font-family: Calibri, Arial, sans-serif; font-size: 10pt; }
            th, td { border: 1px solid #cbd5e1; padding: 6px 8px; vertical-align: middle; }
            .title { background-color: #0f172a; color: #ffffff; font-size: 13pt; font-weight: bold; text-align: center; }
            .header { background-color: #b45309; color: #ffffff; font-weight: bold; text-align: center; }
            .center { text-align: center; }
        </style>
    </head>
    <body>
        <table>
            <tr><td colspan="12" class="title">SERRANALOG FLORESTAL — CONTROLE DE ABORDAGENS E MEDIDAS DISCIPLINARES (RH)</td></tr>
            <tr>
                <th class="header">Data Fato</th>
                <th class="header">Data Aplicação</th>
                <th class="header">Matrícula</th>
                <th class="header">Colaborador</th>
                <th class="header">Função</th>
                <th class="header">Código Matriz</th>
                <th class="header">Natureza</th>
                <th class="header">Desvio</th>
                <th class="header">Ocorrência</th>
                <th class="header">Medida Aplicada</th>
                <th class="header">Aplicado Por</th>
                <th class="header">Assinatura</th>
            </tr>
    `;

    lista.forEach(a => {
        html += `<tr>
            <td class="center">${formatarDataBRRHAdv(a.data_ocorrencia)}</td>
            <td class="center">${formatarDataBRRHAdv(a.data_aplicacao)}</td>
            <td class="center">${a.colaborador_matricula || '-'}</td>
            <td><strong>${escapeHtmlRHAdv(a.colaborador_nome)}</strong></td>
            <td>${escapeHtmlRHAdv(a.colaborador_funcao || '-')}</td>
            <td class="center"><strong>${escapeHtmlRHAdv(a.codigo_desvio || '-')}</strong></td>
            <td class="center">${escapeHtmlRHAdv(a.natureza_desvio || '-')}${a.subnivel_desvio ? ' (' + escapeHtmlRHAdv(a.subnivel_desvio) + ')' : ''}</td>
            <td>${escapeHtmlRHAdv(a.descricao_desvio || '-')}</td>
            <td class="center">${a.ocorrencia_numero || 1}ª</td>
            <td><strong>${escapeHtmlRHAdv(a.nivel_aplicacao)}</strong></td>
            <td>${escapeHtmlRHAdv(a.aplicado_por || '-')}</td>
            <td class="center">${escapeHtmlRHAdv(a.status_assinatura)}</td>
        </tr>`;
    });

    html += '</table></body></html>';

    const blob = new Blob(['\uFEFF' + html], { type: 'application/vnd.ms-excel;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Advertencias_e_Medidas_RH.xls`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
};