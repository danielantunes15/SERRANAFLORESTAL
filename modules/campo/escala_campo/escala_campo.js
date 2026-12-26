// ==================== modules/campo/escala_campo/escala_campo.js ====================

window.__campoEscalaState = {
    colaboradores: [],
    dataRef: '',
    semanaInicio: '', // Segunda-feira da semana exibida (YYYY-MM-DD)
    ano: new Date().getFullYear(),
    mes: new Date().getMonth() + 1,
    diasNoMes: 30
};

function normalizarTextoCampo(str) {
    return String(str || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}

// Identifica todos os colaboradores pertencentes ao setor Campo
function isColaboradorSetorCampo(colab) {
    const nomeSetor = typeof getNomeSetorRHEscala === 'function'
        ? getNomeSetorRHEscala(colab.setor_id)
        : (colab.setor || '');
    return normalizarTextoCampo(nomeSetor).includes('campo');
}

function getSegundaFeiraISOCampo(dataStr) {
    const dt = new Date(dataStr + 'T00:00:00');
    const dow = dt.getDay(); // 0=Dom, 1=Seg...
    const diff = dow === 0 ? -6 : 1 - dow;
    return adicionarDiasISORH(dataStr, diff);
}

window.initCampoEscala = async function() {
    const hojeISO = getDataHojeISORHEscala();
    const mesISO = hojeISO.slice(0, 7);

    const inpData = document.getElementById('campoEscalaDataRef');
    const inpMes = document.getElementById('campoEscalaMesAno');
    if (inpData && !inpData.value) inpData.value = hojeISO;
    if (inpMes && !inpMes.value) inpMes.value = mesISO;

    window.__campoEscalaState.dataRef = inpData ? inpData.value : hojeISO;
    window.__campoEscalaState.semanaInicio = getSegundaFeiraISOCampo(window.__campoEscalaState.dataRef);

    await window.carregarEscalaCampo();
};

window.mudarAbaEscalaCampo = function(aba) {
    const abas = {
        hoje: { div: 'abaCampoEscalaHoje', btn: 'tabBtnCampoHoje' },
        semanal: { div: 'abaCampoEscalaSemanal', btn: 'tabBtnCampoSemanal' },
        grade: { div: 'abaCampoEscalaGrade', btn: 'tabBtnCampoGrade' },
        historico: { div: 'abaCampoEscalaHistorico', btn: 'tabBtnCampoHistorico' }
    };

    Object.keys(abas).forEach(k => {
        const div = document.getElementById(abas[k].div);
        const btn = document.getElementById(abas[k].btn);
        if (div) div.classList.toggle('hidden', k !== aba);
        if (btn) {
            btn.className = k === aba
                ? 'px-4 py-2 rounded-lg text-sm font-bold bg-emerald-600 text-white transition flex items-center gap-2'
                : 'px-4 py-2 rounded-lg text-sm font-bold bg-slate-900 text-slate-400 hover:text-white border border-slate-800 transition flex items-center gap-2';
        }
    });

    if (aba === 'semanal') window.renderizarEscalaSemanalCampo();
    if (aba === 'historico') window.carregarHistoricoCampo();
};

window.aoMudarDataRefCampo = async function() {
    const dataRef = document.getElementById('campoEscalaDataRef')?.value;
    if (!dataRef) return;
    window.__campoEscalaState.dataRef = dataRef;
    window.__campoEscalaState.semanaInicio = getSegundaFeiraISOCampo(dataRef);

    const mesRef = dataRef.slice(0, 7);
    const inpMes = document.getElementById('campoEscalaMesAno');
    if (inpMes && inpMes.value !== mesRef) {
        inpMes.value = mesRef;
        await window.carregarEscalaCampo();
    } else {
        atualizarKPIsCampo();
        window.renderizarVisaoDiariaCampo();
        window.renderizarEscalaSemanalCampo();
    }
};

window.navegarSemanaCampo = async function(deltaDias) {
    const novaSegunda = adicionarDiasISORH(window.__campoEscalaState.semanaInicio, deltaDias);
    window.__campoEscalaState.semanaInicio = novaSegunda;

    const mesNova = novaSegunda.slice(0, 7);
    const inpMes = document.getElementById('campoEscalaMesAno');
    if (inpMes && inpMes.value !== mesNova) {
        inpMes.value = mesNova;
        await window.carregarEscalaCampo();
    } else {
        window.renderizarEscalaSemanalCampo();
    }
};

window.irParaSemanaAtualCampo = async function() {
    const hojeISO = getDataHojeISORHEscala();
    window.__campoEscalaState.semanaInicio = getSegundaFeiraISOCampo(hojeISO);
    const mesHoje = hojeISO.slice(0, 7);
    const inpMes = document.getElementById('campoEscalaMesAno');
    if (inpMes && inpMes.value !== mesHoje) {
        inpMes.value = mesHoje;
        await window.carregarEscalaCampo();
    } else {
        window.renderizarEscalaSemanalCampo();
    }
};

window.carregarEscalaCampo = async function() {
    const client = getSupabaseClientRHEscala();
    if (!client) return;

    const mesVal = document.getElementById('campoEscalaMesAno')?.value || getDataHojeISORHEscala().slice(0, 7);
    const [ano, mes] = mesVal.split('-').map(Number);
    const diasNoMes = new Date(ano, mes, 0).getDate();
    const inicioMes = `${ano}-${String(mes).padStart(2, '0')}-01`;
    const fimMes = `${ano}-${String(mes).padStart(2, '0')}-${String(diasNoMes).padStart(2, '0')}`;
    const inicioJanela = adicionarDiasISORH(inicioMes, -7);
    const fimJanela = adicionarDiasISORH(fimMes, 7);
    const filialId = getFilialAtualRHEscala();

    window.__campoEscalaState.ano = ano;
    window.__campoEscalaState.mes = mes;
    window.__campoEscalaState.diasNoMes = diasNoMes;

    window.__rhEscalaState.ano = ano;
    window.__rhEscalaState.mes = mes;
    window.__rhEscalaState.diasNoMes = diasNoMes;

    try {
        // 1. Tabela correta: 'setores' (igual ao RH e Controladoria)
        let qSetores = client.from('setores').select('id, nome, filial_id').eq('status', 'Ativo');
        let qConfig = client.from('rh_escalas_config').select('*');
        let qEscalas = client.from('rh_escalas').select('*').gte('data', inicioJanela).lte('data', fimJanela);
        let qFerias = client.from('rh_ferias').select('*').in('status', ['Aprovada', 'Em Gozo', 'Concluída']).lte('data_inicio', fimJanela).gte('data_fim', inicioJanela);
        let qAbs = client.from('rh_absenteismo').select('*').in('tipo_registro', ['ATESTADO', 'LICENCA', 'FALTA']).lte('data_inicio', fimJanela);
        let qBH = client.from('rh_banco_horas').select('id, motorista_id, data_extra, caminhao_placa, turno').gte('data_extra', inicioJanela).lte('data_extra', fimJanela);

        if (filialId !== null) {
            qSetores = qSetores.eq('filial_id', filialId);
            qConfig = qConfig.eq('filial_id', filialId);
            qEscalas = qEscalas.eq('filial_id', filialId);
            qFerias = qFerias.eq('filial_id', filialId);
            qAbs = qAbs.eq('filial_id', filialId);
            qBH = qBH.eq('filial_id', filialId);
        }

        // 2. Colaboradores ativos (mesmo padrão do RH)
        let colabsPromise;
        if (typeof db !== 'undefined' && typeof db.getColaboradores === 'function') {
            colabsPromise = db.getColaboradores().then(data => ({ data }));
        } else {
            let qColabs = client.from('colaboradores').select('*').order('nome', { ascending: true });
            if (filialId !== null) qColabs = qColabs.eq('filial_id', filialId);
            colabsPromise = qColabs;
        }

        const [resSetores, resColabs, resConfig, resEscalas, resFerias, resAbs, resBH] = await Promise.all([
            qSetores, colabsPromise, qConfig, qEscalas, qFerias, qAbs, qBH
        ]);

        const setoresMap = {};
        (resSetores.data || []).forEach(s => { setoresMap[String(s.id)] = s.nome; });
        window.__rhEscalaState.setoresMap = setoresMap;

        const todosColabs = (resColabs.data || []).filter(c =>
            typeof isColaboradorAtivoParaEscalaRH === 'function'
                ? isColaboradorAtivoParaEscalaRH(c)
                : String(c.status || 'Ativo').toLowerCase() !== 'desligado' && String(c.status || 'Ativo').toLowerCase() !== 'inativo'
        );
        window.__rhEscalaState.colaboradores = todosColabs;

        // Filtra todos os colaboradores do setor Campo (com ou sem escala)
        const colabsCampo = todosColabs.filter(isColaboradorSetorCampo);
        window.__campoEscalaState.colaboradores = colabsCampo;

        const configMap = {};
        (resConfig.data || []).forEach(c => { configMap[String(c.colaborador_id)] = c; });
        window.__rhEscalaState.configMap = configMap;

        const escalasMap = {};
        (resEscalas.data || []).forEach(e => { escalasMap[`${String(e.colaborador_id)}_${e.data}`] = e; });
        window.__rhEscalaState.escalasMap = escalasMap;

        const extrasBHMap = {};
        (resBH.data || []).forEach(b => { extrasBHMap[`${String(b.motorista_id)}_${b.data_extra}`] = b; });
        window.__rhEscalaState.extrasBHMap = extrasBHMap;

        const feriasMap = {};
        (resFerias.data || []).forEach(f => {
            if (!f.data_inicio || !f.data_fim) return;
            let cursor = f.data_inicio < inicioJanela ? inicioJanela : f.data_inicio;
            const limite = f.data_fim > fimJanela ? fimJanela : f.data_fim;
            while (cursor <= limite) {
                feriasMap[`${String(f.colaborador_id)}_${cursor}`] = f;
                cursor = adicionarDiasISORH(cursor, 1);
            }
        });
        window.__rhEscalaState.feriasMap = feriasMap;

        const absMap = {};
        (resAbs.data || []).forEach(a => {
            if (!a.data_inicio) return;
            const dias = Math.max(1, parseInt(a.dias_afastamento || 1, 10));
            for (let i = 0; i < dias; i++) {
                const d = adicionarDiasISORH(a.data_inicio, i);
                if (d >= inicioJanela && d <= fimJanela) {
                    absMap[`${String(a.colaborador_id)}_${d}`] = a;
                }
            }
        });
        window.__rhEscalaState.absenteismoMap = absMap;

        if (typeof window.carregarFeriadosRH === 'function') await window.carregarFeriadosRH(true);
        if (typeof window.carregarLetrasRH === 'function') await window.carregarLetrasRH(true);

        popularFiltrosCampo();
        atualizarKPIsCampo();
        window.renderizarVisaoDiariaCampo();
        window.renderizarEscalaSemanalCampo();
        window.renderizarGradeMensalCampo();
    } catch (err) {
        console.error('[Escala Campo] Erro ao carregar:', err);
    }
};

function popularFiltrosCampo() {
    const colabs = window.__campoEscalaState.colaboradores;
    const funcoes = [...new Set(colabs.map(c => c.funcao).filter(Boolean))].sort();
    const opts = '<option value="">Todas as Funções</option>' + funcoes.map(f => `<option value="${f}">${f}</option>`).join('');

    ['campoEscalaFiltroFuncaoHoje', 'campoFiltroFuncaoSemanal', 'campoEscalaFiltroFuncaoGrade'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.innerHTML = opts;
    });

    const selAlvo = document.getElementById('campoNovaEscalaAlvo');
    if (selAlvo) {
        selAlvo.innerHTML = `
            <option value="SEM_ESCALA">Todos do Campo SEM ESCALA</option>
            <option value="TODOS_CAMPO">Todos os colaboradores do Campo (${colabs.length})</option>
            <optgroup label="Colaborador Individual">
                ${colabs.map(c => {
                    const temCfg = Boolean(window.__rhEscalaState.configMap[String(c.id)]);
                    return `<option value="${c.id}">${c.nome} ${temCfg ? '' : '(Sem Escala)'}</option>`;
                }).join('')}
            </optgroup>
        `;
    }
}

function atualizarKPIsCampo() {
    const dataRef = window.__campoEscalaState.dataRef;
    const colabs = window.__campoEscalaState.colaboradores;
    let dia = 0, noite = 0, folga = 0, ausentes = 0, semEscala = 0;

    colabs.forEach(c => {
        const reg = calcularEscalaDiaAutomaticaRH(c.id, dataRef);
        if (!reg) {
            semEscala++;
            return;
        }
        if (['D', 'T', 'M', 'TA', 'TR', 'EX'].includes(reg.status)) dia++;
        else if (reg.status === 'N') noite++;
        else if (['F', 'DSR', 'FER'].includes(reg.status)) folga++;
        else if (['FE', 'AT', 'LIC', 'FA'].includes(reg.status)) ausentes++;
        else semEscala++;
    });

    const setTxt = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
    setTxt('campoEscalaKpiTotal', colabs.length);
    setTxt('campoEscalaKpiDia', dia);
    setTxt('campoEscalaKpiNoite', noite);
    setTxt('campoEscalaKpiFolga', folga);
    setTxt('campoEscalaKpiAusentes', ausentes);
    setTxt('campoEscalaKpiSemEscala', semEscala);
}

// ==================== ABA 1: HOJE NO CAMPO ====================
window.renderizarVisaoDiariaCampo = function() {
    const grid = document.getElementById('campoEscalaGridHoje');
    if (!grid) return;

    const dataRef = window.__campoEscalaState.dataRef;
    const busca = (document.getElementById('campoEscalaBuscaHoje')?.value || '').toLowerCase();
    const funcFiltro = document.getElementById('campoEscalaFiltroFuncaoHoje')?.value || '';

    const grupos = {
        dia: { titulo: 'Turno Dia / Adm', icon: 'fa-sun text-blue-400', itens: [] },
        noite: { titulo: 'Turno Noite', icon: 'fa-moon text-purple-400', itens: [] },
        outros: { titulo: 'Folga / Férias / Afast.', icon: 'fa-couch text-amber-400', itens: [] },
        semEscala: { titulo: 'Sem Escala Definida', icon: 'fa-exclamation-triangle text-rose-400', itens: [] }
    };

    window.__campoEscalaState.colaboradores.forEach(c => {
        if (busca && !(c.nome || '').toLowerCase().includes(busca)) return;
        if (funcFiltro && c.funcao !== funcFiltro) return;

        const reg = calcularEscalaDiaAutomaticaRH(c.id, dataRef);
        const st = reg ? reg.status : 'SEM_ESCALA';
        const item = { colab: c, reg, st };

        if (!reg) grupos.semEscala.itens.push(item);
        else if (['D', 'T', 'M', 'TA', 'TR', 'EX'].includes(st)) grupos.dia.itens.push(item);
        else if (st === 'N') grupos.noite.itens.push(item);
        else grupos.outros.itens.push(item);
    });

    grid.innerHTML = Object.entries(grupos).map(([chave, g]) => `
        <div class="bg-slate-900/90 border ${chave === 'semEscala' && g.itens.length > 0 ? 'border-rose-500/40' : 'border-slate-800'} rounded-xl overflow-hidden flex flex-col">
            <div class="px-4 py-3 bg-slate-950/80 border-b border-slate-800 flex items-center justify-between">
                <h4 class="text-sm font-bold text-white flex items-center gap-2">
                    <i class="fas ${g.icon}"></i> ${g.titulo}
                </h4>
                <span class="px-2 py-0.5 rounded-full bg-slate-800 text-xs font-bold text-slate-200">${g.itens.length}</span>
            </div>
            <div class="p-2 space-y-1.5 max-h-[55vh] overflow-y-auto">
                ${g.itens.length === 0 ? '<p class="text-xs text-slate-500 text-center py-6">Nenhum colaborador neste grupo.</p>' : g.itens.map(x => {
                    if (chave === 'semEscala') {
                        return `
                            <div class="px-3 py-2 rounded-lg bg-slate-950/70 border border-rose-500/20 flex items-center justify-between gap-2">
                                <div class="min-w-0">
                                    <div class="text-xs font-bold text-white truncate">${x.colab.nome}</div>
                                    <div class="text-[11px] text-slate-400 truncate">${x.colab.funcao || '-'}</div>
                                </div>
                                <button onclick="abrirModalNovaEscalaCampo('${x.colab.id}')" class="px-2 py-1 rounded bg-blue-600 hover:bg-blue-500 text-white text-[10px] font-bold shrink-0">
                                    + Criar Escala
                                </button>
                            </div>
                        `;
                    }
                    const cfgSt = RH_ESCALA_STATUS_CONFIG[x.st] || { label: x.st, bg: 'bg-slate-800', border: 'border-slate-700', text: 'text-slate-300' };
                    const cfgColab = window.__rhEscalaState.configMap[String(x.colab.id)];
                    const letraBadge = cfgColab?.letra ? `<span class="px-1.5 py-0.5 rounded bg-blue-600/20 text-blue-300 text-[10px] font-bold">${cfgColab.letra}</span>` : '';
                    return `
                        <button onclick="clicarCelulaCampo('${x.colab.id}', '${dataRef}')" class="w-full text-left px-3 py-2 rounded-lg bg-slate-950/60 hover:bg-slate-800/80 border border-slate-800/80 flex items-center justify-between gap-2 transition">
                            <div class="min-w-0">
                                <div class="text-xs font-bold text-white truncate flex items-center gap-1.5">${x.colab.nome} ${letraBadge}</div>
                                <div class="text-[11px] text-slate-400 truncate">${x.colab.funcao || '-'} ${x.reg?.turno ? '• ' + x.reg.turno : ''}</div>
                            </div>
                            <span class="px-2 py-0.5 rounded border text-[10px] font-extrabold shrink-0 ${cfgSt.bg} ${cfgSt.border} ${cfgSt.text}">${cfgSt.label}</span>
                        </button>
                    `;
                }).join('')}
            </div>
        </div>
    `).join('');
};

// ==================== ABA 2: ESCALA SEMANAL ====================
window.renderizarEscalaSemanalCampo = function() {
    const thead = document.getElementById('campoSemanalThead');
    const tbody = document.getElementById('campoSemanalTbody');
    const lblPeriodo = document.getElementById('campoSemanaPeriodoLabel');
    if (!thead || !tbody) return;

    const inicio = window.__campoEscalaState.semanaInicio || getSegundaFeiraISOCampo(getDataHojeISORHEscala());
    const fim = adicionarDiasISORH(inicio, 6);
    if (lblPeriodo) lblPeriodo.textContent = `${formatarDataBRRHEscala(inicio)} a ${formatarDataBRRHEscala(fim)}`;

    const diasSemanaNomes = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
    const datasSemana = [];
    for (let i = 0; i < 7; i++) datasSemana.push(adicionarDiasISORH(inicio, i));

    const hojeISO = getDataHojeISORHEscala();
    let thHtml = '<tr><th class="px-3 py-3 text-left sticky left-0 bg-slate-950 z-10 min-w-[230px] border-r border-slate-800">Colaborador / Escala</th>';
    datasSemana.forEach(dStr => {
        const dt = new Date(dStr + 'T00:00:00');
        const isHoje = dStr === hojeISO;
        const isFds = dt.getDay() === 0 || dt.getDay() === 6;
        thHtml += `<th class="px-2 py-2.5 text-center min-w-[105px] ${isHoje ? 'bg-emerald-600/20 text-emerald-300 border-b-2 border-emerald-400' : (isFds ? 'bg-slate-900/90 text-amber-300' : '')}">
            <div class="font-extrabold">${diasSemanaNomes[dt.getDay()]}</div>
            <div class="text-[11px] opacity-80">${dStr.slice(8, 10)}/${dStr.slice(5, 7)}</div>
        </th>`;
    });
    thHtml += '</tr>';
    thead.innerHTML = thHtml;

    const busca = (document.getElementById('campoBuscaSemanal')?.value || '').toLowerCase();
    const funcFiltro = document.getElementById('campoFiltroFuncaoSemanal')?.value || '';
    const statusEscalaFiltro = document.getElementById('campoFiltroStatusEscalaSemanal')?.value || '';

    const filtrados = window.__campoEscalaState.colaboradores.filter(c => {
        if (busca && !(c.nome || '').toLowerCase().includes(busca)) return false;
        if (funcFiltro && c.funcao !== funcFiltro) return false;
        const temCfg = Boolean(window.__rhEscalaState.configMap[String(c.id)]);
        if (statusEscalaFiltro === 'SEM_ESCALA' && temCfg) return false;
        if (statusEscalaFiltro === 'COM_ESCALA' && !temCfg) return false;
        return true;
    });

    if (filtrados.length === 0) {
        tbody.innerHTML = '<tr><td colspan="8" class="p-8 text-center text-slate-400">Nenhum colaborador do setor Campo encontrado.</td></tr>';
        return;
    }

    tbody.innerHTML = filtrados.map(c => {
        const cfg = window.__rhEscalaState.configMap[String(c.id)];
        const infoEscala = cfg
            ? `<span class="text-emerald-400 font-semibold">${cfg.letra ? 'Letra ' + cfg.letra + ' • ' : ''}${cfg.modelo_escala}</span>`
            : `<button onclick="abrirModalNovaEscalaCampo('${c.id}')" class="px-1.5 py-0.5 rounded bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 border border-rose-500/30 text-[10px] font-bold">+ Sem Escala (Criar)</button>`;

        let row = `<tr class="hover:bg-slate-800/30">
            <td class="px-3 py-2.5 sticky left-0 bg-slate-900 z-10 border-r border-slate-800">
                <div class="flex items-center justify-between gap-2">
                    <div class="font-bold text-white truncate max-w-[180px]">${c.nome}</div>
                    <button onclick="abrirModalNovaEscalaCampo('${c.id}')" title="Configurar escala" class="text-slate-400 hover:text-blue-400 text-xs">
                        <i class="fas fa-cog"></i>
                    </button>
                </div>
                <div class="text-[10px] text-slate-400 truncate mt-0.5">${c.funcao || '-'} • ${infoEscala}</div>
            </td>`;

        datasSemana.forEach(dStr => {
            const reg = calcularEscalaDiaAutomaticaRH(c.id, dStr);
            const st = reg ? reg.status : '-';
            const cfgSt = RH_ESCALA_STATUS_CONFIG[st] || { label: 'S/ Escala', bg: 'bg-slate-950/50 hover:bg-slate-800', border: 'border-slate-800', text: 'text-slate-500' };
            row += `<td class="p-1.5 text-center">
                <button onclick="clicarCelulaCampo('${c.id}', '${dStr}')" class="w-full py-1.5 px-1 rounded-lg border transition flex flex-col items-center justify-center ${cfgSt.bg} ${cfgSt.border} ${cfgSt.text}">
                    <span class="font-extrabold text-[11px]">${cfgSt.label}</span>
                    <span class="text-[9px] opacity-80 truncate max-w-[92px]">${reg?.turno || (reg ? cfgSt.desc : 'Definir')}</span>
                </button>
            </td>`;
        });

        row += '</tr>';
        return row;
    }).join('');
};

// ==================== ABA 3: GRADE MENSAL ====================
window.renderizarGradeMensalCampo = function() {
    const thead = document.getElementById('campoEscalaThead');
    const tbody = document.getElementById('campoEscalaTbody');
    if (!thead || !tbody) return;

    const { ano, mes, diasNoMes } = window.__campoEscalaState;
    const busca = (document.getElementById('campoEscalaBuscaGrade')?.value || '').toLowerCase();
    const funcFiltro = document.getElementById('campoEscalaFiltroFuncaoGrade')?.value || '';
    const letraFiltro = document.getElementById('campoEscalaFiltroLetraGrade')?.value || '';

    const diasSemana = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];
    let thHtml = '<tr><th class="px-3 py-2.5 text-left sticky left-0 bg-slate-950 z-10 min-w-[230px] border-r border-slate-800">Colaborador</th>';
    for (let d = 1; d <= diasNoMes; d++) {
        const dt = new Date(ano, mes - 1, d);
        const fds = dt.getDay() === 0 || dt.getDay() === 6;
        thHtml += `<th class="px-1 py-2 text-center min-w-[34px] ${fds ? 'bg-slate-900/90 text-amber-300' : ''}">
            <div>${String(d).padStart(2, '0')}</div>
            <div class="text-[9px] opacity-70">${diasSemana[dt.getDay()]}</div>
        </th>`;
    }
    thHtml += '</tr>';
    thead.innerHTML = thHtml;

    const filtrados = window.__campoEscalaState.colaboradores.filter(c => {
        if (busca && !(c.nome || '').toLowerCase().includes(busca)) return false;
        if (funcFiltro && c.funcao !== funcFiltro) return false;
        const cfg = window.__rhEscalaState.configMap[String(c.id)];
        if (letraFiltro === 'SEM_ESCALA') return !cfg;
        if (letraFiltro && (cfg?.letra || '') !== letraFiltro) return false;
        return true;
    });

    if (filtrados.length === 0) {
        tbody.innerHTML = `<tr><td colspan="${diasNoMes + 1}" class="p-8 text-center text-slate-400">Nenhum colaborador encontrado.</td></tr>`;
        return;
    }

    tbody.innerHTML = filtrados.map(c => {
        const cfg = window.__rhEscalaState.configMap[String(c.id)];
        const badgeEscala = cfg
            ? `<span class="text-blue-300">${cfg.letra ? 'Letra ' + cfg.letra : cfg.modelo_escala}</span>`
            : `<span class="text-rose-400 font-bold">Sem Escala</span>`;

        let row = `<tr class="hover:bg-slate-800/30">
            <td class="px-3 py-2 sticky left-0 bg-slate-900 z-10 border-r border-slate-800">
                <div class="flex items-center justify-between gap-2">
                    <div class="font-bold text-white truncate max-w-[180px]">${c.nome}</div>
                    <button onclick="abrirModalNovaEscalaCampo('${c.id}')" title="Criar/Editar Escala" class="text-slate-400 hover:text-blue-400 text-xs">
                        <i class="fas fa-cog"></i>
                    </button>
                </div>
                <div class="text-[10px] text-slate-400 truncate">${c.funcao || '-'} • ${badgeEscala}</div>
            </td>`;

        for (let d = 1; d <= diasNoMes; d++) {
            const dataStr = `${ano}-${String(mes).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
            const reg = calcularEscalaDiaAutomaticaRH(c.id, dataStr);
            const st = reg ? reg.status : '-';
            const cfgSt = RH_ESCALA_STATUS_CONFIG[st] || { label: '-', bg: 'bg-slate-950/40 hover:bg-slate-800', border: 'border-slate-800/60', text: 'text-slate-600' };
            const title = reg ? `${cfgSt.desc || st}${reg.turno ? ' (' + reg.turno + ')' : ''}${reg.observacao ? ' - ' + reg.observacao : ''}` : 'Sem escala (clique para definir)';

            row += `<td class="p-0.5 text-center">
                <button onclick="clicarCelulaCampo('${c.id}', '${dataStr}')" title="${title}" class="w-full h-7 rounded border text-[10px] font-bold transition ${cfgSt.bg} ${cfgSt.border} ${cfgSt.text}">
                    ${cfgSt.label}
                </button>
            </td>`;
        }
        row += '</tr>';
        return row;
    }).join('');
};

// ==================== MODAL: EDITAR DIA ====================
window.clicarCelulaCampo = async function(colabId, dataStr) {
    const reg = calcularEscalaDiaAutomaticaRH(colabId, dataStr);
    if (reg && (reg.origem === 'FERIAS' || reg.origem === 'ABSENTEISMO')) {
        if (typeof Swal !== 'undefined') {
            Swal.fire('Bloqueado pelo RH', `Este dia está vinculado ao módulo de ${reg.origem === 'FERIAS' ? 'Férias' : 'Absenteísmo'} (${reg.observacao}). Altere diretamente no RH.`, 'info');
        }
        return;
    }

    const pincel = document.getElementById('campoEscalaPincel')?.value || 'MODAL';
    if (pincel !== 'MODAL' && !document.getElementById('abaCampoEscalaGrade')?.classList.contains('hidden')) {
        const [st, jornada, turno] = pincel.split('|');
        await salvarAjusteDiretoCampo(colabId, dataStr, st, jornada || '12h', turno || '', 'Ajuste rápido via Escala Campo');
        return;
    }

    const colab = window.__campoEscalaState.colaboradores.find(c => String(c.id) === String(colabId));
    document.getElementById('campoModalColabId').value = colabId;
    document.getElementById('campoModalData').value = dataStr;
    document.getElementById('campoModalColabNome').textContent = colab ? `${colab.nome} (${colab.funcao || '-'})` : '';
    document.getElementById('campoModalDataLabel').textContent = `Data: ${formatarDataBRRHEscala(dataStr)}`;
    document.getElementById('campoModalInfoOrigem').textContent = reg ? `Atual: ${reg.status} ${reg.turno ? '(' + reg.turno + ')' : ''} • Origem: ${reg.origem}` : 'Colaborador sem escala definida neste dia';
    document.getElementById('campoModalStatus').value = reg && reg.status !== 'NAO_ADMITIDO' ? reg.status : 'D';
    document.getElementById('campoModalTurno').value = reg?.turno || '06:00-18:00';
    document.getElementById('campoModalObs').value = reg?.observacao || '';

    const modal = document.getElementById('modalDiaEscalaCampo');
    modal.classList.remove('hidden');
    modal.classList.add('flex');
};

window.fecharModalDiaCampo = function() {
    const modal = document.getElementById('modalDiaEscalaCampo');
    modal.classList.add('hidden');
    modal.classList.remove('flex');
};

window.salvarDiaEscalaCampo = async function() {
    const colabId = document.getElementById('campoModalColabId').value;
    const dataStr = document.getElementById('campoModalData').value;
    const status = document.getElementById('campoModalStatus').value;
    const turno = document.getElementById('campoModalTurno').value;
    const obs = document.getElementById('campoModalObs').value.trim();
    const jornada = turno.includes('07:30') || turno.includes('07:00') ? '8h' : '12h';

    await salvarAjusteDiretoCampo(colabId, dataStr, status, jornada, turno, obs || 'Ajuste realizado pelo módulo Campo');
    window.fecharModalDiaCampo();
};

async function salvarAjusteDiretoCampo(colabId, dataStr, status, jornada, turno, obs) {
    const client = getSupabaseClientRHEscala();
    if (!client) return;

    const colab = window.__campoEscalaState.colaboradores.find(c => String(c.id) === String(colabId));
    const regAnt = calcularEscalaDiaAutomaticaRH(colabId, dataStr);
    const usuario = getUsuarioLogadoNomeRHEscala();
    const agora = new Date().toISOString();
    const key = `${String(colabId)}_${dataStr}`;

    try {
        if (status === 'LIMPAR') {
            await client.from('rh_escalas').delete().eq('colaborador_id', String(colabId)).eq('data', dataStr);
            delete window.__rhEscalaState.escalasMap[key];
            if (typeof removerExtraBancoHorasRH === 'function') await removerExtraBancoHorasRH(colabId, dataStr);
        } else {
            const isFolga = ['F', 'DSR', 'FER'].includes(status);
            const payload = {
                filial_id: colab?.filial_id || getFilialAtualRHEscala(),
                colaborador_id: String(colabId),
                data: dataStr,
                status: status,
                jornada_horas: isFolga ? '-' : jornada,
                turno: isFolga ? null : turno,
                intervalo_almoco_min: isFolga ? 0 : 60,
                observacao: obs,
                updated_by: usuario,
                updated_at: agora
            };
            const { data, error } = await client.from('rh_escalas').upsert(payload, { onConflict: 'colaborador_id,data' }).select().single();
            if (error) throw error;
            window.__rhEscalaState.escalasMap[key] = data || payload;

            if (status === 'EX' && typeof sincronizarExtraBancoHorasRH === 'function') {
                await sincronizarExtraBancoHorasRH(colab, dataStr, turno, obs || 'Extra / Feriado (Escala Campo)');
            }
        }

        await client.from('rh_escalas_historico').insert([{
            filial_id: colab?.filial_id || getFilialAtualRHEscala(),
            colaborador_id: String(colabId),
            colaborador_nome: colab?.nome || '',
            funcao: colab?.funcao || '',
            data_escala: dataStr,
            acao: status === 'LIMPAR' ? 'CAMPO_REMOCAO_AJUSTE' : 'CAMPO_AJUSTE_ESCALA',
            status_anterior: regAnt?.status || null,
            status_novo: status === 'LIMPAR' ? 'AUTOMATICO' : status,
            turno_anterior: regAnt?.turno || null,
            turno_novo: turno || null,
            observacao: obs,
            alterado_por: usuario,
            alterado_em: agora
        }]);

        atualizarKPIsCampo();
        window.renderizarVisaoDiariaCampo();
        window.renderizarEscalaSemanalCampo();
        window.renderizarGradeMensalCampo();
    } catch (err) {
        console.error('[Escala Campo] Erro ao salvar:', err);
        if (typeof Swal !== 'undefined') Swal.fire('Erro', 'Não foi possível salvar: ' + err.message, 'error');
    }
}

// ==================== MODAL: CRIAR / CONFIGURAR NOVA ESCALA ====================
window.aoMudarModeloNovaEscalaCampo = function() {
    const modelo = document.getElementById('campoNovaEscalaModelo')?.value || '4x2';
    const selJornada = document.getElementById('campoNovaEscalaJornada');
    if (selJornada) selJornada.value = ['4x2', '4x4', '12x36'].includes(modelo) ? '12h' : '8h';
    if (typeof window.popularHorariosSelectRH === 'function') {
        window.popularHorariosSelectRH('campoNovaEscalaJornada', 'campoNovaEscalaHorario');
    }
};

window.aoMudarLetraNovaEscalaCampo = function() {
    const letra = document.getElementById('campoNovaEscalaLetra')?.value || '';
    const cfgLetra = window.__rhEscalaState.letrasMap[letra];
    if (cfgLetra) {
        document.getElementById('campoNovaEscalaModelo').value = cfgLetra.modelo_escala;
        document.getElementById('campoNovaEscalaJornada').value = cfgLetra.jornada_horas;
        window.popularHorariosSelectRH('campoNovaEscalaJornada', 'campoNovaEscalaHorario', cfgLetra.horario);
        document.getElementById('campoNovaEscalaAlmoco').value = String(cfgLetra.intervalo_almoco_min ?? 60);
        document.getElementById('campoNovaEscalaAncora').value = cfgLetra.data_inicio;
    }
};

window.abrirModalNovaEscalaCampo = function(colabId = '') {
    const hojeISO = getDataHojeISORHEscala();
    const selAlvo = document.getElementById('campoNovaEscalaAlvo');
    const cfg = colabId ? window.__rhEscalaState.configMap[String(colabId)] : null;

    if (selAlvo) selAlvo.value = colabId ? String(colabId) : 'SEM_ESCALA';
    document.getElementById('campoNovaEscalaVigencia').value = hojeISO;
    document.getElementById('campoNovaEscalaObs').value = '';

    if (cfg) {
        document.getElementById('campoNovaEscalaLetra').value = cfg.letra || '';
        document.getElementById('campoNovaEscalaModelo').value = cfg.modelo_escala || '4x2';
        document.getElementById('campoNovaEscalaJornada').value = cfg.jornada_horas || '12h';
        window.popularHorariosSelectRH('campoNovaEscalaJornada', 'campoNovaEscalaHorario', cfg.horario || '');
        document.getElementById('campoNovaEscalaAlmoco').value = String(cfg.intervalo_almoco_min ?? 60);
        document.getElementById('campoNovaEscalaAncora').value = cfg.data_ancora || hojeISO;
    } else {
        document.getElementById('campoNovaEscalaLetra').value = '';
        document.getElementById('campoNovaEscalaModelo').value = '4x2';
        document.getElementById('campoNovaEscalaAlmoco').value = '60';
        document.getElementById('campoNovaEscalaAncora').value = hojeISO;
        window.aoMudarModeloNovaEscalaCampo();
    }

    const modal = document.getElementById('modalNovaEscalaCampo');
    modal.classList.remove('hidden');
    modal.classList.add('flex');
};

window.fecharModalNovaEscalaCampo = function() {
    const modal = document.getElementById('modalNovaEscalaCampo');
    modal.classList.add('hidden');
    modal.classList.remove('flex');
};

window.salvarNovaEscalaCampo = async function() {
    const client = getSupabaseClientRHEscala();
    if (!client) return;

    const alvo = document.getElementById('campoNovaEscalaAlvo').value;
    const letra = document.getElementById('campoNovaEscalaLetra').value || null;
    const modelo = document.getElementById('campoNovaEscalaModelo').value;
    const jornada = document.getElementById('campoNovaEscalaJornada').value;
    const horario = document.getElementById('campoNovaEscalaHorario').value;
    const almocoMin = parseInt(document.getElementById('campoNovaEscalaAlmoco').value || '60', 10);
    const dataAncora = document.getElementById('campoNovaEscalaAncora').value;
    const dataVigencia = document.getElementById('campoNovaEscalaVigencia').value || getDataHojeISORHEscala();
    const obs = document.getElementById('campoNovaEscalaObs').value.trim();

    if (!dataAncora) {
        if (typeof Swal !== 'undefined') Swal.fire('Atenção', 'Informe a Data Âncora do ciclo.', 'warning');
        return;
    }

    let alvos = [];
    if (alvo === 'SEM_ESCALA') {
        alvos = window.__campoEscalaState.colaboradores.filter(c => !window.__rhEscalaState.configMap[String(c.id)]);
    } else if (alvo === 'TODOS_CAMPO') {
        alvos = window.__campoEscalaState.colaboradores;
    } else {
        alvos = window.__campoEscalaState.colaboradores.filter(c => String(c.id) === String(alvo));
    }

    if (alvos.length === 0) {
        if (typeof Swal !== 'undefined') Swal.fire('Atenção', 'Nenhum colaborador selecionado para configurar.', 'warning');
        return;
    }

    const turnoTipo = determinarTipoTurnoPorHorarioRH(modelo, jornada, horario);
    const usuario = getUsuarioLogadoNomeRHEscala();
    const agora = new Date().toISOString();
    const configs = [];
    const logs = [];

    try {
        for (const c of alvos) {
            const cfgAnt = window.__rhEscalaState.configMap[String(c.id)];
            if (cfgAnt && typeof congelarDiasAntesVigenciaRH === 'function') {
                await congelarDiasAntesVigenciaRH(cfgAnt, c, usuario, dataVigencia);
            }

            configs.push({
                filial_id: c.filial_id || getFilialAtualRHEscala(),
                colaborador_id: String(c.id),
                letra: letra,
                modelo_escala: modelo,
                jornada_horas: jornada,
                horario: horario,
                intervalo_almoco_min: isNaN(almocoMin) ? 60 : almocoMin,
                turno_tipo: turnoTipo,
                data_ancora: dataAncora,
                respeitar_feriados: modelo === '5x2' || modelo === '6x1',
                updated_by: usuario,
                updated_at: agora
            });

            logs.push({
                filial_id: c.filial_id || getFilialAtualRHEscala(),
                colaborador_id: String(c.id),
                colaborador_nome: c.nome || '',
                funcao: c.funcao || '',
                data_escala: dataVigencia,
                acao: 'CAMPO_NOVA_ESCALA',
                status_anterior: cfgAnt ? `${cfgAnt.letra ? '[' + cfgAnt.letra + '] ' : ''}${cfgAnt.modelo_escala} (${cfgAnt.horario})` : 'SEM_ESCALA',
                status_novo: `${letra ? '[' + letra + '] ' : ''}${modelo} (${horario})`,
                jornada_anterior: cfgAnt?.jornada_horas || null,
                jornada_nova: jornada,
                turno_anterior: cfgAnt?.horario || null,
                turno_novo: horario,
                modelo_escala: modelo,
                observacao: obs || `Escala configurada pelo módulo Campo • Vigente em ${formatarDataBRRHEscala(dataVigencia)}`,
                alterado_por: usuario,
                alterado_em: agora
            });
        }

        const { error } = await client.from('rh_escalas_config').upsert(configs, { onConflict: 'colaborador_id' });
        if (error) throw error;

        await client.from('rh_escalas_historico').insert(logs);

        window.fecharModalNovaEscalaCampo();
        await window.carregarEscalaCampo();

        if (typeof Swal !== 'undefined') {
            Swal.fire('Sucesso!', `Escala salva no RH para ${alvos.length} colaborador(es) do Campo.`, 'success');
        }
    } catch (err) {
        console.error('[Escala Campo] Erro ao criar escala:', err);
        if (typeof Swal !== 'undefined') Swal.fire('Erro', 'Falha ao salvar: ' + err.message, 'error');
    }
};

// ==================== HISTÓRICO & WHATSAPP ====================
window.carregarHistoricoCampo = async function() {
    const client = getSupabaseClientRHEscala();
    const tbody = document.getElementById('campoEscalaHistTbody');
    if (!client || !tbody) return;

    const idsCampo = window.__campoEscalaState.colaboradores.map(c => String(c.id));
    if (idsCampo.length === 0) {
        tbody.innerHTML = '<tr><td colspan="7" class="p-6 text-center text-slate-400">Sem registros.</td></tr>';
        return;
    }

    const { data, error } = await client
        .from('rh_escalas_historico')
        .select('*')
        .in('colaborador_id', idsCampo)
        .order('alterado_em', { ascending: false })
        .limit(80);

    if (error || !data || data.length === 0) {
        tbody.innerHTML = '<tr><td colspan="7" class="p-6 text-center text-slate-400">Nenhuma alteração registrada ainda.</td></tr>';
        return;
    }

    tbody.innerHTML = data.map(h => `
        <tr class="hover:bg-slate-800/40">
            <td class="px-4 py-2.5 text-slate-300 whitespace-nowrap">${new Date(h.alterado_em).toLocaleString('pt-BR')}</td>
            <td class="px-4 py-2.5 text-white font-semibold">${h.alterado_por || '-'}</td>
            <td class="px-4 py-2.5 text-slate-200">${h.colaborador_nome || '-'}</td>
            <td class="px-4 py-2.5 text-emerald-300 font-bold">${formatarDataBRRHEscala(h.data_escala)}</td>
            <td class="px-4 py-2.5"><span class="px-2 py-0.5 rounded bg-slate-800 text-[10px] font-bold text-blue-300">${h.acao}</span></td>
            <td class="px-4 py-2.5 text-slate-300">${h.status_anterior || '-'} &rarr; <strong class="text-white">${h.status_novo || '-'}</strong></td>
            <td class="px-4 py-2.5 text-slate-400">${h.observacao || '-'}</td>
        </tr>
    `).join('');
};

window.copiarResumoWhatsAppCampo = function() {
    const dataRef = window.__campoEscalaState.dataRef;
    const dia = [], noite = [], ausentes = [];

    window.__campoEscalaState.colaboradores.forEach(c => {
        const reg = calcularEscalaDiaAutomaticaRH(c.id, dataRef);
        if (!reg) return;
        const linha = `• ${c.nome} (${c.funcao || '-'}) ${reg.turno ? '[' + reg.turno + ']' : ''}`;
        if (['D', 'T', 'M', 'TA', 'TR', 'EX'].includes(reg.status)) dia.push(linha);
        else if (reg.status === 'N') noite.push(linha);
        else if (['FE', 'AT', 'LIC', 'FA'].includes(reg.status)) ausentes.push(`• ${c.nome} — ${reg.status}`);
    });

    const texto = [
        `*ESCALA DO CAMPO — ${formatarDataBRRHEscala(dataRef)}*`,
        ``,
        `*TURNO DIA / ADM (${dia.length}):*`,
        ...(dia.length ? dia : ['• Nenhum']),
        ``,
        `*TURNO NOITE (${noite.length}):*`,
        ...(noite.length ? noite : ['• Nenhum']),
        ``,
        `*FÉRIAS / AFASTADOS (${ausentes.length}):*`,
        ...(ausentes.length ? ausentes : ['• Nenhum'])
    ].join('\n');

    navigator.clipboard.writeText(texto).then(() => {
        if (typeof window.mostrarToast === 'function') {
            window.mostrarToast('Escala do dia copiada para o WhatsApp!', 'success');
        } else if (typeof Swal !== 'undefined') {
            Swal.fire('Copiado!', 'Escala do dia copiada para a área de transferência.', 'success');
        }
    });
};