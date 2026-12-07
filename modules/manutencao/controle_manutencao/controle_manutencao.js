// ==================== modules/manutencao/controle_manutencao/controle_manutencao.js ====================

window.veiculosRevisaoDb = [];
window.veiculosRevisaoFiltrados = [];
window.abaAtivaManutencao = 'lista';
window.paradasProgramadas = []; 
window.kmIntervaloFilial = 40000;
window.horimetroIntervaloFilial = 500;
window.diasIntervaloEletroFilial = 90;
window.diasIntervaloEletroComboioFilial = 180;

window.obterFilialUsuarioLogadoRev = function() {
    return (window.currentUser && window.currentUser.filial_id && window.currentUser.filial_id !== 'CENTRAL') 
        ? parseInt(window.currentUser.filial_id) : null;
};

// Função global de formatação para evitar o erro de minutos cortados (ex: 11:1)
window.formatarDataHoraCerta = function(isoString) {
    if (!isoString) return '';
    const d = new Date(isoString);
    return d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
};

function _normalizarPlacaRev(valor) {
    return String(valor || '').toUpperCase().replace(/[^A-Z0-9]/g, '').trim();
}

function _normalizarTextoRev(valor) {
    return String(valor || '').trim().toUpperCase();
}

function _removerAcentosRev(valor) {
    return _normalizarTextoRev(valor).normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function _mapearCategoriaRev(tipoVeiculo) {
    const t = _removerAcentosRev(tipoVeiculo);
    if (!t) return 'OUTROS';
    if (t.includes('CAVALO')) return 'CAVALO';
    if (t.includes('GRUA')) return 'GRUA';
    if (t.includes('PRANCHA')) return 'PRANCHA';
    if (t.includes('COMBOIO')) return 'COMBOIO';
    if (t.includes('SEMI') || t.includes('REBOQUE') || t.includes('CARRETA') || t.includes('TRITREM') || t.includes('BITREM') || t.includes('RODOTREM')) {
        return 'SEMIRREBOQUE';
    }
    return _normalizarTextoRev(tipoVeiculo);
}

// Busca unificada nas novas tabelas: frotas_documentos + frota_engates + frota_carretas_unificadas
async function _carregarFrotasBaseManutencao(filialId) {
    let queryDocs = window.supabaseClient.from('frotas_documentos').select('*');
    let queryEngates = window.supabaseClient.from('frota_engates').select('*').eq('status', 'ENGATADO');
    let queryUnificadas = window.supabaseClient.from('frota_carretas_unificadas').select('*');

    if (filialId !== null && filialId !== undefined) {
        queryDocs = queryDocs.eq('filial_id', filialId);
        queryEngates = queryEngates.eq('filial_id', filialId);
        queryUnificadas = queryUnificadas.eq('filial_id', filialId);
    }

    const [resDocs, resEngates, resUnificadas] = await Promise.all([
        queryDocs,
        queryEngates,
        queryUnificadas
    ]);

    if (resDocs.error) throw resDocs.error;
    if (resEngates.error) throw resEngates.error;
    if (resUnificadas.error) throw resUnificadas.error;

    const docs = resDocs.data || [];
    const engates = resEngates.data || [];
    const unificadas = resUnificadas.data || [];

    const mapaEngatesPorPlaca = new Map();
    const unificadasEngatadasSet = new Set();
    const gosEngatadosSet = new Set();

    engates.forEach(eng => {
        const p = _normalizarPlacaRev(eng.cavalo_placa);
        if (p) mapaEngatesPorPlaca.set(p, eng);
        if (eng.carreta_unificada_id) unificadasEngatadasSet.add(String(eng.carreta_unificada_id));
        const goNorm = _normalizarTextoRev(eng.numero_go);
        if (goNorm) gosEngatadosSet.add(goNorm);
    });

    const listaBase = [];

    // 1. Veículos de frotas_documentos (Cavalos, Gruas, Comboios, Pranchas)
    docs.forEach(doc => {
        if (doc.ativo === false) return;
        const stOp = _normalizarTextoRev(doc.status_operacional || 'ATIVO');
        if (stOp === 'INATIVO') return;

        const cat = _mapearCategoriaRev(doc.tipo_veiculo);
        if (cat === 'SEMIRREBOQUE') return; // Semirreboques entram via engate ou carreta unificada

        const identPrincipal = _normalizarPlacaRev(doc.placa)
            || _normalizarTextoRev(doc.numero_go)
            || _normalizarTextoRev(doc.apelido);
        if (!identPrincipal) return;

        if (cat === 'CAVALO') {
            const eng = mapaEngatesPorPlaca.get(identPrincipal) || null;
            listaBase.push({
                id: doc.id,
                cavalo: identPrincipal,
                numero_frota: _normalizarTextoRev(doc.apelido) || identPrincipal,
                categoria: 'TRITREM',
                status: stOp === 'RESERVA' ? 'Reserva' : 'Ativo',
                go: eng && eng.numero_go ? _normalizarTextoRev(eng.numero_go) : '',
                carreta1: eng && eng.compartimento_1 ? _normalizarPlacaRev(eng.compartimento_1) : '',
                carreta2: eng && eng.compartimento_2 ? _normalizarPlacaRev(eng.compartimento_2) : '',
                carreta3: eng && eng.compartimento_3 ? _normalizarPlacaRev(eng.compartimento_3) : '',
                filial_id: doc.filial_id
            });
            return;
        }

        if (cat === 'GRUA' || cat === 'PRANCHA' || cat === 'COMBOIO') {
            const identGo = _normalizarTextoRev(doc.numero_go || doc.apelido);
            listaBase.push({
                id: doc.id,
                cavalo: identPrincipal,
                numero_frota: _normalizarTextoRev(doc.apelido || doc.numero_go) || identPrincipal,
                categoria: cat,
                status: stOp === 'RESERVA' ? 'Reserva' : 'Ativo',
                go: (cat === 'GRUA' || cat === 'PRANCHA') ? identGo : '',
                carreta1: '',
                carreta2: '',
                carreta3: '',
                filial_id: doc.filial_id
            });
        }
    });

    // 2. Carretas Unificadas (GO / RMT) livres (não engatadas em nenhum cavalo)
    unificadas.forEach(u => {
        if (u.ativo === false) return;
        const stOp = _normalizarTextoRev(u.status_operacional || 'ATIVO');
        if (stOp === 'INATIVO') return;

        const numGo = _normalizarTextoRev(u.numero_go);
        if (!numGo) return;
        if (unificadasEngatadasSet.has(String(u.id)) || gosEngatadosSet.has(numGo)) return;

        listaBase.push({
            id: `UNIF_${u.id}`,
            cavalo: numGo,
            numero_frota: numGo,
            categoria: 'CARRETA',
            status: stOp === 'RESERVA' ? 'Reserva' : 'Ativo',
            go: numGo,
            carreta1: u.placa_1 ? _normalizarPlacaRev(u.placa_1) : '',
            carreta2: u.placa_2 ? _normalizarPlacaRev(u.placa_2) : '',
            carreta3: u.placa_3 ? _normalizarPlacaRev(u.placa_3) : '',
            filial_id: u.filial_id
        });
    });

    return listaBase;
}

// ======================= PARÂMETROS DE INTERVALOS POR FILIAL =======================
window.carregarParametrosKmFilial = async function() {
    const filialId = window.obterFilialUsuarioLogadoRev() || 0;
    try {
        const { data, error } = await window.supabaseClient
            .from('manutencao_parametros_revisao')
            .select('km_intervalo, horimetro_intervalo, dias_inspecao_eletro, dias_inspecao_eletro_comboio')
            .eq('filial_id', filialId)
            .maybeSingle();

        if (!error && data) {
            window.kmIntervaloFilial = parseInt(data.km_intervalo) || 40000;
            window.horimetroIntervaloFilial = parseInt(data.horimetro_intervalo) || 500;
            window.diasIntervaloEletroFilial = parseInt(data.dias_inspecao_eletro) || 90;
            window.diasIntervaloEletroComboioFilial = parseInt(data.dias_inspecao_eletro_comboio) || 180;
        } else {
            window.kmIntervaloFilial = 40000;
            window.horimetroIntervaloFilial = 500;
            window.diasIntervaloEletroFilial = 90;
            window.diasIntervaloEletroComboioFilial = 180;
        }
    } catch (e) {
        console.error("Erro ao carregar parâmetros de revisão da filial:", e);
        window.kmIntervaloFilial = 40000;
        window.horimetroIntervaloFilial = 500;
        window.diasIntervaloEletroFilial = 90;
        window.diasIntervaloEletroComboioFilial = 180;
    }
};

window.abrirModalParametrosKm = async function() {
    await window.carregarParametrosKmFilial();
    const inputKm = document.getElementById('inputConfigKmIntervalo');
    const inputHorimetro = document.getElementById('inputConfigHorimetroIntervalo');
    const inputDiasEletro = document.getElementById('inputConfigDiasEletroIntervalo');
    const inputDiasEletroComboio = document.getElementById('inputConfigDiasEletroComboioIntervalo');
    
    if (inputKm) inputKm.value = window.kmIntervaloFilial;
    if (inputHorimetro) inputHorimetro.value = window.horimetroIntervaloFilial;
    if (inputDiasEletro) inputDiasEletro.value = window.diasIntervaloEletroFilial;
    if (inputDiasEletroComboio) inputDiasEletroComboio.value = window.diasIntervaloEletroComboioFilial;

    document.getElementById('modalParametrosKm').classList.add('show');
};

window.fecharModalParametrosKm = function() {
    document.getElementById('modalParametrosKm').classList.remove('show');
};

window.salvarParametrosKm = async function() {
    const kmVal = parseInt(document.getElementById('inputConfigKmIntervalo').value);
    const horimetroVal = parseInt(document.getElementById('inputConfigHorimetroIntervalo').value) || 500;
    const diasEletroVal = parseInt(document.getElementById('inputConfigDiasEletroIntervalo')?.value) || 90;
    const diasEletroComboioVal = parseInt(document.getElementById('inputConfigDiasEletroComboioIntervalo')?.value) || 180;
    const filialId = window.obterFilialUsuarioLogadoRev() || 0;

    if (isNaN(kmVal) || kmVal <= 0) {
        return alert("Informe uma quilometragem válida maior que zero.");
    }

    try {
        const { data: check } = await window.supabaseClient
            .from('manutencao_parametros_revisao')
            .select('id')
            .eq('filial_id', filialId)
            .maybeSingle();

        if (check && check.id) {
            const { error } = await window.supabaseClient
                .from('manutencao_parametros_revisao')
                .update({
                    km_intervalo: kmVal,
                    horimetro_intervalo: horimetroVal,
                    dias_inspecao_eletro: diasEletroVal,
                    dias_inspecao_eletro_comboio: diasEletroComboioVal,
                    updated_at: new Date().toISOString()
                })
                .eq('id', check.id);
            if (error) throw error;
        } else {
            const { error } = await window.supabaseClient
                .from('manutencao_parametros_revisao')
                .insert([{
                    filial_id: filialId,
                    km_intervalo: kmVal,
                    horimetro_intervalo: horimetroVal,
                    dias_inspecao_eletro: diasEletroVal,
                    dias_inspecao_eletro_comboio: diasEletroComboioVal
                }]);
            if (error) throw error;
        }

        window.kmIntervaloFilial = kmVal;
        window.horimetroIntervaloFilial = horimetroVal;
        window.diasIntervaloEletroFilial = diasEletroVal;
        window.diasIntervaloEletroComboioFilial = diasEletroComboioVal;

        alert("Intervalos de revisão salvos com sucesso para esta filial!");
        window.fecharModalParametrosKm();
    } catch (e) {
        console.error("Erro ao salvar parâmetros de KM:", e);
        alert("Erro ao salvar os parâmetros no banco de dados. Verifique se a tabela foi atualizada com a nova coluna.");
    }
};

window.initControleManutencao = async function() {
    console.log("Módulo Central de Manutenção Inicializado.");
    const elPlaca = document.getElementById('filtroPlacaRevisao');
    const elStatus = document.getElementById('filtroStatusRevisao');
    if (elPlaca) elPlaca.value = '';
    if (elStatus) elStatus.value = '';

    await window.carregarParametrosKmFilial();
    await window.carregarVeiculosManutencao(true);
};

window.carregarVeiculosManutencao = async function(forcarSincronizacao = false) {
    const filialId = window.obterFilialUsuarioLogadoRev();
    
    try {
        const tbodyCavalos = document.getElementById('tbControleRevisoesCavalos');
        const tbodyCarretas = document.getElementById('tbControleRevisoesCarretas');
        if (tbodyCavalos) tbodyCavalos.innerHTML = `<tr><td colspan="7" style="text-align:center;"><i class="fas fa-spinner fa-spin"></i> Sincronizando dados e montando inteligência...</td></tr>`;
        if (tbodyCarretas) tbodyCarretas.innerHTML = `<tr><td colspan="7" style="text-align:center;"><i class="fas fa-spinner fa-spin"></i> Sincronizando dados e montando inteligência...</td></tr>`;

        await window.carregarParametrosKmFilial();

        if (forcarSincronizacao) {
            await window.sincronizarComPlanilhaGoogle();
        }

        let queryParadas = window.supabaseClient.from('manutencao_paradas_programadas').select('*').eq('status', 'Pendente');
        if (filialId !== null) queryParadas = queryParadas.eq('filial_id', filialId);

        let queryRevisoes = window.supabaseClient.from('manutencao_revisoes').select('*');
        if (filialId !== null) queryRevisoes = queryRevisoes.eq('filial_id', filialId);

        const [resParadas, veiculosFiltrados, resRevisoes] = await Promise.all([
            queryParadas,
            _carregarFrotasBaseManutencao(filialId),
            queryRevisoes
        ]);

        if (resRevisoes.error) throw resRevisoes.error;

        window.paradasProgramadas = resParadas.data || [];
        const revisoes = resRevisoes.data || [];

        const revisoesMap = new Map();
        revisoes.forEach(r => {
            if (r.placa) revisoesMap.set(_normalizarTextoRev(r.placa), r);
            if (r.numero_frota) revisoesMap.set(_normalizarTextoRev(r.numero_frota), r);
        });

        window.veiculosRevisaoDb = [];

        const montarObjetoVeiculo = (idUnico, frotaOriginal, rev, placaBase, frotaBase, tipoReal, compartimentosArr, tipoSplit, chaveBuscaDb) => {
            let kmAtual = parseInt(rev.km_atual) || 0;
            let kmUltima = parseInt(rev.km_ultima_revisao) || 0;
            let kmProxima = parseInt(rev.km_proxima_revisao) || 0;
            
            let scoreRisco = 0;
            let distTotal = kmProxima - kmUltima;
            let distPercorrida = kmAtual - kmUltima;
            if (distTotal > 0) {
                scoreRisco = Math.round((distPercorrida / distTotal) * 100);
            }
            if (kmProxima === 0) scoreRisco = -1;

            let prevDias = null;
            let isGrua = tipoReal.includes('GRUA');
            if (kmProxima > kmAtual) {
                let rest = kmProxima - kmAtual;
                prevDias = Math.round(rest / (isGrua ? 15 : 300));
            } else if (kmProxima > 0) {
                prevDias = 0; 
            }

            return {
                id: idUnico,
                id_original: frotaOriginal.id,
                placa: placaBase,
                numero_frota: frotaBase,
                go: frotaOriginal.go || '',
                tipo: tipoReal,
                compartimentos: compartimentosArr.length > 0 ? compartimentosArr.join(' / ') : '',
                data_ultima_revisao: rev.data_ultima_revisao || null,
                km_atual: kmAtual,
                km_ultima_revisao: kmUltima,
                km_proxima_revisao: kmProxima,
                score_risco: scoreRisco,
                previsao_dias: prevDias,
                detalhes_ultima_revisao: rev.detalhes_ultima_revisao || '',
                data_inspecao: rev.data_inspecao || null,
                data_proxima_inspecao: rev.data_proxima_inspecao || null,
                data_revisao_eletromecanica: rev.data_revisao_eletromecanica || null,
                data_inspecao_eletromecanica: rev.data_inspecao_eletromecanica || null,
                quantidade_revisoes: parseInt(rev.quantidade_revisoes) || 0,
                tipo_split: tipoSplit,
                chave_busca_db: chaveBuscaDb
            };
        };

        veiculosFiltrados.forEach(frota => {
            const cat = String(frota.categoria || '').toUpperCase();
            
            if (cat.includes('TRITREM')) {
                // 1) Cavalo do TRITREM (Motor) - Chave própria baseada na placa do cavalo
                const placaCavalo = frota.cavalo || 'N/A';
                const frotaCavalo = frota.numero_frota || 'N/A';
                const revCavalo = revisoesMap.get(_normalizarTextoRev(placaCavalo)) || revisoesMap.get(_normalizarTextoRev(frotaCavalo)) || {};
                
                window.veiculosRevisaoDb.push(montarObjetoVeiculo(
                    frota.id + '_C', frota, revCavalo, placaCavalo, frotaCavalo, 'TRITREM', [], 'cavalo', placaCavalo
                ));
                
                // 2) Conjunto GO (Carretas) - Chave independente baseada no Nº GO para não misturar com o cavalo
                const numGO = frota.go || 'N/A';
                if (numGO !== 'N/A' && numGO !== '') {
                    const chaveGOClean = `GO_${numGO}`;
                    const revGO = revisoesMap.get(_normalizarTextoRev(chaveGOClean)) || revisoesMap.get(_normalizarTextoRev(numGO)) || {};
                    
                    let compGO = [];
                    if (frota.carreta1) compGO.push(frota.carreta1);
                    if (frota.carreta2) compGO.push(frota.carreta2);
                    if (frota.carreta3) compGO.push(frota.carreta3);
                    
                    window.veiculosRevisaoDb.push(montarObjetoVeiculo(
                        frota.id + '_G', frota, revGO, numGO, numGO, 'CARRETA', compGO, 'go', chaveGOClean
                    ));
                }
            } else if (cat.includes('CARRETA')) {
                const numGO = frota.go || frota.cavalo || 'N/A';
                const chaveGOClean = `GO_${numGO}`;
                const revGO = revisoesMap.get(_normalizarTextoRev(chaveGOClean)) || revisoesMap.get(_normalizarTextoRev(numGO)) || {};

                let compGO = [];
                if (frota.carreta1) compGO.push(frota.carreta1);
                if (frota.carreta2) compGO.push(frota.carreta2);
                if (frota.carreta3) compGO.push(frota.carreta3);

                window.veiculosRevisaoDb.push(montarObjetoVeiculo(
                    frota.id, frota, revGO, numGO, numGO, 'CARRETA', compGO, 'go', chaveGOClean
                ));
            } else {
                // Lógica normal para as demais categorias (GRUA, COMBOIO, PRANCHA)
                const placaPrincipal = frota.cavalo || frota.go || 'N/A';
                const frotaNum = frota.numero_frota || frota.go || 'N/A';
                const rev = revisoesMap.get(_normalizarTextoRev(placaPrincipal)) || revisoesMap.get(_normalizarTextoRev(frotaNum)) || {};
                
                let compartimentos = [];
                if (frota.carreta1) compartimentos.push(frota.carreta1);
                if (frota.carreta2) compartimentos.push(frota.carreta2);
                if (frota.carreta3) compartimentos.push(frota.carreta3);
                
                window.veiculosRevisaoDb.push(montarObjetoVeiculo(
                    frota.id, frota, rev, placaPrincipal, frotaNum, cat, compartimentos, 'normal', placaPrincipal
                ));
            }
        });

        window.filtrarRevisoesManutencao();
    } catch (e) {
        console.error("Erro ao carregar:", e);
        const tbodyCavalos = document.getElementById('tbControleRevisoesCavalos');
        const tbodyCarretas = document.getElementById('tbControleRevisoesCarretas');
        if (tbodyCavalos) tbodyCavalos.innerHTML = `<tr><td colspan="7" style="text-align:center; color: #ef4444;"><i class="fas fa-exclamation-triangle"></i> Erro ao buscar dados. Tente novamente.</td></tr>`;
        if (tbodyCarretas) tbodyCarretas.innerHTML = `<tr><td colspan="7" style="text-align:center; color: #ef4444;"><i class="fas fa-exclamation-triangle"></i> Erro ao buscar dados. Tente novamente.</td></tr>`;
    }
};

window.determinarStatusRevisao = function(v) {
    if (v.score_risco === -1) return { status: 'Não Configurado', cor: '#94a3b8', bg: 'rgba(148, 163, 184, 0.1)', icon: 'fas fa-question-circle', classStatus: '' };
    if (v.score_risco >= 100) return { status: 'Atrasada', cor: '#ef4444', bg: 'rgba(239, 68, 68, 0.1)', icon: 'fas fa-times-circle', classStatus: 'critical' };
    if (v.score_risco >= 85) return { status: 'Atenção', cor: '#f59e0b', bg: 'rgba(245, 158, 11, 0.1)', icon: 'fas fa-exclamation-triangle', classStatus: 'warning' };
    return { status: 'Em Dia', cor: '#10b981', bg: 'rgba(16, 185, 129, 0.1)', icon: 'fas fa-check-circle', classStatus: 'good' };
};

window.filtrarRevisoesManutencao = function() {
    const termo = (document.getElementById('filtroPlacaRevisao')?.value || '').toLowerCase().trim();
    const statusDesejado = document.getElementById('filtroStatusRevisao')?.value || '';
    const categoriaDesejada = document.getElementById('filtroCategoriaRevisao')?.value || 'TODAS';

    window.veiculosRevisaoFiltrados = window.veiculosRevisaoDb.filter(v => {
        const matchBusca = (v.placa && v.placa.toLowerCase().includes(termo)) || 
                           (v.numero_frota && v.numero_frota.toLowerCase().includes(termo)) ||
                           (v.compartimentos && v.compartimentos.toLowerCase().includes(termo)) ||
                           (v.go && v.go.toLowerCase().includes(termo));
        
        const infoStatus = window.determinarStatusRevisao(v);
        const matchStatus = statusDesejado === '' || infoStatus.status === statusDesejado;
        const matchCategoria = categoriaDesejada === 'TODAS' || (v.tipo && v.tipo.toUpperCase().includes(categoriaDesejada));

        return matchBusca && matchStatus && matchCategoria;
    });

    window.renderizarControleManutencao();
};

window.gerarBadgeStatusVeiculo = function(placa) {
    const parada = window.mapParadas ? window.mapParadas.get(placa) : null;
    
    let btnAcao = '';
    if (parada) {
        const dataFmt = window.formatarDataHoraCerta(parada.data_programada);
        btnAcao = `<button class="btn-primary-blue input-compacto" style="margin-top: 6px; width: 100%; border-radius: 6px;" onclick="window.abrirModalParadasProgramadas()"><i class="fas fa-clock"></i> Parada: ${dataFmt}</button>`;
    } else {
        btnAcao = `<button class="btn-secondary-dark input-compacto" style="margin-top: 6px; width: 100%; border-color: #f59e0b; color: #f59e0b; border-radius: 6px;" onclick="window.abrirModalAgendarParada('${placa}')"><i class="fas fa-hand-paper"></i> Solicitar Parada</button>`;
    }

    const osAberta = window.mapOSAberta ? window.mapOSAberta.get(placa) : null;

    if (!osAberta) {
        return `
            <div class="veiculo-info-status" style="margin-top: 8px;">
                <span class="badge-status-rev" style="background: rgba(16, 185, 129, 0.15); color: #34d399; border: 1px solid rgba(16, 185, 129, 0.4); text-transform: none; font-size: 0.8rem; width: 100%; justify-content: center;">
                    <i class="fas fa-truck-moving"></i> Em Operação
                </span>
                ${btnAcao}
            </div>`;
    }

    let tempoStr = '';
    if (osAberta.data_abertura) {
        let inicioStr = String(osAberta.data_abertura);
        if (!inicioStr.includes('T')) inicioStr += 'T00:00:00';
        const inicio = new Date(inicioStr.replace('Z', '').replace('+00:00', ''));
        const agora = new Date();
        
        const diffMs = agora - inicio;
        if (diffMs > 0) {
            const diffHrs = Math.floor(diffMs / (1000 * 60 * 60));
            const diffMin = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60));
            
            if (diffHrs > 24) {
                const dias = Math.floor(diffHrs / 24);
                tempoStr = `${dias}d ${diffHrs % 24}h`;
            } else {
                tempoStr = `${diffHrs}h ${diffMin}m`;
            }
        }
    }

    const tipoServico = osAberta.tipo || 'Manutenção';
    const statusOS = osAberta.status || 'Oficina';
    
    let corBg = 'rgba(245, 158, 11, 0.15)'; 
    let corBorda = 'rgba(245, 158, 11, 0.4)';
    let corTexto = '#fbbf24'; 
    let icone = 'fa-tools';

    if (osAberta.tipo === 'Sinistro' || osAberta.status === 'Sinistrado') {
        corBg = 'rgba(239, 68, 68, 0.15)'; 
        corBorda = 'rgba(239, 68, 68, 0.4)';
        corTexto = '#f87171';
        icone = 'fa-car-crash';
    } else if (osAberta.status === 'Em Manutenção') {
        corBg = 'rgba(59, 130, 246, 0.15)'; 
        corBorda = 'rgba(59, 130, 246, 0.4)';
        corTexto = '#60a5fa';
        icone = 'fa-wrench';
    }

    return `
        <div class="veiculo-info-status" style="margin-top: 8px;">
            <span class="badge-status-rev" style="background: ${corBg}; color: ${corTexto}; border: 1px solid ${corBorda}; font-size: 0.8rem; text-transform: none; width: 100%; justify-content: center;">
                <i class="fas ${icone}"></i> ${statusOS}: ${tipoServico} (Há ${tempoStr})
            </span>
        </div>`;
};

window.renderizarControleManutencao = function() {
    const tbodyCavalos = document.getElementById('tbControleRevisoesCavalos');
    const tbodyCarretas = document.getElementById('tbControleRevisoesCarretas');
    if (!tbodyCavalos || !tbodyCarretas) return;

    let totMonitorados = window.veiculosRevisaoDb.length;
    let totDia = 0, totAtencao = 0, totAtrasada = 0;

    window.veiculosRevisaoDb.forEach(v => {
        const info = window.determinarStatusRevisao(v);
        if (info.status === 'Em Dia') totDia++;
        else if (info.status === 'Atenção') totAtencao++;
        else if (info.status === 'Atrasada') totAtrasada++;
    });

    if (document.getElementById('totRevMonitorados')) document.getElementById('totRevMonitorados').innerText = totMonitorados;
    if (document.getElementById('totRevEmDia')) document.getElementById('totRevEmDia').innerText = totDia;
    if (document.getElementById('totRevAtencao')) document.getElementById('totRevAtencao').innerText = totAtencao;
    if (document.getElementById('totRevAtrasadas')) document.getElementById('totRevAtrasadas').innerText = totAtrasada;

    if (window.veiculosRevisaoFiltrados.length === 0) {
        tbodyCavalos.innerHTML = `<tr><td colspan="7" style="text-align:center; padding:20px; color:var(--text-secondary);">Nenhum veículo/cavalo corresponde aos filtros.</td></tr>`;
        tbodyCarretas.innerHTML = `<tr><td colspan="7" style="text-align:center; padding:20px; color:var(--text-secondary);">Nenhuma carreta/GO corresponde aos filtros.</td></tr>`;
        return;
    }

    window.mapParadas = new Map();
    (window.paradasProgramadas || []).forEach(p => {
        if (p.status === 'Pendente' && p.placa) window.mapParadas.set(p.placa, p);
    });

    window.mapOSAberta = new Map();
    if (window.ordensServico) {
        window.ordensServico.forEach(o => {
            if (o.status !== 'Concluída' && o.status !== 'Agendada') {
                if (o.placa) window.mapOSAberta.set(o.placa, o);
                if (o.go) window.mapOSAberta.set(o.go, o);
            }
        });
    }

    const gruposCavalos = {};
    const gruposCarretas = {};

    window.veiculosRevisaoFiltrados.forEach(v => {
        const cat = String(v.tipo || 'OUTROS').toUpperCase();
        const isReboque = cat.includes('CARRETA') || cat.includes('PRANCHA');
        
        if (isReboque) {
            if (!gruposCarretas[cat]) gruposCarretas[cat] = [];
            gruposCarretas[cat].push(v);
        } else {
            if (!gruposCavalos[cat]) gruposCavalos[cat] = [];
            gruposCavalos[cat].push(v);
        }
    });

    const formatData = (d) => {
        if (!d) return '--/--/----';
        const p = d.split('-');
        if (p.length === 3) return `${p[2]}/${p[1]}/${p[0]}`;
        return d;
    };

    const ordemCategorias = { 'GRUA': 1, 'TRITREM': 2, 'CARRETA': 3, 'PRANCHA': 4, 'COMBOIO': 5 };

    const fragmentCavalos = document.createDocumentFragment();
    const fragmentCarretas = document.createDocumentFragment();

    const buildRows = (gruposCategoria, fragment) => {
        Object.keys(gruposCategoria).sort((a, b) => {
            const valA = ordemCategorias[a] || 99;
            const valB = ordemCategorias[b] || 99;
            if (valA !== valB) return valA - valB;
            return a.localeCompare(b);
        }).forEach(categoria => {
            const veiculosDoGrupo = gruposCategoria[categoria];
            const isGrua = categoria.includes('GRUA');
            const exibeInspecao = !isGrua;
            const s_und = isGrua ? 'h' : 'km';

            veiculosDoGrupo.sort((a, b) => {
                if (b.score_risco !== a.score_risco) return b.score_risco - a.score_risco;
                return (a.placa || '').localeCompare((b.placa || ''), undefined, { numeric: true });
            });

            const trHeader = document.createElement('tr');
            trHeader.innerHTML = `
                <td colspan="7" style="text-align: left; background: rgba(59, 130, 246, 0.1); color: var(--ccol-blue-bright); font-weight: bold; padding: 12px 20px; border-top: 2px solid rgba(59, 130, 246, 0.3); border-bottom: 2px solid rgba(59, 130, 246, 0.3); font-size: 1.1rem; letter-spacing: 1px;">
                    <i class="fas fa-layer-group"></i> CATEGORIA: ${categoria} <span style="font-size: 0.85rem; color: var(--text-secondary); margin-left: 10px;">(${veiculosDoGrupo.length} equipamentos)</span>
                </td>
            `;
            fragment.appendChild(trHeader);

            veiculosDoGrupo.forEach(v => {
                const info = window.determinarStatusRevisao(v);
                
                let tituloExibicao = v.placa;
                let textoFrota = `Frota: ${v.numero_frota}`;
                let subtituloExtra = v.compartimentos ? `<div style="color: var(--text-secondary); font-size: 0.75rem; margin-top: 3px;"><i class="fas fa-link"></i> ${v.compartimentos}</div>` : '';

                if (v.tipo_split === 'go') {
                    tituloExibicao = `Nº GO: ${v.placa}`;
                    textoFrota = ``; // Não exibe "Frota: ..." para o GO
                } else if (v.tipo_split === 'cavalo') {
                    // Mantém como está
                } else {
                    const isTritrem = String(v.tipo).toUpperCase().includes('TRITREM');
                    const isCarreta = String(v.tipo).toUpperCase().includes('CARRETA');
                    if (isTritrem && v.go && v.go !== 'N/A' && v.numero_frota !== v.go) {
                        textoFrota += ` | Nº GO: ${v.go}`;
                    }
                    if (isCarreta && v.go && v.go !== 'N/A') {
                        tituloExibicao = `Nº GO: ${v.go}`;
                    }
                }

                let idVeiculoHtml = `
                    <div style="font-weight: 800; color: #fff; font-size: 1.2rem; letter-spacing: 1px; cursor: pointer; text-decoration: underline; text-decoration-color: var(--text-secondary);" onclick="window.abrirPainelHistorico('${v.chave_busca_db}')" title="Ver Histórico">${tituloExibicao}</div>
                    ${textoFrota ? `<div style="color: var(--ccol-blue-bright); font-size: 0.85rem; font-weight: bold;">${textoFrota}</div>` : ''}
                    ${subtituloExtra}
                `;

                let pct = v.score_risco > 100 ? 100 : (v.score_risco < 0 ? 0 : v.score_risco);
                let prevText = v.previsao_dias !== null 
                    ? (v.previsao_dias <= 0 ? '<span style="color:#ef4444;">Venceu</span>' : `Vence em ~${v.previsao_dias} dias`)
                    : '';

                let progressHtml = `
                    <div style="display: flex; justify-content: space-between; font-size: 0.8rem; margin-bottom: 2px;">
                        <span style="color: var(--text-secondary);">Última: <strong style="color:#fff;">${v.km_ultima_revisao.toLocaleString('pt-BR')}</strong></span>
                        <span style="color: var(--ccol-blue-bright);">Atual: <strong>${v.km_atual.toLocaleString('pt-BR')}</strong></span>
                        <span style="color: var(--text-secondary);">Próxima: <strong style="color:#fff;">${v.km_proxima_revisao.toLocaleString('pt-BR')}</strong></span>
                    </div>
                    <div class="km-progress-bg">
                        <div class="km-progress-fill" style="width: ${pct}%; background-color: ${info.cor};"></div>
                    </div>
                    <div style="display: flex; justify-content: space-between; font-size: 0.75rem; margin-top: 3px; font-weight: bold;">
                        <span style="color: ${info.cor};">${v.score_risco < 0 ? 'Meta não definida' : (v.km_proxima_revisao - v.km_atual) + ` ${s_und} restantes`}</span>
                        <span style="color: var(--text-secondary);">${prevText}</span>
                    </div>
                `;

                let datasHtml = '<span style="color: var(--text-secondary); font-size: 0.8rem;">Não aplicável</span>';
                let qtdRevisoesHtml = '<span style="color: var(--text-secondary); font-size: 0.8rem;">-</span>';

                if (exibeInspecao) {
                    let alertaDiasHtml = '';
                    if (v.data_proxima_inspecao) {
                        const hoje = new Date(); hoje.setHours(0, 0, 0, 0);
                        const [ano, mes, dia] = v.data_proxima_inspecao.split('-');
                        const dataProx = new Date(ano, mes - 1, dia); dataProx.setHours(0, 0, 0, 0);
                        const diffDays = Math.round((dataProx.getTime() - hoje.getTime()) / (1000 * 3600 * 24));

                        if (diffDays < 0) alertaDiasHtml = `<span style="color: #ef4444; font-weight: bold;"><i class="fas fa-exclamation-circle"></i> Atrasado ${Math.abs(diffDays)} dia(s)</span>`;
                        else if (diffDays === 0) alertaDiasHtml = `<span style="color: #ef4444; font-weight: bold;"><i class="fas fa-exclamation-triangle"></i> Vence HOJE</span>`;
                        else if (diffDays <= 5) alertaDiasHtml = `<span style="color: #f59e0b; font-weight: bold;"><i class="fas fa-clock"></i> Vence em ${diffDays} dia(s)</span>`;
                        else alertaDiasHtml = `<span style="color: #10b981;"><i class="fas fa-check"></i> Faltam ${diffDays} dia(s)</span>`;
                    } else {
                        alertaDiasHtml = `<span style="color: var(--text-secondary);"><i class="fas fa-question-circle"></i> Sem previsão</span>`;
                    }

                    datasHtml = `
                        <div style="font-size: 0.85rem; line-height: 1.6;">
                            <div><span style="color: var(--text-secondary);">Revisão:</span> <strong style="color: #3b82f6;">${formatData(v.data_ultima_revisao)}</strong></div>
                            <div style="margin-top: 4px; border-top: 1px solid rgba(255,255,255,0.05); padding-top: 4px;"></div>
                            <div><span style="color: var(--text-secondary);">Insp. Mecânica:</span> <strong style="color: #10b981;">${formatData(v.data_inspecao)}</strong></div>
                            <div><span style="color: var(--text-secondary);">Insp. Elétrica:</span> <strong style="color: #8b5cf6;">${formatData(v.data_inspecao_eletromecanica)}</strong></div>
                            <div style="margin-top: 2px;"><span style="color: var(--text-secondary);">Próx. Insp. Eletromec.:</span> <strong style="color: #f59e0b;">${formatData(v.data_proxima_inspecao)}</strong></div>
                            <div style="margin-top: 4px; font-size: 0.75rem;">${alertaDiasHtml}</div>
                        </div>
                    `;

                    qtdRevisoesHtml = `
                        <div style="background: rgba(16, 185, 129, 0.1); border: 1px solid rgba(16, 185, 129, 0.3); border-radius: 8px; padding: 10px; text-align: center;">
                            <span style="display: block; font-size: 1.5rem; font-weight: 800; color: #10b981;">${v.quantidade_revisoes}</span>
                            <span style="font-size: 0.7rem; color: var(--text-secondary); text-transform: uppercase;">Revisões</span>
                        </div>
                    `;
                }

                let btnLabelKm = isGrua ? 'Horímetro' : 'KM';
                let acoesHtml = `
                    <div style="display: flex; flex-direction:column; gap: 8px; align-items: flex-end;">
                        <button class="btn-primary-green" onclick="window.abrirModalRevisao('${v.id}')" title="Registrar Manutenção / Inspeção" style="width: 100%; justify-content:center;">
                            <i class="fas fa-tools"></i> Revisão
                        </button>
                        <button class="btn-secondary-dark" onclick="window.abrirModalKm('${v.id}')" title="Atualizar ${btnLabelKm}" style="width: 100%; justify-content:center;">
                            <i class="fas fa-tachometer-alt" style="color: var(--ccol-blue-bright);"></i> ${isGrua ? 'HORAS' : 'KM'}
                        </button>
                        <button class="btn-secondary-dark" onclick="window.abrirPainelHistorico('${v.chave_busca_db}')" style="width: 100%; justify-content:center;">
                            <i class="fas fa-history"></i> Histórico
                        </button>
                    </div>
                `;

                const tr = document.createElement('tr');
                tr.innerHTML = `
                    <td>${idVeiculoHtml}</td>
                    <td style="color: var(--text-secondary); font-weight: 600; font-size: 0.85rem;">${v.tipo.toUpperCase()}</td>
                    <td>${progressHtml}</td>
                    <td>${datasHtml}</td>
                    <td style="text-align: center; vertical-align: middle;">${qtdRevisoesHtml}</td>
                    <td style="text-align: center; vertical-align: middle;">${window.gerarBadgeStatusVeiculo(v.chave_busca_db)}</td>
                    <td>${acoesHtml}</td>
                `;
                fragment.appendChild(tr);
            });
        });
    };

    buildRows(gruposCavalos, fragmentCavalos);
    buildRows(gruposCarretas, fragmentCarretas);

    tbodyCavalos.innerHTML = '';
    if (fragmentCavalos.children.length > 0) {
        tbodyCavalos.appendChild(fragmentCavalos);
    } else {
        tbodyCavalos.innerHTML = `<tr><td colspan="7" style="text-align:center; padding:20px; color:var(--text-secondary);">Nenhum veículo/cavalo corresponde aos filtros.</td></tr>`;
    }

    tbodyCarretas.innerHTML = '';
    if (fragmentCarretas.children.length > 0) {
        tbodyCarretas.appendChild(fragmentCarretas);
    } else {
        tbodyCarretas.innerHTML = `<tr><td colspan="7" style="text-align:center; padding:20px; color:var(--text-secondary);">Nenhuma carreta/GO corresponde aos filtros.</td></tr>`;
    }
};

// ======================= LÓGICA DE PARADAS PROGRAMADAS =======================

window.abrirModalAgendarParada = function(placa) {
    document.getElementById('inputParadaPlaca').value = placa;
    document.getElementById('paradaVeiculoPlaca').innerText = placa;
    
    const dataAtual = new Date();
    dataAtual.setHours(dataAtual.getHours() + 1);
    const fusoAjuste = new Date(dataAtual.getTime() - (dataAtual.getTimezoneOffset() * 60000));
    
    document.getElementById('inputParadaData').value = fusoAjuste.toISOString().slice(0, 16);
    document.getElementById('inputParadaMotivo').value = '';
    
    document.getElementById('modalAgendarParada').classList.add('show');
};

window.fecharModalAgendarParada = function() {
    document.getElementById('modalAgendarParada').classList.remove('show');
};

window.salvarAgendamentoParada = async function() {
    const placa = document.getElementById('inputParadaPlaca').value;
    const dataProg = document.getElementById('inputParadaData').value;
    const motivo = document.getElementById('inputParadaMotivo').value.trim();
    const filialId = window.obterFilialUsuarioLogadoRev();

    if (!dataProg || !motivo) return alert("Por favor, preencha a data e o motivo da parada.");

    try {
        const { error } = await window.supabaseClient.from('manutencao_paradas_programadas').insert([{
            placa: placa, 
            data_programada: dataProg, 
            motivo: motivo, 
            filial_id: filialId
        }]);
        if (error) throw error;

        alert("Veículo agendado para manutenção com sucesso!");
        window.fecharModalAgendarParada();
        await window.carregarVeiculosManutencao(false); 
    } catch (e) {
        console.error(e);
        alert("Erro ao tentar agendar a parada.");
    }
};

window.abrirModalParadasProgramadas = async function() {
    document.getElementById('modalListaParadas').classList.add('show');
    await window.carregarListaParadasProgramadas();
};

window.fecharModalParadasProgramadas = function() {
    document.getElementById('modalListaParadas').classList.remove('show');
};

window.carregarListaParadasProgramadas = async function() {
    const tbody = document.getElementById('tbListaParadas');
    tbody.innerHTML = '<tr><td colspan="6" style="text-align:center; padding: 20px;"><i class="fas fa-spinner fa-spin"></i> Buscando agendamentos...</td></tr>';
    
    const filialId = window.obterFilialUsuarioLogadoRev();

    try {
        let query = window.supabaseClient.from('manutencao_paradas_programadas').select('*').eq('status', 'Pendente').order('data_programada', { ascending: true });
        if (filialId !== null) query = query.eq('filial_id', filialId);

        const { data, error } = await query;
        if (error) throw error;

        if (!data || data.length === 0) {
            tbody.innerHTML = '<tr><td colspan="6" style="text-align:center; color: var(--text-secondary); padding: 20px;">Nenhuma parada programada no momento.</td></tr>';
            return;
        }

        tbody.innerHTML = data.map(p => {
            const dataFmt = window.formatarDataHoraCerta(p.data_programada);
            
            let vistoStr = p.visualizado_em 
                ? `<span style="color:#10b981; font-size:0.8rem;"><i class="fas fa-check-double"></i> ${p.visualizado_por} <br><small>${window.formatarDataHoraCerta(p.visualizado_em)}</small></span>`
                : '<span style="color:#94a3b8; font-size:0.8rem;"><i class="fas fa-eye-slash"></i> Não Visto</span>';

            let statusLogHtml = '';
            const statLog = p.status_logistica || 'Pendente';
            if (statLog === 'Pendente') {
                statusLogHtml = `<span style="color: #f59e0b; font-weight:bold;">Aguardando...</span>`;
            } else if (statLog === 'Parou') {
                statusLogHtml = `<span style="color: #10b981; font-weight:bold;"><i class="fas fa-check"></i> Parou</span><br><small style="color:var(--text-secondary); font-size:0.7rem;">Por: ${p.confirmado_por}</small>`;
            } else {
                statusLogHtml = `<span style="color: #ef4444; font-weight:bold;"><i class="fas fa-times"></i> Não Parou</span><br><small style="color:var(--text-secondary); font-size:0.7rem;">Por: ${p.confirmado_por}</small>`;
            }

            return `
            <tr style="background: rgba(0,0,0,0.2);">
                <td style="font-weight: 900; color: #fff; font-size: 1.1rem; letter-spacing: 1px;">${p.placa}</td>
                <td style="color: var(--ccol-blue-bright); font-weight: bold;"><i class="fas fa-clock"></i> ${dataFmt}</td>
                <td style="color: var(--text-secondary);">${p.motivo}</td>
                <td>${vistoStr}</td>
                <td>${statusLogHtml}</td>
                <td style="text-align: right;">
                    <div style="display: flex; gap: 8px; justify-content: flex-end;">
                        <button class="btn-primary-green input-compacto" onclick="window.concluirParadaProgramada(${p.id})" title="Marcar como Concluída"><i class="fas fa-check"></i> Concluir</button>
                        <button class="btn-secondary-dark input-compacto" style="color: #ef4444; border-color: rgba(239, 68, 68, 0.4);" onclick="window.cancelarParadaProgramada(${p.id})" title="Cancelar Agendamento"><i class="fas fa-times"></i></button>
                    </div>
                </td>
            </tr>
            `;
        }).join('');
    } catch (e) {
        console.error(e);
        tbody.innerHTML = '<tr><td colspan="6" style="text-align:center; color: #ef4444; padding: 20px;">Erro ao carregar lista de paradas.</td></tr>';
    }
};

window.concluirParadaProgramada = async function(id) {
    if (!confirm("Atenção: A parada deste veículo já foi efetuada e o caminhão já deu entrada na oficina?")) return;
    try {
        await window.supabaseClient.from('manutencao_paradas_programadas').update({ status: 'Concluída' }).eq('id', id);
        await window.carregarListaParadasProgramadas();
        await window.carregarVeiculosManutencao(false);
    } catch (e) { 
        alert("Erro ao concluir parada."); 
    }
};

window.cancelarParadaProgramada = async function(id) {
    if (!confirm("Deseja cancelar o agendamento desta parada? Ela sumirá da lista e do painel.")) return;
    try {
        await window.supabaseClient.from('manutencao_paradas_programadas').update({ status: 'Cancelada' }).eq('id', id);
        await window.carregarListaParadasProgramadas();
        await window.carregarVeiculosManutencao(false);
    } catch (e) { 
        alert("Erro ao cancelar."); 
    }
};


// ======================= HISTÓRICO E OFFCANVAS =======================
window.registrarHistorico = async function(placa, frota, km, tipo, detalhes) {
    try {
        const filialId = window.obterFilialUsuarioLogadoRev();
        
        let userNameLocal = 'Sistema';
        const sessao = localStorage.getItem('ccol_user_session');
        if (sessao) {
            const u = JSON.parse(sessao);
            userNameLocal = u.nome_completo || u.nome || u.username || 'Sistema';
        } else if (window.currentUser) {
            userNameLocal = window.currentUser.nome_completo || window.currentUser.nome || window.currentUser.username || 'Sistema';
        }

        await window.supabaseClient.from('manutencao_historico').insert([{
            placa: placa,
            numero_frota: frota,
            km_registrado: km,
            tipo_registro: tipo,
            detalhes: detalhes,
            usuario: userNameLocal,
            filial_id: filialId
        }]);
    } catch (e) {
        console.error("Erro ao salvar log no histórico:", e);
    }
};

window.abrirPainelHistorico = async function(placa) {
    document.getElementById('painelHistorico').classList.add('open');
    document.getElementById('txtPlacaHistorico').innerText = `Chave: ${placa}`;
    const body = document.getElementById('bodyHistoricoTimeline');
    body.innerHTML = '<div style="text-align: center; color: var(--text-secondary); padding: 20px;"><i class="fas fa-spinner fa-spin"></i> Carregando linha do tempo...</div>';

    try {
        const filialId = window.obterFilialUsuarioLogadoRev();
        let q = window.supabaseClient.from('manutencao_historico').select('*').eq('placa', placa).order('data_registro', { ascending: false }).limit(20);
        if (filialId !== null) q = q.eq('filial_id', filialId);

        const { data, error } = await q;
        if (error) throw error;

        if (!data || data.length === 0) {
            body.innerHTML = '<div style="color: var(--text-secondary); text-align:center; padding: 20px;">Nenhum histórico registrado para este equipamento ainda.</div>';
            return;
        }

        let html = '';
        data.forEach(log => {
            const dataFmt = window.formatarDataHoraCerta(log.data_registro);
            let icon = 'fas fa-info-circle';
            let color = 'var(--text-secondary)';
            if (log.tipo_registro === 'REVISAO') { icon = 'fas fa-tools'; color = '#10b981'; }
            if (log.tipo_registro === 'ATUALIZACAO_KM') { icon = 'fas fa-tachometer-alt'; color = '#3b82f6'; }
            if (log.tipo_registro === 'MUDANCA_STATUS') { icon = 'fas fa-exchange-alt'; color = '#f59e0b'; }

            html += `
                <div class="timeline-item">
                    <div class="timeline-date">${dataFmt} | Usuário: <strong>${log.usuario || 'N/A'}</strong></div>
                    <div class="timeline-content">
                        <div style="color: ${color}; font-weight: bold; margin-bottom: 5px; font-size: 0.9rem;">
                            <i class="${icon}"></i> ${log.tipo_registro.replace('_', ' ')}
                        </div>
                        <div style="color: #fff; font-size: 0.85rem; margin-bottom: 5px;">KM/Horímetro: <strong>${log.km_registrado || 0}</strong></div>
                        <div style="color: var(--text-secondary); font-size: 0.8rem; line-height: 1.4;">${log.detalhes || 'Sem observações.'}</div>
                    </div>
                </div>
            `;
        });
        body.innerHTML = html;
    } catch (e) {
        console.error(e);
        body.innerHTML = '<div style="color: #ef4444; text-align:center; padding: 20px;">Erro ao carregar histórico.</div>';
    }
};

window.fecharPainelHistorico = function() {
    document.getElementById('painelHistorico').classList.remove('open');
};

// ======================= MODAL: KM / HORÍMETRO =======================
window.abrirModalKm = function(id) {
    const v = window.veiculosRevisaoDb.find(x => String(x.id) === String(id));
    if (!v) return;

    const isGrua = String(v.tipo).toUpperCase().includes('GRUA');
    const lblTexto = isGrua ? 'Horímetro' : 'KM';

    document.getElementById('lblTituloKmHorimetro').innerText = lblTexto;
    document.getElementById('lblAtualSistemaTexto').innerText = lblTexto;

    document.getElementById('kmVeiculoId').value = v.id;
    document.getElementById('kmVeiculoPlacaValor').value = v.chave_busca_db; // Usa a chave correta e isolada
    document.getElementById('kmVeiculoFrotaValor').value = v.numero_frota;
    document.getElementById('kmVeiculoTipoValor').value = v.tipo;
    
    document.getElementById('kmVeiculoPlaca').innerText = `${v.placa} (Frota ${v.numero_frota})`;
    document.getElementById('kmAtualSistema').innerText = v.km_atual.toLocaleString('pt-BR');
    document.getElementById('inputNovoKm').value = v.km_atual;

    document.getElementById('modalAtualizarKm').classList.add('show');
};

window.fecharModalKm = function() {
    document.getElementById('modalAtualizarKm').classList.remove('show');
};

window.salvarNovoKm = async function() {
    const placa = document.getElementById('kmVeiculoPlacaValor').value;
    const frota = document.getElementById('kmVeiculoFrotaValor').value;
    const tipo = document.getElementById('kmVeiculoTipoValor').value;
    const novoKm = parseInt(document.getElementById('inputNovoKm').value);
    const filialId = window.obterFilialUsuarioLogadoRev();

    if (isNaN(novoKm) || novoKm < 0) return alert("Digite um valor válido.");

    try {
        let queryCheck = window.supabaseClient.from('manutencao_revisoes').select('id, km_atual').eq('placa', placa);
        if (filialId !== null) queryCheck = queryCheck.eq('filial_id', filialId);
        
        const { data: checkExist } = await queryCheck.maybeSingle();
        let kmAntigo = checkExist ? checkExist.km_atual : 0;

        if (checkExist && checkExist.id) {
            await window.supabaseClient.from('manutencao_revisoes').update({ km_atual: novoKm }).eq('id', checkExist.id);
        } else {
            await window.supabaseClient.from('manutencao_revisoes').insert([{
                placa: placa, numero_frota: frota, tipo: tipo,
                km_atual: novoKm, km_ultima_revisao: novoKm, km_proxima_revisao: 0,
                quantidade_revisoes: 0,
                filial_id: filialId
            }]);
        }

        window.registrarHistorico(placa, frota, novoKm, 'ATUALIZACAO_KM', `Ajuste manual de KM/Horímetro. Anterior: ${kmAntigo}, Novo: ${novoKm}`);

        window.fecharModalKm();
        await window.carregarVeiculosManutencao(false);
    } catch (e) {
        console.error("Erro ao atualizar:", e);
        alert("Erro ao salvar. Tente novamente.");
    }
};

// ======================= MODAL: REGISTRAR REVISÃO =======================
window.abrirModalRevisao = async function(id) {
    const v = window.veiculosRevisaoDb.find(x => String(x.id) === String(id));
    if (!v) return;

    await window.carregarParametrosKmFilial();

    const isGrua = String(v.tipo).toUpperCase().includes('GRUA');
    const isComboio = String(v.tipo).toUpperCase().includes('COMBOIO');
    const exibeInspecao = !isGrua;
    const lblTexto = isGrua ? 'Horímetro' : 'KM';

    document.getElementById('lblRevRealizadaTexto').innerText = lblTexto;
    document.getElementById('lblRevProximaTexto').innerText = lblTexto;

    document.getElementById('revVeiculoId').value = v.id;
    document.getElementById('revVeiculoPlacaValor').value = v.chave_busca_db; // Chave isolada
    document.getElementById('revVeiculoFrotaValor').value = v.numero_frota;
    document.getElementById('revVeiculoTipoValor').value = v.tipo;

    document.getElementById('revVeiculoPlaca').innerText = `${v.placa} (Frota ${v.numero_frota})`;
    
    const inputDataUltima = document.getElementById('inputDataUltimaRevisao');
    const inputRealizada = document.getElementById('inputKmRevisaoRealizada');
    const inputProxima = document.getElementById('inputKmProximaRevisao');
    const inputDetalhes = document.getElementById('inputDetalhesRevisao');

    document.querySelectorAll('.checklist-grid input[type="checkbox"]').forEach(chk => chk.checked = false);

    inputDataUltima.value = new Date().toISOString().split('T')[0]; 
    
    const kmBaseRealizada = (v.km_atual && v.km_atual > v.km_ultima_revisao) ? v.km_atual : (v.km_ultima_revisao || 0);
    inputRealizada.value = kmBaseRealizada;
    
    inputDetalhes.value = '';

    const divDatas = document.getElementById('divDatasInspecaoGeral');
    const inputDataInspEletro = document.getElementById('inputDataInspEletro');
    const inputDataProximaInspecao = document.getElementById('inputDataProximaInspecao');

    if (exibeInspecao) {
        divDatas.style.display = 'block';
        document.getElementById('inputDataInspecao').value = v.data_inspecao || '';
        inputDataInspEletro.value = v.data_inspecao_eletromecanica || '';
        inputDataProximaInspecao.value = v.data_proxima_inspecao || '';
        document.getElementById('inputQtdRevisoes').value = (parseInt(v.quantidade_revisoes) || 0) + 1;

        inputDataInspEletro.onchange = function() {
            if (inputDataInspEletro.value) {
                let d = new Date(inputDataInspEletro.value + 'T00:00:00'); 
                const diasSomar = isComboio ? (parseInt(window.diasIntervaloEletroComboioFilial) || 180) : (parseInt(window.diasIntervaloEletroFilial) || 90);
                d.setDate(d.getDate() + diasSomar);
                inputDataProximaInspecao.value = d.toISOString().split('T')[0];
            } else {
                inputDataProximaInspecao.value = '';
            }
        };
    } else {
        divDatas.style.display = 'none';
        document.getElementById('inputDataInspecao').value = '';
        inputDataInspEletro.value = '';
        inputDataProximaInspecao.value = '';
        document.getElementById('inputQtdRevisoes').value = 0;
        inputDataInspEletro.onchange = null;
    }

    inputProxima.readOnly = true;
    inputProxima.style.backgroundColor = 'rgba(0,0,0,0.2)'; 
    inputProxima.style.cursor = 'not-allowed';

    const intervaloAplicado = isGrua 
        ? (parseInt(window.horimetroIntervaloFilial) || 500) 
        : (parseInt(window.kmIntervaloFilial) || 40000);

    inputRealizada.oninput = function() {
        const realizada = parseInt(inputRealizada.value) || 0;
        inputProxima.value = realizada + intervaloAplicado;
    };
    inputRealizada.dispatchEvent(new Event('input'));

    document.getElementById('modalRegistrarRevisao').classList.add('show');

    const tbHist = document.getElementById('tbHistoricoRevisoesModal');
    if (tbHist) {
        tbHist.innerHTML = '<tr><td colspan="4" style="text-align:center; padding: 15px;"><i class="fas fa-spinner fa-spin"></i> Carregando histórico...</td></tr>';
        
        let queryHist = window.supabaseClient.from('manutencao_registro_revisoes')
            .select('*')
            .eq('placa', v.chave_busca_db)
            .order('data_revisao', { ascending: false });
            
        queryHist.then(({ data, error }) => {
            if (error || !data || data.length === 0) {
                tbHist.innerHTML = '<tr><td colspan="4" style="text-align:center; color: var(--text-secondary); padding: 15px;">Nenhuma revisão anterior registrada.</td></tr>';
            } else {
                tbHist.innerHTML = data.map(r => {
                    let dataFormatada = r.data_revisao;
                    if (dataFormatada) {
                        const p = dataFormatada.split('-');
                        dataFormatada = `${p[2]}/${p[1]}/${p[0]}`;
                    }
                    return `
                    <tr style="background: rgba(0,0,0,0.2);">
                        <td style="padding: 10px;">${dataFormatada || '-'}</td>
                        <td style="padding: 10px; font-weight: bold;">${r.km_realizada ? r.km_realizada.toLocaleString('pt-BR') : 0}</td>
                        <td style="padding: 10px; color: var(--ccol-blue-bright); font-weight: bold;">${r.km_proxima ? r.km_proxima.toLocaleString('pt-BR') : 0}</td>
                        <td style="padding: 10px; font-size: 0.75rem; color: var(--text-secondary);">${r.detalhes || '-'}</td>
                    </tr>
                `}).join('');
            }
        });
    }
};

window.fecharModalRevisao = function() {
    document.getElementById('modalRegistrarRevisao').classList.remove('show');
};

window.salvarNovaRevisao = async function() {
    const placa = document.getElementById('revVeiculoPlacaValor').value;
    const frota = document.getElementById('revVeiculoFrotaValor').value;
    const tipo = document.getElementById('revVeiculoTipoValor').value;
    const dataUltima = document.getElementById('inputDataUltimaRevisao').value || null;
    const kmRevisao = parseInt(document.getElementById('inputKmRevisaoRealizada').value);

    const filialId = window.obterFilialUsuarioLogadoRev();
    const isGrua = String(tipo).toUpperCase().includes('GRUA');
    const exibeInspecao = !isGrua;

    const intervaloAplicado = isGrua 
        ? (parseInt(window.horimetroIntervaloFilial) || 500) 
        : (parseInt(window.kmIntervaloFilial) || 40000);

    const kmProxima = kmRevisao + intervaloAplicado;

    let detalhes = document.getElementById('inputDetalhesRevisao').value.trim();

    if (!dataUltima) return alert("A Data da Revisão é obrigatória.");
    if (isNaN(kmRevisao) || isNaN(kmProxima)) return alert("Preencha corretamente os campos obrigatórios de KM/Hora.");
    if (kmProxima <= kmRevisao) return alert("A próxima revisão deve ser MAIOR que a revisão realizada.");

    let checks = [];
    if (document.getElementById('chkOleo').checked) checks.push("Óleo/Filtros");
    if (document.getElementById('chkEngraxamento').checked) checks.push("Engraxamento");
    if (document.getElementById('chkFreios').checked) checks.push("Freios");
    if (document.getElementById('chkPneus').checked) checks.push("Pneus");
    if (document.getElementById('chkEletrica').checked) checks.push("Elétrica");
    if (document.getElementById('chkEstrutura').checked) checks.push("Estrutura");
    
    let stringChecks = checks.length > 0 ? `[Checklist: ${checks.join(', ')}] ` : '';
    let descricaoCompleta = stringChecks + detalhes;

    let payloadUpdate = {
        data_ultima_revisao: dataUltima,
        km_ultima_revisao: kmRevisao,
        km_proxima_revisao: kmProxima,
        detalhes_ultima_revisao: detalhes
    };

    let payloadInsert = {
        placa: placa,
        numero_frota: frota,
        tipo: tipo,
        data_ultima_revisao: dataUltima,
        km_atual: kmRevisao, 
        km_ultima_revisao: kmRevisao,
        km_proxima_revisao: kmProxima,
        detalhes_ultima_revisao: detalhes,
        filial_id: filialId
    };

    if (exibeInspecao) {
        payloadUpdate.data_inspecao = document.getElementById('inputDataInspecao').value || null;
        payloadUpdate.data_inspecao_eletromecanica = document.getElementById('inputDataInspEletro').value || null;
        payloadUpdate.data_proxima_inspecao = document.getElementById('inputDataProximaInspecao').value || null;
        payloadUpdate.quantidade_revisoes = parseInt(document.getElementById('inputQtdRevisoes').value) || 0;

        payloadInsert.data_inspecao = payloadUpdate.data_inspecao;
        payloadInsert.data_inspecao_eletromecanica = payloadUpdate.data_inspecao_eletromecanica;
        payloadInsert.data_proxima_inspecao = payloadUpdate.data_proxima_inspecao;
        payloadInsert.quantidade_revisoes = payloadUpdate.quantidade_revisoes;
    }

    try {
        let queryCheck = window.supabaseClient.from('manutencao_revisoes').select('id, km_atual').eq('placa', placa);
        if (filialId !== null) queryCheck = queryCheck.eq('filial_id', filialId);
        
        const { data: checkExist } = await queryCheck.maybeSingle();

        if (checkExist && checkExist.id) {
            if (kmRevisao > (parseInt(checkExist.km_atual) || 0)) {
                payloadUpdate.km_atual = kmRevisao;
            }
            await window.supabaseClient.from('manutencao_revisoes').update(payloadUpdate).eq('id', checkExist.id);
        } else {
            await window.supabaseClient.from('manutencao_revisoes').insert([payloadInsert]);
        }

        await window.supabaseClient.from('manutencao_registro_revisoes').insert([{
            placa: placa,
            numero_frota: frota,
            data_revisao: dataUltima,
            km_realizada: kmRevisao,
            km_proxima: kmProxima,
            detalhes: descricaoCompleta,
            filial_id: filialId
        }]);

        window.registrarHistorico(placa, frota, kmRevisao, 'REVISAO', descricaoCompleta || 'Revisão registrada via sistema.');

        window.fecharModalRevisao();
        await window.carregarVeiculosManutencao(false);

    } catch (e) {
        console.error("Erro ao registrar revisão:", e);
        alert("Erro ao registrar a manutenção. Tente novamente.");
    }
};

// ======================= IMPORTAÇÃO DE PLANILHA =======================
window.importarPlanilhaKm = function() {
    if (typeof XLSX === 'undefined') {
        alert("A biblioteca XLSX (SheetJS) não está carregada no sistema.\nCertifique-se de adicioná-la no seu index.html.");
        return;
    }

    let fileInput = document.getElementById('inputImportarKmExcel');
    if (!fileInput) {
        fileInput = document.createElement('input');
        fileInput.type = 'file';
        fileInput.id = 'inputImportarKmExcel';
        fileInput.accept = '.xlsx, .xls';
        fileInput.style.display = 'none';
        document.body.appendChild(fileInput);

        fileInput.addEventListener('change', function(e) {
            const file = e.target.files[0];
            if (!file) return;

            const reader = new FileReader();
            reader.onload = async function(e) {
                try {
                    const data = new Uint8Array(e.target.result);
                    const workbook = XLSX.read(data, {type: 'array'});
                    const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
                    const jsonData = XLSX.utils.sheet_to_json(firstSheet, {header: 1});

                    const filialId = window.obterFilialUsuarioLogadoRev();
                    const isFilial6 = filialId === 6;

                    let headerRowIndex = -1;
                    let colPlaca = -1;
                    let colOdo = -1;

                    for (let i = 0; i < jsonData.length; i++) {
                        const row = jsonData[i];
                        if (row && row.length > 0) {
                            colPlaca = -1;
                            colOdo = -1;
                            for (let j = 0; j < row.length; j++) {
                                const val = String(row[j] || '').trim().toUpperCase();
                                if (isFilial6) {
                                    if (val === 'VEÍCULO' || val === 'VEICULO') colPlaca = j;
                                    if (val === 'HODÔMETRO' || val === 'HODOMETRO') colOdo = j;
                                } else {
                                    if (val === 'PLACA') colPlaca = j;
                                    if (val === 'ODÔMETRO FINAL (CAN)' || val === 'ODOMETRO FINAL (CAN)') colOdo = j;
                                }
                            }
                            if (colPlaca !== -1 && colOdo !== -1) {
                                headerRowIndex = i;
                                break;
                            }
                        }
                    }

                    if (headerRowIndex === -1) {
                        if (isFilial6) {
                            alert("Não foi possível encontrar as colunas 'Veículo' e 'Hodômetro' na planilha importada.");
                        } else {
                            alert("Não foi possível encontrar as colunas 'Placa' e 'Odômetro Final (CAN)' na planilha importada.");
                        }
                        fileInput.value = ''; 
                        return;
                    }

                    let veiculosAtualizados = 0;

                    const tbodyCavalos = document.getElementById('tbControleRevisoesCavalos');
                    const tbodyCarretas = document.getElementById('tbControleRevisoesCarretas');
                    if (tbodyCavalos) tbodyCavalos.innerHTML = `<tr><td colspan="7" style="text-align:center; color: var(--ccol-blue-bright); padding: 20px;"><i class="fas fa-spinner fa-spin"></i> Lendo planilha e atualizando...</td></tr>`;
                    if (tbodyCarretas) tbodyCarretas.innerHTML = `<tr><td colspan="7" style="text-align:center; color: var(--ccol-blue-bright); padding: 20px;"><i class="fas fa-spinner fa-spin"></i> Lendo planilha e atualizando...</td></tr>`;

                    const frotasBase = await _carregarFrotasBaseManutencao(filialId);

                    for (let i = headerRowIndex + 1; i < jsonData.length; i++) {
                        const row = jsonData[i];
                        if (!row || !row[colPlaca]) continue;

                        let placaSheet = String(row[colPlaca]).trim().toUpperCase();
                        if (isFilial6) {
                            const matchPlaca = placaSheet.match(/\b([A-Z]{3})-?([0-9][A-Z0-9][0-9]{2})\b/);
                            placaSheet = matchPlaca ? (matchPlaca[1] + matchPlaca[2]) : placaSheet.split('-')[0].trim();
                        }
                        if (!placaSheet) continue;

                        let odoFinal = 0;
                        const rawOdo = row[colOdo];
                        if (typeof rawOdo === 'number') {
                            odoFinal = Math.round(rawOdo);
                        } else {
                            let strOdo = String(rawOdo || '0').trim();
                            if (strOdo.includes('.') && strOdo.includes(',')) {
                                strOdo = strOdo.replace(/\./g, '').replace(',', '.');
                            } else {
                                strOdo = strOdo.replace(/,/g, '.');
                            }
                            odoFinal = Math.round(parseFloat(strOdo.replace(/[^\d.-]/g, '')));
                        }

                        if (isNaN(odoFinal) || odoFinal <= 0) continue;

                        const placaNormSheet = _normalizarPlacaRev(placaSheet);
                        const f = frotasBase.find(item =>
                            _normalizarPlacaRev(item.cavalo) === placaNormSheet ||
                            _normalizarTextoRev(item.go) === placaSheet ||
                            _normalizarTextoRev(item.numero_frota) === placaSheet
                        );

                        const categoriaFrota = f ? String(f.categoria || '').toUpperCase() : '';
                        const statusFrota = f ? String(f.status || '').toUpperCase() : '';
                        const podeAtualizar = f && statusFrota !== 'INATIVO' && (
                            isFilial6
                                ? !categoriaFrota.includes('GRUA')
                                : categoriaFrota.includes('TRITREM')
                        );

                        if (podeAtualizar) {
                            const placaReal = f.cavalo || f.go || placaSheet;
                            const numFrotaReal = f.numero_frota || f.go || placaSheet;

                            let queryRev = window.supabaseClient.from('manutencao_revisoes')
                                .select('id, km_atual')
                                .or(`placa.eq."${placaReal}",numero_frota.eq."${numFrotaReal}"`);
                                
                            if (filialId !== null) queryRev = queryRev.eq('filial_id', filialId);
                            
                            const { data: rev } = await queryRev.maybeSingle();

                            const origemLog = isFilial6 ? 'Planilha AVL (Filial 6)' : 'Planilha (TRITREM)';

                            if (rev && rev.id) {
                                if (odoFinal > (rev.km_atual || 0)) {
                                    await window.supabaseClient.from('manutencao_revisoes').update({ km_atual: odoFinal }).eq('id', rev.id);
                                    window.registrarHistorico(placaReal, numFrotaReal, odoFinal, 'ATUALIZACAO_KM', `KM Atualizado em lote via ${origemLog}.`);
                                    veiculosAtualizados++;
                                }
                            } else {
                                await window.supabaseClient.from('manutencao_revisoes').insert([{
                                    placa: placaReal,
                                    numero_frota: numFrotaReal,
                                    tipo: f.categoria,
                                    km_atual: odoFinal,
                                    km_ultima_revisao: odoFinal,
                                    km_proxima_revisao: 0,
                                    quantidade_revisoes: 0,
                                    filial_id: filialId
                                }]);
                                window.registrarHistorico(placaReal, numFrotaReal, odoFinal, 'ATUALIZACAO_KM', `Criação e KM Atualizado via ${origemLog}.`);
                                veiculosAtualizados++;
                            }
                        }
                    }

                    const labelAtualizados = isFilial6 ? 'veículo(s)' : 'TRITREM(s)';
                    alert(`Planilha processada com sucesso! ${veiculosAtualizados} ${labelAtualizados} atualizado(s).`);
                    fileInput.value = '';
                    await window.carregarVeiculosManutencao(false);

                } catch (err) {
                    console.error("Erro ao ler excel:", err);
                    alert("Ocorreu um erro ao processar a planilha. Verifique o console.");
                    await window.carregarVeiculosManutencao(false);
                }
            };
            reader.readAsArrayBuffer(file);
        });
    }

    fileInput.click();
};

// ======================= CONFIGURAÇÕES & GOOGLE SHEETS =======================
window.abrirModalConfigManutencao = async function() {
    document.getElementById('inputGoogleSheetsLink').value = 'Carregando...';
    document.getElementById('modalConfigManutencao').classList.add('show');
    
    const filialId = window.obterFilialUsuarioLogadoRev() || 0;

    try {
        const { data, error } = await window.supabaseClient.from('manutencao_configuracoes').select('google_sheets_link').eq('filial_id', filialId).maybeSingle();
        if (!error && data) {
            document.getElementById('inputGoogleSheetsLink').value = data.google_sheets_link || '';
        } else {
            document.getElementById('inputGoogleSheetsLink').value = '';
        }
    } catch (e) {
        document.getElementById('inputGoogleSheetsLink').value = '';
    }
};

window.fecharModalConfigManutencao = function() {
    document.getElementById('modalConfigManutencao').classList.remove('show');
};

window.salvarConfigManutencao = async function() {
    const link = document.getElementById('inputGoogleSheetsLink').value.trim();
    const filialId = window.obterFilialUsuarioLogadoRev() || 0;

    try {
        const { data: check } = await window.supabaseClient.from('manutencao_configuracoes').select('id').eq('filial_id', filialId).maybeSingle();
        
        if (check && check.id) {
            await window.supabaseClient.from('manutencao_configuracoes').update({ google_sheets_link: link }).eq('id', check.id);
        } else {
            await window.supabaseClient.from('manutencao_configuracoes').insert([{ google_sheets_link: link, filial_id: filialId }]);
        }

        alert("Link da planilha salvo com sucesso!");
        window.fecharModalConfigManutencao();
    } catch (e) {
        console.error(e);
        alert("Erro ao salvar configuração.");
    }
};

window.forcarSincronizacaoPlanilha = async function() {
    await window.salvarConfigManutencao();
    const btn = document.querySelector('#modalConfigManutencao .btn-primary-blue');
    btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Sincronizando...';
    
    await window.carregarVeiculosManutencao(true);
    
    btn.innerHTML = '<i class="fas fa-sync-alt"></i> Sincronizar Agora';
};

window.sincronizarComPlanilhaGoogle = async function() {
    const filialId = window.obterFilialUsuarioLogadoRev();
    
    try {
        const { data } = await window.supabaseClient.from('manutencao_configuracoes').select('google_sheets_link').eq('filial_id', filialId || 0).maybeSingle();
        if (!data || !data.google_sheets_link) return;
        
        const matchId = data.google_sheets_link.match(/\/d\/([a-zA-Z0-9-_]+)/);
        if (!matchId) return;
        
        const sheetId = matchId[1];
        let csvUrl = `https://docs.google.com/spreadsheets/d/${sheetId}/export?format=csv`;

        const matchGid = data.google_sheets_link.match(/[#&?]gid=([0-9]+)/);
        if (matchGid) {
            csvUrl += `&gid=${matchGid[1]}`;
        }

        const response = await fetch(csvUrl);
        const csvText = await response.text();
        const frotasBase = await _carregarFrotasBaseManutencao(filialId);
        
        await new Promise((resolve, reject) => {
            Papa.parse(csvText, {
                header: true,
                skipEmptyLines: true,
                complete: async function(results) {
                    try {
                        const rows = results.data;
                        let veiculosAtualizados = 0;
                        let ultimosRegistros = {};
                        let rowIndex = 0;
                        
                        for (let row of rows) {
                            rowIndex++;
                            let frotaSheet = null;
                            let valorSheet = null;
                            
                            for (let key in row) {
                                let k = key.trim().toUpperCase();
                                if (k === 'GRUA' || k === 'FROTA' || k === 'PLACA' || k === 'EQUIPAMENTO') frotaSheet = row[key];
                                if (k === 'HORIMETRO FINAL' || k === 'HORIMETRO' || k === 'KM' || k === 'ATUAL') valorSheet = row[key];
                            }
                            
                            if (frotaSheet && valorSheet) {
                                frotaSheet = frotaSheet.trim().toUpperCase();
                                
                                let limpo = String(valorSheet).replace(/,/g, '.').replace(/[^\d.-]/g, '');
                                let valorNum = parseFloat(limpo);
                                
                                if (!isNaN(valorNum) && valorNum > 0) {
                                    if (!ultimosRegistros[frotaSheet] || rowIndex >= ultimosRegistros[frotaSheet].index) {
                                        ultimosRegistros[frotaSheet] = { value: valorNum, index: rowIndex };
                                    }
                                }
                            }
                        }
                        
                        for (const [frotaId, record] of Object.entries(ultimosRegistros)) {
                            let valorFinal = Math.round(record.value); 
                            
                            let queryRev = window.supabaseClient.from('manutencao_revisoes').select('*').or(`placa.eq."${frotaId}",numero_frota.eq."${frotaId}"`);
                            if (filialId !== null) queryRev = queryRev.eq('filial_id', filialId);
                            const { data: rev } = await queryRev.maybeSingle();
                            
                            if (rev && rev.id) {
                                if (valorFinal > (rev.km_atual || 0)) {
                                    await window.supabaseClient.from('manutencao_revisoes').update({ km_atual: valorFinal }).eq('id', rev.id);
                                    veiculosAtualizados++;
                                }
                            } else {
                                const frotaIdNorm = _normalizarPlacaRev(frotaId);
                                const f = frotasBase.find(item =>
                                    _normalizarPlacaRev(item.cavalo) === frotaIdNorm ||
                                    _normalizarTextoRev(item.go) === frotaId ||
                                    _normalizarTextoRev(item.numero_frota) === frotaId
                                );

                                if (f) {
                                    const placaReal = f.cavalo || f.go || frotaId;
                                    const numFrotaReal = f.numero_frota || f.go || frotaId;

                                    let checkDeNovo = window.supabaseClient.from('manutencao_revisoes').select('id, km_atual').or(`placa.eq."${placaReal}",numero_frota.eq."${numFrotaReal}"`);
                                    if (filialId !== null) checkDeNovo = checkDeNovo.eq('filial_id', filialId);
                                    const { data: rev2 } = await checkDeNovo.maybeSingle();

                                    if (rev2 && rev2.id) {
                                        if (valorFinal > (rev2.km_atual || 0)) {
                                            await window.supabaseClient.from('manutencao_revisoes').update({ km_atual: valorFinal }).eq('id', rev2.id);
                                            veiculosAtualizados++;
                                        }
                                    } else {
                                        await window.supabaseClient.from('manutencao_revisoes').insert([{
                                            placa: placaReal, numero_frota: numFrotaReal, tipo: f.categoria || 'GRUA',
                                            km_atual: valorFinal, km_ultima_revisao: valorFinal, km_proxima_revisao: 0, quantidade_revisoes: 0, filial_id: filialId
                                        }]);
                                        veiculosAtualizados++;
                                    }
                                }
                            }
                        }
                        
                        if (veiculosAtualizados > 0) {
                            console.log(`Planilha sincronizada. ${veiculosAtualizados} equipamentos atualizados.`);
                        }
                        resolve();
                    } catch (err) {
                        reject(err);
                    }
                },
                error: function(error) {
                    reject(error);
                }
            });
        });
    } catch (e) {
        console.error("Erro na integração com Google Sheets:", e);
    }
};