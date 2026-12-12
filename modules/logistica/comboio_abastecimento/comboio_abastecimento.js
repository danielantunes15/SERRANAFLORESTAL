// ==================== modules/logistica/comboio_abastecimento/comboio_abastecimento.js ====================

window.comboioState = {
    registros: [],
    frotasGrua: [],
    frotasLeve: [],
    operadores: [],
    comboistas: [],
    todosColaboradores: []
};

window.getComboioDB = function() {
    if (window.supabaseClient) return window.supabaseClient;
    if (typeof db !== 'undefined' && db.supabase) return db.supabase;
    if (typeof supabaseClient !== 'undefined') return supabaseClient;
    if (window._supabase) return window._supabase;
    return null;
};

window.normalizarTextoComboio = function(txt) {
    return String(txt || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .trim();
};

window.initComboioAbastecimento = async function() {
    const hoje = new Date();
    const inicioMes = new Date(hoje.getFullYear(), hoje.getMonth(), 1);
    const fmt = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

    const inpIni = document.getElementById('filtroComboioDataIni');
    const inpFim = document.getElementById('filtroComboioDataFim');
    if (inpIni && !inpIni.value) inpIni.value = fmt(inicioMes);
    if (inpFim && !inpFim.value) inpFim.value = fmt(hoje);

    await Promise.all([
        window.carregarListasAuxiliaresComboio(),
        window.carregarAbastecimentosComboio()
    ]);
};

window.carregarListasAuxiliaresComboio = async function() {
    const client = window.getComboioDB();
    if (!client) return;

    const filialId = (typeof currentUser !== 'undefined' && currentUser && currentUser.filial_id && currentUser.filial_id !== 'CENTRAL')
        ? currentUser.filial_id : null;

    // 1. Carregar Frotas Ativas de frotas_documentos
    try {
        let frotas = [];
        if (typeof db !== 'undefined' && typeof db.getFrotasDocumentos === 'function') {
            frotas = (await db.getFrotasDocumentos()) || [];
        } else {
            let qFrota = client.from('frotas_documentos').select('*');
            if (filialId) qFrota = qFrota.eq('filial_id', filialId);
            const { data } = await qFrota;
            frotas = data || [];
        }

        const ativos = frotas.filter(v => {
            if (filialId && String(v.filial_id) !== String(filialId)) return false;
            if (v.ativo === false) return false;
            if (v.data_fim || v.ultimo_dia_trabalho) return false;
            const sit = (v.status_situacao || '').toUpperCase().trim();
            return sit !== 'INATIVO' && sit !== 'TRANSFERIDO' && sit !== 'DESMOBILIZADO';
        });

        const formatarItem = (v) => {
            const ident = (v.apelido || v.numero_go || '').trim();
            const placa = (v.placa || '').trim();
            const modelo = (v.marca_modelo || '').trim();
            const label = [ident, placa, modelo].filter(Boolean).join(' - ');
            const value = [ident, placa].filter(Boolean).join(' - ').toUpperCase();
            return { value, label: label || value };
        };

        window.comboioState.frotasGrua = ativos
            .filter(v => (v.tipo_veiculo || '').toUpperCase().trim() === 'GRUA')
            .map(formatarItem)
            .sort((a, b) => a.label.localeCompare(b.label, 'pt-BR', { numeric: true }));

        window.comboioState.frotasLeve = ativos
            .filter(v => {
                const tipo = (v.tipo_veiculo || '').toUpperCase().trim();
                return tipo === 'FROTA LEVE' || tipo === 'COMBOIO';
            })
            .map(formatarItem)
            .sort((a, b) => a.label.localeCompare(b.label, 'pt-BR', { numeric: true }));
    } catch (e) {
        console.warn('[Comboio] Aviso ao carregar frotas:', e.message);
    }

    // 2. Carregar Colaboradores Ativos via db.getColaboradores() (mesmo padrão do RH)
    try {
        let colabs = [];
        if (typeof db !== 'undefined' && typeof db.getColaboradores === 'function') {
            colabs = (await db.getColaboradores()) || [];
        } else {
            let q = client.from('colaboradores').select('nome, funcao, status, filial_id');
            if (filialId) q = q.eq('filial_id', filialId);
            const { data } = await q;
            colabs = data || [];
        }

        const ativosRH = colabs.filter(c => {
            if (!c.nome) return false;
            if (filialId && c.filial_id && String(c.filial_id) !== String(filialId)) return false;
            const st = window.normalizarTextoComboio(c.status || 'ativo');
            return st !== 'inativo' && st !== 'desligado' && st !== 'demitido';
        });

        const mapUnicoOrdenado = (lista) => {
            const vistos = new Set();
            return lista
                .filter(c => {
                    const k = window.normalizarTextoComboio(c.nome);
                    if (vistos.has(k)) return false;
                    vistos.add(k);
                    return true;
                })
                .map(c => ({ nome: c.nome.trim(), funcao: (c.funcao || '').trim() }))
                .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
        };

        // Somente quem tem "operador" na função
        window.comboioState.operadores = mapUnicoOrdenado(
            ativosRH.filter(c => window.normalizarTextoComboio(c.funcao).includes('operador'))
        );

        // Somente quem tem "comboio", "comboista" ou "lubrificador" na função
        window.comboioState.comboistas = mapUnicoOrdenado(
            ativosRH.filter(c => {
                const f = window.normalizarTextoComboio(c.funcao);
                return f.includes('comboio') || f.includes('comboista') || f.includes('lubrificador');
            })
        );

        // Lista geral de ativos para o campo Motorista na aba Frota Leve
        window.comboioState.todosColaboradores = mapUnicoOrdenado(ativosRH);
    } catch (e) {
        console.warn('[Comboio] Aviso ao carregar colaboradores do RH:', e.message);
    }
};

window.carregarAbastecimentosComboio = async function() {
    const client = window.getComboioDB();
    const tbody = document.getElementById('tabelaComboioBody');
    if (!client || !tbody) return;

    tbody.innerHTML = `<tr><td colspan="15" class="p-8 text-center text-slate-400"><i class="fas fa-spinner fa-spin mr-2"></i> Carregando...</td></tr>`;

    const dataIni = document.getElementById('filtroComboioDataIni')?.value;
    const dataFim = document.getElementById('filtroComboioDataFim')?.value;

    let query = client
        .from('logistica_abastecimentos_comboio')
        .select('*')
        .order('data_hora', { ascending: false });

    if (typeof currentUser !== 'undefined' && currentUser && currentUser.filial_id && currentUser.filial_id !== 'CENTRAL') {
        query = query.eq('filial_id', currentUser.filial_id);
    }
    if (dataIni) query = query.gte('data_hora', `${dataIni}T00:00:00`);
    if (dataFim) query = query.lte('data_hora', `${dataFim}T23:59:59`);

    const { data, error } = await query;
    if (error) {
        tbody.innerHTML = `<tr><td colspan="15" class="p-8 text-center text-red-400">Erro ao carregar dados: ${error.message}</td></tr>`;
        return;
    }

    window.comboioState.registros = data || [];
    window.renderizarTabelaComboio();
};

window.getRegistrosFiltradosComboio = function() {
    const busca = (document.getElementById('filtroComboioBusca')?.value || '').toLowerCase().trim();
    const cat = document.getElementById('filtroComboioCategoria')?.value || 'TODOS';

    return window.comboioState.registros.filter(r => {
        if (cat !== 'TODOS' && r.categoria !== cat) return false;
        if (!busca) return true;
        return (
            (r.inspection_id || '').toLowerCase().includes(busca) ||
            (r.equipamento || '').toLowerCase().includes(busca) ||
            (r.operador || '').toLowerCase().includes(busca) ||
            (r.comboista || '').toLowerCase().includes(busca)
        );
    });
};

window.renderizarTabelaComboio = function() {
    const tbody = document.getElementById('tabelaComboioBody');
    if (!tbody) return;

    const lista = window.getRegistrosFiltradosComboio();
    window.atualizarKPIsComboio(lista);

    if (!lista.length) {
        tbody.innerHTML = `<tr><td colspan="15" class="p-8 text-center text-slate-400">Nenhum abastecimento encontrado para os filtros selecionados.</td></tr>`;
        return;
    }

    const num = (v, dec = 2) => (v !== null && v !== undefined && v !== '') ? Number(v).toLocaleString('pt-BR', { minimumFractionDigits: dec, maximumFractionDigits: dec }) : '-';

    tbody.innerHTML = lista.map(r => {
        const isGrua = r.categoria === 'GRUA';
        const badgeCat = isGrua
            ? `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30">GRUA</span>`
            : `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-500/20 text-blue-300 border border-blue-500/30">FROTA LEVE</span>`;

        const consumoHtml = isGrua
            ? `<span class="font-bold text-amber-400">${num(r.litros_por_hora)} L/h</span>`
            : `<span class="font-bold text-blue-400">${num(r.km_por_litro)} km/L</span>`;

        const dataFmt = r.data_hora ? new Date(r.data_hora).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '-';
        const linkMapa = (r.latitude && r.longitude)
            ? `<a href="https://www.google.com/maps?q=${r.latitude},${r.longitude}" target="_blank" title="${r.localizacao_texto || ''}" class="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-700 hover:bg-emerald-600 text-emerald-300 hover:text-white text-xs transition"><i class="fas fa-map-marker-alt"></i> Mapa</a>`
            : `<span class="text-slate-500 text-xs">-</span>`;

        return `
            <tr class="hover:bg-slate-700/40 transition">
                <td class="p-3 font-mono text-xs text-emerald-400 font-semibold whitespace-nowrap">${r.inspection_id}</td>
                <td class="p-3 whitespace-nowrap">${badgeCat}</td>
                <td class="p-3 font-bold text-white whitespace-nowrap">${r.equipamento}</td>
                <td class="p-3 text-slate-300 whitespace-nowrap">${dataFmt}</td>
                <td class="p-3 text-right text-slate-300">${isGrua ? num(r.horimetro_inicial, 1) : '-'}</td>
                <td class="p-3 text-right text-slate-300">${isGrua ? num(r.horimetro_final, 1) : '-'}</td>
                <td class="p-3 text-right font-semibold text-amber-300">${isGrua ? num(r.horas_total, 2) : '-'}</td>
                <td class="p-3 text-right text-slate-300">${num(r.hodometro_inicial, 1)}</td>
                <td class="p-3 text-right text-slate-300">${num(r.hodometro_final, 1)}</td>
                <td class="p-3 text-right font-extrabold text-emerald-400">${num(r.litros_abastecidos, 2)} L</td>
                <td class="p-3 text-right whitespace-nowrap">${consumoHtml}</td>
                <td class="p-3 text-slate-200 whitespace-nowrap">${r.operador || '-'}</td>
                <td class="p-3 text-slate-200 whitespace-nowrap">${r.comboista || '-'}</td>
                <td class="p-3 text-center whitespace-nowrap">${linkMapa}</td>
                <td class="p-3 text-center whitespace-nowrap">
                    <div class="flex items-center justify-center gap-1.5">
                        <button onclick="window.editarAbastecimentoComboio(${r.id})" title="Editar" class="p-1.5 rounded-lg bg-slate-700 hover:bg-blue-600 text-slate-200 transition cursor-pointer"><i class="fas fa-edit text-xs"></i></button>
                        <button onclick="window.excluirAbastecimentoComboio(${r.id}, '${r.inspection_id}')" title="Excluir" class="p-1.5 rounded-lg bg-slate-700 hover:bg-red-600 text-slate-200 transition cursor-pointer"><i class="fas fa-trash text-xs"></i></button>
                    </div>
                </td>
            </tr>
        `;
    }).join('');
};

window.atualizarKPIsComboio = function(lista) {
    const totalLitros = lista.reduce((acc, r) => acc + (Number(r.litros_abastecidos) || 0), 0);

    const gruas = lista.filter(r => r.categoria === 'GRUA');
    const litrosGrua = gruas.reduce((acc, r) => acc + (Number(r.litros_abastecidos) || 0), 0);
    const horasGrua = gruas.reduce((acc, r) => acc + (Number(r.horas_total) || 0), 0);
    const mediaGrua = horasGrua > 0 ? (litrosGrua / horasGrua) : 0;

    const leves = lista.filter(r => r.categoria === 'FROTA_LEVE');
    const litrosLeve = leves.reduce((acc, r) => acc + (Number(r.litros_abastecidos) || 0), 0);
    const kmLeve = leves.reduce((acc, r) => acc + (Number(r.km_rodado) || 0), 0);
    const mediaLeve = litrosLeve > 0 ? (kmLeve / litrosLeve) : 0;

    document.getElementById('kpiComboioLitros').textContent = `${totalLitros.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} L`;
    document.getElementById('kpiComboioQtd').textContent = `${lista.length} lançamento(s) no período`;
    document.getElementById('kpiComboioMediaGrua').textContent = `${mediaGrua.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} L/h`;
    document.getElementById('kpiComboioHorasGrua').textContent = `${horasGrua.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} h registradas`;
    document.getElementById('kpiComboioMediaLeve').textContent = `${mediaLeve.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} km/L`;
    document.getElementById('kpiComboioKmLeve').textContent = `${kmLeve.toLocaleString('pt-BR', { maximumFractionDigits: 0 })} km rodados`;

    if (lista.length > 0) {
        const ult = lista[0];
        document.getElementById('kpiComboioUltimo').textContent = `${ult.equipamento} (${Number(ult.litros_abastecidos).toFixed(0)}L)`;
        document.getElementById('kpiComboioUltimoHora').textContent = new Date(ult.data_hora).toLocaleString('pt-BR');
    } else {
        document.getElementById('kpiComboioUltimo').textContent = '--';
        document.getElementById('kpiComboioUltimoHora').textContent = 'Sem registros';
    }
};

window.excluirAbastecimentoComboio = async function(id, inspectionId) {
    const confirm = await Swal.fire({
        title: 'Excluir lançamento?',
        text: `Deseja remover o registro ${inspectionId}?`,
        icon: 'warning',
        showCancelButton: true,
        confirmButtonColor: '#ef4444',
        cancelButtonText: 'Cancelar',
        confirmButtonText: 'Sim, excluir',
        background: '#1e293b',
        color: '#f8fafc'
    });
    if (!confirm.isConfirmed) return;

    const client = window.getComboioDB();
    const { error } = await client.from('logistica_abastecimentos_comboio').delete().eq('id', id);
    if (error) {
        Swal.fire('Erro', error.message, 'error');
        return;
    }
    await window.carregarAbastecimentosComboio();
};

window.exportarComboioExcel = function() {
    const lista = window.getRegistrosFiltradosComboio();
    if (!lista.length) {
        Swal.fire('Atenção', 'Não há dados para exportar.', 'info');
        return;
    }
    const linhas = lista.map(r => ({
        'Inspection ID': r.inspection_id,
        'CATEGORIA': r.categoria === 'GRUA' ? 'GRUA' : 'FROTA LEVE',
        'GRUA / VEÍCULO': r.equipamento,
        'DATA/HORA': r.data_hora ? new Date(r.data_hora).toLocaleString('pt-BR') : '',
        'HORÍMETRO INICIAL': r.horimetro_inicial ?? '',
        'HORÍMETRO FINAL': r.horimetro_final ?? '',
        'HORAS TOTAL': r.horas_total ?? '',
        'HODÔMETRO INICIAL': r.hodometro_inicial ?? '',
        'HODÔMETRO FINAL': r.hodometro_final ?? '',
        'KM RODADO': r.km_rodado ?? '',
        'LITROS ABASTECIDOS': r.litros_abastecidos ?? '',
        'LTS / H MAQ': r.litros_por_hora ?? '',
        'KM / L': r.km_por_litro ?? '',
        'OPERADOR': r.operador || '',
        'COMBOISTA': r.comboista || '',
        'Localização': r.localizacao_texto || ''
    }));

    const ws = XLSX.utils.json_to_sheet(linhas);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Abastecimentos Comboio');
    XLSX.writeFile(wb, `Abastecimento_Comboio_${new Date().toISOString().slice(0, 10)}.xlsx`);
};