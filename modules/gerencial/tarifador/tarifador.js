// ==================== modules/gerencial/tarifador/tarifador.js ====================
window.previewDataBTSD = null;
window.previewDataTTSD = null;
window.tarifadoresAtivosCache = [];
window.tarifadoresTodosCache = [];
window.tarifadoresDadosCache = {};

window.obterDataHojeIsoTarifador = function() {
    const hoje = new Date();
    const ano = hoje.getFullYear();
    const mes = String(hoje.getMonth() + 1).padStart(2, '0');
    const dia = String(hoje.getDate()).padStart(2, '0');
    return `${ano}-${mes}-${dia}`;
};

window.subtrairUmDiaIsoTarifador = function(dataIso) {
    if (!dataIso) return window.obterDataHojeIsoTarifador();
    const dt = new Date(String(dataIso).slice(0, 10) + 'T00:00:00');
    if (isNaN(dt.getTime())) return window.obterDataHojeIsoTarifador();
    dt.setDate(dt.getDate() - 1);
    const ano = dt.getFullYear();
    const mes = String(dt.getMonth() + 1).padStart(2, '0');
    const dia = String(dt.getDate()).padStart(2, '0');
    return `${ano}-${mes}-${dia}`;
};

window.formatarDataBrTarifador = function(dataIso) {
    if (!dataIso) return null;
    const str = String(dataIso).slice(0, 10);
    if (!str.includes('-')) return str;
    const [ano, mes, dia] = str.split('-');
    return `${dia}/${mes}/${ano}`;
};

window.parsePercentualTarifador = function(valorStr) {
    if (valorStr === null || valorStr === undefined) return 0;
    const limpo = String(valorStr).replace(/%/g, '').trim().replace(',', '.');
    if (limpo === '') return 0;
    const num = parseFloat(limpo);
    return isNaN(num) ? NaN : num;
};

window.arredondarTarifa = function(valor) {
    return Math.round((Number(valor) + Number.EPSILON) * 100) / 100;
};

window.initTarifador = async function() {
    const hojeIso = window.obterDataHojeIsoTarifador();
    const inpConsultaData = document.getElementById('consultaDataRef');
    const inpImportaInicio = document.getElementById('tarifadorDataInicio');
    if (inpConsultaData && !inpConsultaData.value) inpConsultaData.value = hojeIso;
    if (inpImportaInicio && !inpImportaInicio.value) inpImportaInicio.value = hojeIso;

    await window.carregarFiliaisSelects();
    window.atualizarCamposOperacao('consulta');
    window.atualizarCamposOperacao('importa');
    await window.carregarListaTarifadores();

    const dropZone = document.getElementById('dropZone');
    const fileInput = document.getElementById('tarifadorFile');
    if (dropZone && fileInput) {
        dropZone.ondragover = (e) => {
            e.preventDefault();
            dropZone.classList.add('dragover');
        };
        dropZone.ondragleave = (e) => {
            dropZone.classList.remove('dragover');
        };
        dropZone.ondrop = (e) => {
            e.preventDefault();
            dropZone.classList.remove('dragover');
            if (e.dataTransfer.files.length > 0) {
                fileInput.files = e.dataTransfer.files;
                window.previewTarifador({ target: fileInput });
            }
        };
    }
};

window.atualizarCamposOperacao = function(contexto) {
    const filialSelect = document.getElementById(contexto === 'consulta' ? 'consultaFilial' : 'importaFilial');
    const containerOp = document.getElementById(contexto === 'consulta' ? 'containerConsultaOperacao' : 'containerImportaOperacao');
    if (!filialSelect || !containerOp) return;

    const isFilial6 = String(filialSelect.value) === '6';
    if (isFilial6) {
        containerOp.classList.remove('hidden');
        containerOp.classList.add('flex');
    } else {
        containerOp.classList.add('hidden');
        containerOp.classList.remove('flex');
    }

    window.atualizarVeiculosPorOperacao(contexto);
};

window.atualizarVeiculosPorOperacao = function(contexto) {
    const filialSelect = document.getElementById(contexto === 'consulta' ? 'consultaFilial' : 'importaFilial');
    const operacaoSelect = document.getElementById(contexto === 'consulta' ? 'consultaOperacao' : 'importaOperacao');
    const veiculoSelect = document.getElementById(contexto === 'consulta' ? 'consultaTipo' : 'importaVeiculo');
    if (!filialSelect || !veiculoSelect) return;

    const isFilial6 = String(filialSelect.value) === '6';
    const operacao = operacaoSelect ? operacaoSelect.value : null;

    if (contexto === 'consulta') {
        if (isFilial6 && operacao === 'BA') {
            veiculoSelect.innerHTML = `<option value="TTSD">TRITREM (TTSD)</option>`;
        } else {
            veiculoSelect.innerHTML = `
                <option value="BTSD">BITREM (BTSD)</option>
                <option value="TTSD">TRITREM (TTSD)</option>
            `;
        }
    } else {
        if (isFilial6 && operacao === 'BA') {
            veiculoSelect.innerHTML = `<option value="TTSD">Forçar TRITREM (TTSD)</option>`;
        } else {
            veiculoSelect.innerHTML = `
                <option value="AUTO">Detectar Automático (Múltiplas Abas)</option>
                <option value="BTSD">Forçar BITREM (BTSD)</option>
                <option value="TTSD">Forçar TRITREM (TTSD)</option>
            `;
        }
    }
};

window.carregarFiliaisSelects = async function() {
    const consulta = document.getElementById('consultaFilial');
    const importa = document.getElementById('importaFilial');
    const reajusteEscopo = document.getElementById('reajusteFilialEscopo');
    if (!consulta || !importa) return;
    try {
        let query = window.supabaseClient.from('filiais').select('id, nome').eq('status', 'Ativa').order('nome');
                 
        if (window.currentUser && window.currentUser.role !== 'SuperAdmin' && window.currentUser.role !== 'Admin' && window.currentUser.filial_id) {
            query = query.eq('id', window.currentUser.filial_id);
        }
        const { data, error } = await query;
        if (error) throw error;
        let optionsHtml = '';
        let reajusteOptionsHtml = '<option value="TODAS">Todas as Tabelas Ativas</option>';

        if (window.currentUser && (window.currentUser.role === 'SuperAdmin' || window.currentUser.role === 'Admin')) {
            optionsHtml += '<option value="NULL">Geral / Matriz (Aplicar a todas as filiais s/ tabela própria)</option>';
            reajusteOptionsHtml += '<option value="NULL">Apenas Geral / Matriz</option>';
        }
        if (data && data.length > 0) {
            data.forEach(f => {
                optionsHtml += `<option value="${f.id}">${f.nome}</option>`;
                reajusteOptionsHtml += `<option value="${f.id}">Apenas ${f.nome}</option>`;
            });
        } else if (optionsHtml === '') {
            optionsHtml = '<option value="NULL">Nenhuma filial encontrada</option>';
        }
        consulta.innerHTML = optionsHtml;
        importa.innerHTML = optionsHtml;
        if (reajusteEscopo) reajusteEscopo.innerHTML = reajusteOptionsHtml;

        if (window.currentUser && window.currentUser.filial_id) {
            consulta.value = window.currentUser.filial_id;
            importa.value = window.currentUser.filial_id;
        }
    } catch (err) {
        console.error("Erro ao buscar filiais", err);
        const errOption = '<option value="NULL">Erro ao carregar filiais</option>';
        consulta.innerHTML = errOption;
        importa.innerHTML = errOption;
    }
};

window.previewTarifador = function(event) {
    const file = event.target.files[0];
    if (!file) return;
         
    document.getElementById('tarifadorFileName').textContent = file.name;
    const reader = new FileReader();
    const veiculoSelecionado = document.getElementById('importaVeiculo').value;
    
    reader.onload = (e) => {
        try {
            const data = new Uint8Array(e.target.result);
            const workbook = XLSX.read(data, { type: 'array' });
            let tempBTSD = [];
            let tempTTSD = [];

            if (veiculoSelecionado === "AUTO") {
                const nomeAbaBTSD = "BTSD_REAJUSTE2026";
                const nomeAbaTTSD = "TTSD_REAJUSTE2026";
                if (workbook.Sheets[nomeAbaBTSD]) {
                    const json = XLSX.utils.sheet_to_json(workbook.Sheets[nomeAbaBTSD], { header: 1, defval: null, blankrows: false });
                    tempBTSD = window.processarDadosExcel(json, "BITREM");
                }
                if (workbook.Sheets[nomeAbaTTSD]) {
                    const json = XLSX.utils.sheet_to_json(workbook.Sheets[nomeAbaTTSD], { header: 1, defval: null, blankrows: false });
                    tempTTSD = window.processarDadosExcel(json, "TRITREM");
                }
            }

            if (tempBTSD.length === 0 && tempTTSD.length === 0) {
                workbook.SheetNames.forEach(sheetName => {
                    const json = XLSX.utils.sheet_to_json(workbook.Sheets[sheetName], { header: 1, defval: null, blankrows: false });
                    const upperSheetName = sheetName.toUpperCase();
                                         
                    let isTritrem = (veiculoSelecionado === 'TTSD');
                    let isBitrem = (veiculoSelecionado === 'BTSD');
                                         
                    if (veiculoSelecionado === 'AUTO') {
                        if (upperSheetName.includes('BI-TREM') || upperSheetName.includes('BITREM') || upperSheetName.includes('BTSD')) {
                            isBitrem = true;
                        } else if (upperSheetName.includes('TRI-TREM') || upperSheetName.includes('TRITREM') || upperSheetName.includes('TTSD')) {
                            isTritrem = true;
                        } else {
                            let combinedStr = "";
                            for(let i = 0; i < Math.min(15, json.length); i++) {
                                combinedStr += (json[i] || []).join(' ').toUpperCase() + " ";
                            }
                            
                            if (combinedStr.includes('TRI-TREM') || combinedStr.includes('TRITREM') || combinedStr.includes('TTSD')) isTritrem = true;
                            if (combinedStr.includes('BI-TREM') || combinedStr.includes('BITREM') || combinedStr.includes('BTSD')) isBitrem = true;
                            
                            if (!isTritrem && !isBitrem) {
                                if (combinedStr.includes('TERRA') || combinedStr.includes('RAIO') || combinedStr.includes('ASFALTO') || combinedStr.includes('INICIAL') || combinedStr.includes('ACIMA DE')) {
                                    isTritrem = true;
                                    isBitrem = true;
                                }
                            }
                        }
                    }

                    if (isTritrem) {
                        const result = window.processarDadosExcel(json, "TRITREM");
                        if (result.length > 0 && tempTTSD.length === 0) tempTTSD = result;
                    } 
                    if (isBitrem) {
                        const result = window.processarDadosExcel(json, "BITREM");
                        if (result.length > 0 && tempBTSD.length === 0) tempBTSD = result;
                    }
                });
            }
            
            window.previewDataBTSD = tempBTSD.length > 0 ? tempBTSD : null;
            window.previewDataTTSD = tempTTSD.length > 0 ? tempTTSD : null;
            
            if (!window.previewDataBTSD && !window.previewDataTTSD) {
                alert('Nenhum dado processado. Verifique se a planilha é válida ou se contém os cabeçalhos esperados.');
                return;
            }
            
            alert(
                `Planilha lida com sucesso!\n\n` +
                (window.previewDataBTSD ? `BITREM: ${window.previewDataBTSD.length} faixas encontradas\n` : '') +
                (window.previewDataTTSD ? `TRITREM: ${window.previewDataTTSD.length} faixas encontradas\n\n` : '\n') +
                `Agora preencha o Nome da Tabela, o Preço de Carregamento, a Vigência e clique em 'Salvar Tabela no Banco'.`
            );
        } catch (error) {
            console.error('Erro ao ler arquivo:', error);
            alert('Erro ao ler o arquivo: ' + error.message);
        }
    };
    reader.readAsArrayBuffer(file);
};

window.processarDadosExcel = function(json, tipo) {
    const parseBrNumber = (raw) => {
        if (typeof raw === 'number') return raw;
        if (raw === null || raw === undefined || String(raw).trim() === '') return null;
        let str = String(raw).replace(/R\$\s?/gi, '').trim();
        if (str.includes(',')) {
            str = str.replace(/\./g, '').replace(',', '.');
        }
        let parsed = parseFloat(str);
        return isNaN(parsed) ? null : parsed;
    };

    const normalizeStr = (val) => String(val || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().trim();

    const linhas = json.filter(row => row && row.length > 0 && row.some(cell => cell !== '' && cell !== undefined && cell !== null));
    if (linhas.length < 2) return [];

    // 1. FORMATO "ACIMA DE / ATÉ" (EX: TARIFA MG - EUNÁPOLIS)
    let headerAcimaIdx = -1;
    let colIniAcima = -1;
    let colFimAte = -1;
    let colTarifaMG = -1;

    for (let i = 0; i < Math.min(15, linhas.length); i++) {
        const row = linhas[i];
        let tmpIni = -1, tmpFim = -1, tmpTarifa = -1;

        row.forEach((cell, idx) => {
            const cStr = normalizeStr(cell);
            if (cStr.includes('ACIMA DE')) tmpIni = idx;
            else if (cStr === 'ATE') tmpFim = idx;
            else if (cStr.includes('VALOR') || cStr.includes('FRETE') || cStr.includes('R$') || cStr.includes('TARIFA')) {
                tmpTarifa = idx;
            }
        });

        if (tmpIni !== -1 && tmpFim !== -1 && tmpTarifa !== -1) {
            headerAcimaIdx = i;
            colIniAcima = tmpIni;
            colFimAte = tmpFim;
            colTarifaMG = tmpTarifa;
            break;
        }
    }

    if (headerAcimaIdx !== -1) {
        const dadosFaixa = [];
        for (let i = headerAcimaIdx + 1; i < linhas.length; i++) {
            const row = linhas[i];
            if (!row || row.length === 0) continue;

            const rIni = parseBrNumber(row[colIniAcima]);
            const rFim = parseBrNumber(row[colFimAte]);
            const tarifa = parseBrNumber(row[colTarifaMG]);

            if (rIni !== null && rFim !== null && tarifa !== null && tarifa > 0) {
                dadosFaixa.push({
                    raio_inicial: rIni,
                    raio_final: rFim,
                    tarifa: tarifa,
                    is_raio: true
                });
            }
        }
        dadosFaixa.sort((a, b) => a.raio_inicial - b.raio_inicial);
        return dadosFaixa;
    }

    // 2. FORMATO "RAIO" EM MÚLTIPLOS BLOCOS LATERAIS
    let isRaioFormat = false;
    let headerRowIndex = -1;
    let blocosRaio = [];

    for (let i = 0; i < Math.min(15, linhas.length); i++) {
        const rowStr = linhas[i].map(c => String(c || '').toUpperCase().trim()).join(' ');
        
        if (rowStr.includes('RAIO') && (rowStr.includes('INICIAL') || rowStr.includes('FINAL'))) {
            isRaioFormat = true;
            headerRowIndex = i;
            
            let blocoAtual = { ini: -1, fim: -1, tarifa: -1 };
            
            linhas[i].forEach((cell, idx) => {
                const cStr = String(cell || '').toUpperCase().trim();
                
                if (cStr.includes('INICIAL')) {
                    if (blocoAtual.ini !== -1) {
                        blocosRaio.push({...blocoAtual});
                        blocoAtual = { ini: -1, fim: -1, tarifa: -1 };
                    }
                    blocoAtual.ini = idx;
                }
                
                if (cStr.includes('FINAL')) {
                    blocoAtual.fim = idx;
                }
                
                if (cStr.includes('R$') || cStr.includes('PIS') || cStr.includes('COFINS') || cStr.includes('TARIFA') || cStr.includes('VALOR')) {
                    if (blocoAtual.tarifa === -1) {
                        blocoAtual.tarifa = idx;
                    }
                }
            });
            
            if (blocoAtual.ini !== -1) {
                blocosRaio.push(blocoAtual);
            }
            break;
        }
    }

    if (isRaioFormat && blocosRaio.length > 0) {
        const dadosRaio = [];
        for (let i = headerRowIndex + 1; i < linhas.length; i++) {
            const row = linhas[i];
            if (!row || row.length === 0) continue;
            
            blocosRaio.forEach(bloco => {
                if (bloco.ini !== -1 && bloco.fim !== -1 && bloco.tarifa !== -1) {
                    let rIni = parseBrNumber(row[bloco.ini]);
                    let rFim = parseBrNumber(row[bloco.fim]);
                    let tarifa = parseBrNumber(row[bloco.tarifa]);

                    if (rIni !== null && rFim !== null && tarifa !== null && tarifa > 0) {
                        dadosRaio.push({
                            raio_inicial: rIni,
                            raio_final: rFim,
                            tarifa: tarifa,
                            is_raio: true
                        });
                    }
                }
            });
        }
        dadosRaio.sort((a,b) => a.raio_inicial - b.raio_inicial);
        return dadosRaio;
    }

    // 3. LÓGICA PADRÃO (Matriz Asfalto x Terra)
    let asfaltoColIndex = -1;
    let firstTerraCol = -1;
    let isAteFormat = false;
    for (let i = 0; i < Math.min(10, linhas.length); i++) {
        const row = linhas[i];
        let hasAte = false;
        for (let c = 0; c < row.length; c++) {
            if (typeof row[c] === 'string') {
                const text = normalizeStr(row[c]);
                if (text === 'ATE') {
                    hasAte = true;
                    break;
                }
            }
        }
                 
        if (hasAte) {
            for (let c = 0; c < row.length; c++) {
                if (typeof row[c] === 'number') {
                    headerRowIndex = i;
                    firstTerraCol = c;
                    isAteFormat = true;
                    break;
                }
            }
        }
        if (isAteFormat) break;
    }
    
    if (!isAteFormat) {
        for (let i = 0; i < Math.min(10, linhas.length); i++) {
            const row = linhas[i];
            if (row && typeof row[2] === 'number' && typeof row[3] === 'number') {
                headerRowIndex = i;
                firstTerraCol = 2; 
                asfaltoColIndex = 1; 
                break;
            }
        }
    }
    
    if (headerRowIndex === -1) {
        console.warn(`[${tipo}] Cabeçalho não encontrado.`);
        return [];
    }
    
    const headerRow = linhas[headerRowIndex];
    const colunasTerra = [];
    for (let c = firstTerraCol; c < headerRow.length; c++) {
        const val = headerRow[c];
        if (val !== null && val !== undefined && val !== "") {
            const num = parseFloat(val);
            if (!isNaN(num)) {
                colunasTerra.push({ colIndex: c, valor: num });
            }
        }
    }
    
    if (isAteFormat) {
        let dataRow = null;
        for (let i = headerRowIndex + 1; i < linhas.length; i++) {
            if (typeof linhas[i][firstTerraCol] === 'number' || typeof linhas[i][firstTerraCol] === 'string') {
                dataRow = linhas[i];
                break;
            }
        }
                 
        if (dataRow) {
            for (let c = firstTerraCol - 1; c >= 0; c--) {
                if (typeof dataRow[c] === 'number') {
                    asfaltoColIndex = c;
                    break;
                }
            }
        }
    }
    
    if (asfaltoColIndex === -1) asfaltoColIndex = 1; 
    
    const dados = [];
    for (let i = headerRowIndex + 1; i < linhas.length; i++) {
        const row = linhas[i];
        if (!row || row.length === 0) continue;
        const asfalto = parseFloat(row[asfaltoColIndex]);
        if (isNaN(asfalto)) continue;
        
        colunasTerra.forEach(col => {
            let tarifa = parseBrNumber(row[col.colIndex]);
            if (tarifa > 0) {
                dados.push({
                    asfalto: asfalto,
                    terra: col.valor,
                    tarifa: tarifa
                });
            }
        });
    }
         
    return dados;
};

window.importarTarifador = async function(event) {
    if (!window.previewDataBTSD && !window.previewDataTTSD) {
        alert('Nenhum arquivo carregado ou dados inválidos.');
        return;
    }
         
    const filialValue = document.getElementById('importaFilial').value;
    const finalFilialId = (filialValue === 'NULL') ? null : filialValue;
    const isFilial6 = String(finalFilialId) === '6';
    const operacaoFinal = isFilial6 ? document.getElementById('importaOperacao').value : null;

    const nome = document.getElementById('tarifadorNome').value.trim();
    if (!nome) {
        alert('Por favor, informe um nome base para a tabela.');
        document.getElementById('tarifadorNome').focus();
        return;
    }

    const dataInicio = document.getElementById('tarifadorDataInicio').value || window.obterDataHojeIsoTarifador();
    const dataFim = document.getElementById('tarifadorDataFim').value || null;
    if (dataFim && dataFim < dataInicio) {
        alert('A Data Fim da vigência não pode ser anterior à Data Início.');
        return;
    }
    
    const precoInput = parseFloat(document.getElementById('tarifadorPrecoCarregamento').value.replace(',', '.'));
    const precoFinal = isNaN(precoInput) ? 0 : precoInput;
    const btnSalvar = event ? event.currentTarget : document.getElementById('btnSalvar');
    const textoOriginal = btnSalvar.innerHTML;
    
    btnSalvar.innerHTML = '<i class="fas fa-spinner fa-spin mr-2"></i> Salvando no Banco...';
    btnSalvar.disabled = true;
    
    try {
        const dataFimAnterior = window.subtrairUmDiaIsoTarifador(dataInicio);

        const desativarPorCategoria = async (termoVeiculo) => {
            let queryDesativar = window.supabaseClient
                .from('tarifadores')
                .update({ ativo: false, data_fim: dataFimAnterior })
                .eq('ativo', true);

            if (finalFilialId === null) {
                queryDesativar = queryDesativar.is('filial_id', null);
            } else {
                queryDesativar = queryDesativar.eq('filial_id', finalFilialId);
            }
            if (operacaoFinal) {
                queryDesativar = queryDesativar.eq('operacao', operacaoFinal);
            } else {
                queryDesativar = queryDesativar.is('operacao', null);
            }
            if (termoVeiculo) {
                queryDesativar = queryDesativar.ilike('nome', `%${termoVeiculo}%`);
            }
            await queryDesativar;
        };

        const inserts = [];
        const prefixoOp = operacaoFinal ? `[OP ${operacaoFinal}] ` : '';

        if (window.previewDataBTSD && window.previewDataBTSD.length > 0 && !(isFilial6 && operacaoFinal === 'BA')) {
            await desativarPorCategoria('BITREM');
            inserts.push({
                nome: `${prefixoOp}${nome} - BITREM`,
                preco_carregamento: precoFinal,
                ativo: true,
                dados: window.previewDataBTSD,
                filial_id: finalFilialId,
                operacao: operacaoFinal,
                data_inicio: dataInicio,
                data_fim: dataFim
            });
        }
        if (window.previewDataTTSD && window.previewDataTTSD.length > 0) {
            await desativarPorCategoria('TRITREM');
            inserts.push({
                nome: `${prefixoOp}${nome} - TRITREM`,
                preco_carregamento: precoFinal,
                ativo: true,
                dados: window.previewDataTTSD,
                filial_id: finalFilialId,
                operacao: operacaoFinal,
                data_inicio: dataInicio,
                data_fim: dataFim
            });
        }

        if (inserts.length === 0) {
            alert('Nenhuma categoria válida para esta operação foi encontrada na planilha.');
            return;
        }

        for (const item of inserts) {
            const { error } = await window.supabaseClient.from('tarifadores').insert([item]);
            if (error) throw error;
        }
        alert(`Tabela(s) importada(s) e ativada(s) com sucesso no Banco de Dados!`);
                 
        window.previewDataBTSD = null;
        window.previewDataTTSD = null;
        document.getElementById('tarifadorFile').value = '';
        document.getElementById('tarifadorFileName').textContent = 'Clique ou arraste o arquivo Excel aqui';
        document.getElementById('tarifadorNome').value = '';
        document.getElementById('tarifadorPrecoCarregamento').value = '';
        document.getElementById('tarifadorDataFim').value = '';
                 
        await window.initTarifador();
    } catch (err) {
        console.error("Erro ao salvar tarifador no Supabase:", err);
        alert('Erro ao salvar no banco de dados: ' + err.message);
    } finally {
        btnSalvar.innerHTML = textoOriginal;
        btnSalvar.disabled = false;
    }
};

window.carregarListaTarifadores = async function() {
    const tbody = document.getElementById('tbodyTarifadores');
    if (!tbody) return;
         
    tbody.innerHTML = `<tr><td colspan="7" class="text-center p-6 text-slate-500"><i class="fas fa-spinner fa-spin mr-2"></i>Buscando dados no servidor...</td></tr>`;
         
    try {
        let tabelas = [];
        let rpcQuery = window.supabaseClient.rpc('listar_tarifadores_resumo');
        if (typeof window.aplicarFiltroFilial === 'function') {
            rpcQuery = window.aplicarFiltroFilial(rpcQuery);
        }
        const { data: rpcData, error: rpcError } = await rpcQuery;

        if (!rpcError && Array.isArray(rpcData)) {
            tabelas = rpcData.map(t => ({
                ...t,
                filiais: t.filial_nome ? { nome: t.filial_nome } : null
            }));
        } else {
            let query = window.supabaseClient
                .from('tarifadores')
                .select('id, nome, preco_carregamento, data_importacao, data_inicio, data_fim, ativo, filial_id, operacao, filiais(nome)')
                .order('ativo', { ascending: false })
                .order('data_inicio', { ascending: false })
                .order('data_importacao', { ascending: false });
                         
            if (typeof window.aplicarFiltroFilial === 'function') query = window.aplicarFiltroFilial(query);
            const { data, error } = await query;
            if (error) throw error;
            tabelas = data || [];
        }

        window.tarifadoresTodosCache = tabelas;
        window.tarifadoresAtivosCache = tabelas.filter(t => t.ativo === true);
        tbody.innerHTML = '';
                 
        if (!tabelas || tabelas.length === 0) {
            tbody.innerHTML = `<tr><td colspan="7" class="text-center p-6 text-slate-500">Nenhuma tabela cadastrada no sistema.</td></tr>`;
            return;
        }
        
        tabelas.forEach(t => {
            const tr = document.createElement('tr');
            tr.className = "hover:bg-slate-700/30 transition-colors";
                         
            const filialNome = (t.filiais && t.filiais.nome) ? t.filiais.nome : (t.filial_nome || 'MATRIZ / GLOBAL');
            const badgeOperacao = t.operacao 
                ? `<span class="ml-2 bg-indigo-500/20 text-indigo-300 text-[10px] px-2 py-0.5 rounded border border-indigo-500/30 font-bold">OP. ${t.operacao}</span>` 
                : '';

            const dtIniIso = t.data_inicio ? String(t.data_inicio).slice(0, 10) : (t.data_importacao ? String(t.data_importacao).slice(0, 10) : '');
            const dtFimIso = t.data_fim ? String(t.data_fim).slice(0, 10) : '';
            const dtIniBr = window.formatarDataBrTarifador(dtIniIso) || '-';
            const dtFimBr = dtFimIso
                ? `<span class="text-amber-300 font-bold">${window.formatarDataBrTarifador(dtFimIso)}</span>`
                : `<span class="text-emerald-400 font-bold">Vigente</span>`;

            const numRegistros = (t.total_registros !== undefined && t.total_registros !== null)
                ? Number(t.total_registros).toLocaleString('pt-BR')
                : (Array.isArray(t.dados) ? t.dados.length.toLocaleString('pt-BR') : '-');
            const precoFormatado = t.preco_carregamento ? parseFloat(t.preco_carregamento).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) : 'R$ 0,00';
                         
            const statusHtml = t.ativo 
                ? `<span class="bg-emerald-500/20 text-emerald-400 text-[10px] px-2 py-1 rounded-full border border-emerald-500/30 font-bold"><i class="fas fa-check-circle"></i> ATIVA</span>`
                : `<span class="bg-slate-500/20 text-slate-400 text-[10px] px-2 py-1 rounded-full border border-slate-500/30 font-bold">HISTÓRICO</span>`;
            
            const nomeEscapado = String(t.nome || '').replace(/'/g, "\\'");
            const opParam = t.operacao ? `'${t.operacao}'` : 'null';

            const btnAtivar = !t.ativo 
                ? `<button onclick="window.ativarTarifador('${t.id}', '${t.filial_id}', ${opParam}, '${nomeEscapado}')" class="text-sky-400 hover:text-sky-300 text-xs font-bold mr-3" title="Reativar esta tabela"><i class="fas fa-check"></i> Ativar</button>` 
                : '';
                 
            tr.innerHTML = `
                <td class="px-6 py-4 font-bold text-sky-400 text-xs uppercase">${filialNome}${badgeOperacao}</td>
                <td class="px-6 py-4 font-bold text-white"><i class="fas fa-truck text-slate-400 mr-2"></i>${t.nome}</td>
                <td class="px-6 py-4 text-slate-300 text-xs whitespace-nowrap">
                    <span>${dtIniBr}</span>
                    <i class="fas fa-arrow-right mx-1.5 text-slate-500 text-[10px]"></i>
                    ${dtFimBr}
                </td>
                <td class="px-6 py-4 text-right text-emerald-400 font-mono font-bold">${precoFormatado}</td>
                <td class="px-6 py-4 text-center text-slate-300 font-mono">${numRegistros}</td>
                <td class="px-6 py-4 text-center">${statusHtml}</td>
                <td class="px-6 py-4 text-right whitespace-nowrap">
                    <button onclick="window.abrirModalVigencia('${t.id}', '${nomeEscapado}', '${dtIniIso}', '${dtFimIso}')" class="text-amber-400 hover:text-amber-300 text-xs font-bold mr-3" title="Editar Data Início / Data Fim">
                        <i class="fas fa-calendar-alt"></i> Vigência
                    </button>
                    ${btnAtivar}
                    <button onclick="window.excluirTarifador('${t.id}')" class="text-rose-400 hover:text-rose-300 text-xs font-bold"><i class="fas fa-trash"></i> Excluir</button>
                </td>
            `;
            tbody.appendChild(tr);
        });
    } catch (err) {
        console.error("Erro ao carregar lista de tarifadores:", err);
        tbody.innerHTML = `<tr><td colspan="7" class="text-center p-6 text-rose-500 font-bold">Erro ao buscar tabelas do banco de dados.</td></tr>`;
    }
};

// ==================== EDIÇÃO DE VIGÊNCIA ====================
window.abrirModalVigencia = function(id, nome, dataInicio, dataFim) {
    document.getElementById('vigenciaTarifaId').value = id;
    document.getElementById('vigenciaTarifaNome').textContent = nome;
    document.getElementById('vigenciaDataInicio').value = dataInicio || window.obterDataHojeIsoTarifador();
    document.getElementById('vigenciaDataFim').value = dataFim || '';

    const modal = document.getElementById('modalEditarVigencia');
    modal.classList.remove('hidden');
    modal.classList.add('flex');
};

window.fecharModalVigencia = function() {
    const modal = document.getElementById('modalEditarVigencia');
    modal.classList.add('hidden');
    modal.classList.remove('flex');
};

window.salvarVigenciaTarifador = async function() {
    const id = document.getElementById('vigenciaTarifaId').value;
    const dataInicio = document.getElementById('vigenciaDataInicio').value;
    const dataFim = document.getElementById('vigenciaDataFim').value || null;

    if (!dataInicio) {
        alert('Informe a Data Início da vigência.');
        return;
    }
    if (dataFim && dataFim < dataInicio) {
        alert('A Data Fim não pode ser anterior à Data Início.');
        return;
    }

    const btn = document.getElementById('btnSalvarVigencia');
    const txtOriginal = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Salvando...';

    try {
        const { error } = await window.supabaseClient
            .from('tarifadores')
            .update({ data_inicio: dataInicio, data_fim: dataFim })
            .eq('id', id);

        if (error) throw error;
        window.fecharModalVigencia();
        await window.carregarListaTarifadores();
        alert('Vigência atualizada com sucesso!');
    } catch (err) {
        console.error('Erro ao atualizar vigência:', err);
        alert('Erro ao atualizar vigência: ' + err.message);
    } finally {
        btn.disabled = false;
        btn.innerHTML = txtOriginal;
    }
};

// ==================== REAJUSTE EM LOTE (%) ====================
window.abrirModalReajuste = async function() {
    if (!window.tarifadoresAtivosCache || window.tarifadoresAtivosCache.length === 0) {
        await window.carregarTarifadorAtivoCache();
    }

    document.getElementById('reajusteDataInicio').value = window.obterDataHojeIsoTarifador();
    document.getElementById('reajustePercTransporte').value = '';
    document.getElementById('reajustePercCarregamento').value = '';

    const hoje = new Date();
    const mesAno = hoje.toLocaleDateString('pt-BR', { month: 'short', year: 'numeric' }).replace('.', '');
    document.getElementById('reajusteIdentificacao').value = `Reajuste ${mesAno.charAt(0).toUpperCase() + mesAno.slice(1)}`;

    window.atualizarResumoReajuste();

    const modal = document.getElementById('modalReajusteTarifas');
    modal.classList.remove('hidden');
    modal.classList.add('flex');
};

window.fecharModalReajuste = function() {
    const modal = document.getElementById('modalReajusteTarifas');
    modal.classList.add('hidden');
    modal.classList.remove('flex');
};

window.obterTabelasAlvoReajuste = function() {
    const escopo = document.getElementById('reajusteFilialEscopo')?.value || 'TODAS';
    const ativas = window.tarifadoresAtivosCache || [];

    if (escopo === 'TODAS') return ativas;
    if (escopo === 'NULL') return ativas.filter(t => t.filial_id === null);
    return ativas.filter(t => String(t.filial_id) === String(escopo));
};

window.atualizarResumoReajuste = function() {
    const box = document.getElementById('resumoReajusteLote');
    if (!box) return;

    const alvo = window.obterTabelasAlvoReajuste();
    if (alvo.length === 0) {
        box.innerHTML = `<span class="text-rose-400 font-bold"><i class="fas fa-exclamation-triangle mr-1"></i> Nenhuma tabela ativa encontrada para o escopo selecionado.</span>`;
        return;
    }

    box.innerHTML = `
        <div class="text-emerald-400 font-bold mb-1">
            <i class="fas fa-layer-group mr-1"></i> ${alvo.length} tabela(s) ativa(s) serão reajustadas:
        </div>
        <div class="text-slate-400 text-[11px] max-h-24 overflow-y-auto space-y-0.5">
            ${alvo.map(t => `<div>• ${t.nome}</div>`).join('')}
        </div>
    `;
};

window.aplicarReajusteEmLote = async function() {
    const alvo = window.obterTabelasAlvoReajuste();
    if (alvo.length === 0) {
        alert('Nenhuma tabela ativa encontrada para aplicar o reajuste.');
        return;
    }

    const dataInicio = document.getElementById('reajusteDataInicio').value;
    if (!dataInicio) {
        alert('Informe a Data de Início da nova vigência.');
        return;
    }

    const percTransp = window.parsePercentualTarifador(document.getElementById('reajustePercTransporte').value);
    const percCarreg = window.parsePercentualTarifador(document.getElementById('reajustePercCarregamento').value);

    if (isNaN(percTransp) || isNaN(percCarreg)) {
        alert('Informe percentuais válidos (ex: 2,50 ou 2,82).');
        return;
    }

    if (percTransp === 0 && percCarreg === 0) {
        alert('Informe pelo menos um percentual de reajuste (Transporte ou Carregamento) diferente de zero.');
        return;
    }

    const identificacao = (document.getElementById('reajusteIdentificacao').value || '').trim();
    const dataFimAnterior = window.subtrairUmDiaIsoTarifador(dataInicio);

    const msgConfirm =
        `Confirmar reajuste em lote para ${alvo.length} tabela(s) ativa(s)?\n\n` +
        `• Transporte: ${percTransp >= 0 ? '+' : ''}${percTransp.toFixed(2).replace('.', ',')}%\n` +
        `• Carregamento: ${percCarreg >= 0 ? '+' : ''}${percCarreg.toFixed(2).replace('.', ',')}%\n` +
        `• Encerramento das tabelas atuais: ${window.formatarDataBrTarifador(dataFimAnterior)}\n` +
        `• Início das novas tabelas: ${window.formatarDataBrTarifador(dataInicio)}`;

    if (!confirm(msgConfirm)) return;

    const btn = document.getElementById('btnConfirmarReajuste');
    const txtOriginal = btn.innerHTML;
    btn.disabled = true;

    let sucessos = 0;
    const falhas = [];

    try {
        for (let i = 0; i < alvo.length; i++) {
            const t = alvo[i];
            btn.innerHTML = `<i class="fas fa-spinner fa-spin"></i> Processando ${i + 1}/${alvo.length}...`;

            const { error } = await window.supabaseClient.rpc('reajustar_tarifador_unico', {
                p_tarifa_id: String(t.id),
                p_perc_transp: percTransp,
                p_perc_carreg: percCarreg,
                p_data_inicio: dataInicio,
                p_identificacao: identificacao
            });

            if (error) {
                console.error(`Erro ao reajustar "${t.nome}":`, error);
                falhas.push(`${t.nome}: ${error.message}`);
                continue;
            }

            sucessos++;
        }

        if (sucessos > 0 && typeof window.registrarLogAuditoria === 'function') {
            window.registrarLogAuditoria(
                'Gerencial',
                'Reajuste Tarifador',
                `Reajuste em lote aplicado em ${sucessos}/${alvo.length} tabela(s) (Transp: ${percTransp}% | Carreg: ${percCarreg}%)`,
                'Info'
            );
        }

        window.tarifadoresDadosCache = {};

        if (falhas.length > 0) {
            alert(
                `Reajuste concluído parcialmente: ${sucessos} de ${alvo.length} tabela(s) atualizada(s).\n\n` +
                `Falhas:\n- ${falhas.join('\n- ')}`
            );
        } else {
            alert(`Reajuste aplicado com sucesso! ${sucessos} nova(s) tabela(s) criada(s) e ativada(s).`);
            window.fecharModalReajuste();
        }

        await window.carregarListaTarifadores();
    } catch (err) {
        console.error('Erro inesperado ao aplicar reajuste em lote:', err);
        alert('Erro ao aplicar reajuste em lote: ' + err.message);
    } finally {
        btn.disabled = false;
        btn.innerHTML = txtOriginal;
    }
};

// ==================== ATIVAR / EXCLUIR / CACHE ====================
window.ativarTarifador = async function(id, filialId, operacao = null, nomeTabela = '') {
    try {
        let finalFilialId = (!filialId || filialId === 'null') ? null : filialId;
        const nomeUpper = String(nomeTabela).toUpperCase();
        const termoVeiculo = nomeUpper.includes('BITREM') ? 'BITREM' : (nomeUpper.includes('TRITREM') ? 'TRITREM' : null);
                 
        let queryDesativar = window.supabaseClient.from('tarifadores').update({ ativo: false });
        if (finalFilialId === null) {
            queryDesativar = queryDesativar.is('filial_id', null);
        } else {
            queryDesativar = queryDesativar.eq('filial_id', finalFilialId);
        }

        if (operacao) {
            queryDesativar = queryDesativar.eq('operacao', operacao);
        } else {
            queryDesativar = queryDesativar.is('operacao', null);
        }

        if (termoVeiculo) {
            queryDesativar = queryDesativar.ilike('nome', `%${termoVeiculo}%`);
        }

        await queryDesativar;
        await window.supabaseClient.from('tarifadores').update({ ativo: true }).eq('id', id);
                 
        await window.carregarListaTarifadores();
    } catch (err) {
        console.error("Erro ao ativar tarifador:", err);
        alert('Erro ao ativar a tabela no banco.');
    }
};

window.excluirTarifador = async function(id) {
    if (!confirm("Tem certeza que deseja excluir esta tabela do banco de dados? Isso pode afetar o histórico de faturamento deste período.")) return;
    try {
        await window.supabaseClient.from('tarifadores').delete().eq('id', id);
        delete window.tarifadoresDadosCache[String(id)];
        await window.carregarListaTarifadores();
    } catch (err) {
        console.error("Erro ao excluir tarifador:", err);
        alert('Erro ao excluir a tabela.');
    }
};

window.carregarTarifadorAtivoCache = async function() {
    try {
        let rpcQuery = window.supabaseClient.rpc('listar_tarifadores_resumo');
        if (typeof window.aplicarFiltroFilial === 'function') {
            rpcQuery = window.aplicarFiltroFilial(rpcQuery);
        }
        const { data: rpcData, error: rpcError } = await rpcQuery;

        if (!rpcError && Array.isArray(rpcData)) {
            window.tarifadoresTodosCache = rpcData;
            window.tarifadoresAtivosCache = rpcData.filter(t => t.ativo === true);
            return;
        }

        let query = window.supabaseClient
            .from('tarifadores')
            .select('id, nome, preco_carregamento, filial_id, operacao, data_inicio, data_fim, data_importacao, ativo');
        if (typeof window.aplicarFiltroFilial === 'function') query = window.aplicarFiltroFilial(query);
                 
        const { data, error } = await query;
        if (error) throw error;
                 
        window.tarifadoresTodosCache = data || [];
        window.tarifadoresAtivosCache = (data || []).filter(t => t.ativo === true);
    } catch (err) {
        console.error("Erro ao colocar tarifadores em cache:", err);
        window.tarifadoresTodosCache = [];
        window.tarifadoresAtivosCache = [];
    }
};

window.obterDadosTarifadorPorId = async function(tarifaId) {
    const chave = String(tarifaId);
    if (Array.isArray(window.tarifadoresDadosCache[chave])) {
        return window.tarifadoresDadosCache[chave];
    }

    const { data, error } = await window.supabaseClient
        .from('tarifadores')
        .select('dados')
        .eq('id', tarifaId)
        .single();

    if (error) throw error;
    const dados = Array.isArray(data?.dados) ? data.dados : [];
    window.tarifadoresDadosCache[chave] = dados;
    return dados;
};

// ==================== BUSCA POR VIGÊNCIA (PARA CONSULTA E FATURAMENTO) ====================
window.obterTarifadorPorData = function(dataRefIso, filialId, tipoVeiculo, operacao = null) {
    const todas = window.tarifadoresTodosCache || [];
    if (todas.length === 0) return null;

    const finalFilialId = (!filialId || filialId === 'NULL' || filialId === 'null') ? null : String(filialId);
    const isFilial6 = finalFilialId === '6';
    const termoBusca = tipoVeiculo === 'BTSD' ? 'BITREM' : 'TRITREM';
    const dataAlvo = dataRefIso ? String(dataRefIso).slice(0, 10) : window.obterDataHojeIsoTarifador();

    const filtrarBase = (lista, usarGlobal = false) => lista.filter(t => {
        const matchVeiculo = String(t.nome || '').toUpperCase().includes(termoBusca);
        if (!matchVeiculo) return false;
        if (usarGlobal) return t.filial_id === null;
        const matchFilial = finalFilialId === null ? t.filial_id === null : String(t.filial_id) === finalFilialId;
        const matchOp = isFilial6 ? (t.operacao === operacao) : true;
        return matchFilial && matchOp;
    });

    const buscarVigente = (candidatas) => {
        const vigentes = candidatas.filter(t => {
            const ini = t.data_inicio ? String(t.data_inicio).slice(0, 10) : (t.data_importacao ? String(t.data_importacao).slice(0, 10) : '1900-01-01');
            const fim = t.data_fim ? String(t.data_fim).slice(0, 10) : '9999-12-31';
            return dataAlvo >= ini && dataAlvo <= fim;
        });

        if (vigentes.length === 0) return null;

        vigentes.sort((a, b) => {
            const iniA = a.data_inicio ? String(a.data_inicio).slice(0, 10) : (a.data_importacao ? String(a.data_importacao).slice(0, 10) : '');
            const iniB = b.data_inicio ? String(b.data_inicio).slice(0, 10) : (b.data_importacao ? String(b.data_importacao).slice(0, 10) : '');
            if (iniB !== iniA) return iniB.localeCompare(iniA);
            return (b.ativo ? 1 : 0) - (a.ativo ? 1 : 0);
        });
        return vigentes[0];
    };

    let candidatas = filtrarBase(todas, false);
    let encontrada = buscarVigente(candidatas);

    if (!encontrada && !isFilial6) {
        candidatas = filtrarBase(todas, true);
        encontrada = buscarVigente(candidatas);
    }

    return encontrada;
};

window.consultarTarifa = async function() {
    const filialSelect = document.getElementById('consultaFilial');
    const filialValue = filialSelect.value;
    const finalFilialId = (filialValue === 'NULL') ? null : filialValue;
    const isFilial6 = String(finalFilialId) === '6';
    const operacaoSelecionada = isFilial6 ? document.getElementById('consultaOperacao').value : null;
    const nomeFilialSelecionada = filialSelect.options[filialSelect.selectedIndex].text.toUpperCase();
         
    const tipoVeiculo = document.getElementById('consultaTipo').value; 
    const dataRef = document.getElementById('consultaDataRef')?.value || window.obterDataHojeIsoTarifador();
    const asfalto = parseFloat(document.getElementById('consultaAsfalto').value);
    const terra = parseFloat(document.getElementById('consultaTerra').value);
         
    if (isNaN(asfalto) || isNaN(terra)) {
        alert("Por favor, preencha as distâncias de asfalto e terra.");
        return;
    }
    const divRes = document.getElementById('resultadoTarifa');
    const valorEl = document.getElementById('valorTarifa');
    const carregEl = document.getElementById('valorCarregamentoConsulta');
    const msgEl = document.getElementById('msgTarifa');
         
    divRes.classList.remove('hidden');
    if (carregEl) carregEl.textContent = '';

    if (window.tarifadoresTodosCache.length === 0) {
        await window.carregarTarifadorAtivoCache();
    }

    if (window.tarifadoresTodosCache.length === 0) {
        valorEl.textContent = "R$ 0,00";
        msgEl.textContent = "Nenhuma tabela cadastrada foi encontrada no sistema.";
        msgEl.className = "text-xs text-rose-400 mt-2";
        return;
    }

    const termoBusca = tipoVeiculo === 'BTSD' ? 'BITREM' : 'TRITREM';
    let tabelaAlvo = window.obterTarifadorPorData(dataRef, finalFilialId, tipoVeiculo, operacaoSelecionada);
    let usouFallbackAtiva = false;

    if (!tabelaAlvo) {
        tabelaAlvo = window.tarifadoresAtivosCache.find(t => 
            t.nome.toUpperCase().includes(termoBusca) && 
            String(t.filial_id) === String(finalFilialId) &&
            (isFilial6 ? t.operacao === operacaoSelecionada : true)
        );
        if (!tabelaAlvo && !isFilial6) {
            tabelaAlvo = window.tarifadoresAtivosCache.find(t => 
                t.nome.toUpperCase().includes(termoBusca) && 
                t.filial_id === null
            );
        }
        if (tabelaAlvo) usouFallbackAtiva = true;
    }
    
    if (!tabelaAlvo) {
        valorEl.textContent = "R$ 0,00";
        msgEl.textContent = isFilial6 
            ? `Nenhuma tabela encontrada para Operação ${operacaoSelecionada} (${termoBusca}) em ${window.formatarDataBrTarifador(dataRef)}.`
            : `Nenhuma tabela compatível encontrada para esta Filial e Veículo em ${window.formatarDataBrTarifador(dataRef)}.`;
        msgEl.className = "text-xs text-rose-400 mt-2";
        return;
    }

    valorEl.textContent = "...";
    msgEl.textContent = "Consultando faixas da tabela...";
    msgEl.className = "text-xs text-slate-400 mt-2";

    let dados = [];
    try {
        dados = Array.isArray(tabelaAlvo.dados)
            ? tabelaAlvo.dados
            : await window.obterDadosTarifadorPorId(tabelaAlvo.id);
    } catch (err) {
        console.error('Erro ao carregar faixas da tabela:', err);
        valorEl.textContent = "R$ 0,00";
        msgEl.textContent = "Erro ao carregar as faixas desta tabela no banco.";
        msgEl.className = "text-xs text-rose-400 mt-2";
        return;
    }

    const nomeTabela = tabelaAlvo.nome;
    const precoCarreg = tabelaAlvo.preco_carregamento
        ? parseFloat(tabelaAlvo.preco_carregamento).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
        : 'R$ 0,00';

    const dtIniBr = window.formatarDataBrTarifador(tabelaAlvo.data_inicio || tabelaAlvo.data_importacao) || '-';
    const dtFimBr = tabelaAlvo.data_fim ? window.formatarDataBrTarifador(tabelaAlvo.data_fim) : 'Vigente';
    const avisoVigencia = usouFallbackAtiva
        ? ` | Sem tabela para ${window.formatarDataBrTarifador(dataRef)} (exibindo ativa atual)`
        : ` | Vigência: ${dtIniBr} até ${dtFimBr}`;

    if (carregEl) {
        carregEl.textContent = `Carregamento: ${precoCarreg}`;
    }

    // LÓGICA INTELIGENTE POR RAIO (SOMA ASFALTO + TERRA)
    const isTabelaRaio = dados.length > 0 && (dados[0].is_raio || dados[0].raio_inicial !== undefined);

    if (isTabelaRaio) {
        let distanciaTotal = asfalto + terra;
        let distArredondada = Math.round(distanciaTotal * 100) / 100;
        
        let tarifaEncontrada = dados.find(t => distArredondada >= t.raio_inicial && distArredondada <= t.raio_final);
        
        if (!tarifaEncontrada) {
            let ordenados = [...dados].sort((a,b) => a.raio_final - b.raio_final);
            tarifaEncontrada = ordenados.find(t => t.raio_final >= distArredondada);
            if (!tarifaEncontrada) tarifaEncontrada = ordenados[ordenados.length - 1];
        }
        
        if (tarifaEncontrada) {
            valorEl.textContent = tarifaEncontrada.tarifa.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
            msgEl.textContent = `Faixa aplicada (${nomeTabela}): Raio de ${tarifaEncontrada.raio_inicial} a ${tarifaEncontrada.raio_final}km (Total: ${distanciaTotal}km)${avisoVigencia}`;
            msgEl.className = usouFallbackAtiva ? "text-xs text-amber-400 mt-2" : "text-xs text-emerald-400 mt-2";
        } else {
            valorEl.textContent = "R$ 0,00";
            msgEl.textContent = `Nenhuma tarifa definida para o raio de ${distanciaTotal}km.`;
            msgEl.className = "text-xs text-rose-400 mt-2";
        }
        return;
    }

    // LÓGICA PADRÃO (MATRIZ ASFALTO X TERRA)
    const asfaltoLimites = [...new Set(dados.map(d => d.asfalto))].sort((a, b) => a - b);
    const terraLimites = [...new Set(dados.map(d => d.terra))].sort((a, b) => a - b);
    
    const isLencois = nomeFilialSelecionada.includes('LENÇÓIS') || nomeFilialSelecionada.includes('LENCOIS') || nomeTabela.toUpperCase().includes('LENCOIS');
    let asfaltoFaixa;
    
    if (isLencois) {
        asfaltoFaixa = [...asfaltoLimites].reverse().find(limite => asfalto >= limite);
    } else {
        asfaltoFaixa = asfaltoLimites.find(limite => asfalto <= limite);
    }
    
    let terraFaixa = terraLimites.find(limite => terra <= limite);
    
    if (asfaltoFaixa === undefined) {
        asfaltoFaixa = isLencois ? asfaltoLimites[0] : asfaltoLimites[asfaltoLimites.length - 1];
    }
    if (terraFaixa === undefined) terraFaixa = terraLimites[terraLimites.length - 1];
    
    const tarifaEncontrada = dados.find(t => t.asfalto === asfaltoFaixa && t.terra === terraFaixa);
    if (tarifaEncontrada) {
        valorEl.textContent = tarifaEncontrada.tarifa.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
        msgEl.textContent = `Faixa aplicada (${nomeTabela}): Asfalto ${asfaltoFaixa}km / Terra até ${terraFaixa}km${avisoVigencia}`;
        msgEl.className = usouFallbackAtiva ? "text-xs text-amber-400 mt-2" : "text-xs text-emerald-400 mt-2";
    } else {
        valorEl.textContent = "R$ 0,00";
        msgEl.textContent = "Nenhum valor encontrado para estas faixas.";
        msgEl.className = "text-xs text-rose-400 mt-2";
    }
};