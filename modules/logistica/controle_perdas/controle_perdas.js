// ==================== modules/logistica/controle_perdas/controle_perdas.js ====================

window._dadosControlePerdas = [];
window._dadosControlePerdasFiltrados = [];
window._frotasControlePerdas = [];
window._motoristasControlePerdas = [];

const _TIPOS_PERDA_PADRAO = [
    'ABASTECIMENTO',
    'CARREGAMENTO',
    'FILA DE CAMPO',
    'TROCA DE TURNO',
    'DESLOCAMENTO',
    'INTERDIÇÃO',
    'RODOVIA',
    'S.O.S'
];

function _getSupabasePerdas() {
    if (typeof supabaseClient !== 'undefined' && supabaseClient) return supabaseClient;
    if (window.supabaseClient) return window.supabaseClient;
    if (typeof db !== 'undefined' && db && db.supabase) return db.supabase;
    if (typeof _supabase !== 'undefined' && _supabase) return _supabase;
    return null;
}

function _getUsuarioSessaoPerdas() {
    if (window.currentUser) return window.currentUser;
    if (typeof currentUser !== 'undefined' && currentUser) return currentUser;
    return null;
}

function _normalizarPlacaPerdas(valor) {
    return String(valor || '').toUpperCase().replace(/[^A-Z0-9]/g, '').trim();
}

function _escaparHtmlPerdas(texto) {
    if (!texto) return '';
    return String(texto)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function _formatarDataLocalISO(dateObj) {
    const ano = dateObj.getFullYear();
    const mes = String(dateObj.getMonth() + 1).padStart(2, '0');
    const dia = String(dateObj.getDate()).padStart(2, '0');
    return `${ano}-${mes}-${dia}`;
}

function _somarDiasISO(dataIso, dias) {
    if (!dataIso) return '';
    const [ano, mes, dia] = dataIso.split('-').map(Number);
    const dt = new Date(ano, mes - 1, dia + dias);
    return _formatarDataLocalISO(dt);
}

function _getDataInicioItem(item) {
    return item.data_inicio || item.data || '';
}

function _getDataFimItem(item) {
    if (item.data_fim) return item.data_fim;
    const dIni = _getDataInicioItem(item);
    if (!dIni) return '';
    if (item.hora_inicio && item.hora_fim && item.hora_fim.slice(0, 5) < item.hora_inicio.slice(0, 5)) {
        return _somarDiasISO(dIni, 1);
    }
    return dIni;
}

function _getConfigClientePerdas() {
    const usr = _getUsuarioSessaoPerdas();
    const filialId = (usr && usr.filial_id != null)
        ? String(usr.filial_id).trim()
        : '';

    if (filialId === '1') {
        return {
            cliente: 'SUZANO',
            serranalog: 'SERRANALOG',
            titulo: 'SUZANO X SERRANALOG'
        };
    }

    return {
        cliente: 'VERACEL',
        serranalog: 'SERRANALOG',
        titulo: 'VERACEL X SERRANALOG'
    };
}

function _aplicarLabelsFilialPerdas() {
    const cfg = _getConfigClientePerdas();

    const elKpiCliente = document.getElementById('labelKpiPerdasCliente');
    const elKpiSrl = document.getElementById('labelKpiPerdasSerranalog');
    const elFiltroLabel = document.getElementById('labelFiltroPerdaResp');
    const elThResp = document.getElementById('thPerdaResp');
    const elModalLabel = document.getElementById('labelModalPerdaResp');

    if (elKpiCliente) elKpiCliente.textContent = `Responsabilidade ${cfg.cliente}`;
    if (elKpiSrl) elKpiSrl.textContent = `Responsabilidade ${cfg.serranalog}`;
    if (elFiltroLabel) elFiltroLabel.textContent = cfg.titulo;
    if (elThResp) elThResp.textContent = cfg.titulo;
    if (elModalLabel) elModalLabel.textContent = `${cfg.titulo} *`;

    const selFiltro = document.getElementById('filtroPerdaResp');
    if (selFiltro) {
        const valorAtual = selFiltro.value;
        selFiltro.innerHTML = `
            <option value="">Todos</option>
            <option value="${cfg.cliente}">${cfg.cliente}</option>
            <option value="${cfg.serranalog}">${cfg.serranalog}</option>
            <option value="OUTROS">OUTROS</option>
        `;
        if ([cfg.cliente, cfg.serranalog, 'OUTROS'].includes(valorAtual)) {
            selFiltro.value = valorAtual;
        }
    }

    const selModal = document.getElementById('perdaVccSrl');
    if (selModal) {
        const valorAtual = selModal.value;
        selModal.innerHTML = `
            <option value="">Selecione...</option>
            <option value="${cfg.cliente}">${cfg.cliente}</option>
            <option value="${cfg.serranalog}">${cfg.serranalog}</option>
            <option value="OUTROS">OUTROS</option>
        `;
        if ([cfg.cliente, cfg.serranalog, 'OUTROS'].includes(valorAtual)) {
            selModal.value = valorAtual;
        }
    }
}

function _gerarOptionsFrotasPerdas(valorSelecionado = '') {
    let options = `<option value="">Selecione a frota...</option>`;
    let encontrou = false;
    const valUpper = String(valorSelecionado || '').trim().toUpperCase();
    const valPlacaNorm = _normalizarPlacaPerdas(valUpper);

    window._frotasControlePerdas.forEach(f => {
        const num = String(f.numero_frota || '').trim().toUpperCase();
        const placa = String(f.cavalo || '').trim().toUpperCase();
        const label = (num && placa && num !== placa) ? `${num} - ${placa}` : (num || placa);
        const val = label;
        const placaNorm = _normalizarPlacaPerdas(placa);

        let selected = '';
        if (valUpper && (val === valUpper || num === valUpper || placa === valUpper || (placaNorm && placaNorm === valPlacaNorm))) {
            encontrou = true;
            selected = 'selected';
        }

        options += `<option value="${_escaparHtmlPerdas(val)}" data-placa="${_escaparHtmlPerdas(placa)}" data-numero="${_escaparHtmlPerdas(num)}" ${selected}>${_escaparHtmlPerdas(label)}</option>`;
    });

    if (valUpper && !encontrou) {
        const partes = valUpper.split(' - ');
        const placaFallback = partes.length > 1 ? partes[partes.length - 1].trim() : valUpper;
        options += `<option value="${_escaparHtmlPerdas(valUpper)}" data-placa="${_escaparHtmlPerdas(placaFallback)}" data-numero="${_escaparHtmlPerdas(valUpper)}" selected>${_escaparHtmlPerdas(valUpper)}</option>`;
    }

    return options;
}

function _gerarOptionsMotoristasPerdas(valorSelecionado = '') {
    let options = `<option value="">Selecione o motorista...</option>`;
    let encontrou = false;
    const valUpper = String(valorSelecionado || '').trim().toUpperCase();

    window._motoristasControlePerdas.forEach(m => {
        const nome = String(m.nome || '').trim().toUpperCase();
        if (!nome) return;
        let selected = '';
        if (valUpper && nome === valUpper) {
            encontrou = true;
            selected = 'selected';
        }
        options += `<option value="${_escaparHtmlPerdas(nome)}" ${selected}>${_escaparHtmlPerdas(nome)}</option>`;
    });

    if (valUpper && !encontrou) {
        options += `<option value="${_escaparHtmlPerdas(valUpper)}" selected>${_escaparHtmlPerdas(valUpper)}</option>`;
    }

    return options;
}

function _atualizarNumeracaoLinhasFrotaPerda() {
    const container = document.getElementById('containerFrotasPerda');
    if (!container) return;

    const linhas = container.querySelectorAll('.linha-frota-perda');
    linhas.forEach((linha, idx) => {
        const titulo = linha.querySelector('.titulo-linha-frota');
        if (titulo) titulo.textContent = `Frota #${idx + 1}`;

        const btnRemover = linha.querySelector('.btn-remover-frota');
        if (btnRemover) {
            btnRemover.style.display = linhas.length > 1 ? 'inline-flex' : 'none';
        }
    });

    const badge = document.getElementById('badgeQtdFrotasPerda');
    if (badge) {
        badge.textContent = linhas.length === 1 ? '1 frota' : `${linhas.length} frotas`;
    }
}

window.adicionarLinhaFrotaPerda = function(dados = null) {
    const container = document.getElementById('containerFrotasPerda');
    if (!container) return;

    const hojeIso = _formatarDataLocalISO(new Date());
    const linhasExistentes = container.querySelectorAll('.linha-frota-perda');
    const ultimaLinha = linhasExistentes.length ? linhasExistentes[linhasExistentes.length - 1] : null;

    const dataIniPadrao = dados?.data_inicio || ultimaLinha?.querySelector('.campo-data-inicio')?.value || hojeIso;
    const dataFimPadrao = dados?.data_fim || ultimaLinha?.querySelector('.campo-data-fim')?.value || dataIniPadrao;
    const horaIniPadrao = dados?.hora_inicio ? dados.hora_inicio.slice(0, 5) : '';
    const horaFimPadrao = dados?.hora_fim ? dados.hora_fim.slice(0, 5) : '';
    const statusCargaPadrao = (dados?.status_carga || '').toUpperCase().trim();
    const frotaPadrao = (dados?.frota || '').toUpperCase().trim();
    const motoristaPadrao = (dados?.motorista || '').toUpperCase().trim();
    const tempoTotalPadrao = dados?.tempo_total || '';

    const card = document.createElement('div');
    card.className = 'linha-frota-perda bg-slate-900/70 border border-slate-700/80 rounded-xl p-3.5 shadow-sm';
    card.innerHTML = `
        <div class="flex items-center justify-between mb-3 pb-2 border-b border-slate-800">
            <span class="titulo-linha-frota text-xs font-bold uppercase tracking-wider text-sky-400">Frota #1</span>
            <button type="button" onclick="removerLinhaFrotaPerda(this)" class="btn-remover-frota text-rose-400 hover:text-rose-300 hover:bg-rose-500/10 px-2 py-1 rounded text-[11px] font-semibold items-center gap-1 transition" style="display: none;">
                <i class="fas fa-trash-alt"></i> Remover
            </button>
        </div>

        <div class="grid grid-cols-1 md:grid-cols-4 gap-3 mb-3">
            <div class="form-group-dark">
                <label>FROTA *</label>
                <select required onchange="aoSelecionarFrotaLinhaPerda(this)" class="dark-select campo-frota">
                    ${_gerarOptionsFrotasPerdas(frotaPadrao)}
                </select>
            </div>
            <div class="form-group-dark">
                <label>PLACA (Automático)</label>
                <input type="text" readonly placeholder="Selecione a frota..." class="dark-select uppercase font-bold text-sky-300 campo-placa" style="background: rgba(15,23,42,0.8);">
            </div>
            <div class="form-group-dark">
                <label>MOTORISTA</label>
                <select class="dark-select campo-motorista">
                    ${_gerarOptionsMotoristasPerdas(motoristaPadrao)}
                </select>
            </div>
            <div class="form-group-dark">
                <label>STATUS CARGA *</label>
                <select required class="dark-select campo-status-carga">
                    <option value="">Selecione...</option>
                    <option value="VAZIO" ${statusCargaPadrao === 'VAZIO' ? 'selected' : ''}>VAZIO</option>
                    <option value="CARREGADA" ${statusCargaPadrao === 'CARREGADA' ? 'selected' : ''}>CARREGADA</option>
                </select>
            </div>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-3">
            <div class="form-group-dark">
                <label>DATA INÍCIO *</label>
                <input type="date" required value="${_escaparHtmlPerdas(dataIniPadrao)}" onchange="aoAlterarDataInicioLinhaPerda(this)" class="dark-select campo-data-inicio">
            </div>
            <div class="form-group-dark">
                <label>HORA INÍCIO *</label>
                <input type="time" required value="${_escaparHtmlPerdas(horaIniPadrao)}" onchange="calcularTempoLinhaPerda(this)" class="dark-select campo-hora-inicio">
            </div>
            <div class="form-group-dark">
                <label>DATA FIM *</label>
                <input type="date" required value="${_escaparHtmlPerdas(dataFimPadrao)}" onchange="calcularTempoLinhaPerda(this)" class="dark-select campo-data-fim">
            </div>
            <div class="form-group-dark">
                <label>HORA FIM *</label>
                <input type="time" required value="${_escaparHtmlPerdas(horaFimPadrao)}" onchange="calcularTempoLinhaPerda(this)" class="dark-select campo-hora-fim">
            </div>
            <div class="form-group-dark">
                <label>TEMPO TOTAL</label>
                <input type="text" readonly value="${_escaparHtmlPerdas(tempoTotalPadrao)}" placeholder="00:00" class="dark-select font-bold text-amber-400 campo-tempo-total" style="background: rgba(15,23,42,0.8);">
            </div>
        </div>
    `;

    container.appendChild(card);

    const selFrota = card.querySelector('.campo-frota');
    if (selFrota) window.aoSelecionarFrotaLinhaPerda(selFrota);

    const inpHoraIni = card.querySelector('.campo-hora-inicio');
    if (inpHoraIni && horaIniPadrao && horaFimPadrao) {
        window.calcularTempoLinhaPerda(inpHoraIni);
    }

    _atualizarNumeracaoLinhasFrotaPerda();
};

window.removerLinhaFrotaPerda = function(btn) {
    const linha = btn?.closest('.linha-frota-perda');
    if (!linha) return;
    linha.remove();
    _atualizarNumeracaoLinhasFrotaPerda();
};

window.aoSelecionarFrotaLinhaPerda = function(selectEl) {
    const linha = selectEl?.closest('.linha-frota-perda');
    if (!linha) return;
    const inpPlaca = linha.querySelector('.campo-placa');
    if (!inpPlaca) return;

    const opt = selectEl.options[selectEl.selectedIndex];
    if (opt && opt.dataset && opt.dataset.placa) {
        inpPlaca.value = opt.dataset.placa;
    } else {
        inpPlaca.value = '';
    }
};

window.aoAlterarDataInicioLinhaPerda = function(inputEl) {
    const linha = inputEl?.closest('.linha-frota-perda');
    if (!linha) return;
    const inpDataFim = linha.querySelector('.campo-data-fim');
    if (inpDataFim && inputEl.value && (!inpDataFim.value || inpDataFim.value < inputEl.value)) {
        inpDataFim.value = inputEl.value;
    }
    window.calcularTempoLinhaPerda(inputEl);
};

window.calcularTempoLinhaPerda = function(el) {
    const linha = el?.closest('.linha-frota-perda');
    if (!linha) return;

    const dataIni = linha.querySelector('.campo-data-inicio')?.value;
    const horaIni = linha.querySelector('.campo-hora-inicio')?.value;
    const dataFim = linha.querySelector('.campo-data-fim')?.value;
    const horaFim = linha.querySelector('.campo-hora-fim')?.value;
    const campoTotal = linha.querySelector('.campo-tempo-total');
    if (!campoTotal) return;

    if (dataIni && horaIni && dataFim && horaFim) {
        const diffMin = _calcularMinutosEntreDataHora(dataIni, horaIni, dataFim, horaFim);
        if (diffMin < 0) {
            campoTotal.value = 'INVÁLIDO';
            campoTotal.classList.remove('text-amber-400');
            campoTotal.classList.add('text-rose-400');
        } else {
            campoTotal.value = _formatarMinutosParaHHMM(diffMin);
            campoTotal.classList.remove('text-rose-400');
            campoTotal.classList.add('text-amber-400');
        }
    } else {
        campoTotal.value = '';
        campoTotal.classList.remove('text-rose-400');
        campoTotal.classList.add('text-amber-400');
    }
};

window.carregarListasAuxiliaresPerdas = async function() {
    const sb = _getSupabasePerdas();
    if (!sb) return;

    const usr = _getUsuarioSessaoPerdas();
    const filialId = (usr && usr.filial_id && usr.filial_id !== 'CENTRAL')
        ? usr.filial_id
        : null;

    // 1. Carregar Frotas diretamente de frotas_documentos (ativos e reserva, sem semirreboques avulsos)
    try {
        let queryFrotas = sb
            .from('frotas_documentos')
            .select('id, placa, apelido, numero_go, tipo_veiculo, ativo, status_operacional, filial_id')
            .eq('ativo', true);

        if (filialId) {
            queryFrotas = queryFrotas.eq('filial_id', Number(filialId));
        }

        const { data: docs, error: errFrotas } = await queryFrotas;
        if (errFrotas) throw errFrotas;

        const mapaPlacasUnicas = new Map();
        (docs || []).forEach(f => {
            if (f.ativo === false) return;
            const stOp = String(f.status_operacional || 'ATIVO').trim().toUpperCase();
            if (stOp === 'INATIVO') return;

            const tipoNorm = String(f.tipo_veiculo || '')
                .trim()
                .toUpperCase()
                .normalize('NFD')
                .replace(/[\u0300-\u036f]/g, '');

            // Ignora semirreboques / reboques individuais
            if (
                tipoNorm.includes('SEMI') ||
                tipoNorm.includes('REBOQUE') ||
                tipoNorm === 'CARRETA'
            ) {
                return;
            }

            const placa = _normalizarPlacaPerdas(f.placa) || String(f.numero_go || f.apelido || '').trim().toUpperCase();
            if (!placa) return;

            const numFrota = String(f.apelido || f.numero_go || '').trim().toUpperCase();
            if (!mapaPlacasUnicas.has(placa)) {
                mapaPlacasUnicas.set(placa, {
                    id: f.id,
                    numero_frota: numFrota,
                    cavalo: placa,
                    tipo_veiculo: f.tipo_veiculo || '',
                    status_operacional: stOp,
                    filial_id: f.filial_id
                });
            }
        });

        window._frotasControlePerdas = Array.from(mapaPlacasUnicas.values()).sort((a, b) => {
            const numA = String(a.numero_frota || a.cavalo || '');
            const numB = String(b.numero_frota || b.cavalo || '');
            return numA.localeCompare(numB, 'pt-BR', { numeric: true });
        });
    } catch (err) {
        console.error('[Controle de Perdas] Erro ao carregar frotas:', err);
        window._frotasControlePerdas = [];
    }

    // 2. Carregar Motoristas (rh_colaboradores)
    try {
        let queryColab = sb
            .from('rh_colaboradores')
            .select('id, nome, funcao, status, filial_id')
            .order('nome', { ascending: true });

        if (filialId) {
            queryColab = queryColab.eq('filial_id', Number(filialId));
        }

        const { data: colabs, error: errColabs } = await queryColab;
        if (errColabs) throw errColabs;

        const ativos = (colabs || []).filter(c => !c.status || String(c.status).toUpperCase() === 'ATIVO');
        const somenteMotoristas = ativos.filter(c => String(c.funcao || '').toUpperCase().includes('MOTORISTA'));

        window._motoristasControlePerdas = somenteMotoristas.length > 0 ? somenteMotoristas : ativos;
    } catch (err) {
        console.error('[Controle de Perdas] Erro ao carregar motoristas:', err);
        window._motoristasControlePerdas = [];
    }
};

window.aoAlterarRespPerda = function() {
    const sel = document.getElementById('perdaVccSrl');
    const inpOutro = document.getElementById('perdaVccSrlOutro');
    if (!sel || !inpOutro) return;

    if (sel.value === 'OUTROS') {
        inpOutro.style.display = 'block';
        inpOutro.required = true;
        inpOutro.focus();
    } else {
        inpOutro.style.display = 'none';
        inpOutro.required = false;
        inpOutro.value = '';
    }
};

window.aoAlterarTipoPerda = function() {
    const sel = document.getElementById('perdaTipo');
    const inpOutro = document.getElementById('perdaTipoOutro');
    if (!sel || !inpOutro) return;

    if (sel.value === 'OUTROS') {
        inpOutro.style.display = 'block';
        inpOutro.required = true;
        inpOutro.focus();
    } else {
        inpOutro.style.display = 'none';
        inpOutro.required = false;
        inpOutro.value = '';
    }
};

window.initControlePerdas = async function() {
    const hoje = new Date();
    const primeiroDia = new Date(hoje.getFullYear(), hoje.getMonth(), 1);

    const inpIni = document.getElementById('filtroPerdaDataIni');
    const inpFim = document.getElementById('filtroPerdaDataFim');

    if (inpIni && !inpIni.value) inpIni.value = _formatarDataLocalISO(primeiroDia);
    if (inpFim && !inpFim.value) inpFim.value = _formatarDataLocalISO(hoje);

    _aplicarLabelsFilialPerdas();
    await Promise.all([
        window.carregarListasAuxiliaresPerdas(),
        window.carregarControlePerdas()
    ]);
};

window.carregarControlePerdas = async function() {
    const tbody = document.getElementById('tbodyControlePerdas');
    if (tbody) {
        tbody.innerHTML = `<tr><td colspan="17" class="p-8 text-center text-slate-400"><i class="fas fa-spinner fa-spin mr-2"></i> Carregando registros...</td></tr>`;
    }

    const sb = _getSupabasePerdas();
    if (!sb) {
        if (tbody) tbody.innerHTML = `<tr><td colspan="17" class="p-6 text-center text-rose-400">Erro: Conexão com banco de dados não encontrada.</td></tr>`;
        return;
    }

    try {
        const usr = _getUsuarioSessaoPerdas();
        let query = sb.from('logistica_controle_perdas')
            .select('*')
            .order('data', { ascending: false })
            .order('hora_inicio', { ascending: false })
            .limit(5000);

        if (usr && usr.filial_id && usr.filial_id !== 'CENTRAL') {
            query = query.eq('filial_id', String(usr.filial_id));
        }

        const { data, error } = await query;
        if (error) throw error;

        window._dadosControlePerdas = data || [];
        window.filtrarControlePerdas();
    } catch (err) {
        console.error('[Controle de Perdas] Erro ao carregar:', err);
        if (tbody) {
            tbody.innerHTML = `<tr><td colspan="17" class="p-6 text-center text-rose-400">Erro ao carregar dados: ${err.message}</td></tr>`;
        }
    }
};

window.filtrarControlePerdas = function() {
    const dataIni = document.getElementById('filtroPerdaDataIni')?.value || '';
    const dataFim = document.getElementById('filtroPerdaDataFim')?.value || '';
    const turno = (document.getElementById('filtroPerdaTurno')?.value || '').toUpperCase();
    const resp = (document.getElementById('filtroPerdaResp')?.value || '').toUpperCase();
    const busca = (document.getElementById('filtroPerdaBusca')?.value || '').toLowerCase().trim();
    const cfg = _getConfigClientePerdas();

    window._dadosControlePerdasFiltrados = window._dadosControlePerdas.filter(item => {
        const itemDataIni = _getDataInicioItem(item);
        const itemDataFim = _getDataFimItem(item) || itemDataIni;

        if (dataIni && itemDataFim < dataIni) return false;
        if (dataFim && itemDataIni > dataFim) return false;
        if (turno && (item.turno || '').toUpperCase().trim() !== turno) return false;

        if (resp) {
            const itemResp = (item.vcc_x_srl || '').toUpperCase().trim();
            if (resp === cfg.cliente) {
                if (itemResp !== cfg.cliente && itemResp !== 'VCC') return false;
            } else if (resp === cfg.serranalog) {
                if (itemResp !== cfg.serranalog && itemResp !== 'SRL') return false;
            } else if (resp === 'OUTROS') {
                const conhecidos = ['VCC', 'SRL', 'VERACEL', 'SUZANO', 'SERRANALOG'];
                if (conhecidos.includes(itemResp)) return false;
            } else if (itemResp !== resp) {
                return false;
            }
        }

        if (busca) {
            const texto = [
                item.controlador,
                item.frota,
                item.status_carga,
                item.motorista,
                item.tipo_perda,
                item.vcc_x_srl,
                item.local,
                item.descricao,
                item.plano_acao,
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

function _calcularMinutosEntreDataHora(dataIni, horaIni, dataFim, horaFim) {
    if (!dataIni || !horaIni || !dataFim || !horaFim) return 0;

    const [y1, m1, d1] = dataIni.split('-').map(Number);
    const [h1, min1] = horaIni.slice(0, 5).split(':').map(Number);

    const [y2, m2, d2] = dataFim.split('-').map(Number);
    const [h2, min2] = horaFim.slice(0, 5).split(':').map(Number);

    const dtIni = new Date(y1, m1 - 1, d1, h1, min1, 0, 0);
    const dtFim = new Date(y2, m2 - 1, d2, h2, min2, 0, 0);

    return Math.round((dtFim.getTime() - dtIni.getTime()) / 60000);
}

window.atualizarKPIsPerdas = function() {
    const lista = window._dadosControlePerdasFiltrados;
    let totalMin = 0;
    let minCliente = 0;
    let minSRL = 0;

    lista.forEach(item => {
        const dIni = _getDataInicioItem(item);
        const dFim = _getDataFimItem(item);
        const mins = item.tempo_minutos != null
            ? Number(item.tempo_minutos)
            : Math.max(0, _calcularMinutosEntreDataHora(dIni, item.hora_inicio, dFim, item.hora_fim));

        totalMin += mins;
        const resp = (item.vcc_x_srl || '').toUpperCase().trim();
        if (resp === 'VCC' || resp === 'VERACEL' || resp === 'SUZANO') minCliente += mins;
        if (resp === 'SRL' || resp === 'SERRANALOG') minSRL += mins;
    });

    const elTotal = document.getElementById('kpiPerdasTotal');
    const elTempo = document.getElementById('kpiPerdasTempo');
    const elVCC = document.getElementById('kpiPerdasVCC');
    const elSRL = document.getElementById('kpiPerdasSRL');

    if (elTotal) elTotal.textContent = lista.length;
    if (elTempo) elTempo.textContent = _formatarMinutosParaHHMM(totalMin);
    if (elVCC) elVCC.textContent = _formatarMinutosParaHHMM(minCliente);
    if (elSRL) elSRL.textContent = _formatarMinutosParaHHMM(minSRL);
};

window.renderizarTabelaPerdas = function() {
    const tbody = document.getElementById('tbodyControlePerdas');
    if (!tbody) return;

    const lista = window._dadosControlePerdasFiltrados;
    if (!lista.length) {
        tbody.innerHTML = `<tr><td colspan="17" class="p-8 text-center text-slate-400">Nenhum registro de perda encontrado para os filtros selecionados.</td></tr>`;
        return;
    }

    tbody.innerHTML = lista.map((item, idx) => {
        const dIni = _getDataInicioItem(item);
        const dFim = _getDataFimItem(item);
        const dataIniBr = dIni ? dIni.split('-').reverse().join('/') : '-';
        const dataFimBr = dFim ? dFim.split('-').reverse().join('/') : '-';
        const virouDia = dIni && dFim && dFim !== dIni;

        const hIni = item.hora_inicio ? item.hora_inicio.slice(0, 5) : '-';
        const hFim = item.hora_fim ? item.hora_fim.slice(0, 5) : '-';
        const resp = (item.vcc_x_srl || '-').toUpperCase().trim();
        const statusCarga = (item.status_carga || '').toUpperCase().trim();

        let badgeResp = `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-600/40 text-slate-300 border border-slate-500/40">${_escaparHtmlPerdas(resp)}</span>`;
        if (resp === 'VCC' || resp === 'VERACEL' || resp === 'SUZANO') {
            badgeResp = `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-500/20 text-sky-300 border border-sky-500/40">${_escaparHtmlPerdas(resp)}</span>`;
        } else if (resp === 'SRL' || resp === 'SERRANALOG') {
            badgeResp = `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-500/20 text-rose-300 border border-rose-500/40">${_escaparHtmlPerdas(resp)}</span>`;
        }

        let badgeCarga = `<span class="text-slate-500">-</span>`;
        if (statusCarga === 'CARREGADA') {
            badgeCarga = `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/40">CARREGADA</span>`;
        } else if (statusCarga === 'VAZIO') {
            badgeCarga = `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-600/40 text-slate-200 border border-slate-500/40">VAZIO</span>`;
        }

        const rowBg = idx % 2 === 0 ? 'bg-slate-800/40' : 'bg-slate-900/30';
        const stickyBg = idx % 2 === 0 ? 'bg-slate-800' : 'bg-[#151f32]';

        const motorista = _escaparHtmlPerdas(item.motorista || '-');
        const tipoPerda = _escaparHtmlPerdas(item.tipo_perda || '-');
        const local = _escaparHtmlPerdas(item.local || '-');
        const descricao = _escaparHtmlPerdas(item.descricao || '-');
        const planoAcao = _escaparHtmlPerdas(item.plano_acao || '-');
        const observacoes = _escaparHtmlPerdas(item.observacoes || '-');

        const dataFimHtml = virouDia
            ? `<span class="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30 font-semibold">${dataFimBr}</span>`
            : `<span class="text-slate-300">${dataFimBr}</span>`;

        return `
            <tr class="${rowBg} hover:bg-slate-700/50 transition">
                <td class="px-2 py-2 whitespace-nowrap text-center font-medium text-slate-200">${dataIniBr}</td>
                <td class="px-2 py-2 whitespace-nowrap text-center text-slate-300">${_escaparHtmlPerdas(item.turno || '-')}</td>
                <td class="px-2 py-2 whitespace-nowrap text-slate-300">${_escaparHtmlPerdas(item.controlador || '-')}</td>
                <td class="px-2 py-2 whitespace-nowrap text-center font-bold text-white">${_escaparHtmlPerdas(item.frota || '-')}</td>
                <td class="px-2 py-2 whitespace-nowrap text-center">${badgeCarga}</td>
                <td class="px-2 py-2 max-w-[150px] truncate text-slate-200" title="${motorista}">${motorista}</td>
                <td class="px-2 py-2 max-w-[120px] truncate text-slate-200" title="${tipoPerda}">${tipoPerda}</td>
                <td class="px-2 py-2 whitespace-nowrap text-center">${badgeResp}</td>
                <td class="px-2 py-2 max-w-[110px] truncate text-slate-200" title="${local}">${local}</td>
                <td class="px-2 py-2 max-w-[220px] truncate text-slate-300" title="${descricao}">${descricao}</td>
                <td class="px-2 py-2 whitespace-nowrap text-center font-mono text-slate-200">${hIni}</td>
                <td class="px-2 py-2 whitespace-nowrap text-center">${dataFimHtml}</td>
                <td class="px-2 py-2 whitespace-nowrap text-center font-mono text-slate-200">${hFim}</td>
                <td class="px-2 py-2 whitespace-nowrap text-center font-mono font-bold text-amber-400">${_escaparHtmlPerdas(item.tempo_total || '-')}</td>
                <td class="px-2 py-2 max-w-[220px] truncate text-emerald-300" title="${planoAcao}">${planoAcao}</td>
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

window.abrirModalPerda = async function() {
    const form = document.getElementById('formControlePerda');
    if (form) form.reset();

    _aplicarLabelsFilialPerdas();

    if (!window._frotasControlePerdas.length || !window._motoristasControlePerdas.length) {
        await window.carregarListasAuxiliaresPerdas();
    }

    document.getElementById('perdaId').value = '';
    document.getElementById('tituloModalPerda').innerHTML = `<i class="fas fa-exclamation-circle text-amber-400 mr-2"></i>Registrar Perda`;

    const btnAdd = document.getElementById('btnAdicionarFrotaPerda');
    if (btnAdd) btnAdd.style.display = 'inline-flex';

    const container = document.getElementById('containerFrotasPerda');
    if (container) container.innerHTML = '';
    window.adicionarLinhaFrotaPerda();

    const usr = _getUsuarioSessaoPerdas();
    if (usr && usr.username) {
        document.getElementById('perdaControlador').value = usr.username.toUpperCase();
    }

    window.aoAlterarRespPerda();
    window.aoAlterarTipoPerda();

    const modal = document.getElementById('modalControlePerda');
    if (modal) modal.style.display = 'flex';
};

window.fecharModalPerda = function() {
    const modal = document.getElementById('modalControlePerda');
    if (modal) modal.style.display = 'none';
};

window.editarControlePerda = async function(id) {
    const item = window._dadosControlePerdas.find(r => r.id === id);
    if (!item) return;

    _aplicarLabelsFilialPerdas();

    if (!window._frotasControlePerdas.length || !window._motoristasControlePerdas.length) {
        await window.carregarListasAuxiliaresPerdas();
    }

    const dIni = _getDataInicioItem(item);
    const dFim = _getDataFimItem(item);

    document.getElementById('perdaId').value = item.id;
    document.getElementById('tituloModalPerda').innerHTML = `<i class="fas fa-edit text-blue-400 mr-2"></i>Editar Registro de Perda`;
    document.getElementById('perdaTurno').value = (item.turno || '').toUpperCase().trim();
    document.getElementById('perdaControlador').value = item.controlador || '';

    const btnAdd = document.getElementById('btnAdicionarFrotaPerda');
    if (btnAdd) btnAdd.style.display = 'none';

    const container = document.getElementById('containerFrotasPerda');
    if (container) container.innerHTML = '';

    window.adicionarLinhaFrotaPerda({
        frota: item.frota || '',
        motorista: item.motorista || '',
        status_carga: item.status_carga || '',
        data_inicio: dIni,
        hora_inicio: item.hora_inicio || '',
        data_fim: dFim,
        hora_fim: item.hora_fim || '',
        tempo_total: item.tempo_total || ''
    });

    // Responsabilidade (Cliente x Serranalog ou Outros)
    const cfg = _getConfigClientePerdas();
    const respSalva = (item.vcc_x_srl || '').toUpperCase().trim();
    const selResp = document.getElementById('perdaVccSrl');
    const inpRespOutro = document.getElementById('perdaVccSrlOutro');

    if (respSalva === cfg.cliente || respSalva === 'VCC') {
        selResp.value = cfg.cliente;
        window.aoAlterarRespPerda();
    } else if (respSalva === cfg.serranalog || respSalva === 'SRL') {
        selResp.value = cfg.serranalog;
        window.aoAlterarRespPerda();
    } else if (respSalva) {
        selResp.value = 'OUTROS';
        window.aoAlterarRespPerda();
        if (inpRespOutro) inpRespOutro.value = respSalva;
    } else {
        selResp.value = '';
        window.aoAlterarRespPerda();
    }

    // Tipo de Perda (Padrão ou Outros)
    const tipoSalvo = (item.tipo_perda || '').toUpperCase().trim();
    const selTipo = document.getElementById('perdaTipo');
    const inpTipoOutro = document.getElementById('perdaTipoOutro');

    if (_TIPOS_PERDA_PADRAO.includes(tipoSalvo)) {
        selTipo.value = tipoSalvo;
        window.aoAlterarTipoPerda();
    } else if (tipoSalvo) {
        selTipo.value = 'OUTROS';
        window.aoAlterarTipoPerda();
        if (inpTipoOutro) inpTipoOutro.value = tipoSalvo;
    } else {
        selTipo.value = '';
        window.aoAlterarTipoPerda();
    }

    document.getElementById('perdaLocal').value = item.local || '';
    document.getElementById('perdaDescricao').value = item.descricao || '';
    document.getElementById('perdaPlanoAcao').value = item.plano_acao || '';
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
    const linhas = Array.from(document.querySelectorAll('#containerFrotasPerda .linha-frota-perda'));

    if (!linhas.length) return;

    const selResp = document.getElementById('perdaVccSrl').value;
    const respFinal = selResp === 'OUTROS'
        ? document.getElementById('perdaVccSrlOutro').value.trim().toUpperCase()
        : selResp;

    const selTipo = document.getElementById('perdaTipo').value;
    const tipoFinal = selTipo === 'OUTROS'
        ? document.getElementById('perdaTipoOutro').value.trim().toUpperCase()
        : selTipo;

    const usr = _getUsuarioSessaoPerdas();
    const dadosComuns = {
        filial_id: (usr && usr.filial_id) ? String(usr.filial_id) : null,
        turno: document.getElementById('perdaTurno').value,
        controlador: document.getElementById('perdaControlador').value.trim().toUpperCase(),
        tipo_perda: tipoFinal,
        vcc_x_srl: respFinal,
        local: document.getElementById('perdaLocal').value.trim().toUpperCase(),
        descricao: document.getElementById('perdaDescricao').value.trim().toUpperCase(),
        plano_acao: document.getElementById('perdaPlanoAcao').value.trim().toUpperCase(),
        observacoes: document.getElementById('perdaObservacoes').value.trim().toUpperCase(),
        created_by: (usr && usr.username) ? usr.username : null
    };

    const payloads = [];

    for (let i = 0; i < linhas.length; i++) {
        const linha = linhas[i];
        const dataInicio = linha.querySelector('.campo-data-inicio')?.value || '';
        const horaInicio = linha.querySelector('.campo-hora-inicio')?.value || '';
        const dataFim = linha.querySelector('.campo-data-fim')?.value || '';
        const horaFim = linha.querySelector('.campo-hora-fim')?.value || '';
        const frota = (linha.querySelector('.campo-frota')?.value || '').trim().toUpperCase();
        const motorista = (linha.querySelector('.campo-motorista')?.value || '').trim().toUpperCase();
        const statusCarga = (linha.querySelector('.campo-status-carga')?.value || '').trim().toUpperCase();

        const tempoMinutos = _calcularMinutosEntreDataHora(dataInicio, horaInicio, dataFim, horaFim);
        if (tempoMinutos < 0) {
            if (typeof Swal !== 'undefined') {
                Swal.fire({
                    icon: 'warning',
                    title: `Período inválido na Frota #${i + 1}`,
                    text: 'A Data/Hora Fim não pode ser anterior à Data/Hora Início. Se a perda virou o dia, ajuste a Data Fim.',
                    background: '#1e293b',
                    color: '#f8fafc'
                });
            } else {
                alert(`Período inválido na Frota #${i + 1}: A Data/Hora Fim não pode ser anterior à Data/Hora Início.`);
            }
            return;
        }

        payloads.push({
            ...dadosComuns,
            data: dataInicio,
            data_inicio: dataInicio,
            data_fim: dataFim,
            frota: frota,
            motorista: motorista,
            status_carga: statusCarga,
            hora_inicio: horaInicio,
            hora_fim: horaFim,
            tempo_total: _formatarMinutosParaHHMM(tempoMinutos),
            tempo_minutos: tempoMinutos
        });
    }

    try {
        if (btn) {
            btn.disabled = true;
            btn.innerHTML = `<i class="fas fa-spinner fa-spin mr-1"></i> Salvando...`;
        }

        let error;
        if (id) {
            const res = await sb.from('logistica_controle_perdas').update(payloads[0]).eq('id', id);
            error = res.error;
        } else {
            const res = await sb.from('logistica_controle_perdas').insert(payloads);
            error = res.error;
        }

        if (error) throw error;

        window.fecharModalPerda();
        await window.carregarControlePerdas();

        if (typeof Swal !== 'undefined') {
            const msgSucesso = id
                ? 'Registro atualizado!'
                : (payloads.length > 1 ? `${payloads.length} perdas registradas!` : 'Perda registrada!');
            Swal.fire({
                icon: 'success',
                title: msgSucesso,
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

    const cfg = _getConfigClientePerdas();
    const linhas = lista.map(item => {
        const dIni = _getDataInicioItem(item);
        const dFim = _getDataFimItem(item);
        return {
            'DATA INÍCIO': dIni ? dIni.split('-').reverse().join('/') : '',
            'TURNO': item.turno || '',
            'CONTROLADOR': item.controlador || '',
            'FROTA': item.frota || '',
            'STATUS CARGA': item.status_carga || '',
            'MOTORISTA': item.motorista || '',
            'TIPO DE PERDA': item.tipo_perda || '',
            [cfg.titulo]: item.vcc_x_srl || '',
            'LOCAL': item.local || '',
            'DESCRIÇÃO': item.descricao || '',
            'HORA INÍCIO': item.hora_inicio ? item.hora_inicio.slice(0, 5) : '',
            'DATA FIM': dFim ? dFim.split('-').reverse().join('/') : '',
            'HORA FIM': item.hora_fim ? item.hora_fim.slice(0, 5) : '',
            'TEMPO TOTAL': item.tempo_total || '',
            'PLANO DE AÇÃO': item.plano_acao || '',
            'OBSERVAÇÕES': item.observacoes || ''
        };
    });

    const ws = XLSX.utils.json_to_sheet(linhas);
    ws['!cols'] = [
        { wch: 13 }, { wch: 12 }, { wch: 16 }, { wch: 18 }, { wch: 14 }, { wch: 28 },
        { wch: 18 }, { wch: 20 }, { wch: 18 }, { wch: 42 }, { wch: 13 },
        { wch: 13 }, { wch: 13 }, { wch: 14 }, { wch: 40 }, { wch: 30 }
    ];

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Controle de Perdas');
    const dataHoje = _formatarDataLocalISO(new Date());
    XLSX.writeFile(wb, `Controle_de_Perdas_${dataHoje}.xlsx`);
};