// ==================== modules/campo/escala_campo/escala_campo.js ====================

window.__campoEscalaState = {
    colaboradores: [],
    frentesProprias: [],
    gruasEquipamentos: [],
    veiculosLeves: [],
    alocacaoBaseMap: {},
    alocacaoDiariaMap: {},
    dataRef: '',
    semanaInicio: '',         // Agora começa SEMPRE em HOJE por padrão
    janelaInicio: '',
    janelaFim: '',
    kpiFiltroAtivo: 'TODOS',
    ano: new Date().getFullYear(),
    mes: new Date().getMonth() + 1,
    diasNoMes: 30
};

function normalizarTextoCampo(str) {
    return String(str || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}

function escapeHtmlCampo(str) {
    return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function copiarTextoSeguroCampo(texto, msgSucesso = 'Copiado!') {
    if (navigator.clipboard && window.isSecureContext) {
        navigator.clipboard.writeText(texto).then(() => {
            if (typeof window.mostrarToast === 'function') window.mostrarToast(msgSucesso, 'success');
            else if (typeof Swal !== 'undefined') Swal.fire('Copiado!', msgSucesso, 'success');
        }).catch(() => fallbackCopyCampo(texto, msgSucesso));
    } else {
        fallbackCopyCampo(texto, msgSucesso);
    }
}

function fallbackCopyCampo(texto, msgSucesso) {
    const ta = document.createElement('textarea');
    ta.value = texto;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try {
        document.execCommand('copy');
        if (typeof window.mostrarToast === 'function') window.mostrarToast(msgSucesso, 'success');
        else if (typeof Swal !== 'undefined') Swal.fire('Copiado!', msgSucesso, 'success');
    } catch (e) {
        console.error('Erro ao copiar:', e);
    }
    document.body.removeChild(ta);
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

// Identifica se o cargo oficial do colaborador é Líder
function isCargoLiderCampo(colab) {
    if (!colab) return false;
    return normalizarTextoCampo(colab.funcao || '').includes('lider');
}

// Identifica se na data (ou base) o colaborador atua como Líder (por cargo ou interino)
function isAtuandoComoLiderCampo(colab, aloc) {
    return isCargoLiderCampo(colab) || Boolean(aloc?.atuando_como_lider);
}

function getCidadeColaboradorCampo(colab) {
    if (!colab) return '';
    return (colab.cidade || '').trim();
}

function getCidadeCompletaColaboradorCampo(colab) {
    if (!colab) return 'Cidade não informada';
    const cidade = (colab.cidade || '').trim();
    const bairro = (colab.bairro || '').trim();
    if (cidade && bairro) return `${cidade} (${bairro})`;
    if (cidade) return cidade;
    return 'Cidade não informada';
}

// Resolve a alocação efetiva do colaborador em uma data (prioriza diária, depois base)
function getAlocacaoEfetivaCampo(colabId, dataStr) {
    const colab = window.__campoEscalaState.colaboradores.find(c => String(c.id) === String(colabId));
    const cargoLider = isCargoLiderCampo(colab);
    const keyDia = `${String(colabId)}_${dataStr}`;
    const diaria = window.__campoEscalaState.alocacaoDiariaMap[keyDia];
    const base = window.__campoEscalaState.alocacaoBaseMap[String(colabId)];

    const tipoAtuacao = base?.tipo_atuacao || 'FIXO';
    if (diaria) {
        const atuandoLider = cargoLider || Boolean(diaria.atuando_como_lider);
        return {
            tipo_atuacao: tipoAtuacao,
            atuando_como_lider: atuandoLider,
            frente_id: diaria.frente_id ?? base?.frente_id ?? null,
            frente_nome: diaria.frente_nome || base?.frente_nome || '',
            frente_2_id: diaria.frente_2_id ?? null,
            frente_2_nome: diaria.frente_2_nome || '',
            grua_id: atuandoLider ? null : (diaria.grua_id ?? base?.grua_id ?? null),
            grua_codigo: atuandoLider ? '' : (diaria.grua_codigo || base?.grua_codigo || ''),
            origem_alocacao: 'DIARIA',
            observacao: diaria.observacao || ''
        };
    }

    if (base) {
        const atuandoLider = cargoLider || Boolean(base.atuando_como_lider);
        return {
            tipo_atuacao: tipoAtuacao,
            atuando_como_lider: atuandoLider,
            frente_id: base.frente_id ?? null,
            frente_nome: base.frente_nome || '',
            frente_2_id: base.frente_2_id ?? null,
            frente_2_nome: base.frente_2_nome || '',
            grua_id: atuandoLider ? null : (base.grua_id ?? null),
            grua_codigo: atuandoLider ? '' : (base.grua_codigo || ''),
            origem_alocacao: 'BASE',
            observacao: base.observacao || ''
        };
    }

    return {
        tipo_atuacao: 'FIXO',
        atuando_como_lider: cargoLider,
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
    // Escala semanal sempre inicia em HOJE
    window.__campoEscalaState.semanaInicio = hojeISO;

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

// Navegação rápida de data (< Ontem | Hoje | Amanhã >)
window.navegarDataRefCampo = async function(deltaDias) {
    const atual = window.__campoEscalaState.dataRef || getDataHojeISORHEscala();
    const nova = adicionarDiasISORH(atual, deltaDias);
    const inpData = document.getElementById('campoEscalaDataRef');
    const inpFrentes = document.getElementById('campoFrentesDataRef');
    if (inpData) inpData.value = nova;
    if (inpFrentes) inpFrentes.value = nova;
    await window.aoMudarDataRefCampo();
};

window.irParaHojeCampo = async function() {
    const hoje = getDataHojeISORHEscala();
    const inpData = document.getElementById('campoEscalaDataRef');
    const inpFrentes = document.getElementById('campoFrentesDataRef');
    if (inpData) inpData.value = hoje;
    if (inpFrentes) inpFrentes.value = hoje;
    await window.aoMudarDataRefCampo();
};

window.aoMudarDataRefCampo = async function() {
    const dataRef = document.getElementById('campoEscalaDataRef')?.value;
    if (!dataRef) return;
    window.__campoEscalaState.dataRef = dataRef;

    const inpFrentes = document.getElementById('campoFrentesDataRef');
    if (inpFrentes) inpFrentes.value = dataRef;

    if (dataRef < window.__campoEscalaState.janelaInicio || dataRef > window.__campoEscalaState.janelaFim) {
        const inpMes = document.getElementById('campoEscalaMesAno');
        if (inpMes) inpMes.value = dataRef.slice(0, 7);
        await window.carregarEscalaCampo();
    } else {
        atualizarKPIsCampo();
        window.renderizarVisaoDiariaCampo();
        window.renderizarPainelFrentesGruasCampo();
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
    const novoInicio = adicionarDiasISORH(window.__campoEscalaState.semanaInicio || getDataHojeISORHEscala(), deltaDias);
    const novoFim = adicionarDiasISORH(novoInicio, 6);
    window.__campoEscalaState.semanaInicio = novoInicio;

    if (novoInicio < window.__campoEscalaState.janelaInicio || novoFim > window.__campoEscalaState.janelaFim) {
        const inpMes = document.getElementById('campoEscalaMesAno');
        if (inpMes) inpMes.value = novoInicio.slice(0, 7);
        await window.carregarEscalaCampo();
    } else {
        window.renderizarEscalaSemanalCampo();
    }
};

window.irParaSemanaAtualCampo = async function() {
    const hojeISO = getDataHojeISORHEscala();
    window.__campoEscalaState.semanaInicio = hojeISO;
    const fim = adicionarDiasISORH(hojeISO, 6);
    if (hojeISO < window.__campoEscalaState.janelaInicio || fim > window.__campoEscalaState.janelaFim) {
        const inpMes = document.getElementById('campoEscalaMesAno');
        if (inpMes) inpMes.value = hojeISO.slice(0, 7);
        await window.carregarEscalaCampo();
    } else {
        window.renderizarEscalaSemanalCampo();
    }
};

window.filtrarPorKpiCampo = function(tipo) {
    window.__campoEscalaState.kpiFiltroAtivo = (window.__campoEscalaState.kpiFiltroAtivo === tipo && tipo !== 'TODOS') ? 'TODOS' : tipo;
    ['TODOS', 'DIA', 'NOITE', 'FOLGA', 'AUSENTES', 'SEM_ESCALA'].forEach(k => {
        const el = document.getElementById(`kpiCardCampo${k}`);
        if (!el) return;
        el.classList.toggle('ring-2', k === window.__campoEscalaState.kpiFiltroAtivo && k !== 'TODOS');
        el.classList.toggle('ring-emerald-400', k === window.__campoEscalaState.kpiFiltroAtivo && k !== 'TODOS');
    });
    window.mudarAbaEscalaCampo('hoje');
    window.renderizarVisaoDiariaCampo();
};

// ==================== CARREGAMENTO PRINCIPAL ====================
window.carregarEscalaCampo = async function() {
    const client = getSupabaseClientRHEscala();
    if (!client) return;

    const icoSync = document.getElementById('icoSyncEscalaCampo');
    if (icoSync) icoSync.classList.add('fa-spin');

    const mesVal = document.getElementById('campoEscalaMesAno')?.value || getDataHojeISORHEscala().slice(0, 7);
    const [ano, mes] = mesVal.split('-').map(Number);
    const diasNoMes = new Date(ano, mes, 0).getDate();
    const inicioMes = `${ano}-${String(mes).padStart(2, '0')}-01`;
    const fimMes = `${ano}-${String(mes).padStart(2, '0')}-${String(diasNoMes).padStart(2, '0')}`;
    // Janela ampliada (-7 a +10 dias) para cobrir semanas rolantes e alertas de férias próximas
    const inicioJanela = adicionarDiasISORH(inicioMes, -7);
    const fimJanela = adicionarDiasISORH(fimMes, 10);
    const filialId = getFilialAtualRHEscala();

    window.__campoEscalaState.ano = ano;
    window.__campoEscalaState.mes = mes;
    window.__campoEscalaState.diasNoMes = diasNoMes;
    window.__campoEscalaState.janelaInicio = inicioJanela;
    window.__campoEscalaState.janelaFim = fimJanela;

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

        let qFrentes = client.from('config_gruas').select('*').eq('tipo_frente', 'Propria').order('ordem', { ascending: true }).order('frente', { ascending: true });
        let qGruas = client.from('frotas_documentos').select('id, placa, apelido, marca_modelo, tipo_veiculo, ativo, filial_id').ilike('tipo_veiculo', 'grua').order('apelido', { ascending: true });
        let qLeves = client.from('frotas_documentos').select('id, placa, apelido, marca_modelo, tipo_veiculo, ativo, filial_id').not('tipo_veiculo', 'ilike', 'grua').order('apelido', { ascending: true });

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
            qLeves = qLeves.eq('filial_id', filialId);
            qAlocBase = qAlocBase.eq('filial_id', filialId);
            qAlocDiaria = qAlocDiaria.eq('filial_id', filialId);
        }

        let colabsPromise;
        if (typeof db !== 'undefined' && typeof db.getColaboradores === 'function') {
            colabsPromise = db.getColaboradores().then(data => ({ data, error: null }));
        } else {
            let qColabs = client.from('colaboradores').select('*').order('nome', { ascending: true });
            if (filialId !== null) qColabs = qColabs.eq('filial_id', filialId);
            colabsPromise = qColabs;
        }

        const results = await Promise.all([
            qSetores, colabsPromise, qConfig, qEscalas, qFerias, qAbs, qBH,
            qFrentes, qGruas, qLeves, qAlocBase, qAlocDiaria
        ]);

        const erros = results.map(r => r?.error).filter(Boolean);
        if (erros.length > 0) {
            console.warn('[Escala Campo] Avisos em consultas:', erros);
        }

        const [
            resSetores, resColabs, resConfig, resEscalas, resFerias, resAbs, resBH,
            resFrentes, resGruas, resLeves, resAlocBase, resAlocDiaria
        ] = results;

        const setoresMap = {};
        (resSetores.data || []).forEach(s => { setoresMap[String(s.id)] = s.nome; });
        window.__rhEscalaState.setoresMap = setoresMap;

        const todosColabs = (resColabs.data || []).filter(c =>
            typeof isColaboradorAtivoParaEscalaRH === 'function'
                ? isColaboradorAtivoParaEscalaRH(c)
                : String(c.status || 'Ativo').toLowerCase() !== 'desligado' && String(c.status || 'Ativo').toLowerCase() !== 'inativo'
        );
        window.__rhEscalaState.colaboradores = todosColabs;

        window.__campoEscalaState.colaboradores = todosColabs.filter(isColaboradorSetorCampo);
        window.__campoEscalaState.frentesProprias = (resFrentes.data || []).filter(f => f.ativo !== false);
        window.__campoEscalaState.gruasEquipamentos = (resGruas.data || []).filter(g => g.ativo !== false);
        window.__campoEscalaState.veiculosLeves = (resLeves.data || []).filter(v =>
            v.ativo !== false && /leve|van|utilit|pickup|caminhonete|carro|micro/i.test(String(v.tipo_veiculo || ''))
        );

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
        if (typeof window.mostrarToast === 'function') window.mostrarToast('Erro ao carregar Escala do Campo.', 'error');
    } finally {
        if (icoSync) icoSync.classList.remove('fa-spin');
    }
};

function popularFiltrosCampo() {
    const colabs = window.__campoEscalaState.colaboradores;
    const frentes = window.__campoEscalaState.frentesProprias;
    const gruas = window.__campoEscalaState.gruasEquipamentos;
    const leves = window.__campoEscalaState.veiculosLeves;

    const funcoes = [...new Set(colabs.map(c => c.funcao).filter(Boolean))].sort();
    const optsFunc = '<option value="">Todas as Funções</option>' + funcoes.map(f => `<option value="${escapeHtmlCampo(f)}">${escapeHtmlCampo(f)}</option>`).join('');
    ['campoEscalaFiltroFuncaoHoje', 'campoFiltroFuncaoSemanal', 'campoEscalaFiltroFuncaoGrade'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.innerHTML = optsFunc;
    });

    const optsFrentesFiltro = '<option value="">Todas as Frentes</option><option value="SEM_FRENTE">Sem Frente</option>' +
        frentes.map(f => `<option value="${f.id}">${f.ordem ? '[' + f.ordem + '] ' : ''}${escapeHtmlCampo(f.frente)}</option>`).join('');
    ['campoEscalaFiltroFrenteHoje', 'campoFiltroFrenteSemanal', 'campoEscalaFiltroFrenteGrade'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.innerHTML = optsFrentesFiltro;
    });

    const selTTFrente = document.getElementById('campoTTFrente');
    if (selTTFrente) {
        selTTFrente.innerHTML = '<option value="TODAS">Todas as Frentes (Resumo Geral)</option>' +
            frentes.map(f => `<option value="${f.id}">${f.ordem ? '[' + f.ordem + '] ' : ''}${escapeHtmlCampo(f.frente)}</option>`).join('') +
            '<option value="SEM_FRENTE">Colaboradores Sem Frente</option>';
    }

    const dlLeves = document.getElementById('listaVeiculosLevesCampo');
    if (dlLeves) {
        dlLeves.innerHTML = leves.map(v => {
            const lbl = v.apelido ? `${v.apelido} (${v.placa})` : `${v.marca_modelo || 'Veículo'} (${v.placa})`;
            return `<option value="${escapeHtmlCampo(lbl)}"></option>`;
        }).join('');
    }

    const optsFrenteSelect = '<option value="">-- Nenhuma / Não definida --</option>' +
        frentes.map(f => `<option value="${f.id}">${f.ordem ? '[' + f.ordem + '] ' : ''}${escapeHtmlCampo(f.frente)}</option>`).join('');
    ['campoModalFrenteDia', 'campoModalFrente2Dia', 'campoBaseFrente1', 'campoBaseFrente2'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.innerHTML = optsFrenteSelect;
    });

    const optsGruaSelect = '<option value="">-- Nenhuma Grua --</option>' +
        gruas.map(g => `<option value="${g.id}">${escapeHtmlCampo(getLabelGruaEquipamento(g))}</option>`).join('');
    ['campoModalGruaDia', 'campoBaseGrua'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.innerHTML = optsGruaSelect;
    });

    const optsColabsInd = colabs.map(c => {
        const temCfg = Boolean(window.__rhEscalaState.configMap[String(c.id)]);
        const cid = getCidadeColaboradorCampo(c);
        return `<option value="${c.id}">${escapeHtmlCampo(c.nome)}${cid ? ' — ' + escapeHtmlCampo(cid) : ''} ${temCfg ? '' : '(Sem Escala)'}</option>`;
    }).join('');

    const selAlvo = document.getElementById('campoNovaEscalaAlvo');
    if (selAlvo) {
        selAlvo.innerHTML = `
            <option value="SEM_ESCALA">Todos do Campo SEM ESCALA</option>
            <option value="TODOS_CAMPO">Todos os colaboradores do Campo (${colabs.length})</option>
            <optgroup label="Colaborador Individual">${optsColabsInd}</optgroup>
        `;
    }

    const optsBase = '<option value="">Selecione o colaborador...</option>' +
        colabs.map(c => {
            const cid = getCidadeColaboradorCampo(c);
            return `<option value="${c.id}">${escapeHtmlCampo(c.nome)} (${escapeHtmlCampo(c.funcao || '-')}${cid ? ' • ' + escapeHtmlCampo(cid) : ''})</option>`;
        }).join('');

    ['campoBaseColabId', 'campoPermutaColabA', 'campoPermutaColabB'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.innerHTML = optsBase;
    });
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
    const kpiFiltro = window.__campoEscalaState.kpiFiltroAtivo || 'TODOS';

    const grupos = {
        dia: { titulo: 'Turno Dia / Adm', icon: 'fa-sun text-blue-400', itens: [], kpiKey: 'DIA' },
        noite: { titulo: 'Turno Noite', icon: 'fa-moon text-purple-400', itens: [], kpiKey: 'NOITE' },
        outros: { titulo: 'Folga / Férias / Afast.', icon: 'fa-couch text-amber-400', itens: [], kpiKey: 'OUTROS' },
        semEscala: { titulo: 'Sem Escala Definida', icon: 'fa-exclamation-triangle text-rose-400', itens: [], kpiKey: 'SEM_ESCALA' }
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
        const isLider = isAtuandoComoLiderCampo(c, aloc);
        const item = { colab: c, reg, st, aloc, frentesTxt, cidadeTxt, isLider };

        if (!reg) {
            if (kpiFiltro === 'TODOS' || kpiFiltro === 'SEM_ESCALA') grupos.semEscala.itens.push(item);
        } else if (['D', 'T', 'M', 'TA', 'TR', 'EX'].includes(st)) {
            if (kpiFiltro === 'TODOS' || kpiFiltro === 'DIA') grupos.dia.itens.push(item);
        } else if (st === 'N') {
            if (kpiFiltro === 'TODOS' || kpiFiltro === 'NOITE') grupos.noite.itens.push(item);
        } else if (['F', 'DSR', 'FER'].includes(st)) {
            if (kpiFiltro === 'TODOS' || kpiFiltro === 'FOLGA') grupos.outros.itens.push(item);
        } else {
            if (kpiFiltro === 'TODOS' || kpiFiltro === 'AUSENTES') grupos.outros.itens.push(item);
        }
    });

    // Ordena Líderes no topo de cada grupo
    Object.values(grupos).forEach(g => {
        g.itens.sort((a, b) => (b.isLider ? 1 : 0) - (a.isLider ? 1 : 0) || (a.colab.nome || '').localeCompare(b.colab.nome || ''));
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
                    const badgeLider = x.isLider
                        ? `<span class="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40 text-[9px] font-extrabold"><i class="fas fa-crown mr-0.5"></i>LÍDER${!isCargoLiderCampo(x.colab) ? ' (INT)' : ''}</span>`
                        : '';
                    const badgePerfil = x.aloc.tipo_atuacao === 'FOLGUISTA'
                        ? '<span class="px-1.5 py-0.5 rounded bg-cyan-500/20 text-cyan-300 text-[9px] font-bold">FOLG</span>'
                        : '';
                    const badgeCidade = x.cidadeTxt
                        ? `<span class="px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-300 border border-sky-500/30 text-[10px] font-semibold"><i class="fas fa-map-marker-alt mr-1"></i>${escapeHtmlCampo(x.cidadeTxt)}</span>`
                        : '';
                    const badgeFrente = x.frentesTxt
                        ? `<span class="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 text-[10px] font-semibold">${escapeHtmlCampo(x.frentesTxt)}</span>`
                        : '';
                    const badgeGrua = (!x.isLider && x.aloc.grua_codigo)
                        ? `<span class="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30 text-[10px] font-bold"><i class="fas fa-truck-loading mr-1"></i>${escapeHtmlCampo(x.aloc.grua_codigo)}</span>`
                        : '';

                    if (chave === 'semEscala') {
                        return `
                            <div class="px-3 py-2 rounded-lg bg-slate-950/70 border border-rose-500/20 space-y-1.5">
                                <div class="flex items-center justify-between gap-2">
                                    <div class="min-w-0">
                                        <div class="text-xs font-bold text-white truncate flex items-center gap-1">${escapeHtmlCampo(x.colab.nome)} ${badgeLider} ${badgePerfil}</div>
                                        <div class="text-[11px] text-slate-400 truncate">${escapeHtmlCampo(x.colab.funcao || '-')}</div>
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
                    const letraBadge = cfgColab?.letra ? `<span class="px-1.5 py-0.5 rounded bg-blue-600/20 text-blue-300 text-[10px] font-bold">${escapeHtmlCampo(cfgColab.letra)}</span>` : '';
                    return `
                        <button onclick="clicarCelulaCampo('${x.colab.id}', '${dataRef}')" class="w-full text-left px-3 py-2 rounded-lg bg-slate-950/60 hover:bg-slate-800/80 border ${x.isLider ? 'border-amber-500/30' : 'border-slate-800/80'} space-y-1.5 transition">
                            <div class="flex items-center justify-between gap-2">
                                <div class="min-w-0">
                                    <div class="text-xs font-bold text-white truncate flex items-center gap-1.5">${escapeHtmlCampo(x.colab.nome)} ${letraBadge} ${badgeLider} ${badgePerfil}</div>
                                    <div class="text-[11px] text-slate-400 truncate">${escapeHtmlCampo(x.colab.funcao || '-')} ${x.reg?.turno ? '• ' + escapeHtmlCampo(x.reg.turno) : ''}</div>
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
    const boxAlertas = document.getElementById('campoAlertasOperacionais');
    if (!gridFrentes || !gridGruas) return;

    const frentes = window.__campoEscalaState.frentesProprias;
    const gruas = window.__campoEscalaState.gruasEquipamentos;
    const colabs = window.__campoEscalaState.colaboradores;

    const mapaFrentes = {};
    frentes.forEach(f => {
        mapaFrentes[String(f.id)] = { frente: f, dia: [], noite: [], folgaAusente: [] };
    });
    const semFrente = [];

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
        const isLider = isAtuandoComoLiderCampo(c, aloc);
        const item = { colab: c, reg, st, aloc, cidade: getCidadeColaboradorCampo(c), isLider };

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

        // Líderes não ocupam máquina
        if (!isLider && aloc.grua_id && mapaGruas[String(aloc.grua_id)]) {
            if (isDia) mapaGruas[String(aloc.grua_id)].dia.push(item);
            else if (isNoite) mapaGruas[String(aloc.grua_id)].noite.push(item);
        }
    });

    // Ordenar Líderes no topo dentro de cada Frente
    Object.values(mapaFrentes).forEach(mf => {
        const sortFn = (a, b) => (b.isLider ? 1 : 0) - (a.isLider ? 1 : 0) || (a.colab.nome || '').localeCompare(b.colab.nome || '');
        mf.dia.sort(sortFn);
        mf.noite.sort(sortFn);
    });

    // Alertas Operacionais (Cobertura, Conflitos, Sem Frente, Férias próximas)
    const gruasSemOp = [];
    const gruasConflito = [];
    Object.values(mapaGruas).forEach(mg => {
        const cod = getCodigoCurtoGrua(mg.grua);
        if (mg.dia.length === 0) gruasSemOp.push(`${cod} (Dia)`);
        if (mg.noite.length === 0) gruasSemOp.push(`${cod} (Noite)`);
        if (mg.dia.length > 1) gruasConflito.push(`${cod} Dia (${mg.dia.length} ops)`);
        if (mg.noite.length > 1) gruasConflito.push(`${cod} Noite (${mg.noite.length} ops)`);
    });

    const ausenciasProximas = [];
    for (let i = 1; i <= 7; i++) {
        const dFut = adicionarDiasISORH(dataRef, i);
        colabs.forEach(c => {
            const key = `${String(c.id)}_${dFut}`;
            if (window.__rhEscalaState.feriasMap[key] && !ausenciasProximas.find(a => a.id === c.id)) {
                ausenciasProximas.push({ id: c.id, nome: c.nome, data: dFut, tipo: 'Férias' });
            }
        });
    }

    if (boxAlertas) {
        const cardsAlerta = [];
        if (gruasConflito.length > 0) {
            cardsAlerta.push(`<div class="bg-rose-500/10 border border-rose-500/40 rounded-xl p-3 text-xs"><div class="font-extrabold text-rose-300 mb-1"><i class="fas fa-exclamation-circle mr-1"></i>Conflito de Gruas (${gruasConflito.length})</div><div class="text-slate-300 truncate" title="${escapeHtmlCampo(gruasConflito.join(', '))}">${escapeHtmlCampo(gruasConflito.slice(0, 3).join(' • '))}</div></div>`);
        }
        if (gruasSemOp.length > 0) {
            cardsAlerta.push(`<div class="bg-amber-500/10 border border-amber-500/40 rounded-xl p-3 text-xs"><div class="font-extrabold text-amber-300 mb-1"><i class="fas fa-truck-loading mr-1"></i>Gruas sem Operador (${gruasSemOp.length})</div><div class="text-slate-300 truncate" title="${escapeHtmlCampo(gruasSemOp.join(', '))}">${escapeHtmlCampo(gruasSemOp.slice(0, 3).join(' • '))}${gruasSemOp.length > 3 ? '...' : ''}</div></div>`);
        }
        if (semFrente.length > 0) {
            cardsAlerta.push(`<div class="bg-orange-500/10 border border-orange-500/40 rounded-xl p-3 text-xs"><div class="font-extrabold text-orange-300 mb-1"><i class="fas fa-user-times mr-1"></i>Trabalhando sem Frente (${semFrente.length})</div><div class="text-slate-300 truncate">${escapeHtmlCampo(semFrente.slice(0, 3).map(x => x.colab.nome).join(', '))}</div></div>`);
        }
        if (ausenciasProximas.length > 0) {
            cardsAlerta.push(`<div class="bg-sky-500/10 border border-sky-500/40 rounded-xl p-3 text-xs"><div class="font-extrabold text-sky-300 mb-1"><i class="fas fa-umbrella-beach mr-1"></i>Férias nos próx. 7 dias (${ausenciasProximas.length})</div><div class="text-slate-300 truncate">${escapeHtmlCampo(ausenciasProximas.slice(0, 2).map(a => `${a.nome} (${a.data.slice(8,10)}/${a.data.slice(5,7)})`).join(' • '))}</div></div>`);
        }

        if (cardsAlerta.length > 0) {
            boxAlertas.innerHTML = cardsAlerta.join('');
            boxAlertas.classList.remove('hidden');
        } else {
            boxAlertas.classList.add('hidden');
        }
    }

    // Renderizar Cards de Frentes Próprias
    if (frentes.length === 0) {
        gridFrentes.innerHTML = '<div class="col-span-full p-6 bg-slate-900/80 border border-slate-800 rounded-xl text-center text-xs text-slate-400">Nenhuma Frente Própria cadastrada em Configurações de Metas (config_gruas).</div>';
    } else {
        const renderItemFrente = (x) => `
            <button onclick="clicarCelulaCampo('${x.colab.id}', '${dataRef}')" class="w-full text-left px-2.5 py-1.5 rounded ${x.isLider ? 'bg-amber-500/10 border-amber-500/40' : 'bg-slate-950/70 border-slate-800/80'} hover:bg-slate-800 border flex items-center justify-between gap-2 text-[11px]">
                <div class="min-w-0">
                    <div class="font-bold text-white truncate flex items-center gap-1">
                        ${x.isLider ? '<i class="fas fa-crown text-amber-400 text-[10px]"></i>' : ''}
                        ${escapeHtmlCampo(x.colab.nome)}
                        ${x.isLider ? `<span class="px-1 rounded bg-amber-500/20 text-amber-300 text-[9px] font-extrabold">LÍDER${!isCargoLiderCampo(x.colab) ? ' INT' : ''}</span>` : ''}
                        ${x.aloc.tipo_atuacao === 'FOLGUISTA' ? '<span class="px-1 rounded bg-cyan-500/20 text-cyan-300 text-[9px]">FOLG</span>' : ''}
                    </div>
                    <div class="text-[10px] text-slate-400 truncate flex items-center gap-1.5">
                        <span>${escapeHtmlCampo(x.colab.funcao || '-')}</span>
                        ${x.cidade ? `<span class="text-sky-300"><i class="fas fa-map-marker-alt text-[9px] mr-0.5"></i>${escapeHtmlCampo(x.cidade)}</span>` : ''}
                    </div>
                </div>
                ${(!x.isLider && x.aloc.grua_codigo) ? `<span class="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30 text-[10px] font-bold shrink-0">${escapeHtmlCampo(x.aloc.grua_codigo)}</span>` : ''}
            </button>
        `;

        gridFrentes.innerHTML = Object.values(mapaFrentes).map(mf => `
            <div class="bg-slate-900/90 border border-emerald-500/30 rounded-xl overflow-hidden flex flex-col">
                <div class="px-4 py-3 bg-slate-950/80 border-b border-slate-800 flex items-center justify-between gap-2">
                    <div class="font-extrabold text-emerald-400 text-sm flex items-center gap-2 truncate">
                        <i class="fas fa-star text-xs"></i>
                        ${mf.frente.ordem ? `[${mf.frente.ordem}] ` : ''}${escapeHtmlCampo(mf.frente.frente)}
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

    // Renderizar Mapa de Máquinas (Gruas) com destaque para conflito
    if (gruas.length === 0) {
        gridGruas.innerHTML = '<div class="col-span-full p-5 bg-slate-900/80 border border-slate-800 rounded-xl text-center text-xs text-slate-400">Nenhum equipamento da categoria GRUA encontrado em Gestão de Frotas.</div>';
    } else {
        gridGruas.innerHTML = Object.values(mapaGruas).map(mg => {
            const temConflitoDia = mg.dia.length > 1;
            const temConflitoNoite = mg.noite.length > 1;
            return `
            <div class="bg-slate-900/90 border ${(temConflitoDia || temConflitoNoite) ? 'border-rose-500/60' : 'border-amber-500/30'} rounded-xl p-3.5 space-y-2.5">
                <div class="flex items-center justify-between border-b border-slate-800 pb-2">
                    <div class="min-w-0">
                        <div class="text-sm font-extrabold text-amber-300 truncate"><i class="fas fa-truck-loading mr-1.5"></i>${escapeHtmlCampo(getCodigoCurtoGrua(mg.grua))}</div>
                        <div class="text-[10px] text-slate-400 truncate">${escapeHtmlCampo(mg.grua.marca_modelo || 'Categoria Grua')}</div>
                    </div>
                    ${(temConflitoDia || temConflitoNoite) ? '<span class="px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300 text-[9px] font-extrabold">CONFLITO</span>' : ''}
                </div>
                <div class="space-y-1.5 text-xs">
                    <div class="${temConflitoDia ? 'bg-rose-500/15 border-rose-500/40' : 'bg-blue-500/10 border-blue-500/20'} border rounded-lg p-2">
                        <span class="text-[10px] font-bold uppercase text-blue-300 block mb-0.5"><i class="fas fa-sun mr-1"></i>Operador Dia</span>
                        ${mg.dia.length ? mg.dia.map(x => `<div class="font-bold text-white truncate">${escapeHtmlCampo(x.colab.nome)} ${x.aloc.tipo_atuacao === 'FOLGUISTA' ? '(Folg)' : ''} ${x.cidade ? `<span class="text-[10px] font-normal text-sky-300">• ${escapeHtmlCampo(x.cidade)}</span>` : ''}</div>`).join('') : '<span class="text-[11px] text-rose-400/80 italic">Sem operador</span>'}
                    </div>
                    <div class="${temConflitoNoite ? 'bg-rose-500/15 border-rose-500/40' : 'bg-purple-500/10 border-purple-500/20'} border rounded-lg p-2">
                        <span class="text-[10px] font-bold uppercase text-purple-300 block mb-0.5"><i class="fas fa-moon mr-1"></i>Operador Noite</span>
                        ${mg.noite.length ? mg.noite.map(x => `<div class="font-bold text-white truncate">${escapeHtmlCampo(x.colab.nome)} ${x.aloc.tipo_atuacao === 'FOLGUISTA' ? '(Folg)' : ''} ${x.cidade ? `<span class="text-[10px] font-normal text-sky-300">• ${escapeHtmlCampo(x.cidade)}</span>` : ''}</div>`).join('') : '<span class="text-[11px] text-rose-400/80 italic">Sem operador</span>'}
                    </div>
                </div>
            </div>
        `}).join('');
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
        const cargoLider = isCargoLiderCampo(c);
        const atuandoLider = cargoLider || Boolean(base?.atuando_como_lider);
        const isFolg = base?.tipo_atuacao === 'FOLGUISTA';
        const cidadeTxt = getCidadeColaboradorCampo(c);

        const badgeLider = atuandoLider
            ? `<span class="px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40 font-bold text-[10px] mr-1"><i class="fas fa-crown mr-1"></i>LÍDER${!cargoLider ? ' (INT)' : ''}</span>`
            : '';
        const badgeTipo = base
            ? (isFolg
                ? '<span class="px-2 py-0.5 rounded bg-cyan-500/20 text-cyan-300 border border-cyan-500/30 font-bold text-[10px]">FOLGUISTA</span>'
                : '<span class="px-2 py-0.5 rounded bg-blue-500/20 text-blue-300 border border-blue-500/30 font-bold text-[10px]">FIXO</span>')
            : (!atuandoLider ? '<span class="text-slate-500 text-[10px]">Não definido</span>' : '');

        return `<tr class="hover:bg-slate-800/40">
            <td class="px-4 py-2 font-bold text-white">${escapeHtmlCampo(c.nome)}</td>
            <td class="px-4 py-2 text-slate-300">${escapeHtmlCampo(c.funcao || '-')}</td>
            <td class="px-4 py-2 text-sky-300 font-semibold">${cidadeTxt ? `<i class="fas fa-map-marker-alt text-[10px] mr-1"></i>${escapeHtmlCampo(cidadeTxt)}` : '<span class="text-slate-500">-</span>'}</td>
            <td class="px-4 py-2">${badgeLider}${badgeTipo}</td>
            <td class="px-4 py-2 text-emerald-300 font-semibold">${escapeHtmlCampo(base?.frente_nome || '-')}</td>
            <td class="px-4 py-2 text-emerald-200">${escapeHtmlCampo(base?.frente_2_nome || '-')}</td>
            <td class="px-4 py-2 text-amber-300 font-semibold">${atuandoLider ? '<span class="text-slate-500 italic">Sem máquina (Líder)</span>' : escapeHtmlCampo(base?.grua_codigo || '-')}</td>
            <td class="px-4 py-2 text-right">
                <button onclick="abrirModalAlocacaoBaseCampo('${c.id}')" class="px-2.5 py-1 bg-blue-600/20 hover:bg-blue-600/40 text-blue-300 rounded text-xs font-semibold">
                    <i class="fas fa-edit mr-1"></i> Definir
                </button>
            </td>
        </tr>`;
    }).join('');
};

// ==================== ABA 3: ESCALA SEMANAL (HOJE EM 1º + AGRUPADA POR FRENTE) ====================
window.renderizarEscalaSemanalCampo = function() {
    const thead = document.getElementById('campoSemanalThead');
    const tbody = document.getElementById('campoSemanalTbody');
    const lblPeriodo = document.getElementById('campoSemanaPeriodoLabel');
    if (!thead || !tbody) return;

    const hojeISO = getDataHojeISORHEscala();
    const inicio = window.__campoEscalaState.semanaInicio || hojeISO;
    const fim = adicionarDiasISORH(inicio, 6);
    if (lblPeriodo) lblPeriodo.textContent = `${formatarDataBRRHEscala(inicio)} a ${formatarDataBRRHEscala(fim)}`;

    const diasSemanaNomes = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
    const datasSemana = [];
    for (let i = 0; i < 7; i++) datasSemana.push(adicionarDiasISORH(inicio, i));

    let thHtml = '<tr><th class="px-3 py-3 text-left sticky left-0 bg-slate-950 z-10 min-w-[255px] border-r border-slate-800">Colaborador / Cidade / Escala</th>';
    datasSemana.forEach((dStr, idx) => {
        const dt = new Date(dStr + 'T00:00:00');
        const isHoje = dStr === hojeISO;
        const isFds = dt.getDay() === 0 || dt.getDay() === 6;
        thHtml += `<th class="px-2 py-2.5 text-center min-w-[118px] ${isHoje ? 'bg-emerald-600/25 text-emerald-300 border-b-2 border-emerald-400' : (isFds ? 'bg-slate-900/90 text-amber-300' : '')}">
            <div class="font-extrabold flex items-center justify-center gap-1">
                ${isHoje ? '<span class="px-1.5 py-0.2 rounded bg-emerald-500 text-slate-950 text-[9px] font-black">HOJE</span>' : ''}
                ${diasSemanaNomes[dt.getDay()]}
            </div>
            <div class="text-[11px] opacity-85">${dStr.slice(8, 10)}/${dStr.slice(5, 7)}</div>
        </th>`;
    });
    thHtml += '</tr>';
    thead.innerHTML = thHtml;

    const busca = (document.getElementById('campoBuscaSemanal')?.value || '').toLowerCase();
    const funcFiltro = document.getElementById('campoFiltroFuncaoSemanal')?.value || '';
    const frenteFiltro = document.getElementById('campoFiltroFrenteSemanal')?.value || '';
    const statusEscalaFiltro = document.getElementById('campoFiltroStatusEscalaSemanal')?.value || '';

    const filtrados = window.__campoEscalaState.colaboradores.filter(c => {
        const cidadeTxt = getCidadeColaboradorCampo(c);
        const alocRef = getAlocacaoEfetivaCampo(c.id, inicio);
        if (busca && !`${c.nome || ''} ${alocRef.grua_codigo || ''} ${cidadeTxt}`.toLowerCase().includes(busca)) return false;
        if (funcFiltro && c.funcao !== funcFiltro) return false;
        if (frenteFiltro) {
            const bateAlgumDia = datasSemana.some(d => matchFiltroFrenteCampo(getAlocacaoEfetivaCampo(c.id, d), frenteFiltro));
            if (!bateAlgumDia) return false;
        }
        const temCfg = Boolean(window.__rhEscalaState.configMap[String(c.id)]);
        if (statusEscalaFiltro === 'SEM_ESCALA' && temCfg) return false;
        if (statusEscalaFiltro === 'COM_ESCALA' && !temCfg) return false;
        return true;
    });

    if (filtrados.length === 0) {
        tbody.innerHTML = '<tr><td colspan="8" class="p-8 text-center text-slate-400">Nenhum colaborador do setor Campo encontrado.</td></tr>';
        return;
    }

    // Agrupar colaboradores por Frente Própria (para fácil visualização)
    const gruposFrente = [];
    const frentes = window.__campoEscalaState.frentesProprias;
    const alocadosIds = new Set();

    frentes.forEach(f => {
        const membros = filtrados.filter(c => {
            const aloc = getAlocacaoEfetivaCampo(c.id, inicio);
            return String(aloc.frente_id || '') === String(f.id) || String(aloc.frente_2_id || '') === String(f.id);
        });
        if (membros.length > 0) {
            membros.forEach(m => alocadosIds.add(String(m.id)));
            // Líderes primeiro dentro de cada frente
            membros.sort((a, b) => {
                const lA = isAtuandoComoLiderCampo(a, getAlocacaoEfetivaCampo(a.id, inicio)) ? 1 : 0;
                const lB = isAtuandoComoLiderCampo(b, getAlocacaoEfetivaCampo(b.id, inicio)) ? 1 : 0;
                return lB - lA || (a.nome || '').localeCompare(b.nome || '');
            });
            gruposFrente.push({
                titulo: `${f.ordem ? '[' + f.ordem + '] ' : ''}${f.frente}`,
                cor: 'text-emerald-300 bg-emerald-950/40 border-emerald-500/30',
                membros
            });
        }
    });

    const semFrente = filtrados.filter(c => !alocadosIds.has(String(c.id)));
    if (semFrente.length > 0) {
        gruposFrente.push({
            titulo: 'Sem Frente Vinculada',
            cor: 'text-slate-300 bg-slate-950/70 border-slate-700',
            membros: semFrente
        });
    }

    let htmlFinal = '';
    gruposFrente.forEach(grp => {
        htmlFinal += `
            <tr class="${grp.cor} border-y">
                <td colspan="8" class="px-3 py-2 font-extrabold text-xs uppercase tracking-wider sticky left-0">
                    <i class="fas fa-star mr-1.5 text-[10px]"></i> ${escapeHtmlCampo(grp.titulo)}
                    <span class="ml-2 px-2 py-0.5 rounded-full bg-slate-900/70 text-[10px] font-bold">${grp.membros.length} colab.</span>
                </td>
            </tr>
        `;

        grp.membros.forEach(c => {
            const cfg = window.__rhEscalaState.configMap[String(c.id)];
            const base = window.__campoEscalaState.alocacaoBaseMap[String(c.id)];
            const alocInicio = getAlocacaoEfetivaCampo(c.id, inicio);
            const isLider = isAtuandoComoLiderCampo(c, alocInicio);
            const cidadeTxt = getCidadeColaboradorCampo(c);

            const infoEscala = cfg
                ? `<span class="text-emerald-400 font-semibold">${cfg.letra ? 'Letra ' + escapeHtmlCampo(cfg.letra) + ' • ' : ''}${escapeHtmlCampo(cfg.modelo_escala)}</span>`
                : `<button onclick="abrirModalNovaEscalaCampo('${c.id}')" class="px-1.5 py-0.5 rounded bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 border border-rose-500/30 text-[10px] font-bold">+ Sem Escala</button>`;

            const badgeLider = isLider
                ? `<span class="px-1 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40 text-[9px] font-extrabold"><i class="fas fa-crown mr-0.5"></i>LÍDER</span>`
                : '';
            const badgePerfil = base?.tipo_atuacao === 'FOLGUISTA'
                ? '<span class="px-1 rounded bg-cyan-500/20 text-cyan-300 text-[9px] font-bold">FOLG</span>'
                : '';

            htmlFinal += `<tr class="hover:bg-slate-800/30 ${isLider ? 'bg-amber-500/5' : ''}">
                <td class="px-3 py-2.5 sticky left-0 bg-slate-900 z-10 border-r border-slate-800">
                    <div class="flex items-center justify-between gap-1.5">
                        <div class="font-bold text-white truncate max-w-[190px] flex items-center gap-1">${escapeHtmlCampo(c.nome)} ${badgeLider} ${badgePerfil}</div>
                        <div class="flex items-center gap-1.5 shrink-0">
                            <button onclick="abrirModalAlocacaoBaseCampo('${c.id}')" title="Frente / Liderança / Grua Base" class="text-slate-400 hover:text-amber-400 text-xs">
                                <i class="fas fa-user-tag"></i>
                            </button>
                            <button onclick="abrirModalNovaEscalaCampo('${c.id}')" title="Configurar escala" class="text-slate-400 hover:text-blue-400 text-xs">
                                <i class="fas fa-cog"></i>
                            </button>
                        </div>
                    </div>
                    <div class="text-[10px] text-slate-400 truncate mt-0.5">${escapeHtmlCampo(c.funcao || '-')} • ${infoEscala}</div>
                    ${cidadeTxt ? `<div class="text-[10px] text-sky-300 truncate mt-0.5"><i class="fas fa-map-marker-alt text-[9px] mr-1"></i>${escapeHtmlCampo(cidadeTxt)}</div>` : ''}
                </td>`;

            datasSemana.forEach(dStr => {
                const isHoje = dStr === hojeISO;
                const reg = calcularEscalaDiaAutomaticaRH(c.id, dStr);
                const aloc = getAlocacaoEfetivaCampo(c.id, dStr);
                const liderDia = isAtuandoComoLiderCampo(c, aloc);
                const st = reg ? reg.status : '-';
                const cfgSt = RH_ESCALA_STATUS_CONFIG[st] || { label: 'S/ Escala', bg: 'bg-slate-950/50 hover:bg-slate-800', border: 'border-slate-800', text: 'text-slate-500' };
                const isTrab = ['D', 'N', 'T', 'M', 'TA', 'TR', 'EX'].includes(st);

                let subInfo = reg?.turno || (reg ? cfgSt.desc : 'Definir');
                if (isTrab && liderDia) subInfo = '👑 Líder da Frente';
                else if (isTrab && aloc.grua_codigo) subInfo = aloc.grua_codigo;

                htmlFinal += `<td class="p-1.5 text-center ${isHoje ? 'bg-emerald-500/10' : ''}">
                    <button onclick="clicarCelulaCampo('${c.id}', '${dStr}')" class="w-full py-1.5 px-1 rounded-lg border transition flex flex-col items-center justify-center ${cfgSt.bg} ${isHoje ? 'border-emerald-400/60 ring-1 ring-emerald-500/30' : cfgSt.border} ${cfgSt.text}">
                        <span class="font-extrabold text-[11px]">${cfgSt.label}</span>
                        <span class="text-[9px] ${liderDia && isTrab ? 'text-amber-300 font-bold' : 'opacity-85'} truncate max-w-[104px]">${escapeHtmlCampo(subInfo)}</span>
                    </button>
                </td>`;
            });

            htmlFinal += '</tr>';
        });
    });

    tbody.innerHTML = htmlFinal;
};

// Impressão limpa da Escala Semanal por Frente
window.imprimirEscalaSemanalCampo = function() {
    const periodo = document.getElementById('campoSemanaPeriodoLabel')?.textContent || '';
    const thead = document.getElementById('campoSemanalThead')?.innerHTML || '';
    const tbody = document.getElementById('campoSemanalTbody')?.innerHTML || '';
    const win = window.open('', '_blank', 'width=1100,height=750');
    if (!win) return;
    win.document.write(`
        <html><head><title>Escala Semanal Campo - ${periodo}</title>
        <style>
            body { font-family: Arial, sans-serif; padding: 16px; color: #111; }
            h2 { margin: 0 0 8px 0; font-size: 16px; }
            table { width: 100%; border-collapse: collapse; font-size: 11px; }
            th, td { border: 1px solid #cbd5e1; padding: 5px; text-align: center; }
            th:first-child, td:first-child { text-align: left; }
            button { all: unset; display: block; width: 100%; }
            @media print { @page { size: landscape; margin: 10mm; } }
        </style></head><body>
            <h2>Escala Operacional — Setor Campo (${periodo})</h2>
            <table><thead>${thead}</thead><tbody>${tbody}</tbody></table>
            <script>window.onload = () => { window.print(); };<\/script>
        </body></html>
    `);
    win.document.close();
};

// ==================== ABA 4: GRADE MENSAL (COM COLUNA DE TOTAIS) ====================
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
    thHtml += '<th class="px-2 py-2.5 text-center sticky right-0 bg-slate-950 z-10 min-w-[92px] border-l border-slate-800">Resumo</th></tr>';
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
        tbody.innerHTML = `<tr><td colspan="${diasNoMes + 2}" class="p-8 text-center text-slate-400">Nenhum colaborador encontrado.</td></tr>`;
        return;
    }

    tbody.innerHTML = filtrados.map(c => {
        const cfg = window.__rhEscalaState.configMap[String(c.id)];
        const base = window.__campoEscalaState.alocacaoBaseMap[String(c.id)];
        const cidadeTxt = getCidadeColaboradorCampo(c);
        const badgeEscala = cfg
            ? `<span class="text-blue-300">${cfg.letra ? 'Letra ' + escapeHtmlCampo(cfg.letra) : escapeHtmlCampo(cfg.modelo_escala)}</span>`
            : `<span class="text-rose-400 font-bold">Sem Escala</span>`;
        const infoFrente = base?.frente_nome ? ` • <span class="text-emerald-400">${escapeHtmlCampo(base.frente_nome)}</span>` : '';
        const infoCidade = cidadeTxt ? ` • <span class="text-sky-300">${escapeHtmlCampo(cidadeTxt)}</span>` : '';

        let totTrab = 0, totEx = 0, totFolga = 0, seqTrab = 0, maxSeq = 0;

        let row = `<tr class="hover:bg-slate-800/30">
            <td class="px-3 py-2 sticky left-0 bg-slate-900 z-10 border-r border-slate-800">
                <div class="flex items-center justify-between gap-1.5">
                    <div class="font-bold text-white truncate max-w-[175px]">${escapeHtmlCampo(c.nome)}</div>
                    <div class="flex items-center gap-1">
                        <button onclick="abrirModalAlocacaoBaseCampo('${c.id}')" title="Frente / Liderança / Grua Base" class="text-slate-400 hover:text-amber-400 text-xs">
                            <i class="fas fa-user-tag"></i>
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

            if (st === 'EX') { totEx++; seqTrab++; }
            else if (['D', 'N', 'T', 'M', 'TA', 'TR'].includes(st)) { totTrab++; seqTrab++; }
            else {
                if (['F', 'DSR', 'FER'].includes(st)) totFolga++;
                seqTrab = 0;
            }
            if (seqTrab > maxSeq) maxSeq = seqTrab;

            const cfgSt = RH_ESCALA_STATUS_CONFIG[st] || { label: '-', bg: 'bg-slate-950/40 hover:bg-slate-800', border: 'border-slate-800/60', text: 'text-slate-600' };
            const frentesTxt = formatarFrentesTextoCampo(aloc);
            const title = escapeHtmlCampo(`${reg ? (cfgSt.desc || st) : 'Sem escala'}${frentesTxt ? ' | Frente: ' + frentesTxt : ''}${aloc.atuando_como_lider ? ' | LÍDER' : (aloc.grua_codigo ? ' | Grua: ' + aloc.grua_codigo : '')}`);

            row += `<td class="p-0.5 text-center">
                <button onclick="clicarCelulaCampo('${c.id}', '${dataStr}')" title="${title}" class="w-full h-7 rounded border text-[10px] font-bold transition relative ${cfgSt.bg} ${cfgSt.border} ${cfgSt.text}">
                    ${cfgSt.label}
                    ${aloc.origem_alocacao === 'DIARIA' ? '<span class="w-1.5 h-1.5 rounded-full bg-amber-400 absolute top-0.5 right-0.5"></span>' : ''}
                </button>
            </td>`;
        }

        const alertaSeq = maxSeq >= 7 ? `<span title="${maxSeq} dias seguidos sem folga" class="text-rose-400 ml-1"><i class="fas fa-exclamation-triangle"></i></span>` : '';
        row += `<td class="px-2 py-1 text-center sticky right-0 bg-slate-900 z-10 border-l border-slate-800 whitespace-nowrap text-[10px] font-bold">
            <span class="text-emerald-300">${totTrab}T</span> • <span class="text-amber-300">${totEx}E</span> • <span class="text-cyan-300">${totFolga}F</span>${alertaSeq}
        </td></tr>`;
        return row;
    }).join('');
};

// ==================== MODAL 1: EDITAR DIA / PERÍODO ====================
window.aoMudarCheckLiderModalDia = function() {
    const isLider = document.getElementById('campoModalAtuandoLider')?.checked;
    const boxGrua = document.getElementById('campoModalBoxGrua');
    if (boxGrua) boxGrua.classList.toggle('hidden', Boolean(isLider));
};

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
    const cargoLider = isCargoLiderCampo(colab);

    document.getElementById('campoModalColabId').value = colabId;
    document.getElementById('campoModalData').value = dataStr;
    document.getElementById('campoModalDataInicio').value = dataStr;
    document.getElementById('campoModalDataFim').value = dataStr;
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

    // Regra de Líder vs Operador atuando como Líder
    document.getElementById('campoModalAvisoCargoLider').classList.toggle('hidden', !cargoLider);
    document.getElementById('campoModalBoxLiderCheck').classList.toggle('hidden', cargoLider);
    document.getElementById('campoModalAtuandoLider').checked = aloc.atuando_como_lider;
    document.getElementById('campoModalBoxGrua').classList.toggle('hidden', cargoLider || aloc.atuando_como_lider);

    const btnVoltarBase = document.getElementById('btnVoltarPadraoBaseDia');
    if (btnVoltarBase) btnVoltarBase.classList.toggle('hidden', aloc.origem_alocacao !== 'DIARIA');

    const modal = document.getElementById('modalDiaEscalaCampo');
    modal.classList.remove('hidden');
    modal.classList.add('flex');
};

window.fecharModalDiaCampo = function() {
    const modal = document.getElementById('modalDiaEscalaCampo');
    modal.classList.add('hidden');
    modal.classList.remove('flex');
};

window.removerAlocacaoDiariaCampo = async function() {
    const client = getSupabaseClientRHEscala();
    if (!client) return;
    const colabId = document.getElementById('campoModalColabId').value;
    const dataInicio = document.getElementById('campoModalDataInicio').value || document.getElementById('campoModalData').value;
    const dataFim = document.getElementById('campoModalDataFim').value || dataInicio;

    try {
        await client.from('campo_alocacao_diaria')
            .delete()
            .eq('colaborador_id', String(colabId))
            .gte('data', dataInicio)
            .lte('data', dataFim);

        let cur = dataInicio;
        while (cur <= dataFim) {
            delete window.__campoEscalaState.alocacaoDiariaMap[`${String(colabId)}_${cur}`];
            cur = adicionarDiasISORH(cur, 1);
        }

        window.fecharModalDiaCampo();
        window.renderizarVisaoDiariaCampo();
        window.renderizarPainelFrentesGruasCampo();
        window.renderizarEscalaSemanalCampo();
        window.renderizarGradeMensalCampo();
        if (typeof window.mostrarToast === 'function') window.mostrarToast('Alocação voltou ao padrão base.', 'success');
    } catch (err) {
        console.error('[Escala Campo] Erro ao remover alocação diária:', err);
    }
};

window.salvarDiaEscalaCampo = async function() {
    const client = getSupabaseClientRHEscala();
    if (!client) return;

    const colabId = document.getElementById('campoModalColabId').value;
    const dataInicio = document.getElementById('campoModalDataInicio').value || document.getElementById('campoModalData').value;
    const dataFim = document.getElementById('campoModalDataFim').value || dataInicio;
    const status = document.getElementById('campoModalStatus').value;
    const turno = document.getElementById('campoModalTurno').value;
    const frente1Id = document.getElementById('campoModalFrenteDia').value;
    const frente2Id = document.getElementById('campoModalFrente2Dia').value;
    const gruaId = document.getElementById('campoModalGruaDia').value;
    const obs = document.getElementById('campoModalObs').value.trim();

    if (dataFim < dataInicio) {
        if (typeof Swal !== 'undefined') Swal.fire('Atenção', 'A Data Final não pode ser anterior à Data Inicial.', 'warning');
        return;
    }

    const colab = window.__campoEscalaState.colaboradores.find(c => String(c.id) === String(colabId));
    const cargoLider = isCargoLiderCampo(colab);
    const atuandoLider = cargoLider || Boolean(document.getElementById('campoModalAtuandoLider')?.checked);
    const jornada = turno.includes('07:30') || turno.includes('07:00') ? '8h' : '12h';
    const base = window.__campoEscalaState.alocacaoBaseMap[String(colabId)];

    const f1 = window.__campoEscalaState.frentesProprias.find(f => String(f.id) === String(frente1Id));
    const f2 = window.__campoEscalaState.frentesProprias.find(f => String(f.id) === String(frente2Id));
    const gr = atuandoLider ? null : window.__campoEscalaState.gruasEquipamentos.find(g => String(g.id) === String(gruaId));
    const usuario = getUsuarioLogadoNomeRHEscala();
    const agora = new Date().toISOString();

    // Verifica se a alocação difere do padrão base (evita congelar alocação diária à toa)
    const difereBase =
        String(f1?.id || '') !== String(base?.frente_id || '') ||
        String(f2?.id || '') !== String(base?.frente_2_id || '') ||
        String(gr?.id || '') !== String(base?.grua_id || '') ||
        Boolean(atuandoLider) !== Boolean(cargoLider || base?.atuando_como_lider);

    try {
        let cursor = dataInicio;
        while (cursor <= dataFim) {
            if (status !== 'MANTER') {
                await salvarAjusteDiretoCampo(colabId, cursor, status, jornada, turno, obs || 'Ajuste realizado pelo módulo Campo', false);
            }

            if (difereBase || window.__campoEscalaState.alocacaoDiariaMap[`${String(colabId)}_${cursor}`]) {
                const alocAnt = getAlocacaoEfetivaCampo(colabId, cursor);
                const payloadDia = {
                    filial_id: colab?.filial_id || getFilialAtualRHEscala(),
                    colaborador_id: String(colabId),
                    data: cursor,
                    frente_id: f1 ? f1.id : null,
                    frente_nome: f1 ? f1.frente : null,
                    frente_2_id: f2 ? f2.id : null,
                    frente_2_nome: f2 ? f2.frente : null,
                    grua_id: gr ? gr.id : null,
                    grua_codigo: gr ? getCodigoCurtoGrua(gr) : null,
                    atuando_como_lider: atuandoLider,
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

                window.__campoEscalaState.alocacaoDiariaMap[`${String(colabId)}_${cursor}`] = data || payloadDia;

                const antStr = `Frente: ${formatarFrentesTextoCampo(alocAnt) || '-'} | ${alocAnt.atuando_como_lider ? 'LÍDER' : 'Grua: ' + (alocAnt.grua_codigo || '-')}`;
                const novStr = `Frente: ${formatarFrentesTextoCampo(payloadDia) || '-'} | ${atuandoLider ? 'LÍDER' : 'Grua: ' + (payloadDia.grua_codigo || '-')}`;

                if (antStr !== novStr) {
                    await client.from('campo_alocacao_historico').insert([{
                        filial_id: payloadDia.filial_id,
                        colaborador_id: String(colabId),
                        colaborador_nome: colab?.nome || '',
                        funcao: colab?.funcao || '',
                        data_referencia: cursor,
                        acao: 'ALOCACAO_DIARIA',
                        detalhe_anterior: antStr,
                        detalhe_novo: novStr,
                        observacao: obs || 'Alocação diária atualizada',
                        alterado_por: usuario,
                        alterado_em: agora
                    }]);
                }
            }
            cursor = adicionarDiasISORH(cursor, 1);
        }

        window.fecharModalDiaCampo();
        atualizarKPIsCampo();
        window.renderizarVisaoDiariaCampo();
        window.renderizarPainelFrentesGruasCampo();
        window.renderizarEscalaSemanalCampo();
        window.renderizarGradeMensalCampo();
    } catch (err) {
        console.error('[Escala Campo] Erro ao salvar dia:', err);
        if (typeof Swal !== 'undefined') Swal.fire('Erro', 'Falha ao salvar: ' + err.message, 'error');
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

// ==================== MODAL 2: ALOCAÇÃO BASE ====================
window.aoMudarTipoAtuacaoBase = function() {
    const tipo = document.getElementById('campoBaseTipoAtuacao')?.value || 'FIXO';
    const boxF2 = document.getElementById('campoBoxBaseFrente2');
    if (boxF2) boxF2.style.opacity = tipo === 'FOLGUISTA' ? '1' : '0.5';
};

window.aoMudarCheckLiderBase = function() {
    const isLider = document.getElementById('campoBaseAtuandoLider')?.checked;
    const boxGrua = document.getElementById('campoBaseBoxGrua');
    if (boxGrua) boxGrua.classList.toggle('hidden', Boolean(isLider));
};

window.aoSelecionarColabAlocacaoBase = function() {
    const colabId = document.getElementById('campoBaseColabId')?.value;
    const colab = window.__campoEscalaState.colaboradores.find(c => String(c.id) === String(colabId));
    const cargoLider = isCargoLiderCampo(colab);
    const base = colabId ? window.__campoEscalaState.alocacaoBaseMap[String(colabId)] : null;

    document.getElementById('campoBaseTipoAtuacao').value = base?.tipo_atuacao || 'FIXO';
    document.getElementById('campoBaseFrente1').value = base?.frente_id ? String(base.frente_id) : '';
    document.getElementById('campoBaseFrente2').value = base?.frente_2_id ? String(base.frente_2_id) : '';
    document.getElementById('campoBaseGrua').value = base?.grua_id ? String(base.grua_id) : '';
    document.getElementById('campoBaseObs').value = base?.observacao || '';

    document.getElementById('campoBaseAvisoCargoLider').classList.toggle('hidden', !cargoLider);
    document.getElementById('campoBaseBoxLiderCheck').classList.toggle('hidden', cargoLider);
    document.getElementById('campoBaseAtuandoLider').checked = Boolean(base?.atuando_como_lider);
    document.getElementById('campoBaseBoxGrua').classList.toggle('hidden', cargoLider || Boolean(base?.atuando_como_lider));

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
    const cargoLider = isCargoLiderCampo(colab);
    const atuandoLider = cargoLider || Boolean(document.getElementById('campoBaseAtuandoLider')?.checked);
    const f1 = window.__campoEscalaState.frentesProprias.find(f => String(f.id) === String(frente1Id));
    const f2 = window.__campoEscalaState.frentesProprias.find(f => String(f.id) === String(frente2Id));
    const gr = atuandoLider ? null : window.__campoEscalaState.gruasEquipamentos.find(g => String(g.id) === String(gruaId));
    const baseAnt = window.__campoEscalaState.alocacaoBaseMap[String(colabId)];
    const usuario = getUsuarioLogadoNomeRHEscala();
    const agora = new Date().toISOString();

    const payload = {
        filial_id: colab?.filial_id || getFilialAtualRHEscala(),
        colaborador_id: String(colabId),
        tipo_atuacao: tipoAtuacao,
        atuando_como_lider: atuandoLider,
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
            ? `${baseAnt.tipo_atuacao} | Frente: ${formatarFrentesTextoCampo(baseAnt) || '-'} | ${baseAnt.atuando_como_lider ? 'LÍDER' : 'Grua: ' + (baseAnt.grua_codigo || '-')}`
            : 'Sem alocação base';
        const novTxt = `${payload.tipo_atuacao} | Frente: ${formatarFrentesTextoCampo(payload) || '-'} | ${atuandoLider ? 'LÍDER' : 'Grua: ' + (payload.grua_codigo || '-')}`;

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

        if (typeof Swal !== 'undefined') Swal.fire('Salvo!', 'Alocação salva com sucesso.', 'success');
    } catch (err) {
        console.error('[Escala Campo] Erro ao salvar alocação base:', err);
        if (typeof Swal !== 'undefined') Swal.fire('Erro', 'Falha ao salvar alocação: ' + err.message, 'error');
    }
};

// ==================== MODAL 3: CRIAR / CORRIGIR ESCALA (DATA EFICAZ FLEXÍVEL) ====================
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
    document.getElementById('campoNovaEscalaModoVigencia').value = 'SOBRESCREVER_A_PARTIR';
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
    const modoVigencia = document.getElementById('campoNovaEscalaModoVigencia').value || 'SOBRESCREVER_A_PARTIR';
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
        if (typeof Swal !== 'undefined') Swal.fire('Atenção', 'Nenhum colaborador selecionado.', 'warning');
        return;
    }

    const turnoTipo = determinarTipoTurnoPorHorarioRH(modelo, jornada, horario);
    const usuario = getUsuarioLogadoNomeRHEscala();
    const agora = new Date().toISOString();
    const configs = [];
    const logs = [];
    const inicioMesVigencia = `${dataVigencia.slice(0, 7)}-01`;

    try {
        for (const c of alvos) {
            const cfgAnt = window.__rhEscalaState.configMap[String(c.id)];

            if (modoVigencia === 'PRESERVAR_PASSADO') {
                if (cfgAnt && typeof congelarDiasAntesVigenciaRH === 'function') {
                    await congelarDiasAntesVigenciaRH(cfgAnt, c, usuario, dataVigencia);
                }
                // Limpa apenas ajustes futuros a partir da vigência para a nova escala valer
                await client.from('rh_escalas').delete().eq('colaborador_id', String(c.id)).gte('data', dataVigencia);
            } else if (modoVigencia === 'SOBRESCREVER_A_PARTIR') {
                // Destrava qualquer dia congelado a partir da data de vigência
                await client.from('rh_escalas').delete().eq('colaborador_id', String(c.id)).gte('data', dataVigencia);
            } else if (modoVigencia === 'LIMPAR_MES_TODO') {
                // Destrava o mês inteiro para corrigir lançamento errado
                await client.from('rh_escalas').delete().eq('colaborador_id', String(c.id)).gte('data', inicioMesVigencia);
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
                observacao: obs || `Escala Campo (${modoVigencia}) • Vigência ${formatarDataBRRHEscala(dataVigencia)}`,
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
            Swal.fire('Sucesso!', `Escala atualizada no RH para ${alvos.length} colaborador(es).`, 'success');
        }
    } catch (err) {
        console.error('[Escala Campo] Erro ao criar escala:', err);
        if (typeof Swal !== 'undefined') Swal.fire('Erro', 'Falha ao salvar: ' + err.message, 'error');
    }
};

// ==================== MODAL 4: CARROS TROCA DE TURNO (WHATSAPP) ====================
function getKeyPadraoCarroFrente(frenteId) {
    return `serranalog_campo_carro_frente_${frenteId || 'TODAS'}`;
}

window.salvarPadraoCarroFrenteCampo = function() {
    const frenteId = document.getElementById('campoTTFrente')?.value || 'TODAS';
    const carro = document.getElementById('campoTTCarro')?.value || '';
    const saida = document.getElementById('campoTTHorarioSaida')?.value || '';
    try {
        localStorage.setItem(getKeyPadraoCarroFrente(frenteId), JSON.stringify({ carro, saida }));
    } catch (_) {}
};

function carregarPadraoCarroFrenteCampo(frenteId) {
    try {
        const raw = localStorage.getItem(getKeyPadraoCarroFrente(frenteId));
        if (!raw) return;
        const obj = JSON.parse(raw);
        if (document.getElementById('campoTTCarro')) document.getElementById('campoTTCarro').value = obj.carro || '';
        if (document.getElementById('campoTTHorarioSaida')) document.getElementById('campoTTHorarioSaida').value = obj.saida || '';
    } catch (_) {}
}

window.aoMudarFrenteTrocaTurnoCampo = function() {
    const frenteId = document.getElementById('campoTTFrente')?.value || 'TODAS';
    carregarPadraoCarroFrenteCampo(frenteId);
    window.atualizarPreviewTrocaTurnoCampo();
};

window.aoMudarDataTrocaTurnoCampo = async function() {
    const dataRef = document.getElementById('campoTTData')?.value;
    if (dataRef && (dataRef < window.__campoEscalaState.janelaInicio || dataRef > window.__campoEscalaState.janelaFim)) {
        const inpMes = document.getElementById('campoEscalaMesAno');
        if (inpMes) inpMes.value = dataRef.slice(0, 7);
        await window.carregarEscalaCampo();
    }
    window.atualizarPreviewTrocaTurnoCampo();
};

window.abrirModalTrocaTurnoCampo = function(frenteIdPreSelecionada = '') {
    const inpData = document.getElementById('campoTTData');
    const selFrente = document.getElementById('campoTTFrente');
    const fId = frenteIdPreSelecionada ? String(frenteIdPreSelecionada) : 'TODAS';
    if (inpData) inpData.value = window.__campoEscalaState.dataRef || getDataHojeISORHEscala();
    if (selFrente) selFrente.value = fId;

    carregarPadraoCarroFrenteCampo(fId);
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
    const incluirRetorno = Boolean(document.getElementById('campoTTIncluirRetorno')?.checked);

    const frentes = window.__campoEscalaState.frentesProprias;
    const colabs = window.__campoEscalaState.colaboradores;
    const idsContados = new Set();

    const turnoLabel = turnoFiltro === 'DIA' ? 'TURNO DIA (06h - 18h)' : (turnoFiltro === 'NOITE' ? 'TURNO NOITE (18h - 06h)' : 'TURNO DIA E NOITE');

    const montarBlocoFrente = (tituloFrente, listaColabs, listaRetorno = []) => {
        if (listaColabs.length === 0 && listaRetorno.length === 0) return null;

        const ordenados = [...listaColabs].sort((a, b) => {
            if (a.isLider !== b.isLider) return b.isLider ? 1 : -1;
            const cA = getCidadeColaboradorCampo(a.colab) || 'ZZZ';
            const cB = getCidadeColaboradorCampo(b.colab) || 'ZZZ';
            if (cA !== cB) return cA.localeCompare(cB);
            return (a.colab.nome || '').localeCompare(b.colab.nome || '');
        });

        const contagemCidades = {};
        ordenados.forEach(x => {
            const cid = getCidadeColaboradorCampo(x.colab) || 'Sem cidade';
            contagemCidades[cid] = (contagemCidades[cid] || 0) + 1;
        });
        const resumoRota = Object.entries(contagemCidades).map(([cid, qtd]) => `${cid} (${qtd})`).join(' • ');

        const linhas = [];
        linhas.push(`🚜 *${tituloFrente.toUpperCase()}* (${ordenados.length} colab.)`);
        if (resumoRota) linhas.push(`📍 *Rota:* ${resumoRota}`);
        ordenados.forEach(x => {
            idsContados.add(String(x.colab.id));
            const tagLider = x.isLider ? ' 👑 [LÍDER]' : '';
            const tagFolg = x.aloc.tipo_atuacao === 'FOLGUISTA' ? ' [FOLG]' : '';
            const tagTurno = turnoFiltro === 'AMBOS' ? ` [${x.turnoTag}]` : '';
            const infoGrua = (!x.isLider && x.aloc.grua_codigo) ? ` | 🦾 Grua: *${x.aloc.grua_codigo}*` : '';
            const infoCidade = getCidadeCompletaColaboradorCampo(x.colab);
            linhas.push(`• *${x.colab.nome}*${tagLider}${tagFolg}${tagTurno} (${x.colab.funcao || '-'})`);
            linhas.push(`  ↳ Pegar em: *${infoCidade}*${infoGrua}`);
        });

        if (incluirRetorno && listaRetorno.length > 0) {
            linhas.push(`↩️ *Retorno (Descendo do turno anterior - ${listaRetorno.length}):*`);
            listaRetorno.forEach(r => {
                const cid = getCidadeColaboradorCampo(r.colab) || 'Sem cidade';
                linhas.push(`  • ${r.colab.nome} (${cid})`);
            });
        }

        return linhas.join('\n');
    };

    const colabsAtivosNoTurno = [];
    const colabsRetorno = [];
    const dataAnterior = adicionarDiasISORH(dataRef, -1);

    colabs.forEach(c => {
        const reg = calcularEscalaDiaAutomaticaRH(c.id, dataRef);
        if (reg) {
            const isDia = ['D', 'T', 'M', 'TA', 'TR', 'EX'].includes(reg.status);
            const isNoite = reg.status === 'N';
            const entra = (turnoFiltro === 'DIA' && isDia) || (turnoFiltro === 'NOITE' && isNoite) || (turnoFiltro === 'AMBOS' && (isDia || isNoite));
            if (entra) {
                const aloc = getAlocacaoEfetivaCampo(c.id, dataRef);
                colabsAtivosNoTurno.push({
                    colab: c, reg, aloc,
                    isLider: isAtuandoComoLiderCampo(c, aloc),
                    turnoTag: isNoite ? 'NOITE' : 'DIA'
                });
            }
        }

        if (incluirRetorno && turnoFiltro !== 'AMBOS') {
            // Se sobe DIA hoje, desce NOITE de ontem; se sobe NOITE hoje, desce DIA de hoje
            const dataRet = turnoFiltro === 'DIA' ? dataAnterior : dataRef;
            const regRet = calcularEscalaDiaAutomaticaRH(c.id, dataRet);
            if (regRet) {
                const desce = turnoFiltro === 'DIA' ? regRet.status === 'N' : ['D', 'T', 'M', 'TA', 'TR', 'EX'].includes(regRet.status);
                if (desce) {
                    colabsRetorno.push({ colab: c, aloc: getAlocacaoEfetivaCampo(c.id, dataRet) });
                }
            }
        }
    });

    const blocos = [];
    const filtrarPorFrente = (arr, fid) => arr.filter(x => String(x.aloc.frente_id || '') === String(fid) || String(x.aloc.frente_2_id || '') === String(fid));
    const filtrarSemFrente = (arr) => arr.filter(x => !x.aloc.frente_id && !x.aloc.frente_2_id);

    if (frenteFiltro === 'TODAS') {
        frentes.forEach(f => {
            const bloco = montarBlocoFrente(`${f.ordem ? '[' + f.ordem + '] ' : ''}${f.frente}`, filtrarPorFrente(colabsAtivosNoTurno, f.id), filtrarPorFrente(colabsRetorno, f.id));
            if (bloco) blocos.push(bloco);
        });
        const blocoSem = montarBlocoFrente('SEM FRENTE VINCULADA', filtrarSemFrente(colabsAtivosNoTurno), filtrarSemFrente(colabsRetorno));
        if (blocoSem) blocos.push(blocoSem);
    } else if (frenteFiltro === 'SEM_FRENTE') {
        const blocoSem = montarBlocoFrente('SEM FRENTE VINCULADA', filtrarSemFrente(colabsAtivosNoTurno), filtrarSemFrente(colabsRetorno));
        if (blocoSem) blocos.push(blocoSem);
    } else {
        const fObj = frentes.find(f => String(f.id) === String(frenteFiltro));
        const bloco = montarBlocoFrente(fObj ? `${fObj.ordem ? '[' + fObj.ordem + '] ' : ''}${fObj.frente}` : 'FRENTE', filtrarPorFrente(colabsAtivosNoTurno, frenteFiltro), filtrarPorFrente(colabsRetorno, frenteFiltro));
        if (bloco) blocos.push(bloco);
    }

    const cabecalho = [
        `🚐 *ESCALA TROCA DE TURNO — SETOR CAMPO*`,
        `📅 *Data:* ${formatarDataBRRHEscala(dataRef)} | ⏰ *${turnoLabel}*`
    ];
    if (carroTxt) cabecalho.push(`🚘 *Veículo / Carro:* ${carroTxt}`);
    if (horarioSaida) cabecalho.push(`🕒 *Saída / Ponto:* ${horarioSaida}`);

    const corpo = blocos.length > 0 ? blocos.join('\n\n') : '_Nenhum colaborador escalado para os filtros selecionados._';
    const rodape = obsTxt ? `\n\n📌 *Obs.:* ${obsTxt}` : '';

    const txtArea = document.getElementById('campoTTMensagem');
    const lblCont = document.getElementById('campoTTContador');
    if (txtArea) txtArea.value = `${cabecalho.join('\n')}\n\n${corpo}${rodape}`;
    if (lblCont) lblCont.textContent = `${idsContados.size} colaborador(es)`;
};

window.copiarMensagemTrocaTurnoCampo = function() {
    const texto = document.getElementById('campoTTMensagem')?.value || '';
    if (!texto) return;
    copiarTextoSeguroCampo(texto, 'Escala dos carros copiada!');
};

window.compartilharWhatsAppTrocaTurnoCampo = function() {
    const texto = document.getElementById('campoTTMensagem')?.value || '';
    if (!texto) return;
    window.open(`[https://wa.me/?text=$](https://wa.me/?text=$){encodeURIComponent(texto)}`, '_blank');
};

// ==================== MODAL 5: PERMUTA / TROCA CASADA ====================
window.abrirModalPermutaCampo = function() {
    document.getElementById('campoPermutaData').value = window.__campoEscalaState.dataRef || getDataHojeISORHEscala();
    document.getElementById('campoPermutaColabA').value = '';
    document.getElementById('campoPermutaColabB').value = '';
    document.getElementById('campoPermutaObs').value = '';
    const modal = document.getElementById('modalPermutaCampo');
    modal.classList.remove('hidden');
    modal.classList.add('flex');
};

window.fecharModalPermutaCampo = function() {
    const modal = document.getElementById('modalPermutaCampo');
    modal.classList.add('hidden');
    modal.classList.remove('flex');
};

window.executarPermutaCampo = async function() {
    const dataStr = document.getElementById('campoPermutaData').value;
    const idA = document.getElementById('campoPermutaColabA').value;
    const idB = document.getElementById('campoPermutaColabB').value;
    const obs = document.getElementById('campoPermutaObs').value.trim() || 'Permuta / Troca casada pelo módulo Campo';

    if (!dataStr || !idA || !idB || idA === idB) {
        if (typeof Swal !== 'undefined') Swal.fire('Atenção', 'Selecione a data e dois colaboradores diferentes.', 'warning');
        return;
    }

    const regA = calcularEscalaDiaAutomaticaRH(idA, dataStr);
    const regB = calcularEscalaDiaAutomaticaRH(idB, dataStr);
    if (!regA || !regB) {
        if (typeof Swal !== 'undefined') Swal.fire('Atenção', 'Ambos os colaboradores precisam ter escala definida nesta data.', 'warning');
        return;
    }

    const colabA = window.__campoEscalaState.colaboradores.find(c => String(c.id) === String(idA));
    const colabB = window.__campoEscalaState.colaboradores.find(c => String(c.id) === String(idB));

    await salvarAjusteDiretoCampo(idA, dataStr, regB.status, regB.jornada_horas || '12h', regB.turno || '', `${obs} (com ${colabB?.nome})`, false);
    await salvarAjusteDiretoCampo(idB, dataStr, regA.status, regA.jornada_horas || '12h', regA.turno || '', `${obs} (com ${colabA?.nome})`, true);

    window.fecharModalPermutaCampo();
    if (typeof Swal !== 'undefined') Swal.fire('Permuta realizada!', `Escala trocada entre ${colabA?.nome} e ${colabB?.nome}.`, 'success');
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
            dePara: `${escapeHtmlCampo(h.status_anterior || '-')} &rarr; <strong class="text-white">${escapeHtmlCampo(h.status_novo || '-')}</strong>`,
            observacao: h.observacao
        })),
        ...(resAlocHist.data || []).map(h => ({
            alterado_em: h.alterado_em,
            alterado_por: h.alterado_por,
            colaborador_nome: h.colaborador_nome,
            data_ref: h.data_referencia,
            acao: h.acao,
            badgeCls: 'text-amber-300',
            dePara: `${escapeHtmlCampo(h.detalhe_anterior || '-')} &rarr; <strong class="text-white">${escapeHtmlCampo(h.detalhe_novo || '-')}</strong>`,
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
            <td class="px-4 py-2.5 text-white font-semibold">${escapeHtmlCampo(h.alterado_por || '-')}</td>
            <td class="px-4 py-2.5 text-slate-200">${escapeHtmlCampo(h.colaborador_nome || '-')}</td>
            <td class="px-4 py-2.5 text-emerald-300 font-bold">${formatarDataBRRHEscala(h.data_ref)}</td>
            <td class="px-4 py-2.5"><span class="px-2 py-0.5 rounded bg-slate-800 text-[10px] font-bold ${h.badgeCls}">${escapeHtmlCampo(h.acao)}</span></td>
            <td class="px-4 py-2.5 text-slate-300">${h.dePara}</td>
            <td class="px-4 py-2.5 text-slate-400">${escapeHtmlCampo(h.observacao || '-')}</td>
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
        const isLider = isAtuandoComoLiderCampo(c, aloc);
        const frentesTxt = formatarFrentesTextoCampo(aloc);
        const cidadeTxt = getCidadeColaboradorCampo(c);
        const extrasInfo = [
            isLider ? '👑 LÍDER' : '',
            frentesTxt ? `Frente: ${frentesTxt}` : '',
            (!isLider && aloc.grua_codigo) ? `Grua: ${aloc.grua_codigo}` : '',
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

    copiarTextoSeguroCampo(texto, 'Escala do dia copiada para o WhatsApp!');
};