// ==================== modules/logistica/escala/escala_modais.js ====================

// ==================== MODAL INTELIGENTE: FROTAS SEM MOTORISTA ====================
window.abrirModalFrotasSemMotorista = function(dateKeyPreferida = '') {
    if (!window.currentDatas || window.currentDatas.length === 0) {
        window.notificarEscala('warning', 'Atenção', 'Carregue a escala primeiro.');
        return;
    }

    if (dateKeyPreferida && window.currentDatas.some(d => d.dateKey === dateKeyPreferida)) {
        window.fsmDiaSelecionado = dateKeyPreferida;
    } else {
        const primeiroComPendencia = window.currentDatas.find(d => window.frotasDescobertasSemana.some(x => x.dateKey === d.dateKey));
        window.fsmDiaSelecionado = primeiroComPendencia ? primeiroComPendencia.dateKey : window.currentDatas[0].dateKey;
    }

    document.getElementById('modalFrotasSemMotorista').classList.add('show');
    window.renderizarModalFrotasSemMotorista();
};

window.fecharModalFrotasSemMotorista = function() {
    document.getElementById('modalFrotasSemMotorista').classList.remove('show');
};

window.selecionarDiaModalFsm = function(dateKey) {
    window.fsmDiaSelecionado = dateKey;
    window.renderizarModalFrotasSemMotorista();
};

window.obterMotoristasDisponiveisNoDia = function(dateKey) {
    const mesAno = dateKey.slice(0, 7);
    const lista = [];

    motoristas.forEach(m => {
        if (m.masterDrive === 'Não' || m.destra === 'Não' || m.status === 'Férias' || m.status === 'Afastado') return;
        if (window.getAusenciaNoDia(m.id, dateKey)) return;
        if (window.getEscalaDiaComputada(m, dateKey).caminhao !== 'F') return;

        const diasSeguidos = window.calcularDiasConsecutivos(m.id, dateKey);
        const extrasMes = window.bancoHorasGlobais.filter(bh => String(bh.motorista_id) === String(m.id) && String(bh.data_extra || '').startsWith(mesAno)).length;

        lista.push({ id: m.id, nome: m.nome, apto: diasSeguidos < 6, diasSeguidos, extrasMes });
    });

    lista.sort((a, b) => {
        if (a.apto !== b.apto) return a.apto ? -1 : 1;
        if (a.extrasMes !== b.extrasMes) return a.extrasMes - b.extrasMes;
        return (a.nome || '').localeCompare(b.nome || '');
    });
    return lista;
};

window.renderizarModalFrotasSemMotorista = function() {
    const botoesContainer = document.getElementById('fsmDiasBotoes');
    const resumoEl = document.getElementById('fsmResumoContadores');
    const tbody = document.getElementById('tbFrotasSemMotorista');
    if (!botoesContainer || !tbody) return;

    const isFilial6 = window.isFilial6Escala();

    botoesContainer.innerHTML = window.currentDatas.map(d => {
        const qtd = window.frotasDescobertasSemana.filter(x => x.dateKey === d.dateKey).length;
        const ativo = d.dateKey === window.fsmDiaSelecionado;
        const bg = ativo ? '#2563eb' : 'rgba(30, 41, 59, 0.9)';
        const border = ativo ? '#60a5fa' : 'rgba(255,255,255,0.12)';
        const badgeBg = qtd > 0 ? '#ef4444' : '#10b981';
        return `<button type="button" onclick="window.selecionarDiaModalFsm('${d.dateKey}')" style="background:${bg}; border:1px solid ${border}; color:#fff; border-radius:6px; padding:5px 10px; font-size:0.78rem; font-weight:700; cursor:pointer; display:inline-flex; align-items:center; gap:6px;">
            ${d.diaTexto} ${d.diaNum}
            <span style="background:${badgeBg}; color:#fff; padding:1px 6px; border-radius:10px; font-size:0.7rem;">${qtd}</span>
        </button>`;
    }).join('');

    const pendentesDia = window.frotasDescobertasSemana.filter(x => x.dateKey === window.fsmDiaSelecionado);
    const disponiveis = window.obterMotoristasDisponiveisNoDia(window.fsmDiaSelecionado);
    const aptosCount = disponiveis.filter(d => d.apto).length;

    if (resumoEl) {
        resumoEl.innerHTML = `<span style="color:#f87171;">${pendentesDia.length} frota(s) descoberta(s)</span> • <span style="color:#34d399;">${aptosCount} motorista(s) apto(s) de folga</span>`;
    }

    if (pendentesDia.length === 0) {
        tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; padding:32px; color:#34d399; font-weight:700;">
            <i class="fas fa-check-circle" style="font-size:1.5rem; display:block; margin-bottom:8px;"></i>
            Todas as frotas estão com motorista alocado neste dia!
        </td></tr>`;
        return;
    }

    let optionsMotHtml = '<option value="" style="background:#1e293b; color:#fff;">Selecione um motorista disponível...</option>';
    disponiveis.forEach(d => {
        if (d.apto) optionsMotHtml += `<option value="${d.id}" style="background:#1e293b; color:#6ee7b7; font-weight:600;">✅ ${d.nome} (Folga • ${d.extrasMes} extra(s) no mês)</option>`;
        else optionsMotHtml += `<option value="${d.id}" disabled style="background:#1e293b; color:#f87171;">⚠️ ${d.nome} (Bloqueado: ${d.diasSeguidos} dias seguidos)</option>`;
    });

    tbody.innerHTML = pendentesDia.map((item, idx) => {
        const turnoBadge = item.turno === 'DIA'
            ? `<span style="background:rgba(250, 204, 21, 0.15); color:#fde047; border:1px solid rgba(250, 204, 21, 0.4); padding:3px 8px; border-radius:4px; font-weight:700; font-size:0.75rem;">☀️ DIA</span>`
            : `<span style="background:rgba(96, 165, 250, 0.15); color:#93c5fd; border:1px solid rgba(96, 165, 250, 0.4); padding:3px 8px; border-radius:4px; font-weight:700; font-size:0.75rem;">🌙 NOITE</span>`;

        const veicPrincipal = isFilial6 ? window.formatarVeiculoEscala(item.placa) : item.placa;
        const subLinha = !isFilial6 && item.frota && item.frota !== '-'
            ? `<small style="color:#94a3b8;">Frota: ${item.frota}</small>`
            : '';

        return `<tr style="background: rgba(0,0,0,0.2);">
            <td style="font-weight:800; color:#fff;">Conjunto ${String(item.conjuntoId).padStart(2, '0')}</td>
            <td>
                <div style="font-weight:900; color:#f87171; font-size:0.95rem;">${veicPrincipal}</div>
                ${subLinha}
            </td>
            <td>${turnoBadge}</td>
            <td style="color:#38bdf8; font-weight:700;">${item.horarioLabel}</td>
            <td>
                <select id="fsmSelectMot_${idx}" class="dark-select" style="width:100%; height:auto; min-height:38px; padding:6px 10px; line-height:1.4; font-size:0.85rem; border-radius:6px; box-sizing:border-box;">
                    ${optionsMotHtml}
                </select>
            </td>
            <td style="text-align:right;">
                <button type="button" id="fsmBtnAlocar_${idx}" class="btn-primary-green" style="padding:5px 12px; font-size:0.78rem; font-weight:700;" onclick="window.alocarMotoristaRapidoFsm(${idx}, '${item.dateKey}', '${item.placa}', '${item.turnoDbValue}')">
                    <i class="fas fa-check"></i> Alocar
                </button>
            </td>
        </tr>`;
    }).join('');
};

window.alocarMotoristaRapidoFsm = async function(idx, dateKey, placa, turnoDbValue) {
    const sel = document.getElementById(`fsmSelectMot_${idx}`);
    const btn = document.getElementById(`fsmBtnAlocar_${idx}`);
    if (!sel || !sel.value) {
        window.notificarEscala('warning', 'Selecione um motorista', 'Escolha um motorista disponível na lista antes de alocar.');
        return;
    }

    const motId = sel.value;
    const ausenciaDia = window.getAusenciaNoDia(motId, dateKey);
    if (ausenciaDia === 'PENDENTE RH' || ausenciaDia === 'FÉRIAS') {
        window.notificarEscala('error', 'Motorista Indisponível', `Este colaborador está bloqueado (${ausenciaDia}) nesta data.`);
        return;
    }

    const diasSeguidos = window.calcularDiasConsecutivos(motId, dateKey);
    if (diasSeguidos >= 6) {
        window.notificarEscala('warning', 'Alerta de Fadiga', `Este motorista completaria ${diasSeguidos} dias seguidos. Operação bloqueada.`);
        return;
    }

    const txtOri = btn.innerHTML;
    btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i>';
    btn.disabled = true;

    try {
        const idExcecao = String(`${motId}_${dateKey}`);
        await window.supabaseClient.from('escalas').upsert({
            id: idExcecao, motorista_id: motId, data: dateKey, turno: turnoDbValue, caminhao: placa, status: 'manual'
        });

        if (typeof escalas === 'undefined') window.escalas = {};
        if (!escalas[motId]) escalas[motId] = {};
        escalas[motId][dateKey] = { turno: turnoDbValue, caminhao: placa, status: 'manual' };

        let payloadBH = { motorista_id: motId, data_extra: dateKey, caminhao_placa: placa, turno: turnoDbValue };
        if (typeof window.injetarFilial === 'function') payloadBH = window.injetarFilial(payloadBH);
        await window.supabaseClient.from('rh_banco_horas').insert([payloadBH]);

        window.bancoHorasGlobais.push({ motorista_id: motId, data_extra: dateKey, caminhao_placa: placa });
        window.__escalaCache.bhSet.add(`${String(motId)}_${dateKey}`);

        const veicDisplay = window.formatarVeiculoEscala(placa);
        const mInfo = motoristas.find(x => String(x.id) === String(motId));
        if (mInfo) {
            await window.sincronizarDiaCCOLParaRHEscala(mInfo, dateKey, placa, true, 'CCOL_EXTRA_COBERTURA', `Cobertura rápida de frota (${window.isFilial6Escala() ? 'Frota' : 'Placa'} ${veicDisplay})`);
        }

        if (typeof window.registrarLogAuditoria === 'function') {
            window.registrarLogAuditoria('Logística', 'Cobertura Rápida', `Extra alocada p/ ${mInfo ? mInfo.nome : motId} dia ${dateKey.split('-').reverse().join('/')} (${window.isFilial6Escala() ? 'Frota' : 'Placa'} ${veicDisplay})`, 'Alerta');
        }

        await window.renderizarEscala(true);
        window.renderizarModalFrotasSemMotorista();
        window.notificarEscala('success', `${window.isFilial6Escala() ? 'Frota' : 'Placa'} ${veicDisplay} coberta com sucesso!`, '', true);
    } catch (e) {
        console.error(e);
        window.notificarEscala('error', 'Erro', 'Não foi possível alocar o motorista.');
        btn.innerHTML = txtOri;
        btn.disabled = false;
    }
};

// ==================== COPIAR RESUMO WHATSAPP ====================
window.copiarResumoEscalaWhatsApp = function() {
    if (!window.currentDatas || window.currentDatas.length === 0) {
        window.notificarEscala('warning', 'Atenção', 'Nenhuma escala carregada para copiar.');
        return;
    }

    const diaBase = window.currentDatas[0];
    const dataStr = diaBase.dateKey;
    const dataFmt = `${diaBase.diaNum} (${diaBase.diaTexto})`;

    let escaladosDia = [], escaladosNoite = [], ausentes = [], extras = [];

    motoristas.forEach(m => {
        const eq = window.getEq(m);
        const aus = window.getAusenciaNoDia(m.id, dataStr);
        const esc = window.getEscalaDiaComputada(m, dataStr);
        const isExtra = window.__escalaCache.bhSet.has(`${String(m.id)}_${dataStr}`);
        const conjTxt = !window.isMotoristaSemFrota(m) ? `C${String(m.conjuntoId).padStart(2, '0')}` : 'S/F';

        if (aus) {
            ausentes.push(`• ${m.nome} (${conjTxt}) — *${aus}*`);
        } else if (esc.caminhao && esc.caminhao !== 'F') {
            const veicExib = window.formatarVeiculoEscala(esc.caminhao);
            const linha = `• ${conjTxt} | *${veicExib}* — ${m.nome}${isExtra ? ' *(EXTRA)*' : ''}`;
            if (isExtra) extras.push(linha);
            if (['D', 'E', 'F'].includes(eq)) escaladosNoite.push(linha);
            else escaladosDia.push(linha);
        }
    });

    let texto = `🚛 *ESCALA OPERACIONAL CCOL — ${dataFmt}*\n━━━━━━━━━━━━━━━━━━━━\n`;
    texto += `☀️ *TURNO DIA (${escaladosDia.length})*\n${escaladosDia.length > 0 ? escaladosDia.join('\n') : '_Nenhum motorista escalado_'}`;
    texto += `\n\n🌙 *TURNO NOITE (${escaladosNoite.length})*\n${escaladosNoite.length > 0 ? escaladosNoite.join('\n') : '_Nenhum motorista escalado_'}`;
    if (extras.length > 0) texto += `\n\n🟢 *BANCO DE HORAS / EXTRAS (${extras.length})*\n${extras.join('\n')}`;
    if (ausentes.length > 0) texto += `\n\n⚠️ *AUSÊNCIAS / FÉRIAS / ATESTADOS (${ausentes.length})*\n${ausentes.join('\n')}`;

    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(texto).then(() => {
            window.notificarEscala('success', 'Resumo copiado para o WhatsApp!', `Escala do dia ${diaBase.diaNum} pronta para colar.`, true);
        }).catch(() => {
            window.notificarEscala('info', 'Resumo gerado', `<textarea style="width:100%;height:200px;background:#0f172a;color:#fff;padding:8px;">${texto}</textarea>`);
        });
    } else {
        window.notificarEscala('info', 'Resumo gerado', `<textarea style="width:100%;height:200px;background:#0f172a;color:#fff;padding:8px;">${texto}</textarea>`);
    }
};

// ==================== PARADAS PROGRAMADAS (OFICINA) ====================
window.verificarParadasPendentesLogistica = function() {
    const qtd = (window.paradasProgramadasGlobais || []).length;
    const kpiPar = document.getElementById('kpiParadasOficina');
    const kpiCard = document.getElementById('kpiCardParadas');
    if (kpiPar) kpiPar.innerText = qtd;
    if (kpiCard) {
        if (qtd > 0) kpiCard.classList.add('alerta-parada-suave');
        else kpiCard.classList.remove('alerta-parada-suave');
    }
};

window.alternarAbaParadasLogistica = function(aba) {
    window.abaParadasLogisticaAtual = aba === 'historico' ? 'historico' : 'pendentes';
    const btnPend = document.getElementById('btnTabParadasPendentes');
    const btnHist = document.getElementById('btnTabParadasHistorico');
    if (btnPend && btnHist) {
        btnPend.className = window.abaParadasLogisticaAtual === 'pendentes' ? 'btn-primary-blue' : 'btn-secondary-dark';
        btnHist.className = window.abaParadasLogisticaAtual === 'historico' ? 'btn-primary-blue' : 'btn-secondary-dark';
    }
    window.carregarListaParadasLogistica();
};

window.abrirModalParadasLogistica = async function() {
    window.abaParadasLogisticaAtual = 'pendentes';
    const btnPend = document.getElementById('btnTabParadasPendentes');
    const btnHist = document.getElementById('btnTabParadasHistorico');
    if (btnPend && btnHist) { btnPend.className = 'btn-primary-blue'; btnHist.className = 'btn-secondary-dark'; }
    document.getElementById('modalParadasLogistica').classList.add('show');
    await window.carregarListaParadasLogistica();
};

window.fecharModalParadasLogistica = function() {
    document.getElementById('modalParadasLogistica').classList.remove('show');
};

window.carregarListaParadasLogistica = async function() {
    const tbody = document.getElementById('tbListaParadasLogistica');
    tbody.innerHTML = '<tr><td colspan="7" style="text-align:center; padding: 20px;"><i class="fas fa-spinner fa-spin"></i> Buscando solicitações...</td></tr>';

    try {
        const filialId = (window.currentUser && window.currentUser.filial_id && window.currentUser.filial_id !== 'CENTRAL') ? window.currentUser.filial_id : null;
        let query = window.supabaseClient.from('manutencao_paradas_programadas').select('*');
        if (filialId !== null) query = query.eq('filial_id', filialId);

        if (window.abaParadasLogisticaAtual === 'pendentes') query = query.eq('status', 'Pendente').order('data_programada', { ascending: true });
        else query = query.order('data_programada', { ascending: false }).limit(20);

        const { data, error } = await query;
        if (error) throw error;

        let listaFiltrada = data || [];
        if (window.abaParadasLogisticaAtual === 'pendentes') {
            listaFiltrada = listaFiltrada.filter(p => !p.status_logistica || p.status_logistica === 'Pendente');
        } else {
            listaFiltrada = listaFiltrada.filter(p => p.status_logistica === 'Parou' || p.status_logistica === 'Não Parou' || p.status !== 'Pendente').slice(0, 10);
        }

        if (listaFiltrada.length === 0) {
            tbody.innerHTML = `<tr><td colspan="7" style="text-align:center; color: var(--text-secondary); padding: 24px;">${window.abaParadasLogisticaAtual === 'pendentes' ? 'Nenhuma parada pendente de confirmação no momento.' : 'Nenhum registro recente no histórico.'}</td></tr>`;
            return;
        }

        const unseenIds = listaFiltrada.filter(p => !p.visualizado_em && (p.status === 'Pendente')).map(p => p.id);
        const nomeUser = window.obterUsuarioLogadoEscalaCCOL();

        if (unseenIds.length > 0) {
            const agora = window.obterDataHoraLocalParaDB();
            listaFiltrada.forEach(p => { if (unseenIds.includes(p.id)) { p.visualizado_por = nomeUser; p.visualizado_em = agora; } });
            window.supabaseClient.from('manutencao_paradas_programadas').update({ visualizado_por: nomeUser, visualizado_em: agora }).in('id', unseenIds);
        }

        tbody.innerHTML = listaFiltrada.map(p => {
            const dataFmt = window.formatarDataHoraCerta(p.data_programada);
            const veicExib = window.formatarVeiculoEscala(p.placa);
            let vistoStr = p.visualizado_em
                ? `<span style="color:#10b981; font-size:0.8rem;"><i class="fas fa-check-double"></i> ${p.visualizado_por} <br><small>${window.formatarDataHoraCerta(p.visualizado_em)}</small></span>`
                : '<span style="color:#94a3b8; font-size:0.8rem;"><i class="fas fa-eye-slash"></i> Não Visto</span>';

            let acaoHtml = '', statusLogHtml = '';
            const statLog = p.status_logistica || 'Pendente';

            if (statLog === 'Pendente') {
                statusLogHtml = `<span style="color: #f59e0b; font-weight:bold;">Pendente</span>`;
                acaoHtml = `<div style="display:flex; gap:5px; justify-content:flex-end;">
                    <button class="btn-primary-green input-compacto" style="padding:4px 8px; font-size:0.75rem;" onclick="window.confirmarAcaoParadaLogistica(${p.id}, 'Parou')">Sim, Parou</button>
                    <button class="btn-secondary-dark input-compacto" style="padding:4px 8px; font-size:0.75rem; color:#ef4444; border-color:rgba(239,68,68,0.3);" onclick="window.confirmarAcaoParadaLogistica(${p.id}, 'Não Parou')">Não Parou</button>
                </div>`;
            } else if (statLog === 'Parou') {
                statusLogHtml = `<span style="color: #10b981; font-weight:bold;"><i class="fas fa-check"></i> Parou</span><br><small style="color:var(--text-secondary); font-size:0.7rem;">Por: ${p.confirmado_por || '-'}</small>`;
            } else {
                let motivoHtml = p.motivo_nao_parou ? `<div style="margin-top:6px;padding:6px;background:rgba(239,68,68,0.1);border:1px solid rgba(239,68,68,0.3);border-radius:4px;color:#fca5a5;font-size:0.75rem;text-align:left;max-width:200px;"><strong>Motivo:</strong> ${p.motivo_nao_parou}</div>` : '';
                statusLogHtml = `<span style="color: #ef4444; font-weight:bold;"><i class="fas fa-times"></i> Não Parou</span><br><small style="color:var(--text-secondary); font-size:0.7rem;">Por: ${p.confirmado_por || '-'}</small>${motivoHtml}`;
            }

            let statusOfiHtml = p.status === 'Pendente' ? `<span style="color:#f59e0b;">Aguardando...</span>` : `<span style="color:#10b981;">${p.status}</span>`;

            return `<tr style="background: rgba(0,0,0,0.2);">
                <td style="font-weight: 900; color: #fff; font-size: 1rem;">${veicExib}</td>
                <td style="color: var(--ccol-blue-bright); font-weight: bold; font-size: 0.85rem;"><i class="fas fa-clock"></i> ${dataFmt}</td>
                <td style="color: var(--text-secondary); font-size: 0.85rem;">${p.motivo}</td>
                <td style="font-size: 0.85rem;">${statusOfiHtml}</td>
                <td>${vistoStr}</td>
                <td>${statusLogHtml}</td>
                <td style="text-align: right;">${acaoHtml}</td>
            </tr>`;
        }).join('');
    } catch(e) {
        console.error(e);
        tbody.innerHTML = '<tr><td colspan="7" style="text-align:center; color: #ef4444; padding: 20px;">Erro ao carregar solicitações.</td></tr>';
    }
};

window.confirmarAcaoParadaLogistica = async function(id, acao) {
    let motivoNaoParou = null;

    if (typeof Swal !== 'undefined') {
        if (acao === 'Não Parou') {
            const { value: motivo, isConfirmed } = await Swal.fire({
                title: 'Registrar "Não Parou"', input: 'textarea', inputLabel: 'Informe o motivo obrigatório:',
                inputPlaceholder: 'Ex: Veículo em viagem crítica na fazenda...', showCancelButton: true,
                confirmButtonText: 'Confirmar', cancelButtonText: 'Cancelar', confirmButtonColor: '#ef4444',
                background: '#1e293b', color: '#fff',
                inputValidator: (v) => (!v || !v.trim()) ? 'É obrigatório informar o motivo!' : null,
                didOpen: () => { const c = document.querySelector('.swal2-container'); if (c) c.style.zIndex = '99999'; }
            });
            if (!isConfirmed) return;
            motivoNaoParou = motivo.trim();
        } else {
            const res = await Swal.fire({
                icon: 'question', title: 'Confirmar Parada', text: `Confirma registrar que o veículo "${acao}"?`,
                showCancelButton: true, confirmButtonText: 'Sim, confirmar', cancelButtonText: 'Cancelar',
                confirmButtonColor: '#10b981', background: '#1e293b', color: '#fff',
                didOpen: () => { const c = document.querySelector('.swal2-container'); if (c) c.style.zIndex = '99999'; }
            });
            if (!res.isConfirmed) return;
        }
    } else {
        if (acao === 'Não Parou') {
            motivoNaoParou = prompt('Informe o motivo obrigatório de não ter parado:');
            if (!motivoNaoParou || !motivoNaoParou.trim()) return;
            motivoNaoParou = motivoNaoParou.trim();
        } else if (!confirm(`Confirma registrar que o veículo "${acao}"?`)) return;
    }

    try {
        let payload = {
            status_logistica: acao,
            confirmado_por: window.obterUsuarioLogadoEscalaCCOL(),
            confirmado_em: window.obterDataHoraLocalParaDB()
        };
        if (motivoNaoParou) payload.motivo_nao_parou = motivoNaoParou;

        await window.supabaseClient.from('manutencao_paradas_programadas').update(payload).eq('id', id);
        await window.carregarListaParadasLogistica();
        await window.carregarAusenciasGlobais();
        window.renderizarEscala(true);
        window.notificarEscala('success', 'Status da parada atualizado!', '', true);
    } catch(e) {
        window.notificarEscala('error', 'Erro', 'Erro ao confirmar ação.');
    }
};

// ==================== MODAIS RH E BANCO DE HORAS ====================
window.abrirModalFaltaLogistica = async function() {
    if (!window.listaParaSelectColaboradores || window.listaParaSelectColaboradores.length === 0) {
        if (typeof window.carregarListaBaseColaboradores === 'function') {
            const btn = document.getElementById('btnLancarFaltaLogistica');
            const originalHtml = btn.innerHTML;
            btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Aguarde...';
            await window.carregarListaBaseColaboradores();
            btn.innerHTML = originalHtml;
        }
    }
    if (typeof window.abrirModalAbsenteismo === 'function') window.abrirModalAbsenteismo('FALTA');
    else window.notificarEscala('error', 'Erro', 'O módulo de Absenteísmo (RH) não está carregado no sistema.');
};

window.abrirModalAtestadoLogistica = async function() {
    if (!window.currentUser || String(window.currentUser.filial_id) !== '1') {
        window.notificarEscala('warning', 'Acesso Restrito', 'O lançamento de atestado pelo CCOL está disponível apenas para a Filial 1.');
        return;
    }
    if (!window.listaParaSelectColaboradores || window.listaParaSelectColaboradores.length === 0) {
        if (typeof window.carregarListaBaseColaboradores === 'function') {
            const btn = document.getElementById('btnLancarAtestadoLogistica');
            const originalHtml = btn ? btn.innerHTML : '';
            if (btn) btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Aguarde...';
            await window.carregarListaBaseColaboradores();
            if (btn) btn.innerHTML = originalHtml;
        }
    }
    if (typeof window.abrirModalAbsenteismo === 'function') window.abrirModalAbsenteismo('ATESTADO');
    else window.notificarEscala('error', 'Erro', 'O módulo de Absenteísmo (RH) não está carregado no sistema.');
};

window.abrirBancoHorasPrePreenchido = async function(dateKey, placa = '', motoristaId = '') {
    window.abrirModalBancoHoras();
    const inpData = document.getElementById('bhData');
    if (inpData && dateKey) {
        inpData.value = dateKey;
        await window.carregarDadosBancoHoras();
        if (placa) { const selCam = document.getElementById('bhCaminhao'); if (selCam) selCam.value = placa; }
        if (motoristaId) { const selMot = document.getElementById('bhMotorista'); if (selMot) selMot.value = motoristaId; }
    }
};

window.abrirModalBancoHoras = function() {
    document.getElementById('bhData').value = '';
    document.getElementById('bhMotorista').innerHTML = '<option value="">Selecione uma data primeiro...</option>';
    document.getElementById('bhCaminhao').innerHTML = '<option value="">Selecione uma data primeiro...</option>';

    let htmlTurnos = '<option value="">Selecione o Turno...</option>';
    window.getCiclos().forEach(c => {
        htmlTurnos += `<option value="${c.dbValue}" style="background-color: #1e293b; color: #ffffff;">${c.labelDia} / ${c.labelNoite}</option>`;
    });
    document.getElementById('bhTurno').innerHTML = htmlTurnos;
    document.getElementById('modalBancoHoras').classList.add('show');
};

window.fecharModalBancoHoras = function() {
    document.getElementById('modalBancoHoras').classList.remove('show');
};

window.carregarDadosBancoHoras = async function() {
    const dataStr = document.getElementById('bhData').value;
    const selMotorista = document.getElementById('bhMotorista');
    const selCaminhao = document.getElementById('bhCaminhao');

    if (!dataStr) {
        selMotorista.innerHTML = '<option value="">Selecione uma data primeiro...</option>';
        selCaminhao.innerHTML = '<option value="">Selecione uma data primeiro...</option>';
        return;
    }

    selCaminhao.innerHTML = '<option value="">Carregando veículos...</option>';

    let htmlMot = '<option value="" style="background-color: #1e293b; color: #ffffff;">Selecione o motorista de folga...</option>';
    const disponiveis = window.obterMotoristasDisponiveisNoDia(dataStr);
    disponiveis.forEach(m => {
        if (m.apto) htmlMot += `<option value="${m.id}" style="background-color: #1e293b; color: #6ee7b7;">✅ ${m.nome} (Folga • ${m.extrasMes} extra(s) no mês)</option>`;
        else htmlMot += `<option value="${m.id}" disabled style="background-color: #1e293b; color: #f87171;">⚠️ ${m.nome} (Bloqueado: ${m.diasSeguidos} dias seguidos)</option>`;
    });
    selMotorista.innerHTML = htmlMot;

    let htmlCam = '<option value="" style="background-color: #1e293b; color: #ffffff;">Selecione o veículo...</option>';
    try {
        const isFilial6 = window.isFilial6Escala();
        let alocacoesHoje = {};
        motoristas.forEach(m => {
            const aus = window.getAusenciaNoDia(m.id, dataStr);
            const esc = window.getEscalaDiaComputada(m, dataStr);
            if (esc.caminhao !== 'F' && esc.caminhao !== 'T') {
                if (!alocacoesHoje[esc.caminhao]) alocacoesHoje[esc.caminhao] = [];
                alocacoesHoje[esc.caminhao].push({ motorista: m, ausencia: aus });
            }
        });

        let caminhoesOptions = [];
        const adicionarOpcaoVeiculo = (placaBruta, frotaExtra = '') => {
            const placa = String(placaBruta || '').trim();
            if (!placa) return;
            let statusCam = 'Livre (Sem Motorista)', color = '#10b981';
            let verificadores = frotaExtra ? [placa, frotaExtra] : [placa];
            let ocupadoPor = [], ausentes = [];

            verificadores.forEach(v => {
                if (alocacoesHoje[v]) {
                    alocacoesHoje[v].forEach(x => {
                        if (x.ausencia) ausentes.push(x.ausencia);
                        else ocupadoPor.push(x.motorista.nome.split(' ')[0]);
                    });
                }
            });

            if (ocupadoPor.length > 0) { statusCam = `Ocupado (${ocupadoPor.join(', ')})`; color = '#ef4444'; }
            else if (ausentes.length > 0) { statusCam = `Motorista Ausente (${ausentes.join(', ')})`; color = '#f59e0b'; }

            const desc = isFilial6 ? window.formatarVeiculoEscala(placa) : placa;
            caminhoesOptions.push({ placa, desc: String(desc), status: statusCam, color });
        };

        let query = window.supabaseClient.from('frotas_manutencao').select('cavalo, frota, categoria').eq('status', 'Ativo');
        if (typeof window.aplicarFiltroFilial === 'function') query = window.aplicarFiltroFilial(query);

        const { data: frotasDB, error } = await query;

        if (!error && frotasDB && frotasDB.length > 0) {
            frotasDB.forEach(f => {
                if (!f.categoria || !f.categoria.toUpperCase().includes('TRITREM')) return;
                adicionarOpcaoVeiculo(f.cavalo, f.frota);
            });
        }

        if (isFilial6 && typeof conjuntos !== 'undefined' && Array.isArray(conjuntos)) {
            conjuntos.forEach(c => {
                if (!c || !Array.isArray(c.caminhoes)) return;
                c.caminhoes.forEach(cam => {
                    const placa = typeof cam === 'string' ? cam : cam.placa;
                    const frota = typeof cam === 'string' ? '' : (cam.frota || '');
                    adicionarOpcaoVeiculo(placa, frota);
                });
            });
        }

        const uniqueOptions = [];
        const mapOptions = new Map();
        for (const item of caminhoesOptions) {
            if (!mapOptions.has(item.placa)) { mapOptions.set(item.placa, true); uniqueOptions.push(item); }
        }

        if (uniqueOptions.length === 0) {
            htmlCam += `<option value="">Nenhum TRITREM disponível ou cadastrado.</option>`;
        } else {
            uniqueOptions.sort((a,b) => String(a.desc).localeCompare(String(b.desc), undefined, { numeric: true, sensitivity: 'base' })).forEach(c => {
                htmlCam += `<option value="${c.placa}" style="background-color: #1e293b; color: ${c.color}; font-weight: bold;">${c.desc} - ${c.status}</option>`;
            });
        }
    } catch(e) {
        console.error("Erro ao carregar veículos: ", e);
        htmlCam += `<option value="">Erro ao carregar veículos</option>`;
    }
    selCaminhao.innerHTML = htmlCam;
};

window.salvarBancoHoras = async function() {
    const dataStr = document.getElementById('bhData').value;
    const motId = document.getElementById('bhMotorista').value;
    const caminhao = document.getElementById('bhCaminhao').value;
    const turno = document.getElementById('bhTurno').value;

    if (!dataStr || !motId || !caminhao || !turno) {
        window.notificarEscala('warning', 'Campos obrigatórios', 'Preencha todos os campos antes de confirmar.');
        return;
    }

    const ausenciaDia = window.getAusenciaNoDia(motId, dataStr);
    if (ausenciaDia === 'PENDENTE RH' || ausenciaDia === 'FÉRIAS') {
        window.notificarEscala('error', 'Motorista Indisponível', `Este colaborador está bloqueado (${ausenciaDia}) nesta data.`);
        return;
    }

    const consecutiveDays = window.calcularDiasConsecutivos(motId, dataStr);
    if (consecutiveDays >= 6) {
        window.notificarEscala('warning', 'Alerta de Fadiga (Limite Excedido)', `Operação Bloqueada! Ao alocar este motorista no dia <b>${dataStr.split('-').reverse().join('/')}</b>, ele trabalhará <b>${consecutiveDays} dias seguidos</b>.<br><br>A regra permite no máximo 5 dias de trabalho consecutivos.`);
        return;
    }

    const btn = document.getElementById('btnSalvarBH');
    const txtOri = btn.innerHTML;
    btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Salvando...';
    btn.disabled = true;

    try {
        const idExcecao = String(`${motId}_${dataStr}`);
        await window.supabaseClient.from('escalas').upsert({
            id: idExcecao, motorista_id: motId, data: dataStr, turno: turno, caminhao: caminhao, status: 'manual'
        });

        if (typeof escalas === 'undefined') window.escalas = {};
        if (!escalas[motId]) escalas[motId] = {};
        escalas[motId][dataStr] = { turno: turno, caminhao: caminhao, status: 'manual' };

        let payloadBH = { motorista_id: motId, data_extra: dataStr, caminhao_placa: caminhao, turno: turno };
        if (typeof window.injetarFilial === 'function') payloadBH = window.injetarFilial(payloadBH);
        await window.supabaseClient.from('rh_banco_horas').insert([payloadBH]);

        window.bancoHorasGlobais.push({ motorista_id: motId, data_extra: dataStr, caminhao_placa: caminhao });
        window.__escalaCache.bhSet.add(`${String(motId)}_${dataStr}`);

        const veicDisplay = window.formatarVeiculoEscala(caminhao);
        const mInfo = motoristas.find(x => String(x.id) === String(motId));
        if (mInfo) {
            await window.sincronizarDiaCCOLParaRHEscala(mInfo, dataStr, caminhao, true, 'CCOL_EXTRA_BH', `Extra lançada pelo CCOL (${window.isFilial6Escala() ? 'Frota' : 'Placa'} ${veicDisplay})`);
        }

        if (typeof window.registrarLogAuditoria === 'function') {
            window.registrarLogAuditoria('Logística', 'Banco de Horas', `Extra lançada p/ ${mInfo ? mInfo.nome : motId} dia ${dataStr.split('-').reverse().join('/')} (${window.isFilial6Escala() ? 'Frota' : 'Placa'} ${veicDisplay})`, 'Alerta');
        }

        window.notificarEscala('success', 'Banco de horas (Extra) lançado!', '', true);
        window.fecharModalBancoHoras();
        window.renderizarEscala(true);
    } catch (e) {
        console.error(e);
        window.notificarEscala('error', 'Erro', 'Erro ao salvar banco de horas.');
    } finally {
        btn.innerHTML = txtOri;
        btn.disabled = false;
    }
};

// ==================== EXPORTAÇÃO EXCEL (.XLSX) ESTILIZADA ====================
window.garantirExcelJS = function() {
    return new Promise((resolve, reject) => {
        if (typeof ExcelJS !== 'undefined') return resolve(ExcelJS);
        const script = document.createElement('script');
        script.src = 'https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js';
        script.onload = () => resolve(window.ExcelJS);
        script.onerror = () => reject(new Error('Falha ao carregar biblioteca ExcelJS.'));
        document.head.appendChild(script);
    });
};

window.exportarEscalaMensalExcel = async function() {
    const btn = document.getElementById('btnExportarExcel');
    const txtOri = btn ? btn.innerHTML : '';
    if (btn) { btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Gerando...'; btn.disabled = true; }

    try {
        await window.garantirExcelJS();
        await window.carregarAusenciasGlobais();

        const isFilial6 = window.isFilial6Escala();
        const inputData = document.getElementById('dataInicioEscala');
        let dataBase = inputData && inputData.value ? new Date(inputData.value + 'T00:00:00') : new Date();
        const ano = dataBase.getFullYear(), mes = dataBase.getMonth();
        const diasNoMes = new Date(ano, mes + 1, 0).getDate();
        const mesStr = String(mes + 1).padStart(2, '0');

        const workbook = new ExcelJS.Workbook();
        workbook.creator = 'SGC - Serrana Florestal';
        workbook.created = new Date();

        const wsEscala = workbook.addWorksheet(`Escala_${mesStr}_${ano}`, { views: [{ state: 'frozen', xSplit: 6, ySplit: 2 }] });
        const wsResumo = workbook.addWorksheet(`Resumo_${mesStr}_${ano}`, { views: [{ state: 'frozen', xSplit: 0, ySplit: 2 }] });

        const bordaFina = {
            top: { style: 'thin', color: { argb: 'FFCBD5E1' } }, left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
            bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } }, right: { style: 'thin', color: { argb: 'FFCBD5E1' } }
        };

        wsEscala.mergeCells(1, 1, 1, 6 + diasNoMes);
        const tituloEscala = wsEscala.getCell(1, 1);
        tituloEscala.value = `SERRANA FLORESTAL — ESCALA OPERACIONAL MENSAL (${mesStr}/${ano})`;
        tituloEscala.font = { name: 'Calibri', size: 13, bold: true, color: { argb: 'FFFFFFFF' } };
        tituloEscala.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
        tituloEscala.alignment = { vertical: 'middle', horizontal: 'center' };
        wsEscala.getRow(1).height = 28;

        const cabecalho = ['Horário', 'Conjunto', isFilial6 ? 'FROTA' : 'FROTA/Placa', 'EQUIPE', 'Posição', 'Colaborador'];
        for (let dia = 1; dia <= diasNoMes; dia++) cabecalho.push(`${String(dia).padStart(2, '0')}/${mesStr}`);

        const headerRow = wsEscala.addRow(cabecalho);
        headerRow.height = 22;
        headerRow.eachCell(cell => {
            cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
            cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };
            cell.alignment = { vertical: 'middle', horizontal: 'center' };
            cell.border = bordaFina;
        });

        wsResumo.mergeCells(1, 1, 1, 9);
        const tituloResumo = wsResumo.getCell(1, 1);
        tituloResumo.value = `RESUMO MENSAL DE ESCALA E ABSENTEÍSMO (${mesStr}/${ano})`;
        tituloResumo.font = { name: 'Calibri', size: 13, bold: true, color: { argb: 'FFFFFFFF' } };
        tituloResumo.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
        tituloResumo.alignment = { vertical: 'middle', horizontal: 'center' };
        wsResumo.getRow(1).height = 28;

        const headerResumo = wsResumo.addRow(['Conjunto', 'Equipe', 'Colaborador', 'Dias Trabalhados', 'Folgas', 'Extras (BH)', 'Faltas', 'Atestados/Férias', 'Total Dias']);
        headerResumo.height = 22;
        headerResumo.eachCell(cell => {
            cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
            cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };
            cell.alignment = { vertical: 'middle', horizontal: 'center' };
            cell.border = bordaFina;
        });

        let mOrdenados = [...motoristas].sort((a, b) => {
            const conjA = !window.isMotoristaSemFrota(a) ? Number(a.conjuntoId) : 999999;
            const conjB = !window.isMotoristaSemFrota(b) ? Number(b.conjuntoId) : 999999;
            return conjA - conjB || window.pesoEquipe(window.getEq(a)) - window.pesoEquipe(window.getEq(b));
        });

        let somaTrab = 0, somaFolga = 0, somaExtra = 0, somaFalta = 0, somaAtestado = 0;

        mOrdenados.forEach(m => {
            let eq = window.getEq(m), posStr = '-', goStr = '-';
            let nomeConjunto = !window.isMotoristaSemFrota(m) ? `Conjunto ${String(m.conjuntoId).padStart(2, '0')}` : 'S/F';

            if (typeof conjuntos !== 'undefined') {
                const conj = conjuntos.find(c => String(c.id) === String(m.conjuntoId));
                if (conj && conj.caminhoes && conj.caminhoes.length > 0) {
                    let cam1 = conj.caminhoes[0], cam2 = conj.caminhoes.length > 1 ? conj.caminhoes[1] : cam1;
                    let getCamId = (cam) => {
                        if (typeof cam === 'string') return isFilial6 ? window.formatarVeiculoEscala(cam, conj) : cam;
                        if (isFilial6) {
                            const fRes = window.formatarVeiculoEscala(cam.placa, conj);
                            return (fRes && fRes !== cam.placa) ? fRes : (cam.frota || cam.go || cam.placa || '-');
                        }
                        return cam.frota || cam.go || cam.placa || '-';
                    };
                    let go1 = getCamId(cam1), go2 = getCamId(cam2);
                    if (eq === 'A' || eq === 'D') goStr = go1;
                    else if (eq === 'B' || eq === 'E') goStr = go2;
                    else if (eq === 'C' || eq === 'F') goStr = (go1 !== '-' && go2 !== '-' && go1 !== go2) ? `${go1} / ${go2}` : go1;
                }
            }

            if (eq === 'A' || eq === 'D') posStr = 'FROTA 1';
            else if (eq === 'B' || eq === 'E') posStr = 'FROTA 2';
            else if (eq === 'C' || eq === 'F') posStr = 'FOLGUISTA';

            let excelTurno = m.turno || '-';
            if (m.turno && m.turno !== '-') {
                let cMatch = window.getCiclos().find(c => c.dbValue === m.turno);
                if (cMatch) excelTurno = (['A', 'B', 'C'].includes(eq)) ? cMatch.labelDia : cMatch.labelNoite;
            }

            const rowValues = [excelTurno, nomeConjunto, goStr, eq !== '-' ? eq : '-', posStr, m.nome];
            const estilosDias = [];
            let cntTrab = 0, cntFolga = 0, cntExtra = 0, cntFalta = 0, cntAtestado = 0;

            for (let dia = 1; dia <= diasNoMes; dia++) {
                const dataAtualStr = `${ano}-${mesStr}-${String(dia).padStart(2, '0')}`;
                const ausencia = window.getAusenciaNoDia(m.id, dataAtualStr);
                const isExtra = window.__escalaCache.bhSet.has(`${String(m.id)}_${dataAtualStr}`);

                if (ausencia) {
                    rowValues.push(ausencia);
                    if (ausencia === 'FALTA') { cntFalta++; estilosDias.push({ bg: 'FFFCA5A5', fg: 'FF7F1D1D' }); }
                    else if (ausencia === 'PENDENTE RH') { cntAtestado++; estilosDias.push({ bg: 'FFFECACA', fg: 'FF991B1B' }); }
                    else { cntAtestado++; estilosDias.push({ bg: 'FFFDE047', fg: 'FF713F12' }); }
                } else {
                    const escalaDia = window.getEscalaDiaComputada(m, dataAtualStr);
                    if (escalaDia.caminhao === 'F') {
                        cntFolga++; rowValues.push('F'); estilosDias.push({ bg: 'FFFED7AA', fg: 'FF9A3412' });
                    } else {
                        cntTrab++;
                        let valTxt = window.formatarVeiculoEscala(escalaDia.caminhao);
                        if (isExtra) { cntExtra++; valTxt += ' (BH)'; estilosDias.push({ bg: 'FFA7F3D0', fg: 'FF065F46' }); }
                        else estilosDias.push({ bg: 'FFBFDBFE', fg: 'FF1E3A8A' });
                        rowValues.push(valTxt);
                    }
                }
            }

            const rowEsc = wsEscala.addRow(rowValues);
            rowEsc.height = 19;
            rowEsc.eachCell((cell, colNumber) => {
                cell.border = bordaFina;
                cell.font = { name: 'Calibri', size: 10, bold: colNumber === 6 };
                cell.alignment = { vertical: 'middle', horizontal: colNumber === 6 ? 'left' : 'center' };
                if (colNumber > 6) {
                    const est = estilosDias[colNumber - 7];
                    if (est) {
                        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: est.bg } };
                        cell.font = { name: 'Calibri', size: 9, bold: true, color: { argb: est.fg } };
                    }
                }
            });

            somaTrab += cntTrab; somaFolga += cntFolga; somaExtra += cntExtra; somaFalta += cntFalta; somaAtestado += cntAtestado;

            const rowRes = wsResumo.addRow([nomeConjunto, eq, m.nome, cntTrab, cntFolga, cntExtra, cntFalta, cntAtestado, diasNoMes]);
            rowRes.height = 19;
            rowRes.eachCell((cell, colNumber) => {
                cell.border = bordaFina;
                cell.font = { name: 'Calibri', size: 10, bold: colNumber === 3 };
                cell.alignment = { vertical: 'middle', horizontal: colNumber === 3 ? 'left' : 'center' };
            });
        });

        const totalRow = wsResumo.addRow(['TOTAL GERAL', '-', `${mOrdenados.length} Motoristas`, somaTrab, somaFolga, somaExtra, somaFalta, somaAtestado, mOrdenados.length * diasNoMes]);
        totalRow.height = 22;
        totalRow.eachCell((cell, colNumber) => {
            cell.border = bordaFina;
            cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
            cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
            cell.alignment = { vertical: 'middle', horizontal: colNumber === 3 ? 'left' : 'center' };
        });

        wsEscala.columns = [{ width: 16 }, { width: 14 }, { width: 15 }, { width: 8 }, { width: 12 }, { width: 32 }, ...Array.from({ length: diasNoMes }, () => ({ width: 11 }))];
        wsResumo.columns = [{ width: 15 }, { width: 9 }, { width: 34 }, { width: 17 }, { width: 12 }, { width: 13 }, { width: 11 }, { width: 15 }, { width: 12 }];

        const buffer = await workbook.xlsx.writeBuffer();
        const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
        const link = document.createElement('a');
        link.href = URL.createObjectURL(blob);
        link.download = `Escala_Mensal_${mesStr}_${ano}.xlsx`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);

        window.notificarEscala('success', 'Excel (.xlsx) estilizado gerado!', 'Planilha com Escala + Resumo Mensal pronta.', true);
    } catch (e) {
        console.error(e);
        window.notificarEscala('error', 'Erro na exportação', 'Não foi possível gerar o arquivo Excel.');
    } finally {
        if (btn) { btn.innerHTML = txtOri; btn.disabled = false; }
    }
};

// ==================== IMPRESSÕES ====================
window.abrirModalImpressao = function() {
    const hojeData = new Date();
    document.getElementById('printData').value = `${hojeData.getFullYear()}-${String(hojeData.getMonth() + 1).padStart(2, '0')}-${String(hojeData.getDate()).padStart(2, '0')}`;
    document.getElementById('modalImpressaoDiaria').classList.add('show');
};

window.fecharModalImpressao = function() { document.getElementById('modalImpressaoDiaria').classList.remove('show'); };

window.imprimirRelatorioEscalaSemanal = function() {
    if (!window.currentDatas || window.currentDatas.length === 0) {
        window.notificarEscala('warning', 'Atenção', 'Nenhuma semana renderizada. Selecione a data no painel primeiro.');
        return;
    }

    const isFilial6 = window.isFilial6Escala();
    const filtroSelectEl = document.getElementById('filtroConjuntoEscala');
    const filtroSelec = filtroSelectEl ? filtroSelectEl.value : 'todos';
    let conjuntosRender = filtroSelec !== 'todos' ? conjuntos.filter(c => String(c.id) === String(filtroSelec)) : [...conjuntos];
    if (conjuntosRender.length === 0) { window.notificarEscala('warning', 'Atenção', 'Nenhum dado para imprimir.'); return; }

    let html = `<html><head><title>Escala Semanal</title><style>
        @page { size: A4 landscape; margin: 10mm; } body { font-family: Arial, sans-serif; margin: 0; color: #000; font-size: 11px; }
        .header { text-align: center; border-bottom: 2px solid #000; padding-bottom: 5px; margin-bottom: 15px; } h1 { margin: 0; font-size: 18px; text-transform: uppercase; }
        .trinca-box { margin-bottom: 15px; border: 2px solid #000; display: flex; break-inside: avoid; flex-direction: column; }
        .trinca-num { background: #eee; border-bottom: 2px solid #000; font-weight: bold; font-size: 14px; padding: 5px 10px; }
        table { width: 100%; border-collapse: collapse; text-align: center; } th, td { border: 1px solid #000; padding: 4px; font-size: 10px; } th { background-color: #d1d5db; }
        .dia-bg { background-color: #fef9c3; } .noite-bg { background-color: #dbeafe; } .trab { background-color: #d4edda; font-weight: bold; } .folga { background-color: #f8d7da; color: #721c24; font-weight: bold; }
    </style></head><body><div class="header"><h1>Serrana Florestal - Escala Automática</h1><p><strong>Semana Iniciada em: ${window.currentDatas[0].diaNum}</strong></p></div>`;

    conjuntosRender.forEach(conj => {
        let motoristasDoConjunto = motoristas.filter(m => String(m.conjuntoId) === String(conj.id));
        if (motoristasDoConjunto.length === 0) return;

        let gDia = motoristasDoConjunto.filter(m => ['A', 'B', 'C'].includes(window.getEq(m))).sort((a,b) => window.pesoEquipe(window.getEq(a)) - window.pesoEquipe(window.getEq(b)));
        let gNoite = motoristasDoConjunto.filter(m => ['D', 'E', 'F'].includes(window.getEq(m))).sort((a,b) => window.pesoEquipe(window.getEq(a)) - window.pesoEquipe(window.getEq(b)));

        const renderTable = (grupo, titulo, classeTr) => {
            if (grupo.length === 0) return '';
            let tHtml = `<tr><td colspan="12" style="background: #e5e7eb; font-weight: bold; text-align: left; padding-left: 10px; font-size: 12px;">${titulo}</td></tr>`;
            grupo.forEach(m => {
                let eq = window.getEq(m), goStr = '-', posStr = '-';
                if (conj.caminhoes && conj.caminhoes.length > 0) {
                    let cam1 = conj.caminhoes[0], cam2 = conj.caminhoes.length > 1 ? conj.caminhoes[1] : cam1;
                    const getIdent = (cam) => {
                        if (!cam) return '-';
                        if (typeof cam === 'string') return isFilial6 ? window.formatarVeiculoEscala(cam, conj) : '-';
                        if (isFilial6) {
                            const fRes = window.formatarVeiculoEscala(cam.placa, conj);
                            return (fRes && fRes !== cam.placa) ? fRes : (cam.frota || cam.go || '-');
                        }
                        return cam.frota || cam.go || '-';
                    };
                    let go1 = getIdent(cam1), go2 = getIdent(cam2);
                    if (eq === 'A' || eq === 'D') { goStr = go1; posStr = 'FROTA 1'; }
                    else if (eq === 'B' || eq === 'E') { goStr = go2; posStr = 'FROTA 2'; }
                    else { goStr = (go1!=='-' && go2!=='-' && go1!==go2)?`${go1}/${go2}`:go1; posStr = 'FOLGUISTA'; }
                }
                let printTurno = m.turno || '-';
                if (m.turno && m.turno !== '-') {
                    let cMatch = window.getCiclos().find(c => c.dbValue === m.turno);
                    if (cMatch) printTurno = (['A','B','C'].includes(eq)) ? cMatch.labelDia : cMatch.labelNoite;
                }
                tHtml += `<tr class="${classeTr}"><td>${printTurno}</td><td>${goStr}</td><td>${eq}</td><td>${posStr}</td><td style="text-align:left;"><b>${m.nome}</b></td>`;
                window.currentDatas.forEach(d => {
                    const ausencia = window.getAusenciaNoDia(m.id, d.dateKey);
                    let valorExibicao = '', cellClass = '';
                    if (ausencia) { valorExibicao = ausencia; cellClass = 'folga'; }
                    else {
                        const esc = window.getEscalaDiaComputada(m, d.dateKey);
                        const isF = esc.caminhao === 'F';
                        valorExibicao = isF ? 'F' : window.formatarVeiculoEscala(esc.caminhao, conj);
                        cellClass = isF ? 'folga' : 'trab';
                        if (esc.turnoDinamico && esc.turnoDinamico !== '-') valorExibicao += `<br><span style="font-size:8px;">${esc.turnoDinamico}</span>`;
                    }
                    tHtml += `<td class="${cellClass}">${valorExibicao}</td>`;
                });
                tHtml += `</tr>`;
            });
            return tHtml;
        };

        html += `<div class="trinca-box"><div class="trinca-num">CONJUNTO ${String(conj.id).padStart(2, '0')}</div>`;
        html += `<table><thead><tr><th style="width:11%;">HORÁRIO</th><th style="width:11%;">${isFilial6 ? 'FROTA' : 'FROTA/PLACA'}</th><th style="width:5%;">EQ</th><th style="width:11%;">POSIÇÃO</th><th style="text-align:left;">COLABORADOR</th>${window.currentDatas.map(d => `<th style="width:8%;">${d.diaTexto}<br>${d.diaNum}</th>`).join('')}</tr></thead><tbody>`;
        html += renderTable(gDia, 'EQUIPES A, B, C (DIA NA REF)', 'dia-bg');
        html += renderTable(gNoite, 'EQUIPES D, E, F (NOITE NA REF)', 'noite-bg');
        html += `</tbody></table></div>`;
    });

    html += `<script>window.print();<\/script></body></html>`;
    const w = window.open('', '', 'width=1200,height=800');
    w.document.write(html);
    w.document.close();
};

window.gerarRelatorioImpressao = async function() {
    const dataStr = document.getElementById('printData').value;
    const turnoFiltro = document.getElementById('printTurno').value;
    if (!dataStr) { window.notificarEscala('warning', 'Atenção', 'Selecione uma data para impressão.'); return; }

    await window.carregarAusenciasGlobais();
    const [ano, mes, dia] = dataStr.split('-');
    const dataFormatada = `${dia}/${mes}/${ano}`;

    let html = `<html><head><title>Escala Diária - ${dataFormatada}</title><style>
        @page { size: A4 portrait; margin: 15mm; } body { font-family: Arial, sans-serif; margin: 0; color: #000; font-size: 12px; }
        .header { text-align: center; border-bottom: 2px solid #000; padding-bottom: 10px; margin-bottom: 20px; } h1 { margin: 0; font-size: 20px; text-transform: uppercase; }
        table { width: 100%; border-collapse: collapse; text-align: center; margin-bottom: 20px; } th, td { border: 1px solid #000; padding: 6px; font-size: 11px; }
        th { background-color: #d1d5db; text-transform: uppercase; } .trab { background-color: #d4edda; font-weight: bold; }
        .vazio-row { background-color: #fee2e2; color: #ef4444; } .vazio-cell { background-color: #fca5a5; font-weight: bold; color: #7f1d1d;}
        .section-title { font-size: 14px; font-weight: bold; margin-bottom: 10px; background: #eee; padding: 5px; border: 1px solid #000; }
    </style></head><body><div class="header"><h1>Serrana Florestal - Escala Diária</h1><p><strong>Data: ${dataFormatada} | Turno: ${turnoFiltro}</strong></p></div>`;

    let motoristasFiltrados = [...motoristas];
    if (turnoFiltro === 'Dia') motoristasFiltrados = motoristasFiltrados.filter(m => ['A', 'B', 'C'].includes(window.getEq(m)));
    else if (turnoFiltro === 'Noite') motoristasFiltrados = motoristasFiltrados.filter(m => ['D', 'E', 'F'].includes(window.getEq(m)));

    const trabs = [], caminhoesOcupados = [];
    motoristasFiltrados.forEach(m => {
        const eq = window.getEq(m), ausencia = window.getAusenciaNoDia(m.id, dataStr), escala = window.getEscalaDiaComputada(m, dataStr);
        const trinca = !window.isMotoristaSemFrota(m) ? String(m.conjuntoId).padStart(2, '0') : 'S/F';
        let relTurno = m.turno || '-';
        if (escala.turnoDinamico && escala.turnoDinamico !== '-' && escala.turnoDinamico !== m.turno) relTurno = escala.turnoDinamico;
        else if (m.turno && m.turno !== '-') {
            let cMatch = window.getCiclos().find(c => c.dbValue === m.turno);
            if (cMatch) relTurno = (['A','B','C'].includes(eq)) ? cMatch.labelDia : cMatch.labelNoite;
        }
        if (ausencia) trabs.push({ nome: m.nome, trinca, eq, turno: relTurno, caminhao: ausencia });
        else if (escala.caminhao !== 'F') {
            trabs.push({ nome: m.nome, trinca, eq, turno: relTurno, caminhao: escala.caminhao });
            if (escala.caminhao !== 'T' && escala.caminhao !== 'TRAB') caminhoesOcupados.push(escala.caminhao);
        }
    });

    conjuntos.forEach(conj => {
        if (conj.caminhoes) {
            conj.caminhoes.forEach(cam => {
                const placa = typeof cam === 'string' ? cam : cam.placa;
                if (!caminhoesOcupados.includes(placa)) trabs.push({ nome: '', trinca: String(conj.id).padStart(2, '0'), eq: '-', turno: '-', caminhao: placa });
            });
        }
    });

    trabs.sort((a, b) => {
        const turnoA = a.turno !== '-' && a.turno ? a.turno : '99:99';
        const turnoB = b.turno !== '-' && b.turno ? b.turno : '99:99';
        if (turnoA !== turnoB) return turnoA.localeCompare(turnoB);
        const trincaA = a.trinca === 'S/F' ? 9999 : Number(a.trinca);
        const trincaB = b.trinca === 'S/F' ? 9999 : Number(b.trinca);
        if (trincaA !== trincaB) return trincaA - trincaB;
        return window.formatarVeiculoEscala(a.caminhao).localeCompare(window.formatarVeiculoEscala(b.caminhao), undefined, { numeric: true, sensitivity: 'base' });
    });

    let tHtml = `<div class="section-title">RELATÓRIO GERAL (ESCALADOS E CAMINHÕES DISPONÍVEIS) (${trabs.length} registros)</div>`;
    tHtml += `<table><thead><tr><th style="width: 14%">HORÁRIO</th><th style="width: 10%">CONJUNTO</th><th style="width: 38%">MOTORISTA</th><th style="width: 10%">EQUIPE</th><th style="width: 28%">STATUS / ${window.isFilial6Escala() ? 'FROTA' : 'CAMINHÃO'}</th></tr></thead><tbody>`;
    trabs.forEach(l => {
        const isVazio = l.nome === '';
        const statusStr = (l.caminhao === 'T' || l.caminhao === 'TRAB') ? 'TRABALHO (SEM CAMINHÃO)' : window.formatarVeiculoEscala(l.caminhao);
        tHtml += `<tr class="${isVazio ? 'vazio-row' : ''}"><td style="font-weight:bold;">${l.turno === '99:99' ? '-' : l.turno}</td><td>${l.trinca}</td><td style="text-align:left; font-weight:bold;">${isVazio ? 'SEM MOTORISTA' : l.nome}</td><td>${l.eq}</td><td class="${isVazio ? 'vazio-cell' : 'trab'}">${statusStr}</td></tr>`;
    });
    tHtml += `</tbody></table>`;

    html += tHtml + `<div style="margin-top: 30px; text-align: center; font-size: 10px; color: #555;">Relatório gerado pelo sistema CCOL em ${new Date().toLocaleString('pt-BR')}</div><script>window.onload = function() { window.print(); }<\/script></body></html>`;
    const w = window.open('', '', 'width=900,height=700');
    w.document.write(html);
    w.document.close();
    window.fecharModalImpressao();
};

// ==================== HOOK DE ABSENTEÍSMO ====================
window.excluirAbsenteismo = async function(id, anexoUrl) {
    const userRole = (typeof currentUser !== 'undefined' && currentUser) ? currentUser.role : '';
    const allowedRoles = ['RH', 'Supervisor', 'Admin', 'SuperAdmin'];
    if (!allowedRoles.includes(userRole)) {
        window.notificarEscala('error', 'Acesso Negado', 'Apenas usuários com a função RH ou Supervisor podem excluir registros de absenteísmo ou extras.');
        return;
    }

    let confirmado = false;
    if (typeof Swal !== 'undefined') {
        const res = await Swal.fire({
            icon: 'warning', title: 'Confirmar Exclusão',
            text: 'Deseja realmente excluir este lançamento? O histórico operacional e os relatórios de fechamento serão alterados.',
            showCancelButton: true, confirmButtonText: 'Sim, excluir', cancelButtonText: 'Cancelar',
            confirmButtonColor: '#ef4444', background: '#1e293b', color: '#fff',
            didOpen: () => { const c = document.querySelector('.swal2-container'); if (c) c.style.zIndex = '99999'; }
        });
        confirmado = res.isConfirmed;
    } else {
        confirmado = confirm('Atenção: Deseja realmente excluir este lançamento?');
    }

    if (confirmado) {
        try {
            if (anexoUrl && anexoUrl !== 'null') {
                try {
                    const urlParts = anexoUrl.split('/');
                    await window.supabaseClient.storage.from('atestados').remove([urlParts[urlParts.length - 1]]);
                } catch (errStorage) { console.warn("Erro ao remover anexo do storage:", errStorage); }
            }
            await window.supabaseClient.from('rh_absenteismo').delete().eq('id', id);
            if (typeof window.registrarLogAuditoria === 'function') window.registrarLogAuditoria('RH', 'Absenteísmo', `Registro de ausência/falta excluído do sistema (ID ${id})`, 'Crítico');
            if (typeof window.carregarAbsenteismo === 'function') await window.carregarAbsenteismo();
            if (document.getElementById('escalaContainer')) window.renderizarEscala();
            window.notificarEscala('success', 'Registro excluído!', '', true);
        } catch (e) {
            console.error(e);
            window.notificarEscala('error', 'Erro', 'Erro ao excluir o registro do banco de dados.');
        }
    }
};

if (!window._escalaHooked) {
    const _originalSalvarAbsenteismo = window.salvarAbsenteismo;
    window.salvarAbsenteismo = async function() {
        if (typeof _originalSalvarAbsenteismo === 'function') await _originalSalvarAbsenteismo();
        if (typeof window.renderizarEscala === 'function' && document.getElementById('escalaContainer')) window.renderizarEscala();
    };
    window._escalaHooked = true;
}