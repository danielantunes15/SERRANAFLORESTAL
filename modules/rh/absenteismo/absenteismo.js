window.listaAbsenteismo = [];
window.listaAbsenteismoFiltrada = [];
window.listaRelatorioFiltrada = [];
window.listaParaSelectColaboradores = [];
window.listaConvocadosExtraBH = [];
window.mapaConflitosAbsenteismo = {};
window.mapaPeriodosConsecutivosAbs = {};
window.graficoEvolucaoAbs = null;
window.graficoCidAbs = null;
window.abaAtualAbsenteismo = 'todos';
window.modoVisualizacaoAbs = 'LISTA';
window.atalhoPeriodoAtualAbs = 'TODOS';
window.filtroAcompanhamentoRH = 'PENDENTES';
window.filtroINSS = 'ATIVOS';
window.datasMultiplasFalta = [];

window.dicionarioCid = {
    "A09": "Diarreia e gastroenterite", "A90": "Dengue [dengue clássico]",
    "B30": "Infecção por vírus (Geral)", "B34": "Doença por vírus, não especificada (Virose)",
    "B34.2": "Infecção por coronavírus (COVID-19)", "F32": "Episódios depressivos",
    "F33": "Transtorno depressivo recorrente", "F41": "Outros transtornos ansiosos",
    "F43": "Reação ao stress grave e adaptação", "G43": "Enxaqueca",
    "H10": "Conjuntivite", "H11": "Outros transtornos da conjuntiva",
    "J00": "Nasofaringite aguda (Resfriado)", "J01": "Sinusite aguda",
    "J02": "Faringite aguda", "J03": "Amigdalite aguda",
    "J04": "Laringite e traqueíte agudas", "J06": "Infecções agudas das vias aéreas",
    "J11": "Influenza (Gripe)", "J20": "Bronquite aguda",
    "K04": "Doenças da polpa dentária (Odontológico)", "K29": "Gastrite e duodenite",
    "K52": "Gastroenterite e colite", "M54": "Dorsalgia (Dor nas costas)",
    "M54.4": "Lumbago com ciática", "M54.5": "Dor lombar baixa",
    "M65": "Sinovite e tenossinovite", "M75": "Lesões do ombro",
    "M79": "Mialgia / Transtornos dos tecidos moles", "N39": "Outros transtornos do trato urinário",
    "O20": "Hemorragia do início da gravidez", "R10": "Dor abdominal e pélvica",
    "R11": "Náusea e vômitos", "R50": "Febre de origem desconhecida",
    "R51": "Cefaleia (Dor de cabeça)", "R52": "Dor, não classificada em outra parte",
    "S62": "Fratura ao nível do punho e da mão", "S93": "Luxação, entorse e distensão",
    "Z02": "Exame para fins administrativos (Ocupacional)", "Z30": "Exame geral e investigação",
    "Z76": "Acompanhamento de Familiar"
};

// =====================================================
// UTILITÁRIOS DE DATA (ISOLADOS), DUPLICIDADES E PERÍODOS CONSECUTIVOS
// =====================================================
function normalizarDataIsoAbs(valor) {
    if (!valor) return '';
    if (valor instanceof Date && !isNaN(valor.getTime())) {
        const ano = valor.getFullYear();
        const mes = String(valor.getMonth() + 1).padStart(2, '0');
        const dia = String(valor.getDate()).padStart(2, '0');
        return `${ano}-${mes}-${dia}`;
    }
    const texto = String(valor).trim();
    const matchIso = texto.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (matchIso) {
        return `${matchIso[1]}-${matchIso[2]}-${matchIso[3]}`;
    }
    const matchBr = texto.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
    if (matchBr) {
        return `${matchBr[3]}-${matchBr[2]}-${matchBr[1]}`;
    }
    return '';
}

function parseDataIsoLocalAbs(dataIso) {
    const iso = normalizarDataIsoAbs(dataIso);
    if (!iso) return null;
    const partes = iso.split('-');
    const ano = parseInt(partes[0], 10);
    const mes = parseInt(partes[1], 10) - 1;
    const dia = parseInt(partes[2], 10);
    if (isNaN(ano) || isNaN(mes) || isNaN(dia)) return null;
    return new Date(ano, mes, dia, 12, 0, 0);
}

function dateParaIsoAbs(dt) {
    if (!dt || !(dt instanceof Date) || isNaN(dt.getTime())) return '';
    const ano = dt.getFullYear();
    const mes = String(dt.getMonth() + 1).padStart(2, '0');
    const dia = String(dt.getDate()).padStart(2, '0');
    return `${ano}-${mes}-${dia}`;
}

function somarDiasIsoAbs(dataIso, qtdDias) {
    const dt = parseDataIsoLocalAbs(dataIso);
    if (!dt) return normalizarDataIsoAbs(dataIso) || dataIso;
    dt.setDate(dt.getDate() + qtdDias);
    return dateParaIsoAbs(dt);
}

function diferencaDiasIsoAbs(iniIso, fimIso) {
    const norm1 = normalizarDataIsoAbs(iniIso);
    const norm2 = normalizarDataIsoAbs(fimIso);
    if (!norm1 || !norm2) return 0;
    const [a1, m1, d1] = norm1.split('-').map(Number);
    const [a2, m2, d2] = norm2.split('-').map(Number);
    const utc1 = Date.UTC(a1, m1 - 1, d1);
    const utc2 = Date.UTC(a2, m2 - 1, d2);
    return Math.round((utc2 - utc1) / (1000 * 60 * 60 * 24));
}

function formatarDataAbs(dataIso) {
    if (!dataIso) return '-';
    const iso = normalizarDataIsoAbs(dataIso);
    if (!iso) return String(dataIso);
    const partes = iso.split('-');
    return `${partes[2]}/${partes[1]}/${partes[0]}`;
}

function obterDiaSemanaCurtoAbs(dataIso) {
    const dt = parseDataIsoLocalAbs(dataIso);
    if (!dt) return '';
    const dias = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
    return dias[dt.getDay()];
}

function obterIntervaloRegistroAbs(item) {
    if (!item || !item.data_inicio) return { inicio: '', fim: '' };
    const inicio = normalizarDataIsoAbs(item.data_inicio);
    if (!inicio) return { inicio: '', fim: '' };
    const ehPeriodo = item.tipo_registro === 'ATESTADO' || item.tipo_registro === 'LICENCA';
    if (ehPeriodo) {
        const dias = Math.max(1, parseInt(item.dias_afastamento, 10) || 1);
        const fim = somarDiasIsoAbs(inicio, dias - 1);
        return { inicio, fim };
    }
    return { inicio, fim: inicio };
}

function intervalosSeSobrepoemAbs(iniA, fimA, iniB, fimB) {
    if (!iniA || !fimA || !iniB || !fimB) return false;
    return iniA <= fimB && iniB <= fimA;
}

function nomeAmigavelTipoAbs(tipo) {
    if (tipo === 'ATESTADO') return 'Atestado';
    if (tipo === 'LICENCA') return 'Licença';
    if (tipo === 'FALTA') return 'Falta/Ausência';
    if (tipo === 'BANCO_HORAS') return 'Banco Horas';
    return tipo || '-';
}

// Detecta sequências de dias consecutivos do mesmo colaborador (para anexar/unificar 1 único atestado)
window.analisarPeriodosConsecutivosAbs = function(lista) {
    const mapa = {};
    const porColab = {};

    (lista || []).forEach(item => {
        if (!item || !item.colaborador_id || !item.data_inicio) return;
        if (item.tipo_registro === 'BANCO_HORAS') return;
        const key = String(item.colaborador_id);
        if (!porColab[key]) porColab[key] = [];
        porColab[key].push(item);
    });

    Object.keys(porColab).forEach(colabId => {
        const regs = porColab[colabId].sort((a, b) => normalizarDataIsoAbs(a.data_inicio).localeCompare(normalizarDataIsoAbs(b.data_inicio)));
        if (regs.length < 2) return;

        let grupoAtual = [regs[0]];
        let intAtual = obterIntervaloRegistroAbs(regs[0]);
        let fimGrupo = intAtual.fim;

        const registrarGrupo = (itens) => {
            if (itens.length < 2) return;
            const primeiroInt = obterIntervaloRegistroAbs(itens[0]);
            let maiorFim = primeiroInt.fim;
            itens.forEach(it => {
                const iv = obterIntervaloRegistroAbs(it);
                if (iv.fim > maiorFim) maiorFim = iv.fim;
            });
            const totalDias = Math.max(1, diferencaDiasIsoAbs(primeiroInt.inicio, maiorFim) + 1);
            const semAnexoCount = itens.filter(it => !it.anexo_url).length;
            const infoGrupo = {
                inicio: primeiroInt.inicio,
                fim: maiorFim,
                totalDias,
                quantidadeRegistros: itens.length,
                semAnexoCount,
                itens
            };
            itens.forEach(it => {
                mapa[it.id] = infoGrupo;
            });
        };

        for (let i = 1; i < regs.length; i++) {
            const prox = regs[i];
            const intProx = obterIntervaloRegistroAbs(prox);
            const limiteConsecutivo = somarDiasIsoAbs(fimGrupo, 1);

            if (intProx.inicio <= limiteConsecutivo) {
                grupoAtual.push(prox);
                if (intProx.fim > fimGrupo) fimGrupo = intProx.fim;
            } else {
                registrarGrupo(grupoAtual);
                grupoAtual = [prox];
                fimGrupo = intProx.fim;
            }
        }
        registrarGrupo(grupoAtual);
    });

    return mapa;
};

window.analisarDuplicidadesAbsenteismo = function(lista) {
    const mapa = {};
    const porColab = {};

    (lista || []).forEach(item => {
        if (!item || !item.colaborador_id || !item.data_inicio) return;
        const key = String(item.colaborador_id);
        if (!porColab[key]) porColab[key] = [];
        porColab[key].push(item);
    });

    Object.keys(porColab).forEach(colabId => {
        const regs = porColab[colabId];
        if (regs.length < 2) return;

        for (let i = 0; i < regs.length; i++) {
            const a = regs[i];
            const intA = obterIntervaloRegistroAbs(a);

            for (let j = i + 1; j < regs.length; j++) {
                const b = regs[j];
                const intB = obterIntervaloRegistroAbs(b);

                if (intervalosSeSobrepoemAbs(intA.inicio, intA.fim, intB.inicio, intB.fim)) {
                    const exato = (a.tipo_registro === b.tipo_registro) && (intA.inicio === intB.inicio);
                    const nivel = exato ? 'EXATO' : 'SOBREPOSTO';

                    if (!mapa[a.id]) mapa[a.id] = { nivel, conflitos: [] };
                    if (!mapa[b.id]) mapa[b.id] = { nivel, conflitos: [] };

                    if (nivel === 'EXATO') {
                        mapa[a.id].nivel = 'EXATO';
                        mapa[b.id].nivel = 'EXATO';
                    }

                    mapa[a.id].conflitos.push({
                        id: b.id,
                        tipo: b.tipo_registro,
                        inicio: intB.inicio,
                        fim: intB.fim,
                        motivo: b.motivo || '-',
                        nivel
                    });

                    mapa[b.id].conflitos.push({
                        id: a.id,
                        tipo: a.tipo_registro,
                        inicio: intA.inicio,
                        fim: intA.fim,
                        motivo: a.motivo || '-',
                        nivel
                    });
                }
            }
        }
    });

    return mapa;
};

function buscarConflitosParaLancamento(colaboradorId, tipo, datasInicioArray, diasAfastamento, ignorarId) {
    if (!colaboradorId || !datasInicioArray || datasInicioArray.length === 0) return [];
    const conflitosEncontrados = [];
    const ehPeriodo = (tipo === 'ATESTADO' || tipo === 'LICENCA');
    const dias = ehPeriodo ? Math.max(1, parseInt(diasAfastamento, 10) || 1) : 1;

    const existentes = (window.listaAbsenteismo || []).filter(item =>
        String(item.colaborador_id) === String(colaboradorId) &&
        (!ignorarId || String(item.id) !== String(ignorarId))
    );

    datasInicioArray.forEach(dtIni => {
        const novoIni = normalizarDataIsoAbs(dtIni);
        if (!novoIni) return;
        const novoFim = ehPeriodo ? somarDiasIsoAbs(novoIni, dias - 1) : novoIni;

        existentes.forEach(ex => {
            const intEx = obterIntervaloRegistroAbs(ex);
            if (intervalosSeSobrepoemAbs(novoIni, novoFim, intEx.inicio, intEx.fim)) {
                const exato = (ex.tipo_registro === tipo) && (intEx.inicio === novoIni);
                conflitosEncontrados.push({
                    novaData: novoIni,
                    existente: ex,
                    intEx,
                    exato
                });
            }
        });
    });

    return conflitosEncontrados;
}

window.verificarConflitoNoModalAbs = function() {
    const alertaEl = document.getElementById('alertaConflitoModalAbs');
    if (!alertaEl) return;

    const colabId = document.getElementById('absColaborador')?.value;
    const tipo = document.getElementById('absTipoRegistro')?.value;
    const editId = document.getElementById('absEditId')?.value || '';
    const dataIni = document.getElementById('absDataInicio')?.value;
    const dias = document.getElementById('absDias')?.value || 1;

    const datas = [];
    if (dataIni) datas.push(dataIni);
    if (tipo === 'FALTA' && !editId && Array.isArray(window.datasMultiplasFalta)) {
        window.datasMultiplasFalta.forEach(d => {
            if (!datas.includes(d)) datas.push(d);
        });
    }

    if (!colabId || datas.length === 0) {
        alertaEl.style.display = 'none';
        alertaEl.innerHTML = '';
        return;
    }

    const conflitos = buscarConflitosParaLancamento(colabId, tipo, datas, dias, editId);
    if (conflitos.length === 0) {
        alertaEl.style.display = 'none';
        alertaEl.innerHTML = '';
        return;
    }

    const itensHtml = conflitos.slice(0, 4).map(c => {
        const periodoEx = c.intEx.inicio === c.intEx.fim
            ? formatarDataAbs(c.intEx.inicio)
            : `${formatarDataAbs(c.intEx.inicio)} a ${formatarDataAbs(c.intEx.fim)}`;
        const rotulo = c.exato ? 'DUPLICIDADE EXATA' : 'SOBREPOSIÇÃO DE DATA';
        return `<li style="margin-top:3px;"><strong>[${rotulo}]</strong> ${nomeAmigavelTipoAbs(c.existente.tipo_registro)} em <strong>${periodoEx}</strong> (${c.existente.motivo || 'Sem motivo'})</li>`;
    }).join('');

    const extraMsg = conflitos.length > 4 ? `<div style="margin-top:4px; font-size:0.78rem;">... e mais ${conflitos.length - 4} conflito(s).</div>` : '';

    alertaEl.innerHTML = `
        <div style="display:flex; align-items:flex-start; gap:8px;">
            <i class="fas fa-exclamation-circle" style="color:#f87171; font-size:1.1rem; margin-top:2px;"></i>
            <div>
                <strong style="color:#fff;">Atenção: Possível duplicidade detectada para este colaborador!</strong>
                <ul style="margin:4px 0 0 18px; padding:0;">${itensHtml}</ul>
                ${extraMsg}
            </div>
        </div>
    `;
    alertaEl.style.display = 'block';
};

function gerarBadgeConflitoLinha(itemId) {
    const info = window.mapaConflitosAbsenteismo[itemId];
    if (!info || !info.conflitos || info.conflitos.length === 0) return '';

    const resumoTooltip = info.conflitos.map(c => {
        const per = c.inicio === c.fim ? formatarDataAbs(c.inicio) : `${formatarDataAbs(c.inicio)} a ${formatarDataAbs(c.fim)}`;
        return `${nomeAmigavelTipoAbs(c.tipo)} (${per})`;
    }).join(' | ');

    if (info.nivel === 'EXATO') {
        return `<div class="abs-badge-conflito exato" title="Conflita com: ${resumoTooltip}"><i class="fas fa-clone"></i> Duplicado (${info.conflitos.length})</div>`;
    }
    return `<div class="abs-badge-conflito sobreposto" title="Sobreposição com: ${resumoTooltip}"><i class="fas fa-exclamation-triangle"></i> Conflito de Data</div>`;
}

// =====================================================
// CID E INICIALIZAÇÃO
// =====================================================
window.__timerBuscaCidAbs = null;
window.__ultimoMotivoAutoCidAbs = '';

function escaparHtmlCidAbs(str) {
    return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

// Carrega em lote (1 única consulta) a descrição de todos os CIDs usados nos lançamentos
window.hidratarCidsUtilizadosAbs = async function(lista) {
    if (!window.supabaseClient || !Array.isArray(lista) || lista.length === 0) return;

    const codigosFaltantes = new Set();
    lista.forEach(item => {
        if (!item || !item.cid) return;
        const cod = String(item.cid).toUpperCase().trim();
        if (!cod) return;
        if (!window.dicionarioCid[cod]) codigosFaltantes.add(cod);
        const prefixo = cod.substring(0, 3);
        if (prefixo.length === 3 && !window.dicionarioCid[prefixo]) codigosFaltantes.add(prefixo);
    });

    if (codigosFaltantes.size === 0) return;

    try {
        const arr = Array.from(codigosFaltantes);
        const { data, error } = await window.supabaseClient
            .from('rh_cids')
            .select('codigo, descricao')
            .in('codigo', arr);

        if (!error && Array.isArray(data)) {
            data.forEach(row => {
                if (row.codigo && row.descricao) {
                    window.dicionarioCid[String(row.codigo).toUpperCase().trim()] = row.descricao;
                }
            });
        }
    } catch (e) {
        console.warn('[Absenteísmo] Aviso ao hidratar CIDs da tabela rh_cids:', e);
    }
};

window.fecharDropdownCidAbs = function() {
    const dd = document.getElementById('absCidDropdown');
    if (dd) dd.style.display = 'none';
};

window.selecionarSugestaoCidAbs = function(codigo, descricao) {
    const inputCid = document.getElementById('absCid');
    const labelDesc = document.getElementById('absCidDescricao');
    const inputMotivo = document.getElementById('absMotivo');

    const codNorm = String(codigo || '').toUpperCase().trim();
    if (codNorm && descricao) {
        window.dicionarioCid[codNorm] = descricao;
    }

    if (inputCid) inputCid.value = codNorm;
    if (labelDesc) {
        labelDesc.innerHTML = `<i class="fas fa-check-circle"></i> ${escaparHtmlCidAbs(descricao)}`;
    }
    if (inputMotivo) {
        const atual = inputMotivo.value.trim();
        if (atual === '' || atual === window.__ultimoMotivoAutoCidAbs) {
            inputMotivo.value = descricao;
            window.__ultimoMotivoAutoCidAbs = descricao;
        }
    }
    window.fecharDropdownCidAbs();
};

window.aoDigitarCidAbs = function() {
    const inputCid = document.getElementById('absCid');
    const dd = document.getElementById('absCidDropdown');
    if (!inputCid) return;

    const termo = inputCid.value.trim();
    clearTimeout(window.__timerBuscaCidAbs);

    if (termo.length < 2) {
        if (dd) dd.style.display = 'none';
        const labelDesc = document.getElementById('absCidDescricao');
        if (labelDesc) labelDesc.innerText = '';
        return;
    }

    window.__timerBuscaCidAbs = setTimeout(async () => {
        await window.buscarSugestoesCidAbs(termo);
        await window.buscarDescricaoCidAbs();
    }, 220);
};

window.buscarSugestoesCidAbs = async function(termoRaw) {
    const dd = document.getElementById('absCidDropdown');
    if (!dd) return;

    const termo = String(termoRaw || '').trim();
    if (termo.length < 2) {
        dd.style.display = 'none';
        return;
    }

    let resultados = [];

    if (window.supabaseClient) {
        try {
            const termoSeguro = termo.replace(/[%_,()]/g, ' ').trim();
            if (termoSeguro.length >= 2) {
                const { data, error } = await window.supabaseClient
                    .from('rh_cids')
                    .select('codigo, descricao')
                    .or(`codigo.ilike.%${termoSeguro}%,descricao.ilike.%${termoSeguro}%`)
                    .order('codigo', { ascending: true })
                    .limit(15);

                if (!error && Array.isArray(data)) {
                    resultados = data;
                    data.forEach(r => {
                        window.dicionarioCid[String(r.codigo).toUpperCase().trim()] = r.descricao;
                    });
                }
            }
        } catch (e) {
            console.warn('[Absenteísmo] Erro ao consultar rh_cids:', e);
        }
    }

    // Fallback local caso rh_cids ainda não tenha sido populada ou sem retorno
    if (resultados.length === 0) {
        const tLower = termo.toLowerCase();
        resultados = Object.entries(window.dicionarioCid)
            .filter(([cod, desc]) => cod.toLowerCase().includes(tLower) || String(desc).toLowerCase().includes(tLower))
            .slice(0, 15)
            .map(([codigo, descricao]) => ({ codigo, descricao }));
    }

    if (resultados.length === 0) {
        const codSugerido = termo.toUpperCase().replace(/[^A-Z0-9.]/g, '').substring(0, 10);
        dd.innerHTML = `
            <div class="abs-cid-empty">
                <span>Nenhum CID encontrado para "<strong>${escaparHtmlCidAbs(termo)}</strong>".</span>
                <button type="button" class="btn-primary-blue" style="padding: 4px 9px; font-size: 0.74rem;" onclick="window.abrirModalCadastrarCidAbs('${escaparHtmlCidAbs(codSugerido)}')">
                    <i class="fas fa-plus"></i> Cadastrar
                </button>
            </div>
        `;
        dd.style.display = 'block';
        return;
    }

    dd.innerHTML = resultados.map(r => {
        const codEsc = escaparHtmlCidAbs(r.codigo);
        const descEsc = escaparHtmlCidAbs(r.descricao);
        return `
            <div class="abs-cid-opt" onmousedown="window.selecionarSugestaoCidAbs('${codEsc}', '${descEsc}')">
                <span class="abs-cid-opt-code">${codEsc}</span>
                <span>${descEsc}</span>
            </div>
        `;
    }).join('');
    dd.style.display = 'block';
};

window.buscarDescricaoCidAbs = async function() {
    const inputCid = document.getElementById('absCid');
    const labelDesc = document.getElementById('absCidDescricao');
    const inputMotivo = document.getElementById('absMotivo');

    if (!inputCid || !labelDesc || !inputMotivo) return;

    const val = inputCid.value.toUpperCase().trim();
    if (val.length < 3) {
        labelDesc.innerText = '';
        return;
    }

    let descricao = window.dicionarioCid[val] || window.dicionarioCid[val.substring(0, 3)];

    if (!descricao && window.supabaseClient && /^[A-Z]\d{2}(\.\d)?$/.test(val)) {
        try {
            const candidatos = val.length > 3 ? [val, val.substring(0, 3)] : [val];
            const { data, error } = await window.supabaseClient
                .from('rh_cids')
                .select('codigo, descricao')
                .in('codigo', candidatos);

            if (!error && Array.isArray(data) && data.length > 0) {
                const exato = data.find(r => r.codigo.toUpperCase() === val) || data[0];
                descricao = exato.descricao;
                window.dicionarioCid[exato.codigo.toUpperCase()] = exato.descricao;
            }
        } catch (e) {
            console.warn('[Absenteísmo] Falha na busca exata de CID:', e);
        }
    }

    if (descricao) {
        labelDesc.innerHTML = `<i class="fas fa-check-circle"></i> ${escaparHtmlCidAbs(descricao)}`;
        const atual = inputMotivo.value.trim();
        if ((atual === '' || atual === window.__ultimoMotivoAutoCidAbs) && !descricao.includes('Especifique')) {
            inputMotivo.value = descricao;
            window.__ultimoMotivoAutoCidAbs = descricao;
        }
    } else if (/^[A-Z]\d{2}/.test(val)) {
        labelDesc.innerHTML = `<span style="color:#f59e0b;"><i class="fas fa-info-circle"></i> CID não encontrado na base. <a href="javascript:void(0)" onclick="window.abrirModalCadastrarCidAbs('${escaparHtmlCidAbs(val)}')" style="color:#60a5fa; text-decoration:underline;">Cadastrar agora</a></span>`;
    } else {
        labelDesc.innerText = '';
    }
};

window.abrirModalCadastrarCidAbs = function(codigoInicial = '') {
    window.fecharDropdownCidAbs();
    const inpCod = document.getElementById('novoCidCodigo');
    const inpDesc = document.getElementById('novoCidDescricao');
    const inpCat = document.getElementById('novoCidCategoria');
    const atualCid = (document.getElementById('absCid')?.value || '').trim().toUpperCase();

    if (inpCod) inpCod.value = codigoInicial || (/^[A-Z]\d{2}/.test(atualCid) ? atualCid : '');
    if (inpDesc) inpDesc.value = '';
    if (inpCat) inpCat.value = '';

    const modal = document.getElementById('modalCadastrarCidAbs');
    if (modal) {
        modal.classList.add('show');
        modal.style.display = 'flex';
    }
    if (inpCod) setTimeout(() => inpCod.focus(), 60);
};

window.fecharModalCadastrarCidAbs = function() {
    const modal = document.getElementById('modalCadastrarCidAbs');
    if (modal) {
        modal.classList.remove('show');
        modal.style.display = 'none';
    }
};

window.salvarNovoCidAbs = async function() {
    const codigo = (document.getElementById('novoCidCodigo')?.value || '').toUpperCase().trim();
    const descricao = (document.getElementById('novoCidDescricao')?.value || '').trim();
    const categoria = (document.getElementById('novoCidCategoria')?.value || '').trim();

    if (!codigo || !descricao) {
        alert('Informe o Código e a Descrição do CID.');
        return;
    }

    const btn = document.getElementById('btnSalvarNovoCidAbs');
    const htmlOrig = btn ? btn.innerHTML : '';
    if (btn) {
        btn.disabled = true;
        btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Salvando...';
    }

    try {
        if (!window.supabaseClient) throw new Error('Conexão com Supabase indisponível.');

        const { error } = await window.supabaseClient
            .from('rh_cids')
            .upsert({
                codigo: codigo,
                descricao: descricao,
                categoria: categoria || null
            }, { onConflict: 'codigo' });

        if (error) throw error;

        window.dicionarioCid[codigo] = descricao;
        window.selecionarSugestaoCidAbs(codigo, descricao);
        window.fecharModalCadastrarCidAbs();

        if (typeof Swal !== 'undefined') {
            Swal.fire({
                icon: 'success',
                title: 'CID Cadastrado!',
                text: `${codigo} - ${descricao} salvo na base oficial.`,
                timer: 1800,
                showConfirmButton: false,
                background: '#1e293b',
                color: '#fff'
            });
        } else {
            alert(`CID ${codigo} cadastrado com sucesso!`);
        }
    } catch (e) {
        console.error('[Absenteísmo] Erro ao salvar CID:', e);
        alert('Erro ao salvar CID. Verifique se a tabela rh_cids foi criada no Supabase.');
    } finally {
        if (btn) {
            btn.disabled = false;
            btn.innerHTML = htmlOrig;
        }
    }
};

document.addEventListener('click', function(e) {
    if (!e.target.closest('.abs-cid-autocomplete-wrap')) {
        window.fecharDropdownCidAbs();
    }
});

window.initRHAbsenteismo = async function() {
    await window.carregarListaBaseColaboradores();
    await window.carregarAbsenteismo();

    window.addEventListener('resize', function() {
        if (window.graficoEvolucaoAbs) window.graficoEvolucaoAbs.resize();
        if (window.graficoCidAbs) window.graficoCidAbs.resize();
    });
};

window.carregarListaBaseColaboradores = async function() {
    try {
        const dados = await db.getColaboradores();
        window.colaboradoresAtivos = dados.filter(c => c.status !== 'Inativo' && c.status !== 'Desligado');
        window.listaParaSelectColaboradores = window.colaboradoresAtivos;

        const setoresUnicos = [...new Set(window.colaboradoresAtivos.map(c => c.setor || c.departamento || c.cargo).filter(Boolean))].sort();
        const selSetor = document.getElementById('filtroRapidoSetor');

        if (selSetor) {
            let optionsSetor = '<option value="" style="background: #1e293b; color: #fff;">Todos os Setores</option>';
            setoresUnicos.forEach(s => {
                optionsSetor += `<option value="${s}" style="background: #1e293b; color: #fff;">${s}</option>`;
            });
            selSetor.innerHTML = optionsSetor;
        }

        const selRel = document.getElementById('relColaborador');
        const selRapido = document.getElementById('filtroRapidoColab');

        let optionsHTML = '<option value="TODOS" style="background: #1e293b; color: #fff;">Todos os Colaboradores</option>';
        let optionsRapidoHTML = '<option value="" style="background: #1e293b; color: #fff;">Todos os Colaboradores</option>';

        window.colaboradoresAtivos.forEach(c => {
            const mat = c.cod_funcionario ? String(c.cod_funcionario).padStart(4, '0') : '-';
            optionsHTML += `<option value="${c.id}" style="background: #1e293b; color: #fff;">${c.nome} [${mat}]</option>`;
            optionsRapidoHTML += `<option value="${c.id}" style="background: #1e293b; color: #fff;">${c.nome} [${mat}]</option>`;
        });

        if (selRel) selRel.innerHTML = optionsHTML;
        if (selRapido) selRapido.innerHTML = optionsRapidoHTML;
    } catch (e) {
        console.error("Erro ao puxar colaboradores:", e);
    }
};

window.carregarAbsenteismo = async function() {
    try {
        const tbody = document.getElementById('tbAbsenteismo');
        if (tbody) tbody.innerHTML = `<tr><td colspan="7" style="text-align:center;"><i class="fas fa-spinner fa-spin"></i> Carregando registros...</td></tr>`;

        window.listaAbsenteismo = await db.getAbsenteismo();
        await window.hidratarCidsUtilizadosAbs(window.listaAbsenteismo);
        window.mapaConflitosAbsenteismo = window.analisarDuplicidadesAbsenteismo(window.listaAbsenteismo);
        window.mapaPeriodosConsecutivosAbs = window.analisarPeriodosConsecutivosAbs(window.listaAbsenteismo);
        window.listaRelatorioFiltrada = window.listaAbsenteismo;

        try {
            const { data } = await window.supabaseClient.from('rh_banco_horas')
                .select('id, data_extra, caminhao_placa, turno, created_at, motorista_id, rh_colaboradores(nome, cod_funcionario)')
                .order('created_at', { ascending: false });
            window.listaConvocadosExtraBH = data || [];
        } catch (errBH) {
            window.listaConvocadosExtraBH = [];
        }

        window.filtrarAbsenteismo();
    } catch (e) {
        console.error(e);
        alert("Erro ao carregar dados de absenteísmo.");
    }
};

// =====================================================
// FILTROS DE DATA, ATALHOS E VISUALIZAÇÃO
// =====================================================
window.aplicarAtalhoPeriodoAbs = function(atalho) {
    window.atalhoPeriodoAtualAbs = atalho;

    const botoes = ['TODOS', 'HOJE', 'MES_ATUAL', 'MES_ANTERIOR', 'ULTIMOS_30'];
    botoes.forEach(b => {
        const el = document.getElementById('pillPeriodo_' + b);
        if (el) el.classList.toggle('active', b === atalho);
    });

    const inputIni = document.getElementById('filtroDataInicioAbs');
    const inputFim = document.getElementById('filtroDataFimAbs');
    if (!inputIni || !inputFim) return;

    const hoje = new Date();
    if (atalho === 'TODOS') {
        inputIni.value = '';
        inputFim.value = '';
    } else if (atalho === 'HOJE') {
        const iso = dateParaIsoAbs(hoje);
        inputIni.value = iso;
        inputFim.value = iso;
    } else if (atalho === 'MES_ATUAL') {
        const primeiro = new Date(hoje.getFullYear(), hoje.getMonth(), 1);
        const ultimo = new Date(hoje.getFullYear(), hoje.getMonth() + 1, 0);
        inputIni.value = dateParaIsoAbs(primeiro);
        inputFim.value = dateParaIsoAbs(ultimo);
    } else if (atalho === 'MES_ANTERIOR') {
        const primeiro = new Date(hoje.getFullYear(), hoje.getMonth() - 1, 1);
        const ultimo = new Date(hoje.getFullYear(), hoje.getMonth(), 0);
        inputIni.value = dateParaIsoAbs(primeiro);
        inputFim.value = dateParaIsoAbs(ultimo);
    } else if (atalho === 'ULTIMOS_30') {
        const inicio30 = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() - 29);
        inputIni.value = dateParaIsoAbs(inicio30);
        inputFim.value = dateParaIsoAbs(hoje);
    }

    window.filtrarAbsenteismo();
};

window.onMudarDataManualAbs = function() {
    window.atalhoPeriodoAtualAbs = 'PERSONALIZADO';
    ['TODOS', 'HOJE', 'MES_ATUAL', 'MES_ANTERIOR', 'ULTIMOS_30'].forEach(b => {
        const el = document.getElementById('pillPeriodo_' + b);
        if (el) el.classList.remove('active');
    });
    window.filtrarAbsenteismo();
};

window.limparFiltrosAbsenteismo = function() {
    const ids = ['filtroDataInicioAbs', 'filtroDataFimAbs', 'filtroRapidoSetor', 'filtroRapidoColab', 'buscaAbsenteismo'];
    ids.forEach(id => {
        const el = document.getElementById(id);
        if (el) el.value = '';
    });
    const ordEl = document.getElementById('filtroOrdenacaoAbs');
    if (ordEl) ordEl.value = 'DATA_DESC';
    window.aplicarAtalhoPeriodoAbs('TODOS');
};

window.mudarModoVisualizacaoAbs = function(modo) {
    window.modoVisualizacaoAbs = modo;
    const btnLista = document.getElementById('btnViewListaAbs');
    const btnAgrup = document.getElementById('btnViewAgrupadoAbs');
    if (btnLista) btnLista.classList.toggle('active', modo === 'LISTA');
    if (btnAgrup) btnAgrup.classList.toggle('active', modo === 'AGRUPADO');
    window.renderizarTabelaAbsenteismo();
};

window.alternarPainelAnaliticosAbs = function() {
    const container = document.getElementById('containerGraficosAbs');
    const btn = document.getElementById('btnToggleAnaliticosAbs');
    if (!container) return;

    const oculto = container.style.display === 'none';
    container.style.display = oculto ? 'grid' : 'none';
    if (btn) {
        btn.innerHTML = oculto ? '<i class="fas fa-chart-pie"></i> Gráficos' : '<i class="fas fa-chart-pie"></i> Mostrar Gráficos';
    }
    if (oculto) {
        setTimeout(() => {
            if (window.graficoEvolucaoAbs) window.graficoEvolucaoAbs.resize();
            if (window.graficoCidAbs) window.graficoCidAbs.resize();
        }, 120);
    }
};

window.alternarSecaoAbs = function(elementId, btnEl) {
    const el = document.getElementById(elementId);
    if (!el) return;
    const oculto = el.style.display === 'none';
    el.style.display = oculto ? '' : 'none';
    if (btnEl) {
        btnEl.innerHTML = oculto ? '<i class="fas fa-chevron-up"></i>' : '<i class="fas fa-chevron-down"></i>';
    }
};

function ordenarListaAbs(lista) {
    const criterio = document.getElementById('filtroOrdenacaoAbs')?.value || 'DATA_DESC';
    const copia = [...lista];

    if (criterio === 'DATA_DESC') {
        copia.sort((a, b) => normalizarDataIsoAbs(b.data_inicio).localeCompare(normalizarDataIsoAbs(a.data_inicio)) || String(b.created_at || '').localeCompare(String(a.created_at || '')));
    } else if (criterio === 'DATA_ASC') {
        copia.sort((a, b) => normalizarDataIsoAbs(a.data_inicio).localeCompare(normalizarDataIsoAbs(b.data_inicio)));
    } else if (criterio === 'LANCAMENTO_DESC') {
        copia.sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
    } else if (criterio === 'COLAB_ASC') {
        copia.sort((a, b) => {
            const nomeA = a.rh_colaboradores?.nome || '';
            const nomeB = b.rh_colaboradores?.nome || '';
            return nomeA.localeCompare(nomeB) || normalizarDataIsoAbs(b.data_inicio).localeCompare(normalizarDataIsoAbs(a.data_inicio));
        });
    }
    return copia;
}

window.filtrarAbsenteismo = function() {
    const termo = (document.getElementById('buscaAbsenteismo')?.value || '').toLowerCase().trim();
    const filtroColabId = document.getElementById('filtroRapidoColab')?.value || '';
    const filtroSetor = document.getElementById('filtroRapidoSetor')?.value || '';
    const dataIniFiltro = document.getElementById('filtroDataInicioAbs')?.value || '';
    const dataFimFiltro = document.getElementById('filtroDataFimAbs')?.value || '';

    if (window.abaAtualAbsenteismo === 'relatorio') {
        window.gerarRelatorioAbsenteismo();
        return;
    }

    const filtrados = (window.listaAbsenteismo || []).filter(a => {
        const nome = a.rh_colaboradores ? a.rh_colaboradores.nome.toLowerCase() : '';
        const mat = a.rh_colaboradores && a.rh_colaboradores.cod_funcionario ? String(a.rh_colaboradores.cod_funcionario) : '';
        const cid = a.cid ? a.cid.toLowerCase() : '';
        const motivo = a.motivo ? a.motivo.toLowerCase() : '';
        const medico = a.medico_nome ? a.medico_nome.toLowerCase() : '';

        const passaTexto = !termo || nome.includes(termo) || mat.includes(termo) || cid.includes(termo) || motivo.includes(termo) || medico.includes(termo);
        const passaColab = filtroColabId === '' || String(a.colaborador_id) === String(filtroColabId);

        const colabInfo = (window.colaboradoresAtivos || []).find(c => String(c.id) === String(a.colaborador_id));
        const setorObj = colabInfo ? (colabInfo.setor || colabInfo.departamento || colabInfo.cargo) : '';
        const passaSetor = filtroSetor === '' || setorObj === filtroSetor;

        let passaData = true;
        if (dataIniFiltro || dataFimFiltro) {
            const intervalo = obterIntervaloRegistroAbs(a);
            const iniBusca = dataIniFiltro || '0000-01-01';
            const fimBusca = dataFimFiltro || '9999-12-31';
            passaData = intervalosSeSobrepoemAbs(intervalo.inicio, intervalo.fim, iniBusca, fimBusca);
        }

        return passaTexto && passaColab && passaSetor && passaData;
    });

    window.listaAbsenteismoFiltrada = ordenarListaAbs(filtrados);

    window.renderizarDashboardAbsenteismo(window.listaAbsenteismoFiltrada);
    window.renderizarPainelINSS(window.listaAbsenteismoFiltrada);
    window.renderizarPainelAcompanhamentoRH(window.listaAbsenteismoFiltrada);
    window.atualizarBannerDuplicidades(window.listaAbsenteismoFiltrada);
    window.renderizarTabelaAbsenteismo();
};

window.atualizarBannerDuplicidades = function(listaBase) {
    const lista = Array.isArray(listaBase) ? listaBase : window.listaAbsenteismoFiltrada;
    const conflitantes = lista.filter(item => !!window.mapaConflitosAbsenteismo[item.id]);
    const colabsAfetados = new Set(conflitantes.map(i => String(i.colaborador_id))).size;

    const badgeTab = document.getElementById('badgeTabDuplicidades');
    if (badgeTab) badgeTab.textContent = conflitantes.length;

    const kpiDup = document.getElementById('kpiDuplicidadesAbs');
    const kpiSubDup = document.getElementById('kpiSubDuplicidadesAbs');
    if (kpiDup) {
        kpiDup.textContent = conflitantes.length;
        kpiDup.style.color = conflitantes.length > 0 ? '#f87171' : '#4ade80';
    }
    if (kpiSubDup) {
        kpiSubDup.textContent = conflitantes.length > 0
            ? `${colabsAfetados} colaborador(es) afetado(s)`
            : 'Nenhum conflito detectado';
    }

    const banner = document.getElementById('bannerAlertaDuplicidade');
    const texto = document.getElementById('textoAlertaDuplicidade');
    if (banner) {
        if (conflitantes.length > 0) {
            if (texto) {
                texto.textContent = `${conflitantes.length} lançamento(s) com duplicidade ou sobreposição de data (${colabsAfetados} colaborador${colabsAfetados > 1 ? 'es' : ''}).`;
            }
            banner.style.display = 'flex';
        } else {
            banner.style.display = 'none';
        }
    }
};

// =====================================================
// PAINEL INSS (ATESTADOS >= 15 DIAS) E ACOMPANHAMENTO RH (> 7 DIAS)
// =====================================================
function ehAtestadoINSS(item) {
    return item && item.tipo_registro === 'ATESTADO' && (Number(item.dias_afastamento || 0) >= 15 || item.afastamento_inss === true);
}

function ehAtestadoLongoRH(item) {
    return item && item.tipo_registro === 'ATESTADO' && Number(item.dias_afastamento || 0) > 7;
}

function obterStatusRetornoRH(item) {
    if (!ehAtestadoLongoRH(item)) return null;
    return item.status_retorno_rh || 'Aguardando RH';
}

function gerarBadgeINSS() {
    return `<span style="background: rgba(168, 85, 247, 0.22); color: #d8b4fe; border: 1px solid rgba(168, 85, 247, 0.55); padding: 3px 9px; border-radius: 12px; font-size: 0.72rem; font-weight: 800; display: inline-flex; align-items: center; gap: 5px; white-space: nowrap;"><i class="fas fa-hospital-user"></i> INSS</span>`;
}

function gerarBadgeStatusRetornoRH(status) {
    if (status === 'Autorizado') {
        return `<span style="background: rgba(16, 185, 129, 0.16); color: #4ade80; border: 1px solid rgba(16, 185, 129, 0.45); padding: 3px 9px; border-radius: 12px; font-size: 0.72rem; font-weight: 800; display: inline-flex; align-items: center; gap: 5px; white-space: nowrap;"><i class="fas fa-check-circle"></i> Retorno Autorizado</span>`;
    }
    if (status === 'Em Avaliação Médica') {
        return `<span style="background: rgba(59, 130, 246, 0.18); color: #60a5fa; border: 1px solid rgba(59, 130, 246, 0.45); padding: 3px 9px; border-radius: 12px; font-size: 0.72rem; font-weight: 800; display: inline-flex; align-items: center; gap: 5px; white-space: nowrap;"><i class="fas fa-stethoscope"></i> Em Avaliação Médica</span>`;
    }
    return `<span style="background: rgba(239, 68, 68, 0.18); color: #f87171; border: 1px solid rgba(239, 68, 68, 0.45); padding: 3px 9px; border-radius: 12px; font-size: 0.72rem; font-weight: 800; display: inline-flex; align-items: center; gap: 5px; white-space: nowrap;"><i class="fas fa-lock"></i> Aguardando RH</span>`;
}

window.mudarFiltroINSS = function(filtro) {
    window.filtroINSS = filtro;
    const btnAtivos = document.getElementById('btnFiltroInssAtivos');
    const btnTodos = document.getElementById('btnFiltroInssTodos');

    if (btnAtivos) btnAtivos.className = filtro === 'ATIVOS' ? 'btn-primary-blue' : 'btn-secondary-dark';
    if (btnTodos) btnTodos.className = filtro === 'TODOS' ? 'btn-primary-blue' : 'btn-secondary-dark';

    window.renderizarPainelINSS(window.listaAbsenteismoFiltrada);
};

window.renderizarPainelINSS = function(listaBase) {
    const tbody = document.getElementById('tbAcompanhamentoINSS');
    const badgeTotal = document.getElementById('badgeTotalINSS');
    if (!tbody) return;

    const origem = Array.isArray(listaBase) ? listaBase : window.listaAbsenteismo;
    const todosINSS = origem.filter(ehAtestadoINSS);
    const ativosINSS = todosINSS.filter(item => obterStatusRetornoRH(item) !== 'Autorizado');

    if (badgeTotal) {
        badgeTotal.textContent = `${ativosINSS.length} pelo INSS`;
        badgeTotal.style.background = ativosINSS.length > 0 ? 'rgba(168, 85, 247, 0.25)' : 'rgba(16, 185, 129, 0.2)';
        badgeTotal.style.color = ativosINSS.length > 0 ? '#e9d5ff' : '#4ade80';
        badgeTotal.style.borderColor = ativosINSS.length > 0 ? 'rgba(168, 85, 247, 0.55)' : 'rgba(16, 185, 129, 0.45)';
    }

    const listaExibir = window.filtroINSS === 'ATIVOS' ? ativosINSS : todosINSS;

    if (listaExibir.length === 0) {
        const msg = window.filtroINSS === 'ATIVOS'
            ? 'Nenhum colaborador em afastamento pelo INSS (15+ dias) pendente de retorno.'
            : 'Nenhum atestado com 15 dias ou mais registrado no filtro atual.';
        tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; color:#94a3b8; padding: 18px;">${msg}</td></tr>`;
        return;
    }

    tbody.innerHTML = '';
    listaExibir.forEach(item => {
        const nomeColaborador = item.rh_colaboradores ? item.rh_colaboradores.nome : '<span style="color:#ef4444;">Removido</span>';
        const mat = item.rh_colaboradores && item.rh_colaboradores.cod_funcionario
            ? `[${String(item.rh_colaboradores.cod_funcionario).padStart(4, '0')}]`
            : '';
        const statusRetorno = obterStatusRetornoRH(item);
        const badgeStatus = gerarBadgeStatusRetornoRH(statusRetorno);
        const dataRetornoStr = item.data_retorno ? formatarDataAbs(item.data_retorno) : (item.data_fim ? formatarDataAbs(item.data_fim) : '-');

        const parecerHtml = item.observacao_retorno_rh
            ? `<div style="color:#e2e8f0; font-size:0.82rem;">${item.observacao_retorno_rh}</div>`
            : `<span style="color:#64748b; font-style:italic; font-size:0.8rem;">Sem parecer registrado</span>`;

        let auditoriaHtml = '';
        if (statusRetorno === 'Autorizado' && item.autorizado_retorno_por) {
            const dtAut = item.autorizado_retorno_em
                ? new Date(item.autorizado_retorno_em).toLocaleDateString('pt-BR') + ' ' + new Date(item.autorizado_retorno_em).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
                : '';
            auditoriaHtml = `<div style="font-size:0.72rem; color:#4ade80; margin-top:3px;">Liberado por ${item.autorizado_retorno_por}${dtAut ? ` em ${dtAut}` : ''}</div>`;
        }

        const btnTexto = statusRetorno === 'Autorizado' ? 'Ver / Alterar' : 'Acompanhar / Liberar';
        const btnClasse = statusRetorno === 'Autorizado' ? 'btn-secondary-dark' : 'btn-primary-green';

        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td style="text-align:left;">
                <b><span style="color:var(--text-secondary); font-size:0.8rem;">${mat}</span> ${nomeColaborador}</b>
            </td>
            <td>
                <div>${formatarDataAbs(item.data_inicio)} <i class="fas fa-arrow-right" style="font-size:0.7rem;"></i> <strong style="color:#d8b4fe;">${item.dias_afastamento} dias</strong></div>
                <div style="font-size:0.76rem; color:#60a5fa; margin-top:2px;">Retorno previsto: <strong>${dataRetornoStr}</strong></div>
            </td>
            <td style="text-align:left;">
                <strong style="color:var(--ccol-blue-bright);"><i class="fas fa-user-md"></i> ${item.medico_nome || '-'}</strong><br>
                <strong style="color:#f59e0b;">CID: ${item.cid || 'N/A'}</strong> - ${item.motivo || '-'}
            </td>
            <td>
                <div style="display:flex; flex-direction:column; gap:4px; align-items:flex-start;">
                    ${gerarBadgeINSS()}
                    ${badgeStatus}
                </div>
            </td>
            <td style="text-align:left;">
                ${parecerHtml}
                ${auditoriaHtml}
            </td>
            <td style="text-align:right; white-space:nowrap;">
                <button class="${btnClasse}" style="padding: 6px 12px; font-size: 0.76rem;" onclick="window.abrirModalAutorizacaoRetornoRH('${item.id}')">
                    <i class="fas fa-user-check"></i> ${btnTexto}
                </button>
            </td>
        `;
        tbody.appendChild(tr);
    });
};

window.mudarFiltroAcompanhamentoRH = function(filtro) {
    window.filtroAcompanhamentoRH = filtro;
    const btnPend = document.getElementById('btnFiltroAcompPendentes');
    const btnTodos = document.getElementById('btnFiltroAcompTodos');

    if (btnPend) btnPend.className = filtro === 'PENDENTES' ? 'btn-primary-blue' : 'btn-secondary-dark';
    if (btnTodos) btnTodos.className = filtro === 'TODOS' ? 'btn-primary-blue' : 'btn-secondary-dark';

    window.renderizarPainelAcompanhamentoRH(window.listaAbsenteismoFiltrada);
};

window.renderizarPainelAcompanhamentoRH = function(listaBase) {
    const tbody = document.getElementById('tbAcompanhamentoRH');
    const badgePend = document.getElementById('badgePendentesRetornoRH');
    if (!tbody) return;

    const origem = Array.isArray(listaBase) ? listaBase : window.listaAbsenteismo;
    const todosLongos = origem.filter(ehAtestadoLongoRH);
    const pendentes = todosLongos.filter(item => obterStatusRetornoRH(item) !== 'Autorizado');

    if (badgePend) {
        badgePend.textContent = `${pendentes.length} pendente(s)`;
        badgePend.style.background = pendentes.length > 0 ? 'rgba(239, 68, 68, 0.2)' : 'rgba(16, 185, 129, 0.2)';
        badgePend.style.color = pendentes.length > 0 ? '#f87171' : '#4ade80';
        badgePend.style.borderColor = pendentes.length > 0 ? 'rgba(239, 68, 68, 0.45)' : 'rgba(16, 185, 129, 0.45)';
    }

    const listaExibir = window.filtroAcompanhamentoRH === 'PENDENTES' ? pendentes : todosLongos;

    if (listaExibir.length === 0) {
        const msg = window.filtroAcompanhamentoRH === 'PENDENTES'
            ? 'Nenhum colaborador com atestado acima de 7 dias aguardando autorização do RH.'
            : 'Nenhum atestado com mais de 7 dias registrado no filtro atual.';
        tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; color:#94a3b8; padding: 18px;">${msg}</td></tr>`;
        return;
    }

    tbody.innerHTML = '';
    listaExibir.forEach(item => {
        const nomeColaborador = item.rh_colaboradores ? item.rh_colaboradores.nome : '<span style="color:#ef4444;">Removido</span>';
        const mat = item.rh_colaboradores && item.rh_colaboradores.cod_funcionario
            ? `[${String(item.rh_colaboradores.cod_funcionario).padStart(4, '0')}]`
            : '';
        const statusRetorno = obterStatusRetornoRH(item);
        const badgeStatus = gerarBadgeStatusRetornoRH(statusRetorno);
        const badgeInssHtml = ehAtestadoINSS(item) ? `<div style="margin-bottom:4px;">${gerarBadgeINSS()}</div>` : '';

        const dataRetornoStr = item.data_retorno ? formatarDataAbs(item.data_retorno) : (item.data_fim ? formatarDataAbs(item.data_fim) : '-');
        const parecerHtml = item.observacao_retorno_rh
            ? `<div style="color:#e2e8f0; font-size:0.82rem;">${item.observacao_retorno_rh}</div>`
            : `<span style="color:#64748b; font-style:italic; font-size:0.8rem;">Sem parecer registrado</span>`;

        let auditoriaHtml = '';
        if (statusRetorno === 'Autorizado' && item.autorizado_retorno_por) {
            const dtAut = item.autorizado_retorno_em
                ? new Date(item.autorizado_retorno_em).toLocaleDateString('pt-BR') + ' ' + new Date(item.autorizado_retorno_em).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
                : '';
            auditoriaHtml = `<div style="font-size:0.72rem; color:#4ade80; margin-top:3px;">Liberado por ${item.autorizado_retorno_por}${dtAut ? ` em ${dtAut}` : ''}</div>`;
        }

        const btnTexto = statusRetorno === 'Autorizado' ? 'Ver / Alterar' : 'Acompanhar / Liberar';
        const btnClasse = statusRetorno === 'Autorizado' ? 'btn-secondary-dark' : 'btn-primary-green';

        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td style="text-align:left;">
                <b><span style="color:var(--text-secondary); font-size:0.8rem;">${mat}</span> ${nomeColaborador}</b>
            </td>
            <td>
                <div>${formatarDataAbs(item.data_inicio)} <i class="fas fa-arrow-right" style="font-size:0.7rem;"></i> <strong>${item.dias_afastamento} dias</strong></div>
                <div style="font-size:0.76rem; color:#60a5fa; margin-top:2px;">Retorno previsto: <strong>${dataRetornoStr}</strong></div>
            </td>
            <td style="text-align:left;">
                <strong style="color:var(--ccol-blue-bright);"><i class="fas fa-user-md"></i> ${item.medico_nome || '-'}</strong><br>
                <strong style="color:#f59e0b;">CID: ${item.cid || 'N/A'}</strong> - ${item.motivo || '-'}
            </td>
            <td>${badgeInssHtml}${badgeStatus}</td>
            <td style="text-align:left;">
                ${parecerHtml}
                ${auditoriaHtml}
            </td>
            <td style="text-align:right; white-space:nowrap;">
                <button class="${btnClasse}" style="padding: 6px 12px; font-size: 0.76rem;" onclick="window.abrirModalAutorizacaoRetornoRH('${item.id}')">
                    <i class="fas fa-user-check"></i> ${btnTexto}
                </button>
            </td>
        `;
        tbody.appendChild(tr);
    });
};

window.abrirModalAutorizacaoRetornoRH = function(id) {
    const item = window.listaAbsenteismo.find(x => String(x.id) === String(id));
    if (!item) return;

    const nome = item.rh_colaboradores ? item.rh_colaboradores.nome : 'Colaborador';
    const mat = item.rh_colaboradores && item.rh_colaboradores.cod_funcionario ? `[${String(item.rh_colaboradores.cod_funcionario).padStart(4, '0')}] ` : '';
    const dataRet = item.data_retorno ? formatarDataAbs(item.data_retorno) : '-';
    const tagInss = ehAtestadoINSS(item) ? ` ${gerarBadgeINSS()}` : '';

    document.getElementById('rhRetornoAbsId').value = item.id;
    document.getElementById('rhRetornoStatus').value = obterStatusRetornoRH(item);
    document.getElementById('rhRetornoObservacao').value = item.observacao_retorno_rh || '';

    const resumoEl = document.getElementById('rhRetornoResumoColab');
    if (resumoEl) {
        resumoEl.innerHTML = `
            <div style="font-size:0.95rem; font-weight:800; color:#fff; margin-bottom:4px; display:flex; align-items:center; gap:8px; flex-wrap:wrap;">${mat}${nome}${tagInss}</div>
            <div><strong>Período:</strong> ${formatarDataAbs(item.data_inicio)} — <strong>${item.dias_afastamento} dias</strong> (Retorno previsto: ${dataRet})</div>
            <div><strong>CID / Motivo:</strong> ${item.cid || 'N/A'} — ${item.motivo || '-'}</div>
        `;
    }

    const infoAud = document.getElementById('rhRetornoInfoAuditoria');
    if (infoAud) {
        if (item.autorizado_retorno_por && item.autorizado_retorno_em) {
            const dt = new Date(item.autorizado_retorno_em).toLocaleDateString('pt-BR') + ' às ' + new Date(item.autorizado_retorno_em).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
            infoAud.innerHTML = `<i class="fas fa-shield-alt"></i> Última autorização registrada por <strong>${item.autorizado_retorno_por}</strong> em ${dt}.`;
            infoAud.style.display = 'block';
        } else {
            infoAud.style.display = 'none';
        }
    }

    const modal = document.getElementById('modalAutorizacaoRetornoRH');
    if (modal) {
        modal.classList.add('show');
        modal.style.display = 'flex';
    }
};

window.fecharModalAutorizacaoRetornoRH = function() {
    const modal = document.getElementById('modalAutorizacaoRetornoRH');
    if (modal) {
        modal.classList.remove('show');
        modal.style.display = 'none';
    }
};

window.salvarAutorizacaoRetornoRH = async function() {
    const id = document.getElementById('rhRetornoAbsId')?.value;
    const novoStatus = document.getElementById('rhRetornoStatus')?.value;
    const obs = (document.getElementById('rhRetornoObservacao')?.value || '').trim();

    if (!id || !novoStatus) return;

    const btn = document.getElementById('btnSalvarAutorizacaoRetornoRH');
    const htmlOrig = btn ? btn.innerHTML : '';
    if (btn) {
        btn.disabled = true;
        btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Salvando...';
    }

    try {
        const nomeUsuario = (typeof currentUser !== 'undefined' && currentUser)
            ? (currentUser.nome || currentUser.name || currentUser.email || 'RH')
            : 'RH';

        const payload = {
            requer_autorizacao_rh: true,
            status_retorno_rh: novoStatus,
            observacao_retorno_rh: obs || null
        };

        if (novoStatus === 'Autorizado') {
            payload.autorizado_retorno_por = nomeUsuario;
            payload.autorizado_retorno_em = new Date().toISOString();
        } else {
            payload.autorizado_retorno_por = null;
            payload.autorizado_retorno_em = null;
        }

        const { error } = await window.supabaseClient
            .from('rh_absenteismo')
            .update(payload)
            .eq('id', id);

        if (error) throw error;

        if (typeof window.registrarLogAuditoria === 'function') {
            window.registrarLogAuditoria('RH', 'Absenteísmo', `Acompanhamento de retorno (> 7 dias) ID ${id} atualizado para "${novoStatus}"`, novoStatus === 'Autorizado' ? 'Info' : 'Alerta');
        }

        window.fecharModalAutorizacaoRetornoRH();
        await window.carregarAbsenteismo();

        if (typeof Swal !== 'undefined') {
            Swal.fire({
                icon: 'success',
                title: novoStatus === 'Autorizado' ? 'Retorno Autorizado!' : 'Acompanhamento Atualizado!',
                text: `Situação registrada como "${novoStatus}".`,
                timer: 2000,
                showConfirmButton: false,
                background: '#1e293b',
                color: '#fff'
            });
        }
    } catch (e) {
        console.error('Erro ao salvar acompanhamento RH:', e);
        alert('Erro ao salvar acompanhamento do RH. Verifique se as colunas foram criadas no Supabase.');
    } finally {
        if (btn) {
            btn.disabled = false;
            btn.innerHTML = htmlOrig;
        }
    }
};

// =====================================================
// ABAS E RELATÓRIOS
// =====================================================
window.mudarAbaAbsenteismo = function(aba) {
    window.abaAtualAbsenteismo = aba;

    const abas = ['todos', 'ATESTADO', 'LICENCA', 'FALTA', 'BANCO_HORAS', 'DUPLICIDADES', 'CONVOCADOS_EXTRA', 'relatorio'];
    abas.forEach(a => {
        const btn = document.getElementById('tabBtn_' + a);
        if (btn) {
            btn.className = (a === aba) ? 'btn-primary-blue' : 'btn-secondary-dark';
            btn.style.background = '';
            btn.style.color = '';
            btn.style.borderColor = '';

            if (a === 'LICENCA' && aba !== 'LICENCA') {
                btn.style.borderColor = '#a855f7';
                btn.style.color = '#d8b4fe';
            }
            if (a === 'DUPLICIDADES' && aba !== 'DUPLICIDADES') {
                btn.style.borderColor = '#ef4444';
                btn.style.color = '#fca5a5';
            }
            if (a === 'relatorio' && aba !== 'relatorio') {
                btn.style.borderColor = 'var(--ccol-rust-bright)';
                btn.style.color = 'var(--ccol-rust-bright)';
                btn.style.background = 'transparent';
            }
            if (a === 'CONVOCADOS_EXTRA' && aba !== 'CONVOCADOS_EXTRA') {
                btn.style.borderColor = '#10b981';
                btn.style.color = '#10b981';
                btn.style.background = 'transparent';
            }
        }
    });

    const painelFiltro = document.getElementById('painelFiltrosRelatorio');
    const switchView = document.getElementById('switchModoVisualizacaoAbs');

    if (aba === 'relatorio') {
        if (painelFiltro) painelFiltro.style.display = 'flex';
        if (switchView) switchView.style.display = 'none';
        window.gerarRelatorioAbsenteismo();
    } else {
        if (painelFiltro) painelFiltro.style.display = 'none';
        if (switchView) switchView.style.display = (aba === 'DUPLICIDADES' || aba === 'CONVOCADOS_EXTRA') ? 'none' : 'inline-flex';
        window.renderizarTabelaAbsenteismo();
    }
};

window.gerarRelatorioAbsenteismo = function() {
    const filtroColab = document.getElementById('relColaborador').value;
    const filtroInicio = document.getElementById('relDataInicio').value;
    const filtroFim = document.getElementById('relDataFim').value;
    const filtroTipo = document.getElementById('relTipo').value;

    let filtrados = window.listaAbsenteismo;

    if (filtroColab !== 'TODOS') {
        filtrados = filtrados.filter(x => String(x.colaborador_id) === String(filtroColab));
    }
    if (filtroTipo !== 'TODOS') {
        filtrados = filtrados.filter(x => x.tipo_registro === filtroTipo);
    }
    if (filtroInicio || filtroFim) {
        const iniBusca = filtroInicio || '0000-01-01';
        const fimBusca = filtroFim || '9999-12-31';
        filtrados = filtrados.filter(x => {
            const intv = obterIntervaloRegistroAbs(x);
            return intervalosSeSobrepoemAbs(intv.inicio, intv.fim, iniBusca, fimBusca);
        });
    }

    window.listaRelatorioFiltrada = ordenarListaAbs(filtrados);
    window.renderizarTabelaAbsenteismo();
};

window.imprimirRelatorioAbsenteismo = function() {
    if (typeof window.jspdf === 'undefined') {
        alert("Biblioteca PDF (jsPDF) não carregada. Atualize a página.");
        return;
    }

    const { jsPDF } = window.jspdf;
    const doc = new jsPDF('landscape');

    doc.setFontSize(16);
    doc.setTextColor(41, 128, 185);
    doc.text("Relatório de Absenteísmo - Histórico Geral", 14, 20);

    doc.setFontSize(10);
    doc.setTextColor(100, 100, 100);
    doc.text(`Gerado em: ${new Date().toLocaleDateString('pt-BR')} às ${new Date().toLocaleTimeString('pt-BR')}`, 14, 28);

    const colabSelect = document.getElementById('relColaborador');
    const nomeFiltro = colabSelect.options[colabSelect.selectedIndex].text;
    doc.text(`Filtro Aplicado: ${nomeFiltro}`, 14, 34);

    const bodyData = [];
    const lista = window.listaRelatorioFiltrada;

    lista.forEach(item => {
        const nome = item.rh_colaboradores ? item.rh_colaboradores.nome : 'Removido';
        const mat = item.rh_colaboradores && item.rh_colaboradores.cod_funcionario ? String(item.rh_colaboradores.cod_funcionario).padStart(4, '0') : '-';

        let tipoStr = item.tipo_registro;
        if (tipoStr === 'BANCO_HORAS') tipoStr = 'Banco Horas';
        if (tipoStr === 'LICENCA') tipoStr = 'Licença';
        if (ehAtestadoINSS(item)) tipoStr = 'ATESTADO (INSS)';

        let dataOcorrencia = formatarDataAbs(item.data_inicio);
        if ((item.tipo_registro === 'ATESTADO' || item.tipo_registro === 'LICENCA') && (item.data_retorno || item.data_fim)) {
            dataOcorrencia += ' até ' + formatarDataAbs(item.data_retorno || item.data_fim);
        }

        let duracao = '';
        if (item.tipo_registro === 'ATESTADO' || item.tipo_registro === 'LICENCA') duracao = `${item.dias_afastamento || 1} dia(s)`;
        else if (item.tipo_registro === 'FALTA') duracao = 'Falta/Ausência';
        else duracao = `${item.quantidade_horas}h`;

        let motivoCid = item.motivo || '-';
        if (item.tipo_registro === 'ATESTADO' && item.cid) {
            motivoCid = `[CID: ${item.cid}] ${motivoCid}`;
        }

        bodyData.push([mat, nome, tipoStr, dataOcorrencia, duracao, motivoCid]);
    });

    doc.autoTable({
        startY: 40,
        head: [['Matrícula', 'Colaborador', 'Tipo', 'Período / Data', 'Duração', 'Motivo / Detalhes']],
        body: bodyData,
        theme: 'grid',
        headStyles: { fillColor: [59, 130, 246] },
        styles: { fontSize: 9 }
    });

    doc.save(`Relatorio_Absenteismo_Serrana_${Date.now()}.pdf`);
};

// =====================================================
// DASHBOARD (KPIS + GRÁFICOS)
// =====================================================
window.renderizarDashboardAbsenteismo = function(listaBase) {
    const origem = Array.isArray(listaBase) ? listaBase : window.listaAbsenteismo;

    let totalDiasPerdidos = 0;
    let mesAtualCount = 0;

    const hoje = new Date();
    const mesAtualStr = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, '0')}`;

    const freqCid = {};
    const chavesMeses = [];
    const mesesLabels = [];

    for (let i = 5; i >= 0; i--) {
        const d = new Date(hoje.getFullYear(), hoje.getMonth() - i, 1);
        const label = `${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        mesesLabels.push(label);
        chavesMeses.push({ key: key, countOcorrencias: 0, countDias: 0 });
    }

    origem.forEach(item => {
        const dias = parseInt(item.quantidade_horas > 0 ? (item.quantidade_horas / 8) : (item.dias_afastamento || 1), 10) || 1;
        totalDiasPerdidos += dias;

        const dataIsoNorm = normalizarDataIsoAbs(item.data_inicio);
        if (dataIsoNorm) {
            const [ano, mes] = dataIsoNorm.split('-');
            const key = `${ano}-${mes}`;

            if (key === mesAtualStr) {
                mesAtualCount++;
            }

            const targetMes = chavesMeses.find(m => m.key === key);
            if (targetMes) {
                targetMes.countOcorrencias++;
                targetMes.countDias += dias;
            }
        }

        let chaveCid = item.cid ? item.cid.trim().toUpperCase() : (item.motivo ? item.motivo.trim() : 'Outros');
        if (chaveCid === '') chaveCid = 'Outros';

        let nomeParaGrafico = window.dicionarioCid[chaveCid] || window.dicionarioCid[chaveCid.substring(0, 3)];
        if (nomeParaGrafico) {
            chaveCid = `${chaveCid} - ${nomeParaGrafico.split(' (')[0].substring(0, 20)}...`;
        }
        freqCid[chaveCid] = (freqCid[chaveCid] || 0) + 1;
    });

    const cidArray = Object.keys(freqCid).map(k => ({ name: k, value: freqCid[k] }));
    cidArray.sort((a, b) => b.value - a.value);

    const top1Cid = cidArray.length > 0 ? cidArray[0].name : 'Nenhum';
    const top5Cid = cidArray.slice(0, 5);

    if (document.getElementById('kpiTotalAbsenteismo')) document.getElementById('kpiTotalAbsenteismo').innerText = origem.length;
    if (document.getElementById('kpiSubTotalAbs')) {
        const totalGeral = (window.listaAbsenteismo || []).length;
        document.getElementById('kpiSubTotalAbs').innerText = origem.length === totalGeral
            ? 'Base completa'
            : `de ${totalGeral} no total`;
    }
    if (document.getElementById('kpiDiasPerdidos')) document.getElementById('kpiDiasPerdidos').innerText = totalDiasPerdidos;
    if (document.getElementById('kpiAbsenteismoMes')) document.getElementById('kpiAbsenteismoMes').innerText = mesAtualCount;
    if (document.getElementById('kpiTopCid')) {
        document.getElementById('kpiTopCid').innerText = top1Cid;
        document.getElementById('kpiTopCid').title = top1Cid;
    }

    if (typeof echarts === 'undefined') return;

    const dataOcorrencias = chavesMeses.map(c => c.countOcorrencias);
    const dataDias = chavesMeses.map(c => c.countDias);

    const domEvolucao = document.getElementById('chartAbsenteismoEvolucao');
    if (domEvolucao) {
        if (window.graficoEvolucaoAbs) window.graficoEvolucaoAbs.dispose();
        window.graficoEvolucaoAbs = echarts.init(domEvolucao);

        window.graficoEvolucaoAbs.setOption({
            tooltip: { trigger: 'axis', axisPointer: { type: 'cross' } },
            legend: { data: ['Dias Perdidos', 'Ocorrências'], textStyle: { color: '#9ca3af' } },
            grid: { left: '3%', right: '4%', bottom: '3%', top: '15%', containLabel: true },
            xAxis: { type: 'category', data: mesesLabels, axisLabel: { color: '#9ca3af' }, axisLine: { lineStyle: { color: '#374151' } } },
            yAxis: [
                { type: 'value', name: 'Dias', axisLabel: { color: '#9ca3af' }, splitLine: { lineStyle: { color: '#374151', type: 'dashed' } } },
                { type: 'value', name: 'Qtd', axisLabel: { color: '#9ca3af' }, splitLine: { show: false } }
            ],
            series: [
                { name: 'Dias Perdidos', type: 'bar', barWidth: '40%', data: dataDias, itemStyle: { color: '#ef4444', borderRadius: [4, 4, 0, 0] } },
                { name: 'Ocorrências', type: 'line', yAxisIndex: 1, data: dataOcorrencias, itemStyle: { color: '#60a5fa' }, lineStyle: { width: 3 }, symbolSize: 8 }
            ]
        });
    }

    const domCid = document.getElementById('chartAbsenteismoCid');
    if (domCid) {
        if (window.graficoCidAbs) window.graficoCidAbs.dispose();
        window.graficoCidAbs = echarts.init(domCid);

        window.graficoCidAbs.setOption({
            tooltip: { trigger: 'item', formatter: '{b}: {c} ocorrência(s) ({d}%)' },
            legend: { top: 'bottom', textStyle: { color: '#9ca3af' } },
            color: ['#ef4444', '#f59e0b', '#10b981', '#3b82f6', '#8b5cf6'],
            series: [{
                type: 'pie', radius: ['45%', '75%'], avoidLabelOverlap: false,
                itemStyle: { borderRadius: 8, borderColor: '#1f2937', borderWidth: 3 },
                label: { show: false, position: 'center' },
                emphasis: { label: { show: true, fontSize: 16, fontWeight: 'bold', color: '#fff' } },
                data: top5Cid.length > 0 ? top5Cid : [{ name: 'Sem dados', value: 0 }]
            }]
        });
    }
};

window.alterarStatusRH = async function(id, novoStatus) {
    try {
        await window.supabaseClient.from('rh_absenteismo').update({ status_rh: novoStatus }).eq('id', id);

        const idx = window.listaAbsenteismo.findIndex(x => String(x.id) === String(id));
        if (idx > -1) window.listaAbsenteismo[idx].status_rh = novoStatus;

        const idxFilt = window.listaAbsenteismoFiltrada.findIndex(x => String(x.id) === String(id));
        if (idxFilt > -1) window.listaAbsenteismoFiltrada[idxFilt].status_rh = novoStatus;

        const idxRel = window.listaRelatorioFiltrada.findIndex(x => String(x.id) === String(id));
        if (idxRel > -1) window.listaRelatorioFiltrada[idxRel].status_rh = novoStatus;

        window.renderizarTabelaAbsenteismo();

        if (typeof window.registrarLogAuditoria === 'function') {
            window.registrarLogAuditoria('RH', 'Absenteísmo', `Status da falta/ausência alterado para ${novoStatus}`, 'Info');
        }
    } catch (e) {
        console.error(e);
        alert('Erro ao atualizar o status da ausência.');
    }
};

// =====================================================
// RENDERIZAÇÃO DA TABELA, VISUALIZAÇÃO AGRUPADA E DUPLICIDADES
// =====================================================
function gerarHtmlBadgeTipoAbs(item) {
    const badgeInss = ehAtestadoINSS(item) ? `<div style="margin-top:4px;">${gerarBadgeINSS()}</div>` : '';
    const badgeRetornoLongo = ehAtestadoLongoRH(item) ? `<div style="margin-top:4px;">${gerarBadgeStatusRetornoRH(obterStatusRetornoRH(item))}</div>` : '';
    const badgeConflito = gerarBadgeConflitoLinha(item.id);

    let badge = '';
    if (item.tipo_registro === 'ATESTADO') {
        badge = '<span style="background:rgba(96,165,250,0.2); color:var(--ccol-blue-bright); padding:3px 9px; border-radius:12px; font-size:0.74rem; font-weight:bold;">Atestado</span>' + badgeInss + badgeRetornoLongo;
    } else if (item.tipo_registro === 'LICENCA') {
        badge = '<span style="background:rgba(168,85,247,0.22); color:#d8b4fe; border: 1px solid rgba(168,85,247,0.45); padding:3px 9px; border-radius:12px; font-size:0.74rem; font-weight:bold;">Licença</span>';
    } else if (item.tipo_registro === 'FALTA') {
        const statusRh = item.status_rh || 'Pendente';
        const corStatus = statusRh === 'Tratado' ? 'var(--ccol-green-bright)' : (statusRh === 'Pendente' ? '#f59e0b' : '#3b82f6');
        badge = `<div style="display:flex; flex-direction:column; align-items:center; gap:4px;">
            <span style="background:rgba(239,68,68,0.2); color:#ef4444; padding:3px 9px; border-radius:12px; font-size:0.74rem; font-weight:bold;">Falta/Ausência</span>
            <span style="border: 1px solid ${corStatus}; color:${corStatus}; padding:1px 7px; border-radius:12px; font-size:0.68rem; font-weight:bold;">${statusRh}</span>
        </div>`;
    } else {
        badge = '<span style="background:rgba(61,220,132,0.2); color:var(--ccol-green-bright); padding:3px 9px; border-radius:12px; font-size:0.74rem; font-weight:bold;">Banco Horas</span>';
    }

    return badge + badgeConflito;
}

function gerarHtmlPeriodoAbs(item) {
    const diaSem = obterDiaSemanaCurtoAbs(item.data_inicio);
    if (item.tipo_registro === 'ATESTADO' || item.tipo_registro === 'LICENCA') {
        const ret = item.data_retorno ? formatarDataAbs(item.data_retorno) : (item.data_fim ? formatarDataAbs(item.data_fim) : '-');
        return `
            <div style="display:flex; flex-direction:column; align-items:center; gap:3px;">
                <span class="abs-date-chip">${formatarDataAbs(item.data_inicio)} <span class="abs-weekday">${diaSem}</span> <i class="fas fa-arrow-right" style="font-size:0.65rem; color:#60a5fa;"></i> <strong>${item.dias_afastamento || 1}d</strong></span>
                <span style="font-size:0.72rem; color:#94a3b8;">Retorno: <strong style="color:#60a5fa;">${ret}</strong></span>
            </div>
        `;
    }
    if (item.tipo_registro === 'FALTA') {
        return `<span class="abs-date-chip">${formatarDataAbs(item.data_inicio)} <span class="abs-weekday">${diaSem}</span></span>`;
    }
    return `
        <span class="abs-date-chip">${formatarDataAbs(item.data_inicio)} <span class="abs-weekday">${diaSem}</span></span>
        <div style="font-size:0.76rem; color:var(--ccol-green-bright); font-weight:800; margin-top:2px;">${item.quantidade_horas}h</div>
    `;
}

function gerarHtmlBotoesAcaoAbs(item) {
    return `
        <div style="display:flex; gap:5px; justify-content: flex-end;">
            ${ehAtestadoLongoRH(item) ? `<button class="btn-icon-only" onclick="window.abrirModalAutorizacaoRetornoRH('${item.id}')" title="Acompanhamento / Autorização RH"><i class="fas fa-user-check" style="color:#fbbf24;"></i></button>` : ''}
            <button class="btn-icon-only" onclick="window.editarAbsenteismo('${item.id}')" title="Editar"><i class="fas fa-edit" style="color:#3b82f6;"></i></button>
            <button class="btn-icon-only" onclick="window.excluirAbsenteismo('${item.id}')" title="Excluir"><i class="fas fa-trash" style="color:#ef4444;"></i></button>
        </div>
    `;
}

function gerarHtmlBotaoAnexoAbs(item) {
    if (item.anexo_url) {
        return `<a href="${item.anexo_url}" target="_blank" class="btn-primary-blue" style="padding:4px 8px; font-size:0.75rem; text-decoration:none; border-radius:4px;"><i class="fas fa-paperclip"></i> Ver</a>`;
    }
    const periodo = window.mapaPeriodosConsecutivosAbs[item.id];
    if (periodo && periodo.quantidadeRegistros >= 2 && periodo.semAnexoCount >= 2) {
        const tooltip = `Período consecutivo detectado (${formatarDataAbs(periodo.inicio)} a ${formatarDataAbs(periodo.fim)}). Clique para anexar 1 arquivo para todos ou unificar em 1 atestado.`;
        return `<button class="abs-btn-anexar-periodo" onclick="window.abrirModalAnexoAbs('${item.id}')" title="${tooltip}"><i class="fas fa-paperclip"></i> Anexar (${periodo.totalDias}d)</button>`;
    }
    return `<button class="btn-secondary-dark" onclick="window.abrirModalAnexoAbs('${item.id}')" style="padding:4px 8px; font-size:0.75rem; border-radius:4px;"><i class="fas fa-paperclip"></i> Anexar</button>`;
}

window.renderizarVisaoAgrupadaAbs = function(lista, somenteConflitos) {
    const container = document.getElementById('wrapperAgrupadoAbs');
    if (!container) return;

    if (!lista || lista.length === 0) {
        const msg = somenteConflitos
            ? '<i class="fas fa-check-circle" style="color:#4ade80; font-size:1.5rem; margin-bottom:8px; display:block;"></i>Nenhuma duplicidade ou sobreposição de datas encontrada no filtro atual!'
            : 'Nenhum registro encontrado para os filtros selecionados.';
        container.innerHTML = `<div style="text-align:center; color:#94a3b8; padding: 32px;">${msg}</div>`;
        return;
    }

    const grupos = {};
    lista.forEach(item => {
        const key = String(item.colaborador_id || 'sem_colab');
        if (!grupos[key]) {
            grupos[key] = {
                nome: item.rh_colaboradores ? item.rh_colaboradores.nome : 'Colaborador Removido',
                mat: item.rh_colaboradores && item.rh_colaboradores.cod_funcionario ? String(item.rh_colaboradores.cod_funcionario).padStart(4, '0') : '-',
                itens: [],
                totalDias: 0,
                totalConflitos: 0
            };
        }
        grupos[key].itens.push(item);
        const dias = parseInt(item.quantidade_horas > 0 ? (item.quantidade_horas / 8) : (item.dias_afastamento || 1), 10) || 1;
        grupos[key].totalDias += dias;
        if (window.mapaConflitosAbsenteismo[item.id]) grupos[key].totalConflitos++;
    });

    const gruposOrdenados = Object.values(grupos).sort((a, b) => {
        if (b.totalConflitos !== a.totalConflitos) return b.totalConflitos - a.totalConflitos;
        return a.nome.localeCompare(b.nome);
    });

    let html = '';
    gruposOrdenados.forEach((g, idx) => {
        const bodyId = `absGrupoBody_${idx}`;
        const temConflito = g.totalConflitos > 0;

        const linhasHtml = g.itens.map(item => {
            const conflitoInfo = window.mapaConflitosAbsenteismo[item.id];
            const rowClass = conflitoInfo ? (conflitoInfo.nivel === 'EXATO' ? 'abs-row-duplicado' : 'abs-row-sobreposto') : '';
            const dataLanc = item.created_at
                ? new Date(item.created_at).toLocaleDateString('pt-BR') + ' ' + new Date(item.created_at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
                : '-';

            const detalhes = item.tipo_registro === 'ATESTADO'
                ? `<strong style="color:var(--ccol-blue-bright);"><i class="fas fa-user-md"></i> ${item.medico_nome || '-'}</strong><br><strong style="color:#f59e0b;">CID: ${item.cid || 'N/A'}</strong> — ${item.motivo || ''}`
                : `<span>${item.motivo || '-'}</span>`;

            return `
                <tr class="${rowClass}">
                    <td style="font-size:0.78rem; color:#94a3b8;">${dataLanc}</td>
                    <td>${gerarHtmlBadgeTipoAbs(item)}</td>
                    <td>${gerarHtmlPeriodoAbs(item)}</td>
                    <td style="text-align:left;">${detalhes}</td>
                    <td>${gerarHtmlBotaoAnexoAbs(item)}</td>
                    <td>${gerarHtmlBotoesAcaoAbs(item)}</td>
                </tr>
            `;
        }).join('');

        html += `
            <div class="abs-group-card ${temConflito ? 'tem-conflito' : ''}">
                <div class="abs-group-header" onclick="window.alternarSecaoAbs('${bodyId}')">
                    <div style="display:flex; align-items:center; gap:10px;">
                        <i class="fas fa-user-circle" style="font-size:1.25rem; color:${temConflito ? '#f87171' : 'var(--ccol-blue-bright)'};"></i>
                        <div>
                            <span style="color:#94a3b8; font-size:0.8rem; font-weight:700;">[${g.mat}]</span>
                            <strong style="color:#fff; font-size:0.95rem; margin-left:4px;">${g.nome}</strong>
                        </div>
                    </div>
                    <div class="abs-group-stats">
                        <span class="abs-stat-chip"><i class="fas fa-list-ul" style="color:#60a5fa;"></i> ${g.itens.length} registro(s)</span>
                        <span class="abs-stat-chip"><i class="fas fa-calendar-times" style="color:#f59e0b;"></i> ${g.totalDias} dia(s)</span>
                        ${temConflito ? `<span class="abs-stat-chip" style="background:rgba(239,68,68,0.22); border-color:#ef4444; color:#fecaca;"><i class="fas fa-clone"></i> ${g.totalConflitos} conflito(s)</span>` : ''}
                    </div>
                </div>
                <div id="${bodyId}" class="table-modern-wrapper">
                    <table class="data-table-modern">
                        <thead>
                            <tr>
                                <th>Lançado em</th>
                                <th>Tipo / Status</th>
                                <th>Período / Data</th>
                                <th>Detalhes / Motivo</th>
                                <th>Anexo</th>
                                <th style="text-align:right;">Ações</th>
                            </tr>
                        </thead>
                        <tbody>${linhasHtml}</tbody>
                    </table>
                </div>
            </div>
        `;
    });

    container.innerHTML = html;
};

window.renderizarTabelaAbsenteismo = function() {
    const thead = document.getElementById('headerAbsenteismo');
    const tbody = document.getElementById('tbAbsenteismo');
    const wrapTabela = document.getElementById('wrapperTabelaPadraoAbs');
    const wrapAgrupado = document.getElementById('wrapperAgrupadoAbs');
    const contadorEl = document.getElementById('contadorRegistrosTabelaAbs');

    if (!thead || !tbody) return;

    if (window.abaAtualAbsenteismo === 'CONVOCADOS_EXTRA') {
        if (wrapTabela) wrapTabela.style.display = 'block';
        if (wrapAgrupado) wrapAgrupado.style.display = 'none';
        thead.innerHTML = `<th>Criado em</th><th>Colaborador</th><th>Data da Extra</th><th>Veículo Assumido</th><th>Turno Realizado</th><th>Anexo</th><th style="text-align: right;">Ações</th>`;
        tbody.innerHTML = '';

        if (contadorEl) contadorEl.textContent = `${window.listaConvocadosExtraBH.length} registro(s)`;

        if (window.listaConvocadosExtraBH.length === 0) {
            tbody.innerHTML = `<tr><td colspan="7" style="text-align:center; color:#9ca3af; padding: 20px;">Nenhum motorista convocado em dia de folga localizado.</td></tr>`;
            return;
        }

        window.listaConvocadosExtraBH.forEach(item => {
            let dataCriacao = '-';
            if (item.created_at) {
                const dateObj = new Date(item.created_at);
                dataCriacao = dateObj.toLocaleDateString('pt-BR') + ' às ' + dateObj.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
            }
            const colabNome = item.rh_colaboradores ? item.rh_colaboradores.nome : '<span style="color:#ef4444;">Removido</span>';
            const mat = item.rh_colaboradores && item.rh_colaboradores.cod_funcionario ? `[${String(item.rh_colaboradores.cod_funcionario).padStart(4, '0')}]` : '';
            const dataExtraFmt = item.data_extra ? formatarDataAbs(item.data_extra) : '-';

            const btnAnexoExtra = item.anexo_url
                ? `<a href="${item.anexo_url}" target="_blank" class="btn-primary-blue" style="padding:4px 8px; font-size:0.75rem; text-decoration:none; border-radius:4px;"><i class="fas fa-paperclip"></i> Ver</a>`
                : `<button class="btn-secondary-dark" onclick="window.abrirModalAnexoAbs('${item.id}', true)" style="padding:4px 8px; font-size:0.75rem; border-radius:4px;"><i class="fas fa-paperclip"></i> Anexar</button>`;

            tbody.innerHTML += `
                <tr>
                    <td style="font-size: 0.8rem; color: #94a3b8;">${dataCriacao}</td>
                    <td style="text-align:left;"><b><span style="color:var(--text-secondary); font-size:0.8rem;">${mat}</span> ${colabNome}</b></td>
                    <td><span style="background: rgba(16, 185, 129, 0.15); color: #10b981; padding: 3px 8px; border-radius: 12px; font-weight: bold; font-size: 0.85rem;"><i class="fas fa-calendar-day"></i> ${dataExtraFmt}</span></td>
                    <td><strong style="color: var(--ccol-blue-bright); font-size: 1.05rem;">${item.caminhao_placa || '-'}</strong></td>
                    <td><span class="search-input-dark" style="padding: 3px 8px; border-radius: 4px; font-size: 0.8rem; border: 1px solid var(--border-dim);">${item.turno || '-'}</span></td>
                    <td>${btnAnexoExtra}</td>
                    <td style="text-align: right; display:flex; justify-content: flex-end; gap:5px;">
                        <button class="btn-icon-only" onclick="window.editarBancoHorasAbs('${item.id}')" title="Editar Convocação"><i class="fas fa-edit" style="color:#3b82f6;"></i></button>
                        <button class="btn-icon-only" onclick="window.excluirConvocadoExtra('${item.id}', '${item.data_extra}', '${colabNome}')" title="Excluir Convocação"><i class="fas fa-trash" style="color:#ef4444;"></i></button>
                    </td>
                </tr>
            `;
        });
        return;
    }

    let lista = window.abaAtualAbsenteismo === 'relatorio'
        ? window.listaRelatorioFiltrada
        : window.listaAbsenteismoFiltrada;

    if (window.abaAtualAbsenteismo === 'DUPLICIDADES') {
        lista = lista.filter(item => !!window.mapaConflitosAbsenteismo[item.id]);
    } else if (window.abaAtualAbsenteismo !== 'todos' && window.abaAtualAbsenteismo !== 'relatorio') {
        lista = lista.filter(item => item.tipo_registro === window.abaAtualAbsenteismo);
    }

    if (contadorEl) {
        contadorEl.textContent = `${lista.length} registro${lista.length === 1 ? '' : 's'}`;
    }

    if (window.abaAtualAbsenteismo === 'DUPLICIDADES' || (window.modoVisualizacaoAbs === 'AGRUPADO' && window.abaAtualAbsenteismo !== 'relatorio')) {
        if (wrapTabela) wrapTabela.style.display = 'none';
        if (wrapAgrupado) wrapAgrupado.style.display = 'block';
        window.renderizarVisaoAgrupadaAbs(lista, window.abaAtualAbsenteismo === 'DUPLICIDADES');
        return;
    }

    if (wrapTabela) wrapTabela.style.display = 'block';
    if (wrapAgrupado) wrapAgrupado.style.display = 'none';

    let htmlHead = '';
    if (window.abaAtualAbsenteismo === 'todos' || window.abaAtualAbsenteismo === 'relatorio') {
        htmlHead = `<th>Lançado em</th><th>Colaborador</th><th>Tipo</th><th>Detalhes / Médico / CID</th><th>Período / Horas</th><th>Anexo</th><th>Ações</th>`;
    } else if (window.abaAtualAbsenteismo === 'ATESTADO') {
        htmlHead = `<th>Lançado em</th><th>Colaborador</th><th>Período / Data Retorno</th><th>Médico e CID</th><th>Motivo</th><th>Anexo</th><th>Ações</th>`;
    } else if (window.abaAtualAbsenteismo === 'LICENCA') {
        htmlHead = `<th>Lançado em</th><th>Colaborador</th><th>Tipo de Licença</th><th>Período / Retorno</th><th>Dias</th><th>Anexo</th><th>Ações</th>`;
    } else if (window.abaAtualAbsenteismo === 'FALTA') {
        htmlHead = `<th>Lançado em</th><th>Colaborador</th><th>Data da Falta</th><th>Classificação</th><th>Status RH</th><th>Anexo</th><th>Ações</th>`;
    } else if (window.abaAtualAbsenteismo === 'BANCO_HORAS') {
        htmlHead = `<th>Lançado em</th><th>Colaborador</th><th>Data Referência</th><th>Horas Lançadas</th><th>Motivo Lançamento</th><th>Anexo</th><th>Ações</th>`;
    }

    thead.innerHTML = htmlHead;
    tbody.innerHTML = '';

    if (lista.length === 0) {
        tbody.innerHTML = `<tr><td colspan="7" style="text-align:center; color:#94a3b8; padding: 24px;">Nenhum registro encontrado nesta visualização.</td></tr>`;
        return;
    }

    lista.forEach(item => {
        let dataLancamento = '-';
        if (item.created_at) {
            const dateObj = new Date(item.created_at);
            dataLancamento = dateObj.toLocaleDateString('pt-BR') + ' às ' + dateObj.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
        }

        const nomeColaborador = item.rh_colaboradores ? item.rh_colaboradores.nome : '<span style="color:#ef4444;">Removido</span>';
        const mat = item.rh_colaboradores && item.rh_colaboradores.cod_funcionario
            ? `[${String(item.rh_colaboradores.cod_funcionario).padStart(4, '0')}]`
            : '';

        const btnAcoes = gerarHtmlBotoesAcaoAbs(item);
        const btnAnexo = gerarHtmlBotaoAnexoAbs(item);
        const badgeInss = ehAtestadoINSS(item) ? `<div style="margin-top:4px;">${gerarBadgeINSS()}</div>` : '';
        const badgeRetornoLongo = ehAtestadoLongoRH(item) ? `<div style="margin-top:4px;">${gerarBadgeStatusRetornoRH(obterStatusRetornoRH(item))}</div>` : '';
        const badgeConflito = gerarBadgeConflitoLinha(item.id);
        const conflitoInfo = window.mapaConflitosAbsenteismo[item.id];

        const tr = document.createElement('tr');
        if (conflitoInfo) {
            tr.className = conflitoInfo.nivel === 'EXATO' ? 'abs-row-duplicado' : 'abs-row-sobreposto';
        }

        if (window.abaAtualAbsenteismo === 'todos' || window.abaAtualAbsenteismo === 'relatorio') {
            const detalhesHTML = item.tipo_registro === 'ATESTADO'
                ? `<strong style="color:var(--ccol-blue-bright);"><i class="fas fa-user-md"></i> ${item.medico_nome || '-'}</strong><br><strong style="color:#f59e0b;">CID: ${item.cid || 'N/A'}</strong> - ${item.motivo || ''}`
                : `<span>${item.motivo || '-'}</span>`;

            tr.innerHTML = `
                <td style="font-size: 0.78rem; color: #94a3b8;">${dataLancamento}</td>
                <td style="text-align:left;"><b><span style="color:var(--text-secondary); font-size:0.8rem;">${mat}</span> ${nomeColaborador}</b></td>
                <td>${gerarHtmlBadgeTipoAbs(item)}</td>
                <td style="text-align:left;">${detalhesHTML}</td>
                <td>${gerarHtmlPeriodoAbs(item)}</td>
                <td>${btnAnexo}</td>
                <td>${btnAcoes}</td>
            `;
        } else if (window.abaAtualAbsenteismo === 'ATESTADO') {
            tr.innerHTML = `
                <td style="font-size: 0.78rem; color: #94a3b8;">${dataLancamento}</td>
                <td style="text-align:left;"><b>${mat} ${nomeColaborador}</b>${badgeConflito}</td>
                <td>
                    ${gerarHtmlPeriodoAbs(item)}
                    ${badgeInss}
                    ${badgeRetornoLongo}
                </td>
                <td style="text-align:left;"><strong style="color:#f59e0b;">CID: ${item.cid || 'N/A'}</strong><br>${item.medico_nome || '-'}</td>
                <td style="text-align:left;">${item.motivo || '-'}</td>
                <td>${btnAnexo}</td>
                <td>${btnAcoes}</td>
            `;
        } else if (window.abaAtualAbsenteismo === 'LICENCA') {
            tr.innerHTML = `
                <td style="font-size: 0.78rem; color: #94a3b8;">${dataLancamento}</td>
                <td style="text-align:left;"><b>${mat} ${nomeColaborador}</b>${badgeConflito}</td>
                <td><span style="background:rgba(168,85,247,0.2); color:#d8b4fe; border:1px solid rgba(168,85,247,0.4); padding:3px 8px; border-radius:12px; font-size:0.78rem; font-weight:bold;">${item.motivo || 'Licença'}</span></td>
                <td>${gerarHtmlPeriodoAbs(item)}</td>
                <td><strong style="color:#d8b4fe;">${item.dias_afastamento || 1} dia(s)</strong></td>
                <td>${btnAnexo}</td>
                <td>${btnAcoes}</td>
            `;
        } else if (window.abaAtualAbsenteismo === 'FALTA') {
            const statusRh = item.status_rh || 'Pendente';
            const corStatus = statusRh === 'Tratado' ? 'var(--ccol-green-bright)' : (statusRh === 'Pendente' ? '#f59e0b' : '#3b82f6');
            const selectStatus = `<select class="dark-select" onchange="window.alterarStatusRH('${item.id}', this.value)" style="background: rgba(0,0,0,0.3); color: ${corStatus}; border: 1px solid ${corStatus}; padding: 4px; border-radius: 4px; font-weight: bold; outline: none;">
                <option value="Pendente" style="background-color: #1e293b; color: #ffffff;" ${statusRh === 'Pendente' ? 'selected' : ''}>Pendente</option>
                <option value="Aprovado" style="background-color: #1e293b; color: #ffffff;" ${statusRh === 'Aprovado' ? 'selected' : ''}>Aprovado</option>
                <option value="Tratado" style="background-color: #1e293b; color: #ffffff;" ${statusRh === 'Tratado' ? 'selected' : ''}>Tratado</option>
            </select>`;

            tr.innerHTML = `
                <td style="font-size: 0.78rem; color: #94a3b8;">${dataLancamento}</td>
                <td style="text-align:left;"><b>${mat} ${nomeColaborador}</b>${badgeConflito}</td>
                <td>${gerarHtmlPeriodoAbs(item)}</td>
                <td style="text-align:left;">${item.motivo || '-'}</td>
                <td>${selectStatus}</td>
                <td>${btnAnexo}</td>
                <td>${btnAcoes}</td>
            `;
        } else if (window.abaAtualAbsenteismo === 'BANCO_HORAS') {
            tr.innerHTML = `
                <td style="font-size: 0.78rem; color: #94a3b8;">${dataLancamento}</td>
                <td style="text-align:left;"><b>${mat} ${nomeColaborador}</b>${badgeConflito}</td>
                <td>${gerarHtmlPeriodoAbs(item)}</td>
                <td><span style="color:var(--ccol-green-bright); font-weight:bold;">${item.quantidade_horas} hrs</span></td>
                <td style="text-align:left;">${item.motivo || '-'}</td>
                <td>${btnAnexo}</td>
                <td>${btnAcoes}</td>
            `;
        }

        tbody.appendChild(tr);
    });
};

// =====================================================
// MULTI-DATAS DE FALTA E MODAL DE LANÇAMENTO / EDIÇÃO
// =====================================================
window.adicionarDataFalta = function() {
    const inputData = document.getElementById('absDataInicio');
    if (!inputData) return;

    const dataVal = inputData.value;
    if (!dataVal) {
        alert('Selecione uma data no calendário antes de clicar no "+".');
        return;
    }

    if (window.datasMultiplasFalta.includes(dataVal)) {
        alert('Esta data já foi adicionada na lista.');
        return;
    }

    window.datasMultiplasFalta.push(dataVal);
    window.renderizarMultiDatas();
    inputData.value = '';
    window.verificarConflitoNoModalAbs();
};

window.removerDataFalta = function(dataStr) {
    window.datasMultiplasFalta = window.datasMultiplasFalta.filter(d => d !== dataStr);
    window.renderizarMultiDatas();
    window.verificarConflitoNoModalAbs();
};

window.renderizarMultiDatas = function() {
    const container = document.getElementById('containerMultiDatas');
    if (!container) return;

    container.innerHTML = '';
    window.datasMultiplasFalta.sort().forEach(dataStr => {
        const dataFormatada = formatarDataAbs(dataStr);

        container.innerHTML += `
            <div style="background: rgba(59, 130, 246, 0.2); border: 1px solid var(--ccol-blue-bright); color: #fff; padding: 4px 10px; border-radius: 20px; font-size: 0.8rem; display: flex; align-items: center; gap: 8px;">
                <i class="fas fa-calendar-day" style="color: var(--ccol-blue-bright);"></i> ${dataFormatada}
                <i class="fas fa-times" style="color: #ef4444; cursor: pointer;" onclick="window.removerDataFalta('${dataStr}')" title="Remover"></i>
            </div>
        `;
    });
};

window.abrirModalAbsenteismo = function(tipo) {
    const selectColaborador = document.getElementById('absColaborador');
    if (selectColaborador) {
        selectColaborador.innerHTML = '<option value="" style="background: #1e293b; color: #fff;">Selecione um colaborador...</option>';
        window.listaParaSelectColaboradores.forEach(c => {
            const matricula = c.cod_funcionario ? String(c.cod_funcionario).padStart(4, '0') : '-';
            selectColaborador.innerHTML += `<option value="${c.id}" style="background: #1e293b; color: #fff;">${c.nome} [${matricula}]</option>`;
        });
    }

    const setValueSafe = (id, val) => { const el = document.getElementById(id); if (el) el.value = val; };
    const setDisplaySafe = (id, val) => { const el = document.getElementById(id); if (el) el.style.display = val; };
    const setTextSafe = (id, val) => { const el = document.getElementById(id); if (el) el.innerText = val; };

    setValueSafe('absEditId', '');
    setValueSafe('absTipoRegistro', tipo);
    setValueSafe('absDataInicio', '');
    setValueSafe('absDias', '');
    setValueSafe('absHoras', '');
    setValueSafe('absDataRetorno', '');
    setValueSafe('absCid', '');
    setValueSafe('absMotivo', '');
    setValueSafe('absMedicoNome', '');
    setValueSafe('absMedicoCrm', '');
    setValueSafe('absAnexo', '');
    setValueSafe('absObservacoes', '');
    setTextSafe('absCidDescricao', '');
    window.__ultimoMotivoAutoCidAbs = '';
    window.fecharDropdownCidAbs();
    setDisplaySafe('alertaConflitoModalAbs', 'none');
    setDisplaySafe('alertaAtestadoINSS', 'none');
    setDisplaySafe('alertaAtestadoLongoRH', 'none');

    window.datasMultiplasFalta = [];
    const containerMultiDatas = document.getElementById('containerMultiDatas');
    const btnAddMulti = document.getElementById('btnAdicionarMultiData');
    const labelDataInicio = document.getElementById('labelDataInicio');
    const lblAnexo = document.getElementById('labelAnexoDinamico');

    if (containerMultiDatas) {
        containerMultiDatas.innerHTML = '';
        containerMultiDatas.style.display = tipo === 'FALTA' ? 'flex' : 'none';
    }
    if (btnAddMulti) btnAddMulti.style.display = tipo === 'FALTA' ? 'block' : 'none';

    setDisplaySafe('grupoClassificacao', 'none');
    setDisplaySafe('grupoTipoLicenca', 'none');

    const tituloModal = document.getElementById('absModalTitulo');
    const lblMotivo = document.getElementById('labelMotivoDinamico');

    if (tipo === 'ATESTADO') {
        if (tituloModal) tituloModal.innerHTML = '<i class="fas fa-notes-medical" style="color:var(--ccol-blue-bright);"></i> Lançar Atestado';
        if (labelDataInicio) labelDataInicio.innerText = 'Data de Início *';
        if (lblAnexo) lblAnexo.innerText = 'Anexar Atestado / Documento (PDF ou Imagem)';
        setDisplaySafe('grupoDiasAtestado', 'block');
        setDisplaySafe('grupoHorasAusencia', 'none');
        setDisplaySafe('grupoDataRetorno', 'block');
        setDisplaySafe('grupoMedicoNome', 'block');
        setDisplaySafe('grupoMedicoCrm', 'block');
        setDisplaySafe('grupoCid', 'block');
        setDisplaySafe('grupoAnexo', 'block');
        setDisplaySafe('grupoMotivo', 'block');
        if (lblMotivo) lblMotivo.innerText = 'Motivo / Resumo *';
    } else if (tipo === 'LICENCA') {
        if (tituloModal) tituloModal.innerHTML = '<i class="fas fa-file-signature" style="color:#c084fc;"></i> Lançar Licença';
        if (labelDataInicio) labelDataInicio.innerText = 'Data de Início da Licença *';
        if (lblAnexo) lblAnexo.innerText = 'Anexar Comprovante / Certidão / Documento (PDF ou Imagem)';
        setDisplaySafe('grupoDiasAtestado', 'block');
        setDisplaySafe('grupoHorasAusencia', 'none');
        setDisplaySafe('grupoDataRetorno', 'block');
        setDisplaySafe('grupoMedicoNome', 'none');
        setDisplaySafe('grupoMedicoCrm', 'none');
        setDisplaySafe('grupoCid', 'none');
        setDisplaySafe('grupoAnexo', 'block');

        setDisplaySafe('grupoTipoLicenca', 'block');
        setValueSafe('absTipoLicencaSelect', 'Licença Paternidade');
        window.verificarTipoLicencaOutros();

        if (lblMotivo) lblMotivo.innerText = 'Especifique a Licença *';
    } else if (tipo === 'FALTA') {
        if (tituloModal) tituloModal.innerHTML = '<i class="fas fa-user-times" style="color:#ef4444;"></i> Lançar Falta / Ausência';
        if (labelDataInicio) labelDataInicio.innerText = 'Selecione a(s) Data(s) da Falta *';
        setDisplaySafe('grupoDiasAtestado', 'none');
        setDisplaySafe('grupoHorasAusencia', 'none');
        setDisplaySafe('grupoDataRetorno', 'none');
        setDisplaySafe('grupoMedicoNome', 'none');
        setDisplaySafe('grupoMedicoCrm', 'none');
        setDisplaySafe('grupoCid', 'none');
        setDisplaySafe('grupoAnexo', 'none');

        setDisplaySafe('grupoClassificacao', 'block');
        setValueSafe('absClassificacaoSelect', 'Falta Injustificada');
        window.verificarClassificacaoOutros();

        if (lblMotivo) lblMotivo.innerText = 'Descreva o Motivo *';
    } else if (tipo === 'BANCO_HORAS') {
        if (tituloModal) tituloModal.innerHTML = '<i class="fas fa-business-time" style="color:var(--ccol-green-bright);"></i> Lançar Banco de Horas';
        if (labelDataInicio) labelDataInicio.innerText = 'Data de Ocorrência *';
        setDisplaySafe('grupoDiasAtestado', 'none');
        setDisplaySafe('grupoHorasAusencia', 'block');
        setDisplaySafe('grupoDataRetorno', 'none');
        setDisplaySafe('grupoMedicoNome', 'none');
        setDisplaySafe('grupoMedicoCrm', 'none');
        setDisplaySafe('grupoCid', 'none');
        setDisplaySafe('grupoAnexo', 'none');
        setDisplaySafe('grupoMotivo', 'block');
        if (lblMotivo) lblMotivo.innerText = 'Motivo (Crédito ou Débito) *';
    }

    const modal = document.getElementById('modalAbsenteismo');
    if (modal) {
        modal.classList.add('show');
        modal.style.display = 'flex';
    }
};

window.editarAbsenteismo = function(id) {
    const item = window.listaAbsenteismo.find(x => String(x.id) === String(id));
    if (!item) return;

    window.abrirModalAbsenteismo(item.tipo_registro);

    const setValueSafe = (elementId, val) => { const el = document.getElementById(elementId); if (el) el.value = val; };
    const setHtmlSafe = (elementId, val) => { const el = document.getElementById(elementId); if (el) el.innerHTML = val; };

    setHtmlSafe('absModalTitulo', '<i class="fas fa-edit" style="color:var(--ccol-blue-bright);"></i> Editar Registro');
    setValueSafe('absEditId', item.id);
    setValueSafe('absColaborador', item.colaborador_id || '');
    setValueSafe('absDataInicio', normalizarDataIsoAbs(item.data_inicio) || '');
    setValueSafe('absDias', item.dias_afastamento || '');
    setValueSafe('absHoras', item.quantidade_horas || '');
    setValueSafe('absDataRetorno', normalizarDataIsoAbs(item.data_retorno) || '');
    setValueSafe('absCid', item.cid || '');
    setValueSafe('absMotivo', item.motivo || '');
    setValueSafe('absMedicoNome', item.medico_nome || '');
    setValueSafe('absMedicoCrm', item.medico_crm || '');
    setValueSafe('absObservacoes', item.observacoes || '');

    if (item.tipo_registro === 'ATESTADO') {
        const qtdDias = Number(item.dias_afastamento || 0);
        const alertaInss = document.getElementById('alertaAtestadoINSS');
        const alertaLongo = document.getElementById('alertaAtestadoLongoRH');
        if (alertaInss) alertaInss.style.display = qtdDias >= 15 ? 'block' : 'none';
        if (alertaLongo) alertaLongo.style.display = (qtdDias > 7 && qtdDias < 15) ? 'block' : 'none';
    }

    if (item.tipo_registro === 'LICENCA') {
        const selectLic = document.getElementById('absTipoLicencaSelect');
        if (selectLic) {
            const licencasPadrao = [
                'Licença Paternidade', 'Licença Maternidade', 'Licença Óbito',
                'Licença Casamento', 'Licença Não Remunerada', 'Licença Remunerada',
                'Doação de Sangue', 'Alistamento Militar'
            ];
            if (licencasPadrao.includes(item.motivo)) {
                selectLic.value = item.motivo;
                const gMot = document.getElementById('grupoMotivo');
                if (gMot) gMot.style.display = 'none';
            } else {
                selectLic.value = 'Outros';
                const gMot = document.getElementById('grupoMotivo');
                if (gMot) gMot.style.display = 'block';
            }
        }
    }

    if (item.tipo_registro === 'FALTA') {
        const selectClass = document.getElementById('absClassificacaoSelect');
        if (selectClass) {
            const motivosPadrao = ['Falta Injustificada', 'Falta Justificada', 'Troca de dia', 'Suspensão Disciplinar'];
            if (motivosPadrao.includes(item.motivo)) {
                selectClass.value = item.motivo;
                const gMot = document.getElementById('grupoMotivo');
                if (gMot) gMot.style.display = 'none';
            } else {
                selectClass.value = 'Outros';
                const gMot = document.getElementById('grupoMotivo');
                if (gMot) gMot.style.display = 'block';
            }
        }
        const btnAdd = document.getElementById('btnAdicionarMultiData');
        if (btnAdd) btnAdd.style.display = 'none';
        const cntMulti = document.getElementById('containerMultiDatas');
        if (cntMulti) cntMulti.style.display = 'none';
    }

    window.buscarDescricaoCidAbs();
    window.verificarConflitoNoModalAbs();
};

window.fecharModalAbsenteismo = function() {
    const modal = document.getElementById('modalAbsenteismo');
    if (modal) {
        modal.classList.remove('show');
        modal.style.display = 'none';
    }
};

window.verificarTipoLicencaOutros = function() {
    const select = document.getElementById('absTipoLicencaSelect');
    const grupoMotivo = document.getElementById('grupoMotivo');
    const inputMotivo = document.getElementById('absMotivo');

    if (!select || !grupoMotivo || !inputMotivo) return;

    if (select.value === 'Outros') {
        grupoMotivo.style.display = 'block';
        inputMotivo.value = '';
    } else {
        grupoMotivo.style.display = 'none';
        inputMotivo.value = select.value;
    }
};

window.verificarClassificacaoOutros = function() {
    const select = document.getElementById('absClassificacaoSelect');
    const grupoMotivo = document.getElementById('grupoMotivo');
    const inputMotivo = document.getElementById('absMotivo');

    if (!select || !grupoMotivo || !inputMotivo) return;

    if (select.value === 'Outros') {
        grupoMotivo.style.display = 'block';
        inputMotivo.value = '';
    } else {
        grupoMotivo.style.display = 'none';
        inputMotivo.value = select.value;
    }
};

window.calcularDataRetornoAbs = function() {
    const dataEl = document.getElementById('absDataInicio');
    const diasEl = document.getElementById('absDias');
    const retEl = document.getElementById('absDataRetorno');
    const tipoEl = document.getElementById('absTipoRegistro');
    const alertaInss = document.getElementById('alertaAtestadoINSS');
    const alertaLongo = document.getElementById('alertaAtestadoLongoRH');

    if (!dataEl || !diasEl || !retEl) return;

    const dataStr = normalizarDataIsoAbs(dataEl.value);
    const dias = parseInt(diasEl.value, 10);
    const ehAtestado = !tipoEl || tipoEl.value === 'ATESTADO';

    if (alertaInss) {
        alertaInss.style.display = (ehAtestado && !isNaN(dias) && dias >= 15) ? 'block' : 'none';
    }
    if (alertaLongo) {
        alertaLongo.style.display = (ehAtestado && !isNaN(dias) && dias > 7 && dias < 15) ? 'block' : 'none';
    }

    if (dataStr && !isNaN(dias) && dias > 0) {
        retEl.value = somarDiasIsoAbs(dataStr, dias);
    } else {
        retEl.value = '';
    }
};

window.salvarAbsenteismo = async function() {
    const colabEl = document.getElementById('absColaborador');
    const tipoEl = document.getElementById('absTipoRegistro');
    const motivoEl = document.getElementById('absMotivo');

    if (!colabEl || !tipoEl || !motivoEl) {
        alert('Erro: Formulário não carregado corretamente no módulo atual.');
        return;
    }

    const colaboradorId = colabEl.value;
    const tipo = tipoEl.value;
    const motivo = motivoEl.value;

    const editIdEl = document.getElementById('absEditId');
    const editId = editIdEl ? editIdEl.value : '';

    const dataIniEl = document.getElementById('absDataInicio');
    const dataInputVal = dataIniEl ? normalizarDataIsoAbs(dataIniEl.value) : '';

    let datasParaSalvar = [];

    if (tipo === 'FALTA' && !editId) {
        if (dataInputVal && !window.datasMultiplasFalta.includes(dataInputVal)) {
            datasParaSalvar.push(dataInputVal);
        }
        datasParaSalvar.push(...window.datasMultiplasFalta);

        if (datasParaSalvar.length === 0) {
            alert('Por favor, informe ao menos uma data de falta ou ausência.');
            return;
        }
    } else {
        if (!dataInputVal) {
            alert('Por favor, informe a Data da Ocorrência.');
            return;
        }
        datasParaSalvar.push(dataInputVal);
    }

    if (!colaboradorId || !motivo) {
        alert('Por favor, preencha o Colaborador e o Motivo.');
        return;
    }

    const ehAtestadoOuLicenca = (tipo === 'ATESTADO' || tipo === 'LICENCA');
    const diasInformados = ehAtestadoOuLicenca ? parseInt(document.getElementById('absDias')?.value, 10) : 1;
    if (ehAtestadoOuLicenca && (isNaN(diasInformados) || diasInformados < 1)) {
        alert('Por favor, informe a Quantidade de Dias (mínimo 1).');
        return;
    }

    const conflitos = buscarConflitosParaLancamento(colaboradorId, tipo, datasParaSalvar, diasInformados, editId);
    if (conflitos.length > 0) {
        const resumoLista = conflitos.slice(0, 5).map(c => {
            const per = c.intEx.inicio === c.intEx.fim ? formatarDataAbs(c.intEx.inicio) : `${formatarDataAbs(c.intEx.inicio)} a ${formatarDataAbs(c.intEx.fim)}`;
            return `• ${nomeAmigavelTipoAbs(c.existente.tipo_registro)} em ${per} (${c.existente.motivo || 'Sem motivo'})`;
        }).join('\n');

        let continuar = false;
        if (typeof Swal !== 'undefined') {
            const res = await Swal.fire({
                icon: 'warning',
                title: 'Duplicidade / Conflito de Data!',
                html: `<div style="text-align:left; font-size:0.9rem; line-height:1.5;">
                    Este colaborador já possui lançamento no mesmo período:<br><br>
                    <pre style="white-space:pre-wrap; font-family:inherit; background:rgba(0,0,0,0.25); padding:10px; border-radius:6px; color:#fecaca; margin:0;">${resumoLista}</pre>
                    <br>Deseja realmente gravar mesmo assim?
                </div>`,
                showCancelButton: true,
                confirmButtonText: 'Gravar mesmo assim',
                cancelButtonText: 'Cancelar e revisar',
                confirmButtonColor: '#ef4444',
                background: '#1e293b',
                color: '#fff'
            });
            continuar = res.isConfirmed;
        } else {
            continuar = confirm(`ATENÇÃO: Já existe lançamento para este colaborador na mesma data/período:\n\n${resumoLista}\n\nDeseja gravar mesmo assim?`);
        }

        if (!continuar) return;
    }

    const btnSalvar = document.getElementById('btnSalvarAbsenteismo');
    const txtOriginal = btnSalvar ? btnSalvar.innerHTML : 'Gravar';
    if (btnSalvar) {
        btnSalvar.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Processando...';
        btnSalvar.disabled = true;
    }

    let anexoUrlFinal = null;
    const fileInput = document.getElementById('absAnexo');

    try {
        if (ehAtestadoOuLicenca && fileInput && fileInput.files.length > 0) {
            const file = fileInput.files[0];
            const fileExt = file.name.split('.').pop();
            const prefixo = tipo === 'LICENCA' ? 'licenca' : 'colab';
            const fileName = `${Date.now()}_${prefixo}${colaboradorId}.${fileExt}`;

            const { error } = await window.supabaseClient.storage.from('atestados').upload(fileName, file, { upsert: true });
            if (error) throw error;

            const { data: publicUrlData } = window.supabaseClient.storage.from('atestados').getPublicUrl(fileName);
            anexoUrlFinal = publicUrlData.publicUrl;
        }

        const getValSafe = (id, isNum = false, isFloat = false) => {
            const el = document.getElementById(id);
            if (!el) return isNum || isFloat ? (isFloat ? 0 : null) : null;
            if (isNum) return parseInt(el.value, 10) || null;
            if (isFloat) return parseFloat(el.value) || 0;
            return el.value;
        };

        const diasAfastamento = ehAtestadoOuLicenca ? (getValSafe('absDias', true) || 1) : null;
        const dataRetornoCalculada = ehAtestadoOuLicenca
            ? (somarDiasIsoAbs(dataInputVal, diasAfastamento) || normalizarDataIsoAbs(getValSafe('absDataRetorno')) || null)
            : null;
        const precisaAutorizacaoRH = tipo === 'ATESTADO' && diasAfastamento > 7;
        const ehINSS = tipo === 'ATESTADO' && diasAfastamento >= 15;

        if (editId) {
            const regAntigo = window.listaAbsenteismo.find(x => String(x.id) === String(editId));
            const dadosUpdate = {
                colaborador_id: colaboradorId,
                tipo_registro: tipo,
                data_inicio: dataInputVal,
                dias_afastamento: diasAfastamento,
                data_retorno: dataRetornoCalculada,
                quantidade_horas: !ehAtestadoOuLicenca ? getValSafe('absHoras', false, true) : 0,
                cid: tipo === 'ATESTADO' ? (getValSafe('absCid') || '').toUpperCase() : null,
                motivo: motivo,
                observacoes: getValSafe('absObservacoes') || '',
                medico_nome: tipo === 'ATESTADO' ? getValSafe('absMedicoNome') : null,
                medico_crm: tipo === 'ATESTADO' ? getValSafe('absMedicoCrm') : null,
                requer_autorizacao_rh: precisaAutorizacaoRH,
                afastamento_inss: ehINSS
            };

            if (precisaAutorizacaoRH) {
                dadosUpdate.status_retorno_rh = (regAntigo && regAntigo.status_retorno_rh) ? regAntigo.status_retorno_rh : 'Aguardando RH';
            } else {
                dadosUpdate.status_retorno_rh = null;
                dadosUpdate.observacao_retorno_rh = null;
                dadosUpdate.autorizado_retorno_por = null;
                dadosUpdate.autorizado_retorno_em = null;
            }

            if (anexoUrlFinal) dadosUpdate.anexo_url = anexoUrlFinal;

            await window.supabaseClient.from('rh_absenteismo').update(dadosUpdate).eq('id', editId);

            if (typeof window.registrarLogAuditoria === 'function') {
                window.registrarLogAuditoria('RH', 'Absenteísmo', `Edição de registro (ID: ${editId})`, 'Info');
            }
        } else {
            for (const dataOcorrencia of datasParaSalvar) {
                const dados = {
                    colaborador_id: colaboradorId,
                    tipo_registro: tipo,
                    data_inicio: normalizarDataIsoAbs(dataOcorrencia),
                    dias_afastamento: diasAfastamento,
                    data_retorno: dataRetornoCalculada,
                    quantidade_horas: !ehAtestadoOuLicenca ? getValSafe('absHoras', false, true) : 0,
                    cid: tipo === 'ATESTADO' ? (getValSafe('absCid') || '').toUpperCase() : null,
                    motivo: motivo,
                    status_rh: tipo === 'FALTA' ? 'Pendente' : null,
                    observacoes: getValSafe('absObservacoes') || '',
                    medico_nome: tipo === 'ATESTADO' ? getValSafe('absMedicoNome') : null,
                    medico_crm: tipo === 'ATESTADO' ? getValSafe('absMedicoCrm') : null,
                    anexo_url: anexoUrlFinal,
                    requer_autorizacao_rh: precisaAutorizacaoRH,
                    status_retorno_rh: precisaAutorizacaoRH ? 'Aguardando RH' : null,
                    afastamento_inss: ehINSS
                };

                await db.addAbsenteismo(dados);
            }

            if (typeof window.registrarLogAuditoria === 'function') {
                window.registrarLogAuditoria('RH', 'Absenteísmo', `Lançamento de ${tipo} efetuado para ${ehAtestadoOuLicenca ? diasAfastamento : datasParaSalvar.length} dia(s)`, 'Alerta');
            }
        }

        window.fecharModalAbsenteismo();

        if (document.getElementById('tbAbsenteismo')) {
            await window.carregarAbsenteismo();
        } else {
            alert('Registro salvo com sucesso!');
            if (typeof window.renderizarTabelaEscala === 'function') {
                window.renderizarTabelaEscala();
            }
        }

    } catch (e) {
        console.error(e);
        alert('Erro ao salvar registro. Verifique os campos e conexão.');
    } finally {
        if (btnSalvar) {
            btnSalvar.innerHTML = txtOriginal;
            btnSalvar.disabled = false;
        }
    }
};

// =====================================================
// ANEXO INTELIGENTE (PERÍODO CONSECUTIVO + UNIFICAÇÃO)
// =====================================================
window.alternarModoAnexoPeriodoAbs = function() {
    const modo = document.querySelector('input[name="modoAnexoPeriodoAbs"]:checked')?.value || 'ANEXAR_TODOS';
    const camposUnif = document.getElementById('camposUnificarAtestadoAnexo');
    if (camposUnif) {
        camposUnif.style.display = modo === 'UNIFICAR_ATESTADO' ? 'grid' : 'none';
    }
};

window.abrirModalAnexoAbs = function(id) {
    const inputAnexoId = document.getElementById('absAnexoId');
    const inputAnexoFile = document.getElementById('fileAnexoAbs');
    const modalAnexo = document.getElementById('modalAnexoAbs');
    const blocoPeriodo = document.getElementById('blocoPeriodoDetectadoAnexo');
    const listaDiasEl = document.getElementById('listaDiasPeriodoAnexo');
    const tituloPeriodoEl = document.getElementById('tituloPeriodoDetectadoAnexo');
    const camposUnif = document.getElementById('camposUnificarAtestadoAnexo');

    if (inputAnexoId) inputAnexoId.value = id;
    if (inputAnexoFile) inputAnexoFile.value = '';

    const radioPadrao = document.querySelector('input[name="modoAnexoPeriodoAbs"][value="ANEXAR_TODOS"]');
    if (radioPadrao) radioPadrao.checked = true;
    if (camposUnif) camposUnif.style.display = 'none';
    if (document.getElementById('anexoUnifMedico')) document.getElementById('anexoUnifMedico').value = '';
    if (document.getElementById('anexoUnifCid')) document.getElementById('anexoUnifCid').value = '';
    if (document.getElementById('anexoUnifMotivo')) document.getElementById('anexoUnifMotivo').value = '';

    const periodo = window.mapaPeriodosConsecutivosAbs[id];
    if (periodo && periodo.quantidadeRegistros >= 2 && blocoPeriodo && listaDiasEl) {
        const nomeColab = periodo.itens[0]?.rh_colaboradores?.nome || 'Colaborador';
        if (tituloPeriodoEl) {
            tituloPeriodoEl.textContent = `Período consecutivo detectado: ${formatarDataAbs(periodo.inicio)} a ${formatarDataAbs(periodo.fim)} (${periodo.totalDias} dias)`;
        }

        listaDiasEl.innerHTML = periodo.itens.map(it => {
            const checked = !it.anexo_url || String(it.id) === String(id) ? 'checked' : '';
            const statusAnexo = it.anexo_url
                ? '<span style="color:#4ade80; font-size:0.72rem;"><i class="fas fa-check"></i> Já tem anexo</span>'
                : '<span style="color:#f59e0b; font-size:0.72rem;">Sem anexo</span>';
            return `
                <label class="abs-periodo-item" style="cursor:pointer;">
                    <div style="display:flex; align-items:center; gap:8px;">
                        <input type="checkbox" class="chkDiaPeriodoAnexo" value="${it.id}" ${checked}>
                        <span><strong>${formatarDataAbs(it.data_inicio)}</strong> (${obterDiaSemanaCurtoAbs(it.data_inicio)}) — ${nomeAmigavelTipoAbs(it.tipo_registro)}</span>
                    </div>
                    ${statusAnexo}
                </label>
            `;
        }).join('');

        const subEl = document.getElementById('subtituloModalAnexoAbs');
        if (subEl) {
            subEl.innerHTML = `Colaborador: <strong style="color:#fff;">${nomeColab}</strong>. Envie o arquivo uma única vez para aplicar ao período.`;
        }
        blocoPeriodo.style.display = 'block';
    } else {
        if (blocoPeriodo) blocoPeriodo.style.display = 'none';
        const subEl = document.getElementById('subtituloModalAnexoAbs');
        if (subEl) {
            subEl.textContent = 'Selecione um arquivo (PDF ou Imagem) para anexar a este registro de absenteísmo.';
        }
    }

    if (modalAnexo) {
        modalAnexo.classList.add('show');
        modalAnexo.style.display = 'flex';
    }
};

window.fecharModalAnexoAbs = function() {
    const modal = document.getElementById('modalAnexoAbs');
    if (modal) {
        modal.classList.remove('show');
        modal.style.display = 'none';
    }
};

window.salvarAnexoAbs = async function() {
    const inputId = document.getElementById('absAnexoId');
    const fileInput = document.getElementById('fileAnexoAbs');

    if (!inputId || !fileInput || fileInput.files.length === 0) {
        alert('Selecione um arquivo (PDF ou Imagem) para anexar.');
        return;
    }

    const idPrincipal = inputId.value;
    const blocoPeriodoVisivel = document.getElementById('blocoPeriodoDetectadoAnexo')?.style.display !== 'none';
    let idsSelecionados = [idPrincipal];

    if (blocoPeriodoVisivel) {
        const marcados = Array.from(document.querySelectorAll('.chkDiaPeriodoAnexo:checked')).map(el => el.value);
        if (marcados.length === 0) {
            alert('Marque ao menos um dia do período para aplicar o anexo.');
            return;
        }
        idsSelecionados = marcados;
    }

    const modo = blocoPeriodoVisivel
        ? (document.querySelector('input[name="modoAnexoPeriodoAbs"]:checked')?.value || 'ANEXAR_TODOS')
        : 'ANEXAR_TODOS';

    const btnSalvar = document.getElementById('btnSalvarAnexoAbs');
    const txtOriginal = btnSalvar ? btnSalvar.innerHTML : 'Salvar Anexo';

    if (btnSalvar) {
        btnSalvar.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Enviando...';
        btnSalvar.disabled = true;
    }

    try {
        const file = fileInput.files[0];
        const fileExt = file.name.split('.').pop();
        const fileName = `${Date.now()}_abs_${idPrincipal}.${fileExt}`;

        const { error: uploadError } = await window.supabaseClient.storage.from('atestados').upload(fileName, file, { upsert: true });
        if (uploadError) throw uploadError;

        const { data: publicUrlData } = window.supabaseClient.storage.from('atestados').getPublicUrl(fileName);
        const anexoUrlFinal = publicUrlData.publicUrl;

        if (modo === 'UNIFICAR_ATESTADO' && idsSelecionados.length >= 2) {
            const itensSelecionados = (window.listaAbsenteismo || [])
                .filter(it => idsSelecionados.includes(String(it.id)))
                .sort((a, b) => normalizarDataIsoAbs(a.data_inicio).localeCompare(normalizarDataIsoAbs(b.data_inicio)));

            const primeiro = itensSelecionados[0];
            let maiorFim = obterIntervaloRegistroAbs(primeiro).fim;
            itensSelecionados.forEach(it => {
                const iv = obterIntervaloRegistroAbs(it);
                if (iv.fim > maiorFim) maiorFim = iv.fim;
            });

            const dataInicioUnif = normalizarDataIsoAbs(primeiro.data_inicio);
            const totalDias = Math.max(1, diferencaDiasIsoAbs(dataInicioUnif, maiorFim) + 1);
            const dataRetornoUnif = somarDiasIsoAbs(maiorFim, 1);
            const precisaAutRH = totalDias > 7;
            const ehINSS = totalDias >= 15;

            const medicoInformado = (document.getElementById('anexoUnifMedico')?.value || '').trim();
            const cidInformado = (document.getElementById('anexoUnifCid')?.value || '').trim().toUpperCase();
            const motivoInformado = (document.getElementById('anexoUnifMotivo')?.value || '').trim();

            const payloadUnificado = {
                tipo_registro: 'ATESTADO',
                data_inicio: dataInicioUnif,
                dias_afastamento: totalDias,
                data_retorno: dataRetornoUnif,
                anexo_url: anexoUrlFinal,
                status_rh: null,
                requer_autorizacao_rh: precisaAutRH,
                status_retorno_rh: precisaAutRH ? (primeiro.status_retorno_rh || 'Aguardando RH') : null,
                afastamento_inss: ehINSS
            };

            if (medicoInformado) payloadUnificado.medico_nome = medicoInformado;
            if (cidInformado) payloadUnificado.cid = cidInformado;
            if (motivoInformado) payloadUnificado.motivo = motivoInformado;

            const { error: errUpdate } = await window.supabaseClient
                .from('rh_absenteismo')
                .update(payloadUnificado)
                .eq('id', primeiro.id);
            if (errUpdate) throw errUpdate;

            const idsParaRemover = itensSelecionados.slice(1).map(it => it.id);
            if (idsParaRemover.length > 0) {
                const { error: errDel } = await window.supabaseClient
                    .from('rh_absenteismo')
                    .delete()
                    .in('id', idsParaRemover);
                if (errDel) throw errDel;
            }

            if (typeof window.registrarLogAuditoria === 'function') {
                window.registrarLogAuditoria('RH', 'Absenteísmo', `Período de ${totalDias} dias (${formatarDataAbs(dataInicioUnif)} a ${formatarDataAbs(maiorFim)}) unificado em 1 único Atestado com anexo.`, 'Info');
            }
        } else {
            const { error: updateError } = await window.supabaseClient
                .from('rh_absenteismo')
                .update({ anexo_url: anexoUrlFinal })
                .in('id', idsSelecionados);
            if (updateError) throw updateError;

            if (typeof window.registrarLogAuditoria === 'function') {
                window.registrarLogAuditoria('RH', 'Absenteísmo', `Anexo aplicado em ${idsSelecionados.length} lançamento(s) do período.`, 'Info');
            }
        }

        window.fecharModalAnexoAbs();
        if (typeof window.carregarAbsenteismo === 'function') {
            await window.carregarAbsenteismo();
        }

        if (typeof Swal !== 'undefined') {
            Swal.fire({
                icon: 'success',
                title: modo === 'UNIFICAR_ATESTADO' ? 'Período Unificado!' : 'Anexo Salvo!',
                text: modo === 'UNIFICAR_ATESTADO'
                    ? 'Os dias foram consolidados em 1 único Atestado com o anexo.'
                    : `Anexo aplicado com sucesso em ${idsSelecionados.length} registro(s).`,
                timer: 2200,
                showConfirmButton: false,
                background: '#1e293b',
                color: '#fff'
            });
        } else {
            alert('Anexo salvo com sucesso!');
        }
    } catch (e) {
        console.error("Erro ao enviar anexo:", e);
        alert('Erro ao enviar o anexo. Tente novamente.');
    } finally {
        if (btnSalvar) {
            btnSalvar.innerHTML = txtOriginal;
            btnSalvar.disabled = false;
        }
    }
};

window.excluirAbsenteismo = async function(id, anexoUrlParam) {
    const reg = (window.listaAbsenteismo || []).find(x => String(x.id) === String(id));
    const anexoUrl = anexoUrlParam || (reg ? reg.anexo_url : null);

    if (confirm('Atenção: Deseja realmente excluir este lançamento?')) {
        try {
            if (anexoUrl && anexoUrl !== 'null' && anexoUrl !== 'undefined') {
                // Só remove do Storage se nenhum outro registro estiver compartilhando o mesmo anexo
                const outrosUsando = (window.listaAbsenteismo || []).some(x => String(x.id) !== String(id) && x.anexo_url === anexoUrl);
                if (!outrosUsando) {
                    try {
                        const urlParts = anexoUrl.split('/');
                        const fileName = urlParts[urlParts.length - 1];
                        await window.supabaseClient.storage.from('atestados').remove([fileName]);
                    } catch (errStorage) {
                        console.warn("Erro ao remover anexo do storage:", errStorage);
                    }
                }
            }

            await window.supabaseClient.from('rh_absenteismo').delete().eq('id', id);

            if (typeof window.registrarLogAuditoria === 'function') window.registrarLogAuditoria('RH', 'Absenteísmo', `Registro de ausência/falta excluído do sistema (ID ${id})`, 'Crítico');

            if (typeof window.carregarAbsenteismo === 'function') await window.carregarAbsenteismo();
            if (document.getElementById('escalaContainer') && typeof window.renderizarEscala === 'function') window.renderizarEscala();

        } catch (e) {
            console.error(e);
            alert('Erro ao excluir o registro do banco de dados.');
        }
    }
};

window.editarBancoHorasAbs = async function(id) {
    const item = window.listaConvocadosExtraBH.find(x => String(x.id) === String(id));
    if (!item) return;

    if (typeof Swal !== 'undefined') {
        const { value: formValues } = await Swal.fire({
            title: 'Editar Extra (Rápido)',
            background: '#1e293b',
            color: '#fff',
            html:
                `<label style="text-align:left; display:block; margin-top:10px; color:#94a3b8;">Data da Extra:</label>` +
                `<input id="swal-data" type="date" class="swal2-input" style="width: 80%; background:#0f172a; color:#fff;" value="${normalizarDataIsoAbs(item.data_extra) || ''}">` +
                `<label style="text-align:left; display:block; margin-top:10px; color:#94a3b8;">Veículo / Atividade:</label>` +
                `<input id="swal-ativ" type="text" class="swal2-input" style="width: 80%; background:#0f172a; color:#fff;" placeholder="Veículo/Atividade" value="${item.caminhao_placa || ''}">` +
                `<label style="text-align:left; display:block; margin-top:10px; color:#94a3b8;">Turno Realizado:</label>` +
                `<input id="swal-turno" type="text" class="swal2-input" style="width: 80%; background:#0f172a; color:#fff;" placeholder="Turno" value="${item.turno || ''}">`,
            focusConfirm: false,
            showCancelButton: true,
            confirmButtonText: 'Salvar',
            cancelButtonText: 'Cancelar',
            preConfirm: () => {
                return {
                    data_extra: document.getElementById('swal-data').value,
                    caminhao_placa: document.getElementById('swal-ativ').value,
                    turno: document.getElementById('swal-turno').value
                };
            }
        });

        if (formValues) {
            try {
                await window.supabaseClient.from('rh_banco_horas').update(formValues).eq('id', id);
                await window.carregarAbsenteismo();
                Swal.fire({ icon: 'success', title: 'Atualizado!', text: 'Registro atualizado com sucesso.', background: '#1e293b', color: '#fff', timer: 1500 });
            } catch (e) {
                console.error(e);
                Swal.fire({ icon: 'error', title: 'Erro', text: 'Falha ao atualizar o banco de dados.', background: '#1e293b', color: '#fff' });
            }
        }
    } else {
        alert("Para uma edição completa das Convocações Extras, por favor acesse o menu de Banco de Horas.");
    }
};

window.excluirConvocadoExtra = async function(id, dataBH, colabNome) {
    if (!confirm(`Deseja remover a convocação extra do motorista ${colabNome} no dia ${formatarDataAbs(dataBH)}?`)) return;

    try {
        await window.supabaseClient.from('rh_banco_horas').delete().eq('id', id);

        if (typeof window.registrarLogAuditoria === 'function') window.registrarLogAuditoria('RH', 'Banco de Horas', `Convocação Extra excluída do sistema para ${colabNome} (ID ${id})`, 'Crítico');

        alert('Convocação extra removida com sucesso. Observação: A exclusão na tabela não altera escalas manuais já consolidadas na folha operacional da logística.');
        if (typeof window.carregarAbsenteismo === 'function') await window.carregarAbsenteismo();
    } catch (e) {
        console.error(e);
        alert('Erro ao excluir registro de banco de horas.');
    }
};