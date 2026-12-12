// ==================== modules/logistica/comboio_abastecimento/comboio_abastecimento.js ====================

window.comboioState = {
    registros: [],
    frotasGrua: [],
    frotasLeve: [],
    operadores: [],
    comboistas: [],
    todosColaboradores: []
};

// Regras de normalidade (usadas tanto nos alertas da tabela quanto no bloqueio do formulário)
window.REGRAS_COMBOIO = {
    GRUA: {
        horasMin: 0.1,
        horasMax: 60,
        litrosMin: 10,
        litrosMax: 500,
        consumoMin: 5,   // L/h
        consumoMax: 25   // L/h
    },
    FROTA_LEVE: {
        kmMin: 1,
        kmMax: 1500,
        litrosMin: 2,
        litrosMax: 150,
        consumoMin: 3,   // km/L
        consumoMax: 25   // km/L
    }
};

window.analisarAnomaliaComboio = function(r) {
    const erros = [];
    const cat = r.categoria || 'GRUA';
    const litros = Number(r.litros_abastecidos);

    if (cat === 'GRUA') {
        const reg = window.REGRAS_COMBOIO.GRUA;
        const hIni = Number(r.horimetro_inicial);
        const hFim = Number(r.horimetro_final);
        const horas = Number(r.horas_total);
        const ltsH = Number(r.litros_por_hora);

        if (!isNaN(hIni) && !isNaN(hFim) && hFim <= hIni) {
            erros.push(`Horímetro Final (${hFim}) menor ou igual ao Inicial (${hIni})`);
        } else if (horas > reg.horasMax) {
            erros.push(`Horas trabalhadas muito altas (${horas.toFixed(1)}h > ${reg.horasMax}h)`);
        }

        if (isNaN(litros) || litros < reg.litrosMin || litros > reg.litrosMax) {
            erros.push(`Volume fora do padrão (${isNaN(litros) ? 0 : litros.toFixed(1)}L — esperado ${reg.litrosMin}L a ${reg.litrosMax}L)`);
        }

        if (horas > 0 && litros > 0) {
            const cons = !isNaN(ltsH) && ltsH > 0 ? ltsH : (litros / horas);
            if (cons < reg.consumoMin || cons > reg.consumoMax) {
                erros.push(`Consumo incomum (${cons.toFixed(2)} L/h — esperado ${reg.consumoMin} a ${reg.consumoMax} L/h)`);
            }
        }
    } else {
        const reg = window.REGRAS_COMBOIO.FROTA_LEVE;
        const kmIni = Number(r.hodometro_inicial);
        const kmFim = Number(r.hodometro_final);
        const kmRod = Number(r.km_rodado);
        const kmL = Number(r.km_por_litro);

        if (!isNaN(kmIni) && !isNaN(kmFim) && kmFim <= kmIni) {
            erros.push(`Km Final (${kmFim}) menor ou igual ao Inicial (${kmIni})`);
        } else if (kmRod > reg.kmMax) {
            erros.push(`Km rodado muito alto (${kmRod.toFixed(0)} km > ${reg.kmMax} km)`);
        }

        if (isNaN(litros) || litros < reg.litrosMin || litros > reg.litrosMax) {
            erros.push(`Volume fora do padrão (${isNaN(litros) ? 0 : litros.toFixed(1)}L — esperado ${reg.litrosMin}L a ${reg.litrosMax}L)`);
        }

        if (kmRod > 0 && litros > 0) {
            const cons = !isNaN(kmL) && kmL > 0 ? kmL : (kmRod / litros);
            if (cons < reg.consumoMin || cons > reg.consumoMax) {
                erros.push(`Consumo incomum (${cons.toFixed(2)} km/L — esperado ${reg.consumoMin} a ${reg.consumoMax} km/L)`);
            }
        }
    }

    return erros;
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

        // Evita duplicar "GSR0003 - GSR0003" quando apelido e placa são iguais
        const formatarItem = (v) => {
            const ident = (v.apelido || v.numero_go || '').trim().toUpperCase();
            const placa = (v.placa || '').trim().toUpperCase();
            const modelo = (v.marca_modelo || '').trim();

            const partesVal = [];
            if (ident) partesVal.push(ident);
            if (placa && placa !== ident) partesVal.push(placa);
            const value = partesVal.join(' - ');

            const partesLabel = [...partesVal];
            if (modelo) partesLabel.push(modelo);
            return { value, label: partesLabel.join(' - ') || value };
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

    // 2. Carregar Colaboradores Ativos via db.getColaboradores()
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

        window.comboioState.operadores = mapUnicoOrdenado(
            ativosRH.filter(c => window.normalizarTextoComboio(c.funcao).includes('operador'))
        );

        window.comboioState.comboistas = mapUnicoOrdenado(
            ativosRH.filter(c => {
                const f = window.normalizarTextoComboio(c.funcao);
                return f.includes('comboio') || f.includes('comboista') || f.includes('lubrificador');
            })
        );

        window.comboioState.todosColaboradores = mapUnicoOrdenado(ativosRH);
    } catch (e) {
        console.warn('[Comboio] Aviso ao carregar colaboradores do RH:', e.message);
    }
};

window.carregarAbastecimentosComboio = async function() {
    const client = window.getComboioDB();
    const tbody = document.getElementById('tabelaComboioBody');
    if (!client || !tbody) return;

    tbody.innerHTML = `<tr><td colspan="8" class="p-8 text-center text-slate-400"><i class="fas fa-spinner fa-spin mr-2"></i> Carregando...</td></tr>`;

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
        tbody.innerHTML = `<tr><td colspan="8" class="p-8 text-center text-red-400">Erro ao carregar dados: ${error.message}</td></tr>`;
        return;
    }

    window.comboioState.registros = (data || []).map(r => ({
        ...r,
        _anomalias: window.analisarAnomaliaComboio(r)
    }));
    window.renderizarTabelaComboio();
};

window.filtrarApenasAnomaliasComboio = function() {
    const sel = document.getElementById('filtroComboioStatus');
    if (!sel) return;
    sel.value = sel.value === 'ANOMALIA' ? 'TODOS' : 'ANOMALIA';
    window.renderizarTabelaComboio();
};

window.getRegistrosFiltradosComboio = function() {
    const busca = (document.getElementById('filtroComboioBusca')?.value || '').toLowerCase().trim();
    const cat = document.getElementById('filtroComboioCategoria')?.value || 'TODOS';
    const st = document.getElementById('filtroComboioStatus')?.value || 'TODOS';

    return window.comboioState.registros.filter(r => {
        if (cat !== 'TODOS' && r.categoria !== cat) return false;
        const temAnomalia = (r._anomalias || []).length > 0;
        if (st === 'ANOMALIA' && !temAnomalia) return false;
        if (st === 'NORMAL' && temAnomalia) return false;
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
        tbody.innerHTML = `<tr><td colspan="8" class="p-8 text-center text-slate-400">Nenhum abastecimento encontrado para os filtros selecionados.</td></tr>`;
        return;
    }

    const num = (v, dec = 1) => (v !== null && v !== undefined && v !== '') ? Number(v).toLocaleString('pt-BR', { minimumFractionDigits: dec, maximumFractionDigits: dec }) : '-';

    tbody.innerHTML = lista.map(r => {
        const isGrua = r.categoria === 'GRUA';
        const anomalias = r._anomalias || [];
        const temAnomalia = anomalias.length > 0;

        const badgeCat = isGrua
            ? `<span class="px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30">GRUA</span>`
            : `<span class="px-1.5 py-0.5 rounded text-[10px] font-bold bg-blue-500/20 text-blue-300 border border-blue-500/30">LEVE</span>`;

        const dt = r.data_hora ? new Date(r.data_hora) : null;
        const dataStr = dt ? dt.toLocaleDateString('pt-BR') : '-';
        const horaStr = dt ? dt.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '';

        const colHorimetro = isGrua
            ? `<div class="text-slate-300 font-mono">${num(r.horimetro_inicial, 1)} <span class="text-slate-500">→</span> ${num(r.horimetro_final, 1)}</div>
               <div class="text-[11px] font-bold ${Number(r.horas_total) <= 0 ? 'text-red-400' : 'text-amber-300'}">${num(r.horas_total, 2)} h</div>`
            : `<span class="text-slate-500">-</span>`;

        const colHodometro = `<div class="text-slate-300 font-mono">${num(r.hodometro_inicial, 1)} <span class="text-slate-500">→</span> ${num(r.hodometro_final, 1)}</div>`
            + (!isGrua ? `<div class="text-[11px] font-bold text-blue-300">${num(r.km_rodado, 1)} km</div>` : '');

        const consumoTxt = isGrua
            ? `<span class="text-[11px] font-bold ${temAnomalia ? 'text-red-400' : 'text-amber-400'}">${num(r.litros_por_hora, 2)} L/h</span>`
            : `<span class="text-[11px] font-bold ${temAnomalia ? 'text-red-400' : 'text-blue-400'}">${num(r.km_por_litro, 2)} km/L</span>`;

        const statusHtml = temAnomalia
            ? `<div class="inline-flex flex-col items-center gap-1" title="${anomalias.join(' | ').replace(/"/g, '&quot;')}">
                 <span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-500/20 text-red-300 border border-red-500/40 whitespace-nowrap">
                     <i class="fas fa-exclamation-triangle mr-1"></i>Anomalia
                 </span>
                 <span class="text-[10px] text-red-300/90 max-w-[160px] truncate">${anomalias[0]}</span>
               </div>`
            : `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                 <i class="fas fa-check mr-1"></i>Normal
               </span>`;

        const btnMapa = (r.latitude && r.longitude)
            ? `<a href="https://www.google.com/maps?q=${r.latitude},${r.longitude}" target="_blank" title="Abrir no Google Maps (${r.localizacao_texto || ''})" class="p-1.5 rounded-lg bg-slate-700 hover:bg-emerald-600 text-emerald-300 hover:text-white transition"><i class="fas fa-map-marker-alt text-xs"></i></a>`
            : '';

        return `
            <tr class="${temAnomalia ? 'bg-red-950/25 hover:bg-red-950/40 border-l-2 border-l-red-500' : 'hover:bg-slate-700/40'} transition">
                <td class="p-3">
                    <div class="flex items-center gap-1.5">
                        ${badgeCat}
                        <span class="font-bold text-white">${r.equipamento}</span>
                    </div>
                    <div class="font-mono text-[11px] text-emerald-400/90 mt-0.5">${r.inspection_id}</div>
                </td>
                <td class="p-3 whitespace-nowrap">
                    <div class="text-slate-200 font-semibold">${dataStr}</div>
                    <div class="text-[11px] text-slate-400">${horaStr}</div>
                </td>
                <td class="p-3 whitespace-nowrap">${colHorimetro}</td>
                <td class="p-3 whitespace-nowrap">${colHodometro}</td>
                <td class="p-3 text-right whitespace-nowrap">
                    <div class="font-extrabold text-emerald-400 text-sm">${num(r.litros_abastecidos, 1)} L</div>
                    <div>${consumoTxt}</div>
                </td>
                <td class="p-3 max-w-[200px]">
                    <div class="text-slate-100 font-semibold truncate" title="Operador/Motorista: ${r.operador || '-'}">
                        <i class="fas fa-user text-slate-400 mr-1 text-[10px]"></i>${r.operador || '-'}
                    </div>
                    <div class="text-[11px] text-slate-400 truncate mt-0.5" title="Comboista: ${r.comboista || '-'}">
                        <i class="fas fa-gas-pump text-emerald-400/70 mr-1 text-[10px]"></i>${r.comboista || '-'}
                    </div>
                </td>
                <td class="p-3 text-center">${statusHtml}</td>
                <td class="p-3 text-center whitespace-nowrap">
                    <div class="flex items-center justify-center gap-1">
                        ${btnMapa}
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
    const totalAnomalias = lista.filter(r => (r._anomalias || []).length > 0).length;

    // Para a média, considera apenas registros com horas/km válidos (> 0 e dentro de limite razoável)
    const gruasValidas = lista.filter(r => r.categoria === 'GRUA' && Number(r.horas_total) > 0 && Number(r.horas_total) <= 60);
    const litrosGrua = gruasValidas.reduce((acc, r) => acc + (Number(r.litros_abastecidos) || 0), 0);
    const horasGrua = gruasValidas.reduce((acc, r) => acc + (Number(r.horas_total) || 0), 0);
    const mediaGrua = horasGrua > 0 ? (litrosGrua / horasGrua) : 0;

    const levesValidas = lista.filter(r => r.categoria === 'FROTA_LEVE' && Number(r.km_rodado) > 0 && Number(r.km_rodado) <= 1500);
    const litrosLeve = levesValidas.reduce((acc, r) => acc + (Number(r.litros_abastecidos) || 0), 0);
    const kmLeve = levesValidas.reduce((acc, r) => acc + (Number(r.km_rodado) || 0), 0);
    const mediaLeve = litrosLeve > 0 ? (kmLeve / litrosLeve) : 0;

    document.getElementById('kpiComboioLitros').textContent = `${totalLitros.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} L`;
    document.getElementById('kpiComboioQtd').textContent = `${lista.length} lançamento(s)`;
    document.getElementById('kpiComboioMediaGrua').textContent = `${mediaGrua.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} L/h`;
    document.getElementById('kpiComboioHorasGrua').textContent = `${horasGrua.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} h válidas`;
    document.getElementById('kpiComboioMediaLeve').textContent = `${mediaLeve.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} km/L`;
    document.getElementById('kpiComboioKmLeve').textContent = `${kmLeve.toLocaleString('pt-BR', { maximumFractionDigits: 0 })} km rodados`;
    document.getElementById('kpiComboioAnomalias').textContent = totalAnomalias;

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
        'Localização': r.localizacao_texto || '',
        'STATUS': (r._anomalias || []).length > 0 ? `ANOMALIA: ${r._anomalias.join(' | ')}` : 'NORMAL'
    }));

    const ws = XLSX.utils.json_to_sheet(linhas);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Abastecimentos Comboio');
    XLSX.writeFile(wb, `Abastecimento_Comboio_${new Date().toISOString().slice(0, 10)}.xlsx`);
};