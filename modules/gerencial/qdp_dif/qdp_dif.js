// ==========================================
// modules/gerencial/qdp_dif/qdp_dif.js
// CORE: LEITURA QDP, TARIFADOR COM VIGÊNCIA,
// CONSULTA SUPABASE, CONCILIAÇÃO E CACHE
// ==========================================

window.qdpResultadoConciliacao = [];
window.qdpFaltantesNoQdp = [];
window.qdpViagensCentro2205 = [];
window.qdpResumoCache = null;
window.tarifadorQdpAtivo = null;
window.tarifadoresQdpLista = [];
window.qdpLinhasBrutasCache = null;
window.qdpViagensBancoBrutasCache = null;
window.qdpViagensSgfCache = null;
window.qdpMetaInfoCache = null;

window.CACHE_KEY_QDP_DIF_PREFIX = 'sgc_qdp_dif_audit_cache_v8';
window.CODIGO_CENTRO_NF_MUCURI = '2205';

window.isCentroFlorestal2205QDP = function(val) {
    if (val === null || val === undefined) return false;
    let s = String(val).trim();
    if (s.endsWith('.0')) s = s.slice(0, -2);
    return s === window.CODIGO_CENTRO_NF_MUCURI;
};

window.obterFilialAtivaQDP = function() {
    let filialId = null;

    if (typeof window.getFilialAtivaId === 'function') {
        filialId = window.getFilialAtivaId();
    } else if (typeof window.obterFilialAtiva === 'function') {
        const f = window.obterFilialAtiva();
        filialId = (f && typeof f === 'object') ? (f.id || f.filial_id) : f;
    }

    if (!filialId && window.filialAtivaId) filialId = window.filialAtivaId;
    if (!filialId && window.filialSelecionada) filialId = window.filialSelecionada;
    if (!filialId && window.currentUser && window.currentUser.filial_id) filialId = window.currentUser.filial_id;

    if (!filialId) {
        filialId = sessionStorage.getItem('filial_ativa_id')
            || localStorage.getItem('filial_ativa_id')
            || localStorage.getItem('filial_ativa')
            || localStorage.getItem('sgf_filial_ativa')
            || localStorage.getItem('sgc_filial_ativa');
    }

    if (filialId === null || filialId === undefined) return null;
    const str = String(filialId).trim();
    if (!str || str.toUpperCase() === 'CENTRAL' || str.toUpperCase() === 'TODAS' || str.toUpperCase() === 'ALL') {
        return null;
    }
    return str;
};

function getCacheKeyQdpDif() {
    const filial = window.obterFilialAtivaQDP() || 'CENTRAL';
    return `${window.CACHE_KEY_QDP_DIF_PREFIX}_${filial}`;
}

window.initQdpDif = async function() {
    const filialAtiva = window.obterFilialAtivaQDP();
    console.log("[QDP-DIF] Módulo Iniciado. Filial ativa:", filialAtiva || 'CENTRAL');

    const elFilial = document.getElementById('nomeFilialQdpDisplay');
    if (elFilial) {
        const nomeFilial = window.currentUser?.filial_nome || window.filialAtivaNome || (filialAtiva ? `ID ${filialAtiva}` : 'CENTRAL (Todas)');
        elFilial.innerText = `Filial: ${nomeFilial}`;
    }

    carregarBibliotecaXlsxStyle();

    const inputQdp = document.getElementById('inputArquivoQdp');
    if (inputQdp) {
        inputQdp.removeEventListener('change', handleFileUploadQdp);
        inputQdp.addEventListener('change', handleFileUploadQdp);
    }

    const btnExport = document.getElementById('btnExportarQdpDif');
    if (btnExport) {
        btnExport.removeEventListener('click', window.exportarQdpDifParaExcel);
        btnExport.addEventListener('click', window.exportarQdpDifParaExcel);
    }

    const btnLimpar = document.getElementById('btnLimparCacheQdp');
    if (btnLimpar) {
        btnLimpar.removeEventListener('click', window.limparCacheQdpDif);
        btnLimpar.addEventListener('click', window.limparCacheQdpDif);
    }

    await carregarTarifadorAtivoQdp();
    restaurarCacheQdpDif();
};

function carregarBibliotecaXlsxStyle() {
    if (window.XLSX_STYLE_LOADED) return;
    const script = document.createElement('script');
    script.src = 'https://cdn.jsdelivr.net/npm/xlsx-js-style@1.2.0/dist/xlsx.bundle.js';
    script.onload = () => {
        window.XLSX_STYLE_LOADED = true;
        console.log("[QDP-DIF] Motor de estilização Excel (xlsx-js-style) carregado com sucesso.");
    };
    document.head.appendChild(script);
}

function getSupabaseClientQDP() {
    if (typeof window.supabaseClient !== 'undefined') return window.supabaseClient;
    if (typeof window.db !== 'undefined' && typeof window.db.from === 'function') return window.db;
    if (typeof window.db !== 'undefined' && window.db.supabase) return window.db.supabase;
    if (typeof supabaseClient !== 'undefined') return supabaseClient;
    return null;
}

window.toNumberQDP = function(val) {
    if (val === null || val === undefined || val === '') return 0;
    if (typeof val === 'number') return isNaN(val) ? 0 : val;
    let str = String(val).replace('R$', '').replace(/\s/g, '').trim();
    if (str.includes(',') && str.includes('.')) {
        str = str.replace(/\./g, '').replace(',', '.');
    } else if (str.includes(',')) {
        str = str.replace(',', '.');
    }
    let num = parseFloat(str);
    return isNaN(num) ? 0 : num;
};

window.normalizeKeyQDP = function(str) {
    if (!str) return "";
    return String(str)
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-zA-Z0-9]/g, "")
        .toLowerCase();
};

window.limparMovimentoQDP = function(val) {
    if (val === null || val === undefined) return "";
    let s = String(val).trim();
    if (s.endsWith('.0')) s = s.slice(0, -2);
    return s.replace(/^0+/, '') || s;
};

window.limparPlacaQDP = function(val) {
    if (!val) return "";
    return String(val).toUpperCase().replace(/[^A-Z0-9]/g, '').trim();
};

window.formatarDataIsoParaBrQDP = function(isoStr) {
    if (!isoStr) return '-';
    const s = String(isoStr).slice(0, 10);
    if (!s.includes('-')) return s;
    const [y, m, d] = s.split('-');
    return `${d}/${m}/${y}`;
};

window.mostrarLoadingQdp = function(show, text = 'Processando...') {
    const overlay = document.getElementById('loadingOverlayQdp');
    const title = document.getElementById('loadingTitleQdp');
    if (overlay) {
        if (show) {
            if (title) title.innerText = text;
            overlay.classList.remove('hidden');
        } else {
            overlay.classList.add('hidden');
        }
    }
};

// =========================================================
// CARREGAMENTO DE TODOS OS TARIFADORES (ATIVOS + HISTÓRICO)
// =========================================================
async function carregarTarifadorAtivoQdp() {
    const client = getSupabaseClientQDP();
    const displayNome = document.getElementById('nomeTarifadorQdpDisplay');
    const badge = document.getElementById('badgeTarifadorQdp');
    if (!client) return;

    try {
        const filialAtiva = window.obterFilialAtivaQDP();
        let query = client
            .from('tarifadores')
            .select('id, nome, preco_carregamento, data_importacao, data_inicio, data_fim, ativo, filial_id, operacao, dados')
            .order('data_inicio', { ascending: false })
            .order('data_importacao', { ascending: false });

        if (filialAtiva) {
            query = query.or(`filial_id.eq.${filialAtiva},filial_id.is.null`);
        } else if (typeof window.aplicarFiltroFilial === 'function') {
            query = window.aplicarFiltroFilial(query);
        }

        const { data, error } = await query;
        if (!error && Array.isArray(data) && data.length > 0) {
            window.tarifadoresQdpLista = data;
            const ativas = data.filter(t => t.ativo === true);
            window.tarifadorQdpAtivo = ativas[0] || data[0];

            const qtdHist = data.length - ativas.length;
            if (displayNome) {
                displayNome.innerText = `Tarifador: ${window.tarifadorQdpAtivo.nome} (${ativas.length} ativa(s) / ${qtdHist} hist.)`;
            }
            if (badge) {
                badge.className = "bg-emerald-600/20 text-emerald-400 border border-emerald-500/50 font-bold px-3 py-2 rounded-xl flex items-center gap-2 text-xs shadow-md";
            }
        } else {
            window.tarifadoresQdpLista = [];
            window.tarifadorQdpAtivo = null;
            if (displayNome) displayNome.innerText = "Sem Tarifador Cadastrado (Usando CTE/QDP)";
        }
    } catch (e) {
        console.warn("[QDP-DIF] Erro ao buscar tarifadores:", e);
    }
}

function detectarTipoVeiculoQDP(meioTransporte) {
    const s = String(meioTransporte || '').toUpperCase();
    if (s.includes('BTSD') || s.includes('BITREM') || s.includes('BI-TREM')) return 'BITREM';
    if (s.includes('TTSD') || s.includes('TRITREM') || s.includes('TRI-TREM')) return 'TRITREM';
    return null;
}

function calcularValorNaTabelaQDP(tabela, asfalto, terra) {
    if (!tabela || !Array.isArray(tabela.dados) || tabela.dados.length === 0) return 0;

    const asfaltoVal = window.toNumberQDP(asfalto);
    const terraVal = window.toNumberQDP(terra);
    const dados = tabela.dados;
    const isTabelaRaio = dados[0].is_raio || dados[0].raio_inicial !== undefined;

    if (isTabelaRaio) {
        const distanciaTotal = asfaltoVal + terraVal;
        const distArredondada = Math.round(distanciaTotal * 100) / 100;
        let faixa = dados.find(t => distArredondada >= t.raio_inicial && distArredondada <= t.raio_final);
        if (!faixa) {
            const ordenados = [...dados].sort((a, b) => a.raio_final - b.raio_final);
            faixa = ordenados.find(t => t.raio_final >= distArredondada) || ordenados[ordenados.length - 1];
        }
        return faixa ? window.toNumberQDP(faixa.tarifa) : 0;
    }

    const asfaltoLimites = [...new Set(dados.map(d => d.asfalto))].sort((a, b) => a - b);
    const terraLimites = [...new Set(dados.map(d => d.terra))].sort((a, b) => a - b);
    const nomeUpper = String(tabela.nome || '').toUpperCase();
    const isLencois = nomeUpper.includes('LENCOIS') || nomeUpper.includes('LENÇÓIS');

    let asfaltoFaixa = isLencois
        ? [...asfaltoLimites].reverse().find(limite => asfaltoVal >= limite)
        : asfaltoLimites.find(limite => asfaltoVal <= limite);

    let terraFaixa = terraLimites.find(limite => terraVal <= limite);

    if (asfaltoFaixa === undefined) {
        asfaltoFaixa = isLencois ? asfaltoLimites[0] : asfaltoLimites[asfaltoLimites.length - 1];
    }
    if (terraFaixa === undefined) {
        terraFaixa = terraLimites[terraLimites.length - 1];
    }

    const exato = dados.find(t => t.asfalto === asfaltoFaixa && t.terra === terraFaixa);
    if (exato) return window.toNumberQDP(exato.tarifa);

    let maisProximo = null;
    let menorDist = Infinity;
    for (let i = 0; i < dados.length; i++) {
        const t = dados[i];
        const dSq = Math.pow(t.asfalto - asfaltoVal, 2) + Math.pow(t.terra - terraVal, 2);
        if (dSq < menorDist) {
            menorDist = dSq;
            maisProximo = t;
        }
    }
    return maisProximo ? window.toNumberQDP(maisProximo.tarifa) : 0;
}

window.resolverTarifaComVigenciaQDP = function(asfalto, terra, dataIso, meioTransporte) {
    const lista = window.tarifadoresQdpLista || [];
    if (lista.length === 0) {
        return { tarifa: 0, tabelaVigente: null, tarifaAnterior: 0, tabelaAnterior: null };
    }

    const filialAtiva = window.obterFilialAtivaQDP();
    const tipoVeic = detectarTipoVeiculoQDP(meioTransporte);
    const dataAlvo = dataIso ? String(dataIso).slice(0, 10) : new Date().toISOString().slice(0, 10);

    const filtrarCandidatas = (usarGlobal, exigirVeiculo) => lista.filter(t => {
        const matchFilial = usarGlobal
            ? (t.filial_id === null || t.filial_id === undefined)
            : (filialAtiva ? String(t.filial_id) === String(filialAtiva) : true);
        if (!matchFilial) return false;
        if (exigirVeiculo && tipoVeic) {
            return String(t.nome || '').toUpperCase().includes(tipoVeic);
        }
        return true;
    });

    let candidatas = filtrarCandidatas(false, true);
    if (candidatas.length === 0) candidatas = filtrarCandidatas(false, false);
    if (candidatas.length === 0) candidatas = filtrarCandidatas(true, true);
    if (candidatas.length === 0) candidatas = filtrarCandidatas(true, false);

    const getIni = t => t.data_inicio ? String(t.data_inicio).slice(0, 10) : (t.data_importacao ? String(t.data_importacao).slice(0, 10) : '1900-01-01');
    const getFim = t => t.data_fim ? String(t.data_fim).slice(0, 10) : '9999-12-31';

    const vigentes = candidatas.filter(t => dataAlvo >= getIni(t) && dataAlvo <= getFim(t));
    vigentes.sort((a, b) => {
        const cmp = getIni(b).localeCompare(getIni(a));
        if (cmp !== 0) return cmp;
        return (b.ativo ? 1 : 0) - (a.ativo ? 1 : 0);
    });

    const tabelaVigente = vigentes[0] || candidatas.find(t => t.ativo) || candidatas[0];
    const tarifa = calcularValorNaTabelaQDP(tabelaVigente, asfalto, terra);

    let tabelaAnterior = null;
    let tarifaAnterior = 0;
    if (tabelaVigente) {
        const iniVigente = getIni(tabelaVigente);
        const anteriores = candidatas.filter(t => t.id !== tabelaVigente.id && getIni(t) < iniVigente);
        anteriores.sort((a, b) => getIni(b).localeCompare(getIni(a)));
        if (anteriores.length > 0) {
            tabelaAnterior = anteriores[0];
            tarifaAnterior = calcularValorNaTabelaQDP(tabelaAnterior, asfalto, terra);
        }
    }

    return { tarifa, tabelaVigente, tarifaAnterior, tabelaAnterior };
};

function parseQualquerDataQDP(val) {
    if (val === null || val === undefined || val === '') return null;

    if (val instanceof Date) {
        if (!isNaN(val.getTime())) {
            return new Date(val.getFullYear(), val.getMonth(), val.getDate(), 12, 0, 0);
        }
        return null;
    }

    if (typeof val === 'number') {
        if (val > 20000 && val < 90000) {
            const utcDays = Math.floor(val - 25569);
            const d = new Date(utcDays * 86400 * 1000);
            return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 12, 0, 0);
        }
        return null;
    }

    let str = String(val).trim();
    if (!str || str === '-') return null;

    let mIso = str.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
    if (mIso) {
        return new Date(parseInt(mIso[1], 10), parseInt(mIso[2], 10) - 1, parseInt(mIso[3], 10), 12, 0, 0);
    }

    let mBr = str.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/);
    if (mBr) {
        let y = parseInt(mBr[3], 10);
        if (y < 100) y += 2000;
        return new Date(y, parseInt(mBr[2], 10) - 1, parseInt(mBr[1], 10), 12, 0, 0);
    }

    let dt = new Date(str);
    if (!isNaN(dt.getTime())) {
        return new Date(dt.getFullYear(), dt.getMonth(), dt.getDate(), 12, 0, 0);
    }
    return null;
}

function formatarDataBR_QDP(dObj) {
    if (!dObj || isNaN(dObj.getTime())) return '-';
    let d = String(dObj.getDate()).padStart(2, '0');
    let m = String(dObj.getMonth() + 1).padStart(2, '0');
    let y = dObj.getFullYear();
    return `${d}/${m}/${y}`;
}

function formatarDataChaveISO_QDP(dObj) {
    if (!dObj || isNaN(dObj.getTime())) return '';
    let d = String(dObj.getDate()).padStart(2, '0');
    let m = String(dObj.getMonth() + 1).padStart(2, '0');
    let y = dObj.getFullYear();
    return `${y}-${m}-${d}`;
}

// =========================================================
// LEITURA DA PLANILHA QDP
// =========================================================
async function handleFileUploadQdp(e) {
    const file = e.target.files[0];
    if (!file) return;

    if (typeof XLSX === 'undefined') {
        alert("A biblioteca Excel ainda não foi carregada. Aguarde um instante e tente novamente.");
        return;
    }

    window.mostrarLoadingQdp(true, 'Varrendo Abas da Planilha QDP...');

    const reader = new FileReader();
    reader.onload = async function(evt) {
        try {
            const data = new Uint8Array(evt.target.result);
            const workbook = XLSX.read(data, { type: 'array', cellDates: true });

            let targetSheetName = null;
            let headerRowIndex = -1;
            let rawDataEscolhido = null;

            for (const sheetName of workbook.SheetNames) {
                const ws = workbook.Sheets[sheetName];
                const rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: "" });
                if (!rows || rows.length === 0) continue;

                for (let r = 0; r < Math.min(rows.length, 25); r++) {
                    if (!Array.isArray(rows[r])) continue;
                    const rowNorm = rows[r].map(cell => window.normalizeKeyQDP(cell));
                    const temMovimento = rowNorm.some(c => c.includes('movimento'));
                    const temDataEmissao = rowNorm.some(c => c.includes('dataemisaomvt') || c.includes('dataemissaomvt') || c.includes('dataemissao') || c.includes('datadocumento'));
                    const temVolumeOuContainer = rowNorm.some(c => c.includes('volumereal') || c.includes('idcontainer') || c.includes('distanciaasfalto'));

                    if (temMovimento && (temDataEmissao || temVolumeOuContainer)) {
                        targetSheetName = sheetName;
                        headerRowIndex = r;
                        rawDataEscolhido = rows;
                        break;
                    }
                }
                if (targetSheetName) break;
            }

            if (!targetSheetName) {
                const abaBase = workbook.SheetNames.find(n => window.normalizeKeyQDP(n).includes('basededados') || window.normalizeKeyQDP(n).includes('base'));
                if (abaBase) {
                    const ws = workbook.Sheets[abaBase];
                    const rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: "" });
                    let maxFilled = 0;
                    let bestRow = 0;
                    for (let r = 0; r < Math.min(rows.length, 15); r++) {
                        const count = (rows[r] || []).filter(c => String(c).trim() !== '').length;
                        if (count > maxFilled) {
                            maxFilled = count;
                            bestRow = r;
                        }
                    }
                    targetSheetName = abaBase;
                    headerRowIndex = bestRow;
                    rawDataEscolhido = rows;
                }
            }

            if (!targetSheetName || !rawDataEscolhido || headerRowIndex === -1) {
                alert("Não foi possível localizar a aba 'Base de dados' com as colunas 'Nrº Movimento' e 'Data Emisão Mvt'.");
                window.mostrarLoadingQdp(false);
                e.target.value = null;
                return;
            }

            const rawHeaders = rawDataEscolhido[headerRowIndex];
            const headersNorm = rawHeaders.map(h => window.normalizeKeyQDP(h));

            const jsonData = [];
            for (let i = headerRowIndex + 1; i < rawDataEscolhido.length; i++) {
                const row = rawDataEscolhido[i];
                if (!row || row.length === 0) continue;

                let obj = {};
                let hasContent = false;
                for (let c = 0; c < headersNorm.length; c++) {
                    const key = headersNorm[c];
                    if (key) {
                        obj[key] = row[c];
                        if (row[c] !== "" && row[c] !== null && row[c] !== undefined) {
                            hasContent = true;
                        }
                    }
                }
                if (hasContent) jsonData.push(obj);
            }

            await processarQdpECruzarComBanco(jsonData, file.name, targetSheetName, headerRowIndex + 1);
            e.target.value = null;
        } catch (err) {
            console.error("[QDP-DIF] Erro ao ler arquivo:", err);
            alert("Erro ao ler a planilha: " + (err.message || err));
            window.mostrarLoadingQdp(false);
            e.target.value = null;
        }
    };
    reader.readAsArrayBuffer(file);
}

function filtrarViagensSgcPorPeriodo(todasViagensBanco, linhasBrutasQdp, minDateObj, maxDateObj) {
    const minTime = new Date(minDateObj.getFullYear(), minDateObj.getMonth(), minDateObj.getDate(), 0, 0, 0).getTime();
    const maxTime = new Date(maxDateObj.getFullYear(), maxDateObj.getMonth(), maxDateObj.getDate(), 23, 59, 59).getTime();

    const setMovimentosQdp = new Set(linhasBrutasQdp.map(x => x.nrMovimento));
    const movimentosVistos = new Set();
    const viagensSgfNoPeriodo = [];

    todasViagensBanco.forEach(r => {
        const movLimpo = window.limparMovimentoQDP(r.movimento);
        if (movLimpo && movimentosVistos.has(movLimpo)) return;

        const rawDataViagem = (r.dtFimDescarFabrica && r.dtFimDescarFabrica !== '-')
            ? r.dtFimDescarFabrica
            : ((r.dataDaBaseExcel && r.dataDaBaseExcel !== '-') ? r.dataDaBaseExcel : r.created_at);
        const dtObj = parseQualquerDataQDP(rawDataViagem);
        const ts = dtObj ? dtObj.getTime() : 0;

        const trStr = String(r.transportadora || '').toUpperCase();
        const isSerrana = trStr.includes('SERRANA');

        const dentroDoPeriodo = (ts >= minTime && ts <= maxTime);
        const estaNoQdp = setMovimentosQdp.has(movLimpo);

        if ((dentroDoPeriodo && isSerrana) || estaNoQdp) {
            if (movLimpo) movimentosVistos.add(movLimpo);
            viagensSgfNoPeriodo.push({
                id: r.id,
                filial_id: r.filial_id || null,
                nrMovimento: movLimpo,
                placa: window.limparPlacaQDP(r.placa),
                transportadora: trStr,
                up: String(r.up || '').trim().toUpperCase(),
                centro_florestal: r.centro_florestal ? String(r.centro_florestal).trim() : '',
                nota_fiscal: r.nota_fiscal ? String(r.nota_fiscal).trim() : '',
                cte: r.cte ? String(r.cte).trim() : '',
                dataStr: formatarDataBR_QDP(dtObj),
                keyData: formatarDataChaveISO_QDP(dtObj),
                volume: window.toNumberQDP(r.volumeReal) > 0 ? window.toNumberQDP(r.volumeReal) : window.toNumberQDP(r.pesoLiquido),
                asfalto: window.toNumberQDP(r.distanciaAsfalto),
                terra: window.toNumberQDP(r.distanciaTerra),
                valor_cte: window.toNumberQDP(r.valor_cte)
            });
        }
    });

    return viagensSgfNoPeriodo;
}

async function processarQdpECruzarComBanco(jsonData, fileName, sheetName, headerLineNumber) {
    if (!jsonData || jsonData.length === 0) {
        alert("A aba selecionada na planilha está vazia.");
        window.mostrarLoadingQdp(false);
        return;
    }

    let minDate = null;
    let maxDate = null;
    const linhasBrutasQdp = [];

    for (let idx = 0; idx < jsonData.length; idx++) {
        const row = jsonData[idx];

        const getVal = (possiveis) => {
            for (const p of possiveis) {
                const k = window.normalizeKeyQDP(p);
                if (row[k] !== undefined && row[k] !== null && row[k] !== "") {
                    return row[k];
                }
            }
            return "";
        };

        const rawMov = getVal(['Nrº Movimento', 'Nº Movimento', 'Nr Movimento', 'Movimento', 'Nro Movimento']);
        const nrMovimento = window.limparMovimentoQDP(rawMov);
        if (!nrMovimento || nrMovimento === '0') continue;

        const idContainer = window.limparPlacaQDP(getVal(['ID container', 'Placa', 'Placa Cavalo', 'Veiculo']));
        const meioTransp = String(getVal(['Meio de transporte', 'Tipo Conjunto'])).trim().toUpperCase();
        const placaReal = idContainer || meioTransp || '-';

        const rawDate = getVal(['Data Emisão Mvt', 'Data Emissao Mvt', 'Data Emisão', 'Data documento', 'Data MIRO']);
        const parsedDate = parseQualquerDataQDP(rawDate);

        if (parsedDate) {
            if (!minDate || parsedDate < minDate) minDate = new Date(parsedDate.getTime());
            if (!maxDate || parsedDate > maxDate) maxDate = new Date(parsedDate.getTime());
        }

        const up = String(getVal(['UP', 'Projeto', 'Talhao'])).trim().toUpperCase();
        const municipio = String(getVal(['Municipío Partida', 'Municipio Partida'])).trim();
        const transportadora = String(getVal(['Nome Transp. Transporte', 'Transportadora Transporte'])).trim();
        const nf = String(getVal(['Nr. NF 1', 'Nr NFe 1', 'Nº documento'])).trim();
        const centroFlorestal = String(getVal(['Centro Florestal', 'Centro Flor', 'Centro Fl', 'Centro'])).trim();

        const volume = window.toNumberQDP(getVal(['Volume Real', 'Base da condição', 'Peso Liquido Remessa']));
        const pesoReal = window.toNumberQDP(getVal(['Peso Real', 'Peso Liquido Remessa']));

        const colDistAsfaltoPlanilha = window.toNumberQDP(getVal(['Distância Asfalto', 'Distancia Asfalto', 'Asfalto']));
        const colDistTerraPlanilha = window.toNumberQDP(getVal(['Distância Terra', 'Distancia Terra', 'Terra']));

        const tarifa = window.toNumberQDP(getVal(['Tarifa', 'Montante de condição']));
        const valorCondicao = window.toNumberQDP(getVal(['Valor condição', 'Valor condicao']));
        const valorLiquido = window.toNumberQDP(getVal(['Valor líquido', 'Valor liquido']));

        const valorBrutoQdp = valorCondicao > 0 ? valorCondicao : (volume * tarifa);

        linhasBrutasQdp.push({
            nrMovimento,
            nf,
            placa: placaReal,
            meioTransporte: meioTransp,
            up,
            municipio,
            transportadora,
            centroFlorestal,
            dataStr: formatarDataBR_QDP(parsedDate),
            keyData: formatarDataChaveISO_QDP(parsedDate),
            volume,
            pesoReal,
            colDistAsfaltoPlanilha,
            colDistTerraPlanilha,
            tarifa,
            valorBrutoQdp,
            valorLiquido
        });
    }

    if (linhasBrutasQdp.length === 0 || !minDate || !maxDate) {
        alert("Não foi possível identificar viagens válidas ou datas na coluna 'Data Emisão Mvt'.");
        window.mostrarLoadingQdp(false);
        return;
    }

    window.mostrarLoadingQdp(true, `Buscando viagens no SGC (${formatarDataBR_QDP(minDate)} a ${formatarDataBR_QDP(maxDate)})...`);

    const client = getSupabaseClientQDP();
    if (!client) {
        alert("Erro de conexão com o banco de dados Supabase.");
        window.mostrarLoadingQdp(false);
        return;
    }

    const filialAtiva = window.obterFilialAtivaQDP();
    let todasViagensBanco = [];
    const idsVistos = new Set();
    let start = 0;
    const step = 1000;

    let dataBuscaMin = new Date(minDate.getTime());
    dataBuscaMin.setDate(dataBuscaMin.getDate() - 15);
    let strIsoMin = dataBuscaMin.toISOString().split('T')[0] + 'T00:00:00';

    while (true) {
        let query = client.from('historico_viagens')
            .select('id, filial_id, movimento, placa, transportadora, volumeReal, pesoLiquido, distanciaAsfalto, distanciaTerra, up, grua, valor_cte, centro_florestal, nota_fiscal, cte, dtFimDescarFabrica, dataDaBaseExcel, created_at')
            .gte('created_at', strIsoMin)
            .order('id', { ascending: true })
            .range(start, start + step - 1);

        if (typeof window.aplicarFiltroFilial === 'function') {
            query = window.aplicarFiltroFilial(query);
        }
        if (filialAtiva) {
            query = query.eq('filial_id', filialAtiva);
        }

        const { data: lote, error } = await query;
        if (error) {
            console.error("[QDP-DIF] Erro na consulta ao Supabase:", error);
            alert("Erro ao consultar viagens no banco de dados: " + error.message);
            window.mostrarLoadingQdp(false);
            return;
        }
        if (!lote || lote.length === 0) break;

        for (const item of lote) {
            if (filialAtiva && item.filial_id !== undefined && item.filial_id !== null && String(item.filial_id).trim() !== filialAtiva) {
                continue;
            }
            if (item.id !== undefined && item.id !== null) {
                if (idsVistos.has(item.id)) continue;
                idsVistos.add(item.id);
            }
            todasViagensBanco.push(item);
        }

        if (lote.length < step) break;
        start += step;
    }

    const inpIni = document.getElementById('filtroDataIniQdp');
    const inpFim = document.getElementById('filtroDataFimQdp');
    if (inpIni) inpIni.value = formatarDataChaveISO_QDP(minDate);
    if (inpFim) inpFim.value = formatarDataChaveISO_QDP(maxDate);

    const viagensSgfNoPeriodo = filtrarViagensSgcPorPeriodo(todasViagensBanco, linhasBrutasQdp, minDate, maxDate);

    window.qdpLinhasBrutasCache = linhasBrutasQdp;
    window.qdpViagensBancoBrutasCache = todasViagensBanco;
    window.qdpViagensSgfCache = viagensSgfNoPeriodo;
    window.qdpMetaInfoCache = {
        fileName,
        sheetName,
        headerLineNumber,
        filialAtiva: filialAtiva || 'CENTRAL',
        dataIniIso: formatarDataChaveISO_QDP(minDate),
        dataFimIso: formatarDataChaveISO_QDP(maxDate),
        periodoStr: `${formatarDataBR_QDP(minDate)} até ${formatarDataBR_QDP(maxDate)}`
    };

    window.executarConciliacaoCompleta();
}

window.reaplicarPeriodoManualQdp = function() {
    if (!window.qdpLinhasBrutasCache || !window.qdpViagensBancoBrutasCache) {
        alert("Importe a planilha QDP primeiro.");
        return;
    }
    const iniStr = document.getElementById('filtroDataIniQdp')?.value;
    const fimStr = document.getElementById('filtroDataFimQdp')?.value;
    if (!iniStr || !fimStr) {
        alert("Preencha a Data Início e a Data Fim.");
        return;
    }
    const dIni = parseQualquerDataQDP(iniStr);
    const dFim = parseQualquerDataQDP(fimStr);
    if (!dIni || !dFim || dFim < dIni) {
        alert("Período inválido.");
        return;
    }

    window.qdpViagensSgfCache = filtrarViagensSgcPorPeriodo(window.qdpViagensBancoBrutasCache, window.qdpLinhasBrutasCache, dIni, dFim);
    window.qdpMetaInfoCache.dataIniIso = iniStr;
    window.qdpMetaInfoCache.dataFimIso = fimStr;
    window.qdpMetaInfoCache.periodoStr = `${formatarDataBR_QDP(dIni)} até ${formatarDataBR_QDP(dFim)}`;
    window.executarConciliacaoCompleta();
};

window.reprocessarOpcoesQdp = function() {
    if (window.qdpLinhasBrutasCache && window.qdpViagensSgfCache && window.qdpMetaInfoCache) {
        window.executarConciliacaoCompleta();
    }
};

window.reprocessarComInversaoQdp = window.reprocessarOpcoesQdp;

// =========================================================
// MOTOR DE CONCILIAÇÃO COMPLETA (COM SEGREGAÇÃO CENTRO 2205)
// =========================================================
window.executarConciliacaoCompleta = function() {
    const linhasBrutas = window.qdpLinhasBrutasCache || [];
    const viagensSgfOrig = window.qdpViagensSgfCache || [];
    const metaInfo = window.qdpMetaInfoCache || {};

    const chkInverter = document.getElementById('chkInverterDistQdp');
    const desinverterQdp = chkInverter ? chkInverter.checked : true;

    const selColunaValor = document.getElementById('selectColunaValorQdp');
    const modoColunaValor = selColunaValor ? selColunaValor.value : 'LIQUIDO';

    const viagensSgf = viagensSgfOrig.map(v => ({ ...v, _usada: false }));
    const mapaSgfPorMovimento = new Map();
    viagensSgf.forEach(v => {
        if (v.nrMovimento) {
            mapaSgfPorMovimento.set(v.nrMovimento, v);
        }
    });

    const resultado = [];
    const viagensCentro2205 = [];

    let totalQdpConsiderado = 0;
    let totalSgfConsiderado = 0;
    let countOk = 0;
    let countDivergentes = 0;
    let countFaltantesSgf = 0;

    let somaVolQdp = 0;
    let somaVolSgf = 0;
    let somaBrutoQdp = 0;
    let somaLiqQdp = 0;
    let somaConsideradoQdp = 0;
    let somaCalculadoSgf = 0;

    let impFinanceiroCorteLiquido = 0;
    let impFinanceiroReajuste = 0;
    let impFinanceiroTarifa = 0;
    let impFinanceiroVolume = 0;
    let impFinanceiroFaltamSgf = 0;
    let impFinanceiroFaltamQdp = 0;

    const montarDocFiscal = (nfQdp, matchSgc) => {
        const partes = [];
        if (nfQdp && nfQdp !== '-' && nfQdp !== '0') partes.push(`NF ${nfQdp}`);
        if (matchSgc?.nota_fiscal && matchSgc.nota_fiscal !== '-' && matchSgc.nota_fiscal !== '0' && matchSgc.nota_fiscal !== nfQdp) {
            partes.push(`NF ${matchSgc.nota_fiscal}`);
        }
        if (matchSgc?.cte && matchSgc.cte !== '-' && matchSgc.cte !== '0') {
            partes.push(`CT-e ${matchSgc.cte}`);
        }
        return partes.length > 0 ? partes.join(' / ') : '-';
    };

    linhasBrutas.forEach(rawQ => {
        const asfaltoQdpCorrigido = desinverterQdp ? rawQ.colDistTerraPlanilha : rawQ.colDistAsfaltoPlanilha;
        const terraQdpCorrigido = desinverterQdp ? rawQ.colDistAsfaltoPlanilha : rawQ.colDistTerraPlanilha;

        const valorQdpEscolhido = (modoColunaValor === 'LIQUIDO') ? rawQ.valorLiquido : rawQ.valorBrutoQdp;
        const descontoInternoQdp = rawQ.valorBrutoQdp - rawQ.valorLiquido;

        const q = {
            ...rawQ,
            asfalto: asfaltoQdpCorrigido,
            terra: terraQdpCorrigido,
            valorQdpComparado: valorQdpEscolhido,
            descontoInternoQdp: descontoInternoQdp
        };

        let match = mapaSgfPorMovimento.get(q.nrMovimento);

        if (!match) {
            match = viagensSgf.find(v =>
                !v._usada &&
                v.placa === q.placa &&
                v.keyData === q.keyData &&
                Math.abs(v.volume - q.volume) <= 1.0
            );
        }

        // REGIME ESPECIAL: CENTRO FLORESTAL 2205 (FORA DA CONTA DE DIFERENÇA)
        const ehCentro2205 = (match && window.isCentroFlorestal2205QDP(match.centro_florestal)) || window.isCentroFlorestal2205QDP(rawQ.centroFlorestal);
        if (ehCentro2205) {
            if (match) match._usada = true;

            const asfRef = match ? match.asfalto : q.asfalto;
            const terRef = match ? match.terra : q.terra;
            const volRef = match ? match.volume : q.volume;
            const dataRef = q.keyData || (match ? match.keyData : '');
            const resTar = window.resolverTarifaComVigenciaQDP(asfRef, terRef, dataRef, q.meioTransporte);
            let tarifaRef = resTar.tarifa;
            if (tarifaRef === 0 && match && match.valor_cte > 0 && volRef > 0) {
                tarifaRef = match.valor_cte / volRef;
            }
            if (tarifaRef === 0) tarifaRef = q.tarifa;

            viagensCentro2205.push({
                centro_florestal: window.CODIGO_CENTRO_NF_MUCURI,
                status2205: 'NO_QDP',
                status2205Label: 'JÁ NO QDP',
                nrMovimento: q.nrMovimento,
                dataStr: q.dataStr || (match ? match.dataStr : '-'),
                keyData: dataRef,
                placa: q.placa || (match ? match.placa : '-'),
                up: (match && match.up) ? match.up : (q.up || '-'),
                municipio: q.municipio || '-',
                docFiscal: montarDocFiscal(q.nf, match),
                volume: volRef,
                asfalto: asfRef,
                terra: terRef,
                tarifaSgc: tarifaRef,
                valorSgc: volRef * tarifaRef,
                valorQdpCondicao: q.valorBrutoQdp,
                valorQdpLiquido: q.valorLiquido,
                tabelaAplicada: resTar.tabelaVigente ? resTar.tabelaVigente.nome : '-',
                origem: match ? 'SGC + QDP' : 'APENAS QDP'
            });
            return;
        }

        totalQdpConsiderado++;
        somaVolQdp += q.volume;
        somaBrutoQdp += q.valorBrutoQdp;
        somaLiqQdp += q.valorLiquido;
        somaConsideradoQdp += valorQdpEscolhido;
        impFinanceiroCorteLiquido += descontoInternoQdp;

        if (!match) {
            const resTar = window.resolverTarifaComVigenciaQDP(q.asfalto, q.terra, q.keyData, q.meioTransporte);
            const tarifaDeveriaQdp = resTar.tarifa;
            countFaltantesSgf++;
            impFinanceiroFaltamSgf += valorQdpEscolhido;

            resultado.push({
                ...q,
                status: 'FALTANTE_SGF',
                statusLabel: 'FALTA NO SGC',
                sist_movimento: '-',
                sist_volume: 0,
                sist_asfalto: 0,
                sist_terra: 0,
                sist_tarifa: tarifaDeveriaQdp,
                tabelaAplicada: resTar.tabelaVigente ? resTar.tabelaVigente.nome : '-',
                usouTarifaAntigaReajuste: false,
                difTarifa: tarifaDeveriaQdp > 0 ? (q.tarifa - tarifaDeveriaQdp) : 0,
                sist_valor: 0,
                difValor: valorQdpEscolhido,
                difCondicaoVsSgf: q.valorBrutoQdp,
                difLiquidoVsSgf: q.valorLiquido,
                flagsErro: ['FALTANTE_SGF'],
                motivo: 'Viagem consta no QDP da Suzano, mas não foi lançada no SGC'
            });
        } else {
            match._usada = true;
            totalSgfConsiderado++;

            const sistAsfalto = match.asfalto;
            const sistTerra = match.terra;
            const sistVolume = match.volume;
            somaVolSgf += sistVolume;

            const dataRefTarifa = q.keyData || match.keyData;
            const resTar = window.resolverTarifaComVigenciaQDP(sistAsfalto, sistTerra, dataRefTarifa, q.meioTransporte);
            let nossaTarifaDeveria = resTar.tarifa;
            if (nossaTarifaDeveria === 0 && match.valor_cte > 0 && sistVolume > 0) {
                nossaTarifaDeveria = match.valor_cte / sistVolume;
            }
            const tarifaReferencia = nossaTarifaDeveria > 0 ? nossaTarifaDeveria : q.tarifa;
            const sistValorBruto = sistVolume * tarifaReferencia;

            somaCalculadoSgf += sistValorBruto;

            const diffAsf = q.asfalto - sistAsfalto;
            const diffTer = q.terra - sistTerra;
            const diffVol = q.volume - sistVolume;
            const diffTarifa = q.tarifa - tarifaReferencia;

            const diffValor = valorQdpEscolhido - sistValorBruto;
            const diffCondicaoVsSgf = q.valorBrutoQdp - sistValorBruto;
            const diffLiquidoVsSgf = q.valorLiquido - sistValorBruto;

            const usouTarifaAntigaReajuste = (
                nossaTarifaDeveria > 0 &&
                Math.abs(diffTarifa) > 0.05 &&
                resTar.tarifaAnterior > 0 &&
                Math.abs(q.tarifa - resTar.tarifaAnterior) <= 0.08
            );

            if (usouTarifaAntigaReajuste) {
                impFinanceiroReajuste += (diffTarifa * q.volume);
            }
            impFinanceiroTarifa += (diffTarifa * q.volume);
            impFinanceiroVolume += (diffVol * tarifaReferencia);

            const motivos = [];
            const flags = [];

            if (Math.abs(diffAsf) > 0.5) {
                motivos.push(`Asfalto diverge (QDP ${q.asfalto.toFixed(2)} vs SGC ${sistAsfalto.toFixed(2)} km)`);
                flags.push('DISTANCIA');
            }
            if (Math.abs(diffTer) > 0.5) {
                motivos.push(`Terra diverge (QDP ${q.terra.toFixed(2)} vs SGC ${sistTerra.toFixed(2)} km)`);
                flags.push('DISTANCIA');
            }
            if (usouTarifaAntigaReajuste) {
                const dtIniReaj = window.formatarDataIsoParaBrQDP(resTar.tabelaVigente?.data_inicio);
                motivos.push(`REAJUSTE: QDP pagou tarifa ANTIGA (R$ ${q.tarifa.toFixed(2)}) após reajuste em ${dtIniReaj} — deveria ser R$ ${tarifaReferencia.toFixed(2)}`);
                flags.push('REAJUSTE_TARIFA');
                flags.push('TARIFA');
            } else if (nossaTarifaDeveria > 0 && Math.abs(diffTarifa) > 0.05) {
                motivos.push(`Tarifa diverge (QDP R$ ${q.tarifa.toFixed(2)} vs Nossa R$ ${tarifaReferencia.toFixed(2)})`);
                flags.push('TARIFA');
            }
            if (Math.abs(diffVol) > 0.2) {
                motivos.push(`Volume diverge (${diffVol > 0 ? '+' : ''}${diffVol.toFixed(2)} m³)`);
                flags.push('VOLUME');
            }
            if (modoColunaValor === 'LIQUIDO' && Math.abs(descontoInternoQdp) > 1.5) {
                motivos.push(`Corte no Valor Líquido (-R$ ${Math.abs(descontoInternoQdp).toFixed(2)} vs Condição)`);
                flags.push('DESCONTO_LIQUIDO');
            }
            if (Math.abs(diffValor) > 2.0 && motivos.length === 0) {
                motivos.push(`Valor diverge em R$ ${diffValor.toFixed(2)}`);
                flags.push('VALOR');
            }

            if (motivos.length > 0) {
                countDivergentes++;
                resultado.push({
                    ...q,
                    status: 'DIVERGENTE',
                    statusLabel: usouTarifaAntigaReajuste ? 'TARIFA ANTIGA' : 'DIVERGENTE',
                    sist_movimento: match.nrMovimento,
                    sist_volume: sistVolume,
                    sist_asfalto: sistAsfalto,
                    sist_terra: sistTerra,
                    sist_tarifa: tarifaReferencia,
                    tabelaAplicada: resTar.tabelaVigente ? resTar.tabelaVigente.nome : '-',
                    usouTarifaAntigaReajuste,
                    difTarifa: diffTarifa,
                    sist_valor: sistValorBruto,
                    difValor: diffValor,
                    difCondicaoVsSgf: diffCondicaoVsSgf,
                    difLiquidoVsSgf: diffLiquidoVsSgf,
                    flagsErro: flags,
                    motivo: motivos.join(' | ')
                });
            } else {
                countOk++;
                resultado.push({
                    ...q,
                    status: 'OK',
                    statusLabel: 'CONCILIADA',
                    sist_movimento: match.nrMovimento,
                    sist_volume: sistVolume,
                    sist_asfalto: sistAsfalto,
                    sist_terra: sistTerra,
                    sist_tarifa: tarifaReferencia,
                    tabelaAplicada: resTar.tabelaVigente ? resTar.tabelaVigente.nome : '-',
                    usouTarifaAntigaReajuste: false,
                    difTarifa: diffTarifa,
                    sist_valor: sistValorBruto,
                    difValor: diffValor,
                    difCondicaoVsSgf: diffCondicaoVsSgf,
                    difLiquidoVsSgf: diffLiquidoVsSgf,
                    flagsErro: [],
                    motivo: 'Conciliada sem divergências'
                });
            }
        }
    });

    const faltantesNoQdp = [];
    viagensSgf.forEach(v => {
        if (!v._usada) {
            const resTar = window.resolverTarifaComVigenciaQDP(v.asfalto, v.terra, v.keyData, null);
            let tarifaEsp = resTar.tarifa;
            if (tarifaEsp === 0 && v.valor_cte > 0 && v.volume > 0) {
                tarifaEsp = v.valor_cte / v.volume;
            }
            const valEsp = v.volume * tarifaEsp;

            // REGIME ESPECIAL: CENTRO FLORESTAL 2205 (SEGREGA EM FALTA_NF OU NF_SGC)
            if (window.isCentroFlorestal2205QDP(v.centro_florestal)) {
                const temDocSgc = Boolean((v.nota_fiscal && v.nota_fiscal !== '-' && v.nota_fiscal !== '0') || (v.cte && v.cte !== '-' && v.cte !== '0'));
                viagensCentro2205.push({
                    centro_florestal: window.CODIGO_CENTRO_NF_MUCURI,
                    status2205: temDocSgc ? 'NF_SGC' : 'FALTA_NF',
                    status2205Label: temDocSgc ? 'NF / CT-e SGC' : 'FALTA EMITIR NF',
                    nrMovimento: v.nrMovimento || 'SEM-MOV',
                    dataStr: v.dataStr,
                    keyData: v.keyData,
                    placa: v.placa,
                    up: v.up || '-',
                    municipio: '-',
                    docFiscal: montarDocFiscal('', v),
                    volume: v.volume,
                    asfalto: v.asfalto,
                    terra: v.terra,
                    tarifaSgc: tarifaEsp,
                    valorSgc: valEsp,
                    valorQdpCondicao: 0,
                    valorQdpLiquido: 0,
                    tabelaAplicada: resTar.tabelaVigente ? resTar.tabelaVigente.nome : '-',
                    origem: temDocSgc ? 'SGC (COM DOC.)' : 'SGC (EMITIR NF)'
                });
                return;
            }

            totalSgfConsiderado++;
            somaVolSgf += v.volume;
            somaCalculadoSgf += valEsp;
            impFinanceiroFaltamQdp += valEsp;

            const itemFaltanteQdp = {
                nrMovimento: v.nrMovimento || 'SEM-MOV',
                nf: '-',
                placa: v.placa,
                meioTransporte: '-',
                up: v.up || '-',
                municipio: '-',
                transportadora: v.transportadora,
                dataStr: v.dataStr,
                keyData: v.keyData,
                volume: 0,
                asfalto: 0,
                terra: 0,
                tarifa: 0,
                valorBrutoQdp: 0,
                valorLiquido: 0,
                valorQdpComparado: 0,
                descontoInternoQdp: 0,
                status: 'FALTANTE_QDP',
                statusLabel: 'FALTA NO QDP',
                sist_movimento: v.nrMovimento,
                sist_volume: v.volume,
                sist_asfalto: v.asfalto,
                sist_terra: v.terra,
                sist_tarifa: tarifaEsp,
                tabelaAplicada: resTar.tabelaVigente ? resTar.tabelaVigente.nome : '-',
                usouTarifaAntigaReajuste: false,
                difTarifa: -tarifaEsp,
                sist_valor: valEsp,
                difValor: -valEsp,
                difCondicaoVsSgf: -valEsp,
                difLiquidoVsSgf: -valEsp,
                flagsErro: ['FALTANTE_QDP'],
                motivo: 'Viagem consta no SGC, mas não veio no QDP da Suzano'
            };
            faltantesNoQdp.push(itemFaltanteQdp);
            resultado.push(itemFaltanteQdp);
        }
    });

    const stats2205 = typeof window.calcularEstatisticas2205 === 'function'
        ? window.calcularEstatisticas2205(viagensCentro2205)
        : {
            totalQtd: viagensCentro2205.length,
            totalVol: viagensCentro2205.reduce((a, x) => a + (x.volume || 0), 0),
            totalVal: viagensCentro2205.reduce((a, x) => a + (x.valorSgc || 0), 0),
            faltaQtd: 0, faltaVol: 0, faltaVal: 0,
            qdpQtd: 0, qdpVol: 0, qdpVal: 0,
            docQtd: 0, docVol: 0, docVal: 0,
            semTarifaQtd: 0
        };

    window.qdpResultadoConciliacao = resultado;
    window.qdpFaltantesNoQdp = faltantesNoQdp;
    window.qdpViagensCentro2205 = viagensCentro2205;
    window.qdpResumoCache = {
        metaInfo,
        desinvertido: desinverterQdp,
        modoColunaValor,
        totalQdp: totalQdpConsiderado,
        totalSgf: totalSgfConsiderado,
        countOk,
        countDivergentes,
        countFaltantesSgf,
        countFaltantesQdp: faltantesNoQdp.length,
        qtdCentro2205: stats2205.totalQtd,
        volCentro2205: stats2205.totalVol,
        valSgcCentro2205: stats2205.totalVal,
        stats2205,
        somaVolQdp,
        somaVolSgf,
        somaBrutoQdp,
        somaLiqQdp,
        somaConsideradoQdp,
        somaCalculadoSgf,
        impFinanceiroCorteLiquido,
        impFinanceiroReajuste,
        impFinanceiroTarifa,
        impFinanceiroVolume,
        impFinanceiroFaltamSgf,
        impFinanceiroFaltamQdp
    };

    salvarCacheQdpDif();
    if (typeof window.atualizarPainelQdpDif === 'function') {
        window.atualizarPainelQdpDif();
    }
    window.mostrarLoadingQdp(false);
};

// =========================================================
// CACHE EM SESSÃO
// =========================================================
function salvarCacheQdpDif() {
    try {
        const payload = {
            timestamp: Date.now(),
            filialAtiva: window.obterFilialAtivaQDP() || 'CENTRAL',
            resumo: window.qdpResumoCache,
            dados: window.qdpResultadoConciliacao,
            centro2205: window.qdpViagensCentro2205,
            linhasBrutas: window.qdpLinhasBrutasCache,
            viagensSgf: window.qdpViagensSgfCache,
            metaInfo: window.qdpMetaInfoCache
        };
        sessionStorage.setItem(getCacheKeyQdpDif(), JSON.stringify(payload));
    } catch (e) {
        console.warn("[QDP-DIF] Não foi possível salvar no cache de sessão:", e);
    }
}

function restaurarCacheQdpDif() {
    try {
        const raw = sessionStorage.getItem(getCacheKeyQdpDif());
        if (!raw) return;
        const payload = JSON.parse(raw);
        if (payload && payload.resumo && Array.isArray(payload.dados)) {
            window.qdpResumoCache = payload.resumo;
            window.qdpResultadoConciliacao = payload.dados;
            window.qdpViagensCentro2205 = payload.centro2205 || [];
            window.qdpLinhasBrutasCache = payload.linhasBrutas || null;
            window.qdpViagensSgfCache = payload.viagensSgf || null;
            window.qdpMetaInfoCache = payload.metaInfo || payload.resumo.metaInfo;

            const chk = document.getElementById('chkInverterDistQdp');
            if (chk && payload.resumo.desinvertido !== undefined) {
                chk.checked = payload.resumo.desinvertido;
            }
            const selCol = document.getElementById('selectColunaValorQdp');
            if (selCol && payload.resumo.modoColunaValor) {
                selCol.value = payload.resumo.modoColunaValor;
            }
            const inpIni = document.getElementById('filtroDataIniQdp');
            const inpFim = document.getElementById('filtroDataFimQdp');
            if (inpIni && window.qdpMetaInfoCache?.dataIniIso) inpIni.value = window.qdpMetaInfoCache.dataIniIso;
            if (inpFim && window.qdpMetaInfoCache?.dataFimIso) inpFim.value = window.qdpMetaInfoCache.dataFimIso;

            if (typeof window.atualizarPainelQdpDif === 'function') {
                window.atualizarPainelQdpDif();
            }
        }
    } catch (e) {
        console.warn("[QDP-DIF] Falha ao restaurar cache:", e);
    }
}

window.limparCacheQdpDif = function() {
    sessionStorage.removeItem(getCacheKeyQdpDif());
    window.qdpResultadoConciliacao = [];
    window.qdpFaltantesNoQdp = [];
    window.qdpViagensCentro2205 = [];
    window.qdpResumoCache = null;
    window.qdpLinhasBrutasCache = null;
    window.qdpViagensBancoBrutasCache = null;
    window.qdpViagensSgfCache = null;
    window.qdpMetaInfoCache = null;

    document.getElementById('kpi-total-qdp').innerText = '0';
    document.getElementById('sub-vol-qdp').innerText = 'Volume QDP: 0,00 m³';
    document.getElementById('kpi-total-sist').innerText = '0';
    document.getElementById('sub-batidas-sist').innerText = 'Conciliadas OK: 0 viagens';
    document.getElementById('kpi-faltantes-sgf').innerText = '0';
    document.getElementById('kpi-faltantes-qdp').innerText = '0';
    document.getElementById('kpi-divergentes').innerText = '0';
    document.getElementById('periodoQdpIdentificado').innerText = 'Aguardando planilha...';
    document.getElementById('valTotalBrutoQdp').innerText = 'R$ 0,00';
    document.getElementById('valTotalLiqQdp').innerText = 'R$ 0,00';
    document.getElementById('valTotalCalculadoSgf').innerText = 'R$ 0,00';
    document.getElementById('valDescontoIndevidoQdp').innerText = 'R$ 0,00';
    document.getElementById('valDiferencaFinanceira').innerText = 'R$ 0,00';
    document.getElementById('subDiferencaFinanceira').innerText = 'Falta pagar: R$ 0,00';
    document.getElementById('infoAbaLidaQdp').innerText = 'Nenhuma planilha carregada';
    document.getElementById('contadorLinhasQdp').innerText = '0 registros exibidos';

    document.getElementById('bannerRegime2205Qdp')?.classList.add('hidden');
    document.getElementById('btnRelatorio2205Qdp')?.classList.add('hidden');
    document.getElementById('painelCausasRaizQdp')?.classList.add('hidden');
    document.getElementById('btnResumoEmailQdp')?.classList.add('hidden');
    document.getElementById('btnExportarQdpDif')?.classList.add('hidden');
    document.getElementById('btnLimparCacheQdp')?.classList.add('hidden');

    const tbody = document.getElementById('tbodyQdpDif');
    if (tbody) {
        tbody.innerHTML = `<tr><td colspan="15" class="text-center p-10 text-slate-500 font-medium">Cache limpo. Importe uma nova planilha QDP para analisar.</td></tr>`;
    }
};