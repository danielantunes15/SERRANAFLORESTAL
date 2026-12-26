// ==========================================
// js/configuracoes/banco_historico.js
// ==========================================

window.toggleMesExclusao = function() {
    const elTipo = document.getElementById('tipoExclusao');
    const elMes = document.getElementById('mesExclusao');
    const elDia = document.getElementById('diaExclusao');

    if (elTipo) {
        if (elMes) elMes.style.display = (elTipo.value === 'viagens_mes') ? 'block' : 'none';
        if (elDia) elDia.style.display = (elTipo.value === 'viagens_dia') ? 'block' : 'none';
    }
};

async function apagarRegistrosPorLote(tabela, ids) {
    const batchSize = 500;
    for (let i = 0; i < ids.length; i += batchSize) {
        const lote = ids.slice(i, i + batchSize);
        const { error } = await window.supabaseClient.from(tabela).delete().in('id', lote);
        if (error) throw new Error(error.message);
    }
}

async function coletarIdsTabela(tabela, numericFilialId, colunaDataRef = null, termoBusca = null) {
    const ids = [];
    let fetchMore = true;
    let from = 0;
    const step = 1000;

    const normalizeDateKey = (dStr) => {
        if (!dStr) return '';
        const str = String(dStr).trim();
        const parts = str.split('/');
        if (parts.length === 3) {
            let y = parts[2].split(' ')[0];
            if (y.length === 2) y = '20' + y;
            return `${parts[0].padStart(2, '0')}/${parts[1].padStart(2, '0')}/${y}`;
        }
        const isoParts = str.split(' ')[0].split('-');
        if (isoParts.length === 3 && isoParts[0].length === 4) {
            return `${isoParts[2].padStart(2, '0')}/${isoParts[1].padStart(2, '0')}/${isoParts[0]}`;
        }
        return str;
    };

    const selectCols = colunaDataRef ? `id, ${colunaDataRef}` : 'id';

    while (fetchMore) {
        let query = window.supabaseClient.from(tabela).select(selectCols).range(from, from + step - 1);
        if (numericFilialId !== null) {
            query = query.eq('filial_id', numericFilialId);
        }

        const { data, error } = await query;
        if (error) throw new Error(error.message);

        if (data && data.length > 0) {
            data.forEach(row => {
                if (!termoBusca || !colunaDataRef) {
                    ids.push(row.id);
                } else {
                    const dataNorm = normalizeDateKey(row[colunaDataRef]);
                    if (dataNorm.includes(termoBusca)) {
                        ids.push(row.id);
                    }
                }
            });
            from += step;
            if (data.length < step) fetchMore = false;
        } else {
            fetchMore = false;
        }
    }

    return ids;
}

window.initBancoHistorico = function() {
    const btnLimparBanco = document.getElementById('btnLimparBanco');
    const elTipoExclusao = document.getElementById('tipoExclusao');
    const elMesExclusao = document.getElementById('mesExclusao');
    const elDiaExclusao = document.getElementById('diaExclusao');

    if (btnLimparBanco) {
        const novoBtn = btnLimparBanco.cloneNode(true);
        btnLimparBanco.parentNode.replaceChild(novoBtn, btnLimparBanco);

        novoBtn.addEventListener('click', async () => {
            if (typeof window.verificarPermissaoTorre === 'function' && !window.verificarPermissaoTorre('excluir')) {
                window.notificarTorre('Acesso negado: seu perfil não possui permissão "Excluir" na Zona de Risco.', 'error');
                return;
            }

            if (!elTipoExclusao) return;

            const user = window.currentUser || {};
            const filial_id = (user.filial_id !== null && user.filial_id !== undefined) ? String(user.filial_id) : null;
            const isGlobalAdmin = (user.role === 'SuperAdmin' || user.role === 'Admin');

            const mapaFiliais = typeof window.obterMapaFiliaisTorre === 'function'
                ? await window.obterMapaFiliaisTorre()
                : {};

            let nomeFilial = 'DESCONHECIDA';
            if (filial_id === null && isGlobalAdmin) {
                nomeFilial = 'TODAS AS FILIAIS (MODO GLOBAL)';
            } else if (filial_id && mapaFiliais[filial_id]) {
                nomeFilial = mapaFiliais[filial_id];
            } else if (filial_id) {
                nomeFilial = `FILIAL ${filial_id}`;
            }

            const infoFilialHTML = `
                <div style="background: rgba(239, 68, 68, 0.15); border: 1px solid rgba(239, 68, 68, 0.4); padding: 12px; border-radius: 8px; margin-bottom: 15px; text-align: center;">
                    <span style="color: #fca5a5; font-size: 0.85rem; text-transform: uppercase; letter-spacing: 1px; display: block; margin-bottom: 4px;">Alvo da Exclusão:</span>
                    <strong style="color: #fff; font-size: 1.1rem; letter-spacing: 0.5px;">${nomeFilial}</strong>
                </div>
            `;

            const tipo = elTipoExclusao.value;
            let mensagemConfirmacao = '';
            let termoBusca = '';
            const exigeDuplaConfirmacao = (tipo === 'tudo' || tipo === 'viagens' || tipo === 'eventos');

            if (tipo === 'viagens_mes') {
                if (!elMesExclusao || !elMesExclusao.value) {
                    Swal.fire({ icon: 'warning', title: 'Atenção', text: 'Selecione o mês na caixinha.', background: '#1e293b', color: '#f8fafc' });
                    return;
                }
                const [yyyy, mm] = elMesExclusao.value.split('-');
                termoBusca = `${mm}/${yyyy}`;
                mensagemConfirmacao = `ATENÇÃO: Apagar banco de Produção desta operação referente APENAS ao mês <b>${termoBusca}</b>?`;
            } else if (tipo === 'viagens_dia') {
                if (!elDiaExclusao || !elDiaExclusao.value) {
                    Swal.fire({ icon: 'warning', title: 'Atenção', text: 'Selecione o dia na caixinha.', background: '#1e293b', color: '#f8fafc' });
                    return;
                }
                const [y, m, d] = elDiaExclusao.value.split('-');
                termoBusca = `${d}/${m}/${y}`;
                mensagemConfirmacao = `ATENÇÃO: Apagar banco de Produção desta operação referente APENAS ao dia <b>${termoBusca}</b>?`;
            } else if (tipo === 'tudo') {
                mensagemConfirmacao = 'ALERTA MÁXIMO: Você tem certeza que deseja apagar TODOS os dados de Viagens e Eventos desta operação?';
            } else if (tipo === 'viagens') {
                mensagemConfirmacao = 'ATENÇÃO: Apagar TODO o banco de Produção (Viagens) desta operação?';
            } else if (tipo === 'eventos') {
                mensagemConfirmacao = 'ATENÇÃO: Apagar TODO o banco de Eventos (Telemetria) desta operação?';
            }

            const swalConfig = {
                title: '<span style="color: #ef4444;">Zona de Risco</span>',
                html: `<div style="text-align: left;">${infoFilialHTML}<p style="color: #cbd5e1; font-size: 0.95rem; font-weight: 500; text-align: center;">${mensagemConfirmacao}</p>${exigeDuplaConfirmacao ? '<p style="color:#fbbf24; font-size:0.8rem; text-align:center; margin-top:10px;">Digite <b>APAGAR</b> abaixo para liberar a exclusão total:</p>' : ''}</div>`,
                icon: 'warning',
                showCancelButton: true,
                confirmButtonColor: '#ef4444',
                cancelButtonColor: '#334155',
                confirmButtonText: '<i class="fas fa-trash-alt"></i> Confirmar Exclusão',
                cancelButtonText: 'Cancelar',
                background: '#1e293b',
                color: '#f8fafc'
            };

            if (exigeDuplaConfirmacao) {
                swalConfig.input = 'text';
                swalConfig.inputPlaceholder = 'Digite APAGAR';
                swalConfig.inputValidator = (v) => (String(v || '').trim().toUpperCase() !== 'APAGAR') ? 'Digite APAGAR exatamente para confirmar.' : null;
            }

            const { isConfirmed } = await Swal.fire(swalConfig);
            if (!isConfirmed) return;

            const txtOriginal = novoBtn.innerHTML;
            try {
                novoBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Apagando...';
                novoBtn.disabled = true;
                novoBtn.classList.add('opacity-50', 'cursor-not-allowed');

                Swal.fire({
                    title: 'Apagando dados...',
                    text: 'Localizando registros e processando a exclusão...',
                    background: '#1e293b',
                    color: '#f8fafc',
                    allowOutsideClick: false,
                    didOpen: () => { Swal.showLoading(); }
                });

                const numericFilialId = filial_id ? parseInt(filial_id, 10) : null;
                const colunaDataRef = (numericFilialId === 5) ? 'data_saida_patio' : 'dataDaBaseExcel';

                let totalApagados = 0;

                if (tipo === 'viagens_mes' || tipo === 'viagens_dia' || tipo === 'viagens' || tipo === 'tudo') {
                    const idsViagens = await coletarIdsTabela(
                        'historico_viagens',
                        numericFilialId,
                        (tipo === 'viagens_mes' || tipo === 'viagens_dia') ? colunaDataRef : null,
                        (tipo === 'viagens_mes' || tipo === 'viagens_dia') ? termoBusca : null
                    );
                    if (idsViagens.length > 0) {
                        await apagarRegistrosPorLote('historico_viagens', idsViagens);
                        totalApagados += idsViagens.length;
                    }
                }

                if (tipo === 'eventos' || tipo === 'tudo') {
                    try {
                        const idsEventos = await coletarIdsTabela('historico_eventos', numericFilialId);
                        if (idsEventos.length > 0) {
                            await apagarRegistrosPorLote('historico_eventos', idsEventos);
                            totalApagados += idsEventos.length;
                        }
                    } catch (errEv) {
                        if (tipo === 'eventos') throw new Error('Tabela de eventos não disponível ou vazia: ' + errEv.message);
                    }
                }

                if (totalApagados === 0) {
                    if (tipo === 'viagens_mes' || tipo === 'viagens_dia') {
                        throw new Error(`Nenhum dado encontrado para a data/mês: ${termoBusca}`);
                    }
                    throw new Error('A base já está vazia para esta filial.');
                }

                const now = new Date();
                const pad = (n) => String(n).padStart(2, '0');
                const dataLocalExata = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;

                let logAcao = 'Exclusão';
                if (tipo === 'viagens_mes' || tipo === 'viagens_dia') logAcao = `Exclusão Viagens (${termoBusca})`;
                else if (tipo === 'tudo') logAcao = 'Exclusão Geral (Viagens + Eventos)';
                else if (tipo === 'viagens') logAcao = 'Exclusão Viagens (TUDO)';
                else if (tipo === 'eventos') logAcao = 'Exclusão Eventos (TUDO)';

                const usuarioNome = user.nome_completo || user.username || 'Sistema';
                await window.supabaseClient.from('historico_importacoes').insert([{
                    dataLancamento: dataLocalExata,
                    dataBase: logAcao,
                    qtdViagens: totalApagados,
                    usuario: usuarioNome,
                    filial_id: filial_id
                }]);

                if (typeof window.registrarLogAuditoria === 'function') {
                    window.registrarLogAuditoria(
                        'Configurações da Torre',
                        'Zona de Risco - Exclusão',
                        `${logAcao} executada em ${nomeFilial}: ${totalApagados} registro(s) apagado(s) por ${usuarioNome}.`,
                        'Crítico'
                    );
                }

                if (typeof window.carregarHistoricoImportacoes === 'function') {
                    window.carregarHistoricoImportacoes();
                }

                Swal.fire({
                    title: 'Sucesso!',
                    text: `${totalApagados} registros foram apagados com sucesso!`,
                    icon: 'success',
                    background: '#1e293b',
                    color: '#f8fafc'
                });
            } catch (err) {
                console.error('Erro na exclusão:', err);
                Swal.fire({
                    title: 'Erro!',
                    text: err.message,
                    icon: 'error',
                    background: '#1e293b',
                    color: '#f8fafc'
                });
            } finally {
                novoBtn.innerHTML = txtOriginal;
                novoBtn.disabled = false;
                novoBtn.classList.remove('opacity-50', 'cursor-not-allowed');
            }
        });
    }

    const btnRefresh = document.getElementById('btnAtualizarHistorico');
    if (btnRefresh) {
        const novoRefresh = btnRefresh.cloneNode(true);
        btnRefresh.parentNode.replaceChild(novoRefresh, btnRefresh);
        novoRefresh.addEventListener('click', window.carregarHistoricoImportacoes);
    }
};

window.carregarHistoricoImportacoes = async function() {
    const tb = document.getElementById('importHistoryBody');
    if (!tb) return;
    tb.innerHTML = '<tr><td colspan="4" class="text-center py-4 text-slate-500"><i class="fas fa-spinner fa-spin mr-2"></i> Atualizando...</td></tr>';

    try {
        const mapaFiliais = typeof window.obterMapaFiliaisTorre === 'function'
            ? await window.obterMapaFiliaisTorre()
            : {};

        let query = window.supabaseClient.from('historico_importacoes').select('*');
        const user = window.currentUser || {};
        const filialIdAtual = (user.filial_id !== null && user.filial_id !== undefined) ? String(user.filial_id) : null;

        if (filialIdAtual !== null) {
            query = query.eq('filial_id', filialIdAtual);
        }

        query = query.order('id', { ascending: false }).limit(30);

        const { data, error } = await query;
        if (error) throw error;

        const filtroTipo = document.getElementById('filtroTipoLogTorre')?.value || 'TODOS';
        let lista = data || [];
        if (filtroTipo === 'IMPORTACAO') {
            lista = lista.filter(r => !String(r.dataBase || r.periodo || '').toUpperCase().includes('EXCLUSÃO'));
        } else if (filtroTipo === 'EXCLUSAO') {
            lista = lista.filter(r => String(r.dataBase || r.periodo || '').toUpperCase().includes('EXCLUSÃO'));
        }

        tb.innerHTML = '';

        if (lista.length === 0) {
            tb.innerHTML = '<tr><td colspan="4" class="text-center py-6 text-slate-500">Nenhum log recente encontrado para o filtro selecionado.</td></tr>';
            return;
        }

        lista.forEach(r => {
            const dtLancamento = r.dataLancamento || r.data_importacao || 'Registro Recente';
            const qtdViagens = r.qtdViagens || r.registros_adicionados || 0;
            const baseInfo = r.dataBase || r.periodo || 'Importação Geral';

            const fId = r.filial_id ? String(r.filial_id) : null;
            const nomeFilialStr = fId ? (mapaFiliais[fId] || `Filial ${fId}`) : 'Global / Todas';

            const usuarioNome = r.usuario || 'Sistema / Não Registrado';
            const isExclusao = baseInfo.toUpperCase().includes('EXCLUSÃO');
            const corQtd = isExclusao ? 'text-rose-400' : 'text-emerald-400';
            const sinalQtd = isExclusao ? '-' : '+';
            const moduloIcon = isExclusao ? '<i class="fas fa-trash-alt text-rose-500"></i>' : '<i class="fas fa-truck text-sky-400"></i>';
            const textoQuantidade = (isExclusao && qtdViagens === 0) ? 'Limpeza Total' : `${sinalQtd} ${qtdViagens} registros`;

            const tr = `
                <tr class="hover:bg-slate-800/50 transition-colors border-b border-slate-800/50 text-xs">
                    <td class="px-6 py-3 font-mono text-slate-300">${dtLancamento}</td>
                    <td class="px-6 py-3 font-bold text-white flex items-center gap-2">${moduloIcon} ${usuarioNome}</td>
                    <td class="px-6 py-3 text-slate-300 font-medium">${nomeFilialStr} <br><span class="text-[10px] text-slate-500">${baseInfo}</span></td>
                    <td class="px-6 py-3 text-center font-mono font-bold ${corQtd}">${textoQuantidade}</td>
                </tr>
            `;
            tb.insertAdjacentHTML('beforeend', tr);
        });
    } catch (e) {
        console.error('Erro ao carregar histórico:', e);
        tb.innerHTML = '<tr><td colspan="4" class="text-center py-4 text-rose-500">Erro ao carregar histórico de logs.</td></tr>';
    }
};