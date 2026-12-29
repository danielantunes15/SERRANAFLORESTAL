// ==================== modules/executivo/reuniao_resultados/rr_rh_ssma.js ====================
// Pilar 1: Parte 1 (SSMA + Visitas ao Campo & Campanhas) e Parte 2 (RH + Absenteísmo/INSS + Advertências + Vagas em Aberto)
// Respeita integralmente o filtro de período do cabeçalho (Mês, D-1, D-7, Dia e Entre Datas)
// Inclui Modais de Drill-down clicáveis em SSMA (Bloqueios, Vencimentos, Desvios) e RH (Absenteísmo, INSS, Férias, Turnover, Advertências)
// Inclui Ranking de Absenteísmo por Função e Alerta de Reincidência (2+ ocorrências no período) com clique individual por colaborador

const RR_ABS_DIAS_BASE = 22; // Base mensal de dias úteis para cálculo da Taxa de Absenteísmo (%)

window.rrAcoesCampoCache = {
    registros: [],
    participantes: [],
    desviosAbertos: [],
    lightboxFotos: [],
    lightboxIndex: 0,
    ssmaDetalhes: {
        inaptosLista: [],
        docsVencidosLista: [],
        docsVencendoLista: []
    },
    rhDetalhes: {
        absenteismoMes: [],
        inssLista: [],
        retornosPendentesLista: [],
        feriasVencidasLista: [],
        feriasVencer60Lista: [],
        admissoesMes: [],
        desligamentosMes: [],
        advertenciasPeriodo: [],
        chaveMes: '',
        periodoLabel: ''
    }
};

window.carregarPilarRHSSMA = async function(filtros) {
    const { filialId, dataInicio, dataFim } = filtros;
    const f = (q) => window.rrAplicarFiltroFilial(q, filialId);

    const [
        resColabs,
        resAbs,
        resFerias,
        resPlacar,
        resTipos,
        resDocs,
        resDesvios,
        resVagas,
        resCC,
        resAcoesCampo,
        resAcoesPart,
        resAdv
    ] = await Promise.all([
        f(window.supabaseClient.from('rh_colaboradores').select('*')),
        f(window.supabaseClient.from('rh_absenteismo').select('*')),
        f(window.supabaseClient.from('rh_ferias').select('*')),
        f(window.supabaseClient.from('ssma_config_painel').select('*')),
        window.supabaseClient.from('ssma_tipos_documentos').select('*').eq('ativo', true),
        f(window.supabaseClient.from('ssma_colaborador_documentos').select('*')),
        f(window.supabaseClient.from('ssma_desvios_incidentes').select('*').order('id', { ascending: false })),
        f(window.supabaseClient.from('rh_vagas').select('*')),
        window.supabaseClient.from('centro_custo').select('id, codigo, nome'),
        f(window.supabaseClient
            .from('ssma_dds_registros')
            .select('*')
            .gte('data_dds', dataInicio)
            .lte('data_dds', dataFim)
            .order('data_dds', { ascending: false })
            .order('id', { ascending: false })),
        f(window.supabaseClient.from('ssma_dds_participantes').select('id, dds_id, colaborador_nome, colaborador_funcao')),
        f(window.supabaseClient.from('rh_advertencias').select('*').order('id', { ascending: false }))
    ]);

    const colabsTodos = resColabs.data || [];
    const colabsAtivos = colabsTodos.filter(c => {
        const st = String(c.status || '').toLowerCase();
        return st !== 'inativo' && st !== 'desligado';
    });

    const acoesCampo = resAcoesCampo.data || [];
    const idsAcoes = new Set(acoesCampo.map(a => a.id));
    const acoesParticipantes = (resAcoesPart.data || []).filter(p => idsAcoes.has(p.dds_id));

    window.rrAcoesCampoCache.registros = acoesCampo;
    window.rrAcoesCampoCache.participantes = acoesParticipantes;

    const dados = {
        colabsTodos,
        colabsAtivos,
        absenteismo: resAbs.data || [],
        ferias: resFerias.data || [],
        ssmaConfig: resPlacar.data || [],
        ssmaTipos: resTipos.data || [],
        ssmaDocs: resDocs.data || [],
        ssmaDesvios: resDesvios.data || [],
        vagas: resVagas.data || [],
        centrosCusto: resCC.data || [],
        acoesCampo,
        acoesParticipantes,
        advertencias: resAdv?.data || []
    };

    window.renderizarPilarRHSSMA(dados, filtros);
};

window.rrContarDiasBasePeriodo = function(dataInicio, dataFim) {
    const dtIni = new Date(String(dataInicio).slice(0, 10) + 'T00:00:00');
    const dtFim = new Date(String(dataFim).slice(0, 10) + 'T00:00:00');
    if (isNaN(dtIni.getTime()) || isNaN(dtFim.getTime()) || dtFim < dtIni) return RR_ABS_DIAS_BASE;

    const totalDias = Math.round((dtFim - dtIni) / 86400000) + 1;
    // Se for mês fechado (28 a 31 dias), mantém a base padrão corporativa de 22 dias úteis
    if (totalDias >= 28 && totalDias <= 31) return RR_ABS_DIAS_BASE;

    let uteis = 0;
    const cur = new Date(dtIni);
    while (cur <= dtFim) {
        const dow = cur.getDay();
        if (dow !== 0 && dow !== 6) uteis++;
        cur.setDate(cur.getDate() + 1);
    }
    return Math.max(1, uteis);
};

window.calcularTurnoverPeriodoRR = function(colabsTodos, dataInicio, dataFim) {
    const inicio = new Date(String(dataInicio).slice(0, 10) + 'T00:00:00');
    const fim = new Date(String(dataFim).slice(0, 10) + 'T00:00:00');

    let admissoes = 0;
    let desligamentos = 0;
    let ativosInicio = 0;
    let ativosFim = 0;
    const admissoesLista = [];
    const desligamentosLista = [];

    (colabsTodos || []).forEach(c => {
        const st = String(c.status || '').toLowerCase();
        const ehInativo = st === 'inativo' || st === 'desligado';
        const dtAdm = c.data_admissao ? new Date(String(c.data_admissao).slice(0, 10) + 'T00:00:00') : null;
        const dtDesl = c.data_desligamento ? new Date(String(c.data_desligamento).slice(0, 10) + 'T00:00:00') : null;

        if (dtAdm && dtAdm >= inicio && dtAdm <= fim) {
            admissoes++;
            admissoesLista.push(c);
        }
        if (dtDesl && dtDesl >= inicio && dtDesl <= fim) {
            desligamentos++;
            desligamentosLista.push(c);
        }

        if (dtAdm) {
            if (dtAdm <= inicio && (!dtDesl || dtDesl >= inicio)) ativosInicio++;
            if (dtAdm <= fim && (!dtDesl || dtDesl > fim)) ativosFim++;
        } else if (!ehInativo) {
            ativosInicio++;
            ativosFim++;
        }
    });

    const efetivoMedio = (ativosInicio + ativosFim) / 2;
    const taxa = efetivoMedio > 0 ? (((admissoes + desligamentos) / 2) / efetivoMedio) * 100 : 0;

    return {
        admissoes,
        desligamentos,
        admissoesLista,
        desligamentosLista,
        efetivoMedio,
        taxa: Number(taxa.toFixed(2))
    };
};

window.calcularTurnoverRR = function(colabsTodos, ano, mes) {
    const mesStr = String(mes).padStart(2, '0');
    const ultimoDia = new Date(ano, mes, 0).getDate();
    return window.calcularTurnoverPeriodoRR(
        colabsTodos,
        `${ano}-${mesStr}-01`,
        `${ano}-${mesStr}-${String(ultimoDia).padStart(2, '0')}`
    );
};

window.calcularAbsenteismoPeriodoRR = function(absenteismo, efetivoBase, dataInicio, dataFim) {
    let qtdAtestados = 0;
    let qtdFaltas = 0;
    let qtdLicencas = 0;
    let diasAtestados = 0;
    let diasFaltas = 0;
    const freqMotivo = {};
    const registrosMes = [];

    (absenteismo || []).forEach(a => {
        const dataIso = String(a.data_inicio || '').slice(0, 10);
        if (!dataIso || dataIso < dataInicio || dataIso > dataFim) return;

        const tipo = String(a.tipo_registro || '').toUpperCase().trim();
        const diasCalc = Number(a.quantidade_horas) > 0
            ? (Number(a.quantidade_horas) / 8)
            : (parseInt(a.dias_afastamento, 10) || 1);

        registrosMes.push({ ...a, _diasCalc: Number(diasCalc.toFixed(1)), _tipo: tipo });

        if (tipo === 'ATESTADO') {
            qtdAtestados++;
            diasAtestados += diasCalc;
        } else if (tipo === 'FALTA') {
            qtdFaltas++;
            diasFaltas += diasCalc;
        } else if (tipo === 'LICENCA') {
            qtdLicencas++;
        }

        if (tipo === 'ATESTADO' || tipo === 'FALTA') {
            const cid = String(a.cid || '').trim().toUpperCase();
            const mot = String(a.motivo || '').trim();
            const chave = cid ? `CID ${cid}${mot ? ' - ' + mot : ''}` : (mot || 'Não informado');
            freqMotivo[chave] = (freqMotivo[chave] || 0) + diasCalc;
        }
    });

    const totalDiasPerdidos = Number((diasAtestados + diasFaltas).toFixed(1));
    const diasBase = window.rrContarDiasBasePeriodo(dataInicio, dataFim);
    const diasPrevistos = (efetivoBase || 0) * diasBase;
    const taxa = diasPrevistos > 0 ? Number(((totalDiasPerdidos / diasPrevistos) * 100).toFixed(2)) : 0;

    const topMotivoEntry = Object.entries(freqMotivo).sort((a, b) => b[1] - a[1])[0];

    return {
        qtdAtestados,
        qtdFaltas,
        qtdLicencas,
        diasAtestados: Number(diasAtestados.toFixed(1)),
        diasFaltas: Number(diasFaltas.toFixed(1)),
        totalDiasPerdidos,
        taxa,
        topMotivo: topMotivoEntry ? topMotivoEntry[0] : 'Nenhum registro no período',
        registrosMes
    };
};

window.calcularAbsenteismoMesRR = function(absenteismo, efetivoBase, chaveMes) {
    const [ano, mes] = String(chaveMes).split('-').map(Number);
    const ultimoDia = new Date(ano, mes, 0).getDate();
    return window.calcularAbsenteismoPeriodoRR(
        absenteismo,
        efetivoBase,
        `${chaveMes}-01`,
        `${chaveMes}-${String(ultimoDia).padStart(2, '0')}`
    );
};

window.rrEscHTML = function(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
};

window.rrFmtDataBR = function(dataIso) {
    if (!dataIso) return '-';
    const limpo = String(dataIso).slice(0, 10);
    if (!limpo.includes('-')) return limpo;
    return limpo.split('-').reverse().join('/');
};

// Injeta dinamicamente o bloco "Absenteísmo por Função + Alerta de Reincidência" antes de Vagas em Aberto
window.rrRHGarantirBlocoAbsFuncao = function() {
    if (document.getElementById('rrBlocoAbsFuncaoReincidencia')) return;
    const listaVagas = document.getElementById('rrListaVagasExecutivas');
    const cardVagas = listaVagas ? listaVagas.closest('.rr-card') : null;
    if (!cardVagas) return;

    const grid = document.createElement('div');
    grid.id = 'rrBlocoAbsFuncaoReincidencia';
    grid.className = 'rr-charts-grid';
    grid.innerHTML = `
        <div class="rr-card">
            <div class="rr-card-head">
                <div>
                    <h3><i class="fas fa-sitemap" style="color: #fbbf24;"></i> Absenteísmo por Função (Onde Dói Mais)</h3>
                    <p id="rrAbsFuncaoSub">Dias perdidos (atestados + faltas) concentrados por função no período</p>
                </div>
                <span id="rrAbsFuncaoBadge" class="rr-pill warn">0d</span>
            </div>
            <div id="rrChartAbsPorFuncao" class="rr-chart-box" style="height: 250px;"></div>
        </div>
        <div class="rr-card">
            <div class="rr-card-head">
                <div>
                    <h3><i class="fas fa-redo-alt" style="color: #f87171;"></i> Alerta de Reincidência (2+ Ocorrências)</h3>
                    <p id="rrReincidenciaSub">Clique no colaborador para ver apenas as ocorrências dele no período</p>
                </div>
                <span id="rrReincidenciaBadge" class="rr-pill ok">0 reincidente(s)</span>
            </div>
            <div id="rrListaReincidenciaAbs" class="rr-insight-list" style="max-height: 250px; overflow-y: auto; padding-right: 4px;"></div>
        </div>
    `;
    cardVagas.insertAdjacentElement('beforebegin', grid);
};

window.renderizarPilarRHSSMA = function(d, filtros) {
    const { ano, mes, chaveMes, dataInicio, dataFim, modoPeriodo } = filtros;
    const hoje = new Date();
    hoje.setHours(0, 0, 0, 0);
    const hojeIso = hoje.toISOString().slice(0, 10);

    window.rrRHGarantirBlocoAbsFuncao();

    const periodoLabel = modoPeriodo === 'MES'
        ? `Mês ${String(mes).padStart(2, '0')}/${ano}`
        : (dataInicio === dataFim
            ? window.rrFmtDataBR(dataInicio)
            : `${window.rrFmtDataBR(dataInicio)} a ${window.rrFmtDataBR(dataFim)}`);

    // Mapa completo de colaboradores (ativos e desligados) para enriquecer os modais
    const mapColabTodos = {};
    (d.colabsTodos || []).forEach(c => { mapColabTodos[String(c.id)] = c; });

    // ==================== 1. CÁLCULOS SSMA ====================
    const totalAtivos = d.colabsAtivos.length;
    let diasSemAcidente = 0;
    let recorde = 0;
    let metaConformidade = 95;

    if (d.ssmaConfig.length > 0) {
        const placares = d.ssmaConfig.map(cfg => {
            let dias = 0;
            if (cfg.data_ultimo_acidente) {
                const dt = new Date(String(cfg.data_ultimo_acidente).slice(0, 10) + 'T00:00:00');
                dias = Math.max(0, Math.floor((hoje - dt) / 86400000));
            }
            return {
                dias,
                recorde: Math.max(parseInt(cfg.recorde_dias_sem_acidente || 0, 10), dias),
                meta: parseFloat(cfg.meta_conformidade_pct || 95)
            };
        });
        diasSemAcidente = Math.min(...placares.map(p => p.dias));
        recorde = Math.max(...placares.map(p => p.recorde));
        metaConformidade = placares[0].meta;
    }

    const mapColab = {};
    d.colabsAtivos.forEach(c => { mapColab[String(c.id)] = c; });
    const mapTipo = {};
    d.ssmaTipos.forEach(t => { mapTipo[String(t.id)] = t; });

    let docsVencidos = 0;
    let docsVencendo = 0;
    const inaptosSet = new Set();
    const inaptosPorColab = {};
    const docsVencidosLista = [];
    const docsVencendoLista = [];
    const catMap = {
        SAUDE: { label: 'Saúde (ASO)', ok: 0, warn: 0, danger: 0 },
        TREINAMENTO: { label: 'Treinamentos (NRs)', ok: 0, warn: 0, danger: 0 },
        HABILITACAO: { label: 'Habilitação', ok: 0, warn: 0, danger: 0 },
        INTEGRACAO: { label: 'Integração', ok: 0, warn: 0, danger: 0 }
    };

    d.ssmaDocs.forEach(doc => {
        if (doc.status_manual === 'DISPENSADO' || doc.status_manual === 'EM_RENOVACAO') return;
        const colabObj = mapColab[String(doc.colaborador_id)];
        if (!colabObj) return;
        const tipo = mapTipo[String(doc.tipo_documento_id)] || { nome: 'Documento', categoria: 'TREINAMENTO', dias_alerta: 30, obrigatorio_bloqueio: true };
        if (!doc.data_vencimento) return;

        const dtVenc = new Date(String(doc.data_vencimento).slice(0, 10) + 'T00:00:00');
        const diff = Math.ceil((dtVenc - hoje) / 86400000);
        const alerta = parseInt(tipo.dias_alerta || 30, 10);
        const catKey = catMap[tipo.categoria] ? tipo.categoria : 'TREINAMENTO';
        const docNome = tipo.nome || tipo.sigla || doc.nome_documento || 'Documento SSMA';

        const registroDoc = {
            colabId: String(doc.colaborador_id),
            colabNome: colabObj.nome || 'Colaborador',
            colabFuncao: colabObj.funcao || colabObj.cargo || '',
            docNome,
            categoria: catMap[catKey].label,
            dataVencimento: String(doc.data_vencimento).slice(0, 10),
            diffDias: diff,
            bloqueia: tipo.obrigatorio_bloqueio !== false
        };

        if (diff < 0) {
            docsVencidos++;
            catMap[catKey].danger++;
            docsVencidosLista.push(registroDoc);
            if (tipo.obrigatorio_bloqueio !== false) {
                const cid = String(doc.colaborador_id);
                inaptosSet.add(cid);
                if (!inaptosPorColab[cid]) {
                    inaptosPorColab[cid] = {
                        nome: registroDoc.colabNome,
                        funcao: registroDoc.colabFuncao,
                        pendencias: []
                    };
                }
                inaptosPorColab[cid].pendencias.push(registroDoc);
            }
        } else if (diff <= alerta) {
            docsVencendo++;
            catMap[catKey].warn++;
            docsVencendoLista.push(registroDoc);
        } else {
            catMap[catKey].ok++;
        }
    });

    // Salva detalhes SSMA no cache para os modais clicáveis
    window.rrAcoesCampoCache.ssmaDetalhes = {
        inaptosLista: Object.values(inaptosPorColab).sort((a, b) => b.pendencias.length - a.pendencias.length || a.nome.localeCompare(b.nome)),
        docsVencidosLista: docsVencidosLista.sort((a, b) => a.diffDias - b.diffDias),
        docsVencendoLista: docsVencendoLista.sort((a, b) => a.diffDias - b.diffDias)
    };

    const aptos = Math.max(0, totalAtivos - inaptosSet.size);
    const conformidadePct = totalAtivos > 0 ? ((aptos / totalAtivos) * 100) : 100;

    const desviosAbertosLista = d.ssmaDesvios.filter(x => {
        const st = String(x.status || '').toUpperCase().trim();
        return st !== 'CONCLUIDO' && st !== 'CONCLUÍDO' && st !== 'FECHADO';
    });
    const desviosAbertos = desviosAbertosLista.length;
    window.rrAcoesCampoCache.desviosAbertos = desviosAbertosLista;

    // Visitas ao Campo & Campanhas/DDS no Período
    const visitasCampo = (d.acoesCampo || []).filter(a => a.tipo_registro === 'VISITA_CAMPO');
    const campanhasDds = (d.acoesCampo || []).filter(a => a.tipo_registro !== 'VISITA_CAMPO');
    const idsVisitas = new Set(visitasCampo.map(v => v.id));
    const idsCampanhas = new Set(campanhasDds.map(c => c.id));
    const partVisitas = (d.acoesParticipantes || []).filter(p => idsVisitas.has(p.dds_id)).length;
    const partCampanhas = (d.acoesParticipantes || []).filter(p => idsCampanhas.has(p.dds_id)).length;

    // ==================== 2. CÁLCULOS RH (RESPEITANDO O PERÍODO SELECIONADO) ====================
    let emFerias = 0;
    let feriasVencidas = 0;
    let feriasVencer60 = 0;
    const feriasVencidasLista = [];
    const feriasVencer60Lista = [];

    d.colabsAtivos.forEach(c => {
        const st = String(c.status || '').toLowerCase();
        const feriasColab = d.ferias.filter(f =>
            String(f.colaborador_id) === String(c.id) &&
            ['Concluída', 'Em Gozo', 'Aprovada'].includes(f.status)
        );

        const estaEmGozo = (st === 'férias' || st === 'ferias') || feriasColab.some(f => {
            const ini = String(f.data_inicio || '').slice(0, 10);
            const fim = String(f.data_fim || '').slice(0, 10);
            return f.status === 'Em Gozo' || (f.status === 'Aprovada' && ini <= hojeIso && fim >= hojeIso);
        });
        if (estaEmGozo) emFerias++;

        if (!c.data_admissao) return;
        let aqInicio;
        if (feriasColab.length > 0) {
            const ord = [...feriasColab].sort((a, b) => String(b.periodo_aquisitivo_fim || '').localeCompare(String(a.periodo_aquisitivo_fim || '')));
            if (ord[0].periodo_aquisitivo_fim) {
                aqInicio = new Date(String(ord[0].periodo_aquisitivo_fim).slice(0, 10) + 'T00:00:00');
                aqInicio.setDate(aqInicio.getDate() + 1);
            } else {
                aqInicio = new Date(String(c.data_admissao).slice(0, 10) + 'T00:00:00');
            }
        } else {
            aqInicio = new Date(String(c.data_admissao).slice(0, 10) + 'T00:00:00');
        }

        const aqFim = new Date(aqInicio);
        aqFim.setFullYear(aqFim.getFullYear() + 1);
        aqFim.setDate(aqFim.getDate() - 1);

        const limite = new Date(aqFim);
        limite.setMonth(limite.getMonth() + 11);
        const diasRest = Math.ceil((limite.getTime() - hoje.getTime()) / 86400000);
        const limiteIso = limite.toISOString().slice(0, 10);

        if (diasRest < 0) {
            feriasVencidas++;
            feriasVencidasLista.push({
                nome: c.nome || 'Colaborador',
                funcao: c.funcao || c.cargo || '',
                dataAdmissao: c.data_admissao,
                dataLimite: limiteIso,
                diasRest
            });
        } else if (diasRest <= 60) {
            feriasVencer60++;
            feriasVencer60Lista.push({
                nome: c.nome || 'Colaborador',
                funcao: c.funcao || c.cargo || '',
                dataAdmissao: c.data_admissao,
                dataLimite: limiteIso,
                diasRest
            });
        }
    });

    const turnoverAtual = window.calcularTurnoverPeriodoRR(d.colabsTodos, dataInicio, dataFim);
    const efetivoParaAbs = turnoverAtual.efetivoMedio > 0 ? turnoverAtual.efetivoMedio : totalAtivos;
    const absAtual = window.calcularAbsenteismoPeriodoRR(d.absenteismo, efetivoParaAbs, dataInicio, dataFim);

    // INSS (>= 15 dias) e Retornos Pendentes (> 7 dias) ativos no momento
    const inssListaRaw = (d.absenteismo || []).filter(a =>
        a.tipo_registro === 'ATESTADO' &&
        (Number(a.dias_afastamento || 0) >= 15 || a.afastamento_inss === true) &&
        (a.status_retorno_rh || 'Aguardando RH') !== 'Autorizado'
    );
    const retornosPendentesListaRaw = (d.absenteismo || []).filter(a =>
        a.tipo_registro === 'ATESTADO' &&
        Number(a.dias_afastamento || 0) > 7 &&
        (a.status_retorno_rh || 'Aguardando RH') !== 'Autorizado'
    );

    const enriquecerAbs = (a) => {
        const col = mapColabTodos[String(a.colaborador_id)] || {};
        return {
            ...a,
            _nome: a.colaborador_nome || col.nome || `Colaborador #${a.colaborador_id || '-'}`,
            _funcao: a.colaborador_funcao || col.funcao || col.cargo || 'Não informada',
            _colabKey: String(a.colaborador_id || a.colaborador_nome || col.nome || '')
        };
    };

    const absEnriquecido = (absAtual.registrosMes || []).map(enriquecerAbs)
        .sort((a, b) => String(b.data_inicio || '').localeCompare(String(a.data_inicio || '')));

    // Advertências / Suspensões no Período
    const advertenciasPeriodo = (d.advertencias || []).filter(adv => {
        const dtIso = String(adv.data_ocorrencia || adv.data_aplicacao || adv.data_advertencia || adv.data || adv.created_at || '').slice(0, 10);
        return dtIso && dtIso >= dataInicio && dtIso <= dataFim;
    }).map(adv => {
        const col = mapColabTodos[String(adv.colaborador_id)] || {};
        const tipoRaw = String(adv.tipo_medida || adv.tipo_advertencia || adv.tipo || 'ESCRITA').toUpperCase().trim();
        let tipoNorm = 'ESCRITA';
        if (tipoRaw.includes('VERB')) tipoNorm = 'VERBAL';
        else if (tipoRaw.includes('SUSP')) tipoNorm = 'SUSPENSAO';
        else if (tipoRaw.includes('ESCR')) tipoNorm = 'ESCRITA';

        return {
            ...adv,
            _nome: adv.colaborador_nome || col.nome || `Colaborador #${adv.colaborador_id || '-'}`,
            _funcao: adv.colaborador_funcao || col.funcao || col.cargo || '',
            _dataIso: String(adv.data_ocorrencia || adv.data_aplicacao || adv.data_advertencia || adv.data || adv.created_at || '').slice(0, 10),
            _tipoNorm: tipoNorm,
            _tipoLabel: tipoNorm === 'VERBAL' ? 'Verbal' : (tipoNorm === 'SUSPENSAO' ? 'Suspensão' : 'Escrita'),
            _motivo: adv.motivo || adv.descricao || adv.enquadramento || adv.ocorrencia || 'Motivo não informado',
            _statusAssinatura: adv.status_assinatura || adv.status || 'Pendente'
        };
    }).sort((a, b) => String(b._dataIso).localeCompare(String(a._dataIso)));

    const advContagem = {
        total: advertenciasPeriodo.length,
        verbal: advertenciasPeriodo.filter(x => x._tipoNorm === 'VERBAL').length,
        escrita: advertenciasPeriodo.filter(x => x._tipoNorm === 'ESCRITA').length,
        suspensao: advertenciasPeriodo.filter(x => x._tipoNorm === 'SUSPENSAO').length
    };

    const inssAtivos = inssListaRaw.length;
    const retornosPendentesRH = retornosPendentesListaRaw.length;

    // Salva detalhes no cache para os modais clicáveis de "Pontos de Atenção — Pessoas & RH"
    window.rrAcoesCampoCache.rhDetalhes = {
        absenteismoMes: absEnriquecido,
        inssLista: inssListaRaw.map(enriquecerAbs).sort((a, b) => String(b.data_inicio || '').localeCompare(String(a.data_inicio || ''))),
        retornosPendentesLista: retornosPendentesListaRaw.map(enriquecerAbs).sort((a, b) => String(b.data_inicio || '').localeCompare(String(a.data_inicio || ''))),
        feriasVencidasLista: feriasVencidasLista.sort((a, b) => a.diasRest - b.diasRest),
        feriasVencer60Lista: feriasVencer60Lista.sort((a, b) => a.diasRest - b.diasRest),
        admissoesMes: (turnoverAtual.admissoesLista || []).sort((a, b) => String(b.data_admissao || '').localeCompare(String(a.data_admissao || ''))),
        desligamentosMes: (turnoverAtual.desligamentosLista || []).sort((a, b) => String(b.data_desligamento || '').localeCompare(String(a.data_desligamento || ''))),
        advertenciasPeriodo,
        chaveMes,
        periodoLabel
    };

    const vagasAbertas = (d.vagas || []).filter(v =>
        ['ABERTA', 'EM_SELECAO'].includes(v.status) && ((v.qtd_vagas || 1) - (v.qtd_preenchidas || 0)) > 0
    );
    const totalPosicoesAbertas = vagasAbertas.reduce((acc, v) => acc + Math.max(0, (v.qtd_vagas || 1) - (v.qtd_preenchidas || 0)), 0);
    const impactoMensalVagas = vagasAbertas.reduce((acc, v) => {
        const rest = Math.max(0, (v.qtd_vagas || 1) - (v.qtd_preenchidas || 0));
        return acc + ((parseFloat(v.remuneracao_total_unitaria) || parseFloat(v.salario_base) || 0) * rest);
    }, 0);
    const vagasUrgentes = vagasAbertas.filter(v => v.prioridade === 'URGENTE').length;
    const fmtMoeda = (val) => (parseFloat(val) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

    // ==================== 3. ATUALIZA KPIs SSMA ====================
    window.rrSetText('rrDiasSemAcidente', diasSemAcidente);
    window.rrSetText('rrRecordeAcidente', `${recorde} dias`);
    window.rrSetText('rrConformidadeSSMA', `${conformidadePct.toFixed(1)}%`);
    window.rrSetText('rrMetaConformidade', `${metaConformidade.toFixed(0)}%`);
    window.rrSetText('rrDesviosAbertos', desviosAbertos);

    const elDesviosStrip = document.getElementById('rrDesviosAbertos');
    if (elDesviosStrip) {
        const boxStrip = elDesviosStrip.closest('.rr-safety-mini') || elDesviosStrip;
        boxStrip.style.cursor = 'pointer';
        boxStrip.title = 'Clique para visualizar os desvios em aberto';
        boxStrip.onclick = () => window.abrirModalDesviosAbertosRR();
        elDesviosStrip.style.color = desviosAbertos > 0 ? '#fbbf24' : '#34d399';
    }

    window.rrSetText('rrKpiEquipeApta', `${conformidadePct.toFixed(1)}%`);
    window.rrSetText('rrKpiEquipeAptaSub', `${aptos} de ${totalAtivos} colaboradores aptos`);
    const bApt = document.getElementById('rrKpiEquipeAptaBadge');
    if (bApt) {
        if (conformidadePct >= metaConformidade) { bApt.className = 'rr-pill ok'; bApt.textContent = 'Na Meta'; }
        else if (conformidadePct >= metaConformidade - 5) { bApt.className = 'rr-pill warn'; bApt.textContent = 'Abaixo da Meta'; }
        else { bApt.className = 'rr-pill danger'; bApt.textContent = 'Alerta'; }
    }

    window.rrSetText('rrKpiDocsVencidos', docsVencidos);
    window.rrSetText('rrKpiDocsSub', `${docsVencendo} vencendo no alerta`);
    const bDoc = document.getElementById('rrKpiDocsBadge');
    if (bDoc) {
        if (docsVencidos > 0) { bDoc.className = 'rr-pill danger'; bDoc.textContent = 'Crítico'; }
        else if (docsVencendo > 0) { bDoc.className = 'rr-pill warn'; bDoc.textContent = 'Preventivo'; }
        else { bDoc.className = 'rr-pill ok'; bDoc.textContent = '100% Em Dia'; }
    }

    window.rrSetText('rrKpiVisitasCampo', visitasCampo.length);
    window.rrSetText('rrKpiVisitasCampoSub', `${partVisitas} presentes (${periodoLabel})`);
    const bVis = document.getElementById('rrKpiVisitasCampoBadge');
    if (bVis) {
        bVis.className = `rr-pill ${visitasCampo.length > 0 ? 'ok' : 'warn'}`;
        bVis.textContent = visitasCampo.length > 0 ? 'Ativo' : 'Sem registro';
    }

    window.rrSetText('rrKpiCampanhasDDS', campanhasDds.length);
    window.rrSetText('rrKpiCampanhasDDSSub', `${partCampanhas} colaboradores alcançados`);

    // ==================== 4. ATUALIZA KPIs RH ====================
    window.rrSetText('rrKpiEfetivo', totalAtivos);
    window.rrSetText('rrKpiEfetivoSub', `Em férias agora: ${emFerias}`);

    window.rrSetText('rrKpiTurnover', `${turnoverAtual.taxa.toFixed(1)}%`);
    window.rrSetText('rrKpiTurnoverSub', `Adm: ${turnoverAtual.admissoes} • Desl: ${turnoverAtual.desligamentos}`);
    const bTurn = document.getElementById('rrKpiTurnoverBadge');
    if (bTurn) {
        if (turnoverAtual.taxa > 5) { bTurn.className = 'rr-pill danger'; bTurn.textContent = 'Acima do Ideal'; }
        else if (turnoverAtual.taxa > 3) { bTurn.className = 'rr-pill warn'; bTurn.textContent = 'Atenção'; }
        else { bTurn.className = 'rr-pill ok'; bTurn.textContent = 'Saudável'; }
    }

    window.rrSetText('rrKpiTaxaAbs', `${absAtual.taxa.toFixed(2)}%`);
    window.rrSetText('rrKpiTaxaAbsSub', `${absAtual.totalDiasPerdidos}d • ${absAtual.qtdAtestados} atest. • ${absAtual.qtdFaltas} faltas`);
    const bAbs = document.getElementById('rrKpiTaxaAbsBadge');
    if (bAbs) {
        if (absAtual.taxa > 5) { bAbs.className = 'rr-pill danger'; bAbs.textContent = 'Crítico'; }
        else if (absAtual.taxa > 3) { bAbs.className = 'rr-pill warn'; bAbs.textContent = 'Atenção'; }
        else { bAbs.className = 'rr-pill ok'; bAbs.textContent = 'Controlado'; }
    }

    window.rrSetText('rrKpiInssAtivos', inssAtivos);
    window.rrSetText('rrKpiInssSub', `${retornosPendentesRH} pend. liberação (>7d)`);
    const bInss = document.getElementById('rrKpiInssBadge');
    if (bInss) {
        if (inssAtivos > 0) { bInss.className = 'rr-pill danger'; bInss.textContent = 'INSS Ativo'; }
        else if (retornosPendentesRH > 0) { bInss.className = 'rr-pill warn'; bInss.textContent = 'Acompanhar'; }
        else { bInss.className = 'rr-pill ok'; bInss.textContent = 'Regular'; }
    }

    window.rrSetText('rrKpiFeriasRisco', feriasVencidas);
    window.rrSetText('rrKpiFeriasSub', `${feriasVencidas} vencidas • ${feriasVencer60} a vencer (60d)`);
    const bFer = document.getElementById('rrKpiFeriasBadge');
    if (bFer) {
        if (feriasVencidas > 0) { bFer.className = 'rr-pill danger'; bFer.textContent = 'Risco Trabalhista'; }
        else if (feriasVencer60 > 0) { bFer.className = 'rr-pill warn'; bFer.textContent = 'Programar'; }
        else { bFer.className = 'rr-pill ok'; bFer.textContent = 'Controlado'; }
    }

    window.rrSetText('rrKpiVagasAbertas', totalPosicoesAbertas);
    const elVagasSub = document.getElementById('rrKpiVagasSub');
    if (elVagasSub) {
        elVagasSub.innerHTML = `${vagasAbertas.length} req. • <span class="rr-blur-wrap" onclick="this.classList.toggle('revelado')" title="Clique para mostrar/ocultar"><span class="rr-blur-val">${fmtMoeda(impactoMensalVagas)}/mês</span></span>`;
    }
    const bVag = document.getElementById('rrKpiVagasBadge');
    if (bVag) {
        if (vagasUrgentes > 0) { bVag.className = 'rr-pill danger'; bVag.textContent = `${vagasUrgentes} urgente(s)`; }
        else if (totalPosicoesAbertas > 0) { bVag.className = 'rr-pill info'; bVag.textContent = 'Em seleção'; }
        else { bVag.className = 'rr-pill ok'; bVag.textContent = 'Quadro Completo'; }
    }

    const elImpactoVagas = document.getElementById('rrTotalImpactoVagas');
    if (elImpactoVagas) {
        elImpactoVagas.classList.add('rr-blur-wrap');
        elImpactoVagas.classList.remove('revelado');
        elImpactoVagas.title = 'Clique para mostrar/ocultar impacto';
        elImpactoVagas.onclick = function() { this.classList.toggle('revelado'); };
        elImpactoVagas.innerHTML = `Impacto: <span class="rr-blur-val">${fmtMoeda(impactoMensalVagas)}/mês</span>`;
    }

    // ==================== 5. RENDERIZAÇÕES ====================
    window.renderizarGraficosRHSSMA(d, ano, mes, catMap);
    window.renderizarAbsFuncaoEReincidenciaRR(absEnriquecido, periodoLabel);
    window.renderizarInsightsRHSSMA({
        turnoverAtual,
        absAtual,
        inssAtivos,
        retornosPendentesRH,
        feriasVencidas,
        feriasVencer60,
        advContagem,
        inaptosCount: inaptosSet.size,
        docsVencidos,
        docsVencendo,
        desviosAbertos,
        desviosAbertosLista,
        visitasCount: visitasCampo.length,
        campanhasCount: campanhasDds.length,
        periodoLabel
    });
    window.renderizarAcoesCampoSSMARR(d.acoesCampo || [], d.acoesParticipantes || []);
    window.renderizarVagasExecutivasRR(vagasAbertas, d.centrosCusto || [], fmtMoeda);
};

// ==================== RANKING DE ABSENTEÍSMO POR FUNÇÃO & ALERTA DE REINCIDÊNCIA ====================
window.renderizarAbsFuncaoEReincidenciaRR = function(absEnriquecido, periodoLabel) {
    const esc = window.rrEscHTML;
    const porFuncao = {};
    const porColab = {};
    let totalDias = 0;

    (absEnriquecido || []).forEach(a => {
        const tipo = a._tipo || String(a.tipo_registro || '').toUpperCase();
        if (tipo !== 'ATESTADO' && tipo !== 'FALTA') return;

        const dias = Number(a._diasCalc || 0);
        totalDias += dias;

        const func = String(a._funcao || 'Não informada').trim().toUpperCase();
        if (!porFuncao[func]) porFuncao[func] = { funcao: func, dias: 0, qtd: 0 };
        porFuncao[func].dias += dias;
        porFuncao[func].qtd += 1;

        const cKey = a._colabKey || String(a.colaborador_id || a._nome);
        if (!porColab[cKey]) {
            porColab[cKey] = {
                key: cKey,
                nome: a._nome,
                funcao: a._funcao,
                qtd: 0,
                dias: 0,
                atestados: 0,
                faltas: 0
            };
        }
        porColab[cKey].qtd += 1;
        porColab[cKey].dias += dias;
        if (tipo === 'ATESTADO') porColab[cKey].atestados += 1;
        else if (tipo === 'FALTA') porColab[cKey].faltas += 1;
    });

    window.rrSetText('rrAbsFuncaoSub', `Dias perdidos (atestados + faltas) por função • ${periodoLabel}`);
    window.rrSetText('rrAbsFuncaoBadge', `${totalDias.toFixed(1)}d`);

    const topFuncoes = Object.values(porFuncao)
        .sort((a, b) => b.dias - a.dias)
        .slice(0, 7)
        .reverse();

    window.rrInitChart('absPorFuncao', 'rrChartAbsPorFuncao', {
        tooltip: {
            trigger: 'axis',
            axisPointer: { type: 'shadow' },
            backgroundColor: '#0f172a',
            borderColor: '#334155',
            textStyle: { color: '#f8fafc' },
            formatter: (params) => {
                const p = Array.isArray(params) ? params[0] : params;
                const item = topFuncoes[p.dataIndex];
                if (!item) return `${p.name}: ${p.value}d`;
                return `<strong>${esc(item.funcao)}</strong><br/>Dias perdidos: <strong>${item.dias.toFixed(1)}d</strong><br/>Ocorrências: ${item.qtd}`;
            }
        },
        grid: { left: '3%', right: '16%', top: '8%', bottom: '6%', containLabel: true },
        xAxis: { type: 'value', axisLabel: { color: '#94a3b8', fontSize: 10 }, splitLine: { lineStyle: { color: 'rgba(148,163,184,0.1)', type: 'dashed' } } },
        yAxis: {
            type: 'category',
            data: topFuncoes.length ? topFuncoes.map(f => f.funcao) : ['Sem registros'],
            axisLabel: { color: '#e2e8f0', fontSize: 10, fontWeight: 600 },
            axisLine: { lineStyle: { color: '#334155' } }
        },
        series: [{
            type: 'bar',
            barMaxWidth: 20,
            data: topFuncoes.length ? topFuncoes.map(f => Number(f.dias.toFixed(1))) : [0],
            itemStyle: { color: '#f59e0b', borderRadius: [0, 5, 5, 0] },
            label: { show: true, position: 'right', color: '#f8fafc', fontSize: 10, formatter: p => `${p.value}d` }
        }]
    });

    // Alerta de Reincidência (2+ ocorrências no período) — clique individual por colaborador
    const reincidentes = Object.values(porColab)
        .filter(c => c.qtd >= 2)
        .sort((a, b) => (b.qtd - a.qtd) || (b.dias - a.dias));

    window.rrSetText('rrReincidenciaSub', `Clique no colaborador para ver apenas as ocorrências dele • ${periodoLabel}`);
    const badgeReinc = document.getElementById('rrReincidenciaBadge');
    if (badgeReinc) {
        badgeReinc.className = `rr-pill ${reincidentes.length > 0 ? 'danger' : 'ok'}`;
        badgeReinc.textContent = `${reincidentes.length} reincidente(s)`;
    }

    const elListaReinc = document.getElementById('rrListaReincidenciaAbs');
    if (elListaReinc) {
        if (reincidentes.length === 0) {
            elListaReinc.innerHTML = `
                <div class="rr-insight-item">
                    <div>
                        <strong style="color:#34d399;">Sem Reincidência no Período</strong>
                        <span>Nenhum colaborador apresentou 2 ou mais atestados/faltas em ${esc(periodoLabel)}.</span>
                    </div>
                    <span class="rr-pill ok">0</span>
                </div>
            `;
        } else {
            elListaReinc.innerHTML = reincidentes.map(r => {
                const keyEsc = esc(r.key).replace(/'/g, "\\'");
                return `
                    <div class="rr-insight-item" onclick="window.abrirModalDetalheRHRR('absenteismo', '${keyEsc}')"
                         style="cursor:pointer; border-left:3px solid #ef4444; transition: border-color 0.15s, background 0.15s;"
                         onmouseover="this.style.background='rgba(30,41,59,0.9)';"
                         onmouseout="this.style.background='rgba(15,23,42,0.65)';"
                         title="Clique para ver apenas os atestados e faltas de ${esc(r.nome)}">
                        <div>
                            <strong>${esc(r.nome)}</strong>
                            <span>${esc(r.funcao)} • ${r.atestados} atest. • ${r.faltas} falta(s) • ${r.dias.toFixed(1)}d perdidos</span>
                        </div>
                        <div style="display:flex; align-items:center; gap:8px; flex-shrink:0;">
                            <span class="rr-pill danger">${r.qtd}x</span>
                            <i class="fas fa-chevron-right" style="color:#64748b; font-size:0.7rem;"></i>
                        </div>
                    </div>
                `;
            }).join('');
        }
    }
};

// ==================== MODAL: DRILL-DOWN SSMA (BLOQUEIOS & VENCIMENTOS) ====================
window.garantirModalDetalheSSMARR = function() {
    let el = document.getElementById('modalDetalheSSMAInsightsRR');
    if (el) return el;

    el = document.createElement('div');
    el.id = 'modalDetalheSSMAInsightsRR';
    el.className = 'modal-overlay';
    el.style.cssText = 'display:none; position:fixed; inset:0; background:rgba(0,0,0,0.82); z-index:10026; align-items:center; justify-content:center; padding:16px;';
    el.onclick = (e) => {
        if (e.target === el) window.fecharModalDetalheSSMARR();
    };

    el.innerHTML = `
        <div class="custom-modal" style="background:#1e293b; border:1px solid rgba(148,163,184,0.22); border-radius:14px; width:100%; max-width:880px; padding:24px; max-height:88vh; display:flex; flex-direction:column; gap:14px; box-shadow:0 25px 50px rgba(0,0,0,0.65);">
            <div style="display:flex; justify-content:space-between; align-items:flex-start; border-bottom:1px solid rgba(148,163,184,0.14); padding-bottom:12px; gap:12px;">
                <div>
                    <h3 id="rrSSMAModalTitulo" style="margin:0; color:#f8fafc; font-size:1.14rem; font-weight:800; display:flex; align-items:center; gap:8px;">
                        <i class="fas fa-shield-alt" style="color:#34d399;"></i> Detalhamento SSMA
                    </h3>
                    <p id="rrSSMAModalSub" style="margin:4px 0 0 0; font-size:0.78rem; color:#94a3b8;"></p>
                </div>
                <button type="button" onclick="window.fecharModalDetalheSSMARR()" style="background:none; border:none; color:#94a3b8; font-size:1.5rem; cursor:pointer;">&times;</button>
            </div>
            <div id="rrSSMAModalCorpo" style="overflow-y:auto; flex:1; display:flex; flex-direction:column; gap:10px; padding-right:4px;"></div>
            <div style="display:flex; justify-content:flex-end; border-top:1px solid rgba(148,163,184,0.14); padding-top:12px;">
                <button type="button" class="rr-btn" onclick="window.fecharModalDetalheSSMARR()">Fechar</button>
            </div>
        </div>
    `;

    document.body.appendChild(el);
    return el;
};

window.abrirModalDetalheSSMARR = function(tipo) {
    const modal = window.garantirModalDetalheSSMARR();
    const det = window.rrAcoesCampoCache.ssmaDetalhes || {};
    const elTit = document.getElementById('rrSSMAModalTitulo');
    const elSub = document.getElementById('rrSSMAModalSub');
    const elCorpo = document.getElementById('rrSSMAModalCorpo');
    const esc = window.rrEscHTML;
    const fmtD = window.rrFmtDataBR;

    const vazioHtml = (msg) => `
        <div style="text-align:center; padding:28px 16px; color:#34d399; font-size:0.88rem; background:rgba(16,185,129,0.08); border:1px solid rgba(16,185,129,0.25); border-radius:10px;">
            <i class="fas fa-check-circle" style="font-size:1.5rem; display:block; margin-bottom:8px;"></i>
            ${msg}
        </div>
    `;

    if (tipo === 'inaptos') {
        const lista = det.inaptosLista || [];
        if (elTit) elTit.innerHTML = `<i class="fas fa-user-lock" style="color:#f87171;"></i> Colaboradores com Bloqueio Documental (${lista.length})`;
        if (elSub) elSub.textContent = 'Colaboradores ativos com ASO ou NR obrigatória vencida (impedidos de operar em campo)';

        if (elCorpo) {
            elCorpo.innerHTML = lista.length === 0 ? vazioHtml('100% da equipe ativa está apta e liberada para campo.') : lista.map(c => `
                <div style="background:rgba(15,23,42,0.75); border:1px solid rgba(148,163,184,0.16); border-left:4px solid #ef4444; border-radius:10px; padding:12px 14px; display:flex; flex-direction:column; gap:8px;">
                    <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
                        <div>
                            <strong style="color:#f8fafc; font-size:0.92rem;">${esc(c.nome)}</strong>
                            ${c.funcao ? `<span style="font-size:0.75rem; color:#94a3b8; margin-left:6px;">(${esc(c.funcao)})</span>` : ''}
                        </div>
                        <span class="rr-pill danger">${c.pendencias.length} pendência(s)</span>
                    </div>
                    <div style="display:flex; flex-direction:column; gap:5px;">
                        ${c.pendencias.map(p => `
                            <div style="background:rgba(30,41,59,0.8); border-radius:6px; padding:6px 10px; font-size:0.76rem; display:flex; justify-content:space-between; align-items:center; gap:8px;">
                                <span style="color:#e2e8f0;"><strong>${esc(p.docNome)}</strong> <span style="color:#94a3b8;">(${esc(p.categoria)})</span></span>
                                <span style="color:#fca5a5; font-weight:700;">Venceu em ${fmtD(p.dataVencimento)} (${Math.abs(p.diffDias)}d)</span>
                            </div>
                        `).join('')}
                    </div>
                </div>
            `).join('');
        }
    } else if (tipo === 'vencimentos') {
        const venc = det.docsVencidosLista || [];
        const aVenc = det.docsVencendoLista || [];
        if (elTit) elTit.innerHTML = `<i class="fas fa-file-medical-alt" style="color:#fbbf24;"></i> Vencimentos de ASOs e NRs`;
        if (elSub) elSub.textContent = `${venc.length} documento(s) vencido(s) • ${aVenc.length} entrando na janela de renovação`;

        if (elCorpo) {
            if (venc.length === 0 && aVenc.length === 0) {
                elCorpo.innerHTML = vazioHtml('Todos os ASOs, NRs e habilitações estão em dia.');
            } else {
                const renderDocs = (titulo, lista, cor, isVenc) => lista.length === 0 ? '' : `
                    <div style="font-size:0.76rem; text-transform:uppercase; font-weight:800; color:${cor}; margin-top:4px;">${titulo} (${lista.length})</div>
                    ${lista.map(d => `
                        <div style="background:rgba(15,23,42,0.75); border:1px solid rgba(148,163,184,0.16); border-left:4px solid ${cor}; border-radius:10px; padding:11px 14px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
                            <div>
                                <strong style="color:#f8fafc; font-size:0.9rem;">${esc(d.colabNome)}</strong>
                                ${d.colabFuncao ? `<span style="font-size:0.74rem; color:#94a3b8; margin-left:6px;">(${esc(d.colabFuncao)})</span>` : ''}
                                <div style="font-size:0.76rem; color:#cbd5e1; margin-top:2px;">
                                    ${esc(d.docNome)} <span style="color:#94a3b8;">• ${esc(d.categoria)} • Vencimento: ${fmtD(d.dataVencimento)}</span>
                                </div>
                            </div>
                            <span class="rr-pill ${isVenc ? 'danger' : 'warn'}">
                                ${isVenc ? `${Math.abs(d.diffDias)}d vencido` : `Vence em ${d.diffDias}d`}
                            </span>
                        </div>
                    `).join('')}
                `;
                elCorpo.innerHTML = renderDocs('Documentos Vencidos (Crítico)', venc, '#ef4444', true) +
                    renderDocs('Documentos Vencendo (Preventivo)', aVenc, '#f59e0b', false);
            }
        }
    }

    modal.style.display = 'flex';
};

window.fecharModalDetalheSSMARR = function() {
    const modal = document.getElementById('modalDetalheSSMAInsightsRR');
    if (modal) modal.style.display = 'none';
};

// ==================== MODAL: DETALHAMENTO DOS PONTOS DE ATENÇÃO (PESSOAS & RH) ====================
window.garantirModalDetalheRHRR = function() {
    let el = document.getElementById('modalDetalheRHInsightsRR');
    if (el) return el;

    el = document.createElement('div');
    el.id = 'modalDetalheRHInsightsRR';
    el.className = 'modal-overlay';
    el.style.cssText = 'display:none; position:fixed; inset:0; background:rgba(0,0,0,0.82); z-index:10025; align-items:center; justify-content:center; padding:16px;';
    el.onclick = (e) => {
        if (e.target === el) window.fecharModalDetalheRHRR();
    };

    el.innerHTML = `
        <div class="custom-modal" style="background:#1e293b; border:1px solid rgba(148,163,184,0.22); border-radius:14px; width:100%; max-width:880px; padding:24px; max-height:88vh; display:flex; flex-direction:column; gap:14px; box-shadow:0 25px 50px rgba(0,0,0,0.65);">
            <div style="display:flex; justify-content:space-between; align-items:flex-start; border-bottom:1px solid rgba(148,163,184,0.14); padding-bottom:12px; gap:12px;">
                <div>
                    <h3 id="rrRHModalTitulo" style="margin:0; color:#f8fafc; font-size:1.14rem; font-weight:800; display:flex; align-items:center; gap:8px;">
                        <i class="fas fa-users" style="color:#38bdf8;"></i> Detalhamento RH
                    </h3>
                    <p id="rrRHModalSub" style="margin:4px 0 0 0; font-size:0.78rem; color:#94a3b8;"></p>
                </div>
                <button type="button" onclick="window.fecharModalDetalheRHRR()" style="background:none; border:none; color:#94a3b8; font-size:1.5rem; cursor:pointer;">&times;</button>
            </div>
            <div id="rrRHModalCorpo" style="overflow-y:auto; flex:1; display:flex; flex-direction:column; gap:10px; padding-right:4px;"></div>
            <div style="display:flex; justify-content:flex-end; border-top:1px solid rgba(148,163,184,0.14); padding-top:12px;">
                <button type="button" class="rr-btn" onclick="window.fecharModalDetalheRHRR()">Fechar</button>
            </div>
        </div>
    `;

    document.body.appendChild(el);
    return el;
};

window.abrirModalDetalheRHRR = function(tipo, filtroColabKey = null) {
    const modal = window.garantirModalDetalheRHRR();
    const det = window.rrAcoesCampoCache.rhDetalhes || {};
    const elTit = document.getElementById('rrRHModalTitulo');
    const elSub = document.getElementById('rrRHModalSub');
    const elCorpo = document.getElementById('rrRHModalCorpo');
    const esc = window.rrEscHTML;
    const fmtD = window.rrFmtDataBR;
    const perLbl = det.periodoLabel || det.chaveMes || '';

    const vazioHtml = (msg) => `
        <div style="text-align:center; padding:28px 16px; color:#34d399; font-size:0.88rem; background:rgba(16,185,129,0.08); border:1px solid rgba(16,185,129,0.25); border-radius:10px;">
            <i class="fas fa-check-circle" style="font-size:1.5rem; display:block; margin-bottom:8px;"></i>
            ${msg}
        </div>
    `;

    if (tipo === 'absenteismo') {
        const todos = det.absenteismoMes || [];
        const lista = filtroColabKey
            ? todos.filter(a => String(a._colabKey || a.colaborador_id || a._nome) === String(filtroColabKey))
            : todos;

        if (filtroColabKey && lista.length > 0) {
            const pessoa = lista[0];
            const totalDiasPessoa = lista.reduce((acc, a) => acc + Number(a._diasCalc || 0), 0);
            if (elTit) elTit.innerHTML = `<i class="fas fa-user-clock" style="color:#fbbf24;"></i> ${esc(pessoa._nome)} (${lista.length} ocorrência(s))`;
            if (elSub) elSub.textContent = `${pessoa._funcao || 'Função não informada'} • ${totalDiasPessoa.toFixed(1)} dia(s) perdidos • Período: ${perLbl}`;
        } else {
            if (elTit) elTit.innerHTML = `<i class="fas fa-user-clock" style="color:#fbbf24;"></i> Absenteísmo (${lista.length} registro(s))`;
            if (elSub) elSub.textContent = `Atestados, faltas e licenças registrados no período: ${perLbl}`;
        }

        if (elCorpo) {
            elCorpo.innerHTML = lista.length === 0 ? vazioHtml('Nenhum registro de falta ou atestado no período selecionado.') : lista.map(a => {
                const t = a._tipo || String(a.tipo_registro || '').toUpperCase();
                const cls = t === 'FALTA' ? 'danger' : (t === 'ATESTADO' ? 'warn' : 'info');
                const duracao = Number(a.quantidade_horas) > 0 ? `${a.quantidade_horas}h` : `${a._diasCalc || a.dias_afastamento || 1} dia(s)`;
                const cidMot = [a.cid ? `CID ${a.cid}` : '', a.motivo || ''].filter(Boolean).join(' — ');
                return `
                    <div style="background:rgba(15,23,42,0.75); border:1px solid rgba(148,163,184,0.16); border-left:4px solid ${cls === 'danger' ? '#ef4444' : '#f59e0b'}; border-radius:10px; padding:12px 14px; display:flex; flex-direction:column; gap:6px;">
                        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
                            <div>
                                <strong style="color:#f8fafc; font-size:0.92rem;">${esc(a._nome)}</strong>
                                ${a._funcao ? `<span style="font-size:0.75rem; color:#94a3b8; margin-left:6px;">(${esc(a._funcao)})</span>` : ''}
                            </div>
                            <div style="display:flex; gap:6px; align-items:center;">
                                <span class="rr-pill ${cls}">${esc(t || 'REGISTRO')}</span>
                                <span class="rr-pill info">${esc(duracao)}</span>
                            </div>
                        </div>
                        <div style="font-size:0.78rem; color:#cbd5e1; display:flex; justify-content:space-between; flex-wrap:wrap; gap:8px;">
                            <span><i class="fas fa-calendar-alt" style="color:#38bdf8; margin-right:5px;"></i>Data: <strong>${fmtD(a.data_inicio)}</strong>${a.data_fim && a.data_fim !== a.data_inicio ? ` até ${fmtD(a.data_fim)}` : ''}</span>
                            <span>${cidMot ? esc(cidMot) : 'Motivo não informado'}</span>
                        </div>
                    </div>
                `;
            }).join('');
        }
    } else if (tipo === 'inss') {
        const inss = det.inssLista || [];
        const pend = det.retornosPendentesLista || [];
        if (elTit) elTit.innerHTML = `<i class="fas fa-procedures" style="color:#f87171;"></i> Afastamentos INSS &amp; Retornos Pendentes`;
        if (elSub) elSub.textContent = `${inss.length} afastamento(s) INSS (>=15d) • ${pend.length} atestado(s) >7d aguardando liberação do RH`;

        if (elCorpo) {
            if (inss.length === 0 && pend.length === 0) {
                elCorpo.innerHTML = vazioHtml('Nenhum colaborador afastado pelo INSS ou pendente de liberação do RH.');
            } else {
                const renderBloco = (titulo, lista, cor) => lista.length === 0 ? '' : `
                    <div style="font-size:0.76rem; text-transform:uppercase; font-weight:800; color:${cor}; margin-top:4px;">${titulo} (${lista.length})</div>
                    ${lista.map(a => `
                        <div style="background:rgba(15,23,42,0.75); border:1px solid rgba(148,163,184,0.16); border-left:4px solid ${cor}; border-radius:10px; padding:12px 14px; display:flex; flex-direction:column; gap:6px;">
                            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
                                <div>
                                    <strong style="color:#f8fafc; font-size:0.92rem;">${esc(a._nome)}</strong>
                                    ${a._funcao ? `<span style="font-size:0.75rem; color:#94a3b8; margin-left:6px;">(${esc(a._funcao)})</span>` : ''}
                                </div>
                                <div style="display:flex; gap:6px;">
                                    <span class="rr-pill danger">${a.dias_afastamento || 0} dias</span>
                                    <span class="rr-pill warn">${esc(a.status_retorno_rh || 'Aguardando RH')}</span>
                                </div>
                            </div>
                            <div style="font-size:0.78rem; color:#cbd5e1; display:flex; justify-content:space-between; flex-wrap:wrap; gap:8px;">
                                <span>Início: <strong>${fmtD(a.data_inicio)}</strong></span>
                                <span>${esc([a.cid ? `CID ${a.cid}` : '', a.motivo || ''].filter(Boolean).join(' — ') || 'Motivo não informado')}</span>
                            </div>
                        </div>
                    `).join('')}
                `;
                elCorpo.innerHTML = renderBloco('Afastados pelo INSS (>= 15 dias)', inss, '#ef4444') +
                    renderBloco('Retornos Pendentes de Liberação RH (> 7 dias)', pend, '#f59e0b');
            }
        }
    } else if (tipo === 'ferias') {
        const venc = det.feriasVencidasLista || [];
        const aVenc = det.feriasVencer60Lista || [];
        if (elTit) elTit.innerHTML = `<i class="fas fa-umbrella-beach" style="color:#f87171;"></i> Passivo de Férias`;
        if (elSub) elSub.textContent = `${venc.length} colaborador(es) com férias vencidas • ${aVenc.length} a vencer nos próximos 60 dias`;

        if (elCorpo) {
            if (venc.length === 0 && aVenc.length === 0) {
                elCorpo.innerHTML = vazioHtml('Nenhuma férias vencida ou próxima do vencimento nos próximos 60 dias.');
            } else {
                const renderFerias = (titulo, lista, cor, isVenc) => lista.length === 0 ? '' : `
                    <div style="font-size:0.76rem; text-transform:uppercase; font-weight:800; color:${cor}; margin-top:4px;">${titulo} (${lista.length})</div>
                    ${lista.map(f => `
                        <div style="background:rgba(15,23,42,0.75); border:1px solid rgba(148,163,184,0.16); border-left:4px solid ${cor}; border-radius:10px; padding:12px 14px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
                            <div>
                                <strong style="color:#f8fafc; font-size:0.92rem;">${esc(f.nome)}</strong>
                                ${f.funcao ? `<span style="font-size:0.75rem; color:#94a3b8; margin-left:6px;">(${esc(f.funcao)})</span>` : ''}
                                <div style="font-size:0.76rem; color:#94a3b8; margin-top:3px;">
                                    Admissão: ${fmtD(f.dataAdmissao)} • Limite concessivo: <strong style="color:#e2e8f0;">${fmtD(f.dataLimite)}</strong>
                                </div>
                            </div>
                            <span class="rr-pill ${isVenc ? 'danger' : 'warn'}">
                                ${isVenc ? `${Math.abs(f.diasRest)}d vencida` : `Faltam ${f.diasRest}d`}
                            </span>
                        </div>
                    `).join('')}
                `;
                elCorpo.innerHTML = renderFerias('Férias Vencidas (Risco Trabalhista)', venc, '#ef4444', true) +
                    renderFerias('Férias a Vencer (Próximos 60 dias)', aVenc, '#f59e0b', false);
            }
        }
    } else if (tipo === 'turnover') {
        const adms = det.admissoesMes || [];
        const desls = det.desligamentosMes || [];
        if (elTit) elTit.innerHTML = `<i class="fas fa-exchange-alt" style="color:#38bdf8;"></i> Movimentações de Turnover`;
        if (elSub) elSub.textContent = `${adms.length} admissão(ões) • ${desls.length} desligamento(s) no período: ${perLbl}`;

        if (elCorpo) {
            if (adms.length === 0 && desls.length === 0) {
                elCorpo.innerHTML = vazioHtml('Nenhuma admissão ou desligamento registrado no período selecionado.');
            } else {
                const blocoAdm = adms.length === 0 ? '' : `
                    <div style="font-size:0.76rem; text-transform:uppercase; font-weight:800; color:#34d399; margin-top:4px;">Admissões no Período (${adms.length})</div>
                    ${adms.map(c => `
                        <div style="background:rgba(15,23,42,0.75); border:1px solid rgba(148,163,184,0.16); border-left:4px solid #10b981; border-radius:10px; padding:11px 14px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
                            <div>
                                <strong style="color:#f8fafc; font-size:0.9rem;">${esc(c.nome)}</strong>
                                <div style="font-size:0.76rem; color:#94a3b8; margin-top:2px;">${esc(c.funcao || c.cargo || 'Função não informada')}</div>
                            </div>
                            <span class="rr-pill ok">Admissão: ${fmtD(c.data_admissao)}</span>
                        </div>
                    `).join('')}
                `;
                const blocoDesl = desls.length === 0 ? '' : `
                    <div style="font-size:0.76rem; text-transform:uppercase; font-weight:800; color:#f87171; margin-top:6px;">Desligamentos no Período (${desls.length})</div>
                    ${desls.map(c => `
                        <div style="background:rgba(15,23,42,0.75); border:1px solid rgba(148,163,184,0.16); border-left:4px solid #ef4444; border-radius:10px; padding:11px 14px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
                            <div>
                                <strong style="color:#f8fafc; font-size:0.9rem;">${esc(c.nome)}</strong>
                                <div style="font-size:0.76rem; color:#94a3b8; margin-top:2px;">
                                    ${esc(c.funcao || c.cargo || 'Função não informada')} • Motivo: <strong style="color:#fca5a5;">${esc(c.motivo_desligamento || c.tipo_desligamento || 'Não informado')}</strong>
                                </div>
                            </div>
                            <span class="rr-pill danger">Saída: ${fmtD(c.data_desligamento)}</span>
                        </div>
                    `).join('')}
                `;
                elCorpo.innerHTML = blocoAdm + blocoDesl;
            }
        }
    } else if (tipo === 'advertencias') {
        const lista = det.advertenciasPeriodo || [];
        if (elTit) elTit.innerHTML = `<i class="fas fa-gavel" style="color:#fbbf24;"></i> Advertências &amp; Suspensões (${lista.length})`;
        if (elSub) elSub.textContent = `Medidas disciplinares aplicadas no período: ${perLbl}`;

        if (elCorpo) {
            elCorpo.innerHTML = lista.length === 0 ? vazioHtml('Nenhuma advertência ou suspensão registrada no período selecionado.') : lista.map(adv => {
                const tipoCls = adv._tipoNorm === 'SUSPENSAO' ? 'danger' : (adv._tipoNorm === 'ESCRITA' ? 'warn' : 'info');
                const stUp = String(adv._statusAssinatura || '').toUpperCase();
                const stCls = (stUp.includes('ASSINAD') || stUp.includes('CONCLU')) ? 'ok' : 'warn';
                return `
                    <div style="background:rgba(15,23,42,0.75); border:1px solid rgba(148,163,184,0.16); border-left:4px solid ${tipoCls === 'danger' ? '#ef4444' : '#f59e0b'}; border-radius:10px; padding:12px 14px; display:flex; flex-direction:column; gap:6px;">
                        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
                            <div>
                                <strong style="color:#f8fafc; font-size:0.92rem;">${esc(adv._nome)}</strong>
                                ${adv._funcao ? `<span style="font-size:0.75rem; color:#94a3b8; margin-left:6px;">(${esc(adv._funcao)})</span>` : ''}
                            </div>
                            <div style="display:flex; gap:6px; align-items:center;">
                                <span class="rr-pill ${tipoCls}">${esc(adv._tipoLabel)}</span>
                                <span class="rr-pill ${stCls}">${esc(adv._statusAssinatura)}</span>
                            </div>
                        </div>
                        <div style="font-size:0.8rem; color:#e2e8f0; background:rgba(30,41,59,0.75); padding:7px 10px; border-radius:6px; line-height:1.4;">
                            ${esc(adv._motivo)}
                        </div>
                        <div style="font-size:0.74rem; color:#94a3b8;">
                            <i class="fas fa-calendar-alt" style="color:#38bdf8; margin-right:5px;"></i>Data: <strong>${fmtD(adv._dataIso)}</strong>
                        </div>
                    </div>
                `;
            }).join('');
        }
    }

    modal.style.display = 'flex';
};

window.fecharModalDetalheRHRR = function() {
    const modal = document.getElementById('modalDetalheRHInsightsRR');
    if (modal) modal.style.display = 'none';
};

// ==================== GALERIA DE AÇÕES DE CAMPO & MODAL ====================
window.renderizarAcoesCampoSSMARR = function(acoes, participantes) {
    const container = document.getElementById('rrListaAcoesCampoSSMA');
    window.rrSetText('rrBadgeTotalAcoesCampo', `${acoes.length} ação(ões) no período`);
    if (!container) return;

    if (!acoes || acoes.length === 0) {
        container.innerHTML = `
            <div style="grid-column: 1 / -1; text-align:center; padding:24px; color:#94a3b8; font-size:0.84rem; background:rgba(15,23,42,0.5); border-radius:10px; border:1px dashed rgba(148,163,184,0.2);">
                Nenhuma visita ao campo, campanha ou DDS registrado no período selecionado.
            </div>
        `;
        return;
    }

    const labelTipo = {
        VISITA_CAMPO: 'Visita de Campo',
        CAMPANHA: 'Campanha',
        DDS: 'DDS',
        BLITZ: 'Blitz Educativa'
    };

    const fmtData = (d) => d ? String(d).slice(0, 10).split('-').reverse().join('/') : '-';

    container.innerHTML = acoes.map(a => {
        const fotos = Array.isArray(a.fotos_urls) ? a.fotos_urls : [];
        const primeiraFoto = fotos.length > 0 ? (typeof fotos[0] === 'string' ? fotos[0] : fotos[0].url) : null;
        const qtdPart = participantes.filter(p => p.dds_id === a.id).length;
        const tipoTxt = labelTipo[a.tipo_registro] || 'DDS';
        const desc = a.conteudo_resumo || 'Sem descrição detalhada.';

        return `
            <div class="rr-acao-card" onclick="window.abrirModalAcaoCampoRR(${a.id})">
                <div class="rr-acao-thumb">
                    ${primeiraFoto
                        ? `<img src="${primeiraFoto}" alt="${window.rrEscHTML(a.tema)}" loading="lazy">`
                        : `<i class="fas fa-hard-hat"></i>`}
                    <span class="rr-acao-thumb-badge">${tipoTxt}</span>
                    ${fotos.length > 0 ? `<span class="rr-acao-thumb-count"><i class="fas fa-camera"></i> ${fotos.length}</span>` : ''}
                </div>
                <div class="rr-acao-body">
                    <div class="rr-acao-title">${window.rrEscHTML(a.tema)}</div>
                    <div class="rr-acao-desc">${window.rrEscHTML(desc)}</div>
                    <div class="rr-acao-meta">
                        <span><i class="fas fa-map-marker-alt" style="color:#38bdf8; margin-right:4px;"></i>${window.rrEscHTML(a.local_frente || '-')}</span>
                        <span>${fmtData(a.data_dds)} • <strong>${qtdPart}</strong> pres.</span>
                    </div>
                </div>
            </div>
        `;
    }).join('');
};

window.abrirModalAcaoCampoRR = function(id) {
    const acao = (window.rrAcoesCampoCache.registros || []).find(a => String(a.id) === String(id));
    if (!acao) return;

    const parts = (window.rrAcoesCampoCache.participantes || []).filter(p => p.dds_id === acao.id);
    const fotos = (Array.isArray(acao.fotos_urls) ? acao.fotos_urls : [])
        .map(f => (typeof f === 'string' ? f : f?.url))
        .filter(Boolean);
    const dataBr = acao.data_dds ? String(acao.data_dds).slice(0, 10).split('-').reverse().join('/') : '-';

    window.rrAcoesCampoCache.lightboxFotos = fotos;
    window.rrAcoesCampoCache.lightboxIndex = 0;

    const labelTipo = {
        VISITA_CAMPO: 'Visita de Campo',
        CAMPANHA: 'Campanha de Segurança',
        DDS: 'DDS',
        BLITZ: 'Blitz Educativa'
    };

    document.getElementById('rrAcaoModalBadges').innerHTML = `
        <span class="rr-pill ok">${labelTipo[acao.tipo_registro] || 'DDS'}</span>
        <span class="rr-pill info">${window.rrEscHTML((acao.categoria || 'SEGURANCA').replace('_', ' '))}</span>
        <span class="rr-pill warn">${parts.length} presente(s)</span>
    `;
    document.getElementById('rrAcaoModalTitulo').textContent = acao.tema || 'Registro de Campo';
    document.getElementById('rrAcaoModalMeta').textContent =
        `Data: ${dataBr} (${acao.turno || '-'}) • Local: ${acao.local_frente || '-'} • Responsável: ${acao.instrutor || '-'}`;

    const fotosHtml = fotos.length > 0 ? `
        <div>
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
                <span style="font-size:0.74rem; text-transform:uppercase; color:#94a3b8; font-weight:700;">Registro Fotográfico (${fotos.length})</span>
                <span style="font-size:0.72rem; color:#38bdf8;"><i class="fas fa-search-plus" style="margin-right:4px;"></i>Clique na foto para ampliar</span>
            </div>
            <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(${fotos.length === 1 ? '320px' : '220px'}, 1fr)); gap:12px;">
                ${fotos.map((url, idx) => `
                    <div onclick="window.abrirLightboxFotoAcaoRR(${idx})"
                         title="Clique para ampliar a foto inteira"
                         style="position:relative; border-radius:10px; overflow:hidden; border:1px solid #334155; background:#0b1120; cursor:zoom-in; display:flex; align-items:center; justify-content:center; min-height:220px;">
                        <img src="${url}" style="width:100%; max-height:${fotos.length === 1 ? '380px' : '260px'}; object-fit:contain; display:block;" alt="Foto da ação">
                        <span style="position:absolute; bottom:8px; right:8px; background:rgba(15,23,42,0.85); color:#f8fafc; border:1px solid rgba(148,163,184,0.28); border-radius:6px; padding:4px 8px; font-size:0.7rem; font-weight:600; display:inline-flex; align-items:center; gap:5px;">
                            <i class="fas fa-expand"></i> Ampliar
                        </span>
                    </div>
                `).join('')}
            </div>
        </div>
    ` : '';

    const boxTexto = (titulo, texto, cor) => texto ? `
        <div style="background:rgba(15,23,42,0.7); border:1px solid rgba(148,163,184,0.14); border-left:3px solid ${cor}; border-radius:8px; padding:12px;">
            <div style="font-size:0.72rem; text-transform:uppercase; color:${cor}; font-weight:700; margin-bottom:5px;">${titulo}</div>
            <div style="font-size:0.85rem; color:#e2e8f0; line-height:1.5; white-space:pre-line;">${window.rrEscHTML(texto)}</div>
        </div>
    ` : '';

    const partsHtml = `
        <div style="background:rgba(15,23,42,0.7); border:1px solid rgba(148,163,184,0.14); border-radius:8px; padding:12px;">
            <div style="font-size:0.72rem; text-transform:uppercase; color:#94a3b8; font-weight:700; margin-bottom:8px;">Colaboradores Presentes (${parts.length})</div>
            ${parts.length === 0
                ? '<div style="font-size:0.8rem; color:#64748b;">Nenhum colaborador vinculado.</div>'
                : `<div style="display:flex; flex-wrap:wrap; gap:6px;">
                    ${parts.map(p => `<span class="rr-pill info" style="padding:4px 9px;">${window.rrEscHTML(p.colaborador_nome)}${p.colaborador_funcao ? ' (' + window.rrEscHTML(p.colaborador_funcao) + ')' : ''}</span>`).join('')}
                   </div>`}
        </div>
    `;

    document.getElementById('rrAcaoModalCorpo').innerHTML =
        fotosHtml +
        boxTexto('O que foi feito / Atividades Realizadas', acao.conteudo_resumo || 'Não informado.', '#38bdf8') +
        boxTexto('Pontos Positivos Observados', acao.pontos_positivos, '#10b981') +
        boxTexto('Desvios / Ações Corretivas', acao.desvios_observados, '#f59e0b') +
        partsHtml;

    document.getElementById('modalDetalheAcaoCampoRR').style.display = 'flex';
};

window.fecharModalAcaoCampoRR = function() {
    document.getElementById('modalDetalheAcaoCampoRR').style.display = 'none';
};

// ==================== LIGHTBOX: VISUALIZAR FOTO INTEIRA EM JANELA AMPLIADA ====================
window.garantirLightboxFotoRR = function() {
    let el = document.getElementById('modalLightboxFotoRR');
    if (el) return el;

    el = document.createElement('div');
    el.id = 'modalLightboxFotoRR';
    el.style.cssText = 'display:none; position:fixed; inset:0; background:rgba(2,6,23,0.92); z-index:10050; align-items:center; justify-content:center; padding:20px; backdrop-filter:blur(4px);';
    el.onclick = (e) => {
        if (e.target === el) window.fecharLightboxFotoAcaoRR();
    };

    el.innerHTML = `
        <div style="background:#0f172a; border:1px solid rgba(148,163,184,0.28); border-radius:14px; width:min(94vw, 1240px); max-height:92vh; display:flex; flex-direction:column; overflow:hidden; box-shadow:0 30px 70px rgba(0,0,0,0.75);">
            <div style="display:flex; justify-content:space-between; align-items:center; padding:12px 18px; border-bottom:1px solid rgba(148,163,184,0.14); background:#1e293b;">
                <div style="display:flex; align-items:center; gap:10px;">
                    <i class="fas fa-image" style="color:#38bdf8;"></i>
                    <strong id="rrLightboxContador" style="color:#f8fafc; font-size:0.9rem;">Foto 1 de 1</strong>
                </div>
                <div style="display:flex; align-items:center; gap:8px;">
                    <a id="rrLightboxAbrirNovaAba" href="#" target="_blank" rel="noopener" class="rr-btn" style="height:32px; padding:0 10px; font-size:0.76rem; text-decoration:none;">
                        <i class="fas fa-external-link-alt"></i> Abrir Original
                    </a>
                    <button type="button" onclick="window.fecharLightboxFotoAcaoRR()" style="background:none; border:none; color:#cbd5e1; font-size:1.55rem; line-height:1; cursor:pointer; padding:0 6px;" title="Fechar (ESC)">&times;</button>
                </div>
            </div>
            <div style="position:relative; flex:1; display:flex; align-items:center; justify-content:center; background:#020617; padding:14px; min-height:360px; overflow:hidden;">
                <button id="rrLightboxPrev" type="button" onclick="window.navegarLightboxFotoRR(-1)"
                        style="display:none; position:absolute; left:14px; top:50%; transform:translateY(-50%); width:42px; height:42px; border-radius:999px; border:1px solid rgba(148,163,184,0.3); background:rgba(15,23,42,0.85); color:#f8fafc; font-size:1rem; cursor:pointer; z-index:2;"
                        title="Foto anterior">
                    <i class="fas fa-chevron-left"></i>
                </button>
                <img id="rrLightboxImg" src="" alt="Foto ampliada"
                     style="max-width:100%; max-height:78vh; width:auto; height:auto; object-fit:contain; border-radius:8px; display:block;">
                <button id="rrLightboxNext" type="button" onclick="window.navegarLightboxFotoRR(1)"
                        style="display:none; position:absolute; right:14px; top:50%; transform:translateY(-50%); width:42px; height:42px; border-radius:999px; border:1px solid rgba(148,163,184,0.3); background:rgba(15,23,42,0.85); color:#f8fafc; font-size:1rem; cursor:pointer; z-index:2;"
                        title="Próxima foto">
                    <i class="fas fa-chevron-right"></i>
                </button>
            </div>
        </div>
    `;

    document.body.appendChild(el);

    if (!window._rrLightboxKeyBound) {
        window._rrLightboxKeyBound = true;
        document.addEventListener('keydown', (ev) => {
            const lb = document.getElementById('modalLightboxFotoRR');
            if (!lb || lb.style.display === 'none') return;
            if (ev.key === 'Escape') window.fecharLightboxFotoAcaoRR();
            else if (ev.key === 'ArrowLeft') window.navegarLightboxFotoRR(-1);
            else if (ev.key === 'ArrowRight') window.navegarLightboxFotoRR(1);
        });
    }

    return el;
};

window.abrirLightboxFotoAcaoRR = function(index) {
    const fotos = window.rrAcoesCampoCache.lightboxFotos || [];
    if (!fotos.length) return;

    const idx = Math.max(0, Math.min(index || 0, fotos.length - 1));
    window.rrAcoesCampoCache.lightboxIndex = idx;

    const modal = window.garantirLightboxFotoRR();
    const img = document.getElementById('rrLightboxImg');
    const cont = document.getElementById('rrLightboxContador');
    const link = document.getElementById('rrLightboxAbrirNovaAba');
    const btnPrev = document.getElementById('rrLightboxPrev');
    const btnNext = document.getElementById('rrLightboxNext');

    if (img) img.src = fotos[idx];
    if (cont) cont.textContent = `Foto ${idx + 1} de ${fotos.length}`;
    if (link) link.href = fotos[idx];
    if (btnPrev) btnPrev.style.display = fotos.length > 1 ? 'inline-flex' : 'none';
    if (btnNext) btnNext.style.display = fotos.length > 1 ? 'inline-flex' : 'none';
    if (btnPrev) { btnPrev.style.alignItems = 'center'; btnPrev.style.justifyContent = 'center'; }
    if (btnNext) { btnNext.style.alignItems = 'center'; btnNext.style.justifyContent = 'center'; }

    modal.style.display = 'flex';
};

window.navegarLightboxFotoRR = function(delta) {
    const fotos = window.rrAcoesCampoCache.lightboxFotos || [];
    if (fotos.length <= 1) return;
    const novoIdx = (window.rrAcoesCampoCache.lightboxIndex + delta + fotos.length) % fotos.length;
    window.abrirLightboxFotoAcaoRR(novoIdx);
};

window.fecharLightboxFotoAcaoRR = function() {
    const modal = document.getElementById('modalLightboxFotoRR');
    if (modal) modal.style.display = 'none';
};

// ==================== MODAL: DESVIOS DE SEGURANÇA EM ABERTO (SSMA) ====================
window.garantirModalDesviosAbertosRR = function() {
    let el = document.getElementById('modalDesviosAbertosSSMARR');
    if (el) return el;

    el = document.createElement('div');
    el.id = 'modalDesviosAbertosSSMARR';
    el.className = 'modal-overlay';
    el.style.cssText = 'display:none; position:fixed; inset:0; background:rgba(0,0,0,0.82); z-index:10020; align-items:center; justify-content:center; padding:16px;';
    el.onclick = (e) => {
        if (e.target === el) window.fecharModalDesviosAbertosRR();
    };

    el.innerHTML = `
        <div class="custom-modal" style="background:#1e293b; border:1px solid rgba(148,163,184,0.22); border-radius:14px; width:100%; max-width:860px; padding:24px; max-height:88vh; display:flex; flex-direction:column; gap:14px; box-shadow:0 25px 50px rgba(0,0,0,0.65);">
            <div style="display:flex; justify-content:space-between; align-items:flex-start; border-bottom:1px solid rgba(148,163,184,0.14); padding-bottom:12px; gap:12px;">
                <div>
                    <h3 style="margin:0; color:#f8fafc; font-size:1.12rem; font-weight:800; display:flex; align-items:center; gap:8px;">
                        <i class="fas fa-exclamation-triangle" style="color:#fbbf24;"></i>
                        <span id="rrDesviosModalTitulo">Desvios de Segurança em Aberto</span>
                    </h3>
                    <p style="margin:4px 0 0 0; font-size:0.78rem; color:#94a3b8;">Ocorrências registradas no SSMA aguardando tratativa ou encerramento</p>
                </div>
                <button type="button" onclick="window.fecharModalDesviosAbertosRR()" style="background:none; border:none; color:#94a3b8; font-size:1.5rem; cursor:pointer;">&times;</button>
            </div>
            <div id="rrDesviosModalCorpo" style="overflow-y:auto; flex:1; display:flex; flex-direction:column; gap:10px; padding-right:4px;"></div>
            <div style="display:flex; justify-content:flex-end; border-top:1px solid rgba(148,163,184,0.14); padding-top:12px;">
                <button type="button" class="rr-btn" onclick="window.fecharModalDesviosAbertosRR()">Fechar</button>
            </div>
        </div>
    `;

    document.body.appendChild(el);
    return el;
};

window.rrExtrairInfoDesvio = function(item) {
    const titulo = item.titulo || item.tipo_ocorrencia || item.tipo || item.categoria || item.classificacao || `Desvio #${item.id}`;
    const descricao = item.descricao || item.detalhes || item.observacoes || item.relato || '';
    const local = item.local_ocorrencia || item.local_frente || item.local || item.setor || '';
    const responsavel = item.responsavel_acao || item.responsavel || item.reportado_por || item.colaborador_nome || '';
    const dataOcor = item.data_ocorrencia || item.data_registro || item.data || item.created_at || '';
    const prazo = item.prazo_acao || item.data_prazo || item.prazo || '';
    const plano = item.acao_corretiva || item.plano_acao || item.tratativa || '';
    const gravidade = String(item.gravidade || item.risco || 'MEDIA').toUpperCase();
    const status = String(item.status || 'ABERTO').replace(/_/g, ' ');

    const gravCls = (gravidade.includes('CRIT') || gravidade.includes('ALTA') || gravidade.includes('GRAVE'))
        ? 'danger'
        : (gravidade.includes('MED') || gravidade.includes('MOD') ? 'warn' : 'info');

    return { titulo, descricao, local, responsavel, dataOcor, prazo, plano, gravidade, status, gravCls };
};

window.abrirModalDesviosAbertosRR = function() {
    const modal = window.garantirModalDesviosAbertosRR();
    const lista = window.rrAcoesCampoCache.desviosAbertos || [];
    const tituloEl = document.getElementById('rrDesviosModalTitulo');
    const corpoEl = document.getElementById('rrDesviosModalCorpo');

    if (tituloEl) {
        tituloEl.textContent = `Desvios de Segurança em Aberto (${lista.length})`;
    }

    if (corpoEl) {
        if (lista.length === 0) {
            corpoEl.innerHTML = `
                <div style="text-align:center; padding:28px 16px; color:#34d399; font-size:0.9rem; background:rgba(16,185,129,0.08); border:1px solid rgba(16,185,129,0.25); border-radius:10px;">
                    <i class="fas fa-check-circle" style="font-size:1.6rem; display:block; margin-bottom:8px;"></i>
                    Nenhum desvio de segurança em aberto no momento.
                </div>
            `;
        } else {
            corpoEl.innerHTML = lista.map(item => {
                const d = window.rrExtrairInfoDesvio(item);
                const metaPartes = [];
                if (d.dataOcor) metaPartes.push(`Data: ${window.rrFmtDataBR(d.dataOcor)}`);
                if (d.local) metaPartes.push(`Local: ${window.rrEscHTML(d.local)}`);
                if (d.responsavel) metaPartes.push(`Responsável: ${window.rrEscHTML(d.responsavel)}`);
                if (d.prazo) metaPartes.push(`Prazo: ${window.rrFmtDataBR(d.prazo)}`);

                return `
                    <div style="background:rgba(15,23,42,0.75); border:1px solid rgba(148,163,184,0.16); border-left:4px solid ${d.gravCls === 'danger' ? '#ef4444' : '#f59e0b'}; border-radius:10px; padding:14px; display:flex; flex-direction:column; gap:8px;">
                        <div style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:8px;">
                            <strong style="color:#f8fafc; font-size:0.92rem;">#${item.id} — ${window.rrEscHTML(d.titulo)}</strong>
                            <div style="display:flex; gap:6px; flex-wrap:wrap;">
                                <span class="rr-pill ${d.gravCls}">${window.rrEscHTML(d.gravidade)}</span>
                                <span class="rr-pill warn">${window.rrEscHTML(d.status)}</span>
                            </div>
                        </div>
                        ${d.descricao ? `<div style="font-size:0.83rem; color:#e2e8f0; line-height:1.45; white-space:pre-line;">${window.rrEscHTML(d.descricao)}</div>` : ''}
                        ${d.plano ? `<div style="font-size:0.78rem; color:#cbd5e1; background:rgba(30,41,59,0.85); padding:8px 10px; border-radius:6px; border-left:3px solid #38bdf8;"><strong style="color:#38bdf8;">Plano / Ação:</strong> ${window.rrEscHTML(d.plano)}</div>` : ''}
                        ${metaPartes.length ? `<div style="font-size:0.74rem; color:#94a3b8;">${metaPartes.join(' • ')}</div>` : ''}
                    </div>
                `;
            }).join('');
        }
    }

    modal.style.display = 'flex';
};

window.fecharModalDesviosAbertosRR = function() {
    const modal = document.getElementById('modalDesviosAbertosSSMARR');
    if (modal) modal.style.display = 'none';
};

// ==================== VAGAS EXECUTIVAS (RH) ====================
window.renderizarVagasExecutivasRR = function(vagasAbertas, centrosCusto, fmtMoeda) {
    const container = document.getElementById('rrListaVagasExecutivas');
    if (!container) return;

    if (!vagasAbertas || vagasAbertas.length === 0) {
        container.innerHTML = `
            <div class="rr-insight-item">
                <div>
                    <strong>Quadro Completo</strong>
                    <span>Nenhuma vaga em aberto registrada para o filtro atual.</span>
                </div>
                <span class="rr-pill ok">0 vagas</span>
            </div>
        `;
        return;
    }

    const ccMap = {};
    centrosCusto.forEach(cc => { ccMap[String(cc.id)] = `[${cc.codigo}] ${cc.nome}`; });

    const pesoPrio = { URGENTE: 1, ALTA: 2, NORMAL: 3 };
    const ordenadas = [...vagasAbertas].sort((a, b) => {
        const diffPrio = (pesoPrio[a.prioridade] || 3) - (pesoPrio[b.prioridade] || 3);
        if (diffPrio !== 0) return diffPrio;
        return String(a.data_limite || '9999-12-31').localeCompare(String(b.data_limite || '9999-12-31'));
    });

    container.innerHTML = ordenadas.map(v => {
        const rest = Math.max(0, (v.qtd_vagas || 1) - (v.qtd_preenchidas || 0));
        const unit = parseFloat(v.remuneracao_total_unitaria) || parseFloat(v.salario_base) || 0;
        const impacto = unit * rest;
        const ccTxt = v.centro_custo_id && ccMap[String(v.centro_custo_id)] ? ccMap[String(v.centro_custo_id)] : 'Centro de Custo não vinculado';
        const prazoTxt = v.data_limite ? `Prazo: ${String(v.data_limite).slice(0, 10).split('-').reverse().join('/')}` : 'Sem prazo limite';
        const prioCls = v.prioridade === 'URGENTE' ? 'danger' : (v.prioridade === 'ALTA' ? 'warn' : 'info');

        return `
            <div class="rr-insight-item">
                <div>
                    <strong>${v.titulo} <span style="color:#94a3b8; font-weight:500;">(${v.cargo_nome})</span></strong>
                    <span>${ccTxt} • ${v.motivo_abertura || 'Aumento de Quadro'} • ${prazoTxt}</span>
                </div>
                <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap; justify-content:flex-end;">
                    <span class="rr-pill ${prioCls}">${v.prioridade || 'NORMAL'}</span>
                    <span class="rr-pill info">${rest} pos.</span>
                    <span class="rr-pill ok rr-blur-wrap" onclick="this.classList.toggle('revelado')" title="Clique para mostrar/ocultar valor">
                        <i class="fas fa-eye" style="font-size:0.65rem; opacity:0.8;"></i>
                        <span class="rr-blur-val">${fmtMoeda(impacto)}/mês</span>
                    </span>
                </div>
            </div>
        `;
    }).join('');
};

// ==================== GRÁFICOS ====================
window.renderizarGraficosRHSSMA = function(d, anoRef, mesRef, catMap) {
    const labels6m = [];
    const chaves6m = [];
    const adms6m = [];
    const desls6m = [];
    const taxas6m = [];
    const diasAtest6m = [];
    const diasFaltas6m = [];
    const taxaAbs6m = [];

    for (let i = 5; i >= 0; i--) {
        const dt = new Date(anoRef, mesRef - 1 - i, 1);
        const a = dt.getFullYear();
        const m = dt.getMonth() + 1;
        const chave = `${a}-${String(m).padStart(2, '0')}`;
        labels6m.push(`${String(m).padStart(2, '0')}/${String(a).slice(2)}`);
        chaves6m.push(chave);

        const resTurn = window.calcularTurnoverRR(d.colabsTodos, a, m);
        adms6m.push(resTurn.admissoes);
        desls6m.push(resTurn.desligamentos);
        taxas6m.push(resTurn.taxa);

        const efetivoMes = resTurn.efetivoMedio > 0 ? resTurn.efetivoMedio : d.colabsAtivos.length;
        const resAbs = window.calcularAbsenteismoMesRR(d.absenteismo, efetivoMes, chave);
        diasAtest6m.push(resAbs.diasAtestados);
        diasFaltas6m.push(resAbs.diasFaltas);
        taxaAbs6m.push(resAbs.taxa);
    }

    window.rrInitChart('turnover', 'rrChartTurnover', {
        tooltip: { trigger: 'axis', backgroundColor: '#0f172a', borderColor: '#334155', textStyle: { color: '#f8fafc' } },
        legend: { bottom: 0, textStyle: { color: '#94a3b8', fontSize: 11 } },
        grid: { left: '3%', right: '4%', top: '12%', bottom: '16%', containLabel: true },
        xAxis: { type: 'category', data: labels6m, axisLabel: { color: '#94a3b8' }, axisLine: { lineStyle: { color: '#334155' } } },
        yAxis: [
            { type: 'value', axisLabel: { color: '#94a3b8' }, splitLine: { lineStyle: { color: 'rgba(148,163,184,0.1)', type: 'dashed' } } },
            { type: 'value', axisLabel: { color: '#38bdf8', formatter: '{value}%' }, splitLine: { show: false } }
        ],
        series: [
            { name: 'Admissões', type: 'bar', barMaxWidth: 22, data: adms6m, itemStyle: { color: '#10b981', borderRadius: [4, 4, 0, 0] } },
            { name: 'Desligamentos', type: 'bar', barMaxWidth: 22, data: desls6m, itemStyle: { color: '#ef4444', borderRadius: [4, 4, 0, 0] } },
            {
                name: 'Turnover (%)',
                type: 'line',
                yAxisIndex: 1,
                smooth: true,
                data: taxas6m,
                symbolSize: 7,
                itemStyle: { color: '#38bdf8' },
                lineStyle: { width: 3, color: '#38bdf8' },
                label: { show: true, position: 'top', formatter: '{c}%', color: '#e2e8f0', fontSize: 11, fontWeight: 700 }
            }
        ]
    });

    const inicio12m = new Date(anoRef, mesRef - 12, 1);
    const fimRef = new Date(anoRef, mesRef, 0);
    const freqMotivos = {};
    let totalDesl12m = 0;

    d.colabsTodos.forEach(c => {
        if (!c.data_desligamento) return;
        const dt = new Date(String(c.data_desligamento).slice(0, 10) + 'T00:00:00');
        if (dt >= inicio12m && dt <= fimRef) {
            const motivo = (c.motivo_desligamento || c.tipo_desligamento || 'Não Informado').trim();
            freqMotivos[motivo] = (freqMotivos[motivo] || 0) + 1;
            totalDesl12m++;
        }
    });

    const dataMotivos = Object.entries(freqMotivos)
        .map(([name, value]) => ({ name, value }))
        .sort((a, b) => b.value - a.value);

    window.rrInitChart('motivos', 'rrChartMotivos', {
        title: {
            text: String(totalDesl12m),
            subtext: 'Saídas (12m)',
            left: 'center',
            top: '38%',
            textStyle: { color: '#ffffff', fontSize: 26, fontWeight: 800 },
            subtextStyle: { color: '#94a3b8', fontSize: 11 }
        },
        tooltip: { trigger: 'item', backgroundColor: '#0f172a', borderColor: '#334155', textStyle: { color: '#f8fafc' }, formatter: '{b}: {c} ({d}%)' },
        legend: { bottom: 0, textStyle: { color: '#94a3b8', fontSize: 11 } },
        color: ['#ef4444', '#f59e0b', '#38bdf8', '#818cf8', '#10b981', '#64748b'],
        series: [{
            type: 'pie',
            radius: ['50%', '72%'],
            center: ['50%', '44%'],
            itemStyle: { borderRadius: 6, borderColor: '#1e293b', borderWidth: 3 },
            label: { show: false },
            data: dataMotivos.length > 0 ? dataMotivos : [{ name: 'Sem desligamentos', value: 0 }]
        }]
    });

    // Gráfico Evolução do Absenteísmo (6 Meses): Dias Perdidos (Atestados + Faltas) + Taxa (%)
    window.rrInitChart('atestados', 'rrChartAtestados', {
        tooltip: { trigger: 'axis', backgroundColor: '#0f172a', borderColor: '#334155', textStyle: { color: '#f8fafc' } },
        legend: { bottom: 0, textStyle: { color: '#94a3b8', fontSize: 11 } },
        grid: { left: '3%', right: '4%', top: '14%', bottom: '16%', containLabel: true },
        xAxis: { type: 'category', data: labels6m, axisLabel: { color: '#94a3b8' }, axisLine: { lineStyle: { color: '#334155' } } },
        yAxis: [
            { type: 'value', name: 'Dias', nameTextStyle: { color: '#94a3b8', fontSize: 10 }, axisLabel: { color: '#94a3b8' }, splitLine: { lineStyle: { color: 'rgba(148,163,184,0.1)', type: 'dashed' } } },
            { type: 'value', name: 'Taxa %', nameTextStyle: { color: '#38bdf8', fontSize: 10 }, axisLabel: { color: '#38bdf8', formatter: '{value}%' }, splitLine: { show: false } }
        ],
        series: [
            { name: 'Dias Atestados', type: 'bar', stack: 'abs', barMaxWidth: 26, data: diasAtest6m, itemStyle: { color: '#f59e0b' } },
            { name: 'Dias Faltas', type: 'bar', stack: 'abs', barMaxWidth: 26, data: diasFaltas6m, itemStyle: { color: '#ef4444', borderRadius: [4, 4, 0, 0] } },
            {
                name: 'Taxa Absenteísmo (%)',
                type: 'line',
                yAxisIndex: 1,
                smooth: true,
                data: taxaAbs6m,
                symbolSize: 7,
                itemStyle: { color: '#38bdf8' },
                lineStyle: { width: 3, color: '#38bdf8' },
                label: { show: true, position: 'top', formatter: '{c}%', color: '#e2e8f0', fontSize: 10, fontWeight: 700 }
            }
        ]
    });

    const cats = Object.values(catMap);
    window.rrInitChart('ssmaCat', 'rrChartSSMACategorias', {
        tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, backgroundColor: '#0f172a', borderColor: '#334155', textStyle: { color: '#f8fafc' } },
        legend: { bottom: 0, textStyle: { color: '#94a3b8', fontSize: 11 } },
        grid: { left: '3%', right: '4%', top: '10%', bottom: '16%', containLabel: true },
        xAxis: { type: 'category', data: cats.map(c => c.label), axisLabel: { color: '#cbd5e1', fontSize: 11 }, axisLine: { lineStyle: { color: '#334155' } } },
        yAxis: { type: 'value', axisLabel: { color: '#94a3b8' }, splitLine: { lineStyle: { color: 'rgba(148,163,184,0.1)', type: 'dashed' } } },
        series: [
            { name: 'Em Dia', type: 'bar', stack: 'total', barMaxWidth: 34, itemStyle: { color: '#10b981' }, data: cats.map(c => c.ok) },
            { name: 'Vencendo', type: 'bar', stack: 'total', barMaxWidth: 34, itemStyle: { color: '#f59e0b' }, data: cats.map(c => c.warn) },
            { name: 'Vencido', type: 'bar', stack: 'total', barMaxWidth: 34, itemStyle: { color: '#ef4444' }, data: cats.map(c => c.danger) }
        ]
    });
};

// ==================== INSIGHTS ====================
window.renderizarInsightsRHSSMA = function(m) {
    const elRH = document.getElementById('rrInsightsRH');
    const elSSMA = document.getElementById('rrInsightsSSMA');
    const hoverAttrs = `style="cursor:pointer; transition: border-color 0.15s, background 0.15s;" onmouseover="this.style.borderColor='rgba(56,189,248,0.45)'; this.style.background='rgba(30,41,59,0.9)';" onmouseout="this.style.borderColor='rgba(148,163,184,0.1)'; this.style.background='rgba(15,23,42,0.65)';"`;

    if (elSSMA) {
        const listaDesvios = m.desviosAbertosLista || [];
        const previewDesviosHtml = listaDesvios.length > 0
            ? `
                <div style="margin-top:8px; display:flex; flex-direction:column; gap:6px; width:100%;">
                    ${listaDesvios.slice(0, 3).map(item => {
                        const d = window.rrExtrairInfoDesvio(item);
                        const resumoDesc = d.descricao ? ` — ${d.descricao.length > 75 ? d.descricao.slice(0, 75) + '...' : d.descricao}` : '';
                        return `
                            <div style="background:rgba(30,41,59,0.85); border-left:3px solid ${d.gravCls === 'danger' ? '#ef4444' : '#f59e0b'}; border-radius:6px; padding:6px 9px; font-size:0.74rem; color:#e2e8f0; display:flex; justify-content:space-between; align-items:center; gap:8px;">
                                <span style="color:#e2e8f0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">
                                    <strong style="display:inline; font-size:0.75rem; color:#fbbf24;">${window.rrEscHTML(d.titulo)}</strong>${window.rrEscHTML(resumoDesc)}
                                </span>
                                <span class="rr-pill ${d.gravCls}" style="font-size:0.62rem;">${window.rrEscHTML(d.gravidade)}</span>
                            </div>
                        `;
                    }).join('')}
                    ${listaDesvios.length > 3 ? `<span style="font-size:0.72rem; color:#38bdf8; font-weight:600;">+ ${listaDesvios.length - 3} outro(s) desvio(s) — clique para ver todos</span>` : ''}
                </div>
            `
            : '';

        elSSMA.innerHTML = `
            <div class="rr-insight-item" onclick="window.abrirModalDetalheSSMARR('inaptos')" ${hoverAttrs} title="Clique para ver quem está com bloqueio documental">
                <div>
                    <strong>Colaboradores com Bloqueio Documental</strong>
                    <span>Pendências obrigatórias (ASO/NRs) que impedem liberação em campo.</span>
                </div>
                <div style="display:flex; align-items:center; gap:8px; flex-shrink:0;">
                    <span class="rr-pill ${m.inaptosCount > 0 ? 'danger' : 'ok'}">${m.inaptosCount} inapto(s)</span>
                    <i class="fas fa-chevron-right" style="color:#64748b; font-size:0.7rem;"></i>
                </div>
            </div>
            <div class="rr-insight-item" onclick="window.abrirModalDetalheSSMARR('vencimentos')" ${hoverAttrs} title="Clique para ver todos os ASOs e NRs vencidos e a vencer">
                <div>
                    <strong>Vencimentos de ASOs e NRs</strong>
                    <span>${m.docsVencidos} vencido(s) e ${m.docsVencendo} entrando na janela de renovação.</span>
                </div>
                <div style="display:flex; align-items:center; gap:8px; flex-shrink:0;">
                    <span class="rr-pill ${m.docsVencidos > 0 ? 'danger' : (m.docsVencendo > 0 ? 'warn' : 'ok')}">${m.docsVencidos} crítico(s)</span>
                    <i class="fas fa-chevron-right" style="color:#64748b; font-size:0.7rem;"></i>
                </div>
            </div>
            <div class="rr-insight-item" onclick="window.abrirModalDesviosAbertosRR()"
                 style="cursor:pointer; flex-direction:column; align-items:stretch; border-color:${m.desviosAbertos > 0 ? 'rgba(245,158,11,0.35)' : 'rgba(148,163,184,0.1)'};"
                 title="Clique para ver detalhes completos dos desvios em aberto">
                <div style="display:flex; justify-content:space-between; align-items:center; gap:12px;">
                    <div>
                        <strong>Desvios de Segurança em Aberto</strong>
                        <span>${m.desviosAbertos > 0 ? 'Clique para visualizar todos os detalhes e tratativas.' : 'Nenhuma ocorrência em aberto no momento.'}</span>
                    </div>
                    <span class="rr-pill ${m.desviosAbertos > 0 ? 'warn' : 'ok'}">${m.desviosAbertos} aberto(s)</span>
                </div>
                ${previewDesviosHtml}
            </div>
            <div class="rr-insight-item">
                <div>
                    <strong>Presença da Equipe SSMA em Campo</strong>
                    <span>${m.visitasCount} visita(s) ao campo e ${m.campanhasCount} campanha(s)/DDS (${window.rrEscHTML(m.periodoLabel)}).</span>
                </div>
                <span class="rr-pill ${(m.visitasCount + m.campanhasCount) > 0 ? 'ok' : 'warn'}">${m.visitasCount + m.campanhasCount} ação(ões)</span>
            </div>
        `;
    }

    if (elRH) {
        const abs = m.absAtual;
        const absCls = abs.taxa > 5 ? 'danger' : (abs.taxa > 3 ? 'warn' : 'ok');
        const adv = m.advContagem || { total: 0, verbal: 0, escrita: 0, suspensao: 0 };
        const advCls = adv.suspensao > 0 ? 'danger' : (adv.total > 0 ? 'warn' : 'ok');

        elRH.innerHTML = `
            <div class="rr-insight-item" onclick="window.abrirModalDetalheRHRR('absenteismo')" ${hoverAttrs} title="Clique para ver quem faltou / colocou atestado e as datas">
                <div>
                    <strong>Absenteísmo (${abs.totalDiasPerdidos} dia(s) • ${window.rrEscHTML(m.periodoLabel)})</strong>
                    <span>${abs.qtdAtestados} atestado(s) (${abs.diasAtestados}d) • ${abs.qtdFaltas} falta(s) (${abs.diasFaltas}d) • Principal: ${window.rrEscHTML(abs.topMotivo)}</span>
                </div>
                <div style="display:flex; align-items:center; gap:8px; flex-shrink:0;">
                    <span class="rr-pill ${absCls}">${abs.taxa.toFixed(2)}%</span>
                    <i class="fas fa-chevron-right" style="color:#64748b; font-size:0.7rem;"></i>
                </div>
            </div>
            <div class="rr-insight-item" onclick="window.abrirModalDetalheRHRR('inss')" ${hoverAttrs} title="Clique para ver os colaboradores afastados pelo INSS e retornos pendentes">
                <div>
                    <strong>Afastamentos INSS &amp; Retornos Pendentes</strong>
                    <span>${m.inssAtivos} colaborador(es) pelo INSS (&ge;15d) e ${m.retornosPendentesRH} atestado(s) &gt;7d aguardando liberação do RH.</span>
                </div>
                <div style="display:flex; align-items:center; gap:8px; flex-shrink:0;">
                    <span class="rr-pill ${m.inssAtivos > 0 ? 'danger' : (m.retornosPendentesRH > 0 ? 'warn' : 'ok')}">${m.inssAtivos} INSS</span>
                    <i class="fas fa-chevron-right" style="color:#64748b; font-size:0.7rem;"></i>
                </div>
            </div>
            <div class="rr-insight-item" onclick="window.abrirModalDetalheRHRR('ferias')" ${hoverAttrs} title="Clique para ver quem está com férias vencidas ou a vencer em 60 dias">
                <div>
                    <strong>Passivo de Férias</strong>
                    <span>${m.feriasVencidas > 0 ? `${m.feriasVencidas} colaborador(es) com período concessivo estourado.` : 'Nenhuma férias vencida no momento.'} (${m.feriasVencer60} a vencer em 60d)</span>
                </div>
                <div style="display:flex; align-items:center; gap:8px; flex-shrink:0;">
                    <span class="rr-pill ${m.feriasVencidas > 0 ? 'danger' : (m.feriasVencer60 > 0 ? 'warn' : 'ok')}">${m.feriasVencidas} vencida(s)</span>
                    <i class="fas fa-chevron-right" style="color:#64748b; font-size:0.7rem;"></i>
                </div>
            </div>
            <div class="rr-insight-item" onclick="window.abrirModalDetalheRHRR('turnover')" ${hoverAttrs} title="Clique para ver as admissões e desligamentos do período">
                <div>
                    <strong>Rotatividade (Turnover • ${window.rrEscHTML(m.periodoLabel)})</strong>
                    <span>${m.turnoverAtual.admissoes} admissão(ões) e ${m.turnoverAtual.desligamentos} desligamento(s) registrados.</span>
                </div>
                <div style="display:flex; align-items:center; gap:8px; flex-shrink:0;">
                    <span class="rr-pill ${m.turnoverAtual.taxa > 5 ? 'danger' : 'info'}">${m.turnoverAtual.taxa.toFixed(1)}%</span>
                    <i class="fas fa-chevron-right" style="color:#64748b; font-size:0.7rem;"></i>
                </div>
            </div>
            <div class="rr-insight-item" onclick="window.abrirModalDetalheRHRR('advertencias')" ${hoverAttrs} title="Clique para ver as advertências e suspensões aplicadas no período">
                <div>
                    <strong>Advertências &amp; Suspensões (${window.rrEscHTML(m.periodoLabel)})</strong>
                    <span>Verbal: ${adv.verbal} • Escrita: ${adv.escrita} • Suspensão: ${adv.suspensao}</span>
                </div>
                <div style="display:flex; align-items:center; gap:8px; flex-shrink:0;">
                    <span class="rr-pill ${advCls}">${adv.total} medida(s)</span>
                    <i class="fas fa-chevron-right" style="color:#64748b; font-size:0.7rem;"></i>
                </div>
            </div>
        `;
    }
};