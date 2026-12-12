// ==================== MÓDULO: CONJUNTOS E CAMINHÕES ====================
window.frotasManutencaoCache = [];
window.frotasManutencaoCarregando = false;
window.frotasManutencaoCarregado = false;

function extrairNumeroFrota(item) {
    if (!item || typeof item !== 'object') return '';

    const camposDiretos = [
        'apelido', 'numero_go', 'frota', 'numero_frota',
        'num_frota', 'nro_frota', 'cod_frota', 'codigo_frota',
        'prefixo', 'go', 'rmt'
    ];

    for (const campo of camposDiretos) {
        const val = item[campo];
        if (val !== undefined && val !== null && String(val).trim() !== '' && String(val).trim() !== '-') {
            return String(val).trim();
        }
    }

    return '';
}

window.carregarFrotasManutencaoParaConjuntos = async function(forcar = false) {
    if (!window.supabaseClient) return;
    if (window.frotasManutencaoCarregando) return;
    if (window.frotasManutencaoCarregado && !forcar) return;

    window.frotasManutencaoCarregando = true;

    try {
        let query = window.supabaseClient
            .from('frotas_documentos')
            .select('id, filial_id, placa, tipo_veiculo, apelido, numero_go, ativo, status_operacional, status_situacao');

        if (window.currentUser && window.currentUser.filial_id) {
            query = query.eq('filial_id', window.currentUser.filial_id);
        }

        const { data, error } = await query;
        if (error) throw error;

        const listaBruta = data || [];

        // Filtra apenas veículos ativos
        const ativos = listaBruta.filter(item => {
            if (item.ativo === false || String(item.ativo).toLowerCase() === 'false') return false;
            const sit = String(item.status_situacao || '').trim().toUpperCase();
            if (sit === 'INATIVO' || sit === 'VENDIDO' || sit === 'BAIXADO') return false;
            return true;
        });

        // Prioriza TRITREM; se não houver, aceita CAVALO; senão mantém todos ativos com placa
        const somenteTritrem = ativos.filter(item => {
            const cat = String(item.tipo_veiculo || '').toUpperCase();
            return cat.includes('TRITREM');
        });

        const somenteCavalo = ativos.filter(item => {
            const cat = String(item.tipo_veiculo || '').toUpperCase();
            return cat.includes('CAVALO');
        });

        const baseFiltrada = somenteTritrem.length > 0
            ? somenteTritrem
            : (somenteCavalo.length > 0 ? somenteCavalo : ativos);

        // Normaliza placa e frota e ordena por Frota (numérico) e depois por Placa
        window.frotasManutencaoCache = baseFiltrada
            .map(item => {
                const placaNorm = String(item.placa || '').trim().toUpperCase();
                const frotaNorm = extrairNumeroFrota(item);
                return {
                    ...item,
                    cavalo: placaNorm,
                    placa: placaNorm,
                    frota: frotaNorm
                };
            })
            .filter(item => item.cavalo !== '')
            .sort((a, b) => {
                if (a.frota && b.frota) {
                    return a.frota.localeCompare(b.frota, 'pt-BR', { numeric: true });
                }
                if (a.frota) return -1;
                if (b.frota) return 1;
                return a.cavalo.localeCompare(b.cavalo);
            });

        window.frotasManutencaoCarregado = true;
        window.configurarSelectPlacaEFrota('caminhao1Placa', 'caminhao1Frota', 'Caminhão 1 (Frota - Placa)');
        window.configurarSelectPlacaEFrota('caminhao2Placa', 'caminhao2Frota', 'Caminhão 2 (Frota - Placa)');
    } catch (err) {
        console.error("Erro ao carregar frotas:", err);
        window.frotasManutencaoCarregado = true;
    } finally {
        window.frotasManutencaoCarregando = false;
    }
};

window.configurarSelectPlacaEFrota = function(idPlaca, idFrota, placeholderTexto) {
    const campoPlaca = document.getElementById(idPlaca);
    const campoFrota = document.getElementById(idFrota);

    if (!campoPlaca) return;

    // Oculta o input redundante de Frota (continua preenchido automaticamente em segundo plano)
    if (campoFrota) {
        campoFrota.style.display = 'none';
        const labelFrota = document.querySelector(`label[for="${idFrota}"]`);
        if (labelFrota) labelFrota.style.display = 'none';
    }

    let selectPlaca = campoPlaca;

    if (campoPlaca.tagName !== 'SELECT') {
        const estiloOriginal = window.getComputedStyle(campoPlaca);
        const bgCor = (estiloOriginal.backgroundColor && estiloOriginal.backgroundColor !== 'rgba(0, 0, 0, 0)')
            ? estiloOriginal.backgroundColor
            : '#161b26';
        const txtCor = estiloOriginal.color || '#f3f4f6';
        const borda = estiloOriginal.border || '1px solid #374151';

        selectPlaca = document.createElement('select');
        selectPlaca.id = idPlaca;
        selectPlaca.className = campoPlaca.className;
        selectPlaca.style.cssText = campoPlaca.style.cssText;

        // Aplica estilo escuro compatível com os outros campos do formulário
        selectPlaca.style.backgroundColor = bgCor;
        selectPlaca.style.color = txtCor;
        selectPlaca.style.border = borda;
        selectPlaca.style.borderRadius = estiloOriginal.borderRadius || '6px';
        selectPlaca.style.padding = estiloOriginal.padding || '10px 12px';
        selectPlaca.style.height = estiloOriginal.height || 'auto';
        selectPlaca.style.width = '100%';
        selectPlaca.style.boxSizing = 'border-box';
        selectPlaca.style.cursor = 'pointer';

        campoPlaca.parentNode.replaceChild(selectPlaca, campoPlaca);

        selectPlaca.addEventListener('change', function() {
            const placaSelecionada = this.value;
            const frotaEncontrada = window.frotasManutencaoCache.find(f => f.cavalo === placaSelecionada);
            const inputFrotaAtual = document.getElementById(idFrota);

            if (inputFrotaAtual) {
                inputFrotaAtual.value = frotaEncontrada ? (frotaEncontrada.frota || '') : '';
            }
        });
    }

    const valorAtual = selectPlaca.value;
    let optionsHtml = `<option value="" style="background-color: #161b26; color: #9ca3af;">${placeholderTexto}</option>`;

    window.frotasManutencaoCache.forEach(item => {
        const labelOpcao = item.frota ? `${item.frota} - ${item.cavalo}` : item.cavalo;
        optionsHtml += `<option value="${item.cavalo}" style="background-color: #161b26; color: #f3f4f6;">${labelOpcao}</option>`;
    });

    selectPlaca.innerHTML = optionsHtml;
    if (valorAtual) {
        selectPlaca.value = valorAtual;
    }
};

window.renderizarConjuntos = function() {
    if (!window.frotasManutencaoCarregado && !window.frotasManutencaoCarregando) {
        window.carregarFrotasManutencaoParaConjuntos();
    } else {
        window.configurarSelectPlacaEFrota('caminhao1Placa', 'caminhao1Frota', 'Caminhão 1 (Frota - Placa)');
        window.configurarSelectPlacaEFrota('caminhao2Placa', 'caminhao2Frota', 'Caminhão 2 (Frota - Placa)');
    }

    const grid = document.getElementById('conjuntosList');
    if (!grid) return;

    if (conjuntos.length === 0) {
        grid.innerHTML = '<p style="padding: 20px; color: var(--text-secondary);">Nenhum conjunto cadastrado.</p>';
        return;
    }

    let html = '';
    conjuntos.forEach(c => {
        let caminhoesHtml = '';
        if(c.caminhoes) {
            c.caminhoes.forEach((cam, index) => {
                const placa = typeof cam === 'string' ? cam : cam.placa;
                // Lê 'frota' (nova versão) ou 'go' (antiga versão para compatibilidade)
                const frota = typeof cam === 'string' ? '' : (cam.frota || cam.go);

                caminhoesHtml += `
                    <div class="caminhao-item">
                        <span>  <strong>${placa}</strong> ${frota ? `| FROTA: ${frota}` : ''}</span>
                        <div style="display: flex; gap: 5px;">
                            <button class="btn-transferir" onclick="editarCaminhao(${c.id}, ${index})" title="Editar Caminhão"><i class="fas fa-pen"></i></button>
                            <button class="btn-remove-caminhao" onclick="removerCaminhao(${c.id}, ${index})" title="Remover Caminhão"><i class="fas fa-times"></i></button>
                        </div>
                    </div>
                `;
            });
        }

        html += `
            <div class="conjunto-card">
                <div class="conjunto-header" style="justify-content: flex-start; align-items: center; gap: 12px;">
                    <span class="conjunto-id" style="margin: 0;">Conjunto ${c.id}</span>
                    <button class="btn-remove-conjunto" style="padding: 6px 10px;" onclick="removerConjunto(${c.id})" title="Excluir Conjunto"><i class="fas fa-trash"></i></button>
                </div>
                <div class="caminhoes-list">
                    <strong>Caminhões Alocados:</strong>
                    ${caminhoesHtml || '<span style="font-size:0.8rem; color: #888;">Nenhum caminhão vinculado</span>'}
                </div>
                <div class="add-caminhao">
                    <div style="display:flex; gap:5px;">
                        <input type="text" id="addCamPlaca_${c.id}" placeholder="Placa" style="width: 60%; text-transform:uppercase;">
                        <input type="text" id="addCamFrota_${c.id}" placeholder="FROTA" style="width: 40%;">
                    </div>
                    <button class="btn-add-caminhao" onclick="adicionarCaminhaoAoConjunto(${c.id})">  Adicionar Placa</button>
                </div>
            </div>
        `;
    });

    grid.innerHTML = html;
}

window.adicionarConjunto = async function() {
    const idInput = document.getElementById('conjuntoId').value;
    const c1Placa = document.getElementById('caminhao1Placa').value.toUpperCase();
    let c1Frota = document.getElementById('caminhao1Frota').value;
    const c2Placa = document.getElementById('caminhao2Placa').value.toUpperCase();
    let c2Frota = document.getElementById('caminhao2Frota').value;

    // Garante preenchimento da frota pelo cache caso o campo esteja vazio
    if (c1Placa && !c1Frota && window.frotasManutencaoCache.length > 0) {
        const ref1 = window.frotasManutencaoCache.find(f => f.cavalo.toUpperCase() === c1Placa);
        if (ref1) c1Frota = ref1.frota || '';
    }
    if (c2Placa && !c2Frota && window.frotasManutencaoCache.length > 0) {
        const ref2 = window.frotasManutencaoCache.find(f => f.cavalo.toUpperCase() === c2Placa);
        if (ref2) c2Frota = ref2.frota || '';
    }

    if (!idInput) { alert('Informe o ID do Conjunto!'); return; }
    const idNum = parseInt(idInput);
    if (conjuntos.find(c => c.id === idNum)) { alert('Este Conjunto já existe na sua tela!'); return; }

    let caminhoesArr = [];
    if(c1Placa) caminhoesArr.push({ placa: c1Placa, frota: c1Frota });
    if(c2Placa) caminhoesArr.push({ placa: c2Placa, frota: c2Frota });

    let novoConjunto = { id: idNum, caminhoes: caminhoesArr };
    
    // Injeta a filial no objeto de forma padronizada
    if (typeof window.injetarFilial === 'function') {
        novoConjunto = window.injetarFilial(novoConjunto);
    }

    try {
        if (window.supabaseClient) {
            const { error } = await window.supabaseClient.from('conjuntos').insert([novoConjunto]);
            if (error) throw error;
        } else {
            const res = await db.addConjunto(novoConjunto);
            if (res && res.error) throw res.error;
        }

        // SÓ ADICIONA NO ARRAY E LIMPA A TELA SE O BANCO DE DADOS CONFIRMAR O SUCESSO
        conjuntos.push(novoConjunto);
        if (typeof salvarBackupLocal === 'function') salvarBackupLocal();
        
        document.getElementById('conjuntoId').value = '';
        document.getElementById('caminhao1Placa').value = '';
        document.getElementById('caminhao1Frota').value = '';
        document.getElementById('caminhao2Placa').value = '';
        document.getElementById('caminhao2Frota').value = '';
        
        renderizarConjuntos();
        if(typeof renderizarAlocacao === 'function') renderizarAlocacao();
        if(typeof atualizarStats === 'function') atualizarStats();
        
        alert('Conjunto criado com sucesso!');

    } catch (err) {
        console.error("Erro ao salvar conjunto:", err);
        alert('Ocorreu um erro ao salvar o conjunto no banco de dados. Verifique o console.');
    }
}

window.removerConjunto = async function(id) {
    if (!confirm('Deseja excluir este conjunto inteiro?')) return;
    
    try {
        // Exclusão protegida pelo filial_id do usuário logado
        if (window.supabaseClient && window.currentUser && window.currentUser.filial_id) {
            const { error } = await window.supabaseClient.from('conjuntos')
                .delete()
                .eq('id', id)
                .eq('filial_id', window.currentUser.filial_id);
            if (error) throw error;
        } else if (typeof db.deleteConjunto === 'function') {
            await db.deleteConjunto(id); // Fallback caso não use o cliente Supabase direto
        }

        conjuntos = conjuntos.filter(c => c.id !== id);
        
        if (typeof db !== 'undefined' && typeof db.addLog === 'function') {
            await db.addLog('Exclusão de Conjunto', `O Conjunto ID ${id} foi inteiramente apagado.`);
        }
        if (typeof renderizarLogs === 'function') renderizarLogs();
        
        if (typeof salvarBackupLocal === 'function') salvarBackupLocal();
        renderizarConjuntos();
        if (typeof renderizarAlocacao === 'function') renderizarAlocacao();
        if (typeof atualizarStats === 'function') atualizarStats();
        
    } catch (e) {
        console.error("Erro ao excluir conjunto:", e);
        alert("Erro ao excluir o conjunto do banco de dados.");
    }
}

window.removerCaminhao = async function(conjId, index) {
    const c = conjuntos.find(x => x.id === conjId);
    if (!c) return;
    
    const camRemovido = c.caminhoes[index].placa || c.caminhoes[index];
    c.caminhoes.splice(index, 1);
    
    try {
        // Atualização protegida pelo filial_id do usuário logado
        if (window.supabaseClient && window.currentUser && window.currentUser.filial_id) {
            const { error } = await window.supabaseClient.from('conjuntos')
                .update({ caminhoes: c.caminhoes })
                .eq('id', conjId)
                .eq('filial_id', window.currentUser.filial_id);
            if (error) throw error;
        } else if (typeof db.updateConjunto === 'function') {
            await db.updateConjunto(conjId, c.caminhoes);
        }

        if (typeof db !== 'undefined' && typeof db.addLog === 'function') {
            await db.addLog('Remoção de Caminhão', `Caminhão Placa ${camRemovido} removido do Conjunto ${conjId}.`);
        }
        if (typeof renderizarLogs === 'function') renderizarLogs();

        if (typeof salvarBackupLocal === 'function') salvarBackupLocal();
        renderizarConjuntos();
        if (typeof renderizarAlocacao === 'function') renderizarAlocacao();
        if (typeof atualizarStats === 'function') atualizarStats();
        
    } catch (e) {
        console.error("Erro ao remover caminhão:", e);
        alert("Erro ao atualizar o conjunto no banco de dados.");
    }
}

window.editarCaminhao = async function(conjId, index) {
    const c = conjuntos.find(x => x.id === conjId);
    if (!c) return;
    
    const camAtual = c.caminhoes[index];
    const placaAtual = typeof camAtual === 'string' ? camAtual : camAtual.placa;
    const frotaAtual = typeof camAtual === 'string' ? '' : (camAtual.frota || camAtual.go || '');

    const novaPlaca = prompt("Digite a nova Placa do caminhão:", placaAtual);
    if (novaPlaca === null) return; 
    
    const novaFrota = prompt("Digite a nova Frota do caminhão (opcional):", frotaAtual);
    if (novaFrota === null) return; 

    const placaFormatada = novaPlaca.trim().toUpperCase();
    if (!placaFormatada) {
        alert("A placa não pode ficar vazia.");
        return;
    }

    c.caminhoes[index] = { placa: placaFormatada, frota: novaFrota.trim() };
    
    try {
        // Atualização protegida pelo filial_id do usuário logado
        if (window.supabaseClient && window.currentUser && window.currentUser.filial_id) {
            const { error } = await window.supabaseClient.from('conjuntos')
                .update({ caminhoes: c.caminhoes })
                .eq('id', conjId)
                .eq('filial_id', window.currentUser.filial_id);
            if (error) throw error;
        } else if (typeof db.updateConjunto === 'function') {
            await db.updateConjunto(conjId, c.caminhoes);
        }

        if (typeof db !== 'undefined' && typeof db.addLog === 'function') {
            await db.addLog('Edição de Caminhão', `Caminhão alterado no Conjunto ${conjId}: de ${placaAtual} para ${placaFormatada}.`);
        }
        if (typeof renderizarLogs === 'function') renderizarLogs();
        
        if (typeof salvarBackupLocal === 'function') salvarBackupLocal();
        renderizarConjuntos();
        if (typeof renderizarAlocacao === 'function') renderizarAlocacao();
        if (typeof atualizarStats === 'function') atualizarStats();
        
    } catch (e) {
        console.error("Erro ao editar caminhão:", e);
        alert("Erro ao atualizar o conjunto no banco de dados.");
    }
}

window.adicionarCaminhaoAoConjunto = async function(conjId) {
    const placa = document.getElementById(`addCamPlaca_${conjId}`).value.toUpperCase();
    const frota = document.getElementById(`addCamFrota_${conjId}`).value;

    if(!placa) { alert('Informe a placa do caminhão.'); return; }

    const c = conjuntos.find(x => x.id === conjId);
    if(!c) return;

    if(!c.caminhoes) c.caminhoes = [];
    c.caminhoes.push({ placa, frota });

    try {
        // Atualização protegida pelo filial_id do usuário logado
        if (window.supabaseClient && window.currentUser && window.currentUser.filial_id) {
            const { error } = await window.supabaseClient.from('conjuntos')
                .update({ caminhoes: c.caminhoes })
                .eq('id', conjId)
                .eq('filial_id', window.currentUser.filial_id);
            if (error) throw error;
        } else if (typeof db.updateConjunto === 'function') {
            await db.updateConjunto(conjId, c.caminhoes);
        }

        if (typeof salvarBackupLocal === 'function') salvarBackupLocal();
        renderizarConjuntos();
        if (typeof renderizarAlocacao === 'function') renderizarAlocacao();
        if (typeof atualizarStats === 'function') atualizarStats();
        
    } catch (e) {
        console.error("Erro ao adicionar caminhão:", e);
        alert("Erro ao atualizar o conjunto no banco de dados.");
    }
}

// Inicializa o carregamento das placas assim que o DOM estiver pronto
document.addEventListener('DOMContentLoaded', () => {
    window.carregarFrotasManutencaoParaConjuntos();
});