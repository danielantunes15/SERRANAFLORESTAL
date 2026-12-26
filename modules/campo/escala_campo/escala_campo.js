// ==================== modules/campo/escala_campo/escala_campo.js ====================

window.__campoEscalaState = {
    colaboradores: [],
    frentesProprias: [],      // Frentes de config_gruas com tipo_frente = 'Propria'
    gruasEquipamentos: [],    // Equipamentos de frotas_documentos da categoria Grua
    alocacaoBaseMap: {},      // `${colaborador_id}` -> registro campo_alocacao_base
    alocacaoDiariaMap: {},    // `${colaborador_id}_${YYYY-MM-DD}` -> registro campo_alocacao_diaria
    dataRef: '',
    semanaInicio: '',
    ano: new Date().getFullYear(),
    mes: new Date().getMonth() + 1,
    diasNoMes: 30
};

function normalizarTextoCampo(str) {
    return String(str || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}

// Filtra colaboradores do setor Campo, excluindo Supervisores da escala
function isColaboradorSetorCampo(colab) {
    const nomeSetor = typeof getNomeSetorRHEscala === 'function'
        ? getNomeSetorRHEscala(colab.setor_id)
        : (colab.setor || '');
    const pertenceCampo = normalizarTextoCampo(nomeSetor).includes('campo');
    if (!pertenceCampo) return false;

    const funcaoNorm = normalizarTextoCampo(colab.funcao || '');
    if (funcaoNorm.includes('supervisor')) return false;

    return true;
}

function getCidadeColaboradorCampo(colab) {
    if (!colab) return '';
    const cidade = (colab.cidade || '').trim();
    if (!cidade) return '';
    return cidade;
}

function getCidadeCompletaColaboradorCampo(colab) {
    if (!colab) return 'Cidade não informada';
    const cidade = (colab.cidade || '').trim();
    const bairro = (colab.bairro || '').trim();
    if (cidade && bairro) return `${cidade} (${bairro})`;
    if (cidade) return cidade;
    return 'Cidade não informada';
}

function getSegundaFeiraISOCampo(dataStr) {
    const dt = new Date(dataStr + 'T00:00:00');
    const dow = dt.getDay();
    const diff = dow === 0 ? -6 : 1 - dow;
    return adicionarDiasISORH(dataStr, diff);
}

// Resolve a alocação efetiva do colaborador em uma data (prioriza diária, depois base)
function getAlocacaoEfetivaCampo(colabId, dataStr) {
    const keyDia = `${String(colabId)}_${dataStr}`;
    const diaria = window.__campoEscalaState.alocacaoDiariaMap[keyDia];
    const base = window.__campoEscalaState.alocacaoBaseMap[String(colabId)];

    const tipoAtuacao = base?.tipo_atuacao || 'FIXO';
    if (diaria) {
        return {
            tipo_atuacao: tipoAtuacao,
            frente_id: diaria.frente_id ?? base?.frente_id ?? null,
            frente_nome: diaria.frente_nome || base?.frente_nome || '',
            frente_2_id: diaria.frente_2_id ?? null,
            frente_2_nome: diaria.frente_2_nome || '',
            grua_id: diaria.grua_id ?? base?.grua_id ?? null,
            grua_codigo: diaria.grua_codigo || base?.grua_codigo || '',
            origem_alocacao: 'DIARIA',
            observacao: diaria.observacao || ''
        };
    }

    if (base) {
        return {
            tipo_atuacao: tipoAtuacao,
            frente_id: base.frente_id ?? null,
            frente_nome: base.frente_nome || '',
            frente_2_id: base.frente_2_id ?? null,
            frente_2_nome: base.frente_2_nome || '',
            grua_id: base.grua_id ?? null,
            grua_codigo: base.grua_codigo || '',
            origem_alocacao: 'BASE',
            observacao: base.observacao || ''
        };
    }

    return {
        tipo_atuacao: 'FIXO',
        frente_id: null,
        frente_nome: '',
        frente_2_id: null,
        frente_2_nome: '',
        grua_id: null,
        grua_codigo: '',
        origem_alocacao: 'SEM_ALOCACAO',
        observacao: ''
    };
}

function formatarFrentesTextoCampo(aloc) {
    if (!aloc) return '';
    if (aloc.frente_nome && aloc.frente_2_nome) return `${aloc.frente_nome} + ${aloc.frente_2_nome}`;
    return aloc.frente_nome || aloc.frente_2_nome || '';
}

function getLabelGruaEquipamento(g) {
    if (!g) return '';
    const ident = g.apelido ? `${g.apelido} (${g.placa})` : g.placa;
    return g.marca_modelo ? `${ident} — ${g.marca_modelo}` : ident;
}

function getCodigoCurtoGrua(g) {
    if (!g) return '';
    return g.apelido ? `${g.apelido} (${g.placa})` : g.placa;
}

window.initCampoEscala = async function() {
    const hojeISO = getDataHojeISORHEscala();
    const mesISO = hojeISO.slice(0, 7);

    const inpData = document.getElementById('campoEscalaDataRef');
    const inpFrentesData = document.getElementById('campoFrentesDataRef');
    const inpMes = document.getElementById('campoEscalaMesAno');

    if (inpData && !inpData.value) inpData.value = hojeISO;
    if (inpFrentesData && !inpFrentesData.value) inpFrentesData.value = hojeISO;
    if (inpMes && !inpMes.value) inpMes.value = mesISO;

    window.__campoEscalaState.dataRef = inpData ? inpData.value : hojeISO;
    window.__campoEscalaState.semanaInicio = getSegundaFeiraISOCampo(window.__campoEscalaState.dataRef);

    await window.carregarEscalaCampo();
};

window.mudarAbaEscalaCampo = function(aba) {
    const abas = {
        hoje: { div: 'abaCampoEscalaHoje', btn: 'tabBtnCampoHoje' },
        frentes: { div: 'abaCampoEscalaFrentes', btn: 'tabBtnCampoFrentes' },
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

    if (aba === 'frentes') window.renderizarPainelFrentesGruasCampo();
    if (aba === 'semanal') window.renderizarEscalaSemanalCampo();
    if (aba === 'historico') window.carregarHistoricoCampo();
};

window.aoMudarDataRefCampo = async function() {
    const dataRef = document.getElementById('campoEscalaDataRef')?.value;
    if (!dataRef) return;
    window.__campoEscalaState.dataRef = dataRef;
    window.__campoEscalaState.semanaInicio = getSegundaFeiraISOCampo(dataRef);

    const inpFrentes = document.getElementById('campoFrentesDataRef');
    if (inpFrentes) inpFrentes.value = dataRef;

    const mesRef = dataRef.slice(0, 7);
    const inpMes = document.getElementById('campoEscalaMesAno');
    if (inpMes && inpMes.value !== mesRef) {
        inpMes.value = mesRef;
        await window.carregarEscalaCampo();
    } else {
        atualizarKPIsCampo();
        window.renderizarVisaoDiariaCampo();
        window.renderizarPainelFrentesGruasCampo();
        window.renderizarEscalaSemanalCampo();
    }
};

window.aoMudarDataFrentesCampo = async function() {
    const dataRef = document.getElementById('campoFrentesDataRef')?.value;
    if (!dataRef) return;
    const inpData = document.getElementById('campoEscalaDataRef');
    if (inpData) inpData.value = dataRef;
    await window.aoMudarDataRefCampo();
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

// ==================== CARREGAMENTO PRINCIPAL ====================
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
        let qSetores = client.from('setores').select('id, nome, filial_id').eq('status', 'Ativo');
        let qConfig = client.from('rh_escalas_config').select('*');
        let qEscalas = client.from('rh_escalas').select('*').gte('data', inicioJanela).lte('data', fimJanela);
        let qFerias = client.from('rh_ferias').select('*').in('status', ['Aprovada', 'Em Gozo', 'Concluída']).lte('data_inicio', fimJanela).gte('data_fim', inicioJanela);
        let qAbs = client.from('rh_absenteismo').select('*').in('tipo_registro', ['ATESTADO', 'LICENCA', 'FALTA']).lte('data_inicio', fimJanela);
        let qBH = client.from('rh_banco_horas').select('id, motorista_id, data_extra, caminhao_placa, turno').gte('data_extra', inicioJanela).lte('data_extra', fimJanela);

        // Frentes Próprias (config_gruas) e Equipamentos Grua (frotas_documentos)
        let qFrentes = client.from('config_gruas').select('*').eq('tipo_frente', 'Propria').order('frente', { ascending: true });
        let qGruas = client.from('frotas_documentos').select('id, placa, apelido, marca_modelo, tipo_veiculo, ativo, filial_id').ilike('tipo_veiculo', 'grua').order('apelido', { ascending: true });

        // Alocação Base e Diária do Campo
        let qAlocBase = client.from('campo_alocacao_base').select('*');
        let qAlocDiaria = client.from('campo_alocacao_diaria').select('*').gte('data', inicioJanela).lte('data', fimJanela);

        if (filialId !== null) {
            qSetores = qSetores.eq('filial_id', filialId);
            qConfig = qConfig.eq('filial_id', filialId);
            qEscalas = qEscalas.eq('filial_id', filialId);
            qFerias = qFerias.eq('filial_id', filialId);
            qAbs = qAbs.eq('filial_id', filialId);
            qBH = qBH.eq('filial_id', filialId);
            qFrentes = qFrentes.eq('filial_id', filialId);
            qGruas = qGruas.eq('filial_id', filialId);
            qAlocBase = qAlocBase.eq('filial_id', filialId);
            qAlocDiaria = qAlocDiaria.eq('filial_id', filialId);
        }

        let colabsPromise;
        if (typeof db !== 'undefined' && typeof db.getColaboradores === 'function') {
            colabsPromise = db.getColaboradores().then(data => ({ data }));
        } else {
            let qColabs = client.from('colaboradores').select('*').order('nome', { ascending: true });
            if (filialId !== null) qColabs = qColabs.eq('filial_id', filialId);
            colabsPromise = qColabs;
        }

        const [
            resSetores, resColabs, resConfig, resEscalas, resFerias, resAbs, resBH,
            resFrentes, resGruas, resAlocBase, resAlocDiaria
        ] = await Promise.all([
            qSetores, colabsPromise, qConfig, qEscalas, qFerias, qAbs, qBH,
            qFrentes, qGruas, qAlocBase, qAlocDiaria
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

        // Todos os colaboradores do setor Campo (excluindo Supervisores)
        window.__campoEscalaState.colaboradores = todosColabs.filter(isColaboradorSetorCampo);

        // Frentes Próprias ativas
        window.__campoEscalaState.frentesProprias = (resFrentes.data || []).filter(f => f.ativo !== false);

        // Equipamentos da categoria Grua ativos
        window.__campoEscalaState.gruasEquipamentos = (resGruas.data || []).filter(g => g.ativo !== false);

        // Mapas de alocação base e diária
        const alocBaseMap = {};
        (resAlocBase.data || []).forEach(a => { alocBaseMap[String(a.colaborador_id)] = a; });
        window.__campoEscalaState.alocacaoBaseMap = alocBaseMap;

        const alocDiariaMap = {};
        (resAlocDiaria.data || []).forEach(a => { alocDiariaMap[`${String(a.colaborador_id)}_${a.data}`] = a; });
        window.__campoEscalaState.alocacaoDiariaMap = alocDiariaMap;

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
        window.renderizarPainelFrentesGruasCampo();
        window.renderizarEscalaSemanalCampo();
        window.renderizarGradeMensalCampo();
    } catch (err) {
        console.error('[Escala Campo] Erro ao carregar:', err);
    }
};

function popularFiltrosCampo() {
    const colabs = window.__campoEscalaState.colaboradores;
    const frentes = window.__campoEscalaState.frentesProprias;
    const gruas = window.__campoEscalaState.gruasEquipamentos;

    const funcoes = [...new Set(colabs.map(c => c.funcao).filter(Boolean))].sort();
    const optsFunc = '<option value="">Todas as Funções</option>' + funcoes.map(f => `<option value="${f}">${f}</option>`).join('');
    ['campoEscalaFiltroFuncaoHoje', 'campoFiltroFuncaoSemanal', 'campoEscalaFiltroFuncaoGrade'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.innerHTML = optsFunc;
    });

    const optsFrentesFiltro = '<option value="">Todas as Frentes</option><option value="SEM_FRENTE">Sem Frente</option>' +
        frentes.map(f => `<option value="${f.id}">${f.ordem ? '[' + f.ordem + '] ' : ''}${f.frente}</option>`).join('');
    ['campoEscalaFiltroFrenteHoje', 'campoFiltroFrenteSemanal', 'campoEscalaFiltroFrenteGrade'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.innerHTML = optsFrentesFiltro;
    });

    const selTTFrente = document.getElementById('campoTTFrente');
    if (selTTFrente) {
        selTTFrente.innerHTML = '<option value="TODAS">Todas as Frentes (Resumo Geral)</option>' +
            frentes.map(f => `<option value="${f.id}">${f.ordem ? '[' + f.ordem + '] ' : ''}${f.frente}</option>`).join('') +
            '<option value="SEM_FRENTE">Colaboradores Sem Frente</option>';
    }

    const optsFrenteSelect = '<option value="">-- Nenhuma / Não definida --</option>' +
        frentes.map(f => `<option value="${f.id}">${f.ordem ? '[' + f.ordem + '] ' : ''}${f.frente}</option>`).join('');
    ['campoModalFrenteDia', 'campoModalFrente2Dia', 'campoBaseFrente1', 'campoBaseFrente2'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.innerHTML = optsFrenteSelect;
    });

    const optsGruaSelect = '<option value="">-- Nenhuma Grua --</option>' +
        gruas.map(g => `<option value="${g.id}">${getLabelGruaEquipamento(g)}</option>`).join('');
    ['campoModalGruaDia', 'campoBaseGrua'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.innerHTML = optsGruaSelect;
    });

    const selAlvo = document.getElementById('campoNovaEscalaAlvo');
    if (selAlvo) {
        selAlvo.innerHTML = `
            <option value="SEM_ESCALA">Todos do Campo SEM ESCALA</option>
            <option value="TODOS_CAMPO">Todos os colaboradores do Campo (${colabs.length})</option>
            <optgroup label="Colaborador Individual">
                ${colabs.map(c => {
                    const temCfg = Boolean(window.__rhEscalaState.configMap[String(c.id)]);
                    const cid = getCidadeColaboradorCampo(c);
                    return `<option value="${c.id}">${c.nome}${cid ? ' — ' + cid : ''} ${temCfg ? '' : '(Sem Escala)'}</option>`;
                }).join('')}
            </optgroup>
        `;
    }

    const selBaseColab = document.getElementById('campoBaseColabId');
    if (selBaseColab) {
        selBaseColab.innerHTML = '<option value="">Selecione o colaborador...</option>' +
            colabs.map(c => {
                const cid = getCidadeColaboradorCampo(c);
                return `<option value="${c.id}">${c.nome} (${c.funcao || '-'}${cid ? ' • ' + cid : ''})</option>`;
            }).join('');
    }
}

function atualizarKPIsCampo() {
    const dataRef = window.__campoEscalaState.dataRef;
    const colabs = window.__campoEscalaState.colaboradores;
    let dia = 0, noite = 0, folga = 0, ausentes = 0, semEscala = 0;

    colabs.forEach(c => {
        const reg = calcularEscalaDiaAutomaticaRH(c.id, dataRef);
        if (!reg) { semEscala++; return; }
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

function matchFiltroFrenteCampo(aloc, frenteFiltro) {
    if (!frenteFiltro) return true;
    if (frenteFiltro === 'SEM_FRENTE') return !aloc.frente_id && !aloc.frente_2_id;
    return String(aloc.frente_id || '') === String(frenteFiltro) || String(aloc.frente_2_id || '') === String(frenteFiltro);
}

// ==================== ABA 1: HOJE NO CAMPO ====================
window.renderizarVisaoDiariaCampo = function() {
    const grid = document.getElementById('campoEscalaGridHoje');
    if (!grid) return;

    const dataRef = window.__campoEscalaState.dataRef;
    const busca = (document.getElementById('campoEscalaBuscaHoje')?.value || '').toLowerCase();
    const funcFiltro = document.getElementById('campoEscalaFiltroFuncaoHoje')?.value || '';
    const frenteFiltro = document.getElementById('campoEscalaFiltroFrenteHoje')?.value || '';

    const grupos = {
        dia: { titulo: 'Turno Dia / Adm', icon: 'fa-sun text-blue-400', itens: [] },
        noite: { titulo: 'Turno Noite', icon: 'fa-moon text-purple-400', itens: [] },
        outros: { titulo: 'Folga / Férias / Afast.', icon: 'fa-couch text-amber-400', itens: [] },
        semEscala: { titulo: 'Sem Escala Definida', icon: 'fa-exclamation-triangle text-rose-400', itens: [] }
    };

    window.__campoEscalaState.colaboradores.forEach(c => {
        const aloc = getAlocacaoEfetivaCampo(c.id, dataRef);
        const frentesTxt = formatarFrentesTextoCampo(aloc);
        const cidadeTxt = getCidadeColaboradorCampo(c);
        if (busca && !`${c.nome || ''} ${aloc.grua_codigo || ''} ${frentesTxt} ${cidadeTxt}`.toLowerCase().includes(busca)) return;
        if (funcFiltro && c.funcao !== funcFiltro) return;
        if (!matchFiltroFrenteCampo(aloc, frenteFiltro)) return;

        const reg = calcularEscalaDiaAutomaticaRH(c.id, dataRef);
        const st = reg ? reg.status : 'SEM_ESCALA';
        const item = { colab: c, reg, st, aloc, frentesTxt, cidadeTxt };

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
                    const badgePerfil = x.aloc.tipo_atuacao === 'FOLGUISTA'
                        ? '<span class="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[9px] font-bold">FOLG</span>'
                        : '';
                    const badgeCidade = x.cidadeTxt
                        ? `<span class="px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-300 border border-sky-500/30 text-[10px] font-semibold"><i class="fas fa-map-marker-alt mr-1"></i>${x.cidadeTxt}</span>`
                        : '';
                    const badgeFrente = x.frentesTxt
                        ? `<span class="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 text-[10px] font-semibold">${x.frentesTxt}</span>`
                        : '';
                    const badgeGrua = x.aloc.grua_codigo
                        ? `<span class="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30 text-[10px] font-bold"><i class="fas fa-truck-loading mr-1"></i>${x.aloc.grua_codigo}</span>`
                        : '';

                    if (chave === 'semEscala') {
                        return `
                            <div class="px-3 py-2 rounded-lg bg-slate-950/70 border border-rose-500/20 space-y-1.5">
                                <div class="flex items-center justify-between gap-2">
                                    <div class="min-w-0">
                                        <div class="text-xs font-bold text-white truncate flex items-center gap-1">${x.colab.nome} ${badgePerfil}</div>
                                        <div class="text-[11px] text-slate-400 truncate">${x.colab.funcao || '-'}</div>
                                    </div>
                                    <button onclick="abrirModalNovaEscalaCampo('${x.colab.id}')" class="px-2 py-1 rounded bg-blue-600 hover:bg-blue-500 text-white text-[10px] font-bold shrink-0">
                                        + Escala
                                    </button>
                                </div>
                                ${(badgeCidade || badgeFrente || badgeGrua) ? `<div class="flex flex-wrap gap-1">${badgeCidade}${badgeFrente}${badgeGrua}</div>` : ''}
                            </div>
                        `;
                    }
                    const cfgSt = RH_ESCALA_STATUS_CONFIG[x.st] || { label: x.st, bg: 'bg-slate-800', border: 'border-slate-700', text: 'text-slate-300' };
                    const cfgColab = window.__rhEscalaState.configMap[String(x.colab.id)];
                    const letraBadge = cfgColab?.letra ? `<span class="px-1.5 py-0.5 rounded bg-blue-600/20 text-blue-300 text-[10px] font-bold">${cfgColab.letra}</span>` : '';
                    return `
                        <button onclick="clicarCelulaCampo('${x.colab.id}', '${dataRef}')" class="w-full text-left px-3 py-2 rounded-lg bg-slate-950/60 hover:bg-slate-800/80 border border-slate-800/80 space-y-1.5 transition">
                            <div class="flex items-center justify-between gap-2">
                                <div class="min-w-0">
                                    <div class="text-xs font-bold text-white truncate flex items-center gap-1.5">${x.colab.nome} ${letraBadge} ${badgePerfil}</div>
                                    <div class="text-[11px] text-slate-400 truncate">${x.colab.funcao || '-'} ${x.reg?.turno ? '• ' + x.reg.turno : ''}</div>
                                </div>
                                <span class="px-2 py-0.5 rounded border text-[10px] font-extrabold shrink-0 ${cfgSt.bg} ${cfgSt.border} ${cfgSt.text}">${cfgSt.label}</span>
                            </div>
                            ${(badgeCidade || badgeFrente || badgeGrua) ? `<div class="flex flex-wrap gap-1">${badgeCidade}${badgeFrente}${badgeGrua}</div>` : ''}
                        </button>
                    `;
                }).join('')}
            </div>
        </div>
    `).join('');
};

// ==================== ABA 2: FRENTES PRÓPRIAS & GRUAS ====================
window.renderizarPainelFrentesGruasCampo = function() {
    const dataRef = window.__campoEscalaState.dataRef;
    const lblData = document.getElementById('campoFrentesDataLabel');
    if (lblData) lblData.textContent = formatarDataBRRHEscala(dataRef);

    const gridFrentes = document.getElementById('campoGridPorFrente');
    const gridGruas = document.getElementById('campoGridPorGrua');
    if (!gridFrentes || !gridGruas) return;

    const frentes = window.__campoEscalaState.frentesProprias;
    const gruas = window.__campoEscalaState.gruasEquipamentos;
    const colabs = window.__campoEscalaState.colaboradores;

    // 1. Agrupar quem está escalado hoje por Frente Própria
    const mapaFrentes = {};
    frentes.forEach(f => {
        mapaFrentes[String(f.id)] = { frente: f, dia: [], noite: [], folgaAusente: [] };
    });
    const semFrente = [];

    // 2. Agrupar operadores por Grua
    const mapaGruas = {};
    gruas.forEach(g => {
        mapaGruas[String(g.id)] = { grua: g, dia: [], noite: [] };
    });

    colabs.forEach(c => {
        const reg = calcularEscalaDiaAutomaticaRH(c.id, dataRef);
        const aloc = getAlocacaoEfetivaCampo(c.id, dataRef);
        const st = reg ? reg.status : 'SEM_ESCALA';
        const isDia = ['D', 'T', 'M', 'TA', 'TR', 'EX'].includes(st);
        const isNoite = st === 'N';
        const item = { colab: c, reg, st, aloc, cidade: getCidadeColaboradorCampo(c) };

        const idsFrentesColab = [];
        if (aloc.frente_id && mapaFrentes[String(aloc.frente_id)]) idsFrentesColab.push(String(aloc.frente_id));
        if (aloc.frente_2_id && mapaFrentes[String(aloc.frente_2_id)] && String(aloc.frente_2_id) !== String(aloc.frente_id)) {
            idsFrentesColab.push(String(aloc.frente_2_id));
        }

        if (idsFrentesColab.length === 0) {
            if (isDia || isNoite) semFrente.push(item);
        } else {
            idsFrentesColab.forEach(fid => {
                if (isDia) mapaFrentes[fid].dia.push(item);
                else if (isNoite) mapaFrentes[fid].noite.push(item);
                else mapaFrentes[fid].folgaAusente.push(item);
            });
        }

        if (aloc.grua_id && mapaGruas[String(aloc.grua_id)]) {
            if (isDia) mapaGruas[String(aloc.grua_id)].dia.push(item);
            else if (isNoite) mapaGruas[String(aloc.grua_id)].noite.push(item);
        }
    });

    // Renderizar Cards de Frentes Próprias
    if (frentes.length === 0) {
        gridFrentes.innerHTML = '<div class="col-span-full p-6 bg-slate-900/80 border border-slate-800 rounded-xl text-center text-xs text-slate-400">Nenhuma Frente Própria cadastrada em Configurações de Metas (config_gruas).</div>';
    } else {
        const renderItemFrente = (x) => `
            <button onclick="clicarCelulaCampo('${x.colab.id}', '${dataRef}')" class="w-full text-left px-2.5 py-1.5 rounded bg-slate-950/70 hover:bg-slate-800 border border-slate-800/80 flex items-center justify-between gap-2 text-[11px]">
                <div class="min-w-0">
                    <div class="font-bold text-white truncate">
                        ${x.colab.nome}
                        ${x.aloc.tipo_atuacao === 'FOLGUISTA' ? '<span class="ml-1 px-1 rounded bg-amber-500/20 text-amber-300 text-[9px]">FOLG</span>' : ''}
                    </div>
                    <div class="text-[10px] text-slate-400 truncate flex items-center gap-1.5">
                        <span>${x.colab.funcao || '-'}</span>
                        ${x.cidade ? `<span class="text-sky-300"><i class="fas fa-map-marker-alt text-[9px] mr-0.5"></i>${x.cidade}</span>` : ''}
                    </div>
                </div>
                ${x.aloc.grua_codigo ? `<span class="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30 text-[10px] font-bold shrink-0">${x.aloc.grua_codigo}</span>` : ''}
            </button>
        `;

        gridFrentes.innerHTML = Object.values(mapaFrentes).map(mf => `
            <div class="bg-slate-900/90 border border-emerald-500/30 rounded-xl overflow-hidden flex flex-col">
                <div class="px-4 py-3 bg-slate-950/80 border-b border-slate-800 flex items-center justify-between gap-2">
                    <div class="font-extrabold text-emerald-400 text-sm flex items-center gap-2 truncate">
                        <i class="fas fa-star text-xs"></i>
                        ${mf.frente.ordem ? `[${mf.frente.ordem}] ` : ''}${mf.frente.frente}
                    </div>
                    <div class="flex items-center gap-2 shrink-0">
                        <span class="text-[11px] font-bold text-slate-300">Dia: ${mf.dia.length} • Noite: ${mf.noite.length}</span>
                        <button onclick="abrirModalTrocaTurnoCampo('${mf.frente.id}')" title="Enviar lista deste carro no WhatsApp" class="px-2 py-1 rounded bg-emerald-600/20 hover:bg-emerald-600/40 border border-emerald-500/40 text-emerald-300 text-[10px] font-bold">
                            <i class="fab fa-whatsapp"></i>
                        </button>
                    </div>
                </div>
                <div class="p-3 space-y-3">
                    <div>
                        <div class="text-[10px] font-bold uppercase text-blue-400 mb-1.5"><i class="fas fa-sun mr-1"></i> Turno Dia (${mf.dia.length})</div>
                        <div class="space-y-1">${mf.dia.length ? mf.dia.map(renderItemFrente).join('') : '<p class="text-[11px] text-slate-500 italic">Sem colaboradores no turno Dia.</p>'}</div>
                    </div>
                    <div>
                        <div class="text-[10px] font-bold uppercase text-purple-400 mb-1.5"><i class="fas fa-moon mr-1"></i> Turno Noite (${mf.noite.length})</div>
                        <div class="space-y-1">${mf.noite.length ? mf.noite.map(renderItemFrente).join('') : '<p class="text-[11px] text-slate-500 italic">Sem colaboradores no turno Noite.</p>'}</div>
                    </div>
                </div>
            </div>
        `).join('') + (semFrente.length > 0 ? `
            <div class="bg-slate-900/90 border border-slate-700 rounded-xl overflow-hidden flex flex-col">
                <div class="px-4 py-3 bg-slate-950/80 border-b border-slate-800 flex items-center justify-between">
                    <div class="font-extrabold text-slate-300 text-sm">Trabalhando Sem Frente Vinculada</div>
                    <span class="text-xs font-bold text-rose-400">${semFrente.length}</span>
                </div>
                <div class="p-3 space-y-1 max-h-64 overflow-y-auto">${semFrente.map(renderItemFrente).join('')}</div>
            </div>
        ` : '');
    }

    // Renderizar Mapa de Máquinas (Gruas)
    if (gruas.length === 0) {
        gridGruas.innerHTML = '<div class="col-span-full p-5 bg-slate-900/80 border border-slate-800 rounded-xl text-center text-xs text-slate-400">Nenhum equipamento da categoria GRUA encontrado em Gestão de Frotas.</div>';
    } else {
        gridGruas.innerHTML = Object.values(mapaGruas).map(mg => `
            <div class="bg-slate-900/90 border border-amber-500/30 rounded-xl p-3.5 space-y-2.5">
                <div class="flex items-center justify-between border-b border-slate-800 pb-2">
                    <div class="min-w-0">
                        <div class="text-sm font-extrabold text-amber-300 truncate"><i class="fas fa-truck-loading mr-1.5"></i>${getCodigoCurtoGrua(mg.grua)}</div>
                        <div class="text-[10px] text-slate-400 truncate">${mg.grua.marca_modelo || 'Categoria Grua'}</div>
                    </div>
                </div>
                <div class="space-y-1.5 text-xs">
                    <div class="bg-blue-500/10 border border-blue-500/20 rounded-lg p-2">
                        <span class="text-[10px] font-bold uppercase text-blue-300 block mb-0.5"><i class="fas fa-sun mr-1"></i>Operador Dia</span>
                        ${mg.dia.length ? mg.dia.map(x => `<div class="font-bold text-white truncate">${x.colab.nome} ${x.aloc.tipo_atuacao === 'FOLGUISTA' ? '(Folg)' : ''} ${x.cidade ? `<span class="text-[10px] font-normal text-sky-300">• ${x.cidade}</span>` : ''}</div>`).join('') : '<span class="text-[11px] text-slate-500 italic">Sem operador</span>'}
                    </div>
                    <div class="bg-purple-500/10 border border-purple-500/20 rounded-lg p-2">
                        <span class="text-[10px] font-bold uppercase text-purple-300 block mb-0.5"><i class="fas fa-moon mr-1"></i>Operador Noite</span>
                        ${mg.noite.length ? mg.noite.map(x => `<div class="font-bold text-white truncate">${x.colab.nome} ${x.aloc.tipo_atuacao === 'FOLGUISTA' ? '(Folg)' : ''} ${x.cidade ? `<span class="text-[10px] font-normal text-sky-300">• ${x.cidade}</span>` : ''}</div>`).join('') : '<span class="text-[11px] text-slate-500 italic">Sem operador</span>'}
                    </div>
                </div>
            </div>
        `).join('');
    }

    window.renderizarTabelaAlocacaoBaseCampo();
};

window.renderizarTabelaAlocacaoBaseCampo = function() {
    const tbody = document.getElementById('campoAlocacaoBaseTbody');
    if (!tbody) return;

    const busca = (document.getElementById('campoBuscaAlocacaoBase')?.value || '').toLowerCase();
    const lista = window.__campoEscalaState.colaboradores.filter(c =>
        !busca ||
        (c.nome || '').toLowerCase().includes(busca) ||
        (c.funcao || '').toLowerCase().includes(busca) ||
        (c.cidade || '').toLowerCase().includes(busca)
    );

    tbody.innerHTML = lista.map(c => {
        const base = window.__campoEscalaState.alocacaoBaseMap[String(c.id)];
        const isFolg = base?.tipo_atuacao === 'FOLGUISTA';
        const cidadeTxt = getCidadeColaboradorCampo(c);
        const badgeTipo = base
            ? (isFolg
                ? '<span class="px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30 font-bold text-[10px]">FOLGUISTA</span>'
                : '<span class="px-2 py-0.5 rounded bg-blue-500/20 text-blue-300 border border-blue-500/30 font-bold text-[10px]">FIXO</span>')
            : '<span class="text-slate-500 text-[10px]">Não definido</span>';

        return `<tr class="hover:bg-slate-800/40">
            <td class="px-4 py-2 font-bold text-white">${c.nome}</td>
            <td class="px-4 py-2 text-slate-300">${c.funcao || '-'}</td>
            <td class="px-4 py-2 text-sky-300 font-semibold">${cidadeTxt ? `<i class="fas fa-map-marker-alt text-[10px] mr-1"></i>${cidadeTxt}` : '<span class="text-slate-500">-</span>'}</td>
            <td class="px-4 py-2">${badgeTipo}</td>
            <td class="px-4 py-2 text-emerald-300 font-semibold">${base?.frente_nome || '-'}</td>
            <td class="px-4 py-2 text-emerald-200">${base?.frente_2_nome || '-'}</td>
            <td class="px-4 py-2 text-amber-300 font-semibold">${base?.grua_codigo || '-'}</td>
            <td class="px-4 py-2 text-right">
                <button onclick="abrirModalAlocacaoBaseCampo('${c.id}')" class="px-2.5 py-1 bg-blue-600/20 hover:bg-blue-600/40 text-blue-300 rounded text-xs font-semibold">
                    <i class="fas fa-edit mr-1"></i> Definir
                </button>
            </td>
        </tr>`;
    }).join('');
};

// ==================== ABA 3: ESCALA SEMANAL ====================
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
    let thHtml = '<tr><th class="px-3 py-3 text-left sticky left-0 bg-slate-950 z-10 min-w-[250px] border-r border-slate-800">Colaborador / Cidade / Escala</th>';
    datasSemana.forEach(dStr => {
        const dt = new Date(dStr + 'T00:00:00');
        const isHoje = dStr === hojeISO;
        const isFds = dt.getDay() === 0 || dt.getDay() === 6;
        thHtml += `<th class="px-2 py-2.5 text-center min-w-[115px] ${isHoje ? 'bg-emerald-600/20 text-emerald-300 border-b-2 border-emerald-400' : (isFds ? 'bg-slate-900/90 text-amber-300' : '')}">
            <div class="font-extrabold">${diasSemanaNomes[dt.getDay()]}</div>
            <div class="text-[11px] opacity-80">${dStr.slice(8, 10)}/${dStr.slice(5, 7)}</div>
        </th>`;
    });
    thHtml += '</tr>';
    thead.innerHTML = thHtml;

    const busca = (document.getElementById('campoBuscaSemanal')?.value || '').toLowerCase();
    const funcFiltro = document.getElementById('campoFiltroFuncaoSemanal')?.value || '';
    const frenteFiltro = document.getElementById('campoFiltroFrenteSemanal')?.value || '';
    const statusEscalaFiltro = document.getElementById('campoFiltroStatusEscalaSemanal')?.value || '';

    const filtrados = window.__campoEscalaState.colaboradores.filter(c => {
        const alocBase = getAlocacaoEfetivaCampo(c.id, inicio);
        const cidadeTxt = getCidadeColaboradorCampo(c);
        if (busca && !`${c.nome || ''} ${alocBase.grua_codigo || ''} ${cidadeTxt}`.toLowerCase().includes(busca)) return false;
        if (funcFiltro && c.funcao !== funcFiltro) return false;
        if (!matchFiltroFrenteCampo(alocBase, frenteFiltro)) return false;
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
        const base = window.__campoEscalaState.alocacaoBaseMap[String(c.id)];
        const cidadeTxt = getCidadeColaboradorCampo(c);
        const infoEscala = cfg
            ? `<span class="text-emerald-400 font-semibold">${cfg.letra ? 'Letra ' + cfg.letra + ' • ' : ''}${cfg.modelo_escala}</span>`
            : `<button onclick="abrirModalNovaEscalaCampo('${c.id}')" class="px-1.5 py-0.5 rounded bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 border border-rose-500/30 text-[10px] font-bold">+ Sem Escala</button>`;

        const badgePerfil = base?.tipo_atuacao === 'FOLGUISTA'
            ? '<span class="px-1 rounded bg-amber-500/20 text-amber-300 text-[9px] font-bold">FOLG</span>'
            : '';

        let row = `<tr class="hover:bg-slate-800/30">
            <td class="px-3 py-2.5 sticky left-0 bg-slate-900 z-10 border-r border-slate-800">
                <div class="flex items-center justify-between gap-1.5">
                    <div class="font-bold text-white truncate max-w-[180px]">${c.nome} ${badgePerfil}</div>
                    <div class="flex items-center gap-1">
                        <button onclick="abrirModalAlocacaoBaseCampo('${c.id}')" title="Frente / Grua Base" class="text-slate-400 hover:text-amber-400 text-xs">
                            <i class="fas fa-truck-loading"></i>
                        </button>
                        <button onclick="abrirModalNovaEscalaCampo('${c.id}')" title="Configurar escala" class="text-slate-400 hover:text-blue-400 text-xs">
                            <i class="fas fa-cog"></i>
                        </button>
                    </div>
                </div>
                <div class="text-[10px] text-slate-400 truncate mt-0.5">${c.funcao || '-'} • ${infoEscala}</div>
                ${cidadeTxt ? `<div class="text-[10px] text-sky-300 truncate mt-0.5"><i class="fas fa-map-marker-alt text-[9px] mr-1"></i>${cidadeTxt}</div>` : ''}
            </td>`;

        datasSemana.forEach(dStr => {
            const reg = calcularEscalaDiaAutomaticaRH(c.id, dStr);
            const aloc = getAlocacaoEfetivaCampo(c.id, dStr);
            const frentesTxt = formatarFrentesTextoCampo(aloc);
            const st = reg ? reg.status : '-';
            const cfgSt = RH_ESCALA_STATUS_CONFIG[st] || { label: 'S/ Escala', bg: 'bg-slate-950/50 hover:bg-slate-800', border: 'border-slate-800', text: 'text-slate-500' };
            const isTrab = ['D', 'N', 'T', 'M', 'TA', 'TR', 'EX'].includes(st);

            row += `<td class="p-1.5 text-center">
                <button onclick="clicarCelulaCampo('${c.id}', '${dStr}')" class="w-full py-1.5 px-1 rounded-lg border transition flex flex-col items-center justify-center ${cfgSt.bg} ${cfgSt.border} ${cfgSt.text}">
                    <span class="font-extrabold text-[11px]">${cfgSt.label}</span>
                    <span class="text-[9px] opacity-85 truncate max-w-[102px]">${isTrab && frentesTxt ? frentesTxt : (reg?.turno || (reg ? cfgSt.desc : 'Definir'))}</span>
                    ${isTrab && aloc.grua_codigo ? `<span class="text-[9px] text-amber-300 font-bold truncate max-w-[102px]">${aloc.grua_codigo}</span>` : ''}
                </button>
            </td>`;
        });

        row += '</tr>';
        return row;
    }).join('');
};

// ==================== ABA 4: GRADE MENSAL ====================
window.renderizarGradeMensalCampo = function() {
    const thead = document.getElementById('campoEscalaThead');
    const tbody = document.getElementById('campoEscalaTbody');
    if (!thead || !tbody) return;

    const { ano, mes, diasNoMes } = window.__campoEscalaState;
    const busca = (document.getElementById('campoEscalaBuscaGrade')?.value || '').toLowerCase();
    const funcFiltro = document.getElementById('campoEscalaFiltroFuncaoGrade')?.value || '';
    const frenteFiltro = document.getElementById('campoEscalaFiltroFrenteGrade')?.value || '';
    const letraFiltro = document.getElementById('campoEscalaFiltroLetraGrade')?.value || '';

    const diasSemana = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];
    let thHtml = '<tr><th class="px-3 py-2.5 text-left sticky left-0 bg-slate-950 z-10 min-w-[240px] border-r border-slate-800">Colaborador</th>';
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
        const base = getAlocacaoEfetivaCampo(c.id, window.__campoEscalaState.dataRef);
        const cidadeTxt = getCidadeColaboradorCampo(c);
        if (busca && !`${c.nome || ''} ${base.grua_codigo || ''} ${cidadeTxt}`.toLowerCase().includes(busca)) return false;
        if (funcFiltro && c.funcao !== funcFiltro) return false;
        if (!matchFiltroFrenteCampo(base, frenteFiltro)) return false;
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
        const base = window.__campoEscalaState.alocacaoBaseMap[String(c.id)];
        const cidadeTxt = getCidadeColaboradorCampo(c);
        const badgeEscala = cfg
            ? `<span class="text-blue-300">${cfg.letra ? 'Letra ' + cfg.letra : cfg.modelo_escala}</span>`
            : `<span class="text-rose-400 font-bold">Sem Escala</span>`;
        const infoFrente = base?.frente_nome ? ` • <span class="text-emerald-400">${base.frente_nome}</span>` : '';
        const infoCidade = cidadeTxt ? ` • <span class="text-sky-300">${cidadeTxt}</span>` : '';

        let row = `<tr class="hover:bg-slate-800/30">
            <td class="px-3 py-2 sticky left-0 bg-slate-900 z-10 border-r border-slate-800">
                <div class="flex items-center justify-between gap-1.5">
                    <div class="font-bold text-white truncate max-w-[175px]">${c.nome}</div>
                    <div class="flex items-center gap-1">
                        <button onclick="abrirModalAlocacaoBaseCampo('${c.id}')" title="Frente / Grua Base" class="text-slate-400 hover:text-amber-400 text-xs">
                            <i class="fas fa-truck-loading"></i>
                        </button>
                        <button onclick="abrirModalNovaEscalaCampo('${c.id}')" title="Criar/Editar Escala" class="text-slate-400 hover:text-blue-400 text-xs">
                            <i class="fas fa-cog"></i>
                        </button>
                    </div>
                </div>
                <div class="text-[10px] text-slate-400 truncate">${badgeEscala}${infoFrente}${infoCidade}</div>
            </td>`;

        for (let d = 1; d <= diasNoMes; d++) {
            const dataStr = `${ano}-${String(mes).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
            const reg = calcularEscalaDiaAutomaticaRH(c.id, dataStr);
            const aloc = getAlocacaoEfetivaCampo(c.id, dataStr);
            const st = reg ? reg.status : '-';
            const cfgSt = RH_ESCALA_STATUS_CONFIG[st] || { label: '-', bg: 'bg-slate-950/40 hover:bg-slate-800', border: 'border-slate-800/60', text: 'text-slate-600' };
            const frentesTxt = formatarFrentesTextoCampo(aloc);
            const title = `${reg ? (cfgSt.desc || st) : 'Sem escala'}${frentesTxt ? ' | Frente: ' + frentesTxt : ''}${aloc.grua_codigo ? ' | Grua: ' + aloc.grua_codigo : ''}${cidadeTxt ? ' | Cidade: ' + cidadeTxt : ''}`;

            row += `<td class="p-0.5 text-center">
                <button onclick="clicarCelulaCampo('${c.id}', '${dataStr}')" title="${title}" class="w-full h-7 rounded border text-[10px] font-bold transition relative ${cfgSt.bg} ${cfgSt.border} ${cfgSt.text}">
                    ${cfgSt.label}
                    ${aloc.origem_alocacao === 'DIARIA' ? '<span class="w-1.5 h-1.5 rounded-full bg-amber-400 absolute top-0.5 right-0.5"></span>' : ''}
                </button>
            </td>`;
        }
        row += '</tr>';
        return row;
    }).join('');
};

// ==================== MODAL 1: EDITAR DIA (ESCALA + FRENTE/GRUA) ====================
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
    const aloc = getAlocacaoEfetivaCampo(colabId, dataStr);
    const cidadeTxt = getCidadeColaboradorCampo(colab);

    document.getElementById('campoModalColabId').value = colabId;
    document.getElementById('campoModalData').value = dataStr;
    document.getElementById('campoModalColabNome').textContent = colab
        ? `${colab.nome} (${colab.funcao || '-'}) • ${aloc.tipo_atuacao}${cidadeTxt ? ' • ' + cidadeTxt : ''}`
        : '';
    document.getElementById('campoModalDataLabel').textContent = `Data: ${formatarDataBRRHEscala(dataStr)}`;
    document.getElementById('campoModalInfoOrigem').textContent = reg ? `Escala atual: ${reg.status} ${reg.turno ? '(' + reg.turno + ')' : ''}` : 'Sem escala definida neste dia';

    document.getElementById('campoModalStatus').value = 'MANTER';
    document.getElementById('campoModalTurno').value = reg?.turno || '06:00-18:00';
    document.getElementById('campoModalFrenteDia').value = aloc.frente_id ? String(aloc.frente_id) : '';
    document.getElementById('campoModalFrente2Dia').value = aloc.frente_2_id ? String(aloc.frente_2_id) : '';
    document.getElementById('campoModalGruaDia').value = aloc.grua_id ? String(aloc.grua_id) : '';
    document.getElementById('campoModalObs').value = aloc.observacao || reg?.observacao || '';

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
    const client = getSupabaseClientRHEscala();
    if (!client) return;

    const colabId = document.getElementById('campoModalColabId').value;
    const dataStr = document.getElementById('campoModalData').value;
    const status = document.getElementById('campoModalStatus').value;
    const turno = document.getElementById('campoModalTurno').value;
    const frente1Id = document.getElementById('campoModalFrenteDia').value;
    const frente2Id = document.getElementById('campoModalFrente2Dia').value;
    const gruaId = document.getElementById('campoModalGruaDia').value;
    const obs = document.getElementById('campoModalObs').value.trim();

    const colab = window.__campoEscalaState.colaboradores.find(c => String(c.id) === String(colabId));
    const jornada = turno.includes('07:30') || turno.includes('07:00') ? '8h' : '12h';

    // 1. Salva ajuste na escala do RH (se usuário alterou status)
    if (status !== 'MANTER') {
        await salvarAjusteDiretoCampo(colabId, dataStr, status, jornada, turno, obs || 'Ajuste realizado pelo módulo Campo', false);
    }

    // 2. Salva alocação diária de Frente(s) e Grua
    try {
        const f1 = window.__campoEscalaState.frentesProprias.find(f => String(f.id) === String(frente1Id));
        const f2 = window.__campoEscalaState.frentesProprias.find(f => String(f.id) === String(frente2Id));
        const gr = window.__campoEscalaState.gruasEquipamentos.find(g => String(g.id) === String(gruaId));
        const alocAnt = getAlocacaoEfetivaCampo(colabId, dataStr);
        const usuario = getUsuarioLogadoNomeRHEscala();
        const agora = new Date().toISOString();

        const payloadDia = {
            filial_id: colab?.filial_id || getFilialAtualRHEscala(),
            colaborador_id: String(colabId),
            data: dataStr,
            frente_id: f1 ? f1.id : null,
            frente_nome: f1 ? f1.frente : null,
            frente_2_id: f2 ? f2.id : null,
            frente_2_nome: f2 ? f2.frente : null,
            grua_id: gr ? gr.id : null,
            grua_codigo: gr ? getCodigoCurtoGrua(gr) : null,
            observacao: obs || null,
            updated_by: usuario,
            updated_at: agora
        };

        const { data, error } = await client
            .from('campo_alocacao_diaria')
            .upsert(payloadDia, { onConflict: 'colaborador_id,data' })
            .select()
            .single();
        if (error) throw error;

        window.__campoEscalaState.alocacaoDiariaMap[`${String(colabId)}_${dataStr}`] = data || payloadDia;

        const antStr = `Frente: ${formatarFrentesTextoCampo(alocAnt) || '-'} | Grua: ${alocAnt.grua_codigo || '-'}`;
        const novStr = `Frente: ${formatarFrentesTextoCampo(payloadDia) || '-'} | Grua: ${payloadDia.grua_codigo || '-'}`;

        if (antStr !== novStr) {
            await client.from('campo_alocacao_historico').insert([{
                filial_id: payloadDia.filial_id,
                colaborador_id: String(colabId),
                colaborador_nome: colab?.nome || '',
                funcao: colab?.funcao || '',
                data_referencia: dataStr,
                acao: 'ALOCACAO_DIARIA',
                detalhe_anterior: antStr,
                detalhe_novo: novStr,
                observacao: obs || 'Alocação diária de Frente/Grua atualizada',
                alterado_por: usuario,
                alterado_em: agora
            }]);
        }

        window.fecharModalDiaCampo();
        atualizarKPIsCampo();
        window.renderizarVisaoDiariaCampo();
        window.renderizarPainelFrentesGruasCampo();
        window.renderizarEscalaSemanalCampo();
        window.renderizarGradeMensalCampo();
    } catch (err) {
        console.error('[Escala Campo] Erro ao salvar alocação do dia:', err);
        if (typeof Swal !== 'undefined') Swal.fire('Erro', 'Falha ao salvar frente/grua do dia: ' + err.message, 'error');
    }
};

async function salvarAjusteDiretoCampo(colabId, dataStr, status, jornada, turno, obs, renderizar = true) {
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

        if (renderizar) {
            atualizarKPIsCampo();
            window.renderizarVisaoDiariaCampo();
            window.renderizarPainelFrentesGruasCampo();
            window.renderizarEscalaSemanalCampo();
            window.renderizarGradeMensalCampo();
        }
    } catch (err) {
        console.error('[Escala Campo] Erro ao salvar escala:', err);
        if (typeof Swal !== 'undefined') Swal.fire('Erro', 'Não foi possível salvar: ' + err.message, 'error');
    }
}

// ==================== MODAL 2: ALOCAÇÃO BASE (FIXO / FOLGUISTA) ====================
window.aoMudarTipoAtuacaoBase = function() {
    const tipo = document.getElementById('campoBaseTipoAtuacao')?.value || 'FIXO';
    const boxF2 = document.getElementById('campoBoxBaseFrente2');
    if (boxF2) boxF2.style.opacity = tipo === 'FOLGUISTA' ? '1' : '0.5';
};

window.aoSelecionarColabAlocacaoBase = function() {
    const colabId = document.getElementById('campoBaseColabId')?.value;
    const base = colabId ? window.__campoEscalaState.alocacaoBaseMap[String(colabId)] : null;
    document.getElementById('campoBaseTipoAtuacao').value = base?.tipo_atuacao || 'FIXO';
    document.getElementById('campoBaseFrente1').value = base?.frente_id ? String(base.frente_id) : '';
    document.getElementById('campoBaseFrente2').value = base?.frente_2_id ? String(base.frente_2_id) : '';
    document.getElementById('campoBaseGrua').value = base?.grua_id ? String(base.grua_id) : '';
    document.getElementById('campoBaseObs').value = base?.observacao || '';
    window.aoMudarTipoAtuacaoBase();
};

window.abrirModalAlocacaoBaseCampo = function(colabId = '') {
    const sel = document.getElementById('campoBaseColabId');
    if (sel) sel.value = colabId ? String(colabId) : '';
    window.aoSelecionarColabAlocacaoBase();

    const modal = document.getElementById('modalAlocacaoBaseCampo');
    modal.classList.remove('hidden');
    modal.classList.add('flex');
};

window.fecharModalAlocacaoBaseCampo = function() {
    const modal = document.getElementById('modalAlocacaoBaseCampo');
    modal.classList.add('hidden');
    modal.classList.remove('flex');
};

window.salvarAlocacaoBaseCampo = async function() {
    const client = getSupabaseClientRHEscala();
    if (!client) return;

    const colabId = document.getElementById('campoBaseColabId').value;
    const tipoAtuacao = document.getElementById('campoBaseTipoAtuacao').value;
    const frente1Id = document.getElementById('campoBaseFrente1').value;
    const frente2Id = document.getElementById('campoBaseFrente2').value;
    const gruaId = document.getElementById('campoBaseGrua').value;
    const obs = document.getElementById('campoBaseObs').value.trim();

    if (!colabId) {
        if (typeof Swal !== 'undefined') Swal.fire('Atenção', 'Selecione um colaborador.', 'warning');
        return;
    }

    const colab = window.__campoEscalaState.colaboradores.find(c => String(c.id) === String(colabId));
    const f1 = window.__campoEscalaState.frentesProprias.find(f => String(f.id) === String(frente1Id));
    const f2 = window.__campoEscalaState.frentesProprias.find(f => String(f.id) === String(frente2Id));
    const gr = window.__campoEscalaState.gruasEquipamentos.find(g => String(g.id) === String(gruaId));
    const baseAnt = window.__campoEscalaState.alocacaoBaseMap[String(colabId)];
    const usuario = getUsuarioLogadoNomeRHEscala();
    const agora = new Date().toISOString();

    const payload = {
        filial_id: colab?.filial_id || getFilialAtualRHEscala(),
        colaborador_id: String(colabId),
        tipo_atuacao: tipoAtuacao,
        frente_id: f1 ? f1.id : null,
        frente_nome: f1 ? f1.frente : null,
        frente_2_id: tipoAtuacao === 'FOLGUISTA' && f2 ? f2.id : null,
        frente_2_nome: tipoAtuacao === 'FOLGUISTA' && f2 ? f2.frente : null,
        grua_id: gr ? gr.id : null,
        grua_codigo: gr ? getCodigoCurtoGrua(gr) : null,
        observacao: obs || null,
        updated_by: usuario,
        updated_at: agora
    };

    try {
        const { data, error } = await client
            .from('campo_alocacao_base')
            .upsert(payload, { onConflict: 'colaborador_id' })
            .select()
            .single();
        if (error) throw error;

        window.__campoEscalaState.alocacaoBaseMap[String(colabId)] = data || payload;

        const antTxt = baseAnt
            ? `${baseAnt.tipo_atuacao} | Frente: ${formatarFrentesTextoCampo(baseAnt) || '-'} | Grua: ${baseAnt.grua_codigo || '-'}`
            : 'Sem alocação base';
        const novTxt = `${payload.tipo_atuacao} | Frente: ${formatarFrentesTextoCampo(payload) || '-'} | Grua: ${payload.grua_codigo || '-'}`;

        await client.from('campo_alocacao_historico').insert([{
            filial_id: payload.filial_id,
            colaborador_id: String(colabId),
            colaborador_nome: colab?.nome || '',
            funcao: colab?.funcao || '',
            data_referencia: getDataHojeISORHEscala(),
            acao: 'ALOCACAO_BASE',
            detalhe_anterior: antTxt,
            detalhe_novo: novTxt,
            observacao: obs || 'Alocação base atualizada',
            alterado_por: usuario,
            alterado_em: agora
        }]);

        window.fecharModalAlocacaoBaseCampo();
        window.renderizarVisaoDiariaCampo();
        window.renderizarPainelFrentesGruasCampo();
        window.renderizarEscalaSemanalCampo();
        window.renderizarGradeMensalCampo();

        if (typeof Swal !== 'undefined') Swal.fire('Salvo!', 'Alocação de Frente e Grua salva com sucesso.', 'success');
    } catch (err) {
        console.error('[Escala Campo] Erro ao salvar alocação base:', err);
        if (typeof Swal !== 'undefined') Swal.fire('Erro', 'Falha ao salvar alocação: ' + err.message, 'error');
    }
};

// ==================== MODAL 3: CRIAR / CONFIGURAR NOVA ESCALA ====================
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

// ==================== MODAL 4: CARROS TROCA DE TURNO (WHATSAPP) ====================
window.abrirModalTrocaTurnoCampo = function(frenteIdPreSelecionada = '') {
    const inpData = document.getElementById('campoTTData');
    const selFrente = document.getElementById('campoTTFrente');
    if (inpData) inpData.value = window.__campoEscalaState.dataRef || getDataHojeISORHEscala();
    if (selFrente) selFrente.value = frenteIdPreSelecionada ? String(frenteIdPreSelecionada) : 'TODAS';

    window.atualizarPreviewTrocaTurnoCampo();

    const modal = document.getElementById('modalTrocaTurnoCampo');
    if (modal) {
        modal.classList.remove('hidden');
        modal.classList.add('flex');
    }
};

window.fecharModalTrocaTurnoCampo = function() {
    const modal = document.getElementById('modalTrocaTurnoCampo');
    if (modal) {
        modal.classList.add('hidden');
        modal.classList.remove('flex');
    }
};

window.atualizarPreviewTrocaTurnoCampo = function() {
    const dataRef = document.getElementById('campoTTData')?.value || window.__campoEscalaState.dataRef;
    const turnoFiltro = document.getElementById('campoTTTurno')?.value || 'DIA';
    const frenteFiltro = document.getElementById('campoTTFrente')?.value || 'TODAS';
    const carroTxt = (document.getElementById('campoTTCarro')?.value || '').trim();
    const horarioSaida = (document.getElementById('campoTTHorarioSaida')?.value || '').trim();
    const obsTxt = (document.getElementById('campoTTObs')?.value || '').trim();

    const frentes = window.__campoEscalaState.frentesProprias;
    const colabs = window.__campoEscalaState.colaboradores;

    const blocos = [];
    const idsContados = new Set();

    const turnoLabel = turnoFiltro === 'DIA' ? 'TURNO DIA (06h - 18h)' : (turnoFiltro === 'NOITE' ? 'TURNO NOITE (18h - 06h)' : 'TURNO DIA E NOITE');

    const montarBlocoFrente = (tituloFrente, listaColabs) => {
        if (listaColabs.length === 0) return null;

        // Ordena por cidade para facilitar a rota do motorista
        const ordenados = [...listaColabs].sort((a, b) => {
            const cA = getCidadeColaboradorCampo(a.colab) || 'ZZZ';
            const cB = getCidadeColaboradorCampo(b.colab) || 'ZZZ';
            if (cA !== cB) return cA.localeCompare(cB);
            return (a.colab.nome || '').localeCompare(b.colab.nome || '');
        });

        // Contagem de passageiros por cidade (resumo da rota)
        const contagemCidades = {};
        ordenados.forEach(x => {
            const cid = getCidadeColaboradorCampo(x.colab) || 'Sem cidade';
            contagemCidades[cid] = (contagemCidades[cid] || 0) + 1;
        });
        const resumoRota = Object.entries(contagemCidades)
            .map(([cid, qtd]) => `${cid} (${qtd})`)
            .join(' • ');

        const linhas = [];
        linhas.push(`🚜 *${tituloFrente.toUpperCase()}* (${ordenados.length} colab.)`);
        linhas.push(`📍 *Rota:* ${resumoRota}`);
        ordenados.forEach(x => {
            idsContados.add(String(x.colab.id));
            const tagFolg = x.aloc.tipo_atuacao === 'FOLGUISTA' ? ' [FOLG]' : '';
            const tagTurno = turnoFiltro === 'AMBOS' ? ` [${x.turnoTag}]` : '';
            const infoGrua = x.aloc.grua_codigo ? ` | 🦾 Grua: *${x.aloc.grua_codigo}*` : '';
            const infoCidade = getCidadeCompletaColaboradorCampo(x.colab);
            linhas.push(`• *${x.colab.nome}*${tagFolg}${tagTurno} (${x.colab.funcao || '-'})`);
            linhas.push(`  ↳ Pegar em: *${infoCidade}*${infoGrua}`);
        });

        return linhas.join('\n');
    };

    const colabsAtivosNoTurno = [];
    colabs.forEach(c => {
        const reg = calcularEscalaDiaAutomaticaRH(c.id, dataRef);
        if (!reg) return;
        const isDia = ['D', 'T', 'M', 'TA', 'TR', 'EX'].includes(reg.status);
        const isNoite = reg.status === 'N';

        if (turnoFiltro === 'DIA' && !isDia) return;
        if (turnoFiltro === 'NOITE' && !isNoite) return;
        if (turnoFiltro === 'AMBOS' && !isDia && !isNoite) return;

        const aloc = getAlocacaoEfetivaCampo(c.id, dataRef);
        colabsAtivosNoTurno.push({
            colab: c,
            reg,
            aloc,
            turnoTag: isNoite ? 'NOITE' : 'DIA'
        });
    });

    if (frenteFiltro === 'TODAS') {
        frentes.forEach(f => {
            const daFrente = colabsAtivosNoTurno.filter(x =>
                String(x.aloc.frente_id || '') === String(f.id) || String(x.aloc.frente_2_id || '') === String(f.id)
            );
            const bloco = montarBlocoFrente(`${f.ordem ? '[' + f.ordem + '] ' : ''}${f.frente}`, daFrente);
            if (bloco) blocos.push(bloco);
        });
        const semFrente = colabsAtivosNoTurno.filter(x => !x.aloc.frente_id && !x.aloc.frente_2_id);
        const blocoSem = montarBlocoFrente('SEM FRENTE VINCULADA', semFrente);
        if (blocoSem) blocos.push(blocoSem);
    } else if (frenteFiltro === 'SEM_FRENTE') {
        const semFrente = colabsAtivosNoTurno.filter(x => !x.aloc.frente_id && !x.aloc.frente_2_id);
        const blocoSem = montarBlocoFrente('SEM FRENTE VINCULADA', semFrente);
        if (blocoSem) blocos.push(blocoSem);
    } else {
        const fObj = frentes.find(f => String(f.id) === String(frenteFiltro));
        const daFrente = colabsAtivosNoTurno.filter(x =>
            String(x.aloc.frente_id || '') === String(frenteFiltro) || String(x.aloc.frente_2_id || '') === String(frenteFiltro)
        );
        const bloco = montarBlocoFrente(fObj ? `${fObj.ordem ? '[' + fObj.ordem + '] ' : ''}${fObj.frente}` : 'FRENTE', daFrente);
        if (bloco) blocos.push(bloco);
    }

    const cabecalho = [
        `🚐 *ESCALA TROCA DE TURNO — SETOR CAMPO*`,
        `📅 *Data:* ${formatarDataBRRHEscala(dataRef)} | ⏰ *${turnoLabel}*`
    ];
    if (carroTxt) cabecalho.push(`🚘 *Veículo / Carro:* ${carroTxt}`);
    if (horarioSaida) cabecalho.push(`🕒 *Saída / Ponto:* ${horarioSaida}`);

    const corpo = blocos.length > 0
        ? blocos.join('\n\n')
        : '_Nenhum colaborador escalado para os filtros selecionados._';

    const rodape = obsTxt ? `\n\n📌 *Obs.:* ${obsTxt}` : '';

    const mensagemFinal = `${cabecalho.join('\n')}\n\n${corpo}${rodape}`;

    const txtArea = document.getElementById('campoTTMensagem');
    const lblCont = document.getElementById('campoTTContador');
    if (txtArea) txtArea.value = mensagemFinal;
    if (lblCont) lblCont.textContent = `${idsContados.size} colaborador(es)`;
};

window.copiarMensagemTrocaTurnoCampo = function() {
    const texto = document.getElementById('campoTTMensagem')?.value || '';
    if (!texto) return;
    navigator.clipboard.writeText(texto).then(() => {
        if (typeof window.mostrarToast === 'function') {
            window.mostrarToast('Escala dos carros copiada!', 'success');
        } else if (typeof Swal !== 'undefined') {
            Swal.fire('Copiado!', 'Mensagem copiada para a área de transferência.', 'success');
        }
    });
};

window.compartilharWhatsAppTrocaTurnoCampo = function() {
    const texto = document.getElementById('campoTTMensagem')?.value || '';
    if (!texto) return;
    const url = `https://wa.me/?text=${encodeURIComponent(texto)}`;
    window.open(url, '_blank');
};

// ==================== HISTÓRICO UNIFICADO & WHATSAPP ====================
window.carregarHistoricoCampo = async function() {
    const client = getSupabaseClientRHEscala();
    const tbody = document.getElementById('campoEscalaHistTbody');
    if (!client || !tbody) return;

    const idsCampo = window.__campoEscalaState.colaboradores.map(c => String(c.id));
    if (idsCampo.length === 0) {
        tbody.innerHTML = '<tr><td colspan="7" class="p-6 text-center text-slate-400">Sem registros.</td></tr>';
        return;
    }

    const [resEscalaHist, resAlocHist] = await Promise.all([
        client.from('rh_escalas_historico').select('*').in('colaborador_id', idsCampo).order('alterado_em', { ascending: false }).limit(60),
        client.from('campo_alocacao_historico').select('*').in('colaborador_id', idsCampo).order('alterado_em', { ascending: false }).limit(60)
    ]);

    const combinados = [
        ...(resEscalaHist.data || []).map(h => ({
            alterado_em: h.alterado_em,
            alterado_por: h.alterado_por,
            colaborador_nome: h.colaborador_nome,
            data_ref: h.data_escala,
            acao: h.acao,
            badgeCls: 'text-blue-300',
            dePara: `${h.status_anterior || '-'} &rarr; <strong class="text-white">${h.status_novo || '-'}</strong>`,
            observacao: h.observacao
        })),
        ...(resAlocHist.data || []).map(h => ({
            alterado_em: h.alterado_em,
            alterado_por: h.alterado_por,
            colaborador_nome: h.colaborador_nome,
            data_ref: h.data_referencia,
            acao: h.acao,
            badgeCls: 'text-amber-300',
            dePara: `${h.detalhe_anterior || '-'} &rarr; <strong class="text-white">${h.detalhe_novo || '-'}</strong>`,
            observacao: h.observacao
        }))
    ].sort((a, b) => new Date(b.alterado_em) - new Date(a.alterado_em)).slice(0, 100);

    if (combinados.length === 0) {
        tbody.innerHTML = '<tr><td colspan="7" class="p-6 text-center text-slate-400">Nenhuma alteração registrada ainda.</td></tr>';
        return;
    }

    tbody.innerHTML = combinados.map(h => `
        <tr class="hover:bg-slate-800/40">
            <td class="px-4 py-2.5 text-slate-300 whitespace-nowrap">${new Date(h.alterado_em).toLocaleString('pt-BR')}</td>
            <td class="px-4 py-2.5 text-white font-semibold">${h.alterado_por || '-'}</td>
            <td class="px-4 py-2.5 text-slate-200">${h.colaborador_nome || '-'}</td>
            <td class="px-4 py-2.5 text-emerald-300 font-bold">${formatarDataBRRHEscala(h.data_ref)}</td>
            <td class="px-4 py-2.5"><span class="px-2 py-0.5 rounded bg-slate-800 text-[10px] font-bold ${h.badgeCls}">${h.acao}</span></td>
            <td class="px-4 py-2.5 text-slate-300">${h.dePara}</td>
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
        const aloc = getAlocacaoEfetivaCampo(c.id, dataRef);
        const frentesTxt = formatarFrentesTextoCampo(aloc);
        const cidadeTxt = getCidadeColaboradorCampo(c);
        const extrasInfo = [
            frentesTxt ? `Frente: ${frentesTxt}` : '',
            aloc.grua_codigo ? `Grua: ${aloc.grua_codigo}` : '',
            cidadeTxt ? `Cidade: ${cidadeTxt}` : '',
            reg.turno ? `[${reg.turno}]` : ''
        ].filter(Boolean).join(' • ');

        const linha = `• ${c.nome} (${c.funcao || '-'})${extrasInfo ? ' — ' + extrasInfo : ''}`;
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