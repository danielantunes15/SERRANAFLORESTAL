// ==================== modules/logistica/controle_perdas/controle_perdas.js ====================

window._dadosControlePerdas = [];
window._dadosControlePerdasFiltrados = [];

function _getSupabasePerdas() {
    if (typeof supabaseClient !== 'undefined' && supabaseClient) return supabaseClient;
    if (window.supabaseClient) return window.supabaseClient;
    if (typeof db !== 'undefined' && db && db.supabase) return db.supabase;
    if (typeof _supabase !== 'undefined' && _supabase) return _supabase;
    return null;
}

function _escaparHtmlPerdas(texto) {
    if (!texto) return '';
    return String(texto)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

window.initControlePerdas = async function() {
    const hoje = new Date();
    const primeiroDia = new Date(hoje.getFullYear(), hoje.getMonth(), 1);

    const fmt = (d) => d.toISOString().split('T')[0];
    const inpIni = document.getElementById('filtroPerdaDataIni');
    const inpFim = document.getElementById('filtroPerdaDataFim');

    if (inpIni && !inpIni.value) inpIni.value = fmt(primeiroDia);
    if (inpFim && !inpFim.value) inpFim.value = fmt(hoje);

    await window.carregarControlePerdas();
};

window.carregarControlePerdas = async function() {
    const tbody = document.getElementById('tbodyControlePerdas');
    if (tbody) {
        tbody.innerHTML = `<tr><td colspan="14" class="p-8 text-center text-slate-400"><i class="fas fa-spinner fa-spin mr-2"></i> Carregando registros...</td></tr>`;
    }

    const sb = _getSupabasePerdas();
    if (!sb) {
        if (tbody) tbody.innerHTML = `<tr><td colspan="14" class="p-6 text-center text-rose-400">Erro: Conexão com banco de dados não encontrada.</td></tr>`;
        return;
    }

    try {
        let query = sb.from('logistica_controle_perdas')
            .select('*')
            .order('data', { ascending: false })
            .order('hora_inicio', { ascending: false })
            .limit(5000);

        if (typeof currentUser !== 'undefined' && currentUser && currentUser.filial_id && currentUser.filial_id !== 'CENTRAL') {
            query = query.eq('filial_id', String(currentUser.filial_id));
        }

        const { data, error } = await query;
        if (error) throw error;

        window._dadosControlePerdas = data || [];
        window.filtrarControlePerdas();
    } catch (err) {
        console.error('[Controle de Perdas] Erro ao carregar:', err);
        if (tbody) {
            tbody.innerHTML = `<tr><td colspan="14" class="p-6 text-center text-rose-400">Erro ao carregar dados: ${err.message}</td></tr>`;
        }
    }
};

window.filtrarControlePerdas = function() {
    const dataIni = document.getElementById('filtroPerdaDataIni')?.value || '';
    const dataFim = document.getElementById('filtroPerdaDataFim')?.value || '';
    const turno = (document.getElementById('filtroPerdaTurno')?.value || '').toUpperCase();
    const resp = (document.getElementById('filtroPerdaResp')?.value || '').toUpperCase();
    const busca = (document.getElementById('filtroPerdaBusca')?.value || '').toLowerCase().trim();

    window._dadosControlePerdasFiltrados = window._dadosControlePerdas.filter(item => {
        if (dataIni && item.data < dataIni) return false;
        if (dataFim && item.data > dataFim) return false;
        if (turno && (item.turno || '').toUpperCase().trim() !== turno) return false;
        if (resp && (item.vcc_x_srl || '').toUpperCase().trim() !== resp) return false;

        if (busca) {
            const texto = [
                item.controlador,
                item.frota,
                item.motorista,
                item.tipo_perda,
                item.vcc_x_srl,
                item.local,
                item.descricao,
                item.observacoes
            ].join(' ').toLowerCase();
            if (!texto.includes(busca)) return false;
        }
        return true;
    });

    window.renderizarTabelaPerdas();
    window.atualizarKPIsPerdas();
};

function _formatarMinutosParaHHMM(totalMinutos) {
    const mins = Math.max(0, parseInt(totalMinutos || 0, 10));
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function _calcularMinutosEntreHoras(horaIni, horaFim) {
    if (!horaIni || !horaFim) return 0;
    const [h1, m1] = horaIni.split(':').map(Number);
    const [h2, m2] = horaFim.split(':').map(Number);
    let min1 = h1 * 60 + m1;
    let min2 = h2 * 60 + m2;
    if (min2 < min1) {
        min2 += 24 * 60;
    }
    return min2 - min1;
}

window.calcularTempoTotalPerda = function() {
    const ini = document.getElementById('perdaHoraInicio')?.value;
    const fim = document.getElementById('perdaHoraFim')?.value;
    const campoTotal = document.getElementById('perdaTempoTotal');
    if (!campoTotal) return;

    if (ini && fim) {
        const diffMin = _calcularMinutosEntreHoras(ini, fim);
        campoTotal.value = _formatarMinutosParaHHMM(diffMin);
    } else {
        campoTotal.value = '';
    }
};

window.atualizarKPIsPerdas = function() {
    const lista = window._dadosControlePerdasFiltrados;
    let totalMin = 0;
    let minVCC = 0;
    let minSRL = 0;

    lista.forEach(item => {
        const mins = item.tempo_minutos || _calcularMinutosEntreHoras(item.hora_inicio, item.hora_fim);
        totalMin += mins;
        const resp = (item.vcc_x_srl || '').toUpperCase().trim();
        if (resp === 'VCC') minVCC += mins;
        if (resp === 'SRL') minSRL += mins;
    });

    const elTotal = document.getElementById('kpiPerdasTotal');
    const elTempo = document.getElementById('kpiPerdasTempo');
    const elVCC = document.getElementById('kpiPerdasVCC');
    const elSRL = document.getElementById('kpiPerdasSRL');

    if (elTotal) elTotal.textContent = lista.length;
    if (elTempo) elTempo.textContent = _formatarMinutosParaHHMM(totalMin);
    if (elVCC) elVCC.textContent = _formatarMinutosParaHHMM(minVCC);
    if (elSRL) elSRL.textContent = _formatarMinutosParaHHMM(minSRL);
};

window.renderizarTabelaPerdas = function() {
    const tbody = document.getElementById('tbodyControlePerdas');
    if (!tbody) return;

    const lista = window._dadosControlePerdasFiltrados;
    if (!lista.length) {
        tbody.innerHTML = `<tr><td colspan="14" class="p-8 text-center text-slate-400">Nenhum registro de perda encontrado para os filtros selecionados.</td></tr>`;
        return;
    }

    tbody.innerHTML = lista.map((item, idx) => {
        const dataBr = item.data ? item.data.split('-').reverse().join('/') : '-';
        const hIni = item.hora_inicio ? item.hora_inicio.slice(0, 5) : '-';
        const hFim = item.hora_fim ? item.hora_fim.slice(0, 5) : '-';
        const resp = (item.vcc_x_srl || '-').toUpperCase().trim();

        let badgeResp = `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-600/40 text-slate-300 border border-slate-500/40">${_escaparHtmlPerdas(resp)}</span>`;
        if (resp === 'VCC') {
            badgeResp = `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-500/20 text-sky-300 border border-sky-500/40">VCC</span>`;
        } else if (resp === 'SRL') {
            badgeResp = `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-500/20 text-rose-300 border border-rose-500/40">SRL</span>`;
        }

        const rowBg = idx % 2 === 0 ? 'bg-slate-800/40' : 'bg-slate-900/30';
        const stickyBg = idx % 2 === 0 ? 'bg-slate-800' : 'bg-[#151f32]';

        const motorista = _escaparHtmlPerdas(item.motorista || '-');
        const tipoPerda = _escaparHtmlPerdas(item.tipo_perda || '-');
        const local = _escaparHtmlPerdas(item.local || '-');
        const descricao = _escaparHtmlPerdas(item.descricao || '-');
        const observacoes = _escaparHtmlPerdas(item.observacoes || '-');

        return `
            <tr class="${rowBg} hover:bg-slate-700/50 transition">
                <td class="px-2 py-2 whitespace-nowrap text-center font-medium text-slate-200">${dataBr}</td>
                <td class="px-2 py-2 whitespace-nowrap text-center text-slate-300">${_escaparHtmlPerdas(item.turno || '-')}</td>
                <td class="px-2 py-2 whitespace-nowrap text-slate-300">${_escaparHtmlPerdas(item.controlador || '-')}</td>
                <td class="px-2 py-2 whitespace-nowrap text-center font-bold text-white">${_escaparHtmlPerdas(item.frota || '-')}</td>
                <td class="px-2 py-2 max-w-[150px] truncate text-slate-200" title="${motorista}">${motorista}</td>
                <td class="px-2 py-2 max-w-[120px] truncate text-slate-200" title="${tipoPerda}">${tipoPerda}</td>
                <td class="px-2 py-2 whitespace-nowrap text-center">${badgeResp}</td>
                <td class="px-2 py-2 max-w-[110px] truncate text-slate-200" title="${local}">${local}</td>
                <td class="px-2 py-2 max-w-[220px] truncate text-slate-300" title="${descricao}">${descricao}</td>
                <td class="px-2 py-2 whitespace-nowrap text-center font-mono text-slate-200">${hIni}</td>
                <td class="px-2 py-2 whitespace-nowrap text-center font-mono text-slate-200">${hFim}</td>
                <td class="px-2 py-2 whitespace-nowrap text-center font-mono font-bold text-amber-400">${_escaparHtmlPerdas(item.tempo_total || '-')}</td>
                <td class="px-2 py-2 max-w-[140px] truncate text-slate-400" title="${observacoes}">${observacoes}</td>
                <td class="px-2 py-2 whitespace-nowrap text-center sticky right-0 ${stickyBg} shadow-[-4px_0_8px_rgba(0,0,0,0.3)]">
                    <div class="flex items-center justify-center gap-1.5">
                        <button onclick="editarControlePerda('${item.id}')" title="Editar" class="text-blue-400 hover:text-blue-300 p-1 rounded hover:bg-blue-500/10 transition">
                            <i class="fas fa-edit"></i>
                        </button>
                        <button onclick="excluirControlePerda('${item.id}')" title="Excluir" class="text-rose-400 hover:text-rose-300 p-1 rounded hover:bg-rose-500/10 transition">
                            <i class="fas fa-trash-alt"></i>
                        </button>
                    </div>
                </td>
            </tr>
        `;
    }).join('');
};

window.abrirModalPerda = function() {
    const form = document.getElementById('formControlePerda');
    if (form) form.reset();

    document.getElementById('perdaId').value = '';
    document.getElementById('tituloModalPerda').innerHTML = `<i class="fas fa-exclamation-circle text-amber-400 mr-2"></i>Registrar Perda`;
    document.getElementById('perdaData').value = new Date().toISOString().split('T')[0];

    if (typeof currentUser !== 'undefined' && currentUser && currentUser.username) {
        document.getElementById('perdaControlador').value = currentUser.username.toUpperCase();
    }

    const modal = document.getElementById('modalControlePerda');
    if (modal) modal.style.display = 'flex';
};

window.fecharModalPerda = function() {
    const modal = document.getElementById('modalControlePerda');
    if (modal) modal.style.display = 'none';
};

window.editarControlePerda = function(id) {
    const item = window._dadosControlePerdas.find(r => r.id === id);
    if (!item) return;

    document.getElementById('perdaId').value = item.id;
    document.getElementById('tituloModalPerda').innerHTML = `<i class="fas fa-edit text-blue-400 mr-2"></i>Editar Registro de Perda`;
    document.getElementById('perdaData').value = item.data || '';
    document.getElementById('perdaTurno').value = (item.turno || '').toUpperCase().trim();
    document.getElementById('perdaControlador').value = item.controlador || '';
    document.getElementById('perdaFrota').value = item.frota || '';
    document.getElementById('perdaMotorista').value = item.motorista || '';
    document.getElementById('perdaTipo').value = item.tipo_perda || '';
    document.getElementById('perdaVccSrl').value = (item.vcc_x_srl || '').toUpperCase().trim();
    document.getElementById('perdaLocal').value = item.local || '';
    document.getElementById('perdaDescricao').value = item.descricao || '';
    document.getElementById('perdaHoraInicio').value = item.hora_inicio ? item.hora_inicio.slice(0, 5) : '';
    document.getElementById('perdaHoraFim').value = item.hora_fim ? item.hora_fim.slice(0, 5) : '';
    document.getElementById('perdaTempoTotal').value = item.tempo_total || '';
    document.getElementById('perdaObservacoes').value = item.observacoes || '';

    const modal = document.getElementById('modalControlePerda');
    if (modal) modal.style.display = 'flex';
};

window.salvarControlePerda = async function(event) {
    event.preventDefault();
    const sb = _getSupabasePerdas();
    if (!sb) return;

    const btn = document.getElementById('btnSalvarPerda');
    const id = document.getElementById('perdaId').value;
    const horaInicio = document.getElementById('perdaHoraInicio').value;
    const horaFim = document.getElementById('perdaHoraFim').value;
    const tempoMinutos = _calcularMinutosEntreHoras(horaInicio, horaFim);
    const tempoTotal = _formatarMinutosParaHHMM(tempoMinutos);

    const payload = {
        filial_id: (typeof currentUser !== 'undefined' && currentUser && currentUser.filial_id) ? String(currentUser.filial_id) : null,
        data: document.getElementById('perdaData').value,
        turno: document.getElementById('perdaTurno').value,
        controlador: document.getElementById('perdaControlador').value.trim().toUpperCase(),
        frota: document.getElementById('perdaFrota').value.trim().toUpperCase(),
        motorista: document.getElementById('perdaMotorista').value.trim().toUpperCase(),
        tipo_perda: document.getElementById('perdaTipo').value.trim().toUpperCase(),
        vcc_x_srl: document.getElementById('perdaVccSrl').value,
        local: document.getElementById('perdaLocal').value.trim().toUpperCase(),
        descricao: document.getElementById('perdaDescricao').value.trim().toUpperCase(),
        hora_inicio: horaInicio,
        hora_fim: horaFim,
        tempo_total: tempoTotal,
        tempo_minutos: tempoMinutos,
        observacoes: document.getElementById('perdaObservacoes').value.trim().toUpperCase(),
        created_by: (typeof currentUser !== 'undefined' && currentUser && currentUser.username) ? currentUser.username : null
    };

    try {
        if (btn) {
            btn.disabled = true;
            btn.innerHTML = `<i class="fas fa-spinner fa-spin mr-1"></i> Salvando...`;
        }

        let error;
        if (id) {
            const res = await sb.from('logistica_controle_perdas').update(payload).eq('id', id);
            error = res.error;
        } else {
            const res = await sb.from('logistica_controle_perdas').insert([payload]);
            error = res.error;
        }

        if (error) throw error;

        window.fecharModalPerda();
        await window.carregarControlePerdas();

        if (typeof Swal !== 'undefined') {
            Swal.fire({
                icon: 'success',
                title: id ? 'Registro atualizado!' : 'Perda registrada!',
                timer: 1500,
                showConfirmButton: false,
                background: '#1e293b',
                color: '#f8fafc'
            });
        }
    } catch (err) {
        console.error('[Controle de Perdas] Erro ao salvar:', err);
        if (typeof Swal !== 'undefined') {
            Swal.fire({ icon: 'error', title: 'Erro ao salvar', text: err.message, background: '#1e293b', color: '#f8fafc' });
        } else {
            alert('Erro ao salvar: ' + err.message);
        }
    } finally {
        if (btn) {
            btn.disabled = false;
            btn.innerHTML = `<i class="fas fa-save mr-1"></i> Salvar Registro`;
        }
    }
};

window.excluirControlePerda = async function(id) {
    const sb = _getSupabasePerdas();
    if (!sb) return;

    let confirmado = false;
    if (typeof Swal !== 'undefined') {
        const res = await Swal.fire({
            title: 'Excluir registro?',
            text: 'Esta ação não poderá ser desfeita.',
            icon: 'warning',
            showCancelButton: true,
            confirmButtonColor: '#e11d48',
            cancelButtonColor: '#475569',
            confirmButtonText: 'Sim, excluir',
            cancelButtonText: 'Cancelar',
            background: '#1e293b',
            color: '#f8fafc'
        });
        confirmado = res.isConfirmed;
    } else {
        confirmado = confirm('Deseja realmente excluir este registro?');
    }

    if (!confirmado) return;

    try {
        const { error } = await sb.from('logistica_controle_perdas').delete().eq('id', id);
        if (error) throw error;
        await window.carregarControlePerdas();
    } catch (err) {
        console.error('[Controle de Perdas] Erro ao excluir:', err);
        if (typeof Swal !== 'undefined') {
            Swal.fire({ icon: 'error', title: 'Erro ao excluir', text: err.message, background: '#1e293b', color: '#f8fafc' });
        }
    }
};

window.exportarPerdasExcel = function() {
    const lista = window._dadosControlePerdasFiltrados;
    if (!lista.length) {
        if (typeof Swal !== 'undefined') {
            Swal.fire({ icon: 'info', title: 'Sem dados', text: 'Não há registros para exportar.', background: '#1e293b', color: '#f8fafc' });
        }
        return;
    }

    if (typeof XLSX === 'undefined') {
        alert('Biblioteca XLSX não carregada.');
        return;
    }

    const linhas = lista.map(item => ({
        'DATA': item.data ? item.data.split('-').reverse().join('/') : '',
        'TURNO': item.turno || '',
        'CONTROLADOR': item.controlador || '',
        'FROTA': item.frota || '',
        'MOTORISTA': item.motorista || '',
        'TIPO DE PERDA': item.tipo_perda || '',
        'VCC X SRL': item.vcc_x_srl || '',
        'LOCAL': item.local || '',
        'DESCRIÇÃO': item.descricao || '',
        'HORA ÍNICIO': item.hora_inicio ? item.hora_inicio.slice(0, 5) : '',
        'HORA FIM': item.hora_fim ? item.hora_fim.slice(0, 5) : '',
        'TEMPO TOTAL': item.tempo_total || '',
        'OBSERVAÇÕES': item.observacoes || ''
    }));

    const ws = XLSX.utils.json_to_sheet(linhas);
    ws['!cols'] = [
        { wch: 12 }, { wch: 12 }, { wch: 16 }, { wch: 10 }, { wch: 28 },
        { wch: 18 }, { wch: 12 }, { wch: 18 }, { wch: 42 }, { wch: 13 },
        { wch: 13 }, { wch: 14 }, { wch: 30 }
    ];

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Controle de Perdas');
    const dataHoje = new Date().toISOString().split('T')[0];
    XLSX.writeFile(wb, `Controle_de_Perdas_${dataHoje}.xlsx`);
};