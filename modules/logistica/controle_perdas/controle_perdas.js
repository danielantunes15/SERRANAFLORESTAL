// ==================== modules/logistica/controle_perdas/controle_perdas.js ====================

window._dadosControlePerdas = [];
window._dadosControlePerdasFiltrados = [];
window._frotasControlePerdas = [];
window._motoristasControlePerdas = [];
window._abaAtualPerdas = 'registros';
window._chartsPerdas = {};
window._timerPerdasAberto = null;
window._removerEvidenciaMarcado = false;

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

const _CAUSAS_RAIZ_SUGESTOES = {
    'ABASTECIMENTO': ['FILA NO POSTO', 'FALTA DE COMBUSTÍVEL', 'BOMBA EM MANUTENÇÃO', 'AGUARDANDO COMBOIO'],
    'CARREGAMENTO': ['FALTA DE GRUA', 'MANUTENÇÃO GRUA', 'TROCA DE BATERIA GRUA', 'MUDANÇA DE TALHÃO', 'FALTA DE MADEIRA', 'AGUARDANDO BALANÇA'],
    'FILA DE CAMPO': ['EXCESSO DE FROTAS NA FRENTE', 'CHUVA / PISTA ESCORREGADIA', 'ATOLAMENTO NA FRENTE', 'GRUA LENTA / QUEBRADA'],
    'TROCA DE TURNO': ['ATRASO DE MOTORISTA', 'FALTA DE MOTORISTA', 'ATRASO TRANSPORTE TURNO', 'CHECKLIST / DDS ESTENDIDO'],
    'DESLOCAMENTO': ['DESVIO DE ROTA', 'ESTRADA EM MANUTENÇÃO', 'TRÂNSITO INTENSO', 'MUDANÇA DE FAZENDA'],
    'INTERDIÇÃO': ['CHUVA FORTE', 'QUEDA DE ÁRVORE', 'MANIFESTAÇÃO / BLOQUEIO', 'OBRA NA VIA', 'ACIDENTE NA RODOVIA'],
    'RODOVIA': ['ACIDENTE TERCEIROS', 'OPERAÇÃO PARE E SIGA', 'FISCALIZAÇÃO / PRF', 'BALANÇA RODOVIÁRIA'],
    'S.O.S': ['FALHA MECÂNICA', 'FALHA ELÉTRICA', 'BORRACHARIA / PNEU', 'ATOLAMENTO', 'QUEBRA DE CONJUNTO', 'FALTA DE AR / FREIO']
};

const _LIMITE_CRITICO_MINUTOS = 120; // 2 horas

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

function _gerarUuidPerdas() {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
        return crypto.randomUUID();
    }
    return 'evt-' + Date.now() + '-' + Math.random().toString(36).slice(2, 10);
}

function _normalizarPlacaPerdas(valor) {
    return String(valor || '').toUpperCase().replace(/[^A-Z0-9]/g, '').trim();
}

function _normalizarTurnoPerdas(valor) {
    const v = String(valor || '').toUpperCase().trim();
    if (v === 'DIA') return 'DIURNO';
    if (v === 'NOITE') return 'NOTURNO';
    return v;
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

function _formatarHoraAtualHHMM(dateObj = new Date()) {
    const h = String(dateObj.getHours()).padStart(2, '0');
    const m = String(dateObj.getMinutes()).padStart(2, '0');
    return `${h}:${m}`;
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

function _isPerdaEmAberto(item) {
    if (!item) return false;
    const st = String(item.status || '').toUpperCase().trim();
    if (st === 'EM_ABERTO') return true;
    if (st === 'ENCERRADO') return false;
    return !item.hora_fim;
}

function _getDataFimItem(item) {
    if (_isPerdaEmAberto(item)) return '';
    if (item.data_fim) return item.data_fim;
    const dIni = _getDataInicioItem(item);
    if (!dIni) return '';
    if (item.hora_inicio && item.hora_fim && item.hora_fim.slice(0, 5) < item.hora_inicio.slice(0, 5)) {
        return _somarDiasISO(dIni, 1);
    }
    return dIni;
}

function _getStatusPlanoItem(item) {
    const st = String(item.status_plano_acao || '').toUpperCase().trim();
    if (st) return st;
    return (item.plano_acao && String(item.plano_acao).trim()) ? 'PENDENTE' : 'NAO_APLICAVEL';
}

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

function _getMinutosItem(item) {
    const dIni = _getDataInicioItem(item);
    if (_isPerdaEmAberto(item)) {
        if (!dIni || !item.hora_inicio) return 0;
        const agora = new Date();
        const mins = _calcularMinutosEntreDataHora(
            dIni,
            item.hora_inicio,
            _formatarDataLocalISO(agora),
            _formatarHoraAtualHHMM(agora)
        );
        return Math.max(0, mins);
    }

    if (item.tempo_minutos != null && !isNaN(Number(item.tempo_minutos))) {
        return Math.max(0, Number(item.tempo_minutos));
    }
    const dFim = _getDataFimItem(item);
    return Math.max(0, _calcularMinutosEntreDataHora(dIni, item.hora_inicio, dFim, item.hora_fim));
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

function _atualizarDatalistLocais() {
    const dl = document.getElementById('listaLocaisPerdas');
    if (!dl) return;

    const locaisSet = new Set(['FÁBRICA', 'PÁTIO', 'POSTO', 'OFICINA', 'RODOVIA']);
    (window._dadosControlePerdas || []).forEach(item => {
        const loc = String(item.local || '').trim().toUpperCase();
        if (loc) locaisSet.add(loc);
    });

    const ordenados = Array.from(locaisSet).sort((a, b) => a.localeCompare(b, 'pt-BR'));
    dl.innerHTML = ordenados.map(l => `<option value="${_escaparHtmlPerdas(l)}"></option>`).join('');
}

function _atualizarDatalistCausasRaiz(tipoSelecionado = '') {
    const dl = document.getElementById('listaCausasRaizPerdas');
    if (!dl) return;

    const causasSet = new Set();
    const tipoUpper = String(tipoSelecionado || '').trim().toUpperCase();

    if (tipoUpper && _CAUSAS_RAIZ_SUGESTOES[tipoUpper]) {
        _CAUSAS_RAIZ_SUGESTOES[tipoUpper].forEach(c => causasSet.add(c));
    } else {
        Object.values(_CAUSAS_RAIZ_SUGESTOES).forEach(arr => arr.forEach(c => causasSet.add(c)));
    }

    (window._dadosControlePerdas || []).forEach(item => {
        const c = String(item.causa_raiz || '').trim().toUpperCase();
        if (c && (!tipoUpper || String(item.tipo_perda || '').toUpperCase().trim() === tipoUpper)) {
            causasSet.add(c);
        }
    });

    const ordenadas = Array.from(causasSet).sort((a, b) => a.localeCompare(b, 'pt-BR'));
    dl.innerHTML = ordenadas.map(c => `<option value="${_escaparHtmlPerdas(c)}"></option>`).join('');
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
    const dataFimPadrao = dados?.hasOwnProperty('data_fim')
        ? (dados.data_fim || '')
        : (ultimaLinha?.querySelector('.campo-data-fim')?.value || '');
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
                <label>DATA FIM <span class="text-slate-500 font-normal">(Opc.)</span></label>
                <input type="date" value="${_escaparHtmlPerdas(dataFimPadrao)}" onchange="calcularTempoLinhaPerda(this)" class="dark-select campo-data-fim">
            </div>
            <div class="form-group-dark">
                <label>HORA FIM <span class="text-slate-500 font-normal">(Opc.)</span></label>
                <input type="time" value="${_escaparHtmlPerdas(horaFimPadrao)}" onchange="aoAlterarHoraFimLinhaPerda(this)" class="dark-select campo-hora-fim">
            </div>
            <div class="form-group-dark">
                <label>TEMPO TOTAL</label>
                <input type="text" readonly value="${_escaparHtmlPerdas(tempoTotalPadrao)}" placeholder="EM ABERTO" class="dark-select font-bold text-amber-400 campo-tempo-total" style="background: rgba(15,23,42,0.8);">
            </div>
        </div>
    `;

    container.appendChild(card);

    const selFrota = card.querySelector('.campo-frota');
    if (selFrota) window.aoSelecionarFrotaLinhaPerda(selFrota);

    const inpHoraIni = card.querySelector('.campo-hora-inicio');
    if (inpHoraIni) window.calcularTempoLinhaPerda(inpHoraIni);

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
    const inpHoraFim = linha.querySelector('.campo-hora-fim');
    if (inpDataFim && inpHoraFim?.value && inputEl.value && (!inpDataFim.value || inpDataFim.value < inputEl.value)) {
        inpDataFim.value = inputEl.value;
    }
    window.calcularTempoLinhaPerda(inputEl);
};

window.aoAlterarHoraFimLinhaPerda = function(inputEl) {
    const linha = inputEl?.closest('.linha-frota-perda');
    if (!linha) return;
    const inpDataIni = linha.querySelector('.campo-data-inicio');
    const inpHoraIni = linha.querySelector('.campo-hora-inicio');
    const inpDataFim = linha.querySelector('.campo-data-fim');

    if (inputEl.value && inpDataFim && !inpDataFim.value && inpDataIni?.value) {
        if (inpHoraIni?.value && inputEl.value < inpHoraIni.value) {
            inpDataFim.value = _somarDiasISO(inpDataIni.value, 1);
        } else {
            inpDataFim.value = inpDataIni.value;
        }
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

    if (!horaFim && !dataFim) {
        campoTotal.value = 'EM ABERTO';
        campoTotal.classList.remove('text-rose-400');
        campoTotal.classList.add('text-amber-400');
        return;
    }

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
        campoTotal.value = 'INCOMPLETO';
        campoTotal.classList.remove('text-amber-400');
        campoTotal.classList.add('text-rose-400');
    }
};

window.aoDigitarPlanoAcaoPerda = function() {
    const txt = document.getElementById('perdaPlanoAcao')?.value?.trim() || '';
    const sel = document.getElementById('perdaStatusPlano');
    if (!sel) return;
    if (txt && sel.value === 'NAO_APLICAVEL') {
        sel.value = 'PENDENTE';
    } else if (!txt && sel.value === 'PENDENTE') {
        sel.value = 'NAO_APLICAVEL';
    }
};

window.aoSelecionarEvidenciaPerda = function(input) {
    const file = input?.files?.[0];
    const container = document.getElementById('previewEvidenciaContainer');
    const img = document.getElementById('previewEvidenciaImg');
    const nome = document.getElementById('previewEvidenciaNome');
    if (!file || !container || !img) return;

    window._removerEvidenciaMarcado = false;
    const reader = new FileReader();
    reader.onload = function(e) {
        img.src = e.target.result;
        if (nome) nome.textContent = file.name;
        container.style.display = 'flex';
    };
    reader.readAsDataURL(file);
};

window.removerEvidenciaPerda = function() {
    const inp = document.getElementById('perdaEvidenciaFile');
    const container = document.getElementById('previewEvidenciaContainer');
    const img = document.getElementById('previewEvidenciaImg');
    const urlAtual = document.getElementById('perdaEvidenciaUrlAtual');
    if (inp) inp.value = '';
    if (img) img.src = '';
    if (container) container.style.display = 'none';
    if (urlAtual) urlAtual.value = '';
    window._removerEvidenciaMarcado = true;
};

async function _uploadEvidenciaPerda(file) {
    const sb = _getSupabasePerdas();
    if (!sb || !file) return null;

    const usr = _getUsuarioSessaoPerdas();
    const pasta = (usr && usr.filial_id) ? String(usr.filial_id) : 'geral';
    const ext = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '');
    const nomeArquivo = `${pasta}/${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${ext}`;

    const { error } = await sb.storage
        .from('perdas-evidencias')
        .upload(nomeArquivo, file, { cacheControl: '3600', upsert: false });

    if (error) {
        console.warn('[Controle de Perdas] Erro ao subir evidência:', error.message);
        throw new Error('Não foi possível enviar a foto de evidência: ' + error.message);
    }

    const { data: pubData } = sb.storage.from('perdas-evidencias').getPublicUrl(nomeArquivo);
    return pubData?.publicUrl || null;
}

window.carregarListasAuxiliaresPerdas = async function() {
    const sb = _getSupabasePerdas();
    if (!sb) return;

    const usr = _getUsuarioSessaoPerdas();
    const filialId = (usr && usr.filial_id && usr.filial_id !== 'CENTRAL')
        ? usr.filial_id
        : null;

    // 1. Carregar Frotas diretamente de frotas_documentos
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

    _atualizarDatalistCausasRaiz(sel.value);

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

window.alternarAbaPerdas = function(aba) {
    window._abaAtualPerdas = aba;
    const secReg = document.getElementById('secaoPerdasRegistros');
    const secPainel = document.getElementById('secaoPerdasPainel');
    const btnReg = document.getElementById('btnAbaPerdasRegistros');
    const btnPainel = document.getElementById('btnAbaPerdasPainel');

    if (aba === 'painel') {
        if (secReg) secReg.style.display = 'none';
        if (secPainel) secPainel.style.display = 'block';
        if (btnPainel) {
            btnPainel.classList.add('bg-blue-600', 'text-white', 'shadow');
            btnPainel.classList.remove('text-slate-300');
        }
        if (btnReg) {
            btnReg.classList.remove('bg-blue-600', 'text-white', 'shadow');
            btnReg.classList.add('text-slate-300');
        }
        window.renderizarPainelPerdas();
    } else {
        if (secReg) secReg.style.display = 'block';
        if (secPainel) secPainel.style.display = 'none';
        if (btnReg) {
            btnReg.classList.add('bg-blue-600', 'text-white', 'shadow');
            btnReg.classList.remove('text-slate-300');
        }
        if (btnPainel) {
            btnPainel.classList.remove('bg-blue-600', 'text-white', 'shadow');
            btnPainel.classList.add('text-slate-300');
        }
    }
};

window.aplicarAtalhoDataPerdas = function(tipo) {
    const hoje = new Date();
    const hojeIso = _formatarDataLocalISO(hoje);
    let ini = hojeIso;
    let fim = hojeIso;

    if (tipo === 'ontem') {
        ini = _somarDiasISO(hojeIso, -1);
        fim = ini;
    } else if (tipo === '7dias') {
        ini = _somarDiasISO(hojeIso, -6);
        fim = hojeIso;
    } else if (tipo === 'mes') {
        const primeiroDia = new Date(hoje.getFullYear(), hoje.getMonth(), 1);
        ini = _formatarDataLocalISO(primeiroDia);
        fim = hojeIso;
    }

    const inpIni = document.getElementById('filtroPerdaDataIni');
    const inpFim = document.getElementById('filtroPerdaDataFim');
    if (inpIni) inpIni.value = ini;
    if (inpFim) inpFim.value = fim;

    window.carregarControlePerdas();
};

window.limparFiltrosPerdas = function() {
    const ids = [
        'filtroPerdaTurno',
        'filtroPerdaResp',
        'filtroPerdaTipo',
        'filtroPerdaCarga',
        'filtroPerdaStatus',
        'filtroPerdaStatusPlano',
        'filtroPerdaBusca'
    ];
    ids.forEach(id => {
        const el = document.getElementById(id);
        if (el) el.value = '';
    });
    window.aplicarAtalhoDataPerdas('mes');
};

function _iniciarTimerPerdasAbertas() {
    if (window._timerPerdasAberto) {
        clearInterval(window._timerPerdasAberto);
        window._timerPerdasAberto = null;
    }

    window._timerPerdasAberto = setInterval(() => {
        // Encerra o timer automaticamente se o usuário saiu da tela (SPA)
        if (!document.getElementById('tbodyControlePerdas')) {
            clearInterval(window._timerPerdasAberto);
            window._timerPerdasAberto = null;
            return;
        }
        const temAbertas = (window._dadosControlePerdasFiltrados || []).some(_isPerdaEmAberto);
        if (temAbertas) {
            window.atualizarKPIsPerdas();
            if (window._abaAtualPerdas === 'registros') {
                window.renderizarTabelaPerdas();
            }
        }
    }, 30000);
}

window.initControlePerdas = async function() {
    const hoje = new Date();
    const primeiroDia = new Date(hoje.getFullYear(), hoje.getMonth(), 1);

    const inpIni = document.getElementById('filtroPerdaDataIni');
    const inpFim = document.getElementById('filtroPerdaDataFim');

    if (inpIni && !inpIni.value) inpIni.value = _formatarDataLocalISO(primeiroDia);
    if (inpFim && !inpFim.value) inpFim.value = _formatarDataLocalISO(hoje);

    window._abaAtualPerdas = 'registros';
    _aplicarLabelsFilialPerdas();
    _iniciarTimerPerdasAbertas();

    await Promise.all([
        window.carregarListasAuxiliaresPerdas(),
        window.carregarControlePerdas()
    ]);
};

window.carregarControlePerdas = async function() {
    const tbody = document.getElementById('tbodyControlePerdas');
    if (tbody) {
        tbody.innerHTML = `<tr><td colspan="18" class="p-8 text-center text-slate-400"><i class="fas fa-spinner fa-spin mr-2"></i> Carregando registros...</td></tr>`;
    }

    const sb = _getSupabasePerdas();
    if (!sb) {
        if (tbody) tbody.innerHTML = `<tr><td colspan="18" class="p-6 text-center text-rose-400">Erro: Conexão com banco de dados não encontrada.</td></tr>`;
        return;
    }

    try {
        const usr = _getUsuarioSessaoPerdas();
        const dataIni = document.getElementById('filtroPerdaDataIni')?.value || '';
        const dataFim = document.getElementById('filtroPerdaDataFim')?.value || '';

        let query = sb.from('logistica_controle_perdas')
            .select('*')
            .order('data', { ascending: false })
            .order('hora_inicio', { ascending: false })
            .limit(5000);

        if (usr && usr.filial_id && usr.filial_id !== 'CENTRAL') {
            query = query.eq('filial_id', String(usr.filial_id));
        }

        // Filtro direto no Supabase mantendo sempre registros EM_ABERTO visíveis
        if (dataIni && dataFim) {
            query = query.or(`status.eq.EM_ABERTO,and(data.gte.${dataIni},data.lte.${dataFim})`);
        } else if (dataIni) {
            query = query.or(`status.eq.EM_ABERTO,data.gte.${dataIni}`);
        } else if (dataFim) {
            query = query.or(`status.eq.EM_ABERTO,data.lte.${dataFim}`);
        }

        const { data, error } = await query;
        if (error) throw error;

        window._dadosControlePerdas = data || [];
        _atualizarDatalistLocais();
        _atualizarDatalistCausasRaiz();
        window.filtrarControlePerdas();
    } catch (err) {
        console.error('[Controle de Perdas] Erro ao carregar:', err);
        if (tbody) {
            tbody.innerHTML = `<tr><td colspan="18" class="p-6 text-center text-rose-400">Erro ao carregar dados: ${_escaparHtmlPerdas(err.message)}</td></tr>`;
        }
    }
};

window.filtrarControlePerdas = function() {
    const dataIni = document.getElementById('filtroPerdaDataIni')?.value || '';
    const dataFim = document.getElementById('filtroPerdaDataFim')?.value || '';
    const turno = _normalizarTurnoPerdas(document.getElementById('filtroPerdaTurno')?.value || '');
    const resp = (document.getElementById('filtroPerdaResp')?.value || '').toUpperCase();
    const tipo = (document.getElementById('filtroPerdaTipo')?.value || '').toUpperCase();
    const carga = (document.getElementById('filtroPerdaCarga')?.value || '').toUpperCase();
    const status = (document.getElementById('filtroPerdaStatus')?.value || '').toUpperCase();
    const statusPlano = (document.getElementById('filtroPerdaStatusPlano')?.value || '').toUpperCase();
    const busca = (document.getElementById('filtroPerdaBusca')?.value || '').toLowerCase().trim();
    const cfg = _getConfigClientePerdas();

    window._dadosControlePerdasFiltrados = (window._dadosControlePerdas || []).filter(item => {
        const aberto = _isPerdaEmAberto(item);
        const itemDataIni = _getDataInicioItem(item);
        const itemDataFim = _getDataFimItem(item) || itemDataIni;

        // Perdas em aberto aparecem sempre (exceto se o usuário filtrar explicitamente por ENCERRADO)
        if (!aberto) {
            if (dataIni && itemDataFim < dataIni) return false;
            if (dataFim && itemDataIni > dataFim) return false;
        }

        if (turno && _normalizarTurnoPerdas(item.turno) !== turno) return false;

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

        if (tipo) {
            const itemTipo = (item.tipo_perda || '').toUpperCase().trim();
            if (tipo === 'OUTROS') {
                if (_TIPOS_PERDA_PADRAO.includes(itemTipo)) return false;
            } else if (itemTipo !== tipo) {
                return false;
            }
        }

        if (carga && (item.status_carga || '').toUpperCase().trim() !== carga) return false;

        if (status) {
            if (status === 'EM_ABERTO' && !aberto) return false;
            if (status === 'ENCERRADO' && aberto) return false;
        }

        if (statusPlano && _getStatusPlanoItem(item) !== statusPlano) return false;

        if (busca) {
            const texto = [
                item.controlador,
                item.frota,
                item.status_carga,
                item.motorista,
                item.tipo_perda,
                item.causa_raiz,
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

    // Ordena: EM ABERTO primeiro (mais antigo/crítico no topo), depois mais recentes
    window._dadosControlePerdasFiltrados.sort((a, b) => {
        const aAberto = _isPerdaEmAberto(a) ? 1 : 0;
        const bAberto = _isPerdaEmAberto(b) ? 1 : 0;
        if (aAberto !== bAberto) return bAberto - aAberto;

        const keyA = `${_getDataInicioItem(a)} ${a.hora_inicio || ''}`;
        const keyB = `${_getDataInicioItem(b)} ${b.hora_inicio || ''}`;
        return keyB.localeCompare(keyA);
    });

    window.atualizarKPIsPerdas();
    window.renderizarTabelaPerdas();
    if (window._abaAtualPerdas === 'painel') {
        window.renderizarPainelPerdas();
    }
};

window.atualizarKPIsPerdas = function() {
    const lista = window._dadosControlePerdasFiltrados || [];
    let totalMin = 0;
    let minCliente = 0;
    let minSRL = 0;
    let qtdAbertas = 0;
    let qtdCriticas = 0;
    let planosPendentes = 0;
    let planosConcluidos = 0;
    const eventosUnicos = new Set();

    lista.forEach(item => {
        const mins = _getMinutosItem(item);
        const aberto = _isPerdaEmAberto(item);
        const stPlano = _getStatusPlanoItem(item);

        eventosUnicos.add(item.evento_id || item.id);
        totalMin += mins;

        if (aberto) {
            qtdAbertas++;
            if (mins >= _LIMITE_CRITICO_MINUTOS) qtdCriticas++;
        }

        if (stPlano === 'PENDENTE' || stPlano === 'EM_ANDAMENTO') planosPendentes++;
        if (stPlano === 'CONCLUIDO') planosConcluidos++;

        const resp = (item.vcc_x_srl || '').toUpperCase().trim();
        if (resp === 'VCC' || resp === 'VERACEL' || resp === 'SUZANO') minCliente += mins;
        if (resp === 'SRL' || resp === 'SERRANALOG') minSRL += mins;
    });

    const mediaMin = lista.length ? Math.round(totalMin / lista.length) : 0;
    const pctCliente = totalMin > 0 ? Math.round((minCliente / totalMin) * 100) : 0;
    const pctSrl = totalMin > 0 ? Math.round((minSRL / totalMin) * 100) : 0;

    const setTxt = (id, val) => {
        const el = document.getElementById(id);
        if (el) el.textContent = val;
    };

    setTxt('kpiPerdasAbertas', qtdAbertas);
    setTxt('kpiPerdasCriticasSub', `${qtdCriticas} crítica${qtdCriticas === 1 ? '' : 's'} (>2h)`);
    setTxt('kpiPerdasEventos', eventosUnicos.size);
    setTxt('kpiPerdasTotal', lista.length);
    setTxt('kpiPerdasTempo', _formatarMinutosParaHHMM(totalMin));
    setTxt('kpiPerdasMediaSub', `Média: ${_formatarMinutosParaHHMM(mediaMin)}`);
    setTxt('kpiPerdasVCC', _formatarMinutosParaHHMM(minCliente));
    setTxt('kpiPerdasVCCPct', `${pctCliente}% do total`);
    setTxt('kpiPerdasSRL', _formatarMinutosParaHHMM(minSRL));
    setTxt('kpiPerdasSRLPct', `${pctSrl}% do total`);
    setTxt('kpiPerdasPlanosPendentes', planosPendentes);
    setTxt('kpiPerdasPlanosConcluidosSub', `${planosConcluidos} concluído${planosConcluidos === 1 ? '' : 's'}`);
};

window.renderizarTabelaPerdas = function() {
    const tbody = document.getElementById('tbodyControlePerdas');
    if (!tbody) return;

    const lista = window._dadosControlePerdasFiltrados || [];
    if (!lista.length) {
        tbody.innerHTML = `<tr><td colspan="18" class="p-8 text-center text-slate-400">Nenhum registro de perda encontrado para os filtros selecionados.</td></tr>`;
        return;
    }

    // Conta quantas frotas pertencem a cada evento_id para exibir badge de grupo
    const contagemEventos = {};
    lista.forEach(item => {
        if (item.evento_id) {
            contagemEventos[item.evento_id] = (contagemEventos[item.evento_id] || 0) + 1;
        }
    });

    tbody.innerHTML = lista.map((item, idx) => {
        const aberto = _isPerdaEmAberto(item);
        const mins = _getMinutosItem(item);
        const critico = aberto && mins >= _LIMITE_CRITICO_MINUTOS;
        const dIni = _getDataInicioItem(item);
        const dFim = _getDataFimItem(item);
        const dataIniBr = dIni ? dIni.split('-').reverse().join('/') : '-';
        const dataFimBr = dFim ? dFim.split('-').reverse().join('/') : '-';
        const virouDia = !aberto && dIni && dFim && dFim !== dIni;

        const hIni = item.hora_inicio ? item.hora_inicio.slice(0, 5) : '-';
        const hFim = (!aberto && item.hora_fim) ? item.hora_fim.slice(0, 5) : '-';
        const resp = (item.vcc_x_srl || '-').toUpperCase().trim();
        const statusCarga = (item.status_carga || '').toUpperCase().trim();
        const turnoNorm = _normalizarTurnoPerdas(item.turno) || '-';
        const stPlano = _getStatusPlanoItem(item);

        // Badge Status
        let badgeStatus = `<span class="px-2 py-0.5 rounded-full text-[9px] font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">ENCERRADO</span>`;
        if (aberto) {
            badgeStatus = critico
                ? `<span class="px-2 py-0.5 rounded-full text-[9px] font-bold bg-rose-500/25 text-rose-300 border border-rose-500/50 animate-pulse">CRÍTICA</span>`
                : `<span class="px-2 py-0.5 rounded-full text-[9px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/50 animate-pulse">EM ABERTO</span>`;
        }

        // Badge Responsabilidade
        let badgeResp = `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-600/40 text-slate-300 border border-slate-500/40">${_escaparHtmlPerdas(resp)}</span>`;
        if (resp === 'VCC' || resp === 'VERACEL' || resp === 'SUZANO') {
            badgeResp = `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-500/20 text-sky-300 border border-sky-500/40">${_escaparHtmlPerdas(resp)}</span>`;
        } else if (resp === 'SRL' || resp === 'SERRANALOG') {
            badgeResp = `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-500/20 text-rose-300 border border-rose-500/40">${_escaparHtmlPerdas(resp)}</span>`;
        }

        // Badge Carga
        let badgeCarga = `<span class="text-slate-500">-</span>`;
        if (statusCarga === 'CARREGADA') {
            badgeCarga = `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/40">CARREGADA</span>`;
        } else if (statusCarga === 'VAZIO') {
            badgeCarga = `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-600/40 text-slate-200 border border-slate-500/40">VAZIO</span>`;
        }

        // Badge Grupo de Evento
        const qtdGrupo = item.evento_id ? (contagemEventos[item.evento_id] || 1) : 1;
        const badgeGrupo = qtdGrupo > 1
            ? `<span title="Evento compartilhado por ${qtdGrupo} frotas" class="ml-1 px-1.5 py-0.5 rounded text-[9px] font-bold bg-blue-500/20 text-blue-300 border border-blue-500/30">${qtdGrupo}x</span>`
            : '';

        // Badge Status do Plano de Ação
        let tagPlano = '';
        if (stPlano === 'PENDENTE') {
            tagPlano = `<span class="inline-block mr-1 px-1.5 py-0.5 rounded text-[9px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/40">PEND</span>`;
        } else if (stPlano === 'EM_ANDAMENTO') {
            tagPlano = `<span class="inline-block mr-1 px-1.5 py-0.5 rounded text-[9px] font-bold bg-sky-500/20 text-sky-300 border border-sky-500/40">ANDAM</span>`;
        } else if (stPlano === 'CONCLUIDO') {
            tagPlano = `<span class="inline-block mr-1 px-1.5 py-0.5 rounded text-[9px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">OK</span>`;
        }

        const rowBg = aberto
            ? (critico ? 'bg-rose-950/30' : 'bg-amber-950/20')
            : (idx % 2 === 0 ? 'bg-slate-800/40' : 'bg-slate-900/30');
        const stickyBg = aberto
            ? (critico ? 'bg-[#2a1520]' : 'bg-[#241e14]')
            : (idx % 2 === 0 ? 'bg-slate-800' : 'bg-[#151f32]');

        const motorista = _escaparHtmlPerdas(item.motorista || '-');
        const tipoPerda = _escaparHtmlPerdas(item.tipo_perda || '-');
        const causaRaiz = _escaparHtmlPerdas(item.causa_raiz || '');
        const local = _escaparHtmlPerdas(item.local || '-');
        const descricao = _escaparHtmlPerdas(item.descricao || '-');
        const planoAcao = _escaparHtmlPerdas(item.plano_acao || '-');

        const dataFimHtml = aberto
            ? `<span class="text-amber-400/80 italic text-[10px]">Em curso</span>`
            : (virouDia
                ? `<span class="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30 font-semibold">${dataFimBr}</span>`
                : `<span class="text-slate-300">${dataFimBr}</span>`);

        const tempoExibicao = aberto
            ? `<span class="font-mono font-bold ${critico ? 'text-rose-400' : 'text-amber-300'}" title="Tempo decorrido ao vivo">${_formatarMinutosParaHHMM(mins)} <i class="fas fa-stopwatch text-[9px]"></i></span>`
            : `<span class="font-mono font-bold text-amber-400">${_escaparHtmlPerdas(item.tempo_total || _formatarMinutosParaHHMM(mins))}</span>`;

        const evidenciaHtml = item.evidencia_url
            ? `<button type="button" onclick="event.stopPropagation(); abrirDetalhesPerda('${item.id}')" title="Ver foto de evidência" class="text-sky-400 hover:text-sky-300 p-1 rounded hover:bg-sky-500/10"><i class="fas fa-camera"></i></button>`
            : `<span class="text-slate-600">-</span>`;

        const btnEncerrar = aberto
            ? `<button type="button" onclick="event.stopPropagation(); encerrarPerdaRapido('${item.id}')" title="Encerrar Perda Agora" class="text-emerald-400 hover:text-emerald-300 p-1 rounded hover:bg-emerald-500/15 transition"><i class="fas fa-stop-circle"></i></button>`
            : '';

        const btnConcluirPlano = (stPlano === 'PENDENTE' || stPlano === 'EM_ANDAMENTO')
            ? `<button type="button" onclick="event.stopPropagation(); concluirPlanoAcaoPerda('${item.id}')" title="Marcar Plano de Ação como Concluído" class="text-emerald-400 hover:text-emerald-300 p-1 rounded hover:bg-emerald-500/10 transition"><i class="fas fa-check-double"></i></button>`
            : '';

        return `
            <tr ondblclick="abrirDetalhesPerda('${item.id}')" class="${rowBg} hover:bg-slate-700/50 transition cursor-pointer">
                <td class="px-2 py-2 whitespace-nowrap text-center">${badgeStatus}</td>
                <td class="px-2 py-2 whitespace-nowrap text-center font-medium text-slate-200">${dataIniBr}</td>
                <td class="px-2 py-2 whitespace-nowrap text-center text-slate-300">${_escaparHtmlPerdas(turnoNorm)}</td>
                <td class="px-2 py-2 whitespace-nowrap text-slate-300">${_escaparHtmlPerdas(item.controlador || '-')}</td>
                <td class="px-2 py-2 whitespace-nowrap text-center font-bold text-white">${_escaparHtmlPerdas(item.frota || '-')}${badgeGrupo}</td>
                <td class="px-2 py-2 whitespace-nowrap text-center">${badgeCarga}</td>
                <td class="px-2 py-2 max-w-[140px] truncate text-slate-200" title="${motorista}">${motorista}</td>
                <td class="px-2 py-2 max-w-[160px]" title="${tipoPerda}${causaRaiz ? ' - ' + causaRaiz : ''}">
                    <div class="truncate font-semibold text-slate-100">${tipoPerda}</div>
                    ${causaRaiz ? `<div class="truncate text-[10px] text-slate-400">${causaRaiz}</div>` : ''}
                </td>
                <td class="px-2 py-2 whitespace-nowrap text-center">${badgeResp}</td>
                <td class="px-2 py-2 max-w-[110px] truncate text-slate-200" title="${local}">${local}</td>
                <td class="px-2 py-2 max-w-[200px] truncate text-slate-300" title="${descricao}">${descricao}</td>
                <td class="px-2 py-2 whitespace-nowrap text-center font-mono text-slate-200">${hIni}</td>
                <td class="px-2 py-2 whitespace-nowrap text-center">${dataFimHtml}</td>
                <td class="px-2 py-2 whitespace-nowrap text-center font-mono text-slate-200">${hFim}</td>
                <td class="px-2 py-2 whitespace-nowrap text-center">${tempoExibicao}</td>
                <td class="px-2 py-2 max-w-[210px] truncate text-emerald-300" title="${planoAcao}">${tagPlano}${planoAcao}</td>
                <td class="px-2 py-2 whitespace-nowrap text-center">${evidenciaHtml}</td>
                <td class="px-2 py-2 whitespace-nowrap text-center sticky right-0 ${stickyBg} shadow-[-4px_0_8px_rgba(0,0,0,0.3)]">
                    <div class="flex items-center justify-center gap-1">
                        ${btnEncerrar}
                        ${btnConcluirPlano}
                        <button type="button" onclick="event.stopPropagation(); abrirDetalhesPerda('${item.id}')" title="Ver Detalhes" class="text-sky-400 hover:text-sky-300 p-1 rounded hover:bg-sky-500/10 transition">
                            <i class="fas fa-eye"></i>
                        </button>
                        <button type="button" onclick="event.stopPropagation(); duplicarControlePerda('${item.id}')" title="Duplicar Registro" class="text-amber-400 hover:text-amber-300 p-1 rounded hover:bg-amber-500/10 transition">
                            <i class="fas fa-copy"></i>
                        </button>
                        <button type="button" onclick="event.stopPropagation(); editarControlePerda('${item.id}')" title="Editar" class="text-blue-400 hover:text-blue-300 p-1 rounded hover:bg-blue-500/10 transition">
                            <i class="fas fa-edit"></i>
                        </button>
                        <button type="button" onclick="event.stopPropagation(); excluirControlePerda('${item.id}')" title="Excluir" class="text-rose-400 hover:text-rose-300 p-1 rounded hover:bg-rose-500/10 transition">
                            <i class="fas fa-trash-alt"></i>
                        </button>
                    </div>
                </td>
            </tr>
        `;
    }).join('');
};

// ==================== ENCERRAMENTO RÁPIDO E PLANO DE AÇÃO ====================

window.encerrarPerdaRapido = async function(id) {
    const item = window._dadosControlePerdas.find(r => r.id === id);
    if (!item) return;

    const sb = _getSupabasePerdas();
    if (!sb) return;

    const agora = new Date();
    const dataFimPadrao = _formatarDataLocalISO(agora);
    const horaFimPadrao = _formatarHoraAtualHHMM(agora);
    const dIni = _getDataInicioItem(item);
    const hIni = (item.hora_inicio || '').slice(0, 5);

    let dataFimEscolhida = dataFimPadrao;
    let horaFimEscolhida = horaFimPadrao;

    if (typeof Swal !== 'undefined') {
        const { value: formValues } = await Swal.fire({
            title: `Encerrar Perda — ${item.frota || ''}`,
            html: `
                <div style="text-align:left; font-size:12px; color:#cbd5e1; margin-bottom:12px;">
                    Início registrado: <strong>${dIni.split('-').reverse().join('/')} às ${hIni}</strong>
                </div>
                <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px; text-align:left;">
                    <div>
                        <label style="font-size:11px; color:#94a3b8; display:block; margin-bottom:4px;">Data Fim</label>
                        <input id="swalDataFimPerda" type="date" value="${dataFimPadrao}" style="width:100%; padding:8px; border-radius:8px; background:#0f172a; border:1px solid #334155; color:#fff;">
                    </div>
                    <div>
                        <label style="font-size:11px; color:#94a3b8; display:block; margin-bottom:4px;">Hora Fim</label>
                        <input id="swalHoraFimPerda" type="time" value="${horaFimPadrao}" style="width:100%; padding:8px; border-radius:8px; background:#0f172a; border:1px solid #334155; color:#fff;">
                    </div>
                </div>
            `,
            showCancelButton: true,
            confirmButtonText: 'Encerrar Agora',
            cancelButtonText: 'Cancelar',
            confirmButtonColor: '#10b981',
            cancelButtonColor: '#475569',
            background: '#1e293b',
            color: '#f8fafc',
            preConfirm: () => {
                const df = document.getElementById('swalDataFimPerda').value;
                const hf = document.getElementById('swalHoraFimPerda').value;
                if (!df || !hf) {
                    Swal.showValidationMessage('Informe a Data Fim e a Hora Fim.');
                    return false;
                }
                const diff = _calcularMinutosEntreDataHora(dIni, hIni, df, hf);
                if (diff < 0) {
                    Swal.showValidationMessage('A Data/Hora Fim não pode ser anterior ao início.');
                    return false;
                }
                return { df, hf, diff };
            }
        });

        if (!formValues) return;
        dataFimEscolhida = formValues.df;
        horaFimEscolhida = formValues.hf;
    }

    const diffMin = _calcularMinutosEntreDataHora(dIni, hIni, dataFimEscolhida, horaFimEscolhida);
    if (diffMin < 0) {
        alert('A Data/Hora Fim não pode ser anterior ao início.');
        return;
    }

    const usr = _getUsuarioSessaoPerdas();
    try {
        const { error } = await sb.from('logistica_controle_perdas')
            .update({
                data_fim: dataFimEscolhida,
                hora_fim: horaFimEscolhida,
                tempo_total: _formatarMinutosParaHHMM(diffMin),
                tempo_minutos: diffMin,
                status: 'ENCERRADO',
                encerrado_por: (usr && usr.username) ? usr.username : null,
                encerrado_em: new Date().toISOString()
            })
            .eq('id', id);

        if (error) throw error;

        window.fecharModalDetalhesPerda();
        await window.carregarControlePerdas();

        if (typeof Swal !== 'undefined') {
            Swal.fire({
                icon: 'success',
                title: 'Perda encerrada!',
                text: `Tempo total contabilizado: ${_formatarMinutosParaHHMM(diffMin)}`,
                timer: 1800,
                showConfirmButton: false,
                background: '#1e293b',
                color: '#f8fafc'
            });
        }
    } catch (err) {
        console.error('[Controle de Perdas] Erro ao encerrar:', err);
        if (typeof Swal !== 'undefined') {
            Swal.fire({ icon: 'error', title: 'Erro ao encerrar', text: err.message, background: '#1e293b', color: '#f8fafc' });
        }
    }
};

window.concluirPlanoAcaoPerda = async function(id) {
    const sb = _getSupabasePerdas();
    if (!sb) return;

    try {
        const { error } = await sb.from('logistica_controle_perdas')
            .update({ status_plano_acao: 'CONCLUIDO' })
            .eq('id', id);
        if (error) throw error;

        window.fecharModalDetalhesPerda();
        await window.carregarControlePerdas();

        if (typeof Swal !== 'undefined') {
            Swal.fire({
                icon: 'success',
                title: 'Plano de ação concluído!',
                timer: 1400,
                showConfirmButton: false,
                background: '#1e293b',
                color: '#f8fafc'
            });
        }
    } catch (err) {
        console.error('[Controle de Perdas] Erro ao concluir plano:', err);
    }
};

// ==================== MODAL DE DETALHES (LEITURA) ====================

window.abrirDetalhesPerda = function(id) {
    const item = window._dadosControlePerdas.find(r => r.id === id);
    if (!item) return;

    const aberto = _isPerdaEmAberto(item);
    const mins = _getMinutosItem(item);
    const dIni = _getDataInicioItem(item);
    const dFim = _getDataFimItem(item);
    const stPlano = _getStatusPlanoItem(item);
    const cfg = _getConfigClientePerdas();

    const relacionadas = item.evento_id
        ? window._dadosControlePerdas.filter(r => r.evento_id === item.evento_id && r.id !== item.id)
        : [];

    const corpo = document.getElementById('corpoModalDetalhesPerda');
    const rodape = document.getElementById('rodapeModalDetalhesPerda');

    if (corpo) {
        corpo.innerHTML = `
            <div class="space-y-4 text-xs">
                <div class="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-700/80">
                    <div class="flex items-center gap-2">
                        <span class="text-base font-extrabold text-white">${_escaparHtmlPerdas(item.frota || '-')}</span>
                        <span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${aberto ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40' : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'}">
                            ${aberto ? 'EM ABERTO' : 'ENCERRADO'}
                        </span>
                        <span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-700 text-slate-200">${_escaparHtmlPerdas(item.status_carga || '-')}</span>
                    </div>
                    <div class="text-right">
                        <div class="text-[10px] text-slate-400 uppercase">Tempo ${aberto ? 'Decorrido' : 'Total'}</div>
                        <div class="text-lg font-mono font-extrabold text-amber-400">${_formatarMinutosParaHHMM(mins)}</div>
                    </div>
                </div>

                <div class="grid grid-cols-2 sm:grid-cols-3 gap-3 bg-slate-900/60 p-3 rounded-xl border border-slate-700/60">
                    <div><span class="text-[10px] text-slate-400 block">INÍCIO</span><strong class="text-slate-100">${dIni ? dIni.split('-').reverse().join('/') : '-'} ${(item.hora_inicio || '').slice(0, 5)}</strong></div>
                    <div><span class="text-[10px] text-slate-400 block">FIM</span><strong class="text-slate-100">${aberto ? 'Em andamento' : `${dFim ? dFim.split('-').reverse().join('/') : '-'} ${(item.hora_fim || '').slice(0, 5)}`}</strong></div>
                    <div><span class="text-[10px] text-slate-400 block">TURNO</span><strong class="text-slate-100">${_escaparHtmlPerdas(_normalizarTurnoPerdas(item.turno) || '-')}</strong></div>
                    <div><span class="text-[10px] text-slate-400 block">TIPO DE PERDA</span><strong class="text-amber-300">${_escaparHtmlPerdas(item.tipo_perda || '-')}</strong></div>
                    <div><span class="text-[10px] text-slate-400 block">CAUSA RAIZ</span><strong class="text-slate-100">${_escaparHtmlPerdas(item.causa_raiz || '-')}</strong></div>
                    <div><span class="text-[10px] text-slate-400 block">${_escaparHtmlPerdas(cfg.titulo)}</span><strong class="text-sky-300">${_escaparHtmlPerdas(item.vcc_x_srl || '-')}</strong></div>
                    <div><span class="text-[10px] text-slate-400 block">LOCAL</span><strong class="text-slate-100">${_escaparHtmlPerdas(item.local || '-')}</strong></div>
                    <div><span class="text-[10px] text-slate-400 block">MOTORISTA</span><strong class="text-slate-100">${_escaparHtmlPerdas(item.motorista || '-')}</strong></div>
                    <div><span class="text-[10px] text-slate-400 block">CONTROLADOR</span><strong class="text-slate-100">${_escaparHtmlPerdas(item.controlador || '-')}</strong></div>
                </div>

                <div class="bg-slate-900/50 p-3 rounded-xl border border-slate-700/60">
                    <div class="text-[10px] font-bold uppercase text-slate-400 mb-1">Descrição do Ocorrido</div>
                    <p class="text-slate-200 whitespace-pre-wrap">${_escaparHtmlPerdas(item.descricao || 'Sem descrição registrada.')}</p>
                </div>

                <div class="bg-slate-900/50 p-3 rounded-xl border border-slate-700/60">
                    <div class="flex items-center justify-between mb-1">
                        <span class="text-[10px] font-bold uppercase text-slate-400">Plano de Ação</span>
                        <span class="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-800 border border-slate-600 text-emerald-300">${_escaparHtmlPerdas(stPlano.replace('_', ' '))}</span>
                    </div>
                    <p class="text-emerald-300 whitespace-pre-wrap">${_escaparHtmlPerdas(item.plano_acao || 'Nenhum plano de ação informado.')}</p>
                </div>

                ${item.observacoes ? `
                <div class="bg-slate-900/50 p-3 rounded-xl border border-slate-700/60">
                    <div class="text-[10px] font-bold uppercase text-slate-400 mb-1">Observações</div>
                    <p class="text-slate-300 whitespace-pre-wrap">${_escaparHtmlPerdas(item.observacoes)}</p>
                </div>` : ''}

                ${item.evidencia_url ? `
                <div class="bg-slate-900/50 p-3 rounded-xl border border-slate-700/60">
                    <div class="text-[10px] font-bold uppercase text-slate-400 mb-2">Evidência Fotográfica</div>
                    <a href="${_escaparHtmlPerdas(item.evidencia_url)}" target="_blank" rel="noopener noreferrer">
                        <img src="${_escaparHtmlPerdas(item.evidencia_url)}" alt="Evidência" class="max-h-64 rounded-lg border border-slate-700 object-contain">
                    </a>
                </div>` : ''}

                ${relacionadas.length ? `
                <div class="bg-blue-950/30 p-3 rounded-xl border border-blue-500/30">
                    <div class="text-[10px] font-bold uppercase text-blue-300 mb-1.5">Outras Frotas no Mesmo Evento (${relacionadas.length})</div>
                    <div class="flex flex-wrap gap-1.5">
                        ${relacionadas.map(r => `<span class="px-2 py-1 rounded bg-slate-900 border border-slate-700 text-slate-200 font-semibold">${_escaparHtmlPerdas(r.frota)} (${_formatarMinutosParaHHMM(_getMinutosItem(r))})</span>`).join('')}
                    </div>
                </div>` : ''}
            </div>
        `;
    }

    if (rodape) {
        rodape.innerHTML = `
            <button type="button" class="btn-secondary-dark" onclick="fecharModalDetalhesPerda()">Fechar</button>
            ${aberto ? `<button type="button" class="bg-emerald-600 hover:bg-emerald-500 text-white px-3.5 py-2 rounded-lg font-semibold text-xs" onclick="encerrarPerdaRapido('${item.id}')"><i class="fas fa-stop-circle mr-1"></i> Encerrar Perda</button>` : ''}
            ${(stPlano === 'PENDENTE' || stPlano === 'EM_ANDAMENTO') ? `<button type="button" class="bg-sky-600 hover:bg-sky-500 text-white px-3.5 py-2 rounded-lg font-semibold text-xs" onclick="concluirPlanoAcaoPerda('${item.id}')"><i class="fas fa-check-double mr-1"></i> Concluir Plano</button>` : ''}
            <button type="button" class="bg-blue-600 hover:bg-blue-500 text-white px-3.5 py-2 rounded-lg font-semibold text-xs" onclick="fecharModalDetalhesPerda(); editarControlePerda('${item.id}')"><i class="fas fa-edit mr-1"></i> Editar</button>
        `;
    }

    const modal = document.getElementById('modalDetalhesPerda');
    if (modal) modal.style.display = 'flex';
};

window.fecharModalDetalhesPerda = function() {
    const modal = document.getElementById('modalDetalhesPerda');
    if (modal) modal.style.display = 'none';
};

// ==================== MODAL CADASTRO / EDIÇÃO / DUPLICAÇÃO ====================

window.abrirModalPerda = async function() {
    const form = document.getElementById('formControlePerda');
    if (form) form.reset();

    _aplicarLabelsFilialPerdas();
    window._removerEvidenciaMarcado = false;

    if (!window._frotasControlePerdas.length || !window._motoristasControlePerdas.length) {
        await window.carregarListasAuxiliaresPerdas();
    }

    document.getElementById('perdaId').value = '';
    document.getElementById('perdaEventoId').value = '';
    document.getElementById('perdaEvidenciaUrlAtual').value = '';
    document.getElementById('perdaStatusPlano').value = 'NAO_APLICAVEL';
    document.getElementById('tituloModalPerda').innerHTML = `<i class="fas fa-exclamation-circle text-amber-400 mr-2"></i>Registrar Perda`;

    const boxGrupo = document.getElementById('boxAplicarEventoGrupo');
    if (boxGrupo) boxGrupo.style.display = 'none';
    const chkGrupo = document.getElementById('chkAplicarTodoEvento');
    if (chkGrupo) chkGrupo.checked = false;

    const preview = document.getElementById('previewEvidenciaContainer');
    if (preview) preview.style.display = 'none';

    const btnAdd = document.getElementById('btnAdicionarFrotaPerda');
    if (btnAdd) btnAdd.style.display = 'inline-flex';

    const container = document.getElementById('containerFrotasPerda');
    if (container) container.innerHTML = '';
    window.adicionarLinhaFrotaPerda();

    const usr = _getUsuarioSessaoPerdas();
    if (usr && usr.username) {
        document.getElementById('perdaControlador').value = usr.username.toUpperCase();
    }

    // Sugere turno automático pelo horário atual
    const horaAtual = new Date().getHours();
    document.getElementById('perdaTurno').value = (horaAtual >= 6 && horaAtual < 18) ? 'DIURNO' : 'NOTURNO';

    window.aoAlterarRespPerda();
    window.aoAlterarTipoPerda();

    const modal = document.getElementById('modalControlePerda');
    if (modal) modal.style.display = 'flex';
};

window.fecharModalPerda = function() {
    const modal = document.getElementById('modalControlePerda');
    if (modal) modal.style.display = 'none';
};

window.duplicarControlePerda = async function(id) {
    const item = window._dadosControlePerdas.find(r => r.id === id);
    if (!item) return;

    await window.abrirModalPerda();
    document.getElementById('tituloModalPerda').innerHTML = `<i class="fas fa-copy text-amber-400 mr-2"></i>Duplicar Registro de Perda`;
    _preencherCamposGeraisModalPerda(item);

    const container = document.getElementById('containerFrotasPerda');
    if (container) container.innerHTML = '';
    window.adicionarLinhaFrotaPerda({
        frota: item.frota || '',
        motorista: item.motorista || '',
        status_carga: item.status_carga || '',
        data_inicio: _formatarDataLocalISO(new Date()),
        hora_inicio: _formatarHoraAtualHHMM(new Date()),
        data_fim: '',
        hora_fim: '',
        tempo_total: ''
    });
};

function _preencherCamposGeraisModalPerda(item) {
    document.getElementById('perdaTurno').value = _normalizarTurnoPerdas(item.turno);
    document.getElementById('perdaControlador').value = item.controlador || '';
    document.getElementById('perdaLocal').value = item.local || '';
    document.getElementById('perdaCausaRaiz').value = item.causa_raiz || '';
    document.getElementById('perdaDescricao').value = item.descricao || '';
    document.getElementById('perdaPlanoAcao').value = item.plano_acao || '';
    document.getElementById('perdaStatusPlano').value = _getStatusPlanoItem(item);
    document.getElementById('perdaObservacoes').value = item.observacoes || '';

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
}

window.editarControlePerda = async function(id) {
    const item = window._dadosControlePerdas.find(r => r.id === id);
    if (!item) return;

    _aplicarLabelsFilialPerdas();
    window._removerEvidenciaMarcado = false;

    if (!window._frotasControlePerdas.length || !window._motoristasControlePerdas.length) {
        await window.carregarListasAuxiliaresPerdas();
    }

    const aberto = _isPerdaEmAberto(item);
    const dIni = _getDataInicioItem(item);
    const dFim = aberto ? '' : _getDataFimItem(item);

    document.getElementById('perdaId').value = item.id;
    document.getElementById('perdaEventoId').value = item.evento_id || '';
    document.getElementById('perdaEvidenciaUrlAtual').value = item.evidencia_url || '';
    document.getElementById('perdaEvidenciaFile').value = '';
    document.getElementById('tituloModalPerda').innerHTML = `<i class="fas fa-edit text-blue-400 mr-2"></i>Editar Registro de Perda`;

    // Verifica se faz parte de evento com múltiplas frotas
    const qtdMesmoEvento = item.evento_id
        ? window._dadosControlePerdas.filter(r => r.evento_id === item.evento_id).length
        : 1;
    const boxGrupo = document.getElementById('boxAplicarEventoGrupo');
    const chkGrupo = document.getElementById('chkAplicarTodoEvento');
    if (boxGrupo) {
        if (qtdMesmoEvento > 1) {
            document.getElementById('qtdFrotasMesmoEvento').textContent = qtdMesmoEvento;
            boxGrupo.style.display = 'flex';
            if (chkGrupo) chkGrupo.checked = false;
        } else {
            boxGrupo.style.display = 'none';
        }
    }

    // Preview da evidência atual
    const preview = document.getElementById('previewEvidenciaContainer');
    const imgPrev = document.getElementById('previewEvidenciaImg');
    const nomePrev = document.getElementById('previewEvidenciaNome');
    if (item.evidencia_url && preview && imgPrev) {
        imgPrev.src = item.evidencia_url;
        if (nomePrev) nomePrev.textContent = 'Evidência atual salva';
        preview.style.display = 'flex';
    } else if (preview) {
        preview.style.display = 'none';
    }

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
        hora_fim: aberto ? '' : (item.hora_fim || ''),
        tempo_total: aberto ? '' : (item.tempo_total || '')
    });

    _preencherCamposGeraisModalPerda(item);

    const modal = document.getElementById('modalControlePerda');
    if (modal) modal.style.display = 'flex';
};

window.salvarControlePerda = async function(event) {
    event.preventDefault();
    const sb = _getSupabasePerdas();
    if (!sb) return;

    const btn = document.getElementById('btnSalvarPerda');
    const id = document.getElementById('perdaId').value;
    const eventoIdExistente = document.getElementById('perdaEventoId').value;
    const aplicarTodoEvento = document.getElementById('chkAplicarTodoEvento')?.checked || false;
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
    const eventoIdFinal = id ? (eventoIdExistente || _gerarUuidPerdas()) : _gerarUuidPerdas();

    // Validação das linhas antes de subir imagem ou salvar
    const linhasValidadas = [];
    for (let i = 0; i < linhas.length; i++) {
        const linha = linhas[i];
        const dataInicio = linha.querySelector('.campo-data-inicio')?.value || '';
        const horaInicio = linha.querySelector('.campo-hora-inicio')?.value || '';
        const dataFim = linha.querySelector('.campo-data-fim')?.value || '';
        const horaFim = linha.querySelector('.campo-hora-fim')?.value || '';
        const frota = (linha.querySelector('.campo-frota')?.value || '').trim().toUpperCase();
        const motorista = (linha.querySelector('.campo-motorista')?.value || '').trim().toUpperCase();
        const statusCarga = (linha.querySelector('.campo-status-carga')?.value || '').trim().toUpperCase();

        const temFimParcial = (dataFim && !horaFim) || (!dataFim && horaFim);
        if (temFimParcial) {
            const msg = `Na Frota #${i + 1}, preencha Data Fim e Hora Fim juntos ou deixe ambos vazios para registrar EM ABERTO.`;
            if (typeof Swal !== 'undefined') {
                Swal.fire({ icon: 'warning', title: 'Período incompleto', text: msg, background: '#1e293b', color: '#f8fafc' });
            } else {
                alert(msg);
            }
            return;
        }

        const emAberto = !dataFim && !horaFim;
        let tempoMinutos = null;
        let tempoTotal = null;

        if (!emAberto) {
            tempoMinutos = _calcularMinutosEntreDataHora(dataInicio, horaInicio, dataFim, horaFim);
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
            tempoTotal = _formatarMinutosParaHHMM(tempoMinutos);
        }

        linhasValidadas.push({
            data: dataInicio,
            data_inicio: dataInicio,
            data_fim: emAberto ? null : dataFim,
            frota,
            motorista,
            status_carga: statusCarga,
            hora_inicio: horaInicio,
            hora_fim: emAberto ? null : horaFim,
            tempo_total: tempoTotal,
            tempo_minutos: tempoMinutos,
            status: emAberto ? 'EM_ABERTO' : 'ENCERRADO'
        });
    }

    try {
        if (btn) {
            btn.disabled = true;
            btn.innerHTML = `<i class="fas fa-spinner fa-spin mr-1"></i> Salvando...`;
        }

        // Upload opcional de evidência
        let evidenciaUrl = document.getElementById('perdaEvidenciaUrlAtual')?.value || null;
        if (window._removerEvidenciaMarcado) evidenciaUrl = null;
        const fileEvidencia = document.getElementById('perdaEvidenciaFile')?.files?.[0];
        if (fileEvidencia) {
            evidenciaUrl = await _uploadEvidenciaPerda(fileEvidencia);
        }

        const dadosComuns = {
            filial_id: (usr && usr.filial_id) ? String(usr.filial_id) : null,
            evento_id: eventoIdFinal,
            turno: document.getElementById('perdaTurno').value,
            controlador: document.getElementById('perdaControlador').value.trim().toUpperCase(),
            tipo_perda: tipoFinal,
            causa_raiz: document.getElementById('perdaCausaRaiz').value.trim().toUpperCase() || null,
            vcc_x_srl: respFinal,
            local: document.getElementById('perdaLocal').value.trim().toUpperCase(),
            descricao: document.getElementById('perdaDescricao').value.trim().toUpperCase(),
            plano_acao: document.getElementById('perdaPlanoAcao').value.trim().toUpperCase(),
            status_plano_acao: document.getElementById('perdaStatusPlano').value || 'NAO_APLICAVEL',
            observacoes: document.getElementById('perdaObservacoes').value.trim().toUpperCase(),
            evidencia_url: evidenciaUrl,
            created_by: (usr && usr.username) ? usr.username : null
        };

        let error;
        if (id) {
            const payloadEdicao = { ...dadosComuns, ...linhasValidadas[0] };
            const res = await sb.from('logistica_controle_perdas').update(payloadEdicao).eq('id', id);
            error = res.error;

            // Atualiza dados gerais nas demais frotas do mesmo evento, se marcado
            if (!error && aplicarTodoEvento && eventoIdExistente) {
                const camposCompartilhados = {
                    turno: dadosComuns.turno,
                    controlador: dadosComuns.controlador,
                    tipo_perda: dadosComuns.tipo_perda,
                    causa_raiz: dadosComuns.causa_raiz,
                    vcc_x_srl: dadosComuns.vcc_x_srl,
                    local: dadosComuns.local,
                    descricao: dadosComuns.descricao,
                    plano_acao: dadosComuns.plano_acao,
                    status_plano_acao: dadosComuns.status_plano_acao,
                    observacoes: dadosComuns.observacoes,
                    evidencia_url: dadosComuns.evidencia_url
                };
                const resGrupo = await sb.from('logistica_controle_perdas')
                    .update(camposCompartilhados)
                    .eq('evento_id', eventoIdExistente)
                    .neq('id', id);
                error = resGrupo.error;
            }
        } else {
            const payloads = linhasValidadas.map(l => ({ ...dadosComuns, ...l }));
            const res = await sb.from('logistica_controle_perdas').insert(payloads);
            error = res.error;
        }

        if (error) throw error;

        window.fecharModalPerda();
        await window.carregarControlePerdas();

        if (typeof Swal !== 'undefined') {
            const msgSucesso = id
                ? (aplicarTodoEvento ? 'Evento atualizado em todas as frotas!' : 'Registro atualizado!')
                : (linhasValidadas.length > 1 ? `${linhasValidadas.length} perdas registradas no evento!` : 'Perda registrada!');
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

// ==================== COPIAR RESUMO WHATSAPP ====================

window.copiarResumoPerdasWhatsApp = async function() {
    const lista = window._dadosControlePerdasFiltrados || [];
    if (!lista.length) {
        if (typeof Swal !== 'undefined') {
            Swal.fire({ icon: 'info', title: 'Sem dados', text: 'Não há perdas filtradas para gerar resumo.', background: '#1e293b', color: '#f8fafc' });
        }
        return;
    }

    const cfg = _getConfigClientePerdas();
    const dIni = document.getElementById('filtroPerdaDataIni')?.value?.split('-').reverse().join('/') || '-';
    const dFim = document.getElementById('filtroPerdaDataFim')?.value?.split('-').reverse().join('/') || '-';

    let totalMin = 0;
    let minCliente = 0;
    let minSrl = 0;
    const porTipo = {};
    const abertas = [];
    const eventosUnicos = new Set();

    lista.forEach(item => {
        const mins = _getMinutosItem(item);
        totalMin += mins;
        eventosUnicos.add(item.evento_id || item.id);

        const resp = (item.vcc_x_srl || '').toUpperCase().trim();
        if (resp === 'VCC' || resp === 'VERACEL' || resp === 'SUZANO') minCliente += mins;
        if (resp === 'SRL' || resp === 'SERRANALOG') minSrl += mins;

        const tipo = (item.tipo_perda || 'OUTROS').toUpperCase().trim();
        porTipo[tipo] = (porTipo[tipo] || 0) + mins;

        if (_isPerdaEmAberto(item)) abertas.push({ item, mins });
    });

    const topTipos = Object.entries(porTipo)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5)
        .map(([t, m]) => `• ${t}: *${_formatarMinutosParaHHMM(m)}*`)
        .join('\n');

    let texto = `📊 *RESUMO — CONTROLE DE PERDAS*\n`;
    texto += `📅 Período: ${dIni} a ${dFim}\n`;
    texto += `📌 Eventos: *${eventosUnicos.size}* (${lista.length} frotas)\n`;
    texto += `⏱️ Tempo Total: *${_formatarMinutosParaHHMM(totalMin)}*\n`;
    texto += `🏢 ${cfg.cliente}: *${_formatarMinutosParaHHMM(minCliente)}* | 🚛 ${cfg.serranalog}: *${_formatarMinutosParaHHMM(minSrl)}*\n\n`;
    texto += `🔥 *Principais Ofensores:*\n${topTipos}`;

    if (abertas.length) {
        texto += `\n\n🚨 *Em Aberto Agora (${abertas.length}):*\n`;
        texto += abertas.map(({ item, mins }) =>
            `• ${item.frota} — ${item.tipo_perda} (${item.local || 'S/ LOCAL'}) há *${_formatarMinutosParaHHMM(mins)}*`
        ).join('\n');
    }

    try {
        await navigator.clipboard.writeText(texto);
        if (typeof Swal !== 'undefined') {
            Swal.fire({
                icon: 'success',
                title: 'Resumo copiado!',
                text: 'Pronto para colar no WhatsApp ou na Troca de Turno.',
                timer: 1800,
                showConfirmButton: false,
                background: '#1e293b',
                color: '#f8fafc'
            });
        }
    } catch (err) {
        prompt('Copie o resumo abaixo:', texto);
    }
};

// ==================== EXPORTAÇÃO EXCEL ====================

window.exportarPerdasExcel = function() {
    const lista = window._dadosControlePerdasFiltrados || [];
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
        const aberto = _isPerdaEmAberto(item);
        const dIni = _getDataInicioItem(item);
        const dFim = aberto ? '' : _getDataFimItem(item);
        const mins = _getMinutosItem(item);
        return {
            'STATUS': aberto ? 'EM ABERTO' : 'ENCERRADO',
            'DATA INÍCIO': dIni ? dIni.split('-').reverse().join('/') : '',
            'TURNO': _normalizarTurnoPerdas(item.turno),
            'CONTROLADOR': item.controlador || '',
            'FROTA': item.frota || '',
            'STATUS CARGA': item.status_carga || '',
            'MOTORISTA': item.motorista || '',
            'TIPO DE PERDA': item.tipo_perda || '',
            'CAUSA RAIZ': item.causa_raiz || '',
            [cfg.titulo]: item.vcc_x_srl || '',
            'LOCAL': item.local || '',
            'DESCRIÇÃO': item.descricao || '',
            'HORA INÍCIO': item.hora_inicio ? item.hora_inicio.slice(0, 5) : '',
            'DATA FIM': dFim ? dFim.split('-').reverse().join('/') : '',
            'HORA FIM': (!aberto && item.hora_fim) ? item.hora_fim.slice(0, 5) : '',
            'TEMPO TOTAL': _formatarMinutosParaHHMM(mins),
            'TEMPO (MIN)': mins,
            'PLANO DE AÇÃO': item.plano_acao || '',
            'STATUS PLANO': _getStatusPlanoItem(item),
            'OBSERVAÇÕES': item.observacoes || '',
            'EVENTO ID': item.evento_id || '',
            'EVIDÊNCIA URL': item.evidencia_url || ''
        };
    });

    const ws = XLSX.utils.json_to_sheet(linhas);
    ws['!cols'] = [
        { wch: 12 }, { wch: 13 }, { wch: 11 }, { wch: 16 }, { wch: 18 }, { wch: 14 },
        { wch: 26 }, { wch: 18 }, { wch: 22 }, { wch: 20 }, { wch: 18 }, { wch: 42 },
        { wch: 12 }, { wch: 12 }, { wch: 12 }, { wch: 13 }, { wch: 12 }, { wch: 40 },
        { wch: 15 }, { wch: 28 }, { wch: 24 }, { wch: 30 }
    ];

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Controle de Perdas');
    const dataHoje = _formatarDataLocalISO(new Date());
    XLSX.writeFile(wb, `Controle_de_Perdas_${dataHoje}.xlsx`);
};

// ==================== PAINEL VISUAL / ANALÍTICO ====================

function _garantirChartJsPerdas() {
    if (typeof window.Chart !== 'undefined') return Promise.resolve(true);
    return new Promise((resolve) => {
        const scriptExistente = document.getElementById('cdnChartJsPerdas');
        if (scriptExistente) {
            scriptExistente.addEventListener('load', () => resolve(true));
            scriptExistente.addEventListener('error', () => resolve(false));
            return;
        }
        const s = document.createElement('script');
        s.id = 'cdnChartJsPerdas';
        s.src = 'https://cdn.jsdelivr.net/npm/chart.js';
        s.onload = () => resolve(true);
        s.onerror = () => resolve(false);
        document.head.appendChild(s);
    });
}

function _destruirChartPerdas(chave) {
    if (window._chartsPerdas[chave]) {
        try { window._chartsPerdas[chave].destroy(); } catch (e) {}
        delete window._chartsPerdas[chave];
    }
}

function _renderizarRankingHtml(containerId, itens, corBarra) {
    const el = document.getElementById(containerId);
    if (!el) return;

    if (!itens.length) {
        el.innerHTML = `<div class="text-slate-500 text-center py-6">Sem dados no período selecionado.</div>`;
        return;
    }

    const maxMin = itens[0][1].mins || 1;
    el.innerHTML = itens.slice(0, 7).map(([nome, info], idx) => {
        const pct = Math.max(4, Math.round((info.mins / maxMin) * 100));
        return `
            <div>
                <div class="flex items-center justify-between text-[11px] mb-1">
                    <span class="font-semibold text-slate-200 truncate pr-2">${idx + 1}. ${_escaparHtmlPerdas(nome)}</span>
                    <span class="font-mono text-amber-400 whitespace-nowrap">${_formatarMinutosParaHHMM(info.mins)} <span class="text-slate-400 text-[10px]">(${info.qtd}x)</span></span>
                </div>
                <div class="w-full bg-slate-900 rounded-full h-2 overflow-hidden border border-slate-700/60">
                    <div class="h-full rounded-full" style="width:${pct}%; background:${corBarra};"></div>
                </div>
            </div>
        `;
    }).join('');
}

window.renderizarPainelPerdas = async function() {
    const lista = window._dadosControlePerdasFiltrados || [];
    const cfg = _getConfigClientePerdas();

    const dIni = document.getElementById('filtroPerdaDataIni')?.value?.split('-').reverse().join('/') || '';
    const dFim = document.getElementById('filtroPerdaDataFim')?.value?.split('-').reverse().join('/') || '';
    const badgePeriodo = document.getElementById('badgePainelPeriodo');
    if (badgePeriodo) badgePeriodo.textContent = dIni && dFim ? `${dIni} a ${dFim}` : 'Todos os registros';

    // Agregações
    const porDia = {};
    const porTipo = {};
    const porResp = { [cfg.cliente]: 0, [cfg.serranalog]: 0, OUTROS: 0 };
    const porTurno = { DIURNO: 0, NOTURNO: 0 };
    const porCarga = { CARREGADA: { mins: 0, qtd: 0 }, VAZIO: { mins: 0, qtd: 0 } };
    const porFrota = {};
    const porLocal = {};
    const porCausa = {};

    lista.forEach(item => {
        const mins = _getMinutosItem(item);
        const dia = _getDataInicioItem(item) || 'SEM DATA';
        porDia[dia] = (porDia[dia] || 0) + mins;

        const tipo = (item.tipo_perda || 'OUTROS').toUpperCase().trim();
        porTipo[tipo] = (porTipo[tipo] || 0) + mins;

        const resp = (item.vcc_x_srl || '').toUpperCase().trim();
        if (resp === 'VCC' || resp === 'VERACEL' || resp === 'SUZANO') porResp[cfg.cliente] += mins;
        else if (resp === 'SRL' || resp === 'SERRANALOG') porResp[cfg.serranalog] += mins;
        else porResp.OUTROS += mins;

        const turno = _normalizarTurnoPerdas(item.turno);
        if (turno === 'DIURNO' || turno === 'NOTURNO') porTurno[turno] += mins;

        const carga = (item.status_carga || '').toUpperCase().trim();
        if (carga === 'CARREGADA' || carga === 'VAZIO') {
            porCarga[carga].mins += mins;
            porCarga[carga].qtd += 1;
        }

        const frota = (item.frota || 'NÃO INFORMADA').toUpperCase().trim();
        if (!porFrota[frota]) porFrota[frota] = { mins: 0, qtd: 0 };
        porFrota[frota].mins += mins;
        porFrota[frota].qtd += 1;

        const local = (item.local || 'NÃO INFORMADO').toUpperCase().trim();
        if (!porLocal[local]) porLocal[local] = { mins: 0, qtd: 0 };
        porLocal[local].mins += mins;
        porLocal[local].qtd += 1;

        const causa = (item.causa_raiz || '').toUpperCase().trim();
        if (causa) {
            if (!porCausa[causa]) porCausa[causa] = { mins: 0, qtd: 0 };
            porCausa[causa].mins += mins;
            porCausa[causa].qtd += 1;
        }
    });

    // Rankings HTML (funcionam mesmo offline)
    _renderizarRankingHtml('rankingPerdasFrotas', Object.entries(porFrota).sort((a, b) => b[1].mins - a[1].mins), '#38bdf8');
    _renderizarRankingHtml('rankingPerdasLocais', Object.entries(porLocal).sort((a, b) => b[1].mins - a[1].mins), '#f59e0b');
    _renderizarRankingHtml('rankingPerdasCausas', Object.entries(porCausa).sort((a, b) => b[1].mins - a[1].mins), '#10b981');

    // Resumo Carga
    const elResumoCarga = document.getElementById('resumoCargaPainel');
    if (elResumoCarga) {
        elResumoCarga.innerHTML = `
            <div class="bg-slate-900/70 rounded-lg p-2 border border-slate-700/60">
                <div class="text-[10px] font-bold text-amber-400">CARREGADA</div>
                <div class="text-sm font-mono font-extrabold text-white">${_formatarMinutosParaHHMM(porCarga.CARREGADA.mins)}</div>
                <div class="text-[10px] text-slate-400">${porCarga.CARREGADA.qtd} registros</div>
            </div>
            <div class="bg-slate-900/70 rounded-lg p-2 border border-slate-700/60">
                <div class="text-[10px] font-bold text-slate-300">VAZIO</div>
                <div class="text-sm font-mono font-extrabold text-white">${_formatarMinutosParaHHMM(porCarga.VAZIO.mins)}</div>
                <div class="text-[10px] text-slate-400">${porCarga.VAZIO.qtd} registros</div>
            </div>
        `;
    }

    const chartOk = await _garantirChartJsPerdas();
    if (!chartOk || typeof window.Chart === 'undefined') return;

    const corTexto = '#cbd5e1';
    const corGrade = 'rgba(148, 163, 184, 0.12)';

    // 1. Gráfico Evolução Diária
    const diasOrd = Object.keys(porDia).sort();
    _destruirChartPerdas('evolucao');
    const ctxEvol = document.getElementById('chartPerdasEvolucao');
    if (ctxEvol) {
        window._chartsPerdas.evolucao = new Chart(ctxEvol, {
            type: 'bar',
            data: {
                labels: diasOrd.map(d => d.includes('-') ? d.split('-').reverse().slice(0, 2).join('/') : d),
                datasets: [{
                    label: 'Horas Perdidas',
                    data: diasOrd.map(d => Number((porDia[d] / 60).toFixed(2))),
                    backgroundColor: 'rgba(245, 158, 11, 0.75)',
                    borderColor: '#f59e0b',
                    borderWidth: 1,
                    borderRadius: 6
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: { display: false },
                    tooltip: {
                        callbacks: {
                            label: ctx => ` ${_formatarMinutosParaHHMM(Math.round(ctx.raw * 60))} (${ctx.raw}h)`
                        }
                    }
                },
                scales: {
                    x: { ticks: { color: corTexto, font: { size: 10 } }, grid: { display: false } },
                    y: { ticks: { color: corTexto, font: { size: 10 } }, grid: { color: corGrade }, beginAtZero: true }
                }
            }
        });
    }

    // 2. Gráfico Responsabilidade (Rosca)
    _destruirChartPerdas('responsabilidade');
    const ctxResp = document.getElementById('chartPerdasResponsabilidade');
    if (ctxResp) {
        window._chartsPerdas.responsabilidade = new Chart(ctxResp, {
            type: 'doughnut',
            data: {
                labels: [cfg.cliente, cfg.serranalog, 'OUTROS'],
                datasets: [{
                    data: [
                        Number((porResp[cfg.cliente] / 60).toFixed(2)),
                        Number((porResp[cfg.serranalog] / 60).toFixed(2)),
                        Number((porResp.OUTROS / 60).toFixed(2))
                    ],
                    backgroundColor: ['#38bdf8', '#f43f5e', '#64748b'],
                    borderColor: '#1e293b',
                    borderWidth: 2
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                cutout: '62%',
                plugins: {
                    legend: { position: 'bottom', labels: { color: corTexto, font: { size: 11 } } },
                    tooltip: {
                        callbacks: {
                            label: ctx => ` ${ctx.label}: ${_formatarMinutosParaHHMM(Math.round(ctx.raw * 60))} (${ctx.raw}h)`
                        }
                    }
                }
            }
        });
    }

    // 3. Gráfico Pareto por Tipo de Perda (Barras Horizontais)
    const tiposOrd = Object.entries(porTipo).sort((a, b) => b[1] - a[1]);
    _destruirChartPerdas('tipo');
    const ctxTipo = document.getElementById('chartPerdasTipo');
    if (ctxTipo) {
        window._chartsPerdas.tipo = new Chart(ctxTipo, {
            type: 'bar',
            data: {
                labels: tiposOrd.map(([t]) => t),
                datasets: [{
                    label: 'Horas Perdidas',
                    data: tiposOrd.map(([, m]) => Number((m / 60).toFixed(2))),
                    backgroundColor: 'rgba(244, 63, 94, 0.75)',
                    borderColor: '#f43f5e',
                    borderWidth: 1,
                    borderRadius: 5
                }]
            },
            options: {
                indexAxis: 'y',
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: { display: false },
                    tooltip: {
                        callbacks: {
                            label: ctx => ` ${_formatarMinutosParaHHMM(Math.round(ctx.raw * 60))} (${ctx.raw}h)`
                        }
                    }
                },
                scales: {
                    x: { ticks: { color: corTexto, font: { size: 10 } }, grid: { color: corGrade }, beginAtZero: true },
                    y: { ticks: { color: corTexto, font: { size: 10 } }, grid: { display: false } }
                }
            }
        });
    }

    // 4. Gráfico por Turno
    _destruirChartPerdas('turno');
    const ctxTurno = document.getElementById('chartPerdasTurno');
    if (ctxTurno) {
        window._chartsPerdas.turno = new Chart(ctxTurno, {
            type: 'doughnut',
            data: {
                labels: ['DIURNO', 'NOTURNO'],
                datasets: [{
                    data: [
                        Number((porTurno.DIURNO / 60).toFixed(2)),
                        Number((porTurno.NOTURNO / 60).toFixed(2))
                    ],
                    backgroundColor: ['#fbbf24', '#6366f1'],
                    borderColor: '#1e293b',
                    borderWidth: 2
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                cutout: '58%',
                plugins: {
                    legend: { position: 'bottom', labels: { color: corTexto, font: { size: 11 } } },
                    tooltip: {
                        callbacks: {
                            label: ctx => ` ${ctx.label}: ${_formatarMinutosParaHHMM(Math.round(ctx.raw * 60))}`
                        }
                    }
                }
            }
        });
    }
};