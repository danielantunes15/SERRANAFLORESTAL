// ==================== js/cadastro_frota.js ====================

window.historicoComposicoesCache = [];
window.historicoComposicoesFiltrado = [];

window.renderizarTelaCadastroFrota = async function() {
    if(typeof carregarDadosOS === 'function') {
        await carregarDadosOS();
    }
    const campoData = document.getElementById('osFrotaDataInicial');
    if(campoData && !campoData.value) {
        const hoje = new Date();
        campoData.value = hoje.toISOString().split('T')[0];
    }
    renderizarTabelaCadastroFrota();
};

function aplicarFiltroPadraoUltimos5Dias() {
    const inputIni = document.getElementById('filtroHistCompDataInicio');
    const inputFim = document.getElementById('filtroHistCompDataFim');
    if (!inputIni || !inputFim) return;

    const hoje = new Date();
    const cincoDiasAtras = new Date();
    cincoDiasAtras.setDate(hoje.getDate() - 5);

    const fmt = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    inputIni.value = fmt(cincoDiasAtras);
    inputFim.value = fmt(hoje);
}

window.alternarAbaFrota = function(aba) {
    document.getElementById('btnAbaLista').classList.remove('active');
    document.getElementById('btnAbaCadastro').classList.remove('active');
    if (document.getElementById('btnAbaHistorico')) document.getElementById('btnAbaHistorico').classList.remove('active');

    document.getElementById('abaListaFrotas').classList.add('hidden-field');
    document.getElementById('abaCadastroFrota').classList.add('hidden-field');
    if (document.getElementById('abaHistoricoComposicoes')) document.getElementById('abaHistoricoComposicoes').classList.add('hidden-field');

    if(aba === 'lista') {
        document.getElementById('btnAbaLista').classList.add('active');
        document.getElementById('abaListaFrotas').classList.remove('hidden-field');
        renderizarTabelaCadastroFrota();
    } else if (aba === 'historico') {
        if (document.getElementById('btnAbaHistorico')) document.getElementById('btnAbaHistorico').classList.add('active');
        if (document.getElementById('abaHistoricoComposicoes')) document.getElementById('abaHistoricoComposicoes').classList.remove('hidden-field');
        aplicarFiltroPadraoUltimos5Dias();
        window.carregarHistoricoComposicoes();
    } else {
        document.getElementById('btnAbaCadastro').classList.add('active');
        document.getElementById('abaCadastroFrota').classList.remove('hidden-field');
        document.getElementById('osFrotaCategoria').value = '';
        window.mudouCategoria('', 'osFrota');
    }
};

window.mudouCategoria = function(categoria, prefix) {
    const divCavalo = document.getElementById(prefix + 'DivCavalo');
    const divNumFrota = document.getElementById(prefix + 'DivNumeroFrota');
    const divGo     = document.getElementById(prefix + 'DivGo');
    const divC1     = document.getElementById(prefix + 'DivC1');
    const divC2     = document.getElementById(prefix + 'DivC2');
    const divC3     = document.getElementById(prefix + 'DivC3');

    const statusSelect = document.getElementById(prefix + 'Status');
    if (statusSelect) {
        const currentVal = statusSelect.value;
        let optionsHTML = '<option value="Ativo">Ativo</option><option value="Inativo">Inativo</option>';
        if (categoria === 'TRITREM') {
            optionsHTML += '<option value="Reserva">Reserva</option>';
        }
        statusSelect.innerHTML = optionsHTML;
        
        if (currentVal === 'Reserva' && categoria !== 'TRITREM') {
            statusSelect.value = 'Ativo';
        } else if (currentVal) {
            statusSelect.value = currentVal;
        }
    }

    if (!divCavalo) return; // Segurança

    divCavalo.classList.remove('hidden-field');
    divNumFrota.classList.remove('hidden-field');

    divGo.classList.add('hidden-field');
    divC1.classList.add('hidden-field');
    divC2.classList.add('hidden-field');
    divC3.classList.add('hidden-field');

    if (categoria === 'TRITREM') {
        divGo.classList.remove('hidden-field');
        divC1.classList.remove('hidden-field');
        divC2.classList.remove('hidden-field');
        divC3.classList.remove('hidden-field');
    } else if (categoria === 'PRANCHA') {
        divGo.classList.remove('hidden-field');
        divC1.classList.remove('hidden-field');
    } else if (categoria === 'GRUA') {
        divCavalo.classList.add('hidden-field');
        divNumFrota.classList.add('hidden-field');
        divGo.classList.remove('hidden-field');
    } else if (categoria === 'CARRETA') {
        divCavalo.classList.add('hidden-field');
        divNumFrota.classList.add('hidden-field');
        divGo.classList.remove('hidden-field');
        divC1.classList.remove('hidden-field');
        divC2.classList.remove('hidden-field');
        divC3.classList.remove('hidden-field');
    }
};

function renderizarTabelaCadastroFrota() {
    const container = document.getElementById('containerCategorias');
    if (!container || typeof frotasManutencao === 'undefined') return;
    
    container.innerHTML = '';
    
    if (frotasManutencao.length === 0) {
        container.innerHTML = '<p style="text-align: center; color: #94a3b8; padding: 20px;">Nenhum conjunto cadastrado.</p>';
        return;
    }

    let countTritrem = 0, countTritremReserva = 0, countPrancha = 0, countComboio = 0, countGrua = 0, countCarreta = 0, countLeve = 0, countTotal = 0;

    const categoriasAgrupadas = {
        'TRITREM': [],
        'PRANCHA': [],
        'COMBOIO': [],
        'GRUA': [],
        'CARRETA': [],
        'Frota Leve': [],
        'Sem Categoria': []
    };

    frotasManutencao.forEach(f => {
        const cat = f.categoria || 'Sem Categoria';
        if (categoriasAgrupadas[cat]) categoriasAgrupadas[cat].push(f);
        else categoriasAgrupadas['Sem Categoria'].push(f);

        if (f.status === 'Ativo') {
            countTotal++;
            if (cat === 'TRITREM') countTritrem++;
            else if (cat === 'PRANCHA') countPrancha++;
            else if (cat === 'COMBOIO') countComboio++;
            else if (cat === 'GRUA') countGrua++;
            else if (cat === 'CARRETA') countCarreta++;
            else if (cat === 'Frota Leve') countLeve++;
        } else if (f.status === 'Reserva') {
            if (cat === 'TRITREM') countTritremReserva++;
        }
    });

    if (document.getElementById('resumoTritrem')) {
        document.getElementById('resumoTritrem').innerText = countTritrem;
        if (document.getElementById('resumoTritremReserva')) document.getElementById('resumoTritremReserva').innerText = countTritremReserva;
        document.getElementById('resumoPrancha').innerText = countPrancha;
        document.getElementById('resumoComboio').innerText = countComboio;
        document.getElementById('resumoGrua').innerText = countGrua;
        document.getElementById('resumoCarreta').innerText = countCarreta;
        document.getElementById('resumoLeve').innerText = countLeve;
        document.getElementById('resumoTotal').innerText = countTotal;
    }

    const ordemExibicao = ['TRITREM', 'PRANCHA', 'COMBOIO', 'GRUA', 'CARRETA', 'Frota Leve', 'Sem Categoria'];

    ordemExibicao.forEach(cat => {
        const listaOriginal = categoriasAgrupadas[cat];
        if (listaOriginal.length === 0) return;

        // LÓGICA DE ORDENAÇÃO POR Nº FROTA
        listaOriginal.sort((a, b) => {
            const numA = (a.numero_frota || a.go || a.cavalo || '').toString();
            const numB = (b.numero_frota || b.go || b.cavalo || '').toString();
            return numA.localeCompare(numB, undefined, { numeric: true, sensitivity: 'base' });
        });

        // Separar reservas se for TRITREM
        let listaPrincipal = listaOriginal;
        let listaReserva = [];

        if (cat === 'TRITREM') {
            listaPrincipal = listaOriginal.filter(f => f.status !== 'Reserva');
            listaReserva = listaOriginal.filter(f => f.status === 'Reserva');
        }

        let theadHTML = '';
        if (cat === 'CARRETA') {
            theadHTML = `
                <tr>
                    <th>Status</th>
                    <th>Nº GO (ID)</th>
                    <th>Carreta 1</th>
                    <th>Carreta 2</th>
                    <th>Carreta 3</th>
                    <th style="text-align: right;">Ações</th>
                </tr>
            `;
        } else {
            let cabecalhoDinamico = '';
            if (cat === 'TRITREM') cabecalhoDinamico = '<th>Nº GO</th><th>Carreta 1</th><th>Carreta 2</th><th>Carreta 3</th>';
            else if (cat === 'PRANCHA') cabecalhoDinamico = '<th>Nº GO</th><th>Carreta 1</th>'; 
            else if (cat === 'GRUA') cabecalhoDinamico = '<th>Nº GO</th>'; 

            let cabecalhoPlacaCavalo = (cat === 'GRUA') ? '<th>Veículo / ID</th>' : '<th>Placa (Cavalo)</th>';

            theadHTML = `
                <tr>
                    <th>Status</th>
                    <th>Data Entrada</th>
                    <th>Nº Frota</th>
                    ${cabecalhoPlacaCavalo}
                    <th>Descrição</th>
                    <th>Cor</th>
                    ${cabecalhoDinamico}
                    <th style="text-align: right;">Ações</th>
                </tr>
            `;
        }

        let htmlSecao = `
        <div class="cat-section">
            <h3 class="cat-title"><i class="fas fa-list-ul"></i> Categoria: ${cat} <span style="font-size: 0.9rem; margin-left: 10px; color: var(--text-secondary);">(${listaOriginal.length} registros)</span></h3>
            <div class="table-modern-wrapper">
                <table class="data-table-modern">
                    <thead>
                        ${theadHTML}
                    </thead>
                    <tbody>
        `;

        const renderizarLinhaTabela = (frota) => {
            const statusTexto = frota.status || 'Ativo';
            let statusCor = '#22c55e'; 
            if (statusTexto === 'Inativo') statusCor = '#ef4444';
            else if (statusTexto === 'Reserva') statusCor = '#f59e0b';
            
            const badgeStatus = `<span style="background-color: ${statusCor}20; color: ${statusCor}; padding: 3px 8px; border-radius: 4px; font-size: 0.8rem; font-weight: bold; border: 1px solid ${statusCor}40;">${statusTexto}</span>`;

            let dataFormatada = '01/04/2026';
            if (frota.data_inicial) {
                const partes = frota.data_inicial.split('-');
                if (partes.length === 3) dataFormatada = `${partes[2]}/${partes[1]}/${partes[0]}`;
            }

            let trHtml = '';

            if (cat === 'CARRETA') {
                trHtml += `
                    <tr>
                        <td>${badgeStatus}</td>
                        <td style="font-weight: bold; color: var(--ccol-blue-bright); font-size: 1.1rem;">${frota.go || '-'}</td>
                        <td>${frota.carreta1 || '-'}</td>
                        <td>${frota.carreta2 || '-'}</td>
                        <td>${frota.carreta3 || '-'}</td>
                        <td style="text-align: right; display: flex; gap: 5px; justify-content: flex-end;">
                            <button title="Engatar em Cavalo" class="btn-action-sm" style="background-color: #8b5cf6;" onclick="abrirModalTransferenciaFrota(${frota.id})"><i class="fas fa-link"></i></button>
                            <button title="Editar" class="btn-action-sm btn-edit" onclick="editarFrotaManutencao(${frota.id})"><i class="fas fa-pen"></i></button>
                            <button title="Excluir" class="btn-action-sm btn-delete" onclick="excluirFrotaManutencao(${frota.id})"><i class="fas fa-trash"></i></button>
                        </td>
                    </tr>
                `;
            } else {
                let colunasDinamicas = '';
                if (cat === 'TRITREM') {
                    colunasDinamicas = `
                        <td style="font-weight: bold;">${frota.go || '-'}</td>
                        <td>${frota.carreta1 || '-'}</td>
                        <td>${frota.carreta2 || '-'}</td>
                        <td>${frota.carreta3 || '-'}</td>
                    `;
                } else if (cat === 'PRANCHA') {
                    colunasDinamicas = `
                        <td style="font-weight: bold;">${frota.go || '-'}</td>
                        <td>${frota.carreta1 || '-'}</td>
                    `;
                } else if (cat === 'GRUA') {
                    colunasDinamicas = `<td style="font-weight: bold;">${frota.go || '-'}</td>`;
                }

                let numeroFrotaExibir = frota.numero_frota ? frota.numero_frota : '-';
                let exibirCavalo = frota.cavalo ? frota.cavalo : '<span style="color: #64748b; font-size: 0.8rem;">(Sem Placa)</span>';
                let descricaoStr = frota.descricao ? frota.descricao : '-';

                trHtml += `
                    <tr>
                        <td>${badgeStatus}</td>
                        <td style="color: #94a3b8; font-size: 0.9rem;">${dataFormatada}</td>
                        <td style="font-weight: bold; color: #e2e8f0;">${numeroFrotaExibir}</td>
                        <td style="color: var(--ccol-blue-bright); font-weight: bold; font-size: 1.1rem;">${exibirCavalo}</td>
                        <td style="font-weight: 500; color: #e2e8f0;">${descricaoStr}</td>
                        <td>${frota.cor || '-'}</td>
                        ${colunasDinamicas}
                        <td style="text-align: right; display: flex; gap: 5px; justify-content: flex-end;">
                            ${(cat === 'TRITREM' || cat === 'PRANCHA') ? `<button title="Gerenciar Composição (Trocar/Desengatar)" class="btn-action-sm" style="background-color: #8b5cf6;" onclick="abrirModalTransferenciaFrota(${frota.id})"><i class="fas fa-exchange-alt"></i></button>` : ''}
                            ${(frota.status === 'Reserva') ? `<button title="Substituir por Ativo" class="btn-action-sm" style="background-color: #f59e0b;" onclick="abrirModalSubstituicaoFrota(${frota.id})"><i class="fas fa-sync-alt"></i></button>` : ''}
                            <button title="Editar" class="btn-action-sm btn-edit" onclick="editarFrotaManutencao(${frota.id})"><i class="fas fa-pen"></i></button>
                            <button title="Excluir" class="btn-action-sm btn-delete" onclick="excluirFrotaManutencao(${frota.id})"><i class="fas fa-trash"></i></button>
                        </td>
                    </tr>
                `;
            }
            return trHtml;
        };

        listaPrincipal.forEach(frota => {
            htmlSecao += renderizarLinhaTabela(frota);
        });

        if (cat === 'TRITREM' && listaReserva.length > 0) {
            htmlSecao += `
                <tr>
                    <td colspan="12" style="text-align: center; background: rgba(245, 158, 11, 0.1); color: #f59e0b; font-weight: bold; padding: 15px; border-top: 2px solid rgba(245, 158, 11, 0.3); border-bottom: 2px solid rgba(245, 158, 11, 0.3); font-size: 1.1rem; letter-spacing: 1px;">
                        <i class="fas fa-pause-circle"></i> CONJUNTOS EM RESERVA
                    </td>
                </tr>
            `;
            listaReserva.forEach(frota => {
                htmlSecao += renderizarLinhaTabela(frota);
            });
        }

        htmlSecao += `</tbody></table></div></div>`;
        container.innerHTML += htmlSecao;
    });
}

window.salvarFrotaManutencao = async function() {
    const categoria = document.getElementById('osFrotaCategoria').value;
    const status = document.getElementById('osFrotaStatus').value;
    const data_inicial = document.getElementById('osFrotaDataInicial').value || '2026-04-01';
    const cor = document.getElementById('osFrotaCor').value.trim();
    const descricao = document.getElementById('osFrotaDescricao').value.trim().toUpperCase();
    
    if (!categoria) return alert("Por favor, selecione uma Categoria.");

    const go = (categoria === 'TRITREM' || categoria === 'PRANCHA' || categoria === 'GRUA' || categoria === 'CARRETA') ? document.getElementById('osFrotaGo').value.trim().toUpperCase() : null;

    let cavalo = '';
    let numero_frota = null;
    
    if (categoria !== 'GRUA' && categoria !== 'CARRETA') {
        cavalo = document.getElementById('osFrotaCavalo').value.trim().toUpperCase();
        if (document.getElementById('osFrotaNumeroFrota')) {
            numero_frota = document.getElementById('osFrotaNumeroFrota').value.trim().toUpperCase();
        }
        if (!cavalo) return alert("A placa do cavalo/veículo é obrigatória.");
    } else {
        cavalo = go;
        if (!cavalo) return alert("O Número GO (Nº GO) é obrigatório para cadastrar uma Grua ou Carreta (avulsa).");
    }
    
    if (cavalo) {
        const existente = frotasManutencao.find(f => f.cavalo === cavalo);
        if (existente) return alert("Já existe um cadastro para esta placa/frota. Use a opção de editar.");
    }

    const carreta1 = (categoria === 'TRITREM' || categoria === 'PRANCHA' || categoria === 'CARRETA') ? document.getElementById('osFrotaCarreta1').value.trim().toUpperCase() : null;
    const carreta2 = (categoria === 'TRITREM' || categoria === 'CARRETA') ? document.getElementById('osFrotaCarreta2').value.trim().toUpperCase() : null;
    const carreta3 = (categoria === 'TRITREM' || categoria === 'CARRETA') ? document.getElementById('osFrotaCarreta3').value.trim().toUpperCase() : null;

    try {
        let payload = { 
            cavalo: cavalo,
            numero_frota: numero_frota,
            descricao,
            status, data_inicial, cor, categoria, 
            go, carreta1, carreta2, carreta3
        };
        if (typeof window.injetarFilial === 'function') payload = window.injetarFilial(payload);
        
        const { error } = await supabaseClient.from('frotas_manutencao').insert([payload]);
        if (error) throw error;

        alert("Registro cadastrado com sucesso! A tela continuará limpa para o próximo cadastro.");
        
        document.querySelectorAll('#abaCadastroFrota input').forEach(inp => inp.value = '');
        document.getElementById('osFrotaStatus').value = 'Ativo';
        document.getElementById('osFrotaCategoria').value = '';
        document.getElementById('osFrotaDataInicial').value = new Date().toISOString().split('T')[0];
        document.getElementById('osFrotaCor').value = '';
        window.mudouCategoria('', 'osFrota');

        await carregarDadosOS();
        
    } catch(err) { alert("Erro ao inserir o novo conjunto."); console.error(err); }
};

window.editarFrotaManutencao = function(id) {
    const frota = frotasManutencao.find(f => f.id === id);
    if (!frota) return;

    document.getElementById('editFrotaCategoria').value = frota.categoria || '';
    window.mudouCategoria(frota.categoria || '', 'editFrota');

    document.getElementById('editFrotaId').value = frota.id;
    document.getElementById('editFrotaStatus').value = frota.status || 'Ativo';
    document.getElementById('editFrotaDataInicial').value = frota.data_inicial || '2026-04-01';
    document.getElementById('editFrotaCor').value = frota.cor || '';
    document.getElementById('editFrotaDescricao').value = frota.descricao || ''; 

    if (frota.categoria !== 'GRUA' && frota.categoria !== 'CARRETA') {
        document.getElementById('editFrotaCavalo').value = frota.cavalo || '';
        document.getElementById('editFrotaNumeroFrota').value = frota.numero_frota || '';
    } else {
        document.getElementById('editFrotaCavalo').value = '';
        if (document.getElementById('editFrotaNumeroFrota')) document.getElementById('editFrotaNumeroFrota').value = '';
    }

    document.getElementById('editFrotaGo').value = frota.go || '';
    document.getElementById('editFrotaCarreta1').value = frota.carreta1 || '';
    document.getElementById('editFrotaCarreta2').value = frota.carreta2 || '';
    document.getElementById('editFrotaCarreta3').value = frota.carreta3 || '';
    
    document.getElementById('modalEditarFrota').style.display = 'flex';
};

window.fecharModalEditarFrota = function() {
    document.getElementById('modalEditarFrota').style.display = 'none';
};

window.salvarEdicaoFrota = async function() {
    const id = document.getElementById('editFrotaId').value;
    const categoria = document.getElementById('editFrotaCategoria').value;
    const status = document.getElementById('editFrotaStatus').value;
    const data_inicial = document.getElementById('editFrotaDataInicial').value || '2026-04-01';
    const cor = document.getElementById('editFrotaCor').value.trim();
    const descricao = document.getElementById('editFrotaDescricao').value.trim().toUpperCase(); 

    const go = (categoria === 'TRITREM' || categoria === 'PRANCHA' || categoria === 'GRUA' || categoria === 'CARRETA') ? document.getElementById('editFrotaGo').value.trim().toUpperCase() : null;

    let cavalo = '';
    let numero_frota = null;
    
    if (categoria !== 'GRUA' && categoria !== 'CARRETA') {
        cavalo = document.getElementById('editFrotaCavalo').value.trim().toUpperCase();
        if (document.getElementById('editFrotaNumeroFrota')) {
            numero_frota = document.getElementById('editFrotaNumeroFrota').value.trim().toUpperCase();
        }
        if (!cavalo) return alert("A placa do cavalo/veículo é obrigatória.");
    } else {
        cavalo = go;
        if (!cavalo) return alert("O Número GO (Nº GO) é obrigatório.");
    }

    const carreta1 = (categoria === 'TRITREM' || categoria === 'PRANCHA' || categoria === 'CARRETA') ? document.getElementById('editFrotaCarreta1').value.trim().toUpperCase() : null;
    const carreta2 = (categoria === 'TRITREM' || categoria === 'CARRETA') ? document.getElementById('editFrotaCarreta2').value.trim().toUpperCase() : null;
    const carreta3 = (categoria === 'TRITREM' || categoria === 'CARRETA') ? document.getElementById('editFrotaCarreta3').value.trim().toUpperCase() : null;

    try {
        const payload = { 
            cavalo: cavalo,
            numero_frota: numero_frota,
            descricao, 
            status, data_inicial, cor, categoria, 
            go, carreta1, carreta2, carreta3
        };

        const { error } = await supabaseClient.from('frotas_manutencao').update(payload).eq('id', id);
        if (error) throw error;
        
        alert("Conjunto atualizado com sucesso!");
        fecharModalEditarFrota();
        await carregarDadosOS();
        renderizarTabelaCadastroFrota();
    } catch(error) { alert("Ocorreu um erro ao tentar salvar as alterações."); }
};

window.excluirFrotaManutencao = async function(id) {
    if (confirm("Excluir definitivamente este registro da frota?")) {
        await supabaseClient.from('frotas_manutencao').delete().eq('id', id);
        await carregarDadosOS();
        renderizarTabelaCadastroFrota();
    }
};

function obterUsuarioLogadoComposicao() {
    try {
        if (window.currentUser) {
            return window.currentUser.nome_completo || window.currentUser.nome || window.currentUser.username || 'Sistema';
        }
        const sessao = localStorage.getItem('ccol_user_session');
        if (sessao) {
            const u = JSON.parse(sessao);
            return u.nome_completo || u.nome || u.username || 'Sistema';
        }
    } catch (e) {}
    return 'Sistema';
}

async function registrarHistoricoComposicao(registro) {
    try {
        let payload = {
            ...registro,
            usuario: obterUsuarioLogadoComposicao()
        };
        if (typeof window.injetarFilial === 'function') {
            payload = window.injetarFilial(payload);
        }
        const { error } = await supabaseClient.from('frotas_historico_composicao').insert([payload]);
        if (error) console.warn("Aviso ao salvar histórico de composição:", error.message);
    } catch (err) {
        console.warn("Erro ao registrar histórico de composição:", err);
    }
}

window.abrirModalTransferenciaFrota = function(idOriginal) {
    const frotaOrigem = frotasManutencao.find(f => f.id === idOriginal);
    if (!frotaOrigem) return;
    document.getElementById('transfFrotaOrigemId').value = frotaOrigem.id;
    document.getElementById('transfFrotaOrigemText').innerText = frotaOrigem.cavalo + (frotaOrigem.numero_frota ? ` (${frotaOrigem.numero_frota})` : '') + (frotaOrigem.categoria === 'CARRETA' ? ' (CARRETA AVULSA)' : '');

    const inputMotivo = document.getElementById('transfFrotaMotivo');
    if (inputMotivo) inputMotivo.value = '';

    const selectDestino = document.getElementById('selectFrotaDestino');
    selectDestino.innerHTML = '<option value="">Selecione o Destino...</option>';
    
    if (frotaOrigem.categoria === 'TRITREM' || frotaOrigem.categoria === 'PRANCHA') {
        selectDestino.innerHTML += `<option value="DESENGATAR" style="color: #ef4444; font-weight: bold;">-- DESENGATAR (Mover p/ Categoria Carreta Avulsa) --</option>`;
    }

    frotasManutencao.forEach(f => {
        if (f.id !== frotaOrigem.id && (f.categoria === 'TRITREM' || f.categoria === 'PRANCHA' || f.categoria === 'CARRETA')) {
            const labelFrota = f.numero_frota ? ` - ${f.numero_frota}` : '';
            selectDestino.innerHTML += `<option value="${f.id}">${f.cavalo}${labelFrota} (${f.categoria})</option>`;
        }
    });
    document.getElementById('modalTransferenciaFrota').style.display = 'flex';
};

window.fecharModalTransferenciaFrota = function() {
    document.getElementById('modalTransferenciaFrota').style.display = 'none';
};

window.confirmarTransferenciaFrota = async function() {
    const idOrigem = document.getElementById('transfFrotaOrigemId').value;
    const idDestino = document.getElementById('selectFrotaDestino').value;
    const motivo = (document.getElementById('transfFrotaMotivo')?.value || '').trim();

    if (!idDestino) return alert("Selecione um destino ou ação.");

    const frotaOrigem = frotasManutencao.find(f => String(f.id) === String(idOrigem));
    if (!frotaOrigem) return;

    if (idDestino === 'DESENGATAR') {
        if (!frotaOrigem.carreta1 && !frotaOrigem.carreta2 && !frotaOrigem.carreta3) {
            return alert("Este cavalo já não possui carretas para desengatar.");
        }

        const numFrotaOriginal = frotaOrigem.go ? frotaOrigem.go : frotaOrigem.cavalo;
        
        let payloadCarreta = {
            categoria: 'CARRETA',
            cavalo: numFrotaOriginal,
            go: numFrotaOriginal, 
            status: 'Ativo',
            carreta1: frotaOrigem.carreta1,
            carreta2: frotaOrigem.carreta2,
            carreta3: frotaOrigem.carreta3,
            data_inicial: new Date().toISOString().split('T')[0]
        };
        
        if (typeof window.injetarFilial === 'function') payloadCarreta = window.injetarFilial(payloadCarreta);

        try {
            await supabaseClient.from('frotas_manutencao').insert([payloadCarreta]);
            
            await supabaseClient.from('frotas_manutencao').update({
                go: null, carreta1: null, carreta2: null, carreta3: null
            }).eq('id', frotaOrigem.id);

            await registrarHistoricoComposicao({
                tipo_operacao: 'DESENGATE',
                cavalo_origem: frotaOrigem.cavalo,
                frota_origem: frotaOrigem.numero_frota || null,
                cavalo_destino: 'CARRETA AVULSA (PÁTIO)',
                frota_destino: null,
                go_movimentado: frotaOrigem.go || null,
                carreta1: frotaOrigem.carreta1 || null,
                carreta2: frotaOrigem.carreta2 || null,
                carreta3: frotaOrigem.carreta3 || null,
                motivo: motivo || null
            });

            alert("Carretas desengatadas e enviadas para a aba CARRETAS!");
            fecharModalTransferenciaFrota();
            await carregarDadosOS();
            renderizarTabelaCadastroFrota();
        } catch (e) { alert("Erro ao desengatar frota."); }
        return;
    }

    const frotaDestino = frotasManutencao.find(f => String(f.id) === String(idDestino));
    if (!frotaDestino) return;

    try {
        const origGo = frotaOrigem.go;
        const origC1 = frotaOrigem.carreta1;
        const origC2 = frotaOrigem.carreta2;
        const origC3 = frotaOrigem.carreta3;

        const destGo = frotaDestino.go;
        const destC1 = frotaDestino.carreta1;
        const destC2 = frotaDestino.carreta2;
        const destC3 = frotaDestino.carreta3;

        await supabaseClient.from('frotas_manutencao').update({
            go: destGo, carreta1: destC1, carreta2: destC2, carreta3: destC3
        }).eq('id', frotaOrigem.id);

        await supabaseClient.from('frotas_manutencao').update({
            go: origGo, carreta1: origC1, carreta2: origC2, carreta3: origC3
        }).eq('id', frotaDestino.id);

        if (frotaOrigem.categoria === 'CARRETA' && !destC1 && !destC2 && !destC3) {
            await supabaseClient.from('frotas_manutencao').delete().eq('id', frotaOrigem.id);
        } else if (frotaDestino.categoria === 'CARRETA' && !origC1 && !origC2 && !origC3) {
            await supabaseClient.from('frotas_manutencao').delete().eq('id', frotaDestino.id);
        }

        const destinoTinhaCarreta = Boolean(destC1 || destC2 || destC3);
        const tipoOp = (frotaOrigem.categoria === 'CARRETA' || !destinoTinhaCarreta) ? 'ENGATE' : 'TROCA';

        await registrarHistoricoComposicao({
            tipo_operacao: tipoOp,
            cavalo_origem: frotaOrigem.categoria === 'CARRETA' ? `CARRETA AVULSA (${frotaOrigem.go || frotaOrigem.cavalo})` : frotaOrigem.cavalo,
            frota_origem: frotaOrigem.numero_frota || null,
            cavalo_destino: frotaDestino.categoria === 'CARRETA' ? `CARRETA AVULSA (${frotaDestino.go || frotaDestino.cavalo})` : frotaDestino.cavalo,
            frota_destino: frotaDestino.numero_frota || null,
            go_movimentado: origGo || null,
            carreta1: origC1 || null,
            carreta2: origC2 || null,
            carreta3: origC3 || null,
            go_retorno: destinoTinhaCarreta ? (destGo || null) : null,
            carreta1_retorno: destinoTinhaCarreta ? (destC1 || null) : null,
            carreta2_retorno: destinoTinhaCarreta ? (destC2 || null) : null,
            carreta3_retorno: destinoTinhaCarreta ? (destC3 || null) : null,
            motivo: motivo || null
        });

        alert("Gerenciamento de composição realizado com sucesso!");
        fecharModalTransferenciaFrota();
        await carregarDadosOS();
        renderizarTabelaCadastroFrota();
    } catch (e) { alert("Erro ao transferir frota."); }
};

// ==================== HISTÓRICO DE TROCAS / DESENGATES ====================
function obterDataLocalYYYYMMDD(isoString) {
    if (!isoString) return '';
    const d = new Date(isoString);
    if (isNaN(d.getTime())) return '';
    const ano = d.getFullYear();
    const mes = String(d.getMonth() + 1).padStart(2, '0');
    const dia = String(d.getDate()).padStart(2, '0');
    return `${ano}-${mes}-${dia}`;
}

window.limparFiltrosHistoricoComposicoes = function() {
    if (document.getElementById('filtroHistCompBusca')) document.getElementById('filtroHistCompBusca').value = '';
    if (document.getElementById('filtroHistCompTipo')) document.getElementById('filtroHistCompTipo').value = '';
    if (document.getElementById('filtroHistCompDataInicio')) document.getElementById('filtroHistCompDataInicio').value = '';
    if (document.getElementById('filtroHistCompDataFim')) document.getElementById('filtroHistCompDataFim').value = '';
    window.filtrarHistoricoComposicoes();
};

window.carregarHistoricoComposicoes = async function() {
    const container = document.getElementById('containerHistoricoComposicoes');
    if (container) {
        container.innerHTML = '<p style="text-align: center; color: #94a3b8; padding: 30px;"><i class="fas fa-spinner fa-spin"></i> Carregando histórico de composições...</p>';
    }

    try {
        let query = supabaseClient
            .from('frotas_historico_composicao')
            .select('*')
            .order('created_at', { ascending: false })
            .limit(500);

        if (typeof window.aplicarFiltroFilial === 'function') {
            query = window.aplicarFiltroFilial(query);
        }

        const { data, error } = await query;
        if (error) throw error;

        window.historicoComposicoesCache = data || [];
        window.filtrarHistoricoComposicoes();
    } catch (err) {
        console.error("Erro ao carregar histórico de composições:", err);
        if (container) {
            container.innerHTML = '<p style="text-align: center; color: #ef4444; padding: 30px;">Erro ao carregar histórico. Verifique se a tabela <b>frotas_historico_composicao</b> foi criada no Supabase.</p>';
        }
    }
};

window.filtrarHistoricoComposicoes = function() {
    const termo = (document.getElementById('filtroHistCompBusca')?.value || '').trim().toLowerCase();
    const tipo = document.getElementById('filtroHistCompTipo')?.value || '';
    const dataInicio = document.getElementById('filtroHistCompDataInicio')?.value || '';
    const dataFim = document.getElementById('filtroHistCompDataFim')?.value || '';

    const listaCompleta = window.historicoComposicoesCache || [];

    const filtrados = listaCompleta.filter(item => {
        if (tipo && item.tipo_operacao !== tipo) return false;

        if (dataInicio || dataFim) {
            const dataItem = obterDataLocalYYYYMMDD(item.created_at);
            if (!dataItem) return false;
            if (dataInicio && dataItem < dataInicio) return false;
            if (dataFim && dataItem > dataFim) return false;
        }

        if (!termo) return true;

        const textoItem = [
            item.cavalo_origem, item.frota_origem,
            item.cavalo_destino, item.frota_destino,
            item.go_movimentado, item.carreta1, item.carreta2, item.carreta3,
            item.go_retorno, item.carreta1_retorno, item.carreta2_retorno, item.carreta3_retorno,
            item.motivo, item.usuario
        ].filter(Boolean).join(' ').toLowerCase();

        return textoItem.includes(termo);
    });

    window.historicoComposicoesFiltrado = filtrados;

    const total = filtrados.length;
    const trocas = filtrados.filter(i => i.tipo_operacao === 'TROCA').length;
    const engates = filtrados.filter(i => i.tipo_operacao === 'ENGATE').length;
    const desengates = filtrados.filter(i => i.tipo_operacao === 'DESENGATE').length;

    if (document.getElementById('histKpiTotal')) document.getElementById('histKpiTotal').innerText = total;
    if (document.getElementById('histKpiTrocas')) document.getElementById('histKpiTrocas').innerText = trocas;
    if (document.getElementById('histKpiEngates')) document.getElementById('histKpiEngates').innerText = engates;
    if (document.getElementById('histKpiDesengates')) document.getElementById('histKpiDesengates').innerText = desengates;

    renderizarHistoricoComposicoes(filtrados);
};

function renderizarHistoricoComposicoes(lista) {
    const container = document.getElementById('containerHistoricoComposicoes');
    if (!container) return;

    if (!lista || lista.length === 0) {
        container.innerHTML = `
            <div style="text-align: center; color: #94a3b8; padding: 50px 20px; background: rgba(15, 23, 42, 0.4); border-radius: 12px; border: 1px dashed rgba(255,255,255,0.1);">
                <i class="fas fa-history" style="font-size: 2.5rem; margin-bottom: 12px; opacity: 0.4;"></i>
                <p style="margin: 0; font-size: 1rem;">Nenhuma movimentação encontrada para os filtros selecionados.</p>
            </div>
        `;
        return;
    }

    container.innerHTML = lista.map(item => {
        const dt = item.created_at ? new Date(item.created_at).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '-';

        let cardTipoClass = 'tipo-troca';
        let badgeClass = 'hist-badge-troca';
        let badgeIcon = 'fa-random';
        let badgeLabel = 'Troca de Composição';

        if (item.tipo_operacao === 'DESENGATE') {
            cardTipoClass = 'tipo-desengate';
            badgeClass = 'hist-badge-desengate';
            badgeIcon = 'fa-unlink';
            badgeLabel = 'Desengate';
        } else if (item.tipo_operacao === 'ENGATE') {
            cardTipoClass = 'tipo-engate';
            badgeClass = 'hist-badge-engate';
            badgeIcon = 'fa-link';
            badgeLabel = 'Engate';
        }

        const origemTxt = `${item.cavalo_origem || '-'}${item.frota_origem ? ` <span style="color:#94a3b8; font-size:0.85rem;">(${item.frota_origem})</span>` : ''}`;
        const destinoTxt = `${item.cavalo_destino || '-'}${item.frota_destino ? ` <span style="color:#94a3b8; font-size:0.85rem;">(${item.frota_destino})</span>` : ''}`;

        const pillsPrincipais = [];
        if (item.go_movimentado) pillsPrincipais.push(`<span class="hist-go-pill">GO: ${item.go_movimentado}</span>`);
        if (item.carreta1) pillsPrincipais.push(`<span class="hist-carreta-pill"><i class="fas fa-trailer" style="opacity:0.6;"></i> 1ª: ${item.carreta1}</span>`);
        if (item.carreta2) pillsPrincipais.push(`<span class="hist-carreta-pill"><i class="fas fa-trailer" style="opacity:0.6;"></i> 2ª: ${item.carreta2}</span>`);
        if (item.carreta3) pillsPrincipais.push(`<span class="hist-carreta-pill"><i class="fas fa-trailer" style="opacity:0.6;"></i> 3ª: ${item.carreta3}</span>`);

        let blocoRetorno = '';
        if (item.go_retorno || item.carreta1_retorno || item.carreta2_retorno || item.carreta3_retorno) {
            const pillsRetorno = [];
            if (item.go_retorno) pillsRetorno.push(`<span class="hist-go-pill">GO: ${item.go_retorno}</span>`);
            if (item.carreta1_retorno) pillsRetorno.push(`<span class="hist-carreta-pill"><i class="fas fa-trailer" style="opacity:0.6;"></i> 1ª: ${item.carreta1_retorno}</span>`);
            if (item.carreta2_retorno) pillsRetorno.push(`<span class="hist-carreta-pill"><i class="fas fa-trailer" style="opacity:0.6;"></i> 2ª: ${item.carreta2_retorno}</span>`);
            if (item.carreta3_retorno) pillsRetorno.push(`<span class="hist-carreta-pill"><i class="fas fa-trailer" style="opacity:0.6;"></i> 3ª: ${item.carreta3_retorno}</span>`);

            blocoRetorno = `
                <div style="margin-top: 10px; padding-top: 10px; border-top: 1px dashed rgba(255,255,255,0.08); display: flex; flex-wrap: wrap; align-items: center; gap: 8px;">
                    <span style="font-size: 0.78rem; color: #94a3b8; font-weight: 700; text-transform: uppercase;"><i class="fas fa-reply"></i> Retornou p/ ${item.cavalo_origem || 'Origem'}:</span>
                    ${pillsRetorno.join('')}
                </div>
            `;
        }

        const blocoMotivo = item.motivo
            ? `<div style="margin-top: 10px; background: rgba(0,0,0,0.25); padding: 8px 12px; border-radius: 6px; font-size: 0.85rem; color: #cbd5e1; border-left: 3px solid #38bdf8;"><strong style="color:#94a3b8;">Motivo:</strong> ${item.motivo}</div>`
            : '';

        return `
            <div class="hist-card ${cardTipoClass}">
                <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px; margin-bottom: 12px;">
                    <span class="hist-badge-op ${badgeClass}"><i class="fas ${badgeIcon}"></i> ${badgeLabel}</span>
                    <div style="display: flex; align-items: center; gap: 15px; font-size: 0.82rem; color: #94a3b8;">
                        <span><i class="far fa-clock"></i> ${dt}</span>
                        <span><i class="far fa-user"></i> ${item.usuario || 'Sistema'}</span>
                    </div>
                </div>

                <div style="display: flex; align-items: center; flex-wrap: wrap; gap: 12px; font-size: 1.05rem; font-weight: 800; color: #f8fafc; margin-bottom: 12px;">
                    <span style="color: #38bdf8;">${origemTxt}</span>
                    <i class="fas fa-long-arrow-alt-right" style="color: #64748b; font-size: 1.2rem;"></i>
                    <span style="color: ${item.tipo_operacao === 'DESENGATE' ? '#f87171' : '#34d399'};">${destinoTxt}</span>
                </div>

                <div style="display: flex; flex-wrap: wrap; align-items: center; gap: 8px;">
                    <span style="font-size: 0.78rem; color: #94a3b8; font-weight: 700; text-transform: uppercase;">Composição:</span>
                    ${pillsPrincipais.length > 0 ? pillsPrincipais.join('') : '<span style="color:#64748b; font-size:0.85rem;">Sem carretas informadas</span>'}
                </div>

                ${blocoRetorno}
                ${blocoMotivo}
            </div>
        `;
    }).join('');
}

window.exportarHistoricoComposicoesExcel = function() {
    const lista = window.historicoComposicoesFiltrado || [];
    if (lista.length === 0) return alert("Não há registros no histórico para exportar com os filtros atuais.");

    let csvContent = "\uFEFF";
    csvContent += "Data/Hora;Tipo Operação;Cavalo Origem;Frota Origem;Cavalo Destino;Frota Destino;GO Movimentado;Carreta 1;Carreta 2;Carreta 3;GO Retorno;Carreta 1 Retorno;Carreta 2 Retorno;Carreta 3 Retorno;Motivo;Usuário\n";

    lista.forEach(item => {
        const dt = item.created_at ? new Date(item.created_at).toLocaleString('pt-BR') : '';
        const linha = [
            dt,
            item.tipo_operacao || '',
            item.cavalo_origem || '',
            item.frota_origem || '',
            item.cavalo_destino || '',
            item.frota_destino || '',
            item.go_movimentado || '',
            item.carreta1 || '',
            item.carreta2 || '',
            item.carreta3 || '',
            item.go_retorno || '',
            item.carreta1_retorno || '',
            item.carreta2_retorno || '',
            item.carreta3_retorno || '',
            (item.motivo || '').replace(/;/g, ','),
            item.usuario || ''
        ].join(";");
        csvContent += linha + "\n";
    });

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `Historico_Trocas_Desengates_${new Date().toISOString().slice(0,10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
};


window.abrirModalSubstituicaoFrota = function(idReserva) {
    const frotaReserva = frotasManutencao.find(f => f.id === idReserva);
    if (!frotaReserva) return;
    
    document.getElementById('substFrotaReservaId').value = frotaReserva.id;
    document.getElementById('substFrotaReservaText').innerText = frotaReserva.cavalo + (frotaReserva.numero_frota ? ` (${frotaReserva.numero_frota})` : '');

    const selectAtivos = document.getElementById('selectFrotaAtivaSubst');
    selectAtivos.innerHTML = '<option value="">Selecione o Veículo Ativo...</option>';
    
    frotasManutencao.forEach(f => {
        if (f.id !== frotaReserva.id && f.status === 'Ativo' && f.categoria === frotaReserva.categoria) {
            selectAtivos.innerHTML += `<option value="${f.id}">${f.cavalo} - GO: ${f.go || 'S/GO'}</option>`;
        }
    });

    document.getElementById('modalSubstituicaoFrota').style.display = 'flex';
};

window.fecharModalSubstituicaoFrota = function() {
    document.getElementById('modalSubstituicaoFrota').style.display = 'none';
};

window.confirmarSubstituicaoFrota = async function() {
    const idReserva = document.getElementById('substFrotaReservaId').value;
    const idAtivo = document.getElementById('selectFrotaAtivaSubst').value;

    if (!idAtivo) return alert("Selecione um veículo ativo para substituir.");

    const frotaReserva = frotasManutencao.find(f => String(f.id) === String(idReserva));
    const frotaAtiva = frotasManutencao.find(f => String(f.id) === String(idAtivo));

    if (!frotaReserva || !frotaAtiva) return;

    try {
        await supabaseClient.from('frotas_manutencao').update({
            status: 'Ativo'
        }).eq('id', frotaReserva.id);

        await supabaseClient.from('frotas_manutencao').update({
            status: 'Reserva'
        }).eq('id', frotaAtiva.id);

        alert("Substituição realizada com sucesso! Os veículos inverteram o status e mantiveram suas composições.");
        fecharModalSubstituicaoFrota();
        await carregarDadosOS();
        renderizarTabelaCadastroFrota();
    } catch (e) {
        alert("Erro ao realizar a substituição no banco de dados.");
        console.error(e);
    }
};

window.exportarFrotaManutencaoExcel = function() {
    if (frotasManutencao.length === 0) return alert("Não há dados para exportar.");
    
    let csvContent = "\uFEFF"; 
    csvContent += "Status;Data Inicial;Categoria;Nº Frota;Cavalo;Descrição;Cor;Nº GO;Carreta 1;Carreta 2;Carreta 3\n";
    frotasManutencao.forEach(f => {
        let d = f.data_inicial || '2026-04-01';
        let linha = [f.status||'Ativo', d, f.categoria||'', f.numero_frota||'', f.cavalo||'', f.descricao||'', f.cor||'', f.go||'', f.carreta1||'', f.carreta2||'', f.carreta3||''].join(";");
        csvContent += linha + "\n";
    });

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "Cadastro_Frotas_OS.csv";
    link.click();
    URL.revokeObjectURL(url);
};